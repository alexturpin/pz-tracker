import { needsSprites, project, type Camera } from "./geometry";

export type Region = { camera: Camera; w: number; h: number; ratio: number };
export type CellBounds = { x: number; y: number; low: number; high: number };
export type Detail = Region & { image?: ImageBitmap; bounds: CellBounds[] };
export type Setup = { version: string; cells: string[] };
export type RenderRequest = Region & { background: boolean };

// The worker fetches a wider area than the floor buttons should describe.
export function touchesCell({ camera: c, w, h }: Region, x: number, y: number) {
  const p = project(c, x * 256 + 128, y * 256 + 128);
  return (
    Math.abs(p.x) <= w + 130 * c.zoom &&
    p.y >= -h + (1.5 * Math.min(c.floor, 0) - 66) * c.zoom &&
    p.y <= h + (1.5 * c.floor + 66) * c.zoom
  );
}

export function visibleFloors(view: Region, bounds: CellBounds[]) {
  let low = 0,
    high = 0;
  for (const cell of bounds)
    if (touchesCell(view, cell.x, cell.y)) {
      low = Math.min(low, cell.low);
      high = Math.max(high, cell.high);
    }
  return { low, high };
}

// The mini sheet has only eight physical pixels across each diamond.
export function useMini({ camera, ratio }: Region) {
  return camera.zoom * ratio <= 8;
}

// Region dimensions are half extents in CSS pixels. Aim for an extra
// viewport on each side at close zooms, bounded by the backing store
// (about 24 MiB) and the number of world squares to paint.
export function paddedRegion(view: Region, background: boolean): RenderRequest {
  const { camera, w, h, ratio } = view;
  let x = 112,
    y = 96;
  if (background) {
    const reach = Math.min(1024, camera.zoom * 44);
    const pixels = useMini(view) ? 8 / camera.zoom : ratio;
    const budget = 6_000_000 / (4 * pixels * pixels);
    const margin = (Math.sqrt((w - h) ** 2 + 4 * budget) - w - h) / 2;
    const pad = Math.floor(Math.min(reach, margin));
    x = Math.max(x, pad);
    y = Math.max(y, pad);
  }
  return { ...view, w: w + x, h: h + y, background };
}

export function coverage(frame: Region, view: Region) {
  const { camera: c, w, h } = view;
  const previous = frame.camera;
  const scale = c.zoom / previous.zoom;
  const p = project(c, previous.x, previous.y);
  const dx = frame.w * scale,
    dy = frame.h * scale;
  const roomX = dx - w - Math.abs(p.x),
    roomY = dy - h - Math.abs(p.y);
  const covers = roomX >= 0 && roomY >= 0;
  const sameLayers = previous.floor === c.floor && previous.walls === c.walls;
  const usable =
    sameLayers &&
    covers &&
    scale >= 0.85 &&
    scale <= 1.17 &&
    frame.ratio === view.ratio &&
    useMini(frame) === useMini(view) &&
    needsSprites(previous, frame.ratio) === needsSprites(c, view.ratio);
  // A scaled HD image is useful during a gesture, but it shouldn't
  // stay stretched after a small wheel or pinch step.
  const sharp = useMini(view) || Math.abs(scale - 1) < 0.00001;
  return { scale, p, dx, dy, covers, sameLayers, usable, sharp, roomX, roomY };
}

export function needsRefill(frame: Region, view: Region, target: Region) {
  const { usable, sharp, roomX, roomY } = coverage(frame, view);
  return (
    !usable || !sharp || roomX < (target.w - view.w) * 0.55 || roomY < (target.h - view.h) * 0.55
  );
}
