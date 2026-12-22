// Strings the pre-Paseo Amble resources defined for ported features (review packet, verification runs,
// compare implementations, spreadsheet preview, model selector, downloads, subagents, UI recovery, ...)
// that the first port left out, so those screens rendered raw keys. Only keys the current
// locales lack are listed; core and earlier ported values win.

export const enRestored = {
  uiRecovery: {
    openProjects: "Open Projects",
    workspaceMissing:
      "This workspace is no longer listed. It may have been archived, removed, or not loaded.",
    noMatchingAddons: "No add-ons match these filters.",
    interfaceSavesImmediately: "Choosing an interface saves it immediately on this device.",
    saveAndContinue: "Save and continue",
    accessSaveHint:
      "Save and continue applies changes to this computer’s name and access settings.",
    overwriteTitle: "Overwrite the version on this computer?",
    overwriteMessage: "The version on this computer will be replaced by your unsaved draft.",
    addFolderTitle: "Add project",
    addFolderMessage: "Add this folder to Projects? {{path}}",
  },
  idleChatUnload: {
    action: "Unload from memory",
  },
  bots: {
    newBot: "New bot",
    deleteBot: "Delete bot",
    hostBrowserUnavailable:
      "The browser on this computer could not start. Retry, or check that the computer is running and has its browser installed.",
    hostBrowserAllow: "Allow automation of this computer’s browser",
    hostBrowserHint:
      "This specialist uses the browser on its own computer. Allowing it opens a browser tab there.",
  },
  "Give this bot a task": "Give this bot a task",
  "Choose an outcome and when to check in.": "Choose an outcome and when to check in.",
  "Refreshing tasks…": "Refreshing tasks…",
  "{{count}} more tasks": "{{count}} more tasks",
  "Active tasks": "Active tasks",
  Scheduled: "Scheduled",
  "Task options": "Task options",
  "Task actions: {{name}}": "Task actions: {{name}}",
  "Task details": "Task details",
  "Hide task details": "Hide task details",
  "Bot actions: {{name}}": "Bot actions: {{name}}",
  "Hide task form": "Hide task form",
  compareImplementations: {
    title: "Compare implementations",
    experimental: "Experimental",
    hint: "Try the same task with two agents in separate worktrees. Saved comparisons stay available when turned off.",
    startEntry: "Try two ways",
    savedEntry: "Saved comparisons",
    back: "Back to workspace",
    readOnly:
      "This experiment is off. Saved comparisons are read-only; the runs remain in their workspaces.",
    unavailable: "To use comparisons, open a project on a connected computer you own.",
    loading: "Loading saved comparisons…",
    task: "Task",
    taskPlaceholder: "Describe the task both agents should try",
    profile: "Approach {{side}} profile",
    profilePlaceholder: "Choose an agent profile",
    noProfiles: "Configure an agent profile in Settings > AI & agents > Agent software.",
    cost: "Two runs use roughly twice the provider usage. Each runs in its own worktree.",
    cleanBase:
      "Start from a clean branch with committed changes. Uncommitted files are not copied.",
    start: "Start two runs",
    refresh: "Refresh runs",
    empty: "No saved comparisons for this workspace.",
    approach: "Approach {{side}}",
    base: "Base {{head}} · target {{branch}}",
    openRun: "Open run",
    changes: "Changes",
    stop: "Stop this run",
    use: "Use this one",
    useTitle: "Integrate approach {{side}}?",
    useMessage:
      "Merge this approach's committed changes into {{branch}}. Both runs must be stopped and both checkouts clean. The other worktree is kept.",
    cancel: "Cancel",
    archive: "Archive other run",
    archiveTitle: "Archive the other run?",
    archiveMessage:
      "Archive its agent and workspace. Amble may remove this managed worktree. Uncommitted changes require recovery in the workspace first.",
    recovery:
      "Open the runs to check unknown outcomes or resolve Git conflicts. No action is retried automatically.",
    refreshFirst:
      "Stop both runs, review Changes and test results, then Refresh runs before choosing.",
    historicalTests: "Tests: {{status}} · recorded {{time}} · current content not verified",
    noTests: "Tests: unavailable. Run Tests in this run's workspace.",
    needsInput: "Needs your input",
    testStatuses: {
      running: "running",
      passed: "passed",
      failed: "failed",
      cancelled: "cancelled",
      unknown: "unknown",
    },
    diffLoading: "Loading changes…",
    diffUnavailable:
      "Changes are unavailable. Open this run's Changes view to check access and limits.",
    diffEmpty: "No changes reported against the captured base.",
    operationError:
      "Comparison action could not finish ({{code}}). Check this computer and both workspaces before continuing.",
    phases: {
      preparing: "Preparing worktrees",
      running: "Runs started",
      review: "Ready to compare",
      integrating: "Integration outcome pending",
      integrated: "Selected approach integrated",
      unknown: "Outcome unknown",
    },
    statuses: {
      pending: "Allocation pending",
      prepared: "Worktree ready",
      starting: "Starting",
      initializing: "Initializing",
      running: "Working",
      idle: "Stopped",
      error: "Run error",
      closed: "Closed",
      unknown: "Unknown",
      archived: "Archived",
    },
  },
  verificationRuns: {
    refresh: "Refresh history",
    linkConversation: "Link current conversation",
    offline: "Connect to this computer to review saved test runs.",
    denied: "Access to saved runs is no longer available for this workspace.",
    artifactCaptured: "Captured {{time}}",
    referenceSaved: "Referenced {{time}}",
    title: "Saved test runs",
    localOnly: "Saved on this device. Outcomes are historical; current content is not verified.",
    empty: "No saved test runs for this workspace.",
    checking: "Checking access?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Saved runs cannot be accessed with this connection.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? History could not be saved. The receipt is retained for retry.",
    latest: "Latest run",
    select: "Review this run",
    selected: "Selected for review",
    forget: "Forget",
    forgetTitle: "Forget this saved run?",
    forgetMessage: "Removes this device's saved metadata. Tests, conversations and files are kept.",
    cancel: "Cancel",
    openConversation: "Open conversation",
    openArtifact: "Preview saved artifact",
    refsUnavailable: "Saved references are unavailable or no longer authorized.",
    link: "Link selected screenshots",
    linked: "Selected saved references linked.",
    missing: "Unsent or missing screenshots cannot be saved as history references.",
    pending: "Result not reported",
    captured: "Saved {{time}}",
    finished: "Finished {{time}}",
    started: "Started {{time}}",
  },
  artifactsLibrary: {
    published: "Published",
    timeFrame: "Time frame",
    timeFrames: {
      last30: "Last 30 days",
      last60: "Last 60 days",
      last90: "Last 90 days",
      all: "All time",
    },
    emptyTimeFrame: "No artifacts in this time frame",
    filters: "Filters and order",
    title: "Artifacts",
    thumbnailLoading: "Loading thumbnail...",
    thumbnailUnavailable: "Thumbnail unavailable",
    search: "Search by name, project, workspace, or file path",
    searchMore: "Find more",
    moreAvailable: "Find more to continue searching saved conversations.",
    clearSearch: "Clear artifact search",
    clearFilters: "Clear filters",
    computer: "Computer",
    project: "Project",
    workspace: "Workspace",
    type: "Type",
    sort: "Order",
    allComputers: "All computers",
    allProjects: "All projects",
    allWorkspaces: "All workspaces",
    allTypes: "All types",
    all: "All artifacts",
    favorites: "Favorites",
    favorite: "Favorite {{name}}",
    unfavorite: "Remove {{name}} from favorites",
    preview: "Preview {{name}}",
    conversation: "Open conversation for {{name}}",
    refresh: "Refresh",
    retry: "Try again",
    opening: "Opening artifact…",
    unavailable: "This artifact is no longer available.",
    empty: "No artifacts in saved conversations yet",
    noMatches: "No artifacts match these filters",
    loading: "Looking through saved conversations…",
    incomplete: "Some computers could not be searched. Reconnect and refresh to try again.",
    connect: "Connect a computer from Projects to browse its artifacts",
    openLibrary: "Open Projects",
    results_one: "{{count}} artifact · dates show latest saved reference",
    results_other: "{{count}} artifacts · dates show latest saved reference",
    resultsSoFar_one: "{{count}} artifact so far · search is incomplete",
    resultsSoFar_other: "{{count}} artifacts so far · search is incomplete",
    sortOrder: {
      latest: "Latest first",
      oldest: "Oldest first",
      name: "Name A–Z",
    },
    archive: "Archive",
    archived: "Archived",
    restore: "Restore",
    delete: "Delete",
    cancel: "Cancel",
    deleteConfirm: "Delete this artifact and all its versions? This cannot be undone.",
    kind: {
      generated: "Created by agent",
      working: "Working files",
      screenshot: "Screenshots",
      recording: "Recordings",
      file: "Shared files",
    },
    subtitle: "Files from saved conversations, and items agents published",
    previewPublished: "Preview published {{name}}",
    publishedAll: "All published",
    publishedType: "Published: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "Image",
      diagram: "Diagram",
    },
    showArchived: "Show archived published",
    publishedLoadFailed: "Published items on {{computer}} couldn't be loaded.",
    publishedRetry: "Retry published items on {{computer}}",
    publishedUnlinked:
      "Hidden published items: {{count}}. Published items aren't linked to a project or workspace.",
    publishedOutsideTimeFrame:
      "Older published items outside this time frame: {{count}}. Choose All time to see them.",
    publishedOpenFailed: "This published item could not be opened.",
    pageReload: "Reload",
    pageReadOnly: "Read-only",
    publishedNoReply: "The computer did not answer. Check this item before trying again.",
    comment: "Comment",
    commentHint: "What should change?",
    commentSendTo: "Send to {{name}}",
    commentSent: "Sent to {{name}}",
    commentFailed: "Not sent: {{reason}}",
    commentNoBot: "No Bot here has a chat yet.",
  },
  spreadsheet: {
    editable: "Editable",
    unsaved: "Unsaved changes",
    saveChanges: "Save changes",
    cellValue: "Cell {{address}} value or formula",
    conflict: "The file changed on the computer. Reload to review it before saving.",
    editFailed:
      "Could not save these edits. Protected, merged, array or shared-formula cells may require Excel. Your edits are retained.",
    editNote:
      "Edit cell values or formulas. Excel recalculates formulas when opened. Prefix text with an apostrophe to keep it as text.",
    viewOnly: "Read-only",
    zoom: "Zoom",
    download: "Download",
    downloadFile: "Download {{filename}}",
    saveFailed: "Could not save this spreadsheet. Try Download again. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "Save or share sheet opened.",
    open: "Open spreadsheet",
    readOnly: "Read-only · Formulas show saved results",
    rows: "Rows {{start}}–{{end}} of {{count}}",
    previous: "Previous rows",
    next: "Next rows",
    limited:
      "Preview limited to the first 10,000 rows and 200 columns. Open in a spreadsheet app to see the rest.",
    selectCell: "Select a cell to read its full value and formula.",
    empty: "This worksheet is empty.",
    failed:
      "Could not read this spreadsheet. It may be damaged or password-protected. Open it in a spreadsheet app.",
    tooLarge:
      "This spreadsheet exceeds the preview limit. Choose a file under 8 MB or open it in a spreadsheet app.",
    unavailable: "The host did not return spreadsheet bytes. Try Download from the Files menu.",
    unsupported: "Choose an Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), CSV or TSV file.",
  },
  reviewPacket: {
    checksUnavailable: "Preview checks could not be captured.",
    filesUnavailable: "Changed files could not be captured.",
    omittedChecks: "{{count}} checks omitted by the packet limit.",
    omittedFiles: "{{count}} files omitted by the packet limit.",
    imageLimit: "Up to 8 PNG/JPEG images · 8 MB each · 24 MB total.",
    listLimit: "Showing up to 40 captures.",
    imageName: "{{name}} ({{number}})",
    viewImage: "View {{name}}",
    previewUnavailable: "Screenshot preview is unavailable. Choose a recent PNG or JPEG capture.",
    title: "Review result",
    reviewResult: "Review result",
    changes: "Changes",
    scope: "{{project}} on {{computer}}",
    explanation:
      "Capture preview checks and changed-file summaries, then choose screenshots for a review archive.",
    prepare: "Capture results",
    captureHint:
      "Collects changed-file summaries, preview HTTP checks and available console observations for review or export. Run project tests separately.",
    refresh: "Capture again",
    checking: "Capturing results…",
    checkLimit:
      "Preview checks verify HTTP responses. Project tests and browser-side errors are not checked.",
    noChecks: "No registered preview checks were returned.",
    noFiles: "No changed files were returned.",
    unavailable: "Connect this workspace to capture review results.",
    captured: "Captured {{time}}",
    screenshots: "Screenshots and annotations",
    noScreenshots:
      "Attach a screenshot to a conversation or annotate the preview to make it available here.",
    select: "Include {{name}}",
    selected: "Included",
    include: "Include",
    notes: "Review notes",
    notesPlaceholder: "What should the reviewer try or pay attention to?",
    export: "Export ZIP",
    exporting: "Preparing archive…",
    exported: "Review archive prepared.",
    failed: "Review archive could not be prepared. Try again with fewer screenshots.",
    share: "Share app",
    shareHint: "Sharing uses the existing app access and invitation controls.",
    files: "Changed files (uncommitted)",
    checks: "Preview checks",
    partial: "Some results are unavailable. Their status will remain visible in the archive.",
    close: "Close",
  },
  orchestrate: {
    section: {
      project: "Project",
    },
  },
  remoteAgent: {
    runsOnLabel: "Runs on",
    chooseProject: "Choose a project",
    searchProjects: "Search projects",
    noMatchingProjects: "No matching projects.",
    noSharingDetail: "No computer is sharing models with this one yet.",
  },
  common: {
    errors: {
      hostNotConnected: "Host is not connected",
    },
  },
  composer: {
    attachments: {
      recentPrompts: "Recent prompts",
      addMedia: "Add photos or videos",
    },
    clientCommands: {
      orchestration: "Run one task across this host's models and your other devices",
    },
  },
  agentControls: {
    mode: {
      projectGroup: "From this project",
    },
  },
  sessions: {
    contentSearchPartial:
      "{{host}}: Searches saved message snapshots. Some history may be missing.",
    contentSearchUnavailable: "{{host}}: Searches names, titles and branches only.",
    contentSearchLimited: "{{host}}: Message search reached its limit. Try a narrower search.",
  },
  agentList: {
    archiveSheet: {
      title: "Archive agent?",
      message:
        "Archiving stops this agent and removes it from active lists on all connected devices. Managed subagents may also be archived. The conversation stays saved in Archived chats, where you can unarchive it.",
      failed: "Could not archive the agent. Check the computer connection and try again.",
    },
  },
  message: {
    actions: {
      forkInNewChat: "Fork into a new chat",
    },
    attachments: {
      openInTab: "Open in tab",
      openChatHistory: "Open chat history",
      chatHistoryTitle: "Chat history",
      chatHistorySnapshot:
        "The original conversation is no longer available. Showing the copy saved with this message.",
      chatHistoryUnavailable: "This chat history is no longer available.",
    },
    todo: {
      currentTask: "Current task: {{task}}",
    },
  },
  importSession: {
    recoveryHint: "Import an archived session again to restore its conversation.",
  },
  workspace: {
    fileActions: {
      openWithDefault: "Open with default application",
    },
    terminal: {
      connected: "Connected",
      connecting: "Connecting...",
      connectionError: "Connection error",
    },
    tabs: {
      fallback: {
        preview: "Preview",
        localApps: "Remote Desktop",
      },
      menu: {
        closeFinishedAgents: "Archive finished agents",
        reattachPanels: "Reattach",
        moveToNewWindow: "Move to new window",
        muteTab: "Mute tab",
        unmuteTab: "Unmute tab",
        stopTerminal: "Stop and close terminal",
      },
      actions: {
        preview: "Preview",
      },
      explorerSidebar: {
        agents: "Agents",
        moveLeft: "Move Explorer left",
        moveRight: "Move Explorer right",
        automaticPlacement: "Use automatic placement",
      },
      toasts: {
        failedToReattach:
          "Could not reattach the panels. Keep the original window open and try again.",
        cannotReattach: "Save any unsaved panels and close native previews before reattaching.",
        failedToMove: "Could not move the tab. It remains in the original window.",
      },
      confirmations: {
        stopTerminalConfirm: "Stop and close",
        closeFinishedAgentsTitle: "Archive finished agents?",
      },
    },
    header: {
      actions: {
        changes: "Changes",
        openInEditor: "Open in editor",
        publishDeploy: "Publish & deploy",
        deploy: "Deploy",
      },
    },
    git: {
      actions: {
        commit: {
          tooltip: "Stages all Changes",
        },
        archiveWarning: {
          message:
            "This archives the entire chat and all other chats in this workspace. Running agents and terminals will be stopped.",
        },
      },
    },
  },
  localApps: {
    title: "Remote Desktop",
  },
  newWorkspace: {
    emptyWorkspace: "Create an empty workspace",
    together: "Your app, conversations, and terminals can stay open together.",
    fields: {
      base: "Base",
    },
    errors: {
      requestKeyConflict:
        "This chat request conflicted with an earlier attempt because its request key was already used for different content. Your message is safe; send it again to start a fresh chat.",
    },
    launch: {
      profileLabel: "Terminal profile",
      defaultShell: "Default shell",
    },
  },
  desktop: {
    updates: {
      status: {
        downloadingWithPercent: "Downloading update... {{percent}}%",
      },
    },
  },
  agentAutocomplete: {
    failedToLoad: "Failed to load",
  },
  modelSelector: {
    keyCount: "{{count}} key",
    keyCountPlural: "{{count}} keys",
    connectionCount: "{{count}} connection",
    connectionCountPlural: "{{count}} connections",
    searchKeysPlaceholder: "Search keys...",
    noKeysMatch: "No keys match your search",
    searchConnectionsPlaceholder: "Search connections...",
    noConnectionsMatch: "No connections match your search",
    automaticKeySwitching: "Automatic key switching",
    automaticAccountSwitching: "Automatic account switching",
    automaticAccountSwitchingHint:
      "Use the next signed-in account after a usage limit or sign-in failure",
    automaticConnectionSwitching: "Automatic switching",
    automaticConnectionSwitchingHint:
      "Use the next account or API key after a usage limit or authentication failure",
    automaticConnectionScope: "Sign-in accounts and API keys for this provider",
    automaticAccountScope: "Sign-in accounts for this provider only. API keys are not included.",
    noSharedAccountModels:
      "These accounts have no models in common. Choose an account to use its models.",
    switchingEmptyModels: "Add a connection to choose a model for automatic switching.",
    switchingRemovalHint: "Removing from this list keeps the connection saved.",
    automaticKeySwitchingHint: "Use the next saved key after a rate limit or key failure",
    automaticKeysShort: "Auto",
    searchSharedModelsPlaceholder: "Search shared models...",
    turnOffAutomaticKeys: "Use {{key}} only",
    sharedModels: "Shared models",
    noSharedModels:
      "These keys have no models in common. Choose a model from an individual key or change your saved keys in Connections.",
    automaticKeyScope: "Saved keys only. Sign-in connections are not included.",
  },
  providerSelection: {
    notCheckedReason: "No models have been reported yet.",
  },
  pairing: {
    connectionMethods: {
      methodsLabel: "Connection methods",
      intentPrompt: "Continue your work by connecting to Amble on another computer.",
    },
    scan: {
      notAmbleCode: "That QR code isn't an Amble pairing code.",
      invitationFailed: "Couldn't accept that invitation. Check that it's current and try again.",
    },
  },
  rewind: {
    review: "Review changes",
    reviewHint: "See edited files before deciding what to keep",
  },
  linkActions: {
    openInApp: "Open in Amble",
    openInDefaultBrowser: "Open in default browser",
    openLink: "Open link",
    copyLink: "Copy link",
  },
  downloads: {
    saveOrShare: "Save or share",
    readyToShare: "Ready to save or share",
    shareFailed:
      "The file could not be shared. Try again, or download it again. (DOWNLOAD_SHARE_FAILED)",
    open: "Open",
    showInFolder: "Show in folder",
    openFailed:
      "The saved file could not be opened. Try again or show it in its folder. (DOWNLOAD_OPEN_FAILED)",
    revealFailed: "The saved file could not be shown. Try again. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Relay downloads are not set up yet",
    relayWarningMessage:
      "Connect directly to this computer, then try Download again. No file was downloaded.",
    directRequired:
      "Connect directly to this computer, then try Download again. Relay downloads are not available yet. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "The computer connection changed. Try Download again. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "This device cannot open the save or share sheet. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    httpFailed:
      "The computer could not send the file (HTTP {{status}}). Try Download again. (FILE_DOWNLOAD_HTTP_FAILED)",
    browserStarted: "Download sent to your browser",
  },
  subagents: {
    parent: {
      parent: "Parent",
    },
    pillLabelWorkingOne: "1 subagent working",
    pillLabelCompactRunning: "{{count}} running",
    pillLabelCompactDone: "{{count}} done",
    rowStateRunning: "working",
    rowStateNeedsInput: "needs input",
    rowStateReadyToReview: "ready to review",
    rowStateFailed: "failed",
    modelNotReported: "Model not reported",
    modelNotReportedExplanation: "The provider did not report the model for this turn.",
    rowModelAccessibility: "model {{model}}",
    parentSubagentAction: "Back to parent subagent",
    parentAgentAction: "Back to parent conversation",
  },
  panels: {
    file: {
      videoLocalOnly:
        "Video playback is unavailable over remote connections. Open it on the host or connect over LAN.",
      pdf: {
        download: "Download",
        options: "Options",
        continuous: "Continuous scrolling",
        single: "Single page",
        print: "Print",
        preparingPrint: "Preparing PDF for printing…",
        printFailed: "This PDF could not be printed. Download it and print it in a PDF app.",
        zoom: "Zoom",
        title: "PDF reader",
        previous: "Previous page",
        next: "Next page",
        page: "Page",
        zoomIn: "Zoom in",
        zoomOut: "Zoom out",
        fit: "Fit width",
        failed: "This PDF could not be displayed. Try downloading it and opening it in a PDF app.",
        password: "PDF password",
        unlock: "Open PDF",
        wrongPassword: "Incorrect password. Try again.",
        unavailable:
          "This computer did not send the PDF contents. Download the file or update Amble on that computer.",
      },
      videoPlayerLabel: "Video player for {{filename}}",
      editor: {
        saved: "Saved",
        checkFailedTitle: "Couldn't check file on disk",
        compareVersions: "Compare versions",
        hideComparison: "Hide comparison",
        versionOriginal: "Original (last loaded)",
        versionOnComputer: "On this computer",
        versionYourDraft: "Your unsaved draft",
      },
    },
  },
  toolCallDetails: {
    subAgentActivity: "Sub-agent activity",
  },
  settings: {
    groups: {
      thisDevice: "This device",
      computer: "Computers",
      interface: "Interface",
      behavior: "Behavior",
      notifications: "Notifications",
      access: "Access",
      extensions: "Extensions",
      support: "Support",
    },
    sections: {
      layout: "Layout",
      voice: "Voice",
      validate: "Validate",
    },
    voice: {
      permissionRequired: "Voice settings need computer management access on this computer.",
      loadError: "Couldn't load voice settings",
      modeSection: "Voice mode",
      dictationSection: "Dictation",
      thisDeviceSection: "This device",
      computerSection: "Computer: {{computerName}}",
      computerSectionNone: "Computer",
      needsUpdate: "This computer needs an update",
      ownerRequired: "Voice settings require Full Access on this computer.",
      offlineLastKnown:
        "Computer offline. Showing last-known voice settings; reconnect to change them.",
      audioSection: "Audio",
      audioReady: "Audio output is available on this device.",
      audioUnavailable: "Audio output is not available in this window.",
      dictationRow: "Dictation",
      dictationRowHint: "Dictate into the composer with the microphone button.",
      modeLabel: "Voice mode",
      modeHint: "Talk to an idle agent from the composer.",
      active: "In use",
      available: "Available",
      unavailable: "Unavailable",
      deviceNote:
        "Microphone access is requested by your system the first time you start dictation or Voice mode. Nothing is enabled automatically.",
      testAudio: "Test audio",
      testAudioHint: "Play a short tone through this device's speakers.",
    },
    hostSections: {
      remoteDesktop: "Remote Desktop",
      pairDevice: "Paired Devices",
    },
    containers: {
      subtitle: "Inspect and control containers or create temporary environments on this computer.",
      scope: "{{name}} — changes here apply on this computer",
      runtime: {
        unavailableHint: "Install Docker or Podman on this computer.",
      },
    },
    plugins: {
      sourceHint: "Enter a source to install.",
    },
    general: {
      defaultSend: {
        nativeHint: "Choose what Send does while the agent is running. Tap Send to submit.",
      },
      serviceUrls: {
        label: "Opening links",
        description:
          "Where running scripts' URLs, and links that open a new window in an Amble browser tab, go",
      },
      terminalScrollback: {
        error: "Enter a whole number of lines from {{min}} to {{max}}.",
      },
      chatDisplay: {
        accessibilityLabel: "Chat display: {{value}}",
      },
    },
    about: {
      updates: {
        automaticDownload: "Download updates automatically",
        automaticDownloadDescription:
          "Download updates in the background and apply them when you restart Amble",
      },
    },
    appearance: {
      sidebar: {
        description:
          "Customize the sidebar on this device. Use the switches to show or hide navigation items and the arrows to change their order.",
      },
      fonts: {
        searchPlaceholder: "Search fonts",
        useCustomFont: "Use",
        searchSizePlaceholder: "Search sizes",
      },
      layout: {
        contentWidthError: "Enter a numeric content width from {{min}} to {{max}} pixels.",
      },
    },
    integrations: {
      talkToAmble: "Talk to Amble",
      connectedServices: "Connected services",
      workInProgress: "Work in progress",
      connection: {
        saved: "Credential saved",
        connected: "Connected",
        notConnected: "Not connected",
        connect: "Connect",
        replace: "Replace token",
        disconnect: "Disconnect",
        removeFailed: "Couldn't disconnect.",
      },
    },
    host: {
      connections: {
        actions: "{{name}} actions",
      },
      cliAgents: {
        configuredUnverified: "Configured profile · installation not checked · no connection date",
        startTerminal: "Start project CLI",
        untitled: "Untitled session",
        lastActivity: "Last activity {{time}}",
        projectUnavailable: "Project unavailable",
        workspaceUnavailable: "Workspace unavailable",
      },
      skills: {
        updateFallback: "Sync bundled skills to this host.",
        actions: {
          install: "Install",
          installing: "Installing...",
          installed: "Installed",
        },
      },
      modelOrchestration: {
        sectionTitle: "Model orchestration",
        description: "One model plans and hands parts of the work to the other models you pick.",
        loading: "Loading orchestration settings...",
        enableTitle: "Use model orchestration",
        enableHint: "The orchestrator delegates work to the selected sub-agent models",
        autoSelectModelsTitle: "Choose models per task",
        autoSelectModelsHint: "May use a bit more of the orchestrator's usage for extra planning.",
        orchestratorTitle: "Orchestrator model",
        orchestratorHint: "Plans the work and decides what to hand off.",
        subAgentsTitle: "Sub-agent models",
        subAgentsHint: "Models that can take parts of the work.",
        noProviders: "Connect a provider to choose models",
        modelUnavailable: "{{model}} is not in the provider catalog",
        clear: "Clear",
        clearOrchestrator: "Clear orchestrator model",
        removeSubAgent: "Remove sub-agent {{model}}",
        crossHost: {
          sectionHint: "Delegate work to agents on your other connected computers",
        },
        crossHostTask: {
          taskLabel: "Task",
          taskPlaceholder: "Describe what the computers should do",
          workspaceLabel: "Workspace",
          chooseWorkspace: "Choose workspace",
          noWorkspace: "No workspace found on this device",
          noTargets: "Turn on at least one computer below.",
          taskRequired: "Describe what the computers should do",
          targetsUnavailable: "Connect or approve every computer you turned on",
          startOnComputers_one: "Start on 1 computer",
          startOnComputers_other: "Start on {{count}} computers",
          dispatched: "Agent started",
          coordinatorGroupTitle: "Coordinator",
          computersGroupTitle: "Computers doing the work",
          computersGroupHint:
            "Each computer you turn on runs its part with its own models and workspace",
          planningTitle: "How to split",
          planningHint: "The coordinator reads your task and splits it between the computers below",
          splitOrchestrate: "Coordinator plans",
          splitBroadcast: "Same task everywhere",
          broadcastHint: "Every computer below gets the same task",
          planningUnavailable:
            "Enable orchestration and pick an orchestrator model to split work automatically",
          planningWorkspace: "Coordinator workspace on {{host}}",
          planning: "Planning...",
          plan: "Plan",
          runPlan: "Run plan",
          retryFailed: "Retry unfinished subagents",
          runComplete: "Run complete",
          runCompleteHint: "Start another run to send it again",
          newRun: "Start another run",
          clearPlan: "Clear plan",
          orchestratorUnavailable: "The coordinator computer is not connected",
          orchestratorWorkspaceRequired: "Choose a coordinator workspace",
          planInvalid: "The coordinator's plan could not be used",
          planUnavailable: "Planning failed: {{message}}",
          orchestratorHostLabel: "Coordinator computer",
          orchestratorHostHint: "Which connected computer plans the work",
          mainModelLabel: "Coordinator model",
          chooseMainModel: "Choose a model on this computer",
          mainModelUnavailable: "This model is unavailable on the selected computer",
          workerCount_one: "{{count}} helper on {{computers}} computer · limit {{limit}}",
          workerCount_other: "{{count}} helpers on {{computers}} computers · limit {{limit}}",
          saveToSettings: "Save as default",
          workerDropped: "A worker could not start; the other devices keep running.",
        },
      },
      remoteDesktop: {
        apps: {
          unavailableProject: "Unavailable project ({{id}})",
        },
      },
    },
    project: {
      scripts: {
        nameDuplicate: "A script with this name already exists.",
      },
    },
  },
};

