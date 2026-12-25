import type { PluginServerContext } from "@amble/plugin/server";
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
  server.handle(readShelf, (input, { amble }) => service.list(input.workspaceId, amble));
  server.handle(previewLink, (input, { amble }) =>
    service.preview(input.workspaceId, input.url, amble),
  );
  server.handle(saveReview, (input, { amble }) => service.save(input.workspaceId, input.id, amble));
  server.handle(removeExcerpt, (input, { amble }) =>
    service.remove(input.workspaceId, input.id, amble),
  );
  server.handle(discardReview, (input, { amble }) =>
    service.discard(input.workspaceId, input.id, amble),
  );
  server.handle(searchExcerpts, (input, { amble }) =>
    service.search(input.workspaceId, input.query, amble),
  );
  return () => service.dispose();
}
