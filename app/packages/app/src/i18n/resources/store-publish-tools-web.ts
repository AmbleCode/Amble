import type { SupportedLocale } from "../locales";

/** Web hosting Publish panel copy, merged under the `storePublishTools` namespace. */
export const storePublishToolsWebResources = {
  ar: {
    web: {
      badge: {
        found: "تم العثور عليه",
        optional: "اختياري",
        ready: "جاهز",
        needed: "مطلوب",
        connected: "متصل",
        linked: "مرتبط",
        guided: "موجَّه",
        cliNeeded: "يلزم CLI",
        signInNeeded: "يلزم تسجيل الدخول",
        tokenNeeded: "يلزم رمز",
        linkNeeded: "يلزم الربط",
        cliFinished: "اكتمل CLI",
        cliFailed: "فشل CLI",
        unconfirmed: "غير مؤكد",
      },
      blocker: {
        replit: "لا توجد أداة سطر أوامر للنشر؛ تتم عمليات النشر من مساحة عمل Replit.",
        ready: "جاهز للنشر من هذا الكمبيوتر.",
        installCli: "ثبّت CLI الخاص بـ {{provider}} على هذا الكمبيوتر.",
        signIn: "سجّل الدخول إلى {{provider}} على كمبيوتر النشر.",
        saveToken: "احفظ رمز وصول {{provider}} لهذا المشروع.",
        link: "اربط هذا المشروع باستخدام أداة سطر أوامر المزوّد.",
        finish: "أكمل الإعداد على هذا الكمبيوتر.",
      },
      error: {
        request:
          "تعذّر على الكمبيوتر إكمال هذا الطلب. تحقق من اتصاله وصلاحية النشر لديك، ثم حاول مرة أخرى.",
      },
      result: {
        title: "اكتمل الأمر",
        reportedBy: "أبلغ عنه {{provider}}",
        openSite: "فتح الموقع",
        openFailed: "تعذّر فتح المتصفح. انسخ الرابط أعلاه.",
        unverified:
          "لم يتحقق Amble من إمكانية الوصول إلى هذا العنوان. لوحة تحكم المزوّد هي المرجع للموقع المنشور ونطاقه وإعداداته.",
        reviewAnother: "مراجعة نشر آخر",
      },
      guided: {
        title: "النشر من مساحة عمل المزوّد",
        configured:
          "اكتشف Amble إعداد Replit لهذا المشروع. لا توجد في Replit أداة سطر أوامر للنشر، لذا تتم عمليات النشر من مساحة عمل Replit: اربط هذا المستودع ثم استخدم Deploy هناك.",
        notConfigured:
          "لا توجد في Replit أداة سطر أوامر للنشر. اربط هذا المستودع بـ Replit واستخدم Deploy في مساحة عمل Replit.",
        openReplit: "فتح Replit",
        openFailed: "تعذّر فتح المتصفح. زر replit.com لفتح مساحة عملك.",
      },
      checkAgain: "تحقق مرة أخرى",
      step: {
        config: {
          title: "إعداد المشروع",
          found: "تم العثور على {{paths}}.",
          none: "لم يُعثر على ملف إعداد. يقوم CLI الخاص بـ {{provider}} بنشر هذا المشروع بإعداداته الافتراضية.",
        },
        cli: {
          title: "أداة سطر الأوامر",
          available: "الأمر {{command}} متاح على هذا الكمبيوتر.",
          missing: "CLI الخاص بـ {{provider}} غير مثبّت. يؤدي تثبيته إلى تنزيل الأداة من npm.",
          install: "تثبيت CLI الخاص بـ {{provider}}",
        },
        account: {
          hint: "سجّل الدخول عبر متصفح المزوّد على كمبيوتر النشر. الاتصال لا ينشر تطبيقك.",
          signedIn:
            "تم تسجيل الدخول إلى CLI الخاص بـ {{provider}} على هذا الكمبيوتر. ستعيد عمليات النشر اللاحقة استخدام هذا الدخول.",
          tokenSaved: "يستخدم هذا المشروع رمز وصول محفوظًا. سجّل الدخول لاستخدام حساب CLI بدلًا منه.",
          title: "حساب المزوّد",
          tokenTitle: "رمز الوصول",
          useSignIn: "استخدام تسجيل الدخول إلى {{provider}}",
          signIn: "تسجيل الدخول إلى {{provider}}",
          advanced: "متقدم: رمز الوصول",
        },
        destination: {
          change: "تغيير المشروع الوجهة",
          choose: "اختيار المشروع الوجهة",
          title: "المشروع الوجهة",
          linked: "مساحة العمل هذه مرتبطة بمشروع لدى المزوّد.",
          unlinked: "اختر المشروع الذي سيستقبل هذا التطبيق وتحديثاته المستقبلية.",
        },
      },
      token: {
        saved: "يوجد رمز محفوظ لهذا المشروع على هذا الكمبيوتر.",
        create:
          "أنشئ رمز وصول لـ {{provider}} ثم الصقه هنا. يُخزَّن ضمن .amble/store/ ولا يُرفع إلى Amble أبدًا.",
        placeholder: "رمز {{provider}}",
        label: "رمز وصول {{provider}}",
        save: "حفظ الرمز",
        saveFailed: "تعذّر حفظ الرمز. أعد الاتصال بالكمبيوتر وحاول مرة أخرى.",
      },
      review: {
        title: "مراجعة",
        destination: "الوجهة",
        providerProject: "مشروع المزوّد",
        source: "المصدر",
        currentWorkspace: "مساحة العمل الحالية",
        notice: "تعمل أداة سطر أوامر {{provider}} على كمبيوترك. قد يجعل ذلك النشر متاحًا للعامة.",
        ack: "أفهم أن هذا ينشر المشروع الحالي على {{provider}} وأن النتيجة قد تكون متاحة للعامة.",
        recheck: "تحققت من المزوّد — أعد التحقق",
      },
      connection: {
        opening: "جارٍ فتح إعداد المزوّد...",
        openFor: "إعداد المزوّد مفتوح لـ {{provider}}. اختر هذا المزوّد لإكماله أو إلغائه.",
        title: "إعداد المزوّد",
        cancel: "إلغاء إعداد المزوّد",
        finished: "اكتمل إعداد المزوّد. راجع الاتصال قبل النشر.",
        inactive: "لم يعد إعداد المزوّد نشطًا. تحقق من الاتصال قبل بدئه مرة أخرى.",
        failed: "لم يكتمل إعداد المزوّد. تحقق من الاتصال وحاول مرة أخرى.",
        checkFailed: "تعذّر التحقق من إعداد المزوّد. أعد الاتصال بكمبيوتر النشر وتحقق مرة أخرى.",
        connectionChanged: "تغيّر الاتصال. تحقق من إعداد المزوّد على الكمبيوتر قبل بدئه مرة أخرى.",
        confirmFailed: "تعذّر تأكيد إعداد المزوّد. تحقق من الكمبيوتر قبل بدئه مرة أخرى.",
      },
      deploy: {
        label: "النشر على {{provider}}",
        deploying: "جارٍ النشر...",
        checkFirst: "تحقق من المزوّد قبل إعادة المحاولة",
        confirmHint: "أكّد الإشعار أعلاه لتفعيل Deploy.",
        unknown:
          "النتيجة غير معروفة. قد يكون النشر لا يزال جاريًا. تحقق من لوحة تحكم المزوّد قبل المحاولة مرة أخرى.",
      },
      outcome: {
        failed: "فشل النشر",
        unknown: "نتيجة النشر غير معروفة",
      },
      install: {
        failed: "تعذّر تأكيد التثبيت. تحقق من المتطلبات ثم حاول مرة أخرى.",
      },
      connect: {
        title: "اتصل للنشر",
        description: "اربط مساحة العمل هذه بكمبيوترك ثم أعد فتح النشر.",
      },
      inspect: {
        failed: "تعذّر التحقق من مزوّدي الاستضافة",
        retry: "حاول مرة أخرى",
        checking: "جارٍ التحقق من مزوّدي الاستضافة...",
      },
      empty: {
        title: "لا يوجد مزوّدو استضافة مدعومون",
        hint: "لم يُبلغ هذا الكمبيوتر عن Vercel أو Netlify أو Railway أو Replit لهذا المشروع.",
      },
      title: "استضافة الويب",
      subtitle: "انشر تطبيق الويب باستخدام مزوّد مدعوم.",
      providers: "مزوّد الاستضافة",
    },
  },
  en: {
    web: {
      badge: {
        found: "Found",
        optional: "Optional",
        ready: "Ready",
        needed: "Needed",
        connected: "Connected",
        linked: "Linked",
        guided: "Guided",
        cliNeeded: "CLI needed",
        signInNeeded: "Sign in needed",
        tokenNeeded: "Token needed",
        linkNeeded: "Link needed",
        cliFinished: "CLI finished",
        cliFailed: "CLI failed",
        unconfirmed: "Unconfirmed",
      },
      blocker: {
        replit: "No deploy command-line tool; deployments run from the Replit workspace.",
        ready: "Ready to deploy from this computer.",
        installCli: "Install the {{provider}} CLI on this computer.",
        signIn: "Sign in to {{provider}} on the publishing computer.",
        saveToken: "Save a {{provider}} access token for this project.",
        link: "Link this project with the provider's command-line tool.",
        finish: "Finish setup on this computer.",
      },
      error: {
        request:
          "The computer couldn't complete this request. Check its connection and your publishing access, then try again.",
      },
      result: {
        title: "Command finished",
        reportedBy: "Reported by {{provider}}",
        openSite: "Open site",
        openFailed: "Couldn't open the browser. Copy the URL above.",
        unverified:
          "Amble has not checked that this address is reachable. The provider dashboard is the source of truth for the live site, its domain and its settings.",
        reviewAnother: "Review another deployment",
      },
      guided: {
        title: "Deploy from the provider workspace",
        configured:
          "Amble detected this project's Replit configuration. Replit has no deploy command-line tool, so deployments run from the Replit workspace: connect this repository, then use Deploy there.",
        notConfigured:
          "Replit has no deploy command-line tool. Connect this repository to Replit and use Deploy in the Replit workspace.",
        openReplit: "Open Replit",
        openFailed: "Couldn't open the browser. Visit replit.com to open your workspace.",
      },
      checkAgain: "Check again",
      step: {
        config: {
          title: "Project configuration",
          found: "Found {{paths}}.",
          none: "No configuration file found. The {{provider}} CLI deploys this project with its own defaults.",
        },
        cli: {
          title: "Command-line tool",
          available: "The {{command}} command is available on this computer.",
          missing:
            "The {{provider}} CLI is not installed. Installing it downloads the tool from npm.",
          install: "Install the {{provider}} CLI",
        },
        account: {
          hint: "Sign in through the provider's browser on the publishing computer. Connecting does not publish your app.",
          signedIn:
            "The {{provider}} CLI is signed in on this computer. Later publishes reuse this login.",
          tokenSaved:
            "This project uses a saved access token. Sign in to use the CLI account instead.",
          title: "Provider account",
          tokenTitle: "Access token",
          useSignIn: "Use {{provider}} sign-in",
          signIn: "Sign in to {{provider}}",
          advanced: "Advanced: access token",
        },
        destination: {
          change: "Change destination project",
          choose: "Choose destination project",
          title: "Destination project",
          linked: "This workspace is linked to a provider project.",
          unlinked: "Choose the project that should receive this app and its future updates.",
        },
      },
      token: {
        saved: "A token is saved for this project on this computer.",
        create:
          "Create a {{provider}} access token, then paste it here. It is stored under .amble/store/ and never uploaded to Amble.",
        placeholder: "{{provider}} token",
        label: "{{provider}} access token",
        save: "Save token",
        saveFailed: "Couldn't save the token. Reconnect to your computer and try again.",
      },
      review: {
        title: "Review",
        destination: "Destination",
        providerProject: "Provider project",
        source: "Source",
        currentWorkspace: "Current workspace",
        notice:
          "The {{provider}} command-line tool runs on your computer. This can make the deployment publicly reachable.",
        ack: "I understand this deploys the current project to {{provider}} and the result can be publicly reachable.",
        recheck: "I checked the provider — re-check",
      },
      connection: {
        opening: "Opening provider setup...",
        openFor:
          "Provider setup is open for {{provider}}. Select that provider to finish or cancel it.",
        title: "Provider setup",
        cancel: "Cancel provider setup",
        finished: "Provider setup finished. Review the connection before publishing.",
        inactive:
          "Provider setup is no longer active. Check the connection before starting it again.",
        failed: "Provider setup did not finish. Check the connection and try again.",
        checkFailed:
          "Could not check provider setup. Reconnect to the publishing computer and check again.",
        connectionChanged:
          "The connection changed. Check provider setup on the computer before starting it again.",
        confirmFailed:
          "Could not confirm provider setup. Check the computer before starting it again.",
      },
      deploy: {
        label: "Deploy to {{provider}}",
        deploying: "Deploying...",
        checkFirst: "Check the provider before retrying",
        confirmHint: "Confirm the notice above to enable Deploy.",
        unknown:
          "The result is unknown. The deployment may still be running. Check the provider dashboard before trying again.",
      },
      outcome: {
        failed: "Deployment failed",
        unknown: "Deployment result unknown",
      },
      install: {
        failed: "Couldn't confirm the installation. Check the requirements, then try again.",
      },
      connect: {
        title: "Connect to publish",
        description: "Connect this workspace to your computer, then reopen Publish.",
      },
      inspect: {
        failed: "Could not check hosting providers",
        retry: "Try again",
        checking: "Checking hosting providers...",
      },
      empty: {
        title: "No supported hosting providers",
        hint: "This computer reported none of Vercel, Netlify, Railway or Replit for this project.",
      },
      title: "Web hosting",
      subtitle: "Deploy your web app using a supported provider.",
      providers: "Hosting provider",
    },
  },
  es: {
    web: {
      badge: {
        found: "Encontrado",
        optional: "Opcional",
        ready: "Listo",
        needed: "Necesario",
        connected: "Conectado",
        linked: "Vinculado",
        guided: "Guiado",
        cliNeeded: "Falta la CLI",
        signInNeeded: "Falta iniciar sesión",
        tokenNeeded: "Falta el token",
        linkNeeded: "Falta vincular",
        cliFinished: "CLI terminada",
        cliFailed: "CLI con error",
        unconfirmed: "Sin confirmar",
      },
      blocker: {
        replit:
          "No hay herramienta de línea de comandos para desplegar; los despliegues se hacen desde el espacio de trabajo de Replit.",
        ready: "Listo para desplegar desde este equipo.",
        installCli: "Instala la CLI de {{provider}} en este equipo.",
        signIn: "Inicia sesión en {{provider}} en el equipo de publicación.",
        saveToken: "Guarda un token de acceso de {{provider}} para este proyecto.",
        link: "Vincula este proyecto con la herramienta de línea de comandos del proveedor.",
        finish: "Termina la configuración en este equipo.",
      },
      error: {
        request:
          "El equipo no pudo completar esta solicitud. Revisa su conexión y tu acceso de publicación, e inténtalo de nuevo.",
      },
      result: {
        title: "Comando terminado",
        reportedBy: "Informado por {{provider}}",
        openSite: "Abrir sitio",
        openFailed: "No se pudo abrir el navegador. Copia la URL de arriba.",
        unverified:
          "Amble no ha comprobado que esta dirección sea accesible. El panel del proveedor es la fuente de verdad del sitio en vivo, su dominio y su configuración.",
        reviewAnother: "Revisar otro despliegue",
      },
      guided: {
        title: "Despliega desde el espacio de trabajo del proveedor",
        configured:
          "Amble detectó la configuración de Replit de este proyecto. Replit no tiene herramienta de línea de comandos para desplegar, así que los despliegues se hacen desde su espacio de trabajo: conecta este repositorio y usa Deploy allí.",
        notConfigured:
          "Replit no tiene herramienta de línea de comandos para desplegar. Conecta este repositorio a Replit y usa Deploy en el espacio de trabajo de Replit.",
        openReplit: "Abrir Replit",
        openFailed:
          "No se pudo abrir el navegador. Visita replit.com para abrir tu espacio de trabajo.",
      },
      checkAgain: "Comprobar de nuevo",
      step: {
        config: {
          title: "Configuración del proyecto",
          found: "Encontrado: {{paths}}.",
          none: "No se encontró ningún archivo de configuración. La CLI de {{provider}} despliega este proyecto con sus valores predeterminados.",
        },
        cli: {
          title: "Herramienta de línea de comandos",
          available: "El comando {{command}} está disponible en este equipo.",
          missing:
            "La CLI de {{provider}} no está instalada. Al instalarla se descarga la herramienta desde npm.",
          install: "Instalar la CLI de {{provider}}",
        },
        account: {
          hint: "Inicia sesión desde el navegador del proveedor en el equipo de publicación. Conectar no publica tu app.",
          signedIn:
            "La CLI de {{provider}} tiene la sesión iniciada en este equipo. Las próximas publicaciones reutilizarán este inicio de sesión.",
          tokenSaved:
            "Este proyecto usa un token de acceso guardado. Inicia sesión para usar la cuenta de la CLI en su lugar.",
          title: "Cuenta del proveedor",
          tokenTitle: "Token de acceso",
          useSignIn: "Usar inicio de sesión de {{provider}}",
          signIn: "Iniciar sesión en {{provider}}",
          advanced: "Avanzado: token de acceso",
        },
        destination: {
          change: "Cambiar proyecto de destino",
          choose: "Elegir proyecto de destino",
          title: "Proyecto de destino",
          linked: "Este espacio de trabajo está vinculado a un proyecto del proveedor.",
          unlinked: "Elige el proyecto que recibirá esta app y sus futuras actualizaciones.",
        },
      },
      token: {
        saved: "Hay un token guardado para este proyecto en este equipo.",
        create:
          "Crea un token de acceso de {{provider}} y pégalo aquí. Se guarda en .amble/store/ y nunca se sube an Amble.",
        placeholder: "Token de {{provider}}",
        label: "Token de acceso de {{provider}}",
        save: "Guardar token",
        saveFailed:
          "No se pudo guardar el token. Vuelve a conectar con tu equipo e inténtalo de nuevo.",
      },
      review: {
        title: "Revisión",
        destination: "Destino",
        providerProject: "Proyecto del proveedor",
        source: "Origen",
        currentWorkspace: "Espacio de trabajo actual",
        notice:
          "La herramienta de línea de comandos de {{provider}} se ejecuta en tu equipo. Esto puede hacer que el despliegue sea accesible públicamente.",
        ack: "Entiendo que esto despliega el proyecto actual en {{provider}} y que el resultado puede ser accesible públicamente.",
        recheck: "He revisado el proveedor: volver a comprobar",
      },
      connection: {
        opening: "Abriendo la configuración del proveedor...",
        openFor:
          "La configuración del proveedor está abierta para {{provider}}. Selecciona ese proveedor para terminarla o cancelarla.",
        title: "Configuración del proveedor",
        cancel: "Cancelar la configuración del proveedor",
        finished:
          "La configuración del proveedor ha terminado. Revisa la conexión antes de publicar.",
        inactive:
          "La configuración del proveedor ya no está activa. Comprueba la conexión antes de volver a iniciarla.",
        failed:
          "La configuración del proveedor no terminó. Comprueba la conexión e inténtalo de nuevo.",
        checkFailed:
          "No se pudo comprobar la configuración del proveedor. Vuelve a conectar con el equipo de publicación y comprueba de nuevo.",
        connectionChanged:
          "La conexión cambió. Comprueba la configuración del proveedor en el equipo antes de volver a iniciarla.",
        confirmFailed:
          "No se pudo confirmar la configuración del proveedor. Comprueba el equipo antes de volver a iniciarla.",
      },
      deploy: {
        label: "Desplegar en {{provider}}",
        deploying: "Desplegando...",
        checkFirst: "Revisa el proveedor antes de reintentar",
        confirmHint: "Confirma el aviso de arriba para activar Deploy.",
        unknown:
          "Se desconoce el resultado. Es posible que el despliegue siga en curso. Revisa el panel del proveedor antes de volver a intentarlo.",
      },
      outcome: {
        failed: "Error en el despliegue",
        unknown: "Resultado del despliegue desconocido",
      },
      install: {
        failed: "No se pudo confirmar la instalación. Revisa los requisitos e inténtalo de nuevo.",
      },
      connect: {
        title: "Conéctate para publicar",
        description: "Conecta este espacio de trabajo a tu equipo y vuelve a abrir Publicar.",
      },
      inspect: {
        failed: "No se pudieron comprobar los proveedores de alojamiento",
        retry: "Reintentar",
        checking: "Comprobando proveedores de alojamiento...",
      },
      empty: {
        title: "No hay proveedores de alojamiento compatibles",
        hint: "Este equipo no ha informado de ninguno de Vercel, Netlify, Railway ni Replit para este proyecto.",
      },
      title: "Alojamiento web",
      subtitle: "Despliega tu app web con un proveedor compatible.",
      providers: "Proveedor de alojamiento",
    },
  },
  fr: {
    web: {
      badge: {
        found: "Trouvé",
        optional: "Facultatif",
        ready: "Prêt",
        needed: "Requis",
        connected: "Connecté",
        linked: "Lié",
        guided: "Guidé",
        cliNeeded: "CLI requise",
        signInNeeded: "Connexion requise",
        tokenNeeded: "Jeton requis",
        linkNeeded: "Liaison requise",
        cliFinished: "CLI terminée",
        cliFailed: "CLI en échec",
        unconfirmed: "Non confirmé",
      },
      blocker: {
        replit:
          "Aucun outil de ligne de commande pour déployer ; les déploiements se font depuis l'espace de travail Replit.",
        ready: "Prêt à déployer depuis cet ordinateur.",
        installCli: "Installez la CLI {{provider}} sur cet ordinateur.",
        signIn: "Connectez-vous à {{provider}} sur l'ordinateur de publication.",
        saveToken: "Enregistrez un jeton d'accès {{provider}} pour ce projet.",
        link: "Liez ce projet avec l'outil de ligne de commande du fournisseur.",
        finish: "Terminez la configuration sur cet ordinateur.",
      },
      error: {
        request:
          "L'ordinateur n'a pas pu terminer cette requête. Vérifiez sa connexion et votre accès de publication, puis réessayez.",
      },
      result: {
        title: "Commande terminée",
        reportedBy: "Signalé par {{provider}}",
        openSite: "Ouvrir le site",
        openFailed: "Impossible d'ouvrir le navigateur. Copiez l'URL ci-dessus.",
        unverified:
          "Amble n'a pas vérifié que cette adresse est accessible. Le tableau de bord du fournisseur fait foi pour le site en ligne, son domaine et ses paramètres.",
        reviewAnother: "Examiner un autre déploiement",
      },
      guided: {
        title: "Déployer depuis l'espace de travail du fournisseur",
        configured:
          "Amble a détecté la configuration Replit de ce projet. Replit n'a pas d'outil de ligne de commande pour déployer ; les déploiements se font donc depuis l'espace de travail Replit : connectez ce dépôt, puis utilisez Deploy.",
        notConfigured:
          "Replit n'a pas d'outil de ligne de commande pour déployer. Connectez ce dépôt à Replit et utilisez Deploy dans l'espace de travail Replit.",
        openReplit: "Ouvrir Replit",
        openFailed:
          "Impossible d'ouvrir le navigateur. Rendez-vous sur replit.com pour ouvrir votre espace de travail.",
      },
      checkAgain: "Vérifier à nouveau",
      step: {
        config: {
          title: "Configuration du projet",
          found: "Trouvé : {{paths}}.",
          none: "Aucun fichier de configuration trouvé. La CLI {{provider}} déploie ce projet avec ses valeurs par défaut.",
        },
        cli: {
          title: "Outil de ligne de commande",
          available: "La commande {{command}} est disponible sur cet ordinateur.",
          missing:
            "La CLI {{provider}} n'est pas installée. Son installation télécharge l'outil depuis npm.",
          install: "Installer la CLI {{provider}}",
        },
        account: {
          hint: "Connectez-vous via le navigateur du fournisseur sur l'ordinateur de publication. La connexion ne publie pas votre app.",
          signedIn:
            "La CLI {{provider}} est connectée sur cet ordinateur. Les prochaines publications réutiliseront cette connexion.",
          tokenSaved:
            "Ce projet utilise un jeton d'accès enregistré. Connectez-vous pour utiliser plutôt le compte de la CLI.",
          title: "Compte du fournisseur",
          tokenTitle: "Jeton d'accès",
          useSignIn: "Utiliser la connexion {{provider}}",
          signIn: "Se connecter à {{provider}}",
          advanced: "Avancé : jeton d'accès",
        },
        destination: {
          change: "Changer le projet de destination",
          choose: "Choisir le projet de destination",
          title: "Projet de destination",
          linked: "Cet espace de travail est lié à un projet du fournisseur.",
          unlinked: "Choisissez le projet qui doit recevoir cette app et ses futures mises à jour.",
        },
      },
      token: {
        saved: "Un jeton est enregistré pour ce projet sur cet ordinateur.",
        create:
          "Créez un jeton d'accès {{provider}}, puis collez-le ici. Il est stocké dans .amble/store/ et jamais envoyé à Amble.",
        placeholder: "Jeton {{provider}}",
        label: "Jeton d'accès {{provider}}",
        save: "Enregistrer le jeton",
        saveFailed:
          "Impossible d'enregistrer le jeton. Reconnectez-vous à votre ordinateur et réessayez.",
      },
      review: {
        title: "Vérification",
        destination: "Destination",
        providerProject: "Projet du fournisseur",
        source: "Source",
        currentWorkspace: "Espace de travail actuel",
        notice:
          "L'outil de ligne de commande {{provider}} s'exécute sur votre ordinateur. Le déploiement peut devenir accessible publiquement.",
        ack: "Je comprends que cela déploie le projet actuel sur {{provider}} et que le résultat peut être accessible publiquement.",
        recheck: "J'ai vérifié le fournisseur : revérifier",
      },
      connection: {
        opening: "Ouverture de la configuration du fournisseur...",
        openFor:
          "La configuration du fournisseur est ouverte pour {{provider}}. Sélectionnez ce fournisseur pour la terminer ou l'annuler.",
        title: "Configuration du fournisseur",
        cancel: "Annuler la configuration du fournisseur",
        finished:
          "La configuration du fournisseur est terminée. Vérifiez la connexion avant de publier.",
        inactive:
          "La configuration du fournisseur n'est plus active. Vérifiez la connexion avant de la relancer.",
        failed:
          "La configuration du fournisseur n'a pas abouti. Vérifiez la connexion et réessayez.",
        checkFailed:
          "Impossible de vérifier la configuration du fournisseur. Reconnectez-vous à l'ordinateur de publication et vérifiez à nouveau.",
        connectionChanged:
          "La connexion a changé. Vérifiez la configuration du fournisseur sur l'ordinateur avant de la relancer.",
        confirmFailed:
          "Impossible de confirmer la configuration du fournisseur. Vérifiez l'ordinateur avant de la relancer.",
      },
      deploy: {
        label: "Déployer sur {{provider}}",
        deploying: "Déploiement...",
        checkFirst: "Vérifiez le fournisseur avant de réessayer",
        confirmHint: "Confirmez l'avis ci-dessus pour activer Deploy.",
        unknown:
          "Le résultat est inconnu. Le déploiement est peut-être encore en cours. Consultez le tableau de bord du fournisseur avant de réessayer.",
      },
      outcome: {
        failed: "Échec du déploiement",
        unknown: "Résultat du déploiement inconnu",
      },
      install: {
        failed: "Impossible de confirmer l'installation. Vérifiez les prérequis, puis réessayez.",
      },
      connect: {
        title: "Connectez-vous pour publier",
        description: "Connectez cet espace de travail à votre ordinateur, puis rouvrez Publier.",
      },
      inspect: {
        failed: "Impossible de vérifier les hébergeurs",
        retry: "Réessayer",
        checking: "Vérification des hébergeurs...",
      },
      empty: {
        title: "Aucun hébergeur pris en charge",
        hint: "Cet ordinateur n'a signalé ni Vercel, ni Netlify, ni Railway, ni Replit pour ce projet.",
      },
      title: "Hébergement web",
      subtitle: "Déployez votre app web avec un fournisseur pris en charge.",
      providers: "Fournisseur d'hébergement",
    },
  },
  ja: {
    web: {
      badge: {
        found: "検出済み",
        optional: "任意",
        ready: "準備完了",
        needed: "必要",
        connected: "接続済み",
        linked: "リンク済み",
        guided: "ガイド付き",
        cliNeeded: "CLIが必要",
        signInNeeded: "サインインが必要",
        tokenNeeded: "トークンが必要",
        linkNeeded: "リンクが必要",
        cliFinished: "CLI完了",
        cliFailed: "CLI失敗",
        unconfirmed: "未確認",
      },
      blocker: {
        replit:
          "デプロイ用のコマンドラインツールはありません。デプロイはReplitワークスペースから行います。",
        ready: "このコンピュータからデプロイできます。",
        installCli: "このコンピュータに{{provider}} CLIをインストールしてください。",
        signIn: "公開用コンピュータで{{provider}}にサインインしてください。",
        saveToken: "このプロジェクト用に{{provider}}のアクセストークンを保存してください。",
        link: "プロバイダーのコマンドラインツールでこのプロジェクトをリンクしてください。",
        finish: "このコンピュータでセットアップを完了してください。",
      },
      error: {
        request:
          "コンピュータがこのリクエストを完了できませんでした。接続と公開アクセスを確認して、もう一度お試しください。",
      },
      result: {
        title: "コマンドが完了しました",
        reportedBy: "{{provider}}からの報告",
        openSite: "サイトを開く",
        openFailed: "ブラウザを開けませんでした。上のURLをコピーしてください。",
        unverified:
          "Ambleはこのアドレスに到達できるかを確認していません。公開中のサイト、ドメイン、設定についてはプロバイダーのダッシュボードが正となります。",
        reviewAnother: "別のデプロイを確認",
      },
      guided: {
        title: "プロバイダーのワークスペースからデプロイ",
        configured:
          "AmbleはこのプロジェクトのReplit設定を検出しました。Replitにはデプロイ用のコマンドラインツールがないため、デプロイはReplitワークスペースから行います。このリポジトリを接続し、そこでDeployを使用してください。",
        notConfigured:
          "Replitにはデプロイ用のコマンドラインツールがありません。このリポジトリをReplitに接続し、ReplitワークスペースでDeployを使用してください。",
        openReplit: "Replitを開く",
        openFailed:
          "ブラウザを開けませんでした。replit.comにアクセスしてワークスペースを開いてください。",
      },
      checkAgain: "再確認",
      step: {
        config: {
          title: "プロジェクト設定",
          found: "{{paths}}が見つかりました。",
          none: "設定ファイルが見つかりません。{{provider}} CLIはこのプロジェクトを既定の設定でデプロイします。",
        },
        cli: {
          title: "コマンドラインツール",
          available: "{{command}}コマンドはこのコンピュータで使用できます。",
          missing:
            "{{provider}} CLIはインストールされていません。インストールするとnpmからツールをダウンロードします。",
          install: "{{provider}} CLIをインストール",
        },
        account: {
          hint: "公開用コンピュータでプロバイダーのブラウザからサインインしてください。接続してもアプリは公開されません。",
          signedIn:
            "このコンピュータで{{provider}} CLIにサインイン済みです。以後の公開でもこのログインを再利用します。",
          tokenSaved:
            "このプロジェクトは保存済みのアクセストークンを使用しています。代わりにCLIアカウントを使うにはサインインしてください。",
          title: "プロバイダーアカウント",
          tokenTitle: "アクセストークン",
          useSignIn: "{{provider}}のサインインを使用",
          signIn: "{{provider}}にサインイン",
          advanced: "詳細設定：アクセストークン",
        },
        destination: {
          change: "デプロイ先プロジェクトを変更",
          choose: "デプロイ先プロジェクトを選択",
          title: "デプロイ先プロジェクト",
          linked: "このワークスペースはプロバイダーのプロジェクトにリンクされています。",
          unlinked: "このアプリと今後のアップデートを受け取るプロジェクトを選択してください。",
        },
      },
      token: {
        saved: "このコンピュータに、このプロジェクト用のトークンが保存されています。",
        create:
          "{{provider}}のアクセストークンを作成し、ここに貼り付けてください。.amble/store/に保存され、Ambleにはアップロードされません。",
        placeholder: "{{provider}}トークン",
        label: "{{provider}}アクセストークン",
        save: "トークンを保存",
        saveFailed:
          "トークンを保存できませんでした。コンピュータに再接続して、もう一度お試しください。",
      },
      review: {
        title: "確認",
        destination: "デプロイ先",
        providerProject: "プロバイダーのプロジェクト",
        source: "ソース",
        currentWorkspace: "現在のワークスペース",
        notice:
          "{{provider}}のコマンドラインツールがお使いのコンピュータで実行されます。デプロイが一般に公開される可能性があります。",
        ack: "現在のプロジェクトを{{provider}}にデプロイし、結果が一般に公開される可能性があることを理解しました。",
        recheck: "プロバイダーを確認しました：再確認",
      },
      connection: {
        opening: "プロバイダーのセットアップを開いています...",
        openFor:
          "{{provider}}のプロバイダーセットアップが開いています。完了またはキャンセルするには、そのプロバイダーを選択してください。",
        title: "プロバイダーのセットアップ",
        cancel: "プロバイダーのセットアップをキャンセル",
        finished: "プロバイダーのセットアップが完了しました。公開する前に接続を確認してください。",
        inactive:
          "プロバイダーのセットアップは有効ではなくなりました。もう一度開始する前に接続を確認してください。",
        failed:
          "プロバイダーのセットアップが完了しませんでした。接続を確認して、もう一度お試しください。",
        checkFailed:
          "プロバイダーのセットアップを確認できませんでした。公開用コンピュータに再接続して、もう一度確認してください。",
        connectionChanged:
          "接続が変更されました。もう一度開始する前に、コンピュータでプロバイダーのセットアップを確認してください。",
        confirmFailed:
          "プロバイダーのセットアップを確認できませんでした。もう一度開始する前に、コンピュータを確認してください。",
      },
      deploy: {
        label: "{{provider}}にデプロイ",
        deploying: "デプロイ中...",
        checkFirst: "再試行する前にプロバイダーを確認してください",
        confirmHint: "上の通知を確認すると、Deployが有効になります。",
        unknown:
          "結果は不明です。デプロイがまだ実行中の可能性があります。再試行する前にプロバイダーのダッシュボードを確認してください。",
      },
      outcome: {
        failed: "デプロイに失敗しました",
        unknown: "デプロイ結果が不明です",
      },
      install: {
        failed: "インストールを確認できませんでした。要件を確認して、もう一度お試しください。",
      },
      connect: {
        title: "公開するには接続してください",
        description: "このワークスペースをコンピュータに接続してから、公開を開き直してください。",
      },
      inspect: {
        failed: "ホスティングプロバイダーを確認できませんでした",
        retry: "再試行",
        checking: "ホスティングプロバイダーを確認しています...",
      },
      empty: {
        title: "対応するホスティングプロバイダーがありません",
        hint: "このコンピュータは、このプロジェクトについてVercel、Netlify、Railway、Replitのいずれも報告しませんでした。",
      },
      title: "Webホスティング",
      subtitle: "対応プロバイダーを使ってWebアプリをデプロイします。",
      providers: "ホスティングプロバイダー",
    },
  },
  ko: {
    web: {
      badge: {
        found: "발견됨",
        optional: "선택 사항",
        ready: "준비됨",
        needed: "필요",
        connected: "연결됨",
        linked: "연동됨",
        guided: "안내형",
        cliNeeded: "CLI 필요",
        signInNeeded: "로그인 필요",
        tokenNeeded: "토큰 필요",
        linkNeeded: "연결 필요",
        cliFinished: "CLI 완료",
        cliFailed: "CLI 실패",
        unconfirmed: "확인되지 않음",
      },
      blocker: {
        replit: "배포용 명령줄 도구가 없습니다. 배포는 Replit 작업 공간에서 진행됩니다.",
        ready: "이 컴퓨터에서 배포할 준비가 되었습니다.",
        installCli: "이 컴퓨터에 {{provider}} CLI를 설치하세요.",
        signIn: "게시 컴퓨터에서 {{provider}}에 로그인하세요.",
        saveToken: "이 프로젝트용 {{provider}} 액세스 토큰을 저장하세요.",
        link: "공급자의 명령줄 도구로 이 프로젝트를 연결하세요.",
        finish: "이 컴퓨터에서 설정을 마치세요.",
      },
      error: {
        request:
          "컴퓨터가 이 요청을 완료하지 못했습니다. 연결과 게시 권한을 확인한 뒤 다시 시도하세요.",
      },
      result: {
        title: "명령 완료",
        reportedBy: "{{provider}}에서 보고함",
        openSite: "사이트 열기",
        openFailed: "브라우저를 열 수 없습니다. 위의 URL을 복사하세요.",
        unverified:
          "Amble는 이 주소에 접속할 수 있는지 확인하지 않았습니다. 라이브 사이트와 도메인, 설정은 공급자 대시보드가 기준입니다.",
        reviewAnother: "다른 배포 검토",
      },
      guided: {
        title: "공급자 작업 공간에서 배포",
        configured:
          "Amble가 이 프로젝트의 Replit 구성을 감지했습니다. Replit에는 배포용 명령줄 도구가 없으므로 배포는 Replit 작업 공간에서 진행됩니다. 이 저장소를 연결한 뒤 그곳에서 Deploy를 사용하세요.",
        notConfigured:
          "Replit에는 배포용 명령줄 도구가 없습니다. 이 저장소를 Replit에 연결하고 Replit 작업 공간에서 Deploy를 사용하세요.",
        openReplit: "Replit 열기",
        openFailed: "브라우저를 열 수 없습니다. replit.com에 접속해 작업 공간을 여세요.",
      },
      checkAgain: "다시 확인",
      step: {
        config: {
          title: "프로젝트 구성",
          found: "{{paths}}을(를) 찾았습니다.",
          none: "구성 파일이 없습니다. {{provider}} CLI는 기본값으로 이 프로젝트를 배포합니다.",
        },
        cli: {
          title: "명령줄 도구",
          available: "{{command}} 명령을 이 컴퓨터에서 사용할 수 있습니다.",
          missing:
            "{{provider}} CLI가 설치되어 있지 않습니다. 설치하면 npm에서 도구를 다운로드합니다.",
          install: "{{provider}} CLI 설치",
        },
        account: {
          hint: "게시 컴퓨터에서 공급자의 브라우저로 로그인하세요. 연결해도 앱이 게시되지는 않습니다.",
          signedIn:
            "이 컴퓨터에서 {{provider}} CLI에 로그인되어 있습니다. 이후 게시에서도 이 로그인을 재사용합니다.",
          tokenSaved:
            "이 프로젝트는 저장된 액세스 토큰을 사용합니다. 대신 CLI 계정을 사용하려면 로그인하세요.",
          title: "공급자 계정",
          tokenTitle: "액세스 토큰",
          useSignIn: "{{provider}} 로그인 사용",
          signIn: "{{provider}}에 로그인",
          advanced: "고급: 액세스 토큰",
        },
        destination: {
          change: "대상 프로젝트 변경",
          choose: "대상 프로젝트 선택",
          title: "대상 프로젝트",
          linked: "이 작업 공간은 공급자 프로젝트에 연결되어 있습니다.",
          unlinked: "이 앱과 이후 업데이트를 받을 프로젝트를 선택하세요.",
        },
      },
      token: {
        saved: "이 컴퓨터에 이 프로젝트용 토큰이 저장되어 있습니다.",
        create:
          "{{provider}} 액세스 토큰을 만들어 여기에 붙여 넣으세요. .amble/store/에 저장되며 Amble에는 업로드되지 않습니다.",
        placeholder: "{{provider}} 토큰",
        label: "{{provider}} 액세스 토큰",
        save: "토큰 저장",
        saveFailed: "토큰을 저장할 수 없습니다. 컴퓨터에 다시 연결한 뒤 다시 시도하세요.",
      },
      review: {
        title: "검토",
        destination: "대상",
        providerProject: "공급자 프로젝트",
        source: "소스",
        currentWorkspace: "현재 작업 공간",
        notice:
          "{{provider}} 명령줄 도구가 내 컴퓨터에서 실행됩니다. 배포가 공개적으로 접근 가능해질 수 있습니다.",
        ack: "현재 프로젝트를 {{provider}}에 배포하며 결과가 공개적으로 접근 가능할 수 있음을 이해합니다.",
        recheck: "공급자를 확인했습니다. 다시 확인",
      },
      connection: {
        opening: "공급자 설정을 여는 중...",
        openFor:
          "{{provider}}의 공급자 설정이 열려 있습니다. 완료하거나 취소하려면 해당 공급자를 선택하세요.",
        title: "공급자 설정",
        cancel: "공급자 설정 취소",
        finished: "공급자 설정이 완료되었습니다. 게시하기 전에 연결을 검토하세요.",
        inactive:
          "공급자 설정이 더 이상 활성 상태가 아닙니다. 다시 시작하기 전에 연결을 확인하세요.",
        failed: "공급자 설정이 완료되지 않았습니다. 연결을 확인한 뒤 다시 시도하세요.",
        checkFailed:
          "공급자 설정을 확인할 수 없습니다. 게시 컴퓨터에 다시 연결한 뒤 다시 확인하세요.",
        connectionChanged:
          "연결이 변경되었습니다. 다시 시작하기 전에 컴퓨터에서 공급자 설정을 확인하세요.",
        confirmFailed: "공급자 설정을 확인할 수 없습니다. 다시 시작하기 전에 컴퓨터를 확인하세요.",
      },
      deploy: {
        label: "{{provider}}에 배포",
        deploying: "배포 중...",
        checkFirst: "다시 시도하기 전에 공급자를 확인하세요",
        confirmHint: "위 안내를 확인해야 Deploy를 사용할 수 있습니다.",
        unknown:
          "결과를 알 수 없습니다. 배포가 아직 진행 중일 수 있습니다. 다시 시도하기 전에 공급자 대시보드를 확인하세요.",
      },
      outcome: {
        failed: "배포 실패",
        unknown: "배포 결과 알 수 없음",
      },
      install: {
        failed: "설치를 확인할 수 없습니다. 요구 사항을 확인한 뒤 다시 시도하세요.",
      },
      connect: {
        title: "게시하려면 연결하세요",
        description: "이 작업 공간을 컴퓨터에 연결한 뒤 게시를 다시 여세요.",
      },
      inspect: {
        failed: "호스팅 공급자를 확인할 수 없습니다",
        retry: "다시 시도",
        checking: "호스팅 공급자 확인 중...",
      },
      empty: {
        title: "지원되는 호스팅 공급자 없음",
        hint: "이 컴퓨터는 이 프로젝트에 대해 Vercel, Netlify, Railway, Replit 중 어느 것도 보고하지 않았습니다.",
      },
      title: "웹 호스팅",
      subtitle: "지원되는 공급자로 웹 앱을 배포하세요.",
      providers: "호스팅 공급자",
    },
  },
  "pt-BR": {
    web: {
      badge: {
        found: "Encontrado",
        optional: "Opcional",
        ready: "Pronto",
        needed: "Necessário",
        connected: "Conectado",
        linked: "Vinculado",
        guided: "Guiado",
        cliNeeded: "CLI necessária",
        signInNeeded: "Login necessário",
        tokenNeeded: "Token necessário",
        linkNeeded: "Vínculo necessário",
        cliFinished: "CLI concluída",
        cliFailed: "CLI com falha",
        unconfirmed: "Não confirmado",
      },
      blocker: {
        replit:
          "Não há ferramenta de linha de comando para implantar; as implantações são feitas no workspace do Replit.",
        ready: "Pronto para implantar a partir deste computador.",
        installCli: "Instale a CLI do {{provider}} neste computador.",
        signIn: "Faça login no {{provider}} no computador de publicação.",
        saveToken: "Salve um token de acesso do {{provider}} para este projeto.",
        link: "Vincule este projeto à ferramenta de linha de comando do provedor.",
        finish: "Conclua a configuração neste computador.",
      },
      error: {
        request:
          "O computador não conseguiu concluir esta solicitação. Verifique a conexão e seu acesso de publicação e tente novamente.",
      },
      result: {
        title: "Comando concluído",
        reportedBy: "Informado por {{provider}}",
        openSite: "Abrir site",
        openFailed: "Não foi possível abrir o navegador. Copie a URL acima.",
        unverified:
          "O Amble não verificou se este endereço está acessível. O painel do provedor é a fonte de verdade sobre o site no ar, seu domínio e suas configurações.",
        reviewAnother: "Revisar outra implantação",
      },
      guided: {
        title: "Implante a partir do workspace do provedor",
        configured:
          "O Amble detectou a configuração do Replit neste projeto. O Replit não tem ferramenta de linha de comando para implantar, então as implantações são feitas no workspace do Replit: conecte este repositório e use Deploy lá.",
        notConfigured:
          "O Replit não tem ferramenta de linha de comando para implantar. Conecte este repositório ao Replit e use Deploy no workspace do Replit.",
        openReplit: "Abrir Replit",
        openFailed:
          "Não foi possível abrir o navegador. Acesse replit.com para abrir seu workspace.",
      },
      checkAgain: "Verificar novamente",
      step: {
        config: {
          title: "Configuração do projeto",
          found: "Encontrado: {{paths}}.",
          none: "Nenhum arquivo de configuração encontrado. A CLI do {{provider}} implanta este projeto com seus padrões.",
        },
        cli: {
          title: "Ferramenta de linha de comando",
          available: "O comando {{command}} está disponível neste computador.",
          missing:
            "A CLI do {{provider}} não está instalada. A instalação baixa a ferramenta do npm.",
          install: "Instalar a CLI do {{provider}}",
        },
        account: {
          hint: "Faça login pelo navegador do provedor no computador de publicação. Conectar não publica seu app.",
          signedIn:
            "A CLI do {{provider}} está conectada neste computador. As próximas publicações reutilizam este login.",
          tokenSaved:
            "Este projeto usa um token de acesso salvo. Faça login para usar a conta da CLI.",
          title: "Conta do provedor",
          tokenTitle: "Token de acesso",
          useSignIn: "Usar login do {{provider}}",
          signIn: "Entrar no {{provider}}",
          advanced: "Avançado: token de acesso",
        },
        destination: {
          change: "Alterar projeto de destino",
          choose: "Escolher projeto de destino",
          title: "Projeto de destino",
          linked: "Este workspace está vinculado a um projeto do provedor.",
          unlinked: "Escolha o projeto que deve receber este app e suas próximas atualizações.",
        },
      },
      token: {
        saved: "Há um token salvo para este projeto neste computador.",
        create:
          "Crie um token de acesso do {{provider}} e cole aqui. Ele fica em .amble/store/ e nunca é enviado ao Amble.",
        placeholder: "Token do {{provider}}",
        label: "Token de acesso do {{provider}}",
        save: "Salvar token",
        saveFailed:
          "Não foi possível salvar o token. Reconecte ao seu computador e tente novamente.",
      },
      review: {
        title: "Revisão",
        destination: "Destino",
        providerProject: "Projeto do provedor",
        source: "Origem",
        currentWorkspace: "Workspace atual",
        notice:
          "A ferramenta de linha de comando do {{provider}} é executada no seu computador. Isso pode tornar a implantação acessível publicamente.",
        ack: "Entendo que isso implanta o projeto atual no {{provider}} e que o resultado pode ficar acessível publicamente.",
        recheck: "Verifiquei o provedor: verificar de novo",
      },
      connection: {
        opening: "Abrindo a configuração do provedor...",
        openFor:
          "A configuração do provedor está aberta para {{provider}}. Selecione esse provedor para concluir ou cancelar.",
        title: "Configuração do provedor",
        cancel: "Cancelar configuração do provedor",
        finished: "A configuração do provedor foi concluída. Revise a conexão antes de publicar.",
        inactive:
          "A configuração do provedor não está mais ativa. Verifique a conexão antes de iniciá-la novamente.",
        failed:
          "A configuração do provedor não foi concluída. Verifique a conexão e tente novamente.",
        checkFailed:
          "Não foi possível verificar a configuração do provedor. Reconecte ao computador de publicação e verifique novamente.",
        connectionChanged:
          "A conexão mudou. Verifique a configuração do provedor no computador antes de iniciá-la novamente.",
        confirmFailed:
          "Não foi possível confirmar a configuração do provedor. Verifique o computador antes de iniciá-la novamente.",
      },
      deploy: {
        label: "Implantar no {{provider}}",
        deploying: "Implantando...",
        checkFirst: "Verifique o provedor antes de tentar novamente",
        confirmHint: "Confirme o aviso acima para ativar o Deploy.",
        unknown:
          "O resultado é desconhecido. A implantação ainda pode estar em andamento. Verifique o painel do provedor antes de tentar novamente.",
      },
      outcome: {
        failed: "Falha na implantação",
        unknown: "Resultado da implantação desconhecido",
      },
      install: {
        failed:
          "Não foi possível confirmar a instalação. Verifique os requisitos e tente novamente.",
      },
      connect: {
        title: "Conecte-se para publicar",
        description: "Conecte este workspace ao seu computador e reabra Publicar.",
      },
      inspect: {
        failed: "Não foi possível verificar os provedores de hospedagem",
        retry: "Tentar novamente",
        checking: "Verificando provedores de hospedagem...",
      },
      empty: {
        title: "Nenhum provedor de hospedagem compatível",
        hint: "Este computador não informou Vercel, Netlify, Railway nem Replit para este projeto.",
      },
      title: "Hospedagem web",
      subtitle: "Implante seu app web usando um provedor compatível.",
      providers: "Provedor de hospedagem",
    },
  },
  ru: {
    web: {
      badge: {
        found: "Найдено",
        optional: "Необязательно",
        ready: "Готово",
        needed: "Требуется",
        connected: "Подключено",
        linked: "Связано",
        guided: "С подсказками",
        cliNeeded: "Нужен CLI",
        signInNeeded: "Нужен вход",
        tokenNeeded: "Нужен токен",
        linkNeeded: "Нужна привязка",
        cliFinished: "CLI завершён",
        cliFailed: "CLI с ошибкой",
        unconfirmed: "Не подтверждено",
      },
      blocker: {
        replit:
          "Нет инструмента командной строки для развёртывания; развёртывание выполняется из рабочей области Replit.",
        ready: "Готово к развёртыванию с этого компьютера.",
        installCli: "Установите CLI {{provider}} на этом компьютере.",
        signIn: "Войдите в {{provider}} на компьютере для публикации.",
        saveToken: "Сохраните токен доступа {{provider}} для этого проекта.",
        link: "Привяжите этот проект с помощью инструмента командной строки провайдера.",
        finish: "Завершите настройку на этом компьютере.",
      },
      error: {
        request:
          "Компьютер не смог выполнить этот запрос. Проверьте его подключение и доступ к публикации, затем повторите попытку.",
      },
      result: {
        title: "Команда завершена",
        reportedBy: "Сообщено {{provider}}",
        openSite: "Открыть сайт",
        openFailed: "Не удалось открыть браузер. Скопируйте URL выше.",
        unverified:
          "Amble не проверял, доступен ли этот адрес. Панель провайдера — источник достоверных данных о работающем сайте, его домене и настройках.",
        reviewAnother: "Проверить другое развёртывание",
      },
      guided: {
        title: "Развёртывание из рабочей области провайдера",
        configured:
          "Amble обнаружил конфигурацию Replit в этом проекте. В Replit нет инструмента командной строки для развёртывания, поэтому развёртывание выполняется из рабочей области Replit: подключите этот репозиторий и нажмите Deploy там.",
        notConfigured:
          "В Replit нет инструмента командной строки для развёртывания. Подключите этот репозиторий к Replit и используйте Deploy в рабочей области Replit.",
        openReplit: "Открыть Replit",
        openFailed:
          "Не удалось открыть браузер. Перейдите на replit.com, чтобы открыть рабочую область.",
      },
      checkAgain: "Проверить снова",
      step: {
        config: {
          title: "Конфигурация проекта",
          found: "Найдено: {{paths}}.",
          none: "Файл конфигурации не найден. CLI {{provider}} развёртывает этот проект с настройками по умолчанию.",
        },
        cli: {
          title: "Инструмент командной строки",
          available: "Команда {{command}} доступна на этом компьютере.",
          missing: "CLI {{provider}} не установлен. При установке инструмент загружается из npm.",
          install: "Установить CLI {{provider}}",
        },
        account: {
          hint: "Войдите через браузер провайдера на компьютере для публикации. Подключение не публикует ваше приложение.",
          signedIn:
            "CLI {{provider}} выполнил вход на этом компьютере. Следующие публикации используют этот вход.",
          tokenSaved:
            "Этот проект использует сохранённый токен доступа. Войдите, чтобы вместо этого использовать аккаунт CLI.",
          title: "Аккаунт провайдера",
          tokenTitle: "Токен доступа",
          useSignIn: "Использовать вход {{provider}}",
          signIn: "Войти в {{provider}}",
          advanced: "Дополнительно: токен доступа",
        },
        destination: {
          change: "Сменить проект назначения",
          choose: "Выбрать проект назначения",
          title: "Проект назначения",
          linked: "Эта рабочая область связана с проектом провайдера.",
          unlinked:
            "Выберите проект, который будет получать это приложение и его будущие обновления.",
        },
      },
      token: {
        saved: "Для этого проекта на этом компьютере сохранён токен.",
        create:
          "Создайте токен доступа {{provider}} и вставьте его сюда. Он хранится в .amble/store/ и никогда не отправляется в Amble.",
        placeholder: "Токен {{provider}}",
        label: "Токен доступа {{provider}}",
        save: "Сохранить токен",
        saveFailed:
          "Не удалось сохранить токен. Переподключитесь к компьютеру и повторите попытку.",
      },
      review: {
        title: "Проверка",
        destination: "Назначение",
        providerProject: "Проект провайдера",
        source: "Источник",
        currentWorkspace: "Текущая рабочая область",
        notice:
          "Инструмент командной строки {{provider}} запускается на вашем компьютере. Развёртывание может стать общедоступным.",
        ack: "Я понимаю, что текущий проект будет развёрнут в {{provider}} и результат может быть общедоступным.",
        recheck: "Я проверил провайдера — проверить снова",
      },
      connection: {
        opening: "Открытие настройки провайдера...",
        openFor:
          "Настройка провайдера открыта для {{provider}}. Выберите этого провайдера, чтобы завершить или отменить её.",
        title: "Настройка провайдера",
        cancel: "Отменить настройку провайдера",
        finished: "Настройка провайдера завершена. Проверьте подключение перед публикацией.",
        inactive:
          "Настройка провайдера больше не активна. Проверьте подключение, прежде чем запускать её снова.",
        failed: "Настройка провайдера не завершена. Проверьте подключение и повторите попытку.",
        checkFailed:
          "Не удалось проверить настройку провайдера. Переподключитесь к компьютеру для публикации и проверьте снова.",
        connectionChanged:
          "Подключение изменилось. Проверьте настройку провайдера на компьютере, прежде чем запускать её снова.",
        confirmFailed:
          "Не удалось подтвердить настройку провайдера. Проверьте компьютер, прежде чем запускать её снова.",
      },
      deploy: {
        label: "Развернуть в {{provider}}",
        deploying: "Развёртывание...",
        checkFirst: "Проверьте провайдера, прежде чем повторять",
        confirmHint: "Подтвердите уведомление выше, чтобы включить Deploy.",
        unknown:
          "Результат неизвестен. Возможно, развёртывание ещё выполняется. Проверьте панель провайдера, прежде чем повторять.",
      },
      outcome: {
        failed: "Не удалось выполнить развёртывание",
        unknown: "Результат развёртывания неизвестен",
      },
      install: {
        failed: "Не удалось подтвердить установку. Проверьте требования и повторите попытку.",
      },
      connect: {
        title: "Подключитесь для публикации",
        description: "Подключите эту рабочую область к компьютеру и снова откройте «Публикация».",
      },
      inspect: {
        failed: "Не удалось проверить провайдеров хостинга",
        retry: "Повторить",
        checking: "Проверка провайдеров хостинга...",
      },
      empty: {
        title: "Нет поддерживаемых провайдеров хостинга",
        hint: "Этот компьютер не сообщил ни о Vercel, ни о Netlify, ни о Railway, ни о Replit для этого проекта.",
      },
      title: "Веб-хостинг",
      subtitle: "Развёртывайте веб-приложение через поддерживаемого провайдера.",
      providers: "Провайдер хостинга",
    },
  },
  uk: {
    web: {
      badge: {
        found: "Знайдено",
        optional: "Необов'язково",
        ready: "Готово",
        needed: "Потрібно",
        connected: "Підключено",
        linked: "Пов'язано",
        guided: "З підказками",
        cliNeeded: "Потрібен CLI",
        signInNeeded: "Потрібен вхід",
        tokenNeeded: "Потрібен токен",
        linkNeeded: "Потрібна прив'язка",
        cliFinished: "CLI завершено",
        cliFailed: "CLI з помилкою",
        unconfirmed: "Не підтверджено",
      },
      blocker: {
        replit:
          "Немає інструмента командного рядка для розгортання; розгортання виконується з робочого простору Replit.",
        ready: "Готово до розгортання з цього комп'ютера.",
        installCli: "Установіть CLI {{provider}} на цьому комп'ютері.",
        signIn: "Увійдіть у {{provider}} на комп'ютері для публікації.",
        saveToken: "Збережіть токен доступу {{provider}} для цього проєкту.",
        link: "Прив'яжіть цей проєкт за допомогою інструмента командного рядка провайдера.",
        finish: "Завершіть налаштування на цьому комп'ютері.",
      },
      error: {
        request:
          "Комп'ютер не зміг виконати цей запит. Перевірте його підключення та доступ до публікації, а потім повторіть спробу.",
      },
      result: {
        title: "Команду завершено",
        reportedBy: "Повідомлено {{provider}}",
        openSite: "Відкрити сайт",
        openFailed: "Не вдалося відкрити браузер. Скопіюйте URL вище.",
        unverified:
          "Amble не перевіряв, чи доступна ця адреса. Панель провайдера — джерело достовірних даних про робочий сайт, його домен і налаштування.",
        reviewAnother: "Переглянути інше розгортання",
      },
      guided: {
        title: "Розгортання з робочого простору провайдера",
        configured:
          "Amble виявив конфігурацію Replit у цьому проєкті. У Replit немає інструмента командного рядка для розгортання, тому розгортання виконується з робочого простору Replit: підключіть цей репозиторій і скористайтеся Deploy там.",
        notConfigured:
          "У Replit немає інструмента командного рядка для розгортання. Підключіть цей репозиторій до Replit і скористайтеся Deploy у робочому просторі Replit.",
        openReplit: "Відкрити Replit",
        openFailed:
          "Не вдалося відкрити браузер. Перейдіть на replit.com, щоб відкрити робочий простір.",
      },
      checkAgain: "Перевірити ще раз",
      step: {
        config: {
          title: "Конфігурація проєкту",
          found: "Знайдено: {{paths}}.",
          none: "Файл конфігурації не знайдено. CLI {{provider}} розгортає цей проєкт зі стандартними налаштуваннями.",
        },
        cli: {
          title: "Інструмент командного рядка",
          available: "Команда {{command}} доступна на цьому комп'ютері.",
          missing:
            "CLI {{provider}} не встановлено. Під час встановлення інструмент завантажується з npm.",
          install: "Установити CLI {{provider}}",
        },
        account: {
          hint: "Увійдіть через браузер провайдера на комп'ютері для публікації. Підключення не публікує ваш застосунок.",
          signedIn:
            "CLI {{provider}} виконав вхід на цьому комп'ютері. Наступні публікації використовують цей вхід.",
          tokenSaved:
            "Цей проєкт використовує збережений токен доступу. Увійдіть, щоб натомість використовувати обліковий запис CLI.",
          title: "Обліковий запис провайдера",
          tokenTitle: "Токен доступу",
          useSignIn: "Використати вхід {{provider}}",
          signIn: "Увійти в {{provider}}",
          advanced: "Додатково: токен доступу",
        },
        destination: {
          change: "Змінити проєкт призначення",
          choose: "Вибрати проєкт призначення",
          title: "Проєкт призначення",
          linked: "Цей робочий простір пов'язано з проєктом провайдера.",
          unlinked: "Виберіть проєкт, який отримуватиме цей застосунок і його майбутні оновлення.",
        },
      },
      token: {
        saved: "Для цього проєкту на цьому комп'ютері збережено токен.",
        create:
          "Створіть токен доступу {{provider}} і вставте його сюди. Він зберігається в .amble/store/ і ніколи не надсилається до Amble.",
        placeholder: "Токен {{provider}}",
        label: "Токен доступу {{provider}}",
        save: "Зберегти токен",
        saveFailed: "Не вдалося зберегти токен. Перепідключіться до комп'ютера й повторіть спробу.",
      },
      review: {
        title: "Перевірка",
        destination: "Призначення",
        providerProject: "Проєкт провайдера",
        source: "Джерело",
        currentWorkspace: "Поточний робочий простір",
        notice:
          "Інструмент командного рядка {{provider}} запускається на вашому комп'ютері. Розгортання може стати загальнодоступним.",
        ack: "Я розумію, що поточний проєкт буде розгорнуто в {{provider}} і результат може бути загальнодоступним.",
        recheck: "Я перевірив провайдера — перевірити ще раз",
      },
      connection: {
        opening: "Відкриття налаштування провайдера...",
        openFor:
          "Налаштування провайдера відкрито для {{provider}}. Виберіть цього провайдера, щоб завершити або скасувати його.",
        title: "Налаштування провайдера",
        cancel: "Скасувати налаштування провайдера",
        finished: "Налаштування провайдера завершено. Перевірте підключення перед публікацією.",
        inactive:
          "Налаштування провайдера більше не активне. Перевірте підключення, перш ніж запускати його знову.",
        failed: "Налаштування провайдера не завершено. Перевірте підключення й повторіть спробу.",
        checkFailed:
          "Не вдалося перевірити налаштування провайдера. Перепідключіться до комп'ютера для публікації й перевірте ще раз.",
        connectionChanged:
          "Підключення змінилося. Перевірте налаштування провайдера на комп'ютері, перш ніж запускати його знову.",
        confirmFailed:
          "Не вдалося підтвердити налаштування провайдера. Перевірте комп'ютер, перш ніж запускати його знову.",
      },
      deploy: {
        label: "Розгорнути в {{provider}}",
        deploying: "Розгортання...",
        checkFirst: "Перевірте провайдера, перш ніж повторювати",
        confirmHint: "Підтвердьте повідомлення вище, щоб увімкнути Deploy.",
        unknown:
          "Результат невідомий. Можливо, розгортання ще виконується. Перевірте панель провайдера, перш ніж повторювати.",
      },
      outcome: {
        failed: "Не вдалося виконати розгортання",
        unknown: "Результат розгортання невідомий",
      },
      install: {
        failed: "Не вдалося підтвердити встановлення. Перевірте вимоги й повторіть спробу.",
      },
      connect: {
        title: "Підключіться для публікації",
        description: "Підключіть цей робочий простір до комп'ютера й знову відкрийте «Публікація».",
      },
      inspect: {
        failed: "Не вдалося перевірити провайдерів хостингу",
        retry: "Повторити",
        checking: "Перевірка провайдерів хостингу...",
      },
      empty: {
        title: "Немає підтримуваних провайдерів хостингу",
        hint: "Цей комп'ютер не повідомив ні про Vercel, ні про Netlify, ні про Railway, ні про Replit для цього проєкту.",
      },
      title: "Вебхостинг",
      subtitle: "Розгортайте вебзастосунок через підтримуваного провайдера.",
      providers: "Провайдер хостингу",
    },
  },
  "zh-CN": {
    web: {
      badge: {
        found: "已找到",
        optional: "可选",
        ready: "就绪",
        needed: "需要",
        connected: "已连接",
        linked: "已关联",
        guided: "引导式",
        cliNeeded: "需要 CLI",
        signInNeeded: "需要登录",
        tokenNeeded: "需要令牌",
        linkNeeded: "需要关联",
        cliFinished: "CLI 已完成",
        cliFailed: "CLI 失败",
        unconfirmed: "未确认",
      },
      blocker: {
        replit: "没有用于部署的命令行工具；部署需在 Replit 工作区中进行。",
        ready: "可以从这台电脑部署。",
        installCli: "请在这台电脑上安装 {{provider}} CLI。",
        signIn: "请在发布用的电脑上登录 {{provider}}。",
        saveToken: "请为此项目保存 {{provider}} 访问令牌。",
        link: "请使用提供商的命令行工具关联此项目。",
        finish: "请在这台电脑上完成设置。",
      },
      error: {
        request: "电脑无法完成此请求。请检查其连接和你的发布权限，然后重试。",
      },
      result: {
        title: "命令已完成",
        reportedBy: "由 {{provider}} 报告",
        openSite: "打开网站",
        openFailed: "无法打开浏览器。请复制上方的网址。",
        unverified: "Amble 尚未检查此地址是否可访问。在线网站、域名及其设置以提供商控制台为准。",
        reviewAnother: "查看其他部署",
      },
      guided: {
        title: "从提供商工作区部署",
        configured:
          "Amble 检测到此项目的 Replit 配置。Replit 没有用于部署的命令行工具，因此部署需在 Replit 工作区中进行：连接此仓库，然后在那里使用 Deploy。",
        notConfigured:
          "Replit 没有用于部署的命令行工具。请将此仓库连接到 Replit，并在 Replit 工作区中使用 Deploy。",
        openReplit: "打开 Replit",
        openFailed: "无法打开浏览器。请访问 replit.com 打开你的工作区。",
      },
      checkAgain: "重新检查",
      step: {
        config: {
          title: "项目配置",
          found: "已找到 {{paths}}。",
          none: "未找到配置文件。{{provider}} CLI 将使用默认设置部署此项目。",
        },
        cli: {
          title: "命令行工具",
          available: "这台电脑上可以使用 {{command}} 命令。",
          missing: "未安装 {{provider}} CLI。安装时会从 npm 下载该工具。",
          install: "安装 {{provider}} CLI",
        },
        account: {
          hint: "请在发布用的电脑上通过提供商的浏览器登录。连接不会发布你的应用。",
          signedIn: "这台电脑上的 {{provider}} CLI 已登录。之后的发布会沿用此登录。",
          tokenSaved: "此项目使用已保存的访问令牌。登录后可改用 CLI 账户。",
          title: "提供商账户",
          tokenTitle: "访问令牌",
          useSignIn: "使用 {{provider}} 登录",
          signIn: "登录 {{provider}}",
          advanced: "高级：访问令牌",
        },
        destination: {
          change: "更改目标项目",
          choose: "选择目标项目",
          title: "目标项目",
          linked: "此工作区已关联到提供商项目。",
          unlinked: "请选择接收此应用及其后续更新的项目。",
        },
      },
      token: {
        saved: "这台电脑上已为此项目保存令牌。",
        create:
          "创建 {{provider}} 访问令牌，然后粘贴到此处。它保存在 .amble/store/ 下，绝不会上传到 Amble。",
        placeholder: "{{provider}} 令牌",
        label: "{{provider}} 访问令牌",
        save: "保存令牌",
        saveFailed: "无法保存令牌。请重新连接你的电脑后重试。",
      },
      review: {
        title: "审核",
        destination: "目标",
        providerProject: "提供商项目",
        source: "来源",
        currentWorkspace: "当前工作区",
        notice: "{{provider}} 命令行工具将在你的电脑上运行。这可能会使部署公开可访问。",
        ack: "我了解这会把当前项目部署到 {{provider}}，且结果可能公开可访问。",
        recheck: "我已检查提供商：重新检查",
      },
      connection: {
        opening: "正在打开提供商设置...",
        openFor: "已为 {{provider}} 打开提供商设置。请选择该提供商以完成或取消设置。",
        title: "提供商设置",
        cancel: "取消提供商设置",
        finished: "提供商设置已完成。发布前请检查连接。",
        inactive: "提供商设置已不再有效。重新开始前请检查连接。",
        failed: "提供商设置未完成。请检查连接后重试。",
        checkFailed: "无法检查提供商设置。请重新连接发布用的电脑后再次检查。",
        connectionChanged: "连接已更改。重新开始前，请在电脑上检查提供商设置。",
        confirmFailed: "无法确认提供商设置。重新开始前，请检查电脑。",
      },
      deploy: {
        label: "部署到 {{provider}}",
        deploying: "正在部署...",
        checkFirst: "重试前请先检查提供商",
        confirmHint: "请确认上方的提示以启用 Deploy。",
        unknown: "结果未知。部署可能仍在运行。重试前请先查看提供商控制台。",
      },
      outcome: {
        failed: "部署失败",
        unknown: "部署结果未知",
      },
      install: {
        failed: "无法确认安装。请检查要求后重试。",
      },
      connect: {
        title: "连接后即可发布",
        description: "请将此工作区连接到你的电脑，然后重新打开“发布”。",
      },
      inspect: {
        failed: "无法检查托管提供商",
        retry: "重试",
        checking: "正在检查托管提供商...",
      },
      empty: {
        title: "没有受支持的托管提供商",
        hint: "这台电脑没有为此项目报告 Vercel、Netlify、Railway 或 Replit 中的任何一个。",
      },
      title: "网站托管",
      subtitle: "使用受支持的提供商部署你的 Web 应用。",
      providers: "托管提供商",
    },
  },
} as const;

/** Adds the web panel copy to a locale's `storePublishTools` namespace. */
export function withStorePublishToolsWeb<Resource extends object>(
  resource: Resource,
  locale: SupportedLocale,
) {
  return {
    ...resource,
    storePublishTools: {
      ...(resource as { storePublishTools?: object }).storePublishTools,
      ...storePublishToolsWebResources[locale],
    },
  };
}
