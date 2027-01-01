import { expect, test } from "vitest";
import { camera, needsSprites, unproject } from "./geometry";
import { coverage, needsRefill, paddedRegion, useMini, visibleFloors, type Region } from "./detail";

const firehouse: Region = {
  camera: camera({ x: 8142.31964, y: 11733.33024, zoom: 15.890725 }),
  w: 599,
  h: 245,
  ratio: 1,
};
function pan(x: number, y: number) {
  return {
    ...firehouse,
    camera: camera({ ...firehouse.camera, ...unproject(firehouse.camera, x, y) }),
  };
}
test("the Firehouse uses full sprites on both sides of the old 16px cutoff", () => {
  expect(useMini(firehouse)).toBe(false);
  expect(useMini({ ...firehouse, camera: camera({ zoom: 16 }) })).toBe(false);
  const town = { ...firehouse, camera: camera({ zoom: 7 }) };
  expect(useMini(town)).toBe(true);
  expect(useMini({ ...town, ratio: 2 })).toBe(false);
  expect(needsSprites(camera({ zoom: 5 }), 2)).toBe(true);
});
test("a nearby pan stays usable while the worker refills before reaching the edge", () => {
  const cold = paddedRegion(firehouse, false);
  const warm = paddedRegion(firehouse, true);
  expect(needsRefill(cold, firehouse, warm)).toBe(true);
  expect(needsRefill(warm, firehouse, warm)).toBe(false);
  for (const next of [pan(446, 42), pan(-446, -42), pan(0, 445)]) {
    expect(coverage(cold, next).usable).toBe(false);
    expect(coverage(warm, next).usable).toBe(true);
    expect(needsRefill(warm, next, paddedRegion(next, true))).toBe(true);
  }
  expect(coverage(warm, pan(1500, 0)).usable).toBe(false);
});
test("small zoom steps keep coverage but ask for a native-scale repaint", () => {
  const warm = paddedRegion(firehouse, true);
  const zoomed = { ...firehouse, camera: camera({ ...firehouse.camera, zoom: 16.1 }) };
  expect(coverage(warm, zoomed)).toMatchObject({ usable: true, sharp: false });
  expect(needsRefill(warm, zoomed, paddedRegion(zoomed, true))).toBe(true);
  expect(
    coverage(warm, { ...firehouse, camera: camera({ ...firehouse.camera, floor: 1 }) }).usable,
  ).toBe(false);
});
test("prefetch respects the pixel budget and leaves floor controls local", () => {
  for (const view of [
    firehouse,
    { ...firehouse, ratio: 2 },
    { ...firehouse, w: 164, h: 295, ratio: 2 },
  ]) {
    const warm = paddedRegion(view, true);
    expect(warm.w * warm.h * 4 * view.ratio ** 2).toBeLessThanOrEqual(6000000);
    expect(warm.w).toBeGreaterThan(paddedRegion(view, false).w);
  }
  const bounds = [
    { x: 31, y: 45, low: 0, high: 1 },
    { x: 34, y: 46, low: -2, high: 5 },
  ];
  expect(visibleFloors(firehouse, bounds)).toEqual({ low: 0, high: 1 });
  expect(
    visibleFloors(
      { ...firehouse, camera: camera({ x: 34 * 256 + 128, y: 46 * 256 + 128 }) },
      bounds,
    ),
  ).toEqual({ low: -2, high: 5 });
});
