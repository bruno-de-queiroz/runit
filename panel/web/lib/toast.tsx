import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Toast } from "../components/molecules/Toast";

const SHOWN_MS = 7000;
const ToastContext = createContext<(message: string) => void>(() => {});

// One toast at a time, shown for a few seconds. The setter is stable, so passing it around never re-renders the callers.
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string) => { setMessage(text); clearTimeout(timer.current); timer.current = setTimeout(() => setMessage(null), SHOWN_MS); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <ToastContext value={useMemo(() => show, [show])}>{children}<Toast message={message} /></ToastContext>;
}

export const useToast = () => useContext(ToastContext);
