import { describe, expect, it } from "vitest";
import {
  CARPLAY_MAX_CHATS,
  decideCarPlayStart,
  buildCarPlaySnapshot,
  setupIssueTitleVariants,
  voiceStateFor,
  type CarPlayBuildInput,
  type CarPlaySetupIssue,
  type CarPlayVoiceInput,
} from "./model";

const voice = (
  overrides: Partial<CarPlayVoiceInput> = {},
): CarPlayVoiceInput => ({
  phase: "disabled",
  active: false,
  muted: false,
  activeBotId: null,
  chatTitle: null,
  error: null,
  interrupted: false,
  ...overrides,
});

const input = (
  overrides: Partial<CarPlayBuildInput> = {},
): CarPlayBuildInput => ({
  signedIn: true,
  accessBlocked: false,
  admitted: true,
  hostsLoaded: true,
  hosts: [{ id: "host-a", name: "Studio Mac", online: true }],
  bots: [
    {
      id: "scout",
      name: "Scout",
      serverId: "host-a",
      agentId: "agent-1",
      hostName: "Studio Mac",
    },
    {
      id: "keeper",
      name: "Keeper",
      serverId: "host-a",
      agentId: "agent-2",
      hostName: "Studio Mac",
    },
  ],
  chats: [
    {
      id: "chat-1",
      title: "Plan the week",
      botId: "scout",
      botName: "Scout",
      serverId: "host-a",
      agentId: "agent-1",
      updatedAt: 10,
    },
    {
      id: "chat-2",
      title: "  ",
      botId: "keeper",
      botName: "Keeper",
      serverId: "host-a",
      agentId: "agent-2",
      updatedAt: 20,
    },
    {
      id: "chat-3",
      title: "Archived",
      botId: "scout",
      botName: "Scout",
      serverId: "host-a",
      agentId: "agent-1",
      updatedAt: 30,
      archived: true,
    },
  ],
  chatsLoading: false,
  pinnedChatIds: ["chat-1"],
  selectedHostId: null,
  selectedBotId: null,
  activeChatId: null,
  voiceAvailable: true,
  microphoneDenied: false,
  voice: voice(),
  ...overrides,
});

describe("CarPlay snapshot rows", () => {
  it("lists pinned chats in the phone's order, then recent, without archived rows", () => {
    const snapshot = buildCarPlaySnapshot(input());
    expect(snapshot.pinnedChats.map((chat) => chat.id)).toEqual(["chat-1"]);
    expect(snapshot.recentChats.map((chat) => chat.id)).toEqual(["chat-2"]);
    expect(snapshot.recentChats[0]?.title).toBe("New chat");
    expect(snapshot.recentChats[0]?.detail).toBe("Keeper");
  });

  it("caps the combined chat list at eleven rows with New voice call above them", () => {
    const chats = Array.from({ length: 20 }, (_, index) => ({
      id: `chat-${index}`,
      title: `Chat ${index}`,
      botId: "scout",
      botName: "Scout",
      serverId: "host-a",
      agentId: `agent-${index}`,
      updatedAt: index,
    }));
    const snapshot = buildCarPlaySnapshot(input({ chats, pinnedChatIds: [] }));
    expect(snapshot.pinnedChats).toHaveLength(0);
    expect(snapshot.recentChats).toHaveLength(CARPLAY_MAX_CHATS);
    expect(snapshot.recentChats[0]?.id).toBe("chat-19");
  });

  it("marks the selected host and Bot, falling back to the first online host and first Bot", () => {
    const snapshot = buildCarPlaySnapshot(
      input({
        hosts: [
          { id: "offline", name: "Offline PC", online: false },
          { id: "online", name: "Studio Mac", online: true },
        ],
      }),
    );
    expect(snapshot.selectedHostId).toBe("online");
    expect(snapshot.selectedBotId).toBe("scout");
    expect(snapshot.bots[0]?.detail).toBe("Studio Mac");
  });

  it("names signed out, no computer, offline and loading states in Amble's wording", () => {
    expect(
      buildCarPlaySnapshot(input({ hosts: [], signedIn: false })).placeholder,
    ).toBe("Sign in to Amble on your iPhone");
    expect(buildCarPlaySnapshot(input({ hosts: [] })).placeholder).toBe(
      "Add a computer in Amble on your iPhone",
    );
    expect(
      buildCarPlaySnapshot(
        input({ hosts: [{ id: "host-a", name: "Mac", online: false }] }),
      ).placeholder,
    ).toBe("Can't reach your computer");
    expect(
      buildCarPlaySnapshot(input({ hostsLoaded: false })).placeholder,
    ).toBe("Loading computers…");
    expect(
      buildCarPlaySnapshot(input({ chats: [], chatsLoading: true }))
        .placeholder,
    ).toBe("Loading chats…");
    expect(
      buildCarPlaySnapshot(input({ accessBlocked: true })).placeholder,
    ).toBe("Access is limited on your iPhone");
  });
});

