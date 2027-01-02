import {
  neighborhoodZoom,
  project,
  unproject,
  worldHeight,
  worldWidth,
  type Camera,
  type Point,
} from "./geometry";

const block = 100;

export function formatPoint(p: Point, exact = false) {
  const unit = exact ? 1 : block;
  return Math.floor(p.x / unit) + ", " + Math.floor(p.y / unit);
}

export function coordinateResults(term: string) {
  const match = /^(\d{1,5})(?:\s*,\s*|\s+)(\d{1,5})$/.exec(term.trim());
  if (!match) return [];
  const x = Number(match[1]),
    y = Number(match[2]);
  if (x >= worldWidth || y >= worldHeight) return [];
  const exact = { x, y, block: false };
  const left = x * block,
    top = y * block;
  if (left >= worldWidth || top >= worldHeight) return [exact];
  // The last block on each axis can be narrower than 100 tiles.
  return [
    {
      x: (left + Math.min(left + block, worldWidth)) / 2,
      y: (top + Math.min(top + block, worldHeight)) / 2,
      block: true,
    },
    exact,
  ];
}

export function blockZoom(width: number, height: number) {
  return Math.max(1, Math.min(width - 104, (height - 128) * 2) / block);
}

// Keep lines legible at county scale and reveal individual tiles up close.
export function gridStep(zoom: number) {
  return zoom >= 14 ? 1 : zoom >= 1.4 ? 10 : zoom >= 0.14 ? block : 1000;
}

export function drawGrid(ctx: CanvasRenderingContext2D, c: Camera, w: number, h: number) {
  const step = gridStep(c.zoom);
  const floor = c.zoom >= neighborhoodZoom ? c.floor : 0;
  const center = unproject(c, 0, 0, floor);
  const radius = (w + 2 * h) / c.zoom;
  const x0 = Math.max(0, center.x - radius),
    x1 = Math.min(worldWidth, center.x + radius);
  const y0 = Math.max(0, center.y - radius),
    y1 = Math.min(worldHeight, center.y + radius);
  function line(a: Point, b: Point) {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.save();
  ctx.beginPath();
  for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step)
    line(project(c, x, y0, floor), project(c, x, y1, floor));
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step)
    line(project(c, x0, y, floor), project(c, x1, y, floor));
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#11150e55";
  ctx.stroke();
  ctx.lineWidth = 0.85;
  ctx.strokeStyle = "#fff9d98c";
  ctx.stroke();
  ctx.restore();
}
