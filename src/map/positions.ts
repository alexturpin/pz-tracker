import * as z from "zod";
export const maxAge = 20_000;
export const positionSchema = z.strictObject({
  players: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(100),
        x: z.number().min(0).lt(19968),
        y: z.number().min(0).lt(16128),
        z: z.number().min(-32).max(32),
        heading: z.number().optional(),
      }),
    )
    .max(128),
});
export type Positions = z.infer<typeof positionSchema>;
export type Player = Positions["players"][number];