describe("CarPlay voice states", () => {
  it("maps every voice phase and keeps the failure message off the car", () => {
    expect(voiceStateFor(voice())).toEqual({ state: "ready", issue: null });
    expect(voiceStateFor(voice({ active: true, phase: "starting" }))).toEqual({
      state: "processing",
      issue: null,
    });
    expect(voiceStateFor(voice({ active: true, phase: "listening" }))).toEqual({
      state: "listening",
      issue: null,
    });
    for (const phase of ["submitting", "waiting", "stopping"] as const) {
      expect(voiceStateFor(voice({ active: true, phase })).state).toBe(
        "processing",
      );
    }
    expect(voiceStateFor(voice({ active: true, phase: "playing" }))).toEqual({
      state: "responding",
      issue: null,
    });
    expect(
      voiceStateFor(
        voice({
          active: true,
          phase: "listening",
          error: { issue: "hostOffline", message: "a long technical failure" },
        }),
      ),
    ).toEqual({ state: "error", issue: "hostOffline" });
  });

  it("reports an interrupted call as Error until audio returns", () => {
    expect(
      voiceStateFor(
        voice({ active: true, phase: "listening", interrupted: true }),
      ),
    ).toEqual({
      state: "error",
      issue: "audioInterrupted",
    });
    const snapshot = buildCarPlaySnapshot(
      input({
        voice: voice({ active: true, phase: "listening", interrupted: true }),
      }),
    );
    expect(snapshot.voice.state).toBe("error");
    expect(snapshot.voice.errorTitleVariants).toEqual([
      "Audio interrupted",
      "Audio interrupted",
    ]);
  });

  it("gives every setup issue a short driver-safe title and drops raw details", () => {
    const issues: CarPlaySetupIssue[] = [
      "accessBlocked",
      "signedOut",
      "noHost",
      "hostOffline",
      "voiceUnavailable",
      "hostNotReady",
      "microphoneDenied",
      "noBots",
      "callRefused",
      "audioInterrupted",
      "generic",
    ];
    for (const issue of issues) {
      const titles = setupIssueTitleVariants(issue);
      expect(titles.length).toBeGreaterThanOrEqual(1);
      for (const title of titles) expect(title.length).toBeLessThanOrEqual(60);
    }
    const snapshot = buildCarPlaySnapshot(
      input({
        voice: voice({
          active: true,
          phase: "listening",
          error: {
            issue: "generic",
            message: "SQLITE_BUSY: /Users/private/db",
          },
        }),
      }),
    );
    expect(snapshot.voice.errorTitleVariants.join(" ")).not.toContain("SQLITE");
    expect(snapshot.voice.errorTitleVariants).toContain("Something went wrong");
  });

  it("exposes mute and Stop controls from the voice snapshot", () => {
    const snapshot = buildCarPlaySnapshot(
      input({
        voice: voice({
          active: true,
          phase: "playing",
          muted: true,
          activeBotId: "keeper",
        }),
      }),
    );
    expect(snapshot.voice).toMatchObject({
      state: "responding",
      muted: true,
      canStopReply: true,
      activeBotName: "Keeper",
    });
  });

  it("marks the starting phase and names the Bot being called", () => {
    const starting = buildCarPlaySnapshot(
      input({
        voice: voice({ active: true, phase: "starting", activeBotId: "scout" }),
      }),
    );
    expect(starting.voice).toMatchObject({
      state: "processing",
      starting: true,
      activeBotName: "Scout",
    });
    const thinking = buildCarPlaySnapshot(
      input({
        voice: voice({ active: true, phase: "waiting", activeBotId: "scout" }),
      }),
    );
    expect(thinking.voice).toMatchObject({
      state: "processing",
      starting: false,
      activeBotName: "Scout",
    });
  });
});

