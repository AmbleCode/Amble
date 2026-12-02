import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import type { SongSlackBinding } from "@getpaseo/protocol/song-workflows";
import type {
  SongSlackToolGrant,
  SongSlackToolsRequest,
  SongSlackToolsResult,
} from "@getpaseo/protocol/song-slack-tools";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { confirmDialog } from "@/utils/confirm-dialog";
import { requestBotsSlackTools, supportsBotsSlackTools } from "../host-capabilities";
import { useDotsAccess } from "../access";
import { effectiveBotsPolicy, type Dot, type DotsData } from "../model";
import { styles } from "../styles";
import { botsSlackGrant, botsSlackSpaces, describeBotsSlackGrant } from "./model";

export interface BotsSlackToolsPorts {
  supports(serverId: string): boolean;
  request(serverId: string, request: SongSlackToolsRequest): Promise<SongSlackToolsResult>;
  review(message: string): Promise<boolean>;
}
const defaults: BotsSlackToolsPorts = {
  supports: supportsBotsSlackTools,
  request: requestBotsSlackTools,
  review: (message) =>
    confirmDialog({
      title: "Save this Slack channel grant?",
      message,
      confirmLabel: "Save channel grant",
      destructive: false,
    }),
};
interface Props {
  serverId: string;
  connectionId: string;
  channelId: string;
  data: DotsData;
  dot: Dot;
  disabled?: boolean;
  onSaved(binding: SongSlackBinding): void;
  ports?: BotsSlackToolsPorts;
}
export function BotsSlackToolsReview(props: Props) {
  const access = useDotsAccess();
  if (access !== "allowed") return null;
  return (
    <Review
      key={JSON.stringify([props.serverId, props.connectionId, props.channelId, props.dot.id])}
      {...props}
    />
  );
}
function useChannelReview({
  serverId,
  connectionId,
  channelId,
  data,
  dot,
  disabled,
  onSaved,
  ports = defaults,
}: Props) {
  const retained = useRetainedPanelActive();
  const size: "md" | "sm" = useIsCompactFormFactor() ? "md" : "sm";
  const [loaded, setLoaded] = useState<SongSlackToolsResult | null>(null);
  const [tools, setTools] = useState(false);
  const [draft, setDraft] = useState<SongSlackToolGrant>({
    model: "",
    spaceIds: [],
    defaultSpaceId: null,
    pageMode: "read",
    policy: { research: false, memory: false, learning: false, skillDelivery: false },
    connectedApps: false,
  });
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [feedback, setFeedback] = useState("");
  const current = useRef({ data, dot, ports, disabled, retained, alive: true });
  current.current = { ...current.current, data, dot, ports, disabled, retained };
  useEffect(() => {
    current.current.alive = true;
    return () => {
      current.current.alive = false;
    };
  }, []);
  // Every awaited result is scoped to the mounted channel and the full reviewed local grant.
  const identity = JSON.stringify([data.spaces, data.policy, dot]);
  const latestIdentity = useRef(identity);
  latestIdentity.current = identity;
  const pending = useRef(false);
  const spaces = botsSlackSpaces(data, dot, serverId);
  const ceiling = effectiveBotsPolicy(data, dot);
  const supported = ports.supports(serverId);
  const isCurrent = () =>
    current.current.alive &&
    current.current.retained &&
    latestIdentity.current === identity &&
    current.current.ports === ports &&
    ports.supports(serverId);
  async function refresh() {
    if (pending.current || !retained) return;
    pending.current = true;
    setBusy(true);
    setFeedback("");
    try {
      const result = await ports.request(serverId, { action: "inspect", connectionId, channelId });
      if (!isCurrent()) return;
      setLoaded(result);
      setTools(!!result.grant);
      setUncertain(false);
      if (result.grant) setDraft(result.grant);
      else
        setDraft((old) => ({
          ...old,
          model: result.models.some((model) => model.id === old.model)
            ? old.model
            : (result.models[0]?.id ?? ""),
        }));
    } catch {
      if (isCurrent())
        setFeedback("Channel grant unavailable. Refresh to inspect its saved state.");
    } finally {
      pending.current = false;
      if (current.current.alive) setBusy(false);
    }
  }
  async function save() {
    if (!loaded || pending.current || disabled || uncertain || !retained) return;
    pending.current = true;
    setBusy(true);
    setFeedback("");
    try {
      const grant = tools ? botsSlackGrant(data, dot, serverId, draft) : null;
      if (grant && (!loaded.available || !loaded.models.some((model) => model.id === grant.model)))
        throw new Error("unavailable");
      const message = describeBotsSlackGrant(dot.name, spaces, grant);
      if (!(await ports.review(message)) || !isCurrent() || current.current.disabled) return;
      const result = await ports.request(serverId, {
        action: "bind",
        connectionId,
        channelId,
        specialist: { dotId: dot.id, name: dot.name, instructions: dot.instructions },
        grant,
        expectedRevision: loaded.binding?.revision ?? 0,
      });
      if (!isCurrent()) return;
      setLoaded(result);
      if (result.binding) onSaved(result.binding);
      setFeedback("Channel grant saved. Start a new Slack thread.");
    } catch {
      if (isCurrent()) {
        setUncertain(true);
        setFeedback(
          "Refresh the saved channel grant before another change. The last result may be uncertain.",
        );
      }
    } finally {
      pending.current = false;
      if (current.current.alive) setBusy(false);
    }
  }
  return {
    loaded,
    tools,
    setTools,
    draft,
    setDraft,
    busy,
    uncertain,
    feedback,
    refresh,
    save,
    spaces,
    ceiling,
    size,
    supported,
    disabled: busy || disabled || !retained,
  };
}
type ChannelState = ReturnType<typeof useChannelReview>;
function Review(props: Props) {
  const state = useChannelReview(props);
  const refresh = useCallback(() => void state.refresh(), [state]);
  const save = useCallback(() => void state.save(), [state]);
  if (!state.supported)
    return (
      <Text style={styles.muted}>
        Optional Bots tools are unavailable on this computer. Text-only sharing remains available.
      </Text>
    );
  return (
    <View style={styles.section} testID="song-slack-tools-review">
      <Text style={styles.title}>Channel tools</Text>
      <Button size={state.size} variant="outline" disabled={state.disabled} onPress={refresh}>
        Inspect channel grant
      </Button>
      {state.loaded && (
        <>
          <Toggle
            label="Authorized Bots tools"
            value={state.tools}
            disabled={state.disabled || !state.loaded.available}
            onChange={state.setTools}
          />
          {state.tools && <GrantFields state={state} />}
          {!state.loaded.available && (
            <Text style={styles.muted}>
              Bots tools require an approved Claude chat channel and an available native model. (
              {state.loaded.errorCode})
            </Text>
          )}
          <Button
            size={state.size}
            variant="outline"
            disabled={saveUnavailable(state)}
            onPress={save}
          >
            Review and save channel grant
          </Button>
        </>
      )}
      {!!state.feedback && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {state.feedback}
        </Text>
      )}
    </View>
  );
}
function saveUnavailable(state: ChannelState) {
  if (state.disabled || state.uncertain || !state.loaded) return true;
  return (
    state.tools && (!state.draft.model || !state.draft.spaceIds.length || !state.loaded.available)
  );
}
function GrantFields({ state }: { state: ChannelState }) {
  const { draft, setDraft, loaded, spaces, disabled, size } = state;
  const model = loaded?.models.find((row) => row.id === draft.model);
  const modelDisplay = useMemo(() => (model ? { label: model.label } : null), [model]);
  const models = useMemo(
    () => loaded?.models.map((row) => ({ id: row.id, label: row.label, value: row.id })) ?? [],
    [loaded],
  );
  const defaultDisplay = spaces.find((space) => space.id === draft.defaultSpaceId) ?? null;
  const defaultOptions = useMemo(
    () =>
      spaces
        .filter((space) => draft.spaceIds.includes(space.id))
        .map((space) => ({ id: space.id, label: space.label, value: space.id })),
    [spaces, draft.spaceIds],
  );
  const changeModel = useCallback(
    (value: string) => setDraft((old) => ({ ...old, model: value })),
    [setDraft],
  );
  const changeDefault = useCallback(
    (value: string) => setDraft((old) => ({ ...old, defaultSpaceId: value })),
    [setDraft],
  );
  const changeWrite = useCallback(
    (value: boolean) => setDraft((old) => ({ ...old, pageMode: value ? "write" : "read" })),
    [setDraft],
  );
  const changeConnected = useCallback(
    (value: boolean) => setDraft((old) => ({ ...old, connectedApps: value })),
    [setDraft],
  );
  return (
    <>
      <SelectField
        size={size}
        label="Claude model"
        value={draft.model || null}
        selectedDisplay={modelDisplay}
        options={models}
        onChange={changeModel}
        placeholder="Choose a model"
        emptyText="No qualified Claude model is available."
        disabled={disabled}
      />
      <Text style={styles.text}>Authorized Spaces</Text>
      {!spaces.length && (
        <Text style={styles.muted}>
          Link an authorized Space to this computer before granting tools.
        </Text>
      )}
      {spaces.map((space) => (
        <SpaceToggle key={space.id} state={state} space={space} />
      ))}
      <SelectField
        size={size}
        label="Default Space"
        value={draft.defaultSpaceId}
        selectedDisplay={defaultDisplay}
        options={defaultOptions}
        onChange={changeDefault}
        placeholder="Choose a default Space"
        emptyText="Select an authorized Space."
        disabled={disabled}
      />
      <Toggle
        label="Create and edit pages"
        value={draft.pageMode === "write"}
        disabled={disabled}
        onChange={changeWrite}
      />
      {policyNames.map((name) => (
        <PolicyToggle key={name} state={state} name={name} />
      ))}
      <Toggle
        label="Connected apps"
        value={draft.connectedApps}
        disabled={disabled || !state.ceiling.connectedApps}
        onChange={changeConnected}
      />
    </>
  );
}
function SpaceToggle({
  state,
  space,
}: {
  state: ChannelState;
  space: { id: string; label: string };
}) {
  const change = useCallback(
    (value: boolean) =>
      state.setDraft((old) => {
        const ids = value
          ? [...old.spaceIds, space.id]
          : old.spaceIds.filter((id) => id !== space.id);
        const defaultSpaceId =
          old.defaultSpaceId && ids.includes(old.defaultSpaceId)
            ? old.defaultSpaceId
            : (ids[0] ?? null);
        return { ...old, spaceIds: ids, defaultSpaceId };
      }),
    [state, space.id],
  );
  return (
    <Toggle
      label={space.label}
      value={state.draft.spaceIds.includes(space.id)}
      disabled={state.disabled}
      onChange={change}
    />
  );
}
const policyNames = ["research", "memory", "learning", "skillDelivery"] as const;
const policyLabels = {
  research: "Research",
  memory: "Memory",
  learning: "Learning proposals",
  skillDelivery: "Published skill delivery",
};
function PolicyToggle({
  state,
  name,
}: {
  state: ChannelState;
  name: (typeof policyNames)[number];
}) {
  const change = useCallback(
    (value: boolean) =>
      state.setDraft((old) => ({ ...old, policy: { ...old.policy, [name]: value } })),
    [state, name],
  );
  const allowed = name === "skillDelivery" || state.ceiling[name];
  return (
    <Toggle
      label={policyLabels[name]}
      value={state.draft.policy[name]}
      disabled={state.disabled || !allowed}
      onChange={change}
    />
  );
}
function Toggle({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange(value: boolean): void;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.text}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
      />
    </View>
  );
}
