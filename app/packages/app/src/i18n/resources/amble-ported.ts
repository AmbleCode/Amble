import { computerUseBotsResources } from "./computer-use-bots";
import { talkControlResources } from "./talk-control";
import { agentRemoteDesktopSettingResources } from "./agent-remote-desktop-setting";
import { desktopClipboardSyncResources } from "./desktop-clipboard-sync";
import { remoteDesktopAgentVoiceResources } from "./remote-desktop-agent-voice";
import { remoteDesktopPointerModesResources } from "./remote-desktop-pointer-modes";
import { chatHistoryResources } from "./chat-history";
import { attachmentReaderResources } from "./attachment-reader";
import { botsComputerPaneResources } from "./bots-computer-pane";
import { botsApprovalCardResources } from "./bots-approval-card";
import { botsHandoffCardResources } from "./bots-handoff-card";
import { botsHandoffRulesResources } from "./bots-handoff-rules";
import { botsPetsResources } from "./bots-pets";
import { deviceAccessResources } from "./device-access";
import { elevatedInputResources } from "./elevated-input";
import { gamepadInputResources } from "./gamepad-input";
import { botsPersonMemoryResources } from "./bots-person-memory";
import { botsCheckInsResources } from "./bots-check-ins";
import { botsProactivityResources } from "./bots-proactivity";
import { botsMorningBriefResources } from "./bots-morning-brief";
import { botsReviewDelegateResources } from "./bots-review-delegate";
import { activityAnswerResources } from "./activity-answer";
import { chatExportResources } from "./chat-export";
import { quotesResources } from "./quotes";
import { promptSuggestionsResources } from "./prompt-suggestions";
import { restartRecoveryResources } from "./restart-recovery";
import { turnWorkLogResources } from "./turn-work-log";
import { promptCacheResources } from "./prompt-cache";
import { draftGuessesResources } from "./draft-guesses";
import { botsAppMemoryResources } from "./bots-app-memory";
import { botsAskLogResources } from "./bots-ask-log";
import { botsGenerativeResources } from "./bots-generative";
import { workOnThisComputerResources } from "./work-on-this-computer";
import { botsLiveVoiceResources } from "./bots-live-voice";
import { botsRoomTranscriptResources } from "./bots-room-transcript";
import { botsHandoffRecoveryResources } from "./bots-handoff-recovery";
import { botsMoveDataResources } from "./bots-move-data";
import { botsTrackingResources } from "./bots-tracking";
import { botsHermesResources } from "./bots-hermes";
import { agUiSettingsResources } from "./ag-ui-settings";
import { eventTriggersResources } from "./event-triggers";
import { botsPresetsResources } from "./bots-presets";
import { connectionCheckResources } from "./connection-check";
import { connectorsResources } from "./connectors";
import { botsLearningResources } from "./bots-learning";
import { botsTeachResources } from "./bots-teach";
import { agentBrowserPreviewResources } from "./agent-browser-preview";
import { agentDesktopPreviewResources } from "./agent-desktop-preview";
import { browserAgentAccessResources } from "./browser-agent-access";
import { browserPressGuardResources } from "./browser-press-guard";
import { browserPageResources } from "./browser-page";
import { botsKnowledgeResources } from "./bots-knowledge";
import { botsSettingsResources } from "./bots-settings";
import { botsStandingResources } from "./bots-standing";
import { workspaceCleanupResources } from "./workspace-cleanup";
// Ported from earlier Amble resources: only keys that the current source reads.
// Added in addition to the core resources; merged by mergeResources.
export const enPorted = {
  botsComputerPane: botsComputerPaneResources["en"],
  computerUseBots: computerUseBotsResources["en"],
  talkControl: talkControlResources["en"],
  agentRemoteDesktopSetting: agentRemoteDesktopSettingResources["en"],
  desktopClipboardSync: desktopClipboardSyncResources["en"],
  remoteDesktopAgentVoice: remoteDesktopAgentVoiceResources["en"],
  remoteDesktopPointerModes: remoteDesktopPointerModesResources["en"],
  botsApprovalCard: botsApprovalCardResources["en"],
  botsHandoffCard: botsHandoffCardResources["en"],
  botsHandoffRules: botsHandoffRulesResources["en"],
  botsStanding: botsStandingResources["en"],
  workspaceCleanup: workspaceCleanupResources["en"],
  botsPets: botsPetsResources["en"],
  deviceAccess: deviceAccessResources["en"],
  elevatedInput: elevatedInputResources["en"],
  gamepad: gamepadInputResources["en"],
  chatHistory: chatHistoryResources["en"],
  attachmentReader: attachmentReaderResources["en"],
  botsPersonMemory: botsPersonMemoryResources["en"],
  botsCheckIns: botsCheckInsResources["en"],
  botsProactivity: botsProactivityResources["en"],
  botsMorningBrief: botsMorningBriefResources["en"],
  botsReviewDelegate: botsReviewDelegateResources["en"],
  chatExport: chatExportResources["en"],
  quotes: quotesResources["en"],
  promptSuggestions: promptSuggestionsResources["en"],
  restartRecovery: restartRecoveryResources["en"],
  turnWorkLog: turnWorkLogResources["en"],
  promptCache: promptCacheResources["en"],
  draftGuesses: draftGuessesResources["en"],
  activityAnswer: activityAnswerResources["en"],
  botsAppMemory: botsAppMemoryResources["en"],
  botsAskLog: botsAskLogResources["en"],
  botsGenerative: botsGenerativeResources["en"],
  workOnThisComputer: workOnThisComputerResources["en"],
  botsRoomTranscript: botsRoomTranscriptResources["en"],
  botsHandoffRecovery: botsHandoffRecoveryResources["en"],
  botsMoveData: botsMoveDataResources["en"],
  botsLiveVoice: botsLiveVoiceResources["en"],
  botsTracking: botsTrackingResources["en"],
  botCheckpoints: botsHermesResources["en"].checkpoints,
  botCurator: botsHermesResources["en"].curator,
  botImport: botsHermesResources["en"].import,
  agUiSettings: agUiSettingsResources["en"],
  eventTriggers: eventTriggersResources["en"],
  botsPresets: botsPresetsResources["en"],
  connectionCheck: connectionCheckResources["en"],
  connectors: connectorsResources["en"],
  botsLearning: botsLearningResources["en"],
  botsTeach: botsTeachResources["en"],
  agentBrowserPreview: agentBrowserPreviewResources["en"],
  agentDesktopPreview: agentDesktopPreviewResources["en"],
  browserAgentAccess: browserAgentAccessResources["en"],
  browserPressGuard: browserPressGuardResources["en"],
  browserPage: browserPageResources["en"],
  botsKnowledge: botsKnowledgeResources["en"],
  botsSettings: botsSettingsResources["en"],
  idleChatUnload: {
    title: "Unload idle chats",
    hint: "Free memory on this computer by closing idle chats' agent software. Saved chats resume on your next message.",
    off: "Off",
    minutes: "{{count}} min",
    unloaded: "Chat unloaded from memory.",
    retained: "Not unloaded. The chat is busy, waiting for input or has work in progress.",
    failed: "Could not unload this chat. Try again.",
  },
  scheduleForm: {
    makeChanges: "Change the task or cadence to save this schedule.",
    chooseHost: "Choose a computer to create this schedule.",
    chooseProject: "Choose a project to create this schedule.",
    chooseAgent: "Choose an agent to create this schedule.",
    describeTask: "Describe the task to schedule.",
    chooseWorkspace: "Choose an available workspace.",
    chooseModel: "Choose an available model.",
    checkCadence: "Check the schedule cadence.",
    availability: "Your computer must be available when the task runs.",
  },
  "Add a task": "Add a task",
  "Needs attention": "Needs attention",
  Completed: "Completed",
  "Remove bot from project": "Remove bot from project",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed: "The saved app was removed. Refresh the app list to update this view.",
      forgetAction: "Forget app on this device",
      forgetTitle: "Forget {{appName}} on this device?",
      forgetMessage:
        "Remove this saved app from this device. Host access, other apps and computer pairings stay unchanged. You can add it again with an invitation.",
      forgetConfirm: "Forget app",
      cancel: "Cancel",
      forgetDenied: "This saved app cannot be forgotten here. Refresh the app list and try again.",
      forgetUnavailable: "Update Amble to forget this saved app on this device.",
      forgetStorageFailed: "The saved app could not be removed. Unlock this device and try again.",
      forgetFailed: "The saved app could not be removed. Refresh the app list and try again.",
    },
  },
  workspaceNotifications: {
    duration15: "Mute for 15 minutes",
    duration60: "Mute for 1 hour",
    duration120: "Mute for 2 hours",
    duration480: "Mute for 8 hours",
    duration1440: "Mute for 1 day",
  },
  orchestrate: {
    title: "Orchestrate",
    renderError:
      "Orchestrate could not open. Close this dialog and try again. Your chat is still available.",
    cancel: "Cancel",
    saveAsDefault: "Save as default",
    modeHeading: "How should this run?",
    changeMode: "Change",
    taskLabel: "Task",
    attachmentsTravel_one: "This chat's {{count}} attachment travels with the run.",
    attachmentsTravel_other: "This chat's {{count}} attachments travel with the run.",
    attachmentsStayInChat_one:
      "This mode uses the task text. This chat's {{count}} attachment stays in the chat.",
    attachmentsStayInChat_other:
      "This mode uses the task text. This chat's {{count}} attachments stay in the chat.",
    attachmentsUnsupported_one:
      "This mode cannot carry this chat's {{count}} attachment. Remove it, or use On this computer.",
    attachmentsUnsupported_other:
      "This mode cannot carry this chat's {{count}} attachments. Remove them, or use On this computer.",
    section: {
      whereItRuns: "Where it runs",
      models: "Models",
    },
    mode: {
      local: {
        title: "On this computer",
        description: "This chat's agent starts helpers here.",
        unavailableNoChat: "Open a chat to start helpers from it.",
      },
      crossHost: {
        title: "Across computers",
        description: "One computer plans; others do parts.",
        unavailableNoComputer: "Pair another computer to use this.",
      },
      remoteAgent: {
        title: "Remote agent here",
        description: "A model on another computer works on this project.",
      },
    },
    task: {
      local: "What should this chat's agent work on with helpers?",
      crossHost: "What should the coordinator split between computers?",
      remoteAgent: "What should the remote model work on in this project?",
    },
    local: {
      mainAgentLabel: "Main agent",
      mainAgentHint: "Your current chat plans the work and starts helpers.",
      noModel: "The model this chat is using.",
      noChatAgent: "Open a chat to start helpers from it.",
      taskRequired: "Describe the task first.",
      agentBusy: "This agent is busy. Wait for the turn to finish, or stop it.",
      nativeCommandHelpers:
        "Native commands use saved helper models. Restore those models, save this choice as the default, or describe a task instead.",
      helperModelsHint: "Helpers start on this computer with these models.",
      noHelperModels:
        "No helper models saved. The main agent will choose helpers from its own provider.",
      noProviders: "No provider on this computer is ready yet.",
      removeHelper: "Remove helper model {{model}}",
      startHelpers: "Start helpers",
    },
  },
  remoteAgent: {
    modelFromLabel: "Model from",
    modelFromHint: "The model runs on the other computer; its file tools run here.",
    chooseComputer: "Choose a computer",
    chooseModelHint: "Choose a model",
    noOtherComputer: "No other computer is connected to this one.",
    noUsableComputer: "Turn on model sharing on another computer to use its models.",
    noProject: "Open a project on this computer first.",
    selectionLimit: "This computer already has the maximum of 32 remote models.",
    selectionSaveFailed: "That model could not be saved on this computer.",
    savingSelection: "Saving the model on this computer…",
    capabilityNote:
      "Can read, edit and create files in this project. Terminal commands aren't available to remote models yet.",
    start: "Start remote agent",
    state: {
      ready: "Sharing models",
      loading: "Checking its models…",
      offline: "Offline · reconnect this computer to use its models",
      unsupported: "Needs an update to share models",
      denied: "Model sharing is turned off on that computer",
      noRunnableModel: "No model on it can start an agent here yet.",
    },
    stateSuffix: {
      ready: "Sharing models",
      loading: "Checking…",
      offline: "Offline",
      unsupported: "Update needed",
      denied: "Sharing off",
    },
    blocked: {
      hostUnsupported: "Update this computer to run a model from another one.",
      hostDisconnected: "Connect to this computer to start a remote agent.",
      noComputer: "Pair another computer to use a model that runs there.",
      noSharing: "Turn on model sharing on the other computer.",
      noTask: "Describe the task first.",
      chooseComputer: "Choose the computer that provides the model.",
      chooseModel: "Choose a model from that computer.",
      modelNotSaved: "Saving that model on this computer. Try again in a moment.",
    },
  },
  message: {
    video: {
      play: "Play",
      pause: "Pause",
      mute: "Mute",
      unmute: "Unmute",
      volume: "Volume",
    },
  },
  workspace: {
    browser: {
      controls: {
        visualControls: "Visual controls",
        visualControlsSurface: "Browser preview",
        visualControlsCopied: "Visual change set copied",
        visualControlsElementUnavailable:
          "Live preview can't reach the selected element here; the change set stays export-only.",
      },
    },
    header: {
      actions: {
        publish: "Publish",
      },
    },
  },
  localApps: {
    open: "Open app",
    start: "Start app",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Open in Studio",
    unavailableProject: "This project is not available on this computer right now.",
    empty: "This project has no app to preview yet.",
    setUp: "Set up start commands",
    nativeNote:
      "Desktop apps open in their own windows. Amble cannot bring an already running one to the front.",
    showDesktop: "Show desktop and saved apps",
    backToApps: "Back to Remote Desktop",
    status: {
      unavailable: "Unavailable",
      stopped: "Stopped",
      running: "Running in its own window",
      ready: "Ready",
      checking: "Checking readiness",
      notReady: "Running, not ready",
      private: "Opens a private view",
    },
    chooseHost: {
      message: "Choose a computer to view.",
      action: "Choose a computer",
    },
  },
  sidebar: {
    tooltips: {
      search: "Find projects, chats, settings and commands.",
      library: "Browse projects and return to your work.",
      activity: "See work that needs your input or is ready to review.",
      artifacts: "Browse saved files and other artifacts from your chats.",
      "shared-apps": "Open apps shared with this device.",
      history: "Find and reopen previous chats.",
      schedules: "Schedule tasks and manage recurring work.",
      "new-workspace": "Start a chat, app preview or terminal in a workspace.",
      dots: "Bots: Amble's always-on agents. Give a task to an agent and it splits up the work and handles it automatically in the background.",
      customize: "Manage skills, plugins, integrations and extensions.",
      sidebarLayout: "Choose which sidebar items appear and their order.",
      settings: "Manage preferences, accounts and connected computers.",
      usage: "Check account allowances and provider usage.",
      help: "Find help, keyboard shortcuts and troubleshooting tools.",
      more: "Open workspace, account, marketplace and chat import actions.",
      addProject: "Create a project or add an existing one.",
      toggle: "Show or hide the sidebar to make room for your work.",
      importSession: "Bring a previous agent chat into Amble.",
      plugin: "Actions and views provided by {{name}}.",
    },
    display: {
      workspaceSort: {
        heading: "Sort workspaces",
        manual: "Manual",
        label: "Label",
      },
      grouping: {
        projectLabel: "Within projects by label",
      },
    },
    host: {
      scope: {
        hint: "These settings apply to this computer. Renaming while connected also updates the name other devices see; color and sidebar badge are set on this device.",
      },
    },
    actions: {
      customize: "Customize sidebar",
      collapseSidebar: "Collapse sidebar",
      expandSidebar: "Expand sidebar",
      more: "More options",
      navigation: "Main navigation",
    },
    sections: {
      activity: "Activity",
      sharedApps: "Shared Content",
      yourProjects: "Your projects",
      backToProjects: "Back to your projects",
    },
    search: {
      placeholder: "Search anything…",
      clear: "Clear search",
      noResults: "No matches for “{{query}}”",
      sections: {
        goTo: "Go to",
        projects: "Projects",
        chats: "Chats",
        settings: "Settings",
        computers: "Computers",
      },
    },
    projectGroups: {
      moveToGroup: "Move to group",
      removeFromGroup: "Remove from group",
      newGroup: "New group",
      rename: "Rename group",
      ungroup: "Ungroup",
      actions: {
        menu: "Group actions for {{name}}",
      },
    },
    chatHostFilter: {
      label: "Computers",
      all: "All computers",
    },
    project: {
      attentionCount_one: "{{count}} workspace needs attention",
      attentionCount_other: "{{count}} workspaces need attention",
    },
    workspace: {
      actions: {
        agentsNeedingAttention: "Agents needing attention",
        openAllRunningChats: "Open all running chats",
        closeFinishedChats_one: "Close finished chat ({{count}})",
        closeFinishedChats_other: "Close finished chats ({{count}})",
        closingFinishedChats: "Closing finished chats...",
      },
      toasts: {
        closeFinishedChatsDone: "Finished chats closed ({{count}})",
        closeFinishedChatsFailed: "Could not close finished chats ({{count}})",
      },
    },
  },
  settings: {
    addons: {
      title: "Add-ons",
      trustedTitle: "Trusted code",
      trustedDescription:
        "They run on this host and inside the app without sandboxing. Install only code you trust.",
      empty: "No add-ons configured",
      discoverHint:
        "Browse add-ons that add a workspace surface or editor. Listing does not install or enable code.",
      sourceLabel: "Add-on source",
      sourcePlaceholder: "directory, Git URL, or npm package",
      sourceHint: "Enter a source to install.",
      install: "Install add-on",
      installing: "Installing.",
    },
    plugins: {
      globalTitle: "Plugins",
      types: {
        all: "All",
        tool: "Tool extensions",
        interface: "Interface plugins",
        unknown: "Plugin",
      },
      typeHint:
        "Tool extensions add agent actions. Interface plugins add screens and controls. Both are trusted code.",
      filterLabel: "Type",
      discover: {
        title: "Discover",
        hint: "Browse extensions and community plugins. Listing does not install or enable code.",
      },
      details: {
        action: "Details",
        title: "Plugin details: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} agent actions",
        ownerOnly:
          "Agent actions use Full Access authority. Developer and app-only sessions remain denied.",
        trust: "Installed plugins run trusted code on this computer.",
      },
      states: {
        emptyTool: "No tool extensions installed",
        emptyInterface: "No interface plugins installed",
      },
    },
    aiAgents: {
      agentSoftware: {
        yourAgents: "Your agents",
        yourAgentsHint: "Agents are command-line tools that work with your code and files.",
        browseCatalog: "Browse agent catalog",
      },
    },
    providers: {
      actions: {
        setUp: "Set up",
        setUpNamed: "Set up {{name}}",
      },
      statuses: {
        notCheckedWhileDisabled: "Not checked while disabled",
        unavailable: "Unavailable",
        activated: "Activated",
      },
    },
    ambleTools: {
      computerUse: {
        label: "Computer use",
        hint: "Agents can read and operate the allowed desktop apps on this computer. Amble itself and its approval prompts are always refused.",
        on: "On",
        off: "Off",
        loading: "Checking...",
        failed: "Could not read the setting. Retry from this computer.",
        unsupportedOs:
          "Computer use needs macOS {{version}} or later. Update this computer to use it.",
        helperMissing:
          "The bundled Open Computer Use helper is missing from this installation. Reinstall or update Amble, then try again.",
        confirmTitle: "Turn on computer use?",
        confirmMessage:
          "Agents will be able to click and type in the apps you add on this computer. Add only apps you are comfortable with. Amble itself and its approval prompts can never be controlled. Stop withdraws control for every agent on this computer.",
        confirmAction: "Turn on",
        allowlistLabel: "Allowed applications",
        allowlistHint:
          "One app name per line, as the app list reports it. A name matches a running application, never a window title.",
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notepad\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "Save",
        browse: "Browse apps",
        browseTitle: "Choose applications",
        browseSearch: "Search applications",
        browseLoading: "Looking for installed applications...",
        browseFailed: "Could not list installed applications. Type the names in the box instead.",
        browseEmpty: "No applications match this search.",
        browseOther: "Also on your list",
        browseDone: "Done",
        readOnlyOn: "On for this computer",
        readOnlyOff: "Off on this computer",
      },
    },
    hostSections: {
      lockedHost: {
        title: "When this computer is locked",
        label: "Allow remote agent work while locked",
        desktopLabel: "Allow remote desktop while locked",
        desktopHint:
          "Let devices with desktop access view and control the lock screen when macOS permits it. Your Mac password is still required. Keep Amble running and your Mac awake.",
        locked: "Computer is currently locked",
        unlocked: "Computer is currently unlocked",
        loading: "Loading host state…",
        enabled: "Enabled",
        disabled: "Disabled",
        failed: "Unable to reach the host.",
      },
      webAccess: {
        title: "Web Access",
        label: "Web Access",
        readOnlyOn: "Web Access allowed",
        readOnlyOff: "Web Access blocked",
        confirmTitle: "Disconnect from the web?",
        confirmMessage:
          "This stops the relay and removes off-network access to this computer. Paired devices must be on the same local network. You can turn web access back on here.",
        confirmAction: "Disconnect",
      },
    },
    general: {
      preview: {
        title: "Preview",
        scope:
          "Close idle previews and stop hosted apps on {{computerName}}. Never disables automatic closure for inactivity.",
        local: "LAN idle time limit",
        localHint: "This computer and direct connections. Default: 2 hours.",
        relay: "Relay idle time limit",
        relayHint: "Connections through Relay. Default: 30 minutes.",
        compatibility: "Viewer compatibility",
        olderViewers:
          "Older viewers may keep their own shorter viewing limit. Host cleanup uses these settings; existing pairings are preserved.",
        never: "Never",
        minutes: "{{count}} minutes",
        hours_one: "{{count}} hour",
        hours_other: "{{count}} hours",
        disconnected: "Connect to {{computerName}} to change its Preview time limits.",
        loading: "Loading Preview time limits…",
        saving: "Saving Preview time limits…",
        updateRequired: "Update Amble on {{computerName}} to change its Preview time limits.",
        ownerRequired:
          "Only people with Full Access to {{computerName}} can change its Preview time limits.",
        saveFailed:
          "Could not save Preview time limits. Check the computer connection and try again. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    host: {
      appearance: {
        icon: {
          label: "Icon",
          accessibilityLabel: "Icon, {{value}}",
          autoSystem: "Auto (matches this computer's system)",
          upload: "Upload your own…",
          uploadHint: "One .ico file, up to 1 MB",
          replace: "Replace image…",
          remove: "Remove image",
          uploaded: "Uploaded icon",
          uploading: "Uploading…",
          errors: {
            HOST_ICON_INVALID: "Choose one valid .ico file. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE: "Choose an .ico file smaller than 1 MB. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "Could not upload the icon. Try again. (HOST_ICON_UPLOAD_FAILED)",
          },
          options: {
            automatic: "Automatic (OS)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            laptop: "Laptop",
            monitor: "Desktop",
            server: "Server",
          },
        },
        preview: {
          label: "Preview",
        },
      },
      wake: {
        title: "Wake this computer",
        allow: "Allow remote wake",
        sameNetwork: "Must be on the same local network",
        legacy:
          "No access-level rule has been saved. Existing per-device wake permissions still apply. Changing either control replaces them with this computer-wide rule.",
        loading: "Loading wake settings…",
        unavailable: "Wake settings are unavailable. Reconnect and try again.",
        offline: "This computer is offline. Reconnect to change its wake settings.",
        ownerOnly: "Only people with Full Access can change wake settings.",
        saveFailed: "Could not save wake settings. Reconnect and try again. ({{code}})",
        description: "Use another device on the same local network.",
        setup: "Wake setup",
        setupRequired: "Allow this device to wake {{computer}}.",
        setupConnect: "1. Sign in on each device. Connect while the computer is awake.",
        setupPermission:
          "2. In Settings → Overview, someone with Full Access turns on Allow remote wake.",
        setupLegacyPermission:
          "2. Update Amble on the computer, then someone with Full Access turns on Allow remote wake in Settings → Overview.",
        setupHardware:
          "3. Enable Wake-on-LAN in the computer's firmware and network adapter settings.",
        setupRemembered:
          "Setup survives app restarts. Signing out or removing the account clears it.",
        setupSleeping: "The sleeping computer doesn't need to check sign-in.",
      },
      modelOrchestration: {
        saveError: "Unable to save orchestration settings",
        crossHost: {
          sectionTitle: "Connected devices",
          empty: "Pair another computer to delegate work across devices",
          approvalRequired: "Needs access",
          coordinatorBadge: "coordinator",
          enable: "Delegate to {{host}}",
          noProviders: "Connect a provider on {{host}} to choose models",
          offlineHint: "{{host}} is not connected right now",
          addModel: "Add sub-agent model",
          removeModel: "Remove sub-agent {{model}} on {{host}}",
          unavailable: "{{model}} is not in {{host}}'s provider catalog",
          workspaceOn: "Workspace on {{host}}",
        },
        crossHostTask: {
          open: "Run a task",
          openHint: "Start an agent on each selected device",
          title: "Run across devices",
          run: "Run",
          running: "Starting...",
          failed: "Failed: {{message}}",
          plannedWork: "Planned work",
          workerLimit: "Remove subagent models to stay within the run limit",
          resultsTitle: "Results",
          resultRefresh: "Refresh results",
          resultStatus: "Status: {{status}}",
          resultChanges: "Changed files",
          resultNoChanges: "No file changes",
          resultOpen: "Open chat",
          resultOffline: "Host offline — status only",
          conflictTitle: "Another device is working here",
          conflictRow: "{{host}} holds {{claims}} active claim(s) on this repo and branch",
          conflictHint: "Continuing may cause overlapping edits. Amble never merges automatically.",
          conflictConfirm: "Continue anyway",
          problem: {
            "host-not-selected": "device not selected",
            "host-disconnected": "device not connected",
            "empty-prompt": "empty task",
            "missing-model": "no sub-agent model",
            "missing-workspace": "no workspace selected",
          },
        },
      },
      remoteDesktop: {
        liveStatus: {
          connected: "Connected",
          offline: "Offline",
        },
        unavailableOffline: "Connect to this host to manage remote desktop",
        unavailableNotInstalled: "Remote apps are unavailable on this host",
        apps: {
          title: "Streamable apps",
          projectsLabel: "Projects",
          projectsHint:
            "Where this app appears in project previews. Streaming access stays the same.",
          allProjects: "All projects",
          selectedProjects: "Selected projects",
          searchProjects: "Search projects",
          noProjects: "No matching projects on this computer.",
          chooseProject: "Choose at least one project, or select All projects.",
          unavailableProjectName: "Unavailable project",
          unavailableProjectHint: "Saved ID {{id}}. Uncheck to remove it.",
          clearProjectSearch: "Clear project search",
          selectedCount_one: "{{count}} selected",
          selectedCount_other: "{{count}} selected",
          scopeLabel: "Projects: {{scope}}",
          scopeOtherProjects: "Other projects only",
          scopeMore_one: "+{{count}} more",
          scopeMore_other: "+{{count}} more",
          scopeUnavailable_one: "{{count}} unavailable project",
          scopeUnavailable_other: "{{count}} unavailable projects",
          empty: "No streamable apps yet. Add an app to stream it.",
          edit: "Edit",
          addTitle: "Add streamable app",
          editTitle: "Edit streamable app",
          kindLabel: "Kind",
          targetLabel: "Target",
          targetHintUnity: "App bundle, launcher, or executable on the host",
          targetHintFile: "File or command target on the host",
          browseAction: "Browse apps",
          labelLabel: "Label",
          save: "Save",
          removeTitle: "Remove streamable app?",
          removeMessage: 'Remove "{{name}}"?',
          removeConfirm: "Remove",
        },
        errors: {
          saveTitle: "Unable to save remote desktop settings",
          connectionBusy:
            "The connection to this computer was reset before the change was saved. Nothing was changed. Wait a moment and try again. Support code: {{code}}",
        },
      },
      daemon: {
        rename: {
          unsupported:
            "This computer's Amble version cannot rename it on the network. Update Amble on that computer, then try again.",
          offlineNote:
            "Renamed here. This computer is offline, so its name on the network was not changed.",
        },
      },
    },
  },
} as const;

