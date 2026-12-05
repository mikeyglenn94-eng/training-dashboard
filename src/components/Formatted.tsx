import { Fragment } from "react";

const BULLET = /^\s*([-•*]|\d+[.)])\s+/;

/** Light formatting for Claude's text: paragraphs, bullet/numbered lines (grouped into lists) and **bold**. */
export default function Formatted({ text }: { text: string }) {
  const bold = (s: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
    );
  const blocks: ({ list: false; lines: string[] } | { list: true; items: string[] })[] = [];
  for (const raw of text.trim().replace(/^#+\s*/gm, "").split("\n")) {
    const last = blocks[blocks.length - 1];
    if (!raw.trim()) blocks.push({ list: false, lines: [] });
    else if (BULLET.test(raw)) {
      if (last?.list) last.items.push(raw.replace(BULLET, ""));
      else blocks.push({ list: true, items: [raw.replace(BULLET, "")] });
    } else if (last && !last.list) last.lines.push(raw);
    else blocks.push({ list: false, lines: [raw] });
  }
  return (
    <div className="space-y-2 leading-relaxed">
      {blocks.map((b, i) =>
        b.list ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((t, j) => <li key={j}>{bold(t)}</li>)}
          </ul>
        ) : b.lines.length ? (
          <p key={i} className="whitespace-pre-wrap">
            {bold(b.lines.join("\n"))}
          </p>
        ) : null,
      )}
    </div>
  );
}
