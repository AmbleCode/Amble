// Short absolute paths for uploaded attachments in model requests (Amble 0.2.8).
// Based on Hermes Agent gateway/session_ingress_media.py (_short_names, _short_path) at
// NousResearch/hermes-agent 9245d67c8 (MIT, Copyright (c) 2025 Nous Research), changed for
// Amble's uploads folder. The same file gets a second, shorter name made with a hard link.
// It is not a copy. Where a hard link cannot be made the original path is kept.
import { createHash } from "node:crypto";
import { link, mkdir, stat } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";

// One common word per byte of the name digest. Stable order; a collision lengthens the name.
const WORDS = (
  "air art ash back ball band bank bar base bat bay beach bean bear bell bike bird black blue board boat book " +
  "boot box cake camp car card cat chain change check chip city class clear cloud club coal coat code cold color " +
  "cook cool corn cup dark day deep desk dog door drive drop duck dust earth east edge egg end eye face fall fan " +
  "farm fast field fine fire fish flag flat floor flower fly food forest fox free frog front game garden gate " +
  "gift gold gray green ground group hand harbor head heart heat high hill home hope house ice iron jump key " +
  "kind king kite lake lamp land leaf light lime line link lion long look love low mail map mark market match " +
  "metal middle mind mint moon name new nice night note number ocean oil old open orange page pair paper park " +
  "part path pear pen photo picture piece pine pinecone pink place plane play point pond pool port post power " +
  "price print radio rain red rest rich ride right ring river road rock roll roof room root rope rose round run " +
  "safe salt scale school sea seat shell shop short side sign silver sky small snow soft solid song space speed " +
  "square stage star start state step stone store storm story sun sunbeam sunset table tea team time tool top " +
  "touch town track tree trip type view wall watch water wave way week west wheel white wide wind window wing " +
  "wise wood word work world yard year yellow zero zone"
).split(" ");

const UPLOAD_ID = /^upload_[a-f0-9-]{36}$/;
const SAFE_EXTENSION = /^\.[a-zA-Z0-9]{1,16}$/;
const ALIAS_DIRECTORY = "files";

function* shortNames(uploadId: string, fileName: string): Generator<string> {
  const digest = createHash("sha256").update(uploadId).update("\0").update(fileName).digest();
  const extension = SAFE_EXTENSION.test(extname(fileName)) ? extname(fileName) : "";
  const words = Array.from(digest.subarray(0, 8), (byte) => WORDS[byte % WORDS.length]);
  for (let count = 3; count <= words.length; count += 1) {
    yield `${words.slice(0, count).join("-")}${extension}`;
  }
}

async function sameFile(a: string, b: string): Promise<boolean> {
  try {
    const left = await stat(a, { bigint: true });
    const right = await stat(b, { bigint: true });
    return left.isFile() && left.dev === right.dev && left.ino === right.ino && left.ino !== 0n;
  } catch {
    return false;
  }
}

/**
 * Returns a shorter absolute path for a file under `<home>/uploads/upload_<id>/<name>`, or the
 * path unchanged. The shorter name lives in `<home>/uploads/files/` and is a hard link to the same
 * bytes. Paths that are not upload paths, and filesystems without hard links, keep the full path.
 */
export async function shortAttachmentPath(originalPath: string): Promise<string> {
  try {
    const uploadDirectory = dirname(originalPath);
    const uploadId = basename(uploadDirectory);
    const uploadsRoot = dirname(uploadDirectory);
    if (!UPLOAD_ID.test(uploadId) || basename(uploadsRoot) !== "uploads") {
      return originalPath;
    }
    const fileName = basename(originalPath);
    const aliasDirectory = join(uploadsRoot, ALIAS_DIRECTORY);
    await mkdir(aliasDirectory, { recursive: true, mode: 0o700 });
    for (const name of shortNames(uploadId, fileName)) {
      const alias = join(aliasDirectory, name);
      if (await sameFile(alias, originalPath)) {
        return alias.length < originalPath.length ? alias : originalPath;
      }
      try {
        await link(originalPath, alias);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") {
          continue; // another attachment owns this name; try a longer one
        }
        return originalPath;
      }
      if (await sameFile(alias, originalPath)) {
        return alias.length < originalPath.length ? alias : originalPath;
      }
    }
  } catch {
    // best effort: the full path works
  }
  return originalPath;
}
