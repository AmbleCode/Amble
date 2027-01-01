/** Ukrainian strings that the English catalog has and the Ukrainian catalog was missing. */
export const ukCatalogGaps = {
  pluginCombobox: {
    searching: "Пошук…",
    empty: "Немає результатів",
    failed: "Не вдалося виконати пошук: {{message}}",
  },
  shell: {
    commandCenter: {
      placeholderWithoutFiles: "Пошук робочих просторів і дій...",
      workspacePlaceholder: "Пошук робочих просторів...",
      actionPlaceholder: "Пошук дій...",
      recentWorkspaces: "Нещодавні робочі простори",
      tabs: {
        all: "Усі",
        workspaces: "Робочі простори",
        files: "Файли",
        actions: "Дії",
      },
    },
  },
  changelog: {
    showAllChanges: "Показати всі зміни",
    hideAllChanges: "Приховати всі зміни",
  },
  newWorkspace: {
    intents: {
      label: "Як почати",
      change: "Чат",
      changeDescription: "Опишіть ідею, виправте проблему або поставте запитання.",
      try: "Перегляд",
      tryDescription: "Відкрийте перегляд застосунку, не запускаючи агента.",
      terminal: "Термінал",
      terminalDescription: "Виконайте команду або відкрийте порожню оболонку.",
    },
  },
  providerUsage: {
    account: {
      weeklyRemaining: "{{percent}}% залишилося на тиждень",
      monthlyRemaining: "{{percent}}% залишилося на місяць",
      usageFailed: "Не вдалося завантажити використання",
      weeklyUnavailable: "Тижневе використання недоступне",
      drawerLabel: "{{account}}, {{summary}}",
    },
    host: "Хост",
    reorderCard: "Змінити порядок {{source}}",
  },
  settings: {
    plugins: {
      gallery: {
        tabs: {
          installed: "Встановлені",
          installedCount: "Встановлено · {{count}}",
          browse: "Огляд",
        },
        search: {
          installed: "Пошук серед встановлених",
          browse: "Пошук плагінів",
          clear: "Очистити пошук",
        },
        filters: {
          category: "Категорія",
          allCategories: "Усі категорії",
          sort: "Сортування",
          popular: "Найбільше встановлень",
          recent: "Нещодавно оновлені",
          name: "Назва",
        },
        sections: {
          updates: "Оновлення",
          installed: "Встановлені",
          featured: "Рекомендовані",
          all: "Усі плагіни",
          overview: "Огляд",
          details: "Деталі",
        },
        installs: "Встановлень: {{installs}}",
        installs_one: "{{installs}} встановлення",
        menu: "Інші дії з плагіном",
        actions: {
          install: "Встановити",
          installing: "Встановлення…",
          installed: "Встановлено",
          retry: "Повторити",
          update: "Оновити",
          updating: "Оновлення…",
          updateAll: "Оновити все",
          turnOn: "Увімкнути",
          turnOnAll: "Увімкнути сторонні плагіни",
          turnOff: "Вимкнути сторонні плагіни",
          installFromSource: "Встановити з джерела",
          submit: "Надіслати плагін",
          repository: "Репозиторій",
          showMore: "Показати більше",
          browse: "Огляд плагінів",
        },
        accounts: {
          title: "Дозволити під’єднані облікові записи",
          description:
            "Дозволяє цьому плагіну читати облікові записи, збережені в «Налаштування > Інтеграції» на цьому комп’ютері, зокрема їхні токени доступу. Дозволяйте лише плагінам, яким довіряєте. Після зміни плагін перезапускається.",
        },
        off: { title: "Сторонні плагіни вимкнено на {{host}}" },
        empty: { noMatches: "Немає відповідних плагінів" },
        directory: {
          errorTitle: "Не вдалося завантажити каталог плагінів",
          update: "Оновіть цей хост, щоб переглядати плагіни",
        },
        install: {
          title: "Встановити {{name}}?",
          sourceTitle: "Встановлення з джерела",
          author: "Автор",
          source: "Джерело",
          version: "Версія",
          warningTitle: "Працює з вашим доступом на {{host}}",
          warningDescription: "Плагіни не ізольовані. Встановлюйте лише код, якому довіряєте.",
          turnsOn: "Плагіни не ізольовані. Встановлення також вмикає сторонні плагіни.",
        },
        update: {
          updated: "{{name}} оновлено",
          updatedMany: "Оновлено плагінів: {{count}}",
        },
        details: {
          license: "Ліцензія",
          updated: "Оновлено",
          openImage: "Відкрити зображення",
          previousImages: "Попередні знімки екрана",
          nextImages: "Наступні знімки екрана",
        },
        missing: "Цей плагін не встановлено або не додано до списку",
      },
      removeConfirmLocalMessage: "Його налаштування видаляються. Папка залишається на диску.",
    },
    host: {
      daemon: {
        repair: {
          title: "Відновлення",
          hint: "Amble сам продовжує спроби. Повторно перевіряє збережені адреси цього комп'ютера, а для комп'ютерів, прив'язаних до облікового запису, оновлює спосіб підключення до нього.",
          action: "Відновити",
          repairing: "Відновлення…",
          retryIn: "Повторити через {{seconds}} с",
          connected: "Підключено через {{route}}.",
          connectedLatency: "Підключено через {{route}} ({{latency}}).",
          unknownRoute: "збережена адреса",
          passwordRequired: "Цьому комп'ютеру потрібен пароль для підключення.",
          incorrectPassword: "Збережений пароль не прийнято.",
          stillOffline: "Усе ще офлайн. Перевірте, що комп'ютер увімкнено і Amble працює.",
          error: "Не вдалося відновити: {{message}}",
        },
      },
    },
    aiAgents: {
      tools: {
        row: {
          oauthSignIn: "Увійти…",
          oauthSignInAgain: "Увійти знову…",
          oauthDisconnect: "Вийти",
          oauthConnected: "Ви ввійшли",
          oauthPending: "Завершіть вхід у браузері на {{computer}}…",
          oauthNeedsSignIn: "Термін входу минув. Виберіть «Увійти знову».",
          oauthFailed: "Вхід не завершено ({{code}}).",
          oauthPrivateTitle: "Використати приватну адресу?",
          oauthPrivateBody:
            "{{address}} міститься на вашому комп'ютері чи у вашій мережі або не використовує https. Продовжуйте, лише якщо це ваш сервер або ви йому довіряєте. Через http інші в мережі можуть прочитати ваші дані входу.",
        },
      },
    },
  },
  taskConnections: { useConnections: "Використовувати з'єднання" },
  scheduleForm: {
    makeChanges: "Змініть завдання або періодичність, щоб зберегти цей розклад.",
    chooseHost: "Виберіть комп'ютер, щоб створити цей розклад.",
    chooseProject: "Виберіть проєкт, щоб створити цей розклад.",
    chooseAgent: "Виберіть агента, щоб створити цей розклад.",
    describeTask: "Опишіть завдання для розкладу.",
    chooseWorkspace: "Виберіть доступний робочий простір.",
    chooseModel: "Виберіть доступну модель.",
    checkCadence: "Перевірте періодичність розкладу.",
    availability: "Ваш комп'ютер має бути доступний під час виконання завдання.",
  },
} as const;

