import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { parseItems, parsePack } from "./catalog.ts";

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
const pages = ["UI", "UI2", "Tiles2x", "Tiles2x.floor"].flatMap((name) =>
  parsePack(readFileSync(join(media, "texturepacks", name + ".pack")), wanted),
);
const available = new Map(
  pages.flatMap((page) => page.sprites.map((sprite) => [sprite.name, sprite] as const)),
);
const selected = new Set<string>();
const fallbackLabels: string[] = [];
const missingIcons: string[] = [];
const items = rows.map(({ id, category, icons }) => {
  const sprite = icons.find((name) => available.has(name));
  if (sprite) {
    if (!/^[\w-]+$/.test(sprite)) throw new Error("Invalid sprite filename " + sprite);
    selected.add(sprite);
  } else missingIcons.push(id);
  if (!labels[id]) fallbackLabels.push(id);
  return {
    id,
    label:
      labels[id]?.trim() ||
      id
        .split(".")[1]
        .replaceAll("_", " ")
        .replace(/([a-z])([A-Z])/g, "$1 $2"),
    category: categories["IGUI_ItemCat_" + category] ?? category,
    icon: sprite ? "/catalog/" + sprite + ".png" : "",
  };
});
const collator = new Intl.Collator("en", { numeric: true });
items.sort((a, b) => collator.compare(a.label, b.label) || collator.compare(a.id, b.id));

mkdirSync(images, { recursive: true });
// Decode each selected page once. Only individual referenced inventory icons
// and moveable thumbnails are written to the public directory.
for (const { png, sprites } of pages) {
  const { data: pixels, info } = await sharp(png)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (const sprite of sprites) {
    const { name, crop, padding } = sprite;
    if (!selected.has(name) || available.get(name) !== sprite) continue;
    const image = sharp(pixels, { raw: info }).extract(crop);
    if (name.startsWith("item_")) image.extend({ ...padding, background: "transparent" });
    else image.resize(32, 32, { fit: "contain", background: "transparent" });
    await image.png().toFile(join(images, name + ".png"));
  }
}
mkdirSync(data, { recursive: true });
writeFileSync(join(data, "items.json"), JSON.stringify(items));
writeFileSync(join(data, "ids.json"), JSON.stringify(items.map((item) => item.id)));
console.log("Generated", items.length, "items and", selected.size, "unique icons.");
console.log("Labels derived from IDs:", fallbackLabels.length, fallbackLabels.join(", "));
console.log("Missing icons:", missingIcons.length, missingIcons.join(", "));
