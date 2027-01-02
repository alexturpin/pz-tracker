import { useEffect, useState, type RefObject } from "react";
import { IconBoltFilled } from "@tabler/icons-react";
import type { Equipment } from "../tracker/model";
import type { Camera, Point } from "./geometry";
import type { markerLayer } from "./markers";
import {
  coverageOutline,
  equipmentLabels,
  plumbingTiles,
  equipmentProjection,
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
  const { markerFloor, zone } = equipmentProjection(kind, point.z, view.floor);
  const showZone = !hidden && !!zone;
  const barrel = kind === "rainBarrel";
  const size = barrel ? Math.max(26, view.zoom) : Math.max(50, view.zoom);
  const hitSize = Math.max(30, size * 0.6);
  const label =
    equipmentLabels[kind] +
    " · " +
    point.x +
    ", " +
    point.y +
    " · Floor " +
    point.z +
    (barrel ? " · Plumbing on floor " + (point.z - 1) : "");
  return (
    <>
      {showZone && (
        <svg
          aria-hidden="true"
          className={styles.coverage}
          data-kind={kind}
          data-floor={view.floor}
          data-zone={zone}
          data-preview={!select}
          ref={layer.at(center, view.floor)}
          width={view.zoom}
          height={view.zoom}
          viewBox="-0.5 -0.5 1 1"
        >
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
        data-zone={zone}
        ref={layer.at(center, markerFloor)}
        style={{ width: hitSize, height: hitSize }}
        title={label}
        aria-label={label}
        disabled={!select}
        onClick={select}
        data-range={showZone}
      >
        {barrel || point.z === view.floor ? (
          <img
            src={barrel ? "/catalog/rain-barrel-world.png" : "/catalog/generator-world.png"}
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