/** Ukrainian strings for English keys added in 2026-11. */
export const ukIntakeGaps = {
  shell: {
    commandCenter: {
      copyBrowserHostName: "Копіювати ім’я хоста браузера",
    },
  },
  message: {
    actions: {
      turnStats: "Статистика ходу",
    },
    dictation: {
      insecureContext: "Відкрийте Amble через HTTPS або localhost, щоб користуватися мікрофоном.",
      unsupported: "Диктування недоступне в цьому браузері.",
      noMicrophone: "Підключіть мікрофон і спробуйте ще раз.",
      permissionDenied: "Дозвольте доступ до мікрофона й спробуйте ще раз.",
      startFailed: "Не вдалося почати диктування. Спробуйте ще раз.",
    },
    backgroundWork: {
      heartbeat: "Heartbeat",
    },
  },
  workspace: {
    git: {
      actions: {
        unavailable: {
          pushUpstreamGone:
            "Надсилання недоступне, бо гілки, яку відстежує ця гілка, більше не існує",
        },
      },
    },
  },
  newWorkspace: {
    isolation: {
      existing: "Наявний worktree",
    },
    errors: {
      branchInProjectDirectory:
        "Гілку {{branch}} уже відкрито в каталозі проєкту. Виберіть «Каталог проєкту», щоб працювати з нею, або створіть від неї нову гілку.",
      branchInWorktree:
        "Гілку {{branch}} уже відкрито в {{path}}. Виберіть цей worktree в розділі «Наявний worktree» або створіть від неї нову гілку.",
    },
    tooltips: {
      worktree: "Виберіть worktree для роботи",
    },
    refPicker: {
      searchPullRequests: "Пошук pull request",
      searchPullRequests_mr: "Пошук merge request",
      branches: "Гілки",
      pullRequests: "Pull request",
      pullRequests_mr: "Merge request",
      pullRequestsShort: "PR",
      pullRequestsShort_mr: "MR",
      branchOff: "Відгалузити",
      checkout: "Перемкнутися",
      branchOffHint: "Почати нову гілку від неї",
      checkoutHint: "Працювати з нею безпосередньо",
      base: "Основа",
      from: "від",
      branch: "Гілка",
      pullRequest: "Pull request",
      pullRequest_mr: "Merge request",
      inProjectDirectory: "У каталозі проєкту",
      inWorktree: "У worktree",
    },
    worktreePicker: {
      title: "Worktree",
      searchPlaceholder: "Пошук worktree",
      empty: "Немає відповідних worktree.",
    },
  },
  onboarding: {
    setup: {
      steps: {
        plugins: {
          label: "Плагіни",
          designHint: "Проєктуйте інтерфейси й створюйте макети разом зі своїми агентами.",
          videoHint: "Монтуйте відео на головній панелі, а агенти Amble допомагатимуть.",
          title: "Доповнення",
          description:
            "Виберіть доповнення для завантаження. Пізніше їх можна додати або вилучити в розділі «Налаштування > Плагіни».",
          none: "Зараз немає доповнень для завантаження. Пізніше їх можна знайти в розділі «Налаштування > Плагіни».",
          failed:
            "Деякі доповнення не встановилися. Спробуйте ще раз або вимкніть їх, щоб пропустити.",
          installed: "Уже є на цьому комп’ютері",
          installing: "Завантаження та встановлення…",
          done: "Встановлено",
          skipped: "Пропущено. Встановити можна пізніше в розділі «Налаштування > Плагіни».",
          retry: "Спробувати ще раз",
          later:
            "Цей комп’ютер не може завантажувати доповнення звідси. Встановіть їх пізніше в розділі «Налаштування > Плагіни».",
        },
      },
    },
  },
  providerUsage: {
    sources: "Джерела",
    sourcesCount: "{{shown}} з {{total}}",
    providerInactive: "Постачальник неактивний",
    allSourcesHidden: "Джерела використання не показано",
    chooseSources: "Вибрати джерела",
    timing: {
      limitReached: "Ліміт досягнуто",
      mayHaveRunOut: "Можливо, вичерпано",
      runsOutAt: "вичерпається {{time}}",
    },
  },
  settings: {
    voice: {
      speed: "Швидкість",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "Американська англійська",
          british: "Британська англійська",
          spanish: "Іспанська",
          french: "Французька",
          hindi: "Гінді",
          italian: "Італійська",
          japanese: "Японська",
          portuguese: "Португальська",
          chinese: "Китайська",
          german: "Німецька",
        },
        addonHint:
          "Звучить природно з доповненням для вимови. Без нього Amble читає текст латиницею з англійською вимовою й не вміє читати писемність гінді.",
        unsupportedHint:
          "Японська та китайська поки що не підтримуються. Amble читає текст латиницею з англійською вимовою й не вміє читати цю писемність.",
        genders: {
          female: "жіночий",
          male: "чоловічий",
        },
      },
    },
    appearance: {
      layout: {
        contentWidthDefault: "Типова",
        contentWidthWide: "Широка",
        contentWidthFull: "Повна",
        contentWidthCustom: "Власна ширина · {{width}} пікс.",
        pillsPosition: "Розташування плашок",
        pillsPositionHint:
          "Де показувати завдання, субагентів і зміни: над полем вводу чи вгорі чату",
        pillsPositionBottom: "Над полем вводу",
        pillsPositionTop: "Угорі чату",
      },
    },
    shortcuts: {
      help: {
        toggleModelPicker: "Перемкнути вибір моделі",
        cycleEffort: "Змінити рівень зусиль",
      },
    },
    host: {
      appearance: {
        icon: {
          auto: "Авто",
          autoDetected: "Авто ({{icon}})",
          options: {
            desktop: "Настільний ПК",
            mini: "Міні-ПК",
            workstation: "Робоча станція",
            cloud: "Хмара",
            container: "Контейнер",
            board: "Одноплатний ПК",
            terminal: "Термінал",
          },
        },
      },
      connectionKinds: {
        local: "Локально",
        relay: "Ретранслятор",
        tailscale: "Tailscale",
        ssh: "SSH",
        direct: "Напряму",
        routed: "Через",
      },
    },
    providers: {
      list: {
        add: "Постачальник",
        updatingTo: "Оновлення до {{version}}...",
      },
      detail: {
        backToProviders: "Назад до постачальників",
        notOnHost: "Цього постачальника немає на цьому комп’ютері",
        enabled: "Увімкнено",
        unavailableTitle: "{{name}} недоступний",
        troubleshooting: "Усунення несправностей",
        status: "Стан постачальника",
        checked: "Перевірено {{time}}",
        diagnosticReport: "Діагностичний звіт",
        docs: "Документація",
        dangerZone: "Небезпечна зона",
        removeHint: "Видаляє цього постачальника з config.json",
      },
      models: {
        noCustom: "Немає власних моделей",
        title: "Моделі",
      },
      installation: {
        title: "Встановлення",
        version: "Версія",
        installed: "Встановлено",
        notInstalled: "Не встановлено",
        install: "Встановити",
        checking: "Перевірка...",
        failed: "Не вдалося перевірити це встановлення",
        updates: "Оновлення",
        upToDate: "Актуальна версія",
        updateAvailable: "Доступне оновлення",
        updateInstructions: "Інструкції з оновлення",
        update: "Оновити",
        updating: "Оновлення...",
        updated: "Оновлено",
        updateFailed: "Не вдалося оновити",
        outputTruncated: "Попередній вивід відкинуто.",
        updatesFailed: "Не вдалося перевірити оновлення",
        installInstructions: "Інструкції зі встановлення",
      },
    },
  },
};

