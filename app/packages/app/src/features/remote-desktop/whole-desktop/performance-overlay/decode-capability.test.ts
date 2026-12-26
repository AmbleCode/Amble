import { expect, test } from "vitest";
import { decodeCapabilityText, measureDecodeCapability } from "./decode-capability";

test("reports hardware, software and missing decoders as measured", async () => {
  const seen: string[] = [];
  const capability = await measureDecodeCapability({
    async decodingInfo(config) {
      const type = (config as { video: { contentType: string } }).video.contentType;
      seen.push(type);
      if (type.includes("hvc1")) return { supported: true, powerEfficient: true };
      if (type.includes("av01")) return { supported: true, powerEfficient: false };
      return { supported: false, powerEfficient: false };
    },
  });
  expect(capability).toEqual({ hevcMain10: "hardware", av110Bit: "software", vp9Profile2: "none" });
  expect(seen).toHaveLength(3);
  expect(decodeCapabilityText(capability)).toBe(
    "10-bit decode: HEVC Main10 hardware · AV1 software only · VP9 profile 2 no",
  );
});

test("a failing or missing API is unknown, never a claim of support", async () => {
  expect(
    await measureDecodeCapability({
      decodingInfo: () => Promise.reject(new Error("blocked")),
    }),
  ).toEqual({ hevcMain10: "unknown", av110Bit: "unknown", vp9Profile2: "unknown" });
  expect(await measureDecodeCapability(undefined)).toEqual({
    hevcMain10: "unknown",
    av110Bit: "unknown",
    vp9Profile2: "unknown",
  });
  expect(decodeCapabilityText(null)).toBeNull();
});
