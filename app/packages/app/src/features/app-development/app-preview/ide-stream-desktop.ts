import type { DesktopHostBridge } from "@/desktop/host";
import type { RemoteStudioBridge } from "./contracts";

type Invoke = NonNullable<NonNullable<DesktopHostBridge["extensions"]>["vscodiumRemote"]>;

/** Browsers hold their own pairing; the desktop app's lives in its main process. */
export function createDesktopIdeStreamBridge(invoke: Invoke): RemoteStudioBridge {
  const call = async <T>(input: Parameters<Invoke>[0]): Promise<T> => {
    const reply = await invoke(input);
    if (!reply.ok) throw new Error(reply.code);
    return reply.value as T;
  };
  return {
    async open({ serverId, target, viewport }) {
      const { viewerId } = await call<{ viewerId: string }>({
        action: "open",
        serverId,
        workspaceId: target.workspaceId,
        width: viewport?.width ?? 1280,
        height: viewport?.height ?? 720,
      });
      return { viewerId, url: "about:blank", partition: `amble-rendered-${viewerId}` };
    },
    close: ({ viewerId }) => call({ action: "close", viewerId }),
    state: ({ viewerId }) => call({ action: "state", viewerId }),
    renderedFrame: ({ viewerId }) => call({ action: "frame", viewerId }),
    renderedInput: ({ viewerId, event }) => call({ action: "input", viewerId, event }),
  };
}
