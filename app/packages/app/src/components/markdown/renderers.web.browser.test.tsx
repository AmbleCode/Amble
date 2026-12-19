// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { MarkdownRenderer } from "./renderer";
import { WEB_RENDERERS } from "./renderers.web";

import { PENDING_MARKDOWN_LINK } from "./streaming";
import { MarkdownStreamingContext } from "./streaming-context";

// The real check remembers a positive answer for the life of the page, so a test that fakes the
// desktop host would leave every later test inside it. Read the fake host live instead.
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getIsElectron: () => Boolean((window as unknown as { ambleDesktop?: unknown }).ambleDesktop),
}));

const Link = WEB_RENDERERS.link;
const LINK_TEXT = "src/index.ts";

let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  await i18n.changeLanguage("en");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function anchorPropsFor(url: string) {
  return { href: url };
}

function renderAnchor(
  link: { url: string; sourceType?: "markdown" | "text" | "inline-code" },
  onClick?: () => void,
) {
  if (!Link) {
    throw new Error("Expected a web link renderer");
  }
  const anchorProps = { ...anchorPropsFor(link.url), ...(onClick ? { onClick } : {}) };
  const client = new QueryClient();
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <Link link={link} anchorProps={anchorProps}>
          {LINK_TEXT}
        </Link>
      </QueryClientProvider>,
    ),
  );
  const anchor = container.querySelector("a");
  if (!anchor) {
    throw new Error("Expected a rendered link");
  }
  return anchor;
}

it("keeps inline code styling when a recognized code span becomes a link", async () => {
  const client = new QueryClient();
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MarkdownRenderer
          text={"Plain `plainName` and URL `https://example.test/path` here."}
        />
      </QueryClientProvider>,
    ),
  );
  await expect.poll(() => container.querySelectorAll("code").length).toBe(2);
  const plain = container.querySelector("code");
  const linked = container.querySelector("a code");
  expect(plain).not.toBeNull();
  expect(linked).not.toBeNull();
  expect(getComputedStyle(linked!).color).toBe(getComputedStyle(plain!).color);
});

it("marks a link it recognized from a path for selection copy", () => {
  const anchor = renderAnchor({ url: LINK_TEXT, sourceType: "text" });
  expect(anchor.getAttribute("href")).toBe(LINK_TEXT);
  expect(anchor.getAttribute("data-paseo-markdown-recognized-link")).toBe("true");
});

it("leaves an authored link wrapped", () => {
  const anchor = renderAnchor({ url: "https://example.test/doc", sourceType: "markdown" });
  expect(anchor.hasAttribute("data-paseo-markdown-recognized-link")).toBe(false);
});

const PENDING_LINK = { url: PENDING_MARKDOWN_LINK, sourceType: "markdown" as const };
const PENDING_ANCHOR_PROPS = {
  href: PENDING_MARKDOWN_LINK,
  style: { color: "rgb(56, 189, 248)" },
};

it("renders a pending streaming link as a non-interactive link-styled span", () => {
  if (!Link) {
    throw new Error("Expected a web link renderer");
  }
  const client = new QueryClient();
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <MarkdownStreamingContext.Provider value={true}>
          <Link link={PENDING_LINK} anchorProps={PENDING_ANCHOR_PROPS}>
            Paseo docs
          </Link>
        </MarkdownStreamingContext.Provider>
      </QueryClientProvider>,
    ),
  );
  expect(container.querySelector("a")).toBeNull();
  const span = container.querySelector("span");
  expect(span?.textContent).toBe("Paseo docs");
  expect(span?.style.color).toBe("rgb(56, 189, 248)");
  expect(span?.style.overflowWrap).toBe("anywhere");
});

function middleClick(anchor: HTMLAnchorElement): boolean {
  // False once the link's own handler has cancelled the browser's default.
  let allowed = true;
  act(() => {
    allowed = anchor.dispatchEvent(
      new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }),
    );
  });
  return allowed;
}

it.each(["https://example.com/page", "http://localhost:3000/"])(
  "leaves a middle-click on %s to the browser",
  (url) => {
    expect(middleClick(renderAnchor({ url }))).toBe(true);
  },
);

it.each(["src/index.ts", "file:///C:/notes.txt", "C:/notes.txt", "vscode://open?x=1"])(
  "does nothing on a middle-click on %s",
  (url) => {
    expect(middleClick(renderAnchor({ url }))).toBe(false);
  },
);

it("opens a middle-clicked web address in the desktop app the way a click does", () => {
  const opened: string[] = [];
  const host = window as unknown as { ambleDesktop?: unknown };
  host.ambleDesktop = {};
  try {
    const anchor = renderAnchor({ url: "https://example.com/page" }, () =>
      opened.push("https://example.com/page"),
    );
    expect(middleClick(anchor)).toBe(false);
    expect(opened).toEqual(["https://example.com/page"]);
  } finally {
    delete host.ambleDesktop;
  }
});

it("rewrites navigable lyre:// links to in-app web routes on browser web and keeps custom app schemes", () => {
  const internalAnchor = renderAnchor({
    url: "lyre://h/srv-1/agent/agent-2",
    sourceType: "markdown",
  });
  expect(internalAnchor.getAttribute("href")).toBe("/h/srv-1/agent/agent-2");

  const customAnchor = renderAnchor({
    url: "vscode://file/tmp/a.ts",
    sourceType: "markdown",
  });
  expect(customAnchor.getAttribute("href")).toBe("vscode://file/tmp/a.ts");
});

const BLOCKED_LINKS = [
  { url: "javascript:alert(1)", sourceType: "markdown" as const },
  { url: "ms-msdt:/id%20PCWDiagnostic", sourceType: "markdown" as const },
  { url: "lyre://pair#offer=secret", sourceType: "markdown" as const },
  { url: "paseo://app/chat", sourceType: "markdown" as const },
];

it("renders blocked and unroutable lyre:// links as inert spans without an anchor", () => {
  if (!Link) {
    throw new Error("Expected a web link renderer");
  }
  for (const blockedLink of BLOCKED_LINKS) {
    const client = new QueryClient();
    const blockedAnchorProps = anchorPropsFor(blockedLink.url);
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <Link link={blockedLink} anchorProps={blockedAnchorProps}>
            Blocked label
          </Link>
        </QueryClientProvider>,
      ),
    );
    expect(container.querySelector("a"), `expected no anchor for ${blockedLink.url}`).toBeNull();
    expect(container.textContent).toContain("Blocked label");
  }
});
