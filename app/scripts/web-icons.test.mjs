import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// A tree sync once left these icons as empty files and nothing failed.
const publicFile = (name) => new URL(`../packages/app/public/${name}`, import.meta.url);

function pngSize(name) {
  const bytes = readFileSync(publicFile(name));
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${name} is not a PNG`);
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

test("every manifest icon is a PNG of its declared size", () => {
  const { icons } = JSON.parse(readFileSync(publicFile("manifest.json"), "utf8"));
  for (const { src, sizes } of icons) assert.equal(pngSize(src.slice(1)), sizes, src);
});

test("the home screen and sign-in email icons are real images", () => {
  assert.equal(pngSize("apple-touch-icon.png"), "180x180");
  assert.equal(pngSize("amble-logo.png"), "1024x1024");
});