export const arPorted = {
  scheduleForm: {
    makeChanges: "Change the task or cadence to save this schedule.",
    chooseHost: "Choose a computer to create this schedule.",
    chooseProject: "Choose a project to create this schedule.",
    chooseAgent: "Choose an agent to create this schedule.",
    describeTask: "Describe the task to schedule.",
    chooseWorkspace: "Choose an available workspace.",
    chooseModel: "Choose an available model.",
    checkCadence: "Check the schedule cadence.",
    availability: "Your computer must be available when the task runs.",
  },
  idleChatUnload: {
    title: "إلغاء تحميل المحادثات الخاملة",
    hint: "حرّر الذاكرة على هذا الكمبيوتر بإغلاق برنامج الوكيل في المحادثات الخاملة. تُستأنف المحادثات المحفوظة عند رسالتك التالية.",
    off: "إيقاف",
    minutes: "{{count}} د",
    unloaded: "تم إلغاء تحميل المحادثة من الذاكرة.",
    retained: "لم يتم إلغاء التحميل. المحادثة مشغولة أو تنتظر إدخالاً أو لديها عمل قيد التنفيذ.",
    failed: "تعذّر إلغاء تحميل هذه المحادثة. حاول مرة أخرى.",
  },
  "Add a task": "إضافة مهمة",
  "Needs attention": "تحتاج إلى انتباه",
  Completed: "مكتملة",
  "Remove bot from project": "إزالة البوت من المشروع",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed: "تمت إزالة التطبيق المحفوظ. حدّث قائمة التطبيقات لتحديث هذا العرض.",
      forgetAction: "نسيان التطبيق على هذا الجهاز",
      forgetTitle: "نسيان {{appName}} على هذا الجهاز؟",
      forgetMessage:
        "إزالة هذا التطبيق المحفوظ من هذا الجهاز. لن يتغير الوصول إلى المضيف أو التطبيقات الأخرى أو اقتران أجهزة الكمبيوتر. يمكنك إضافته مجددًا باستخدام دعوة.",
      forgetConfirm: "نسيان التطبيق",
      cancel: "إلغاء",
      forgetDenied: "لا يمكن نسيان هذا التطبيق المحفوظ هنا. حدّث قائمة التطبيقات وحاول مجددًا.",
      forgetUnavailable: "حدّث Amble لنسيان هذا التطبيق المحفوظ على هذا الجهاز.",
      forgetStorageFailed: "تعذرت إزالة التطبيق المحفوظ. افتح قفل هذا الجهاز وحاول مجددًا.",
      forgetFailed: "تعذرت إزالة التطبيق المحفوظ. حدّث قائمة التطبيقات وحاول مجددًا.",
    },
  },
  workspaceNotifications: {
    duration15: "كتم لمدة 15 دقيقة",
    duration60: "كتم لمدة ساعة واحدة",
    duration120: "كتم لمدة ساعتين",
    duration480: "كتم لمدة 8 ساعات",
    duration1440: "كتم ليوم واحد",
  },
  orchestrate: {
    title: "تنسيق التنفيذ",
    renderError:
      "Orchestrate could not open. Close this dialog and try again. Your chat is still available.",
    cancel: "إلغاء",
    saveAsDefault: "حفظ كافتراضي",
    modeHeading: "كيف ينبغي أن يعمل هذا؟",
    changeMode: "تغيير",
    taskLabel: "المهمة",
    attachmentsTravel_one: "مرفق هذه المحادثة ({{count}}) يرافق التنفيذ.",
    attachmentsTravel_other: "مرفقات هذه المحادثة ({{count}}) ترافق التنفيذ.",
    attachmentsStayInChat_one:
      "يستخدم هذا الوضع نص المهمة. يبقى مرفق هذه المحادثة ({{count}}) داخل المحادثة.",
    attachmentsStayInChat_other:
      "يستخدم هذا الوضع نص المهمة. تبقى مرفقات هذه المحادثة ({{count}}) داخل المحادثة.",
    attachmentsUnsupported_one:
      "لا يستطيع هذا نقل مرفق هذه المحادثة ({{count}}). أزِله أو استخدم «على هذا الحاسوب».",
    attachmentsUnsupported_other:
      "لا يستطيع هذا نقل مرفقات هذه المحادثة ({{count}}). أزِلها أو استخدم «على هذا الحاسوب».",
    section: {
      whereItRuns: "أين يعمل",
      models: "النماذج",
    },
    mode: {
      local: {
        title: "على هذا الحاسوب",
        description: "يبدأ وكيل هذه المحادثة الوكلاء المساعدين هنا.",
        unavailableNoChat: "افتح محادثة لتبدأ الوكلاء المساعدين منها.",
      },
      crossHost: {
        title: "عبر عدة حواسيب",
        description: "يخطّط حاسوب واحد ويؤدي البقية أجزاء من العمل.",
        unavailableNoComputer: "اقرن حاسوبًا آخر لاستخدام هذا الخيار.",
      },
      remoteAgent: {
        title: "وكيل بعيد هنا",
        description: "يعمل نموذج على حاسوب آخر على هذا المشروع.",
      },
    },
    task: {
      local: "على ما ينبغي لوكيل هذه المحادثة أن يعمل بمساعدة الوكلاء المساعدين؟",
      crossHost: "ما الذي ينبغي للمنسّق توزيعه على الحواسيب؟",
      remoteAgent: "على ما ينبغي للنموذج البعيد أن يعمل في هذا المشروع؟",
    },
    local: {
      mainAgentLabel: "الوكيل الرئيسي",
      mainAgentHint: "محادثتك الحالية تخطّط العمل وتبدأ الوكلاء المساعدين.",
      noModel: "النموذج الذي تستخدمه هذه المحادثة.",
      noChatAgent: "افتح محادثة لتبدأ الوكلاء المساعدين منها.",
      taskRequired: "صف المهمة أولًا.",
      agentBusy: "هذا الوكيل مشغول. انتظر انتهاء الدور أو أوقفه.",
      nativeCommandHelpers:
        "تستخدم الأوامر الأصلية نماذج المساعدة المحفوظة. استعد تلك النماذج، أو احفظ هذا الاختيار كإعداد افتراضي، أو صف مهمة بدلًا من ذلك.",
      helperModelsHint: "يبدأ الوكلاء المساعدون على هذا الحاسوب بهذه النماذج.",
      noHelperModels: "لا توجد نماذج مساعدة محفوظة. سيختار الوكيل الرئيسي المساعدين من مزوّده.",
      noProviders: "لا يوجد مزوّد جاهز على هذا الحاسوب بعد.",
      removeHelper: "إزالة النموذج المساعد {{model}}",
      startHelpers: "بدء الوكلاء المساعدين",
    },
  },
  remoteAgent: {
    modelFromLabel: "Model from",
    modelFromHint: "The model runs on the other computer; its file tools run here.",
    chooseComputer: "Choose a computer",
    chooseModelHint: "Choose a model",
    noOtherComputer: "No other computer is connected to this one.",
    noUsableComputer: "Turn on model sharing on another computer to use its models.",
    noProject: "افتح مشروعًا على هذا الكمبيوتر أولًا.",
    selectionLimit: "This computer already has the maximum of 32 remote models.",
    selectionSaveFailed: "That model could not be saved on this computer.",
    savingSelection: "Saving the model on this computer…",
    capabilityNote:
      "Can read, edit and create files in this project. Terminal commands aren't available to remote models yet.",
    start: "Start remote agent",
    state: {
      ready: "Sharing models",
      loading: "Checking its models…",
      offline: "Offline · reconnect this computer to use its models",
      unsupported: "Needs an update to share models",
      denied: "Model sharing is turned off on that computer",
      noRunnableModel: "No model on it can start an agent here yet.",
    },
    stateSuffix: {
      ready: "Sharing models",
      loading: "Checking…",
      offline: "Offline",
      unsupported: "Update needed",
      denied: "Sharing off",
    },
    blocked: {
      hostUnsupported: "Update this computer to run a model from another one.",
      hostDisconnected: "Connect to this computer to start a remote agent.",
      noComputer: "Pair another computer to use a model that runs there.",
      noSharing: "Turn on model sharing on the other computer.",
      noTask: "Describe the task first.",
      chooseComputer: "Choose the computer that provides the model.",
      chooseModel: "Choose a model from that computer.",
      modelNotSaved: "Saving that model on this computer. Try again in a moment.",
    },
  },
  message: {
    video: {
      play: "تشغيل",
      pause: "إيقاف مؤقت",
      mute: "كتم الصوت",
      unmute: "إلغاء كتم الصوت",
      volume: "مستوى الصوت",
    },
  },
  workspace: {
    browser: {
      controls: {
        visualControls: "عناصر التحكم البصرية",
        visualControlsSurface: "معاينة المتصفح",
        visualControlsCopied: "تم نسخ مجموعة التغييرات المرئية",
        visualControlsElementUnavailable:
          "لا يمكن للمعاينة الحية الوصول إلى العنصر المحدد هنا؛ تبقى مجموعة التغييرات للتصدير فقط.",
      },
    },
    header: {
      actions: {
        publish: "نشر",
      },
    },
  },
  localApps: {
    open: "فتح التطبيق",
    start: "تشغيل التطبيق",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "مفتوح في Studio",
    unavailableProject: "هذا المشروع غير متاح على هذا الكمبيوتر حاليًا.",
    empty: "لا يحتوي هذا المشروع على تطبيق للمعاينة بعد.",
    setUp: "إعداد أوامر التشغيل",
    nativeNote:
      "تُفتح تطبيقات سطح المكتب في نوافذها الخاصة. لا يستطيع Amble إحضار تطبيق قيد التشغيل بالفعل إلى المقدمة.",
    showDesktop: "عرض سطح المكتب والتطبيقات المحفوظة",
    backToApps: "العودة إلى التطبيقات على هذا الكمبيوتر",
    status: {
      unavailable: "غير متاح",
      stopped: "متوقف",
      running: "قيد التشغيل في نافذته الخاصة",
      ready: "جاهز",
      checking: "جارٍ التحقق من الجاهزية",
      notReady: "قيد التشغيل، غير جاهز",
      private: "يفتح عرضًا خاصًا",
    },
    chooseHost: {
      message: "اختر كمبيوترًا لعرضه.",
      action: "اختيار كمبيوتر",
    },
  },
  sidebar: {
    tooltips: {
      search: "ابحث عن المشاريع والمحادثات والإعدادات والأوامر.",
      library: "تصفح المشاريع وعُد إلى عملك.",
      activity: "اطلع على العمل الذي يحتاج إلى ردك أو أصبح جاهزًا للمراجعة.",
      artifacts: "تصفح الملفات والعناصر الأخرى المحفوظة في محادثاتك.",
      "shared-apps": "افتح التطبيقات المشتركة مع هذا الجهاز.",
      history: "ابحث عن المحادثات السابقة وافتحها مجددًا.",
      schedules: "جدوِل المهام وأدِر العمل المتكرر.",
      "new-workspace": "ابدأ محادثة أو معاينة تطبيق أو طرفية في مساحة عمل.",
      dots: "Bots: وكلاء Amble العاملون دائمًا. أسند مهمة إلى وكيل وسيقوم بتقسيم العمل وإنجازه تلقائيًا في الخلفية.",
      customize: "أدِر المهارات والإضافات وعمليات التكامل والامتدادات.",
      sidebarLayout: "اختر عناصر الشريط الجانبي وترتيب ظهورها.",
      settings: "أدِر التفضيلات والحسابات وأجهزة الكمبيوتر المتصلة.",
      usage: "تحقق من حصص الحساب واستخدام المزوّدين.",
      help: "اعثر على المساعدة واختصارات لوحة المفاتيح وأدوات التشخيص.",
      more: "افتح إجراءات مساحات العمل والحساب والمتجر واستيراد المحادثات.",
      addProject: "أنشئ مشروعًا أو أضف مشروعًا موجودًا.",
      toggle: "أظهر الشريط الجانبي أو أخفه لتوسيع مساحة العمل.",
      importSession: "استورد محادثة سابقة لوكيل إلى Amble.",
      plugin: "إجراءات وعروض يقدمها {{name}}.",
    },
    display: {
      workspaceSort: {
        heading: "ترتيب مساحات العمل",
        manual: "يدوي",
        label: "التسمية",
      },
      grouping: {
        projectLabel: "داخل المشاريع حسب التسمية",
      },
    },
    host: {
      scope: {
        hint: "تنطبق هذه الإعدادات على هذا الحاسوب. إعادة التسمية أثناء الاتصال تحدّث أيضًا الاسم الذي تراه الأجهزة الأخرى؛ يتم ضبط اللون وشارة الشريط الجانبي على هذا الجهاز.",
      },
    },
    actions: {
      customize: "تخصيص الشريط الجانبي",
      collapseSidebar: "طي الشريط الجانبي",
      expandSidebar: "توسيع الشريط الجانبي",
      more: "المزيد من الخيارات",
      navigation: "التنقل الرئيسي",
    },
    sections: {
      activity: "النشاط",
      sharedApps: "المحتوى المشترك",
      yourProjects: "مشاريعك",
      backToProjects: "العودة إلى مشاريعك",
    },
    search: {
      placeholder: "ابحث عن أي شيء…",
      clear: "مسح البحث",
      noResults: "لا توجد نتائج لـ «{{query}}»",
      sections: {
        goTo: "الانتقال إلى",
        projects: "المشاريع",
        chats: "المحادثات",
        settings: "الإعدادات",
        computers: "أجهزة الكمبيوتر",
      },
    },
    projectGroups: {
      moveToGroup: "النقل إلى مجموعة",
      removeFromGroup: "الإزالة من المجموعة",
      newGroup: "مجموعة جديدة",
      rename: "إعادة تسمية المجموعة",
      ungroup: "إلغاء التجميع",
      actions: {
        menu: "إجراءات مجموعة {{name}}",
      },
    },
    chatHostFilter: {
      label: "الأجهزة",
      all: "كل الأجهزة",
    },
    project: {
      attentionCount_one: "مساحة عمل {{count}} بحاجة إلى انتباهك",
      attentionCount_other: "{{count}} مساحات عمل بحاجة إلى انتباهك",
    },
    workspace: {
      actions: {
        agentsNeedingAttention: "الوكلاء الذين يحتاجون إلى اهتمام",
        openAllRunningChats: "فتح كل المحادثات قيد التشغيل",
        closeFinishedChats_one: "إغلاق المحادثة المكتملة ({{count}})",
        closeFinishedChats_other: "إغلاق المحادثات المكتملة ({{count}})",
        closingFinishedChats: "جارٍ إغلاق المحادثات المكتملة...",
      },
      toasts: {
        closeFinishedChatsDone: "تم إغلاق المحادثات المكتملة ({{count}})",
        closeFinishedChatsFailed: "تعذّر إغلاق بعض المحادثات المكتملة ({{count}})",
      },
    },
  },
  settings: {
    addons: {
      title: "إضافات",
      trustedTitle: "شيفرة موثوقة",
      trustedDescription: "تعمل على هذا المضيف داخل التطبيق دون عزل. ثبّت الشيفرة التي تثق بها فقط.",
      empty: "لا توجد إضافات مُعدّة",
      discoverHint:
        "تصفّح الإضافات التي تضيف مساحة عمل أو محررًا. لا يؤدي العرض إلى التثبيت أو التمكين.",
      sourceLabel: "مصدر الإضافة",
      sourcePlaceholder: "مجلد أو رابط Git أو حزمة npm",
      sourceHint: "أدخل مصدرًا للتثبيت.",
      install: "تثبيت الإضافة",
      installing: "جارٍ التثبيت.",
    },
    plugins: {
      types: {
        all: "All",
        tool: "Tool extensions",
        interface: "Interface plugins",
        unknown: "Plugin",
      },
      typeHint:
        "Tool extensions add agent actions. Interface plugins add screens and controls. Both are trusted code.",
      filterLabel: "Type",
      discover: {
        title: "Discover",
        hint: "Browse extensions and community plugins. Listing does not install or enable code.",
      },
      details: {
        action: "Details",
        title: "Plugin details: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} agent actions",
        ownerOnly:
          "Agent actions use Full Access authority. Developer and app-only sessions remain denied.",
        trust: "Installed plugins run trusted code on this computer.",
      },
      states: {
        emptyTool: "No tool extensions installed",
        emptyInterface: "No interface plugins installed",
      },
    },
    aiAgents: {
      agentSoftware: {
        yourAgents: "وكلاؤك",
        yourAgentsHint: "الوكلاء أدوات سطر أوامر تعمل على الكود والملفات.",
        browseCatalog: "تصفّح كتالوج الوكلاء",
      },
    },
    providers: {
      actions: {
        setUp: "إعداد",
        setUpNamed: "إعداد {{name}}",
      },
      statuses: {
        notCheckedWhileDisabled: "لا يتم الفحص أثناء التعطيل",
        unavailable: "غير متاح",
        activated: "مُفعَّل",
      },
    },
    ambleTools: {
      computerUse: {
        label: "استخدام الحاسوب",
        hint: "يمكن للوكلاء قراءة تطبيقات سطح المكتب على هذا الكمبيوتر وتشغيلها. في Windows لا تقيّدهم قائمة التطبيقات.",
        on: "قيد التشغيل",
        off: "متوقف",
        loading: "جارٍ التحقق...",
        failed: "تعذّرت قراءة الإعداد. أعد المحاولة من هذا الحاسوب.",
        unsupportedOs:
          "يحتاج استخدام الحاسوب إلى macOS {{version}} أو أحدث. حدّث هذا الحاسوب لاستخدامه.",
        helperMissing:
          "أداة Open Computer Use المضمّنة مفقودة من هذا التثبيت. أعد تثبيت Amble أو حدّثه ثم حاول مجددًا.",
        confirmTitle: "هل تريد تشغيل استخدام الحاسوب؟",
        confirmMessage:
          "سيتمكن الوكلاء من النقر والكتابة في تطبيقات هذا الكمبيوتر. أضف فقط التطبيقات التي ترتاح لها. في Windows يطابق الاسم أيضًا عناوين النوافذ، لذا يمكن للوكلاء الوصول إلى تطبيقات لم تدرجها، ومنها Amble، ثم الرد على طلبات الموافقة.",
        confirmAction: "تشغيل",
        allowlistLabel: "التطبيقات المسموح بها",
        allowlistHint:
          "اسم تطبيق واحد في كل سطر. في Windows يطابق الاسم أيضًا عناوين النوافذ، فيمكنه الوصول إلى تطبيقات أخرى، ومنها Amble.",
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notepad\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "حفظ",
        browse: "استعراض التطبيقات",
        browseTitle: "اختيار التطبيقات",
        browseSearch: "البحث في التطبيقات",
        browseLoading: "جارٍ البحث عن التطبيقات المثبتة...",
        browseFailed: "تعذّر عرض التطبيقات المثبتة. اكتب الأسماء في المربع بدلاً من ذلك.",
        browseEmpty: "لا توجد تطبيقات مطابقة للبحث.",
        browseOther: "ضمن قائمتك أيضًا",
        browseDone: "تم",
        readOnlyOn: "مفعّل على هذا الحاسوب",
        readOnlyOff: "متوقف على هذا الحاسوب",
      },
    },
    hostSections: {
      lockedHost: {
        title: "المضيف المقفل",
        label: "السماح بعمل الوكلاء عن بُعد أثناء القفل",
        desktopLabel: "السماح بسطح المكتب البعيد أثناء القفل",
        desktopHint:
          "اسمح للأجهزة التي لديها وصول إلى سطح المكتب بعرض شاشة القفل والتحكم فيها عندما يسمح macOS بذلك. تظل كلمة مرور Mac مطلوبة. أبقِ Amble قيد التشغيل وMac في وضع الاستيقاظ.",
        locked: "المضيف مقفل حاليًا",
        unlocked: "المضيف غير مقفل حاليًا",
        loading: "جارٍ تحميل حالة المضيف…",
        enabled: "مفعّل",
        disabled: "معطّل",
        failed: "تعذر الوصول إلى المضيف.",
      },
      webAccess: {
        title: "الوصول إلى الويب",
        label: "الوصول إلى الويب",
        readOnlyOn: "الوصول إلى الويب مسموح",
        readOnlyOff: "الوصول إلى الويب محظور",
        confirmTitle: "قطع الاتصال بالويب؟",
        confirmMessage:
          "يؤدي هذا إلى إيقاف المرحّل وإزالة الوصول إلى هذا الكمبيوتر خارج الشبكة. يجب أن تكون الأجهزة المقترنة على الشبكة المحلية نفسها. يمكنك إعادة تفعيل الوصول إلى الويب من هنا.",
        confirmAction: "قطع الاتصال",
      },
    },
    general: {
      preview: {
        title: "Preview",
        scope:
          "Close idle previews and stop hosted apps on {{computerName}}. Never disables automatic closure for inactivity.",
        local: "LAN idle time limit",
        localHint: "This computer and direct connections. Default: 2 hours.",
        relay: "Relay idle time limit",
        relayHint: "Connections through Relay. Default: 30 minutes.",
        compatibility: "Viewer compatibility",
        olderViewers:
          "Older viewers may keep their own shorter viewing limit. Host cleanup uses these settings; existing pairings are preserved.",
        never: "Never",
        minutes: "{{count}} minutes",
        hours_one: "{{count}} hour",
        hours_other: "{{count}} hours",
        disconnected: "Connect to {{computerName}} to change its Preview time limits.",
        loading: "Loading Preview time limits…",
        saving: "Saving Preview time limits…",
        updateRequired: "Update Amble on {{computerName}} to change its Preview time limits.",
        ownerRequired:
          "Only people with Full Access to {{computerName}} can change its Preview time limits.",
        saveFailed:
          "Could not save Preview time limits. Check the computer connection and try again. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    host: {
      appearance: {
        icon: {
          label: "الأيقونة",
          accessibilityLabel: "الأيقونة، {{value}}",
          autoSystem: "تلقائي (حسب نظام هذا الحاسوب)",
          upload: "حمّل أيقونتك…",
          uploadHint: "ملف .ico واحد، حتى 1 ميغابايت",
          replace: "استبدال الصورة…",
          remove: "إزالة الصورة",
          uploaded: "أيقونة محمّلة",
          uploading: "جارٍ التحميل…",
          errors: {
            HOST_ICON_INVALID: "اختر ملف .ico صالحًا واحدًا. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE: "اختر ملف .ico أصغر من 1 ميغابايت. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED: "تعذر تحميل الأيقونة. حاول مجددًا. (HOST_ICON_UPLOAD_FAILED)",
          },
          options: {
            automatic: "تلقائي (نظام التشغيل)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            laptop: "حاسوب محمول",
            monitor: "حاسوب مكتبي",
            server: "خادم",
          },
        },
        preview: {
          label: "معاينة",
        },
      },
      wake: {
        title: "Wake this computer",
        allow: "Allow remote wake",
        sameNetwork: "Must be on the same local network",
        legacy:
          "No access-level rule has been saved. Existing per-device wake permissions still apply. Changing either control replaces them with this computer-wide rule.",
        loading: "Loading wake settings…",
        unavailable: "Wake settings are unavailable. Reconnect and try again.",
        offline: "This computer is offline. Reconnect to change its wake settings.",
        ownerOnly: "Only people with Full Access can change wake settings.",
        saveFailed: "Could not save wake settings. Reconnect and try again. ({{code}})",
        description: "Use another device on the same local network.",
        setup: "Wake setup",
        setupRequired: "Allow this device to wake {{computer}}.",
        setupConnect: "1. Sign in on each device. Connect while the computer is awake.",
        setupPermission:
          "2. In Settings → Overview, someone with Full Access turns on Allow remote wake.",
        setupLegacyPermission:
          "2. Update Amble on the computer, then someone with Full Access turns on Allow remote wake in Settings → Overview.",
        setupHardware:
          "3. Enable Wake-on-LAN in the computer's firmware and network adapter settings.",
        setupRemembered:
          "Setup survives app restarts. Signing out or removing the account clears it.",
        setupSleeping: "The sleeping computer doesn't need to check sign-in.",
      },
      modelOrchestration: {
        saveError: "Unable to save orchestration settings",
        crossHost: {
          sectionTitle: "الأجهزة المتصلة",
          empty: "اقترن بجهاز كمبيوتر آخر لتفويض العمل بين الأجهزة",
          approvalRequired: "Needs access",
          coordinatorBadge: "coordinator",
          enable: "التفويض إلى {{host}}",
          noProviders: "اتصل بمزوّد على {{host}} لاختيار النماذج",
          offlineHint: "{{host}} غير متصل الآن",
          addModel: "إضافة نموذج وكيل فرعي",
          removeModel: "إزالة الوكيل الفرعي {{model}} على {{host}}",
          unavailable: "{{model}} ليس ضمن كتالوج المزوّدين لدى {{host}}",
          workspaceOn: "Workspace on {{host}}",
        },
        crossHostTask: {
          open: "تشغيل مهمة",
          openHint: "ابدأ وكيلاً على كل جهاز محدد",
          title: "التشغيل عبر الأجهزة",
          run: "تشغيل",
          running: "جارٍ البدء...",
          failed: "فشل: {{message}}",
          plannedWork: "العمل المخطط",
          workerLimit: "أزل نماذج الوكلاء الفرعيين للبقاء ضمن حد التشغيل",
          resultsTitle: "النتائج",
          resultRefresh: "تحديث النتائج",
          resultStatus: "الحالة: {{status}}",
          resultChanges: "الملفات المتغيرة",
          resultNoChanges: "لا تغييرات في الملفات",
          resultOpen: "فتح الدردشة",
          resultOffline: "الجهاز غير متصل — الحالة فقط",
          conflictTitle: "جهاز آخر يعمل هنا",
          conflictRow: "يمتلك {{host}} {{claims}} مطالبات نشطة على هذا المستودع والفرع",
          conflictHint: "قد يؤدي المتابعة إلى تعديلات متداخلة. لا يدمج Amble تلقائيًا أبدًا.",
          conflictConfirm: "المتابعة على أي حال",
          problem: {
            "host-not-selected": "الجهاز غير محدد",
            "host-disconnected": "الجهاز غير متصل",
            "empty-prompt": "المهمة فارغة",
            "missing-model": "لا يوجد نموذج وكيل فرعي",
            "missing-workspace": "لم يتم تحديد مساحة عمل",
          },
        },
      },
      remoteDesktop: {
        liveStatus: {
          connected: "متصل",
          offline: "غير متصل",
        },
        unavailableOffline: "Connect to this host to manage remote desktop",
        unavailableNotInstalled: "Install the remote desktop extension to manage streaming",
        apps: {
          title: "Streamable apps",
          projectsLabel: "Projects",
          projectsHint:
            "Where this app appears in project previews. Streaming access stays the same.",
          allProjects: "All projects",
          selectedProjects: "Selected projects",
          searchProjects: "Search projects",
          noProjects: "No matching projects on this computer.",
          chooseProject: "Choose at least one project, or select All projects.",
          unavailableProjectName: "Unavailable project",
          unavailableProjectHint: "Saved ID {{id}}. Uncheck to remove it.",
          clearProjectSearch: "Clear project search",
          selectedCount_one: "{{count}} selected",
          selectedCount_other: "{{count}} selected",
          scopeLabel: "Projects: {{scope}}",
          scopeOtherProjects: "Other projects only",
          scopeMore_one: "+{{count}} more",
          scopeMore_other: "+{{count}} more",
          scopeUnavailable_one: "{{count}} unavailable project",
          scopeUnavailable_other: "{{count}} unavailable projects",
          empty: "No streamable apps yet. Add an app to stream it.",
          edit: "Edit",
          addTitle: "Add streamable app",
          editTitle: "Edit streamable app",
          kindLabel: "Kind",
          targetLabel: "Target",
          targetHintUnity: "App bundle, launcher, or executable on the host",
          targetHintFile: "File or command target on the host",
          browseAction: "Browse apps",
          labelLabel: "Label",
          save: "Save",
          removeTitle: "Remove streamable app?",
          removeMessage: 'Remove "{{name}}"?',
          removeConfirm: "Remove",
        },
        errors: {
          saveTitle: "Unable to save remote desktop settings",
          connectionBusy:
            "The connection to this computer was reset before the change was saved. Nothing was changed. Wait a moment and try again. Support code: {{code}}",
        },
      },
      daemon: {
        rename: {
          unsupported:
            "إصدار Amble على هذا الكمبيوتر لا يمكنه إعادة تسميته على الشبكة. حدِّث Amble على ذلك الكمبيوتر ثم حاول مرة أخرى.",
          offlineNote:
            "تمت إعادة التسمية هنا. هذا الكمبيوتر غير متصل، لذا لم يتغير اسمه على الشبكة.",
        },
      },
    },
  },
} as const;

