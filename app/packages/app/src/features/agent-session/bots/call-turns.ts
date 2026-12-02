export interface CallTurn {
  id: number;
  role: "you" | "bot";
  text: string;
}

/**
 * Adds a confirmed caption to the call transcript. The runtime re-sends a caption as it grows, so
 * the same speaker's latest turn takes the longer text; a repeat changes nothing and any other text
 * starts a new turn.
 */
export function addCallTurn(
  current: readonly CallTurn[],
  role: CallTurn["role"],
  text: string,
  nextId: { current: number },
): CallTurn[] {
  const last = current.findLast((turn) => turn.role === role);
  if (last && last === current[current.length - 1]) {
    if (last.text === text) return [...current];
    if (text.startsWith(last.text)) {
      return current.map((turn) => (turn === last ? { ...turn, text } : turn));
    }
  }
  if (last && last.text === text) return [...current];
  return [...current, { id: nextId.current++, role, text }];
}
