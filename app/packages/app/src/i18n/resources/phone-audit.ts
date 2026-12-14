import type { SupportedLocale } from "../locales";

interface PhoneAuditTree {
  [key: string]: string | PhoneAuditTree;
}

/**
 * Phone-reachable copy (welcome, pairing, onboarding connect, invitation links, legal links).
 * AI-generated translations; plural keys follow i18next suffixes per locale.
 */
const en = {
  common: {
    continue: "Continue",
    tryAgain: "Try again",
    openSettings: "Open Settings",
    downloadAmble: "Download Amble",
    leaveInvitation: "Leave invitation",
    goToAmble: "Go to Amble",
  },
  welcome: {
    eyebrow: "LINK YOUR WORKSPACE",
    hostComputer: "Host computer",
    hostHint: "Runs your apps",
    pairedDevice: "Paired device",
    pairedHint: "View and interact",
  },
  pairCode: {
    title: "Pair with six-digit code",
    helper:
      "Enter the six-digit code shown in the host's Pair Device settings. The host and this device must be able to reach the Amble relay.",
    code: "Pairing code",
    nearby: "Nearby computers",
    refreshNearby: "Refresh nearby computers",
    hostAddress: "Host address",
    pair: "Pair",
    pairing: "Pairing...",
    nearbyUnavailable:
      "Nearby search is unavailable. Enter the server address manually.",
    enterCode: "Enter the six-digit pairing code.",
    chooseNearby: "Choose a nearby server or enter its address.",
    fullAccessUnavailable: "Full Access pairing is unavailable in this build.",
  },
  connect: {
    yourComputers: "Your computers",
    accountWaitingForSignOut:
      "Amble will connect your account once the earlier sign-out reaches this computer.",
    yourComputersHint: "Find computers signed in to your account.",
    nearbySearch: "Nearby Search",
    nearbySearchHint: "Find computers on your local network.",
    direct: "Direct connection",
    waiting: "Waiting for your computer…",
    offline:
      "This computer is offline. Reconnect it in Amble, or choose another computer below. (ONBOARDING_HOST_UNAVAILABLE)",
    retry: "Retry connection",
    introDesktop:
      "Projects can run on this computer in the desktop app. Connect another computer to access its projects and apps.",
    introDevice:
      "Connect a computer to access its projects and apps from this device.",
    later: "You can connect later from Projects.",
    saved: "Saved computers",
    noSaved: "No saved computers yet.",
    openAmble:
      "Open Amble on your computer, then choose a way to connect below.",
    otherWays: "Other ways to connect",
    skip: "Or continue without connecting",
    continueHere: "Continue with this computer",
    saveFailed:
      "Could not save the selected host. (ONBOARDING_STORAGE_UNAVAILABLE)",
    statusOffline: "Offline",
    statusNearby: "Nearby",
    statusConnected: "Connected",
  },
  project: {
    connectFirst: "Connect your computer first",
    waiting:
      "Waiting for your computer. Your folders will appear once it is online.",
    goBack:
      "Go back one step and connect your computer, then pick a folder to open.",
    skip: "Continue without a project",
    ready_one: "✓ {{count}} project ready",
    ready_other: "✓ {{count}} projects ready",
    openMore: "You can open more folders later from the projects list.",
    addFolder: "Add another folder",
    chooseAny:
      "Choose any folder with code. Amble opens it as a project you can return to.",
    choose: "Choose a folder",
  },
  setupGuide: {
    title: "Setup guide",
    hint: "Connect a device, set up your AI and pick up where you left off.",
    open: "Open",
    openLabel: "Open setup guide",
    loadFailed:
      "Setup progress could not be loaded. (ONBOARDING_STORAGE_UNAVAILABLE)",
  },
  invite: {
    hostHeading: "Host invitation",
    developerHeading: "Developer invitation",
    appHeading: "App invitation",
    teamHeading: "Team invitation",
    linkHeading: "Invitation link",
    ownerBody:
      "Accept to connect Amble to this host. Continue in the browser to use Amble right away, or open Amble for full local access.",
    developerBody:
      "Continue in the browser to accept developer access to the projects the owner selected.",
    viewerBody:
      "Accept to open the shared app. Open Amble or the Amble mobile app to save it. The browser can open it only when the host is serving this app on this computer.",
    teamBody:
      "Accept to join this team's shared apps. Open Amble or the Amble mobile app to save them. The browser can open them only when the host is serving these apps on this computer.",
    linkInvalid:
      "RELAY_LINK_INVALID · This invitation link is missing or invalid. Ask the host for a fresh link and open it again.",
    teamExpired:
      "TEAM_INVITE_EXPIRED · This team invitation has expired. Ask the host for a fresh invitation and open it again.",
    opening: "Opening Amble…",
    notInstalledMobile:
      "Amble doesn’t seem to be installed on this device. Install the Amble app, or keep going in your browser.",
    notInstalledDesktop:
      "Amble doesn’t seem to be installed on this computer. Download it below, or keep going in your browser.",
    connectFailed:
      "RELAY_LINK_CONNECT_FAILED · This invitation could not be accepted. It may have expired, already been used, or been revoked. Ask the host for a fresh link.",
    openAmble: "Open Amble",
    continueBrowser: "Continue in browser",
    hintMobile:
      "Recommended: install the Amble app for your phone, or continue in the browser.",
    hintDesktop:
      "Recommended: install Amble to connect this host and keep working on this computer.",
    hideDownloads: "Hide downloads",
    getAmble: "Get Amble",
    allDownloads: "All downloads and release notes",
    acceptTeamBody:
      "Accept to save access to this team's shared apps. This does not add a host or grant access to its files, terminals or agents.",
    acceptAppBody:
      "Accept to save access to the shared app. This does not add a host or grant access to its files, terminals or agents.",
    accepting: "Accepting invitation…",
    saved: "App access saved.",
    accept: "Accept app invitation",
    checkSaved: "Check saved apps",
    missing:
      "PREVIEW_INVITATION_INVALID · This invitation is missing or invalid. Ask the host for a fresh app invitation and open it again.",
    clientUnavailable:
      "PREVIEW_CLIENT_UNAVAILABLE · This version of Amble can't save app access on this device. Nothing was sent. Open this invitation in Amble on a computer.",
    uncertain:
      "PREVIEW_PAIRING_FAILED · Acceptance could not be confirmed. Check saved apps first. If the app is missing, check that the host is online and ask for a fresh invitation. This link will not be retried automatically.",
    diagnostic: "Diagnostic: {{code}} at {{stage}}.",
  },
  sessions: {
    subtitle: "Your conversations across projects and computers",
    loadFailed: "Unable to load sessions",
  },
  legal: {
    licenses: "Third-party licenses",
    scope:
      "Notices for identified components. This is not a complete inventory of packaged dependencies.",
    loading: "Loading bundled notices…",
    unavailable: "LEGAL_NOTICES_UNAVAILABLE: Couldn't read bundled notices.",
    privacy: "Privacy policy",
  },
  share: {
    titleProject: "Share project",
    titleApp: "Share app",
    subtitleProject: "Invite someone to work on this project.",
    subtitleApp: "Invite someone to use an app on this computer.",
    modeViewer: "Viewer",
    modeDeveloper: "Developer",
    loadingApps: "Loading apps…",
    appsUnreachable:
      "Couldn't reach the built-in host to list apps. Make sure the host shows Connected. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    chooseApp:
      "Choose the app for viewers in the Share app dropdown, then reopen this form.",
    chooseAppHere:
      "This project has more than one app. Choose the one to share.",
    noApp:
      "This workspace has no prepared app to share. Prepare an app preview in this project, then try again.",
    manage: "Manage devices and apps",
    badgeDeveloper: "Developer access",
    badgeApp: "App-only access",
    shareAs: "Share as",
    appPrivate:
      "They can use this app. Agents, source files, terminals and computer settings stay private.",
    appUnavailable:
      "This app is unavailable. Start or prepare it on its computer, then reopen Share app.",
    nameDeveloper: "Name the developer (required)",
    nameApp: "Name the person or device (required)",
    nameDeveloperA11y: "Developer name, required",
    nameAppA11y: "Person or device name, required",
    enableHint: "Enter a name to enable {{action}}",
    placeholderDeveloper: "e.g. Alex",
    placeholderApp: "e.g. Alex’s phone",
    hintDeveloper: "Enter a developer name to create an invitation.",
    hintApp: "Enter a person or device name to create an invitation.",
    lifetimeDeveloper:
      "Developer invitation works once and expires in 5 minutes.",
    lifetimeApp: "Invitation link works once and expires in 5 minutes.",
    streamHeading: "Let them use it from a phone or browser",
    streamBody:
      "A shared app opens in the Amble app. Choose a live stream to let the viewer actually use it on their own device, anywhere.",
    viewOnly: "View only in Amble",
    streamIncluded:
      "This invitation includes the live stream so the viewer can interact with the app.",
    developerScope:
      "They can work on this project{{project}}, including source, agents and terminals. Other projects and computer settings stay private.",
    loadingProjects: "Loading projects…",
    projectsUnreachable:
      "Couldn't reach the built-in host to list projects. Reconnect it, then reopen this sheet. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    projectUnavailable:
      "This project is unavailable for developer sharing. Reconnect the built-in host, then reopen this sheet. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    developerInvitation: "Developer invitation",
    developerResultHint:
      "Open this link on the developer's device. It works once within five minutes.",
    developerLinkLabel: "Developer invitation link",
    copyLink: "Copy link",
    qrLabel: "Invitation QR code for {{title}}",
    qrCaption: "Scan this code in Amble to open {{title}}.",
    appLinkLabel: "App invitation link",
    createAnother: "Share another invitation",
    createFirst: "Share Invitation",
  },
} satisfies PhoneAuditTree;

const es = {
  common: {
    continue: "Continuar",
    tryAgain: "Intentar de nuevo",
    openSettings: "Abrir Ajustes",
    downloadAmble: "Descargar Amble",
    leaveInvitation: "Salir de la invitación",
    goToAmble: "Ir an Amble",
  },
  welcome: {
    eyebrow: "VINCULA TU ESPACIO DE TRABAJO",
    hostComputer: "Computadora anfitriona",
    hostHint: "Ejecuta tus apps",
    pairedDevice: "Dispositivo vinculado",
    pairedHint: "Ver e interactuar",
  },
  pairCode: {
    title: "Vincular con código de seis dígitos",
    helper:
      "Introduce el código de seis dígitos que aparece en los ajustes de Vincular dispositivo del anfitrión. El anfitrión y este dispositivo deben poder acceder al relé de Amble.",
    code: "Código de vinculación",
    nearby: "Computadoras cercanas",
    refreshNearby: "Actualizar computadoras cercanas",
    hostAddress: "Dirección del anfitrión",
    pair: "Vincular",
    pairing: "Vinculando...",
    nearbyUnavailable:
      "La búsqueda cercana no está disponible. Introduce la dirección del servidor manualmente.",
    enterCode: "Introduce el código de vinculación de seis dígitos.",
    chooseNearby: "Elige un servidor cercano o introduce su dirección.",
    fullAccessUnavailable:
      "El vínculo de Acceso completo no está disponible en esta versión.",
  },
  connect: {
    yourComputers: "Tus computadoras",
    accountWaitingForSignOut:
      "Amble conectará tu cuenta cuando el cierre de sesión anterior llegue a esta computadora.",
    yourComputersHint: "Busca computadoras con tu cuenta iniciada.",
    nearbySearch: "Búsqueda cercana",
    nearbySearchHint: "Busca computadoras en tu red local.",
    direct: "Conexión directa",
    waiting: "Esperando a tu computadora…",
    offline:
      "Esta computadora está sin conexión. Vuelve a conectarla en Amble o elige otra computadora abajo. (ONBOARDING_HOST_UNAVAILABLE)",
    retry: "Reintentar conexión",
    introDesktop:
      "Los proyectos pueden ejecutarse en esta computadora con la app de escritorio. Conecta otra computadora para acceder a sus proyectos y apps.",
    introDevice:
      "Conecta una computadora para acceder a sus proyectos y apps desde este dispositivo.",
    later: "Puedes conectar más tarde desde Proyectos.",
    saved: "Computadoras guardadas",
    noSaved: "Aún no hay computadoras guardadas.",
    openAmble: "Abre Amble en tu computadora y elige abajo cómo conectarte.",
    otherWays: "Otras formas de conectarse",
    skip: "O continuar sin conectar",
    continueHere: "Continuar con esta computadora",
    saveFailed:
      "No se pudo guardar el anfitrión seleccionado. (ONBOARDING_STORAGE_UNAVAILABLE)",
    statusOffline: "Sin conexión",
    statusNearby: "Cerca",
    statusConnected: "Conectada",
  },
  project: {
    connectFirst: "Conecta primero tu computadora",
    waiting:
      "Esperando a tu computadora. Tus carpetas aparecerán cuando esté en línea.",
    goBack:
      "Vuelve un paso, conecta tu computadora y elige una carpeta para abrir.",
    skip: "Continuar sin un proyecto",
    ready_one: "✓ {{count}} proyecto listo",
    ready_other: "✓ {{count}} proyectos listos",
    openMore: "Puedes abrir más carpetas después desde la lista de proyectos.",
    addFolder: "Añadir otra carpeta",
    chooseAny:
      "Elige cualquier carpeta con código. Amble la abre como un proyecto al que puedes volver.",
    choose: "Elegir una carpeta",
    ready_many: "✓ {{count}} de proyectos listos",
  },
  setupGuide: {
    title: "Guía de configuración",
    hint: "Conecta un dispositivo, configura tu IA y continúa donde lo dejaste.",
    open: "Abrir",
    openLabel: "Abrir guía de configuración",
    loadFailed:
      "No se pudo cargar el progreso de la configuración. (ONBOARDING_STORAGE_UNAVAILABLE)",
  },
  invite: {
    hostHeading: "Invitación de anfitrión",
    developerHeading: "Invitación de desarrollador",
    appHeading: "Invitación a la app",
    teamHeading: "Invitación de equipo",
    linkHeading: "Enlace de invitación",
    ownerBody:
      "Acepta para conectar Amble a este anfitrión. Continúa en el navegador para usar Amble de inmediato o abre Amble para el acceso local completo.",
    developerBody:
      "Continúa en el navegador para aceptar el acceso de desarrollador a los proyectos que eligió el propietario.",
    viewerBody:
      "Acepta para abrir la app compartida. Abre Amble o la app móvil de Amble para guardarla. El navegador solo puede abrirla cuando el anfitrión sirve esta app en esta computadora.",
    teamBody:
      "Acepta para unirte a las apps compartidas de este equipo. Abre Amble o la app móvil de Amble para guardarlas. El navegador solo puede abrirlas cuando el anfitrión sirve estas apps en esta computadora.",
    linkInvalid:
      "RELAY_LINK_INVALID · Falta el enlace de invitación o no es válido. Pide al anfitrión un enlace nuevo y ábrelo de nuevo.",
    teamExpired:
      "TEAM_INVITE_EXPIRED · Esta invitación de equipo ha caducado. Pide al anfitrión una nueva invitación y ábrela de nuevo.",
    opening: "Abriendo Amble…",
    notInstalledMobile:
      "Parece que Amble no está instalado en este dispositivo. Instala la app de Amble o continúa en tu navegador.",
    notInstalledDesktop:
      "Parece que Amble no está instalado en esta computadora. Descárgalo abajo o continúa en tu navegador.",
    connectFailed:
      "RELAY_LINK_CONNECT_FAILED · No se pudo aceptar esta invitación. Puede haber caducado, ya haberse usado o haberse revocado. Pide al anfitrión un enlace nuevo.",
    openAmble: "Abrir Amble",
    continueBrowser: "Continuar en el navegador",
    hintMobile:
      "Recomendado: instala la app de Amble en tu teléfono o continúa en el navegador.",
    hintDesktop:
      "Recomendado: instala Amble para conectar este anfitrión y seguir trabajando en esta computadora.",
    hideDownloads: "Ocultar descargas",
    getAmble: "Obtener Amble",
    allDownloads: "Todas las descargas y notas de la versión",
    acceptTeamBody:
      "Acepta para guardar el acceso a las apps compartidas de este equipo. Esto no añade un anfitrión ni da acceso a sus archivos, terminales o agentes.",
    acceptAppBody:
      "Acepta para guardar el acceso a la app compartida. Esto no añade un anfitrión ni da acceso a sus archivos, terminales o agentes.",
    accepting: "Aceptando invitación…",
    saved: "Acceso a la app guardado.",
    accept: "Aceptar invitación a la app",
    checkSaved: "Revisar apps guardadas",
    missing:
      "PREVIEW_INVITATION_INVALID · Falta la invitación o no es válida. Pide al anfitrión una nueva invitación a la app y ábrela de nuevo.",
    clientUnavailable:
      "PREVIEW_CLIENT_UNAVAILABLE · Esta versión de Amble no puede guardar el acceso a la app en este dispositivo. No se envió nada. Abre esta invitación en Amble en una computadora.",
    uncertain:
      "PREVIEW_PAIRING_FAILED · No se pudo confirmar la aceptación. Revisa primero las apps guardadas. Si falta la app, comprueba que el anfitrión esté en línea y pide una invitación nueva. Este enlace no se reintentará automáticamente.",
    diagnostic: "Diagnóstico: {{code}} en {{stage}}.",
  },
  sessions: {
    subtitle: "Tus conversaciones en proyectos y computadoras",
    loadFailed: "No se pudieron cargar las sesiones",
  },
  legal: {
    licenses: "Licencias de terceros",
    scope:
      "Avisos de los componentes identificados. No es un inventario completo de las dependencias incluidas.",
    loading: "Cargando avisos incluidos…",
    unavailable:
      "LEGAL_NOTICES_UNAVAILABLE: No se pudieron leer los avisos incluidos.",
    privacy: "Política de privacidad",
  },
  share: {
    titleProject: "Compartir proyecto",
    titleApp: "Compartir app",
    subtitleProject: "Invita a alguien a trabajar en este proyecto.",
    subtitleApp: "Invita a alguien a usar una app en esta computadora.",
    modeViewer: "Espectador",
    modeDeveloper: "Desarrollador",
    loadingApps: "Cargando apps…",
    appsUnreachable:
      "No se pudo contactar con el anfitrión integrado para listar las apps. Comprueba que el anfitrión aparezca como Conectado. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    chooseApp:
      "Elige la app para los espectadores en el menú Compartir app y vuelve a abrir este formulario.",
    chooseAppHere:
      "Este proyecto tiene más de una app. Elige la que quieres compartir.",
    noApp:
      "Este espacio de trabajo no tiene ninguna app preparada para compartir. Prepara una vista previa de app en este proyecto e inténtalo de nuevo.",
    manage: "Administrar dispositivos y apps",
    badgeDeveloper: "Acceso de desarrollador",
    badgeApp: "Acceso solo a la app",
    shareAs: "Compartir como",
    appPrivate:
      "Podrán usar esta app. Los agentes, archivos de código, terminales y ajustes de la computadora siguen siendo privados.",
    appUnavailable:
      "Esta app no está disponible. Inícialo o prepáralo en su computadora y vuelve a abrir Compartir app.",
    nameDeveloper: "Nombre del desarrollador (obligatorio)",
    nameApp: "Nombre de la persona o del dispositivo (obligatorio)",
    nameDeveloperA11y: "Nombre del desarrollador, obligatorio",
    nameAppA11y: "Nombre de la persona o del dispositivo, obligatorio",
    enableHint: "Introduce un nombre para activar {{action}}",
    placeholderDeveloper: "p. ej., Alex",
    placeholderApp: "p. ej., el teléfono de Alex",
    hintDeveloper:
      "Introduce el nombre de un desarrollador para crear una invitación.",
    hintApp:
      "Introduce el nombre de una persona o dispositivo para crear una invitación.",
    lifetimeDeveloper:
      "La invitación de desarrollador funciona una vez y caduca en 5 minutos.",
    lifetimeApp:
      "El enlace de invitación funciona una vez y caduca en 5 minutos.",
    streamHeading: "Permite que lo usen desde un teléfono o navegador",
    streamBody:
      "Una app compartida se abre en la app de Amble. Elige una transmisión en vivo para que el espectador pueda usarla en su propio dispositivo, desde cualquier lugar.",
    viewOnly: "Solo ver en Amble",
    streamIncluded:
      "Esta invitación incluye la transmisión en vivo para que el espectador pueda interactuar con la app.",
    developerScope:
      "Podrán trabajar en este proyecto{{project}}, incluidos el código, los agentes y las terminales. Los demás proyectos y los ajustes de la computadora siguen siendo privados.",
    loadingProjects: "Cargando proyectos…",
    projectsUnreachable:
      "No se pudo contactar con el anfitrión integrado para listar los proyectos. Vuelve a conectarlo y reabre esta hoja. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    projectUnavailable:
      "Este proyecto no está disponible para compartir con desarrolladores. Vuelve a conectar el anfitrión integrado y reabre esta hoja. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    developerInvitation: "Invitación de desarrollador",
    developerResultHint:
      "Abre este enlace en el dispositivo del desarrollador. Funciona una vez en un plazo de cinco minutos.",
    developerLinkLabel: "Enlace de invitación de desarrollador",
    copyLink: "Copiar enlace",
    qrLabel: "Código QR de invitación para {{title}}",
    qrCaption: "Escanea este código en Amble para abrir {{title}}.",
    appLinkLabel: "Enlace de invitación a la app",
    createAnother: "Compartir otra invitación",
    createFirst: "Compartir invitación",
  },
} satisfies PhoneAuditTree;