export const esPorted = {
  scheduleForm: {
    makeChanges: "Change the task or cadence to save this schedule.",
    chooseHost: "Choose a computer to create this schedule.",
    chooseProject: "Choose a project to create this schedule.",
    chooseAgent: "Choose an agent to create this schedule.",
    describeTask: "Describe the task to schedule.",
    chooseWorkspace: "Choose an available workspace.",
    chooseModel: "Choose an available model.",
    checkCadence: "Check the schedule cadence.",
    availability: "Your computer must be available when the task runs.",
  },
  idleChatUnload: {
    title: "Descargar chats inactivos",
    hint: "Libera memoria en este equipo cerrando el software del agente de los chats inactivos. Los chats guardados se reanudan con tu próximo mensaje.",
    off: "Desactivado",
    minutes: "{{count}} min",
    unloaded: "Chat descargado de la memoria.",
    retained:
      "No se descargó. El chat está ocupado, espera una respuesta o tiene trabajo en curso.",
    failed: "No se pudo descargar este chat. Inténtalo de nuevo.",
  },
  "Add a task": "Añadir tarea",
  "Needs attention": "Requieren atención",
  Completed: "Completadas",
  "Remove bot from project": "Quitar bot del proyecto",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "La app guardada se ha quitado. Actualiza la lista de apps para actualizar esta vista.",
      forgetAction: "Olvidar la app en este dispositivo",
      forgetTitle: "¿Olvidar {{appName}} en este dispositivo?",
      forgetMessage:
        "Quita esta app guardada de este dispositivo. El acceso al equipo, las otras apps y los emparejamientos no cambian. Puedes añadirla de nuevo con una invitación.",
      forgetConfirm: "Olvidar app",
      cancel: "Cancelar",
      forgetDenied:
        "Esta app guardada no se puede olvidar aquí. Actualiza la lista de apps e inténtalo de nuevo.",
      forgetUnavailable: "Actualiza Amble para olvidar esta app guardada en este dispositivo.",
      forgetStorageFailed:
        "No se pudo quitar la app guardada. Desbloquea este dispositivo e inténtalo de nuevo.",
      forgetFailed:
        "No se pudo quitar la app guardada. Actualiza la lista de apps e inténtalo de nuevo.",
    },
  },
  workspaceNotifications: {
    duration15: "Silenciar durante 15 minutos",
    duration60: "Silenciar durante 1 hora",
    duration120: "Silenciar durante 2 horas",
    duration480: "Silenciar durante 8 horas",
    duration1440: "Silenciar durante 1 día",
  },
  orchestrate: {
    title: "Orquestar",
    renderError:
      "Orchestrate could not open. Close this dialog and try again. Your chat is still available.",
    cancel: "Cancelar",
    saveAsDefault: "Guardar como predeterminado",
    modeHeading: "¿Cómo debe ejecutarse?",
    changeMode: "Cambiar",
    taskLabel: "Tarea",
    attachmentsTravel_one: "El adjunto de esta conversación ({{count}}) acompaña a la ejecución.",
    attachmentsTravel_other:
      "Los adjuntos de esta conversación ({{count}}) acompañan a la ejecución.",
    attachmentsStayInChat_one:
      "Este modo usa el texto de la tarea. El adjunto de esta conversación ({{count}}) se queda en la conversación.",
    attachmentsStayInChat_other:
      "Este modo usa el texto de la tarea. Los adjuntos de esta conversación ({{count}}) se quedan en la conversación.",
    attachmentsUnsupported_one:
      "Este modo no puede llevar el adjunto de esta conversación ({{count}}). Quítalo o usa En este equipo.",
    attachmentsUnsupported_other:
      "Este modo no puede llevar los adjuntos de esta conversación ({{count}}). Quítalos o usa En este equipo.",
    section: {
      whereItRuns: "Dónde se ejecuta",
      models: "Modelos",
    },
    mode: {
      local: {
        title: "En este equipo",
        description: "El agente de esta conversación inicia los asistentes aquí.",
        unavailableNoChat: "Abre una conversación para iniciar asistentes desde ella.",
      },
      crossHost: {
        title: "En varios equipos",
        description: "Un equipo planifica; los demás hacen una parte del trabajo.",
        unavailableNoComputer: "Empareja otro equipo para usar esta opción.",
      },
      remoteAgent: {
        title: "Agente remoto aquí",
        description: "Un modelo de otro equipo trabaja en este proyecto.",
      },
    },
    task: {
      local: "¿En qué debe trabajar el agente de esta conversación con los asistentes?",
      crossHost: "¿Qué debe repartir el coordinador entre los equipos?",
      remoteAgent: "¿En qué debe trabajar el modelo remoto en este proyecto?",
    },
    local: {
      mainAgentLabel: "Agente principal",
      mainAgentHint: "Tu conversación actual planifica el trabajo e inicia los asistentes.",
      noModel: "El modelo que usa esta conversación.",
      noChatAgent: "Abre una conversación para iniciar asistentes desde ella.",
      taskRequired: "Describe primero la tarea.",
      agentBusy: "Este agente está ocupado. Espera a que termine el turno o deténlo.",
      nativeCommandHelpers:
        "Los comandos nativos usan los modelos auxiliares guardados. Restáuralos, guarda esta selección como predeterminada o describe una tarea.",
      helperModelsHint: "Los asistentes se inician en este equipo con estos modelos.",
      noHelperModels:
        "No hay modelos de asistente guardados. El agente principal elegirá asistentes de su propio proveedor.",
      noProviders: "Ningún proveedor de este equipo está listo todavía.",
      removeHelper: "Quitar el modelo de asistente {{model}}",
      startHelpers: "Iniciar los asistentes",
    },
  },
  remoteAgent: {
    modelFromLabel: "Model from",
    modelFromHint: "The model runs on the other computer; its file tools run here.",
    chooseComputer: "Choose a computer",
    chooseModelHint: "Choose a model",
    noOtherComputer: "No other computer is connected to this one.",
    noUsableComputer: "Turn on model sharing on another computer to use its models.",
    noProject: "Abre primero un proyecto en este equipo.",
    selectionLimit: "This computer already has the maximum of 32 remote models.",
    selectionSaveFailed: "That model could not be saved on this computer.",
    savingSelection: "Saving the model on this computer…",
    capabilityNote:
      "Can read, edit and create files in this project. Terminal commands aren't available to remote models yet.",
    start: "Start remote agent",
    state: {
      ready: "Sharing models",
      loading: "Checking its models…",
      offline: "Offline · reconnect this computer to use its models",
      unsupported: "Needs an update to share models",
      denied: "Model sharing is turned off on that computer",
      noRunnableModel: "No model on it can start an agent here yet.",
    },
    stateSuffix: {
      ready: "Sharing models",
      loading: "Checking…",
      offline: "Offline",
      unsupported: "Update needed",
      denied: "Sharing off",
    },
    blocked: {
      hostUnsupported: "Update this computer to run a model from another one.",
      hostDisconnected: "Connect to this computer to start a remote agent.",
      noComputer: "Pair another computer to use a model that runs there.",
      noSharing: "Turn on model sharing on the other computer.",
      noTask: "Describe the task first.",
      chooseComputer: "Choose the computer that provides the model.",
      chooseModel: "Choose a model from that computer.",
      modelNotSaved: "Saving that model on this computer. Try again in a moment.",
    },
  },
  message: {
    video: {
      play: "Reproducir",
      pause: "Pausar",
      mute: "Silenciar",
      unmute: "Activar sonido",
      volume: "Volumen",
    },
  },
  workspace: {
    browser: {
      controls: {
        visualControls: "Controles visuales",
        visualControlsSurface: "Vista previa del navegador",
        visualControlsCopied: "Conjunto de cambios visuales copiado",
        visualControlsElementUnavailable:
          "La vista previa en vivo no puede acceder al elemento seleccionado aquí; el conjunto de cambios queda solo para exportar.",
      },
    },
    header: {
      actions: {
        publish: "Publicar",
      },
    },
  },
  localApps: {
    open: "Abrir app",
    start: "Iniciar app",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Abierta en Studio",
    unavailableProject: "Este proyecto no está disponible en este equipo ahora mismo.",
    empty: "Este proyecto aún no tiene ninguna app para previsualizar.",
    setUp: "Configurar comandos de inicio",
    nativeNote:
      "Las apps de escritorio se abren en sus propias ventanas. Amble no puede traer al frente una que ya esté en ejecución.",
    showDesktop: "Mostrar escritorio y apps guardadas",
    backToApps: "Volver a las apps de este equipo",
    status: {
      unavailable: "No disponible",
      stopped: "Detenida",
      running: "En ejecución en su propia ventana",
      ready: "Lista",
      checking: "Comprobando si está lista",
      notReady: "En ejecución, no está lista",
      private: "Abre una vista privada",
    },
    chooseHost: {
      message: "Elige un equipo para ver.",
      action: "Elegir un equipo",
    },
  },
  sidebar: {
    tooltips: {
      search: "Busca proyectos, chats, ajustes y comandos.",
      library: "Explora proyectos y retoma tu trabajo.",
      activity: "Consulta el trabajo que necesita tu atención o está listo para revisar.",
      artifacts: "Explora archivos y otros artefactos guardados en tus chats.",
      "shared-apps": "Abre apps compartidas con este dispositivo.",
      history: "Busca y vuelve a abrir chats anteriores.",
      schedules: "Programa tareas y gestiona el trabajo recurrente.",
      "new-workspace":
        "Inicia un chat, una vista previa de app o un terminal en un espacio de trabajo.",
      dots: "Bots: los agentes siempre activos de Amble. Asigna una tarea a un agente y él divide el trabajo y lo gestiona automáticamente en segundo plano.",
      customize: "Gestiona habilidades, plugins, integraciones y extensiones.",
      sidebarLayout: "Elige qué elementos aparecen en la barra lateral y su orden.",
      settings: "Gestiona preferencias, cuentas y equipos conectados.",
      usage: "Consulta los límites de tu cuenta y el uso de proveedores.",
      help: "Encuentra ayuda, atajos de teclado y herramientas de diagnóstico.",
      more: "Accede a espacios de trabajo, cuenta, marketplace e importación de chats.",
      addProject: "Crea un proyecto o añade uno existente.",
      toggle: "Muestra u oculta la barra lateral para dar espacio a tu trabajo.",
      importSession: "Importa un chat anterior de un agente an Amble.",
      plugin: "Acciones y vistas proporcionadas por {{name}}.",
    },
    display: {
      workspaceSort: {
        heading: "Ordenar espacios de trabajo",
        manual: "Manual",
        label: "Etiqueta",
      },
      grouping: {
        projectLabel: "Dentro de proyectos por etiqueta",
      },
    },
    host: {
      scope: {
        hint: "Estos ajustes se aplican a este ordenador. Cambiar el nombre mientras está conectado también actualiza el nombre que ven otros dispositivos; el color y la insignia de la barra lateral se definen en este dispositivo.",
      },
    },
    actions: {
      customize: "Personalizar barra lateral",
      collapseSidebar: "Contraer barra lateral",
      expandSidebar: "Expandir barra lateral",
      more: "Más opciones",
      navigation: "Navegación principal",
    },
    sections: {
      activity: "Actividad",
      sharedApps: "Contenido compartido",
      yourProjects: "Tus proyectos",
      backToProjects: "Volver a tus proyectos",
    },
    search: {
      placeholder: "Buscar cualquier cosa…",
      clear: "Borrar búsqueda",
      noResults: "No hay resultados para «{{query}}»",
      sections: {
        goTo: "Ir a",
        projects: "Proyectos",
        chats: "Chats",
        settings: "Ajustes",
        computers: "Equipos",
      },
    },
    projectGroups: {
      moveToGroup: "Mover a un grupo",
      removeFromGroup: "Quitar del grupo",
      newGroup: "Grupo nuevo",
      rename: "Cambiar nombre del grupo",
      ungroup: "Desagrupar",
      actions: {
        menu: "Acciones del grupo {{name}}",
      },
    },
    chatHostFilter: {
      label: "Computadoras",
      all: "Todas las computadoras",
    },
    project: {
      attentionCount_one: "{{count}} área de trabajo necesita atención",
      attentionCount_other: "{{count}} áreas de trabajo necesitan atención",
    },
    workspace: {
      actions: {
        agentsNeedingAttention: "Agentes que necesitan atención",
        openAllRunningChats: "Abrir todos los chats en ejecución",
        closeFinishedChats_one: "Cerrar chat terminado ({{count}})",
        closeFinishedChats_other: "Cerrar chats terminados ({{count}})",
        closingFinishedChats: "Cerrando chats terminados...",
      },
      toasts: {
        closeFinishedChatsDone: "Chats terminados cerrados ({{count}})",
        closeFinishedChatsFailed: "No se pudieron cerrar algunos chats terminados ({{count}})",
      },
    },
  },
  settings: {
    addons: {
      title: "Complementos",
      trustedTitle: "Código de confianza",
      trustedDescription:
        "Se ejecutan en este equipo y dentro de la app sin aislamiento. Instala solo código en el que confíes.",
      empty: "No hay complementos configurados",
      discoverHint:
        "Explora complementos que añaden un espacio de trabajo o un editor. Ver la lista no instala ni activa código.",
      sourceLabel: "Origen del complemento",
      sourcePlaceholder: "carpeta, URL de Git o paquete npm",
      sourceHint: "Escribe una fuente para instalar.",
      install: "Instalar complemento",
      installing: "Instalando.",
    },
    plugins: {
      types: {
        all: "All",
        tool: "Tool extensions",
        interface: "Interface plugins",
        unknown: "Plugin",
      },
      typeHint:
        "Tool extensions add agent actions. Interface plugins add screens and controls. Both are trusted code.",
      filterLabel: "Type",
      discover: {
        title: "Discover",
        hint: "Browse extensions and community plugins. Listing does not install or enable code.",
      },
      details: {
        action: "Details",
        title: "Plugin details: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} agent actions",
        ownerOnly:
          "Agent actions use Full Access authority. Developer and app-only sessions remain denied.",
        trust: "Installed plugins run trusted code on this computer.",
      },
      states: {
        emptyTool: "No tool extensions installed",
        emptyInterface: "No interface plugins installed",
      },
    },
    aiAgents: {
      agentSoftware: {
        yourAgents: "Tus agentes",
        yourAgentsHint:
          "Los agentes son herramientas de línea de comandos que trabajan con tu código y archivos.",
        browseCatalog: "Explorar catálogo de agentes",
      },
    },
    providers: {
      actions: {
        setUp: "Configurar",
        setUpNamed: "Configurar {{name}}",
      },
      statuses: {
        notCheckedWhileDisabled: "No se comprueba mientras está desactivado",
        unavailable: "No disponible",
        activated: "Activado",
      },
    },
    ambleTools: {
      computerUse: {
        label: "Uso del equipo",
        hint: "Los agentes pueden leer y manejar aplicaciones de escritorio de este equipo. En Windows la lista de aplicaciones no los limita.",
        on: "Activado",
        off: "Desactivado",
        loading: "Comprobando...",
        failed: "No se pudo leer el ajuste. Reinténtalo desde este equipo.",
        unsupportedOs:
          "El uso del equipo requiere macOS {{version}} o posterior. Actualiza este equipo para usarlo.",
        helperMissing:
          "Falta el asistente Open Computer Use incluido en esta instalación. Reinstala o actualiza Amble e inténtalo de nuevo.",
        confirmTitle: "¿Activar el uso del equipo?",
        confirmMessage:
          "Los agentes podrán hacer clic y escribir en aplicaciones de este equipo. Añade solo aplicaciones con las que estés de acuerdo. En Windows un nombre también coincide con títulos de ventana, así que los agentes pueden llegar a aplicaciones que no incluiste, incluido Amble, y entonces responder solicitudes de aprobación.",
        confirmAction: "Activar",
        allowlistLabel: "Aplicaciones permitidas",
        allowlistHint:
          "Un nombre de aplicación por línea. En Windows un nombre también coincide con títulos de ventana, así que puede llegar a otras aplicaciones, incluido Amble.",
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notepad\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "Guardar",
        browse: "Examinar apps",
        browseTitle: "Elegir aplicaciones",
        browseSearch: "Buscar aplicaciones",
        browseLoading: "Buscando aplicaciones instaladas...",
        browseFailed:
          "No se pudieron listar las aplicaciones instaladas. Escribe los nombres en el cuadro.",
        browseEmpty: "Ninguna aplicación coincide con la búsqueda.",
        browseOther: "También en tu lista",
        browseDone: "Listo",
        readOnlyOn: "Activado en este equipo",
        readOnlyOff: "Desactivado en este equipo",
      },
    },
    hostSections: {
      lockedHost: {
        title: "Host bloqueado",
        label: "Permitir tareas remotas del agente con el equipo bloqueado",
        desktopLabel: "Permitir escritorio remoto con el equipo bloqueado",
        desktopHint:
          "Permite que los dispositivos con acceso al escritorio vean y controlen la pantalla de bloqueo cuando macOS lo permita. Sigue siendo necesaria la contraseña del Mac. Mantén Amble abierto y el Mac activo.",
        locked: "El host está bloqueado",
        unlocked: "El host está desbloqueado",
        loading: "Cargando estado del host…",
        enabled: "Activado",
        disabled: "Desactivado",
        failed: "No se pudo contactar con el host.",
      },
      webAccess: {
        title: "Acceso web",
        label: "Acceso web",
        readOnlyOn: "Acceso web permitido",
        readOnlyOff: "Acceso web bloqueado",
        confirmTitle: "¿Desconectar de la web?",
        confirmMessage:
          "Esto detiene el relay y elimina el acceso a este equipo fuera de la red. Los dispositivos emparejados deben estar en la misma red local. Puedes volver a activar el acceso web aquí.",
        confirmAction: "Desconectar",
      },
    },
    general: {
      preview: {
        title: "Preview",
        scope:
          "Close idle previews and stop hosted apps on {{computerName}}. Never disables automatic closure for inactivity.",
        local: "LAN idle time limit",
        localHint: "This computer and direct connections. Default: 2 hours.",
        relay: "Relay idle time limit",
        relayHint: "Connections through Relay. Default: 30 minutes.",
        compatibility: "Viewer compatibility",
        olderViewers:
          "Older viewers may keep their own shorter viewing limit. Host cleanup uses these settings; existing pairings are preserved.",
        never: "Never",
        minutes: "{{count}} minutes",
        hours_one: "{{count}} hour",
        hours_other: "{{count}} hours",
        disconnected: "Connect to {{computerName}} to change its Preview time limits.",
        loading: "Loading Preview time limits…",
        saving: "Saving Preview time limits…",
        updateRequired: "Update Amble on {{computerName}} to change its Preview time limits.",
        ownerRequired:
          "Only people with Full Access to {{computerName}} can change its Preview time limits.",
        saveFailed:
          "Could not save Preview time limits. Check the computer connection and try again. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    host: {
      appearance: {
        icon: {
          label: "Icono",
          accessibilityLabel: "Icono, {{value}}",
          autoSystem: "Automático (según el sistema de este equipo)",
          upload: "Subir tu propio icono…",
          uploadHint: "Un archivo .ico de hasta 1 MB",
          replace: "Reemplazar imagen…",
          remove: "Quitar imagen",
          uploaded: "Icono subido",
          uploading: "Subiendo…",
          errors: {
            HOST_ICON_INVALID: "Elige un único archivo .ico válido. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE: "Elige un archivo .ico de menos de 1 MB. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "No se pudo subir el icono. Inténtalo de nuevo. (HOST_ICON_UPLOAD_FAILED)",
          },
          options: {
            automatic: "Automático (SO)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            laptop: "Portátil",
            monitor: "Escritorio",
            server: "Servidor",
          },
        },
        preview: {
          label: "Vista previa",
        },
      },
      wake: {
        title: "Wake this computer",
        allow: "Allow remote wake",
        sameNetwork: "Must be on the same local network",
        legacy:
          "No access-level rule has been saved. Existing per-device wake permissions still apply. Changing either control replaces them with this computer-wide rule.",
        loading: "Loading wake settings…",
        unavailable: "Wake settings are unavailable. Reconnect and try again.",
        offline: "This computer is offline. Reconnect to change its wake settings.",
        ownerOnly: "Only people with Full Access can change wake settings.",
        saveFailed: "Could not save wake settings. Reconnect and try again. ({{code}})",
        description: "Use another device on the same local network.",
        setup: "Wake setup",
        setupRequired: "Allow this device to wake {{computer}}.",
        setupConnect: "1. Sign in on each device. Connect while the computer is awake.",
        setupPermission:
          "2. In Settings → Overview, someone with Full Access turns on Allow remote wake.",
        setupLegacyPermission:
          "2. Update Amble on the computer, then someone with Full Access turns on Allow remote wake in Settings → Overview.",
        setupHardware:
          "3. Enable Wake-on-LAN in the computer's firmware and network adapter settings.",
        setupRemembered:
          "Setup survives app restarts. Signing out or removing the account clears it.",
        setupSleeping: "The sleeping computer doesn't need to check sign-in.",
      },
      modelOrchestration: {
        saveError: "Unable to save orchestration settings",
        crossHost: {
          sectionTitle: "Dispositivos conectados",
          empty: "Empareja otra computadora para delegar trabajo entre dispositivos",
          approvalRequired: "Needs access",
          coordinatorBadge: "coordinator",
          enable: "Delegar a {{host}}",
          noProviders: "Conecta un proveedor en {{host}} para elegir modelos",
          offlineHint: "{{host}} no está conectado ahora mismo",
          addModel: "Añadir modelo subagente",
          removeModel: "Eliminar subagente {{model}} en {{host}}",
          unavailable: "{{model}} no está en el catálogo de proveedores de {{host}}",
          workspaceOn: "Workspace on {{host}}",
        },
        crossHostTask: {
          open: "Ejecutar una tarea",
          openHint: "Inicia un agente en cada dispositivo seleccionado",
          title: "Ejecutar en varios dispositivos",
          run: "Ejecutar",
          running: "Iniciando...",
          failed: "Falló: {{message}}",
          plannedWork: "Trabajo planificado",
          workerLimit: "Quita modelos de subagentes para respetar el límite de la ejecución",
          resultsTitle: "Resultados",
          resultRefresh: "Actualizar resultados",
          resultStatus: "Estado: {{status}}",
          resultChanges: "Archivos modificados",
          resultNoChanges: "Sin cambios de archivos",
          resultOpen: "Abrir chat",
          resultOffline: "Equipo desconectado: solo estado",
          conflictTitle: "Otro equipo está trabajando aquí",
          conflictRow: "{{host}} tiene {{claims}} reservas activas en este repositorio y rama",
          conflictHint:
            "Continuar puede provocar ediciones superpuestas. Amble nunca fusiona automáticamente.",
          conflictConfirm: "Continuar igualmente",
          problem: {
            "host-not-selected": "dispositivo no seleccionado",
            "host-disconnected": "dispositivo no conectado",
            "empty-prompt": "tarea vacía",
            "missing-model": "sin modelo subagente",
            "missing-workspace": "sin espacio de trabajo seleccionado",
          },
        },
      },
      remoteDesktop: {
        liveStatus: {
          connected: "Conectado",
          offline: "Sin conexión",
        },
        unavailableOffline: "Connect to this host to manage remote desktop",
        unavailableNotInstalled: "Install the remote desktop extension to manage streaming",
        apps: {
          title: "Streamable apps",
          projectsLabel: "Projects",
          projectsHint:
            "Where this app appears in project previews. Streaming access stays the same.",
          allProjects: "All projects",
          selectedProjects: "Selected projects",
          searchProjects: "Search projects",
          noProjects: "No matching projects on this computer.",
          chooseProject: "Choose at least one project, or select All projects.",
          unavailableProjectName: "Unavailable project",
          unavailableProjectHint: "Saved ID {{id}}. Uncheck to remove it.",
          clearProjectSearch: "Clear project search",
          selectedCount_one: "{{count}} selected",
          selectedCount_other: "{{count}} selected",
          scopeLabel: "Projects: {{scope}}",
          scopeOtherProjects: "Other projects only",
          scopeMore_one: "+{{count}} more",
          scopeMore_other: "+{{count}} more",
          scopeUnavailable_one: "{{count}} unavailable project",
          scopeUnavailable_other: "{{count}} unavailable projects",
          empty: "No streamable apps yet. Add an app to stream it.",
          edit: "Edit",
          addTitle: "Add streamable app",
          editTitle: "Edit streamable app",
          kindLabel: "Kind",
          targetLabel: "Target",
          targetHintUnity: "App bundle, launcher, or executable on the host",
          targetHintFile: "File or command target on the host",
          browseAction: "Browse apps",
          labelLabel: "Label",
          save: "Save",
          removeTitle: "Remove streamable app?",
          removeMessage: 'Remove "{{name}}"?',
          removeConfirm: "Remove",
        },
        errors: {
          saveTitle: "Unable to save remote desktop settings",
          connectionBusy:
            "The connection to this computer was reset before the change was saved. Nothing was changed. Wait a moment and try again. Support code: {{code}}",
        },
      },
      daemon: {
        rename: {
          unsupported:
            "La versión de Amble de este equipo no puede cambiar su nombre en la red. Actualiza Amble en ese equipo y vuelve a intentarlo.",
          offlineNote:
            "Nombre cambiado aquí. Este equipo está desconectado, así que su nombre en la red no ha cambiado.",
        },
      },
    },
  },
} as const;

