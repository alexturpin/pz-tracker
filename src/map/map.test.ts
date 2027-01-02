import { expect, test } from "vitest";
import { camera, frameCamera, terrainOutline, project, unproject, zoomBy } from "./geometry";
import { markerLayer } from "./markers";
import { townLabels } from "./labels";
import { isWall, structuralTiles } from "../../scripts/map";
import { indexCell } from "./cell";
import { publishPositions } from "./publish.server";
import { trackerSearch } from "../tracker/trackerSearch";
import { trackerActionSchema } from "../tracker/model";

test("map links isolate the collection filters and validate coordinates", () => {
  expect(
    trackerSearch({ map: "iso", x: 123, y: 400, zoom: 36, floor: -1, collection: "books" }),
  ).toEqual({ map: "iso", x: 123, y: 400, zoom: 36, floor: -1 });
  expect(trackerSearch({ map: "top", floor: 3, x: -4, y: Infinity, zoom: 0 })).toEqual({
    map: "iso",
  });
  expect(trackerSearch({ map: "top", zoom: 1.5, x: 15, y: 30 })).toEqual({
    map: "iso",
    zoom: 3,
    x: 15,
    y: 30,
  });
  expect(trackerSearch({ map: "invalid", x: 5 })).toEqual({});
  expect(
    trackerActionSchema.safeParse({ type: "pin", x: 0, y: 3, z: 0, label: "  " }).success,
  ).toBe(false);
  expect(
    trackerActionSchema.safeParse({ type: "pin", x: 0, y: 20000, z: 0, label: "Fuel" }).success,
  ).toBe(false);
});
test("button zoom preserves the center at both limits and across detail levels", () => {
  const c = camera({ x: 8139.33, y: 11736.05, floor: 3 });
  let next = c;
  for (const ratio of [0.1, 0.5, 0.001, 0.5, 2, 200, 100, 0.3]) {
    next = frameCamera(zoomBy(next, ratio), 1100, 650);
    expect(next.world).toBeUndefined();
    expect(unproject(next, 0, 0)).toEqual({ x: c.x, y: c.y });
    expect(project(next, c.x + 3 * c.floor, c.y + 3 * c.floor, c.floor)).toEqual({ x: 0, y: 0 });
  }
});
test("markers use the last painted frame, including late mounts and upper floors", () => {
  const c = camera({ map: "iso", zoom: 2, x: 100, y: 200 });
  const layer = markerLayer(c);
  const pin = { style: {} } as HTMLElement,
    player = { style: {} } as HTMLElement;
  const attach = layer.at({ x: 103, y: 203 }, 1);
  const detach = attach(pin);
  expect(pin.style.translate).toBe("0px 0px");
  layer.paint({ ...c, x: 101, zoom: 8 });
  expect(pin.style.translate).toBe("-4px -2px");
  attach(player);
  expect(player.style.translate).toBe(pin.style.translate);
  detach?.();
  layer.paint(camera({ ...c, x: 102, zoom: 6 }));
  expect(pin.style.translate).toBe("-4px -2px");
  expect(player.style.translate).toBe("-6px -3px");
});
test("changing the visible floor never moves the scene", () => {
  const ground = camera({ map: "iso", zoom: 12 });
  for (const floor of [-2, 1, 7]) {
    const view = camera({ ...ground, floor });
    expect(project(view, 10902, 9831)).toEqual(project(ground, 10902, 9831));
    expect(project(view, 10902, 9831, 1)).toEqual(project(ground, 10902, 9831, 1));
    const target = unproject(view, 0, 0, floor);
    expect(project(view, target.x, target.y, floor)).toEqual({ x: 0, y: 0 });
  }
});
test("an explicit overview fits the terrain and zooms back in from its center", () => {
  for (const [w, h] of [
    [310, 450],
    [1200, 390],
    [1600, 900],
  ]) {
    const view = frameCamera(camera({ world: true }), w, h);
    expect(view.zoom).toBeLessThan(0.2);
    for (const [x, y] of terrainOutline) {
      const p = project(view, x, y);
      expect(Math.abs(p.x)).toBeLessThan(w / 2);
      expect(Math.abs(p.y)).toBeLessThan(h / 2);
    }
    const next = frameCamera(zoomBy(view, 1.5), w, h);
    expect(next.world).toBeUndefined();
    expect(next).toMatchObject({ x: view.x, y: view.y });
    expect(frameCamera(camera({ zoom: 0.003 }), w, h).zoom).toEqual(view.zoom);
  }
});
test("wall flags are specific to structural sprites and openings", () => {
  for (const name of [
    "walls_house_brick_01_12",
    "fixtures_windows_01_3",
    "fixtures_doors_frames_01_2",
    "overlay_graffiti_wall_01_3",
  ])
    expect(isWall(name)).toBe(true);
  for (const name of [
    "furniture_seating_indoor_01_1",
    "fixtures_doors_fences_01_2",
    "floors_interior_tilesandwood_01_4",
  ])
    expect(isWall(name)).toBe(false);
  expect(trackerSearch({ map: "iso", world: true, walls: "faded", x: 3 })).toEqual({
    map: "iso",
    world: true,
    walls: "faded",
  });
  expect(trackerSearch({ map: "top", walls: "faded" })).toEqual({ map: "iso" });
});
test("garage walls, openings and trim fade without hiding industrial props or fences", () => {
  const tile = (name: string, ...flags: string[]) =>
    `    // ${name}\r\n    tile\r\n    {\r\n${flags.map((flag) => "        " + flag + " = ").join("\r\n")}\r\n    }`;
  const structural = structuralTiles(
    [
      tile("industry_trucks_01_4", "WallW", "wall"),
      tile("industry_01_10", "DoorWallW", "wall"),
      tile("industry_01_32", "WallOverlay", "attachedW"),
      tile("roofs_03_39", "isEave", "attachedW"),
      tile("roofs_accents_01_20", "attachedN"),
      tile("location_barn_01_0", "WallW", "wall"),
      tile("industry_01_22", "IsMoveAble", "IsTable"),
      tile("location_example_01_1", "wall", "HoppableW"),
      tile("location_example_01_2", "WallOverlay", "IsMoveAble"),
      tile("roofs_03_0", "BlockRain", "WestRoofT"),
      tile("fencing_01_10", "WallW", "wall"),
    ].join("\r\n"),
  );
  expect([...structural]).toEqual([
    "industry_trucks_01_4",
    "industry_01_10",
    "industry_01_32",
    "roofs_03_39",
    "roofs_accents_01_20",
    "location_barn_01_0",
  ]);
  expect(isWall("industry_01_10", structural)).toBe(true);
  expect(isWall("walls_garage_01_18", structural)).toBe(true);
  expect(isWall("industry_01_22", structural)).toBe(false);
});

