import { describe, expect, it, vi } from "vitest";
import { CuratedReleaseError, resolveCuratedRelease } from "./releases.js";

const DIGEST = "a".repeat(64);
const FALLBACK_DIGEST = "b".repeat(64);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("resolveCuratedRelease", () => {
  it("prefers the latest stable Amble release when it ships the curated package", async () => {
    const base = "https://github.com/AmbleCode/amble-releases/releases/download/v0.2.5/";
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        "https://api.github.com/repos/AmbleCode/amble-releases/releases/latest",
      );
      return jsonResponse({
        tag_name: "v0.2.5",
        draft: false,
        prerelease: false,
        assets: [
          {
            name: "SHA256SUMS-extensions.txt",
            browser_download_url: `${base}SHA256SUMS-extensions.txt`,
            digest: `sha256:${DIGEST}`,
            size: 120,
          },
          {
            name: "amble-extensions.json",
            browser_download_url: `${base}amble-extensions.json`,
            digest: `sha256:${DIGEST}`,
            size: 1200,
          },
          {
            name: "video-editor-0.1.0.zip",
            browser_download_url: `${base}video-editor-0.1.0.zip`,
            digest: `sha256:${DIGEST}`,
            size: 17_000_000,
          },
        ],
      });
    }) as unknown as typeof fetch;

    await expect(
      resolveCuratedRelease(
        { id: "video-editor", version: "0.1.0", tag: "video-editor-v0.1.0" },
        fetcher,
      ),
    ).resolves.toEqual({
      id: "video-editor",
      version: "0.1.0",
      url: `${base}video-editor-0.1.0.zip`,
      checksumsUrl: `${base}SHA256SUMS-extensions.txt`,
      sha256: DIGEST,
    });
  });

  it("falls back to the pinned release tag when latest is a standalone release", async () => {
    const fallbackBase =
      "https://github.com/AmbleCode/amble-releases/releases/download/video-editor-v0.1.0/";
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      if (target.endsWith("/releases/latest")) {
        return jsonResponse({
          tag_name: "github-panel-v0.1.0-preview.1",
          draft: false,
          prerelease: false,
          assets: [],
        });
      }
      expect(target).toBe(
        "https://api.github.com/repos/AmbleCode/amble-releases/releases/tags/video-editor-v0.1.0",
      );
      return jsonResponse({
        tag_name: "video-editor-v0.1.0",
        draft: false,
        assets: [
          {
            name: "SHA256SUMS-video-editor.txt",
            browser_download_url: `${fallbackBase}SHA256SUMS-video-editor.txt`,
            digest: `sha256:${FALLBACK_DIGEST}`,
            size: 89,
          },
          {
            name: "video-editor-0.1.0.zip",
            browser_download_url: `${fallbackBase}video-editor-0.1.0.zip`,
            digest: `sha256:${FALLBACK_DIGEST}`,
            size: 181_364,
          },
        ],
      });
    }) as unknown as typeof fetch;

    await expect(
      resolveCuratedRelease(
        { id: "video-editor", version: "0.1.0", tag: "video-editor-v0.1.0" },
        fetcher,
      ),
    ).resolves.toEqual({
      id: "video-editor",
      version: "0.1.0",
      url: `${fallbackBase}video-editor-0.1.0.zip`,
      checksumsUrl: `${fallbackBase}SHA256SUMS-video-editor.txt`,
      sha256: FALLBACK_DIGEST,
    });
  });

  it("throws CuratedReleaseError when neither latest nor the fallback tag has the archive", async () => {
    const fetcher = vi.fn(async () => jsonResponse({}, 404)) as unknown as typeof fetch;
    await expect(
      resolveCuratedRelease(
        { id: "video-editor", version: "0.1.0", tag: "video-editor-v0.1.0" },
        fetcher,
      ),
    ).rejects.toBeInstanceOf(CuratedReleaseError);
  });
});
