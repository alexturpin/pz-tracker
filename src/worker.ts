import start from "@tanstack/react-start/server-entry";
import { lookupTracker } from "./tracker/objects.server";
import { publishPositions } from "./map/publish.server";

export { Tracker } from "./durable/tracker";

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const relay = /^\/t\/([a-f0-9]{64})\/positions$/.exec(url.pathname);
    if (relay)
      return publishPositions(request, relay[1], process.env.PZ_RELAYS, async (positions) => {
        return (await lookupTracker(relay[1])?.positions(positions)) ?? false;
      });
    const stream = /^\/t\/([a-f0-9]{64})\/live$/.exec(url.pathname);
    if (!stream) return start.fetch(request);
    if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket required", { status: 426 });
    }
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return new Response(null, { status: 403 });
    const tracker = lookupTracker(stream[1]);
    if (!tracker) return new Response(null, { status: 404 });
    return tracker.fetch(request);
  },
};
