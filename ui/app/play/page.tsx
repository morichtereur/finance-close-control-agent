import type { Metadata } from "next";

import { game } from "@/lib/data";
import { Rounds } from "./rounds";

export const metadata: Metadata = {
  title: "Would you pay this invoice?",
  description: "Six synthetic supplier invoices. Decide yourself, then compare with a simple check and the control agent.",
};

export default function PlayPage() {
  return <Rounds game={game()} />;
}
