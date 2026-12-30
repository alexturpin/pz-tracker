import { createServerFn } from "@tanstack/react-start";
import * as z from "zod";
import { snapshotSchema, trackerActionSchema, trackerIdSchema, trackerNameSchema } from "./model";
import { lookupTracker, newTracker } from "./objects.server";

export const createTracker = createServerFn({ method: "POST" })
  .validator(trackerNameSchema)
  .handler(async ({ data }) => {
    const tracker = newTracker();
    await tracker.create(data);
    return tracker.id.toString();
  });

export const readTracker = createServerFn({ method: "GET" })
  .validator(trackerIdSchema)
  .handler(async ({ data }) =>
    snapshotSchema.nullable().parse((await lookupTracker(data)?.read()) ?? null),
  );

export const editTracker = createServerFn({ method: "POST" })
  .validator(z.strictObject({ id: trackerIdSchema, action: trackerActionSchema }))
  .handler(async ({ data }) =>
    snapshotSchema.nullable().parse((await lookupTracker(data.id)?.mutate(data.action)) ?? null),
  );