export const arRestored = {
  uiRecovery: {
    openProjects: "فتح المشاريع",
    workspaceMissing:
      "لم تعد مساحة العمل هذه مدرجة. ربما تمت أرشفتها أو إزالتها أو لم يتم تحميلها.",
    noMatchingAddons: "لا توجد إضافات تطابق عوامل التصفية هذه.",
    interfaceSavesImmediately: "يُحفظ اختيار الواجهة فورًا على هذا الجهاز.",
    saveAndContinue: "حفظ ومتابعة",
    accessSaveHint: "يطبّق حفظ ومتابعة التغييرات على اسم هذا الكمبيوتر وإعدادات الوصول إليه.",
    overwriteTitle: "هل تريد استبدال النسخة على هذا الكمبيوتر؟",
    overwriteMessage: "سيتم استبدال النسخة على هذا الكمبيوتر بمسودتك غير المحفوظة.",
    addFolderTitle: "إضافة مشروع",
    addFolderMessage: "هل تريد إضافة هذا المجلد إلى المشاريع؟ {{path}}",
  },
  idleChatUnload: {
    action: "إلغاء التحميل من الذاكرة",
  },
  bots: {
    newBot: "بوت جديد",
    deleteBot: "حذف البوت",
    hostBrowserUnavailable:
      "تعذر تشغيل المتصفح على هذا الكمبيوتر. أعد المحاولة أو تحقق من أن الكمبيوتر يعمل وأن المتصفح مثبت عليه.",
    hostBrowserAllow: "السماح بأتمتة متصفح هذا الكمبيوتر",
    hostBrowserHint:
      "يستخدم هذا المتخصص المتصفح على جهازه. سيؤدي السماح إلى فتح علامة تبويب متصفح هناك.",
  },
  "Give this bot a task": "أعطِ هذا البوت مهمة",
  "Choose an outcome and when to check in.": "اختر هدفًا وموعدًا للمتابعة.",
  "Refreshing tasks…": "جارٍ تحديث المهام…",
  "{{count}} more tasks": "{{count}} مهام أخرى",
  "Active tasks": "مهام نشطة",
  Scheduled: "مجدولة",
  "Task options": "خيارات المهام",
  "Task actions: {{name}}": "إجراءات المهمة: {{name}}",
  "Task details": "تفاصيل المهمة",
  "Hide task details": "إخفاء تفاصيل المهمة",
  "Bot actions: {{name}}": "إجراءات البوت: {{name}}",
  "Hide task form": "إخفاء نموذج المهمة",
  compareImplementations: {
    title: "Compare implementations",
    experimental: "Experimental",
    hint: "Try the same task with two agents in separate worktrees. Saved comparisons stay available when turned off.",
    startEntry: "Try two ways",
    savedEntry: "Saved comparisons",
    back: "Back to workspace",
    readOnly:
      "This experiment is off. Saved comparisons are read-only; the runs remain in their workspaces.",
    unavailable: "To use comparisons, open a project on a connected computer you own.",
    loading: "Loading saved comparisons…",
    task: "Task",
    taskPlaceholder: "Describe the task both agents should try",
    profile: "Approach {{side}} profile",
    profilePlaceholder: "Choose an agent profile",
    noProfiles: "Configure an agent profile in Settings > AI & agents > Agent software.",
    cost: "Two runs use roughly twice the provider usage. Each runs in its own worktree.",
    cleanBase:
      "Start from a clean branch with committed changes. Uncommitted files are not copied.",
    start: "Start two runs",
    refresh: "Refresh runs",
    empty: "No saved comparisons for this workspace.",
    approach: "Approach {{side}}",
    base: "Base {{head}} · target {{branch}}",
    openRun: "Open run",
    changes: "Changes",
    stop: "Stop this run",
    use: "Use this one",
    useTitle: "Integrate approach {{side}}?",
    useMessage:
      "Merge this approach's committed changes into {{branch}}. Both runs must be stopped and both checkouts clean. The other worktree is kept.",
    cancel: "Cancel",
    archive: "Archive other run",
    archiveTitle: "Archive the other run?",
    archiveMessage:
      "Archive its agent and workspace. Amble may remove this managed worktree. Uncommitted changes require recovery in the workspace first.",
    recovery:
      "Open the runs to check unknown outcomes or resolve Git conflicts. No action is retried automatically.",
    refreshFirst:
      "Stop both runs, review Changes and test results, then Refresh runs before choosing.",
    historicalTests: "Tests: {{status}} · recorded {{time}} · current content not verified",
    noTests: "Tests: unavailable. Run Tests in this run's workspace.",
    needsInput: "Needs your input",
    testStatuses: {
      running: "running",
      passed: "passed",
      failed: "failed",
      cancelled: "cancelled",
      unknown: "unknown",
    },
    diffLoading: "Loading changes…",
    diffUnavailable:
      "Changes are unavailable. Open this run's Changes view to check access and limits.",
    diffEmpty: "No changes reported against the captured base.",
    operationError:
      "Comparison action could not finish ({{code}}). Check this computer and both workspaces before continuing.",
    phases: {
      preparing: "Preparing worktrees",
      running: "Runs started",
      review: "Ready to compare",
      integrating: "Integration outcome pending",
      integrated: "Selected approach integrated",
      unknown: "Outcome unknown",
    },
    statuses: {
      pending: "Allocation pending",
      prepared: "Worktree ready",
      starting: "Starting",
      initializing: "Initializing",
      running: "Working",
      idle: "Stopped",
      error: "Run error",
      closed: "Closed",
      unknown: "Unknown",
      archived: "Archived",
    },
  },
  verificationRuns: {
    refresh: "Refresh history",
    linkConversation: "Link current conversation",
    offline: "Connect to this computer to review saved test runs.",
    denied: "Access to saved runs is no longer available for this workspace.",
    artifactCaptured: "Captured {{time}}",
    referenceSaved: "Referenced {{time}}",
    title: "Saved test runs",
    localOnly: "Saved on this device. Outcomes are historical; current content is not verified.",
    empty: "No saved test runs for this workspace.",
    checking: "Checking access?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Saved runs cannot be accessed with this connection.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? History could not be saved. The receipt is retained for retry.",
    latest: "Latest run",
    select: "Review this run",
    selected: "Selected for review",
    forget: "Forget",
    forgetTitle: "Forget this saved run?",
    forgetMessage: "Removes this device's saved metadata. Tests, conversations and files are kept.",
    cancel: "Cancel",
    openConversation: "Open conversation",
    openArtifact: "Preview saved artifact",
    refsUnavailable: "Saved references are unavailable or no longer authorized.",
    link: "Link selected screenshots",
    linked: "Selected saved references linked.",
    missing: "Unsent or missing screenshots cannot be saved as history references.",
    pending: "Result not reported",
    captured: "Saved {{time}}",
    finished: "Finished {{time}}",
    started: "Started {{time}}",
  },
  artifactsLibrary: {
    published: "المنشورة",
    moreAvailable: "ابحث عن المزيد لمتابعة البحث في المحادثات المحفوظة.",
    timeFrame: "الفترة الزمنية",
    timeFrames: {
      last30: "آخر 30 يومًا",
      last60: "آخر 60 يومًا",
      last90: "آخر 90 يومًا",
      all: "كل الوقت",
    },
    emptyTimeFrame: "لا توجد عناصر في هذه الفترة الزمنية",
    filters: "عوامل التصفية والترتيب",
    title: "المخرجات",
    thumbnailLoading: "جارٍ تحميل الصورة المصغّرة...",
    thumbnailUnavailable: "الصورة المصغّرة غير متاحة",
    search: "ابحث بالاسم أو المشروع أو مساحة العمل أو مسار الملف",
    searchMore: "ابحث عن المزيد",
    clearSearch: "امسح بحث المخرجات",
    clearFilters: "امسح عوامل التصفية",
    computer: "الحاسوب",
    project: "المشروع",
    workspace: "مساحة العمل",
    type: "النوع",
    sort: "الترتيب",
    allComputers: "كل الحواسيب",
    allProjects: "كل المشاريع",
    allWorkspaces: "كل مساحات العمل",
    allTypes: "كل الأنواع",
    all: "كل المخرجات",
    favorites: "المفضّلة",
    favorite: "إضافة {{name}} إلى المفضّلة",
    unfavorite: "إزالة {{name}} من المفضّلة",
    preview: "معاينة {{name}}",
    conversation: "فتح محادثة {{name}}",
    refresh: "تحديث",
    retry: "أعد المحاولة",
    opening: "جارٍ فتح المخرَج…",
    unavailable:
      "هذا المخرَج غير متاح. تحقّق من اتصال الحاسوب وصلاحية الوصول إلى المشروع ثم أعد المحاولة. [ARTIFACT_UNAVAILABLE]",
    empty: "لا توجد مخرجات في المحادثات المحفوظة بعد",
    noMatches: "لا توجد مخرجات مطابقة لعوامل التصفية هذه",
    loading: "جارٍ تصفّح المحادثات المحفوظة…",
    incomplete: "تعذّر البحث في بعض الحواسيب. أعد الاتصال وحدّث ثم أعد المحاولة.",
    connect: "اربط كمبيوتر من المشاريع لتصفح مخرجاته",
    openLibrary: "فتح المشاريع",
    results_one: "{{count}} مخرَج · التواريخ تعرض آخر مرجع محفوظ",
    results_other: "{{count}} مخرَج · التواريخ تعرض آخر مرجع محفوظ",
    resultsSoFar_one: "{{count}} مخرَج حتى الآن · البحث غير مكتمل",
    resultsSoFar_other: "{{count}} مخرَج حتى الآن · البحث غير مكتمل",
    sortOrder: {
      latest: "الأحدث أولًا",
      oldest: "الأقدم أولًا",
      name: "الاسم A–Z",
    },
    archive: "أرشفة",
    archived: "مؤرشف",
    restore: "استعادة",
    delete: "حذف",
    cancel: "إلغاء",
    deleteConfirm: "هل تريد حذف هذا العنصر وكل إصداراته؟ لا يمكن التراجع عن ذلك.",
    kind: {
      generated: "أنشأه الوكيل",
      working: "ملفات العمل",
      screenshot: "لقطات الشاشة",
      recording: "التسجيلات",
      file: "الملفات المشتركة",
    },
    subtitle: "ملفات من المحادثات المحفوظة، وعناصر نشرها الوكلاء",
    previewPublished: "معاينة العنصر المنشور {{name}}",
    publishedAll: "كل المنشور",
    publishedType: "منشور: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "صورة",
      diagram: "مخطط",
    },
    showArchived: "إظهار المنشورات المؤرشفة",
    publishedLoadFailed: "تعذر تحميل العناصر المنشورة على {{computer}}.",
    publishedRetry: "إعادة محاولة تحميل المنشورات على {{computer}}",
    publishedUnlinked:
      "العناصر المنشورة المخفية: {{count}}. العناصر المنشورة غير مرتبطة بمشروع أو مساحة عمل.",
    publishedOutsideTimeFrame:
      "عناصر منشورة أقدم خارج هذه الفترة: {{count}}. اختر كل الأوقات لعرضها.",
    publishedOpenFailed: "تعذر فتح هذا العنصر المنشور.",
    pageReload: "إعادة التحميل",
    pageReadOnly: "للقراءة فقط",
    publishedNoReply: "لم يرد الكمبيوتر. تحقق من هذا العنصر قبل إعادة المحاولة.",
    comment: "تعليق",
    commentHint: "ما الذي يجب تغييره؟",
    commentSendTo: "إرسال إلى {{name}}",
    commentSent: "أُرسل إلى {{name}}",
    commentFailed: "لم يُرسل: {{reason}}",
    commentNoBot: "لا يوجد بوت هنا لديه محادثة بعد.",
  },
  spreadsheet: {
    editable: "قابل للتحرير",
    unsaved: "تغييرات غير محفوظة",
    saveChanges: "حفظ التغييرات",
    cellValue: "قيمة الخلية {{address}} أو صيغتها",
    conflict: "تغير الملف على الكمبيوتر. أعد تحميله قبل الحفظ.",
    editFailed:
      "تعذر الحفظ. قد تتطلب الخلايا المحمية أو المدمجة وصيغ المصفوفات أو الصيغ المشتركة استخدام Excel. تم الاحتفاظ بتعديلاتك.",
    editNote:
      "حرر القيم أو الصيغ. يعيد Excel حساب الصيغ عند الفتح. ابدأ النص بعلامة اقتباس مفردة للاحتفاظ به كنص.",
    viewOnly: "للقراءة فقط",
    zoom: "التكبير",
    download: "تنزيل",
    downloadFile: "تنزيل {{filename}}",
    saveFailed: "تعذر حفظ جدول البيانات. حاول التنزيل مرة أخرى. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "تم فتح نافذة الحفظ أو المشاركة.",
    open: "فتح جدول بيانات",
    readOnly: "للقراءة فقط · تعرض الصيغ النتائج المحفوظة",
    rows: "الصفوف {{start}}–{{end}} من {{count}}",
    previous: "الصفوف السابقة",
    next: "الصفوف التالية",
    limited:
      "تقتصر المعاينة على أول 10,000 صف و200 عمود. افتح الملف في تطبيق جداول بيانات لعرض الباقي.",
    selectCell: "حدد خلية لقراءة قيمتها الكاملة وصيغتها.",
    empty: "ورقة العمل هذه فارغة.",
    failed:
      "تعذرت قراءة جدول البيانات. قد يكون تالفًا أو محميًا بكلمة مرور. افتحه في تطبيق جداول بيانات.",
    tooLarge:
      "يتجاوز جدول البيانات حد المعاينة. اختر ملفًا أقل من 8 ميغابايت أو افتحه في تطبيق جداول بيانات.",
    unavailable: "لم يُرجع المضيف بيانات الجدول. جرّب التنزيل من قائمة الملفات.",
    unsupported: "اختر ملف Excel (.xlsx، .xls، .xlsm) أو OpenDocument (.ods) أو CSV أو TSV.",
  },
  reviewPacket: {
    reviewResult: "راجع النتيجة",
    changes: "التغييرات",
    checksUnavailable: "تعذّر التقاط فحوص المعاينة.",
    filesUnavailable: "تعذّر التقاط الملفات المعدّلة.",
    omittedChecks: "أُسقطت {{count}} عملية فحص بسبب حدّ الحزمة.",
    omittedFiles: "أُسقطت {{count}} ملف بسبب حدّ الحزمة.",
    imageLimit: "اختر حتى 8 لقطات شاشة بصيغة PNG أو JPEG (8 ميغابايت لكل منها، 24 ميغابايت إجمالًا).",
    listLimit: "يُعرض حتى 40 لقطة شاشة من هذه المحادثة ومن تعليقات المعاينة.",
    imageName: "{{name}} ({{number}})",
    viewImage: "عرض {{name}}",
    previewUnavailable: "معاينة لقطة الشاشة غير متاحة. اختر لقطة PNG أو JPEG حديثة.",
    title: "تجهيز مراجعة",
    scope: "{{project}} على {{computer}}",
    explanation:
      "التقط فحوص المعاينة وملخصات الملفات المعدّلة، ثم اختر لقطات الشاشة لأرشيف المراجعة.",
    prepare: "التقاط النتائج الحالية",
    captureHint:
      "يجمع ملخصات الملفات المعدّلة وفحوصات HTTP للمعاينة وملاحظات وحدة التحكم المتاحة للمراجعة أو التصدير. شغّل اختبارات المشروع بشكل منفصل.",
    refresh: "إعادة الالتقاط",
    checking: "جارٍ التقاط النتائج…",
    checkLimit: "تفحص المعاينة استجابات HTTP فقط. لا يتم فحص اختبارات المشروع ولا أخطاء المتصفح.",
    noChecks: "لم تُرجَع أي فحوص معاينة مسجّلة.",
    noFiles: "لم تُرجَع أي ملفات معدّلة.",
    unavailable: "وصّل مساحة العمل هذه لالتقاط نتائج المراجعة.",
    captured: "التُقطت في {{time}}",
    screenshots: "لقطات الشاشة والتعليقات",
    noScreenshots: "أرفق لقطة شاشة بمحادثة أو أضف تعليقات على المعاينة لتظهر هنا.",
    select: "تضمين {{name}}",
    selected: "مُضمَّنة",
    include: "تضمين",
    notes: "ملاحظات المراجعة",
    notesPlaceholder: "ما الذي ينبغي للمراجع تجربته أو الانتباه إليه؟",
    export: "تصدير أرشيف المراجعة ZIP",
    exporting: "جارٍ تحضير الأرشيف…",
    exported: "تم تحضير أرشيف المراجعة.",
    failed: "تعذّر تحضير أرشيف المراجعة. أعد المحاولة بعدد لقطات أقل.",
    share: "مشاركة التطبيق",
    shareHint: "تستخدم المشاركة أدوات الوصول إلى التطبيقات والدعوات الحالية.",
    files: "الملفات المعدّلة (غير مُودعة)",
    checks: "فحوص المعاينة",
    partial: "بعض النتائج غير متاحة. ستبقى حالتها ظاهرة في الأرشيف.",
    close: "إغلاق",
  },
  orchestrate: {
    section: {
      project: "المشروع",
    },
  },
  remoteAgent: {
    runsOnLabel: "Runs on",
    chooseProject: "اختر مشروعًا",
    searchProjects: "البحث عن المشاريع",
    noMatchingProjects: "لا توجد مشاريع مطابقة.",
    noSharingDetail: "No computer is sharing models with this one yet.",
  },
  common: {
    errors: {
      hostNotConnected: "Host غير متصل",
    },
  },
  composer: {
    attachments: {
      recentPrompts: "الطلبات الأخيرة",
      addMedia: "إضافة صور أو مقاطع فيديو",
    },
    clientCommands: {
      orchestration: "نفّذ مهمة واحدة عبر نماذج هذا المضيف وأجهزتك الأخرى",
    },
  },
  agentControls: {
    mode: {
      projectGroup: "من هذا المشروع",
    },
  },
  sessions: {
    contentSearchPartial:
      "{{host}}: Searches saved message snapshots. Some history may be missing.",
    contentSearchUnavailable: "{{host}}: Searches names, titles and branches only.",
    contentSearchLimited: "{{host}}: Message search reached its limit. Try a narrower search.",
  },
  agentList: {
    archiveSheet: {
      title: "أرشفة الوكيل؟",
      message:
        "تؤدي الأرشفة إلى إيقاف هذا الوكيل وإزالته من القوائم النشطة على جميع الأجهزة المتصلة. قد تتم أرشفة الوكلاء الفرعيين المُدارين أيضًا. تظل المحادثة محفوظة في المحادثات المؤرشفة، حيث يمكنك إلغاء أرشفتها.",
      failed: "تعذرت أرشفة الوكيل. حاول مرة أخرى.",
    },
  },
  message: {
    actions: {
      forkInNewChat: "تفريع في محادثة جديدة",
    },
    attachments: {
      openInTab: "فتح في علامة تبويب",
      openChatHistory: "فتح سجل الدردشة",
      chatHistoryTitle: "سجل الدردشة",
      chatHistorySnapshot: "المحادثة الأصلية لم تعد متاحة. يتم عرض النسخة المحفوظة مع هذه الرسالة.",
      chatHistoryUnavailable: "سجل الدردشة هذا لم يعد متاحًا.",
    },
    todo: {
      currentTask: "المهمة الحالية: {{task}}",
    },
  },
  importSession: {
    recoveryHint: "استورد الجلسة المؤرشفة مرة أخرى لاستعادة محادثتها.",
  },
  workspace: {
    fileActions: {
      openWithDefault: "فتح باستخدام التطبيق الافتراضي",
    },
    terminal: {
      connected: "متصل",
      connecting: "جارٍ الاتصال...",
      connectionError: "خطأ في الاتصال",
    },
    tabs: {
      fallback: {
        preview: "معاينة",
        localApps: "التطبيقات على هذا الكمبيوتر",
      },
      menu: {
        closeFinishedAgents: "أرشفة الوكلاء المنتهين",
        reattachPanels: "إعادة الإرفاق",
        moveToNewWindow: "نقل إلى نافذة جديدة",
        muteTab: "كتم صوت علامة التبويب",
        unmuteTab: "إلغاء كتم صوت علامة التبويب",
        stopTerminal: "إيقاف وإغلاق المحطة",
      },
      actions: {
        preview: "معاينة",
      },
      explorerSidebar: {
        agents: "الوكلاء",
        moveLeft: "نقل المستكشف إلى اليسار",
        moveRight: "نقل المستكشف إلى اليمين",
        automaticPlacement: "استخدام الموضع التلقائي",
      },
      toasts: {
        failedToReattach: "تعذر إعادة إرفاق اللوحات. أبقِ النافذة الأصلية مفتوحة وحاول مرة أخرى.",
        cannotReattach: "احفظ أي لوحات غير محفوظة وأغلق المعاينات الأصلية قبل إعادة إرفاقها.",
        failedToMove: "تعذر نقل علامة التبويب. لا تزال في النافذة الأصلية.",
      },
      confirmations: {
        stopTerminalConfirm: "إيقاف وإغلاق",
        closeFinishedAgentsTitle: "أرشفة الوكلاء المنتهين؟",
      },
    },
    header: {
      actions: {
        changes: "التغييرات",
        openInEditor: "فتح في المحرر",
        publishDeploy: "النشر والتوزيع",
        deploy: "توزيع",
      },
    },
    git: {
      actions: {
        commit: {
          tooltip: "تجهيز جميع التغييرات",
        },
        archiveWarning: {
          message:
            "سيؤدي هذا إلى أرشفة المحادثة بالكامل وجميع المحادثات الأخرى في مساحة العمل هذه. سيتم إيقاف الوكلاء والطرفيات قيد التشغيل.",
        },
      },
    },
  },
  localApps: {
    title: "التطبيقات على هذا الكمبيوتر",
  },
  newWorkspace: {
    fields: {
      base: "الأساس",
    },
    errors: {
      requestKeyConflict:
        "تعارض طلب هذه المحادثة مع محاولة سابقة لأن مفتاح الطلب استُخدم بالفعل لمحتوى مختلف. رسالتك محفوظة؛ أرسلها مجددًا لبدء محادثة جديدة.",
    },
    emptyWorkspace: "إنشاء مساحة عمل فارغة",
    together: "يمكن أن يبقى تطبيقك ومحادثاتك وطرفياتك مفتوحة معًا.",
    launch: {
      profileLabel: "ملف تعريف الطرفية",
      defaultShell: "الصدفة الافتراضية",
    },
  },
  desktop: {
    updates: {
      status: {
        downloadingWithPercent: "جارٍ تنزيل التحديث... {{percent}}%",
      },
    },
  },
  agentAutocomplete: {
    failedToLoad: "فشل التحميل",
  },
  modelSelector: {
    keyCount: "{{count}} مفتاح",
    keyCountPlural: "{{count}} مفاتيح",
    connectionCount: "{{count}} اتصال",
    connectionCountPlural: "{{count}} اتصالات",
    searchKeysPlaceholder: "ابحث عن المفاتيح...",
    noKeysMatch: "لا توجد مفاتيح تطابق بحثك",
    searchConnectionsPlaceholder: "ابحث عن الاتصالات...",
    noConnectionsMatch: "لا توجد اتصالات تطابق بحثك",
    automaticKeySwitching: "التبديل التلقائي بين المفاتيح",
    automaticAccountSwitching: "Automatic account switching",
    automaticAccountSwitchingHint:
      "Use the next signed-in account after a usage limit or sign-in failure",
    automaticConnectionSwitching: "Automatic switching",
    automaticConnectionSwitchingHint:
      "Use the next account or API key after a usage limit or authentication failure",
    automaticConnectionScope: "Sign-in accounts and API keys for this provider",
    automaticAccountScope: "Sign-in accounts for this provider only. API keys are not included.",
    noSharedAccountModels:
      "These accounts have no models in common. Choose an account to use its models.",
    switchingEmptyModels: "Add a connection to choose a model for automatic switching.",
    switchingRemovalHint: "Removing from this list keeps the connection saved.",
    automaticKeySwitchingHint: "استخدم المفتاح المحفوظ التالي عند بلوغ حد الطلبات أو فشل المفتاح",
    automaticKeysShort: "Auto",
    searchSharedModelsPlaceholder: "Search shared models...",
    turnOffAutomaticKeys: "Use {{key}} only",
    sharedModels: "Shared models",
    noSharedModels:
      "These keys have no models in common. Choose a model from an individual key or change your saved keys in Connections.",
    automaticKeyScope: "Saved keys only. Sign-in connections are not included.",
  },
  providerSelection: {
    notCheckedReason: "لم يتم الإبلاغ عن أي نماذج بعد.",
  },
  pairing: {
    connectionMethods: {
      methodsLabel: "طرق الاتصال",
      intentPrompt: "تابع عملك بالاتصال بـ Amble على حاسوب آخر.",
    },
    scan: {
      notAmbleCode: "رمز QR هذا ليس رمز اقتران Amble.",
      invitationFailed: "تعذّر قبول هذه الدعوة. تأكد من أنها لا تزال سارية وحاول مرة أخرى.",
    },
  },
  rewind: {
    review: "Review changes",
    reviewHint: "See edited files before deciding what to keep",
  },
  linkActions: {
    openInApp: "افتح في Amble",
    openInDefaultBrowser: "افتح في المتصفح الافتراضي",
    openLink: "فتح الرابط",
    copyLink: "نسخ الرابط",
  },
  downloads: {
    saveOrShare: "حفظ أو مشاركة",
    readyToShare: "جاهز للحفظ أو المشاركة",
    shareFailed: "تعذّرت مشاركة الملف. حاول مرة أخرى أو نزّل الملف مجددًا. (DOWNLOAD_SHARE_FAILED)",
    open: "Open",
    showInFolder: "Show in folder",
    openFailed:
      "The saved file could not be opened. Try again or show it in its folder. (DOWNLOAD_OPEN_FAILED)",
    revealFailed: "The saved file could not be shown. Try again. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Relay downloads are not set up yet",
    relayWarningMessage:
      "Connect directly to this computer, then try Download again. No file was downloaded.",
    directRequired:
      "Connect directly to this computer, then try Download again. Relay downloads are not available yet. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "The computer connection changed. Try Download again. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "This device cannot open the save or share sheet. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    httpFailed:
      "The computer could not send the file (HTTP {{status}}). Try Download again. (FILE_DOWNLOAD_HTTP_FAILED)",
    browserStarted: "Download sent to your browser",
  },
  subagents: {
    parent: {
      parent: "الأصل",
    },
    pillLabelWorkingOne: "وكيل فرعي واحد قيد التشغيل",
    pillLabelCompactRunning: "{{count}} قيد العمل",
    pillLabelCompactDone: "{{count}} مكتمل",
    rowStateRunning: "قيد التشغيل",
    rowStateNeedsInput: "يحتاج إدخالاً",
    rowStateReadyToReview: "جاهزة للمراجعة",
    rowStateFailed: "فشلت",
    modelNotReported: "لم يُبلغ عن النموذج",
    modelNotReportedExplanation: "لم يُبلغ المزوّد عن النموذج لهذه الجولة.",
    rowModelAccessibility: "النموذج {{model}}",
    parentSubagentAction: "العودة إلى الوكيل الفرعي الأصل",
    parentAgentAction: "العودة إلى المحادثة الأصل",
  },
  panels: {
    file: {
      videoLocalOnly: "يتوفر تشغيل الفيديو على المضيف أو عبر اتصال محلي.",
      pdf: {
        download: "تنزيل",
        options: "خيارات",
        continuous: "تمرير مستمر",
        single: "صفحة واحدة",
        print: "طباعة",
        preparingPrint: "جارٍ تجهيز PDF للطباعة…",
        printFailed: "تعذرت طباعة ملف PDF هذا. نزّله واطبعه في تطبيق PDF.",
        zoom: "التكبير",
        title: "قارئ PDF",
        previous: "الصفحة السابقة",
        next: "الصفحة التالية",
        page: "الصفحة",
        zoomIn: "تكبير",
        zoomOut: "تصغير",
        fit: "ملاءمة العرض",
        failed: "تعذّر عرض ملف PDF هذا. جرّب تنزيله وفتحه في تطبيق PDF.",
        password: "كلمة مرور PDF",
        unlock: "فتح PDF",
        wrongPassword: "كلمة المرور غير صحيحة. حاول مرة أخرى.",
        unavailable: "لم يرسل هذا الكمبيوتر محتوى PDF. نزّل الملف أو حدّث Amble على ذلك الكمبيوتر.",
      },
      videoPlayerLabel: "مشغل فيديو لـ {{filename}}",
      editor: {
        saved: "تم الحفظ",
        checkFailedTitle: "تعذّر التحقق من الملف على القرص",
        compareVersions: "مقارنة الإصدارات",
        hideComparison: "إخفاء المقارنة",
        versionOriginal: "الأصل (آخر تحميل)",
        versionOnComputer: "على هذا الكمبيوتر",
        versionYourDraft: "مسودتك غير المحفوظة",
      },
    },
  },
  toolCallDetails: {
    subAgentActivity: "نشاط الوكيل الفرعي",
  },
  settings: {
    voice: {
      permissionRequired: "Voice settings need computer management access on this computer.",
      loadError: "Couldn't load voice settings",
      modeSection: "Voice mode",
      dictationSection: "Dictation",
      thisDeviceSection: "This device",
      computerSection: "Computer: {{computerName}}",
      computerSectionNone: "Computer",
      needsUpdate: "This computer needs an update",
      ownerRequired: "Voice settings require Full Access on this computer.",
      offlineLastKnown:
        "Computer offline. Showing last-known voice settings; reconnect to change them.",
      audioSection: "Audio",
      audioReady: "Audio output is available on this device.",
      audioUnavailable: "Audio output is not available in this window.",
      dictationRow: "Dictation",
      dictationRowHint: "Dictate into the composer with the microphone button.",
      modeLabel: "Voice mode",
      modeHint: "Talk to an idle agent from the composer.",
      active: "In use",
      available: "Available",
      unavailable: "Unavailable",
      deviceNote:
        "Microphone access is requested by your system the first time you start dictation or Voice mode. Nothing is enabled automatically.",
      testAudio: "Test audio",
      testAudioHint: "Play a short tone through this device's speakers.",
    },
    groups: {
      thisDevice: "هذا الجهاز",
      computer: "أجهزة الكمبيوتر",
      interface: "الواجهة",
      behavior: "السلوك",
      notifications: "الإشعارات",
      access: "الوصول",
      extensions: "الإضافات",
      support: "الدعم",
    },
    sections: {
      layout: "التخطيط",
      validate: "التحقق",
      voice: "Voice",
    },
    hostSections: {
      remoteDesktop: "Remote Desktop",
      pairDevice: "الأجهزة المقترنة",
    },
    containers: {
      subtitle: "افحص الخدمات قيد التشغيل وأنشئ بيئات مؤقتة على هذا الكمبيوتر.",
      scope: "{{name}} — تُطبَّق التغييرات على هذا الكمبيوتر",
      runtime: {
        unavailableHint: "ثبّت Docker أو Podman على هذا الكمبيوتر.",
      },
    },
    plugins: {
      sourceHint: "أدخل مصدرًا للتثبيت.",
    },
    general: {
      defaultSend: {
        nativeHint: "اختر ما يفعله زر الإرسال أثناء عمل الوكيل. اضغط إرسال لتقديم الرسالة.",
      },
      serviceUrls: {
        label: "فتح الروابط",
        description:
          "مكان فتح عناوين URL للبرامج النصية الجارية والروابط التي تفتح نافذة جديدة من علامة تبويب متصفح Amble",
      },
      terminalScrollback: {
        error: "أدخل عددًا صحيحًا من الأسطر من {{min}} إلى {{max}}.",
      },
      chatDisplay: {
        accessibilityLabel: "عرض المحادثة: {{value}}",
      },
    },
    about: {
      updates: {
        automaticDownload: "تنزيل التحديثات تلقائيًا",
        automaticDownloadDescription: "تنزيل التحديثات في الخلفية وتطبيقها عند إعادة تشغيل Amble",
      },
    },
    appearance: {
      sidebar: {
        description:
          "خصّص الشريط الجانبي على هذا الجهاز. استخدم المفاتيح لإظهار عناصر التنقل أو إخفائها، والأسهم لتغيير ترتيبها.",
      },
      fonts: {
        searchPlaceholder: "البحث عن الخطوط",
        useCustomFont: "استخدام",
        searchSizePlaceholder: "ابحث عن الأحجام",
      },
      layout: {
        contentWidthError: "أدخل عرض محتوى رقميًا من {{min}} إلى {{max}} بكسل.",
      },
    },
    integrations: {
      talkToAmble: "تحدث مع Amble",
      connectedServices: "الخدمات المتصلة",
      workInProgress: "قيد التطوير",
      connection: {
        saved: "Credential saved",
        connected: "متصل",
        notConnected: "غير متصل",
        connect: "اتصال",
        replace: "استبدال الرمز",
        disconnect: "قطع الاتصال",
        removeFailed: "تعذّر قطع الاتصال.",
      },
    },
    host: {
      connections: {
        actions: "إجراءات {{name}}",
      },
      cliAgents: {
        configuredUnverified: "ملف تعريف مُعدّ · لم يُتحقق من التثبيت · لا يوجد تاريخ اتصال",
        startTerminal: "بدء أداة CLI للمشروع",
        untitled: "جلسة بلا عنوان",
        lastActivity: "آخر نشاط {{time}}",
        projectUnavailable: "المشروع غير متاح",
        workspaceUnavailable: "مساحة العمل غير متاحة",
      },
      skills: {
        updateFallback: "مزامنة المهارات المجمعة لجهازك.",
        actions: {
          install: "ثَبَّتَ",
          installing: "جارٍ التثبيت...",
          installed: "تم التثبيت",
        },
      },
      modelOrchestration: {
        sectionTitle: "Model orchestration",
        description: "Pick which model orchestrates and which models act as sub-agents",
        loading: "Loading orchestration settings...",
        enableTitle: "Enable orchestration",
        enableHint: "The orchestrator delegates work to the selected sub-agent models",
        autoSelectModelsTitle: "اختيار النموذج لكل مهمة",
        autoSelectModelsHint: "قد يزيد التخطيط الإضافي استخدام نموذج التنسيق قليلًا.",
        orchestratorTitle: "Orchestrator model",
        orchestratorHint: "The model that plans and delegates to sub-agents",
        subAgentsTitle: "Sub-agent models",
        subAgentsHint: "Models the orchestrator can delegate to",
        noProviders: "Connect a provider to choose models",
        modelUnavailable: "{{model}} is not in the provider catalog",
        clear: "Clear",
        clearOrchestrator: "Clear orchestrator model",
        removeSubAgent: "Remove sub-agent {{model}}",
        crossHost: {
          sectionHint: "فوّض العمل إلى الوكلاء على أجهزة الكمبيوتر المتصلة الأخرى",
        },
        crossHostTask: {
          taskLabel: "المهمة",
          taskPlaceholder: "صف العمل الذي يجب أن يقوم به كل جهاز",
          workspaceLabel: "مساحة العمل",
          chooseWorkspace: "اختيار مساحة العمل",
          noWorkspace: "لم يتم العثور على مساحة عمل على هذا الجهاز",
          noTargets: "حدد جهازًا متصلًا أعلاه لتشغيل مهمة",
          taskRequired: "صف ما تريد من أجهزة الكمبيوتر أن تفعله",
          targetsUnavailable: "اتصل بكل جهاز كمبيوتر فعّلته أو وافق على اتصاله",
          startOnComputers_one: "البدء على جهاز كمبيوتر واحد",
          startOnComputers_other: "البدء على {{count}} من أجهزة الكمبيوتر",
          dispatched: "بدأ الوكيل",
          coordinatorGroupTitle: "المنسّق",
          computersGroupTitle: "أجهزة الكمبيوتر التي تنفّذ العمل",
          computersGroupHint: "ينفّذ كل كمبيوتر تفعّله الجزء الخاص به باستخدام نماذجه ومساحة عمله",
          planningTitle: "تقسيم العمل عبر المنسّق",
          planningHint:
            "يحدد نموذج المنسّق ما يقوم به كل جهاز؛ وهذا يضيف استدعاءً قصيرًا واحدًا للنموذج",
          splitOrchestrate: "المنسّق يخطّط",
          splitBroadcast: "المهمة نفسها على كل الأجهزة",
          broadcastHint: "يتلقى كل كمبيوتر أدناه المهمة نفسها",
          planningUnavailable: "فعّل التنسيق واختر نموذج منسّق لتقسيم العمل تلقائيًا",
          planningWorkspace: "مساحة عمل المنسّق على {{host}}",
          planning: "جارٍ التخطيط...",
          plan: "تخطيط",
          runPlan: "تشغيل الخطة",
          retryFailed: "إعادة محاولة الوكلاء الفرعيين الذين لم ينتهوا",
          runComplete: "اكتمل التشغيل",
          runCompleteHint: "ابدأ تشغيلًا آخر لإرسال المهمة مجددًا",
          newRun: "بدء تشغيل آخر",
          clearPlan: "مسح الخطة",
          orchestratorUnavailable: "مضيف المنسّق غير متصل",
          orchestratorWorkspaceRequired: "اختر مساحة عمل للمنسّق",
          planInvalid: "تعذّر استخدام خطة المنسّق",
          planUnavailable: "فشل التخطيط: {{message}}",
          orchestratorHostLabel: "جهاز التنسيق",
          orchestratorHostHint: "أي جهاز متصل يخطّط العمل",
          mainModelLabel: "نموذج المنسّق",
          chooseMainModel: "اختر نموذجًا على هذا الكمبيوتر",
          mainModelUnavailable: "هذا النموذج غير متاح على الكمبيوتر المحدد",
          workerCount_one: "{{count}} مساعد على {{computers}} جهاز كمبيوتر · الحد {{limit}}",
          workerCount_other:
            "{{count}} من المساعدين على {{computers}} من أجهزة الكمبيوتر · الحد {{limit}}",
          saveToSettings: "حفظ في الإعدادات",
          workerDropped: "تعذّر بدء أحد العمال؛ تستمر الأجهزة الأخرى.",
        },
      },
      remoteDesktop: {
        apps: {
          unavailableProject: "Unavailable project ({{id}})",
        },
      },
    },
    project: {
      scripts: {
        nameDuplicate: "يوجد بالفعل نص برمجي بهذا الاسم.",
      },
    },
  },
};

