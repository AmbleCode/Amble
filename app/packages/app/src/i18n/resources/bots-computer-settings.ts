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
} as const;