test("city labels separate overlapping names and leave the close-up uncluttered", () => {
  const c = camera({ map: "iso", zoom: 0.05, x: 8500, y: 11400 });
  const towns = [
    { name: "Rosewood", x: 8446, y: 11556 },
    { name: "March Ridge", x: 9921, y: 12603 },
  ];
  const labels = townLabels(towns, c, 1200, 500);
  expect(labels).toHaveLength(2);
  expect(labels.every((l) => l.offset)).toBe(true);
  expect(townLabels(towns, { ...c, zoom: 12 }, 1200, 500)).toHaveLength(0);
});
test("chunk indices are x-major, with empty runs across floors", () => {
  const cell = indexCell(
    new Uint16Array([
      32,
      33,
      32768 + 64 + 9,
      2,
      123,
      321,
      32768 + 54,
      1,
      51,
      32768 + 127,
      ...Array(1022).fill(32768 + 128),
    ]),
  );
  const first = cell.floors.get(1)![257];
  expect(cell.hasBlock(1, 0, 0)).toBe(true);
  expect(cell.hasBlock(1, 0, 1)).toBe(false);
  expect(cell.words.slice(first, first + 3)).toEqual(new Uint16Array([2, 123, 321]));
  expect(cell.words[cell.floors.get(0)![8 * 256] + 1]).toEqual(51);
  expect(() => indexCell(new Uint16Array([32, 32, 32768]))).toThrow();
});
test("publishers are authorized per tracker and can only supply coordinates", async () => {
  const token = "test".repeat(10);
  const config = JSON.stringify({ one: token, two: "x".repeat(40) });
  const player = { name: "Survivor", x: 20, y: 300, z: 0 };
  const seen: unknown[] = [];
  const post = (id: string, payload: unknown, secret: string | undefined = config) => {
    const body = JSON.stringify(payload);
    const request = new Request("https://tracker.test/positions", {
      method: "POST",
      body,
      headers: { "Content-Length": String(body.length), Authorization: "Bearer " + token },
    });
    return publishPositions(request, id, secret, async (p) => {
      seen.push(p);
      return true;
    });
  };
  expect((await post("none", { players: [] })).status).toBe(404);
  expect((await post("two", { players: [player] })).status).toBe(403);
  expect((await post("one", { players: [{ ...player, x: -1 }] })).status).toBe(400);
  expect((await post("one", { players: [], type: "clearFound" })).status).toBe(400);
  expect((await post("one", { players: [player] })).status).toBe(204);
  expect(seen).toEqual([{ players: [player] }]);
});
