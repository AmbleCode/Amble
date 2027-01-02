import { ambleToolsResources } from "@/i18n/resources/amble-tools";
// Amble's additions to and overrides of the base es catalog. This overlay is deep-merged on
// top, and Amble wins on conflicts.
import { terminalAppearanceResources } from "@/i18n/resources/terminal-appearance";
import { esPorted } from "@/i18n/resources/amble-ported";
import { esNavPorted } from "@/i18n/resources/amble-nav-ported";
import { esWiringPorted } from "@/i18n/resources/amble-wiring-ported";
import { esRestored } from "@/i18n/resources/amble-restored-ported";
import { esOrchestrationPorted } from "@/i18n/resources/amble-orchestration-ported";
import { esRepositoryPorted } from "@/i18n/resources/amble-repository-ported";
import { esLocalePorted } from "@/i18n/resources/amble-locale-es";
import { es as ambleEs } from "@/i18n/resources/es";
import { shareInResources } from "@/i18n/resources/share-in";
import { sharedChatResources } from "@/i18n/resources/shared-chat";
import { dangerousCommandsResources } from "@/i18n/resources/dangerous-commands";
import { agentMemoryResources } from "@/i18n/resources/agent-memory";
import { sandboxToolsResources } from "@/i18n/resources/sandbox-tools";
import { toolApprovalRulesResources } from "@/i18n/resources/tool-approval-rules";
import { agentProtectionsResources } from "@/i18n/resources/agent-protections";
import { credentialPoolResources } from "@/i18n/resources/credential-pool";
import { heartbeatTimingResources } from "@/i18n/resources/heartbeat-timing";
import { documentToolsResources } from "@/i18n/resources/document-tools";
import { sideChatResources } from "@/i18n/resources/side-chat";
import { projectRemovalSchedulesResources } from "@/i18n/resources/project-removal-schedules";
import { watchCompanionResources } from "@/i18n/resources/watch-companion";
import { voicePreviewResources } from "@/i18n/resources/voice-preview";
import { exploreResources } from "@/i18n/resources/explore";
import { botsHeadingsResources } from "@/i18n/resources/bots-headings";
import { replySpeedResources } from "@/i18n/resources/reply-speed";
import { contextHandoffSettingResources } from "@/i18n/resources/context-handoff-setting";
import { chatRecapCompactResources } from "@/i18n/resources/chat-recap-compact";
import { previewSimulatorControlResources } from "@/i18n/resources/preview-simulator-control";
import { failedReplyResources } from "@/i18n/resources/failed-reply";
import { builtInToolsResources } from "@/i18n/resources/built-in-tools";
import { browserPushResources } from "@/i18n/resources/browser-push";
import { botCostHistoryResources } from "@/i18n/resources/bot-cost-history";
import { chatPillsResources } from "@/i18n/resources/chat-pills";
import { settingsTabsResources } from "@/i18n/resources/settings-tabs";
import { agentLimitResources } from "@/i18n/resources/agent-limit";
import { updateWhenIdleResources } from "@/i18n/resources/update-when-idle";
import { connectorOutcomeResources } from "@/i18n/resources/connector-outcome";
import { queueReceiptResources } from "@/i18n/resources/queue-receipt";
import { simulatorsResources } from "@/i18n/resources/simulators";
import { worktreeDirectoryResources } from "@/i18n/resources/worktree-directory";
import { worktreeRetentionResources } from "@/i18n/resources/worktree-retention";
import { agentNotificationsResources } from "@/i18n/resources/agent-notifications";
import { secureKeysResources } from "@/i18n/resources/secure-keys";
import { agentReplyDeliveryResources } from "@/i18n/resources/agent-reply-delivery";
import { orchestrationWorkerPermissionsResources } from "@/i18n/resources/orchestration-worker-permissions";
import { connectionUsageResources } from "@/i18n/resources/connection-usage";
import { deviceListResources } from "@/i18n/resources/device-list";
import { cloudUsageResources } from "@/i18n/resources/cloud-usage";
import { quickAccessResources } from "@/i18n/resources/quick-access";
import { modelCatalogueResources } from "@/i18n/resources/model-catalogue";
import { messageReactionsResources } from "@/i18n/resources/message-reactions";
import { phoneActionsResources } from "@/i18n/resources/phone-actions";
import { computerControlResources } from "@/i18n/resources/computer-control";
import { appBadgeResources } from "@/i18n/resources/app-badge";
import { androidAlertsResources } from "@/i18n/resources/android-alerts";
import { desktopBackgroundResources } from "@/i18n/resources/desktop-background";
import { discordPresenceResources } from "@/i18n/resources/discord-presence";
import { appBackgroundResources } from "@/i18n/resources/app-background";
import { desktopKeyBarResources } from "@/i18n/resources/desktop-key-bar";
import { remoteAudioQualityResources } from "@/i18n/resources/remote-audio-quality";
import { desktopCodecResources } from "@/i18n/resources/desktop-codec";
import { remoteDesktopSessionResources } from "@/i18n/resources/remote-desktop-session";
import { remoteDesktopViewerResources } from "@/i18n/resources/remote-desktop-viewer";
import { recoveredDatabaseResources } from "@/i18n/resources/recovered-database";
import { archivedViewResources } from "@/i18n/resources/archived-view";
import { mergeResources } from "../merge";
import { brandResources } from "@/features/navigation/product-name";
import { localizeResources } from "../localize";
import type { AmbleOverride, AmbleResources } from "./en";

