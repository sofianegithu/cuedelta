import { Fragment, type ReactNode } from "react";

/** Tiny safe markdown for chat: **bold**, `code`, bullet lines and pipe tables. No HTML is ever injected. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong>
      : p.startsWith("`") && p.endsWith("`") && p.length > 2 ? <code key={i} className="font-num text-[0.92em]">{p.slice(1, -1)}</code>
      : <Fragment key={i}>{p}</Fragment>);
}

const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isSep = (l: string) => /^\s*\|[\s:|-]+\|\s*$/.test(l) && l.includes("-");
const cells = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

export function Md({ text }: { text: string }) {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  let para: string[] = [];
  const flush = () => { if (para.length) { out.push(<p key={out.length} className="whitespace-pre-wrap">{inline(para.join("\n"))}</p>); para = []; } };
  while (i < lines.length) {
    const l = lines[i];
    if (isRow(l) && i + 1 < lines.length && isSep(lines[i + 1])) {
      flush();
      const head = cells(l);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && isRow(lines[i])) { rows.push(cells(lines[i])); i++; }
      out.push(
        <div key={out.length} className="overflow-x-auto my-2">
          <table className="text-xs border-collapse min-w-full">
            <thead><tr>{head.map((h, k) => <th key={k} className="text-left font-semibold px-2 py-1 border-b border-[var(--border)]">{inline(h)}</th>)}</tr></thead>
            <tbody>{rows.map((r, a) => <tr key={a}>{r.map((c, k) => <td key={k} className="px-2 py-1 border-b border-[var(--border)] align-top">{inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*[-*]\s+/.test(l)) {
      flush();
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*]\s+/, "")); i++; }
      out.push(<ul key={out.length} className="list-disc pl-5 my-1">{items.map((t, k) => <li key={k}>{inline(t)}</li>)}</ul>);
      continue;
    }
    para.push(l);
    i++;
  }
  flush();
  return <>{out}</>;
}
