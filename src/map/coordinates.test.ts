import { expect, test } from "vitest";
import { trackerSearch } from "../tracker/trackerSearch";
import { blockZoom, coordinateResults, formatPoint, gridStep } from "./coordinates";
import { camera, centerOn, project, unproject, worldHeight, worldWidth } from "./geometry";

test("short coordinates find an area first while preserving exact tile search", () => {
  const firehouse = { x: 8137.6, y: 11731.9 };
  expect(formatPoint(firehouse)).toBe("81, 117");
  expect(coordinateResults(formatPoint(firehouse))).toEqual([
    { x: 8150, y: 11750, block: true },
    { x: 81, y: 117, block: false },
  ]);
  expect(coordinateResults("81 117")).toEqual(coordinateResults("81,117"));
  expect(coordinateResults(formatPoint(firehouse, true))).toEqual([
    { x: 8137, y: 11731, block: false },
  ]);
});

test("partial areas stay inside the world and malformed coordinates are ignored", () => {
  const last = coordinateResults("199,161")[0];
  expect(last.x).toBe((19900 + worldWidth) / 2);
  expect(last.y).toBe((16100 + worldHeight) / 2);
  expect(formatPoint(last)).toBe("199, 161");
  for (const term of ["-1, 11", "19968, 0", "80,16128", "4,5,6", "Oak St"]) {
    expect(coordinateResults(term)).toEqual([]);
  }
});

test("area searches fit the entire diamond and the grid adapts to scale", () => {
  for (const [width, height] of [
    [360, 600],
    [1366, 660],
    [720, 288],
  ]) {
    const zoom = blockZoom(width, height);
    expect(100 * zoom).toBeLessThan(width);
    expect(50 * zoom).toBeLessThan(height);
  }
  expect([0.04, 0.2, 3, 20].map(gridStep)).toEqual([1000, 100, 10, 1]);
});

test("jumping centers the player's floor, clears search and preserves map display settings", () => {
  const c = camera({ world: true, place: "rosewood", grid: true, coords: "exact" });
  for (const z of [-1, 0, 2.2]) {
    const p = { x: 8201, y: 11701, z };
    const next = centerOn(c, p, 18);
    expect(project(next, p.x, p.y, Math.floor(z))).toEqual({ x: 0, y: 0 });
    expect(unproject(next, 0, 0, next.floor)).toEqual({ x: p.x, y: p.y });
    expect(next.place).toBeUndefined();
    expect(next.world).toBeUndefined();
    expect(trackerSearch(next)).toMatchObject({ grid: true, coords: "exact" });
  }
  expect(trackerSearch({ map: "iso", grid: "yes", coords: 12 })).toEqual({ map: "iso" });
  expect(trackerSearch({ grid: true, coords: "exact" })).toEqual({});
});
