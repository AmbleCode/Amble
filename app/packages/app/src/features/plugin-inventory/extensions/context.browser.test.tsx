import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { ScrollView, Text, View } from "react-native";
import { SheetAwareTextInput as TextInput } from "@/components/ui/text-input/sheet-aware";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ContextPanel } from "../../../../../../extensions/amble-context/client/index";
import { clearModels } from "../../../../../../extensions/amble-context/client/model";
import type { Shelf, Excerpt } from "../../../../../../extensions/amble-context/shared/actions";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";
import { Icon as HostIcon } from "@/plugins/icons";

const openScreen = () => undefined;

// Project the host's actual Lucide geometry onto browser SVG primitives.
vi.mock("lucide-react-native", async () => {
  const icon = await vi.importActual<{ default: React.ElementType }>(
    "lucide-react-native/icons/layers",
  );
  // Every other icon the host imports keeps the shared stand-in.
  return { ...(await vi.importActual<object>("lucide-react-native")), Layers: icon.default };
});
vi.mock("react-native-svg", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native-svg")>()),
  default: (props: Record<string, unknown>) => React.createElement("svg", props),
  Svg: (props: Record<string, unknown>) => React.createElement("svg", props),
  // Provider icons render serialized SVG through this name.
  SvgXml: () => null,
  Path: (props: Record<string, unknown>) => React.createElement("path", props),
  Rect: (props: Record<string, unknown>) => React.createElement("rect", props),
  Line: (props: Record<string, unknown>) => React.createElement("line", props),
  Polyline: (props: Record<string, unknown>) => React.createElement("polyline", props),
  Circle: (props: Record<string, unknown>) => React.createElement("circle", props),
  G: (props: Record<string, unknown>) => React.createElement("g", props),
}));

const fixture = vi.hoisted(() => ({
  list: vi.fn(),
  preview: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  discard: vi.fn(),
  copy: vi.fn(),
}));
vi.mock("@lyre/plugin/client", () => ({
  usePaseo: () => ({}),
  useQuery: () => ({ data: [] }),
  useRpc: (contract: { name: string }) => fixture[contract.name.split(".")[1] as "list"],
}));
vi.mock("@lyre/plugin/client/react-native", () => ({
  ScrollView,
  TextInput,
  copyText: fixture.copy,
  Icon: (props: React.ComponentProps<typeof HostIcon>) => React.createElement(HostIcon, props),
  Modal: Object.assign(
    ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) =>
      open ? (
        <View>
          <Text>{title}</Text>
          {children}
        </View>
      ) : null,
    { Content: ({ children }: { children: React.ReactNode }) => <View>{children}</View> },
  ),
}));
vi.mock("@lyre/plugin/client/ui", () => ({
  ExternalLink: ({
    children,
    accessibilityLabel,
  }: {
    children: React.ReactNode;
    accessibilityLabel: string;
  }) => <View accessibilityLabel={accessibilityLabel}>{children}</View>,
}));

const threadBodies = [
  "Retry temporary failures. Keep a clear recovery path when payment fails.",
  "Keep the draft when the computer reconnects.",
  "Use the same request ID when retrying a checkout that has already started.",
  "Show the saved cart while the payment service is temporarily unavailable.",
  "Keep the customer on the checkout page while recovery is possible.",
  "A completed payment should not create a second order when a response arrives late.",
  "Record the retry result so support can understand what happened.",
  "Offer a clear next step if another payment method is needed.",
  "Let the customer edit the cart after an unsuccessful payment attempt.",
  "The confirmation should use the existing order number after recovery.",
  "Check that reconnecting retains the selected shipping method and checkout draft.",
  "Final decision: preserve the checkout draft and retry safely without duplicate charges.",
];
const threadMarkdown = `Slack thread in channel C04XYZ (12 messages)\n\n${threadBodies
  .map((body, index) => {
    const author = index % 2 === 0 ? "@U04ABCD" : "@U07EFGH";
    const timestamp = new Date(Date.UTC(2026, 9, 4, 19, 14 + index)).toISOString();
    return `**${author}** (${timestamp}):\n${body}`;
  })
  .join("\n\n")}\n\n_The thread was truncated to fit the context limit._`;
