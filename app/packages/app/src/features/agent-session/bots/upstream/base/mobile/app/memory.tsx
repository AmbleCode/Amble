import { Redirect, Stack } from "@/features/agent-session/bots/kit/compat/expo-router";
import { Button } from "@/features/agent-session/bots/kit/compat/heroui/button";
import { TextArea } from "@/features/agent-session/bots/kit/compat/heroui/text-area";
import { TextField } from "@/features/agent-session/bots/kit/compat/heroui/text-field";
import { useState } from "react";
import { Alert, Pressable, View } from "@/features/agent-session/bots/kit/compat/react-native";
import { ME, type Memory, ORGANIZATION_ID } from "../src/api";
import {
  createMemory,
  type CuratedMemoryRow,
  deleteMemory,
  listMemories,
  markMemory,
  MEMORY_VIEWS,
  type MemoryView,
  updateMemory,
} from "../src/api/generated/memory/memory";
import type { UpdateMemoryRequest } from "../src/api/generated/model";
import { authClient } from "../src/auth";
import {
  EmptyState,
  Notice,
  Rows,
  ScrollScreen,
  Section,
  Text,
  Toggle,
  LoadMore,
} from "../src/components";
import { headerActions } from "../src/header";
import { IconBrain, IconPlus } from "../src/icons";
import { useAction } from "../src/use-action";
import { useFocusRefresh } from "../src/use-focus-refresh";
import { useLoadPages } from "../src/use-load-pages";
import { usePull } from "../src/use-pull";

/**
 * Where a memory came from, said once: "You wrote this", "Learned by Inbox Zero, from Gmail",
 * "Imported from Notion: Company overview". `provenance` is the source in words ("You" for the
 * person's own), so the person's own line doesn't repeat it.
 */
function origin(memory: Memory) {
  const from = memory.provenance?.trim();
  switch (memory.formedBy) {
    case "person":
      return "You wrote this";
    case "bot":
      return from ? `Learned by ${from}` : "A Bot learned this";
    case "import":
      return from ? `Imported from ${from}` : "Imported";
    case "intelligence":
      return "Kept in the backend";
    default:
      return from || "Remembered";
  }
}

const VIEW_LABELS: Record<MemoryView, string> = {
  all: "All",
  pinned: "Pinned",
  written: "Written by you",
  learned: "Learned",
  archived: "Archived",
};

/**
 * What your Bots remember about you: read, add, edit, switch off and delete. The memories are one
 * card of rows, each its words, where it came from, and a switch for whether the Bots use it. A new
 * one is the + in the header; tapping one edits it, and deleting is there too. Every write carries
 * an Idempotency-Key, which the API client's mutator adds.
 */
