import { expect, test } from "vitest";
import { noteSchema, trackerActionSchema, trackerNameSchema } from "./model";

test("names are trimmed, required and at most 60 characters", () => {
  expect(trackerNameSchema.parse("  West Point  ")).toBe("West Point");
  expect(trackerNameSchema.safeParse("   ").success).toBe(false);
  expect(trackerNameSchema.safeParse("n".repeat(60)).success).toBe(true);
  expect(trackerNameSchema.safeParse("n".repeat(61)).success).toBe(false);
});

test("notes can be cleared and have a 240 character limit", () => {
  expect(noteSchema.parse("  ")).toBe("");
  expect(noteSchema.safeParse("a".repeat(240)).success).toBe(true);
  expect(noteSchema.safeParse("a".repeat(241)).success).toBe(false);
});

test("operations cannot rename, supply custom labels or set arbitrary quantities", () => {
  for (const input of [
    { type: "rename", name: "New name" },
    { type: "add", id: "Base.Hammer", label: "My hammer" },
    { type: "adjust", id: "Base.Hammer", delta: 100 },
    { type: "found", id: "Base.Hammer", found: "false" },
  ])
    expect(trackerActionSchema.safeParse(input).success).toBe(false);
});
