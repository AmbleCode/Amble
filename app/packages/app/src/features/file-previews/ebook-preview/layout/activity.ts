export interface LayoutActivity {
  signal?: AbortSignal;
  isActive?: () => boolean;
}

export function requireLayoutActive(activity: LayoutActivity = {}): void {
  if (activity.signal?.aborted || activity.isActive?.() === false) {
    const error = new Error("Book layout preparation was cancelled");
    error.name = "AbortError";
    throw error;
  }
}

export const isLayoutCancellation = (error: unknown) =>
  error instanceof Error && error.name === "AbortError";
