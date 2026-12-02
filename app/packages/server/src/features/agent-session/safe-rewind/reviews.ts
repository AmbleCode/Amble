import { randomUUID } from "node:crypto";
import type { AgentRewindPreview } from "@getpaseo/protocol/messages";
import { RewindFilesystem, fail } from "./filesystem.js";

export interface RewindScope {
  actor: object;
  agentId: string;
  messageId: string;
  mode: "files" | "both";
  workspaceId: string | undefined;
  cwd: string;
  session: object;
}
export class RewindReviews {
  private readonly reviews = new Map<
    string,
    { scope: RewindScope; preview: AgentRewindPreview; snapshot: string; expires: number }
  >();
  async create(
    scope: RewindScope,
    data: Omit<AgentRewindPreview, "reviewToken">,
    authorize: (file: string) => Promise<boolean>,
  ): Promise<AgentRewindPreview> {
    for (const file of data.files) if (!(await authorize(file.path))) fail("REWIND_ACCESS_DENIED");
    const snapshot = await new RewindFilesystem(scope.cwd).snapshot();
    for (const file of data.files) {
      const current = await new RewindFilesystem(scope.cwd).read(file.path);
      if (current.revision !== file.revision || current.text !== file.current)
        fail("REWIND_STALE_REVIEW");
      if (!(await authorize(file.path))) fail("REWIND_ACCESS_DENIED");
    }
    // A bounded owner; each new review replaces this actor's previous review.
    for (const [token, review] of this.reviews)
      if (review.scope.actor === scope.actor || review.expires <= Date.now())
        this.reviews.delete(token);
    if (this.reviews.size >= 64) fail("REWIND_PREVIEW_LIMIT");
    const preview = { ...data, reviewToken: randomUUID() };
    this.reviews.set(preview.reviewToken, {
      scope,
      preview,
      snapshot,
      expires: Date.now() + 120000,
    });
    return preview;
  }
  async consume(
    token: string | undefined,
    scope: RewindScope,
    authorize: (file: string) => Promise<boolean>,
  ): Promise<AgentRewindPreview> {
    const review = token ? this.reviews.get(token) : undefined;
    if (!review) fail("REWIND_REVIEW_REQUIRED");
    // Wrong actors cannot consume another actor's token.
    if (review!.scope.actor !== scope.actor) fail("REWIND_ACCESS_DENIED");
    this.reviews.delete(token!);
    if (
      review!.expires <= Date.now() ||
      Object.keys(scope).some(
        (key) => scope[key as keyof RewindScope] !== review!.scope[key as keyof RewindScope],
      )
    )
      fail("REWIND_STALE_REVIEW");
    for (const file of review!.preview.files)
      if (!(await authorize(file.path))) fail("REWIND_ACCESS_DENIED");
    if ((await new RewindFilesystem(scope.cwd).snapshot()) !== review!.snapshot)
      fail("REWIND_STALE_REVIEW");
    for (const file of review!.preview.files) {
      const current = await new RewindFilesystem(scope.cwd).read(file.path);
      if (current.revision !== file.revision || current.text !== file.current)
        fail("REWIND_STALE_REVIEW");
    }
    return review!.preview;
  }
}
