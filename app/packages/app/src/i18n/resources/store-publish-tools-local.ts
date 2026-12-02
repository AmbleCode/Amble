import type { SupportedLocale } from "../locales";

/** Local publish panel copy; merged by the lead under the `storePublishTools` namespace. */
const en = {
  local: {
    panel: {
      title: "On {{host}}",
      intro:
        "Keep a built version of {{project}} running so it opens without starting development each time. Your computer must stay online.",
      offline: "Offline · Last known state. Reconnect to {{host}} to change or open apps.",
      checking: "Checking local builds...",
      refresh: "Refresh",
      addApp: "Add app",
      limit: "This workspace supports up to eight local apps.",
      reviewed: "I reviewed the current state",
      openFailed: "Could not open this build. Refresh and check the selected computer.",
    },
    choices: {
      none: "No local apps yet. Choose a suggested recipe or add an app. Nothing runs until you save.",
      row: "{{name}} - {{state}}",
    },
    status: {
      offline: "Offline",
      running: "Running",
      building: "Building...",
      stopped: "stopped",
      starting: "starting",
      failed: "failed",
    },
    buildStatus: {
      building: "building",
      succeeded: "succeeded",
      failed: "failed",
      canceled: "canceled",
    },
    primary: {
      viewFiles: "View files",
      openApp: "Open app",
      startApp: "Start app",
      buildRun: "Build and run",
    },
    app: {
      back: "Back to apps",
      latestBuild: "Latest build: {{status}} · {{date}}",
      buildCode: "{{message}} {{note}} ({{code}})",
      currentAvailable: "The current build remains available.",
      manual: "Manual builds",
      every_one: "Every {{count}} minute while {{host}} is awake and Amble is running",
      every_other: "Every {{count}} minutes while {{host}} is awake and Amble is running",
      paused: " · Automatic builds paused",
      nextBuild: "Next build: {{date}}",
      resume: "Resume automatic builds",
    },
    actions: {
      share: "Share app",
      buildLatest: "Build latest",
      edit: "Edit settings",
      stop: "Stop",
      remove: "Remove",
      stopTitle: "Stop {{name}}?",
      stopMessage:
        "People using it are disconnected, any build in progress stops, and automatic builds pause.",
      stopConfirm: "Stop",
      removeTitle: "Remove local app?",
      removeMessage:
        "Shared links to this app stop working. Runtime-created data is retained on the computer.",
      removeConfirm: "Remove",
    },
    history: {
      previous: "Previous builds",
      useBuild: "Use this build",
      useTitle: "Use this build?",
      useMessage: "People using {{name}} reconnect to this build.{{note}}",
      replaceNote: " The next automatic build will replace it.",
      files_one: "{{count}} file",
      files_other: "{{count}} files",
      bytes_one: "{{formatted}} bytes",
      bytes_other: "{{formatted}} bytes",
      summary: "{{date}} - {{files}} - {{bytes}} {{current}}",
      current: "- Current",
    },
    settings: {
      hint: "Builds use this workspace's current files, including uncommitted changes.",
      save: "Save settings",
      saveBuild: "Save and build",
      useSaved: "Use saved settings",
      back: "Back",
    },
    form: {
      appName: "App name",
      appId: "App ID",
      modeWebsite: "Website",
      modeServer: "Server",
      modeFiles: "Files",
      outputFolder: "Output folder",
      buildExecutable: "Build executable (optional)",
      buildArgs: "Build arguments (JSON array)",
      buildInvocation: "Exact build invocation: executable {{command}}; arguments {{args}}",
      startInvocation: "Exact start invocation: executable {{command}}; arguments {{args}}",
      noShell:
        "Amble runs one executable without a shell. Use a package script for multiple steps. An empty command uses existing generated output.",
      startExecutable: "Production start executable",
      startArgs: "Start arguments (JSON array)",
      healthPath: "Health path",
      placeholders:
        "Use exact arguments {{port}} and {{host}} for the allocated loopback service. Output must contain its runtime dependencies.",
      spaOn: "SPA fallback on",
      spaOff: "SPA fallback off",
      automatic: "Automatic builds",
      cadenceManual: "Manual",
      cadenceRepeat: "Repeat",
      minutes: "Every (minutes, 5–10080)",
    },
    messages: {
      checkFailed: "Could not check builds. Reconnect to the selected computer and refresh.",
      unknownResult:
        "Result unknown. Refresh to inspect the current app before choosing another action.",
      connectionChanged:
        "Result unknown after connection changed. Refresh to review the current state.",
      staleSaved:
        "Saved settings changed. Keep your edits and explicitly save again, or use saved settings.",
      saveUnclear:
        "Save result is unclear. Refresh and inspect the current settings before building.",
      reviewUnknown:
        "Review the current state before choosing an action. The previous request was not retried.",
      invalidFields:
        "Review the app ID, name, relative output folder, command arguments and frequency (5–10080 minutes).",
      invalidArgs: 'Arguments must be a JSON array of strings, for example ["run","build"].',
      settingsSaved: "Settings saved. {{message}}",
      withCode: "{{message}} ({{code}})",
    },
    codes: {
      LOCAL_PUBLISH_UNAVAILABLE:
        "Local publishing is unavailable. Reconnect to the host and check again.",
      LOCAL_PUBLISH_INVALID_CONFIG:
        "These build settings are invalid. Review the fields and save again.",
      LOCAL_PUBLISH_STALE_CONFIG:
        "Build settings changed. Review the saved settings before saving your edits.",
      LOCAL_PUBLISH_SCOPE_DENIED:
        "This app's approved project is unavailable or changed. Review its project and save the settings again.",
      LOCAL_PUBLISH_AUTOMATION_DENIED:
        "This project does not allow automated commands. Review project setup before building.",
      LOCAL_PUBLISH_CAPACITY:
        "Local publishing reached a storage or resource limit. Review the retained builds on the host.",
      LOCAL_PUBLISH_BUSY: "Another local build is running. Try again when it finishes.",
      LOCAL_PUBLISH_BUILD_FAILED:
        "The build failed. Check the project's build command and try again.",
      LOCAL_PUBLISH_BUILD_TIMEOUT:
        "The build exceeded its time limit. Check the project's build command before trying again.",
      LOCAL_PUBLISH_BUILD_CANCELED: "The build stopped. Start another build when you are ready.",
      LOCAL_PUBLISH_OUTPUT_DENIED:
        "The build output contains an unsupported or private file. Review the output folder.",
      LOCAL_PUBLISH_OUTPUT_CHANGED:
        "Build files changed during verification. Build again from stable output.",
      LOCAL_PUBLISH_OUTPUT_MISSING:
        "The expected build output is missing. Check the build command and output folder.",
      LOCAL_PUBLISH_START_FAILED:
        "The built app could not start. Review its production start command.",
      LOCAL_PUBLISH_HEALTH_FAILED:
        "The built app did not pass its availability check. Review its server and health path.",
      LOCAL_PUBLISH_SAVE_FAILED:
        "Build settings or release state could not be saved. Check the host and try again.",
      LOCAL_PUBLISH_STOPPED: "This app is stopped. Its owner can start the retained build.",
      LOCAL_PUBLISH_RELEASE_MISSING: "That build or file is unavailable. Refresh the build list.",
      LOCAL_PUBLISH_INTERRUPTED:
        "The host stopped before the build finished. Start another build when it is ready.",
    },
  },
} as const;

