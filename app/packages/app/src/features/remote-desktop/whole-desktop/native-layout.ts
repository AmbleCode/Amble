export function fitDesktopFrame(
  stage: { width: number; height: number },
  screen: { width: number; height: number } | null,
): { width: number; height: number } {
  if (stage.width <= 0 || stage.height <= 0) return { width: 0, height: 0 };
  if (!screen || screen.width <= 0 || screen.height <= 0) return stage;
  const scale = Math.min(stage.width / screen.width, stage.height / screen.height);
  return { width: screen.width * scale, height: screen.height * scale };
}
