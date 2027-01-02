import { expect, test } from "vitest";
import { decode, loadConfig, relay } from "./sidecar.mjs";

test("read a complete heartbeat, including an empty server", () => {
  const now = 1800000000000;
  expect(decode(now + "\nJo\t123.5\t456\t-1\tNE\nEND", now)).toEqual({
    updated: now,
    players: [{ name: "Jo", x: 123.5, y: 456, z: -1, heading: 45 }],
  });
  expect(decode(now + "\r\nEND", now)).toEqual({ updated: now, players: [] });
  expect(decode(now + "\nJo\t123", now)).toBeUndefined();
  expect(decode(now + "\nEND", now + 21000)).toBeUndefined();
  expect(decode(now + "\nJo\t0\tNaN\t0\t\nEND", now)).toBeUndefined();
  expect(() =>
    relay({
      PZ_TRACKER_URL: "http://tracker.test/t/" + "a".repeat(64),
      PZ_RELAY_TOKEN: "x".repeat(40),
      PZ_POSITION_FILE: "positions.txt",
    }),
  ).toThrow();
});

const id = "a".repeat(64);
const config = {
  PZ_TRACKER_URL: "https://tracker.test/t/" + id + "/?map=iso#here",
  PZ_RELAY_TOKEN: "test".repeat(10),
  PZ_POSITION_FILE: "positions.txt",
};

test("accept multiple players, Unicode, negative floors and optional compass directions", () => {
  const names = ["O’Test", "测试", "A B", "🍵", "É", "N/A", "1", "2", "3", "4"];
  const rows = ["N", "NE", "E", "SE", "S", "SW", "W", "NW", "", "unknown"].map(
    (dir, i) => names[i] + "\t1.5\t2.5\t-3\t" + dir,
  );
  expect(decode(["10000", ...rows, "END"].join("\n"), 10000)?.players).toEqual(
    names.map((name, i) => ({
      name,
      x: 1.5,
      y: 2.5,
      z: -3,
      ...(i < 8 ? { heading: i * 45 } : {}),
    })),
  );
});

test("only forward a complete, fresh, bounded snapshot", () => {
  const row = "Example\t1\t2\t0\tN\n";
  for (const text of [
    "10000\n" + row + "EN",
    "10000\n" + row + "truncated\nEND",
    "10000\n" + row.repeat(129) + "END",
    "10000\nA\rB\t1\t2\t3\tS\nEND",
    "10000\nA\t1\t\t3\tS\nEND",
    "1e4\nEND",
    "25001\nEND",
    "9999\nEND",
  ])
    expect(decode(text, 20000)).toBeUndefined();
  expect(decode("10000\n" + row + "Outside\t-1\t2\t0\tN\nEND", 20000)?.players).toHaveLength(1);
});

test("load one credential source per setting, rejecting unsafe targets and token injection", async () => {
  const env = {
    PZ_POSITION_FILE: config.PZ_POSITION_FILE,
    PZ_TRACKER_URL_FILE: "/credentials/url",
    PZ_RELAY_TOKEN_FILE: "/credentials/token",
  };
  const read = async (path) =>
    path === env.PZ_TRACKER_URL_FILE
      ? config.PZ_TRACKER_URL + "\n"
      : config.PZ_RELAY_TOKEN + "\r\n";
  expect(await loadConfig(env, read)).toEqual(config);
  expect(await loadConfig(config)).toEqual(config);
  await expect(loadConfig({ ...env, ...config }, read)).rejects.toThrow();
  for (const url of ["invalid", "https://tracker.test/t/x", "https://u:p@tracker.test/t/" + id]) {
    expect(() => relay({ ...config, PZ_TRACKER_URL: url })).toThrow();
  }
  for (const token of ["short", config.PZ_RELAY_TOKEN + "\nextra"]) {
    expect(() => relay({ ...config, PZ_RELAY_TOKEN: token })).toThrow();
  }
});

test("retry failed snapshots and resume after outages without replaying stale data", async () => {
  let now = 100000;
  let text;
  let status = 204;
  const sent = [];
  const poll = relay(config, {
    now: () => now,
    read: async () => {
      if (!text) throw Error("missing file");
      return text;
    },
    send: async (target, options) => {
      expect(target.href).toBe("https://tracker.test/t/" + id + "/positions");
      expect(options).toMatchObject({
        method: "POST",
        redirect: "error",
        headers: {
          Authorization: "Bearer " + config.PZ_RELAY_TOKEN,
          "Content-Type": "application/json",
        },
      });
      sent.push(JSON.parse(options.body).players.length);
      if (!status) throw Error("timeout");
      return new Response(null, { status });
    },
  });
  await expect(poll()).rejects.toThrow("missing file");
  text = now + "\nEND";
  expect(await poll()).toBe("published");
  text = ++now + "\nEND";
  expect(await poll()).toBe("idle");
  text = ++now + "\nExample\t1\t2\t0\tNE\n";
  expect(await poll()).toBe("waiting");
  text += "END";
  status = 0;
  await expect(poll()).rejects.toThrow("timeout");
  text = ++now + "\nEND";
  status = 204;
  expect(await poll()).toBe("published");
  text = ++now + "\nExample\t1\t2\t0\tNE\nEND";
  for (status of [403, 503, 200]) await expect(poll()).rejects.toThrow("HTTP status " + status);
  status = 204;
  expect(await poll()).toBe("published");
  expect(await poll()).toBe("idle");
  now += 10001;
  expect(await poll()).toBe("waiting");
  text = now + "\nEND";
  expect(await poll()).toBe("published");
  expect(sent).toEqual([0, 1, 0, 1, 1, 1, 1, 0]);
});
