export type Point = { x: number; y: number };
export type Camera = Point & {
  map: "iso";
  zoom: number;
  floor: number;
  world?: true;
  walls?: "faded";
  grid?: true;
  coords?: "exact";
  place?: string;
};
export const worldWidth = 19968,
  worldHeight = 16128;
export const neighborhoodZoom = 4;
// The baked 4px tiles already contain the full ground floor. Until
// individual sprites would look sharper, only fetch the local floor range.
export function needsSprites(c: Camera, ratio = 1) {
  return c.floor !== 0 || !!c.walls || c.zoom * ratio >= 6;
}
// The world includes unused space out to the 256-square cell
// boundaries. Use the actual terrain outline for clipping and fitting.
export const terrainOutline = [
  [0, 4800],
  [11700, 4800],
  [11700, 900],
  [15000, 900],
  [15000, 0],
  [19800, 0],
  [19800, 15900],
  [0, 15900],
] as const;
export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}
export function camera(input: Partial<Camera>): Camera {
  return {
    map: "iso",
    x: clamp(input.x ?? 10900, 0, 19967.99),
    y: clamp(input.y ?? 9830, 0, 16127.99),
    zoom: clamp(input.zoom ?? 5, 0.001, 160),
    floor: clamp(input.floor ?? 0, -17, 29),
    world: input.world,
    place: input.place,
    walls: input.walls,
    grid: input.grid,
    coords: input.coords,
  };
}

// Screen coordinates are relative to the viewport center. One zoom
// unit is one diamond's full width in CSS pixels.
export function project(c: Camera, x: number, y: number, z = 0) {
  const a = (x - c.x) * c.zoom,
    b = (y - c.y) * c.zoom;
  return { x: (a - b) / 2, y: (a + b) / 4 - z * 1.5 * c.zoom };
}
export function unproject(c: Camera, x: number, y: number, z = 0) {
  return { x: c.x + (x + 2 * y) / c.zoom + 3 * z, y: c.y + (2 * y - x) / c.zoom + 3 * z };
}

export function centerOn(c: Camera, point: Point & { z?: number }, zoom: number) {
  const floor = Math.floor(point.z ?? 0);
  return camera({
    ...c,
    world: undefined,
    place: undefined,
    x: point.x - 3 * floor,
    y: point.y - 3 * floor,
    floor,
    zoom,
  });
}
// Only the explicit overview command recenters the camera. Ordinary zoom
// stops at the same scale, even when looking at the edge of the map.
export function overview(map: Camera["map"], width: number, height: number) {
  const origin = camera({ map, x: 0, y: 0, zoom: 1 });
  const outline = terrainOutline.map(([x, y]) => project(origin, x, y));
  const xs = outline.map((p) => p.x),
    ys = outline.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  const zoom = 0.94 * Math.min(width / (right - left), height / (bottom - top));
  return { ...unproject(origin, (right + left) / 2, (bottom + top) / 2), zoom };
}
export function frameCamera(c: Camera, width: number, height: number): Camera {
  if (!width || !height || (!c.world && c.zoom > 1)) return c;
  const fit = overview(c.map, width, height);
  if (c.world) return { ...c, ...fit };
  return c.zoom < fit.zoom ? { ...c, zoom: fit.zoom } : c;
}
export function zoomBy(c: Camera, ratio: number) {
  if (c.world && ratio <= 1) return c;
  return camera({ ...c, world: undefined, zoom: c.zoom * ratio });
}
