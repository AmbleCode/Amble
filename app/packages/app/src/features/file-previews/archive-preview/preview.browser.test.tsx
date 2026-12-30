import { createElement, useEffect, type ElementType, type ReactElement } from "react";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { zipSync, strToU8 } from "fflate";
import { i18n } from "@/i18n/i18next";
import { ArchivePreview } from "./preview";
import {
  ReaderPreferencesProvider,
  ReaderChromeProvider,
} from "@/features/file-previews/reader-chrome";
import { EbookPreview } from "@/features/file-previews/ebook-preview";
import { ebookFixture } from "@/features/file-previews/ebook-preview/fixtures";
import { createArchiveRuntime } from "./runtime.web";
import { NATIVE_ARCHIVE_DECODER_HTML } from "./native-runtime.generated";
import type { Theme } from "@/styles/theme";
import { pngFixture } from "./fixtures";
import { useArchiveRuntime as useNativeArchiveRuntime } from "./use-archive-runtime.native";
import type { WebViewProps } from "react-native-webview";
import type { ArchiveDecoderRuntime } from "./libarchive-adapter";
const rarUrl = new URL("./fixtures/test_read_format_rar5_stored.rar", import.meta.url).href;
const compressedRarUrl = new URL("./fixtures/test_read_format_rar5_compressed.rar", import.meta.url)
  .href;
const sevenUrl = new URL("./fixtures/test_read_format_7zip_lzma1.7z", import.meta.url).href;
// The compact reader opens its chapter picker as a sheet, which needs the sheet provider around it.
function render(ui: ReactElement) {
  const view = renderWithRegistries(<BottomSheetModalProvider>{ui}</BottomSheetModalProvider>);
  return {
    ...view,
    rerender: (next: ReactElement) =>
      view.rerender(<BottomSheetModalProvider>{next}</BottomSheetModalProvider>),
  };
}