const es = {
  local: {
    panel: {
      title: "En {{host}}",
      intro:
        "Mantén en ejecución una versión compilada de {{project}} para abrirla sin iniciar el desarrollo cada vez. Tu computadora debe seguir en línea.",
      offline:
        "Sin conexión · Último estado conocido. Vuelve a conectarte a {{host}} para cambiar o abrir apps.",
      checking: "Comprobando compilaciones locales...",
      refresh: "Actualizar",
      addApp: "Añadir app",
      limit: "Este espacio de trabajo admite hasta ocho apps locales.",
      reviewed: "He revisado el estado actual",
      openFailed:
        "No se pudo abrir esta compilación. Actualiza y revisa la computadora seleccionada.",
    },
    choices: {
      none: "Aún no hay apps locales. Elige una receta sugerida o añade una app. Nada se ejecuta hasta que guardes.",
      row: "{{name}} - {{state}}",
    },
    status: {
      offline: "Sin conexión",
      running: "En ejecución",
      building: "Compilando...",
      stopped: "detenida",
      starting: "iniciando",
      failed: "con error",
    },
    buildStatus: {
      building: "compilando",
      succeeded: "correcta",
      failed: "fallida",
      canceled: "cancelada",
    },
    primary: {
      viewFiles: "Ver archivos",
      openApp: "Abrir app",
      startApp: "Iniciar app",
      buildRun: "Compilar y ejecutar",
    },
    app: {
      back: "Volver a las apps",
      latestBuild: "Última compilación: {{status}} · {{date}}",
      buildCode: "{{message}} {{note}} ({{code}})",
      currentAvailable: "La compilación actual sigue disponible.",
      manual: "Compilaciones manuales",
      every_one: "Cada {{count}} minuto mientras {{host}} esté activo y Amble esté en ejecución",
      every_other: "Cada {{count}} minutos mientras {{host}} esté activo y Amble esté en ejecución",
      paused: " · Compilaciones automáticas en pausa",
      nextBuild: "Próxima compilación: {{date}}",
      resume: "Reanudar compilaciones automáticas",
    },
    actions: {
      share: "Compartir app",
      buildLatest: "Compilar la última versión",
      edit: "Editar ajustes",
      stop: "Detener",
      remove: "Quitar",
      stopTitle: "¿Detener {{name}}?",
      stopMessage:
        "Se desconectará a quienes la usan, se detendrá cualquier compilación en curso y se pausarán las compilaciones automáticas.",
      stopConfirm: "Detener",
      removeTitle: "¿Quitar la app local?",
      removeMessage:
        "Los enlaces compartidos de esta app dejarán de funcionar. Los datos creados en ejecución se conservan en la computadora.",
      removeConfirm: "Quitar",
    },
    history: {
      previous: "Compilaciones anteriores",
      useBuild: "Usar esta compilación",
      useTitle: "¿Usar esta compilación?",
      useMessage: "Quienes usan {{name}} se reconectarán a esta compilación.{{note}}",
      replaceNote: " La próxima compilación automática la reemplazará.",
      files_one: "{{count}} archivo",
      files_other: "{{count}} archivos",
      bytes_one: "{{formatted}} bytes",
      bytes_other: "{{formatted}} bytes",
      summary: "{{date}} - {{files}} - {{bytes}} {{current}}",
      current: "- Actual",
    },
    settings: {
      hint: "Las compilaciones usan los archivos actuales de este espacio de trabajo, incluidos los cambios sin confirmar.",
      save: "Guardar ajustes",
      saveBuild: "Guardar y compilar",
      useSaved: "Usar ajustes guardados",
      back: "Atrás",
    },
    form: {
      appName: "Nombre de la app",
      appId: "ID de la app",
      modeWebsite: "Sitio web",
      modeServer: "Servidor",
      modeFiles: "Archivos",
      outputFolder: "Carpeta de salida",
      buildExecutable: "Ejecutable de compilación (opcional)",
      buildArgs: "Argumentos de compilación (matriz JSON)",
      buildInvocation:
        "Invocación exacta de compilación: ejecutable {{command}}; argumentos {{args}}",
      startInvocation: "Invocación exacta de inicio: ejecutable {{command}}; argumentos {{args}}",
      noShell:
        "Amble ejecuta un solo ejecutable sin shell. Usa un script de paquete para varios pasos. Si el comando está vacío, se usa la salida generada existente.",
      startExecutable: "Ejecutable de inicio en producción",
      startArgs: "Argumentos de inicio (matriz JSON)",
      healthPath: "Ruta de estado",
      placeholders:
        "Usa exactamente los argumentos {{port}} y {{host}} para el servicio de loopback asignado. La salida debe incluir sus dependencias de ejecución.",
      spaOn: "Respaldo SPA activado",
      spaOff: "Respaldo SPA desactivado",
      automatic: "Compilaciones automáticas",
      cadenceManual: "Manual",
      cadenceRepeat: "Repetir",
      minutes: "Cada (minutos, 5–10080)",
    },
    messages: {
      checkFailed:
        "No se pudieron comprobar las compilaciones. Vuelve a conectarte a la computadora seleccionada y actualiza.",
      unknownResult:
        "Resultado desconocido. Actualiza para revisar la app actual antes de elegir otra acción.",
      connectionChanged:
        "Resultado desconocido tras cambiar la conexión. Actualiza para revisar el estado actual.",
      staleSaved:
        "Los ajustes guardados cambiaron. Conserva tus ediciones y guarda de nuevo de forma explícita, o usa los ajustes guardados.",
      saveUnclear:
        "El resultado del guardado no está claro. Actualiza y revisa los ajustes actuales antes de compilar.",
      reviewUnknown:
        "Revisa el estado actual antes de elegir una acción. La solicitud anterior no se reintentó.",
      invalidFields:
        "Revisa el ID de la app, el nombre, la carpeta de salida relativa, los argumentos del comando y la frecuencia (5–10080 minutos).",
      invalidArgs:
        'Los argumentos deben ser una matriz JSON de cadenas, por ejemplo ["run","build"].',
      settingsSaved: "Ajustes guardados. {{message}}",
      withCode: "{{message}} ({{code}})",
    },
    codes: {
      LOCAL_PUBLISH_UNAVAILABLE:
        "La publicación local no está disponible. Vuelve a conectarte al host y comprueba de nuevo.",
      LOCAL_PUBLISH_INVALID_CONFIG:
        "Estos ajustes de compilación no son válidos. Revisa los campos y guarda de nuevo.",
      LOCAL_PUBLISH_STALE_CONFIG:
        "Los ajustes de compilación cambiaron. Revisa los ajustes guardados antes de guardar tus ediciones.",
      LOCAL_PUBLISH_SCOPE_DENIED:
        "El proyecto aprobado de esta app no está disponible o cambió. Revisa su proyecto y guarda los ajustes de nuevo.",
      LOCAL_PUBLISH_AUTOMATION_DENIED:
        "Este proyecto no permite comandos automatizados. Revisa la configuración del proyecto antes de compilar.",
      LOCAL_PUBLISH_CAPACITY:
        "La publicación local alcanzó un límite de almacenamiento o recursos. Revisa las compilaciones conservadas en el host.",
      LOCAL_PUBLISH_BUSY: "Hay otra compilación local en curso. Inténtalo de nuevo cuando termine.",
      LOCAL_PUBLISH_BUILD_FAILED:
        "La compilación falló. Revisa el comando de compilación del proyecto e inténtalo de nuevo.",
      LOCAL_PUBLISH_BUILD_TIMEOUT:
        "La compilación superó su límite de tiempo. Revisa el comando de compilación del proyecto antes de intentarlo de nuevo.",
      LOCAL_PUBLISH_BUILD_CANCELED: "La compilación se detuvo. Inicia otra cuando estés listo.",
      LOCAL_PUBLISH_OUTPUT_DENIED:
        "La salida de la compilación contiene un archivo no compatible o privado. Revisa la carpeta de salida.",
      LOCAL_PUBLISH_OUTPUT_CHANGED:
        "Los archivos de la compilación cambiaron durante la verificación. Compila de nuevo desde una salida estable.",
      LOCAL_PUBLISH_OUTPUT_MISSING:
        "Falta la salida de compilación esperada. Revisa el comando de compilación y la carpeta de salida.",
      LOCAL_PUBLISH_START_FAILED:
        "No se pudo iniciar la app compilada. Revisa su comando de inicio en producción.",
      LOCAL_PUBLISH_HEALTH_FAILED:
        "La app compilada no superó su comprobación de disponibilidad. Revisa su servidor y la ruta de estado.",
      LOCAL_PUBLISH_SAVE_FAILED:
        "No se pudieron guardar los ajustes de compilación o el estado de la versión. Revisa el host e inténtalo de nuevo.",
      LOCAL_PUBLISH_STOPPED:
        "Esta app está detenida. Su propietario puede iniciar la compilación conservada.",
      LOCAL_PUBLISH_RELEASE_MISSING:
        "Esa compilación o archivo no está disponible. Actualiza la lista de compilaciones.",
      LOCAL_PUBLISH_INTERRUPTED:
        "El host se detuvo antes de que terminara la compilación. Inicia otra cuando esté listo.",
    },
  },
} as const;

const fr = {
  local: {
    panel: {
      title: "Sur {{host}}",
      intro:
        "Gardez une version compilée de {{project}} en cours d'exécution pour l'ouvrir sans relancer le développement à chaque fois. Votre ordinateur doit rester en ligne.",
      offline:
        "Hors ligne · Dernier état connu. Reconnectez-vous à {{host}} pour modifier ou ouvrir des apps.",
      checking: "Vérification des builds locaux...",
      refresh: "Actualiser",
      addApp: "Ajouter une app",
      limit: "Cet espace de travail prend en charge jusqu'à huit apps locales.",
      reviewed: "J'ai vérifié l'état actuel",
      openFailed: "Impossible d'ouvrir ce build. Actualisez et vérifiez l'ordinateur sélectionné.",
    },
    choices: {
      none: "Aucune app locale pour le moment. Choisissez une recette suggérée ou ajoutez une app. Rien ne s'exécute avant l'enregistrement.",
      row: "{{name}} - {{state}}",
    },
    status: {
      offline: "Hors ligne",
      running: "En cours",
      building: "Compilation...",
      stopped: "arrêtée",
      starting: "démarrage",
      failed: "en échec",
    },
    buildStatus: {
      building: "en cours",
      succeeded: "réussi",
      failed: "échoué",
      canceled: "annulé",
    },
    primary: {
      viewFiles: "Voir les fichiers",
      openApp: "Ouvrir l'app",
      startApp: "Démarrer l'app",
      buildRun: "Compiler et lancer",
    },
    app: {
      back: "Retour aux apps",
      latestBuild: "Dernier build : {{status}} · {{date}}",
      buildCode: "{{message}} {{note}} ({{code}})",
      currentAvailable: "Le build actuel reste disponible.",
      manual: "Builds manuels",
      every_one:
        "Toutes les {{count}} minute tant que {{host}} est actif et que Amble est en cours d'exécution",
      every_other:
        "Toutes les {{count}} minutes tant que {{host}} est actif et que Amble est en cours d'exécution",
      paused: " · Builds automatiques en pause",
      nextBuild: "Prochain build : {{date}}",
      resume: "Reprendre les builds automatiques",
    },
    actions: {
      share: "Partager l'app",
      buildLatest: "Compiler la dernière version",
      edit: "Modifier les réglages",
      stop: "Arrêter",
      remove: "Supprimer",
      stopTitle: "Arrêter {{name}} ?",
      stopMessage:
        "Les personnes qui l'utilisent sont déconnectées, tout build en cours s'arrête et les builds automatiques sont mis en pause.",
      stopConfirm: "Arrêter",
      removeTitle: "Supprimer l'app locale ?",
      removeMessage:
        "Les liens partagés vers cette app cessent de fonctionner. Les données créées à l'exécution sont conservées sur l'ordinateur.",
      removeConfirm: "Supprimer",
    },
    history: {
      previous: "Builds précédents",
      useBuild: "Utiliser ce build",
      useTitle: "Utiliser ce build ?",
      useMessage: "Les personnes qui utilisent {{name}} se reconnectent à ce build.{{note}}",
      replaceNote: " Le prochain build automatique le remplacera.",
      files_one: "{{count}} fichier",
      files_other: "{{count}} fichiers",
      bytes_one: "{{formatted}} octets",
      bytes_other: "{{formatted}} octets",
      summary: "{{date}} - {{files}} - {{bytes}} {{current}}",
      current: "- Actuel",
    },
    settings: {
      hint: "Les builds utilisent les fichiers actuels de cet espace de travail, y compris les modifications non validées.",
      save: "Enregistrer les réglages",
      saveBuild: "Enregistrer et compiler",
      useSaved: "Utiliser les réglages enregistrés",
      back: "Retour",
    },
    form: {
      appName: "Nom de l'app",
      appId: "ID de l'app",
      modeWebsite: "Site web",
      modeServer: "Serveur",
      modeFiles: "Fichiers",
      outputFolder: "Dossier de sortie",
      buildExecutable: "Exécutable de build (facultatif)",
      buildArgs: "Arguments de build (tableau JSON)",
      buildInvocation: "Invocation exacte du build : exécutable {{command}} ; arguments {{args}}",
      startInvocation:
        "Invocation exacte du démarrage : exécutable {{command}} ; arguments {{args}}",
      noShell:
        "Amble exécute un seul exécutable sans shell. Utilisez un script de paquet pour plusieurs étapes. Une commande vide utilise la sortie générée existante.",
      startExecutable: "Exécutable de démarrage en production",
      startArgs: "Arguments de démarrage (tableau JSON)",
      healthPath: "Chemin de santé",
      placeholders:
        "Utilisez exactement les arguments {{port}} et {{host}} pour le service loopback alloué. La sortie doit contenir ses dépendances d'exécution.",
      spaOn: "Repli SPA activé",
      spaOff: "Repli SPA désactivé",
      automatic: "Builds automatiques",
      cadenceManual: "Manuel",
      cadenceRepeat: "Répéter",
      minutes: "Toutes les (minutes, 5–10080)",
    },
    messages: {
      checkFailed:
        "Impossible de vérifier les builds. Reconnectez-vous à l'ordinateur sélectionné et actualisez.",
      unknownResult:
        "Résultat inconnu. Actualisez pour inspecter l'app actuelle avant de choisir une autre action.",
      connectionChanged:
        "Résultat inconnu après le changement de connexion. Actualisez pour vérifier l'état actuel.",
      staleSaved:
        "Les réglages enregistrés ont changé. Conservez vos modifications et enregistrez à nouveau explicitement, ou utilisez les réglages enregistrés.",
      saveUnclear:
        "Le résultat de l'enregistrement n'est pas clair. Actualisez et vérifiez les réglages actuels avant de compiler.",
      reviewUnknown:
        "Vérifiez l'état actuel avant de choisir une action. La requête précédente n'a pas été relancée.",
      invalidFields:
        "Vérifiez l'ID de l'app, le nom, le dossier de sortie relatif, les arguments de la commande et la fréquence (5–10080 minutes).",
      invalidArgs:
        'Les arguments doivent être un tableau JSON de chaînes, par exemple ["run","build"].',
      settingsSaved: "Réglages enregistrés. {{message}}",
      withCode: "{{message}} ({{code}})",
    },
    codes: {
      LOCAL_PUBLISH_UNAVAILABLE:
        "La publication locale n'est pas disponible. Reconnectez-vous à l'hôte et réessayez.",
      LOCAL_PUBLISH_INVALID_CONFIG:
        "Ces réglages de build ne sont pas valides. Vérifiez les champs et enregistrez à nouveau.",
      LOCAL_PUBLISH_STALE_CONFIG:
        "Les réglages de build ont changé. Vérifiez les réglages enregistrés avant d'enregistrer vos modifications.",
      LOCAL_PUBLISH_SCOPE_DENIED:
        "Le projet approuvé de cette app est indisponible ou a changé. Vérifiez son projet et enregistrez à nouveau les réglages.",
      LOCAL_PUBLISH_AUTOMATION_DENIED:
        "Ce projet n'autorise pas les commandes automatisées. Vérifiez la configuration du projet avant de compiler.",
      LOCAL_PUBLISH_CAPACITY:
        "La publication locale a atteint une limite de stockage ou de ressources. Vérifiez les builds conservés sur l'hôte.",
      LOCAL_PUBLISH_BUSY: "Un autre build local est en cours. Réessayez lorsqu'il sera terminé.",
      LOCAL_PUBLISH_BUILD_FAILED:
        "Le build a échoué. Vérifiez la commande de build du projet et réessayez.",
      LOCAL_PUBLISH_BUILD_TIMEOUT:
        "Le build a dépassé sa limite de temps. Vérifiez la commande de build du projet avant de réessayer.",
      LOCAL_PUBLISH_BUILD_CANCELED:
        "Le build s'est arrêté. Lancez-en un autre quand vous êtes prêt.",
      LOCAL_PUBLISH_OUTPUT_DENIED:
        "La sortie du build contient un fichier non pris en charge ou privé. Vérifiez le dossier de sortie.",
      LOCAL_PUBLISH_OUTPUT_CHANGED:
        "Les fichiers du build ont changé pendant la vérification. Recompilez à partir d'une sortie stable.",
      LOCAL_PUBLISH_OUTPUT_MISSING:
        "La sortie de build attendue est introuvable. Vérifiez la commande de build et le dossier de sortie.",
      LOCAL_PUBLISH_START_FAILED:
        "L'app compilée n'a pas pu démarrer. Vérifiez sa commande de démarrage en production.",
      LOCAL_PUBLISH_HEALTH_FAILED:
        "L'app compilée n'a pas réussi son contrôle de disponibilité. Vérifiez son serveur et son chemin de santé.",
      LOCAL_PUBLISH_SAVE_FAILED:
        "Les réglages de build ou l'état de la version n'ont pas pu être enregistrés. Vérifiez l'hôte et réessayez.",
      LOCAL_PUBLISH_STOPPED:
        "Cette app est arrêtée. Son propriétaire peut démarrer le build conservé.",
      LOCAL_PUBLISH_RELEASE_MISSING:
        "Ce build ou ce fichier est indisponible. Actualisez la liste des builds.",
      LOCAL_PUBLISH_INTERRUPTED:
        "L'hôte s'est arrêté avant la fin du build. Lancez-en un autre quand il sera prêt.",
    },
  },
} as const;

