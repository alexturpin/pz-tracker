import { Buffer } from "node:buffer";
import { expect, it } from "vitest";
import { itemLabel, parseItems, parsePack, parseSkillCodes, parseVhs } from "./catalog";

it("imports individual home and retail VHS labels without lines or CDs", () => {
  const source = `RecMedia["first"] = {
    itemDisplayName = "one",
    title = "show",
    category = "Retail-VHS",
    lines = {
        { text = "dialogue", codes = "ZED+1,ABC+2,MOOD+1" },
        { text = "more", codes = "ABC+1,RCP=Mix" },
    }
}
RecMedia["second"] = {
    itemDisplayName = "two",
    title = "show",
    category = "Retail-VHS",
    lines = {
        { codes = "ZED+0,ABC-1" },
    }
}
RecMedia["home"] = {
    category = "Home-VHS",
    itemDisplayName = "family",
}
RecMedia["album"] = {
    category = "CDs",
}`;
  const skills = parseSkillCodes(
    `Interactions.ABC = function(p, n) doSkill(p, n, getText("skill1"), Perks.A); end
Interactions.ZED = function(p, n) doSkill(p, n, getText("skill2"), Perks.B); end
Interactions.MOOD = function(p, n) doStat(p, n, getText("stat")); end`,
    { skill1: "Fishing", skill2: "Tailoring", stat: "Stress" },
  );
  expect(
    parseVhs(
      source,
      { one: "VHS: Test E1", two: "VHS: Test E2", family: "Home VHS: Trip" },
      skills,
    ),
  ).toEqual([
    {
      baseId: "Base.VHS_Retail",
      id: "Base.VHS_Retail:first",
      label: "VHS: Test E1",
      skills: ["Fishing", "Tailoring"],
    },
    { baseId: "Base.VHS_Retail", id: "Base.VHS_Retail:second", label: "VHS: Test E2" },
    { baseId: "Base.VHS_Home", id: "Base.VHS_Home:home", label: "Home VHS: Trip" },
  ]);
  expect(() => parseVhs(source, {}, skills)).toThrow("Missing VHS display name for first");
});

it("shortens only numbered skill books", () => {
  expect(itemLabel("SkillBook", 'Cooking IV: "Salt: A History"')).toBe("Cooking IV");
  expect(itemLabel("SkillBook", "Set of Cooking Books")).toBe("Set of Cooking Books");
  expect(itemLabel("Literature", "Volume I: The Beginning")).toBe("Volume I: The Beginning");
});

it("reads skill book mask colors in RGB order, including zero channels", () => {
  const [book] = parseItems(`module Base
{
    item BookExample1
    {
        DisplayCategory = SkillBook,
        Icon = Book_Generic,
        IconColorMask = Book_Generic_Mask,
        ColorBlue = 0,
        ColorGreen = 10,
        ColorRed = 80,
    }
}`);
  expect(book.tint).toEqual({ mask: "item_book_generic_mask", rgb: [80, 10, 0] });
});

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
