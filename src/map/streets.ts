import { neighborhoodZoom, project, type Camera, type Point } from "./geometry";
import type { Street, Selection } from "./places";
import { equipmentKind, type Pin } from "../tracker/model";

// Some street polylines have extra vertices at junctions on an otherwise
// straight run. Collapse these for labeling only, preserving the search path.
export function labelStreets(streets: Street[]) {
  return streets
    .map((street) => {
      const points: Point[] = [];
      for (const p of street.points) {
        const b = points.at(-1),
          a = points.at(-2);
        if (b && b.x === p.x && b.y === p.y) continue;
        if (a && b) {
          const dx = b.x - a.x,
            dy = b.y - a.y;
          const ex = p.x - b.x,
            ey = p.y - b.y;
          if (dx * ey === dy * ex && dx * ex + dy * ey > 0) points.pop();
        }
        points.push(p);
      }
      return { ...street, points };
    })
    .filter((s) => s.points.length > 1)
    .sort((a, b) => b.width - a.width);
}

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
  pins: Pin[] = [],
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
  const scale = c.zoom * 0.55;
  if (scale < 0.85) return;
  ctx.save();
  ctx.font = "600 " + (scale > 3 ? 14 : 12) + "px Inter Variable, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#171b17e8";
  ctx.fillStyle = "#fff9e9";
  const occupied: (Point & { w: number; h: number; name?: string })[] = [
    { x: 0, y: -h + 36, w: Math.min(w, 260), h: 26 },
    { x: w - 34, y: -h + (w < 330 ? 208 : 158), w: 28, h: 150 },
    { x: 69 - w, y: h - 30, w: 72, h: 32 },
  ];
  for (const pin of pins) {
    const floor = pin.rainBarrel && c.zoom >= neighborhoodZoom ? c.floor : pin.z;
    const p = project(c, pin.x + 0.5, pin.y + 0.5, floor);
    if (Math.abs(p.x) > w + 90 || Math.abs(p.y) > h + 60) continue;
    if (equipmentKind(pin) && c.zoom >= neighborhoodZoom) {
      const size = Math.max(15, c.zoom * 0.3);
      occupied.push({ ...p, w: size, h: size });
    } else if (c.zoom < 2) occupied.push({ x: p.x, y: p.y - 8, w: 10, h: 10 });
    else occupied.push({ x: p.x, y: p.y - 26, w: Math.min(85, pin.label.length * 4 + 10), h: 28 });
  }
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
  type Segment = NonNullable<ReturnType<typeof visibleSegment>>;
  function place(name: string, half: number, segment: Segment) {
    const { angle, length } = segment;
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    // Project both axes of the label box. A fixed margin on both axes
    // overstates the width of angled names meeting at a bend.
    const rx = Math.abs(dx) * half + Math.abs(dy) * 10,
      ry = Math.abs(dy) * half + Math.abs(dx) * 10;
    for (const shift of [0, -0.5, 0.5, -1, 1]) {
      const d = shift * (length / 2 - half),
        x = segment.x + d * dx,
        y = segment.y + d * dy;
      if (
        occupied.some(
          (r) =>
            (Math.abs(r.x - x) < rx + r.w && Math.abs(r.y - y) < ry + r.h) ||
            (r.name === name && Math.hypot(r.x - x, r.y - y) < Math.max(120, 2 * half + 42)),
        )
      )
        continue;
      occupied.push({ x, y, w: rx, h: ry, name });
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeText(name, 0, 0);
      ctx.fillText(name, 0, 0);
      ctx.restore();
      return true;
    }
    return false;
  }
  // Give each road a chance to be named before repeats compete for space.
  const drawn = new Set<string>();
  const repeats: { name: string; half: number; segment: Segment }[] = [];
  for (const { name, points } of streets) {
    let a = project(c, points[0].x, points[0].y);
    let parts: Segment[] | undefined;
    for (let i = 1; i < points.length; i++) {
      const p = points[i],
        b = project(c, p.x, p.y);
      const part = visibleSegment(a, b, w - 12, h - 12);
      if (part && part.length >= 36) (parts ??= []).push(part);
      a = b;
    }
    if (!parts) continue;
    const half = ctx.measureText(name).width / 2 + 7;
    for (const segment of parts.sort((a, b) => b.length - a.length)) {
      if (segment.length < 2 * half) break;
      if (drawn.has(name)) repeats.push({ name, half, segment });
      else if (place(name, half, segment)) drawn.add(name);
    }
  }
  for (const { name, half, segment } of repeats) place(name, half, segment);
  ctx.restore();
}
