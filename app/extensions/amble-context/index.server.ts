import type { PluginServerContext } from "@lyre/plugin/server";
import {
  readShelf,
  previewLink,
  saveReview,
  removeExcerpt,
  discardReview,
  searchExcerpts,
} from "./shared/actions";
import { createContextStore } from "./server/store";
import { createContextService } from "./server/service";

export default function contribute(server: PluginServerContext) {
  if (!server.host?.dataDirectory)
    throw new Error("CONTEXT_HOST_UNSUPPORTED: Amble 0.1.6 with context support is required.");
  const service = createContextService(createContextStore(server.host.dataDirectory));
  server.handle(readShelf, (input, { paseo }) => service.list(input.workspaceId, paseo));
  server.handle(previewLink, (input, { paseo }) =>
    service.preview(input.workspaceId, input.url, paseo),
  );
  server.handle(saveReview, (input, { paseo }) => service.save(input.workspaceId, input.id, paseo));
  server.handle(removeExcerpt, (input, { paseo }) =>
    service.remove(input.workspaceId, input.id, paseo),
  );
  server.handle(discardReview, (input, { paseo }) =>
    service.discard(input.workspaceId, input.id, paseo),
  );
  server.handle(searchExcerpts, (input, { paseo }) =>
    service.search(input.workspaceId, input.query, paseo),
  );
  return () => service.dispose();
}
