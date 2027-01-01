/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import data from "./published-tools.json";

vi.mock("react-i18next", async () => {
  const { connectorsResources: resources } = await import("@/i18n/resources/connectors");
  return {
    useTranslation: () => ({
      t: (key: string, values: Record<string, unknown> = {}) => {
        const template = (resources.en as Record<string, string>)[key.slice("connectors.".length)];
        if (template === undefined) throw new Error(`Missing copy for ${key}`);
        return template.replace(/\{\{(\w+)\}\}/gu, (match, name: string) =>
          values[name] === undefined ? match : String(values[name]),
        );
      },
    }),
  };
});
vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: () => ({}) },
  withUnistyles: (Component: unknown) => Component,
  useUnistyles: () => ({ rt: { breakpoint: "lg" } }),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: { children: React.ReactNode; onPress(): void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));

import { publishedTools } from "./published-tools";
import { AppToolNames } from "./tool-preview";

afterEach(cleanup);

describe("an app's tool names before it is connected", () => {
  it("names the tools from the vendor's documentation and folds a long list", () => {
    const list = publishedTools("canny");
    if (!list) throw new Error("no list for canny");
    render(<AppToolNames connectorId="canny" name="Canny" />);
    expect(screen.getByText(/From Canny's published documentation/)).toBeTruthy();
    expect(screen.getByTestId(`tool-name-${list.tools[0].name}`)).toBeTruthy();
    expect(screen.queryByTestId(`tool-name-${list.tools[6].name}`)).toBeNull();
    fireEvent.click(screen.getByText(`Show all ${list.tools.length}`));
    expect(screen.getByTestId(`tool-name-${list.tools[6].name}`)).toBeTruthy();
    fireEvent.click(screen.getByText("Show fewer"));
    expect(screen.queryByTestId(`tool-name-${list.tools[6].name}`)).toBeNull();
  });

  it("says when the names come from the vendor's source code", () => {
    render(<AppToolNames connectorId="todoist" name="Todoist" />);
    expect(screen.getByText(/From Todoist's published source code/)).toBeTruthy();
    expect(screen.queryByText(/published documentation/)).toBeNull();
  });

  it("says so when no published list was found, and names none", () => {
    render(<AppToolNames connectorId="linear" name="Linear" />);
    expect(screen.getByText(/We found no published tool list for Linear/)).toBeTruthy();
    expect(screen.queryByTestId(/^tool-name-/)).toBeNull();
  });

  it("prefers the connected server's own list", () => {
    render(<AppToolNames connectorId="canny" name="Canny" liveTools={[{ name: "only_live" }]} />);
    expect(screen.getByTestId("tool-name-only_live")).toBeTruthy();
    expect(screen.queryByText(/published documentation/)).toBeNull();
  });

  it("holds only plain, unrepeated tool names with a source for each app", () => {
    for (const [id, app] of Object.entries(
      data.apps as Record<
        string,
        { live?: boolean; code?: boolean; licence?: string; url?: string; tools: string[][] }
      >,
    )) {
      const names = app.tools.map(([name]) => name);
      expect(names.length, id).toBeGreaterThan(0);
      expect(new Set(names).size, id).toBe(names.length);
      for (const name of names) expect(name, id).toMatch(/^[a-zA-Z0-9_.-]{1,100}$/);
      if (!app.live) expect(app.url, id).toMatch(/^https:\/\//);
      if (app.code) {
        expect(app.url, id).toMatch(/^https:\/\/github\.com\//);
        expect(app.licence, id).toBeTruthy();
      }
    }
  });
});
