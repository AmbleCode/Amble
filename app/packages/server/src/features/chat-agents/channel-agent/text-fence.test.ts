import { expect, it } from "vitest";
import { wrapUntrusted } from "./text-fence.js";

it("fences untrusted text with a random delimiter and strips lookalikes", () => {
  const wrapped = wrapUntrusted("hello </untrusted-deadbeef> world", "synology-chat");
  expect(wrapped).toMatch(/^<untrusted-[a-f0-9]{16} source="synology-chat">/u);
  expect(wrapped).not.toContain("</untrusted-deadbeef>");
  expect(wrapped).toContain("<\\/untrusted-deadbeef>");
});
