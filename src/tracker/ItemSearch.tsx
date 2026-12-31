import { useMemo, useRef, useState } from "react";
import { Combobox, Loader, TextInput, useCombobox } from "@mantine/core";
import { IconPackage, IconPlus, IconSearch } from "@tabler/icons-react";
import { itemDetail, items, itemsById, type CatalogItem } from "../catalog";
import { MAX_QUANTITY, type TrackerItem } from "./model";
import styles from "./TrackerPage.module.css";

const suggestions = [
  "Base.Crowbar",
  "Base.Sledgehammer",
  "Base.Nails",
  "Base.Axe",
  "Base.Generator",
]
  .map((id) => itemsById.get(id))
  .filter((item) => item !== undefined);

function search(query: string) {
  const term = query.trim().toLowerCase();
  if (!term) return suggestions;

  const words = term.split(/\s+/);
  const matches = [];
  for (const item of items) {
    const label = item.label.toLowerCase();
    // Search the base item name without matching fragments of recording IDs.
    const id = item.id.toLowerCase();
    const skills = item.skills?.join(" ").toLowerCase() ?? "";
    const haystack = `${label} ${item.category.toLowerCase()} ${id.split(":", 1)[0]} ${skills}`;
    if (!words.every((word) => haystack.includes(word))) continue;
    const rank =
      label === term || id === term
        ? 0
        : label.startsWith(term)
          ? 1
          : label.includes(term) || skills.includes(term)
            ? 2
            : 3;
    matches.push({ item, rank });
  }
  const limit = /\bvhs\b/.test(term)
    ? matches.length
    : Math.max(50, matches.filter(({ rank }) => rank === 0).length);
  return matches
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map(({ item }) => item);
}

export function ItemIcon({ item }: { item?: CatalogItem }) {
  return (
    <span className={styles.icon} aria-hidden="true">
      {item?.icon ? (
        <img src={item.icon} width={32} height={32} alt="" />
      ) : (
        <IconPackage size={22} />
      )}
    </span>
  );
}

type SearchProps = {
  list: TrackerItem[];
  onAdd: (id: string) => Promise<void>;
};

export function ItemSearch({ list, onAdd }: SearchProps) {
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);
  const options = useRef<HTMLDivElement>(null);
  const matches = useMemo(() => search(query), [query]);
  const entries = useMemo(() => new Map(list.map((item) => [item.id, item])), [list]);
  const combo = useCombobox({ onDropdownClose: () => combo.resetSelectedOption() });

  function atLimit(id: string) {
    const entry = entries.get(id);
    return entry?.quantity === MAX_QUANTITY && !entry.found;
  }

  async function add(id: string) {
    if (pending) return;
    setPending(true);
    combo.closeDropdown();
    try {
      await onAdd(id);
      setQuery("");
    } catch {
      // The shared tracker reports the error. Keep the search for a retry.
    } finally {
      setPending(false);
    }
  }

  return (
    <Combobox
      store={combo}
      onOptionSubmit={(id) => void add(id)}
      shadow="lg"
      classNames={{ dropdown: styles.dropdown, option: styles.option }}
    >
      <Combobox.Target>
        <TextInput
          size="md"
          aria-label="Search items to add"
          placeholder="Search items to add…"
          classNames={{ input: styles.search }}
          leftSection={<IconSearch size={21} color="var(--accent)" aria-hidden="true" />}
          leftSectionWidth={50}
          rightSection={pending ? <Loader size="xs" /> : undefined}
          readOnly={pending}
          value={query}
          onFocus={() => combo.openDropdown()}
          onClick={() => !pending && combo.openDropdown()}
          onBlur={() => combo.closeDropdown()}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            options.current?.scrollTo(0, 0);
            combo.openDropdown();
            combo.resetSelectedOption();
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.nativeEvent.isComposing &&
              combo.dropdownOpened &&
              combo.getSelectedOptionIndex() === -1 &&
              query.trim() &&
              matches.length &&
              !atLimit(matches[0].id)
            ) {
              event.preventDefault();
              void add(matches[0].id);
            }
          }}
        />
      </Combobox.Target>
      <Combobox.Dropdown>
        {!query.trim() && (
          <Combobox.Header className={styles.caption}>Suggested items</Combobox.Header>
        )}
        <Combobox.Options className={styles.options} ref={options} aria-label="Items">
          {matches.length === 0 && (
            <Combobox.Empty>No matches. Try another name or category.</Combobox.Empty>
          )}
          {matches.map((item) => {
            const detail = itemDetail(item);
            const entry = entries.get(item.id);
            const full = atLimit(item.id);
            return (
              <Combobox.Option key={item.id} value={item.id} disabled={full}>
                <ItemIcon item={item} />
                <div className={styles.details}>
                  {item.label}
                  <small>
                    {item.category}
                    {detail && ` · ${detail}`}
                  </small>
                </div>
                {entry && (
                  <span className={styles.meta}>
                    {full ? "Max" : entry.found ? "Found" : `×${entry.quantity}`}
                  </span>
                )}
                {!full && <IconPlus size={18} color="var(--accent)" aria-hidden="true" />}
              </Combobox.Option>
            );
          })}
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}
