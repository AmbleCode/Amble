import type { SupportedLocale } from "../locales";

/**
 * Computer Connections copy. One typed record per locale keeps the new section
 * keys in parity everywhere instead of repeating them across ten large resource
 * modules; `service-connections.test.ts` enforces shape and interpolation.
 */
export interface ServiceConnectionsCopy {
  title: string;
  description: string;
  signInOnComputer: string;
  searchPlaceholder: string;
  noSearchResults: string;
  noInstalled: string;
  loading: string;
  emptyTitle: string;
  emptyHint: string;
  unsupportedTitle: string;
  unsupportedHint: string;
  errorTitle: string;
  errorHint: string;
  refresh: string;
  filters: Record<"connected" | "all", string>;
  /** The Connected tab's rows for what has no app card. */
  connected: {
    groups: Record<"passwordManagers" | "signIns" | "chatApps" | "peers" | "tools", string>;
    details: Record<
      "unlocked" | "locked" | "slack" | "online" | "peer" | "signedIn" | "keySaved",
      string
    >;
    manage: string;
    lockedTag: string;
    checking: string;
    unchecked: string;
  };
  card: Record<"vendorBy" | "connectTo", string>;
  sections: Record<"chatApps", string>;
  overview: Record<
    | "connected"
    | "starters"
    | "noneConnected"
    | "canRead"
    | "token"
    | "connectedUnread"
    | "peerProject"
    | "signedInOnly"
    | "signInAgain"
    | "toolsAttention"
    | "tools"
    | "toolsPlain"
    | "on"
    | "off"
    | "triggerLabel"
    | "aBot"
    | "tokenHolder"
    | "ownSlack"
    | "approved"
    | "approvedOrPaired"
    | "toolFree"
    | "slackProjects"
    | "project"
    | "bot"
    | "peerLabel"
    | "peerWho"
    | "sourceTriggers"
    | "sourceSlack"
    | "sourceChat"
    | "sourcePeers"
    | "noStarters"
    | "unread"
    | "howTo"
    | "access"
    | "loading"
    | "refresh",
    string
  >;
  sheet: Record<"authorizationOnly", string>;
  /** Capability line for services that authorize read-only provider access. */
  capabilities: Record<
    "mail" | "calendar" | "files" | "tasks" | "contacts" | "notes" | "sites",
    string
  >;
  providers: Record<
    "gitlab" | "jira" | "asana" | "trello" | "airtable" | "sentry" | "figma",
    { description: string; tokenHint: string; tokenLabel?: string }
  >;
  categories: Record<"email" | "calendar" | "files" | "messaging" | "projects", string>;
  status: Record<"connected" | "needsReauth" | "notConnected" | "unavailable" | "waiting", string>;
  actions: Record<
    "connect" | "continueWith" | "reconnect" | "disconnect" | "openSignIn" | "switchAccount",
    string
  >;
  hints: Record<"account" | "needsReauth", string>;
  /** Shown when this app cannot receive the provider's redirect. */
  remoteSignIn: Record<"title" | "relay" | "network" | "onComputer", string>;
  unavailableReasons: Record<"oauthNotConfigured" | "hostUnsupported" | "notImplemented", string>;
  /** Host-local OAuth client registration, entered by the person who owns the computer. */
  clientSetup: Record<
    | "hint"
    | "clientIdLabel"
    | "clientIdPlaceholder"
    | "clientSecretLabel"
    | "clientSecretHint"
    | "save"
    | "saving"
    | "invalid"
    | "storageFailed"
    | "failed",
    string
  >;
  /** Manual path: a token the person obtained from the provider themselves. */
  tokenSetup: Record<
    | "advanced"
    | "hint"
    | "label"
    | "placeholder"
    | "save"
    | "saving"
    | "invalid"
    | "storageFailed"
    | "failed",
    string
  >;
  oauth: Record<
    | "startFailed"
    | "openFailed"
    | "alreadyPending"
    | "denied"
    | "expired"
    | "failed"
    | "clientRejected",
    string
  >;
  disconnect: Record<"title" | "message" | "confirm" | "failed", string>;
}

const en: ServiceConnectionsCopy = {
  title: "Connections",
  description:
    "Connect services this computer can use for email, calendar, files, messaging and projects.",
  signInOnComputer:
    "Sign-in runs on this computer and returns through a local callback. Other devices can view connections and disconnect them.",
  searchPlaceholder: "Search connections",
  noSearchResults: "No connections match your search.",
  loading: "Loading connections…",
  emptyTitle: "No connections available",
  emptyHint:
    "This computer did not report any services. Check its connection settings, then refresh.",
  unsupportedTitle: "Connections are not available on this computer",
  unsupportedHint: "Update Amble on this computer to manage connections.",
  errorTitle: "Couldn't load connections",
  errorHint: "Reconnect to this computer, then try again.",
  refresh: "Refresh",
  filters: { connected: "Connected", all: "All connections" },
  connected: {
    groups: {
      passwordManagers: "Password managers",
      signIns: "Saved sign-ins",
      chatApps: "Chat apps",
      peers: "Agent peers",
      tools: "Agent tools",
    },
    details: {
      unlocked: "Unlocked for this session",
      locked: "Unlock it so agents can use its logins",
      slack: "Approved channels: {{total}}",
      online: "Online",
      peer: "Can send tasks to this computer",
      signedIn: "Signed in",
      keySaved: "Key saved",
    },
    manage: "Manage",
    lockedTag: "Locked",
    checking: "Checking connections…",
    unchecked: "Some connections could not be checked.",
  },
  card: { vendorBy: "by {{vendor}}", connectTo: "Connect {{service}}" },
  noInstalled: "No connections yet",
  sections: { chatApps: "Amble in your chat apps" },
  overview: {
    connected: "Connected",
    starters: "What can start an agent",
    noneConnected: "Nothing is connected yet.",
    connectedUnread: "Some connections were not checked, so this list may be incomplete.",
    canRead:
      "Agents can read from it through Amble. Amble does not change or send anything with this sign-in.",
    token:
      "Uses a saved token. Amble’s reading tools use it; what else it allows is set by the token itself.",
    signedInOnly: "Signed in. Agents cannot read from it yet.",
    signInAgain: "The sign-in ran out. Sign in again before agents can read it.",
    toolsAttention: "Its agent tools need attention and cannot be used.",
    tools: "Agents can use its tools: {{actions}}.",
    toolsPlain: "Agents can use its tools.",
    on: "On",
    off: "Off",
    triggerLabel: "{{name}} · {{bot}}",
    aBot: "A Bot",
    tokenHolder: "Anyone holding its token can start it.",
    ownSlack: "Only your own Slack account.",
    approved: "Approved senders: {{count}}.",
    approvedOrPaired: "Approved senders: {{count}}, plus anyone you approve with a pairing code.",
    toolFree: "General chat has no tools.",
    slackProjects:
      "Channels tied to a project: {{count}}. Usual permission rules apply; you may be able to approve requests from Slack.",
    project:
      "Works in a project under its usual permission rules. The sender may be able to approve requests from the chat.",
    peerProject: "Works in a project under its usual permission rules.",
    bot: "Goes to one of your Bots’ conversations. It asks before acting, and approvals are not offered in chat.",
    peerLabel: "Agent peer: {{name}}",
    peerWho: "Anyone holding this peer's token.",
    sourceTriggers: "event triggers",
    sourceSlack: "Slack",
    sourceChat: "chat apps",
    sourcePeers: "agent peers",
    noStarters: "No event trigger, chat app or agent peer can start an agent.",
    unread: "Not checked, so this list may be incomplete: {{sources}}.",
    howTo:
      "Add event triggers in a Bot’s settings and chat apps below. Scheduled tasks and Bot responsibilities also start agents and are not listed here.",
    access:
      'A triggered Bot works with its conversation\'s own access, including any sign-ins on this computer. "Only look and tell me" is an instruction to the Bot, not a lock.',
    loading: "Checking what can start an agent…",
    refresh: "Refresh",
  },
  sheet: {
    authorizationOnly:
      "Amble saves this authorization on this computer. Reading this service's content is not available yet.",
  },
  capabilities: {
    mail: "Authorize read-only access to your mail.",
    calendar: "Authorize read-only access to your calendar.",
    files: "Authorize read-only access to your files.",
    tasks: "Authorize read-only access to your tasks.",
    contacts: "Authorize read-only access to your contacts.",
    notes: "Authorize read-only access to your notes.",
    sites: "Authorize read-only access to your sites.",
  },
  providers: {
    gitlab: {
      description: "Read GitLab issue and merge-request discussions from links you share.",
      tokenHint:
        "Create a gitlab.com personal access token with read_api scope. Paste it here; access is checked when reading a link.",
    },
    jira: {
      description: "Read Jira issue discussions and comments from links you share.",
      tokenLabel: "Email and API token",
      tokenHint:
        "Enter your Atlassian account email, a colon, then an API token, or paste a scoped API token that uses Bearer authentication.",
    },
    asana: {
      description: "Read Asana task details and comments from links you share.",
      tokenHint:
        "Create an Asana personal access token with task read access. Paste it here; access is checked when reading a link.",
    },
    trello: {
      description: "Read Trello card details and comments from links you share.",
      tokenLabel: "API key and token",
      tokenHint: "Enter the Trello API key, a colon, then the user token (key:token).",
    },
    airtable: {
      description: "Read Airtable records from links you share.",
      tokenHint:
        "Create an Airtable personal access token with data.records:read. Paste it here; access is checked when reading a link.",
    },
    sentry: {
      description: "Read Sentry issue details and events from links you share.",
      tokenHint: "Create a Sentry auth token with issue read access. Paste it here.",
    },
    figma: {
      description: "Read Figma file comments from links you share.",
      tokenHint: "Create a Figma personal access token with file read access. Paste it here.",
    },
  },
  categories: {
    email: "Email",
    calendar: "Calendar",
    files: "Files",
    messaging: "Messaging",
    projects: "Projects",
  },
  status: {
    connected: "Connected",
    needsReauth: "Needs sign-in",
    notConnected: "Not connected",
    unavailable: "Unavailable",
    waiting: "Waiting for sign-in…",
  },
  actions: {
    connect: "Connect",
    continueWith: "Continue with {{provider}}",
    reconnect: "Sign in again",
    disconnect: "Disconnect",
    openSignIn: "Open sign-in",
    switchAccount: "Switch account",
  },
  hints: {
    account: "Signed in as {{account}}",
    needsReauth: "The saved sign-in expired. Sign in again on this computer.",
  },
  remoteSignIn: {
    title: "Sign in on {{computer}}",
    relay:
      "This app is connected to it over relay, so the sign-in can't come back here. Open Amble on that computer and choose Connect.",
    network:
      "This app is connected to it over the network, so the sign-in can't come back here. Open Amble on that computer and choose Connect.",
    onComputer: "This app is on {{computer}} but isn't using its local connection.",
  },
  unavailableReasons: {
    oauthNotConfigured: "OAuth credentials are missing on this computer.",
    hostUnsupported: "This computer does not support this service.",
    notImplemented: "This service is not available yet.",
  },
  clientSetup: {
    hint: "Create a desktop OAuth client in the provider's console, then paste its client ID. Amble stores it on this computer only.",
    clientIdLabel: "Client ID",
    clientIdPlaceholder: "Paste the client ID",
    clientSecretLabel: "Client secret (optional)",
    clientSecretHint: "Leave this empty for desktop and public clients. Amble signs in with PKCE.",
    save: "Save",
    saving: "Saving...",
    invalid: "Enter the client ID from the provider console.",
    storageFailed: "Couldn't save the OAuth client on this computer.",
    failed: "Couldn't save the OAuth client.",
  },
  tokenSetup: {
    advanced: "Advanced: use an access token",
    hint: "A pasted access token expires after about an hour. When reads stop working, add a new one. Use Amble sign-in for a connection that lasts.",
    label: "Access token",
    placeholder: "Paste the access token",
    save: "Use token",
    saving: "Saving...",
    invalid:
      "That isn't an access token. A client ID, application ID, secret or link won't work here.",
    storageFailed: "Couldn't save the token on this computer.",
    failed: "Couldn't save the token.",
  },
  oauth: {
    startFailed: "Couldn't start sign-in.",
    openFailed: "Couldn't open the sign-in page.",
    alreadyPending: "A sign-in is already in progress. Finish it on this computer.",
    denied: "Sign-in was cancelled.",
    expired: "Sign-in timed out. Try again.",
    failed: "Sign-in failed. Try again.",
    clientRejected: "This app's sign-in key was refused. Update Amble and try again.",
  },
  disconnect: {
    title: "Disconnect {{service}}?",
    message: "Amble will delete its saved credentials for this service. You can reconnect later.",
    confirm: "Disconnect",
    failed: "Couldn't disconnect this service.",
  },
};