export const frPorted = {
  scheduleForm: {
    makeChanges: "Change the task or cadence to save this schedule.",
    chooseHost: "Choose a computer to create this schedule.",
    chooseProject: "Choose a project to create this schedule.",
    chooseAgent: "Choose an agent to create this schedule.",
    describeTask: "Describe the task to schedule.",
    chooseWorkspace: "Choose an available workspace.",
    chooseModel: "Choose an available model.",
    checkCadence: "Check the schedule cadence.",
    availability: "Your computer must be available when the task runs.",
  },
  idleChatUnload: {
    title: "Décharger les chats inactifs",
    hint: "Libérez de la mémoire sur cet ordinateur en fermant le logiciel d'agent des chats inactifs. Les chats enregistrés reprennent à votre prochain message.",
    off: "Désactivé",
    minutes: "{{count}} min",
    unloaded: "Chat déchargé de la mémoire.",
    retained: "Non déchargé. Le chat est occupé, attend une réponse ou a un travail en cours.",
    failed: "Impossible de décharger ce chat. Réessayez.",
  },
  "Add a task": "Ajouter une tâche",
  "Needs attention": "À vérifier",
  Completed: "Terminées",
  "Remove bot from project": "Retirer le bot du projet",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "L’app enregistrée a été supprimée. Actualisez la liste des apps pour mettre cette vue à jour.",
      forgetAction: "Oublier l’app sur cet appareil",
      forgetTitle: "Oublier {{appName}} sur cet appareil ?",
      forgetMessage:
        "Supprime cette app enregistrée de cet appareil. L’accès à l’ordinateur, les autres apps et les jumelages restent inchangés. Vous pouvez l’ajouter à nouveau avec une invitation.",
      forgetConfirm: "Oublier l’app",
      cancel: "Annuler",
      forgetDenied:
        "Cette app enregistrée ne peut pas être oubliée ici. Actualisez la liste des apps et réessayez.",
      forgetUnavailable: "Mettez Amble à jour pour oublier cette app enregistrée sur cet appareil.",
      forgetStorageFailed:
        "Impossible de supprimer l’app enregistrée. Déverrouillez cet appareil et réessayez.",
      forgetFailed:
        "Impossible de supprimer l’app enregistrée. Actualisez la liste des apps et réessayez.",
    },
  },
  workspaceNotifications: {
    duration15: "Couper pendant 15 minutes",
    duration60: "Couper pendant 1 heure",
    duration120: "Couper pendant 2 heures",
    duration480: "Couper pendant 8 heures",
    duration1440: "Couper pendant 1 jour",
  },
  orchestrate: {
    title: "Orchestrer",
    renderError:
      "Orchestrate could not open. Close this dialog and try again. Your chat is still available.",
    cancel: "Annuler",
    saveAsDefault: "Enregistrer par défaut",
    modeHeading: "Comment cette tâche doit-elle s'exécuter ?",
    changeMode: "Modifier",
    taskLabel: "Tâche",
    attachmentsTravel_one:
      "La pièce jointe de cette conversation ({{count}}) accompagne l'exécution.",
    attachmentsTravel_other:
      "Les pièces jointes de cette conversation ({{count}}) accompagnent l'exécution.",
    attachmentsStayInChat_one:
      "Ce mode utilise le texte de la tâche. La pièce jointe de cette conversation ({{count}}) reste dans la conversation.",
    attachmentsStayInChat_other:
      "Ce mode utilise le texte de la tâche. Les pièces jointes de cette conversation ({{count}}) restent dans la conversation.",
    attachmentsUnsupported_one:
      "Ce mode ne peut pas transporter la pièce jointe de cette conversation ({{count}}). Retirez-la ou utilisez « Sur cet ordinateur ».",
    attachmentsUnsupported_other:
      "Ce mode ne peut pas transporter les pièces jointes de cette conversation ({{count}}). Retirez-les ou utilisez « Sur cet ordinateur ».",
    section: {
      whereItRuns: "Où elle s'exécute",
      models: "Modèles",
    },
    mode: {
      local: {
        title: "Sur cet ordinateur",
        description: "L'agent de cette conversation démarre les assistants ici.",
        unavailableNoChat: "Ouvrez une conversation pour en démarrer les assistants.",
      },
      crossHost: {
        title: "Sur plusieurs ordinateurs",
        description: "Un ordinateur planifie ; les autres exécutent une partie du travail.",
        unavailableNoComputer: "Associez un autre ordinateur pour utiliser cette option.",
      },
      remoteAgent: {
        title: "Agent distant ici",
        description: "Un modèle sur un autre ordinateur travaille sur ce projet.",
      },
    },
    task: {
      local: "Sur quoi l'agent de cette conversation doit-il travailler avec des assistants ?",
      crossHost: "Que le coordinateur doit-il répartir entre les ordinateurs ?",
      remoteAgent: "Sur quoi le modèle distant doit-il travailler dans ce projet ?",
    },
    local: {
      mainAgentLabel: "Agent principal",
      mainAgentHint: "Votre conversation actuelle planifie le travail et démarre les assistants.",
      noModel: "Le modèle utilisé par cette conversation.",
      noChatAgent: "Ouvrez une conversation pour en démarrer les assistants.",
      taskRequired: "Décrivez d'abord la tâche.",
      agentBusy: "Cet agent est occupé. Attendez la fin du tour ou arrêtez-le.",
      nativeCommandHelpers:
        "Les commandes natives utilisent les modèles auxiliaires enregistrés. Restaurez-les, enregistrez ce choix par défaut ou décrivez une tâche.",
      helperModelsHint: "Les assistants démarrent sur cet ordinateur avec ces modèles.",
      noHelperModels:
        "Aucun modèle d'assistant enregistré. L'agent principal choisira les assistants parmi ceux de son propre fournisseur.",
      noProviders: "Aucun fournisseur de cet ordinateur n'est encore prêt.",
      removeHelper: "Retirer le modèle d'assistant {{model}}",
      startHelpers: "Démarrer les assistants",
    },
  },
  remoteAgent: {
    modelFromLabel: "Model from",
    modelFromHint: "The model runs on the other computer; its file tools run here.",
    chooseComputer: "Choose a computer",
    chooseModelHint: "Choose a model",
    noOtherComputer: "No other computer is connected to this one.",
    noUsableComputer: "Turn on model sharing on another computer to use its models.",
    noProject: "Ouvrez d'abord un projet sur cet ordinateur.",
    selectionLimit: "This computer already has the maximum of 32 remote models.",
    selectionSaveFailed: "That model could not be saved on this computer.",
    savingSelection: "Saving the model on this computer…",
    capabilityNote:
      "Can read, edit and create files in this project. Terminal commands aren't available to remote models yet.",
    start: "Start remote agent",
    state: {
      ready: "Sharing models",
      loading: "Checking its models…",
      offline: "Offline · reconnect this computer to use its models",
      unsupported: "Needs an update to share models",
      denied: "Model sharing is turned off on that computer",
      noRunnableModel: "No model on it can start an agent here yet.",
    },
    stateSuffix: {
      ready: "Sharing models",
      loading: "Checking…",
      offline: "Offline",
      unsupported: "Update needed",
      denied: "Sharing off",
    },
    blocked: {
      hostUnsupported: "Update this computer to run a model from another one.",
      hostDisconnected: "Connect to this computer to start a remote agent.",
      noComputer: "Pair another computer to use a model that runs there.",
      noSharing: "Turn on model sharing on the other computer.",
      noTask: "Describe the task first.",
      chooseComputer: "Choose the computer that provides the model.",
      chooseModel: "Choose a model from that computer.",
      modelNotSaved: "Saving that model on this computer. Try again in a moment.",
    },
  },
  message: {
    video: {
      play: "Lire",
      pause: "Pause",
      mute: "Couper le son",
      unmute: "Réactiver le son",
      volume: "Volume",
    },
  },
  workspace: {
    browser: {
      controls: {
        visualControls: "Contrôles visuels",
        visualControlsSurface: "Aperçu du navigateur",
        visualControlsCopied: "Ensemble de modifications visuelles copié",
        visualControlsElementUnavailable:
          "L’aperçu en direct ne peut pas atteindre l’élément sélectionné ici ; l’ensemble de modifications reste exportable uniquement.",
      },
    },
    header: {
      actions: {
        publish: "Publier",
      },
    },
  },
  localApps: {
    open: "Ouvrir l'app",
    start: "Démarrer l'app",
    actionFor: "{{action}} : {{name}}",
    openInStudio: "Ouverte dans Studio",
    unavailableProject: "Ce projet n'est pas disponible sur cet ordinateur pour le moment.",
    empty: "Ce projet n'a pas encore d'app à prévisualiser.",
    setUp: "Configurer les commandes de démarrage",
    nativeNote:
      "Les apps de bureau s'ouvrent dans leurs propres fenêtres. Amble ne peut pas mettre au premier plan une app déjà lancée.",
    showDesktop: "Afficher le bureau et les apps enregistrées",
    backToApps: "Retour aux apps de cet ordinateur",
    status: {
      unavailable: "Indisponible",
      stopped: "Arrêtée",
      running: "En cours dans sa propre fenêtre",
      ready: "Prête",
      checking: "Vérification en cours",
      notReady: "En cours, pas prête",
      private: "Ouvre une vue privée",
    },
    chooseHost: {
      message: "Choisissez un ordinateur à afficher.",
      action: "Choisir un ordinateur",
    },
  },
  sidebar: {
    tooltips: {
      search: "Recherchez des projets, des chats, des réglages et des commandes.",
      library: "Parcourez vos projets et reprenez votre travail.",
      activity: "Consultez le travail qui attend votre réponse ou votre avis.",
      artifacts: "Parcourez les fichiers et autres artefacts enregistrés dans vos chats.",
      "shared-apps": "Ouvrez les apps partagées avec cet appareil.",
      history: "Retrouvez et rouvrez vos anciens chats.",
      schedules: "Planifiez des tâches et gérez le travail récurrent.",
      "new-workspace":
        "Démarrez un chat, un aperçu d’app ou un terminal dans un espace de travail.",
      dots: "Bots : les agents toujours actifs de Amble. Confiez une tâche à un agent : il répartit le travail et le traite automatiquement en arrière-plan.",
      customize: "Gérez les compétences, plugins, intégrations et extensions.",
      sidebarLayout: "Choisissez les éléments de la barre latérale et leur ordre.",
      settings: "Gérez les préférences, comptes et ordinateurs connectés.",
      usage: "Consultez les quotas de votre compte et l’utilisation des fournisseurs.",
      help: "Trouvez de l’aide, des raccourcis clavier et des outils de diagnostic.",
      more: "Accédez aux espaces de travail, au compte, au marketplace et à l’import de chats.",
      addProject: "Créez un projet ou ajoutez un projet existant.",
      toggle: "Affichez ou masquez la barre latérale pour agrandir votre espace de travail.",
      importSession: "Importez un ancien chat d’agent dans Amble.",
      plugin: "Actions et vues proposées par {{name}}.",
    },
    display: {
      workspaceSort: {
        heading: "Trier les espaces de travail",
        manual: "Manuel",
        label: "Libellé",
      },
      grouping: {
        projectLabel: "Dans les projets par libellé",
      },
    },
    host: {
      scope: {
        hint: "Ces réglages s’appliquent à cet ordinateur. Renommer pendant la connexion met aussi à jour le nom vu par les autres appareils ; la couleur et le badge de la barre latérale sont définis sur cet appareil.",
      },
    },
    actions: {
      customize: "Personnaliser la barre latérale",
      collapseSidebar: "Réduire la barre latérale",
      expandSidebar: "Développer la barre latérale",
      more: "Plus d’options",
      navigation: "Navigation principale",
    },
    sections: {
      activity: "Activité",
      sharedApps: "Contenu partagé",
      yourProjects: "Vos projets",
      backToProjects: "Retour à vos projets",
    },
    search: {
      placeholder: "Rechercher n'importe quoi…",
      clear: "Effacer la recherche",
      noResults: "Aucun résultat pour « {{query}} »",
      sections: {
        goTo: "Aller à",
        projects: "Projets",
        chats: "Discussions",
        settings: "Paramètres",
        computers: "Ordinateurs",
      },
    },
    projectGroups: {
      moveToGroup: "Déplacer vers un groupe",
      removeFromGroup: "Retirer du groupe",
      newGroup: "Nouveau groupe",
      rename: "Renommer le groupe",
      ungroup: "Dissocier",
      actions: {
        menu: "Actions du groupe {{name}}",
      },
    },
    chatHostFilter: {
      label: "Ordinateurs",
      all: "Tous les ordinateurs",
    },
    project: {
      attentionCount_one: "{{count}} espace de travail nécessite votre attention",
      attentionCount_other: "{{count}} espaces de travail nécessitent votre attention",
    },
    workspace: {
      actions: {
        agentsNeedingAttention: "Agents nécessitant votre attention",
        openAllRunningChats: "Ouvrir tous les chats en cours",
        closeFinishedChats_one: "Fermer le chat terminé ({{count}})",
        closeFinishedChats_other: "Fermer les chats terminés ({{count}})",
        closingFinishedChats: "Fermeture des chats terminés...",
      },
      toasts: {
        closeFinishedChatsDone: "Chats terminés fermés ({{count}})",
        closeFinishedChatsFailed: "Impossible de fermer certains chats terminés ({{count}})",
      },
    },
  },
  settings: {
    addons: {
      title: "Modules complémentaires",
      trustedTitle: "Code de confiance",
      trustedDescription:
        "Ils s’exécutent sur cet hôte et dans l’application sans isolation. N’installez que du code de confiance.",
      empty: "Aucun module complémentaire configuré",
      discoverHint:
        "Parcourez les modules qui ajoutent un espace de travail ou un éditeur. Afficher la liste n’installe ni n’active de code.",
      sourceLabel: "Source du module",
      sourcePlaceholder: "dossier, URL Git ou paquet npm",
      sourceHint: "Saisissez une source à installer.",
      install: "Installer le module",
      installing: "Installation.",
    },
    plugins: {
      types: {
        all: "All",
        tool: "Tool extensions",
        interface: "Interface plugins",
        unknown: "Plugin",
      },
      typeHint:
        "Tool extensions add agent actions. Interface plugins add screens and controls. Both are trusted code.",
      filterLabel: "Type",
      discover: {
        title: "Discover",
        hint: "Browse extensions and community plugins. Listing does not install or enable code.",
      },
      details: {
        action: "Details",
        title: "Plugin details: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} agent actions",
        ownerOnly:
          "Agent actions use Full Access authority. Developer and app-only sessions remain denied.",
        trust: "Installed plugins run trusted code on this computer.",
      },
      states: {
        emptyTool: "No tool extensions installed",
        emptyInterface: "No interface plugins installed",
      },
    },
    aiAgents: {
      agentSoftware: {
        yourAgents: "Vos agents",
        yourAgentsHint:
          "Les agents sont des outils en ligne de commande qui travaillent sur votre code et vos fichiers.",
        browseCatalog: "Parcourir le catalogue d'agents",
      },
    },
    providers: {
      actions: {
        setUp: "Configurer",
        setUpNamed: "Configurer {{name}}",
      },
      statuses: {
        notCheckedWhileDisabled: "Non vérifié lorsque désactivé",
        unavailable: "Indisponible",
        activated: "Activé",
      },
    },
    ambleTools: {
      computerUse: {
        label: "Utilisation de l’ordinateur",
        hint: "Les agents peuvent lire et piloter des applications de bureau sur cet ordinateur. Sous Windows, la liste des applications ne les limite pas.",
        on: "Activé",
        off: "Désactivé",
        loading: "Vérification...",
        failed: "Impossible de lire le réglage. Réessayez depuis cet ordinateur.",
        unsupportedOs:
          "L’utilisation de l’ordinateur nécessite macOS {{version}} ou une version ultérieure. Mettez à jour cet ordinateur pour l’utiliser.",
        helperMissing:
          "L’assistant Open Computer Use fourni manque dans cette installation. Réinstallez ou mettez à jour Amble, puis réessayez.",
        confirmTitle: "Activer l’utilisation de l’ordinateur ?",
        confirmMessage:
          "Les agents pourront cliquer et écrire dans des applications de cet ordinateur. N’ajoutez que des applications qui vous conviennent. Sous Windows, un nom correspond aussi aux titres de fenêtre : les agents peuvent donc atteindre des applications non listées, dont Amble, puis répondre aux demandes d’approbation.",
        confirmAction: "Activer",
        allowlistLabel: "Applications autorisées",
        allowlistHint:
          "Un nom d’application par ligne. Sous Windows, un nom correspond aussi aux titres de fenêtre et peut donc atteindre d’autres applications, dont Amble.",
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notepad\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "Enregistrer",
        browse: "Parcourir les apps",
        browseTitle: "Choisir des applications",
        browseSearch: "Rechercher des applications",
        browseLoading: "Recherche des applications installées...",
        browseFailed:
          "Impossible de lister les applications installées. Saisissez plutôt les noms dans la zone.",
        browseEmpty: "Aucune application ne correspond à cette recherche.",
        browseOther: "Aussi dans votre liste",
        browseDone: "Terminé",
        readOnlyOn: "Activé sur cet ordinateur",
        readOnlyOff: "Désactivé sur cet ordinateur",
      },
    },
    hostSections: {
      lockedHost: {
        title: "Hôte verrouillé",
        label: "Autoriser les tâches distantes des agents pendant le verrouillage",
        desktopLabel: "Autoriser le bureau à distance pendant le verrouillage",
        desktopHint:
          "Les appareils autorisés à accéder au bureau peuvent voir et contrôler l’écran verrouillé si macOS le permet. Le mot de passe du Mac reste nécessaire. Gardez Amble ouvert et le Mac éveillé.",
        locked: "L’hôte est verrouillé",
        unlocked: "L’hôte est déverrouillé",
        loading: "Chargement de l’état de l’hôte…",
        enabled: "Activé",
        disabled: "Désactivé",
        failed: "Impossible de joindre l’hôte.",
      },
      webAccess: {
        title: "Accès web",
        label: "Accès web",
        readOnlyOn: "Accès web autorisé",
        readOnlyOff: "Accès web bloqué",
        confirmTitle: "Se déconnecter du web ?",
        confirmMessage:
          "Cela arrête le relais et supprime l’accès à cet ordinateur hors réseau. Les appareils appairés doivent être sur le même réseau local. Vous pouvez réactiver l’accès web ici.",
        confirmAction: "Se déconnecter",
      },
    },
    general: {
      preview: {
        title: "Preview",
        scope:
          "Close idle previews and stop hosted apps on {{computerName}}. Never disables automatic closure for inactivity.",
        local: "LAN idle time limit",
        localHint: "This computer and direct connections. Default: 2 hours.",
        relay: "Relay idle time limit",
        relayHint: "Connections through Relay. Default: 30 minutes.",
        compatibility: "Viewer compatibility",
        olderViewers:
          "Older viewers may keep their own shorter viewing limit. Host cleanup uses these settings; existing pairings are preserved.",
        never: "Never",
        minutes: "{{count}} minutes",
        hours_one: "{{count}} hour",
        hours_other: "{{count}} hours",
        disconnected: "Connect to {{computerName}} to change its Preview time limits.",
        loading: "Loading Preview time limits…",
        saving: "Saving Preview time limits…",
        updateRequired: "Update Amble on {{computerName}} to change its Preview time limits.",
        ownerRequired:
          "Only people with Full Access to {{computerName}} can change its Preview time limits.",
        saveFailed:
          "Could not save Preview time limits. Check the computer connection and try again. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    host: {
      appearance: {
        icon: {
          label: "Icône",
          accessibilityLabel: "Icône, {{value}}",
          autoSystem: "Auto (selon le système de cet ordinateur)",
          upload: "Importer votre icône…",
          uploadHint: "Un fichier .ico de 1 Mo maximum",
          replace: "Remplacer l’image…",
          remove: "Supprimer l’image",
          uploaded: "Icône importée",
          uploading: "Importation…",
          errors: {
            HOST_ICON_INVALID: "Choisissez un seul fichier .ico valide. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE:
              "Choisissez un fichier .ico de moins de 1 Mo. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "Impossible d’importer l’icône. Réessayez. (HOST_ICON_UPLOAD_FAILED)",
          },
          options: {
            automatic: "Automatique (OS)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            laptop: "Portable",
            monitor: "Ordinateur de bureau",
            server: "Serveur",
          },
        },
        preview: {
          label: "Aperçu",
        },
      },
      wake: {
        title: "Wake this computer",
        allow: "Allow remote wake",
        sameNetwork: "Must be on the same local network",
        legacy:
          "No access-level rule has been saved. Existing per-device wake permissions still apply. Changing either control replaces them with this computer-wide rule.",
        loading: "Loading wake settings…",
        unavailable: "Wake settings are unavailable. Reconnect and try again.",
        offline: "This computer is offline. Reconnect to change its wake settings.",
        ownerOnly: "Only people with Full Access can change wake settings.",
        saveFailed: "Could not save wake settings. Reconnect and try again. ({{code}})",
        description: "Use another device on the same local network.",
        setup: "Wake setup",
        setupRequired: "Allow this device to wake {{computer}}.",
        setupConnect: "1. Sign in on each device. Connect while the computer is awake.",
        setupPermission:
          "2. In Settings → Overview, someone with Full Access turns on Allow remote wake.",
        setupLegacyPermission:
          "2. Update Amble on the computer, then someone with Full Access turns on Allow remote wake in Settings → Overview.",
        setupHardware:
          "3. Enable Wake-on-LAN in the computer's firmware and network adapter settings.",
        setupRemembered:
          "Setup survives app restarts. Signing out or removing the account clears it.",
        setupSleeping: "The sleeping computer doesn't need to check sign-in.",
      },
      modelOrchestration: {
        saveError: "Unable to save orchestration settings",
        crossHost: {
          sectionTitle: "Appareils connectés",
          empty: "Associez un autre ordinateur pour déléguer le travail entre appareils",
          approvalRequired: "Needs access",
          coordinatorBadge: "coordinator",
          enable: "Déléguer à {{host}}",
          noProviders: "Connectez un fournisseur sur {{host}} pour choisir des modèles",
          offlineHint: "{{host}} n'est pas connecté pour le moment",
          addModel: "Ajouter un modèle sous-agent",
          removeModel: "Supprimer le sous-agent {{model}} sur {{host}}",
          unavailable: "{{model}} n'est pas dans le catalogue de fournisseurs de {{host}}",
          workspaceOn: "Workspace on {{host}}",
        },
        crossHostTask: {
          open: "Exécuter une tâche",
          openHint: "Démarrez un agent sur chaque appareil sélectionné",
          title: "Exécuter sur plusieurs appareils",
          run: "Exécuter",
          running: "Démarrage...",
          failed: "Échec : {{message}}",
          plannedWork: "Travail planifié",
          workerLimit: "Retirez des modèles de sous-agents pour respecter la limite d’exécution",
          resultsTitle: "Résultats",
          resultRefresh: "Actualiser les résultats",
          resultStatus: "Statut : {{status}}",
          resultChanges: "Fichiers modifiés",
          resultNoChanges: "Aucun fichier modifié",
          resultOpen: "Ouvrir le chat",
          resultOffline: "Appareil hors ligne — statut uniquement",
          conflictTitle: "Un autre appareil travaille ici",
          conflictRow:
            "{{host}} détient {{claims}} réservations actives sur ce dépôt et cette branche",
          conflictHint:
            "Continuer peut provoquer des modifications qui se chevauchent. Amble ne fusionne jamais automatiquement.",
          conflictConfirm: "Continuer quand même",
          problem: {
            "host-not-selected": "appareil non sélectionné",
            "host-disconnected": "appareil non connecté",
            "empty-prompt": "tâche vide",
            "missing-model": "aucun modèle sous-agent",
            "missing-workspace": "aucun espace de travail sélectionné",
          },
        },
      },
      remoteDesktop: {
        liveStatus: {
          connected: "Connecté",
          offline: "Hors ligne",
        },
        unavailableOffline: "Connect to this host to manage remote desktop",
        unavailableNotInstalled: "Install the remote desktop extension to manage streaming",
        apps: {
          title: "Streamable apps",
          projectsLabel: "Projects",
          projectsHint:
            "Where this app appears in project previews. Streaming access stays the same.",
          allProjects: "All projects",
          selectedProjects: "Selected projects",
          searchProjects: "Search projects",
          noProjects: "No matching projects on this computer.",
          chooseProject: "Choose at least one project, or select All projects.",
          unavailableProjectName: "Unavailable project",
          unavailableProjectHint: "Saved ID {{id}}. Uncheck to remove it.",
          clearProjectSearch: "Clear project search",
          selectedCount_one: "{{count}} selected",
          selectedCount_other: "{{count}} selected",
          scopeLabel: "Projects: {{scope}}",
          scopeOtherProjects: "Other projects only",
          scopeMore_one: "+{{count}} more",
          scopeMore_other: "+{{count}} more",
          scopeUnavailable_one: "{{count}} unavailable project",
          scopeUnavailable_other: "{{count}} unavailable projects",
          empty: "No streamable apps yet. Add an app to stream it.",
          edit: "Edit",
          addTitle: "Add streamable app",
          editTitle: "Edit streamable app",
          kindLabel: "Kind",
          targetLabel: "Target",
          targetHintUnity: "App bundle, launcher, or executable on the host",
          targetHintFile: "File or command target on the host",
          browseAction: "Browse apps",
          labelLabel: "Label",
          save: "Save",
          removeTitle: "Remove streamable app?",
          removeMessage: 'Remove "{{name}}"?',
          removeConfirm: "Remove",
        },
        errors: {
          saveTitle: "Unable to save remote desktop settings",
          connectionBusy:
            "The connection to this computer was reset before the change was saved. Nothing was changed. Wait a moment and try again. Support code: {{code}}",
        },
      },
      daemon: {
        rename: {
          unsupported:
            "La version de Amble de cet ordinateur ne peut pas le renommer sur le réseau. Mettez à jour Amble sur cet ordinateur, puis réessayez.",
          offlineNote:
            "Renommé ici. Cet ordinateur est hors ligne, son nom sur le réseau n'a donc pas été modifié.",
        },
      },
    },
  },
} as const;