export const esRestored = {
  uiRecovery: {
    openProjects: "Abrir Proyectos",
    workspaceMissing:
      "Este espacio de trabajo ya no aparece. Puede haberse archivado, eliminado o no haberse cargado.",
    noMatchingAddons: "Ningún complemento coincide con estos filtros.",
    interfaceSavesImmediately:
      "Al elegir una interfaz, se guarda de inmediato en este dispositivo.",
    saveAndContinue: "Guardar y continuar",
    accessSaveHint:
      "Guardar y continuar aplica los cambios al nombre y los permisos de este equipo.",
    overwriteTitle: "¿Sobrescribir la versión de este equipo?",
    overwriteMessage: "La versión de este equipo se reemplazará por tu borrador sin guardar.",
    addFolderTitle: "Añadir proyecto",
    addFolderMessage: "¿Añadir esta carpeta a Proyectos? {{path}}",
  },
  idleChatUnload: {
    action: "Descargar de la memoria",
  },
  bots: {
    newBot: "Nuevo bot",
    deleteBot: "Eliminar bot",
    hostBrowserUnavailable:
      "No se pudo iniciar el navegador de este equipo. Reintenta o comprueba que el equipo esté encendido y tenga su navegador instalado.",
    hostBrowserAllow: "Permitir la automatización del navegador de este equipo",
    hostBrowserHint:
      "Este especialista usa el navegador de su propio equipo. Al permitirlo se abre una pestaña allí.",
  },
  "Give this bot a task": "Dale una tarea a este bot",
  "Choose an outcome and when to check in.": "Elige un objetivo y cuándo revisarlo.",
  "Refreshing tasks…": "Actualizando tareas…",
  "{{count}} more tasks": "{{count}} tareas más",
  "Active tasks": "Tareas activas",
  Scheduled: "Programadas",
  "Task options": "Opciones de tareas",
  "Task actions: {{name}}": "Acciones de tarea: {{name}}",
  "Task details": "Detalles de la tarea",
  "Hide task details": "Ocultar detalles de la tarea",
  "Bot actions: {{name}}": "Acciones del bot: {{name}}",
  "Hide task form": "Ocultar formulario",
  compareImplementations: {
    title: "Compare implementations",
    experimental: "Experimental",
    hint: "Try the same task with two agents in separate worktrees. Saved comparisons stay available when turned off.",
    startEntry: "Try two ways",
    savedEntry: "Saved comparisons",
    back: "Back to workspace",
    readOnly:
      "This experiment is off. Saved comparisons are read-only; the runs remain in their workspaces.",
    unavailable: "To use comparisons, open a project on a connected computer you own.",
    loading: "Loading saved comparisons…",
    task: "Task",
    taskPlaceholder: "Describe the task both agents should try",
    profile: "Approach {{side}} profile",
    profilePlaceholder: "Choose an agent profile",
    noProfiles: "Configure an agent profile in Settings > AI & agents > Agent software.",
    cost: "Two runs use roughly twice the provider usage. Each runs in its own worktree.",
    cleanBase:
      "Start from a clean branch with committed changes. Uncommitted files are not copied.",
    start: "Start two runs",
    refresh: "Refresh runs",
    empty: "No saved comparisons for this workspace.",
    approach: "Approach {{side}}",
    base: "Base {{head}} · target {{branch}}",
    openRun: "Open run",
    changes: "Changes",
    stop: "Stop this run",
    use: "Use this one",
    useTitle: "Integrate approach {{side}}?",
    useMessage:
      "Merge this approach's committed changes into {{branch}}. Both runs must be stopped and both checkouts clean. The other worktree is kept.",
    cancel: "Cancel",
    archive: "Archive other run",
    archiveTitle: "Archive the other run?",
    archiveMessage:
      "Archive its agent and workspace. Amble may remove this managed worktree. Uncommitted changes require recovery in the workspace first.",
    recovery:
      "Open the runs to check unknown outcomes or resolve Git conflicts. No action is retried automatically.",
    refreshFirst:
      "Stop both runs, review Changes and test results, then Refresh runs before choosing.",
    historicalTests: "Tests: {{status}} · recorded {{time}} · current content not verified",
    noTests: "Tests: unavailable. Run Tests in this run's workspace.",
    needsInput: "Needs your input",
    testStatuses: {
      running: "running",
      passed: "passed",
      failed: "failed",
      cancelled: "cancelled",
      unknown: "unknown",
    },
    diffLoading: "Loading changes…",
    diffUnavailable:
      "Changes are unavailable. Open this run's Changes view to check access and limits.",
    diffEmpty: "No changes reported against the captured base.",
    operationError:
      "Comparison action could not finish ({{code}}). Check this computer and both workspaces before continuing.",
    phases: {
      preparing: "Preparing worktrees",
      running: "Runs started",
      review: "Ready to compare",
      integrating: "Integration outcome pending",
      integrated: "Selected approach integrated",
      unknown: "Outcome unknown",
    },
    statuses: {
      pending: "Allocation pending",
      prepared: "Worktree ready",
      starting: "Starting",
      initializing: "Initializing",
      running: "Working",
      idle: "Stopped",
      error: "Run error",
      closed: "Closed",
      unknown: "Unknown",
      archived: "Archived",
    },
  },
  verificationRuns: {
    refresh: "Refresh history",
    linkConversation: "Link current conversation",
    offline: "Connect to this computer to review saved test runs.",
    denied: "Access to saved runs is no longer available for this workspace.",
    artifactCaptured: "Captured {{time}}",
    referenceSaved: "Referenced {{time}}",
    title: "Saved test runs",
    localOnly: "Saved on this device. Outcomes are historical; current content is not verified.",
    empty: "No saved test runs for this workspace.",
    checking: "Checking access?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Saved runs cannot be accessed with this connection.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? History could not be saved. The receipt is retained for retry.",
    latest: "Latest run",
    select: "Review this run",
    selected: "Selected for review",
    forget: "Forget",
    forgetTitle: "Forget this saved run?",
    forgetMessage: "Removes this device's saved metadata. Tests, conversations and files are kept.",
    cancel: "Cancel",
    openConversation: "Open conversation",
    openArtifact: "Preview saved artifact",
    refsUnavailable: "Saved references are unavailable or no longer authorized.",
    link: "Link selected screenshots",
    linked: "Selected saved references linked.",
    missing: "Unsent or missing screenshots cannot be saved as history references.",
    pending: "Result not reported",
    captured: "Saved {{time}}",
    finished: "Finished {{time}}",
    started: "Started {{time}}",
  },
  artifactsLibrary: {
    published: "Publicados",
    moreAvailable: "Busca más para seguir revisando las conversaciones guardadas.",
    timeFrame: "Período",
    timeFrames: {
      last30: "Últimos 30 días",
      last60: "Últimos 60 días",
      last90: "Últimos 90 días",
      all: "Todo el tiempo",
    },
    emptyTimeFrame: "No hay artefactos en este período",
    filters: "Filtros y orden",
    title: "Artefactos",
    thumbnailLoading: "Cargando miniatura...",
    thumbnailUnavailable: "Miniatura no disponible",
    search: "Buscar por nombre, proyecto, espacio de trabajo o ruta de archivo",
    searchMore: "Buscar más",
    clearSearch: "Borrar la búsqueda de artefactos",
    clearFilters: "Borrar los filtros",
    computer: "Equipo",
    project: "Proyecto",
    workspace: "Espacio de trabajo",
    type: "Tipo",
    sort: "Orden",
    allComputers: "Todos los equipos",
    allProjects: "Todos los proyectos",
    allWorkspaces: "Todos los espacios de trabajo",
    allTypes: "Todos los tipos",
    all: "Todos los artefactos",
    favorites: "Favoritos",
    favorite: "Añadir {{name}} a favoritos",
    unfavorite: "Quitar {{name}} de favoritos",
    preview: "Vista previa de {{name}}",
    conversation: "Abrir la conversación de {{name}}",
    refresh: "Actualizar",
    retry: "Reintentar",
    opening: "Abriendo el artefacto…",
    unavailable:
      "Este artefacto no está disponible. Comprueba la conexión del equipo y el acceso al proyecto y vuelve a intentarlo. [ARTIFACT_UNAVAILABLE]",
    empty: "Todavía no hay artefactos en las conversaciones guardadas",
    noMatches: "Ningún artefacto coincide con estos filtros",
    loading: "Revisando las conversaciones guardadas…",
    incomplete:
      "No se pudieron buscar algunos equipos. Vuelve a conectar y actualiza para reintentarlo.",
    connect: "Conecta una computadora desde Proyectos para explorar sus artefactos",
    openLibrary: "Abrir Proyectos",
    results_one: "{{count}} artefacto · las fechas muestran la última referencia guardada",
    results_other: "{{count}} artefactos · las fechas muestran la última referencia guardada",
    resultsSoFar_one: "{{count}} artefacto hasta ahora · la búsqueda está incompleta",
    resultsSoFar_other: "{{count}} artefactos hasta ahora · la búsqueda está incompleta",
    sortOrder: {
      latest: "Más recientes primero",
      oldest: "Más antiguos primero",
      name: "Nombre A–Z",
    },
    archive: "Archivar",
    archived: "Archivado",
    restore: "Restaurar",
    delete: "Eliminar",
    cancel: "Cancelar",
    deleteConfirm: "¿Eliminar este artefacto y todas sus versiones? No se puede deshacer.",
    kind: {
      generated: "Creado por el agente",
      working: "Archivos de trabajo",
      screenshot: "Capturas de pantalla",
      recording: "Grabaciones",
      file: "Archivos compartidos",
    },
    subtitle: "Archivos de conversaciones guardadas y elementos publicados por agentes",
    previewPublished: "Vista previa del elemento publicado {{name}}",
    publishedAll: "Todo lo publicado",
    publishedType: "Publicado: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "Imagen",
      diagram: "Diagrama",
    },
    showArchived: "Mostrar publicados archivados",
    publishedLoadFailed: "No se pudieron cargar los elementos publicados en {{computer}}.",
    publishedRetry: "Reintentar los elementos publicados en {{computer}}",
    publishedUnlinked:
      "Elementos publicados ocultos: {{count}}. Los elementos publicados no están vinculados a un proyecto ni a un espacio de trabajo.",
    publishedOutsideTimeFrame:
      "Elementos publicados anteriores a este periodo: {{count}}. Elige Todo el tiempo para verlos.",
    publishedOpenFailed: "No se pudo abrir este elemento publicado.",
    pageReload: "Recargar",
    pageReadOnly: "Solo lectura",
    publishedNoReply: "El equipo no respondió. Revisa este elemento antes de volver a intentarlo.",
    comment: "Comentar",
    commentHint: "¿Qué hay que cambiar?",
    commentSendTo: "Enviar a {{name}}",
    commentSent: "Enviado a {{name}}",
    commentFailed: "No enviado: {{reason}}",
    commentNoBot: "Aún no hay ningún Bot aquí con un chat.",
  },
  spreadsheet: {
    editable: "Editable",
    unsaved: "Cambios sin guardar",
    saveChanges: "Guardar cambios",
    cellValue: "Valor o fórmula de la celda {{address}}",
    conflict: "El archivo cambió en el ordenador. Vuelve a cargarlo antes de guardar.",
    editFailed:
      "No se pudieron guardar los cambios. Las celdas protegidas, combinadas o con fórmulas matriciales o compartidas pueden requerir Excel. Tus cambios se conservan.",
    editNote:
      "Edita valores o fórmulas. Excel recalcula las fórmulas al abrir. Antepon una comilla simple para conservar el texto.",
    viewOnly: "Solo lectura",
    zoom: "Zoom",
    download: "Descargar",
    downloadFile: "Descargar {{filename}}",
    saveFailed:
      "No se pudo guardar la hoja de cálculo. Intenta descargarla de nuevo. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "Se abrió la ventana para guardar o compartir.",
    open: "Abrir hoja de cálculo",
    readOnly: "Solo lectura · Las fórmulas muestran resultados guardados",
    rows: "Filas {{start}}–{{end}} de {{count}}",
    previous: "Filas anteriores",
    next: "Filas siguientes",
    limited:
      "Vista previa limitada a las primeras 10.000 filas y 200 columnas. Abre una aplicación de hojas de cálculo para ver el resto.",
    selectCell: "Selecciona una celda para leer su valor completo y su fórmula.",
    empty: "Esta hoja está vacía.",
    failed:
      "No se pudo leer la hoja de cálculo. Puede estar dañada o protegida con contraseña. Ábrela en una aplicación de hojas de cálculo.",
    tooLarge:
      "La hoja supera el límite de vista previa. Elige un archivo de menos de 8 MB o ábrelo en una aplicación de hojas de cálculo.",
    unavailable:
      "El equipo no devolvió los datos de la hoja. Prueba Descargar en el menú Archivos.",
    unsupported: "Elige un archivo Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), CSV o TSV.",
  },
  reviewPacket: {
    reviewResult: "Revisar resultado",
    changes: "Cambios",
    checksUnavailable: "No se pudieron capturar las comprobaciones de la vista previa.",
    filesUnavailable: "No se pudieron capturar los archivos modificados.",
    omittedChecks: "{{count}} comprobaciones omitidas por el límite del paquete.",
    omittedFiles: "{{count}} archivos omitidos por el límite del paquete.",
    imageLimit: "Elige hasta 8 capturas de pantalla PNG o JPEG (8 MB cada una, 24 MB en total).",
    listLimit:
      "Se muestran hasta 40 capturas de pantalla de esta conversación y de las anotaciones de la vista previa.",
    imageName: "{{name}} ({{number}})",
    viewImage: "Ver {{name}}",
    previewUnavailable:
      "La vista previa de la captura no está disponible. Elige una captura PNG o JPEG reciente.",
    title: "Preparar una revisión",
    scope: "{{project}} en {{computer}}",
    explanation:
      "Captura las comprobaciones de la vista previa y los resúmenes de archivos modificados y elige capturas de pantalla para un archivo de revisión.",
    prepare: "Capturar los resultados actuales",
    captureHint:
      "Recopila resúmenes de archivos modificados, comprobaciones HTTP de la vista previa y observaciones disponibles de la consola para revisar o exportar. Ejecuta las pruebas del proyecto por separado.",
    refresh: "Capturar de nuevo",
    checking: "Capturando resultados…",
    checkLimit:
      "Las comprobaciones de la vista previa verifican respuestas HTTP. No se comprueban las pruebas del proyecto ni los errores del navegador.",
    noChecks: "No se devolvió ninguna comprobación de vista previa registrada.",
    noFiles: "No se devolvió ningún archivo modificado.",
    unavailable: "Conecta este espacio de trabajo para capturar los resultados de la revisión.",
    captured: "Capturado a las {{time}}",
    screenshots: "Capturas de pantalla y anotaciones",
    noScreenshots:
      "Adjunta una captura de pantalla a una conversación o anota la vista previa para que esté disponible aquí.",
    select: "Incluir {{name}}",
    selected: "Incluida",
    include: "Incluir",
    notes: "Notas de revisión",
    notesPlaceholder: "¿Qué debería probar o vigilar quien revise?",
    export: "Exportar el ZIP de revisión",
    exporting: "Preparando el archivo…",
    exported: "Archivo de revisión preparado.",
    failed:
      "No se pudo preparar el archivo de revisión. Vuelve a intentarlo con menos capturas de pantalla.",
    share: "Compartir la aplicación",
    shareHint:
      "El uso compartido emplea los controles existentes de acceso a aplicaciones e invitaciones.",
    files: "Archivos modificados (sin confirmar)",
    checks: "Comprobaciones de la vista previa",
    partial: "Algunos resultados no están disponibles. Su estado seguirá visible en el archivo.",
    close: "Cerrar",
  },
  orchestrate: {
    section: {
      project: "Proyecto",
    },
  },
  remoteAgent: {
    runsOnLabel: "Runs on",
    chooseProject: "Elegir un proyecto",
    searchProjects: "Buscar proyectos",
    noMatchingProjects: "Ningún proyecto coincide.",
    noSharingDetail: "No computer is sharing models with this one yet.",
  },
  common: {
    errors: {
      hostNotConnected: "El host no está conectado",
    },
  },
  composer: {
    attachments: {
      recentPrompts: "Instrucciones recientes",
      addMedia: "Añadir fotos o vídeos",
    },
    clientCommands: {
      orchestration: "Ejecuta una tarea en los modelos de este host y tus otros dispositivos",
    },
  },
  agentControls: {
    mode: {
      projectGroup: "De este proyecto",
    },
  },
  sessions: {
    contentSearchPartial:
      "{{host}}: Searches saved message snapshots. Some history may be missing.",
    contentSearchUnavailable: "{{host}}: Searches names, titles and branches only.",
    contentSearchLimited: "{{host}}: Message search reached its limit. Try a narrower search.",
  },
  agentList: {
    archiveSheet: {
      title: "¿Archivar agente?",
      message:
        "Archivar detiene este agente y lo elimina de las listas activas en todos los dispositivos conectados. Los subagentes administrados también pueden archivarse. La conversación se guarda en Chats archivados, donde puedes desarchivarla.",
      failed: "No se pudo archivar el agente. Inténtalo de nuevo.",
    },
  },
  message: {
    actions: {
      forkInNewChat: "Bifurcar en un chat nuevo",
    },
    attachments: {
      openInTab: "Abrir en una pestaña",
      openChatHistory: "Abrir historial del chat",
      chatHistoryTitle: "Historial del chat",
      chatHistorySnapshot:
        "La conversación original ya no está disponible. Se muestra la copia guardada con este mensaje.",
      chatHistoryUnavailable: "Este historial del chat ya no está disponible.",
    },
    todo: {
      currentTask: "Tarea actual: {{task}}",
    },
  },
  importSession: {
    recoveryHint: "Vuelve a importar una sesión archivada para restaurar su conversación.",
  },
  workspace: {
    fileActions: {
      openWithDefault: "Abrir con la aplicación predeterminada",
    },
    terminal: {
      connected: "Conectado",
      connecting: "Conectando...",
      connectionError: "Error de conexión",
    },
    tabs: {
      fallback: {
        preview: "Vista previa",
        localApps: "Apps en este equipo",
      },
      menu: {
        closeFinishedAgents: "Archivar agentes terminados",
        reattachPanels: "Volver a acoplar",
        moveToNewWindow: "Mover a una ventana nueva",
        muteTab: "Silenciar pestaña",
        unmuteTab: "Activar sonido de la pestaña",
        stopTerminal: "Detener y cerrar terminal",
      },
      actions: {
        preview: "Vista previa",
      },
      explorerSidebar: {
        agents: "Agentes",
        moveLeft: "Mover el explorador a la izquierda",
        moveRight: "Mover el explorador a la derecha",
        automaticPlacement: "Usar ubicación automática",
      },
      toasts: {
        failedToReattach:
          "No se pudieron volver a acoplar los paneles. Mantén la ventana original abierta e inténtalo de nuevo.",
        cannotReattach:
          "Guarda los paneles sin guardar y cierra las vistas previas nativas antes de volver a acoplarlos.",
        failedToMove: "No se pudo mover la pestaña. Permanece en la ventana original.",
      },
      confirmations: {
        stopTerminalConfirm: "Detener y cerrar",
        closeFinishedAgentsTitle: "¿Archivar agentes terminados?",
      },
    },
    header: {
      actions: {
        changes: "Cambios",
        openInEditor: "Abrir en el editor",
        publishDeploy: "Publicar y desplegar",
        deploy: "Desplegar",
      },
    },
    git: {
      actions: {
        commit: {
          tooltip: "Prepara todos los cambios",
        },
        archiveWarning: {
          message:
            "Se archivará el chat completo y todos los demás chats de este espacio de trabajo. Se detendrán los agentes y terminales en ejecución.",
        },
      },
    },
  },
  localApps: {
    title: "Apps en este equipo",
  },
  newWorkspace: {
    fields: {
      base: "Base",
    },
    errors: {
      requestKeyConflict:
        "Esta solicitud de chat entró en conflicto con un intento anterior porque su clave ya se usó con contenido distinto. Tu mensaje está a salvo; vuelve a enviarlo para iniciar un chat nuevo.",
    },
    emptyWorkspace: "Crear un espacio de trabajo vacío",
    together: "Tu app, tus conversaciones y tus terminales pueden permanecer abiertos a la vez.",
    launch: {
      profileLabel: "Perfil de terminal",
      defaultShell: "Shell predeterminado",
    },
  },
  desktop: {
    updates: {
      status: {
        downloadingWithPercent: "Descargando actualización... {{percent}}%",
      },
    },
  },
  agentAutocomplete: {
    failedToLoad: "No se pudo cargar",
  },
  modelSelector: {
    keyCount: "{{count}} clave",
    keyCountPlural: "{{count}} claves",
    connectionCount: "{{count}} conexión",
    connectionCountPlural: "{{count}} conexiones",
    searchKeysPlaceholder: "Buscar claves...",
    noKeysMatch: "Ninguna clave coincide con tu búsqueda",
    searchConnectionsPlaceholder: "Buscar conexiones...",
    noConnectionsMatch: "Ninguna conexión coincide con tu búsqueda",
    automaticKeySwitching: "Cambio automático de clave",
    automaticAccountSwitching: "Automatic account switching",
    automaticAccountSwitchingHint:
      "Use the next signed-in account after a usage limit or sign-in failure",
    automaticConnectionSwitching: "Automatic switching",
    automaticConnectionSwitchingHint:
      "Use the next account or API key after a usage limit or authentication failure",
    automaticConnectionScope: "Sign-in accounts and API keys for this provider",
    automaticAccountScope: "Sign-in accounts for this provider only. API keys are not included.",
    noSharedAccountModels:
      "These accounts have no models in common. Choose an account to use its models.",
    switchingEmptyModels: "Add a connection to choose a model for automatic switching.",
    switchingRemovalHint: "Removing from this list keeps the connection saved.",
    automaticKeySwitchingHint:
      "Usar la siguiente clave guardada si se alcanza un límite o falla la clave",
    automaticKeysShort: "Auto",
    searchSharedModelsPlaceholder: "Search shared models...",
    turnOffAutomaticKeys: "Use {{key}} only",
    sharedModels: "Shared models",
    noSharedModels:
      "These keys have no models in common. Choose a model from an individual key or change your saved keys in Connections.",
    automaticKeyScope: "Saved keys only. Sign-in connections are not included.",
  },
  providerSelection: {
    notCheckedReason: "Aún no se han recibido modelos.",
  },
  pairing: {
    connectionMethods: {
      methodsLabel: "Métodos de conexión",
      intentPrompt: "Continúa tu trabajo conectándote an Amble en otro ordenador.",
    },
    scan: {
      notAmbleCode: "Ese código QR no es un código de emparejamiento de Amble.",
      invitationFailed:
        "No se pudo aceptar esa invitación. Comprueba que esté vigente e inténtalo de nuevo.",
    },
  },
  rewind: {
    review: "Review changes",
    reviewHint: "See edited files before deciding what to keep",
  },
  linkActions: {
    openInApp: "Abrir en Amble",
    openInDefaultBrowser: "Abrir en el navegador predeterminado",
    openLink: "Abrir enlace",
    copyLink: "Copiar enlace",
  },
  downloads: {
    saveOrShare: "Guardar o compartir",
    readyToShare: "Listo para guardar o compartir",
    shareFailed:
      "No se pudo compartir el archivo. Inténtalo de nuevo o vuelve a descargarlo. (DOWNLOAD_SHARE_FAILED)",
    open: "Open",
    showInFolder: "Show in folder",
    openFailed:
      "The saved file could not be opened. Try again or show it in its folder. (DOWNLOAD_OPEN_FAILED)",
    revealFailed: "The saved file could not be shown. Try again. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Relay downloads are not set up yet",
    relayWarningMessage:
      "Connect directly to this computer, then try Download again. No file was downloaded.",
    directRequired:
      "Connect directly to this computer, then try Download again. Relay downloads are not available yet. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "The computer connection changed. Try Download again. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "This device cannot open the save or share sheet. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    httpFailed:
      "The computer could not send the file (HTTP {{status}}). Try Download again. (FILE_DOWNLOAD_HTTP_FAILED)",
    browserStarted: "Download sent to your browser",
  },
  subagents: {
    parent: {
      parent: "Padre",
    },
    pillLabelWorkingOne: "1 subagente en ejecución",
    pillLabelCompactRunning: "{{count}} en curso",
    pillLabelCompactDone: "{{count}} listos",
    rowStateRunning: "en ejecución",
    rowStateNeedsInput: "necesita datos",
    rowStateReadyToReview: "para revisar",
    rowStateFailed: "con error",
    modelNotReported: "Modelo no informado",
    modelNotReportedExplanation: "El proveedor no informó el modelo para este turno.",
    rowModelAccessibility: "modelo {{model}}",
    parentSubagentAction: "Volver al subagente principal",
    parentAgentAction: "Volver a la conversación principal",
  },
  panels: {
    file: {
      videoLocalOnly:
        "La reproducción de video está disponible en el host o mediante una conexión local.",
      pdf: {
        download: "Descargar",
        options: "Opciones",
        continuous: "Desplazamiento continuo",
        single: "Una página",
        print: "Imprimir",
        preparingPrint: "Preparando el PDF para imprimir…",
        printFailed: "No se pudo imprimir este PDF. Descárgalo e imprímelo en una aplicación PDF.",
        zoom: "Zoom",
        title: "Lector de PDF",
        previous: "Página anterior",
        next: "Página siguiente",
        page: "Página",
        zoomIn: "Acercar",
        zoomOut: "Alejar",
        fit: "Ajustar ancho",
        failed: "No se pudo mostrar este PDF. Descárgalo y ábrelo en una aplicación de PDF.",
        password: "Contraseña del PDF",
        unlock: "Abrir PDF",
        wrongPassword: "Contraseña incorrecta. Inténtalo de nuevo.",
        unavailable:
          "Este equipo no envió el contenido del PDF. Descarga el archivo o actualiza Amble en ese equipo.",
      },
      videoPlayerLabel: "Reproductor de video para {{filename}}",
      editor: {
        saved: "Guardado",
        checkFailedTitle: "No se pudo comprobar el archivo en disco",
        compareVersions: "Comparar versiones",
        hideComparison: "Ocultar comparación",
        versionOriginal: "Original (última carga)",
        versionOnComputer: "En este equipo",
        versionYourDraft: "Tu borrador sin guardar",
      },
    },
  },
  toolCallDetails: {
    subAgentActivity: "Actividad de subagente",
  },
  settings: {
    voice: {
      permissionRequired:
        "La configuración de voz requiere acceso de administración de este equipo.",
      loadError: "No se pudo cargar la configuración de voz",
      modeSection: "Modo de voz",
      dictationSection: "Dictado",
      thisDeviceSection: "Este dispositivo",
      computerSection: "Equipo: {{computerName}}",
      computerSectionNone: "Equipo",
      needsUpdate: "Este equipo necesita una actualización",
      ownerRequired: "La configuración de voz requiere acceso completo a este equipo.",
      offlineLastKnown:
        "Equipo sin conexión. Se muestra la última configuración de voz conocida; vuelve a conectarte para cambiarla.",
      audioSection: "Audio",
      audioReady: "La salida de audio está disponible en este dispositivo.",
      audioUnavailable: "La salida de audio no está disponible en esta ventana.",
      dictationRow: "Dictado",
      dictationRowHint: "Dicta en el cuadro de redacción con el botón del micrófono.",
      modeLabel: "Modo de voz",
      modeHint: "Habla con un agente inactivo desde el cuadro de redacción.",
      active: "En uso",
      available: "Disponible",
      unavailable: "No disponible",
      deviceNote:
        "Tu sistema solicita acceso al micrófono la primera vez que inicias el dictado o el modo de voz. No se activa nada automáticamente.",
      testAudio: "Probar audio",
      testAudioHint: "Reproduce un tono corto por los altavoces de este dispositivo.",
    },
    groups: {
      thisDevice: "Este dispositivo",
      computer: "Ordenadores",
      interface: "Interfaz",
      behavior: "Comportamiento",
      notifications: "Notificaciones",
      access: "Acceso",
      extensions: "Extensiones",
      support: "Soporte",
    },
    sections: {
      layout: "Diseño",
      validate: "Validar",
      voice: "Voice",
    },
    hostSections: {
      remoteDesktop: "Remote Desktop",
      pairDevice: "Dispositivos emparejados",
    },
    containers: {
      subtitle: "Inspecciona los servicios en ejecución y crea entornos temporales en este equipo.",
      scope: "{{name}}: los cambios se aplican en este equipo",
      runtime: {
        unavailableHint: "Instala Docker o Podman en este equipo.",
      },
    },
    plugins: {
      sourceHint: "Escribe una fuente para instalar.",
    },
    general: {
      defaultSend: {
        nativeHint:
          "Elige qué hace Enviar mientras el agente trabaja. Toca Enviar para enviar el mensaje.",
      },
      serviceUrls: {
        label: "Abrir enlaces",
        description:
          "Dónde se abren las URL de scripts en ejecución y los enlaces que abren una ventana nueva desde una pestaña del navegador de Amble",
      },
      terminalScrollback: {
        error: "Introduce un número entero de líneas entre {{min}} y {{max}}.",
      },
      chatDisplay: {
        accessibilityLabel: "Visualización del chat: {{value}}",
      },
    },
    about: {
      updates: {
        automaticDownload: "Descargar actualizaciones automáticamente",
        automaticDownloadDescription:
          "Descarga actualizaciones en segundo plano y aplícalas al reiniciar Amble",
      },
    },
    appearance: {
      sidebar: {
        description:
          "Personaliza la barra lateral en este dispositivo. Usa los interruptores para mostrar u ocultar elementos de navegación y las flechas para cambiar su orden.",
      },
      fonts: {
        searchPlaceholder: "Buscar fuentes",
        useCustomFont: "Usar",
        searchSizePlaceholder: "Buscar tamaños",
      },
      layout: {
        contentWidthError: "Introduce un ancho numérico entre {{min}} y {{max}} píxeles.",
      },
    },
    integrations: {
      talkToAmble: "Hablar con Amble",
      connectedServices: "Servicios conectados",
      workInProgress: "En desarrollo",
      connection: {
        saved: "Credential saved",
        connected: "Conectado",
        notConnected: "Sin conectar",
        connect: "Conectar",
        replace: "Reemplazar token",
        disconnect: "Desconectar",
        removeFailed: "No se pudo desconectar.",
      },
    },
    host: {
      connections: {
        actions: "Acciones de {{name}}",
      },
      cliAgents: {
        configuredUnverified:
          "Perfil configurado · instalación sin comprobar · sin fecha de conexión",
        startTerminal: "Iniciar CLI del proyecto",
        untitled: "Sesión sin título",
        lastActivity: "Última actividad: {{time}}",
        projectUnavailable: "Proyecto no disponible",
        workspaceUnavailable: "Espacio de trabajo no disponible",
      },
      skills: {
        updateFallback: "Sincronice las habilidades incluidas con su máquina.",
        actions: {
          install: "Instalar",
          installing: "Instalando...",
          installed: "Instalado",
        },
      },
      modelOrchestration: {
        sectionTitle: "Model orchestration",
        description: "Pick which model orchestrates and which models act as sub-agents",
        loading: "Loading orchestration settings...",
        enableTitle: "Enable orchestration",
        enableHint: "The orchestrator delegates work to the selected sub-agent models",
        autoSelectModelsTitle: "Elegir modelos por tarea",
        autoSelectModelsHint:
          "Puede usar algo más del uso del orquestador por la planificación adicional.",
        orchestratorTitle: "Orchestrator model",
        orchestratorHint: "The model that plans and delegates to sub-agents",
        subAgentsTitle: "Sub-agent models",
        subAgentsHint: "Models the orchestrator can delegate to",
        noProviders: "Connect a provider to choose models",
        modelUnavailable: "{{model}} is not in the provider catalog",
        clear: "Clear",
        clearOrchestrator: "Clear orchestrator model",
        removeSubAgent: "Remove sub-agent {{model}}",
        crossHost: {
          sectionHint: "Delega trabajo a agentes en tus otras computadoras conectadas",
        },
        crossHostTask: {
          taskLabel: "Tarea",
          taskPlaceholder: "Describe el trabajo que debe hacer cada dispositivo",
          workspaceLabel: "Espacio de trabajo",
          chooseWorkspace: "Elegir espacio de trabajo",
          noWorkspace: "No se encontró ningún espacio de trabajo en este dispositivo",
          noTargets: "Selecciona un dispositivo conectado arriba para ejecutar una tarea",
          taskRequired: "Describe lo que deben hacer los equipos",
          targetsUnavailable: "Conecta o aprueba cada equipo que hayas activado",
          startOnComputers_one: "Iniciar en 1 equipo",
          startOnComputers_other: "Iniciar en {{count}} equipos",
          dispatched: "Agente iniciado",
          coordinatorGroupTitle: "Coordinador",
          computersGroupTitle: "Equipos que realizan el trabajo",
          computersGroupHint:
            "Cada equipo activado ejecuta su parte con sus propios modelos y espacio de trabajo",
          planningTitle: "Dividir el trabajo con el orquestador",
          planningHint:
            "El modelo orquestador decide qué hace cada dispositivo; esto añade una breve llamada al modelo",
          splitOrchestrate: "El coordinador planifica",
          splitBroadcast: "La misma tarea en todos los equipos",
          broadcastHint: "Cada equipo de abajo recibe la misma tarea",
          planningUnavailable:
            "Activa la orquestación y elige un modelo orquestador para dividir el trabajo automáticamente",
          planningWorkspace: "Espacio de trabajo del orquestador en {{host}}",
          planning: "Planificando...",
          plan: "Planificar",
          runPlan: "Ejecutar plan",
          retryFailed: "Reintentar los subagentes que no terminaron",
          runComplete: "Ejecución completada",
          runCompleteHint: "Inicia otra ejecución para enviarla de nuevo",
          newRun: "Iniciar otra ejecución",
          clearPlan: "Descartar plan",
          orchestratorUnavailable: "El host orquestador no está conectado",
          orchestratorWorkspaceRequired: "Elige un espacio de trabajo para el orquestador",
          planInvalid: "No se pudo usar el plan del orquestador",
          planUnavailable: "La planificación falló: {{message}}",
          orchestratorHostLabel: "Equipo orquestador",
          orchestratorHostHint: "Qué equipo conectado planifica el trabajo",
          mainModelLabel: "Modelo del coordinador",
          chooseMainModel: "Elige un modelo en este equipo",
          mainModelUnavailable: "Este modelo no está disponible en el equipo seleccionado",
          workerCount_one: "{{count}} asistente en {{computers}} equipo · límite {{limit}}",
          workerCount_other: "{{count}} asistentes en {{computers}} equipos · límite {{limit}}",
          saveToSettings: "Guardar en ajustes",
          workerDropped: "Un trabajador no pudo iniciarse; los demás equipos siguen funcionando.",
        },
      },
      remoteDesktop: {
        apps: {
          unavailableProject: "Unavailable project ({{id}})",
        },
      },
    },
    project: {
      scripts: {
        nameDuplicate: "Ya existe un script con este nombre.",
      },
    },
  },
};

