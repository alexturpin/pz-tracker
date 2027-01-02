import * as z from "zod";

export const MAX_QUANTITY = 999;
export const trackerNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a tracker name.")
  .max(60, "Use 60 characters or fewer.");
export const noteSchema = z.string().trim().max(240, "Use 240 characters or fewer.");
export const trackerIdSchema = z.string().regex(/^[a-f0-9]{64}$/);
const id = z.string().min(1).max(200);
export const pinLabel = z.string().trim().min(1, "Enter a pin name.").max(48);
export const pinSchema = z.object({
  label: pinLabel,
  generator: z.boolean().optional(),
  rainBarrel: z.boolean().optional(),
  x: z.int().min(0).max(19967),
  y: z.int().min(0).max(16127),
  z: z.int().min(-17).max(29),
});
function validPlacement(pin: z.infer<typeof pinSchema>) {
  return !pin.rainBarrel || (!pin.generator && pin.z > -17);
}
const savedPin = pinSchema.extend({ id: z.int().positive() }).refine(validPlacement);
export type Pin = z.infer<typeof savedPin>;
export function equipmentKind(pin: Pin) {
  if (pin.rainBarrel) return "rainBarrel" as const;
  if (pin.generator) return "generator" as const;
}
export type Equipment = NonNullable<ReturnType<typeof equipmentKind>>;
export const MAX_PINS = 200;

export const trackerActionSchema = z.discriminatedUnion("type", [
  pinSchema
    .extend({ type: z.literal("pin") })
    .strict()
    .refine(validPlacement),
  z.strictObject({ type: z.literal("unpin"), id: z.int().positive() }),
  z.strictObject({ type: z.literal("add"), id }),
  z.strictObject({ type: z.literal("adjust"), id, delta: z.literal([1, -1]) }),
  z.strictObject({ type: z.literal("found"), id, found: z.boolean() }),
  z.strictObject({
    type: z.literal("ownership"),
    ids: z.array(id).min(1).max(256),
    owned: z.boolean(),
  }),
  z.strictObject({ type: z.literal("note"), id, note: noteSchema }),
  z.strictObject({ type: z.literal("remove"), id }),
  z.strictObject({ type: z.literal("clearFound") }),
]);

const trackerItemSchema = z.object({
  id,
  quantity: z.int().min(1).max(MAX_QUANTITY),
  found: z.boolean(),
  note: noteSchema,
});
export const snapshotSchema = z.object({
  name: trackerNameSchema,
  revision: z.int().nonnegative(),
  items: z.array(trackerItemSchema),
  pins: z.array(savedPin).default([]),
});

export type TrackerAction = z.infer<typeof trackerActionSchema>;
export type TrackerItem = z.infer<typeof trackerItemSchema>;
export type TrackerSnapshot = z.infer<typeof snapshotSchema>;
