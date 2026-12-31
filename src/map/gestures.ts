import { camera, unproject, zoomBy, type Camera, type Point } from "./geometry";

export function gestures(
  canvas: Pick<HTMLCanvasElement, "addEventListener" | "setPointerCapture">,
  get: () => Camera,
  move: (next: Camera) => void,
) {
  const pointers = new Map<number, Point>();
  const controller = new AbortController();
  const options = { signal: controller.signal };
  function point(e: PointerEvent) {
    return { x: e.clientX, y: e.clientY };
  }
  function pan(c: Camera, dx: number, dy: number) {
    move(camera({ ...c, world: undefined, ...unproject(c, dx, dy) }));
  }
  function pinchDistance() {
    const [a, b] = pointers.values();
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  }
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, point(e));
    },
    options,
  );
  canvas.addEventListener("lostpointercapture", (e) => pointers.delete(e.pointerId), options);
  canvas.addEventListener(
    "pointermove",
    (e) => {
      const from = pointers.get(e.pointerId);
      if (!from) return;
      const distance = pointers.size > 1 ? pinchDistance() : undefined;
      const to = point(e);
      pointers.set(e.pointerId, to);
      if (distance) move(zoomBy(get(), pinchDistance() / distance));
      else pan(get(), from.x - to.x, from.y - to.y);
    },
    options,
  );
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode ? 16 : 1);
      move(zoomBy(get(), Math.exp(Math.max(-0.6, Math.min(0.6, -delta * 0.0025)))));
    },
    { ...options, passive: false },
  );
  canvas.addEventListener("dblclick", () => move(zoomBy(get(), 2)), options);
  canvas.addEventListener(
    "keydown",
    (e) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const c = get();
      switch (e.key) {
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
