import { describe, it, expect, vi } from "vitest";
import { openSlackSetupForm, type SlackSetupDependencies } from "./setup-model";
import type { SlackSetupCredential } from "./setup-client";
const preview = {
  connectionId: "connection-1",
  installationId: "installation-1",
  teamId: "T123",
  userId: "U123",
  accountId: "00000000-0000-4000-8000-000000000001",
  chatEnabled: false,
  channels: [],
  enabled: true,
  availableChannels: [{ channelId: "C123", name: "engineering" }],
};
function fixture() {
  const deps: SlackSetupDependencies = {
    endpoint: "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack",
    inspect: vi.fn().mockResolvedValue(preview),
    consume: vi.fn().mockResolvedValue({
      ...preview,
      availableChannels: undefined,
      connectionToken: "a".repeat(48),
    }),
    configure: vi.fn().mockImplementation(async (config) => {
      const { connectionToken: _, ...safe } = config;
      return safe;
    }),
    remove: vi.fn().mockResolvedValue(undefined),
    load: vi.fn().mockResolvedValue({
      connections: [],
      projects: [{ id: "project-1", name: "Project" }],
      providers: ["claude", "anthropic-api"],
    }),
  };
  const model = openSlackSetupForm(deps);
  model.setProvider("anthropic-api", "Anthropic API");
  return { deps, model };
}
describe("Slack setup form", () => {
  it("starting setup preserves pending loads and reopening preserves the reviewed draft", async () => {
    const { model, deps } = fixture();
    const loading = model.refresh();
    model.startSetup();
    await loading;
    expect(model.getState().providers).toEqual(["claude", "anthropic-api"]);
    expect(deps.inspect).not.toHaveBeenCalled();
    model.setCode("a".repeat(40));
    await model.review();
    model.setChannel("C123", "Engineering");
    model.setProject("project-1", "Project");
    const reviewed = model.getState();
    model.startSetup();
    expect(model.getState()).toEqual(reviewed);
    expect(deps.inspect).toHaveBeenCalledOnce();
    expect(deps.consume).not.toHaveBeenCalled();
    expect(deps.configure).not.toHaveBeenCalled();
  });
  it("allows a subscription-backed provider for general chat", async () => {
    const { model, deps } = fixture();
    await model.refresh();
    model.setProvider("claude", "Claude");
    model.setCode("a".repeat(40));
    await model.review();
    model.setChannel("C123", "Engineering");
    model.setProject(null, "General chat only");
    model.setChatEnabled(true);
    await model.enable();
    expect(model.getState().error).toBeNull();
    expect(deps.consume).toHaveBeenCalledOnce();
  });
  it("reviews before consuming and grants only the selected project and person", async () => {
    const { model, deps } = fixture();
    await model.refresh();
    model.setCode("a".repeat(40));
    await model.review();
    expect(deps.consume).not.toHaveBeenCalled();
    model.setChannel("C123", "Engineering");
    model.setProject("project-1", "Project");
    await model.enable();
    expect(deps.configure).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "U123",
        chatEnabled: false,
        channels: [{ channelId: "C123", projectId: "project-1" }],
      }),
    );
    expect(model.getState().phase).toBe("ready");
  });
  it("an edited code invalidates the old reviewed identity", async () => {
    const { model, deps } = fixture();
    await model.refresh();
    model.setCode("a".repeat(40));
    await model.review();
    model.setCode("invalid");
    model.setChannel("C123", "Engineering");
    model.setChatEnabled(true);
    await model.enable();
    expect(deps.configure).not.toHaveBeenCalled();
    expect(model.getState().preview).toBeNull();
  });
  it("retains the consumed credential for a failed host save without consuming again", async () => {
    const { model, deps } = fixture();
    await model.refresh();
    model.setCode("a".repeat(40));
    await model.review();
    model.setChannel("C123", "Engineering");
    model.setProject("project-1", "Project");
    vi.mocked(deps.configure).mockRejectedValueOnce(new Error("offline"));
    await model.enable();
    expect(model.getState().phase).toBe("review");
    await model.enable();
    expect(deps.consume).toHaveBeenCalledTimes(1);
    expect(deps.configure).toHaveBeenCalledTimes(2);
  });
  it("closing suppresses late save results", async () => {
    const { model, deps } = fixture();
    await model.refresh();
    model.setCode("a".repeat(40));
    await model.review();
    model.setChannel("C123", "Engineering");
    model.setChatEnabled(true);
    let finish: (value: SlackSetupCredential) => void = () => {};
    vi.mocked(deps.consume).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const task = model.enable();
    model.close();
    finish({ ...preview, connectionToken: "a".repeat(48) });
    await task;
    expect(deps.configure).not.toHaveBeenCalled();
  });
  it("rejects a credential for another identity", async () => {
    const { model, deps } = fixture();
    await model.refresh();
    model.setCode("a".repeat(40));
    await model.review();
    model.setChannel("C123", "Engineering");
    model.setProject("project-1", "Project");
    vi.mocked(deps.consume).mockResolvedValue({
      ...preview,
      userId: "U999",
      connectionToken: "a".repeat(48),
    });
    await model.enable();
    expect(deps.configure).not.toHaveBeenCalled();
    expect(model.getState().error).toContain("SLACK_ENABLE_FAILED");
  });
});