const ar: ServiceConnectionsCopy = {
  clientSetup: en.clientSetup,
  tokenSetup: {
    ...en.tokenSetup,
    advanced: "متقدم: استخدام رمز وصول",
    invalid: "هذا ليس رمز وصول. لن يعمل هنا معرّف العميل أو معرّف التطبيق أو السر أو الرابط.",
  },
  title: "الاتصالات",
  description:
    "اربط الخدمات التي يستطيع هذا الكمبيوتر استخدامها للبريد والتقويم والملفات والمراسلة والمشاريع.",
  signInOnComputer:
    "يبدأ تسجيل الدخول على هذا الكمبيوتر ويعود عبر استدعاء محلي. ويمكن للأجهزة الأخرى عرض الاتصالات وقطعها.",
  searchPlaceholder: "البحث في الاتصالات",
  noSearchResults: "لا توجد اتصالات تطابق بحثك.",
  loading: "جارٍ تحميل الاتصالات…",
  emptyTitle: "لا توجد اتصالات متاحة",
  emptyHint: "لم يبلغ هذا الكمبيوتر عن أي خدمات. تحقق من إعدادات اتصاله ثم حدّث.",
  unsupportedTitle: "الاتصالات غير متاحة على هذا الكمبيوتر",
  unsupportedHint: "حدّث Amble على هذا الكمبيوتر لإدارة الاتصالات.",
  errorTitle: "تعذر تحميل الاتصالات",
  errorHint: "أعد الاتصال بهذا الكمبيوتر ثم حاول مرة أخرى.",
  refresh: "تحديث",
  filters: { connected: "متصل", all: "كل الاتصالات" },
  connected: {
    groups: {
      passwordManagers: "مديرو كلمات المرور",
      signIns: "عمليات تسجيل الدخول المحفوظة",
      chatApps: "تطبيقات المحادثة",
      peers: "الوكلاء النظراء",
      tools: "أدوات الوكلاء",
    },
    details: {
      unlocked: "غير مقفل لهذه الجلسة",
      locked: "ألغِ قفله ليتمكن الوكلاء من استخدام بيانات تسجيل الدخول فيه",
      slack: "القنوات المعتمدة: {{total}}",
      online: "متصل الآن",
      peer: "يمكنه إرسال المهام إلى هذا الكمبيوتر",
      signedIn: "تم تسجيل الدخول",
      keySaved: "المفتاح محفوظ",
    },
    manage: "إدارة",
    lockedTag: "مقفل",
    checking: "جارٍ التحقق من الاتصالات…",
    unchecked: "تعذّر التحقق من بعض الاتصالات.",
  },
  card: { vendorBy: "بواسطة {{vendor}}", connectTo: "الاتصال بـ {{service}}" },
  noInstalled: "لا توجد اتصالات بعد",
  sections: { chatApps: "Amble في تطبيقات المحادثة" },
  overview: {
    connected: "المتصلة",
    starters: "ما الذي يمكنه تشغيل وكيل",
    noneConnected: "لا يوجد شيء متصل بعد.",
    connectedUnread: "لم تُفحص بعض الاتصالات، لذا قد تكون هذه القائمة غير مكتملة.",
    canRead: "يمكن للوكلاء القراءة منه عبر Amble. لا يغيّر Amble شيئًا ولا يرسل شيئًا بتسجيل الدخول هذا.",
    token:
      "يستخدم رمزًا محفوظًا. تستخدمه أدوات القراءة في Amble، أما ما يسمح به غير ذلك فيحدده الرمز نفسه.",
    signedInOnly: "تم تسجيل الدخول. لا يمكن للوكلاء القراءة منه بعد.",
    signInAgain: "انتهت صلاحية تسجيل الدخول. سجّل الدخول مجددًا ليتمكن الوكلاء من القراءة.",
    toolsAttention: "أدوات الوكيل فيه تحتاج إلى انتباه ولا يمكن استخدامها.",
    tools: "يمكن للوكلاء استخدام أدواته: {{actions}}.",
    toolsPlain: "يمكن للوكلاء استخدام أدواته.",
    on: "مفعّل",
    off: "متوقف",
    triggerLabel: "{{name}} · {{bot}}",
    aBot: "Bot",
    tokenHolder: "يمكن لأي شخص يملك رمزه تشغيله.",
    ownSlack: "حساب Slack الخاص بك فقط.",
    approved: "المرسلون المعتمدون: {{count}}.",
    approvedOrPaired: "المرسلون المعتمدون: {{count}}، إضافة إلى من توافق عليه برمز اقتران.",
    toolFree: "الدردشة العامة بلا أدوات.",
    slackProjects:
      "القنوات المرتبطة بمشروع: {{count}}. تسري قواعد الأذونات المعتادة، وقد تتمكن من الموافقة على الطلبات من Slack.",
    project:
      "يعمل في مشروع وفق قواعد الأذونات المعتادة. قد يتمكن المرسل من الموافقة على الطلبات من المحادثة.",
    peerProject: "يعمل في مشروع وفق قواعد الأذونات المعتادة.",
    bot: "يصل إلى محادثة أحد البوتات لديك. يطلب الإذن قبل التنفيذ، ولا تُعرض الموافقات في الدردشة.",
    peerLabel: "وكيل نظير: {{name}}",
    peerWho: "أي شخص يملك رمز هذا النظير.",
    sourceTriggers: "مشغّلات الأحداث",
    sourceSlack: "Slack",
    sourceChat: "تطبيقات المحادثة",
    sourcePeers: "الوكلاء النظراء",
    noStarters: "لا يمكن لأي مشغّل أحداث أو تطبيق دردشة أو وكيل نظير بدء وكيل.",
    unread: "لم يتم التحقق مما يلي، لذا قد تكون القائمة ناقصة: {{sources}}.",
    howTo:
      "أضف مشغّلات الأحداث من إعدادات البوت، وتطبيقات الدردشة أدناه. المهام المجدولة ومسؤوليات البوتات تبدأ وكلاء أيضًا ولا تظهر هنا.",
    access:
      "يعمل الـ Bot المُشغَّل بصلاحيات محادثته، بما في ذلك أي تسجيلات دخول على هذا الكمبيوتر. عبارة «انظر فقط وأخبرني» تعليمة للـ Bot وليست قفلًا.",
    loading: "جارٍ التحقق مما يمكنه تشغيل وكيل…",
    refresh: "تحديث",
  },
  sheet: {
    authorizationOnly:
      "يحفظ Amble هذا التفويض على هذا الكمبيوتر. قراءة محتوى هذه الخدمة غير متاحة بعد.",
  },
  capabilities: {
    mail: "امنح وصولاً للقراءة فقط إلى بريدك.",
    calendar: "امنح وصولاً للقراءة فقط إلى تقويمك.",
    files: "امنح وصولاً للقراءة فقط إلى ملفاتك.",
    tasks: "امنح وصولاً للقراءة فقط إلى مهامك.",
    contacts: "امنح وصولاً للقراءة فقط إلى جهات اتصالك.",
    notes: "امنح وصولاً للقراءة فقط إلى ملاحظاتك.",
    sites: "امنح وصولاً للقراءة فقط إلى مواقعك.",
  },
  providers: {
    gitlab: {
      description: "اقرأ مناقشات مشكلات GitLab وطلبات الدمج من الروابط التي تشاركها.",
      tokenHint:
        "أنشئ رمز وصول شخصي من gitlab.com بنطاق read_api. الصقه هنا؛ يُتحقق من الوصول عند قراءة الرابط.",
    },
    jira: {
      description: "اقرأ مناقشات وتعليقات مشكلات Jira من الروابط التي تشاركها.",
      tokenLabel: "البريد ورمز API",
      tokenHint:
        "أدخل بريد حساب Atlassian، ثم نقطتين، ثم رمز API، أو الصق رمز API محدود النطاق يستخدم مصادقة Bearer.",
    },
    asana: {
      description: "اقرأ تفاصيل مهام Asana وتعليقاتها من الروابط التي تشاركها.",
      tokenHint:
        "أنشئ رمز وصول شخصي من Asana بصلاحية قراءة المهام. الصقه هنا؛ يُتحقق من الوصول عند قراءة الرابط.",
    },
    trello: {
      description: "اقرأ تفاصيل بطاقات Trello وتعليقاتها من الروابط التي تشاركها.",
      tokenLabel: "مفتاح API والرمز",
      tokenHint: "أدخل مفتاح Trello API، ثم نقطتين، ثم رمز المستخدم (key:token).",
    },
    airtable: {
      description: "اقرأ سجلات Airtable من الروابط التي تشاركها.",
      tokenHint:
        "أنشئ رمز وصول شخصي من Airtable بصلاحية data.records:read. الصقه هنا؛ يُتحقق من الوصول عند قراءة الرابط.",
    },
    sentry: {
      description: "اقرأ تفاصيل أحداث Sentry من الروابط التي تشاركها.",
      tokenHint: "أنشئ رمز مصادقة Sentry بصلاحية قراءة المشكلات. الصقه هنا.",
    },
    figma: {
      description: "اقرأ تعليقات ملفات Figma من الروابط التي تشاركها.",
      tokenHint: "أنشئ رمز وصول شخصي من Figma بصلاحية قراءة الملفات. الصقه هنا.",
    },
  },
  categories: {
    email: "البريد الإلكتروني",
    calendar: "التقويم",
    files: "الملفات",
    messaging: "المراسلة",
    projects: "المشاريع",
  },
  status: {
    connected: "متصل",
    needsReauth: "يلزم تسجيل الدخول",
    notConnected: "غير متصل",
    unavailable: "غير متاح",
    waiting: "في انتظار تسجيل الدخول…",
  },
  actions: {
    connect: "اتصال",
    continueWith: "المتابعة باستخدام {{provider}}",
    reconnect: "تسجيل الدخول مجددًا",
    disconnect: "قطع الاتصال",
    openSignIn: "فتح تسجيل الدخول",
    switchAccount: "تبديل الحساب",
  },
  hints: {
    account: "مسجّل الدخول باسم {{account}}",
    needsReauth: "انتهت صلاحية تسجيل الدخول المحفوظ. سجّل الدخول مجددًا على هذا الكمبيوتر.",
  },
  remoteSignIn: {
    title: "سجّل الدخول على {{computer}}",
    relay:
      "هذا التطبيق متصل به عبر المُرحِّل، لذا لا يمكن أن يعود تسجيل الدخول إلى هنا. افتح Amble على ذلك الكمبيوتر واختر اتصال.",
    network:
      "هذا التطبيق متصل به عبر الشبكة، لذا لا يمكن أن يعود تسجيل الدخول إلى هنا. افتح Amble على ذلك الكمبيوتر واختر اتصال.",
    onComputer: "هذا التطبيق موجود على {{computer}} لكنه لا يستخدم اتصاله المحلي.",
  },
  unavailableReasons: {
    oauthNotConfigured: "بيانات اعتماد OAuth مفقودة على هذا الكمبيوتر.",
    hostUnsupported: "هذا الكمبيوتر لا يدعم هذه الخدمة.",
    notImplemented: "هذه الخدمة غير متاحة بعد.",
  },
  oauth: {
    startFailed: "تعذر بدء تسجيل الدخول.",
    openFailed: "تعذر فتح صفحة تسجيل الدخول.",
    alreadyPending: "تسجيل الدخول قيد التنفيذ بالفعل. أكمله على هذا الكمبيوتر.",
    denied: "أُلغي تسجيل الدخول.",
    expired: "انتهت مهلة تسجيل الدخول. حاول مرة أخرى.",
    failed: "فشل تسجيل الدخول. حاول مرة أخرى.",
    clientRejected: "رُفض مفتاح تسجيل الدخول لهذا التطبيق. حدّث Amble وحاول مرة أخرى.",
  },
  disconnect: {
    title: "قطع اتصال {{service}}؟",
    message: "سيحذف Amble بيانات الاعتماد المحفوظة لهذه الخدمة. يمكنك إعادة الاتصال لاحقًا.",
    confirm: "قطع الاتصال",
    failed: "تعذر قطع اتصال هذه الخدمة.",
  },
};

