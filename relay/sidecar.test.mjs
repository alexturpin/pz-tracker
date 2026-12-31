import { expect, test } from "vitest";
import { decode, relay } from "./sidecar.mjs";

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