const ptBR = {
  local: {
    panel: {
      title: "Em {{host}}",
      intro:
        "Mantenha uma versão compilada de {{project}} em execução para abri-la sem iniciar o desenvolvimento toda vez. Seu computador precisa continuar online.",
      offline:
        "Offline · Último estado conhecido. Reconecte-se a {{host}} para alterar ou abrir apps.",
      checking: "Verificando builds locais...",
      refresh: "Atualizar",
      addApp: "Adicionar app",
      limit: "Este espaço de trabalho aceita até oito apps locais.",
      reviewed: "Revisei o estado atual",
      openFailed:
        "Não foi possível abrir este build. Atualize e verifique o computador selecionado.",
    },
    choices: {
      none: "Ainda não há apps locais. Escolha uma receita sugerida ou adicione um app. Nada é executado até você salvar.",
      row: "{{name}} - {{state}}",
    },
    status: {
      offline: "Offline",
      running: "Em execução",
      building: "Compilando...",
      stopped: "parado",
      starting: "iniciando",
      failed: "com falha",
    },
    buildStatus: {
      building: "compilando",
      succeeded: "concluído",
      failed: "com falha",
      canceled: "cancelado",
    },
    primary: {
      viewFiles: "Ver arquivos",
      openApp: "Abrir app",
      startApp: "Iniciar app",
      buildRun: "Compilar e executar",
    },
    app: {
      back: "Voltar aos apps",
      latestBuild: "Último build: {{status}} · {{date}}",
      buildCode: "{{message}} {{note}} ({{code}})",
      currentAvailable: "O build atual continua disponível.",
      manual: "Builds manuais",
      every_one:
        "A cada {{count}} minuto enquanto {{host}} estiver ativo e o Amble estiver em execução",
      every_other:
        "A cada {{count}} minutos enquanto {{host}} estiver ativo e o Amble estiver em execução",
      paused: " · Builds automáticos pausados",
      nextBuild: "Próximo build: {{date}}",
      resume: "Retomar builds automáticos",
    },
    actions: {
      share: "Compartilhar app",
      buildLatest: "Compilar versão mais recente",
      edit: "Editar configurações",
      stop: "Parar",
      remove: "Remover",
      stopTitle: "Parar {{name}}?",
      stopMessage:
        "As pessoas que o usam serão desconectadas, qualquer build em andamento será interrompido e os builds automáticos serão pausados.",
      stopConfirm: "Parar",
      removeTitle: "Remover app local?",
      removeMessage:
        "Os links compartilhados deste app deixam de funcionar. Os dados criados em tempo de execução são mantidos no computador.",
      removeConfirm: "Remover",
    },
    history: {
      previous: "Builds anteriores",
      useBuild: "Usar este build",
      useTitle: "Usar este build?",
      useMessage: "As pessoas que usam {{name}} se reconectam a este build.{{note}}",
      replaceNote: " O próximo build automático o substituirá.",
      files_one: "{{count}} arquivo",
      files_other: "{{count}} arquivos",
      bytes_one: "{{formatted}} bytes",
      bytes_other: "{{formatted}} bytes",
      summary: "{{date}} - {{files}} - {{bytes}} {{current}}",
      current: "- Atual",
    },
    settings: {
      hint: "Os builds usam os arquivos atuais deste espaço de trabalho, incluindo alterações não confirmadas.",
      save: "Salvar configurações",
      saveBuild: "Salvar e compilar",
      useSaved: "Usar configurações salvas",
      back: "Voltar",
    },
    form: {
      appName: "Nome do app",
      appId: "ID do app",
      modeWebsite: "Site",
      modeServer: "Servidor",
      modeFiles: "Arquivos",
      outputFolder: "Pasta de saída",
      buildExecutable: "Executável de build (opcional)",
      buildArgs: "Argumentos do build (array JSON)",
      buildInvocation: "Invocação exata do build: executável {{command}}; argumentos {{args}}",
      startInvocation: "Invocação exata de início: executável {{command}}; argumentos {{args}}",
      noShell:
        "O Amble executa um único executável sem shell. Use um script de pacote para várias etapas. Um comando vazio usa a saída gerada existente.",
      startExecutable: "Executável de início em produção",
      startArgs: "Argumentos de início (array JSON)",
      healthPath: "Caminho de verificação",
      placeholders:
        "Use exatamente os argumentos {{port}} e {{host}} para o serviço de loopback alocado. A saída deve conter suas dependências de execução.",
      spaOn: "Fallback de SPA ativado",
      spaOff: "Fallback de SPA desativado",
      automatic: "Builds automáticos",
      cadenceManual: "Manual",
      cadenceRepeat: "Repetir",
      minutes: "A cada (minutos, 5–10080)",
    },
    messages: {
      checkFailed:
        "Não foi possível verificar os builds. Reconecte-se ao computador selecionado e atualize.",
      unknownResult:
        "Resultado desconhecido. Atualize para inspecionar o app atual antes de escolher outra ação.",
      connectionChanged:
        "Resultado desconhecido após a mudança de conexão. Atualize para revisar o estado atual.",
      staleSaved:
        "As configurações salvas mudaram. Mantenha suas edições e salve novamente de forma explícita, ou use as configurações salvas.",
      saveUnclear:
        "O resultado do salvamento não está claro. Atualize e inspecione as configurações atuais antes de compilar.",
      reviewUnknown:
        "Revise o estado atual antes de escolher uma ação. A solicitação anterior não foi repetida.",
      invalidFields:
        "Revise o ID do app, o nome, a pasta de saída relativa, os argumentos do comando e a frequência (5–10080 minutos).",
      invalidArgs: 'Os argumentos devem ser um array JSON de strings, por exemplo ["run","build"].',
      settingsSaved: "Configurações salvas. {{message}}",
      withCode: "{{message}} ({{code}})",
    },
    codes: {
      LOCAL_PUBLISH_UNAVAILABLE:
        "A publicação local não está disponível. Reconecte-se ao host e verifique novamente.",
      LOCAL_PUBLISH_INVALID_CONFIG:
        "Estas configurações de build são inválidas. Revise os campos e salve novamente.",
      LOCAL_PUBLISH_STALE_CONFIG:
        "As configurações de build mudaram. Revise as configurações salvas antes de salvar suas edições.",
      LOCAL_PUBLISH_SCOPE_DENIED:
        "O projeto aprovado deste app está indisponível ou mudou. Revise o projeto e salve as configurações novamente.",
      LOCAL_PUBLISH_AUTOMATION_DENIED:
        "Este projeto não permite comandos automatizados. Revise a configuração do projeto antes de compilar.",
      LOCAL_PUBLISH_CAPACITY:
        "A publicação local atingiu um limite de armazenamento ou de recursos. Revise os builds mantidos no host.",
      LOCAL_PUBLISH_BUSY:
        "Outro build local está em execução. Tente novamente quando ele terminar.",
      LOCAL_PUBLISH_BUILD_FAILED:
        "O build falhou. Verifique o comando de build do projeto e tente novamente.",
      LOCAL_PUBLISH_BUILD_TIMEOUT:
        "O build excedeu o limite de tempo. Verifique o comando de build do projeto antes de tentar novamente.",
      LOCAL_PUBLISH_BUILD_CANCELED: "O build foi interrompido. Inicie outro quando estiver pronto.",
      LOCAL_PUBLISH_OUTPUT_DENIED:
        "A saída do build contém um arquivo não compatível ou privado. Revise a pasta de saída.",
      LOCAL_PUBLISH_OUTPUT_CHANGED:
        "Os arquivos do build mudaram durante a verificação. Compile novamente a partir de uma saída estável.",
      LOCAL_PUBLISH_OUTPUT_MISSING:
        "A saída de build esperada está ausente. Verifique o comando de build e a pasta de saída.",
      LOCAL_PUBLISH_START_FAILED:
        "Não foi possível iniciar o app compilado. Revise o comando de início em produção.",
      LOCAL_PUBLISH_HEALTH_FAILED:
        "O app compilado não passou na verificação de disponibilidade. Revise o servidor e o caminho de verificação.",
      LOCAL_PUBLISH_SAVE_FAILED:
        "Não foi possível salvar as configurações de build ou o estado da versão. Verifique o host e tente novamente.",
      LOCAL_PUBLISH_STOPPED: "Este app está parado. O proprietário pode iniciar o build mantido.",
      LOCAL_PUBLISH_RELEASE_MISSING:
        "Esse build ou arquivo não está disponível. Atualize a lista de builds.",
      LOCAL_PUBLISH_INTERRUPTED:
        "O host parou antes de o build terminar. Inicie outro quando ele estiver pronto.",
    },
  },
} as const;

