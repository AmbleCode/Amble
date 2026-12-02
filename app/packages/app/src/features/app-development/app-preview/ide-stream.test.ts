import { expect, test } from "vitest";
import { mayStreamIde } from "./ide-stream";

const client = (features: Record<string, boolean>, isConnected = true) => ({
  isConnected,
  getLastServerInfoMessage: () => ({ features }),
});

test("IDE streaming needs a connected host that advertises rendered previews and the IDE", () => {
  expect(mayStreamIde(client({ previewRendered: true, previewRenderedIde: true }))).toBe(true);
  expect(mayStreamIde(client({ previewRendered: true }))).toBe(false);
  expect(mayStreamIde(client({ previewRenderedIde: true }))).toBe(false);
  expect(mayStreamIde(client({ previewRendered: true, previewRenderedIde: true }, false))).toBe(
    false,
  );
  expect(mayStreamIde(null)).toBe(false);
});
