// Checking a local image for a Bot's show_image card, adapted from Hermes Conduit (MIT,
// Copyright (c) 2026 Hermes Conduit): the gateway-local media rules in
// notifier/card_schema.py and the host file checks in notifier/show_tool.py.
import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import {
  GENERATIVE_IMAGE_EXTENSIONS,
  GENERATIVE_IMAGE_MAX_BYTES,
  ImageArgsSchema,
  type ImageArgs,
} from "@amble/protocol/bot-generative-results";
import { resolveAmbleHome } from "../../../../server/amble-home-compat.js";

/** Folders under Amble's home whose local images a card may show. */
export const CARD_IMAGE_FOLDERS = [
  "images",
  "screenshots",
  "cache",
  "amble-attachments",
  "desktop-attachments",
  "uploads",
] as const;

// eslint-disable-next-line no-control-regex
const FORBIDDEN_PATH_CHARACTERS = /[\u0000-\u001F\u007F]/;

function expandHomePath(value: string): string {
  if (value === "~") return homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return path.join(homedir(), value.slice(2));
  }
  return value;
}

function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

export async function cardImageRoots(ambleHome: string = resolveAmbleHome()): Promise<string[]> {
  const roots: string[] = [];
  for (const folder of CARD_IMAGE_FOLDERS) {
    const candidate = path.join(ambleHome, folder);
    try {
      roots.push(await realpath(candidate));
    } catch {
      // A folder that does not exist holds no image.
    }
  }
  return roots;
}

export interface CheckedCardImage {
  path: string;
  mtime: number;
}

/**
 * Validates one local image path against the host's allowed folders: absolute or `~/`,
 * allowed image extension, no traversal, symlink-safe real path inside an allowed folder,
 * regular non-empty file no larger than 16 MB. Returns the canonical path and mtime (ms).
 */
export async function checkCardImage(
  rawPath: string,
  options: { ambleHome?: string } = {},
): Promise<CheckedCardImage> {
  if (FORBIDDEN_PATH_CHARACTERS.test(rawPath)) {
    throw new Error("invalid local image path");
  }
  if (rawPath.split(/[\\/]/).includes("..")) {
    throw new Error("invalid local image path");
  }
  const expanded = expandHomePath(rawPath.trim());
  if (!path.isAbsolute(expanded)) {
    throw new Error("use an absolute path or ~/ for a local image");
  }
  const extension = path.extname(expanded).toLowerCase();
  if (!(GENERATIVE_IMAGE_EXTENSIONS as readonly string[]).includes(extension)) {
    throw new Error(`not an allowed image type; use ${GENERATIVE_IMAGE_EXTENSIONS.join(", ")}`);
  }
  let target: string;
  try {
    target = await realpath(expanded);
  } catch {
    throw new Error("image file not found");
  }
  const roots = await cardImageRoots(options.ambleHome ?? resolveAmbleHome());
  if (!roots.some((root) => isInside(root, target))) {
    throw new Error("outside this computer's images, screenshots, cache or attachments folders");
  }
  let stats;
  try {
    stats = await stat(target);
  } catch {
    throw new Error("image file can't be read");
  }
  if (!stats.isFile()) throw new Error("not a regular file");
  if (stats.size <= 0) throw new Error("empty image file");
  if (stats.size > GENERATIVE_IMAGE_MAX_BYTES) {
    throw new Error(`image file is over ${GENERATIVE_IMAGE_MAX_BYTES / (1024 * 1024)} MB`);
  }
  return { path: target, mtime: Math.floor(stats.mtimeMs) };
}

/**
 * The checked show_image value: the host stamps the canonical path and mtime and ignores any
 * mtime the caller supplied.
 */
export async function checkedImageCard(
  raw: unknown,
  options: { ambleHome?: string } = {},
): Promise<ImageArgs> {
  const parsed = ImageArgsSchema.safeParse(raw);
  if (!parsed.success) throw parsed.error;
  const { mtime: _ignored, ...rest } = parsed.data;
  const checked = await checkCardImage(parsed.data.path, options);
  return { ...rest, path: checked.path, mtime: checked.mtime };
}
