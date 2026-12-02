import React from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { BotsComputerActionCard } from "./timeline-card";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (text: string) => text }) }));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles: Record<string, unknown> | ((theme: typeof lightTheme) => Record<string, unknown>),
      ) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: typeof lightTheme, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof lightTheme, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});

const handoff = {
  type: "unknown",
  output: {
    code: "BOT_ACTION_CREDENTIAL_HANDOFF",
    hint: "A Bot never changes sign-ins or credentials on a website.",
    detail: {
      status: "owner_must_do",
      actionKind: "credential_change",
      planned: {
        kind: "credential_change",
        host: "example.com",
        detail: "The Bot does not change sign-ins or credentials on a website. Do it yourself.",
      },
    },
  },
} as unknown as ToolCallDetail;

async function mount(element: React.ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await React.act(async () => root.render(element));
  return async () => {
    await React.act(async () => root.unmount());
    host.remove();
  };
}

test("the credential hand-off card offers the two Owner answers and tells the Bot", async () => {
  const answer = vi.fn(async () => undefined);
  const unmount = await mount(
    <BotsComputerActionCard
      toolName="mcp__lyre__computer_type"
      status="completed"
      detail={handoff}
      onHandoffAnswer={answer}
    />,
  );
  try {
    await expect.element(page.getByTestId("song-credential-handoff-card")).toBeVisible();
    await page.getByRole("button", { name: "botsHandoffCard.did", exact: true }).click();
    expect(answer).toHaveBeenCalledWith("did");
    await expect.element(page.getByTestId("song-credential-handoff-sent")).toBeVisible();
  } finally {
    await unmount();
  }
});

test("the refusal answer is separate from doing it", async () => {
  const answer = vi.fn(async () => undefined);
  const unmount = await mount(
    <BotsComputerActionCard
      toolName="mcp__lyre__computer_type"
      status="completed"
      detail={handoff}
      onHandoffAnswer={answer}
    />,
  );
  try {
    await page.getByRole("button", { name: "botsHandoffCard.decline", exact: true }).click();
    expect(answer).toHaveBeenCalledWith("decline");
  } finally {
    await unmount();
  }
});
