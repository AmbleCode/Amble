import { randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  SongPetEntrySchema,
  SongPetIdSchema,
  type SongPetEntry,
} from "@getpaseo/protocol/song-pets";
import { BotsPetsError, type BotsPetsStore } from "./service.js";

const META = "pet.json";

/**
 * `<root>/<id>/pet.json` plus `<root>/<id>/sheet.png|webp`, one directory per pet.
 * Ids are validated to a single path segment and the resolved directory is checked
 * to stay inside the root; links are never followed. A damaged pet is skipped, not fatal.
 */
export class FileBotsPetsStore implements BotsPetsStore {
  constructor(private readonly root: string) {}

  private dirFor(id: string): string {
    if (!SongPetIdSchema.safeParse(id).success) throw new BotsPetsError("SONG_PETS_INVALID");
    const dir = path.join(this.root, id);
    if (path.dirname(path.resolve(dir)) !== path.resolve(this.root))
      throw new BotsPetsError("SONG_PETS_INVALID");
    return dir;
  }

  private async rootExists(create: boolean): Promise<boolean> {
    if (create) await mkdir(this.root, { recursive: true, mode: 0o700 });
    try {
      const stat = await lstat(this.root);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new BotsPetsError("SONG_PETS_UNAVAILABLE");
      return true;
    } catch (error) {
      if (error instanceof BotsPetsError) throw error;
      if ((error as NodeJS.ErrnoException).code === "ENOENT" && !create) return false;
      throw new BotsPetsError("SONG_PETS_UNAVAILABLE");
    }
  }

  private async readMeta(dir: string): Promise<SongPetEntry | null> {
    try {
      const target = path.join(dir, META);
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096) return null;
      const parsed = SongPetEntrySchema.safeParse(JSON.parse(await readFile(target, "utf8")));
      // The directory name is the id; a record naming a different id is not trusted.
      return parsed.success && path.basename(dir) === parsed.data.id ? parsed.data : null;
    } catch {
      return null;
    }
  }

  private sheetName(pet: Pick<SongPetEntry, "mime">): string {
    return pet.mime === "image/png" ? "sheet.png" : "sheet.webp";
  }

  async list(): Promise<SongPetEntry[]> {
    if (!(await this.rootExists(false))) return [];
    const pets: SongPetEntry[] = [];
    for (const entry of await readdir(this.root, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      if (!SongPetIdSchema.safeParse(entry.name).success) continue;
      const pet = await this.readMeta(path.join(this.root, entry.name));
      if (pet) pets.push(pet);
    }
    return pets;
  }

  async read(id: string): Promise<{ pet: SongPetEntry; bytes: Buffer } | null> {
    const dir = this.dirFor(id);
    if (!(await this.rootExists(false))) return null;
    const pet = await this.readMeta(dir);
    if (!pet) return null;
    try {
      const target = path.join(dir, this.sheetName(pet));
      const stat = await lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== pet.bytes) return null;
      return { pet, bytes: await readFile(target) };
    } catch {
      return null;
    }
  }

  async write(pet: SongPetEntry, bytes: Buffer, assertCurrent: () => void): Promise<void> {
    const dir = this.dirFor(pet.id);
    await this.rootExists(true);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const stat = await lstat(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new BotsPetsError("SONG_PETS_UNAVAILABLE");
    const tag = randomUUID();
    const sheetTemp = path.join(dir, `.sheet-${tag}`);
    const metaTemp = path.join(dir, `.meta-${tag}`);
    try {
      await writeFile(sheetTemp, bytes, { mode: 0o600 });
      await writeFile(metaTemp, JSON.stringify(pet), { mode: 0o600 });
      assertCurrent();
      // Sheet first, record last: a record never names a sheet that is not there.
      await rename(sheetTemp, path.join(dir, this.sheetName(pet)));
      await rename(metaTemp, path.join(dir, META));
      const other = pet.mime === "image/png" ? "sheet.webp" : "sheet.png";
      await rm(path.join(dir, other), { force: true });
    } finally {
      await rm(sheetTemp, { force: true });
      await rm(metaTemp, { force: true });
    }
  }

  async remove(id: string): Promise<boolean> {
    const dir = this.dirFor(id);
    if (!(await this.rootExists(false))) return false;
    try {
      const stat = await lstat(dir);
      if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
    } catch {
      return false;
    }
    await rm(dir, { recursive: true, force: true });
    return true;
  }
}
