import { ActionIcon, Button, Checkbox, Group, Menu, SegmentedControl, Text } from "@mantine/core";
import { getRouteApi } from "@tanstack/react-router";
import { modals } from "@mantine/modals";
import { IconDots } from "@tabler/icons-react";
import type { CatalogItem } from "../catalog";
import { collections, type CollectionKey } from "./collections";
import type { TrackerAction, TrackerItem } from "./model";
import { trackerDestination, type TrackerSearch } from "./trackerSearch";
import styles from "./Collection.module.css";

const route = getRouteApi("/t/$id");

type CollectionProps = {
  list: TrackerItem[];
  selected: CollectionKey;
  view: TrackerSearch["view"];
  mapReturn?: TrackerSearch;
  update: (action: TrackerAction) => void;
};

const volumes = ["I", "II", "III", "IV", "V"];
const keys = Object.keys(collections) as CollectionKey[];

export function Collection({ list, selected, view, update, mapReturn }: CollectionProps) {
  const navigate = route.useNavigate();
  const missing = new Set(list.filter((item) => !item.found).map((item) => item.id));
  const current = collections[selected];
  const count = (items: CatalogItem[]) => items.filter((item) => !missing.has(item.id)).length;
  const owned = count(current.items);

  function changes(items: CatalogItem[], checked: boolean) {
    return items.filter((item) => missing.has(item.id) === checked).map((item) => item.id);
  }

  function setOwned(ids: string[], owned: boolean) {
    if (ids.length) update({ type: "ownership", ids, owned });
  }

  function confirmAll(checked: boolean) {
    const ids = changes(current.items, checked);
    const amount = ids.length + (ids.length === 1 ? " item" : " items");
    modals.openConfirmModal({
      title: current.label,
      children: (
        <Text size="sm">
          {checked
            ? "Move " + amount + " from Wanted to Found for everyone?"
            : "Add " + amount + " to Wanted for everyone?"}
        </Text>
      ),
      labels: { confirm: checked ? "Check all" : "Uncheck all", cancel: "Cancel" },
      onConfirm: () => setOwned(ids, checked),
    });
  }

  function actions(name: string, items: CatalogItem[]) {
    const have = count(items);
    return (
      <Menu position="bottom-end">
        <Menu.Target>
          <ActionIcon variant="subtle" size={32} color="gray" aria-label={name + " actions"}>
            <IconDots size={18} aria-hidden="true" />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item
            disabled={have === items.length}
            onClick={() => setOwned(changes(items, true), true)}
          >
            Check all
          </Menu.Item>
          <Menu.Item disabled={!have} onClick={() => setOwned(changes(items, false), false)}>
            Uncheck all
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
    );
  }

  function checkbox(item: CatalogItem, group?: string) {
    const book = selected === "books";
    const skills = item.skills?.filter((skill) => skill !== group).join(", ");
    return (
      <Checkbox
        key={item.id}
        className={book ? styles.volume : styles.entry}
        color="var(--accent)"
        iconColor="#181914"
        aria-label={item.label}
        checked={!missing.has(item.id)}
        onChange={(event) => setOwned([item.id], event.currentTarget.checked)}
        label={
          book ? undefined : (
            <>
              <img alt="" src={item.icon} width={28} height={28} />
              <span>
                {item.label.replace(/^Magazine: /, "")}
                {skills && (
                  <small>
                    {group ? "Also trains " : ""}
                    {skills}
                  </small>
                )}
              </span>
            </>
          )
        }
      />
    );
  }

  const split = Math.ceil(current.groups.length / 2);
  return (
    <>
      <nav className={styles.options} aria-label="Collections">
        {keys.map((key) => {
          const { label, items } = collections[key];
          return (
            <route.Link
              key={key}
              className={styles.option}
              {...trackerDestination(key, view, undefined, mapReturn)}
            >
              {label}{" "}
              <span>
                {count(items)}/{items.length}
              </span>
            </route.Link>
          );
        })}
      </nav>
      <Group justify="space-between" gap={6} my="md">
        <Text size="sm" c="var(--muted)">
          Checked items are owned. Uncheck an item to add it to Wanted.
        </Text>
        <Group gap="sm" className={selected === "books" ? undefined : styles.controls}>
          {selected !== "books" && (
            <SegmentedControl
              aria-label="Collection view"
              data={[
                { value: "categories", label: "Categories" },
                { value: "alphabetical", label: "Alphabetical" },
              ]}
              value={view ?? "categories"}
              onChange={(next) =>
                void navigate({
                  state: { mapReturn },
                  search: {
                    collection: selected,
                    view: next === "alphabetical" ? next : undefined,
                  },
                  resetScroll: false,
                })
              }
              size="xs"
              color="amber"
              transitionDuration={0}
            />
          )}
          <Group gap={6} wrap="nowrap">
            <Button
              variant="default"
              size="compact-sm"
              disabled={owned === current.items.length}
              onClick={() => confirmAll(true)}
            >
              Check all
            </Button>
            <Button
              variant="default"
              size="compact-sm"
              disabled={!owned}
              onClick={() => confirmAll(false)}
            >
              Uncheck all
            </Button>
          </Group>
        </Group>
      </Group>
      {selected === "books" ? (
        <div className={styles.books}>
          {[current.groups.slice(0, split), current.groups.slice(split)]
            .filter((groups) => groups.length)
            .map((groups) => (
              <div className={styles.panel} key={groups[0][0]}>
                <table aria-label="Skill books">
                  <thead>
                    <tr>
                      <th scope="col">Skill</th>
                      {volumes.map((volume) => (
                        <th key={volume} scope="col">
                          {volume}
                        </th>
                      ))}
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map(([skill, books]) => (
                      <tr key={skill}>
                        <th scope="row">
                          <div>
                            <img src={books[0].icon} alt="" width={28} height={28} />
                            {skill}
                          </div>
                        </th>
                        {volumes.map((volume) => {
                          const item = books.find((book) => book.label === skill + " " + volume);
                          return <td key={volume}>{item && checkbox(item, skill)}</td>;
                        })}
                        <td>{actions(skill, books)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
        </div>
      ) : view === "alphabetical" ? (
        <div className={styles.alphabetical}>
          <div className={styles.panel}>{current.items.map((item) => checkbox(item))}</div>
        </div>
      ) : (
        <div className={styles.groups}>
          {current.groups.map(([name, items]) => (
            <section key={name} className={styles.panel}>
              <div className={styles.header}>
                <h2>{name}</h2>
                <span>
                  {count(items)}/{items.length}
                </span>
                {actions(name, items)}
              </div>
              {items.map((item) => checkbox(item, name))}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
