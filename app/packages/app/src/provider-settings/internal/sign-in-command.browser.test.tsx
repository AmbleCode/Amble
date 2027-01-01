import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { getStringAsync } from "expo-clipboard";
import type { ToastApi } from "@/components/toast-host";
import { ToastApiProvider } from "@/contexts/toast-api-context";
import { renderInHost } from "./render-in-host";
import { SignInCommand } from "./sign-in-command";

// Headless Chromium refuses to read the real clipboard without a granted permission.
vi.mock("expo-clipboard", () => {
  let held = "";
  return {
    setStringAsync: async (text: string) => {
      held = text;
      return true;
    },
    getStringAsync: async () => held,
  };
});

const COMMAND = "ACME_HOME=/home/me/.amble/provider-instances/acme-work acme login";

function recordingToast() {
  const copied: (string | undefined)[] = [];
  const api: ToastApi = {
    copied: (label) => void copied.push(label),
    show: () => () => {},
    error: () => {},
  };
  return { api, copied };
}

it("shows the host's sign-in command and copies it", async () => {
  const toast = recordingToast();
  renderInHost(
    <ToastApiProvider api={toast.api}>
      <SignInCommand command={COMMAND} />
    </ToastApiProvider>,
  );
  await expect.element(page.getByText(COMMAND)).toBeVisible();

  await page.getByRole("button", { name: "Copy sign-in command" }).click();

  await expect.poll(() => toast.copied).toEqual(["command"]);
  expect(await getStringAsync()).toBe(COMMAND);
});
