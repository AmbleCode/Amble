import {
  decideDesignReview,
  getDesignReview,
  markDesignNotesSent,
  restoreApprovedDesign,
} from "../../shared/actions";
import { createReviewStore, type ReviewStore } from "../review-store";
import type { DesignActionContext, DesignActionServer } from "./context";

export function registerReviewActions(
  server: DesignActionServer,
  { service, dataDirectory }: DesignActionContext,
): void {
  let store: ReviewStore | null = null;
  function reviews(): ReviewStore {
    if (!dataDirectory) throw new Error("LYRE_DESIGN_STORAGE_UNAVAILABLE");
    store ??= createReviewStore({ dataDirectory, service });
    return store;
  }

  server.handle(getDesignReview, async (input, context) => reviews().get(input, context, input));
  server.handle(decideDesignReview, async (input, context) =>
    reviews().decide(input, context, input),
  );
  server.handle(markDesignNotesSent, async (input, context) =>
    reviews().markSent(input, context, input),
  );
  server.handle(restoreApprovedDesign, async (input, context) => {
    const review = await reviews().get(input, context, {
      artifactId: input.artifactId,
      includeApprovedHtml: true,
    });
    if (review.approvedHtml === undefined) {
      throw new Error("LYRE_DESIGN_NOT_FOUND: No version of this design is approved.");
    }
    return service.update(input, context, {
      artifactId: input.artifactId,
      html: review.approvedHtml,
      expectedRevision: input.expectedRevision,
    });
  });
}