const ru = {
  local: {
    panel: {
      title: "На {{host}}",
      intro:
        "Держите собранную версию {{project}} запущенной, чтобы открывать её без запуска разработки каждый раз. Компьютер должен оставаться в сети.",
      offline:
        "Не в сети · Последнее известное состояние. Подключитесь к {{host}}, чтобы изменять или открывать приложения.",
      checking: "Проверка локальных сборок...",
      refresh: "Обновить",
      addApp: "Добавить приложение",
      limit: "В этом рабочем пространстве можно разместить до восьми локальных приложений.",
      reviewed: "Я проверил текущее состояние",
      openFailed:
        "Не удалось открыть эту сборку. Обновите страницу и проверьте выбранный компьютер.",
    },
    choices: {
      none: "Локальных приложений пока нет. Выберите рекомендуемый шаблон или добавьте приложение. Ничего не запускается, пока вы не сохраните.",
      row: "{{name}} - {{state}}",
    },
    status: {
      offline: "Не в сети",
      running: "Работает",
      building: "Сборка...",
      stopped: "остановлено",
      starting: "запускается",
      failed: "ошибка",
    },
    buildStatus: {
      building: "выполняется",
      succeeded: "успешно",
      failed: "ошибка",
      canceled: "отменена",
    },
    primary: {
      viewFiles: "Показать файлы",
      openApp: "Открыть приложение",
      startApp: "Запустить приложение",
      buildRun: "Собрать и запустить",
    },
    app: {
      back: "Назад к приложениям",
      latestBuild: "Последняя сборка: {{status}} · {{date}}",
      buildCode: "{{message}} {{note}} ({{code}})",
      currentAvailable: "Текущая сборка остаётся доступной.",
      manual: "Сборка вручную",
      every_one: "Каждую {{count}} минуту, пока {{host}} не в режиме сна и Amble запущен",
      every_few: "Каждые {{count}} минуты, пока {{host}} не в режиме сна и Amble запущен",
      every_many: "Каждые {{count}} минут, пока {{host}} не в режиме сна и Amble запущен",
      every_other: "Каждые {{count}} минуты, пока {{host}} не в режиме сна и Amble запущен",
      paused: " · Автосборка приостановлена",
      nextBuild: "Следующая сборка: {{date}}",
      resume: "Возобновить автосборку",
    },
    actions: {
      share: "Поделиться приложением",
      buildLatest: "Собрать последнюю версию",
      edit: "Изменить настройки",
      stop: "Остановить",
      remove: "Удалить",
      stopTitle: "Остановить {{name}}?",
      stopMessage:
        "Пользователи будут отключены, текущая сборка прервётся, а автосборка будет приостановлена.",
      stopConfirm: "Остановить",
      removeTitle: "Удалить локальное приложение?",
      removeMessage:
        "Общие ссылки на это приложение перестанут работать. Данные, созданные во время работы, останутся на компьютере.",
      removeConfirm: "Удалить",
    },
    history: {
      previous: "Предыдущие сборки",
      useBuild: "Использовать эту сборку",
      useTitle: "Использовать эту сборку?",
      useMessage: "Пользователи {{name}} переподключатся к этой сборке.{{note}}",
      replaceNote: " Следующая автосборка заменит её.",
      files_one: "{{count}} файл",
      files_few: "{{count}} файла",
      files_many: "{{count}} файлов",
      files_other: "{{count}} файла",
      bytes_one: "{{formatted}} байт",
      bytes_few: "{{formatted}} байта",
      bytes_many: "{{formatted}} байт",
      bytes_other: "{{formatted}} байта",
      summary: "{{date}} - {{files}} - {{bytes}} {{current}}",
      current: "- Текущая",
    },
    settings: {
      hint: "Сборки используют текущие файлы этого рабочего пространства, включая незафиксированные изменения.",
      save: "Сохранить настройки",
      saveBuild: "Сохранить и собрать",
      useSaved: "Использовать сохранённые настройки",
      back: "Назад",
    },
    form: {
      appName: "Название приложения",
      appId: "ID приложения",
      modeWebsite: "Сайт",
      modeServer: "Сервер",
      modeFiles: "Файлы",
      outputFolder: "Папка вывода",
      buildExecutable: "Исполняемый файл сборки (необязательно)",
      buildArgs: "Аргументы сборки (массив JSON)",
      buildInvocation: "Точный вызов сборки: исполняемый файл {{command}}; аргументы {{args}}",
      startInvocation: "Точный вызов запуска: исполняемый файл {{command}}; аргументы {{args}}",
      noShell:
        "Amble запускает один исполняемый файл без оболочки. Для нескольких шагов используйте скрипт пакета. Пустая команда использует уже созданный вывод.",
      startExecutable: "Исполняемый файл запуска в рабочем режиме",
      startArgs: "Аргументы запуска (массив JSON)",
      healthPath: "Путь проверки состояния",
      placeholders:
        "Используйте точно аргументы {{port}} и {{host}} для выделенного локального сервиса. Вывод должен содержать все зависимости времени выполнения.",
      spaOn: "Резервная страница SPA включена",
      spaOff: "Резервная страница SPA выключена",
      automatic: "Автосборка",
      cadenceManual: "Вручную",
      cadenceRepeat: "Повторять",
      minutes: "Каждые (минуты, 5–10080)",
    },
    messages: {
      checkFailed: "Не удалось проверить сборки. Подключитесь к выбранному компьютеру и обновите.",
      unknownResult:
        "Результат неизвестен. Обновите, чтобы проверить текущее приложение, прежде чем выбирать другое действие.",
      connectionChanged:
        "Результат неизвестен после смены подключения. Обновите, чтобы проверить текущее состояние.",
      staleSaved:
        "Сохранённые настройки изменились. Сохраните свои правки ещё раз явно или используйте сохранённые настройки.",
      saveUnclear:
        "Результат сохранения неясен. Обновите и проверьте текущие настройки перед сборкой.",
      reviewUnknown:
        "Проверьте текущее состояние, прежде чем выбирать действие. Предыдущий запрос не повторялся.",
      invalidFields:
        "Проверьте ID приложения, название, относительную папку вывода, аргументы команды и частоту (5–10080 минут).",
      invalidArgs: 'Аргументы должны быть массивом JSON из строк, например ["run","build"].',
      settingsSaved: "Настройки сохранены. {{message}}",
      withCode: "{{message}} ({{code}})",
    },
    codes: {
      LOCAL_PUBLISH_UNAVAILABLE:
        "Локальная публикация недоступна. Подключитесь к хосту и проверьте снова.",
      LOCAL_PUBLISH_INVALID_CONFIG:
        "Эти настройки сборки недопустимы. Проверьте поля и сохраните снова.",
      LOCAL_PUBLISH_STALE_CONFIG:
        "Настройки сборки изменились. Проверьте сохранённые настройки, прежде чем сохранять правки.",
      LOCAL_PUBLISH_SCOPE_DENIED:
        "Одобренный проект этого приложения недоступен или изменился. Проверьте проект и сохраните настройки снова.",
      LOCAL_PUBLISH_AUTOMATION_DENIED:
        "Этот проект не разрешает автоматические команды. Проверьте настройку проекта перед сборкой.",
      LOCAL_PUBLISH_CAPACITY:
        "Локальная публикация достигла предела хранилища или ресурсов. Проверьте сохранённые сборки на хосте.",
      LOCAL_PUBLISH_BUSY:
        "Выполняется другая локальная сборка. Повторите попытку после её завершения.",
      LOCAL_PUBLISH_BUILD_FAILED:
        "Сборка не удалась. Проверьте команду сборки проекта и повторите попытку.",
      LOCAL_PUBLISH_BUILD_TIMEOUT:
        "Сборка превысила лимит времени. Проверьте команду сборки проекта, прежде чем повторять.",
      LOCAL_PUBLISH_BUILD_CANCELED: "Сборка остановлена. Запустите другую, когда будете готовы.",
      LOCAL_PUBLISH_OUTPUT_DENIED:
        "Вывод сборки содержит неподдерживаемый или закрытый файл. Проверьте папку вывода.",
      LOCAL_PUBLISH_OUTPUT_CHANGED:
        "Файлы сборки изменились во время проверки. Соберите заново из стабильного вывода.",
      LOCAL_PUBLISH_OUTPUT_MISSING:
        "Ожидаемый вывод сборки отсутствует. Проверьте команду сборки и папку вывода.",
      LOCAL_PUBLISH_START_FAILED:
        "Не удалось запустить собранное приложение. Проверьте его команду запуска в рабочем режиме.",
      LOCAL_PUBLISH_HEALTH_FAILED:
        "Собранное приложение не прошло проверку доступности. Проверьте его сервер и путь проверки состояния.",
      LOCAL_PUBLISH_SAVE_FAILED:
        "Не удалось сохранить настройки сборки или состояние выпуска. Проверьте хост и повторите попытку.",
      LOCAL_PUBLISH_STOPPED:
        "Это приложение остановлено. Его владелец может запустить сохранённую сборку.",
      LOCAL_PUBLISH_RELEASE_MISSING: "Эта сборка или файл недоступны. Обновите список сборок.",
      LOCAL_PUBLISH_INTERRUPTED:
        "Хост остановился до завершения сборки. Запустите другую, когда он будет готов.",
    },
  },
} as const;

