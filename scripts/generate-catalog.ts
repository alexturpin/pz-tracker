import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { itemLabel, parseItems, parsePack, parseSkillCodes, parseVhs } from "./catalog.ts";

const media =
  process.argv[2] ??
  process.env.PZ_MEDIA_DIR ??
  "C:/Program Files (x86)/Steam/steamapps/common/ProjectZomboid/media";
const scripts = join(media, "scripts/generated/items");
const data = "src/catalog/generated";
const images = "public/catalog";

function translations(name: string): Record<string, string> {
  return JSON.parse(readFileSync(join(media, "lua/shared/Translate/EN", name + ".json"), "utf8"));
}

const labels = translations("ItemName");
const categories = translations("IG_UI");
const definitions = readdirSync(scripts)
  .filter((file) => file.endsWith(".txt"))
  .sort()
  .flatMap((file) => parseItems(readFileSync(join(scripts, file), "utf8")))
  .filter((row) => !labels[row.id]?.includes("(Placeholder)"));
// The game repeats several appliance and seed definitions under the same ID.
const rows = [...new Map(definitions.map((row) => [row.id, row])).values()];
if (!rows.length) throw new Error("No vanilla items found");

const wanted = new Set(rows.flatMap((row) => row.icons));
const generator = rows
  .find((row) => row.id === "Base.Generator")
  ?.icons.find((icon) => !icon.startsWith("item_"));
if (!generator) throw Error("Missing generator world sprite definition");
const barrelEntity = readFileSync(
  join(media, "scripts/generated/entities/outdoors/entity_raincollector.txt"),
  "utf8",
);
const rainBarrel = /\bentity\s+RainCollectorRound\s*\{([\s\S]*?)(?=\bentity\s+\w+|$)/
  .exec(barrelEntity)?.[1]
  .match(/\bcomponent\s+SpriteConfig\s*\{[\s\S]*?\brow\s*=\s*(\w+)/)?.[1];
if (!rainBarrel) throw Error("Missing rain barrel world sprite definition");
const worldSprites = new Map([
  [generator, "generator-world.png"],
  [rainBarrel, "rain-barrel-world.png"],
]);
wanted.add(rainBarrel);
for (const { tint } of rows) if (tint) wanted.add(tint.mask);
const pages = ["UI", "UI2", "Tiles2x", "Tiles2x.floor"].flatMap((name) =>
  parsePack(readFileSync(join(media, "texturepacks", name + ".pack")), wanted),
);
const available = new Map(
  pages.flatMap((page) => page.sprites.map((sprite) => [sprite.name, sprite] as const)),
);
const selected = new Set<string>();
for (const name of worldSprites.keys())
  if (!available.has(name)) throw Error("Missing world sprite in texture packs: " + name);
const layers = new Map<string, Buffer>();
const covers = new Map<string, { base: string; mask: string; rgb: number[] }>();
const fallbackLabels: string[] = [];
const missingIcons: string[] = [];
const items = rows.map(({ id, category, icons, tint }) => {
  const sprite = icons.find((name) => available.has(name));
  if (sprite && !/^[\w-]+$/.test(sprite)) throw new Error("Invalid sprite filename " + sprite);
  let icon = sprite;
  if (sprite && tint) {
    if (!available.has(tint.mask)) throw new Error("Missing book mask for " + id);
    icon = sprite + "_" + tint.rgb.join("_");
    covers.set(icon, { base: sprite, ...tint });
  } else if (sprite) {
    selected.add(sprite);
  } else missingIcons.push(id);
  if (!labels[id]) fallbackLabels.push(id);
  return {
    id,
    label: itemLabel(
      category,
      labels[id]?.trim() ||
        id
          .split(".")[1]
          .replaceAll("_", " ")
          .replace(/([a-z])([A-Z])/g, "$1 $2"),
    ),
    category: categories["IGUI_ItemCat_" + category] ?? category,
    icon: icon ? "/catalog/" + icon + ".png" : "",
  };
});
const skillCodes = parseSkillCodes(
  readFileSync(join(media, "lua/shared/RadioCom/ISRadioInteractions.lua"), "utf8"),
  categories,
);
const tapes = parseVhs(
  readFileSync(join(media, "lua/shared/RecordedMedia/recorded_media.lua"), "utf8"),
  translations("Recorded_Media"),
  skillCodes,
);
if (!tapes.length) throw new Error("No VHS recordings found");
if (!tapes.some((tape) => tape.skills)) throw new Error("No VHS training skills found");
const baseItems = new Map(items.map((item) => [item.id, item]));
for (const { baseId, ...recording } of tapes) {
  const base = baseItems.get(baseId);
  if (!base) throw new Error("Missing VHS base item " + baseId);
  items.push({ ...base, ...recording });
}
const collator = new Intl.Collator("en", { numeric: true });
items.sort((a, b) => collator.compare(a.label, b.label) || collator.compare(a.id, b.id));

mkdirSync(images, { recursive: true });
const layerNames = new Set([...covers.values()].flatMap(({ base, mask }) => [base, mask]));
// Keep full tile padding for placement previews separately from inventory thumbnails.
for (const { png, sprites } of pages) {
  const { data: pixels, info } = await sharp(png)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (const sprite of sprites) {
    const { name, crop, padding } = sprite;
    const worldFile = worldSprites.get(name);
    if (worldFile && available.get(name) === sprite) {
      await sharp(pixels, { raw: info })
        .extract(crop)
        .extend({ ...padding, background: "transparent" })
        .png()
        .toFile(join(images, worldFile));
    }
    if ((!selected.has(name) && !layerNames.has(name)) || available.get(name) !== sprite) continue;
    const image = sharp(pixels, { raw: info }).extract(crop);
    if (name.startsWith("item_")) image.extend({ ...padding, background: "transparent" });
    else image.resize(32, 32, { fit: "contain", background: "transparent" });
    if (layerNames.has(name)) layers.set(name, await image.png().toBuffer());
    if (selected.has(name)) await image.png().toFile(join(images, name + ".png"));
  }
}
// The mask contains the shaded cover only. Tint it after restoring atlas
// padding so the pages, outline and gold lettering underneath stay intact.
for (const [name, { base, mask, rgb }] of covers) {
  const cover = await sharp(layers.get(mask)!)
    .linear([...rgb.map((channel) => channel / 255), 1], [0, 0, 0, 0])
    .png()
    .toBuffer();
  await sharp(layers.get(base)!)
    .composite([{ input: cover }])
    .png()
    .toFile(join(images, name + ".png"));
  selected.add(name);
}

mkdirSync(data, { recursive: true });
const manifest = join(data, "items.json");
// Retire only previously generated sprites that no item uses anymore.
if (existsSync(manifest)) {
  const previous: { icon: string }[] = JSON.parse(readFileSync(manifest, "utf8"));
  for (const icon of new Set(previous.map((item) => item.icon))) {
    const name = /^\/catalog\/([\w-]+)\.png$/.exec(icon)?.[1];
    if (name && !selected.has(name)) rmSync(join(images, name + ".png"), { force: true });
  }
}
writeFileSync(manifest, JSON.stringify(items));
writeFileSync(join(data, "ids.json"), JSON.stringify(items.map((item) => item.id)));
console.log("Generated", items.length, "items and", selected.size, "unique icons.");
console.log("Labels derived from IDs:", fallbackLabels.length, fallbackLabels.join(", "));
console.log("Missing icons:", missingIcons.length, missingIcons.join(", "));
