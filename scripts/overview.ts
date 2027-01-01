import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import sharp from "sharp";
import { indexCell } from "../src/map/cell.ts";

// One strip of 8px diamonds at a time, including the next row's overlap.
// Screen x = 8 * (8192 + (x - y)/2), screen y = 2 * (x + y).
const stride = 144 * 1024;
const background = 0xff1b211d;

// Cache just the nontransparent samples with their destination offsets.
// Blend red and blue in parallel, using an eight-bit fixed point weight.
function samples(atlas: Buffer) {
  return Array.from({ length: atlas.length / (8 * 16 * 4) }, (_, id) => {
    const start = (id % 128) * 8 + (id >> 7) * 16 * 1024;
    const values: number[] = [];
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 8; x++) {
        const pos = (start + y * 1024 + x) * 4;
        const a = atlas[pos + 3];
        if (!a) continue;
        const weight = a + (a >> 7);
        values.push(
          y * stride + x,
          256 - weight,
          (atlas[pos] + (atlas[pos + 2] << 16)) * weight,
          atlas[pos + 1] * weight,
        );
      }
    return Uint32Array.from(values);
  });
}

function loadCell(out: string, key: string) {
  const data = gunzipSync(readFileSync(join(out, key + ".bin")));
  const { floors, words } = indexCell(
    new Uint16Array(data.buffer, data.byteOffset, data.length / 2),
  );
  const [cx, cy] = key.split("_").map(Number);
  return { x: cx * 256, y: cy * 256, words, floor: floors.get(0) };
}

function paint(
  strip: Uint32Array,
  sprites: Uint32Array[],
  cell: ReturnType<typeof loadCell>,
  sum: number,
  line: number,
) {
  const { x, y, words, floor } = cell;
  const diagonal = sum - x - y;
  if (!floor || diagonal < 0 || diagonal > 510) return;
  const end = Math.min(255, diagonal);
  for (let i = Math.max(0, diagonal - 255); i <= end; i++) {
    const j = diagonal - i;
    const pos = floor[i + j * 256];
    if (!pos) continue;
    const target = line * stride + 65536 + 4 * (x + i - y - j) - 4;
    for (let s = 1; s <= words[pos]; s++) {
      const pixels = sprites[words[pos + s]];
      for (let k = 0; k < pixels.length; k += 4) {
        const dest = target + pixels[k],
          color = strip[dest],
          inv = pixels[k + 1];
        const rb = (((color & 0xff00ff) * inv + pixels[k + 2]) >>> 8) & 0xff00ff;
        const g = (((color >>> 8) & 255) * inv + pixels[k + 3]) & 0xff00;
        strip[dest] = 0xff000000 | rb | g;
      }
    }
  }
}

type Row = Map<number, Uint32Array>;

// Average 2x2 samples before WebP compression. Adjacent child tiles align
// exactly, so no filtering step needs pixels from outside the child.
function reduce(
  src: Uint32Array,
  pitch: number,
  start: number,
  dest: Uint32Array,
  offset: number,
  size: number,
) {
  for (let y = 0; y < size; y++) {
    let p = start + 2 * y * pitch;
    for (let x = 0; x < size; x++, p += 2) {
      const a = src[p],
        b = src[p + 1],
        c = src[p + pitch],
        d = src[p + pitch + 1];
      const rb =
        ((a & 0xff00ff) + (b & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff) + 0x20002) >>> 2;
      const g = ((a & 0xff00) + (b & 0xff00) + (c & 0xff00) + (d & 0xff00) + 0x200) >>> 2;
      dest[offset + y * 512 + x] = 0xff000000 | (rb & 0xff00ff) | (g & 0xff00);
    }
  }
}

export async function overview(out: string, keys: string[]) {
  const sprites = samples(await sharp(join(out, "mini.webp")).ensureAlpha().raw().toBuffer());
  const strip = new Uint32Array(stride * 1040).fill(background);
  const files: string[] = [];
  const parents: Row[] = Array.from({ length: 8 }, () => new Map());
  const queue: Promise<unknown>[] = [];
  async function emit(level: number, row: number, tiles: Row, last: boolean) {
    for (const [col, pixels] of tiles) {
      const file = "i" + level + "_" + col + "_" + row + ".webp";
      files.push(file);
      queue.push(
        sharp(Buffer.from(pixels.buffer), { raw: { width: 512, height: 512, channels: 4 } })
          .removeAlpha()
          .webp({ quality: 72, effort: 0 })
          .toFile(join(out, file)),
      );
      if (level < 7) {
        let parent = parents[level].get(col >> 1);
        if (!parent) {
          parent = new Uint32Array(512 * 512).fill(background);
          parents[level].set(col >> 1, parent);
        }
        reduce(pixels, 512, 0, parent, (row % 2) * 256 * 512 + (col % 2) * 256, 256);
      }
      if (queue.length === 12) await Promise.all(queue.splice(0));
    }
    if (level < 7 && (last || row % 2)) {
      await emit(level + 1, row >> 1, parents[level], last);
      parents[level].clear();
    }
  }

  const groups = new Map<number, string[]>();
  for (const key of keys) {
    const [x, y] = key.split("_").map(Number);
    const group = groups.get(x + y) ?? [];
    group.push(key);
    groups.set(x + y, group);
  }
  const last = Math.floor((Math.max(...groups.keys()) * 256 + 511) / 512);
  let active: ReturnType<typeof loadCell>[] = [];
  for (let row = 0; row <= last; row++) {
    for (let sum = row * 512 + 6; sum < (row + 1) * 512 + 6; sum++) {
      if (sum % 256 === 0 || sum === 6) {
        active = active.filter((c) => sum - c.x - c.y <= 510);
        for (const key of groups.get(sum >> 8) ?? []) active.push(loadCell(out, key));
        active.sort((a, b) => a.x - b.x);
      }
      for (const cell of active) paint(strip, sprites, cell, sum, ((sum - 6) % 512) * 2);
    }
    const tiles: Row = new Map();
    for (let col = 0; col < stride / 1024; col++) {
      const start = col * 1024;
      for (let y = 0; y < 1024; y++) {
        const p = y * stride + start;
        let x = 0;
        while (x < 1024 && strip[p + x] === background) x++;
        if (x === 1024) continue;
        const tile = new Uint32Array(512 * 512);
        reduce(strip, stride, start, tile, 0, 512);
        tiles.set(col, tile);
        break;
      }
    }
    await emit(0, row, tiles, row === last);
    strip.copyWithin(0, 1024 * stride);
    strip.fill(background, 16 * stride);
    if (row % 10 === 0) console.log("Isometric strip " + row + "/" + last);
  }
  await Promise.all(queue);
  return files;
}
