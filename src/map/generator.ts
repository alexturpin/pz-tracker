import {
  neighborhoodZoom,
  unproject,
  worldHeight,
  worldWidth,
  type Camera,
  type Point,
} from "./geometry";

export type Location = Point & { z: number };

// Build 42 GeneratorTileRange and GeneratorVerticalPowerRange. The game
// compares horizontal tile centers separately from the inclusive floor test.
export const radius = 20;
export const floorRange = 3;
export function coversFloor(z: number, floor: number) {
  return Math.abs(floor - z) <= floorRange;
}

export function tileAt(c: Camera, offset: Point): Location | undefined {
  const z = c.zoom >= neighborhoodZoom ? c.floor : 0;
  const p = unproject(c, offset.x, offset.y, z);
  const x = Math.floor(p.x),
    y = Math.floor(p.y);
  if (x < 0 || y < 0 || x >= worldWidth || y >= worldHeight) return;
  return { x, y, z };
}

export function rowRadius(y: number) {
  return Math.floor(Math.sqrt(radius * radius - y * y));
}

// Trace the outer edges of the powered tiles in tile space. One polygon
// avoids seams between cells and thousands of elements during pointer moves.
function outline() {
  const right: string[] = [],
    left: string[] = [];
  for (let y = -radius; y <= radius; y++) {
    const x = rowRadius(y) + 0.5;
    right.push(x + "," + (y - 0.5), x + "," + (y + 0.5));
    left.push(-x + "," + (y - 0.5), -x + "," + (y + 0.5));
  }
  return [...right, ...left.reverse()].join(" ");
}
export const coverageOutline = outline();
