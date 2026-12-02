/** Textareas normalize line endings. Keep untouched source bytes, including mixed CRLF/LF. */
export function preserveSourceEdit(previous: string, edited: string): string {
  const before = previous.replace(/\r\n?/g, "\n");
  const after = edited.replace(/\r\n?/g, "\n");
  if (before === after) return previous;
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start])
    start += 1;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - end - 1] === after[after.length - end - 1]
  )
    end += 1;
  const originalOffset = (displayOffset: number) => {
    let original = 0;
    for (let display = 0; display < displayOffset; display += 1) {
      original += previous[original] === "\r" && previous[original + 1] === "\n" ? 2 : 1;
    }
    return original;
  };
  let newline = "\n";
  if (previous.includes("\r\n")) newline = "\r\n";
  else if (previous.includes("\r")) newline = "\r";
  const inserted = after.slice(start, after.length - end).replace(/\n/g, newline);
  return (
    previous.slice(0, originalOffset(start)) +
    inserted +
    previous.slice(originalOffset(before.length - end))
  );
}
