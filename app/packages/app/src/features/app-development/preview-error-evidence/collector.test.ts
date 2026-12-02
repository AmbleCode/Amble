import { describe, expect, it } from "vitest";
import { attachPreviewErrorEvidence, redactPreviewError } from "./collector";
import { getScopedPreviewErrorEvidence, type PreviewErrorScope } from "./store";
let sequence = 0;
function fixture() {
  const scope: PreviewErrorScope = {
    serverId: "computer",
    workspaceId: "workspace",
    browserId: `preview-${sequence++}`,
    cwd: "C:/approved/project",
  };
  const guest = new EventTarget();
  const state = {
    presented: true,
    url: "http://localhost:5173",
    privateRemote: false,
    projectBound: true,
  };
  const collector = attachPreviewErrorEvidence(
    guest,
    scope,
    () => state,
    () => 1000,
  );
  const emit = (message = "TypeError: Cannot read properties of undefined secret=abc", level = 3) =>
    guest.dispatchEvent(
      Object.assign(new Event("console-message"), {
        level,
        message,
        line: 27,
        sourceId: "C:/private/credentials.env",
      }),
    );
  return {
    scope,
    state,
    guest,
    collector,
    emit,
    evidence: () => getScopedPreviewErrorEvidence(scope),
  };
}
describe("scoped guest errors", () => {
  it("captures only guest errors with conservative credential/path redaction", () => {
    const f = fixture();
    f.emit("warning", 2);
    f.emit();
    expect(f.evidence().observations).toEqual([
      {
        observedAt: "1970-01-01T00:00:01.000Z",
        code: "PREVIEW_CONSOLE_ERROR_OBSERVED",
        message: "TypeError: Cannot read properties of a missing value. Details redacted.",
        line: 27,
      },
    ]);
    expect(JSON.stringify(f.evidence())).not.toMatch(/abc|credentials|approved/);
    f.collector.dispose();
  });
  it("bounds observations and counts discarded errors", () => {
    const f = fixture();
    for (let i = 0; i < 40; i++) f.emit();
    expect(f.evidence().observations).toHaveLength(20);
    expect(f.evidence().dropped).toBe(20);
    f.collector.dispose();
  });
  it("pauses hidden guests and preserves historical observations", () => {
    const f = fixture();
    f.emit();
    f.state.presented = false;
    f.collector.refresh();
    f.emit();
    expect(f.evidence().availability).toBe("paused");
    expect(f.evidence().observations).toHaveLength(1);
    f.state.presented = true;
    f.collector.refresh();
    f.emit();
    expect(f.evidence().observations).toHaveLength(2);
    f.collector.dispose();
  });
  it("denies remote/private/public guests and never reports health from absence", () => {
    const f = fixture();
    f.state.privateRemote = true;
    f.collector.refresh();
    f.emit();
    expect(f.evidence().availability).toBe("unavailable");
    expect(f.evidence().observations).toHaveLength(0);
    f.state.privateRemote = false;
    f.state.url = "https://public.example";
    f.emit();
    expect(f.evidence().availability).toBe("unavailable");
    expect(f.evidence().assessment).toBe("observed-errors-only");
    f.collector.dispose();
  });
  it("denies an unrelated local browser page", () => {
    const f = fixture();
    f.state.projectBound = false;
    f.collector.refresh();
    f.emit();
    expect(f.evidence().availability).toBe("unavailable");
    expect(f.evidence().observations).toHaveLength(0);
    f.collector.dispose();
  });
  it("isolates every computer/workspace/preview/project coordinate", () => {
    const f = fixture();
    f.emit();
    for (const changed of [
      { serverId: "other" },
      { workspaceId: "other" },
      { browserId: "other" },
      { cwd: "other" },
    ])
      expect(getScopedPreviewErrorEvidence({ ...f.scope, ...changed }).observations).toHaveLength(
        0,
      );
    f.collector.dispose();
  });
  it("disposes listeners and fences replaced owners", () => {
    const f = fixture();
    const replacement = attachPreviewErrorEvidence(f.guest, f.scope, () => f.state);
    f.collector.dispose();
    f.emit();
    expect(f.evidence().availability).toBe("available");
    expect(f.evidence().observations).toHaveLength(1);
    replacement.dispose();
    f.emit();
    expect(f.evidence().observations).toHaveLength(1);
    expect(f.evidence().availability).toBe("unavailable");
  });
  it("returns defensive evidence copies and safe unknown summaries", () => {
    const f = fixture();
    f.emit();
    const copy = f.evidence();
    copy.observations[0].message = "modified";
    expect(f.evidence().observations[0].message).not.toBe("modified");
    expect(redactPreviewError("sk-live-unlabelled-secret C:/host/private /home/user/private")).toBe(
      "Error: Console error observed. Details redacted.",
    );
    f.collector.dispose();
  });
});