const excerpt: Excerpt = {
  id: "00000000-0000-4000-8000-000000000001",
  document: {
    provider: "slack",
    url: "https://acme.slack.com/archives/C04XYZ/p1728000000000000",
    title: "Checkout retry discussion with a long descriptive title that must remain readable",
    markdown: threadMarkdown,
    messageCount: 12,
    truncated: true,
    readAt: "2026-10-04T19:14:00.000Z",
  },
};

const HOST = { id: "test-host", label: "Studio-PC" };
function entryMarkdown(title: string, count: number, provider: "linear" | "github") {
  const notice =
    provider === "linear"
      ? "Issue description and up to 49 recent comments, ordered by creation time. Comment links resolve the issue; a particular comment may be outside this excerpt. Attachments are not downloaded."
      : "Issue description and the first 49 conversation comments. Comment links resolve the issue; the linked comment may be outside this excerpt. Attachments are not downloaded.";
  return `${title}\n\n${notice}\n\n${Array.from(
    { length: count },
    (_, index) =>
      `**Dana Ruiz** (2026-10-04T19:${String(index).padStart(2, "0")}:00.000Z) [entry-${index}]:\n${index === 0 ? "Checkout retry requirements." : `Discussion entry ${index}: preserve safe checkout recovery.`}`,
  ).join("\n\n")}`;
}
const savedFixtures: Excerpt[] = [
  excerpt,
  {
    id: "00000000-0000-4000-8000-000000000003",
    document: {
      ...excerpt.document,
      provider: "linear",
      title: "Checkout retry spec",
      markdown: entryMarkdown("Checkout retry spec", 9, "linear"),
      url: "https://linear.app/acme/issue/ENG-412/checkout-retry",
      messageCount: 9,
      truncated: false,
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000004",
    document: {
      ...excerpt.document,
      provider: "github",
      title: "Retry handling",
      markdown: entryMarkdown("Retry handling", 21, "github"),
      url: "https://github.com/acme/web/issues/318",
      messageCount: 21,
      truncated: false,
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000005",
    document: {
      ...excerpt.document,
      provider: "notion",
      title: "Release checklist",
      markdown:
        "Release checklist\n\n## Requirements\nVerify safe checkout retry and retain the existing order number.",
      url: "https://www.notion.so/acme/release-checklist-0123456789abcdef0123456789abcdef",
      messageCount: 1,
      truncated: false,
    },
  },
];
const DESKTOP_LAYOUT = { compact: false, platform: "web" } as const;
const COMPACT_LAYOUT = { compact: true, platform: "web" } as const;
const UNAVAILABLE = {
  status: "unavailable",
  code: "not_connected",
  message: "Slack isn't connected. Open Settings → Integrations on this computer.",
};

const detailsToggle = () =>
  page.getByRole("button", { name: "Source details and actions", exact: true });

async function expectMessageFirst(container: HTMLElement, title: string) {
  const header = page.getByRole("heading", { name: `${title}, Slack`, exact: true });
  await expect.element(header).toBeVisible();
  const content = page.getByLabelText("Exact source excerpt", { exact: true });
  await expect.element(content).toBeVisible();
  await expect.element(content).toHaveTextContent("Retry temporary failures.");
  await expect.element(content).toHaveTextContent("Keep the draft when the computer reconnects.");
  const rows = content.element().querySelectorAll('[aria-label^="Message "]');
  expect(rows).toHaveLength(threadBodies.length);
  for (let index = 0; index < threadBodies.length; index++) {
    expect(rows[index].getAttribute("aria-label")).toMatch(
      new RegExp(`^Message ${index + 1} of 12, `),
    );
    expect(rows[index].textContent).toContain(threadBodies[index]);
  }
  expect(content.element().textContent).not.toContain("**@U04ABCD**");
  await expect.element(detailsToggle()).toHaveAttribute("aria-expanded", "false");
  for (const label of ["Original link", "Read", "Contents", "Read on", "Exact excerpt"]) {
    await expect.element(page.getByText(label, { exact: true })).not.toBeInTheDocument();
  }
  for (const name of ["Copy citation", "Copy excerpt", "Read again", "Delete saved excerpt"]) {
    await expect.element(page.getByRole("button", { name, exact: true })).not.toBeInTheDocument();
  }
  // A review still retains the URL in its editable link field, outside the detail.
  expect(header.element().parentElement!.textContent).not.toContain(excerpt.document.url);
  expect(container.textContent).not.toContain("Authors and source times are shown as returned.");
  const headerBounds = header.element().getBoundingClientRect();
  const bodyBounds = content.element().getBoundingClientRect();
  expect(bodyBounds.top).toBeGreaterThanOrEqual(headerBounds.top);
  expect(bodyBounds.top - headerBounds.bottom).toBeLessThanOrEqual(80);
  expect(bodyBounds.top).toBeLessThan(900);
  const messageText = content.element().querySelector<HTMLElement>("[dir='auto']");
  expect(messageText).not.toBeNull();
  expect(getComputedStyle(messageText!).userSelect).toBe("text");
}

async function expandDetails() {
  await act(async () => (detailsToggle().element() as HTMLElement).focus());
  await userEvent.keyboard("{Enter}");
  await expect.element(detailsToggle()).toHaveAttribute("aria-expanded", "true");
  const region = page.getByRole("region", { name: "Source details and actions", exact: true });
  await expect.element(region).toBeVisible();
  expect(detailsToggle().element().getAttribute("aria-controls")).toBe(region.element().id);
  expect(region.element().getAttribute("aria-labelledby")).toBe(detailsToggle().element().id);
  await expect.element(page.getByText("Original link", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Read on", { exact: true })).toBeVisible();
  await expect.element(page.getByText(HOST.label, { exact: true }).last()).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Copy excerpt", exact: true }))
    .toBeVisible();
}

test.each([
  { width: 1440, mode: "dark", compact: false },
  { width: 440, mode: "dark", compact: false },
  { width: 390, mode: "light", compact: true },
])(
  "real Context panel at $width in $mode preserves drafts, source review, saving and deletion guard",
  async ({ width, mode, compact }) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    let shelf: Shelf = {
      workspaceId: "ws-1",
      workspaceName: "Checkout",
      items: structuredClone(savedFixtures),
      connections: [{ provider: "slack", connected: true }],
    };
    fixture.list.mockImplementation(async () => structuredClone(shelf));
    fixture.preview.mockImplementation(async () => ({
      status: "resolved",
      review: { ...excerpt, id: "00000000-0000-4000-8000-000000000002" },
    }));
    fixture.save.mockImplementation(async () => {
      shelf = {
        ...shelf,
        items: [...shelf.items, { ...excerpt, id: "00000000-0000-4000-8000-000000000002" }],
      };
      return structuredClone(shelf);
    });
    fixture.remove.mockImplementation(async ({ id }) => {
      shelf = { ...shelf, items: shelf.items.filter((item) => item.id !== id) };
      return structuredClone(shelf);
    });
    fixture.discard.mockResolvedValue(null);
    fixture.copy.mockResolvedValue(undefined);
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    container.style.display = "flex";
    container.style.height = "900px";
    document.body.style.margin = "0";
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <ContextPanel
            context="workspace"
            workspaceId="ws-1"
            host={HOST}
            openScreen={openScreen}
            theme={toPluginTheme(mode === "dark" ? darkTheme : lightTheme)}
            layout={compact ? COMPACT_LAYOUT : DESKTOP_LAYOUT}
          />,
        ),
      );
      await expect.element(page.getByText(excerpt.document.title, { exact: true })).toBeVisible();
      // All six service marks are locally embedded and decode in the actual browser.
      const images = Array.from(container.querySelectorAll("img"));
      expect(images.length).toBeGreaterThanOrEqual(6);
      await act(async () => {
        await Promise.all(images.map((img) => img.decode()));
      });
      expect(images.every((img) => img.src.startsWith("data:image/svg+xml"))).toBe(true);
      const discordFilter = page.getByRole("button", { name: "Discord", exact: true });
      const discordBefore = discordFilter.element().getBoundingClientRect().top;
      await page.getByRole("button", { name: "Microsoft Teams", exact: true }).hover();
      expect(discordFilter.element().getBoundingClientRect().top).toBeCloseTo(discordBefore, 0);
      const linearFilter = page.getByRole("button", { name: "Linear", exact: true });
      await act(async () => (linearFilter.element() as HTMLElement).focus());
      await expect.element(linearFilter).toHaveTextContent("Linear");
      await userEvent.keyboard("{Enter}");
      await expect
        .element(page.getByRole("button", { name: /Checkout retry discussion/ }))
        .not.toBeInTheDocument();
      await expect
        .element(page.getByRole("button", { name: /Checkout retry spec,/ }))
        .toBeVisible();
      const search = page.getByRole("textbox", { name: "Search saved context", exact: true });
      await search.fill("no matching context");
      await expect.element(page.getByText("No excerpts match these filters.")).toBeVisible();
      await page.getByRole("button", { name: "All sources", exact: true }).click();
      await expect.element(search).toHaveValue("no matching context");
      await page.getByRole("button", { name: "Clear filters", exact: true }).click();
      await expect.element(search).toHaveValue("");
      await page.screenshot({
        path: `../../../../.vitest-screenshots/amble-context-thread-v4-list-${mode}-${width}.png`,
        element: container,
      });
      await page.getByRole("button", { name: /Checkout retry discussion/ }).click();
      await expectMessageFirst(container, excerpt.document.title);
      expect(document.activeElement).toBe(
        page
          .getByRole("heading", { name: `${excerpt.document.title}, Slack`, exact: true })
          .element(),
      );
      await expect.element(page.getByText("Partial excerpt", { exact: true })).toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/amble-context-thread-v4-saved-${mode}-${width}.png`,
        element: container,
      });
      const thread = page
        .getByLabelText("Exact source excerpt", { exact: true })
        .element() as HTMLElement;
      expect(thread.scrollHeight).toBeGreaterThan(thread.clientHeight);
      await act(async () => thread.focus());
      await userEvent.keyboard("{End}");
      await expect.poll(() => thread.scrollTop).toBeGreaterThan(0);
      const lastMessage = thread.querySelector<HTMLElement>('[aria-label^="Message 12 of 12,"]')!;
      await expect
        .poll(() => lastMessage.getBoundingClientRect().bottom)
        .toBeLessThanOrEqual(thread.getBoundingClientRect().bottom);
      expect(lastMessage.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        thread.getBoundingClientRect().top,
      );
      await page.screenshot({
        path: `../../../../.vitest-screenshots/amble-context-thread-v4-thread-end-${mode}-${width}.png`,
        element: container,
      });
      await userEvent.keyboard("{Home}");
      await expect.poll(() => thread.scrollTop).toBe(0);
      await expandDetails();
      const originalLink = page.getByText(excerpt.document.url, { exact: true }).element();
      expect(originalLink.scrollWidth).toBeLessThanOrEqual(originalLink.clientWidth);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/amble-context-thread-v4-saved-details-${mode}-${width}.png`,
        element: container,
      });
      const messageBeforeCollapse = page
        .getByLabelText("Exact source excerpt", { exact: true })
        .element().textContent;
      await act(async () => (detailsToggle().element() as HTMLElement).focus());
      await userEvent.keyboard("{Enter}");
      await expectMessageFirst(container, excerpt.document.title);
      expect(
        page.getByLabelText("Exact source excerpt", { exact: true }).element().textContent,
      ).toBe(messageBeforeCollapse);
      await expandDetails();
      // Simulate browsers where clicking a button does not move focus to it.
      await act(async () => {
        (
          page.getByRole("button", { name: "Copy excerpt", exact: true }).element() as HTMLElement
        ).focus();
        (detailsToggle().element() as HTMLElement).click();
      });
      await expectMessageFirst(container, excerpt.document.title);
      expect(document.activeElement).toBe(detailsToggle().element());
      await expandDetails();
      await page.getByRole("button", { name: "Copy citation", exact: true }).click();
      expect(fixture.copy).toHaveBeenCalledWith(expect.stringContaining(excerpt.document.url));
      await page.getByRole("button", { name: "Copy excerpt", exact: true }).click();
      expect(fixture.copy).toHaveBeenCalledWith(excerpt.document.markdown);
      if (width < 1000) {
        await page.getByRole("button", { name: "Back to saved context", exact: true }).click();
        expect(document.activeElement).toBe(
          page.getByRole("button", { name: /Checkout retry discussion/ }).element(),
        );
        await expect
          .element(page.getByRole("button", { name: /Checkout retry spec,/ }))
          .toBeVisible();
        await page.getByRole("button", { name: /Checkout retry discussion/ }).click();
      }
      if (width < 1000) {
        await expectMessageFirst(container, excerpt.document.title);
        await expandDetails();
      } else {
        await page.getByRole("button", { name: /Checkout retry spec,/ }).click();
        await expect.element(detailsToggle()).toHaveAttribute("aria-expanded", "false");
        await expect
          .element(page.getByRole("button", { name: "Copy excerpt", exact: true }))
          .not.toBeInTheDocument();
        await page.getByRole("button", { name: /Checkout retry discussion/ }).click();
        await expectMessageFirst(container, excerpt.document.title);
        await expandDetails();
      }
      await page.getByRole("button", { name: "Read again", exact: true }).click();
      await expect
        .element(page.getByRole("textbox", { name: "Link to read", exact: true }))
        .toHaveValue(excerpt.document.url);
      await page.getByRole("button", { name: /Saved \(4\)/ }).click();
      await page.getByRole("button", { name: "Read a link", exact: true }).click();
      await expect
        .element(page.getByRole("textbox", { name: "Link to read", exact: true }))
        .toHaveValue(excerpt.document.url);
      await page.getByRole("button", { name: "Read link", exact: true }).click();
      await expect
        .element(page.getByRole("button", { name: "Save to workspace", exact: true }))
        .toBeVisible();
      await expectMessageFirst(container, excerpt.document.title);
      expect(document.activeElement).toBe(
        page
          .getByRole("heading", { name: `${excerpt.document.title}, Slack`, exact: true })
          .element(),
      );
      await page.screenshot({
        path: `../../../../.vitest-screenshots/amble-context-thread-v4-review-${mode}-${width}.png`,
        element: container,
      });
      await expandDetails();
      await page.screenshot({
        path: `../../../../.vitest-screenshots/amble-context-thread-v4-review-details-${mode}-${width}.png`,
        element: container,
      });
      await act(async () => (detailsToggle().element() as HTMLElement).focus());
      await userEvent.keyboard("{Enter}");
      await expectMessageFirst(container, excerpt.document.title);
      await page.getByRole("button", { name: "Save to workspace", exact: true }).click();
      await expect.element(page.getByRole("button", { name: /Saved \(5\)/ })).toBeVisible();
      await expectMessageFirst(container, excerpt.document.title);
      await expandDetails();
      await page.getByRole("button", { name: "Delete saved excerpt", exact: true }).click();
      await expect.element(page.getByText("Delete saved context?", { exact: true })).toBeVisible();
      expect(fixture.remove).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "Keep excerpt", exact: true }).click();
      await page.getByRole("button", { name: "Delete saved excerpt", exact: true }).click();
      await page.getByRole("button", { name: "Delete saved excerpt", exact: true }).last().click();
      await expect.poll(() => shelf.items.length).toBe(4);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      clearModels();
      vi.clearAllMocks();
    }
  },
);

