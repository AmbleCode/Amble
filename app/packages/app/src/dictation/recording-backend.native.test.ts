import { describe, expect, it, vi } from "vitest";
import { createRecordingBackend } from "./recording-backend.native";

const files = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-file-system", () => {
  class File {
    readonly name: string;
    constructor(_directory: unknown, name: string) {
      this.name = name;
    }
    get exists() {
      return files.has(this.name);
    }
    create() {
      files.set(this.name, "");
    }
    write(content: string, options?: { append?: boolean }) {
      files.set(this.name, options?.append ? files.get(this.name) + content : content);
    }
    async text() {
      return files.get(this.name) ?? "";
    }
    delete() {
      files.delete(this.name);
    }
  }
  class Directory {
    exists = true;
    create() {}
    list() {
      return [...files.keys()].map((name) => new File(this, name));
    }
  }
  return { Directory, File, Paths: { document: "documents" } };
});

const recording = { id: "1-a", serverId: "host", chatKey: "chat", createdAt: 1 };

describe("recordings on a phone", () => {
  it("reads back what was written, and removes it", async () => {
    const backend = createRecordingBackend();
    await backend.append(recording, 0, "AAAA");
    await backend.append(recording, 1, "BBBB");
    expect(await backend.list()).toEqual([recording]);
    expect(await backend.read(recording.id)).toEqual(["AAAA", "BBBB"]);
    await backend.remove(recording.id);
    expect(await backend.list()).toEqual([]);
  });

  it("drops a segment cut short by the app closing mid-write", async () => {
    const backend = createRecordingBackend();
    await backend.append(recording, 0, "AAAA");
    files.set("1-a.dictation", `${files.get("1-a.dictation")}BB`);
    expect(await backend.read(recording.id)).toEqual(["AAAA"]);
  });
});
