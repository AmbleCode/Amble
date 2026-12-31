import { ambleToolsResources } from "@/i18n/resources/amble-tools";
// Amble's additions to and overrides of the base en catalog. This overlay is deep-merged on
// top, and Amble wins on conflicts.
import { extensionDemoResources } from "@/i18n/resources/extension-demo";
import { terminalAppearanceResources } from "@/i18n/resources/terminal-appearance";
import { chatShareResources } from "@/i18n/resources/chat-share";
import { shareInResources } from "@/i18n/resources/share-in";
import { sharedChatResources } from "@/i18n/resources/shared-chat";
import { dangerousCommandsResources } from "@/i18n/resources/dangerous-commands";
import { agentMemoryResources } from "@/i18n/resources/agent-memory";
import { sandboxToolsResources } from "@/i18n/resources/sandbox-tools";
import { toolApprovalRulesResources } from "@/i18n/resources/tool-approval-rules";
import { agentProtectionsResources } from "@/i18n/resources/agent-protections";
import { prRepairEnglish } from "@/i18n/resources/pr-repair";
import { contextControlsResources } from "@/i18n/resources/context-controls";
import { providerRestrictionsResources } from "@/i18n/resources/provider-restrictions";
import { subscriptionStatusResources } from "@/i18n/resources/subscription-status";
import { purchaseHostNoteResources } from "@/i18n/resources/purchase-host-note";
import { projectRemovalSchedulesResources } from "@/i18n/resources/project-removal-schedules";
import { retiredHostedModelResources } from "@/i18n/resources/retired-hosted-model";
import { remoteViewingAllowanceResources } from "@/i18n/resources/remote-viewing-allowance";
import { multiAccountNoticeResources } from "@/i18n/resources/multi-account-notice";
import { ambleRoutingResources } from "@/i18n/resources/amble-routing";
import { credentialPoolResources } from "@/i18n/resources/credential-pool";
import { heartbeatTimingResources } from "@/i18n/resources/heartbeat-timing";
import { documentToolsResources } from "@/i18n/resources/document-tools";
import { sideChatResources } from "@/i18n/resources/side-chat";
import { ambleCloudResources } from "@/i18n/resources/amble-cloud";
import { executionLocationResources } from "@/i18n/resources/execution-location";
import { scheduleRunOnResources } from "@/i18n/resources/schedule-run-on";
import { setupWalkthroughResources } from "@/i18n/resources/setup-walkthrough";
import { botsActionsResources } from "@/i18n/resources/bots-actions";
import { helpCenterEnglish } from "@/i18n/resources/help-center";
import { enPorted } from "@/i18n/resources/amble-ported";
import { enNavPorted } from "@/i18n/resources/amble-nav-ported";
import { enWiringPorted } from "@/i18n/resources/amble-wiring-ported";
import { enRestored } from "@/i18n/resources/amble-restored-ported";
import { enOrchestrationPorted } from "@/i18n/resources/amble-orchestration-ported";
import { enRepositoryPorted } from "@/i18n/resources/amble-repository-ported";
import { en as ambleEn } from "@/i18n/resources/en";
import { watchCompanionResources } from "@/i18n/resources/watch-companion";
import { voicePreviewResources } from "@/i18n/resources/voice-preview";
import { exploreResources } from "@/i18n/resources/explore";
import { botsHeadingsResources } from "@/i18n/resources/bots-headings";
import { replySpeedResources } from "@/i18n/resources/reply-speed";
import { contextHandoffSettingResources } from "@/i18n/resources/context-handoff-setting";
import { chatRecapCompactResources } from "@/i18n/resources/chat-recap-compact";
import { previewSimulatorControlResources } from "@/i18n/resources/preview-simulator-control";
import { generativeUiCardsResources } from "@/i18n/resources/generative-ui-cards";
import { failedReplyResources } from "@/i18n/resources/failed-reply";
import { builtInToolsResources } from "@/i18n/resources/built-in-tools";
import { browserPushResources } from "@/i18n/resources/browser-push";
import { botCostHistoryResources } from "@/i18n/resources/bot-cost-history";
import { chatPillsResources } from "@/i18n/resources/chat-pills";
import { settingsTabsResources } from "@/i18n/resources/settings-tabs";
import { agentLimitResources } from "@/i18n/resources/agent-limit";
import { updateWhenIdleResources } from "@/i18n/resources/update-when-idle";
import { connectorOutcomeResources } from "@/i18n/resources/connector-outcome";
import { queueReceiptResources } from "@/i18n/resources/queue-receipt";
import { simulatorsResources } from "@/i18n/resources/simulators";
import { worktreeDirectoryResources } from "@/i18n/resources/worktree-directory";
import { worktreeRetentionResources } from "@/i18n/resources/worktree-retention";
import { agentNotificationsResources } from "@/i18n/resources/agent-notifications";
import { secureKeysResources } from "@/i18n/resources/secure-keys";
import { agentReplyDeliveryResources } from "@/i18n/resources/agent-reply-delivery";
import { orchestrationWorkerPermissionsResources } from "@/i18n/resources/orchestration-worker-permissions";
import { connectionUsageResources } from "@/i18n/resources/connection-usage";
import { deviceListResources } from "@/i18n/resources/device-list";
import { cloudUsageResources } from "@/i18n/resources/cloud-usage";
import { quickAccessResources } from "@/i18n/resources/quick-access";
import { modelCatalogueResources } from "@/i18n/resources/model-catalogue";
import { messageReactionsResources } from "@/i18n/resources/message-reactions";
import { phoneActionsResources } from "@/i18n/resources/phone-actions";
import { computerControlResources } from "@/i18n/resources/computer-control";
import { appBadgeResources } from "@/i18n/resources/app-badge";
import { desktopBackgroundResources } from "@/i18n/resources/desktop-background";
import { discordPresenceResources } from "@/i18n/resources/discord-presence";
import { appBackgroundResources } from "@/i18n/resources/app-background";
import { desktopKeyBarResources } from "@/i18n/resources/desktop-key-bar";
import { remoteAudioQualityResources } from "@/i18n/resources/remote-audio-quality";
import { desktopCodecResources } from "@/i18n/resources/desktop-codec";
import { remoteDesktopSessionResources } from "@/i18n/resources/remote-desktop-session";
import { remoteDesktopViewerResources } from "@/i18n/resources/remote-desktop-viewer";
import { recoveredDatabaseResources } from "@/i18n/resources/recovered-database";
import { archivedViewResources } from "@/i18n/resources/archived-view";
import { mergeResources, type Widen } from "../merge";
import { brandResources } from "@/features/navigation/product-name";
import { localizeResources } from "../localize";
import type { TranslationResources as PaseoResources } from "@/i18n/resources/en";

