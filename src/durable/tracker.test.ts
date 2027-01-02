/// <reference types="@cloudflare/vitest-plugin/types" />
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { expect, test } from "vitest";
import { itemIds } from "../catalog/ids";
import { collections } from "../tracker/collections";
import { MAX_QUANTITY } from "../tracker/model";
import journal from "../../drizzle-tracker/meta/_journal.json";

const [id, otherId] = itemIds;
const upgrade = { headers: { Upgrade: "websocket" } };
const url = "https://tracker.test/live";

function newTracker() {
  return exports.Tracker.get(exports.Tracker.newUniqueId());
}

test("uncreated trackers stay absent and catalog validation precedes writes", async () => {
  const stub = newTracker();
  expect(await stub.read()).toBeNull();
  expect(await stub.mutate({ type: "add", id })).toBeNull();
  const missing = await stub.fetch(url, upgrade);
  expect(missing.status).toBe(404);
  await missing.text();
  await runInDurableObject(stub, (instance) => {
    expect(() => instance.create("  ")).toThrow();
  });
  await stub.create("Team");
  await runInDurableObject(stub, (instance) => {
    expect(() => instance.create("Rename")).toThrow();
    expect(() => instance.mutate({ type: "note", id, note: "x".repeat(241) })).toThrow();
    expect(() => instance.mutate({ type: "add", id: "not-in-the-catalog" })).toThrow(
      "Unknown catalog item",
    );
  });
  expect(await stub.read()).toEqual({ name: "Team", revision: 0, items: [], pins: [] });
});

test("recordings on the same VHS type can be tracked independently", async () => {
  const stub = newTracker();
  await stub.create("Tapes");
  const [first, second] = [...itemIds].filter((key) => key.startsWith("Base.VHS_Retail:"));
  await stub.mutate({ type: "add", id: first });
  await stub.mutate({ type: "add", id: second });
  const updated = await stub.mutate({ type: "found", id: first, found: true });
  expect(updated?.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: first, found: true }),
      expect.objectContaining({ id: second, found: false }),
    ]),
  );
});

test("collection edits preserve notes and quantities and treat absent items as owned", async () => {
  const stub = newTracker();
  await stub.create("Library");
  const ids = Object.values(collections).map(({ items }) => items[0].id);
  const book = ids[0];
  const own = (owned: boolean) => stub.mutate({ type: "ownership", ids, owned });
  expect(await own(true)).toMatchObject({ revision: 0, items: [], pins: [] });
  await stub.mutate({ type: "add", id: book });
  await stub.mutate({ type: "adjust", id: book, delta: 1 });
  await stub.mutate({ type: "note", id: book, note: "Both bases" });
  const wanted = await own(false);
  expect(wanted?.items).toHaveLength(3);
  expect(wanted?.items).toContainEqual({ id: book, quantity: 2, note: "Both bases", found: false });
  expect(await own(false)).toEqual(wanted);
  const found = await own(true);
  expect(found?.items).toEqual(wanted?.items.map((item) => ({ ...item, found: true })));
  expect(await own(false)).toEqual({ ...wanted, revision: 6 });
  await own(true);
  await stub.mutate({ type: "clearFound" });
  expect(await own(true)).toMatchObject({ revision: 8, items: [] });
});

test("a whole collection is one validated revision and one live update", async () => {
  const stub = newTracker();
  await stub.create("Book club");
  const ids = collections.books.items.map((item) => item.id);
  await runInDurableObject(stub, (instance) => {
    expect(() =>
      instance.mutate({ type: "ownership", ids: [...ids, "Base.Axe"], owned: false }),
    ).toThrow("Unknown collection item");
  });
  const response = await stub.fetch(url, upgrade);
  const socket = response.webSocket!;
  const initial = nextMessage(socket);
  socket.accept();
  try {
    expect(await initial).toMatchObject({ revision: 0, items: [], pins: [] });
    const pending = nextMessage(socket);
    const changed = await stub.mutate({ type: "ownership", ids, owned: false });
    expect(changed?.revision).toBe(1);
    expect(changed?.items).toHaveLength(ids.length);
    expect(await pending).toEqual(changed);
    const checked = await stub.mutate({ type: "ownership", ids, owned: true });
    expect(checked?.revision).toBe(2);
    expect(checked?.items.every((item) => item.found)).toBe(true);
  } finally {
    socket.close();
  }
});

