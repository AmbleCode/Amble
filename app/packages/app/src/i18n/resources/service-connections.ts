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
  paidRequiredTitle: string;
  paidRequiredHint: string;
  paidRequiredAction: string;
  filters: Record<"connected" | "all", string>;
  chips: Record<"all" | "popular", string>;
  summary: Record<"connected" | "manage", string>;
  card: Record<"vendorBy" | "connectTo", string>;
  sections: Record<"chatApps", string>;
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
  actions: Record<"connect" | "reconnect" | "disconnect" | "openSignIn", string>;
  hints: Record<"account" | "needsReauth" | "remoteSignIn", string>;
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
    "hint" | "label" | "placeholder" | "save" | "saving" | "invalid" | "storageFailed" | "failed",
    string
  >;
  oauth: Record<
    "startFailed" | "openFailed" | "alreadyPending" | "denied" | "expired" | "failed",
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
  paidRequiredTitle: "Connections are included in Amble Premium and above",
  paidRequiredHint:
    "Upgrade the account signed in on this computer to add Google, Microsoft, Slack, GitHub and other connections.",
  paidRequiredAction: "Open Account settings",
  filters: { connected: "Connected", all: "All connections" },
  chips: { all: "All", popular: "Popular" },
  summary: { connected: "{{count}} connected", manage: "Manage" },
  card: { vendorBy: "by {{vendor}}", connectTo: "Connect {{service}}" },
  noInstalled: "No connections yet",
  sections: { chatApps: "Amble in your chat apps" },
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
    reconnect: "Reconnect",
    disconnect: "Disconnect",
    openSignIn: "Open sign-in",
  },
  hints: {
    account: "Signed in as {{account}}",
    needsReauth: "The saved sign-in expired. Reconnect on this computer.",
    remoteSignIn: "Sign-in must run on this computer.",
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
    hint: "A pasted access token expires after about an hour. When reads stop working, add a new one. Use Amble sign-in for a connection that lasts.",
    label: "Access token",
    placeholder: "Paste the access token",
    save: "Use token",
    saving: "Saving...",
    invalid: "That doesn't look like an access token.",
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
  },
  disconnect: {
    title: "Disconnect {{service}}?",
    message: "Amble will delete its saved credentials for this service. You can reconnect later.",
    confirm: "Disconnect",
    failed: "Couldn't disconnect this service.",
  },
};

const ar: ServiceConnectionsCopy = {
  clientSetup: {
    hint: "أنشئ عميل OAuth لسطح المكتب في وحدة تحكم المزوّد، ثم الصق معرّف العميل. يخزّنه Amble على هذا الكمبيوتر فقط.",
    clientIdLabel: "معرّف العميل",
    clientIdPlaceholder: "الصق معرّف العميل",
    clientSecretLabel: "سرّ العميل (اختياري)",
    clientSecretHint: "اتركه فارغًا لعملاء سطح المكتب والعملاء العامين. يسجّل Amble الدخول باستخدام PKCE.",
    save: "حفظ",
    saving: "جارٍ الحفظ...",
    invalid: "أدخل معرّف العميل من وحدة تحكم المزوّد.",
    storageFailed: "تعذّر حفظ عميل OAuth على هذا الكمبيوتر.",
    failed: "تعذّر حفظ عميل OAuth.",
  },
  tokenSetup: {
    hint: "تنتهي صلاحية رمز الوصول الملصق بعد نحو ساعة. عند توقف القراءة، أضف رمزًا جديدًا. استخدم تسجيل دخول Amble لاتصال يدوم.",
    label: "رمز الوصول",
    placeholder: "الصق رمز الوصول",
    save: "استخدام الرمز",
    saving: "جارٍ الحفظ...",
    invalid: "لا يبدو هذا رمز وصول صالحًا.",
    storageFailed: "تعذّر حفظ الرمز على هذا الكمبيوتر.",
    failed: "تعذّر حفظ الرمز.",
  },
  paidRequiredTitle: "الاتصالات متضمنة في Amble Premium وما فوق",
  paidRequiredHint:
    "قم بترقية الحساب المسجّل دخوله على هذا الكمبيوتر لإضافة Google وMicrosoft وSlack وGitHub واتصالات أخرى.",
  paidRequiredAction: "فتح إعدادات الحساب",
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
  chips: { all: "الكل", popular: "شائعة" },
  summary: { connected: "{{count}} متصلة", manage: "إدارة" },
  card: { vendorBy: "بواسطة {{vendor}}", connectTo: "الاتصال بـ {{service}}" },
  noInstalled: "لا توجد اتصالات بعد",
  sections: { chatApps: "Amble في تطبيقات المحادثة" },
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
    reconnect: "إعادة الاتصال",
    disconnect: "قطع الاتصال",
    openSignIn: "فتح تسجيل الدخول",
  },
  hints: {
    account: "مسجّل الدخول باسم {{account}}",
    needsReauth: "انتهت صلاحية تسجيل الدخول المحفوظ. أعد الاتصال على هذا الكمبيوتر.",
    remoteSignIn: "يجب أن يتم تسجيل الدخول على هذا الكمبيوتر.",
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
  },
  disconnect: {
    title: "قطع اتصال {{service}}؟",
    message: "سيحذف Amble بيانات الاعتماد المحفوظة لهذه الخدمة. يمكنك إعادة الاتصال لاحقًا.",
    confirm: "قطع الاتصال",
    failed: "تعذر قطع اتصال هذه الخدمة.",
  },
};

