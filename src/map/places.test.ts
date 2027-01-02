import { expect, test } from "vitest";
import { directory, intersections } from "../../scripts/places";
import { trackerSearch } from "../tracker/trackerSearch";
import { camera, project, zoomBy } from "./geometry";
import { atlas, focusSelection, results } from "./places";
import { drawStreets, labelStreets, visibleSegment } from "./streets";

const streets = [
  {
    name: "Oak St",
    width: 6,
    points: [
      { x: 10, y: 50 },
      { x: 55, y: 50 },
      { x: 100, y: 50 },
    ],
  },
  {
    name: "Birch Road",
    width: 6,
    points: [
      { x: 55, y: 20 },
      { x: 55, y: 47 },
    ],
  },
  {
    name: "East Drive",
    width: 6,
    points: [
      { x: 63, y: 20 },
      { x: 63, y: 80 },
    ],
  },
];
const center = { x: 12, y: 50 };
const index = atlas(
  {
    streets,
    crossings: intersections(streets),
    places: [
      { name: "Farm", x: 1050, y: 450 },
      { name: "Farm", brand: "Orchard", x: 12, y: 60 },
      { name: "Farm", x: 300, y: 2400 },
    ],
  },
  [{ name: "Oakville", x: 5, y: 50 }],
);

test("street crossings include curbside junctions but skip duplicates, parallel and disconnected roads", () => {
  const far = {
    name: "Remote St",
    width: 4,
    points: [
      { x: 70, y: 100 },
      { x: 70, y: 90 },
    ],
  };
  expect(intersections([...streets, far])).toEqual([
    { x: 55, y: 50, a: 0, b: 1 },
    { x: 63, y: 50, a: 0, b: 2 },
  ]);
});
test("an intersection matches both orders and full or abbreviated suffixes", () => {
  for (const term of [
    "oak street & birch rd",
    "birch at oak",
    "Birch Road / Oak St",
    "Oak @ Birch",
  ]) {
    const { rows } = results(index, term, center);
    expect(rows.map((row) => row.selection.label)).toEqual(["Oak St & Birch Road"]);
  }
  expect(results(index, "Birch & East", center).rows).toHaveLength(0);
  expect(results(index, "oak st", center).rows[0].distance).toBe(0);
  expect(
    results(index, "Oak St &", center).rows.filter(
      (r) => r.selection.items[0].kind === "Intersection",
    ),
  ).toHaveLength(2);
});
test("a category includes named places and ranks the closest first", () => {
  const { groups, rows } = results(index, "farm", center);
  expect(groups[0].items).toHaveLength(3);
  expect(rows[0].distance).toBe(10);
  expect(rows[0].selection.label).toBe("Orchard");
  expect(rows[0].selection.items[0].town).toBe("Oakville");
  expect(results(index, "Orchard", center).rows[0].selection).toBe(rows[0].selection);
});
test("Show all fits in the viewport and the URL keeps only the map selection", () => {
  const group = results(index, "Farm", center).groups[0];
  const view = focusSelection(camera({ world: true, floor: 2 }), group, 330, 540);
  for (const place of group.items) {
    const p = project(view, place.x, place.y);
    expect(Math.abs(p.x)).toBeLessThan(120);
    expect(Math.abs(p.y)).toBeLessThan(215);
  }
  expect(view.floor).toBe(0);
  expect(view.world).toBeUndefined();
  expect(trackerSearch({ ...zoomBy(view, 2) }).place).toBe(group.id);
  expect(trackerSearch({ place: group.id })).toEqual({});
  expect(trackerSearch({ map: "top", place: "bad query!" })).toEqual({ map: "iso" });
});
test("road label anchors use the visible section and stay upright", () => {
  const section = visibleSegment({ x: 500, y: 30 }, { x: -900, y: 30 }, 140, 100)!;
  expect(section.x).toBeCloseTo(0);
  expect(section.length).toBeCloseTo(280);
  expect(Math.abs(section.angle)).toBe(0);
  expect(visibleSegment({ x: 0, y: 120 }, { x: 200, y: 120 }, 140, 100)).toBeUndefined();
});
test("street labels merge straight sections but leave the search path intact", () => {
  const [road] = labelStreets([streets[0]]);
  expect(road.points).toEqual([
    { x: 10, y: 50 },
    { x: 100, y: 50 },
  ]);
  expect(streets[0].points).toHaveLength(3);
});

function labelCanvas() {
  const names: string[] = [];
  const ctx = {
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    strokeText() {},
    measureText: () => ({ width: 60 }),
    fillText: (name: string) => names.push(name),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, names };
}

test("long bends get repeat labels after neighboring streets, skipping short links and pins", () => {
  const { ctx, names } = labelCanvas();
  const view = camera({ x: 500, y: 500, zoom: 2 });
  const roads = labelStreets([
    {
      name: "Loop",
      width: 8,
      points: [
        { x: 300, y: 600 },
        { x: 300, y: 300 },
        { x: 310, y: 290 },
        { x: 600, y: 290 },
      ],
    },
    {
      name: "Side",
      width: 4,
      points: [
        { x: 500, y: 600 },
        { x: 610, y: 600 },
      ],
    },
  ]);
  drawStreets(ctx, view, 500, 300, roads);
  expect(names).toEqual(["Loop", "Side", "Loop"]);
  names.length = 0;
  drawStreets(ctx, view, 500, 300, roads, undefined, [
    { id: 1, label: "Firehouse", x: 555, y: 600, z: 0 },
  ]);
  expect(names).toEqual(["Loop", "Loop"]);
});

test("closely spaced parallel branches don't repeat the same name", () => {
  const { ctx, names } = labelCanvas();
  const roads = labelStreets(
    [500, 550].map((y) => ({
      name: "Split",
      width: 6,
      points: [
        { x: 450, y },
        { x: 540, y },
      ],
    })),
  );
  drawStreets(ctx, camera({ x: 500, y: 500, zoom: 2 }), 500, 300, roads);
  expect(names).toEqual(["Split"]);
});
test("game extraction combines business zones with whole-building markers", () => {
  const files: Record<string, string> = {
    "streets.xml":
      '<street name="One" width="6"><point x="1" y="4"/><point x="7" y="4"/></street><street name="Two" width="6"><point x="4" y="0"/><point x="4" y="9"/></street>',
    "roomtones.lua":
      'x = 125, y = 70, z = 0, properties = { RoomTone = "Gas" }\nx = 10, y = 15, z = -1, properties = { RoomTone = "BasementGas" }',
    "objects.lua":
      'name = "Fossoil", type = "ZombiesType", x = 120, y = 60, z = 0, width = 12, height = 19',
    "regions.lua": "",
  };
  const data = directory((file) => files[file]);
  expect(data.places).toEqual([{ x: 125.5, y: 70.5, name: "Gas Station", brand: "Fossoil" }]);
  expect(data.crossings).toEqual([{ a: 0, b: 1, x: 4, y: 4 }]);
});
