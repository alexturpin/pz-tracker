import { project, type Camera, type Point } from "./geometry";
import type { Street, Selection } from "./places";

// Clip first so a long road keeps its name in view as the camera travels along it.
export function visibleSegment(a: Point, b: Point, w: number, h: number) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  let start = 0,
    end = 1;
  if (dx) {
    const l = (-w - a.x) / dx,
      r = (w - a.x) / dx;
    start = Math.max(start, Math.min(l, r));
    end = Math.min(end, Math.max(l, r));
  } else if (Math.abs(a.x) > w) return;
  if (dy) {
    const t = (-h - a.y) / dy,
      u = (h - a.y) / dy;
    start = Math.max(start, Math.min(t, u));
    end = Math.min(end, Math.max(t, u));
  } else if (Math.abs(a.y) > h) return;
  if (start >= end) return;
  const length = Math.hypot(dx, dy) * (end - start);
  const angle = dx < 0 ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx);
  return { x: a.x + (dx * (start + end)) / 2, y: a.y + (dy * (start + end)) / 2, angle, length };
}

export function drawStreets(
  ctx: CanvasRenderingContext2D,
  c: Camera,
  w: number,
  h: number,
  streets: Street[],
  selection?: Selection,
) {
  const selected = selection?.items[0].street;
  if (selected) {
    ctx.save();
    ctx.beginPath();
    for (const p of selected.points) {
      const { x, y } = project(c, p.x, p.y);
      ctx.lineTo(x, y);
    }
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#241b10a8";
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#ffbd48";
    ctx.stroke();
    ctx.restore();
  }
  const scale = c.zoom * (c.map === "iso" ? 0.55 : 1);
  if (scale < 0.85) return;
  ctx.save();
  ctx.font = "600 " + (scale > 3 ? 14 : 12) + "px Inter Variable, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#171b17e8";
  ctx.fillStyle = "#fff9e9";
  const occupied = [
    { x: 0, y: 0, w: 16, h: 16 },
    { x: w - 30, y: -h + 74, w: 31, h: 75 },
    { x: w - 69, y: h - 30, w: 72, h: 32 },
    { x: 69 - w, y: h - 30, w: 72, h: 32 },
  ];
  for (const item of selection?.items ?? []) {
    const p = project(c, item.x, item.y);
    if (Math.abs(p.x) < w + 100 && Math.abs(p.y) < h + 60)
      occupied.push({
        x: p.x,
        y: p.y - 27,
        w: item.street ? 15 : Math.min(138, item.label.length * 4 + 12),
        h: 32,
      });
  }
  const drawn = new Set<string>();
  for (const street of streets) {
    if (drawn.has(street.name)) continue;
    let a = project(c, street.points[0].x, street.points[0].y);
    let best: ReturnType<typeof visibleSegment>;
    for (let i = 1; i < street.points.length; i++) {
      const p = street.points[i],
        b = project(c, p.x, p.y);
      const part = visibleSegment(a, b, w - 12, h - 12);
      if (part && (!best || part.length > best.length)) best = part;
      a = b;
    }
    if (!best || best.length < 36) continue;
    const { angle, length } = best;
    const half = ctx.measureText(street.name).width / 2 + 7;
    if (length < 2 * half) continue;
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    const rx = Math.abs(dx) * half + 9,
      ry = Math.abs(dy) * half + 9;
    for (const shift of [0, -0.5, 0.5, -1, 1]) {
      const d = shift * (length / 2 - half),
        x = best.x + d * dx,
        y = best.y + d * dy;
      if (occupied.some((r) => Math.abs(r.x - x) < rx + r.w && Math.abs(r.y - y) < ry + r.h))
        continue;
      occupied.push({ x, y, w: rx, h: ry });
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeText(street.name, 0, 0);
      ctx.fillText(street.name, 0, 0);
      ctx.restore();
      drawn.add(street.name);
      break;
    }
  }
  ctx.restore();
}