// Ukrainian for English keys added later. Machine-drafted on
// 2026-11-26 using the terms already in this catalog; not yet reviewed by a Ukrainian speaker.
export const ukAmble0175Gaps = {
  shell: {
    commandCenter: {
      profileGroupLabel: "Профіль",
      profileSearchKeywords: "профіль застосувати профіль профіль агента пресет",
    },
  },
  agentPanel: {
    archived: {
      unarchiving: "Розархівування…",
    },
  },
  message: {
    actions: {
      copyQuote: "Копіювати цитату",
    },
  },
  workspace: {
    git: {
      actions: {
        archiveWarning: {
          bulkTitle: "Архівувати робочі простори ({{count}})?",
          bulkWorkspaceReason: "{{workspaceName}}: {{reason}}",
        },
      },
    },
  },
  sidebar: {
    workspace: {
      actions: {
        select: "Вибрати",
      },
      selection: {
        count: "Вибрано: {{count}}",
        exit: "Вийти з режиму вибору",
      },
      toasts: {
        archiveMultipleFailed: "Не вдалося архівувати робочі простори ({{count}})",
        archivedCount: "Архівовано робочих просторів: {{count}}",
      },
    },
  },
  desktop: {
    updates: {
      status: {
        downloadingVersionProgress: "Завантаження {{version}}… {{percent}}%",
        downloadingProgress: "Завантаження оновлення застосунку… {{percent}}%",
        pendingWithVersionProgress: "Знайдено оновлення: {{version}}. Завантаження… {{percent}}%",
        pendingWithVersionProgressAndLastChecked:
          "Знайдено оновлення: {{version}}. Завантаження… {{percent}}% Востаннє перевірено о {{time}}.",
        downloadAvailableWithVersion: "Доступне оновлення: {{version}}",
        downloadAvailableWithVersionAndLastChecked:
          "Доступне оновлення: {{version}}. Востаннє перевірено о {{time}}.",
        downloadAvailable: "Доступне оновлення застосунку.",
        downloadAvailableWithLastChecked:
          "Доступне оновлення застосунку. Востаннє перевірено о {{time}}.",
      },
      callout: {
        downloadingTitle: "Завантаження оновлення",
        downloadingAction: "Завантаження…",
        downloadAndRestart: "Завантажити",
        downloadingVersionDescription: "Завантаження {{version}}… {{percent}}%",
        downloadingDescription: "Завантаження оновлення… {{percent}}%",
        versionAvailable: "Версія {{version}} доступна для завантаження.",
        newVersionAvailable: "Нова версія доступна для завантаження.",
      },
    },
  },
  modelSelector: {
    models: "Моделі",
    profileSaved: "Збережено «{{name}}»",
    undo: "Скасувати",
    undoProfileSave: "Скасувати збереження профілю",
  },
  settings: {
    sections: {
      hosts: "Хости",
      chatAndPanes: "Чат і панелі",
    },
    clientHosts: {
      title: "Збережені хости",
      info: "Хости, до яких підключається цей пристрій. Назви, значки, позначки й маршрути тут впливають лише на цей пристрій.",
      backToHosts: "Назад до хостів",
      routesTitle: "Як підключається цей пристрій",
      routesInfo:
        "Збережені маршрути, якими цей пристрій підключається до цього хоста. Amble вибирає найшвидший доступний маршрут.",
      addRoute: "Додати маршрут",
      activeRoute: "Активний",
    },
    notifications: {
      enabled: {
        label: "Увімкнути сповіщення",
        description: "Отримуйте на цьому пристрої сповіщення від агентів, терміналів і плагінів",
        pausedDescription: "Усі сповіщення на цьому пристрої, зокрема від плагінів, призупинено",
      },
      events: {
        title: "Події",
        agentPermission: {
          label: "Агенту потрібен дозвіл",
          description: "Підтвердження, плани та запитання",
        },
        agentError: {
          label: "Помилка агента",
          description: "Коли агент зупиняється через помилку",
        },
        agentFinished: {
          label: "Агент завершив роботу",
          description: "Коли агент завершує хід",
        },
        terminalNeedsInput: {
          label: "Термінал очікує введення",
          description: "Коли команда в терміналі очікує введення",
        },
        terminalFinished: {
          label: "Команду в терміналі завершено",
          description: "Коли команда в терміналі завершується",
        },
      },
      plugins: {
        title: "Плагіни",
        enabled: {
          label: "Сповіщення плагінів",
          description: "Дозволити встановленим плагінам надсилати сповіщення",
        },
        empty: "Тут з’являться встановлені плагіни, щоб кожен можна було вимкнути окремо",
      },
      hidePreviews: {
        label: "Приховувати попередній перегляд сповіщень",
        description:
          "Сповіщення на телефоні та в браузері не показують повідомлень, команд і шляхів",
      },
      legacyHidePreviewsHostTitle: "Оновіть комп’ютер, щоб приховати перегляд",
      legacyHidePreviewsHostHint: "Комп’ютер зі старою версією досі надсилає повний текст",
      legacyHostTitle: "Оновіть хост, щоб налаштувати push-сповіщення",
      legacyHostHint:
        "Оновіть підключені хости, щоб синхронізувати з цього пристрою власні налаштування push-сповіщень",
      desktop: {
        title: "Система",
      },
    },
    hostSections: {
      tools: "Інструменти й промпти",
      agentProfiles: "Профілі агентів",
      daemon: "Демон",
    },
    about: {
      autoUpdate: {
        label: "Автоматичні оновлення",
        options: {
          automatic: "Авто",
          notify: "Сповіщати",
          off: "Вимкнено",
        },
        descriptions: {
          automatic: "Перевіряти, завантажувати й автоматично встановлювати оновлення",
          notify: "Перевіряти оновлення, але завантажувати лише тоді, коли ви вирішите",
          off: "Ніколи не перевіряти автоматично. Перевіряти лише після натискання кнопки перевірки",
        },
      },
      updates: {
        downloadTitle: "Завантажити оновлення застосунку для комп’ютера",
        downloadMessage: "Буде завантажено й установлено оновлення Amble на цьому комп’ютері",
        downloadConfirm: "Завантажити й установити",
        download: "Завантажити",
        downloadTo: "Завантажити {{version}}",
        downloading: "Завантаження…",
      },
    },
    host: {
      tools: {
        instructionsTitle: "Інструкції",
        toolsTitle: "Інструменти агентів",
      },
      agentProfiles: {
        searchPlaceholder: "Пошук профілів",
        clearSearch: "Очистити пошук",
        noSearchMatches: "Немає профілів за запитом «{{query}}»",
        noRoutingNote: "Без нотатки",
        duplicate: "Дублювати",
        copyName: "{{name}} (копія)",
        moveToTop: "Перемістити на початок списку",
        profileActions: "Дії для {{name}}",
        reorderProfile: "Змінити порядок: {{name}}",
        previousProfile: "Попередній профіль",
        nextProfile: "Наступний профіль",
        chooseModelPlaceholder: "Виберіть модель",
        searchModelsPlaceholder: "Пошук моделей",
        chooseModelSubtitle: "Виберіть модель",
        customizeSettings: "Налаштувати параметри",
        addRoutingNoteShort: "Додати нотатку",
        providerOptionsLabel: "Параметри {{provider}}",
        discardTitle: "Відхилити зміни?",
        discardMessage: "У цьому профілі є незбережені зміни.",
        discardConfirm: "Відхилити",
        columns: {
          profile: "Профіль",
          runtime: "Модель і середовище виконання",
          whenToUse: "Коли використовувати",
        },
      },
      daemon: {
        runtimeTitle: "Середовище виконання агентів",
      },
    },
    aiAgents: {
      tools: {
        row: {
          oauthConfirmTitle: "Увійти в {{name}}?",
          oauthConfirmBody:
            "Amble відкриє браузер на хост-комп’ютері, щоб увійти в {{host}}. Перш ніж входити, перевірте адресу в браузері.",
        },
      },
    },
  },
};

