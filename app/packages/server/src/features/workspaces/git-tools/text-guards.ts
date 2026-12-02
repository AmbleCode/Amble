/** Private text predicates; keep the existing Git admission character sets exact. */
export function hasEditorControl(value: string): boolean {
  return value.includes("\0") || value.includes("\r") || value.includes("\n");
}

export function hasPathControl(value: string): boolean {
  if (value.includes("\\") || value.includes(":")) return true;
  for (let index = 0; index < value.length; index++) {
    if (value.charCodeAt(index) <= 31) return true;
  }
  return false;
}