test("compact Context distinguishes unavailable, empty and failed read states while preserving the link", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 900);
  fixture.list.mockRejectedValueOnce(new Error("transport offline"));
  fixture.list.mockResolvedValue({
    workspaceId: "ws-1",
    workspaceName: "Checkout",
    items: [],
    connections: [],
  });
  fixture.preview.mockResolvedValue(UNAVAILABLE);
  const container = document.createElement("div");
  container.style.width = "390px";
  container.style.display = "flex";
  container.style.height = "900px";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <ContextPanel
          context="workspace"
          workspaceId="ws-1"
          host={HOST}
          openScreen={openScreen}
          theme={toPluginTheme(lightTheme)}
          layout={COMPACT_LAYOUT}
        />,
      ),
    );
    await expect.element(page.getByRole("alert")).toHaveTextContent("CONTEXT_UNAVAILABLE");
    expect(container.textContent).not.toContain("No saved context in this workspace.");
    await page.screenshot({
      path: "../../../../.vitest-screenshots/amble-context-thread-v4-unavailable-light-390.png",
      element: container,
    });
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect
      .element(page.getByText("No saved context in this workspace.", { exact: true }))
      .toBeVisible();
    await page.screenshot({
      path: "../../../../.vitest-screenshots/amble-context-thread-v4-empty-light-390.png",
      element: container,
    });
    await page.getByRole("button", { name: "Read a link", exact: true }).first().click();
    await page
      .getByRole("textbox", { name: "Link to read", exact: true })
      .fill(excerpt.document.url);
    await page.getByRole("button", { name: "Read link", exact: true }).click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("not_connected");
    await page.screenshot({
      path: "../../../../.vitest-screenshots/amble-context-thread-v4-error-light-390.png",
      element: container,
    });
    await expect
      .element(page.getByRole("textbox", { name: "Link to read", exact: true }))
      .toHaveValue(excerpt.document.url);
    expect(fixture.save).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    clearModels();
    vi.clearAllMocks();
  }
});

