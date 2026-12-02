import { afterEach, describe, expect, it, vi } from "vitest";

import { ClientPreviewDiagnostics } from "./diagnostics.js";

afterEach(() => vi.restoreAllMocks());

describe("ClientPreviewDiagnostics", () => {
  it("keeps a bounded defensive copy of structured phone evidence", () => {
    vi.spyOn(Date, "now").mockReturnValue(50);
    const diagnostics = new ClientPreviewDiagnostics(2);
    const make = (line: number) => ({
      target: { workspaceId: "workspace", scriptName: "web" },
      deviceKind: "remote-developer" as const,
      entry: {
        occurredAt: line,
        source: "generated-app" as const,
        level: "error" as const,
        code: "GENERATED_APP_CONSOLE_ERROR" as const,
        line,
      },
    });
    diagnostics.record(make(1));
    diagnostics.record(make(2));
    diagnostics.record(make(3));
    const snapshot = diagnostics.list();
    expect(snapshot.map((record) => record.entry.line)).toEqual([2, 3]);
    snapshot[0]!.entry.line = 99;
    expect(diagnostics.list()[0]!.entry.line).toBe(2);
  });
});
