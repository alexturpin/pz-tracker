import { timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { positionSchema, type Positions } from "./positions";

export async function publishPositions(
  request: Request,
  id: string,
  credentials: string | undefined,
  publish: (p: Positions) => Promise<boolean>,
) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  let token: unknown;
  try {
    token = JSON.parse(credentials ?? "{}")[id];
  } catch {
    return new Response(null, { status: 503 });
  }
  if (typeof token !== "string" || token.length < 32) return new Response(null, { status: 404 });
  const expected = Buffer.from("Bearer " + token);
  const sent = Buffer.from(request.headers.get("Authorization") ?? "");
  if (sent.length !== expected.length || !timingSafeEqual(sent, expected))
    return new Response(null, { status: 403 });
  const size = Number(request.headers.get("content-length"));
  if (!size || size > 65536) return new Response(null, { status: 413 });
  const parsed = positionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  return new Response(null, { status: (await publish(parsed.data)) ? 204 : 404 });
}
