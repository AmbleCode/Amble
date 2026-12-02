import pino from "pino";
import { describe, expect, it } from "vitest";
import { redactingLogOptions } from "./log-options.js";

function capture() {
  const lines: string[] = [];
  const logger = pino(
    { ...redactingLogOptions(pino.stdSerializers.err) },
    { write: (line: string) => void lines.push(line) },
  );
  return { logger, lines };
}

const KEY = "sk-abcdefghijklmnopqrstuvwx";

describe("redacting log options", () => {
  it("masks credentials in the message and in string fields", () => {
    const { logger, lines } = capture();
    logger.info(
      { url: "https://h.test/x?api_key=hunter2hunter2", nested: { token: KEY } },
      `used ${KEY}`,
    );
    const out = lines.join("");
    expect(out).not.toContain(KEY);
    expect(out).not.toContain("hunter2hunter2");
    expect(out).toContain("[redacted]");
  });

  it("masks credentials inside a serialized error but keeps its shape", () => {
    const { logger, lines } = capture();
    logger.error({ err: new Error(`request failed with Authorization: Bearer ${KEY}`) }, "failed");
    const out = JSON.parse(lines[0]!);
    expect(out.err.type).toBe("Error");
    expect(JSON.stringify(out.err)).not.toContain(KEY);
    expect(out.msg).toBe("failed");
  });

  it("leaves ordinary text and non-string fields alone", () => {
    const { logger, lines } = capture();
    logger.info({ count: 3, ok: true }, "started on port 6767");
    const out = JSON.parse(lines[0]!);
    expect(out).toMatchObject({ count: 3, ok: true, msg: "started on port 6767" });
  });
});
