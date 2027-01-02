import { DurableObject } from "cloudflare:workers";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle, type DrizzleSqliteDODatabase } from "drizzle-orm/durable-sqlite";
import { migrate } from "drizzle-orm/durable-sqlite/migrator";
import journal from "../../drizzle-tracker/meta/_journal.json";
import { itemIds } from "../catalog/ids";
import { collectionIds } from "../tracker/collections";
import {
  MAX_QUANTITY,
  MAX_PINS,
  trackerActionSchema,
  trackerNameSchema,
  type TrackerAction,
  type TrackerSnapshot,
} from "../tracker/model";
import { items, tracker, pins } from "./schema";
import { positionSchema, type Positions } from "../map/positions";

// The Durable SQLite migrator indexes bundled SQL by journal index (m0000, m0001, ...).
const files = import.meta.glob<string>("../../drizzle-tracker/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});
const migrations = Object.fromEntries(
  journal.entries.map(({ idx, tag }) => [
    `m${String(idx).padStart(4, "0")}`,
    files[`../../drizzle-tracker/${tag}.sql`],
  ]),
);

function setOwnership(tx: DrizzleSqliteDODatabase, ids: string[], owned: boolean) {
  // Missing means wanted. Absent and found items both count as owned.
  // Keep each statement below SQLite's bind limit, even for a full collection.
  let changed = false;
  for (let i = 0; i < ids.length; i += 20) {
    const batch = ids.slice(i, i + 20);
    const rows = owned
      ? tx
          .update(items)
          .set({ found: true })
          .where(and(inArray(items.id, batch), eq(items.found, false)))
          .returning({ id: items.id })
          .all()
      : tx
          .insert(items)
          .values(batch.map((id) => ({ id })))
          .onConflictDoUpdate({
            target: items.id,
            set: { found: false },
            setWhere: eq(items.found, true),
          })
          .returning({ id: items.id })
          .all();
    if (rows.length) changed = true;
  }
  return changed;
}

function applyAction(tx: DrizzleSqliteDODatabase, action: TrackerAction) {
  if (action.type === "pin") {
    if (tx.select({ id: pins.id }).from(pins).all().length >= MAX_PINS)
      throw Error("Too many pins");
    const { x, y, z, label, generator, rainBarrel } = action;
    tx.insert(pins).values({ x, y, z, label, generator, rainBarrel }).run();
    return true;
  }
  if (action.type === "unpin") {
    return tx.delete(pins).where(eq(pins.id, action.id)).returning().all().length > 0;
  }
  if (action.type === "ownership") {
    if (action.ids.some((id) => !collectionIds.has(id))) throw new Error("Unknown collection item");
    return setOwnership(tx, [...new Set(action.ids)], action.owned);
  }
  if (action.type === "clearFound") {
    const removed = tx.delete(items).where(eq(items.found, true)).returning({ id: items.id }).all();
    return removed.length > 0;
  }
  const match = eq(items.id, action.id);
  const current = tx.select().from(items).where(match).get();
  if (!current) {
    if (action.type !== "add") return false;
    tx.insert(items).values({ id: action.id }).run();
    return true;
  }
  if (action.type === "remove") {
    tx.delete(items).where(match).run();
    return true;
  }

  let { quantity, found, note } = current;
  switch (action.type) {
    case "add":
      quantity = Math.min(MAX_QUANTITY, quantity + 1);
      found = false;
      break;
    case "adjust":
      quantity = Math.max(1, Math.min(MAX_QUANTITY, quantity + action.delta));
      break;
    case "found":
      found = action.found;
      break;
    case "note":
      note = action.note;
      break;
  }
  if (quantity === current.quantity && found === current.found && note === current.note)
    return false;
  tx.update(items).set({ quantity, found, note }).where(match).run();
  return true;
}

export class Tracker extends DurableObject<Env> {
  readonly #db;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#db = drizzle(ctx.storage);
    void ctx.blockConcurrencyWhile(() => migrate(this.#db, { journal, migrations }));
  }

  create(name: string) {
    this.#db
      .insert(tracker)
      .values({ singleton: 1, name: trackerNameSchema.parse(name) })
      .run();
  }

  read(): TrackerSnapshot | null {
    const metadata = this.#db.select().from(tracker).get();
    if (!metadata) return null;
    return {
      name: metadata.name,
      revision: metadata.revision,
      items: this.#db.select().from(items).all(),
      pins: this.#db.select().from(pins).all(),
    };
  }

  mutate(input: TrackerAction): TrackerSnapshot | null {
    const action = trackerActionSchema.parse(input);
    // An item removed by a game update can still be deleted from an old list.
    if (action.type === "add" && !itemIds.has(action.id)) throw new Error("Unknown catalog item");
    const metadata = this.#db.select().from(tracker).get();
    if (!metadata) return null;

    const changed = this.#db.transaction((tx) => {
      if (!applyAction(tx, action)) return false;
      tx.update(tracker)
        .set({ revision: metadata.revision + 1 })
        .where(eq(tracker.singleton, 1))
        .run();
      return true;
    });
    const snapshot = this.read();
    if (changed) this.broadcast(JSON.stringify(snapshot));
    return snapshot;
  }

  positions(input: Positions) {
    if (!this.#db.select({ id: tracker.singleton }).from(tracker).get()) return false;
    const { players } = positionSchema.parse(input);
    this.broadcast(JSON.stringify({ type: "positions", players }), "map");
    return true;
  }

  private broadcast(payload: string, tag?: string) {
    for (const socket of this.ctx.getWebSockets(tag)) {
      try {
        socket.send(payload);
      } catch {
        // A disconnected viewer must not interrupt delivery to other viewers.
        socket.close(1011, "Delivery failed");
      }
    }
  }

  fetch(request: Request) {
    if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket upgrade required", { status: 426 });
    }
    const snapshot = this.read();
    if (!snapshot) return new Response("Tracker not found", { status: 404 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, new URL(request.url).searchParams.has("map") ? ["map"] : []);
    server.send(JSON.stringify(snapshot));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket: WebSocket) {
    socket.close(1008, "Read-only stream");
  }

  webSocketClose(socket: WebSocket) {
    socket.close();
  }
}