const uk = {
  local: {
    panel: {
      title: "На {{host}}",
      intro:
        "Тримайте зібрану версію {{project}} запущеною, щоб відкривати її без щоразового запуску розробки. Комп'ютер має залишатися в мережі.",
      offline:
        "Не в мережі · Останній відомий стан. Підключіться до {{host}}, щоб змінювати або відкривати застосунки.",
      checking: "Перевірка локальних збірок...",
      refresh: "Оновити",
      addApp: "Додати застосунок",
      limit: "У цьому робочому просторі можна мати до восьми локальних застосунків.",
      reviewed: "Я переглянув поточний стан",
      openFailed: "Не вдалося відкрити цю збірку. Оновіть і перевірте вибраний комп'ютер.",
    },
    choices: {
      none: "Локальних застосунків поки немає. Виберіть запропонований шаблон або додайте застосунок. Нічого не запускається, доки ви не збережете.",
      row: "{{name}} - {{state}}",
    },
    status: {
      offline: "Не в мережі",
      running: "Працює",
      building: "Збирання...",
      stopped: "зупинено",
      starting: "запускається",
      failed: "помилка",
    },
    buildStatus: {
      building: "триває",
      succeeded: "успішно",
      failed: "помилка",
      canceled: "скасовано",
    },
    primary: {
      viewFiles: "Переглянути файли",
      openApp: "Відкрити застосунок",
      startApp: "Запустити застосунок",
      buildRun: "Зібрати й запустити",
    },
    app: {
      back: "Назад до застосунків",
      latestBuild: "Остання збірка: {{status}} · {{date}}",
      buildCode: "{{message}} {{note}} ({{code}})",
      currentAvailable: "Поточна збірка залишається доступною.",
      manual: "Ручне збирання",
      every_one: "Щохвилини ({{count}} хв), поки {{host}} не в режимі сну й Amble запущено",
      every_few: "Кожні {{count}} хвилини, поки {{host}} не в режимі сну й Amble запущено",
      every_many: "Кожні {{count}} хвилин, поки {{host}} не в режимі сну й Amble запущено",
      every_other: "Кожні {{count}} хвилини, поки {{host}} не в режимі сну й Amble запущено",
      paused: " · Автоматичне збирання призупинено",
      nextBuild: "Наступна збірка: {{date}}",
      resume: "Відновити автоматичне збирання",
    },
    actions: {
      share: "Поділитися застосунком",
      buildLatest: "Зібрати останню версію",
      edit: "Змінити налаштування",
      stop: "Зупинити",
      remove: "Видалити",
      stopTitle: "Зупинити {{name}}?",
      stopMessage:
        "Користувачів буде відключено, поточну збірку зупинено, а автоматичне збирання призупинено.",
      stopConfirm: "Зупинити",
      removeTitle: "Видалити локальний застосунок?",
      removeMessage:
        "Спільні посилання на цей застосунок перестануть працювати. Дані, створені під час роботи, залишаться на комп'ютері.",
      removeConfirm: "Видалити",
    },
    history: {
      previous: "Попередні збірки",
      useBuild: "Використати цю збірку",
      useTitle: "Використати цю збірку?",
      useMessage: "Користувачі {{name}} повторно підключаться до цієї збірки.{{note}}",
      replaceNote: " Наступна автоматична збірка замінить її.",
      files_one: "{{count}} файл",
      files_few: "{{count}} файли",
      files_many: "{{count}} файлів",
      files_other: "{{count}} файлу",
      bytes_one: "{{formatted}} байт",
      bytes_few: "{{formatted}} байти",
      bytes_many: "{{formatted}} байтів",
      bytes_other: "{{formatted}} байта",
      summary: "{{date}} - {{files}} - {{bytes}} {{current}}",
      current: "- Поточна",
    },
    settings: {
      hint: "Збірки використовують поточні файли цього робочого простору, зокрема незафіксовані зміни.",
      save: "Зберегти налаштування",
      saveBuild: "Зберегти й зібрати",
      useSaved: "Використати збережені налаштування",
      back: "Назад",
    },
    form: {
      appName: "Назва застосунку",
      appId: "ID застосунку",
      modeWebsite: "Вебсайт",
      modeServer: "Сервер",
      modeFiles: "Файли",
      outputFolder: "Папка виводу",
      buildExecutable: "Виконуваний файл збірки (необов'язково)",
      buildArgs: "Аргументи збірки (масив JSON)",
      buildInvocation: "Точний виклик збірки: виконуваний файл {{command}}; аргументи {{args}}",
      startInvocation: "Точний виклик запуску: виконуваний файл {{command}}; аргументи {{args}}",
      noShell:
        "Amble запускає один виконуваний файл без оболонки. Для кількох кроків використовуйте скрипт пакета. Порожня команда використовує наявний згенерований вивід.",
      startExecutable: "Виконуваний файл запуску у виробничому режимі",
      startArgs: "Аргументи запуску (масив JSON)",
      healthPath: "Шлях перевірки стану",
      placeholders:
        "Використовуйте точно аргументи {{port}} і {{host}} для виділеної локальної служби. Вивід має містити всі залежності часу виконання.",
      spaOn: "Резервна сторінка SPA увімкнена",
      spaOff: "Резервна сторінка SPA вимкнена",
      automatic: "Автоматичне збирання",
      cadenceManual: "Вручну",
      cadenceRepeat: "Повторювати",
      minutes: "Кожні (хвилини, 5–10080)",
    },
    messages: {
      checkFailed: "Не вдалося перевірити збірки. Підключіться до вибраного комп'ютера й оновіть.",
      unknownResult:
        "Результат невідомий. Оновіть, щоб перевірити поточний застосунок, перш ніж вибирати іншу дію.",
      connectionChanged:
        "Результат невідомий після зміни підключення. Оновіть, щоб переглянути поточний стан.",
      staleSaved:
        "Збережені налаштування змінилися. Збережіть свої зміни ще раз явно або використайте збережені налаштування.",
      saveUnclear:
        "Результат збереження неясний. Оновіть і перевірте поточні налаштування перед збиранням.",
      reviewUnknown:
        "Перегляньте поточний стан, перш ніж вибирати дію. Попередній запит не повторювався.",
      invalidFields:
        "Перевірте ID застосунку, назву, відносну папку виводу, аргументи команди та частоту (5–10080 хвилин).",
      invalidArgs: 'Аргументи мають бути масивом JSON із рядків, наприклад ["run","build"].',
      settingsSaved: "Налаштування збережено. {{message}}",
      withCode: "{{message}} ({{code}})",
    },
    codes: {
      LOCAL_PUBLISH_UNAVAILABLE:
        "Локальна публікація недоступна. Підключіться до хоста й перевірте знову.",
      LOCAL_PUBLISH_INVALID_CONFIG:
        "Ці налаштування збірки недійсні. Перевірте поля й збережіть знову.",
      LOCAL_PUBLISH_STALE_CONFIG:
        "Налаштування збірки змінилися. Перегляньте збережені налаштування, перш ніж зберігати свої зміни.",
      LOCAL_PUBLISH_SCOPE_DENIED:
        "Схвалений проєкт цього застосунку недоступний або змінився. Перевірте проєкт і збережіть налаштування знову.",
      LOCAL_PUBLISH_AUTOMATION_DENIED:
        "Цей проєкт не дозволяє автоматизовані команди. Перевірте налаштування проєкту перед збиранням.",
      LOCAL_PUBLISH_CAPACITY:
        "Локальна публікація досягла ліміту сховища чи ресурсів. Перегляньте збережені збірки на хості.",
      LOCAL_PUBLISH_BUSY: "Триває інша локальна збірка. Спробуйте знову, коли вона завершиться.",
      LOCAL_PUBLISH_BUILD_FAILED:
        "Збірка не вдалася. Перевірте команду збирання проєкту й спробуйте знову.",
      LOCAL_PUBLISH_BUILD_TIMEOUT:
        "Збірка перевищила ліміт часу. Перевірте команду збирання проєкту, перш ніж пробувати знову.",
      LOCAL_PUBLISH_BUILD_CANCELED: "Збірку зупинено. Запустіть іншу, коли будете готові.",
      LOCAL_PUBLISH_OUTPUT_DENIED:
        "Вивід збірки містить непідтримуваний або приватний файл. Перевірте папку виводу.",
      LOCAL_PUBLISH_OUTPUT_CHANGED:
        "Файли збірки змінилися під час перевірки. Зберіть знову зі стабільного виводу.",
      LOCAL_PUBLISH_OUTPUT_MISSING:
        "Очікуваний вивід збірки відсутній. Перевірте команду збирання та папку виводу.",
      LOCAL_PUBLISH_START_FAILED:
        "Не вдалося запустити зібраний застосунок. Перевірте його команду запуску у виробничому режимі.",
      LOCAL_PUBLISH_HEALTH_FAILED:
        "Зібраний застосунок не пройшов перевірку доступності. Перевірте його сервер і шлях перевірки стану.",
      LOCAL_PUBLISH_SAVE_FAILED:
        "Не вдалося зберегти налаштування збірки або стан випуску. Перевірте хост і спробуйте знову.",
      LOCAL_PUBLISH_STOPPED:
        "Цей застосунок зупинено. Його власник може запустити збережену збірку.",
      LOCAL_PUBLISH_RELEASE_MISSING: "Ця збірка або файл недоступні. Оновіть список збірок.",
      LOCAL_PUBLISH_INTERRUPTED:
        "Хост зупинився до завершення збірки. Запустіть іншу, коли він буде готовий.",
    },
  },
} as const;

