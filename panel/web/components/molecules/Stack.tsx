import { Text } from "../atoms/Text";

// One value per line, each once; the full text is in the tooltip when the shown one is shortened.
export function Stack({ values, show = (v) => v }: { values: (string | undefined)[]; show?: (v: string) => string }) {
  const uniq = [...new Set(values.filter((v): v is string => !!v))];
  return <>{uniq.map((v) => <Text as="div" key={v} title={v} className="whitespace-nowrap">{show(v)}</Text>)}</>;
}
