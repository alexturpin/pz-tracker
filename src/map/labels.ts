import { project, type Camera, type Point } from "./geometry";
import type { Town } from "./renderer";

// Offset names around their actual anchors. At phone scale leave a
// clickable dot when no neighboring label slot is clear.
export function townLabels(
  towns: Town[],
  view: Camera,
  width: number,
  height: number,
  markers: Point[] = [],
  playerCount = 0,
) {
  if (view.zoom >= 2) return [];
  const font = width < 540 ? 12 : view.zoom < 0.08 ? 15 : 18;
  const points = towns
    .map((t) => ({ town: t, ...project(view, t.x, t.y) }))
    .filter((p) => Math.abs(p.x) < width / 2 && Math.abs(p.y) < height / 2);
  const occupied = points.map((p) => ({ x: p.x, y: p.y, w: 9, h: 9 }));
  for (const marker of markers) {
    const p = project(view, marker.x, marker.y);
    occupied.push({ x: p.x, y: p.y - 5, w: 14, h: 16 });
  }
  const narrow = width < 660;
  const controls = playerCount ? 296 : 252;
  if (playerCount) {
    const h = width < 980 ? 50 : Math.min(height - 80, playerCount * 41 + 10);
    const w = width < 980 ? 90 : 220;
    occupied.push({
      x: -width / 2 + w / 2 + 10,
      y: -height / 2 + (narrow ? 62 : 12) + h / 2,
      w,
      h,
    });
  }
  occupied.push(
    { x: 0, y: -height / 2 + 32, w: Math.min(width, 528), h: 64 },
    { x: width / 2 - 32, y: -height / 2 + (narrow ? 60 : 10) + controls / 2, w: 64, h: controls },
    { x: -width / 2 + 72, y: height / 2 - 28, w: 144, h: 56 },
  );
  return points.map((p) => {
    const w = Math.ceil(p.town.name.length * font * 0.54) + 6,
      h = font + 6;
    const offset = [
      [0, -h / 2 - 6],
      [0, h / 2 + 6],
      [w / 2 + 6, 0],
      [-w / 2 - 6, 0],
      [w / 3, -h / 2 - 6],
      [-w / 3, -h / 2 - 6],
      [w / 3, h / 2 + 6],
      [-w / 3, h / 2 + 6],
      [0, -h - 9],
      [0, h + 9],
      [-w / 2 - 5, -h],
      [w / 2 + 5, -h],
      [-w / 2 - 5, h],
      [w / 2 + 5, h],
      [0, -h * 2 - 6],
      [0, h * 2 + 6],
    ].find(([dx, dy]) => {
      const x = p.x + dx,
        y = p.y + dy;
      if (Math.abs(x) + w / 2 > width / 2 || Math.abs(y) + h / 2 > height / 2) return false;
      if (
        occupied.some((r) => Math.abs(x - r.x) < (w + r.w) / 2 && Math.abs(y - r.y) < (h + r.h) / 2)
      )
        return false;
      occupied.push({ x, y, w, h });
      return true;
    });
    const leader =
      offset && Math.abs(offset[1]) >= h
        ? {
            width: Math.hypot(...offset),
            transform: "rotate(" + Math.atan2(offset[1], offset[0]) + "rad)",
          }
        : undefined;
    return { ...p, offset, font, leader };
  });
}
