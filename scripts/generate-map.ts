import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { parsePack } from "./catalog.ts";
import { convertLot, isWall, lotHeader, pyramid } from "./map.ts";
import { directory } from "./places.ts";

const media =
  process.argv[2] ??
  process.env.PZ_MEDIA_DIR ??
  "C:/Program Files (x86)/Steam/steamapps/common/ProjectZomboid/media";
const maps = join(media, "maps");
const dir = join(maps, "Muldraugh, KY");
const out = "public/map";
const read = (name: string) => readFileSync(join(dir, name));
const cells = readdirSync(dir)
  .filter((name) => /^\d+_\d+\.lotheader$/.test(name))
  .map((name) => name.split(".")[0]);
if (!cells.length) throw Error("No world cells found");
const packs = ["Tiles2x.floor", "Tiles2x"].map((name) =>
  join(media, "texturepacks", name + ".pack"),
);
const inputs = [
  ...packs,
  join(dir, "pyramid.zip"),
  ...cells.flatMap((key) => [
    join(dir, key + ".lotheader"),
    join(dir, "world_" + key + ".lotpack"),
  ]),
  ...readdirSync(maps)
    .filter((n) => n.endsWith(", KY"))
    .map((n) => join(maps, n, "map.info")),
  "scripts/generate-map.ts",
  "scripts/map.ts",
  "scripts/catalog.ts",
];
const fingerprint = createHash("sha256");
for (const file of inputs) {
  const meta = statSync(file);
  fingerprint.update(file + ":" + meta.size + ":" + meta.mtimeMs + "\n");
}
const stamp = fingerprint.digest("hex");
mkdirSync(out, { recursive: true });
const index = directory((name) => read(name).toString("utf8"));
writeFileSync(join(out, "places.bin"), gzipSync(JSON.stringify(index)));
console.log(
  `Indexed ${index.places.length} places, ${index.streets.length} streets and ${index.crossings.length} intersections.`,
);
const manifest = out + "/world.json";
if (existsSync(manifest)) {
  const previous = JSON.parse(readFileSync(manifest, "utf8"));
  if (
    previous.version === stamp &&
    previous.cells.length === cells.length &&
    readdirSync(out).length === previous.total
  ) {
    console.log("Map already generated.");
    process.exit(0);
  }
}

const towns = [{ name: "Louisville", x: 12500, y: 2200 }];
for (const folder of readdirSync(maps).filter((name) => name.endsWith(", KY"))) {
  const info = readFileSync(join(maps, folder, "map.info"), "utf8");
  const x = Number(info.match(/zoomX=(\d+)/)?.[1]),
    y = Number(info.match(/zoomY=(\d+)/)?.[1]);
  if (x && y) towns.push({ name: folder.split(",")[0], x, y });
}

async function terrain() {
  const tiles = pyramid(read("pyramid.zip"));
  const files = [];
  const tasks = [];
  for (const level of [4, 2, 0]) {
    const size = 256 * 2 ** level;
    for (let y = 0; y * size < 16128; y += 4)
      for (let x = 0; x * size < 19968; x += 4) {
        const layers = [];
        for (let row = 0; row < 4; row++)
          for (let col = 0; col < 4; col++) {
            const input = tiles.get(level + "/tile" + (x + col) + "x" + (y + row) + ".png");
            if (input) layers.push({ input, left: col * 256, top: row * 256 });
          }
        const file = "t" + level + "_" + x / 4 + "_" + y / 4 + ".webp";
        tasks.push(
          sharp({ create: { width: 1024, height: 1024, channels: 4, background: "#1d211b" } })
            .composite(layers)
            .webp({ quality: 88, effort: 1 })
            .toFile(join(out, file)),
        );
        if (tasks.length === 4) await Promise.all(tasks.splice(0));
        files.push(file);
      }
  }
  await Promise.all(tasks);
  return files;
}

function spriteNames(name: string) {
  // Tree slots are populated by the game at runtime. Use a stable
  // summer trunk and canopy for a static world preview.
  if (name.startsWith("vegetation_trees_") || name.includes("jumbo")) {
    const age = name.endsWith("_8") || name.endsWith("_10") ? 2 : 3;
    return ["e_redmaple_1_" + age, "e_redmaple_1_" + (12 + age)];
  }
  return [name];
}

