import { useMemo } from "react";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { FileCheckpointHistory, type CheckpointBuffer } from "./history";

/** The host keeps checkpoints for text files up to this size. */
const MAX_CHECKPOINT_BYTES = 128 * 1024;

/** The open file's checkpoint history, on hosts that keep checkpoints. */
export function FileCheckpoints({
  serverId,
  workspaceId,
  path,
  size,
  buffer,
  refresh,
}: {
  serverId: string;
  workspaceId: string;
  path: string;
  size: number;
  buffer: CheckpointBuffer;
  refresh(): void;
}) {
  const client = useHostRuntimeClient(serverId);
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.workspaceFileCheckpoints === true,
  );
  const workspaceRoot = useSessionStore(
    (state) => state.sessions[serverId]?.workspaces.get(workspaceId)?.workspaceDirectory,
  );
  const target = useMemo(
    () => resolveFilePreviewReadTarget({ path, workspaceRoot }),
    [path, workspaceRoot],
  );
  if (!supported || !client || !target || size > MAX_CHECKPOINT_BYTES) return null;
  return (
    <FileCheckpointHistory
      key={`${target.cwd}:${target.path}`}
      client={client}
      cwd={target.cwd}
      path={target.path}
      buffer={buffer}
      refresh={refresh}
    />
  );
}
