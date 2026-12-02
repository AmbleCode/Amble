export interface VoiceCallReceipt {
  id: string;
  agentId: string;
  workspaceId: string | null;
  startedAt: number;
  endedAt: number | null;
  status: "started" | "ended" | "interrupted";
}

export interface VoiceReceiptAuthorityPorts {
  allowed(): boolean;
  scope(agentId: string): { workspaceId: string | null; ownerKey: string } | null;
  storedActive(agentId: string): Promise<boolean>;
  workspaceCurrent(workspaceId: string): Promise<boolean>;
  agentAllowed(agentId: string): Promise<boolean>;
}

export function createVoiceReceiptAuthority(ports: VoiceReceiptAuthorityPorts) {
  return async (receipt: VoiceCallReceipt): Promise<boolean> => {
    if (!ports.allowed()) return false;
    const original = ports.scope(receipt.agentId);
    if (!original || original.workspaceId !== receipt.workspaceId) return false;
    if (!(await ports.storedActive(receipt.agentId)) || !ports.allowed()) return false;
    if (receipt.workspaceId && !(await ports.workspaceCurrent(receipt.workspaceId))) return false;
    if (!(await ports.agentAllowed(receipt.agentId))) return false;
    const latest = ports.scope(receipt.agentId);
    return (
      ports.allowed() &&
      !!latest &&
      latest.workspaceId === original.workspaceId &&
      latest.ownerKey === original.ownerKey
    );
  };
}

export interface VoiceReceiptWriterPorts {
  /** Rechecks the original conversation and current device/project authority, including during teardown. */
  authorize(receipt: VoiceCallReceipt): Promise<boolean>;
  read(agentId: string): Promise<ReadonlyArray<{ item: { type: string; message?: string } }>>;
  append(
    agentId: string,
    item: { type: "notification"; level: "info" | "warning"; message: string },
  ): Promise<unknown>;
}

/** Host-observed metadata only. The canonical conversation already owns the transcript. */
export function createVoiceReceiptWriter(ports: VoiceReceiptWriterPorts) {
  let tail: Promise<unknown> = Promise.resolve();
  return (input: VoiceCallReceipt): Promise<void> => {
    const receipt = { ...input };
    const operation = tail.then(async () => {
      if (
        !/^[a-zA-Z0-9-]{1,160}$/.test(receipt.id) ||
        !receipt.agentId ||
        !Number.isSafeInteger(receipt.startedAt) ||
        receipt.startedAt < 0 ||
        !["started", "ended", "interrupted"].includes(receipt.status) ||
        (receipt.status === "started"
          ? receipt.endedAt !== null
          : !Number.isSafeInteger(receipt.endedAt) || receipt.endedAt! < receipt.startedAt)
      )
        throw new Error("VOICE_RECEIPT_INVALID");
      const started = new Date(receipt.startedAt).toISOString();
      const ended = receipt.endedAt === null ? null : new Date(receipt.endedAt).toISOString();
      const marker = `[voice-call:${receipt.id}:${receipt.status}]`;
      const message =
        receipt.status === "started"
          ? `Voice call started ${started}. Transcript: this conversation. ${marker}`
          : `Voice call ${receipt.status} ${ended}; started ${started}; duration ${Math.floor((receipt.endedAt! - receipt.startedAt) / 1000)}s. Transcript: this conversation. ${marker}`;
      if (!(await ports.authorize(receipt))) throw new Error("VOICE_RECEIPT_DENIED");
      const rows = await ports.read(receipt.agentId);
      if (!(await ports.authorize(receipt))) throw new Error("VOICE_RECEIPT_DENIED");
      const previous = rows.find(
        (row) => row.item.type === "notification" && row.item.message?.endsWith(marker),
      );
      if (previous) {
        if (previous.item.message !== message) throw new Error("VOICE_RECEIPT_CONFLICT");
        return undefined;
      }
      await ports.append(receipt.agentId, {
        type: "notification",
        level: receipt.status === "interrupted" ? "warning" : "info",
        message,
      });
      return undefined;
    });
    tail = operation.catch(() => undefined);
    return operation;
  };
}
