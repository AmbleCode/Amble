/** Ukrainian strings the English catalog gained with Paseo 0.19 and Amble's redesign. */
export const ukAmble019Gaps = {
  composer: {
    queue: {
      title: "Повідомлення в черзі",
      edit: "Редагувати повідомлення в черзі",
      sendNow: "Надіслати повідомлення з черги зараз",
      cancel: "Скасувати повідомлення в черзі",
      paused: "Чергу призупинено, доки ви не надішлете повідомлення",
      sentBy: "Надіслано {{title}}",
      agentFinished: "{{title}} завершив роботу",
      agentErrored: "Помилка в {{title}}",
      agentNeedsPermission: "{{title}} потребує дозволу",
      agentClosed: "{{title}} закрито",
      changeRequestUpdate: "Оновлення PR",
      changeRequestUpdate_mr: "Оновлення MR",
      switchesTo: "Перемикання на {{provider}}",
      attachmentCount_one: "{{count}} вкладення",
      attachmentCount_few: "{{count}} вкладення",
      attachmentCount_many: "{{count}} вкладень",
      attachmentCount_other: "{{count}} вкладення",
      alreadySending: "Повідомлення вже надсилається",
      loadFailed: "Не вдалося завантажити чергу",
      retry: "Повторити",
      retryAt: "Повторна спроба о {{time}}",
      retryExhausted: "Потрібна ваша дія: не вдалося надіслати після 3 спроб",
      retryUnclear: "Потрібна ваша дія: не вдалося підтвердити надсилання",
      retryApproval: "Потрібна ваша дія: відкличте та надішліть знову",
    },
    attachments: {
      removeAttachment: "Вилучити вкладення",
    },
    errors: {
      removePluginCommandAttachments: "Вилучте вкладення, щоб виконати /{{command}}.",
    },
    providerSwitch: {
      switchingNextMessage: "Перемикання на {{provider}} у наступному повідомленні",
      switchingAfterTurn: "Перемкнеться на {{provider}} після цього ходу",
    },
  },
  agentPanel: {
    states: {
      loadingAgent: "Завантаження агента",
      loadingHistory: "Завантаження історії агента",
    },
  },
  message: {
    providerSwitch: {
      switched: "Перемкнено з {{from}} на {{to}}",
      contextSummary: "Передано елементів: {{count}} ({{chars}} / {{budget}} символів)",
      trimmed: "Скорочено: {{reasons}}",
      reasonTailWindow: "старіша історія поза вікном",
      reasonCharBudget: "ліміт символів",
    },
  },
  workspace: {
    browser: {
      profiles: {
        default: "Типовий",
        label: "Профіль браузера: {{profile}}",
        newProfile: "Новий профіль",
        createProfile: "Створити профіль",
        namePlaceholder: "Назва профілю",
        creating: "Створення...",
        create: "Створити",
        duplicateName: "Профіль із такою назвою вже існує",
        reservedName: "Ця назва зарезервована",
        invalidName: "Використовуйте до 80 символів",
        notFound: "Профіль не знайдено",
        saveFailed: "Не вдалося зберегти профіль",
        loadFailed: "Не вдалося завантажити профілі браузера",
        attachFailed: "Не вдалося відкрити профіль браузера",
      },
    },
    tabs: {
      toasts: {
        reloadedAgentHistoryDiverged:
          "Агента перезавантажено, але історія постачальника не збігається з цим чатом, тому її не синхронізовано",
      },
    },
    scripts: {
      accessibility: {
        openTunnelUrl: "Відкрити тунельний URL {{scriptName}}",
        copyTunnelUrl: "Копіювати тунельний URL {{scriptName}}",
        stopTunnel: "Зупинити тунель {{scriptName}}",
        tunnel: "Тунель {{scriptName}}",
      },
      tunnel: {
        title: "Тунель",
        connecting: "Підключення...",
        reconnecting: "Повторне підключення...",
        ephemeralNote: "Тимчасовий URL",
        openUrl: "Відкрити тунельний URL",
        copyUrl: "Копіювати тунельний URL",
        stop: "Зупинити тунель",
        loadingProviders: "Перевірка постачальників тунелів...",
        noProviders: "Постачальники тунелів недоступні.",
        providersLoadFailed: "Не вдалося завантажити постачальників тунелів.",
        retry: "Повторити",
        openFailed: "Не вдалося відкрити тунель для {{scriptName}}",
        stopFailed: "Не вдалося зупинити тунель для {{scriptName}}",
        errorFallback: "Помилка тунелю.",
        unavailable: "Недоступно",
      },
    },
  },
  devices: {
    connected: {
      title: "Підключені клієнти",
      thisDevice: "Цей пристрій",
      loading: "Завантаження підключених клієнтів...",
      empty: "Немає підключених клієнтів",
      unavailable: "Не вдалося завантажити підключених клієнтів",
      updateTitle: "Оновіть цей хост, щоб переглянути підключених клієнтів",
      updateHint: "Цей хост ще не повідомляє про підключених клієнтів",
      permissionTitle: "Потрібне керування доступом",
      permissionHint: "Ваш сеанс не має дозволу на перегляд підключених клієнтів",
      errorTitle: "Не вдалося завантажити підключених клієнтів",
    },
    hosts: {
      title: "Підключені хости",
      inbound: "Вхідні",
      outbound: "Вихідні",
      unnamed: "Підключений хост",
      routedCount: "{{count}} маршрутизовано",
      routedSession: "Маршрутизований сеанс",
    },
    scopes: {
      fullAccess: "Повний доступ",
      readOnly: "Лише читання",
      countOne: "1 область",
      countOther: "{{count}} областей",
      none: "Немає",
    },
    transport: {
      local: "Локально",
      tailscale: "Tailscale",
      relay: "Ретранслятор",
      hub: "Хаб",
      via: "Через {{host}}",
      viaHost: "Через хост",
      direct: "Прямо",
    },
    access: {
      title: "Доступ",
      passwordLabel: "Пароль",
      passwordNotSetSummary: "Не задано",
      passwordNotSetHint: "Будь-хто з посиланням для сполучення може підключитися",
      passwordSetSummary: "Задано",
      passwordSetHint: "Потрібен для віддалених підключень",
      passwordEnvSummary: "Задано середовищем",
      passwordEnvHint: "Керується змінною AMBLE_PASSWORD на цьому хості",
    },
    password: {
      setTitle: "Задати пароль",
      changeTitle: "Змінити пароль",
      removeTitle: "Видалити пароль",
      setAction: "Задати пароль",
      setting: "Збереження...",
      saveAction: "Зберегти пароль",
      saving: "Збереження...",
      removeAction: "Видалити пароль",
      removing: "Видалення...",
      show: "Показати пароль",
      hide: "Сховати пароль",
      setInfo:
        "Інші віддалені пристрої негайно відключаться й потребуватимуть цього пароля. Цей пристрій залишається підключеним.",
      changeInfo:
        "Інші віддалені пристрої негайно відключаться й потребуватимуть нового пароля. Цей пристрій залишається підключеним.",
      removeWarning:
        "Пристрої, які увійшли з цим паролем, буде від’єднано. Сполучені пристрої залишаться підключеними.",
      fields: {
        current: "Поточний пароль",
        new: "Новий пароль",
        confirm: "Підтвердьте пароль",
        confirmNew: "Підтвердьте новий пароль",
      },
      errors: {
        currentRequired: "Введіть поточний пароль.",
        currentIncorrect: "Поточний пароль неправильний.",
        tooShort: "Використайте щонайменше 8 символів.",
        tooLong: "Пароль має містити не більше 72 байтів.",
        mismatch: "Паролі не збігаються.",
      },
      toast: {
        set: "Пароль задано.",
        setDisconnectedOne: "Пароль задано. Відключено 1 інший пристрій.",
        setDisconnectedOther: "Пароль задано. Відключено інших пристроїв: {{count}}.",
        updated: "Пароль оновлено.",
        updatedDisconnectedOne: "Пароль оновлено. Відключено 1 інший пристрій.",
        updatedDisconnectedOther: "Пароль оновлено. Відключено інших пристроїв: {{count}}.",
        removed: "Пароль видалено.",
      },
    },
    auth: {
      localMachine: "Локальний комп'ютер",
      password: "Пароль",
      openAccess: "Відкритий доступ",
      hub: "Хаб",
    },
    kind: {
      desktop: "Комп'ютер",
      web: "Веб",
      mobile: "Мобільний",
      hub: "Хаб",
      plugin: "Плагін",
      client: "Клієнт",
      host: "Хост",
    },
    details: {
      device: "Пристрій",
      app: "Застосунок",
      connection: "Підключення",
      ipAddress: "IP-адреса",
      auth: "Автентифікація",
      access: "Доступ",
      permissions: "Дозволи",
      connected: "Підключено",
      lastSeen: "Останній онлайн",
      status: "Стан",
      version: "Версія",
      error: "Помилка",
    },
    status: {
      connecting: "Підключення",
      reconnecting: "Повторне підключення",
      offline: "Не в мережі",
      disabled: "Вимкнено",
      error: "Помилка",
    },
    time: {
      justNow: "Щойно",
      minutesAgo: "{{count}} хв тому",
      hoursAgo: "{{count}} год тому",
      daysAgo: "{{count}} дн. тому",
    },
  },
  pairing: {
    device: {
      passwordProtected:
        "Потрібен пароль. Пристрої, що скануватимуть цей код, вводитимуть пароль цього хоста.",
    },
    hostConfirmation: {
      savedHostLabel: "Збережений хост",
      replaceLogin: {
        title: "Замінити збережений доступ?",
        description:
          "Це посилання містить власний доступ до «{{label}}». Якщо скористатися ним, доступ, збережений на цьому пристрої, буде замінено, і ви можете втратити теперішній доступ.",
        replace: "Замінити доступ",
      },
      keyChanged: {
        title: "Ідентичність хоста змінилася",
        description:
          "Це посилання використовує той самий ID хоста, що й «{{label}}», але інший ключ шифрування. Це трапляється, якщо ви скинули Amble на тій машині або хтось намагається видати себе за ваш хост.",
        passwordNote:
          "Заміна ідентичності видаляє збережений пароль для цього хоста. Продовжуйте, лише якщо ви самі скинули цей хост.",
        savedKeyLabel: "Збережений ключ",
        newKeyLabel: "Новий ключ",
        replace: "Замінити ідентичність хоста",
      },
    },
    direct: {
      modes: {
        form: "Форма",
        uri: "URI",
        uriOnlyLink: "Посилання для спарювання працюють лише як URI",
      },
    },
  },
  providerUsage: {
    notFetched:
      "Ще не перевірено. Використання {{source}} оновлюється лише після оновлення вручну.",
    timing: {
      retryingIn: "Повторна спроба через {{duration}}",
    },
  },
  settings: {
    plugins: {
      gallery: {
        actions: {
          reportBug: "Повідомити про помилку",
          viewOnNpm: "Переглянути на npm",
          sponsor: "Підтримати",
          sponsorPlatforms: {
            github: "Підтримати на GitHub",
            kofi: "Підтримати на Ko-fi",
            buymeacoffee: "Buy Me a Coffee",
            opencollective: "Підтримати на Open Collective",
            patreon: "Підтримати на Patreon",
            polar: "Підтримати на Polar",
            liberapay: "Задонатити на Liberapay",
            paypal: "Задонатити через PayPal",
          },
        },
        install: {
          reviewNotesWarning:
            "Ця версія має зауваження рецензії: {{count}}. Перевірте Scorecard перед встановленням.",
        },
        details: {
          published: "Опубліковано",
          compatibility: "Сумісність",
          platforms: "Платформи",
          platformNames: {
            desktop: "Комп'ютер",
            web: "Веб",
            mobile: "Мобільний",
            ios: "iOS",
            android: "Android",
          },
          author: "Автор",
          morePlugins: "Плагінів: {{count}}",
        },
        page: {
          tabs: {
            settings: "Налаштування",
            overview: "Огляд",
            scorecard: "Scorecard",
            updates: "Оновлення",
            updatesCount: "Оновлення · {{count}}",
            details: "Деталі",
          },
          updateHostRequired:
            "Оновіть хост Amble, щоб переглянути Scorecard плагінів та історію версій.",
          scorecard: {
            notice:
              "Автоматизована та AI-допоміжна перевірка версії {{version}}. Успішна перевірка не є гарантією безпеки.",
            reviewPolicy: "Політика перевірки",
            health: "Стан",
            review: "Перевірка",
            healthGrades: {
              excellent: "Відмінно",
              good: "Добре",
              fair: "Задовільно",
              low: "Низько",
            },
            reviewStatuses: {
              passed: "Пройдено",
              passed_with_notes: "Пройдено із зауваженнями",
              unreviewed: "Без перевірки",
            },
            signals: {
              hygiene: "Гігієна",
              maintenance: "Підтримка",
              responsiveness: "Чуйність",
              adoption: "Впровадження",
            },
            groups: {
              notes: "Зауваження перевірки",
              passed: "Пройдено",
              capabilities: "Можливості й доступ",
            },
            noIssues: "Під час перевірки версії {{version}} проблем не знайдено.",
            notesCount: "Для версії {{version}} знайдено зауважень: {{count}}.",
            unreviewedSummary: "Ця версія ще не пройшла повну структуровану перевірку.",
            reviewPr: "PR перевірки",
            baselineTitle: "Перевірено {{date}}",
            baselineBody:
              "Цей список пройшов перевірку реєстру до впровадження структурованих Scorecard.",
          },
          updates: {
            currentPin: "Поточне закріплення",
            githubRelease: "Випуск GitHub",
            commitSnapshot: "Знімок коміту",
            npmPackage: "Пакет npm",
            viewAllReleases: "Переглянути всі випуски на GitHub",
            viewRepository: "Переглянути репозиторій",
          },
          related: {
            title: "Схожі плагіни",
          },
        },
      },
    },
    general: {
      browserData: {
        profilesTitle: "Профілі браузера",
        defaultHint: "Використовується новими вкладками браузера",
        defaultWithTabsHint: "Використовується новими вкладками · відкрито: {{count}}",
        openTabs: "Відкрито: {{count}}",
        clearData: "Очистити дані",
        profileActions: "Дії для {{name}}",
        edit: "Редагувати",
        remove: "Вилучити",
        editProfileTitle: "Редагувати профіль",
        nameLabel: "Назва",
        colorLabel: "Колір",
        confirmProfileClearTitle: "Очистити дані для {{name}}?",
        confirmProfileClearMessage:
          "Сеанси на сайтах завершаться, а відкриті вкладки з {{name}} перезавантажаться.",
        confirmRemoveTitle: "Вилучити профіль {{name}}?",
        confirmRemoveMessage:
          "Це остаточно видалить його файли cookie, кеш і дані сайтів із диска.",
        confirmRemoveWithTabsMessage:
          "Це остаточно видалить його файли cookie, кеш і дані сайтів із диска. Відкриті вкладки браузера з цим профілем ({{count}}) закриються.",
        removeSuccess: "Вилучено {{name}}",
        removeError: "Не вдалося вилучити профіль браузера",
      },
    },
    host: {
      tools: {
        pluginNote: "Інструменти, додані плагінами, також підкоряються «Увімкнути інструменти»",
        updateHostForGroups: "Оновіть цей хост, щоб налаштувати окремі групи інструментів",
        groups: {
          orchestration: {
            title: "Оркестрація",
            hint: "Керуйте робочими просторами, агентами, терміналами та скриптами",
          },
          schedules: {
            title: "Розклади",
            hint: "Створюйте розклади й heartbeats та керуйте ними",
          },
          changeRequests: {
            title: "Стеження за PR",
            hint: "Стежте за pull request і merge request на предмет оновлень",
          },
          browser: {
            title: "Браузер",
            hint: "Керуйте вкладками браузера Amble, включно зі станом входу. Увімкнюйте лише для агентів, яким довіряєте.",
          },
        },
      },
    },
  },
};
