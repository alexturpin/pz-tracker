import { useEffect, useState, type RefObject } from "react";
import { IconBoltFilled } from "@tabler/icons-react";
import type { Camera, Point } from "./geometry";
import type { markerLayer } from "./markers";
import { coverageOutline, coversFloor, tileAt, type Location } from "./generator";
import styles from "./WorldMap.module.css";

type Props = { view: Camera; layer: ReturnType<typeof markerLayer> };

export function Generator({
  view,
  layer,
  point,
  hidden,
  select,
}: Props & {
  point: Location;
  hidden?: boolean;
  select?: () => void;
}) {
  const center = { x: point.x + 0.5, y: point.y + 0.5 };
  const size = Math.max(50, view.zoom);
  const label = "Generator · " + point.x + ", " + point.y + " · Floor " + point.z;
  const range = !hidden && coversFloor(point.z, view.floor);
  return (
    <>
      {range && (
        <svg
          aria-hidden="true"
          className={styles.coverage}
          data-preview={!select}
          ref={layer.at(center, view.floor)}
          width={view.zoom}
          height={view.zoom}
          viewBox="-0.5 -0.5 1 1"
        >
          <g transform="matrix(.5 .25 -.5 .25 0 0)">
            <polygon points={coverageOutline} vectorEffect="non-scaling-stroke" />
            <rect x="-.5" y="-.5" width="1" height="1" vectorEffect="non-scaling-stroke" />
          </g>
        </svg>
      )}
      <button
        type="button"
        className={styles.generator}
        ref={layer.at(center, point.z)}
        style={{ width: size * 0.6, height: size * 0.6 }}
        title={label}
        aria-label={label}
        disabled={!select}
        onClick={select}
        data-range={range}
      >
        {point.z === view.floor ? (
          <img
            src="/catalog/generator-world.png"
            alt=""
            width={size}
            height={size * 2}
            draggable={false}
          />
        ) : (
          <IconBoltFilled size={20} />
        )}
      </button>
    </>
  );
}

export function GeneratorPreview({
  view,
  layer,
  canvas,
  locked,
}: Props & {
  canvas: RefObject<HTMLCanvasElement | null>;
  locked?: Location;
}) {
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  useEffect(() => {
    const el = canvas.current;
    if (!el || locked) return;
    const hover = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.buttons) return;
      setOffset({ x: e.offsetX - el.clientWidth / 2, y: e.offsetY - el.clientHeight / 2 });
    };
    const center = () => setOffset({ x: 0, y: 0 });
    el.addEventListener("pointermove", hover);
    el.addEventListener("keydown", center);
    return () => {
      el.removeEventListener("pointermove", hover);
      el.removeEventListener("keydown", center);
    };
  }, [canvas, locked]);
  const point = locked ?? tileAt(view, offset);
  return point && <Generator view={view} layer={layer} point={point} />;
}
