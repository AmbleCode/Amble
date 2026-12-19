/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({
  environment: [] as Array<{ access?: string; visible?: boolean }>,
  theme: [] as unknown[],
}));

vi.mock("./extensions/host", () => ({
  ChordsExtensionEnvironment: (props: {
    children?: React.ReactNode;
    access?: string;
    visible?: boolean;
  }) => {
    seen.environment.push({ access: props.access, visible: props.visible });
    return <div>{props.children}</div>;
  },
}));
vi.mock("./extensions/theme", () => ({
  ChordsTheme: (props: { children?: React.ReactNode; scope?: unknown }) => {
    seen.theme.push(props.scope);
    return <div>{props.children}</div>;
  },
}));
vi.mock("./kit/compat/uniwind", () => ({
  SharedScreenTheme: (props: { children?: React.ReactNode }) => (
    <div data-testid="shared-screen-theme">{props.children}</div>
  ),
}));

import { BotsStyleScope } from "./style-scope";

afterEach(cleanup);

it("mounts the add-on environment, scoped theme and shared palette around its children", () => {
  render(
    <BotsStyleScope serverId="host" visible={false}>
      <span>styled</span>
    </BotsStyleScope>,
  );
  expect(screen.getByText("styled")).toBeTruthy();
  expect(screen.getByTestId("shared-screen-theme").textContent).toBe("styled");
  expect(seen.environment).toEqual([{ access: "allowed", visible: false }]);
  expect(seen.theme).toEqual([
    { access: "allowed", visible: false, serverId: "host", selection: {} },
  ]);
});