test("a mismatched source count keeps the retained excerpt readable without promising missing messages", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 900);
  const mismatch: Excerpt = {
    ...excerpt,
    document: {
      ...excerpt.document,
      markdown:
        "**@U04ABCD** (2026-10-04T19:14:00Z):\nOnly the first retained message.\n\n**@U07EFGH** (2026-10-04T19:16:00Z):\nOnly the second retained message.",
    },
  };
  fixture.list.mockResolvedValue({
    workspaceId: "ws-mismatch",
    workspaceName: "Checkout",
    items: [mismatch],
    connections: [],
  });
  fixture.copy.mockResolvedValue(undefined);
  const container = document.createElement("div");
  container.style.width = "390px";
  container.style.height = "900px";
  container.style.display = "flex";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <ContextPanel
          context="workspace"
          workspaceId="ws-mismatch"
          host={HOST}
          openScreen={openScreen}
          theme={toPluginTheme(lightTheme)}
          layout={COMPACT_LAYOUT}
        />,
      ),
    );
    expect(container.textContent).not.toContain("12 messages");
    await page.getByRole("button", { name: /Checkout retry discussion/ }).click();
    const content = page.getByLabelText("Exact source excerpt", { exact: true });
    await expect.element(content).toHaveTextContent("Only the first retained message.");
    await expect.element(content).toHaveTextContent("Only the second retained message.");
    expect(content.element().querySelectorAll('[aria-label^="Message "]')).toHaveLength(0);
    expect(container.textContent).not.toContain("12 messages");
    await expandDetails();
    await page.getByRole("button", { name: "Copy excerpt", exact: true }).click();
    expect(fixture.copy).toHaveBeenCalledWith(mismatch.document.markdown);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    clearModels();
    vi.clearAllMocks();
  }
});

