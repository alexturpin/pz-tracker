import { camera, frameCamera, unproject, zoomBy, type Camera, type Point } from "./geometry";

export function gestures(
  canvas: Pick<
    HTMLCanvasElement,
    "addEventListener" | "setPointerCapture" | "getBoundingClientRect"
  >,
  get: () => Camera,
  move: (next: Camera) => void,
  place?: (offset: Point) => void,
  wheelTarget: Pick<HTMLElement, "addEventListener"> = canvas,
) {
  const pointers = new Map<number, Point>();
  let tap: Point | undefined;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  function point(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 };
  }
  function pan(c: Camera, dx: number, dy: number) {
    move(camera({ ...c, world: undefined, ...unproject(c, dx, dy) }));
  }
  function zoom(ratio: number, from: Point, to = from) {
    const c = get();
    const { width, height } = canvas.getBoundingClientRect();
    const next = frameCamera(zoomBy(c, ratio), width, height);
    if (next.world) return;
    // Anchor against the clamped scale so hitting either limit doesn't shift the map.
    const anchor = unproject(c, from.x, from.y);
    const target = unproject(next, to.x, to.y);
    move(camera({ ...next, x: next.x + (anchor.x - target.x), y: next.y + (anchor.y - target.y) }));
  }
  function pinch() {
    const [a, b] = pointers.values();
    return {
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, point(e));
      tap = place && pointers.size === 1 ? pointers.get(e.pointerId) : undefined;
    },
    options,
  );
  function release(e: PointerEvent) {
    if (pointers.delete(e.pointerId)) tap = undefined;
  }
  canvas.addEventListener("lostpointercapture", release, options);
  canvas.addEventListener("pointercancel", release, options);
  canvas.addEventListener(
    "pointerup",
    (e) => {
      if (!pointers.has(e.pointerId)) return;
      const to = point(e);
      if (tap && Math.hypot(to.x - tap.x, to.y - tap.y) <= 6) place?.(to);
      release(e);
    },
    options,
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      const from = pointers.get(e.pointerId);
      if (!from) return;
      const before = pointers.size > 1 ? pinch() : undefined;
      const to = point(e);
      if (tap && Math.hypot(to.x - tap.x, to.y - tap.y) <= 6) return;
      tap = undefined;
      pointers.set(e.pointerId, to);
      if (before) {
        const after = pinch();
        zoom(after.distance / before.distance, before.center, after.center);
      } else pan(get(), from.x - to.x, from.y - to.y);
    },
    options,
  );
  wheelTarget.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode ? 16 : 1);
      zoom(Math.exp(Math.max(-0.6, Math.min(0.6, -delta * 0.0025))), point(e));
    },
    { ...options, passive: false },
  );
  if (!place) canvas.addEventListener("dblclick", (e) => zoom(2, point(e)), options);
  canvas.addEventListener(
    "keydown",
    (e) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const c = get();
      switch (e.key) {
        case "Enter":
          if (!place) return;
          place({ x: 0, y: 0 });
          break;
        case "ArrowLeft":
          pan(c, -80, 0);
          break;
        case "ArrowRight":
          pan(c, 80, 0);
          break;
        case "ArrowUp":
          pan(c, 0, -80);
          break;
        case "ArrowDown":
          pan(c, 0, 80);
          break;
        case "+":
        case "=":
          move(zoomBy(c, 1.5));
          break;
        case "-":
          move(zoomBy(c, 1 / 1.5));
          break;
        default:
          return;
      }
      e.preventDefault();
    },
    options,
  );
  return () => controller.abort();
}
