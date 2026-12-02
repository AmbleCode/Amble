/** VS Code masks parent/top references before loading extension scripts.
 * Its relay still owns the actual iframe in its same-origin document. */
export function captureStudioFrameOwner(
  documentPrototype: Document,
  iframePrototype: HTMLIFrameElement,
) {
  const query = documentPrototype.querySelectorAll;
  const view = Object.getOwnPropertyDescriptor(documentPrototype, "defaultView")?.get;
  const contentWindow = Object.getOwnPropertyDescriptor(iframePrototype, "contentWindow")?.get;
  if (!view || !contentWindow) throw new Error("AMBLE_STUDIO_BOOT_FAILED");
  return (source: unknown, target: unknown): boolean => {
    const document = (source as Window).document;
    if (view.call(document) !== source) return false;
    for (const frame of query.call(document, "iframe"))
      if (contentWindow.call(frame) === target) return true;
    return false;
  };
}

export function isStudioNativeMessageSource(
  source: unknown,
  target: { readonly parent: unknown; readonly origin?: string },
  origin?: string,
  ownsFrame?: (source: unknown, target: unknown) => boolean,
): boolean {
  if (source === null || source === target || source === target.parent) return true;
  if (
    !target.origin ||
    origin !== target.origin ||
    !source ||
    typeof source !== "object" ||
    !ownsFrame
  )
    return false;
  try {
    return ownsFrame(source, target);
  } catch {
    // Cross-origin project frames and non-window senders never gain this port.
    return false;
  }
}