export default function MemoryScreen() {
  const { data: session, isPending } = authClient.useSession();
  const action = useAction();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; content: string }>();
  const [view, setView] = useState<MemoryView>("all");
  const [shelf, setShelf] = useState<{
    counts?: Record<MemoryView, number>;
    curates?: boolean;
  }>({});
  // A page at a time: what the Bots remember only grows.
  const memories = useLoadPages(
    {
      queryKey: ["memories", view],
      readPage: async (page) => {
        const answer = await listMemories(ORGANIZATION_ID, ME, {
          ...page,
          view,
        });
        setShelf({ counts: answer.counts, curates: answer.curates });
        return { items: answer.memories, nextCursor: answer.nextCursor };
      },
    },
    Boolean(session),
  );
  const pull = usePull(memories.refresh);
  // A Bot remembers things in the conversations, and no event says so: read again when the screen is back in view.
  useFocusRefresh(memories.refresh);
  if (!session && !isPending) return <Redirect href="/" />;

  const change = (id: string, body: UpdateMemoryRequest) =>
    action.run(id, async () => {
      await updateMemory(ORGANIZATION_ID, ME, id, body);
      await memories.refresh();
    });
  const mark = (
    id: string,
    change: { pinned?: boolean; archived?: boolean },
  ) =>
    action.run(id, async () => {
      await markMemory(ORGANIZATION_ID, ME, id, change);
      await memories.refresh();
      setEditing(undefined);
    });
  const add = () => {
    setEditing(undefined);
    setAdding(true);
  };
  const remove = (memory: Memory) =>
    Alert.alert("Delete this memory?", memory.content, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void action
            .run(memory.id, async () => {
              await deleteMemory(ORGANIZATION_ID, ME, memory.id);
              await memories.refresh();
            })
            .then((deleted) => {
              if (deleted) setEditing(undefined);
            });
        },
      },
    ]);

  const list = memories.data;
  // Every memory there is, archived ones too: with none at all there is nothing to narrow.
  const total = shelf.counts ? shelf.counts.all + shelf.counts.archived : 0;
  const views = MEMORY_VIEWS.filter(
    (name) => shelf.curates || (name !== "pinned" && name !== "archived"),
  );
  return (
    <ScrollScreen refreshing={pull.refreshing} onRefresh={pull.onRefresh}>
      <Stack.Screen
        options={headerActions([
          { label: "Add a memory", sf: "plus", icon: IconPlus, onPress: add },
        ])}
      />
      <Notice message={action.error || memories.error || undefined} />
      {adding ? (
        <Section title="New memory">
          <Editor
            label="New memory"
            placeholder="Something your Bots should remember"
            value={draft}
            onChange={setDraft}
            busy={Boolean(action.busy)}
            saveLabel={action.busy === "add" ? "Remembering…" : "Remember"}
            onCancel={() => {
              setAdding(false);
              setDraft("");
            }}
            onSave={() => {
              void action
                .run("add", async () => {
                  await createMemory(ORGANIZATION_ID, ME, {
                    content: draft.trim(),
                  });
                  await memories.refresh();
                })
                .then((added) => {
                  if (!added) return;
                  setDraft("");
                  setAdding(false);
                });
            }}
          />
        </Section>
      ) : null}
      {total > 0 ? (
        <View className="flex-row flex-wrap gap-1">
          {views.map((name) => (
            <Button
              key={name}
              size="sm"
              variant={name === view ? "secondary" : "ghost"}
              selected={name === view}
              onPress={() => {
                setEditing(undefined);
                setView(name);
              }}
            >
              {`${VIEW_LABELS[name]} · ${shelf.counts?.[name] ?? 0}`}
            </Button>
          ))}
        </View>
      ) : null}
      {list?.length === 0 && total > 0 && !adding ? (
        <Text variant="caption" tone="muted" className="px-1">
          No memories in this view.
        </Text>
      ) : null}
      {list?.length === 0 && total === 0 && !adding ? (
        <EmptyState
          icon={IconBrain}
          title="No memories yet"
          description="Your Bots remember what you add here and what they learn about you."
          action={
            <Button size="sm" variant="secondary" onPress={add}>
              Add a memory
            </Button>
          }
        />
      ) : null}
      {list?.length ? (
        <View className="gap-2">
          <Rows iconless>
            {list.map((memory) =>
              editing?.id === memory.id ? (
                <View key={memory.id} className="px-3 py-3">
                  <Editor
                    label="Edit memory"
                    value={editing.content}
                    onChange={(content) =>
                      setEditing({ id: memory.id, content })
                    }
                    busy={Boolean(action.busy)}
                    saveLabel="Save"
                    onCancel={() => setEditing(undefined)}
                    onSave={() => {
                      void change(memory.id, {
                        content: editing.content.trim(),
                      }).then((saved) => {
                        if (saved) setEditing(undefined);
                      });
                    }}
                    onDelete={() => remove(memory)}
                    pinned={memory.pinned}
                    archived={memory.archived}
                    onMark={
                      shelf.curates
                        ? (change) => void mark(memory.id, change)
                        : undefined
                    }
                  />
                </View>
              ) : (
                <MemoryRow
                  key={memory.id}
                  memory={memory}
                  busy={Boolean(action.busy)}
                  onEdit={() => {
                    setAdding(false);
                    setEditing({ id: memory.id, content: memory.content });
                  }}
                  onUse={(enabled) => void change(memory.id, { enabled })}
                  onConfirm={() =>
                    void change(memory.id, { reviewState: "confirmed" })
                  }
                />
              ),
            )}
          </Rows>
          <Text variant="caption" tone="muted" className="px-1 leading-4">
            Your Bots use these facts when they work for you. Switch one off to
            stop using it without deleting it.
          </Text>
        </View>
      ) : null}
      <LoadMore
        more={memories.more}
        loading={memories.loadingMore}
        onPress={() => void memories.loadMore()}
      />
    </ScrollScreen>
  );
}

