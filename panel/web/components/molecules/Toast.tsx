import { Text } from "../atoms/Text";

// A short message at the bottom of the page that goes away by itself. Spoken once to screen readers (role="status").
export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="status" className="fixed bottom-6 left-1/2 z-[60] w-max max-w-[min(35rem,90vw)] -translate-x-1/2 rounded-xl bg-ink px-4 py-3 shadow-lg">
      <Text className="text-surface">{message}</Text>
    </div>
  );
}
