import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useDropped } from "../../lib/dropped";
import { useToast } from "../../lib/toast";

// Drop a clip stamped by runit anywhere on the page to open it, with its checks, without it being in the local runs.
export function DropZone() {
  const { open } = useDropped(), toast = useToast(), navigate = useNavigate();
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => { if (files(e)) { depth++; setOver(true); } };
    const leave = (e: DragEvent) => { if (files(e) && --depth <= 0) { depth = 0; setOver(false); } };
    const hover = (e: DragEvent) => { if (files(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault(); depth = 0; setOver(false);
      const f = e.dataTransfer?.files[0];
      if (f) open(f).then(() => void navigate({ to: "/local" }), (err: Error) => toast(err.message));
    };
    addEventListener("dragenter", enter); addEventListener("dragleave", leave); addEventListener("dragover", hover); addEventListener("drop", drop);
    return () => { removeEventListener("dragenter", enter); removeEventListener("dragleave", leave); removeEventListener("dragover", hover); removeEventListener("drop", drop); };
  }, [open, toast, navigate]);
  return over ? <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-bg/80"><div className="rounded-2xl border-2 border-dashed border-accent bg-bg px-10 py-7 text-lg font-medium">Drop a runit clip to open it</div></div> : null;
}
