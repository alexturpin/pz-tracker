import { useMemo, useRef, useState } from "react";
import { CloseButton, Combobox, TextInput, useCombobox } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { results, type Atlas, type Selection } from "./places";
import type { Point } from "./geometry";
import { coordinateResults, formatPoint } from "./coordinates";
import { equipmentKind, type Pin } from "../tracker/model";
import type { Player } from "./positions";
import styles from "./WorldMap.module.css";

type Props = {
  index: Atlas;
  center: Point;
  pins: Pin[];
  players: Player[];
  selected?: Selection;
  choose: (selection?: Selection) => void;
  jump: (point: Point & { z?: number; block?: boolean }, pinId?: number) => void;
};

function distanceLabel(distance: number) {
  return distance < 1000 ? Math.round(distance) + " m" : (distance / 1000).toFixed(1) + " km";
}

export function MapSearch({ index, center, pins, players, selected, choose, jump }: Props) {
  const [draft, setDraft] = useState<string>();
  const options = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const combo = useCombobox({ onDropdownClose: () => combo.resetSelectedOption() });
  const query = draft ?? selected?.label ?? "";
  const term = query.trim().toLowerCase();
  const matches = useMemo(
    () => (combo.dropdownOpened ? results(index, term, center) : undefined),
    [combo.dropdownOpened, index, term, center],
  );
  const rows: { id: string; label: string; meta: string; showAll?: boolean; run: () => void }[] =
    [];
  for (const point of coordinateResults(term)) {
    rows.push({
      id: point.block ? "block" : "coords",
      label: formatPoint(point, !point.block),
      meta: point.block ? "100 × 100 area" : "Exact coordinates",
      run: () => jump(point),
    });
  }
  for (const player of players)
    if (player.name.toLowerCase().includes(term)) {
      rows.push({
        id: "player-" + player.name,
        label: player.name,
        meta: "Player",
        run: () => jump(player),
      });
    }
  for (const pin of pins)
    if (pin.label.toLowerCase().includes(term)) {
      rows.push({
        id: "pin-" + pin.id,
        label: pin.label,
        meta: equipmentKind(pin) ? formatPoint(pin, true) + " · Floor " + pin.z : "Saved pin",
        run: () => jump({ x: pin.x + 0.5, y: pin.y + 0.5, z: pin.z }, pin.id),
      });
    }
  for (const group of matches?.groups ?? []) {
    rows.push({
      id: group.id,
      label: group.label,
      meta: "Show all · " + group.items.length,
      showAll: true,
      run: () => choose(group),
    });
  }
  for (const { selection, distance } of matches?.rows ?? []) {
    const item = selection.items[0];
    const meta = [
      item.kind === "Street" ? "Street" : "",
      item.kind === "Town" ? "Town" : item.town,
      distanceLabel(distance),
    ]
      .filter(Boolean)
      .join(" · ");
    rows.push({ id: item.id, label: item.label, meta, run: () => choose(selection) });
  }
  function clear() {
    setDraft(undefined);
    if (selected) choose();
    combo.closeDropdown();
    input.current?.blur();
  }
  function submit(id: string) {
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    row.run();
    setDraft(undefined);
    combo.closeDropdown();
    input.current?.blur();
  }
  return (
    <Combobox
      store={combo}
      onOptionSubmit={submit}
      shadow="lg"
      classNames={{ dropdown: styles.dropdown, option: styles.option }}
    >
      <Combobox.Target>
        <TextInput
          ref={input}
          className={styles.search}
          radius="xl"
          size="md"
          aria-label="Go to location"
          autoComplete="off"
          placeholder="Place, street, A & B, pin or X, Y"
          leftSection={<IconSearch size={19} />}
          value={query}
          rightSection={
            query || selected ? (
              <CloseButton
                aria-label="Clear map search"
                onMouseDown={(e) => e.preventDefault()}
                onClick={clear}
              />
            ) : undefined
          }
          onFocus={(e) => {
            e.currentTarget.select();
            combo.openDropdown();
          }}
          onClick={() => combo.openDropdown()}
          onBlur={() => {
            combo.closeDropdown();
            setDraft(undefined);
          }}
          onChange={(e) => {
            const value = e.currentTarget.value;
            if (!value && selected) choose();
            setDraft(value);
            options.current?.scrollTo(0, 0);
            combo.openDropdown();
            combo.resetSelectedOption();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && combo.dropdownOpened) {
              e.stopPropagation();
              setDraft(undefined);
              combo.closeDropdown();
            }
            if (
              e.key === "Enter" &&
              !e.nativeEvent.isComposing &&
              combo.dropdownOpened &&
              combo.getSelectedOptionIndex() === -1 &&
              term &&
              rows.length
            ) {
              e.preventDefault();
              submit(rows[0].id);
            }
          }}
        />
      </Combobox.Target>
      <Combobox.Dropdown>
        <Combobox.Options ref={options} className={styles.options}>
          {rows.map((r) => (
            <Combobox.Option key={r.id} value={r.id} data-all={r.showAll}>
              <span>{r.label}</span>
              <small>{r.meta}</small>
            </Combobox.Option>
          ))}
          {!rows.length && <Combobox.Empty>No matches</Combobox.Empty>}
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}
