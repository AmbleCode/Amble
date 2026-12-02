import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRpc, type PluginSurfaceProps } from "@amble/plugin/client";
import { Text, View } from "react-native";
import {
  ExternalLink,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
} from "@amble/plugin/client/ui";
import type { RpcInput, RpcOutput } from "@amble/plugin";
import {
  addMarketplace,
  listPlugins,
  managePlugin,
  MarketplaceSource,
  MINIMUM_CLAUDE_VERSION,
  PluginIdentifier,
  isUserInstallation,
} from "../shared/contracts.js";

type Review =
  | { kind: "marketplace"; source: string }
  | ({ kind: "plugin" } & RpcInput<typeof managePlugin>);
type LoadState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "loaded"; data: RpcOutput<typeof listPlugins> };
type InstalledPlugin = RpcOutput<typeof listPlugins>["plugins"][number];

function installationRows(plugins: InstalledPlugin[]) {
  const occurrences = new Map<string, number>();
  return plugins.map((plugin) => {
    const identity = `${plugin.id}/${plugin.scope}`;
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    // Native listings can contain the same plugin in several project installations.
    return { plugin, key: `${identity}/${occurrence}` };
  });
}

function InstalledPluginCard({
  plugin,
  busy,
  onReview,
}: {
  plugin: InstalledPlugin;
  busy: boolean;
  onReview: (review: Review) => void;
}) {
  const toggle = useCallback(
    () =>
      onReview({ kind: "plugin", action: plugin.enabled ? "disable" : "enable", id: plugin.id }),
    [onReview, plugin.enabled, plugin.id],
  );
  const update = useCallback(
    () => onReview({ kind: "plugin", action: "update", id: plugin.id }),
    [onReview, plugin.id],
  );
  const remove = useCallback(
    () => onReview({ kind: "plugin", action: "uninstall", id: plugin.id }),
    [onReview, plugin.id],
  );
  return (
    <SettingsCard>
      <SettingsRow
        label={plugin.id}
        hint={`${plugin.version} · ${plugin.scope} scope · ${plugin.enabled ? "Enabled in Claude settings" : "Disabled in Claude settings"}`}
      />
      {isUserInstallation(plugin) ? (
        <>
          <SettingsAction
            label={plugin.enabled ? "Disable in user settings" : "Enable in user settings"}
            actionLabel={plugin.enabled ? "Disable" : "Enable"}
            disabled={busy}
            onPress={toggle}
          />
          <SettingsAction
            label="Update this Claude plugin"
            actionLabel="Review update"
            disabled={busy}
            onPress={update}
          />
          <SettingsAction
            label="Remove your user installation"
            actionLabel="Review removal"
            disabled={busy}
            onPress={remove}
          />
        </>
      ) : (
        <SettingsRow
          label="Managed outside this screen"
          hint="Manage project, organization, synced and skills-directory plugins through their existing Claude owner."
        />
      )}
    </SettingsCard>
  );
}

