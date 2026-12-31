import catalog from "./generated/items.json";

export type CatalogItem = {
  id: string;
  label: string;
  category: string;
  icon: string;
  skills?: string[];
};

export const items: CatalogItem[] = catalog;
export const itemsById = new Map(items.map((item) => [item.id, item]));

// Several distinct variants share the same English inventory name.
const duplicateLabels = new Set<string>();
const seen = new Set<string>();
for (const { label } of items) {
  if (seen.has(label)) duplicateLabels.add(label);
  seen.add(label);
}

// Keep the game's label intact and distinguish variants such as Paperback_Art
// and Paperback_Business without showing internal module names.
export function itemDetail(item: CatalogItem) {
  if (item.skills) return item.skills.join(", ");
  if (!duplicateLabels.has(item.label)) return "";
  const name = item.id
    .split(".")
    .at(-1)!
    .replaceAll("_", " ")
    .replace(/([a-z])([A-Z0-9])/g, "$1 $2")
    .trim();
  return name.startsWith(item.label) ? name.slice(item.label.length).trim() : name;
}