export const jaPorted = {
  scheduleForm: {
    makeChanges: "Change the task or cadence to save this schedule.",
    chooseHost: "Choose a computer to create this schedule.",
    chooseProject: "Choose a project to create this schedule.",
    chooseAgent: "Choose an agent to create this schedule.",
    describeTask: "Describe the task to schedule.",
    chooseWorkspace: "Choose an available workspace.",
    chooseModel: "Choose an available model.",
    checkCadence: "Check the schedule cadence.",
    availability: "Your computer must be available when the task runs.",
  },
  idleChatUnload: {
    title: "アイドル状態のチャットをアンロード",
    hint: "アイドル状態のチャットのエージェントソフトを閉じて、このコンピューターのメモリを解放します。保存済みのチャットは次のメッセージで再開します。",
    off: "オフ",
    minutes: "{{count}}分",
    unloaded: "チャットをメモリからアンロードしました。",
    retained: "アンロードしませんでした。チャットは実行中、入力待ち、または作業中です。",
    failed: "このチャットをアンロードできませんでした。もう一度お試しください。",
  },
  "Add a task": "タスクを追加",
  "Needs attention": "要確認",
  Completed: "完了",
  "Remove bot from project": "プロジェクトからボットを外す",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "保存済みアプリを削除しました。この表示を更新するには、アプリ一覧を更新してください。",
      forgetAction: "このデバイスからアプリを削除",
      forgetTitle: "このデバイスから{{appName}}を削除しますか？",
      forgetMessage:
        "このデバイスから保存済みアプリを削除します。ホストへのアクセス、他のアプリ、コンピューターのペアリングは変わりません。招待を使って再び追加できます。",
      forgetConfirm: "アプリを削除",
      cancel: "キャンセル",
      forgetDenied:
        "ここではこの保存済みアプリを削除できません。アプリ一覧を更新して、もう一度お試しください。",
      forgetUnavailable: "このデバイスから保存済みアプリを削除するには、Ambleを更新してください。",
      forgetStorageFailed:
        "保存済みアプリを削除できませんでした。このデバイスのロックを解除して、もう一度お試しください。",
      forgetFailed:
        "保存済みアプリを削除できませんでした。アプリ一覧を更新して、もう一度お試しください。",
    },
  },
  workspaceNotifications: {
    duration15: "15 分ミュート",
    duration60: "1 時間ミュート",
    duration120: "2 時間ミュート",
    duration480: "8 時間ミュート",
    duration1440: "1 日ミュート",
  },
  orchestrate: {
    title: "オーケストレーション",
    renderError:
      "Orchestrate could not open. Close this dialog and try again. Your chat is still available.",
    cancel: "キャンセル",
    saveAsDefault: "既定として保存",
    modeHeading: "この処理をどう実行しますか？",
    changeMode: "変更",
    taskLabel: "タスク",
    attachmentsTravel_one: "この会話の添付 {{count}} 件は実行と一緒に処理されます。",
    attachmentsTravel_other: "この会話の添付 {{count}} 件は実行と一緒に処理されます。",
    attachmentsStayInChat_one:
      "このモードはタスクのテキストを使います。この会話の添付 {{count}} 件は会話内に残ります。",
    attachmentsStayInChat_other:
      "このモードはタスクのテキストを使います。この会話の添付 {{count}} 件は会話内に残ります。",
    attachmentsUnsupported_one:
      "このモードはこの会話の添付 {{count}} 件を持ち運べません。削除するか「このコンピューターで」を使ってください。",
    attachmentsUnsupported_other:
      "このモードはこの会話の添付 {{count}} 件を持ち運べません。削除するか「このコンピューターで」を使ってください。",
    section: {
      whereItRuns: "実行場所",
      models: "モデル",
    },
    mode: {
      local: {
        title: "このコンピューターで",
        description: "この会話のエージェントがヘルパーをここで開始します。",
        unavailableNoChat: "会話を開くと、そこからヘルパーを開始できます。",
      },
      crossHost: {
        title: "複数のコンピューターで",
        description: "1 台が計画し、他のコンピューターが一部を担当します。",
        unavailableNoComputer: "このモードを使うには、別のコンピューターをペアリングしてください。",
      },
      remoteAgent: {
        title: "遠隔エージェント",
        description: "別のコンピューターのモデルがこのプロジェクトで作業します。",
      },
    },
    task: {
      local: "ヘルパーと一緒に、この会話のエージェントに何を作らせますか？",
      crossHost: "コーディネーターはコンピューター間で何を分けますか？",
      remoteAgent: "遠隔モデルはこのプロジェクトで何をする必要がありますか？",
    },
    local: {
      mainAgentLabel: "メインエージェント",
      mainAgentHint: "現在の会話が作業を計画し、ヘルパーを開始します。",
      noModel: "この会話が使っているモデルです。",
      noChatAgent: "会話を開くと、そこからヘルパーを開始できます。",
      taskRequired: "まずタスクを説明してください。",
      agentBusy: "このエージェントは実行中です。ターンの終了を待つか、停止してください。",
      nativeCommandHelpers:
        "ネイティブコマンドは保存済みの補助モデルを使用します。そのモデルに戻すか、この選択を既定として保存するか、タスクを説明してください。",
      helperModelsHint: "ヘルパーはこのコンピューターでこれらのモデルを使って開始します。",
      noHelperModels:
        "保存されたヘルパーモデルはありません。メインエージェントが自身のプロバイダーから選びます。",
      noProviders: "このコンピューターで準備できたプロバイダーはまだありません。",
      removeHelper: "ヘルパーモデル {{model}} を削除",
      startHelpers: "ヘルパーを開始",
    },
  },
  remoteAgent: {
    modelFromLabel: "Model from",
    modelFromHint: "The model runs on the other computer; its file tools run here.",
    chooseComputer: "Choose a computer",
    chooseModelHint: "Choose a model",
    noOtherComputer: "No other computer is connected to this one.",
    noUsableComputer: "Turn on model sharing on another computer to use its models.",
    noProject: "まずこのコンピューターでプロジェクトを開いてください。",
    selectionLimit: "This computer already has the maximum of 32 remote models.",
    selectionSaveFailed: "That model could not be saved on this computer.",
    savingSelection: "Saving the model on this computer…",
    capabilityNote:
      "Can read, edit and create files in this project. Terminal commands aren't available to remote models yet.",
    start: "Start remote agent",
    state: {
      ready: "Sharing models",
      loading: "Checking its models…",
      offline: "Offline · reconnect this computer to use its models",
      unsupported: "Needs an update to share models",
      denied: "Model sharing is turned off on that computer",
      noRunnableModel: "No model on it can start an agent here yet.",
    },
    stateSuffix: {
      ready: "Sharing models",
      loading: "Checking…",
      offline: "Offline",
      unsupported: "Update needed",
      denied: "Sharing off",
    },
    blocked: {
      hostUnsupported: "Update this computer to run a model from another one.",
      hostDisconnected: "Connect to this computer to start a remote agent.",
      noComputer: "Pair another computer to use a model that runs there.",
      noSharing: "Turn on model sharing on the other computer.",
      noTask: "Describe the task first.",
      chooseComputer: "Choose the computer that provides the model.",
      chooseModel: "Choose a model from that computer.",
      modelNotSaved: "Saving that model on this computer. Try again in a moment.",
    },
  },
  message: {
    video: {
      play: "再生",
      pause: "一時停止",
      mute: "ミュート",
      unmute: "ミュート解除",
      volume: "音量",
    },
  },
  workspace: {
    browser: {
      controls: {
        visualControls: "ビジュアルコントロール",
        visualControlsSurface: "ブラウザプレビュー",
        visualControlsCopied: "ビジュアル変更セットをコピーしました",
        visualControlsElementUnavailable:
          "ここではライブプレビューから選択した要素にアクセスできないため、変更セットはエクスポート専用になります。",
      },
    },
    header: {
      actions: {
        publish: "公開",
      },
    },
  },
  localApps: {
    open: "アプリを開く",
    start: "アプリを起動",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Studio で開いています",
    unavailableProject: "このプロジェクトは現在このコンピューターで利用できません。",
    empty: "このプロジェクトにはプレビューできるアプリがまだありません。",
    setUp: "起動コマンドを設定",
    nativeNote:
      "デスクトップアプリは専用のウィンドウで開きます。Amble は実行中のアプリを前面に表示できません。",
    showDesktop: "デスクトップと保存済みアプリを表示",
    backToApps: "このコンピューターのアプリに戻る",
    status: {
      unavailable: "利用できません",
      stopped: "停止中",
      running: "専用ウィンドウで実行中",
      ready: "準備完了",
      checking: "準備状況を確認中",
      notReady: "実行中、未準備",
      private: "非公開ビューで開きます",
    },
    chooseHost: {
      message: "表示するコンピューターを選択してください。",
      action: "コンピューターを選択",
    },
  },
  sidebar: {
    tooltips: {
      search: "プロジェクト、チャット、設定、コマンドを検索します。",
      library: "プロジェクトを閲覧し、作業を再開します。",
      activity: "入力が必要な作業やレビュー待ちの作業を確認します。",
      artifacts: "チャットに保存されたファイルやその他の成果物を閲覧します。",
      "shared-apps": "このデバイスに共有されたアプリを開きます。",
      history: "過去のチャットを検索して開き直します。",
      schedules: "タスクを予約し、定期的な作業を管理します。",
      "new-workspace": "ワークスペースでチャット、アプリのプレビュー、ターミナルを開始します。",
      dots: "Bots：Amble の常時稼働エージェント。エージェントにタスクを任せると、作業を分割してバックグラウンドで自動的に処理します。",
      customize: "スキル、プラグイン、連携、拡張機能を管理します。",
      sidebarLayout: "サイドバーに表示する項目と順序を選びます。",
      settings: "環境設定、アカウント、接続済みコンピューターを管理します。",
      usage: "アカウントの利用枠とプロバイダーの使用状況を確認します。",
      help: "ヘルプ、キーボードショートカット、診断ツールを確認します。",
      more: "ワークスペース、アカウント、マーケットプレイス、チャットのインポートを開きます。",
      addProject: "プロジェクトを作成するか、既存のプロジェクトを追加します。",
      toggle: "サイドバーを表示または非表示にして作業領域を調整します。",
      importSession: "過去のエージェントのチャットをAmbleに取り込みます。",
      plugin: "{{name}}が提供する操作とビューです。",
    },
    display: {
      workspaceSort: {
        heading: "ワークスペースの並び順",
        manual: "手動",
        label: "ラベル",
      },
      grouping: {
        projectLabel: "プロジェクト内でラベル別",
      },
    },
    host: {
      scope: {
        hint: "これらの設定はこのコンピューターに適用されます。接続中に名前を変更すると、他のデバイスに表示される名前も更新されます。色とサイドバーバッジはこのデバイスで設定します。",
      },
    },
    actions: {
      customize: "サイドバーをカスタマイズ",
      collapseSidebar: "サイドバーを折りたたむ",
      expandSidebar: "サイドバーを展開",
      more: "その他のオプション",
      navigation: "メインナビゲーション",
    },
    sections: {
      activity: "アクティビティ",
      sharedApps: "共有コンテンツ",
      yourProjects: "あなたのプロジェクト",
      backToProjects: "プロジェクトに戻る",
    },
    search: {
      placeholder: "何でも検索…",
      clear: "検索をクリア",
      noResults: "「{{query}}」に一致するものはありません",
      sections: {
        goTo: "移動",
        projects: "プロジェクト",
        chats: "チャット",
        settings: "設定",
        computers: "コンピューター",
      },
    },
    projectGroups: {
      moveToGroup: "グループに移動",
      removeFromGroup: "グループから削除",
      newGroup: "新しいグループ",
      rename: "グループ名を変更",
      ungroup: "グループを解除",
      actions: {
        menu: "{{name}} のグループ操作",
      },
    },
    chatHostFilter: {
      label: "コンピューター",
      all: "すべてのコンピューター",
    },
    project: {
      attentionCount_one: "{{count}} 件のワークスペースが対応を待っています",
      attentionCount_other: "{{count}} 件のワークスペースが対応を待っています",
    },
    workspace: {
      actions: {
        agentsNeedingAttention: "対応が必要なエージェント",
        openAllRunningChats: "実行中のチャットをすべて開く",
        closeFinishedChats_one: "完了したチャットを閉じる ({{count}})",
        closeFinishedChats_other: "完了したチャットを閉じる ({{count}})",
        closingFinishedChats: "完了したチャットを閉じています...",
      },
      toasts: {
        closeFinishedChatsDone: "完了したチャットを閉じました ({{count}})",
        closeFinishedChatsFailed: "一部の完了したチャットを閉じられませんでした ({{count}})",
      },
    },
  },
  settings: {
    addons: {
      title: "アドオン",
      trustedTitle: "信頼済みコード",
      trustedDescription:
        "このホストとアプリ内でサンドボックスなしで実行されます。信頼できるコードだけをインストールしてください。",
      empty: "アドオンが設定されていません",
      discoverHint:
        "ワークスペースやエディターを追加するアドオンを閲覧できます。一覧表示はインストールや有効化を行いません。",
      sourceLabel: "アドオンのソース",
      sourcePlaceholder: "フォルダー、Git URL、npm パッケージ",
      sourceHint: "インストールするソースを入力してください。",
      install: "アドオンをインストール",
      installing: "インストール中。",
    },
    plugins: {
      types: {
        all: "All",
        tool: "Tool extensions",
        interface: "Interface plugins",
        unknown: "Plugin",
      },
      typeHint:
        "Tool extensions add agent actions. Interface plugins add screens and controls. Both are trusted code.",
      filterLabel: "Type",
      discover: {
        title: "Discover",
        hint: "Browse extensions and community plugins. Listing does not install or enable code.",
      },
      details: {
        action: "Details",
        title: "Plugin details: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} agent actions",
        ownerOnly:
          "Agent actions use Full Access authority. Developer and app-only sessions remain denied.",
        trust: "Installed plugins run trusted code on this computer.",
      },
      states: {
        emptyTool: "No tool extensions installed",
        emptyInterface: "No interface plugins installed",
      },
    },
    aiAgents: {
      agentSoftware: {
        yourAgents: "あなたのエージェント",
        yourAgentsHint: "エージェントはコードとファイルを扱うコマンドラインツールです。",
        browseCatalog: "エージェントカタログを見る",
      },
    },
    providers: {
      actions: {
        setUp: "セットアップ",
        setUpNamed: "{{name}} をセットアップ",
      },
      statuses: {
        notCheckedWhileDisabled: "無効中は確認されません",
        unavailable: "利用不可",
        activated: "有効",
      },
    },
    ambleTools: {
      computerUse: {
        label: "コンピューター操作",
        hint: "エージェントはこのコンピューターのデスクトップアプリを読み取り、操作できます。Windowsではアプリの一覧はエージェントを制限しません。",
        on: "オン",
        off: "オフ",
        loading: "確認中...",
        failed: "設定を読み取れませんでした。このコンピューターから再試行してください。",
        unsupportedOs:
          "コンピューター操作には macOS {{version}} 以降が必要です。このコンピューターを更新してから使用してください。",
        helperMissing:
          "このインストールには同梱の Open Computer Use ヘルパーがありません。Amble を再インストールするか更新してから再試行してください。",
        confirmTitle: "コンピューター操作をオンにしますか？",
        confirmMessage:
          "エージェントはこのコンピューターのアプリをクリックしたり入力したりできるようになります。操作させてもよいアプリだけを追加してください。Windowsでは名前がウィンドウのタイトルにも一致するため、エージェントはAmbleを含む未登録のアプリに到達でき、承認の要求にも回答できるようになります。",
        confirmAction: "オンにする",
        allowlistLabel: "許可するアプリ",
        allowlistHint:
          "1行に1つのアプリ名。Windowsでは名前がウィンドウのタイトルにも一致するため、Ambleを含む他のアプリに到達することがあります。",
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notepad\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "保存",
        browse: "アプリを参照",
        browseTitle: "アプリを選択",
        browseSearch: "アプリを検索",
        browseLoading: "インストール済みのアプリを検索しています...",
        browseFailed:
          "インストール済みのアプリを一覧できませんでした。代わりに入力欄に名前を入力してください。",
        browseEmpty: "検索に一致するアプリはありません。",
        browseOther: "リストにあるその他のアプリ",
        browseDone: "完了",
        readOnlyOn: "このコンピューターでオン",
        readOnlyOff: "このコンピューターでオフ",
      },
    },
    hostSections: {
      lockedHost: {
        title: "ロック中のホスト",
        label: "ロック中のリモートエージェント操作を許可",
        desktopLabel: "ロック中のリモートデスクトップを許可",
        desktopHint:
          "macOS が許可する場合、デスクトップへのアクセス権を持つデバイスがロック画面を表示・操作できます。Mac のパスワードは引き続き必要です。Amble を起動したままにし、Mac がスリープしないようにしてください。",
        locked: "ホストは現在ロック中です",
        unlocked: "ホストは現在ロック解除されています",
        loading: "ホストの状態を読み込み中…",
        enabled: "有効",
        disabled: "無効",
        failed: "ホストに接続できません。",
      },
      webAccess: {
        title: "ウェブアクセス",
        label: "ウェブアクセス",
        readOnlyOn: "ウェブアクセス許可",
        readOnlyOff: "ウェブアクセスブロック",
        confirmTitle: "ウェブから切断しますか？",
        confirmMessage:
          "リレーを停止し、このコンピューターへのネットワーク外からのアクセスを削除します。ペアリング済みのデバイスは同じローカルネットワーク上にある必要があります。ここでウェブアクセスを再び有効にできます。",
        confirmAction: "切断",
      },
    },
    general: {
      preview: {
        title: "Preview",
        scope:
          "Close idle previews and stop hosted apps on {{computerName}}. Never disables automatic closure for inactivity.",
        local: "LAN idle time limit",
        localHint: "This computer and direct connections. Default: 2 hours.",
        relay: "Relay idle time limit",
        relayHint: "Connections through Relay. Default: 30 minutes.",
        compatibility: "Viewer compatibility",
        olderViewers:
          "Older viewers may keep their own shorter viewing limit. Host cleanup uses these settings; existing pairings are preserved.",
        never: "Never",
        minutes: "{{count}} minutes",
        hours_one: "{{count}} hour",
        hours_other: "{{count}} hours",
        disconnected: "Connect to {{computerName}} to change its Preview time limits.",
        loading: "Loading Preview time limits…",
        saving: "Saving Preview time limits…",
        updateRequired: "Update Amble on {{computerName}} to change its Preview time limits.",
        ownerRequired:
          "Only people with Full Access to {{computerName}} can change its Preview time limits.",
        saveFailed:
          "Could not save Preview time limits. Check the computer connection and try again. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    host: {
      appearance: {
        icon: {
          label: "アイコン",
          accessibilityLabel: "アイコン、{{value}}",
          autoSystem: "自動（このコンピューターのシステムに合わせる）",
          upload: "独自のアイコンをアップロード…",
          uploadHint: ".icoファイル1つ（1 MBまで）",
          replace: "画像を置き換える…",
          remove: "画像を削除",
          uploaded: "アップロードしたアイコン",
          uploading: "アップロード中…",
          errors: {
            HOST_ICON_INVALID: "有効な.icoファイルを1つ選択してください。 (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE: "1 MB未満の.icoファイルを選択してください。 (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "アイコンをアップロードできませんでした。再試行してください。 (HOST_ICON_UPLOAD_FAILED)",
          },
          options: {
            automatic: "自動（OS）",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            laptop: "ノートパソコン",
            monitor: "デスクトップ",
            server: "サーバー",
          },
        },
        preview: {
          label: "プレビュー",
        },
      },
      wake: {
        title: "Wake this computer",
        allow: "Allow remote wake",
        sameNetwork: "Must be on the same local network",
        legacy:
          "No access-level rule has been saved. Existing per-device wake permissions still apply. Changing either control replaces them with this computer-wide rule.",
        loading: "Loading wake settings…",
        unavailable: "Wake settings are unavailable. Reconnect and try again.",
        offline: "This computer is offline. Reconnect to change its wake settings.",
        ownerOnly: "Only people with Full Access can change wake settings.",
        saveFailed: "Could not save wake settings. Reconnect and try again. ({{code}})",
        description: "Use another device on the same local network.",
        setup: "Wake setup",
        setupRequired: "Allow this device to wake {{computer}}.",
        setupConnect: "1. Sign in on each device. Connect while the computer is awake.",
        setupPermission:
          "2. In Settings → Overview, someone with Full Access turns on Allow remote wake.",
        setupLegacyPermission:
          "2. Update Amble on the computer, then someone with Full Access turns on Allow remote wake in Settings → Overview.",
        setupHardware:
          "3. Enable Wake-on-LAN in the computer's firmware and network adapter settings.",
        setupRemembered:
          "Setup survives app restarts. Signing out or removing the account clears it.",
        setupSleeping: "The sleeping computer doesn't need to check sign-in.",
      },
      modelOrchestration: {
        saveError: "Unable to save orchestration settings",
        crossHost: {
          sectionTitle: "接続中のデバイス",
          empty: "別のコンピューターをペアリングするとデバイス間で作業を委任できます",
          approvalRequired: "Needs access",
          coordinatorBadge: "coordinator",
          enable: "{{host}} に委任",
          noProviders: "モデルを選ぶには {{host}} でプロバイダーを接続してください",
          offlineHint: "{{host}} は現在接続されていません",
          addModel: "サブエージェントモデルを追加",
          removeModel: "{{host}} のサブエージェント {{model}} を削除",
          unavailable: "{{model}} は {{host}} のプロバイダーカタログにありません",
          workspaceOn: "Workspace on {{host}}",
        },
        crossHostTask: {
          open: "タスクを実行",
          openHint: "選択した各デバイスでエージェントを起動します",
          title: "複数デバイスで実行",
          run: "実行",
          running: "開始中...",
          failed: "失敗: {{message}}",
          plannedWork: "計画された作業",
          workerLimit: "実行上限を超えないように、サブエージェントのモデルを減らしてください",
          resultsTitle: "結果",
          resultRefresh: "結果を更新",
          resultStatus: "ステータス: {{status}}",
          resultChanges: "変更されたファイル",
          resultNoChanges: "ファイルの変更はありません",
          resultOpen: "チャットを開く",
          resultOffline: "デバイスはオフライン — ステータスのみ",
          conflictTitle: "別のデバイスがここで作業しています",
          conflictRow:
            "{{host}} がこのリポジトリとブランチに {{claims}} 件の有効なクレームを保持しています",
          conflictHint: "続行すると編集が重複する可能性があります。Amble は自動でマージしません。",
          conflictConfirm: "それでも続行",
          problem: {
            "host-not-selected": "デバイスが選択されていません",
            "host-disconnected": "デバイスが接続されていません",
            "empty-prompt": "タスクが空です",
            "missing-model": "サブエージェントモデルがありません",
            "missing-workspace": "ワークスペースが選択されていません",
          },
        },
      },
      remoteDesktop: {
        liveStatus: {
          connected: "接続済み",
          offline: "オフライン",
        },
        unavailableOffline: "Connect to this host to manage remote desktop",
        unavailableNotInstalled: "Install the remote desktop extension to manage streaming",
        apps: {
          title: "Streamable apps",
          projectsLabel: "Projects",
          projectsHint:
            "Where this app appears in project previews. Streaming access stays the same.",
          allProjects: "All projects",
          selectedProjects: "Selected projects",
          searchProjects: "Search projects",
          noProjects: "No matching projects on this computer.",
          chooseProject: "Choose at least one project, or select All projects.",
          unavailableProjectName: "Unavailable project",
          unavailableProjectHint: "Saved ID {{id}}. Uncheck to remove it.",
          clearProjectSearch: "Clear project search",
          selectedCount_one: "{{count}} selected",
          selectedCount_other: "{{count}} selected",
          scopeLabel: "Projects: {{scope}}",
          scopeOtherProjects: "Other projects only",
          scopeMore_one: "+{{count}} more",
          scopeMore_other: "+{{count}} more",
          scopeUnavailable_one: "{{count}} unavailable project",
          scopeUnavailable_other: "{{count}} unavailable projects",
          empty: "No streamable apps yet. Add an app to stream it.",
          edit: "Edit",
          addTitle: "Add streamable app",
          editTitle: "Edit streamable app",
          kindLabel: "Kind",
          targetLabel: "Target",
          targetHintUnity: "App bundle, launcher, or executable on the host",
          targetHintFile: "File or command target on the host",
          browseAction: "Browse apps",
          labelLabel: "Label",
          save: "Save",
          removeTitle: "Remove streamable app?",
          removeMessage: 'Remove "{{name}}"?',
          removeConfirm: "Remove",
        },
        errors: {
          saveTitle: "Unable to save remote desktop settings",
          connectionBusy:
            "The connection to this computer was reset before the change was saved. Nothing was changed. Wait a moment and try again. Support code: {{code}}",
        },
      },
      daemon: {
        rename: {
          unsupported:
            "このコンピューターの Amble バージョンではネットワーク上の名前を変更できません。そのコンピューターの Amble を更新してから、もう一度お試しください。",
          offlineNote:
            "このアプリでは名前を変更しました。このコンピューターはオフラインのため、ネットワーク上の名前は変更されていません。",
        },
      },
    },
  },
} as const;

export const koPorted = {
  scheduleForm: {
    makeChanges: "Change the task or cadence to save this schedule.",
    chooseHost: "Choose a computer to create this schedule.",
    chooseProject: "Choose a project to create this schedule.",
    chooseAgent: "Choose an agent to create this schedule.",
    describeTask: "Describe the task to schedule.",
    chooseWorkspace: "Choose an available workspace.",
    chooseModel: "Choose an available model.",
    checkCadence: "Check the schedule cadence.",
    availability: "Your computer must be available when the task runs.",
  },
  idleChatUnload: {
    title: "유휴 채팅 언로드",
    hint: "유휴 채팅의 에이전트 소프트웨어를 닫아 이 컴퓨터의 메모리를 확보합니다. 저장된 채팅은 다음 메시지에서 다시 시작됩니다.",
    off: "끄기",
    minutes: "{{count}}분",
    unloaded: "채팅을 메모리에서 언로드했습니다.",
    retained: "언로드하지 않았습니다. 채팅이 실행 중이거나 입력을 기다리거나 작업 중입니다.",
    failed: "이 채팅을 언로드할 수 없습니다. 다시 시도하세요.",
  },
  "Add a task": "작업 추가",
  "Needs attention": "확인 필요",
  Completed: "완료됨",
  "Remove bot from project": "프로젝트에서 봇 제거",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "저장된 앱을 제거했습니다. 이 화면을 업데이트하려면 앱 목록을 새로 고치세요.",
      forgetAction: "이 기기에서 앱 잊기",
      forgetTitle: "이 기기에서 {{appName}}을(를) 잊을까요?",
      forgetMessage:
        "이 기기에서 저장된 앱을 제거합니다. 호스트 접근, 다른 앱, 컴퓨터 페어링은 그대로 유지됩니다. 초대를 통해 다시 추가할 수 있습니다.",
      forgetConfirm: "앱 잊기",
      cancel: "취소",
      forgetDenied:
        "여기서는 이 저장된 앱을 잊을 수 없습니다. 앱 목록을 새로 고친 후 다시 시도하세요.",
      forgetUnavailable: "이 기기에서 저장된 앱을 잊으려면 Amble를 업데이트하세요.",
      forgetStorageFailed:
        "저장된 앱을 제거하지 못했습니다. 이 기기의 잠금을 해제한 후 다시 시도하세요.",
      forgetFailed: "저장된 앱을 제거하지 못했습니다. 앱 목록을 새로 고친 후 다시 시도하세요.",
    },
  },
  workspaceNotifications: {
    duration15: "15분 동안 음소거",
    duration60: "1시간 동안 음소거",
    duration120: "2시간 동안 음소거",
    duration480: "8시간 동안 음소거",
    duration1440: "하루 동안 음소거",
  },
  orchestrate: {
    title: "오케스트레이션",
    renderError:
      "Orchestrate could not open. Close this dialog and try again. Your chat is still available.",
    cancel: "취소",
    saveAsDefault: "기본값으로 저장",
    modeHeading: "이 작업을 어떻게 실행할까요?",
    changeMode: "변경",
    taskLabel: "작업",
    attachmentsTravel_one: "이 대화의 첨부 파일 {{count}}개가 실행과 함께 전달됩니다.",
    attachmentsTravel_other: "이 대화의 첨부 파일 {{count}}개가 실행과 함께 전달됩니다.",
    attachmentsStayInChat_one:
      "이 모드는 작업 텍스트를 사용합니다. 이 대화의 첨부 파일 {{count}}개는 대화 안에 남습니다.",
    attachmentsStayInChat_other:
      "이 모드는 작업 텍스트를 사용합니다. 이 대화의 첨부 파일 {{count}}개는 대화 안에 남습니다.",
    attachmentsUnsupported_one:
      "이 모드는 이 대화의 첨부 파일 {{count}}개를 가져갈 수 없습니다. 제거하거나 '이 컴퓨터에서'를 사용하세요.",
    attachmentsUnsupported_other:
      "이 모드는 이 대화의 첨부 파일 {{count}}개를 가져갈 수 없습니다. 제거하거나 '이 컴퓨터에서'를 사용하세요.",
    section: {
      whereItRuns: "실행 위치",
      models: "모델",
    },
    mode: {
      local: {
        title: "이 컴퓨터에서",
        description: "이 대화의 에이전트가 도우미를 여기서 시작합니다.",
        unavailableNoChat: "대화를 열면 그곳에서 도우미를 시작할 수 있습니다.",
      },
      crossHost: {
        title: "여러 컴퓨터에서",
        description: "한 컴퓨터가 계획하고 나머지가 일부를 수행합니다.",
        unavailableNoComputer: "이 옵션을 쓰려면 다른 컴퓨터를 페어링하세요.",
      },
      remoteAgent: {
        title: "여기서 원격 에이전트",
        description: "다른 컴퓨터의 모델이 이 프로젝트에서 작업합니다.",
      },
    },
    task: {
      local: "도우미와 함께 이 대화의 에이전트가 무엇을 해야 할까요?",
      crossHost: "조정자가 컴퓨터 사이에서 무엇을 나눠야 할까요?",
      remoteAgent: "원격 모델이 이 프로젝트에서 무엇을 해야 할까요?",
    },
    local: {
      mainAgentLabel: "주 에이전트",
      mainAgentHint: "지금 대화가 작업을 계획하고 도우미를 시작합니다.",
      noModel: "이 대화가 사용 중인 모델입니다.",
      noChatAgent: "대화를 열면 그곳에서 도우미를 시작할 수 있습니다.",
      taskRequired: "먼저 작업을 설명하세요.",
      agentBusy: "이 에이전트가 바쁩니다. 턴이 끝날 때까지 기다리거나 중지하세요.",
      nativeCommandHelpers:
        "기본 명령은 저장된 보조 모델을 사용합니다. 해당 모델로 복원하거나, 이 선택을 기본값으로 저장하거나, 작업을 설명하세요.",
      helperModelsHint: "도우미는 이 컴퓨터에서 이 모델들로 시작합니다.",
      noHelperModels: "저장된 도우미 모델이 없습니다. 주 에이전트가 자체 공급자에서 선택합니다.",
      noProviders: "이 컴퓨터에서 준비된 공급자가 아직 없습니다.",
      removeHelper: "도우미 모델 {{model}} 제거",
      startHelpers: "도우미 시작",
    },
  },
  remoteAgent: {
    modelFromLabel: "Model from",
    modelFromHint: "The model runs on the other computer; its file tools run here.",
    chooseComputer: "Choose a computer",
    chooseModelHint: "Choose a model",
    noOtherComputer: "No other computer is connected to this one.",
    noUsableComputer: "Turn on model sharing on another computer to use its models.",
    noProject: "먼저 이 컴퓨터에서 프로젝트를 열어 주세요.",
    selectionLimit: "This computer already has the maximum of 32 remote models.",
    selectionSaveFailed: "That model could not be saved on this computer.",
    savingSelection: "Saving the model on this computer…",
    capabilityNote:
      "Can read, edit and create files in this project. Terminal commands aren't available to remote models yet.",
    start: "Start remote agent",
    state: {
      ready: "Sharing models",
      loading: "Checking its models…",
      offline: "Offline · reconnect this computer to use its models",
      unsupported: "Needs an update to share models",
      denied: "Model sharing is turned off on that computer",
      noRunnableModel: "No model on it can start an agent here yet.",
    },
    stateSuffix: {
      ready: "Sharing models",
      loading: "Checking…",
      offline: "Offline",
      unsupported: "Update needed",
      denied: "Sharing off",
    },
    blocked: {
      hostUnsupported: "Update this computer to run a model from another one.",
      hostDisconnected: "Connect to this computer to start a remote agent.",
      noComputer: "Pair another computer to use a model that runs there.",
      noSharing: "Turn on model sharing on the other computer.",
      noTask: "Describe the task first.",
      chooseComputer: "Choose the computer that provides the model.",
      chooseModel: "Choose a model from that computer.",
      modelNotSaved: "Saving that model on this computer. Try again in a moment.",
    },
  },
  message: {
    video: {
      play: "재생",
      pause: "일시정지",
      mute: "음소거",
      unmute: "음소거 해제",
      volume: "볼륨",
    },
  },
  workspace: {
    browser: {
      controls: {
        visualControls: "비주얼 컨트롤",
        visualControlsSurface: "브라우저 미리보기",
        visualControlsCopied: "비주얼 변경 집합을 복사했습니다",
        visualControlsElementUnavailable:
          "여기서는 라이브 미리보기가 선택한 요소에 접근할 수 없으므로 변경 집합은 내보내기 전용입니다.",
      },
    },
    header: {
      actions: {
        publish: "게시",
      },
    },
  },
  localApps: {
    open: "앱 열기",
    start: "앱 시작",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Studio에서 열림",
    unavailableProject: "이 프로젝트는 지금 이 컴퓨터에서 사용할 수 없습니다.",
    empty: "이 프로젝트에는 아직 미리 볼 앱이 없습니다.",
    setUp: "시작 명령 설정",
    nativeNote:
      "데스크톱 앱은 자체 창에서 열립니다. Amble는 이미 실행 중인 앱을 앞으로 가져올 수 없습니다.",
    showDesktop: "데스크톱 및 저장된 앱 표시",
    backToApps: "이 컴퓨터의 앱으로 돌아가기",
    status: {
      unavailable: "사용할 수 없음",
      stopped: "중지됨",
      running: "자체 창에서 실행 중",
      ready: "준비됨",
      checking: "준비 상태 확인 중",
      notReady: "실행 중, 준비되지 않음",
      private: "비공개 보기로 열림",
    },
    chooseHost: {
      message: "볼 컴퓨터를 선택하세요.",
      action: "컴퓨터 선택",
    },
  },
  sidebar: {
    tooltips: {
      search: "프로젝트, 채팅, 설정 및 명령을 검색합니다.",
      library: "프로젝트를 찾아보고 작업을 이어갑니다.",
      activity: "입력이 필요하거나 검토할 준비가 된 작업을 확인합니다.",
      artifacts: "채팅에 저장된 파일과 기타 결과물을 찾아봅니다.",
      "shared-apps": "이 기기와 공유된 앱을 엽니다.",
      history: "이전 채팅을 찾아 다시 엽니다.",
      schedules: "작업을 예약하고 반복 작업을 관리합니다.",
      "new-workspace": "작업 공간에서 채팅, 앱 미리 보기 또는 터미널을 시작합니다.",
      dots: "Bots: Amble의 상시 실행 에이전트입니다. 에이전트에게 작업을 맡기면 작업을 나누어 백그라운드에서 자동으로 처리합니다.",
      customize: "스킬, 플러그인, 연동 및 확장 기능을 관리합니다.",
      sidebarLayout: "사이드바에 표시할 항목과 순서를 선택합니다.",
      settings: "환경설정, 계정 및 연결된 컴퓨터를 관리합니다.",
      usage: "계정 할당량과 공급자 사용량을 확인합니다.",
      help: "도움말, 키보드 단축키 및 문제 해결 도구를 찾습니다.",
      more: "작업 공간, 계정, 마켓플레이스 및 채팅 가져오기를 엽니다.",
      addProject: "프로젝트를 만들거나 기존 프로젝트를 추가합니다.",
      toggle: "사이드바를 표시하거나 숨겨 작업 공간을 조정합니다.",
      importSession: "이전 에이전트 채팅을 Amble로 가져옵니다.",
      plugin: "{{name}}에서 제공하는 작업과 화면입니다.",
    },
    display: {
      workspaceSort: {
        heading: "작업 공간 정렬",
        manual: "수동",
        label: "레이블",
      },
      grouping: {
        projectLabel: "프로젝트 내에서 레이블별",
      },
    },
    host: {
      scope: {
        hint: "이 설정은 이 컴퓨터에 적용됩니다. 연결된 상태에서 이름을 바꾸면 다른 기기에 표시되는 이름도 업데이트됩니다. 색상과 사이드바 배지는 이 기기에서 설정합니다.",
      },
    },
    actions: {
      customize: "사이드바 사용자 지정",
      collapseSidebar: "사이드바 접기",
      expandSidebar: "사이드바 펼치기",
      more: "추가 옵션",
      navigation: "기본 탐색",
    },
    sections: {
      activity: "활동",
      sharedApps: "공유 콘텐츠",
      yourProjects: "내 프로젝트",
      backToProjects: "내 프로젝트로 돌아가기",
    },
    search: {
      placeholder: "무엇이든 검색…",
      clear: "검색 지우기",
      noResults: "“{{query}}”에 대한 결과가 없습니다",
      sections: {
        goTo: "이동",
        projects: "프로젝트",
        chats: "채팅",
        settings: "설정",
        computers: "컴퓨터",
      },
    },
    projectGroups: {
      moveToGroup: "그룹으로 이동",
      removeFromGroup: "그룹에서 제거",
      newGroup: "새 그룹",
      rename: "그룹 이름 바꾸기",
      ungroup: "그룹 해제",
      actions: {
        menu: "{{name}} 그룹 작업",
      },
    },
    chatHostFilter: {
      label: "컴퓨터",
      all: "모든 컴퓨터",
    },
    project: {
      attentionCount_one: "워크스페이스 {{count}}개가 확인을 기다립니다",
      attentionCount_other: "워크스페이스 {{count}}개가 확인을 기다립니다",
    },
    workspace: {
      actions: {
        agentsNeedingAttention: "주의가 필요한 에이전트",
        openAllRunningChats: "실행 중인 모든 채팅 열기",
        closeFinishedChats_one: "완료된 채팅 닫기 ({{count}})",
        closeFinishedChats_other: "완료된 채팅 닫기 ({{count}})",
        closingFinishedChats: "완료된 채팅을 닫는 중...",
      },
      toasts: {
        closeFinishedChatsDone: "완료된 채팅을 닫았습니다 ({{count}})",
        closeFinishedChatsFailed: "일부 완료된 채팅을 닫지 못했습니다 ({{count}})",
      },
    },
  },
  settings: {
    addons: {
      title: "추가 기능",
      trustedTitle: "신뢰된 코드",
      trustedDescription:
        "이 컴퓨터와 앱 안에서 샌드박스 없이 실행됩니다. 신뢰하는 코드만 설치하세요.",
      empty: "구성된 추가 기능이 없습니다",
      discoverHint:
        "작업 공간이나 편집기를 추가하는 추가 기능을 찾아보세요. 목록을 보는 것만으로는 설치되거나 활성화되지 않습니다.",
      sourceLabel: "추가 기능 소스",
      sourcePlaceholder: "폴더, Git URL 또는 npm 패키지",
      sourceHint: "설치할 소스를 입력하세요.",
      install: "추가 기능 설치",
      installing: "설치 중.",
    },
    plugins: {
      types: {
        all: "All",
        tool: "Tool extensions",
        interface: "Interface plugins",
        unknown: "Plugin",
      },
      typeHint:
        "Tool extensions add agent actions. Interface plugins add screens and controls. Both are trusted code.",
      filterLabel: "Type",
      discover: {
        title: "Discover",
        hint: "Browse extensions and community plugins. Listing does not install or enable code.",
      },
      details: {
        action: "Details",
        title: "Plugin details: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} agent actions",
        ownerOnly:
          "Agent actions use Full Access authority. Developer and app-only sessions remain denied.",
        trust: "Installed plugins run trusted code on this computer.",
      },
      states: {
        emptyTool: "No tool extensions installed",
        emptyInterface: "No interface plugins installed",
      },
    },
    aiAgents: {
      agentSoftware: {
        yourAgents: "내 에이전트",
        yourAgentsHint: "에이전트는 코드와 파일을 다루는 명령줄 도구입니다.",
        browseCatalog: "에이전트 카탈로그 살펴보기",
      },
    },
    providers: {
      actions: {
        setUp: "설정",
        setUpNamed: "{{name}} 설정",
      },
      statuses: {
        notCheckedWhileDisabled: "비활성화된 동안 확인되지 않음",
        unavailable: "사용할 수 없음",
        activated: "활성화됨",
      },
    },
    ambleTools: {
      computerUse: {
        label: "컴퓨터 사용",
        hint: "에이전트가 이 컴퓨터의 데스크톱 앱을 읽고 조작할 수 있습니다. Windows에서는 앱 목록이 에이전트를 제한하지 않습니다.",
        on: "켜짐",
        off: "꺼짐",
        loading: "확인 중...",
        failed: "설정을 읽을 수 없습니다. 이 컴퓨터에서 다시 시도하세요.",
        unsupportedOs:
          "컴퓨터 사용에는 macOS {{version}} 이상이 필요합니다. 이 컴퓨터를 업데이트한 뒤 사용하세요.",
        helperMissing:
          "이 설치에 포함된 Open Computer Use 도우미가 없습니다. Amble를 다시 설치하거나 업데이트한 뒤 다시 시도하세요.",
        confirmTitle: "컴퓨터 사용을 켤까요?",
        confirmMessage:
          "에이전트가 이 컴퓨터의 앱에서 클릭하고 입력할 수 있게 됩니다. 괜찮은 앱만 추가하세요. Windows에서는 이름이 창 제목과도 일치하므로 에이전트가 Amble을 포함해 목록에 없는 앱에 접근할 수 있고, 승인 요청에도 응답할 수 있습니다.",
        confirmAction: "켜기",
        allowlistLabel: "허용된 앱",
        allowlistHint:
          "한 줄에 앱 이름 하나. Windows에서는 이름이 창 제목과도 일치하므로 Amble을 포함한 다른 앱에 접근할 수 있습니다.",
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notepad\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "저장",
        browse: "앱 찾아보기",
        browseTitle: "앱 선택",
        browseSearch: "앱 검색",
        browseLoading: "설치된 앱을 찾는 중...",
        browseFailed: "설치된 앱 목록을 가져오지 못했습니다. 대신 입력란에 이름을 입력하세요.",
        browseEmpty: "검색과 일치하는 앱이 없습니다.",
        browseOther: "목록에 있는 다른 앱",
        browseDone: "완료",
        readOnlyOn: "이 컴퓨터에서 켜짐",
        readOnlyOff: "이 컴퓨터에서 꺼짐",
      },
    },
    hostSections: {
      lockedHost: {
        title: "잠긴 호스트",
        label: "잠금 중 원격 에이전트 작업 허용",
        desktopLabel: "잠금 중 원격 데스크톱 허용",
        desktopHint:
          "macOS에서 허용하는 경우 데스크톱 접근 권한이 있는 기기가 잠금 화면을 보고 제어할 수 있습니다. Mac 암호는 여전히 필요합니다. Amble를 실행하고 Mac이 잠자기 상태가 되지 않게 유지하세요.",
        locked: "호스트가 현재 잠겨 있습니다",
        unlocked: "호스트가 현재 잠금 해제되어 있습니다",
        loading: "호스트 상태를 불러오는 중…",
        enabled: "사용",
        disabled: "사용 안 함",
        failed: "호스트에 연결할 수 없습니다.",
      },
      webAccess: {
        title: "웹 액세스",
        label: "웹 액세스",
        readOnlyOn: "웹 액세스 허용",
        readOnlyOff: "웹 액세스 차단",
        confirmTitle: "웹에서 연결을 끊으시겠습니까?",
        confirmMessage:
          "릴레이를 중지하고 이 컴퓨터에 대한 네트워크 외부 접근을 제거합니다. 페어링된 기기는 같은 로컬 네트워크에 있어야 합니다. 여기에서 웹 액세스를 다시 켤 수 있습니다.",
        confirmAction: "연결 끊기",
      },
    },
    general: {
      preview: {
        title: "Preview",
        scope:
          "Close idle previews and stop hosted apps on {{computerName}}. Never disables automatic closure for inactivity.",
        local: "LAN idle time limit",
        localHint: "This computer and direct connections. Default: 2 hours.",
        relay: "Relay idle time limit",
        relayHint: "Connections through Relay. Default: 30 minutes.",
        compatibility: "Viewer compatibility",
        olderViewers:
          "Older viewers may keep their own shorter viewing limit. Host cleanup uses these settings; existing pairings are preserved.",
        never: "Never",
        minutes: "{{count}} minutes",
        hours_one: "{{count}} hour",
        hours_other: "{{count}} hours",
        disconnected: "Connect to {{computerName}} to change its Preview time limits.",
        loading: "Loading Preview time limits…",
        saving: "Saving Preview time limits…",
        updateRequired: "Update Amble on {{computerName}} to change its Preview time limits.",
        ownerRequired:
          "Only people with Full Access to {{computerName}} can change its Preview time limits.",
        saveFailed:
          "Could not save Preview time limits. Check the computer connection and try again. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    host: {
      appearance: {
        icon: {
          label: "아이콘",
          accessibilityLabel: "아이콘, {{value}}",
          autoSystem: "자동(이 컴퓨터의 시스템에 맞춤)",
          upload: "직접 업로드…",
          uploadHint: ".ico 파일 하나, 최대 1MB",
          replace: "이미지 교체…",
          remove: "이미지 제거",
          uploaded: "업로드한 아이콘",
          uploading: "업로드 중…",
          errors: {
            HOST_ICON_INVALID: "유효한 .ico 파일 하나를 선택하세요. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE: "1 MB 미만의 .ico 파일을 선택하세요. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "아이콘을 업로드하지 못했습니다. 다시 시도하세요. (HOST_ICON_UPLOAD_FAILED)",
          },
          options: {
            automatic: "자동 (OS)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            laptop: "노트북",
            monitor: "데스크톱",
            server: "서버",
          },
        },
        preview: {
          label: "미리보기",
        },
      },
      wake: {
        title: "Wake this computer",
        allow: "Allow remote wake",
        sameNetwork: "Must be on the same local network",
        legacy:
          "No access-level rule has been saved. Existing per-device wake permissions still apply. Changing either control replaces them with this computer-wide rule.",
        loading: "Loading wake settings…",
        unavailable: "Wake settings are unavailable. Reconnect and try again.",
        offline: "This computer is offline. Reconnect to change its wake settings.",
        ownerOnly: "Only people with Full Access can change wake settings.",
        saveFailed: "Could not save wake settings. Reconnect and try again. ({{code}})",
        description: "Use another device on the same local network.",
        setup: "Wake setup",
        setupRequired: "Allow this device to wake {{computer}}.",
        setupConnect: "1. Sign in on each device. Connect while the computer is awake.",
        setupPermission:
          "2. In Settings → Overview, someone with Full Access turns on Allow remote wake.",
        setupLegacyPermission:
          "2. Update Amble on the computer, then someone with Full Access turns on Allow remote wake in Settings → Overview.",
        setupHardware:
          "3. Enable Wake-on-LAN in the computer's firmware and network adapter settings.",
        setupRemembered:
          "Setup survives app restarts. Signing out or removing the account clears it.",
        setupSleeping: "The sleeping computer doesn't need to check sign-in.",
      },
      modelOrchestration: {
        saveError: "Unable to save orchestration settings",
        crossHost: {
          sectionTitle: "연결된 기기",
          empty: "다른 컴퓨터를 페어링하면 기기 간에 작업을 위임할 수 있습니다",
          approvalRequired: "Needs access",
          coordinatorBadge: "coordinator",
          enable: "{{host}}에 위임",
          noProviders: "모델을 선택하려면 {{host}}에서 프로바이더를 연결하세요",
          offlineHint: "{{host}}이(가) 현재 연결되어 있지 않습니다",
          addModel: "서브에이전트 모델 추가",
          removeModel: "{{host}}의 서브에이전트 {{model}} 제거",
          unavailable: "{{model}}이(가) {{host}}의 프로바이더 카탈로그에 없습니다",
          workspaceOn: "Workspace on {{host}}",
        },
        crossHostTask: {
          open: "작업 실행",
          openHint: "선택한 각 기기에서 에이전트를 시작합니다",
          title: "여러 기기에서 실행",
          run: "실행",
          running: "시작 중...",
          failed: "실패: {{message}}",
          plannedWork: "계획된 작업",
          workerLimit: "실행 한도를 지키려면 하위 에이전트 모델을 제거하세요",
          resultsTitle: "결과",
          resultRefresh: "결과 새로 고침",
          resultStatus: "상태: {{status}}",
          resultChanges: "변경된 파일",
          resultNoChanges: "파일 변경 없음",
          resultOpen: "채팅 열기",
          resultOffline: "기기가 오프라인 — 상태만 표시",
          conflictTitle: "다른 기기가 여기에서 작업 중입니다",
          conflictRow:
            "{{host}}이(가) 이 저장소와 브랜치에 {{claims}}개의 활성 클레임을 보유하고 있습니다",
          conflictHint: "계속하면 편집이 겹칠 수 있습니다. Amble는 자동으로 병합하지 않습니다.",
          conflictConfirm: "그래도 계속",
          problem: {
            "host-not-selected": "기기가 선택되지 않음",
            "host-disconnected": "기기가 연결되지 않음",
            "empty-prompt": "작업이 비어 있음",
            "missing-model": "서브에이전트 모델 없음",
            "missing-workspace": "워크스페이스가 선택되지 않음",
          },
        },
      },
      remoteDesktop: {
        liveStatus: {
          connected: "연결됨",
          offline: "오프라인",
        },
        unavailableOffline: "Connect to this host to manage remote desktop",
        unavailableNotInstalled: "Install the remote desktop extension to manage streaming",
        apps: {
          title: "Streamable apps",
          projectsLabel: "Projects",
          projectsHint:
            "Where this app appears in project previews. Streaming access stays the same.",
          allProjects: "All projects",
          selectedProjects: "Selected projects",
          searchProjects: "Search projects",
          noProjects: "No matching projects on this computer.",
          chooseProject: "Choose at least one project, or select All projects.",
          unavailableProjectName: "Unavailable project",
          unavailableProjectHint: "Saved ID {{id}}. Uncheck to remove it.",
          clearProjectSearch: "Clear project search",
          selectedCount_one: "{{count}} selected",
          selectedCount_other: "{{count}} selected",
          scopeLabel: "Projects: {{scope}}",
          scopeOtherProjects: "Other projects only",
          scopeMore_one: "+{{count}} more",
          scopeMore_other: "+{{count}} more",
          scopeUnavailable_one: "{{count}} unavailable project",
          scopeUnavailable_other: "{{count}} unavailable projects",
          empty: "No streamable apps yet. Add an app to stream it.",
          edit: "Edit",
          addTitle: "Add streamable app",
          editTitle: "Edit streamable app",
          kindLabel: "Kind",
          targetLabel: "Target",
          targetHintUnity: "App bundle, launcher, or executable on the host",
          targetHintFile: "File or command target on the host",
          browseAction: "Browse apps",
          labelLabel: "Label",
          save: "Save",
          removeTitle: "Remove streamable app?",
          removeMessage: 'Remove "{{name}}"?',
          removeConfirm: "Remove",
        },
        errors: {
          saveTitle: "Unable to save remote desktop settings",
          connectionBusy:
            "The connection to this computer was reset before the change was saved. Nothing was changed. Wait a moment and try again. Support code: {{code}}",
        },
      },
      daemon: {
        rename: {
          unsupported:
            "이 컴퓨터의 Amble 버전에서는 네트워크 이름을 바꿀 수 없습니다. 해당 컴퓨터에서 Amble를 업데이트한 후 다시 시도하세요.",
          offlineNote:
            "여기서는 이름이 변경되었습니다. 이 컴퓨터가 오프라인이라 네트워크 이름은 변경되지 않았습니다.",
        },
      },
    },
  },
} as const;

