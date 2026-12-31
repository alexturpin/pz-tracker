import { inflateRawSync } from "node:zlib";

// Sprite families in vanilla tile packs. Fade the openings, trim and
// overlays with the wall, leaving freestanding furnishings legible.
export function isWall(name: string) {
  return /^(walls_|fixtures_windows_|fixtures_doors_(?!fences)|overlay_\w+_wall_|d_wallcracks_|f_wallvines_|trash_walls_)/.test(
    name,
  );
}

// Vanilla pyramid.zip is a single-disk ZIP of PNG tiles. Read entries in
// memory, never extract paths supplied by the archive to the filesystem.
export function pyramid(data: Buffer) {
  const end = data.lastIndexOf(Buffer.from("PK\x05\x06"));
  if (end < 0) throw Error("Expected map tile archive");
  let pos = data.readUInt32LE(end + 16);
  const tiles = new Map<string, Buffer>();
  for (let i = 0; i < data.readUInt16LE(end + 10); i++) {
    if (data.readUInt32LE(pos) !== 0x02014b50) throw Error("Invalid pyramid directory");
    const length = data.readUInt16LE(pos + 28);
    const name = data.toString("utf8", pos + 46, pos + 46 + length);
    if (/^[024]\/tile\d+x\d+\.png$/.test(name)) {
      const start = data.readUInt32LE(pos + 42);
      const offset = start + 30 + data.readUInt16LE(start + 26) + data.readUInt16LE(start + 28);
      const blob = data.subarray(offset, offset + data.readUInt32LE(pos + 20));
      tiles.set(name, data.readUInt16LE(pos + 10) === 8 ? inflateRawSync(blob) : blob);
    }
    pos += 46 + length + data.readUInt16LE(pos + 30) + data.readUInt16LE(pos + 32);
  }
  return tiles;
}

export function lotHeader(data: Buffer) {
  if (data.toString("ascii", 0, 4) !== "LOTH" || data.readInt32LE(4) !== 1)
    throw Error("Expected Build 42 lot header");
  let pos = 12;
  const names = Array.from({ length: data.readInt32LE(8) }, () => {
    const end = data.indexOf(10, pos);
    if (end < 0) throw Error("Unterminated tile name");
    const name = data.toString("utf8", pos, end).toLowerCase();
    pos = end + 1;
    return name;
  });
  if (data.readInt32LE(pos) !== 8 || data.readInt32LE(pos + 4) !== 8)
    throw Error("Unexpected chunk size");
  return { names, min: data.readInt32LE(pos + 8), max: data.readInt32LE(pos + 12) };
}

// Each of 32 × 32 chunks runs bottom to top in 8 × 8 floors. Keep
// empty runs as high-bit words, replace local indices with global sprite
// indices and drop the room numbers.
export function convertLot(
  data: Buffer,
  header: ReturnType<typeof lotHeader>,
  ids: Map<string, number[]>,
) {
  if (
    data.toString("ascii", 0, 4) !== "LOTP" ||
    data.readInt32LE(4) !== 1 ||
    data.readInt32LE(8) !== 1024
  )
    throw Error("Expected Build 42 lot pack");
  const sprites = header.names.map((name) => ids.get(name) ?? []);
  const words = new Uint16Array(data.length / 2);
  let cursor = 0;
  words[cursor++] = header.min + 32;
  words[cursor++] = header.max + 32;
  for (let i = 0; i < 1024; i++) {
    let p = data.readInt32LE(12 + i * 8);
    const end = i === 1023 ? data.length : data.readInt32LE(20 + i * 8);
    let total = 0;
    while (p < end) {
      const count = data.readInt32LE(p);
      p += 4;
      if (count === -1) {
        const skip = data.readInt32LE(p);
        if (skip <= 0 || skip >= 32768) throw Error("Invalid empty run");
        words[cursor++] = 32768 + skip;
        p += 4;
        total += skip;
      } else {
        const at = cursor++;
        if (count < 1 || count > 256) throw Error("Invalid tile count");
        p += 4; // room
        for (let j = 1; j < count; j++) {
          const id = data.readInt32LE(p);
          p += 4;
          for (const sprite of sprites[id]) words[cursor++] = sprite;
        }
        words[at] = cursor - at - 1;
        total++;
      }
    }
    if (total !== 64 * (header.max - header.min + 1) || p !== end) throw Error("Incomplete chunk");
  }
  return Buffer.from(words.buffer, 0, cursor * 2);
}