function ChangeReview({
  review,
  busy,
  computer,
  onSubmit,
  onCancel,
}: {
  review: Review;
  busy: boolean;
  computer: string;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  let actionLabel = "Applying…";
  if (!busy) {
    actionLabel = "Add marketplace";
    if (review.kind === "plugin")
      actionLabel = `${review.action.charAt(0).toUpperCase()}${review.action.slice(1)} plugin`;
  }
  return (
    <SettingsSection title="Review Claude Code change">
      <SettingsCard>
        <SettingsRow
          label={review.kind === "marketplace" ? review.source : review.id}
          hint={`Computer: ${computer}. User scope. Changes also affect Claude Code outside Amble. Plugins and mods are trusted code that can read files, run programs, use the network and change Claude's permission decisions. Only proceed with sources you trust.`}
        />
        {review.kind === "plugin" && review.action === "uninstall" ? (
          <SettingsRow
            label="Removal keeps plugin data"
            hint="Claude Code may delete this plugin's saved options and secrets when its last installation is removed. Its persistent data directory is kept."
          />
        ) : null}
        <SettingsAction
          label="Apply the reviewed change"
          actionLabel={actionLabel}
          disabled={busy}
          onPress={onSubmit}
        />
        <SettingsAction
          label="Keep current settings"
          actionLabel="Cancel"
          disabled={busy}
          onPress={onCancel}
        />
      </SettingsCard>
    </SettingsSection>
  );
}

function Settings({ host, theme }: PluginSurfaceProps) {
  const list = useRpc(listPlugins);
  const manage = useRpc(managePlugin);
  const add = useRpc(addMarketplace);
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [id, setId] = useState("");
  const [source, setSource] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const alive = useRef(true);
  const inFlight = useRef(false);
  const request = useRef(0);
  const textStyle = useMemo(
    () => ({ color: theme.colors.foregroundMuted }),
    [theme.colors.foregroundMuted],
  );
  const reload = useCallback(async () => {
    const current = ++request.current;
    setState({ status: "loading" });
    try {
      const data = await list({});
      if (alive.current && request.current === current) setState({ status: "loaded", data });
    } catch (error) {
      if (alive.current && request.current === current)
        setState({
          status: "error",
          error:
            error instanceof Error
              ? error.message
              : "Could not read Claude plugins. Refresh to try again.",
        });
    }
  }, [list]);
  const deactivate = useCallback(() => {
    alive.current = false;
    request.current++;
  }, []);
  useEffect(() => {
    alive.current = true;
    void reload();
    return deactivate;
  }, [reload, deactivate]);
  const submit = useCallback(async () => {
    if (!review || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      if (review.kind === "marketplace") await add({ source: review.source });
      else await manage({ action: review.action, id: review.id });
      if (!alive.current) return;
      setReview(null);
      setFeedback(
        review.kind === "marketplace"
          ? "Marketplace added. You can now install its plugins by name@marketplace."
          : "Claude Code confirmed the change. It applies to new Claude sessions in Amble and Claude Code on this computer. Existing sessions keep running.",
      );
      await reload();
    } catch (error) {
      if (alive.current)
        setFeedback(
          error instanceof Error
            ? error.message
            : "The result is unknown. Check Claude Code and refresh before retrying.",
        );
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }, [review, add, manage, reload]);
  const compatible = state.status === "loaded" && state.data.compatible;
  const parsedId = PluginIdentifier.safeParse(id);
  const parsedSource = MarketplaceSource.safeParse(source);
  const cancel = useCallback(() => {
    setReview(null);
    setFeedback(null);
  }, []);
  const beginReview = useCallback((next: Review) => {
    setFeedback(null);
    setReview(next);
  }, []);
  const reviewInstallation = useCallback(() => {
    const parsed = PluginIdentifier.safeParse(id);
    if (parsed.success) beginReview({ kind: "plugin", action: "install", id: parsed.data });
  }, [id, beginReview]);
  const reviewMarketplace = useCallback(() => {
    const parsed = MarketplaceSource.safeParse(source);
    if (parsed.success) beginReview({ kind: "marketplace", source: parsed.data });
  }, [source, beginReview]);
  const refresh = useCallback(() => {
    void reload();
  }, [reload]);
  const applyReview = useCallback(() => {
    void submit();
  }, [submit]);

  return (
    <View>
      <SettingsSection title="Claude Code mods">
        <SettingsCard>
          <SettingsRow
            label={`Computer: ${host.label}`}
            hint="Uses this computer's Claude Code installation and user settings. Plugins you already installed in Claude Code are listed below."
          />
          <SettingsRow
            label="Claude sessions"
            hint="Mod hooks, skills and tools run in Claude sessions. Claude-specific panes and interface replacements are not displayed in Amble. Other agent providers do not load these plugins."
          />
          <SettingsAction
            label="Installed Claude plugins"
            actionLabel={state.status === "loading" ? "Loading…" : "Refresh"}
            disabled={busy || state.status === "loading"}
            onPress={refresh}
          />
        </SettingsCard>
        {state.status === "error" ? (
          <Text accessibilityRole="alert" style={textStyle}>
            {state.error}
          </Text>
        ) : null}
        {state.status === "loaded" && !compatible ? (
          <SettingsCard>
            <SettingsRow
              label="Update Claude Code"
              hint={`This computer has Claude Code ${state.data.version}. Mods require ${MINIMUM_CLAUDE_VERSION} or later. Update Claude Code through Agent software or your existing installation, then refresh.`}
            />
          </SettingsCard>
        ) : null}
      </SettingsSection>
      {compatible ? (
        <>
          <SettingsSection title="Install a Claude plugin or mod">
            <SettingsCard>
              <SettingsInput
                label="Plugin name"
                hint="Use the same name@marketplace as Claude Code. Add its marketplace below if this computer does not have it."
                placeholder="token-chart@your-org"
                initialValue={id}
                onChangeText={setId}
                disabled={busy}
                error={id && !parsedId.success ? "Enter a plugin as name@marketplace." : undefined}
              />
              <SettingsAction
                label="Install for your user on this computer"
                actionLabel="Review installation"
                disabled={busy || !parsedId.success}
                onPress={reviewInstallation}
              />
            </SettingsCard>
          </SettingsSection>
          <SettingsSection title="Add a Claude marketplace">
            <SettingsCard>
              <SettingsInput
                label="Marketplace source"
                hint="A GitHub owner/repository or an HTTPS marketplace URL. Claude Code manages downloads and its existing marketplace policies."
                placeholder="anthropics/claude-plugins-official"
                initialValue={source}
                onChangeText={setSource}
                disabled={busy}
                error={
                  source && !parsedSource.success
                    ? "Enter a GitHub owner/repository or an HTTPS URL without credentials."
                    : undefined
                }
              />
              <SettingsAction
                label="Add to Claude Code on this computer"
                actionLabel="Review marketplace"
                disabled={busy || !parsedSource.success}
                onPress={reviewMarketplace}
              />
            </SettingsCard>
          </SettingsSection>
          {review ? (
            <ChangeReview
              review={review}
              busy={busy}
              computer={host.label}
              onSubmit={applyReview}
              onCancel={cancel}
            />
          ) : null}
          <SettingsSection title="Installed in Claude Code">
            {state.status === "loaded" && state.data.plugins.length === 0 ? (
              <Text style={textStyle}>No Claude plugins installed on this computer.</Text>
            ) : null}
            {state.status === "loaded"
              ? installationRows(state.data.plugins).map(({ plugin, key }) => (
                  <InstalledPluginCard
                    key={key}
                    plugin={plugin}
                    busy={busy}
                    onReview={beginReview}
                  />
                ))
              : null}
          </SettingsSection>
        </>
      ) : null}
      {feedback ? (
        <Text accessibilityRole="alert" style={textStyle}>
          {feedback}
        </Text>
      ) : null}
      <ExternalLink href="https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run">
        Claude mod compatibility and documentation
      </ExternalLink>
    </View>
  );
}

export function ClaudeModsSettings(props: PluginSurfaceProps) {
  return <Settings key={props.host.id} {...props} />;
}