export const ptBRPorted = {
  scheduleForm: {
    makeChanges: "Change the task or cadence to save this schedule.",
    chooseHost: "Choose a computer to create this schedule.",
    chooseProject: "Choose a project to create this schedule.",
    chooseAgent: "Choose an agent to create this schedule.",
    describeTask: "Describe the task to schedule.",
    chooseWorkspace: "Choose an available workspace.",
    chooseModel: "Choose an available model.",
    checkCadence: "Check the schedule cadence.",
    availability: "Your computer must be available when the task runs.",
  },
  idleChatUnload: {
    title: "Descarregar chats inativos",
    hint: "Libere memória neste computador fechando o software do agente dos chats inativos. Os chats salvos continuam na sua próxima mensagem.",
    off: "Desativado",
    minutes: "{{count}} min",
    unloaded: "Chat descarregado da memória.",
    retained:
      "Não foi descarregado. O chat está ocupado, aguardando uma resposta ou com trabalho em andamento.",
    failed: "Não foi possível descarregar este chat. Tente novamente.",
  },
  "Add a task": "Adicionar tarefa",
  "Needs attention": "Precisam de atenção",
  Completed: "Concluídas",
  "Remove bot from project": "Remover bot do projeto",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "O app salvo foi removido. Atualize a lista de apps para atualizar esta visualização.",
      forgetAction: "Esquecer app neste dispositivo",
      forgetTitle: "Esquecer {{appName}} neste dispositivo?",
      forgetMessage:
        "Remove este app salvo deste dispositivo. O acesso ao computador, outros apps e pareamentos permanecem iguais. Você pode adicioná-lo novamente com um convite.",
      forgetConfirm: "Esquecer app",
      cancel: "Cancelar",
      forgetDenied:
        "Este app salvo não pode ser esquecido aqui. Atualize a lista de apps e tente novamente.",
      forgetUnavailable: "Atualize o Amble para esquecer este app salvo neste dispositivo.",
      forgetStorageFailed:
        "Não foi possível remover o app salvo. Desbloqueie este dispositivo e tente novamente.",
      forgetFailed:
        "Não foi possível remover o app salvo. Atualize a lista de apps e tente novamente.",
    },
  },
  workspaceNotifications: {
    duration15: "Silenciar por 15 minutos",
    duration60: "Silenciar por 1 hora",
    duration120: "Silenciar por 2 horas",
    duration480: "Silenciar por 8 horas",
    duration1440: "Silenciar por 1 dia",
  },
  orchestrate: {
    title: "Orquestrar",
    renderError:
      "Orchestrate could not open. Close this dialog and try again. Your chat is still available.",
    cancel: "Cancelar",
    saveAsDefault: "Salvar como padrão",
    modeHeading: "Como isso deve ser executado?",
    changeMode: "Alterar",
    taskLabel: "Tarefa",
    attachmentsTravel_one: "O anexo desta conversa ({{count}}) acompanha a execução.",
    attachmentsTravel_other: "Os anexos desta conversa ({{count}}) acompanham a execução.",
    attachmentsStayInChat_one:
      "Este modo usa o texto da tarefa. O anexo desta conversa ({{count}}) permanece na conversa.",
    attachmentsStayInChat_other:
      "Este modo usa o texto da tarefa. Os anexos desta conversa ({{count}}) permanecem na conversa.",
    attachmentsUnsupported_one:
      "Este modo não consegue carregar o anexo desta conversa ({{count}}). Remova-o ou use Neste computador.",
    attachmentsUnsupported_other:
      "Este modo não consegue carregar os anexos desta conversa ({{count}}). Remova-os ou use Neste computador.",
    section: {
      whereItRuns: "Onde é executado",
      models: "Modelos",
    },
    mode: {
      local: {
        title: "Neste computador",
        description: "O agente desta conversa inicia os auxiliares aqui.",
        unavailableNoChat: "Abra uma conversa para iniciar auxiliares a partir dela.",
      },
      crossHost: {
        title: "Em vários computadores",
        description: "Um computador planeja; os outros fazem partes do trabalho.",
        unavailableNoComputer: "Pareie outro computador para usar esta opção.",
      },
      remoteAgent: {
        title: "Agente remoto aqui",
        description: "Um modelo em outro computador trabalha neste projeto.",
      },
    },
    task: {
      local: "No que o agente desta conversa deve trabalhar com os auxiliares?",
      crossHost: "O que o coordenador deve dividir entre os computadores?",
      remoteAgent: "No que o modelo remoto deve trabalhar neste projeto?",
    },
    local: {
      mainAgentLabel: "Agente principal",
      mainAgentHint: "Sua conversa atual planeja o trabalho e inicia os auxiliares.",
      noModel: "O modelo que esta conversa está usando.",
      noChatAgent: "Abra uma conversa para iniciar auxiliares a partir dela.",
      taskRequired: "Descreva a tarefa primeiro.",
      agentBusy: "Este agente está ocupado. Espere o turno terminar ou interrompa-o.",
      nativeCommandHelpers:
        "Comandos nativos usam os modelos auxiliares salvos. Restaure esses modelos, salve esta escolha como padrão ou descreva uma tarefa.",
      helperModelsHint: "Os auxiliares são iniciados neste computador com estes modelos.",
      noHelperModels:
        "Nenhum modelo auxiliar salvo. O agente principal escolherá auxiliares do próprio provedor.",
      noProviders: "Nenhum provedor deste computador está pronto ainda.",
      removeHelper: "Remover o modelo auxiliar {{model}}",
      startHelpers: "Iniciar os auxiliares",
    },
  },
  remoteAgent: {
    modelFromLabel: "Model from",
    modelFromHint: "The model runs on the other computer; its file tools run here.",
    chooseComputer: "Choose a computer",
    chooseModelHint: "Choose a model",
    noOtherComputer: "No other computer is connected to this one.",
    noUsableComputer: "Turn on model sharing on another computer to use its models.",
    noProject: "Abra primeiro um projeto neste computador.",
    selectionLimit: "This computer already has the maximum of 32 remote models.",
    selectionSaveFailed: "That model could not be saved on this computer.",
    savingSelection: "Saving the model on this computer…",
    capabilityNote:
      "Can read, edit and create files in this project. Terminal commands aren't available to remote models yet.",
    start: "Start remote agent",
    state: {
      ready: "Sharing models",
      loading: "Checking its models…",
      offline: "Offline · reconnect this computer to use its models",
      unsupported: "Needs an update to share models",
      denied: "Model sharing is turned off on that computer",
      noRunnableModel: "No model on it can start an agent here yet.",
    },
    stateSuffix: {
      ready: "Sharing models",
      loading: "Checking…",
      offline: "Offline",
      unsupported: "Update needed",
      denied: "Sharing off",
    },
    blocked: {
      hostUnsupported: "Update this computer to run a model from another one.",
      hostDisconnected: "Connect to this computer to start a remote agent.",
      noComputer: "Pair another computer to use a model that runs there.",
      noSharing: "Turn on model sharing on the other computer.",
      noTask: "Describe the task first.",
      chooseComputer: "Choose the computer that provides the model.",
      chooseModel: "Choose a model from that computer.",
      modelNotSaved: "Saving that model on this computer. Try again in a moment.",
    },
  },
  message: {
    video: {
      play: "Reproduzir",
      pause: "Pausar",
      mute: "Silenciar",
      unmute: "Ativar som",
      volume: "Volume",
    },
  },
  workspace: {
    browser: {
      controls: {
        visualControls: "Controles visuais",
        visualControlsSurface: "Prévia do navegador",
        visualControlsCopied: "Conjunto de alterações visuais copiado",
        visualControlsElementUnavailable:
          "A prévia ao vivo não consegue alcançar o elemento selecionado aqui; o conjunto de alterações fica somente para exportação.",
      },
    },
    header: {
      actions: {
        publish: "Publicar",
      },
    },
  },
  localApps: {
    open: "Abrir app",
    start: "Iniciar app",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Aberto no Studio",
    unavailableProject: "Este projeto não está disponível neste computador no momento.",
    empty: "Este projeto ainda não tem um app para pré-visualizar.",
    setUp: "Configurar comandos de início",
    nativeNote:
      "Apps de desktop abrem em janelas próprias. O Amble não consegue trazer para a frente um app que já está em execução.",
    showDesktop: "Mostrar área de trabalho e apps salvos",
    backToApps: "Voltar aos apps deste computador",
    status: {
      unavailable: "Indisponível",
      stopped: "Parado",
      running: "Em execução em janela própria",
      ready: "Pronto",
      checking: "Verificando se está pronto",
      notReady: "Em execução, não está pronto",
      private: "Abre uma visualização privada",
    },
    chooseHost: {
      message: "Escolha um computador para visualizar.",
      action: "Escolher um computador",
    },
  },
  sidebar: {
    tooltips: {
      search: "Encontre projetos, chats, configurações e comandos.",
      library: "Explore projetos e retome seu trabalho.",
      activity: "Veja trabalhos que precisam da sua resposta ou estão prontos para revisão.",
      artifacts: "Explore arquivos e outros artefatos salvos nos seus chats.",
      "shared-apps": "Abra apps compartilhados com este dispositivo.",
      history: "Encontre e reabra chats anteriores.",
      schedules: "Agende tarefas e gerencie trabalhos recorrentes.",
      "new-workspace": "Inicie um chat, uma prévia de app ou um terminal em um espaço de trabalho.",
      dots: "Bots: os agentes sempre ativos do Amble. Dê uma tarefa a um agente e ele divide o trabalho e o executa automaticamente em segundo plano.",
      customize: "Gerencie habilidades, plugins, integrações e extensões.",
      sidebarLayout: "Escolha quais itens aparecem na barra lateral e sua ordem.",
      settings: "Gerencie preferências, contas e computadores conectados.",
      usage: "Confira as cotas da conta e o uso de provedores.",
      help: "Encontre ajuda, atalhos de teclado e ferramentas de diagnóstico.",
      more: "Acesse espaços de trabalho, conta, marketplace e importação de chats.",
      addProject: "Crie um projeto ou adicione um existente.",
      toggle: "Mostre ou oculte a barra lateral para ampliar sua área de trabalho.",
      importSession: "Importe um chat anterior de agente para o Amble.",
      plugin: "Ações e visualizações fornecidas por {{name}}.",
    },
    display: {
      workspaceSort: {
        heading: "Ordenar espaços de trabalho",
        manual: "Manual",
        label: "Etiqueta",
      },
      grouping: {
        projectLabel: "Dentro dos projetos por etiqueta",
      },
    },
    host: {
      scope: {
        hint: "Estas configurações se aplicam a este computador. Renomear enquanto conectado também atualiza o nome visto por outros dispositivos; a cor e o selo da barra lateral são definidos neste dispositivo.",
      },
    },
    actions: {
      customize: "Personalizar barra lateral",
      collapseSidebar: "Recolher barra lateral",
      expandSidebar: "Expandir barra lateral",
      more: "Mais opções",
      navigation: "Navegação principal",
    },
    sections: {
      activity: "Atividade",
      sharedApps: "Conteúdo compartilhado",
      yourProjects: "Seus projetos",
      backToProjects: "Voltar aos seus projetos",
    },
    search: {
      placeholder: "Pesquisar qualquer coisa…",
      clear: "Limpar pesquisa",
      noResults: "Nenhum resultado para “{{query}}”",
      sections: {
        goTo: "Ir para",
        projects: "Projetos",
        chats: "Conversas",
        settings: "Configurações",
        computers: "Computadores",
      },
    },
    projectGroups: {
      moveToGroup: "Mover para um grupo",
      removeFromGroup: "Remover do grupo",
      newGroup: "Novo grupo",
      rename: "Renomear grupo",
      ungroup: "Desagrupar",
      actions: {
        menu: "Ações do grupo {{name}}",
      },
    },
    chatHostFilter: {
      label: "Computadores",
      all: "Todos os computadores",
    },
    project: {
      attentionCount_one: "{{count}} área de trabalho precisa de atenção",
      attentionCount_other: "{{count}} áreas de trabalho precisam de atenção",
    },
    workspace: {
      actions: {
        agentsNeedingAttention: "Agentes que precisam de atenção",
        openAllRunningChats: "Abrir todos os chats em execução",
        closeFinishedChats_one: "Fechar chat concluído ({{count}})",
        closeFinishedChats_other: "Fechar chats concluídos ({{count}})",
        closingFinishedChats: "Fechando chats concluídos...",
      },
      toasts: {
        closeFinishedChatsDone: "Chats concluídos fechados ({{count}})",
        closeFinishedChatsFailed: "Não foi possível fechar alguns chats concluídos ({{count}})",
      },
    },
  },
  settings: {
    addons: {
      title: "Complementos",
      trustedTitle: "Código confiável",
      trustedDescription:
        "Eles rodam neste computador e dentro do app sem isolamento. Instale apenas código em que você confia.",
      empty: "Nenhum complemento configurado",
      discoverHint:
        "Explore complementos que adicionam uma área de trabalho ou editor. Ver a lista não instala nem ativa código.",
      sourceLabel: "Origem do complemento",
      sourcePlaceholder: "pasta, URL do Git ou pacote npm",
      sourceHint: "Insira uma origem para instalar.",
      install: "Instalar complemento",
      installing: "Instalando.",
    },
    plugins: {
      types: {
        all: "All",
        tool: "Tool extensions",
        interface: "Interface plugins",
        unknown: "Plugin",
      },
      typeHint:
        "Tool extensions add agent actions. Interface plugins add screens and controls. Both are trusted code.",
      filterLabel: "Type",
      discover: {
        title: "Discover",
        hint: "Browse extensions and community plugins. Listing does not install or enable code.",
      },
      details: {
        action: "Details",
        title: "Plugin details: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} agent actions",
        ownerOnly:
          "Agent actions use Full Access authority. Developer and app-only sessions remain denied.",
        trust: "Installed plugins run trusted code on this computer.",
      },
      states: {
        emptyTool: "No tool extensions installed",
        emptyInterface: "No interface plugins installed",
      },
    },
    aiAgents: {
      agentSoftware: {
        yourAgents: "Seus agentes",
        yourAgentsHint:
          "Agentes são ferramentas de linha de comando que trabalham com seu código e arquivos.",
        browseCatalog: "Explorar catálogo de agentes",
      },
    },
    providers: {
      actions: {
        setUp: "Configurar",
        setUpNamed: "Configurar {{name}}",
      },
      statuses: {
        notCheckedWhileDisabled: "Não verificado enquanto desativado",
        unavailable: "Indisponível",
        activated: "Ativado",
      },
    },
    ambleTools: {
      computerUse: {
        label: "Uso do computador",
        hint: "Os agentes podem ler e operar aplicativos de desktop neste computador. No Windows a lista de aplicativos não os limita.",
        on: "Ativado",
        off: "Desativado",
        loading: "Verificando...",
        failed: "Não foi possível ler a configuração. Tente novamente neste computador.",
        unsupportedOs:
          "O uso do computador requer macOS {{version}} ou posterior. Atualize este computador para usá-lo.",
        helperMissing:
          "O assistente Open Computer Use incluído nesta instalação está ausente. Reinstale ou atualize o Amble e tente novamente.",
        confirmTitle: "Ativar o uso do computador?",
        confirmMessage:
          "Os agentes poderão clicar e digitar em aplicativos deste computador. Adicione apenas aplicativos com os quais você concorde. No Windows um nome também corresponde a títulos de janela, então os agentes podem alcançar aplicativos que você não listou, incluindo o Amble, e então responder pedidos de aprovação.",
        confirmAction: "Ativar",
        allowlistLabel: "Aplicativos permitidos",
        allowlistHint:
          "Um nome de aplicativo por linha. No Windows um nome também corresponde a títulos de janela, então pode alcançar outros aplicativos, incluindo o Amble.",
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notepad\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "Salvar",
        browse: "Procurar apps",
        browseTitle: "Escolher aplicativos",
        browseSearch: "Buscar aplicativos",
        browseLoading: "Procurando aplicativos instalados...",
        browseFailed:
          "Não foi possível listar os aplicativos instalados. Digite os nomes na caixa.",
        browseEmpty: "Nenhum aplicativo corresponde à busca.",
        browseOther: "Também na sua lista",
        browseDone: "Concluído",
        readOnlyOn: "Ativado neste computador",
        readOnlyOff: "Desativado neste computador",
      },
    },
    hostSections: {
      lockedHost: {
        title: "Host bloqueado",
        label: "Permitir trabalho remoto de agentes durante o bloqueio",
        desktopLabel: "Permitir área de trabalho remota durante o bloqueio",
        desktopHint:
          "Permite que dispositivos com acesso à área de trabalho vejam e controlem a tela bloqueada quando o macOS permitir. A senha do Mac continua obrigatória. Mantenha o Amble aberto e o Mac ativo.",
        locked: "O host está bloqueado",
        unlocked: "O host está desbloqueado",
        loading: "Carregando estado do host…",
        enabled: "Ativado",
        disabled: "Desativado",
        failed: "Não foi possível alcançar o host.",
      },
      webAccess: {
        title: "Acesso web",
        label: "Acesso web",
        readOnlyOn: "Acesso web permitido",
        readOnlyOff: "Acesso web bloqueado",
        confirmTitle: "Desconectar da web?",
        confirmMessage:
          "Isso interrompe o relay e remove o acesso a este computador fora da rede. Dispositivos pareados precisam estar na mesma rede local. Você pode reativar o acesso web aqui.",
        confirmAction: "Desconectar",
      },
    },
    general: {
      preview: {
        title: "Preview",
        scope:
          "Close idle previews and stop hosted apps on {{computerName}}. Never disables automatic closure for inactivity.",
        local: "LAN idle time limit",
        localHint: "This computer and direct connections. Default: 2 hours.",
        relay: "Relay idle time limit",
        relayHint: "Connections through Relay. Default: 30 minutes.",
        compatibility: "Viewer compatibility",
        olderViewers:
          "Older viewers may keep their own shorter viewing limit. Host cleanup uses these settings; existing pairings are preserved.",
        never: "Never",
        minutes: "{{count}} minutes",
        hours_one: "{{count}} hour",
        hours_other: "{{count}} hours",
        disconnected: "Connect to {{computerName}} to change its Preview time limits.",
        loading: "Loading Preview time limits…",
        saving: "Saving Preview time limits…",
        updateRequired: "Update Amble on {{computerName}} to change its Preview time limits.",
        ownerRequired:
          "Only people with Full Access to {{computerName}} can change its Preview time limits.",
        saveFailed:
          "Could not save Preview time limits. Check the computer connection and try again. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    host: {
      appearance: {
        icon: {
          label: "Ícone",
          accessibilityLabel: "Ícone, {{value}}",
          autoSystem: "Automático (conforme o sistema deste computador)",
          upload: "Enviar um ícone próprio…",
          uploadHint: "Um arquivo .ico de até 1 MB",
          replace: "Substituir imagem…",
          remove: "Remover imagem",
          uploaded: "Ícone enviado",
          uploading: "Enviando…",
          errors: {
            HOST_ICON_INVALID: "Escolha um único arquivo .ico válido. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE: "Escolha um arquivo .ico menor que 1 MB. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "Não foi possível enviar o ícone. Tente novamente. (HOST_ICON_UPLOAD_FAILED)",
          },
          options: {
            automatic: "Automático (SO)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            laptop: "Notebook",
            monitor: "Computador de mesa",
            server: "Servidor",
          },
        },
        preview: {
          label: "Prévia",
        },
      },
      wake: {
        title: "Wake this computer",
        allow: "Allow remote wake",
        sameNetwork: "Must be on the same local network",
        legacy:
          "No access-level rule has been saved. Existing per-device wake permissions still apply. Changing either control replaces them with this computer-wide rule.",
        loading: "Loading wake settings…",
        unavailable: "Wake settings are unavailable. Reconnect and try again.",
        offline: "This computer is offline. Reconnect to change its wake settings.",
        ownerOnly: "Only people with Full Access can change wake settings.",
        saveFailed: "Could not save wake settings. Reconnect and try again. ({{code}})",
        description: "Use another device on the same local network.",
        setup: "Wake setup",
        setupRequired: "Allow this device to wake {{computer}}.",
        setupConnect: "1. Sign in on each device. Connect while the computer is awake.",
        setupPermission:
          "2. In Settings → Overview, someone with Full Access turns on Allow remote wake.",
        setupLegacyPermission:
          "2. Update Amble on the computer, then someone with Full Access turns on Allow remote wake in Settings → Overview.",
        setupHardware:
          "3. Enable Wake-on-LAN in the computer's firmware and network adapter settings.",
        setupRemembered:
          "Setup survives app restarts. Signing out or removing the account clears it.",
        setupSleeping: "The sleeping computer doesn't need to check sign-in.",
      },
      modelOrchestration: {
        saveError: "Unable to save orchestration settings",
        crossHost: {
          sectionTitle: "Dispositivos conectados",
          empty: "Emparelhe outro computador para delegar trabalho entre dispositivos",
          approvalRequired: "Needs access",
          coordinatorBadge: "coordinator",
          enable: "Delegar para {{host}}",
          noProviders: "Conecte um provedor em {{host}} para escolher modelos",
          offlineHint: "{{host}} não está conectado agora",
          addModel: "Adicionar modelo subagente",
          removeModel: "Remover subagente {{model}} em {{host}}",
          unavailable: "{{model}} não está no catálogo de provedores de {{host}}",
          workspaceOn: "Workspace on {{host}}",
        },
        crossHostTask: {
          open: "Executar uma tarefa",
          openHint: "Inicie um agente em cada dispositivo selecionado",
          title: "Executar em vários dispositivos",
          run: "Executar",
          running: "Iniciando...",
          failed: "Falhou: {{message}}",
          plannedWork: "Trabalho planejado",
          workerLimit: "Remova modelos de subagentes para respeitar o limite da execução",
          resultsTitle: "Resultados",
          resultRefresh: "Atualizar resultados",
          resultStatus: "Status: {{status}}",
          resultChanges: "Arquivos alterados",
          resultNoChanges: "Nenhuma alteração de arquivo",
          resultOpen: "Abrir chat",
          resultOffline: "Dispositivo offline — apenas status",
          conflictTitle: "Outro dispositivo está trabalhando aqui",
          conflictRow: "{{host}} mantém {{claims}} reservas ativas neste repositório e ramo",
          conflictHint:
            "Continuar pode causar edições sobrepostas. O Amble nunca faz merge automaticamente.",
          conflictConfirm: "Continuar mesmo assim",
          problem: {
            "host-not-selected": "dispositivo não selecionado",
            "host-disconnected": "dispositivo não conectado",
            "empty-prompt": "tarefa vazia",
            "missing-model": "sem modelo subagente",
            "missing-workspace": "nenhum espaço de trabalho selecionado",
          },
        },
      },
      remoteDesktop: {
        liveStatus: {
          connected: "Conectado",
          offline: "Offline",
        },
        unavailableOffline: "Connect to this host to manage remote desktop",
        unavailableNotInstalled: "Install the remote desktop extension to manage streaming",
        apps: {
          title: "Streamable apps",
          projectsLabel: "Projects",
          projectsHint:
            "Where this app appears in project previews. Streaming access stays the same.",
          allProjects: "All projects",
          selectedProjects: "Selected projects",
          searchProjects: "Search projects",
          noProjects: "No matching projects on this computer.",
          chooseProject: "Choose at least one project, or select All projects.",
          unavailableProjectName: "Unavailable project",
          unavailableProjectHint: "Saved ID {{id}}. Uncheck to remove it.",
          clearProjectSearch: "Clear project search",
          selectedCount_one: "{{count}} selected",
          selectedCount_other: "{{count}} selected",
          scopeLabel: "Projects: {{scope}}",
          scopeOtherProjects: "Other projects only",
          scopeMore_one: "+{{count}} more",
          scopeMore_other: "+{{count}} more",
          scopeUnavailable_one: "{{count}} unavailable project",
          scopeUnavailable_other: "{{count}} unavailable projects",
          empty: "No streamable apps yet. Add an app to stream it.",
          edit: "Edit",
          addTitle: "Add streamable app",
          editTitle: "Edit streamable app",
          kindLabel: "Kind",
          targetLabel: "Target",
          targetHintUnity: "App bundle, launcher, or executable on the host",
          targetHintFile: "File or command target on the host",
          browseAction: "Browse apps",
          labelLabel: "Label",
          save: "Save",
          removeTitle: "Remove streamable app?",
          removeMessage: 'Remove "{{name}}"?',
          removeConfirm: "Remove",
        },
        errors: {
          saveTitle: "Unable to save remote desktop settings",
          connectionBusy:
            "The connection to this computer was reset before the change was saved. Nothing was changed. Wait a moment and try again. Support code: {{code}}",
        },
      },
      daemon: {
        rename: {
          unsupported:
            "A versão do Amble deste computador não pode renomeá-lo na rede. Atualize o Amble nesse computador e tente novamente.",
          offlineNote:
            "Renomeado aqui. Este computador está offline, então o nome dele na rede não foi alterado.",
        },
      },
    },
  },
} as const;

