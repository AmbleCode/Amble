import { describe, expect, it } from "vitest";
import { INTEGRATIONS_GET_CONTEXT_DEFINITION } from "../integration-context/index.js";
import { GITHUB_WRITE_TOOLS } from "./actions/github.js";
import { listServiceConnectionAgentTools } from "./agent-tool-list.js";
import { OAUTH_SERVICES, TOKEN_SERVICES } from "./catalog.js";
import { dispatchServiceConnectionMessage } from "./session.js";

const ids = [...OAUTH_SERVICES, ...TOKEN_SERVICES].map((service) => service.providerId);
const names = (providerId: string) =>
  listServiceConnectionAgentTools(ids)[providerId]?.map((tool) => tool.name);

describe("connection agent tools", () => {
  it("lists each account's own read operations, not its vendor's other services", () => {
    expect(names("gmail")).toEqual(["list_recent_mail", "search_mail", "get_mail"]);
    expect(names("google-tasks")).not.toContain("search_mail");
  });

  it("covers every service in the catalogue", () => {
    const listed = listServiceConnectionAgentTools(ids);
    expect(ids.filter((id) => !listed[id])).toEqual([]);
  });

  it("takes titles and descriptions from the registered definitions", () => {
    const github = listServiceConnectionAgentTools(["github"]).github!;
    expect(github[0]).toMatchObject({ ...INTEGRATIONS_GET_CONTEXT_DEFINITION, source: "link" });
    expect(github.slice(1)).toEqual(
      GITHUB_WRITE_TOOLS.map(({ name, title, description }) => ({
        name,
        title,
        description,
        source: "bot",
      })),
    );
    expect(listServiceConnectionAgentTools(["unknown"])).toEqual({});
  });

  it("is sent with the connections list", async () => {
    const emitted: unknown[] = [];
    await dispatchServiceConnectionMessage(
      { list: () => [{ providerId: "gmail" }] } as never,
      { type: "connections.list.request", requestId: "r1" },
      (message) => emitted.push(message),
    );
    expect(emitted).toMatchObject([
      {
        payload: {
          agentTools: { gmail: [{ name: "list_recent_mail", source: "account" }, {}, {}] },
        },
      },
    ]);
  });
});
