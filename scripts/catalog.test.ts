import { Buffer } from "node:buffer";
import { expect, it } from "vitest";
import { parseItems, parsePack } from "./catalog";

it("retains item IDs and icon choices across nested script components", () => {
  expect(
    parseItems(`module Base
{
    item Hammer
    {
        DisplayCategory = ToolWeapon,
        IconsForTexture = Hammer;Hammer_Forged,
    }
    item Mug
    {
        component FluidContainer
        {
            Capacity = 1,
        }
        Icon = MugWhite,
    }
}`),
  ).toEqual([
    { id: "Base.Hammer", category: "ToolWeapon", icons: ["item_hammer", "item_hammer_forged"] },
    { id: "Base.Mug", category: "Item", icons: ["item_mugwhite"] },
  ]);
});

it("skips internal items and resolves renamed world tiles", () => {
  expect(
    parseItems(`module Base
{
    item Invisible
    {
        hidden = true,
    }
    item WaterDrop
    {
        DisplayCategory = Hidden,
    }
    item BucketWaterDebug
    {
        Icon = Bucket,
    }
    item Hematite
    {
        Icon = default,
        WorldObjectSprite = crafting_ore_01_9,
    }
}`),
  ).toEqual([
    { id: "Base.Hematite", category: "Item", icons: ["crafting_ore_01_9", "crafting_ore_9"] },
  ]);
});

it("selects only requested sprites and restores trimmed padding", () => {
  function int(n: number) {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n);
    return b;
  }
  function block(value: string) {
    return Buffer.concat([int(value.length), Buffer.from(value)]);
  }
  const pack = Buffer.concat([
    Buffer.from("PZPK"),
    int(1),
    int(1),
    block("page"),
    int(2),
    int(1),
    block("other"),
    Buffer.alloc(32),
    block("Item_Hammer"),
    ...[33, 12, 29, 25, 1, 3, 32, 32].map(int),
    block("data"),
  ]);
  const wanted = new Set(["item_hammer"]);
  expect(parsePack(pack, wanted)).toEqual([
    {
      png: Buffer.from("data"),
      sprites: [
        {
          name: "item_hammer",
          crop: { left: 33, top: 12, width: 29, height: 25 },
          padding: { left: 1, top: 3, right: 2, bottom: 4 },
        },
      ],
    },
  ]);
  expect(() => parsePack(pack.subarray(0, -1), wanted)).toThrow("Truncated");
});