const es: ServiceConnectionsCopy = {
  clientSetup: {
    hint: "Crea un cliente OAuth de escritorio en la consola del proveedor y pega su ID de cliente. Amble lo guarda solo en esta computadora.",
    clientIdLabel: "ID de cliente",
    clientIdPlaceholder: "Pega el ID de cliente",
    clientSecretLabel: "Secreto de cliente (opcional)",
    clientSecretHint: "Déjalo vacío para clientes de escritorio y públicos. Amble inicia sesión con PKCE.",
    save: "Guardar",
    saving: "Guardando...",
    invalid: "Introduce el ID de cliente de la consola del proveedor.",
    storageFailed: "No se pudo guardar el cliente OAuth en esta computadora.",
    failed: "No se pudo guardar el cliente OAuth.",
  },
  tokenSetup: {
    hint: "Un token de acceso pegado caduca en aproximadamente una hora. Cuando las lecturas dejen de funcionar, añade uno nuevo. Usa el inicio de sesión de Amble para una conexión duradera.",
    label: "Token de acceso",
    placeholder: "Pega el token de acceso",
    save: "Usar token",
    saving: "Guardando...",
    invalid: "Eso no parece un token de acceso.",
    storageFailed: "No se pudo guardar el token en esta computadora.",
    failed: "No se pudo guardar el token.",
  },
  paidRequiredTitle: "Las conexiones están incluidas en Amble Premium y superiores",
  paidRequiredHint:
    "Actualiza la cuenta iniciada en esta computadora para añadir Google, Microsoft, Slack, GitHub y otras conexiones.",
  paidRequiredAction: "Abrir ajustes de la cuenta",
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
  chips: { all: "Todo", popular: "Populares" },
  summary: { connected: "{{count}} conectadas", manage: "Administrar" },
  card: { vendorBy: "por {{vendor}}", connectTo: "Conectar {{service}}" },
  noInstalled: "Aún no hay conexiones",
  sections: { chatApps: "Amble en tus apps de mensajería" },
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
    reconnect: "Reconectar",
    disconnect: "Desconectar",
    openSignIn: "Abrir inicio de sesión",
  },
  hints: {
    account: "Sesión iniciada como {{account}}",
    needsReauth: "El inicio de sesión guardado caducó. Vuelve a conectar en este ordenador.",
    remoteSignIn: "El inicio de sesión debe ejecutarse en este ordenador.",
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
  clientSetup: {
    hint: "Créez un client OAuth de bureau dans la console du fournisseur, puis collez son ID client. Amble l'enregistre uniquement sur cet ordinateur.",
    clientIdLabel: "ID client",
    clientIdPlaceholder: "Collez l'ID client",
    clientSecretLabel: "Secret client (facultatif)",
    clientSecretHint: "Laissez vide pour les clients de bureau et publics. Amble se connecte avec PKCE.",
    save: "Enregistrer",
    saving: "Enregistrement...",
    invalid: "Saisissez l'ID client indiqué dans la console du fournisseur.",
    storageFailed: "Impossible d'enregistrer le client OAuth sur cet ordinateur.",
    failed: "Impossible d'enregistrer le client OAuth.",
  },
  tokenSetup: {
    hint: "Un jeton d'accès collé expire au bout d'environ une heure. Si les lectures s'arrêtent, ajoutez-en un nouveau. Utilisez la connexion Amble pour une connexion durable.",
    label: "Jeton d'accès",
    placeholder: "Collez le jeton d'accès",
    save: "Utiliser le jeton",
    saving: "Enregistrement...",
    invalid: "Cela ne ressemble pas à un jeton d'accès.",
    storageFailed: "Impossible d'enregistrer le jeton sur cet ordinateur.",
    failed: "Impossible d'enregistrer le jeton.",
  },
  paidRequiredTitle: "Les connexions sont incluses dans Amble Premium et au-delà",
  paidRequiredHint:
    "Passez le compte connecté sur cet ordinateur à un forfait supérieur pour ajouter Google, Microsoft, Slack, GitHub et d'autres connexions.",
  paidRequiredAction: "Ouvrir les paramètres du compte",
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
  chips: { all: "Tout", popular: "Populaires" },
  summary: { connected: "{{count}} connectées", manage: "Gérer" },
  card: { vendorBy: "par {{vendor}}", connectTo: "Connecter {{service}}" },
  noInstalled: "Aucune connexion pour l'instant",
  sections: { chatApps: "Amble dans vos applications de messagerie" },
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
    reconnect: "Reconnecter",
    disconnect: "Déconnecter",
    openSignIn: "Ouvrir la connexion",
  },
  hints: {
    account: "Connecté en tant que {{account}}",
    needsReauth: "La connexion enregistrée a expiré. Reconnectez-vous sur cet ordinateur.",
    remoteSignIn: "La connexion doit s’exécuter sur cet ordinateur.",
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
  clientSetup: {
    hint: "プロバイダーのコンソールでデスクトップ用 OAuth クライアントを作成し、クライアント ID を貼り付けます。Amble はこのコンピューターにのみ保存します。",
    clientIdLabel: "クライアント ID",
    clientIdPlaceholder: "クライアント ID を貼り付け",
    clientSecretLabel: "クライアント シークレット（任意）",
    clientSecretHint: "デスクトップおよびパブリック クライアントでは空のままにします。Amble は PKCE でサインインします。",
    save: "保存",
    saving: "保存中...",
    invalid: "プロバイダーのコンソールのクライアント ID を入力してください。",
    storageFailed: "このコンピューターに OAuth クライアントを保存できませんでした。",
    failed: "OAuth クライアントを保存できませんでした。",
  },
  tokenSetup: {
    hint: "貼り付けたアクセス トークンは約 1 時間で期限切れになります。読み取りが止まったら新しいトークンを追加してください。長く続く接続には Amble のサインインを使用してください。",
    label: "アクセス トークン",
    placeholder: "アクセス トークンを貼り付け",
    save: "トークンを使用",
    saving: "保存中...",
    invalid: "アクセス トークンの形式ではないようです。",
    storageFailed: "このコンピューターにトークンを保存できませんでした。",
    failed: "トークンを保存できませんでした。",
  },
  paidRequiredTitle: "接続は Amble Premium 以上に含まれます",
  paidRequiredHint:
    "このコンピューターにサインインしているアカウントをアップグレードして、Google、Microsoft、Slack、GitHub などの接続を追加します。",
  paidRequiredAction: "アカウント設定を開く",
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
  chips: { all: "すべて", popular: "人気" },
  summary: { connected: "{{count}} 件接続済み", manage: "管理" },
  card: { vendorBy: "{{vendor}} 提供", connectTo: "{{service}} を接続" },
  noInstalled: "まだ接続がありません",
  sections: { chatApps: "チャットアプリで使う Amble" },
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
    reconnect: "再接続",
    disconnect: "切断",
    openSignIn: "サインインを開く",
  },
  hints: {
    account: "{{account}} でサインイン中",
    needsReauth: "保存されたサインインの期限が切れました。このコンピューターで再接続してください。",
    remoteSignIn: "サインインはこのコンピューターで実行する必要があります。",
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
  },
  disconnect: {
    title: "{{service}} を切断しますか？",
    message: "Amble はこのサービスの保存済み認証情報を削除します。後で再接続できます。",
    confirm: "切断",
    failed: "このサービスを切断できませんでした。",
  },
};

