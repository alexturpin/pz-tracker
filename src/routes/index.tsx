import { useEffect, useState } from "react";
import { ActionIcon, Button, Modal, Group, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconArrowRight, IconChevronRight, IconHistory, IconX } from "@tabler/icons-react";
import { useForm, useStore } from "@tanstack/react-form";
import { createFileRoute, Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Header } from "../Header";
import { trackerNameSchema } from "../tracker/model";
import { createTracker } from "../tracker/functions";
import {
  RECENT_KEY,
  readRecentTrackers,
  removeRecentTracker,
  type RecentTracker,
} from "../tracker/recent";
import highway from "../highway.webp";
import styles from "./home.module.css";

export const Route = createFileRoute("/")({
  head: () => ({ links: [{ rel: "preload", as: "image", href: highway }] }),
  component: Home,
});

function RecentTrackers() {
  const [recent, setRecent] = useState<RecentTracker[]>([]);
  useEffect(() => {
    setRecent(readRecentTrackers());
    function onStorage(event: StorageEvent) {
      if (event.key === RECENT_KEY || event.key === null) setRecent(readRecentTrackers());
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function remove(id: string) {
    const remaining = removeRecentTracker(id);
    if (remaining) setRecent(remaining);
    else
      notifications.show({
        id: "recent-remove-error",
        color: "red",
        message: "Couldn’t update recent trackers in this browser.",
      });
  }

  if (!recent.length) return null;
  return (
    <nav className={styles.recent} aria-labelledby="recent-title">
      <h2 id="recent-title">
        <IconHistory size={18} aria-hidden />
        Recent trackers
      </h2>
      {recent.map(({ id, name }) => (
        <div className={styles.recentRow} key={id}>
          <Link to="/t/$id" params={{ id }} preload={false}>
            {name}
            <IconChevronRight size={18} aria-hidden />
          </Link>
          <ActionIcon
            type="button"
            variant="subtle"
            color="gray"
            size={36}
            title="Remove from recent trackers"
            aria-label={`Remove ${name} from recent trackers`}
            onClick={() => remove(id)}
          >
            <IconX size={16} aria-hidden />
          </ActionIcon>
        </div>
      ))}
    </nav>
  );
}

function Home() {
  const navigate = useNavigate();
  const create = useServerFn(createTracker);
  const [error, setError] = useState("");
  const form = useForm({
    defaultValues: { name: "" },
    onSubmit: async ({ value, formApi }) => {
      setError("");
      try {
        const id = await create({ data: value.name });
        formApi.reset();
        await navigate({ to: "/t/$id", params: { id } });
      } catch {
        setError("Couldn’t create the tracker. Check your connection and try again.");
      }
    },
  });
  const saving = useStore(form.store, (s) => s.isSubmitting);
  const hasName = () => Boolean(form.state.values.name.trim());
  const blocker = useBlocker({
    shouldBlockFn: hasName,
    enableBeforeUnload: hasName,
    withResolver: true,
  });

  return (
    <>
      <Header />
      <main className={styles.home}>
        <img className={styles.scene} src={highway} fetchPriority="high" alt="" />
        <form
          className={styles.panel}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving) void form.handleSubmit();
          }}
        >
          <div className={styles.titleRow}>
            <h1>Create a tracker</h1>
          </div>
          <form.Field
            name="name"
            validators={{ onSubmit: trackerNameSchema, onChange: trackerNameSchema }}
          >
            {(field) => (
              <TextInput
                required
                withAsterisk={false}
                maxLength={60}
                size="md"
                name={field.name}
                label="Tracker name"
                placeholder="e.g. Muldraugh Safehouse"
                value={field.state.value}
                onChange={(event) => {
                  field.handleChange(event.currentTarget.value);
                  setError("");
                }}
                readOnly={saving}
                onBlur={field.handleBlur}
                error={field.state.meta.errors[0]?.message || error || undefined}
                classNames={{ label: styles.label, input: styles.input }}
              />
            )}
          </form.Field>
          <Button
            type="submit"
            size="md"
            fullWidth
            loading={saving}
            className={styles.create}
            rightSection={<IconArrowRight size={20} stroke={2.2} aria-hidden />}
          >
            Create tracker
          </Button>
        </form>
        <RecentTrackers />
      </main>
      <Modal
        centered
        opened={blocker.status === "blocked"}
        onClose={() => blocker.reset?.()}
        title="Discard this tracker name?"
      >
        <Group justify="flex-end">
          <Button variant="default" onClick={() => blocker.reset?.()}>
            Keep editing
          </Button>
          <Button color="red" onClick={() => blocker.proceed?.()}>
            Discard
          </Button>
        </Group>
      </Modal>
    </>
  );
}
