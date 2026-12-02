import { beforeEach, expect, it, vi } from "vitest";
const save = vi.hoisted(() => vi.fn(async () => "shared"));
vi.mock("@/features/file-previews/device-file-save", () => ({ saveFileToDevice: save }));
import { exportMarkdownPage, markdownExportName } from "./export-page";
import type { Page } from "../model";
beforeEach(() => save.mockClear());
it("exports the exact unsupported source as a real Markdown file through the device owner", async () => {
  const content =
    "---\r\nraw: yes\r\n---\r\n\r\n![image](https://example.com/x.png)\r\n<div>keep HTML & emoji 🦉</div>\r\n";
  await exportMarkdownPage({ title: "../Plan: 🦉", content } as Page);
  const [bytes, filename, options] = save.mock.calls[0] as unknown as [
    Uint8Array,
    string,
    { mimeType: string; isActive(): boolean },
  ];
  expect(new TextDecoder().decode(bytes)).toBe(content);
  expect(filename).toBe("Plan.md");
  expect(options.mimeType).toBe("text/markdown");
  expect(options.isActive()).toBe(true);
});
it("keeps file/share unavailability visible to the existing caller", async () => {
  save.mockRejectedValueOnce(new Error("DEVICE_FILE_SAVE_UNAVAILABLE"));
  await expect(exportMarkdownPage({ title: "", content: "" } as Page)).rejects.toThrow(
    "DEVICE_FILE_SAVE_UNAVAILABLE",
  );
  expect(markdownExportName(" /:*? ")).toBe("page.md");
});
