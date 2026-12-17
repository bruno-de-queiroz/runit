import { queryOptions } from "@tanstack/react-query";
import { api } from "./api";
import { Active, Settings } from "./types";

export const settingsQuery = queryOptions({ queryKey: ["settings"], queryFn: async () => Settings.parse((await api<{ settings: unknown }>("/api/settings")).settings) });
export const activeQuery = queryOptions({ queryKey: ["active"], refetchInterval: 5000, queryFn: async () => Active.parse((await api<{ active: unknown }>("/api/active")).active) });

// Brand marks for the places runs are held (a lookup the server ships); unknown providers get a neutral icon.
export type Marks = { aliases: Record<string, string>; icons: Record<string, { body: string; width: number; height: number }> };
export const marksQuery = queryOptions({ queryKey: ["marks"], staleTime: Infinity, queryFn: async (): Promise<Marks> => (await fetch("/marks.json")).json() });

import { loadRuns } from "./runs";
export const runsQuery = queryOptions({ queryKey: ["runs"], queryFn: () => loadRuns() });
