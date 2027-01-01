import { indexCell } from "./cell";
import { needsSprites, project, worldHeight, worldWidth } from "./geometry";
import {
  touchesCell,
  useMini,
  type Detail,
  type Region,
  type RenderRequest,
  type Setup,
} from "./detail";
import { download, unpack } from "./tiles";

const cells = new Map<string, ReturnType<typeof indexCell>>();
const sheets = new Map<number, ImageBitmap>();
let available: Set<string>;
let version: string;
let sprites: number[][];

async function loadSheet(id: number, signal: AbortSignal, background: boolean) {
  const blob = await (
    await download(id === -1 ? "mini.webp" : "a" + id + ".webp", version, signal, background)
  ).blob();
  const image = await createImageBitmap(blob);
  if (signal.aborted) image.close();
  else sheets.set(id, image);
}

// Collect only cells touching the padded viewport. Each floor moves the
// corresponding ground coordinates by three squares on both axes.
async function loadCells(region: RenderRequest, signal: AbortSignal) {
  const { camera: c, w, h, background } = region;
  const radius = (w + 2 * h) / c.zoom + 9;
  const min = 3 * Math.min(c.floor, 0),
    max = 3 * c.floor;
  const used = new Set<string>();
  const pending: Promise<void>[] = [];
  for (
    let x = Math.max(0, Math.floor((c.x - radius + min) / 256));
    x * 256 < c.x + radius + max;
    x++
  )
    for (
      let y = Math.max(0, Math.floor((c.y - radius + min) / 256));
      y * 256 < c.y + radius + max;
      y++
    ) {
      if (!touchesCell(region, x, y)) continue;
      const key = x + "_" + y;
      if (!available.has(key)) continue;
      used.add(key);
      if (!cells.has(key)) pending.push(loadCell(key, signal, background));
    }
  if (needsSprites(c, region.ratio) && !sprites)
    pending.push(
      unpack("sprites.bin", version, signal, background).then(async (r) => {
        sprites = await r.json();
      }),
    );
  if (needsSprites(c, region.ratio) && useMini(region) && !sheets.has(-1))
    pending.push(loadSheet(-1, signal, background));
  await Promise.all(pending);
  signal.throwIfAborted();
  for (const key of cells.keys()) if (cells.size > 14 && !used.has(key)) cells.delete(key);
  return Array.from(used, (key) => {
    const [x, y] = key.split("_").map(Number);
    const levels = [...cells.get(key)!.floors.keys()];
    return { x, y, low: Math.min(0, ...levels), high: Math.max(0, ...levels) };
  });
}

async function loadCell(key: string, signal: AbortSignal, background: boolean) {
  const data = await (await unpack(key + ".bin", version, signal, background)).arrayBuffer();
  signal.throwIfAborted();
  cells.set(key, indexCell(new Uint16Array(data)));
}

// Traverse each diagonal back to front. Pass one finds the exact sprite
// sheets required, pass two draws only once all of them are decoded.
function visit({ camera: c, w, h }: Region, paint: (id: number, x: number, y: number) => void) {
  const across = Math.ceil((w * 2) / c.zoom) + 2;
  const down = Math.ceil((h * 4) / c.zoom) + 1;
  const center = Math.floor(c.x + c.y);
  const diff = c.x - c.y;
  for (let z = Math.min(0, c.floor); z <= c.floor; z++) {
    const row = center + z * 6;
    for (let sum = row - down; sum <= row + down + 8; sum++) {
      const end = Math.min(worldWidth - 1, Math.floor((sum + diff + across) / 2));
      for (let x = Math.max(0, Math.ceil((sum + diff - across) / 2)); x <= end; x++) {
        const y = sum - x;
        if (y < 0 || y >= worldHeight) continue;
        const cell = cells.get((x >> 8) + "_" + (y >> 8));
        const pos = cell?.floors.get(z)?.[(y % 256) * 256 + (x % 256)];
        if (!cell || !pos) continue;
        const p = project(c, x + 0.5, y + 0.5, z);
        for (let i = 1; i <= cell.words[pos]; i++) paint(cell.words[pos + i], p.x, p.y);
      }
    }
  }
}

async function render(region: RenderRequest, signal: AbortSignal) {
  const { camera: c, w, h } = region;
  const bounds = await loadCells(region, signal);
  if (!needsSprites(c, region.ratio)) {
    self.postMessage({ ...region, bounds } satisfies Detail);
    return;
  }
  const mini = useMini(region);
  if (!mini) {
    const needed = new Set<number>();
    visit(region, (id) => needed.add(sprites[id][0]));
    for (const [id, sheet] of sheets)
      if (sheets.size > 20 && id !== -1 && !needed.has(id)) {
        sheets.delete(id);
        sheet.close();
      }
    const missing = [...needed].filter((id) => !sheets.has(id));
    await Promise.all(
      Array.from({ length: Math.min(missing.length, region.background ? 2 : 6) }, async () => {
        while (missing.length && !signal.aborted)
          await loadSheet(missing.pop()!, signal, region.background);
      }),
    );
  }
  signal.throwIfAborted();
  // Rasterize the miniature atlas at its native size on an integer grid.
  // Filtering each sprite separately would sample its neighbors and
  // produce a dark lattice at fractional zooms.
  const ratio = mini ? 8 / c.zoom : region.ratio;
  const buffer = new OffscreenCanvas(Math.round(2 * w * ratio), Math.round(2 * h * ratio));
  // The matching terrain tiles beneath the frame fill the antialiased
  // edges of floor diamonds. An opaque clear color leaves a dark grid.
  const ctx = buffer.getContext("2d")!;
  ctx.setTransform(ratio, 0, 0, ratio, buffer.width / 2, buffer.height / 2);
  ctx.imageSmoothingEnabled = !mini && c.zoom < 64;
  const scale = c.zoom / 128;
  visit(region, (id, x, y) => {
    const [sheet, sx, sy, sw, sh, ox, oy, wall] = sprites[id];
    if (c.walls) ctx.globalAlpha = wall ? 0.2 : 1;
    if (mini)
      ctx.drawImage(
        sheets.get(-1)!,
        (id % 128) * 8,
        (id >> 7) * 16,
        8,
        16,
        x - c.zoom / 2,
        y - 1.75 * c.zoom,
        c.zoom,
        2 * c.zoom,
      );
    else
      ctx.drawImage(
        sheets.get(sheet)!,
        sx,
        sy,
        sw,
        sh,
        x + ox * scale,
        y + oy * scale,
        sw * scale * 2,
        sh * scale * 2,
      );
  });
  const image = buffer.transferToImageBitmap();
  self.postMessage({ ...region, bounds, image } satisfies Detail, { transfer: [image] });
}

// Main thread sends only one job at a time. Background work can be
// interrupted as soon as the visible camera needs priority again.
let job: AbortController | undefined;
self.onmessage = ({ data }: MessageEvent<Setup | RenderRequest | "cancel">) => {
  if (data === "cancel") {
    job?.abort();
  } else if ("cells" in data) {
    available = new Set(data.cells);
    version = data.version;
  } else {
    const controller = new AbortController();
    job = controller;
    void render(data, controller.signal).catch(() => {
      controller.abort();
      self.postMessage(null);
    });
  }
};
