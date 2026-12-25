import type { PluginServerContext } from "@amble/plugin/server";
import { changeTeams, readTeams } from "./shared/actions";
import { createBoardStore } from "./server/store";
import { createTeamService } from "./server/service";

export default function contribute(server: PluginServerContext) {
  // Older runtimes cannot inject a private data owner. Fail before registering or touching disk.
  if (!server.host?.dataDirectory)
    throw new Error("TEAMS_HOST_UNSUPPORTED: Amble 0.1.6 with Teams storage support is required.");
  const service = createTeamService(createBoardStore(server.host.dataDirectory));
  server.handle(readTeams, (input, { amble }) => service.read(input.workspaceId, amble));
  server.handle(changeTeams, (input, { amble }) =>
    service.change(input.workspaceId, input.revision, input.command, amble),
  );
  const remove = server.on("agent.turn_ended", (event, { amble }) => service.ended(event, amble));
  return async () => {
    remove();
    await service.dispose();
  };
}
