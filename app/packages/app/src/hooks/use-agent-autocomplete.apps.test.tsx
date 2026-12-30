/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectorAccountState, ConnectorRow } from "@getpaseo/protocol/connectors";
import { useAgentAutocomplete } from "./use-agent-autocomplete";

const host = vi.hoisted(() => ({
  connected: [] as string[],
  apps: [] as ConnectorRow[],
  queries: [] as (string | null)[],
}));

vi.mock("react-i18next", async () => {
  const { connectorsResources } = await import("@/i18n/resources/connectors");
  const t = (key: string) =>
    (connectorsResources.en as Record<string, string>)[key.replace("connectors.", "")] ?? key;
  return { useTranslation: () => ({ t }) };
});
vi.mock("@tanstack/react-query", () => ({
  keepPreviousData: undefined,
  useQuery: () => ({ data: [], isPending: false, isLoading: false, error: null }),
}));
vi.mock("@/agent-commands", () => ({
  useAutocompleteCommands: () => ({ commands: [], isLoading: false, isError: false }),
}));
vi.mock("@/stores/session-store", () => ({ useSessionStore: () => "" }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: [] }),
}));
vi.mock("@/plugins/plugin-list", () => ({
  pluginDisplayName: () => "",
  usePluginList: () => ({ data: [] }),
}));
vi.mock("@/client-slash-commands", () => ({ availableClientSlashCommands: () => [] }));
vi.mock("@/features/agent-session/bots/mentions", async () => ({
  ...(await import("@/features/agent-session/bots/mentions/tags")),
  useTagTargets: () => [],
}));
vi.mock("@/features/connections/connectors", async () => {
  const model = await import("@/features/connections/connectors/model");
  const mentions = await import("@/features/connections/connectors/app-mentions");
  return {
    ...model,
    ...mentions,
    useAppMentions: ({ query }: { query: string | null }) => {
      host.queries.push(query);
      return {
        matches: query === null ? [] : mentions.matchMentionApps(host.apps, query),
        connect: (id: string) => host.connected.push(id),
        sheet: null,
      };
    },
  };
});

function app(id: string, name: string, state: ConnectorAccountState): ConnectorRow {
  return {
    definition: {
      id,
      name,
      category: "Test",
      description: "An app.",
      docsUrl: "https://example.com/docs",
      source: "test",
      monogram: "T",
      availability: "general",
      authKinds: ["oauth2"],
      requiresOwnOAuthClient: false,
      scopes: [],
      endpoint: { kind: "mcp", transport: "http", url: "https://example.com/mcp" },
      apiKey: null,
      kindHints: ["read"],
    },
    account: {
      connectorId: id,
      state,
      verified: state === "connected",
      keySaved: false,
      managedServer: false,
    },
  };
}

function render(userInput: string, tagging = true) {
  const setUserInput = vi.fn();
  const view = renderHook(() =>
    useAgentAutocomplete({
      userInput,
      cursorIndex: userInput.length,
      setUserInput,
      serverId: "host",
      agentId: "agent",
      tagging,
    }),
  );
  return { ...view, setUserInput };
}

beforeEach(() => {
  host.connected = [];
  host.queries = [];
  host.apps = [
    app("gmail", "Gmail", "not-connected"),
    app("github", "GitHub", "needs-sign-in"),
    app("google-drive", "Google Drive", "connected"),
  ];
});

// Unmounting clears the hook's debounce timer before the test environment goes away.
afterEach(cleanup);

describe("apps after @", () => {
  it("lists a matching app with its state and action", () => {
    const { result } = render("ask @gm");
    expect(result.current.isVisible).toBe(true);
    expect(result.current.options).toMatchObject([
      { label: "@Gmail", description: "Not connected", tag: "Connect" },
    ]);
  });

  it("connects through the app's sheet and leaves the draft alone", () => {
    const { result, setUserInput } = render("@gith");
    expect(result.current.options[0]).toMatchObject({
      description: "Needs sign-in",
      tag: "Sign in again",
    });
    act(() => result.current.onSelectOption(result.current.options[0]!));
    expect(host.connected).toEqual(["github"]);
    expect(setUserInput).not.toHaveBeenCalled();
  });

  it("only mentions a connected app, as text", () => {
    const { result, setUserInput } = render("open @google dr");
    expect(result.current.options[0]).toMatchObject({ description: "Connected", tag: undefined });
    act(() => result.current.onSelectOption(result.current.options[0]!));
    expect(setUserInput).toHaveBeenCalledWith("open @Google Drive ");
    expect(host.connected).toEqual([]);
  });

  it("offers nothing where the composer does not tag, or inside an email address", () => {
    expect(render("@gmail", false).result.current.options).toEqual([]);
    expect(render("me@gmail").result.current.options).toEqual([]);
    expect(host.queries.every((query) => query === null)).toBe(true);
  });
});
