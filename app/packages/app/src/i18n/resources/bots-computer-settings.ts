/**
 * The Bot's cloud desktop (Computer pane, Screen tab) and the Bot settings Computer section, for every
 * supported locale. They are merged into `botsComputerPaneResources` (`bots-computer-pane.ts`), so the
 * keys are `botsComputerPane.desktop.*` and `botsComputerPane.settings.*`. `{{name}}` is a computer,
 * workspace or browser name and `{{code}}` a diagnostic code; both are shown as they are. Bot, Amble,
 * Mac, Chromium and Space stay as they are in every language.
 */
export const botsComputerSettingsResources = {
  en: {
    desktop: {
      title: "Cloud desktop",
      preview: "Live desktop preview",
      open: "Open desktop",
      unsupported: "This computer cannot give Bots a cloud desktop yet. Update Amble on it.",
      offline: "Computer offline. Reconnect to start or view the Bot’s desktop.",
      starting: "Starting the Bot’s cloud desktop…",
      unreachable: "The Bot’s cloud desktop could not be reached. Amble keeps checking.",
      running: "The Bot’s cloud desktop is running.",
      notRunning: "The cloud desktop is not running yet.",
      reason: {
        NO_ENTITLEMENT:
          "Your plan does not include Amble Cloud computers. The Bot keeps running on this computer.",
        WEB_ACCESS_OFF:
          "Turn on Web Access on this computer to give the Bot a cloud desktop. The Bot keeps running here.",
        NO_CAPACITY:
          "No cloud capacity is available right now. The Bot keeps running on this computer.",
        NO_RUNTIME:
          "No cloud desktop runtime is available yet. The Bot keeps running on this computer.",
        REVOKED:
          "Cloud access was revoked, so the desktop was stopped. The Bot keeps running here.",
        BACKEND_ERROR: "The cloud desktop could not start. Try again; the Bot keeps running here.",
      },
    },
    settings: {
      selectBot: "Select a Bot first.",
      runningOn: "Running on {{name}}",
      startChat: "Start a chat with this Bot to choose its computer",
      useThisMac: "Use this Mac instead",
      useThisPc: "Use this PC instead",
      useThisComputer: "Use this computer instead",
      useThisMacNote: "Opens Remote Desktop and asks for access first.",
      staleBinding: "The saved workspace is on another computer. Choose one here.",
      connected: "Computer connected",
      unavailable: "Selected computer unavailable. Its saved selection is retained.",
      refresh: "Refresh sources and workspaces",
      workspace: "Workspace: {{name}}",
      workspaceAuto: "Chosen automatically from this Bot’s chat",
      browser: "Browser: {{name}}",
      sourceMissing: "Saved browser unavailable. Refresh to check again.",
      chromiumDesktop: "Bots use Amble’s built-in browser.",
      chromiumOther: "Bots need the Amble desktop app on this computer.",
      hostBrowser: "This browser runs on the computer.",
      openBrowser: "Open Amble browser on this device",
      filesTitle: "Files and terminals",
      chooseWorkspace: "Choose a workspace first.",
      openFiles: "Open selected workspace files",
      listTerminals: "List selected workspace terminals",
      noTerminals: "No open terminals.",
      history: "Open conversation history",
      savedComputerUnavailable: "Saved computer unavailable",
      savedWorkspace: "Saved workspace — refresh to verify",
      noWorkspace: "No workspace selected",
      savedSource: "Saved source — refresh to verify",
      noSource: "No source selected",
      saveRequired:
        "Couldn’t save your Bots changes yet, so computer tools can’t open. Try again in a moment.",
      actionFailed:
        "Computer action could not finish. Refresh the selected computer and source before retrying. {{code}}",
      grantsUnsupported:
        "This computer does not support Bot browser grants. Update it to use browser automation.",
    },
  },
  es: {
    desktop: {
      title: "Escritorio en la nube",
      preview: "Vista previa en vivo del escritorio",
      open: "Abrir el escritorio",
      unsupported:
        "Este ordenador aún no puede dar un escritorio en la nube a los Bots. Actualiza Amble en él.",
      offline: "Ordenador sin conexión. Reconéctalo para iniciar o ver el escritorio del Bot.",
      starting: "Iniciando el escritorio en la nube del Bot…",
      unreachable:
        "No se pudo acceder al escritorio en la nube del Bot. Amble sigue comprobándolo.",
      running: "El escritorio en la nube del Bot está en marcha.",
      notRunning: "El escritorio en la nube aún no está en marcha.",
      reason: {
        NO_ENTITLEMENT:
          "Tu plan no incluye ordenadores de Amble Cloud. El Bot sigue funcionando en este ordenador.",
        WEB_ACCESS_OFF:
          "Activa el acceso web en este ordenador para dar un escritorio en la nube al Bot. El Bot sigue funcionando aquí.",
        NO_CAPACITY:
          "No hay capacidad en la nube disponible ahora mismo. El Bot sigue funcionando en este ordenador.",
        NO_RUNTIME:
          "Aún no hay un entorno de escritorio en la nube disponible. El Bot sigue funcionando en este ordenador.",
        REVOKED:
          "Se revocó el acceso a la nube, así que el escritorio se detuvo. El Bot sigue funcionando aquí.",
        BACKEND_ERROR:
          "No se pudo iniciar el escritorio en la nube. Inténtalo de nuevo; el Bot sigue funcionando aquí.",
      },
    },
    settings: {
      selectBot: "Selecciona primero un Bot.",
      runningOn: "Se ejecuta en {{name}}",
      startChat: "Inicia un chat con este Bot para elegir su ordenador",
      useThisMac: "Usar este Mac en su lugar",
      useThisPc: "Usar este PC en su lugar",
      useThisComputer: "Usar este ordenador en su lugar",
      useThisMacNote: "Abre Escritorio remoto y primero pide acceso.",
      staleBinding: "El espacio de trabajo guardado está en otro ordenador. Elige uno aquí.",
      connected: "Ordenador conectado",
      unavailable:
        "El ordenador seleccionado no está disponible. Se conserva su selección guardada.",
      refresh: "Actualizar fuentes y espacios de trabajo",
      workspace: "Espacio de trabajo: {{name}}",
      workspaceAuto: "Elegido automáticamente a partir del chat del Bot",
      browser: "Navegador: {{name}}",
      sourceMissing: "Navegador guardado no disponible. Actualiza para comprobarlo.",
      chromiumDesktop: "Los Bots usan el navegador integrado de Amble.",
      chromiumOther: "Los Bots necesitan la app de escritorio de Amble en este ordenador.",
      hostBrowser: "Este navegador se ejecuta en el ordenador.",
      openBrowser: "Abrir el navegador de Amble en este dispositivo",
      filesTitle: "Archivos y terminales",
      chooseWorkspace: "Elige primero un espacio de trabajo.",
      openFiles: "Abrir los archivos del espacio de trabajo seleccionado",
      listTerminals: "Listar los terminales del espacio de trabajo seleccionado",
      noTerminals: "No hay terminales abiertos.",
      history: "Abrir el historial de conversaciones",
      savedComputerUnavailable: "Ordenador guardado no disponible",
      savedWorkspace: "Espacio de trabajo guardado: actualiza para verificarlo",
      noWorkspace: "Ningún espacio de trabajo seleccionado",
      savedSource: "Fuente guardada: actualiza para verificarla",
      noSource: "Ninguna fuente seleccionada",
      saveRequired:
        "Aún no se pudieron guardar tus cambios de Bots, así que las herramientas del ordenador no se pueden abrir. Inténtalo de nuevo en un momento.",
      actionFailed:
        "La acción del ordenador no pudo terminar. Actualiza el ordenador y la fuente seleccionados antes de reintentar. {{code}}",
      grantsUnsupported:
        "Este ordenador no admite los permisos de navegador del Bot. Actualízalo para usar la automatización del navegador.",
    },
  },
  fr: {
    desktop: {
      title: "Bureau cloud",
      preview: "Aperçu en direct du bureau",
      open: "Ouvrir le bureau",
      unsupported:
        "Cet ordinateur ne peut pas encore fournir de bureau cloud aux Bots. Mettez Amble à jour dessus.",
      offline: "Ordinateur hors ligne. Reconnectez-le pour démarrer ou afficher le bureau du Bot.",
      starting: "Démarrage du bureau cloud du Bot…",
      unreachable: "Le bureau cloud du Bot est injoignable. Amble continue de vérifier.",
      running: "Le bureau cloud du Bot est en cours d’exécution.",
      notRunning: "Le bureau cloud n’est pas encore en cours d’exécution.",
      reason: {
        NO_ENTITLEMENT:
          "Votre formule n’inclut pas les ordinateurs Amble Cloud. Le Bot continue de s’exécuter sur cet ordinateur.",
        WEB_ACCESS_OFF:
          "Activez l’accès web sur cet ordinateur pour donner un bureau cloud au Bot. Le Bot continue de s’exécuter ici.",
        NO_CAPACITY:
          "Aucune capacité cloud n’est disponible pour le moment. Le Bot continue de s’exécuter sur cet ordinateur.",
        NO_RUNTIME:
          "Aucun environnement de bureau cloud n’est encore disponible. Le Bot continue de s’exécuter sur cet ordinateur.",
        REVOKED:
          "L’accès au cloud a été révoqué, donc le bureau a été arrêté. Le Bot continue de s’exécuter ici.",
        BACKEND_ERROR:
          "Le bureau cloud n’a pas pu démarrer. Réessayez ; le Bot continue de s’exécuter ici.",
      },
    },
    settings: {
      selectBot: "Sélectionnez d’abord un Bot.",
      runningOn: "S’exécute sur {{name}}",
      startChat: "Démarrez une discussion avec ce Bot pour choisir son ordinateur",
      useThisMac: "Utiliser plutôt ce Mac",
      useThisPc: "Utiliser plutôt ce PC",
      useThisComputer: "Utiliser plutôt cet ordinateur",
      useThisMacNote: "Ouvre le Bureau à distance et demande d’abord l’accès.",
      staleBinding:
        "L’espace de travail enregistré est sur un autre ordinateur. Choisissez-en un ici.",
      connected: "Ordinateur connecté",
      unavailable:
        "L’ordinateur sélectionné est indisponible. Sa sélection enregistrée est conservée.",
      refresh: "Actualiser les sources et les espaces de travail",
      workspace: "Espace de travail : {{name}}",
      workspaceAuto: "Choisi automatiquement d’après la discussion du Bot",
      browser: "Navigateur : {{name}}",
      sourceMissing: "Navigateur enregistré indisponible. Actualisez pour vérifier.",
      chromiumDesktop: "Les Bots utilisent le navigateur intégré d’Amble.",
      chromiumOther: "Les Bots ont besoin de l’app de bureau Amble sur cet ordinateur.",
      hostBrowser: "Ce navigateur s’exécute sur l’ordinateur.",
      openBrowser: "Ouvrir le navigateur Amble sur cet appareil",
      filesTitle: "Fichiers et terminaux",
      chooseWorkspace: "Choisissez d’abord un espace de travail.",
      openFiles: "Ouvrir les fichiers de l’espace de travail sélectionné",
      listTerminals: "Lister les terminaux de l’espace de travail sélectionné",
      noTerminals: "Aucun terminal ouvert.",
      history: "Ouvrir l’historique des conversations",
      savedComputerUnavailable: "Ordinateur enregistré indisponible",
      savedWorkspace: "Espace de travail enregistré — actualisez pour vérifier",
      noWorkspace: "Aucun espace de travail sélectionné",
      savedSource: "Source enregistrée — actualisez pour vérifier",
      noSource: "Aucune source sélectionnée",
      saveRequired:
        "Vos modifications de Bots n’ont pas encore pu être enregistrées, donc les outils de l’ordinateur ne peuvent pas s’ouvrir. Réessayez dans un instant.",
      actionFailed:
        "L’action sur l’ordinateur n’a pas pu aboutir. Actualisez l’ordinateur et la source sélectionnés avant de réessayer. {{code}}",
      grantsUnsupported:
        "Cet ordinateur ne prend pas en charge les autorisations de navigateur du Bot. Mettez-le à jour pour utiliser l’automatisation du navigateur.",
    },
  },
  ar: {
    desktop: {
      title: "سطح المكتب السحابي",
      preview: "معاينة مباشرة لسطح المكتب",
      open: "فتح سطح المكتب",
      unsupported: "لا يمكن لهذا الكمبيوتر توفير سطح مكتب سحابي لـ Bot بعد. حدّث Amble عليه.",
      offline: "الكمبيوتر غير متصل. أعد الاتصال لبدء سطح مكتب Bot أو عرضه.",
      starting: "جارٍ تشغيل سطح المكتب السحابي لـ Bot…",
      unreachable: "تعذّر الوصول إلى سطح المكتب السحابي لـ Bot. يواصل Amble التحقق.",
      running: "سطح المكتب السحابي لـ Bot قيد التشغيل.",
      notRunning: "سطح المكتب السحابي ليس قيد التشغيل بعد.",
      reason: {
        NO_ENTITLEMENT: "لا تتضمن خطتك أجهزة Amble Cloud. يواصل Bot العمل على هذا الكمبيوتر.",
        WEB_ACCESS_OFF:
          "شغّل الوصول عبر الويب على هذا الكمبيوتر لمنح Bot سطح مكتب سحابي. يواصل Bot العمل هنا.",
        NO_CAPACITY: "لا تتوفر سعة سحابية الآن. يواصل Bot العمل على هذا الكمبيوتر.",
        NO_RUNTIME:
          "لا توجد بيئة تشغيل لسطح مكتب سحابي متاحة بعد. يواصل Bot العمل على هذا الكمبيوتر.",
        REVOKED: "أُلغي الوصول إلى السحابة، لذا أُوقف سطح المكتب. يواصل Bot العمل هنا.",
        BACKEND_ERROR: "تعذّر تشغيل سطح المكتب السحابي. حاول مرة أخرى؛ يواصل Bot العمل هنا.",
      },
    },
    settings: {
      selectBot: "اختر Bot أولًا.",
      runningOn: "يعمل على {{name}}",
      startChat: "ابدأ محادثة مع Bot هذا لاختيار كمبيوتره",
      useThisMac: "استخدم هذا الـ Mac بدلًا من ذلك",
      useThisPc: "استخدم هذا الكمبيوتر الشخصي بدلًا من ذلك",
      useThisComputer: "استخدم هذا الكمبيوتر بدلًا من ذلك",
      useThisMacNote: "يفتح سطح المكتب البعيد ويطلب الإذن أولاً.",
      staleBinding: "مساحة العمل المحفوظة على كمبيوتر آخر. اختر واحدة هنا.",
      connected: "الكمبيوتر متصل",
      unavailable: "الكمبيوتر المحدد غير متاح. اختياره المحفوظ باقٍ.",
      refresh: "تحديث المصادر ومساحات العمل",
      workspace: "مساحة العمل: {{name}}",
      workspaceAuto: "يُختار تلقائيًا من محادثة Bot",
      browser: "المتصفح: {{name}}",
      sourceMissing: "المتصفح المحفوظ غير متاح. حدّث للتحقق.",
      chromiumDesktop: "تستخدم Bots متصفح Amble المدمج.",
      chromiumOther: "تحتاج Bots إلى تطبيق Amble لسطح المكتب على هذا الكمبيوتر.",
      hostBrowser: "يعمل هذا المتصفح على الكمبيوتر.",
      openBrowser: "فتح متصفح Amble على هذا الجهاز",
      filesTitle: "الملفات والطرفيات",
      chooseWorkspace: "اختر مساحة عمل أولاً.",
      openFiles: "فتح ملفات مساحة العمل المحددة",
      listTerminals: "عرض طرفيات مساحة العمل المحددة",
      noTerminals: "لا توجد طرفيات مفتوحة.",
      history: "فتح سجل المحادثات",
      savedComputerUnavailable: "الكمبيوتر المحفوظ غير متاح",
      savedWorkspace: "مساحة العمل المحفوظة — حدّث للتحقق",
      noWorkspace: "لم تُحدَّد مساحة عمل",
      savedSource: "المصدر المحفوظ — حدّث للتحقق",
      noSource: "لم يُحدَّد مصدر",
      saveRequired:
        "تعذّر حفظ تغييرات Bots حتى الآن، لذا لا يمكن فتح أدوات الكمبيوتر. حاول مرة أخرى بعد قليل.",
      actionFailed:
        "تعذّر إكمال إجراء الكمبيوتر. حدّث الكمبيوتر والمصدر المحددين قبل إعادة المحاولة. {{code}}",
      grantsUnsupported: "لا يدعم هذا الكمبيوتر أذونات متصفح Bot. حدّثه لاستخدام أتمتة المتصفح.",
    },
  },
  ja: {
    desktop: {
      title: "クラウドデスクトップ",
      preview: "デスクトップのライブプレビュー",
      open: "デスクトップを開く",
      unsupported:
        "このコンピューターはまだ Bot にクラウドデスクトップを提供できません。このコンピューターの Amble を更新してください。",
      offline:
        "コンピューターがオフラインです。Bot のデスクトップを起動または表示するには再接続してください。",
      starting: "Bot のクラウドデスクトップを起動しています…",
      unreachable: "Bot のクラウドデスクトップに接続できませんでした。Amble は確認を続けています。",
      running: "Bot のクラウドデスクトップは実行中です。",
      notRunning: "クラウドデスクトップはまだ実行されていません。",
      reason: {
        NO_ENTITLEMENT:
          "ご利用のプランには Amble Cloud コンピューターが含まれていません。Bot はこのコンピューターで実行を続けます。",
        WEB_ACCESS_OFF:
          "Bot にクラウドデスクトップを提供するには、このコンピューターで Web アクセスをオンにしてください。Bot はここで実行を続けます。",
        NO_CAPACITY:
          "現在、利用できるクラウド容量がありません。Bot はこのコンピューターで実行を続けます。",
        NO_RUNTIME:
          "クラウドデスクトップのランタイムはまだ利用できません。Bot はこのコンピューターで実行を続けます。",
        REVOKED:
          "クラウドへのアクセスが取り消されたため、デスクトップを停止しました。Bot はここで実行を続けます。",
        BACKEND_ERROR:
          "クラウドデスクトップを起動できませんでした。もう一度お試しください。Bot はここで実行を続けます。",
      },
    },
    settings: {
      selectBot: "先に Bot を選択してください。",
      runningOn: "{{name}} で実行中",
      startChat: "この Bot とのチャットを開始して、コンピューターを選択します",
      useThisMac: "代わりにこの Mac を使う",
      useThisPc: "代わりにこの PC を使う",
      useThisComputer: "代わりにこのコンピューターを使う",
      useThisMacNote: "リモートデスクトップを開き、最初にアクセス許可を求めます。",
      staleBinding:
        "保存されたワークスペースは別のコンピューターにあります。ここで選び直してください。",
      connected: "コンピューターに接続しています",
      unavailable: "選択したコンピューターは利用できません。保存済みの選択は維持されます。",
      refresh: "ソースとワークスペースを更新",
      workspace: "ワークスペース: {{name}}",
      workspaceAuto: "この Bot のチャットから自動的に選択されます",
      browser: "ブラウザー: {{name}}",
      sourceMissing: "保存されたブラウザーは利用できません。更新して確認してください。",
      chromiumDesktop: "Bot は Amble の内蔵ブラウザーを使います。",
      chromiumOther: "Bot にはこのコンピューターの Amble デスクトップアプリが必要です。",
      hostBrowser: "このブラウザーはコンピューター上で動作します。",
      openBrowser: "このデバイスで Amble ブラウザーを開く",
      filesTitle: "ファイルとターミナル",
      chooseWorkspace: "先にワークスペースを選んでください。",
      openFiles: "選択したワークスペースのファイルを開く",
      listTerminals: "選択したワークスペースのターミナルを一覧表示",
      noTerminals: "開いているターミナルはありません。",
      history: "会話履歴を開く",
      savedComputerUnavailable: "保存済みのコンピューターは利用できません",
      savedWorkspace: "保存済みのワークスペース — 更新して確認",
      noWorkspace: "ワークスペースが選択されていません",
      savedSource: "保存済みのソース — 更新して確認",
      noSource: "ソースが選択されていません",
      saveRequired:
        "Bots の変更をまだ保存できていないため、コンピューターのツールを開けません。しばらくしてからもう一度お試しください。",
      actionFailed:
        "コンピューターの操作を完了できませんでした。再試行する前に、選択したコンピューターとソースを更新してください。{{code}}",
      grantsUnsupported:
        "このコンピューターは Bot のブラウザー許可に対応していません。ブラウザーの自動化を使うには更新してください。",
    },
  },
  ko: {
    desktop: {
      title: "클라우드 데스크톱",
      preview: "데스크톱 실시간 미리보기",
      open: "데스크톱 열기",
      unsupported:
        "이 컴퓨터는 아직 Bot에 클라우드 데스크톱을 제공할 수 없습니다. 이 컴퓨터의 Amble을 업데이트하세요.",
      offline: "컴퓨터가 오프라인입니다. Bot의 데스크톱을 시작하거나 보려면 다시 연결하세요.",
      starting: "Bot의 클라우드 데스크톱을 시작하는 중…",
      unreachable: "Bot의 클라우드 데스크톱에 연결할 수 없습니다. Amble이 계속 확인합니다.",
      running: "Bot의 클라우드 데스크톱이 실행 중입니다.",
      notRunning: "클라우드 데스크톱이 아직 실행 중이 아닙니다.",
      reason: {
        NO_ENTITLEMENT:
          "현재 요금제에는 Amble Cloud 컴퓨터가 포함되어 있지 않습니다. Bot은 이 컴퓨터에서 계속 실행됩니다.",
        WEB_ACCESS_OFF:
          "Bot에 클라우드 데스크톱을 제공하려면 이 컴퓨터에서 웹 접근을 켜세요. Bot은 여기에서 계속 실행됩니다.",
        NO_CAPACITY:
          "지금은 사용할 수 있는 클라우드 용량이 없습니다. Bot은 이 컴퓨터에서 계속 실행됩니다.",
        NO_RUNTIME:
          "사용할 수 있는 클라우드 데스크톱 런타임이 아직 없습니다. Bot은 이 컴퓨터에서 계속 실행됩니다.",
        REVOKED:
          "클라우드 접근이 해제되어 데스크톱이 중지되었습니다. Bot은 여기에서 계속 실행됩니다.",
        BACKEND_ERROR:
          "클라우드 데스크톱을 시작할 수 없습니다. 다시 시도하세요. Bot은 여기에서 계속 실행됩니다.",
      },
    },
    settings: {
      selectBot: "먼저 Bot을 선택하세요.",
      runningOn: "{{name}}에서 실행 중",
      startChat: "이 Bot과 채팅을 시작하면 컴퓨터를 선택할 수 있습니다",
      useThisMac: "대신 이 Mac 사용",
      useThisPc: "대신 이 PC 사용",
      useThisComputer: "대신 이 컴퓨터 사용",
      useThisMacNote: "원격 데스크톱을 열고 먼저 접근 권한을 요청합니다.",
      staleBinding: "저장된 작업 공간은 다른 컴퓨터에 있습니다. 여기에서 선택하세요.",
      connected: "컴퓨터 연결됨",
      unavailable: "선택한 컴퓨터를 사용할 수 없습니다. 저장된 선택은 유지됩니다.",
      refresh: "소스 및 작업 공간 새로 고침",
      workspace: "작업 공간: {{name}}",
      workspaceAuto: "이 Bot의 채팅에서 자동으로 선택됨",
      browser: "브라우저: {{name}}",
      sourceMissing: "저장된 브라우저를 사용할 수 없습니다. 새로 고쳐 확인하세요.",
      chromiumDesktop: "Bot은 Amble 내장 브라우저를 사용합니다.",
      chromiumOther: "Bot을 사용하려면 이 컴퓨터에 Amble 데스크톱 앱이 필요합니다.",
      hostBrowser: "이 브라우저는 컴퓨터에서 실행됩니다.",
      openBrowser: "이 기기에서 Amble 브라우저 열기",
      filesTitle: "파일 및 터미널",
      chooseWorkspace: "먼저 작업 공간을 선택하세요.",
      openFiles: "선택한 작업 공간의 파일 열기",
      listTerminals: "선택한 작업 공간의 터미널 나열",
      noTerminals: "열린 터미널이 없습니다.",
      history: "대화 기록 열기",
      savedComputerUnavailable: "저장된 컴퓨터를 사용할 수 없음",
      savedWorkspace: "저장된 작업 공간 — 새로 고쳐 확인",
      noWorkspace: "선택된 작업 공간 없음",
      savedSource: "저장된 소스 — 새로 고쳐 확인",
      noSource: "선택된 소스 없음",
      saveRequired:
        "Bots 변경 사항을 아직 저장하지 못해 컴퓨터 도구를 열 수 없습니다. 잠시 후 다시 시도하세요.",
      actionFailed:
        "컴퓨터 작업을 끝내지 못했습니다. 다시 시도하기 전에 선택한 컴퓨터와 소스를 새로 고치세요. {{code}}",
      grantsUnsupported:
        "이 컴퓨터는 Bot 브라우저 권한을 지원하지 않습니다. 브라우저 자동화를 사용하려면 업데이트하세요.",
    },
  },
  "pt-BR": {
    desktop: {
      title: "Área de trabalho na nuvem",
      preview: "Pré-visualização ao vivo da área de trabalho",
      open: "Abrir a área de trabalho",
      unsupported:
        "Este computador ainda não pode fornecer uma área de trabalho na nuvem aos Bots. Atualize o Amble nele.",
      offline: "Computador offline. Reconecte para iniciar ou ver a área de trabalho do Bot.",
      starting: "Iniciando a área de trabalho na nuvem do Bot…",
      unreachable:
        "Não foi possível acessar a área de trabalho na nuvem do Bot. O Amble continua verificando.",
      running: "A área de trabalho na nuvem do Bot está em execução.",
      notRunning: "A área de trabalho na nuvem ainda não está em execução.",
      reason: {
        NO_ENTITLEMENT:
          "Seu plano não inclui computadores do Amble Cloud. O Bot continua em execução neste computador.",
        WEB_ACCESS_OFF:
          "Ative o acesso web neste computador para dar uma área de trabalho na nuvem ao Bot. O Bot continua em execução aqui.",
        NO_CAPACITY:
          "Não há capacidade na nuvem disponível agora. O Bot continua em execução neste computador.",
        NO_RUNTIME:
          "Ainda não há um ambiente de área de trabalho na nuvem disponível. O Bot continua em execução neste computador.",
        REVOKED:
          "O acesso à nuvem foi revogado, então a área de trabalho foi interrompida. O Bot continua em execução aqui.",
        BACKEND_ERROR:
          "Não foi possível iniciar a área de trabalho na nuvem. Tente novamente; o Bot continua em execução aqui.",
      },
    },
    settings: {
      selectBot: "Selecione um Bot primeiro.",
      runningOn: "Em execução em {{name}}",
      startChat: "Inicie uma conversa com este Bot para escolher o computador dele",
      useThisMac: "Usar este Mac em vez disso",
      useThisPc: "Usar este PC em vez disso",
      useThisComputer: "Usar este computador em vez disso",
      useThisMacNote: "Abre a Área de Trabalho Remota e pede acesso primeiro.",
      staleBinding: "O workspace salvo está em outro computador. Escolha um aqui.",
      connected: "Computador conectado",
      unavailable: "O computador selecionado não está disponível. A seleção salva dele é mantida.",
      refresh: "Atualizar fontes e espaços de trabalho",
      workspace: "Espaço de trabalho: {{name}}",
      workspaceAuto: "Escolhido automaticamente a partir da conversa do Bot",
      browser: "Navegador: {{name}}",
      sourceMissing: "Navegador salvo indisponível. Atualize para verificar.",
      chromiumDesktop: "Os Bots usam o navegador integrado do Amble.",
      chromiumOther: "Os Bots precisam do app Amble para desktop neste computador.",
      hostBrowser: "Este navegador é executado no computador.",
      openBrowser: "Abrir o navegador do Amble neste dispositivo",
      filesTitle: "Arquivos e terminais",
      chooseWorkspace: "Escolha primeiro um workspace.",
      openFiles: "Abrir os arquivos do espaço de trabalho selecionado",
      listTerminals: "Listar os terminais do espaço de trabalho selecionado",
      noTerminals: "Nenhum terminal aberto.",
      history: "Abrir o histórico de conversas",
      savedComputerUnavailable: "Computador salvo indisponível",
      savedWorkspace: "Espaço de trabalho salvo — atualize para verificar",
      noWorkspace: "Nenhum espaço de trabalho selecionado",
      savedSource: "Fonte salva — atualize para verificar",
      noSource: "Nenhuma fonte selecionada",
      saveRequired:
        "Ainda não foi possível salvar suas alterações de Bots, então as ferramentas do computador não podem ser abertas. Tente novamente em instantes.",
      actionFailed:
        "A ação do computador não pôde ser concluída. Atualize o computador e a fonte selecionados antes de tentar novamente. {{code}}",
      grantsUnsupported:
        "Este computador não oferece suporte às permissões de navegador do Bot. Atualize-o para usar a automação do navegador.",
    },
  },
  ru: {
    desktop: {
      title: "Облачный рабочий стол",
      preview: "Предпросмотр рабочего стола в реальном времени",
      open: "Открыть рабочий стол",
      unsupported:
        "Этот компьютер пока не может предоставить Bot облачный рабочий стол. Обновите на нём Amble.",
      offline:
        "Компьютер не в сети. Подключитесь снова, чтобы запустить или посмотреть рабочий стол Bot.",
      starting: "Запуск облачного рабочего стола Bot…",
      unreachable: "Не удалось связаться с облачным рабочим столом Bot. Amble продолжает проверку.",
      running: "Облачный рабочий стол Bot запущен.",
      notRunning: "Облачный рабочий стол ещё не запущен.",
      reason: {
        NO_ENTITLEMENT:
          "Ваш тариф не включает компьютеры Amble Cloud. Bot продолжает работать на этом компьютере.",
        WEB_ACCESS_OFF:
          "Включите веб-доступ на этом компьютере, чтобы дать Bot облачный рабочий стол. Bot продолжает работать здесь.",
        NO_CAPACITY:
          "Сейчас нет свободных облачных ресурсов. Bot продолжает работать на этом компьютере.",
        NO_RUNTIME:
          "Среда облачного рабочего стола пока недоступна. Bot продолжает работать на этом компьютере.",
        REVOKED:
          "Доступ к облаку отозван, поэтому рабочий стол остановлен. Bot продолжает работать здесь.",
        BACKEND_ERROR:
          "Не удалось запустить облачный рабочий стол. Повторите попытку; Bot продолжает работать здесь.",
      },
    },
    settings: {
      selectBot: "Сначала выберите Bot.",
      runningOn: "Работает на {{name}}",
      startChat: "Начните чат с этим Bot, чтобы выбрать его компьютер",
      useThisMac: "Использовать этот Mac",
      useThisPc: "Использовать этот ПК",
      useThisComputer: "Использовать этот компьютер",
      useThisMacNote: "Открывает удалённый рабочий стол и сначала запрашивает доступ.",
      staleBinding:
        "Сохранённое рабочее пространство находится на другом компьютере. Выберите его здесь.",
      connected: "Компьютер подключён",
      unavailable: "Выбранный компьютер недоступен. Его сохранённый выбор сохранён.",
      refresh: "Обновить источники и рабочие пространства",
      workspace: "Рабочее пространство: {{name}}",
      workspaceAuto: "Выбирается автоматически по чату Bot",
      browser: "Браузер: {{name}}",
      sourceMissing: "Сохранённый браузер недоступен. Обновите для проверки.",
      chromiumDesktop: "Боты используют встроенный браузер Amble.",
      chromiumOther: "Ботам нужно настольное приложение Amble на этом компьютере.",
      hostBrowser: "Этот браузер работает на компьютере.",
      openBrowser: "Открыть браузер Amble на этом устройстве",
      filesTitle: "Файлы и терминалы",
      chooseWorkspace: "Сначала выберите рабочее пространство.",
      openFiles: "Открыть файлы выбранного рабочего пространства",
      listTerminals: "Показать терминалы выбранного рабочего пространства",
      noTerminals: "Нет открытых терминалов.",
      history: "Открыть историю бесед",
      savedComputerUnavailable: "Сохранённый компьютер недоступен",
      savedWorkspace: "Сохранённое рабочее пространство — обновите для проверки",
      noWorkspace: "Рабочее пространство не выбрано",
      savedSource: "Сохранённый источник — обновите для проверки",
      noSource: "Источник не выбран",
      saveRequired:
        "Не удалось сохранить изменения в Bots, поэтому инструменты компьютера не открываются. Повторите попытку через минуту.",
      actionFailed:
        "Не удалось выполнить действие на компьютере. Перед повторной попыткой обновите выбранные компьютер и источник. {{code}}",
      grantsUnsupported:
        "Этот компьютер не поддерживает разрешения браузера для Bot. Обновите его, чтобы использовать автоматизацию браузера.",
    },
  },
  "zh-CN": {
    desktop: {
      title: "云桌面",
      preview: "桌面实时预览",
      open: "打开桌面",
      unsupported: "这台电脑暂时无法为 Bot 提供云桌面。请在它上面更新 Amble。",
      offline: "电脑已离线。请重新连接以启动或查看 Bot 的桌面。",
      starting: "正在启动 Bot 的云桌面…",
      unreachable: "无法连接到 Bot 的云桌面。Amble 会继续检查。",
      running: "Bot 的云桌面正在运行。",
      notRunning: "云桌面尚未运行。",
      reason: {
        NO_ENTITLEMENT: "你的套餐不包含 Amble Cloud 电脑。Bot 会继续在这台电脑上运行。",
        WEB_ACCESS_OFF: "请在这台电脑上开启网络访问，以便为 Bot 提供云桌面。Bot 会继续在这里运行。",
        NO_CAPACITY: "目前没有可用的云容量。Bot 会继续在这台电脑上运行。",
        NO_RUNTIME: "暂无可用的云桌面运行环境。Bot 会继续在这台电脑上运行。",
        REVOKED: "云访问已被撤销，因此桌面已停止。Bot 会继续在这里运行。",
        BACKEND_ERROR: "云桌面无法启动。请重试；Bot 会继续在这里运行。",
      },
    },
    settings: {
      selectBot: "请先选择一个 Bot。",
      runningOn: "运行于 {{name}}",
      startChat: "与此 Bot 开始聊天以选择它的电脑",
      useThisMac: "改用这台 Mac",
      useThisPc: "改用这台 PC",
      useThisComputer: "改用这台电脑",
      useThisMacNote: "打开远程桌面，并先请求访问权限。",
      staleBinding: "已保存的工作区在另一台电脑上。请在此处选择。",
      connected: "电脑已连接",
      unavailable: "所选电脑不可用。其已保存的选择会被保留。",
      refresh: "刷新来源和工作区",
      workspace: "工作区：{{name}}",
      workspaceAuto: "根据此 Bot 的聊天自动选择",
      browser: "浏览器：{{name}}",
      sourceMissing: "已保存的浏览器不可用。请刷新后查看。",
      chromiumDesktop: "Bot 使用 Amble 内置浏览器。",
      chromiumOther: "Bot 需要此电脑上的 Amble 桌面应用。",
      hostBrowser: "此浏览器在该电脑上运行。",
      openBrowser: "在此设备上打开 Amble 浏览器",
      filesTitle: "文件和终端",
      chooseWorkspace: "请先选择工作区。",
      openFiles: "打开所选工作区的文件",
      listTerminals: "列出所选工作区的终端",
      noTerminals: "没有打开的终端。",
      history: "打开对话历史",
      savedComputerUnavailable: "已保存的电脑不可用",
      savedWorkspace: "已保存的工作区 — 刷新以验证",
      noWorkspace: "未选择工作区",
      savedSource: "已保存的来源 — 刷新以验证",
      noSource: "未选择来源",
      saveRequired: "暂时无法保存你对 Bots 的更改，因此无法打开电脑工具。请稍后重试。",
      actionFailed: "电脑操作未能完成。重试前请刷新所选的电脑和来源。{{code}}",
      grantsUnsupported: "这台电脑不支持 Bot 的浏览器授权。请更新它以使用浏览器自动化。",
    },
  },
  uk: {
    desktop: {
      title: "Хмарний робочий стіл",
      preview: "Попередній перегляд робочого столу наживо",
      open: "Відкрити робочий стіл",
      unsupported:
        "Цей комп’ютер поки що не може надати Bot хмарний робочий стіл. Оновіть на ньому Amble.",
      offline:
        "Комп’ютер не в мережі. Підключіться знову, щоб запустити або переглянути робочий стіл Bot.",
      starting: "Запуск хмарного робочого столу Bot…",
      unreachable: "Не вдалося зв’язатися з хмарним робочим столом Bot. Amble продовжує перевірку.",
      running: "Хмарний робочий стіл Bot запущено.",
      notRunning: "Хмарний робочий стіл ще не запущено.",
      reason: {
        NO_ENTITLEMENT:
          "Ваш тариф не включає комп’ютери Amble Cloud. Bot продовжує працювати на цьому комп’ютері.",
        WEB_ACCESS_OFF:
          "Увімкніть вебдоступ на цьому комп’ютері, щоб надати Bot хмарний робочий стіл. Bot продовжує працювати тут.",
        NO_CAPACITY:
          "Зараз немає вільних хмарних ресурсів. Bot продовжує працювати на цьому комп’ютері.",
        NO_RUNTIME:
          "Середовище хмарного робочого столу поки недоступне. Bot продовжує працювати на цьому комп’ютері.",
        REVOKED:
          "Доступ до хмари скасовано, тому робочий стіл зупинено. Bot продовжує працювати тут.",
        BACKEND_ERROR:
          "Не вдалося запустити хмарний робочий стіл. Спробуйте ще раз; Bot продовжує працювати тут.",
      },
    },
    settings: {
      selectBot: "Спочатку виберіть Bot.",
      runningOn: "Працює на {{name}}",
      startChat: "Почніть чат із цим Bot, щоб вибрати його комп’ютер",
      useThisMac: "Натомість використати цей Mac",
      useThisPc: "Натомість використати цей ПК",
      useThisComputer: "Натомість використати цей комп’ютер",
      useThisMacNote: "Відкриває віддалений робочий стіл і спершу запитує доступ.",
      staleBinding: "Збережений робочий простір на іншому комп’ютері. Виберіть його тут.",
      connected: "Комп’ютер підключено",
      unavailable: "Вибраний комп’ютер недоступний. Його збережений вибір зберігається.",
      refresh: "Оновити джерела й робочі простори",
      workspace: "Робочий простір: {{name}}",
      workspaceAuto: "Вибирається автоматично за чатом Bot",
      browser: "Браузер: {{name}}",
      sourceMissing: "Збережений браузер недоступний. Оновіть, щоб перевірити.",
      chromiumDesktop: "Боти використовують вбудований браузер Amble.",
      chromiumOther: "Ботам потрібен настільний застосунок Amble на цьому комп’ютері.",
      hostBrowser: "Цей браузер працює на комп’ютері.",
      openBrowser: "Відкрити браузер Amble на цьому пристрої",
      filesTitle: "Файли й термінали",
      chooseWorkspace: "Спершу виберіть робочий простір.",
      openFiles: "Відкрити файли вибраного робочого простору",
      listTerminals: "Показати термінали вибраного робочого простору",
      noTerminals: "Немає відкритих терміналів.",
      history: "Відкрити історію розмов",
      savedComputerUnavailable: "Збережений комп’ютер недоступний",
      savedWorkspace: "Збережений робочий простір — оновіть для перевірки",
      noWorkspace: "Робочий простір не вибрано",
      savedSource: "Збережене джерело — оновіть для перевірки",
      noSource: "Джерело не вибрано",
      saveRequired:
        "Не вдалося зберегти зміни в Bots, тому інструменти комп’ютера не відкриваються. Спробуйте ще раз за хвилину.",
      actionFailed:
        "Не вдалося виконати дію на комп’ютері. Перед повторною спробою оновіть вибраний комп’ютер і джерело. {{code}}",
      grantsUnsupported:
        "Цей комп’ютер не підтримує дозволи браузера для Bot. Оновіть його, щоб використовувати автоматизацію браузера.",
    },
  },
  de: {
    desktop: {
      title: "Cloud-Desktop",
      preview: "Live-Desktop-Vorschau",
      open: "Desktop öffnen",
      unsupported:
        "Dieser Computer kann Bots noch keinen Cloud-Desktop bereitstellen. Aktualisieren Sie Amble darauf.",
      offline:
        "Computer offline. Stellen Sie die Verbindung erneut her, um den Desktop von Bot zu starten oder anzuzeigen.",
      starting: "Starten des Cloud-Desktops von Bot…",
      unreachable: "Der Cloud-Desktop von Bot konnte nicht erreicht werden. Amble prüft ständig.",
      running: "Der Cloud-Desktop von Bot läuft.",
      notRunning: "Der Cloud-Desktop läuft noch nicht.",
      reason: {
        NO_ENTITLEMENT:
          "Ihr Plan umfasst keine Amble Cloud Computer. Das Bot läuft weiterhin auf diesem Computer.",
        WEB_ACCESS_OFF:
          "Aktivieren Sie den Webzugriff auf diesem Computer, um dem Bot einen Cloud-Desktop zu geben. Der Bot läuft hier weiter.",
        NO_CAPACITY:
          "Derzeit ist keine Cloud-Kapazität verfügbar. Das Bot läuft weiterhin auf diesem Computer.",
        NO_RUNTIME:
          "Es ist noch keine Cloud-Desktop-Laufzeit verfügbar. Das Bot läuft weiterhin auf diesem Computer.",
        REVOKED:
          "Der Cloud-Zugriff wurde widerrufen, daher wurde der Desktop gestoppt. Der Bot läuft hier weiter.",
        BACKEND_ERROR:
          "Der Cloud-Desktop konnte nicht gestartet werden. Versuchen Sie es erneut; die Bot läuft hier weiter.",
      },
    },
    settings: {
      selectBot: "Wählen Sie zunächst ein Bot aus.",
      runningOn: "Läuft auf {{name}}",
      startChat: "Starten Sie einen Chat mit diesem Bot, um dessen Computer auszuwählen",
      useThisMac: "Verwenden Sie stattdessen diesen Mac",
      useThisMacNote: "Öffnet Remote Desktop und fragt zunächst nach Zugriff.",
      staleBinding:
        "Der gespeicherte Arbeitsbereich befindet sich auf einem anderen Computer. Wählen Sie hier eines aus.",
      connected: "Computer angeschlossen",
      unavailable:
        "Ausgewählter Computer nicht verfügbar. Die gespeicherte Auswahl bleibt erhalten.",
      refresh: "Aktualisieren Sie Quellen und Arbeitsbereiche",
      workspace: "Arbeitsbereich: {{name}}",
      workspaceAuto: "Automatisch aus dem Chat dieses Bot ausgewählt",
      browser: "Browser: {{name}}",
      sourceMissing:
        "Gespeicherter Browser nicht verfügbar. Aktualisieren Sie die Datei, um eine erneute Überprüfung durchzuführen.",
      chromiumDesktop: "Bots verwenden Sie den integrierten Browser von Amble.",
      chromiumOther: "Bots benötigt die Amble Desktop-App auf diesem Computer.",
      hostBrowser: "Dieser Browser läuft auf dem Computer.",
      openBrowser: "Öffnen Sie den Browser Amble auf diesem Gerät",
      filesTitle: "Dateien und Terminals",
      chooseWorkspace: "Wählen Sie zunächst einen Arbeitsbereich.",
      openFiles: "Ausgewählte Arbeitsbereichsdateien öffnen",
      listTerminals: "Liste ausgewählter Arbeitsbereichsterminals auf",
      noTerminals: "Keine offenen Terminals.",
      history: "Konversationsverlauf öffnen",
      savedComputerUnavailable: "Der gespeicherte Computer ist nicht verfügbar",
      savedWorkspace: "Gespeicherter Arbeitsbereich – zur Überprüfung aktualisieren",
      noWorkspace: "Kein Arbeitsbereich ausgewählt",
      savedSource: "Gespeicherte Quelle – zur Überprüfung aktualisieren",
      noSource: "Keine Quelle ausgewählt",
      saveRequired:
        "Ihre Bots-Änderungen konnten noch nicht gespeichert werden, daher können Computer-Tools nicht geöffnet werden. Versuchen Sie es gleich noch einmal.",
      actionFailed:
        "Computeraktion konnte nicht beendet werden. Aktualisieren Sie den ausgewählten Computer und die Quelle, bevor Sie es erneut versuchen. {{code}}",
      grantsUnsupported:
        "Dieser Computer unterstützt keine Bot Browsergewährungen. Aktualisieren Sie es, um die Browser-Automatisierung zu verwenden.",
    },
  },
  id: {
    desktop: {
      title: "Desktop awan",
      preview: "Pratinjau desktop langsung",
      open: "Buka desktop",
      unsupported:
        "Komputer ini belum dapat memberikan Bots desktop cloud. Perbarui Amble di atasnya.",
      offline: "Komputer offline. Sambungkan kembali untuk memulai atau melihat desktop Bot.",
      starting: "Memulai desktop cloud Bot…",
      unreachable: "Desktop cloud Bot tidak dapat dijangkau. Amble terus memeriksa.",
      running: "Desktop cloud Bot sedang berjalan.",
      notRunning: "Desktop cloud belum berjalan.",
      reason: {
        NO_ENTITLEMENT:
          "Paket Anda tidak termasuk Amble Cloud komputer. Bot terus berjalan di komputer ini.",
        WEB_ACCESS_OFF:
          "Aktifkan Akses Web di komputer ini untuk memberikan Bot desktop cloud. Bot terus berjalan di sini.",
        NO_CAPACITY:
          "Tidak ada kapasitas cloud yang tersedia saat ini. Bot terus berjalan di komputer ini.",
        NO_RUNTIME:
          "Belum ada runtime desktop cloud yang tersedia. Bot terus berjalan di komputer ini.",
        REVOKED: "Akses cloud dicabut, sehingga desktop dihentikan. Bot terus berjalan di sini.",
        BACKEND_ERROR: "Desktop cloud tidak dapat dimulai. Coba lagi; Bot terus berjalan di sini.",
      },
    },
    settings: {
      selectBot: "Pilih Bot terlebih dahulu.",
      runningOn: "Berjalan pada {{name}}",
      startChat: "Mulai obrolan dengan Bot ini untuk memilih komputernya",
      useThisMac: "Gunakan Mac ini sebagai gantinya",
      useThisMacNote: "Membuka Remote Desktop dan meminta akses terlebih dahulu.",
      staleBinding: "Ruang kerja yang disimpan ada di komputer lain. Pilih satu di sini.",
      connected: "Komputer terhubung",
      unavailable:
        "Komputer yang dipilih tidak tersedia. Pilihan yang disimpan akan dipertahankan.",
      refresh: "Segarkan sumber dan ruang kerja",
      workspace: "Ruang Kerja: {{name}}",
      workspaceAuto: "Dipilih secara otomatis dari obrolan Bot ini",
      browser: "Peramban: {{name}}",
      sourceMissing: "Browser yang disimpan tidak tersedia. Segarkan untuk memeriksa lagi.",
      chromiumDesktop: "Bots gunakan browser bawaan Amble.",
      chromiumOther: "Bots memerlukan aplikasi desktop Amble di komputer ini.",
      hostBrowser: "Browser ini berjalan di komputer.",
      openBrowser: "Buka browser Amble di perangkat ini",
      filesTitle: "File dan terminal",
      chooseWorkspace: "Pilih ruang kerja terlebih dahulu.",
      openFiles: "Buka file ruang kerja yang dipilih",
      listTerminals: "Daftar terminal ruang kerja yang dipilih",
      noTerminals: "Tidak ada terminal terbuka.",
      history: "Buka riwayat percakapan",
      savedComputerUnavailable: "Komputer yang disimpan tidak tersedia",
      savedWorkspace: "Ruang kerja tersimpan — segarkan untuk memverifikasi",
      noWorkspace: "Tidak ada ruang kerja yang dipilih",
      savedSource: "Sumber tersimpan — segarkan untuk memverifikasi",
      noSource: "Tidak ada sumber yang dipilih",
      saveRequired:
        "Belum dapat menyimpan perubahan Bots Anda, sehingga alat komputer tidak dapat dibuka. Coba lagi sebentar lagi.",
      actionFailed:
        "Tindakan komputer tidak dapat diselesaikan. Refresh komputer dan sumber yang dipilih sebelum mencoba lagi. {{code}}",
      grantsUnsupported:
        "Komputer ini tidak mendukung Bot hibah browser. Perbarui untuk menggunakan otomatisasi browser.",
    },
  },
  it: {
    desktop: {
      title: "Desktop cloud",
      preview: "Anteprima sul desktop dal vivo",
      open: "Apri scrivania",
      unsupported:
        "Questo computer non può ancora fornire a Bots un desktop cloud. Aggiorna Amble su di esso.",
      offline: "Computer non in linea. Riconnettiti per avviare o visualizzare il desktop di Bot.",
      starting: "Avvio del desktop cloud di Bot…",
      unreachable: "Impossibile raggiungere il desktop cloud di Bot. Amble continua a controllare.",
      running: "Il desktop cloud di Bot è in esecuzione.",
      notRunning: "Il desktop cloud non è ancora in esecuzione.",
      reason: {
        NO_ENTITLEMENT:
          "Il tuo piano non include Amble Cloud computer. Il Bot continua a funzionare su questo computer.",
        WEB_ACCESS_OFF:
          "Attiva Accesso Web su questo computer per fornire a Bot un desktop cloud. Il Bot continua a funzionare qui.",
        NO_CAPACITY:
          "Al momento non è disponibile capacità cloud. Il Bot continua a funzionare su questo computer.",
        NO_RUNTIME:
          "Non è ancora disponibile alcun runtime desktop cloud. Il Bot continua a funzionare su questo computer.",
        REVOKED:
          "L'accesso al cloud è stato revocato, quindi il desktop è stato arrestato. Il Bot continua a correre qui.",
        BACKEND_ERROR:
          "Impossibile avviare il desktop cloud. Riprova; il Bot continua a correre qui.",
      },
    },
    settings: {
      selectBot: "Selezionare prima un Bot.",
      runningOn: "In esecuzione su {{name}}",
      startChat: "Avvia una chat con questo Bot per scegliere il suo computer",
      useThisMac: "Usa invece questo Mac",
      useThisMacNote: "Apre Desktop remoto e richiede prima l'accesso.",
      staleBinding: "L'area di lavoro salvata si trova su un altro computer. Scegline uno qui.",
      connected: "Computer collegato",
      unavailable:
        "Computer selezionato non disponibile. La sua selezione salvata viene mantenuta.",
      refresh: "Aggiorna origini e aree di lavoro",
      workspace: "Spazio di lavoro: {{name}}",
      workspaceAuto: "Scelto automaticamente dalla chat di questo Bot.",
      browser: "Browser: {{name}}",
      sourceMissing: "Browser salvato non disponibile. Aggiorna per controllare di nuovo.",
      chromiumDesktop: "Bots utilizza il browser integrato di Amble.",
      chromiumOther: "Bots necessita dell'app desktop Amble su questo computer.",
      hostBrowser: "Questo browser viene eseguito sul computer.",
      openBrowser: "Apri il browser Amble su questo dispositivo",
      filesTitle: "File e terminali",
      chooseWorkspace: "Scegli prima uno spazio di lavoro.",
      openFiles: "Apri i file dell'area di lavoro selezionati",
      listTerminals: "Elenca i terminali dell'area di lavoro selezionati",
      noTerminals: "Nessun terminale aperto.",
      history: "Apri la cronologia delle conversazioni",
      savedComputerUnavailable: "Computer salvato non disponibile",
      savedWorkspace: "Area di lavoro salvata: aggiorna per verificare",
      noWorkspace: "Nessuna area di lavoro selezionata",
      savedSource: "Origine salvata: aggiorna per verificare",
      noSource: "Nessuna fonte selezionata",
      saveRequired:
        "Impossibile salvare le modifiche Bots ancora, quindi gli strumenti del computer non possono essere aperti. Riprova tra un attimo.",
      actionFailed:
        "Impossibile terminare l'azione del computer. Aggiorna il computer e la sorgente selezionati prima di riprovare. {{code}}",
      grantsUnsupported:
        "Questo computer non supporta le Bot concessioni del browser. Aggiornalo per utilizzare l'automazione del browser.",
    },
  },
  pl: {
    desktop: {
      title: "Pulpit w chmurze",
      preview: "Podgląd na żywo na pulpicie",
      open: "Otwórz pulpit",
      unsupported:
        "Ten komputer nie może jeszcze udostępnić Bots pulpitu w chmurze. Zaktualizuj Amble na ten temat.",
      offline: "Komputer offline. Połącz się ponownie, aby uruchomić lub wyświetlić pulpit Bot.",
      starting: "Uruchamiam pulpit w chmurze Bot…",
      unreachable: "Nie można uzyskać dostępu do pulpitu w chmurze Bot. Amble sprawdza dalej.",
      running: "Pulpit w chmurze Bot jest uruchomiony.",
      notRunning: "Pulpit w chmurze jeszcze nie działa.",
      reason: {
        NO_ENTITLEMENT:
          "Twój plan nie obejmuje Amble Cloud komputerów. Bot nadal działa na tym komputerze.",
        WEB_ACCESS_OFF:
          "Włącz dostęp do Internetu na tym komputerze, aby udostępnić Bot pulpit w chmurze. Bot działa tutaj.",
        NO_CAPACITY:
          "Obecnie nie jest dostępna żadna pojemność chmury. Bot nadal działa na tym komputerze.",
        NO_RUNTIME:
          "Żadne środowisko wykonawcze w chmurze nie jest jeszcze dostępne. Bot nadal działa na tym komputerze.",
        REVOKED:
          "Dostęp do chmury został odwołany, więc pulpit został zatrzymany. Bot działa tutaj.",
        BACKEND_ERROR: "Nie można uruchomić pulpitu w chmurze. Spróbuj ponownie; Bot działa tutaj.",
      },
    },
    settings: {
      selectBot: "Najpierw wybierz Bot.",
      runningOn: "Działa na {{name}}",
      startChat: "Rozpocznij czat z tym Bot, aby wybrać jego komputer",
      useThisMac: "Zamiast tego użyj tego Maca",
      useThisMacNote: "Otwiera Pulpit zdalny i najpierw prosi o dostęp.",
      staleBinding:
        "Zapisany obszar roboczy znajduje się na innym komputerze. Wybierz jeden tutaj.",
      connected: "Komputer podłączony",
      unavailable: "Wybrany komputer jest niedostępny. Zapisany wybór zostanie zachowany.",
      refresh: "Odśwież źródła i obszary robocze",
      workspace: "Obszar roboczy: {{name}}",
      workspaceAuto: "Wybrany automatycznie z czatu tego Bot.",
      browser: "Przeglądarka: {{name}}",
      sourceMissing: "Zapisana przeglądarka jest niedostępna. Odśwież, aby sprawdzić ponownie.",
      chromiumDesktop: "Bots użyj wbudowanej przeglądarki Amble.",
      chromiumOther: "Bots potrzebuje aplikacji komputerowej Amble na tym komputerze.",
      hostBrowser: "Ta przeglądarka działa na komputerze.",
      openBrowser: "Otwórz przeglądarkę Amble na tym urządzeniu",
      filesTitle: "Pliki i terminale",
      chooseWorkspace: "Najpierw wybierz przestrzeń roboczą.",
      openFiles: "Otwórz wybrane pliki obszaru roboczego",
      listTerminals: "Wyświetl listę wybranych terminali obszaru roboczego",
      noTerminals: "Brak otwartych terminali.",
      history: "Otwórz historię rozmów",
      savedComputerUnavailable: "Zapisany komputer jest niedostępny",
      savedWorkspace: "Zapisany obszar roboczy — odśwież, aby zweryfikować",
      noWorkspace: "Nie wybrano obszaru roboczego",
      savedSource: "Zapisane źródło — odśwież, aby zweryfikować",
      noSource: "Nie wybrano źródła",
      saveRequired:
        "Nie udało się jeszcze zapisać zmian Bots, więc narzędzia komputerowe nie mogą otworzyć. Spróbuj ponownie za chwilę.",
      actionFailed:
        "Nie można zakończyć działania komputera. Przed ponowną próbą odśwież wybrany komputer i źródło. {{code}}",
      grantsUnsupported:
        "Ten komputer nie obsługuje Bot przeglądarek. Zaktualizuj go, aby móc korzystać z automatyzacji przeglądarki.",
    },
  },
  tr: {
    desktop: {
      title: "Bulut masaüstü",
      preview: "Canlı masaüstü önizlemesi",
      open: "Masaüstünü aç",
      unsupported:
        "Bu bilgisayar henüz Bots'ye bir bulut masaüstü sağlayamıyor. Amble'i güncelleyin.",
      offline:
        "Bilgisayar çevrimdışı. Bot'un masaüstünü başlatmak veya görüntülemek için yeniden bağlanın.",
      starting: "Bot bulut masaüstü başlatılıyor…",
      unreachable: "Bot'un bulut masaüstüne ulaşılamadı. Amble kontrol etmeye devam ediyor.",
      running: "Bot’un bulut masaüstü çalışıyor.",
      notRunning: "Bulut masaüstü henüz çalışmıyor.",
      reason: {
        NO_ENTITLEMENT:
          "Planınız Amble Cloud bilgisayarı içermiyor. Bot bu bilgisayarda çalışmaya devam ediyor.",
        WEB_ACCESS_OFF:
          "Bot cihazına bir bulut masaüstü kazandırmak için bu bilgisayarda Web Erişimini açın. Bot burada çalışmaya devam ediyor.",
        NO_CAPACITY:
          "Şu anda bulut kapasitesi mevcut değil. Bot bu bilgisayarda çalışmaya devam ediyor.",
        NO_RUNTIME:
          "Henüz bulut masaüstü çalışma zamanı mevcut değil. Bot bu bilgisayarda çalışmaya devam ediyor.",
        REVOKED:
          "Bulut erişimi iptal edildi, dolayısıyla masaüstü durduruldu. Bot burada çalışmaya devam ediyor.",
        BACKEND_ERROR:
          "Bulut masaüstü başlatılamadı. Tekrar deneyin; Bot burada çalışmaya devam ediyor.",
      },
    },
    settings: {
      selectBot: "Önce bir Bot seçin.",
      runningOn: "{{name}} üzerinde çalışıyor",
      startChat: "Bilgisayarını seçmek için bu Bot ile sohbet başlatın",
      useThisMac: "Bunun yerine bu Mac'i kullanın",
      useThisMacNote: "Uzak Masaüstü'nü açar ve önce erişim ister.",
      staleBinding: "Kaydedilen çalışma alanı başka bir bilgisayarda. Buradan birini seçin.",
      connected: "Bilgisayar bağlı",
      unavailable: "Seçilen bilgisayar kullanılamıyor. Kaydedilen seçimi korunur.",
      refresh: "Kaynakları ve çalışma alanlarını yenileyin",
      workspace: "Çalışma alanı: {{name}}",
      workspaceAuto: "Bu Bot'un sohbetinden otomatik olarak seçildi",
      browser: "Tarayıcı: {{name}}",
      sourceMissing: "Kayıtlı tarayıcı kullanılamıyor. Tekrar kontrol etmek için yenileyin.",
      chromiumDesktop: "Bots, Amble'nin yerleşik tarayıcısını kullanır.",
      chromiumOther: "Bots bu bilgisayarda Amble masaüstü uygulamasına ihtiyaç duyuyor.",
      hostBrowser: "Bu tarayıcı bilgisayarda çalışır.",
      openBrowser: "Bu cihazda Amble tarayıcıyı aç",
      filesTitle: "Dosyalar ve terminaller",
      chooseWorkspace: "Önce bir çalışma alanı seçin.",
      openFiles: "Seçilen çalışma alanı dosyalarını aç",
      listTerminals: "Seçilen çalışma alanı terminallerini listele",
      noTerminals: "Açık terminal yok.",
      history: "Konuşma geçmişini aç",
      savedComputerUnavailable: "Kayıtlı bilgisayar kullanılamıyor",
      savedWorkspace: "Kaydedilen çalışma alanı — doğrulamak için yenileyin",
      noWorkspace: "Çalışma alanı seçilmedi",
      savedSource: "Kaydedilen kaynak — doğrulamak için yenileyin",
      noSource: "Kaynak seçilmedi",
      saveRequired:
        "Bots değişiklikleriniz henüz kaydedilemediğinden bilgisayar araçları açılamıyor. Birazdan tekrar deneyin.",
      actionFailed:
        "Bilgisayar işlemi tamamlanamadı. Yeniden denemeden önce seçilen bilgisayarı ve kaynağı yenileyin. {{code}}",
      grantsUnsupported:
        "Bu bilgisayar Bot tarayıcı yetkilerini desteklemiyor. Tarayıcı otomasyonunu kullanmak için güncelleyin.",
    },
  },
  "zh-TW": {
    desktop: {
      title: "雲端桌面",
      preview: "即時桌面預覽",
      open: "開啟桌面",
      unsupported: "該計算機尚無法提供Bots雲端桌面。更新Amble。",
      offline: "電腦離線。重新連線以啟動或檢視 Bot 的桌面。",
      starting: "正在啟動Bot的雲端桌面...",
      unreachable: "無法存取Bot的雲端桌面。 Amble不斷檢查。",
      running: "Bot的雲端桌面正在運作。",
      notRunning: "雲端桌面尚未運作。",
      reason: {
        NO_ENTITLEMENT: "您的計劃不包括 Amble Cloud 台計算機。 Bot 在此電腦上繼續運作。",
        WEB_ACCESS_OFF: "在此電腦上開啟 Web 訪問，為 Bot 提供雲端桌面。 Bot 繼續在這裡運行。",
        NO_CAPACITY: "目前沒有可用的雲端容量。 Bot 在此電腦上繼續運作。",
        NO_RUNTIME: "尚無可用的雲端桌面運行時。 Bot 在此電腦上繼續運作。",
        REVOKED: "雲端存取被撤銷，因此桌面已停止。 Bot 繼續在這裡運行。",
        BACKEND_ERROR: "雲端桌面無法啟動。再試一次； Bot 繼續在這裡運行。",
      },
    },
    settings: {
      selectBot: "首先選擇Bot。",
      runningOn: "正在 {{name}} 上運行",
      startChat: "與此 Bot 開始聊天以選擇其計算機",
      useThisMac: "改用這台 Mac",
      useThisMacNote: "打開遠端桌面並首先請求存取。",
      staleBinding: "保存的工作區位於另一台電腦上。在這裡選擇一個。",
      connected: "電腦已連線",
      unavailable: "所選計算機不可用。其保存的選擇將被保留。",
      refresh: "刷新來源和工作區",
      workspace: "工作區：{{name}}",
      workspaceAuto: "從此 Bot 的聊天中自動選擇",
      browser: "瀏覽器：{{name}}",
      sourceMissing: "已儲存的瀏覽器不可用。刷新一下再檢查一下。",
      chromiumDesktop: "Bots使用Amble的內建瀏覽器。",
      chromiumOther: "Bots 需要此電腦上的 Amble 桌面應用程式。",
      hostBrowser: "該瀏覽器在計算機上運行。",
      openBrowser: "在此裝置上開啟 Amble 瀏覽器",
      filesTitle: "文件和終端",
      chooseWorkspace: "首先選擇一個工作空間。",
      openFiles: "開啟選定的工作區文件",
      listTerminals: "列出選定的工作區終端",
      noTerminals: "沒有開放的終端。",
      history: "開啟對話歷史記錄",
      savedComputerUnavailable: "保存的計算機不可用",
      savedWorkspace: "已儲存的工作區 — 重新整理以驗證",
      noWorkspace: "未選擇工作區",
      savedSource: "儲存的來源 - 刷新以驗證",
      noSource: "未選擇來源",
      saveRequired: "尚無法儲存您的 Bots 更改，因此電腦工具無法開啟。稍後再試一次。",
      actionFailed: "計算機操作無法完成。在重試之前刷新所選的計算機和來源。 {{code}}",
      grantsUnsupported: "此計算機不支援 Bot 瀏覽器授權。更新它以使用瀏覽器自動化。",
    },
  },
} as const;
