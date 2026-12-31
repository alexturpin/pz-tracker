import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const headings = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export function decode(text, now) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const updated = Number(lines.shift());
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

export function relay({ PZ_TRACKER_URL: url, PZ_RELAY_TOKEN: token, PZ_POSITION_FILE: file }) {
  if (!url || !file || !token || token.length < 32)
    throw Error("Missing or invalid relay configuration");
  const target = new URL(url);
  if (
    target.protocol !== "https:" ||
    !/^\/t\/[a-f0-9]{64}\/?$/.test(target.pathname) ||
    target.username ||
    target.password
  )
    throw Error("Expected an HTTPS tracker link");
  target.pathname = target.pathname.replace(/\/$/, "") + "/positions";
  target.search = target.hash = "";
  let last,
    empty = false;
  return async function poll() {
    const data = decode(await readFile(file, "utf8"), Date.now());
    if (!data || last === data.updated) return;
    if (!data.players.length && empty) return;
    const response = await fetch(target, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ players: data.players }),
    });
    if (!response.ok) throw Error("Publish failed");
    last = data.updated;
    empty = data.players.length === 0;
  };
}

if (import.meta.main) {
  const poll = relay(process.env);
  let delay = 500;
  for (;;) {
    try {
      await poll();
      delay = 500;
    } catch {
      if (delay === 500) console.warn("Unable to read or publish positions. Retrying.");
      delay = Math.min(8000, delay * 2);
    }
    await sleep(delay);
  }
}
