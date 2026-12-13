import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext } from "@amble/plugin/server";
import {
  decide,
  emptyReviewFile,
  markSent,
  reviewFileSchema,
  reviewStateOf,
  type DesignReview,
  type ReviewDecision,
  type ReviewFile,
  type ReviewSent,
} from "../shared/review";
import type { DesignScope, DesignService } from "./design-service";

export interface ReviewStore {
  get(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: { artifactId: string; includeApprovedHtml?: boolean },
  ): Promise<DesignReview>;
  /** `hash` is the version the person was looking at; a design that changed since is refused. */
  decide(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: { artifactId: string; hash: string; decision: ReviewDecision; note?: string },
  ): Promise<DesignReview>;
  markSent(
    scope: DesignScope,
    context: PluginHandlerContext,
    input: { artifactId: string; notes: readonly ReviewSent[] },
  ): Promise<DesignReview>;
}

function segment(value: string): string {
  const encoded = encodeURIComponent(value);
  if (!value || value === "." || value === ".." || encoded.length > 180) {
    throw new Error("LYRE_DESIGN_SCOPE_DENIED: Select an active workspace in this project.");
  }
  return encoded;
}

async function writeAtomic(file: string, contents: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, contents, "utf8");
  await rename(temporary, file);
}

const digest = (html: string) => createHash("sha256").update(html).digest("hex");

interface Current {
  file: ReviewFile;
  base: string;
  html: string;
  hash: string;
  revision: number;
}

/**
 * One review file per design, with a copy of the approved HTML beside it. The copy is what keeps
 * an approved version: revision files are pruned, and undo can write new content over an old one.
 */
export function createReviewStore(options: {
  dataDirectory: string;
  service: Pick<DesignService, "read">;
  now?: () => number;
}): ReviewStore {
  const now = options.now ?? (() => Date.now());
  let queue: Promise<unknown> = Promise.resolve();

  async function load(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
  ): Promise<Current> {
    // The read re-checks the workspace scope and that the design exists.
    const document = await options.service.read(scope, context, artifactId);
    const base = path.join(
      options.dataDirectory,
      segment(scope.projectId),
      segment(scope.workspaceId),
      "review",
      document.artifact.id,
    );
    const raw = await readFile(`${base}.json`, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    let file = emptyReviewFile(document.artifact.createdAt);
    if (raw !== null) {
      // A damaged file is reported, never silently replaced: it records what was approved.
      let parsed: ReviewFile;
      try {
        parsed = reviewFileSchema.parse(JSON.parse(raw));
      } catch {
        throw new Error("LYRE_DESIGN_REVIEW_CORRUPT: The review file cannot be read.");
      }
      if (parsed.artifactCreatedAt === document.artifact.createdAt) file = parsed;
    }
    const { revision } = document.artifact;
    return { file, base, html: document.html, hash: digest(document.html), revision };
  }

  /** One review change at a time, so two decisions never overwrite each other. */
  function run<T>(
    scope: DesignScope,
    context: PluginHandlerContext,
    artifactId: string,
    action: (current: Current) => Promise<T>,
  ): Promise<T> {
    const operation = async () => action(await load(scope, context, artifactId));
    const result = queue.then(operation, operation);
    queue = result.catch(() => undefined);
    return result;
  }

  function view(artifactId: string, current: Current, file = current.file): DesignReview {
    return {
      artifactId,
      revision: current.revision,
      hash: current.hash,
      state: reviewStateOf(file, current.hash),
      approved: file.approved,
      verdicts: file.verdicts,
      sent: file.sent,
    };
  }

  async function store(base: string, file: ReviewFile): Promise<void> {
    await writeAtomic(`${base}.json`, JSON.stringify(reviewFileSchema.parse(file)));
  }

  return {
    get: (scope, context, input) =>
      run(scope, context, input.artifactId, async (current) => {
        const review = view(input.artifactId, current);
        if (!input.includeApprovedHtml || !review.approved) return review;
        const approvedHtml = await readFile(`${current.base}.approved.html`, "utf8").catch(() => {
          throw new Error("LYRE_DESIGN_DOCUMENT_MISSING: The approved copy is unavailable.");
        });
        return { ...review, approvedHtml };
      }),

    decide: (scope, context, input) =>
      run(scope, context, input.artifactId, async (current) => {
        if (input.hash !== current.hash) {
          throw new Error(
            "LYRE_DESIGN_REVISION_CONFLICT: The design changed. Review the latest version.",
          );
        }
        const file = decide(current.file, {
          hash: current.hash,
          revision: current.revision,
          decision: input.decision,
          note: input.note ?? "",
          now: now(),
        });
        // The copy lands before the record that names it.
        if (input.decision === "approved") {
          await writeAtomic(`${current.base}.approved.html`, current.html);
        }
        await store(current.base, file);
        return view(input.artifactId, current, file);
      }),

    markSent: (scope, context, input) =>
      run(scope, context, input.artifactId, async (current) => {
        const file = markSent(current.file, input.notes);
        await store(current.base, file);
        return view(input.artifactId, current, file);
      }),
  };
}
