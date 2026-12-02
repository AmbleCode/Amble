/** @vitest-environment jsdom */
import { StrictMode, type PropsWithChildren } from "react";
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { useWorkspaceDocumentTitle } from "./document-title";

afterEach(() => {
  cleanup();
  document.title = "Amble";
});

test.each(["README.md", "Loading...", "Workspace"])(
  "%s owns its active lifetime and returns to Amble on unmount",
  (title) => {
    document.title = "retired-project.md";
    const view = renderHook(() => useWorkspaceDocumentTitle(title));
    expect(document.title).toBe(title);
    view.unmount();
    expect(document.title).toBe("Amble");
  },
);

test("a changed selection retires the old label and restores the current one after focus returns", () => {
  const view = renderHook(({ active, title }) => useWorkspaceDocumentTitle(active ? title : null), {
    initialProps: { active: true, title: "first.md" },
  });
  view.rerender({ active: true, title: "second.md" });
  expect(document.title).toBe("second.md");
  view.rerender({ active: false, title: "second.md" });
  expect(document.title).toBe("Amble");
  document.title = "Settings";
  view.rerender({ active: false, title: "hidden-change.md" });
  expect(document.title).toBe("Settings");
  view.rerender({ active: true, title: "hidden-change.md" });
  expect(document.title).toBe("hidden-change.md");
  view.unmount();
  expect(document.title).toBe("Amble");
});

test.each(["first.md", "second.md"])(
  "older cleanup preserves a newer writer choosing %s",
  (nextTitle) => {
    const previous = renderHook(() => useWorkspaceDocumentTitle("first.md"));
    const current = renderHook(() => useWorkspaceDocumentTitle(nextTitle));
    previous.unmount();
    expect(document.title).toBe(nextTitle);
    current.unmount();
    expect(document.title).toBe("Amble");
  },
);

test("cleanup preserves a title assigned by a later destination outside the workspace owner", () => {
  const view = renderHook(() => useWorkspaceDocumentTitle("README.md"));
  document.title = "Settings";
  view.unmount();
  expect(document.title).toBe("Settings");
});

test("an empty retained slot leaves the current destination title alone", () => {
  document.title = "About Amble";
  const view = renderHook(() => useWorkspaceDocumentTitle(null));
  view.unmount();
  expect(document.title).toBe("About Amble");
});

test("StrictMode setup/cleanup and a normalized DOM title retain the same lifecycle", () => {
  const wrapper = ({ children }: PropsWithChildren) => <StrictMode>{children}</StrictMode>;
  const view = renderHook(() => useWorkspaceDocumentTitle("README   file.md"), { wrapper });
  expect(document.title).toMatch(/README\s+file\.md/);
  view.unmount();
  expect(document.title).toBe("Amble");
});
