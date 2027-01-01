import { clamp, project, type Camera } from "./geometry";

// Same origin as scripts/overview.ts. Each parent covers exactly four children.
export function tiles(c: Camera, w: number, h: number, level: number, margin = 0) {
  const size = 128 * 2 ** level * c.zoom;
  const { x, y } = project(c, -8192, 8192);
  const left = Math.floor((-w - margin - x) / size),
    top = Math.floor((-h - margin - y) / size);
  const visible = [];
  for (let col = left; x + col * size < w + margin; col++)
    for (let row = top; y + row * size < h + margin; row++) {
      const dx = x + col * size,
        dy = y + row * size;
      visible.push({
        name: `i${level}_${col}_${row}.webp`,
        x: dx,
        y: dy,
        size,
        distance: Math.hypot(dx + size / 2, dy + size / 2),
      });
    }
  return visible.sort((a, b) => a.distance - b.distance);
}

export function tileLevel(zoom: number) {
  return clamp(Math.round(Math.log2(4 / zoom)), 0, 7);
}

export async function download(
  file: string,
  version: string,
  signal?: AbortSignal,
  background = false,
) {
  const response = await fetch("/map/" + file + (version ? "?v=" + version : ""), {
    signal,
    priority: background ? "low" : "auto",
    cache: version ? "force-cache" : "default",
  });
  if (!response.ok || !response.body) throw Error("Missing map data: " + file);
  return response;
}

export async function unpack(
  file: string,
  version: string,
  signal?: AbortSignal,
  background = false,
) {
  const response = await download(file, version, signal, background);
  return new Response(response.body!.pipeThrough(new DecompressionStream("gzip")));
}
