/** Chinese strings for English keys added in 0.2.8, and terminology fixes for existing ones. */
export const zhCNRelease028Gaps = {
  common: {
    errors: {
      hostNotConnected: "主机未连接",
    },
  },
  shell: {
    commandCenter: {
      placeholder: "搜索命令、文件、工作区和智能体...",
      newAgent: "新建智能体",
      addProject: "添加项目",
    },
  },
  composer: {
    placeholders: {
      desktop: "给智能体发消息，标记 @files，或使用 /commands 和 /skills",
    },
    input: {
      accessibilityLabel: "给智能体发消息...",
      interruptAgent: "中断智能体",
    },
    cancel: {
      cancelingAgent: "正在取消智能体",
      stopAgent: "停止智能体",
    },
    voice: {
      interruptBeforeVoice: "启动语音模式前请先中断智能体",
    },
    errors: {
      failedToCreateAgent: "创建智能体失败",
      noHostSelected: "未选择主机",
    },
    clientCommands: {
      archiveAgent: "归档当前智能体",
      freshDraft: "归档此智能体并开始新的草稿",
    },
  },
  agentControls: {
    provider: {
      select: "选择智能体提供商",
    },
    model: {
      unknown: "未知模型",
    },
    features: {
      open: "打开智能体功能",
    },
    mode: {
      selectWithValue: "选择智能体模式（{{value}}）",
    },
    hints: {
      model: "切换模型",
    },
  },
  agentStream: {
    empty: "开始和这个智能体对话...",
  },
  agentPanel: {
    states: {
      notFound: "未找到智能体",
      failedToLoad: "加载智能体失败",
      archivingTitle: "正在归档智能体...",
      archivingSubtitle: "请稍候，我们正在归档这个智能体。",
    },
    unavailable: {
      selectedHost: "选中的主机",
      unknownHost: "无法打开此智能体，因为此设备上未配置 {{serverLabel}}。",
      addHost: "请在设置中添加主机，或打开已配置服务器上的智能体后继续。",
      showSoon: "稍后将显示此智能体。",
      showWhenOnline: "主机在线后将显示此智能体。",
      showAgainWhenReachable: "主机可访问后将再次显示此智能体。",
    },
    archived: {
      callout: "此智能体已归档",
    },
  },
  agentList: {
    archiveSheet: {
      hostOffline: "主机离线",
      runningAgent: "此智能体仍在运行。归档会停止该智能体。",
      title: "归档智能体？",
      message:
        "归档会停止此智能体，并将其从所有已连接设备的活跃列表中移除。受管理的子智能体也可能被归档。对话仍保存在已归档聊天中，你可以在那里取消归档。",
      failed: "无法归档智能体。请检查电脑连接后重试。",
    },
  },
  message: {
    actions: {
      forkMissingWorkspace: "此智能体不在工作区中。",
    },
    dictation: {
      liveStarted: "正在听写。识别出的文字会实时出现在消息中。",
      liveDone: "听写已添加 {{count}} 个词。",
      liveDone_one: "听写已添加 {{count}} 个词。",
      liveDone_other: "听写已添加 {{count}} 个词。",
      liveFailedKept: "听写失败。目前已识别的文字仍保留在消息中。",
    },
  },
  importSession: {
    scope: {
      workspace: "此工作区",
    },
    status: {
      connectHost: "连接到主机以导入会话",
      updateHost: "更新主机以导入会话。",
      noProviders: "没有已启用的可导入提供商。",
    },
    handoff: {
      openExport: "打开导出文件",
      searchConversations: "搜索对话标题",
      exportLoaded_one: "{{name}} · {{count}} 个对话待审阅",
      exportLoaded_other: "{{name}} · {{count}} 个对话待审阅",
      ignoredFiles_one: "已忽略 {{count}} 个无关文件。",
      ignoredFiles_other: "已忽略 {{count}} 个无关文件。",
      exportLoaded: "{{name}} · {{count}} 个对话待审阅",
      ignoredFiles: "已忽略 {{count}} 个无关文件。",
      title: "文件或文本",
      hint: "从 ChatGPT、Claude 或其他应用带来一段对话。粘贴聊天文本或导出的对话 JSON，审阅后再继续。",
      source: "原聊天应用",
      input: "对话文本或 JSON",
      inputPlaceholder: "粘贴对话，或数据导出中的 JSON",
      review: "审阅对话",
      conversation: "选择对话",
      showMessage: "查看完整消息",
      hideMessage: "隐藏完整消息",
      contextSource: "来自 {{source}} 的上下文",
      textOnly: "仅包含对话文本。图片、文件、工具输出和其他分支不会被传输。",
      truncated: "此预览仅包含最近 {{limit}} 个字符。继续之前，请在下方审阅或编辑确切的上下文。",
      omittedConversations: "{{count}} 个对话没有受支持的文本，已跳过。",
      context: "要发送的上下文",
      contextRequired: "继续之前请添加对话上下文。",
      requestRequired: "继续之前请描述下一步。",
      project: "项目",
      chooseProject: "选择项目",
      noProjects: "请在此电脑上添加或打开项目，以便使用此上下文继续。",
      provider: "继续使用",
      chooseProvider: "选择智能体软件",
      noProviders: "请先在“AI 与智能体”中连接智能体软件再继续。",
      loadingProviders: "正在检查可用的智能体软件…",
      providerUnavailable: "所选智能体软件不可用。请重新连接或选择其他软件。",
      projectUnavailable: "所选项目不可用。请重新连接或选择其他项目。",
      nextRequest: "接下来想做什么？",
      requestPlaceholder: "描述此项目的下一步",
      newSession: "这会使用所选智能体已配置的账号和审批创建新会话，不会恢复你原来的网页聊天。",
      continue: "使用此上下文继续",
      creating: "正在创建会话…",
      sources: {
        chatgpt: "ChatGPT",
        claude: "Claude",
        grok: "Grok",
        other: "其他应用",
      },
      errors: {
        empty: "请粘贴要审阅的对话。",
        fileTooLarge: "此文件超过 20 MB。请选择更小的导出文件，或粘贴单个对话。",
        invalidArchive: "无法读取此 ZIP。请重新导出，或选择其中的对话 JSON 文件。",
        unsafeArchive: "此 ZIP 包含不受支持的路径或条目。请改为选择其中的对话 JSON 文件。",
        archiveTooLarge: "此 ZIP 超出导入限制。请选择更小的导出文件或单个对话文件。",
        unsupportedFile: "请选择一个 JSON、文本或 ZIP 对话导出文件。",
        readFailed: "无法打开此文件。请重新选择，或粘贴对话。",
        tooLarge: "请使用更小的导出文件，或粘贴单个对话（最多 200 万个字符和 500 个对话）。",
        invalidJson: "此 JSON 不完整或无效。请粘贴完整的对话 JSON 或聊天文本。",
        unsupported:
          "未找到受支持的对话文本。请粘贴聊天文本、ChatGPT 对话 JSON 或 Claude 对话 JSON。",
        ambiguousBranch: "无法确定 ChatGPT 对话的分支。请改为粘贴对话文本。",
        createFailed: "无法创建会话。请检查连接后重试；使用未更改的上下文重试会复用同一请求。",
        contextTooLarge: "继续之前，请将上下文缩短到 24,000 个字符以内。",
        requestTooLarge: "继续之前，请将下一步请求缩短到 8,000 个字符以内。",
      },
    },
    addAll: {
      added_one: "已向 Amble 添加 {{count}} 个对话。",
      added_other: "已向 Amble 添加 {{count}} 个对话。",
      failed_one: "{{count}} 个对话无法添加。",
      failed_other: "{{count}} 个对话无法添加。",
      stop: "停止导入",
      resume: "重试导入",
      states: {
        discovering: "正在查找已保存的对话…",
        adding: "正在添加对话…",
        complete: "可用历史记录已添加",
        stopped: "导入已停止",
        failed: "部分历史记录仍需处理",
      },
      errors: {
        unsupported:
          "此应用不支持在这台电脑上发现已保存的历史记录。其已有的 Amble 对话仍可在 Amble 历史记录中查看。",
        discovery: "无法读取历史记录。请检查这台电脑的连接和应用设置，然后重试。",
        import: "部分对话无法添加。已成功导入的内容已保存；重试可继续处理剩余部分。",
        incomplete: "主机返回了已处理过的对话，无法确认发现已完成。请刷新主机连接后重试。",
      },
    },
    webApps: {
      chatgptUnavailable:
        "ChatGPT 登录不会让 Amble 访问你的网页或应用聊天历史和项目。选择 Codex 可添加这台电脑上的 Codex 会话。",
      claudeUnavailable:
        "Amble 无法通过受支持的个人历史连接自动读取 Claude 网页或应用聊天和项目。选择 Claude Code 可添加这台电脑上的 Claude Code 会话。",
    },
    continuationHint: "选择保存在这台电脑上的会话。继续时将使用其原来的智能体软件和可用账号。",
  },
  workspace: {
    route: {
      loading: "正在加载工作区",
      hostStatus: "主机状态：{{status}}",
      needsHostUpgrade: "更新你的主机以恢复此工作区",
      manageHost: "管理主机",
      recovery: {
        unavailableTitle: "工作区不可用",
        checkFailedTitle: "无法检查工作区",
        archivedTitle: "工作区已归档",
        restoringTitle: "正在恢复工作区",
      },
    },
    fileExplorer: {
      states: {
        unavailable: "工作区不可用",
      },
    },
    setup: {
      waiting: "正在设置工作区...",
      empty: {
        noCommands: "此工作区没有运行设置命令。",
      },
      accessibility: {
        noCommands: "此工作区没有运行设置命令",
        log: "工作区设置日志",
      },
    },
    browser: {
      unavailable: {
        subtitle: "在 Electron 中打开此工作区以使用内置浏览器。",
      },
    },
    terminal: {
      hostDisconnected: "主机未连接",
    },
    tabs: {
      loadingAgentTitle: "正在加载智能体标题",
      fallback: {
        newAgent: "新建智能体",
        tasks: "任务",
      },
      switcher: {
        title: "工作区标签",
      },
      menu: {
        copyAgentId: "复制智能体 ID",
        reloadAgent: "重新加载智能体",
        reloadAgentTooltip: "重新加载智能体以更新技能、MCP 或登录状态。",
        renameAgent: "重命名智能体",
        archiveAgent: "归档智能体",
      },
      actions: {
        newAgent: "新建智能体",
      },
      toasts: {
        reloadingAgent: "正在重新加载智能体...",
        reloadedAgent: "已重新加载智能体",
        failedToReloadAgent: "重新加载智能体失败",
        failedToCloseAgent: "关闭智能体失败",
      },
      confirmations: {
        archiveRunningAgentTitle: "归档正在运行的智能体？",
        archiveRunningAgentMessage: "此智能体仍在运行。归档会停止该智能体并关闭标签。",
        bulk: {
          all: "这会归档 {{agents}} 个智能体，关闭 {{terminals}} 个终端，并关闭 {{tabs}} 个标签。已关闭终端中任何正在运行的进程都会立即停止。",
          agentsAndTerminals:
            "这会归档 {{agents}} 个智能体，并关闭 {{terminals}} 个终端。已关闭终端中任何正在运行的进程都会立即停止。",
          agentsAndTabs: "这会归档 {{agents}} 个智能体，并关闭 {{tabs}} 个标签。",
          agents: "这会归档 {{agents}} 个智能体。",
        },
      },
    },
    header: {
      actions: {
        workspaceActions: "工作区操作",
        workspaceActionsUnhealthy: "工作区操作，有服务异常",
        newAgent: "新建智能体",
        copyPath: "复制工作区路径",
      },
      toasts: {
        workspacePathUnavailable: "工作区路径尚不可用",
        terminalQueued: "正在准备工作区，终端准备好后会打开...",
        workspacePathCopiedLabel: "工作区路径",
      },
    },
    git: {
      actions: {
        push: {
          pending: "正在推送...",
          success: "已推送",
        },
        pullAndPush: {
          label: "拉取并推送",
          pending: "正在拉取并推送...",
          success: "已拉取并推送",
        },
        unavailable: {
          pushNoRemote: "此处无法推送，因为此分支尚未连接到远程仓库",
          pushBehind: "暂时无法推送，因为需要先拉取更新的变更",
          pushNothing: "无法推送，因为没有新的内容可发送",
          pullAndPushNoRemote: "此处无法拉取并推送，因为此分支尚未连接到远程仓库",
          pullAndPushDirty: "有本地变更时无法拉取并推送，请先提交（commit）或贮藏（stash）",
          pullAndPushNoIncoming: "无法拉取并推送，因为没有需要先拉取的传入变更",
          pullAndPushInSync: "无法拉取并推送，因为此分支已同步",
          pullAndPushNothingToPush: "无法拉取并推送，因为拉取之后没有新的内容可发送",
          archiveNotWorktree: "此处无法归档，因为此工作区不是作为 Amble 工作树创建的",
          mergePrMissing: "无法合并 PR，因为还没有拉取请求",
          mergePrDraft: "无法合并 PR，因为拉取请求仍是草稿",
          mergePrMerged: "无法合并 PR，因为拉取请求已合并",
          mergePrClosed: "无法合并 PR，因为拉取请求已关闭",
          mergePrConflicts: "无法合并 PR，因为拉取请求存在冲突",
          pullDirty: "有本地变更时无法拉取（pull），请先提交（commit）或贮藏（stash）",
          mergeDirty: "有本地变更时无法合并（merge），请先提交（commit）或贮藏（stash）",
          updateDirty: "有本地变更时无法更新，请先提交（commit）或贮藏（stash）",
        },
        toasts: {
          failedPush: "推送失败",
          failedPullAndPush: "拉取并推送失败",
        },
        archiveWarning: {
          unpushedCommit: "{{count}} 个未推送的提交",
          unpushedCommits: "{{count}} 个未推送的提交",
        },
      },
      openInEditor: {
        openIn: "在 {{target}} 中打开工作区",
        failedOpen: "打开工作区失败",
      },
      pr: {
        errors: {
          statusLoadFailed: "无法加载拉取请求状态",
          activityLoadFailed: "无法加载拉取请求活动",
        },
      },
    },
  },
  sidebar: {
    host: {
      noHost: "没有主机",
      switchTitle: "切换主机",
    },
    actions: {
      addProject: "添加项目",
    },
    sections: {
      bots: "Bots",
    },
    worktreeSetup: {
      openProjectSettings: "打开项目设置",
    },
    project: {
      actions: {
        menu: "项目操作",
        openSettings: "打开项目设置",
        remove: "移除项目",
      },
      confirmations: {
        removeTitle: "移除项目？",
      },
      toasts: {
        hostDisconnected: "主机未连接",
        removeFailed: "部分工作区移除失败",
        updateHostToRemove: "更新主机以移除项目。",
      },
      empty: {
        description: "添加项目以开始",
      },
    },
    workspace: {
      actions: {
        menu: "工作区操作",
        createWorkspaceFor: "为 {{projectName}} 新建工作区",
        rename: "重命名工作区",
      },
      confirmations: {
        hideTitle: "隐藏工作区？",
      },
      rename: {
        title: "重命名工作区",
      },
      toasts: {
        workspacePathUnavailable: "工作区路径不可用",
        hostDisconnected: "主机未连接",
        hideFailed: "隐藏工作区失败",
      },
    },
  },
  newWorkspace: {
    errors: {
      hostDisconnected: "主机未连接",
    },
  },
  projectPicker: {
    opening: "正在打开项目...",
  },
  agentAutocomplete: {
    searchingWorkspace: "正在搜索工作区...",
  },
  workspaceSetup: {
    title: "创建工作区",
    errors: {
      failedOpenProject: "打开项目失败",
      hostDisconnected: "主机未连接",
      pendingRequired: "没有待处理的工作区设置",
      composerStateRequired: "必须提供工作区设置的输入框状态",
    },
  },
  modelSelector: {
    title: "选择提供商",
    connectedSwitchingKeys: "已保存的密钥",
    addSwitchingConnection: "添加",
    editSwitchingList: "编辑列表",
    addSwitchingKey: "添加密钥",
    addSwitchingAccount: "添加账号",
    addToSwitching: "将 {{key}} 加入自动切换",
    removeFromSwitching: "将 {{key}} 从自动切换中移除",
    switchingAdded: "{{key}} 已加入自动切换",
    switchingRemoved: "{{key}} 已从自动切换中移除",
    switchingEmpty: "未选择任何连接",
    noMoreSwitchingConnections: "此提供商的所有可用连接都已在列表中。",
    createSwitchingConnection: "创建新连接",
    switchingConnectionOwnerOnly: "拥有完全访问权限的用户可在“设置 → 连接”中创建新连接。",
    switchingLimit: "此列表最多可包含 100 个连接。请先移除一个再添加。",
    keySelectionUnavailable: "请更新这台电脑上的 Amble，以便在自动切换中添加或移除连接。",
    keySelectionSaveFailed: "无法保存列表。仍在使用之前的选择。",
    keyOrder: "密钥顺序",
    editKeyOrder: "编辑顺序",
    hideKeyOrder: "完成",
    moveKeyUp: "上移 {{key}}",
    moveKeyDown: "下移 {{key}}",
    keyMoved: "{{key}} 已移到第 {{position}} 位",
    keyOrderSaveFailed: "无法保存密钥顺序。仍在使用之前的顺序。",
    keyOrderUnavailable: "请更新这台电脑上的 Amble 以更改密钥顺序",
    keyOrderDraftScope: "用于此设备上的新对话",
    keyOrderAgentScope: "用于此对话",
    automaticAccountSwitching: "自动切换账号",
    automaticAccountSwitchingHint: "达到使用限额或登录失败后，改用下一个已登录账号",
    automaticConnectionSwitching: "自动切换",
    automaticConnectionSwitchingHint: "达到使用限额或认证失败后，改用下一个账号或 API 密钥",
    automaticConnectionScope: "此提供商的登录账号和 API 密钥",
    automaticAccountScope: "仅限此提供商的登录账号，不包含 API 密钥。",
    noSharedAccountModels: "这些账号没有共同的模型。请选择一个账号以使用其模型。",
    switchingEmptyModels: "添加连接后即可为自动切换选择模型。",
    switchingRemovalHint: "从此列表中移除不会删除已保存的连接。",
    automaticKeysShort: "自动",
    searchSharedModelsPlaceholder: "搜索共用模型...",
    turnOffAutomaticKeys: "仅使用 {{key}}",
    sharedModels: "共用模型",
    noSharedModels:
      "这些密钥没有共同的模型。请从单个密钥中选择模型，或在“连接”中更改已保存的密钥。",
    automaticKeyScope: "仅限已保存的密钥，不包含登录连接。",
  },
  providerCatalog: {
    title: "添加提供商",
    errors: {
      unableToInstall: "无法安装提供商",
    },
  },
  providerSelection: {
    readiness: {
      noProviders: "所选主机上没有可用的提供商",
      noModelAvailable: "所选提供商没有可用模型",
      workspaceDirectoryNotFound: "未找到工作区目录",
      hostDisconnected: "主机未连接",
    },
  },
  pairing: {
    direct: {
      errors: {
        hostRequired: "必须填写主机",
        timedOut: "连接超时。请检查主机/端口和网络。",
        hostNotFound: "未找到主机。请检查主机名后重试。",
        hostUnreachable: "主机不可达。请检查网络和防火墙。",
        unableToConnect: "无法连接。请检查主机/端口，并确认守护进程可达。",
      },
    },
    link: {
      errors: {
        unableToPair: "无法配对主机",
      },
    },
    scan: {
      unableToPair: "无法配对主机",
    },
  },
  rewind: {
    errors: {
      failed: "回退智能体失败",
    },
    scopeWarning: "只能恢复此智能体保存的编辑。命令和其他编辑可能仍会保留。",
    descriptions: {
      conversation: "返回到这条消息。当前文件保持不变。",
      files: "将已跟踪的文件编辑恢复到此时。聊天保持不变。",
      both: "返回到这条消息并恢复已跟踪的文件编辑。",
    },
    review: "审阅更改",
    reviewHint: "决定保留哪些之前，先查看已编辑的文件",
  },
  downloads: {
    hostUnavailable: "下载主机不可用。",
    httpFailed:
      "电脑无法发送该文件（HTTP {{status}}）。请再次尝试下载。（FILE_DOWNLOAD_HTTP_FAILED）",
    open: "打开",
    showInFolder: "在文件夹中显示",
    openFailed: "无法打开已保存的文件。请重试，或在文件夹中显示它。（DOWNLOAD_OPEN_FAILED）",
    revealFailed: "无法显示已保存的文件。请重试。（DOWNLOAD_REVEAL_FAILED）",
    relayWarningTitle: "中继下载尚未设置",
    relayWarningMessage: "请直接连接到这台电脑，然后再次尝试下载。未下载任何文件。",
    directRequired:
      "请直接连接到这台电脑，然后再次尝试下载。中继下载暂不可用。（FILE_DOWNLOAD_DIRECT_REQUIRED）",
    connectionChanged: "电脑连接已更改。请再次尝试下载。（FILE_DOWNLOAD_CONNECTION_CHANGED）",
    saveUnavailable: "此设备无法打开保存或分享面板。（FILE_DOWNLOAD_SAVE_UNAVAILABLE）",
    browserStarted: "下载已发送到您的浏览器",
  },
  subagents: {
    crossHost: {
      loading: "正在加载其他电脑上的智能体…",
    },
    parent: {
      backToParent: "返回父智能体",
      parentAgent: "父智能体",
      openParent: "打开父智能体",
      parent: "父智能体",
    },
  },
  panels: {
    draft: {
      newAgent: "新建智能体",
      creatingAgent: "正在创建智能体",
    },
    file: {
      filePanels: {
        builtin: {
          pdf: "PDF",
        },
      },
      directoryMissing: "未找到工作区目录。",
    },
    diff: {
      directoryMissing: "未找到工作区目录。",
    },
    repository: {
      currentRepository: "当前仓库",
      repositoryViews: "仓库视图",
      fetchRemote: "获取 {{remote}}",
      openRepositoryIn: "在 {{target}} 中打开仓库",
      openIn: "在 {{target}} 中打开",
      noLocalChanges: "没有本地更改",
      selectChangedFile: "选择一个已更改的文件",
      cleanWorktreeHint: "此工作树中没有未提交的更改。请选择下一步操作。",
      reviewFilesHint: "在左侧选择一个文件，查看其工作区和已暂存的更改。",
      reviewBranch: "审查此分支",
      viewRepositoryFiles: "查看仓库中的文件",
      openRepositoryOnGitHub: "在 GitHub 上打开仓库页面",
      viewOnGitHub: "在 GitHub 上查看",
      gitTools: {
        "500": "/500",
        readConnectRequired: "请连接到可访问此工作区的受支持电脑，以读取仓库详情。",
        blameProvenance: "追溯 · {{path}} @ {{oid}}",
        workspaceChangedRetry: "此工作区已更改。请先刷新并确认所选工作区，再重试。",
        repositoryRootRequired: "此工作区必须使用已批准的仓库根目录才能运行原生 Git 工具。",
        fetch: "获取",
        fetch3: "获取…",
        pop: "弹出…",
        push: "推送：",
        thisComputerSAmbleNeedsAnUpdate:
          "这台电脑上的 Amble 需要更新才能使用原生 Git 工具。历史、工作树和拉取请求仍可使用。",
        stash: "stash@",
        replayFixup: "修补（Fixup）",
        replaySquash: "压缩（Squash）",
      },
      label: "GitHub",
      subtitle: "更改、历史、分支、工作树和拉取请求",
      section: "GitHub 视图",
      notGit: "GitHub 控件需要 Git 仓库。文件仍可在资源管理器中使用。",
      history: "历史",
      branches: "分支",
      worktrees: "工作树",
      pullRequest: "拉取请求",
      pullRequest_mr: "合并请求",
      repositoryName: "仓库",
      currentBranch: "当前分支",
      upToDate: "与 {{upstream}} 保持一致",
      selectCommit: "选择一个提交",
      selectCommitHint: "从历史中选择一个提交，查看其更改。",
      loading: "正在加载仓库…",
      retry: "重试",
      refresh: "刷新",
      gitActions: "Git 操作",
      help: {
        action: "帮助",
        title: "Git 帮助",
        back: "返回仓库",
        allTopics: "所有主题",
        search: "搜索 Git 帮助",
        noResults: "没有匹配的主题。请尝试 Git 命令或更短的词语。",
        language: "Git 指南目前为英文。示例用于说明终端命令，不会运行它们。",
        inAmble: "在 Amble 中",
        howTo: "使用方法",
        examples: "终端示例",
        exampleHint: "请替换示例中的路径、分支和提交名称。使用命令前请先阅读步骤。",
        caution: "继续之前",
        manual: "打开 Git 手册",
        related: "相关主题",
        loading: "正在加载 Git 帮助…",
      },
      offline: "电脑已断开连接。显示的是最近一次的仓库数据。",
      statusError: "无法加载仓库状态。请使用“刷新”重试。",
      detachedHead: "分离的 HEAD",
      uncommitted: "未提交的更改",
      syncStatus: "领先 {{upstream}} {{ahead}} 个 · 落后 {{behind}} 个",
      current: "当前",
      historyTitle: "提交历史",
      searchHistory: "按消息、作者或 SHA 搜索提交",
      searchCommits: "搜索提交",
      clearSearch: "清除搜索",
      recent: "最近历史",
      ahead: "领先于基线",
      onBase: "位于基线",
      onBaseBranch: "位于 {{branch}}",
      openCommit: "打开提交",
      changedFiles: "{{count}} 个已更改的文件",
      unpushed: "未推送",
      local: "本地",
      remote: "远程",
      branchSync: "领先远程 {{ahead}} 个 · 落后 {{behind}} 个",
      noCommits: "没有符合此视图的提交。",
      historyLimit: "领先于基线的提交，以及最近 10 个基线提交。",
      historyUnsupported: "请更新电脑以查看提交历史。",
      historyError: "无法加载提交历史。",
      switchBranch: "切换分支",
      searchBranches: "搜索本地和远程分支",
      searchBranchesShort: "搜索分支",
      noBranches: "没有匹配的分支。",
      branchesError: "无法加载分支。",
      branchLimit: "最多显示 200 个匹配项。请搜索以查找其他分支。",
      worktreesTitle: "Amble 工作树",
      worktreesScope: "此项目在这台电脑上已于 Amble 中注册的工作区。",
      worktree: "工作树",
      localCheckout: "本地工作区",
      newWorkspace: "新建",
      open: "打开",
    },
  },
  settings: {
    projectList: {
      hostLoadFailed: "无法从主机 {{hostName}} 加载项目：{{message}}",
    },
    sections: {
      marketplace: "市场",
      watch: "Apple Watch",
      voice: "语音",
    },
    notifications: {
      digest: {
        title: "完成摘要",
        scopeHint: "日常完成的工作会在此设备上合并。您的其他设备保留各自的设置。",
        enabled: {
          label: "合并已完成的工作",
          hint: "将智能体完成的提醒合并为一条摘要。权限请求、失败和终端关注事项始终会立即送达。",
        },
        interval: {
          label: "发送摘要的间隔",
          option: "每 {{minutes}} 分钟",
        },
        summary: {
          title: "{{count}} 项已完成",
          more: "另有 {{count}} 项",
          truncated: "较早的通知已从此摘要中省略。",
        },
      },
    },
    hostSections: {
      extensions: "扩展",
      remoteDesktop: "远程桌面",
    },
    plugins: {
      gallery: {
        community: {
          official: "Amble 官方",
        },
      },
      states: {
        emptyTool: "未安装工具扩展",
        emptyInterface: "未安装界面插件",
      },
      types: {
        all: "全部",
        tool: "工具扩展",
        interface: "界面插件",
        unknown: "插件",
      },
      typeHint: "工具扩展为智能体添加操作。界面插件添加界面和控件。两者都是受信任的代码。",
      filterLabel: "类型",
      discover: {
        title: "发现",
        hint: "浏览扩展和社区插件。列出不会安装或启用代码。",
      },
      details: {
        action: "详情",
        title: "插件详情：{{id}}",
        status: "状态：{{status}}",
        agentTools: "{{count}} 个智能体操作",
        ownerOnly: "智能体操作使用完全访问权限。开发者和仅应用会话仍会被拒绝。",
        trust: "已安装的插件会在这台电脑上运行受信任的代码。",
      },
    },
    voice: {
      hostedSection: "托管语音",
      hostedNoComputer: "连接电脑以查看其托管语音额度。",
      hostedUnknown: "这台电脑未报告托管语音额度。",
      hostedUnlimited: "{{computerName}} 的套餐已包含。",
      hostedRemaining: "{{computerName}} 剩余 {{minutes}} 分钟。",
      hostedExhausted: "{{computerName}} 已没有托管语音时间。",
      permissionRequired: "语音设置需要这台电脑的电脑管理权限。",
      loadError: "无法加载语音设置",
      modeSection: "语音模式",
      dictationSection: "听写",
      thisDeviceSection: "此设备",
      computerSection: "电脑：{{computerName}}",
      computerSectionNone: "电脑",
      needsUpdate: "这台电脑需要更新",
      ownerRequired: "语音设置需要这台电脑的完全访问权限。",
      offlineLastKnown: "电脑已离线。显示的是最近一次的语音设置；请重新连接后再更改。",
      audioSection: "音频",
      audioReady: "此设备可使用音频输出。",
      audioUnavailable: "此窗口无法使用音频输出。",
      dictationRow: "听写",
      dictationRowHint: "使用麦克风按钮向输入框听写。",
      modeLabel: "语音模式",
      modeHint: "在输入框中与空闲的智能体对话。",
      active: "使用中",
      available: "可用",
      unavailable: "不可用",
      deviceNote: "首次开始听写或语音模式时，系统会请求麦克风权限。不会自动启用任何功能。",
      testAudio: "测试音频",
      testAudioHint: "通过此设备的扬声器播放一段短音。",
    },
    general: {
      defaultSend: {
        descriptions: {
          interrupt: "智能体运行时，Enter 会中断。Command/Ctrl+Enter 会排队。",
          steer: "智能体运行时，Enter 会引导当前回合。Command/Ctrl+Enter 会排队。",
          queue: "智能体运行时，Enter 会排队。Command/Ctrl+Enter 会提交。",
        },
        commandEnterDescriptions: {
          interrupt: "智能体运行时，{{modifier}}+Enter 会中断。Enter 会插入换行。",
          steer: "智能体运行时，{{modifier}}+Enter 会引导当前回合。Enter 会插入换行。",
          queue: "智能体运行时，{{modifier}}+Enter 会排队。Enter 会插入换行。",
        },
      },
      preview: {
        title: "预览",
        scope:
          "关闭空闲的预览，并停止 {{computerName}} 上托管的应用。“从不”不会禁用因不活动而自动关闭。",
        local: "局域网空闲时限",
        localHint: "这台电脑和直接连接。默认：2 小时。",
        relay: "中继空闲时限",
        relayHint: "通过中继的连接。默认：30 分钟。",
        compatibility: "查看器兼容性",
        olderViewers:
          "较旧的查看器可能保留各自较短的查看时限。主机清理使用这些设置；现有配对会被保留。",
        never: "从不",
        minutes: "{{count}} 分钟",
        hours_one: "{{count}} 小时",
        hours_other: "{{count}} 小时",
        disconnected: "请连接到 {{computerName}} 以更改其预览时间限制。",
        loading: "正在加载预览时间限制…",
        saving: "正在保存预览时间限制…",
        updateRequired: "请更新 {{computerName}} 上的 Amble，以更改其预览时间限制。",
        ownerRequired: "只有拥有 {{computerName}} 完全访问权限的人才能更改其预览时间限制。",
        saveFailed: "无法保存预览时间限制。请检查电脑连接后重试。PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    diagnostics: {
      errorHistory: {
        title: "错误历史",
        rowTitle: "各设备错误历史",
        rowHint: "来自配对、构建、预览、权限和应用本身的失败",
        emptyHint: "尚未记录任何失败。问题会连同时间和代码显示在这里。",
        open: "查看",
        summary: "在 {{devices}} 台设备上共记录 {{count}} 条",
        latest: "最近一次：{{code}}，时间 {{time}}",
        deviceHint: "{{device}} · {{kind}} · {{count}} 条记录",
        entryMeta: "{{severity}} · {{state}} · {{time}}",
        copied: "错误详情已复制",
        copiedAll: "错误历史已复制",
        copyFailed: "无法复制错误历史",
        copyAll: "复制（已脱敏）",
        clearDeviceLabel: "清除",
        clearDevice: "清除 {{device}} 的错误历史",
        clearAll: "清除错误历史",
        filterAll: "全部",
        filterDevice: "设备",
        filterCode: "代码",
        filterResolution: "状态",
        filterDate: "日期",
        severity: {
          info: "信息",
          warning: "警告",
          error: "错误",
          fatal: "致命",
        },
        resolution: {
          all: "全部",
          open: "未解决",
          retrying: "重试中",
          resolved: "已解决",
          dismissed: "已忽略",
          superseded: "已被取代",
        },
        range: {
          all: "任意时间",
          "24h": "过去 24 小时",
          "7d": "过去 7 天",
          "30d": "过去 30 天",
        },
        action: {
          retry: "重试",
          regrant: "重新授权",
          restart: "重启",
          copy: "复制",
          resolve: "标记为已解决",
          dismiss: "忽略",
          reopen: "重新打开",
        },
        followUpRetry: "重试失败的操作。",
        followUpRegrant: "在“设备与访问”中重新授予访问权限。",
        followUpRestart: "重启失败的应用或服务。",
      },
    },
    about: {
      connectedHosts: "已连接的主机",
      releaseChannel: {
        stable: "稳定版",
      },
    },
    appearance: {
      terminal: {
        title: "终端",
        scope: "此设备上的外观。",
        followCodeFont: "跟随代码字体",
        followCodeSize: "跟随代码字号",
        inherit:
          "字段留空则跟随主题或代码字体。字号：{{minFontSize}}–{{maxFontSize}}。颜色：#RGB 或 #RRGGBB。",
        colors: "终端颜色",
        save: "保存终端外观",
        reset: "重置终端外观",
        importTitle: "导入 Ghostty 外观",
        chooseFile: "选择配置文件",
        pasteOnDevice: "在下方粘贴配置文本，以便在此设备上导入。",
        configText: "Ghostty 配置文本",
        review: "检查导入",
        changes: "将应用的更改",
        noChanges: "未找到受支持的外观设置。",
        unsupported: "第 {{line}} 行：不支持 {{key}}，将被跳过。",
        applyImport: "应用已检查的外观",
        preview: "终端外观预览",
        invalidField:
          "请使用字体系列名称、{{minFontSize}} 到 {{maxFontSize}} 之间的字号，或十六进制颜色。",
        errors: {
          invalidValue: "第 {{line}} 行：外观值无效。请先修正再应用。",
          invalidLine: "第 {{line}} 行：应为 key = value 格式。",
          tooLarge: "配置文本不得超过 64 KiB。",
        },
        status: {
          saved: "终端外观已保存。",
          saveFailed: "无法保存终端外观。您的编辑已保留；请重试。",
          reviewChanged: "配置文本已更改。应用前请再次检查。",
          invalidFields: "保存前请修正标记的外观字段。",
          fileFailed: "无法读取所选文件。请重新选择，或粘贴文本。",
          tooLarge: "配置文本不得超过 64 KiB。",
        },
        fields: {
          fontFamily: "终端字体",
          fontSize: "终端字号",
          background: "背景",
          foreground: "文字",
          cursor: "光标",
          cursorAccent: "光标文字",
          selectionBackground: "选区背景",
          selectionForeground: "选区文字",
          black: "ANSI 0 - 黑色",
          red: "ANSI 1 - 红色",
          green: "ANSI 2 - 绿色",
          yellow: "ANSI 3 - 黄色",
          blue: "ANSI 4 - 蓝色",
          magenta: "ANSI 5 - 品红",
          cyan: "ANSI 6 - 青色",
          white: "ANSI 7 - 白色",
          brightBlack: "ANSI 8 - 亮黑色",
          brightRed: "ANSI 9 - 亮红色",
          brightGreen: "ANSI 10 - 亮绿色",
          brightYellow: "ANSI 11 - 亮黄色",
          brightBlue: "ANSI 12 - 亮蓝色",
          brightMagenta: "ANSI 13 - 亮品红色",
          brightCyan: "ANSI 14 - 亮青色",
          brightWhite: "ANSI 15 - 亮白色",
        },
      },
    },
    shortcuts: {
      sections: {
        agentInput: "智能体输入",
      },
      help: {
        jumpToWorkspace: "跳转到工作区",
        previousWorkspace: "上一个工作区",
        nextWorkspace: "下一个工作区",
        interruptAgent: "中断智能体",
      },
    },
    integrations: {
      commandLine: {
        description: "从终端控制智能体并运行脚本",
      },
      discord: {
        description: "通过链接读取 Discord 服务器消息及附近的讨论",
        tokenLabel: "Bot 令牌",
        tokenHint:
          "创建 Discord Bot，启用 Message Content intent，并以 View Channel 和 Read Message History 权限安装。粘贴其 Bot 令牌。保存只会存储令牌；读取链接时才会检查访问权限。",
      },
      linear: {
        description: "让智能体读取已关联的 Linear 议题及其评论。与“任务”连接相互独立。",
        tokenLabel: "个人 API 密钥",
        tokenHint:
          "在 Linear 设置 → Security & access 中创建个人 API 密钥，并为所需团队授予读取权限。保存只会存储密钥；读取链接时才会检查访问权限。",
      },
      github: {
        description: "从你分享的链接读取 GitHub 议题和拉取请求中的讨论。",
        tokenLabel: "个人访问令牌",
        tokenHint:
          "为所需的仓库使用细粒度令牌，并将议题（Issues）和拉取请求权限设为只读。若要让 Bot 在你逐条批准后创建议题并发表评论，请将 Issues 设为读写。可能需要组织批准。此连接与 GitHub CLI 登录相互独立。",
      },
      notion: {
        description: "从你分享的链接读取 Notion 项目简报和参考页面。",
        tokenLabel: "内部连接令牌",
        tokenHint:
          "创建一个启用 Read content 的 Notion 内部连接，然后通过页面的 Connections 菜单将其添加到每个页面。在此粘贴其令牌；只有已共享的页面可以读取。",
      },
      connection: {
        setupGuide: "设置指南",
        openSetupGuide: "打开 {{provider}} 设置指南",
        saved: "凭据已保存",
      },
    },
    host: {
      appearance: {
        icon: {
          options: {
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
          },
        },
      },
      notFound: "未找到主机",
      pairDevices: {
        rowHint: "扫描二维码或复制链接，将手机连接到此主机",
      },
      skills: {
        library: {
          needsHermes: "需要安装 Hermes 智能体。",
        },
        catalog: {
          detailMeta: "{{source}} · {{providers}}",
        },
        chooseEmpty: "此主机未内置技能。",
        uninstallMessage: "会从此主机上的 ~/.agents、~/.claude、~/.codex 移除所有 Amble 编排技能。",
        removeMessage:
          "将从此主机上的 ~/.agents、~/.claude、~/.codex 和 ~/.gemini/config 中删除 {{skills}}。你在这些技能文件夹里添加的内容也会一并删除。",
      },
      orchestration: {
        unavailable: "连接到此主机以管理编排",
        enableTools: {
          hint: "智能体将能够管理工作树、智能体和计划",
        },
        systemPrompt: {
          title: "系统提示词",
          hint: "为所有智能体添加系统提示词",
        },
      },
      agents: {
        unavailable: "连接到此主机以管理智能体",
        idleRuntimeCleanup: {
          title: "释放空闲智能体",
          info: "停止智能体进程，但保留对话。发送消息即可继续。\n\n进行中的工作、待处理的通知和提供商安全检查会阻止清理。",
        },
      },
      workspaces: {
        unavailable: "连接到此主机以管理工作区",
      },
      agentProfiles: {
        sectionTitle: "智能体配置",
        unavailable: "连接到此主机以管理智能体配置",
        unsupported: "此主机运行的 Daemon 尚不支持智能体配置",
        emptyState: "还没有配置。添加一个，即可使用已保存的提供商和模型启动智能体。",
        addProfileTitle: "添加智能体配置",
        editProfileTitle: "编辑智能体配置",
        providerPlaceholder: "选择一个提供商",
        noProviders: "此主机上没有可用的提供商",
        noModels: "此提供商没有可选择的模型",
        noModes: "此提供商没有可选择的模式",
        noThinkingOptions: "此模型没有思考级别",
        notesHint: "告诉智能体何时选择此配置",
      },
      daemon: {
        rename: {
          title: "重命名主机",
          placeholder: "我的主机",
        },
        restart: {
          confirmMessage: "这会重启 Daemon。其上运行的智能体会继续运行；应用会自动重新连接。",
          unavailableTitle: "主机不可用",
          unavailableMessage: "此主机尚未连接。请等待它上线后再重启。",
          offlineTitle: "主机离线",
          offlineMessage: "此主机已离线。Amble 会自动重连，请等它恢复在线后再重启。",
          requestFailedMessage: "发送重启请求失败。Amble 会自动重连，请在主机显示在线后重试。",
        },
        update: {
          desktopManagedHint: "此 Daemon 由 Amble Desktop 管理。请在主机上更新 Amble Desktop。",
        },
        remove: {
          title: "移除主机",
          hint: "从此设备移除此主机及其已保存的连接",
          localConfirmMessage:
            "这会移除 localhost 连接、关闭内置 Daemon 管理，并停止托管的 Daemon。远程主机会保持连接。",
          errorMessage: "无法移除主机",
        },
      },
      modelOrchestration: {
        crossHost: {
          approvalRequired: "需要访问权限",
          coordinatorBadge: "协调者",
          workspaceOn: "{{host}} 上的工作区",
        },
        saveError: "无法保存编排设置",
        sectionTitle: "模型编排",
        description: "由一个模型负责规划，并将部分工作交给你选择的其他模型。",
        loading: "正在加载编排设置...",
        enableHint: "编排者会将工作委派给所选的子智能体模型",
        orchestratorTitle: "编排者模型",
        orchestratorHint: "规划工作并决定交接哪些内容。",
        subAgentsTitle: "子智能体模型",
        noProviders: "连接一个提供商以选择模型",
        modelUnavailable: "提供商目录中没有 {{model}}",
        clear: "清除",
        clearOrchestrator: "清除编排者模型",
        removeSubAgent: "移除子智能体 {{model}}",
      },
      remoteDesktop: {
        apps: {
          browseTitle: "浏览应用",
          browseSearch: "搜索应用...",
          browseLoading: "正在此主机上查找应用...",
          browseEmpty: "在此主机上未找到已安装的应用。",
          browseNoMatches: "没有与搜索匹配的应用。",
          browseUnsupported: "此主机不支持浏览应用。",
          browseError: "无法列出此主机上的应用。",
          browseRetry: "重试",
          title: "可串流的应用",
          projectsLabel: "项目",
          projectsHint: "此应用在项目预览中出现的位置。串流访问权限保持不变。",
          allProjects: "所有项目",
          selectedProjects: "所选项目",
          searchProjects: "搜索项目",
          noProjects: "这台电脑上没有匹配的项目。",
          chooseProject: "请至少选择一个项目，或选择“所有项目”。",
          unavailableProjectName: "不可用的项目",
          unavailableProjectHint: "已保存的 ID {{id}}。取消勾选即可移除。",
          clearProjectSearch: "清除项目搜索",
          selectedCount_one: "已选择 {{count}} 个",
          selectedCount_other: "已选择 {{count}} 个",
          scopeLabel: "项目：{{scope}}",
          scopeOtherProjects: "仅其他项目",
          scopeMore_one: "另外 {{count}} 个",
          scopeMore_other: "另外 {{count}} 个",
          scopeUnavailable_one: "{{count}} 个不可用的项目",
          scopeUnavailable_other: "{{count}} 个不可用的项目",
          empty: "还没有可串流的应用。添加一个应用即可串流。",
          edit: "编辑",
          addTitle: "添加可串流的应用",
          editTitle: "编辑可串流的应用",
          kindLabel: "类型",
          targetLabel: "目标",
          targetHintUnity: "主机上的应用包、启动器或可执行文件",
          targetHintFile: "主机上的文件或命令目标",
          browseAction: "浏览应用",
          labelLabel: "标签",
          save: "保存",
          removeTitle: "移除可串流的应用？",
          removeMessage: "移除“{{name}}”？",
          removeConfirm: "移除",
          unavailableProject: "不可用的项目（{{id}}）",
        },
        unavailableOffline: "连接到此主机以管理远程桌面",
        errors: {
          saveTitle: "无法保存远程桌面设置",
          connectionBusy:
            "与这台电脑的连接在更改保存前被重置。未做任何更改。请稍等片刻后重试。支持代码：{{code}}",
        },
      },
      wake: {
        title: "唤醒这台电脑",
        allow: "允许远程唤醒",
        sameNetwork: "必须在同一本地网络中",
        legacy:
          "尚未保存访问级别规则。现有的按设备唤醒权限仍然有效。更改任一控件都会用这条适用于整台电脑的规则替换它们。",
        loading: "正在加载唤醒设置…",
        unavailable: "唤醒设置不可用。请重新连接后重试。",
        offline: "这台电脑已离线。请重新连接以更改其唤醒设置。",
        ownerOnly: "只有拥有完全访问权限的人才能更改唤醒设置。",
        saveFailed: "无法保存唤醒设置。请重新连接后重试。（{{code}}）",
        description: "使用同一本地网络中的另一台设备。",
        setup: "唤醒设置",
        setupRequired: "允许此设备唤醒 {{computer}}。",
        setupConnect: "1. 在每台设备上登录。在电脑处于唤醒状态时连接。",
        setupPermission: "2. 在“设置 → 概览”中，由拥有完全访问权限的人开启“允许远程唤醒”。",
        setupLegacyPermission:
          "2. 更新这台电脑上的 Amble，然后由拥有完全访问权限的人在“设置 → 概览”中开启“允许远程唤醒”。",
        setupHardware: "3. 在电脑的固件和网络适配器设置中启用 Wake-on-LAN。",
        setupRemembered: "设置在应用重启后依然有效。退出登录或移除账号会将其清除。",
        setupSleeping: "处于睡眠状态的电脑无需检查登录状态。",
      },
    },
    providers: {
      addProvider: "添加提供商",
      providerDetails: "{{name}} 提供商详情",
      unavailable: "连接到此主机以查看提供商",
      addErrorTitle: "无法添加提供商",
      updateErrorTitle: "无法更新提供商",
      models: {
        one: "1 个模型",
        many: "{{count}} 个模型",
        addModel: "添加模型",
        addCustomTitle: "添加自定义模型",
        failedToSave: "保存模型失败",
        noSearchMatches: "没有匹配搜索的模型",
        noneDetected: "未检测到模型",
      },
    },
    project: {
      noEditableTarget: "此项目无法在此主机上编辑。",
      edit: {
        title: "编辑项目",
        nameLabel: "项目名称",
        savedToast: "项目已更新",
      },
      readFailures: {
        missingTitle: "此主机没有这个项目",
        missingSingleHost: "所选主机没有这个项目的记录。",
        transportFallback: "主机没有响应。",
      },
      worktree: {
        info: "为此项目创建或清理工作树时运行的命令",
      },
      scripts: {
        info: "可从此项目中任意智能体启动的长期服务和一次性命令",
      },
      metadata: {
        info: "注入到 Amble 用来生成元数据的 AI 提示词中的项目专属指令，可用于强制执行团队约定，例如分支命名、提交风格或拉取请求格式",
      },
      actions: {
        saved: "项目已保存",
      },
    },
    aiAgents: {
      connections: {
        openRouterRouting: {
          title: "OpenRouter 路由",
          hint: "随此密钥保存的可选提供商偏好和按模型固定设置。仅应用于 OpenRouter 请求。",
          sortBy: "排序方式",
          default: "默认",
          price: "价格",
          throughput: "吞吐量",
          latency: "延迟",
          partition: "分区",
          model: "按模型",
          none: "不分区",
          only: "仅使用这些提供商",
          listHint: "每行一个提供商标识，或用逗号分隔。",
          ignore: "忽略这些提供商",
          order: "提供商顺序",
          requireParameters: "要求提供商支持参数",
          require: "要求",
          doNotRequire: "不要求",
          dataCollection: "数据收集",
          allow: "允许",
          deny: "拒绝",
          allowFallbacks: "允许回退",
          doNotAllow: "不允许",
          modelOverrides: "按模型覆盖（可选）",
          modelOverridesHint:
            "每行一个模型：model-id: only=provider; sort=price; data_collection=deny。",
        },
      },
      tools: {
        row: {
          toolFilter: "工具：{{filter}}",
          toolFilterInclude: "仅 {{tools}}",
          toolFilterExclude: "排除 {{tools}}",
        },
        field: {
          toolFilterInclude: "仅包含这些工具（可选）",
          toolFilterExclude: "排除这些工具（可选）",
          toolFilterHint:
            "每行一个工具名称或通配模式，最多 64 个。使用 * 作为通配符，例如 search_*。",
          toolFilterExcludeHint: "即使匹配包含列表，被排除的工具也仍保持隐藏。",
          toolFilterPlaceholder: "search_*\nread_file",
          namePlaceholder: "github",
          commandPlaceholder: "npx",
          url: "URL",
          urlPlaceholder: "https://mcp.example.com/mcp",
          http: "HTTP",
          sse: "SSE",
        },
        launchDiff: {
          title: "这会改变下次启动时的连接方式",
          hint: "已保存的服务器和正在运行的智能体会保持当前连接，直到下次启动。",
          transport: "连接类型：{{before}} -> {{after}}",
          command: "命令：{{before}} -> {{after}}",
          url: "服务器 URL：{{before}} -> {{after}}",
          alwaysLoad: "始终加载：{{before}} -> {{after}}",
          toolFilter: "工具过滤：{{before}} -> {{after}}",
          secret: "{{action}} {{field}}：{{name}}",
        },
        validation: {
          toolFilterInvalid:
            "每行使用一个简短的工具名称或通配模式，最多 64 行，每行最多 100 个字符，且不含空格。",
        },
        paste: {
          placeholder:
            '{\n  "mcpServers": {\n    "github": { "command": "npx", "args": ["-y", "server-github"] }\n  }\n}',
        },
      },
    },
    containers: {
      details: {
        cpu: "CPU",
      },
      tools: {
        title: "{{name}} 工具",
        logs: "日志",
        inspect: "检查",
        exec: "运行命令",
        files: "浏览文件",
        refresh: "刷新",
        run: "运行",
        list: "列出",
        read: "读取文件",
        command: "命令",
        commandPlaceholder: "输入 shell 命令",
        path: "容器路径",
        loading: "正在加载…",
        empty: "没有输出。",
        error: "容器工具失败。请检查容器状态后重试。",
        truncated: "输出已缩短，以保持此视图流畅。",
      },
      form: {
        namePlaceholder: "amble-tmp-…",
      },
    },
    ambleTools: {
      computerUse: {
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notepad\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
      },
    },
  },
  publicLinks: {
    notMountedCode: "PUBLIC_LINK_NOT_MOUNTED",
  },
  sessions: {
    matchUser: "用户消息",
    matchAssistant: "助手回复",
    contentSearchPartial: "{{host}}：搜索已保存的消息快照。部分历史记录可能缺失。",
    contentSearchUnavailable: "{{host}}：仅搜索名称、标题和分支。",
    contentSearchLimited: "{{host}}：消息搜索已达上限。请缩小搜索范围。",
  },
  openProject: {
    tiles: {
      addProject: {
        title: "添加项目",
      },
    },
  },
  watchCompanion: {
    title: "Apple Watch",
  },
  voicePreview: {
    testMessage: {
      counter: "{{length}} / {{max}}",
    },
  },
  builtInTools: {
    computer: {
      cpu: "CPU",
    },
  },
  worktreeDirectory: {
    placeholder: "../{repo}-worktrees/{branch}",
  },
  worktreeRetention: {
    title: "工作树",
    autoCleanup: {
      title: "自动删除旧工作树",
      hint: "创建新工作树时，Amble 会移除超出上限且可以安全移除的最旧工作树。",
      confirmTitle: "自动删除旧工作树？",
      confirmMessage:
        "Amble 会在不再询问的情况下删除超出上限的最旧工作树。含有聊天、未提交或未推送的工作，或被忽略文件的工作树会被保留。",
      confirmAction: "开启",
    },
    keepCount: {
      title: "保留的工作树数量",
      hint: "与进行中聊天关联的工作树也计入此上限，但 Amble 会保留它们。",
      invalid: "请输入 1 或更大的整数。",
      save: "保存",
    },
    saveFailed: "无法保存。请重试。",
    list: {
      title: "受管理的工作树",
      refresh: "刷新",
      refreshing: "正在刷新...",
      empty: "还没有工作树",
      loadFailed: "无法加载工作树。请重试。",
      noChat: "无聊天",
      chat: "聊天：{{title}}",
      lastUsed: "上次使用 {{time}}",
      lastUsedUnknown: "上次使用时间未知",
      size: "大小 {{size}}",
      liveChat: "正被进行中的聊天使用",
    },
    remove: {
      action: "移除",
      removing: "正在移除...",
      accessibilityLabel: "移除工作树 {{name}}",
      confirmTitle: "移除工作树？",
      confirmMessage: "Amble 将从这台电脑上删除工作树 {{name}}。",
      failed: "无法移除工作树。",
    },
  },
  cloudUsage: {
    gib: "{{used}} GiB",
  },
  desktopKeyBar: {
    tab: "Tab 键",
    enter: "Enter 键",
    ctrl: "Ctrl 键",
    alt: "Alt 键",
    shift: "Shift 键",
    meta: "Meta 键",
  },
  remoteDesktopSession: {
    viewer: {
      audioBlocked: "此设备已阻止音频播放。请选择“播放主机音频”重试。",
    },
    stats: {
      kbps: "{{value}} kbps",
    },
  },
  helpCenter: {
    articles: {
      overview: {
        title: "Amble 如何工作",
        text: "Amble 将项目工作、AI 对话和实时应用连接在一起。电脑托管文件和进程；已连接的设备显示其所有者允许你使用的工作。",
        steps: {
          "0": "从“项目”开始。选择一台电脑，再选择项目或共享应用。打开或更改工作前，请先核对电脑名称。",
          "1": "打开一个工作区，将对话及其辅助视图放在一起。在桌面端，应用和对话可以并排显示；紧凑布局则提供在两者之间切换的方式。",
          "2": "请智能体做出更改、使用终端或启动应用预览。这些是彼此独立的操作：打开项目或阅读帮助不会启动智能体或应用。",
          "3": "在分享邀请或发布版本之前，请先检查结果。仅有进程在运行并不能证明应用可以正常工作。",
        },
        recovery:
          "初次使用 Amble？请打开下方的可选引导。你可以随时关闭它并回到工作中；明确的设置选择由各自现有的设置处理。",
      },
      navigation: {
        title: "了解 Amble 的各个位置",
        text: "“项目”是项目和共享应用的主页。“动态”显示需要你处理的工作，“设置”则将此设备与每台已连接的电脑分开。",
        steps: {
          "0": "使用“项目”中的搜索和筛选来查找工作。如果找不到某项内容，请先检查电脑筛选、“项目”标题栏中的“已归档”以及已归档的工作，再考虑新建副本。",
          "1": "打开工作区的对话、应用或辅助标签页。使用标题栏和工作区菜单来访问预览、脚本、共享应用及其他操作。",
          "2": "在手机上，侧边栏悬浮在底部，包含“首页”、Bots 和“更多”。“更多”会打开搜索、设置、帮助以及栏中未显示的其他页面。",
          "3": "使用 ? 菜单可访问“帮助与支持”、发布说明、诊断信息和 GitHub。你加入的共享聊天在进行期间会显示在侧边栏的“已共享”下。",
        },
        recovery:
          "切换视图不会停止其中的工作。若要结束，请使用应用、智能体或终端自身的“停止”操作。",
      },
      interface: {
        title: "更改外观和布局",
        text: "“设置 > 外观”可更改 Amble 在此设备上的显示方式：主题、字体、文字大小、内容宽度以及状态标签的位置。",
        steps: {
          "0": "打开“设置 > 外观”，选择主题，例如“浅色”“深色”“跟随系统”或某个命名主题。",
          "1": "调整界面、内容和代码的字体与大小。保留之前，请先用预览检查阅读大小。",
          "2": "在“布局”中更改内容宽度，并选择标签显示在消息框上方还是聊天顶部。",
        },
        recovery:
          "外观只会更改此设备。缺失的控件或需要已连接电脑的控件将保持不可用；请连接电脑或检查其设置。",
      },
      account: {
        title: "我需要 Amble 账户吗？",
        text: "本地工作和现有的直连电脑连接无需 Amble 账户即可使用。Amble 账户与 AI 提供商账户的用途不同。",
        steps: {
          "0": "全新安装后，请使用可用的登录选项，或选择“不使用账户继续”。你之后可以回到账户设置。",
          "1": "在“设置 > 账户”中管理你的 Amble 账户。通过邮箱登录后，选择要配对的电脑，然后使用“配对并继续”，或选择“不新建配对并继续”。",
          "2": "在所选电脑的“AI 与智能体”设置中，设置编码提供商的登录或密钥。登录 Amble 并不会登录所有 AI 提供商。",
        },
        recovery:
          "依赖账户的服务可能有各自的登录和套餐要求。如果账户服务不可用，请使用受支持的本地工作，并按该服务显示的恢复方式处理。",
      },
      walkthrough: {
        title: "打开设置引导",
        text: "设置引导是针对这台电脑的全窗口指南，涵盖外观、设备名称、提供商、项目、编排、插件以及桌面端的智能手机配对。",
        steps: {
          "0": "在全新的桌面安装中，没有项目时设置可能会自动打开。可通过“帮助与支持 > 可选引导”或“设置 > 支持 > 关于 > 打开指南”重新打开。",
          "1": "根据提示为此设备或电脑命名，或选择“保留当前名称”。其他设备连接时会看到这个名称。",
          "2": "使用“继续”逐步前进，或选择“跳过设置”将其关闭。在桌面端，可打开步骤计数器跳转到任意步骤。",
          "3": "在最后一步选择“完成”，或用关闭按钮关闭设置。已保存的选择会保留，跳过设置不会撤销它们。",
        },
        recovery:
          "如果设置无法加载，请使用“重试”或将其关闭。跳过设置不会更改你已保存的连接和项目，你之后可以从“帮助”或“关于”重新打开。",
      },
      phone: {
        title: "在手机上使用 Amble",
        text: "手机应用会连接你的电脑，并增加仅限手机的控件。其侧边栏悬浮在底部，包含“首页”、Bots 和“更多”。",
        steps: {
          "0": "打开“首页”或 Bots，在电脑和智能体之间切换。使用“更多”进行搜索、设置、帮助，以及访问悬浮栏中未显示的页面。",
          "1": "使用相机扫描配对二维码或附加照片。引用一条消息即可回复它，并可在提供时复制聊天中的图片。",
          "2": "打开“设置 > 此设备 > 通用”，开启“应用锁”，离开一分钟后需要 Face ID、指纹或密码才能进入。",
          "3": "在受支持的手机上，添加 Amble 小组件以使用快捷方式，并通过实时活动在锁屏或灵动岛上跟踪智能体的回复。",
        },
        recovery:
          "如果手机无法连接，请检查电脑上是否正在运行 Amble、两台设备是否都能联网，以及配对是否仍被允许。重新登录无法恢复所有者已撤销的访问权限。",
      },
      desktop: {
        title: "在托盘中使用桌面应用",
        text: "在桌面端，Amble 可在窗口关闭后继续运行，并可在任何应用中提供“快速提问”。",
        steps: {
          "0": "在所选电脑的“设置”中，开启“窗口关闭后继续运行”。Amble 会保留在托盘或菜单栏中，因此通知仍会送达；请从其图标退出。",
          "1": "在同一桌面设置中设置或更改“快速提问”快捷键。在任何位置按下它即可提问；按 Enter 提问，按 Esc 关闭输入框。",
          "2": "从托盘或菜单栏图标重新打开 Amble。你移动过的窗口会在原位置重新打开。",
        },
        recovery:
          "如果“快速提问”无法打开，可能是其他应用占用了该快捷键；请在设置中选择另一个。如果托盘图标缺失，请检查是否关闭了“保持 Amble 运行”。",
      },
      connect: {
        title: "连接电脑",
        text: "请连接拥有你要使用的项目或应用的那台电脑。已保存的电脑条目与当前可用的连接是两回事。",
        steps: {
          "0": "在“项目”中选择“连接”或“添加电脑”。选择此设备和该电脑都支持的连接方式。",
          "1": "本地网络和 Tailscale 连接在免费版中可用。通过 Amble 托管中继连接需要 Premium 或更高版本。",
          "2": "按该连接方式的配对、地址或邀请流程操作。在接受配对或访问请求之前，请确认是目标电脑。",
          "3": "连接后，选择一个被允许的项目或共享应用。仅配对并不会授予项目编辑、终端或整个桌面的控制权限。",
        },
        recovery:
          "如果电脑离线，请在那台电脑上打开 Amble，并检查其连接设置和网络。排查期间请保留已保存的连接；临时断开无需将其删除。",
      },
      "connection-methods": {
        title: "选择连接方式",
        text: "“连接”流程会提供你的设备和所选电脑支持的方式。本地网络和 Tailscale 在免费版中可用；Amble 托管中继仅限付费版。",
        steps: {
          "0": "对于附近的电脑，请使用本地网络发现或其直连地址。两台设备需要处于可互相访问的网络中。",
          "1": "对于邀请，请打开链接或扫描二维码并确认电脑。邀请只授予其所有者所述的访问权限。",
          "2": "若要通过 Amble 托管中继连接远程电脑，该电脑需要 Premium 或更高版本，并且必须已登录其账户。在免费版中，请使用本地网络、Tailscale 或你自己的连接。",
          "3": "仅在提供选项且你清楚目标位置时，才使用高级的套接字、管道或 SSH 选项。这些只是连接方式，不是权限授予。",
        },
        recovery:
          "不受支持的发现方式与未找到任何电脑的搜索是两回事。请检查套餐、网络和电脑的能力，然后选择另一种受支持的方式。",
      },
      reconnect: {
        title: "重新连接离线电脑",
        text: "离线的电脑无法提供最新的项目数据、应用视频或智能体回复。已保存的条目可能仍显示其最后已知的信息。",
        steps: {
          "0": "在“项目”或所选电脑的“设置 > 概览”中，检查电脑名称和连接状态。",
          "1": "确保电脑上正在运行 Amble，且两端都能联网。如果电脑在同一本地网络中处于睡眠状态，在那里开启“允许远程唤醒”后即可唤醒它。",
          "2": "在电脑上，请拥有“完全访问”权限的人打开“设置 > 概览”并开启“允许远程唤醒”。它仅在同一本地网络中有效，且两端都需登录 Amble 账户。",
          "3": "如果网络、地址或中继路径发生了变化，请检查已保存的连接。在新建配对之前，请先使用错误提示中的重试或连接指引。",
          "4": "重新连接后，刷新受影响的视图并确认其状态。连接恢复并不能证明已停止的预览或失败的任务已重新启动。",
        },
        recovery:
          "如果访问权限已被撤销，重新连接无法恢复它。请向电脑或应用的所有者申请新的访问权限。中继连接还要求该电脑使用付费套餐。",
      },
      "remote-wake": {
        title: "唤醒休眠的电脑",
        text: "“允许远程唤醒”可让同一本地网络中的设备唤醒休眠的电脑。在拥有“完全访问”权限的人开启之前，它处于关闭状态。",
        steps: {
          "0": "在电脑上，打开“设置 > 概览”并开启“允许远程唤醒”。该电脑必须已登录 Amble 账户。",
          "1": "发起唤醒的设备需与电脑在同一本地网络中，并登录同一个 Amble 账户。唤醒不适用于互联网或其他网络。",
          "2": "在“项目”中选择已保存的电脑并选择“唤醒”，然后等待其重新连接。已发出唤醒数据包并不代表电脑已经唤醒。",
        },
        recovery:
          "如果唤醒失败，请检查电脑是否已通电且网络适配器已启用，或手动唤醒后重新连接。你可能需要更新电脑上的 Amble，才会显示“允许远程唤醒”。",
      },
      viewer: {
        title: "“仅应用”查看者可以做什么？",
        text: "“仅应用”访问允许你使用明确共享的应用。它不提供源文件、智能体、终端、主机设置或整个桌面的访问权限。",
        steps: {
          "0": "从“项目”中打开共享应用，或兑换所有者的“共享应用”邀请。",
          "1": "使用应用提供的输入和导航控件。“仅应用”访问不包括源文件、智能体、终端、主机设置或整个桌面的访问权限。",
          "2": "如果你需要编辑项目或使用智能体聊天，请向电脑所有者申请该项目的开发访问权限。",
        },
        recovery:
          "如果应用消失或访问被拒绝，请让其所有者检查共享和预览的可用性。更改界面或再次配对都不会扩大“仅应用”的授权。",
      },
      access: {
        title: "了解所有者、开发者和应用访问权限",
        text: "连接、配对和授权是各自独立的。访问决定由电脑所有，包括设备可以使用哪些项目和共享应用。",
        steps: {
          "0": "确认你已连接到目标电脑，并在使用目标项目或共享应用。",
          "1": "进行开发工作时，请让所有者为指定项目授予所需的访问权限。被允许的项目并不代表授权访问电脑上的所有文件夹。",
          "2": "请在现有的共享和受信任设备控件中管理邀请和设备访问。创建或接受邀请之前，请确认其范围。",
          "3": "移除访问权限时，请使用授权所有者的撤销操作。撤销会结束受影响的会话；这与在你的设备上直接关闭视图不同。",
        },
        recovery:
          "如果操作被拒绝，请让所有者检查所需的授权。切勿将令牌或私密的邀请详情粘贴到公开的问题中。",
      },
      project: {
        title: "选择或添加项目",
        text: "项目标识特定电脑上的源代码和应用。工作区是在该项目中工作的地方。",
        steps: {
          "0": "在“项目”中，选择电脑和你被允许使用的项目。编辑之前请核对这两个名称。",
          "1": "选择“添加项目”，使用该电脑提供的文件夹、克隆或导入方式。选择目标位置，并在确认之前完成验证。",
          "2": "打开项目，选择现有的工作区，或新建一个。现有项目、文件夹和工作区是各自独立的选择。",
        },
        recovery:
          "如果项目缺失，请检查电脑和“项目”筛选、已归档的工作以及连接状态。如果缺少权限，请联系电脑所有者，而不要将文件移到已批准项目之外。",
      },
      workspace: {
        title: "使用对话和工作区辅助视图",
        text: "工作区将其对话和辅助视图放在一起。其项目、电脑和工作树决定了操作会影响哪些文件和进程。",
        steps: {
          "0": "从“项目”打开工作区。在请求更改之前，请检查其电脑、项目以及分支或工作树的上下文。",
          "1": "使用工作区现有的标签页或工具菜单来打开“文件”“更改”、终端、预览或可用的插件面板。",
          "2": "在宽屏上，可将辅助视图排列在对话旁边。在紧凑屏幕上，请切换视图，并使用其返回控件回到原处。",
          "3": "关闭或停止任何内容之前，请区分对话窗格与其正在运行的智能体，以及终端标签页与其进程。有工作正在进行时，请按显示的确认提示操作。",
        },
        recovery:
          "如果某个视图属于另一台电脑或另一个工作区，请先回到目标工作区再继续。不要把仍然可见的旧视图当作刚加载的数据。",
      },
      "workspace-start": {
        title: "从聊天、预览或终端开始",
        text: "“新建”屏幕将选择启动模式与启动本身分开。选择模式或终端配置不会发送消息或启动进程。",
        steps: {
          "0": "在“新建”屏幕上选择目标电脑和项目，然后打开启动选择器。",
          "1": "选择“聊天”以使用输入框，选择“预览”以使用预览启动操作，或选择“终端”条目以使用默认终端或已配置的 CLI 配置。",
          "2": "若要更改终端配置，请选择“终端”部分底部的“管理配置”。配置属于所选电脑。",
          "3": "检查所选目标，并使用该模式明确的主要操作。设置和权限错误仍由该操作现有的负责方处理。",
        },
        recovery:
          "如果某个模式不可用，请检查所选主机的能力和所需设置。解决配置问题时，请保留未完成的输入框草稿。",
      },
      archive: {
        title: "关闭或归档工作",
        text: "关闭窗格、归档工作和删除项目文件的效果各不相同。请使用与你想停止或移除的内容相匹配的操作。",
        steps: {
          "0": "想要更改布局时，使用“关闭”来移除已打开的对话窗格。进行中的智能体工作及其草稿仍归原来的负责方所有。",
          "1": "从工作区或受管子项的菜单中使用“归档”，将其移出活动列表。接受之前，请按提示完成正在运行的智能体确认。",
          "2": "从“项目”中打开已归档的工作以找到保留的内容。如果没有立即看到，请检查电脑和筛选条件是否正确。",
        },
        recovery:
          "请仔细阅读具有破坏性的确认提示。归档不是 Git 合并，不是文件系统备份，也不代表允许删除分支或项目目录。",
      },
      "project-tasks": {
        title: "添加项目自带的脚本和任务",
        text: "项目设置可以列出项目中发现的任务，例如 package 脚本、Make、Just 或 Task 条目，这样你无需输入命令即可将它们添加为脚本。",
        steps: {
          "0": "打开项目的“项目设置”并找到“脚本”。选择“添加”以查看项目中发现的任务和脚本，然后选择所需的一项。",
          "1": "检查命令和名称，选择是否将其作为服务运行，然后保存项目设置。",
          "2": "从工作区标题栏的“脚本”菜单运行已保存的脚本。服务可显示本地链接；普通脚本会在终端中输出。",
        },
        recovery:
          "如果任务缺失，请检查项目文件夹中是否有可识别的任务文件，然后刷新。在文件中发现的任务，只有在你添加并启动后才会运行。",
      },
      chat: {
        title: "请智能体做出更改",
        text: "所选电脑运行编码智能体，并提供可用的提供商和模型。提示可能会将选定的项目内容分享给该提供商。",
        steps: {
          "0": "打开目标项目的对话。描述你想要的结果、相关上下文和任何约束。",
          "1": "选择一个可用的智能体、模型和任务模式。请在所选电脑的“设置 > AI 与智能体”中配置缺少的提供商。",
          "2": "检查附件和项目上下文，然后明确发送。智能体忙碌时发送的消息可在队列中等待；拖动排队的消息可重新排序。",
          "3": "阅读最终回复，检查更改的文件并试用应用。公式会显示在聊天和 Markdown 中，发送的图片会出现在你的各台设备上，而完成一轮对话并不等于测试通过。",
        },
        recovery:
          "如果请求失败，请保留对话和诊断详情。重试之前，请检查提供商就绪情况、模型可用性、连接和配额。聊天历史会先从电脑保存的副本加载。",
      },
      "queued-messages": {
        title: "排队和重新排序消息",
        text: "智能体忙碌时，你可以将消息发送到队列。排队的消息保存在电脑上，因此重新加载后仍会保留，并显示在你的其他设备上。",
        steps: {
          "0": "在智能体工作时发送消息，并在被询问时选择排队。它会在消息区域中等待，直到这一轮结束。",
          "1": "拖动排队的消息可更改顺序，或打开其菜单来编辑、立即发送或取消。更改会应用到电脑上，并显示在你的各台设备上。",
          "2": "如果你希望当前这一轮更快做出反应，请改用“引导”或“中断”。“排队”只会等待这一轮结束。",
        },
        recovery:
          "如果排队的消息消失，请检查电脑是否已连接以及聊天是否仍然存在。被丢弃的排队消息会在聊天中报告；停止或清除工作之前，请先复制文本。",
      },
      ai: {
        title: "选择 AI 软件和模型连接",
        text: "编码软件、模型连接和路由是相关但不同的设置。已安装的智能体仍需要可用的模型连接。",
        steps: {
          "0": "打开所选电脑的“设置 > AI 与智能体”。使用“智能体软件”查看受支持的工具和配置。",
          "1": "使用“连接”设置提供商账户或密钥。请按提供商的登录或密钥设置流程操作；不要把凭据放入聊天、截图或公开报告。",
          "2": "回到输入框，选择可用的智能体和模型。使用“用量”查看提供商实际提供的报告。",
        },
        recovery:
          "目录中的列表项或已保存的凭据并不能证明推理已就绪。请根据所报告的身份验证、安装、能力或服务错误进行处理。",
      },
      models: {
        title: "查找模型和路由设置",
        text: "输入框会显示所选电脑和提供商提供的模型。高级“路由”控件属于现有的“AI 与智能体”设置。",
        steps: {
          "0": "打开模型选择器并搜索可用列表。发送之前，请检查所选的提供商、模型以及任何受支持的推理或模式选项。",
          "1": "如果缺少某个模型，请检查其提供商连接和已启用的模型选择。名称出现在目录中并不代表你的账户有权访问。",
          "2": "打开“设置 > 所选电脑 > AI 与智能体 > 路由”，查看“提供商与密钥”“模型与路由”“活动”和“设置”。启用更多模型时，请保留明确的选择。",
        },
        recovery:
          "如果路由或模型失败，请使用其实际的错误信息和设置控件。不要通过添加重复的已保存密钥或发布已存储的凭据来重试。",
      },
      permissions: {
        title: "响应智能体的批准和权限请求",
        text: "智能体在执行受保护的操作之前可能会请求批准。阅读请求、更改显示方式或配对设备都不会批准该操作。",
        steps: {
          "0": "阅读所请求的操作、项目和电脑范围。检查批准界面提供的任何命令或受影响的文件。",
          "1": "只有当所述操作与你的意图一致时才批准；否则请拒绝，并在对话中说明需要的更改。",
          "2": "持久的权限更改请使用现有的设置负责方。一次性批准和已保存的策略范围可能不同。",
        },
        recovery:
          "如果你的设备无法使用某项权限，请联系电脑所有者。隐藏的控件或正在运行的智能体都不能证明已获得授权。",
      },
      "task-modes": {
        title: "选择任务模式",
        text: "任务模式会改变 Amble 组织智能体请求的方式。模型可用性、批准、已配置的限制和主机权限仍然适用。",
        steps: {
          "0": "打开输入框旁边的任务模式菜单，选择当前电脑和智能体支持的模式。",
          "1": "当你希望将有用的子任务委派给子智能体时，请使用“多任务”。它在之后的请求中也会尝试委派，遵循明确指定的工作者数量，并为后续请求复用现有的分配。",
          "2": "如果委派被阻止，请检查所报告的工具、权限或容量限制以及已确认的工作者数量。请求的工作者和正在运行的工作者是不同的。",
          "3": "“管理者”是应用的一部分，并拥有自己的页面和对话。它不会授予执行或提供商权限。",
        },
        recovery: "已保存的选择和现有对话会保留。能力、权限和批准仍由主机决定。",
      },
      subagents: {
        title: "跟进子智能体的工作和回复",
        text: "“子智能体”显示当前聊天创建的子项，包括跨电脑的子项。它不是每台电脑上所有智能体的目录。",
        steps: {
          "0": "在当前对话中打开“子智能体”，选择一个子项来阅读其工作。离线的电脑不会显示在此列表中。",
          "1": "请通过父对话，经由现有的分配负责方发送后续工作，而不要创建无关的重复分配。",
          "2": "如果只是想更改布局，请对子项已打开的对话窗格选择“关闭”。如果打算归档受管子项，请选择“归档”，并按提示完成正在运行的工作确认。",
          "3": "在“设置 > 所选电脑 > AI 与智能体 > 编排”中设置“子智能体回复”：“引导”会加入正在运行的这一轮，“中断”会带着回复重新开始，“排队”则等待这一轮结束。",
        },
        recovery:
          "对于离线的电脑，请使用其已保存的连接和恢复控件。关闭子项的对话窗格不会取消子项正在进行的工作。",
      },
      usage: {
        title: "了解用量和配额",
        text: "用量报告取决于所连接的提供商和账户服务。将提供商和账户拖动到你想要的顺序；固定可让重要的卡片排在最前。",
        steps: {
          "0": "从侧边栏或所选电脑的“设置 > AI 与智能体 > 用量”打开“用量”。检查该数值描述的是哪个账户、提供商和报告周期。",
          "1": "拖动提供商或账户卡片的手柄可重新排序。保存的顺序属于此设备，并应用于此处显示的卡片。",
          "2": "在更换提供商或模型之前，请将“设置”中显示的套餐或额度与同一账户、同一周期内报告的用量进行比较。",
        },
        recovery:
          "对于不可用的报告，请重新连接，或使用提供商支持的账户控件。切勿根据旧对话或未配置的服务推断剩余额度。",
      },
      memory: {
        title: "开启或关闭记忆",
        text: "普通聊天默认不会记住任何内容。Bots 有各自的记忆。五个记忆开关位于 Bots 的记忆页面中，有多台电脑时会标明每台电脑。",
        steps: {
          "0": "打开 Bots，并在页脚选择“记忆与研究”。没有单独的“记忆”设置页面。",
          "1": "找到每台电脑的“记忆”部分，只开启你想要的开关：智能体笔记、关于你、保存前询问、回顾聊天和搜索过往聊天。",
          "2": "对于 Bots，请打开某个 Bot 的“记忆与研究”来阅读、添加、编辑、固定或移除其记忆。Bot 的记忆是独立的，提案在保存前需要你批准。",
          "3": "关闭开关即可停止相应用途；已保存的记忆会保留，直到你移除它们，而且之后再开启记忆不会捕获过往的聊天。",
        },
        recovery:
          "如果记忆不可用，可能是电脑已离线或运行的是旧版 Amble。请连接并更新它，然后查看“Bots > 记忆与研究”。已保存的记忆要到新聊天开始后才会被使用。",
      },
      "agent-preview": {
        title: "观看智能体使用浏览器或应用预览",
        text: "智能体工作时，消息框上方可能会出现它正在操作的浏览器或正在控制的应用的实时画面。智能体还可以打开、查看和试用应用预览。",
        steps: {
          "0": "让智能体在聊天中工作。当它使用浏览器或电脑应用时，消息框上方会出现实时画面；选择“隐藏”可在本次运行结束前将其移除。",
          "1": "点按画面或浏览器的“打开标签页”；对于电脑应用，请选择“在远程桌面中观看”。观看默认为“仅查看”，而“接管控制”会先停止智能体。",
          "2": "若要询问屏幕上的内容，请在“设置 > 所选电脑 > 工具与提示”中开启“询问屏幕内容”，选择一个快捷键，并列出它绝不应读取的应用。",
        },
        recovery:
          "如果没有出现实时画面，可能是电脑已离线、版本过旧，或智能体没有使用受支持的预览或电脑工具。请更新那台电脑上的 Amble，或按聊天中显示的错误处理。“询问屏幕内容”发送的内容会在发送前供你检查。",
      },
      "browser-safety": {
        title: "智能体的浏览器和应用安全",
        text: "当智能体的浏览器操作涉及花钱、发送或删除时，Amble 会先询问；密码管理器在每次使用已保存的登录信息前也会询问。",
        steps: {
          "0": "打开“设置 > 所选电脑 > 工具与提示”，选择浏览器是在购买、发送和删除时询问、每次点按都询问，还是从不询问。",
          "1": "你用“始终允许”放行的网站会显示在“已允许的网站”列表中；移除某个网站可让 Amble 再次询问。已关闭的浏览器工具无法被智能体使用。",
          "2": "在“设置 > 所选电脑 > 连接”下，“密码管理器”会显示检测到的 1Password 或 Bitwarden。请在那里将其解锁；Amble 会在每次使用已保存的登录信息前询问，智能体永远看不到密码。",
          "3": "智能体可以使用保存在电脑上的密钥调用网络服务，而不会看到密钥。请检查每个连接允许的内容，并在你允许之前保持更改类操作关闭。",
        },
        recovery:
          "如果提示缺失或操作被拒绝，请检查它来自哪台电脑和哪个智能体、工具开关以及连接状态。切勿将密钥或密码粘贴到聊天中；只在提供商自己的输入框中输入。",
      },
      bot: {
        title: "开始 Bot 对话",
        text: "Bots 是 Amble 为项目或长期工作提供的常驻智能体。Bots 页面包含你的 Bots 列表、它们的聊天、Spaces、项目和计划工作。",
        steps: {
          "0": "从主导航打开 Bots。选择“新建 Bot”，为它起名并设置外观，然后选择它运行所在的电脑。在桌面端，Bot 列表位于其聊天旁边；在手机上则位于 Bots 标签页中。",
          "1": "打开一个 Bot 以查看其主页和消息框。使用其聊天标题栏中的“新建聊天”“通话”“观看电脑”或 Bot 面板。Bot 必须先有名字才能发送消息。",
          "2": "使用页脚中的“聊天”“计划与活动”和“记忆与研究”，Spaces 和 Bots 设置位于“更多”下。每个 Bot 的状态图标会显示它正在工作、需要你处理还是空闲。",
          "3": "输入请求并点按“发送”。建议的提示和已准备好的页面请求在你发送之前只是草稿；Bot 的记忆和技能与你的普通聊天是分开的。",
        },
        recovery:
          "如果 Bot 无法启动，请检查所选电脑是否在线、其模型是否可用以及访问是否被允许。切换 Bots 会保留草稿，不会停止电脑上已在运行的工作。",
      },
      "bot-settings": {
        title: "配置 Bot 及其工具",
        text: "Bot 的设置位于其面板中以及“设置 > 所选电脑 > Bots”里。其中包含它的名称、外观、指令、能力、连接、电脑、模型和计划。",
        steps: {
          "0": "打开 Bot 的聊天并选择 Bot 面板按钮，然后选择“设置”；或打开“设置 > 所选电脑 > Bots”并选择该 Bot。",
          "1": "编辑它的资料、角色和指令、外观和声音。在“能力”下选择功能开关、电脑规则、连接和知识；在“共享与工作”下选择 Spaces、项目和共享。",
          "2": "在“运行于”下选择它使用的电脑、模型或配置。使用 Bot 聊天标题栏中的“新建聊天”“通话”和“观看”；更改会通过各自的控件保存。",
        },
        recovery:
          "如果某项设置不可用，可能是电脑已离线、版本较旧或缺少权限。Bots 使用其所在电脑上设置的连接；被允许的工具仍会先询问，更改类操作在你允许之前保持关闭。",
      },
      spaces: {
        title: "整理 Spaces 和页面",
        text: "Spaces 用于整理 Bots 页面及其层级。本地笔记是设备数据，与云端登录无关；它们不会自动与电脑共享。",
        steps: {
          "0": "在 Bots 中打开 Spaces 并选择一个 Space。使用其现有的搜索、排序和网格/列表控件查找页面，或在目标层级中新建页面。",
          "1": "在专注编辑器中打开页面。使用可用的控件编辑其富文本内容或源码，并在离开之前处理好任何保存或冲突警告。",
          "2": "想让智能体处理某个页面时，请使用页面对话。发送之前，请检查所选的引用和已准备好的请求。",
          "3": "需要副本时，请使用页面的 Markdown 导出，或 Bots 设置中经过审阅的设备副本备份/导入。导入的设备数据不会带来主机访问权限。",
        },
        recovery:
          "如果保存失败，请保持编辑器打开，并使用其重试、导出或冲突恢复功能。本地页面可见并不能证明电脑已收到它。",
      },
      "bot-pages": {
        title: "关联 Space 并共享页面",
        text: "关联 Space 会在所选电脑上创建空的 Space 元数据。只有明确的“共享”才会传输页面；之后本地草稿与电脑上的版本可能会不同。",
        steps: {
          "0": "使用 Space 的电脑关联操作，并确认目标电脑和 Space。主机操作需要连接和当前的访问权限。",
          "1": "想传输某个页面时，请明确选择该页面的“共享”操作。通过现有的负责方检查页面及任何读/写授权。",
          "2": "当设备与电脑上的版本冲突时，请打开比较视图，检查两份草稿并确认目标版本。保留审阅所显示的确切修订版本和 Space 关联。",
          "3": "在批准更改之前，请审阅智能体的页面提案。丢失或超时的审阅回复必须通过其保留的恢复标识来检查，而不能作为新的编辑重新发送。",
        },
        recovery:
          "刷新会保留未保存的本地草稿。离线或被拒绝的读取并不能证明共享页面已被删除。请先重新连接或联系所有者，并在覆盖之前检查当前版本。",
      },
      "bot-knowledge": {
        title: "审阅记忆和学习提案",
        text: "Bots 的“记忆与研究”工具会显示所选对话已授权的知识。记忆和学习偏好只是上限；实际的访问和执行由主机决定。",
        steps: {
          "0": "打开“记忆与研究”，选择目标电脑、对话和专员。读取或编辑记忆之前，请检查确切的上下文。",
          "1": "使用明确的记忆编辑、保存或回忆操作。“回忆”会准备一条未发送的请求；它不会悄悄发送提示。",
          "2": "在批准记忆或技能之前，请审阅已捕获的学习证据和不可变的提案。打开项目简报或技能导入审阅并不会保存或安装它。",
          "3": "在目标负责方中使用现有的“保存”“预览”和“应用”控件。发布已批准的技能是与收集证据分开的、需另行审阅的操作。",
        },
        recovery:
          "对于过期的修订版本、访问权限丢失或不确定的写入，请先保留草稿并检查主机当前的状态再重试。之后再启用学习不会追溯登记更早的对话历史。",
      },
      "bot-research": {
        title: "运行或准备 Bots 研究",
        text: "研究会将问题、引用的来源记录、局限性和实际结果与所选对话保存在一起。打开“研究”不会启动任何模型、搜索服务或监控。",
        steps: {
          "0": "打开“记忆与研究 > 研究”。输入问题，并检查任何公开查询、来源 URL 和记忆选择加入的设置。",
          "1": "在支持专用运行器的情况下，选择其符合条件的研究模型和一个已注册的搜索服务。此选择与专员的普通聊天模型无关。",
          "2": "明确使用“运行”，或使用“在聊天中准备”通过现有对话暂存一条未发送的请求。“管理搜索服务”会打开主机常规的“工具”配置界面。",
          "3": "阅读已捕获的简报、来源标题/URL/摘录、局限性，以及部分完成、失败或已取消的结果。来源引用是所报告的证据，并不能独立保证每个论断都正确。",
        },
        recovery:
          "如果原生搜索不可用，请使用提供的明确公开 URL 或设置指引。仅发现工具不会创建持续的事件订阅或监控服务。未知的结果需要检查，而不会自动在另一个模型上重新运行。",
      },
      "bot-call": {
        title: "与 Bot 通话或观看其电脑",
        text: "Bot 的聊天中有“通话”和“观看”按钮。通话使用运行该 Bot 的电脑上设置的语音；Amble 的托管语音已移除。",
        steps: {
          "0": "打开 Bot 的聊天并选择“通话”以开始实时语音通话。如果想要全新的对话，请选择“新建聊天”。",
          "1": "如果语音仅安装在此设备上，或电脑无法实时使用该语音，通话将使用电脑自己的语音并告知你。",
          "2": "语音和听写使用已连接电脑上的语音模型或你自己的提供商密钥。Amble 不提供托管语音。",
        },
        recovery:
          "如果“通话”不可用，请检查电脑是否已连接，以及其语音设置在“设置 > 语音”中是否就绪。如果没有显示该按钮，请更新电脑上的 Amble；文字聊天仍然可用。",
      },
      triggers: {
        title: "通过事件唤醒 Bot",
        text: "事件触发器可让 GitHub、Linear、Sentry 或 webhook 在发生某事时唤醒 Bot。每个触发器属于一个 Bot，并在其电脑上运行。",
        steps: {
          "0": "打开 Bot 的设置并找到“事件触发器”，然后选择“新建事件触发器”。",
          "1": "为它起名并写下指令，选择唤醒方式（仅查看，或经批准后行动），并选择来源：webhook、GitHub、Linear 或 Sentry。",
          "2": "对于 GitHub、Linear 或 Sentry，请添加签名密钥并选择事件和可选的筛选条件。选择谁可以启动它；其他人的事件会被忽略。",
          "3": "选择它保持开启的时长并保存。Webhook 详情只在创建时显示一次；请妥善保密，完成后可在此暂停或删除该触发器。",
        },
        recovery:
          "如果事件没有任何效果，请检查触发器是否已开启且未过期、发送方的密钥是否匹配，以及所选的人员是否包含发送者。触发器需要电脑在线并已登录账户。",
      },
      preview: {
        title: "启动并使用应用预览",
        text: "预览会在电脑上运行项目已配置的应用，并让获授权的设备与之交互。智能体和应用的生命周期是相互独立的。",
        steps: {
          "0": "打开目标项目或工作区，选择其“应用”或预览操作，并在提供时使用“启动预览”。",
          "1": "按缺失设置的指引检查应用的启动命令和目标。启动进程并不保证应用已准备就绪。",
          "2": "当预览报告可用时再使用应用。在桌面端，启动预览可将应用及其启动终端放在对话旁边。",
          "3": "请根据你想结束的工作，使用预览控件停止应用，或使用对话控件停止智能体。",
        },
        recovery:
          "如果启动失败，请检查启动终端以及错误提示中的重试或设置指引。“仅应用”查看者应请所有者启动或修复共享应用。",
      },
      "preview-controls": {
        title: "使用应用和预览控件",
        text: "预览显示、应用导航和进程控制各有不同的效果。更改显示方式时，请保持回到工作区的路径可见。",
        steps: {
          "0": "使用“应用”和“智能体”控件在应用与其对话之间切换。在移动端，请从“项目”或启动器中选择应用。",
          "1": "通过扳手图标打开预览管理，查看当前应用可用的操作。仅在你确实需要相应效果时，才使用现有的启动、停止或目标控件。",
          "2": "如果浏览器的“后退”和“前进”控件可用，请通过预览选项启用它们。显示导航控件无需重启应用。",
          "3": "在原生应用预览中，使用可用的“工作区工具”、截图和活动控件。“仅应用”访问仍保留其受限的控件。",
        },
        recovery:
          "如果输入或内容停止更新，请在重新加载之前检查预览连接和访问状态。排查期间，避免丢弃应用中未保存的输入。",
      },
      sharing: {
        title: "共享应用邀请",
        text: "“共享应用”会为所解析的应用创建“仅应用”访问权限。它不同于发布版本或分享 Amble 网站。",
        steps: {
          "0": "在项目中选择“共享应用”。创建邀请之前，请检查电脑、应用和“仅应用”范围。",
          "1": "明确创建邀请，然后发送其链接或二维码。收件人有五分钟时间兑换；该时间窗口并不是所授予访问权限的有效期。",
          "2": "请让主机和应用对收件人保持可用。需要时，通过现有的共享控件检查共享设备并移除访问权限。",
        },
        recovery:
          "如果“共享应用”操作不可用，请检查预览就绪情况、电脑连接和共享权限。邀请过期后，请明确创建新的邀请。",
      },
      "shared-content": {
        title: "与他人共享内容",
        text: "“共享”可将此聊天、实时应用、已发布的构建或已完成的视频编辑器视频提供给其他人。聊天链接可以仅供查看，也可以允许发送消息；视频只能观看；应用和构建的访问权限为“仅应用”。",
        steps: {
          "0": "在工作区标题栏中按“共享”（在紧凑屏幕上打开 ⋯ 菜单并选择“共享”）。查看谁有访问权限以及可共享的内容。",
          "1": "选择应用、构建或视频，然后为对方或其设备创建邀请或二维码。链接仅可使用一次，并在五分钟后过期。",
          "2": "查看已配对设备列表，并撤销某台设备以移除其访问权限。不再需要共享时，请移除或结束共享。",
        },
        recovery:
          "如果“共享”不可用，可能是电脑已离线、不支持该功能，或缺少共享链接所需的套餐。请更新电脑上的 Amble，或检查其连接和权限。",
      },
      "shared-chats": {
        title: "共享或加入聊天",
        text: "共享聊天会创建一个链接，他人可在 Amble 中打开它来阅读聊天，并在被允许时向其智能体发送消息。链接在有效期间会显示在侧边栏的“已共享”下。",
        steps: {
          "0": "打开聊天的菜单并选择“共享此聊天”。阅读警告，选择访问权限（“仅查看”或“可发送”）和链接的有效时长，然后创建。",
          "1": "请私下发送链接。收件人可在 Amble 的“添加电脑 > 加入共享聊天”下或在浏览器中打开；最多可同时有八人加入。",
          "2": "在共享面板中查看已加入的人员，完成后选择“停止共享”。关闭或归档聊天也会结束共享。",
        },
        recovery:
          "共享聊天需要该电脑使用付费套餐，并且可能需要开启本地网络或远程访问。如果访客无法加入，请检查链接是否已过期，以及电脑是否在线并允许访问。",
      },
      publish: {
        title: "发布应用或创建本地构建",
        text: "发布会为受支持的目标准备版本。预览链接、共享应用邀请与已发布的商店或网页版本是不同的结果。",
        steps: {
          "0": "从工作区标题栏打开“资源管理器”侧边栏并选择“发布”标签页。每台受支持的电脑显示的目标相同。",
          "1": "检查项目、电脑、所选来源和目标。可用本地构建流程时选择“本地”，或选择你要使用的受支持的商店、桌面、网页或自定义目标。",
          "2": "补全目标缺少的设置，查看发布影响，并明确确认其发布或构建操作。发布前，设置助手可以显示缺少的要求。",
          "3": "完成后，检查生成的产物或目标。命令执行完毕或返回 URL 本身并不能证明已公开可用。",
        },
        recovery:
          "如果结果未知，请先查看现有的发布状态和恢复选项，再重试。保留确认步骤和发布权限要求。",
      },
      "remote-desktop": {
        title: "查看或控制远程桌面",
        text: "远程桌面与应用预览是分开的。它使用电脑现有的访问权限和系统权限；仅限应用的共享不会授权访问桌面。",
        steps: {
          "0": "如果提供，打开所选电脑的远程桌面入口，选择目标屏幕，并按照访问和权限提示操作。",
          "1": "电脑允许时，查看端会接管控制。选择“仅查看”可只观看而不发送输入。控制、画质、音频和屏幕选择各自保留独立的控件。",
          "2": "使用“全屏”获得更大的视图。在手机上，从任一侧边缘向内滑动可恢复隐藏的控件；在浏览器中，请使用其退出全屏的方式或你配置的快捷键。",
          "3": "完成后点击“断开连接”。请查看“键盘快捷键”了解当前的关闭/全屏按键，不要假定固定的组合键。",
        },
        recovery:
          "如果被拒绝或画面空白，请检查主机的屏幕捕获/输入权限和会话状态。控制整个桌面不会扩大其他项目或智能体的权限。",
      },
      "remote-allowance": {
        title: "了解远程查看的套餐和限制",
        text: "在本地网络中查看应用没有时间限制。离开本地网络的远程应用预览和远程桌面使用 Amble 的付费中继，需要 Premium 或更高套餐。",
        steps: {
          "0": "免费版和未登录的电脑可在本地网络和局域网直连下使用，没有时间限制。Amble 的托管中继仅限付费用户，因此免费版无法通过它连接。",
          "1": "离开本地网络后，远程应用预览和桌面需要 Amble Premium 或更高套餐，并且电脑必须已登录其账户。请在“设置”的“账户与用量”中查看套餐。",
          "2": "付费套餐在整个账户内共享每月的中继和备用视频额度。数据于每月 1 日 00:00 UTC 重置；流量很大时可能会先触及单独的请求限制。",
        },
        recovery:
          "如果无法远程查看，请从同一本地网络连接，或检查电脑的登录状态和套餐。额度用尽只会终止查看，不影响配对、消息或智能体的工作。",
      },
      files: {
        title: "浏览和编辑项目文件",
        text: "“文件”和“资源管理器”显示所选项目授权范围内的内容。编辑前请检查工作区和工作树。",
        steps: {
          "0": "通过工作区的工具或标签页控件打开“文件”或“资源管理器”。选择受支持的文件即可查看，或使用其可用的编辑器。",
          "1": "通过编辑器现有的操作保存。切换辅助视图或更改布局时，未保存的草稿会保留。",
          "2": "如果文件在你的编辑器之外被修改，请比较各版本，并谨慎选择“重新加载”或“覆盖”。覆盖可能会替换外部的更改。",
        },
        recovery:
          "如果文件不可用，请检查连接、授权和所选来源。功能文件夹或可见的文件名并不代表有权访问获批项目之外的路径。",
      },
      changes: {
        title: "审查更改和冲突",
        text: "“更改”显示所选工作区的工作区内更改或已暂存更改。它还会跟踪审查进度和建议的替换内容，而不会修改文件。",
        steps: {
          "0": "从“资源管理器”或 GitHub 面板打开“更改”，并选择相关文件以及工作区侧或已暂存侧。",
          "1": "在暂存、放弃或应用解决方案之前，请先阅读差异。使用“标记为已审查”来跟踪进度；文件发生变化时，审查标记会被清除。",
          "2": "要提出建议，请将行评论转为替换，填写替换代码和备注，然后保存建议。它不会修改文件，代码变动后建议会过期。",
          "3": "遇到冲突时，在冲突编辑器中查看可用版本并保存解决方案。保留现有的覆盖和破坏性操作确认。",
        },
        recovery:
          "如果差异已过期，请刷新所选仓库视图并检查其来源。刷新不一定等同于从 Git 远程仓库获取。",
      },
      github: {
        title: "使用 GitHub、分支和工作树",
        text: "GitHub 界面首先显示当前工作树中已编辑的文件。它使用现有的仓库、暂存和主机权限所有者。",
        steps: {
          "0": "打开 GitHub，检查当前的电脑、项目、工作树和分支。使用“更改”查看工作区内/已暂存的文件，然后暂存你要包含的文件。",
          "1": "使用手动提交操作之前，请检查已暂存的集合和提交信息。该流程会提交已暂存的索引；其他自动生成的提交操作范围可能不同。",
          "2": "使用工作树选择器查看此项目中已注册的工作区，使用“当前分支”进行受保护的分支切换。有未提交的更改时，切换前请按照贮藏（stash）或恢复提示操作。",
          "3": "使用“历史”、“工作树”和 PR/MR 查看各自的视图。打开 Git 工具可进行高级的分支、贮藏（stash）、远程及其他受支持的操作。",
        },
        recovery:
          "在没有原生 Git 工具功能的旧版主机上，请按照更新指引操作，或在“资源管理器”中打开“更改”。不要仅为解决显示问题而删除工作树或分支。",
      },
      terminal: {
        title: "打开终端或 CLI 配置文件",
        text: "终端在所选电脑上、已获批的工作区上下文中运行。关闭其视图与结束其进程是两个独立的决定。",
        steps: {
          "0": "从“新建”界面或工作区的工具/标签页菜单打开“终端”。选择默认终端或已配置的配置文件，然后使用明确的启动操作。",
          "1": "在所选电脑的“设置 > 终端”中管理配置文件。运行命令前，请检查配置文件和目标。",
          "2": "同时检查终端的连接状态和进程状态。重新连接终端视图并不能证明命令已成功。",
          "3": "完成后使用现有的停止或关闭控件，并按照活动进程确认提示操作。",
        },
        recovery:
          "遇到启动错误时，请检查终端的实际错误和配置文件设置。终端外观是可选扩展；终端和配置文件仍为内置功能。",
      },
      activity: {
        title: "查找需要关注的工作",
        text: "“活动”按关注度和进度对实际工作分组，例如“需要你的输入”、“可供审查”和“进行中”。应用进程与智能体的关注状态是不同的信号。",
        steps: {
          "0": "打开“活动”，检查电脑/项目范围和筛选条件。",
          "1": "选择对应的对话以阅读或回复。仅仅打开“活动”并不会确认每一项。",
          "2": "在该对话中审查结果，或回应实际的批准/输入请求。“运行中”状态并不保证应用健康或验证通过。",
        },
        recovery:
          "如果状态似乎已过期，请检查主机连接和对话的最新数据。排查缺失的更新时，请保留正在运行的工作。",
      },
      schedules: {
        title: "创建或管理计划",
        text: "计划会在电脑上为项目运行已配置的任务。它们依赖现有的主机、提供商和权限要求。",
        steps: {
          "0": "打开“计划”，创建或编辑条目。需要选择电脑时，先选择主机再选择项目，然后描述任务。",
          "1": "检查重复、时间和时区。对于自定义 cron，请保留确切的表达式和已存储的时区；夏令时切换可能影响本地执行时间。",
          "2": "选择可用的智能体、模型和高级选项，然后明确保存。对已保存的计划，使用现有的“运行”、“暂停”、“编辑”或“删除”操作。",
        },
        recovery:
          "如果运行错过或失败，请检查该计划的状态、电脑连接以及提供商是否就绪。排查时不要自行设定替代的执行频率。",
      },
      notifications: {
        title: "在此设备上设置通知",
        text: "通知偏好描述此设备应如何提醒你。外部提醒能否送达，仍取决于系统权限和电脑的投递可用性。",
        steps: {
          "0": "在接收设备上打开“设置 > 通知”，选择受支持的通知模式。",
          "1": "将系统权限或投递限制与你所选的偏好分开检查。即使外部提醒不可用，活动仍可在 Amble 内显示。",
          "2": "使用可用的声音和测试控件检查此设备支持的路径。如果投递依赖所选电脑，请重新检查其连接。",
        },
        recovery:
          "所选模式或本地测试成功，并不能证明离线的电脑之后能发送提醒。请按照提示的权限和连接指引操作。",
      },
      "settings-search": {
        title: "查找设置并确认其范围",
        text: "“设置”将此设备、你的账户、所选电脑和项目配置区分开来。名称相似的设置可能影响不同的范围。",
        steps: {
          "0": "打开“设置”，搜索你需要的功能或控件。选择结果即可定位到其实际位置，必要时会展开折叠的高级分组。",
          "1": "编辑前请检查设备或电脑名称。设备本地别名与整台电脑的名称是不同的设置。",
          "2": "使用该设置所属位置现有的“保存”、“应用”或即时保存行为。无效输入必须先更正才能提交；展开说明时草稿会保留。",
        },
        recovery:
          "如果找不到某项设置，请检查平台支持、连接、访问权限和“界面”说明。账户服务是否可用并不决定能否使用本地偏好。",
      },
      tools: {
        title: "选择“工具与提示词”或 Amble 工具",
        text: "电脑设置中的“工具与提示词”包含已保存的 MCP 工具、Amble 工具、指令和用量限制。应用连接位于该电脑的“连接”页面。",
        steps: {
          "0": "打开“设置 > 所选电脑 > 工具与提示词”。添加或编辑已保存的工具、粘贴配置，或使用“测试已保存的工具连接”。",
          "1": "在已保存的工具下方，Amble 工具包含跨电脑访问、浏览器工具、电脑使用、元数据、指令和技能。打开“连接”可设置应用连接（Premium）以及只读的 GitHub 或 Linear。",
          "2": "在桌面应用中使用“询问屏幕内容”：打开它，选择快捷键，并列出它不应读取的应用。内容发送前，你会先审查将要发送的内容。",
        },
        recovery:
          "已保存的工具或发现的应用并不能证明已有访问权限或已登录。离线、被拒绝和不受支持的电脑有不同的恢复方式；请按实际控件显示的状态操作。",
      },
      connections: {
        title: "在“连接”中连接应用",
        text: "“设置 > 所选电脑 > 连接”可连接 Google、Microsoft、Slack、GitHub、Linear、Notion 和 Figma 等应用，供智能体读取。“连接”需要 Amble Premium 或更高套餐。",
        steps: {
          "0": "打开“设置 > 所选电脑 > 连接”。低于 Premium 时目录会被隐藏；已连接的应用仍会列出，以便你断开连接。",
          "1": "选择一个应用并完成其登录或密钥表单。Google 应用不是一键连接：请设置你自己的 Google Cloud OAuth 客户端（客户端 ID 和密钥），或在提供时使用密钥。",
          "2": "在“密码管理器”下，解锁 1Password 或 Bitwarden，让智能体在使用已保存的登录信息前先询问你。每个应用操作都会先询问，更改类操作在你允许前保持关闭。",
        },
        recovery:
          "此页面用于应用账户；“AI 与智能体 > 连接”用于模型提供商。如果应用不可用，请检查电脑的连接和套餐，或更新该电脑上的 Amble。只读的 GitHub 和 Linear 工具设置也在此处。",
      },
      plugins: {
        title: "管理插件和扩展",
        text: "插件和扩展会添加工具或界面。所选电脑的“设置 > 插件”包含“已安装”和“浏览”标签页；列出并不表示代码已安装。",
        steps: {
          "0": "打开“设置 > 所选电脑 > 插件”。使用“已安装”查看该电脑上已安装的内容，使用“浏览”添加更多。",
          "1": "在“已安装”标签页中，用开关关闭再重新打开已安装的插件。移除插件时，若该功能有说明，会保留已保存的偏好。",
          "2": "在手机或有原生限制的版本上，目录条目可能仅可下载或不可用。请按照平台的信任和兼容性指引操作。",
        },
        recovery:
          "如果找不到插件，请检查所选电脑及其连接，或更新该电脑上的 Amble。目录卡片或预览并不等于已安装。",
      },
      "terminal-appearance": {
        title: "自定义终端外观",
        text: "终端外观是可选扩展，用于字体、颜色、预览和经审查的 Ghostty 导入。终端工作区、配置文件和进程控制仍为内置功能。",
        steps: {
          "0": "如果已安装受支持的扩展，请打开“设置 > 所选电脑 > 插件 > 终端外观”，或使用其命令中心操作。",
          "1": "编辑字体和颜色，查看预览，并通过扩展的控件保存。导入 Ghostty 时，请选择文件并在应用前审查建议的值。",
          "2": "想清除外观覆盖时，请谨慎使用“重置”。移除扩展会保留已保存的设备本地覆盖。",
        },
        recovery:
          "如果扩展缺失或不受支持，普通终端仍可使用。安装问题请参考插件的信任、兼容性和平台指引。",
      },
      website: {
        title: "分享 Amble 或为应用评分",
        text: "“分享 Amble”分享的是 Amble 的公开网站，不会分享你的项目、文件或应用邀请。",
        steps: {
          "0": "打开“设置 > 支持 > 关于”，选择“分享 Amble”。",
          "1": "选择“分享链接”可打开设备的分享服务，选择“复制链接”可复制准备好的消息和网站链接。打开菜单本身不会执行任何一项。",
          "2": "在受支持的 Android 或 iOS 设备上，使用“为 Amble 评分”打开相应的商店。评分始终是可选的。",
        },
        recovery:
          "如果无法分享，请选择“复制链接”。打开分享面板并不能确认已送达；若要邀请他人使用某个应用，请改用项目中的“分享应用”。",
      },
      sync: {
        title: "同步侧边栏列表",
        text: "置顶和列表顺序可以在你自己的电脑和设备之间同步。“设置 > 此设备 > 通用”中有“同步聊天和工作区列表”，默认开启。",
        steps: {
          "0": "打开“设置 > 此设备 > 通用”，找到“同步聊天和工作区列表”。它默认开启，可为此设备关闭。",
          "1": "置顶的聊天、项目和列表顺序仅在登录你账户的自己的电脑和设备之间同步，不会与其他人共享。",
          "2": "关闭同步会在此设备上保留当前列表，且不影响你的其他设备。本地保存警告表示更改会保留在本机，直到存储空间可用。",
        },
        recovery:
          "如果同步显示不可用，请检查你的电脑已连接并已更新，且此设备已登录。列表在此设备上仍可正常使用；请重新连接后稍后再试。",
      },
      unavailable: {
        title: "为什么预览或“分享应用”不可用？",
        text: "预览和分享取决于电脑连接、应用就绪情况、受支持的功能以及相应的访问权限。每项要求都有各自的恢复方式。",
        steps: {
          "0": "检查所选电脑已连接，并且你打开的是预期的应用或项目。",
          "1": "所有者或开发者请打开预览设置，检查启动错误或缺失的应用命令。如果是仅限应用的访问，请请应用所有者启动它。",
          "2": "对于“分享应用”，请检查分享权限和解析出的应用。创建新的邀请并不能修复失败的应用启动。",
        },
        recovery:
          "请使用具体错误提供的设置或重试操作。如果访问被拒绝或已撤销，请联系所有者；如果电脑离线，请先重新连接。",
      },
      "provider-recovery": {
        title: "修复不可用的智能体或模型",
        text: "智能体软件、账户认证、模型可用性和主机连接可能各自独立地出现故障。请根据报告的故障选择下一步。",
        steps: {
          "0": "保留失败的对话并阅读其错误。确认目标电脑已连接。",
          "1": "在该电脑的“AI 与智能体”设置中，检查智能体软件是否就绪以及所选提供商的连接。明确完成所提供的登录或密钥恢复。",
          "2": "检查模型访问权限和用量限制。仅在符合你的意图时才选择另一个已可用的模型，然后明确重试请求。",
        },
        recovery:
          "如果提供商报告故障或配额限制，反复进行相同的重试可能无济于事。请记录已脱敏的错误和时间以便支持人员查看；切勿泄露密钥或登录令牌。",
      },
      diagnostics: {
        title: "安全地收集诊断信息",
        text: "诊断描述当前应用和连接状态，用于排查问题。打开“帮助”不会自动运行诊断。",
        steps: {
          "0": "在下方或从 ? 菜单选择“诊断”。“设置”中也保留了其诊断控件。",
          "1": "阅读报告及其应用/电脑版本和连接上下文。如果打算分享，请使用明确的“复制诊断”控件。",
          "2": "发布前请审查复制的文本和截图。从报告中删除私有项目内容、凭据和邀请详情。",
        },
        recovery:
          "诊断报告是证据，而不是自动修复。请按照其实际指引操作，或将审查过的报告附到清晰的问题描述中。",
      },
      "issue-report": {
        title: "报告问题或请求帮助",
        text: "? 菜单中的 GitHub 问题操作会打开 Amble 的问题报告页面。公开问题适用于可复现的产品问题，不适合包含密钥或私有项目文件。",
        steps: {
          "0": "先查找相关指南和该错误自带的恢复方式。保留当前的工作，并记下你预期的结果和实际发生的情况。",
          "1": "收集 Amble 应用版本、受影响电脑的版本、设备/平台，以及能复现问题的简短步骤。如果显示了诊断码，请一并附上。",
          "2": "在下方或 ? 菜单中选择 GitHub 问题操作。查看该页面已有的报告，然后使用合适的问题表单。",
          "3": "只分享经过审查的诊断信息和截图。说明问题涉及本地工作、远程电脑、共享应用还是已发布的版本。",
        },
        recovery:
          "GitHub 可能会要求你登录。报告问题不会授予支持人员访问你的电脑或项目的权限，且此帮助中心不会开启 AI 支持对话。",
      },
      updates: {
        title: "查看版本、更新和发布说明",
        text: "你设备上的应用与已连接电脑上的主机版本可能不同。较新的功能可能需要较新的主机，但不会改变已保存的连接。",
        steps: {
          "0": "使用“? > 新功能”阅读发布说明。在“设置 > 支持 > 关于”中查看此应用的版本。",
          "1": "使用 ? 菜单中已连接电脑的版本提示或该电脑的设置来确定其主机版本。离线状态与未知的已安装版本是不同的。",
          "2": "请按照受影响平台上现有的更新通知或更新控件操作。应用更新前请保存工作，并按照重启或安装程序的指引操作。",
        },
        recovery:
          "对于在较旧主机上标记为不可用的功能，请使用受支持的替代方式或更新该主机。除非明确的迁移要求，否则不要把删除配对或已保存的连接当作更新步骤。",
      },
    },
  },
  ambleRouting: {
    tab: "Amble 路由",
    health: {
      running: "Amble 路由正在运行",
      runningOn: "Amble 路由正在运行 · {{name}}",
      movedTo: "Amble 路由已切换到 {{name}} · {{reason}}",
      moved: "Amble 路由已切换到下一个账户 · {{reason}}",
      exhausted: "Amble 路由：所有账户均已达到上限",
      paused: "Amble 路由已关闭",
      reason: {
        usage: "已达到会话上限",
        rate: "已达到速率上限",
        authentication: "需要登录",
        error: "提供商错误",
      },
      unavailable: {
        unsupported: "此电脑上无法获取 Amble 路由状态",
        stale: "Amble 路由状态已过期",
        unreachable: "无法获取 Amble 路由状态",
        error: "Amble 路由需要处理",
      },
    },
    mode: {
      short: "启动模式",
      label: "{{model}} 的启动模式",
      providerDefault: "提供商默认",
      unknown: "{{mode}}（未提供）",
      acceptDefault: "允许其自身的批准",
      acceptDefaultLabel: "当 Amble 将聊天切换到此处时，允许 {{model}} 使用其自身的批准",
      acceptDefaultHint:
        "此提供商没有权限模式。关闭时，Amble 不会将聊天切换到它上面。开启时，聊天将按该提供商自身的默认批准运行。",
    },
    picker: {
      listLabel: "按优先级排序的 Amble 路由账户",
      serving: "当前使用",
      standby: "下一个",
      off: "关闭",
      atLimit: "已达上限",
      atLimitUntil: "已达上限：{{reason}}，{{time}} 恢复",
    },
    disclosure: {
      notice:
        "仅使用你自己拥有并付费的账户。当某个账户返回错误时，Amble 会在下一个账户上继续。这适用于拥有多个付费账户的用户，而不是在免费账户或免费套餐之间跳转。部分提供商限制一个人可持有的账户数量，或不允许通过额外的账户或项目绕过用量限制。你有责任遵守各提供商的条款。",
      header:
        "Amble 会按顺序尝试这些账户。如果某个失败，下一个会继续你的聊天。各服务自身的条款和限制仍然适用。",
      newServiceNote:
        "切换到 {{service}} 会将此聊天的历史记录（包括文件内容和工具结果）发送给 {{service}}。",
      separateAccounts: "我拥有此账户，且其提供商的条款允许我这样使用。",
      multipleLogins: "列出了不止一个 {{service}} 订阅登录。Amble 不会在它们之间自动切换。",
      freeTier: "{{service}} 可能会使用免费套餐的聊天来改进其产品。",
    },
  },
  credentialPool: {
    key: {
      endpointPlaceholder: "https://",
    },
  },
  ambleCloud: {
    title: "Amble Cloud",
    byoc: {
      title: "自带云",
      notRequired: "无需云订阅。",
      intro:
        "在你掌控的 Linux 服务器上运行 Amble。你的仓库和智能体登录信息保留在该服务器上，你可以通过中继从其他设备访问它。",
      stepInstall: "在服务器上安装 Amble",
      stepInstallHint: "需要 Node.js 20 或更高版本。",
      stepStart: "启动主机",
      stepStartHint: "启动主机并将其连接到中继。不会开放入站端口。",
      stepApprove: "批准这台电脑",
      stepApproveHint: "在服务器上运行此命令。",
      reviewBefore: "在批准之前，请查看它所请求的",
      fullHostAccess: "完整主机访问权限",
      reviewAfter: "。",
      stepConnect: "在此处连接",
      stepConnectHint: "粘贴服务器打印出的配对链接。",
      connect: "连接服务器",
      copy: "复制",
    },
    setup: {
      intro:
        "由我们为你运行的云端电脑。即使你自己的电脑关机，其上的智能体也会继续工作，你还可以在手机上访问它们。",
      hoursValue: "100 个运行小时",
      hoursLabel: "每 31 天",
      storageValue: "10 GiB 存储空间",
      storageLabel: "关机时保留",
      planValue: "已包含",
      planLabel: "Amble Pro 及以上套餐",
      done: "完成",
      signIn: "登录 Amble",
      signInHint: "你的云端电脑属于你的 Amble 账户，而不是此设备。",
      signInAction: "登录",
      plan: "Amble Pro 套餐",
      planHint: "Amble Pro 及以上套餐包含 Amble Cloud。",
      turnOn: "开启你的云端电脑",
      turnOnHint: "Amble 会为你创建并启动它。无需设置服务器。",
      phone: "在手机上使用",
      phoneHint: "在手机上登录同一账户即可在那里打开它。",
    },
    notInBusiness: "Amble Business 不包含 Amble Cloud",
    notInBusinessHint: "你仍可使用下方自己的云。",
    planName: "Amble Cloud",
  },
  scheduleRunOn: {
    cloud: "Amble Cloud",
  },
  sandboxTools: {
    title: "沙盒智能体工具",
    alpha: "Alpha 版",
    enable: {
      label: "使用沙盒智能体工具",
      hint: "默认关闭。关闭时，智能体的运行方式不会有任何变化。",
    },
    covered:
      "已隔离：Amble AI 和远程模型智能体会在容器中运行其 Amble 文件和 shell 工具。未隔离：在提供商自身应用内运行的智能体（如 Claude 和 Codex），因为它们运行自己的工具。",
    hint: "在 Docker 或 Podman 容器中运行智能体的 Amble 文件和 shell 工具，而不是直接在此电脑上运行。在提供商自身应用内运行的工具（如 Claude 或 Codex）不会被隔离。",
    status: {
      loading: "正在加载此电脑的设置…",
      engineDocker: "此电脑上正在运行 Docker。",
      engineNone: "这里没有运行 Docker 或 Podman。沙盒智能体将无法使用其工具。",
      enginePodman: "此电脑上正在运行 Podman。",
      invalid: "已保存的沙盒设置无法使用，因此沙盒已关闭。",
      failed: "无法读取此电脑的设置。请重新连接后重试。",
      saveFailed: "无法保存。之前的设置仍然有效。",
      saved: "已保存。设置更改后，容器将在下次使用时重建。",
    },
    mode: {
      label: "适用的会话",
      off: "关闭",
      nonMain: "Bots 和后台",
      all: "每个会话",
    },
    scope: {
      label: "每个容器对应",
      agent: "智能体",
      session: "会话",
      shared: "共享",
    },
    access: {
      label: "工作区访问",
      none: "无",
      ro: "只读",
      rw: "读写",
    },
    image: {
      label: "镜像",
      hint: "容器启动所用的镜像。",
    },
    setup: {
      label: "首次运行的设置命令",
      hint: "容器创建后使用 sh -lc 运行一次。网络默认关闭，因此安装需要网络设置。",
    },
    folders: {
      label: "额外文件夹",
      hint: "每行一个绝对文件夹路径。文件夹为只读；在路径后添加 |rw 可允许写入。",
    },
    save: "保存",
    retry: "重试",
  },
  toolApprovalRules: {
    title: "工具批准规则",
    hint: "选择在此电脑上 Amble 始终允许、始终询问或始终拒绝哪些工具。最严格的匹配规则优先：先拒绝，再询问，最后允许。",
    examples:
      "规则是工具名称或带 * 的模式，例如 Bash 或 mcp__mail__*。使用 tool(argument=pattern) 形式可限定到某个值，例如 send_email(to=*@example.com)。",
    empty: "还没有规则。Amble 会像现在一样询问。",
    verb: {
      allow: "允许",
      ask: "询问",
      deny: "拒绝",
    },
    remove: "移除规则 {{rule}}",
    removeAction: "移除",
    retry: "重试",
    status: {
      loading: "正在加载此电脑的规则…",
      failed: "无法读取此电脑的规则。请重新连接后重试。",
      unreadable: "Amble 无法读取此电脑上的规则文件，因此匹配的工具会被拒绝，且文件不会被更改。",
      invalid: "这不是有效的规则。请使用工具名称或模式，或 tool(argument=pattern) 形式。",
      saveFailed: "无法保存。之前的规则仍然有效。",
      saved: "规则已保存。",
    },
    add: {
      label: "新规则",
      hint: "适用于下一个匹配的请求。",
      placeholder: "mcp__mail__send(to=*@example.com)",
      action: "添加规则",
    },
    expired: {
      title: "未经回答就结束的请求",
      hint: "保存后会为下次添加一条允许规则。它不会运行之前的请求。",
      proposal: "要添加的规则：{{rule}}",
      save: "保存为允许规则",
      status: {
        saved: "规则已保存，下次生效。",
        already_covered: "已有规则涵盖此请求。",
        unknown: "该请求已不在列表中。",
        not_allowed: "此请求无法转为允许规则。",
        not_saved: "无法保存规则。之前的规则仍然有效。",
      },
    },
    test: {
      title: "试用工具调用",
      hint: "查看规则会如何处理某次调用，而不实际运行它。",
      tool: "工具名称",
      args: "参数",
      argsHint: "每行一个 name=value。可选。",
      argsInvalid: "请将每个参数写为 name=value。",
      action: "检查",
      verdict: {
        allow: "无需询问即可允许。",
        ask: "Amble 会询问。",
        deny: "已拒绝。",
      },
    },
  },
  projectContext: {
    compatibility: {
      title: "项目兼容性",
      scope: "在此工作区中检查 {{project}}。",
      explanation: "在改用另一个智能体继续之前，先查看现有的指令、规则、技能和配置。",
      scan: "检查项目兼容性",
      scanning: "正在检查项目文件…",
      refresh: "重新检查",
      unavailable: "连接到此电脑以检查项目文件。",
      missingWorkspace: "选择一个工作区以检查其项目文件。",
      selectedProvider: "所选智能体软件",
      providerUnknown: "未报告提供商",
      providerReady: "可用于新会话",
      providerNotInstalled: "此电脑上未安装",
      providerDisabled: "已在此电脑上停用",
      providerUnavailable: "当前不可用",
      providerUnreported: "未报告就绪状态",
      toolsSupported: "支持外部工具；此处不报告连接和加载情况。",
      toolsUnsupported: "此提供商报告不支持外部 MCP 工具。",
      toolsUnknown: "未报告外部工具支持情况。",
      model: "会话模型：{{model}}",
      mode: "会话模式：{{mode}}",
      version: "未报告已安装版本。",
      filesTitle: "在此工作区中找到",
      found: "已找到 · 工作区范围",
      instructions: "指令",
      rules: "规则",
      skills: "技能",
      commands: "命令",
      agents: "智能体定义",
      configuration: "配置",
      shared: "共享智能体文件",
      claude: "Claude 文件",
      codex: "Codex 文件",
      opencode: "OpenCode 文件",
      rowDetail: "{{kind}} · {{origin}} · {{scope}}",
      workspace: "工作区",
      open: "打开文件",
      openNamed: "打开 {{path}}",
      empty: "在已检查的位置中未找到受支持的配置文件。",
      notChecked: "未检查：{{path}}。访问被拒绝或目录不可用。(COMPATIBILITY_DIRECTORY_UNAVAILABLE)",
      incomplete: "此次检查已达到上限。可能还有其他文件；请使用“文件”查看更多。",
      stale: "上一次的检查结果。重新连接或返回此工作区后请再次检查。",
      loaded: "未报告运行时加载情况",
      loadedHint:
        "找到文件并不代表此会话已加载它。提供商版本、指令导入、排除规则和账户设置都可能改变实际使用的内容。",
      boundary:
        "仅检查此工作区和已知智能体文件夹中的文件名。不检查用户、电脑和上级文件夹的设置。不会复制、启用或运行任何内容。",
      tools: "管理工具",
      software: "智能体软件",
    },
    tabHelp: {
      references: "在此设备上保存设计笔记、链接和项目文件引用，然后选择要添加到请求中的内容。",
      connections: "为这台电脑配置外部工具。在“设置 > AI 与智能体 > 工具”中管理完整列表。",
      compatibility:
        "在使用其他智能体之前，检查此工作区中的智能体指令、规则和配置。找到文件并不能证明它们已被加载。",
      memory: "保存项目简介和已审阅的决定，然后选择要添加到请求中的内容。",
      knowledge: "选择项目文档，搜索其文本，并将带引用的段落添加到请求中。",
      semantic: "按含义或原文搜索已建立索引的项目源码。需要设置本地嵌入并明确建立索引。",
      inspect: "查看所选对话已报告的上下文和运行时详情。也可从上下文计量器打开。",
      automation: "准备可编辑的请求配方和已保存的审阅预设。将其添加到请求不会运行它。",
    },
  },
  activity: {
    liveWire: {
      title: "Live Wire",
      cacheNotice: "当前的分配和任务，以及缓存在此设备上的协调事件。打开对话可查看完整历史。",
      empty: "此范围内没有可用的协调事件或已分配的任务。",
      open: "打开对话：{{title}}",
      kind: {
        task: "任务",
        message: "智能体消息",
        handoff: "交接",
        assignment: "分配",
      },
      status: {
        in_progress: "进行中",
        pending: "待处理",
        completed: "已完成",
        running: "工作中",
        idle: "空闲",
        initializing: "正在启动",
        error: "失败",
        failed: "失败",
        canceled: "已取消",
        closed: "已关闭",
        executing: "进行中",
      },
    },
  },
  modelDiscovery: {
    localScanFailed: "本地模型刷新失败。网络结果仍然可用。",
    source: {
      mdns: "mDNS",
    },
  },
  sessionLinks: {
    visibleMessages: "所选的可见消息",
    browserLink: "浏览器链接",
    chooseHint: "创建浏览器链接前，先预览所选的可见消息。预览期间不会上传任何内容。",
    accessTitle: "链接访问",
    accessEffect:
      "任何拥有该链接的人都可以阅读和复制此所选快照，直到它过期或被你撤销。快照保存在你的 Amble 账户中，即使这台电脑离线也仍可访问。创建链接前，请检查其中是否有其他敏感信息。",
    excluded: "仅分享所选的可见消息。工具、推理过程、文件、图片和电脑访问权限均不包含在内。",
    oneHour: "1 小时",
    oneDay: "1 天",
    sevenDays: "7 天",
    expires: "{{time}} 过期",
    open: "打开链接",
    manage: "管理你的链接",
    refresh: "刷新链接",
    notLoaded: "尚未加载链接。",
    empty: "没有有效的链接。",
    revoke: "撤销链接",
    viewerTitle: "共享的对话",
    viewerScope: "只读的所选快照。不授予电脑或项目访问权限。",
    loading: "正在加载对话…",
    unavailable: "此链接无效、已过期、已被撤销或不可用。请向发送者索取新链接，或刷新以检查连接。",
    refreshViewer: "刷新对话",
    partial: "这是部分对话。仅包含发送者所选的消息。",
    user: "用户",
    assistant: "助手",
    copy: "复制链接",
    create: "创建链接",
    copied: "链接已复制。",
    selectedPreview: "所选快照",
  },
  taskConnections: {
    useConnections: "使用连接",
  },
  talkControl: {
    appPlaceholder: "Safari",
  },
  botsStanding: {
    autoReview: {
      manual: "手动",
      smart: "智能",
      replayWouldDeny: "将会拒绝",
      recent: {
        deny: "{{time}}：未询问即拒绝。{{reason}}",
      },
    },
  },
  deviceAccess: {
    rowLabel: "{{row}}",
  },
  botsGenerative: {
    routeFrom: "{{from}} → {{to}}",
  },
  workOnThisComputer: {
    agentsTitle: "来自这台电脑的智能体",
    agentsHint:
      "首次使用时询问每个智能体。“允许”会跳过每次请求的提示；“阻止”即使在其他智能体被允许时也会拒绝此智能体。",
    agentMode: {
      ask: "询问",
      allow: "允许",
      block: "阻止",
    },
    agentModeHint: {
      inherit: "使用这台电脑已保存的权限进行询问。",
      allow: "允许在此处工作，无需询问。",
      deny: "禁止在此处工作。",
    },
  },
  botsRoomTranscript: {
    viewShared: "房间",
    sharedHint: "一条消息会发送给此房间中的每个 Bot。每个 Bot 使用各自的访问权限、记忆和预算作答。",
    sendError: "无法发送到房间。",
    limitError: "房间发送过快。请稍等片刻。",
    attachmentsUnsupported: "房间消息暂不支持附件。",
    unknownBot: "Bot",
  },
  botsLiveVoice: {
    progress: {
      running: "正在运行 {{tool}}",
      writing: "正在撰写回复",
      thinking: "正在思考下一步",
      lastActivity: "最近活动：{{activity}}",
    },
  },
  botCheckpoints: {
    bot: "Bot",
  },
  eventTriggers: {
    source_github: "GitHub",
    source_linear: "Linear",
    source_sentry: "Sentry",
    sourceWebhook: "Webhook",
  },
  browserAgentAccess: {
    listHelp:
      "每行一项，格式为 agent:ID 或 workspace:ID。由其他智能体创建的智能体不被允许，除非它本身或其工作区在列表中。",
    placeholder: "workspace:my-workspace-id",
    invalid: "无法读取：{{lines}}。请使用 agent:ID 或 workspace:ID。",
  },
  botsSettings: {
    title: "Bots",
  },
  scheduleForm: {
    makeChanges: "更改任务或频率以保存此计划。",
    chooseHost: "选择一台电脑以创建此计划。",
    chooseProject: "选择一个项目以创建此计划。",
    chooseAgent: "选择一个智能体以创建此计划。",
    describeTask: "描述要安排的任务。",
    chooseWorkspace: "选择一个可用的工作区。",
    chooseModel: "选择一个可用的模型。",
    checkCadence: "请检查计划频率。",
    availability: "任务运行时，你的电脑必须可用。",
  },
  orchestrate: {
    renderError: "无法打开 Orchestrate。请关闭此对话框后重试。你的聊天仍然可用。",
  },
  remoteAgent: {
    modelFromLabel: "模型来自",
    modelFromHint: "模型在另一台电脑上运行；其文件工具在此处运行。",
    chooseComputer: "选择一台电脑",
    chooseModelHint: "选择一个模型",
    noOtherComputer: "没有其他电脑连接到这台电脑。",
    noUsableComputer: "在另一台电脑上开启模型共享，即可使用其模型。",
    selectionLimit: "这台电脑已达到 32 个远程模型的上限。",
    selectionSaveFailed: "无法在这台电脑上保存该模型。",
    savingSelection: "正在这台电脑上保存模型…",
    capabilityNote: "可以读取、编辑和创建此项目中的文件。远程模型暂不能使用终端命令。",
    start: "启动远程智能体",
    state: {
      ready: "正在共享模型",
      loading: "正在检查其模型…",
      offline: "离线 · 重新连接这台电脑以使用其模型",
      unsupported: "需要更新才能共享模型",
      denied: "那台电脑已关闭模型共享",
      noRunnableModel: "其上暂无可在此处启动智能体的模型。",
    },
    stateSuffix: {
      ready: "正在共享模型",
      loading: "正在检查…",
      offline: "离线",
      unsupported: "需要更新",
      denied: "共享已关闭",
    },
    blocked: {
      hostUnsupported: "更新这台电脑，才能运行来自另一台电脑的模型。",
      hostDisconnected: "连接到这台电脑以启动远程智能体。",
      noComputer: "配对另一台电脑，以使用在其上运行的模型。",
      noSharing: "在另一台电脑上开启模型共享。",
      noTask: "请先描述任务。",
      chooseComputer: "选择提供模型的电脑。",
      chooseModel: "从那台电脑中选择一个模型。",
      modelNotSaved: "正在这台电脑上保存该模型。请稍后重试。",
    },
    runsOnLabel: "运行于",
    noSharingDetail: "还没有电脑与这台电脑共享模型。",
  },
  manager: {
    title: "管理器",
  },
  backgroundProcesses: {
    title: "后台",
    scope: "此对话中的原生 shell 命令。",
    unavailable: "后台进程状态不可用。请检查连接后刷新。",
    unsupported: "此提供商不支持后台进程控制。",
    stopUnsupported: "此提供商无法停止单个进程。",
    refresh: "刷新",
    stateRunning: "运行中",
    stateUnavailable: "状态不可用",
    shell: "Shell 命令 {{number}}",
    stop: "停止",
    stopping: "正在停止…",
  },
  compareImplementations: {
    title: "比较实现方案",
    experimental: "实验性",
    hint: "让两个智能体在各自独立的 worktree 中尝试同一任务。关闭此功能后，已保存的比较仍然可用。",
    startEntry: "尝试两种方式",
    savedEntry: "已保存的比较",
    back: "返回工作区",
    readOnly: "此实验已关闭。已保存的比较为只读；运行记录仍保留在各自的工作区中。",
    unavailable: "要使用比较功能，请在你拥有的已连接电脑上打开一个项目。",
    loading: "正在加载已保存的比较…",
    task: "任务",
    taskPlaceholder: "描述两个智能体都应尝试的任务",
    profile: "方案 {{side}} 配置",
    profilePlaceholder: "选择智能体配置",
    noProfiles: "请在“设置 > AI 与智能体 > 智能体软件”中配置智能体配置。",
    cost: "两次运行大约会使用两倍的提供商用量。每次运行都在各自的 worktree 中进行。",
    cleanBase: "请从包含已提交更改的干净分支开始。未提交的文件不会被复制。",
    start: "开始两次运行",
    refresh: "刷新运行",
    empty: "此工作区没有已保存的比较。",
    approach: "方案 {{side}}",
    base: "基准 {{head}} · 目标 {{branch}}",
    openRun: "打开运行",
    changes: "更改",
    stop: "停止此次运行",
    use: "采用此方案",
    useTitle: "整合方案 {{side}}？",
    useMessage:
      "将此方案已提交的更改合并到 {{branch}}。两次运行都必须已停止，且两个检出都必须是干净的。另一个 worktree 会被保留。",
    cancel: "取消",
    archive: "归档另一次运行",
    archiveTitle: "归档另一次运行？",
    archiveMessage:
      "归档其智能体和工作区。Amble 可能会移除这个受管理的 worktree。未提交的更改需要先在该工作区中恢复。",
    recovery: "打开这些运行以检查未知结果或解决 Git 冲突。不会自动重试任何操作。",
    refreshFirst: "停止两次运行，查看“更改”和测试结果，然后先刷新运行再做选择。",
    historicalTests: "测试：{{status}} · 记录于 {{time}} · 当前内容未经验证",
    noTests: "测试：不可用。请在此次运行的工作区中运行测试。",
    needsInput: "需要你的输入",
    testStatuses: {
      running: "运行中",
      passed: "已通过",
      failed: "失败",
      cancelled: "已取消",
      unknown: "未知",
    },
    diffLoading: "正在加载更改…",
    diffUnavailable: "无法获取更改。请打开此次运行的“更改”视图，检查访问权限和限制。",
    diffEmpty: "相对于所记录的基准，没有报告任何更改。",
    operationError: "比较操作未能完成（{{code}}）。继续之前，请检查这台电脑和两个工作区。",
    phases: {
      preparing: "正在准备 worktree",
      running: "运行已开始",
      review: "可以比较",
      integrating: "整合结果待定",
      integrated: "所选方案已整合",
      unknown: "结果未知",
    },
    statuses: {
      pending: "等待分配",
      prepared: "Worktree 已就绪",
      starting: "正在启动",
      initializing: "正在初始化",
      running: "工作中",
      idle: "已停止",
      error: "运行出错",
      closed: "已关闭",
      unknown: "未知",
      archived: "已归档",
    },
  },
  verificationRuns: {
    refresh: "刷新历史",
    linkConversation: "关联当前对话",
    offline: "连接到这台电脑以查看已保存的测试运行。",
    denied: "此工作区已无法访问已保存的运行记录。",
    artifactCaptured: "捕获于 {{time}}",
    referenceSaved: "引用于 {{time}}",
    title: "已保存的测试运行",
    localOnly: "保存在此设备上。结果仅为历史记录；当前内容未经验证。",
    empty: "此工作区没有已保存的测试运行。",
    checking: "正在检查访问权限？",
    unavailable: "VERIFICATION_RUNS_UNAVAILABLE ？ 无法通过此连接访问已保存的运行记录。",
    saveFailed: "VERIFICATION_RUNS_SAVE_FAILED ？ 无法保存历史记录。回执已保留以便重试。",
    latest: "最新运行",
    select: "查看此次运行",
    selected: "已选择查看",
    forget: "忘记",
    forgetTitle: "忘记此已保存的运行？",
    forgetMessage: "移除此设备上保存的元数据。测试、对话和文件会保留。",
    cancel: "取消",
    openConversation: "打开对话",
    openArtifact: "预览已保存的产物",
    refsUnavailable: "已保存的引用不可用，或已不再获得授权。",
    link: "关联所选截图",
    linked: "已关联所选的已保存引用。",
    missing: "未发送或缺失的截图无法保存为历史引用。",
    pending: "未报告结果",
    captured: "保存于 {{time}}",
    finished: "完成于 {{time}}",
    started: "开始于 {{time}}",
  },
  artifactsLibrary: {
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
    },
  },
  branchSwitcher: {
    uncommittedMessage: "你有未提交的变更。切换分支前要先贮藏（stash）吗？",
    stashAndSwitch: "贮藏（stash）并切换",
    failedToStash: "贮藏（stash）变更失败",
    restoreStashTitle: "恢复已贮藏（stash）的变更？",
    restoreStashMessage: "此分支有上一会话贮藏（stash）的变更。要恢复它们吗？",
    stashRestored: "已恢复贮藏（stash）的变更",
  },
};
