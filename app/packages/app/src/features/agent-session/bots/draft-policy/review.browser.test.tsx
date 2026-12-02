import React, { act, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { useBotsCreationReview } from "./review";
import type { BotsDraftPolicy } from "./model";

const storage = vi.hoisted(() => ({ values: new Map<string, string>(), fail: false }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      if (storage.fail) throw new Error("disk");
      storage.values.set(key, value);
    },
    removeItem: async (key: string) => {
      storage.values.delete(key);
    },
  },
}));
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

const snapshot: BotsDraftPolicy = {
  version: 1,
  draftId: "review-draft",
  dotId: "specialist",
  dotName: "Specialist",
  spaces: [
    { localId: "local-space", serverId: "host", spaceId: "shared-space", name: "Shared notes" },
  ],
  defaultLocalSpaceId: "local-space",
  policy: { research: false, memory: false, learning: false, skillDelivery: false },
};
const roots: Array<{ unmount(): void; container: HTMLElement }> = [];
const checkpointed = vi.fn();
function Harness({ provider = "claude" }: { provider?: string }) {
  const review = useBotsCreationReview(snapshot, "host", true, provider);
  const create = useCallback(() => {
    void review.checkpoint().then(() => checkpointed(review.intent));
  }, [review]);
  return (
    <>
      {review.render("Computer", false)}
      <button type="button" disabled={review.blocked} onClick={create}>
        Create reviewed chat
      </button>
    </>
  );
}
async function mount(provider = "claude") {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const value = {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
  roots.push(value);
  await act(async () => root.render(<Harness provider={provider} />));
  return {
    ...value,
    render: async (next: string) => act(async () => root.render(<Harness provider={next} />)),
  };
}
afterEach(() => {
  for (const root of roots.splice(0)) root.unmount();
  storage.values.clear();
  storage.fail = false;
  checkpointed.mockClear();
});

test.each([true, false])(
  "ordinary Bots identity uses supported=%s without granting tools or blocking old hosts",
  async (available) => {
    const identity: BotsDraftPolicy = { ...snapshot, spaces: [], defaultLocalSpaceId: null };
    function Identity() {
      const review = useBotsCreationReview(identity, "host", available, "claude");
      const create = useCallback(() => {
        void review.checkpoint().then(() => checkpointed(review.intent));
      }, [review]);
      return (
        <>
          {review.render("Computer", false)}
          <button type="button" disabled={review.blocked} onClick={create}>
            Create identity chat
          </button>
        </>
      );
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    roots.push({
      container,
      unmount: () => {
        act(() => root.unmount());
        container.remove();
      },
    });
    await act(async () => root.render(<Identity />));
    await expect
      .element(page.getByRole("button", { name: "Create identity chat", exact: true }))
      .toBeEnabled();
    expect(container.textContent).toBe("Create identity chat");
    await page.getByRole("button", { name: "Create identity chat", exact: true }).click();
    await vi.waitFor(() => expect(checkpointed).toHaveBeenCalledOnce());
    if (available)
      expect(checkpointed).toHaveBeenCalledWith(
        expect.objectContaining({
          spaceIds: [],
          policy: { research: false, memory: false, learning: false, skillDelivery: false },
        }),
      );
    else {
      expect(checkpointed).toHaveBeenCalledWith(null);
      expect(storage.values.size).toBe(0);
    }
  },
);

test("identity checkpoint save failures remain visible and provider drift stays blocked after exact retry", async () => {
  const identity: BotsDraftPolicy = { ...snapshot, spaces: [], defaultLocalSpaceId: null };
  const failed = vi.fn();
  function Identity({ provider }: { provider: string }) {
    const review = useBotsCreationReview(identity, "host", true, provider);
    const create = useCallback(() => {
      void review
        .checkpoint()
        .then(() => checkpointed(review.intent))
        .catch(failed);
    }, [review]);
    return (
      <>
        {review.render("Computer", false)}
        <button type="button" disabled={review.blocked} onClick={create}>
          Checkpoint identity chat
        </button>
      </>
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push({
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  });
  await act(async () => root.render(<Identity provider="claude" />));
  const button = () => page.getByRole("button", { name: "Checkpoint identity chat", exact: true });
  await expect.element(button()).toBeEnabled();
  storage.fail = true;
  await button().click();
  await expect.element(button()).toBeDisabled();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("SONG_CREATION_REVIEW_SAVE_FAILED");
  await expect
    .element(page.getByRole("button", { name: "Retry Bots choices", exact: true }))
    .toBeVisible();
  expect(failed).toHaveBeenCalledOnce();
  storage.fail = false;
  await page.getByRole("button", { name: "Retry Bots choices", exact: true }).click();
  await expect.element(button()).toBeEnabled();
  await act(async () => root.render(<Identity provider="codex" />));
  await expect.element(button()).toBeDisabled();
  await expect.element(page.getByRole("alert")).toHaveTextContent("SONG_CREATION_REVIEW_CHANGED");
  expect(checkpointed).not.toHaveBeenCalled();
});

test("exact draft grants restore after unmount and checkpoint prevents provider/grant drift", async () => {
  const first = await mount();
  const submit = () => page.getByRole("button", { name: "Create reviewed chat", exact: true });
  await expect.element(submit()).toBeDisabled();
  await page.getByRole("button", { name: "Read and write", exact: true }).click();
  await page.getByRole("switch", { name: "Research records", exact: true }).click();
  await page
    .getByRole("switch", { name: "Allow these Bots tools for this chat", exact: true })
    .click();
  await expect.element(submit()).toBeEnabled();
  first.unmount();
  roots.splice(
    roots.findIndex((entry) => entry.container === first.container),
    1,
  );
  const second = await mount();
  await expect
    .element(page.getByRole("switch", { name: "Research records", exact: true }))
    .toBeChecked();
  await expect.element(submit()).toBeEnabled();
  await submit().click();
  await vi.waitFor(() =>
    expect(checkpointed).toHaveBeenCalledWith(
      expect.objectContaining({
        spaceIds: ["shared-space"],
        pageMode: "write",
        policy: expect.objectContaining({ research: true }),
      }),
    ),
  );
  await expect
    .element(page.getByRole("switch", { name: "Research records", exact: true }))
    .toBeDisabled();
  await second.render("codex");
  await expect.element(submit()).toBeDisabled();
  await expect
    .element(
      page.getByText("Restore the saved provider before retrying this draft.", { exact: false }),
    )
    .toBeVisible();
});

test("failed choice persistence keeps Send blocked and retries the original selected payload", async () => {
  await mount();
  await expect
    .element(page.getByRole("switch", { name: "Research records", exact: true }))
    .toBeEnabled();
  storage.fail = true;
  await page.getByRole("switch", { name: "Research records", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Create reviewed chat", exact: true }))
    .toBeDisabled();
  const retry = page.getByRole("button", { name: "Retry saving choices", exact: true });
  await expect.element(retry).toBeVisible();
  storage.fail = false;
  await retry.click();
  await expect
    .element(page.getByRole("switch", { name: "Research records", exact: true }))
    .toBeEnabled();
  expect([...storage.values.values()].map((raw) => JSON.parse(raw))).toContainEqual(
    expect.objectContaining({
      intent: expect.objectContaining({ policy: expect.objectContaining({ research: true }) }),
      approved: null,
      locked: false,
    }),
  );
  expect(checkpointed).not.toHaveBeenCalled();
});
