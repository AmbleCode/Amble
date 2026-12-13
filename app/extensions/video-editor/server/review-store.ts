import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { emptyReview, reviewSchema, type VideoReview } from "../shared/review";

export interface ReviewKey {
  projectId: string;
  workspaceId: string;
  videoProjectId: string;
}

/** One review file per video project, beside the projects and apart from their history. */
export class ReviewStore {
  private readonly root: string;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(dataDirectory: string) {
    this.root = path.join(dataDirectory, "review");
  }

  private file(key: ReviewKey): string {
    const digest = createHash("sha256")
      .update(`${key.projectId}\u0000${key.workspaceId}\u0000${key.videoProjectId}`)
      .digest("hex")
      .slice(0, 32);
    return path.join(this.root, `${digest}.json`);
  }

  async read(key: ReviewKey): Promise<VideoReview> {
    const raw = await readFile(this.file(key), "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (raw === null) return emptyReview();
    // A damaged file is reported, never silently replaced: it records what was approved.
    try {
      return reviewSchema.parse(JSON.parse(raw));
    } catch {
      throw new Error("VIDEO_EDITOR_REVIEW_CORRUPT");
    }
  }

  /** One change at a time, written atomically. */
  change(key: ReviewKey, apply: (review: VideoReview) => VideoReview): Promise<VideoReview> {
    const operation = async () => {
      const next = reviewSchema.parse(apply(await this.read(key)));
      const file = this.file(key);
      await mkdir(this.root, { recursive: true });
      const temporary = `${file}.${randomUUID()}.tmp`;
      await writeFile(temporary, JSON.stringify(next), "utf8");
      await rename(temporary, file);
      return next;
    };
    const result = this.queue.then(operation, operation);
    this.queue = result.catch(() => undefined);
    return result;
  }
}