const fr = {
  common: {
    continue: "Continuer",
    tryAgain: "Réessayer",
    openSettings: "Ouvrir les réglages",
    downloadAmble: "Télécharger Amble",
    leaveInvitation: "Quitter l’invitation",
    goToAmble: "Aller à Amble",
  },
  welcome: {
    eyebrow: "LIEZ VOTRE ESPACE DE TRAVAIL",
    hostComputer: "Ordinateur hôte",
    hostHint: "Exécute vos apps",
    pairedDevice: "Appareil associé",
    pairedHint: "Afficher et interagir",
  },
  pairCode: {
    title: "Associer avec un code à six chiffres",
    helper:
      "Saisissez le code à six chiffres affiché dans les réglages Associer un appareil de l’hôte. L’hôte et cet appareil doivent pouvoir joindre le relais Amble.",
    code: "Code d’association",
    nearby: "Ordinateurs à proximité",
    refreshNearby: "Actualiser les ordinateurs à proximité",
    hostAddress: "Adresse de l’hôte",
    pair: "Associer",
    pairing: "Association...",
    nearbyUnavailable:
      "La recherche à proximité est indisponible. Saisissez l’adresse du serveur manuellement.",
    enterCode: "Saisissez le code d’association à six chiffres.",
    chooseNearby: "Choisissez un serveur à proximité ou saisissez son adresse.",
    fullAccessUnavailable:
      "L’association en accès complet n’est pas disponible dans cette version.",
  },
  connect: {
    yourComputers: "Vos ordinateurs",
    accountWaitingForSignOut:
      "Amble connectera votre compte dès que la déconnexion précédente aura atteint cet ordinateur.",
    yourComputersHint: "Trouvez les ordinateurs connectés à votre compte.",
    nearbySearch: "Recherche à proximité",
    nearbySearchHint: "Trouvez des ordinateurs sur votre réseau local.",
    direct: "Connexion directe",
    waiting: "En attente de votre ordinateur…",
    offline:
      "Cet ordinateur est hors ligne. Reconnectez-le dans Amble ou choisissez un autre ordinateur ci-dessous. (ONBOARDING_HOST_UNAVAILABLE)",
    retry: "Réessayer la connexion",
    introDesktop:
      "Les projets peuvent s’exécuter sur cet ordinateur dans l’app de bureau. Connectez un autre ordinateur pour accéder à ses projets et apps.",
    introDevice:
      "Connectez un ordinateur pour accéder à ses projets et apps depuis cet appareil.",
    later: "Vous pourrez vous connecter plus tard depuis Projets.",
    saved: "Ordinateurs enregistrés",
    noSaved: "Aucun ordinateur enregistré pour l’instant.",
    openAmble:
      "Ouvrez Amble sur votre ordinateur, puis choisissez ci-dessous un moyen de connexion.",
    otherWays: "Autres façons de se connecter",
    skip: "Ou continuer sans se connecter",
    continueHere: "Continuer avec cet ordinateur",
    saveFailed:
      "Impossible d’enregistrer l’hôte sélectionné. (ONBOARDING_STORAGE_UNAVAILABLE)",
    statusOffline: "Hors ligne",
    statusNearby: "À proximité",
    statusConnected: "Connecté",
  },
  project: {
    connectFirst: "Connectez d’abord votre ordinateur",
    waiting:
      "En attente de votre ordinateur. Vos dossiers apparaîtront dès qu’il sera en ligne.",
    goBack:
      "Revenez en arrière, connectez votre ordinateur, puis choisissez un dossier à ouvrir.",
    skip: "Continuer sans projet",
    ready_one: "✓ {{count}} projet prêt",
    ready_other: "✓ {{count}} projets prêts",
    openMore:
      "Vous pourrez ouvrir d’autres dossiers plus tard depuis la liste des projets.",
    addFolder: "Ajouter un autre dossier",
    chooseAny:
      "Choisissez n’importe quel dossier contenant du code. Amble l’ouvre comme un projet auquel vous pouvez revenir.",
    choose: "Choisir un dossier",
    ready_many: "✓ {{count}} de projets prêts",
  },
  setupGuide: {
    title: "Guide de configuration",
    hint: "Connectez un appareil, configurez votre IA et reprenez là où vous en étiez.",
    open: "Ouvrir",
    openLabel: "Ouvrir le guide de configuration",
    loadFailed:
      "Impossible de charger la progression de la configuration. (ONBOARDING_STORAGE_UNAVAILABLE)",
  },
  invite: {
    hostHeading: "Invitation d’hôte",
    developerHeading: "Invitation de développeur",
    appHeading: "Invitation à l’app",
    teamHeading: "Invitation d’équipe",
    linkHeading: "Lien d’invitation",
    ownerBody:
      "Acceptez pour connecter Amble à cet hôte. Continuez dans le navigateur pour utiliser Amble tout de suite, ou ouvrez Amble pour un accès local complet.",
    developerBody:
      "Continuez dans le navigateur pour accepter l’accès développeur aux projets choisis par le propriétaire.",
    viewerBody:
      "Acceptez pour ouvrir l’app partagée. Ouvrez Amble ou l’app mobile Amble pour l’enregistrer. Le navigateur ne peut l’ouvrir que si l’hôte diffuse cette app sur cet ordinateur.",
    teamBody:
      "Acceptez pour rejoindre les apps partagées de cette équipe. Ouvrez Amble ou l’app mobile Amble pour les enregistrer. Le navigateur ne peut les ouvrir que si l’hôte diffuse ces apps sur cet ordinateur.",
    linkInvalid:
      "RELAY_LINK_INVALID · Ce lien d’invitation est manquant ou invalide. Demandez un nouveau lien à l’hôte et ouvrez-le à nouveau.",
    teamExpired:
      "TEAM_INVITE_EXPIRED · Cette invitation d’équipe a expiré. Demandez une nouvelle invitation à l’hôte et ouvrez-la à nouveau.",
    opening: "Ouverture de Amble…",
    notInstalledMobile:
      "Amble ne semble pas installé sur cet appareil. Installez l’app Amble ou continuez dans votre navigateur.",
    notInstalledDesktop:
      "Amble ne semble pas installé sur cet ordinateur. Téléchargez-le ci-dessous ou continuez dans votre navigateur.",
    connectFailed:
      "RELAY_LINK_CONNECT_FAILED · Cette invitation n’a pas pu être acceptée. Elle a peut-être expiré, déjà été utilisée ou révoquée. Demandez un nouveau lien à l’hôte.",
    openAmble: "Ouvrir Amble",
    continueBrowser: "Continuer dans le navigateur",
    hintMobile:
      "Recommandé : installez l’app Amble sur votre téléphone ou continuez dans le navigateur.",
    hintDesktop:
      "Recommandé : installez Amble pour connecter cet hôte et continuer à travailler sur cet ordinateur.",
    hideDownloads: "Masquer les téléchargements",
    getAmble: "Obtenir Amble",
    allDownloads: "Tous les téléchargements et notes de version",
    acceptTeamBody:
      "Acceptez pour enregistrer l’accès aux apps partagées de cette équipe. Cela n’ajoute pas d’hôte et ne donne pas accès à ses fichiers, terminaux ou agents.",
    acceptAppBody:
      "Acceptez pour enregistrer l’accès à l’app partagée. Cela n’ajoute pas d’hôte et ne donne pas accès à ses fichiers, terminaux ou agents.",
    accepting: "Acceptation de l’invitation…",
    saved: "Accès à l’app enregistré.",
    accept: "Accepter l’invitation à l’app",
    checkSaved: "Vérifier les apps enregistrées",
    missing:
      "PREVIEW_INVITATION_INVALID · Cette invitation est manquante ou invalide. Demandez une nouvelle invitation à l’app à l’hôte et ouvrez-la à nouveau.",
    clientUnavailable:
      "PREVIEW_CLIENT_UNAVAILABLE · Cette version de Amble ne peut pas enregistrer l’accès à l’app sur cet appareil. Rien n’a été envoyé. Ouvrez cette invitation dans Amble sur un ordinateur.",
    uncertain:
      "PREVIEW_PAIRING_FAILED · L’acceptation n’a pas pu être confirmée. Vérifiez d’abord les apps enregistrées. Si l’app est absente, vérifiez que l’hôte est en ligne et demandez une nouvelle invitation. Ce lien ne sera pas réessayé automatiquement.",
    diagnostic: "Diagnostic : {{code}} à l’étape {{stage}}.",
  },
  sessions: {
    subtitle: "Vos conversations à travers projets et ordinateurs",
    loadFailed: "Impossible de charger les sessions",
  },
  legal: {
    licenses: "Licences tierces",
    scope:
      "Mentions relatives aux composants identifiés. Il ne s’agit pas d’un inventaire complet des dépendances incluses.",
    loading: "Chargement des mentions incluses…",
    unavailable:
      "LEGAL_NOTICES_UNAVAILABLE : impossible de lire les mentions incluses.",
    privacy: "Politique de confidentialité",
  },
  share: {
    titleProject: "Partager le projet",
    titleApp: "Partager l’app",
    subtitleProject: "Invitez quelqu’un à travailler sur ce projet.",
    subtitleApp: "Invitez quelqu’un à utiliser une app sur cet ordinateur.",
    modeViewer: "Lecteur",
    modeDeveloper: "Développeur",
    loadingApps: "Chargement des apps…",
    appsUnreachable:
      "Impossible de joindre l’hôte intégré pour lister les apps. Vérifiez que l’hôte affiche Connecté. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    chooseApp:
      "Choisissez l’app pour les lecteurs dans le menu Partager l’app, puis rouvrez ce formulaire.",
    chooseAppHere:
      "Ce projet contient plusieurs apps. Choisissez celle à partager.",
    noApp:
      "Cet espace de travail n’a aucune app prête à partager. Préparez un aperçu d’app dans ce projet, puis réessayez.",
    manage: "Gérer les appareils et les apps",
    badgeDeveloper: "Accès développeur",
    badgeApp: "Accès à l’app uniquement",
    shareAs: "Partager en tant que",
    appPrivate:
      "Elles peuvent utiliser cette app. Les agents, fichiers source, terminaux et réglages de l’ordinateur restent privés.",
    appUnavailable:
      "Cette app est indisponible. Démarrez-la ou préparez-la sur son ordinateur, puis rouvrez Partager l’app.",
    nameDeveloper: "Nom du développeur (obligatoire)",
    nameApp: "Nom de la personne ou de l’appareil (obligatoire)",
    nameDeveloperA11y: "Nom du développeur, obligatoire",
    nameAppA11y: "Nom de la personne ou de l’appareil, obligatoire",
    enableHint: "Saisissez un nom pour activer {{action}}",
    placeholderDeveloper: "p. ex. Alex",
    placeholderApp: "p. ex. le téléphone d’Alex",
    hintDeveloper:
      "Saisissez le nom d’un développeur pour créer une invitation.",
    hintApp:
      "Saisissez le nom d’une personne ou d’un appareil pour créer une invitation.",
    lifetimeDeveloper:
      "L’invitation développeur ne fonctionne qu’une fois et expire dans 5 minutes.",
    lifetimeApp:
      "Le lien d’invitation ne fonctionne qu’une fois et expire dans 5 minutes.",
    streamHeading:
      "Permettre de l’utiliser depuis un téléphone ou un navigateur",
    streamBody:
      "Une app partagée s’ouvre dans l’app Amble. Choisissez un flux en direct pour que le lecteur puisse vraiment l’utiliser sur son propre appareil, où qu’il soit.",
    viewOnly: "Affichage seul dans Amble",
    streamIncluded:
      "Cette invitation inclut le flux en direct pour que le lecteur puisse interagir avec l’app.",
    developerScope:
      "Elles peuvent travailler sur ce projet{{project}}, y compris le code source, les agents et les terminaux. Les autres projets et les réglages de l’ordinateur restent privés.",
    loadingProjects: "Chargement des projets…",
    projectsUnreachable:
      "Impossible de joindre l’hôte intégré pour lister les projets. Reconnectez-le, puis rouvrez cette feuille. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    projectUnavailable:
      "Ce projet n’est pas disponible pour le partage développeur. Reconnectez l’hôte intégré, puis rouvrez cette feuille. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    developerInvitation: "Invitation développeur",
    developerResultHint:
      "Ouvrez ce lien sur l’appareil du développeur. Il ne fonctionne qu’une fois, dans les cinq minutes.",
    developerLinkLabel: "Lien d’invitation développeur",
    copyLink: "Copier le lien",
    qrLabel: "Code QR d’invitation pour {{title}}",
    qrCaption: "Scannez ce code dans Amble pour ouvrir {{title}}.",
    appLinkLabel: "Lien d’invitation à l’app",
    createAnother: "Partager une autre invitation",
    createFirst: "Partager l’invitation",
  },
} satisfies PhoneAuditTree;

const ja = {
  common: {
    continue: "続ける",
    tryAgain: "再試行",
    openSettings: "設定を開く",
    downloadAmble: "Amble をダウンロード",
    leaveInvitation: "招待を閉じる",
    goToAmble: "Amble に移動",
  },
  welcome: {
    eyebrow: "ワークスペースをリンク",
    hostComputer: "ホストコンピューター",
    hostHint: "アプリを実行します",
    pairedDevice: "ペアリング済みデバイス",
    pairedHint: "表示と操作",
  },
  pairCode: {
    title: "6桁のコードでペアリング",
    helper:
      "ホストの「デバイスをペアリング」設定に表示される6桁のコードを入力してください。ホストとこのデバイスの両方が Amble リレーに接続できる必要があります。",
    code: "ペアリングコード",
    nearby: "近くのコンピューター",
    refreshNearby: "近くのコンピューターを更新",
    hostAddress: "ホストのアドレス",
    pair: "ペアリング",
    pairing: "ペアリング中...",
    nearbyUnavailable:
      "近くの検索は利用できません。サーバーのアドレスを手動で入力してください。",
    enterCode: "6桁のペアリングコードを入力してください。",
    chooseNearby: "近くのサーバーを選ぶか、アドレスを入力してください。",
    fullAccessUnavailable:
      "このビルドではフルアクセスのペアリングは利用できません。",
  },
  connect: {
    yourComputers: "お使いのコンピューター",
    accountWaitingForSignOut:
      "以前のサインアウトがこのコンピューターに届くと、Amble はアカウントを接続します。",
    yourComputersHint:
      "お使いのアカウントにサインインしているコンピューターを探します。",
    nearbySearch: "近くを検索",
    nearbySearchHint: "ローカルネットワーク上のコンピューターを探します。",
    direct: "直接接続",
    waiting: "コンピューターを待っています…",
    offline:
      "このコンピューターはオフラインです。Amble で再接続するか、下で別のコンピューターを選んでください。(ONBOARDING_HOST_UNAVAILABLE)",
    retry: "接続を再試行",
    introDesktop:
      "デスクトップアプリでは、このコンピューターでプロジェクトを実行できます。別のコンピューターを接続すると、そのプロジェクトとアプリを利用できます。",
    introDevice:
      "コンピューターを接続すると、このデバイスからそのプロジェクトとアプリを利用できます。",
    later: "後でプロジェクトから接続できます。",
    saved: "保存済みのコンピューター",
    noSaved: "保存済みのコンピューターはまだありません。",
    openAmble:
      "コンピューターで Amble を開き、下から接続方法を選んでください。",
    otherWays: "その他の接続方法",
    skip: "接続せずに続ける",
    continueHere: "このコンピューターで続ける",
    saveFailed:
      "選択したホストを保存できませんでした。(ONBOARDING_STORAGE_UNAVAILABLE)",
    statusOffline: "オフライン",
    statusNearby: "近く",
    statusConnected: "接続済み",
  },
  project: {
    connectFirst: "まずコンピューターを接続してください",
    waiting:
      "コンピューターを待っています。オンラインになるとフォルダーが表示されます。",
    goBack:
      "1つ前に戻ってコンピューターを接続し、開くフォルダーを選んでください。",
    skip: "プロジェクトなしで続ける",
    ready_other: "✓ {{count}} 件のプロジェクトの準備完了",
    openMore: "フォルダーは後でプロジェクト一覧から追加できます。",
    addFolder: "別のフォルダーを追加",
    chooseAny:
      "コードが入っている任意のフォルダーを選んでください。Amble はそれを、いつでも戻れるプロジェクトとして開きます。",
    choose: "フォルダーを選択",
  },
  setupGuide: {
    title: "セットアップガイド",
    hint: "デバイスを接続し、AI を設定して、続きから再開できます。",
    open: "開く",
    openLabel: "セットアップガイドを開く",
    loadFailed:
      "セットアップの進行状況を読み込めませんでした。(ONBOARDING_STORAGE_UNAVAILABLE)",
  },
  invite: {
    hostHeading: "ホストの招待",
    developerHeading: "開発者の招待",
    appHeading: "アプリの招待",
    teamHeading: "チームの招待",
    linkHeading: "招待リンク",
    ownerBody:
      "承諾すると Amble がこのホストに接続されます。すぐに使うにはブラウザーで続けるか、Amble を開いて完全なローカルアクセスを利用してください。",
    developerBody:
      "ブラウザーで続けて、オーナーが選んだプロジェクトへの開発者アクセスを承諾してください。",
    viewerBody:
      "承諾すると共有アプリを開けます。保存するには Amble または Amble モバイルアプリを開いてください。ブラウザーで開けるのは、ホストがこのコンピューターでこのアプリを提供している場合のみです。",
    teamBody:
      "承諾するとこのチームの共有アプリに参加できます。保存するには Amble または Amble モバイルアプリを開いてください。ブラウザーで開けるのは、ホストがこのコンピューターでこれらのアプリを提供している場合のみです。",
    linkInvalid:
      "RELAY_LINK_INVALID · この招待リンクがないか、無効です。ホストに新しいリンクを依頼して、もう一度開いてください。",
    teamExpired:
      "TEAM_INVITE_EXPIRED · このチームの招待は期限切れです。ホストに新しい招待を依頼して、もう一度開いてください。",
    opening: "Amble を開いています…",
    notInstalledMobile:
      "このデバイスには Amble がインストールされていないようです。Amble アプリをインストールするか、ブラウザーで続けてください。",
    notInstalledDesktop:
      "このコンピューターには Amble がインストールされていないようです。下からダウンロードするか、ブラウザーで続けてください。",
    connectFailed:
      "RELAY_LINK_CONNECT_FAILED · この招待を承諾できませんでした。期限切れ、使用済み、または取り消された可能性があります。ホストに新しいリンクを依頼してください。",
    openAmble: "Amble を開く",
    continueBrowser: "ブラウザーで続ける",
    hintMobile:
      "おすすめ: スマートフォンに Amble アプリをインストールするか、ブラウザーで続けてください。",
    hintDesktop:
      "おすすめ: Amble をインストールして、このホストに接続し、このコンピューターで作業を続けましょう。",
    hideDownloads: "ダウンロードを非表示",
    getAmble: "Amble を入手",
    allDownloads: "すべてのダウンロードとリリースノート",
    acceptTeamBody:
      "承諾すると、このチームの共有アプリへのアクセスが保存されます。ホストが追加されたり、ファイル、ターミナル、エージェントへのアクセスが付与されたりすることはありません。",
    acceptAppBody:
      "承諾すると、共有アプリへのアクセスが保存されます。ホストが追加されたり、ファイル、ターミナル、エージェントへのアクセスが付与されたりすることはありません。",
    accepting: "招待を承諾しています…",
    saved: "アプリへのアクセスを保存しました。",
    accept: "アプリの招待を承諾",
    checkSaved: "保存済みのアプリを確認",
    missing:
      "PREVIEW_INVITATION_INVALID · この招待がないか、無効です。ホストに新しいアプリの招待を依頼して、もう一度開いてください。",
    clientUnavailable:
      "PREVIEW_CLIENT_UNAVAILABLE · このバージョンの Amble では、このデバイスにアプリへのアクセスを保存できません。何も送信されていません。コンピューターの Amble でこの招待を開いてください。",
    uncertain:
      "PREVIEW_PAIRING_FAILED · 承諾を確認できませんでした。まず保存済みのアプリを確認してください。アプリがない場合は、ホストがオンラインか確認し、新しい招待を依頼してください。このリンクは自動的に再試行されません。",
    diagnostic: "診断: {{stage}} で {{code}}。",
  },
  sessions: {
    subtitle: "プロジェクトとコンピューターをまたぐ会話",
    loadFailed: "セッションを読み込めません",
  },
  legal: {
    licenses: "サードパーティのライセンス",
    scope:
      "確認済みコンポーネントの通知です。同梱されている依存関係の完全な一覧ではありません。",
    loading: "同梱の通知を読み込み中…",
    unavailable:
      "LEGAL_NOTICES_UNAVAILABLE: 同梱の通知を読み取れませんでした。",
    privacy: "プライバシーポリシー",
  },
  share: {
    titleProject: "プロジェクトを共有",
    titleApp: "アプリを共有",
    subtitleProject: "このプロジェクトで作業する人を招待します。",
    subtitleApp: "このコンピューター上のアプリを使う人を招待します。",
    modeViewer: "閲覧者",
    modeDeveloper: "開発者",
    loadingApps: "アプリを読み込み中…",
    appsUnreachable:
      "内蔵ホストに接続してアプリを一覧表示できませんでした。ホストが「接続済み」と表示されていることを確認してください。(PAIR_DEVICE_HOST_UNAVAILABLE)",
    chooseApp:
      "「アプリを共有」のドロップダウンで閲覧者向けのアプリを選び、このフォームを開き直してください。",
    chooseAppHere:
      "このプロジェクトには複数のアプリがあります。共有するアプリを選んでください。",
    noApp:
      "このワークスペースには共有できる準備済みのアプリがありません。このプロジェクトでアプリのプレビューを準備してから、もう一度お試しください。",
    manage: "デバイスとアプリを管理",
    badgeDeveloper: "開発者アクセス",
    badgeApp: "アプリのみのアクセス",
    shareAs: "共有する権限",
    appPrivate:
      "この人はこのアプリを使えます。エージェント、ソースファイル、ターミナル、コンピューターの設定は非公開のままです。",
    appUnavailable:
      "このアプリは利用できません。コンピューターで起動または準備してから、「アプリを共有」を開き直してください。",
    nameDeveloper: "開発者の名前(必須)",
    nameApp: "相手またはデバイスの名前(必須)",
    nameDeveloperA11y: "開発者の名前、必須",
    nameAppA11y: "相手またはデバイスの名前、必須",
    enableHint: "名前を入力すると「{{action}}」が有効になります",
    placeholderDeveloper: "例: Alex",
    placeholderApp: "例: Alex のスマートフォン",
    hintDeveloper: "招待を作成するには開発者の名前を入力してください。",
    hintApp: "招待を作成するには相手またはデバイスの名前を入力してください。",
    lifetimeDeveloper:
      "開発者の招待は1回のみ有効で、5分後に期限切れになります。",
    lifetimeApp: "招待リンクは1回のみ有効で、5分後に期限切れになります。",
    streamHeading: "スマートフォンやブラウザーから使えるようにする",
    streamBody:
      "共有されたアプリは Amble アプリで開きます。ライブストリームを選ぶと、閲覧者が自分のデバイスでどこからでも実際に操作できます。",
    viewOnly: "Amble での閲覧のみ",
    streamIncluded:
      "この招待にはライブストリームが含まれており、閲覧者がアプリを操作できます。",
    developerScope:
      "この人はこのプロジェクト{{project}}で、ソース、エージェント、ターミナルを含めて作業できます。他のプロジェクトとコンピューターの設定は非公開のままです。",
    loadingProjects: "プロジェクトを読み込み中…",
    projectsUnreachable:
      "内蔵ホストに接続してプロジェクトを一覧表示できませんでした。再接続してから、このシートを開き直してください。(PAIR_DEVICE_HOST_UNAVAILABLE)",
    projectUnavailable:
      "このプロジェクトは開発者との共有に利用できません。内蔵ホストを再接続してから、このシートを開き直してください。(PAIR_DEVICE_HOST_UNAVAILABLE)",
    developerInvitation: "開発者の招待",
    developerResultHint:
      "このリンクを開発者のデバイスで開いてください。5分以内に1回のみ有効です。",
    developerLinkLabel: "開発者の招待リンク",
    copyLink: "リンクをコピー",
    qrLabel: "{{title}} の招待 QR コード",
    qrCaption: "Amble でこのコードをスキャンして {{title}} を開きます。",
    appLinkLabel: "アプリの招待リンク",
    createAnother: "別の招待を共有",
    createFirst: "招待を共有",
  },
} satisfies PhoneAuditTree;

