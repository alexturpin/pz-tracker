import { useState } from "react";
import { Button, Group, Modal, Text, Textarea } from "@mantine/core";
import { useForm, useStore } from "@tanstack/react-form";
import { useBlocker } from "@tanstack/react-router";
import { itemsById } from "../catalog";
import { noteSchema, type TrackerItem } from "./model";

type NoteEditorProps = {
  item: TrackerItem;
  currentNote?: string;
  onSave: (note: string) => Promise<void>;
  onClose: () => void;
};

export function NoteEditor({ item, currentNote, onSave, onClose }: NoteEditorProps) {
  const [discard, setDiscard] = useState(false);
  const form = useForm({
    defaultValues: { note: item.note },
    onSubmit: async ({ value }) => {
      try {
        await onSave(value.note);
        onClose();
      } catch {
        // The tracker reports failures. Preserve the local draft.
      }
    },
  });
  const saving = useStore(form.store, (state) => state.isSubmitting);
  const changed = useStore(form.store, (state) => state.values.note !== item.note);
  const removed = currentNote === undefined;
  const conflict = !saving && item.note !== currentNote;
  const blocker = useBlocker({
    shouldBlockFn: () => changed,
    enableBeforeUnload: changed,
    withResolver: true,
  });
  const confirming = discard || blocker.status === "blocked";

  function cancel() {
    if (blocker.status === "blocked") blocker.reset();
    else if (confirming) setDiscard(false);
    else if (changed) setDiscard(true);
    else onClose();
  }

  return (
    <Modal
      opened
      centered
      onClose={() => !saving && cancel()}
      title={confirming ? "Discard unsaved note?" : (itemsById.get(item.id)?.label ?? item.id)}
    >
      {confirming ? (
        <Group justify="flex-end">
          <Button variant="default" onClick={cancel}>
            Keep editing
          </Button>
          <Button
            color="red"
            onClick={() => (blocker.status === "blocked" ? blocker.proceed() : onClose())}
          >
            Discard
          </Button>
        </Group>
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving && !removed && changed) void form.handleSubmit();
          }}
        >
          {conflict && (
            <Text
              role="status"
              size="sm"
              c="var(--accent)"
              mb="sm"
              style={{ overflowWrap: "anywhere" }}
            >
              {removed
                ? "Someone removed this item. Copy your draft before closing."
                : currentNote
                  ? `Someone changed this note. Saving will replace “${currentNote}”.`
                  : "Someone cleared this note."}
            </Text>
          )}
          <form.Field name="note" validators={{ onChange: noteSchema }}>
            {(field) => (
              <Textarea
                data-autofocus
                label="Note"
                placeholder="Where to look or who needs it…"
                rows={4}
                maxLength={240}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
                error={field.state.meta.errors[0]?.message}
                readOnly={saving}
              />
            )}
          </form.Field>
          <Group mt="md" justify="flex-end">
            <Button variant="default" onClick={cancel} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={!changed || removed}>
              Save note
            </Button>
          </Group>
        </form>
      )}
    </Modal>
  );
}
