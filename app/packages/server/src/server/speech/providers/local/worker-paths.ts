// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "node:path";

/**
 * Native sherpa-onnx opens files through Windows ANSI APIs, which fail when the profile folder
 * has characters outside the system code page. The speech worker therefore moves into the models
 * folder and hands sherpa the path below it. Only the isolated worker process may call this.
 */
export function enterSherpaModelsDir(
  modelsDir: string,
  targetPath: string,
  chdir: (directory: string) => void = process.chdir,
): string {
  // A relative models folder would resolve differently after the first move.
  if (!path.isAbsolute(modelsDir)) return targetPath;
  const relative = path.relative(modelsDir, targetPath);
  const outside =
    relative === "" ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative);
  if (outside) return targetPath;
  try {
    chdir(modelsDir);
  } catch {
    return targetPath;
  }
  return relative;
}
