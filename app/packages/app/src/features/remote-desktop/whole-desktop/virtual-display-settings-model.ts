import type {
  StreamDesktopScreen,
  StreamVirtualDisplayMode,
} from "@getpaseo/protocol/whole-desktop";

export type DisplayOrientation = "landscape" | "portrait";
export const displayOrientation = (
  mode: Pick<StreamVirtualDisplayMode, "width" | "height">,
): DisplayOrientation => (mode.width >= mode.height ? "landscape" : "portrait");

export function sameDisplayMode(a: StreamVirtualDisplayMode, b: StreamVirtualDisplayMode): boolean {
  return a.width === b.width && a.height === b.height && a.refreshHz === b.refreshHz;
}

export function initialDisplayMode(
  screen: StreamDesktopScreen,
  modes: readonly StreamVirtualDisplayMode[],
): StreamVirtualDisplayMode | null {
  return (
    modes.find(
      (mode) =>
        mode.width === screen.width &&
        mode.height === screen.height &&
        (screen.refreshHz === undefined || Math.abs(mode.refreshHz - screen.refreshHz) < 1),
    ) ?? null
  );
}

/** Resolve only a deliberate edit, never silently replace a draft after a status refresh. */
export function selectDisplayMode(
  modes: readonly StreamVirtualDisplayMode[],
  current: StreamVirtualDisplayMode | null,
  edit:
    | { orientation: DisplayOrientation }
    | { width: number; height: number }
    | { refreshHz: number },
): StreamVirtualDisplayMode | null {
  const matches = modes.filter((mode) => {
    if ("orientation" in edit) return displayOrientation(mode) === edit.orientation;
    if ("width" in edit) return mode.width === edit.width && mode.height === edit.height;
    return (
      mode.refreshHz === edit.refreshHz &&
      (!current || (mode.width === current.width && mode.height === current.height))
    );
  });
  if ("orientation" in edit && current) {
    const width = Math.max(current.width, current.height);
    const height = Math.min(current.width, current.height);
    const equivalent = matches.find(
      (mode) =>
        Math.max(mode.width, mode.height) === width &&
        Math.min(mode.width, mode.height) === height &&
        mode.refreshHz === current.refreshHz,
    );
    if (equivalent) return equivalent;
  }
  return matches.find((mode) => mode.refreshHz === current?.refreshHz) ?? matches[0] ?? current;
}
