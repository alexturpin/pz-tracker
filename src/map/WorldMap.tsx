import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActionIcon, Button, Loader, Text, UnstyledButton } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useLocalStorage } from "@mantine/hooks";
import { getRouteApi } from "@tanstack/react-router";
import {
  IconMaximize,
  IconBolt,
  IconDroplet,
  IconGrid3x3,
  IconFocus2,
  IconMinimize,
  IconPlus,
  IconMinus,
  IconMapPin,
  IconMapPinPlus,
  IconMapPinFilled,
  IconChevronUp,
  IconChevronDown,
  IconWall,
  IconWallOff,
  IconX,
  IconZoomScan,
} from "@tabler/icons-react";
import {
  MAX_PINS,
  equipmentKind,
  type Equipment,
  type Pin,
  type TrackerAction,
} from "../tracker/model";
import {
  camera,
  centerOn,
  frameCamera,
  neighborhoodZoom,
  project,
  unproject,
  zoomBy,
  overview,
  type Camera,
  type Point,
} from "./geometry";
import { townLabels } from "./labels";
import { gestures } from "./gestures";
import { markerLayer } from "./markers";
import { createRenderer, type Town } from "./renderer";
import type { Player } from "./positions";
import { PinEditor } from "./PinEditor";
import { MapSearch } from "./MapSearch";
import { FollowButton, PlayerList } from "./PlayerControls";
import { blockZoom, formatPoint } from "./coordinates";
import { EquipmentMarker, EquipmentPreview } from "./EquipmentMarker";
import { equipmentLabels, tileAt, floorRange, radius, type Location } from "./placement";
import {
  atlas,
  focusSelection,
  townId,
  type Directory,
  type Destination,
  type Selection,
} from "./places";
import styles from "./WorldMap.module.css";

