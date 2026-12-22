import type { Metadata } from "next";

import { closeCases } from "@/lib/data";
import { GateExplorer } from "./gate-explorer";

export const metadata: Metadata = {
  title: "Month-end close, finance control agent",
  description: "What still reaches a person when the model approves everything? 60 synthetic close exceptions.",
};

export default function ClosePage() {
  return (
    <>
      <header className="intro">
        <h1>Who has to look before the books close?</h1>
        <p>
          60 journal entries were flagged during a synthetic month-end close. 48 need a person, 12 are
          harmless. The model explains each case, but it must not be able to wave one through. Swap the
          model and the rules to see what happens.
        </p>
      </header>
      <GateExplorer cases={closeCases()} />
    </>
  );
}
