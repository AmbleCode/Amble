/**
 * ADR-0322 run placement. The schedule and responsibility forms share these strings, so the
 * Cloud choice never falls back to an English-only label on another language.
 */
export const scheduleRunOnResources = {
  en: {
    runOn: "Run on",
    thisComputer: "This computer",
    cloud: "Amble Cloud",
    none: "No run target found",
    cloudHint:
      "Amble Cloud runs start your Cloud computer and use Cloud time. Requires Amble Cloud and Web Access on this computer. If it cannot start, the run is skipped and you are told.",
  },
  ar: {
    runOn: "التشغيل على",
    thisComputer: "هذا الكمبيوتر",
    cloud: "Amble Cloud",
    none: "لم يتم العثور على هدف تشغيل",
    cloudHint:
      "تبدأ عمليات Amble Cloud حاسوب Cloud الخاص بك وتستهلك وقت Cloud. تتطلب Amble Cloud وWeb Access على هذا الكمبيوتر. إذا تعذر البدء، يتم تخطي التشغيل وإخبارك.",
  },
  es: {
    runOn: "Ejecutar en",
    thisComputer: "Este equipo",
    cloud: "Amble Cloud",
    none: "No se encontró un destino de ejecución",
    cloudHint:
      "Las ejecuciones de Amble Cloud inician tu equipo Cloud y consumen tiempo de Cloud. Requiere Amble Cloud y Web Access en este equipo. Si no puede iniciarse, la ejecución se omite y se te avisa.",
  },
  fr: {
    runOn: "Exécuter sur",
    thisComputer: "Cet ordinateur",
    cloud: "Amble Cloud",
    none: "Aucune cible d’exécution trouvée",
    cloudHint:
      "Les exécutions Amble Cloud démarrent votre ordinateur Cloud et consomment du temps Cloud. Nécessite Amble Cloud et Web Access sur cet ordinateur. S’il ne peut pas démarrer, l’exécution est ignorée et vous êtes prévenu.",
  },
  ja: {
    runOn: "実行先",
    thisComputer: "このコンピューター",
    cloud: "Amble Cloud",
    none: "実行先が見つかりません",
    cloudHint:
      "Amble Cloud の実行は Cloud コンピューターを起動し、Cloud 時間を使用します。このコンピューターで Amble Cloud と Web アクセスが必要です。起動できない場合、実行はスキップされ、通知されます。",
  },
  ko: {
    runOn: "실행 위치",
    thisComputer: "이 컴퓨터",
    cloud: "Amble Cloud",
    none: "실행 대상을 찾을 수 없습니다",
    cloudHint:
      "Amble Cloud 실행은 Cloud 컴퓨터를 시작하고 Cloud 시간을 사용합니다. 이 컴퓨터에 Amble Cloud와 웹 액세스가 필요합니다. 시작할 수 없으면 실행을 건너뛰고 알려 줍니다.",
  },
  "pt-BR": {
    runOn: "Executar em",
    thisComputer: "Este computador",
    cloud: "Amble Cloud",
    none: "Nenhum destino de execução encontrado",
    cloudHint:
      "Execuções do Amble Cloud iniciam seu computador Cloud e usam tempo de Cloud. Requer Amble Cloud e Acesso Web neste computador. Se não puder iniciar, a execução é ignorada e você será avisado.",
  },
  ru: {
    runOn: "Запускать на",
    thisComputer: "Этот компьютер",
    cloud: "Amble Cloud",
    none: "Цель запуска не найдена",
    cloudHint:
      "Запуски Amble Cloud запускают ваш Cloud-компьютер и расходуют время Cloud. Требуются Amble Cloud и веб-доступ на этом компьютере. Если запустить не удалось, запуск пропускается, и вы получаете уведомление.",
  },
  uk: {
    runOn: "Запускати на",
    thisComputer: "Цей комп’ютер",
    cloud: "Amble Cloud",
    none: "Ціль запуску не знайдено",
    cloudHint:
      "Запуски Amble Cloud запускають ваш Cloud-комп’ютер і витрачають час Cloud. Потрібні Amble Cloud і веб-доступ на цьому комп’ютері. Якщо запустити не вдалося, запуск пропускається, і ви отримуєте повідомлення.",
  },
  "zh-CN": {
    runOn: "运行于",
    thisComputer: "这台电脑",
    cloud: "Amble Cloud",
    none: "未找到运行目标",
    cloudHint:
      "Amble Cloud 运行会启动你的 Cloud 电脑并使用 Cloud 时间。需要在此电脑上启用 Amble Cloud 和 Web 访问。如果无法启动，本次运行将被跳过并通知你。",
  },
};
