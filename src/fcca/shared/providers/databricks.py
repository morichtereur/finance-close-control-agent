"""Databricks adapter.

Calls a chat model served by Databricks through the workspace login. The
databricks-sdk handles authentication (browser login, CLI profile or environment
variables), so as with the other adapters no secret is ever held here. The SDK
also waits and retries when the workspace answers that too many requests arrived.

``databricks-gpt-oss-120b`` is the default because Databricks Free Edition can
call it, which makes a live run possible without a paid account.
"""

from __future__ import annotations

import logging
from typing import Any

from langchain_core.callbacks import CallbackManagerForLLMRun
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.outputs import ChatGeneration, ChatResult

from fcca.shared.config import Settings, get_settings
from fcca.shared.errors import ProviderError, ProviderNotInstalledError

logger = logging.getLogger(__name__)

_ROLE = {"system": "system", "human": "user", "ai": "assistant"}

#: Reasoning models spend output tokens on thinking before they answer. With the
#: configured 1,200 the JSON would be cut off.
MIN_OUTPUT_TOKENS = 4_000


class DatabricksChatModel(BaseChatModel):
    """A served chat model, called through the databricks-sdk client."""

    client: Any
    model_name: str
    temperature: float = 0.0
    max_tokens: int = MIN_OUTPUT_TOKENS

    @property
    def _llm_type(self) -> str:
        return "databricks-serving"

    @property
    def _identifying_params(self) -> dict[str, Any]:
        return {"model_name": self.model_name}

    def _generate(
        self,
        messages: list[BaseMessage],
        stop: list[str] | None = None,
        run_manager: CallbackManagerForLLMRun | None = None,
        **kwargs: Any,
    ) -> ChatResult:
        reply = self.client.api_client.do(
            "POST",
            f"/serving-endpoints/{self.model_name}/invocations",
            body={
                "messages": [{"role": _ROLE[m.type], "content": m.content} for m in messages],
                "temperature": self.temperature,
                "max_tokens": self.max_tokens,
            },
        )
        content = reply["choices"][0]["message"].get("content") or ""
        if isinstance(content, list):  # reasoning models return typed parts
            content = "".join(p.get("text", "") for p in content if p.get("type") == "text")
        usage = reply.get("usage") or {}
        tokens_in = usage.get("prompt_tokens", 0)
        tokens_out = usage.get("completion_tokens", 0)
        message = AIMessage(
            content=content,
            usage_metadata={
                "input_tokens": tokens_in,
                "output_tokens": tokens_out,
                "total_tokens": tokens_in + tokens_out,
            },
        )
        return ChatResult(generations=[ChatGeneration(message=message)])


def build_databricks_chat_model(
    settings: Settings | None = None,
    model_name: str | None = None,
    **kwargs: Any,
) -> BaseChatModel:
    """Construct a chat model for a Databricks serving endpoint.

    Raises:
        ProviderNotInstalledError: ``databricks-sdk`` is not installed.
        ProviderError: no workspace login could be found.
    """
    settings = settings or get_settings()
    model = model_name or settings.databricks_model_name
    try:
        from databricks.sdk import WorkspaceClient
    except ImportError as exc:  # pragma: no cover - exercised only without the extra
        raise ProviderNotInstalledError(
            "Databricks support requires the optional dependency. Install it with:\n"
            '    pip install "finance-close-control-agent[databricks]"'
        ) from exc
    try:
        client = WorkspaceClient()
    except Exception as exc:
        raise ProviderError(
            f"could not log in to Databricks: {exc}. Set DATABRICKS_HOST and "
            "DATABRICKS_AUTH_TYPE=external-browser, or use a CLI profile."
        ) from exc
    return DatabricksChatModel(
        client=client,
        model_name=model,
        temperature=settings.temperature,
        max_tokens=max(settings.max_tokens, MIN_OUTPUT_TOKENS),
        **kwargs,
    )
