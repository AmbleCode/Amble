// libghostty-vt consumes OSC 9;4 (progress) without reporting it, and agent detection
// reads it. This watches the same output bytes for that one sequence.
const PREFIX = "\x1b]9;";
const MAX_PENDING = 256;

export function createOscProgressScanner(
  onProgress: (data: string) => void,
): (chunk: string) => void {
  let pending = "";
  return (chunk) => {
    const text = pending + chunk;
    pending = "";
    let from = 0;
    for (;;) {
      const start = text.indexOf(PREFIX, from);
      if (start === -1) break;
      const body = start + PREFIX.length;
      const end = findEnd(text, body);
      if (end === -1) {
        if (text.length - start <= MAX_PENDING) pending = text.slice(start);
        return;
      }
      // BEL or ESC ends an OSC; CAN and SUB abort it.
      const data = text.slice(body, end);
      if ((text[end] === "\x07" || text[end] === "\x1b") && data.startsWith("4;")) {
        onProgress(data);
      }
      from = end;
    }
    // A prefix split across two chunks.
    for (let length = PREFIX.length - 1; length > 0; length -= 1) {
      const tail = text.slice(-length);
      if (PREFIX.startsWith(tail)) {
        pending = tail;
        return;
      }
    }
  };
}

function findEnd(text: string, from: number): number {
  for (let index = from; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\x07" || char === "\x1b" || char === "\x18" || char === "\x1a") return index;
  }
  return -1;
}
