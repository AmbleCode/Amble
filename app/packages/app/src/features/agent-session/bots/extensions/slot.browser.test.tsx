/* eslint-disable react-perf/jsx-no-new-function-as-prop, react-perf/jsx-no-new-object-as-prop -- Fixtures replace props to exercise lifecycle transitions. */
import { act, lazy, useEffect } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ChordsContributionRegistry } from "./registry";
import { useChordsHost } from "./bridge";
import { ChordsExtensionSlot, useChordsThemeOverrides, type ChordsExtensionScope } from "./slot";

afterEach(cleanup);
const owner = { serverId: "computer", pluginId: "test" };
function scope(registry: ChordsContributionRegistry): ChordsExtensionScope {
  return {
    registry,
    access: "allowed",
    visible: true,
    serverId: "computer",
    selection: {
      bot: { id: "bot", name: "Bot" },
      space: { id: "space", name: "Space" },
      page: { id: "page", title: "Page" },
    },
  };
}

test("quick actions only fill the selected bot's live draft and reject retained callbacks", () => {
  const registry = new ChordsContributionRegistry();
  registry.register(owner, {
    kind: "quick-action",
    id: "plan",
    label: "Plan",
    icon: "List",
    promptDraft: "Draft only",
  });
  const fillDraft = vi.fn();
  let activate!: () => void;
  const props = scope(registry);
  const view = render(
    <ChordsExtensionSlot
      {...props}
      slot="quick-actions"
      fillDraft={fillDraft}
      render={(action) => {
        activate = action.activate;
        return (
          <button type="button" onClick={action.activate}>
            {action.contribution.label}
          </button>
        );
      }}
    />,
  );
  fireEvent.click(view.getByText("Plan"));
  expect(fillDraft).toHaveBeenCalledExactlyOnceWith("Draft only");
  const stale = activate;
  view.rerender(
    <ChordsExtensionSlot
      {...props}
      visible={false}
      slot="quick-actions"
      fillDraft={fillDraft}
      render={() => null}
    />,
  );
  stale();
  view.rerender(
    <ChordsExtensionSlot
      {...props}
      slot="quick-actions"
      fillDraft={fillDraft}
      render={() => null}
    />,
  );
  stale();
  expect(fillDraft).toHaveBeenCalledTimes(1);
});

test("access denial and other computers never mount plugin content; hidden screens dispose effects", () => {
  const registry = new ChordsContributionRegistry();
  const mounted = vi.fn();
  const stopped = vi.fn();
  function Settings() {
    useEffect(() => {
      mounted();
      return stopped;
    }, []);
    const host = useChordsHost();
    return <span>{JSON.stringify(host)}</span>;
  }
  registry.register(owner, {
    kind: "settings-section",
    id: "settings",
    label: "Settings",
    Component: Settings,
  });
  const props = scope(registry);
  const view = render(<ChordsExtensionSlot {...props} access="viewer" slot="settings" />);
  for (const access of ["loading", "unavailable", "viewer"] as const)
    view.rerender(<ChordsExtensionSlot {...props} access={access} slot="settings" />);
  view.rerender(<ChordsExtensionSlot {...props} serverId="other" slot="settings" />);
  expect(mounted).not.toHaveBeenCalled();
  // Structural typing can accept a larger page object; the hook must whitelist metadata.
  const pageWithContent = { id: "page", title: "Page", content: "PRIVATE BODY" };
  view.rerender(
    <ChordsExtensionSlot {...props} selection={{ page: pageWithContent }} slot="settings" />,
  );
  expect(view.container.textContent).toContain('"page":{"id":"page","title":"Page"}');
  expect(view.container.textContent).not.toContain("PRIVATE BODY");
  view.rerender(<ChordsExtensionSlot {...props} visible={false} slot="settings" />);
  expect(stopped).toHaveBeenCalledTimes(1);
  expect(view.container.textContent).toBe("");
});

