import { Text } from "../atoms/Text";

// One value per line, each once; the full text is in the tooltip when the shown one is cut short.
export function Stack({ values }: { values: (string | undefined)[] }) {
  const uniq = [...new Set(values.filter((v): v is string => !!v))];
  return <>{uniq.map((v) => <Text as="div" key={v} title={v} className="truncate">{v}</Text>)}</>;
}