const route = getRouteApi("/t/$id");
type Props = { pins: Pin[]; players: Player[]; send: (action: TrackerAction) => Promise<void> };
function mapSearch(c: Camera) {
  return {
    map: c.map,
    place: c.place,
    world: c.world,
    walls: c.walls,
    grid: c.grid,
    coords: c.coords,
    x: c.world ? undefined : +c.x.toFixed(5),
    y: c.world ? undefined : +c.y.toFixed(5),
    zoom: c.world ? undefined : +c.zoom.toFixed(6),
    floor: c.floor || undefined,
  };
}
const ResultMarker = memo(function ResultMarker({
  point: p,
  layer,
  compact,
  select,
}: {
  point: Destination;
  layer: ReturnType<typeof markerLayer>;
  compact: boolean;
  select: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className={styles.marker}
      data-result="true"
      data-compact={compact}
      ref={layer.at(p)}
      aria-label={p.label + " · " + p.town + " · " + Math.floor(p.x) + ", " + Math.floor(p.y)}
      onClick={() => select(p.id)}
    >
      {p.kind !== "Street" && <span>{p.label}</span>}
      <IconMapPinFilled size={compact ? 17 : 28} />
    </button>
  );
});
export default function WorldMap({ pins, players, send }: Props) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { id } = route.useParams();
  const playerKey = "pz-tracker:player:" + id;
  const [preferred, setPreferred] = useState<string>();
  const [following, setFollowing] = useState<string>();
  const [view, setView] = useState(() => camera({ ...search, map: "iso" }));
  const [layer] = useState(() => markerLayer(view));
  const current = useRef(view);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const renderer = useRef<ReturnType<typeof createRenderer> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [towns, setTowns] = useState<Town[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(true);
  const [low, setLow] = useState(0);
  const [high, setHigh] = useState(0);
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [placing, setPlacing] = useState<false | "pin" | Equipment>(false);
  const [locked, setLocked] = useState<Location>();
  const [saving, setSaving] = useState(false);
  const [hidden, setHidden] = useLocalStorage<number[]>({
    key: "pz-tracker:hidden-ranges:" + id,
    defaultValue: [],
  });
  const [outside, setOutside] = useState(false);
  const [draft, setDraft] = useState<Point & { z: number }>();
  const [data, setData] = useState<Directory>();
  const index = useMemo(() => atlas(data, towns), [data, towns]);
  const selection = view.place ? index.get(view.place) : undefined;
  const [selected, setSelected] = useState<number>();
  const buildings = view.zoom >= neighborhoodZoom;
  const pin = pins.find((p) => p.id === selected);
  const pinLimit = pins.length >= MAX_PINS;
  const pinAction =
    placing === "pin" ? "Cancel pin placement" : pinLimit ? "Pin limit reached" : "Add pin";
  const planning = placing && placing !== "pin" ? placing : undefined;
  const barrel = planning === "rainBarrel";
  const generatorAction =
    planning === "generator" ? "Cancel generator placement" : "Preview generator range";
  const barrelAction = barrel ? "Cancel rain barrel placement" : "Preview rain barrel plumbing";
  const activeBarrel = barrel ? locked : pin?.rainBarrel ? pin : undefined;
  const lockedBarrelFloor = barrel ? locked?.z : undefined;
  const maxFloor = Math.min(29, Math.max(barrel ? high + 1 : high, activeBarrel?.z ?? high));
  const minFloor = activeBarrel
    ? Math.min(low, activeBarrel.z - 1)
    : barrel
      ? Math.max(-16, low)
      : low;
  function barrelFloorButton(z: number) {
    const onBarrel = view.floor === z;
    const floor = onBarrel ? z - 1 : z;
    const target = onBarrel ? "Plumbing" : "Barrel";
    return (
      <Button
        size="compact-sm"
        variant="default"
        title={target + " on floor " + floor}
        onClick={() => move({ ...view, floor })}
      >
        {target} · {floor}
      </Button>
    );
  }
  function startPlacement(mode: "pin" | Equipment) {
    setFollowing(undefined);
    setOutside(false);
    setSelected(undefined);
    setLocked(undefined);
    setPlacing(placing === mode ? false : mode);
    if (placing !== mode) canvas.current?.focus({ preventScroll: true });
  }
  async function saveEquipment() {
    if (!planning || !locked || saving) return;
    setSaving(true);
    try {
      await send({ type: "pin", label: equipmentLabels[planning], [planning]: true, ...locked });
      setPlacing(false);
    } catch {
      // The shared mutation handler reports errors. Keep the preview for retry.
    } finally {
      setSaving(false);
    }
  }

  const display = useCallback((next: Camera) => {
    const el = canvas.current;
    const framed = el ? frameCamera(next, el.clientWidth, el.clientHeight) : next;
    current.current = framed;
    renderer.current?.render(framed);
    return framed;
  }, []);
  const sync = useCallback(
    (next: Camera, replace = true) => {
      const framed = display(next);
      window.clearTimeout(timer.current);
      const commit = () =>
        void navigate({ search: mapSearch(framed), replace, state: (s) => s, resetScroll: false });
      if (replace) timer.current = window.setTimeout(commit, 200);
      else commit();
    },
    [navigate, display],
  );
  const move = useCallback(
    (next: Camera, replace = true) => {
      setFollowing(undefined);
      sync(next, replace);
    },
    [sync],
  );
  useEffect(() => {
    const stop = () => setFollowing(undefined);
    stop();
    try {
      setPreferred(localStorage.getItem(playerKey) ?? undefined);
    } catch {
      setPreferred(undefined);
    }
    window.addEventListener("popstate", stop);
    return () => window.removeEventListener("popstate", stop);
  }, [playerKey]);
  function follow(name?: string) {
    setFollowing(name);
    if (!name) return;
    setSelected(undefined);
    setPlacing(false);
    setPreferred(name);
    try {
      localStorage.setItem(playerKey, name);
    } catch {
      // The in-memory choice still works when browser storage is disabled.
    }
  }
  useEffect(() => {
    display(camera({ ...search, map: "iso" }));
    return () => window.clearTimeout(timer.current);
  }, [search, display]);
  useEffect(() => {
    const el = canvas.current!;
    const resize = new ResizeObserver(() => {
      setSize({ width: el.clientWidth, height: el.clientHeight });
      display(current.current);
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, [display]);
  useEffect(() => {
    const el = canvas.current!;
    const r = createRenderer(
      el,
      (frame) => {
        layer.paint(frame);
        setView(frame);
      },
      setTowns,
      setData,
      (pending, min, max) => {
        setBusy(pending);
        setLow(min);
        setHigh(max);
      },
      () => setError(true),
    );
    renderer.current = r;
    r.render(current.current);
    return () => r.dispose();
  }, [retry, layer]);
  useEffect(() => renderer.current?.highlight(selection, pins), [selection, pins, retry]);
  useEffect(() => {
    if (planning && !buildings) setPlacing(false);
  }, [planning, buildings]);
  useEffect(() => {
    if (!following) return;
    const player = players.find((p) => p.name === following);
    if (!player) {
      setFollowing(undefined);
      return;
    }
    const c = current.current;
    const next = centerOn(c, player, Math.max(c.zoom, 18));
    if (
      c.world ||
      c.place ||
      c.floor !== next.floor ||
      c.zoom !== next.zoom ||
      Math.abs(c.x - next.x) > 0.00001 ||
      Math.abs(c.y - next.y) > 0.00001
    )
      sync(next);
  }, [following, players, sync]);
  const place = useCallback(
    (offset: Point) => {
      const c = current.current;
      const point = tileAt(c, offset, lockedBarrelFloor);
      if (!point || (planning === "rainBarrel" && point.z <= -17)) {
        setOutside(true);
        return;
      }
      if (planning) {
        setOutside(false);
        setLocked(point);
        return;
      }
      window.clearTimeout(timer.current);
      void navigate({ search: mapSearch(c), replace: true, state: (s) => s, resetScroll: false });
      setPlacing(false);
      setDraft(point);
    },
    [navigate, planning, lockedBarrelFloor],
  );
  useEffect(() => {
    const el = canvas.current!;
    // Let the wheel zoom through labels, pins and players as well as bare terrain.
    return gestures(
      el,
      () => current.current,
      move,
      placing ? place : undefined,
      el.parentElement!,
    );
  }, [move, placing, place]);
  useEffect(() => {
    if ((!expanded && !placing) || draft) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (placing) setPlacing(false);
      else setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, placing, draft]);
  useEffect(() => {
    if (!expanded) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [expanded]);

  function jump(p: Point & { z?: number; block?: boolean }, pinId?: number) {
    setSelected(pinId);
    setPlacing(false);
    const next = centerOn(current.current, p, p.block ? blockZoom(size.width, size.height) : 48);
    if (p.block !== undefined) next.coords = p.block ? undefined : "exact";
    move(next, false);
  }
  const choose = useCallback(
    (result?: Selection) => {
      const camera = current.current;
      setSelected(undefined);
      setPlacing(false);
      move(
        result
          ? focusSelection(camera, result, size.width, size.height)
          : { ...camera, place: undefined },
        false,
      );
    },
    [move, size],
  );
  const selectMarker = useCallback(
    (id: string) => {
      choose(index.get(id));
    },
    [index, choose],
  );
  const compact = view.zoom < 2;
  const center = buildings && view.floor ? unproject(view, 0, 0, view.floor) : view;
  const coordsAction = view.coords ? "Show area coordinates" : "Show exact coordinates";
  const controlsHeight = 126 + 40 + (buildings ? 200 + 88 : 38) + (players.length ? 82 : 38);
  const edgeSpace = size.width < 660 ? 78 : 32;
  const markers =
    selection?.items.filter((p) => {
      const offset = project(view, p.x, p.y);
      return (
        Math.abs(offset.x) <= size.width / 2 + 20 && Math.abs(offset.y) <= size.height / 2 + 42
      );
    }) ?? [];
  const labels = townLabels(
    towns,
    view,
    size.width,
    size.height,
    [...pins, ...players, ...markers],
    players.length,
  );
  function remove(p: Pin) {
    modals.openConfirmModal({
      title: p.rainBarrel ? "Remove rain barrel?" : "Remove pin?",
      children: <Text size="sm">Remove “{p.label}” for everyone?</Text>,
      labels: { confirm: "Remove", cancel: "Cancel" },
      confirmProps: { color: "red" },
      onConfirm: () => void send({ type: "unpin", id: p.id }).catch(() => undefined),
    });
  }
  return (
    <section
      className={styles.map}
      data-expanded={expanded}
      data-compact={size.height > 0 && size.height < controlsHeight + edgeSpace}
      data-short={size.height < (players.length ? 316 : 272) + edgeSpace}
      aria-label="Knox Country map"
    >
      <div className={styles.toolbar}>
        <MapSearch
          index={index}
          center={center}
          pins={pins}
          players={players}
          selected={selection}
          choose={choose}
          jump={jump}
        />
        <ActionIcon
          variant="default"
          size={42}
          radius="xl"
          aria-label={expanded ? "Exit full screen" : "Full screen"}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <IconMinimize size={19} /> : <IconMaximize size={19} />}
        </ActionIcon>
      </div>
      {players.length > 0 && !placing && !pin && (
        <PlayerList players={players} following={following} follow={follow} jump={jump} />
      )}
      <div className={styles.viewport} data-placing={!!placing}>
        <canvas
          ref={canvas}
          tabIndex={0}
          aria-label={
            planning
              ? "Place " +
                equipmentLabels[planning] +
                ". Pan with arrow keys, press Enter to choose the center or Escape to cancel."
              : placing
                ? "Choose pin location. Pan with arrow keys, press Enter to pin the center or Escape to cancel."
                : "Map. Use arrow keys to pan and plus or minus to zoom."
          }
          onPointerDown={() => setSelected(undefined)}
        />
        {busy && !error && <Loader size="sm" aria-label="Loading map" className={styles.loading} />}
        <div inert={!!placing}>
          {buildings &&
            pins.map((p) => {
              const kind = equipmentKind(p);
              return (
                kind && (
                  <EquipmentMarker
                    kind={kind}
                    key={p.id}
                    view={view}
                    layer={layer}
                    point={p}
                    hidden={hidden.includes(p.id)}
                    select={() => setSelected(selected === p.id ? undefined : p.id)}
                  />
                )
              );
            })}
          {buildings && planning && (
            <EquipmentPreview
              kind={planning}
              view={view}
              layer={layer}
              canvas={canvas}
              locked={locked}
            />
          )}
          {labels.map(({ town: t, offset, font, leader }) => (
            <button
              type="button"
              key={t.name}
              aria-label={t.name}
              title={t.name}
              className={styles.town}
              ref={layer.at(t)}
              onClick={() => selectMarker(townId(t.name))}
            >
              {leader && <i aria-hidden="true" style={leader} />}
              {offset && (
                <span style={{ left: offset[0], top: offset[1], fontSize: font }}>{t.name}</span>
              )}
            </button>
          ))}
          {markers.map((p) => (
            <ResultMarker
              key={p.id}
              point={p}
              layer={layer}
              compact={markers.length > 1 && compact}
              select={selectMarker}
            />
          ))}
          {pins
            .filter((p) => !equipmentKind(p) || !buildings)
            .map((p) => (
              <button
                type="button"
                key={p.id}
                className={styles.marker}
                data-compact={compact}
                aria-label={p.label}
                ref={layer.at({ x: p.x + 0.5, y: p.y + 0.5 }, p.z)}
                onClick={() => setSelected(selected === p.id ? undefined : p.id)}
              >
                <span>{p.label}</span>
                {p.rainBarrel ? (
                  <IconDroplet size={compact ? 16 : 24} />
                ) : p.generator ? (
                  <IconBolt size={compact ? 16 : 24} />
                ) : (
                  <IconMapPin size={compact ? 16 : 26} stroke={2} />
                )}
              </button>
            ))}
          {players.map((p) => (
            <div
              key={p.name}
              className={styles.player}
              data-active={following === p.name}
              ref={layer.at(p, Math.floor(p.z))}
            >
              <span>{p.name}</span>
            </div>
          ))}
        </div>
        {pin && (
          <div className={styles.detail}>
            <strong>{pin.label}</strong>
            <span>
              {pin.x}, {pin.y} · Floor {pin.z}
            </span>
            {buildings && pin.rainBarrel && barrelFloorButton(pin.z)}
            {equipmentKind(pin) && (
              <Button
                size="compact-sm"
                variant="default"
                onClick={() =>
                  setHidden((prev) =>
                    prev.includes(pin.id) ? prev.filter((n) => n !== pin.id) : [...prev, pin.id],
                  )
                }
              >
                {hidden.includes(pin.id) ? "Show " : "Hide "}
                {pin.rainBarrel ? "plumbing zone" : "range"}
              </Button>
            )}
            <Button size="compact-sm" variant="subtle" color="red" onClick={() => remove(pin)}>
              {pin.rainBarrel ? "Remove barrel" : "Remove pin"}
            </Button>
            <Button size="compact-sm" variant="default" onClick={() => setSelected(undefined)}>
              Close
            </Button>
          </div>
        )}
        <div className={styles.controls}>
          <div className={styles.zoom}>
            <ActionIcon
              size={38}
              variant="default"
              aria-label="Show whole map"
              title="Show whole map"
              disabled={!!view.world}
              onClick={() => move({ ...view, world: true }, false)}
            >
              <IconZoomScan size={20} />
            </ActionIcon>
            <ActionIcon
              size={38}
              variant="default"
              aria-label="Zoom in"
              disabled={view.zoom >= 160}
              onClick={() => move(zoomBy(current.current, 1.5))}
            >
              <IconPlus size={20} />
            </ActionIcon>
            <ActionIcon
              size={38}
              variant="default"
              aria-label="Zoom out"
              disabled={
                !!view.world ||
                view.zoom <= overview(view.map, size.width, size.height).zoom + 0.0000005
              }
              onClick={() => move(zoomBy(current.current, 1 / 1.5))}
            >
              <IconMinus size={20} />
            </ActionIcon>
          </div>
          <div className={styles.floor}>
            <ActionIcon
              size={38}
              variant={view.grid ? "filled" : "default"}
              title="Tile borders"
              aria-label="Tile borders"
              aria-pressed={!!view.grid}
              onClick={() =>
                sync({ ...current.current, grid: view.grid ? undefined : true }, false)
              }
            >
              <IconGrid3x3 size={20} />
            </ActionIcon>
            {buildings && (
              <>
                <ActionIcon
                  variant={view.walls ? "filled" : "default"}
                  size={38}
                  title="Transparent walls"
                  aria-label="Transparent walls"
                  aria-pressed={!!view.walls}
                  onClick={() =>
                    sync({ ...current.current, walls: view.walls ? undefined : "faded" }, false)
                  }
                >
                  {view.walls ? <IconWallOff size={20} /> : <IconWall size={20} />}
                </ActionIcon>
                <ActionIcon
                  size={38}
                  variant="default"
                  aria-label="Floor up"
                  disabled={view.floor >= maxFloor}
                  onClick={() => move({ ...view, floor: view.floor + 1 })}
                >
                  <IconChevronUp size={20} />
                </ActionIcon>
                <span title="Floor">{view.floor}</span>
                <ActionIcon
                  size={38}
                  variant="default"
                  aria-label="Floor down"
                  disabled={view.floor <= minFloor}
                  onClick={() => move({ ...view, floor: view.floor - 1 })}
                >
                  <IconChevronDown size={20} />
                </ActionIcon>
              </>
            )}
          </div>
          <div className={styles.actions}>
            {players.length > 0 && (
              <FollowButton
                players={players}
                following={following}
                follow={follow}
                preferred={preferred}
              />
            )}
            <ActionIcon
              size={38}
              variant={placing === "pin" ? "filled" : "default"}
              aria-label={pinAction}
              title={pinAction}
              disabled={saving || (placing !== "pin" && pinLimit)}
              onClick={() => startPlacement("pin")}
            >
              {placing === "pin" ? <IconX size={20} /> : <IconMapPinPlus size={20} />}
            </ActionIcon>
            {buildings && (
              <ActionIcon
                size={38}
                variant={planning === "generator" ? "filled" : "default"}
                aria-label={generatorAction}
                aria-pressed={planning === "generator"}
                title={generatorAction}
                disabled={saving}
                onClick={() => startPlacement("generator")}
              >
                {planning === "generator" ? <IconX size={20} /> : <IconBolt size={20} />}
              </ActionIcon>
            )}
            {buildings && (
              <ActionIcon
                size={38}
                variant={barrel ? "filled" : "default"}
                aria-label={barrelAction}
                aria-pressed={barrel}
                title={barrelAction}
                disabled={saving || (!barrel && view.floor <= -17)}
                onClick={() => startPlacement("rainBarrel")}
              >
                {barrel ? <IconX size={20} /> : <IconDroplet size={20} />}
              </ActionIcon>
            )}
          </div>
        </div>
        {planning ? (
          <div className={styles.coords}>
            {locked ? (
              <>
                {barrel ? barrelFloorButton(locked.z) : <span>Floor {locked.z}</span>}
                <Button
                  size="compact-sm"
                  loading={saving}
                  disabled={pinLimit}
                  onClick={() => void saveEquipment()}
                >
                  {pinLimit ? "Pin limit reached" : barrel ? "Save barrel" : "Save generator"}
                </Button>
              </>
            ) : outside ? (
              "Outside map"
            ) : barrel ? (
              "3×3 plumbing · 1 floor below"
            ) : (
              `Pick a tile · ${radius} tiles · ±${floorRange} floors`
            )}
          </div>
        ) : placing ? (
          <output className={styles.coords}>{outside ? "Outside map" : "Select a location"}</output>
        ) : (
          <UnstyledButton
            className={styles.coords}
            title={coordsAction + " · " + formatPoint(center, !view.coords)}
            aria-label={formatPoint(center, !!view.coords) + " · " + coordsAction}
            onClick={() =>
              sync({ ...current.current, coords: view.coords ? undefined : "exact" }, false)
            }
          >
            {view.coords ? <IconFocus2 size={16} /> : <IconGrid3x3 size={16} />}
            {formatPoint(center, !!view.coords)}
          </UnstyledButton>
        )}
        {error && (
          <div className={styles.error}>
            Couldn’t load map data.{" "}
            <Button
              size="compact-sm"
              onClick={() => {
                setError(false);
                setRetry((n) => n + 1);
              }}
            >
              Retry
            </Button>
          </div>
        )}
      </div>
      {draft && (
        <PinEditor
          close={() => setDraft(undefined)}
          save={(label) => send({ type: "pin", label, ...draft })}
        />
      )}
    </section>
  );
}
