import { useEffect, useMemo, useState } from "react";
import type { DaemonClient, FileReadResult } from "@getpaseo/client/internal/daemon-client";
import { resolveFilePreviewReadTarget } from "@/file-explorer/preview-target";
import { useHosts, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { buildDownloadUrl, resolveDaemonDownloadTarget } from "@/stores/download-store";
import type { HostProfile } from "@/types/host-connection";
import {
  classifyUploadPreview,
  isArtifactUnavailableError,
  uploadPreviewNeedsBytes,
  uploadPreviewRpcMaxBytes,
  type UploadPreviewKind,
} from "./upload-preview";
import {
  loadUploadPreviewSource,
  saveUploadPreviewBytes,
  releaseUploadPreviewSource,
  type UploadPreviewSource,
} from "./upload-preview-source";
import { requestArtifactDownloadToken, type DownloadableArtifact } from "./download";
import { isWorkspaceArtifact } from "./projection";
import {
  getCachedUploadPreview,
  getInFlightUploadPreview,
  setCachedUploadPreview,
  settleInFlightUploadPreview,
  trackInFlightUploadPreview,
} from "./preview-cache";

export type UploadPreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; source: UploadPreviewSource }
  | { status: "unavailable" }
  | { status: "error"; message: string };

interface PreviewLoadInput {
  maxBytesLimit?: number;
  client: DaemonClient;
  daemonProfile: HostProfile | undefined;
  routeType: "directTcp" | "relay" | undefined;
  routeEndpoint: string | undefined;
  artifact: DownloadableArtifact;
  kind: UploadPreviewKind;
  mimeType: string;
  fileName: string;
}

function boundedPreviewBytes(kind: UploadPreviewKind, limit?: number): number | null {
  const maximum = uploadPreviewRpcMaxBytes(kind);
  return maximum === null ? null : Math.min(maximum, limit ?? maximum);
}

type DocumentPreviewKind = "spreadsheet" | "pdf" | "document";
function isDocumentPreviewKind(kind: string): kind is DocumentPreviewKind {
  return kind === "spreadsheet" || kind === "pdf" || kind === "document";
}
function isDocumentSource(
  source: UploadPreviewSource,
): source is Extract<UploadPreviewSource, { kind: DocumentPreviewKind }> {
  return isDocumentPreviewKind(source.kind);
}
function documentSource(
  kind: DocumentPreviewKind,
  file: FileReadResult,
  maxBytes: number,
): UploadPreviewSource {
  if (file.size > maxBytes || file.bytes.byteLength > maxBytes)
    throw new Error("File is too large to display");
  const codes = {
    pdf: "PDF_BYTES_UNAVAILABLE",
    spreadsheet: "SPREADSHEET_BYTES_UNAVAILABLE",
    document: "FILE_READER_BYTES_UNAVAILABLE",
  };
  if (file.bytes.byteLength !== file.size) throw new Error(codes[kind]);
  return { kind, bytes: file.bytes };
}

async function loadPreviewSource(input: PreviewLoadInput): Promise<UploadPreviewSource> {
  const { client, daemonProfile, routeType, routeEndpoint, artifact, kind, mimeType, fileName } =
    input;
  // The token request is also the authorization check: it keeps the workspace or
  // uploads-root scoping in the loop before any bytes move.
  const payload = await requestArtifactDownloadToken(client, artifact);
  if (payload.error || !payload.token) {
    throw new Error(payload.error ?? "No download token");
  }

  // A paired LAN/overlay route is directTcp too, but its encrypted session listener
  // does not serve /api/files/download. Read bounded previews over the authorized
  // session on every route, just like chat images, instead of guessing an HTTP server.
  const maxBytes = boundedPreviewBytes(kind, input.maxBytesLimit);
  if (maxBytes !== null) {
    const readTarget = resolveFilePreviewReadTarget({
      path: artifact.path,
      workspaceRoot: isWorkspaceArtifact(artifact) ? artifact.cwd : undefined,
    });
    if (!readTarget) {
      throw new Error("The host address is unavailable.");
    }
    const file = await client.readFile(readTarget.cwd, readTarget.path, undefined, maxBytes);
    if (isDocumentPreviewKind(kind)) return documentSource(kind, file, maxBytes);
    return await saveUploadPreviewBytes({
      bytes: file.bytes,
      mimeType: file.mime || mimeType,
      fileName,
    });
  }

  // Streaming media retains its direct HTTP path and never enters a single-shot read.
  // An omitted endpoint makes the resolver choose a saved address, so require the live one.
  const target =
    routeType === "directTcp" && routeEndpoint
      ? resolveDaemonDownloadTarget(daemonProfile, routeEndpoint)
      : null;
  if (target?.baseUrl) {
    const url = buildDownloadUrl(target.baseUrl, payload.token, null);
    return await loadUploadPreviewSource({
      url,
      authHeader: target.authHeader,
      mimeType: payload.mimeType ?? mimeType,
      fileName: payload.fileName ?? fileName,
    });
  }

  throw new Error("Connect directly to the host to preview this file.");
}

