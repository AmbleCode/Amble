/** Spanish translation of the mobile (Google Play / App Store) Publish workflow. */
export const storePublishEs = {
  loadingLocal: "Cargando opciones de compilación local…",
  title: "Publicar",
  unavailable:
    "Publicar no está disponible para esta conexión. Pide al propietario del equipo que permita Publicar.",
  trigger: { label: "Publicar este proyecto", text: "Publicar" },
  header: { fallbackProject: "Este proyecto", fallbackComputer: "el equipo seleccionado" },
  destination: { heading: "¿Dónde quieres publicar?", current: "Destino: {{target}}" },
  steps: { setup: "Configuración", review: "Revisión", publish: "Publicación" },
  store: {
    group: "Tienda",
    androidTagline: "Android",
    iosTagline: "iPhone y iPad",
    openPlayConsole: "Abrir Google Play Console",
    openAppStoreConnect: "Abrir App Store Connect",
  },
  disconnected: {
    title: "Conéctate a tu equipo",
    description:
      "La publicación se ejecuta en tu equipo. Vuelve a conectarte para continuar; tus ajustes se conservan aquí.",
  },
  source: {
    label: "Compilar desde",
    saved: "Tu opción predeterminada para este proyecto se guarda en este dispositivo.",
    locked: "Espacio de trabajo actual sincronizado en este Mac",
    currentTitle: "Espacio de trabajo actual",
    currentHint: "Usa los archivos en los que trabajas ahora.",
    branchTitle: "Otra rama",
    branchHint:
      "Cambia este espacio de trabajo a la rama seleccionada antes de compilar. Primero confirma (commit) los cambios locales.",
  },
  branch: {
    loading: "Buscando ramas...",
    none: "Este proyecto no tiene ramas de git, así que no hay nada desde donde publicar. Conéctalo primero a git o publica el árbol actual.",
    chooseLabel: "Elige una rama desde la que publicar",
    searchPlaceholder: "Buscar ramas",
    noMatch: "Ninguna rama coincide",
    choose: "Elegir una rama",
  },
  consent: {
    title: "¿Leer la configuración de este proyecto?",
    body: "Publish solo puede comprobar la identidad de la app y los ajustes de publicación ejecutando el código de configuración de este proyecto. Amble lo pregunta una vez por proyecto y de nuevo cuando cambia app.config.js o app.config.ts.",
    action: "Leer configuración",
  },
  status: { done: "Listo", manual: "Paso manual", todo: "Pendiente" },
  link: {
    openDocs: "Abrir documentación",
    openFailed: "No se pudo abrir el navegador. Abre {{url}} manualmente.",
    storeOpenFailed: "No se pudo abrir la tienda. Abre {{url}} en tu navegador.",
  },
  entry: {
    saving: "Guardando...",
    androidIdLabel: "Nombre de paquete de Google Play",
    iosIdLabel: "Identificador de paquete de App Store",
    saveAppId: "Guardar ID de la app",
    appIdHint:
      "Este ID permanente vincula las compilaciones con tu ficha de la tienda. Usa el mismo ID que tu app existente o elige uno para una app nueva.",
    credentialPlaceholder: "Pega el contenido de la clave JSON",
    credentialHint:
      "Esta clave permite que tu equipo suba archivos a tu cuenta de la tienda. Se queda en ese equipo y se excluye de los commits.",
    credentialLabel: "JSON de credenciales de la tienda",
    saveKey: "Guardar clave",
  },
  prereq: {
    helpLabel: "Ayuda con {{label}}",
    next: "Siguiente: {{fix}}",
    openGuide: "Abrir guía",
    moreDetail: "Más detalles",
    lessDetail: "Menos detalles",
    installing: "Instalando...",
    back: "Atrás",
    whatIsNeeded: "Qué hace falta",
  },
  running: {
    title: "Compilando y subiendo…",
    body: "Tu equipo está preparando la compilación firmada y enviándola a {{store}}. Puede tardar varios minutos.",
    keepRunning:
      "Mantén Amble y tu equipo en ejecución. Puedes cerrar esta hoja y volver para ver el resultado.",
  },
  uncertain: {
    title: "Esperando confirmación",
    checkStore: "Revisar la tienda",
    resolved: "Ya lo revisé: la publicación se detuvo",
  },
  failed: {
    title: "La publicación necesita atención",
    saved: "Tus ajustes están guardados. Volver a comprobar no iniciará otra subida.",
    retry: "Comprobar y reintentar",
  },
  setup: {
    finish_one: "Terminar la configuración · {{count}} pendiente",
    finish_other: "Terminar la configuración · {{count}} pendientes",
    oneMore: "Un paso más antes de publicar",
    completeOnce:
      "Complétalos una sola vez. Amble reutilizará tus ajustes guardados en futuras actualizaciones.",
    updating: "Actualizando la configuración…",
    checking: "Comprobando la configuración…",
    showingLast: "Se muestra la última comprobación mientras Amble busca cambios.",
    checklist: "Lista de configuración",
    checkAgain: "Comprobar de nuevo",
    saving: "Guardando la configuración…",
    incomplete: "La configuración está incompleta",
    reconnect: "Vuelve a conectarte a tu equipo",
    remaining_one: "Falta {{count}} paso de configuración",
    remaining_other: "Faltan {{count}} pasos de configuración",
    continueToReview: "Continuar a la revisión",
  },
  result: {
    title: "Subida completada",
    ios: "Tu compilación está lista para procesarse en App Store Connect. Revísala allí antes de publicarla.",
    another: "Publicar otra actualización",
    done: "Listo",
  },
  ready: {
    title: "Listo para publicar",
    titleUpdate: "Listo para publicar una actualización",
    settings: "Tus ajustes guardados están listos. Revisa el destino y publica.",
    chooseTrack: "Elige un canal de lanzamiento en el siguiente paso",
    storeProcessing: "Procesamiento de la tienda",
    fromBranch: "Desde la rama {{branch}}",
    fromWorkspace: "Desde tu espacio de trabajo actual, incluidos los cambios locales",
    versionBump: "La versión de Android aumentará con esta subida.",
    androidNext: "Continúa para elegir el canal y revisar el lanzamiento. Todavía no se sube nada.",
    iosNext: "Publicar compila y sube tu app para que la tienda la procese.",
  },
  review: {
    heading: "Elige tu lanzamiento",
    intro: "Revisa quién puede recibir esta compilación antes de publicar.",
    trackLabel: "Canal de Google Play",
    afterUpload: "Después de la subida",
    internalOnly:
      "Este equipo solo admite borradores internos. Actualiza Amble en el equipo para elegir otro canal o enviar un lanzamiento.",
    draftTitle: "Guardar como borrador",
    draftHint: "Termina el lanzamiento en Play Console.",
    submitTitle: "Enviar lanzamiento",
    submitHint: "Se publica tras las revisiones obligatorias de Google.",
    ack: "Entiendo que esto envía un lanzamiento público de producción, que puede estar disponible tras la aprobación de Google Play.",
    confirmDraft: "Subir borrador",
    confirmSubmit: "Enviar lanzamiento",
    confirmProduction: "Enviar lanzamiento de producción",
    confirmIos: "Crear lanzamiento",
    backToReview: "Volver a la revisión",
    effectIos:
      "Al publicar se compila el .ipa de App Store en este Mac y se sube para procesarlo en App Store Connect.",
    effectIosUpload: "Tu compilación se subirá para procesarse en App Store Connect.",
    effectDraft: "Al publicar se compila y se sube un borrador. No hace pública tu app.",
    effectSubmit:
      "Google Play puede requerir una revisión o configuración adicional antes de que este lanzamiento esté disponible.",
  },
  tracks: {
    internal: "Pruebas internas",
    alpha: "Pruebas cerradas",
    beta: "Pruebas abiertas",
    production: "Producción",
    internalHint: "Tus probadores internos",
    alphaHint: "Los grupos de prueba que selecciones",
    betaHint: "Cualquiera que pueda unirse a tu prueba",
    productionHint: "Tu audiencia de Google Play",
  },
  summary: {
    destination: "Destino",
    googlePlayTrack: "Google Play · {{track}}",
    appId: "ID de la app",
    appIdMissing: "Este equipo no lo informa",
    version: "Versión actual",
    versionCode: "Código de versión actual",
    atBuild: "Lo determina el proyecto al compilar",
    willIncrement:
      "El proceso de lanzamiento del proyecto aumenta el código de versión antes de compilar. La compilación confirma el código final.",
    staticNote:
      "Los valores de versión proceden de la configuración estática del proyecto. Los ajustes dinámicos de compilación pueden sustituirlos.",
    buildSource: "Origen de la compilación",
    branchValue: "Rama: {{branch}}",
    workspaceValue: "Espacio de trabajo actual",
    workspaceBranchValue: "Espacio de trabajo actual · {{branch}}",
    dirty:
      "Tu espacio de trabajo tiene cambios sin confirmar. Una compilación del espacio de trabajo actual los incluye.",
    release: "Lanzamiento",
    releaseIos: "Subir para su procesamiento en App Store Connect",
    releaseDraft: "Borrador · no se publica a los usuarios",
    releaseSubmit: "Enviar · sujeto a la revisión de Google Play",
    androidNote:
      "La ficha de la tienda, las capturas, los países y los grupos de probadores existentes se mantienen como están configurados en Play Console. Un lanzamiento de producción enviado llega a toda la audiencia configurada, no a un porcentaje escalonado.",
    iosNote:
      "Revisa la compilación procesada y los requisitos de envío en App Store Connect antes de publicar.",
  },
  androidResult: {
    draft:
      "Tu compilación es un borrador en el canal {{track}}. Aún no es pública. Revísala y publícala en Google Play Console.",
    submitted:
      "Tu compilación se envió a {{track}}. La revisión de Google Play, los ajustes de publicación y la elegibilidad del canal determinan cuándo estará disponible. Consulta su estado en Google Play Console.",
  },
  messages: {
    signing:
      "Falló la firma. Revisa la configuración de firma de lanzamiento de la app y la clave de subida, y vuelve a revisar e intentarlo.",
    access:
      "El destino rechazó el acceso. Revisa la cuenta de la tienda, la clave guardada y los permisos de publicación, y vuelve a revisar e intentarlo.",
    build:
      "Falló la compilación. Corrige los errores de compilación del proyecto en tu equipo y vuelve a revisar e intentarlo.",
    stopped:
      "La publicación se detuvo antes de terminar. Revisa la compilación del proyecto y los ajustes de destino en tu equipo, y vuelve a revisar e intentarlo.",
    connectFirst: "Conéctate a tu equipo y vuelve a comprobar. Tus ajustes están guardados.",
    releaseUnconfirmed:
      "Este equipo no pudo confirmar el destino de lanzamiento seleccionado. Actualiza Amble en el equipo y vuelve a comprobar antes de publicar.",
    checkFailed:
      "No se pudo comprobar este proyecto. Vuelve a conectarte a tu equipo y comprueba de nuevo. No se inició ninguna publicación.",
    consentFailed:
      "No se pudo leer la configuración de este proyecto. Vuelve a conectarte al ordenador e inténtalo de nuevo.",
    saveFailed:
      "No se pudo guardar esta información. Vuelve a conectarte a tu equipo e inténtalo de nuevo.",
    installing: "Instalando la herramienta de subida en tu equipo…",
    installUnconfirmed:
      "No se pudo confirmar la instalación. Revisa los requisitos antes de intentar instalar de nuevo.",
    trackUnconfirmed:
      "La subida terminó, pero el equipo no confirmó el canal ni el estado de lanzamiento seleccionados. Revisa Google Play Console antes de iniciar otra subida.",
    resultUnconfirmed:
      "El equipo no ha confirmado el resultado. Es posible que el lanzamiento siga en curso. Revisa la tienda y el equipo antes de iniciar otra subida.",
    appIdInvalid:
      "Usa un ID de app como com.tuempresa.app. En Android, cada parte debe empezar por una letra.",
    keyTooLarge: "Esta clave es demasiado grande. Pega solo el archivo de clave JSON de la tienda.",
    keyIncomplete: "Pega la clave JSON completa, incluidas las llaves de apertura y cierre.",
    keyNotObject: "Pega el objeto de clave JSON que descargaste de la tienda.",
    keyNeeds: "Esta clave necesita {{fields}}. Comprueba que copiaste el archivo completo.",
  },
  host: {
    appIdentity: "Identidad de la app",
    pushWork: "Sube tu trabajo",
    credentials: "Credenciales de {{store}}",
    androidProject: "Proyecto de Android",
    androidTools: "Herramientas de compilación de Android",
    releaseSigning: "Firma de lanzamiento",
    appleHardware: "Hardware de Apple",
    iosBuild: "Compilación de iOS",
    identityOk: "Este proyecto se publica como {{identifier}}.",
    identityMissing: "Este proyecto aún no tiene identificador de paquete ni nombre de paquete.",
    identityFixAndroid:
      "Define expo.android.package en app.json (o app.config.js) y vuelve a comprobar.",
    identityFixIos:
      "Define expo.ios.bundleIdentifier en app.json (o app.config.js) y vuelve a comprobar.",
    identityDynamic:
      "La identidad de la app de este proyecto depende de una configuración ejecutable.",
    identityDynamicFix:
      "Abre Publicar en un cliente de Amble actualizado para leer la configuración de este proyecto y comprobar el lanzamiento.",
    gitOk: "Tu trabajo se confirmará y se subirá a {{target}}.",
    gitNoRemote: "Este proyecto no tiene un remoto de git al que subir.",
    gitNone: "Este proyecto no está conectado a git.",
    gitFix: "Conecta el proyecto a un remoto de git o elige publicar el árbol actual.",
    fastlaneOk: "La herramienta de subida, fastlane, está instalada en este equipo.",
    fastlaneMissing: "La herramienta de subida, fastlane, no está instalada en este equipo.",
    fastlaneFix:
      "Instala fastlane una sola vez (gratuito y de código abierto) y vuelve a comprobar. Ejecuta: {{command}}",
    credentialsOk: "Hay un archivo de credenciales de {{store}} conectado a este proyecto.",
    credentialsMissing: "No hay credenciales de {{store}} conectadas a este proyecto.",
    credentialsFix:
      "Coloca {{file}} en .amble/store/ dentro del proyecto o apunta {{env}} hacia él. Mantén las credenciales fuera de los commits.",
    androidProjectGenerated: "El proyecto nativo de Android está generado.",
    androidProjectWillGenerate:
      "El proyecto nativo de Android se generará antes de la compilación.",
    toolsOk: "Hay un JDK y el SDK de Android disponibles en este equipo.",
    toolsMissing: "Las herramientas de compilación de Android no están disponibles en este equipo.",
    toolsFix: "Instala un JDK y el SDK de Android, y vuelve a comprobar.",
    signingOk: "Hay una configuración de firma de lanzamiento con un keystore de subida real.",
    signingMissing:
      "Este proyecto no tiene firma de lanzamiento de Android, así que la compilación se firmaría en modo debug y Play la rechazaría.",
    signingFix:
      "Añade un signingConfig de lanzamiento con tu keystore de subida (no debug.keystore) en android/app/build.gradle.",
    hostOk: "Este Mac puede firmar y subir la compilación de iOS.",
    hostManual: "Las compilaciones de iOS deben firmarse y subirse desde un Mac.",
    hostFix: "Ejecuta Amble en un Mac para compilar y subir esta app.",
    iosReadyGenerated:
      "Xcode archivará y exportará el .ipa de App Store. El proyecto nativo de iOS está generado.",
    iosReadyWillGenerate:
      "Xcode archivará y exportará el .ipa de App Store. El proyecto nativo de iOS se generará antes de la compilación.",
    iosMissing:
      "Se necesitan Xcode y sus herramientas de línea de comandos para compilar y firmar la app de iOS.",
    iosFix:
      "Instala Xcode, ábrelo una vez e inicia sesión con tu Apple ID; después vuelve a comprobar.",
    reasonNoIdentity:
      "Este proyecto aún no tiene su propio identificador de paquete ni nombre de paquete.",
    nextNoIdentity:
      "Define el identificador de la app en los ajustes del proyecto e inténtalo de nuevo.",
    reasonNoArtifact: "Todavía no hay una compilación firmada que enviar.",
    nextNoArtifact: "Primero genera un artefacto para la tienda y luego envía ese archivo.",
    reasonArtifactMissing: "No se encontró el archivo de la compilación firmada.",
    nextArtifactMissing: "Vuelve a generar el artefacto y envía el archivo nuevo.",
    reasonNeedsMac: "Las subidas de iOS necesitan hardware de Apple para entregar la compilación.",
    nextNeedsMac: "Ejecútalo en un Mac. Consulta {{doc}}.",
    reasonNoFastlane:
      "La herramienta de subida a la tienda, fastlane, no está instalada en este equipo.",
    nextNoFastlane:
      "Instala fastlane una sola vez (gratuito y de código abierto) e inténtalo de nuevo.",
    nextConnectCredentials: "Conecta tus credenciales de la tienda e inténtalo de nuevo.",
    reasonConfigCode:
      "No se comprobó la identidad de la app de este proyecto porque su configuración ejecuta código del proyecto.",
    nextConfigCode:
      "Abre Publicar en un cliente de Amble actualizado para leer la configuración de este proyecto y comprobar el lanzamiento.",
    savedCredential: "Guardado en .amble/store/{{file}} en este equipo. Nunca se sube an Amble.",
    savedIdentityAndroid: "Se guardó {{identifier}} como expo.android.package en app.json.",
    savedIdentityIos: "Se guardó {{identifier}} como expo.ios.bundleIdentifier en app.json.",
    credentialNotJson:
      "Eso no es un JSON válido. Pega el archivo de clave completo, incluidas las llaves.",
    credentialNotKey: "Ese JSON no es un archivo de clave. Pega el objeto que descargaste.",
    credentialMissingFields:
      "A esta clave le faltan {{fields}}. Comprueba que descargaste el archivo correcto.",
    noAppJson:
      "No se encontró app.json en este proyecto. Crea uno o define la identidad con app.config.js.",
    appJsonNotObject: "app.json no contiene un objeto JSON.",
    appJsonInvalid: "app.json no es un JSON válido. Corrígelo e inténtalo de nuevo.",
  },
  screenshots: {
    prepare: "1. Prepara las pruebas de capturas",
    iosOne:
      "En un Mac, genera el proyecto nativo de iOS si hace falta. En Xcode, crea un target de UI Test y comparte su scheme.",
    iosTwo:
      "Añade SnapshotHelper.swift de Fastlane y la prueba inicial a ese target. Edita el Snapfile con la ruta de tu ios/*.xcworkspace, el scheme compartido y los nombres de los simuladores instalados. La prueba llama a setupSnapshot antes de iniciar y captura la pantalla de inicio; añade navegación para capturar más pantallas.",
    androidOne:
      "Primero genera el proyecto nativo de Android. En Expo, ejecuta npx expo prebuild --platform android. Este paso no sube ningún lanzamiento.",
    androidTwo:
      "Añade las dependencias de screengrab y de pruebas de AndroidX, AndroidJUnitRunner y los permisos de capturas en debug que describe la guía. Define el paquete y MainActivity en la prueba inicial.",
    androidThree:
      "Compila la app de debug y las pruebas de instrumentación con las tareas assembleDebug y assembleAndroidTest de Gradle. Define app_package_name, app_apk_path y tests_apk_path en el Screengrabfile, y luego inicia un emulador o conecta un dispositivo autorizado.",
    preview:
      "Previsualiza cada plantilla antes de crearla. Los archivos existentes se conservan. Regenerar las carpetas nativas puede borrar las pruebas; mantén tu configuración bajo control de versiones.",
    openGuide: "Abrir la guía de configuración de Fastlane",
    linkFailed: "No se pudo abrir la guía. Revisa la conexión del navegador e inténtalo de nuevo.",
    captureFrame: "2. Captura · 3. Marco (opcional)",
    captureText:
      "La captura ejecuta tus pruebas con los idiomas y dispositivos configurados. El marco usa ImageMagick y descarga los marcos de dispositivo la primera vez. Las imágenes de iOS están en fastlane/screenshots; las de Android, en fastlane/metadata/android.",
    reviewUse: "4. Revisa y usa en la ficha de la tienda",
    reviewIos:
      "Revisa las imágenes capturadas en el Mac. En Subir, activa Subir capturas al subir a App Store Connect. Las imágenes de App Store con marco necesitan un Framefile.json con un fondo y las dimensiones de salida que exige la tienda.",
    reviewAndroid:
      "Revisa las imágenes capturadas en el equipo y luego añádelas a tu ficha de Google Play en Play Console. La acción de lanzamiento de Android de Amble sube la compilación; los cambios de capturas y de la ficha se hacen en Play Console.",
  },
  guide: {
    "app-identity": {
      title: "Define la identidad de la app",
      p1: "Cada lanzamiento en una tienda necesita el identificador de paquete (Apple) o el nombre de paquete (Google Play) propio del proyecto. Debe coincidir con la app que ya creaste en la tienda.",
      p2: "En app.json, define expo.android.package para Google Play y expo.ios.bundleIdentifier para App Store. No reutilices la identidad de otra app.",
      p3: "Después de definirlo, haz una compilación nueva para que el identificador quede incluido en la app.",
      link1: "Referencia de configuración de apps de Expo",
    },
    "git-source": {
      title: "Publicar desde una rama",
      p1: "Publicar el árbol actual no requiere git. Publicar desde una rama requiere que el proyecto sea un repositorio git con esa rama disponible: Amble cambia a la rama y compila su estado confirmado.",
      p2: "Amble nunca cambia de rama si el árbol de trabajo tiene cambios sin confirmar. Confírmalos o guárdalos con stash primero, o publica el árbol actual.",
      p3: "Tus credenciales de la tienda permanecen en .amble/ dentro del proyecto; Amble nunca las incluye en un commit.",
      link1: "Remotos de git",
    },
    "install-fastlane": {
      title: "Instala fastlane",
      p1: "fastlane es la herramienta gratuita y de código abierto que sube tu compilación firmada a Google Play o App Store Connect. Se ejecuta en tu equipo y no necesita una cuenta de Amble.",
      p2: "Requiere Ruby 3.1 o posterior. En macOS, lo más sencillo es Homebrew, que incluye su propio Ruby: ejecuta brew install fastlane. Donde ya tengas Ruby, ejecuta gem install fastlane.",
      p3: "Comprueba que funcionó con fastlane --version y vuelve aquí para comprobar de nuevo. Amble puede ejecutar la instalación por ti cuando detecta un gestor de paquetes compatible.",
      link1: "Guía de instalación de fastlane",
      link2: "Proyecto fastlane (MIT)",
    },
    "play-credentials": {
      title: "Conecta Google Play",
      p1: "Abre Play Console, ve a Detalles de la cuenta y anota el ID del proyecto de Google Cloud que aparece allí.",
      p2: "En ese proyecto de Google Cloud, habilita la API de Google Play Android Developer, crea una cuenta de servicio y descarga su clave JSON.",
      p3: "En Play Console, abre Usuarios y permisos e invita al correo de la cuenta de servicio. Concédele permisos de lanzamiento.",
      p4: "Guarda el JSON descargado como .amble/store/play-service-account.json dentro del proyecto o apunta la variable de entorno SUPPLY_JSON_KEY hacia él. Mantén este archivo fuera de los commits.",
      p5: "Puedes verificar la clave con fastlane run validate_play_store_json_key json_key:<path>.",
      link1: "Configuración de Play en fastlane",
      link2: "Abrir Google Play Console",
    },
    "apple-credentials": {
      title: "Conecta App Store Connect",
      p1: "En App Store Connect, abre Usuarios y acceso, luego Integraciones, luego API de App Store Connect, y crea una clave de equipo con acceso de subida.",
      p2: "Anota el Issuer ID y el Key ID, y descarga el archivo .p8. Apple solo permite descargarlo una vez, así que guárdalo en un lugar seguro.",
      p3: "Combina key_id, issuer_id y el contenido del .p8 en un solo archivo JSON. Guárdalo como .amble/store/asc-api-key.json o apunta ASC_API_KEY_PATH hacia él.",
      p4: "Es una clave de subida. No es la clave de compras dentro de la app ni la contraseña de tu Apple ID.",
      link1: "Uso de la API de App Store Connect",
      link2: "Abrir App Store Connect",
    },
    "android-signing": {
      title: "Configura la firma de lanzamiento",
      p1: "Google Play rechaza un bundle firmado con el keystore de debug, así que el proyecto necesita su propio keystore de subida. Guarda el keystore y sus contraseñas en un lugar seguro; si los pierdes, no podrás actualizar la app.",
      p2: "Genera uno con keytool, añade un signingConfig de lanzamiento que apunte al storeFile en android/app/build.gradle y úsalo desde el build type de release.",
      p3: "Amble se niega a compilar mientras solo exista la configuración debug de la plantilla, porque el bundle resultante no sería aceptado.",
      link1: "Credenciales locales de Expo",
      link2: "Firma de apps de Android",
    },
    "android-toolchain": {
      title: "Instala las herramientas de compilación de Android",
      p1: "Una compilación de lanzamiento necesita un JDK y el SDK de Android. Android Studio instala ambos en un solo paso.",
      p2: "Android Studio define ANDROID_HOME por ti. Si instalaste el SDK de otra forma, define ANDROID_HOME o ANDROID_SDK_ROOT para que Gradle lo encuentre.",
      p3: "Amble reutiliza el Gradle wrapper del proyecto, así que no necesitas instalar Gradle por separado.",
      link1: "Instalar Android Studio",
    },
    "ios-build": {
      title: "Compila iOS en este Mac",
      p1: "Apple exige que las compilaciones de iOS se firmen y se suban desde un Mac. Amble ejecuta la compilación aquí y luego sube el .ipa de App Store.",
      p2: "Instala Xcode y sus herramientas de línea de comandos, abre Xcode una vez e inicia sesión con tu Apple ID. Amble usa la firma automática de Xcode, así que no necesitas exportar certificados ni perfiles.",
      p3: "Amble incrementa expo.ios.buildNumber antes de cada lanzamiento para que App Store Connect acepte una subida repetida. La clave de App Store Connect sube la compilación; no la firma.",
      link1: "Firma de código en fastlane",
      link2: "Introducción a las compilaciones de Expo",
    },
    "build-android": {
      title: "Compila y sube el bundle",
      p1: "Amble incrementa expo.android.versionCode, genera el proyecto nativo si falta y ejecuta por ti la compilación de lanzamiento de Gradle.",
      p2: "La compilación produce un .aab en android/app/build/outputs/bundle/release/app-release.aab.",
      p3: "Las subidas empiezan en el canal interno como lanzamiento en borrador. Pasa a producción como un paso aparte y deliberado cuando lo hayas probado.",
      link1: "Canales de lanzamiento de Google Play",
    },
  },
} as const;
