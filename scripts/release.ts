import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import * as z from "zod";
import items from "../src/catalog/generated/items.json" with { type: "json" };

const action = z.enum(["--check", "--publish"]).parse(process.argv[2]);
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
const exposed = git(
  "ls-files",
  "--cached",
  "--others",
  "--exclude-standard",
  "--",
  "public/catalog",
  "public/map",
  "src/catalog/generated",
  ".cloudflare",
  ".env",
);
if (exposed)
  throw new Error("Generated assets, build output and .env must be ignored and untracked.");

const output = ".cloudflare/output/v1";
const worker = `${output}/workers/default`;
const readConfig = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
z.object({
  buildContext: z.object({ mode: z.literal("production"), isPreview: z.literal(false) }),
}).parse(readConfig(`${output}/config.json`));
z.object({
  name: z.literal("pz-tracker"),
  exports: z.object({
    Tracker: z.object({ type: z.literal("durable-object"), storage: z.literal("sqlite") }),
  }),
}).parse(readConfig(`${worker}/worker.config.json`));

const icons = new Set(readdirSync(`${worker}/assets/catalog`).map((file) => "/catalog/" + file));
if (!icons.delete("/catalog/generator-world.png")) throw Error("Missing generator world sprite.");
if (!icons.delete("/catalog/rain-barrel-world.png"))
  throw Error("Missing rain barrel world sprite.");
const mapDir = `${worker}/assets/map`;
const world = z
  .object({
    cells: z.array(z.string()).nonempty(),
    tiles: z.array(z.string()).nonempty(),
    sheets: z.int().positive(),
  })
  .parse(readConfig(mapDir + "/world.json"));
const mapFiles = new Set(readdirSync(mapDir));
const expectedMap = [
  "world.json",
  "sprites.bin",
  "places.bin",
  "mini.webp",
  ...world.tiles,
  ...world.cells.map((key) => key + ".bin"),
  ...Array.from({ length: world.sheets }, (_, i) => "a" + i + ".webp"),
];
if (expectedMap.length !== mapFiles.size || expectedMap.some((file) => !mapFiles.has(file)))
  throw Error("Built map differs from the generated manifest.");
const expected = new Set(items.map((item) => item.icon).filter(Boolean));
if (
  !expected.size ||
  expected.size !== icons.size ||
  [...expected].some((icon) => !icons.has(icon))
) {
  throw new Error(
    "Built icons differ from the catalogue. Check public/catalog for stale or missing files.",
  );
}
console.log(
  `Verified pz-tracker production build with ${items.length} items and ${icons.size} icons.`,
);

function truncate(text: string, bytes: number) {
  let result = "";
  for (const char of text) {
    if (Buffer.byteLength(result + char) > bytes) break;
    result += char;
  }
  return result;
}

if (action === "--publish") {
  const [sha, subject, author] = git("log", "-1", "--format=%H%x00%s%x00%an").split("\0");
  const suffix = "; author: " + truncate(author, 70);
  const message = truncate(subject, 100 - Buffer.byteLength(suffix)) + suffix;
  const dirty = git("status", "--porcelain") ? " (uncommitted changes included)" : "";
  console.log(`Publishing pz-tracker from ${sha}${dirty}`);
  execFileSync(
    process.execPath,
    [
      "node_modules/cf/bin/cf",
      "deploy",
      "--prebuilt",
      "--mode",
      "production",
      "--tag",
      sha,
      "--message",
      message,
    ],
    { stdio: "inherit" },
  );
}