/**
 * Resolves one artifact through its host download-token path and prepares it for
 * the viewer. The bytes are only fetched for kinds the surface can present, and a
 * resolved preview is shared by every mounted surface for the same artifact.
 */
export function useUploadPreview(input: {
  serverId: string;
  artifact: DownloadableArtifact;
  enabled: boolean;
  cache?: boolean;
  maxBytesLimit?: number;
}): UploadPreviewState {
  const { serverId, artifact, enabled, maxBytesLimit } = input;
  const connected = useHostRuntimeIsConnected(serverId);
  const cacheRequested = (input.cache ?? true) && maxBytesLimit === undefined;
  const { path: uploadPath, mimeType, label: fileName } = artifact;
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const hosts = useHosts();
  const daemonProfile = useMemo(
    () => hosts.find((host) => host.serverId === serverId),
    [hosts, serverId],
  );
  // Streaming media uses the live route; bounded image/text previews use the session.
  const route = client?.getConnectionRoute();
  const routeType = route?.type;
  const routeEndpoint = route?.endpoint;
  const [state, setState] = useState<UploadPreviewState>({ status: "idle" });
  // The viewer now has a native video surface, so shared videos download their bytes on
  // every platform instead of staying metadata-only.
  const previewKind = classifyUploadPreview(mimeType, fileName);
  const needsBytes = uploadPreviewNeedsBytes(previewKind, {
    canPlayVideo: true,
  });
  const cacheKey = `${serverId}:${artifact.kind}:${artifact.id}:${String(artifact.capturedAt ?? "")}`;
  const retainedDocument = isDocumentPreviewKind(previewKind);
  // Each document owns pending reads as well as bytes. A reconnect must never
  // reuse a request authorized on a previous connection.
  const cache = cacheRequested && !retainedDocument;

  useEffect(() => {
    if (cache || state.status !== "ready") return undefined;
    return () => releaseUploadPreviewSource(state.source);
  }, [cache, state]);

  useEffect(() => {
    // A retained document tab owns its bytes while hidden; reactivation still asks
    // the host again. Disconnection and any refused refresh remove the preview.
    if (!enabled && connected && client && needsBytes && retainedDocument) return undefined;
    if (!enabled || !connected || !needsBytes || !uploadPath || !client) {
      setState({ status: "idle" });
      return undefined;
    }
    const cached = cache ? getCachedUploadPreview(cacheKey) : null;
    if (cached) {
      setState({ status: "ready", source: cached });
      return undefined;
    }
    let cancelled = false;
    setState((previous) =>
      retainedDocument && previous.status === "ready" ? previous : { status: "loading" },
    );
    void (async () => {
      try {
        const shared =
          (cache ? getInFlightUploadPreview(cacheKey) : null) ??
          (() => {
            const pending = loadPreviewSource({
              maxBytesLimit,
              client,
              daemonProfile,
              routeType,
              routeEndpoint,
              artifact,
              kind: previewKind,
              mimeType,
              fileName,
            });
            if (cache) {
              trackInFlightUploadPreview(cacheKey, pending);
              const settle = () => settleInFlightUploadPreview(cacheKey, pending);
              void pending.then(settle, settle);
            }
            return pending;
          })();
        const source = await shared;
        if (cancelled && !cache) {
          releaseUploadPreviewSource(source);
          return;
        }
        // Document bytes live only in the open viewer; reopening reauthorizes the read.
        if (cache && !isDocumentSource(source)) {
          setCachedUploadPreview(cacheKey, source);
        }
        if (!cancelled) {
          setState((previous) =>
            isDocumentSource(source) &&
            previous.status === "ready" &&
            isDocumentSource(previous.source) &&
            previous.source.kind === source.kind &&
            equalDocumentBytes(previous.source.bytes, source.bytes)
              ? previous
              : { status: "ready", source },
          );
        }
      } catch (error) {
        if (!cancelled) {
          if (isArtifactUnavailableError(error)) {
            setState({ status: "unavailable" });
          } else {
            setState({
              status: "error",
              message: error instanceof Error ? error.message : "Could not load this file.",
            });
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    artifact,
    cache,
    cacheKey,
    client,
    connected,
    daemonProfile,
    enabled,
    fileName,
    mimeType,
    maxBytesLimit,
    needsBytes,
    previewKind,
    retainedDocument,
    routeEndpoint,
    routeType,
    uploadPath,
  ]);

  return state;
}

function equalDocumentBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left === right) return true;
  if (left.byteLength !== right.byteLength) return false;
  for (let i = 0; i < left.byteLength; i += 1) if (left[i] !== right[i]) return false;
  return true;
}