test("one throwing component cannot break healthy contributions and reload recovers", async () => {
  const report = vi.fn();
  const registry = new ChordsContributionRegistry(report);
  const removeBroken = registry.register(owner, {
    kind: "settings-section",
    id: "broken",
    label: "Broken",
    Component: () => {
      throw new Error("private text");
    },
  });
  registry.register(
    { ...owner, pluginId: "healthy" },
    {
      kind: "settings-section",
      id: "healthy",
      label: "Healthy",
      Component: () => <span>Still here</span>,
    },
  );
  const view = render(<ChordsExtensionSlot {...scope(registry)} slot="settings" />);
  expect(view.getByText("Still here")).toBeTruthy();
  expect(view.container.textContent).not.toContain("private text");
  expect(report).toHaveBeenCalledWith("CHORDS_EXTENSION_FAILED", owner);
  await act(async () => {
    removeBroken();
    registry.register(owner, {
      kind: "settings-section",
      id: "broken",
      label: "Fixed",
      Component: () => <span>Recovered after reload</span>,
    });
  });
  expect(view.getByText("Recovered after reload")).toBeTruthy();
});

test("a suspended plugin does not hide a healthy sibling", () => {
  const registry = new ChordsContributionRegistry();
  const Waiting = lazy(() => new Promise<{ default: () => null }>(() => {}));
  registry.register(owner, {
    kind: "settings-section",
    id: "waiting",
    label: "Waiting",
    Component: Waiting,
  });
  registry.register(owner, {
    kind: "settings-section",
    id: "ready",
    label: "Ready",
    Component: () => <span>Healthy sibling</span>,
  });
  const view = render(<ChordsExtensionSlot {...scope(registry)} slot="settings" />);
  expect(view.getByText("Healthy sibling")).toBeTruthy();
});

test("panels only mount while selected; badges and editor blocks have scoped data actions", () => {
  const registry = new ChordsContributionRegistry();
  const mounted = vi.fn();
  const stopped = vi.fn();
  const select = vi.fn();
  const insert = vi.fn();
  function Panel() {
    useEffect(() => {
      mounted();
      return stopped;
    }, []);
    return <span>Panel body</span>;
  }
  registry.register(owner, {
    kind: "panel",
    id: "panel",
    label: "Extra tab",
    location: "page",
    icon: "Info",
    Component: Panel,
  });
  registry.register(owner, {
    kind: "badge",
    id: "badge",
    text: "Ready",
    location: "bot-row",
    icon: "Check",
    botId: "bot",
  });
  registry.register(owner, {
    kind: "editor-block",
    id: "block",
    label: "Meeting",
    icon: "FileText",
    command: "meeting",
    description: "Meeting notes",
    markdown: "## Meeting\n\n",
  });
  const props = scope(registry);
  const key = registry.getSnapshot().find((e) => e.contribution.kind === "panel")!.key;
  const renderTab = (a: { activate(): void }) => (
    <button type="button" onClick={a.activate}>
      Extra tab
    </button>
  );
  const view = render(
    <ChordsExtensionSlot
      {...props}
      slot="panels"
      location="page"
      selectedPanelKey={null}
      selectPanel={select}
      renderTab={renderTab}
    />,
  );
  expect(mounted).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Extra tab"));
  expect(select).toHaveBeenCalledWith(key);
  view.rerender(
    <ChordsExtensionSlot
      {...props}
      slot="panels"
      location="page"
      selectedPanelKey={key}
      selectPanel={select}
      renderTab={renderTab}
    />,
  );
  expect(view.getByText("Panel body")).toBeTruthy();
  view.rerender(
    <ChordsExtensionSlot
      {...props}
      slot="badges"
      location="bot-row"
      render={(badge) => <span>{badge.text}</span>}
    />,
  );
  expect(stopped).toHaveBeenCalledTimes(1);
  expect(view.getByText("Ready")).toBeTruthy();
  view.rerender(
    <ChordsExtensionSlot
      {...props}
      slot="editor-blocks"
      insertMarkdown={insert}
      render={(a) => (
        <button type="button" onClick={a.activate}>
          {a.contribution.label}
        </button>
      )}
    />,
  );
  fireEvent.click(view.getByText("Meeting"));
  expect(insert).toHaveBeenCalledWith("## Meeting\n\n");
});

