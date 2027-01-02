import { constants } from "node:fs";
import { open, readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const headings = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const maxBytes = 65536;
const pollMs = 500;
const utf8 = new TextDecoder("utf-8", { fatal: true });

// Reopen every poll so a replacement file is picked up after game restarts.
async function readSnapshot(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > maxBytes) throw Error("Invalid position file");
    return utf8.decode(await file.readFile());
  } finally {
    await file.close();
  }
}

export function decode(text, now) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const stamp = lines.shift();
  if (!/^\d+$/.test(stamp)) return;
  const updated = Number(stamp);
  if (
    !Number.isSafeInteger(updated) ||
    now - updated > 10000 ||
    updated - now > 5000 ||
    lines.pop() !== "END" ||
    lines.length > 128
  )
    return;
  const players = [];
  for (const line of lines) {
    const fields = line.split("\t");
    const [name, x, y, z, dir] = fields;
    if (
      fields.length !== 5 ||
      !name.trim() ||
      name.length > 100 ||
      /\p{Cc}/u.test(name) ||
      ![x, y, z].every((n) => n.trim() && Number.isFinite(Number(n)))
    )
      return;
    if (+x < 0 || +x >= 19968 || +y < 0 || +y >= 16128 || Math.abs(+z) > 32) continue;
    const index = headings.indexOf(dir);
    players.push({
      name: name.trim(),
      x: +x,
      y: +y,
      z: +z,
      ...(index < 0 ? {} : { heading: index * 45 }),
    });
  }
  return { updated, players };
}

export async function loadConfig(env, read = readFile) {
  async function credential(key) {
    const path = env[key + "_FILE"];
    if (path === undefined) return env[key];
    if (!path || env[key] !== undefined) throw Error("Ambiguous relay configuration");
    return (await read(path, "utf8")).replace(/\r?\n$/, "");
  }
  return {
    PZ_TRACKER_URL: await credential("PZ_TRACKER_URL"),
    PZ_RELAY_TOKEN: await credential("PZ_RELAY_TOKEN"),
    PZ_POSITION_FILE: env.PZ_POSITION_FILE,
  };
}

export function relay(
  { PZ_TRACKER_URL: url, PZ_RELAY_TOKEN: token, PZ_POSITION_FILE: file },
  { read = readSnapshot, send = fetch, now = Date.now } = {},
) {
  if (!url || /\s/.test(url) || !file || !token || !/^[!-~]{32,}$/.test(token))
    throw Error("Missing or invalid relay configuration");
  const target = URL.parse(url);
  if (
    !target ||
    target.protocol !== "https:" ||
    !/^\/t\/[a-f0-9]{64}\/?$/.test(target.pathname) ||
    target.username ||
    target.password
  )
    throw Error("Expected an HTTPS tracker link");
  target.pathname = target.pathname.replace(/\/$/, "") + "/positions";
  target.search = target.hash = "";
  let last;
  let empty = false;
  return async function poll() {
    const data = decode(await read(file), now());
    if (!data) return "waiting";
    if (last === data.updated || (!data.players.length && empty)) return "idle";
    // A timeout can happen after the Worker broadcast. Always allow a
    // subsequent empty snapshot to clear a possibly delivered player list.
    empty = false;
    const response = await send(target, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ players: data.players }),
    });
    if (response.status !== 204) {
      await response.body?.cancel();
      throw new PublishError(response.status);
    }
    last = data.updated;
    empty = data.players.length === 0;
    return "published";
  };
}

class PublishError extends Error {
  constructor(status) {
    super("Unexpected HTTP status " + status);
  }
}

async function run() {
  if (process.argv[2] === "--check") {
    const snapshot = decode(await readSnapshot(process.env.PZ_POSITION_FILE), Date.now());
    if (!snapshot) throw Error("Invalid snapshot");
    console.info("Fresh position snapshot verified. No data sent.");
    return;
  }
  if (process.argv.length > 2) throw Error("Unknown arguments");
  const poll = relay(await loadConfig(process.env));
  let delay = pollMs;
  let state;
  for (;;) {
    try {
      const result = await poll();
      if (result === "published" && state !== "ready") {
        console.info("Relay publish accepted (HTTP 204).");
        state = "ready";
      }
      delay = pollMs;
    } catch (error) {
      // File paths, URLs, headers and response bodies must never reach the journal.
      const issue =
        error instanceof PublishError ? error.message : "Cannot read or publish positions";
      if (state !== issue) console.warn(issue + ". Retrying.");
      state = issue;
      delay = Math.min(8000, delay * 2);
    }
    await sleep(delay);
  }
}

if (import.meta.main) {
  run().catch(() => {
    console.error("Relay startup or snapshot check failed. Check configuration and file access.");
    process.exitCode = 1;
  });
}
