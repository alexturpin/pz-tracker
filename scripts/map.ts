// Industrial and location-specific packs mix structural pieces with props.
// Limit the game's "wall" flag to building sets: it also marks fences and rails.
export function structuralTiles(source: string) {
  const names = new Set<string>();
  for (const [, raw, props] of source.matchAll(/\/\/\s*(\w+)\s+tile\s*\{([^}]+)\}/g)) {
    const name = raw.toLowerCase();
    if (
      /^(industry_|location_)/.test(name) &&
      /^\s*(wall|WallOverlay)\s*=/m.test(props) &&
      !/^\s*((?:Tall)?Hoppable\w+|IsMoveAble)\s*=/m.test(props)
    )
      names.add(name);
    if (
      name.startsWith("roofs_") &&
      (/^\s*isEave\s*=/m.test(props) ||
        (name.startsWith("roofs_accents_") && /^\s*attached[NWSE]+\s*=/m.test(props)))
    )
      names.add(name);
  }
  return names;
}

export function isWall(name: string, structural?: ReadonlySet<string>) {
  return (
    structural?.has(name) ||
    /^(walls_|fixtures_windows_|fixtures_doors_(?!fences)|overlay_\w+_wall_|d_wallcracks_|f_wallvines_|trash_walls_)/.test(
      name,
    )
  );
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