export const frRestored = {
  uiRecovery: {
    openProjects: "Ouvrir Projets",
    workspaceMissing:
      "Cet espace de travail ne figure plus dans la liste. Il a peut-être été archivé, supprimé ou non chargé.",
    noMatchingAddons: "Aucun module ne correspond à ces filtres.",
    interfaceSavesImmediately:
      "Le choix de l’interface est enregistré immédiatement sur cet appareil.",
    saveAndContinue: "Enregistrer et continuer",
    accessSaveHint:
      "Enregistrer et continuer applique les modifications au nom et aux accès de cet ordinateur.",
    overwriteTitle: "Écraser la version sur cet ordinateur ?",
    overwriteMessage:
      "La version sur cet ordinateur sera remplacée par votre brouillon non enregistré.",
    addFolderTitle: "Ajouter un projet",
    addFolderMessage: "Ajouter ce dossier aux Projets ? {{path}}",
  },
  idleChatUnload: {
    action: "Décharger de la mémoire",
  },
  bots: {
    newBot: "Nouveau bot",
    deleteBot: "Supprimer le bot",
    hostBrowserUnavailable:
      "Le navigateur de cet ordinateur n’a pas pu démarrer. Réessayez ou vérifiez que l’ordinateur est allumé et que son navigateur est installé.",
    hostBrowserAllow: "Autoriser l’automatisation du navigateur de cet ordinateur",
    hostBrowserHint:
      "Ce spécialiste utilise le navigateur de son propre ordinateur. L’autoriser y ouvre un onglet.",
  },
  "Give this bot a task": "Confiez une tâche à ce bot",
  "Choose an outcome and when to check in.":
    "Choisissez un objectif et le moment de faire le point.",
  "Refreshing tasks…": "Actualisation des tâches…",
  "{{count}} more tasks": "{{count}} tâches supplémentaires",
  "Active tasks": "Tâches actives",
  Scheduled: "Planifiées",
  "Task options": "Options des tâches",
  "Task actions: {{name}}": "Actions de la tâche : {{name}}",
  "Task details": "Détails de la tâche",
  "Hide task details": "Masquer les détails de la tâche",
  "Bot actions: {{name}}": "Actions du bot : {{name}}",
  "Hide task form": "Masquer le formulaire",
  compareImplementations: {
    title: "Compare implementations",
    experimental: "Experimental",
    hint: "Try the same task with two agents in separate worktrees. Saved comparisons stay available when turned off.",
    startEntry: "Try two ways",
    savedEntry: "Saved comparisons",
    back: "Back to workspace",
    readOnly:
      "This experiment is off. Saved comparisons are read-only; the runs remain in their workspaces.",
    unavailable: "To use comparisons, open a project on a connected computer you own.",
    loading: "Loading saved comparisons…",
    task: "Task",
    taskPlaceholder: "Describe the task both agents should try",
    profile: "Approach {{side}} profile",
    profilePlaceholder: "Choose an agent profile",
    noProfiles: "Configure an agent profile in Settings > AI & agents > Agent software.",
    cost: "Two runs use roughly twice the provider usage. Each runs in its own worktree.",
    cleanBase:
      "Start from a clean branch with committed changes. Uncommitted files are not copied.",
    start: "Start two runs",
    refresh: "Refresh runs",
    empty: "No saved comparisons for this workspace.",
    approach: "Approach {{side}}",
    base: "Base {{head}} · target {{branch}}",
    openRun: "Open run",
    changes: "Changes",
    stop: "Stop this run",
    use: "Use this one",
    useTitle: "Integrate approach {{side}}?",
    useMessage:
      "Merge this approach's committed changes into {{branch}}. Both runs must be stopped and both checkouts clean. The other worktree is kept.",
    cancel: "Cancel",
    archive: "Archive other run",
    archiveTitle: "Archive the other run?",
    archiveMessage:
      "Archive its agent and workspace. Amble may remove this managed worktree. Uncommitted changes require recovery in the workspace first.",
    recovery:
      "Open the runs to check unknown outcomes or resolve Git conflicts. No action is retried automatically.",
    refreshFirst:
      "Stop both runs, review Changes and test results, then Refresh runs before choosing.",
    historicalTests: "Tests: {{status}} · recorded {{time}} · current content not verified",
    noTests: "Tests: unavailable. Run Tests in this run's workspace.",
    needsInput: "Needs your input",
    testStatuses: {
      running: "running",
      passed: "passed",
      failed: "failed",
      cancelled: "cancelled",
      unknown: "unknown",
    },
    diffLoading: "Loading changes…",
    diffUnavailable:
      "Changes are unavailable. Open this run's Changes view to check access and limits.",
    diffEmpty: "No changes reported against the captured base.",
    operationError:
      "Comparison action could not finish ({{code}}). Check this computer and both workspaces before continuing.",
    phases: {
      preparing: "Preparing worktrees",
      running: "Runs started",
      review: "Ready to compare",
      integrating: "Integration outcome pending",
      integrated: "Selected approach integrated",
      unknown: "Outcome unknown",
    },
    statuses: {
      pending: "Allocation pending",
      prepared: "Worktree ready",
      starting: "Starting",
      initializing: "Initializing",
      running: "Working",
      idle: "Stopped",
      error: "Run error",
      closed: "Closed",
      unknown: "Unknown",
      archived: "Archived",
    },
  },
  verificationRuns: {
    refresh: "Refresh history",
    linkConversation: "Link current conversation",
    offline: "Connect to this computer to review saved test runs.",
    denied: "Access to saved runs is no longer available for this workspace.",
    artifactCaptured: "Captured {{time}}",
    referenceSaved: "Referenced {{time}}",
    title: "Saved test runs",
    localOnly: "Saved on this device. Outcomes are historical; current content is not verified.",
    empty: "No saved test runs for this workspace.",
    checking: "Checking access?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Saved runs cannot be accessed with this connection.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? History could not be saved. The receipt is retained for retry.",
    latest: "Latest run",
    select: "Review this run",
    selected: "Selected for review",
    forget: "Forget",
    forgetTitle: "Forget this saved run?",
    forgetMessage: "Removes this device's saved metadata. Tests, conversations and files are kept.",
    cancel: "Cancel",
    openConversation: "Open conversation",
    openArtifact: "Preview saved artifact",
    refsUnavailable: "Saved references are unavailable or no longer authorized.",
    link: "Link selected screenshots",
    linked: "Selected saved references linked.",
    missing: "Unsent or missing screenshots cannot be saved as history references.",
    pending: "Result not reported",
    captured: "Saved {{time}}",
    finished: "Finished {{time}}",
    started: "Started {{time}}",
  },
  artifactsLibrary: {
    published: "Publiés",
    moreAvailable: "Rechercher plus pour continuer dans les conversations enregistrées.",
    timeFrame: "Période",
    timeFrames: {
      last30: "30 derniers jours",
      last60: "60 derniers jours",
      last90: "90 derniers jours",
      all: "Toute la période",
    },
    emptyTimeFrame: "Aucun artefact dans cette période",
    filters: "Filtres et ordre",
    title: "Artefacts",
    thumbnailLoading: "Chargement de la miniature...",
    thumbnailUnavailable: "Miniature indisponible",
    search: "Rechercher par nom, projet, espace de travail ou chemin de fichier",
    searchMore: "Rechercher davantage",
    clearSearch: "Effacer la recherche d'artefacts",
    clearFilters: "Effacer les filtres",
    computer: "Ordinateur",
    project: "Projet",
    workspace: "Espace de travail",
    type: "Type",
    sort: "Ordre",
    allComputers: "Tous les ordinateurs",
    allProjects: "Tous les projets",
    allWorkspaces: "Tous les espaces de travail",
    allTypes: "Tous les types",
    all: "Tous les artefacts",
    favorites: "Favoris",
    favorite: "Ajouter {{name}} aux favoris",
    unfavorite: "Retirer {{name}} des favoris",
    preview: "Aperçu de {{name}}",
    conversation: "Ouvrir la conversation pour {{name}}",
    refresh: "Actualiser",
    retry: "Réessayer",
    opening: "Ouverture de l'artefact…",
    unavailable:
      "Cet artefact est indisponible. Vérifiez la connexion à l'ordinateur et l'accès au projet, puis réessayez. [ARTIFACT_UNAVAILABLE]",
    empty: "Aucun artefact dans les conversations enregistrées pour l'instant",
    noMatches: "Aucun artefact ne correspond à ces filtres",
    loading: "Examen des conversations enregistrées…",
    incomplete:
      "Certains ordinateurs n'ont pas pu être recherchés. Reconnectez-vous et actualisez pour réessayer.",
    connect: "Connectez un ordinateur depuis Projets pour parcourir ses artefacts",
    openLibrary: "Ouvrir Projets",
    results_one: "{{count}} artefact · les dates indiquent la dernière référence enregistrée",
    results_other: "{{count}} artefacts · les dates indiquent la dernière référence enregistrée",
    resultsSoFar_one: "{{count}} artefact pour l'instant · la recherche est incomplète",
    resultsSoFar_other: "{{count}} artefacts pour l'instant · la recherche est incomplète",
    sortOrder: {
      latest: "Plus récentes d'abord",
      oldest: "Plus anciennes d'abord",
      name: "Nom A–Z",
    },
    archive: "Archiver",
    archived: "Archivé",
    restore: "Restaurer",
    delete: "Supprimer",
    cancel: "Annuler",
    deleteConfirm: "Supprimer cet artefact et toutes ses versions ? Cette action est irréversible.",
    kind: {
      generated: "Créé par l'agent",
      working: "Fichiers de travail",
      screenshot: "Captures d'écran",
      recording: "Enregistrements",
      file: "Fichiers partagés",
    },
    subtitle: "Fichiers des conversations enregistrées et éléments publiés par les agents",
    previewPublished: "Aperçu de l’élément publié {{name}}",
    publishedAll: "Tous les éléments publiés",
    publishedType: "Publié : {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "Image",
      diagram: "Diagramme",
    },
    showArchived: "Afficher les publications archivées",
    publishedLoadFailed: "Impossible de charger les éléments publiés sur {{computer}}.",
    publishedRetry: "Réessayer les éléments publiés sur {{computer}}",
    publishedUnlinked:
      "Éléments publiés masqués : {{count}}. Les éléments publiés ne sont liés à aucun projet ni espace de travail.",
    publishedOutsideTimeFrame:
      "Éléments publiés antérieurs à cette période : {{count}}. Choisissez Toute la période pour les voir.",
    publishedOpenFailed: "Impossible d’ouvrir cet élément publié.",
    pageReload: "Recharger",
    pageReadOnly: "Lecture seule",
    publishedNoReply: "L’ordinateur n’a pas répondu. Vérifiez cet élément avant de réessayer.",
    comment: "Commenter",
    commentHint: "Que faut-il changer ?",
    commentSendTo: "Envoyer à {{name}}",
    commentSent: "Envoyé à {{name}}",
    commentFailed: "Non envoyé : {{reason}}",
    commentNoBot: "Aucun Bot ici n’a encore de discussion.",
  },
  spreadsheet: {
    editable: "Modifiable",
    unsaved: "Modifications non enregistrées",
    saveChanges: "Enregistrer les modifications",
    cellValue: "Valeur ou formule de la cellule {{address}}",
    conflict: "Le fichier a changé sur cet ordinateur. Rechargez-le avant de l’enregistrer.",
    editFailed:
      "Impossible d’enregistrer ces modifications. Les cellules protégées, fusionnées ou avec des formules matricielles ou partagées peuvent nécessiter Excel. Vos modifications sont conservées.",
    editNote:
      "Modifiez les valeurs ou les formules. Excel recalcule les formules à l’ouverture. Préfixez le texte par une apostrophe pour le conserver comme texte.",
    viewOnly: "Lecture seule",
    zoom: "Zoom",
    download: "Télécharger",
    downloadFile: "Télécharger {{filename}}",
    saveFailed:
      "Impossible d’enregistrer ce tableur. Réessayez le téléchargement. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "La fenêtre d’enregistrement ou de partage est ouverte.",
    open: "Ouvrir une feuille de calcul",
    readOnly: "Lecture seule · Les formules affichent les résultats enregistrés",
    rows: "Lignes {{start}}–{{end}} sur {{count}}",
    previous: "Lignes précédentes",
    next: "Lignes suivantes",
    limited:
      "Aperçu limité aux 10 000 premières lignes et 200 colonnes. Ouvrez un tableur pour voir la suite.",
    selectCell: "Sélectionnez une cellule pour lire sa valeur complète et sa formule.",
    empty: "Cette feuille est vide.",
    failed:
      "Impossible de lire ce fichier. Il est peut-être endommagé ou protégé par un mot de passe. Ouvrez-le dans un tableur.",
    tooLarge:
      "Ce fichier dépasse la limite d’aperçu. Choisissez un fichier de moins de 8 Mo ou ouvrez-le dans un tableur.",
    unavailable:
      "L’ordinateur n’a pas renvoyé les données. Essayez Télécharger dans le menu Fichiers.",
    unsupported:
      "Choisissez un fichier Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), CSV ou TSV.",
  },
  reviewPacket: {
    reviewResult: "Examiner le résultat",
    changes: "Modifications",
    checksUnavailable: "Les vérifications d'aperçu n'ont pas pu être capturées.",
    filesUnavailable: "Les fichiers modifiés n'ont pas pu être capturés.",
    omittedChecks: "{{count}} vérifications omises en raison de la limite du paquet.",
    omittedFiles: "{{count}} fichiers omis en raison de la limite du paquet.",
    imageLimit: "Choisissez jusqu'à 8 captures d'écran PNG ou JPEG (8 Mo chacune, 24 Mo au total).",
    listLimit:
      "Affichage d'au plus 40 captures d'écran de cette conversation et des annotations d'aperçu.",
    imageName: "{{name}} ({{number}})",
    viewImage: "Afficher {{name}}",
    previewUnavailable:
      "L'aperçu de la capture d'écran est indisponible. Choisissez une capture PNG ou JPEG récente.",
    title: "Préparer une revue",
    scope: "{{project}} sur {{computer}}",
    explanation:
      "Capturez les vérifications d'aperçu et les résumés des fichiers modifiés, puis choisissez des captures d'écran pour une archive de revue.",
    prepare: "Capturer les résultats actuels",
    captureHint:
      "Recueille les résumés des fichiers modifiés, les vérifications HTTP de l’aperçu et les observations disponibles de la console pour révision ou exportation. Exécutez les tests du projet séparément.",
    refresh: "Capturer à nouveau",
    checking: "Capture des résultats…",
    checkLimit:
      "Les vérifications d'aperçu valident les réponses HTTP. Les tests du projet et les erreurs côté navigateur ne sont pas vérifiés.",
    noChecks: "Aucune vérification d'aperçu enregistrée n'a été renvoyée.",
    noFiles: "Aucun fichier modifié n'a été renvoyé.",
    unavailable: "Connectez cet espace de travail pour capturer les résultats de la revue.",
    captured: "Capturé à {{time}}",
    screenshots: "Captures d'écran et annotations",
    noScreenshots:
      "Joignez une capture d'écran à une conversation ou annotez l'aperçu pour la rendre disponible ici.",
    select: "Inclure {{name}}",
    selected: "Incluse",
    include: "Inclure",
    notes: "Notes de revue",
    notesPlaceholder: "Que le réviseur doit-il essayer ou surveiller ?",
    export: "Exporter l'archive de revue (ZIP)",
    exporting: "Préparation de l'archive…",
    exported: "Archive de revue préparée.",
    failed:
      "L'archive de revue n'a pas pu être préparée. Réessayez avec moins de captures d'écran.",
    share: "Partager l'application",
    shareHint:
      "Le partage utilise les contrôles existants d'accès aux applications et d'invitation.",
    files: "Fichiers modifiés (non validés)",
    checks: "Vérifications d'aperçu",
    partial: "Certains résultats sont indisponibles. Leur état restera visible dans l'archive.",
    close: "Fermer",
  },
  orchestrate: {
    section: {
      project: "Projet",
    },
  },
  remoteAgent: {
    runsOnLabel: "Runs on",
    chooseProject: "Choisir un projet",
    searchProjects: "Rechercher des projets",
    noMatchingProjects: "Aucun projet correspondant.",
    noSharingDetail: "No computer is sharing models with this one yet.",
  },
  common: {
    errors: {
      hostNotConnected: "L’hôte n’est pas connecté",
    },
  },
  composer: {
    attachments: {
      recentPrompts: "Instructions récentes",
      addMedia: "Ajouter des photos ou vidéos",
    },
    clientCommands: {
      orchestration: "Exécuter une tâche sur les modèles de cet hôte et vos autres appareils",
    },
  },
  agentControls: {
    mode: {
      projectGroup: "Depuis ce projet",
    },
  },
  sessions: {
    contentSearchPartial:
      "{{host}}: Searches saved message snapshots. Some history may be missing.",
    contentSearchUnavailable: "{{host}}: Searches names, titles and branches only.",
    contentSearchLimited: "{{host}}: Message search reached its limit. Try a narrower search.",
  },
  agentList: {
    archiveSheet: {
      title: "Archiver l’agent ?",
      message:
        "L’archivage arrête cet agent et le retire des listes actives sur tous les appareils connectés. Les sous-agents gérés peuvent aussi être archivés. La conversation reste enregistrée dans les discussions archivées, où vous pouvez la désarchiver.",
      failed: "Impossible d’archiver l’agent. Réessayez.",
    },
  },
  message: {
    actions: {
      forkInNewChat: "Forker dans une nouvelle discussion",
    },
    attachments: {
      openInTab: "Ouvrir dans un onglet",
      openChatHistory: "Ouvrir l’historique du chat",
      chatHistoryTitle: "Historique du chat",
      chatHistorySnapshot:
        "La conversation d’origine n’est plus disponible. Affichage de la copie enregistrée avec ce message.",
      chatHistoryUnavailable: "Cet historique du chat n’est plus disponible.",
    },
    todo: {
      currentTask: "Tâche en cours : {{task}}",
    },
  },
  importSession: {
    recoveryHint: "Importez à nouveau une session archivée pour restaurer sa conversation.",
  },
  workspace: {
    fileActions: {
      openWithDefault: "Ouvrir avec l’application par défaut",
    },
    terminal: {
      connected: "Connecté",
      connecting: "Connexion...",
      connectionError: "Erreur de connexion",
    },
    tabs: {
      fallback: {
        preview: "Aperçu",
        localApps: "Apps sur cet ordinateur",
      },
      menu: {
        closeFinishedAgents: "Archiver les agents terminés",
        reattachPanels: "Rattacher",
        moveToNewWindow: "Déplacer vers une nouvelle fenêtre",
        muteTab: "Couper le son de l’onglet",
        unmuteTab: "Réactiver le son de l’onglet",
        stopTerminal: "Arrêter et fermer le terminal",
      },
      actions: {
        preview: "Aperçu",
      },
      explorerSidebar: {
        agents: "Agents",
        moveLeft: "Déplacer l’explorateur à gauche",
        moveRight: "Déplacer l’explorateur à droite",
        automaticPlacement: "Utiliser le placement automatique",
      },
      toasts: {
        failedToReattach:
          "Impossible de rattacher les panneaux. Gardez la fenêtre d’origine ouverte et réessayez.",
        cannotReattach:
          "Enregistrez les panneaux non enregistrés et fermez les aperçus natifs avant de les rattacher.",
        failedToMove: "Impossible de déplacer l’onglet. Il reste dans la fenêtre d’origine.",
      },
      confirmations: {
        stopTerminalConfirm: "Arrêter et fermer",
        closeFinishedAgentsTitle: "Archiver les agents terminés ?",
      },
    },
    header: {
      actions: {
        changes: "Modifications",
        openInEditor: "Ouvrir dans l’éditeur",
        publishDeploy: "Publier et déployer",
        deploy: "Déployer",
      },
    },
    git: {
      actions: {
        commit: {
          tooltip: "Indexe toutes les modifications",
        },
        archiveWarning: {
          message:
            "Cette action archive toute la conversation et toutes les autres conversations de cet espace de travail. Les agents et terminaux en cours seront arrêtés.",
        },
      },
    },
  },
  localApps: {
    title: "Apps sur cet ordinateur",
  },
  newWorkspace: {
    fields: {
      base: "Base",
    },
    errors: {
      requestKeyConflict:
        "Cette demande de chat est en conflit avec une tentative précédente, car sa clé a déjà servi pour un contenu différent. Votre message est conservé ; renvoyez-le pour démarrer un nouveau chat.",
    },
    emptyWorkspace: "Créer un espace de travail vide",
    together: "Votre app, vos conversations et vos terminaux peuvent rester ouverts ensemble.",
    launch: {
      profileLabel: "Profil de terminal",
      defaultShell: "Shell par défaut",
    },
  },
  desktop: {
    updates: {
      status: {
        downloadingWithPercent: "Téléchargement de la mise à jour... {{percent}} %",
      },
    },
  },
  agentAutocomplete: {
    failedToLoad: "Échec du chargement",
  },
  modelSelector: {
    keyCount: "{{count}} clé",
    keyCountPlural: "{{count}} clés",
    connectionCount: "{{count}} connexion",
    connectionCountPlural: "{{count}} connexions",
    searchKeysPlaceholder: "Rechercher des clés...",
    noKeysMatch: "Aucune clé ne correspond à votre recherche",
    searchConnectionsPlaceholder: "Rechercher des connexions...",
    noConnectionsMatch: "Aucune connexion ne correspond à votre recherche",
    automaticKeySwitching: "Changement automatique de clé",
    automaticAccountSwitching: "Automatic account switching",
    automaticAccountSwitchingHint:
      "Use the next signed-in account after a usage limit or sign-in failure",
    automaticConnectionSwitching: "Automatic switching",
    automaticConnectionSwitchingHint:
      "Use the next account or API key after a usage limit or authentication failure",
    automaticConnectionScope: "Sign-in accounts and API keys for this provider",
    automaticAccountScope: "Sign-in accounts for this provider only. API keys are not included.",
    noSharedAccountModels:
      "These accounts have no models in common. Choose an account to use its models.",
    switchingEmptyModels: "Add a connection to choose a model for automatic switching.",
    switchingRemovalHint: "Removing from this list keeps the connection saved.",
    automaticKeySwitchingHint:
      "Utiliser la clé enregistrée suivante en cas de limite de débit ou d’échec de la clé",
    automaticKeysShort: "Auto",
    searchSharedModelsPlaceholder: "Search shared models...",
    turnOffAutomaticKeys: "Use {{key}} only",
    sharedModels: "Shared models",
    noSharedModels:
      "These keys have no models in common. Choose a model from an individual key or change your saved keys in Connections.",
    automaticKeyScope: "Saved keys only. Sign-in connections are not included.",
  },
  providerSelection: {
    notCheckedReason: "Aucun modèle n’a encore été signalé.",
  },
  pairing: {
    connectionMethods: {
      methodsLabel: "Méthodes de connexion",
      intentPrompt: "Continuez votre travail en vous connectant à Amble sur un autre ordinateur.",
    },
    scan: {
      notAmbleCode: "Ce code QR n’est pas un code d’association Amble.",
      invitationFailed:
        "Impossible d’accepter cette invitation. Vérifiez qu’elle est toujours valide, puis réessayez.",
    },
  },
  rewind: {
    review: "Review changes",
    reviewHint: "See edited files before deciding what to keep",
  },
  linkActions: {
    openInApp: "Ouvrir dans Amble",
    openInDefaultBrowser: "Ouvrir dans le navigateur par défaut",
    openLink: "Ouvrir le lien",
    copyLink: "Copier le lien",
  },
  downloads: {
    saveOrShare: "Enregistrer ou partager",
    readyToShare: "Prêt à enregistrer ou partager",
    shareFailed:
      "Impossible de partager le fichier. Réessayez ou téléchargez-le à nouveau. (DOWNLOAD_SHARE_FAILED)",
    open: "Open",
    showInFolder: "Show in folder",
    openFailed:
      "The saved file could not be opened. Try again or show it in its folder. (DOWNLOAD_OPEN_FAILED)",
    revealFailed: "The saved file could not be shown. Try again. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Relay downloads are not set up yet",
    relayWarningMessage:
      "Connect directly to this computer, then try Download again. No file was downloaded.",
    directRequired:
      "Connect directly to this computer, then try Download again. Relay downloads are not available yet. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "The computer connection changed. Try Download again. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "This device cannot open the save or share sheet. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    httpFailed:
      "The computer could not send the file (HTTP {{status}}). Try Download again. (FILE_DOWNLOAD_HTTP_FAILED)",
    browserStarted: "Download sent to your browser",
  },
  subagents: {
    parent: {
      parent: "Parent",
    },
    pillLabelWorkingOne: "1 sous-agent en cours",
    pillLabelCompactRunning: "{{count}} en cours",
    pillLabelCompactDone: "{{count}} terminés",
    rowStateRunning: "en cours",
    rowStateNeedsInput: "attend une réponse",
    rowStateReadyToReview: "à relire",
    rowStateFailed: "en échec",
    modelNotReported: "Modèle non communiqué",
    modelNotReportedExplanation: "Le fournisseur n’a pas communiqué le modèle pour ce tour.",
    rowModelAccessibility: "modèle {{model}}",
    parentSubagentAction: "Retour au sous-agent parent",
    parentAgentAction: "Retour à la conversation parente",
  },
  panels: {
    file: {
      videoLocalOnly: "La lecture vidéo est disponible sur l’hôte ou via une connexion locale.",
      pdf: {
        download: "Télécharger",
        options: "Options",
        continuous: "Défilement continu",
        single: "Page unique",
        print: "Imprimer",
        preparingPrint: "Préparation du PDF pour l’impression…",
        printFailed:
          "Ce PDF n’a pas pu être imprimé. Téléchargez-le et imprimez-le dans une application PDF.",
        zoom: "Zoom",
        title: "Lecteur PDF",
        previous: "Page précédente",
        next: "Page suivante",
        page: "Page",
        zoomIn: "Agrandir",
        zoomOut: "Réduire",
        fit: "Ajuster la largeur",
        failed:
          "Ce PDF n’a pas pu être affiché. Téléchargez-le et ouvrez-le dans une application PDF.",
        password: "Mot de passe du PDF",
        unlock: "Ouvrir le PDF",
        wrongPassword: "Mot de passe incorrect. Réessayez.",
        unavailable:
          "Cet ordinateur n’a pas envoyé le contenu du PDF. Téléchargez le fichier ou mettez Amble à jour sur cet ordinateur.",
      },
      videoPlayerLabel: "Lecteur vidéo pour {{filename}}",
      editor: {
        saved: "Enregistré",
        checkFailedTitle: "Impossible de vérifier le fichier sur le disque",
        compareVersions: "Comparer les versions",
        hideComparison: "Masquer la comparaison",
        versionOriginal: "Original (dernier chargement)",
        versionOnComputer: "Sur cet ordinateur",
        versionYourDraft: "Votre brouillon non enregistré",
      },
    },
  },
  toolCallDetails: {
    subAgentActivity: "Activité du sous-agent",
  },
  settings: {
    voice: {
      permissionRequired: "Voice settings need computer management access on this computer.",
      loadError: "Couldn't load voice settings",
      modeSection: "Voice mode",
      dictationSection: "Dictation",
      thisDeviceSection: "This device",
      computerSection: "Computer: {{computerName}}",
      computerSectionNone: "Computer",
      needsUpdate: "This computer needs an update",
      ownerRequired: "Voice settings require Full Access on this computer.",
      offlineLastKnown:
        "Computer offline. Showing last-known voice settings; reconnect to change them.",
      audioSection: "Audio",
      audioReady: "Audio output is available on this device.",
      audioUnavailable: "Audio output is not available in this window.",
      dictationRow: "Dictation",
      dictationRowHint: "Dictate into the composer with the microphone button.",
      modeLabel: "Voice mode",
      modeHint: "Talk to an idle agent from the composer.",
      active: "In use",
      available: "Available",
      unavailable: "Unavailable",
      deviceNote:
        "Microphone access is requested by your system the first time you start dictation or Voice mode. Nothing is enabled automatically.",
      testAudio: "Test audio",
      testAudioHint: "Play a short tone through this device's speakers.",
    },
    groups: {
      thisDevice: "Cet appareil",
      computer: "Ordinateurs",
      interface: "Interface",
      behavior: "Comportement",
      notifications: "Notifications",
      access: "Accès",
      extensions: "Extensions",
      support: "Assistance",
    },
    sections: {
      layout: "Disposition",
      validate: "Valider",
      voice: "Voice",
    },
    hostSections: {
      remoteDesktop: "Remote Desktop",
      pairDevice: "Appareils associés",
    },
    containers: {
      subtitle:
        "Inspectez les services en cours d'exécution et créez des environnements temporaires sur cet ordinateur.",
      scope: "{{name}} : les modifications s'appliquent à cet ordinateur",
      runtime: {
        unavailableHint: "Installez Docker ou Podman sur cet ordinateur.",
      },
    },
    plugins: {
      sourceHint: "Saisissez une source à installer.",
    },
    general: {
      defaultSend: {
        nativeHint:
          "Choisissez ce que fait Envoyer pendant que l’agent travaille. Touchez Envoyer pour envoyer.",
      },
      serviceUrls: {
        label: "Ouverture des liens",
        description:
          "Où ouvrir les URL des scripts en cours et les liens qui ouvrent une nouvelle fenêtre depuis un onglet du navigateur Amble",
      },
      terminalScrollback: {
        error: "Saisissez un nombre entier de lignes de {{min}} à {{max}}.",
      },
      chatDisplay: {
        accessibilityLabel: "Affichage du chat: {{value}}",
      },
    },
    about: {
      updates: {
        automaticDownload: "Télécharger automatiquement les mises à jour",
        automaticDownloadDescription:
          "Télécharge les mises à jour en arrière-plan et les applique au redémarrage de Amble",
      },
    },
    appearance: {
      sidebar: {
        description:
          "Personnalisez la barre latérale sur cet appareil. Utilisez les interrupteurs pour afficher ou masquer les éléments de navigation et les flèches pour modifier leur ordre.",
      },
      fonts: {
        searchPlaceholder: "Rechercher des polices",
        useCustomFont: "Utiliser",
        searchSizePlaceholder: "Rechercher des tailles",
      },
      layout: {
        contentWidthError: "Saisissez une largeur numérique de {{min}} à {{max}} pixels.",
      },
    },
    integrations: {
      talkToAmble: "Parler à Amble",
      connectedServices: "Services connectés",
      workInProgress: "En cours de développement",
      connection: {
        saved: "Credential saved",
        connected: "Connecté",
        notConnected: "Non connecté",
        connect: "Connecter",
        replace: "Remplacer le jeton",
        disconnect: "Déconnecter",
        removeFailed: "Impossible de se déconnecter.",
      },
    },
    host: {
      connections: {
        actions: "Actions pour {{name}}",
      },
      cliAgents: {
        configuredUnverified:
          "Profil configuré · installation non vérifiée · aucune date de connexion",
        startTerminal: "Démarrer un CLI du projet",
        untitled: "Session sans titre",
        lastActivity: "Dernière activité : {{time}}",
        projectUnavailable: "Projet indisponible",
        workspaceUnavailable: "Espace de travail indisponible",
      },
      skills: {
        updateFallback: "Synchronisez les skills fournis sur cet hôte.",
        actions: {
          install: "Installer",
          installing: "Installation…",
          installed: "Installé",
        },
      },
      modelOrchestration: {
        sectionTitle: "Model orchestration",
        description: "Pick which model orchestrates and which models act as sub-agents",
        loading: "Loading orchestration settings...",
        enableTitle: "Enable orchestration",
        enableHint: "The orchestrator delegates work to the selected sub-agent models",
        autoSelectModelsTitle: "Choisir les modèles par tâche",
        autoSelectModelsHint:
          "Peut consommer un peu plus d'utilisation de l'orchestrateur pour la planification supplémentaire.",
        orchestratorTitle: "Orchestrator model",
        orchestratorHint: "The model that plans and delegates to sub-agents",
        subAgentsTitle: "Sub-agent models",
        subAgentsHint: "Models the orchestrator can delegate to",
        noProviders: "Connect a provider to choose models",
        modelUnavailable: "{{model}} is not in the provider catalog",
        clear: "Clear",
        clearOrchestrator: "Clear orchestrator model",
        removeSubAgent: "Remove sub-agent {{model}}",
        crossHost: {
          sectionHint: "Déléguez le travail aux agents de vos autres ordinateurs connectés",
        },
        crossHostTask: {
          taskLabel: "Tâche",
          taskPlaceholder: "Décrivez le travail que chaque appareil doit effectuer",
          workspaceLabel: "Espace de travail",
          chooseWorkspace: "Choisir un espace de travail",
          noWorkspace: "Aucun espace de travail trouvé sur cet appareil",
          noTargets: "Sélectionnez un appareil connecté ci-dessus pour exécuter une tâche",
          taskRequired: "Décrivez ce que les ordinateurs doivent faire",
          targetsUnavailable: "Connectez ou approuvez chaque ordinateur que vous avez activé",
          startOnComputers_one: "Démarrer sur 1 ordinateur",
          startOnComputers_other: "Démarrer sur {{count}} ordinateurs",
          dispatched: "Agent démarré",
          coordinatorGroupTitle: "Coordinateur",
          computersGroupTitle: "Ordinateurs qui effectuent le travail",
          computersGroupHint:
            "Chaque ordinateur activé exécute sa partie avec ses propres modèles et son espace de travail",
          planningTitle: "Répartir le travail avec l'orchestrateur",
          planningHint:
            "Le modèle orchestrateur décide de ce que fait chaque appareil ; cela ajoute un court appel au modèle",
          splitOrchestrate: "Le coordinateur planifie",
          splitBroadcast: "La même tâche sur tous les ordinateurs",
          broadcastHint: "Chaque ordinateur ci-dessous reçoit la même tâche",
          planningUnavailable:
            "Activez l'orchestration et choisissez un modèle orchestrateur pour répartir automatiquement le travail",
          planningWorkspace: "Espace de travail de l'orchestrateur sur {{host}}",
          planning: "Planification...",
          plan: "Planifier",
          runPlan: "Exécuter le plan",
          retryFailed: "Relancer les sous-agents qui n’ont pas terminé",
          runComplete: "Exécution terminée",
          runCompleteHint: "Démarrez une autre exécution pour envoyer la tâche à nouveau",
          newRun: "Démarrer une autre exécution",
          clearPlan: "Effacer le plan",
          orchestratorUnavailable: "L'hôte orchestrateur n'est pas connecté",
          orchestratorWorkspaceRequired: "Choisissez un espace de travail pour l'orchestrateur",
          planInvalid: "Le plan de l'orchestrateur est inutilisable",
          planUnavailable: "Échec de la planification : {{message}}",
          orchestratorHostLabel: "Appareil orchestrateur",
          orchestratorHostHint: "Quel appareil connecté planifie le travail",
          mainModelLabel: "Modèle du coordinateur",
          chooseMainModel: "Choisissez un modèle sur cet ordinateur",
          mainModelUnavailable: "Ce modèle est indisponible sur l’ordinateur sélectionné",
          workerCount_one:
            "{{count}} agent auxiliaire sur {{computers}} ordinateur · limite {{limit}}",
          workerCount_other:
            "{{count}} agents auxiliaires sur {{computers}} ordinateurs · limite {{limit}}",
          saveToSettings: "Enregistrer dans les réglages",
          workerDropped: "Un worker n'a pas pu démarrer ; les autres appareils continuent.",
        },
      },
      remoteDesktop: {
        apps: {
          unavailableProject: "Unavailable project ({{id}})",
        },
      },
    },
    project: {
      scripts: {
        nameDuplicate: "Un script portant ce nom existe déjà.",
      },
    },
  },
};

