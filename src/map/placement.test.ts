import { test, expect } from "vitest";
import { camera, project } from "./geometry";
import { coversFloor, rowRadius, tileAt, plumbingTiles, zoneFloor } from "./placement";
import { trackerActionSchema } from "../tracker/model";

test("coverage includes the circular boundary on all seven powered levels", () => {
  let count = 0;
  for (let y = -20; y <= 20; y++) {
    const dx = rowRadius(y);
    expect(dx ** 2 + y ** 2).toBeLessThanOrEqual(400);
    expect((dx + 1) ** 2 + y ** 2).toBeGreaterThan(400);
    count += dx * 2 + 1;
  }
  expect(count).toBe(1257);
  expect(rowRadius(12)).toBe(16);
  for (let floor = -5; floor <= 3; floor++)
    expect(coversFloor(-1, floor)).toBe(floor >= -4 && floor <= 2);
});

test("preview and placement snap to the same floor and tile at fractional zoom", () => {
  for (const floor of [-2, 0, 1]) {
    const view = camera({ x: 8100, y: 11700, zoom: 43.19, floor });
    expect(tileAt(view, project(view, 8101.99, 11698.01, floor))).toEqual({
      x: 8101,
      y: 11698,
      z: floor,
    });
    expect(tileAt(view, project(view, -1, 10, floor))).toBeUndefined();
  }
});

test("legacy pins remain valid and generator flags must be boolean", () => {
  const pin = { type: "pin", label: "Generator", x: 123, y: 456, z: 0 };
  expect(trackerActionSchema.parse(pin)).toEqual(pin);
  expect(trackerActionSchema.safeParse({ ...pin, generator: "false" }).success).toBe(false);
  expect(trackerActionSchema.safeParse({ ...pin, generator: true, rainBarrel: true }).success).toBe(
    false,
  );
  expect(trackerActionSchema.safeParse({ ...pin, rainBarrel: true, z: -17 }).success).toBe(false);
});

test("a rain barrel projects onto all nine fixture squares exactly one level down", () => {
  expect(plumbingTiles).toHaveLength(9);
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++) expect(plumbingTiles).toContainEqual({ x, y });
  for (const z of [-1, 0, 2, 29]) {
    expect(zoneFloor("rainBarrel", z, z)).toBe(z - 1);
    expect(zoneFloor("rainBarrel", z, z - 1)).toBe(z - 1);
    expect(zoneFloor("rainBarrel", z, z - 2)).toBeUndefined();
    expect(zoneFloor("rainBarrel", z, z + 1)).toBeUndefined();
    expect(zoneFloor("generator", z, z - 2)).toBe(z - 2);
  }
});
