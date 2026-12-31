import { indexCell } from "./cell";
import { drawStreets } from "./streets";
import type { Directory, Street, Selection } from "./places";
import {
  detailZoom,
  neighborhoodZoom,
  project,
  terrainOutline,
  worldHeight,
  worldWidth,
  type Camera,
  type Point,
} from "./geometry";
import { blockSize, paintBlock } from "./neighborhood";

export type Town = Point & { name: string };
type Cell = ReturnType<typeof indexCell>;
type World = { cells: string[]; towns: Town[] };
type Sheet = number[][];

async function download(file: string, signal: AbortSignal) {
  const response = await fetch("/map/" + file, { signal });
  if (!response.ok || !response.body) throw Error("Missing map data");
  return response;
}

async function unpack(file: string, signal: AbortSignal) {
  const response = await download(file, signal);
  return new Response(response.body!.pipeThrough(new DecompressionStream("gzip")));
}

export function createRenderer(
  canvas: HTMLCanvasElement,
  paintMarkers: (view: Camera) => void,
  ready: (towns: Town[]) => void,
  onDirectory: (directory: Directory) => void,
  progress: (busy: boolean, low: number, high: number) => void,
  fail: () => void,
) {
  const ctx = canvas.getContext("2d")!;
  const controller = new AbortController();
  const { signal } = controller;
  const cells = new Map<string, Cell>();
  const images = new Map<string, ImageBitmap>();
  const blocks = new Map<string, ImageBitmap>();
  const pending = new Set<string>();
  let available: Set<string> | undefined;
  let sprites: Sheet | undefined;
  let frame = 0;
  let view: Camera | undefined;
  let streets: Street[] = [];
  let selected: Selection | undefined;
  function schedule() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(draw);
  }
  function load(key: string, fn: () => Promise<void>) {
    if (pending.has(key) || signal.aborted) return;
    pending.add(key);
    void fn().then(
      () => {
        pending.delete(key);
        schedule();
      },
      () => {
        if (!signal.aborted) fail();
      },
    );
  }
  load("places", async () => {
    const data: Directory = await (await unpack("places.bin", signal)).json();
    streets = [...data.streets].sort((a, b) => b.width - a.width);
    if (!signal.aborted) onDirectory(data);
  });
  load("world", async () => {
    const world: World = await (await download("world.json", signal)).json();
    available = new Set(world.cells);
    // Some spawn-selection centers are in fields outside the town.
    const centers: Record<string, Point> = {
      Muldraugh: { x: 10900, y: 9830 },
      Riverside: { x: 6440, y: 5290 },
      "Valley Station": { x: 12704, y: 6432 },
      Ekron: { x: 800, y: 9824 },
      Irvington: { x: 2464, y: 13920 },
      Brandenburg: { x: 2016, y: 6176 },
    };
    if (!signal.aborted) ready(world.towns.map((t) => ({ ...t, ...centers[t.name] })));
  });

  const used = new Set<string>();
  function picture(name: string) {
    used.add(name);
    const image = images.get(name);
    if (!image)
      load(name, async () => {
        const blob = await (await download(name, signal)).blob();
        const bitmap = await createImageBitmap(blob);
        if (signal.aborted) bitmap.close();
        else images.set(name, bitmap);
      });
    return image;
  }

  // Far views reuse the game's terrain pyramid in both projections.
  // Local tile coordinates keep rounding errors small when rotating the map.
  function terrain(c: Camera, w: number, h: number) {
    const iso = c.map === "iso";
    const pixels = c.zoom * (iso ? 0.5 : 1);
    const level = pixels < 0.1 ? 4 : pixels < 0.4 ? 2 : 0;
    const size = 1024 * 2 ** level;
    const radiusX = (iso ? w + 2 * h : w) / c.zoom,
      radiusY = iso ? radiusX : h / c.zoom;
    const left = Math.max(0, Math.floor((c.x - radiusX) / size));
    const top = Math.max(0, Math.floor((c.y - radiusY) / size));
    const right = Math.min(worldWidth, c.x + radiusX),
      bottom = Math.min(worldHeight, c.y + radiusY);
    ctx.save();
    if (iso) ctx.transform(0.5, 0.25, -0.5, 0.25, 0, 0);
    ctx.scale(c.zoom, c.zoom);
    ctx.translate(-c.x, -c.y);
    ctx.beginPath();
    for (const [x, y] of terrainOutline) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.clip();
    ctx.imageSmoothingEnabled = iso || pixels < 3;
    const bleed = 0.6 / pixels;
    for (let x = left; x * size < right; x++)
      for (let y = top; y * size < bottom; y++) {
        const center = project(c, (x + 0.5) * size, (y + 0.5) * size);
        if (
          Math.abs(center.x) > w + (size * c.zoom) / 2 ||
          Math.abs(center.y) > h + (size * c.zoom) / (iso ? 4 : 2)
        )
          continue;
        const image = picture("t" + level + "_" + x + "_" + y + ".webp");
        if (image)
          ctx.drawImage(
            image,
            x * size - bleed,
            y * size - bleed,
            size + 2 * bleed,
            size + 2 * bleed,
          );
      }
    ctx.restore();
  }

  function getCell(x: number, y: number) {
    const key = (x >> 8) + "_" + (y >> 8);
    if (!available?.has(key)) return;
    used.add(key);
    const cell = cells.get(key);
    if (!cell)
      load(key, async () => {
        const data = await (await unpack(key + ".bin", signal)).arrayBuffer();
        cells.set(key, indexCell(new Uint16Array(data)));
      });
    return cell;
  }

  // Cache the intermediate view in world-aligned blocks. Panning across
  // town then redraws only the newly exposed strips of miniature sprites.
  function neighborhood(c: Camera, w: number, h: number, rects: Sheet) {
    const sheet = picture("mini.webp");
    if (!sheet) return;
    let budget = 6;
    const radius = (w + 2 * h) / c.zoom + 8;
    const scale = c.zoom / 8;
    for (let z = Math.min(c.floor, 0); z <= c.floor; z++) {
      const left = Math.max(0, Math.floor((c.x + 3 * z - radius) / blockSize));
      const top = Math.max(0, Math.floor((c.y + 3 * z - radius) / blockSize));
      const right = Math.min(worldWidth, c.x + 3 * z + radius),
        bottom = Math.min(worldHeight, c.y + 3 * z + radius);
      for (let bx = left; bx * blockSize < right; bx++)
        for (let by = top; by * blockSize < bottom; by++) {
          const x = bx * blockSize,
            y = by * blockSize;
          const p = project(c, x, y, z);
          if (Math.abs(p.x) > w + 256 * scale || p.y > h + 12 * scale || p.y < -h - 256 * scale)
            continue;
          const cell = getCell(x, y);
          const floor = cell?.floors.get(z);
          if (!floor || !cell?.hasBlock(z, bx, by)) continue;
          const key = [bx, by, z, c.walls].join("/");
          used.add(key);
          let block = blocks.get(key);
          if (!block) {
            if (!budget) {
              schedule();
              continue;
            }
            budget--;
            block = paintBlock(sheet, rects, cell, floor, bx, by, !!c.walls);
            blocks.set(key, block);
          }
          ctx.drawImage(block, p.x - 256 * scale, p.y - 12 * scale, 512 * scale, 268 * scale);
        }
    }
  }

  function isometric(c: Camera, w: number, h: number) {
    if (c.zoom < neighborhoodZoom) {
      terrain(c, w, h);
      return;
    }
    if (c.zoom < detailZoom && c.floor >= 0) terrain(c, w, h);
    if (!sprites) {
      load("sprites", async () => {
        sprites = await (await unpack("sprites.bin", signal)).json();
      });
      return;
    }
    if (c.zoom < detailZoom) {
      neighborhood(c, w, h, sprites);
      return;
    }
    const scale = c.zoom / 128;
    ctx.imageSmoothingEnabled = c.zoom < 64;
    // Paint diagonal rows from back to front. An upper floor displaces
    // its projected origin by 192 source pixels per level.
    const across = Math.ceil((w * 2) / c.zoom) + 2;
    const down = Math.ceil((h * 4) / c.zoom) + 1;
    const center = Math.floor(c.x + c.y);
    const diff = c.x - c.y;
    for (let z = Math.min(0, c.floor); z <= c.floor; z++) {
      const row = center + z * 6;
      for (let sum = row - down; sum <= row + down + 8; sum++) {
        const end = Math.min(19967, Math.floor((sum + diff + across) / 2));
        for (let x = Math.max(0, Math.ceil((sum + diff - across) / 2)); x <= end; x++) {
          const y = sum - x;
          if (y < 0 || y >= 16128) continue;
          const cell = getCell(x, y);
          if (!cell) continue;
          const pos = cell.floors.get(z)?.[(y % 256) * 256 + (x % 256)];
          if (!pos) continue;
          const p = project(c, x + 0.5, y + 0.5, z);
          for (let i = 1; i <= cell.words[pos]; i++) {
            const [id, sx, sy, sw, sh, ox, oy, wall] = sprites[cell.words[pos + i]];
            const bitmap = picture("a" + id + ".webp");
            if (c.walls) ctx.globalAlpha = wall ? 0.2 : 1;
            if (bitmap)
              ctx.drawImage(
                bitmap,
                sx,
                sy,
                sw,
                sh,
                p.x + ox * scale,
                p.y + oy * scale,
                sw * scale * 2,
                sh * scale * 2,
              );
          }
        }
      }
    }
  }
  function draw() {
    frame = 0;
    if (!view) return;
    paintMarkers(view);
    if (!available) return;
    const w = canvas.clientWidth / 2,
      h = canvas.clientHeight / 2;
    const ratio = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== Math.round(2 * w * ratio) || canvas.height !== Math.round(2 * h * ratio)) {
      canvas.width = Math.round(2 * w * ratio);
      canvas.height = Math.round(2 * h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, canvas.width / 2, canvas.height / 2);
    ctx.clearRect(-w, -h, w * 2, h * 2);
    used.clear();
    if (view.map === "top") terrain(view, w, h);
    else isometric(view, w, h);
    ctx.globalAlpha = 1;
    drawStreets(ctx, view, w, h, streets, selected);
    let low = 0,
      high = 0;
    for (const [key, cell] of cells) {
      if (!used.has(key)) continue;
      for (const level of cell.floors.keys()) {
        low = Math.min(low, level);
        high = Math.max(high, level);
      }
    }
    progress(pending.size > 0 || frame !== 0, low, high);
    for (const [key, block] of blocks) {
      if (blocks.size <= 48) break;
      if (!used.has(key)) {
        blocks.delete(key);
        block.close();
      }
    }
    for (const [name, image] of images) {
      if (images.size <= 24) break;
      if (!used.has(name)) {
        images.delete(name);
        image.close();
      }
    }
    for (const key of cells.keys()) if (cells.size > 8 && !used.has(key)) cells.delete(key);
  }
  const resize = new ResizeObserver(schedule);
  resize.observe(canvas);
  return {
    highlight(selection?: Selection) {
      selected = selection;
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
      for (const image of images.values()) image.close();
      for (const block of blocks.values()) block.close();
    },
  };
}