const ar = {
  local: {
    panel: {
      title: "على {{host}}",
      intro:
        "أبقِ نسخة مبنية من {{project}} قيد التشغيل لفتحها دون بدء التطوير في كل مرة. يجب أن يظل الكمبيوتر متصلاً بالإنترنت.",
      offline: "غير متصل · آخر حالة معروفة. أعد الاتصال بـ {{host}} لتغيير التطبيقات أو فتحها.",
      checking: "جارٍ فحص البنى المحلية...",
      refresh: "تحديث",
      addApp: "إضافة تطبيق",
      limit: "تدعم مساحة العمل هذه حتى ثمانية تطبيقات محلية.",
      reviewed: "راجعت الحالة الحالية",
      openFailed: "تعذّر فتح هذه النسخة. حدّث الصفحة وتحقق من الكمبيوتر المحدد.",
    },
    choices: {
      none: "لا توجد تطبيقات محلية بعد. اختر وصفة مقترحة أو أضف تطبيقًا. لن يعمل شيء حتى تحفظ.",
      row: "{{name}} - {{state}}",
    },
    status: {
      offline: "غير متصل",
      running: "قيد التشغيل",
      building: "جارٍ البناء...",
      stopped: "متوقف",
      starting: "قيد البدء",
      failed: "فشل",
    },
    buildStatus: {
      building: "جارٍ البناء",
      succeeded: "نجح",
      failed: "فشل",
      canceled: "أُلغي",
    },
    primary: {
      viewFiles: "عرض الملفات",
      openApp: "فتح التطبيق",
      startApp: "بدء التطبيق",
      buildRun: "بناء وتشغيل",
    },
    app: {
      back: "العودة إلى التطبيقات",
      latestBuild: "آخر بناء: {{status}} · {{date}}",
      buildCode: "{{message}} {{note}} ({{code}})",
      currentAvailable: "ما زالت النسخة الحالية متاحة.",
      manual: "بناء يدوي",
      every_zero: "كل {{count}} دقيقة طالما {{host}} نشط وAmble قيد التشغيل",
      every_one: "كل دقيقة طالما {{host}} نشط وAmble قيد التشغيل",
      every_two: "كل دقيقتين طالما {{host}} نشط وAmble قيد التشغيل",
      every_few: "كل {{count}} دقائق طالما {{host}} نشط وAmble قيد التشغيل",
      every_many: "كل {{count}} دقيقة طالما {{host}} نشط وAmble قيد التشغيل",
      every_other: "كل {{count}} دقيقة طالما {{host}} نشط وAmble قيد التشغيل",
      paused: " · البناء التلقائي متوقف مؤقتًا",
      nextBuild: "البناء التالي: {{date}}",
      resume: "استئناف البناء التلقائي",
    },
    actions: {
      share: "مشاركة التطبيق",
      buildLatest: "بناء أحدث إصدار",
      edit: "تعديل الإعدادات",
      stop: "إيقاف",
      remove: "إزالة",
      stopTitle: "إيقاف {{name}}؟",
      stopMessage: "سيُفصل المستخدمون، وسيتوقف أي بناء قيد التنفيذ، وسيتوقف البناء التلقائي مؤقتًا.",
      stopConfirm: "إيقاف",
      removeTitle: "إزالة التطبيق المحلي؟",
      removeMessage:
        "ستتوقف الروابط المشتركة لهذا التطبيق عن العمل. تبقى البيانات التي أنشأها التطبيق أثناء التشغيل على الكمبيوتر.",
      removeConfirm: "إزالة",
    },
    history: {
      previous: "البنى السابقة",
      useBuild: "استخدام هذه النسخة",
      useTitle: "استخدام هذه النسخة؟",
      useMessage: "سيعيد مستخدمو {{name}} الاتصال بهذه النسخة.{{note}}",
      replaceNote: " سيحلّ البناء التلقائي التالي محلها.",
      files_zero: "{{count}} ملف",
      files_one: "ملف واحد",
      files_two: "ملفان",
      files_few: "{{count}} ملفات",
      files_many: "{{count}} ملفًا",
      files_other: "{{count}} ملف",
      bytes_zero: "{{formatted}} بايت",
      bytes_one: "بايت واحد",
      bytes_two: "بايتان",
      bytes_few: "{{formatted}} بايتات",
      bytes_many: "{{formatted}} بايتًا",
      bytes_other: "{{formatted}} بايت",
      summary: "{{date}} - {{files}} - {{bytes}} {{current}}",
      current: "- الحالية",
    },
    settings: {
      hint: "تستخدم عمليات البناء الملفات الحالية لمساحة العمل هذه، بما فيها التغييرات غير المثبتة.",
      save: "حفظ الإعدادات",
      saveBuild: "حفظ وبناء",
      useSaved: "استخدام الإعدادات المحفوظة",
      back: "رجوع",
    },
    form: {
      appName: "اسم التطبيق",
      appId: "معرّف التطبيق",
      modeWebsite: "موقع ويب",
      modeServer: "خادم",
      modeFiles: "ملفات",
      outputFolder: "مجلد الإخراج",
      buildExecutable: "ملف البناء التنفيذي (اختياري)",
      buildArgs: "وسائط البناء (مصفوفة JSON)",
      buildInvocation: "استدعاء البناء بالضبط: الملف التنفيذي {{command}}؛ الوسائط {{args}}",
      startInvocation: "استدعاء البدء بالضبط: الملف التنفيذي {{command}}؛ الوسائط {{args}}",
      noShell:
        "يشغّل Amble ملفًا تنفيذيًا واحدًا دون صدفة. استخدم نصًا برمجيًا للحزمة لتنفيذ عدة خطوات. يستخدم الأمر الفارغ المخرجات المولّدة الموجودة.",
      startExecutable: "الملف التنفيذي لبدء الإنتاج",
      startArgs: "وسائط البدء (مصفوفة JSON)",
      healthPath: "مسار فحص الحالة",
      placeholders:
        "استخدم الوسيطين {{port}} و{{host}} بالضبط لخدمة loopback المخصصة. يجب أن تتضمن المخرجات تبعيات وقت التشغيل.",
      spaOn: "الرجوع إلى SPA مفعّل",
      spaOff: "الرجوع إلى SPA معطّل",
      automatic: "البناء التلقائي",
      cadenceManual: "يدوي",
      cadenceRepeat: "تكرار",
      minutes: "كل (دقائق، 5–10080)",
    },
    messages: {
      checkFailed: "تعذّر فحص البنى. أعد الاتصال بالكمبيوتر المحدد ثم حدّث.",
      unknownResult: "النتيجة غير معروفة. حدّث لفحص التطبيق الحالي قبل اختيار إجراء آخر.",
      connectionChanged: "النتيجة غير معروفة بعد تغيّر الاتصال. حدّث لمراجعة الحالة الحالية.",
      staleSaved:
        "تغيّرت الإعدادات المحفوظة. احتفظ بتعديلاتك واحفظ مجددًا بشكل صريح، أو استخدم الإعدادات المحفوظة.",
      saveUnclear: "نتيجة الحفظ غير واضحة. حدّث وافحص الإعدادات الحالية قبل البناء.",
      reviewUnknown: "راجع الحالة الحالية قبل اختيار إجراء. لم تُعَد محاولة الطلب السابق.",
      invalidFields:
        "راجع معرّف التطبيق والاسم ومجلد الإخراج النسبي ووسائط الأمر والتكرار (5–10080 دقيقة).",
      invalidArgs: 'يجب أن تكون الوسائط مصفوفة JSON من السلاسل النصية، مثل ["run","build"].',
      settingsSaved: "تم حفظ الإعدادات. {{message}}",
      withCode: "{{message}} ({{code}})",
    },
    codes: {
      LOCAL_PUBLISH_UNAVAILABLE: "النشر المحلي غير متاح. أعد الاتصال بالمضيف وافحص مجددًا.",
      LOCAL_PUBLISH_INVALID_CONFIG: "إعدادات البناء هذه غير صالحة. راجع الحقول واحفظ مجددًا.",
      LOCAL_PUBLISH_STALE_CONFIG: "تغيّرت إعدادات البناء. راجع الإعدادات المحفوظة قبل حفظ تعديلاتك.",
      LOCAL_PUBLISH_SCOPE_DENIED:
        "المشروع المعتمد لهذا التطبيق غير متاح أو تغيّر. راجع مشروعه واحفظ الإعدادات مجددًا.",
      LOCAL_PUBLISH_AUTOMATION_DENIED:
        "لا يسمح هذا المشروع بالأوامر الآلية. راجع إعداد المشروع قبل البناء.",
      LOCAL_PUBLISH_CAPACITY:
        "بلغ النشر المحلي حدًا للتخزين أو الموارد. راجع البنى المحتفظ بها على المضيف.",
      LOCAL_PUBLISH_BUSY: "هناك بناء محلي آخر قيد التشغيل. حاول مجددًا عند انتهائه.",
      LOCAL_PUBLISH_BUILD_FAILED: "فشل البناء. تحقق من أمر البناء في المشروع وحاول مجددًا.",
      LOCAL_PUBLISH_BUILD_TIMEOUT:
        "تجاوز البناء حده الزمني. تحقق من أمر البناء في المشروع قبل المحاولة مجددًا.",
      LOCAL_PUBLISH_BUILD_CANCELED: "توقف البناء. ابدأ بناءً آخر عندما تكون جاهزًا.",
      LOCAL_PUBLISH_OUTPUT_DENIED:
        "تحتوي مخرجات البناء على ملف غير مدعوم أو خاص. راجع مجلد الإخراج.",
      LOCAL_PUBLISH_OUTPUT_CHANGED: "تغيّرت ملفات البناء أثناء التحقق. ابنِ مجددًا من مخرجات مستقرة.",
      LOCAL_PUBLISH_OUTPUT_MISSING:
        "مخرجات البناء المتوقعة مفقودة. تحقق من أمر البناء ومجلد الإخراج.",
      LOCAL_PUBLISH_START_FAILED: "تعذّر بدء التطبيق المبني. راجع أمر بدء الإنتاج الخاص به.",
      LOCAL_PUBLISH_HEALTH_FAILED:
        "لم يجتز التطبيق المبني فحص التوفر. راجع خادمه ومسار فحص الحالة.",
      LOCAL_PUBLISH_SAVE_FAILED:
        "تعذّر حفظ إعدادات البناء أو حالة الإصدار. تحقق من المضيف وحاول مجددًا.",
      LOCAL_PUBLISH_STOPPED: "هذا التطبيق متوقف. يمكن لمالكه بدء النسخة المحتفظ بها.",
      LOCAL_PUBLISH_RELEASE_MISSING: "هذه النسخة أو الملف غير متاح. حدّث قائمة البنى.",
      LOCAL_PUBLISH_INTERRUPTED: "توقف المضيف قبل انتهاء البناء. ابدأ بناءً آخر عندما يكون جاهزًا.",
    },
  },
} as const;

