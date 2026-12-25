import { describe, expect, it } from "vitest";
import { classifyDownloadFailure, DownloadFailure, redactDownloadDetail } from "./failure";

describe("classifyDownloadFailure", () => {
  const wrapped = (code: string) =>
    new Error(`Error invoking remote method 'amble:file-download': Error: ${code}`);
  it.each([
    [wrapped("DOWNLOAD_DISK_FULL"), "DOWNLOAD_DISK_FULL"],
    [wrapped("DOWNLOAD_SAVE_FAILED"), "DOWNLOAD_SAVE_FAILED"],
    [new Error("DOWNLOAD_DENIED"), "DOWNLOAD_DENIED"],
    [new Error("DOWNLOAD_LIMIT"), "DOWNLOAD_LIMIT"],
    [new Error("DOWNLOAD_FAILED"), "DOWNLOAD_FAILED"],
    [new Error("ENOSPC: no space left on device"), "DOWNLOAD_DISK_FULL"],
    [new Error("EACCES: permission denied, open"), "DOWNLOAD_DESTINATION_DENIED"],
    [new Error("EPERM: operation not permitted, rename"), "DOWNLOAD_DESTINATION_DENIED"],
    [new Error("EBUSY: resource busy or locked"), "DOWNLOAD_DESTINATION_BUSY"],
    [new Error("ENAMETOOLONG: name too long"), "DOWNLOAD_DESTINATION_INVALID"],
    [new Error("ENOENT: no such file or directory"), "DOWNLOAD_DESTINATION_MISSING"],
    [new Error("read ECONNRESET"), "DOWNLOAD_NETWORK"],
    [new Error("WebSocket closed"), "DOWNLOAD_NETWORK"],
    [new Error("fetch failed"), "DOWNLOAD_NETWORK"],
    [new Error("Timeout waiting for message (30000ms)"), "DOWNLOAD_TIMEOUT"],
    [new Error("connect ETIMEDOUT"), "DOWNLOAD_TIMEOUT"],
    [new Error("something unexpected"), "DOWNLOAD_FAILED"],
    ["plain string", "DOWNLOAD_FAILED"],
  ])("%s -> %s", (error, code) => {
    expect(classifyDownloadFailure(error).code).toBe(code);
  });
  it("prefers the OS error code property over message text", () => {
    const error = Object.assign(new Error("write failed"), { code: "ENOSPC" });
    expect(classifyDownloadFailure(error).code).toBe("DOWNLOAD_DISK_FULL");
  });
  it("uses the explicit code of a DownloadFailure and its detail", () => {
    const result = classifyDownloadFailure(new DownloadFailure("DOWNLOAD_HTTP_FAILED", "HTTP 404"));
    expect(result).toEqual({ code: "DOWNLOAD_HTTP_FAILED", detail: "HTTP 404" });
  });
  it("redacts home directories, URLs and tokens", () => {
    const text = redactDownloadDetail(
      `C:\\Users\\user\\a.zip /Users/user/b https://h:1/api/files/download?token=abc Bearer abc.def ${"x".repeat(60)}`,
    );
    expect(text).not.toMatch(/Jon|jon|abc\.def|https/);
    expect(text.length).toBeLessThanOrEqual(300);
  });
});
