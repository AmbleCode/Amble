/**
 * Addresses Amble is opened with for phone data. Neither is a route: the Shortcuts app answers
 * a run with one, and the "Ask about my screen" action hands over its screenshot with the other.
 */
const ASK_SCREEN =
  /^(?:lyre|amble)(?:-foundation)?:\/\/ask-screen\?file=([A-Za-z0-9-]{1,64}\.(png|jpg))$/i;

/**
 * The screenshot's file name. Only a bare name is accepted: any page can open a link, and it
 * must not be able to point Amble at another file.
 */
export function parseAskScreenLink(url: string): { fileName: string; mimeType: string } | null {
  const match = ASK_SCREEN.exec(url);
  if (!match) return null;
  return {
    fileName: match[1]!,
    mimeType: match[2]!.toLowerCase() === "png" ? "image/png" : "image/jpeg",
  };
}

export function isPhoneDataLink(url: string): boolean {
  return parseAskScreenLink(url) !== null || /^[a-z][a-z0-9+.-]*:\/\/shortcut-result\//i.test(url);
}
