import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { ActionRegistryProvider, createActionRegistry, createActionScopeStore } from "@/actions";
import { i18n } from "@/i18n/i18next";
import { legalDocuments } from "./documents";
import { LegalSection } from "./index";
import { loadLegalDocumentText } from "./load-text";

void i18n;
afterEach(cleanup);

/** The longest run of text the renderer has to lay out as one block. */
function largestTextNode(): number {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let largest = 0;
  while (walker.nextNode()) largest = Math.max(largest, walker.currentNode.nodeValue?.length ?? 0);
  return largest;
}

const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

async function until(condition: () => boolean) {
  const deadline = performance.now() + 30_000;
  while (!condition()) {
    if (performance.now() > deadline) throw new Error("timed out");
    await frame();
  }
}

/** Scrolls the open document to its end, collecting every block as it is drawn. */
async function readByScrolling(): Promise<string> {
  const blocks = new Map<number, string>();
  const collect = () => {
    for (const node of document.querySelectorAll<HTMLElement>('[data-testid^="legal-block-"]')) {
      blocks.set(Number(node.dataset.testid!.slice("legal-block-".length)), node.textContent ?? "");
    }
  };
  await until(() => document.querySelector('[data-testid="legal-block-0"]') !== null);
  const scroller = document.querySelector<HTMLElement>('[data-testid="legal-document"]')!;
  let stalled = 0;
  while (stalled < 10) {
    collect();
    const before = `${blocks.size}:${scroller.scrollTop}:${scroller.scrollHeight}`;
    scroller.scrollTop += scroller.clientHeight;
    scroller.dispatchEvent(new Event("scroll"));
    await frame();
    // The list draws in batches, so give a stuck position time before calling it the end.
    if (stalled > 0) await new Promise((resolve) => setTimeout(resolve, 100));
    collect();
    const after = `${blocks.size}:${scroller.scrollTop}:${scroller.scrollHeight}`;
    stalled = before === after ? stalled + 1 : 0;
  }
  const ordered = [...blocks.keys()].sort((a, b) => a - b);
  expect(ordered).toEqual(ordered.map((_, index) => index));
  return ordered.map((index) => blocks.get(index)).join("\n");
}

test("every full-size notice is readable without laying it out as one block", async () => {
  const scopes = createActionScopeStore();
  const actions = createActionRegistry({ scopes });
  const view = render(
    <ActionRegistryProvider actions={actions} scopes={scopes}>
      <LegalSection />
    </ActionRegistryProvider>,
  );
  fireEvent.click(view.getByTestId("open-third-party-licenses"));

  for (const entry of legalDocuments) {
    const expected = await loadLegalDocumentText(entry.file);
    const scroller = document.querySelector<HTMLElement>('[data-testid="legal-document"]');
    if (scroller) scroller.scrollTop = 0;
    fireEvent.click(await view.findByRole("button", { name: entry.title }));
    await until(() => (document.body.textContent ?? "").includes(expected.slice(0, 200)));
    expect(largestTextNode()).toBeLessThan(20_000);
    expect(await readByScrolling()).toBe(expected);
  }
}, 600_000);