const es: ServiceConnectionsCopy = {
  clientSetup: en.clientSetup,
  tokenSetup: {
    ...en.tokenSetup,
    advanced: "Avanzado: usar un token de acceso",
    invalid:
      "Eso no es un token de acceso. Un ID de cliente, un ID de aplicación, un secreto o un enlace no sirven aquí.",
  },
  title: "Conexiones",
  description:
    "Conecta los servicios que este ordenador puede usar para correo, calendario, archivos, mensajería y proyectos.",
  signInOnComputer:
    "El inicio de sesión se ejecuta en este ordenador y vuelve mediante una llamada local. Otros dispositivos pueden ver y desconectar las conexiones.",
  searchPlaceholder: "Buscar conexiones",
  noSearchResults: "Ninguna conexión coincide con tu búsqueda.",
  loading: "Cargando conexiones…",
  emptyTitle: "No hay conexiones disponibles",
  emptyHint:
    "Este ordenador no informó de ningún servicio. Revisa su configuración de conexión y actualiza.",
  unsupportedTitle: "Las conexiones no están disponibles en este ordenador",
  unsupportedHint: "Actualiza Amble en este ordenador para gestionar las conexiones.",
  errorTitle: "No se pudieron cargar las conexiones",
  errorHint: "Vuelve a conectarte a este ordenador e inténtalo de nuevo.",
  refresh: "Actualizar",
  filters: { connected: "Conectado", all: "Todas las conexiones" },
  connected: {
    groups: {
      passwordManagers: "Gestores de contraseñas",
      signIns: "Inicios de sesión guardados",
      chatApps: "Apps de mensajería",
      peers: "Agentes pares",
      tools: "Herramientas de agentes",
    },
    details: {
      unlocked: "Desbloqueado en esta sesión",
      locked: "Desbloquéalo para que los agentes usen sus inicios de sesión",
      slack: "Canales aprobados: {{total}}",
      online: "En línea",
      peer: "Puede enviar tareas a este equipo",
      signedIn: "Sesión iniciada",
      keySaved: "Clave guardada",
    },
    manage: "Administrar",
    lockedTag: "Bloqueado",
    checking: "Comprobando conexiones…",
    unchecked: "No se pudieron comprobar algunas conexiones.",
  },
  card: { vendorBy: "por {{vendor}}", connectTo: "Conectar {{service}}" },
  noInstalled: "Aún no hay conexiones",
  sections: { chatApps: "Amble en tus apps de mensajería" },
  overview: {
    connected: "Conectado",
    starters: "Qué puede iniciar un agente",
    noneConnected: "Aún no hay nada conectado.",
    connectedUnread:
      "No se comprobaron algunas conexiones, así que esta lista puede estar incompleta.",
    canRead:
      "Los agentes pueden leer a través de Amble. Amble no cambia ni envía nada con este inicio de sesión.",
    token:
      "Usa un token guardado. Las herramientas de lectura de Amble lo usan; lo demás que permite lo define el propio token.",
    signedInOnly: "Sesión iniciada. Los agentes aún no pueden leer de aquí.",
    signInAgain: "La sesión caducó. Vuelve a iniciarla para que los agentes puedan leer.",
    toolsAttention: "Sus herramientas para agentes requieren atención y no se pueden usar.",
    tools: "Los agentes pueden usar sus herramientas: {{actions}}.",
    toolsPlain: "Los agentes pueden usar sus herramientas.",
    on: "Activado",
    off: "Desactivado",
    triggerLabel: "{{name}} · {{bot}}",
    aBot: "Un Bot",
    tokenHolder: "Cualquiera que tenga su token puede iniciarlo.",
    ownSlack: "Solo tu propia cuenta de Slack.",
    approved: "Remitentes aprobados: {{count}}.",
    approvedOrPaired:
      "Remitentes aprobados: {{count}}, más quien apruebes con un código de vinculación.",
    toolFree: "El chat general no tiene herramientas.",
    slackProjects:
      "Canales vinculados a un proyecto: {{count}}. Se aplican las reglas de permisos habituales; puede que apruebes solicitudes desde Slack.",
    project:
      "Trabaja en un proyecto con sus reglas de permisos habituales. Quien escribe puede llegar a aprobar solicitudes desde el chat.",
    peerProject: "Trabaja en un proyecto con sus reglas de permisos habituales.",
    bot: "Va a la conversación de uno de tus Bots. Pregunta antes de actuar y en el chat no se ofrecen aprobaciones.",
    peerLabel: "Agente par: {{name}}",
    peerWho: "Cualquiera que tenga el token de este par.",
    sourceTriggers: "disparadores de eventos",
    sourceSlack: "Slack",
    sourceChat: "apps de mensajería",
    sourcePeers: "agentes pares",
    noStarters: "Ningún activador de eventos, app de chat ni agente par puede iniciar un agente.",
    unread: "Sin comprobar, así que la lista puede estar incompleta: {{sources}}.",
    howTo:
      "Añade activadores de eventos en los ajustes de un Bot y apps de chat más abajo. Las tareas programadas y las responsabilidades de los Bots también inician agentes y no aparecen aquí.",
    access:
      "Un Bot activado trabaja con el acceso de su conversación, incluidas las sesiones iniciadas en este equipo. «Solo mirar y avisarme» es una instrucción para el Bot, no un bloqueo.",
    loading: "Comprobando qué puede iniciar un agente…",
    refresh: "Actualizar",
  },
  sheet: {
    authorizationOnly:
      "Amble guarda esta autorización en este ordenador. Leer el contenido de este servicio aún no está disponible.",
  },
  capabilities: {
    mail: "Autoriza acceso de solo lectura a tu correo.",
    calendar: "Autoriza acceso de solo lectura a tu calendario.",
    files: "Autoriza acceso de solo lectura a tus archivos.",
    tasks: "Autoriza acceso de solo lectura a tus tareas.",
    contacts: "Autoriza acceso de solo lectura a tus contactos.",
    notes: "Autoriza acceso de solo lectura a tus notas.",
    sites: "Autoriza acceso de solo lectura a tus sitios.",
  },
  providers: {
    gitlab: {
      description:
        "Lee los debates de incidencias y solicitudes de fusión de GitLab desde los enlaces que compartes.",
      tokenHint:
        "Crea un token de acceso personal de gitlab.com con el ámbito read_api. Pégalo aquí; el acceso se comprueba al leer un enlace.",
    },
    jira: {
      description:
        "Lee los debates y comentarios de incidencias de Jira desde los enlaces que compartes.",
      tokenLabel: "Correo y token de API",
      tokenHint:
        "Escribe el correo de tu cuenta de Atlassian, dos puntos y un token de API, o pega un token de API con alcance que use autenticación Bearer.",
    },
    asana: {
      description:
        "Lee los detalles y comentarios de tareas de Asana desde los enlaces que compartes.",
      tokenHint:
        "Crea un token de acceso personal de Asana con acceso de lectura a tareas. Pégalo aquí; el acceso se comprueba al leer un enlace.",
    },
    trello: {
      description:
        "Lee los detalles y comentarios de tarjetas de Trello desde los enlaces que compartes.",
      tokenLabel: "Clave de API y token",
      tokenHint: "Escribe la clave de API de Trello, dos puntos y el token de usuario (key:token).",
    },
    airtable: {
      description: "Lee registros de Airtable desde los enlaces que compartes.",
      tokenHint:
        "Crea un token de acceso personal de Airtable con data.records:read. Pégalo aquí; el acceso se comprueba al leer un enlace.",
    },
    sentry: {
      description:
        "Lee los detalles y eventos de incidencias de Sentry desde los enlaces que compartes.",
      tokenHint:
        "Crea un token de autenticación de Sentry con acceso de lectura a incidencias. Pégalo aquí.",
    },
    figma: {
      description: "Lee los comentarios de archivos de Figma desde los enlaces que compartes.",
      tokenHint:
        "Crea un token de acceso personal de Figma con acceso de lectura a archivos. Pégalo aquí.",
    },
  },
  categories: {
    email: "Correo",
    calendar: "Calendario",
    files: "Archivos",
    messaging: "Mensajería",
    projects: "Proyectos",
  },
  status: {
    connected: "Conectado",
    needsReauth: "Requiere inicio de sesión",
    notConnected: "Sin conexión",
    unavailable: "No disponible",
    waiting: "Esperando el inicio de sesión…",
  },
  actions: {
    connect: "Conectar",
    continueWith: "Continuar con {{provider}}",
    reconnect: "Iniciar sesión de nuevo",
    disconnect: "Desconectar",
    openSignIn: "Abrir inicio de sesión",
    switchAccount: "Cambiar de cuenta",
  },
  hints: {
    account: "Sesión iniciada como {{account}}",
    needsReauth: "El inicio de sesión guardado caducó. Vuelve a iniciar sesión en este ordenador.",
  },
  remoteSignIn: {
    title: "Inicia sesión en {{computer}}",
    relay:
      "Esta app está conectada a ese ordenador mediante el relé, así que el inicio de sesión no puede volver aquí. Abre Amble en ese ordenador y elige Conectar.",
    network:
      "Esta app está conectada a ese ordenador a través de la red, así que el inicio de sesión no puede volver aquí. Abre Amble en ese ordenador y elige Conectar.",
    onComputer: "Esta app está en {{computer}}, pero no usa su conexión local.",
  },
  unavailableReasons: {
    oauthNotConfigured: "Faltan las credenciales OAuth en este ordenador.",
    hostUnsupported: "Este ordenador no admite este servicio.",
    notImplemented: "Este servicio aún no está disponible.",
  },
  oauth: {
    startFailed: "No se pudo iniciar la sesión.",
    openFailed: "No se pudo abrir la página de inicio de sesión.",
    alreadyPending: "Ya hay un inicio de sesión en curso. Termínalo en este ordenador.",
    denied: "Se canceló el inicio de sesión.",
    expired: "El inicio de sesión agotó el tiempo. Inténtalo de nuevo.",
    failed: "Falló el inicio de sesión. Inténtalo de nuevo.",
    clientRejected:
      "Se rechazó la clave de inicio de sesión. Actualiza Amble e inténtalo de nuevo.",
  },
  disconnect: {
    title: "¿Desconectar {{service}}?",
    message:
      "Amble eliminará las credenciales guardadas de este servicio. Puedes volver a conectarlo más tarde.",
    confirm: "Desconectar",
    failed: "No se pudo desconectar este servicio.",
  },
};

