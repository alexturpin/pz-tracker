import type { Directory, Street, Place, Crossing } from "../src/map/places.ts";
import type { Point } from "../src/map/geometry.ts";

type Segment = {
  road: number;
  start: Point;
  dx: number;
  dy: number;
  first: boolean;
  last: boolean;
};

export function intersections(streets: Street[]) {
  const segments: Segment[] = [];
  const crossings: Crossing[] = [];
  for (const [road, { points }] of streets.entries()) {
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1];
      const dx = points[i].x - start.x,
        dy = points[i].y - start.y;
      if (!dx && !dy) continue;
      segments.push({ road, start, dx, dy, first: i === 1, last: i === points.length - 1 });
    }
  }
  // A T junction can stop at the curb. Only extend the actual ends of a
  // road, never the short segments that describe bends along its length.
  function contains(s: Segment, t: number, width: number) {
    if (t >= 0 && t <= 1) return true;
    return (
      (t < 0 ? s.first : s.last) &&
      Math.abs(t < 0 ? t : t - 1) * Math.hypot(s.dx, s.dy) <= width / 2 + 0.5
    );
  }
  for (const [i, a] of segments.entries()) {
    for (let j = i + 1; j < segments.length; j++) {
      const b = segments[j];
      const det = a.dx * b.dy - a.dy * b.dx;
      if (!det || a.road === b.road) continue;
      const dx = b.start.x - a.start.x,
        dy = b.start.y - a.start.y;
      const t = (dx * b.dy - dy * b.dx) / det,
        u = (dx * a.dy - dy * a.dx) / det;
      const one = streets[a.road],
        two = streets[b.road];
      if (!contains(a, t, two.width) || !contains(b, u, one.width) || one.name === two.name)
        continue;
      const x = a.start.x + t * a.dx,
        y = a.start.y + t * a.dy;
      if (
        crossings.some(
          (p) =>
            Math.abs(p.x - x) < 5 &&
            Math.abs(p.y - y) < 5 &&
            ((streets[p.a].name === one.name && streets[p.b].name === two.name) ||
              (streets[p.a].name === two.name && streets[p.b].name === one.name)),
        )
      )
        continue;
      crossings.push({ a: a.road, b: b.road, x: +x.toFixed(2), y: +y.toFixed(2) });
    }
  }
  return crossings;
}

const types: Record<string, string> = {
  Farmhouse: "Farm",
  FarmStorage: "Farm",
  Farmhousing: "Farm",
  Farmstore: "Farm Store",
  Firestation: "Fire Station",
  Police: "Police Station",
  Gas: "Gas Station",
  Post: "Post Office",
  BarWood: "Bar",
  Cardealership: "Car Dealership",
  Carsupplystore: "Auto Parts Store",
  Bookstore: "Bookstore",
  Garagestorage: "Storage Units",
  Generalstore: "General Store",
  Cornerstore: "Corner Store",
  IndustrialWarehouse: "Warehouse",
  Warehousestorage: "Warehouse",
  Medical: "Medical Clinic",
  Mechanic: "Auto Repair Shop",
  Gunclub: "Gun Club",
  Shootingrange: "Shooting Range",
  Toolstore: "Tool Store",
  ShopHunting: "Hunting Store",
  ShopCamping: "Camping Store",
  Clothesstore: "Clothing Store",
  Departmentstore: "Department Store",
  Furniturestore: "Furniture Store",
  Gardenstore: "Garden Store",
  Paintshop: "Paint Shop",
  Coffeeshop: "Coffee Shop",
  Restaurant: "Restaurant",
  Pizzawhirled: "Pizza Whirled",
  Musicstore: "Music Store",
  Movierental: "Video Store",
  Sportstore: "Sporting Goods Store",
  Grocery: "Grocery Store",
  Liquorstore: "Liquor Store",
  Pawnshop: "Pawn Shop",
  Weddingstore: "Wedding Store",
  Weldingshop: "Welding Shop",
  SchoolColege: "College",
  SchoolDorms: "School Dorms",
  Busshelter: "Bus Stop",
  Trainstation: "Train Station",
  Rangerstation: "Ranger Station",
  Radiostation: "Radio Station",
  Tvstudio: "TV Studio",
  Funeralhome: "Funeral Home",
  Fitnesscenter: "Fitness Center",
  Detentioncenter: "Detention Center",
  Countryclub: "Country Club",
  Bowlingalley: "Bowling Alley",
  Fishbait: "Bait Shop",
  Vetrenarian: "Veterinarian",
  Hanger: "Hangar",
  Tornadoshelter: "Tornado Shelter",
  ScrapyardGarage: "Scrapyard",
  Trainyard: "Train Yard",
  Bedandbreakfast: "Bed and Breakfast",
  Zippee: "Zippee Market",
  Rollerrink: "Roller Rink",
  Lasertag: "Laser Tag",
  Boatclub: "Boat Club",
  Kicthenshowroom: "Kitchen Showroom",
  Photobooth: "Photo Booth",
  Reccenter: "Recreation Center",
  Nursinghome: "Nursing Home",
  Publicwashroom: "Public Washroom",
  Recordingstudio: "Recording Studio",
  Traincar: "Train Car",
  RestareaBathrooms: "Rest Area Bathrooms",
  Cleaningservices: "Cleaning Services",
  HorseridingCentre: "Horse Riding Centre",
  Wildwestoffice: "Wild West Office",
  Changerooms: "Changing Rooms",
  Lakehouse: "Lake House",
  Bargnclothes: "Bargain Clothes",
  TrainstationAbadoned: "Abandoned Train Station",
  Transportcompany: "Transport Company",
  Tobaccostore: "Tobacco Store",
  Hayshipping: "Hay Shipping",
  Cattlelot: "Cattle Lot",
  Cattleauction: "Cattle Auction",
  Summercamp: "Summer Camp",
  Offices: "Office",
  CountryclubGolfcarts: "Country Club Golf Carts",
  CountryclubChangerooms: "Country Club Changing Rooms",
  CountryclubSnackbar: "Country Club Snack Bar",
};
const brands: Record<string, string> = {
  Gas2Go: "Gas 2 Go",
  ThunderGas: "Thunder Gas",
  Fossoil: "Fossoil",
  Gigamart: "GigaMart",
  Spiffo: "Spiffo's",
  PizzaWhirled: "Pizza Whirled",
};
function title(name: string) {
  return name
    .replace("Countryclub", "CountryClub")
    .replace("Waterpurification", "WaterPurification")
    .replace("Animalsanctuary", "AnimalSanctuary")
    .replace("Musicfestival", "MusicFestival")
    .replace("Trainyard", "TrainYard")
    .replace(/([a-z])([A-Z])/g, "$1 $2");
}