export const enDelta = {
  watchCompanion: watchCompanionResources["en"],
  voicePreview: voicePreviewResources.en,
  botsHeadings: botsHeadingsResources.en,
  replySpeed: replySpeedResources.en,
  contextHandoffSetting: contextHandoffSettingResources.en,
  chatRecapCompact: chatRecapCompactResources.en,
  previewSimulatorControl: previewSimulatorControlResources.en,
  generativeUiCards: generativeUiCardsResources.en,
  failedReply: failedReplyResources.en,
  builtInTools: builtInToolsResources.en,
  botCostHistory: botCostHistoryResources["en"],
  chatPills: chatPillsResources["en"],
  settingsTabs: settingsTabsResources.en,
  browserPush: browserPushResources["en"],
  agentLimit: agentLimitResources.en,
  updateWhenIdle: updateWhenIdleResources.en,
  connectorOutcome: connectorOutcomeResources.en,
  queueReceipt: queueReceiptResources.en,
  simulators: simulatorsResources.en,
  worktreeDirectory: worktreeDirectoryResources.en,
  worktreeRetention: worktreeRetentionResources.en,
  agentNotifications: agentNotificationsResources.en,
  secureKeys: secureKeysResources.en,
  agentReplyDelivery: agentReplyDeliveryResources.en,
  orchestrationWorkerPermissions: orchestrationWorkerPermissionsResources.en,
  connectionUsage: connectionUsageResources.en,
  deviceList: deviceListResources.en,
  quickAccess: quickAccessResources.en,
  cloudUsage: cloudUsageResources.en,
  modelCatalogue: modelCatalogueResources.en,
  reactions: messageReactionsResources.en,
  computerControl: computerControlResources.en,
  phone: phoneActionsResources.en,
  appBadge: appBadgeResources.en,
  desktopBackground: desktopBackgroundResources.en,
  desktopKeyBar: desktopKeyBarResources.en,
  remoteAudioQuality: remoteAudioQualityResources.en,
  desktopCodec: desktopCodecResources.en,
  remoteDesktopSession: remoteDesktopSessionResources.en,
  remoteDesktopViewer: remoteDesktopViewerResources.en,
  appBackground: appBackgroundResources.en,
  discordPresence: discordPresenceResources.en,
  recoveredDatabase: recoveredDatabaseResources.en,
  helpCenter: helpCenterEnglish,
  providerRestrictions: providerRestrictionsResources["en"],
  mobileSubscriptionRead: subscriptionStatusResources["en"],
  purchaseHostNote: purchaseHostNoteResources["en"],
  projectRemovalSchedules: projectRemovalSchedulesResources["en"],
  devices: {
    relayPaidHint: "Premium and above. Free connects over your local network or Tailscale.",
  },
  retiredHostedModel: retiredHostedModelResources["en"],
  remoteViewingAllowance: remoteViewingAllowanceResources["en"],
  multiAccountNotice: multiAccountNoticeResources["en"],
  ambleRouting: ambleRoutingResources["en"],
  credentialPool: credentialPoolResources["en"],
  heartbeatTiming: heartbeatTimingResources.en,
  documentTools: documentToolsResources.en,
  sideChat: sideChatResources.en,
  ambleCloud: ambleCloudResources["en"],
  executionLocation: executionLocationResources["en"],
  scheduleRunOn: scheduleRunOnResources["en"],
  setupWalkthrough: setupWalkthroughResources.en,
  botsActions: botsActionsResources["en"],
  extensionDemo: extensionDemoResources["en"],
  chatShare: chatShareResources["en"],
  shareIn: shareInResources["en"],
  sharedChat: sharedChatResources["en"],
  dangerousCommands: dangerousCommandsResources["en"],
  sandboxTools: sandboxToolsResources["en"],
  toolApprovalRules: toolApprovalRulesResources["en"],
  agentProtections: agentProtectionsResources["en"],
  agentMemory: agentMemoryResources["en"],
  prRepair: prRepairEnglish,
  contextControls: contextControlsResources["en"],
  repositoryMemory: {
    initialSave: "First save",
    scopeLabel: "Memory scope",
    worktree: "This worktree",
    repository: "This repository",
    off: "Off",
    scopeHint:
      "Repository scope shares stable decisions across linked worktrees on this computer. Existing worktree entries stay local.",
    offHint: "Decision saves and recall are off. Saved entries and drafts are retained.",
    stableHint:
      "Save only stable decisions or conventions for this repository. Do not save secrets, drafts or transcripts.",
    unavailable:
      "Repository memory is unavailable. Check access to the main checkout, or choose This worktree.",
    sourceWorktree: "Source worktree",
    author: "Author agent",
    basedOnRevision: "Based on revision",
    repositoryRevision: "Repository read revision",
    superseded: "Older or locally overridden decisions remain stored: {{total}}.",
  },
  common: {
    actions: {
      details: "Details",
    },
  },
  composer: {
    clientCommands: {
      togglePet: "Show or hide the floating pet",
      skillLibrary: "Browse ready-made skills and add them to your agents",
      delegate: "Hand this chat to another Bot",
      hatchPet: "Hatch a new pet from a description",
    },
    recentPrompts: {
      title: "Recent prompts",
      searchPlaceholder: "Search prompts...",
      empty: "No prompts loaded in this conversation",
      noMatch: "No matching prompts",
      hint: "Adds text to your draft. Attachments are not included.",
      star: "Star prompt",
      unstar: "Unstar prompt",
      starDraft: "Star draft",
      scopeThread: "Chat",
      scopeProject: "Project",
      scopeAll: "All",
      loading: "Loading older prompts…",
    },
  },
  sessions: {
    matchUser: "User message",
    matchAssistant: "Assistant reply",
  },
  importSession: {
    providerSessions: "Agent sessions",
    handoff: {
      openExport: "Open export file",
      searchConversations: "Search conversation titles",
      exportLoaded_one: "{{name}} · {{count}} conversation ready to review",
      exportLoaded_other: "{{name}} · {{count}} conversations ready to review",
      ignoredFiles_one: "{{count}} unrelated file omitted.",
      ignoredFiles_other: "{{count}} unrelated files omitted.",
      exportLoaded: "{{name}} · {{count}} conversations ready to review",
      ignoredFiles: "{{count}} unrelated files omitted.",
      title: "File or text",
      hint: "Bring a conversation from ChatGPT, Claude or another app. Paste the chat text or exported conversation JSON, then review it before continuing.",
      source: "Original chat app",
      input: "Conversation text or JSON",
      inputPlaceholder: "Paste a conversation, or the JSON from your data export",
      review: "Review conversation",
      conversation: "Choose a conversation",
      showMessage: "View full message",
      hideMessage: "Hide full message",
      contextSource: "Context from {{source}}",
      textOnly:
        "Only conversation text is included. Images, files, tool output and alternate branches are not transferred.",
      truncated:
        "This preview includes only the most recent {{limit}} characters. Review or edit the exact context below before continuing.",
      omittedConversations: "{{count}} conversations had no supported text and were skipped.",
      context: "Context to send",
      contextRequired: "Add conversation context before continuing.",
      requestRequired: "Describe the next step before continuing.",
      project: "Project",
      chooseProject: "Choose a project",
      noProjects: "Add or open a project on this computer to continue with this context.",
      provider: "Continue using",
      chooseProvider: "Choose agent software",
      noProviders: "Connect agent software in AI & Agents to continue.",
      loadingProviders: "Checking available agent software…",
      providerUnavailable:
        "The selected agent software is unavailable. Reconnect or choose another.",
      projectUnavailable: "The selected project is unavailable. Reconnect or choose another.",
      nextRequest: "What would you like to do next?",
      requestPlaceholder: "Describe the next step for this project",
      newSession:
        "This creates a new session using the selected agent's configured account and approvals. It does not resume your original web chat.",
      continue: "Continue with this context",
      creating: "Creating session…",
      sources: {
        chatgpt: "ChatGPT",
        claude: "Claude",
        grok: "Grok",
        other: "Another app",
      },
      errors: {
        empty: "Paste a conversation to review.",
        fileTooLarge: "This file exceeds 20 MB. Choose a smaller export or paste one conversation.",
        invalidArchive:
          "This ZIP could not be read. Export it again or choose its conversation JSON file.",
        unsafeArchive:
          "This ZIP contains unsupported paths or entries. Choose its conversation JSON file instead.",
        archiveTooLarge:
          "This ZIP exceeds the import limits. Choose a smaller export or one conversation file.",
        unsupportedFile: "Choose one JSON, text or ZIP conversation export.",
        readFailed: "The file could not be opened. Choose it again or paste the conversation.",
        tooLarge:
          "Use a smaller export or paste one conversation (up to 2 million characters and 500 conversations).",
        invalidJson:
          "This JSON is incomplete or invalid. Paste the complete conversation JSON or chat text.",
        unsupported:
          "No supported conversation text was found. Paste the chat text, ChatGPT conversation JSON, or Claude conversation JSON.",
        ambiguousBranch:
          "The ChatGPT conversation branch could not be determined. Paste the conversation text instead.",
        createFailed:
          "The session could not be created. Check the connection and try again; retrying unchanged context reuses the same request.",
        contextTooLarge: "Shorten the context to 24,000 characters before continuing.",
        requestTooLarge: "Shorten the next request to 8,000 characters before continuing.",
      },
    },
    archived: {
      title: "Amble history",
      open: "Open {{title}}",
      hint: "Chats you archived. Opening one shows it as it was; nothing is sent.",
      loading: "Loading archived chats…",
      failed: "Could not load archived chats.",
      empty: "No archived chats.",
      noMatches: "No archived chats match.",
    },
    hidden: {
      title: "Hidden agents",
      hint: "Agents hidden from the workspace list. Opening one shows it as it was; nothing is sent.",
      loading: "Loading hidden agents…",
      failed: "Could not load hidden agents.",
      empty: "No hidden agents.",
      noMatches: "No hidden agents match.",
    },
    historyFilters: {
      archived: "Archived chats",
    },
    addAll: {
      action: "Add all {{provider}} chats",
      hint: "Adds every saved {{provider}} chat on this computer, with its project folder. Nothing is sent.",
      added_one: "{{count}} conversation added to Amble.",
      added_other: "{{count}} conversations added to Amble.",
      failed_one: "{{count}} conversation could not be added.",
      failed_other: "{{count}} conversations could not be added.",
      stop: "Stop import",
      resume: "Retry import",
      states: {
        discovering: "Finding saved conversations…",
        adding: "Adding conversations…",
        complete: "Available history added",
        stopped: "Import stopped",
        failed: "Some history still needs attention",
      },
      errors: {
        unsupported:
          "This app does not support saved-history discovery on this computer. Its existing Amble conversations remain available in Amble history.",
        discovery:
          "History could not be read. Check this computer’s connection and the app’s setup, then retry.",
        import:
          "Some conversations could not be added. Your successful imports are saved; retry to continue with what remains.",
        incomplete:
          "The host returned conversations that were already processed. Discovery could not confirm completion. Refresh the host connection and retry.",
      },
    },
    webApps: {
      chatgptUnavailable:
        "ChatGPT sign-in does not give Amble access to your web or app chat history and projects. Codex sessions on this computer can be added by choosing Codex.",
      claudeUnavailable:
        "Amble cannot automatically read Claude web or app chats and projects through a supported personal-history connection. Claude Code sessions on this computer can be added by choosing Claude Code.",
    },
    bulk: {
      done: "Done",
    },
  },
  workspace: {
    tabs: {
      fallback: {
        tasks: "Tasks",
        remoteDesktop: "Remote Desktop",
      },
      menu: {
        archiveAgent: "Archive agent",
      },
    },
    scripts: {
      actions: {
        view: "View in Terminal",
      },
    },
    git: {
      actions: {
        unavailable: {
          archiveNotWorktree:
            "Archive isn't available here because this workspace was not created as an Amble worktree",
        },
      },
    },
  },
  sidebar: {
    display: {
      sort: {
        byLabel: "Label",
      },
      grouping: {
        byLabel: "Label",
        none: "No grouping",
      },
    },
    actions: {
      newWorkspace: "New",
      library: "Projects",
    },
    sections: {
      bots: "Bots",
    },
    project: {
      actions: {
        groupByLabel: "Group by label",
      },
    },
    workspace: {
      actions: {
        newWorkspace: "New",
      },
    },
  },
  newWorkspace: {
    intents: {
      label: "How to start",
      change: "Chat",
      changeDescription: "Describe an idea, fix a problem, or ask a question.",
      try: "Preview",
      tryDescription: "Open the app preview without starting an agent.",
      terminal: "Terminal",
      terminalDescription: "Run a command or start a blank shell.",
    },
  },
  desktop: {
    daemon: {
      fullStatus: {
        hint: "Runs `amble daemon status` and shows the output",
      },
    },
    integrations: {
      cli: {
        keptForeign:
          "Kept a command that Amble didn't install. Remove it yourself to uninstall it.",
      },
    },
  },
  startup: {
    repair: {
      action: "Repair startup files",
      actionBusy: "Repairing startup files...",
      busyDetail: "Checking the startup files and confirming no Amble host is running.",
      backupKept: "The original file was kept at {{path}}.",
      results: {
        unavailable: "This Amble version cannot repair startup files on the connected host.",
        started: {
          repaired: "Repaired the startup file and started the local host.",
          filesValid: "The startup files were already valid. The local host started.",
        },
        notStarted: {
          repaired: "Repaired the startup file, but the local host did not start.",
          filesValid: "The startup files were already valid, and the local host did not start.",
        },
        blocked: {
          startInFlight:
            "Amble is already starting the local host. Wait for it to finish, then try again.",
          ownerRunning:
            "An Amble host is still running for this computer, so the startup file was left untouched.",
          ownerUnverified:
            "Amble could not confirm whether a host is running for this computer, so the startup file was left untouched.",
          fileChanged:
            "The startup file changed while it was being checked, so nothing was replaced.",
          unsupportedFile: "Amble will not replace this file.",
          readFailed: "Amble could not read the startup file, so nothing was replaced.",
          replaceFailed: "Amble could not replace the startup file, so nothing was moved.",
        },
      },
      prerequisites: {
        stopHost: "Stop the Amble host for this computer, then try again.",
        confirmNoHost: "Confirm that no Amble host is running for this computer, then try again.",
        retryRepair: "Choose Repair startup files again.",
        inspectFile: "Inspect the file below and remove or rename it yourself.",
        permissions: "Check that Amble can write to that folder, then try again.",
      },
    },
  },
  onboarding: {
    setup: {
      steps: {
        phone: {
          connectTitle: "Choose how to connect",
          connectDocs: "Docs",
          openConnectDocs: "Open connectivity documentation",
          recommended: "Recommended",
          relay: { title: "Relay", hint: "End-to-end encrypted, scan a QR code" },
          tailscale: { hint: "Requires some setup" },
        },
        providers: {
          title: "Your agents",
          description:
            "Amble runs the agent CLIs already on this computer. Connect multiple keys and accounts in Settings.",
        },
        plugins: {
          label: "Plugins",
          title: "Add-ons",
          description:
            "Choose add-ons to download. You can add or remove them later in Settings > Plugins.",
          designHint: "Design and mock up interfaces alongside your agents.",
          videoHint: "Edit video in the main panel with Amble agents helping.",
          none: "No add-ons are available to download right now. You can find them later in Settings > Plugins.",
          failed: "Some add-ons didn't install. Try again, or turn them off to skip them.",
          installed: "Already on this computer",
          installing: "Downloading and installing…",
          done: "Installed",
          skipped: "Skipped. You can install it later in Settings > Plugins.",
          retry: "Try again",
          later:
            "This computer can't download add-ons from here. Install them later from Settings > Plugins.",
        },
      },
    },
  },
  modelSelector: {
    connectedSwitchingKeys: "Saved keys",
    addSwitchingConnection: "Add",
    editSwitchingList: "Edit list",
    addSwitchingKey: "Add key",
    addSwitchingAccount: "Add account",
    addToSwitching: "Add {{key}} to automatic switching",
    removeFromSwitching: "Remove {{key}} from automatic switching",
    switchingAdded: "{{key}} added to automatic switching",
    switchingRemoved: "{{key}} removed from automatic switching",
    switchingEmpty: "No connections selected",
    noMoreSwitchingConnections:
      "All available connections for this provider are already in the list.",
    createSwitchingConnection: "Create a new connection",
    addConnection: "Add connection",
    switchingConnectionOwnerOnly:
      "People with Full Access can create a new connection in Settings → Connections.",
    switchingLimit: "This list can contain up to 100 connections. Remove one to add another.",
    keySelectionUnavailable:
      "Update Amble on this computer to add or remove connections from automatic switching.",
    keySelectionSaveFailed: "Couldn't save the list. The previous selection is still in use.",
    keyOrder: "Key order",
    editKeyOrder: "Edit order",
    hideKeyOrder: "Done",
    moveKeyUp: "Move {{key}} up",
    moveKeyDown: "Move {{key}} down",
    keyMoved: "{{key}} moved to position {{position}}",
    keyOrderSaveFailed: "Couldn't save the key order. The previous order is still in use.",
    keyOrderUnavailable: "Update Amble on this computer to change the key order",
    keyOrderDraftScope: "Used for new conversations on this device",
    keyOrderAgentScope: "Used for this conversation",
  },
  providerSelection: {
    notCheckedYet: "Not checked yet",
    checkingModels: "Checking models…",
    failed: "Failed",
  },
  pairing: {
    direct: {
      helper: "Enter the address of an Amble server.",
    },
    remoteSsh: {
      helper: "Connect to an Amble daemon running on the remote host.",
    },
  },
  rewind: {
    scopeWarning:
      "Only edits saved by this agent can be restored. Commands and other edits may remain.",
    descriptions: {
      conversation: "Return to this message. Current files stay as they are.",
      files: "Restore tracked file edits to this point. The chat stays as it is.",
      both: "Return to this message and restore tracked file edits.",
    },
  },
  panels: {
    file: {
      filePanels: {
        builtin: {
          pdf: "PDF",
          office: "Office document",
          apple: "Apple document",
          spreadsheet: "Spreadsheet",
          ebook: "E-book",
          archive: "Archive",
        },
      },
    },
  },
  providerUsage: {
    timing: {
      runsOutNow: "runs out now",
      runsOutIn: "runs out in {{duration}}",
    },
    account: {
      weeklyRemaining: "{{percent}}% weekly remaining",
      monthlyRemaining: "{{percent}}% monthly remaining",
      usageFailed: "Usage failed",
      weeklyUnavailable: "Weekly usage unavailable",
      drawerLabel: "{{account}}, {{summary}}",
    },
  },
  settings: {
    explore: exploreResources.en,
    sections: {
      marketplace: "Marketplace",
      account: "Account",
      billing: "Billing",
      watch: "Apple Watch",
    },
    notifications: {
      scopeHint:
        "Choose what interrupts you on this device. Your other devices keep their own settings.",
      info: "A conversation's alerts stay quiet while it is visible and focused. System notification permissions still apply.",
      permissionsLink: "Open Permissions",
      mode: {
        title: "Notify me about",
        mine: {
          label: "My prompts only",
          description:
            "Only prompts sent from this device alert you, including queued prompts. Choose which events below.",
        },
        all: {
          label: "All activity",
          description:
            "All prompts alert you, plus terminals needing attention and apps that fail to start. Choose which events below.",
        },
        off: {
          label: "Off",
          description:
            "Turns off activity alerts on this device. Updates, errors and permission requests stay visible in Amble.",
        },
      },
      sound: {
        title: "Sound & test",
      },
      tone: {
        section: "Sound",
        label: "Notification sound",
        systemHint: "Your device's usual sound.",
        toneHint: "Amble plays this, even in Do Not Disturb.",
        mutedHint: "Turn on Play sound to hear it.",
        system: "System sound",
        chime: "Chime",
        ding: "Ding",
        bell: "Bell",
        marimba: "Marimba",
        bubble: "Bubble",
        soft: "Soft",
      },
      activeDeviceFirst: {
        title: "Delay finished and failed alerts on other devices",
        hint: "For each computer turned on, the device you used in the last 2 minutes is alerted first. Others wait 90 seconds and are alerted only if the chat is still unread. Permission requests and questions are never delayed.",
      },
      delivery: {
        title: "Delivery status",
        disconnected: "Reconnect this computer to apply notification changes.",
        oldHost: "Update this computer's Amble host to use notification settings.",
      },
      digest: {
        title: "Finish summaries",
        scopeHint:
          "Routine finished work is grouped on this device. Your other devices keep their own settings.",
        enabled: {
          label: "Group finished work",
          hint: "Combines finished-agent alerts into one summary. Permission requests, failures and terminal attention always arrive immediately.",
        },
        interval: {
          label: "Send summary every",
          option: "Every {{minutes}} minutes",
        },
        summary: {
          title: "{{count}} completions",
          more: "+{{count}} more",
          truncated: "Earlier notices were omitted from this summary.",
        },
      },
    },
    hostSections: {
      startup: {
        label: "Open Amble on startup",
        hint: "Open Amble when you sign in to this computer",
        loading: "Loading startup setting...",
        saving: "Saving...",
        development: "Available in the installed desktop app",
        approval: "Allow Amble in macOS System Settings > General > Login Items",
        blocked: "Enable Amble in Windows Settings > Apps > Startup",
        loadFailed: "Could not load the startup setting. Try again. (DESKTOP_STARTUP_READ_FAILED)",
        saveFailed:
          "Could not change the startup setting. Try again. (DESKTOP_STARTUP_SAVE_FAILED)",
        retry: "Try again",
      },
      providerUpdates: {
        title: "Provider CLI updates",
        label: "Automatically update provider CLIs",
        hint: "Checks when turned on, then every 5 hours. CLIs you installed move to the provider's newer releases; Amble's own copies move to the versions in your Amble build. Open chats and custom commands stay unchanged.",
        loading: "Loading this computer’s update setting…",
        saving: "Saving…",
        offline: "Connect to this computer to change automatic updates.",
        unavailable: "Could not load this computer’s update setting. Reconnect to try again.",
        failed: "Could not save automatic updates. Try again. (PROVIDER_AUTO_UPDATE_SAVE_FAILED)",
        lastChecked: "Last checked {{time}}.",
        status: {
          updated: "Updated {{providers}}.",
          upToDate: "All supported CLIs are up to date.",
          noneChecked: "No installed CLI can report an update.",
          failed:
            "{{provider}} could not update. Open Settings > AI & agents and update it there. ({{reason}})",
          failedUnknown:
            "A provider CLI could not update. Open Settings > AI & agents and try its update there.",
        },
      },
      extensions: "Extensions",
      webAccess: {
        connectionDisabled:
          "Web connections are disabled. Turn on Web Access to use pairing links and account discovery.",
        activationFailed:
          "Couldn't enable web connections. Check this computer's relay startup settings, then retry.",
        on: "Web Access is allowed. Relay availability depends on this computer's settings and connection.",
        off: "Web Access is blocked. Amble relay connections to this computer are disabled.",
        loading: "Loading web access…",
        failed: "Unable to reach the host.",
      },
    },
    plugins: {
      globalTitle: "Plugins",
    },
    voice: {
      speed: "Speed",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "American English",
          british: "British English",
          spanish: "Spanish",
          french: "French",
          hindi: "Hindi",
          italian: "Italian",
          japanese: "Japanese",
          portuguese: "Portuguese",
          chinese: "Chinese",
        },
        addonHint:
          "Sounds native with the pronunciation add-on. Without it, Amble reads Latin-script text with English pronunciation and cannot read Hindi script.",
        unsupportedHint:
          "Japanese and Chinese are not supported yet. Amble reads Latin-script text with English pronunciation and cannot read this script.",
        genders: {
          female: "female",
          male: "male",
        },
      },
      hostedSection: "Hosted voice",
      hostedNoComputer: "Connect a computer to see its hosted voice allowance.",
      hostedUnknown: "This computer does not report a hosted voice allowance.",
      hostedUnlimited: "Included in your plan for {{computerName}}.",
      hostedRemaining: "{{minutes}} min remaining for {{computerName}}.",
      hostedExhausted: "No hosted voice time remains for {{computerName}}.",
    },
    general: {
      showThinking: {
        label: "Show thinking",
        description:
          "Request and show reasoning summaries where supported. Requests apply to new responses.",
      },
      syncSection: "Sync",
    },
    diagnostics: {
      errorHistory: {
        quickUnresolvedCount: "Unresolved ({{count}})",
        quickAllCount: "All issues ({{count}})",
        title: "Error history",
        rowTitle: "Per-device error history",
        rowHint: "Failures from pairing, builds, previews, permissions and the app itself",
        emptyHint: "No failures recorded yet. Problems appear here with their time and code.",
        open: "View",
        summary: "{{count}} recorded across {{devices}} devices",
        latest: "Most recent: {{code}} at {{time}}",
        deviceHint: "{{device}} · {{kind}} · {{count}} entries",
        entryMeta: "{{severity}} · {{state}} · {{time}}",
        copied: "Error details copied",
        copiedAll: "Error history copied",
        copyFailed: "Could not copy error history",
        copyAll: "Copy redacted",
        clearDeviceLabel: "Clear",
        clearDevice: "Clear error history for {{device}}",
        clearAll: "Clear error history",
        filterAll: "All",
        filterDevice: "Device",
        filterCode: "Code",
        filterResolution: "Status",
        filterDate: "Date",
        severity: {
          info: "Info",
          warning: "Warning",
          error: "Error",
          fatal: "Fatal",
        },
        resolution: {
          all: "All",
          open: "Open",
          retrying: "Retrying",
          resolved: "Resolved",
          dismissed: "Dismissed",
          superseded: "Superseded",
        },
        range: {
          all: "Any time",
          "24h": "Last 24 hours",
          "7d": "Last 7 days",
          "30d": "Last 30 days",
        },
        action: {
          retry: "Retry",
          regrant: "Re-grant",
          restart: "Restart",
          copy: "Copy",
          resolve: "Mark resolved",
          dismiss: "Dismiss",
          reopen: "Reopen",
        },
        followUpRetry: "Retry the action that failed.",
        followUpRegrant: "Grant access again in Devices & Access.",
        followUpRestart: "Restart the app or service that failed.",
        recentTitle: "Recent issues",
        recentSubtitle: "View and resolve connection and access issues.",
        quickAll: "All issues",
        quickUnresolved: "Unresolved",
        localSource: "Recorded on this device. Amble does not collect logs from other computers.",
        scopedSource: "Only issues from your shared apps are shown.",
        whatToDoNext: "What to do next",
        technicalDetails: "Technical details",
        techCode: "Code",
        techLocalTime: "Local time",
        techReview: "Review these details before sharing them.",
        copyDetails: "Copy redacted details",
        filtersToggle: "Filters",
        showAll: "Show all {{count}} issues",
        occurrences: "{{count}} saved occurrences",
        historyTitle: "Occurrence history",
        historyHint: "Saved occurrences, newest first. Older records may no longer be retained.",
        moreOccurrences: "Show more occurrences",
        techSession: "Session",
        techTransport: "Connection",
        howRetry: "How to retry",
        howRegrant: "How to reconnect",
        howRestart: "How to restart",
      },
    },
    appearance: {
      layout: {
        contentWidthAccessibility: "Content width in pixels",
        reset: "Reset",
        resetAccessibility: "Reset content width to default",
      },
      theme: {
        options: {
          forest: "Forest",
          teal: "Teal",
          plum: "Plum",
          rose: "Rose",
        },
      },
      composerIndicator: {
        title: "Composer indicator",
        label: "Tracks",
        options: {
          "context-and-usage": "Context & usage",
          context: "Context",
          usage: "Usage",
        },
        descriptions: {
          "context-and-usage": "Ring: context used. Number: selected account usage.",
          context: "Ring and number: context used.",
          usage: "Ring and number: selected account usage.",
        },
      },
      chatOutline: {
        title: "Chat Navigation",
        description: "Preview your prompts and jump to earlier messages",
      },
    },
    shortcuts: {
      actions: {
        clearSearch: "Clear search",
      },
      sections: {
        remoteDesktop: "Remote Desktop",
      },
      help: {
        newWorkspace: "New",
        closeRemoteDesktop: "Close Remote Desktop",
        exitRemoteDesktopFullscreen: "Exit full screen",
      },
      helpNotes: {
        closeRemoteDesktop: "Disconnects the focused remote desktop session.",
        exitRemoteDesktopFullscreen: "Leaves the remote desktop session connected.",
      },
    },
    integrations: {
      beta: "Beta",
      slack: {
        description: "Read the Slack threads you link to",
      },
      teams: {
        description: "Read the Microsoft Teams threads you link to",
      },
      discord: {
        description: "Read Discord server messages and nearby discussion from a link",
        tokenLabel: "Bot token",
        tokenHint:
          "Create a Discord bot, enable Message Content intent, and install it with View Channel and Read Message History. Paste its bot token. Saving stores the token; access is checked when reading a link.",
      },
      linear: {
        description:
          "Let agents read a linked Linear issue and its comments. Separate from the Tasks connection.",
        tokenLabel: "Personal API key",
        tokenHint:
          "Create a personal API key in Linear Settings → Security & access with Read permission for the teams you need. Saving stores the key; access is checked when reading a link.",
      },
      github: {
        description: "Read GitHub issue and pull-request discussions from links you share.",
        tokenLabel: "Personal access token",
        tokenHint:
          "Use a fine-grained token for the repositories you need, with Issues and Pull requests set to read-only. To let Bots open issues and comment after you approve each one, set Issues to read and write. Organization approval may be required. This connection is separate from GitHub CLI sign-in.",
      },
      notion: {
        description: "Read Notion project briefs and reference pages from links you share.",
        tokenLabel: "Internal connection token",
        tokenHint:
          "Create an internal Notion connection with Read content enabled, then add it to each page through the page’s Connections menu. Paste its token here; only shared pages are readable.",
      },
      connection: {
        setupGuide: "Setup guide",
        openSetupGuide: "Open {{provider}} setup guide",
        tokenLabel: "Access token",
        tokenPlaceholder: "Paste your access token",
        showToken: "Show token",
        hideToken: "Hide token",
        tokenHint: "Paste a token the host can use to read messages.",
        save: "Save",
        saving: "Saving...",
        saveFailed: "Couldn't save the token.",
        updateHost: "Update the host to manage integrations.",
      },
    },
    host: {
      pairDevices: {
        title: "Pair devices",
        rowHint: "Scan a QR code or copy a link to connect your phone to this host",
      },
      skills: {
        uninstallMessage:
          "Removes all Amble orchestration skills from ~/.agents, ~/.claude, ~/.codex on this host.",
        library: {
          title: "Optional skills",
          intro: "Ready-made skills for your agents. None is on until you add it.",
          builtIn: "Built-in",
          optional: "Optional",
          add: "Add",
          view: "View",
          hide: "Hide",
          confirmTitle: "Add {{name}}?",
          confirmMessage:
            "Your agents on {{computer}} will be able to use this skill. Only its name and description are loaded until it is used.",
          confirmScripts: "It includes scripts your agents can run.",
          conflict: "You already have a skill called {{name}}. Nothing was changed.",
          addedToast: "{{name}} added. Start a new chat and type /{{name}}.",
          addFailed: "Could not add {{name}}.",
          removeMessage: "Your agents will stop seeing this skill. Files you edited are kept.",
          removeFailed: "Could not remove {{name}}.",
          loadFailed: "Could not load the skill library.",
        },
        catalog: {
          title: "Skills",
          scope:
            "Installed and bundled skills on {{computer}}. Project skill folders are outside this computer-wide view.",
          scopeProjects:
            "Skills on {{computer}} and in its registered projects. Project skills apply to agents working in that project.",
          projectLabel: "Project: {{project}}",
          computerLabel: "Computer: {{computer}}",
          unsupported: "Update this computer to browse and edit skills.",
          offline: "Connect to this computer to view its skills.",
          offlineDraft:
            "This computer is offline. Your unsaved skill draft will return when it reconnects.",
          ownerOnly: "Only people with Full Access can browse its host-wide skills.",
          search: "Search skills",
          refresh: "Refresh",
          clearSearch: "Clear skill search",
          allProviders: "All agents",
          providerFilter: "Filter skills by agent: {{provider}}",
          resultCount: "{{shown}} of {{total}} skills",
          resetFilters: "Clear filters",
          noResults: "No skills match these filters.",
          loading: "Loading skills…",
          loadFailed: "Could not load skills from this computer.",
          missing: "This skill is no longer available on this computer. Refresh the list.",
          empty: "No matching skills on this computer.",
          choose: "Choose a skill to read its instructions.",
          bundled: "Amble bundled",
          userOwned: "User owned",
          projectOwned: "Project owned",
          installed: "Installed",
          available: "Available",
          detailMeta: "{{source}} · {{providers}}",
          instructions: "Skill instructions",
          files: "Related files: {{files}}",
          none: "None",
          readOnlyAccess: "Your connection can read skills but cannot change them.",
          managedHint:
            "Bundled instructions are managed by Amble. Remove this skill from agents or edit your own skill copy.",
          edit: "Edit instructions",
          reload: "Reload latest",
          unsavedDraft: "Save or cancel your draft before choosing another skill.",
          saveFailed: "Could not save skill instructions. Your draft is still here.",
          conflict:
            "This skill changed on the computer. Your draft is still here; Reload latest discards it and opens the current version.",
          removeConflict: "This skill changed on the computer. Refresh it before removing it.",
          removeTitle: "Remove {{name}}?",
          removeManagedEffect:
            "Remove {{name}} from Amble-managed agent skill folders on {{computer}}. The bundled catalog copy remains. The host will confirm every folder it would delete.",
          removeUserEffect:
            "Remove {{name}}'s SKILL.md on {{computer}}. Its companion files remain in the skill folder.",
          removeProjectEffect:
            "Remove {{name}}'s SKILL.md from project {{project}} on {{computer}}. Its companion files remain in the skill folder.",
          removeFailed: "Could not remove the skill. Refresh and try again.",
        },
      },
      daemon: {
        repair: {
          title: "Repair",
          hint: "Amble keeps retrying on its own. Repair checks now: it re-checks this computer's saved addresses and, for account-paired computers, refreshes how to reach it.",
          action: "Repair",
          repairing: "Repairing...",
          retryIn: "Retry in {{seconds}}s",
          connected: "Connected through {{route}}.",
          connectedLatency: "Connected through {{route}} ({{latency}}).",
          unknownRoute: "the saved address",
          passwordRequired: "This computer needs a password to connect.",
          incorrectPassword: "The saved password was not accepted.",
          stillOffline: "Still offline. Check that the computer is on and Amble is running.",
          error: "Repair failed: {{message}}",
        },
      },
      peerConsent: {
        sectionTitle: "Peer coordination",
        sectionHint:
          "Off by default. Connected computers can coordinate agents with this host. Potentially dangerous: their agents can act here unsupervised, so only connect computers you control.",
        enableTitle: "Allow peer coordination",
        enableHint: "Other computers can coordinate with this host after you accept them",
        devicesTitle: "Devices",
        devicesEmpty: "No other computers are connected to this app yet.",
        statusConnected: "Connected",
        statusPending: "Waiting for your acceptance",
        connect: "Connect",
        accept: "Accept",
        decline: "Decline",
        remove: "Disconnect",
        warning:
          "Potentially dangerous: connected computers let each other's agents interact unsupervised. Both computers must accept the connection.",
        requestToastTitle: "{{host}} wants to connect",
        acceptedTitle: "Connection accepted",
        acceptedBody: "Accept the request on {{host}} to finish connecting.",
        removedTitle: "Connection removed",
        declined: "Connection request declined.",
        acceptFailed:
          "The request is no longer available. Ask the other computer to connect again.",
        connectFailed: "Could not reach {{host}}. It must be online to accept the request.",
        saveFailed: "Unable to update peer coordination settings.",
        auditTitle: "Peer activity",
        auditRefresh: "Refresh",
        auditEmpty: "No peer activity yet.",
        offline: "This computer is offline.",
        failed: "The host rejected the request.",
      },
      modelOrchestration: {
        crossHost: {
          statusOnline: "Connected",
          statusOffline: "Offline",
        },
      },
      remoteDesktop: {
        apps: {
          browseTitle: "Browse apps",
          browseSearch: "Search apps...",
          browseLoading: "Looking for apps on this host...",
          browseEmpty: "No installed apps were found on this host.",
          browseNoMatches: "No apps match your search.",
          browseUnsupported: "App browsing is not available on this host.",
          browseError: "Couldn't list apps on this host.",
          browseRetry: "Retry",
        },
        liveStatus: {
          checking: "Checking screen availability…",
          connect: "Connect to check screen sharing",
          failed: "Screen check failed",
          busy: "Screen in use",
          ready: "Screen sharing ready",
          permission: "Screen permission needed",
          disconnected: "Screen sharing disconnected",
          noScreens: "No screen available",
          unsupported: "Screen sharing unsupported",
          denied: "Desktop access denied",
          unavailable: "Screen unavailable",
        },
      },
      cliAgents: {
        title: "Project CLIs",
        intro:
          "Save a CLI by name and command, find tools on this computer, or link work in a project. Arguments and advanced options are available in Terminal profiles.",
        configuredTools: "Saved CLIs",
        searchTools: "Search project CLIs",
        noToolMatches: "No saved CLIs match this search.",
        noConfiguredTools: "Add a CLI by name and command, or find one on this computer.",
        addProjectCli: "Add CLI",
        toolName: "Name",
        commandPrefix: "Command prefix or executable path",
        nameRequired: "Enter a name for this CLI (up to 80 characters).",
        commandRequired:
          "Enter one command, such as codex, or an absolute executable path. Add arguments in Terminal profiles.",
        saveFailed: "This CLI could not be saved. Your entries are kept; try again.",
        saving: "Saving…",
        saveCli: "Save CLI",
        findTools: "Find CLIs",
        finding: "Finding…",
        foundTools: "Found on this computer · not added",
        findScope:
          "Checks common CLI commands and your saved profiles. Found means the executable exists; sign-in and readiness are not checked.",
        findCommand: "Find another command or executable path",
        checkCommand: "Find command",
        addFound: "Add",
        addNamedCli: "Add {{name}}",
        noneFound: "No additional CLIs found. You can look up another command or add one manually.",
        findFailed: "CLI lookup failed. Choose Find CLIs to try again, or add a CLI manually.",
        findPartial: "Some commands could not be checked.",
        findUnsupported:
          "Update Amble on this computer to find CLIs. You can still add a command manually.",
        lastConnected: "Last connected {{time}}",
        otherConnections: "Other CLI connections",
        otherConnectionsHint:
          "Open Amble terminals and previously supported AI sessions remain available here.",
        allProfiles: "All terminal profiles",
        browseTools: "Project CLIs",
        offline: "This computer is offline.",
        unsupported: "This computer does not support CLI work connections yet.",
        ownerOnly: "Only people with Full Access can connect CLI work.",
        connectExisting: "Connect existing agent",
        attachTerminal: "Attach open terminal",
        refresh: "Refresh",
        workspace: "Choose project and workspace for this action",
        noWorkspace: "Create a workspace before connecting an agent.",
        scope: "Only agents in {{project}} / {{workspace}} can read this summary.",
        detected: "Detected provider sessions",
        discoveryHint:
          "Claude, Codex, OpenCode and Pi sessions appear when their providers expose local session metadata. A detected session is not proof that its CLI is running.",
        noneDetected: "No unconnected sessions were detected in this workspace.",
        openTerminals: "Open workspace terminals",
        terminalHint:
          "Choose a terminal already open in this workspace. Amble shares your summary; it does not read terminal output or take control.",
        noOpenTerminals: "No unconnected terminals are open in this workspace.",
        discoveryPartial:
          "Some providers could not be searched. Refresh after checking their local installation.",
        profile: "Terminal profile",
        profileHint:
          "The selected saved profile launches in this workspace. Its sign-in, options and permissions remain with the tool; a terminal process does not prove that work succeeded.",
        noProfile: "No terminal profile is configured.",
        setupProvider: "Install or sign in to this provider",
        installRequiredLocal:
          "This CLI is missing on the selected computer. Finish Amble setup, then choose Start again.",
        installRequiredRemote:
          "This CLI is missing on the selected computer. Update Amble there to enable managed setup, then choose Start again.",
        toolMissing:
          "This tool is missing on the selected computer. Check its saved terminal profile and installation, then choose Start again.",
        summary: "Work summary shared with this workspace",
        summaryInputLabel: "Work summary",
        summaryPlaceholder: "What is this tool working on?",
        submitConnect: "Connect and share work",
        submitAttach: "Attach and share work",
        submitStart: "Start and share work",
        connected: "Connected work",
        noneConnected: "No CLI work is connected to this computer.",
        offlineUnavailable: "Connected work is unavailable while this computer is offline.",
        offlineKnown: "Computer offline. Showing last known work; status may have changed.",
        offlineStatus: "Host offline · last known status",
        terminalOpen: "Terminal open; task outcome unknown",
        terminalExited: "Terminal exited; task outcome unknown",
        terminalMissing: "Terminal unavailable; task outcome unknown",
        recent: "Recently active",
        stale: "Stale",
        providerUnavailable: "Provider unavailable",
        sessionMissing: "Session missing",
        openTerminal: "Open terminal",
        disconnect: "Disconnect",
        disconnectTitle: "Disconnect CLI work?",
        disconnectEffect:
          "Remove “{{task}}” from shared work context? This does not stop or control the {{provider}} session or terminal.",
        discoveryFailed: "CLI session discovery failed. Refresh to try again.",
        listFailed: "Connected CLI work could not be loaded.",
        refreshFailed: "CLI work could not be refreshed.",
        connectFailed: "CLI agent connection failed.",
        connectSessionMissing:
          "This session is no longer in the selected workspace. Refresh the list.",
        terminalMissingError:
          "This terminal is no longer open in the selected workspace. Refresh the list.",
        connectAlreadyConnected: "This session is already connected. Refresh the list.",
        connectAlreadyManaged:
          "This session is already an Amble agent and does not need a separate connection.",
        connectWorkspaceUnavailable:
          "The selected workspace is unavailable. Choose an active workspace.",
        launchSummaryRequired: "Add a work summary before starting the agent.",
        launchProfileMissing:
          "This terminal profile is no longer available. Choose another profile.",
        launchProfileUnsupported: "Choose a named terminal profile.",
        launchUncertain:
          "Launch result is uncertain. Check connected work and the workspace terminal before trying again.",
        disconnectFailed: "CLI work could not be disconnected.",
        lookupStatus: {
          found: "Found",
          "not-found": "Not found",
          unknown: "Couldn’t check",
        },
      },
    },
    providers: {
      models: {
        discovered: "Discovered",
        hide: "Hide",
        show: "Show",
        hideAccessibility: "Hide {{name}} from the model picker",
        showAccessibility: "Show {{name}} in the model picker",
      },
    },
    project: {
      scripts: {
        serviceHint: "Amble supervises the process and assigns an available port",
      },
    },
    aiAgents: {
      choosePage: "Choose page: {{page}}",
      subtitle: "Connect a model account. Choose the agent that works on your project.",
      tabs: {
        connections: "Connections",
        agentSoftware: "Providers",
        routing: "Routing",
        usage: "Usage",
      },
    },
    containers: {
      refresh: "Refresh",
      temporaryBadge: "Temporary",
      actions: "Actions for {{name}}",
      tabs: {
        running: "Containers",
        temporary: "Temporary",
        runningInfo:
          "Every container the runtime reports on this computer. Newer hosts also include stopped containers and lifecycle controls.",
        temporaryInfo:
          "Disposable containers Amble created on this computer. They stop and are removed automatically.",
      },
      runtime: {
        available: "{{runtime}} available",
        checking: "Checking…",
        unavailable: "No container runtime",
        unavailableMessage: "Docker or Podman is missing or stopped on this computer.",
        code: "Code: {{code}}",
        checkAgain: "Check again",
        setupDocker: "Set up Docker",
      },
      search: {
        placeholder: "Find a container…",
        clear: "Clear search",
        empty: "No containers match this search.",
      },
      state: {
        running: "Running",
      },
      health: {
        healthy: "Healthy",
        unhealthy: "Unhealthy",
        starting: "Health check starting",
      },
      details: {
        toggle: "Show details for {{name}}",
        id: "Container ID",
        image: "Image",
        command: "Command",
        size: "Size",
        cpu: "CPU",
        memory: "Memory",
        created: "Created",
        expires: "Expires",
        ports: "Ports",
        status: "Status",
      },
      remaining: {
        expiresIn: "Expires in {{duration}}",
        expired: "Expired",
      },
      remove: {
        menu: "Remove container…",
        confirmTitle: "Remove container?",
        confirmMessage: "This stops and removes {{name}} from this computer.",
        action: "Remove",
      },
      tools: {
        title: "{{name}} tools",
        logs: "Logs",
        inspect: "Inspect",
        exec: "Run command",
        files: "Browse files",
        refresh: "Refresh",
        run: "Run",
        list: "List",
        read: "Read file",
        command: "Command",
        commandPlaceholder: "Enter a shell command",
        path: "Container path",
        loading: "Loading…",
        empty: "No output.",
        error: "The container tool failed. Check the container state and try again.",
        truncated: "Output was shortened to keep this view responsive.",
      },
      manage: {
        start: "Start",
        stop: "Stop",
        restart: "Restart",
        pause: "Pause",
        unpause: "Resume",
        error: "Couldn't change the container. Check its current state and try again.",
      },
      running: {
        empty: "No running containers.",
        loading: "Loading running containers…",
        offline: "Connect to this computer to see its running containers.",
        errorLoad: "Couldn't read the container list from this computer. Try again.",
        errorDenied: "This device isn't allowed to view containers on this computer.",
        errorUnavailable: "Docker or Podman isn't installed or reachable on this computer.",
      },
      temporary: {
        empty: "No temporary containers.",
        offline: "Connect to this computer to manage temporary containers.",
        errorLoad: "Couldn't load temporary containers. Reconnect to this computer and try again.",
        errorCreate: "Couldn't create the container. Check the image and the computer's runtime.",
        errorRemove: "Couldn't remove the container. Try again.",
        errorUnavailable: "No container runtime is available on this computer.",
      },
      list: {
        loading: "Loading containers…",
      },
      create: {
        title: "Create temporary container",
        info: "A disposable environment for testing on this computer.",
        imageHint: "Use any Docker or Podman-compatible image.",
        action: "Create container",
        creating: "Creating…",
      },
      form: {
        image: "Image",
        imageRequired: "Enter an image name.",
        imageInvalid: "Use a valid container image reference.",
        name: "Name (optional)",
        namePlaceholder: "amble-tmp-…",
        nameInvalid: "Use letters, digits, dots, dashes, or underscores.",
        ttl: "Remove after",
        ttlHint: "The container stops and is removed by itself.",
        ttlOptions: {
          minutes15: "15 minutes",
          minutes60: "1 hour",
          minutes240: "4 hours",
          minutes1440: "24 hours",
        },
      },
    },
  },
  clientErrors: {
    sendToAgent: "Send to agent",
    sending: "Sending...",
    copyDetails: "Copy details",
    copied: "Error details copied",
    sent: "Error report sent to the agent",
    draftOpened: "Choose a model and send the error report",
    unavailable: "No developer agent is available to receive this error.",
    fallbackCopied: "Agent unavailable. Error details copied instead.",
    recovery: {
      interruptedTitle: "Connection interrupted",
      revokedTitle: "This app is no longer shared with you",
      expiredTitle: "This viewing session expired",
      accessTitle: "Access is not available",
      unsupportedTitle: "This device does not support the app",
      unavailableTitle: "The app is unavailable",
      launchFailedTitle: "The app could not start",
      unknownTitle: "The app connection failed",
      updateRequiredTitle: "Update the host and app to continue",
      interruptedBody: "Your connection was interrupted. Reconnect to continue.",
      revokedBody: "This app is no longer shared with you. Ask the app owner for a new invitation.",
      expiredBody:
        "This viewing session expired. Ask the app owner for a new invitation to continue.",
      accessBody: "Access is not available. Ask the app owner for a new invitation.",
      unsupportedBody: "Amble on this device cannot show this app. Update Amble here to continue.",
      unavailableBody: "The app is unavailable right now. Check the connection and try again.",
      launchFailedBody: "The app could not start. Check the host, then try again.",
      updateRequiredBody: "Update Amble on this device and the host, then try again.",
      unknownBody: "Something went wrong opening the app. Check the connection and try again.",
      footerTitle: "App-only access",
      footerBody: "You can only use shared apps in Amble.",
      reconnect: "Try reconnecting",
      reconnecting: "Reconnecting…",
      backToApps: "Back to your apps",
      useInvitation: "Use an invitation",
    },
  },
  phoneAudit: {
    legal: {
      amble: "Source available licence",
      licenses: "Third-party licenses",
      scope:
        "Notices for identified components. This is not a complete inventory of packaged dependencies.",
      loading: "Loading bundled notices…",
      unavailable: "LEGAL_NOTICES_UNAVAILABLE: Couldn't read bundled notices.",
      privacy: "Privacy policy",
    },
  },
  installSteps: {
    title: "Setting up {{provider}}",
    retry: "Retry installation",
    copy: "Copy details",
    copied: "Copied",
    cancel: "Cancel installation",
    keptProgress: "Finished steps are kept. Retry to continue.",
    continues: "Amble will continue setup when it finishes.",
    found: "npm {{npm}} found (Node.js {{node}}) at {{path}}. Already installed, so Amble uses it.",
    step: {
      computer: "Checking this computer",
      runtime: "Setting up Node.js and npm",
      provider: "Installing {{provider}}",
      verify: "Checking the installation",
      connect: "Connecting {{provider}} to Amble",
      signin: "Sign in to {{provider}}",
      npm: "Checking whether npm is installed",
      consent: "Your OK to install Node.js and npm",
    },
    state: {
      pending: "Waiting",
      active: "In progress",
      done: "Done",
      failed: "Failed",
      cancelled: "Cancelled",
      waiting: "Needs your OK",
      declined: "Not installed",
    },
    detail: {
      computer: "Checking whether it is already installed.",
      runtime: "Amble uses its own copy of Node.js and npm. Yours are not changed.",
      provider: "Downloading and installing it. This can take a minute.",
      verify: "Making sure it starts.",
      connect: "Adding it to Amble.",
      signin: "Next you will sign in.",
      npm: "Looking for Node.js and npm on this computer.",
      consent: "Amble is waiting for your answer below.",
    },
    npmResult: {
      missing: "Not found on this computer.",
      tooOld: "The Node.js on this computer ({{version}}) is too old.",
      unusable: "Found, but Amble could not run it.",
    },
    consent: {
      title: "Install Node.js and npm for {{provider}}?",
      missing: "Node.js and npm are not installed on this computer.",
      tooOld:
        "The Node.js on this computer ({{version}}) is older than {{minimum}}, which {{provider}} needs.",
      unusable: "Amble could not run the Node.js on this computer.",
      what: "Allow installs a private copy in Amble’s storage. Nothing else on this computer changes.",
      expires: "If you do not answer, nothing is installed and setup stops after a few minutes.",
      allow: "Allow",
      deny: "Not now",
    },
    declined: {
      title: "Nothing was installed",
      body: "You chose not to install Node.js and npm, so {{provider}} was not set up. To continue yourself, install Node.js {{minimum}} or newer, then choose Retry installation.",
      expiredBody:
        "No answer was given, so nothing was installed. Choose Retry installation to start again.",
      commands: "To install Node.js yourself, run one of these:",
      copyCommands: "Copy commands",
      linux: "On Linux, use your package manager or nodejs.org.",
    },
  },
  productHelp: {
    searchHelp: "Search Amble help",
    helpTopics: "Using Amble",
    title: "Help & support",
    faq: "Help / FAQ",
    faqHint: "Accounts, access and previews.",
    openFaq: "Open FAQ",
    closeFaq: "Close FAQ",
    accountQuestion: "Do I need an Amble account?",
    accountAnswer:
      "Work locally and connect computers without an Amble account. Set up provider sign-in or keys in AI & Agents in the computer's Settings.",
    viewerQuestion: "What can an App-only viewer do?",
    viewerAnswer:
      "Use apps shared with you. For project edits or chat, ask someone with Full Access for development access.",
    previewQuestion: "Why is preview or Share app unavailable?",
    previewAnswer:
      "Connect the computer and follow preview setup or retry guidance. For missing access, ask the app owner.",
    shareQuestion: "Does Share Amble share my project?",
    shareAnswer:
      "It shares our website. To invite someone to try your app, use Share app in the project.",
    walkthrough: "Optional walkthrough",
    walkthroughHint:
      "Choose your work style, connect a computer and set up coding agents. Close anytime.",
    walkthroughLoadFailed: "Could not load the walkthrough. Your saved connections are unchanged.",
    openGuide: "Open guide",
    offer: "Need a walkthrough?",
    rate: "Rate Amble",
    rateHint: "Opens {{store}}.",
    ratingOpened: "Requested {{store}}. Rate Amble there.",
    ratingFailed: "Could not open {{store}}. Try again when the store is available.",
    developerNoteTitle: "A note from the developer",
    developerNote:
      "Amble is built by one developer working to make website and app development a bit easier on the go. I would appreciate a rating, and comments on improvements you’d like to see.",
    sendComments: "Send comments",
    feedbackFailed: "Could not open Discord. Check your connection and try again.",
    share: "Share Amble",
    shareHint: "Share our website or copy a message and link.",
    shareLink: "Share link",
    copyLink: "Copy link",
    copySearch: "Copy Amble link",
    shareMessage: "Try Amble to work on apps with AI agents and preview them across your devices.",
    copied: "Amble message and link copied.",
    copyFailed: "Could not copy. Try again or use Share Amble.",
    sharingCancelled: "Sharing cancelled. Nothing was copied.",
    sharingUnavailable: "Sharing is unavailable here. In Share Amble, choose Copy link.",
    sharingOpened: "Share sheet opened. Amble cannot confirm delivery.",
    sharingFailed: "Could not share. Try again or choose Copy link from Share Amble.",
    overviewTitle: "How Amble works",
    overviewText: "Your computer runs the app. Connect your devices to make and try changes.",
    connectTitle: "Connect a computer",
    connectDefault:
      "In Projects, choose Connect (Add a computer). Local use does not require an Amble account.",
    selectedComputer: "Your selected computer",
    connectDeveloper: "{{computer}} is connected. Next, choose a project in Projects.",
    connectViewer: "{{computer}} is connected. Next, choose a shared app in Projects.",
    connectOffline:
      "{{computer}} is not connected. Use Connect in Projects or the computer's connection settings.",
    projectTitle: "Choose a project in Projects",
    projectDeveloper:
      "In Projects, choose your computer and open a project you have access to, or choose Add a project.",
    projectViewer:
      "Open a shared app in Projects. For edits, ask someone with Full Access for project access.",
    projectOffline:
      "Project editing is unavailable. Connect the computer, then choose a project in Projects.",
    chatTitle: "Ask for a change in chat",
    chatDeveloper:
      "Describe your change in project chat. Choose an agent and model, then send. Set up agents in the computer's Settings > AI & Agents.",
    chatViewer:
      "Chat changes are unavailable with App-only access. Ask someone with Full Access for changes or project access.",
    chatOffline: "Connect the computer before asking for a change in chat.",
    previewTitle: "Try the app in preview",
    previewDeveloper:
      "Choose App / Try this app, then Start preview if offered. Follow setup or retry guidance if needed. You can stop the app and agent separately.",
    previewViewer:
      "Open a shared app in Projects. If unavailable, ask someone with Full Access to start it or restore your access.",
    previewOffline:
      "Preview is unavailable. Connect the computer, then open the app from Projects.",
    shareAppTitle: "Share your app",
    shareAppDeveloper:
      "Choose Share app in the project, check the app and App-only access, then create an invitation. Send its link or QR code. Recipients have five minutes to redeem; access continues afterward. Remove access in sharing controls. If unavailable, check preview setup and sharing permission.",
    shareAppViewer:
      "Ask someone with Full Access for a Share app invitation. App-only access cannot create invitations.",
    shareAppOffline: "Connect the computer, then choose Share app in the project if available.",
    computerRowTitle: "Your computer hosts the app",
    computerRowDetail: "Your project files and app stay on the connected computer.",
    phoneRowTitle: "Your phone tries the result",
    phoneRowDetail: "Open and use an approved app preview.",
    aiRowTitle: "AI is your choice",
    aiRowDetail:
      "Choose your coding provider. It may receive prompts and selected project content.",
    pace: "Follow at your own pace.",
    back: "Back",
    closeGuide: "Close guide",
    guideSuffix: "Walkthrough",
    progress: "Step {{step}} of {{total}}",
    progressAccessibility: "Step {{step}} of {{total}}: {{label}}",
    finish: "Finish walkthrough",
    next: "Next step",
    exitTitle: "Exit Amble?",
    exitMessage: "You can return to your work when you reopen Amble.",
    exit: "Exit",
  },
  workspaceNotifications: {
    title: "Notifications",
    muted: "Muted",
    loading: "Loading notification preferences...",
    scope: "This workspace on this device. Activity stays visible in Amble.",
    off: "Notifications are off.",
    until: "Muted until {{time}}",
    offline:
      "Reconnect this computer to apply push notification changes. Your saved choice already applies to local alerts.",
    olderHost:
      "Update Amble on this computer to mute push notifications by workspace. Your saved choice applies to local alerts only.",
    globalOff:
      "All activity alerts are off in Settings. Resuming this workspace keeps that setting.",
    resume: "Resume notifications",
    turnOff: "Turn off notifications",
  },
  projectContext: {
    compatibility: {
      title: "Project compatibility",
      scope: "Checks {{project}} in this workspace.",
      explanation:
        "See existing instructions, rules, skills and configuration before continuing with another agent.",
      scan: "Check project compatibility",
      scanning: "Checking project files…",
      refresh: "Check again",
      unavailable: "Connect to this computer to check project files.",
      missingWorkspace: "Choose a workspace to check its project files.",
      selectedProvider: "Selected agent software",
      providerUnknown: "Provider not reported",
      providerReady: "Ready for new sessions",
      providerNotInstalled: "Not installed on this computer",
      providerDisabled: "Disabled on this computer",
      providerUnavailable: "Currently unavailable",
      providerUnreported: "Readiness not reported",
      toolsSupported: "External tools supported; connection and loading are not reported here.",
      toolsUnsupported: "This provider reports no external MCP tool support.",
      toolsUnknown: "External tool support not reported.",
      model: "Session model: {{model}}",
      mode: "Session mode: {{mode}}",
      version: "Installed version not reported.",
      filesTitle: "Found in this workspace",
      found: "Found · Workspace scope",
      instructions: "Instructions",
      rules: "Rules",
      skills: "Skill",
      commands: "Command",
      agents: "Agent definition",
      configuration: "Configuration",
      shared: "Shared agent files",
      claude: "Claude files",
      codex: "Codex files",
      opencode: "OpenCode files",
      rowDetail: "{{kind}} · {{origin}} · {{scope}}",
      workspace: "Workspace",
      open: "Open file",
      openNamed: "Open {{path}}",
      empty: "No supported configuration files found in the checked locations.",
      notChecked:
        "Not checked: {{path}}. Access was denied or the directory was unavailable. (COMPATIBILITY_DIRECTORY_UNAVAILABLE)",
      incomplete: "This check reached its limit. Other files may exist; use Files to inspect more.",
      stale: "Previous check. Check again after reconnecting or returning to this workspace.",
      loaded: "Runtime loading not reported",
      loadedHint:
        "Finding a file does not confirm that this session loaded it. Provider versions, instruction imports, exclusions and account settings can change what is used.",
      boundary:
        "Checks filenames only in this workspace and known agent folders. User, computer and parent-folder settings are not inspected. Nothing is copied, enabled or run.",
      tools: "Manage tools",
      software: "Agent software",
    },
    title: "Project context",
    references: "References",
    connections: "Connections",
    compatibilityTab: "Compatibility",
    applied: "References added to your conversation draft.",
    applyFailed: "References could not be added. Your saved references remain available.",
    close: "Close",
    tabHelp: {
      references:
        "Save design notes, links and project file references on this device, then choose what to add to a request.",
      connections:
        "Configure external tools for this computer. Manage the full list in Settings > AI & agents > Tools.",
      compatibility:
        "Check this workspace for agent instructions, rules and configuration before using another agent. Found files do not prove they were loaded.",
      memory: "Save a project brief and reviewed decisions, then choose what to add to a request.",
      knowledge: "Select project documents, search their text and add cited passages to a request.",
      semantic:
        "Search indexed project source by meaning or exact text. Local embedding setup and explicit indexing are required.",
      inspect:
        "Inspect the selected conversation's reported context and runtime details. Also available from the context meter.",
      automation:
        "Prepare editable request recipes and saved review presets. Adding one to a request does not run it.",
    },
  },
  designContext: {
    applying: "Adding references to your draft…",
    title: "Design references",
    scope: "Saved on this device for {{project}}",
    loading: "Loading references…",
    loadFailed: "Saved references could not be read. Retry without changing them.",
    saveFailed: "References could not be saved. Your edits remain here; try Save again.",
    retry: "Retry",
    emptyTitle: "No references yet",
    empty:
      "Keep approved design notes, links and project assets together. Add a reference to reuse in your requests.",
    selectionHint: "Select saved references to add them to your next request.",
    useAction: "Add to request",
    name: "Name",
    fileHint:
      "Use a project-relative path, such as design/logo.png. File availability and access are checked when your agent reads it.",
    approvalHint:
      "Review this content before saving. Saved references are added only when you choose them; they do not change agent instructions.",
    approve: "Approve this reference",
    approved: "Reference approved",
    select: "Select {{title}}",
    deselect: "Deselect {{title}}",
    selected: "Selected",
    selectAction: "Select",
    edit: "Edit",
    remove: "Remove",
    removeTitle: "Remove design reference?",
    removeBody:
      "This removes the saved reference from this device. Project files and existing conversation drafts are kept.",
    save: "Save reference",
    cancel: "Cancel",
    use_one: "Add {{count}} reference to request",
    use_other: "Add {{count}} references to request",
    add: {
      note: "Add note",
      link: "Add link",
      file: "Add project asset",
    },
    kinds: {
      note: "Design note",
      link: "Reference link",
      file: "Project file or asset",
    },
    values: {
      note: "Design notes",
      link: "HTTPS reference link",
      file: "Path within this project",
    },
    errors: {
      titleRequired: "Enter a name.",
      valueRequired: "Enter the reference content.",
      invalidLink: "Enter an HTTPS link without an embedded username or password.",
      invalidPath: "Enter a relative project path without parent-folder segments.",
      tooLong: "Shorten this reference.",
      approvalRequired: "Review and approve this reference before saving.",
      limitReached: "Keep up to 40 references per project. Edit or remove an existing one.",
    },
  },
  activity: {
    sectionNeedsInput: "Needs your input",
    clearNotifications: "Clear notifications",
    clearNotificationsFailed: "Could not clear notifications. Try again.",
    sectionReady: "Ready to review",
    title: "Activity",
    subtitle: "Across your selected computers",
    headline: {
      needs_one: "{{count}} needs you",
      needs_other: "{{count}} need you",
      clear: "Nothing needs you right now",
      review_one: "{{count}} ready to review",
      review_other: "{{count}} ready to review",
      working_one: "{{count}} working",
      working_other: "{{count}} working",
      scope: "across your selected computers",
    },
    sectionWorking: "Working",
    loading: "Checking your computers…",
    offline: "Your selected computer is offline. Showing what you last saw.",
    noHosts: "Connect a computer to see activity.",
    stale: "This computer is offline. Showing the last known activity.",
    pending_one: "{{count}} request waiting",
    pending_other: "{{count}} requests waiting",
    tasks: "{{completed}}/{{total}} tasks",
    liveWire: {
      title: "Live Wire",
      cacheNotice:
        "Current assignments and tasks, plus coordination events cached on this device. Open a conversation for its full history.",
      empty: "No coordination events or assigned tasks available in this scope.",
      open: "Open conversation: {{title}}",
      kind: {
        task: "Task",
        message: "Agent message",
        handoff: "Handoff",
        assignment: "Assignment",
      },
      status: {
        in_progress: "In progress",
        pending: "Pending",
        completed: "Completed",
        running: "Working",
        idle: "Idle",
        initializing: "Starting",
        error: "Failed",
        failed: "Failed",
        canceled: "Canceled",
        closed: "Closed",
        executing: "In progress",
      },
    },
    filter: {
      workspace: "Workspace: {{name}}",
      allWorkspaces: "All workspaces",
      selectedWorkspace: "Selected workspace",
      project: "Project",
      allComputers: "All computers",
      noMatch: "No matching activity",
      noMatchScope: "No activity on {{computer}} in {{project}}",
      showAllComputers: "Show all computers",
      noMatchBody: "Nothing here for this computer or project. Clear filters to see all activity.",
      allProjects: "All projects",
      clear: "Clear filters",
      overview: "Overview",
      needsAttention: "Needs attention",
      working: "Working",
    },
    state: {
      needsInput: "Needs your input",
      failed: "Failed",
      ready: "Ready",
      running: "Working",
    },
    action: {
      respond: "Respond",
      review: "Review",
      open: "Open",
    },
    upcoming: {
      title: "Upcoming",
      manage: "Manage schedules",
      empty: "No upcoming schedules",
    },
    empty: {
      title: "You're all caught up",
      overview: "Nothing needs attention and nothing is working. The activity list is clear.",
      needsAttention: "Nothing needs your input right now.",
      working: "No agent is working right now.",
    },
  },
  modelDiscovery: {
    title: "Find servers on this network",
    description:
      "Search this computer and its local network for model servers you already run. Nothing is saved automatically.",
    search: "Search this network",
    searchingAction: "Searching…",
    scanAgain: "Scan again",
    searching: "Searching this network...",
    searchingHint: "Looking for Ollama, LM Studio and other local model servers.",
    resultsTitle: "{{count}} servers found",
    modelCount: "{{count}} models",
    scannedHosts: "Checked {{count}} addresses",
    emptyTitle: "No model servers found",
    emptyDescription:
      "Make sure your model server is running and that this device is on the same network.",
    errorTitle: "We couldn't search this network",
    errorDescription: "Reconnect to the host and try again.",
    localScanFailed: "Local model refresh failed. Network results are still available.",
    timeoutTitle: "The search stopped early",
    timeoutDescription: "Some hosts didn't answer in time. Try again.",
    truncated: "Some results were hidden to keep the list bounded.",
    use: "Connect",
    useAccessibility: "Connect to {{address}}",
    location: {
      computer: "This computer",
      network: "On the network",
    },
    source: {
      loopback: "this computer",
      lan: "network scan",
      "local-hostname": "local name",
      mdns: "mDNS",
    },
    status: {
      reachable: "Reachable",
      "authentication-required": "Sign-in required",
      "discovery-unavailable": "No catalog",
    },
  },
  sessionLinks: {
    visibleMessages: "Selected visible messages",
    browserLink: "Browser link",
    chooseHint:
      "Preview selected visible messages before creating a browser link. Nothing is uploaded during preview.",
    accessTitle: "Link access",
    accessEffect:
      "Anyone with the link can read and copy this selected snapshot until it expires or you revoke it. It is stored with your Amble account and remains available when this computer is offline. Review other sensitive information before creating the link.",
    excluded:
      "Only the selected visible messages are shared. Tools, reasoning, files, images and computer access are excluded.",
    oneHour: "1 hour",
    oneDay: "1 day",
    sevenDays: "7 days",
    expires: "Expires {{time}}",
    open: "Open link",
    manage: "Manage your links",
    refresh: "Refresh links",
    notLoaded: "Links have not been loaded.",
    empty: "No active links.",
    revoke: "Revoke link",
    viewerTitle: "Shared conversation",
    viewerScope: "Read-only selected snapshot. No computer or project access is granted.",
    loading: "Loading conversation…",
    unavailable:
      "This link is invalid, expired, revoked or unavailable. Ask the sender for a new link, or refresh to check the connection.",
    refreshViewer: "Refresh conversation",
    partial:
      "This is a partial conversation. Only the messages selected by the sender are included.",
    user: "User",
    assistant: "Assistant",
    copy: "Copy link",
    create: "Create link",
    copied: "Link copied.",
    selectedPreview: "Selected snapshot",
  },
  taskConnections: {
    title: "Connect your work",
    scope: "Tools for new agents on {{computer}}. Running agents keep their current tools.",
    allTools: "All tools",
    configured:
      "Configured on this computer. Authentication and availability are checked when an agent connects.",
    review: "Review setup",
    setUp: "Set up read-only",
    useConnections: "Use Connections",
    eligibility: "Check eligibility",
    guide: "Setup guide",
    states: {
      loading: "Loading this computer’s tools…",
      offline: "Connect this computer to see its saved tools.",
      olderHost: "Update this computer to manage tools.",
      denied: "Managing tools requires computer settings access.",
      error: "Tools could not be loaded. Open All tools to retry.",
    },
    descriptions: {
      github: "Repositories, issues, pull requests and checks.",
      linear: "Issue and project context.",
      figma: "Design context from approved Figma files.",
    },
    requirements: {
      github: "Requires a GitHub token or a provider-supported OAuth flow.",
      linear: "Requires a Linear API key or a provider-supported OAuth flow.",
      figma:
        "Figma requires a catalog-approved MCP client, eligible account access and authentication. Amble client eligibility is unverified.",
    },
  },
};

// Widened so a base literal never intersects a differing ported literal into `never`.
const enBase = mergeResources(ambleEn as Widen<typeof ambleEn>, enDelta);

export const en = brandResources(
  mergeResources(
    mergeResources(
      mergeResources(
        mergeResources(
          mergeResources(mergeResources(enBase, enPorted), enNavPorted),
          terminalAppearanceResources,
        ),
        mergeResources(
          enWiringPorted,
          mergeResources(
            mergeResources(enRestored, {
              settings: { host: { orchestration: enOrchestrationPorted } },
            }),
            enRepositoryPorted,
          ),
        ),
      ),
      archivedViewResources.en,
    ),
    ambleToolsResources["en"],
  ),
);

export const enLocalized = localizeResources(en, "en");

/** The full Amble catalog shape: the base resources plus every Amble key. */
export type AmbleResources = Widen<typeof en> & PaseoResources;
export type AmbleOverride = DeepPartial<AmbleResources>;
// Objects first: a few ported keys are typed `string & {...}`, which must still accept an object.
type DeepPartial<T> = T extends object
  ? { [K in keyof T]?: DeepPartial<T[K]> }
  : T extends string
    ? string
    : T;