/**
 * One memory as a row: its words, where it came from, and the switch for whether the Bots use it.
 * One a Bot formed that the person hasn't looked at says so, in the color of what waits on them,
 * with Confirm beside it. Tapping the words edits it.
 */
function MemoryRow({
  memory,
  busy,
  onEdit,
  onUse,
  onConfirm,
}: {
  memory: CuratedMemoryRow;
  busy: boolean;
  onEdit: () => void;
  onUse: (enabled: boolean) => void;
  onConfirm: () => void;
}) {
  const unreviewed = memory.reviewState === "unreviewed";
  return (
    <View className="flex-row items-start gap-3 px-3 py-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={memory.content}
        accessibilityHint="Edit or delete this memory"
        disabled={busy}
        onPress={onEdit}
        className="flex-1 gap-1 active:opacity-60"
      >
        <Text tone={memory.enabled ? "default" : "muted"}>
          {memory.content}
        </Text>
        <Text variant="caption" tone="muted">
          {origin(memory)}
        </Text>
        {memory.pinned || memory.archived ? (
          <Text variant="caption" tone="muted">
            {memory.archived ? "Archived" : "Pinned"}
          </Text>
        ) : null}
        {unreviewed ? (
          <View className="mt-1.5 flex-row items-center gap-3">
            <Text variant="caption" tone="warning" className="flex-1">
              Not reviewed. Your Bots use it once you confirm it.
            </Text>
            <Button
              size="sm"
              variant="secondary"
              isDisabled={busy}
              onPress={onConfirm}
            >
              Confirm
            </Button>
          </View>
        ) : null}
      </Pressable>
      {memory.archived ? null : (
        <Toggle
          label="Use this memory"
          value={memory.enabled}
          disabled={busy}
          onValueChange={onUse}
        />
      )}
    </View>
  );
}

/**
 * A memory being written: the field, then Cancel and the button that saves it, and Delete at the
 * start when it is one that exists. Delete is quiet text, and asks before it deletes.
 */
function Editor({
  label,
  placeholder,
  value,
  onChange,
  busy,
  saveLabel,
  onCancel,
  onSave,
  onDelete,
  pinned,
  archived,
  onMark,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  busy: boolean;
  saveLabel: string;
  onCancel: () => void;
  onSave: () => void;
  onDelete?: () => void;
  pinned?: boolean;
  archived?: boolean;
  onMark?: (change: { pinned?: boolean; archived?: boolean }) => void;
}) {
  return (
    <View className="gap-3">
      <TextField>
        <TextArea
          accessibilityLabel={label}
          placeholder={placeholder}
          value={value}
          onChangeText={onChange}
          maxLength={6000}
          autoFocus
        />
      </TextField>
      {onMark ? (
        <View className="flex-row items-center gap-2">
          {archived ? null : (
            <Button
              size="sm"
              variant="secondary"
              isDisabled={busy}
              onPress={() => onMark({ pinned: !pinned })}
            >
              {pinned ? "Unpin" : "Pin"}
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            isDisabled={busy}
            onPress={() => onMark({ archived: !archived })}
          >
            {archived ? "Restore" : "Archive"}
          </Button>
        </View>
      ) : null}
      <View className="flex-row items-center gap-2">
        {onDelete ? (
          <Button
            size="sm"
            variant="ghost"
            isDisabled={busy}
            onPress={onDelete}
          >
            <Button.Label className="text-danger">Delete</Button.Label>
          </Button>
        ) : null}
        <View className="flex-1" />
        <Button size="sm" variant="ghost" onPress={onCancel}>
          Cancel
        </Button>
        <Button size="sm" isDisabled={busy || !value.trim()} onPress={onSave}>
          {saveLabel}
        </Button>
      </View>
    </View>
  );
}
