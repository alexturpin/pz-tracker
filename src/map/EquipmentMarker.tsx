import { useEffect, useState, type RefObject } from "react";
import { IconBoltFilled, IconDropletFilled } from "@tabler/icons-react";
import type { Equipment } from "../tracker/model";
import type { Camera, Point } from "./geometry";
import type { markerLayer } from "./markers";
import {
  coverageOutline,
  equipmentLabels,
  plumbingTiles,
  zoneFloor,
  tileAt,
  type Location,
} from "./placement";
import styles from "./WorldMap.module.css";

type Props = { view: Camera; layer: ReturnType<typeof markerLayer>; kind: Equipment };

export function EquipmentMarker({
  kind,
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
  const label = equipmentLabels[kind] + " · " + point.x + ", " + point.y + " · Floor " + point.z;
  const floor = hidden ? undefined : zoneFloor(kind, point.z, view.floor);
  const barrel = kind === "rainBarrel";
  return (
    <>
      {floor !== undefined && (
        <svg
          aria-hidden="true"
          className={styles.coverage}
          data-kind={kind}
          data-floor={floor}
          data-preview={!select}
          ref={layer.at(center, floor)}
          width={view.zoom}
          height={view.zoom}
          viewBox="-0.5 -0.5 1 1"
        >
          {barrel && (
            <line y1="-1.5" y2="0" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          )}
          <g transform="matrix(.5 .25 -.5 .25 0 0)">
            {barrel ? (
              plumbingTiles.map(({ x, y }) => (
                <rect
                  key={x + "," + y}
                  x={x - 0.5}
                  y={y - 0.5}
                  width="1"
                  height="1"
                  data-center={x === 0 && y === 0}
                  vectorEffect="non-scaling-stroke"
                />
              ))
            ) : (
              <>
                <polygon points={coverageOutline} vectorEffect="non-scaling-stroke" />
                <rect
                  x="-.5"
                  y="-.5"
                  width="1"
                  height="1"
                  data-center="true"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
          </g>
        </svg>
      )}
      <button
        type="button"
        className={styles.equipment}
        data-kind={kind}
        ref={layer.at(center, point.z)}
        style={{ width: size * 0.6, height: size * 0.6 }}
        title={label}
        aria-label={label}
        disabled={!select}
        onClick={select}
        data-range={floor !== undefined}
      >
        {point.z === view.floor ? (
          <img
            src={barrel ? "/catalog/rain-barrel-world.png" : "/catalog/generator-world.png"}
            alt=""
            width={size}
            height={size * 2}
            draggable={false}
          />
        ) : barrel ? (
          <IconDropletFilled size={20} />
        ) : (
          <IconBoltFilled size={20} />
        )}
      </button>
    </>
  );
}

export function EquipmentPreview({
  kind,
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
  return point && <EquipmentMarker kind={kind} view={view} layer={layer} point={point} />;
}
