import * as z from "zod";
import type { CollectionKey } from "./collections";

const searchSchema = z.object({
  collection: z.enum(["books", "magazines", "tapes"]).optional().catch(undefined),
  view: z.literal("alphabetical").optional().catch(undefined),
});

export type TrackerSearch = z.infer<typeof searchSchema>;

export function trackerSearch(input: Record<string, unknown>): TrackerSearch {
  const { collection, view } = searchSchema.parse(input);
  return { collection, view: collection && collection !== "books" ? view : undefined };
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    trackerReturn?: TrackerSearch;
  }
}

// Only the visible choices belong in shared URLs. Remember the inactive
// choices on this history entry when visiting Wanted or the book grid.
export function trackerDestination(
  collection: CollectionKey | undefined,
  view: TrackerSearch["view"],
  previousCollection?: CollectionKey,
) {
  const search = trackerSearch({ collection, view });
  return {
    search,
    state: {
      trackerReturn:
        collection === undefined || collection === "books"
          ? { collection: previousCollection, view }
          : undefined,
    },
    resetScroll: false,
    // Wanted requires an absent collection, regardless of unrelated query parameters.
    activeOptions: { explicitUndefined: true },
  };
}
