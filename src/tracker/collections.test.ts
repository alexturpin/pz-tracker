import { expect, test } from "vitest";
import { items } from "../catalog";
import { collections, collectionIds } from "./collections";

test("alphabetical checklists keep catalog order and list each item once", () => {
  const order = new Intl.Collator("en", { numeric: true });
  for (const { items, groups } of [collections.magazines, collections.tapes]) {
    const labels = items.map((item) => item.label);
    expect(labels).toEqual([...labels].sort(order.compare));
    const groupedIds = new Set(groups.flatMap(([, members]) => members.map((item) => item.id)));
    expect(items).toHaveLength(groupedIds.size);
    expect(new Set(items.map((item) => item.id))).toEqual(groupedIds);
  }
});

test("collections cover individual volumes and recipe magazines only", () => {
  const books = new Map(collections.books.groups);
  expect(books.get("Cooking")?.map((item) => item.id)).toEqual(
    [1, 2, 3, 4, 5].map((volume) => "Base.BookCooking" + volume),
  );
  expect(collectionIds.has("Base.BookCookingSet")).toBe(false);
  const magazines = new Map(collections.magazines.groups);
  expect(magazines.get("Agriculture")?.some((item) => item.id === "Base.FarmingMag5")).toBe(true);
  expect(collections.magazines.items.every((item) => item.category === "Recipe Resource")).toBe(
    true,
  );
});

test("a multi-skill recording is shared across groups and counted once", () => {
  const tape = items.find((item) => item.skills?.length === 2)!;
  expect(collections.tapes.items.filter((item) => item.id === tape.id)).toEqual([tape]);
  const groups = new Map(collections.tapes.groups);
  for (const skill of tape.skills!) expect(groups.get(skill)).toContain(tape);
  expect(collections.tapes.items.every((item) => item.skills?.length)).toBe(true);
  expect(collectionIds.has("Base.VHS_Retail")).toBe(false);
});