test("duplicate and concurrent adds increment quantities without losing notes", async () => {
  const stub = newTracker();
  await stub.create("Team");
  await stub.mutate({ type: "add", id });
  await stub.mutate({ type: "note", id, note: "East store" });
  await stub.mutate({ type: "found", id, found: true });
  await Promise.all([stub.mutate({ type: "add", id }), stub.mutate({ type: "add", id })]);
  expect(await stub.read()).toEqual({
    name: "Team",
    revision: 5,
    pins: [],
    items: [{ id, quantity: 3, found: false, note: "East store" }],
  });
  await stub.mutate({ type: "adjust", id, delta: -1 });
  await stub.mutate({ type: "add", id: otherId });
  await stub.mutate({ type: "found", id: otherId, found: true });
  expect((await stub.mutate({ type: "clearFound" }))?.items).toEqual([
    { id, quantity: 2, found: false, note: "East store" },
  ]);
  expect((await stub.mutate({ type: "remove", id }))?.items).toEqual([]);
});

test("quantity limits and stale edits do not advance the revision", async () => {
  const stub = newTracker();
  await stub.create("Team");
  await stub.mutate({ type: "note", id, note: "Removed" });
  const initial = await stub.mutate({ type: "add", id });
  expect(initial?.revision).toBe(1);
  expect(await stub.mutate({ type: "adjust", id, delta: -1 })).toEqual(initial);
  await runInDurableObject(stub, (_, state) => {
    state.storage.sql.exec("UPDATE items SET quantity = ?", MAX_QUANTITY);
  });
  expect(await stub.mutate({ type: "add", id })).toEqual({
    ...initial,
    items: [{ id, found: false, note: "", quantity: MAX_QUANTITY }],
  });
});

test("a failed revision update rolls back the item edit", async () => {
  const stub = newTracker();
  await stub.create("Team");
  await runInDurableObject(stub, (_, state) => {
    state.storage.sql.exec(`
      CREATE TRIGGER reject_revision BEFORE UPDATE ON tracker
      BEGIN SELECT RAISE(ABORT, 'revision update failed'); END
    `);
  });
  await runInDurableObject(stub, (instance) => {
    expect(() => instance.mutate({ type: "add", id })).toThrow("revision update failed");
  });
  expect(await stub.read()).toEqual({ name: "Team", revision: 0, items: [], pins: [] });
});

function nextMessage(socket: WebSocket) {
  return new Promise<unknown>((resolve) => {
    socket.addEventListener("message", (event) => resolve(JSON.parse(String(event.data))), {
      once: true,
    });
  });
}

test("an existing list gains persistent pins without changing its items", async () => {
  const stub = newTracker();
  await stub.create("Original");
  const initial = await stub.mutate({ type: "add", id });
  // Recreate the pre-map schema in this isolated test object.
  await runInDurableObject(stub, (_, state) => {
    state.storage.sql.exec("DROP TABLE pins");
    state.storage.sql.exec(
      "DELETE FROM __drizzle_migrations WHERE created_at >= ?",
      journal.entries[1].when,
    );
  });
  await evictDurableObject(stub);
  expect(await stub.read()).toEqual(initial);
  const point = { x: 112, y: 303, z: 1, label: "Fuel" };
  const withPin = await stub.mutate({ type: "pin", ...point });
  expect(withPin).toEqual({
    ...initial,
    revision: 2,
    pins: [{ ...point, id: 1, generator: false, rainBarrel: false }],
  });
  await evictDurableObject(stub);
  expect(await stub.read()).toEqual(withPin);
  expect(await stub.mutate({ type: "unpin", id: 1 })).toEqual({ ...initial, revision: 3 });
  expect(await stub.mutate({ type: "unpin", id: 1 })).toEqual({ ...initial, revision: 3 });
});

test("generator migration preserves ordinary pins and keeps generators across restarts", async () => {
  const stub = newTracker();
  await stub.create("Generators");
  const before = await stub.mutate({ type: "pin", x: 25, y: 34, z: 0, label: "Generator" });
  await runInDurableObject(stub, (_, state) => {
    state.storage.sql.exec("ALTER TABLE pins DROP COLUMN rainBarrel");
    state.storage.sql.exec("ALTER TABLE pins DROP COLUMN generator");
    state.storage.sql.exec(
      "DELETE FROM __drizzle_migrations WHERE created_at >= ?",
      journal.entries[2].when,
    );
  });
  await evictDurableObject(stub);
  expect(await stub.read()).toEqual(before);
  const point = { x: 41, y: 32, z: -1, generator: true, label: "Generator" };
  const after = await stub.mutate({ type: "pin", ...point });
  expect(after?.pins[1]).toEqual({ ...point, id: 2, rainBarrel: false });
  await evictDurableObject(stub);
  expect(await stub.read()).toEqual(after);
  expect((await stub.mutate({ type: "unpin", id: 2 }))?.pins).toEqual(before?.pins);
});