export const ruPorted = {
  scheduleForm: {
    makeChanges: "Change the task or cadence to save this schedule.",
    chooseHost: "Choose a computer to create this schedule.",
    chooseProject: "Choose a project to create this schedule.",
    chooseAgent: "Choose an agent to create this schedule.",
    describeTask: "Describe the task to schedule.",
    chooseWorkspace: "Choose an available workspace.",
    chooseModel: "Choose an available model.",
    checkCadence: "Check the schedule cadence.",
    availability: "Your computer must be available when the task runs.",
  },
  idleChatUnload: {
    title: "Выгружать неактивные чаты",
    hint: "Освобождайте память на этом компьютере, закрывая программу агента в неактивных чатах. Сохранённые чаты продолжатся со следующего сообщения.",
    off: "Выкл.",
    minutes: "{{count}} мин",
    unloaded: "Чат выгружен из памяти.",
    retained: "Не выгружен. Чат занят, ждёт ввода или выполняет работу.",
    failed: "Не удалось выгрузить этот чат. Повторите попытку.",
  },
  "Add a task": "Добавить задачу",
  "Needs attention": "Требуют внимания",
  Completed: "Завершены",
  "Remove bot from project": "Убрать бота из проекта",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "Сохранённое приложение удалено. Обновите список приложений, чтобы обновить этот экран.",
      forgetAction: "Забыть приложение на этом устройстве",
      forgetTitle: "Забыть {{appName}} на этом устройстве?",
      forgetMessage:
        "Удаляет сохранённое приложение с этого устройства. Доступ к компьютеру, другие приложения и сопряжения сохраняются. Вы можете добавить его снова по приглашению.",
      forgetConfirm: "Забыть приложение",
      cancel: "Отмена",
      forgetDenied:
        "Здесь нельзя забыть это сохранённое приложение. Обновите список приложений и повторите попытку.",
      forgetUnavailable: "Обновите Amble, чтобы забыть это сохранённое приложение на устройстве.",
      forgetStorageFailed:
        "Не удалось удалить сохранённое приложение. Разблокируйте устройство и повторите попытку.",
      forgetFailed:
        "Не удалось удалить сохранённое приложение. Обновите список приложений и повторите попытку.",
    },
  },
  workspaceNotifications: {
    duration15: "Mute for 15 minutes",
    duration60: "Mute for 1 hour",
    duration120: "Mute for 2 hours",
    duration480: "Mute for 8 hours",
    duration1440: "Mute for 1 day",
  },
  orchestrate: {
    title: "Orchestrate",
    renderError:
      "Orchestrate could not open. Close this dialog and try again. Your chat is still available.",
    cancel: "Cancel",
    saveAsDefault: "Save as default",
    modeHeading: "How should this run?",
    changeMode: "Change",
    taskLabel: "Task",
    attachmentsTravel_one: "This chat's {{count}} attachment travels with the run.",
    attachmentsTravel_other: "This chat's {{count}} attachments travel with the run.",
    attachmentsStayInChat_one:
      "This mode uses the task text. This chat's {{count}} attachment stays in the chat.",
    attachmentsStayInChat_other:
      "This mode uses the task text. This chat's {{count}} attachments stay in the chat.",
    attachmentsUnsupported_one:
      "This mode cannot carry this chat's {{count}} attachment. Remove it, or use On this computer.",
    attachmentsUnsupported_other:
      "This mode cannot carry this chat's {{count}} attachments. Remove them, or use On this computer.",
    section: {
      whereItRuns: "Where it runs",
      models: "Models",
    },
    mode: {
      local: {
        title: "On this computer",
        description: "This chat's agent starts helpers here.",
        unavailableNoChat: "Open a chat to start helpers from it.",
      },
      crossHost: {
        title: "Across computers",
        description: "One computer plans; others do parts.",
        unavailableNoComputer: "Pair another computer to use this.",
      },
      remoteAgent: {
        title: "Remote agent here",
        description: "A model on another computer works on this project.",
      },
    },
    task: {
      local: "What should this chat's agent work on with helpers?",
      crossHost: "What should the coordinator split between computers?",
      remoteAgent: "What should the remote model work on in this project?",
    },
    local: {
      mainAgentLabel: "Main agent",
      mainAgentHint: "Your current chat plans the work and starts helpers.",
      noModel: "The model this chat is using.",
      noChatAgent: "Open a chat to start helpers from it.",
      taskRequired: "Describe the task first.",
      agentBusy: "This agent is busy. Wait for the turn to finish, or stop it.",
      nativeCommandHelpers:
        "Native commands use saved helper models. Restore those models, save this choice as the default, or describe a task instead.",
      helperModelsHint: "Helpers start on this computer with these models.",
      noHelperModels:
        "No helper models saved. The main agent will choose helpers from its own provider.",
      noProviders: "No provider on this computer is ready yet.",
      removeHelper: "Remove helper model {{model}}",
      startHelpers: "Start helpers",
    },
  },
  remoteAgent: {
    modelFromLabel: "Model from",
    modelFromHint: "The model runs on the other computer; its file tools run here.",
    chooseComputer: "Choose a computer",
    chooseModelHint: "Choose a model",
    noOtherComputer: "No other computer is connected to this one.",
    noUsableComputer: "Turn on model sharing on another computer to use its models.",
    noProject: "Сначала откройте проект на этом компьютере.",
    selectionLimit: "This computer already has the maximum of 32 remote models.",
    selectionSaveFailed: "That model could not be saved on this computer.",
    savingSelection: "Saving the model on this computer…",
    capabilityNote:
      "Can read, edit and create files in this project. Terminal commands aren't available to remote models yet.",
    start: "Start remote agent",
    state: {
      ready: "Sharing models",
      loading: "Checking its models…",
      offline: "Offline · reconnect this computer to use its models",
      unsupported: "Needs an update to share models",
      denied: "Model sharing is turned off on that computer",
      noRunnableModel: "No model on it can start an agent here yet.",
    },
    stateSuffix: {
      ready: "Sharing models",
      loading: "Checking…",
      offline: "Offline",
      unsupported: "Update needed",
      denied: "Sharing off",
    },
    blocked: {
      hostUnsupported: "Update this computer to run a model from another one.",
      hostDisconnected: "Connect to this computer to start a remote agent.",
      noComputer: "Pair another computer to use a model that runs there.",
      noSharing: "Turn on model sharing on the other computer.",
      noTask: "Describe the task first.",
      chooseComputer: "Choose the computer that provides the model.",
      chooseModel: "Choose a model from that computer.",
      modelNotSaved: "Saving that model on this computer. Try again in a moment.",
    },
  },
  message: {
    video: {
      play: "Воспроизвести",
      pause: "Пауза",
      mute: "Отключить звук",
      unmute: "Включить звук",
      volume: "Громкость",
    },
  },
  workspace: {
    browser: {
      controls: {
        visualControls: "Визуальные элементы управления",
        visualControlsSurface: "Предпросмотр браузера",
        visualControlsCopied: "Набор визуальных изменений скопирован",
        visualControlsElementUnavailable:
          "Живой предпросмотр не может достичь выбранного элемента здесь; набор изменений доступен только для экспорта.",
      },
    },
    header: {
      actions: {
        publish: "Опубликовать",
      },
    },
  },
  localApps: {
    open: "Открыть приложение",
    start: "Запустить приложение",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Открыто в Studio",
    unavailableProject: "Этот проект сейчас недоступен на этом компьютере.",
    empty: "В этом проекте пока нет приложения для предпросмотра.",
    setUp: "Настроить команды запуска",
    nativeNote:
      "Настольные приложения открываются в собственных окнах. Amble не может вывести на передний план уже запущенное приложение.",
    showDesktop: "Показать рабочий стол и сохранённые приложения",
    backToApps: "Назад к приложениям на этом компьютере",
    status: {
      unavailable: "Недоступно",
      stopped: "Остановлено",
      running: "Запущено в собственном окне",
      ready: "Готово",
      checking: "Проверка готовности",
      notReady: "Запущено, не готово",
      private: "Открывает личный просмотр",
    },
    chooseHost: {
      message: "Выберите компьютер для просмотра.",
      action: "Выбрать компьютер",
    },
  },
  sidebar: {
    tooltips: {
      search: "Находите проекты, чаты, настройки и команды.",
      library: "Просматривайте проекты и возвращайтесь к работе.",
      activity: "Смотрите задачи, которым нужен ваш ответ или проверка.",
      artifacts: "Просматривайте файлы и другие артефакты, сохранённые в чатах.",
      "shared-apps": "Открывайте приложения, доступные этому устройству.",
      history: "Находите и открывайте предыдущие чаты.",
      schedules: "Планируйте задачи и управляйте повторяющейся работой.",
      "new-workspace": "Начните чат, предпросмотр приложения или терминал в рабочей области.",
      dots: "Bots: всегда активные агенты Amble. Поручите задачу агенту — он разделит работу и выполнит её автоматически в фоновом режиме.",
      customize: "Управляйте навыками, плагинами, интеграциями и расширениями.",
      sidebarLayout: "Выберите элементы боковой панели и их порядок.",
      settings: "Управляйте настройками, аккаунтами и подключёнными компьютерами.",
      usage: "Проверяйте квоты аккаунта и использование провайдеров.",
      help: "Найдите справку, сочетания клавиш и инструменты диагностики.",
      more: "Откройте действия рабочих областей, аккаунта, магазина и импорта чатов.",
      addProject: "Создайте проект или добавьте существующий.",
      toggle: "Покажите или скройте боковую панель, чтобы освободить место для работы.",
      importSession: "Импортируйте предыдущий чат агента в Amble.",
      plugin: "Действия и представления от {{name}}.",
    },
    display: {
      workspaceSort: {
        heading: "Сортировка рабочих пространств",
        manual: "Вручную",
        label: "Метка",
      },
      grouping: {
        projectLabel: "Внутри проектов по меткам",
      },
    },
    host: {
      scope: {
        hint: "Эти настройки применяются к этому компьютеру. Переименование при подключении также обновляет имя, которое видят другие устройства; цвет и значок боковой панели задаются на этом устройстве.",
      },
    },
    actions: {
      customize: "Настроить боковую панель",
      collapseSidebar: "Свернуть боковую панель",
      expandSidebar: "Развернуть боковую панель",
      more: "Дополнительные действия",
      navigation: "Основная навигация",
    },
    sections: {
      activity: "Активность",
      sharedApps: "Общий контент",
      yourProjects: "Ваши проекты",
      backToProjects: "Назад к проектам",
    },
    search: {
      placeholder: "Искать что угодно…",
      clear: "Очистить поиск",
      noResults: "Нет результатов по запросу «{{query}}»",
      sections: {
        goTo: "Перейти",
        projects: "Проекты",
        chats: "Чаты",
        settings: "Настройки",
        computers: "Компьютеры",
      },
    },
    projectGroups: {
      moveToGroup: "Переместить в группу",
      removeFromGroup: "Убрать из группы",
      newGroup: "Новая группа",
      rename: "Переименовать группу",
      ungroup: "Разгруппировать",
      actions: {
        menu: "Действия группы {{name}}",
      },
    },
    chatHostFilter: {
      label: "Компьютеры",
      all: "Все компьютеры",
    },
    project: {
      attentionCount_one: "{{count}} рабочая область требует внимания",
      attentionCount_other: "{{count}} рабочих областей требуют внимания",
    },
    workspace: {
      actions: {
        agentsNeedingAttention: "Агенты, требующие внимания",
        openAllRunningChats: "Открыть все запущенные чаты",
        closeFinishedChats_one: "Закрыть завершённый чат ({{count}})",
        closeFinishedChats_other: "Закрыть завершённые чаты ({{count}})",
        closingFinishedChats: "Закрытие завершённых чатов...",
      },
      toasts: {
        closeFinishedChatsDone: "Завершённые чаты закрыты ({{count}})",
        closeFinishedChatsFailed: "Не удалось закрыть некоторые завершённые чаты ({{count}})",
      },
    },
  },
  settings: {
    addons: {
      title: "Дополнения",
      trustedTitle: "Доверенный код",
      trustedDescription:
        "Они работают на этом компьютере и в приложении без изоляции. Устанавливайте только код, которому доверяете.",
      empty: "Дополнения не настроены",
      discoverHint:
        "Просматривайте дополнения, которые добавляют рабочую область или редактор. Просмотр списка не устанавливает и не включает код.",
      sourceLabel: "Источник дополнения",
      sourcePlaceholder: "папка, URL Git или пакет npm",
      sourceHint: "Укажите источник для установки.",
      install: "Установить дополнение",
      installing: "Установка.",
    },
    plugins: {
      types: {
        all: "All",
        tool: "Tool extensions",
        interface: "Interface plugins",
        unknown: "Plugin",
      },
      typeHint:
        "Tool extensions add agent actions. Interface plugins add screens and controls. Both are trusted code.",
      filterLabel: "Type",
      discover: {
        title: "Discover",
        hint: "Browse extensions and community plugins. Listing does not install or enable code.",
      },
      details: {
        action: "Details",
        title: "Plugin details: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} agent actions",
        ownerOnly:
          "Agent actions use Full Access authority. Developer and app-only sessions remain denied.",
        trust: "Installed plugins run trusted code on this computer.",
      },
      states: {
        emptyTool: "No tool extensions installed",
        emptyInterface: "No interface plugins installed",
      },
    },
    aiAgents: {
      agentSoftware: {
        yourAgents: "Ваши агенты",
        yourAgentsHint:
          "Агенты — это инструменты командной строки, работающие с вашим кодом и файлами.",
        browseCatalog: "Открыть каталог агентов",
      },
    },
    providers: {
      actions: {
        setUp: "Настроить",
        setUpNamed: "Настроить {{name}}",
      },
      statuses: {
        notCheckedWhileDisabled: "Не проверяется, пока отключено",
        unavailable: "Недоступно",
        activated: "Активировано",
      },
    },
    ambleTools: {
      computerUse: {
        label: "Управление компьютером",
        hint: "Агенты могут читать приложения этого компьютера и управлять ими. В Windows список приложений их не ограничивает.",
        on: "Включено",
        off: "Выключено",
        loading: "Проверка...",
        failed: "Не удалось прочитать настройку. Повторите попытку на этом компьютере.",
        unsupportedOs:
          "Для управления компьютером нужна macOS {{version}} или новее. Обновите этот компьютер.",
        helperMissing:
          "В этой установке отсутствует встроенный помощник Open Computer Use. Переустановите или обновите Amble и повторите попытку.",
        confirmTitle: "Включить управление компьютером?",
        confirmMessage:
          "Агенты смогут нажимать и вводить текст в приложениях этого компьютера. Добавляйте только те приложения, в которых это приемлемо. В Windows имя совпадает и с заголовками окон, поэтому агенты могут получить доступ к приложениям вне списка, включая Amble, и затем отвечать на запросы подтверждения.",
        confirmAction: "Включить",
        allowlistLabel: "Разрешённые приложения",
        allowlistHint:
          "Одно имя приложения в строке. В Windows имя совпадает и с заголовками окон, поэтому может открыть доступ к другим приложениям, включая Amble.",
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notepad\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "Сохранить",
        browse: "Обзор приложений",
        browseTitle: "Выбор приложений",
        browseSearch: "Поиск приложений",
        browseLoading: "Поиск установленных приложений...",
        browseFailed:
          "Не удалось получить список установленных приложений. Введите названия в поле.",
        browseEmpty: "Нет приложений, подходящих под поиск.",
        browseOther: "Также в вашем списке",
        browseDone: "Готово",
        readOnlyOn: "Включено на этом компьютере",
        readOnlyOff: "Выключено на этом компьютере",
      },
    },
    hostSections: {
      lockedHost: {
        title: "Заблокированный хост",
        label: "Разрешить удалённую работу агентов при блокировке",
        desktopLabel: "Разрешить удалённый рабочий стол при блокировке",
        desktopHint:
          "Устройства с доступом к рабочему столу смогут видеть экран блокировки и управлять им, если это разрешает macOS. Пароль Mac по-прежнему необходим. Оставьте Amble запущенным и не переводите Mac в режим сна.",
        locked: "Хост сейчас заблокирован",
        unlocked: "Хост сейчас разблокирован",
        loading: "Загрузка состояния хоста…",
        enabled: "Включено",
        disabled: "Выключено",
        failed: "Не удалось связаться с хостом.",
      },
      webAccess: {
        title: "Доступ в интернет",
        label: "Доступ в интернет",
        readOnlyOn: "Веб-доступ разрешён",
        readOnlyOff: "Веб-доступ заблокирован",
        confirmTitle: "Отключиться от интернета?",
        confirmMessage:
          "Это остановит ретранслятор и уберёт доступ к этому компьютеру вне сети. Сопряжённые устройства должны находиться в одной локальной сети. Здесь можно снова включить доступ в интернет.",
        confirmAction: "Отключить",
      },
    },
    general: {
      preview: {
        title: "Preview",
        scope:
          "Close idle previews and stop hosted apps on {{computerName}}. Never disables automatic closure for inactivity.",
        local: "LAN idle time limit",
        localHint: "This computer and direct connections. Default: 2 hours.",
        relay: "Relay idle time limit",
        relayHint: "Connections through Relay. Default: 30 minutes.",
        compatibility: "Viewer compatibility",
        olderViewers:
          "Older viewers may keep their own shorter viewing limit. Host cleanup uses these settings; existing pairings are preserved.",
        never: "Never",
        minutes: "{{count}} minutes",
        hours_one: "{{count}} hour",
        hours_other: "{{count}} hours",
        disconnected: "Connect to {{computerName}} to change its Preview time limits.",
        loading: "Loading Preview time limits…",
        saving: "Saving Preview time limits…",
        updateRequired: "Update Amble on {{computerName}} to change its Preview time limits.",
        ownerRequired:
          "Only people with Full Access to {{computerName}} can change its Preview time limits.",
        saveFailed:
          "Could not save Preview time limits. Check the computer connection and try again. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    host: {
      appearance: {
        icon: {
          label: "Значок",
          accessibilityLabel: "Значок, {{value}}",
          autoSystem: "Авто (по системе этого компьютера)",
          upload: "Загрузить свой значок…",
          uploadHint: "Один файл .ico размером до 1 МБ",
          replace: "Заменить изображение…",
          remove: "Удалить изображение",
          uploaded: "Загруженный значок",
          uploading: "Загрузка…",
          errors: {
            HOST_ICON_INVALID: "Выберите один корректный файл .ico. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE: "Выберите файл .ico размером менее 1 МБ. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "Не удалось загрузить значок. Повторите попытку. (HOST_ICON_UPLOAD_FAILED)",
          },
          options: {
            automatic: "Автоматически (ОС)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            laptop: "Ноутбук",
            monitor: "Настольный компьютер",
            server: "Сервер",
          },
        },
        preview: {
          label: "Предпросмотр",
        },
      },
      wake: {
        title: "Wake this computer",
        allow: "Allow remote wake",
        sameNetwork: "Must be on the same local network",
        legacy:
          "No access-level rule has been saved. Existing per-device wake permissions still apply. Changing either control replaces them with this computer-wide rule.",
        loading: "Loading wake settings…",
        unavailable: "Wake settings are unavailable. Reconnect and try again.",
        offline: "This computer is offline. Reconnect to change its wake settings.",
        ownerOnly: "Only people with Full Access can change wake settings.",
        saveFailed: "Could not save wake settings. Reconnect and try again. ({{code}})",
        description: "Use another device on the same local network.",
        setup: "Wake setup",
        setupRequired: "Allow this device to wake {{computer}}.",
        setupConnect: "1. Sign in on each device. Connect while the computer is awake.",
        setupPermission:
          "2. In Settings → Overview, someone with Full Access turns on Allow remote wake.",
        setupLegacyPermission:
          "2. Update Amble on the computer, then someone with Full Access turns on Allow remote wake in Settings → Overview.",
        setupHardware:
          "3. Enable Wake-on-LAN in the computer's firmware and network adapter settings.",
        setupRemembered:
          "Setup survives app restarts. Signing out or removing the account clears it.",
        setupSleeping: "The sleeping computer doesn't need to check sign-in.",
      },
      modelOrchestration: {
        saveError: "Unable to save orchestration settings",
        crossHost: {
          sectionTitle: "Подключённые устройства",
          empty: "Сопрягите другой компьютер, чтобы распределять работу между устройствами",
          approvalRequired: "Needs access",
          coordinatorBadge: "coordinator",
          enable: "Делегировать {{host}}",
          noProviders: "Подключите провайдера на {{host}}, чтобы выбрать модели",
          offlineHint: "{{host}} сейчас не подключён",
          addModel: "Добавить модель субагента",
          removeModel: "Удалить субагента {{model}} на {{host}}",
          unavailable: "{{model}} отсутствует в каталоге провайдеров {{host}}",
          workspaceOn: "Workspace on {{host}}",
        },
        crossHostTask: {
          open: "Запустить задачу",
          openHint: "Запустите агента на каждом выбранном устройстве",
          title: "Запуск на нескольких устройствах",
          run: "Запустить",
          running: "Запуск...",
          failed: "Ошибка: {{message}}",
          plannedWork: "Запланированная работа",
          workerLimit: "Remove subagent models to stay within the run limit",
          resultsTitle: "Результаты",
          resultRefresh: "Обновить результаты",
          resultStatus: "Статус: {{status}}",
          resultChanges: "Изменённые файлы",
          resultNoChanges: "Файлы не изменялись",
          resultOpen: "Открыть чат",
          resultOffline: "Устройство не в сети — только статус",
          conflictTitle: "Другое устройство уже работает здесь",
          conflictRow: "{{host}} удерживает {{claims}} активных заявок на этом репозитории и ветке",
          conflictHint:
            "Продолжение может привести к пересекающимся правкам. Amble никогда не сливает автоматически.",
          conflictConfirm: "Всё равно продолжить",
          problem: {
            "host-not-selected": "устройство не выбрано",
            "host-disconnected": "устройство не подключено",
            "empty-prompt": "пустая задача",
            "missing-model": "нет модели субагента",
            "missing-workspace": "рабочая область не выбрана",
          },
        },
      },
      remoteDesktop: {
        liveStatus: {
          connected: "Подключено",
          offline: "Не в сети",
        },
        unavailableOffline: "Connect to this host to manage remote desktop",
        unavailableNotInstalled: "Install the remote desktop extension to manage streaming",
        apps: {
          title: "Streamable apps",
          projectsLabel: "Projects",
          projectsHint:
            "Where this app appears in project previews. Streaming access stays the same.",
          allProjects: "All projects",
          selectedProjects: "Selected projects",
          searchProjects: "Search projects",
          noProjects: "No matching projects on this computer.",
          chooseProject: "Choose at least one project, or select All projects.",
          unavailableProjectName: "Unavailable project",
          unavailableProjectHint: "Saved ID {{id}}. Uncheck to remove it.",
          clearProjectSearch: "Clear project search",
          selectedCount_one: "{{count}} selected",
          selectedCount_other: "{{count}} selected",
          scopeLabel: "Projects: {{scope}}",
          scopeOtherProjects: "Other projects only",
          scopeMore_one: "+{{count}} more",
          scopeMore_other: "+{{count}} more",
          scopeUnavailable_one: "{{count}} unavailable project",
          scopeUnavailable_other: "{{count}} unavailable projects",
          empty: "No streamable apps yet. Add an app to stream it.",
          edit: "Edit",
          addTitle: "Add streamable app",
          editTitle: "Edit streamable app",
          kindLabel: "Kind",
          targetLabel: "Target",
          targetHintUnity: "App bundle, launcher, or executable on the host",
          targetHintFile: "File or command target on the host",
          browseAction: "Browse apps",
          labelLabel: "Label",
          save: "Save",
          removeTitle: "Remove streamable app?",
          removeMessage: 'Remove "{{name}}"?',
          removeConfirm: "Remove",
        },
        errors: {
          saveTitle: "Unable to save remote desktop settings",
          connectionBusy:
            "The connection to this computer was reset before the change was saved. Nothing was changed. Wait a moment and try again. Support code: {{code}}",
        },
      },
      daemon: {
        rename: {
          unsupported:
            "Версия Amble на этом компьютере не позволяет переименовать его в сети. Обновите Amble на этом компьютере и повторите попытку.",
          offlineNote:
            "Имя изменено здесь. Этот компьютер не в сети, поэтому его имя в сети не изменилось.",
        },
      },
    },
  },
} as const;