const ko = {
  common: {
    continue: "계속",
    tryAgain: "다시 시도",
    openSettings: "설정 열기",
    downloadAmble: "Amble 다운로드",
    leaveInvitation: "초대 나가기",
    goToAmble: "Amble로 이동",
  },
  welcome: {
    eyebrow: "워크스페이스 연결",
    hostComputer: "호스트 컴퓨터",
    hostHint: "앱을 실행합니다",
    pairedDevice: "페어링된 기기",
    pairedHint: "보기 및 상호작용",
  },
  pairCode: {
    title: "6자리 코드로 페어링",
    helper:
      "호스트의 기기 페어링 설정에 표시된 6자리 코드를 입력하세요. 호스트와 이 기기 모두 Amble 릴레이에 연결할 수 있어야 합니다.",
    code: "페어링 코드",
    nearby: "근처 컴퓨터",
    refreshNearby: "근처 컴퓨터 새로고침",
    hostAddress: "호스트 주소",
    pair: "페어링",
    pairing: "페어링 중...",
    nearbyUnavailable:
      "근처 검색을 사용할 수 없습니다. 서버 주소를 직접 입력하세요.",
    enterCode: "6자리 페어링 코드를 입력하세요.",
    chooseNearby: "근처 서버를 선택하거나 주소를 입력하세요.",
    fullAccessUnavailable:
      "이 빌드에서는 전체 액세스 페어링을 사용할 수 없습니다.",
  },
  connect: {
    yourComputers: "내 컴퓨터",
    accountWaitingForSignOut:
      "이전 로그아웃이 이 컴퓨터에 전달되면 Amble이 계정을 연결합니다.",
    yourComputersHint: "내 계정에 로그인한 컴퓨터를 찾습니다.",
    nearbySearch: "근처 검색",
    nearbySearchHint: "로컬 네트워크에서 컴퓨터를 찾습니다.",
    direct: "직접 연결",
    waiting: "컴퓨터를 기다리는 중…",
    offline:
      "이 컴퓨터가 오프라인입니다. Amble에서 다시 연결하거나 아래에서 다른 컴퓨터를 선택하세요. (ONBOARDING_HOST_UNAVAILABLE)",
    retry: "연결 다시 시도",
    introDesktop:
      "데스크톱 앱에서는 이 컴퓨터에서 프로젝트를 실행할 수 있습니다. 다른 컴퓨터를 연결하면 해당 프로젝트와 앱에 접근할 수 있습니다.",
    introDevice:
      "컴퓨터를 연결하면 이 기기에서 해당 프로젝트와 앱에 접근할 수 있습니다.",
    later: "나중에 프로젝트에서 연결할 수 있습니다.",
    saved: "저장된 컴퓨터",
    noSaved: "저장된 컴퓨터가 아직 없습니다.",
    openAmble: "컴퓨터에서 Amble를 열고 아래에서 연결 방법을 선택하세요.",
    otherWays: "다른 연결 방법",
    skip: "연결하지 않고 계속",
    continueHere: "이 컴퓨터로 계속",
    saveFailed:
      "선택한 호스트를 저장할 수 없습니다. (ONBOARDING_STORAGE_UNAVAILABLE)",
    statusOffline: "오프라인",
    statusNearby: "근처",
    statusConnected: "연결됨",
  },
  project: {
    connectFirst: "먼저 컴퓨터를 연결하세요",
    waiting:
      "컴퓨터를 기다리는 중입니다. 온라인 상태가 되면 폴더가 표시됩니다.",
    goBack: "한 단계 뒤로 가서 컴퓨터를 연결한 다음 열 폴더를 선택하세요.",
    skip: "프로젝트 없이 계속",
    ready_other: "✓ 프로젝트 {{count}}개 준비됨",
    openMore: "나중에 프로젝트 목록에서 폴더를 더 열 수 있습니다.",
    addFolder: "다른 폴더 추가",
    chooseAny:
      "코드가 있는 폴더를 아무거나 선택하세요. Amble가 다시 돌아올 수 있는 프로젝트로 엽니다.",
    choose: "폴더 선택",
  },
  setupGuide: {
    title: "설정 가이드",
    hint: "기기를 연결하고 AI를 설정한 뒤 중단한 곳에서 이어가세요.",
    open: "열기",
    openLabel: "설정 가이드 열기",
    loadFailed:
      "설정 진행 상황을 불러올 수 없습니다. (ONBOARDING_STORAGE_UNAVAILABLE)",
  },
  invite: {
    hostHeading: "호스트 초대",
    developerHeading: "개발자 초대",
    appHeading: "앱 초대",
    teamHeading: "팀 초대",
    linkHeading: "초대 링크",
    ownerBody:
      "수락하면 Amble가 이 호스트에 연결됩니다. 브라우저에서 계속해 바로 사용하거나 Amble를 열어 전체 로컬 액세스를 사용하세요.",
    developerBody:
      "브라우저에서 계속해 소유자가 선택한 프로젝트에 대한 개발자 액세스를 수락하세요.",
    viewerBody:
      "수락하면 공유된 앱을 열 수 있습니다. 저장하려면 Amble 또는 Amble 모바일 앱을 여세요. 호스트가 이 컴퓨터에서 이 앱을 제공하는 경우에만 브라우저에서 열 수 있습니다.",
    teamBody:
      "수락하면 이 팀의 공유 앱에 참여합니다. 저장하려면 Amble 또는 Amble 모바일 앱을 여세요. 호스트가 이 컴퓨터에서 이 앱을 제공하는 경우에만 브라우저에서 열 수 있습니다.",
    linkInvalid:
      "RELAY_LINK_INVALID · 초대 링크가 없거나 올바르지 않습니다. 호스트에게 새 링크를 요청한 후 다시 여세요.",
    teamExpired:
      "TEAM_INVITE_EXPIRED · 이 팀 초대가 만료되었습니다. 호스트에게 새 초대를 요청한 후 다시 여세요.",
    opening: "Amble를 여는 중…",
    notInstalledMobile:
      "이 기기에 Amble가 설치되어 있지 않은 것 같습니다. Amble 앱을 설치하거나 브라우저에서 계속하세요.",
    notInstalledDesktop:
      "이 컴퓨터에 Amble가 설치되어 있지 않은 것 같습니다. 아래에서 다운로드하거나 브라우저에서 계속하세요.",
    connectFailed:
      "RELAY_LINK_CONNECT_FAILED · 이 초대를 수락할 수 없습니다. 만료되었거나 이미 사용되었거나 취소되었을 수 있습니다. 호스트에게 새 링크를 요청하세요.",
    openAmble: "Amble 열기",
    continueBrowser: "브라우저에서 계속",
    hintMobile: "권장: 휴대폰에 Amble 앱을 설치하거나 브라우저에서 계속하세요.",
    hintDesktop:
      "권장: Amble를 설치해 이 호스트에 연결하고 이 컴퓨터에서 계속 작업하세요.",
    hideDownloads: "다운로드 숨기기",
    getAmble: "Amble 받기",
    allDownloads: "모든 다운로드 및 릴리스 노트",
    acceptTeamBody:
      "수락하면 이 팀의 공유 앱에 대한 액세스가 저장됩니다. 호스트가 추가되거나 파일, 터미널, 에이전트에 대한 액세스가 부여되지는 않습니다.",
    acceptAppBody:
      "수락하면 공유 앱에 대한 액세스가 저장됩니다. 호스트가 추가되거나 파일, 터미널, 에이전트에 대한 액세스가 부여되지는 않습니다.",
    accepting: "초대를 수락하는 중…",
    saved: "앱 액세스가 저장되었습니다.",
    accept: "앱 초대 수락",
    checkSaved: "저장된 앱 확인",
    missing:
      "PREVIEW_INVITATION_INVALID · 이 초대가 없거나 올바르지 않습니다. 호스트에게 새 앱 초대를 요청한 후 다시 여세요.",
    clientUnavailable:
      "PREVIEW_CLIENT_UNAVAILABLE · 이 버전의 Amble는 이 기기에 앱 액세스를 저장할 수 없습니다. 아무것도 전송되지 않았습니다. 컴퓨터의 Amble에서 이 초대를 여세요.",
    uncertain:
      "PREVIEW_PAIRING_FAILED · 수락을 확인할 수 없습니다. 먼저 저장된 앱을 확인하세요. 앱이 없으면 호스트가 온라인인지 확인하고 새 초대를 요청하세요. 이 링크는 자동으로 다시 시도되지 않습니다.",
    diagnostic: "진단: {{stage}} 단계에서 {{code}}.",
  },
  sessions: {
    subtitle: "프로젝트와 컴퓨터 전반의 대화",
    loadFailed: "세션을 불러올 수 없습니다",
  },
  legal: {
    licenses: "서드파티 라이선스",
    scope:
      "확인된 구성 요소에 대한 고지입니다. 포함된 종속성의 전체 목록은 아닙니다.",
    loading: "포함된 고지를 불러오는 중…",
    unavailable: "LEGAL_NOTICES_UNAVAILABLE: 포함된 고지를 읽을 수 없습니다.",
    privacy: "개인정보 처리방침",
  },
  share: {
    titleProject: "프로젝트 공유",
    titleApp: "앱 공유",
    subtitleProject: "이 프로젝트에서 함께 작업할 사람을 초대하세요.",
    subtitleApp: "이 컴퓨터의 앱을 사용할 사람을 초대하세요.",
    modeViewer: "뷰어",
    modeDeveloper: "개발자",
    loadingApps: "앱을 불러오는 중…",
    appsUnreachable:
      "내장 호스트에 연결해 앱 목록을 가져올 수 없습니다. 호스트가 연결됨으로 표시되는지 확인하세요. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    chooseApp:
      "앱 공유 드롭다운에서 뷰어용 앱을 선택한 다음 이 양식을 다시 여세요.",
    chooseAppHere:
      "이 프로젝트에는 앱이 여러 개 있습니다. 공유할 앱을 선택하세요.",
    noApp:
      "이 워크스페이스에는 공유할 준비된 앱이 없습니다. 이 프로젝트에서 앱 미리보기를 준비한 후 다시 시도하세요.",
    manage: "기기 및 앱 관리",
    badgeDeveloper: "개발자 액세스",
    badgeApp: "앱 전용 액세스",
    shareAs: "공유 유형",
    appPrivate:
      "이 사람은 이 앱을 사용할 수 있습니다. 에이전트, 소스 파일, 터미널, 컴퓨터 설정은 비공개로 유지됩니다.",
    appUnavailable:
      "이 앱을 사용할 수 없습니다. 해당 컴퓨터에서 앱을 시작하거나 준비한 후 앱 공유를 다시 여세요.",
    nameDeveloper: "개발자 이름(필수)",
    nameApp: "사람 또는 기기 이름(필수)",
    nameDeveloperA11y: "개발자 이름, 필수",
    nameAppA11y: "사람 또는 기기 이름, 필수",
    enableHint: "이름을 입력하면 {{action}}을(를) 사용할 수 있습니다",
    placeholderDeveloper: "예: Alex",
    placeholderApp: "예: Alex의 휴대폰",
    hintDeveloper: "초대를 만들려면 개발자 이름을 입력하세요.",
    hintApp: "초대를 만들려면 사람 또는 기기 이름을 입력하세요.",
    lifetimeDeveloper:
      "개발자 초대는 한 번만 사용할 수 있으며 5분 후 만료됩니다.",
    lifetimeApp: "초대 링크는 한 번만 사용할 수 있으며 5분 후 만료됩니다.",
    streamHeading: "휴대폰이나 브라우저에서 사용하게 하기",
    streamBody:
      "공유된 앱은 Amble 앱에서 열립니다. 라이브 스트림을 선택하면 뷰어가 어디서든 자신의 기기에서 앱을 실제로 사용할 수 있습니다.",
    viewOnly: "Amble에서 보기만 가능",
    streamIncluded:
      "이 초대에는 라이브 스트림이 포함되어 있어 뷰어가 앱과 상호작용할 수 있습니다.",
    developerScope:
      "이 사람은 소스, 에이전트, 터미널을 포함해 이 프로젝트{{project}}에서 작업할 수 있습니다. 다른 프로젝트와 컴퓨터 설정은 비공개로 유지됩니다.",
    loadingProjects: "프로젝트를 불러오는 중…",
    projectsUnreachable:
      "내장 호스트에 연결해 프로젝트 목록을 가져올 수 없습니다. 다시 연결한 후 이 시트를 다시 여세요. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    projectUnavailable:
      "이 프로젝트는 개발자 공유에 사용할 수 없습니다. 내장 호스트를 다시 연결한 후 이 시트를 다시 여세요. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    developerInvitation: "개발자 초대",
    developerResultHint:
      "개발자의 기기에서 이 링크를 여세요. 5분 이내에 한 번만 사용할 수 있습니다.",
    developerLinkLabel: "개발자 초대 링크",
    copyLink: "링크 복사",
    qrLabel: "{{title}} 초대 QR 코드",
    qrCaption: "Amble에서 이 코드를 스캔해 {{title}}을(를) 여세요.",
    appLinkLabel: "앱 초대 링크",
    createAnother: "다른 초대 공유",
    createFirst: "초대 공유",
  },
} satisfies PhoneAuditTree;

const ptBR = {
  common: {
    continue: "Continuar",
    tryAgain: "Tentar novamente",
    openSettings: "Abrir Configurações",
    downloadAmble: "Baixar o Amble",
    leaveInvitation: "Sair do convite",
    goToAmble: "Ir para o Amble",
  },
  welcome: {
    eyebrow: "CONECTE SEU ESPAÇO DE TRABALHO",
    hostComputer: "Computador host",
    hostHint: "Executa seus apps",
    pairedDevice: "Dispositivo pareado",
    pairedHint: "Ver e interagir",
  },
  pairCode: {
    title: "Parear com código de seis dígitos",
    helper:
      "Digite o código de seis dígitos mostrado nas configurações de Parear dispositivo do host. O host e este dispositivo precisam alcançar o relay do Amble.",
    code: "Código de pareamento",
    nearby: "Computadores próximos",
    refreshNearby: "Atualizar computadores próximos",
    hostAddress: "Endereço do host",
    pair: "Parear",
    pairing: "Pareando...",
    nearbyUnavailable:
      "A busca por proximidade não está disponível. Insira o endereço do servidor manualmente.",
    enterCode: "Insira o código de pareamento de seis dígitos.",
    chooseNearby: "Escolha um servidor próximo ou insira o endereço dele.",
    fullAccessUnavailable:
      "O pareamento de Acesso total não está disponível nesta versão.",
  },
  connect: {
    yourComputers: "Seus computadores",
    accountWaitingForSignOut:
      "O Amble conectará sua conta assim que a saída anterior chegar a este computador.",
    yourComputersHint: "Encontre computadores conectados à sua conta.",
    nearbySearch: "Busca por proximidade",
    nearbySearchHint: "Encontre computadores na sua rede local.",
    direct: "Conexão direta",
    waiting: "Aguardando seu computador…",
    offline:
      "Este computador está offline. Reconecte-o no Amble ou escolha outro computador abaixo. (ONBOARDING_HOST_UNAVAILABLE)",
    retry: "Tentar conectar novamente",
    introDesktop:
      "Os projetos podem rodar neste computador no app para desktop. Conecte outro computador para acessar os projetos e apps dele.",
    introDevice:
      "Conecte um computador para acessar os projetos e apps dele neste dispositivo.",
    later: "Você pode conectar depois em Projetos.",
    saved: "Computadores salvos",
    noSaved: "Nenhum computador salvo ainda.",
    openAmble: "Abra o Amble no seu computador e escolha abaixo como conectar.",
    otherWays: "Outras formas de conectar",
    skip: "Ou continuar sem conectar",
    continueHere: "Continuar com este computador",
    saveFailed:
      "Não foi possível salvar o host selecionado. (ONBOARDING_STORAGE_UNAVAILABLE)",
    statusOffline: "Offline",
    statusNearby: "Próximo",
    statusConnected: "Conectado",
  },
  project: {
    connectFirst: "Conecte seu computador primeiro",
    waiting:
      "Aguardando seu computador. Suas pastas aparecerão quando ele estiver online.",
    goBack:
      "Volte um passo, conecte seu computador e escolha uma pasta para abrir.",
    skip: "Continuar sem um projeto",
    ready_one: "✓ {{count}} projeto pronto",
    ready_other: "✓ {{count}} projetos prontos",
    openMore: "Você pode abrir mais pastas depois pela lista de projetos.",
    addFolder: "Adicionar outra pasta",
    chooseAny:
      "Escolha qualquer pasta com código. O Amble a abre como um projeto ao qual você pode voltar.",
    choose: "Escolher uma pasta",
    ready_many: "✓ {{count}} de projetos prontos",
  },
  setupGuide: {
    title: "Guia de configuração",
    hint: "Conecte um dispositivo, configure sua IA e continue de onde parou.",
    open: "Abrir",
    openLabel: "Abrir guia de configuração",
    loadFailed:
      "Não foi possível carregar o progresso da configuração. (ONBOARDING_STORAGE_UNAVAILABLE)",
  },
  invite: {
    hostHeading: "Convite de host",
    developerHeading: "Convite de desenvolvedor",
    appHeading: "Convite de app",
    teamHeading: "Convite de equipe",
    linkHeading: "Link de convite",
    ownerBody:
      "Aceite para conectar o Amble a este host. Continue no navegador para usar o Amble agora mesmo ou abra o Amble para acesso local completo.",
    developerBody:
      "Continue no navegador para aceitar o acesso de desenvolvedor aos projetos selecionados pelo proprietário.",
    viewerBody:
      "Aceite para abrir o app compartilhado. Abra o Amble ou o app móvel do Amble para salvá-lo. O navegador só consegue abri-lo quando o host está servindo este app neste computador.",
    teamBody:
      "Aceite para entrar nos apps compartilhados desta equipe. Abra o Amble ou o app móvel do Amble para salvá-los. O navegador só consegue abri-los quando o host está servindo estes apps neste computador.",
    linkInvalid:
      "RELAY_LINK_INVALID · O link de convite está ausente ou é inválido. Peça um novo link ao host e abra-o novamente.",
    teamExpired:
      "TEAM_INVITE_EXPIRED · Este convite de equipe expirou. Peça um novo convite ao host e abra-o novamente.",
    opening: "Abrindo o Amble…",
    notInstalledMobile:
      "O Amble parece não estar instalado neste dispositivo. Instale o app do Amble ou continue no navegador.",
    notInstalledDesktop:
      "O Amble parece não estar instalado neste computador. Baixe-o abaixo ou continue no navegador.",
    connectFailed:
      "RELAY_LINK_CONNECT_FAILED · Não foi possível aceitar este convite. Ele pode ter expirado, já ter sido usado ou ter sido revogado. Peça um novo link ao host.",
    openAmble: "Abrir o Amble",
    continueBrowser: "Continuar no navegador",
    hintMobile:
      "Recomendado: instale o app do Amble no celular ou continue no navegador.",
    hintDesktop:
      "Recomendado: instale o Amble para conectar este host e continuar trabalhando neste computador.",
    hideDownloads: "Ocultar downloads",
    getAmble: "Obter o Amble",
    allDownloads: "Todos os downloads e notas de versão",
    acceptTeamBody:
      "Aceite para salvar o acesso aos apps compartilhados desta equipe. Isso não adiciona um host nem concede acesso a arquivos, terminais ou agentes.",
    acceptAppBody:
      "Aceite para salvar o acesso ao app compartilhado. Isso não adiciona um host nem concede acesso a arquivos, terminais ou agentes.",
    accepting: "Aceitando convite…",
    saved: "Acesso ao app salvo.",
    accept: "Aceitar convite de app",
    checkSaved: "Verificar apps salvos",
    missing:
      "PREVIEW_INVITATION_INVALID · O convite está ausente ou é inválido. Peça um novo convite de app ao host e abra-o novamente.",
    clientUnavailable:
      "PREVIEW_CLIENT_UNAVAILABLE · Esta versão do Amble não pode salvar o acesso ao app neste dispositivo. Nada foi enviado. Abra este convite no Amble em um computador.",
    uncertain:
      "PREVIEW_PAIRING_FAILED · Não foi possível confirmar a aceitação. Verifique primeiro os apps salvos. Se o app estiver ausente, confirme que o host está online e peça um novo convite. Este link não será tentado novamente automaticamente.",
    diagnostic: "Diagnóstico: {{code}} em {{stage}}.",
  },
  sessions: {
    subtitle: "Suas conversas em projetos e computadores",
    loadFailed: "Não foi possível carregar as sessões",
  },
  legal: {
    licenses: "Licenças de terceiros",
    scope:
      "Avisos dos componentes identificados. Não é um inventário completo das dependências incluídas.",
    loading: "Carregando avisos incluídos…",
    unavailable:
      "LEGAL_NOTICES_UNAVAILABLE: não foi possível ler os avisos incluídos.",
    privacy: "Política de privacidade",
  },
  share: {
    titleProject: "Compartilhar projeto",
    titleApp: "Compartilhar app",
    subtitleProject: "Convide alguém para trabalhar neste projeto.",
    subtitleApp: "Convide alguém para usar um app neste computador.",
    modeViewer: "Visualizador",
    modeDeveloper: "Desenvolvedor",
    loadingApps: "Carregando apps…",
    appsUnreachable:
      "Não foi possível alcançar o host integrado para listar os apps. Confirme que o host aparece como Conectado. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    chooseApp:
      "Escolha o app para os visualizadores no menu Compartilhar app e reabra este formulário.",
    chooseAppHere:
      "Este projeto tem mais de um app. Escolha o que deseja compartilhar.",
    noApp:
      "Este espaço de trabalho não tem nenhum app preparado para compartilhar. Prepare uma prévia de app neste projeto e tente novamente.",
    manage: "Gerenciar dispositivos e apps",
    badgeDeveloper: "Acesso de desenvolvedor",
    badgeApp: "Acesso somente ao app",
    shareAs: "Compartilhar como",
    appPrivate:
      "Eles poderão usar este app. Agentes, arquivos de código, terminais e configurações do computador continuam privados.",
    appUnavailable:
      "Este app não está disponível. Inicie-o ou prepare-o no computador dele e reabra Compartilhar app.",
    nameDeveloper: "Nome do desenvolvedor (obrigatório)",
    nameApp: "Nome da pessoa ou do dispositivo (obrigatório)",
    nameDeveloperA11y: "Nome do desenvolvedor, obrigatório",
    nameAppA11y: "Nome da pessoa ou do dispositivo, obrigatório",
    enableHint: "Digite um nome para habilitar {{action}}",
    placeholderDeveloper: "ex.: Alex",
    placeholderApp: "ex.: celular do Alex",
    hintDeveloper: "Digite o nome de um desenvolvedor para criar um convite.",
    hintApp:
      "Digite o nome de uma pessoa ou dispositivo para criar um convite.",
    lifetimeDeveloper:
      "O convite de desenvolvedor funciona uma vez e expira em 5 minutos.",
    lifetimeApp: "O link de convite funciona uma vez e expira em 5 minutos.",
    streamHeading: "Permitir o uso pelo celular ou navegador",
    streamBody:
      "Um app compartilhado abre no app do Amble. Escolha uma transmissão ao vivo para que o visualizador realmente use o app no próprio dispositivo, de qualquer lugar.",
    viewOnly: "Somente visualizar no Amble",
    streamIncluded:
      "Este convite inclui a transmissão ao vivo para que o visualizador possa interagir com o app.",
    developerScope:
      "Eles poderão trabalhar neste projeto{{project}}, incluindo código, agentes e terminais. Outros projetos e configurações do computador continuam privados.",
    loadingProjects: "Carregando projetos…",
    projectsUnreachable:
      "Não foi possível alcançar o host integrado para listar os projetos. Reconecte-o e reabra esta folha. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    projectUnavailable:
      "Este projeto não está disponível para compartilhamento com desenvolvedores. Reconecte o host integrado e reabra esta folha. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    developerInvitation: "Convite de desenvolvedor",
    developerResultHint:
      "Abra este link no dispositivo do desenvolvedor. Ele funciona uma vez em até cinco minutos.",
    developerLinkLabel: "Link de convite de desenvolvedor",
    copyLink: "Copiar link",
    qrLabel: "Código QR de convite para {{title}}",
    qrCaption: "Escaneie este código no Amble para abrir {{title}}.",
    appLinkLabel: "Link de convite de app",
    createAnother: "Compartilhar outro convite",
    createFirst: "Compartilhar convite",
  },
} satisfies PhoneAuditTree;

