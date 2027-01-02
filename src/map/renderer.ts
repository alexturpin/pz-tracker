import { drawStreets, labelStreets } from "./streets";
import type { Pin } from "../tracker/model";
import { drawGrid } from "./coordinates";
import type { Directory, Street, Selection } from "./places";
import { needsSprites, neighborhoodZoom, type Camera, type Point } from "./geometry";
import { download, tiles, tileLevel, unpack } from "./tiles";
import {
  coverage,
  visibleFloors,
  needsRefill,
  paddedRegion,
  type Detail,
  type RenderRequest,
  type Setup,
} from "./detail";

export type Town = Point & { name: string };
type World = Setup & { towns: Town[]; tiles: string[] };

export function createRenderer(
  canvas: HTMLCanvasElement,
  paintMarkers: (view: Camera) => void,
  ready: (towns: Town[]) => void,
  onDirectory: (directory: Directory) => void,
  progress: (busy: boolean, low: number, high: number) => void,
  fail: () => void,
) {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const controller = new AbortController();
  const { signal } = controller;
  const images = new Map<string, ImageBitmap>();
  const pending = new Set<string>();
  let available: Set<string> | undefined;
  let world: World;
  let frame = 0;
  let view: Camera | undefined;
  let streets: Street[] = [];
  let selected: Selection | undefined;
  let pins: Pin[] = [];
  let worker: Worker | undefined;
  let detail: Detail | undefined;
  let rendering: RenderRequest | undefined;
  let cancelling = false;
  let failedRefill: Camera | undefined;
  let refillTimer: number | undefined;
  const missed = new Set<string>();
  const prefetch = !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    ?.saveData;
  let failed = false;
  function schedule() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(draw);
  }
  function error() {
    if (!signal.aborted && !failed) {
      failed = true;
      fail();
    }
  }
  async function init() {
    world = await (await download("world.json", "", signal)).json();
    if (signal.aborted) return;
    available = new Set(world.tiles);
    // Some spawn-selection centers are in fields outside the town.
    const centers: Record<string, Point> = {
      Muldraugh: { x: 10900, y: 9830 },
      Riverside: { x: 6440, y: 5290 },
      "Valley Station": { x: 12704, y: 6432 },
      Ekron: { x: 800, y: 9824 },
      Irvington: { x: 2464, y: 13920 },
      Brandenburg: { x: 2016, y: 6176 },
    };
    ready(world.towns.map((t) => ({ ...t, ...centers[t.name] })));
    schedule();
    const data: Directory = await (await unpack("places.bin", "", signal)).json();
    if (signal.aborted) return;
    streets = labelStreets(data.streets);
    onDirectory(data);
    schedule();
  }
  void init().catch(error);

  async function fetchTile(name: string, background: boolean) {
    pending.add(name);
    const blob = await (await download(name, world.version, signal, background)).blob();
    const image = await createImageBitmap(blob);
    pending.delete(name);
    if (signal.aborted) image.close();
    else {
      images.set(name, image);
      schedule();
    }
  }

  function terrain(c: Camera, w: number, h: number, ratio: number) {
    const level = tileLevel(c.zoom * ratio);
    const requests = new Set<string>();
    const used = new Set<string>();
    let missing = false;
    function request(name: string) {
      if (!images.has(name) && available!.has(name)) requests.add(name);
    }
    // A pair of tiny overview images provides continuous coverage on
    // cold starts and jumps to places the user hasn't visited.
    for (const t of tiles(c, w, h, 7)) request(t.name);
    const visible = tiles(c, w, h, level);
    for (const t of visible)
      if (!images.has(t.name) && available!.has(t.name)) {
        missing = true;
        request(t.name);
      }
    // Reproject cached parent levels while the visible tiles are in flight.
    // Snap shared edges once in device pixels to avoid hairline seams.
    const last = missing ? Math.max(level - 1, 0) : level;
    for (let l = missing ? 7 : level; l >= last; l--) {
      for (const t of l === level ? visible : tiles(c, w, h, l)) {
        const image = images.get(t.name);
        if (!image) continue;
        used.add(t.name);
        const x = Math.round((t.x + w) * ratio),
          y = Math.round((t.y + h) * ratio);
        ctx.drawImage(
          image,
          x,
          y,
          Math.round((t.x + w + t.size) * ratio) - x,
          Math.round((t.y + h + t.size) * ratio) - y,
        );
      }
    }
    // Rebuild priorities every frame so rapid zooms never queue a backlog.
    const foreground = new Set(requests);
    if (prefetch && !missing && used.size < 48) {
      const margin = Math.min(1024, Math.max(320, c.zoom * 52));
      for (const t of tiles(c, w, h, level, margin)) {
        if (used.size >= 52) break;
        if (!available!.has(t.name)) continue;
        used.add(t.name);
        if (!missed.has(t.name)) request(t.name);
      }
    }
    for (const name of requests) {
      const background = !foreground.has(name);
      if (pending.size >= (background ? 2 : 6) || failed) break;
      if (!pending.has(name))
        void fetchTile(name, background).catch(() => {
          pending.delete(name);
          if (background) {
            missed.add(name);
            schedule();
          } else error();
        });
    }
    for (const [key, image] of images) {
      if (images.size <= 56) break;
      if (used.has(key) || key.startsWith("i7_") || requests.has(key)) continue;
      images.delete(key);
      image.close();
    }
    return missing;
  }

  function requestDetail(region: RenderRequest) {
    if (rendering || failed) return;
    if (!worker) {
      worker = new Worker(new URL("./detail.worker.ts", import.meta.url), { type: "module" });
      worker.onerror = error;
      worker.onmessage = ({ data }: MessageEvent<Detail | null>) => {
        const background = rendering?.background;
        rendering = undefined;
        if (signal.aborted || cancelling) {
          cancelling = false;
          data?.image?.close();
          schedule();
          return;
        }
        if (!data) {
          // The user may have panned into the failed region in the
          // meantime. Retry just the visible area if it needs a frame.
          if (!background) error();
          else {
            failedRefill = view;
            schedule();
          }
          return;
        }
        detail?.image?.close();
        detail = data;
        schedule();
      };
      worker.postMessage({ cells: world.cells, version: world.version } satisfies Setup);
    }
    rendering = region;
    worker.postMessage(region);
  }

  function draw() {
    frame = 0;
    if (!view) return;
    paintMarkers(view);
    if (!available) return;
    const w = canvas.clientWidth / 2,
      h = canvas.clientHeight / 2;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== Math.round(2 * w * ratio) || canvas.height !== Math.round(2 * h * ratio)) {
      canvas.width = Math.round(2 * w * ratio);
      canvas.height = Math.round(2 * h * ratio);
    }
    ctx.resetTransform();
    ctx.fillStyle = "#1d211b";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const buildings = view.zoom >= neighborhoodZoom;
    const waitingForTiles = (!buildings || view.floor >= 0) && terrain(view, w, h, ratio);
    ctx.setTransform(ratio, 0, 0, ratio, canvas.width / 2, canvas.height / 2);
    // Draw a single, complete sprite frame over the matching isometric
    // preview. Overscan gives us room to pan while the worker fills in.
    const viewport = { camera: view, w, h, ratio };
    const cached = detail && coverage(detail, viewport);
    if (buildings && detail?.image && cached) {
      const { scale, p, dx, dy, sameLayers, covers } = cached;
      if (scale >= 0.55 && scale <= 2.5 && (sameLayers || covers)) {
        const native = Math.abs(scale - 1) < 0.00001 && detail.ratio === ratio;
        ctx.imageSmoothingEnabled = view.zoom < 64;
        if (native) {
          // Preserve a one-to-one device-pixel mapping when panning.
          ctx.resetTransform();
          const width = Math.round(2 * dx * ratio),
            height = Math.round(2 * dy * ratio);
          ctx.drawImage(
            detail.image,
            Math.round((canvas.width - width) / 2 + p.x * ratio),
            Math.round((canvas.height - height) / 2 + p.y * ratio),
            width,
            height,
          );
          ctx.setTransform(ratio, 0, 0, ratio, canvas.width / 2, canvas.height / 2);
        } else ctx.drawImage(detail.image, p.x - dx, p.y - dy, dx * 2, dy * 2);
        ctx.imageSmoothingEnabled = true;
      }
    }
    window.clearTimeout(refillTimer);
    const fresh = cached?.usable;
    if (
      rendering?.background &&
      !cancelling &&
      (!buildings || !coverage(rendering, viewport).usable)
    ) {
      cancelling = true;
      worker?.postMessage("cancel");
    }
    if (buildings && !rendering) {
      if (!fresh) requestDetail(paddedRegion(viewport, false));
      else if (detail && view !== failedRefill && needsSprites(view, ratio)) {
        // Once movement settles, draw beyond all four edges. Recenter
        // the buffer before the user has panned as far as its boundary.
        const target = paddedRegion(viewport, prefetch);
        if (needsRefill(detail, viewport, target)) {
          // Start replenishing during long drags instead of waiting
          // for the user to stop at the edge of the cached image.
          if (detail.w > w + 112 && cached.sharp) requestDetail(target);
          else refillTimer = window.setTimeout(() => requestDetail(target), 180);
        }
      }
    }
    if (view.grid) drawGrid(ctx, view, w, h);
    drawStreets(ctx, view, w, h, streets, selected, pins);
    const { low, high } = visibleFloors(viewport, detail?.bounds ?? []);
    progress(buildings && needsSprites(view, ratio) ? !fresh : waitingForTiles, low, high);
  }
  const resize = new ResizeObserver(schedule);
  resize.observe(canvas);
  return {
    highlight(selection: Selection | undefined, markers: Pin[]) {
      selected = selection;
      pins = markers;
      schedule();
    },
    render(c: Camera) {
      view = c;
      schedule();
    },
    dispose() {
      controller.abort();
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(refillTimer);
      worker?.terminate();
      detail?.image?.close();
      for (const image of images.values()) image.close();
    },
  };
}
