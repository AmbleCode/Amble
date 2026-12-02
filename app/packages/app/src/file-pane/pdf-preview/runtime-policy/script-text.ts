/** Match the inline document's escaping and the HTML parser's text normalization. */
export function pdfRuntimeScriptText(runtime: string): string {
  return runtime
    .replace(/<\/script/gi, "<\\/script")
    .replace(/\r\n?/g, "\n")
    .replaceAll("\u0000", "\uFFFD");
}
