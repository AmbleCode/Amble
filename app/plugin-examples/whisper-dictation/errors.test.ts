import { expect, test } from "vitest";
import { publicWhisperError, whisperDiagnostic } from "./server/errors";

test("public errors retain only allowlisted diagnostic causes and exclude native secrets", () => {
  const native = Object.assign(new Error("C:/private/model token=secret"), { code: "EACCES" });
  const failure = publicWhisperError(native, "WHISPER_CONFIGURATION_INVALID");
  expect(failure.message).toBe("WHISPER_CONFIGURATION_INVALID");
  expect(failure.cause).toBeInstanceOf(Error);
  expect((failure.cause as Error).message).toBe("WHISPER_CAUSE_EACCES");
  expect((failure.cause as Error).cause).toBeUndefined();
  expect(failure.stack).not.toContain("private/model");
  expect((failure.cause as Error).stack).not.toContain("token=secret");
});

test("parse and unknown failures have bounded sanitized causes, without widening public diagnostics", () => {
  const parse = publicWhisperError(
    new SyntaxError("private input token=secret"),
    "WHISPER_CONFIGURATION_INVALID",
  );
  expect((parse.cause as Error).message).toBe("WHISPER_CAUSE_INVALID_JSON");
  const unknown = publicWhisperError(
    { code: "C:/private", message: "token=secret" },
    "WHISPER_STORAGE_UNAVAILABLE",
  );
  expect((unknown.cause as Error).message).toBe("WHISPER_CAUSE_REDACTED");
  expect(whisperDiagnostic(new Error("WHISPER_BUSY"), "WHISPER_STORAGE_UNAVAILABLE")).toBe(
    "WHISPER_BUSY",
  );
  expect(
    whisperDiagnostic(new Error("WHISPER_BUSY token=secret"), "WHISPER_STORAGE_UNAVAILABLE"),
  ).toBe("WHISPER_STORAGE_UNAVAILABLE");
});
