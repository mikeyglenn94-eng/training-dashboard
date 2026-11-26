"use client";

import { useState } from "react";
import { Editor } from "./Calendar";
import type { Kind } from "@/lib/sports";

export default function PlanEditButton({
  plan,
  back,
}: {
  plan: { id: number; day: string; kind: Kind; title: string; notes: string };
  back: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className="text-sm font-medium text-lime-400">Edit plan</button>
      {open && <Editor e={plan} back={back} onClose={() => setOpen(false)} />}
    </>
  );
}
