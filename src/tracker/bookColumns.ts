import { itemsById } from "../catalog";
import type { TrackerItem } from "./model";

export function bookSeries(label: string) {
  return label.replace(/ (I{1,3}|IV|V)$/, "");
}

// Books may be added out of order or returned from Found at any time.
export function bookColumns(books: TrackerItem[], allowSplit: boolean) {
  const label = (item: TrackerItem) => itemsById.get(item.id)?.label ?? item.id;
  const sorted = [...books].sort((a, b) => label(a).localeCompare(label(b), "en"));
  if (!allowSplit) return [sorted];

  // Pick the boundary closest to halfway that keeps each series together.
  const series = sorted.map((item) => bookSeries(label(item)));
  const middle = sorted.length / 2;
  let split = 0;
  for (let i = 1; i < sorted.length; i++) {
    if (series[i] !== series[i - 1] && Math.abs(i - middle) <= Math.abs(split - middle)) {
      split = i;
    }
  }
  return split ? [sorted.slice(0, split), sorted.slice(split)] : [sorted];
}