const fr: ServiceConnectionsCopy = {
  clientSetup: en.clientSetup,
  tokenSetup: {
    ...en.tokenSetup,
    advanced: "Avancé : utiliser un jeton d’accès",
    invalid:
      "Ce n’est pas un jeton d’accès. Un ID client, un ID d’application, un secret ou un lien ne fonctionnent pas ici.",
  },
  title: "Connexions",
  description:
    "Connectez les services que cet ordinateur peut utiliser pour l’e-mail, le calendrier, les fichiers, la messagerie et les projets.",
  signInOnComputer:
    "La connexion s’exécute sur cet ordinateur et revient par un rappel local. Les autres appareils peuvent voir et déconnecter les connexions.",
  searchPlaceholder: "Rechercher des connexions",
  noSearchResults: "Aucune connexion ne correspond à votre recherche.",
  loading: "Chargement des connexions…",
  emptyTitle: "Aucune connexion disponible",
  emptyHint:
    "Cet ordinateur n’a signalé aucun service. Vérifiez ses réglages de connexion, puis actualisez.",
  unsupportedTitle: "Les connexions ne sont pas disponibles sur cet ordinateur",
  unsupportedHint: "Mettez à jour Amble sur cet ordinateur pour gérer les connexions.",
  errorTitle: "Impossible de charger les connexions",
  errorHint: "Reconnectez-vous à cet ordinateur, puis réessayez.",
  refresh: "Actualiser",
  filters: { connected: "Connecté", all: "Toutes les connexions" },
  connected: {
    groups: {
      passwordManagers: "Gestionnaires de mots de passe",
      signIns: "Connexions enregistrées",
      chatApps: "Applications de messagerie",
      peers: "Agents pairs",
      tools: "Outils d'agents",
    },
    details: {
      unlocked: "Déverrouillé pour cette session",
      locked: "Déverrouillez-le pour que les agents utilisent ses identifiants",
      slack: "Canaux approuvés : {{total}}",
      online: "En ligne",
      peer: "Peut envoyer des tâches à cet ordinateur",
      signedIn: "Connecté au compte",
      keySaved: "Clé enregistrée",
    },
    manage: "Gérer",
    lockedTag: "Verrouillé",
    checking: "Vérification des connexions…",
    unchecked: "Certaines connexions n'ont pas pu être vérifiées.",
  },
  card: { vendorBy: "par {{vendor}}", connectTo: "Connecter {{service}}" },
  noInstalled: "Aucune connexion pour l'instant",
  sections: { chatApps: "Amble dans vos applications de messagerie" },
  overview: {
    connected: "Connecté",
    starters: "Ce qui peut démarrer un agent",
    noneConnected: "Rien n'est encore connecté.",
    connectedUnread:
      "Certaines connexions n’ont pas été vérifiées : cette liste est peut-être incomplète.",
    canRead:
      "Les agents peuvent y lire via Amble. Amble ne modifie et n’envoie rien avec cette connexion.",
    token:
      "Utilise un jeton enregistré. Les outils de lecture d’Amble s’en servent ; ce qu’il permet d’autre dépend du jeton lui-même.",
    signedInOnly: "Connexion établie. Les agents ne peuvent pas encore y lire.",
    signInAgain: "La connexion a expiré. Reconnectez-vous pour que les agents puissent lire.",
    toolsAttention: "Ses outils pour agents demandent votre attention et sont inutilisables.",
    tools: "Les agents peuvent utiliser ses outils : {{actions}}.",
    toolsPlain: "Les agents peuvent utiliser ses outils.",
    on: "Activé",
    off: "Désactivé",
    triggerLabel: "{{name}} · {{bot}}",
    aBot: "Un Bot",
    tokenHolder: "Quiconque détient son jeton peut le démarrer.",
    ownSlack: "Uniquement votre propre compte Slack.",
    approved: "Expéditeurs approuvés : {{count}}.",
    approvedOrPaired:
      "Expéditeurs approuvés : {{count}}, plus toute personne que vous approuvez avec un code d'appairage.",
    toolFree: "La discussion générale n'a aucun outil.",
    slackProjects:
      "Canaux liés à un projet : {{count}}. Les règles d’autorisation habituelles s’appliquent ; vous pouvez parfois approuver depuis Slack.",
    project:
      "Travaille dans un projet avec ses règles d’autorisation habituelles. L’expéditeur peut parfois approuver des demandes depuis la discussion.",
    peerProject: "Travaille dans un projet avec ses règles d’autorisation habituelles.",
    bot: "Va à la conversation de l’un de vos Bots. Il demande avant d’agir, et aucune approbation n’est proposée dans la discussion.",
    peerLabel: "Agent pair : {{name}}",
    peerWho: "Quiconque détient le jeton de ce pair.",
    sourceTriggers: "déclencheurs d'événements",
    sourceSlack: "Slack",
    sourceChat: "applications de messagerie",
    sourcePeers: "agents pairs",
    noStarters:
      "Aucun déclencheur, aucune application de discussion ni aucun agent pair ne peut lancer un agent.",
    unread: "Non vérifié, la liste est peut-être incomplète : {{sources}}.",
    howTo:
      "Ajoutez des déclencheurs dans les réglages d’un Bot et des applications de discussion ci-dessous. Les tâches planifiées et les responsabilités des Bots lancent aussi des agents et ne figurent pas ici.",
    access:
      "Un Bot déclenché travaille avec les accès de sa conversation, y compris les connexions de cet ordinateur. « Seulement regarder et me prévenir » est une consigne pour le Bot, pas un verrou.",
    loading: "Recherche de ce qui peut démarrer un agent…",
    refresh: "Actualiser",
  },
  sheet: {
    authorizationOnly:
      "Amble enregistre cette autorisation sur cet ordinateur. La lecture du contenu de ce service n'est pas encore disponible.",
  },
  capabilities: {
    mail: "Autoriser un accès en lecture seule à votre messagerie.",
    calendar: "Autoriser un accès en lecture seule à votre agenda.",
    files: "Autoriser un accès en lecture seule à vos fichiers.",
    tasks: "Autoriser un accès en lecture seule à vos tâches.",
    contacts: "Autoriser un accès en lecture seule à vos contacts.",
    notes: "Autoriser un accès en lecture seule à vos notes.",
    sites: "Autoriser un accès en lecture seule à vos sites.",
  },
  providers: {
    gitlab: {
      description:
        "Lisez les discussions des tickets et demandes de fusion GitLab depuis les liens que vous partagez.",
      tokenHint:
        "Créez un jeton d’accès personnel gitlab.com avec la portée read_api. Collez-le ici ; l’accès est vérifié à la lecture d’un lien.",
    },
    jira: {
      description:
        "Lisez les discussions et commentaires des tickets Jira depuis les liens que vous partagez.",
      tokenLabel: "E-mail et jeton d’API",
      tokenHint:
        "Saisissez l’e-mail de votre compte Atlassian, deux-points, puis un jeton d’API, ou collez un jeton d’API à portée limitée utilisant l’authentification Bearer.",
    },
    asana: {
      description:
        "Lisez les détails et commentaires des tâches Asana depuis les liens que vous partagez.",
      tokenHint:
        "Créez un jeton d’accès personnel Asana avec accès en lecture aux tâches. Collez-le ici ; l’accès est vérifié à la lecture d’un lien.",
    },
    trello: {
      description:
        "Lisez les détails et commentaires des cartes Trello depuis les liens que vous partagez.",
      tokenLabel: "Clé d’API et jeton",
      tokenHint:
        "Saisissez la clé d’API Trello, deux-points, puis le jeton utilisateur (key:token).",
    },
    airtable: {
      description: "Lisez les enregistrements Airtable depuis les liens que vous partagez.",
      tokenHint:
        "Créez un jeton d’accès personnel Airtable avec data.records:read. Collez-le ici ; l’accès est vérifié à la lecture d’un lien.",
    },
    sentry: {
      description:
        "Lisez les détails et événements des tickets Sentry depuis les liens que vous partagez.",
      tokenHint:
        "Créez un jeton d’authentification Sentry avec accès en lecture aux tickets. Collez-le ici.",
    },
    figma: {
      description: "Lisez les commentaires des fichiers Figma depuis les liens que vous partagez.",
      tokenHint:
        "Créez un jeton d’accès personnel Figma avec accès en lecture aux fichiers. Collez-le ici.",
    },
  },
  categories: {
    email: "E-mail",
    calendar: "Calendrier",
    files: "Fichiers",
    messaging: "Messagerie",
    projects: "Projets",
  },
  status: {
    connected: "Connecté",
    needsReauth: "Connexion requise",
    notConnected: "Non connecté",
    unavailable: "Indisponible",
    waiting: "En attente de connexion…",
  },
  actions: {
    connect: "Connecter",
    continueWith: "Continuer avec {{provider}}",
    reconnect: "Se reconnecter",
    disconnect: "Déconnecter",
    openSignIn: "Ouvrir la connexion",
    switchAccount: "Changer de compte",
  },
  hints: {
    account: "Connecté en tant que {{account}}",
    needsReauth: "La connexion enregistrée a expiré. Reconnectez-vous sur cet ordinateur.",
  },
  remoteSignIn: {
    title: "Connectez-vous sur {{computer}}",
    relay:
      "Cette application est reliée à cet ordinateur par le relais : la connexion ne peut donc pas revenir ici. Ouvrez Amble sur cet ordinateur et choisissez Connecter.",
    network:
      "Cette application est reliée à cet ordinateur par le réseau : la connexion ne peut donc pas revenir ici. Ouvrez Amble sur cet ordinateur et choisissez Connecter.",
    onComputer: "Cette application est sur {{computer}} mais n’utilise pas sa connexion locale.",
  },
  unavailableReasons: {
    oauthNotConfigured: "Les identifiants OAuth manquent sur cet ordinateur.",
    hostUnsupported: "Cet ordinateur ne prend pas en charge ce service.",
    notImplemented: "Ce service n’est pas encore disponible.",
  },
  oauth: {
    startFailed: "Impossible de démarrer la connexion.",
    openFailed: "Impossible d’ouvrir la page de connexion.",
    alreadyPending: "Une connexion est déjà en cours. Terminez-la sur cet ordinateur.",
    denied: "La connexion a été annulée.",
    expired: "La connexion a expiré. Réessayez.",
    failed: "La connexion a échoué. Réessayez.",
    clientRejected: "La clé de connexion a été refusée. Mettez Amble à jour et réessayez.",
  },
  disconnect: {
    title: "Déconnecter {{service}} ?",
    message:
      "Amble supprimera les identifiants enregistrés pour ce service. Vous pourrez le reconnecter plus tard.",
    confirm: "Déconnecter",
    failed: "Impossible de déconnecter ce service.",
  },
};

const ja: ServiceConnectionsCopy = {
  clientSetup: en.clientSetup,
  tokenSetup: {
    ...en.tokenSetup,
    advanced: "詳細設定: アクセストークンを使用",
    invalid:
      "これはアクセストークンではありません。クライアント ID、アプリケーション ID、シークレット、リンクは使用できません。",
  },
  title: "接続",
  description:
    "このコンピューターでメール、カレンダー、ファイル、メッセージ、プロジェクトに使うサービスを接続します。",
  signInOnComputer:
    "サインインはこのコンピューターで実行され、ローカルコールバックで戻ります。他のデバイスは接続の表示と切断ができます。",
  searchPlaceholder: "接続を検索",
  noSearchResults: "検索に一致する接続はありません。",
  loading: "接続を読み込み中…",
  emptyTitle: "利用できる接続はありません",
  emptyHint:
    "このコンピューターからサービスが報告されませんでした。接続設定を確認してから更新してください。",
  unsupportedTitle: "このコンピューターでは接続を利用できません",
  unsupportedHint: "このコンピューターの Amble を更新して接続を管理してください。",
  errorTitle: "接続を読み込めませんでした",
  errorHint: "このコンピューターに再接続してから、もう一度お試しください。",
  refresh: "更新",
  filters: { connected: "接続済み", all: "すべての接続" },
  connected: {
    groups: {
      passwordManagers: "パスワードマネージャー",
      signIns: "保存済みのサインイン",
      chatApps: "チャットアプリ",
      peers: "エージェントピア",
      tools: "エージェントツール",
    },
    details: {
      unlocked: "このセッションでロック解除済み",
      locked: "エージェントがログイン情報を使えるようにロックを解除してください",
      slack: "承認済みチャンネル: {{total}}",
      online: "オンライン",
      peer: "このコンピューターにタスクを送信できます",
      signedIn: "サインイン済み",
      keySaved: "キー保存済み",
    },
    manage: "管理",
    lockedTag: "ロック中",
    checking: "接続を確認中…",
    unchecked: "一部の接続を確認できませんでした。",
  },
  card: { vendorBy: "{{vendor}} 提供", connectTo: "{{service}} を接続" },
  noInstalled: "まだ接続がありません",
  sections: { chatApps: "チャットアプリで使う Amble" },
  overview: {
    connected: "接続済み",
    starters: "エージェントを開始できるもの",
    noneConnected: "まだ何も接続されていません。",
    connectedUnread: "一部の接続を確認できていないため、この一覧は不完全な可能性があります。",
    canRead:
      "エージェントは Amble を通じて読み取れます。Amble はこのサインインで何も変更・送信しません。",
    token:
      "保存したトークンを使用します。Amble の読み取りツールがこれを使います。それ以外に何ができるかはトークン自体で決まります。",
    signedInOnly: "サインイン済みです。エージェントはまだ読み取れません。",
    signInAgain:
      "サインインの期限が切れました。再度サインインするまでエージェントは読み取れません。",
    toolsAttention: "エージェント用ツールは対応が必要で、使用できません。",
    tools: "エージェントはこのツールを使えます: {{actions}}。",
    toolsPlain: "エージェントはこのツールを使えます。",
    on: "オン",
    off: "オフ",
    triggerLabel: "{{name}} · {{bot}}",
    aBot: "Bot",
    tokenHolder: "トークンを持つ人は誰でも開始できます。",
    ownSlack: "自分の Slack アカウントのみ。",
    approved: "承認済みの送信者: {{count}}。",
    approvedOrPaired: "承認済みの送信者: {{count}}。ペアリングコードで承認した人も含まれます。",
    toolFree: "一般チャットではツールを使えません。",
    slackProjects:
      "プロジェクトに紐づくチャンネル: {{count}}。通常の権限ルールが適用され、Slack からリクエストを承認できる場合があります。",
    project:
      "通常の権限ルールのもとでプロジェクト内で作業します。送信者がチャットからリクエストを承認できる場合があります。",
    peerProject: "通常の権限ルールのもとでプロジェクト内で作業します。",
    bot: "いずれかの Bot の会話に届きます。Bot は実行前に確認し、チャットでは承認できません。",
    peerLabel: "ピアエージェント: {{name}}",
    peerWho: "このピアのトークンを持つ人。",
    sourceTriggers: "イベントトリガー",
    sourceSlack: "Slack",
    sourceChat: "チャットアプリ",
    sourcePeers: "ピアエージェント",
    noStarters:
      "エージェントを起動できるイベントトリガー、チャットアプリ、ピアエージェントはありません。",
    unread: "未確認のため、一覧が不完全な可能性があります: {{sources}}。",
    howTo:
      "イベントトリガーは Bot の設定で、チャットアプリは下で追加します。スケジュールされたタスクと Bot の担当業務もエージェントを起動しますが、ここには表示されません。",
    access:
      "起動された Bot は、このコンピューターのサインインを含め、その会話が持つアクセス権で動作します。「確認して知らせるだけ」は Bot への指示であり、制限ではありません。",
    loading: "エージェントを開始できるものを確認しています…",
    refresh: "更新",
  },
  sheet: {
    authorizationOnly:
      "Amble はこの承認をこのコンピューターに保存します。このサービスの内容の読み取りはまだ利用できません。",
  },
  capabilities: {
    mail: "メールへの読み取り専用アクセスを許可します。",
    calendar: "カレンダーへの読み取り専用アクセスを許可します。",
    files: "ファイルへの読み取り専用アクセスを許可します。",
    tasks: "タスクへの読み取り専用アクセスを許可します。",
    contacts: "連絡先への読み取り専用アクセスを許可します。",
    notes: "ノートへの読み取り専用アクセスを許可します。",
    sites: "サイトへの読み取り専用アクセスを許可します。",
  },
  providers: {
    gitlab: {
      description: "共有したリンクから GitLab のイシューとマージリクエストの議論を読み取ります。",
      tokenHint:
        "read_api スコープの gitlab.com 個人アクセストークンを作成してください。ここに貼り付けると、リンクを読むときにアクセスを確認します。",
    },
    jira: {
      description: "共有したリンクから Jira のイシュー議論とコメントを読み取ります。",
      tokenLabel: "メールと API トークン",
      tokenHint:
        "Atlassian アカウントのメール、コロン、API トークンの順に入力するか、Bearer 認証を使うスコープ付き API トークンを貼り付けてください。",
    },
    asana: {
      description: "共有したリンクから Asana のタスク詳細とコメントを読み取ります。",
      tokenHint:
        "タスク読み取り権限のある Asana 個人アクセストークンを作成してください。ここに貼り付けると、リンクを読むときにアクセスを確認します。",
    },
    trello: {
      description: "共有したリンクから Trello カードの詳細とコメントを読み取ります。",
      tokenLabel: "API キーとトークン",
      tokenHint:
        "Trello の API キー、コロン、ユーザートークンの順に入力してください（key:token）。",
    },
    airtable: {
      description: "共有したリンクから Airtable のレコードを読み取ります。",
      tokenHint:
        "data.records:read 権限のある Airtable 個人アクセストークンを作成してください。ここに貼り付けると、リンクを読むときにアクセスを確認します。",
    },
    sentry: {
      description: "共有したリンクから Sentry のイシュー詳細とイベントを読み取ります。",
      tokenHint:
        "イシュー読み取り権限のある Sentry 認証トークンを作成してください。ここに貼り付けてください。",
    },
    figma: {
      description: "共有したリンクから Figma ファイルのコメントを読み取ります。",
      tokenHint:
        "ファイル読み取り権限のある Figma 個人アクセストークンを作成してください。ここに貼り付けてください。",
    },
  },
  categories: {
    email: "メール",
    calendar: "カレンダー",
    files: "ファイル",
    messaging: "メッセージ",
    projects: "プロジェクト",
  },
  status: {
    connected: "接続済み",
    needsReauth: "再サインインが必要",
    notConnected: "未接続",
    unavailable: "利用不可",
    waiting: "サインインを待機中…",
  },
  actions: {
    connect: "接続",
    continueWith: "{{provider}} で続行",
    reconnect: "再サインイン",
    disconnect: "切断",
    openSignIn: "サインインを開く",
    switchAccount: "アカウントを切り替え",
  },
  hints: {
    account: "{{account}} でサインイン中",
    needsReauth:
      "保存されたサインインの期限が切れました。このコンピューターで再サインインしてください。",
  },
  remoteSignIn: {
    title: "{{computer}} でサインインしてください",
    relay:
      "このアプリはリレー経由でそのコンピューターに接続しているため、サインインの結果はここに戻れません。そのコンピューターで Amble を開き、「接続」を選択してください。",
    network:
      "このアプリはネットワーク経由でそのコンピューターに接続しているため、サインインの結果はここに戻れません。そのコンピューターで Amble を開き、「接続」を選択してください。",
    onComputer: "このアプリは {{computer}} 上で動作していますが、ローカル接続を使用していません。",
  },
  unavailableReasons: {
    oauthNotConfigured: "このコンピューターに OAuth 認証情報がありません。",
    hostUnsupported: "このコンピューターはこのサービスに対応していません。",
    notImplemented: "このサービスはまだ利用できません。",
  },
  oauth: {
    startFailed: "サインインを開始できませんでした。",
    openFailed: "サインインページを開けませんでした。",
    alreadyPending: "サインインはすでに進行中です。このコンピューターで完了してください。",
    denied: "サインインはキャンセルされました。",
    expired: "サインインがタイムアウトしました。もう一度お試しください。",
    failed: "サインインに失敗しました。もう一度お試しください。",
    clientRejected: "サインイン用のキーが拒否されました。Amble を更新してお試しください。",
  },
  disconnect: {
    title: "{{service}} を切断しますか？",
    message: "Amble はこのサービスの保存済み認証情報を削除します。後で再接続できます。",
    confirm: "切断",
    failed: "このサービスを切断できませんでした。",
  },
};

