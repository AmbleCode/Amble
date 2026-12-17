import { describe, expect, it, vi } from "vitest";
import { ChannelPromptBroker } from "../../features/chat-agents/channel-prompts/index.js";
import { APPROVAL_TEXT } from "./approval-text.js";
import { createDiscordPromptSurface } from "./discord-prompts.js";
import { createTextApprovals, type ExtraTransportOptions } from "./extra-common.js";

const SPOILER = "echo start || rm -rf dist || echo done";
const CODE_BLOCK_APPS = [
  "whatsapp-cloud",
  "mattermost",
  "zulip",
  "rocketchat",
  "webex",
  "nextcloud-talk",
  "google-chat",
] as const;
const PLAIN_ONLY_APPS = ["dingtalk", "feishu", "synology-chat"] as const;

describe("Discord approval text", () => {
  async function ask(detail: string) {
    const posted: unknown[] = [];
    const surface = createDiscordPromptSurface({
      thread: { post: async (value: unknown) => (posted.push(value), {}) } as never,
    });
    const broker = new ChannelPromptBroker();
    broker.beginTurn({
      agentId: "a1",
      platform: "discord",
      userId: "u1",
      channelId: "c1",
      surface,
    });
    void broker.requestApproval({ agentId: "a1", title: "Bash", detail });
    await vi.waitFor(() => expect(posted.length).toBeGreaterThan(0));
    const card = JSON.stringify(posted.at(-1));
    broker.dispose();
    return { posted, card };
  }

  it("shows spoiler bars literally, inside a code block", async () => {
    const { card } = await ask(SPOILER);
    expect(card).toContain(JSON.stringify(`\`\`\`\n${SPOILER}\n\`\`\``).slice(1, -1));
    expect(card).toContain("Approve once");
  });

  it("puts the separate parts of a long command in code blocks too", async () => {
    const { posted } = await ask(`${SPOILER} ${"a".repeat(700)}`);
    expect(posted[0]).toMatch(/^```\n[\s\S]*\n```$/);
  });

  it.each(["echo ``` || rm -rf dist", "echo {{emoji:wave}}"])(
    "offers only Deny for %j",
    async (detail) => {
      const { card } = await ask(detail);
      expect(card).not.toContain("Approve");
      expect(card).toContain("Deny");
    },
  );
});

describe("typed-reply chat apps", () => {
  async function ask(platform: ExtraTransportOptions["connection"]["platform"], detail: string) {
    const sent: string[] = [];
    const broker = new ChannelPromptBroker();
    const approvals = createTextApprovals(
      { connection: { platform }, prompts: broker } as unknown as ExtraTransportOptions,
      new AbortController().signal,
    );
    const surface = approvals.surfaceFor({
      message: {},
      reply: async (text: string) => void sent.push(text),
    } as never)!;
    broker.beginTurn({ agentId: "a1", platform: "matrix", userId: "u1", channelId: "c1", surface });
    void broker.requestApproval({ agentId: "a1", title: "Bash", detail });
    await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0));
    broker.dispose();
    return sent[0]!;
  }

  it.each(CODE_BLOCK_APPS)("%s shows a command in a code block", async (platform) => {
    const card = await ask(platform, SPOILER);
    expect(card).toContain(`\`\`\`\n${SPOILER}\n\`\`\``);
    expect(card).toContain('"approve ');
  });

  it.each(CODE_BLOCK_APPS)("%s offers only Deny when the block would break", async (platform) => {
    const card = await ask(platform, "echo ``` *x*");
    expect(card).not.toContain('"approve ');
    expect(card).toContain('"deny ');
  });

  it.each(PLAIN_ONLY_APPS)("%s offers only Deny for markup", async (platform) => {
    const card = await ask(platform, SPOILER);
    expect(card).not.toContain('"approve ');
    expect(card).toContain('"deny ');
  });

  it.each(PLAIN_ONLY_APPS)("%s keeps Approve for plain text", async (platform) => {
    expect(await ask(platform, "npm test --silent")).toContain('"approve ');
  });

  it.each(["matrix", "email"] as const)("%s sends the command as written", async (platform) => {
    const card = await ask(platform, SPOILER);
    expect(card).toContain(`Bash\n${SPOILER}\n`);
    expect(card).toContain('"approve ');
  });
});

describe("plain-only rules", () => {
  it.each([
    "ls *.log",
    "cat <a >b",
    "[x](http://y)",
    "python __init__.py",
    "# hidden",
    "echo &lt;",
    "echo `id`",
    "rm a\\*",
  ])("refuses %j", (detail) => {
    for (const platform of PLAIN_ONLY_APPS)
      expect(APPROVAL_TEXT[platform].shows!(detail)).toBe(false);
  });

  it("keeps a file path card approvable", () => {
    for (const platform of PLAIN_ONLY_APPS)
      expect(
        APPROVAL_TEXT[platform].shows!("src/my_file.ts\n\nOpen Amble to see the full request."),
      ).toBe(true);
  });

  it("refuses lines DingTalk would run together", () => {
    expect(APPROVAL_TEXT.dingtalk.shows!("npm ci\nnpm test")).toBe(false);
  });

  it("refuses a Google Chat link label", () => {
    expect(APPROVAL_TEXT["google-chat"].shows!("echo <a|b>")).toBe(false);
  });
});
