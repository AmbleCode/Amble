import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { failedReplyResources } from "@/i18n/resources/failed-reply";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { FailedReplyCard } from "./card";
import type { FailedReply, FailedReplyKind } from "./model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("React", React);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function show(failure: Partial<FailedReply>): void {
  act(() =>
    root.render(
      <KeyboardActionDispatcherProvider>
        <FailedReplyCard
          failure={{
            kind: "generic",
            provider: "codex",
            resetsAt: null,
            detail: "boom",
            ...failure,
          }}
          serverId={null}
          agentId="agent"
          itemId="row"
          readOnly={false}
        />
      </KeyboardActionDispatcherProvider>,
    ),
  );
}

const find = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const kinds = Object.keys(failedReplyResources.en.kind) as FailedReplyKind[];

describe("FailedReplyCard", () => {
  it.each(kinds)("says what failed and what to do for %s", (kind) => {
    show({ kind });
    const text = failedReplyResources.en.kind[kind];
    expect(find("failed-reply-title")?.textContent).toBe(text.title);
    expect(find("failed-reply-hint")?.textContent).toBe(text.body);
    expect(find("failed-reply-reset")).toBeNull();
    expect(i18n.exists(`failedReply.kind.${kind}.title`)).toBe(true);
  });

  it("shows when the limit resets, and asks to wait for it", () => {
    show({ kind: "limit", resetsAt: Date.now() + 3_600_000 });
    expect(find("failed-reply-reset")?.textContent).toMatch(/^Resets at .*\d/);
    expect(find("failed-reply-reset")?.textContent).toMatch(/ · (1h 0m|59m)$/);
  });

  it("drops a reset time that has passed", () => {
    show({ kind: "limit", resetsAt: Date.now() - 1000 });
    expect(find("failed-reply-reset")).toBeNull();
    expect(find("failed-reply-hint")?.textContent).toBe(failedReplyResources.en.kind.limit.body);
  });

  it("keeps the raw error folded until Details is pressed", () => {
    show({ detail: "unexpected status 418: short and stout" });
    expect(find("failed-reply-details")).toBeNull();
    expect(host.textContent).not.toContain("short and stout");
    act(() => find("failed-reply-details-toggle")!.click());
    expect(find("failed-reply-details")?.textContent).toContain(
      "error: unexpected status 418: short and stout",
    );
    expect(find("failed-reply-copy")).not.toBeNull();
  });

  it("still has Details when the provider gave no text", () => {
    show({ detail: "" });
    act(() => find("failed-reply-details-toggle")!.click());
    expect(find("failed-reply-details")?.textContent).toContain("provider: codex");
  });

  it.each(kinds)("offers Switch model only where it helps (%s)", (kind) => {
    show({ kind });
    expect(find("failed-reply-switch-model") !== null).toBe(
      !["budget", "too_long", "auth"].includes(kind),
    );
  });
});
