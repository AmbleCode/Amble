/** Ukrainian strings for English keys added in 0.2.8, including the few and many plural forms. */
export const ukRelease028Gaps = {
  schedules: {
    title: "Розклади",
    active: "Активні",
    ended: "Завершені",
    empty: "Немає активних розкладів",
    emptyHint: "Розклади запускають агентів із заданою періодичністю.",
    noEnded: "Немає завершених розкладів",
    loadFailed: "Не вдалося завантажити розклади",
    connecting: "Підключення триває",
    docs: "Переглянути документацію",
    new: "Новий розклад",
    edit: "Редагувати розклад",
    editHeartbeat: "Редагувати heartbeat",
    create: "Створити розклад",
    save: "Зберегти зміни",
    name: "Назва",
    nameLabel: "Назва розкладу",
    optional: "Необов’язково",
    prompt: "Запит",
    promptHint: "Що агент має робити під час кожного запуску?",
    maxRuns: "Макс. запусків",
    unlimited: "Без обмежень",
    archive: "Архівувати після завершення",
    cadence: "Періодичність",
    selectCadence: "Виберіть періодичність",
    cron: "Вираз Cron",
    custom: "Власний Cron",
    minute: "Щохвилини",
    hour: "Щогодини",
    hourAt: "Щогодини о :{{minute}}",
    dailyAtNine: "Щодня о 9:00",
    weekdaysAtNine: "У будні о 9:00",
    mondaysAtNine: "По понеділках о 9:00",
    at: "{{day}} о {{time}} {{timezone}}",
    daily: "Щодня",
    weekdays: "У будні",
    weekends: "На вихідних",
    sunday: "По неділях",
    monday: "По понеділках",
    tuesday: "По вівторках",
    wednesday: "По середах",
    thursday: "По четвергах",
    friday: "По п’ятницях",
    saturday: "По суботах",
    selectHost: "Виберіть хост",
    selectProject: "Виберіть проєкт",
    hostFirst: "Спочатку виберіть хост.",
    searchProjects: "Пошук проєктів...",
    thinking: "Міркування",
    selectThinking: "Виберіть рівень міркування",
    mode: "Режим",
    selectMode: "Виберіть режим",
    defaultMode: "Типовий режим",
    noModes: "Для цієї моделі немає доступних режимів.",
    selectIsolation: "Виберіть рівень ізоляції",
    target: "Ціль",
    agentUnavailable: "Агент недоступний",
    untitledAgent: "Агент без назви",
    noHosts: "Хостів не знайдено",
    noProjects: "Проєктів не знайдено",
    noThinking: "Рівнів міркування не знайдено",
    noModeOptions: "Режимів не знайдено",
    noIsolation: "Варіантів ізоляції не знайдено",
    noCadences: "Періодичностей не знайдено",
    retry: "Спробувати ще раз",
    hostLoadFailed: "Не вдалося завантажити розклади",
  },
  shell: {
    commandCenter: {
      modelPlaceholder: "Пошук моделей...",
      profilePlaceholder: "Пошук профілів...",
      themePlaceholder: "Пошук тем...",
      clearSearch: "Очистити пошук",
      agent: "Агент",
      searchFiles: "Пошук файлів",
      switchModel: "Змінити модель",
      applyProfile: "Застосувати профіль",
      changeTheme: "Змінити тему",
      themeSearchKeywords: "тема змінити тему перемкнути тему вигляд колір оформлення",
    },
  },
  composer: {
    attachments: {
      untitledImage: "Зображення",
      kindImage_one: "{{count}} зображення",
      kindImage_few: "{{count}} зображення",
      kindImage_many: "{{count}} зображень",
      kindImage_other: "{{count}} зображення",
    },
    errors: {
      sendConnectionLost:
        "З’єднання втрачено. Amble не зміг підтвердити, що ваше повідомлення надіслано.",
    },
  },
  archivedAgents: {
    empty: "Немає архівованих агентів",
    showAll: "Показати всі",
    loading: "Завантаження...",
    loadFailed: "Не вдалося завантажити архівованих агентів: {{message}}",
  },
  message: {
    dictation: {
      empty: {
        noAudio: "Звук не записано. Можливо, мікрофон використовує інший застосунок?",
        noTranscript: "Транскрипцію не отримано. Торкніться «Повторити», щоб спробувати ще раз.",
      },
    },
    waitingOnAgents: "Очікування агентів",
    agentHeartbeats: {
      title: "Heartbeats",
      pillOne: "1 heartbeat",
      pillMany: "Heartbeats: {{count}}",
      next: "наступний {{time}}",
      paused: "Призупинено",
      runNow: "Запустити зараз",
      pause: "Призупинити",
      resume: "Відновити",
      manage: "Керувати heartbeats",
    },
  },
  workspace: {
    route: {
      recovery: {
        archived: "В архіві",
        archivedAgo: "Архівовано {{time}}",
        branch: "Гілка",
        unarchivingAction: "Розархівування...",
      },
    },
    tabs: {
      actions: {
        reopenClosedTab: "Відкрити закриту вкладку знову",
      },
      toasts: {
        agentArchived: "Агента архівовано",
        agentsArchivedCount: "Архівовано агентів: {{count}}",
        undoArchive: "Скасувати",
      },
    },
    git: {
      actions: {
        archiveWarning: {
          runningAgent:
            "Буде зупинено запущеного агента: {{count}} (скасування не відновить зупинений хід)",
          runningAgents:
            "Буде зупинено запущених агентів: {{count}} (скасування не відновить зупинений хід)",
          uncommittedFileDeleted: "Буде остаточно видалено незакомічений файл: {{count}}",
          uncommittedFilesDeleted: "Буде остаточно видалено незакомічених файлів: {{count}}",
          reasonWithDiffStat: "{{reason}} ({{diffStat}})",
          folderItemDeleted: "Буде остаточно видалено елемент у папці: {{count}}",
          folderItemsDeleted: "Буде остаточно видалено елементів у папці: {{count}}",
          unpushedSubmoduleCommit:
            "Буде остаточно видалено невідправлених комітів у підмодулях: {{count}}",
          unpushedSubmoduleCommits:
            "Буде остаточно видалено невідправлених комітів у підмодулях: {{count}}",
          checkFailed: "Не вдалося перевірити цей робочий простір: {{message}}",
          pluginWarning: "{{plugin}}: {{warning}}",
        },
      },
    },
  },
  sidebar: {
    statusBucket: {
      waiting: "Очікують",
    },
    display: {
      sort: {
        status: "Стан",
        statusChange: "Зміна стану",
      },
      show: {
        waitingCount: "Кількість очікуючих",
        heartbeats: "Heartbeats",
      },
    },
    archived: {
      unarchiving: "Розархівування",
      showAll: "Показати всі",
    },
    noProject: {
      title: "Без проєкту",
      createWorkspace: "Створити новий робочий простір без проєкту",
    },
    plugins: {
      title: "Плагіни",
    },
    workspaces: {
      title: "Робочі простори",
    },
    project: {
      confirmations: {
        removeMessageWithWorkspaces:
          "Вилучити «{{projectName}}»?\n\nБуде архівовано: {{workspaces}}, а термінали буде закрито. Файли на диску не зміняться.",
        removeMessageWithAgents:
          "Вилучити «{{projectName}}»?\n\nБуде архівовано: {{workspaces}} і {{agents}}, а термінали буде закрито. Файли на диску не зміняться.",
        removeMessageWithRunningAgents:
          "Вилучити «{{projectName}}»?\n\nБуде архівовано: {{workspaces}}, і зупинено: {{runningAgents}} (архівування: {{agents}}, а термінали буде закрито). Файли на диску не зміняться.",
        removeMessageDisposingWorktrees:
          "Вилучити «{{projectName}}»?\n\nБуде архівовано: {{workspaces}}, термінали буде закрито, а робочі дерева Amble вилучено. Папка вашого проєкту не зміниться.",
        removeMessageDisposingWorktreesWithAgents:
          "Вилучити «{{projectName}}»?\n\nБуде архівовано: {{workspaces}} і {{agents}}, термінали буде закрито, а робочі дерева Amble вилучено. Папка вашого проєкту не зміниться.",
        removeMessageWithWarnings: "Вилучити «{{projectName}}»?\n\n{{warnings}}",
        workspaceCount_one: "{{count}} робочий простір",
        workspaceCount_few: "{{count}} робочі простори",
        workspaceCount_many: "{{count}} робочих просторів",
        workspaceCount_other: "{{count}} робочого простору",
        agentCount_one: "{{count}} агент",
        agentCount_few: "{{count}} агенти",
        agentCount_many: "{{count}} агентів",
        agentCount_other: "{{count}} агента",
        runningAgentCount_one: "{{count}} запущений агент",
        runningAgentCount_few: "{{count}} запущені агенти",
        runningAgentCount_many: "{{count}} запущених агентів",
        runningAgentCount_other: "{{count}} запущеного агента",
      },
    },
    workspace: {
      actions: {
        showMoreCount: "Показати ще {{count}}",
      },
      toasts: {
        archivedDirectoryLeftBehind:
          "Робочий простір архівовано. Його папка все ще на диску: {{path}}",
      },
    },
    heartbeatCount_one: "Heartbeats: {{count}}",
    heartbeatCount_few: "Heartbeats: {{count}}",
    heartbeatCount_many: "Heartbeats: {{count}}",
    heartbeatCount_other: "Heartbeats: {{count}}",
  },
  newWorkspace: {
    fields: {
      noProject: "Без проєкту",
    },
    errors: {
      noProjectUnsupported: "Оновіть хост, щоб запускати робочий простір без проєкту.",
    },
  },
  hostRefusal: {
    passwordRequired: {
      title: "Потрібен пароль",
      description: "Введіть пароль цього хоста, щоб під’єднатися.",
    },
    incorrectPassword: {
      title: "Неправильний пароль",
      description: "Неправильний пароль. Перевірте його та спробуйте ще раз.",
    },
    updateRequired: {
      title: "Оновіть Amble, щоб під’єднатися",
      incompatibleDescription: "Цей хост вимагає новішої версії Amble.",
      unsupportedAuthDescription:
        "Цей хост вимагає спосіб входу, який ця версія Amble не підтримує.",
    },
    pairingRequired: {
      title: "Потрібне сполучення",
      description: "Знову сполучіть цей пристрій з хостом, щоб під’єднатися.",
    },
    refusedByHost: {
      title: "{{hostName}} відхилив з’єднання",
      description: "Перевірте налаштування цього хоста й повторіть спробу.",
    },
    messageFromHost: "Повідомлення від {{hostName}}: «{{message}}»",
    shortStatus: {
      passwordRequired: "Потрібен пароль",
      updateRequired: "Потрібне оновлення",
      pairingRequired: "Потрібне сполучення",
      refused: "Відхилено",
    },
    actions: {
      enterPassword: "Ввести пароль",
      pairLink: "Вставити посилання для сполучення",
      scanQr: "Сканувати QR-код",
      checkForUpdates: "Перевірити оновлення",
    },
    passwordSheet: {
      title: "Пароль для {{hostName}}",
      label: "Пароль",
      placeholder: "Введіть пароль хоста",
      connect: "Під’єднатися",
      connecting: "Під’єднання...",
      requiredError: "Введіть пароль, щоб продовжити.",
    },
  },
  rewind: {
    errors: {
      missingImages: "Не вдалося відновити деякі зображення.",
    },
  },
  subagents: {
    pillLabelWaiting: "Очікують: {{count}}",
  },
  providerUsage: {
    timing: {
      deferredRetry: "Перевищено ліміт · повтор через {{duration}}",
    },
  },
  settings: {
    loadFailed: "Не вдалося завантажити налаштування",
    manageHosts: "Керувати хостами",
    plugins: {
      gallery: {
        details: {
          appCompatibility: "Сумісність із застосунком",
        },
      },
      status: {
        required: "обов’язковий",
      },
      required: {
        label: "Обов’язковий",
        description: "Зупиняти демон, якщо цей плагін збоїть",
        saving: "Збереження…",
      },
      feedback: {
        required: "{{name}} позначено як обов’язковий",
        unrequired: "{{name}} більше не обов’язковий",
      },
    },
    appearance: {
      theme: {
        options: {
          nikus: "Nikus",
        },
      },
      sidebar: {
        plugins: {
          title: "Плагіни",
        },
        more: {
          title: "Меню «Більше»",
        },
      },
    },
    shortcuts: {
      captureRefused:
        "Ця комбінація клавіш працює під час введення тексту, тому потрібні Ctrl, Cmd або Alt.",
      collidesWith: "Також використовується для: {{actions}}",
      help: {
        reopenClosedTab: "Відкрити закриту вкладку знову",
      },
    },
    host: {
      badges: {
        routedVia: "Через {{origin}}",
      },
      connectionKinds: {
        localSocket: "Локальний сокет",
        localPipe: "Локальний канал",
        localhost: "Localhost",
        localOwner: "Локальний зв’язок власника",
        localApp: "Локальний зв’язок застосунку",
      },
      connectionHints: {
        localOwner: "Лише для вашого облікового запису",
        localApp: "Звичайне локальне підключення Amble",
      },
      workspaces: {
        archiveAfterMerge: {
          label: "Архівувати робочі простори зі злитими PR",
          description:
            "Автоматично архівувати чисті робочі простори Amble після злиття їхнього pull request",
        },
      },
      terminalAgents: {
        title: "Термінальні агенти",
        hooks: {
          label: "Увімкнути хуки термінальних агентів",
          description:
            "Отримуйте сповіщення та стан від термінальних агентів. Це встановлює хуки у файли конфігурації ваших агентів.",
        },
      },
    },
    project: {
      dangerZone: "Небезпечна зона",
      removeHint: "Вилучає цей проєкт з Amble, не видаляючи файли на диску",
    },
  },
};
