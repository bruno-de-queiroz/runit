import { LinkButton } from "../atoms/Button";
import { BrandMark } from "../atoms/BrandMark";

type Link = { url?: string; provider?: string } | null | undefined;

// "Open ticket" and "Open remote folder" as icon buttons. Only https links are ever shown as links.
export function LinkIcons({ ticket, remote }: { ticket: Link; remote: Link }) {
  const items = ([[ticket, "ticket", "Open ticket"], [remote, "folder", "Open remote folder"]] as const).filter(([l]) => /^https:\/\//.test(l?.url ?? ""));
  if (!items.length) return null;
  return (
    <span role="group" aria-label="Links" className="flex gap-2">
      {items.map(([l, kind, text]) => { const label = l?.provider ? `${text} in ${l.provider}` : text; return <LinkButton key={kind} icon variant="text" className="size-6! p-0 opacity-70 grayscale hover:opacity-100 hover:grayscale-0 focus-visible:opacity-100 focus-visible:grayscale-0" href={l?.url} target="_blank" rel="noreferrer" aria-label={label} title={label}><BrandMark provider={l?.provider} kind={kind} /></LinkButton>; })}
    </span>
  );
}
