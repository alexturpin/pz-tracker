import { afterEach, expect, test, vi } from "vitest";
import { readRecentTrackers, rememberTracker, removeRecentTracker } from "./recent";

afterEach(() => vi.unstubAllGlobals());

function mockStorage(initial: string | null = null) {
  let stored = initial;
  vi.stubGlobal("window", {
    localStorage: {
      getItem: () => stored,
      setItem: (_key: string, value: string) => {
        stored = value;
      },
    },
  });
}

const id = (n: number) => n.toString(16).padStart(64, "0");

test("recent visits are unique by ID, newest first, and capped at five", () => {
  mockStorage();
  expect(readRecentTrackers()).toEqual([]);
  for (let n = 1; n <= 6; n++) rememberTracker(id(n), "Safehouse");
  rememberTracker(id(4), "Safehouse");
  expect(readRecentTrackers().map((item) => item.id)).toEqual([4, 6, 5, 3, 2].map(id));
});

test("removing a visit preserves same-name trackers and allows revisiting", () => {
  mockStorage();
  rememberTracker(id(1), "Base");
  rememberTracker(id(2), "Base");
  removeRecentTracker(id(2));
  expect(readRecentTrackers()).toEqual([{ id: id(1), name: "Base" }]);
  removeRecentTracker(id(1));
  expect(readRecentTrackers()).toEqual([]);
  rememberTracker(id(2), "Base");
  expect(readRecentTrackers()).toEqual([{ id: id(2), name: "Base" }]);
});

test("invalid history does not hide valid entries or prevent future visits", () => {
  const valid = { id: id(1), name: "Rosewood" };
  mockStorage(JSON.stringify([null, { id: "invalid", name: "Invalid" }, valid, valid]));
  expect(readRecentTrackers()).toEqual([valid]);
  mockStorage("{");
  expect(readRecentTrackers()).toEqual([]);
  rememberTracker(valid.id, valid.name);
  expect(readRecentTrackers()).toEqual([valid]);
});

test("unavailable browser storage leaves the history empty", () => {
  vi.stubGlobal("window", {
    get localStorage() {
      throw new Error("Storage disabled");
    },
  });
  rememberTracker(id(1), "West Point");
  expect(readRecentTrackers()).toEqual([]);
});
