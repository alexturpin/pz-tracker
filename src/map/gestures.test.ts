import { expect, test, vi } from "vitest";
import { camera, frameCamera, unproject, type Camera, type Point } from "./geometry";
import { gestures } from "./gestures";

function setup(place?: (offset: Point) => void, initial: Partial<Camera> = {}) {
  const rect = { left: 55, top: 130, width: 800, height: 600 };
  const canvas = Object.assign(new EventTarget(), {
    setPointerCapture: () => undefined,
    getBoundingClientRect: () => ({
      ...rect,
      x: rect.left,
      y: rect.top,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      toJSON: () => rect,
    }),
  });
  let view = frameCamera(camera({ map: "iso", zoom: 12, ...initial }), rect.width, rect.height);
  const dispose = gestures(
    canvas,
    () => view,
    (next) => {
      view = next;
    },
    place,
  );
  function fire(type: string, x: number, y: number, pointerId = 1) {
    canvas.dispatchEvent(
      Object.assign(new Event(type), {
        clientX: rect.left + rect.width / 2 + x,
        clientY: rect.top + rect.height / 2 + y,
        button: 0,
        pointerId,
        deltaY: -120,
        deltaMode: 0,
      }),
    );
  }
  function key(key: string) {
    canvas.dispatchEvent(Object.assign(new Event("keydown"), { key }));
  }
  return { fire, key, dispose, get: () => view };
}

test("wheel and double-click zoom preserve the location under the cursor up to the zoom limit", () => {
  const { fire, get } = setup(undefined, { floor: 3, zoom: 100 });
  const point = unproject(get(), -210, 90, 3);
  for (const event of ["wheel", "dblclick", "wheel"]) {
    fire(event, -210, 90);
    const next = unproject(get(), -210, 90, 3);
    expect(next.x).toBeCloseTo(point.x);
    expect(next.y).toBeCloseTo(point.y);
  }
  expect(get().zoom).toBe(160);
});

test("pinching tracks the moving midpoint and never places a pin when either finger lifts", () => {
  const place = vi.fn();
  const { fire, get } = setup(place);
  const point = unproject(get(), 150, 100);
  fire("pointerdown", 100, 100);
  fire("pointerdown", 200, 100, 2);
  fire("pointermove", 300, 100, 2);
  expect(get().zoom).toBe(24);
  const next = unproject(get(), 200, 100);
  expect(next.x).toBeCloseTo(point.x);
  expect(next.y).toBeCloseTo(point.y);
  fire("pointerup", 300, 100, 2);
  fire("pointerup", 100, 100);
  expect(place).not.toHaveBeenCalled();
});

test("pin placement distinguishes taps from drags and cancelled touches", () => {
  const place = vi.fn();
  const { fire, get, key, dispose } = setup(place);
  const initial = get();
  fire("pointerdown", 10, 10);
  fire("pointermove", 40, 10);
  expect(get().x).not.toBe(initial.x);
  fire("pointermove", 10, 10);
  fire("pointerup", 10, 10);
  fire("pointerdown", 10, 10);
  fire("pointercancel", 10, 10);
  fire("pointerup", 10, 10);
  expect(place).not.toHaveBeenCalled();
  fire("pointerdown", 10, 10);
  fire("pointermove", 11, 12);
  fire("pointerup", 11, 12);
  expect(place).toHaveBeenCalledWith({ x: 11, y: 12 });
  key("Enter");
  expect(place).toHaveBeenLastCalledWith({ x: 0, y: 0 });
  dispose();
  key("Enter");
  expect(place).toHaveBeenCalledTimes(2);
});