test("adding rain barrels preserves generators and normal pins over a restart", async () => {
  const stub = newTracker();
  await stub.create("Plumbing");
  const point = { x: 55, y: 66, z: 1, label: "Rain barrel" };
  await stub.mutate({ type: "pin", ...point });
  const before = await stub.mutate({ type: "pin", ...point, label: "Generator", generator: true });
  await runInDurableObject(stub, (_, state) => {
    state.storage.sql.exec("ALTER TABLE pins DROP COLUMN rainBarrel");
    state.storage.sql.exec(
      "DELETE FROM __drizzle_migrations WHERE created_at >= ?",
      journal.entries[3].when,
    );
  });
  await evictDurableObject(stub);
  expect(await stub.read()).toEqual(before);
  const after = await stub.mutate({ type: "pin", ...point, rainBarrel: true });
  expect(after?.pins[2]).toEqual({ ...point, id: 3, generator: false, rainBarrel: true });
  await evictDurableObject(stub);
  expect(await stub.read()).toEqual(after);
  expect((await stub.mutate({ type: "unpin", id: 3 }))?.pins).toEqual(before?.pins);
});

test("only map viewers receive transient positions and all viewers get pins", async () => {
  const stub = newTracker(),
    peer = newTracker();
  await stub.create("Map");
  await peer.create("Other");
  const sockets = await Promise.all(
    [
      stub.fetch(url + "?map=1", upgrade),
      stub.fetch(url, upgrade),
      peer.fetch(url + "?map=1", upgrade),
    ].map(async (res) => {
      const socket = (await res).webSocket!;
      const first = nextMessage(socket);
      socket.accept();
      await first;
      return socket;
    }),
  );
  try {
    await evictDurableObject(stub);
    const [map, list, other] = sockets;
    const positions = { players: [{ name: "Alex", x: 112.1, y: 331, z: 1 }] };
    const one = nextMessage(map),
      two = nextMessage(list),
      three = nextMessage(other);
    expect(await stub.positions(positions)).toBe(true);
    expect(await one).toEqual({ type: "positions", ...positions });
    expect(await stub.read()).toEqual({ name: "Map", items: [], pins: [], revision: 0 });
    const update = nextMessage(map);
    const snapshot = await stub.mutate({
      type: "pin",
      generator: true,
      label: "A",
      x: 112,
      y: 331,
      z: 1,
    });
    expect(await update).toEqual(snapshot);
    expect(await two).toEqual(snapshot);
    const otherSnapshot = await peer.mutate({ type: "add", id });
    expect(await three).toEqual(otherSnapshot);
  } finally {
    for (const socket of sockets) socket.close();
  }
});

test("isolated tracker data survives eviction without repeating migrations", async () => {
  const stub = newTracker();
  const other = newTracker();
  await stub.create("North");
  await other.create("South");
  const initial = await stub.mutate({ type: "add", id });
  await evictDurableObject(stub);
  expect(await stub.read()).toEqual(initial);
  expect(await other.read()).toEqual({ name: "South", revision: 0, items: [], pins: [] });
  const migrations = await runInDurableObject(stub, (_, state) =>
    state.storage.sql.exec("SELECT * FROM __drizzle_migrations").toArray(),
  );
  expect(migrations).toHaveLength(journal.entries.length);
});

test("the hibernating stream pushes initial and updated snapshots and rejects writes", async () => {
  const stub = newTracker();
  await stub.create("Team");
  const initial = await stub.mutate({ type: "add", id });
  const ordinary = await stub.fetch(url);
  expect(ordinary.status).toBe(426);
  await ordinary.text();
  async function subscribe() {
    const response = await stub.fetch(url, upgrade);
    expect(response.status).toBe(101);
    const socket = response.webSocket!;
    const first = nextMessage(socket);
    socket.accept();
    expect(await first).toEqual(initial);
    return socket;
  }
  const socket = await subscribe();
  const peer = await subscribe();
  try {
    expect(await runInDurableObject(stub, (_, state) => state.getWebSockets().length)).toBe(2);
    await evictDurableObject(stub);
    const pending = Promise.all([nextMessage(socket), nextMessage(peer)]);
    const changed = await stub.mutate({ type: "found", id, found: true });
    expect(await pending).toEqual([changed, changed]);
    const closed = new Promise<number>((resolve) => {
      socket.addEventListener("close", (event) => resolve(event.code), { once: true });
    });
    socket.send(JSON.stringify({ type: "remove", id }));
    expect(await closed).toBe(1008);
    expect(await stub.read()).toEqual(changed);
  } finally {
    socket.close();
    peer.close();
  }
});
