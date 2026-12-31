import { items, type CatalogItem } from "../catalog";
import { bookSeries } from "./bookColumns";

// Recipe magazines have topic families in their script IDs, unlike tapes
// which explicitly list the skills they train.
const topics: Record<string, string> = {
  Electronics: "Electrical",
  Radio: "Electrical",
  Engineer: "Engineering",
  Farming: "Agriculture",
  Herbalist: "Herbalism",
  Key: "Keys",
  Mechanic: "Mechanics",
  Metalwork: "Welding",
  Nutritionist: "Nutrition",
  PrimitiveTool: "Primitive Tools",
  Smithing: "Blacksmithing",
  Trick: "Tricks",
  Weapon: "Weapons",
};

function collection(label: string, groupsFor: (item: CatalogItem) => string[]) {
  const members: CatalogItem[] = [];
  const groups = new Map<string, CatalogItem[]>();
  for (const item of items) {
    const names = groupsFor(item);
    // A recording may appear under two skills, but is only owned once.
    if (names.length) members.push(item);
    for (const name of names) {
      const group = groups.get(name) ?? [];
      group.push(item);
      groups.set(name, group);
    }
  }
  return {
    label,
    items: members,
    groups: [...groups].sort(([a], [b]) => a.localeCompare(b, "en")),
  };
}

export const collections = {
  books: collection("Skill books", ({ category, label }) => {
    if (category !== "Skill Book") return [];
    const skill = bookSeries(label);
    return skill === label ? [] : [skill];
  }),
  magazines: collection("Recipe magazines", ({ category, label, id }) => {
    if (category !== "Recipe Resource" || !label.startsWith("Magazine: ")) return [];
    const topic = id.replace(/^Base\./, "").replace(/Mag(?:azine)?\d*$/, "");
    return [topics[topic] ?? topic];
  }),
  tapes: collection("Skill VHS", ({ id, skills }) =>
    id.startsWith("Base.VHS_") && skills ? skills : [],
  ),
};

export type CollectionKey = keyof typeof collections;
export const collectionIds = new Set(
  Object.values(collections).flatMap(({ items }) => items.map(({ id }) => id)),
);
