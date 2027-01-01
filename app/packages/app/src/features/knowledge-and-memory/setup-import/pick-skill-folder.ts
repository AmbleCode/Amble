import { isSkillBundleNoise } from "./skill-bundle";

/**
 * The browser's folder chooser, which the desktop app shares. Each file carries its path
 * inside the folder. Phones have no folder chooser here and use a zip.
 */
export function pickSkillFolder() {
  return new Promise<
    { fileName: string; relativePath: string; readBytes(max: number): Promise<Uint8Array> }[] | null
  >((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.webkitdirectory = true;
    input.style.display = "none";
    input.dataset.testid = "setup-import-folder-input";
    const done = (files: File[]) => {
      input.remove();
      resolve(
        files.length
          ? files
              .map((file) => ({ file, path: file.webkitRelativePath || file.name }))
              .filter(({ path }) => !isSkillBundleNoise(path))
              .map(({ file, path }) => ({
                fileName: file.name,
                relativePath: path,
                readBytes: async (max: number) => {
                  if (file.size > max) throw new Error("SETUP_IMPORT_TOO_LARGE");
                  return new Uint8Array(await file.arrayBuffer());
                },
              }))
          : null,
      );
    };
    input.addEventListener("change", () => done(Array.from(input.files ?? [])));
    input.addEventListener("cancel", () => done([]));
    document.body.appendChild(input);
    input.click();
  });
}
