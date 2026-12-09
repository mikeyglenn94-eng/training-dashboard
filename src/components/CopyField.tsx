"use client";

import { useState } from "react";

/** A value to paste somewhere else, with a Copy button. */
export default function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="mb-1 text-xs text-zinc-400">{label}</p>
      <div className="flex items-center gap-2 rounded-xl bg-zinc-800 py-1.5 pl-3 pr-1.5">
        <span className="min-w-0 flex-1 break-all font-mono text-[13px] text-zinc-200">{value}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {}
          }}
          className="shrink-0 rounded-lg bg-zinc-700 px-3 py-1.5 text-sm font-medium active:bg-zinc-600"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
