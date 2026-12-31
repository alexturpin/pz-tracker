import type { indexCell } from "./cell";

// One block spans a quarter cell on each axis. At 8 px per diamond
// a 64-square edge projects to 256 × 128 px. Allow 12 px for wall height.
export const blockSize = 64;
export function paintBlock(
  sheet: ImageBitmap,
  sprites: number[][],
  cell: ReturnType<typeof indexCell>,
  floor: Uint32Array,
  bx: number,
  by: number,
  fade: boolean,
) {
  const image = new OffscreenCanvas(512, 268);
  const ctx = image.getContext("2d")!;
  const start = (bx % 4) * blockSize + (by % 4) * blockSize * 256;
  for (let i = 0; i < blockSize; i++)
    for (let j = 0; j < blockSize; j++) {
      const pos = floor[start + i + j * 256];
      if (!pos) continue;
      const x = 252 + (i - j) * 4,
        y = (i + j) * 2;
      for (let s = 1; s <= cell.words[pos]; s++) {
        const id = cell.words[pos + s];
        if (fade) ctx.globalAlpha = sprites[id][7] ? 0.2 : 1;
        ctx.drawImage(sheet, (id % 128) * 8, (id >> 7) * 16, 8, 16, x, y, 8, 16);
      }
    }
  return image.transferToImageBitmap();
}
