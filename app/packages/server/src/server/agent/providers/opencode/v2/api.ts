// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { OpenCodeClient } from "@opencode/client";

export interface V2Api {
  location?: Pick<OpenCodeClient["location"], "get">;
  integration?: Pick<OpenCodeClient["integration"], "get" | "oauth">;
  vcs?: Pick<OpenCodeClient["vcs"], "get">;
  server: OpenCodeClient["server"];
  shell: Pick<OpenCodeClient["shell"], "list" | "remove">;
  session: Pick<
    OpenCodeClient["session"],
    | "create"
    | "update"
    | "get"
    | "list"
    | "active"
    | "remove"
    | "update"
    | "switchAgent"
    | "switchModel"
    | "environment"
    | "instructions"
    | "prompt"
    | "command"
    | "compact"
    | "interrupt"
    | "revert"
  > & {
    inbox: Pick<OpenCodeClient["session"]["inbox"], "list">;
    form: Pick<OpenCodeClient["session"]["form"], "list" | "reply" | "cancel">;
  };
  plugin: Pick<OpenCodeClient["plugin"], "list">;
  model: OpenCodeClient["model"];
  provider: Pick<OpenCodeClient["provider"], "list">;
  agent: Pick<OpenCodeClient["agent"], "list">;
  command: OpenCodeClient["command"];
  skill: OpenCodeClient["skill"];
  message: OpenCodeClient["message"];
  mcp: Pick<OpenCodeClient["mcp"], "add" | "list">;
  permission: Pick<OpenCodeClient["permission"], "list" | "reply">;
  event: OpenCodeClient["event"];
}