const ru = {
  common: {
    continue: "Продолжить",
    tryAgain: "Повторить",
    openSettings: "Открыть настройки",
    downloadAmble: "Скачать Amble",
    leaveInvitation: "Закрыть приглашение",
    goToAmble: "Перейти в Amble",
  },
  welcome: {
    eyebrow: "ПОДКЛЮЧИТЕ РАБОЧЕЕ ПРОСТРАНСТВО",
    hostComputer: "Компьютер-хост",
    hostHint: "Запускает ваши приложения",
    pairedDevice: "Подключённое устройство",
    pairedHint: "Просмотр и управление",
  },
  pairCode: {
    title: "Подключение по шестизначному коду",
    helper:
      "Введите шестизначный код из настроек «Подключить устройство» на хосте. Хост и это устройство должны иметь доступ к ретранслятору Amble.",
    code: "Код подключения",
    nearby: "Ближайшие компьютеры",
    refreshNearby: "Обновить ближайшие компьютеры",
    hostAddress: "Адрес хоста",
    pair: "Подключить",
    pairing: "Подключение...",
    nearbyUnavailable:
      "Поиск поблизости недоступен. Введите адрес сервера вручную.",
    enterCode: "Введите шестизначный код подключения.",
    chooseNearby: "Выберите ближайший сервер или введите его адрес.",
    fullAccessUnavailable:
      "Подключение с полным доступом недоступно в этой сборке.",
  },
  connect: {
    yourComputers: "Ваши компьютеры",
    accountWaitingForSignOut:
      "Amble подключит ваш аккаунт, когда предыдущий выход из аккаунта дойдёт до этого компьютера.",
    yourComputersHint:
      "Найдите компьютеры, на которых выполнен вход в ваш аккаунт.",
    nearbySearch: "Поиск поблизости",
    nearbySearchHint: "Найдите компьютеры в локальной сети.",
    direct: "Прямое подключение",
    waiting: "Ожидание вашего компьютера…",
    offline:
      "Этот компьютер не в сети. Подключите его заново в Amble или выберите другой компьютер ниже. (ONBOARDING_HOST_UNAVAILABLE)",
    retry: "Повторить подключение",
    introDesktop:
      "Проекты могут работать на этом компьютере в настольном приложении. Подключите другой компьютер, чтобы получить доступ к его проектам и приложениям.",
    introDevice:
      "Подключите компьютер, чтобы получать доступ к его проектам и приложениям с этого устройства.",
    later: "Подключиться можно позже в разделе «Проекты».",
    saved: "Сохранённые компьютеры",
    noSaved: "Сохранённых компьютеров пока нет.",
    openAmble:
      "Откройте Amble на компьютере и выберите способ подключения ниже.",
    otherWays: "Другие способы подключения",
    skip: "Или продолжить без подключения",
    continueHere: "Продолжить с этим компьютером",
    saveFailed:
      "Не удалось сохранить выбранный хост. (ONBOARDING_STORAGE_UNAVAILABLE)",
    statusOffline: "Не в сети",
    statusNearby: "Рядом",
    statusConnected: "Подключён",
  },
  project: {
    connectFirst: "Сначала подключите компьютер",
    waiting:
      "Ожидание вашего компьютера. Папки появятся, когда он будет в сети.",
    goBack: "Вернитесь на шаг назад, подключите компьютер и выберите папку.",
    skip: "Продолжить без проекта",
    ready_one: "✓ {{count}} проект готов",
    ready_other: "✓ {{count}} проектов готово",
    openMore: "Другие папки можно открыть позже в списке проектов.",
    addFolder: "Добавить ещё папку",
    chooseAny:
      "Выберите любую папку с кодом. Amble откроет её как проект, к которому можно вернуться.",
    choose: "Выбрать папку",
    ready_few: "✓ {{count}} проекта готово",
    ready_many: "✓ {{count}} проектов готово",
  },
  setupGuide: {
    title: "Руководство по настройке",
    hint: "Подключите устройство, настройте ИИ и продолжите с того места, где остановились.",
    open: "Открыть",
    openLabel: "Открыть руководство по настройке",
    loadFailed:
      "Не удалось загрузить ход настройки. (ONBOARDING_STORAGE_UNAVAILABLE)",
  },
  invite: {
    hostHeading: "Приглашение хоста",
    developerHeading: "Приглашение разработчика",
    appHeading: "Приглашение в приложение",
    teamHeading: "Приглашение в команду",
    linkHeading: "Ссылка-приглашение",
    ownerBody:
      "Примите приглашение, чтобы подключить Amble к этому хосту. Продолжите в браузере, чтобы сразу начать работу, или откройте Amble для полного локального доступа.",
    developerBody:
      "Продолжите в браузере, чтобы принять доступ разработчика к проектам, выбранным владельцем.",
    viewerBody:
      "Примите приглашение, чтобы открыть общее приложение. Чтобы сохранить его, откройте Amble или мобильное приложение Amble. В браузере оно откроется, только если хост запускает это приложение на этом компьютере.",
    teamBody:
      "Примите приглашение, чтобы присоединиться к общим приложениям этой команды. Чтобы сохранить их, откройте Amble или мобильное приложение Amble. В браузере они откроются, только если хост запускает эти приложения на этом компьютере.",
    linkInvalid:
      "RELAY_LINK_INVALID · Ссылка-приглашение отсутствует или недействительна. Попросите у хоста новую ссылку и откройте её снова.",
    teamExpired:
      "TEAM_INVITE_EXPIRED · Срок действия приглашения в команду истёк. Попросите у хоста новое приглашение и откройте его снова.",
    opening: "Открываем Amble…",
    notInstalledMobile:
      "Похоже, Amble не установлен на этом устройстве. Установите приложение Amble или продолжите в браузере.",
    notInstalledDesktop:
      "Похоже, Amble не установлен на этом компьютере. Скачайте его ниже или продолжите в браузере.",
    connectFailed:
      "RELAY_LINK_CONNECT_FAILED · Не удалось принять приглашение. Возможно, срок его действия истёк, оно уже использовано или отозвано. Попросите у хоста новую ссылку.",
    openAmble: "Открыть Amble",
    continueBrowser: "Продолжить в браузере",
    hintMobile:
      "Рекомендуем: установите приложение Amble на телефон или продолжите в браузере.",
    hintDesktop:
      "Рекомендуем: установите Amble, чтобы подключить этот хост и продолжить работу на этом компьютере.",
    hideDownloads: "Скрыть загрузки",
    getAmble: "Получить Amble",
    allDownloads: "Все загрузки и примечания к выпускам",
    acceptTeamBody:
      "Примите приглашение, чтобы сохранить доступ к общим приложениям этой команды. Это не добавляет хост и не даёт доступа к его файлам, терминалам или агентам.",
    acceptAppBody:
      "Примите приглашение, чтобы сохранить доступ к общему приложению. Это не добавляет хост и не даёт доступа к его файлам, терминалам или агентам.",
    accepting: "Принимаем приглашение…",
    saved: "Доступ к приложению сохранён.",
    accept: "Принять приглашение в приложение",
    checkSaved: "Проверить сохранённые приложения",
    missing:
      "PREVIEW_INVITATION_INVALID · Приглашение отсутствует или недействительно. Попросите у хоста новое приглашение в приложение и откройте его снова.",
    clientUnavailable:
      "PREVIEW_CLIENT_UNAVAILABLE · Эта версия Amble не может сохранить доступ к приложению на этом устройстве. Ничего не отправлено. Откройте это приглашение в Amble на компьютере.",
    uncertain:
      "PREVIEW_PAIRING_FAILED · Не удалось подтвердить принятие. Сначала проверьте сохранённые приложения. Если приложения нет, убедитесь, что хост в сети, и попросите новое приглашение. Эта ссылка не будет повторяться автоматически.",
    diagnostic: "Диагностика: {{code}} на этапе {{stage}}.",
  },
  sessions: {
    subtitle: "Ваши беседы во всех проектах и на всех компьютерах",
    loadFailed: "Не удалось загрузить сеансы",
  },
  legal: {
    licenses: "Лицензии третьих сторон",
    scope:
      "Уведомления для выявленных компонентов. Это не полный перечень входящих в пакет зависимостей.",
    loading: "Загрузка встроенных уведомлений…",
    unavailable:
      "LEGAL_NOTICES_UNAVAILABLE: не удалось прочитать встроенные уведомления.",
    privacy: "Политика конфиденциальности",
  },
  share: {
    titleProject: "Поделиться проектом",
    titleApp: "Поделиться приложением",
    subtitleProject: "Пригласите кого-нибудь работать над этим проектом.",
    subtitleApp:
      "Пригласите кого-нибудь пользоваться приложением на этом компьютере.",
    modeViewer: "Зритель",
    modeDeveloper: "Разработчик",
    loadingApps: "Загрузка приложений…",
    appsUnreachable:
      "Не удалось связаться со встроенным хостом, чтобы получить список приложений. Убедитесь, что хост отображается как «Подключён». (PAIR_DEVICE_HOST_UNAVAILABLE)",
    chooseApp:
      "Выберите приложение для зрителей в меню «Поделиться приложением», затем снова откройте эту форму.",
    chooseAppHere:
      "В этом проекте несколько приложений. Выберите, каким поделиться.",
    noApp:
      "В этом рабочем пространстве нет подготовленного приложения для общего доступа. Подготовьте предпросмотр приложения в этом проекте и повторите попытку.",
    manage: "Управление устройствами и приложениями",
    badgeDeveloper: "Доступ разработчика",
    badgeApp: "Доступ только к приложению",
    shareAs: "Поделиться как",
    appPrivate:
      "Они смогут пользоваться этим приложением. Агенты, исходные файлы, терминалы и настройки компьютера останутся закрытыми.",
    appUnavailable:
      "Приложение недоступно. Запустите или подготовьте его на его компьютере и снова откройте «Поделиться приложением».",
    nameDeveloper: "Имя разработчика (обязательно)",
    nameApp: "Имя человека или устройства (обязательно)",
    nameDeveloperA11y: "Имя разработчика, обязательно",
    nameAppA11y: "Имя человека или устройства, обязательно",
    enableHint: "Введите имя, чтобы включить «{{action}}»",
    placeholderDeveloper: "напр., Алекс",
    placeholderApp: "напр., телефон Алекса",
    hintDeveloper: "Введите имя разработчика, чтобы создать приглашение.",
    hintApp: "Введите имя человека или устройства, чтобы создать приглашение.",
    lifetimeDeveloper:
      "Приглашение разработчика действует один раз и истекает через 5 минут.",
    lifetimeApp:
      "Ссылка-приглашение действует один раз и истекает через 5 минут.",
    streamHeading: "Разрешить использовать с телефона или из браузера",
    streamBody:
      "Общее приложение открывается в приложении Amble. Выберите прямую трансляцию, чтобы зритель мог по-настоящему пользоваться им на своём устройстве где угодно.",
    viewOnly: "Только просмотр в Amble",
    streamIncluded:
      "Это приглашение включает прямую трансляцию, чтобы зритель мог взаимодействовать с приложением.",
    developerScope:
      "Они смогут работать над этим проектом{{project}}, включая исходный код, агентов и терминалы. Другие проекты и настройки компьютера останутся закрытыми.",
    loadingProjects: "Загрузка проектов…",
    projectsUnreachable:
      "Не удалось связаться со встроенным хостом, чтобы получить список проектов. Подключите его заново и снова откройте этот экран. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    projectUnavailable:
      "Этот проект недоступен для общего доступа разработчика. Подключите встроенный хост заново и снова откройте этот экран. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    developerInvitation: "Приглашение разработчика",
    developerResultHint:
      "Откройте эту ссылку на устройстве разработчика. Она действует один раз в течение пяти минут.",
    developerLinkLabel: "Ссылка-приглашение для разработчика",
    copyLink: "Копировать ссылку",
    qrLabel: "QR-код приглашения для «{{title}}»",
    qrCaption: "Отсканируйте этот код в Amble, чтобы открыть «{{title}}».",
    appLinkLabel: "Ссылка-приглашение в приложение",
    createAnother: "Поделиться ещё одним приглашением",
    createFirst: "Поделиться приглашением",
  },
} satisfies PhoneAuditTree;

const uk = {
  common: {
    continue: "Продовжити",
    tryAgain: "Спробувати знову",
    openSettings: "Відкрити налаштування",
    downloadAmble: "Завантажити Amble",
    leaveInvitation: "Закрити запрошення",
    goToAmble: "Перейти до Amble",
  },
  welcome: {
    eyebrow: "ПІДКЛЮЧІТЬ РОБОЧИЙ ПРОСТІР",
    hostComputer: "Комп’ютер-хост",
    hostHint: "Запускає ваші застосунки",
    pairedDevice: "Підключений пристрій",
    pairedHint: "Перегляд і керування",
  },
  pairCode: {
    title: "Підключення за шестизначним кодом",
    helper:
      "Введіть шестизначний код із налаштувань «Підключити пристрій» на хості. Хост і цей пристрій мають мати доступ до ретранслятора Amble.",
    code: "Код підключення",
    nearby: "Найближчі комп’ютери",
    refreshNearby: "Оновити найближчі комп’ютери",
    hostAddress: "Адреса хоста",
    pair: "Підключити",
    pairing: "Підключення...",
    nearbyUnavailable:
      "Пошук поблизу недоступний. Введіть адресу сервера вручну.",
    enterCode: "Введіть шестизначний код підключення.",
    chooseNearby: "Виберіть найближчий сервер або введіть його адресу.",
    fullAccessUnavailable:
      "Підключення з повним доступом недоступне в цій збірці.",
  },
  connect: {
    yourComputers: "Ваші комп’ютери",
    accountWaitingForSignOut:
      "Amble підключить ваш обліковий запис, щойно попередній вихід дійде до цього комп’ютера.",
    yourComputersHint:
      "Знайдіть комп’ютери, на яких виконано вхід у ваш обліковий запис.",
    nearbySearch: "Пошук поблизу",
    nearbySearchHint: "Знайдіть комп’ютери у своїй локальній мережі.",
    direct: "Пряме підключення",
    waiting: "Очікування вашого комп’ютера…",
    offline:
      "Цей комп’ютер офлайн. Підключіть його знову в Amble або виберіть інший комп’ютер нижче. (ONBOARDING_HOST_UNAVAILABLE)",
    retry: "Повторити підключення",
    introDesktop:
      "Проєкти можуть працювати на цьому комп’ютері в настільному застосунку. Підключіть інший комп’ютер, щоб отримати доступ до його проєктів і застосунків.",
    introDevice:
      "Підключіть комп’ютер, щоб отримувати доступ до його проєктів і застосунків із цього пристрою.",
    later: "Підключитися можна пізніше в розділі «Проєкти».",
    saved: "Збережені комп’ютери",
    noSaved: "Збережених комп’ютерів поки немає.",
    openAmble:
      "Відкрийте Amble на комп’ютері та виберіть спосіб підключення нижче.",
    otherWays: "Інші способи підключення",
    skip: "Або продовжити без підключення",
    continueHere: "Продовжити з цим комп’ютером",
    saveFailed:
      "Не вдалося зберегти вибраний хост. (ONBOARDING_STORAGE_UNAVAILABLE)",
    statusOffline: "Офлайн",
    statusNearby: "Поруч",
    statusConnected: "Підключено",
  },
  project: {
    connectFirst: "Спочатку підключіть комп’ютер",
    waiting:
      "Очікування вашого комп’ютера. Папки з’являться, коли він буде онлайн.",
    goBack: "Поверніться на крок назад, підключіть комп’ютер і виберіть папку.",
    skip: "Продовжити без проєкту",
    ready_one: "✓ {{count}} проєкт готовий",
    ready_other: "✓ {{count}} проєктів готово",
    openMore: "Інші папки можна відкрити пізніше зі списку проєктів.",
    addFolder: "Додати ще одну папку",
    chooseAny:
      "Виберіть будь-яку папку з кодом. Amble відкриє її як проєкт, до якого можна повернутися.",
    choose: "Вибрати папку",
    ready_few: "✓ {{count}} проєкти готові",
    ready_many: "✓ {{count}} проєктів готово",
  },
  setupGuide: {
    title: "Посібник із налаштування",
    hint: "Підключіть пристрій, налаштуйте ШІ та продовжте з того місця, де зупинилися.",
    open: "Відкрити",
    openLabel: "Відкрити посібник із налаштування",
    loadFailed:
      "Не вдалося завантажити перебіг налаштування. (ONBOARDING_STORAGE_UNAVAILABLE)",
  },
  invite: {
    hostHeading: "Запрошення хоста",
    developerHeading: "Запрошення розробника",
    appHeading: "Запрошення до застосунку",
    teamHeading: "Запрошення до команди",
    linkHeading: "Посилання-запрошення",
    ownerBody:
      "Прийміть запрошення, щоб підключити Amble до цього хоста. Продовжте в браузері, щоб одразу почати, або відкрийте Amble для повного локального доступу.",
    developerBody:
      "Продовжте в браузері, щоб прийняти доступ розробника до проєктів, вибраних власником.",
    viewerBody:
      "Прийміть запрошення, щоб відкрити спільний застосунок. Щоб зберегти його, відкрийте Amble або мобільний застосунок Amble. У браузері він відкриється лише тоді, коли хост запускає цей застосунок на цьому комп’ютері.",
    teamBody:
      "Прийміть запрошення, щоб приєднатися до спільних застосунків цієї команди. Щоб зберегти їх, відкрийте Amble або мобільний застосунок Amble. У браузері вони відкриються лише тоді, коли хост запускає ці застосунки на цьому комп’ютері.",
    linkInvalid:
      "RELAY_LINK_INVALID · Посилання-запрошення відсутнє або недійсне. Попросіть у хоста нове посилання та відкрийте його знову.",
    teamExpired:
      "TEAM_INVITE_EXPIRED · Термін дії запрошення до команди минув. Попросіть у хоста нове запрошення та відкрийте його знову.",
    opening: "Відкриваємо Amble…",
    notInstalledMobile:
      "Схоже, Amble не встановлено на цьому пристрої. Встановіть застосунок Amble або продовжте в браузері.",
    notInstalledDesktop:
      "Схоже, Amble не встановлено на цьому комп’ютері. Завантажте його нижче або продовжте в браузері.",
    connectFailed:
      "RELAY_LINK_CONNECT_FAILED · Не вдалося прийняти запрошення. Можливо, його термін дії минув, воно вже використане або відкликане. Попросіть у хоста нове посилання.",
    openAmble: "Відкрити Amble",
    continueBrowser: "Продовжити в браузері",
    hintMobile:
      "Рекомендуємо: встановіть застосунок Amble на телефон або продовжте в браузері.",
    hintDesktop:
      "Рекомендуємо: встановіть Amble, щоб підключити цей хост і продовжити роботу на цьому комп’ютері.",
    hideDownloads: "Сховати завантаження",
    getAmble: "Отримати Amble",
    allDownloads: "Усі завантаження та примітки до випусків",
    acceptTeamBody:
      "Прийміть запрошення, щоб зберегти доступ до спільних застосунків цієї команди. Це не додає хост й не надає доступу до його файлів, терміналів чи агентів.",
    acceptAppBody:
      "Прийміть запрошення, щоб зберегти доступ до спільного застосунку. Це не додає хост й не надає доступу до його файлів, терміналів чи агентів.",
    accepting: "Приймаємо запрошення…",
    saved: "Доступ до застосунку збережено.",
    accept: "Прийняти запрошення до застосунку",
    checkSaved: "Перевірити збережені застосунки",
    missing:
      "PREVIEW_INVITATION_INVALID · Запрошення відсутнє або недійсне. Попросіть у хоста нове запрошення до застосунку та відкрийте його знову.",
    clientUnavailable:
      "PREVIEW_CLIENT_UNAVAILABLE · Ця версія Amble не може зберегти доступ до застосунку на цьому пристрої. Нічого не надіслано. Відкрийте це запрошення в Amble на комп’ютері.",
    uncertain:
      "PREVIEW_PAIRING_FAILED · Не вдалося підтвердити прийняття. Спершу перевірте збережені застосунки. Якщо застосунку немає, переконайтеся, що хост онлайн, і попросіть нове запрошення. Це посилання не повторюватиметься автоматично.",
    diagnostic: "Діагностика: {{code}} на етапі {{stage}}.",
  },
  sessions: {
    subtitle: "Ваші розмови в усіх проєктах і на всіх комп’ютерах",
    loadFailed: "Не вдалося завантажити сеанси",
  },
  legal: {
    licenses: "Ліцензії третіх сторін",
    scope:
      "Повідомлення для визначених компонентів. Це не повний перелік залежностей, що входять до пакета.",
    loading: "Завантаження вбудованих повідомлень…",
    unavailable:
      "LEGAL_NOTICES_UNAVAILABLE: не вдалося прочитати вбудовані повідомлення.",
    privacy: "Політика конфіденційності",
  },
  share: {
    titleProject: "Поділитися проєктом",
    titleApp: "Поділитися застосунком",
    subtitleProject: "Запросіть когось працювати над цим проєктом.",
    subtitleApp:
      "Запросіть когось користуватися застосунком на цьому комп’ютері.",
    modeViewer: "Глядач",
    modeDeveloper: "Розробник",
    loadingApps: "Завантаження застосунків…",
    appsUnreachable:
      "Не вдалося зв’язатися зі вбудованим хостом, щоб отримати список застосунків. Переконайтеся, що хост показано як «Підключено». (PAIR_DEVICE_HOST_UNAVAILABLE)",
    chooseApp:
      "Виберіть застосунок для глядачів у меню «Поділитися застосунком», а потім знову відкрийте цю форму.",
    chooseAppHere:
      "У цьому проєкті кілька застосунків. Виберіть, яким поділитися.",
    noApp:
      "У цьому робочому просторі немає підготовленого застосунку для спільного доступу. Підготуйте попередній перегляд застосунку в цьому проєкті та спробуйте знову.",
    manage: "Керування пристроями та застосунками",
    badgeDeveloper: "Доступ розробника",
    badgeApp: "Доступ лише до застосунку",
    shareAs: "Поділитися як",
    appPrivate:
      "Вони зможуть користуватися цим застосунком. Агенти, вихідні файли, термінали та налаштування комп’ютера залишаються приватними.",
    appUnavailable:
      "Застосунок недоступний. Запустіть або підготуйте його на його комп’ютері й знову відкрийте «Поділитися застосунком».",
    nameDeveloper: "Ім’я розробника (обов’язково)",
    nameApp: "Ім’я людини або пристрою (обов’язково)",
    nameDeveloperA11y: "Ім’я розробника, обов’язково",
    nameAppA11y: "Ім’я людини або пристрою, обов’язково",
    enableHint: "Введіть ім’я, щоб увімкнути «{{action}}»",
    placeholderDeveloper: "напр., Олекс",
    placeholderApp: "напр., телефон Олекса",
    hintDeveloper: "Введіть ім’я розробника, щоб створити запрошення.",
    hintApp: "Введіть ім’я людини або пристрою, щоб створити запрошення.",
    lifetimeDeveloper:
      "Запрошення розробника діє один раз і спливає через 5 хвилин.",
    lifetimeApp: "Посилання-запрошення діє один раз і спливає через 5 хвилин.",
    streamHeading: "Дозволити користуватися з телефона або браузера",
    streamBody:
      "Спільний застосунок відкривається в застосунку Amble. Виберіть пряму трансляцію, щоб глядач міг справді користуватися ним на своєму пристрої будь-де.",
    viewOnly: "Лише перегляд у Amble",
    streamIncluded:
      "Це запрошення містить пряму трансляцію, щоб глядач міг взаємодіяти із застосунком.",
    developerScope:
      "Вони зможуть працювати над цим проєктом{{project}}, зокрема з вихідним кодом, агентами й терміналами. Інші проєкти та налаштування комп’ютера залишаються приватними.",
    loadingProjects: "Завантаження проєктів…",
    projectsUnreachable:
      "Не вдалося зв’язатися зі вбудованим хостом, щоб отримати список проєктів. Підключіть його знову й відкрийте цей екран ще раз. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    projectUnavailable:
      "Цей проєкт недоступний для спільного доступу розробника. Підключіть вбудований хост знову й відкрийте цей екран ще раз. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    developerInvitation: "Запрошення розробника",
    developerResultHint:
      "Відкрийте це посилання на пристрої розробника. Воно діє один раз протягом п’яти хвилин.",
    developerLinkLabel: "Посилання-запрошення для розробника",
    copyLink: "Копіювати посилання",
    qrLabel: "QR-код запрошення для «{{title}}»",
    qrCaption: "Скануйте цей код у Amble, щоб відкрити «{{title}}».",
    appLinkLabel: "Посилання-запрошення до застосунку",
    createAnother: "Поділитися ще одним запрошенням",
    createFirst: "Поділитися запрошенням",
  },
} satisfies PhoneAuditTree;