const ko: ServiceConnectionsCopy = {
  clientSetup: en.clientSetup,
  tokenSetup: {
    ...en.tokenSetup,
    advanced: "고급: 액세스 토큰 사용",
    invalid:
      "액세스 토큰이 아닙니다. 클라이언트 ID, 애플리케이션 ID, 시크릿 또는 링크는 여기에서 사용할 수 없습니다.",
  },
  title: "연결",
  description: "이 컴퓨터에서 이메일, 캘린더, 파일, 메시지, 프로젝트에 사용할 서비스를 연결합니다.",
  signInOnComputer:
    "로그인은 이 컴퓨터에서 실행되고 로컬 콜백으로 돌아옵니다. 다른 기기에서는 연결을 보고 연결을 해제할 수 있습니다.",
  searchPlaceholder: "연결 검색",
  noSearchResults: "검색과 일치하는 연결이 없습니다.",
  loading: "연결을 불러오는 중…",
  emptyTitle: "사용할 수 있는 연결이 없습니다",
  emptyHint: "이 컴퓨터가 어떤 서비스도 보고하지 않았습니다. 연결 설정을 확인한 뒤 새로 고치세요.",
  unsupportedTitle: "이 컴퓨터에서는 연결을 사용할 수 없습니다",
  unsupportedHint: "이 컴퓨터의 Amble를 업데이트하여 연결을 관리하세요.",
  errorTitle: "연결을 불러오지 못했습니다",
  errorHint: "이 컴퓨터에 다시 연결한 뒤 다시 시도하세요.",
  refresh: "새로 고침",
  filters: { connected: "연결됨", all: "모든 연결" },
  connected: {
    groups: {
      passwordManagers: "비밀번호 관리자",
      signIns: "저장된 로그인",
      chatApps: "채팅 앱",
      peers: "에이전트 피어",
      tools: "에이전트 도구",
    },
    details: {
      unlocked: "이 세션에서 잠금 해제됨",
      locked: "에이전트가 로그인 정보를 사용하려면 잠금을 해제하세요",
      slack: "승인된 채널: {{total}}",
      online: "온라인",
      peer: "이 컴퓨터로 작업을 보낼 수 있음",
      signedIn: "로그인됨",
      keySaved: "키 저장됨",
    },
    manage: "관리",
    lockedTag: "잠김",
    checking: "연결 확인 중…",
    unchecked: "일부 연결을 확인할 수 없습니다.",
  },
  card: { vendorBy: "{{vendor}} 제공", connectTo: "{{service}} 연결" },
  noInstalled: "아직 연결이 없습니다",
  sections: { chatApps: "채팅 앱에서 사용하는 Amble" },
  overview: {
    connected: "연결됨",
    starters: "에이전트를 시작할 수 있는 것",
    noneConnected: "아직 연결된 것이 없습니다.",
    connectedUnread: "일부 연결을 확인하지 못해 이 목록이 완전하지 않을 수 있습니다.",
    canRead:
      "에이전트가 Amble를 통해 읽을 수 있습니다. Amble는 이 로그인으로 아무것도 변경하거나 보내지 않습니다.",
    token:
      "저장된 토큰을 사용합니다. Amble의 읽기 도구가 이 토큰을 쓰며, 그 밖에 허용되는 범위는 토큰 자체에 따라 정해집니다.",
    signedInOnly: "로그인했습니다. 에이전트는 아직 읽을 수 없습니다.",
    signInAgain: "로그인이 만료되었습니다. 다시 로그인해야 에이전트가 읽을 수 있습니다.",
    toolsAttention: "에이전트 도구에 조치가 필요하여 사용할 수 없습니다.",
    tools: "에이전트가 이 도구를 사용할 수 있습니다: {{actions}}.",
    toolsPlain: "에이전트가 이 도구를 사용할 수 있습니다.",
    on: "켜짐",
    off: "꺼짐",
    triggerLabel: "{{name}} · {{bot}}",
    aBot: "Bot",
    tokenHolder: "토큰을 가진 사람은 누구나 시작할 수 있습니다.",
    ownSlack: "본인의 Slack 계정만 가능합니다.",
    approved: "승인된 발신자: {{count}}.",
    approvedOrPaired: "승인된 발신자: {{count}}, 그리고 페어링 코드로 승인한 사람.",
    toolFree: "일반 채팅에는 도구가 없습니다.",
    slackProjects:
      "프로젝트에 연결된 채널: {{count}}. 평소의 권한 규칙이 적용되며, Slack에서 요청을 승인할 수 있는 경우가 있습니다.",
    project:
      "평소의 권한 규칙에 따라 프로젝트에서 작업합니다. 보낸 사람이 채팅에서 요청을 승인할 수 있는 경우가 있습니다.",
    peerProject: "평소의 권한 규칙에 따라 프로젝트에서 작업합니다.",
    bot: "내 Bot 중 하나의 대화로 전달됩니다. Bot은 실행 전에 확인을 요청하며, 채팅에서는 승인할 수 없습니다.",
    peerLabel: "피어 에이전트: {{name}}",
    peerWho: "이 피어의 토큰을 가진 사람.",
    sourceTriggers: "이벤트 트리거",
    sourceSlack: "Slack",
    sourceChat: "채팅 앱",
    sourcePeers: "피어 에이전트",
    noStarters: "에이전트를 시작할 수 있는 이벤트 트리거, 채팅 앱, 피어 에이전트가 없습니다.",
    unread: "확인하지 못해 목록이 불완전할 수 있습니다: {{sources}}.",
    howTo:
      "이벤트 트리거는 Bot 설정에서, 채팅 앱은 아래에서 추가하세요. 예약 작업과 Bot 담당 업무도 에이전트를 시작하지만 여기에는 표시되지 않습니다.",
    access:
      "트리거된 Bot은 이 컴퓨터의 로그인을 포함해 해당 대화의 접근 권한으로 작업합니다. ‘확인하고 알려 주기만’은 Bot에 대한 지시이며 잠금이 아닙니다.",
    loading: "에이전트를 시작할 수 있는 것을 확인하는 중…",
    refresh: "새로 고침",
  },
  sheet: {
    authorizationOnly:
      "Amble는 이 승인을 이 컴퓨터에 저장합니다. 이 서비스의 콘텐츠 읽기는 아직 제공되지 않습니다.",
  },
  capabilities: {
    mail: "메일에 대한 읽기 전용 액세스를 승인합니다.",
    calendar: "캘린더에 대한 읽기 전용 액세스를 승인합니다.",
    files: "파일에 대한 읽기 전용 액세스를 승인합니다.",
    tasks: "작업에 대한 읽기 전용 액세스를 승인합니다.",
    contacts: "연락처에 대한 읽기 전용 액세스를 승인합니다.",
    notes: "노트에 대한 읽기 전용 액세스를 승인합니다.",
    sites: "사이트에 대한 읽기 전용 액세스를 승인합니다.",
  },
  providers: {
    gitlab: {
      description: "공유한 링크에서 GitLab 이슈 및 병합 요청 토론을 읽습니다.",
      tokenHint:
        "read_api 범위의 gitlab.com 개인 액세스 토큰을 만드세요. 여기에 붙여 넣으면 링크를 읽을 때 액세스를 확인합니다.",
    },
    jira: {
      description: "공유한 링크에서 Jira 이슈 토론과 댓글을 읽습니다.",
      tokenLabel: "이메일 및 API 토큰",
      tokenHint:
        "Atlassian 계정 이메일, 콜론, API 토큰 순서로 입력하거나 Bearer 인증을 사용하는 범위 지정 API 토큰을 붙여 넣으세요.",
    },
    asana: {
      description: "공유한 링크에서 Asana 작업 세부 정보와 댓글을 읽습니다.",
      tokenHint:
        "작업 읽기 권한이 있는 Asana 개인 액세스 토큰을 만드세요. 여기에 붙여 넣으면 링크를 읽을 때 액세스를 확인합니다.",
    },
    trello: {
      description: "공유한 링크에서 Trello 카드 세부 정보와 댓글을 읽습니다.",
      tokenLabel: "API 키 및 토큰",
      tokenHint: "Trello API 키, 콜론, 사용자 토큰 순서로 입력하세요(key:token).",
    },
    airtable: {
      description: "공유한 링크에서 Airtable 레코드를 읽습니다.",
      tokenHint:
        "data.records:read 권한이 있는 Airtable 개인 액세스 토큰을 만드세요. 여기에 붙여 넣으세요.",
    },
    sentry: {
      description: "공유한 링크에서 Sentry 이슈 세부 정보와 이벤트를 읽습니다.",
      tokenHint: "이슈 읽기 권한이 있는 Sentry 인증 토큰을 만드세요. 여기에 붙여 넣으세요.",
    },
    figma: {
      description: "공유한 링크에서 Figma 파일 댓글을 읽습니다.",
      tokenHint: "파일 읽기 권한이 있는 Figma 개인 액세스 토큰을 만드세요. 여기에 붙여 넣으세요.",
    },
  },
  categories: {
    email: "이메일",
    calendar: "캘린더",
    files: "파일",
    messaging: "메시지",
    projects: "프로젝트",
  },
  status: {
    connected: "연결됨",
    needsReauth: "다시 로그인 필요",
    notConnected: "연결 안 됨",
    unavailable: "사용할 수 없음",
    waiting: "로그인 대기 중…",
  },
  actions: {
    connect: "연결",
    continueWith: "{{provider}}(으)로 계속",
    reconnect: "다시 로그인",
    disconnect: "연결 해제",
    openSignIn: "로그인 열기",
    switchAccount: "계정 전환",
  },
  hints: {
    account: "{{account}}(으)로 로그인됨",
    needsReauth: "저장된 로그인이 만료되었습니다. 이 컴퓨터에서 다시 로그인하세요.",
  },
  remoteSignIn: {
    title: "{{computer}}에서 로그인하세요",
    relay:
      "이 앱은 릴레이를 통해 해당 컴퓨터에 연결되어 있어 로그인 결과가 여기로 돌아올 수 없습니다. 해당 컴퓨터에서 Amble을 열고 연결을 선택하세요.",
    network:
      "이 앱은 네트워크를 통해 해당 컴퓨터에 연결되어 있어 로그인 결과가 여기로 돌아올 수 없습니다. 해당 컴퓨터에서 Amble을 열고 연결을 선택하세요.",
    onComputer: "이 앱은 {{computer}}에 있지만 로컬 연결을 사용하고 있지 않습니다.",
  },
  unavailableReasons: {
    oauthNotConfigured: "이 컴퓨터에 OAuth 자격 증명이 없습니다.",
    hostUnsupported: "이 컴퓨터는 이 서비스를 지원하지 않습니다.",
    notImplemented: "이 서비스는 아직 사용할 수 없습니다.",
  },
  oauth: {
    startFailed: "로그인을 시작하지 못했습니다.",
    openFailed: "로그인 페이지를 열지 못했습니다.",
    alreadyPending: "이미 로그인이 진행 중입니다. 이 컴퓨터에서 완료하세요.",
    denied: "로그인이 취소되었습니다.",
    expired: "로그인 시간이 초과되었습니다. 다시 시도하세요.",
    failed: "로그인에 실패했습니다. 다시 시도하세요.",
    clientRejected: "로그인 키가 거부되었습니다. Amble을 업데이트하고 다시 시도하세요.",
  },
  disconnect: {
    title: "{{service}} 연결을 해제할까요?",
    message: "Amble가 이 서비스의 저장된 자격 증명을 삭제합니다. 나중에 다시 연결할 수 있습니다.",
    confirm: "연결 해제",
    failed: "이 서비스의 연결을 해제하지 못했습니다.",
  },
};