export const jaRestored = {
  uiRecovery: {
    openProjects: "プロジェクトを開く",
    workspaceMissing:
      "このワークスペースは一覧にありません。アーカイブ、削除、または未読み込みの可能性があります。",
    noMatchingAddons: "このフィルターに一致するアドオンはありません。",
    interfaceSavesImmediately: "インターフェイスを選ぶと、このデバイスにすぐに保存されます。",
    saveAndContinue: "保存して続ける",
    accessSaveHint:
      "「保存して続ける」で、このコンピューターの名前とアクセス設定に変更が適用されます。",
    overwriteTitle: "このコンピューターのバージョンを上書きしますか？",
    overwriteMessage: "このコンピューターのバージョンは未保存の下書きに置き換えられます。",
    addFolderTitle: "プロジェクトを追加",
    addFolderMessage: "このフォルダーをプロジェクトに追加しますか？ {{path}}",
  },
  idleChatUnload: {
    action: "メモリからアンロード",
  },
  bots: {
    newBot: "新しいボット",
    deleteBot: "ボットを削除",
    hostBrowserUnavailable:
      "このコンピューターのブラウザーを起動できませんでした。再試行するか、コンピューターが動作中でブラウザーがインストールされているか確認してください。",
    hostBrowserAllow: "このコンピューターのブラウザーの自動操作を許可",
    hostBrowserHint:
      "このスペシャリストは自分のコンピューターのブラウザーを使います。許可するとそこでタブが開きます。",
  },
  "Give this bot a task": "このボットにタスクを割り当てる",
  "Choose an outcome and when to check in.": "目標と確認するタイミングを選びます。",
  "Refreshing tasks…": "タスクを更新中…",
  "{{count}} more tasks": "他 {{count}} 件のタスク",
  "Active tasks": "実行中のタスク",
  Scheduled: "予定済み",
  "Task options": "タスクのオプション",
  "Task actions: {{name}}": "タスクの操作: {{name}}",
  "Task details": "タスクの詳細",
  "Hide task details": "タスクの詳細を閉じる",
  "Bot actions: {{name}}": "ボットの操作: {{name}}",
  "Hide task form": "タスクのフォームを閉じる",
  compareImplementations: {
    title: "Compare implementations",
    experimental: "Experimental",
    hint: "Try the same task with two agents in separate worktrees. Saved comparisons stay available when turned off.",
    startEntry: "Try two ways",
    savedEntry: "Saved comparisons",
    back: "Back to workspace",
    readOnly:
      "This experiment is off. Saved comparisons are read-only; the runs remain in their workspaces.",
    unavailable: "To use comparisons, open a project on a connected computer you own.",
    loading: "Loading saved comparisons…",
    task: "Task",
    taskPlaceholder: "Describe the task both agents should try",
    profile: "Approach {{side}} profile",
    profilePlaceholder: "Choose an agent profile",
    noProfiles: "Configure an agent profile in Settings > AI & agents > Agent software.",
    cost: "Two runs use roughly twice the provider usage. Each runs in its own worktree.",
    cleanBase:
      "Start from a clean branch with committed changes. Uncommitted files are not copied.",
    start: "Start two runs",
    refresh: "Refresh runs",
    empty: "No saved comparisons for this workspace.",
    approach: "Approach {{side}}",
    base: "Base {{head}} · target {{branch}}",
    openRun: "Open run",
    changes: "Changes",
    stop: "Stop this run",
    use: "Use this one",
    useTitle: "Integrate approach {{side}}?",
    useMessage:
      "Merge this approach's committed changes into {{branch}}. Both runs must be stopped and both checkouts clean. The other worktree is kept.",
    cancel: "Cancel",
    archive: "Archive other run",
    archiveTitle: "Archive the other run?",
    archiveMessage:
      "Archive its agent and workspace. Amble may remove this managed worktree. Uncommitted changes require recovery in the workspace first.",
    recovery:
      "Open the runs to check unknown outcomes or resolve Git conflicts. No action is retried automatically.",
    refreshFirst:
      "Stop both runs, review Changes and test results, then Refresh runs before choosing.",
    historicalTests: "Tests: {{status}} · recorded {{time}} · current content not verified",
    noTests: "Tests: unavailable. Run Tests in this run's workspace.",
    needsInput: "Needs your input",
    testStatuses: {
      running: "running",
      passed: "passed",
      failed: "failed",
      cancelled: "cancelled",
      unknown: "unknown",
    },
    diffLoading: "Loading changes…",
    diffUnavailable:
      "Changes are unavailable. Open this run's Changes view to check access and limits.",
    diffEmpty: "No changes reported against the captured base.",
    operationError:
      "Comparison action could not finish ({{code}}). Check this computer and both workspaces before continuing.",
    phases: {
      preparing: "Preparing worktrees",
      running: "Runs started",
      review: "Ready to compare",
      integrating: "Integration outcome pending",
      integrated: "Selected approach integrated",
      unknown: "Outcome unknown",
    },
    statuses: {
      pending: "Allocation pending",
      prepared: "Worktree ready",
      starting: "Starting",
      initializing: "Initializing",
      running: "Working",
      idle: "Stopped",
      error: "Run error",
      closed: "Closed",
      unknown: "Unknown",
      archived: "Archived",
    },
  },
  verificationRuns: {
    refresh: "Refresh history",
    linkConversation: "Link current conversation",
    offline: "Connect to this computer to review saved test runs.",
    denied: "Access to saved runs is no longer available for this workspace.",
    artifactCaptured: "Captured {{time}}",
    referenceSaved: "Referenced {{time}}",
    title: "Saved test runs",
    localOnly: "Saved on this device. Outcomes are historical; current content is not verified.",
    empty: "No saved test runs for this workspace.",
    checking: "Checking access?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Saved runs cannot be accessed with this connection.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? History could not be saved. The receipt is retained for retry.",
    latest: "Latest run",
    select: "Review this run",
    selected: "Selected for review",
    forget: "Forget",
    forgetTitle: "Forget this saved run?",
    forgetMessage: "Removes this device's saved metadata. Tests, conversations and files are kept.",
    cancel: "Cancel",
    openConversation: "Open conversation",
    openArtifact: "Preview saved artifact",
    refsUnavailable: "Saved references are unavailable or no longer authorized.",
    link: "Link selected screenshots",
    linked: "Selected saved references linked.",
    missing: "Unsent or missing screenshots cannot be saved as history references.",
    pending: "Result not reported",
    captured: "Saved {{time}}",
    finished: "Finished {{time}}",
    started: "Started {{time}}",
  },
  artifactsLibrary: {
    published: "公開済み",
    moreAvailable: "保存済みの会話からさらに検索できます。",
    timeFrame: "期間",
    timeFrames: {
      last30: "過去30日間",
      last60: "過去60日間",
      last90: "過去90日間",
      all: "全期間",
    },
    emptyTimeFrame: "この期間にアーティファクトはありません",
    filters: "フィルターと並び順",
    title: "成果物",
    thumbnailLoading: "サムネイルを読み込み中...",
    thumbnailUnavailable: "サムネイルはありません",
    search: "名前・プロジェクト・ワークスペース・ファイルパスで検索",
    searchMore: "さらに検索",
    clearSearch: "成果物の検索条件を消去",
    clearFilters: "フィルターを消去",
    computer: "コンピューター",
    project: "プロジェクト",
    workspace: "ワークスペース",
    type: "種類",
    sort: "並び順",
    allComputers: "すべてのコンピューター",
    allProjects: "すべてのプロジェクト",
    allWorkspaces: "すべてのワークスペース",
    allTypes: "すべての種類",
    all: "すべての成果物",
    favorites: "お気に入り",
    favorite: "{{name}}をお気に入りに追加",
    unfavorite: "{{name}}をお気に入りから外す",
    preview: "{{name}}をプレビュー",
    conversation: "{{name}}の会話を開く",
    refresh: "更新",
    retry: "もう一度試す",
    opening: "成果物を開いています…",
    unavailable:
      "この成果物は利用できません。コンピューターへの接続とプロジェクトへのアクセス権を確認してから再試行してください。[ARTIFACT_UNAVAILABLE]",
    empty: "保存された会話にはまだ成果物がありません",
    noMatches: "これらのフィルターに一致する成果物はありません",
    loading: "保存された会話を調べています…",
    incomplete: "一部のコンピューターを検索できませんでした。再接続して更新すると再試行できます。",
    connect: "プロジェクトからコンピューターを接続すると、その成果物を閲覧できます",
    openLibrary: "プロジェクトを開く",
    results_one: "{{count}} 件の成果物 · 日付は最後に保存した参照を示します",
    results_other: "{{count}} 件の成果物 · 日付は最後に保存した参照を示します",
    resultsSoFar_one: "現在 {{count}} 件の成果物 · 検索は未完了です",
    resultsSoFar_other: "現在 {{count}} 件の成果物 · 検索は未完了です",
    sortOrder: {
      latest: "新しい順",
      oldest: "古い順",
      name: "名前 A–Z",
    },
    archive: "アーカイブ",
    archived: "アーカイブ済み",
    restore: "復元",
    delete: "削除",
    cancel: "キャンセル",
    deleteConfirm: "この成果物とすべてのバージョンを削除しますか？この操作は元に戻せません。",
    kind: {
      generated: "エージェント作成",
      working: "作業ファイル",
      screenshot: "スクリーンショット",
      recording: "録音",
      file: "共有ファイル",
    },
    subtitle: "保存された会話のファイルと、エージェントが公開した項目",
    previewPublished: "公開された{{name}}をプレビュー",
    publishedAll: "公開項目すべて",
    publishedType: "公開: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "画像",
      diagram: "図",
    },
    showArchived: "アーカイブ済みの公開項目を表示",
    publishedLoadFailed: "{{computer}}の公開項目を読み込めませんでした。",
    publishedRetry: "{{computer}}の公開項目を再読み込み",
    publishedUnlinked:
      "非表示の公開項目: {{count}}件。公開項目はプロジェクトやワークスペースに関連付けられていません。",
    publishedOutsideTimeFrame:
      "この期間より古い公開項目: {{count}}件。「全期間」を選ぶと表示されます。",
    publishedOpenFailed: "この公開項目を開けませんでした。",
    pageReload: "再読み込み",
    pageReadOnly: "読み取り専用",
    publishedNoReply:
      "コンピューターから応答がありません。再試行する前にこの項目を確認してください。",
    comment: "コメント",
    commentHint: "どこを変えますか？",
    commentSendTo: "{{name}} に送る",
    commentSent: "{{name}} に送りました",
    commentFailed: "送信できません: {{reason}}",
    commentNoBot: "チャットのある Bot はまだありません。",
  },
  spreadsheet: {
    editable: "編集可能",
    unsaved: "未保存の変更",
    saveChanges: "変更を保存",
    cellValue: "セル {{address}} の値または数式",
    conflict: "コンピューター上のファイルが変更されました。保存前に再読み込みしてください。",
    editFailed:
      "保存できませんでした。保護・結合されたセルや配列・共有数式は Excel で編集してください。変更は保持されています。",
    editNote:
      "値や数式を編集します。Excel で開くと数式が再計算されます。文字列として保持するには先頭にアポストロフィを付けます。",
    viewOnly: "読み取り専用",
    zoom: "ズーム",
    download: "ダウンロード",
    downloadFile: "{{filename}}をダウンロード",
    saveFailed:
      "スプレッドシートを保存できませんでした。もう一度ダウンロードしてください。(SPREADSHEET_SAVE_FAILED)",
    shareOpened: "保存または共有の画面を開きました。",
    open: "スプレッドシートを開く",
    readOnly: "読み取り専用 · 数式は保存済みの結果を表示",
    rows: "{{count}} 行中 {{start}}–{{end}} 行",
    previous: "前の行",
    next: "次の行",
    limited:
      "プレビューは最初の 10,000 行と 200 列に制限されています。残りは表計算アプリで開いてください。",
    selectCell: "セルを選択すると値全体と数式を確認できます。",
    empty: "このシートは空です。",
    failed:
      "スプレッドシートを読み込めませんでした。破損またはパスワード保護されている可能性があります。表計算アプリで開いてください。",
    tooLarge:
      "プレビューの上限を超えています。8 MB 未満のファイルを選ぶか、表計算アプリで開いてください。",
    unavailable:
      "ホストからデータが返されませんでした。「ファイル」メニューの「ダウンロード」を試してください。",
    unsupported:
      "Excel (.xlsx、.xls、.xlsm)、OpenDocument (.ods)、CSV または TSV ファイルを選択してください。",
  },
  reviewPacket: {
    reviewResult: "結果を確認",
    changes: "変更",
    checksUnavailable: "プレビューチェックを取得できませんでした。",
    filesUnavailable: "変更されたファイルを取得できませんでした。",
    omittedChecks: "パケット上限により {{count}} 件のチェックが省略されました。",
    omittedFiles: "パケット上限により {{count}} 件のファイルが省略されました。",
    imageLimit:
      "PNG または JPEG のスクリーンショットを最大 8 枚選んでください（各 8 MB、合計 24 MB）。",
    listLimit: "この会話とプレビューの注釈から最大 40 枚のスクリーンショットを表示しています。",
    imageName: "{{name}}（{{number}}）",
    viewImage: "{{name}}を表示",
    previewUnavailable:
      "スクリーンショットのプレビューを利用できません。最近の PNG または JPEG を選んでください。",
    title: "レビューを準備",
    scope: "{{computer}} の {{project}}",
    explanation:
      "プレビューチェックと変更ファイルの概要を取得し、レビュー用アーカイブに含めるスクリーンショットを選んでください。",
    prepare: "現在の結果を取得",
    captureHint:
      "変更ファイルの概要、プレビューのHTTPチェック、利用可能なコンソールの記録を、レビューやエクスポート用に収集します。プロジェクトのテストは別途実行してください。",
    refresh: "もう一度取得",
    checking: "結果を取得しています…",
    checkLimit:
      "プレビューチェックは HTTP 応答を検証します。プロジェクトのテストやブラウザ側のエラーは検証されません。",
    noChecks: "登録済みのプレビューチェックは返されませんでした。",
    noFiles: "変更されたファイルは返されませんでした。",
    unavailable: "レビュー結果を取得するには、このワークスペースを接続してください。",
    captured: "{{time}} に取得",
    screenshots: "スクリーンショットと注釈",
    noScreenshots:
      "会話にスクリーンショットを添付するか、プレビューに注釈を付けるとここに表示されます。",
    select: "{{name}}を含める",
    selected: "含める",
    include: "含める",
    notes: "レビューコメント",
    notesPlaceholder: "レビュー担当者に何を試すべきか、どこに注意してほしいですか？",
    export: "レビュー ZIP を書き出す",
    exporting: "アーカイブを準備しています…",
    exported: "レビューアーカイブを準備しました。",
    failed:
      "レビューアーカイブを準備できませんでした。スクリーンショットを減らして再試行してください。",
    share: "アプリを共有",
    shareHint: "共有では既存のアプリアクセスと招待の設定を使います。",
    files: "変更されたファイル（未コミット）",
    checks: "プレビューチェック",
    partial: "一部の結果は利用できません。その状態はアーカイブ内でも確認できます。",
    close: "閉じる",
  },
  orchestrate: {
    section: {
      project: "プロジェクト",
    },
  },
  remoteAgent: {
    runsOnLabel: "Runs on",
    chooseProject: "プロジェクトを選択",
    searchProjects: "プロジェクトを検索",
    noMatchingProjects: "一致するプロジェクトはありません。",
    noSharingDetail: "No computer is sharing models with this one yet.",
  },
  common: {
    errors: {
      hostNotConnected: "ホストが接続されていません",
    },
  },
  composer: {
    attachments: {
      recentPrompts: "最近のプロンプト",
      addMedia: "写真や動画を追加",
    },
    clientCommands: {
      orchestration: "このホストのモデルと他のデバイスで1つのタスクを実行します",
    },
  },
  agentControls: {
    mode: {
      projectGroup: "このプロジェクトから",
    },
  },
  sessions: {
    contentSearchPartial:
      "{{host}}: Searches saved message snapshots. Some history may be missing.",
    contentSearchUnavailable: "{{host}}: Searches names, titles and branches only.",
    contentSearchLimited: "{{host}}: Message search reached its limit. Try a narrower search.",
  },
  agentList: {
    archiveSheet: {
      title: "エージェントをアーカイブしますか？",
      message:
        "アーカイブすると、このエージェントは停止し、接続中のすべてのデバイスのアクティブな一覧から削除されます。管理対象のサブエージェントもアーカイブされる場合があります。会話はアーカイブ済みチャットに保存され、そこからアーカイブを解除できます。",
      failed: "エージェントをアーカイブできませんでした。もう一度お試しください。",
    },
  },
  message: {
    actions: {
      forkInNewChat: "新しいチャットにフォーク",
    },
    attachments: {
      openInTab: "タブで開く",
      openChatHistory: "チャット履歴を開く",
      chatHistoryTitle: "チャット履歴",
      chatHistorySnapshot:
        "元の会話は利用できなくなりました。このメッセージと一緒に保存されたコピーを表示しています。",
      chatHistoryUnavailable: "このチャット履歴は利用できなくなりました。",
    },
    todo: {
      currentTask: "現在のタスク: {{task}}",
    },
  },
  importSession: {
    recoveryHint: "アーカイブしたセッションを再度インポートすると、会話を復元できます。",
  },
  workspace: {
    fileActions: {
      openWithDefault: "既定のアプリで開く",
    },
    terminal: {
      connected: "接続済み",
      connecting: "接続中...",
      connectionError: "接続エラー",
    },
    tabs: {
      fallback: {
        preview: "プレビュー",
        localApps: "このコンピューターのアプリ",
      },
      menu: {
        closeFinishedAgents: "完了したエージェントをアーカイブ",
        reattachPanels: "元に戻す",
        moveToNewWindow: "新しいウィンドウに移動",
        muteTab: "タブをミュート",
        unmuteTab: "タブのミュートを解除",
        stopTerminal: "ターミナルを停止して閉じる",
      },
      actions: {
        preview: "プレビュー",
      },
      explorerSidebar: {
        agents: "エージェント",
        moveLeft: "エクスプローラーを左に移動",
        moveRight: "エクスプローラーを右に移動",
        automaticPlacement: "自動配置を使用",
      },
      toasts: {
        failedToReattach:
          "パネルを戻せませんでした。元のウィンドウを開いたまま、もう一度お試しください。",
        cannotReattach:
          "保存されていないパネルを保存し、ネイティブプレビューを閉じてから戻してください。",
        failedToMove: "タブを移動できませんでした。元のウィンドウに残っています。",
      },
      confirmations: {
        stopTerminalConfirm: "停止して閉じる",
        closeFinishedAgentsTitle: "完了したエージェントをアーカイブしますか？",
      },
    },
    header: {
      actions: {
        changes: "変更",
        openInEditor: "エディターで開く",
        publishDeploy: "公開とデプロイ",
        deploy: "デプロイ",
      },
    },
    git: {
      actions: {
        commit: {
          tooltip: "すべての変更をステージ",
        },
        archiveWarning: {
          message:
            "このチャット全体と、このワークスペース内の他のすべてのチャットをアーカイブします。実行中のエージェントとターミナルは停止されます。",
        },
      },
    },
  },
  localApps: {
    title: "このコンピューターのアプリ",
  },
  newWorkspace: {
    fields: {
      base: "ベース",
    },
    errors: {
      requestKeyConflict:
        "このチャット要求は、同じリクエストキーが異なる内容に使用されているため、以前の試行と競合しました。メッセージは保持されています。新しいチャットを開始するには、もう一度送信してください。",
    },
    emptyWorkspace: "空のワークスペースを作成",
    together: "アプリ、会話、ターミナルは同時に開いたままにできます。",
    launch: {
      profileLabel: "ターミナルプロファイル",
      defaultShell: "デフォルトシェル",
    },
  },
  desktop: {
    updates: {
      status: {
        downloadingWithPercent: "更新をダウンロード中... {{percent}}%",
      },
    },
  },
  agentAutocomplete: {
    failedToLoad: "読み込みに失敗しました",
  },
  modelSelector: {
    keyCount: "{{count}}個のキー",
    keyCountPlural: "{{count}}個のキー",
    connectionCount: "{{count}}件の接続",
    connectionCountPlural: "{{count}}件の接続",
    searchKeysPlaceholder: "キーを検索...",
    noKeysMatch: "検索に一致するキーがありません",
    searchConnectionsPlaceholder: "接続を検索...",
    noConnectionsMatch: "検索に一致する接続がありません",
    automaticKeySwitching: "キーの自動切り替え",
    automaticAccountSwitching: "Automatic account switching",
    automaticAccountSwitchingHint:
      "Use the next signed-in account after a usage limit or sign-in failure",
    automaticConnectionSwitching: "Automatic switching",
    automaticConnectionSwitchingHint:
      "Use the next account or API key after a usage limit or authentication failure",
    automaticConnectionScope: "Sign-in accounts and API keys for this provider",
    automaticAccountScope: "Sign-in accounts for this provider only. API keys are not included.",
    noSharedAccountModels:
      "These accounts have no models in common. Choose an account to use its models.",
    switchingEmptyModels: "Add a connection to choose a model for automatic switching.",
    switchingRemovalHint: "Removing from this list keeps the connection saved.",
    automaticKeySwitchingHint: "レート制限またはキーのエラー時に次の保存済みキーを使用",
    automaticKeysShort: "Auto",
    searchSharedModelsPlaceholder: "Search shared models...",
    turnOffAutomaticKeys: "Use {{key}} only",
    sharedModels: "Shared models",
    noSharedModels:
      "These keys have no models in common. Choose a model from an individual key or change your saved keys in Connections.",
    automaticKeyScope: "Saved keys only. Sign-in connections are not included.",
  },
  providerSelection: {
    notCheckedReason: "モデルはまだ報告されていません。",
  },
  pairing: {
    connectionMethods: {
      methodsLabel: "接続方法",
      intentPrompt: "別のコンピューターの Amble に接続して作業を続けます。",
    },
    scan: {
      notAmbleCode: "このQRコードはAmbleのペアリングコードではありません。",
      invitationFailed:
        "この招待を受け付けられませんでした。有効な招待か確認して、もう一度お試しください。",
    },
  },
  rewind: {
    review: "Review changes",
    reviewHint: "See edited files before deciding what to keep",
  },
  linkActions: {
    openInApp: "Amble で開く",
    openInDefaultBrowser: "デフォルトのブラウザで開く",
    openLink: "リンクを開く",
    copyLink: "リンクをコピー",
  },
  downloads: {
    saveOrShare: "保存または共有",
    readyToShare: "保存または共有できます",
    shareFailed:
      "ファイルを共有できませんでした。もう一度試すか、再度ダウンロードしてください。 (DOWNLOAD_SHARE_FAILED)",
    open: "Open",
    showInFolder: "Show in folder",
    openFailed:
      "The saved file could not be opened. Try again or show it in its folder. (DOWNLOAD_OPEN_FAILED)",
    revealFailed: "The saved file could not be shown. Try again. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Relay downloads are not set up yet",
    relayWarningMessage:
      "Connect directly to this computer, then try Download again. No file was downloaded.",
    directRequired:
      "Connect directly to this computer, then try Download again. Relay downloads are not available yet. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "The computer connection changed. Try Download again. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "This device cannot open the save or share sheet. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    httpFailed:
      "The computer could not send the file (HTTP {{status}}). Try Download again. (FILE_DOWNLOAD_HTTP_FAILED)",
    browserStarted: "Download sent to your browser",
  },
  subagents: {
    parent: {
      parent: "親",
    },
    pillLabelWorkingOne: "サブエージェント 1 件実行中",
    pillLabelCompactRunning: "{{count}}件実行中",
    pillLabelCompactDone: "{{count}}件完了",
    rowStateRunning: "実行中",
    rowStateNeedsInput: "入力待ち",
    rowStateReadyToReview: "レビュー待ち",
    rowStateFailed: "失敗",
    modelNotReported: "モデル未報告",
    modelNotReportedExplanation: "プロバイダーはこのターンのモデルを報告していません。",
    rowModelAccessibility: "モデル {{model}}",
    parentSubagentAction: "親サブエージェントに戻る",
    parentAgentAction: "親の会話に戻る",
  },
  panels: {
    file: {
      videoLocalOnly: "動画はホスト上またはローカル接続で再生できます。",
      pdf: {
        download: "ダウンロード",
        options: "オプション",
        continuous: "連続スクロール",
        single: "単一ページ",
        print: "印刷",
        preparingPrint: "PDFの印刷を準備しています…",
        printFailed: "このPDFを印刷できませんでした。ダウンロードしてPDFアプリで印刷してください。",
        zoom: "ズーム",
        title: "PDF ビューアー",
        previous: "前のページ",
        next: "次のページ",
        page: "ページ",
        zoomIn: "拡大",
        zoomOut: "縮小",
        fit: "幅に合わせる",
        failed: "この PDF を表示できませんでした。ダウンロードして PDF アプリで開いてください。",
        password: "PDF のパスワード",
        unlock: "PDF を開く",
        wrongPassword: "パスワードが正しくありません。もう一度お試しください。",
        unavailable:
          "このコンピューターから PDF の内容が送信されませんでした。ファイルをダウンロードするか、そのコンピューターの Amble を更新してください。",
      },
      videoPlayerLabel: "{{filename}} の動画プレーヤー",
      editor: {
        saved: "保存済み",
        checkFailedTitle: "ディスク上のファイルを確認できませんでした",
        compareVersions: "バージョンを比較",
        hideComparison: "比較を非表示",
        versionOriginal: "元の内容（最後に読み込み）",
        versionOnComputer: "このコンピューター上",
        versionYourDraft: "未保存の下書き",
      },
    },
  },
  toolCallDetails: {
    subAgentActivity: "サブエージェントアクティビティ",
  },
  settings: {
    voice: {
      permissionRequired: "Voice settings need computer management access on this computer.",
      loadError: "Couldn't load voice settings",
      modeSection: "Voice mode",
      dictationSection: "Dictation",
      thisDeviceSection: "This device",
      computerSection: "Computer: {{computerName}}",
      computerSectionNone: "Computer",
      needsUpdate: "This computer needs an update",
      ownerRequired: "Voice settings require Full Access on this computer.",
      offlineLastKnown:
        "Computer offline. Showing last-known voice settings; reconnect to change them.",
      audioSection: "Audio",
      audioReady: "Audio output is available on this device.",
      audioUnavailable: "Audio output is not available in this window.",
      dictationRow: "Dictation",
      dictationRowHint: "Dictate into the composer with the microphone button.",
      modeLabel: "Voice mode",
      modeHint: "Talk to an idle agent from the composer.",
      active: "In use",
      available: "Available",
      unavailable: "Unavailable",
      deviceNote:
        "Microphone access is requested by your system the first time you start dictation or Voice mode. Nothing is enabled automatically.",
      testAudio: "Test audio",
      testAudioHint: "Play a short tone through this device's speakers.",
    },
    groups: {
      thisDevice: "このデバイス",
      computer: "コンピューター",
      interface: "インターフェース",
      behavior: "動作",
      notifications: "通知",
      access: "アクセス",
      extensions: "拡張機能",
      support: "サポート",
    },
    sections: {
      layout: "レイアウト",
      validate: "検証",
      voice: "Voice",
    },
    hostSections: {
      remoteDesktop: "Remote Desktop",
      pairDevice: "ペアリング済みデバイス",
    },
    containers: {
      subtitle: "このコンピューターで実行中のサービスを確認し、一時的な環境を作成できます。",
      scope: "{{name}} — 変更はこのコンピューターに適用されます",
      runtime: {
        unavailableHint: "このコンピューターに Docker または Podman をインストールしてください。",
      },
    },
    plugins: {
      sourceHint: "インストールするソースを入力してください。",
    },
    general: {
      defaultSend: {
        nativeHint:
          "エージェントの実行中に送信ボタンが何をするか選びます。送信するにはボタンをタップします。",
      },
      serviceUrls: {
        label: "リンクを開く場所",
        description:
          "実行中のスクリプトの URL と、Amble のブラウザータブで新しいウィンドウを開くリンクの表示先",
      },
      terminalScrollback: {
        error: "行数を {{min}}〜{{max}} の整数で入力してください。",
      },
      chatDisplay: {
        accessibilityLabel: "チャットの表示: {{value}}",
      },
    },
    about: {
      updates: {
        automaticDownload: "更新を自動的にダウンロード",
        automaticDownloadDescription:
          "更新をバックグラウンドでダウンロードし、Ambleの再起動時に適用します",
      },
    },
    appearance: {
      sidebar: {
        description:
          "このデバイスのサイドバーをカスタマイズします。スイッチでナビゲーション項目の表示・非表示を切り替え、矢印で順序を変更できます。",
      },
      fonts: {
        searchPlaceholder: "フォントを検索",
        useCustomFont: "使用",
        searchSizePlaceholder: "サイズを検索",
      },
      layout: {
        contentWidthError: "幅を {{min}}〜{{max}} ピクセルの数値で入力してください。",
      },
    },
    integrations: {
      talkToAmble: "Amble と話す",
      connectedServices: "接続済みサービス",
      workInProgress: "開発中",
      connection: {
        saved: "Credential saved",
        connected: "接続済み",
        notConnected: "未接続",
        connect: "接続",
        replace: "トークンを置き換え",
        disconnect: "切断",
        removeFailed: "切断できませんでした。",
      },
    },
    host: {
      connections: {
        actions: "{{name}} の操作",
      },
      cliAgents: {
        configuredUnverified: "設定済みプロファイル · インストール未確認 · 接続日時なし",
        startTerminal: "プロジェクトのCLIを開始",
        untitled: "無題のセッション",
        lastActivity: "最終アクティビティ：{{time}}",
        projectUnavailable: "プロジェクトを利用できません",
        workspaceUnavailable: "ワークスペースを利用できません",
      },
      skills: {
        updateFallback: "バンドルされたスキルをマシンに同期します。",
        actions: {
          install: "インストール",
          installing: "インストール中...",
          installed: "インストール済み",
        },
      },
      modelOrchestration: {
        sectionTitle: "Model orchestration",
        description: "Pick which model orchestrates and which models act as sub-agents",
        loading: "Loading orchestration settings...",
        enableTitle: "Enable orchestration",
        enableHint: "The orchestrator delegates work to the selected sub-agent models",
        autoSelectModelsTitle: "タスクごとにモデルを選択",
        autoSelectModelsHint:
          "追加の計画のため、オーケストレーターの使用量が少し増える場合があります。",
        orchestratorTitle: "Orchestrator model",
        orchestratorHint: "The model that plans and delegates to sub-agents",
        subAgentsTitle: "Sub-agent models",
        subAgentsHint: "Models the orchestrator can delegate to",
        noProviders: "Connect a provider to choose models",
        modelUnavailable: "{{model}} is not in the provider catalog",
        clear: "Clear",
        clearOrchestrator: "Clear orchestrator model",
        removeSubAgent: "Remove sub-agent {{model}}",
        crossHost: {
          sectionHint: "接続中の他のコンピューターのエージェントに作業を委任します",
        },
        crossHostTask: {
          taskLabel: "タスク",
          taskPlaceholder: "各デバイスが行う作業を説明してください",
          workspaceLabel: "ワークスペース",
          chooseWorkspace: "ワークスペースを選択",
          noWorkspace: "このデバイスにワークスペースが見つかりません",
          noTargets: "タスクを実行するには上で接続中のデバイスを選択してください",
          taskRequired: "コンピューターで実行する作業を説明してください",
          targetsUnavailable: "有効にしたすべてのコンピューターを接続または承認してください",
          startOnComputers_one: "1台のコンピューターで開始",
          startOnComputers_other: "{{count}}台のコンピューターで開始",
          dispatched: "エージェントを起動しました",
          coordinatorGroupTitle: "コーディネーター",
          computersGroupTitle: "作業を実行するコンピューター",
          computersGroupHint:
            "有効にした各コンピューターが、自分のモデルとワークスペースで担当する作業を実行します",
          planningTitle: "オーケストレーターで作業を分割",
          planningHint:
            "オーケストレーターモデルが各デバイスの作業を決めます（モデル呼び出しが1回増えます）",
          splitOrchestrate: "コーディネーターが計画",
          splitBroadcast: "すべてのコンピューターで同じタスク",
          broadcastHint: "以下のすべてのコンピューターに同じタスクが送られます",
          planningUnavailable:
            "自動で作業を分割するにはオーケストレーションを有効にしてオーケストレーターモデルを選択してください",
          planningWorkspace: "{{host}} のオーケストレーターワークスペース",
          planning: "計画中...",
          plan: "計画",
          runPlan: "計画を実行",
          retryFailed: "未完了のサブエージェントを再試行",
          runComplete: "実行完了",
          runCompleteHint: "もう一度送信するには、別の実行を開始してください",
          newRun: "別の実行を開始",
          clearPlan: "計画を破棄",
          orchestratorUnavailable: "オーケストレーターのホストが接続されていません",
          orchestratorWorkspaceRequired: "オーケストレーターのワークスペースを選択してください",
          planInvalid: "オーケストレーターの計画を利用できませんでした",
          planUnavailable: "計画に失敗しました: {{message}}",
          orchestratorHostLabel: "オーケストレーターのデバイス",
          orchestratorHostHint: "どの接続デバイスが作業を計画するか",
          mainModelLabel: "コーディネーターのモデル",
          chooseMainModel: "このコンピューターのモデルを選択してください",
          mainModelUnavailable: "選択したコンピューターでこのモデルは利用できません",
          workerCount_one:
            "{{computers}}台のコンピューターで{{count}}件の補助エージェント · 上限{{limit}}",
          workerCount_other:
            "{{computers}}台のコンピューターで{{count}}件の補助エージェント · 上限{{limit}}",
          saveToSettings: "設定に保存",
          workerDropped: "ワーカーを開始できませんでした。他のデバイスは実行を続けます。",
        },
      },
      remoteDesktop: {
        apps: {
          unavailableProject: "Unavailable project ({{id}})",
        },
      },
    },
    project: {
      scripts: {
        nameDuplicate: "この名前のスクリプトは既に存在します。",
      },
    },
  },
};

export const koRestored = {
  uiRecovery: {
    openProjects: "프로젝트 열기",
    workspaceMissing:
      "이 작업 공간이 목록에 없습니다. 보관되었거나 삭제되었거나 아직 불러오지 못했을 수 있습니다.",
    noMatchingAddons: "이 필터와 일치하는 추가 기능이 없습니다.",
    interfaceSavesImmediately: "인터페이스를 선택하면 이 기기에 즉시 저장됩니다.",
    saveAndContinue: "저장하고 계속",
    accessSaveHint: "저장하고 계속하면 이 컴퓨터의 이름과 접근 설정에 변경 사항이 적용됩니다.",
    overwriteTitle: "이 컴퓨터의 버전을 덮어쓸까요?",
    overwriteMessage: "이 컴퓨터의 버전이 저장하지 않은 초안으로 대체됩니다.",
    addFolderTitle: "프로젝트 추가",
    addFolderMessage: "이 폴더를 프로젝트에 추가할까요? {{path}}",
  },
  idleChatUnload: {
    action: "메모리에서 언로드",
  },
  bots: {
    newBot: "새 봇",
    deleteBot: "봇 삭제",
    hostBrowserUnavailable:
      "이 컴퓨터의 브라우저를 시작할 수 없습니다. 다시 시도하거나 컴퓨터가 켜져 있고 브라우저가 설치되어 있는지 확인하세요.",
    hostBrowserAllow: "이 컴퓨터 브라우저의 자동화 허용",
    hostBrowserHint:
      "이 전문가는 자신의 컴퓨터에 있는 브라우저를 사용합니다. 허용하면 그곳에서 탭이 열립니다.",
  },
  "Give this bot a task": "이 봇에 작업 할당",
  "Choose an outcome and when to check in.": "목표와 확인할 시점을 선택하세요.",
  "Refreshing tasks…": "작업 새로 고치는 중…",
  "{{count}} more tasks": "작업 {{count}}개 더",
  "Active tasks": "활성 작업",
  Scheduled: "예약됨",
  "Task options": "작업 옵션",
  "Task actions: {{name}}": "작업 동작: {{name}}",
  "Task details": "작업 세부 정보",
  "Hide task details": "작업 세부 정보 숨기기",
  "Bot actions: {{name}}": "봇 동작: {{name}}",
  "Hide task form": "작업 양식 숨기기",
  compareImplementations: {
    title: "Compare implementations",
    experimental: "Experimental",
    hint: "Try the same task with two agents in separate worktrees. Saved comparisons stay available when turned off.",
    startEntry: "Try two ways",
    savedEntry: "Saved comparisons",
    back: "Back to workspace",
    readOnly:
      "This experiment is off. Saved comparisons are read-only; the runs remain in their workspaces.",
    unavailable: "To use comparisons, open a project on a connected computer you own.",
    loading: "Loading saved comparisons…",
    task: "Task",
    taskPlaceholder: "Describe the task both agents should try",
    profile: "Approach {{side}} profile",
    profilePlaceholder: "Choose an agent profile",
    noProfiles: "Configure an agent profile in Settings > AI & agents > Agent software.",
    cost: "Two runs use roughly twice the provider usage. Each runs in its own worktree.",
    cleanBase:
      "Start from a clean branch with committed changes. Uncommitted files are not copied.",
    start: "Start two runs",
    refresh: "Refresh runs",
    empty: "No saved comparisons for this workspace.",
    approach: "Approach {{side}}",
    base: "Base {{head}} · target {{branch}}",
    openRun: "Open run",
    changes: "Changes",
    stop: "Stop this run",
    use: "Use this one",
    useTitle: "Integrate approach {{side}}?",
    useMessage:
      "Merge this approach's committed changes into {{branch}}. Both runs must be stopped and both checkouts clean. The other worktree is kept.",
    cancel: "Cancel",
    archive: "Archive other run",
    archiveTitle: "Archive the other run?",
    archiveMessage:
      "Archive its agent and workspace. Amble may remove this managed worktree. Uncommitted changes require recovery in the workspace first.",
    recovery:
      "Open the runs to check unknown outcomes or resolve Git conflicts. No action is retried automatically.",
    refreshFirst:
      "Stop both runs, review Changes and test results, then Refresh runs before choosing.",
    historicalTests: "Tests: {{status}} · recorded {{time}} · current content not verified",
    noTests: "Tests: unavailable. Run Tests in this run's workspace.",
    needsInput: "Needs your input",
    testStatuses: {
      running: "running",
      passed: "passed",
      failed: "failed",
      cancelled: "cancelled",
      unknown: "unknown",
    },
    diffLoading: "Loading changes…",
    diffUnavailable:
      "Changes are unavailable. Open this run's Changes view to check access and limits.",
    diffEmpty: "No changes reported against the captured base.",
    operationError:
      "Comparison action could not finish ({{code}}). Check this computer and both workspaces before continuing.",
    phases: {
      preparing: "Preparing worktrees",
      running: "Runs started",
      review: "Ready to compare",
      integrating: "Integration outcome pending",
      integrated: "Selected approach integrated",
      unknown: "Outcome unknown",
    },
    statuses: {
      pending: "Allocation pending",
      prepared: "Worktree ready",
      starting: "Starting",
      initializing: "Initializing",
      running: "Working",
      idle: "Stopped",
      error: "Run error",
      closed: "Closed",
      unknown: "Unknown",
      archived: "Archived",
    },
  },
  verificationRuns: {
    refresh: "Refresh history",
    linkConversation: "Link current conversation",
    offline: "Connect to this computer to review saved test runs.",
    denied: "Access to saved runs is no longer available for this workspace.",
    artifactCaptured: "Captured {{time}}",
    referenceSaved: "Referenced {{time}}",
    title: "Saved test runs",
    localOnly: "Saved on this device. Outcomes are historical; current content is not verified.",
    empty: "No saved test runs for this workspace.",
    checking: "Checking access?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Saved runs cannot be accessed with this connection.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? History could not be saved. The receipt is retained for retry.",
    latest: "Latest run",
    select: "Review this run",
    selected: "Selected for review",
    forget: "Forget",
    forgetTitle: "Forget this saved run?",
    forgetMessage: "Removes this device's saved metadata. Tests, conversations and files are kept.",
    cancel: "Cancel",
    openConversation: "Open conversation",
    openArtifact: "Preview saved artifact",
    refsUnavailable: "Saved references are unavailable or no longer authorized.",
    link: "Link selected screenshots",
    linked: "Selected saved references linked.",
    missing: "Unsent or missing screenshots cannot be saved as history references.",
    pending: "Result not reported",
    captured: "Saved {{time}}",
    finished: "Finished {{time}}",
    started: "Started {{time}}",
  },
  artifactsLibrary: {
    published: "게시됨",
    moreAvailable: "저장된 대화에서 더 많은 항목을 검색할 수 있습니다.",
    timeFrame: "기간",
    timeFrames: {
      last30: "최근 30일",
      last60: "최근 60일",
      last90: "최근 90일",
      all: "전체 기간",
    },
    emptyTimeFrame: "이 기간에 아티팩트가 없습니다",
    filters: "필터 및 정렬",
    title: "산출물",
    thumbnailLoading: "썸네일을 불러오는 중...",
    thumbnailUnavailable: "썸네일을 사용할 수 없음",
    search: "이름, 프로젝트, 작업 공간 또는 파일 경로로 검색",
    searchMore: "더 검색",
    clearSearch: "산출물 검색 지우기",
    clearFilters: "필터 지우기",
    computer: "컴퓨터",
    project: "프로젝트",
    workspace: "작업 공간",
    type: "유형",
    sort: "정렬",
    allComputers: "모든 컴퓨터",
    allProjects: "모든 프로젝트",
    allWorkspaces: "모든 작업 공간",
    allTypes: "모든 유형",
    all: "모든 산출물",
    favorites: "즐겨찾기",
    favorite: "{{name}} 즐겨찾기",
    unfavorite: "{{name}} 즐겨찾기에서 제거",
    preview: "{{name}} 미리 보기",
    conversation: "{{name}} 대화 열기",
    refresh: "새로 고침",
    retry: "다시 시도",
    opening: "산출물을 여는 중…",
    unavailable:
      "이 산출물을 사용할 수 없습니다. 컴퓨터 연결과 프로젝트 접근 권한을 확인한 뒤 다시 시도하세요. [ARTIFACT_UNAVAILABLE]",
    empty: "저장된 대화에는 아직 산출물이 없습니다",
    noMatches: "이 필터와 일치하는 산출물이 없습니다",
    loading: "저장된 대화를 살펴보는 중…",
    incomplete: "일부 컴퓨터를 검색하지 못했습니다. 다시 연결한 뒤 새로 고쳐서 재시도하세요.",
    connect: "프로젝트에서 컴퓨터를 연결하여 아티팩트를 탐색하세요",
    openLibrary: "프로젝트 열기",
    results_one: "산출물 {{count}}개 · 날짜는 최근 저장된 기준을 표시합니다",
    results_other: "산출물 {{count}}개 · 날짜는 최근 저장된 기준을 표시합니다",
    resultsSoFar_one: "지금까지 산출물 {{count}}개 · 검색이 아직 끝나지 않았습니다",
    resultsSoFar_other: "지금까지 산출물 {{count}}개 · 검색이 아직 끝나지 않았습니다",
    sortOrder: {
      latest: "최신순",
      oldest: "오래된 순",
      name: "이름 A–Z",
    },
    archive: "보관",
    archived: "보관됨",
    restore: "복원",
    delete: "삭제",
    cancel: "취소",
    deleteConfirm: "이 산출물과 모든 버전을 삭제할까요? 되돌릴 수 없습니다.",
    kind: {
      generated: "에이전트가 만듦",
      working: "작업 파일",
      screenshot: "스크린샷",
      recording: "녹음",
      file: "공유 파일",
    },
    subtitle: "저장된 대화의 파일과 에이전트가 게시한 항목",
    previewPublished: "게시된 {{name}} 미리 보기",
    publishedAll: "게시 항목 전체",
    publishedType: "게시됨: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "이미지",
      diagram: "다이어그램",
    },
    showArchived: "보관된 게시 항목 표시",
    publishedLoadFailed: "{{computer}}의 게시 항목을 불러오지 못했습니다.",
    publishedRetry: "{{computer}}의 게시 항목 다시 시도",
    publishedUnlinked:
      "숨겨진 게시 항목: {{count}}개. 게시 항목은 프로젝트나 작업 공간에 연결되지 않습니다.",
    publishedOutsideTimeFrame:
      "이 기간보다 오래된 게시 항목: {{count}}개. 전체 기간을 선택하면 볼 수 있습니다.",
    publishedOpenFailed: "이 게시 항목을 열 수 없습니다.",
    pageReload: "새로고침",
    pageReadOnly: "읽기 전용",
    publishedNoReply: "컴퓨터가 응답하지 않았습니다. 다시 시도하기 전에 이 항목을 확인하세요.",
    comment: "댓글",
    commentHint: "무엇을 바꿀까요?",
    commentSendTo: "{{name}}에게 보내기",
    commentSent: "{{name}}에게 보냄",
    commentFailed: "보내지 못함: {{reason}}",
    commentNoBot: "아직 채팅이 있는 Bot이 없습니다.",
  },
  spreadsheet: {
    editable: "편집 가능",
    unsaved: "저장하지 않은 변경 사항",
    saveChanges: "변경 사항 저장",
    cellValue: "셀 {{address}} 값 또는 수식",
    conflict: "컴퓨터의 파일이 변경되었습니다. 저장하기 전에 다시 불러오세요.",
    editFailed:
      "저장할 수 없습니다. 보호되거나 병합된 셀, 배열 또는 공유 수식은 Excel이 필요할 수 있습니다. 변경 사항은 유지됩니다.",
    editNote:
      "값이나 수식을 편집하세요. Excel에서 열면 수식을 다시 계산합니다. 텍스트로 유지하려면 앞에 작은따옴표를 붙이세요.",
    viewOnly: "읽기 전용",
    zoom: "확대/축소",
    download: "다운로드",
    downloadFile: "{{filename}} 다운로드",
    saveFailed:
      "스프레드시트를 저장하지 못했습니다. 다시 다운로드해 주세요. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "저장 또는 공유 화면이 열렸습니다.",
    open: "스프레드시트 열기",
    readOnly: "읽기 전용 · 수식은 저장된 결과 표시",
    rows: "{{count}}행 중 {{start}}–{{end}}행",
    previous: "이전 행",
    next: "다음 행",
    limited:
      "미리 보기는 처음 10,000행과 200열로 제한됩니다. 나머지는 스프레드시트 앱에서 확인하세요.",
    selectCell: "셀을 선택하면 전체 값과 수식을 볼 수 있습니다.",
    empty: "이 워크시트는 비어 있습니다.",
    failed:
      "스프레드시트를 읽을 수 없습니다. 파일이 손상되었거나 암호로 보호되었을 수 있습니다. 스프레드시트 앱에서 열어 보세요.",
    tooLarge:
      "미리 보기 제한을 초과했습니다. 8 MB 미만 파일을 선택하거나 스프레드시트 앱에서 여세요.",
    unavailable: "호스트가 데이터를 반환하지 않았습니다. 파일 메뉴에서 다운로드를 시도하세요.",
    unsupported: "Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), CSV 또는 TSV 파일을 선택하세요.",
  },
  reviewPacket: {
    reviewResult: "결과 검토",
    changes: "변경 사항",
    checksUnavailable: "미리보기 검사를 가져오지 못했습니다.",
    filesUnavailable: "변경된 파일을 가져오지 못했습니다.",
    omittedChecks: "패킷 한도 때문에 검사 {{count}}개가 제외되었습니다.",
    omittedFiles: "패킷 한도 때문에 파일 {{count}}개가 제외되었습니다.",
    imageLimit: "PNG 또는 JPEG 스크린샷을 최대 8장 선택하세요(각 8MB, 총 24MB).",
    listLimit: "이 대화와 미리보기 주석에서 스크린샷을 최대 40장 보여 줍니다.",
    imageName: "{{name}}({{number}})",
    viewImage: "{{name}} 보기",
    previewUnavailable: "스크린샷 미리보기를 사용할 수 없습니다. 최근 PNG 또는 JPEG를 선택하세요.",
    title: "리뷰 준비",
    scope: "{{computer}}의 {{project}}",
    explanation:
      "미리보기 검사와 변경 파일 요약을 가져온 뒤, 리뷰 보관소에 넣을 스크린샷을 선택하세요.",
    prepare: "현재 결과 가져오기",
    captureHint:
      "검토하거나 내보낼 수 있도록 변경 파일 요약, 미리 보기 HTTP 검사, 사용 가능한 콘솔 기록을 수집합니다. 프로젝트 테스트는 별도로 실행하세요.",
    refresh: "다시 가져오기",
    checking: "결과를 가져오는 중…",
    checkLimit:
      "미리보기 검사는 HTTP 응답을 확인합니다. 프로젝트 테스트와 브라우저 측 오류는 확인하지 않습니다.",
    noChecks: "등록된 미리보기 검사가 반환되지 않았습니다.",
    noFiles: "변경된 파일이 반환되지 않았습니다.",
    unavailable: "리뷰 결과를 가져오려면 이 작업 공간을 연결하세요.",
    captured: "{{time}}에 가져옴",
    screenshots: "스크린샷과 주석",
    noScreenshots: "대화에 스크린샷을 첨부하거나 미리보기에 주석을 달면 여기에 표시됩니다.",
    select: "{{name}} 포함",
    selected: "포함됨",
    include: "포함",
    notes: "리뷰 노트",
    notesPlaceholder: "리뷰어가 직접 확인하거나 주의해야 할 점은 무엇인가요?",
    export: "리뷰 ZIP 내보내기",
    exporting: "보관소를 준비하는 중…",
    exported: "리뷰 보관소를 준비했습니다.",
    failed: "리뷰 보관소를 준비하지 못했습니다. 스크린샷을 줄여서 다시 시도하세요.",
    share: "앱 공유",
    shareHint: "공유는 기존 앱 접근 및 초대 설정을 그대로 사용합니다.",
    files: "변경된 파일(커밋 안 됨)",
    checks: "미리보기 검사",
    partial: "일부 결과를 사용할 수 없습니다. 그 상태는 보관소에도 표시됩니다.",
    close: "닫기",
  },
  orchestrate: {
    section: {
      project: "프로젝트",
    },
  },
  remoteAgent: {
    runsOnLabel: "Runs on",
    chooseProject: "프로젝트 선택",
    searchProjects: "프로젝트 검색",
    noMatchingProjects: "일치하는 프로젝트가 없습니다.",
    noSharingDetail: "No computer is sharing models with this one yet.",
  },
  common: {
    errors: {
      hostNotConnected: "호스트가 연결되어 있지 않습니다",
    },
  },
  composer: {
    attachments: {
      recentPrompts: "최근 프롬프트",
      addMedia: "사진 또는 동영상 추가",
    },
    clientCommands: {
      orchestration: "이 호스트의 모델과 다른 기기에서 하나의 작업을 실행합니다",
    },
  },
  agentControls: {
    mode: {
      projectGroup: "이 프로젝트에서",
    },
  },
  sessions: {
    contentSearchPartial:
      "{{host}}: Searches saved message snapshots. Some history may be missing.",
    contentSearchUnavailable: "{{host}}: Searches names, titles and branches only.",
    contentSearchLimited: "{{host}}: Message search reached its limit. Try a narrower search.",
  },
  agentList: {
    archiveSheet: {
      title: "에이전트를 보관할까요?",
      message:
        "보관하면 이 에이전트가 중지되고 연결된 모든 기기의 활성 목록에서 제거됩니다. 관리되는 하위 에이전트도 보관될 수 있습니다. 대화는 보관된 채팅에 저장되며 그곳에서 보관을 해제할 수 있습니다.",
      failed: "에이전트를 보관하지 못했습니다. 다시 시도하세요.",
    },
  },
  message: {
    actions: {
      forkInNewChat: "새 채팅으로 분기",
    },
    attachments: {
      openInTab: "탭에서 열기",
      openChatHistory: "채팅 기록 열기",
      chatHistoryTitle: "채팅 기록",
      chatHistorySnapshot:
        "원래 대화를 더 이상 사용할 수 없습니다. 이 메시지와 함께 저장된 사본을 표시합니다.",
      chatHistoryUnavailable: "이 채팅 기록을 더 이상 사용할 수 없습니다.",
    },
    todo: {
      currentTask: "현재 작업: {{task}}",
    },
  },
  importSession: {
    recoveryHint: "보관된 세션을 다시 가져오면 대화를 복원할 수 있습니다.",
  },
  workspace: {
    fileActions: {
      openWithDefault: "기본 앱으로 열기",
    },
    terminal: {
      connected: "연결됨",
      connecting: "연결 중...",
      connectionError: "연결 오류",
    },
    tabs: {
      fallback: {
        preview: "미리보기",
        localApps: "이 컴퓨터의 앱",
      },
      menu: {
        closeFinishedAgents: "완료된 에이전트 보관",
        reattachPanels: "다시 연결",
        moveToNewWindow: "새 창으로 이동",
        muteTab: "탭 음소거",
        unmuteTab: "탭 음소거 해제",
        stopTerminal: "터미널 중지 및 닫기",
      },
      actions: {
        preview: "미리보기",
      },
      explorerSidebar: {
        agents: "에이전트",
        moveLeft: "탐색기를 왼쪽으로 이동",
        moveRight: "탐색기를 오른쪽으로 이동",
        automaticPlacement: "자동 배치 사용",
      },
      toasts: {
        failedToReattach:
          "패널을 다시 연결하지 못했습니다. 원래 창을 열어 둔 상태에서 다시 시도하세요.",
        cannotReattach:
          "저장되지 않은 패널을 저장하고 네이티브 미리 보기를 닫은 후 다시 연결하세요.",
        failedToMove: "탭을 이동하지 못했습니다. 원래 창에 남아 있습니다.",
      },
      confirmations: {
        stopTerminalConfirm: "중지 및 닫기",
        closeFinishedAgentsTitle: "완료된 에이전트를 보관하시겠습니까?",
      },
    },
    header: {
      actions: {
        changes: "변경 사항",
        openInEditor: "편집기에서 열기",
        publishDeploy: "게시 및 배포",
        deploy: "배포",
      },
    },
    git: {
      actions: {
        commit: {
          tooltip: "모든 변경 사항 스테이징",
        },
        archiveWarning: {
          message:
            "이 채팅 전체와 이 워크스페이스의 다른 모든 채팅을 보관합니다. 실행 중인 에이전트와 터미널은 중지됩니다.",
        },
      },
    },
  },
  localApps: {
    title: "이 컴퓨터의 앱",
  },
  newWorkspace: {
    fields: {
      base: "기준",
    },
    errors: {
      requestKeyConflict:
        "이 채팅 요청은 같은 요청 키가 다른 내용에 사용되어 이전 시도와 충돌했습니다. 메시지는 보존되어 있습니다. 새 채팅을 시작하려면 다시 보내세요.",
    },
    emptyWorkspace: "빈 워크스페이스 만들기",
    together: "앱, 대화, 터미널을 함께 열어 둘 수 있습니다.",
    launch: {
      profileLabel: "터미널 프로필",
      defaultShell: "기본 셸",
    },
  },
  desktop: {
    updates: {
      status: {
        downloadingWithPercent: "업데이트 다운로드 중... {{percent}}%",
      },
    },
  },
  agentAutocomplete: {
    failedToLoad: "불러오지 못했습니다",
  },
  modelSelector: {
    keyCount: "키 {{count}}개",
    keyCountPlural: "키 {{count}}개",
    connectionCount: "연결 {{count}}개",
    connectionCountPlural: "연결 {{count}}개",
    searchKeysPlaceholder: "키 검색...",
    noKeysMatch: "검색과 일치하는 키가 없습니다",
    searchConnectionsPlaceholder: "연결 검색...",
    noConnectionsMatch: "검색과 일치하는 연결이 없습니다",
    automaticKeySwitching: "자동 키 전환",
    automaticAccountSwitching: "Automatic account switching",
    automaticAccountSwitchingHint:
      "Use the next signed-in account after a usage limit or sign-in failure",
    automaticConnectionSwitching: "Automatic switching",
    automaticConnectionSwitchingHint:
      "Use the next account or API key after a usage limit or authentication failure",
    automaticConnectionScope: "Sign-in accounts and API keys for this provider",
    automaticAccountScope: "Sign-in accounts for this provider only. API keys are not included.",
    noSharedAccountModels:
      "These accounts have no models in common. Choose an account to use its models.",
    switchingEmptyModels: "Add a connection to choose a model for automatic switching.",
    switchingRemovalHint: "Removing from this list keeps the connection saved.",
    automaticKeySwitchingHint: "속도 제한 또는 키 오류 시 다음 저장된 키 사용",
    automaticKeysShort: "Auto",
    searchSharedModelsPlaceholder: "Search shared models...",
    turnOffAutomaticKeys: "Use {{key}} only",
    sharedModels: "Shared models",
    noSharedModels:
      "These keys have no models in common. Choose a model from an individual key or change your saved keys in Connections.",
    automaticKeyScope: "Saved keys only. Sign-in connections are not included.",
  },
  providerSelection: {
    notCheckedReason: "아직 보고된 모델이 없습니다.",
  },
  pairing: {
    connectionMethods: {
      methodsLabel: "연결 방법",
      intentPrompt: "다른 컴퓨터의 Amble에 연결하여 작업을 이어가세요.",
    },
    scan: {
      notAmbleCode: "이 QR 코드는 Amble 페어링 코드가 아닙니다.",
      invitationFailed:
        "이 초대를 수락할 수 없습니다. 초대가 아직 유효한지 확인한 뒤 다시 시도하세요.",
    },
  },
  rewind: {
    review: "Review changes",
    reviewHint: "See edited files before deciding what to keep",
  },
  linkActions: {
    openInApp: "Amble에서 열기",
    openInDefaultBrowser: "기본 브라우저에서 열기",
    openLink: "링크 열기",
    copyLink: "링크 복사",
  },
  downloads: {
    saveOrShare: "저장 또는 공유",
    readyToShare: "저장하거나 공유할 준비가 되었습니다",
    shareFailed:
      "파일을 공유할 수 없습니다. 다시 시도하거나 파일을 다시 다운로드하세요. (DOWNLOAD_SHARE_FAILED)",
    open: "Open",
    showInFolder: "Show in folder",
    openFailed:
      "The saved file could not be opened. Try again or show it in its folder. (DOWNLOAD_OPEN_FAILED)",
    revealFailed: "The saved file could not be shown. Try again. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Relay downloads are not set up yet",
    relayWarningMessage:
      "Connect directly to this computer, then try Download again. No file was downloaded.",
    directRequired:
      "Connect directly to this computer, then try Download again. Relay downloads are not available yet. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "The computer connection changed. Try Download again. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "This device cannot open the save or share sheet. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    httpFailed:
      "The computer could not send the file (HTTP {{status}}). Try Download again. (FILE_DOWNLOAD_HTTP_FAILED)",
    browserStarted: "Download sent to your browser",
  },
  subagents: {
    parent: {
      parent: "상위",
    },
    pillLabelWorkingOne: "하위 에이전트 1개 실행 중",
    pillLabelCompactRunning: "{{count}}개 실행 중",
    pillLabelCompactDone: "{{count}}개 완료",
    rowStateRunning: "실행 중",
    rowStateNeedsInput: "입력 필요",
    rowStateReadyToReview: "검토 대기",
    rowStateFailed: "실패",
    modelNotReported: "모델이 보고되지 않음",
    modelNotReportedExplanation: "공급자가 이번 턴의 모델을 보고하지 않았습니다.",
    rowModelAccessibility: "모델 {{model}}",
    parentSubagentAction: "상위 하위 에이전트로 돌아가기",
    parentAgentAction: "상위 대화로 돌아가기",
  },
  panels: {
    file: {
      videoLocalOnly: "동영상은 호스트 또는 로컬 연결에서 재생할 수 있습니다.",
      pdf: {
        download: "다운로드",
        options: "옵션",
        continuous: "연속 스크롤",
        single: "한 페이지",
        print: "인쇄",
        preparingPrint: "PDF 인쇄 준비 중…",
        printFailed: "이 PDF를 인쇄할 수 없습니다. 다운로드하여 PDF 앱에서 인쇄하세요.",
        zoom: "배율",
        title: "PDF 뷰어",
        previous: "이전 페이지",
        next: "다음 페이지",
        page: "페이지",
        zoomIn: "확대",
        zoomOut: "축소",
        fit: "너비 맞춤",
        failed: "이 PDF를 표시할 수 없습니다. 다운로드한 후 PDF 앱에서 열어 보세요.",
        password: "PDF 비밀번호",
        unlock: "PDF 열기",
        wrongPassword: "비밀번호가 올바르지 않습니다. 다시 시도하세요.",
        unavailable:
          "이 컴퓨터에서 PDF 내용을 보내지 않았습니다. 파일을 다운로드하거나 해당 컴퓨터의 Amble를 업데이트하세요.",
      },
      videoPlayerLabel: "{{filename}} 동영상 플레이어",
      editor: {
        saved: "저장됨",
        checkFailedTitle: "디스크의 파일을 확인할 수 없습니다.",
        compareVersions: "버전 비교",
        hideComparison: "비교 숨기기",
        versionOriginal: "원본(마지막 로드)",
        versionOnComputer: "이 컴퓨터에서",
        versionYourDraft: "저장하지 않은 초안",
      },
    },
  },
  toolCallDetails: {
    subAgentActivity: "서브에이전트 활동",
  },
  settings: {
    voice: {
      permissionRequired: "Voice settings need computer management access on this computer.",
      loadError: "Couldn't load voice settings",
      modeSection: "Voice mode",
      dictationSection: "Dictation",
      thisDeviceSection: "This device",
      computerSection: "Computer: {{computerName}}",
      computerSectionNone: "Computer",
      needsUpdate: "This computer needs an update",
      ownerRequired: "Voice settings require Full Access on this computer.",
      offlineLastKnown:
        "Computer offline. Showing last-known voice settings; reconnect to change them.",
      audioSection: "Audio",
      audioReady: "Audio output is available on this device.",
      audioUnavailable: "Audio output is not available in this window.",
      dictationRow: "Dictation",
      dictationRowHint: "Dictate into the composer with the microphone button.",
      modeLabel: "Voice mode",
      modeHint: "Talk to an idle agent from the composer.",
      active: "In use",
      available: "Available",
      unavailable: "Unavailable",
      deviceNote:
        "Microphone access is requested by your system the first time you start dictation or Voice mode. Nothing is enabled automatically.",
      testAudio: "Test audio",
      testAudioHint: "Play a short tone through this device's speakers.",
    },
    groups: {
      thisDevice: "이 기기",
      computer: "컴퓨터",
      interface: "인터페이스",
      behavior: "동작",
      notifications: "알림",
      access: "접근",
      extensions: "확장",
      support: "지원",
    },
    sections: {
      layout: "레이아웃",
      validate: "검증",
      voice: "Voice",
    },
    hostSections: {
      remoteDesktop: "Remote Desktop",
      pairDevice: "페어링된 기기",
    },
    containers: {
      subtitle: "이 컴퓨터에서 실행 중인 서비스를 확인하고 임시 환경을 만들 수 있습니다.",
      scope: "{{name}} — 변경 사항은 이 컴퓨터에 적용됩니다",
      runtime: {
        unavailableHint: "이 컴퓨터에 Docker 또는 Podman을 설치하세요.",
      },
    },
    plugins: {
      sourceHint: "설치할 소스를 입력하세요.",
    },
    general: {
      defaultSend: {
        nativeHint:
          "에이전트가 작업 중일 때 보내기 버튼의 동작을 선택합니다. 제출하려면 보내기를 탭하세요.",
      },
      serviceUrls: {
        label: "링크 열기",
        description: "실행 중인 스크립트의 URL과 Amble 브라우저 탭에서 새 창을 여는 링크를 열 위치",
      },
      terminalScrollback: {
        error: "줄 수를 {{min}}~{{max}} 사이의 정수로 입력하세요.",
      },
      chatDisplay: {
        accessibilityLabel: "채팅 표시: {{value}}",
      },
    },
    about: {
      updates: {
        automaticDownload: "업데이트 자동 다운로드",
        automaticDownloadDescription:
          "업데이트를 백그라운드에서 다운로드하고 Amble를 다시 시작할 때 적용합니다",
      },
    },
    appearance: {
      sidebar: {
        description:
          "이 기기의 사이드바를 설정합니다. 스위치로 탐색 항목을 표시하거나 숨기고 화살표로 순서를 바꿀 수 있습니다.",
      },
      fonts: {
        searchPlaceholder: "글꼴 검색",
        useCustomFont: "사용",
        searchSizePlaceholder: "크기 검색",
      },
      layout: {
        contentWidthError: "너비를 {{min}}~{{max}} 픽셀의 숫자로 입력하세요.",
      },
    },
    integrations: {
      talkToAmble: "Amble와 대화",
      connectedServices: "연결된 서비스",
      workInProgress: "개발 중",
      connection: {
        saved: "Credential saved",
        connected: "연결됨",
        notConnected: "연결되지 않음",
        connect: "연결",
        replace: "토큰 교체",
        disconnect: "연결 해제",
        removeFailed: "연결을 해제하지 못했습니다.",
      },
    },
    host: {
      connections: {
        actions: "{{name}} 작업",
      },
      cliAgents: {
        configuredUnverified: "설정된 프로필 · 설치 확인 안 됨 · 연결 날짜 없음",
        startTerminal: "프로젝트 CLI 시작",
        untitled: "제목 없는 세션",
        lastActivity: "마지막 활동: {{time}}",
        projectUnavailable: "프로젝트를 사용할 수 없음",
        workspaceUnavailable: "작업 공간을 사용할 수 없음",
      },
      skills: {
        updateFallback: "번들된 스킬을 내 컴퓨터에 동기화합니다.",
        actions: {
          install: "설치",
          installing: "설치 중...",
          installed: "설치됨",
        },
      },
      modelOrchestration: {
        sectionTitle: "Model orchestration",
        description: "Pick which model orchestrates and which models act as sub-agents",
        loading: "Loading orchestration settings...",
        enableTitle: "Enable orchestration",
        enableHint: "The orchestrator delegates work to the selected sub-agent models",
        autoSelectModelsTitle: "작업별로 모델 선택",
        autoSelectModelsHint: "추가 계획 때문에 오케스트레이터 사용량이 조금 늘 수 있습니다.",
        orchestratorTitle: "Orchestrator model",
        orchestratorHint: "The model that plans and delegates to sub-agents",
        subAgentsTitle: "Sub-agent models",
        subAgentsHint: "Models the orchestrator can delegate to",
        noProviders: "Connect a provider to choose models",
        modelUnavailable: "{{model}} is not in the provider catalog",
        clear: "Clear",
        clearOrchestrator: "Clear orchestrator model",
        removeSubAgent: "Remove sub-agent {{model}}",
        crossHost: {
          sectionHint: "연결된 다른 컴퓨터의 에이전트에 작업을 위임합니다",
        },
        crossHostTask: {
          taskLabel: "작업",
          taskPlaceholder: "각 기기가 수행할 작업을 설명하세요",
          workspaceLabel: "워크스페이스",
          chooseWorkspace: "워크스페이스 선택",
          noWorkspace: "이 기기에서 워크스페이스를 찾을 수 없습니다",
          noTargets: "작업을 실행하려면 위에서 연결된 기기를 선택하세요",
          taskRequired: "컴퓨터가 수행할 작업을 설명하세요",
          targetsUnavailable: "활성화한 모든 컴퓨터를 연결하거나 승인하세요",
          startOnComputers_one: "컴퓨터 1대에서 시작",
          startOnComputers_other: "컴퓨터 {{count}}대에서 시작",
          dispatched: "에이전트 시작됨",
          coordinatorGroupTitle: "조정자",
          computersGroupTitle: "작업을 수행하는 컴퓨터",
          computersGroupHint:
            "활성화한 각 컴퓨터는 자신의 모델과 작업 공간에서 담당 작업을 실행합니다",
          planningTitle: "오케스트레이터로 작업 분할",
          planningHint:
            "오케스트레이터 모델이 각 기기의 작업을 결정합니다(모델 호출이 한 번 추가됩니다)",
          splitOrchestrate: "조정자가 계획",
          splitBroadcast: "모든 컴퓨터에서 같은 작업",
          broadcastHint: "아래의 모든 컴퓨터에 같은 작업이 전달됩니다",
          planningUnavailable:
            "자동으로 작업을 분할하려면 오케스트레이션을 활성화하고 오케스트레이터 모델을 선택하세요",
          planningWorkspace: "{{host}}의 오케스트레이터 워크스페이스",
          planning: "계획 중...",
          plan: "계획",
          runPlan: "계획 실행",
          retryFailed: "완료하지 못한 하위 에이전트 다시 시도",
          runComplete: "실행 완료",
          runCompleteHint: "다시 보내려면 다른 실행을 시작하세요",
          newRun: "다른 실행 시작",
          clearPlan: "계획 지우기",
          orchestratorUnavailable: "오케스트레이터 호스트가 연결되어 있지 않습니다",
          orchestratorWorkspaceRequired: "오케스트레이터 워크스페이스를 선택하세요",
          planInvalid: "오케스트레이터의 계획을 사용할 수 없습니다",
          planUnavailable: "계획 실패: {{message}}",
          orchestratorHostLabel: "오케스트레이터 기기",
          orchestratorHostHint: "어느 연결된 기기가 작업을 계획할지 선택합니다",
          mainModelLabel: "조정자 모델",
          chooseMainModel: "이 컴퓨터의 모델을 선택하세요",
          mainModelUnavailable: "선택한 컴퓨터에서 이 모델을 사용할 수 없습니다",
          workerCount_one: "컴퓨터 {{computers}}대의 보조 에이전트 {{count}}개 · 한도 {{limit}}",
          workerCount_other: "컴퓨터 {{computers}}대의 보조 에이전트 {{count}}개 · 한도 {{limit}}",
          saveToSettings: "설정에 저장",
          workerDropped: "작업자를 시작하지 못했습니다. 다른 기기는 계속 실행됩니다.",
        },
      },
      remoteDesktop: {
        apps: {
          unavailableProject: "Unavailable project ({{id}})",
        },
      },
    },
    project: {
      scripts: {
        nameDuplicate: "이 이름의 스크립트가 이미 있습니다.",
      },
    },
  },
};

