import type { VisualChangeSet } from "@/features/app-development/visual-controls";

export interface SourceGuest {
  executeJavaScript(script: string): Promise<unknown>;
}
export interface GuestSelection {
  token: string;
  url: string;
}

// This function is serialized into the existing local guest. It never styles the selected element.
async function inspectGuest(input: {
  selector: string;
  path: string;
  absolutePath: string;
  token: string | null;
  sourceContent?: string;
  declarations: { property: string; value: string }[];
}) {
  const scope = window as typeof window & {
    __ambleSourceSelection?: { token: string; element: Element };
  };
  if (
    !/^https?:$/.test(location.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
  )
    return { code: "VISUAL_SOURCE_PREVIEW_UNSUPPORTED" };
  const loadedLink = [...document.querySelectorAll("link[rel=stylesheet]")].find((link) => {
    const url = new URL((link as HTMLLinkElement).href);
    return url.origin === location.origin && decodeURIComponent(url.pathname) === `/${input.path}`;
  });
  const loadedStyle = [...document.querySelectorAll("style[data-vite-dev-id]")].find(
    (style) => style.getAttribute("data-vite-dev-id")?.replaceAll("\\", "/") === input.absolutePath,
  );
  if (input.path && !loadedLink && !loadedStyle)
    return { code: "VISUAL_SOURCE_STYLESHEET_NOT_LOADED" };
  if (input.sourceContent !== undefined) {
    const renderedSource =
      loadedStyle?.textContent ??
      (loadedLink
        ? await (await fetch((loadedLink as HTMLLinkElement).href, { cache: "no-store" })).text()
        : null);
    if (renderedSource !== input.sourceContent.replace(/^\uFEFF/, ""))
      return { code: "VISUAL_SOURCE_STYLESHEET_MISMATCH" };
  }
  const matches = document.querySelectorAll(input.selector);
  if (matches.length !== 1) return { code: "VISUAL_SOURCE_TARGET_STALE" };
  const element = matches[0];
  if (
    input.token &&
    (scope.__ambleSourceSelection?.token !== input.token ||
      scope.__ambleSourceSelection.element !== element)
  )
    return { code: "VISUAL_SOURCE_TARGET_STALE" };
  const token = input.token ?? crypto.randomUUID();
  scope.__ambleSourceSelection = { token, element };
  if (!input.declarations.length) return { token, url: location.href, matched: true };
  const sample = document.createElement("span");
  sample.style.position = "fixed";
  sample.style.visibility = "hidden";
  for (const entry of input.declarations) sample.style.setProperty(entry.property, entry.value);
  document.body.appendChild(sample);
  try {
    const expected = getComputedStyle(sample);
    const actual = getComputedStyle(element);
    const matched = input.declarations.every(
      (entry) =>
        actual.getPropertyValue(entry.property) === expected.getPropertyValue(entry.property),
    );
    return { token, url: location.href, matched };
  } finally {
    sample.remove();
  }
}

export async function captureSourceSelection(
  guest: SourceGuest,
  selector: string,
): Promise<GuestSelection> {
  const result = (await guest.executeJavaScript(
    `(${inspectGuest.toString()})(${JSON.stringify({
      selector,
      path: "",
      absolutePath: "",
      token: null,
      declarations: [],
    })})`,
  )) as { code?: string; token?: string; url?: string };
  if (result?.code) throw new Error(result.code);
  if (!result?.token || !result.url) throw new Error("VISUAL_SOURCE_PREVIEW_UNAVAILABLE");
  return { token: result.token, url: result.url };
}

export async function inspectSourceGuest(
  guest: SourceGuest,
  cwd: string,
  path: string,
  changeSet: VisualChangeSet,
  selection?: GuestSelection,
  verify = false,
  sourceContent?: string,
): Promise<GuestSelection & { matched: boolean }> {
  const absolutePath = `${cwd.replaceAll("\\", "/").replace(/\/$/, "")}/${path}`;
  const result = (await guest.executeJavaScript(
    `(${inspectGuest.toString()})(${JSON.stringify({
      selector: changeSet.selector,
      path,
      absolutePath,
      token: selection?.token ?? null,
      declarations: verify ? changeSet.declarations : [],
      sourceContent,
    })})`,
  )) as { code?: string; token?: string; url?: string; matched?: boolean };
  if (result?.code && /^VISUAL_SOURCE_[A-Z_]+$/.test(result.code)) throw new Error(result.code);
  if (!result?.token || !result.url || typeof result.matched !== "boolean")
    throw new Error("VISUAL_SOURCE_PREVIEW_UNAVAILABLE");
  if (selection && result.url !== selection.url) throw new Error("VISUAL_SOURCE_TARGET_STALE");
  return { token: result.token, url: result.url, matched: result.matched };
}
