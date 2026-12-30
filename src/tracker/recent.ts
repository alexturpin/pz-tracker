import * as z from "zod";
import { trackerIdSchema, trackerNameSchema } from "./model";

export const RECENT_KEY = "pz-tracker:recent";
const limit = 5;
const entry = z.object({ id: trackerIdSchema, name: trackerNameSchema });
export type RecentTracker = z.infer<typeof entry>;

export function readRecentTrackers(): RecentTracker[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const stored: unknown = JSON.parse(raw);
    if (!Array.isArray(stored)) return [];
    const recent = new Map<string, RecentTracker>();
    for (const value of stored) {
      const parsed = entry.safeParse(value);
      if (parsed.success && !recent.has(parsed.data.id)) {
        recent.set(parsed.data.id, parsed.data);
        if (recent.size === limit) break;
      }
    }
    return [...recent.values()];
  } catch {
    return [];
  }
}

function saveRecentTrackers(recent: RecentTracker[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    return recent;
  } catch {
    return null;
  }
}

export function rememberTracker(id: string, name: string) {
  const others = readRecentTrackers().filter((item) => item.id !== id);
  saveRecentTrackers([{ id, name }, ...others].slice(0, limit));
}

export function removeRecentTracker(id: string) {
  return saveRecentTrackers(readRecentTrackers().filter((item) => item.id !== id));
}
