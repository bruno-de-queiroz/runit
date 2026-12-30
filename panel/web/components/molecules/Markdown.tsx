import type { ReactNode } from "react";
import { Text } from "../atoms/Text";

// The small subset the summary template uses: headings, bullets (indent = depth), tables, bold, code, links. Built as elements, so nothing in a summary can inject markup; only https links become links.
function inline(t: string): ReactNode[] {
  return t.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<)]+)/g).map((p, i) => {
    let m: RegExpExecArray | null;
    if ((m = /^`([^`]+)`$/.exec(p))) return <code key={i} className="font-mono">{m[1]}</code>;
    if ((m = /^\*\*([^*]+)\*\*$/.exec(p))) return <b key={i}>{m[1]}</b>;
    if ((m = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(p))) return <a key={i} href={m[2]} target="_blank" rel="noopener">{m[1]}</a>;
    if (/^https?:\/\//.test(p)) return <a key={i} href={p} target="_blank" rel="noopener">{p}</a>;
    return p;
  });
}
const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function Markdown({ source }: { source: string }) {
  const lines = source.split("\n"), out: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i] ?? "";
    let m: RegExpExecArray | null;
    if (!l.trim()) continue;
    if ((m = /^(#{1,6})\s*(.*)$/.exec(l))) { out.push(m[2] ? <Text key={i} as="h4" tone="heading" className="pt-2">{inline(m[2])}</Text> : <hr key={i} className="border-line" />); continue; }
    if (l.trim().startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) rows.push(lines[i++] ?? "");
      i--;
      const body = rows.filter((r) => !/^[\s|:-]+$/.test(r)), head = cells(body[0] ?? "");
      out.push(<table key={i} className="w-full border-collapse text-left"><thead><tr>{head.map((c, j) => <th key={j} className="border-b border-line p-1.5 wrap-anywhere">{inline(c)}</th>)}</tr></thead><tbody>{body.slice(1).map((r, j) => <tr key={j}>{cells(r).map((c, k) => <td key={k} className="border-b border-line p-1.5 align-top wrap-anywhere">{inline(c)}</td>)}</tr>)}</tbody></table>);
      continue;
    }
    if (/^\s*- /.test(l)) {
      const items: ReactNode[] = [];
      for (; i < lines.length && /^\s*- /.test(lines[i] ?? ""); i++) { const row = lines[i] ?? "", depth = Math.floor((/^\s*/.exec(row)?.[0].length ?? 0) / 2); items.push(<li key={i} style={{ marginLeft: `${depth * 1.25}rem` }} className="list-disc">{inline(row.replace(/^\s*- /, ""))}</li>); }
      i--; out.push(<ul key={i} className="m-0 ml-5 grid gap-1 p-0">{items}</ul>); continue;
    }
    out.push(<Text key={i}>{inline(l)}</Text>);
  }
  return <div className="grid gap-2">{out}</div>;
}