test("search preserves 100 near-limit excerpts while typing a nine-character query", async ({
  annotate,
}) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 900);
  const markdown = `Slack thread in channel C04XYZ (12 messages)\n\n${Array.from(
    { length: 12 },
    (_, index) =>
      `**@U04ABCD** (2026-10-04T19:${String(index).padStart(2, "0")}:00.000Z):\n${"Retained source text. ".repeat(145)}`,
  ).join("\n\n")}`;
  expect(markdown.length).toBeLessThanOrEqual(40_000);
  expect(markdown.length).toBeGreaterThan(35_000);
  fixture.list.mockResolvedValue({
    workspaceId: "ws-full",
    workspaceName: "Checkout",
    items: Array.from({ length: 100 }, (_, index) => ({
      ...excerpt,
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      document: {
        ...excerpt.document,
        title: `Checkoutx saved thread ${index + 1}`,
        markdown,
        truncated: false,
      },
    })),
    connections: [],
  });
  const container = document.createElement("div");
  container.style.width = "1440px";
  container.style.height = "900px";
  container.style.display = "flex";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <ContextPanel
          context="workspace"
          workspaceId="ws-full"
          host={HOST}
          openScreen={openScreen}
          theme={toPluginTheme(darkTheme)}
          layout={DESKTOP_LAYOUT}
        />,
      ),
    );
    const rows = () =>
      container.querySelectorAll('[role="button"][aria-label^="Checkoutx saved thread "]');
    await expect.poll(() => rows().length).toBe(100);
    const search = page.getByRole("textbox", { name: "Search saved context", exact: true });
    await act(async () => (search.element() as HTMLElement).focus());
    const started = performance.now();
    await act(async () => userEvent.keyboard("checkoutx"));
    await expect.element(search).toHaveValue("checkoutx");
    expect(rows()).toHaveLength(100);
    await annotate(
      `Context 100 near-limit excerpts, nine typed characters: ${Math.round(performance.now() - started)} ms`,
      "benchmark",
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
    clearModels();
    vi.clearAllMocks();
  }
});

