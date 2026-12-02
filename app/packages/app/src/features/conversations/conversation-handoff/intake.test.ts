import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { CONVERSATION_FILE_MAX_BYTES, readConversationExport } from "./intake";

const conversation = JSON.stringify([
  { title: "Timer design", messages: [{ role: "user", content: "Make the timer readable" }] },
]);
const read = (bytes: Uint8Array, name = "history.zip") =>
  readConversationExport(bytes, name, "chatgpt");
function directory(bytes: Uint8Array): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    bytes.length - 6,
    true,
  );
}

describe("conversation export intake", () => {
  it("reads text and JSON files through the same review parser, including a UTF-8 BOM", () => {
    expect(read(strToU8("\uFEFF" + conversation), "conversations.json")).toMatchObject({
      status: "ready",
      parsed: {
        conversations: [{ title: "Timer design", transcript: "You:\nMake the timer readable" }],
      },
    });
    expect(read(strToU8("You: a previous conversation"), "chat.txt")).toMatchObject({
      status: "ready",
      parsed: { conversations: [{ transcript: "You: a previous conversation" }] },
    });
  });
  it("reads supported JSON in a ZIP, omitting account metadata, HTML and attachments", () => {
    const bytes = zipSync({
      "export/conversations.json": strToU8(conversation),
      "user.json": strToU8('{"email":"private@example.test"}'),
      "chat.html": strToU8("<p>history</p>"),
      "image.png": new Uint8Array([1, 2]),
      "README.txt": strToU8("Export instructions"),
    });
    const result = read(bytes);
    expect(result).toMatchObject({
      status: "ready",
      ignoredFiles: 4,
      parsed: { conversations: [{ title: "Timer design" }] },
    });
    expect(JSON.stringify(result)).not.toContain("private@example.test");
  });
  it("combines supported conversation files without duplicate selector identities", () => {
    const result = read(
      zipSync(
        { "first.json": strToU8(conversation), "second.json": strToU8(conversation) },
        { level: 0 },
      ),
    );
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("Expected reviewed conversations");
    expect(result.parsed.conversations.map((row) => row.id)).toEqual(["0:0", "1:0"]);
  });
  it.each([
    "../../conversations.json",
    "/conversations.json",
    "C:/conversations.json",
    "folder/../conversations.json",
    "folder\\conversations.json",
    "folder//conversations.json",
  ])("rejects unsafe archive path %s before decompression", (name) => {
    expect(read(zipSync({ [name]: strToU8(conversation) }))).toEqual({
      status: "invalid",
      code: "unsafeArchive",
    });
  });
  it("rejects case-equivalent duplicate entries", () => {
    expect(
      read(zipSync({ "CHAT.json": strToU8(conversation), "chat.json": strToU8(conversation) })),
    ).toEqual({ status: "invalid", code: "unsafeArchive" });
  });
  it("rejects a symlink entry even when its name looks like a conversation", () => {
    const bytes = zipSync({ "chat.json": strToU8(conversation) });
    new DataView(bytes.buffer).setUint32(directory(bytes) + 38, 0xa0000000, true);
    expect(read(bytes)).toEqual({ status: "invalid", code: "unsafeArchive" });
  });
  it("rejects compressed, entry-count and declared expansion limits before parsing", () => {
    expect(read(new Uint8Array(CONVERSATION_FILE_MAX_BYTES + 1))).toEqual({
      status: "invalid",
      code: "fileTooLarge",
    });
    const count = zipSync({ "chat.json": strToU8(conversation) });
    new DataView(count.buffer).setUint16(count.length - 14, 2_001, true);
    new DataView(count.buffer).setUint16(count.length - 12, 2_001, true);
    expect(read(count)).toEqual({ status: "invalid", code: "archiveTooLarge" });
    const expanded = zipSync({ "image.bin": new Uint8Array() });
    new DataView(expanded.buffer).setUint32(directory(expanded) + 24, 65 * 1024 * 1024, true);
    expect(read(expanded)).toEqual({ status: "invalid", code: "archiveTooLarge" });
  });
  it("caps a lying decompressed-size declaration using streaming actual byte counts", () => {
    const bytes = zipSync({ "chat.txt": strToU8("You: " + "a".repeat(200_000)) });
    new DataView(bytes.buffer).setUint32(directory(bytes) + 24, 8, true);
    expect(read(bytes)).toEqual({ status: "invalid", code: "archiveTooLarge" });
  });
  it("rejects corrupt CRC, incomplete ZIPs and encrypted entries without leaking contents", () => {
    const corrupted = zipSync({ "chat.json": strToU8(conversation) });
    new DataView(corrupted.buffer).setUint32(directory(corrupted) + 16, 0, true);
    expect(read(corrupted)).toEqual({ status: "invalid", code: "invalidArchive" });
    expect(read(corrupted.subarray(0, 10))).toEqual({ status: "invalid", code: "invalidArchive" });
    const encrypted = zipSync({ "chat.json": strToU8(conversation) });
    new DataView(encrypted.buffer).setUint16(directory(encrypted) + 8, 1, true);
    expect(read(encrypted)).toEqual({ status: "invalid", code: "invalidArchive" });
  });
  it("rejects unsupported formats and retains the parser's JSON validation", () => {
    expect(read(strToU8("<p>history</p>"), "chat.html")).toEqual({
      status: "invalid",
      code: "unsupportedFile",
    });
    expect(read(strToU8("{broken"), "chat.json")).toEqual({
      status: "invalid",
      code: "invalidJson",
    });
    expect(read(zipSync({ "photo.png": new Uint8Array([1]) }))).toEqual({
      status: "invalid",
      code: "unsupportedFile",
    });
  });
  it("enforces the existing total conversation bound across multiple ZIP entries", () => {
    const many = JSON.stringify(
      Array.from({ length: 251 }, () => ({ messages: [{ role: "user", content: "hello" }] })),
    );
    expect(read(zipSync({ "first.json": strToU8(many), "second.json": strToU8(many) }))).toEqual({
      status: "invalid",
      code: "tooLarge",
    });
  });
});
