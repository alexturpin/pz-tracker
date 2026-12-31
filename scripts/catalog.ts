export function itemLabel(category: string, label: string) {
  return category === "SkillBook" ? label.replace(/ (I{1,3}|IV|V):.*$/, " $1") : label;
}

// Only doSkill handlers award XP. Other codes change stats or teach recipes.
export function parseSkillCodes(source: string, translations: Record<string, string>) {
  const skills = new Map<string, string>();
  const handlers = /^Interactions\.(\w+)\s*=.*?\bdoSkill\(.*?getText\("([^"]+)"\)/gm;
  for (const [, code, key] of source.matchAll(handlers)) {
    if (translations[key]) skills.set(code, translations[key]);
  }
  return skills;
}

// Keep recording IDs stable across renames. Read display names and skill
// effects only, without copying dialogue into the client catalogue.
export function parseVhs(
  source: string,
  labels: Record<string, string>,
  skillCodes: ReadonlyMap<string, string>,
) {
  const tapes = [];
  const records = /^RecMedia\["([^"]+)"\]\s*=\s*\{([\s\S]*?)^\}/gm;
  for (const [, recordingId, body] of source.matchAll(records)) {
    const kind = body.match(/^\s*category\s*=\s*"(Home|Retail)-VHS"/m)?.[1];
    if (!kind) continue;
    const key = body.match(/^\s*itemDisplayName\s*=\s*"([^"]+)"/m)?.[1];
    const label = key && labels[key]?.trim();
    if (!label) throw new Error("Missing VHS display name for " + recordingId);
    const baseId = "Base.VHS_" + kind;
    const skills = new Set<string>();
    for (const [, codes] of body.matchAll(/\bcodes\s*=\s*"([^"]*)"/g)) {
      for (const effect of codes.split(",")) {
        const [code, amount] = effect.trim().split("+");
        const skill = skillCodes.get(code);
        if (skill && Number(amount) > 0) skills.add(skill);
      }
    }
    tapes.push({
      baseId,
      id: baseId + ":" + recordingId,
      label,
      skills: skills.size ? [...skills].sort() : undefined,
    });
  }
  return tapes;
}

function bookTint(fields: Map<string, string>) {
  const mask = fields.get("iconcolormask");
  if (!mask) return;
  const rgb = ["red", "green", "blue"].map((key) => Number(fields.get("color" + key)));
  if (rgb.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) {
    throw new Error("Invalid book color for " + mask);
  }
  return { mask: "item_" + mask.toLowerCase(), rgb };
}

// The generated vanilla files have one module each. Match closing braces by
// indentation because some items include nested fluid components.
export function parseItems(source: string) {
  const moduleName = source.match(/^\s*module\s+(\w+)/m)?.[1];
  if (!moduleName) throw new Error("Missing item module");

  const rows = [];
  for (const [, , name, body] of source.matchAll(/^([ \t]*)item\s+(\w+)\s*\{([\s\S]*?)^\1\}/gm)) {
    if (/^test|debug|_dummy$|^moveable$/i.test(name)) continue;
    const fields = new Map<string, string>();
    for (const [, key, value] of body.matchAll(/^\s*(\w+)\s*=\s*(.*?),?\s*$/gm)) {
      fields.set(key.toLowerCase(), value.trim());
    }
    const category = fields.get("displaycategory") ?? "Item";
    if (
      category === "Hidden" ||
      ["hidden", "obsolete"].some((key) => fields.get(key)?.toLowerCase() === "true")
    )
      continue;
    const icons = [fields.get("icon") ?? "", ...(fields.get("iconsfortexture") ?? "").split(";")]
      .filter((icon) => icon && icon !== "default")
      .map((icon) => "item_" + icon.trim().toLowerCase());
    const tile = fields.get("worldobjectsprite")?.toLowerCase();
    if (tile) {
      icons.push(tile);
      // Some shipped scripts refer to older tile names or have spelling errors.
      const corrected = tile
        .replace("crafting_ore_01_", "crafting_ore_")
        .replace("hodspitality", "hospitality");
      if (corrected !== tile) icons.push(corrected);
      // Build 42 references a removed sink tile. Use the metal dishwasher
      // from newtiledefinitions.tiles.txt if the original sprite is absent.
      if (name === "Mov_IndustrialDishwasher") icons.push("appliances_cooking_01_77");
    }
    rows.push({
      id: moduleName + "." + name,
      category,
      icons,
      tint: category === "SkillBook" ? bookTint(fields) : undefined,
    });
  }
  return rows;
}

export function parsePack(buffer: Buffer, wanted: Set<string>) {
  if (buffer.toString("ascii", 0, 4) !== "PZPK" || buffer.readUInt32LE(4) !== 1) {
    throw new Error("Expected a version 1 Project Zomboid texture pack");
  }
  let offset = 8;
  function readInt() {
    const n = buffer.readUInt32LE(offset);
    offset += 4;
    return n;
  }
  function readBlock() {
    const size = readInt();
    const start = offset;
    offset += size;
    if (offset > buffer.length) throw new Error("Truncated texture pack");
    return buffer.subarray(start, offset);
  }
  const pages = [];
  const pageCount = readInt();
  for (let i = 0; i < pageCount; i++) {
    readBlock(); // page name
    const count = readInt();
    readInt(); // alpha flag
    const sprites = [];
    for (let j = 0; j < count; j++) {
      const name = readBlock().toString().toLowerCase();
      if (!wanted.has(name)) {
        offset += 32;
        continue;
      }
      const crop = { left: readInt(), top: readInt(), width: readInt(), height: readInt() };
      const left = readInt(),
        top = readInt();
      const right = readInt() - left - crop.width;
      const bottom = readInt() - top - crop.height;
      sprites.push({ name, crop, padding: { left, top, right, bottom } });
    }
    const png = readBlock();
    if (sprites.length) pages.push({ png, sprites });
  }
  return pages;
}
