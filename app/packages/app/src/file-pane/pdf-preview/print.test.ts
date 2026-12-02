/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
import { createPdfPrintSession } from "./print.web";

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

test.each([
  { action: "page", number: 1, image: "https://example.invalid/leak", width: 300, height: 200 },
  { action: "page", number: 2, image: "data:image/png;base64,AAAA", width: 300, height: 200 },
  {
    action: "page",
    number: 1,
    image: "data:image/svg+xml,<svg onload='alert(1)'/>",
    width: 300,
    height: 200,
  },
  { action: "page", number: 1, image: "data:image/png;base64,AAAA", width: Infinity, height: 200 },
  { action: "complete" },
])("refuses invalid or incomplete print data before printing: %j", (data) => {
  const result = vi.fn();
  const session = createPdfPrintSession("PDF", result);
  session.receive({ action: "begin", pages: 2 });
  expect(document.querySelector("iframe")).not.toBeNull();
  session.receive(data);
  expect(result).toHaveBeenCalledWith(false);
  expect(document.querySelector("iframe")).toBeNull();
});

test("refuses oversized print preparation and cleans up abandoned or cancelled work", () => {
  vi.useFakeTimers();
  const result = vi.fn();
  const session = createPdfPrintSession("PDF", result);
  session.receive({ action: "begin", pages: 10001 });
  expect(document.querySelector("iframe")).toBeNull();
  expect(result).toHaveBeenCalledWith(false);
  session.receive({ action: "begin", pages: 2 });
  vi.advanceTimersByTime(120000);
  expect(document.querySelector("iframe")).toBeNull();
  session.receive({ action: "begin", pages: 2 });
  session.receive({ action: "cancel" });
  expect(document.querySelector("iframe")).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});
