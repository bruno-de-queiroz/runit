// Joins class names, skipping the empty ones. The only place class strings are combined.
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
