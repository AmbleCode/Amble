// What a refused conversation shows instead of switches that cannot be used: why, and the one
// press that changes it. Nothing is granted without the Owner's yes in the confirmation.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import type { BotsKnowledgeTarget } from "./model";
import type { BotsSpaceAccessPorts, SpaceAccessState, SpaceChoice } from "./space-access";
import { useBotsKnowledgeText, type BotsKnowledgeText } from "./strings";
import { MutedSpinner } from "./muted-spinner";
import { styles } from "./styles";

export function SpaceAccessNotice({
  target,
  botName,
  access,
  confirm,
  onGranted,
  children,
}: {
  target: BotsKnowledgeTarget;
  botName: string;
  access: BotsSpaceAccessPorts;
  confirm(input: { title: string; message: string; confirmLabel: string }): Promise<boolean>;
  onGranted(): void;
  /** What to show when the refusal is not about a Space, or the grant cannot be read. */
  children: ReactNode;
}) {
  const k = useBotsKnowledgeText();
  const [state, setState] = useState<SpaceAccessState | "unread" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef(access);
  latest.current = access;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const read = async () => {
      const next = await latest.current.inspect(target).catch(() => "unread" as const);
      if (alive.current) setState(next);
    };
    void read();
    return () => {
      alive.current = false;
    };
  }, [target]);
  const give = useCallback(
    async (spaceId: string | null, spaceName: string) => {
      const yes = await confirm({
        title: k("accessConfirmTitle", { bot: botName }),
        message: k("accessConfirmMessage", { bot: botName, space: spaceName }),
        confirmLabel: k("accessConfirm"),
      });
      if (!yes || !alive.current) return;
      setBusy(true);
      setFailed(false);
      try {
        await latest.current.grant(target, spaceId);
        onGranted();
      } catch {
        if (alive.current) setFailed(true);
      } finally {
        if (alive.current) setBusy(false);
      }
    },
    [confirm, k, botName, target, onGranted],
  );
  if (state === null) return <MutedSpinner />;
  if (state === "unread" || state.kind === "granted") return children;
  const spaceName = (space: SpaceChoice) => space.name || k("accessUnnamedSpace");
  const forConversation = state.kind === "conversation";
  return (
    <View style={styles.accessNotice} accessibilityRole="alert" testID="bot-space-access">
      <View style={styles.noticeText}>
        <Text style={styles.text}>{headline(state, botName, k)}</Text>
        <Text style={styles.muted}>
          {state.kind === "bot" && !state.spaces.length
            ? k("accessNoSpaceHere")
            : k(forConversation ? "accessChatHint" : "accessBotHint", { bot: botName })}
        </Text>
        {failed && <Text style={styles.error}>{k("accessFailed")}</Text>}
      </View>
      {state.kind === "conversation" ? (
        <GiveButton
          label={k("accessGiveChat")}
          spaceId={null}
          spaceName={state.spaces.map(spaceName).join(", ")}
          disabled={busy}
          onGive={give}
        />
      ) : (
        !!state.spaces.length && (
          <SpaceSelect spaces={state.spaces} name={spaceName} disabled={busy} onGive={give} />
        )
      )}
    </View>
  );
}

/** Choosing a Space asks for confirmation; nothing is kept chosen if the Owner says no. */
function SpaceSelect({
  spaces,
  name,
  disabled,
  onGive,
}: {
  spaces: SpaceChoice[];
  name(space: SpaceChoice): string;
  disabled: boolean;
  onGive(spaceId: string, spaceName: string): Promise<void>;
}) {
  const k = useBotsKnowledgeText();
  const choose = useCallback(
    (id: string) => {
      const space = spaces.find((entry) => entry.id === id);
      if (space) void onGive(space.id, name(space));
    },
    [spaces, name, onGive],
  );
  const display = useMemo(() => ({ label: k("accessChoose") }), [k]);
  return (
    <SelectField
      label={k("accessSpace")}
      value=""
      selectedDisplay={display}
      placeholder={k("accessChoose")}
      emptyText={k("accessNoSpaceHere")}
      disabled={disabled}
      options={spaces.map((space) => ({ id: space.id, value: space.id, label: name(space) }))}
      onChange={choose}
      testID="bot-space-select"
    />
  );
}

function headline(
  state: Exclude<SpaceAccessState, { kind: "granted" }>,
  bot: string,
  k: BotsKnowledgeText,
) {
  if (state.kind === "conversation") return k("accessChatTitle");
  return k(state.hasSpace ? "accessElsewhereTitle" : "accessNoSpaceTitle", { bot });
}

function GiveButton({
  label,
  spaceId,
  spaceName,
  disabled,
  onGive,
}: {
  label: string;
  spaceId: string | null;
  spaceName: string;
  disabled: boolean;
  onGive(spaceId: string | null, spaceName: string): Promise<void>;
}) {
  const press = useCallback(() => void onGive(spaceId, spaceName), [onGive, spaceId, spaceName]);
  return (
    <View style={styles.row}>
      <Button disabled={disabled} onPress={press}>
        {label}
      </Button>
    </View>
  );
}
