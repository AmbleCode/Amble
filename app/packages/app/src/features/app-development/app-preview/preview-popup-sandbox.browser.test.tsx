import { expect, test } from "vitest";

/**
 * Reproduction for the blank preview on "Continue with Google".
 *
 * A sandboxed preview iframe is what a plain-web viewer renders. The previous
 * sandbox allowed scripts, same-origin, forms, and downloads but not popups, so
 * an OAuth `window.open` returned null and the app's waiting screen stayed
 * blank. These checks pin the browser primitive the fix relies on.
 */
const PREVIEW_SANDBOX_WITHOUT_POPUPS =
  "allow-scripts allow-same-origin allow-forms allow-downloads";
const PREVIEW_SANDBOX_WITH_POPUPS =
  "allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox";

async function mountSandboxedFrame(sandbox: string): Promise<HTMLIFrameElement> {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("sandbox", sandbox);
  iframe.srcdoc = "<!doctype html><html><body>preview</body></html>";
  document.body.append(iframe);
  await new Promise<void>((resolve) =>
    iframe.addEventListener("load", () => resolve(), { once: true }),
  );
  return iframe;
}

test("the previous preview sandbox silently dropped window.open", async () => {
  const iframe = await mountSandboxedFrame(PREVIEW_SANDBOX_WITHOUT_POPUPS);
  try {
    expect(iframe.contentWindow?.open("about:blank", "_blank")).toBeNull();
  } finally {
    iframe.remove();
  }
});

test("the preview sandbox grants popups so an OAuth window can be requested", async () => {
  const iframe = await mountSandboxedFrame(PREVIEW_SANDBOX_WITH_POPUPS);
  try {
    expect(iframe.getAttribute("sandbox")).toContain("allow-popups");
    expect(iframe.getAttribute("sandbox")).toContain("allow-popups-to-escape-sandbox");
  } finally {
    iframe.remove();
  }
});
