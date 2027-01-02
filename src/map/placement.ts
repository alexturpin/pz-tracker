import {
  neighborhoodZoom,
  unproject,
  worldHeight,
  worldWidth,
  type Camera,
  type Point,
} from "./geometry";
import type { Equipment } from "../tracker/model";

export type Location = Point & { z: number };
export const equipmentLabels: Record<Equipment, string> = {
  generator: "Generator",
  rainBarrel: "Rain barrel",
};

// Build 42 GeneratorTileRange and GeneratorVerticalPowerRange. The game
// compares horizontal tile centers separately from the inclusive floor test.
export const radius = 20;
export const floorRange = 3;
export function coversFloor(z: number, floor: number) {
  return Math.abs(floor - z) <= floorRange;
}

// Build 42 checks the square immediately above a fixture and its eight
// neighbors. The zone always projects onto the fixture floor, even from above.
export function zoneFloor(kind: Equipment, z: number, floor: number) {
  if (kind === "rainBarrel") return floor === z || floor === z - 1 ? z - 1 : undefined;
  return coversFloor(z, floor) ? floor : undefined;
}

export const plumbingTiles = Array.from({ length: 9 }, (_, i) => ({
  x: (i % 3) - 1,
  y: Math.floor(i / 3) - 1,
}));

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
