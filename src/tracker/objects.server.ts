import { exports as local } from "cloudflare:workers";

export function newTracker() {
  const namespace = local.Tracker;
  return namespace.get(namespace.newUniqueId());
}

export function lookupTracker(id: string) {
  const namespace = local.Tracker;
  try {
    return namespace.get(namespace.idFromString(id));
  } catch {
    // Even well-formed IDs can belong to another namespace.
    return null;
  }
}