test("exports receive only explicitly requested Markdown; hiding aborts and suppresses late results", async () => {
  const registry = new ChordsContributionRegistry();
  let finish!: (value: string) => void;
  let receivedSignal!: AbortSignal;
  const convert = vi.fn((_markdown: string, signal: AbortSignal) => {
    receivedSignal = signal;
    return new Promise<string>((resolve) => {
      finish = resolve;
    });
  });
  registry.register(owner, {
    kind: "export-format",
    id: "text",
    label: "Text",
    icon: "Download",
    extension: "txt",
    mimeType: "text/plain",
    convert,
  });
  const props = scope(registry);
  let exportPage!: () => Promise<unknown>;
  const getMarkdown = vi.fn(() => "# Current page");
  const renderFormat = (format: { convert(): Promise<unknown> }) => {
    exportPage = format.convert;
    return <span>Export</span>;
  };
  const view = render(
    <ChordsExtensionSlot
      {...props}
      slot="export-formats"
      getMarkdown={getMarkdown}
      render={renderFormat}
    />,
  );
  expect(getMarkdown).not.toHaveBeenCalled();
  expect(convert).not.toHaveBeenCalled();
  const pending = exportPage();
  expect(convert).toHaveBeenCalledWith("# Current page", receivedSignal);
  expect(await exportPage()).toBeNull(); // duplicate invocation stays with the first action
  view.rerender(
    <ChordsExtensionSlot
      {...props}
      visible={false}
      slot="export-formats"
      getMarkdown={getMarkdown}
      render={renderFormat}
    />,
  );
  expect(receivedSignal.aborted).toBe(true);
  view.rerender(
    <ChordsExtensionSlot
      {...props}
      slot="export-formats"
      getMarkdown={getMarkdown}
      render={renderFormat}
    />,
  );
  finish("late");
  expect(await pending).toBeNull();
});

test("successful conversions return file strings for the host and rejected conversions are isolated", async () => {
  const report = vi.fn();
  const registry = new ChordsContributionRegistry(report);
  registry.register(owner, {
    kind: "export-format",
    id: "good",
    label: "Good",
    icon: "Download",
    extension: "txt",
    mimeType: "text/plain",
    convert: (text) => `Converted ${text}`,
  });
  registry.register(owner, {
    kind: "export-format",
    id: "bad",
    label: "Bad",
    icon: "Download",
    extension: "txt",
    mimeType: "text/plain",
    convert: async () => {
      throw new Error("body");
    },
  });
  const actions = new Map<string, () => Promise<unknown>>();
  render(
    <ChordsExtensionSlot
      {...scope(registry)}
      slot="export-formats"
      getMarkdown={() => "source"}
      render={(format) => {
        actions.set(format.contribution.id, format.convert);
        return null;
      }}
    />,
  );
  expect(await actions.get("good")!()).toEqual({
    contents: "Converted source",
    extension: "txt",
    mimeType: "text/plain",
  });
  expect(await actions.get("bad")!()).toBeNull();
  expect(report).toHaveBeenCalledWith("CHORDS_EXTENSION_FAILED", owner);
  expect(await actions.get("good")!()).toEqual({
    contents: "Converted source",
    extension: "txt",
    mimeType: "text/plain",
  });
});

test("theme overrides merge deterministically within an admitted Bots scope", () => {
  const registry = new ChordsContributionRegistry();
  registry.register(owner, {
    kind: "theme",
    id: "first",
    order: 1,
    tokens: { background: "#111", "borderRadius.md": 8 },
  });
  registry.register(owner, {
    kind: "theme",
    id: "second",
    order: 2,
    tokens: { background: "#222" },
  });
  function Tokens(props: ChordsExtensionScope) {
    return <span>{JSON.stringify(useChordsThemeOverrides(props))}</span>;
  }
  const props = scope(registry);
  const view = render(<Tokens {...props} />);
  expect(view.container.textContent).toBe('{"background":"#222","borderRadius.md":8}');
  view.rerender(<Tokens {...props} access="viewer" />);
  expect(view.container.textContent).toBe("{}");
});