/** Strings added in 2026-11. */
/** Strings added on 2026-11-29. */
export const ukAmble0182Gaps = {
  agentControls: {
    sheet: {
      title: "Налаштування агента",
    },
  },
  workspace: {
    linkActions: {
      openInPaseo: "Відкрити в Amble",
      openInDefaultBrowser: "Відкрити в браузері за замовчуванням",
      copyLink: "Копіювати посилання",
      linkCopiedLabel: "Посилання",
    },
    fileActions: {
      revealInFiles: "Показати у «Файлах»",
      openInDefaultApp: "Відкрити в програмі за замовчуванням",
      pathCopiedLabel: "Шлях",
      relativePathCopiedLabel: "Відносний шлях",
      openInDefaultAppFailed: "Не вдалося відкрити файл у програмі за замовчуванням",
      outsideWorkspace: "Цей файл поза робочим простором",
      notFoundInFiles: "Файл не знайдено у «Файлах»",
    },
    fileExplorer: {
      filter: {
        placeholder: "Пошук файлів",
        clear: "Очистити пошук",
        loading: "Пошук файлів...",
        empty: "Немає відповідних файлів",
      },
    },
  },
  modelSelector: {
    searchModelsAndProfilesPlaceholder: "Пошук моделей і профілів...",
    olderModels: "Старіші моделі ({{count}})",
    allModels: "Усі моделі ({{count}})",
    olderTag: "Старіша",
    allModelsTag: "Усі моделі",
  },
  settings: {
    providers: {
      models: {
        shownInfo: "Позначені моделі показуються першими. Пошук знаходить і решту.",
        shownCount: "Показані ({{count}})",
        allShown: "Показано всі моделі",
        resetShown: "Скинути",
        resetShownLabel: "Показувати всі моделі у списках вибору",
        shownReset: "Показано всі моделі",
        failedToSaveShown: "Не вдалося зберегти показані моделі",
      },
    },
  },
};