const ko: ServiceConnectionsCopy = {
  clientSetup: {
    hint: "공급자 콘솔에서 데스크톱 OAuth 클라이언트를 만들고 클라이언트 ID를 붙여넣으세요. Amble은 이 컴퓨터에만 저장합니다.",
    clientIdLabel: "클라이언트 ID",
    clientIdPlaceholder: "클라이언트 ID 붙여넣기",
    clientSecretLabel: "클라이언트 보안 비밀(선택 사항)",
    clientSecretHint: "데스크톱 및 공개 클라이언트에서는 비워 두세요. Amble은 PKCE로 로그인합니다.",
    save: "저장",
    saving: "저장 중...",
    invalid: "공급자 콘솔의 클라이언트 ID를 입력하세요.",
    storageFailed: "이 컴퓨터에 OAuth 클라이언트를 저장하지 못했습니다.",
    failed: "OAuth 클라이언트를 저장하지 못했습니다.",
  },
  tokenSetup: {
    hint: "붙여넣은 액세스 토큰은 약 1시간 후 만료됩니다. 읽기가 멈추면 새 토큰을 추가하세요. 오래 유지되는 연결에는 Amble 로그인을 사용하세요.",
    label: "액세스 토큰",
    placeholder: "액세스 토큰 붙여넣기",
    save: "토큰 사용",
    saving: "저장 중...",
    invalid: "액세스 토큰 형식이 아닌 것 같습니다.",
    storageFailed: "이 컴퓨터에 토큰을 저장하지 못했습니다.",
    failed: "토큰을 저장하지 못했습니다.",
  },
  paidRequiredTitle: "연결은 Amble Premium 이상에 포함됩니다",
  paidRequiredHint:
    "이 컴퓨터에 로그인한 계정을 업그레이드하여 Google, Microsoft, Slack, GitHub 및 기타 연결을 추가하세요.",
  paidRequiredAction: "계정 설정 열기",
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
  chips: { all: "전체", popular: "인기" },
  summary: { connected: "{{count}}개 연결됨", manage: "관리" },
  card: { vendorBy: "{{vendor}} 제공", connectTo: "{{service}} 연결" },
  noInstalled: "아직 연결이 없습니다",
  sections: { chatApps: "채팅 앱에서 사용하는 Amble" },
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
    reconnect: "다시 연결",
    disconnect: "연결 해제",
    openSignIn: "로그인 열기",
  },
  hints: {
    account: "{{account}}(으)로 로그인됨",
    needsReauth: "저장된 로그인이 만료되었습니다. 이 컴퓨터에서 다시 연결하세요.",
    remoteSignIn: "로그인은 이 컴퓨터에서 실행해야 합니다.",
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
  },
  disconnect: {
    title: "{{service}} 연결을 해제할까요?",
    message: "Amble가 이 서비스의 저장된 자격 증명을 삭제합니다. 나중에 다시 연결할 수 있습니다.",
    confirm: "연결 해제",
    failed: "이 서비스의 연결을 해제하지 못했습니다.",
  },
};

