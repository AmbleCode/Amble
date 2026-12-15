export function fitDesktopFrame(
  stage: { width: number; height: number },
  screen: { width: number; height: number } | null,
): { width: number; height: number } {
  if (stage.width <= 0 || stage.height <= 0) return { width: 0, height: 0 };
  if (!screen || screen.width <= 0 || screen.height <= 0) return stage;
  const scale = Math.min(
    stage.width / screen.width,
    stage.height / screen.height,
  );
  return { width: screen.width * scale, height: screen.height * scale };
}

/**
 * Bottom padding the phone viewer reserves for the home indicator. An embedded viewer sits in a
 * pane whose host already owns the inset, and full screen is edge to edge; reserving it there
 * leaves an unused theme-coloured band under the picture.
 */
export function desktopBottomInset(input: {
  embedded: boolean;
  fullscreen: boolean;
  inset: number;
}): number {
  return input.embedded || input.fullscreen ? 0 : input.inset;
}
