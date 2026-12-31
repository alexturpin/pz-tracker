import { lazy, Suspense, useState } from "react";
import type { Player } from "../map/positions";
import {
  ActionIcon,
  Button,
  Checkbox,
  Group,
  Progress,
  Skeleton,
  Text,
  Title,
} from "@mantine/core";
import { getRouteApi, useHydrated, useLocation } from "@tanstack/react-router";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import {
  IconCheck,
  IconClipboardCheck,
  IconLink,
  IconMinus,
  IconNotes,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { itemDetail, itemsById } from "../catalog";
import { bookColumns, bookSeries } from "./bookColumns";
import { Collection } from "./Collection";
import { trackerDestination } from "./trackerSearch";
import { ItemIcon, ItemSearch } from "./ItemSearch";
import { NoteEditor } from "./NoteEditor";
import { MAX_QUANTITY, type TrackerAction, type TrackerItem, type TrackerSnapshot } from "./model";
import styles from "./TrackerPage.module.css";

const route = getRouteApi("/t/$id");
const WorldMap = lazy(() => import("../map/WorldMap"));

type TrackerProps = {
  players: Player[];
  tracker: TrackerSnapshot;
  send: (action: TrackerAction) => Promise<void>;
};

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    notifications.show({
      id: "copied",
      title: "Link copied",
      message: "Anyone with this link can edit the tracker.",
      icon: <IconCheck aria-hidden="true" size={18} />,
    });
  } catch {
    notifications.show({
      id: "copy-error",
      color: "red",
      message: "Copy the tracker link from your address bar.",
    });
  }
}

type RowProps = {
  item: TrackerItem;
  update: (action: TrackerAction) => void;
  edit: (item: TrackerItem) => void;
};

function ItemRow({ item, update, edit }: RowProps) {
  const { id, quantity, found, note } = item;
  const info = itemsById.get(id);
  const label = info?.label ?? id;
  const name = info?.category === "Skill Book" ? bookSeries(label) : label;
  const detail = info ? itemDetail(info) : "";
  const noteLabel = note ? "Edit note" : "Add note";
  return (
    <li className={styles.row} data-found={found}>
      <Checkbox
        aria-label={found ? `Return ${label} to wanted` : `Mark ${label} as found`}
        size="md"
        color="var(--accent)"
        iconColor="#181914"
        checked={found}
        onChange={() => update({ type: "found", id, found: !found })}
      />
      <ItemIcon item={info} />
      <div className={styles.details}>
        <span className={styles.name} title={label} data-recording={id.includes(":") || undefined}>
          <span>{name}</span>
          {label.slice(name.length)}
        </span>
        {detail && <small>{detail}</small>}
        {note && <p className={styles.note}>{note}</p>}
      </div>
      <div className={styles.actions}>
        {found ? (
          <span className={styles.meta}>×{quantity}</span>
        ) : (
          <div className={styles.stepper}>
            <ActionIcon
              size={32}
              variant="subtle"
              color="gray"
              disabled={quantity <= 1}
              aria-label={`Decrease ${label} quantity`}
              onClick={() => update({ type: "adjust", id, delta: -1 })}
            >
              <IconMinus size={16} aria-hidden="true" />
            </ActionIcon>
            <span aria-live="polite">{quantity}</span>
            <ActionIcon
              size={32}
              variant="subtle"
              color="gray"
              disabled={quantity >= MAX_QUANTITY}
              aria-label={`Increase ${label} quantity`}
              onClick={() => update({ type: "adjust", id, delta: 1 })}
            >
              <IconPlus size={16} aria-hidden="true" />
            </ActionIcon>
          </div>
        )}
        <ActionIcon
          title={noteLabel}
          aria-label={`${noteLabel} for ${label}`}
          onClick={() => edit(item)}
          size={34}
          variant="subtle"
          color={note ? "var(--accent)" : "gray"}
        >
          <IconNotes size={19} aria-hidden="true" />
        </ActionIcon>
        <ActionIcon
          title="Remove item"
          aria-label={`Remove ${label}`}
          size={34}
          variant="subtle"
          color="gray"
          onClick={() =>
            modals.openConfirmModal({
              title: "Remove item?",
              children: (
                <Text size="sm">Remove {label} and its notes from this tracker for everyone?</Text>
              ),
              labels: { confirm: "Remove", cancel: "Cancel" },
              confirmProps: { color: "red" },
              onConfirm: () => update({ type: "remove", id }),
            })
          }
        >
          <IconTrash size={18} aria-hidden="true" />
        </ActionIcon>
      </div>
    </li>
  );
}

function EmptyList({ complete }: { complete: boolean }) {
  return (
    <div className={styles.empty}>
      {complete ? (
        <IconClipboardCheck size={40} color="var(--accent)" aria-hidden="true" />
      ) : (
        <Group gap={6} justify="center">
          {["Base.Axe", "Base.Crowbar", "Base.Hammer"].map((id) => (
            <ItemIcon item={itemsById.get(id)} key={id} />
          ))}
        </Group>
      )}
      <Text fw={600} mt="sm">
        {complete ? "Everything found" : "What do you need?"}
      </Text>
      <Text size="sm" c="var(--muted)" mt={4}>
        {complete
          ? "Uncheck an item below to put it back on the list."
          : "Search above and select an item to start your list."}
      </Text>
    </div>
  );
}

