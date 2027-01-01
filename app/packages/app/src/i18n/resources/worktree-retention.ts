// Settings > Worktrees: keep-limit cleanup and the managed worktree list (ADR-0448).
const en = {
  title: "Worktrees",
  autoCleanup: {
    title: "Automatically delete old worktrees",
    hint: "When a new worktree is made, Amble removes the oldest ones above the limit that are safe to remove.",
    confirmTitle: "Delete old worktrees automatically?",
    confirmMessage:
      "Amble will delete the oldest worktrees above your limit without asking again. It keeps any with a chat, uncommitted or unpushed work, or ignored files.",
    confirmAction: "Turn on",
  },
  keepCount: {
    title: "Worktrees to keep",
    hint: "Worktrees linked to a live chat count toward this limit, but Amble keeps them.",
    invalid: "Enter a whole number of 1 or more.",
    save: "Save",
  },
  saveFailed: "Could not save. Try again.",
  list: {
    title: "Managed worktrees",
    refresh: "Refresh",
    refreshing: "Refreshing...",
    empty: "No worktrees yet",
    loadFailed: "Could not load worktrees.",
    retry: "Try again",
    loading: "Loading. This can take a minute.",
    info: "Separate copies of a project that Amble makes so a chat can work on its own branch. Amble keeps any with a chat, unsaved work or local files.",
    noChat: "No chat",
    chat: "Chat: {{title}}",
    lastUsed: "Last used {{time}}",
    lastUsedUnknown: "Last used unknown",
    size: "Size {{size}}",
    liveChat: "In use by a live chat",
  },
  remove: {
    action: "Remove",
    removing: "Removing...",
    accessibilityLabel: "Remove worktree {{name}}",
    confirmTitle: "Remove worktree?",
    confirmMessage: "Amble will delete the worktree {{name}} from this computer.",
    failed: "Could not remove the worktree.",
  },
} as const;

/** The rest stays English until translated. */
function withList(list: Record<"loadFailed" | "retry" | "loading" | "info", string>) {
  return { ...en, list: { ...en.list, ...list } };
}

export const worktreeRetentionResources = {
  en,
  ar: withList({
    loadFailed: "تعذّر تحميل أشجار العمل.",
    retry: "إعادة المحاولة",
    loading: "جارٍ التحميل. قد يستغرق دقيقة.",
    info: "نسخ منفصلة من المشروع ينشئها Amble لتعمل المحادثة على فرعها الخاص. يحتفظ Amble بأي نسخة فيها محادثة أو عمل غير محفوظ أو ملفات محلية.",
  }),
  es: withList({
    loadFailed: "No se pudieron cargar los worktrees.",
    retry: "Reintentar",
    loading: "Cargando. Puede tardar un minuto.",
    info: "Copias separadas de un proyecto que Amble crea para que un chat trabaje en su propia rama. Amble conserva las que tienen un chat, trabajo sin guardar o archivos locales.",
  }),
  fr: withList({
    loadFailed: "Impossible de charger les worktrees.",
    retry: "Réessayer",
    loading: "Chargement. Cela peut prendre une minute.",
    info: "Copies séparées d’un projet qu’Amble crée pour qu’une discussion travaille sur sa propre branche. Amble garde celles qui ont une discussion, du travail non enregistré ou des fichiers locaux.",
  }),
  ja: withList({
    loadFailed: "ワークツリーを読み込めませんでした。",
    retry: "再試行",
    loading: "読み込み中です。1分ほどかかることがあります。",
    info: "チャットが専用ブランチで作業できるように Amble が作る、プロジェクトの別コピーです。チャット、未保存の作業、ローカルファイルがあるものは残ります。",
  }),
  ko: withList({
    loadFailed: "워크트리를 불러올 수 없습니다.",
    retry: "다시 시도",
    loading: "불러오는 중입니다. 1분 정도 걸릴 수 있습니다.",
    info: "채팅이 자체 브랜치에서 작업하도록 Amble이 만드는 프로젝트의 별도 복사본입니다. 채팅, 저장되지 않은 작업 또는 로컬 파일이 있는 복사본은 유지됩니다.",
  }),
  "pt-BR": withList({
    loadFailed: "Não foi possível carregar os worktrees.",
    retry: "Tentar novamente",
    loading: "Carregando. Pode levar um minuto.",
    info: "Cópias separadas de um projeto que o Amble cria para um chat trabalhar em sua própria branch. O Amble mantém as que têm chat, trabalho não salvo ou arquivos locais.",
  }),
  ru: withList({
    loadFailed: "Не удалось загрузить рабочие деревья.",
    retry: "Повторить",
    loading: "Загрузка. Это может занять минуту.",
    info: "Отдельные копии проекта, которые Amble создаёт, чтобы чат работал в своей ветке. Amble сохраняет копии с чатом, несохранённой работой или локальными файлами.",
  }),
  uk: withList({
    loadFailed: "Не вдалося завантажити робочі дерева.",
    retry: "Спробувати знову",
    loading: "Завантаження. Це може тривати хвилину.",
    info: "Окремі копії проєкту, які Amble створює, щоб чат працював у власній гілці. Amble зберігає копії з чатом, незбереженою роботою або локальними файлами.",
  }),
  "zh-CN": {
    title: "工作树",
    autoCleanup: {
      title: "自动删除旧工作树",
      hint: "创建新工作树时，Amble 会移除超出上限且可安全移除的最旧工作树。",
      confirmTitle: "自动删除旧工作树？",
      confirmMessage:
        "Amble 会自动删除超出上限的最旧工作树，不会再次询问。含有聊天、未提交或未推送的工作，或被忽略文件的工作树会被保留。",
      confirmAction: "开启",
    },
    keepCount: {
      title: "保留的工作树数量",
      hint: "与进行中的聊天关联的工作树也计入此上限，但 Amble 会保留它们。",
      invalid: "请输入 1 或更大的整数。",
      save: "保存",
    },
    saveFailed: "无法保存。请重试。",
    list: {
      title: "受管理的工作树",
      refresh: "刷新",
      refreshing: "正在刷新...",
      empty: "还没有工作树",
      loadFailed: "无法加载工作树。",
      retry: "重试",
      loading: "正在加载，可能需要一分钟。",
      info: "Amble 为项目创建的独立副本，让聊天在自己的分支上工作。含有聊天、未保存工作或本地文件的工作树会保留。",
      noChat: "无聊天",
      chat: "聊天：{{title}}",
      lastUsed: "上次使用：{{time}}",
      lastUsedUnknown: "上次使用时间未知",
      size: "大小：{{size}}",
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
} as const;
