import { useEffect, useState } from "react";
import {
  AgentArtifactThumbnail,
  ArtifactThumbnailFallback,
  type AgentArtifactItem,
} from "@/features/agent-session/agent-artifacts";
import { useSessionStore } from "@/stores/session-store";
import { resolveLibraryArtifact } from "./resolve";
import type { LibraryArtifact } from "./model";

function SavedScreenshotThumbnail({ entry }: { entry: LibraryArtifact }) {
  const client = useSessionStore((state) => state.sessions[entry.serverId]?.client ?? null);
  const [state, setState] = useState<
    { status: "loading" | "error" } | { status: "ready"; artifact: AgentArtifactItem }
  >({ status: "loading" });
  useEffect(() => {
    let active = true;
    void resolveLibraryArtifact(
      { serverId: entry.serverId, serverName: entry.serverName, client },
      entry,
    ).then(
      (artifact) => {
        if (active) setState({ status: "ready", artifact });
        return undefined;
      },
      () => {
        if (active) setState({ status: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [entry, client]);
  return state.status === "ready" ? (
    <AgentArtifactThumbnail serverId={entry.serverId} artifact={state.artifact} />
  ) : (
    <ArtifactThumbnailFallback label={entry.artifact.label} loading={state.status === "loading"} />
  );
}

export function LibraryArtifactThumbnail({ entry }: { entry: LibraryArtifact }) {
  return entry.artifact.kind === "screenshot" ? (
    <SavedScreenshotThumbnail entry={entry} />
  ) : (
    <AgentArtifactThumbnail serverId={entry.serverId} artifact={entry.artifact} />
  );
}
