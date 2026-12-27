// Built-in sidebar rows, Git history and code safety warnings, in every supported locale.
export const builtInToolsResources = {
  en: {
    section: "Sidebar and tabs",
    computer: { title: "CPU, memory and disk", cpu: "CPU", memory: "Memory", disk: "Disk" },
    replyCosts: {
      title: "Reply costs",
      today: "Today",
      replies: "Replies: {{total}}",
      partial: "Cost from {{priced}} of {{total}} replies",
      untitled: "Untitled chat",
      limitTitle: "Monthly API spending limit",
    },
    gitHistory: { title: "Git history", off: "Git history is off. Turn it on in Settings." },
    codeSafety: {
      title: "Code safety warnings",
      hint: "Tells the agent when code it writes looks risky.",
    },
  },
  ar: {
    section: "الشريط الجانبي وعلامات التبويب",
    computer: {
      title: "المعالج والذاكرة والقرص",
      cpu: "المعالج",
      memory: "الذاكرة",
      disk: "القرص",
    },
    replyCosts: {
      title: "تكاليف الردود",
      today: "اليوم",
      replies: "الردود: {{total}}",
      partial: "التكلفة من {{priced}} من {{total}} ردود",
      untitled: "محادثة بلا عنوان",
      limitTitle: "حد الإنفاق الشهري لواجهة API",
    },
    gitHistory: { title: "سجل Git", off: "سجل Git متوقف. شغّله من الإعدادات." },
    codeSafety: {
      title: "تحذيرات أمان الكود",
      hint: "ينبّه الوكيل عندما يبدو الكود الذي يكتبه خطرًا.",
    },
  },
  es: {
    section: "Barra lateral y pestañas",
    computer: { title: "CPU, memoria y disco", cpu: "CPU", memory: "Memoria", disk: "Disco" },
    replyCosts: {
      title: "Coste de respuestas",
      today: "Hoy",
      replies: "Respuestas: {{total}}",
      partial: "Coste de {{priced}} de {{total}} respuestas",
      untitled: "Chat sin título",
      limitTitle: "Límite mensual de gasto en API",
    },
    gitHistory: {
      title: "Historial de Git",
      off: "El historial de Git está desactivado. Actívalo en Ajustes.",
    },
    codeSafety: {
      title: "Avisos de seguridad del código",
      hint: "Avisa al agente cuando el código que escribe parece arriesgado.",
    },
  },
  fr: {
    section: "Barre latérale et onglets",
    computer: { title: "CPU, mémoire et disque", cpu: "CPU", memory: "Mémoire", disk: "Disque" },
    replyCosts: {
      title: "Coût des réponses",
      today: "Aujourd’hui",
      replies: "Réponses : {{total}}",
      partial: "Coût de {{priced}} réponses sur {{total}}",
      untitled: "Chat sans titre",
      limitTitle: "Limite mensuelle de dépenses API",
    },
    gitHistory: {
      title: "Historique Git",
      off: "L’historique Git est désactivé. Activez-le dans les réglages.",
    },
    codeSafety: {
      title: "Alertes de sécurité du code",
      hint: "Prévient l’agent quand le code qu’il écrit semble risqué.",
    },
  },
  ja: {
    section: "サイドバーとタブ",
    computer: { title: "CPU・メモリ・ディスク", cpu: "CPU", memory: "メモリ", disk: "ディスク" },
    replyCosts: {
      title: "返信のコスト",
      today: "今日",
      replies: "返信: {{total}}",
      partial: "{{total}} 件中 {{priced}} 件のコスト",
      untitled: "無題のチャット",
      limitTitle: "API の月間利用額の上限",
    },
    gitHistory: { title: "Git 履歴", off: "Git 履歴はオフです。設定でオンにできます。" },
    codeSafety: {
      title: "コード安全性の警告",
      hint: "書いたコードが危険そうなときにエージェントへ知らせます。",
    },
  },
  ko: {
    section: "사이드바와 탭",
    computer: { title: "CPU, 메모리, 디스크", cpu: "CPU", memory: "메모리", disk: "디스크" },
    replyCosts: {
      title: "답변 비용",
      today: "오늘",
      replies: "답변: {{total}}",
      partial: "답변 {{total}}개 중 {{priced}}개의 비용",
      untitled: "제목 없는 채팅",
      limitTitle: "월간 API 지출 한도",
    },
    gitHistory: { title: "Git 기록", off: "Git 기록이 꺼져 있습니다. 설정에서 켜세요." },
    codeSafety: {
      title: "코드 안전 경고",
      hint: "에이전트가 작성한 코드가 위험해 보이면 알려줍니다.",
    },
  },
  "pt-BR": {
    section: "Barra lateral e abas",
    computer: { title: "CPU, memória e disco", cpu: "CPU", memory: "Memória", disk: "Disco" },
    replyCosts: {
      title: "Custo das respostas",
      today: "Hoje",
      replies: "Respostas: {{total}}",
      partial: "Custo de {{priced}} de {{total}} respostas",
      untitled: "Chat sem título",
      limitTitle: "Limite mensal de gastos com API",
    },
    gitHistory: {
      title: "Histórico do Git",
      off: "O histórico do Git está desativado. Ative em Configurações.",
    },
    codeSafety: {
      title: "Avisos de segurança do código",
      hint: "Avisa o agente quando o código que ele escreve parece arriscado.",
    },
  },
  ru: {
    section: "Боковая панель и вкладки",
    computer: { title: "ЦП, память и диск", cpu: "ЦП", memory: "Память", disk: "Диск" },
    replyCosts: {
      title: "Стоимость ответов",
      today: "Сегодня",
      replies: "Ответов: {{total}}",
      partial: "Стоимость по {{priced}} из {{total}} ответов",
      untitled: "Чат без названия",
      limitTitle: "Месячный лимит расходов на API",
    },
    gitHistory: { title: "История Git", off: "История Git выключена. Включите её в настройках." },
    codeSafety: {
      title: "Предупреждения о безопасности кода",
      hint: "Сообщает агенту, если написанный им код выглядит опасно.",
    },
  },
  uk: {
    section: "Бічна панель і вкладки",
    computer: { title: "ЦП, пам’ять і диск", cpu: "ЦП", memory: "Пам’ять", disk: "Диск" },
    replyCosts: {
      title: "Вартість відповідей",
      today: "Сьогодні",
      replies: "Відповідей: {{total}}",
      partial: "Вартість за {{priced}} з {{total}} відповідей",
      untitled: "Чат без назви",
      limitTitle: "Місячний ліміт витрат на API",
    },
    gitHistory: {
      title: "Історія Git",
      off: "Історію Git вимкнено. Увімкніть її в налаштуваннях.",
    },
    codeSafety: {
      title: "Попередження про безпеку коду",
      hint: "Повідомляє агента, якщо написаний ним код виглядає небезпечно.",
    },
  },
  "zh-CN": {
    section: "侧边栏和标签页",
    computer: { title: "CPU、内存和磁盘", cpu: "CPU", memory: "内存", disk: "磁盘" },
    replyCosts: {
      title: "回复费用",
      today: "今天",
      replies: "回复：{{total}}",
      partial: "{{total}} 条回复中 {{priced}} 条的费用",
      untitled: "未命名对话",
      limitTitle: "每月 API 支出上限",
    },
    gitHistory: { title: "Git 历史", off: "Git 历史已关闭。可在设置中开启。" },
    codeSafety: { title: "代码安全提醒", hint: "当智能体写的代码看起来有风险时提醒它。" },
  },
};