export const ptBRRestored = {
  uiRecovery: {
    openProjects: "Abrir Projetos",
    workspaceMissing:
      "Este espaço de trabalho não está mais na lista. Ele pode ter sido arquivado, removido ou não carregado.",
    noMatchingAddons: "Nenhum complemento corresponde a estes filtros.",
    interfaceSavesImmediately: "A interface escolhida é salva imediatamente neste dispositivo.",
    saveAndContinue: "Salvar e continuar",
    accessSaveHint:
      "Salvar e continuar aplica as alterações ao nome e às permissões deste computador.",
    overwriteTitle: "Sobrescrever a versão neste computador?",
    overwriteMessage: "A versão neste computador será substituída pelo seu rascunho não salvo.",
    addFolderTitle: "Adicionar projeto",
    addFolderMessage: "Adicionar esta pasta a Projetos? {{path}}",
  },
  idleChatUnload: {
    action: "Descarregar da memória",
  },
  bots: {
    newBot: "Novo bot",
    deleteBot: "Excluir bot",
    hostBrowserUnavailable:
      "Não foi possível iniciar o navegador neste computador. Tente novamente ou verifique se o computador está ligado e com o navegador instalado.",
    hostBrowserAllow: "Permitir automação do navegador deste computador",
    hostBrowserHint:
      "Este especialista usa o navegador do próprio computador. Permitir abre uma aba lá.",
  },
  "Give this bot a task": "Dê uma tarefa a este bot",
  "Choose an outcome and when to check in.": "Escolha um objetivo e quando verificar.",
  "Refreshing tasks…": "Atualizando tarefas…",
  "{{count}} more tasks": "Mais {{count}} tarefas",
  "Active tasks": "Tarefas ativas",
  Scheduled: "Agendadas",
  "Task options": "Opções de tarefas",
  "Task actions: {{name}}": "Ações da tarefa: {{name}}",
  "Task details": "Detalhes da tarefa",
  "Hide task details": "Ocultar detalhes da tarefa",
  "Bot actions: {{name}}": "Ações do bot: {{name}}",
  "Hide task form": "Ocultar formulário",
  compareImplementations: {
    title: "Compare implementations",
    experimental: "Experimental",
    hint: "Try the same task with two agents in separate worktrees. Saved comparisons stay available when turned off.",
    startEntry: "Try two ways",
    savedEntry: "Saved comparisons",
    back: "Back to workspace",
    readOnly:
      "This experiment is off. Saved comparisons are read-only; the runs remain in their workspaces.",
    unavailable: "To use comparisons, open a project on a connected computer you own.",
    loading: "Loading saved comparisons…",
    task: "Task",
    taskPlaceholder: "Describe the task both agents should try",
    profile: "Approach {{side}} profile",
    profilePlaceholder: "Choose an agent profile",
    noProfiles: "Configure an agent profile in Settings > AI & agents > Agent software.",
    cost: "Two runs use roughly twice the provider usage. Each runs in its own worktree.",
    cleanBase:
      "Start from a clean branch with committed changes. Uncommitted files are not copied.",
    start: "Start two runs",
    refresh: "Refresh runs",
    empty: "No saved comparisons for this workspace.",
    approach: "Approach {{side}}",
    base: "Base {{head}} · target {{branch}}",
    openRun: "Open run",
    changes: "Changes",
    stop: "Stop this run",
    use: "Use this one",
    useTitle: "Integrate approach {{side}}?",
    useMessage:
      "Merge this approach's committed changes into {{branch}}. Both runs must be stopped and both checkouts clean. The other worktree is kept.",
    cancel: "Cancel",
    archive: "Archive other run",
    archiveTitle: "Archive the other run?",
    archiveMessage:
      "Archive its agent and workspace. Amble may remove this managed worktree. Uncommitted changes require recovery in the workspace first.",
    recovery:
      "Open the runs to check unknown outcomes or resolve Git conflicts. No action is retried automatically.",
    refreshFirst:
      "Stop both runs, review Changes and test results, then Refresh runs before choosing.",
    historicalTests: "Tests: {{status}} · recorded {{time}} · current content not verified",
    noTests: "Tests: unavailable. Run Tests in this run's workspace.",
    needsInput: "Needs your input",
    testStatuses: {
      running: "running",
      passed: "passed",
      failed: "failed",
      cancelled: "cancelled",
      unknown: "unknown",
    },
    diffLoading: "Loading changes…",
    diffUnavailable:
      "Changes are unavailable. Open this run's Changes view to check access and limits.",
    diffEmpty: "No changes reported against the captured base.",
    operationError:
      "Comparison action could not finish ({{code}}). Check this computer and both workspaces before continuing.",
    phases: {
      preparing: "Preparing worktrees",
      running: "Runs started",
      review: "Ready to compare",
      integrating: "Integration outcome pending",
      integrated: "Selected approach integrated",
      unknown: "Outcome unknown",
    },
    statuses: {
      pending: "Allocation pending",
      prepared: "Worktree ready",
      starting: "Starting",
      initializing: "Initializing",
      running: "Working",
      idle: "Stopped",
      error: "Run error",
      closed: "Closed",
      unknown: "Unknown",
      archived: "Archived",
    },
  },
  verificationRuns: {
    refresh: "Refresh history",
    linkConversation: "Link current conversation",
    offline: "Connect to this computer to review saved test runs.",
    denied: "Access to saved runs is no longer available for this workspace.",
    artifactCaptured: "Captured {{time}}",
    referenceSaved: "Referenced {{time}}",
    title: "Saved test runs",
    localOnly: "Saved on this device. Outcomes are historical; current content is not verified.",
    empty: "No saved test runs for this workspace.",
    checking: "Checking access?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Saved runs cannot be accessed with this connection.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? History could not be saved. The receipt is retained for retry.",
    latest: "Latest run",
    select: "Review this run",
    selected: "Selected for review",
    forget: "Forget",
    forgetTitle: "Forget this saved run?",
    forgetMessage: "Removes this device's saved metadata. Tests, conversations and files are kept.",
    cancel: "Cancel",
    openConversation: "Open conversation",
    openArtifact: "Preview saved artifact",
    refsUnavailable: "Saved references are unavailable or no longer authorized.",
    link: "Link selected screenshots",
    linked: "Selected saved references linked.",
    missing: "Unsent or missing screenshots cannot be saved as history references.",
    pending: "Result not reported",
    captured: "Saved {{time}}",
    finished: "Finished {{time}}",
    started: "Started {{time}}",
  },
  artifactsLibrary: {
    published: "Publicados",
    moreAvailable: "Busque mais para continuar nas conversas salvas.",
    timeFrame: "Período",
    timeFrames: {
      last30: "Últimos 30 dias",
      last60: "Últimos 60 dias",
      last90: "Últimos 90 dias",
      all: "Todo o período",
    },
    emptyTimeFrame: "Nenhum artefato neste período",
    filters: "Filtros e ordem",
    title: "Artefatos",
    thumbnailLoading: "Carregando miniatura...",
    thumbnailUnavailable: "Miniatura indisponível",
    search: "Buscar por nome, projeto, espaço de trabalho ou caminho do arquivo",
    searchMore: "Buscar mais",
    clearSearch: "Limpar a busca de artefatos",
    clearFilters: "Limpar os filtros",
    computer: "Computador",
    project: "Projeto",
    workspace: "Espaço de trabalho",
    type: "Tipo",
    sort: "Ordem",
    allComputers: "Todos os computadores",
    allProjects: "Todos os projetos",
    allWorkspaces: "Todos os espaços de trabalho",
    allTypes: "Todos os tipos",
    all: "Todos os artefatos",
    favorites: "Favoritos",
    favorite: "Adicionar {{name}} aos favoritos",
    unfavorite: "Remover {{name}} dos favoritos",
    preview: "Prévia de {{name}}",
    conversation: "Abrir a conversa de {{name}}",
    refresh: "Atualizar",
    retry: "Tentar de novo",
    opening: "Abrindo o artefato…",
    unavailable:
      "Este artefato está indisponível. Verifique a conexão do computador e o acesso ao projeto e tente de novo. [ARTIFACT_UNAVAILABLE]",
    empty: "Ainda não há artefatos nas conversas salvas",
    noMatches: "Nenhum artefato corresponde a estes filtros",
    loading: "Analisando as conversas salvas…",
    incomplete:
      "Não foi possível pesquisar alguns computadores. Reconecte e atualize para tentar de novo.",
    connect: "Conecte um computador em Projetos para navegar nos artefatos dele",
    openLibrary: "Abrir Projetos",
    results_one: "{{count}} artefato · as datas mostram a referência salva mais recente",
    results_other: "{{count}} artefatos · as datas mostram a referência salva mais recente",
    resultsSoFar_one: "{{count}} artefato até agora · a busca está incompleta",
    resultsSoFar_other: "{{count}} artefatos até agora · a busca está incompleta",
    sortOrder: {
      latest: "Mais recentes primeiro",
      oldest: "Mais antigos primeiro",
      name: "Nome A–Z",
    },
    archive: "Arquivar",
    archived: "Arquivado",
    restore: "Restaurar",
    delete: "Excluir",
    cancel: "Cancelar",
    deleteConfirm: "Excluir este artefato e todas as versões? Isso não pode ser desfeito.",
    kind: {
      generated: "Criado pelo agente",
      working: "Arquivos de trabalho",
      screenshot: "Capturas de tela",
      recording: "Gravações",
      file: "Arquivos compartilhados",
    },
    subtitle: "Arquivos de conversas salvas e itens publicados por agentes",
    previewPublished: "Visualizar o item publicado {{name}}",
    publishedAll: "Tudo o que foi publicado",
    publishedType: "Publicado: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "Imagem",
      diagram: "Diagrama",
    },
    showArchived: "Mostrar publicados arquivados",
    publishedLoadFailed: "Não foi possível carregar os itens publicados em {{computer}}.",
    publishedRetry: "Tentar novamente os itens publicados em {{computer}}",
    publishedUnlinked:
      "Itens publicados ocultos: {{count}}. Itens publicados não são vinculados a um projeto ou espaço de trabalho.",
    publishedOutsideTimeFrame:
      "Itens publicados anteriores a este período: {{count}}. Escolha Todo o período para vê-los.",
    publishedOpenFailed: "Não foi possível abrir este item publicado.",
    pageReload: "Recarregar",
    pageReadOnly: "Somente leitura",
    publishedNoReply: "O computador não respondeu. Verifique este item antes de tentar novamente.",
    comment: "Comentar",
    commentHint: "O que deve mudar?",
    commentSendTo: "Enviar para {{name}}",
    commentSent: "Enviado para {{name}}",
    commentFailed: "Não enviado: {{reason}}",
    commentNoBot: "Nenhum Bot aqui tem um chat ainda.",
  },
  spreadsheet: {
    editable: "Editável",
    unsaved: "Alterações não salvas",
    saveChanges: "Salvar alterações",
    cellValue: "Valor ou fórmula da célula {{address}}",
    conflict: "O arquivo mudou no computador. Recarregue antes de salvar.",
    editFailed:
      "Não foi possível salvar. Células protegidas, mescladas ou com fórmulas matriciais ou compartilhadas podem exigir Excel. Suas alterações foram mantidas.",
    editNote:
      "Edite valores ou fórmulas. O Excel recalcula ao abrir. Use um apóstrofo no início para manter como texto.",
    viewOnly: "Somente leitura",
    zoom: "Zoom",
    download: "Baixar",
    downloadFile: "Baixar {{filename}}",
    saveFailed:
      "Não foi possível salvar a planilha. Tente baixar novamente. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "A janela para salvar ou compartilhar foi aberta.",
    open: "Abrir planilha",
    readOnly: "Somente leitura · As fórmulas mostram resultados salvos",
    rows: "Linhas {{start}}–{{end}} de {{count}}",
    previous: "Linhas anteriores",
    next: "Próximas linhas",
    limited:
      "Prévia limitada às primeiras 10.000 linhas e 200 colunas. Abra em um aplicativo de planilhas para ver o restante.",
    selectCell: "Selecione uma célula para ler o valor completo e a fórmula.",
    empty: "Esta planilha está vazia.",
    failed:
      "Não foi possível ler a planilha. Ela pode estar danificada ou protegida por senha. Abra em um aplicativo de planilhas.",
    tooLarge:
      "Esta planilha excede o limite da prévia. Escolha um arquivo menor que 8 MB ou abra em um aplicativo de planilhas.",
    unavailable: "O computador não retornou os dados. Tente Baixar no menu Arquivos.",
    unsupported: "Escolha um arquivo Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), CSV ou TSV.",
  },
  reviewPacket: {
    reviewResult: "Revisar resultado",
    changes: "Alterações",
    checksUnavailable: "Não foi possível capturar as verificações da prévia.",
    filesUnavailable: "Não foi possível capturar os arquivos alterados.",
    omittedChecks: "{{count}} verificações omitidas por causa do limite do pacote.",
    omittedFiles: "{{count}} arquivos omitidos por causa do limite do pacote.",
    imageLimit: "Escolha até 8 capturas de tela PNG ou JPEG (8 MB cada, 24 MB no total).",
    listLimit: "Exibindo até 40 capturas de tela desta conversa e das anotações da prévia.",
    imageName: "{{name}} ({{number}})",
    viewImage: "Ver {{name}}",
    previewUnavailable:
      "A prévia da captura de tela está indisponível. Escolha uma captura PNG ou JPEG recente.",
    title: "Preparar uma revisão",
    scope: "{{project}} em {{computer}}",
    explanation:
      "Capture as verificações da prévia e os resumos dos arquivos alterados e escolha capturas de tela para um arquivo de revisão.",
    prepare: "Capturar os resultados atuais",
    captureHint:
      "Reúne resumos de arquivos alterados, verificações HTTP da prévia e observações disponíveis do console para revisão ou exportação. Execute os testes do projeto separadamente.",
    refresh: "Capturar de novo",
    checking: "Capturando resultados…",
    checkLimit:
      "As verificações da prévia conferem respostas HTTP. Os testes do projeto e os erros do navegador não são verificados.",
    noChecks: "Nenhuma verificação de prévia registrada foi retornada.",
    noFiles: "Nenhum arquivo alterado foi retornado.",
    unavailable: "Conecte este espaço de trabalho para capturar os resultados da revisão.",
    captured: "Capturado às {{time}}",
    screenshots: "Capturas de tela e anotações",
    noScreenshots:
      "Anexe uma captura de tela a uma conversa ou anote a prévia para deixá-la disponível aqui.",
    select: "Incluir {{name}}",
    selected: "Incluída",
    include: "Incluir",
    notes: "Notas de revisão",
    notesPlaceholder: "O que quem revisa deve testar ou observar?",
    export: "Exportar o ZIP de revisão",
    exporting: "Preparando o arquivo…",
    exported: "Arquivo de revisão preparado.",
    failed:
      "Não foi possível preparar o arquivo de revisão. Tente de novo com menos capturas de tela.",
    share: "Compartilhar o app",
    shareHint: "O compartilhamento usa os controles existentes de acesso a apps e de convite.",
    files: "Arquivos alterados (sem commit)",
    checks: "Verificações da prévia",
    partial: "Alguns resultados estão indisponíveis. O status deles continuará visível no arquivo.",
    close: "Fechar",
  },
  orchestrate: {
    section: {
      project: "Projeto",
    },
  },
  remoteAgent: {
    runsOnLabel: "Runs on",
    chooseProject: "Escolher um projeto",
    searchProjects: "Buscar projetos",
    noMatchingProjects: "Nenhum projeto correspondente.",
    noSharingDetail: "No computer is sharing models with this one yet.",
  },
  common: {
    errors: {
      hostNotConnected: "O host não está conectado",
    },
  },
  composer: {
    attachments: {
      recentPrompts: "Prompts recentes",
      addMedia: "Adicionar fotos ou vídeos",
    },
    clientCommands: {
      orchestration: "Execute uma tarefa nos modelos deste host e nos seus outros dispositivos",
    },
  },
  agentControls: {
    mode: {
      projectGroup: "Deste projeto",
    },
  },
  sessions: {
    contentSearchPartial:
      "{{host}}: Searches saved message snapshots. Some history may be missing.",
    contentSearchUnavailable: "{{host}}: Searches names, titles and branches only.",
    contentSearchLimited: "{{host}}: Message search reached its limit. Try a narrower search.",
  },
  agentList: {
    archiveSheet: {
      title: "Arquivar agente?",
      message:
        "Arquivar interrompe este agente e o remove das listas ativas em todos os dispositivos conectados. Os subagentes gerenciados também podem ser arquivados. A conversa permanece salva em Conversas arquivadas, onde você pode desarquivá-la.",
      failed: "Não foi possível arquivar o agente. Tente novamente.",
    },
  },
  message: {
    actions: {
      forkInNewChat: "Bifurcar em um novo chat",
    },
    attachments: {
      openInTab: "Abrir em uma aba",
      openChatHistory: "Abrir histórico do chat",
      chatHistoryTitle: "Histórico do chat",
      chatHistorySnapshot:
        "A conversa original não está mais disponível. Mostrando a cópia salva com esta mensagem.",
      chatHistoryUnavailable: "Este histórico do chat não está mais disponível.",
    },
    todo: {
      currentTask: "Tarefa atual: {{task}}",
    },
  },
  importSession: {
    recoveryHint: "Importe novamente uma sessão arquivada para restaurar sua conversa.",
  },
  workspace: {
    fileActions: {
      openWithDefault: "Abrir com o aplicativo padrão",
    },
    terminal: {
      connected: "Conectado",
      connecting: "Conectando...",
      connectionError: "Erro de conexão",
    },
    tabs: {
      fallback: {
        preview: "Prévia",
        localApps: "Apps neste computador",
      },
      menu: {
        closeFinishedAgents: "Arquivar agentes concluídos",
        reattachPanels: "Reanexar",
        moveToNewWindow: "Mover para nova janela",
        muteTab: "Silenciar aba",
        unmuteTab: "Ativar som da aba",
        stopTerminal: "Parar e fechar terminal",
      },
      actions: {
        preview: "Prévia",
      },
      explorerSidebar: {
        agents: "Agentes",
        moveLeft: "Mover o explorador para a esquerda",
        moveRight: "Mover o explorador para a direita",
        automaticPlacement: "Usar posicionamento automático",
      },
      toasts: {
        failedToReattach:
          "Não foi possível reanexar os painéis. Mantenha a janela original aberta e tente novamente.",
        cannotReattach: "Salve os painéis não salvos e feche as prévias nativas antes de reanexar.",
        failedToMove: "Não foi possível mover a aba. Ela permanece na janela original.",
      },
      confirmations: {
        stopTerminalConfirm: "Parar e fechar",
        closeFinishedAgentsTitle: "Arquivar agentes concluídos?",
      },
    },
    header: {
      actions: {
        changes: "Alterações",
        openInEditor: "Abrir no editor",
        publishDeploy: "Publicar e implantar",
        deploy: "Implantar",
      },
    },
    git: {
      actions: {
        commit: {
          tooltip: "Prepara todas as alterações",
        },
        archiveWarning: {
          message:
            "Isso arquiva toda a conversa e todas as outras conversas deste workspace. Os agentes e terminais em execução serão interrompidos.",
        },
      },
    },
  },
  localApps: {
    title: "Apps neste computador",
  },
  newWorkspace: {
    fields: {
      base: "Base",
    },
    errors: {
      requestKeyConflict:
        "Esta solicitação de chat entrou em conflito com uma tentativa anterior porque a chave já foi usada com outro conteúdo. Sua mensagem está segura; envie-a novamente para iniciar um novo chat.",
    },
    emptyWorkspace: "Criar um workspace vazio",
    together: "Seu app, suas conversas e seus terminais podem ficar abertos juntos.",
    launch: {
      profileLabel: "Perfil de terminal",
      defaultShell: "Shell padrão",
    },
  },
  desktop: {
    updates: {
      status: {
        downloadingWithPercent: "Baixando atualização... {{percent}}%",
      },
    },
  },
  agentAutocomplete: {
    failedToLoad: "Falha ao carregar",
  },
  modelSelector: {
    keyCount: "{{count}} chave",
    keyCountPlural: "{{count}} chaves",
    connectionCount: "{{count}} conexão",
    connectionCountPlural: "{{count}} conexões",
    searchKeysPlaceholder: "Buscar chaves...",
    noKeysMatch: "Nenhuma chave corresponde à busca",
    searchConnectionsPlaceholder: "Buscar conexões...",
    noConnectionsMatch: "Nenhuma conexão corresponde à busca",
    automaticKeySwitching: "Troca automática de chave",
    automaticAccountSwitching: "Automatic account switching",
    automaticAccountSwitchingHint:
      "Use the next signed-in account after a usage limit or sign-in failure",
    automaticConnectionSwitching: "Automatic switching",
    automaticConnectionSwitchingHint:
      "Use the next account or API key after a usage limit or authentication failure",
    automaticConnectionScope: "Sign-in accounts and API keys for this provider",
    automaticAccountScope: "Sign-in accounts for this provider only. API keys are not included.",
    noSharedAccountModels:
      "These accounts have no models in common. Choose an account to use its models.",
    switchingEmptyModels: "Add a connection to choose a model for automatic switching.",
    switchingRemovalHint: "Removing from this list keeps the connection saved.",
    automaticKeySwitchingHint: "Usar a próxima chave salva após limite de taxa ou falha da chave",
    automaticKeysShort: "Auto",
    searchSharedModelsPlaceholder: "Search shared models...",
    turnOffAutomaticKeys: "Use {{key}} only",
    sharedModels: "Shared models",
    noSharedModels:
      "These keys have no models in common. Choose a model from an individual key or change your saved keys in Connections.",
    automaticKeyScope: "Saved keys only. Sign-in connections are not included.",
  },
  providerSelection: {
    notCheckedReason: "Nenhum modelo foi informado ainda.",
  },
  pairing: {
    connectionMethods: {
      methodsLabel: "Métodos de conexão",
      intentPrompt: "Continue seu trabalho conectando-se ao Amble em outro computador.",
    },
    scan: {
      notAmbleCode: "Esse QR code não é um código de pareamento do Amble.",
      invitationFailed:
        "Não foi possível aceitar esse convite. Verifique se ele ainda é válido e tente novamente.",
    },
  },
  rewind: {
    review: "Review changes",
    reviewHint: "See edited files before deciding what to keep",
  },
  linkActions: {
    openInApp: "Abrir no Amble",
    openInDefaultBrowser: "Abrir no navegador padrão",
    openLink: "Abrir link",
    copyLink: "Copiar link",
  },
  downloads: {
    saveOrShare: "Salvar ou compartilhar",
    readyToShare: "Pronto para salvar ou compartilhar",
    shareFailed:
      "Não foi possível compartilhar o arquivo. Tente novamente ou baixe-o de novo. (DOWNLOAD_SHARE_FAILED)",
    open: "Open",
    showInFolder: "Show in folder",
    openFailed:
      "The saved file could not be opened. Try again or show it in its folder. (DOWNLOAD_OPEN_FAILED)",
    revealFailed: "The saved file could not be shown. Try again. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Relay downloads are not set up yet",
    relayWarningMessage:
      "Connect directly to this computer, then try Download again. No file was downloaded.",
    directRequired:
      "Connect directly to this computer, then try Download again. Relay downloads are not available yet. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "The computer connection changed. Try Download again. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "This device cannot open the save or share sheet. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    httpFailed:
      "The computer could not send the file (HTTP {{status}}). Try Download again. (FILE_DOWNLOAD_HTTP_FAILED)",
    browserStarted: "Download sent to your browser",
  },
  subagents: {
    parent: {
      parent: "Pai",
    },
    pillLabelWorkingOne: "1 subagente em execução",
    pillLabelCompactRunning: "{{count}} em curso",
    pillLabelCompactDone: "{{count}} prontos",
    rowStateRunning: "em execução",
    rowStateNeedsInput: "precisa de resposta",
    rowStateReadyToReview: "para revisar",
    rowStateFailed: "com falha",
    modelNotReported: "Modelo não informado",
    modelNotReportedExplanation: "O provedor não informou o modelo desta rodada.",
    rowModelAccessibility: "modelo {{model}}",
    parentSubagentAction: "Voltar ao subagente principal",
    parentAgentAction: "Voltar à conversa principal",
  },
  panels: {
    file: {
      videoLocalOnly: "A reprodução de vídeo está disponível no host ou por uma conexão local.",
      pdf: {
        download: "Baixar",
        options: "Opções",
        continuous: "Rolagem contínua",
        single: "Página única",
        print: "Imprimir",
        preparingPrint: "Preparando o PDF para impressão…",
        printFailed:
          "Não foi possível imprimir este PDF. Baixe-o e imprima em um aplicativo de PDF.",
        zoom: "Zoom",
        title: "Leitor de PDF",
        previous: "Página anterior",
        next: "Próxima página",
        page: "Página",
        zoomIn: "Ampliar",
        zoomOut: "Reduzir",
        fit: "Ajustar largura",
        failed: "Não foi possível exibir este PDF. Baixe-o e abra-o em um aplicativo de PDF.",
        password: "Senha do PDF",
        unlock: "Abrir PDF",
        wrongPassword: "Senha incorreta. Tente novamente.",
        unavailable:
          "Este computador não enviou o conteúdo do PDF. Baixe o arquivo ou atualize o Amble nesse computador.",
      },
      videoPlayerLabel: "Player de vídeo para {{filename}}",
      editor: {
        saved: "Salvo",
        checkFailedTitle: "Não foi possível verificar o arquivo no disco",
        compareVersions: "Comparar versões",
        hideComparison: "Ocultar comparação",
        versionOriginal: "Original (último carregamento)",
        versionOnComputer: "Neste computador",
        versionYourDraft: "Seu rascunho não salvo",
      },
    },
  },
  toolCallDetails: {
    subAgentActivity: "Atividade do subagente",
  },
  settings: {
    voice: {
      permissionRequired: "Voice settings need computer management access on this computer.",
      loadError: "Couldn't load voice settings",
      modeSection: "Voice mode",
      dictationSection: "Dictation",
      thisDeviceSection: "This device",
      computerSection: "Computer: {{computerName}}",
      computerSectionNone: "Computer",
      needsUpdate: "This computer needs an update",
      ownerRequired: "Voice settings require Full Access on this computer.",
      offlineLastKnown:
        "Computer offline. Showing last-known voice settings; reconnect to change them.",
      audioSection: "Audio",
      audioReady: "Audio output is available on this device.",
      audioUnavailable: "Audio output is not available in this window.",
      dictationRow: "Dictation",
      dictationRowHint: "Dictate into the composer with the microphone button.",
      modeLabel: "Voice mode",
      modeHint: "Talk to an idle agent from the composer.",
      active: "In use",
      available: "Available",
      unavailable: "Unavailable",
      deviceNote:
        "Microphone access is requested by your system the first time you start dictation or Voice mode. Nothing is enabled automatically.",
      testAudio: "Test audio",
      testAudioHint: "Play a short tone through this device's speakers.",
    },
    groups: {
      thisDevice: "Este dispositivo",
      computer: "Computadores",
      interface: "Interface",
      behavior: "Comportamento",
      notifications: "Notificações",
      access: "Acesso",
      extensions: "Extensões",
      support: "Suporte",
    },
    sections: {
      layout: "Layout",
      validate: "Validar",
      voice: "Voice",
    },
    hostSections: {
      remoteDesktop: "Remote Desktop",
      pairDevice: "Dispositivos emparelhados",
    },
    containers: {
      subtitle: "Inspecione serviços em execução e crie ambientes temporários neste computador.",
      scope: "{{name}}: as alterações se aplicam a este computador",
      runtime: {
        unavailableHint: "Instale o Docker ou o Podman neste computador.",
      },
    },
    plugins: {
      sourceHint: "Insira uma origem para instalar.",
    },
    general: {
      defaultSend: {
        nativeHint:
          "Escolha o que Enviar faz enquanto o agente trabalha. Toque em Enviar para enviar.",
      },
      serviceUrls: {
        label: "Abertura de links",
        description:
          "Onde abrir URLs de scripts em execução e links que abrem uma nova janela em uma aba do navegador do Amble",
      },
      terminalScrollback: {
        error: "Insira um número inteiro de linhas de {{min}} a {{max}}.",
      },
      chatDisplay: {
        accessibilityLabel: "Exibição do chat: {{value}}",
      },
    },
    about: {
      updates: {
        automaticDownload: "Baixar atualizações automaticamente",
        automaticDownloadDescription:
          "Baixa atualizações em segundo plano e aplica ao reiniciar o Amble",
      },
    },
    appearance: {
      sidebar: {
        description:
          "Personalize a barra lateral neste dispositivo. Use os interruptores para mostrar ou ocultar itens de navegação e as setas para mudar a ordem.",
      },
      fonts: {
        searchPlaceholder: "Pesquisar fontes",
        useCustomFont: "Usar",
        searchSizePlaceholder: "Pesquisar tamanhos",
      },
      layout: {
        contentWidthError: "Insira uma largura numérica de {{min}} a {{max}} pixels.",
      },
    },
    integrations: {
      talkToAmble: "Conversar com o Amble",
      connectedServices: "Serviços conectados",
      workInProgress: "Em desenvolvimento",
      connection: {
        saved: "Credential saved",
        connected: "Conectado",
        notConnected: "Não conectado",
        connect: "Conectar",
        replace: "Substituir token",
        disconnect: "Desconectar",
        removeFailed: "Não foi possível desconectar.",
      },
    },
    host: {
      connections: {
        actions: "Ações de {{name}}",
      },
      cliAgents: {
        configuredUnverified:
          "Perfil configurado · instalação não verificada · sem data de conexão",
        startTerminal: "Iniciar CLI do projeto",
        untitled: "Sessão sem título",
        lastActivity: "Última atividade: {{time}}",
        projectUnavailable: "Projeto indisponível",
        workspaceUnavailable: "Espaço de trabalho indisponível",
      },
      skills: {
        updateFallback: "Sincronize as skills incluídas com sua máquina.",
        actions: {
          install: "Instalar",
          installing: "Instalando...",
          installed: "Instalado",
        },
      },
      modelOrchestration: {
        sectionTitle: "Model orchestration",
        description: "Pick which model orchestrates and which models act as sub-agents",
        loading: "Loading orchestration settings...",
        enableTitle: "Enable orchestration",
        enableHint: "The orchestrator delegates work to the selected sub-agent models",
        autoSelectModelsTitle: "Escolher modelos por tarefa",
        autoSelectModelsHint:
          "Pode usar um pouco mais do uso do orquestrador por causa do planejamento extra.",
        orchestratorTitle: "Orchestrator model",
        orchestratorHint: "The model that plans and delegates to sub-agents",
        subAgentsTitle: "Sub-agent models",
        subAgentsHint: "Models the orchestrator can delegate to",
        noProviders: "Connect a provider to choose models",
        modelUnavailable: "{{model}} is not in the provider catalog",
        clear: "Clear",
        clearOrchestrator: "Clear orchestrator model",
        removeSubAgent: "Remove sub-agent {{model}}",
        crossHost: {
          sectionHint: "Delegue trabalho a agentes nos seus outros computadores conectados",
        },
        crossHostTask: {
          taskLabel: "Tarefa",
          taskPlaceholder: "Descreva o trabalho que cada dispositivo deve fazer",
          workspaceLabel: "Espaço de trabalho",
          chooseWorkspace: "Escolher espaço de trabalho",
          noWorkspace: "Nenhum espaço de trabalho encontrado neste dispositivo",
          noTargets: "Selecione um dispositivo conectado acima para executar uma tarefa",
          taskRequired: "Descreva o que os computadores devem fazer",
          targetsUnavailable: "Conecte ou aprove cada computador que você ativou",
          startOnComputers_one: "Iniciar em 1 computador",
          startOnComputers_other: "Iniciar em {{count}} computadores",
          dispatched: "Agente iniciado",
          coordinatorGroupTitle: "Coordenador",
          computersGroupTitle: "Computadores que fazem o trabalho",
          computersGroupHint:
            "Cada computador ativado executa sua parte com seus próprios modelos e espaço de trabalho",
          planningTitle: "Dividir o trabalho com o orquestrador",
          planningHint:
            "O modelo orquestrador decide o que cada dispositivo faz; isso adiciona uma breve chamada ao modelo",
          splitOrchestrate: "O coordenador planeja",
          splitBroadcast: "A mesma tarefa em todos os computadores",
          broadcastHint: "Cada computador abaixo recebe a mesma tarefa",
          planningUnavailable:
            "Ative a orquestração e escolha um modelo orquestrador para dividir o trabalho automaticamente",
          planningWorkspace: "Espaço de trabalho do orquestrador em {{host}}",
          planning: "Planejando...",
          plan: "Planejar",
          runPlan: "Executar plano",
          retryFailed: "Tentar novamente os subagentes que não terminaram",
          runComplete: "Execução concluída",
          runCompleteHint: "Inicie outra execução para enviar a tarefa novamente",
          newRun: "Iniciar outra execução",
          clearPlan: "Limpar plano",
          orchestratorUnavailable: "O host orquestrador não está conectado",
          orchestratorWorkspaceRequired: "Escolha um espaço de trabalho para o orquestrador",
          planInvalid: "O plano do orquestrador não pôde ser usado",
          planUnavailable: "Falha no planejamento: {{message}}",
          orchestratorHostLabel: "Dispositivo orquestrador",
          orchestratorHostHint: "Qual dispositivo conectado planeja o trabalho",
          mainModelLabel: "Modelo do coordenador",
          chooseMainModel: "Escolha um modelo neste computador",
          mainModelUnavailable: "Este modelo está indisponível no computador selecionado",
          workerCount_one: "{{count}} auxiliar em {{computers}} computador · limite {{limit}}",
          workerCount_other:
            "{{count}} auxiliares em {{computers}} computadores · limite {{limit}}",
          saveToSettings: "Salvar nas configurações",
          workerDropped: "Um worker não pôde iniciar; os outros dispositivos continuam.",
        },
      },
      remoteDesktop: {
        apps: {
          unavailableProject: "Unavailable project ({{id}})",
        },
      },
    },
    project: {
      scripts: {
        nameDuplicate: "Já existe um script com este nome.",
      },
    },
  },
};

