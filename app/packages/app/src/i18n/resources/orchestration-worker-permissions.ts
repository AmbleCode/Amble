/** Settings > AI & agents > Orchestration: fixed starting permission for new subagents. */
export const orchestrationWorkerPermissionsResources = {
  en: {
    title: "Set subagent permissions",
    hint: "Use a fixed starting level for new subagents on this computer.",
    level: "Starting permission level",
    options: { ask: "Ask", auto: "Auto", full: "Full access" },
    fullWarning: "Subagents can edit files and run commands without routine approval.",
  },
  ar: {
    title: "تعيين أذونات الوكلاء الفرعيين",
    hint: "استخدام مستوى بداية ثابت للوكلاء الفرعيين الجدد على هذا الكمبيوتر.",
    level: "مستوى الإذن المبدئي",
    options: { ask: "اسأل", auto: "تلقائي", full: "وصول كامل" },
    fullWarning: "يمكن للوكلاء الفرعيين تعديل الملفات وتشغيل الأوامر دون موافقة روتينية.",
  },
  es: {
    title: "Definir permisos de subagentes",
    hint: "Usa un nivel inicial fijo para los nuevos subagentes en este equipo.",
    level: "Nivel de permiso inicial",
    options: { ask: "Preguntar", auto: "Automático", full: "Acceso completo" },
    fullWarning:
      "Los subagentes pueden editar archivos y ejecutar comandos sin aprobación habitual.",
  },
  fr: {
    title: "Définir les autorisations des sous-agents",
    hint: "Utilise un niveau de départ fixe pour les nouveaux sous-agents sur cet ordinateur.",
    level: "Niveau d’autorisation de départ",
    options: { ask: "Demander", auto: "Automatique", full: "Accès complet" },
    fullWarning:
      "Les sous-agents peuvent modifier des fichiers et exécuter des commandes sans approbation habituelle.",
  },
  ja: {
    title: "サブエージェントの権限を設定",
    hint: "このコンピューターで新しいサブエージェントに固定の開始レベルを使います。",
    level: "開始時の権限レベル",
    options: { ask: "確認する", auto: "自動", full: "フルアクセス" },
    fullWarning: "サブエージェントは通常の承認なしでファイルを編集し、コマンドを実行できます。",
  },
  ko: {
    title: "하위 에이전트 권한 설정",
    hint: "이 컴퓨터의 새 하위 에이전트에 고정된 시작 수준을 사용합니다.",
    level: "시작 권한 수준",
    options: { ask: "확인", auto: "자동", full: "전체 접근" },
    fullWarning: "하위 에이전트가 일반적인 승인 없이 파일을 편집하고 명령을 실행할 수 있습니다.",
  },
  "pt-BR": {
    title: "Definir permissões de subagentes",
    hint: "Usa um nível inicial fixo para novos subagentes neste computador.",
    level: "Nível de permissão inicial",
    options: { ask: "Perguntar", auto: "Automático", full: "Acesso total" },
    fullWarning: "Subagentes podem editar arquivos e executar comandos sem aprovação rotineira.",
  },
  ru: {
    title: "Задать разрешения субагентов",
    hint: "Использовать фиксированный начальный уровень для новых субагентов на этом компьютере.",
    level: "Начальный уровень разрешений",
    options: { ask: "Спрашивать", auto: "Авто", full: "Полный доступ" },
    fullWarning:
      "Субагенты могут редактировать файлы и выполнять команды без обычного подтверждения.",
  },
  uk: {
    title: "Задати дозволи субагентів",
    hint: "Використовувати фіксований початковий рівень для нових субагентів на цьому комп'ютері.",
    level: "Початковий рівень дозволів",
    options: { ask: "Запитувати", auto: "Авто", full: "Повний доступ" },
    fullWarning:
      "Субагенти можуть редагувати файли та виконувати команди без звичайного підтвердження.",
  },
  "zh-CN": {
    title: "设置子代理权限",
    hint: "为此电脑上的新子代理使用固定的起始级别。",
    level: "起始权限级别",
    options: { ask: "询问", auto: "自动", full: "完全访问" },
    fullWarning: "子代理可以编辑文件并运行命令，无需常规批准。",
  },
} as const;
