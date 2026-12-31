import { useState } from "react";
import { Button, Modal, Group, TextInput } from "@mantine/core";
import { useForm, useStore } from "@tanstack/react-form";
import { useBlocker } from "@tanstack/react-router";
import { pinLabel } from "../tracker/model";

export function PinEditor({
  close,
  save,
}: {
  close: () => void;
  save: (label: string) => Promise<void>;
}) {
  const [discard, setDiscard] = useState(false);
  const form = useForm({
    defaultValues: { label: "" },
    onSubmit: async ({ value }) => {
      try {
        await save(value.label);
        close();
      } catch {
        /* keep draft after failed save */
      }
    },
  });
  const saving = useStore(form.store, (s) => s.isSubmitting);
  const dirty = useStore(form.store, (s) => s.values.label !== "");
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: dirty,
    withResolver: true,
  });
  const confirm = discard || blocker.status === "blocked";
  function cancel() {
    if (saving) return;
    if (blocker.status === "blocked") blocker.reset();
    else if (discard) setDiscard(false);
    else if (dirty) setDiscard(true);
    else close();
  }
  return (
    <Modal opened centered title={confirm ? "Discard pin?" : "Add pin"} onClose={cancel}>
      {confirm ? (
        <Group justify="end">
          <Button variant="default" onClick={cancel}>
            Keep editing
          </Button>
          <Button
            color="red"
            onClick={() => (blocker.status === "blocked" ? blocker.proceed() : close())}
          >
            Discard
          </Button>
        </Group>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!saving) void form.handleSubmit();
          }}
        >
          <form.Field name="label" validators={{ onChange: pinLabel, onSubmit: pinLabel }}>
            {(field) => (
              <TextInput
                data-autofocus
                label="Pin name"
                maxLength={48}
                value={field.state.value}
                error={field.state.meta.errors[0]?.message}
                onChange={(e) => field.handleChange(e.currentTarget.value)}
                onBlur={field.handleBlur}
                readOnly={saving}
              />
            )}
          </form.Field>
          <Group mt="md" justify="end">
            <Button variant="default" onClick={cancel} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Add pin
            </Button>
          </Group>
        </form>
      )}
    </Modal>
  );
}
