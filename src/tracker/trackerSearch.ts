import * as z from "zod";
import type { CollectionKey } from "./collections";

const searchSchema = z.object({
  map: z
    .enum(["top", "iso"])
    .transform(() => "iso" as const)
    .optional()
    .catch(undefined),
  world: z.literal(true).optional().catch(undefined),
  walls: z.literal("faded").optional().catch(undefined),
  grid: z.literal(true).optional().catch(undefined),
  coords: z.literal("exact").optional().catch(undefined),
  place: z
    .string()
    .max(160)
    .regex(/^[a-z][a-z0-9.-]*$/)
    .optional()
    .catch(undefined),
  x: z.number().min(0).lt(19968).optional().catch(undefined),
  y: z.number().min(0).lt(16128).optional().catch(undefined),
  zoom: z.number().positive().optional().catch(undefined),
  floor: z.int().min(-17).max(29).optional().catch(undefined),
  collection: z.enum(["books", "magazines", "tapes"]).optional().catch(undefined),
  view: z.literal("alphabetical").optional().catch(undefined),
});

export type TrackerSearch = z.infer<typeof searchSchema>;

export function trackerSearch(input: Record<string, unknown>): TrackerSearch {
  const { collection, view, map, x, y, zoom, floor, world, walls, place, grid, coords } =
    searchSchema.parse(input);
  if (map)
    return {
      map,
      place,
      world,
      grid,
      coords,
      x: world ? undefined : x,
      y: world ? undefined : y,
      zoom: world ? undefined : input.map === "top" && zoom ? zoom * 2 : zoom,
      walls: input.map === "top" ? undefined : walls,
      floor: input.map === "top" ? undefined : floor,
      collection: undefined,
      view: undefined,
    };
  return {
    map: undefined,
    collection,
    view: collection && collection !== "books" ? view : undefined,
  };
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    trackerReturn?: TrackerSearch;
    mapReturn?: TrackerSearch;
  }
}

// Only the visible choices belong in shared URLs. Remember the inactive
// choices on this history entry when visiting Wanted or the book grid.
export function trackerDestination(
  collection: CollectionKey | undefined,
  view: TrackerSearch["view"],
  previousCollection?: CollectionKey,
  mapReturn?: TrackerSearch,
) {
  const search = trackerSearch({ collection, view });
  return {
    search,
    state: {
      mapReturn,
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
