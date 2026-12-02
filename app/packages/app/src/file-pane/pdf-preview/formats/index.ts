/** Same bounded reads as the existing workspace PDF pane. */
export const PDF_MAX_BYTES = { web: 50 * 1024 * 1024, native: 10 * 1024 * 1024 } as const;

export function isPdfFilePath(path: string): boolean {
  return path.trim().toLowerCase().endsWith(".pdf");
}