describe("CarPlay Bot pictures", () => {
  const withPictures = (picture: string | null | undefined) =>
    input({
      bots: [
        {
          id: "scout",
          name: "Scout",
          serverId: "host-a",
          agentId: "agent-1",
          hostName: "Studio Mac",
          picture,
        },
      ],
    });

  it("carries a Bot's Pet picture on its row and on the voice screen while it is called", () => {
    const url =
      "file:///var/mobile/Caches/amble-carplay-pets/scout.1a2b3c4d.png";
    const idle = buildCarPlaySnapshot(withPictures(url));
    expect(idle.bots[0]?.picture).toBe(url);
    expect(idle.voice.activePicture).toBeNull();
    const calling = buildCarPlaySnapshot({
      ...withPictures(url),
      voice: voice({ active: true, phase: "listening", activeBotId: "scout" }),
    });
    expect(calling.voice.activePicture).toBe(url);
  });

  it("leaves the picture empty for a Bot with no Pet so the car keeps its orb and symbol", () => {
    const snapshot = buildCarPlaySnapshot({
      ...withPictures(undefined),
      voice: voice({ active: true, phase: "listening", activeBotId: "scout" }),
    });
    expect(snapshot.bots[0]?.picture).toBeNull();
    expect(snapshot.voice.activePicture).toBeNull();
  });

  it("drops anything that is not a local PNG file", () => {
    for (const bad of [
      "https://example.com/pet.png",
      "file:///tmp/pet.webp",
      "javascript:alert(1)",
      "file:///tmp/pet.png?x=1",
      `file:///${"a".repeat(600)}.png`,
      "",
    ]) {
      expect(
        buildCarPlaySnapshot(withPictures(bad)).bots[0]?.picture,
      ).toBeNull();
    }
  });
});

describe("CarPlay start decisions", () => {
  const target = {
    botId: "scout",
    serverId: "host-a",
    agentId: "agent-1",
  };
  const facts = (
    overrides: Partial<Parameters<typeof decideCarPlayStart>[0]> = {},
  ) => ({
    target,
    admitted: true,
    accessBlocked: false,
    botsReady: true,
    voiceAvailable: true,
    activeCall: false,
    activeServerId: null,
    activeAgentId: null,
    hostOnline: true,
    voiceReadiness: null,
    microphoneDenied: false,
    ...overrides,
  });

  it("starts only after the same gates as the phone's call button", () => {
    expect(decideCarPlayStart(facts())).toEqual({ kind: "start", target });
    expect(decideCarPlayStart(facts({ admitted: false })).kind).toBe("refuse");
    expect(decideCarPlayStart(facts({ accessBlocked: true }))).toMatchObject({
      kind: "refuse",
      issue: "accessBlocked",
    });
    expect(decideCarPlayStart(facts({ botsReady: false }))).toMatchObject({
      kind: "wait",
    });
    expect(decideCarPlayStart(facts({ target: null }))).toMatchObject({
      kind: "refuse",
      issue: "noBots",
    });
    expect(decideCarPlayStart(facts({ voiceAvailable: false }))).toMatchObject({
      kind: "refuse",
      issue: "voiceUnavailable",
    });
    expect(decideCarPlayStart(facts({ hostOnline: false }))).toMatchObject({
      kind: "refuse",
      issue: "hostOffline",
    });
    expect(
      decideCarPlayStart(
        facts({ voiceReadiness: "Voice is not set up here." }),
      ),
    ).toMatchObject({
      kind: "refuse",
      issue: "hostNotReady",
      message: "Voice is not set up here.",
    });
    expect(decideCarPlayStart(facts({ microphoneDenied: true }))).toMatchObject(
      {
        kind: "refuse",
        issue: "microphoneDenied",
      },
    );
  });

  it("refuses a second call but lets Listen continue the active one", () => {
    expect(
      decideCarPlayStart(
        facts({
          activeCall: true,
          activeServerId: "host-b",
          activeAgentId: "agent-9",
        }),
      ),
    ).toMatchObject({ kind: "refuse", issue: "callRefused" });
    expect(
      decideCarPlayStart(
        facts({
          activeCall: true,
          activeServerId: "host-a",
          activeAgentId: "agent-1",
        }),
      ),
    ).toEqual({ kind: "start", target });
  });
});
