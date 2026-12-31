import { camera, project, unproject, type Camera, type Point } from "./geometry";
import type { Town } from "./renderer";
export type Street = { name: string; width: number; points: Point[] };
export type Place = Point & { name: string; brand?: string };
export type Crossing = Point & { a: number; b: number };
export type Directory = { places: Place[]; streets: Street[]; crossings: Crossing[] };

export type Destination = Point & {
  id: string;
  label: string;
  town: string;
  kind: "Place" | "Street" | "Intersection" | "Town";
  keys: string[];
  street?: Street;
};
export type Selection = { id: string; label: string; items: Destination[] };
export type Atlas = Map<string, Selection>;
const abbreviations: Record<string, string> = {
  st: "street",
  ave: "avenue",
  av: "avenue",
  rd: "road",
  blvd: "boulevard",
  dr: "drive",
  ln: "lane",
  ct: "court",
  pl: "place",
  pkwy: "parkway",
  tr: "trail",
  sq: "square",
  hts: "heights",
  cl: "close",
};
function clean(name: string) {
  return name
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
function roadName(name: string) {
  return clean(name).replace(
    /\b(st|ave?|rd|blvd|dr|ln|ct|pl|pkwy|tr|sq|hts|cl)$/,
    (s) => abbreviations[s],
  );
}
function middle(points: Point[]) {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let d = lengths.reduce((a, b) => a + b, 0) / 2;
  for (const [i, len] of lengths.entries()) {
    if (len && d <= len) {
      const a = points[i],
        b = points[i + 1];
      return { x: a.x + ((b.x - a.x) * d) / len, y: a.y + ((b.y - a.y) * d) / len };
    }
    d -= len;
  }
  return points[0];
}
const slug = (s: string) => clean(s).replaceAll(" ", "-");
export const townId = (name: string) => "town-" + slug(name);
export function atlas(data: Directory | undefined, towns: Town[]) {
  const index: Atlas = new Map();
  function add(
    kind: Destination["kind"],
    { x, y }: Point,
    label: string,
    keys: string[],
    street?: Street,
  ) {
    const id =
      kind === "Town"
        ? townId(label)
        : kind.toLowerCase() + "-" + slug(label) + "-" + +x.toFixed(2) + "-" + +y.toFixed(2);
    const nearest = towns.reduce<Town | undefined>(
      (best, t) =>
        !best || Math.hypot(x - t.x, y - t.y) < Math.hypot(x - best.x, y - best.y) ? t : best,
      undefined,
    );
    const item: Destination = { id, x, y, kind, label, town: nearest?.name ?? "", keys, street };
    index.set(id, { id, label, items: [item] });
    return item;
  }
  for (const t of towns) add("Town", t, t.name, [clean(t.name)]);
  if (!data) return index;
  const groups = new Map<string, Destination[]>();
  for (const place of data.places) {
    const names = place.brand ? [place.brand, place.name] : [place.name];
    const item = add("Place", place, names[0], names.map(clean));
    for (const name of names) {
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name)!.push(item);
    }
  }
  for (const [label, items] of groups) {
    if (items.length > 1) {
      const id = "all-" + slug(label);
      index.set(id, { id, label, items });
    }
  }
  for (const s of data.streets) add("Street", middle(s.points), s.name, [roadName(s.name)], s);
  for (const c of data.crossings) {
    const a = data.streets[c.a].name,
      b = data.streets[c.b].name;
    add("Intersection", c, a + " & " + b, [roadName(a), roadName(b)]);
  }
  return index;
}

// A long highway may pass the camera many towns away from its midpoint.
function distanceFrom(center: Point, item: Destination) {
  if (!item.street) return Math.hypot(item.x - center.x, item.y - center.y);
  let distance = Infinity;
  const points = item.street.points;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const t = Math.min(
      1,
      Math.max(0, ((center.x - a.x) * dx + (center.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
    );
    distance = Math.min(distance, Math.hypot(center.x - a.x - t * dx, center.y - a.y - t * dy));
  }
  return distance;
}

export function results(index: Atlas, query: string, center: Point) {
  const parts = query.toLowerCase().split(/\s*(?:[&@/×]|\b(?:and|at)\b)\s*/);
  const term = clean(query),
    streetTerm = roadName(query),
    road = roadName(parts[0]),
    other = parts.length > 1 ? roadName(parts[1]) : undefined;
  const groups: Selection[] = [];
  const singles: { selection: Selection; distance: number; rank: number }[] = [];
  for (const selection of index.values()) {
    const item = selection.items[0];
    if (!term && item.kind !== "Town") continue;
    if (selection.items.length > 1) {
      if (term && clean(selection.label).includes(term)) groups.push(selection);
      continue;
    }
    let rank = 0;
    if (item.kind === "Intersection") {
      const [a, b] = item.keys;
      if (other !== undefined) {
        if (!(a.includes(road) && b.includes(other)) && !(a.includes(other) && b.includes(road)))
          continue;
      } else {
        if (!a.includes(road) && !b.includes(road)) continue;
        rank = 4;
      }
    } else {
      const q = item.kind === "Street" ? streetTerm : term;
      if (!item.keys.some((k) => k.includes(q))) continue;
      rank = item.keys.includes(q) ? 0 : item.keys.some((k) => k.startsWith(q)) ? 1 : 2;
    }
    singles.push({ selection, rank, distance: distanceFrom(center, item) });
  }
  groups.sort(
    (a, b) =>
      Number(clean(b.label) === term) - Number(clean(a.label) === term) ||
      b.items.length - a.items.length,
  );
  singles.sort((a, b) => a.rank - b.rank || a.distance - b.distance);
  // Reserve room for streets and junctions even when hundreds of buildings match.
  const counts = new Map<string, number>();
  const rows = singles.filter(({ selection }) => {
    const item = selection.items[0];
    const key = item.kind === "Place" ? item.keys.at(-1)! : item.kind;
    const count = counts.get(key) ?? 0;
    counts.set(key, count + 1);
    return count < (item.kind === "Place" ? 3 : 16);
  });
  const exact = groups.find((g) => clean(g.label) === term);
  return { groups: exact ? [exact] : groups.slice(0, 4), rows: rows.slice(0, 40) };
}

export function focusSelection(view: Camera, selection: Selection, width: number, height: number) {
  const { items, id } = selection;
  const target = items[0];
  const origin = camera({ ...view, place: id, x: 0, y: 0, zoom: 1, world: undefined, floor: 0 });
  const iso = view.map === "iso";
  const zoom = target.kind === "Town" ? (iso ? 5 : 1.25) : iso ? 32 : 5;
  if (items.length === 1 && !target.street) return { ...origin, x: target.x, y: target.y, zoom };
  const points = target.street?.points ?? items;
  const screen = points.map((p) => project(origin, p.x, p.y));
  const xs = screen.map((p) => p.x),
    ys = screen.map((p) => p.y);
  const l = Math.min(...xs),
    r = Math.max(...xs),
    t = Math.min(...ys),
    b = Math.max(...ys);
  return camera({
    ...origin,
    ...unproject(origin, (l + r) / 2, (t + b) / 2),
    zoom: Math.min(
      zoom,
      Math.max(1, width - 124) / Math.max(1, r - l),
      Math.max(1, height - 124) / Math.max(1, b - t),
    ),
  });
}
