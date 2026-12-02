import type { SongConnectionsResult } from "@getpaseo/protocol/song-connections";

/** A held action's approval-answer fields are dropped for a client that has not advertised them. */
function withoutApprovalAnswers(result: SongConnectionsResult): SongConnectionsResult {
  if (result.type === "snapshot") {
    const { standing: _standing, ...snapshot } = result.snapshot;
    return { ...result, snapshot };
  }
  if (result.type !== "action") return result;
  const { kind: _kind, answers: _answers, standing: _standing, ...action } = result.action;
  return { ...result, action };
}

/**
 * Keep the previous strict Connections response shape until a peer opts in: V2 fields for a client
 * without `songConnectionsV2`, approval-answer fields (ADR-0171, ADR-0173) for one without `songApprovalAnswers`.
 */
export function legacyBotsConnectionsResult(
  full: SongConnectionsResult,
  support: { v2: boolean; approvalAnswers: boolean },
): SongConnectionsResult {
  const result = support.approvalAnswers ? full : withoutApprovalAnswers(full);
  if (support.v2) return result;
  return legacyV2Result(result);
}

function legacyV2Result(result: SongConnectionsResult): SongConnectionsResult {
  if (result.type === "catalog") {
    const { resources: _resources, ...catalog } = result.catalog;
    return { ...result, catalog };
  }
  if (result.type === "snapshot")
    return {
      ...result,
      snapshot: {
        ...result.snapshot,
        servers: result.snapshot.servers.map(
          ({ capabilities: _capabilities, resourceCount: _resourceCount, ...server }) => server,
        ),
      },
    };
  if (result.type === "action") {
    const { resourceUri: _uri, monitorEffect: _effect, ...action } = result.action;
    if (!action.result) return { ...result, action };
    const { incomplete: _incomplete, contentKinds: _kinds, ...content } = action.result;
    // Omitted structured/non-text data remains explicitly incomplete to older readers.
    return {
      ...result,
      action: {
        ...action,
        result: { ...content, truncated: content.truncated || action.result.incomplete === true },
      },
    };
  }
  if (result.type === "monitor-source") throw new Error("SONG_CONNECTIONS_UNSUPPORTED");
  return result;
}
