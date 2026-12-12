// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";

import { createExternalUrlOpener } from "./opener";

describe("desktop opener", () => {
  it("passes a canonical web URL to its external owner", async () => {
    const opened: string[] = [];
    const { open } = createExternalUrlOpener({
      open: async (url) => {
        opened.push(url);
      },
    });

    await open("https://example.com/docs#install");

    expect(opened).toEqual(["https://example.com/docs#install"]);
  });

  it("passes a mail link to its external owner", async () => {
    const opened: string[] = [];
    const { open } = createExternalUrlOpener({
      open: async (url) => {
        opened.push(url);
      },
    });

    await open("mailto:support@lyrestudio.net?subject=Account%20deletion");

    expect(opened).toEqual(["mailto:support@lyrestudio.net?subject=Account%20deletion"]);
  });

  it("does not hand non-web or relative URLs to the external owner", async () => {
    const opened: string[] = [];
    const { open } = createExternalUrlOpener({
      open: async (url) => {
        opened.push(url);
      },
    });

    for (const input of [
      "file:///private/data",
      "javascript:alert(1)",
      "paseo://settings",
      "/docs",
      null,
    ]) {
      await expect(open(input)).rejects.toThrow("Only web and mail links can open externally.");
    }

    expect(opened).toEqual([]);
  });

  it.each([
    {
      scenario: "a web form submission with a POST body",
      url: "https://example.com/submit",
      postBody: {
        contentType: "application/x-www-form-urlencoded",
        data: [{ type: "rawData" as const, bytes: Buffer.from("name=Paseo") }],
      },
    },
    { scenario: "a non-web popup", url: "about:blank" },
    { scenario: "a mail popup", url: "mailto:someone@example.com" },
  ])("refuses $scenario without handing it to the system browser", ({ url, postBody }) => {
    const opened: string[] = [];
    const { handleWindowOpen } = createExternalUrlOpener({
      open: async (externalUrl) => {
        opened.push(externalUrl);
      },
    });

    const result = handleWindowOpen(
      {
        url,
        postBody,
        frameName: "_blank",
        features: "",
        disposition: "new-window",
        referrer: { url: "https://example.com/", policy: "default" },
      },
      (error) => {
        throw error;
      },
    );

    expect(result).toEqual({ action: "deny" });
    expect(opened).toEqual([]);
  });
});
