import { PreviewTargetSchema } from "@getpaseo/protocol/preview-target";
import type {
  HostedPreviewTransportFactory,
  HostedPreviewSession,
} from "../../../../app/src/features/app-development/app-preview/contracts/index";
import {
  STUDIO_LOCAL_AUTHORITY_PATH,
  STUDIO_LOCAL_CHANNEL_PATH,
  StudioLocalReadySchema,
  type StudioLocalIdentity,
} from "@getpaseo/protocol/studio-local-preview";
import type { SelectedStudioConnection } from "../../studio-connection/index";
import { assertLocalStudioTarget } from "../../studio-connection/local-transport/index";
import { openStudioLocalChannel, readStudioLocalReply } from "./channel";

export interface StudioLocalOwnerSessionDependencies {
  selected: Readonly<Extract<SelectedStudioConnection, { kind: "local" }>>;
  identity: StudioLocalIdentity;
  isCurrent(): boolean;
  /** Exact selected home/listen reader supplied by the parent; no activation-time reads. */
  readProof(
    selected: Readonly<Extract<SelectedStudioConnection, { kind: "local" }>>,
  ): string | undefined | Promise<string | undefined>;
  createHostedTransport: HostedPreviewTransportFactory;
  persistentFrames?: boolean;
}

/** Real HostedPreviewSession, over proof/target/pin authenticated IPC. Password/paired excluded. */
export function createStudioLocalOwnerSessionFactory(deps: StudioLocalOwnerSessionDependencies) {
  const selected = Object.freeze({ ...deps.selected });
  const identity = Object.freeze({ ...deps.identity });
  return async (input: {
    serverId: string;
    target: { workspaceId: string; scriptName: string };
    signal: AbortSignal;
  }): Promise<HostedPreviewSession> => {
    if (
      selected.kind !== "local" ||
      input.serverId !== identity.serverId ||
      !deps.isCurrent() ||
      input.signal.aborted
    )
      throw new Error("PREVIEW_ACCESS_DENIED");
    try {
      assertLocalStudioTarget(selected);
    } catch {
      throw new Error("PREVIEW_ACCESS_DENIED");
    }
    const target = PreviewTargetSchema.parse(input.target);
    const controller = new AbortController();
    const abort = () => controller.abort();
    input.signal.addEventListener("abort", abort, { once: true });
    const channels = new Set<Awaited<ReturnType<typeof openStudioLocalChannel>>>();
    let anchor: Awaited<ReturnType<typeof openStudioLocalChannel>> | undefined;
    let session: HostedPreviewSession | undefined;
    const openChannel = async (
      path: typeof STUDIO_LOCAL_AUTHORITY_PATH | typeof STUDIO_LOCAL_CHANNEL_PATH,
      signal?: AbortSignal,
    ) => {
      if (!deps.isCurrent() || controller.signal.aborted || signal?.aborted)
        throw new Error("PREVIEW_ACCESS_REVOKED");
      const proof = await deps.readProof(selected);
      if (!proof || !deps.isCurrent() || controller.signal.aborted)
        throw new Error("PREVIEW_ACCESS_DENIED");
      const channel = await openStudioLocalChannel({
        selected,
        identity,
        target,
        path,
        proof,
        signal: signal ?? controller.signal,
      });
      if (!deps.isCurrent() || controller.signal.aborted) {
        channel.close();
        throw new Error("PREVIEW_ACCESS_REVOKED");
      }
      channels.add(channel);
      channel.closed(() => channels.delete(channel));
      return channel;
    };
    const cleanup = () => {
      controller.abort();
      input.signal.removeEventListener("abort", abort);
      for (const channel of channels) channel.close();
      channels.clear();
    };
    try {
      anchor = await openChannel(STUDIO_LOCAL_AUTHORITY_PATH);
      anchor.closed(() => {
        cleanup();
      });
      const ready = StudioLocalReadySchema.parse(await readStudioLocalReply(anchor));
      if (
        ready.offer.serverId !== identity.serverId ||
        ready.offer.daemonPublicKeyB64 !== identity.daemonPublicKeyB64
      )
        throw new Error("PREVIEW_ACCESS_DENIED");
      const transport = deps.createHostedTransport({
        openChannel: async (offer, signal) => {
          if (
            offer.serverId !== identity.serverId ||
            offer.daemonPublicKeyB64 !== identity.daemonPublicKeyB64
          )
            throw new Error("PREVIEW_ACCESS_DENIED");
          return openChannel(STUDIO_LOCAL_CHANNEL_PATH, signal);
        },
        exchange: readStudioLocalReply,
      });
      session = await transport.open(
        { offer: ready.offer, credential: ready.credential },
        target,
        controller.signal,
        { persistentFrames: deps.persistentFrames === true },
      );
      if (controller.signal.aborted || !deps.isCurrent()) throw new Error("PREVIEW_ACCESS_REVOKED");
      const close = session.close.bind(session);
      let closing: Promise<void> | undefined;
      return {
        ...session,
        close: () => {
          closing ??= (async () => {
            try {
              await close();
            } finally {
              cleanup();
            }
          })();
          return closing;
        },
      };
    } catch (error) {
      await session?.close().catch(() => {});
      cleanup();
      throw error instanceof Error && /^PREVIEW_[A-Z_]+$/.test(error.message)
        ? error
        : new Error("PREVIEW_ACCESS_UNAVAILABLE");
    }
  };
}
export { openStudioLocalChannel, readStudioLocalReply } from "./channel";
export type { LocalPreviewByteChannel } from "./channel";