test("compact long excerpts remain keyboard-scrollable with enlarged text and exact copying", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 900);
  const longExcerpt: Excerpt = {
    ...excerpt,
    document: {
      ...excerpt.document,
      markdown: "Returned source content with a preserved author ID @U04ABCD.\n".repeat(600),
    },
  };
  fixture.list.mockResolvedValue({
    workspaceId: "ws-long",
    workspaceName: "Checkout",
    items: [longExcerpt],
    connections: [],
  });
  fixture.copy.mockResolvedValue(undefined);
  const container = document.createElement("div");
  container.style.width = "390px";
  container.style.height = "900px";
  container.style.display = "flex";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <ContextPanel
          context="workspace"
          workspaceId="ws-long"
          host={HOST}
          openScreen={openScreen}
          theme={toPluginTheme(lightTheme)}
          layout={COMPACT_LAYOUT}
        />,
      ),
    );
    await page.getByRole("button", { name: /Checkout retry discussion/ }).click();
    // Stress the actual settled layout with 150% text, independently of host zoom support.
    for (const element of container.querySelectorAll<HTMLElement>("[dir='auto']")) {
      const computed = getComputedStyle(element);
      element.style.fontSize = `${parseFloat(computed.fontSize) * 1.5}px`;
      element.style.lineHeight = `${parseFloat(computed.lineHeight) * 1.5}px`;
    }
    const content = page
      .getByLabelText("Exact source excerpt", { exact: true })
      .element() as HTMLElement;
    expect(content.scrollHeight).toBeGreaterThan(content.clientHeight);
    expect(content.clientHeight).toBeGreaterThan(0);
    expect(content.clientHeight).toBeLessThanOrEqual(480);
    expect(parseFloat(getComputedStyle(content).borderBottomWidth)).toBeGreaterThan(0);
    expect(getComputedStyle(content).userSelect).not.toBe("none");
    await expect.element(detailsToggle()).toHaveAttribute("aria-expanded", "false");
    await expect
      .element(page.getByRole("button", { name: "Copy excerpt", exact: true }))
      .not.toBeInTheDocument();
    await act(async () => content.focus());
    await userEvent.keyboard("{End}");
    await expect.poll(() => content.scrollTop).toBeGreaterThan(0);
    expect(container.scrollWidth).toBeLessThanOrEqual(390);
    await page.screenshot({
      path: "../../../../.vitest-screenshots/amble-context-thread-v4-long-textstress-light-390.png",
      element: container,
    });
    await expandDetails();
    const link = page.getByText(excerpt.document.url, { exact: true }).element();
    expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
    await page.getByRole("button", { name: "Copy excerpt", exact: true }).click();
    expect(fixture.copy).toHaveBeenCalledWith(longExcerpt.document.markdown);
    await page.screenshot({
      path: "../../../../.vitest-screenshots/amble-context-thread-v4-long-details-textstress-light-390.png",
      element: container,
    });
    await page.getByRole("button", { name: "Back to saved context", exact: true }).click();
    await expect.element(page.getByRole("textbox", { name: "Search saved context" })).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    clearModels();
    vi.clearAllMocks();
  }
});