async function atlas() {
  const frequency = new Map<string, number>();
  for (const key of cells) {
    const { names } = lotHeader(read(key + ".lotheader"));
    for (const name of names)
      for (const part of spriteNames(name)) frequency.set(part, (frequency.get(part) ?? 0) + 1);
  }
  const pages = packs.flatMap((pack) => parsePack(readFileSync(pack), new Set(frequency.keys())));
  const sprites = new Map(pages.flatMap((p) => p.sprites.map((s) => [s.name, s] as const)));
  // Pack the most common terrain first so rural cells need few requests.
  const order = [...sprites.values()].sort(
    (a, b) =>
      Math.floor(Math.log2(frequency.get(b.name)!)) -
        Math.floor(Math.log2(frequency.get(a.name)!)) || b.crop.height - a.crop.height,
  );
  const sheets: Buffer[] = [];
  const side = 2048;
  let x = side,
    y = side,
    height = 0;
  const rects: number[][] = [];
  const indices = new Map<string, number>();
  for (const { name, crop, padding } of order) {
    const w = crop.width + (crop.width % 2),
      h = crop.height + (crop.height % 2);
    if (x + w + 2 > side) {
      x = 2;
      y += height + 4;
      height = 0;
    }
    if (y + h + 2 > side) {
      sheets.push(Buffer.alloc(side * side * 4));
      y = 2;
      x = 2;
      height = 0;
    }
    indices.set(name, rects.length);
    rects.push([
      sheets.length - 1,
      x / 2,
      y / 2,
      w / 2,
      h / 2,
      padding.left - 64,
      padding.top - 224,
      Number(isWall(name)),
    ]);
    x += w + 4;
    height = Math.max(height, h);
  }
  for (const page of pages) {
    const { data, info } = await sharp(page.png)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    for (const s of page.sprites) {
      const [index, left, top] = rects[indices.get(s.name)!];
      const { crop } = s;
      for (let row = 0; row < crop.height; row++) {
        const start = ((crop.top + row) * info.width + crop.left) * 4;
        data.copy(
          sheets[index],
          ((top * 2 + row) * side + left * 2) * 4,
          start,
          start + crop.width * 4,
        );
      }
    }
  }
  await miniatureAtlas(rects, sheets, side);
  for (const [i, pixels] of sheets.entries()) {
    await sharp(pixels, { raw: { width: side, height: side, channels: 4 } })
      .resize(1024, 1024, { kernel: "linear" })
      .webp({ quality: 92, effort: 1 })
      .toFile(join(out, "a" + i + ".webp"));
  }
  const ids = new Map<string, number[]>();
  for (const key of cells) {
    for (const name of lotHeader(read(key + ".lotheader")).names) {
      if (!ids.has(name))
        ids.set(
          name,
          spriteNames(name)
            .map((n) => indices.get(n))
            .filter((n) => n !== undefined),
        );
    }
  }
  writeFileSync(join(out, "sprites.bin"), gzipSync(JSON.stringify(rects)));
  if (!sheets.length || !rects.length) throw Error("Missing tile textures");
  return { ids, count: sheets.length };
}

// At neighborhood scale use one small sheet instead of fetching every
// full-size texture. Each 128×256 original occupies a fixed 8×16 slot.
async function miniatureAtlas(rects: number[][], sheets: Buffer[], side: number) {
  const width = 1024,
    height = Math.ceil(rects.length / 128) * 16;
  const pixels = Buffer.alloc(width * height * 4);
  // Resize in batches to keep the working set bounded.
  const batch = 128;
  const row = Buffer.alloc(128 * batch * 256 * 4);
  for (let start = 0; start < rects.length; start += batch) {
    row.fill(0);
    for (let j = 0; j < batch && start + j < rects.length; j++) {
      const [page, left, top, w, h, dx, dy] = rects[start + j];
      const len = Math.min(w * 2, 64 - dx) * 4;
      for (let line = 0; line < Math.min(h * 2, 32 - dy); line++) {
        const offset = ((top * 2 + line) * side + left * 2) * 4;
        const dest = ((dy + 224 + line) * batch * 128 + j * 128 + dx + 64) * 4;
        sheets[page].copy(row, dest, offset, offset + len);
      }
    }
    const small = await sharp(row, { raw: { width: batch * 128, height: 256, channels: 4 } })
      .resize(width, 16, { kernel: "linear" })
      .raw()
      .toBuffer();
    small.copy(pixels, start * 8 * 16 * 4);
  }
  await sharp(pixels, { raw: { width, height, channels: 4 } })
    .webp({ lossless: true, effort: 2 })
    .toFile(join(out, "mini.webp"));
}
console.log("Packing map sprites…");
const { ids, count } = await atlas();
console.log("Generating " + cells.length + " cells and " + count + " sprite sheets…");
for (const [i, key] of cells.entries()) {
  const header = lotHeader(read(key + ".lotheader"));
  const bin = convertLot(read("world_" + key + ".lotpack"), header, ids);
  writeFileSync(join(out, key + ".bin"), gzipSync(bin, { level: 3 }));
  if (i % 1000 === 999) console.log(i + 1 + " cells");
}
console.log("Generating overhead tiles…");
const tiles = await terrain();
writeFileSync(
  manifest,
  JSON.stringify({
    version: stamp,
    towns,
    cells,
    tiles,
    sheets: count,
    total: tiles.length + cells.length + count + 4,
  }),
);
console.log("Map generated.");
