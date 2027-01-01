import { expect, test } from "vitest";
import { camera, needsSprites, project } from "./geometry";
import { tileLevel, tiles } from "./tiles";

test("town views reuse baked tiles unless a layer needs live sprites", () => {
  const town = camera({ zoom: 5 });
  expect(needsSprites(town)).toBe(false);
  expect(needsSprites({ ...town, walls: "faded" })).toBe(true);
  expect(needsSprites({ ...town, floor: 1 })).toBe(true);
  expect(needsSprites({ ...town, floor: -1 })).toBe(true);
  expect(needsSprites({ ...town, zoom: 6 })).toBe(true);
});

test("each preview level and the detailed scene share the same world anchor", () => {
  for (let level = 0; level <= 7; level++) {
    const c = camera({ x: 8451.42, y: 11577.18, zoom: 4 / 2 ** level });
    expect(tileLevel(c.zoom)).toBe(level);
    const center = tiles(c, 640, 360, level)[0];
    const col = Math.floor((8192 + (c.x - c.y) / 2) / (128 * 2 ** level));
    const row = Math.floor((c.x + c.y) / 4 / (128 * 2 ** level));
    expect(center.name).toBe(`i${level}_${col}_${row}.webp`);
    expect(center.size).toBe(512);
    const u = col * 128 * 2 ** level - 8192,
      v = row * 128 * 2 ** level;
    const p = project(c, u + 2 * v, 2 * v - u);
    expect(center.x).toBeCloseTo(p.x);
    expect(center.y).toBeCloseTo(p.y);
  }
});
test("fractional zoom and panning retain full coverage at both limits", () => {
  for (const zoom of [0.012, 0.27, 3.99, 160]) {
    const c = camera({ zoom, x: 7300.523, y: 6011.34 });
    const level = tileLevel(zoom);
    const visible = tiles(c, 620, 378, level);
    for (const x of [-620, 0, 619])
      for (const y of [-378, 0, 377])
        expect(
          visible.filter((t) => x >= t.x && x < t.x + t.size && y >= t.y && y < t.y + t.size),
        ).toHaveLength(1);
    const warm = new Set(tiles(c, 620, 378, level, 96).map((t) => t.name));
    expect(visible.every((t) => warm.has(t.name))).toBe(true);
  }
});
