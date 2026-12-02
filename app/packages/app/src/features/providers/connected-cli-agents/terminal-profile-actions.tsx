import { useCallback, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { DEFAULT_TERMINAL_PROFILES } from "@getpaseo/protocol/terminal-profiles";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { FindCliButton } from "./find-cli-dialog";
import type { CliToolDraft } from "./tool-form-model";
import { CliToolFormSheet } from "./tool-form-sheet";

interface AddRequest {
  id: string;
  draft: CliToolDraft;
}

function newAddRequest(draft: CliToolDraft): AddRequest {
  const id = `profile_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  return { id, draft };
}

interface Props {
  serverId: string;
  /** The profile list's own header action. */
  children: ReactNode;
}

/** The Terminal profiles header: Find CLIs beside the existing add button. */
export function TerminalProfileCliActions(props: Props) {
  // A found CLI and its open form belong to one computer.
  return <ComputerCliActions key={props.serverId} {...props} />;
}

function ComputerCliActions({ serverId, children }: Props) {
  const online = useHostRuntimeIsConnected(serverId);
  const client = useHostRuntimeClient(serverId);
  const { config, patchConfig } = useDaemonConfig(serverId);
  const [request, setRequest] = useState<AddRequest | null>(null);
  const add = useCallback((draft: CliToolDraft) => setRequest(newAddRequest(draft)), []);
  const close = useCallback(() => setRequest(null), []);

  const write = async (draft: CliToolDraft) => {
    if (!online || !client || !config || !request) throw new Error("CLI profile unavailable");
    // Read again so a profile saved elsewhere since this page rendered is kept.
    const latest =
      (await client.getDaemonConfig()).config.terminalProfiles ?? DEFAULT_TERMINAL_PROFILES;
    const identical = latest.some(
      (profile) =>
        profile.name === draft.name && profile.command === draft.command && !profile.args?.length,
    );
    if (identical) return;
    // The request keeps one id, so a retry replaces its own earlier write.
    const added = { id: request.id, ...draft, args: [] };
    const next = latest.some((profile) => profile.id === added.id)
      ? latest.map((profile) => (profile.id === added.id ? added : profile))
      : [...latest, added];
    if (!(await patchConfig({ terminalProfiles: next })))
      throw new Error("CLI profile unavailable");
  };
  // The form captures its writer when it opens; call through to the current one.
  const writeRef = useRef(write);
  writeRef.current = write;
  const save = useCallback((draft: CliToolDraft) => writeRef.current(draft), []);

  return (
    <View style={styles.actions}>
      <FindCliButton serverId={serverId} onAdd={add} />
      {children}
      {request ? (
        <CliToolFormSheet key={request.id} initial={request.draft} onSave={save} onClose={close} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
}));