const fixture = vi.hoisted(() => ({
  dark: false,
  enlarged: false,
  nativeViews: [] as WebViewProps[],
  nativeRuntime: null as ArchiveDecoderRuntime | null,
}));
// The package entry that browsers resolve lacks the modal sheet; the module build has it.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("react-native-webview", () => ({
  WebView: (props: WebViewProps) => {
    fixture.nativeViews.push(props);
    return null;
  },
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  function theme() {
    const current = fixture.dark ? darkTheme : lightTheme;
    return fixture.enlarged
      ? { ...current, fontSize: { ...current.fontSize, base: 22, sm: 18, lg: 24 } }
      : current;
  }
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: "lg" } }),
    UnistylesRuntime: { themeName: "light", getTheme: theme },
    withUnistyles: (Component: ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
    StyleSheet: {
      create: (styles: object | ((theme: Theme) => object)) => {
        if (typeof styles !== "function") return styles;
        const result = {};
        for (const key of Object.keys(styles(theme())))
          Object.defineProperty(result, key, {
            enumerable: true,
            get: () => (styles(theme()) as Record<string, unknown>)[key],
          });
        return result;
      },
    },
  };
});
beforeEach(async () => {
  await i18n.changeLanguage("en");
});
afterEach(() => {
  cleanup();
  fixture.dark = false;
  fixture.enlarged = false;
  fixture.nativeViews = [];
  fixture.nativeRuntime = null;
});
const paneStyle = { width: "100%", height: "100vh", display: "flex" };
test("themed archive tree, filter and inert selected HTML text at desktop and phone widths", async () => {
  await page.viewport(1200, 800);
  const bytes = zipSync({
    "notes/readme.html": strToU8("<h1>Selected member</h1><script>window.archiveAttack=1</script>"),
    "images/binary.bin": new Uint8Array([0, 1, 2]),
  });
  const view = render(
    <div style={paneStyle}>
      <ArchivePreview bytes={bytes} fileName="library.zip" />
    </div>,
  );
  await page.getByRole("treeitem", { name: "Preview notes/readme.html", exact: true }).click();
  await expect.element(page.getByText(/window.archiveAttack=1/)).toBeVisible();
  expect(
    page
      .getByRole("treeitem", { name: "Preview notes/readme.html", exact: true })
      .element()
      .getBoundingClientRect().top,
  ).toBeLessThan(window.innerHeight / 2);
  expect((window as unknown as Record<string, unknown>).archiveAttack).toBeUndefined();
  await page.screenshot({
    path: "../../../../../../../output/archive-ebook-preview-20261008/archive-light-desktop.png",
  });
  await page.getByRole("textbox", { name: "Filter archive members" }).fill("readme");
  await expect
    .element(page.getByRole("treeitem", { name: "Preview images/binary.bin" }))
    .not.toBeInTheDocument();
  fixture.dark = true;
  fixture.enlarged = true;
  await page.viewport(390, 844);
  await expect.element(page.getByRole("button", { name: "Back to files" })).toBeVisible();
  await page.getByRole("button", { name: "Back to files" }).click();
  await expect
    .element(page.getByRole("textbox", { name: "Filter archive members" }))
    .toHaveValue("readme");
  await page.screenshot({
    path: "../../../../../../../output/archive-ebook-preview-20261008/archive-dark-phone.png",
  });
  await page.getByRole("treeitem", { name: "Preview notes/readme.html", exact: true }).click();
  view.rerender(
    <div style={paneStyle}>
      <ArchivePreview bytes={bytes} fileName="library.zip" enabled={false} />
    </div>,
  );
  await expect.element(page.getByTestId("archive-preview")).not.toBeInTheDocument();
  view.rerender(
    <div style={paneStyle}>
      <ArchivePreview bytes={bytes.slice()} fileName="library.zip" />
    </div>,
  );
  await expect.element(page.getByRole("button", { name: "Back to files" })).toBeVisible();
  await expect.element(page.getByText(/window.archiveAttack=1/)).toBeVisible();
  await page.getByRole("button", { name: "Back to files" }).click();
  await expect
    .element(page.getByRole("textbox", { name: "Filter archive members" }))
    .toHaveValue("readme");
  await page.getByRole("textbox", { name: "Filter archive members" }).fill("");
  await page.getByRole("treeitem", { name: "Folder notes", exact: true }).click();
  await expect
    .element(page.getByRole("treeitem", { name: "Preview notes/readme.html", exact: true }))
    .not.toBeInTheDocument();
  view.rerender(
    <div style={paneStyle}>
      <ArchivePreview bytes={bytes} fileName="library.zip" enabled={false} />
    </div>,
  );
  view.rerender(
    <div style={paneStyle}>
      <ArchivePreview bytes={bytes.slice()} fileName="library.zip" />
    </div>,
  );
  await expect
    .element(page.getByRole("treeitem", { name: "Folder notes", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("treeitem", { name: "Preview notes/readme.html", exact: true }))
    .not.toBeInTheDocument();
});
test("EPUB readable chapter navigation, disable and same-name source replacement", async () => {
  await page.viewport(390, 844);
  fixture.dark = true;
  const bytes = ebookFixture();
  const view = render(
    <div style={paneStyle}>
      <EbookPreview bytes={bytes} fileName="book.epub" />
    </div>,
  );
  await expect
    .element(page.getByRole("radio", { name: "Layout", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  await page.getByRole("radio", { name: "Reading", exact: true }).click();
  await expect.element(page.getByRole("heading", { name: "A quiet beginning" })).toBeVisible();
  await page.getByRole("button", { name: "Next chapter" }).click();
  await expect.element(page.getByRole("heading", { name: "A second chapter" })).toBeVisible();
  await page.screenshot({
    path: "../../../../../../../output/archive-ebook-preview-20261008/ebook-dark-phone.png",
  });
  view.rerender(
    <div style={paneStyle}>
      <EbookPreview bytes={bytes} fileName="book.epub" enabled={false} />
    </div>,
  );
  await expect.element(page.getByTestId("ebook-preview")).not.toBeInTheDocument();
  view.rerender(
    <div style={paneStyle}>
      <EbookPreview bytes={bytes.slice()} fileName="book.epub" />
    </div>,
  );
  await expect.element(page.getByRole("heading", { name: "A second chapter" })).toBeVisible();
  view.rerender(
    <div style={paneStyle}>
      <EbookPreview
        bytes={ebookFixture({
          "OPS/first.xhtml": "<html><body><h1>Updated chapter</h1><p>New bytes.</p></body></html>",
        })}
        fileName="book.epub"
      />
    </div>,
  );
  await expect
    .element(page.getByRole("radio", { name: "Layout", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  await page.getByRole("radio", { name: "Reading", exact: true }).click();
  await expect.element(page.getByRole("heading", { name: "Updated chapter" })).toBeVisible();
});

test("AE-03 reports selected PNG decode failures rather than leaving a blank image", async () => {
  const valid = zipSync({ "pixel.png": pngFixture() });
  const view = render(
    <div style={paneStyle}>
      <ArchivePreview bytes={valid} fileName="images.zip" />
    </div>,
  );
  await page.getByRole("treeitem", { name: "Preview pixel.png", exact: true }).click();
  await expect.element(page.getByRole("img", { name: "pixel.png" })).toBeVisible();
  const bytes = zipSync({ "broken.png": pngFixture(false, true) });
  view.rerender(
    <div style={paneStyle}>
      <ArchivePreview bytes={bytes} fileName="images.zip" />
    </div>,
  );
  await page.getByRole("treeitem", { name: "Preview broken.png", exact: true }).click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("ARCHIVE_IMAGE_DECODE");
  await page.screenshot({
    path: "../../../../../../../output/archive-ebook-preview-20261008/archive-image-error.png",
  });
});

test("AE-01 authorized hide/show and equivalent buffers preserve archive detail and EPUB chapter scroll", async () => {
  await page.viewport(390, 844);
  const archiveBytes = zipSync({
    "chapter.txt": strToU8("A readable archived paragraph.\n".repeat(150)),
  });
  const archiveView = render(
    <div style={paneStyle}>
      <ArchivePreview bytes={archiveBytes} fileName="scroll.zip" />
    </div>,
  );
  await page.getByRole("treeitem", { name: "Preview chapter.txt", exact: true }).click();
  await expect.element(page.getByTestId("archive-member-scroll")).toBeVisible();
  const archiveScroll = page.getByTestId("archive-member-scroll").element() as HTMLElement;
  archiveScroll.scrollTop = 200;
  archiveScroll.dispatchEvent(new Event("scroll"));
  await expect.poll(() => archiveScroll.scrollTop).toBe(200);
  archiveView.rerender(
    <div style={paneStyle}>
      <ArchivePreview bytes={archiveBytes} fileName="scroll.zip" enabled={false} />
    </div>,
  );
  archiveView.rerender(
    <div style={paneStyle}>
      <ArchivePreview bytes={archiveBytes.slice()} fileName="scroll.zip" />
    </div>,
  );
  await expect
    .poll(() => (page.getByTestId("archive-member-scroll").element() as HTMLElement).scrollTop)
    .toBe(200);
  cleanup();
  const bookBytes = ebookFixture({
    "OPS/second.xhtml":
      "<html><body><h1>A second chapter</h1>" +
      "<p>A readable reflowed paragraph with enough room to scroll.</p>".repeat(100) +
      "</body></html>",
  });
  const bookView = render(
    <div style={paneStyle}>
      <EbookPreview bytes={bookBytes} fileName="scroll.epub" />
    </div>,
  );
  await page.getByRole("radio", { name: "Reading", exact: true }).click();
  await page.getByRole("button", { name: "Next chapter" }).click();
  await expect.element(page.getByRole("heading", { name: "A second chapter" })).toBeVisible();
  const bookScroll = page.getByTestId("ebook-chapter-scroll").element() as HTMLElement;
  bookScroll.scrollTop = 180;
  bookScroll.dispatchEvent(new Event("scroll"));
  await expect.poll(() => bookScroll.scrollTop).toBe(180);
  bookView.rerender(
    <div style={paneStyle}>
      <EbookPreview bytes={bookBytes} fileName="scroll.epub" enabled={false} />
    </div>,
  );
  bookView.rerender(
    <div style={paneStyle}>
      <EbookPreview bytes={bookBytes.slice()} fileName="scroll.epub" />
    </div>,
  );
  await expect
    .poll(() => (page.getByTestId("ebook-chapter-scroll").element() as HTMLElement).scrollTop)
    .toBe(180);
});

function NativeRuntimeHarness({ bytes }: { bytes: Uint8Array }) {
  const { runtime, decoderSurface } = useNativeArchiveRuntime(bytes, true, "native.rar");
  useEffect(() => {
    fixture.nativeRuntime = runtime;
  }, [runtime]);
  return decoderSurface;
}
test("AE-02 stale native WebView error and termination callbacks cannot settle the newer request", async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  render(<NativeRuntimeHarness bytes={bytes} />);
  await expect.poll(() => fixture.nativeRuntime).not.toBeNull();
  const first = fixture.nativeRuntime!.scan(bytes).catch((error) => String(error.code));
  await expect.poll(() => fixture.nativeViews.length).toBeGreaterThan(0);
  const old = fixture.nativeViews.at(-1)!;
  let completed = false;
  const second = fixture.nativeRuntime!.scan(bytes).then((result) => {
    completed = true;
    return result;
  });
  await expect.poll(() => fixture.nativeViews.at(-1) !== old).toBe(true);
  const current = fixture.nativeViews.at(-1)!;
  old.onError?.({} as Parameters<NonNullable<WebViewProps["onError"]>>[0]);
  old.onContentProcessDidTerminate?.(
    {} as Parameters<NonNullable<WebViewProps["onContentProcessDidTerminate"]>>[0],
  );
  await Promise.resolve();
  expect(completed).toBe(false);
  current.onMessage?.({
    nativeEvent: { data: JSON.stringify({ id: 2, ok: true, members: [] }) },
  } as Parameters<NonNullable<WebViewProps["onMessage"]>>[0]);
  expect(await first).toBe("ARCHIVE_CANCELLED");
  expect(await second).toEqual({ members: [] });
});
test("local disposable worker decodes actual RAR5 stored/compressed and 7Z LZMA", async () => {
  const runtime = createArchiveRuntime();
  for (const url of [rarUrl, compressedRarUrl, sevenUrl]) {
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const listing = await runtime.scan(bytes);
    const member = listing.members.find((m) => !m.directory)!;
    const result = await runtime.scan(bytes, member.path);
    expect(result.selected?.length).toBe(member.size);
    if (url === rarUrl)
      expect(new TextDecoder().decode(result.selected)).toBe("hello libarchive test suite!\n");
  }
  const controller = new AbortController();
  controller.abort();
  await expect(
    createArchiveRuntime(controller.signal).scan(new Uint8Array()),
  ).rejects.toMatchObject({ code: "ARCHIVE_CANCELLED" });
});
test("self-contained native WebView bridge payload decodes RAR without network access", async () => {
  const bytes = new Uint8Array(await (await fetch(rarUrl)).arrayBuffer());
  const frame = document.createElement("iframe");
  frame.style.display = "none";
  frame.sandbox.add("allow-scripts", "allow-same-origin");
  frame.srcdoc = NATIVE_ARCHIVE_DECODER_HTML.replace(
    "<script>",
    '<script>window.ReactNativeWebView={postMessage(value){parent.postMessage({archiveNativeBridge:value},"*")}};</script><script>',
  );
  const ready = new Promise<void>((resolve) => {
    frame.addEventListener("load", () => resolve(), { once: true });
  });
  document.body.append(frame);
  await ready;
  try {
    const answer = new Promise<{ ok: boolean; selected: string }>((resolve, reject) => {
      const timer = setTimeout(() => {
        window.removeEventListener("message", receive);
        reject(new Error("Native decoder bridge timeout"));
      }, 10000);
      function receive(event: MessageEvent) {
        if (event.source !== frame.contentWindow || !event.data.archiveNativeBridge) return;
        const result = JSON.parse(event.data.archiveNativeBridge);
        if (result.id !== 17) return;
        clearTimeout(timer);
        window.removeEventListener("message", receive);
        resolve(result);
      }
      window.addEventListener("message", receive);
    });
    frame.contentWindow!.postMessage(
      JSON.stringify({
        id: 17,
        bytes: btoa(String.fromCharCode(...bytes)),
        selected: "helloworld.txt",
      }),
      "*",
    );
    const result = await answer;
    expect(result.ok).toBe(true);
    expect(atob(result.selected)).toBe("hello libarchive test suite!\n");
  } finally {
    frame.remove();
  }
});

test("reader redesign: CSV/text modes, binary state and selected source replacement", async () => {
  await page.viewport(390, 844);
  const bytes = zipSync({
    "data.csv": strToU8("name,count\nAlpha,2"),
    "blob.bin": new Uint8Array([0, 1]),
  });
  const view = render(
    <div style={paneStyle}>
      <ArchivePreview bytes={bytes} fileName="data.zip" />
    </div>,
  );
  await page.getByRole("treeitem", { name: "Preview data.csv", exact: true }).click();
  await expect.element(page.getByText("Alpha", { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Copy text", exact: true }))
    .not.toBeDisabled();
  await page.getByTestId("archive-member-view").getByText("Text", { exact: true }).click();
  await expect.element(page.getByText(/name,count/)).toBeVisible();
  view.rerender(
    <div style={paneStyle}>
      <ArchivePreview bytes={bytes} fileName="data.zip" enabled={false} />
    </div>,
  );
  await expect.element(page.getByTestId("archive-preview")).not.toBeInTheDocument();
  view.rerender(
    <div style={paneStyle}>
      <ArchivePreview bytes={bytes.slice()} fileName="data.zip" />
    </div>,
  );
  await expect.element(page.getByText(/name,count/)).toBeVisible();
  await page.getByRole("button", { name: "Back to files", exact: true }).click();
  await page.getByRole("treeitem", { name: "Preview blob.bin", exact: true }).click();
  await expect
    .element(page.getByText("No preview for this file type", { exact: true }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Copy text", exact: true })).toBeDisabled();
  await expect.element(page.getByRole("button", { name: "Save file", exact: true })).toBeDisabled();
  view.rerender(
    <div style={paneStyle}>
      <ArchivePreview
        bytes={zipSync({ "replacement.txt": strToU8("New source") })}
        fileName="data.zip"
      />
    </div>,
  );
  await expect
    .element(page.getByRole("treeitem", { name: "Preview replacement.txt", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("No preview for this file type", { exact: true }))
    .not.toBeInTheDocument();
});

test("reader redesign: EPUB find query survives hide and resets with source", async () => {
  await page.viewport(390, 844);
  const bytes = ebookFixture();
  const renderBook = (input: Uint8Array, enabled = true) => (
    <div style={paneStyle}>
      <ReaderPreferencesProvider>
        <EbookPreview bytes={input} fileName="find.epub" enabled={enabled} />
      </ReaderPreferencesProvider>
    </div>
  );
  const view = render(renderBook(bytes));
  await page.getByRole("radio", { name: "Reading", exact: true }).click();
  await expect.element(page.getByRole("heading", { name: "A quiet beginning" })).toBeVisible();
  await page.getByTestId("reader-find-toggle").click();
  await page.getByRole("textbox", { name: "Find in document", exact: true }).fill("readable");
  await expect.element(page.getByText("1 of 1", { exact: true }).first()).toBeVisible();
  view.rerender(renderBook(bytes, false));
  await expect.element(page.getByTestId("ebook-preview")).not.toBeInTheDocument();
  view.rerender(renderBook(bytes.slice()));
  await expect
    .element(page.getByRole("textbox", { name: "Find in document", exact: true }))
    .toHaveValue("readable");
  await page.getByRole("button", { name: "Next chapter", exact: true }).click();
  await expect.element(page.getByRole("heading", { name: "A second chapter" })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Next chapter", exact: true }))
    .toBeDisabled();
  view.rerender(
    renderBook(
      ebookFixture({ "OPS/first.xhtml": "<html><body><h1>Replacement book</h1></body></html>" }),
    ),
  );
  await expect
    .element(page.getByRole("radio", { name: "Layout", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  await page.getByRole("radio", { name: "Reading", exact: true }).click();
  await expect.element(page.getByRole("heading", { name: "Replacement book" })).toBeVisible();
  await expect
    .element(page.getByRole("textbox", { name: "Find in document", exact: true }))
    .not.toBeInTheDocument();
  await page.getByRole("button", { name: "Current chapter", exact: true }).click();
  await expect.element(page.getByText("Chapter 2", { exact: true })).toBeVisible();
});

test("reader redesign: host actions remain available on decoder failure", async () => {
  const download = vi.fn();
  render(
    <div style={paneStyle}>
      <ReaderChromeProvider sizeLabel="3 B" onDownload={download}>
        <ArchivePreview bytes={new Uint8Array([0, 1, 2])} fileName="broken.zip" />
      </ReaderChromeProvider>
    </div>,
  );
  await expect.element(page.getByRole("alert")).toBeVisible();
  await expect.element(page.getByText("3 B", { exact: true })).toBeVisible();
  await page.getByTestId("reader-more").click();
  await page.getByText("Download", { exact: true }).click();
  expect(download).toHaveBeenCalledTimes(1);
});