const ptBR: ServiceConnectionsCopy = {
  clientSetup: en.clientSetup,
  tokenSetup: {
    ...en.tokenSetup,
    advanced: "Avançado: usar um token de acesso",
    invalid:
      "Isso não é um token de acesso. Um ID de cliente, ID de aplicativo, segredo ou link não funciona aqui.",
  },
  title: "Conexões",
  description:
    "Conecte os serviços que este computador pode usar para e-mail, calendário, arquivos, mensagens e projetos.",
  signInOnComputer:
    "O login é executado neste computador e retorna por um retorno de chamada local. Outros dispositivos podem ver e desconectar as conexões.",
  searchPlaceholder: "Pesquisar conexões",
  noSearchResults: "Nenhuma conexão corresponde à sua pesquisa.",
  loading: "Carregando conexões…",
  emptyTitle: "Nenhuma conexão disponível",
  emptyHint:
    "Este computador não informou nenhum serviço. Verifique as configurações de conexão e atualize.",
  unsupportedTitle: "As conexões não estão disponíveis neste computador",
  unsupportedHint: "Atualize o Amble neste computador para gerenciar conexões.",
  errorTitle: "Não foi possível carregar as conexões",
  errorHint: "Reconecte-se a este computador e tente novamente.",
  refresh: "Atualizar",
  filters: { connected: "Conectado", all: "Todas as conexões" },
  connected: {
    groups: {
      passwordManagers: "Gerenciadores de senhas",
      signIns: "Logins salvos",
      chatApps: "Apps de chat",
      peers: "Agentes pares",
      tools: "Ferramentas de agentes",
    },
    details: {
      unlocked: "Desbloqueado nesta sessão",
      locked: "Desbloqueie para que os agentes usem os logins",
      slack: "Canais aprovados: {{total}}",
      online: "Online",
      peer: "Pode enviar tarefas para este computador",
      signedIn: "Conectado à conta",
      keySaved: "Chave salva",
    },
    manage: "Gerenciar",
    lockedTag: "Bloqueado",
    checking: "Verificando conexões…",
    unchecked: "Não foi possível verificar algumas conexões.",
  },
  card: { vendorBy: "por {{vendor}}", connectTo: "Conectar {{service}}" },
  noInstalled: "Ainda não há conexões",
  sections: { chatApps: "Amble nos seus apps de mensagens" },
  overview: {
    connected: "Conectado",
    starters: "O que pode iniciar um agente",
    noneConnected: "Nada conectado ainda.",
    connectedUnread:
      "Algumas conexões não foram verificadas, então esta lista pode estar incompleta.",
    canRead:
      "Os agentes podem ler por meio do Amble. O Amble não altera nem envia nada com este login.",
    token:
      "Usa um token salvo. As ferramentas de leitura do Amble o utilizam; o que mais ele permite é definido pelo próprio token.",
    signedInOnly: "Sessão iniciada. Os agentes ainda não podem ler daqui.",
    signInAgain: "A sessão expirou. Entre novamente para que os agentes possam ler.",
    toolsAttention: "As ferramentas para agentes precisam de atenção e não podem ser usadas.",
    tools: "Os agentes podem usar as ferramentas: {{actions}}.",
    toolsPlain: "Os agentes podem usar as ferramentas.",
    on: "Ativado",
    off: "Desativado",
    triggerLabel: "{{name}} · {{bot}}",
    aBot: "Um Bot",
    tokenHolder: "Qualquer pessoa com o token pode iniciar.",
    ownSlack: "Somente a sua própria conta do Slack.",
    approved: "Remetentes aprovados: {{count}}.",
    approvedOrPaired:
      "Remetentes aprovados: {{count}}, além de quem você aprovar com um código de pareamento.",
    toolFree: "O chat geral não tem ferramentas.",
    slackProjects:
      "Canais vinculados a um projeto: {{count}}. Valem as regras de permissão habituais; você pode conseguir aprovar pedidos pelo Slack.",
    project:
      "Trabalha em um projeto com as regras de permissão habituais. O remetente pode conseguir aprovar pedidos pelo chat.",
    peerProject: "Trabalha em um projeto com as regras de permissão habituais.",
    bot: "Vai para a conversa de um dos seus Bots. Ele pergunta antes de agir, e não há aprovações pelo chat.",
    peerLabel: "Agente par: {{name}}",
    peerWho: "Qualquer pessoa com o token desse par.",
    sourceTriggers: "gatilhos de eventos",
    sourceSlack: "Slack",
    sourceChat: "apps de mensagens",
    sourcePeers: "agentes pares",
    noStarters: "Nenhum gatilho de evento, app de chat ou agente par pode iniciar um agente.",
    unread: "Não verificado, então a lista pode estar incompleta: {{sources}}.",
    howTo:
      "Adicione gatilhos de evento nas configurações de um Bot e apps de chat abaixo. Tarefas agendadas e responsabilidades de Bots também iniciam agentes e não aparecem aqui.",
    access:
      'Um Bot acionado trabalha com o acesso da própria conversa, incluindo os logins deste computador. "Só olhar e me avisar" é uma instrução para o Bot, não uma trava.',
    loading: "Verificando o que pode iniciar um agente…",
    refresh: "Atualizar",
  },
  sheet: {
    authorizationOnly:
      "O Amble salva esta autorização neste computador. A leitura do conteúdo deste serviço ainda não está disponível.",
  },
  capabilities: {
    mail: "Autorize acesso somente leitura ao seu e-mail.",
    calendar: "Autorize acesso somente leitura à sua agenda.",
    files: "Autorize acesso somente leitura aos seus arquivos.",
    tasks: "Autorize acesso somente leitura às suas tarefas.",
    contacts: "Autorize acesso somente leitura aos seus contatos.",
    notes: "Autorize acesso somente leitura às suas notas.",
    sites: "Autorize acesso somente leitura aos seus sites.",
  },
  providers: {
    gitlab: {
      description:
        "Leia discussões de issues e merge requests do GitLab a partir dos links que você compartilha.",
      tokenHint:
        "Crie um token de acesso pessoal do gitlab.com com escopo read_api. Cole-o aqui; o acesso é verificado ao ler um link.",
    },
    jira: {
      description:
        "Leia discussões e comentários de issues do Jira a partir dos links que você compartilha.",
      tokenLabel: "E-mail e token de API",
      tokenHint:
        "Digite o e-mail da sua conta Atlassian, dois-pontos e um token de API, ou cole um token de API com escopo que use autenticação Bearer.",
    },
    asana: {
      description:
        "Leia detalhes e comentários de tarefas do Asana a partir dos links que você compartilha.",
      tokenHint:
        "Crie um token de acesso pessoal do Asana com acesso de leitura a tarefas. Cole-o aqui; o acesso é verificado ao ler um link.",
    },
    trello: {
      description:
        "Leia detalhes e comentários de cartões do Trello a partir dos links que você compartilha.",
      tokenLabel: "Chave de API e token",
      tokenHint: "Digite a chave de API do Trello, dois-pontos e o token do usuário (key:token).",
    },
    airtable: {
      description: "Leia registros do Airtable a partir dos links que você compartilha.",
      tokenHint:
        "Crie um token de acesso pessoal do Airtable com data.records:read. Cole-o aqui; o acesso é verificado ao ler um link.",
    },
    sentry: {
      description:
        "Leia detalhes e eventos de issues do Sentry a partir dos links que você compartilha.",
      tokenHint:
        "Crie um token de autenticação do Sentry com acesso de leitura a issues. Cole-o aqui.",
    },
    figma: {
      description: "Leia comentários de arquivos do Figma a partir dos links que você compartilha.",
      tokenHint:
        "Crie um token de acesso pessoal do Figma com acesso de leitura a arquivos. Cole-o aqui.",
    },
  },
  categories: {
    email: "E-mail",
    calendar: "Calendário",
    files: "Arquivos",
    messaging: "Mensagens",
    projects: "Projetos",
  },
  status: {
    connected: "Conectado",
    needsReauth: "Precisa entrar novamente",
    notConnected: "Não conectado",
    unavailable: "Indisponível",
    waiting: "Aguardando entrada…",
  },
  actions: {
    connect: "Conectar",
    continueWith: "Continuar com {{provider}}",
    reconnect: "Entrar novamente",
    disconnect: "Desconectar",
    openSignIn: "Abrir entrada",
    switchAccount: "Trocar de conta",
  },
  hints: {
    account: "Conectado como {{account}}",
    needsReauth: "A entrada salva expirou. Entre novamente neste computador.",
  },
  remoteSignIn: {
    title: "Entre em {{computer}}",
    relay:
      "Este app está conectado a esse computador pelo relay, então o login não consegue voltar para cá. Abra o Amble nesse computador e escolha Conectar.",
    network:
      "Este app está conectado a esse computador pela rede, então o login não consegue voltar para cá. Abra o Amble nesse computador e escolha Conectar.",
    onComputer: "Este app está em {{computer}}, mas não está usando a conexão local.",
  },
  unavailableReasons: {
    oauthNotConfigured: "Faltam credenciais OAuth neste computador.",
    hostUnsupported: "Este computador não oferece suporte a este serviço.",
    notImplemented: "Este serviço ainda não está disponível.",
  },
  oauth: {
    startFailed: "Não foi possível iniciar a entrada.",
    openFailed: "Não foi possível abrir a página de entrada.",
    alreadyPending: "Já há uma entrada em andamento. Conclua-a neste computador.",
    denied: "A entrada foi cancelada.",
    expired: "A entrada expirou. Tente novamente.",
    failed: "A entrada falhou. Tente novamente.",
    clientRejected: "A chave de login foi recusada. Atualize o Amble e tente de novo.",
  },
  disconnect: {
    title: "Desconectar {{service}}?",
    message:
      "O Amble excluirá as credenciais salvas deste serviço. Você pode reconectar mais tarde.",
    confirm: "Desconectar",
    failed: "Não foi possível desconectar este serviço.",
  },
};