export const ukAmble0181Gaps = {
  workspace: {
    browser: {
      routing: {
        tooltipHost: "Перегляд через {{hostName}}. Натисніть, щоб переглядати локально.",
        tooltipLocal: "Локальний перегляд. Натисніть, щоб переглядати через {{hostName}}.",
        switchToLocal: "Перемкнути маршрут браузера з {{hostName}} на локальний",
        switchToHost: "Перемкнути маршрут браузера з локального на {{hostName}}",
      },
      proxy: {
        connecting: "Підключення до {{hostName}}...",
        reconnecting: "Повторне підключення до {{hostName}}...",
        updateTitle: "Оновіть {{hostName}}, щоб переглядати через цей хост",
        updateDescription: "Цей хост ще не підтримує проксі браузера.",
        offlineTitle: "{{hostName}} не в мережі",
        offlineDescription: "Зачекайте, доки хост підключиться знову, або переглядайте локально.",
        errorTitle: "Не вдалося підключити проксі браузера",
        browseLocally: "Переглядати локально",
      },
    },
  },
  settings: {
    metadataGeneration: {
      instructions: "Інструкції",
      instructionsHint: "Застосовуються до всіх згенерованих метаданих на цьому хості",
      instructionsPlaceholder:
        "Приклад: Пишіть спрощеною китайською. Формулюйте назви й коміти однаково. Не використовуйте довгі тире.",
    },
    host: {
      agentProfiles: {
        sectionDescription:
          "Зберігайте налаштування агентів, щоб швидко їх вибирати, а агенти могли використовувати їх для делегування роботи",
        systemPromptLabel: "Системна підказка",
        systemPromptPlaceholder: "Зосередься на компонуванні, доступності та дизайн-токенах.",
        systemPromptHint: "Застосовується лише до нових агентів",
      },
    },
  },
};