const zhCN = {
  common: {
    continue: "继续",
    tryAgain: "重试",
    openSettings: "打开设置",
    downloadAmble: "下载 Amble",
    leaveInvitation: "离开邀请",
    goToAmble: "前往 Amble",
  },
  welcome: {
    eyebrow: "关联你的工作区",
    hostComputer: "主机电脑",
    hostHint: "运行你的应用",
    pairedDevice: "已配对设备",
    pairedHint: "查看和交互",
  },
  pairCode: {
    title: "使用六位数代码配对",
    helper:
      "输入主机“配对设备”设置中显示的六位数代码。主机和此设备都必须能够连接到 Amble 中继。",
    code: "配对代码",
    nearby: "附近的电脑",
    refreshNearby: "刷新附近的电脑",
    hostAddress: "主机地址",
    pair: "配对",
    pairing: "正在配对...",
    nearbyUnavailable: "无法搜索附近设备。请手动输入服务器地址。",
    enterCode: "请输入六位数配对代码。",
    chooseNearby: "请选择附近的服务器或输入其地址。",
    fullAccessUnavailable: "此版本不支持完全访问配对。",
  },
  connect: {
    yourComputers: "你的电脑",
    accountWaitingForSignOut:
      "之前的退出登录请求送达这台电脑后，Amble 会连接你的账户。",
    yourComputersHint: "查找已登录你账户的电脑。",
    nearbySearch: "附近搜索",
    nearbySearchHint: "查找局域网中的电脑。",
    direct: "直接连接",
    waiting: "正在等待你的电脑…",
    offline:
      "此电脑已离线。请在 Amble 中重新连接，或在下方选择其他电脑。(ONBOARDING_HOST_UNAVAILABLE)",
    retry: "重试连接",
    introDesktop:
      "在桌面应用中，项目可以在这台电脑上运行。连接另一台电脑即可访问其项目和应用。",
    introDevice: "连接一台电脑，即可在此设备上访问其项目和应用。",
    later: "你也可以稍后在“项目”中连接。",
    saved: "已保存的电脑",
    noSaved: "还没有已保存的电脑。",
    openAmble: "在电脑上打开 Amble，然后在下方选择连接方式。",
    otherWays: "其他连接方式",
    skip: "或不连接直接继续",
    continueHere: "使用这台电脑继续",
    saveFailed: "无法保存所选主机。(ONBOARDING_STORAGE_UNAVAILABLE)",
    statusOffline: "离线",
    statusNearby: "附近",
    statusConnected: "已连接",
  },
  project: {
    connectFirst: "请先连接你的电脑",
    waiting: "正在等待你的电脑。电脑上线后将显示你的文件夹。",
    goBack: "请返回上一步连接电脑，然后选择要打开的文件夹。",
    skip: "不选择项目继续",
    ready_other: "✓ {{count}} 个项目已就绪",
    openMore: "之后可以在项目列表中打开更多文件夹。",
    addFolder: "添加其他文件夹",
    chooseAny:
      "选择任意包含代码的文件夹。Amble 会将其作为可随时返回的项目打开。",
    choose: "选择文件夹",
  },
  setupGuide: {
    title: "设置指南",
    hint: "连接设备、设置 AI，并从上次中断的地方继续。",
    open: "打开",
    openLabel: "打开设置指南",
    loadFailed: "无法加载设置进度。(ONBOARDING_STORAGE_UNAVAILABLE)",
  },
  invite: {
    hostHeading: "主机邀请",
    developerHeading: "开发者邀请",
    appHeading: "应用邀请",
    teamHeading: "团队邀请",
    linkHeading: "邀请链接",
    ownerBody:
      "接受后即可将 Amble 连接到此主机。可在浏览器中继续以立即使用，或打开 Amble 获得完整的本地访问。",
    developerBody: "请在浏览器中继续，以接受对所有者所选项目的开发者访问权限。",
    viewerBody:
      "接受后即可打开共享应用。请打开 Amble 或 Amble 手机应用来保存它。只有当主机在这台电脑上提供此应用时，浏览器才能打开。",
    teamBody:
      "接受后即可加入此团队的共享应用。请打开 Amble 或 Amble 手机应用来保存。只有当主机在这台电脑上提供这些应用时，浏览器才能打开。",
    linkInvalid:
      "RELAY_LINK_INVALID · 邀请链接缺失或无效。请向主机索取新链接并重新打开。",
    teamExpired:
      "TEAM_INVITE_EXPIRED · 此团队邀请已过期。请向主机索取新邀请并重新打开。",
    opening: "正在打开 Amble…",
    notInstalledMobile:
      "此设备上似乎没有安装 Amble。请安装 Amble 应用，或继续在浏览器中使用。",
    notInstalledDesktop:
      "这台电脑上似乎没有安装 Amble。请在下方下载，或继续在浏览器中使用。",
    connectFailed:
      "RELAY_LINK_CONNECT_FAILED · 无法接受此邀请。它可能已过期、已被使用或已被撤销。请向主机索取新链接。",
    openAmble: "打开 Amble",
    continueBrowser: "在浏览器中继续",
    hintMobile: "推荐：在手机上安装 Amble 应用，或在浏览器中继续。",
    hintDesktop: "推荐：安装 Amble 以连接此主机，并继续在这台电脑上工作。",
    hideDownloads: "隐藏下载",
    getAmble: "获取 Amble",
    allDownloads: "所有下载和发布说明",
    acceptTeamBody:
      "接受后将保存对此团队共享应用的访问权限。这不会添加主机，也不会授予其文件、终端或智能体的访问权限。",
    acceptAppBody:
      "接受后将保存对共享应用的访问权限。这不会添加主机，也不会授予其文件、终端或智能体的访问权限。",
    accepting: "正在接受邀请…",
    saved: "已保存应用访问权限。",
    accept: "接受应用邀请",
    checkSaved: "查看已保存的应用",
    missing:
      "PREVIEW_INVITATION_INVALID · 邀请缺失或无效。请向主机索取新的应用邀请并重新打开。",
    clientUnavailable:
      "PREVIEW_CLIENT_UNAVAILABLE · 此版本的 Amble 无法在此设备上保存应用访问权限。未发送任何内容。请在电脑上的 Amble 中打开此邀请。",
    uncertain:
      "PREVIEW_PAIRING_FAILED · 无法确认是否已接受。请先查看已保存的应用。如果缺少该应用，请确认主机在线并索取新邀请。此链接不会自动重试。",
    diagnostic: "诊断：{{stage}} 阶段出现 {{code}}。",
  },
  sessions: {
    subtitle: "你在各个项目和电脑上的对话",
    loadFailed: "无法加载会话",
  },
  legal: {
    licenses: "第三方许可",
    scope: "已识别组件的声明。这不是打包依赖项的完整清单。",
    loading: "正在加载内置声明…",
    unavailable: "LEGAL_NOTICES_UNAVAILABLE：无法读取内置声明。",
    privacy: "隐私政策",
  },
  share: {
    titleProject: "共享项目",
    titleApp: "共享应用",
    subtitleProject: "邀请他人参与此项目。",
    subtitleApp: "邀请他人使用这台电脑上的应用。",
    modeViewer: "查看者",
    modeDeveloper: "开发者",
    loadingApps: "正在加载应用…",
    appsUnreachable:
      "无法连接内置主机以列出应用。请确认主机显示为“已连接”。(PAIR_DEVICE_HOST_UNAVAILABLE)",
    chooseApp:
      "请在“共享应用”下拉菜单中选择供查看者使用的应用，然后重新打开此表单。",
    chooseAppHere: "此项目有多个应用。请选择要共享的应用。",
    noApp:
      "此工作区没有可共享的已准备应用。请先在此项目中准备应用预览，然后重试。",
    manage: "管理设备和应用",
    badgeDeveloper: "开发者访问权限",
    badgeApp: "仅限应用访问",
    shareAs: "共享身份",
    appPrivate:
      "对方可以使用此应用。智能体、源文件、终端和电脑设置仍保持私有。",
    appUnavailable:
      "此应用不可用。请在其所在电脑上启动或准备它，然后重新打开“共享应用”。",
    nameDeveloper: "开发者名称（必填）",
    nameApp: "人员或设备名称（必填）",
    nameDeveloperA11y: "开发者名称，必填",
    nameAppA11y: "人员或设备名称，必填",
    enableHint: "输入名称以启用“{{action}}”",
    placeholderDeveloper: "例如 Alex",
    placeholderApp: "例如 Alex 的手机",
    hintDeveloper: "请输入开发者名称以创建邀请。",
    hintApp: "请输入人员或设备名称以创建邀请。",
    lifetimeDeveloper: "开发者邀请仅可使用一次，5 分钟后过期。",
    lifetimeApp: "邀请链接仅可使用一次，5 分钟后过期。",
    streamHeading: "让对方通过手机或浏览器使用",
    streamBody:
      "共享的应用会在 Amble 应用中打开。选择实时流，查看者即可在自己的设备上随时随地实际使用它。",
    viewOnly: "仅在 Amble 中查看",
    streamIncluded: "此邀请包含实时流，查看者可以与应用交互。",
    developerScope:
      "对方可以参与此项目{{project}}，包括源代码、智能体和终端。其他项目和电脑设置仍保持私有。",
    loadingProjects: "正在加载项目…",
    projectsUnreachable:
      "无法连接内置主机以列出项目。请重新连接，然后重新打开此面板。(PAIR_DEVICE_HOST_UNAVAILABLE)",
    projectUnavailable:
      "此项目无法用于开发者共享。请重新连接内置主机，然后重新打开此面板。(PAIR_DEVICE_HOST_UNAVAILABLE)",
    developerInvitation: "开发者邀请",
    developerResultHint:
      "请在开发者的设备上打开此链接。它在五分钟内仅可使用一次。",
    developerLinkLabel: "开发者邀请链接",
    copyLink: "复制链接",
    qrLabel: "{{title}} 的邀请二维码",
    qrCaption: "在 Amble 中扫描此二维码即可打开 {{title}}。",
    appLinkLabel: "应用邀请链接",
    createAnother: "共享另一个邀请",
    createFirst: "共享邀请",
  },
} satisfies PhoneAuditTree;

const ar = {
  common: {
    continue: "متابعة",
    tryAgain: "حاول مرة أخرى",
    openSettings: "فتح الإعدادات",
    downloadAmble: "تنزيل Amble",
    leaveInvitation: "مغادرة الدعوة",
    goToAmble: "الانتقال إلى Amble",
  },
  welcome: {
    eyebrow: "اربط مساحة عملك",
    hostComputer: "الكمبيوتر المضيف",
    hostHint: "يشغّل تطبيقاتك",
    pairedDevice: "الجهاز المقترن",
    pairedHint: "عرض وتفاعل",
  },
  pairCode: {
    title: "الاقتران برمز من ستة أرقام",
    helper:
      "أدخل الرمز المكوّن من ستة أرقام المعروض في إعدادات اقتران الجهاز على المضيف. يجب أن يتمكن المضيف وهذا الجهاز من الوصول إلى مرحّل Amble.",
    code: "رمز الاقتران",
    nearby: "أجهزة كمبيوتر قريبة",
    refreshNearby: "تحديث أجهزة الكمبيوتر القريبة",
    hostAddress: "عنوان المضيف",
    pair: "اقتران",
    pairing: "جارٍ الاقتران...",
    nearbyUnavailable:
      "البحث عن الأجهزة القريبة غير متاح. أدخل عنوان الخادم يدويًا.",
    enterCode: "أدخل رمز الاقتران المكوّن من ستة أرقام.",
    chooseNearby: "اختر خادمًا قريبًا أو أدخل عنوانه.",
    fullAccessUnavailable: "الاقتران بالوصول الكامل غير متاح في هذا الإصدار.",
  },
  connect: {
    yourComputers: "أجهزة الكمبيوتر الخاصة بك",
    accountWaitingForSignOut:
      "سيربط Amble حسابك عندما يصل تسجيل الخروج السابق إلى هذا الكمبيوتر.",
    yourComputersHint: "ابحث عن أجهزة الكمبيوتر المسجّلة الدخول إلى حسابك.",
    nearbySearch: "البحث عن الأجهزة القريبة",
    nearbySearchHint: "ابحث عن أجهزة الكمبيوتر على شبكتك المحلية.",
    direct: "اتصال مباشر",
    waiting: "في انتظار الكمبيوتر…",
    offline:
      "هذا الكمبيوتر غير متصل. أعد توصيله في Amble أو اختر كمبيوترًا آخر أدناه. (ONBOARDING_HOST_UNAVAILABLE)",
    retry: "إعادة محاولة الاتصال",
    introDesktop:
      "يمكن تشغيل المشاريع على هذا الكمبيوتر في تطبيق سطح المكتب. وصّل كمبيوترًا آخر للوصول إلى مشاريعه وتطبيقاته.",
    introDevice: "وصّل كمبيوترًا للوصول إلى مشاريعه وتطبيقاته من هذا الجهاز.",
    later: "يمكنك الاتصال لاحقًا من المشاريع.",
    saved: "أجهزة الكمبيوتر المحفوظة",
    noSaved: "لا توجد أجهزة كمبيوتر محفوظة بعد.",
    openAmble: "افتح Amble على الكمبيوتر، ثم اختر طريقة الاتصال أدناه.",
    otherWays: "طرق أخرى للاتصال",
    skip: "أو المتابعة دون اتصال",
    continueHere: "المتابعة بهذا الكمبيوتر",
    saveFailed: "تعذّر حفظ المضيف المحدد. (ONBOARDING_STORAGE_UNAVAILABLE)",
    statusOffline: "غير متصل",
    statusNearby: "قريب",
    statusConnected: "متصل",
  },
  project: {
    connectFirst: "وصّل الكمبيوتر أولًا",
    waiting: "في انتظار الكمبيوتر. ستظهر مجلداتك عندما يصبح متصلًا.",
    goBack: "ارجع خطوة واحدة ووصّل الكمبيوتر، ثم اختر مجلدًا لفتحه.",
    skip: "المتابعة دون مشروع",
    ready_one: "✓ مشروع واحد جاهز",
    ready_other: "✓ {{count}} مشروع جاهز",
    openMore: "يمكنك فتح مجلدات أخرى لاحقًا من قائمة المشاريع.",
    addFolder: "إضافة مجلد آخر",
    chooseAny:
      "اختر أي مجلد يحتوي على كود. يفتحه Amble كمشروع يمكنك العودة إليه.",
    choose: "اختيار مجلد",
    ready_zero: "✓ لا توجد مشاريع جاهزة",
    ready_two: "✓ مشروعان جاهزان",
    ready_few: "✓ {{count}} مشاريع جاهزة",
    ready_many: "✓ {{count}} مشروعًا جاهزًا",
  },
  setupGuide: {
    title: "دليل الإعداد",
    hint: "وصّل جهازًا، وأعدّ الذكاء الاصطناعي، وتابع من حيث توقفت.",
    open: "فتح",
    openLabel: "فتح دليل الإعداد",
    loadFailed: "تعذّر تحميل تقدم الإعداد. (ONBOARDING_STORAGE_UNAVAILABLE)",
  },
  invite: {
    hostHeading: "دعوة مضيف",
    developerHeading: "دعوة مطوّر",
    appHeading: "دعوة إلى التطبيق",
    teamHeading: "دعوة فريق",
    linkHeading: "رابط الدعوة",
    ownerBody:
      "اقبل الدعوة لربط Amble بهذا المضيف. تابع في المتصفح لاستخدام Amble فورًا، أو افتح Amble للحصول على وصول محلي كامل.",
    developerBody:
      "تابع في المتصفح لقبول وصول المطوّر إلى المشاريع التي اختارها المالك.",
    viewerBody:
      "اقبل الدعوة لفتح التطبيق المشترك. افتح Amble أو تطبيق Amble للجوال لحفظه. لا يمكن للمتصفح فتحه إلا عندما يقدّم المضيف هذا التطبيق على هذا الكمبيوتر.",
    teamBody:
      "اقبل الدعوة للانضمام إلى التطبيقات المشتركة لهذا الفريق. افتح Amble أو تطبيق Amble للجوال لحفظها. لا يمكن للمتصفح فتحها إلا عندما يقدّم المضيف هذه التطبيقات على هذا الكمبيوتر.",
    linkInvalid:
      "RELAY_LINK_INVALID · رابط الدعوة مفقود أو غير صالح. اطلب رابطًا جديدًا من المضيف وافتحه مجددًا.",
    teamExpired:
      "TEAM_INVITE_EXPIRED · انتهت صلاحية دعوة الفريق هذه. اطلب دعوة جديدة من المضيف وافتحها مجددًا.",
    opening: "جارٍ فتح Amble…",
    notInstalledMobile:
      "يبدو أن Amble غير مثبّت على هذا الجهاز. ثبّت تطبيق Amble أو تابع في المتصفح.",
    notInstalledDesktop:
      "يبدو أن Amble غير مثبّت على هذا الكمبيوتر. نزّله أدناه أو تابع في المتصفح.",
    connectFailed:
      "RELAY_LINK_CONNECT_FAILED · تعذّر قبول هذه الدعوة. ربما انتهت صلاحيتها أو استُخدمت من قبل أو أُلغيت. اطلب رابطًا جديدًا من المضيف.",
    openAmble: "فتح Amble",
    continueBrowser: "المتابعة في المتصفح",
    hintMobile: "موصى به: ثبّت تطبيق Amble على هاتفك أو تابع في المتصفح.",
    hintDesktop:
      "موصى به: ثبّت Amble لربط هذا المضيف ومتابعة العمل على هذا الكمبيوتر.",
    hideDownloads: "إخفاء التنزيلات",
    getAmble: "احصل على Amble",
    allDownloads: "جميع التنزيلات وملاحظات الإصدار",
    acceptTeamBody:
      "اقبل الدعوة لحفظ الوصول إلى التطبيقات المشتركة لهذا الفريق. لا يضيف ذلك مضيفًا ولا يمنح وصولًا إلى ملفاته أو أطرافه الطرفية أو وكلائه.",
    acceptAppBody:
      "اقبل الدعوة لحفظ الوصول إلى التطبيق المشترك. لا يضيف ذلك مضيفًا ولا يمنح وصولًا إلى ملفاته أو أطرافه الطرفية أو وكلائه.",
    accepting: "جارٍ قبول الدعوة…",
    saved: "تم حفظ الوصول إلى التطبيق.",
    accept: "قبول دعوة التطبيق",
    checkSaved: "التحقق من التطبيقات المحفوظة",
    missing:
      "PREVIEW_INVITATION_INVALID · الدعوة مفقودة أو غير صالحة. اطلب دعوة تطبيق جديدة من المضيف وافتحها مجددًا.",
    clientUnavailable:
      "PREVIEW_CLIENT_UNAVAILABLE · لا يمكن لهذا الإصدار من Amble حفظ الوصول إلى التطبيق على هذا الجهاز. لم يُرسل شيء. افتح هذه الدعوة في Amble على كمبيوتر.",
    uncertain:
      "PREVIEW_PAIRING_FAILED · تعذّر تأكيد القبول. تحقق أولًا من التطبيقات المحفوظة. إذا كان التطبيق مفقودًا، فتأكد من اتصال المضيف واطلب دعوة جديدة. لن تتم إعادة محاولة هذا الرابط تلقائيًا.",
    diagnostic: "التشخيص: {{code}} عند {{stage}}.",
  },
  sessions: {
    subtitle: "محادثاتك عبر المشاريع وأجهزة الكمبيوتر",
    loadFailed: "تعذّر تحميل الجلسات",
  },
  legal: {
    licenses: "تراخيص الجهات الخارجية",
    scope:
      "إشعارات للمكوّنات المحددة. هذه ليست قائمة كاملة بالاعتمادات المضمّنة.",
    loading: "جارٍ تحميل الإشعارات المضمّنة…",
    unavailable: "LEGAL_NOTICES_UNAVAILABLE: تعذّرت قراءة الإشعارات المضمّنة.",
    privacy: "سياسة الخصوصية",
  },
  share: {
    titleProject: "مشاركة المشروع",
    titleApp: "مشاركة التطبيق",
    subtitleProject: "ادعُ شخصًا للعمل على هذا المشروع.",
    subtitleApp: "ادعُ شخصًا لاستخدام تطبيق على هذا الكمبيوتر.",
    modeViewer: "مشاهد",
    modeDeveloper: "مطوّر",
    loadingApps: "جارٍ تحميل التطبيقات…",
    appsUnreachable:
      "تعذّر الوصول إلى المضيف المدمج لعرض التطبيقات. تأكد من أن المضيف يظهر كمتصل. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    chooseApp:
      "اختر التطبيق للمشاهدين من قائمة مشاركة التطبيق، ثم أعد فتح هذا النموذج.",
    chooseAppHere:
      "يحتوي هذا المشروع على أكثر من تطبيق. اختر التطبيق الذي تريد مشاركته.",
    noApp:
      "لا يحتوي مساحة العمل هذه على تطبيق جاهز للمشاركة. جهّز معاينة تطبيق في هذا المشروع ثم حاول مرة أخرى.",
    manage: "إدارة الأجهزة والتطبيقات",
    badgeDeveloper: "وصول المطوّر",
    badgeApp: "وصول إلى التطبيق فقط",
    shareAs: "المشاركة بصفة",
    appPrivate:
      "يمكنهم استخدام هذا التطبيق. تظل الوكلاء وملفات المصدر والأطراف الطرفية وإعدادات الكمبيوتر خاصة.",
    appUnavailable:
      "هذا التطبيق غير متاح. شغّله أو جهّزه على كمبيوتره، ثم أعد فتح مشاركة التطبيق.",
    nameDeveloper: "اسم المطوّر (مطلوب)",
    nameApp: "اسم الشخص أو الجهاز (مطلوب)",
    nameDeveloperA11y: "اسم المطوّر، مطلوب",
    nameAppA11y: "اسم الشخص أو الجهاز، مطلوب",
    enableHint: "أدخل اسمًا لتفعيل {{action}}",
    placeholderDeveloper: "مثل: أليكس",
    placeholderApp: "مثل: هاتف أليكس",
    hintDeveloper: "أدخل اسم مطوّر لإنشاء دعوة.",
    hintApp: "أدخل اسم شخص أو جهاز لإنشاء دعوة.",
    lifetimeDeveloper:
      "دعوة المطوّر تعمل مرة واحدة وتنتهي صلاحيتها بعد 5 دقائق.",
    lifetimeApp: "رابط الدعوة يعمل مرة واحدة وتنتهي صلاحيته بعد 5 دقائق.",
    streamHeading: "اسمح لهم باستخدامه من هاتف أو متصفح",
    streamBody:
      "يُفتح التطبيق المشترك في تطبيق Amble. اختر بثًا مباشرًا ليتمكن المشاهد فعليًا من استخدامه على جهازه الخاص من أي مكان.",
    viewOnly: "عرض فقط في Amble",
    streamIncluded:
      "تتضمن هذه الدعوة البث المباشر ليتمكن المشاهد من التفاعل مع التطبيق.",
    developerScope:
      "يمكنهم العمل على هذا المشروع{{project}}، بما في ذلك الشيفرة المصدرية والوكلاء والأطراف الطرفية. تظل المشاريع الأخرى وإعدادات الكمبيوتر خاصة.",
    loadingProjects: "جارٍ تحميل المشاريع…",
    projectsUnreachable:
      "تعذّر الوصول إلى المضيف المدمج لعرض المشاريع. أعد توصيله ثم أعد فتح هذه الورقة. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    projectUnavailable:
      "هذا المشروع غير متاح لمشاركة المطوّرين. أعد توصيل المضيف المدمج ثم أعد فتح هذه الورقة. (PAIR_DEVICE_HOST_UNAVAILABLE)",
    developerInvitation: "دعوة المطوّر",
    developerResultHint:
      "افتح هذا الرابط على جهاز المطوّر. يعمل مرة واحدة خلال خمس دقائق.",
    developerLinkLabel: "رابط دعوة المطوّر",
    copyLink: "نسخ الرابط",
    qrLabel: "رمز QR للدعوة إلى {{title}}",
    qrCaption: "امسح هذا الرمز في Amble لفتح {{title}}.",
    appLinkLabel: "رابط دعوة التطبيق",
    createAnother: "مشاركة دعوة أخرى",
    createFirst: "مشاركة الدعوة",
  },
} satisfies PhoneAuditTree;

