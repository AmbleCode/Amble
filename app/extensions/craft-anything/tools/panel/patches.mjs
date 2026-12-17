// Reviewed source transformations applied to the temporary build copy of upstream.
//
// Each replacement asserts that the exact upstream text was found once, so pulling a newer
// upstream commit fails here until the change is reviewed and re-applied deliberately.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** @param {string} root */
export function applyPatches(root) {
  const replace = (file, from, to) => {
    const full = path.join(root, file);
    const before = readFileSync(full, "utf8");
    const after = before.replace(from, to);
    if (after === before) throw new Error(`${file}: patch anchor not found: ${String(from).slice(0, 80)}`);
    writeFileSync(full, after, "utf8");
  };

  // No AI yet: keep the UI's defaults untouched until the remaining compile surface is checked.
  void replace;
}
