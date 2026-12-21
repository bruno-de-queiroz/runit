import { useQuery } from "@tanstack/react-query";
import { SettingsForm } from "../components/organisms/SettingsForm";
import { EmptyState } from "../components/molecules/EmptyState";
import { settingsQuery } from "../lib/queries";

export function SettingsPage() {
  const { data, error } = useQuery(settingsQuery);
  if (error) return <EmptyState title="Could not read the settings">{error.message}</EmptyState>;
  return data ? <SettingsForm saved={data} /> : null;
}
