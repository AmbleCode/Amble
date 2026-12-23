// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/** Native inputs retain their platform clipboard handling. */
export function clipboardMessageText(_clipboard: Pick<DataTransfer, "getData"> | null): string {
  return "";
}

/** Native inputs retain their platform clipboard handling. */
export function pasteLinkedClipboardText(
  _input: HTMLElement,
  _clipboard: Pick<DataTransfer, "getData"> | null,
): boolean {
  return false;
}