const ru: ServiceConnectionsCopy = {
  clientSetup: en.clientSetup,
  tokenSetup: {
    ...en.tokenSetup,
    advanced: "Дополнительно: использовать токен доступа",
    invalid:
      "Это не токен доступа. Идентификатор клиента, идентификатор приложения, секрет или ссылка здесь не подойдут.",
  },
  title: "Подключения",
  description:
    "Подключите сервисы, которые этот компьютер может использовать для почты, календаря, файлов, сообщений и проектов.",
  signInOnComputer:
    "Вход выполняется на этом компьютере и возвращается через локальный вызов. Другие устройства могут просматривать подключения и отключать их.",
  searchPlaceholder: "Поиск подключений",
  noSearchResults: "Нет подключений, соответствующих запросу.",
  loading: "Загрузка подключений…",
  emptyTitle: "Нет доступных подключений",
  emptyHint:
    "Этот компьютер не сообщил о сервисах. Проверьте его настройки подключения и обновите список.",
  unsupportedTitle: "Подключения недоступны на этом компьютере",
  unsupportedHint: "Обновите Amble на этом компьютере, чтобы управлять подключениями.",
  errorTitle: "Не удалось загрузить подключения",
  errorHint: "Переподключитесь к этому компьютеру и повторите попытку.",
  refresh: "Обновить",
  filters: { connected: "Подключено", all: "Все подключения" },
  connected: {
    groups: {
      passwordManagers: "Менеджеры паролей",
      signIns: "Сохранённые входы",
      chatApps: "Мессенджеры",
      peers: "Агенты-партнёры",
      tools: "Инструменты агентов",
    },
    details: {
      unlocked: "Разблокирован на этот сеанс",
      locked: "Разблокируйте, чтобы агенты могли использовать его логины",
      slack: "Одобренных каналов: {{total}}",
      online: "В сети",
      peer: "Может отправлять задачи на этот компьютер",
      signedIn: "Вход выполнен",
      keySaved: "Ключ сохранён",
    },
    manage: "Управлять",
    lockedTag: "Заблокирован",
    checking: "Проверка подключений…",
    unchecked: "Некоторые подключения не удалось проверить.",
  },
  card: { vendorBy: "от {{vendor}}", connectTo: "Подключить {{service}}" },
  noInstalled: "Подключений пока нет",
  sections: { chatApps: "Amble в приложениях чата" },
  overview: {
    connected: "Подключено",
    starters: "Что может запустить агента",
    noneConnected: "Пока ничего не подключено.",
    connectedUnread: "Некоторые подключения не проверены, поэтому список может быть неполным.",
    canRead:
      "Агенты могут читать данные через Amble. С этим входом Amble ничего не меняет и не отправляет.",
    token:
      "Используется сохранённый токен. Им пользуются инструменты чтения Amble; что ещё он позволяет, определяет сам токен.",
    signedInOnly: "Вход выполнен. Агенты пока не могут читать отсюда.",
    signInAgain: "Срок входа истёк. Войдите снова, чтобы агенты могли читать.",
    toolsAttention: "Инструменты для агентов требуют внимания и недоступны.",
    tools: "Агенты могут использовать инструменты: {{actions}}.",
    toolsPlain: "Агенты могут использовать инструменты.",
    on: "Включено",
    off: "Выключено",
    triggerLabel: "{{name}} · {{bot}}",
    aBot: "Bot",
    tokenHolder: "Запустить может любой, у кого есть токен.",
    ownSlack: "Только ваш собственный аккаунт Slack.",
    approved: "Одобренные отправители: {{count}}.",
    approvedOrPaired:
      "Одобренные отправители: {{count}}, а также те, кого вы одобрите кодом сопряжения.",
    toolFree: "В общем чате нет инструментов.",
    slackProjects:
      "Каналов, связанных с проектом: {{count}}. Действуют обычные правила разрешений; иногда запросы можно одобрить из Slack.",
    project:
      "Работает в проекте по обычным правилам разрешений. Отправитель иногда может одобрять запросы прямо из чата.",
    peerProject: "Работает в проекте по обычным правилам разрешений.",
    bot: "Попадает в разговор одного из ваших ботов. Бот спрашивает перед действием, а одобрить из чата нельзя.",
    peerLabel: "Агент-партнёр: {{name}}",
    peerWho: "Любой, у кого есть токен этого партнёра.",
    sourceTriggers: "триггеры событий",
    sourceSlack: "Slack",
    sourceChat: "приложения чата",
    sourcePeers: "агенты-партнёры",
    noStarters: "Ни триггер событий, ни чат, ни агент-партнёр не могут запустить агента.",
    unread: "Не проверено, поэтому список может быть неполным: {{sources}}.",
    howTo:
      "Триггеры событий добавляются в настройках бота, чаты — ниже. Запланированные задачи и обязанности ботов тоже запускают агентов и здесь не показаны.",
    access:
      "Запущенный Bot работает с доступом своего разговора, включая входы на этом компьютере. «Только посмотреть и сообщить» — это указание Bot, а не блокировка.",
    loading: "Проверяем, что может запустить агента…",
    refresh: "Обновить",
  },
  sheet: {
    authorizationOnly:
      "Amble сохраняет это разрешение на этом компьютере. Чтение содержимого этой службы пока недоступно.",
  },
  capabilities: {
    mail: "Разрешить доступ только для чтения к почте.",
    calendar: "Разрешить доступ только для чтения к календарю.",
    files: "Разрешить доступ только для чтения к файлам.",
    tasks: "Разрешить доступ только для чтения к задачам.",
    contacts: "Разрешить доступ только для чтения к контактам.",
    notes: "Разрешить доступ только для чтения к заметкам.",
    sites: "Разрешить доступ только для чтения к сайтам.",
  },
  providers: {
    gitlab: {
      description:
        "Читайте обсуждения задач и запросов на слияние GitLab по ссылкам, которыми вы делитесь.",
      tokenHint:
        "Создайте личный токен доступа gitlab.com с областью read_api. Вставьте его здесь; доступ проверяется при чтении ссылки.",
    },
    jira: {
      description:
        "Читайте обсуждения и комментарии к задачам Jira по ссылкам, которыми вы делитесь.",
      tokenLabel: "Эл. почта и токен API",
      tokenHint:
        "Введите эл. почту учётной записи Atlassian, двоеточие и токен API либо вставьте ограниченный токен API с аутентификацией Bearer.",
    },
    asana: {
      description:
        "Читайте сведения и комментарии к задачам Asana по ссылкам, которыми вы делитесь.",
      tokenHint:
        "Создайте личный токен доступа Asana с доступом на чтение задач. Вставьте его здесь; доступ проверяется при чтении ссылки.",
    },
    trello: {
      description:
        "Читайте сведения и комментарии к карточкам Trello по ссылкам, которыми вы делитесь.",
      tokenLabel: "Ключ API и токен",
      tokenHint: "Введите ключ API Trello, двоеточие и пользовательский токен (key:token).",
    },
    airtable: {
      description: "Читайте записи Airtable по ссылкам, которыми вы делитесь.",
      tokenHint:
        "Создайте личный токен доступа Airtable с data.records:read. Вставьте его здесь; доступ проверяется при чтении ссылки.",
    },
    sentry: {
      description: "Читайте сведения о задачах и событиях Sentry по ссылкам, которыми вы делитесь.",
      tokenHint:
        "Создайте токен аутентификации Sentry с доступом на чтение задач. Вставьте его здесь.",
    },
    figma: {
      description: "Читайте комментарии к файлам Figma по ссылкам, которыми вы делитесь.",
      tokenHint:
        "Создайте личный токен доступа Figma с доступом на чтение файлов. Вставьте его здесь.",
    },
  },
  categories: {
    email: "Почта",
    calendar: "Календарь",
    files: "Файлы",
    messaging: "Сообщения",
    projects: "Проекты",
  },
  status: {
    connected: "Подключено",
    needsReauth: "Требуется вход",
    notConnected: "Не подключено",
    unavailable: "Недоступно",
    waiting: "Ожидание входа…",
  },
  actions: {
    connect: "Подключить",
    continueWith: "Продолжить с {{provider}}",
    reconnect: "Войти снова",
    disconnect: "Отключить",
    openSignIn: "Открыть вход",
    switchAccount: "Сменить аккаунт",
  },
  hints: {
    account: "Вход выполнен как {{account}}",
    needsReauth: "Срок сохранённого входа истёк. Войдите снова на этом компьютере.",
  },
  remoteSignIn: {
    title: "Войдите на компьютере {{computer}}",
    relay:
      "Это приложение подключено к нему через ретранслятор, поэтому результат входа не может вернуться сюда. Откройте Amble на том компьютере и нажмите «Подключить».",
    network:
      "Это приложение подключено к нему по сети, поэтому результат входа не может вернуться сюда. Откройте Amble на том компьютере и нажмите «Подключить».",
    onComputer:
      "Это приложение работает на компьютере {{computer}}, но не использует его локальное подключение.",
  },
  unavailableReasons: {
    oauthNotConfigured: "На этом компьютере отсутствуют учётные данные OAuth.",
    hostUnsupported: "Этот компьютер не поддерживает этот сервис.",
    notImplemented: "Этот сервис пока недоступен.",
  },
  oauth: {
    startFailed: "Не удалось начать вход.",
    openFailed: "Не удалось открыть страницу входа.",
    alreadyPending: "Вход уже выполняется. Завершите его на этом компьютере.",
    denied: "Вход отменён.",
    expired: "Время входа истекло. Повторите попытку.",
    failed: "Не удалось войти. Повторите попытку.",
    clientRejected: "Ключ входа отклонён. Обновите Amble и повторите попытку.",
  },
  disconnect: {
    title: "Отключить {{service}}?",
    message:
      "Amble удалит сохранённые учётные данные этого сервиса. Вы сможете подключиться снова позже.",
    confirm: "Отключить",
    failed: "Не удалось отключить этот сервис.",
  },
};

const uk: ServiceConnectionsCopy = {
  clientSetup: en.clientSetup,
  tokenSetup: {
    ...en.tokenSetup,
    advanced: "Додатково: використати токен доступу",
    invalid:
      "Це не токен доступу. Ідентифікатор клієнта, ідентифікатор застосунку, секрет або посилання тут не підійдуть.",
  },
  title: "Підключення",
  description:
    "Підключіть сервіси, які цей комп’ютер може використовувати для пошти, календаря, файлів, повідомлень і проєктів.",
  signInOnComputer:
    "Вхід виконується на цьому комп’ютері й повертається через локальний виклик. Інші пристрої можуть переглядати підключення та відключати їх.",
  searchPlaceholder: "Пошук підключень",
  noSearchResults: "Немає підключень, що відповідають запиту.",
  loading: "Завантаження підключень…",
  emptyTitle: "Немає доступних підключень",
  emptyHint:
    "Цей комп’ютер не повідомив про сервіси. Перевірте його налаштування підключення й оновіть список.",
  unsupportedTitle: "Підключення недоступні на цьому комп’ютері",
  unsupportedHint: "Оновіть Amble на цьому комп’ютері, щоб керувати підключеннями.",
  errorTitle: "Не вдалося завантажити підключення",
  errorHint: "Підключіться до цього комп’ютера знову й повторіть спробу.",
  refresh: "Оновити",
  filters: { connected: "Підключено", all: "Усі підключення" },
  connected: {
    groups: {
      passwordManagers: "Менеджери паролів",
      signIns: "Збережені входи",
      chatApps: "Месенджери",
      peers: "Агенти-партнери",
      tools: "Інструменти агентів",
    },
    details: {
      unlocked: "Розблоковано на цей сеанс",
      locked: "Розблокуйте, щоб агенти могли використовувати його логіни",
      slack: "Схвалених каналів: {{total}}",
      online: "У мережі",
      peer: "Може надсилати завдання на цей комп'ютер",
      signedIn: "Вхід виконано",
      keySaved: "Ключ збережено",
    },
    manage: "Керувати",
    lockedTag: "Заблоковано",
    checking: "Перевірка підключень…",
    unchecked: "Деякі підключення не вдалося перевірити.",
  },
  card: { vendorBy: "від {{vendor}}", connectTo: "Підключити {{service}}" },
  noInstalled: "Підключень ще немає",
  sections: { chatApps: "Amble у застосунках чату" },
  overview: {
    connected: "Підключено",
    starters: "Що може запустити агента",
    noneConnected: "Поки нічого не підключено.",
    connectedUnread: "Деякі підключення не перевірено, тому список може бути неповним.",
    canRead:
      "Агенти можуть читати дані через Amble. З цим входом Amble нічого не змінює й не надсилає.",
    token:
      "Використовується збережений токен. Ним користуються інструменти читання Amble; що ще він дозволяє, визначає сам токен.",
    signedInOnly: "Вхід виконано. Агенти ще не можуть читати звідси.",
    signInAgain: "Термін входу минув. Увійдіть знову, щоб агенти могли читати.",
    toolsAttention: "Інструменти для агентів потребують уваги й недоступні.",
    tools: "Агенти можуть використовувати інструменти: {{actions}}.",
    toolsPlain: "Агенти можуть використовувати інструменти.",
    on: "Увімкнено",
    off: "Вимкнено",
    triggerLabel: "{{name}} · {{bot}}",
    aBot: "Bot",
    tokenHolder: "Запустити може будь-хто, хто має токен.",
    ownSlack: "Лише ваш власний обліковий запис Slack.",
    approved: "Схвалені відправники: {{count}}.",
    approvedOrPaired:
      "Схвалені відправники: {{count}}, а також ті, кого ви схвалите кодом сполучення.",
    toolFree: "У загальному чаті немає інструментів.",
    slackProjects:
      "Каналів, пов’язаних із проєктом: {{count}}. Діють звичайні правила дозволів; інколи запити можна схвалити зі Slack.",
    project:
      "Працює в проєкті за звичайними правилами дозволів. Відправник інколи може схвалювати запити прямо з чату.",
    peerProject: "Працює в проєкті за звичайними правилами дозволів.",
    bot: "Потрапляє в розмову одного з ваших ботів. Бот питає перед дією, а схвалити з чату не можна.",
    peerLabel: "Агент-партнер: {{name}}",
    peerWho: "Будь-хто, хто має токен цього партнера.",
    sourceTriggers: "тригери подій",
    sourceSlack: "Slack",
    sourceChat: "застосунки чату",
    sourcePeers: "агенти-партнери",
    noStarters: "Жоден тригер подій, чат чи агент-партнер не може запустити агента.",
    unread: "Не перевірено, тож список може бути неповним: {{sources}}.",
    howTo:
      "Тригери подій додаються в налаштуваннях бота, чати — нижче. Заплановані завдання та обов’язки ботів теж запускають агентів і тут не показані.",
    access:
      "Запущений Bot працює з доступом своєї розмови, зокрема з входами на цьому комп'ютері. «Лише подивитися й повідомити» — це вказівка для Bot, а не блокування.",
    loading: "Перевіряємо, що може запустити агента…",
    refresh: "Оновити",
  },
  sheet: {
    authorizationOnly:
      "Amble зберігає цей дозвіл на цьому комп'ютері. Читання вмісту цієї служби ще недоступне.",
  },
  capabilities: {
    mail: "Дозволити доступ лише для читання до пошти.",
    calendar: "Дозволити доступ лише для читання до календаря.",
    files: "Дозволити доступ лише для читання до файлів.",
    tasks: "Дозволити доступ лише для читання до завдань.",
    contacts: "Дозволити доступ лише для читання до контактів.",
    notes: "Дозволити доступ лише для читання до нотаток.",
    sites: "Дозволити доступ лише для читання до сайтів.",
  },
  providers: {
    gitlab: {
      description:
        "Читайте обговорення завдань і запитів на злиття GitLab за посиланнями, якими ви ділитеся.",
      tokenHint:
        "Створіть особистий токен доступу gitlab.com з областю read_api. Вставте його тут; доступ перевіряється під час читання посилання.",
    },
    jira: {
      description:
        "Читайте обговорення та коментарі до завдань Jira за посиланнями, якими ви ділитеся.",
      tokenLabel: "Ел. пошта й токен API",
      tokenHint:
        "Введіть ел. пошту облікового запису Atlassian, двокрапку й токен API або вставте обмежений токен API з автентифікацією Bearer.",
    },
    asana: {
      description:
        "Читайте подробиці та коментарі до завдань Asana за посиланнями, якими ви ділитеся.",
      tokenHint:
        "Створіть особистий токен доступу Asana з доступом на читання завдань. Вставте його тут; доступ перевіряється під час читання посилання.",
    },
    trello: {
      description:
        "Читайте подробиці та коментарі до карток Trello за посиланнями, якими ви ділитеся.",
      tokenLabel: "Ключ API й токен",
      tokenHint: "Введіть ключ API Trello, двокрапку й токен користувача (key:token).",
    },
    airtable: {
      description: "Читайте записи Airtable за посиланнями, якими ви ділитеся.",
      tokenHint:
        "Створіть особистий токен доступу Airtable з data.records:read. Вставте його тут; доступ перевіряється під час читання посилання.",
    },
    sentry: {
      description: "Читайте подробиці завдань і подій Sentry за посиланнями, якими ви ділитеся.",
      tokenHint:
        "Створіть токен автентифікації Sentry з доступом на читання завдань. Вставте його тут.",
    },
    figma: {
      description: "Читайте коментарі до файлів Figma за посиланнями, якими ви ділитеся.",
      tokenHint:
        "Створіть особистий токен доступу Figma з доступом на читання файлів. Вставте його тут.",
    },
  },
  categories: {
    email: "Пошта",
    calendar: "Календар",
    files: "Файли",
    messaging: "Повідомлення",
    projects: "Проєкти",
  },
  status: {
    connected: "Підключено",
    needsReauth: "Потрібен вхід",
    notConnected: "Не підключено",
    unavailable: "Недоступно",
    waiting: "Очікування входу…",
  },
  actions: {
    connect: "Підключити",
    continueWith: "Продовжити з {{provider}}",
    reconnect: "Увійти знову",
    disconnect: "Відключити",
    openSignIn: "Відкрити вхід",
    switchAccount: "Змінити обліковий запис",
  },
  hints: {
    account: "Вхід виконано як {{account}}",
    needsReauth: "Термін збереженого входу минув. Увійдіть знову на цьому комп’ютері.",
  },
  remoteSignIn: {
    title: "Увійдіть на комп’ютері {{computer}}",
    relay:
      "Цей застосунок під’єднано до нього через ретранслятор, тому результат входу не може повернутися сюди. Відкрийте Amble на тому комп’ютері й натисніть «Підключити».",
    network:
      "Цей застосунок під’єднано до нього через мережу, тому результат входу не може повернутися сюди. Відкрийте Amble на тому комп’ютері й натисніть «Підключити».",
    onComputer:
      "Цей застосунок працює на комп’ютері {{computer}}, але не використовує його локальне з’єднання.",
  },
  unavailableReasons: {
    oauthNotConfigured: "На цьому комп’ютері відсутні облікові дані OAuth.",
    hostUnsupported: "Цей комп’ютер не підтримує цей сервіс.",
    notImplemented: "Цей сервіс ще недоступний.",
  },
  oauth: {
    startFailed: "Не вдалося почати вхід.",
    openFailed: "Не вдалося відкрити сторінку входу.",
    alreadyPending: "Вхід уже виконується. Завершіть його на цьому комп’ютері.",
    denied: "Вхід скасовано.",
    expired: "Час входу минув. Повторіть спробу.",
    failed: "Не вдалося ввійти. Повторіть спробу.",
    clientRejected: "Ключ входу відхилено. Оновіть Amble і спробуйте ще раз.",
  },
  disconnect: {
    title: "Відключити {{service}}?",
    message:
      "Amble видалить збережені облікові дані цього сервісу. Ви зможете підключитися знову пізніше.",
    confirm: "Відключити",
    failed: "Не вдалося відключити цей сервіс.",
  },
};

