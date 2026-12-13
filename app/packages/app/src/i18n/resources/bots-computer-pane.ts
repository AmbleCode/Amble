import { botsComputerLiveResources } from "./bots-computer-live";
import { botsComputerSettingsResources } from "./bots-computer-settings";

/**
 * The Bot's Computer pane (Screen and Terminal tabs, control status, Activity), for every
 * supported locale. `{{name}}` is the computer's name, `{{count}}` a row count and `{{code}}` a
 * command's exit code. Bot stays "Bot" in every language; page addresses, commands and file paths
 * are shown as they are and are never translated.
 */
const botsComputerPaneBase = {
  en: {
    title: "Computer",
    close: "Close computer view",
    tabs: { screen: "Screen", terminal: "Terminal" },
    noBrowser: "This Bot has no browser open yet.",
    chip: "Bot: {{name}}",
    reconnecting: "Reconnecting",
    status: {
      noChat: "No chat yet",
      offline: "Computer offline",
      unsupported: "Live screen unavailable",
      loading: "Loading the screen…",
      denied: "Screen access denied",
      noGrant: "Browser access is off",
      failed: "The screen did not load",
      botHasControl: "The Bot has control.",
      help: "The Bot needs you.",
      transitioning: "Finishing the current action…",
      handingBack: "Handing back…",
      youHaveControl: "You have control.",
      otherHasControl: "Another device has control.",
      recovery: "Check the page before the Bot continues.",
      interrupted: "Control ended.",
    },
    detail: {
      noChat: "Start a chat with this Bot and its screen appears here.",
      offline:
        "{{name}} is offline. The Bot’s screen returns when it reconnects.",
      unsupported:
        "This computer does not offer a live screen. Update Amble on it to watch and take control.",
      unsupportedLocal:
        "This computer has not reported its browser yet. Close and reopen Amble to bring the live screen back. You can still use the Bot’s browser tab here.",
      denied:
        "Only an owner of this computer can watch or control the Bot’s screen.",
      noGrant:
        "The Bot has no browser access on this computer. Allow it in the Bot’s computer settings.",
      failed: "Nothing changed. Check the computer’s connection and try again.",
      screenshots:
        "You are viewing screenshots. Taking control pauses the Bot while you work in the browser tab.",
      helpDefault: "Take control to help, then hand back.",
      youPaused: "The Bot is paused until you hand back.",
      youTab: "Work in the browser tab, then hand back. The Bot is paused.",
      otherPaused: "The Bot is paused. Any owner can hand control back.",
      recovery:
        "A person used the page, so the Bot needs you to confirm it is in a safe state.",
      interrupted: "The Bot’s request ended before you took control.",
    },
    action: {
      take: "Take control",
      release: "Hand back",
      check: "I checked the page",
      retry: "Try again",
      settings: "Open Bot computer settings",
    },
    activity: {
      title: "Activity",
      empty:
        "Nothing yet. Commands the Bot runs and files it reads appear here.",
      emptyNoChat:
        "Nothing yet. Start a chat and the Bot’s actions appear here.",
      showAll: "Show all {{count}}",
      showFewer: "Show fewer",
      exit: "Exit {{code}}",
      state: {
        running: "Running",
        done: "Done",
        failed: "Failed",
        stopped: "Stopped",
      },
      label: {
        openPage: "Open page",
        readPage: "Read page",
        screenshot: "Take screenshot",
        click: "Click in page",
        type: "Type in page",
        scroll: "Scroll page",
        otherBrowser: "Use browser",
        askHelp: "Ask for your help",
        command: "Run command",
        file: "Read file",
      },
    },
    terminal: {
      status: {
        loading: "Loading the terminal…",
        none: "No terminal yet",
        listFailed: "The terminal did not load",
        checking: "Checking who has control…",
        controlFailed: "Who has control did not load",
        noControl: "Taking control is unavailable",
        denied: "Terminal access denied",
        recovery: "Check the terminal before the Bot continues.",
      },
      detail: {
        noChat: "Start a chat with this Bot and its terminal appears here.",
        offline:
          "{{name}} is offline. The Bot’s terminal returns when it reconnects.",
        none: "The Bot has not opened a terminal. The commands it runs still appear under Activity.",
        noControl:
          "This computer does not offer control. You can watch the terminal; update Amble on it to take control.",
        noGrant:
          "Taking control needs the Bot’s browser access, which is off. Allow it in the Bot’s computer settings.",
        denied:
          "Only an owner of this computer can watch or control the Bot’s terminal.",
        botHas:
          "You are watching. Take control to type; the Bot waits until you hand back.",
        youHave:
          "Click the terminal and type. The Bot cannot type or use its browser until you hand back.",
        recovery:
          "A person used the computer, so the Bot needs you to confirm the terminal is in a safe state.",
      },
      action: { check: "I checked the terminal" },
      label: "The Bot’s terminal",
    },
  },
  es: {
    title: "Ordenador",
    close: "Cerrar la vista del ordenador",
    tabs: { screen: "Pantalla", terminal: "Terminal" },
    noBrowser: "Este Bot aún no tiene ningún navegador abierto.",
    chip: "Bot: {{name}}",
    reconnecting: "Reconectando",
    status: {
      noChat: "Aún no hay chat",
      offline: "Ordenador sin conexión",
      unsupported: "Pantalla en vivo no disponible",
      loading: "Cargando la pantalla…",
      denied: "Acceso a la pantalla denegado",
      noGrant: "El acceso al navegador está desactivado",
      failed: "La pantalla no se cargó",
      botHasControl: "El Bot tiene el control.",
      help: "El Bot te necesita.",
      transitioning: "Terminando la acción actual…",
      handingBack: "Devolviendo el control…",
      youHaveControl: "Tienes el control.",
      otherHasControl: "Otro dispositivo tiene el control.",
      recovery: "Revisa la página antes de que el Bot continúe.",
      interrupted: "El control terminó.",
    },
    detail: {
      noChat: "Inicia un chat con este Bot y su pantalla aparecerá aquí.",
      offline:
        "{{name}} no tiene conexión. La pantalla del Bot vuelve cuando se reconecte.",
      unsupported:
        "Este ordenador no ofrece pantalla en vivo. Actualiza Amble en él para ver y tomar el control.",
      unsupportedLocal:
        "Este ordenador aún no ha informado de su navegador. Cierra y vuelve a abrir Amble para recuperar la pantalla en vivo. Aún puedes usar aquí la pestaña del navegador del Bot.",
      denied:
        "Solo un propietario de este ordenador puede ver o controlar la pantalla del Bot.",
      noGrant:
        "El Bot no tiene acceso al navegador en este ordenador. Permítelo en los ajustes del ordenador del Bot.",
      failed:
        "No cambió nada. Comprueba la conexión del ordenador e inténtalo de nuevo.",
      screenshots:
        "Estás viendo capturas de pantalla. Al tomar el control, el Bot se pausa mientras trabajas en la pestaña del navegador.",
      helpDefault: "Toma el control para ayudar y luego devuélvelo.",
      youPaused: "El Bot está en pausa hasta que devuelvas el control.",
      youTab:
        "Trabaja en la pestaña del navegador y luego devuelve el control. El Bot está en pausa.",
      otherPaused:
        "El Bot está en pausa. Cualquier propietario puede devolver el control.",
      recovery:
        "Una persona usó la página, así que el Bot necesita que confirmes que está en un estado seguro.",
      interrupted:
        "La solicitud del Bot terminó antes de que tomaras el control.",
    },
    action: {
      take: "Tomar el control",
      release: "Devolver el control",
      check: "He revisado la página",
      retry: "Reintentar",
      settings: "Abrir los ajustes del ordenador del Bot",
    },
    activity: {
      title: "Actividad",
      empty:
        "Aún no hay nada. Aquí aparecen los comandos que ejecuta el Bot y los archivos que lee.",
      emptyNoChat:
        "Aún no hay nada. Inicia un chat y las acciones del Bot aparecerán aquí.",
      showAll: "Mostrar las {{count}}",
      showFewer: "Mostrar menos",
      exit: "Código {{code}}",
      state: {
        running: "En curso",
        done: "Hecho",
        failed: "Falló",
        stopped: "Detenido",
      },
      label: {
        openPage: "Abrir página",
        readPage: "Leer página",
        screenshot: "Capturar pantalla",
        click: "Hacer clic en la página",
        type: "Escribir en la página",
        scroll: "Desplazar la página",
        otherBrowser: "Usar el navegador",
        askHelp: "Pedirte ayuda",
        command: "Ejecutar comando",
        file: "Leer archivo",
      },
    },
    terminal: {
      status: {
        loading: "Cargando el terminal…",
        none: "Aún no hay terminal",
        listFailed: "El terminal no se cargó",
        checking: "Comprobando quién tiene el control…",
        controlFailed: "No se cargó quién tiene el control",
        noControl: "Tomar el control no está disponible",
        denied: "Acceso al terminal denegado",
        recovery: "Revisa el terminal antes de que el Bot continúe.",
      },
      detail: {
        noChat: "Inicia un chat con este Bot y su terminal aparecerá aquí.",
        offline:
          "{{name}} no tiene conexión. El terminal del Bot vuelve cuando se reconecte.",
        none: "El Bot no ha abierto ningún terminal. Los comandos que ejecuta siguen apareciendo en Actividad.",
        noControl:
          "Este ordenador no ofrece control. Puedes ver el terminal; actualiza Amble en él para tomar el control.",
        noGrant:
          "Tomar el control requiere el acceso al navegador del Bot, que está desactivado. Permítelo en los ajustes del ordenador del Bot.",
        denied:
          "Solo un propietario de este ordenador puede ver o controlar el terminal del Bot.",
        botHas:
          "Estás viendo. Toma el control para escribir; el Bot espera hasta que lo devuelvas.",
        youHave:
          "Haz clic en el terminal y escribe. El Bot no puede escribir ni usar su navegador hasta que devuelvas el control.",
        recovery:
          "Una persona usó el ordenador, así que el Bot necesita que confirmes que el terminal está en un estado seguro.",
      },
      action: { check: "He revisado el terminal" },
      label: "El terminal del Bot",
    },
  },
  fr: {
    title: "Ordinateur",
    close: "Fermer la vue de l’ordinateur",
    tabs: { screen: "Écran", terminal: "Terminal" },
    noBrowser: "Ce Bot n’a pas encore de navigateur ouvert.",
    chip: "Bot : {{name}}",
    reconnecting: "Reconnexion",
    status: {
      noChat: "Pas encore de conversation",
      offline: "Ordinateur hors ligne",
      unsupported: "Écran en direct indisponible",
      loading: "Chargement de l’écran…",
      denied: "Accès à l’écran refusé",
      noGrant: "L’accès au navigateur est désactivé",
      failed: "L’écran ne s’est pas chargé",
      botHasControl: "Le Bot a le contrôle.",
      help: "Le Bot a besoin de vous.",
      transitioning: "Fin de l’action en cours…",
      handingBack: "Restitution du contrôle…",
      youHaveControl: "Vous avez le contrôle.",
      otherHasControl: "Un autre appareil a le contrôle.",
      recovery: "Vérifiez la page avant que le Bot ne continue.",
      interrupted: "Le contrôle est terminé.",
    },
    detail: {
      noChat:
        "Lancez une conversation avec ce Bot et son écran apparaîtra ici.",
      offline:
        "{{name}} est hors ligne. L’écran du Bot revient à sa reconnexion.",
      unsupported:
        "Cet ordinateur ne propose pas d’écran en direct. Mettez Amble à jour dessus pour regarder et prendre le contrôle.",
      unsupportedLocal:
        "Cet ordinateur n’a pas encore signalé son navigateur. Fermez puis rouvrez Amble pour retrouver l’écran en direct. Vous pouvez toujours utiliser ici l’onglet du navigateur du Bot.",
      denied:
        "Seul un propriétaire de cet ordinateur peut regarder ou contrôler l’écran du Bot.",
      noGrant:
        "Le Bot n’a pas accès au navigateur sur cet ordinateur. Autorisez-le dans les réglages de l’ordinateur du Bot.",
      failed:
        "Rien n’a changé. Vérifiez la connexion de l’ordinateur et réessayez.",
      screenshots:
        "Vous voyez des captures d’écran. Prendre le contrôle met le Bot en pause pendant que vous travaillez dans l’onglet du navigateur.",
      helpDefault: "Prenez le contrôle pour aider, puis rendez-le.",
      youPaused: "Le Bot est en pause jusqu’à ce que vous rendiez le contrôle.",
      youTab:
        "Travaillez dans l’onglet du navigateur, puis rendez le contrôle. Le Bot est en pause.",
      otherPaused:
        "Le Bot est en pause. Tout propriétaire peut rendre le contrôle.",
      recovery:
        "Une personne a utilisé la page : le Bot a besoin que vous confirmiez qu’elle est dans un état sûr.",
      interrupted:
        "La demande du Bot s’est terminée avant que vous preniez le contrôle.",
    },
    action: {
      take: "Prendre le contrôle",
      release: "Rendre le contrôle",
      check: "J’ai vérifié la page",
      retry: "Réessayer",
      settings: "Ouvrir les réglages de l’ordinateur du Bot",
    },
    activity: {
      title: "Activité",
      empty:
        "Rien pour l’instant. Les commandes que le Bot exécute et les fichiers qu’il lit apparaissent ici.",
      emptyNoChat:
        "Rien pour l’instant. Lancez une conversation et les actions du Bot apparaîtront ici.",
      showAll: "Tout afficher ({{count}})",
      showFewer: "Afficher moins",
      exit: "Code {{code}}",
      state: {
        running: "En cours",
        done: "Terminé",
        failed: "Échec",
        stopped: "Arrêté",
      },
      label: {
        openPage: "Ouvrir une page",
        readPage: "Lire la page",
        screenshot: "Capturer l’écran",
        click: "Cliquer dans la page",
        type: "Saisir dans la page",
        scroll: "Faire défiler la page",
        otherBrowser: "Utiliser le navigateur",
        askHelp: "Demander votre aide",
        command: "Exécuter une commande",
        file: "Lire un fichier",
      },
    },
    terminal: {
      status: {
        loading: "Chargement du terminal…",
        none: "Pas encore de terminal",
        listFailed: "Le terminal ne s’est pas chargé",
        checking: "Vérification de qui a le contrôle…",
        controlFailed: "Qui a le contrôle n’a pas pu être chargé",
        noControl: "La prise de contrôle n’est pas disponible",
        denied: "Accès au terminal refusé",
        recovery: "Vérifiez le terminal avant que le Bot continue.",
      },
      detail: {
        noChat:
          "Démarrez une discussion avec ce Bot et son terminal apparaîtra ici.",
        offline:
          "{{name}} est hors ligne. Le terminal du Bot revient à sa reconnexion.",
        none: "Le Bot n’a pas ouvert de terminal. Les commandes qu’il exécute apparaissent toujours dans Activité.",
        noControl:
          "Cet ordinateur n’offre pas le contrôle. Vous pouvez regarder le terminal ; mettez Amble à jour dessus pour reprendre le contrôle.",
        noGrant:
          "Reprendre le contrôle nécessite l’accès au navigateur du Bot, qui est désactivé. Autorisez-le dans les réglages de l’ordinateur du Bot.",
        denied:
          "Seul un propriétaire de cet ordinateur peut regarder ou contrôler le terminal du Bot.",
        botHas:
          "Vous regardez. Reprenez le contrôle pour taper ; le Bot attend que vous le rendiez.",
        youHave:
          "Cliquez dans le terminal et tapez. Le Bot ne peut ni taper ni utiliser son navigateur tant que vous ne rendez pas le contrôle.",
        recovery:
          "Une personne a utilisé l’ordinateur, donc le Bot a besoin que vous confirmiez que le terminal est dans un état sûr.",
      },
      action: { check: "J’ai vérifié le terminal" },
      label: "Le terminal du Bot",
    },
  },
  ar: {
    title: "الكمبيوتر",
    close: "إغلاق عرض الكمبيوتر",
    tabs: { screen: "الشاشة", terminal: "الطرفية" },
    noBrowser: "لا يوجد متصفح مفتوح لهذا الروبوت بعد.",
    chip: "Bot: {{name}}",
    reconnecting: "جارٍ إعادة الاتصال",
    status: {
      noChat: "لا توجد محادثة بعد",
      offline: "الكمبيوتر غير متصل",
      unsupported: "الشاشة المباشرة غير متاحة",
      loading: "جارٍ تحميل الشاشة…",
      denied: "تم رفض الوصول إلى الشاشة",
      noGrant: "الوصول إلى المتصفح متوقف",
      failed: "تعذّر تحميل الشاشة",
      botHasControl: "Bot يتحكم الآن.",
      help: "Bot يحتاج إليك.",
      transitioning: "جارٍ إنهاء الإجراء الحالي…",
      handingBack: "جارٍ إعادة التحكم…",
      youHaveControl: "أنت تتحكم الآن.",
      otherHasControl: "جهاز آخر يتحكم الآن.",
      recovery: "تحقق من الصفحة قبل أن يواصل Bot.",
      interrupted: "انتهى التحكم.",
    },
    detail: {
      noChat: "ابدأ محادثة مع هذا Bot وستظهر شاشته هنا.",
      offline: "{{name}} غير متصل. تعود شاشة Bot عند إعادة الاتصال.",
      unsupported:
        "لا يوفّر هذا الكمبيوتر شاشة مباشرة. حدّث Amble عليه لتتمكن من المشاهدة والتحكم.",
      unsupportedLocal:
        "لم يبلّغ هذا الكمبيوتر عن متصفحه بعد. أغلق Amble ثم افتحه من جديد لاستعادة الشاشة المباشرة. لا يزال بإمكانك استخدام علامة تبويب متصفح Bot هنا.",
      denied: "وحده مالك هذا الكمبيوتر يستطيع مشاهدة شاشة Bot أو التحكم بها.",
      noGrant:
        "ليس لدى Bot وصول إلى المتصفح على هذا الكمبيوتر. اسمح به من إعدادات كمبيوتر Bot.",
      failed: "لم يتغير شيء. تحقق من اتصال الكمبيوتر ثم حاول مرة أخرى.",
      screenshots:
        "تشاهد لقطات شاشة. عند تولّي التحكم يتوقف Bot مؤقتًا بينما تعمل في علامة تبويب المتصفح.",
      helpDefault: "تولَّ التحكم للمساعدة ثم أعده.",
      youPaused: "Bot متوقف مؤقتًا حتى تعيد التحكم.",
      youTab: "اعمل في علامة تبويب المتصفح ثم أعد التحكم. Bot متوقف مؤقتًا.",
      otherPaused: "Bot متوقف مؤقتًا. يمكن لأي مالك إعادة التحكم.",
      recovery:
        "استخدم شخص الصفحة، لذا يحتاج Bot إلى تأكيدك أنها في حالة آمنة.",
      interrupted: "انتهى طلب Bot قبل أن تتولى التحكم.",
    },
    action: {
      take: "تولّي التحكم",
      release: "إعادة التحكم",
      check: "تحققت من الصفحة",
      retry: "حاول مرة أخرى",
      settings: "فتح إعدادات كمبيوتر Bot",
    },
    activity: {
      title: "النشاط",
      empty:
        "لا شيء بعد. تظهر هنا الأوامر التي ينفذها Bot والملفات التي يقرؤها.",
      emptyNoChat: "لا شيء بعد. ابدأ محادثة وستظهر إجراءات Bot هنا.",
      showAll: "عرض الكل ({{count}})",
      showFewer: "عرض أقل",
      exit: "الرمز {{code}}",
      state: {
        running: "قيد التشغيل",
        done: "تم",
        failed: "فشل",
        stopped: "تم الإيقاف",
      },
      label: {
        openPage: "فتح صفحة",
        readPage: "قراءة الصفحة",
        screenshot: "التقاط الشاشة",
        click: "النقر في الصفحة",
        type: "الكتابة في الصفحة",
        scroll: "تمرير الصفحة",
        otherBrowser: "استخدام المتصفح",
        askHelp: "طلب مساعدتك",
        command: "تشغيل أمر",
        file: "قراءة ملف",
      },
    },
    terminal: {
      status: {
        loading: "جارٍ تحميل الطرفية…",
        none: "لا توجد طرفية بعد",
        listFailed: "تعذّر تحميل الطرفية",
        checking: "جارٍ التحقق ممن يملك التحكم…",
        controlFailed: "تعذّر تحميل من يملك التحكم",
        noControl: "تولّي التحكم غير متاح",
        denied: "تم رفض الوصول إلى الطرفية",
        recovery: "تحقّق من الطرفية قبل أن يواصل Bot عمله.",
      },
      detail: {
        noChat: "ابدأ محادثة مع Bot هذا وستظهر طرفيته هنا.",
        offline: "{{name}} غير متصل. تعود طرفية Bot عند إعادة الاتصال.",
        none: "لم يفتح Bot أي طرفية. تظل الأوامر التي ينفذها تظهر ضمن النشاط.",
        noControl:
          "لا يوفّر هذا الكمبيوتر التحكم. يمكنك مشاهدة الطرفية؛ حدّث Amble عليه لتولّي التحكم.",
        noGrant:
          "يتطلب تولّي التحكم وصول Bot إلى المتصفح، وهو معطّل. اسمح به في إعدادات كمبيوتر Bot.",
        denied: "يمكن لمالك هذا الكمبيوتر فقط مشاهدة طرفية Bot أو التحكم فيها.",
        botHas: "أنت تشاهد. تولَّ التحكم لتكتب؛ ينتظر Bot حتى تعيد التحكم إليه.",
        youHave:
          "انقر على الطرفية واكتب. لا يستطيع Bot الكتابة أو استخدام متصفحه حتى تعيد التحكم.",
        recovery:
          "استخدم شخص ما الكمبيوتر، لذا يحتاج Bot إلى تأكيدك أن الطرفية في حالة آمنة.",
      },
      action: { check: "تحققت من الطرفية" },
      label: "طرفية Bot",
    },
  },
  ja: {
    title: "コンピューター",
    close: "コンピューター表示を閉じる",
    tabs: { screen: "画面", terminal: "ターミナル" },
    noBrowser: "このBotにはまだブラウザが開かれていません。",
    chip: "Bot：{{name}}",
    reconnecting: "再接続中",
    status: {
      noChat: "チャットはまだありません",
      offline: "コンピューターはオフラインです",
      unsupported: "ライブ画面を利用できません",
      loading: "画面を読み込み中…",
      denied: "画面へのアクセスが拒否されました",
      noGrant: "ブラウザーへのアクセスがオフです",
      failed: "画面を読み込めませんでした",
      botHasControl: "Bot が操作しています。",
      help: "Bot があなたを必要としています。",
      transitioning: "現在の操作を終えています…",
      handingBack: "操作を戻しています…",
      youHaveControl: "あなたが操作しています。",
      otherHasControl: "別のデバイスが操作しています。",
      recovery: "Bot が続ける前にページを確認してください。",
      interrupted: "操作が終了しました。",
    },
    detail: {
      noChat: "この Bot とチャットを始めると、画面がここに表示されます。",
      offline: "{{name}} はオフラインです。再接続すると Bot の画面が戻ります。",
      unsupported:
        "このコンピューターにはライブ画面がありません。見たり操作したりするには、Amble を更新してください。",
      unsupportedLocal:
        "このコンピューターはまだブラウザーを報告していません。Amble を閉じて開き直すとライブ画面が戻ります。Bot のブラウザータブはここで引き続き使えます。",
      denied:
        "Bot の画面を見たり操作したりできるのは、このコンピューターのオーナーだけです。",
      noGrant:
        "この Bot はこのコンピューターでブラウザーにアクセスできません。Bot のコンピューター設定で許可してください。",
      failed:
        "何も変更されていません。コンピューターの接続を確認して、もう一度お試しください。",
      screenshots:
        "スクリーンショットを表示しています。操作を引き継ぐと、ブラウザータブで作業する間 Bot は一時停止します。",
      helpDefault: "操作を引き継いで手伝い、終わったら戻してください。",
      youPaused: "操作を戻すまで Bot は一時停止します。",
      youTab:
        "ブラウザータブで作業してから操作を戻してください。Bot は一時停止中です。",
      otherPaused: "Bot は一時停止中です。どのオーナーでも操作を戻せます。",
      recovery:
        "誰かがページを操作したため、安全な状態か Bot があなたの確認を必要としています。",
      interrupted: "操作を引き継ぐ前に Bot のリクエストが終了しました。",
    },
    action: {
      take: "操作を引き継ぐ",
      release: "操作を戻す",
      check: "ページを確認しました",
      retry: "もう一度試す",
      settings: "Bot のコンピューター設定を開く",
    },
    activity: {
      title: "アクティビティ",
      empty:
        "まだありません。Bot が実行したコマンドや読み取ったファイルがここに表示されます。",
      emptyNoChat:
        "まだありません。チャットを始めると Bot の操作がここに表示されます。",
      showAll: "すべて表示（{{count}}）",
      showFewer: "表示を減らす",
      exit: "終了コード {{code}}",
      state: {
        running: "実行中",
        done: "完了",
        failed: "失敗",
        stopped: "停止",
      },
      label: {
        openPage: "ページを開く",
        readPage: "ページを読む",
        screenshot: "スクリーンショットを撮る",
        click: "ページ内をクリック",
        type: "ページに入力",
        scroll: "ページをスクロール",
        otherBrowser: "ブラウザーを使う",
        askHelp: "あなたに助けを求める",
        command: "コマンドを実行",
        file: "ファイルを読む",
      },
    },
    terminal: {
      status: {
        loading: "ターミナルを読み込み中…",
        none: "ターミナルはまだありません",
        listFailed: "ターミナルを読み込めませんでした",
        checking: "誰が操作しているか確認中…",
        controlFailed: "操作の状態を読み込めませんでした",
        noControl: "操作を引き継げません",
        denied: "ターミナルへのアクセスが拒否されました",
        recovery: "Bot が続ける前にターミナルを確認してください。",
      },
      detail: {
        noChat:
          "この Bot とチャットを始めると、ターミナルがここに表示されます。",
        offline:
          "{{name}} はオフラインです。再接続すると Bot のターミナルが戻ります。",
        none: "Bot はまだターミナルを開いていません。実行したコマンドはアクティビティに表示されます。",
        noControl:
          "このコンピューターは操作の引き継ぎに対応していません。ターミナルは見られます。引き継ぐには Amble を更新してください。",
        noGrant:
          "操作を引き継ぐには Bot のブラウザーアクセスが必要ですが、現在オフです。Bot のコンピューター設定で許可してください。",
        denied:
          "Bot のターミナルを見たり操作したりできるのは、このコンピューターの所有者だけです。",
        botHas:
          "閲覧中です。入力するには操作を引き継いでください。戻すまで Bot は待機します。",
        youHave:
          "ターミナルをクリックして入力してください。操作を戻すまで、Bot は入力もブラウザーの使用もできません。",
        recovery:
          "誰かがコンピューターを使用したため、ターミナルが安全な状態か確認が必要です。",
      },
      action: { check: "ターミナルを確認しました" },
      label: "Bot のターミナル",
    },
  },
  ko: {
    title: "컴퓨터",
    close: "컴퓨터 보기 닫기",
    tabs: { screen: "화면", terminal: "터미널" },
    noBrowser: "이 Bot에는 아직 열린 브라우저가 없습니다.",
    chip: "Bot: {{name}}",
    reconnecting: "다시 연결하는 중",
    status: {
      noChat: "아직 채팅이 없습니다",
      offline: "컴퓨터가 오프라인입니다",
      unsupported: "실시간 화면을 사용할 수 없습니다",
      loading: "화면을 불러오는 중…",
      denied: "화면 접근이 거부되었습니다",
      noGrant: "브라우저 접근이 꺼져 있습니다",
      failed: "화면을 불러오지 못했습니다",
      botHasControl: "Bot이 제어하고 있습니다.",
      help: "Bot이 도움을 요청합니다.",
      transitioning: "현재 작업을 마무리하는 중…",
      handingBack: "제어권을 돌려주는 중…",
      youHaveControl: "직접 제어하고 있습니다.",
      otherHasControl: "다른 기기가 제어하고 있습니다.",
      recovery: "Bot이 계속하기 전에 페이지를 확인하세요.",
      interrupted: "제어가 끝났습니다.",
    },
    detail: {
      noChat: "이 Bot과 채팅을 시작하면 화면이 여기에 표시됩니다.",
      offline:
        "{{name}}이(가) 오프라인입니다. 다시 연결되면 Bot의 화면이 돌아옵니다.",
      unsupported:
        "이 컴퓨터는 실시간 화면을 제공하지 않습니다. 보고 제어하려면 컴퓨터에서 Amble을 업데이트하세요.",
      unsupportedLocal:
        "이 컴퓨터가 아직 브라우저를 보고하지 않았습니다. Amble을 닫았다가 다시 열면 실시간 화면이 돌아옵니다. 여기서 Bot의 브라우저 탭은 계속 사용할 수 있습니다.",
      denied:
        "Bot의 화면을 보거나 제어할 수 있는 사람은 이 컴퓨터의 소유자뿐입니다.",
      noGrant:
        "이 Bot은 이 컴퓨터에서 브라우저에 접근할 수 없습니다. Bot의 컴퓨터 설정에서 허용하세요.",
      failed:
        "변경된 내용이 없습니다. 컴퓨터 연결을 확인한 후 다시 시도하세요.",
      screenshots:
        "스크린샷을 보고 있습니다. 제어권을 가져오면 브라우저 탭에서 작업하는 동안 Bot이 일시 중지됩니다.",
      helpDefault: "제어권을 가져와 도와준 다음 돌려주세요.",
      youPaused: "제어권을 돌려줄 때까지 Bot이 일시 중지됩니다.",
      youTab:
        "브라우저 탭에서 작업한 다음 제어권을 돌려주세요. Bot이 일시 중지되었습니다.",
      otherPaused:
        "Bot이 일시 중지되었습니다. 어떤 소유자든 제어권을 돌려줄 수 있습니다.",
      recovery:
        "누군가 페이지를 사용했으므로 Bot이 안전한 상태인지 확인해 주기를 기다립니다.",
      interrupted: "제어권을 가져오기 전에 Bot의 요청이 끝났습니다.",
    },
    action: {
      take: "제어권 가져오기",
      release: "제어권 돌려주기",
      check: "페이지를 확인했습니다",
      retry: "다시 시도",
      settings: "Bot의 컴퓨터 설정 열기",
    },
    activity: {
      title: "활동",
      empty:
        "아직 없습니다. Bot이 실행한 명령과 읽은 파일이 여기에 표시됩니다.",
      emptyNoChat:
        "아직 없습니다. 채팅을 시작하면 Bot의 작업이 여기에 표시됩니다.",
      showAll: "{{count}}개 모두 보기",
      showFewer: "줄여서 보기",
      exit: "종료 코드 {{code}}",
      state: {
        running: "실행 중",
        done: "완료",
        failed: "실패",
        stopped: "중지됨",
      },
      label: {
        openPage: "페이지 열기",
        readPage: "페이지 읽기",
        screenshot: "스크린샷 찍기",
        click: "페이지에서 클릭",
        type: "페이지에 입력",
        scroll: "페이지 스크롤",
        otherBrowser: "브라우저 사용",
        askHelp: "도움 요청",
        command: "명령 실행",
        file: "파일 읽기",
      },
    },
    terminal: {
      status: {
        loading: "터미널을 불러오는 중…",
        none: "아직 터미널이 없습니다",
        listFailed: "터미널을 불러오지 못했습니다",
        checking: "누가 제어하는지 확인하는 중…",
        controlFailed: "제어 상태를 불러오지 못했습니다",
        noControl: "제어권을 넘겨받을 수 없습니다",
        denied: "터미널 접근이 거부되었습니다",
        recovery: "Bot이 계속하기 전에 터미널을 확인하세요.",
      },
      detail: {
        noChat: "이 Bot과 채팅을 시작하면 터미널이 여기에 표시됩니다.",
        offline:
          "{{name}}이(가) 오프라인입니다. 다시 연결되면 Bot의 터미널이 돌아옵니다.",
        none: "Bot이 터미널을 열지 않았습니다. 실행하는 명령은 계속 활동에 표시됩니다.",
        noControl:
          "이 컴퓨터는 제어를 지원하지 않습니다. 터미널은 볼 수 있으며, 제어권을 받으려면 Amble을 업데이트하세요.",
        noGrant:
          "제어권을 넘겨받으려면 Bot의 브라우저 접근이 필요하지만 꺼져 있습니다. Bot의 컴퓨터 설정에서 허용하세요.",
        denied:
          "이 컴퓨터의 소유자만 Bot의 터미널을 보거나 제어할 수 있습니다.",
        botHas:
          "보는 중입니다. 입력하려면 제어권을 가져오세요. 돌려줄 때까지 Bot은 기다립니다.",
        youHave:
          "터미널을 클릭하고 입력하세요. 제어권을 돌려줄 때까지 Bot은 입력하거나 브라우저를 사용할 수 없습니다.",
        recovery:
          "누군가 컴퓨터를 사용했으므로, 터미널이 안전한 상태인지 확인해야 합니다.",
      },
      action: { check: "터미널을 확인했습니다" },
      label: "Bot의 터미널",
    },
  },
  "pt-BR": {
    title: "Computador",
    close: "Fechar a visualização do computador",
    tabs: { screen: "Tela", terminal: "Terminal" },
    noBrowser: "Este Bot ainda não tem nenhum navegador aberto.",
    chip: "Bot: {{name}}",
    reconnecting: "Reconectando",
    status: {
      noChat: "Ainda não há conversa",
      offline: "Computador offline",
      unsupported: "Tela ao vivo indisponível",
      loading: "Carregando a tela…",
      denied: "Acesso à tela negado",
      noGrant: "O acesso ao navegador está desativado",
      failed: "A tela não foi carregada",
      botHasControl: "O Bot está no controle.",
      help: "O Bot precisa de você.",
      transitioning: "Concluindo a ação atual…",
      handingBack: "Devolvendo o controle…",
      youHaveControl: "Você está no controle.",
      otherHasControl: "Outro dispositivo está no controle.",
      recovery: "Confira a página antes de o Bot continuar.",
      interrupted: "O controle terminou.",
    },
    detail: {
      noChat: "Inicie uma conversa com este Bot e a tela dele aparecerá aqui.",
      offline:
        "{{name}} está offline. A tela do Bot volta quando ele reconectar.",
      unsupported:
        "Este computador não oferece tela ao vivo. Atualize o Amble nele para ver e assumir o controle.",
      unsupportedLocal:
        "Este computador ainda não informou o navegador. Feche e abra o Amble de novo para trazer de volta a tela ao vivo. Você ainda pode usar aqui a aba do navegador do Bot.",
      denied:
        "Somente um proprietário deste computador pode ver ou controlar a tela do Bot.",
      noGrant:
        "O Bot não tem acesso ao navegador neste computador. Permita nas configurações do computador do Bot.",
      failed:
        "Nada mudou. Verifique a conexão do computador e tente novamente.",
      screenshots:
        "Você está vendo capturas de tela. Ao assumir o controle, o Bot pausa enquanto você trabalha na aba do navegador.",
      helpDefault: "Assuma o controle para ajudar e depois devolva.",
      youPaused: "O Bot fica pausado até você devolver o controle.",
      youTab:
        "Trabalhe na aba do navegador e depois devolva o controle. O Bot está pausado.",
      otherPaused:
        "O Bot está pausado. Qualquer proprietário pode devolver o controle.",
      recovery:
        "Uma pessoa usou a página, então o Bot precisa que você confirme que ela está em um estado seguro.",
      interrupted:
        "A solicitação do Bot terminou antes de você assumir o controle.",
    },
    action: {
      take: "Assumir o controle",
      release: "Devolver o controle",
      check: "Conferi a página",
      retry: "Tentar novamente",
      settings: "Abrir as configurações do computador do Bot",
    },
    activity: {
      title: "Atividade",
      empty:
        "Nada ainda. Os comandos que o Bot executa e os arquivos que ele lê aparecem aqui.",
      emptyNoChat:
        "Nada ainda. Inicie uma conversa e as ações do Bot aparecerão aqui.",
      showAll: "Mostrar todas ({{count}})",
      showFewer: "Mostrar menos",
      exit: "Código {{code}}",
      state: {
        running: "Em andamento",
        done: "Concluído",
        failed: "Falhou",
        stopped: "Parado",
      },
      label: {
        openPage: "Abrir página",
        readPage: "Ler página",
        screenshot: "Capturar tela",
        click: "Clicar na página",
        type: "Digitar na página",
        scroll: "Rolar a página",
        otherBrowser: "Usar o navegador",
        askHelp: "Pedir sua ajuda",
        command: "Executar comando",
        file: "Ler arquivo",
      },
    },
    terminal: {
      status: {
        loading: "Carregando o terminal…",
        none: "Ainda não há terminal",
        listFailed: "O terminal não carregou",
        checking: "Verificando quem tem o controle…",
        controlFailed: "Não foi possível carregar quem tem o controle",
        noControl: "Assumir o controle não está disponível",
        denied: "Acesso ao terminal negado",
        recovery: "Confira o terminal antes de o Bot continuar.",
      },
      detail: {
        noChat:
          "Inicie uma conversa com este Bot e o terminal dele aparece aqui.",
        offline:
          "{{name}} está offline. O terminal do Bot volta quando ele se reconectar.",
        none: "O Bot não abriu nenhum terminal. Os comandos que ele executa continuam aparecendo em Atividade.",
        noControl:
          "Este computador não oferece controle. Você pode ver o terminal; atualize o Amble nele para assumir o controle.",
        noGrant:
          "Assumir o controle exige o acesso do Bot ao navegador, que está desativado. Permita nas configurações do computador do Bot.",
        denied:
          "Somente um proprietário deste computador pode ver ou controlar o terminal do Bot.",
        botHas:
          "Você está apenas vendo. Assuma o controle para digitar; o Bot espera até você devolver.",
        youHave:
          "Clique no terminal e digite. O Bot não pode digitar nem usar o navegador até você devolver o controle.",
        recovery:
          "Uma pessoa usou o computador, então o Bot precisa que você confirme que o terminal está em um estado seguro.",
      },
      action: { check: "Conferi o terminal" },
      label: "O terminal do Bot",
    },
  },
  ru: {
    title: "Компьютер",
    close: "Закрыть окно компьютера",
    tabs: { screen: "Экран", terminal: "Терминал" },
    noBrowser: "У этого бота пока нет открытого браузера.",
    chip: "Bot: {{name}}",
    reconnecting: "Повторное подключение",
    status: {
      noChat: "Чата пока нет",
      offline: "Компьютер не в сети",
      unsupported: "Прямой экран недоступен",
      loading: "Загрузка экрана…",
      denied: "Доступ к экрану запрещён",
      noGrant: "Доступ к браузеру выключен",
      failed: "Экран не загрузился",
      botHasControl: "Управляет Bot.",
      help: "Bot нужна ваша помощь.",
      transitioning: "Завершается текущее действие…",
      handingBack: "Управление возвращается…",
      youHaveControl: "Управляете вы.",
      otherHasControl: "Управляет другое устройство.",
      recovery: "Проверьте страницу, прежде чем Bot продолжит.",
      interrupted: "Управление завершено.",
    },
    detail: {
      noChat: "Начните чат с этим Bot, и его экран появится здесь.",
      offline:
        "{{name}} не в сети. Экран Bot вернётся после повторного подключения.",
      unsupported:
        "Этот компьютер не предоставляет прямой экран. Обновите на нём Amble, чтобы смотреть и брать управление.",
      unsupportedLocal:
        "Этот компьютер ещё не сообщил о своём браузере. Закройте и снова откройте Amble, чтобы вернуть живой экран. Вкладку браузера Bot здесь по-прежнему можно использовать.",
      denied:
        "Смотреть экран Bot и управлять им может только владелец этого компьютера.",
      noGrant:
        "У Bot нет доступа к браузеру на этом компьютере. Разрешите его в настройках компьютера Bot.",
      failed:
        "Ничего не изменилось. Проверьте подключение компьютера и повторите попытку.",
      screenshots:
        "Вы видите снимки экрана. Когда вы берёте управление, Bot приостанавливается, пока вы работаете во вкладке браузера.",
      helpDefault: "Возьмите управление, чтобы помочь, затем верните его.",
      youPaused: "Bot приостановлен, пока вы не вернёте управление.",
      youTab:
        "Поработайте во вкладке браузера, затем верните управление. Bot приостановлен.",
      otherPaused:
        "Bot приостановлен. Любой владелец может вернуть управление.",
      recovery:
        "Страницей пользовался человек, поэтому Bot просит вас подтвердить, что она в безопасном состоянии.",
      interrupted: "Запрос Bot завершился до того, как вы взяли управление.",
    },
    action: {
      take: "Взять управление",
      release: "Вернуть управление",
      check: "Я проверил страницу",
      retry: "Повторить",
      settings: "Открыть настройки компьютера Bot",
    },
    activity: {
      title: "Действия",
      empty:
        "Пока ничего. Здесь появятся команды, которые выполняет Bot, и файлы, которые он читает.",
      emptyNoChat: "Пока ничего. Начните чат, и действия Bot появятся здесь.",
      showAll: "Показать все ({{count}})",
      showFewer: "Показать меньше",
      exit: "Код {{code}}",
      state: {
        running: "Выполняется",
        done: "Готово",
        failed: "Сбой",
        stopped: "Остановлено",
      },
      label: {
        openPage: "Открыть страницу",
        readPage: "Прочитать страницу",
        screenshot: "Сделать снимок экрана",
        click: "Нажать на странице",
        type: "Ввести на странице",
        scroll: "Прокрутить страницу",
        otherBrowser: "Использовать браузер",
        askHelp: "Попросить вашей помощи",
        command: "Выполнить команду",
        file: "Прочитать файл",
      },
    },
    terminal: {
      status: {
        loading: "Загрузка терминала…",
        none: "Терминала пока нет",
        listFailed: "Терминал не загрузился",
        checking: "Проверяем, у кого управление…",
        controlFailed: "Не удалось загрузить, у кого управление",
        noControl: "Взять управление нельзя",
        denied: "Доступ к терминалу запрещён",
        recovery: "Проверьте терминал, прежде чем Bot продолжит.",
      },
      detail: {
        noChat: "Начните чат с этим Bot, и его терминал появится здесь.",
        offline:
          "{{name}} не в сети. Терминал Bot вернётся после повторного подключения.",
        none: "Bot не открыл терминал. Выполняемые им команды по-прежнему появляются в разделе «Действия».",
        noControl:
          "Этот компьютер не поддерживает управление. Терминал можно смотреть; чтобы взять управление, обновите на нём Amble.",
        noGrant:
          "Чтобы взять управление, нужен доступ Bot к браузеру, но он выключен. Разрешите его в настройках компьютера Bot.",
        denied:
          "Смотреть терминал Bot и управлять им может только владелец этого компьютера.",
        botHas:
          "Вы только смотрите. Возьмите управление, чтобы печатать; Bot ждёт, пока вы его не вернёте.",
        youHave:
          "Щёлкните по терминалу и печатайте. Пока вы не вернёте управление, Bot не может печатать и пользоваться браузером.",
        recovery:
          "Компьютером пользовался человек, поэтому Bot просит подтвердить, что терминал в безопасном состоянии.",
      },
      action: { check: "Я проверил терминал" },
      label: "Терминал Bot",
    },
  },
  "zh-CN": {
    title: "电脑",
    close: "关闭电脑视图",
    tabs: { screen: "屏幕", terminal: "终端" },
    noBrowser: "此 Bot 尚未打开浏览器。",
    chip: "Bot：{{name}}",
    reconnecting: "正在重新连接",
    status: {
      noChat: "还没有聊天",
      offline: "电脑已离线",
      unsupported: "实时屏幕不可用",
      loading: "正在加载屏幕…",
      denied: "屏幕访问被拒绝",
      noGrant: "浏览器访问已关闭",
      failed: "屏幕未能加载",
      botHasControl: "由 Bot 控制。",
      help: "Bot 需要你。",
      transitioning: "正在完成当前操作…",
      handingBack: "正在交还控制…",
      youHaveControl: "由你控制。",
      otherHasControl: "另一台设备正在控制。",
      recovery: "请先检查页面，再让 Bot 继续。",
      interrupted: "控制已结束。",
    },
    detail: {
      noChat: "与此 Bot 开始聊天后，它的屏幕会显示在这里。",
      offline: "{{name}} 已离线。重新连接后会恢复 Bot 的屏幕。",
      unsupported:
        "这台电脑不提供实时屏幕。请在该电脑上更新 Amble，以便查看和接管控制。",
      unsupportedLocal:
        "这台电脑尚未报告其浏览器。关闭并重新打开 Amble 即可恢复实时屏幕。你仍可在这里使用 Bot 的浏览器标签页。",
      denied: "只有这台电脑的所有者可以查看或控制 Bot 的屏幕。",
      noGrant:
        "Bot 在这台电脑上没有浏览器访问权限。请在 Bot 的电脑设置中允许。",
      failed: "没有任何更改。请检查电脑的连接后重试。",
      screenshots:
        "你看到的是屏幕截图。接管控制后，你在浏览器标签页中操作时 Bot 会暂停。",
      helpDefault: "接管控制来帮忙，然后交还。",
      youPaused: "在你交还控制之前，Bot 会暂停。",
      youTab: "请在浏览器标签页中操作，然后交还控制。Bot 已暂停。",
      otherPaused: "Bot 已暂停。任何所有者都可以交还控制。",
      recovery: "有人使用过该页面，因此 Bot 需要你确认它处于安全状态。",
      interrupted: "Bot 的请求在你接管控制之前已结束。",
    },
    action: {
      take: "接管控制",
      release: "交还控制",
      check: "我已检查页面",
      retry: "重试",
      settings: "打开 Bot 的电脑设置",
    },
    activity: {
      title: "活动",
      empty: "暂无内容。Bot 运行的命令和读取的文件会显示在这里。",
      emptyNoChat: "暂无内容。开始聊天后，Bot 的操作会显示在这里。",
      showAll: "显示全部 {{count}} 项",
      showFewer: "收起",
      exit: "退出码 {{code}}",
      state: {
        running: "进行中",
        done: "完成",
        failed: "失败",
        stopped: "已停止",
      },
      label: {
        openPage: "打开页面",
        readPage: "读取页面",
        screenshot: "截取屏幕",
        click: "点击页面",
        type: "在页面中输入",
        scroll: "滚动页面",
        otherBrowser: "使用浏览器",
        askHelp: "请求你的帮助",
        command: "运行命令",
        file: "读取文件",
      },
    },
    terminal: {
      status: {
        loading: "正在加载终端…",
        none: "还没有终端",
        listFailed: "终端未能加载",
        checking: "正在确认谁拥有控制权…",
        controlFailed: "未能加载控制权状态",
        noControl: "无法接管控制",
        denied: "终端访问被拒绝",
        recovery: "请在 Bot 继续之前检查终端。",
      },
      detail: {
        noChat: "与此 Bot 开始聊天后，它的终端会显示在这里。",
        offline: "{{name}} 已离线。重新连接后会恢复 Bot 的终端。",
        none: "Bot 还没有打开终端。它运行的命令仍会显示在“活动”中。",
        noControl:
          "这台电脑不提供控制功能。你可以查看终端；在其上更新 Amble 后才能接管控制。",
        noGrant:
          "接管控制需要 Bot 的浏览器访问权限，但它已关闭。请在 Bot 的电脑设置中允许。",
        denied: "只有这台电脑的所有者才能查看或控制 Bot 的终端。",
        botHas: "你正在查看。接管控制后才能输入；在你交还之前 Bot 会等待。",
        youHave:
          "点击终端并输入。在你交还控制之前，Bot 无法输入，也无法使用它的浏览器。",
        recovery: "有人使用过这台电脑，因此 Bot 需要你确认终端处于安全状态。",
      },
      action: { check: "我已检查终端" },
      label: "Bot 的终端",
    },
  },
  uk: {
    title: "Комп’ютер",
    close: "Закрити вигляд комп’ютера",
    tabs: { screen: "Екран", terminal: "Термінал" },
    noBrowser: "У цього бота ще немає відкритого браузера.",
    chip: "Bot: {{name}}",
    reconnecting: "Повторне підключення",
    status: {
      noChat: "Чату ще немає",
      offline: "Комп’ютер не в мережі",
      unsupported: "Екран наживо недоступний",
      loading: "Завантаження екрана…",
      denied: "Доступ до екрана заборонено",
      noGrant: "Доступ до браузера вимкнено",
      failed: "Екран не завантажився",
      botHasControl: "Керує Bot.",
      help: "Bot потрібна ваша допомога.",
      transitioning: "Завершується поточна дія…",
      handingBack: "Керування повертається…",
      youHaveControl: "Керуєте ви.",
      otherHasControl: "Керує інший пристрій.",
      recovery: "Перевірте сторінку, перш ніж Bot продовжить.",
      interrupted: "Керування завершено.",
    },
    detail: {
      noChat: "Почніть чат із цим Bot, і його екран з’явиться тут.",
      offline:
        "{{name}} не в мережі. Екран Bot повернеться після повторного підключення.",
      unsupported:
        "Цей комп’ютер не надає екран наживо. Оновіть на ньому Amble, щоб дивитися й брати керування.",
      unsupportedLocal:
        "Цей комп’ютер ще не повідомив про свій браузер. Закрийте й знову відкрийте Amble, щоб повернути живий екран. Вкладку браузера Bot тут і далі можна використовувати.",
      denied:
        "Дивитися на екран Bot і керувати ним може лише власник цього комп’ютера.",
      noGrant:
        "Bot не має доступу до браузера на цьому комп’ютері. Дозвольте його в налаштуваннях комп’ютера Bot.",
      failed:
        "Нічого не змінилося. Перевірте підключення комп’ютера й повторіть спробу.",
      screenshots:
        "Ви бачите знімки екрана. Коли ви берете керування, Bot призупиняється, поки ви працюєте у вкладці браузера.",
      helpDefault: "Візьміть керування, щоб допомогти, а потім поверніть його.",
      youPaused: "Bot призупинено, доки ви не поверните керування.",
      youTab:
        "Попрацюйте у вкладці браузера, потім поверніть керування. Bot призупинено.",
      otherPaused:
        "Bot призупинено. Будь-який власник може повернути керування.",
      recovery:
        "Сторінкою користувалася людина, тому Bot просить вас підтвердити, що вона в безпечному стані.",
      interrupted: "Запит Bot завершився до того, як ви взяли керування.",
    },
    action: {
      take: "Взяти керування",
      release: "Повернути керування",
      check: "Я перевірив сторінку",
      retry: "Повторити",
      settings: "Відкрити налаштування комп’ютера Bot",
    },
    activity: {
      title: "Дії",
      empty:
        "Поки нічого. Тут з’являться команди, які виконує Bot, і файли, які він читає.",
      emptyNoChat: "Поки нічого. Почніть чат, і дії Bot з’являться тут.",
      showAll: "Показати всі ({{count}})",
      showFewer: "Показати менше",
      exit: "Код {{code}}",
      state: {
        running: "Виконується",
        done: "Готово",
        failed: "Збій",
        stopped: "Зупинено",
      },
      label: {
        openPage: "Відкрити сторінку",
        readPage: "Прочитати сторінку",
        screenshot: "Зробити знімок екрана",
        click: "Натиснути на сторінці",
        type: "Ввести на сторінці",
        scroll: "Прокрутити сторінку",
        otherBrowser: "Використати браузер",
        askHelp: "Попросити вашої допомоги",
        command: "Виконати команду",
        file: "Прочитати файл",
      },
    },
    terminal: {
      status: {
        loading: "Завантаження термінала…",
        none: "Термінала ще немає",
        listFailed: "Термінал не завантажився",
        checking: "Перевіряємо, у кого керування…",
        controlFailed: "Не вдалося завантажити, у кого керування",
        noControl: "Перейняти керування не можна",
        denied: "Доступ до термінала заборонено",
        recovery: "Перевірте термінал, перш ніж Bot продовжить.",
      },
      detail: {
        noChat: "Почніть чат із цим Bot, і його термінал з’явиться тут.",
        offline:
          "{{name}} не в мережі. Термінал Bot повернеться після повторного підключення.",
        none: "Bot не відкрив термінал. Команди, які він виконує, і далі з’являються в розділі «Дії».",
        noControl:
          "Цей комп’ютер не підтримує керування. Термінал можна переглядати; щоб перейняти керування, оновіть на ньому Amble.",
        noGrant:
          "Щоб перейняти керування, потрібен доступ Bot до браузера, але його вимкнено. Дозвольте його в налаштуваннях комп’ютера Bot.",
        denied:
          "Дивитися термінал Bot і керувати ним може лише власник цього комп’ютера.",
        botHas:
          "Ви лише дивитеся. Перейміть керування, щоб друкувати; Bot чекає, доки ви його не повернете.",
        youHave:
          "Клацніть термінал і друкуйте. Доки ви не повернете керування, Bot не може друкувати й користуватися браузером.",
        recovery:
          "Комп’ютером користувалася людина, тож Bot просить підтвердити, що термінал у безпечному стані.",
      },
      action: { check: "Я перевірив термінал" },
      label: "Термінал Bot",
    },
  },
  de: {
    title: "Computer",
    close: "Computeransicht schließen",
    tabs: {
      screen: "Bildschirm",
      terminal: "Terminal",
    },
    noBrowser: "Für diesen Bot ist noch kein Browser geöffnet.",
    chip: "Bot: {{name}}",
    reconnecting: "Wieder verbinden",
    status: {
      noChat: "Noch kein Chat",
      offline: "Computer offline",
      unsupported: "Live-Bildschirm nicht verfügbar",
      loading: "Der Bildschirm wird geladen…",
      denied: "Bildschirmzugriff verweigert",
      noGrant: "Der Browserzugriff ist deaktiviert",
      failed: "Der Bildschirm wurde nicht geladen",
      botHasControl: "Der Bot hat die Kontrolle.",
      help: "Die Bot braucht dich.",
      transitioning: "Beende die aktuelle Aktion…",
      handingBack: "Zurückgeben…",
      youHaveControl: "Sie haben die Kontrolle.",
      otherHasControl: "Ein anderes Gerät hat die Kontrolle.",
      recovery: "Überprüfen Sie die Seite, bevor Bot fortfährt.",
      interrupted: "Die Kontrolle wurde beendet.",
    },
    detail: {
      noChat:
        "Starten Sie einen Chat mit diesem Bot und sein Bildschirm erscheint hier.",
      offline:
        "{{name}} ist offline. Der Bildschirm des Bot kehrt zurück, wenn die Verbindung wiederhergestellt wird.",
      unsupported:
        "Dieser Computer bietet keinen Live-Bildschirm. Aktualisieren Sie Amble darauf, um zuzusehen und die Kontrolle zu übernehmen.",
      unsupportedLocal:
        "Dieser Computer hat seinen Browser noch nicht gemeldet. Schließen Sie Amble und öffnen Sie es erneut, um den Live-Bildschirm wiederherzustellen. Sie können hier weiterhin den Browser-Tab von Bot verwenden.",
      denied:
        "Nur der Besitzer dieses Computers kann den Bildschirm des Bot beobachten oder steuern.",
      noGrant:
        "Der Bot hat auf diesem Computer keinen Browserzugriff. Erlauben Sie es in den Computereinstellungen von Bot.",
      failed:
        "Es hat sich nichts geändert. Überprüfen Sie die Verbindung des Computers und versuchen Sie es erneut.",
      screenshots:
        "Sie sehen sich Screenshots an. Wenn Sie die Kontrolle übernehmen, wird Bot angehalten, während Sie im Browser-Tab arbeiten.",
      helpDefault:
        "Übernehmen Sie die Kontrolle, um zu helfen, und geben Sie sie dann zurück.",
      youPaused: "Das Bot wird angehalten, bis Sie es zurückgeben.",
      youTab:
        "Arbeiten Sie im Browser-Tab und geben Sie ihn dann zurück. Das Bot ist angehalten.",
      otherPaused:
        "Das Bot ist angehalten. Jeder Eigentümer kann die Kontrolle zurückgeben.",
      recovery:
        "Eine Person hat die Seite verwendet, daher benötigt Bot Ihre Bestätigung, dass sie sich in einem sicheren Zustand befindet.",
      interrupted:
        "Die Anfrage von Bot wurde beendet, bevor Sie die Kontrolle übernommen haben.",
    },
    action: {
      take: "Übernehmen Sie die Kontrolle",
      release: "Zurückgeben",
      check: "Ich habe die Seite überprüft",
      retry: "Erneut versuchen",
      settings: "Öffnen Sie Bot Computereinstellungen",
    },
    activity: {
      title: "Aktivität",
      empty:
        "Noch nichts. Befehle, die Bot ausführt, und Dateien, die es liest, werden hier angezeigt.",
      emptyNoChat:
        "Noch nichts. Starten Sie einen Chat und die Aktionen von Bot werden hier angezeigt.",
      showAll: "Alle anzeigen {{count}}",
      showFewer: "Weniger anzeigen",
      exit: "Beenden {{code}}",
      state: {
        running: "Läuft",
        done: "Fertig",
        failed: "fehlgeschlagen",
        stopped: "Gestoppt",
      },
      label: {
        openPage: "Seite öffnen",
        readPage: "Seite lesen",
        screenshot: "Machen Sie einen Screenshot",
        click: "Klicken Sie auf die Seite",
        type: "Geben Sie Seite ein",
        scroll: "Seite scrollen",
        otherBrowser: "Browser verwenden",
        askHelp: "Bitten Sie um Ihre Hilfe",
        command: "Befehl ausführen",
        file: "Datei lesen",
      },
    },
    terminal: {
      status: {
        loading: "Laden des Terminals…",
        none: "Noch kein Terminal",
        listFailed: "Das Terminal wurde nicht geladen",
        checking: "Überprüfen, wer die Kontrolle hat…",
        controlFailed: "Wer die Kontrolle hat, wurde nicht geladen",
        noControl: "Die Übernahme der Kontrolle ist nicht möglich",
        denied: "Terminalzugriff verweigert",
        recovery: "Überprüfen Sie das Terminal, bevor Bot fortgesetzt wird.",
      },
      detail: {
        noChat:
          "Starten Sie einen Chat mit diesem Bot und sein Terminal erscheint hier.",
        offline:
          "{{name}} ist offline. Das Terminal des Bot kehrt zurück, wenn die Verbindung wiederhergestellt wird.",
        none: "Der Bot hat kein Terminal geöffnet. Die ausgeführten Befehle werden weiterhin unter Aktivität angezeigt.",
        noControl:
          "Dieser Computer bietet keine Steuerung. Sie können das Terminal beobachten; Aktualisieren Sie Amble, um die Kontrolle zu übernehmen.",
        noGrant:
          "Um die Kontrolle zu übernehmen, ist der Browserzugriff von Bot erforderlich, der deaktiviert ist. Erlauben Sie es in den Computereinstellungen von Bot.",
        denied:
          "Nur der Besitzer dieses Computers kann das Terminal des Bot überwachen oder steuern.",
        botHas:
          "Du siehst zu. Übernehmen Sie die Kontrolle beim Tippen; Das Bot wartet, bis Sie es zurückgeben.",
        youHave:
          "Klicken Sie auf das Terminal und geben Sie ein. Der Bot kann seinen Browser nicht eingeben oder verwenden, bis Sie ihn zurückgeben.",
        recovery:
          "Eine Person hat den Computer benutzt, daher benötigt Bot Sie, um zu bestätigen, dass sich das Terminal in einem sicheren Zustand befindet.",
      },
      action: {
        check: "Ich habe das Terminal überprüft",
      },
      label: "Das Terminal des Bot.",
    },
    liveBrowser: {
      keys: "Seitentasten",
      backspace: "Rücktaste",
      enter: "Eingeben",
      tab: "Tab",
      escape: "Flucht",
      arrowLeft: "Pfeil nach links",
      arrowUp: "Pfeil nach oben",
      arrowRight: "Pfeil nach rechts",
      arrowDown: "Pfeil nach unten",
    },
    desktopStop: {
      stop: "Stoppen Sie den Desktop",
      stopping: "Anhalten…",
      failed: "Der Cloud-Desktop konnte nicht gestoppt werden.",
      stopped: "Der Cloud-Desktop wird gestoppt.",
    },
    desktop: {
      title: "Cloud-Desktop",
      preview: "Live-Desktop-Vorschau",
      open: "Desktop öffnen",
      unsupported:
        "Dieser Computer kann Bots noch keinen Cloud-Desktop bereitstellen. Aktualisieren Sie Amble darauf.",
      offline:
        "Computer offline. Stellen Sie die Verbindung erneut her, um den Desktop von Bot zu starten oder anzuzeigen.",
      starting: "Starten des Cloud-Desktops von Bot…",
      unreachable:
        "Der Cloud-Desktop von Bot konnte nicht erreicht werden. Amble prüft ständig.",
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
      startChat:
        "Starten Sie einen Chat mit diesem Bot, um dessen Computer auszuwählen",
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
      savedWorkspace:
        "Gespeicherter Arbeitsbereich – zur Überprüfung aktualisieren",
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
    title: "Komputer",
    close: "Tutup tampilan komputer",
    tabs: {
      screen: "Layar",
      terminal: "Terminal",
    },
    noBrowser: "Bot ini belum memiliki browser yang terbuka.",
    chip: "Bot: {{name}}",
    reconnecting: "Menghubungkan kembali",
    status: {
      noChat: "Belum ada obrolan",
      offline: "Komputer offline",
      unsupported: "Layar langsung tidak tersedia",
      loading: "Memuat layar…",
      denied: "Akses layar ditolak",
      noGrant: "Akses browser tidak aktif",
      failed: "Layar tidak dimuat",
      botHasControl: "Bot memiliki kendali.",
      help: "Bot membutuhkan Anda.",
      transitioning: "Menyelesaikan tindakan saat ini…",
      handingBack: "Menyerahkan kembali…",
      youHaveControl: "Anda memiliki kendali.",
      otherHasControl: "Perangkat lain memiliki kendali.",
      recovery: "Periksa halaman sebelum Bot melanjutkan.",
      interrupted: "Kontrol berakhir.",
    },
    detail: {
      noChat: "Mulai obrolan dengan Bot ini dan layarnya muncul di sini.",
      offline:
        "{{name}} sedang offline. Layar Bot kembali ketika tersambung kembali.",
      unsupported:
        "Komputer ini tidak menawarkan layar langsung. Perbarui Amble untuk menonton dan mengambil kendali.",
      unsupportedLocal:
        "Komputer ini belum melaporkan browsernya. Tutup dan buka kembali Amble untuk mengembalikan layar langsung. Anda masih dapat menggunakan tab browser Bot di sini.",
      denied:
        "Hanya pemilik komputer ini yang dapat menonton atau mengontrol layar Bot.",
      noGrant:
        "Bot tidak memiliki akses browser di komputer ini. Izinkan di pengaturan komputer Bot.",
      failed: "Tidak ada yang berubah. Periksa koneksi komputer dan coba lagi.",
      screenshots:
        "Anda sedang melihat tangkapan layar. Mengambil kendali akan menjeda Bot saat Anda bekerja di tab browser.",
      helpDefault: "Ambil kendali untuk membantu, lalu serahkan kembali.",
      youPaused: "Bot dijeda sampai Anda mengembalikannya.",
      youTab: "Bekerja di tab browser, lalu kembalikan. Bot dijeda.",
      otherPaused: "Bot dijeda. Pemilik mana pun dapat mengembalikan kendali.",
      recovery:
        "Seseorang menggunakan halaman tersebut, jadi Bot memerlukan Anda untuk mengonfirmasi bahwa halaman tersebut dalam keadaan aman.",
      interrupted: "Permintaan Bot berakhir sebelum Anda mengambil kendali.",
    },
    action: {
      take: "Mengontrol",
      release: "Tangan kembali",
      check: "Saya memeriksa halamannya",
      retry: "Coba lagi",
      settings: "Buka Bot pengaturan komputer",
    },
    activity: {
      title: "Aktivitas",
      empty:
        "Belum ada apa-apa. Perintah untuk menjalankan Bot dan file yang dibacanya muncul di sini.",
      emptyNoChat:
        "Belum ada apa-apa. Mulai obrolan dan tindakan Bot muncul di sini.",
      showAll: "Tampilkan semua {{count}}",
      showFewer: "Tampilkan lebih sedikit",
      exit: "Keluar {{code}}",
      state: {
        running: "Berjalan",
        done: "Selesai",
        failed: "gagal",
        stopped: "Dihentikan",
      },
      label: {
        openPage: "Buka halaman",
        readPage: "Baca halaman",
        screenshot: "Ambil tangkapan layar",
        click: "Klik di halaman",
        type: "Ketik halaman",
        scroll: "Gulir halaman",
        otherBrowser: "Gunakan peramban",
        askHelp: "Mintalah bantuan Anda",
        command: "Jalankan perintah",
        file: "Baca berkas",
      },
    },
    terminal: {
      status: {
        loading: "Memuat terminal…",
        none: "Belum ada terminalnya",
        listFailed: "Terminal tidak memuat",
        checking: "Memeriksa siapa yang memiliki kendali…",
        controlFailed: "Siapa yang memiliki kendali tidak memuat",
        noControl: "Mengambil kendali tidak tersedia",
        denied: "Akses terminal ditolak",
        recovery: "Periksa terminal sebelum Bot melanjutkan.",
      },
      detail: {
        noChat: "Mulai obrolan dengan Bot ini dan terminalnya muncul di sini.",
        offline:
          "{{name}} sedang offline. Terminal Bot kembali ketika terhubung kembali.",
        none: "Bot belum membuka terminal. Perintah yang dijalankannya masih muncul di bawah Aktivitas.",
        noControl:
          "Komputer ini tidak menawarkan kontrol. Anda dapat menonton terminal; perbarui Amble untuk mengambil kendali.",
        noGrant:
          "Mengambil kendali memerlukan akses browser Bot, yang dinonaktifkan. Izinkan di pengaturan komputer Bot.",
        denied:
          "Hanya pemilik komputer ini yang dapat mengawasi atau mengontrol terminal Bot.",
        botHas:
          "Anda sedang menonton. Ambil kendali untuk mengetik; Bot menunggu sampai Anda mengembalikannya.",
        youHave:
          "Klik terminal dan ketik. Bot tidak dapat mengetik atau menggunakan browsernya sampai Anda mengembalikannya.",
        recovery:
          "Seseorang menggunakan komputer tersebut, jadi Bot memerlukan Anda untuk memastikan terminal dalam keadaan aman.",
      },
      action: {
        check: "Saya memeriksa terminal",
      },
      label: "Terminal Bot",
    },
    liveBrowser: {
      keys: "Kunci halaman",
      backspace: "Ruang belakang",
      enter: "Memasuki",
      tab: "tab",
      escape: "Melarikan diri",
      arrowLeft: "Panah kiri",
      arrowUp: "Panah atas",
      arrowRight: "Panah kanan",
      arrowDown: "Panah bawah",
    },
    desktopStop: {
      stop: "Hentikan desktop",
      stopping: "Henti…",
      failed: "Desktop cloud tidak dapat dihentikan.",
      stopped: "Desktop cloud dihentikan.",
    },
    desktop: {
      title: "Desktop awan",
      preview: "Pratinjau desktop langsung",
      open: "Buka desktop",
      unsupported:
        "Komputer ini belum dapat memberikan Bots desktop cloud. Perbarui Amble di atasnya.",
      offline:
        "Komputer offline. Sambungkan kembali untuk memulai atau melihat desktop Bot.",
      starting: "Memulai desktop cloud Bot…",
      unreachable:
        "Desktop cloud Bot tidak dapat dijangkau. Amble terus memeriksa.",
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
        REVOKED:
          "Akses cloud dicabut, sehingga desktop dihentikan. Bot terus berjalan di sini.",
        BACKEND_ERROR:
          "Desktop cloud tidak dapat dimulai. Coba lagi; Bot terus berjalan di sini.",
      },
    },
    settings: {
      selectBot: "Pilih Bot terlebih dahulu.",
      runningOn: "Berjalan pada {{name}}",
      startChat: "Mulai obrolan dengan Bot ini untuk memilih komputernya",
      useThisMac: "Gunakan Mac ini sebagai gantinya",
      useThisMacNote:
        "Membuka Remote Desktop dan meminta akses terlebih dahulu.",
      staleBinding:
        "Ruang kerja yang disimpan ada di komputer lain. Pilih satu di sini.",
      connected: "Komputer terhubung",
      unavailable:
        "Komputer yang dipilih tidak tersedia. Pilihan yang disimpan akan dipertahankan.",
      refresh: "Segarkan sumber dan ruang kerja",
      workspace: "Ruang Kerja: {{name}}",
      workspaceAuto: "Dipilih secara otomatis dari obrolan Bot ini",
      browser: "Peramban: {{name}}",
      sourceMissing:
        "Browser yang disimpan tidak tersedia. Segarkan untuk memeriksa lagi.",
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
    title: "Computer",
    close: "Chiudi la visualizzazione del computer",
    tabs: {
      screen: "Schermo",
      terminal: "Terminale",
    },
    noBrowser: "Questo Bot non ha ancora un browser aperto.",
    chip: "Bot: {{name}}",
    reconnecting: "Riconnessione",
    status: {
      noChat: "Nessuna chat ancora",
      offline: "Computer non in linea",
      unsupported: "Schermata live non disponibile",
      loading: "Caricamento della schermata...",
      denied: "Accesso allo schermo negato",
      noGrant: "L'accesso al browser è disattivato",
      failed: "Lo schermo non è stato caricato",
      botHasControl: "Il Bot ha il controllo.",
      help: "Il Bot ha bisogno di te.",
      transitioning: "Completamento dell'azione corrente…",
      handingBack: "Restituire…",
      youHaveControl: "Hai il controllo.",
      otherHasControl: "Un altro dispositivo ha il controllo.",
      recovery: "Controllare la pagina prima che Bot continui.",
      interrupted: "Il controllo è terminato.",
    },
    detail: {
      noChat:
        "Avvia una chat con questo Bot e la sua schermata verrà visualizzata qui.",
      offline:
        "{{name}} è offline. La schermata del Bot ritorna quando si riconnette.",
      unsupported:
        "Questo computer non offre una schermata live. Aggiornalo Amble per osservarlo e prenderne il controllo.",
      unsupportedLocal:
        "Questo computer non ha ancora segnalato il suo browser. Chiudere e riaprire Amble per ripristinare la schermata live. Puoi comunque utilizzare la scheda del browser di Bot qui.",
      denied:
        "Solo il proprietario di questo computer può guardare o controllare lo schermo del Bot.",
      noGrant:
        "Il Bot non ha accesso al browser su questo computer. Consentilo nelle impostazioni del computer di Bot.",
      failed:
        "Niente è cambiato. Controlla la connessione del computer e riprova.",
      screenshots:
        "Stai visualizzando degli screenshot. Prendendo il controllo si mette in pausa il Bot mentre si lavora nella scheda del browser.",
      helpDefault: "Prendi il controllo per aiutare, poi restituiscilo.",
      youPaused: "Il Bot viene messo in pausa finché non restituisci la mano.",
      youTab:
        "Lavora nella scheda del browser, quindi restituiscilo. Il Bot è in pausa.",
      otherPaused:
        "Il Bot è in pausa. Qualsiasi proprietario può restituire il controllo.",
      recovery:
        "Una persona ha utilizzato la pagina, quindi il Bot ha bisogno che tu confermi che sia in uno stato sicuro.",
      interrupted:
        "La richiesta del Bot è terminata prima che tu prendessi il controllo.",
    },
    action: {
      take: "Prendi il controllo",
      release: "Restituire la mano",
      check: "Ho controllato la pagina",
      retry: "Riprova",
      settings: "Aprire le impostazioni del computer Bot.",
    },
    activity: {
      title: "Attività",
      empty:
        "Niente ancora. I comandi eseguiti da Bot e i file letti appaiono qui.",
      emptyNoChat:
        "Niente ancora. Avvia una chat e le azioni di Bot appaiono qui.",
      showAll: "Mostra tutto {{count}}",
      showFewer: "Mostra meno",
      exit: "Esci {{code}}",
      state: {
        running: "In esecuzione",
        done: "Fatto",
        failed: "non riuscito",
        stopped: "Interrotto",
      },
      label: {
        openPage: "Apri pagina",
        readPage: "Leggi la pagina",
        screenshot: "Cattura uno screenshot",
        click: "Fare clic nella pagina",
        type: "Digita la pagina",
        scroll: "Scorri la pagina",
        otherBrowser: "Usa il navigatore",
        askHelp: "Chiedi il tuo aiuto",
        command: "Esegui comando",
        file: "Leggi il file",
      },
    },
    terminal: {
      status: {
        loading: "Caricamento del terminale...",
        none: "Nessun terminale ancora",
        listFailed: "Il terminale non è stato caricato",
        checking: "Verifica di chi ha il controllo...",
        controlFailed: "Chi ha il controllo non ha caricato",
        noControl: "Prendere il controllo non è disponibile",
        denied: "Accesso al terminale negato",
        recovery: "Controllare il terminale prima che Bot continui.",
      },
      detail: {
        noChat:
          "Avvia una chat con questo Bot e il suo terminale apparirà qui.",
        offline:
          "{{name}} è offline. Il terminale del Bot ritorna quando si riconnette.",
        none: "Il Bot non ha aperto un terminale. I comandi eseguiti vengono ancora visualizzati in Attività.",
        noControl:
          "Questo computer non offre il controllo. Puoi guardare il terminale; aggiornalo Amble per prenderne il controllo.",
        noGrant:
          "Per assumere il controllo è necessario l'accesso al browser di Bot, che è disattivato. Consentilo nelle impostazioni del computer di Bot.",
        denied:
          "Solo il proprietario di questo computer può guardare o controllare il terminale di Bot.",
        botHas:
          "Stai guardando. Prendi il controllo della digitazione; il Bot attende finché non restituisci.",
        youHave:
          "Fare clic sul terminale e digitare. Il Bot non può digitare o utilizzare il suo browser finché non lo restituisci.",
        recovery:
          "Una persona ha utilizzato il computer, quindi Bot ha bisogno che tu confermi che il terminale è in uno stato sicuro.",
      },
      action: {
        check: "Ho controllato il terminale",
      },
      label: "Il terminale del Bot.",
    },
    liveBrowser: {
      keys: "Tasti della pagina",
      backspace: "Indietro",
      enter: "Entra",
      tab: "Tab",
      escape: "Fuga",
      arrowLeft: "Freccia sinistra",
      arrowUp: "Freccia su",
      arrowRight: "Freccia destra",
      arrowDown: "Freccia giù",
    },
    desktopStop: {
      stop: "Arresta il desktop",
      stopping: "Arresto…",
      failed: "Impossibile arrestare il desktop cloud.",
      stopped: "Il desktop cloud viene arrestato.",
    },
    desktop: {
      title: "Desktop cloud",
      preview: "Anteprima sul desktop dal vivo",
      open: "Apri scrivania",
      unsupported:
        "Questo computer non può ancora fornire a Bots un desktop cloud. Aggiorna Amble su di esso.",
      offline:
        "Computer non in linea. Riconnettiti per avviare o visualizzare il desktop di Bot.",
      starting: "Avvio del desktop cloud di Bot…",
      unreachable:
        "Impossibile raggiungere il desktop cloud di Bot. Amble continua a controllare.",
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
      staleBinding:
        "L'area di lavoro salvata si trova su un altro computer. Scegline uno qui.",
      connected: "Computer collegato",
      unavailable:
        "Computer selezionato non disponibile. La sua selezione salvata viene mantenuta.",
      refresh: "Aggiorna origini e aree di lavoro",
      workspace: "Spazio di lavoro: {{name}}",
      workspaceAuto: "Scelto automaticamente dalla chat di questo Bot.",
      browser: "Browser: {{name}}",
      sourceMissing:
        "Browser salvato non disponibile. Aggiorna per controllare di nuovo.",
      chromiumDesktop: "Bots utilizza il browser integrato di Amble.",
      chromiumOther:
        "Bots necessita dell'app desktop Amble su questo computer.",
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
    title: "Komputer",
    close: "Zamknij widok komputera",
    tabs: {
      screen: "Ekran",
      terminal: "Terminal",
    },
    noBrowser: "Ta Bot nie ma jeszcze otwartej przeglądarki.",
    chip: "Bot: {{name}}",
    reconnecting: "Ponowne łączenie",
    status: {
      noChat: "Nie ma jeszcze czatu",
      offline: "Komputer offline",
      unsupported: "Ekran na żywo niedostępny",
      loading: "Ładowanie ekranu…",
      denied: "Odmowa dostępu do ekranu",
      noGrant: "Dostęp przez przeglądarkę jest wyłączony",
      failed: "Ekran nie został załadowany",
      botHasControl: "Bot ma kontrolę.",
      help: "Bot potrzebuje cię.",
      transitioning: "Kończenie bieżącej akcji…",
      handingBack: "Oddanie…",
      youHaveControl: "Masz kontrolę.",
      otherHasControl: "Inne urządzenie ma kontrolę.",
      recovery: "Sprawdź stronę, zanim Bot będzie kontynuowane.",
      interrupted: "Kontrola zakończona.",
    },
    detail: {
      noChat: "Rozpocznij czat z tym Bot, a jego ekran pojawi się tutaj.",
      offline:
        "{{name}} jest offline. Ekran Bot powraca po ponownym podłączeniu.",
      unsupported:
        "Ten komputer nie oferuje ekranu na żywo. Zaktualizuj Amble, aby oglądać i przejąć kontrolę.",
      unsupportedLocal:
        "Ten komputer nie zgłosił jeszcze swojej przeglądarki. Zamknij i otwórz ponownie Amble, aby przywrócić ekran na żywo. Nadal możesz tutaj korzystać z karty przeglądarki Bot.",
      denied:
        "Tylko właściciel tego komputera może oglądać i sterować ekranem Bot.",
      noGrant:
        "Bot nie ma dostępu do przeglądarki na tym komputerze. Zezwól na to w ustawieniach komputera Bot.",
      failed:
        "Nic się nie zmieniło. Sprawdź połączenie komputera i spróbuj ponownie.",
      screenshots:
        "Oglądasz zrzuty ekranu. Przejęcie kontroli wstrzymuje Bot podczas pracy w zakładce przeglądarki.",
      helpDefault: "Przejmij kontrolę, aby pomóc, a następnie oddaj.",
      youPaused: "Bot zostanie wstrzymane do momentu oddania polecenia.",
      youTab:
        "Pracuj w zakładce przeglądarki, a następnie oddaj. Bot jest wstrzymane.",
      otherPaused:
        "Bot jest wstrzymane. Każdy właściciel może przekazać kontrolę z powrotem.",
      recovery:
        "Osoba korzystała ze strony, więc Bot potrzebuje od Ciebie potwierdzenia, że ​​jest ona w bezpiecznym stanie.",
      interrupted: "Żądanie Bot zakończyło się, zanim przejąłeś kontrolę.",
    },
    action: {
      take: "Opanować",
      release: "Oddaj rękę",
      check: "Sprawdziłem stronę",
      retry: "Spróbuj ponownie",
      settings: "Otwórz Bot ustawienia komputera",
    },
    activity: {
      title: "Działalność",
      empty:
        "Jeszcze nic. Polecenia, które uruchamia Bot i pliki, które odczytuje, pojawiają się tutaj.",
      emptyNoChat:
        "Jeszcze nic. Rozpocznij czat, a tutaj pojawią się działania Bot.",
      showAll: "Pokaż wszystko {{count}}",
      showFewer: "Pokaż mniej",
      exit: "Wyjdź {{code}}",
      state: {
        running: "W toku",
        done: "Gotowe",
        failed: "nie powiodło się",
        stopped: "Zatrzymano",
      },
      label: {
        openPage: "Otwórz stronę",
        readPage: "Przeczytaj stronę",
        screenshot: "Zrób zrzut ekranu",
        click: "Kliknij na stronie",
        type: "Wpisz stronę",
        scroll: "Przewiń stronę",
        otherBrowser: "Użyj przeglądarki",
        askHelp: "Poproś o pomoc",
        command: "Uruchom polecenie",
        file: "Przeczytaj plik",
      },
    },
    terminal: {
      status: {
        loading: "Ładowanie terminala…",
        none: "Nie ma jeszcze terminala",
        listFailed: "Terminal nie został załadowany",
        checking: "Sprawdzamy, kto ma kontrolę…",
        controlFailed: "Kto ma kontrolę, nie załadowano",
        noControl: "Przejęcie kontroli jest niedostępne",
        denied: "Odmowa dostępu do terminala",
        recovery: "Sprawdź terminal, zanim Bot będzie kontynuowane.",
      },
      detail: {
        noChat: "Rozpocznij czat z tym Bot, a jego terminal pojawi się tutaj.",
        offline:
          "{{name}} jest offline. Terminal Bot powraca po ponownym podłączeniu.",
        none: "Bot nie otworzył terminala. Polecenia, które uruchamia, nadal pojawiają się w obszarze Aktywność.",
        noControl:
          "Ten komputer nie zapewnia kontroli. Możesz oglądać terminal; zaktualizuj Amble, aby przejąć kontrolę.",
        noGrant:
          "Przejęcie kontroli wymaga dostępu do przeglądarki Bot, która jest wyłączona. Zezwól na to w ustawieniach komputera Bot.",
        denied:
          "Tylko właściciel tego komputera może oglądać i sterować terminalem Bot.",
        botHas:
          "Oglądasz. Przejmij kontrolę nad pisaniem; Bot czeka, aż oddasz.",
        youHave:
          "Kliknij terminal i wpisz. Bot nie może pisać ani korzystać z przeglądarki, dopóki jej nie oddasz.",
        recovery:
          "Osoba korzystała z komputera, więc Bot potrzebuje potwierdzenia, że ​​terminal jest w bezpiecznym stanie.",
      },
      action: {
        check: "Sprawdziłem terminal",
      },
      label: "Terminal Bot.",
    },
    liveBrowser: {
      keys: "Klucze strony",
      backspace: "Backspace",
      enter: "Wchodzić",
      tab: "Patka",
      escape: "Ucieczka",
      arrowLeft: "Strzałka w lewo",
      arrowUp: "Strzałka w górę",
      arrowRight: "Strzałka w prawo",
      arrowDown: "Strzałka w dół",
    },
    desktopStop: {
      stop: "Zatrzymaj pulpit",
      stopping: "Zatrzymanie…",
      failed: "Nie można zatrzymać pulpitu w chmurze.",
      stopped: "Pulpit w chmurze jest zatrzymany.",
    },
    desktop: {
      title: "Pulpit w chmurze",
      preview: "Podgląd na żywo na pulpicie",
      open: "Otwórz pulpit",
      unsupported:
        "Ten komputer nie może jeszcze udostępnić Bots pulpitu w chmurze. Zaktualizuj Amble na ten temat.",
      offline:
        "Komputer offline. Połącz się ponownie, aby uruchomić lub wyświetlić pulpit Bot.",
      starting: "Uruchamiam pulpit w chmurze Bot…",
      unreachable:
        "Nie można uzyskać dostępu do pulpitu w chmurze Bot. Amble sprawdza dalej.",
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
        BACKEND_ERROR:
          "Nie można uruchomić pulpitu w chmurze. Spróbuj ponownie; Bot działa tutaj.",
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
      unavailable:
        "Wybrany komputer jest niedostępny. Zapisany wybór zostanie zachowany.",
      refresh: "Odśwież źródła i obszary robocze",
      workspace: "Obszar roboczy: {{name}}",
      workspaceAuto: "Wybrany automatycznie z czatu tego Bot.",
      browser: "Przeglądarka: {{name}}",
      sourceMissing:
        "Zapisana przeglądarka jest niedostępna. Odśwież, aby sprawdzić ponownie.",
      chromiumDesktop: "Bots użyj wbudowanej przeglądarki Amble.",
      chromiumOther:
        "Bots potrzebuje aplikacji komputerowej Amble na tym komputerze.",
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
    title: "Bilgisayar",
    close: "Bilgisayar görünümünü kapat",
    tabs: {
      screen: "Ekran",
      terminal: "Terminal",
    },
    noBrowser: "Bu Bot'un henüz açık bir tarayıcısı yok.",
    chip: "Bot: {{name}}",
    reconnecting: "Yeniden bağlanılıyor",
    status: {
      noChat: "Henüz sohbet yok",
      offline: "Bilgisayar çevrimdışı",
      unsupported: "Canlı ekran kullanılamıyor",
      loading: "Ekran yükleniyor…",
      denied: "Ekran erişimi reddedildi",
      noGrant: "Tarayıcı erişimi kapalı",
      failed: "Ekran yüklenmedi",
      botHasControl: "Bot kontrole sahiptir.",
      help: "Bot'un sana ihtiyacı var.",
      transitioning: "Geçerli eylem tamamlanıyor…",
      handingBack: "Geri vermek…",
      youHaveControl: "Kontrol sende.",
      otherHasControl: "Başka bir cihazın kontrolü var.",
      recovery: "Bot devam etmeden önce sayfayı kontrol edin.",
      interrupted: "Kontrol sona erdi.",
    },
    detail: {
      noChat: "Bu Bot ile sohbet başlatın ve ekranı burada görünecektir.",
      offline:
        "{{name}} çevrimdışı. Yeniden bağlandığında Bot ekranı geri döner.",
      unsupported:
        "Bu bilgisayar canlı ekran sunmuyor. İzlemek ve kontrolü ele almak için Amble'yi güncelleyin.",
      unsupportedLocal:
        "Bu bilgisayar henüz tarayıcısını bildirmedi. Canlı ekranı geri getirmek için Amble öğesini kapatıp yeniden açın. Burada hala Bot'un tarayıcı sekmesini kullanabilirsiniz.",
      denied:
        "Yalnızca bu bilgisayarın sahibi Bot'un ekranını izleyebilir veya kontrol edebilir.",
      noGrant:
        "Bot'un bu bilgisayarda tarayıcı erişimi yok. Bot'un bilgisayar ayarlarından buna izin verin.",
      failed:
        "Hiçbir şey değişmedi. Bilgisayarın bağlantısını kontrol edip tekrar deneyin.",
      screenshots:
        "Ekran görüntülerini görüntülüyorsunuz. Kontrolü ele geçirmek, tarayıcı sekmesinde çalışırken Bot'u duraklatır.",
      helpDefault:
        "Yardım etmek için kontrolü elinize alın ve ardından geri verin.",
      youPaused: "Siz geri verene kadar Bot duraklatılır.",
      youTab:
        "Tarayıcı sekmesinde çalışın ve ardından geri verin. Bot duraklatıldı.",
      otherPaused:
        "Bot duraklatıldı. Herhangi bir sahip kontrolü geri verebilir.",
      recovery:
        "Bir kişi sayfayı kullandı, dolayısıyla Bot sayfanın güvenli durumda olduğunu onaylamanızı istiyor.",
      interrupted: "Bot'un isteği sen kontrolü ele almadan sona erdi.",
    },
    action: {
      take: "Kontrolü ele alın",
      release: "Elini geri ver",
      check: "Sayfayı kontrol ettim",
      retry: "Yeniden Dene",
      settings: "Bot bilgisayar ayarlarını aç",
    },
    activity: {
      title: "Etkinlik",
      empty:
        "Henüz hiçbir şey yok. Bot komutunu çalıştırır ve okuduğu dosyalar burada görünür.",
      emptyNoChat:
        "Henüz hiçbir şey yok. Bir sohbet başlattığınızda Bot'un eylemleri burada görünür.",
      showAll: "Tümünü göster {{count}}",
      showFewer: "Daha az göster",
      exit: "{{code}}'dan çık",
      state: {
        running: "Çalışıyor",
        done: "Bitti",
        failed: "başarısız",
        stopped: "Durduruldu",
      },
      label: {
        openPage: "Sayfayı aç",
        readPage: "Sayfayı oku",
        screenshot: "Ekran görüntüsü al",
        click: "Sayfaya tıklayın",
        type: "Sayfayı yazın",
        scroll: "Sayfayı kaydır",
        otherBrowser: "Tarayıcıyı kullan",
        askHelp: "Yardımınızı isteyin",
        command: "Komutu çalıştır",
        file: "Dosyayı oku",
      },
    },
    terminal: {
      status: {
        loading: "Terminal yükleniyor…",
        none: "Henüz terminal yok",
        listFailed: "Terminal yüklenmedi",
        checking: "Kontrolün kimin elinde olduğu kontrol ediliyor…",
        controlFailed: "Denetim kimin elindeyse yüklenmedi",
        noControl: "Kontrolü ele almak mümkün değil",
        denied: "Terminal erişimi reddedildi",
        recovery: "Bot devam etmeden önce terminali kontrol edin.",
      },
      detail: {
        noChat:
          "Bu Bot ile bir sohbet başlattığınızda terminali burada görünür.",
        offline:
          "{{name}} çevrimdışı. Bot’in terminali yeniden bağlandığında geri döner.",
        none: "Bot bir terminal açmadı. Çalıştırdığı komutlar hala Etkinlik altında görünüyor.",
        noControl:
          "Bu bilgisayar kontrol sunmuyor. Terminali izleyebilirsiniz; Kontrolü ele geçirmek için Amble'yi güncelleyin.",
        noGrant:
          "Kontrolün alınması için Bot'un kapalı olan tarayıcı erişimi gerekiyor. Bot'un bilgisayar ayarlarından buna izin verin.",
        denied:
          "Yalnızca bu bilgisayarın sahibi Bot terminalini izleyebilir veya kontrol edebilir.",
        botHas:
          "Sen izliyorsun. Yazmak için kontrolü elinize alın; Bot siz geri verene kadar bekler.",
        youHave:
          "Terminale tıklayın ve yazın. Siz geri verene kadar Bot yazı yazamaz veya tarayıcısını kullanamaz.",
        recovery:
          "Bir kişi bilgisayarı kullandı, bu nedenle Bot terminalin güvenli durumda olduğunu doğrulamanızı istiyor.",
      },
      action: {
        check: "Terminali kontrol ettim",
      },
      label: "Bot’un terminali",
    },
    liveBrowser: {
      keys: "Sayfa tuşları",
      backspace: "Geri tuşu",
      enter: "Girmek",
      tab: "Sekme",
      escape: "Kaçmak",
      arrowLeft: "Sol ok",
      arrowUp: "Yukarı ok",
      arrowRight: "Sağ ok",
      arrowDown: "Aşağı ok",
    },
    desktopStop: {
      stop: "Masaüstünü durdur",
      stopping: "Durduruluyor...",
      failed: "Bulut masaüstü durdurulamadı.",
      stopped: "Bulut masaüstü durduruldu.",
    },
    desktop: {
      title: "Bulut masaüstü",
      preview: "Canlı masaüstü önizlemesi",
      open: "Masaüstünü aç",
      unsupported:
        "Bu bilgisayar henüz Bots'ye bir bulut masaüstü sağlayamıyor. Amble'i güncelleyin.",
      offline:
        "Bilgisayar çevrimdışı. Bot'un masaüstünü başlatmak veya görüntülemek için yeniden bağlanın.",
      starting: "Bot bulut masaüstü başlatılıyor…",
      unreachable:
        "Bot'un bulut masaüstüne ulaşılamadı. Amble kontrol etmeye devam ediyor.",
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
      staleBinding:
        "Kaydedilen çalışma alanı başka bir bilgisayarda. Buradan birini seçin.",
      connected: "Bilgisayar bağlı",
      unavailable:
        "Seçilen bilgisayar kullanılamıyor. Kaydedilen seçimi korunur.",
      refresh: "Kaynakları ve çalışma alanlarını yenileyin",
      workspace: "Çalışma alanı: {{name}}",
      workspaceAuto: "Bu Bot'un sohbetinden otomatik olarak seçildi",
      browser: "Tarayıcı: {{name}}",
      sourceMissing:
        "Kayıtlı tarayıcı kullanılamıyor. Tekrar kontrol etmek için yenileyin.",
      chromiumDesktop: "Bots, Amble'nin yerleşik tarayıcısını kullanır.",
      chromiumOther:
        "Bots bu bilgisayarda Amble masaüstü uygulamasına ihtiyaç duyuyor.",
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
    title: "電腦",
    close: "關閉電腦視圖",
    tabs: {
      screen: "螢幕",
      terminal: "終端機",
    },
    noBrowser: "此 Bot 尚未開啟瀏覽器。",
    chip: "Bot：{{name}}",
    reconnecting: "重新連接",
    status: {
      noChat: "還沒聊天",
      offline: "電腦離線",
      unsupported: "即時螢幕不可用",
      loading: "正在加載螢幕...",
      denied: "螢幕存取被拒絕",
      noGrant: "瀏覽器存取已關閉",
      failed: "螢幕未載入",
      botHasControl: "Bot 擁有控制權。",
      help: "Bot需要你。",
      transitioning: "完成目前操作...",
      handingBack: "交回…",
      youHaveControl: "你有控制權。",
      otherHasControl: "另一台設備具有控制權。",
      recovery: "檢查Bot繼續之前的頁。",
      interrupted: "控制結束。",
    },
    detail: {
      noChat: "開始與此 Bot 聊天，其螢幕將顯示在此。",
      offline: "{{name}} 離線。重新連線後，Bot 的畫面將會返回。",
      unsupported: "該計算機不提供即時螢幕。更新Amble以監視並控制。",
      unsupportedLocal:
        "該計算機尚未報告其瀏覽器。關閉並重新開啟 Amble 以恢復即時螢幕。您仍然可以在此處使用 Bot 的瀏覽器標籤。",
      denied: "只有該電腦的擁有者才能觀看或控制 Bot 的螢幕。",
      noGrant: "Bot 此電腦上沒有瀏覽器存取權限。在 Bot 的計算機設定中允許它。",
      failed: "一切都沒有改變。檢查電腦的連線並重試。",
      screenshots:
        "您正在查看螢幕截圖。當您在瀏覽器標籤中工作時，控制權會暫停 Bot。",
      helpDefault: "控制住去幫忙，然後把手還回去。",
      youPaused: "Bot 將暫停，直到您交回為止。",
      youTab: "在瀏覽器標籤中工作，然後返回。 Bot 已暫停。",
      otherPaused: "Bot 已暫停。任何所有者都可以交回控制權。",
      recovery: "有人使用了該頁面，因此 Bot 需要您確認其處於安全狀態。",
      interrupted: "Bot 的請求在你控制之前就結束了。",
    },
    action: {
      take: "掌控一切",
      release: "手背",
      check: "我檢查了頁面",
      retry: "再試一次",
      settings: "開啟 Bot 計算機設置",
    },
    activity: {
      title: "活動",
      empty: "還什麼都沒有。 Bot 運行的命令和它讀取的檔案出現在此。",
      emptyNoChat: "還什麼都沒有。開始聊天，Bot 的操作將顯示在此。",
      showAll: "顯示全部 {{count}}",
      showFewer: "收合",
      exit: "退出{{code}}",
      state: {
        running: "執行中",
        done: "完成",
        failed: "失敗",
        stopped: "已停止",
      },
      label: {
        openPage: "開啟頁面",
        readPage: "閱讀頁面",
        screenshot: "截圖",
        click: "點擊進入頁面",
        type: "輸入頁面",
        scroll: "捲動頁面",
        otherBrowser: "使用瀏覽器",
        askHelp: "尋求你的幫助",
        command: "運行命令",
        file: "讀取文件",
      },
    },
    terminal: {
      status: {
        loading: "正在加載終端...",
        none: "還沒有終端",
        listFailed: "終端未載入",
        checking: "檢查誰擁有控制權...",
        controlFailed: "誰有控制權沒有加載",
        noControl: "無法控制",
        denied: "終端存取被拒絕",
        recovery: "在 Bot 繼續之前檢查終端。",
      },
      detail: {
        noChat: "開始與此 Bot 聊天，其終端將顯示在此。",
        offline: "{{name}} 離線。 Bot 的終端在重新連線時傳回。",
        none: "Bot 尚未開啟終端機。它運行的命令仍然出現在“活動”下。",
        noControl:
          "這台計算機不提供控制功能。您可以觀看終端；更新Amble以取得控制權。",
        noGrant:
          "控制權需要 Bot 的瀏覽器存取權限，瀏覽器權限已關閉。在 Bot 的計算機設定中允許它。",
        denied: "只有該電腦的擁有者才能觀看或控制 Bot 的終端。",
        botHas: "你正在觀看。控制打字； Bot 會等待，直到您交還。",
        youHave: "點擊終端並輸入。在您交回之前，Bot 無法鍵入或使用其瀏覽器。",
        recovery: "有人使用了計算機，因此Bot需要您確認終端處於安全狀態。",
      },
      action: {
        check: "我檢查了終端",
      },
      label: "Bot 的終端",
    },
    liveBrowser: {
      keys: "翻頁鍵",
      backspace: "退格鍵",
      enter: "進入",
      tab: "選項卡",
      escape: "逃脫",
      arrowLeft: "向左箭頭",
      arrowUp: "向上箭頭",
      arrowRight: "右箭頭",
      arrowDown: "向下箭頭",
    },
    desktopStop: {
      stop: "停止桌面",
      stopping: "停止…",
      failed: "雲桌面停不下來。",
      stopped: "雲桌面已停止。",
    },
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
        NO_ENTITLEMENT:
          "您的計劃不包括 Amble Cloud 台計算機。 Bot 在此電腦上繼續運作。",
        WEB_ACCESS_OFF:
          "在此電腦上開啟 Web 訪問，為 Bot 提供雲端桌面。 Bot 繼續在這裡運行。",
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
      saveRequired:
        "尚無法儲存您的 Bots 更改，因此電腦工具無法開啟。稍後再試一次。",
      actionFailed:
        "計算機操作無法完成。在重試之前刷新所選的計算機和來源。 {{code}}",
      grantsUnsupported:
        "此計算機不支援 Bot 瀏覽器授權。更新它以使用瀏覽器自動化。",
    },
  },
} as const;

type Locale = keyof typeof botsComputerPaneBase;

/** The pane catalog with the cloud desktop and computer settings groups of each locale merged in. */
export const botsComputerPaneResources = Object.fromEntries(
  (Object.keys(botsComputerPaneBase) as Locale[]).map((locale) => [
    locale,
    {
      ...botsComputerPaneBase[locale],
      ...botsComputerLiveResources[locale],
      ...botsComputerSettingsResources[locale],
    },
  ]),
) as {
  [L in Locale]: (typeof botsComputerPaneBase)[L] &
    (typeof botsComputerLiveResources)[L] &
    (typeof botsComputerSettingsResources)[L];
};