export const zhCNPorted = {
  scheduleForm: {
    makeChanges: "Change the task or cadence to save this schedule.",
    chooseHost: "Choose a computer to create this schedule.",
    chooseProject: "Choose a project to create this schedule.",
    chooseAgent: "Choose an agent to create this schedule.",
    describeTask: "Describe the task to schedule.",
    chooseWorkspace: "Choose an available workspace.",
    chooseModel: "Choose an available model.",
    checkCadence: "Check the schedule cadence.",
    availability: "Your computer must be available when the task runs.",
  },
  idleChatUnload: {
    title: "卸载空闲聊天",
    hint: "关闭空闲聊天的代理软件，释放这台电脑的内存。已保存的聊天会在你发送下一条消息时恢复。",
    off: "关闭",
    minutes: "{{count}} 分钟",
    unloaded: "聊天已从内存中卸载。",
    retained: "未卸载。该聊天正忙、正在等待输入或有进行中的工作。",
    failed: "无法卸载此聊天。请重试。",
  },
  "Add a task": "添加任务",
  "Needs attention": "需要关注",
  Completed: "已完成",
  "Remove bot from project": "从项目中移除机器人",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed: "已移除保存的应用。请刷新应用列表以更新此视图。",
      forgetAction: "在此设备上忘记应用",
      forgetTitle: "在此设备上忘记{{appName}}？",
      forgetMessage:
        "从此设备移除已保存的应用。主机访问权限、其他应用和电脑配对保持不变。你可以通过邀请重新添加它。",
      forgetConfirm: "忘记应用",
      cancel: "取消",
      forgetDenied: "无法在此处忘记这个已保存的应用。请刷新应用列表后重试。",
      forgetUnavailable: "请更新Amble，以在此设备上忘记这个已保存的应用。",
      forgetStorageFailed: "无法移除已保存的应用。请解锁此设备后重试。",
      forgetFailed: "无法移除已保存的应用。请刷新应用列表后重试。",
    },
  },
  workspaceNotifications: {
    duration15: "静音 15 分钟",
    duration60: "静音 1 小时",
    duration120: "静音 2 小时",
    duration480: "静音 8 小时",
    duration1440: "静音 1 天",
  },
  orchestrate: {
    title: "编排",
    renderError:
      "Orchestrate could not open. Close this dialog and try again. Your chat is still available.",
    cancel: "取消",
    saveAsDefault: "保存为默认",
    modeHeading: "这次任务应如何运行？",
    changeMode: "更改",
    taskLabel: "任务",
    attachmentsTravel_one: "此对话的 {{count}} 个附件会随任务一起传递。",
    attachmentsTravel_other: "此对话的 {{count}} 个附件会随任务一起传递。",
    attachmentsStayInChat_one: "此模式使用任务文本。此对话的 {{count}} 个附件会留在对话中。",
    attachmentsStayInChat_other: "此模式使用任务文本。此对话的 {{count}} 个附件会留在对话中。",
    attachmentsUnsupported_one:
      "此模式无法携带此对话的 {{count}} 个附件。请移除它们，或改用“在此计算机上”。",
    attachmentsUnsupported_other:
      "此模式无法携带此对话的 {{count}} 个附件。请移除它们，或改用“在此计算机上”。",
    section: {
      whereItRuns: "运行位置",
      models: "模型",
    },
    mode: {
      local: {
        title: "在此计算机上",
        description: "此对话的智能体在此启动辅助智能体。",
        unavailableNoChat: "请打开一个对话，再从它启动辅助智能体。",
      },
      crossHost: {
        title: "跨多台计算机",
        description: "一台计算机负责规划，其他计算机分担部分工作。",
        unavailableNoComputer: "请配对另一台计算机后才能使用此选项。",
      },
      remoteAgent: {
        title: "在此使用远程智能体",
        description: "另一台计算机上的模型会处理此项目。",
      },
    },
    task: {
      local: "此对话的智能体应与辅助智能体一起做什么？",
      crossHost: "协调者应如何在各计算机之间分配工作？",
      remoteAgent: "远程模型应在此项目中做什么？",
    },
    local: {
      mainAgentLabel: "主智能体",
      mainAgentHint: "你当前的对话负责规划工作并启动辅助智能体。",
      noModel: "此对话正在使用的模型。",
      noChatAgent: "请打开一个对话，再从它启动辅助智能体。",
      taskRequired: "请先描述任务。",
      agentBusy: "此智能体正忙。请等待本轮结束，或停止它。",
      nativeCommandHelpers:
        "原生命令使用已保存的辅助模型。请恢复这些模型，将当前选择保存为默认值，或改为描述任务。",
      helperModelsHint: "辅助智能体将在此计算机上使用这些模型启动。",
      noHelperModels: "尚未保存辅助模型。主智能体会从自己的提供方中选择辅助智能体。",
      noProviders: "此计算机上还没有可用的提供方。",
      removeHelper: "移除辅助模型 {{model}}",
      startHelpers: "启动辅助智能体",
    },
  },
  remoteAgent: {
    modelFromLabel: "Model from",
    modelFromHint: "The model runs on the other computer; its file tools run here.",
    chooseComputer: "Choose a computer",
    chooseModelHint: "Choose a model",
    noOtherComputer: "No other computer is connected to this one.",
    noUsableComputer: "Turn on model sharing on another computer to use its models.",
    noProject: "请先在此计算机上打开一个项目。",
    selectionLimit: "This computer already has the maximum of 32 remote models.",
    selectionSaveFailed: "That model could not be saved on this computer.",
    savingSelection: "Saving the model on this computer…",
    capabilityNote:
      "Can read, edit and create files in this project. Terminal commands aren't available to remote models yet.",
    start: "Start remote agent",
    state: {
      ready: "Sharing models",
      loading: "Checking its models…",
      offline: "Offline · reconnect this computer to use its models",
      unsupported: "Needs an update to share models",
      denied: "Model sharing is turned off on that computer",
      noRunnableModel: "No model on it can start an agent here yet.",
    },
    stateSuffix: {
      ready: "Sharing models",
      loading: "Checking…",
      offline: "Offline",
      unsupported: "Update needed",
      denied: "Sharing off",
    },
    blocked: {
      hostUnsupported: "Update this computer to run a model from another one.",
      hostDisconnected: "Connect to this computer to start a remote agent.",
      noComputer: "Pair another computer to use a model that runs there.",
      noSharing: "Turn on model sharing on the other computer.",
      noTask: "Describe the task first.",
      chooseComputer: "Choose the computer that provides the model.",
      chooseModel: "Choose a model from that computer.",
      modelNotSaved: "Saving that model on this computer. Try again in a moment.",
    },
  },
  message: {
    video: {
      play: "播放",
      pause: "暂停",
      mute: "静音",
      unmute: "取消静音",
      volume: "音量",
    },
  },
  workspace: {
    browser: {
      controls: {
        visualControls: "可视化控件",
        visualControlsSurface: "浏览器预览",
        visualControlsCopied: "已复制可视化更改集",
        visualControlsElementUnavailable: "此处实时预览无法访问所选元素，更改集仅可导出。",
      },
    },
    header: {
      actions: {
        publish: "发布",
      },
    },
  },
  localApps: {
    open: "打开应用",
    start: "启动应用",
    actionFor: "{{action}}：{{name}}",
    openInStudio: "已在 Studio 中打开",
    unavailableProject: "此项目目前在这台电脑上不可用。",
    empty: "此项目还没有可预览的应用。",
    setUp: "设置启动命令",
    nativeNote: "桌面应用会在各自的窗口中打开。Amble 无法将已在运行的应用切换到前台。",
    showDesktop: "显示桌面和已保存的应用",
    backToApps: "返回此电脑上的应用",
    status: {
      unavailable: "不可用",
      stopped: "已停止",
      running: "在自己的窗口中运行",
      ready: "就绪",
      checking: "正在检查就绪状态",
      notReady: "正在运行，未就绪",
      private: "打开私有视图",
    },
    chooseHost: {
      message: "选择要查看的电脑。",
      action: "选择电脑",
    },
  },
  sidebar: {
    tooltips: {
      search: "查找项目、聊天、设置和命令。",
      library: "浏览项目并继续工作。",
      activity: "查看需要你回复或等待审核的工作。",
      artifacts: "浏览聊天中保存的文件和其他产物。",
      "shared-apps": "打开与此设备共享的应用。",
      history: "查找并重新打开以前的聊天。",
      schedules: "安排任务并管理定期工作。",
      "new-workspace": "在工作区中开始聊天、应用预览或终端。",
      dots: "Bots：Amble 的常驻智能体。把任务交给智能体，它会拆分工作并在后台自动完成。",
      customize: "管理技能、插件、集成和扩展。",
      sidebarLayout: "选择侧边栏显示的项目及其顺序。",
      settings: "管理偏好设置、账户和已连接的电脑。",
      usage: "查看账户额度和提供商用量。",
      help: "查找帮助、键盘快捷键和故障排查工具。",
      more: "打开工作区、账户、市场和聊天导入操作。",
      addProject: "创建项目或添加现有项目。",
      toggle: "显示或隐藏侧边栏以调整工作空间。",
      importSession: "将以前的智能体聊天导入 Amble。",
      plugin: "由 {{name}} 提供的操作和视图。",
    },
    display: {
      workspaceSort: {
        heading: "工作区排序",
        manual: "手动",
        label: "标签",
      },
      grouping: {
        projectLabel: "在项目内按标签分组",
      },
    },
    host: {
      scope: {
        hint: "这些设置适用于这台电脑。连接时重命名也会更新其他设备看到的名称；颜色和侧边栏标记在此设备上设置。",
      },
    },
    actions: {
      customize: "自定义侧边栏",
      collapseSidebar: "收起侧栏",
      expandSidebar: "展开侧栏",
      more: "更多选项",
      navigation: "主导航",
    },
    sections: {
      activity: "活动",
      sharedApps: "共享内容",
      yourProjects: "你的项目",
      backToProjects: "返回你的项目",
    },
    search: {
      placeholder: "搜索任何内容…",
      clear: "清除搜索",
      noResults: "没有与“{{query}}”匹配的结果",
      sections: {
        goTo: "前往",
        projects: "项目",
        chats: "对话",
        settings: "设置",
        computers: "电脑",
      },
    },
    projectGroups: {
      moveToGroup: "移到分组",
      removeFromGroup: "从分组移除",
      newGroup: "新建分组",
      rename: "重命名分组",
      ungroup: "取消分组",
      actions: {
        menu: "{{name}} 的分组操作",
      },
    },
    chatHostFilter: {
      label: "电脑",
      all: "所有电脑",
    },
    project: {
      attentionCount_one: "{{count}} 个工作区需要处理",
      attentionCount_other: "{{count}} 个工作区需要处理",
    },
    workspace: {
      actions: {
        agentsNeedingAttention: "需要关注的智能体",
        openAllRunningChats: "打开所有运行中的聊天",
        closeFinishedChats_one: "关闭已完成的聊天 ({{count}})",
        closeFinishedChats_other: "关闭已完成的聊天 ({{count}})",
        closingFinishedChats: "正在关闭已完成的聊天...",
      },
      toasts: {
        closeFinishedChatsDone: "已关闭完成的聊天 ({{count}})",
        closeFinishedChatsFailed: "部分已完成的聊天无法关闭 ({{count}})",
      },
    },
  },
  settings: {
    addons: {
      title: "附加组件",
      trustedTitle: "受信任的代码",
      trustedDescription: "它们在此计算机和应用内运行，没有沙箱隔离。请只安装你信任的代码。",
      empty: "未配置附加组件",
      discoverHint: "浏览可添加工作区或编辑器的附加组件。仅浏览不会安装或启用代码。",
      sourceLabel: "附加组件来源",
      sourcePlaceholder: "文件夹、Git URL 或 npm 包",
      sourceHint: "输入要安装的来源。",
      install: "安装附加组件",
      installing: "正在安装。",
    },
    plugins: {
      types: {
        all: "All",
        tool: "Tool extensions",
        interface: "Interface plugins",
        unknown: "Plugin",
      },
      typeHint:
        "Tool extensions add agent actions. Interface plugins add screens and controls. Both are trusted code.",
      filterLabel: "Type",
      discover: {
        title: "Discover",
        hint: "Browse extensions and community plugins. Listing does not install or enable code.",
      },
      details: {
        action: "Details",
        title: "Plugin details: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} agent actions",
        ownerOnly:
          "Agent actions use Full Access authority. Developer and app-only sessions remain denied.",
        trust: "Installed plugins run trusted code on this computer.",
      },
      states: {
        emptyTool: "No tool extensions installed",
        emptyInterface: "No interface plugins installed",
      },
    },
    aiAgents: {
      agentSoftware: {
        yourAgents: "你的代理",
        yourAgentsHint: "代理是处理代码和文件的命令行工具。",
        browseCatalog: "浏览代理目录",
      },
    },
    providers: {
      actions: {
        setUp: "设置",
        setUpNamed: "设置 {{name}}",
      },
      statuses: {
        notCheckedWhileDisabled: "禁用时不检查",
        unavailable: "不可用",
        activated: "已激活",
      },
    },
    ambleTools: {
      computerUse: {
        label: "电脑操作",
        hint: "智能体可以读取并操作这台电脑上的桌面应用。在 Windows 上，应用列表无法限制它们。",
        on: "已开启",
        off: "已关闭",
        loading: "正在检查...",
        failed: "无法读取该设置。请在此电脑上重试。",
        unsupportedOs: "电脑操作需要 macOS {{version}} 或更高版本。请更新此电脑后再使用。",
        helperMissing:
          "此安装缺少内置的 Open Computer Use 辅助程序。请重新安装或更新 Amble 后重试。",
        confirmTitle: "开启电脑操作？",
        confirmMessage:
          "智能体将能够在这台电脑的应用中点击和输入。请只添加你放心的应用。在 Windows 上，名称还会匹配窗口标题，因此智能体可以访问未列出的应用（包括 Amble），进而回应批准请求。",
        confirmAction: "开启",
        allowlistLabel: "允许的应用",
        allowlistHint:
          "每行一个应用名称。在 Windows 上，名称还会匹配窗口标题，因此可能访问其他应用，包括 Amble。",
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notepad\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "保存",
        browse: "浏览应用",
        browseTitle: "选择应用",
        browseSearch: "搜索应用",
        browseLoading: "正在查找已安装的应用...",
        browseFailed: "无法列出已安装的应用。请改为在输入框中输入名称。",
        browseEmpty: "没有与搜索匹配的应用。",
        browseOther: "列表中的其他应用",
        browseDone: "完成",
        readOnlyOn: "已在此电脑上开启",
        readOnlyOff: "已在此电脑上关闭",
      },
    },
    hostSections: {
      lockedHost: {
        title: "锁定的主机",
        label: "允许锁定时远程使用智能体",
        desktopLabel: "允许锁定时使用远程桌面",
        desktopHint:
          "在 macOS 允许的情况下，具有桌面访问权限的设备可以查看和控制锁定屏幕。仍需输入 Mac 密码。请保持 Amble 运行，并避免 Mac 进入睡眠。",
        locked: "主机当前已锁定",
        unlocked: "主机当前未锁定",
        loading: "正在加载主机状态…",
        enabled: "已启用",
        disabled: "已停用",
        failed: "无法连接到主机。",
      },
      webAccess: {
        title: "网页访问",
        label: "网页访问",
        readOnlyOn: "网页访问已允许",
        readOnlyOff: "网页访问已阻止",
        confirmTitle: "断开与网络的连接？",
        confirmMessage:
          "这将停止中继并移除对此外部网络的访问。已配对设备必须位于同一本地网络。你可以在这里重新开启网页访问。",
        confirmAction: "断开",
      },
    },
    general: {
      preview: {
        title: "Preview",
        scope:
          "Close idle previews and stop hosted apps on {{computerName}}. Never disables automatic closure for inactivity.",
        local: "LAN idle time limit",
        localHint: "This computer and direct connections. Default: 2 hours.",
        relay: "Relay idle time limit",
        relayHint: "Connections through Relay. Default: 30 minutes.",
        compatibility: "Viewer compatibility",
        olderViewers:
          "Older viewers may keep their own shorter viewing limit. Host cleanup uses these settings; existing pairings are preserved.",
        never: "Never",
        minutes: "{{count}} minutes",
        hours_one: "{{count}} hour",
        hours_other: "{{count}} hours",
        disconnected: "Connect to {{computerName}} to change its Preview time limits.",
        loading: "Loading Preview time limits…",
        saving: "Saving Preview time limits…",
        updateRequired: "Update Amble on {{computerName}} to change its Preview time limits.",
        ownerRequired:
          "Only people with Full Access to {{computerName}} can change its Preview time limits.",
        saveFailed:
          "Could not save Preview time limits. Check the computer connection and try again. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    host: {
      appearance: {
        icon: {
          label: "图标",
          accessibilityLabel: "图标，{{value}}",
          autoSystem: "自动（匹配此电脑的系统）",
          upload: "上传自定义图标…",
          uploadHint: "一个 .ico 文件，最大 1 MB",
          replace: "替换图片…",
          remove: "移除图片",
          uploaded: "已上传的图标",
          uploading: "正在上传…",
          errors: {
            HOST_ICON_INVALID: "请选择一个有效的 .ico 文件。 (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE: "请选择小于 1 MB 的 .ico 文件。 (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED: "无法上传图标。请重试。 (HOST_ICON_UPLOAD_FAILED)",
          },
          options: {
            automatic: "自动（操作系统）",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            laptop: "笔记本电脑",
            monitor: "台式电脑",
            server: "服务器",
          },
        },
        preview: {
          label: "预览",
        },
      },
      wake: {
        title: "Wake this computer",
        allow: "Allow remote wake",
        sameNetwork: "Must be on the same local network",
        legacy:
          "No access-level rule has been saved. Existing per-device wake permissions still apply. Changing either control replaces them with this computer-wide rule.",
        loading: "Loading wake settings…",
        unavailable: "Wake settings are unavailable. Reconnect and try again.",
        offline: "This computer is offline. Reconnect to change its wake settings.",
        ownerOnly: "Only people with Full Access can change wake settings.",
        saveFailed: "Could not save wake settings. Reconnect and try again. ({{code}})",
        description: "Use another device on the same local network.",
        setup: "Wake setup",
        setupRequired: "Allow this device to wake {{computer}}.",
        setupConnect: "1. Sign in on each device. Connect while the computer is awake.",
        setupPermission:
          "2. In Settings → Overview, someone with Full Access turns on Allow remote wake.",
        setupLegacyPermission:
          "2. Update Amble on the computer, then someone with Full Access turns on Allow remote wake in Settings → Overview.",
        setupHardware:
          "3. Enable Wake-on-LAN in the computer's firmware and network adapter settings.",
        setupRemembered:
          "Setup survives app restarts. Signing out or removing the account clears it.",
        setupSleeping: "The sleeping computer doesn't need to check sign-in.",
      },
      modelOrchestration: {
        saveError: "Unable to save orchestration settings",
        crossHost: {
          sectionTitle: "已连接的设备",
          empty: "配对另一台电脑即可跨设备委派工作",
          approvalRequired: "Needs access",
          coordinatorBadge: "coordinator",
          enable: "委派给 {{host}}",
          noProviders: "在 {{host}} 上连接提供商以选择模型",
          offlineHint: "{{host}} 当前未连接",
          addModel: "添加子代理模型",
          removeModel: "移除 {{host}} 上的子代理 {{model}}",
          unavailable: "{{model}} 不在 {{host}} 的提供商目录中",
          workspaceOn: "Workspace on {{host}}",
        },
        crossHostTask: {
          open: "运行任务",
          openHint: "在每台所选设备上启动一个代理",
          title: "跨设备运行",
          run: "运行",
          running: "正在启动...",
          failed: "失败：{{message}}",
          plannedWork: "已规划的工作",
          workerLimit: "请移除子代理模型以保持在执行上限内",
          resultsTitle: "结果",
          resultRefresh: "刷新结果",
          resultStatus: "状态：{{status}}",
          resultChanges: "更改的文件",
          resultNoChanges: "没有文件更改",
          resultOpen: "打开聊天",
          resultOffline: "设备离线——仅显示状态",
          conflictTitle: "另一台设备正在此处工作",
          conflictRow: "{{host}} 在此仓库和分支上持有 {{claims}} 个有效声明",
          conflictHint: "继续可能导致编辑重叠。Amble 从不自动合并。",
          conflictConfirm: "仍然继续",
          problem: {
            "host-not-selected": "未选择设备",
            "host-disconnected": "设备未连接",
            "empty-prompt": "任务为空",
            "missing-model": "没有子代理模型",
            "missing-workspace": "未选择工作区",
          },
        },
      },
      remoteDesktop: {
        liveStatus: {
          connected: "已连接",
          offline: "离线",
        },
        unavailableOffline: "Connect to this host to manage remote desktop",
        unavailableNotInstalled: "Install the remote desktop extension to manage streaming",
        apps: {
          title: "Streamable apps",
          projectsLabel: "Projects",
          projectsHint:
            "Where this app appears in project previews. Streaming access stays the same.",
          allProjects: "All projects",
          selectedProjects: "Selected projects",
          searchProjects: "Search projects",
          noProjects: "No matching projects on this computer.",
          chooseProject: "Choose at least one project, or select All projects.",
          unavailableProjectName: "Unavailable project",
          unavailableProjectHint: "Saved ID {{id}}. Uncheck to remove it.",
          clearProjectSearch: "Clear project search",
          selectedCount_one: "{{count}} selected",
          selectedCount_other: "{{count}} selected",
          scopeLabel: "Projects: {{scope}}",
          scopeOtherProjects: "Other projects only",
          scopeMore_one: "+{{count}} more",
          scopeMore_other: "+{{count}} more",
          scopeUnavailable_one: "{{count}} unavailable project",
          scopeUnavailable_other: "{{count}} unavailable projects",
          empty: "No streamable apps yet. Add an app to stream it.",
          edit: "Edit",
          addTitle: "Add streamable app",
          editTitle: "Edit streamable app",
          kindLabel: "Kind",
          targetLabel: "Target",
          targetHintUnity: "App bundle, launcher, or executable on the host",
          targetHintFile: "File or command target on the host",
          browseAction: "Browse apps",
          labelLabel: "Label",
          save: "Save",
          removeTitle: "Remove streamable app?",
          removeMessage: 'Remove "{{name}}"?',
          removeConfirm: "Remove",
        },
        errors: {
          saveTitle: "Unable to save remote desktop settings",
          connectionBusy:
            "The connection to this computer was reset before the change was saved. Nothing was changed. Wait a moment and try again. Support code: {{code}}",
        },
      },
      daemon: {
        rename: {
          unsupported:
            "此电脑上的 Amble 版本无法在网络上重命名。请更新该电脑上的 Amble，然后重试。",
          offlineNote: "已在此处重命名。此电脑处于离线状态，网络上的名称未更改。",
        },
      },
    },
  },
} as const;