const zhCN: ServiceConnectionsCopy = {
  clientSetup: en.clientSetup,
  tokenSetup: {
    ...en.tokenSetup,
    advanced: "高级：使用访问令牌",
    invalid: "这不是访问令牌。客户端 ID、应用程序 ID、密钥或链接在这里无效。",
  },
  title: "连接",
  description: "连接此计算机可用于电子邮件、日历、文件、消息和项目的服务。",
  signInOnComputer: "登录在此计算机上运行，并通过本地回调返回。其他设备可以查看连接并断开连接。",
  searchPlaceholder: "搜索连接",
  noSearchResults: "没有与搜索匹配的连接。",
  loading: "正在加载连接…",
  emptyTitle: "没有可用的连接",
  emptyHint: "此计算机未报告任何服务。请检查其连接设置，然后刷新。",
  unsupportedTitle: "此计算机不支持连接",
  unsupportedHint: "请更新此计算机上的 Amble 以管理连接。",
  errorTitle: "无法加载连接",
  errorHint: "请重新连接此计算机，然后重试。",
  refresh: "刷新",
  filters: { connected: "已连接", all: "全部连接" },
  connected: {
    groups: {
      passwordManagers: "密码管理器",
      signIns: "已保存的登录",
      chatApps: "聊天应用",
      peers: "智能体对等端",
      tools: "智能体工具",
    },
    details: {
      unlocked: "本次会话已解锁",
      locked: "解锁后代理才能使用其中的登录信息",
      slack: "已批准的频道：{{total}}",
      online: "在线",
      peer: "可以向此电脑发送任务",
      signedIn: "已登录",
      keySaved: "密钥已保存",
    },
    manage: "管理",
    lockedTag: "已锁定",
    checking: "正在检查连接…",
    unchecked: "部分连接无法检查。",
  },
  card: { vendorBy: "来自 {{vendor}}", connectTo: "连接 {{service}}" },
  noInstalled: "尚无连接",
  sections: { chatApps: "在聊天应用中使用 Amble" },
  overview: {
    connected: "已连接",
    starters: "哪些可以启动代理",
    noneConnected: "尚未连接任何内容。",
    connectedUnread: "部分连接未检查，因此此列表可能不完整。",
    canRead: "智能体可以通过 Amble 读取。Amble 不会用此登录更改或发送任何内容。",
    token: "使用已保存的令牌。Amble 的读取工具会使用它；它还允许什么由令牌本身决定。",
    signedInOnly: "已登录。代理暂时还无法读取。",
    signInAgain: "登录已过期。请重新登录，代理才能读取。",
    toolsAttention: "它的代理工具需要处理，目前无法使用。",
    tools: "代理可以使用它的工具：{{actions}}。",
    toolsPlain: "代理可以使用它的工具。",
    on: "开",
    off: "关",
    triggerLabel: "{{name}} · {{bot}}",
    aBot: "某个 Bot",
    tokenHolder: "持有其令牌的任何人都可以启动。",
    ownSlack: "仅限你自己的 Slack 账号。",
    approved: "已批准的发送者：{{count}}。",
    approvedOrPaired: "已批准的发送者：{{count}}，以及你通过配对码批准的人。",
    toolFree: "普通聊天没有任何工具。",
    slackProjects: "关联到项目的频道：{{count}}。适用常规权限规则；你有时可以在 Slack 中批准请求。",
    project: "按常规权限规则在项目中工作。发送者有时可以在聊天中批准请求。",
    peerProject: "按常规权限规则在项目中工作。",
    bot: "发送到你的某个 Bot 的对话。它执行前会先询问，聊天中不提供批准。",
    peerLabel: "对等代理：{{name}}",
    peerWho: "持有该对等方令牌的任何人。",
    sourceTriggers: "事件触发器",
    sourceSlack: "Slack",
    sourceChat: "聊天应用",
    sourcePeers: "对等代理",
    noStarters: "没有任何事件触发器、聊天应用或对等智能体可以启动智能体。",
    unread: "以下内容未检查，列表可能不完整：{{sources}}。",
    howTo:
      "在 Bot 设置中添加事件触发器，在下方添加聊天应用。定时任务和 Bot 职责也会启动智能体，此处未列出。",
    access:
      "被触发的 Bot 使用其对话本身的访问权限工作，包括这台电脑上的任何登录。“仅查看并告诉我”是给 Bot 的指示，而不是限制。",
    loading: "正在检查哪些可以启动代理…",
    refresh: "刷新",
  },
  sheet: {
    authorizationOnly: "Amble 将此授权保存在这台电脑上。目前还无法读取此服务的内容。",
  },
  capabilities: {
    mail: "授予对邮件的只读访问权限。",
    calendar: "授予对日历的只读访问权限。",
    files: "授予对文件的只读访问权限。",
    tasks: "授予对任务的只读访问权限。",
    contacts: "授予对联系人的只读访问权限。",
    notes: "授予对笔记的只读访问权限。",
    sites: "授予对网站的只读访问权限。",
  },
  providers: {
    gitlab: {
      description: "从你分享的链接中读取 GitLab 议题和合并请求讨论。",
      tokenHint:
        "创建具有 read_api 范围的 gitlab.com 个人访问令牌。粘贴到此处；读取链接时会检查访问权限。",
    },
    jira: {
      description: "从你分享的链接中读取 Jira 议题讨论和评论。",
      tokenLabel: "电子邮件和 API 令牌",
      tokenHint:
        "输入 Atlassian 账户电子邮件、冒号和 API 令牌，或粘贴使用 Bearer 认证的限定范围 API 令牌。",
    },
    asana: {
      description: "从你分享的链接中读取 Asana 任务详情和评论。",
      tokenHint:
        "创建具有任务读取权限的 Asana 个人访问令牌。粘贴到此处；读取链接时会检查访问权限。",
    },
    trello: {
      description: "从你分享的链接中读取 Trello 卡片详情和评论。",
      tokenLabel: "API 密钥和令牌",
      tokenHint: "输入 Trello API 密钥、冒号和用户令牌（key:token）。",
    },
    airtable: {
      description: "从你分享的链接中读取 Airtable 记录。",
      tokenHint:
        "创建具有 data.records:read 权限的 Airtable 个人访问令牌。粘贴到此处；读取链接时会检查访问权限。",
    },
    sentry: {
      description: "从你分享的链接中读取 Sentry 议题详情和事件。",
      tokenHint: "创建具有议题读取权限的 Sentry 认证令牌。粘贴到此处。",
    },
    figma: {
      description: "从你分享的链接中读取 Figma 文件评论。",
      tokenHint: "创建具有文件读取权限的 Figma 个人访问令牌。粘贴到此处。",
    },
  },
  categories: {
    email: "电子邮件",
    calendar: "日历",
    files: "文件",
    messaging: "消息",
    projects: "项目",
  },
  status: {
    connected: "已连接",
    needsReauth: "需要重新登录",
    notConnected: "未连接",
    unavailable: "不可用",
    waiting: "等待登录…",
  },
  actions: {
    connect: "连接",
    continueWith: "使用 {{provider}} 继续",
    reconnect: "重新登录",
    disconnect: "断开连接",
    openSignIn: "打开登录",
    switchAccount: "切换账号",
  },
  hints: {
    account: "已登录为 {{account}}",
    needsReauth: "保存的登录已过期。请在此计算机上重新登录。",
  },
  remoteSignIn: {
    title: "请在 {{computer}} 上登录",
    relay:
      "此应用通过中继连接到该计算机，因此登录结果无法返回到这里。请在该计算机上打开 Amble，然后选择“连接”。",
    network:
      "此应用通过网络连接到该计算机，因此登录结果无法返回到这里。请在该计算机上打开 Amble，然后选择“连接”。",
    onComputer: "此应用就在 {{computer}} 上，但未使用其本地连接。",
  },
  unavailableReasons: {
    oauthNotConfigured: "此计算机缺少 OAuth 凭据。",
    hostUnsupported: "此计算机不支持此服务。",
    notImplemented: "此服务尚不可用。",
  },
  oauth: {
    startFailed: "无法开始登录。",
    openFailed: "无法打开登录页面。",
    alreadyPending: "登录已在进行中。请在此计算机上完成。",
    denied: "登录已取消。",
    expired: "登录超时。请重试。",
    failed: "登录失败。请重试。",
    clientRejected: "登录密钥被拒绝。请更新 Amble 后重试。",
  },
  disconnect: {
    title: "断开 {{service}}？",
    message: "Amble 将删除此服务的已保存凭据。你可以稍后重新连接。",
    confirm: "断开连接",
    failed: "无法断开此服务的连接。",
  },
};

export const SERVICE_CONNECTIONS_COPY: Record<SupportedLocale, ServiceConnectionsCopy> = {
  en,
  ar,
  es,
  fr,
  ja,
  ko,
  "pt-BR": ptBR,
  ru,
  uk,
  "zh-CN": zhCN,
};

export function withServiceConnections<Resource extends object>(
  resource: Resource,
  locale: SupportedLocale,
) {
  return { ...resource, serviceConnections: SERVICE_CONNECTIONS_COPY[locale] };
}
