/** Keep executable URL schemes out of both rendered links and native dispatch. */
export function isSafeMarkdownLink(url: string): boolean {
  // Browsers ignore ASCII whitespace/control characters in protocol names.
  const scheme = url.replace(/[\s\p{Cc}]/gu, "");
  return !/^(?:javascript|vbscript|data):/i.test(scheme);
}