const ja = {
  local: {
    panel: {
      title: "{{host}} 上",
      intro:
        "{{project}} のビルド済みバージョンを実行したままにして、毎回開発を起動せずに開けます。コンピューターはオンラインのままにしてください。",
      offline:
        "オフライン · 最後に確認した状態です。アプリを変更または開くには {{host}} に再接続してください。",
      checking: "ローカルビルドを確認中...",
      refresh: "更新",
      addApp: "アプリを追加",
      limit: "このワークスペースでは、ローカルアプリは最大8つまでです。",
      reviewed: "現在の状態を確認しました",
      openFailed:
        "このビルドを開けませんでした。更新して、選択中のコンピューターを確認してください。",
    },
    choices: {
      none: "ローカルアプリはまだありません。おすすめのレシピを選ぶか、アプリを追加してください。保存するまで何も実行されません。",
      row: "{{name}} - {{state}}",
    },
    status: {
      offline: "オフライン",
      running: "実行中",
      building: "ビルド中...",
      stopped: "停止中",
      starting: "起動中",
      failed: "失敗",
    },
    buildStatus: {
      building: "ビルド中",
      succeeded: "成功",
      failed: "失敗",
      canceled: "キャンセル",
    },
    primary: {
      viewFiles: "ファイルを表示",
      openApp: "アプリを開く",
      startApp: "アプリを起動",
      buildRun: "ビルドして実行",
    },
    app: {
      back: "アプリに戻る",
      latestBuild: "最新ビルド: {{status}} · {{date}}",
      buildCode: "{{message}} {{note}} ({{code}})",
      currentAvailable: "現在のビルドは引き続き利用できます。",
      manual: "手動ビルド",
      every_other: "{{host}} がスリープしておらず Amble が実行中の間、{{count}}分ごと",
      paused: " · 自動ビルドは一時停止中",
      nextBuild: "次のビルド: {{date}}",
      resume: "自動ビルドを再開",
    },
    actions: {
      share: "アプリを共有",
      buildLatest: "最新をビルド",
      edit: "設定を編集",
      stop: "停止",
      remove: "削除",
      stopTitle: "{{name}} を停止しますか？",
      stopMessage:
        "利用中のユーザーは切断され、進行中のビルドは停止し、自動ビルドは一時停止します。",
      stopConfirm: "停止",
      removeTitle: "ローカルアプリを削除しますか？",
      removeMessage:
        "このアプリの共有リンクは使えなくなります。実行時に作成されたデータはコンピューターに残ります。",
      removeConfirm: "削除",
    },
    history: {
      previous: "以前のビルド",
      useBuild: "このビルドを使用",
      useTitle: "このビルドを使用しますか？",
      useMessage: "{{name}} を利用中のユーザーはこのビルドに再接続します。{{note}}",
      replaceNote: "次の自動ビルドで置き換えられます。",
      files_other: "{{count}} ファイル",
      bytes_other: "{{formatted}} バイト",
      summary: "{{date}} - {{files}} - {{bytes}} {{current}}",
      current: "- 現在",
    },
    settings: {
      hint: "ビルドには、コミットされていない変更を含め、このワークスペースの現在のファイルが使われます。",
      save: "設定を保存",
      saveBuild: "保存してビルド",
      useSaved: "保存済みの設定を使用",
      back: "戻る",
    },
    form: {
      appName: "アプリ名",
      appId: "アプリ ID",
      modeWebsite: "ウェブサイト",
      modeServer: "サーバー",
      modeFiles: "ファイル",
      outputFolder: "出力フォルダー",
      buildExecutable: "ビルド実行ファイル (任意)",
      buildArgs: "ビルド引数 (JSON 配列)",
      buildInvocation: "ビルドの正確な呼び出し: 実行ファイル {{command}}、引数 {{args}}",
      startInvocation: "起動の正確な呼び出し: 実行ファイル {{command}}、引数 {{args}}",
      noShell:
        "Amble はシェルを使わず、1つの実行ファイルを実行します。複数の手順にはパッケージスクリプトを使用してください。コマンドが空の場合は、既存の生成済み出力を使用します。",
      startExecutable: "本番起動の実行ファイル",
      startArgs: "起動引数 (JSON 配列)",
      healthPath: "ヘルスパス",
      placeholders:
        "割り当てられたループバックサービスには、引数 {{port}} と {{host}} をそのまま使用してください。出力には実行時の依存関係を含める必要があります。",
      spaOn: "SPA フォールバック: オン",
      spaOff: "SPA フォールバック: オフ",
      automatic: "自動ビルド",
      cadenceManual: "手動",
      cadenceRepeat: "繰り返し",
      minutes: "間隔 (分、5～10080)",
    },
    messages: {
      checkFailed:
        "ビルドを確認できませんでした。選択中のコンピューターに再接続して更新してください。",
      unknownResult: "結果が不明です。別の操作を選ぶ前に、更新して現在のアプリを確認してください。",
      connectionChanged: "接続の変更後、結果が不明です。更新して現在の状態を確認してください。",
      staleSaved:
        "保存済みの設定が変更されました。編集内容を保持して明示的に再保存するか、保存済みの設定を使用してください。",
      saveUnclear: "保存結果が不明です。ビルドする前に、更新して現在の設定を確認してください。",
      reviewUnknown:
        "操作を選ぶ前に現在の状態を確認してください。前回のリクエストは再試行されていません。",
      invalidFields:
        "アプリ ID、名前、相対的な出力フォルダー、コマンド引数、頻度 (5～10080分) を確認してください。",
      invalidArgs: '引数は文字列の JSON 配列にしてください。例: ["run","build"]',
      settingsSaved: "設定を保存しました。{{message}}",
      withCode: "{{message}} ({{code}})",
    },
    codes: {
      LOCAL_PUBLISH_UNAVAILABLE:
        "ローカル公開は利用できません。ホストに再接続して、もう一度確認してください。",
      LOCAL_PUBLISH_INVALID_CONFIG:
        "このビルド設定は無効です。項目を確認して、もう一度保存してください。",
      LOCAL_PUBLISH_STALE_CONFIG:
        "ビルド設定が変更されました。編集内容を保存する前に、保存済みの設定を確認してください。",
      LOCAL_PUBLISH_SCOPE_DENIED:
        "このアプリの承認済みプロジェクトが利用できないか、変更されました。プロジェクトを確認して、設定をもう一度保存してください。",
      LOCAL_PUBLISH_AUTOMATION_DENIED:
        "このプロジェクトでは自動コマンドが許可されていません。ビルドする前にプロジェクトの設定を確認してください。",
      LOCAL_PUBLISH_CAPACITY:
        "ローカル公開がストレージまたはリソースの上限に達しました。ホストに保持されているビルドを確認してください。",
      LOCAL_PUBLISH_BUSY: "別のローカルビルドが実行中です。完了してからもう一度お試しください。",
      LOCAL_PUBLISH_BUILD_FAILED:
        "ビルドに失敗しました。プロジェクトのビルドコマンドを確認して、もう一度お試しください。",
      LOCAL_PUBLISH_BUILD_TIMEOUT:
        "ビルドが制限時間を超えました。もう一度試す前に、プロジェクトのビルドコマンドを確認してください。",
      LOCAL_PUBLISH_BUILD_CANCELED:
        "ビルドが停止しました。準備ができたら、もう一度ビルドを開始してください。",
      LOCAL_PUBLISH_OUTPUT_DENIED:
        "ビルド出力に、サポートされていないファイルまたは非公開のファイルが含まれています。出力フォルダーを確認してください。",
      LOCAL_PUBLISH_OUTPUT_CHANGED:
        "検証中にビルドファイルが変更されました。安定した出力から、もう一度ビルドしてください。",
      LOCAL_PUBLISH_OUTPUT_MISSING:
        "期待されるビルド出力が見つかりません。ビルドコマンドと出力フォルダーを確認してください。",
      LOCAL_PUBLISH_START_FAILED:
        "ビルド済みのアプリを起動できませんでした。本番起動コマンドを確認してください。",
      LOCAL_PUBLISH_HEALTH_FAILED:
        "ビルド済みのアプリが可用性チェックに合格しませんでした。サーバーとヘルスパスを確認してください。",
      LOCAL_PUBLISH_SAVE_FAILED:
        "ビルド設定またはリリース状態を保存できませんでした。ホストを確認して、もう一度お試しください。",
      LOCAL_PUBLISH_STOPPED: "このアプリは停止中です。所有者は保持されているビルドを起動できます。",
      LOCAL_PUBLISH_RELEASE_MISSING:
        "そのビルドまたはファイルは利用できません。ビルド一覧を更新してください。",
      LOCAL_PUBLISH_INTERRUPTED:
        "ビルドが完了する前にホストが停止しました。準備ができたら、もう一度ビルドを開始してください。",
    },
  },
} as const;

const ko = {
  local: {
    panel: {
      title: "{{host}}에서",
      intro:
        "{{project}}의 빌드된 버전을 계속 실행해 두면 매번 개발을 시작하지 않고도 열 수 있습니다. 컴퓨터는 온라인 상태를 유지해야 합니다.",
      offline:
        "오프라인 · 마지막으로 확인된 상태입니다. 앱을 변경하거나 열려면 {{host}}에 다시 연결하세요.",
      checking: "로컬 빌드 확인 중...",
      refresh: "새로고침",
      addApp: "앱 추가",
      limit: "이 작업 공간에서는 로컬 앱을 최대 8개까지 사용할 수 있습니다.",
      reviewed: "현재 상태를 확인했습니다",
      openFailed: "이 빌드를 열 수 없습니다. 새로고침한 후 선택한 컴퓨터를 확인하세요.",
    },
    choices: {
      none: "아직 로컬 앱이 없습니다. 추천 레시피를 선택하거나 앱을 추가하세요. 저장하기 전에는 아무것도 실행되지 않습니다.",
      row: "{{name}} - {{state}}",
    },
    status: {
      offline: "오프라인",
      running: "실행 중",
      building: "빌드 중...",
      stopped: "중지됨",
      starting: "시작 중",
      failed: "실패",
    },
    buildStatus: {
      building: "빌드 중",
      succeeded: "성공",
      failed: "실패",
      canceled: "취소됨",
    },
    primary: {
      viewFiles: "파일 보기",
      openApp: "앱 열기",
      startApp: "앱 시작",
      buildRun: "빌드 후 실행",
    },
    app: {
      back: "앱으로 돌아가기",
      latestBuild: "최근 빌드: {{status}} · {{date}}",
      buildCode: "{{message}} {{note}} ({{code}})",
      currentAvailable: "현재 빌드는 계속 사용할 수 있습니다.",
      manual: "수동 빌드",
      every_other: "{{host}}이(가) 절전 상태가 아니고 Amble가 실행 중일 때 {{count}}분마다",
      paused: " · 자동 빌드 일시 중지됨",
      nextBuild: "다음 빌드: {{date}}",
      resume: "자동 빌드 다시 시작",
    },
    actions: {
      share: "앱 공유",
      buildLatest: "최신 버전 빌드",
      edit: "설정 편집",
      stop: "중지",
      remove: "제거",
      stopTitle: "{{name}}을(를) 중지할까요?",
      stopMessage:
        "사용 중인 사람들의 연결이 끊기고, 진행 중인 빌드가 중지되며, 자동 빌드가 일시 중지됩니다.",
      stopConfirm: "중지",
      removeTitle: "로컬 앱을 제거할까요?",
      removeMessage:
        "이 앱의 공유 링크가 더 이상 작동하지 않습니다. 실행 중 생성된 데이터는 컴퓨터에 보관됩니다.",
      removeConfirm: "제거",
    },
    history: {
      previous: "이전 빌드",
      useBuild: "이 빌드 사용",
      useTitle: "이 빌드를 사용할까요?",
      useMessage: "{{name}}을(를) 사용하는 사람들이 이 빌드에 다시 연결됩니다.{{note}}",
      replaceNote: " 다음 자동 빌드가 이 빌드를 대체합니다.",
      files_other: "파일 {{count}}개",
      bytes_other: "{{formatted}}바이트",
      summary: "{{date}} - {{files}} - {{bytes}} {{current}}",
      current: "- 현재",
    },
    settings: {
      hint: "빌드에는 커밋되지 않은 변경 사항을 포함해 이 작업 공간의 현재 파일이 사용됩니다.",
      save: "설정 저장",
      saveBuild: "저장 후 빌드",
      useSaved: "저장된 설정 사용",
      back: "뒤로",
    },
    form: {
      appName: "앱 이름",
      appId: "앱 ID",
      modeWebsite: "웹사이트",
      modeServer: "서버",
      modeFiles: "파일",
      outputFolder: "출력 폴더",
      buildExecutable: "빌드 실행 파일 (선택 사항)",
      buildArgs: "빌드 인수 (JSON 배열)",
      buildInvocation: "정확한 빌드 호출: 실행 파일 {{command}}, 인수 {{args}}",
      startInvocation: "정확한 시작 호출: 실행 파일 {{command}}, 인수 {{args}}",
      noShell:
        "Amble는 셸 없이 하나의 실행 파일을 실행합니다. 여러 단계가 필요하면 패키지 스크립트를 사용하세요. 명령이 비어 있으면 기존에 생성된 출력을 사용합니다.",
      startExecutable: "프로덕션 시작 실행 파일",
      startArgs: "시작 인수 (JSON 배열)",
      healthPath: "상태 확인 경로",
      placeholders:
        "할당된 루프백 서비스에는 인수 {{port}}와 {{host}}를 그대로 사용하세요. 출력에는 런타임 종속성이 포함되어야 합니다.",
      spaOn: "SPA 폴백 켜짐",
      spaOff: "SPA 폴백 꺼짐",
      automatic: "자동 빌드",
      cadenceManual: "수동",
      cadenceRepeat: "반복",
      minutes: "간격 (분, 5–10080)",
    },
    messages: {
      checkFailed: "빌드를 확인할 수 없습니다. 선택한 컴퓨터에 다시 연결한 후 새로고침하세요.",
      unknownResult:
        "결과를 알 수 없습니다. 다른 작업을 선택하기 전에 새로고침하여 현재 앱을 확인하세요.",
      connectionChanged:
        "연결이 바뀐 후 결과를 알 수 없습니다. 새로고침하여 현재 상태를 확인하세요.",
      staleSaved:
        "저장된 설정이 변경되었습니다. 편집 내용을 유지한 채 직접 다시 저장하거나, 저장된 설정을 사용하세요.",
      saveUnclear:
        "저장 결과가 명확하지 않습니다. 빌드하기 전에 새로고침하여 현재 설정을 확인하세요.",
      reviewUnknown:
        "작업을 선택하기 전에 현재 상태를 확인하세요. 이전 요청은 다시 시도되지 않았습니다.",
      invalidFields: "앱 ID, 이름, 상대 출력 폴더, 명령 인수, 주기(5–10080분)를 확인하세요.",
      invalidArgs: '인수는 문자열 JSON 배열이어야 합니다. 예: ["run","build"]',
      settingsSaved: "설정을 저장했습니다. {{message}}",
      withCode: "{{message}} ({{code}})",
    },
    codes: {
      LOCAL_PUBLISH_UNAVAILABLE:
        "로컬 게시를 사용할 수 없습니다. 호스트에 다시 연결한 후 다시 확인하세요.",
      LOCAL_PUBLISH_INVALID_CONFIG:
        "이 빌드 설정이 올바르지 않습니다. 필드를 확인한 후 다시 저장하세요.",
      LOCAL_PUBLISH_STALE_CONFIG:
        "빌드 설정이 변경되었습니다. 편집 내용을 저장하기 전에 저장된 설정을 확인하세요.",
      LOCAL_PUBLISH_SCOPE_DENIED:
        "이 앱의 승인된 프로젝트를 사용할 수 없거나 변경되었습니다. 프로젝트를 확인한 후 설정을 다시 저장하세요.",
      LOCAL_PUBLISH_AUTOMATION_DENIED:
        "이 프로젝트는 자동화된 명령을 허용하지 않습니다. 빌드하기 전에 프로젝트 설정을 확인하세요.",
      LOCAL_PUBLISH_CAPACITY:
        "로컬 게시가 저장소 또는 리소스 한도에 도달했습니다. 호스트에 보관된 빌드를 확인하세요.",
      LOCAL_PUBLISH_BUSY: "다른 로컬 빌드가 실행 중입니다. 완료된 후 다시 시도하세요.",
      LOCAL_PUBLISH_BUILD_FAILED:
        "빌드에 실패했습니다. 프로젝트의 빌드 명령을 확인한 후 다시 시도하세요.",
      LOCAL_PUBLISH_BUILD_TIMEOUT:
        "빌드가 제한 시간을 초과했습니다. 다시 시도하기 전에 프로젝트의 빌드 명령을 확인하세요.",
      LOCAL_PUBLISH_BUILD_CANCELED: "빌드가 중지되었습니다. 준비되면 다른 빌드를 시작하세요.",
      LOCAL_PUBLISH_OUTPUT_DENIED:
        "빌드 출력에 지원되지 않거나 비공개인 파일이 있습니다. 출력 폴더를 확인하세요.",
      LOCAL_PUBLISH_OUTPUT_CHANGED:
        "확인하는 동안 빌드 파일이 변경되었습니다. 안정적인 출력에서 다시 빌드하세요.",
      LOCAL_PUBLISH_OUTPUT_MISSING:
        "예상한 빌드 출력이 없습니다. 빌드 명령과 출력 폴더를 확인하세요.",
      LOCAL_PUBLISH_START_FAILED:
        "빌드된 앱을 시작할 수 없습니다. 프로덕션 시작 명령을 확인하세요.",
      LOCAL_PUBLISH_HEALTH_FAILED:
        "빌드된 앱이 가용성 검사를 통과하지 못했습니다. 서버와 상태 확인 경로를 확인하세요.",
      LOCAL_PUBLISH_SAVE_FAILED:
        "빌드 설정 또는 릴리스 상태를 저장할 수 없습니다. 호스트를 확인한 후 다시 시도하세요.",
      LOCAL_PUBLISH_STOPPED: "이 앱은 중지되었습니다. 소유자가 보관된 빌드를 시작할 수 있습니다.",
      LOCAL_PUBLISH_RELEASE_MISSING:
        "해당 빌드 또는 파일을 사용할 수 없습니다. 빌드 목록을 새로고침하세요.",
      LOCAL_PUBLISH_INTERRUPTED:
        "빌드가 끝나기 전에 호스트가 중지되었습니다. 준비되면 다른 빌드를 시작하세요.",
    },
  },
} as const;

