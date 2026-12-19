/** Copy for the agent remote desktop control switch (ADR-0165). */
export const agentRemoteDesktopSettingResources = {
  en: {
    label: "Agents can control this computer",
    hint: "Agents can see this computer's screen, click and type through remote desktop, without asking each time. This covers every app, and agents on your other computers. Stop ends a session.",
    off: "Off: agents can only view, and you approve each time.",
    on: "On",
    unavailable:
      "This computer cannot apply agent input right now. Keep the Amble desktop app open; Linux is not supported.",
    failed: "Could not read or save the setting. Retry from this computer.",
    confirmTitle: "Let agents control this computer?",
    confirmMessage:
      "Agents will be able to click and type anywhere on this computer, in any app, without asking first.",
    confirmAction: "Turn on",
  },
  ar: {
    label: "يمكن للوكلاء التحكم في هذا الكمبيوتر",
    hint: "يمكن للوكلاء رؤية شاشة هذا الكمبيوتر والنقر والكتابة عبر سطح المكتب البعيد دون طلب الإذن في كل مرة. يشمل ذلك كل التطبيقات والوكلاء على أجهزتك الأخرى. زر الإيقاف ينهي الجلسة.",
    off: "متوقف: يمكن للوكلاء العرض فقط، وتوافق أنت في كل مرة.",
    on: "مفعّل",
    unavailable:
      "لا يمكن لهذا الكمبيوتر تنفيذ إدخال الوكيل الآن. أبقِ تطبيق Amble لسطح المكتب مفتوحًا؛ نظام Linux غير مدعوم.",
    failed: "تعذّرت قراءة الإعداد أو حفظه. أعد المحاولة من هذا الكمبيوتر.",
    confirmTitle: "السماح للوكلاء بالتحكم في هذا الكمبيوتر؟",
    confirmMessage:
      "سيتمكن الوكلاء من النقر والكتابة في أي مكان على هذا الكمبيوتر وفي أي تطبيق دون طلب الإذن أولًا.",
    confirmAction: "تفعيل",
  },
  es: {
    label: "Los agentes pueden controlar este equipo",
    hint: "Los agentes pueden ver la pantalla de este equipo, hacer clic y escribir mediante el escritorio remoto, sin preguntar cada vez. Incluye todas las aplicaciones y los agentes de tus otros equipos. Detener termina la sesión.",
    off: "Desactivado: los agentes solo pueden ver y apruebas cada vez.",
    on: "Activado",
    unavailable:
      "Este equipo no puede aplicar entradas de agentes ahora. Mantén abierta la aplicación de escritorio de Amble; Linux no es compatible.",
    failed: "No se pudo leer o guardar el ajuste. Vuelve a intentarlo desde este equipo.",
    confirmTitle: "¿Permitir que los agentes controlen este equipo?",
    confirmMessage:
      "Los agentes podrán hacer clic y escribir en cualquier parte de este equipo, en cualquier aplicación, sin preguntar antes.",
    confirmAction: "Activar",
  },
  fr: {
    label: "Les agents peuvent contrôler cet ordinateur",
    hint: "Les agents peuvent voir l'écran de cet ordinateur, cliquer et saisir via le bureau à distance, sans demander à chaque fois. Cela couvre toutes les applications et les agents de vos autres ordinateurs. Arrêter met fin à la session.",
    off: "Désactivé : les agents peuvent seulement voir, et vous approuvez à chaque fois.",
    on: "Activé",
    unavailable:
      "Cet ordinateur ne peut pas appliquer la saisie des agents pour le moment. Gardez l'application de bureau Amble ouverte ; Linux n'est pas pris en charge.",
    failed: "Impossible de lire ou d'enregistrer le réglage. Réessayez depuis cet ordinateur.",
    confirmTitle: "Laisser les agents contrôler cet ordinateur ?",
    confirmMessage:
      "Les agents pourront cliquer et saisir n'importe où sur cet ordinateur, dans toute application, sans demander au préalable.",
    confirmAction: "Activer",
  },
  ja: {
    label: "エージェントがこのコンピュータを操作できる",
    hint: "エージェントは毎回確認せずに、リモートデスクトップでこのコンピュータの画面を見て、クリックや入力ができます。すべてのアプリと、他のコンピュータのエージェントが対象です。「停止」でセッションを終了します。",
    off: "オフ: エージェントは表示のみで、毎回あなたが承認します。",
    on: "オン",
    unavailable:
      "現在このコンピュータはエージェントの入力を適用できません。Amble デスクトップアプリを開いたままにしてください。Linux は非対応です。",
    failed: "設定を読み込めないか保存できません。このコンピュータからもう一度お試しください。",
    confirmTitle: "エージェントにこのコンピュータの操作を許可しますか？",
    confirmMessage:
      "エージェントは事前の確認なしに、このコンピュータのどのアプリでもクリックや入力ができるようになります。",
    confirmAction: "オンにする",
  },
  ko: {
    label: "에이전트가 이 컴퓨터를 제어할 수 있음",
    hint: "에이전트가 매번 묻지 않고 원격 데스크톱으로 이 컴퓨터의 화면을 보고 클릭하고 입력할 수 있습니다. 모든 앱과 다른 컴퓨터의 에이전트가 포함됩니다. 중지를 누르면 세션이 끝납니다.",
    off: "꺼짐: 에이전트는 보기만 할 수 있으며 매번 승인해야 합니다.",
    on: "켜짐",
    unavailable:
      "지금은 이 컴퓨터에 에이전트 입력을 적용할 수 없습니다. Amble 데스크톱 앱을 열어 두세요. Linux는 지원되지 않습니다.",
    failed: "설정을 읽거나 저장할 수 없습니다. 이 컴퓨터에서 다시 시도하세요.",
    confirmTitle: "에이전트가 이 컴퓨터를 제어하도록 허용할까요?",
    confirmMessage:
      "에이전트가 먼저 묻지 않고 이 컴퓨터의 모든 앱에서 클릭하고 입력할 수 있게 됩니다.",
    confirmAction: "켜기",
  },
  "pt-BR": {
    label: "Os agentes podem controlar este computador",
    hint: "Os agentes podem ver a tela deste computador, clicar e digitar pela área de trabalho remota, sem perguntar a cada vez. Isso inclui todos os apps e os agentes dos seus outros computadores. Parar encerra a sessão.",
    off: "Desativado: os agentes só podem ver, e você aprova cada vez.",
    on: "Ativado",
    unavailable:
      "Este computador não pode aplicar entradas de agentes agora. Mantenha o app Amble para desktop aberto; Linux não é compatível.",
    failed: "Não foi possível ler ou salvar a configuração. Tente novamente neste computador.",
    confirmTitle: "Permitir que os agentes controlem este computador?",
    confirmMessage:
      "Os agentes poderão clicar e digitar em qualquer lugar deste computador, em qualquer app, sem perguntar antes.",
    confirmAction: "Ativar",
  },
  ru: {
    label: "Агенты могут управлять этим компьютером",
    hint: "Агенты могут видеть экран этого компьютера, нажимать и печатать через удалённый рабочий стол, не спрашивая каждый раз. Это касается всех приложений и агентов на других ваших компьютерах. Кнопка «Stop» завершает сеанс.",
    off: "Выкл.: агенты могут только смотреть, и вы подтверждаете каждый раз.",
    on: "Вкл.",
    unavailable:
      "Сейчас этот компьютер не может выполнять ввод агентов. Не закрывайте настольное приложение Amble; Linux не поддерживается.",
    failed: "Не удалось прочитать или сохранить настройку. Повторите с этого компьютера.",
    confirmTitle: "Разрешить агентам управлять этим компьютером?",
    confirmMessage:
      "Агенты смогут нажимать и печатать в любом месте этого компьютера, в любом приложении, без предварительного запроса.",
    confirmAction: "Включить",
  },
  uk: {
    label: "Агенти можуть керувати цим комп’ютером",
    hint: "Агенти можуть бачити екран цього комп’ютера, натискати й друкувати через віддалений робочий стіл, не питаючи щоразу. Це стосується всіх застосунків і агентів на інших ваших комп’ютерах. Кнопка «Stop» завершує сеанс.",
    off: "Вимк.: агенти можуть лише переглядати, а ви підтверджуєте щоразу.",
    on: "Увімк.",
    unavailable:
      "Зараз цей комп’ютер не може виконувати введення агентів. Тримайте настільний застосунок Amble відкритим; Linux не підтримується.",
    failed: "Не вдалося прочитати або зберегти налаштування. Повторіть із цього комп’ютера.",
    confirmTitle: "Дозволити агентам керувати цим комп’ютером?",
    confirmMessage:
      "Агенти зможуть натискати й друкувати будь-де на цьому комп’ютері, у будь-якому застосунку, без попереднього запиту.",
    confirmAction: "Увімкнути",
  },
  "zh-CN": {
    label: "智能体可以控制此电脑",
    hint: "智能体可以通过远程桌面查看此电脑的屏幕、点击和输入，无需每次询问。适用于所有应用，以及你其他电脑上的智能体。“停止”会结束会话。",
    off: "关闭：智能体只能查看，且每次都需要你批准。",
    on: "开启",
    unavailable: "此电脑目前无法执行智能体输入。请保持 Amble 桌面应用打开；不支持 Linux。",
    failed: "无法读取或保存该设置。请在此电脑上重试。",
    confirmTitle: "允许智能体控制此电脑吗？",
    confirmMessage: "智能体将无需事先询问，即可在此电脑的任何应用中点击和输入。",
    confirmAction: "开启",
  },
};
