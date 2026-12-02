import type { DaemonTransport } from "@getpaseo/client";
import type { HostConnectionInput } from "../contracts";
export {
  createStudioSelectionHub,
  createStudioAgentSelectionBridge,
  studioAgentConnection,
} from "./shared";
import {
  createStudioAdmittedTransport,
  secretKeyFor,
  type SavedStudioRoute,
  type StudioConnectionsService,
  type StudioOwnerOffer,
  type StudioSavedRoute,
} from "../studio-connections";

export type StudioHostSelection =
  | {
      kind: "daemon";
      input: HostConnectionInput;
      recordId?: string;
      readPassword?(): Promise<string | undefined>;
    }
  | {
      kind: "paired";
      recordId: string;
      serverId: string;
      offer: StudioOwnerOffer;
      createTransport(): DaemonTransport;
      readCredential(): Promise<string | undefined>;
      readRelayOffer?(): StudioSavedRoute["relayOffer"];
    };
export interface StudioHostChoice {
  id: string;
  label: string;
  detail: string;
}
export interface StudioHostChooserDependencies {
  hosts: StudioConnectionsService;
  isTrusted(): boolean;
  pick(items: StudioHostChoice[], signal?: AbortSignal): Promise<string | undefined>;
  chooseDaemon(signal?: AbortSignal): Promise<HostConnectionInput | undefined>;
  resolveLocal(home: string): Promise<HostConnectionInput>;
  readSecret(key: string): Promise<string | undefined>;
  pairingText(signal?: AbortSignal): Promise<string | undefined>;
  enroll(text: string, signal?: AbortSignal): Promise<SavedStudioRoute>;
  confirmForget(record: SavedStudioRoute): Promise<boolean>;
  onForget(id: string): void;
}
/** The chooser detail line for one saved record kind. */
function describeRecordKind(kind: SavedStudioRoute["kind"]): string {
  if (kind === "paired") return "Paired host · encrypted saved routes";
  if (kind === "local") return "Local host on this extension machine";
  return "Password host";
}

/** Native chooser; saved metadata never carries the credential used to admit its transport. */
export function createStudioHostChooser(deps: StudioHostChooserDependencies) {
  const requireTrusted = (signal?: AbortSignal) => {
    if (signal?.aborted) throw new Error("AMBLE_STUDIO_CONNECTION_DISPOSED");
    if (!deps.isTrusted()) throw new Error("AMBLE_STUDIO_CONNECTION_UNTRUSTED");
  };
  const select = async (
    record: SavedStudioRoute,
    signal?: AbortSignal,
  ): Promise<StudioHostSelection> => {
    requireTrusted(signal);
    if (record.kind === "local") {
      if (!record.localHome) throw new Error("AMBLE_STUDIO_CONNECTION_METADATA_INVALID");
      const input = await deps.resolveLocal(record.localHome);
      requireTrusted(signal);
      return { kind: "daemon", input, recordId: record.id };
    }
    if (record.kind === "password") {
      if (!record.url) throw new Error("AMBLE_STUDIO_CONNECTION_METADATA_INVALID");
      return {
        kind: "daemon",
        input: { url: record.url },
        recordId: record.id,
        readPassword: () => deps.readSecret(secretKeyFor(record.id)),
      };
    }
    if (!record.offer || !record.serverId)
      throw new Error("AMBLE_STUDIO_CONNECTION_METADATA_INVALID");
    return {
      kind: "paired",
      recordId: record.id,
      offer: record.offer,
      serverId: record.serverId,
      createTransport: () => createStudioAdmittedTransport(deps.hosts, record.id),
      readCredential: () => deps.readSecret(secretKeyFor(record.id)),
      readRelayOffer: () => deps.hosts.getPreviewRoute(record.id).relayOffer,
    };
  };
  return {
    async choose(signal?: AbortSignal): Promise<StudioHostSelection | undefined> {
      requireTrusted(signal);
      const saved = deps.hosts.list();
      const id = await deps.pick(
        [
          ...saved.map((record) => ({
            id: record.id,
            label: record.label,
            detail: describeRecordKind(record.kind),
          })),
          {
            id: "action:add",
            label: "Add a local or password host",
            detail: "Choose an existing host; connecting does not start it.",
          },
          {
            id: "action:pair",
            label: "Pair another Amble host",
            detail: "Use an owner invitation created by that host.",
          },
          ...(saved.length
            ? [
                {
                  id: "action:forget",
                  label: "Forget a saved connection",
                  detail: "Remove this editor's saved connection and credential.",
                },
              ]
            : []),
        ],
        signal,
      );
      if (!id) return;
      requireTrusted(signal);
      if (id === "action:forget") {
        const selected = await deps.pick(
          saved.map((record) => ({ id: record.id, label: record.label, detail: record.kind })),
          signal,
        );
        requireTrusted(signal);
        const record = saved.find((value) => value.id === selected);
        if (record && (await deps.confirmForget(record))) {
          requireTrusted(signal);
          deps.onForget(record.id);
          await deps.hosts.forget(record.id);
        }
        return;
      }
      if (id === "action:pair") {
        const text = await deps.pairingText(signal);
        if (!text) return;
        requireTrusted(signal);
        const record = await deps.enroll(text, signal);
        requireTrusted(signal);
        return select(record, signal);
      }
      if (id === "action:add") {
        const input = await deps.chooseDaemon(signal);
        if (!input) return;
        requireTrusted(signal);
        const record = input.local
          ? await deps.hosts.saveLocalHost({ home: input.local.home, label: "Local Amble host" })
          : await deps.hosts.savePasswordHost({
              url: input.url,
              password: input.password ?? "",
              label: new URL(input.url).host,
            });
        return select(record, signal);
      }
      const record = deps.hosts.get(id);
      if (!record) throw new Error("AMBLE_STUDIO_CONNECTION_NOT_FOUND");
      return select(record, signal);
    },
  };
}