export function directory(read: (file: string) => string): Directory {
  const streets: Street[] = [];
  for (const [, name, width, body] of read("streets.xml").matchAll(
    /<street name="([^"]+)" width="([\d.]+)">([\s\S]*?)<\/street>/g,
  )) {
    const points = Array.from(body.matchAll(/<point x="([-\d.]+)" y="([-\d.]+)"/g), ([, x, y]) => ({
      x: +x,
      y: +y,
    }));
    if (points.length > 1) streets.push({ name, width: +width, points });
  }
  const places: Place[] = [];
  // Whole-building room tones carry a location and building use, even
  // where the game has no proper name. Skip basements and generic rooms.
  for (const [, x, y, tone] of read("roomtones.lua").matchAll(
    /x = (\d+), y = (\d+), z = 0, .*?RoomTone = "(\w+)"/g,
  )) {
    if (
      /^(Generic|Basement|Arena\d|House|Trailer|Garage$|Shed$|Outhouse|Townhouse|ApartmentBuilding|Brownbrick|Redbrick|Singleapartment)|Burnt$|Abandoned$|Damaged$/.test(
        tone,
      )
    )
      continue;
    places.push({ x: +x + 0.5, y: +y + 0.5, name: types[tone] ?? title(tone) });
  }
  // Use named regions and specific business zones, not individual spawn points.
  for (const file of ["regions.lua", "objects.lua"]) {
    for (const [, raw, type, x, y, w, h] of read(file).matchAll(
      /name = "([^"]+)", type = "(BuildingName|ZombiesType)", x = (\d+), y = (\d+), z = 0, width = (\d+), height = (\d+)/g,
    )) {
      const name = type === "BuildingName" ? title(raw) : brands[raw.trim()];
      if (!name) continue;
      const left = Number(x),
        top = Number(y),
        width = Number(w),
        height = Number(h);
      const existing = places.find(
        (p) => p.x >= left && p.x < left + width && p.y >= top && p.y < top + height,
      );
      const kind = ["Gas2Go", "ThunderGas", "Fossoil"].includes(raw.trim())
        ? "Gas Station"
        : raw === "Spiffo"
          ? "Restaurant"
          : raw === "Gigamart"
            ? "Grocery Store"
            : undefined;
      if (existing) {
        if (kind) existing.name = kind;
        if (existing.name !== name) existing.brand = name;
      } else
        places.push({
          name: kind ?? name,
          brand: kind ? name : undefined,
          x: left + width / 2,
          y: top + height / 2,
        });
    }
  }
  const crossings = intersections(streets);
  if (!places.length || !crossings.length) throw Error("Missing map locations or street crossings");
  return { places, streets, crossings };
}