export const ruRestored = {
  uiRecovery: {
    openProjects: "Открыть Проекты",
    workspaceMissing:
      "Этого рабочего пространства больше нет в списке. Возможно, оно архивировано, удалено или не загружено.",
    noMatchingAddons: "Нет дополнений, соответствующих этим фильтрам.",
    interfaceSavesImmediately: "Выбор интерфейса сразу сохраняется на этом устройстве.",
    saveAndContinue: "Сохранить и продолжить",
    accessSaveHint: "Это действие применяет изменения имени и настроек доступа этого компьютера.",
    overwriteTitle: "Перезаписать версию на этом компьютере?",
    overwriteMessage: "Версия на этом компьютере будет заменена вашим несохранённым черновиком.",
    addFolderTitle: "Добавить проект",
    addFolderMessage: "Добавить эту папку в Проекты? {{path}}",
  },
  idleChatUnload: {
    action: "Выгрузить из памяти",
  },
  bots: {
    newBot: "Новый бот",
    deleteBot: "Удалить бота",
    hostBrowserUnavailable:
      "Не удалось запустить браузер на этом компьютере. Повторите попытку или проверьте, что компьютер включён и в нём установлен браузер.",
    hostBrowserAllow: "Разрешить автоматизацию браузера этого компьютера",
    hostBrowserHint:
      "Этот специалист использует браузер на своём компьютере. Разрешение откроет там вкладку.",
  },
  "Give this bot a task": "Дайте этому боту задачу",
  "Choose an outcome and when to check in.": "Выберите цель и время проверки.",
  "Refreshing tasks…": "Обновление задач…",
  "{{count}} more tasks": "Ещё задач: {{count}}",
  "Active tasks": "Активные задачи",
  Scheduled: "Запланированы",
  "Task options": "Параметры задач",
  "Task actions: {{name}}": "Действия с задачей: {{name}}",
  "Task details": "Сведения о задаче",
  "Hide task details": "Скрыть сведения о задаче",
  "Bot actions: {{name}}": "Действия с ботом: {{name}}",
  "Hide task form": "Скрыть форму задачи",
  compareImplementations: {
    title: "Compare implementations",
    experimental: "Experimental",
    hint: "Try the same task with two agents in separate worktrees. Saved comparisons stay available when turned off.",
    startEntry: "Try two ways",
    savedEntry: "Saved comparisons",
    back: "Back to workspace",
    readOnly:
      "This experiment is off. Saved comparisons are read-only; the runs remain in their workspaces.",
    unavailable: "To use comparisons, open a project on a connected computer you own.",
    loading: "Loading saved comparisons…",
    task: "Task",
    taskPlaceholder: "Describe the task both agents should try",
    profile: "Approach {{side}} profile",
    profilePlaceholder: "Choose an agent profile",
    noProfiles: "Configure an agent profile in Settings > AI & agents > Agent software.",
    cost: "Two runs use roughly twice the provider usage. Each runs in its own worktree.",
    cleanBase:
      "Start from a clean branch with committed changes. Uncommitted files are not copied.",
    start: "Start two runs",
    refresh: "Refresh runs",
    empty: "No saved comparisons for this workspace.",
    approach: "Approach {{side}}",
    base: "Base {{head}} · target {{branch}}",
    openRun: "Open run",
    changes: "Changes",
    stop: "Stop this run",
    use: "Use this one",
    useTitle: "Integrate approach {{side}}?",
    useMessage:
      "Merge this approach's committed changes into {{branch}}. Both runs must be stopped and both checkouts clean. The other worktree is kept.",
    cancel: "Cancel",
    archive: "Archive other run",
    archiveTitle: "Archive the other run?",
    archiveMessage:
      "Archive its agent and workspace. Amble may remove this managed worktree. Uncommitted changes require recovery in the workspace first.",
    recovery:
      "Open the runs to check unknown outcomes or resolve Git conflicts. No action is retried automatically.",
    refreshFirst:
      "Stop both runs, review Changes and test results, then Refresh runs before choosing.",
    historicalTests: "Tests: {{status}} · recorded {{time}} · current content not verified",
    noTests: "Tests: unavailable. Run Tests in this run's workspace.",
    needsInput: "Needs your input",
    testStatuses: {
      running: "running",
      passed: "passed",
      failed: "failed",
      cancelled: "cancelled",
      unknown: "unknown",
    },
    diffLoading: "Loading changes…",
    diffUnavailable:
      "Changes are unavailable. Open this run's Changes view to check access and limits.",
    diffEmpty: "No changes reported against the captured base.",
    operationError:
      "Comparison action could not finish ({{code}}). Check this computer and both workspaces before continuing.",
    phases: {
      preparing: "Preparing worktrees",
      running: "Runs started",
      review: "Ready to compare",
      integrating: "Integration outcome pending",
      integrated: "Selected approach integrated",
      unknown: "Outcome unknown",
    },
    statuses: {
      pending: "Allocation pending",
      prepared: "Worktree ready",
      starting: "Starting",
      initializing: "Initializing",
      running: "Working",
      idle: "Stopped",
      error: "Run error",
      closed: "Closed",
      unknown: "Unknown",
      archived: "Archived",
    },
  },
  verificationRuns: {
    refresh: "Refresh history",
    linkConversation: "Link current conversation",
    offline: "Connect to this computer to review saved test runs.",
    denied: "Access to saved runs is no longer available for this workspace.",
    artifactCaptured: "Captured {{time}}",
    referenceSaved: "Referenced {{time}}",
    title: "Saved test runs",
    localOnly: "Saved on this device. Outcomes are historical; current content is not verified.",
    empty: "No saved test runs for this workspace.",
    checking: "Checking access?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Saved runs cannot be accessed with this connection.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? History could not be saved. The receipt is retained for retry.",
    latest: "Latest run",
    select: "Review this run",
    selected: "Selected for review",
    forget: "Forget",
    forgetTitle: "Forget this saved run?",
    forgetMessage: "Removes this device's saved metadata. Tests, conversations and files are kept.",
    cancel: "Cancel",
    openConversation: "Open conversation",
    openArtifact: "Preview saved artifact",
    refsUnavailable: "Saved references are unavailable or no longer authorized.",
    link: "Link selected screenshots",
    linked: "Selected saved references linked.",
    missing: "Unsent or missing screenshots cannot be saved as history references.",
    pending: "Result not reported",
    captured: "Saved {{time}}",
    finished: "Finished {{time}}",
    started: "Started {{time}}",
  },
  artifactsLibrary: {
    published: "Опубликованные",
    timeFrame: "Time frame",
    timeFrames: {
      last30: "Last 30 days",
      last60: "Last 60 days",
      last90: "Last 90 days",
      all: "All time",
    },
    emptyTimeFrame: "No artifacts in this time frame",
    filters: "Filters and order",
    title: "Artifacts",
    thumbnailLoading: "Loading thumbnail...",
    thumbnailUnavailable: "Thumbnail unavailable",
    search: "Search by name, project, workspace, or file path",
    searchMore: "Find more",
    moreAvailable: "Find more to continue searching saved conversations.",
    clearSearch: "Clear artifact search",
    clearFilters: "Clear filters",
    computer: "Computer",
    project: "Project",
    workspace: "Workspace",
    type: "Type",
    sort: "Order",
    allComputers: "All computers",
    allProjects: "All projects",
    allWorkspaces: "All workspaces",
    allTypes: "All types",
    all: "All artifacts",
    favorites: "Favorites",
    favorite: "Favorite {{name}}",
    unfavorite: "Remove {{name}} from favorites",
    preview: "Preview {{name}}",
    conversation: "Open conversation for {{name}}",
    refresh: "Refresh",
    retry: "Try again",
    opening: "Opening artifact…",
    unavailable: "This artifact is no longer available.",
    empty: "No artifacts in saved conversations yet",
    noMatches: "No artifacts match these filters",
    loading: "Looking through saved conversations…",
    incomplete: "Some computers could not be searched. Reconnect and refresh to try again.",
    connect: "Connect a computer from Projects to browse its artifacts",
    openLibrary: "Open Projects",
    results_one: "{{count}} artifact · dates show latest saved reference",
    results_other: "{{count}} artifacts · dates show latest saved reference",
    resultsSoFar_one: "{{count}} artifact so far · search is incomplete",
    resultsSoFar_other: "{{count}} artifacts so far · search is incomplete",
    sortOrder: {
      latest: "Latest first",
      oldest: "Oldest first",
      name: "Name A–Z",
    },
    archive: "В архив",
    archived: "В архиве",
    restore: "Восстановить",
    delete: "Удалить",
    cancel: "Отмена",
    deleteConfirm: "Удалить этот артефакт и все его версии? Это действие нельзя отменить.",
    kind: {
      generated: "Created by agent",
      working: "Working files",
      screenshot: "Screenshots",
      recording: "Recordings",
      file: "Shared files",
    },
    subtitle: "Файлы из сохранённых разговоров и материалы, опубликованные агентами",
    previewPublished: "Предпросмотр опубликованного: {{name}}",
    publishedAll: "Всё опубликованное",
    publishedType: "Опубликовано: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "Изображение",
      diagram: "Диаграмма",
    },
    showArchived: "Показывать архивные публикации",
    publishedLoadFailed: "Не удалось загрузить опубликованные материалы на {{computer}}.",
    publishedRetry: "Повторить загрузку публикаций на {{computer}}",
    publishedUnlinked:
      "Скрыто опубликованных материалов: {{count}}. Они не связаны с проектом или рабочим пространством.",
    publishedOutsideTimeFrame:
      "Более старых публикаций вне этого периода: {{count}}. Выберите «За всё время», чтобы увидеть их.",
    publishedOpenFailed: "Не удалось открыть этот опубликованный материал.",
    pageReload: "Перезагрузить",
    pageReadOnly: "Только чтение",
    publishedNoReply: "Компьютер не ответил. Проверьте этот материал перед повторной попыткой.",
    comment: "Комментарий",
    commentHint: "Что изменить?",
    commentSendTo: "Отправить {{name}}",
    commentSent: "Отправлено: {{name}}",
    commentFailed: "Не отправлено: {{reason}}",
    commentNoBot: "Здесь пока нет Bot с чатом.",
  },
  spreadsheet: {
    editable: "Доступно для редактирования",
    unsaved: "Несохранённые изменения",
    saveChanges: "Сохранить изменения",
    cellValue: "Значение или формула ячейки {{address}}",
    conflict: "Файл на компьютере изменился. Перезагрузите его перед сохранением.",
    editFailed:
      "Не удалось сохранить. Защищённые, объединённые ячейки и массивные или общие формулы могут требовать Excel. Изменения сохранены в редакторе.",
    editNote:
      "Редактируйте значения или формулы. Excel пересчитает формулы при открытии. Начните строку с апострофа, чтобы сохранить её как текст.",
    viewOnly: "Только чтение",
    zoom: "Масштаб",
    download: "Скачать",
    downloadFile: "Скачать {{filename}}",
    saveFailed:
      "Не удалось сохранить таблицу. Попробуйте скачать ещё раз. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "Открыто окно сохранения или отправки.",
    open: "Открыть таблицу",
    readOnly: "Только чтение · Формулы показывают сохранённые результаты",
    rows: "Строки {{start}}–{{end}} из {{count}}",
    previous: "Предыдущие строки",
    next: "Следующие строки",
    limited:
      "Предпросмотр ограничен первыми 10 000 строками и 200 столбцами. Остальное можно просмотреть в редакторе таблиц.",
    selectCell: "Выберите ячейку, чтобы увидеть полное значение и формулу.",
    empty: "Этот лист пуст.",
    failed:
      "Не удалось прочитать таблицу. Возможно, файл повреждён или защищён паролем. Откройте его в редакторе таблиц.",
    tooLarge:
      "Таблица превышает лимит предпросмотра. Выберите файл меньше 8 МБ или откройте его в редакторе таблиц.",
    unavailable: "Компьютер не вернул данные таблицы. Попробуйте скачать файл через меню «Файлы».",
    unsupported: "Выберите файл Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), CSV или TSV.",
  },
  reviewPacket: {
    checksUnavailable: "Preview checks could not be captured.",
    filesUnavailable: "Changed files could not be captured.",
    omittedChecks: "{{count}} checks omitted by the packet limit.",
    omittedFiles: "{{count}} files omitted by the packet limit.",
    imageLimit: "Up to 8 PNG/JPEG images · 8 MB each · 24 MB total.",
    listLimit: "Showing up to 40 captures.",
    imageName: "{{name}} ({{number}})",
    viewImage: "View {{name}}",
    previewUnavailable: "Screenshot preview is unavailable. Choose a recent PNG or JPEG capture.",
    title: "Review result",
    reviewResult: "Review result",
    changes: "Changes",
    scope: "{{project}} on {{computer}}",
    explanation:
      "Capture preview checks and changed-file summaries, then choose screenshots for a review archive.",
    prepare: "Capture results",
    captureHint:
      "Collects changed-file summaries, preview HTTP checks and available console observations for review or export. Run project tests separately.",
    refresh: "Capture again",
    checking: "Capturing results…",
    checkLimit:
      "Preview checks verify HTTP responses. Project tests and browser-side errors are not checked.",
    noChecks: "No registered preview checks were returned.",
    noFiles: "No changed files were returned.",
    unavailable: "Connect this workspace to capture review results.",
    captured: "Captured {{time}}",
    screenshots: "Screenshots and annotations",
    noScreenshots:
      "Attach a screenshot to a conversation or annotate the preview to make it available here.",
    select: "Include {{name}}",
    selected: "Included",
    include: "Include",
    notes: "Review notes",
    notesPlaceholder: "What should the reviewer try or pay attention to?",
    export: "Export ZIP",
    exporting: "Preparing archive…",
    exported: "Review archive prepared.",
    failed: "Review archive could not be prepared. Try again with fewer screenshots.",
    share: "Share app",
    shareHint: "Sharing uses the existing app access and invitation controls.",
    files: "Changed files (uncommitted)",
    checks: "Preview checks",
    partial: "Some results are unavailable. Their status will remain visible in the archive.",
    close: "Close",
  },
  orchestrate: {
    section: {
      project: "Project",
    },
  },
  remoteAgent: {
    runsOnLabel: "Runs on",
    chooseProject: "Выбрать проект",
    searchProjects: "Поиск проектов",
    noMatchingProjects: "Подходящие проекты не найдены.",
    noSharingDetail: "No computer is sharing models with this one yet.",
  },
  common: {
    errors: {
      hostNotConnected: "Хост не подключён",
    },
  },
  composer: {
    attachments: {
      recentPrompts: "Недавние запросы",
      addMedia: "Добавить фото или видео",
    },
    clientCommands: {
      orchestration: "Выполнить одну задачу на моделях этого хоста и других устройствах",
    },
  },
  agentControls: {
    mode: {
      projectGroup: "Из этого проекта",
    },
  },
  sessions: {
    contentSearchPartial:
      "{{host}}: Searches saved message snapshots. Some history may be missing.",
    contentSearchUnavailable: "{{host}}: Searches names, titles and branches only.",
    contentSearchLimited: "{{host}}: Message search reached its limit. Try a narrower search.",
  },
  agentList: {
    archiveSheet: {
      title: "Архивировать агента?",
      message:
        "Архивация останавливает этого агента и убирает его из активных списков на всех подключённых устройствах. Управляемые субагенты также могут быть архивированы. Разговор сохраняется в архивированных чатах, откуда его можно восстановить.",
      failed: "Не удалось архивировать агента. Попробуйте снова.",
    },
  },
  message: {
    actions: {
      forkInNewChat: "Создать форк в новом чате",
    },
    attachments: {
      openInTab: "Открыть во вкладке",
      openChatHistory: "Открыть историю чата",
      chatHistoryTitle: "История чата",
      chatHistorySnapshot:
        "Исходный разговор больше недоступен. Показана копия, сохранённая с этим сообщением.",
      chatHistoryUnavailable: "Эта история чата больше недоступна.",
    },
    todo: {
      currentTask: "Текущая задача: {{task}}",
    },
  },
  importSession: {
    recoveryHint: "Импортируйте архивированный сеанс повторно, чтобы восстановить переписку.",
  },
  workspace: {
    fileActions: {
      openWithDefault: "Открыть приложением по умолчанию",
    },
    terminal: {
      connected: "Подключено",
      connecting: "Подключение...",
      connectionError: "Ошибка подключения",
    },
    tabs: {
      fallback: {
        preview: "Предпросмотр",
        localApps: "Приложения на этом компьютере",
      },
      menu: {
        closeFinishedAgents: "Архивировать завершённых агентов",
        reattachPanels: "Вернуть",
        moveToNewWindow: "Переместить в новое окно",
        muteTab: "Выключить звук вкладки",
        unmuteTab: "Включить звук вкладки",
        stopTerminal: "Остановить и закрыть терминал",
      },
      actions: {
        preview: "Предпросмотр",
      },
      explorerSidebar: {
        agents: "Агенты",
        moveLeft: "Переместить проводник влево",
        moveRight: "Переместить проводник вправо",
        automaticPlacement: "Использовать автоматическое размещение",
      },
      toasts: {
        failedToReattach:
          "Не удалось вернуть панели. Оставьте исходное окно открытым и повторите попытку.",
        cannotReattach:
          "Сохраните несохранённые панели и закройте нативные предпросмотры перед возвратом.",
        failedToMove: "Не удалось переместить вкладку. Она осталась в исходном окне.",
      },
      confirmations: {
        stopTerminalConfirm: "Остановить и закрыть",
        closeFinishedAgentsTitle: "Архивировать завершённых агентов?",
      },
    },
    header: {
      actions: {
        changes: "Изменения",
        openInEditor: "Открыть в редакторе",
        publishDeploy: "Опубликовать и развернуть",
        deploy: "Развернуть",
      },
    },
    git: {
      actions: {
        commit: {
          tooltip: "Подготовить все изменения",
        },
        archiveWarning: {
          message:
            "Будет архивирован весь чат и все остальные чаты в этом рабочем пространстве. Работающие агенты и терминалы будут остановлены.",
        },
      },
    },
  },
  localApps: {
    title: "Приложения на этом компьютере",
  },
  newWorkspace: {
    fields: {
      base: "Базовая ветка",
    },
    errors: {
      requestKeyConflict:
        "Запрос чата конфликтует с предыдущей попыткой: этот ключ уже использовался для другого содержимого. Ваше сообщение сохранено; отправьте его ещё раз, чтобы начать новый чат.",
    },
    emptyWorkspace: "Создать пустое рабочее пространство",
    together: "Приложение, беседы и терминалы могут быть открыты одновременно.",
    launch: {
      profileLabel: "Профиль терминала",
      defaultShell: "Оболочка по умолчанию",
    },
  },
  desktop: {
    updates: {
      status: {
        downloadingWithPercent: "Загрузка обновления... {{percent}}%",
      },
    },
  },
  agentAutocomplete: {
    failedToLoad: "Не удалось загрузить",
  },
  modelSelector: {
    keyCount: "{{count}} ключ",
    keyCountPlural: "{{count}} ключей",
    connectionCount: "{{count}} подключение",
    connectionCountPlural: "{{count}} подключений",
    searchKeysPlaceholder: "Поиск ключей...",
    noKeysMatch: "Нет ключей по вашему запросу",
    searchConnectionsPlaceholder: "Поиск подключений...",
    noConnectionsMatch: "Нет подключений по вашему запросу",
    automaticKeySwitching: "Автоматическое переключение ключей",
    automaticAccountSwitching: "Automatic account switching",
    automaticAccountSwitchingHint:
      "Use the next signed-in account after a usage limit or sign-in failure",
    automaticConnectionSwitching: "Automatic switching",
    automaticConnectionSwitchingHint:
      "Use the next account or API key after a usage limit or authentication failure",
    automaticConnectionScope: "Sign-in accounts and API keys for this provider",
    automaticAccountScope: "Sign-in accounts for this provider only. API keys are not included.",
    noSharedAccountModels:
      "These accounts have no models in common. Choose an account to use its models.",
    switchingEmptyModels: "Add a connection to choose a model for automatic switching.",
    switchingRemovalHint: "Removing from this list keeps the connection saved.",
    automaticKeySwitchingHint:
      "Использовать следующий сохранённый ключ при ограничении частоты или ошибке ключа",
    automaticKeysShort: "Auto",
    searchSharedModelsPlaceholder: "Search shared models...",
    turnOffAutomaticKeys: "Use {{key}} only",
    sharedModels: "Shared models",
    noSharedModels:
      "These keys have no models in common. Choose a model from an individual key or change your saved keys in Connections.",
    automaticKeyScope: "Saved keys only. Sign-in connections are not included.",
  },
  providerSelection: {
    notCheckedReason: "Сведения о моделях ещё не получены.",
  },
  pairing: {
    connectionMethods: {
      methodsLabel: "Способы подключения",
      intentPrompt: "Продолжите работу, подключившись к Amble на другом компьютере.",
    },
    scan: {
      notAmbleCode: "Этот QR-код не является кодом сопряжения Amble.",
      invitationFailed:
        "Не удалось принять это приглашение. Проверьте, что оно действительно, и повторите попытку.",
    },
  },
  rewind: {
    review: "Review changes",
    reviewHint: "See edited files before deciding what to keep",
  },
  linkActions: {
    openInApp: "Открыть в Amble",
    openInDefaultBrowser: "Открыть в браузере по умолчанию",
    openLink: "Открыть ссылку",
    copyLink: "Копировать ссылку",
  },
  downloads: {
    saveOrShare: "Сохранить или поделиться",
    readyToShare: "Готово к сохранению или отправке",
    shareFailed:
      "Не удалось поделиться файлом. Повторите попытку или скачайте файл заново. (DOWNLOAD_SHARE_FAILED)",
    open: "Open",
    showInFolder: "Show in folder",
    openFailed:
      "The saved file could not be opened. Try again or show it in its folder. (DOWNLOAD_OPEN_FAILED)",
    revealFailed: "The saved file could not be shown. Try again. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Relay downloads are not set up yet",
    relayWarningMessage:
      "Connect directly to this computer, then try Download again. No file was downloaded.",
    directRequired:
      "Connect directly to this computer, then try Download again. Relay downloads are not available yet. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "The computer connection changed. Try Download again. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "This device cannot open the save or share sheet. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    httpFailed:
      "The computer could not send the file (HTTP {{status}}). Try Download again. (FILE_DOWNLOAD_HTTP_FAILED)",
    browserStarted: "Download sent to your browser",
  },
  subagents: {
    parent: {
      parent: "Родитель",
    },
    pillLabelWorkingOne: "1 подагент в работе",
    pillLabelCompactRunning: "{{count}} в работе",
    pillLabelCompactDone: "{{count}} готово",
    rowStateRunning: "в работе",
    rowStateNeedsInput: "ожидает ввода",
    rowStateReadyToReview: "на проверку",
    rowStateFailed: "с ошибкой",
    modelNotReported: "Модель не сообщена",
    modelNotReportedExplanation: "Поставщик не сообщил модель для этого хода.",
    rowModelAccessibility: "модель {{model}}",
    parentSubagentAction: "Назад к родительскому субагенту",
    parentAgentAction: "Назад к родительскому разговору",
  },
  panels: {
    file: {
      videoLocalOnly: "Видео можно воспроизводить на хосте или через локальное подключение.",
      pdf: {
        download: "Скачать",
        options: "Параметры",
        continuous: "Непрерывная прокрутка",
        single: "Одна страница",
        print: "Печать",
        preparingPrint: "Подготовка PDF к печати…",
        printFailed:
          "Не удалось напечатать этот PDF. Скачайте его и распечатайте в приложении для PDF.",
        zoom: "Масштаб",
        title: "Просмотр PDF",
        previous: "Предыдущая страница",
        next: "Следующая страница",
        page: "Страница",
        zoomIn: "Увеличить",
        zoomOut: "Уменьшить",
        fit: "По ширине",
        failed: "Не удалось отобразить этот PDF. Скачайте его и откройте в приложении для PDF.",
        password: "Пароль PDF",
        unlock: "Открыть PDF",
        wrongPassword: "Неверный пароль. Попробуйте снова.",
        unavailable:
          "Этот компьютер не отправил содержимое PDF. Скачайте файл или обновите Amble на этом компьютере.",
      },
      videoPlayerLabel: "Видеоплеер для {{filename}}",
      editor: {
        saved: "Сохранено",
        checkFailedTitle: "Не удалось проверить файл на диске",
        compareVersions: "Сравнить версии",
        hideComparison: "Скрыть сравнение",
        versionOriginal: "Оригинал (последняя загрузка)",
        versionOnComputer: "На этом компьютере",
        versionYourDraft: "Ваш несохранённый черновик",
      },
    },
  },
  toolCallDetails: {
    subAgentActivity: "Активность субагента",
  },
  settings: {
    groups: {
      thisDevice: "Это устройство",
      computer: "Компьютеры",
      interface: "Интерфейс",
      behavior: "Поведение",
      notifications: "Уведомления",
      access: "Доступ",
      extensions: "Расширения",
      support: "Поддержка",
    },
    sections: {
      layout: "Макет",
      validate: "Проверка",
      voice: "Voice",
    },
    voice: {
      permissionRequired: "Voice settings need computer management access on this computer.",
      loadError: "Couldn't load voice settings",
      modeSection: "Voice mode",
      dictationSection: "Dictation",
      thisDeviceSection: "This device",
      computerSection: "Computer: {{computerName}}",
      computerSectionNone: "Computer",
      needsUpdate: "This computer needs an update",
      ownerRequired: "Voice settings require Full Access on this computer.",
      offlineLastKnown:
        "Computer offline. Showing last-known voice settings; reconnect to change them.",
      audioSection: "Audio",
      audioReady: "Audio output is available on this device.",
      audioUnavailable: "Audio output is not available in this window.",
      dictationRow: "Dictation",
      dictationRowHint: "Dictate into the composer with the microphone button.",
      modeLabel: "Voice mode",
      modeHint: "Talk to an idle agent from the composer.",
      active: "In use",
      available: "Available",
      unavailable: "Unavailable",
      deviceNote:
        "Microphone access is requested by your system the first time you start dictation or Voice mode. Nothing is enabled automatically.",
      testAudio: "Test audio",
      testAudioHint: "Play a short tone through this device's speakers.",
    },
    hostSections: {
      remoteDesktop: "Remote Desktop",
      pairDevice: "Подключённые устройства",
    },
    containers: {
      subtitle:
        "Просматривайте запущенные сервисы и создавайте временные среды на этом компьютере.",
      scope: "{{name}} — изменения применяются на этом компьютере",
      runtime: {
        unavailableHint: "Установите Docker или Podman на этом компьютере.",
      },
    },
    plugins: {
      sourceHint: "Укажите источник для установки.",
    },
    general: {
      defaultSend: {
        nativeHint:
          "Выберите действие кнопки «Отправить», пока агент работает. Нажмите её, чтобы отправить сообщение.",
      },
      serviceUrls: {
        label: "Открытие ссылок",
        description:
          "Где открывать URL запущенных скриптов и ссылки, открывающие новое окно из вкладки браузера Amble",
      },
      terminalScrollback: {
        error: "Введите целое число строк от {{min}} до {{max}}.",
      },
      chatDisplay: {
        accessibilityLabel: "Отображение чата: {{value}}",
      },
    },
    about: {
      updates: {
        automaticDownload: "Автоматически загружать обновления",
        automaticDownloadDescription:
          "Загружать обновления в фоновом режиме и применять их после перезапуска Amble",
      },
    },
    appearance: {
      sidebar: {
        description:
          "Настройте боковую панель на этом устройстве. Переключатели показывают или скрывают пункты навигации, а стрелки меняют их порядок.",
      },
      fonts: {
        searchPlaceholder: "Поиск шрифтов",
        useCustomFont: "Использовать",
        searchSizePlaceholder: "Поиск размеров",
      },
      layout: {
        contentWidthError: "Введите числовую ширину от {{min}} до {{max}} пикселей.",
      },
    },
    integrations: {
      talkToAmble: "Поговорить с Amble",
      connectedServices: "Подключённые сервисы",
      workInProgress: "В разработке",
      connection: {
        saved: "Credential saved",
        connected: "Подключено",
        notConnected: "Не подключено",
        connect: "Подключить",
        replace: "Заменить токен",
        disconnect: "Отключить",
        removeFailed: "Не удалось отключить.",
      },
    },
    host: {
      connections: {
        actions: "Действия: {{name}}",
      },
      cliAgents: {
        configuredUnverified: "Configured profile · installation not checked · no connection date",
        startTerminal: "Start project CLI",
        untitled: "Untitled session",
        lastActivity: "Last activity {{time}}",
        projectUnavailable: "Project unavailable",
        workspaceUnavailable: "Workspace unavailable",
      },
      skills: {
        updateFallback: "Встроенные навыки будут синхронизированы с этим хостом.",
        actions: {
          install: "Установить",
          installing: "Установка...",
          installed: "Установлено",
        },
      },
      modelOrchestration: {
        sectionTitle: "Model orchestration",
        description: "Pick which model orchestrates and which models act as sub-agents",
        loading: "Loading orchestration settings...",
        enableTitle: "Enable orchestration",
        enableHint: "The orchestrator delegates work to the selected sub-agent models",
        autoSelectModelsTitle: "Выбирать модель для каждой подзадачи",
        autoSelectModelsHint:
          "Из-за дополнительного планирования может немного вырасти расход оркестратора.",
        orchestratorTitle: "Orchestrator model",
        orchestratorHint: "The model that plans and delegates to sub-agents",
        subAgentsTitle: "Sub-agent models",
        subAgentsHint: "Models the orchestrator can delegate to",
        noProviders: "Connect a provider to choose models",
        modelUnavailable: "{{model}} is not in the provider catalog",
        clear: "Clear",
        clearOrchestrator: "Clear orchestrator model",
        removeSubAgent: "Remove sub-agent {{model}}",
        crossHost: {
          sectionHint: "Передавайте работу агентам на других подключённых компьютерах",
        },
        crossHostTask: {
          taskLabel: "Задача",
          taskPlaceholder: "Опишите работу, которую должно выполнить каждое устройство",
          workspaceLabel: "Рабочая область",
          chooseWorkspace: "Выбрать рабочую область",
          noWorkspace: "На этом устройстве не найдена рабочая область",
          noTargets: "Выберите подключённое устройство выше, чтобы запустить задачу",
          taskRequired: "Describe what the computers should do",
          targetsUnavailable: "Connect or approve every computer you turned on",
          startOnComputers_one: "Start on 1 computer",
          startOnComputers_other: "Start on {{count}} computers",
          dispatched: "Агент запущен",
          coordinatorGroupTitle: "Coordinator",
          computersGroupTitle: "Computers doing the work",
          computersGroupHint:
            "Each computer you turn on runs its part with its own models and workspace",
          planningTitle: "Разделить работу с оркестратором",
          planningHint:
            "Модель-оркестратор решает, что делает каждое устройство; это добавляет один короткий вызов модели",
          splitOrchestrate: "Coordinator plans",
          splitBroadcast: "Same task everywhere",
          broadcastHint: "Every computer below gets the same task",
          planningUnavailable:
            "Включите оркестрацию и выберите модель-оркестратор, чтобы делить работу автоматически",
          planningWorkspace: "Рабочая область оркестратора на {{host}}",
          planning: "Планирование...",
          plan: "Спланировать",
          runPlan: "Выполнить план",
          retryFailed: "Retry unfinished subagents",
          runComplete: "Run complete",
          runCompleteHint: "Start another run to send it again",
          newRun: "Start another run",
          clearPlan: "Очистить план",
          orchestratorUnavailable: "Хост-оркестратор не подключён",
          orchestratorWorkspaceRequired: "Выберите рабочую область для оркестратора",
          planInvalid: "План оркестратора не удалось использовать",
          planUnavailable: "Ошибка планирования: {{message}}",
          orchestratorHostLabel: "Устройство-оркестратор",
          orchestratorHostHint: "Какое подключённое устройство планирует работу",
          mainModelLabel: "Coordinator model",
          chooseMainModel: "Choose a model on this computer",
          mainModelUnavailable: "This model is unavailable on the selected computer",
          workerCount_one: "{{count}} helper on {{computers}} computer · limit {{limit}}",
          workerCount_other: "{{count}} helpers on {{computers}} computers · limit {{limit}}",
          saveToSettings: "Сохранить в настройках",
          workerDropped: "Не удалось запустить один узел; остальные устройства продолжают работу.",
        },
      },
      remoteDesktop: {
        apps: {
          unavailableProject: "Unavailable project ({{id}})",
        },
      },
    },
    project: {
      scripts: {
        nameDuplicate: "Скрипт с таким именем уже существует.",
      },
    },
  },
};