const ptBR: ServiceConnectionsCopy = {
  clientSetup: {
    hint: "Crie um cliente OAuth para desktop no console do provedor e cole o ID do cliente. O Amble o armazena apenas neste computador.",
    clientIdLabel: "ID do cliente",
    clientIdPlaceholder: "Cole o ID do cliente",
    clientSecretLabel: "Segredo do cliente (opcional)",
    clientSecretHint: "Deixe vazio para clientes para desktop e públicos. O Amble faz login com PKCE.",
    save: "Salvar",
    saving: "Salvando...",
    invalid: "Digite o ID do cliente do console do provedor.",
    storageFailed: "Não foi possível salvar o cliente OAuth neste computador.",
    failed: "Não foi possível salvar o cliente OAuth.",
  },
  tokenSetup: {
    hint: "Um token de acesso colado expira em cerca de uma hora. Quando as leituras pararem de funcionar, adicione um novo. Use o login do Amble para uma conexão duradoura.",
    label: "Token de acesso",
    placeholder: "Cole o token de acesso",
    save: "Usar token",
    saving: "Salvando...",
    invalid: "Isso não parece um token de acesso.",
    storageFailed: "Não foi possível salvar o token neste computador.",
    failed: "Não foi possível salvar o token.",
  },
  paidRequiredTitle: "As conexões estão incluídas no Amble Premium e superiores",
  paidRequiredHint:
    "Faça upgrade da conta conectada neste computador para adicionar Google, Microsoft, Slack, GitHub e outras conexões.",
  paidRequiredAction: "Abrir configurações da conta",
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
  chips: { all: "Tudo", popular: "Populares" },
  summary: { connected: "{{count}} conectadas", manage: "Gerenciar" },
  card: { vendorBy: "por {{vendor}}", connectTo: "Conectar {{service}}" },
  noInstalled: "Ainda não há conexões",
  sections: { chatApps: "Amble nos seus apps de mensagens" },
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
    reconnect: "Reconectar",
    disconnect: "Desconectar",
    openSignIn: "Abrir entrada",
  },
  hints: {
    account: "Conectado como {{account}}",
    needsReauth: "A entrada salva expirou. Reconecte neste computador.",
    remoteSignIn: "A entrada deve ser executada neste computador.",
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
  clientSetup: {
    hint: "Создайте настольный OAuth-клиент в консоли поставщика и вставьте его идентификатор клиента. Amble хранит его только на этом компьютере.",
    clientIdLabel: "Идентификатор клиента",
    clientIdPlaceholder: "Вставьте идентификатор клиента",
    clientSecretLabel: "Секрет клиента (необязательно)",
    clientSecretHint: "Оставьте пустым для настольных и публичных клиентов. Amble входит через PKCE.",
    save: "Сохранить",
    saving: "Сохранение...",
    invalid: "Введите идентификатор клиента из консоли поставщика.",
    storageFailed: "Не удалось сохранить OAuth-клиент на этом компьютере.",
    failed: "Не удалось сохранить OAuth-клиент.",
  },
  tokenSetup: {
    hint: "Срок действия вставленного токена доступа — около часа. Когда чтение перестанет работать, добавьте новый. Для долговременного подключения используйте вход через Amble.",
    label: "Токен доступа",
    placeholder: "Вставьте токен доступа",
    save: "Использовать токен",
    saving: "Сохранение...",
    invalid: "Это не похоже на токен доступа.",
    storageFailed: "Не удалось сохранить токен на этом компьютере.",
    failed: "Не удалось сохранить токен.",
  },
  paidRequiredTitle: "Подключения включены в Amble Premium и выше",
  paidRequiredHint:
    "Обновите аккаунт, в который выполнен вход на этом компьютере, чтобы добавить Google, Microsoft, Slack, GitHub и другие подключения.",
  paidRequiredAction: "Открыть настройки аккаунта",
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
  chips: { all: "Все", popular: "Популярные" },
  summary: { connected: "{{count}} подключено", manage: "Управлять" },
  card: { vendorBy: "от {{vendor}}", connectTo: "Подключить {{service}}" },
  noInstalled: "Подключений пока нет",
  sections: { chatApps: "Amble в приложениях чата" },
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
    reconnect: "Переподключить",
    disconnect: "Отключить",
    openSignIn: "Открыть вход",
  },
  hints: {
    account: "Вход выполнен как {{account}}",
    needsReauth: "Срок сохранённого входа истёк. Переподключитесь на этом компьютере.",
    remoteSignIn: "Вход должен выполняться на этом компьютере.",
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
  clientSetup: {
    hint: "Створіть настільний клієнт OAuth у консолі постачальника й вставте його ідентифікатор клієнта. Amble зберігає його лише на цьому комп’ютері.",
    clientIdLabel: "Ідентифікатор клієнта",
    clientIdPlaceholder: "Вставте ідентифікатор клієнта",
    clientSecretLabel: "Секрет клієнта (необов’язково)",
    clientSecretHint: "Залиште порожнім для настільних і публічних клієнтів. Amble входить через PKCE.",
    save: "Зберегти",
    saving: "Збереження...",
    invalid: "Введіть ідентифікатор клієнта з консолі постачальника.",
    storageFailed: "Не вдалося зберегти клієнт OAuth на цьому комп’ютері.",
    failed: "Не вдалося зберегти клієнт OAuth.",
  },
  tokenSetup: {
    hint: "Термін дії вставленого токена доступу — близько години. Коли читання перестане працювати, додайте новий. Для тривалого підключення використовуйте вхід через Amble.",
    label: "Токен доступу",
    placeholder: "Вставте токен доступу",
    save: "Використати токен",
    saving: "Збереження...",
    invalid: "Це не схоже на токен доступу.",
    storageFailed: "Не вдалося зберегти токен на цьому комп’ютері.",
    failed: "Не вдалося зберегти токен.",
  },
  paidRequiredTitle: "Підключення включено до Amble Premium і вище",
  paidRequiredHint:
    "Оновіть обліковий запис, у який виконано вхід на цьому комп’ютері, щоб додати Google, Microsoft, Slack, GitHub та інші підключення.",
  paidRequiredAction: "Відкрити налаштування облікового запису",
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
  chips: { all: "Усі", popular: "Популярні" },
  summary: { connected: "{{count}} підключено", manage: "Керувати" },
  card: { vendorBy: "від {{vendor}}", connectTo: "Підключити {{service}}" },
  noInstalled: "Підключень ще немає",
  sections: { chatApps: "Amble у застосунках чату" },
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
    reconnect: "Перепідключити",
    disconnect: "Відключити",
    openSignIn: "Відкрити вхід",
  },
  hints: {
    account: "Вхід виконано як {{account}}",
    needsReauth: "Термін збереженого входу минув. Перепідключіться на цьому комп’ютері.",
    remoteSignIn: "Вхід має виконуватися на цьому комп’ютері.",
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
  clientSetup: {
    hint: "在提供商控制台中创建桌面 OAuth 客户端，然后粘贴其客户端 ID。Amble 仅将其保存在此电脑上。",
    clientIdLabel: "客户端 ID",
    clientIdPlaceholder: "粘贴客户端 ID",
    clientSecretLabel: "客户端密钥（可选）",
    clientSecretHint: "桌面和公共客户端留空。Amble 使用 PKCE 登录。",
    save: "保存",
    saving: "正在保存...",
    invalid: "请输入提供商控制台中的客户端 ID。",
    storageFailed: "无法在此电脑上保存 OAuth 客户端。",
    failed: "无法保存 OAuth 客户端。",
  },
  tokenSetup: {
    hint: "粘贴的访问令牌约一小时后过期。当读取停止工作时，请添加新令牌。如需持久连接，请使用 Amble 登录。",
    label: "访问令牌",
    placeholder: "粘贴访问令牌",
    save: "使用令牌",
    saving: "正在保存...",
    invalid: "这看起来不像访问令牌。",
    storageFailed: "无法在此电脑上保存令牌。",
    failed: "无法保存令牌。",
  },
  paidRequiredTitle: "连接包含在 Amble Premium 及更高版本中",
  paidRequiredHint:
    "升级此电脑上登录的账户，以添加 Google、Microsoft、Slack、GitHub 和其他连接。",
  paidRequiredAction: "打开账户设置",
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
  chips: { all: "全部", popular: "热门" },
  summary: { connected: "{{count}} 个已连接", manage: "管理" },
  card: { vendorBy: "来自 {{vendor}}", connectTo: "连接 {{service}}" },
  noInstalled: "尚无连接",
  sections: { chatApps: "在聊天应用中使用 Amble" },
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
    reconnect: "重新连接",
    disconnect: "断开连接",
    openSignIn: "打开登录",
  },
  hints: {
    account: "已登录为 {{account}}",
    needsReauth: "保存的登录已过期。请在此计算机上重新连接。",
    remoteSignIn: "登录必须在此计算机上运行。",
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
