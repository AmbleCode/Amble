import type { PreviewDiagnosticEntry } from "@getpaseo/protocol/client-preview";

export interface ClientPreviewDiagnosticRecord {
  receivedAt: number;
  target: { workspaceId: string; scriptName: string };
  deviceKind: "app-viewer" | "remote-developer";
  entry: PreviewDiagnosticEntry;
}

/** Process-local evidence only. The daemon log remains the durable diagnostic source. */
export class ClientPreviewDiagnostics {
  private readonly records: ClientPreviewDiagnosticRecord[] = [];

  constructor(private readonly limit = 128) {}

  record(input: Omit<ClientPreviewDiagnosticRecord, "receivedAt">): void {
    this.records.push({ receivedAt: Date.now(), ...input });
    if (this.records.length > this.limit) this.records.splice(0, this.records.length - this.limit);
  }

  list(): ClientPreviewDiagnosticRecord[] {
    return this.records.map((record) => ({
      ...record,
      target: { ...record.target },
      entry: { ...record.entry },
    }));
  }
}