const zhCN = {
  local: {
    panel: {
      title: "在 {{host}} 上",
      intro:
        "让 {{project}} 的已构建版本保持运行，这样每次打开时无需重新启动开发。你的电脑必须保持在线。",
      offline: "离线 · 上次已知状态。请重新连接到 {{host}} 以更改或打开应用。",
      checking: "正在检查本地构建...",
      refresh: "刷新",
      addApp: "添加应用",
      limit: "此工作区最多支持八个本地应用。",
      reviewed: "我已查看当前状态",
      openFailed: "无法打开此构建。请刷新并检查所选电脑。",
    },
    choices: {
      none: "还没有本地应用。请选择推荐方案或添加应用。保存之前不会运行任何内容。",
      row: "{{name}} - {{state}}",
    },
    status: {
      offline: "离线",
      running: "运行中",
      building: "正在构建...",
      stopped: "已停止",
      starting: "正在启动",
      failed: "失败",
    },
    buildStatus: {
      building: "构建中",
      succeeded: "成功",
      failed: "失败",
      canceled: "已取消",
    },
    primary: {
      viewFiles: "查看文件",
      openApp: "打开应用",
      startApp: "启动应用",
      buildRun: "构建并运行",
    },
    app: {
      back: "返回应用列表",
      latestBuild: "最近构建：{{status}} · {{date}}",
      buildCode: "{{message}} {{note}} ({{code}})",
      currentAvailable: "当前构建仍然可用。",
      manual: "手动构建",
      every_other: "在 {{host}} 未休眠且 Amble 正在运行时，每 {{count}} 分钟一次",
      paused: " · 自动构建已暂停",
      nextBuild: "下次构建：{{date}}",
      resume: "恢复自动构建",
    },
    actions: {
      share: "分享应用",
      buildLatest: "构建最新版本",
      edit: "编辑设置",
      stop: "停止",
      remove: "移除",
      stopTitle: "停止 {{name}}？",
      stopMessage: "正在使用它的用户将断开连接，进行中的构建将停止，自动构建将暂停。",
      stopConfirm: "停止",
      removeTitle: "移除本地应用？",
      removeMessage: "此应用的共享链接将失效。运行时创建的数据会保留在电脑上。",
      removeConfirm: "移除",
    },
    history: {
      previous: "以前的构建",
      useBuild: "使用此构建",
      useTitle: "使用此构建？",
      useMessage: "正在使用 {{name}} 的用户将重新连接到此构建。{{note}}",
      replaceNote: "下一次自动构建将替换它。",
      files_other: "{{count}} 个文件",
      bytes_other: "{{formatted}} 字节",
      summary: "{{date}} - {{files}} - {{bytes}} {{current}}",
      current: "- 当前",
    },
    settings: {
      hint: "构建会使用此工作区的当前文件，包括未提交的更改。",
      save: "保存设置",
      saveBuild: "保存并构建",
      useSaved: "使用已保存的设置",
      back: "返回",
    },
    form: {
      appName: "应用名称",
      appId: "应用 ID",
      modeWebsite: "网站",
      modeServer: "服务器",
      modeFiles: "文件",
      outputFolder: "输出文件夹",
      buildExecutable: "构建可执行文件（可选）",
      buildArgs: "构建参数（JSON 数组）",
      buildInvocation: "精确的构建调用：可执行文件 {{command}}；参数 {{args}}",
      startInvocation: "精确的启动调用：可执行文件 {{command}}；参数 {{args}}",
      noShell:
        "Amble 会在不使用 shell 的情况下运行单个可执行文件。多个步骤请使用包脚本。命令为空时将使用已有的生成输出。",
      startExecutable: "生产启动可执行文件",
      startArgs: "启动参数（JSON 数组）",
      healthPath: "健康检查路径",
      placeholders:
        "对分配的回环服务，请原样使用参数 {{port}} 和 {{host}}。输出必须包含其运行时依赖项。",
      spaOn: "SPA 回退：开",
      spaOff: "SPA 回退：关",
      automatic: "自动构建",
      cadenceManual: "手动",
      cadenceRepeat: "重复",
      minutes: "每隔（分钟，5–10080）",
    },
    messages: {
      checkFailed: "无法检查构建。请重新连接到所选电脑并刷新。",
      unknownResult: "结果未知。请先刷新以检查当前应用，再选择其他操作。",
      connectionChanged: "连接变化后结果未知。请刷新以查看当前状态。",
      staleSaved: "已保存的设置已更改。请保留你的修改并明确再次保存，或使用已保存的设置。",
      saveUnclear: "保存结果不明确。请先刷新并检查当前设置，再进行构建。",
      reviewUnknown: "请先查看当前状态，再选择操作。上一个请求未被重试。",
      invalidFields: "请检查应用 ID、名称、相对输出文件夹、命令参数和频率（5–10080 分钟）。",
      invalidArgs: '参数必须是字符串的 JSON 数组，例如 ["run","build"]。',
      settingsSaved: "设置已保存。{{message}}",
      withCode: "{{message}} ({{code}})",
    },
    codes: {
      LOCAL_PUBLISH_UNAVAILABLE: "本地发布不可用。请重新连接到主机后再检查。",
      LOCAL_PUBLISH_INVALID_CONFIG: "这些构建设置无效。请检查各字段后重新保存。",
      LOCAL_PUBLISH_STALE_CONFIG: "构建设置已更改。请先查看已保存的设置，再保存你的修改。",
      LOCAL_PUBLISH_SCOPE_DENIED: "此应用已批准的项目不可用或已更改。请检查其项目并重新保存设置。",
      LOCAL_PUBLISH_AUTOMATION_DENIED: "此项目不允许自动化命令。构建前请检查项目设置。",
      LOCAL_PUBLISH_CAPACITY: "本地发布已达到存储或资源上限。请检查主机上保留的构建。",
      LOCAL_PUBLISH_BUSY: "另一个本地构建正在运行。请在其完成后重试。",
      LOCAL_PUBLISH_BUILD_FAILED: "构建失败。请检查项目的构建命令后重试。",
      LOCAL_PUBLISH_BUILD_TIMEOUT: "构建超出时间限制。重试前请检查项目的构建命令。",
      LOCAL_PUBLISH_BUILD_CANCELED: "构建已停止。准备好后请重新开始构建。",
      LOCAL_PUBLISH_OUTPUT_DENIED: "构建输出包含不受支持或私有的文件。请检查输出文件夹。",
      LOCAL_PUBLISH_OUTPUT_CHANGED: "验证期间构建文件发生了变化。请从稳定的输出重新构建。",
      LOCAL_PUBLISH_OUTPUT_MISSING: "缺少预期的构建输出。请检查构建命令和输出文件夹。",
      LOCAL_PUBLISH_START_FAILED: "已构建的应用无法启动。请检查其生产启动命令。",
      LOCAL_PUBLISH_HEALTH_FAILED: "已构建的应用未通过可用性检查。请检查其服务器和健康检查路径。",
      LOCAL_PUBLISH_SAVE_FAILED: "无法保存构建设置或发布状态。请检查主机后重试。",
      LOCAL_PUBLISH_STOPPED: "此应用已停止。其所有者可以启动保留的构建。",
      LOCAL_PUBLISH_RELEASE_MISSING: "该构建或文件不可用。请刷新构建列表。",
      LOCAL_PUBLISH_INTERRUPTED: "主机在构建完成前停止。准备好后请重新开始构建。",
    },
  },
} as const;

export const storePublishToolsLocalResources = {
  ar,
  en,
  es,
  fr,
  ja,
  ko,
  "pt-BR": ptBR,
  ru,
  uk,
  "zh-CN": zhCN,
} as const;

export function withStorePublishToolsLocal<Resource extends object>(
  resource: Resource,
  locale: SupportedLocale,
) {
  return {
    ...resource,
    storePublishTools: {
      ...(resource as { storePublishTools?: object }).storePublishTools,
      ...storePublishToolsLocalResources[locale],
    },
  };
}
