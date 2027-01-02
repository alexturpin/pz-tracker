import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Each object's database contains just one tracker, identified by its namespace ID.
export const tracker = sqliteTable("tracker", {
  singleton: integer().primaryKey(),
  name: text().notNull(),
  revision: integer().notNull().default(0),
});

export const items = sqliteTable("items", {
  id: text().primaryKey(),
  quantity: integer().notNull().default(1),
  found: integer({ mode: "boolean" }).notNull().default(false),
  note: text().notNull().default(""),
});

export const pins = sqliteTable("pins", {
  id: integer().primaryKey({ autoIncrement: true }),
  label: text().notNull(),
  generator: integer({ mode: "boolean" }).notNull().default(false),
  rainBarrel: integer({ mode: "boolean" }).notNull().default(false),
  x: integer().notNull(),
  y: integer().notNull(),
  z: integer().notNull(),
});