export function TrackerPage({ tracker, send, players }: TrackerProps) {
  const [editing, setEditing] = useState<TrackerItem>();
  const search = route.useSearch();
  const { collection, view, map } = search;
  const hydrated = useHydrated();
  const saved = useLocation({ select: (location) => location.state.trackerReturn });
  const savedMap = useLocation({ select: (location) => location.state.mapReturn });
  const mapReturn = map ? search : hydrated ? savedMap : undefined;
  const previous = hydrated ? saved : undefined;
  const selected = collection ?? previous?.collection ?? "books";
  const collectionView = view ?? previous?.view;
  const groups = new Map<string, TrackerItem[]>();
  const found: TrackerItem[] = [];
  for (const item of tracker.items) {
    if (item.found) {
      found.push(item);
    } else {
      const category = itemsById.get(item.id)?.category ?? "Other";
      const group = groups.get(category) ?? [];
      group.push(item);
      groups.set(category, group);
    }
  }
  const total = tracker.items.length;
  const update = (action: TrackerAction) => {
    // The shared tracker displays a notification on failure.
    void send(action).catch(() => undefined);
  };
  const row = (item: TrackerItem) => (
    <ItemRow key={item.id} item={item} update={update} edit={setEditing} />
  );
  const renderList = (items: TrackerItem[], allowSplit: boolean) => {
    const books = items.every((item) => itemsById.get(item.id)?.category === "Skill Book");
    const [first, second] = books ? bookColumns(items, allowSplit) : [items];
    return (
      <div className={styles.columns}>
        <ul className={styles.list}>{first.map(row)}</ul>
        {second && <ul className={styles.list}>{second.map(row)}</ul>}
      </div>
    );
  };

  return (
    <main className={`tracker ${styles.page}`} data-map={map}>
      <div className={styles.heading}>
        <Title order={1} className={styles.title}>
          {tracker.name}
        </Title>
        <Button
          onClick={() => void copyLink()}
          leftSection={<IconLink size={18} aria-hidden="true" />}
        >
          Copy link
        </Button>
      </div>
      <div className={styles.navigation}>
        <nav aria-label="Tracker">
          <route.Link
            className={styles.tab}
            {...trackerDestination(undefined, collectionView, selected, mapReturn)}
          >
            Wanted <span className={styles.count}>{total - found.length}</span>
          </route.Link>
          <route.Link
            className={styles.tab}
            {...trackerDestination(selected, collectionView, undefined, mapReturn)}
          >
            Collection
          </route.Link>
          <route.Link
            className={styles.tab}
            search={mapReturn ?? { map: "top" }}
            state={{ trackerReturn: { collection: selected, view: collectionView } }}
            resetScroll={false}
          >
            Map
          </route.Link>
        </nav>
        {!collection && !map && total > 0 && (
          <Group gap="sm" className={styles.summary}>
            <span className={styles.meta}>
              {found.length}/{total} found
            </span>
            <Progress
              className={styles.progress}
              value={(100 * found.length) / total}
              size={5}
              aria-label="Items found"
            />
          </Group>
        )}
      </div>
      {map ? (
        <Suspense fallback={<Skeleton flex={1} mih={410} />}>
          <WorldMap pins={tracker.pins} send={send} players={players} />
        </Suspense>
      ) : collection ? (
        <Collection
          mapReturn={mapReturn}
          list={tracker.items}
          selected={collection}
          view={collectionView}
          update={update}
        />
      ) : (
        <>
          <ItemSearch list={tracker.items} onAdd={(id) => send({ type: "add", id })} />
          <section aria-label="Wanted items" className={styles.wanted}>
            {groups.size === 0 ? (
              <EmptyList complete={total > 0} />
            ) : (
              <div className={styles.groups}>
                {Array.from(groups.keys())
                  .sort()
                  .map((category) => (
                    <section className={styles.panel} key={category}>
                      <h2 className={styles.category}>{category}</h2>
                      {renderList(groups.get(category)!, groups.size === 1)}
                    </section>
                  ))}
              </div>
            )}
          </section>
          <section>
            <Group className={styles.bar} justify="space-between">
              <Title order={2} className={styles.section}>
                Found <span>{found.length}</span>
              </Title>
              {found.length > 0 && (
                <Button
                  variant="subtle"
                  color="gray"
                  size="compact-sm"
                  leftSection={<IconTrash size={15} aria-hidden="true" />}
                  onClick={() =>
                    modals.openConfirmModal({
                      title: "Clear found items?",
                      children: (
                        <Text size="sm">
                          All items marked as found and their notes will be removed for everyone.
                        </Text>
                      ),
                      labels: { confirm: "Clear found", cancel: "Cancel" },
                      confirmProps: { color: "red" },
                      onConfirm: () => update({ type: "clearFound" }),
                    })
                  }
                >
                  Clear found
                </Button>
              )}
            </Group>
            {found.length ? (
              <div className={styles.panel}>{renderList(found, true)}</div>
            ) : (
              <Text size="sm" c="var(--muted)">
                Checked items will appear here.
              </Text>
            )}
          </section>
        </>
      )}
      {editing && (
        <NoteEditor
          item={editing}
          currentNote={tracker.items.find((item) => item.id === editing.id)?.note}
          onSave={(note) => send({ type: "note", id: editing.id, note })}
          onClose={() => setEditing(undefined)}
        />
      )}
    </main>
  );
}