export const phoneAuditResources = {
  en: en,
  es: es,
  fr: fr,
  ja: ja,
  ko: ko,
  "pt-BR": ptBR,
  ru: ru,
  uk: uk,
  "zh-CN": zhCN,
  ar: ar,
  de: {
    common: {
      continue: "Weiter",
      tryAgain: "Erneut versuchen",
      openSettings: "Einstellungen öffnen",
      downloadAmble: "Herunterladen Amble",
      leaveInvitation: "Einladung hinterlassen",
      goToAmble: "Gehe zu Amble",
    },
    welcome: {
      eyebrow: "VERBINDEN SIE IHREN ARBEITSBEREICH",
      hostComputer: "Host-Computer",
      hostHint: "Führt Ihre Apps aus",
      pairedDevice: "Gekoppeltes Gerät",
      pairedHint: "Ansehen und interagieren",
    },
    pairCode: {
      title: "Mit sechsstelligem Code koppeln",
      helper:
        "Geben Sie den sechsstelligen Code ein, der in den Pair Device-Einstellungen des Hosts angezeigt wird. Der Host und dieses Gerät müssen das Amble-Relay erreichen können.",
      code: "Pairing-Code",
      nearby: "Computer in der Nähe",
      refreshNearby: "Aktualisieren Sie Computer in der Nähe",
      hostAddress: "Hostadresse",
      pair: "Paar",
      pairing: "Paarung...",
      nearbyUnavailable:
        "Die Suche in der Nähe ist nicht verfügbar. Geben Sie die Serveradresse manuell ein.",
      enterCode: "Geben Sie den sechsstelligen Pairing-Code ein.",
      chooseNearby:
        "Wählen Sie einen Server in der Nähe oder geben Sie dessen Adresse ein.",
      fullAccessUnavailable:
        "Die Kopplung mit Vollzugriff ist in diesem Build nicht verfügbar.",
    },
    connect: {
      yourComputers: "Ihre Computer",
      accountWaitingForSignOut:
        "Amble verbindet Ihr Konto, sobald die frühere Abmeldung diesen Computer erreicht.",
      yourComputersHint:
        "Suchen Sie nach Computern, die bei Ihrem Konto angemeldet sind.",
      nearbySearch: "Suche in der Nähe",
      nearbySearchHint: "Finden Sie Computer in Ihrem lokalen Netzwerk.",
      direct: "Direkte Verbindung",
      waiting: "Warten auf Ihren Computer…",
      offline:
        "Dieser Computer ist offline. Schließen Sie es erneut unter Amble an oder wählen Sie unten einen anderen Computer aus. (ONBOARDING_HOST_UNAVAILABLE)",
      retry: "Verbindung erneut versuchen",
      introDesktop:
        "Projekte können auf diesem Computer in der Desktop-App ausgeführt werden. Schließen Sie einen anderen Computer an, um auf dessen Projekte und Apps zuzugreifen.",
      introDevice:
        "Schließen Sie einen Computer an, um von diesem Gerät aus auf seine Projekte und Apps zuzugreifen.",
      later: "Sie können später über Projekte eine Verbindung herstellen.",
      saved: "Gespeicherte Computer",
      noSaved: "Noch keine gespeicherten Computer.",
      openAmble:
        "Öffnen Sie Amble auf Ihrem Computer und wählen Sie dann unten eine Verbindungsmethode aus.",
      otherWays: "Andere Möglichkeiten zur Verbindung",
      skip: "Oder fahren Sie fort, ohne eine Verbindung herzustellen",
      continueHere: "Fahren Sie mit diesem Computer fort",
      saveFailed:
        "Der ausgewählte Host konnte nicht gespeichert werden. (ONBOARDING_STORAGE_UNAVAILABLE)",
      statusOffline: "Offline",
      statusNearby: "Nahe",
      statusConnected: "Verbunden",
    },
    project: {
      connectFirst: "Schließen Sie zuerst Ihren Computer an",
      waiting:
        "Warten auf Ihren Computer. Ihre Ordner werden angezeigt, sobald sie online sind.",
      goBack:
        "Gehen Sie einen Schritt zurück, schließen Sie Ihren Computer an und wählen Sie dann einen Ordner zum Öffnen aus.",
      skip: "Ohne Projekt weitermachen",
      ready_one: "✓ {{count}} Projekt bereit",
      ready_other: "✓ {{count}} Projekte bereit",
      openMore:
        "Sie können später über die Projektliste weitere Ordner öffnen.",
      addFolder: "Fügen Sie einen weiteren Ordner hinzu",
      chooseAny:
        "Wählen Sie einen beliebigen Ordner mit Code. Amble öffnet es als Projekt, zu dem Sie zurückkehren können.",
      choose: "Wählen Sie einen Ordner",
    },
    setupGuide: {
      title: "Einrichtungsanleitung",
      hint: "Schließen Sie ein Gerät an, richten Sie Ihre KI ein und machen Sie dort weiter, wo Sie aufgehört haben.",
      open: "Öffnen",
      openLabel: "Öffnen Sie die Einrichtungsanleitung",
      loadFailed:
        "Der Setup-Fortschritt konnte nicht geladen werden. (ONBOARDING_STORAGE_UNAVAILABLE)",
    },
    invite: {
      hostHeading: "Einladung des Gastgebers",
      developerHeading: "Entwicklereinladung",
      appHeading: "App-Einladung",
      teamHeading: "Teameinladung",
      linkHeading: "Einladungslink",
      ownerBody:
        "Akzeptieren Sie, um Amble mit diesem Host zu verbinden. Fahren Sie im Browser fort, um Amble sofort zu verwenden, oder öffnen Sie Amble für vollständigen lokalen Zugriff.",
      developerBody:
        "Fahren Sie im Browser fort, um Entwicklerzugriff auf die vom Eigentümer ausgewählten Projekte zu akzeptieren.",
      viewerBody:
        "Akzeptieren Sie, um die freigegebene App zu öffnen. Öffnen Sie Amble oder die mobile App Amble, um es zu speichern. Der Browser kann sie nur öffnen, wenn der Host diese App auf diesem Computer bereitstellt.",
      teamBody:
        "Akzeptieren Sie die Teilnahme an den freigegebenen Apps dieses Teams. Öffnen Sie Amble oder die mobile App Amble, um sie zu speichern. Der Browser kann sie nur öffnen, wenn der Host diese Apps auf diesem Computer bereitstellt.",
      linkInvalid:
        "RELAY_LINK_INVALID · Dieser Einladungslink fehlt oder ist ungültig. Bitten Sie den Host um einen neuen Link und öffnen Sie ihn erneut.",
      teamExpired:
        "TEAM_INVITE_EXPIRED · Diese Teameinladung ist abgelaufen. Bitten Sie den Gastgeber um eine neue Einladung und öffnen Sie diese erneut.",
      opening: "Eröffnung Amble…",
      notInstalledMobile:
        "Amble scheint auf diesem Gerät nicht installiert zu sein. Installieren Sie die Amble-App oder fahren Sie in Ihrem Browser fort.",
      notInstalledDesktop:
        "Amble scheint auf diesem Computer nicht installiert zu sein. Laden Sie es unten herunter oder fahren Sie in Ihrem Browser fort.",
      connectFailed:
        "RELAY_LINK_CONNECT_FAILED · Diese Einladung konnte nicht angenommen werden. Möglicherweise ist es abgelaufen, wurde bereits verwendet oder wurde widerrufen. Bitten Sie den Gastgeber um einen neuen Link.",
      openAmble: "Öffnen Sie Amble",
      continueBrowser: "Weiter im Browser",
      hintMobile:
        "Empfohlen: Installieren Sie die Amble-App für Ihr Telefon oder fahren Sie im Browser fort.",
      hintDesktop:
        "Empfohlen: Installieren Sie Amble, um diesen Host zu verbinden und auf diesem Computer weiterzuarbeiten.",
      hideDownloads: "Downloads ausblenden",
      getAmble: "Holen Sie sich Amble",
      allDownloads: "Alle Downloads und Versionshinweise",
      acceptTeamBody:
        "Akzeptieren Sie, um den Zugriff auf die freigegebenen Apps dieses Teams zu speichern. Dadurch wird kein Host hinzugefügt oder Zugriff auf seine Dateien, Terminals oder Agenten gewährt.",
      acceptAppBody:
        "Akzeptieren Sie, um den Zugriff auf die freigegebene App zu speichern. Dadurch wird kein Host hinzugefügt oder Zugriff auf seine Dateien, Terminals oder Agenten gewährt.",
      accepting: "Einladung annehmen…",
      saved: "App-Zugriff gespeichert.",
      accept: "App-Einladung annehmen",
      checkSaved: "Überprüfen Sie gespeicherte Apps",
      missing:
        "PREVIEW_INVITATION_INVALID · Diese Einladung fehlt oder ist ungültig. Bitten Sie den Gastgeber um eine neue App-Einladung und öffnen Sie diese erneut.",
      clientUnavailable:
        "PREVIEW_CLIENT_UNAVAILABLE · Diese Version von Amble kann den App-Zugriff auf diesem Gerät nicht speichern. Es wurde nichts gesendet. Öffnen Sie diese Einladung in Amble auf einem Computer.",
      uncertain:
        "PREVIEW_PAIRING_FAILED · Die Annahme konnte nicht bestätigt werden. Überprüfen Sie zuerst gespeicherte Apps. Wenn die App fehlt, überprüfen Sie, ob der Gastgeber online ist, und fordern Sie eine neue Einladung an. Dieser Link wird nicht automatisch wiederholt.",
      diagnostic: "Diagnose: {{code}} bei {{stage}}.",
    },
    sessions: {
      subtitle: "Ihre Gespräche über Projekte und Computer hinweg",
      loadFailed: "Sitzungen können nicht geladen werden",
    },
    legal: {
      licenses: "Lizenzen von Drittanbietern",
      scope:
        "Hinweise zu identifizierten Komponenten. Dies ist keine vollständige Bestandsaufnahme der gepackten Abhängigkeiten.",
      loading: "Gebündelte Mitteilungen werden geladen…",
      unavailable:
        "LEGAL_NOTICES_UNAVAILABLE: Gebündelte Mitteilungen konnten nicht gelesen werden.",
      privacy: "Datenschutzrichtlinie",
    },
    share: {
      titleProject: "Projekt teilen",
      titleApp: "App teilen",
      subtitleProject: "Laden Sie jemanden ein, an diesem Projekt zu arbeiten.",
      subtitleApp:
        "Laden Sie jemanden ein, eine App auf diesem Computer zu verwenden.",
      modeViewer: "Zuschauer",
      modeDeveloper: "Entwickler",
      loadingApps: "Apps werden geladen…",
      appsUnreachable:
        "Der integrierte Host zum Auflisten von Apps konnte nicht erreicht werden. Stellen Sie sicher, dass der Host „Verbunden“ anzeigt. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      chooseApp:
        "Wählen Sie im Drop-down-Menü „App teilen“ die App für Zuschauer aus und öffnen Sie dann dieses Formular erneut.",
      chooseAppHere:
        "Dieses Projekt hat mehr als eine App. Wählen Sie diejenige aus, die Sie teilen möchten.",
      noApp:
        "Dieser Arbeitsbereich verfügt über keine vorbereitete App zum Teilen. Bereiten Sie in diesem Projekt eine App-Vorschau vor und versuchen Sie es dann erneut.",
      manage: "Verwalten Sie Geräte und Apps",
      badgeDeveloper: "Entwicklerzugriff",
      badgeApp: "Nur-App-Zugriff",
      shareAs: "Teilen als",
      appPrivate:
        "Sie können diese App nutzen. Agenten, Quelldateien, Terminals und Computereinstellungen bleiben privat.",
      appUnavailable:
        "Diese App ist nicht verfügbar. Starten oder bereiten Sie es auf dem Computer vor und öffnen Sie dann die Share-App erneut.",
      nameDeveloper: "Nennen Sie den Entwickler (erforderlich)",
      nameApp: "Benennen Sie die Person oder das Gerät (erforderlich)",
      nameDeveloperA11y: "Name des Entwicklers, erforderlich",
      nameAppA11y: "Personen- oder Gerätename, erforderlich",
      enableHint: "Geben Sie einen Namen ein, um {{action}} zu aktivieren.",
      placeholderDeveloper: "z.B. Alex",
      placeholderApp: "z.B. Alex‘ Telefon",
      hintDeveloper:
        "Geben Sie einen Entwicklernamen ein, um eine Einladung zu erstellen.",
      hintApp:
        "Geben Sie einen Personen- oder Gerätenamen ein, um eine Einladung zu erstellen.",
      lifetimeDeveloper:
        "Die Entwicklereinladung funktioniert einmal und läuft in 5 Minuten ab.",
      lifetimeApp:
        "Der Einladungslink funktioniert einmal und läuft in 5 Minuten ab.",
      streamHeading:
        "Lassen Sie sie es über ein Telefon oder einen Browser verwenden",
      streamBody:
        "Eine freigegebene App wird in der Amble-App geöffnet. Wählen Sie einen Live-Stream, damit der Zuschauer ihn tatsächlich überall auf seinem eigenen Gerät nutzen kann.",
      viewOnly: "Nur anzeigen in Amble",
      streamIncluded:
        "Diese Einladung beinhaltet den Livestream, sodass der Zuschauer mit der App interagieren kann.",
      developerScope:
        "Sie können an diesem Projekt{{project}} arbeiten, einschließlich Quelle, Agenten und Terminals. Andere Projekte und Computereinstellungen bleiben privat.",
      loadingProjects: "Projekte werden geladen …",
      projectsUnreachable:
        "Der integrierte Host zum Auflisten von Projekten konnte nicht erreicht werden. Schließen Sie es erneut an und öffnen Sie dann dieses Blatt erneut. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      projectUnavailable:
        "Dieses Projekt ist für die Entwicklerfreigabe nicht verfügbar. Schließen Sie den integrierten Host erneut an und öffnen Sie dann dieses Blatt erneut. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      developerInvitation: "Entwicklereinladung",
      developerResultHint:
        "Öffnen Sie diesen Link auf dem Gerät des Entwicklers. Es funktioniert einmal innerhalb von fünf Minuten.",
      developerLinkLabel: "Link zur Entwicklereinladung",
      copyLink: "Link kopieren",
      qrLabel: "Einladungscode QR für {{title}}",
      qrCaption: "Scannen Sie diesen Code in Amble, um {{title}} zu öffnen.",
      appLinkLabel: "Link zur App-Einladung",
      createAnother: "Teilen Sie eine weitere Einladung",
      createFirst: "Einladung teilen",
    },
  },
  id: {
    common: {
      continue: "Lanjutkan",
      tryAgain: "Coba lagi",
      openSettings: "Buka Pengaturan",
      downloadAmble: "Unduh Amble",
      leaveInvitation: "Tinggalkan undangan",
      goToAmble: "Pergi ke Amble",
    },
    welcome: {
      eyebrow: "HUBUNGKAN RUANG KERJA ANDA",
      hostComputer: "Komputer tuan rumah",
      hostHint: "Jalankan aplikasi Anda",
      pairedDevice: "Perangkat berpasangan",
      pairedHint: "Lihat dan berinteraksi",
    },
    pairCode: {
      title: "Sandingkan dengan kode enam digit",
      helper:
        "Masukkan kode enam digit yang ditampilkan di pengaturan Pasangkan Perangkat host. Host dan perangkat ini harus dapat mencapai relai Amble.",
      code: "Kode berpasangan",
      nearby: "Komputer terdekat",
      refreshNearby: "Segarkan komputer terdekat",
      hostAddress: "Alamat tuan rumah",
      pair: "Pasangan",
      pairing: "Memasangkan...",
      nearbyUnavailable:
        "Pencarian terdekat tidak tersedia. Masukkan alamat server secara manual.",
      enterCode: "Masukkan kode penyandingan enam digit.",
      chooseNearby: "Pilih server terdekat atau masukkan alamatnya.",
      fullAccessUnavailable:
        "Pemasangan Akses Penuh tidak tersedia di build ini.",
    },
    connect: {
      yourComputers: "Komputer Anda",
      accountWaitingForSignOut:
        "Amble akan menghubungkan akun Anda setelah logout sebelumnya mencapai komputer ini.",
      yourComputersHint: "Temukan komputer yang masuk ke akun Anda.",
      nearbySearch: "Pencarian Terdekat",
      nearbySearchHint: "Temukan komputer di jaringan lokal Anda.",
      direct: "Koneksi langsung",
      waiting: "Menunggu komputer Anda…",
      offline:
        "Komputer ini sedang offline. Hubungkan kembali di Amble, atau pilih komputer lain di bawah. (ONBOARDING_HOST_UNAVAILABLE)",
      retry: "Coba lagi koneksi",
      introDesktop:
        "Proyek dapat dijalankan di komputer ini di aplikasi desktop. Hubungkan komputer lain untuk mengakses proyek dan aplikasinya.",
      introDevice:
        "Hubungkan komputer untuk mengakses proyek dan aplikasinya dari perangkat ini.",
      later: "Anda dapat terhubung nanti dari Projects.",
      saved: "Komputer yang disimpan",
      noSaved: "Belum ada komputer yang disimpan.",
      openAmble:
        "Buka Amble di komputer Anda, lalu pilih cara untuk terhubung di bawah.",
      otherWays: "Cara lain untuk terhubung",
      skip: "Atau lanjutkan tanpa menghubungkan",
      continueHere: "Lanjutkan dengan komputer ini",
      saveFailed:
        "Tidak dapat menyimpan host yang dipilih. (ONBOARDING_STORAGE_UNAVAILABLE)",
      statusOffline: "Luring",
      statusNearby: "Di dekat sini",
      statusConnected: "Terhubung",
    },
    project: {
      connectFirst: "Hubungkan komputer Anda terlebih dahulu",
      waiting:
        "Menunggu komputer Anda. Folder Anda akan muncul setelah online.",
      goBack:
        "Kembali satu langkah dan sambungkan komputer Anda, lalu pilih folder untuk dibuka.",
      skip: "Lanjutkan tanpa proyek",
      ready_one: "✓ {{count}} proyek siap",
      ready_other: "✓ {{count}} proyek siap",
      openMore:
        "Anda dapat membuka lebih banyak folder nanti dari daftar proyek.",
      addFolder: "Tambahkan folder lain",
      chooseAny:
        "Pilih folder mana saja dengan kode. Amble membukanya sebagai proyek yang dapat Anda kembalikan.",
      choose: "Pilih folder",
    },
    setupGuide: {
      title: "Panduan pengaturan",
      hint: "Hubungkan perangkat, atur AI Anda, dan lanjutkan dari bagian terakhir yang Anda tinggalkan.",
      open: "Buka",
      openLabel: "Buka panduan pengaturan",
      loadFailed:
        "Kemajuan penyiapan tidak dapat dimuat. (ONBOARDING_STORAGE_UNAVAILABLE)",
    },
    invite: {
      hostHeading: "Undangan tuan rumah",
      developerHeading: "Undangan pengembang",
      appHeading: "Undangan aplikasi",
      teamHeading: "Undangan tim",
      linkHeading: "Tautan undangan",
      ownerBody:
        "Terima untuk menghubungkan Amble ke host ini. Lanjutkan di browser untuk langsung menggunakan Amble, atau buka Amble untuk akses lokal penuh.",
      developerBody:
        "Lanjutkan di browser untuk menerima akses pengembang ke proyek yang dipilih pemilik.",
      viewerBody:
        "Terima untuk membuka aplikasi bersama. Buka Amble atau aplikasi seluler Amble untuk menyimpannya. Browser hanya dapat membukanya ketika host menyajikan aplikasi ini di komputer ini.",
      teamBody:
        "Terima untuk bergabung dengan aplikasi bersama tim ini. Buka Amble atau aplikasi seluler Amble untuk menyimpannya. Browser hanya dapat membukanya ketika host menyajikan aplikasi ini di komputer ini.",
      linkInvalid:
        "RELAY_LINK_INVALID · Tautan undangan ini tidak ada atau tidak valid. Mintalah tautan baru kepada tuan rumah dan buka lagi.",
      teamExpired:
        "TEAM_INVITE_EXPIRED · Undangan tim ini telah kedaluwarsa. Mintalah undangan baru kepada tuan rumah dan buka lagi.",
      opening: "Pembukaan Amble…",
      notInstalledMobile:
        "Amble sepertinya tidak diinstal pada perangkat ini. Instal aplikasi Amble, atau lanjutkan di browser Anda.",
      notInstalledDesktop:
        "Amble sepertinya tidak diinstal di komputer ini. Unduh di bawah, atau lanjutkan di browser Anda.",
      connectFailed:
        "RELAY_LINK_CONNECT_FAILED · Undangan ini tidak dapat diterima. Mungkin sudah habis masa berlakunya, sudah digunakan, atau telah dicabut. Mintalah tautan baru kepada tuan rumah.",
      openAmble: "Buka Amble",
      continueBrowser: "Lanjutkan di browser",
      hintMobile:
        "Direkomendasikan: instal aplikasi Amble untuk ponsel Anda, atau lanjutkan di browser.",
      hintDesktop:
        "Direkomendasikan: instal Amble untuk menghubungkan host ini dan tetap bekerja di komputer ini.",
      hideDownloads: "Sembunyikan unduhan",
      getAmble: "Dapatkan Amble",
      allDownloads: "Semua unduhan dan catatan rilis",
      acceptTeamBody:
        "Terima untuk menyimpan akses ke aplikasi bersama tim ini. Ini tidak menambahkan host atau memberikan akses ke file, terminal, atau agennya.",
      acceptAppBody:
        "Terima untuk menyimpan akses ke aplikasi bersama. Ini tidak menambahkan host atau memberikan akses ke file, terminal, atau agennya.",
      accepting: "Menerima undangan…",
      saved: "Akses aplikasi disimpan.",
      accept: "Terima undangan aplikasi",
      checkSaved: "Periksa aplikasi yang disimpan",
      missing:
        "PREVIEW_INVITATION_INVALID · Undangan ini hilang atau tidak valid. Minta tuan rumah untuk undangan aplikasi baru dan buka lagi.",
      clientUnavailable:
        "PREVIEW_CLIENT_UNAVAILABLE · Versi Amble ini tidak dapat menyimpan akses aplikasi di perangkat ini. Tidak ada yang dikirim. Buka undangan ini di Amble di komputer.",
      uncertain:
        "PREVIEW_PAIRING_FAILED · Penerimaan tidak dapat dikonfirmasi. Periksa aplikasi yang disimpan terlebih dahulu. Jika aplikasinya hilang, periksa apakah tuan rumah sedang online dan minta undangan baru. Tautan ini tidak akan dicoba ulang secara otomatis.",
      diagnostic: "Diagnostik: {{code}} pada {{stage}}.",
    },
    sessions: {
      subtitle: "Percakapan Anda seputar proyek dan komputer",
      loadFailed: "Tidak dapat memuat sesi",
    },
    legal: {
      licenses: "Lisensi pihak ketiga",
      scope:
        "Pemberitahuan untuk komponen yang teridentifikasi. Ini bukan inventaris lengkap dari paket dependensi.",
      loading: "Memuat pemberitahuan yang dibundel…",
      unavailable:
        "LEGAL_NOTICES_UNAVAILABLE: Tidak dapat membaca pemberitahuan yang dibundel.",
      privacy: "Kebijakan privasi",
    },
    share: {
      titleProject: "Bagikan proyek",
      titleApp: "Bagikan aplikasi",
      subtitleProject: "Undang seseorang untuk mengerjakan proyek ini.",
      subtitleApp:
        "Undang seseorang untuk menggunakan aplikasi di komputer ini.",
      modeViewer: "Penonton",
      modeDeveloper: "Pengembang",
      loadingApps: "Memuat aplikasi…",
      appsUnreachable:
        "Tidak dapat menjangkau host bawaan untuk mencantumkan aplikasi. Pastikan host menunjukkan Terhubung. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      chooseApp:
        "Pilih aplikasi untuk pemirsa di tarik-turun Bagikan aplikasi, lalu buka kembali formulir ini.",
      chooseAppHere:
        "Proyek ini memiliki lebih dari satu aplikasi. Pilih salah satu yang akan dibagikan.",
      noApp:
        "Ruang kerja ini tidak memiliki aplikasi siap untuk dibagikan. Siapkan pratinjau aplikasi di proyek ini, lalu coba lagi.",
      manage: "Kelola perangkat dan aplikasi",
      badgeDeveloper: "Akses pengembang",
      badgeApp: "Akses hanya aplikasi",
      shareAs: "Bagikan sebagai",
      appPrivate:
        "Mereka dapat menggunakan aplikasi ini. Agen, file sumber, terminal, dan pengaturan komputer tetap bersifat pribadi.",
      appUnavailable:
        "Aplikasi ini tidak tersedia. Mulai atau persiapkan di komputernya, lalu buka kembali aplikasi Bagikan.",
      nameDeveloper: "Nama pengembang (wajib)",
      nameApp: "Beri nama orang atau perangkat (wajib)",
      nameDeveloperA11y: "Nama pengembang, wajib diisi",
      nameAppA11y: "Nama orang atau perangkat, wajib diisi",
      enableHint: "Masukkan nama untuk mengaktifkan {{action}}",
      placeholderDeveloper: "misalnya Alex",
      placeholderApp: "misalnya telepon Alex",
      hintDeveloper: "Masukkan nama pengembang untuk membuat undangan.",
      hintApp: "Masukkan nama orang atau perangkat untuk membuat undangan.",
      lifetimeDeveloper:
        "Undangan pengembang berfungsi satu kali dan habis masa berlakunya dalam 5 menit.",
      lifetimeApp:
        "Tautan undangan berfungsi satu kali dan habis masa berlakunya dalam 5 menit.",
      streamHeading: "Biarkan mereka menggunakannya dari ponsel atau browser",
      streamBody:
        "Aplikasi bersama terbuka di aplikasi Amble. Pilih streaming langsung agar pemirsa dapat menggunakannya di perangkat mereka sendiri, di mana saja.",
      viewOnly: "Lihat hanya di Amble",
      streamIncluded:
        "Undangan ini mencakup streaming langsung sehingga pemirsa dapat berinteraksi dengan aplikasi.",
      developerScope:
        "Mereka dapat mengerjakan proyek ini{{project}}, termasuk sumber, agen, dan terminal. Proyek dan pengaturan komputer lainnya tetap bersifat pribadi.",
      loadingProjects: "Memuat proyek…",
      projectsUnreachable:
        "Tidak dapat menjangkau host bawaan untuk membuat daftar proyek. Hubungkan kembali, lalu buka kembali sheet ini. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      projectUnavailable:
        "Proyek ini tidak tersedia untuk dibagikan kepada pengembang. Hubungkan kembali host internal, lalu buka kembali sheet ini. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      developerInvitation: "Undangan pengembang",
      developerResultHint:
        "Buka tautan ini di perangkat pengembang. Ini bekerja sekali dalam lima menit.",
      developerLinkLabel: "Tautan undangan pengembang",
      copyLink: "Salin Tautan",
      qrLabel: "Kode undangan QR untuk {{title}}",
      qrCaption: "Pindai kode ini di Amble untuk membuka {{title}}.",
      appLinkLabel: "Tautan undangan aplikasi",
      createAnother: "Bagikan undangan lainnya",
      createFirst: "Bagikan Undangan",
    },
  },
  it: {
    common: {
      continue: "Continua",
      tryAgain: "Riprova",
      openSettings: "Apri Impostazioni",
      downloadAmble: "Scarica Amble",
      leaveInvitation: "Lascia l'invito",
      goToAmble: "Vai a Amble",
    },
    welcome: {
      eyebrow: "COLLEGA IL TUO SPAZIO DI LAVORO",
      hostComputer: "Computer ospite",
      hostHint: "Esegue le tue app",
      pairedDevice: "Dispositivo accoppiato",
      pairedHint: "Visualizza e interagisci",
    },
    pairCode: {
      title: "Accoppia con codice a sei cifre",
      helper:
        "Inserisci il codice a sei cifre mostrato nelle impostazioni di associazione del dispositivo dell'host. L'host e questo dispositivo devono essere in grado di raggiungere il relè Amble.",
      code: "Codice di abbinamento",
      nearby: "Computer vicini",
      refreshNearby: "Aggiorna i computer vicini",
      hostAddress: "Indirizzo dell'ospite",
      pair: "Paio",
      pairing: "Associazione...",
      nearbyUnavailable:
        "La ricerca nelle vicinanze non è disponibile. Immettere manualmente l'indirizzo del server.",
      enterCode: "Inserisci il codice di abbinamento a sei cifre.",
      chooseNearby:
        "Scegli un server nelle vicinanze o inserisci il suo indirizzo.",
      fullAccessUnavailable:
        "L'abbinamento con accesso completo non è disponibile in questa build.",
    },
    connect: {
      yourComputers: "I tuoi computer",
      accountWaitingForSignOut:
        "Amble collegherà il tuo account una volta che la disconnessione precedente avrà raggiunto questo computer.",
      yourComputersHint:
        "Trova i computer su cui hai effettuato l'accesso al tuo account.",
      nearbySearch: "Ricerca nelle vicinanze",
      nearbySearchHint: "Trova i computer sulla tua rete locale.",
      direct: "Connessione diretta",
      waiting: "In attesa del tuo computer...",
      offline:
        "Questo computer è offline. Ricollegalo in Amble o scegli un altro computer di seguito. (ONBOARDING_HOST_UNAVAILABLE DISPONIBILE)",
      retry: "Riprovare la connessione",
      introDesktop:
        "I progetti possono essere eseguiti su questo computer nell'app desktop. Collega un altro computer per accedere ai suoi progetti e app.",
      introDevice:
        "Collega un computer per accedere ai suoi progetti e app da questo dispositivo.",
      later: "Puoi connetterti in seguito da Progetti.",
      saved: "Computer salvati",
      noSaved: "Nessun computer ancora salvato.",
      openAmble:
        "Apri Amble sul tuo computer, quindi scegli un modo per connetterti di seguito.",
      otherWays: "Altri modi per connettersi",
      skip: "Oppure continua senza connetterti",
      continueHere: "Continua con questo computer",
      saveFailed:
        "Impossibile salvare l'host selezionato. (ONBOARDING_STORAGE_UNAVAILABLE)",
      statusOffline: "Non in linea",
      statusNearby: "Nelle vicinanze",
      statusConnected: "Connesso",
    },
    project: {
      connectFirst: "Collega prima il tuo computer",
      waiting:
        "In attesa del tuo computer. Le tue cartelle appariranno una volta che sarà online.",
      goBack:
        "Torna indietro di un passaggio e collega il computer, quindi scegli una cartella da aprire.",
      skip: "Continua senza un progetto",
      ready_one: "✓ {{count}} progetto pronto",
      ready_other: "✓ {{count}} progetti pronti",
      openMore:
        "Puoi aprire più cartelle in un secondo momento dall'elenco dei progetti.",
      addFolder: "Aggiungi un'altra cartella",
      chooseAny:
        "Scegli qualsiasi cartella con codice. Amble lo apre come progetto a cui puoi tornare.",
      choose: "Scegli una cartella",
    },
    setupGuide: {
      title: "Guida all'installazione",
      hint: "Collega un dispositivo, configura la tua IA e riprendi da dove avevi interrotto.",
      open: "Apri",
      openLabel: "Apri la guida alla configurazione",
      loadFailed:
        "Impossibile caricare l'avanzamento della configurazione. (ONBOARDING_STORAGE_UNAVAILABLE)",
    },
    invite: {
      hostHeading: "Invito dell'ospite",
      developerHeading: "Invito dello sviluppatore",
      appHeading: "Invito dell'app",
      teamHeading: "Invito della squadra",
      linkHeading: "Collegamento dell'invito",
      ownerBody:
        "Accetta per connettere Amble a questo host. Continua nel browser per utilizzare subito Amble oppure apri Amble per l'accesso locale completo.",
      developerBody:
        "Continua nel browser per accettare l'accesso da sviluppatore ai progetti selezionati dal proprietario.",
      viewerBody:
        "Accetta per aprire l'app condivisa. Apri Amble o l'app mobile Amble per salvarlo. Il browser può aprirlo solo quando l'host fornisce questa app su questo computer.",
      teamBody:
        "Accetta per unirti alle app condivise di questo team. Apri Amble o l'app mobile Amble per salvarli. Il browser può aprirli solo quando l'host fornisce queste app su questo computer.",
      linkInvalid:
        "RELAY_LINK_INVALID · Questo link di invito manca o non è valido. Chiedi all'host un nuovo collegamento e aprilo di nuovo.",
      teamExpired:
        "TEAM_INVITE_EXPIRED · Questo invito alla squadra è scaduto. Chiedi all'host un nuovo invito e aprilo di nuovo.",
      opening: "Apertura Amble...",
      notInstalledMobile:
        "Amble non sembra essere installato su questo dispositivo. Installa l'app Amble o prosegui nel browser.",
      notInstalledDesktop:
        "Amble non sembra essere installato su questo computer. Scaricalo qui sotto o continua nel tuo browser.",
      connectFailed:
        "RELAY_LINK_CONNECT_FAILED · Impossibile accettare questo invito. Potrebbe essere scaduto, già utilizzato o revocato. Chiedi all'host un nuovo collegamento.",
      openAmble: "Apri Amble",
      continueBrowser: "Continua nel browser",
      hintMobile:
        "Consigliato: installa l'app Amble per il tuo telefono o continua nel browser.",
      hintDesktop:
        "Consigliato: installa Amble per connettere questo host e continuare a lavorare su questo computer.",
      hideDownloads: "Nascondi download",
      getAmble: "Ottieni Amble",
      allDownloads: "Tutti i download e le note sulla versione",
      acceptTeamBody:
        "Accetta per salvare l'accesso alle app condivise di questo team. Ciò non aggiunge un host né garantisce l'accesso ai suoi file, terminali o agenti.",
      acceptAppBody:
        "Accetta per salvare l'accesso all'app condivisa. Ciò non aggiunge un host né garantisce l'accesso ai suoi file, terminali o agenti.",
      accepting: "Accettazione invito...",
      saved: "Accesso all'app salvato.",
      accept: "Accetta l'invito dell'app",
      checkSaved: "Controlla le app salvate",
      missing:
        "PREVIEW_INVITATION_INVALID · Questo invito manca o non è valido. Chiedi all'host un nuovo invito per l'app e aprila di nuovo.",
      clientUnavailable:
        "PREVIEW_CLIENT_UNAVAILABLE · Questa versione di Amble non può salvare l'accesso all'app su questo dispositivo. Non è stato inviato nulla. Apri questo invito in Amble su un computer.",
      uncertain:
        "PREVIEW_PAIRING_FAILED · Impossibile confermare l'accettazione. Controlla prima le app salvate. Se manca l'app, controlla che l'host sia online e chiedi un nuovo invito. Questo collegamento non verrà riprovato automaticamente.",
      diagnostic: "Diagnostica: {{code}} alle {{stage}}.",
    },
    sessions: {
      subtitle: "Le tue conversazioni tra progetti e computer",
      loadFailed: "Impossibile caricare le sessioni",
    },
    legal: {
      licenses: "Licenze di terze parti",
      scope:
        "Avvisi per componenti identificati. Questo non è un inventario completo delle dipendenze pacchettizzate.",
      loading: "Caricamento avvisi raggruppati...",
      unavailable:
        "LEGAL_NOTICES_UNAVAILABLE: impossibile leggere gli avvisi raggruppati.",
      privacy: "Informativa sulla privacy",
    },
    share: {
      titleProject: "Condividi progetto",
      titleApp: "Condividi l'app",
      subtitleProject: "Invita qualcuno a lavorare su questo progetto.",
      subtitleApp: "Invita qualcuno a utilizzare un'app su questo computer.",
      modeViewer: "Spettatore",
      modeDeveloper: "Sviluppatore",
      loadingApps: "Caricamento app…",
      appsUnreachable:
        "Impossibile raggiungere l'host integrato per elencare le app. Assicurati che l'host mostri Connesso. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      chooseApp:
        "Scegli l'app per gli spettatori nel menu a discesa Condividi app, quindi riapri questo modulo.",
      chooseAppHere:
        "Questo progetto ha più di un'app. Scegli quello da condividere.",
      noApp:
        "Questa area di lavoro non dispone di app preparate da condividere. Prepara un'anteprima dell'app in questo progetto, quindi riprova.",
      manage: "Gestisci dispositivi e app",
      badgeDeveloper: "Accesso sviluppatore",
      badgeApp: "Accesso solo tramite app",
      shareAs: "Condividi come",
      appPrivate:
        "Possono usare questa app. Gli agenti, i file sorgente, i terminali e le impostazioni del computer rimangono privati.",
      appUnavailable:
        "Questa app non è disponibile. Avvialo o preparalo sul suo computer, quindi riapri l'app Condividi.",
      nameDeveloper: "Assegna un nome allo sviluppatore (richiesto)",
      nameApp: "Assegna un nome alla persona o al dispositivo (richiesto)",
      nameDeveloperA11y: "Nome dello sviluppatore, obbligatorio",
      nameAppA11y: "Nome della persona o del dispositivo, obbligatorio",
      enableHint: "Inserisci un nome per abilitare {{action}}",
      placeholderDeveloper: "per esempio. Alex",
      placeholderApp: "per esempio. Il telefono di Alex",
      hintDeveloper: "Inserisci un nome sviluppatore per creare un invito.",
      hintApp:
        "Inserisci il nome di una persona o di un dispositivo per creare un invito.",
      lifetimeDeveloper:
        "L'invito allo sviluppatore funziona una volta e scade tra 5 minuti.",
      lifetimeApp:
        "Il collegamento di invito funziona una volta e scade dopo 5 minuti.",
      streamHeading: "Lascia che lo usino da un telefono o da un browser",
      streamBody:
        "Un'app condivisa si apre nell'app Amble. Scegli uno streaming live per consentire allo spettatore di utilizzarlo effettivamente sul proprio dispositivo, ovunque.",
      viewOnly: "Visualizza solo in Amble",
      streamIncluded:
        "Questo invito include il live streaming in modo che lo spettatore possa interagire con l'app.",
      developerScope:
        "Possono lavorare su questo progetto{{project}}, inclusi sorgente, agenti e terminali. Gli altri progetti e le impostazioni del computer rimangono privati.",
      loadingProjects: "Caricamento progetti…",
      projectsUnreachable:
        "Impossibile raggiungere l'host integrato per elencare i progetti. Ricollegalo, quindi riapri questo foglio. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      projectUnavailable:
        "Questo progetto non è disponibile per la condivisione con gli sviluppatori. Ricollega l'host integrato, quindi riapri questo foglio. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      developerInvitation: "Invito dello sviluppatore",
      developerResultHint:
        "Apri questo collegamento sul dispositivo dello sviluppatore. Funziona una volta entro cinque minuti.",
      developerLinkLabel: "Link di invito per gli sviluppatori",
      copyLink: "Copia link",
      qrLabel: "Codice invito QR per {{title}}",
      qrCaption: "Scansiona questo codice in Amble per aprire {{title}}.",
      appLinkLabel: "Collegamento di invito all'app",
      createAnother: "Condividi un altro invito",
      createFirst: "Condividi invito",
    },
  },
  pl: {
    common: {
      continue: "Dalej",
      tryAgain: "Spróbuj ponownie",
      openSettings: "Otwórz Ustawienia",
      downloadAmble: "Pobierz Amble",
      leaveInvitation: "Zostaw zaproszenie",
      goToAmble: "Przejdź do Amble",
    },
    welcome: {
      eyebrow: "POŁĄCZ SWOJĄ PRZESTRZEŃ PRACY",
      hostComputer: "Komputer hosta",
      hostHint: "Uruchamia Twoje aplikacje",
      pairedDevice: "Sparowane urządzenie",
      pairedHint: "Przeglądaj i wchodź w interakcję",
    },
    pairCode: {
      title: "Sparuj z sześciocyfrowym kodem",
      helper:
        "Wprowadź sześciocyfrowy kod pokazany w ustawieniach parowania urządzeń hosta. Host i to urządzenie muszą mieć możliwość połączenia się z przekaźnikiem Amble.",
      code: "Kod parowania",
      nearby: "W pobliżu komputery",
      refreshNearby: "Odśwież pobliskie komputery",
      hostAddress: "Adres hosta",
      pair: "Para",
      pairing: "Łączenie w pary...",
      nearbyUnavailable:
        "Wyszukiwanie w pobliżu jest niedostępne. Wprowadź adres serwera ręcznie.",
      enterCode: "Wprowadź sześciocyfrowy kod parowania.",
      chooseNearby: "Wybierz pobliski serwer lub wprowadź jego adres.",
      fullAccessUnavailable:
        "W tej kompilacji nie jest dostępne parowanie z pełnym dostępem.",
    },
    connect: {
      yourComputers: "Twoje komputery",
      accountWaitingForSignOut:
        "Amble połączy Twoje konto, gdy wcześniejsze wylogowanie dotrze do tego komputera.",
      yourComputersHint: "Znajdź komputery zalogowane na Twoje konto.",
      nearbySearch: "Szukaj w pobliżu",
      nearbySearchHint: "Znajdź komputery w sieci lokalnej.",
      direct: "Bezpośrednie połączenie",
      waiting: "Czekam na Twój komputer…",
      offline:
        "Ten komputer jest offline. Podłącz go ponownie w Amble lub wybierz inny komputer poniżej. (ONBOARDING_HOST_UNAVAILABLE)",
      retry: "Ponów próbę połączenia",
      introDesktop:
        "Projekty można uruchamiać na tym komputerze w aplikacji komputerowej. Podłącz inny komputer, aby uzyskać dostęp do jego projektów i aplikacji.",
      introDevice:
        "Podłącz komputer, aby uzyskać dostęp do jego projektów i aplikacji z tego urządzenia.",
      later: "Możesz połączyć się później z poziomu Projektów.",
      saved: "Zapisane komputery",
      noSaved: "Nie ma jeszcze zapisanych komputerów.",
      openAmble:
        "Otwórz Amble na swoim komputerze, a następnie wybierz sposób połączenia poniżej.",
      otherWays: "Inne sposoby łączenia",
      skip: "Lub kontynuuj bez łączenia",
      continueHere: "Kontynuuj pracę z tym komputerem",
      saveFailed:
        "Nie można zapisać wybranego hosta. (ONBOARDING_STORAGE_UNAVAILABLE)",
      statusOffline: "Nieaktywny",
      statusNearby: "W pobliżu",
      statusConnected: "Połączono",
    },
    project: {
      connectFirst: "Najpierw podłącz komputer",
      waiting:
        "Czekam na Twój komputer. Twoje foldery pojawią się, gdy będą online.",
      goBack:
        "Cofnij się o jeden krok i podłącz komputer, a następnie wybierz folder, który chcesz otworzyć.",
      skip: "Kontynuuj bez projektu",
      ready_one: "✓ {{count}} projekt gotowy",
      ready_other: "✓ {{count}} projekty gotowe",
      openMore: "Możesz później otworzyć więcej folderów z listy projektów.",
      addFolder: "Dodaj kolejny folder",
      chooseAny:
        "Wybierz dowolny folder z kodem. Amble otwiera go jako projekt, do którego możesz wrócić.",
      choose: "Wybierz folder",
    },
    setupGuide: {
      title: "Przewodnik konfiguracji",
      hint: "Podłącz urządzenie, skonfiguruj sztuczną inteligencję i kontynuuj od miejsca, w którym przerwałeś.",
      open: "Otwórz",
      openLabel: "Otwórz przewodnik konfiguracji",
      loadFailed:
        "Nie udało się wczytać postępu instalacji. (ONBOARDING_STORAGE_UNAVAILABLE)",
    },
    invite: {
      hostHeading: "Zaproszenie gospodarza",
      developerHeading: "Zaproszenie programisty",
      appHeading: "Zaproszenie do aplikacji",
      teamHeading: "Zaproszenie do zespołu",
      linkHeading: "Link do zaproszenia",
      ownerBody:
        "Zaakceptuj, aby połączyć Amble z tym hostem. Kontynuuj w przeglądarce, aby od razu skorzystać z Amble, lub otwórz Amble, aby uzyskać pełny dostęp lokalny.",
      developerBody:
        "Kontynuuj w przeglądarce, aby zaakceptować dostęp programisty do projektów wybranych przez właściciela.",
      viewerBody:
        "Zaakceptuj, aby otworzyć udostępnioną aplikację. Otwórz Amble lub aplikację mobilną Amble, aby go zapisać. Przeglądarka może ją otworzyć tylko wtedy, gdy host udostępnia tę aplikację na tym komputerze.",
      teamBody:
        "Zaakceptuj, aby dołączyć do udostępnionych aplikacji tego zespołu. Otwórz Amble lub aplikację mobilną Amble, aby je zapisać. Przeglądarka może je otworzyć tylko wtedy, gdy host udostępnia te aplikacje na tym komputerze.",
      linkInvalid:
        "RELAY_LINK_INVALID · Brakuje linku z zaproszeniem lub jest on nieprawidłowy. Poproś gospodarza o nowy link i otwórz go ponownie.",
      teamExpired:
        "TEAM_INVITE_EXPIRED · To zaproszenie do zespołu wygasło. Poproś gospodarza o nowe zaproszenie i otwórz je ponownie.",
      opening: "Otwieranie Amble…",
      notInstalledMobile:
        "Wygląda na to, że Amble nie jest zainstalowany na tym urządzeniu. Zainstaluj aplikację Amble lub kontynuuj przeglądanie w przeglądarce.",
      notInstalledDesktop:
        "Wygląda na to, że Amble nie jest zainstalowany na tym komputerze. Pobierz go poniżej lub kontynuuj przeglądanie w przeglądarce.",
      connectFailed:
        "RELAY_LINK_CONNECT_FAILED · To zaproszenie nie mogło zostać zaakceptowane. Być może wygasła, została już wykorzystana lub została unieważniona. Poproś gospodarza o nowy link.",
      openAmble: "Otwórz Amble",
      continueBrowser: "Kontynuuj w przeglądarce",
      hintMobile:
        "Zalecane: zainstaluj aplikację Amble na swój telefon lub kontynuuj w przeglądarce.",
      hintDesktop:
        "Zalecane: zainstaluj Amble, aby połączyć się z tym hostem i kontynuować pracę na tym komputerze.",
      hideDownloads: "Ukryj pliki do pobrania",
      getAmble: "Zdobądź Amble",
      allDownloads: "Wszystkie pliki do pobrania i informacje o wydaniu",
      acceptTeamBody:
        "Zaakceptuj, aby zapisać dostęp do aplikacji udostępnionych przez ten zespół. Nie dodaje to hosta ani nie zapewnia dostępu do jego plików, terminali ani agentów.",
      acceptAppBody:
        "Zaakceptuj, aby zapisać dostęp do udostępnionej aplikacji. Nie dodaje to hosta ani nie zapewnia dostępu do jego plików, terminali ani agentów.",
      accepting: "Akceptuję zaproszenie…",
      saved: "Dostęp aplikacji został zapisany.",
      accept: "Zaakceptuj zaproszenie aplikacji",
      checkSaved: "Sprawdź zapisane aplikacje",
      missing:
        "PREVIEW_INVITATION_INVALID · Brakuje tego zaproszenia lub jest ono nieprawidłowe. Poproś gospodarza o zaproszenie do nowej aplikacji i otwórz ją ponownie.",
      clientUnavailable:
        "PREVIEW_CLIENT_UNAVAILABLE · Ta wersja Amble nie może zapisać dostępu do aplikacji na tym urządzeniu. Nic nie zostało wysłane. Otwórz to zaproszenie w Amble na komputerze.",
      uncertain:
        "PREVIEW_PAIRING_FAILED · Nie można potwierdzić akceptacji. Najpierw sprawdź zapisane aplikacje. Jeśli brakuje aplikacji, sprawdź, czy gospodarz jest online i poproś o nowe zaproszenie. To połączenie nie zostanie automatycznie ponowione.",
      diagnostic: "Diagnostyka: {{code}} w {{stage}}.",
    },
    sessions: {
      subtitle: "Twoje rozmowy między projektami i komputerami",
      loadFailed: "Nie można wczytać sesji",
    },
    legal: {
      licenses: "Licencje stron trzecich",
      scope:
        "Uwagi dotyczące zidentyfikowanych komponentów. Nie jest to pełny wykaz spakowanych zależności.",
      loading: "Ładowanie powiązanych powiadomień…",
      unavailable:
        "LEGAL_NOTICES_UNAVAILABLE: Nie można przeczytać dołączonych powiadomień.",
      privacy: "Polityka prywatności",
    },
    share: {
      titleProject: "Udostępnij projekt",
      titleApp: "Udostępnij aplikację",
      subtitleProject: "Zaproś kogoś do pracy nad tym projektem.",
      subtitleApp: "Zaproś kogoś do korzystania z aplikacji na tym komputerze.",
      modeViewer: "Dozorca",
      modeDeveloper: "Wywoływacz",
      loadingApps: "Ładuję aplikacje…",
      appsUnreachable:
        "Nie udało się połączyć z wbudowanym hostem, aby wyświetlić listę aplikacji. Upewnij się, że host pokazuje Połączony. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      chooseApp:
        "Wybierz aplikację dla przeglądających na liście rozwijanej Udostępnij aplikację, a następnie ponownie otwórz ten formularz.",
      chooseAppHere:
        "Ten projekt ma więcej niż jedną aplikację. Wybierz ten, który chcesz udostępnić.",
      noApp:
        "W tym obszarze roboczym nie ma przygotowanej aplikacji do udostępnienia. Przygotuj podgląd aplikacji w tym projekcie i spróbuj ponownie.",
      manage: "Zarządzaj urządzeniami i aplikacjami",
      badgeDeveloper: "Dostęp dla programistów",
      badgeApp: "Dostęp tylko przez aplikację",
      shareAs: "Udostępnij jako",
      appPrivate:
        "Mogą korzystać z tej aplikacji. Agenci, pliki źródłowe, terminale i ustawienia komputera pozostają prywatne.",
      appUnavailable:
        "Ta aplikacja jest niedostępna. Uruchom lub przygotuj go na swoim komputerze, a następnie ponownie otwórz aplikację Share.",
      nameDeveloper: "Nazwij programistę (wymagane)",
      nameApp: "Nazwij osobę lub urządzenie (wymagane)",
      nameDeveloperA11y: "Nazwa programisty jest wymagana",
      nameAppA11y: "Wymagane imię i nazwisko osoby lub urządzenia",
      enableHint: "Wprowadź nazwę, aby włączyć {{action}}",
      placeholderDeveloper: "np. Aleks",
      placeholderApp: "np. Telefon Alexa",
      hintDeveloper: "Wpisz nazwę programisty, aby utworzyć zaproszenie.",
      hintApp: "Wprowadź nazwę osoby lub urządzenia, aby utworzyć zaproszenie.",
      lifetimeDeveloper:
        "Zaproszenie programisty działa raz i wygasa za 5 minut.",
      lifetimeApp:
        "Link z zaproszeniem działa jednorazowo i wygasa po 5 minutach.",
      streamHeading: "Pozwól im korzystać z telefonu lub przeglądarki",
      streamBody:
        "Udostępniona aplikacja otwiera się w aplikacji Amble. Wybierz transmisję na żywo, aby widz mógł z niej skorzystać na swoim urządzeniu, w dowolnym miejscu.",
      viewOnly: "Wyświetl tylko w Amble",
      streamIncluded:
        "To zaproszenie obejmuje transmisję na żywo, dzięki której widz może wchodzić w interakcję z aplikacją.",
      developerScope:
        "Mogą pracować nad tym projektem{{project}}, łącznie ze źródłem, agentami i terminalami. Inne projekty i ustawienia komputera pozostają prywatne.",
      loadingProjects: "Wczytywanie projektów…",
      projectsUnreachable:
        "Nie udało się połączyć z wbudowanym hostem, aby wyświetlić listę projektów. Podłącz go ponownie, a następnie ponownie otwórz ten arkusz. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      projectUnavailable:
        "Ten projekt nie jest dostępny do udostępniania programistom. Podłącz ponownie wbudowany host, a następnie ponownie otwórz ten arkusz. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      developerInvitation: "Zaproszenie programisty",
      developerResultHint:
        "Otwórz ten link na urządzeniu programisty. Działa raz w ciągu pięciu minut.",
      developerLinkLabel: "Link do zaproszenia programisty",
      copyLink: "Kopiuj link",
      qrLabel: "Kod zaproszenia QR dla {{title}}",
      qrCaption: "Zeskanuj ten kod w Amble, aby otworzyć {{title}}.",
      appLinkLabel: "Link do zaproszenia do aplikacji",
      createAnother: "Udostępnij kolejne zaproszenie",
      createFirst: "Udostępnij zaproszenie",
    },
  },
  tr: {
    common: {
      continue: "Devam",
      tryAgain: "Yeniden Dene",
      openSettings: "Ayarlar'ı Aç",
      downloadAmble: "İndir Amble",
      leaveInvitation: "Davetiyeyi bırak",
      goToAmble: "Amble'ye git",
    },
    welcome: {
      eyebrow: "ÇALIŞMA ALANINIZI BAĞLAYIN",
      hostComputer: "Ana bilgisayar",
      hostHint: "Uygulamalarınızı çalıştırır",
      pairedDevice: "Eşlenen cihaz",
      pairedHint: "Görüntüleyin ve etkileşimde bulunun",
    },
    pairCode: {
      title: "Altı haneli kodla eşleştirin",
      helper:
        "Toplantı sahibinin Cihaz Eşleştirme ayarlarında gösterilen altı haneli kodu girin. Ana bilgisayar ve bu cihazın Amble rölesine ulaşabilmesi gerekir.",
      code: "Eşleştirme kodu",
      nearby: "Yakındaki bilgisayarlar",
      refreshNearby: "Yakındaki bilgisayarları yenile",
      hostAddress: "Ana bilgisayar adresi",
      pair: "Çift",
      pairing: "Eşleştiriliyor...",
      nearbyUnavailable:
        "Yakınlarda arama kullanılamıyor. Sunucu adresini manuel olarak girin.",
      enterCode: "Altı haneli eşleştirme kodunu girin.",
      chooseNearby: "Yakındaki bir sunucuyu seçin veya adresini girin.",
      fullAccessUnavailable: "Bu yapıda Tam Erişim eşleştirmesi kullanılamaz.",
    },
    connect: {
      yourComputers: "Bilgisayarlarınız",
      accountWaitingForSignOut:
        "Amble, daha önceki oturum kapatma işlemi bu bilgisayara ulaştığında hesabınızı bağlayacak.",
      yourComputersHint: "Hesabınızda oturum açan bilgisayarları bulun.",
      nearbySearch: "Yakındaki Arama",
      nearbySearchHint: "Yerel ağınızdaki bilgisayarları bulun.",
      direct: "Doğrudan bağlantı",
      waiting: "Bilgisayarınız bekleniyor…",
      offline:
        "Bu bilgisayar çevrimdışı. Amble üzerinden yeniden bağlayın veya aşağıdan başka bir bilgisayar seçin. (ONBOARDING_HOST_UNAVAILABLE)",
      retry: "Bağlantıyı yeniden dene",
      introDesktop:
        "Projeler bu bilgisayarda masaüstü uygulamasında çalıştırılabilir. Projelerine ve uygulamalarına erişmek için başka bir bilgisayarı bağlayın.",
      introDevice:
        "Projelerine ve uygulamalarına bu cihazdan erişmek için bir bilgisayar bağlayın.",
      later: "Daha sonra Projeler'den bağlanabilirsiniz.",
      saved: "Kayıtlı bilgisayarlar",
      noSaved: "Henüz kayıtlı bilgisayar yok.",
      openAmble:
        "Bilgisayarınızda Amble dosyasını açın ve aşağıdan bağlanmanın bir yolunu seçin.",
      otherWays: "Bağlanmanın diğer yolları",
      skip: "Veya bağlanmadan devam edin",
      continueHere: "Bu bilgisayarla devam et",
      saveFailed:
        "Seçilen ana bilgisayar kaydedilemedi. (ONBOARDING_STORAGE_UNAVAILABLE)",
      statusOffline: "Çevrimdışı",
      statusNearby: "Yakında",
      statusConnected: "Bağlandı",
    },
    project: {
      connectFirst: "Önce bilgisayarınızı bağlayın",
      waiting:
        "Bilgisayarınızı bekliyorum. Klasörleriniz çevrimiçi olduğunda görünecektir.",
      goBack:
        "Bir adım geri gidin ve bilgisayarınızı bağlayın, ardından açılacak klasörü seçin.",
      skip: "Projesiz devam",
      ready_one: "✓ {{count}} proje hazır",
      ready_other: "✓ {{count}} proje hazır",
      openMore: "Daha sonra proje listesinden daha fazla klasör açabilirsiniz.",
      addFolder: "Başka bir klasör ekle",
      chooseAny:
        "Kod içeren herhangi bir klasörü seçin. Amble onu geri dönebileceğiniz bir proje olarak açar.",
      choose: "Bir klasör seçin",
    },
    setupGuide: {
      title: "Kurulum kılavuzu",
      hint: "Bir cihaz bağlayın, yapay zekanızı kurun ve kaldığınız yerden devam edin.",
      open: "Aç",
      openLabel: "Kurulum kılavuzunu aç",
      loadFailed:
        "Kurulum ilerleme durumu yüklenemedi. (ONBOARDING_STORAGE_UNAVAILABLE)",
    },
    invite: {
      hostHeading: "Toplantı sahibi daveti",
      developerHeading: "Geliştirici daveti",
      appHeading: "Uygulama davetiyesi",
      teamHeading: "Takım daveti",
      linkHeading: "Davetiye bağlantısı",
      ownerBody:
        "Amble'yi bu ana bilgisayara bağlamayı kabul edin. Amble'yi hemen kullanmak için tarayıcıda devam edin veya tam yerel erişim için Amble'yi açın.",
      developerBody:
        "Sahibin seçtiği projelere geliştirici erişimini kabul etmek için tarayıcıda devam edin.",
      viewerBody:
        "Paylaşılan uygulamayı açmayı kabul edin. Kaydetmek için Amble veya Amble mobil uygulamasını açın. Tarayıcı bunu yalnızca ana bilgisayar bu uygulamayı bu bilgisayarda sunduğunda açabilir.",
      teamBody:
        "Bu ekibin paylaşılan uygulamalarına katılmayı kabul edin. Bunları kaydetmek için Amble veya Amble mobil uygulamasını açın. Tarayıcı bunları yalnızca ana bilgisayar bu uygulamaları bu bilgisayarda sunduğunda açabilir.",
      linkInvalid:
        "RELAY_LINK_INVALID · Bu davetiye bağlantısı eksik veya geçersiz. Toplantı sahibinden yeni bir bağlantı isteyin ve tekrar açın.",
      teamExpired:
        "TEAM_INVITE_EXPIRED · Bu ekip davetinin süresi doldu. Ev sahibinden yeni bir davetiye isteyin ve tekrar açın.",
      opening: "Amble açılıyor…",
      notInstalledMobile:
        "Amble bu cihazda yüklü görünmüyor. Amble uygulamasını yükleyin veya tarayıcınızda devam edin.",
      notInstalledDesktop:
        "Amble bu bilgisayarda yüklü görünmüyor. Aşağıdan indirin veya tarayıcınızda devam edin.",
      connectFailed:
        "RELAY_LINK_CONNECT_FAILED · Bu davet kabul edilemedi. Süresi dolmuş, kullanılmış veya iptal edilmiş olabilir. Toplantı sahibinden yeni bir bağlantı isteyin.",
      openAmble: "Amble'yi aç",
      continueBrowser: "Tarayıcıda devam et",
      hintMobile:
        "Önerilen: telefonunuz için Amble uygulamasını yükleyin veya tarayıcıda devam edin.",
      hintDesktop:
        "Önerilen: bu ana bilgisayara bağlanmak ve bu bilgisayarda çalışmaya devam etmek için Amble yükleyin.",
      hideDownloads: "İndirilenleri gizle",
      getAmble: "Amble al",
      allDownloads: "Tüm indirmeler ve sürüm notları",
      acceptTeamBody:
        "Bu ekibin paylaşılan uygulamalarına erişimi kaydetmeyi kabul edin. Bu, bir ana bilgisayar eklemez veya dosyalarına, terminallerine veya aracılarına erişim izni vermez.",
      acceptAppBody:
        "Paylaşılan uygulamaya erişimi kaydetmeyi kabul edin. Bu, bir ana bilgisayar eklemez veya dosyalarına, terminallerine veya aracılarına erişim izni vermez.",
      accepting: "Davet kabul ediliyor…",
      saved: "Uygulama erişimi kaydedildi.",
      accept: "Uygulama davetini kabul et",
      checkSaved: "Kaydedilen uygulamaları kontrol edin",
      missing:
        "PREVIEW_INVITATION_INVALID · Bu davetiye eksik veya geçersiz. Toplantı sahibinden yeni bir uygulama davetiyesi isteyin ve tekrar açın.",
      clientUnavailable:
        "PREVIEW_CLIENT_UNAVAILABLE · Bu Amble sürümü, bu cihazdaki uygulama erişimini kaydedemez. Hiçbir şey gönderilmedi. Bu daveti bir bilgisayarda Amble içinde açın.",
      uncertain:
        "PREVIEW_PAIRING_FAILED · Kabul onaylanamadı. Önce kayıtlı uygulamaları kontrol edin. Uygulama eksikse toplantı sahibinin çevrimiçi olup olmadığını kontrol edin ve yeni bir davetiye isteyin. Bu bağlantı otomatik olarak yeniden denenmeyecek.",
      diagnostic: "Teşhis: {{code}}, {{stage}}'de.",
    },
    sessions: {
      subtitle: "Projeler ve bilgisayarlar arasındaki konuşmalarınız",
      loadFailed: "Oturumlar yüklenemiyor",
    },
    legal: {
      licenses: "Üçüncü taraf lisansları",
      scope:
        "Tanımlanan bileşenlere ilişkin bildirimler. Bu, paketlenmiş bağımlılıkların tam bir envanteri değildir.",
      loading: "Paketlenmiş bildirimler yükleniyor…",
      unavailable:
        "LEGAL_NOTICES_UNAVAILABLE: Paketlenmiş bildirimler okunamadı.",
      privacy: "Gizlilik politikası",
    },
    share: {
      titleProject: "Projeyi paylaş",
      titleApp: "Uygulamayı paylaş",
      subtitleProject: "Birini bu proje üzerinde çalışmaya davet edin.",
      subtitleApp:
        "Birini bu bilgisayardaki bir uygulamayı kullanmaya davet edin.",
      modeViewer: "Görüntüleyici",
      modeDeveloper: "Geliştirici",
      loadingApps: "Uygulamalar yükleniyor…",
      appsUnreachable:
        "Uygulamaları listelemek için yerleşik ana bilgisayara ulaşılamadı. Toplantı sahibinin Bağlı gösterdiğinden emin olun. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      chooseApp:
        "Uygulamayı paylaş açılır menüsünde görüntüleyenlere yönelik uygulamayı seçin ve ardından bu formu yeniden açın.",
      chooseAppHere:
        "Bu projenin birden fazla uygulaması var. Paylaşılacak olanı seçin.",
      noApp:
        "Bu çalışma alanında paylaşılacak hazır bir uygulama yok. Bu projede bir uygulama önizlemesi hazırlayın ve tekrar deneyin.",
      manage: "Cihazları ve uygulamaları yönetin",
      badgeDeveloper: "Geliştirici erişimi",
      badgeApp: "Yalnızca uygulama erişimi",
      shareAs: "Farklı paylaş",
      appPrivate:
        "Bu uygulamayı kullanabilirler. Aracılar, kaynak dosyalar, terminaller ve bilgisayar ayarları gizli kalır.",
      appUnavailable:
        "Bu uygulama kullanılamıyor. Bilgisayarında başlatın veya hazırlayın, ardından Share uygulamasını yeniden açın.",
      nameDeveloper: "Geliştiricinin adını belirtin (gerekli)",
      nameApp: "Kişiyi veya cihazı adlandırın (gerekli)",
      nameDeveloperA11y: "Geliştirici adı gerekli",
      nameAppA11y: "Kişi veya cihaz adı gerekli",
      enableHint: "{{action}}'ı etkinleştirmek için bir ad girin",
      placeholderDeveloper: "örneğin Alex",
      placeholderApp: "örneğin Alex'in telefonu",
      hintDeveloper: "Davetiye oluşturmak için bir geliştirici adı girin.",
      hintApp: "Davetiye oluşturmak için bir kişi veya cihaz adı girin.",
      lifetimeDeveloper:
        "Geliştirici daveti bir kez çalışır ve süresi 5 dakika içinde dolar.",
      lifetimeApp:
        "Davetiye bağlantısı bir kez çalışır ve 5 dakika içinde sona erer.",
      streamHeading:
        "Bunu bir telefondan veya tarayıcıdan kullanmalarına izin verin",
      streamBody:
        "Amble uygulamasında paylaşılan bir uygulama açılır. İzleyicinin canlı yayını kendi cihazında, her yerde kullanabilmesi için bir canlı yayın seçin.",
      viewOnly: "Yalnızca Amble içinde görüntüle",
      streamIncluded:
        "Bu davetiye, izleyicinin uygulamayla etkileşimde bulunabilmesi için canlı yayını içerir.",
      developerScope:
        "Kaynak, aracılar ve terminaller dahil olmak üzere bu proje{{project}} üzerinde çalışabilirler. Diğer projeler ve bilgisayar ayarları gizli kalır.",
      loadingProjects: "Projeler yükleniyor…",
      projectsUnreachable:
        "Projeleri listelemek için yerleşik ana bilgisayara ulaşılamadı. Yeniden bağlayın ve ardından bu sayfayı yeniden açın. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      projectUnavailable:
        "Bu proje geliştirici paylaşımına uygun değil. Yerleşik ana bilgisayarı yeniden bağlayın ve ardından bu sayfayı yeniden açın. (PAIR_DEVICE_HOST_UNAVAILABLE)",
      developerInvitation: "Geliştirici daveti",
      developerResultHint:
        "Bu bağlantıyı geliştiricinin cihazında açın. Beş dakika içinde bir kez çalışır.",
      developerLinkLabel: "Geliştirici davet bağlantısı",
      copyLink: "Bağlantıyı Kopyala",
      qrLabel: "{{title}} için davetiye QR kodu",
      qrCaption: "{{title}}'ı açmak için bu kodu Amble içinde tarayın.",
      appLinkLabel: "Uygulama daveti bağlantısı",
      createAnother: "Başka bir davetiye paylaş",
      createFirst: "Daveti Paylaş",
    },
  },
  "zh-TW": {
    common: {
      continue: "繼續",
      tryAgain: "再試一次",
      openSettings: "打開設定",
      downloadAmble: "下載Amble",
      leaveInvitation: "留下邀請",
      goToAmble: "前往Amble",
    },
    welcome: {
      eyebrow: "連結您的工作空間",
      hostComputer: "主機",
      hostHint: "運行您的應用程式",
      pairedDevice: "配對裝置",
      pairedHint: "查看並互動",
    },
    pairCode: {
      title: "與六位數代碼配對",
      helper:
        "輸入主機配對裝置設定中顯示的六位數代碼。主機和該設備必須能夠到達 Amble 繼電器。",
      code: "配對碼",
      nearby: "附近的電腦",
      refreshNearby: "刷新附近的計算機",
      hostAddress: "主機位址",
      pair: "一對",
      pairing: "配對...",
      nearbyUnavailable: "附近搜尋不可用。手動輸入伺服器位址。",
      enterCode: "輸入六位數的配對碼。",
      chooseNearby: "選擇附近的伺服器或輸入其位址。",
      fullAccessUnavailable: "在此版本中完全存取配對不可用。",
    },
    connect: {
      yourComputers: "你的電腦",
      accountWaitingForSignOut:
        "一旦早期註銷到達此計算機，Amble 將連接您的帳戶。",
      yourComputersHint: "尋找登入您帳戶的電腦。",
      nearbySearch: "附近搜尋",
      nearbySearchHint: "尋找本機網路上的電腦。",
      direct: "直接連接",
      waiting: "正在等待您的電腦...",
      offline:
        "這台計算機處於離線狀態。在Amble中重新連接，或選擇下面的另一台電腦。 （ONBOARDING_HOST_UNAVAILABLE）",
      retry: "重試連接",
      introDesktop:
        "項目可以在該電腦上的桌面應用程式中運行。連接另一台電腦以存取其項目和應用程式。",
      introDevice: "連接電腦以從此裝置存取其項目和應用程式。",
      later: "您可以稍後從項目進行連線。",
      saved: "已儲存的計算機",
      noSaved: "尚未儲存的計算機。",
      openAmble: "在電腦上開啟 Amble，然後選擇下面的連接方式。",
      otherWays: "其他連接方式",
      skip: "或不連接繼續",
      continueHere: "繼續使用這台計算機",
      saveFailed: "無法儲存所選主機。 （ONBOARDING_STORAGE_UNAVAILABLE）",
      statusOffline: "離線",
      statusNearby: "附近",
      statusConnected: "已連線",
    },
    project: {
      connectFirst: "首先連接您的計算機",
      waiting: "等待你的電腦。一旦上線，您的資料夾就會出現。",
      goBack: "返回上一步並連接計算機，然後選擇要開啟的資料夾。",
      skip: "沒有項目就繼續",
      ready_one: "✓ {{count}} 專案準備就緒",
      ready_other: "✓ {{count}} 專案準備就緒",
      openMore: "您可以稍後從項目清單中開啟更多資料夾。",
      addFolder: "新增另一個資料夾",
      chooseAny:
        "選擇任何包含程式碼的資料夾。 Amble 將其作為一個項目打開，您可以返回。",
      choose: "選擇一個資料夾",
    },
    setupGuide: {
      title: "設定指南",
      hint: "連接裝置、設定 AI 並從上次中斷的地方繼續。",
      open: "打開",
      openLabel: "開啟設定指南",
      loadFailed: "無法載入安裝進度。 （ONBOARDING_STORAGE_UNAVAILABLE）",
    },
    invite: {
      hostHeading: "主持人邀請",
      developerHeading: "開發者邀請",
      appHeading: "應用程式邀請",
      teamHeading: "團隊邀請",
      linkHeading: "邀請連結",
      ownerBody:
        "接受將 Amble 連接到該主機。繼續在瀏覽器中立即使用 Amble，或開啟 Amble 進行完全本機存取。",
      developerBody: "繼續在瀏覽器中接受開發人員對擁有者所選項目的存取權限。",
      viewerBody:
        "接受以開啟共享應用程式。開啟 Amble 或 Amble 行動應用程式進行儲存。只有當主機在此電腦上提供此應用程式時，瀏覽器才能開啟它。",
      teamBody:
        "接受加入該團隊的共享應用程式。開啟 Amble 或 Amble 行動應用程式來儲存它們。只有當主機在此電腦上提供這些應用程式時，瀏覽器才能開啟它們。",
      linkInvalid:
        "RELAY_LINK_INVALID · 此邀請連結遺失或無效。向樓主索取一個新的鏈接，然後再次打開。",
      teamExpired:
        "TEAM_INVITE_EXPIRED · 此團隊邀請已過期。向主持人索取新的邀請函並再次開啟。",
      opening: "打開Amble…",
      notInstalledMobile:
        "該設備上似乎未安裝 Amble。安裝 Amble 應用程序，或繼續在瀏覽器中操作。",
      notInstalledDesktop:
        "此計算機上似乎未安裝 Amble。從下面下載，或繼續在瀏覽器中繼續。",
      connectFailed:
        "RELAY_LINK_CONNECT_FAILED · 無法接受此邀請。它可能已過期、已被使用或已被撤銷。向樓主索取新連結。",
      openAmble: "開啟Amble",
      continueBrowser: "在瀏覽器中繼續",
      hintMobile: "建議：為您的手機安裝 Amble 應用程序，或在瀏覽器中繼續。",
      hintDesktop: "建議：安裝Amble以連接此主機並繼續在此電腦上工作。",
      hideDownloads: "隱藏下載",
      getAmble: "獲取Amble",
      allDownloads: "所有下載和發行說明",
      acceptTeamBody:
        "接受以保存對此團隊共享應用程式的存取權限。這不會新增主機或授予對其文件、終端或代理的存取權限。",
      acceptAppBody:
        "接受以保存對共享應用程式的存取權限。這不會新增主機或授予對其文件、終端或代理的存取權限。",
      accepting: "接受邀請...",
      saved: "應用程式存取權限已儲存。",
      accept: "接受應用程式邀請",
      checkSaved: "檢查已儲存的應用程式",
      missing:
        "PREVIEW_INVITATION_INVALID · 此邀請遺失或無效。向主持人請求新的應用程式邀請並再次開啟。",
      clientUnavailable:
        "PREVIEW_CLIENT_UNAVAILABLE · 此版本的 Amble 無法在此裝置上儲存應用程式存取權限。沒有發送任何內容。在電腦上的 Amble 中開啟此邀請。",
      uncertain:
        "PREVIEW_PAIRING_FAILED · 無法確認接受。首先檢查已儲存的應用程式。如果應用程式遺失，請檢查主持人是否在線上並要求新的邀請。該連結不會自動重試。",
      diagnostic: "診斷：{{code}} 處 {{stage}}。",
    },
    sessions: {
      subtitle: "您跨專案和計算機的對話",
      loadFailed: "無法載入會話",
    },
    legal: {
      licenses: "第三方許可",
      scope: "已識別組件的注意事項。這不是打包依賴項的完整清單。",
      loading: "正在載入捆綁通知...",
      unavailable: "LEGAL_NOTICES_UNAVAILABLE：無法讀取捆綁的通知。",
      privacy: "隱私權政策",
    },
    share: {
      titleProject: "分享項目",
      titleApp: "分享應用程式",
      subtitleProject: "邀請某人參與該專案。",
      subtitleApp: "邀請某人使用此電腦上的應用程式。",
      modeViewer: "觀眾",
      modeDeveloper: "開發商",
      loadingApps: "正在載入應用程式...",
      appsUnreachable:
        "無法存取內建主機來列出應用程式。確保主機顯示已連線。 （PAIR_DEVICE_HOST_UNAVAILABLE）",
      chooseApp:
        "在「共享應用程式」下拉清單中選擇供檢視者使用的應用程式，然後重新開啟此表單。",
      chooseAppHere: "該項目有多個應用程式。選擇要分享的一個。",
      noApp:
        "此工作區沒有準備好的應用程式可供共用。在此專案中準備應用程式預覽，然後重試。",
      manage: "管理設備和應用程式",
      badgeDeveloper: "開發者存取",
      badgeApp: "僅應用程式訪問",
      shareAs: "分享為",
      appPrivate:
        "他們可以使用這個應用程式。代理、原始檔、終端機和電腦設定保持私密。",
      appUnavailable:
        "該應用程式不可用。在電腦上啟動或準備它，然後重新開啟共用應用程式。",
      nameDeveloper: "開發商名稱（必填）",
      nameApp: "指定人員或設備的名稱（必填）",
      nameDeveloperA11y: "開發者名稱，必填",
      nameAppA11y: "人名或設備名稱，必填",
      enableHint: "輸入名稱以啟用 {{action}}",
      placeholderDeveloper: "例如亞歷克斯",
      placeholderApp: "例如亞歷克斯的電話",
      hintDeveloper: "輸入開發者名稱以建立邀請。",
      hintApp: "輸入人員或裝置名稱以建立邀請。",
      lifetimeDeveloper: "開發者邀請有效一次，5 分鐘後過期。",
      lifetimeApp: "邀請連結有效一次，5 分鐘後失效。",
      streamHeading: "讓他們透過手機或瀏覽器使用它",
      streamBody:
        "共享應用程式將在 Amble 應用程式中開啟。選擇直播串流，讓觀眾在自己的裝置上隨時隨地使用它。",
      viewOnly: "僅在 Amble 中查看",
      streamIncluded: "此邀請包括直播，以便觀看者可以與應用程式互動。",
      developerScope:
        "他們可以從事這個專案{{project}}，包括來源、代理商和終端。其他項目和電腦設定保持私密。",
      loadingProjects: "正在載入專案…",
      projectsUnreachable:
        "無法存取內建主機來列出項目。重新連接它，然後重新開啟此工作表。 （PAIR_DEVICE_HOST_UNAVAILABLE）",
      projectUnavailable:
        "該項目不可供開發者共享。重新連接內建主機，然後重新開啟此工作表。 （PAIR_DEVICE_HOST_UNAVAILABLE）",
      developerInvitation: "開發者邀請",
      developerResultHint: "在開發人員的裝置上開啟此連結。五分鐘內有效一次。",
      developerLinkLabel: "開發者邀請連結",
      copyLink: "拷貝連結",
      qrLabel: "{{title}} 的邀請 QR 代碼",
      qrCaption: "掃描Amble中的此代碼以開啟{{title}}。",
      appLinkLabel: "應用程式邀請連結",
      createAnother: "分享另一個邀請",
      createFirst: "分享邀請",
    },
  },
} satisfies Record<SupportedLocale, PhoneAuditTree>;

/** Compose the phone-audit namespace beside a locale's existing resources. */
export const withPhoneAudit = <Resource extends object>(
  resource: Resource,
  locale: SupportedLocale,
) => ({ ...resource, phoneAudit: phoneAuditResources[locale] });
