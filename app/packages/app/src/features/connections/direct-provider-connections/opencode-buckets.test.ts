import { describe, expect, test } from "vitest";
import { openCodeBucketForSource } from "./opencode-buckets";

describe("OpenCode account buckets", () => {
  test("maps key sources and native services to the same bucket", () => {
    expect(openCodeBucketForSource("opencode-go")?.label).toBe("OpenCode Go");
    expect(openCodeBucketForSource("opencode")?.label).toBe("OpenCode Zen");
    expect(openCodeBucketForSource("opencode-zen")?.label).toBe("OpenCode Zen");
    expect(openCodeBucketForSource("groq")).toBeUndefined();
  });
});