export const zhCNRestored = {
  uiRecovery: {
    openProjects: "打开项目",
    workspaceMissing: "此工作区已不在列表中。它可能已被归档、移除或尚未加载。",
    noMatchingAddons: "没有符合这些筛选条件的附加组件。",
    interfaceSavesImmediately: "选择界面后会立即保存在此设备上。",
    saveAndContinue: "保存并继续",
    accessSaveHint: "保存并继续会应用对此计算机名称和访问设置的更改。",
    overwriteTitle: "覆盖此计算机上的版本？",
    overwriteMessage: "此计算机上的版本将被您尚未保存的草稿替换。",
    addFolderTitle: "添加项目",
    addFolderMessage: "将此文件夹添加到项目？ {{path}}",
  },
  idleChatUnload: {
    action: "从内存中卸载",
  },
  bots: {
    newBot: "新建机器人",
    deleteBot: "删除机器人",
    hostBrowserUnavailable:
      "无法启动此计算机上的浏览器。请重试，或检查计算机是否在运行且已安装浏览器。",
    hostBrowserAllow: "允许自动操作此计算机的浏览器",
    hostBrowserHint: "此专家使用其自身计算机上的浏览器。允许后会在那里打开一个标签页。",
  },
  "Give this bot a task": "给此机器人分配任务",
  "Choose an outcome and when to check in.": "选择目标和检查时间。",
  "Refreshing tasks…": "正在刷新任务…",
  "{{count}} more tasks": "另外 {{count}} 个任务",
  "Active tasks": "进行中的任务",
  Scheduled: "已计划",
  "Task options": "任务选项",
  "Task actions: {{name}}": "任务操作：{{name}}",
  "Task details": "任务详情",
  "Hide task details": "隐藏任务详情",
  "Bot actions: {{name}}": "机器人操作：{{name}}",
  "Hide task form": "隐藏任务表单",
  compareImplementations: {
    title: "Compare implementations",
    experimental: "Experimental",
    hint: "Try the same task with two agents in separate worktrees. Saved comparisons stay available when turned off.",
    startEntry: "Try two ways",
    savedEntry: "Saved comparisons",
    back: "Back to workspace",
    readOnly:
      "This experiment is off. Saved comparisons are read-only; the runs remain in their workspaces.",
    unavailable: "To use comparisons, open a project on a connected computer you own.",
    loading: "Loading saved comparisons…",
    task: "Task",
    taskPlaceholder: "Describe the task both agents should try",
    profile: "Approach {{side}} profile",
    profilePlaceholder: "Choose an agent profile",
    noProfiles: "Configure an agent profile in Settings > AI & agents > Agent software.",
    cost: "Two runs use roughly twice the provider usage. Each runs in its own worktree.",
    cleanBase:
      "Start from a clean branch with committed changes. Uncommitted files are not copied.",
    start: "Start two runs",
    refresh: "Refresh runs",
    empty: "No saved comparisons for this workspace.",
    approach: "Approach {{side}}",
    base: "Base {{head}} · target {{branch}}",
    openRun: "Open run",
    changes: "Changes",
    stop: "Stop this run",
    use: "Use this one",
    useTitle: "Integrate approach {{side}}?",
    useMessage:
      "Merge this approach's committed changes into {{branch}}. Both runs must be stopped and both checkouts clean. The other worktree is kept.",
    cancel: "Cancel",
    archive: "Archive other run",
    archiveTitle: "Archive the other run?",
    archiveMessage:
      "Archive its agent and workspace. Amble may remove this managed worktree. Uncommitted changes require recovery in the workspace first.",
    recovery:
      "Open the runs to check unknown outcomes or resolve Git conflicts. No action is retried automatically.",
    refreshFirst:
      "Stop both runs, review Changes and test results, then Refresh runs before choosing.",
    historicalTests: "Tests: {{status}} · recorded {{time}} · current content not verified",
    noTests: "Tests: unavailable. Run Tests in this run's workspace.",
    needsInput: "Needs your input",
    testStatuses: {
      running: "running",
      passed: "passed",
      failed: "failed",
      cancelled: "cancelled",
      unknown: "unknown",
    },
    diffLoading: "Loading changes…",
    diffUnavailable:
      "Changes are unavailable. Open this run's Changes view to check access and limits.",
    diffEmpty: "No changes reported against the captured base.",
    operationError:
      "Comparison action could not finish ({{code}}). Check this computer and both workspaces before continuing.",
    phases: {
      preparing: "Preparing worktrees",
      running: "Runs started",
      review: "Ready to compare",
      integrating: "Integration outcome pending",
      integrated: "Selected approach integrated",
      unknown: "Outcome unknown",
    },
    statuses: {
      pending: "Allocation pending",
      prepared: "Worktree ready",
      starting: "Starting",
      initializing: "Initializing",
      running: "Working",
      idle: "Stopped",
      error: "Run error",
      closed: "Closed",
      unknown: "Unknown",
      archived: "Archived",
    },
  },
  verificationRuns: {
    refresh: "Refresh history",
    linkConversation: "Link current conversation",
    offline: "Connect to this computer to review saved test runs.",
    denied: "Access to saved runs is no longer available for this workspace.",
    artifactCaptured: "Captured {{time}}",
    referenceSaved: "Referenced {{time}}",
    title: "Saved test runs",
    localOnly: "Saved on this device. Outcomes are historical; current content is not verified.",
    empty: "No saved test runs for this workspace.",
    checking: "Checking access?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Saved runs cannot be accessed with this connection.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? History could not be saved. The receipt is retained for retry.",
    latest: "Latest run",
    select: "Review this run",
    selected: "Selected for review",
    forget: "Forget",
    forgetTitle: "Forget this saved run?",
    forgetMessage: "Removes this device's saved metadata. Tests, conversations and files are kept.",
    cancel: "Cancel",
    openConversation: "Open conversation",
    openArtifact: "Preview saved artifact",
    refsUnavailable: "Saved references are unavailable or no longer authorized.",
    link: "Link selected screenshots",
    linked: "Selected saved references linked.",
    missing: "Unsent or missing screenshots cannot be saved as history references.",
    pending: "Result not reported",
    captured: "Saved {{time}}",
    finished: "Finished {{time}}",
    started: "Started {{time}}",
  },
  artifactsLibrary: {
    published: "已发布",
    moreAvailable: "继续查找已保存对话中的更多文件。",
    timeFrame: "时间范围",
    timeFrames: {
      last30: "最近 30 天",
      last60: "最近 60 天",
      last90: "最近 90 天",
      all: "全部时间",
    },
    emptyTimeFrame: "此时间范围内没有产物",
    filters: "筛选与排序",
    title: "产物",
    thumbnailLoading: "正在加载缩略图...",
    thumbnailUnavailable: "缩略图不可用",
    search: "按名称、项目、工作区或文件路径搜索",
    searchMore: "继续搜索",
    clearSearch: "清除产物搜索",
    clearFilters: "清除筛选",
    computer: "计算机",
    project: "项目",
    workspace: "工作区",
    type: "类型",
    sort: "排序",
    allComputers: "所有计算机",
    allProjects: "所有项目",
    allWorkspaces: "所有工作区",
    allTypes: "所有类型",
    all: "所有产物",
    favorites: "收藏",
    favorite: "收藏 {{name}}",
    unfavorite: "取消收藏 {{name}}",
    preview: "预览 {{name}}",
    conversation: "打开 {{name}} 的对话",
    refresh: "刷新",
    retry: "重试",
    opening: "正在打开产物…",
    unavailable: "此产物不可用。请检查计算机连接和项目访问权限后重试。[ARTIFACT_UNAVAILABLE]",
    empty: "已保存的对话中还没有产物",
    noMatches: "没有符合这些筛选条件的产物",
    loading: "正在查看已保存的对话…",
    incomplete: "部分计算机无法搜索。请重新连接后刷新再试。",
    connect: "从项目中连接一台计算机，即可浏览它的产物",
    openLibrary: "打开项目",
    results_one: "{{count}} 个产物 · 日期显示最近保存的引用",
    results_other: "{{count}} 个产物 · 日期显示最近保存的引用",
    resultsSoFar_one: "目前找到 {{count}} 个产物 · 搜索尚未完成",
    resultsSoFar_other: "目前找到 {{count}} 个产物 · 搜索尚未完成",
    sortOrder: {
      latest: "最新优先",
      oldest: "最早优先",
      name: "名称 A–Z",
    },
    archive: "归档",
    archived: "已归档",
    restore: "恢复",
    delete: "删除",
    cancel: "取消",
    deleteConfirm: "删除此产物及其所有版本？此操作无法撤销。",
    kind: {
      generated: "智能体创建",
      working: "工作文件",
      screenshot: "屏幕截图",
      recording: "录音",
      file: "共享文件",
    },
    subtitle: "已保存对话中的文件，以及代理发布的内容",
    previewPublished: "预览已发布的 {{name}}",
    publishedAll: "全部已发布内容",
    publishedType: "已发布：{{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "图片",
      diagram: "图表",
    },
    showArchived: "显示已归档的发布内容",
    publishedLoadFailed: "无法加载 {{computer}} 上的发布内容。",
    publishedRetry: "重试加载 {{computer}} 上的发布内容",
    publishedUnlinked: "已隐藏的发布内容：{{count}}。发布内容未关联项目或工作区。",
    publishedOutsideTimeFrame: "超出此时间范围的较早发布内容：{{count}}。选择“全部时间”即可查看。",
    publishedOpenFailed: "无法打开此发布内容。",
    pageReload: "重新加载",
    pageReadOnly: "只读",
    publishedNoReply: "计算机没有响应。重试前请先检查此内容。",
    comment: "评论",
    commentHint: "需要改什么？",
    commentSendTo: "发送给 {{name}}",
    commentSent: "已发送给 {{name}}",
    commentFailed: "未发送：{{reason}}",
    commentNoBot: "这里还没有带聊天的 Bot。",
  },
  spreadsheet: {
    editable: "可编辑",
    unsaved: "未保存的更改",
    saveChanges: "保存更改",
    cellValue: "单元格 {{address}} 的值或公式",
    conflict: "电脑上的文件已更改。请重新加载后再保存。",
    editFailed: "无法保存。受保护、合并单元格以及数组或共享公式可能需要 Excel。编辑内容已保留。",
    editNote: "编辑值或公式。Excel 打开时会重新计算公式。在文本前加单引号可保留为文本。",
    viewOnly: "只读",
    zoom: "缩放",
    download: "下载",
    downloadFile: "下载 {{filename}}",
    saveFailed: "无法保存此电子表格。请重试下载。(SPREADSHEET_SAVE_FAILED)",
    shareOpened: "已打开保存或分享窗口。",
    open: "打开电子表格",
    readOnly: "只读 · 公式显示已保存的结果",
    rows: "第 {{start}}–{{end}} 行，共 {{count}} 行",
    previous: "上一组行",
    next: "下一组行",
    limited: "预览仅显示前 10,000 行和 200 列。请在电子表格应用中查看其余内容。",
    selectCell: "选择单元格以查看完整值和公式。",
    empty: "此工作表为空。",
    failed: "无法读取此电子表格。文件可能已损坏或受密码保护。请在电子表格应用中打开。",
    tooLarge: "此电子表格超出预览限制。请选择小于 8 MB 的文件，或在电子表格应用中打开。",
    unavailable: "主机未返回电子表格数据。请尝试使用“文件”菜单中的“下载”。",
    unsupported: "请选择 Excel（.xlsx、.xls、.xlsm）、OpenDocument（.ods）、CSV 或 TSV 文件。",
  },
  reviewPacket: {
    reviewResult: "查看结果",
    changes: "更改",
    checksUnavailable: "无法捕获预览检查结果。",
    filesUnavailable: "无法捕获已更改的文件。",
    omittedChecks: "因数据包上限省略了 {{count}} 项检查。",
    omittedFiles: "因数据包上限省略了 {{count}} 个文件。",
    imageLimit: "请选择最多 8 张 PNG 或 JPEG 截图（每张 8 MB，合计 24 MB）。",
    listLimit: "最多显示此对话中的 40 张截图以及预览标注。",
    imageName: "{{name}}（{{number}}）",
    viewImage: "查看 {{name}}",
    previewUnavailable: "无法预览截图。请选择近期的 PNG 或 JPEG 截图。",
    title: "准备评审",
    scope: "{{computer}} 上的 {{project}}",
    explanation: "先捕获预览检查结果和已更改文件摘要，再选择截图生成评审归档。",
    prepare: "捕获当前结果",
    captureHint:
      "收集已更改文件的摘要、预览 HTTP 检查及可用的控制台记录，以供审查或导出。请单独运行项目测试。",
    refresh: "再次捕获",
    checking: "正在捕获结果…",
    checkLimit: "预览检查只验证 HTTP 响应。不会检查项目测试和浏览器端错误。",
    noChecks: "没有返回任何已登记的预览检查。",
    noFiles: "没有返回任何已更改的文件。",
    unavailable: "请连接此工作区以捕获评审结果。",
    captured: "已于 {{time}} 捕获",
    screenshots: "截图与标注",
    noScreenshots: "为对话附加截图或为预览添加标注后，它就会出现在这里。",
    select: "包含 {{name}}",
    selected: "已包含",
    include: "包含",
    notes: "评审说明",
    notesPlaceholder: "评审者应重点验证或关注什么？",
    export: "导出评审 ZIP",
    exporting: "正在准备归档…",
    exported: "评审归档已准备好。",
    failed: "无法准备评审归档。请减少截图数量后重试。",
    share: "共享应用",
    shareHint: "共享会沿用现有的应用访问和邀请控制。",
    files: "已更改的文件（未提交）",
    checks: "预览检查",
    partial: "部分结果不可用。它们的状态会继续显示在归档中。",
    close: "关闭",
  },
  orchestrate: {
    section: {
      project: "项目",
    },
  },
  remoteAgent: {
    runsOnLabel: "Runs on",
    chooseProject: "选择项目",
    searchProjects: "搜索项目",
    noMatchingProjects: "没有匹配的项目。",
    noSharingDetail: "No computer is sharing models with this one yet.",
  },
  common: {
    errors: {
      hostNotConnected: "Host 未连接",
    },
  },
  composer: {
    attachments: {
      recentPrompts: "最近的提示词",
      addMedia: "添加照片或视频",
    },
    clientCommands: {
      orchestration: "在此主机的模型和其他设备上运行一个任务",
    },
  },
  agentControls: {
    mode: {
      projectGroup: "来自此项目",
    },
  },
  sessions: {
    contentSearchPartial:
      "{{host}}: Searches saved message snapshots. Some history may be missing.",
    contentSearchUnavailable: "{{host}}: Searches names, titles and branches only.",
    contentSearchLimited: "{{host}}: Message search reached its limit. Try a narrower search.",
  },
  agentList: {
    archiveSheet: {
      title: "归档 Agent？",
      message:
        "归档会停止此 Agent，并将其从所有已连接设备的活跃列表中移除。受管理的子 Agent 也可能被归档。对话仍保存在已归档聊天中，你可以在那里取消归档。",
      failed: "无法归档 Agent。请重试。",
    },
  },
  message: {
    actions: {
      forkInNewChat: "分叉到新聊天",
    },
    attachments: {
      openInTab: "在标签页中打开",
      openChatHistory: "打开聊天记录",
      chatHistoryTitle: "聊天记录",
      chatHistorySnapshot: "原始对话已不可用。正在显示随此消息保存的副本。",
      chatHistoryUnavailable: "此聊天记录已不可用。",
    },
    todo: {
      currentTask: "当前任务：{{task}}",
    },
  },
  importSession: {
    recoveryHint: "再次导入已归档的会话即可恢复对话。",
  },
  workspace: {
    fileActions: {
      openWithDefault: "使用默认应用打开",
    },
    terminal: {
      connected: "已连接",
      connecting: "正在连接...",
      connectionError: "连接错误",
    },
    tabs: {
      fallback: {
        preview: "预览",
        localApps: "此电脑上的应用",
      },
      menu: {
        closeFinishedAgents: "归档已完成的智能体",
        reattachPanels: "重新附加",
        moveToNewWindow: "移至新窗口",
        muteTab: "将标签页静音",
        unmuteTab: "取消标签页静音",
        stopTerminal: "停止并关闭 Terminal",
      },
      actions: {
        preview: "预览",
      },
      explorerSidebar: {
        agents: "智能体",
        moveLeft: "将资源管理器移到左侧",
        moveRight: "将资源管理器移到右侧",
        automaticPlacement: "使用自动布局",
      },
      toasts: {
        failedToReattach: "无法重新附加面板。请保持原窗口打开后重试。",
        cannotReattach: "请先保存未保存的面板并关闭原生预览，再重新附加。",
        failedToMove: "无法移动标签页。它仍在原窗口中。",
      },
      confirmations: {
        stopTerminalConfirm: "停止并关闭",
        closeFinishedAgentsTitle: "归档已完成的智能体？",
      },
    },
    header: {
      actions: {
        changes: "更改",
        openInEditor: "在编辑器中打开",
        publishDeploy: "发布与部署",
        deploy: "部署",
      },
    },
    git: {
      actions: {
        commit: {
          tooltip: "暂存所有更改",
        },
        archiveWarning: {
          message: "这将归档整个聊天以及此工作区中的所有其他聊天。正在运行的智能体和终端将停止。",
        },
      },
    },
  },
  localApps: {
    title: "此电脑上的应用",
  },
  newWorkspace: {
    fields: {
      base: "基线",
    },
    errors: {
      requestKeyConflict:
        "此聊天请求与先前尝试冲突，因为该请求密钥已用于不同内容。消息已保留；请重新发送以开始新聊天。",
    },
    emptyWorkspace: "创建空工作区",
    together: "你的应用、对话和终端可以同时保持打开。",
    launch: {
      profileLabel: "终端配置",
      defaultShell: "默认 shell",
    },
  },
  desktop: {
    updates: {
      status: {
        downloadingWithPercent: "正在下载更新... {{percent}}%",
      },
    },
  },
  agentAutocomplete: {
    failedToLoad: "加载失败",
  },
  modelSelector: {
    keyCount: "{{count}} 个密钥",
    keyCountPlural: "{{count}} 个密钥",
    connectionCount: "{{count}} 个连接",
    connectionCountPlural: "{{count}} 个连接",
    searchKeysPlaceholder: "搜索密钥...",
    noKeysMatch: "没有匹配的密钥",
    searchConnectionsPlaceholder: "搜索连接...",
    noConnectionsMatch: "没有匹配的连接",
    automaticKeySwitching: "自动切换密钥",
    automaticAccountSwitching: "Automatic account switching",
    automaticAccountSwitchingHint:
      "Use the next signed-in account after a usage limit or sign-in failure",
    automaticConnectionSwitching: "Automatic switching",
    automaticConnectionSwitchingHint:
      "Use the next account or API key after a usage limit or authentication failure",
    automaticConnectionScope: "Sign-in accounts and API keys for this provider",
    automaticAccountScope: "Sign-in accounts for this provider only. API keys are not included.",
    noSharedAccountModels:
      "These accounts have no models in common. Choose an account to use its models.",
    switchingEmptyModels: "Add a connection to choose a model for automatic switching.",
    switchingRemovalHint: "Removing from this list keeps the connection saved.",
    automaticKeySwitchingHint: "遇到速率限制或密钥错误时使用下一个已保存的密钥",
    automaticKeysShort: "Auto",
    searchSharedModelsPlaceholder: "Search shared models...",
    turnOffAutomaticKeys: "Use {{key}} only",
    sharedModels: "Shared models",
    noSharedModels:
      "These keys have no models in common. Choose a model from an individual key or change your saved keys in Connections.",
    automaticKeyScope: "Saved keys only. Sign-in connections are not included.",
  },
  providerSelection: {
    notCheckedReason: "尚未报告任何模型。",
  },
  pairing: {
    connectionMethods: {
      methodsLabel: "连接方式",
      intentPrompt: "连接到另一台电脑上的 Amble 以继续你的工作。",
    },
    scan: {
      notAmbleCode: "该二维码不是 Amble 配对码。",
      invitationFailed: "无法接受该邀请。请确认邀请仍然有效，然后重试。",
    },
  },
  rewind: {
    review: "Review changes",
    reviewHint: "See edited files before deciding what to keep",
  },
  linkActions: {
    openInApp: "在 Amble 中打开",
    openInDefaultBrowser: "在默认浏览器中打开",
    openLink: "打开链接",
    copyLink: "复制链接",
  },
  downloads: {
    saveOrShare: "保存或分享",
    readyToShare: "可以保存或分享",
    shareFailed: "无法分享文件。请重试，或重新下载文件。 (DOWNLOAD_SHARE_FAILED)",
    open: "Open",
    showInFolder: "Show in folder",
    openFailed:
      "The saved file could not be opened. Try again or show it in its folder. (DOWNLOAD_OPEN_FAILED)",
    revealFailed: "The saved file could not be shown. Try again. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Relay downloads are not set up yet",
    relayWarningMessage:
      "Connect directly to this computer, then try Download again. No file was downloaded.",
    directRequired:
      "Connect directly to this computer, then try Download again. Relay downloads are not available yet. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "The computer connection changed. Try Download again. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "This device cannot open the save or share sheet. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    httpFailed:
      "The computer could not send the file (HTTP {{status}}). Try Download again. (FILE_DOWNLOAD_HTTP_FAILED)",
    browserStarted: "Download sent to your browser",
  },
  subagents: {
    parent: {
      parent: "父代理",
    },
    pillLabelWorkingOne: "1 个子代理运行中",
    pillLabelCompactRunning: "{{count}} 个运行中",
    pillLabelCompactDone: "{{count}} 个完成",
    rowStateRunning: "运行中",
    rowStateNeedsInput: "需要输入",
    rowStateReadyToReview: "待查看",
    rowStateFailed: "失败",
    modelNotReported: "未报告模型",
    modelNotReportedExplanation: "提供方未报告本轮使用的模型。",
    rowModelAccessibility: "模型 {{model}}",
    parentSubagentAction: "返回父 subagent",
    parentAgentAction: "返回上级对话",
  },
  panels: {
    file: {
      videoLocalOnly: "视频可在主机上或通过本地连接播放。",
      pdf: {
        download: "下载",
        options: "选项",
        continuous: "连续滚动",
        single: "单页",
        print: "打印",
        preparingPrint: "正在准备打印 PDF…",
        printFailed: "无法打印此 PDF。请下载并使用 PDF 应用打印。",
        zoom: "缩放",
        title: "PDF 阅读器",
        previous: "上一页",
        next: "下一页",
        page: "页码",
        zoomIn: "放大",
        zoomOut: "缩小",
        fit: "适合宽度",
        failed: "无法显示此 PDF。请下载文件并在 PDF 应用中打开。",
        password: "PDF 密码",
        unlock: "打开 PDF",
        wrongPassword: "密码错误。请重试。",
        unavailable: "此电脑未发送 PDF 内容。请下载文件或更新该电脑上的 Amble。",
      },
      videoPlayerLabel: "{{filename}} 的视频播放器",
      editor: {
        saved: "已保存",
        checkFailedTitle: "无法检查磁盘上的文件",
        compareVersions: "比较版本",
        hideComparison: "隐藏比较",
        versionOriginal: "原始内容（上次加载）",
        versionOnComputer: "此电脑上的内容",
        versionYourDraft: "未保存的草稿",
      },
    },
  },
  toolCallDetails: {
    subAgentActivity: "Sub-agent 活动",
  },
  settings: {
    voice: {
      permissionRequired: "Voice settings need computer management access on this computer.",
      loadError: "Couldn't load voice settings",
      modeSection: "Voice mode",
      dictationSection: "Dictation",
      thisDeviceSection: "This device",
      computerSection: "Computer: {{computerName}}",
      computerSectionNone: "Computer",
      needsUpdate: "This computer needs an update",
      ownerRequired: "Voice settings require Full Access on this computer.",
      offlineLastKnown:
        "Computer offline. Showing last-known voice settings; reconnect to change them.",
      audioSection: "Audio",
      audioReady: "Audio output is available on this device.",
      audioUnavailable: "Audio output is not available in this window.",
      dictationRow: "Dictation",
      dictationRowHint: "Dictate into the composer with the microphone button.",
      modeLabel: "Voice mode",
      modeHint: "Talk to an idle agent from the composer.",
      active: "In use",
      available: "Available",
      unavailable: "Unavailable",
      deviceNote:
        "Microphone access is requested by your system the first time you start dictation or Voice mode. Nothing is enabled automatically.",
      testAudio: "Test audio",
      testAudioHint: "Play a short tone through this device's speakers.",
    },
    groups: {
      thisDevice: "此设备",
      computer: "计算机",
      interface: "界面",
      behavior: "行为",
      notifications: "通知",
      access: "访问",
      extensions: "扩展",
      support: "支持",
    },
    sections: {
      layout: "布局",
      validate: "验证",
      voice: "Voice",
    },
    hostSections: {
      remoteDesktop: "Remote Desktop",
      pairDevice: "已配对设备",
    },
    containers: {
      subtitle: "检查此计算机上运行的服务，并创建临时环境。",
      scope: "{{name}} — 更改应用于此计算机",
      runtime: {
        unavailableHint: "请在此计算机上安装 Docker 或 Podman。",
      },
    },
    plugins: {
      sourceHint: "输入要安装的来源。",
    },
    general: {
      defaultSend: {
        nativeHint: "选择代理运行时“发送”按钮的操作。轻点“发送”提交消息。",
      },
      serviceUrls: {
        label: "打开链接",
        description: "运行中脚本的 URL，以及在 Amble 浏览器标签页中打开新窗口的链接的打开位置",
      },
      terminalScrollback: {
        error: "请输入 {{min}} 到 {{max}} 之间的整数行数。",
      },
      chatDisplay: {
        accessibilityLabel: "聊天显示: {{value}}",
      },
    },
    about: {
      updates: {
        automaticDownload: "自动下载更新",
        automaticDownloadDescription: "在后台下载更新，并在重启 Amble 时应用",
      },
    },
    appearance: {
      sidebar: {
        description: "自定义此设备上的侧边栏。使用开关显示或隐藏导航项，使用箭头调整顺序。",
      },
      fonts: {
        searchPlaceholder: "搜索字体",
        useCustomFont: "使用",
        searchSizePlaceholder: "搜索字号",
      },
      layout: {
        contentWidthError: "请输入 {{min}} 到 {{max}} 像素之间的数字宽度。",
      },
    },
    integrations: {
      talkToAmble: "与 Amble 对话",
      connectedServices: "已连接的服务",
      workInProgress: "开发中",
      connection: {
        saved: "Credential saved",
        connected: "已连接",
        notConnected: "未连接",
        connect: "连接",
        replace: "更换令牌",
        disconnect: "断开连接",
        removeFailed: "无法断开连接。",
      },
    },
    host: {
      connections: {
        actions: "{{name}} 操作",
      },
      cliAgents: {
        configuredUnverified: "已配置 · 未检查安装情况 · 无连接日期",
        startTerminal: "启动项目 CLI",
        untitled: "无标题会话",
        lastActivity: "上次活动：{{time}}",
        projectUnavailable: "项目不可用",
        workspaceUnavailable: "工作区不可用",
      },
      skills: {
        updateFallback: "将内置 skills 同步到你的机器。",
        actions: {
          install: "安装",
          installing: "正在安装...",
          installed: "已安装",
        },
      },
      modelOrchestration: {
        sectionTitle: "Model orchestration",
        description: "Pick which model orchestrates and which models act as sub-agents",
        loading: "Loading orchestration settings...",
        enableTitle: "Enable orchestration",
        enableHint: "The orchestrator delegates work to the selected sub-agent models",
        autoSelectModelsTitle: "按任务选择模型",
        autoSelectModelsHint: "额外的规划可能会略微增加编排模型的用量。",
        orchestratorTitle: "Orchestrator model",
        orchestratorHint: "The model that plans and delegates to sub-agents",
        subAgentsTitle: "Sub-agent models",
        subAgentsHint: "Models the orchestrator can delegate to",
        noProviders: "Connect a provider to choose models",
        modelUnavailable: "{{model}} is not in the provider catalog",
        clear: "Clear",
        clearOrchestrator: "Clear orchestrator model",
        removeSubAgent: "Remove sub-agent {{model}}",
        crossHost: {
          sectionHint: "将工作委派给你其他已连接电脑上的代理",
        },
        crossHostTask: {
          taskLabel: "任务",
          taskPlaceholder: "描述每台设备应完成的工作",
          workspaceLabel: "工作区",
          chooseWorkspace: "选择工作区",
          noWorkspace: "在此设备上未找到工作区",
          noTargets: "请在上方选择一台已连接的设备以运行任务",
          taskRequired: "请描述要让计算机执行的工作",
          targetsUnavailable: "请连接或批准每台已启用的计算机",
          startOnComputers_one: "在 1 台计算机上开始",
          startOnComputers_other: "在 {{count}} 台计算机上开始",
          dispatched: "代理已启动",
          coordinatorGroupTitle: "协调者",
          computersGroupTitle: "执行工作的计算机",
          computersGroupHint: "每台已启用的计算机会使用自己的模型和工作区执行各自的部分",
          planningTitle: "用编排器拆分工作",
          planningHint: "编排器模型决定每台设备做什么；这会增加一次简短的模型调用",
          splitOrchestrate: "由协调者规划",
          splitBroadcast: "在所有计算机上执行相同任务",
          broadcastHint: "下方每台计算机都会收到相同的任务",
          planningUnavailable: "启用编排并选择编排器模型即可自动拆分工作",
          planningWorkspace: "{{host}} 上的编排器工作区",
          planning: "正在规划...",
          plan: "规划",
          runPlan: "运行计划",
          retryFailed: "重试未完成的子代理",
          runComplete: "执行完成",
          runCompleteHint: "开始另一次执行以再次发送任务",
          newRun: "开始另一次执行",
          clearPlan: "清除计划",
          orchestratorUnavailable: "编排器主机未连接",
          orchestratorWorkspaceRequired: "请选择编排器工作区",
          planInvalid: "无法使用编排器的计划",
          planUnavailable: "规划失败：{{message}}",
          orchestratorHostLabel: "编排设备",
          orchestratorHostHint: "由哪台已连接设备规划工作",
          mainModelLabel: "协调者模型",
          chooseMainModel: "请选择此计算机上的模型",
          mainModelUnavailable: "此模型在所选计算机上不可用",
          workerCount_one: "{{computers}} 台计算机上的 {{count}} 个辅助代理 · 上限 {{limit}}",
          workerCount_other: "{{computers}} 台计算机上的 {{count}} 个辅助代理 · 上限 {{limit}}",
          saveToSettings: "保存到设置",
          workerDropped: "有一个工作节点未能启动；其他设备继续运行。",
        },
      },
      remoteDesktop: {
        apps: {
          unavailableProject: "Unavailable project ({{id}})",
        },
      },
    },
    project: {
      scripts: {
        nameDuplicate: "已存在同名脚本。",
      },
    },
  },
};