export const esDelta = {
  watchCompanion: watchCompanionResources["es"],
  voicePreview: voicePreviewResources.es,
  botsHeadings: botsHeadingsResources.es,
  replySpeed: replySpeedResources.es,
  contextHandoffSetting: contextHandoffSettingResources.es,
  chatRecapCompact: chatRecapCompactResources.es,
  previewSimulatorControl: previewSimulatorControlResources.es,
  failedReply: failedReplyResources.es,
  builtInTools: builtInToolsResources.es,
  botCostHistory: botCostHistoryResources["es"],
  chatPills: chatPillsResources["es"],
  settingsTabs: settingsTabsResources.es,
  browserPush: browserPushResources["es"],
  agentLimit: agentLimitResources.es,
  updateWhenIdle: updateWhenIdleResources.es,
  connectorOutcome: connectorOutcomeResources.es,
  queueReceipt: queueReceiptResources.es,
  simulators: simulatorsResources.es,
  worktreeDirectory: worktreeDirectoryResources.es,
  worktreeRetention: worktreeRetentionResources.es,
  agentNotifications: agentNotificationsResources.es,
  secureKeys: secureKeysResources.es,
  agentReplyDelivery: agentReplyDeliveryResources.es,
  orchestrationWorkerPermissions: orchestrationWorkerPermissionsResources.es,
  connectionUsage: connectionUsageResources.es,
  deviceList: deviceListResources.es,
  quickAccess: quickAccessResources.es,
  cloudUsage: cloudUsageResources.es,
  modelCatalogue: modelCatalogueResources.es,
  reactions: messageReactionsResources.es,
  computerControl: computerControlResources.es,
  phone: phoneActionsResources.es,
  appBadge: appBadgeResources.es,
  androidAlerts: androidAlertsResources.es,
  desktopBackground: desktopBackgroundResources.es,
  desktopKeyBar: desktopKeyBarResources.es,
  remoteAudioQuality: remoteAudioQualityResources.es,
  desktopCodec: desktopCodecResources.es,
  remoteDesktopSession: remoteDesktopSessionResources.es,
  remoteDesktopViewer: remoteDesktopViewerResources.es,
  appBackground: appBackgroundResources.es,
  discordPresence: discordPresenceResources.es,
  recoveredDatabase: recoveredDatabaseResources.es,
  shareIn: shareInResources["es"],
  sharedChat: sharedChatResources["es"],
  dangerousCommands: dangerousCommandsResources["es"],
  sandboxTools: sandboxToolsResources["es"],
  toolApprovalRules: toolApprovalRulesResources["es"],
  agentProtections: agentProtectionsResources["es"],
  agentMemory: agentMemoryResources["es"],
  credentialPool: credentialPoolResources["es"],
  heartbeatTiming: heartbeatTimingResources.es,
  documentTools: documentToolsResources.es,
  sideChat: sideChatResources.es,
  projectRemovalSchedules: projectRemovalSchedulesResources["es"],
  devices: {
    relayPaidHint: "Premium y superiores. El plan Free se conecta por tu red local o Tailscale.",
  },
  common: {
    states: {
      copiedLabel: "Copiado {{label}}",
    },
    errors: {
      daemonUnavailable: "Daemon no disponible",
      daemonClientUnavailable: "Cliente del demonio no disponible",
      daemonClientDisconnected: "El cliente del demonio está desconectado",
      noFileFound: "No se encontró ningún archivo para {{token}}",
    },
  },
  composer: {
    placeholders: {
      desktop: "Envíe un mensaje al agente, etiquete `@files` o use `/commands` y `/skills`",
    },
    input: {
      focusHint: "{{shortcut}} para enfocar",
    },
    attachments: {
      addFile: "Subir archivo",
      addIssueOrPr: "Agregar problema o PR",
    },
    clientCommands: {
      togglePet: "Mostrar u ocultar la mascota flotante",
      skillLibrary: "Explora habilidades listas y añádelas a tus agentes",
      delegate: "Pasa este chat a otro Bot",
      hatchPet: "Crear una mascota nueva a partir de una descripción",
    },
    github: {
      title: "Adjuntar problema o PR",
    },
  },
  agentPanel: {
    states: {
      notFound: "Agente no encontrado",
    },
    unavailable: {
      unknownHost:
        "No se puede abrir este agente porque {{serverLabel}} no está configurado en este dispositivo.",
      preparingSession: "Preparando sesión {{serverLabel}}...",
      connecting: "Conectando a {{serverLabel}}...",
      reconnectingTo: "Reconectándose a {{serverLabel}}...",
    },
  },
  agentList: {
    archiveSheet: {
      hostOffline: "Host fuera de línea",
    },
  },
  message: {
    dictation: {
      failed: "Fallo en el dictado: {{error}}",
    },
    compaction: {
      withTokens: "Contexto compactado ({{tokens}}K tokens)",
    },
  },
  importSession: {
    empty: {
      noProviderSessions: "No se encontraron sesiones {{provider}}.",
    },
  },
  workspace: {
    route: {
      hostOffline: "{{hostName}} está desconectado",
      cannotReachHost: "No se puede alcanzar {{hostName}}",
      hostStatus: "Estado de Host: {{status}}",
    },
    hoverCard: {
      scriptsAccessibility: "Guiones Workspace",
    },
    fileExplorer: {
      states: {
        unavailable: "Workspace no está disponible",
      },
    },
    setup: {
      descriptor: {
        workspace: "Configuración de Workspace",
      },
      accessibility: {
        log: "Registro de configuración de Workspace",
      },
    },
    browser: {
      session: "Sesión de navegador {{browserId}}",
      controls: {
        browserUrl: "Navegador URL",
        enterUrl: "Ingrese URL",
      },
      errors: {
        invalidUrl: "Navegador no válido URL",
        unsupportedProtocol: "Navegador bloqueado no compatible URL: {{protocol}}",
      },
    },
    terminal: {
      hostDisconnected: "Host no está conectado",
    },
    tabs: {
      fallback: {
        workspaceSetup: "Configuración de Workspace",
      },
      switcher: {
        trigger: "Cambiar pestañas ({{count}} abiertas)",
      },
      menu: {
        openFor: "Menú abierto para {{label}}",
      },
      toasts: {
        agentIdCopiedLabel: "ID del agente",
        resumeIdUnavailable: "ID de reanudación no disponible",
      },
      confirmations: {
        bulk: {
          all: "Esto archivará los agentes {{agents}}, cerrará los terminales {{terminals}} y cerrará las pestañas {{tabs}}. Cualquier proceso en ejecución en una terminal cerrada se detendrá inmediatamente.",
          agentsAndTerminals:
            "Esto archivará los agentes {{agents}} y cerrará los terminales {{terminals}}. Cualquier proceso en ejecución en una terminal cerrada se detendrá inmediatamente.",
          terminalsAndTabs:
            "Esto cerrará los terminales {{terminals}} y cerrará las pestañas {{tabs}}. Cualquier proceso en ejecución en una terminal cerrada se detendrá inmediatamente.",
          agentsAndTabs: "Esto archivará los agentes {{agents}} y cerrará las pestañas {{tabs}}.",
          terminals:
            "Esto cerrará los terminales {{terminals}}. Cualquier proceso en ejecución en una terminal cerrada se detendrá inmediatamente.",
          tabs: "Esto cerrará las pestañas {{tabs}}.",
          agents: "Esto archivará los agentes {{agents}}.",
        },
      },
    },
    header: {
      actions: {
        workspaceActions: "Acciones Workspace",
      },
      toasts: {
        workspacePathUnavailable: "La ruta Workspace aún no está disponible",
        workspacePathCopiedLabel: "Ruta Workspace",
      },
    },
    scripts: {
      accessibility: {
        trigger: "Guiones Workspace",
        viewTerminal: "Ver terminal {{scriptName}}",
        runScript: "Ejecute el script {{scriptName}}",
        stopScript: "Detener {{scriptName}}",
        restartScript: "Reiniciar {{scriptName}}",
        copyUrl: "Copiar URL de {{scriptName}}",
        script: "Guión {{scriptName}}",
      },
      states: {
        exitCode: "código de salida {{code}}",
        startFailed: "No se pudo iniciar {{scriptName}}",
        stopFailed: "No se pudo detener {{scriptName}}",
      },
    },
    git: {
      actions: {
        viewPr: "Ver PR",
        createPr: {
          label: "Crear PR",
          pending: "Creando PR...",
          success: "PR creado",
        },
        mergeFromBase: {
          label: "Actualización desde {{baseRef}}",
        },
        unavailable: {
          createPrNoCommits:
            "Crear PR no está disponible porque esta rama aún no tiene nuevas confirmaciones",
          updateCurrent:
            "La actualización no está disponible porque esta rama ya está actualizada con {{baseRef}}",
          mergePrNoGithub:
            "Fusionar PR no está disponible en este momento porque GitHub no está conectado",
          archiveNotWorktree:
            "El archivo no está disponible aquí porque este espacio de trabajo no se creó como un árbol de trabajo de Amble",
          mergePrMissing:
            "Fusionar PR no está disponible porque aún no hay una solicitud de extracción",
          mergePrDraft:
            "Fusionar PR no está disponible porque la solicitud de extracción aún es un borrador",
          mergePrMerged:
            "Fusionar PR no está disponible porque la solicitud de extracción ya está fusionada",
          mergePrClosed:
            "Fusionar PR no está disponible porque la solicitud de extracción está cerrada",
          mergePrConflicts:
            "Fusionar PR no está disponible porque la solicitud de extracción tiene conflictos",
          mergePrQueue:
            "Fusionar PR no está disponible aquí porque este repositorio utiliza una cola de fusión",
        },
        toasts: {
          failedCreatePr: "No se pudo crear PR",
          failedMergePr: "No se pudo fusionar PR",
        },
        archiveWarning: {
          addedLine: "{{count}} línea añadida",
          addedLines: "{{count}} líneas añadidas",
          deletedLine: "{{count}} línea eliminada",
          deletedLines: "{{count}} líneas eliminadas",
          unpushedCommit: "{{count}} confirmación sin enviar",
          unpushedCommits: "{{count}} confirmaciones sin enviar",
        },
      },
      openInEditor: {
        openIn: "Abrir espacio de trabajo en {{target}}",
        openFileIn: "Abrir {{fileName}} en {{target}}",
      },
    },
  },
  sidebar: {
    project: {
      toasts: {
        hostDisconnected: "Host no está conectado",
      },
    },
    workspace: {
      actions: {
        menu: "Acciones Workspace",
        createWorkspaceFor: "Crea un nuevo espacio de trabajo para {{projectName}}",
      },
      toasts: {
        workspacePathUnavailable: "Ruta Workspace no disponible",
        hostDisconnected: "Host no está conectado",
      },
    },
  },
  newWorkspace: {
    errors: {
      hostDisconnected: "Host no está conectado",
    },
  },
  desktop: {
    quitting: {
      title: "Saliendo de Amble...",
    },
    daemon: {
      management: {
        hint: "Deje que Amble inicie y detenga el demonio incorporado",
        pausedStopFailed:
          "La gestión del demonio integrado se pausó, pero Amble no pudo detener el demonio.",
      },
      keepRunning: {
        hint: "El daemon sigue ejecutándose cuando sales de Amble",
      },
      logs: {
        modalTitle: "Registros del demonio",
      },
      fullStatus: {
        modalTitle: "Estado del demonio",
        hint: "Ejecuta `amble daemon status` y muestra la salida.",
        fetchFailed: "No se pudo recuperar el estado del demonio: {{message}}",
      },
    },
    updates: {
      status: {
        availableWithVersion: "Actualización lista: {{version}}",
        availableWithVersionAndLastChecked:
          "Actualización lista: {{version}}. Última comprobación a las {{time}}.",
      },
      callout: {
        versionReady: "{{version}} está listo para instalar.",
      },
    },
    rosetta: {
      title: "Descargue la compilación Apple Silicon",
      runningIntel: "Estás ejecutando la compilación Intel de Amble en Rosetta en Apple Silicon.",
      highCpu:
        "Esto provoca un uso elevado de la CPU. Descargue la compilación Apple Silicon para solucionarlo.",
    },
    permissions: {
      notifications: {
        requestFailed: "No se pudo solicitar permiso de notificación: {{message}}",
        unexpectedState: "Estado de permiso de notificación inesperado: {{state}}",
      },
      microphone: {
        unexpectedState: "Estado de permiso de micrófono inesperado: {{state}}",
        queryFailed: "No se pudo consultar el estado del micrófono: {{message}}",
        requestFailed: "No se pudo solicitar el permiso del micrófono: {{message}}",
      },
      testNotification: {
        title: "Prueba de notificación de Amble",
        notDelivered:
          "La notificación no fue entregada. Verifique Configuración del sistema > Notificaciones.",
      },
    },
    integrations: {
      cli: {
        statusFailed: "No se puede verificar el estado de instalación de CLI.",
        installFailed: "No se puede instalar la CLI de Amble.",
        keptForeign:
          "Se conservó un comando que Amble no instaló. Elimínalo tú mismo para desinstalarlo.",
      },
    },
  },
  startup: {
    errorDescription:
      "El servidor local no pudo iniciarse. Si esto continúa sucediendo, informe el problema en GitHub e incluya los registros a continuación.",
    logs: {
      loadFailed: "No se pueden cargar registros de demonio: {{message}}",
    },
  },
  openProject: {
    tiles: {
      importSession: {
        description: "Incorporar sesiones CLI externas recientes",
      },
      setupProviders: {
        description: "Configurar Claude Code, Codex y más",
      },
    },
  },
  branchSwitcher: {
    currentBranch: "Sucursal actual: {{branchName}}. Presione para cambiar de rama.",
  },
  workspaceSetup: {
    errors: {
      hostDisconnected: "Host no está conectado",
      composerStateRequired: "Se requiere el estado del compositor de configuración Workspace",
    },
  },
  onboarding: {
    setup: {
      steps: {
        phone: {
          connectDocs: "Documentación",
          recommended: "Recomendado",
        },
        appearance: {
          title: "Te damos la bienvenida an Amble",
        },
        providers: {
          title: "Tus agentes",
        },
      },
    },
    title: "Bienvenido a Amble",
  },
  modelSelector: {
    openProviderSettings: "Abrir configuración de {{provider}}",
  },
  providerCatalog: {
    actions: {
      installInstructionsFor: "Instrucciones de instalación de {{provider}}",
    },
  },
  providerSelection: {
    readiness: {
      workspaceDirectoryNotFound: "Directorio Workspace no encontrado",
      hostDisconnected: "Host no está conectado",
    },
  },
  pairing: {
    connectionMethods: {
      scanQr: {
        title: "Escanea el código QR",
      },
    },
    direct: {
      helper: "Ingrese la dirección de un servidor de Amble.",
      errors: {
        hostRequired: "Se requiere un host",
        failedToConnect: "No pudimos conectarnos a {{endpoint}}.",
        noAdditionalDetails: "{{detail}} (no se proporcionan detalles adicionales)",
        hostNotFound: "Host no encontrado. Verifique el nombre de host e inténtelo nuevamente.",
        hostUnreachable: "No se puede alcanzar el host. Verifique su red y firewall.",
        details: "Detalles: {{detail}}",
      },
    },
    scan: {
      title: "Escanear QR",
      webUnavailableBody:
        'El escaneo QR no es compatible con la compilación web. Utilice "Pegar enlace" en su lugar.',
      cameraPermissionBody:
        "Permita el acceso a la cámara para escanear el código QR de emparejamiento de su demonio.",
    },
    device: {
      hint: "Escanee este código QR con Amble en su teléfono o copie el enlace a continuación.",
      qrUnavailable: "Código QR no disponible.",
    },
  },
  serviceUrl: {
    title: "Abrir enlace",
    message: "¿Abrir {{url}}?",
    inPaseo: "En Amble",
  },
  downloads: {
    shareFileNamed: "Compartir {{fileName}}",
  },
  subagents: {
    archiveAction: "Archivo {{label}}",
  },
  toolCallGroup: {
    paseoCalls: {
      one: "llamó an Amble {{count}} vez",
      other: "llamó an Amble {{count}} veces",
    },
  },
  contextWindow: {
    tokens: "{{used}} / {{max}} tokens",
    sessionCost: "Costo de la sesión {{cost}}",
    accessibility: "Ventana de contexto {{percentage}}% utilizada",
  },
  settings: {
    explore: exploreResources.es,
    sections: {
      watch: "Apple Watch",
    },
    projectList: {
      hostLoadFailed: "No se pudieron cargar proyectos desde el host {{hostName}}: {{message}}",
      editProject: "Editar {{projectName}}",
    },
    groupInfo: "Acerca de {{title}}",
    voice: {
      speed: "Velocidad",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "Inglés estadounidense",
          british: "Inglés británico",
          spanish: "Español",
          french: "Francés",
          hindi: "Hindi",
          italian: "Italiano",
          japanese: "Japonés",
          portuguese: "Portugués",
          chinese: "Chino",
          german: "Alemán",
        },
        addonHint:
          "Suena nativo con el complemento de pronunciación. Sin él, Amble lee el texto en alfabeto latino con pronunciación inglesa y no puede leer la escritura hindi.",
        unsupportedHint:
          "El japonés y el chino aún no son compatibles. Amble lee el texto en alfabeto latino con pronunciación inglesa y no puede leer esta escritura.",
        genders: {
          female: "femenino",
          male: "masculino",
        },
      },
    },
    general: {
      serviceUrls: {
        options: {
          inApp: "En Amble",
        },
      },
    },
    diagnostics: {
      playbackFailed: "Error de reproducción: {{message}}",
    },
    about: {
      releaseChannel: {
        description: "Cambie a Beta para recibir actualizaciones antes y ayudar a darles forma",
        stable: "Estable",
      },
      updates: {
        readyToInstall: "Listo para instalar: {{version}}",
        installMessage: "Esto actualiza Amble en esta computadora.",
        updateTo: "Actualización a {{version}}",
      },
    },
    appearance: {
      theme: {
        accessibilityLabel: "Tema: {{value}}",
      },
      syntax: {
        highlightThemeAccessibility: "Tema destacado: {{value}}",
      },
    },
    shortcuts: {
      sections: {
        agentInput: "Entrada del agente",
      },
    },
    integrations: {
      docs: {
        cli: "Documentos CLI",
        openCli: "Abrir la documentación de CLI",
      },
    },
    host: {
      pairDevices: {
        title: "Dispositivos emparejados",
      },
      notFound: "Host no encontrado",
      connections: {
        removeMessage: "¿Quitar {{name}}? Esto no se puede deshacer.",
      },
      skills: {
        updateTitle: "¿Actualizar las habilidades de Amble?",
        uninstallTitle: "¿Desinstalar las habilidades de Amble?",
        uninstallMessage:
          "Elimina todas las habilidades de orquestación de Amble de ~/.agents, ~/.claude, ~/.codex.",
        library: {
          title: "Habilidades opcionales",
          intro: "Habilidades listas para tus agentes. Ninguna está activa hasta que la añadas.",
          builtIn: "Integradas",
          optional: "Opcionales",
          add: "Añadir",
          view: "Ver",
          hide: "Ocultar",
          confirmTitle: "¿Añadir {{name}}?",
          confirmMessage:
            "Tus agentes en {{computer}} podrán usar esta habilidad. Hasta que se use, solo se cargan su nombre y su descripción.",
          confirmScripts: "Incluye scripts que tus agentes pueden ejecutar.",
          conflict: "Ya tienes una habilidad llamada {{name}}. No se cambió nada.",
          addedToast: "{{name}} añadida. Inicia un chat nuevo y escribe /{{name}}.",
          addFailed: "No se pudo añadir {{name}}.",
          removeMessage:
            "Tus agentes dejarán de ver esta habilidad. Se conservan los archivos que editaste.",
          removeFailed: "No se pudo quitar {{name}}.",
          loadFailed: "No se pudo cargar la biblioteca de habilidades.",
        },
        catalog: {
          title: "Skills",
          scope:
            "Installed and bundled skills on {{computer}}. Project skill folders are outside this computer-wide view.",
          scopeProjects:
            "Skills on {{computer}} and in its registered projects. Project skills apply to agents working in that project.",
          projectLabel: "Project: {{project}}",
          computerLabel: "Computer: {{computer}}",
          unsupported: "Update this computer to browse and edit skills.",
          offline: "Connect to this computer to view its skills.",
          offlineDraft:
            "This computer is offline. Your unsaved skill draft will return when it reconnects.",
          ownerOnly: "Only people with Full Access can browse its host-wide skills.",
          search: "Search skills",
          refresh: "Refresh",
          clearSearch: "Clear skill search",
          allProviders: "All agents",
          providerFilter: "Filter skills by agent: {{provider}}",
          resultCount: "{{shown}} of {{total}} skills",
          resetFilters: "Clear filters",
          noResults: "No skills match these filters.",
          loading: "Loading skills…",
          loadFailed: "Could not load skills from this computer.",
          missing: "This skill is no longer available on this computer. Refresh the list.",
          empty: "No matching skills on this computer.",
          choose: "Choose a skill to read its instructions.",
          bundled: "Amble bundled",
          userOwned: "User owned",
          projectOwned: "Project owned",
          installed: "Installed",
          available: "Available",
          detailMeta: "{{source}} · {{providers}}",
          instructions: "Skill instructions",
          files: "Related files: {{files}}",
          none: "None",
          readOnlyAccess: "Your connection can read skills but cannot change them.",
          managedHint:
            "Bundled instructions are managed by Amble. Remove this skill from agents or edit your own skill copy.",
          edit: "Edit instructions",
          reload: "Reload latest",
          unsavedDraft: "Save or cancel your draft before choosing another skill.",
          saveFailed: "Could not save skill instructions. Your draft is still here.",
          conflict:
            "This skill changed on the computer. Your draft is still here; Reload latest discards it and opens the current version.",
          removeConflict: "This skill changed on the computer. Refresh it before removing it.",
          removeTitle: "Remove {{name}}?",
          removeManagedEffect:
            "Remove {{name}} from Amble-managed agent skill folders on {{computer}}. The bundled catalog copy remains. The host will confirm every folder it would delete.",
          removeUserEffect:
            "Remove {{name}}'s SKILL.md on {{computer}}. Its companion files remain in the skill folder.",
          removeProjectEffect:
            "Remove {{name}}'s SKILL.md from project {{project}} on {{computer}}. Its companion files remain in the skill folder.",
          removeFailed: "Could not remove the skill. Refresh and try again.",
        },
        updateFallback: "Sync bundled skills to this host.",
      },
      orchestration: {
        enableTools: {
          title: "Habilitar herramientas de Amble",
          accessibilityLabel: "Inyectar herramientas de Amble",
        },
      },
      daemon: {
        rename: {
          placeholder: "Mi Host",
        },
        restart: {
          confirmTitle: "Reiniciar {{name}}",
          unableToReconnectMessage:
            "{{name}} no volvió a conectarse. Por favor verifique que se haya reiniciado.",
          unavailableTitle: "Host no disponible",
          offlineTitle: "Host fuera de línea",
          offlineMessage:
            "Este anfitrión está desconectado. Amble se vuelve a conectar automáticamente; espere hasta que vuelva a estar en línea antes de reiniciar.",
          requestFailedMessage:
            "No se pudo enviar la solicitud de reinicio. Amble se vuelve a conectar automáticamente; inténtelo nuevamente una vez que el host se muestre en línea.",
        },
        remove: {
          localConfirmTitle: "¿Quitar la conexión localhost y detener el demonio?",
          confirmMessage: "¿Quitar {{name}}? Esto eliminará sus conexiones guardadas.",
        },
      },
    },
    providers: {
      providerDetails: "Detalles del proveedor {{name}}",
      enableProvider: "Habilitar {{name}}",
      remove: {
        confirmTitle: "¿Quitar {{name}}?",
        confirmMessage:
          "Esto elimina la entrada del proveedor de config.json. No se puede deshacer.",
      },
      models: {
        modelId: "ID del modelo",
        removeModel: "Quitar {{id}}",
        updated: "{{time}} actualizado",
        hide: "Ocultar",
        show: "Mostrar",
        hideAccessibility: "Ocultar {{name}} del selector de modelos",
        showAccessibility: "Mostrar {{name}} en el selector de modelos",
      },
    },
    project: {
      scripts: {
        port: "puerto {{port}}",
        removeMessage: "¿Quitar {{name}}?",
        editScript: "Editar {{name}}",
        serviceHint: "Amble supervisa el proceso y asigna un puerto disponible",
      },
      metadata: {
        info: "Instrucciones específicas del proyecto inyectadas en los mensajes de IA que Amble utiliza para generar metadatos; úselas para hacer cumplir las convenciones de su equipo, como la denominación de ramas, el estilo de confirmación o el formato PR.",
      },
    },
  },
} satisfies AmbleOverride;

const esBase = mergeResources(ambleEs, esDelta);

export const es: AmbleResources = brandResources(
  mergeResources(
    mergeResources(
      mergeResources(
        mergeResources(
          mergeResources(mergeResources(esBase, esLocalePorted), esPorted),
          terminalAppearanceResources,
        ),
        mergeResources(
          esNavPorted,
          mergeResources(
            esWiringPorted,
            mergeResources(
              mergeResources(esRestored, {
                settings: { host: { orchestration: esOrchestrationPorted } },
              }),
              esRepositoryPorted,
            ),
          ),
        ),
      ),
      archivedViewResources.es,
    ),
    ambleToolsResources["es"],
  ),
);

export const esLocalized = localizeResources(es, "es");
