/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";

void i18n;
import { LegalSection } from "./index";
import { legalDocumentTexts } from "./legal-text.generated";

const load = vi.hoisted(() => vi.fn());
vi.mock("./load-document", () => ({ loadLegalDocument: load }));
vi.mock("./documents", () => ({
  legalDocuments: [
    { file: "third-party-notices.txt", title: "Third-party notices", text: "Notices" },
    {
      file: "PASEO-LICENSE.txt",
      title: "Paseo application foundation",
      text: "Copyright retained",
    },
  ],
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ onPress, children }: { onPress: () => void; children: React.ReactNode }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  FULL_SHEET_SNAP_POINTS: ["92%"],
  AdaptiveModalSheet: ({
    visible,
    children,
    onClose,
  }: {
    visible: boolean;
    children: React.ReactNode;
    onClose: () => void;
  }) =>
    visible ? (
      <div role="dialog">
        <button type="button" onClick={onClose}>
          Close
        </button>
        {children}
      </div>
    ) : null,
}));
const openExternal = vi.hoisted(() => vi.fn());
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: openExternal }));
beforeEach(() => {
  vi.stubGlobal("React", React);
  load.mockReset().mockImplementation(async (document: { text: string }) => document.text);
  openExternal.mockClear();
});
afterEach(cleanup);

it("links the first-party privacy policy from the legal controls", () => {
  const view = render(<LegalSection />);
  fireEvent.click(view.getByRole("button", { name: "Privacy policy" }));
  expect(openExternal).toHaveBeenCalledWith("https://www.amblecode.com/privacy.html");
});

it("links the terms of Amble's own code from the legal controls", () => {
  const view = render(<LegalSection />);
  fireEvent.click(view.getByRole("button", { name: "Source available licence" }));
  expect(openExternal).toHaveBeenCalledWith("https://polyformproject.org/licenses/shield/1.0.0");
});

it("opens offline notices and lets the user read a separate retained license", async () => {
  const view = render(<LegalSection />);
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Third-party licenses" }));
  await waitFor(() => expect(view.getByText("Notices")).toBeTruthy());
  expect(view.getByText(/not a complete inventory/)).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Paseo application foundation" }));
  await waitFor(() => expect(view.getByText("Copyright retained")).toBeTruthy());
  fireEvent.click(view.getByRole("button", { name: "Close" }));
  expect(view.queryByRole("dialog")).toBeNull();
});

it("shows safe failure text and retries a failed local read", async () => {
  load.mockRejectedValueOnce(new Error("private-path"));
  const view = render(<LegalSection />);
  fireEvent.click(view.getByRole("button", { name: "Third-party licenses" }));
  await waitFor(() => expect(view.getByText(/LEGAL_NOTICES_UNAVAILABLE/)).toBeTruthy());
  expect(view.queryByText("private-path")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(view.getByText("Notices")).toBeTruthy());
});

it("never lays out the full-size notices as one block of text", async () => {
  const text = legalDocumentTexts["third-party-notices.txt"];
  load.mockResolvedValue(text);
  const view = render(<LegalSection />);
  fireEvent.click(view.getByRole("button", { name: "Third-party licenses" }));
  await waitFor(() => expect(view.baseElement.textContent).toContain(text.slice(0, 200)));
  const walker = document.createTreeWalker(view.baseElement, NodeFilter.SHOW_TEXT);
  let largest = 0;
  while (walker.nextNode()) largest = Math.max(largest, walker.currentNode.nodeValue?.length ?? 0);
  expect(largest).toBeLessThan(20_000);
});
