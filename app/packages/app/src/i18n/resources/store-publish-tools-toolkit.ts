/** Publish desktop-release, custom-script and release-tools copy. Merged under `storePublishTools`. */
export const storePublishToolsToolkitResources = {
  en: {
    toolkit: {
      targets: {
        mobile: "Mobile",
        desktop: "Desktop",
        web: "Web",
        custom: "Custom",
        local: "Local",
      },
      tracks: {
        internal: "Internal",
        alpha: "Alpha",
        beta: "Beta",
        production: "Production",
      },
      releaseStatuses: {
        draft: "Draft",
        completed: "Completed",
        halted: "Halted",
        inProgress: "In progress",
      },
      statusWords: {
        draft: "draft",
        completed: "completed",
        halted: "halted",
        inProgress: "in progress",
      },
      groups: {
        upload: {
          label: "Upload",
          description: "Send a build to the store for processing.",
        },
        testFlight: {
          label: "TestFlight",
          description: "Distribute a build to your TestFlight testers.",
        },
        qualityChecks: {
          label: "Quality checks",
          description: "Validate metadata and credentials before you ship.",
        },
        codeSigning: {
          label: "Code signing",
          description: "Manage the certificates and profiles a build needs.",
        },
        screenshots: {
          label: "Screenshots",
          description:
            "Capture and prepare screenshots for the App Store and other destinations.",
        },
        versioning: {
          label: "Versioning",
          description:
            "Read the store build numbers this project already uses.",
        },
      },
      actions: {
        android_supply: {
          label: "Upload to Google Play",
          hint: "Uploads the build to a Play track with the chosen release status.",
        },
        ios_deliver: {
          label: "Upload to App Store Connect",
          hint: "Uploads the .ipa with metadata and screenshots, optionally submitting for review.",
        },
        ios_pilot: {
          label: "Distribute to TestFlight",
          hint: "Uploads the build to TestFlight. Groups distribute to external testers and may submit Beta App Review.",
        },
        ios_latest_testflight_build_number: {
          label: "Read the latest TestFlight build",
          hint: "Reads the most recent TestFlight build number for the app.",
        },
        ios_precheck: {
          label: "Run precheck",
          hint: "Checks App Store metadata before submission.",
        },
        android_validate_credentials: {
          label: "Validate Play credentials",
          hint: "Checks the Play service-account JSON before an upload.",
        },
        ios_match: {
          label: "Sync code signing",
          hint: "Syncs certificates and provisioning profiles from your signing repository.",
        },
        ios_sigh: {
          label: "Get provisioning profile",
          hint: "Creates or downloads the app's provisioning profile.",
        },
        ios_cert: {
          label: "Get signing certificate",
          hint: "Creates or downloads the app's signing certificate.",
        },
        ios_pem: {
          label: "Get push certificate",
          hint: "Creates or renews the push notification certificate.",
        },
        ios_snapshot: {
          label: "Capture iOS screenshots",
          hint: "Runs the project's UI tests and captures localized screenshots.",
        },
        android_screengrab: {
          label: "Capture Android screenshots",
          hint: "Runs the project's instrumentation tests and captures screenshots.",
        },
        screenshots_frame: {
          label: "Frame screenshots",
          hint: "Adds device frames around captured screenshots.",
        },
        android_track_version_codes: {
          label: "Read Play track version codes",
          hint: "Reads the version codes already used on a Play track.",
        },
      },
      parameters: {
        submitForReview: {
          label: "Submit for review",
          hint: "Sends the build to App Review after upload.",
        },
        automaticRelease: {
          label: "Release automatically",
          hint: "Releases once the store approves it.",
        },
        phasedRelease: {
          label: "Phased release",
          hint: "Rolls out over seven days.",
        },
        uploadMetadata: { label: "Upload metadata" },
        uploadScreenshots: { label: "Upload screenshots" },
        changelog: { label: "Changelog" },
        locales: {
          label: "Locales",
          hint: "Comma-separated, e.g. en-US, fr-FR.",
        },
        devices: { label: "Devices", hint: "Comma-separated device names." },
        testers: { label: "Testers", hint: "Comma-separated email addresses." },
        groups: {
          label: "External testing groups",
          hint: "Comma-separated existing TestFlight groups. This distributes externally and may submit Beta App Review. Add What to Test notes in Changelog and finish review information in App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "An option exceeds the supported length or number of values. Edit the options before running.",
        localeCodes:
          "Use locale codes such as en-US, fr-FR or es-419, separated by commas.",
        simulatorNames:
          "Enter each simulator name on one line, separated by commas.",
        whatToTest:
          "Add What to Test notes in Changelog before distributing to external TestFlight groups.",
        metadataChangelog:
          "When uploading project metadata, put release notes in its release_notes.txt files and leave Changelog empty.",
        projectLane:
          "This project contains a Fastfile or Pluginfile. Move it out of the project before running Amble's curated tools.",
        fastlaneMissing:
          "Fastlane is unavailable on this computer. Return to Publish setup to install it, then check again.",
        hostRejected:
          "The host could not accept these options. Check the options and update Amble on both devices.",
        iosSnapshot:
          "iOS capture did not finish. Check Xcode, the shared UI Test scheme, SnapshotHelper and Snapfile on the Mac, then check again.",
        androidScreengrab:
          "Android capture did not finish. Check the emulator or device, debug and test APKs, and Screengrabfile on the computer, then check again.",
        frame:
          "Framing did not finish. Check ImageMagick, captured images and device frames on the computer, then check again.",
        check:
          "The check did not finish. Check the saved store key and account permissions on the computer, then check again.",
        signingTool:
          "The signing tool did not finish. Check the signing account, certificates and repository on the computer, then check again.",
        upload:
          "The upload did not finish. Check the signed build and store permissions on the computer before running it again.",
        unconfirmedRun:
          "A previous run has not been confirmed. Check the store or computer before running it again.",
        connectionChanged:
          "The connection changed during this run. Check the store or computer before running it again.",
        responseLost:
          "The response was lost. This tool may still be running. Check the store or computer before running it again.",
        toolFinished: "The tool finished.",
        setupUnavailable:
          "Some setup information is unavailable from this computer. Existing starter rows show the last check. Check the connection and Amble versions, then check again.",
        scaffoldFailed:
          "Could not create this starter. Check project write access on the computer.",
        scaffoldWritten:
          "Starter created. Finish the test setup before capturing.",
        scaffoldRefused:
          "The file was preserved. Check whether it already exists or native setup is still missing.",
        scaffoldLost:
          "The response was lost. Check for the file on the computer before creating it again.",
        signingSaved: "Saved on this computer.",
        signingFailed:
          "Could not save the credential. Check its format and project write access.",
        signingUnconfirmed:
          "Could not confirm the save. Check the connection and try again.",
        needMacSigning:
          "Signing certificates are installed into the macOS keychain. Connect to a Mac, then check again.",
        needPlayKey:
          "Connect the Google Play service-account key in Setup, then check again.",
        needAppStoreKey:
          "Connect the App Store Connect API key in Setup, then check again.",
        needSigningRepo:
          "Save a certificates repository in Code signing, then check again.",
        needMatchPassword:
          "Save the match password in Code signing, then check again.",
        needIdentity:
          "This project has no bundle identifier or package name yet. Add it in Setup, then check again.",
        needIdentityNextStep: "Add it in Setup, then check again.",
        needNewerClient:
          "Open Release tools in an updated Amble client to check this project's app identity.",
        needAndroidBundle:
          "No signed Android bundle is in this project yet. Build it in Publish, then run this.",
        needIosArtifact:
          "No signed .ipa is in this project yet. Build it in Publish, then run this.",
        needCapturesForFraming:
          "Capture screenshots first, then frame the output for the selected store.",
        needFramingOutput:
          "Capture screenshots first. Framing reads fastlane/screenshots for iOS or fastlane/metadata/android for Android.",
        needMacForCapture:
          "iOS capture needs a Mac with Xcode. Connect to a Mac, then check again.",
        needIosProject:
          "Generate the native iOS project on your Mac first, then add a UI Test target in Xcode.",
        needSnapfile:
          "Create and edit the Snapfile in Prepare screenshots, then check again.",
        needAndroidProject:
          "Generate the native Android project first (npx expo prebuild --platform android for an Expo project). This does not upload to a store.",
        needScreengrabfile:
          "Create and edit the Screengrabfile in Prepare screenshots, then build the debug app and test APKs.",
        needImageMagick:
          "Install ImageMagick on this computer, then check again. Fastlane downloads device frames on its first run.",
        needXcode:
          "Install Xcode and select its command-line tools on the Mac, then check again.",
        needAndroidDevice:
          "Start an Android emulator or connect and authorize a device, then check again.",
        needAppleSession:
          "Push certificates require an Apple ID session on this computer. App Store Connect API keys cannot authorize pem; sign in with Fastlane on the host first.",
        needProjectForUiTest:
          "Generate the native iOS project before creating a UI test. Then add it to a shared Xcode UI Test scheme.",
        needProjectForInstrumentation:
          "Generate the native Android project before creating an instrumentation test.",
        consentSaved: "Publish can read this project's configuration.",
        consentStale:
          "The configuration changed after you reviewed it. Read it again.",
      },
      common: {
        upload: "Upload",
        back: "Back",
        cancel: "Cancel",
        tryAgain: "Try again",
        checkAgain: "Check again",
        running: "Running...",
        run: "Run",
        ready: "Ready",
        connectTitle: "Connect to publish",
        connectBody:
          "Connect this workspace to your computer, then reopen Publish.",
        requestFailed:
          "The computer couldn't complete this request. Check its connection and your publishing access, then try again.",
        recheck: "I checked the destination — re-check",
        listAnd: " and ",
        loadingDestinations: "Loading destinations...",
        reviewAnotherRelease: "Review another release",
        checkBeforeRetry: "Check destination before retrying",
        publishingFailed: "Publishing failed",
      },
      irreversible: {
        androidSupply:
          "This publishes the Android bundle to the {{track}} track with status {{status}}. It cannot be undone.",
        iosPilot:
          "This uploads and distributes the build to external TestFlight groups, may send it to Apple for Beta App Review, and can notify testers. Complete beta review information in App Store Connect before confirming.",
        generic: "This action cannot be undone.",
        confirmTitle: "Confirm {{label}}",
        confirmUpload: "Confirm upload",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "Windows PC",
          linux: "Linux computer",
          other: "computer",
        },
        signingSign: "Sign and notarize",
        signingSkip: "Skip signing (testing)",
        destUpload: "Build and upload",
        destLocal: "Installers only",
        buildFor: "Build for",
        signing: "Signing",
        unsignedBadge: "Unsigned",
        unsignedNote: "These installers are not signed or notarized.",
        destination: "Destination",
        uploadsTo: "Uploads to {{provider}}.",
        noPublishDestination:
          "This project declares no publish destination. Add one to its electron-builder configuration, or build installers only.",
        genericServer: "Generic server",
        completedTitle: "Desktop release completed",
        installers: "Installers",
        installersIn: "Installers are in {{dir}}.",
        outputFolder: "the project's output folder",
        checkDestination:
          "Check the destination configured by your project for the uploaded release.",
        ackUpload:
          "I understand this builds installers and uploads them to the configured destination.",
        ackLocalUnsigned:
          "I understand these installers are unsigned and only for testing on this computer.",
        ackLocalNoCredentials:
          "I understand this computer has no signing credentials, so the build may be unsigned or fail.",
        ackLocal:
          "I understand this builds installers on this computer without uploading them.",
        ackUploadUnsigned:
          "I understand this uploads unsigned installers to the configured destination.",
        ackUploadNoCredentials:
          "I understand this computer has no signing credentials; the build may be unsigned or fail, and it uploads to the configured destination.",
        effectBasic: "Build desktop installers on this computer",
        effectTitle: "Build {{targets}} installers on this {{host}}",
        desktopWord: "desktop",
        effectLocal: "No upload destination selected.",
        effectLocalDir: "Installers are written to {{dir}}.",
        effectUpload: "Uploads the installers to {{destination}}.",
        projectDestination: "the destination configured by your project",
        cardTitle: "Desktop release",
        cardHintConfig:
          "Builds installers with {{path}}, then uploads them to its configured destination.",
        cardHint:
          "Builds installers, then uploads them to the configured destination.",
        unsignedTesting: "These installers are unsigned and only for testing.",
        resultUnknown:
          "The result is unknown. The build or upload may still be running. Check the configured destination before trying again.",
        buildInstallers: "Build installers",
        publishRelease: "Publish desktop release",
        buildingInstallers: "Building installers...",
        buildingUploading: "Building and uploading...",
        inspectErrorTitle: "Could not check the desktop configuration",
        checking: "Checking the desktop configuration...",
        notConfigured: "Desktop release is not configured",
      },
      scripts: {
        custom: {
          empty: "No publish scripts",
          setup:
            "This project declares none. Add them under amble.publish.json or package.json.",
          completed: "Publish command completed",
          result:
            "Check the publishing destination configured by your project for the result.",
          again: "Review another release",
          failed: "Publishing failed",
        },
        desktop: {
          empty: "No desktop commands",
          setup:
            "Declare build and release scripts in amble.publish.json and select their IDs in desktop.scripts.",
          completed: "Desktop command completed",
          result:
            "Check the output folder or release destination configured by your project for the result.",
          again: "Review another command",
          failed: "Desktop command failed",
        },
        runScript: "Run {{label}}",
        scriptFallback: "script",
        reading: "Reading publish scripts...",
        inspectErrorTitle: "Could not read the project's publish scripts",
        desktopHeading: "Desktop build and release",
        desktopHint:
          "Run a command declared by this project on this computer. Its configuration determines the source, build targets, signing and destination.",
        commands: "Project commands",
        ack: "I understand this runs the project's release command on this computer.",
        unknown:
          "A command result is unknown. Check this computer or its release destination before running another command.",
      },
      results: {
        finished: "Finished",
        failed: "Failed",
        unknown: "Result unknown",
        diagnostic: "Diagnostic: {{code}}",
        awaiting: "Still awaiting a response",
      },
      action: {
        openSetup: "Open Setup",
        checkAgain: "Check again",
        waiting: "Wait for the running tool to finish",
        blocked:
          "This build cannot set an option this action needs. Update Amble to run it.",
        runningLabel: "{{label}} is running",
        notReady: "Not ready",
        track: "Track",
        releaseStatus: "Release status",
        hideOptions: "Hide options",
        options: "Options",
        optionsSet: "Options ({{count}} set)",
      },
      scaffold: {
        presentAt: "Present at {{path}}",
        starterFor: "Starter for {{path}}",
        present: "Present",
        preview: "Preview",
        updateAmble:
          "Update Amble on this computer to preview and create this starter safely.",
        createTitle: "Create {{path}}",
        previewHint:
          "Review the full starter below. Amble preserves existing files. This creates a starter; finish the test setup before capturing.",
        createFile: "Create file",
      },
      signing: {
        title: "Code signing credentials",
        stored:
          "Stored only on this computer under .amble/store/. Never uploaded to Amble.",
        repoJson: "Certificates repository JSON",
        saveRepo: "Save repository",
        matchPassword: "Match password",
        savePassword: "Save password",
      },
      page: {
        disconnected:
          "Not connected to this computer. Tools return when the connection does.",
        intro:
          "Release tools for the current workspace on the selected computer. Setup, capture and framing do not upload a release.",
        checkingSetup: "Checking setup...",
        checkSetup: "Check setup again",
        groupsLabel: "Release tool groups",
        testflightNote:
          "Manage tester email invitations in App Store Connect. External groups require What to Test notes in Changelog and confirmation before distribution.",
        noActions: "No actions are available for this group.",
      },
      tools: {
        title: "Release tools",
        hint: "TestFlight, screenshots, code signing, and more",
      },
    },
  },
  es: {
    toolkit: {
      targets: {
        mobile: "Móvil",
        desktop: "Escritorio",
        web: "Web",
        custom: "Personalizado",
        local: "Local",
      },
      tracks: {
        internal: "Interno",
        alpha: "Alpha",
        beta: "Beta",
        production: "Producción",
      },
      releaseStatuses: {
        draft: "Borrador",
        completed: "Completada",
        halted: "Detenida",
        inProgress: "En curso",
      },
      statusWords: {
        draft: "borrador",
        completed: "completada",
        halted: "detenida",
        inProgress: "en curso",
      },
      groups: {
        upload: {
          label: "Subida",
          description:
            "Envía una compilación a la tienda para su procesamiento.",
        },
        testFlight: {
          label: "TestFlight",
          description:
            "Distribuye una compilación a tus probadores de TestFlight.",
        },
        qualityChecks: {
          label: "Comprobaciones de calidad",
          description:
            "Valida los metadatos y las credenciales antes de publicar.",
        },
        codeSigning: {
          label: "Firma de código",
          description:
            "Gestiona los certificados y perfiles que necesita una compilación.",
        },
        screenshots: {
          label: "Capturas de pantalla",
          description:
            "Captura y prepara capturas para App Store y otros destinos.",
        },
        versioning: {
          label: "Versiones",
          description:
            "Consulta los números de compilación que este proyecto ya usa en la tienda.",
        },
      },
      actions: {
        android_supply: {
          label: "Subir a Google Play",
          hint: "Sube la compilación a un canal de Play con el estado de lanzamiento elegido.",
        },
        ios_deliver: {
          label: "Subir a App Store Connect",
          hint: "Sube el .ipa con metadatos y capturas y, si quieres, lo envía a revisión.",
        },
        ios_pilot: {
          label: "Distribuir a TestFlight",
          hint: "Sube la compilación a TestFlight. Los grupos la distribuyen a probadores externos y pueden enviarla a la revisión de apps beta.",
        },
        ios_latest_testflight_build_number: {
          label: "Leer la última compilación de TestFlight",
          hint: "Lee el número de compilación más reciente de TestFlight para la app.",
        },
        ios_precheck: {
          label: "Ejecutar precheck",
          hint: "Comprueba los metadatos de App Store antes del envío.",
        },
        android_validate_credentials: {
          label: "Validar credenciales de Play",
          hint: "Comprueba el JSON de la cuenta de servicio de Play antes de subir.",
        },
        ios_match: {
          label: "Sincronizar firma de código",
          hint: "Sincroniza certificados y perfiles de aprovisionamiento desde tu repositorio de firma.",
        },
        ios_sigh: {
          label: "Obtener perfil de aprovisionamiento",
          hint: "Crea o descarga el perfil de aprovisionamiento de la app.",
        },
        ios_cert: {
          label: "Obtener certificado de firma",
          hint: "Crea o descarga el certificado de firma de la app.",
        },
        ios_pem: {
          label: "Obtener certificado push",
          hint: "Crea o renueva el certificado de notificaciones push.",
        },
        ios_snapshot: {
          label: "Capturar pantallas de iOS",
          hint: "Ejecuta las pruebas de interfaz del proyecto y captura pantallas localizadas.",
        },
        android_screengrab: {
          label: "Capturar pantallas de Android",
          hint: "Ejecuta las pruebas de instrumentación del proyecto y captura pantallas.",
        },
        screenshots_frame: {
          label: "Enmarcar capturas",
          hint: "Añade marcos de dispositivo alrededor de las capturas.",
        },
        android_track_version_codes: {
          label: "Leer códigos de versión del canal de Play",
          hint: "Lee los códigos de versión ya usados en un canal de Play.",
        },
      },
      parameters: {
        submitForReview: {
          label: "Enviar a revisión",
          hint: "Envía la compilación a App Review tras la subida.",
        },
        automaticRelease: {
          label: "Publicar automáticamente",
          hint: "Se publica en cuanto la tienda lo aprueba.",
        },
        phasedRelease: {
          label: "Lanzamiento por fases",
          hint: "Se despliega durante siete días.",
        },
        uploadMetadata: { label: "Subir metadatos" },
        uploadScreenshots: { label: "Subir capturas" },
        changelog: { label: "Registro de cambios" },
        locales: {
          label: "Idiomas",
          hint: "Separados por comas, p. ej. en-US, fr-FR.",
        },
        devices: {
          label: "Dispositivos",
          hint: "Nombres de dispositivo separados por comas.",
        },
        testers: {
          label: "Probadores",
          hint: "Direcciones de correo separadas por comas.",
        },
        groups: {
          label: "Grupos de pruebas externos",
          hint: "Grupos de TestFlight existentes, separados por comas. Esto distribuye externamente y puede enviar a Beta App Review. Añade notas de What to Test en el registro de cambios y completa la información de revisión en App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "Una opción supera la longitud o el número de valores admitidos. Edita las opciones antes de ejecutar.",
        localeCodes:
          "Usa códigos de idioma como en-US, fr-FR o es-419, separados por comas.",
        simulatorNames:
          "Escribe cada nombre de simulador en una línea, separados por comas.",
        whatToTest:
          "Añade notas de What to Test en el registro de cambios antes de distribuir a grupos externos de TestFlight.",
        metadataChangelog:
          "Al subir los metadatos del proyecto, pon las notas de la versión en sus archivos release_notes.txt y deja vacío el registro de cambios.",
        projectLane:
          "Este proyecto contiene un Fastfile o Pluginfile. Sácalo del proyecto antes de ejecutar las herramientas seleccionadas de Amble.",
        fastlaneMissing:
          "Fastlane no está disponible en este equipo. Vuelve a la configuración de Publicar para instalarlo y comprueba de nuevo.",
        hostRejected:
          "El host no pudo aceptar estas opciones. Revisa las opciones y actualiza Amble en ambos dispositivos.",
        iosSnapshot:
          "La captura de iOS no terminó. Revisa Xcode, el esquema compartido de UI Test, SnapshotHelper y Snapfile en el Mac y comprueba de nuevo.",
        androidScreengrab:
          "La captura de Android no terminó. Revisa el emulador o dispositivo, los APK de depuración y de prueba, y Screengrabfile en el equipo, y comprueba de nuevo.",
        frame:
          "El enmarcado no terminó. Revisa ImageMagick, las imágenes capturadas y los marcos de dispositivo en el equipo y comprueba de nuevo.",
        check:
          "La comprobación no terminó. Revisa la clave de tienda guardada y los permisos de la cuenta en el equipo y comprueba de nuevo.",
        signingTool:
          "La herramienta de firma no terminó. Revisa la cuenta de firma, los certificados y el repositorio en el equipo y comprueba de nuevo.",
        upload:
          "La subida no terminó. Revisa la compilación firmada y los permisos de la tienda en el equipo antes de ejecutarla de nuevo.",
        unconfirmedRun:
          "Una ejecución anterior no se ha confirmado. Revisa la tienda o el equipo antes de ejecutarla de nuevo.",
        connectionChanged:
          "La conexión cambió durante esta ejecución. Revisa la tienda o el equipo antes de ejecutarla de nuevo.",
        responseLost:
          "Se perdió la respuesta. Es posible que esta herramienta siga en ejecución. Revisa la tienda o el equipo antes de ejecutarla de nuevo.",
        toolFinished: "La herramienta terminó.",
        setupUnavailable:
          "Parte de la información de configuración no está disponible desde este equipo. Las filas de plantillas existentes muestran la última comprobación. Revisa la conexión y las versiones de Amble y comprueba de nuevo.",
        scaffoldFailed:
          "No se pudo crear esta plantilla. Revisa el acceso de escritura al proyecto en el equipo.",
        scaffoldWritten:
          "Plantilla creada. Termina la configuración de las pruebas antes de capturar.",
        scaffoldRefused:
          "El archivo se conservó. Comprueba si ya existe o si aún falta la configuración nativa.",
        scaffoldLost:
          "Se perdió la respuesta. Comprueba si el archivo existe en el equipo antes de volver a crearlo.",
        signingSaved: "Guardado en este equipo.",
        signingFailed:
          "No se pudo guardar la credencial. Revisa su formato y el acceso de escritura al proyecto.",
        signingUnconfirmed:
          "No se pudo confirmar el guardado. Revisa la conexión e inténtalo de nuevo.",
        needMacSigning:
          "Los certificados de firma se instalan en el llavero de macOS. Conéctate a un Mac y comprueba de nuevo.",
        needPlayKey:
          "Conecta la clave de la cuenta de servicio de Google Play en Configuración y comprueba de nuevo.",
        needAppStoreKey:
          "Conecta la clave de la API de App Store Connect en Configuración y comprueba de nuevo.",
        needSigningRepo:
          "Guarda un repositorio de certificados en Firma de código y comprueba de nuevo.",
        needMatchPassword:
          "Guarda la contraseña de match en Firma de código y comprueba de nuevo.",
        needIdentity:
          "Este proyecto aún no tiene identificador de paquete ni nombre de paquete. Añádelo en Configuración y comprueba de nuevo.",
        needIdentityNextStep: "Añádelo en Configuración y comprueba de nuevo.",
        needNewerClient:
          "Abre las herramientas de lanzamiento en un cliente de Amble actualizado para comprobar la identidad de la app.",
        needAndroidBundle:
          "Este proyecto aún no tiene un paquete de Android firmado. Compílalo en Publicar y luego ejecuta esto.",
        needIosArtifact:
          "Este proyecto aún no tiene un .ipa firmado. Compílalo en Publicar y luego ejecuta esto.",
        needCapturesForFraming:
          "Primero haz las capturas y luego enmarca el resultado para la tienda elegida.",
        needFramingOutput:
          "Primero haz las capturas. El enmarcado lee fastlane/screenshots para iOS o fastlane/metadata/android para Android.",
        needMacForCapture:
          "Capturar en iOS requiere un Mac con Xcode. Conéctate a un Mac y comprueba de nuevo.",
        needIosProject:
          "Primero genera el proyecto nativo de iOS en tu Mac y añade un destino de pruebas de interfaz en Xcode.",
        needSnapfile:
          "Crea y edita el Snapfile en la preparación de capturas y comprueba de nuevo.",
        needAndroidProject:
          "Primero genera el proyecto nativo de Android (npx expo prebuild --platform android en un proyecto Expo). Esto no sube nada a ninguna tienda.",
        needScreengrabfile:
          "Crea y edita el Screengrabfile en la preparación de capturas y compila los APK de depuración y de pruebas.",
        needImageMagick:
          "Instala ImageMagick en este equipo y comprueba de nuevo. Fastlane descarga los marcos de dispositivo la primera vez.",
        needXcode:
          "Instala Xcode, selecciona sus herramientas de línea de comandos en el Mac y comprueba de nuevo.",
        needAndroidDevice:
          "Inicia un emulador de Android o conecta y autoriza un dispositivo y comprueba de nuevo.",
        needAppleSession:
          "Los certificados push requieren una sesión de Apple ID en este equipo. Las claves de la API de App Store Connect no autorizan pem; inicia sesión primero con Fastlane en el equipo.",
        needProjectForUiTest:
          "Genera el proyecto nativo de iOS antes de crear una prueba de interfaz. Luego añádela a un esquema de pruebas compartido en Xcode.",
        needProjectForInstrumentation:
          "Genera el proyecto nativo de Android antes de crear una prueba instrumentada.",
        consentSaved: "Publicar puede leer la configuración de este proyecto.",
        consentStale:
          "La configuración cambió después de revisarla. Léela de nuevo.",
      },
      common: {
        upload: "Subir",
        back: "Atrás",
        cancel: "Cancelar",
        tryAgain: "Reintentar",
        checkAgain: "Comprobar de nuevo",
        running: "Ejecutando...",
        run: "Ejecutar",
        ready: "Listo",
        connectTitle: "Conecta para publicar",
        connectBody:
          "Conecta este espacio de trabajo a tu equipo y vuelve a abrir Publicar.",
        requestFailed:
          "El equipo no pudo completar esta solicitud. Revisa su conexión y tu acceso de publicación, y vuelve a intentarlo.",
        recheck: "He comprobado el destino — volver a comprobar",
        listAnd: " y ",
        loadingDestinations: "Cargando destinos...",
        reviewAnotherRelease: "Revisar otra versión",
        checkBeforeRetry: "Comprueba el destino antes de reintentar",
        publishingFailed: "Falló la publicación",
      },
      irreversible: {
        androidSupply:
          "Esto publica el paquete de Android en el canal {{track}} con el estado {{status}}. No se puede deshacer.",
        iosPilot:
          "Esto sube y distribuye la compilación a grupos externos de TestFlight, puede enviarla a Apple para Beta App Review y puede notificar a los probadores. Completa la información de revisión beta en App Store Connect antes de confirmar.",
        generic: "Esta acción no se puede deshacer.",
        confirmTitle: "Confirmar {{label}}",
        confirmUpload: "Confirmar subida",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "PC con Windows",
          linux: "equipo Linux",
          other: "equipo",
        },
        signingSign: "Firmar y notarizar",
        signingSkip: "Omitir firma (pruebas)",
        destUpload: "Compilar y subir",
        destLocal: "Solo instaladores",
        buildFor: "Compilar para",
        signing: "Firma",
        unsignedBadge: "Sin firmar",
        unsignedNote: "Estos instaladores no están firmados ni notarizados.",
        destination: "Destino",
        uploadsTo: "Se sube a {{provider}}.",
        noPublishDestination:
          "Este proyecto no declara ningún destino de publicación. Añade uno a su configuración de electron-builder o compila solo los instaladores.",
        genericServer: "Servidor genérico",
        completedTitle: "Lanzamiento de escritorio completado",
        installers: "Instaladores",
        installersIn: "Los instaladores están en {{dir}}.",
        outputFolder: "la carpeta de salida del proyecto",
        checkDestination:
          "Revisa el destino configurado por tu proyecto para ver la versión subida.",
        ackUpload:
          "Entiendo que esto compila instaladores y los sube al destino configurado.",
        ackLocalUnsigned:
          "Entiendo que estos instaladores no están firmados y son solo para pruebas en este equipo.",
        ackLocalNoCredentials:
          "Entiendo que este equipo no tiene credenciales de firma, por lo que la compilación puede quedar sin firmar o fallar.",
        ackLocal:
          "Entiendo que esto compila instaladores en este equipo sin subirlos.",
        ackUploadUnsigned:
          "Entiendo que esto sube instaladores sin firmar al destino configurado.",
        ackUploadNoCredentials:
          "Entiendo que este equipo no tiene credenciales de firma; la compilación puede quedar sin firmar o fallar, y se sube al destino configurado.",
        effectBasic: "Compilar instaladores de escritorio en este equipo",
        effectTitle: "Compilar instaladores de {{targets}} en este {{host}}",
        desktopWord: "escritorio",
        effectLocal: "No se ha seleccionado ningún destino de subida.",
        effectLocalDir: "Los instaladores se escriben en {{dir}}.",
        effectUpload: "Sube los instaladores a {{destination}}.",
        projectDestination: "el destino configurado por tu proyecto",
        cardTitle: "Lanzamiento de escritorio",
        cardHintConfig:
          "Compila instaladores con {{path}} y luego los sube a su destino configurado.",
        cardHint:
          "Compila instaladores y luego los sube al destino configurado.",
        unsignedTesting:
          "Estos instaladores no están firmados y son solo para pruebas.",
        resultUnknown:
          "El resultado es desconocido. Es posible que la compilación o la subida sigan en curso. Revisa el destino configurado antes de volver a intentarlo.",
        buildInstallers: "Compilar instaladores",
        publishRelease: "Publicar lanzamiento de escritorio",
        buildingInstallers: "Compilando instaladores...",
        buildingUploading: "Compilando y subiendo...",
        inspectErrorTitle:
          "No se pudo comprobar la configuración de escritorio",
        checking: "Comprobando la configuración de escritorio...",
        notConfigured: "El lanzamiento de escritorio no está configurado",
      },
      scripts: {
        custom: {
          empty: "Sin scripts de publicación",
          setup:
            "Este proyecto no declara ninguno. Añádelos en amble.publish.json o package.json.",
          completed: "Comando de publicación completado",
          result:
            "Revisa el destino de publicación configurado por tu proyecto para ver el resultado.",
          again: "Revisar otra versión",
          failed: "Falló la publicación",
        },
        desktop: {
          empty: "Sin comandos de escritorio",
          setup:
            "Declara scripts de compilación y lanzamiento en amble.publish.json y selecciona sus ID en desktop.scripts.",
          completed: "Comando de escritorio completado",
          result:
            "Revisa la carpeta de salida o el destino de lanzamiento configurado por tu proyecto para ver el resultado.",
          again: "Revisar otro comando",
          failed: "Falló el comando de escritorio",
        },
        runScript: "Ejecutar {{label}}",
        scriptFallback: "script",
        reading: "Leyendo scripts de publicación...",
        inspectErrorTitle:
          "No se pudieron leer los scripts de publicación del proyecto",
        desktopHeading: "Compilación y lanzamiento de escritorio",
        desktopHint:
          "Ejecuta en este equipo un comando declarado por este proyecto. Su configuración determina el origen, los destinos de compilación, la firma y el destino.",
        commands: "Comandos del proyecto",
        ack: "Entiendo que esto ejecuta en este equipo el comando de lanzamiento del proyecto.",
        unknown:
          "Se desconoce el resultado de un comando. Revisa este equipo o su destino de lanzamiento antes de ejecutar otro comando.",
      },
      results: {
        finished: "Terminado",
        failed: "Falló",
        unknown: "Resultado desconocido",
        diagnostic: "Diagnóstico: {{code}}",
        awaiting: "Aún esperando una respuesta",
      },
      action: {
        openSetup: "Abrir configuración",
        checkAgain: "Volver a comprobar",
        waiting: "Espera a que termine la herramienta en ejecución",
        blocked:
          "Esta versión no puede establecer una opción que necesita esta acción. Actualiza Amble para ejecutarla.",
        runningLabel: "{{label}} se está ejecutando",
        notReady: "No está listo",
        track: "Canal",
        releaseStatus: "Estado del lanzamiento",
        hideOptions: "Ocultar opciones",
        options: "Opciones",
        optionsSet: "Opciones ({{count}} definidas)",
      },
      scaffold: {
        presentAt: "Presente en {{path}}",
        starterFor: "Plantilla para {{path}}",
        present: "Presente",
        preview: "Vista previa",
        updateAmble:
          "Actualiza Amble en este equipo para previsualizar y crear esta plantilla de forma segura.",
        createTitle: "Crear {{path}}",
        previewHint:
          "Revisa la plantilla completa a continuación. Amble conserva los archivos existentes. Esto crea una plantilla; termina la configuración de las pruebas antes de capturar.",
        createFile: "Crear archivo",
      },
      signing: {
        title: "Credenciales de firma de código",
        stored:
          "Se guardan solo en este equipo en .amble/store/. Nunca se suben an Amble.",
        repoJson: "JSON del repositorio de certificados",
        saveRepo: "Guardar repositorio",
        matchPassword: "Contraseña de match",
        savePassword: "Guardar contraseña",
      },
      page: {
        disconnected:
          "Sin conexión con este equipo. Las herramientas vuelven cuando se recupere la conexión.",
        intro:
          "Herramientas de lanzamiento para el espacio de trabajo actual en el equipo seleccionado. La configuración, la captura y el enmarcado no suben una versión.",
        checkingSetup: "Comprobando la configuración...",
        checkSetup: "Comprobar la configuración de nuevo",
        groupsLabel: "Grupos de herramientas de lanzamiento",
        testflightNote:
          "Gestiona las invitaciones por correo de los probadores en App Store Connect. Los grupos externos requieren notas de What to Test en el registro de cambios y confirmación antes de la distribución.",
        noActions: "No hay acciones disponibles para este grupo.",
      },
      tools: {
        title: "Herramientas de lanzamiento",
        hint: "TestFlight, capturas de pantalla, firma de código y más",
      },
    },
  },
  fr: {
    toolkit: {
      targets: {
        mobile: "Mobile",
        desktop: "Bureau",
        web: "Web",
        custom: "Personnalisé",
        local: "Local",
      },
      tracks: {
        internal: "Interne",
        alpha: "Alpha",
        beta: "Bêta",
        production: "Production",
      },
      releaseStatuses: {
        draft: "Brouillon",
        completed: "Terminée",
        halted: "Suspendue",
        inProgress: "En cours",
      },
      statusWords: {
        draft: "brouillon",
        completed: "terminée",
        halted: "suspendue",
        inProgress: "en cours",
      },
      groups: {
        upload: {
          label: "Envoi",
          description: "Envoyez un build au store pour traitement.",
        },
        testFlight: {
          label: "TestFlight",
          description: "Distribuez un build à vos testeurs TestFlight.",
        },
        qualityChecks: {
          label: "Contrôles qualité",
          description:
            "Validez les métadonnées et les identifiants avant la livraison.",
        },
        codeSigning: {
          label: "Signature du code",
          description:
            "Gérez les certificats et profils dont un build a besoin.",
        },
        screenshots: {
          label: "Captures d’écran",
          description:
            "Capturez et préparez des captures d’écran pour l’App Store et d’autres destinations.",
        },
        versioning: {
          label: "Versions",
          description:
            "Consultez les numéros de build que ce projet utilise déjà dans les stores.",
        },
      },
      actions: {
        android_supply: {
          label: "Envoyer vers Google Play",
          hint: "Envoie le build vers une piste Play avec le statut de publication choisi.",
        },
        ios_deliver: {
          label: "Envoyer vers App Store Connect",
          hint: "Envoie le .ipa avec les métadonnées et les captures, avec soumission à l’examen en option.",
        },
        ios_pilot: {
          label: "Distribuer via TestFlight",
          hint: "Envoie le build vers TestFlight. Les groupes le distribuent aux testeurs externes et peuvent le soumettre à l’examen bêta.",
        },
        ios_latest_testflight_build_number: {
          label: "Lire le dernier build TestFlight",
          hint: "Lit le numéro du build TestFlight le plus récent de l’app.",
        },
        ios_precheck: {
          label: "Lancer precheck",
          hint: "Vérifie les métadonnées App Store avant la soumission.",
        },
        android_validate_credentials: {
          label: "Valider les identifiants Play",
          hint: "Vérifie le JSON du compte de service Play avant un envoi.",
        },
        ios_match: {
          label: "Synchroniser la signature du code",
          hint: "Synchronise les certificats et les profils de provisionnement depuis votre dépôt de signature.",
        },
        ios_sigh: {
          label: "Obtenir le profil de provisionnement",
          hint: "Crée ou télécharge le profil de provisionnement de l’app.",
        },
        ios_cert: {
          label: "Obtenir le certificat de signature",
          hint: "Crée ou télécharge le certificat de signature de l’app.",
        },
        ios_pem: {
          label: "Obtenir le certificat push",
          hint: "Crée ou renouvelle le certificat de notifications push.",
        },
        ios_snapshot: {
          label: "Capturer les écrans iOS",
          hint: "Exécute les tests d’interface du projet et capture des écrans localisés.",
        },
        android_screengrab: {
          label: "Capturer les écrans Android",
          hint: "Exécute les tests d’instrumentation du projet et capture des écrans.",
        },
        screenshots_frame: {
          label: "Encadrer les captures",
          hint: "Ajoute des cadres d’appareil autour des captures d’écran.",
        },
        android_track_version_codes: {
          label: "Lire les codes de version de la piste Play",
          hint: "Lit les codes de version déjà utilisés sur une piste Play.",
        },
      },
      parameters: {
        submitForReview: {
          label: "Soumettre pour examen",
          hint: "Envoie le build à App Review après l’envoi.",
        },
        automaticRelease: {
          label: "Publier automatiquement",
          hint: "Publie dès que le store l’approuve.",
        },
        phasedRelease: {
          label: "Déploiement progressif",
          hint: "Se déploie sur sept jours.",
        },
        uploadMetadata: { label: "Envoyer les métadonnées" },
        uploadScreenshots: { label: "Envoyer les captures d’écran" },
        changelog: { label: "Journal des modifications" },
        locales: {
          label: "Langues",
          hint: "Séparées par des virgules, p. ex. en-US, fr-FR.",
        },
        devices: {
          label: "Appareils",
          hint: "Noms d’appareils séparés par des virgules.",
        },
        testers: {
          label: "Testeurs",
          hint: "Adresses e-mail séparées par des virgules.",
        },
        groups: {
          label: "Groupes de test externes",
          hint: "Groupes TestFlight existants, séparés par des virgules. Cela distribue en externe et peut déclencher Beta App Review. Ajoutez des notes What to Test dans le journal des modifications et complétez les informations de revue dans App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "Une option dépasse la longueur ou le nombre de valeurs pris en charge. Modifiez les options avant d’exécuter.",
        localeCodes:
          "Utilisez des codes de langue tels que en-US, fr-FR ou es-419, séparés par des virgules.",
        simulatorNames:
          "Saisissez chaque nom de simulateur sur une seule ligne, séparés par des virgules.",
        whatToTest:
          "Ajoutez des notes What to Test dans le journal des modifications avant de distribuer aux groupes TestFlight externes.",
        metadataChangelog:
          "Lors de l’envoi des métadonnées du projet, placez les notes de version dans ses fichiers release_notes.txt et laissez le journal des modifications vide.",
        projectLane:
          "Ce projet contient un Fastfile ou un Pluginfile. Retirez-le du projet avant d’exécuter les outils sélectionnés de Amble.",
        fastlaneMissing:
          "Fastlane n’est pas disponible sur cet ordinateur. Revenez à la configuration de Publier pour l’installer, puis vérifiez à nouveau.",
        hostRejected:
          "L’hôte n’a pas pu accepter ces options. Vérifiez les options et mettez à jour Amble sur les deux appareils.",
        iosSnapshot:
          "La capture iOS ne s’est pas terminée. Vérifiez Xcode, le schéma UI Test partagé, SnapshotHelper et Snapfile sur le Mac, puis vérifiez à nouveau.",
        androidScreengrab:
          "La capture Android ne s’est pas terminée. Vérifiez l’émulateur ou l’appareil, les APK de débogage et de test, et Screengrabfile sur l’ordinateur, puis vérifiez à nouveau.",
        frame:
          "L’encadrement ne s’est pas terminé. Vérifiez ImageMagick, les images capturées et les cadres d’appareil sur l’ordinateur, puis vérifiez à nouveau.",
        check:
          "La vérification ne s’est pas terminée. Vérifiez la clé de store enregistrée et les autorisations du compte sur l’ordinateur, puis vérifiez à nouveau.",
        signingTool:
          "L’outil de signature ne s’est pas terminé. Vérifiez le compte de signature, les certificats et le dépôt sur l’ordinateur, puis vérifiez à nouveau.",
        upload:
          "L’envoi ne s’est pas terminé. Vérifiez le build signé et les autorisations du store sur l’ordinateur avant de le relancer.",
        unconfirmedRun:
          "Une exécution précédente n’a pas été confirmée. Vérifiez le store ou l’ordinateur avant de la relancer.",
        connectionChanged:
          "La connexion a changé pendant cette exécution. Vérifiez le store ou l’ordinateur avant de la relancer.",
        responseLost:
          "La réponse a été perdue. Cet outil est peut-être encore en cours d’exécution. Vérifiez le store ou l’ordinateur avant de le relancer.",
        toolFinished: "L’outil a terminé.",
        setupUnavailable:
          "Certaines informations de configuration sont indisponibles depuis cet ordinateur. Les lignes de modèles existantes affichent la dernière vérification. Vérifiez la connexion et les versions de Amble, puis vérifiez à nouveau.",
        scaffoldFailed:
          "Impossible de créer ce modèle. Vérifiez l’accès en écriture au projet sur l’ordinateur.",
        scaffoldWritten:
          "Modèle créé. Terminez la configuration des tests avant de capturer.",
        scaffoldRefused:
          "Le fichier a été conservé. Vérifiez s’il existe déjà ou si la configuration native est toujours manquante.",
        scaffoldLost:
          "La réponse a été perdue. Vérifiez la présence du fichier sur l’ordinateur avant de le recréer.",
        signingSaved: "Enregistré sur cet ordinateur.",
        signingFailed:
          "Impossible d’enregistrer l’identifiant. Vérifiez son format et l’accès en écriture au projet.",
        signingUnconfirmed:
          "Impossible de confirmer l’enregistrement. Vérifiez la connexion et réessayez.",
        needMacSigning:
          "Les certificats de signature s’installent dans le trousseau macOS. Connectez-vous à un Mac, puis vérifiez à nouveau.",
        needPlayKey:
          "Connectez la clé du compte de service Google Play dans Configuration, puis vérifiez à nouveau.",
        needAppStoreKey:
          "Connectez la clé d’API App Store Connect dans Configuration, puis vérifiez à nouveau.",
        needSigningRepo:
          "Enregistrez un dépôt de certificats dans Signature du code, puis vérifiez à nouveau.",
        needMatchPassword:
          "Enregistrez le mot de passe match dans Signature du code, puis vérifiez à nouveau.",
        needIdentity:
          "Ce projet n’a pas encore d’identifiant de bundle ni de nom de paquet. Ajoutez-le dans Configuration, puis vérifiez à nouveau.",
        needIdentityNextStep:
          "Ajoutez-le dans Configuration, puis vérifiez à nouveau.",
        needNewerClient:
          "Ouvrez les outils de publication dans un client Amble à jour pour vérifier l’identité de l’application.",
        needAndroidBundle:
          "Ce projet n’a pas encore de bundle Android signé. Compilez-le dans Publier, puis lancez cette action.",
        needIosArtifact:
          "Ce projet n’a pas encore de .ipa signé. Compilez-le dans Publier, puis lancez cette action.",
        needCapturesForFraming:
          "Faites d’abord les captures, puis encadrez le résultat pour la boutique choisie.",
        needFramingOutput:
          "Faites d’abord les captures. L’encadrement lit fastlane/screenshots pour iOS ou fastlane/metadata/android pour Android.",
        needMacForCapture:
          "La capture iOS nécessite un Mac avec Xcode. Connectez-vous à un Mac, puis vérifiez à nouveau.",
        needIosProject:
          "Générez d’abord le projet iOS natif sur votre Mac, puis ajoutez une cible de tests d’interface dans Xcode.",
        needSnapfile:
          "Créez et modifiez le Snapfile dans la préparation des captures, puis vérifiez à nouveau.",
        needAndroidProject:
          "Générez d’abord le projet Android natif (npx expo prebuild --platform android pour un projet Expo). Rien n’est envoyé à une boutique.",
        needScreengrabfile:
          "Créez et modifiez le Screengrabfile dans la préparation des captures, puis compilez les APK de débogage et de test.",
        needImageMagick:
          "Installez ImageMagick sur cet ordinateur, puis vérifiez à nouveau. Fastlane télécharge les cadres d’appareils à la première exécution.",
        needXcode:
          "Installez Xcode, sélectionnez ses outils en ligne de commande sur le Mac, puis vérifiez à nouveau.",
        needAndroidDevice:
          "Démarrez un émulateur Android ou connectez et autorisez un appareil, puis vérifiez à nouveau.",
        needAppleSession:
          "Les certificats push exigent une session Apple ID sur cet ordinateur. Les clés d’API App Store Connect n’autorisent pas pem ; connectez-vous d’abord avec Fastlane sur l’hôte.",
        needProjectForUiTest:
          "Générez le projet iOS natif avant de créer un test d’interface. Ajoutez-le ensuite à un schéma de test partagé dans Xcode.",
        needProjectForInstrumentation:
          "Générez le projet Android natif avant de créer un test d’instrumentation.",
        consentSaved: "Publier peut lire la configuration de ce projet.",
        consentStale:
          "La configuration a changé après votre relecture. Relisez-la.",
      },
      common: {
        upload: "Envoyer",
        back: "Retour",
        cancel: "Annuler",
        tryAgain: "Réessayer",
        checkAgain: "Vérifier à nouveau",
        running: "Exécution...",
        run: "Exécuter",
        ready: "Prêt",
        connectTitle: "Connectez-vous pour publier",
        connectBody:
          "Connectez cet espace de travail à votre ordinateur, puis rouvrez Publier.",
        requestFailed:
          "L’ordinateur n’a pas pu terminer cette demande. Vérifiez sa connexion et votre accès de publication, puis réessayez.",
        recheck: "J’ai vérifié la destination — revérifier",
        listAnd: " et ",
        loadingDestinations: "Chargement des destinations...",
        reviewAnotherRelease: "Examiner une autre version",
        checkBeforeRetry: "Vérifiez la destination avant de réessayer",
        publishingFailed: "Échec de la publication",
      },
      irreversible: {
        androidSupply:
          "Cela publie le bundle Android sur la piste {{track}} avec le statut {{status}}. Cette action est irréversible.",
        iosPilot:
          "Cela envoie et distribue le build à des groupes TestFlight externes, peut l’envoyer à Apple pour Beta App Review et peut notifier les testeurs. Renseignez les informations de revue bêta dans App Store Connect avant de confirmer.",
        generic: "Cette action est irréversible.",
        confirmTitle: "Confirmer {{label}}",
        confirmUpload: "Confirmer l’envoi",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "PC Windows",
          linux: "ordinateur Linux",
          other: "ordinateur",
        },
        signingSign: "Signer et notariser",
        signingSkip: "Ne pas signer (test)",
        destUpload: "Compiler et envoyer",
        destLocal: "Installateurs uniquement",
        buildFor: "Compiler pour",
        signing: "Signature",
        unsignedBadge: "Non signé",
        unsignedNote: "Ces installateurs ne sont ni signés ni notarisés.",
        destination: "Destination",
        uploadsTo: "Envoi vers {{provider}}.",
        noPublishDestination:
          "Ce projet ne déclare aucune destination de publication. Ajoutez-en une à sa configuration electron-builder, ou compilez uniquement les installateurs.",
        genericServer: "Serveur générique",
        completedTitle: "Version de bureau terminée",
        installers: "Installateurs",
        installersIn: "Les installateurs se trouvent dans {{dir}}.",
        outputFolder: "le dossier de sortie du projet",
        checkDestination:
          "Consultez la destination configurée par votre projet pour voir la version envoyée.",
        ackUpload:
          "Je comprends que cela compile des installateurs et les envoie vers la destination configurée.",
        ackLocalUnsigned:
          "Je comprends que ces installateurs ne sont pas signés et réservés aux tests sur cet ordinateur.",
        ackLocalNoCredentials:
          "Je comprends que cet ordinateur n’a pas d’identifiants de signature, donc le build peut ne pas être signé ou échouer.",
        ackLocal:
          "Je comprends que cela compile des installateurs sur cet ordinateur sans les envoyer.",
        ackUploadUnsigned:
          "Je comprends que cela envoie des installateurs non signés vers la destination configurée.",
        ackUploadNoCredentials:
          "Je comprends que cet ordinateur n’a pas d’identifiants de signature ; le build peut ne pas être signé ou échouer, et il est envoyé vers la destination configurée.",
        effectBasic: "Compiler des installateurs de bureau sur cet ordinateur",
        effectTitle: "Compiler les installateurs {{targets}} sur ce {{host}}",
        desktopWord: "de bureau",
        effectLocal: "Aucune destination d’envoi sélectionnée.",
        effectLocalDir: "Les installateurs sont écrits dans {{dir}}.",
        effectUpload: "Envoie les installateurs vers {{destination}}.",
        projectDestination: "la destination configurée par votre projet",
        cardTitle: "Version de bureau",
        cardHintConfig:
          "Compile des installateurs avec {{path}}, puis les envoie vers sa destination configurée.",
        cardHint:
          "Compile des installateurs, puis les envoie vers la destination configurée.",
        unsignedTesting:
          "Ces installateurs ne sont pas signés et réservés aux tests.",
        resultUnknown:
          "Le résultat est inconnu. La compilation ou l’envoi est peut-être encore en cours. Vérifiez la destination configurée avant de réessayer.",
        buildInstallers: "Compiler les installateurs",
        publishRelease: "Publier la version de bureau",
        buildingInstallers: "Compilation des installateurs...",
        buildingUploading: "Compilation et envoi...",
        inspectErrorTitle: "Impossible de vérifier la configuration de bureau",
        checking: "Vérification de la configuration de bureau...",
        notConfigured: "La version de bureau n’est pas configurée",
      },
      scripts: {
        custom: {
          empty: "Aucun script de publication",
          setup:
            "Ce projet n’en déclare aucun. Ajoutez-en dans amble.publish.json ou package.json.",
          completed: "Commande de publication terminée",
          result:
            "Consultez la destination de publication configurée par votre projet pour voir le résultat.",
          again: "Examiner une autre version",
          failed: "Échec de la publication",
        },
        desktop: {
          empty: "Aucune commande de bureau",
          setup:
            "Déclarez des scripts de compilation et de publication dans amble.publish.json et sélectionnez leurs ID dans desktop.scripts.",
          completed: "Commande de bureau terminée",
          result:
            "Consultez le dossier de sortie ou la destination de publication configurés par votre projet pour voir le résultat.",
          again: "Examiner une autre commande",
          failed: "Échec de la commande de bureau",
        },
        runScript: "Exécuter {{label}}",
        scriptFallback: "script",
        reading: "Lecture des scripts de publication...",
        inspectErrorTitle:
          "Impossible de lire les scripts de publication du projet",
        desktopHeading: "Compilation et publication de bureau",
        desktopHint:
          "Exécutez sur cet ordinateur une commande déclarée par ce projet. Sa configuration détermine la source, les cibles de compilation, la signature et la destination.",
        commands: "Commandes du projet",
        ack: "Je comprends que cela exécute sur cet ordinateur la commande de publication du projet.",
        unknown:
          "Le résultat d’une commande est inconnu. Vérifiez cet ordinateur ou sa destination de publication avant d’exécuter une autre commande.",
      },
      results: {
        finished: "Terminé",
        failed: "Échec",
        unknown: "Résultat inconnu",
        diagnostic: "Diagnostic : {{code}}",
        awaiting: "En attente d’une réponse",
      },
      action: {
        openSetup: "Ouvrir la configuration",
        checkAgain: "Vérifier à nouveau",
        waiting: "Attendez la fin de l'outil en cours",
        blocked:
          "Ce build ne peut pas définir une option dont cette action a besoin. Mettez à jour Amble pour l’exécuter.",
        runningLabel: "{{label}} est en cours d’exécution",
        notReady: "Pas prêt",
        track: "Piste",
        releaseStatus: "Statut de publication",
        hideOptions: "Masquer les options",
        options: "Options",
        optionsSet: "Options ({{count}} définies)",
      },
      scaffold: {
        presentAt: "Présent dans {{path}}",
        starterFor: "Modèle pour {{path}}",
        present: "Présent",
        preview: "Aperçu",
        updateAmble:
          "Mettez à jour Amble sur cet ordinateur pour prévisualiser et créer ce modèle en toute sécurité.",
        createTitle: "Créer {{path}}",
        previewHint:
          "Consultez le modèle complet ci-dessous. Amble conserve les fichiers existants. Cela crée un modèle ; terminez la configuration des tests avant de capturer.",
        createFile: "Créer le fichier",
      },
      signing: {
        title: "Identifiants de signature du code",
        stored:
          "Stockés uniquement sur cet ordinateur dans .amble/store/. Jamais envoyés à Amble.",
        repoJson: "JSON du dépôt de certificats",
        saveRepo: "Enregistrer le dépôt",
        matchPassword: "Mot de passe match",
        savePassword: "Enregistrer le mot de passe",
      },
      page: {
        disconnected:
          "Pas de connexion avec cet ordinateur. Les outils reviennent avec la connexion.",
        intro:
          "Outils de publication pour l’espace de travail actuel sur l’ordinateur sélectionné. La configuration, la capture et l’encadrement n’envoient pas de version.",
        checkingSetup: "Vérification de la configuration...",
        checkSetup: "Vérifier la configuration à nouveau",
        groupsLabel: "Groupes d’outils de publication",
        testflightNote:
          "Gérez les invitations par e-mail des testeurs dans App Store Connect. Les groupes externes exigent des notes What to Test dans le journal des modifications et une confirmation avant la distribution.",
        noActions: "Aucune action n’est disponible pour ce groupe.",
      },
      tools: {
        title: "Outils de publication",
        hint: "TestFlight, captures d’écran, signature du code, et plus",
      },
    },
  },
  "pt-BR": {
    toolkit: {
      targets: {
        mobile: "Celular",
        desktop: "Desktop",
        web: "Web",
        custom: "Personalizado",
        local: "Local",
      },
      tracks: {
        internal: "Interno",
        alpha: "Alpha",
        beta: "Beta",
        production: "Produção",
      },
      releaseStatuses: {
        draft: "Rascunho",
        completed: "Concluída",
        halted: "Interrompida",
        inProgress: "Em andamento",
      },
      statusWords: {
        draft: "rascunho",
        completed: "concluída",
        halted: "interrompida",
        inProgress: "em andamento",
      },
      groups: {
        upload: {
          label: "Envio",
          description: "Envie um build para a loja processar.",
        },
        testFlight: {
          label: "TestFlight",
          description: "Distribua um build para seus testadores do TestFlight.",
        },
        qualityChecks: {
          label: "Verificações de qualidade",
          description: "Valide metadados e credenciais antes de publicar.",
        },
        codeSigning: {
          label: "Assinatura de código",
          description:
            "Gerencie os certificados e perfis de que um build precisa.",
        },
        screenshots: {
          label: "Capturas de tela",
          description:
            "Capture e prepare capturas de tela para a App Store e outros destinos.",
        },
        versioning: {
          label: "Versões",
          description:
            "Leia os números de build que este projeto já usa nas lojas.",
        },
      },
      actions: {
        android_supply: {
          label: "Enviar para o Google Play",
          hint: "Envia o build para uma faixa do Play com o status de lançamento escolhido.",
        },
        ios_deliver: {
          label: "Enviar para o App Store Connect",
          hint: "Envia o .ipa com metadados e capturas de tela e, se você quiser, para análise.",
        },
        ios_pilot: {
          label: "Distribuir no TestFlight",
          hint: "Envia o build para o TestFlight. Grupos distribuem a testadores externos e podem enviar para a Beta App Review.",
        },
        ios_latest_testflight_build_number: {
          label: "Ler o build mais recente do TestFlight",
          hint: "Lê o número do build mais recente do TestFlight para o app.",
        },
        ios_precheck: {
          label: "Executar precheck",
          hint: "Verifica os metadados da App Store antes do envio.",
        },
        android_validate_credentials: {
          label: "Validar credenciais do Play",
          hint: "Confere o JSON da conta de serviço do Play antes de um envio.",
        },
        ios_match: {
          label: "Sincronizar assinatura de código",
          hint: "Sincroniza certificados e perfis de provisionamento do seu repositório de assinatura.",
        },
        ios_sigh: {
          label: "Obter perfil de provisionamento",
          hint: "Cria ou baixa o perfil de provisionamento do app.",
        },
        ios_cert: {
          label: "Obter certificado de assinatura",
          hint: "Cria ou baixa o certificado de assinatura do app.",
        },
        ios_pem: {
          label: "Obter certificado push",
          hint: "Cria ou renova o certificado de notificações push.",
        },
        ios_snapshot: {
          label: "Capturar telas do iOS",
          hint: "Executa os testes de interface do projeto e captura telas localizadas.",
        },
        android_screengrab: {
          label: "Capturar telas do Android",
          hint: "Executa os testes de instrumentação do projeto e captura telas.",
        },
        screenshots_frame: {
          label: "Emoldurar capturas",
          hint: "Adiciona molduras de dispositivo ao redor das capturas.",
        },
        android_track_version_codes: {
          label: "Ler códigos de versão da faixa do Play",
          hint: "Lê os códigos de versão já usados em uma faixa do Play.",
        },
      },
      parameters: {
        submitForReview: {
          label: "Enviar para revisão",
          hint: "Envia o build ao App Review após o envio.",
        },
        automaticRelease: {
          label: "Publicar automaticamente",
          hint: "Publica assim que a loja aprovar.",
        },
        phasedRelease: {
          label: "Lançamento em fases",
          hint: "Distribui ao longo de sete dias.",
        },
        uploadMetadata: { label: "Enviar metadados" },
        uploadScreenshots: { label: "Enviar capturas de tela" },
        changelog: { label: "Registro de alterações" },
        locales: {
          label: "Idiomas",
          hint: "Separados por vírgulas, p. ex. en-US, fr-FR.",
        },
        devices: {
          label: "Dispositivos",
          hint: "Nomes de dispositivos separados por vírgulas.",
        },
        testers: {
          label: "Testadores",
          hint: "Endereços de e-mail separados por vírgulas.",
        },
        groups: {
          label: "Grupos de teste externos",
          hint: "Grupos existentes do TestFlight, separados por vírgulas. Isso distribui externamente e pode enviar ao Beta App Review. Adicione notas de What to Test no registro de alterações e conclua as informações de revisão no App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "Uma opção excede o tamanho ou o número de valores compatíveis. Edite as opções antes de executar.",
        localeCodes:
          "Use códigos de idioma como en-US, fr-FR ou es-419, separados por vírgulas.",
        simulatorNames:
          "Digite o nome de cada simulador em uma linha, separados por vírgulas.",
        whatToTest:
          "Adicione notas de What to Test no registro de alterações antes de distribuir para grupos externos do TestFlight.",
        metadataChangelog:
          "Ao enviar os metadados do projeto, coloque as notas de versão nos arquivos release_notes.txt e deixe o registro de alterações vazio.",
        projectLane:
          "Este projeto contém um Fastfile ou Pluginfile. Remova-o do projeto antes de executar as ferramentas selecionadas do Amble.",
        fastlaneMissing:
          "O Fastlane não está disponível neste computador. Volte à configuração de Publicar para instalá-lo e verifique novamente.",
        hostRejected:
          "O host não conseguiu aceitar estas opções. Verifique as opções e atualize o Amble nos dois dispositivos.",
        iosSnapshot:
          "A captura do iOS não terminou. Verifique o Xcode, o esquema compartilhado de UI Test, o SnapshotHelper e o Snapfile no Mac e verifique novamente.",
        androidScreengrab:
          "A captura do Android não terminou. Verifique o emulador ou dispositivo, os APKs de depuração e de teste e o Screengrabfile no computador e verifique novamente.",
        frame:
          "O emolduramento não terminou. Verifique o ImageMagick, as imagens capturadas e as molduras de dispositivo no computador e verifique novamente.",
        check:
          "A verificação não terminou. Verifique a chave da loja salva e as permissões da conta no computador e verifique novamente.",
        signingTool:
          "A ferramenta de assinatura não terminou. Verifique a conta de assinatura, os certificados e o repositório no computador e verifique novamente.",
        upload:
          "O envio não terminou. Verifique o build assinado e as permissões da loja no computador antes de executá-lo novamente.",
        unconfirmedRun:
          "Uma execução anterior não foi confirmada. Verifique a loja ou o computador antes de executá-la novamente.",
        connectionChanged:
          "A conexão mudou durante esta execução. Verifique a loja ou o computador antes de executá-la novamente.",
        responseLost:
          "A resposta foi perdida. Esta ferramenta ainda pode estar em execução. Verifique a loja ou o computador antes de executá-la novamente.",
        toolFinished: "A ferramenta terminou.",
        setupUnavailable:
          "Algumas informações de configuração não estão disponíveis neste computador. As linhas de modelos existentes mostram a última verificação. Verifique a conexão e as versões do Amble e verifique novamente.",
        scaffoldFailed:
          "Não foi possível criar este modelo. Verifique o acesso de gravação ao projeto no computador.",
        scaffoldWritten:
          "Modelo criado. Conclua a configuração dos testes antes de capturar.",
        scaffoldRefused:
          "O arquivo foi preservado. Verifique se ele já existe ou se a configuração nativa ainda está faltando.",
        scaffoldLost:
          "A resposta foi perdida. Verifique se o arquivo existe no computador antes de criá-lo novamente.",
        signingSaved: "Salvo neste computador.",
        signingFailed:
          "Não foi possível salvar a credencial. Verifique o formato dela e o acesso de gravação ao projeto.",
        signingUnconfirmed:
          "Não foi possível confirmar o salvamento. Verifique a conexão e tente novamente.",
        needMacSigning:
          "Os certificados de assinatura são instalados no chaveiro do macOS. Conecte-se a um Mac e verifique novamente.",
        needPlayKey:
          "Conecte a chave da conta de serviço do Google Play em Configuração e verifique novamente.",
        needAppStoreKey:
          "Conecte a chave da API do App Store Connect em Configuração e verifique novamente.",
        needSigningRepo:
          "Salve um repositório de certificados em Assinatura de código e verifique novamente.",
        needMatchPassword:
          "Salve a senha do match em Assinatura de código e verifique novamente.",
        needIdentity:
          "Este projeto ainda não tem identificador de bundle nem nome de pacote. Adicione em Configuração e verifique novamente.",
        needIdentityNextStep: "Adicione em Configuração e verifique novamente.",
        needNewerClient:
          "Abra as ferramentas de lançamento em um cliente Amble atualizado para conferir a identidade do app.",
        needAndroidBundle:
          "Este projeto ainda não tem um bundle Android assinado. Compile em Publicar e depois execute isto.",
        needIosArtifact:
          "Este projeto ainda não tem um .ipa assinado. Compile em Publicar e depois execute isto.",
        needCapturesForFraming:
          "Faça as capturas primeiro e depois emoldure o resultado para a loja escolhida.",
        needFramingOutput:
          "Faça as capturas primeiro. A moldura lê fastlane/screenshots no iOS ou fastlane/metadata/android no Android.",
        needMacForCapture:
          "A captura no iOS precisa de um Mac com Xcode. Conecte-se a um Mac e verifique novamente.",
        needIosProject:
          "Gere primeiro o projeto iOS nativo no seu Mac e adicione um destino de teste de interface no Xcode.",
        needSnapfile:
          "Crie e edite o Snapfile no preparo das capturas e verifique novamente.",
        needAndroidProject:
          "Gere primeiro o projeto Android nativo (npx expo prebuild --platform android em um projeto Expo). Isso não envia nada a uma loja.",
        needScreengrabfile:
          "Crie e edite o Screengrabfile no preparo das capturas e compile os APKs de depuração e de teste.",
        needImageMagick:
          "Instale o ImageMagick neste computador e verifique novamente. O Fastlane baixa as molduras na primeira execução.",
        needXcode:
          "Instale o Xcode, selecione as ferramentas de linha de comando no Mac e verifique novamente.",
        needAndroidDevice:
          "Inicie um emulador Android ou conecte e autorize um dispositivo e verifique novamente.",
        needAppleSession:
          "Certificados push exigem uma sessão do Apple ID neste computador. Chaves da API do App Store Connect não autorizam o pem; entre primeiro com o Fastlane no host.",
        needProjectForUiTest:
          "Gere o projeto iOS nativo antes de criar um teste de interface. Depois adicione-o a um esquema de teste compartilhado no Xcode.",
        needProjectForInstrumentation:
          "Gere o projeto Android nativo antes de criar um teste de instrumentação.",
        consentSaved: "O Publicar pode ler a configuração deste projeto.",
        consentStale:
          "A configuração mudou depois da sua revisão. Leia novamente.",
      },
      common: {
        upload: "Enviar",
        back: "Voltar",
        cancel: "Cancelar",
        tryAgain: "Tentar novamente",
        checkAgain: "Verificar novamente",
        running: "Executando...",
        run: "Executar",
        ready: "Pronto",
        connectTitle: "Conecte-se para publicar",
        connectBody:
          "Conecte este espaço de trabalho ao seu computador e reabra Publicar.",
        requestFailed:
          "O computador não conseguiu concluir esta solicitação. Verifique a conexão dele e seu acesso de publicação e tente novamente.",
        recheck: "Verifiquei o destino — verificar novamente",
        listAnd: " e ",
        loadingDestinations: "Carregando destinos...",
        reviewAnotherRelease: "Revisar outro lançamento",
        checkBeforeRetry: "Verifique o destino antes de tentar novamente",
        publishingFailed: "Falha na publicação",
      },
      irreversible: {
        androidSupply:
          "Isso publica o pacote Android na faixa {{track}} com o status {{status}}. Não é possível desfazer.",
        iosPilot:
          "Isso envia e distribui o build para grupos externos do TestFlight, pode enviá-lo à Apple para o Beta App Review e pode notificar os testadores. Conclua as informações de revisão beta no App Store Connect antes de confirmar.",
        generic: "Esta ação não pode ser desfeita.",
        confirmTitle: "Confirmar {{label}}",
        confirmUpload: "Confirmar envio",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "PC com Windows",
          linux: "computador Linux",
          other: "computador",
        },
        signingSign: "Assinar e notarizar",
        signingSkip: "Pular assinatura (teste)",
        destUpload: "Compilar e enviar",
        destLocal: "Somente instaladores",
        buildFor: "Compilar para",
        signing: "Assinatura",
        unsignedBadge: "Não assinado",
        unsignedNote: "Estes instaladores não são assinados nem notarizados.",
        destination: "Destino",
        uploadsTo: "Envia para {{provider}}.",
        noPublishDestination:
          "Este projeto não declara nenhum destino de publicação. Adicione um à configuração do electron-builder ou compile apenas os instaladores.",
        genericServer: "Servidor genérico",
        completedTitle: "Lançamento para desktop concluído",
        installers: "Instaladores",
        installersIn: "Os instaladores estão em {{dir}}.",
        outputFolder: "a pasta de saída do projeto",
        checkDestination:
          "Verifique o destino configurado pelo seu projeto para ver o lançamento enviado.",
        ackUpload:
          "Entendo que isso compila instaladores e os envia ao destino configurado.",
        ackLocalUnsigned:
          "Entendo que estes instaladores não são assinados e servem apenas para testes neste computador.",
        ackLocalNoCredentials:
          "Entendo que este computador não tem credenciais de assinatura, então o build pode ficar sem assinatura ou falhar.",
        ackLocal:
          "Entendo que isso compila instaladores neste computador sem enviá-los.",
        ackUploadUnsigned:
          "Entendo que isso envia instaladores não assinados ao destino configurado.",
        ackUploadNoCredentials:
          "Entendo que este computador não tem credenciais de assinatura; o build pode ficar sem assinatura ou falhar, e é enviado ao destino configurado.",
        effectBasic: "Compilar instaladores para desktop neste computador",
        effectTitle: "Compilar instaladores para {{targets}} neste {{host}}",
        desktopWord: "desktop",
        effectLocal: "Nenhum destino de envio selecionado.",
        effectLocalDir: "Os instaladores são gravados em {{dir}}.",
        effectUpload: "Envia os instaladores para {{destination}}.",
        projectDestination: "o destino configurado pelo seu projeto",
        cardTitle: "Lançamento para desktop",
        cardHintConfig:
          "Compila instaladores com {{path}} e depois os envia ao destino configurado.",
        cardHint:
          "Compila instaladores e depois os envia ao destino configurado.",
        unsignedTesting:
          "Estes instaladores não são assinados e servem apenas para testes.",
        resultUnknown:
          "O resultado é desconhecido. A compilação ou o envio ainda pode estar em andamento. Verifique o destino configurado antes de tentar novamente.",
        buildInstallers: "Compilar instaladores",
        publishRelease: "Publicar lançamento para desktop",
        buildingInstallers: "Compilando instaladores...",
        buildingUploading: "Compilando e enviando...",
        inspectErrorTitle:
          "Não foi possível verificar a configuração de desktop",
        checking: "Verificando a configuração de desktop...",
        notConfigured: "O lançamento para desktop não está configurado",
      },
      scripts: {
        custom: {
          empty: "Nenhum script de publicação",
          setup:
            "Este projeto não declara nenhum. Adicione-os em amble.publish.json ou package.json.",
          completed: "Comando de publicação concluído",
          result:
            "Verifique o destino de publicação configurado pelo seu projeto para ver o resultado.",
          again: "Revisar outro lançamento",
          failed: "Falha na publicação",
        },
        desktop: {
          empty: "Nenhum comando de desktop",
          setup:
            "Declare scripts de compilação e lançamento em amble.publish.json e selecione seus IDs em desktop.scripts.",
          completed: "Comando de desktop concluído",
          result:
            "Verifique a pasta de saída ou o destino de lançamento configurado pelo seu projeto para ver o resultado.",
          again: "Revisar outro comando",
          failed: "Falha no comando de desktop",
        },
        runScript: "Executar {{label}}",
        scriptFallback: "script",
        reading: "Lendo scripts de publicação...",
        inspectErrorTitle:
          "Não foi possível ler os scripts de publicação do projeto",
        desktopHeading: "Compilação e lançamento para desktop",
        desktopHint:
          "Execute neste computador um comando declarado por este projeto. A configuração dele determina a origem, os destinos de compilação, a assinatura e o destino.",
        commands: "Comandos do projeto",
        ack: "Entendo que isso executa neste computador o comando de lançamento do projeto.",
        unknown:
          "O resultado de um comando é desconhecido. Verifique este computador ou o destino de lançamento antes de executar outro comando.",
      },
      results: {
        finished: "Concluído",
        failed: "Falhou",
        unknown: "Resultado desconhecido",
        diagnostic: "Diagnóstico: {{code}}",
        awaiting: "Ainda aguardando uma resposta",
      },
      action: {
        openSetup: "Abrir configuração",
        checkAgain: "Verificar novamente",
        waiting: "Aguarde a ferramenta em execução terminar",
        blocked:
          "Este build não consegue definir uma opção de que esta ação precisa. Atualize o Amble para executá-la.",
        runningLabel: "{{label}} está em execução",
        notReady: "Não está pronto",
        track: "Faixa",
        releaseStatus: "Status do lançamento",
        hideOptions: "Ocultar opções",
        options: "Opções",
        optionsSet: "Opções ({{count}} definidas)",
      },
      scaffold: {
        presentAt: "Presente em {{path}}",
        starterFor: "Modelo para {{path}}",
        present: "Presente",
        preview: "Pré-visualizar",
        updateAmble:
          "Atualize o Amble neste computador para pré-visualizar e criar este modelo com segurança.",
        createTitle: "Criar {{path}}",
        previewHint:
          "Revise o modelo completo abaixo. O Amble preserva os arquivos existentes. Isso cria um modelo; conclua a configuração dos testes antes de capturar.",
        createFile: "Criar arquivo",
      },
      signing: {
        title: "Credenciais de assinatura de código",
        stored:
          "Armazenadas apenas neste computador em .amble/store/. Nunca enviadas ao Amble.",
        repoJson: "JSON do repositório de certificados",
        saveRepo: "Salvar repositório",
        matchPassword: "Senha do match",
        savePassword: "Salvar senha",
      },
      page: {
        disconnected:
          "Sem conexão com este computador. As ferramentas voltam quando a conexão voltar.",
        intro:
          "Ferramentas de lançamento para o espaço de trabalho atual no computador selecionado. Configuração, captura e emolduramento não enviam um lançamento.",
        checkingSetup: "Verificando a configuração...",
        checkSetup: "Verificar a configuração novamente",
        groupsLabel: "Grupos de ferramentas de lançamento",
        testflightNote:
          "Gerencie os convites por e-mail dos testadores no App Store Connect. Grupos externos exigem notas de What to Test no registro de alterações e confirmação antes da distribuição.",
        noActions: "Nenhuma ação disponível para este grupo.",
      },
      tools: {
        title: "Ferramentas de lançamento",
        hint: "TestFlight, capturas de tela, assinatura de código e mais",
      },
    },
  },
  ru: {
    toolkit: {
      targets: {
        mobile: "Мобильное",
        desktop: "Компьютер",
        web: "Веб",
        custom: "Своё",
        local: "Локально",
      },
      tracks: {
        internal: "Внутренний",
        alpha: "Alpha",
        beta: "Beta",
        production: "Рабочий",
      },
      releaseStatuses: {
        draft: "Черновик",
        completed: "Завершён",
        halted: "Остановлен",
        inProgress: "В процессе",
      },
      statusWords: {
        draft: "черновик",
        completed: "завершён",
        halted: "остановлен",
        inProgress: "в процессе",
      },
      groups: {
        upload: {
          label: "Загрузка",
          description: "Отправьте сборку в магазин на обработку.",
        },
        testFlight: {
          label: "TestFlight",
          description: "Распространите сборку среди тестировщиков TestFlight.",
        },
        qualityChecks: {
          label: "Проверки качества",
          description: "Проверьте метаданные и учётные данные перед выпуском.",
        },
        codeSigning: {
          label: "Подпись кода",
          description:
            "Управляйте сертификатами и профилями, нужными для сборки.",
        },
        screenshots: {
          label: "Скриншоты",
          description:
            "Снимайте и готовьте скриншоты для App Store и других площадок.",
        },
        versioning: {
          label: "Версии",
          description:
            "Узнайте номера сборок, которые проект уже использует в магазинах.",
        },
      },
      actions: {
        android_supply: {
          label: "Загрузить в Google Play",
          hint: "Загружает сборку в трек Play с выбранным статусом релиза.",
        },
        ios_deliver: {
          label: "Загрузить в App Store Connect",
          hint: "Загружает .ipa с метаданными и снимками экрана и при желании отправляет на проверку.",
        },
        ios_pilot: {
          label: "Распространить через TestFlight",
          hint: "Загружает сборку в TestFlight. Группы получают её как внешние тестировщики; возможна отправка на бета-проверку.",
        },
        ios_latest_testflight_build_number: {
          label: "Узнать последнюю сборку TestFlight",
          hint: "Считывает номер самой свежей сборки приложения в TestFlight.",
        },
        ios_precheck: {
          label: "Запустить precheck",
          hint: "Проверяет метаданные App Store перед отправкой.",
        },
        android_validate_credentials: {
          label: "Проверить учётные данные Play",
          hint: "Проверяет JSON сервисного аккаунта Play перед загрузкой.",
        },
        ios_match: {
          label: "Синхронизировать подпись кода",
          hint: "Синхронизирует сертификаты и профили из вашего репозитория подписи.",
        },
        ios_sigh: {
          label: "Получить профиль подготовки",
          hint: "Создаёт или скачивает профиль подготовки приложения.",
        },
        ios_cert: {
          label: "Получить сертификат подписи",
          hint: "Создаёт или скачивает сертификат подписи приложения.",
        },
        ios_pem: {
          label: "Получить push-сертификат",
          hint: "Создаёт или обновляет сертификат push-уведомлений.",
        },
        ios_snapshot: {
          label: "Снять скриншоты iOS",
          hint: "Запускает UI-тесты проекта и снимает локализованные скриншоты.",
        },
        android_screengrab: {
          label: "Снять скриншоты Android",
          hint: "Запускает инструментальные тесты проекта и снимает скриншоты.",
        },
        screenshots_frame: {
          label: "Добавить рамки к скриншотам",
          hint: "Добавляет рамки устройств вокруг снятых скриншотов.",
        },
        android_track_version_codes: {
          label: "Узнать коды версий трека Play",
          hint: "Считывает коды версий, уже использованные в треке Play.",
        },
      },
      parameters: {
        submitForReview: {
          label: "Отправить на проверку",
          hint: "Отправляет сборку в App Review после загрузки.",
        },
        automaticRelease: {
          label: "Выпустить автоматически",
          hint: "Выпускается сразу после одобрения магазином.",
        },
        phasedRelease: {
          label: "Поэтапный выпуск",
          hint: "Раскатывается в течение семи дней.",
        },
        uploadMetadata: { label: "Загрузить метаданные" },
        uploadScreenshots: { label: "Загрузить скриншоты" },
        changelog: { label: "Список изменений" },
        locales: {
          label: "Языки",
          hint: "Через запятую, например en-US, fr-FR.",
        },
        devices: {
          label: "Устройства",
          hint: "Названия устройств через запятую.",
        },
        testers: {
          label: "Тестировщики",
          hint: "Адреса электронной почты через запятую.",
        },
        groups: {
          label: "Внешние группы тестирования",
          hint: "Существующие группы TestFlight через запятую. Это распространяет сборку вовне и может отправить её в Beta App Review. Добавьте заметки What to Test в список изменений и заполните данные для проверки в App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "Один из параметров превышает допустимую длину или число значений. Измените параметры перед запуском.",
        localeCodes:
          "Используйте коды языков, например en-US, fr-FR или es-419, через запятую.",
        simulatorNames:
          "Введите название каждого симулятора в одной строке, через запятую.",
        whatToTest:
          "Добавьте заметки What to Test в список изменений перед распространением во внешние группы TestFlight.",
        metadataChangelog:
          "При загрузке метаданных проекта поместите заметки к выпуску в файлы release_notes.txt, а список изменений оставьте пустым.",
        projectLane:
          "В проекте есть Fastfile или Pluginfile. Уберите его из проекта перед запуском выбранных инструментов Amble.",
        fastlaneMissing:
          "Fastlane недоступен на этом компьютере. Вернитесь к настройке публикации, чтобы установить его, и проверьте снова.",
        hostRejected:
          "Хост не смог принять эти параметры. Проверьте параметры и обновите Amble на обоих устройствах.",
        iosSnapshot:
          "Съёмка iOS не завершилась. Проверьте Xcode, общую схему UI Test, SnapshotHelper и Snapfile на Mac, затем проверьте снова.",
        androidScreengrab:
          "Съёмка Android не завершилась. Проверьте эмулятор или устройство, отладочный и тестовый APK и Screengrabfile на компьютере, затем проверьте снова.",
        frame:
          "Добавление рамок не завершилось. Проверьте ImageMagick, снятые изображения и рамки устройств на компьютере, затем проверьте снова.",
        check:
          "Проверка не завершилась. Проверьте сохранённый ключ магазина и права учётной записи на компьютере, затем проверьте снова.",
        signingTool:
          "Инструмент подписи не завершил работу. Проверьте учётную запись подписи, сертификаты и репозиторий на компьютере, затем проверьте снова.",
        upload:
          "Загрузка не завершилась. Проверьте подписанную сборку и права в магазине на компьютере, прежде чем запускать снова.",
        unconfirmedRun:
          "Предыдущий запуск не подтверждён. Проверьте магазин или компьютер, прежде чем запускать снова.",
        connectionChanged:
          "Соединение изменилось во время запуска. Проверьте магазин или компьютер, прежде чем запускать снова.",
        responseLost:
          "Ответ потерян. Возможно, инструмент ещё работает. Проверьте магазин или компьютер, прежде чем запускать снова.",
        toolFinished: "Инструмент завершил работу.",
        setupUnavailable:
          "Часть сведений о настройке недоступна с этого компьютера. Существующие строки шаблонов показывают результат последней проверки. Проверьте подключение и версии Amble, затем проверьте снова.",
        scaffoldFailed:
          "Не удалось создать шаблон. Проверьте доступ на запись в проект на компьютере.",
        scaffoldWritten:
          "Шаблон создан. Завершите настройку тестов перед съёмкой.",
        scaffoldRefused:
          "Файл сохранён без изменений. Проверьте, существует ли он уже или не хватает нативной настройки.",
        scaffoldLost:
          "Ответ потерян. Проверьте наличие файла на компьютере, прежде чем создавать его снова.",
        signingSaved: "Сохранено на этом компьютере.",
        signingFailed:
          "Не удалось сохранить учётные данные. Проверьте их формат и доступ на запись в проект.",
        signingUnconfirmed:
          "Не удалось подтвердить сохранение. Проверьте подключение и повторите попытку.",
        needMacSigning:
          "Сертификаты подписи устанавливаются в связку ключей macOS. Подключитесь к Mac и проверьте снова.",
        needPlayKey:
          "Подключите ключ сервисного аккаунта Google Play в настройке и проверьте снова.",
        needAppStoreKey:
          "Подключите ключ API App Store Connect в настройке и проверьте снова.",
        needSigningRepo:
          "Сохраните репозиторий сертификатов в разделе подписи кода и проверьте снова.",
        needMatchPassword:
          "Сохраните пароль match в разделе подписи кода и проверьте снова.",
        needIdentity:
          "В проекте ещё нет идентификатора пакета. Добавьте его в настройке и проверьте снова.",
        needIdentityNextStep: "Добавьте его в настройке и проверьте снова.",
        needNewerClient:
          "Откройте инструменты выпуска в обновлённом клиенте Amble, чтобы проверить идентификатор приложения.",
        needAndroidBundle:
          "В проекте ещё нет подписанного пакета Android. Соберите его в разделе публикации, затем запустите это действие.",
        needIosArtifact:
          "В проекте ещё нет подписанного .ipa. Соберите его в разделе публикации, затем запустите это действие.",
        needCapturesForFraming:
          "Сначала сделайте снимки экрана, затем добавьте рамки для выбранного магазина.",
        needFramingOutput:
          "Сначала сделайте снимки экрана. Рамки берут fastlane/screenshots для iOS или fastlane/metadata/android для Android.",
        needMacForCapture:
          "Для снимков iOS нужен Mac с Xcode. Подключитесь к Mac и проверьте снова.",
        needIosProject:
          "Сначала создайте нативный проект iOS на Mac, затем добавьте цель UI-тестов в Xcode.",
        needSnapfile:
          "Создайте и отредактируйте Snapfile при подготовке снимков и проверьте снова.",
        needAndroidProject:
          "Сначала создайте нативный проект Android (npx expo prebuild --platform android для проекта Expo). Это ничего не загружает в магазин.",
        needScreengrabfile:
          "Создайте и отредактируйте Screengrabfile при подготовке снимков, затем соберите отладочный и тестовый APK.",
        needImageMagick:
          "Установите ImageMagick на этом компьютере и проверьте снова. Fastlane скачает рамки устройств при первом запуске.",
        needXcode:
          "Установите Xcode, выберите его инструменты командной строки на Mac и проверьте снова.",
        needAndroidDevice:
          "Запустите эмулятор Android или подключите и авторизуйте устройство и проверьте снова.",
        needAppleSession:
          "Для push-сертификатов нужен сеанс Apple ID на этом компьютере. Ключи API App Store Connect не подходят для pem; сначала войдите через Fastlane на хосте.",
        needProjectForUiTest:
          "Создайте нативный проект iOS перед добавлением UI-теста. Затем добавьте его в общую тестовую схему Xcode.",
        needProjectForInstrumentation:
          "Создайте нативный проект Android перед добавлением инструментального теста.",
        consentSaved:
          "Раздел публикации может читать конфигурацию этого проекта.",
        consentStale:
          "Конфигурация изменилась после проверки. Прочитайте её снова.",
      },
      common: {
        upload: "Загрузить",
        back: "Назад",
        cancel: "Отмена",
        tryAgain: "Повторить",
        checkAgain: "Проверить снова",
        running: "Выполняется...",
        run: "Запустить",
        ready: "Готово",
        connectTitle: "Подключитесь для публикации",
        connectBody:
          "Подключите это рабочее пространство к компьютеру и снова откройте «Публикация».",
        requestFailed:
          "Компьютер не смог выполнить запрос. Проверьте его подключение и права на публикацию, затем повторите попытку.",
        recheck: "Я проверил назначение — проверить снова",
        listAnd: " и ",
        loadingDestinations: "Загрузка направлений...",
        reviewAnotherRelease: "Проверить другой выпуск",
        checkBeforeRetry: "Проверьте назначение перед повтором",
        publishingFailed: "Не удалось опубликовать",
      },
      irreversible: {
        androidSupply:
          "Пакет Android будет опубликован в треке {{track}} со статусом {{status}}. Это нельзя отменить.",
        iosPilot:
          "Сборка будет загружена и распространена во внешние группы TestFlight, может быть отправлена в Apple на Beta App Review, а тестировщики могут получить уведомления. Перед подтверждением заполните данные для бета-проверки в App Store Connect.",
        generic: "Это действие нельзя отменить.",
        confirmTitle: "Подтвердить: {{label}}",
        confirmUpload: "Подтвердить загрузку",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "ПК с Windows",
          linux: "компьютер с Linux",
          other: "компьютер",
        },
        signingSign: "Подписать и нотаризовать",
        signingSkip: "Без подписи (тест)",
        destUpload: "Собрать и загрузить",
        destLocal: "Только установщики",
        buildFor: "Собрать для",
        signing: "Подпись",
        unsignedBadge: "Без подписи",
        unsignedNote: "Эти установщики не подписаны и не нотаризованы.",
        destination: "Назначение",
        uploadsTo: "Загрузка в {{provider}}.",
        noPublishDestination:
          "В проекте не указано место публикации. Добавьте его в конфигурацию electron-builder или соберите только установщики.",
        genericServer: "Обычный сервер",
        completedTitle: "Выпуск для компьютера завершён",
        installers: "Установщики",
        installersIn: "Установщики находятся в {{dir}}.",
        outputFolder: "выходной папке проекта",
        checkDestination:
          "Проверьте место, указанное в вашем проекте, чтобы увидеть загруженный выпуск.",
        ackUpload:
          "Я понимаю, что будут собраны установщики и загружены в указанное место назначения.",
        ackLocalUnsigned:
          "Я понимаю, что эти установщики не подписаны и подходят только для тестов на этом компьютере.",
        ackLocalNoCredentials:
          "Я понимаю, что на этом компьютере нет данных для подписи, поэтому сборка может быть без подписи или завершиться ошибкой.",
        ackLocal:
          "Я понимаю, что установщики будут собраны на этом компьютере без загрузки.",
        ackUploadUnsigned:
          "Я понимаю, что неподписанные установщики будут загружены в указанное место назначения.",
        ackUploadNoCredentials:
          "Я понимаю, что на этом компьютере нет данных для подписи; сборка может быть без подписи или завершиться ошибкой, и она будет загружена в указанное место назначения.",
        effectBasic: "Собрать установщики для компьютера на этом компьютере",
        effectTitle:
          "Собрать установщики для {{targets}} на этом устройстве ({{host}})",
        desktopWord: "компьютера",
        effectLocal: "Место загрузки не выбрано.",
        effectLocalDir: "Установщики записываются в {{dir}}.",
        effectUpload: "Установщики будут загружены в {{destination}}.",
        projectDestination: "место, указанное в вашем проекте",
        cardTitle: "Выпуск для компьютера",
        cardHintConfig:
          "Собирает установщики с помощью {{path}}, затем загружает их в указанное место назначения.",
        cardHint:
          "Собирает установщики, затем загружает их в указанное место назначения.",
        unsignedTesting:
          "Эти установщики не подписаны и подходят только для тестов.",
        resultUnknown:
          "Результат неизвестен. Сборка или загрузка могут ещё выполняться. Проверьте указанное место назначения, прежде чем повторять.",
        buildInstallers: "Собрать установщики",
        publishRelease: "Опубликовать выпуск для компьютера",
        buildingInstallers: "Сборка установщиков...",
        buildingUploading: "Сборка и загрузка...",
        inspectErrorTitle: "Не удалось проверить конфигурацию для компьютера",
        checking: "Проверка конфигурации для компьютера...",
        notConfigured: "Выпуск для компьютера не настроен",
      },
      scripts: {
        custom: {
          empty: "Нет скриптов публикации",
          setup:
            "В проекте их нет. Добавьте их в amble.publish.json или package.json.",
          completed: "Команда публикации выполнена",
          result:
            "Проверьте результат в месте публикации, указанном в вашем проекте.",
          again: "Проверить другой выпуск",
          failed: "Не удалось опубликовать",
        },
        desktop: {
          empty: "Нет команд для компьютера",
          setup:
            "Объявите скрипты сборки и выпуска в amble.publish.json и выберите их ID в desktop.scripts.",
          completed: "Команда для компьютера выполнена",
          result:
            "Проверьте результат в выходной папке или месте выпуска, указанных в вашем проекте.",
          again: "Проверить другую команду",
          failed: "Не удалось выполнить команду для компьютера",
        },
        runScript: "Запустить: {{label}}",
        scriptFallback: "скрипт",
        reading: "Чтение скриптов публикации...",
        inspectErrorTitle: "Не удалось прочитать скрипты публикации проекта",
        desktopHeading: "Сборка и выпуск для компьютера",
        desktopHint:
          "Запустите на этом компьютере команду, объявленную проектом. Её конфигурация определяет источник, цели сборки, подпись и назначение.",
        commands: "Команды проекта",
        ack: "Я понимаю, что на этом компьютере будет запущена команда выпуска проекта.",
        unknown:
          "Результат команды неизвестен. Проверьте этот компьютер или место выпуска, прежде чем запускать другую команду.",
      },
      results: {
        finished: "Завершено",
        failed: "Ошибка",
        unknown: "Результат неизвестен",
        diagnostic: "Диагностика: {{code}}",
        awaiting: "Всё ещё ожидание ответа",
      },
      action: {
        openSetup: "Открыть настройку",
        checkAgain: "Проверить снова",
        waiting: "Дождитесь завершения запущенного инструмента",
        blocked:
          "Эта сборка не может задать параметр, нужный для этого действия. Обновите Amble, чтобы запустить его.",
        runningLabel: "{{label}}: выполняется",
        notReady: "Не готово",
        track: "Трек",
        releaseStatus: "Статус релиза",
        hideOptions: "Скрыть параметры",
        options: "Параметры",
        optionsSet: "Параметры (задано: {{count}})",
      },
      scaffold: {
        presentAt: "Есть в {{path}}",
        starterFor: "Шаблон для {{path}}",
        present: "Есть",
        preview: "Просмотр",
        updateAmble:
          "Обновите Amble на этом компьютере, чтобы безопасно просмотреть и создать этот шаблон.",
        createTitle: "Создать {{path}}",
        previewHint:
          "Просмотрите шаблон целиком ниже. Amble не трогает существующие файлы. Это создаёт шаблон; завершите настройку тестов перед съёмкой.",
        createFile: "Создать файл",
      },
      signing: {
        title: "Учётные данные подписи кода",
        stored:
          "Хранятся только на этом компьютере в .amble/store/. Никогда не отправляются в Amble.",
        repoJson: "JSON репозитория сертификатов",
        saveRepo: "Сохранить репозиторий",
        matchPassword: "Пароль match",
        savePassword: "Сохранить пароль",
      },
      page: {
        disconnected:
          "Нет соединения с этим компьютером. Инструменты вернутся вместе с соединением.",
        intro:
          "Инструменты выпуска для текущего рабочего пространства на выбранном компьютере. Настройка, съёмка и добавление рамок не загружают выпуск.",
        checkingSetup: "Проверка настройки...",
        checkSetup: "Проверить настройку снова",
        groupsLabel: "Группы инструментов выпуска",
        testflightNote:
          "Приглашения тестировщикам по почте управляются в App Store Connect. Для внешних групп нужны заметки What to Test в списке изменений и подтверждение перед распространением.",
        noActions: "Для этой группы нет доступных действий.",
      },
      tools: {
        title: "Инструменты выпуска",
        hint: "TestFlight, скриншоты, подпись кода и другое",
      },
    },
  },
  uk: {
    toolkit: {
      targets: {
        mobile: "Мобільне",
        desktop: "Комп’ютер",
        web: "Вебверсія",
        custom: "Власне",
        local: "Локально",
      },
      tracks: {
        internal: "Внутрішній",
        alpha: "Alpha",
        beta: "Beta",
        production: "Робочий",
      },
      releaseStatuses: {
        draft: "Чернетка",
        completed: "Завершено",
        halted: "Зупинено",
        inProgress: "Триває",
      },
      statusWords: {
        draft: "чернетка",
        completed: "завершено",
        halted: "зупинено",
        inProgress: "триває",
      },
      groups: {
        upload: {
          label: "Завантаження",
          description: "Надішліть збірку до магазину на обробку.",
        },
        testFlight: {
          label: "TestFlight",
          description: "Поширте збірку серед тестувальників TestFlight.",
        },
        qualityChecks: {
          label: "Перевірки якості",
          description: "Перевірте метадані й облікові дані перед випуском.",
        },
        codeSigning: {
          label: "Підпис коду",
          description:
            "Керуйте сертифікатами й профілями, потрібними для збірки.",
        },
        screenshots: {
          label: "Знімки екрана",
          description:
            "Робіть і готуйте знімки екрана для App Store та інших площадок.",
        },
        versioning: {
          label: "Версії",
          description:
            "Дізнайтеся номери збірок, які проєкт уже використовує в магазинах.",
        },
      },
      actions: {
        android_supply: {
          label: "Завантажити в Google Play",
          hint: "Завантажує збірку в трек Play з обраним статусом випуску.",
        },
        ios_deliver: {
          label: "Завантажити в App Store Connect",
          hint: "Завантажує .ipa з метаданими та знімками екрана і за бажання надсилає на перевірку.",
        },
        ios_pilot: {
          label: "Поширити через TestFlight",
          hint: "Завантажує збірку в TestFlight. Групи отримують її як зовнішні тестувальники; можливе надсилання на бета-перевірку.",
        },
        ios_latest_testflight_build_number: {
          label: "Дізнатися останню збірку TestFlight",
          hint: "Зчитує номер найновішої збірки застосунку в TestFlight.",
        },
        ios_precheck: {
          label: "Запустити precheck",
          hint: "Перевіряє метадані App Store перед надсиланням.",
        },
        android_validate_credentials: {
          label: "Перевірити облікові дані Play",
          hint: "Перевіряє JSON сервісного облікового запису Play перед завантаженням.",
        },
        ios_match: {
          label: "Синхронізувати підпис коду",
          hint: "Синхронізує сертифікати та профілі з вашого репозиторію підпису.",
        },
        ios_sigh: {
          label: "Отримати профіль надання",
          hint: "Створює або завантажує профіль надання застосунку.",
        },
        ios_cert: {
          label: "Отримати сертифікат підпису",
          hint: "Створює або завантажує сертифікат підпису застосунку.",
        },
        ios_pem: {
          label: "Отримати push-сертифікат",
          hint: "Створює або оновлює сертифікат push-сповіщень.",
        },
        ios_snapshot: {
          label: "Зняти знімки екрана iOS",
          hint: "Запускає UI-тести проєкту й знімає локалізовані знімки екрана.",
        },
        android_screengrab: {
          label: "Зняти знімки екрана Android",
          hint: "Запускає інструментальні тести проєкту й знімає знімки екрана.",
        },
        screenshots_frame: {
          label: "Додати рамки до знімків",
          hint: "Додає рамки пристроїв навколо знятих знімків екрана.",
        },
        android_track_version_codes: {
          label: "Дізнатися коди версій треку Play",
          hint: "Зчитує коди версій, що вже використані в треку Play.",
        },
      },
      parameters: {
        submitForReview: {
          label: "Надіслати на перевірку",
          hint: "Надсилає збірку до App Review після завантаження.",
        },
        automaticRelease: {
          label: "Випустити автоматично",
          hint: "Випускається одразу після схвалення магазином.",
        },
        phasedRelease: {
          label: "Поетапний випуск",
          hint: "Розгортається протягом семи днів.",
        },
        uploadMetadata: { label: "Завантажити метадані" },
        uploadScreenshots: { label: "Завантажити знімки екрана" },
        changelog: { label: "Список змін" },
        locales: { label: "Мови", hint: "Через кому, наприклад en-US, fr-FR." },
        devices: { label: "Пристрої", hint: "Назви пристроїв через кому." },
        testers: {
          label: "Тестувальники",
          hint: "Адреси електронної пошти через кому.",
        },
        groups: {
          label: "Зовнішні групи тестування",
          hint: "Наявні групи TestFlight через кому. Це поширює збірку назовні й може надіслати її до Beta App Review. Додайте нотатки What to Test до списку змін і заповніть дані для перевірки в App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "Один із параметрів перевищує допустиму довжину або кількість значень. Змініть параметри перед запуском.",
        localeCodes:
          "Використовуйте коди мов, як-от en-US, fr-FR або es-419, через кому.",
        simulatorNames:
          "Введіть назву кожного симулятора в одному рядку, через кому.",
        whatToTest:
          "Додайте нотатки What to Test до списку змін перед поширенням у зовнішні групи TestFlight.",
        metadataChangelog:
          "Під час завантаження метаданих проєкту помістіть нотатки до випуску у файли release_notes.txt, а список змін залиште порожнім.",
        projectLane:
          "У проєкті є Fastfile або Pluginfile. Приберіть його з проєкту перед запуском вибраних інструментів Amble.",
        fastlaneMissing:
          "Fastlane недоступний на цьому комп’ютері. Поверніться до налаштування публікації, щоб установити його, і перевірте знову.",
        hostRejected:
          "Хост не зміг прийняти ці параметри. Перевірте параметри й оновіть Amble на обох пристроях.",
        iosSnapshot:
          "Зйомка iOS не завершилася. Перевірте Xcode, спільну схему UI Test, SnapshotHelper і Snapfile на Mac, потім перевірте знову.",
        androidScreengrab:
          "Зйомка Android не завершилася. Перевірте емулятор або пристрій, налагоджувальний і тестовий APK та Screengrabfile на комп’ютері, потім перевірте знову.",
        frame:
          "Додавання рамок не завершилося. Перевірте ImageMagick, зняті зображення й рамки пристроїв на комп’ютері, потім перевірте знову.",
        check:
          "Перевірка не завершилася. Перевірте збережений ключ магазину та дозволи облікового запису на комп’ютері, потім перевірте знову.",
        signingTool:
          "Інструмент підпису не завершив роботу. Перевірте обліковий запис підпису, сертифікати й репозиторій на комп’ютері, потім перевірте знову.",
        upload:
          "Завантаження не завершилося. Перевірте підписану збірку й дозволи в магазині на комп’ютері, перш ніж запускати знову.",
        unconfirmedRun:
          "Попередній запуск не підтверджено. Перевірте магазин або комп’ютер, перш ніж запускати знову.",
        connectionChanged:
          "З’єднання змінилося під час запуску. Перевірте магазин або комп’ютер, перш ніж запускати знову.",
        responseLost:
          "Відповідь втрачено. Можливо, інструмент ще працює. Перевірте магазин або комп’ютер, перш ніж запускати знову.",
        toolFinished: "Інструмент завершив роботу.",
        setupUnavailable:
          "Частина відомостей про налаштування недоступна з цього комп’ютера. Наявні рядки шаблонів показують результат останньої перевірки. Перевірте з’єднання та версії Amble, потім перевірте знову.",
        scaffoldFailed:
          "Не вдалося створити шаблон. Перевірте доступ на запис у проєкт на комп’ютері.",
        scaffoldWritten:
          "Шаблон створено. Завершіть налаштування тестів перед зйомкою.",
        scaffoldRefused:
          "Файл збережено без змін. Перевірте, чи він уже існує або чи бракує нативного налаштування.",
        scaffoldLost:
          "Відповідь втрачено. Перевірте наявність файлу на комп’ютері, перш ніж створювати його знову.",
        signingSaved: "Збережено на цьому комп’ютері.",
        signingFailed:
          "Не вдалося зберегти облікові дані. Перевірте їхній формат і доступ на запис у проєкт.",
        signingUnconfirmed:
          "Не вдалося підтвердити збереження. Перевірте з’єднання й повторіть спробу.",
        needMacSigning:
          "Сертифікати підпису встановлюються у в’язку ключів macOS. Підключіться до Mac і перевірте знову.",
        needPlayKey:
          "Підключіть ключ сервісного облікового запису Google Play у налаштуванні та перевірте знову.",
        needAppStoreKey:
          "Підключіть ключ API App Store Connect у налаштуванні та перевірте знову.",
        needSigningRepo:
          "Збережіть репозиторій сертифікатів у розділі підпису коду та перевірте знову.",
        needMatchPassword:
          "Збережіть пароль match у розділі підпису коду та перевірте знову.",
        needIdentity:
          "У проєкті ще немає ідентифікатора пакета. Додайте його в налаштуванні та перевірте знову.",
        needIdentityNextStep: "Додайте його в налаштуванні та перевірте знову.",
        needNewerClient:
          "Відкрийте інструменти випуску в оновленому клієнті Amble, щоб перевірити ідентифікатор застосунку.",
        needAndroidBundle:
          "У проєкті ще немає підписаного пакета Android. Зберіть його в розділі публікації, потім запустіть цю дію.",
        needIosArtifact:
          "У проєкті ще немає підписаного .ipa. Зберіть його в розділі публікації, потім запустіть цю дію.",
        needCapturesForFraming:
          "Спершу зробіть знімки екрана, потім додайте рамки для обраної крамниці.",
        needFramingOutput:
          "Спершу зробіть знімки екрана. Рамки беруть fastlane/screenshots для iOS або fastlane/metadata/android для Android.",
        needMacForCapture:
          "Для знімків iOS потрібен Mac з Xcode. Підключіться до Mac і перевірте знову.",
        needIosProject:
          "Спершу створіть нативний проєкт iOS на Mac, потім додайте ціль UI-тестів у Xcode.",
        needSnapfile:
          "Створіть і відредагуйте Snapfile під час підготовки знімків та перевірте знову.",
        needAndroidProject:
          "Спершу створіть нативний проєкт Android (npx expo prebuild --platform android для проєкту Expo). Це нічого не завантажує в крамницю.",
        needScreengrabfile:
          "Створіть і відредагуйте Screengrabfile під час підготовки знімків, потім зберіть налагоджувальний і тестовий APK.",
        needImageMagick:
          "Установіть ImageMagick на цьому комп’ютері та перевірте знову. Fastlane завантажить рамки пристроїв під час першого запуску.",
        needXcode:
          "Установіть Xcode, виберіть його інструменти командного рядка на Mac і перевірте знову.",
        needAndroidDevice:
          "Запустіть емулятор Android або підключіть і авторизуйте пристрій та перевірте знову.",
        needAppleSession:
          "Для push-сертифікатів потрібен сеанс Apple ID на цьому комп’ютері. Ключі API App Store Connect не підходять для pem; спершу увійдіть через Fastlane на хості.",
        needProjectForUiTest:
          "Створіть нативний проєкт iOS перед додаванням UI-тесту. Потім додайте його до спільної тестової схеми Xcode.",
        needProjectForInstrumentation:
          "Створіть нативний проєкт Android перед додаванням інструментального тесту.",
        consentSaved:
          "Розділ публікації може читати конфігурацію цього проєкту.",
        consentStale:
          "Конфігурація змінилася після перегляду. Прочитайте її знову.",
      },
      common: {
        upload: "Завантажити",
        back: "Назад",
        cancel: "Скасувати",
        tryAgain: "Повторити",
        checkAgain: "Перевірити знову",
        running: "Виконується...",
        run: "Запустити",
        ready: "Готово",
        connectTitle: "Підключіться для публікації",
        connectBody:
          "Підключіть цей робочий простір до комп’ютера й знову відкрийте «Публікація».",
        requestFailed:
          "Комп’ютер не зміг виконати запит. Перевірте його з’єднання та права на публікацію, потім повторіть спробу.",
        recheck: "Я перевірив призначення — перевірити знову",
        listAnd: " і ",
        loadingDestinations: "Завантаження напрямів...",
        reviewAnotherRelease: "Перевірити інший випуск",
        checkBeforeRetry: "Перевірте призначення перед повтором",
        publishingFailed: "Не вдалося опублікувати",
      },
      irreversible: {
        androidSupply:
          "Пакет Android буде опубліковано в треку {{track}} зі статусом {{status}}. Це неможливо скасувати.",
        iosPilot:
          "Збірку буде завантажено й поширено у зовнішні групи TestFlight, її може бути надіслано до Apple на Beta App Review, а тестувальники можуть отримати сповіщення. Перед підтвердженням заповніть дані для бета-перевірки в App Store Connect.",
        generic: "Цю дію неможливо скасувати.",
        confirmTitle: "Підтвердити: {{label}}",
        confirmUpload: "Підтвердити завантаження",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "ПК з Windows",
          linux: "комп’ютер з Linux",
          other: "комп’ютер",
        },
        signingSign: "Підписати й нотаризувати",
        signingSkip: "Без підпису (тест)",
        destUpload: "Зібрати й завантажити",
        destLocal: "Лише інсталятори",
        buildFor: "Зібрати для",
        signing: "Підпис",
        unsignedBadge: "Без підпису",
        unsignedNote: "Ці інсталятори не підписано й не нотаризовано.",
        destination: "Призначення",
        uploadsTo: "Завантаження до {{provider}}.",
        noPublishDestination:
          "У проєкті не вказано місця публікації. Додайте його до конфігурації electron-builder або зберіть лише інсталятори.",
        genericServer: "Звичайний сервер",
        completedTitle: "Випуск для комп’ютера завершено",
        installers: "Інсталятори",
        installersIn: "Інсталятори розташовано в {{dir}}.",
        outputFolder: "вихідній теці проєкту",
        checkDestination:
          "Перевірте місце, указане у вашому проєкті, щоб побачити завантажений випуск.",
        ackUpload:
          "Я розумію, що буде зібрано інсталятори й завантажено їх у вказане призначення.",
        ackLocalUnsigned:
          "Я розумію, що ці інсталятори не підписано й вони придатні лише для тестів на цьому комп’ютері.",
        ackLocalNoCredentials:
          "Я розумію, що на цьому комп’ютері немає облікових даних для підпису, тож збірка може бути без підпису або завершитися помилкою.",
        ackLocal:
          "Я розумію, що інсталятори буде зібрано на цьому комп’ютері без завантаження.",
        ackUploadUnsigned:
          "Я розумію, що непідписані інсталятори буде завантажено у вказане призначення.",
        ackUploadNoCredentials:
          "Я розумію, що на цьому комп’ютері немає облікових даних для підпису; збірка може бути без підпису або завершитися помилкою, і її буде завантажено у вказане призначення.",
        effectBasic: "Зібрати інсталятори для комп’ютера на цьому комп’ютері",
        effectTitle:
          "Зібрати інсталятори для {{targets}} на цьому пристрої ({{host}})",
        desktopWord: "комп’ютера",
        effectLocal: "Місце завантаження не вибрано.",
        effectLocalDir: "Інсталятори записуються в {{dir}}.",
        effectUpload: "Інсталятори буде завантажено в {{destination}}.",
        projectDestination: "місце, указане у вашому проєкті",
        cardTitle: "Випуск для комп’ютера",
        cardHintConfig:
          "Збирає інсталятори за допомогою {{path}}, потім завантажує їх у вказане призначення.",
        cardHint:
          "Збирає інсталятори, потім завантажує їх у вказане призначення.",
        unsignedTesting:
          "Ці інсталятори не підписано, вони придатні лише для тестів.",
        resultUnknown:
          "Результат невідомий. Збірка або завантаження можуть ще тривати. Перевірте вказане призначення, перш ніж повторювати.",
        buildInstallers: "Зібрати інсталятори",
        publishRelease: "Опублікувати випуск для комп’ютера",
        buildingInstallers: "Збирання інсталяторів...",
        buildingUploading: "Збирання й завантаження...",
        inspectErrorTitle: "Не вдалося перевірити конфігурацію для комп’ютера",
        checking: "Перевірка конфігурації для комп’ютера...",
        notConfigured: "Випуск для комп’ютера не налаштовано",
      },
      scripts: {
        custom: {
          empty: "Немає скриптів публікації",
          setup:
            "У проєкті їх немає. Додайте їх до amble.publish.json або package.json.",
          completed: "Команду публікації виконано",
          result:
            "Перевірте результат у місці публікації, указаному у вашому проєкті.",
          again: "Перевірити інший випуск",
          failed: "Не вдалося опублікувати",
        },
        desktop: {
          empty: "Немає команд для комп’ютера",
          setup:
            "Оголосіть скрипти збирання та випуску в amble.publish.json і виберіть їхні ID у desktop.scripts.",
          completed: "Команду для комп’ютера виконано",
          result:
            "Перевірте результат у вихідній теці або місці випуску, указаних у вашому проєкті.",
          again: "Перевірити іншу команду",
          failed: "Не вдалося виконати команду для комп’ютера",
        },
        runScript: "Запустити: {{label}}",
        scriptFallback: "скрипт",
        reading: "Читання скриптів публікації...",
        inspectErrorTitle: "Не вдалося прочитати скрипти публікації проєкту",
        desktopHeading: "Збирання та випуск для комп’ютера",
        desktopHint:
          "Запустіть на цьому комп’ютері команду, оголошену проєктом. Її конфігурація визначає джерело, цілі збирання, підпис і призначення.",
        commands: "Команди проєкту",
        ack: "Я розумію, що на цьому комп’ютері буде запущено команду випуску проєкту.",
        unknown:
          "Результат команди невідомий. Перевірте цей комп’ютер або місце випуску, перш ніж запускати іншу команду.",
      },
      results: {
        finished: "Завершено",
        failed: "Помилка",
        unknown: "Результат невідомий",
        diagnostic: "Діагностика: {{code}}",
        awaiting: "Усе ще очікування відповіді",
      },
      action: {
        openSetup: "Відкрити налаштування",
        checkAgain: "Перевірити знову",
        waiting: "Дочекайтеся завершення запущеного інструмента",
        blocked:
          "Ця збірка не може задати параметр, потрібний для цієї дії. Оновіть Amble, щоб запустити її.",
        runningLabel: "{{label}}: виконується",
        notReady: "Не готово",
        track: "Трек",
        releaseStatus: "Статус випуску",
        hideOptions: "Сховати параметри",
        options: "Параметри",
        optionsSet: "Параметри (задано: {{count}})",
      },
      scaffold: {
        presentAt: "Є в {{path}}",
        starterFor: "Шаблон для {{path}}",
        present: "Є",
        preview: "Перегляд",
        updateAmble:
          "Оновіть Amble на цьому комп’ютері, щоб безпечно переглянути й створити цей шаблон.",
        createTitle: "Створити {{path}}",
        previewHint:
          "Перегляньте шаблон повністю нижче. Amble не чіпає наявні файли. Це створює шаблон; завершіть налаштування тестів перед зйомкою.",
        createFile: "Створити файл",
      },
      signing: {
        title: "Облікові дані підпису коду",
        stored:
          "Зберігаються лише на цьому комп’ютері в .amble/store/. Ніколи не надсилаються до Amble.",
        repoJson: "JSON репозиторію сертифікатів",
        saveRepo: "Зберегти репозиторій",
        matchPassword: "Пароль match",
        savePassword: "Зберегти пароль",
      },
      page: {
        disconnected:
          "Немає з'єднання з цим комп'ютером. Інструменти повернуться разом зі з'єднанням.",
        intro:
          "Інструменти випуску для поточного робочого простору на вибраному комп’ютері. Налаштування, зйомка та додавання рамок не завантажують випуск.",
        checkingSetup: "Перевірка налаштування...",
        checkSetup: "Перевірити налаштування знову",
        groupsLabel: "Групи інструментів випуску",
        testflightNote:
          "Запрошення тестувальникам електронною поштою керуються в App Store Connect. Для зовнішніх груп потрібні нотатки What to Test у списку змін і підтвердження перед поширенням.",
        noActions: "Для цієї групи немає доступних дій.",
      },
      tools: {
        title: "Інструменти випуску",
        hint: "TestFlight, знімки екрана, підпис коду й інше",
      },
    },
  },
  ar: {
    toolkit: {
      targets: {
        mobile: "الجوال",
        desktop: "سطح المكتب",
        web: "الويب",
        custom: "مخصص",
        local: "محلي",
      },
      tracks: {
        internal: "داخلي",
        alpha: "Alpha",
        beta: "Beta",
        production: "الإنتاج",
      },
      releaseStatuses: {
        draft: "مسودة",
        completed: "مكتمل",
        halted: "متوقف",
        inProgress: "قيد التنفيذ",
      },
      statusWords: {
        draft: "مسودة",
        completed: "مكتمل",
        halted: "متوقف",
        inProgress: "قيد التنفيذ",
      },
      groups: {
        upload: {
          label: "الرفع",
          description: "أرسل إصدارًا مبنيًا إلى المتجر لمعالجته.",
        },
        testFlight: {
          label: "TestFlight",
          description: "وزّع إصدارًا مبنيًا على مختبري TestFlight.",
        },
        qualityChecks: {
          label: "فحوصات الجودة",
          description: "تحقق من البيانات الوصفية وبيانات الاعتماد قبل الإصدار.",
        },
        codeSigning: {
          label: "توقيع الشيفرة",
          description:
            "أدر الشهادات والملفات التعريفية التي يحتاجها الإصدار المبني.",
        },
        screenshots: {
          label: "لقطات الشاشة",
          description: "التقط لقطات الشاشة وجهّزها لـ App Store ووجهات أخرى.",
        },
        versioning: {
          label: "الإصدارات",
          description:
            "اطّلع على أرقام الإصدارات المبنية التي يستخدمها هذا المشروع في المتاجر.",
        },
      },
      actions: {
        android_supply: {
          label: "الرفع إلى Google Play",
          hint: "يرفع الإصدار المبني إلى مسار في Play بحالة الإصدار المختارة.",
        },
        ios_deliver: {
          label: "الرفع إلى App Store Connect",
          hint: "يرفع ملف .ipa مع البيانات الوصفية ولقطات الشاشة، مع خيار إرساله للمراجعة.",
        },
        ios_pilot: {
          label: "التوزيع عبر TestFlight",
          hint: "يرفع الإصدار المبني إلى TestFlight. المجموعات توزّعه على مختبرين خارجيين وقد ترسله لمراجعة النسخة التجريبية.",
        },
        ios_latest_testflight_build_number: {
          label: "قراءة أحدث إصدار في TestFlight",
          hint: "يقرأ رقم أحدث إصدار مبني للتطبيق في TestFlight.",
        },
        ios_precheck: {
          label: "تشغيل precheck",
          hint: "يفحص البيانات الوصفية في App Store قبل الإرسال.",
        },
        android_validate_credentials: {
          label: "التحقق من بيانات اعتماد Play",
          hint: "يتحقق من ملف JSON لحساب خدمة Play قبل الرفع.",
        },
        ios_match: {
          label: "مزامنة توقيع الشيفرة",
          hint: "يزامن الشهادات وملفات التزويد من مستودع التوقيع لديك.",
        },
        ios_sigh: {
          label: "الحصول على ملف التوفير",
          hint: "ينشئ ملف التوفير للتطبيق أو ينزّله.",
        },
        ios_cert: {
          label: "الحصول على شهادة التوقيع",
          hint: "ينشئ شهادة توقيع التطبيق أو ينزّلها.",
        },
        ios_pem: {
          label: "الحصول على شهادة الإشعارات",
          hint: "ينشئ شهادة الإشعارات الفورية أو يجدّدها.",
        },
        ios_snapshot: {
          label: "التقاط لقطات شاشة iOS",
          hint: "يشغّل اختبارات واجهة المشروع ويلتقط لقطات شاشة محلية.",
        },
        android_screengrab: {
          label: "التقاط لقطات شاشة Android",
          hint: "يشغّل اختبارات القياس الآلي للمشروع ويلتقط لقطات الشاشة.",
        },
        screenshots_frame: {
          label: "إضافة إطارات للقطات الشاشة",
          hint: "يضيف إطارات أجهزة حول لقطات الشاشة الملتقطة.",
        },
        android_track_version_codes: {
          label: "قراءة رموز إصدارات مسار Play",
          hint: "يقرأ رموز الإصدارات المستخدمة بالفعل في مسار Play.",
        },
      },
      parameters: {
        submitForReview: {
          label: "الإرسال للمراجعة",
          hint: "يرسل الإصدار المبني إلى App Review بعد الرفع.",
        },
        automaticRelease: {
          label: "الإصدار تلقائيًا",
          hint: "يُصدر فور موافقة المتجر.",
        },
        phasedRelease: {
          label: "إصدار تدريجي",
          hint: "يُطرح على مدى سبعة أيام.",
        },
        uploadMetadata: { label: "رفع البيانات الوصفية" },
        uploadScreenshots: { label: "رفع لقطات الشاشة" },
        changelog: { label: "سجل التغييرات" },
        locales: { label: "اللغات", hint: "مفصولة بفواصل، مثل en-US, fr-FR." },
        devices: { label: "الأجهزة", hint: "أسماء الأجهزة مفصولة بفواصل." },
        testers: {
          label: "المختبرون",
          hint: "عناوين البريد الإلكتروني مفصولة بفواصل.",
        },
        groups: {
          label: "مجموعات الاختبار الخارجية",
          hint: "مجموعات TestFlight الموجودة مفصولة بفواصل. يوزّع هذا خارجيًا وقد يرسل إلى Beta App Review. أضف ملاحظات What to Test في سجل التغييرات وأكمل معلومات المراجعة في App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "أحد الخيارات يتجاوز الطول أو عدد القيم المدعوم. عدّل الخيارات قبل التشغيل.",
        localeCodes:
          "استخدم رموز اللغات مثل en-US أو fr-FR أو es-419، مفصولة بفواصل.",
        simulatorNames: "أدخل اسم كل محاكي في سطر واحد، مفصولة بفواصل.",
        whatToTest:
          "أضف ملاحظات What to Test في سجل التغييرات قبل التوزيع على مجموعات TestFlight الخارجية.",
        metadataChangelog:
          "عند رفع البيانات الوصفية للمشروع، ضع ملاحظات الإصدار في ملفات release_notes.txt واترك سجل التغييرات فارغًا.",
        projectLane:
          "يحتوي هذا المشروع على Fastfile أو Pluginfile. انقله خارج المشروع قبل تشغيل أدوات Amble المنتقاة.",
        fastlaneMissing:
          "Fastlane غير متاح على هذا الكمبيوتر. ارجع إلى إعداد النشر لتثبيته، ثم تحقق مرة أخرى.",
        hostRejected:
          "تعذّر على المضيف قبول هذه الخيارات. تحقق من الخيارات وحدّث Amble على الجهازين.",
        iosSnapshot:
          "لم يكتمل التقاط iOS. تحقق من Xcode ومخطط UI Test المشترك وSnapshotHelper وSnapfile على جهاز Mac، ثم تحقق مرة أخرى.",
        androidScreengrab:
          "لم يكتمل التقاط Android. تحقق من المحاكي أو الجهاز وحزمتي APK للتصحيح والاختبار وScreengrabfile على الكمبيوتر، ثم تحقق مرة أخرى.",
        frame:
          "لم تكتمل إضافة الإطارات. تحقق من ImageMagick والصور الملتقطة وإطارات الأجهزة على الكمبيوتر، ثم تحقق مرة أخرى.",
        check:
          "لم يكتمل الفحص. تحقق من مفتاح المتجر المحفوظ وأذونات الحساب على الكمبيوتر، ثم تحقق مرة أخرى.",
        signingTool:
          "لم تكتمل أداة التوقيع. تحقق من حساب التوقيع والشهادات والمستودع على الكمبيوتر، ثم تحقق مرة أخرى.",
        upload:
          "لم يكتمل الرفع. تحقق من الإصدار الموقّع وأذونات المتجر على الكمبيوتر قبل تشغيله مرة أخرى.",
        unconfirmedRun:
          "لم يتم تأكيد تشغيل سابق. تحقق من المتجر أو الكمبيوتر قبل تشغيله مرة أخرى.",
        connectionChanged:
          "تغيّر الاتصال أثناء هذا التشغيل. تحقق من المتجر أو الكمبيوتر قبل تشغيله مرة أخرى.",
        responseLost:
          "فُقدت الاستجابة. قد تكون هذه الأداة لا تزال تعمل. تحقق من المتجر أو الكمبيوتر قبل تشغيلها مرة أخرى.",
        toolFinished: "انتهت الأداة.",
        setupUnavailable:
          "بعض معلومات الإعداد غير متاحة من هذا الكمبيوتر. تعرض صفوف القوالب الموجودة نتيجة آخر فحص. تحقق من الاتصال وإصدارات Amble، ثم تحقق مرة أخرى.",
        scaffoldFailed:
          "تعذّر إنشاء هذا القالب. تحقق من صلاحية الكتابة إلى المشروع على الكمبيوتر.",
        scaffoldWritten: "تم إنشاء القالب. أكمل إعداد الاختبار قبل الالتقاط.",
        scaffoldRefused:
          "تم الإبقاء على الملف. تحقق مما إذا كان موجودًا بالفعل أو ما زال الإعداد الأصلي ناقصًا.",
        scaffoldLost:
          "فُقدت الاستجابة. تحقق من وجود الملف على الكمبيوتر قبل إنشائه مرة أخرى.",
        signingSaved: "تم الحفظ على هذا الكمبيوتر.",
        signingFailed:
          "تعذّر حفظ بيانات الاعتماد. تحقق من تنسيقها وصلاحية الكتابة إلى المشروع.",
        signingUnconfirmed: "تعذّر تأكيد الحفظ. تحقق من الاتصال وحاول مرة أخرى.",
        needMacSigning:
          "تُثبَّت شهادات التوقيع في سلسلة مفاتيح macOS. اتصل بجهاز Mac ثم تحقق مرة أخرى.",
        needPlayKey:
          "اربط مفتاح حساب خدمة Google Play في الإعداد، ثم تحقق مرة أخرى.",
        needAppStoreKey:
          "اربط مفتاح واجهة App Store Connect البرمجية في الإعداد، ثم تحقق مرة أخرى.",
        needSigningRepo:
          "احفظ مستودع شهادات في توقيع الشيفرة، ثم تحقق مرة أخرى.",
        needMatchPassword:
          "احفظ كلمة مرور match في توقيع الشيفرة، ثم تحقق مرة أخرى.",
        needIdentity:
          "ليس لهذا المشروع معرّف حزمة بعد. أضفه في الإعداد، ثم تحقق مرة أخرى.",
        needIdentityNextStep: "أضفه في الإعداد، ثم تحقق مرة أخرى.",
        needNewerClient:
          "افتح أدوات الإصدار في عميل Amble محدّث للتحقق من هوية التطبيق.",
        needAndroidBundle:
          "لا توجد حزمة Android موقّعة في هذا المشروع بعد. ابنها من النشر ثم شغّل هذا.",
        needIosArtifact:
          "لا يوجد ملف .ipa موقّع في هذا المشروع بعد. ابنه من النشر ثم شغّل هذا.",
        needCapturesForFraming:
          "التقط لقطات الشاشة أولاً، ثم أضف الإطارات للمتجر المختار.",
        needFramingOutput:
          "التقط لقطات الشاشة أولاً. تقرأ الإطارات fastlane/screenshots لنظام iOS أو fastlane/metadata/android لنظام Android.",
        needMacForCapture:
          "التقاط iOS يحتاج إلى جهاز Mac مع Xcode. اتصل بجهاز Mac ثم تحقق مرة أخرى.",
        needIosProject:
          "أنشئ مشروع iOS الأصلي على جهاز Mac أولاً، ثم أضف هدف اختبار واجهة في Xcode.",
        needSnapfile:
          "أنشئ ملف Snapfile وعدّله في تجهيز لقطات الشاشة، ثم تحقق مرة أخرى.",
        needAndroidProject:
          "أنشئ مشروع Android الأصلي أولاً (npx expo prebuild --platform android لمشروع Expo). لا يرفع هذا شيئاً إلى أي متجر.",
        needScreengrabfile:
          "أنشئ ملف Screengrabfile وعدّله في تجهيز لقطات الشاشة، ثم ابنِ حزمتي APK للتصحيح والاختبار.",
        needImageMagick:
          "ثبّت ImageMagick على هذا الكمبيوتر، ثم تحقق مرة أخرى. ينزّل Fastlane إطارات الأجهزة في أول تشغيل.",
        needXcode:
          "ثبّت Xcode واختر أدوات سطر الأوامر على جهاز Mac، ثم تحقق مرة أخرى.",
        needAndroidDevice:
          "شغّل محاكي Android أو صِل جهازاً وصرّح له، ثم تحقق مرة أخرى.",
        needAppleSession:
          "تتطلب شهادات الإشعارات جلسة Apple ID على هذا الكمبيوتر. مفاتيح App Store Connect البرمجية لا تخوّل pem؛ سجّل الدخول عبر Fastlane على المضيف أولاً.",
        needProjectForUiTest:
          "أنشئ مشروع iOS الأصلي قبل إنشاء اختبار واجهة، ثم أضفه إلى مخطط اختبار مشترك في Xcode.",
        needProjectForInstrumentation:
          "أنشئ مشروع Android الأصلي قبل إنشاء اختبار أدوات.",
        consentSaved: "يمكن للنشر قراءة إعدادات هذا المشروع.",
        consentStale: "تغيّرت الإعدادات بعد مراجعتك لها. اقرأها مرة أخرى.",
      },
      common: {
        upload: "رفع",
        back: "رجوع",
        cancel: "إلغاء",
        tryAgain: "حاول مرة أخرى",
        checkAgain: "تحقق مرة أخرى",
        running: "جارٍ التشغيل...",
        run: "تشغيل",
        ready: "جاهز",
        connectTitle: "اتصل للنشر",
        connectBody: "اربط مساحة العمل هذه بالكمبيوتر، ثم أعد فتح النشر.",
        requestFailed:
          "تعذّر على الكمبيوتر إكمال هذا الطلب. تحقق من اتصاله وصلاحية النشر لديك، ثم حاول مرة أخرى.",
        recheck: "تحققت من الوجهة — تحقق مرة أخرى",
        listAnd: " و",
        loadingDestinations: "جارٍ تحميل الوجهات...",
        reviewAnotherRelease: "مراجعة إصدار آخر",
        checkBeforeRetry: "تحقق من الوجهة قبل إعادة المحاولة",
        publishingFailed: "فشل النشر",
      },
      irreversible: {
        androidSupply:
          "سيُنشر هذا حزمة Android على المسار {{track}} بالحالة {{status}}. لا يمكن التراجع عن ذلك.",
        iosPilot:
          "سيرفع هذا الإصدار المبني ويوزّعه على مجموعات TestFlight الخارجية، وقد يرسله إلى Apple لمراجعة Beta App Review، وقد يُخطر المختبرين. أكمل معلومات مراجعة النسخة التجريبية في App Store Connect قبل التأكيد.",
        generic: "لا يمكن التراجع عن هذا الإجراء.",
        confirmTitle: "تأكيد {{label}}",
        confirmUpload: "تأكيد الرفع",
      },
      desktop: {
        hosts: {
          mac: "جهاز Mac",
          win: "كمبيوتر Windows",
          linux: "كمبيوتر Linux",
          other: "الكمبيوتر",
        },
        signingSign: "التوقيع والتوثيق",
        signingSkip: "تخطي التوقيع (للاختبار)",
        destUpload: "البناء والرفع",
        destLocal: "المثبّتات فقط",
        buildFor: "البناء لـ",
        signing: "التوقيع",
        unsignedBadge: "غير موقّع",
        unsignedNote: "هذه المثبّتات غير موقّعة وغير موثّقة.",
        destination: "الوجهة",
        uploadsTo: "الرفع إلى {{provider}}.",
        noPublishDestination:
          "لا يحدد هذا المشروع وجهة نشر. أضف واحدة إلى إعدادات electron-builder أو ابنِ المثبّتات فقط.",
        genericServer: "خادم عام",
        completedTitle: "اكتمل إصدار سطح المكتب",
        installers: "المثبّتات",
        installersIn: "المثبّتات في {{dir}}.",
        outputFolder: "مجلد مخرجات المشروع",
        checkDestination:
          "تحقق من الوجهة التي حدّدها مشروعك للاطلاع على الإصدار المرفوع.",
        ackUpload: "أفهم أن هذا يبني المثبّتات ويرفعها إلى الوجهة المحددة.",
        ackLocalUnsigned:
          "أفهم أن هذه المثبّتات غير موقّعة وللاختبار فقط على هذا الكمبيوتر.",
        ackLocalNoCredentials:
          "أفهم أن هذا الكمبيوتر لا يملك بيانات اعتماد للتوقيع، لذا قد يكون البناء غير موقّع أو قد يفشل.",
        ackLocal: "أفهم أن هذا يبني المثبّتات على هذا الكمبيوتر دون رفعها.",
        ackUploadUnsigned:
          "أفهم أن هذا يرفع مثبّتات غير موقّعة إلى الوجهة المحددة.",
        ackUploadNoCredentials:
          "أفهم أن هذا الكمبيوتر لا يملك بيانات اعتماد للتوقيع؛ قد يكون البناء غير موقّع أو قد يفشل، وسيُرفع إلى الوجهة المحددة.",
        effectBasic: "بناء مثبّتات سطح المكتب على هذا الكمبيوتر",
        effectTitle: "بناء مثبّتات {{targets}} على هذا الجهاز ({{host}})",
        desktopWord: "سطح المكتب",
        effectLocal: "لم تُحدَّد وجهة للرفع.",
        effectLocalDir: "تُكتب المثبّتات في {{dir}}.",
        effectUpload: "يرفع المثبّتات إلى {{destination}}.",
        projectDestination: "الوجهة التي حدّدها مشروعك",
        cardTitle: "إصدار سطح المكتب",
        cardHintConfig:
          "يبني المثبّتات باستخدام {{path}}، ثم يرفعها إلى وجهتها المحددة.",
        cardHint: "يبني المثبّتات، ثم يرفعها إلى الوجهة المحددة.",
        unsignedTesting: "هذه المثبّتات غير موقّعة وللاختبار فقط.",
        resultUnknown:
          "النتيجة غير معروفة. قد يكون البناء أو الرفع لا يزال جاريًا. تحقق من الوجهة المحددة قبل المحاولة مرة أخرى.",
        buildInstallers: "بناء المثبّتات",
        publishRelease: "نشر إصدار سطح المكتب",
        buildingInstallers: "جارٍ بناء المثبّتات...",
        buildingUploading: "جارٍ البناء والرفع...",
        inspectErrorTitle: "تعذّر فحص إعدادات سطح المكتب",
        checking: "جارٍ فحص إعدادات سطح المكتب...",
        notConfigured: "إصدار سطح المكتب غير مُعدّ",
      },
      scripts: {
        custom: {
          empty: "لا توجد سكربتات نشر",
          setup:
            "لا يحدد هذا المشروع أيًّا منها. أضفها في amble.publish.json أو package.json.",
          completed: "اكتمل أمر النشر",
          result: "تحقق من وجهة النشر التي حدّدها مشروعك لمعرفة النتيجة.",
          again: "مراجعة إصدار آخر",
          failed: "فشل النشر",
        },
        desktop: {
          empty: "لا توجد أوامر لسطح المكتب",
          setup:
            "صرّح بسكربتات البناء والإصدار في amble.publish.json وحدّد معرّفاتها في desktop.scripts.",
          completed: "اكتمل أمر سطح المكتب",
          result:
            "تحقق من مجلد المخرجات أو وجهة الإصدار التي حدّدها مشروعك لمعرفة النتيجة.",
          again: "مراجعة أمر آخر",
          failed: "فشل أمر سطح المكتب",
        },
        runScript: "تشغيل {{label}}",
        scriptFallback: "السكربت",
        reading: "جارٍ قراءة سكربتات النشر...",
        inspectErrorTitle: "تعذّرت قراءة سكربتات النشر للمشروع",
        desktopHeading: "بناء وإصدار سطح المكتب",
        desktopHint:
          "شغّل على هذا الكمبيوتر أمرًا يعلنه هذا المشروع. تحدد إعداداته المصدر وأهداف البناء والتوقيع والوجهة.",
        commands: "أوامر المشروع",
        ack: "أفهم أن هذا يشغّل أمر إصدار المشروع على هذا الكمبيوتر.",
        unknown:
          "نتيجة أحد الأوامر غير معروفة. تحقق من هذا الكمبيوتر أو وجهة الإصدار قبل تشغيل أمر آخر.",
      },
      results: {
        finished: "انتهى",
        failed: "فشل",
        unknown: "النتيجة غير معروفة",
        diagnostic: "التشخيص: {{code}}",
        awaiting: "لا يزال في انتظار استجابة",
      },
      action: {
        openSetup: "فتح الإعداد",
        checkAgain: "إعادة التحقق",
        waiting: "انتظر حتى تنتهي الأداة قيد التشغيل",
        blocked:
          "لا يستطيع هذا الإصدار ضبط خيار يحتاجه هذا الإجراء. حدّث Amble لتشغيله.",
        runningLabel: "{{label}} قيد التشغيل",
        notReady: "غير جاهز",
        track: "المسار",
        releaseStatus: "حالة الإصدار",
        hideOptions: "إخفاء الخيارات",
        options: "الخيارات",
        optionsSet: "الخيارات (المحدّد: {{count}})",
      },
      scaffold: {
        presentAt: "موجود في {{path}}",
        starterFor: "قالب لـ {{path}}",
        present: "موجود",
        preview: "معاينة",
        updateAmble:
          "حدّث Amble على هذا الكمبيوتر لمعاينة هذا القالب وإنشائه بأمان.",
        createTitle: "إنشاء {{path}}",
        previewHint:
          "راجع القالب كاملًا أدناه. يحافظ Amble على الملفات الموجودة. ينشئ هذا قالبًا؛ أكمل إعداد الاختبار قبل الالتقاط.",
        createFile: "إنشاء الملف",
      },
      signing: {
        title: "بيانات اعتماد توقيع الشيفرة",
        stored:
          "تُخزَّن على هذا الكمبيوتر فقط ضمن ‎.amble/store/‎. لا تُرفع إلى Amble أبدًا.",
        repoJson: "JSON مستودع الشهادات",
        saveRepo: "حفظ المستودع",
        matchPassword: "كلمة مرور match",
        savePassword: "حفظ كلمة المرور",
      },
      page: {
        disconnected:
          "لا يوجد اتصال بهذا الكمبيوتر. تعود الأدوات عند عودة الاتصال.",
        intro:
          "أدوات الإصدار لمساحة العمل الحالية على الكمبيوتر المحدد. لا ترفع عمليات الإعداد والالتقاط وإضافة الإطارات أي إصدار.",
        checkingSetup: "جارٍ فحص الإعداد...",
        checkSetup: "افحص الإعداد مرة أخرى",
        groupsLabel: "مجموعات أدوات الإصدار",
        testflightNote:
          "أدر دعوات المختبرين عبر البريد الإلكتروني في App Store Connect. تتطلب المجموعات الخارجية ملاحظات What to Test في سجل التغييرات وتأكيدًا قبل التوزيع.",
        noActions: "لا توجد إجراءات متاحة لهذه المجموعة.",
      },
      tools: {
        title: "أدوات الإصدار",
        hint: "TestFlight ولقطات الشاشة وتوقيع الشيفرة وغير ذلك",
      },
    },
  },
  ja: {
    toolkit: {
      targets: {
        mobile: "モバイル",
        desktop: "デスクトップ",
        web: "Web",
        custom: "カスタム",
        local: "ローカル",
      },
      tracks: {
        internal: "内部",
        alpha: "Alpha",
        beta: "Beta",
        production: "本番",
      },
      releaseStatuses: {
        draft: "下書き",
        completed: "完了",
        halted: "停止",
        inProgress: "進行中",
      },
      statusWords: {
        draft: "下書き",
        completed: "完了",
        halted: "停止",
        inProgress: "進行中",
      },
      groups: {
        upload: {
          label: "アップロード",
          description: "ビルドをストアに送信して処理します。",
        },
        testFlight: {
          label: "TestFlight",
          description: "ビルドを TestFlight のテスターに配布します。",
        },
        qualityChecks: {
          label: "品質チェック",
          description: "リリース前にメタデータと認証情報を検証します。",
        },
        codeSigning: {
          label: "コード署名",
          description: "ビルドに必要な証明書とプロファイルを管理します。",
        },
        screenshots: {
          label: "スクリーンショット",
          description:
            "App Store などの配布先向けにスクリーンショットを撮影、準備します。",
        },
        versioning: {
          label: "バージョン管理",
          description:
            "このプロジェクトがストアですでに使用しているビルド番号を取得します。",
        },
      },
      actions: {
        android_supply: {
          label: "Google Play にアップロード",
          hint: "選択したリリースステータスで、ビルドを Play のトラックにアップロードします。",
        },
        ios_deliver: {
          label: "App Store Connect にアップロード",
          hint: ".ipa をメタデータとスクリーンショットとともにアップロードし、必要に応じて審査に提出します。",
        },
        ios_pilot: {
          label: "TestFlight に配布",
          hint: "ビルドを TestFlight にアップロードします。グループを指定すると外部テスターに配信され、ベータ審査に提出される場合があります。",
        },
        ios_latest_testflight_build_number: {
          label: "最新の TestFlight ビルドを取得",
          hint: "アプリの最新の TestFlight ビルド番号を取得します。",
        },
        ios_precheck: {
          label: "precheck を実行",
          hint: "提出前に App Store のメタデータをチェックします。",
        },
        android_validate_credentials: {
          label: "Play の認証情報を検証",
          hint: "アップロード前に Play のサービスアカウント JSON を確認します。",
        },
        ios_match: {
          label: "コード署名を同期",
          hint: "署名リポジトリから証明書とプロビジョニングプロファイルを同期します。",
        },
        ios_sigh: {
          label: "プロビジョニングプロファイルを取得",
          hint: "アプリのプロビジョニングプロファイルを作成またはダウンロードします。",
        },
        ios_cert: {
          label: "署名証明書を取得",
          hint: "アプリの署名証明書を作成またはダウンロードします。",
        },
        ios_pem: {
          label: "プッシュ証明書を取得",
          hint: "プッシュ通知の証明書を作成または更新します。",
        },
        ios_snapshot: {
          label: "iOS のスクリーンショットを撮影",
          hint: "プロジェクトの UI テストを実行し、ローカライズされたスクリーンショットを撮影します。",
        },
        android_screengrab: {
          label: "Android のスクリーンショットを撮影",
          hint: "プロジェクトのインストルメンテーションテストを実行し、スクリーンショットを撮影します。",
        },
        screenshots_frame: {
          label: "スクリーンショットにフレームを追加",
          hint: "撮影したスクリーンショットにデバイスフレームを追加します。",
        },
        android_track_version_codes: {
          label: "Play トラックのバージョンコードを取得",
          hint: "Play のトラックですでに使用されているバージョンコードを取得します。",
        },
      },
      parameters: {
        submitForReview: {
          label: "審査に提出",
          hint: "アップロード後にビルドを App Review に送信します。",
        },
        automaticRelease: {
          label: "自動でリリース",
          hint: "ストアが承認したらリリースします。",
        },
        phasedRelease: {
          label: "段階的リリース",
          hint: "7 日間かけて展開します。",
        },
        uploadMetadata: { label: "メタデータをアップロード" },
        uploadScreenshots: { label: "スクリーンショットをアップロード" },
        changelog: { label: "変更履歴" },
        locales: { label: "ロケール", hint: "カンマ区切り。例: en-US, fr-FR" },
        devices: {
          label: "デバイス",
          hint: "デバイス名をカンマ区切りで入力します。",
        },
        testers: {
          label: "テスター",
          hint: "メールアドレスをカンマ区切りで入力します。",
        },
        groups: {
          label: "外部テストグループ",
          hint: "既存の TestFlight グループをカンマ区切りで入力します。外部に配布され、Beta App Review に提出される場合があります。変更履歴に What to Test のメモを追加し、App Store Connect で審査情報を完成させてください。",
        },
      },
      messages: {
        optionsTooLong:
          "オプションが、サポートされている長さまたは値の数を超えています。実行前にオプションを編集してください。",
        localeCodes:
          "en-US、fr-FR、es-419 のようなロケールコードをカンマで区切って入力してください。",
        simulatorNames:
          "シミュレーター名を 1 行で、カンマ区切りで入力してください。",
        whatToTest:
          "外部の TestFlight グループに配布する前に、変更履歴に What to Test のメモを追加してください。",
        metadataChangelog:
          "プロジェクトのメタデータをアップロードする場合は、リリースノートを release_notes.txt ファイルに記述し、変更履歴は空のままにしてください。",
        projectLane:
          "このプロジェクトには Fastfile または Pluginfile が含まれています。Amble の厳選ツールを実行する前に、プロジェクトの外へ移動してください。",
        fastlaneMissing:
          "このコンピューターでは Fastlane を利用できません。公開のセットアップに戻ってインストールし、もう一度確認してください。",
        hostRejected:
          "ホストがこれらのオプションを受け付けませんでした。オプションを確認し、両方のデバイスで Amble を更新してください。",
        iosSnapshot:
          "iOS の撮影が完了しませんでした。Mac で Xcode、共有 UI Test スキーム、SnapshotHelper、Snapfile を確認し、もう一度確認してください。",
        androidScreengrab:
          "Android の撮影が完了しませんでした。コンピューターでエミュレーターまたはデバイス、デバッグ用とテスト用の APK、Screengrabfile を確認し、もう一度確認してください。",
        frame:
          "フレーム追加が完了しませんでした。コンピューターで ImageMagick、撮影済み画像、デバイスフレームを確認し、もう一度確認してください。",
        check:
          "チェックが完了しませんでした。コンピューターで保存済みのストアキーとアカウント権限を確認し、もう一度確認してください。",
        signingTool:
          "署名ツールが完了しませんでした。コンピューターで署名アカウント、証明書、リポジトリを確認し、もう一度確認してください。",
        upload:
          "アップロードが完了しませんでした。再実行する前に、コンピューターで署名済みビルドとストアの権限を確認してください。",
        unconfirmedRun:
          "前回の実行は確認されていません。再実行する前に、ストアまたはコンピューターを確認してください。",
        connectionChanged:
          "この実行中に接続が変更されました。再実行する前に、ストアまたはコンピューターを確認してください。",
        responseLost:
          "応答が失われました。このツールはまだ実行中の可能性があります。再実行する前に、ストアまたはコンピューターを確認してください。",
        toolFinished: "ツールが完了しました。",
        setupUnavailable:
          "このコンピューターから取得できないセットアップ情報があります。既存のスターターの行には前回の確認結果が表示されます。接続と Amble のバージョンを確認し、もう一度確認してください。",
        scaffoldFailed:
          "このスターターを作成できませんでした。コンピューターでプロジェクトへの書き込み権限を確認してください。",
        scaffoldWritten:
          "スターターを作成しました。撮影する前にテストのセットアップを完了してください。",
        scaffoldRefused:
          "ファイルは保持されました。すでに存在するか、ネイティブのセットアップが不足していないか確認してください。",
        scaffoldLost:
          "応答が失われました。再作成する前に、コンピューターにファイルがあるか確認してください。",
        signingSaved: "このコンピューターに保存しました。",
        signingFailed:
          "認証情報を保存できませんでした。形式とプロジェクトへの書き込み権限を確認してください。",
        signingUnconfirmed:
          "保存を確認できませんでした。接続を確認してもう一度お試しください。",
        needMacSigning:
          "署名証明書は macOS のキーチェーンにインストールされます。Mac に接続して、もう一度確認してください。",
        needPlayKey:
          "セットアップで Google Play のサービスアカウントキーを接続して、もう一度確認してください。",
        needAppStoreKey:
          "セットアップで App Store Connect の API キーを接続して、もう一度確認してください。",
        needSigningRepo:
          "コード署名で証明書リポジトリを保存して、もう一度確認してください。",
        needMatchPassword:
          "コード署名で match のパスワードを保存して、もう一度確認してください。",
        needIdentity:
          "このプロジェクトにはまだバンドル ID もパッケージ名もありません。セットアップで追加して、もう一度確認してください。",
        needIdentityNextStep:
          "セットアップで追加して、もう一度確認してください。",
        needNewerClient:
          "このアプリの識別情報を確認するには、更新した Amble クライアントでリリースツールを開いてください。",
        needAndroidBundle:
          "署名済みの Android バンドルがまだありません。公開でビルドしてから実行してください。",
        needIosArtifact:
          "署名済みの .ipa がまだありません。公開でビルドしてから実行してください。",
        needCapturesForFraming:
          "先にスクリーンショットを撮影してから、選択したストア向けにフレームを付けてください。",
        needFramingOutput:
          "先にスクリーンショットを撮影してください。フレーム処理は iOS では fastlane/screenshots、Android では fastlane/metadata/android を読み込みます。",
        needMacForCapture:
          "iOS の撮影には Xcode を備えた Mac が必要です。Mac に接続して、もう一度確認してください。",
        needIosProject:
          "先に Mac でネイティブ iOS プロジェクトを生成し、Xcode で UI テストターゲットを追加してください。",
        needSnapfile:
          "スクリーンショットの準備で Snapfile を作成して編集し、もう一度確認してください。",
        needAndroidProject:
          "先にネイティブ Android プロジェクトを生成してください（Expo プロジェクトでは npx expo prebuild --platform android）。ストアには何もアップロードされません。",
        needScreengrabfile:
          "スクリーンショットの準備で Screengrabfile を作成して編集し、デバッグ版とテスト用の APK をビルドしてください。",
        needImageMagick:
          "このコンピューターに ImageMagick をインストールして、もう一度確認してください。Fastlane は初回実行時にデバイスフレームをダウンロードします。",
        needXcode:
          "Mac に Xcode をインストールしてコマンドラインツールを選択し、もう一度確認してください。",
        needAndroidDevice:
          "Android エミュレーターを起動するか、端末を接続して許可してから、もう一度確認してください。",
        needAppleSession:
          "プッシュ証明書にはこのコンピューターでの Apple ID セッションが必要です。App Store Connect の API キーでは pem を認証できません。先にホストで Fastlane にサインインしてください。",
        needProjectForUiTest:
          "UI テストを作成する前にネイティブ iOS プロジェクトを生成し、Xcode の共有 UI テストスキームに追加してください。",
        needProjectForInstrumentation:
          "インストルメンテーションテストを作成する前にネイティブ Android プロジェクトを生成してください。",
        consentSaved: "公開はこのプロジェクトの構成を読み取れます。",
        consentStale:
          "確認後に構成が変更されました。もう一度読み込んでください。",
      },
      common: {
        upload: "アップロード",
        back: "戻る",
        cancel: "キャンセル",
        tryAgain: "再試行",
        checkAgain: "もう一度確認",
        running: "実行中...",
        run: "実行",
        ready: "準備完了",
        connectTitle: "公開するには接続してください",
        connectBody:
          "このワークスペースをコンピューターに接続してから、公開を開き直してください。",
        requestFailed:
          "コンピューターがこのリクエストを完了できませんでした。接続と公開権限を確認して、もう一度お試しください。",
        recheck: "配布先を確認しました — 再確認",
        listAnd: "と",
        loadingDestinations: "配布先を読み込み中...",
        reviewAnotherRelease: "別のリリースを確認",
        checkBeforeRetry: "再試行する前に配布先を確認してください",
        publishingFailed: "公開に失敗しました",
      },
      irreversible: {
        androidSupply:
          "Android バンドルを {{track}} トラックにステータス「{{status}}」で公開します。元に戻すことはできません。",
        iosPilot:
          "ビルドをアップロードして外部の TestFlight グループに配布します。Apple の Beta App Review に送信される場合があり、テスターに通知される可能性があります。確認する前に、App Store Connect でベータ審査情報を入力してください。",
        generic: "この操作は元に戻せません。",
        confirmTitle: "{{label}}を確認",
        confirmUpload: "アップロードを確認",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "Windows PC",
          linux: "Linux コンピューター",
          other: "コンピューター",
        },
        signingSign: "署名して公証",
        signingSkip: "署名をスキップ（テスト用）",
        destUpload: "ビルドしてアップロード",
        destLocal: "インストーラーのみ",
        buildFor: "ビルド対象",
        signing: "署名",
        unsignedBadge: "未署名",
        unsignedNote: "これらのインストーラーは署名も公証もされていません。",
        destination: "配布先",
        uploadsTo: "{{provider}} にアップロードします。",
        noPublishDestination:
          "このプロジェクトには公開先が定義されていません。electron-builder の設定に追加するか、インストーラーのみをビルドしてください。",
        genericServer: "汎用サーバー",
        completedTitle: "デスクトップリリースが完了しました",
        installers: "インストーラー",
        installersIn: "インストーラーは {{dir}} にあります。",
        outputFolder: "プロジェクトの出力フォルダー",
        checkDestination:
          "アップロードされたリリースは、プロジェクトで設定した配布先で確認してください。",
        ackUpload:
          "インストーラーをビルドし、設定された配布先にアップロードすることを理解しました。",
        ackLocalUnsigned:
          "これらのインストーラーは未署名で、このコンピューターでのテスト専用であることを理解しました。",
        ackLocalNoCredentials:
          "このコンピューターには署名用の認証情報がないため、ビルドが未署名になるか失敗する可能性があることを理解しました。",
        ackLocal:
          "アップロードせずに、このコンピューターでインストーラーをビルドすることを理解しました。",
        ackUploadUnsigned:
          "未署名のインストーラーを設定された配布先にアップロードすることを理解しました。",
        ackUploadNoCredentials:
          "このコンピューターには署名用の認証情報がないため、ビルドが未署名になるか失敗する可能性があり、設定された配布先にアップロードされることを理解しました。",
        effectBasic:
          "このコンピューターでデスクトップ用インストーラーをビルドします",
        effectTitle: "この{{host}}で{{targets}}用インストーラーをビルドします",
        desktopWord: "デスクトップ",
        effectLocal: "アップロード先は選択されていません。",
        effectLocalDir: "インストーラーは {{dir}} に書き込まれます。",
        effectUpload: "インストーラーを{{destination}}にアップロードします。",
        projectDestination: "プロジェクトで設定された配布先",
        cardTitle: "デスクトップリリース",
        cardHintConfig:
          "{{path}} でインストーラーをビルドし、設定された配布先にアップロードします。",
        cardHint:
          "インストーラーをビルドし、設定された配布先にアップロードします。",
        unsignedTesting: "これらのインストーラーは未署名で、テスト専用です。",
        resultUnknown:
          "結果が不明です。ビルドまたはアップロードがまだ実行中の可能性があります。再試行する前に、設定された配布先を確認してください。",
        buildInstallers: "インストーラーをビルド",
        publishRelease: "デスクトップリリースを公開",
        buildingInstallers: "インストーラーをビルド中...",
        buildingUploading: "ビルドしてアップロード中...",
        inspectErrorTitle: "デスクトップの設定を確認できませんでした",
        checking: "デスクトップの設定を確認中...",
        notConfigured: "デスクトップリリースが設定されていません",
      },
      scripts: {
        custom: {
          empty: "公開スクリプトがありません",
          setup:
            "このプロジェクトには定義されていません。amble.publish.json または package.json に追加してください。",
          completed: "公開コマンドが完了しました",
          result: "結果は、プロジェクトで設定した公開先で確認してください。",
          again: "別のリリースを確認",
          failed: "公開に失敗しました",
        },
        desktop: {
          empty: "デスクトップコマンドがありません",
          setup:
            "amble.publish.json にビルドとリリースのスクリプトを宣言し、desktop.scripts でその ID を選択してください。",
          completed: "デスクトップコマンドが完了しました",
          result:
            "結果は、プロジェクトで設定した出力フォルダーまたはリリース先で確認してください。",
          again: "別のコマンドを確認",
          failed: "デスクトップコマンドが失敗しました",
        },
        runScript: "{{label}}を実行",
        scriptFallback: "スクリプト",
        reading: "公開スクリプトを読み込み中...",
        inspectErrorTitle: "プロジェクトの公開スクリプトを読み取れませんでした",
        desktopHeading: "デスクトップのビルドとリリース",
        desktopHint:
          "このプロジェクトで宣言されたコマンドをこのコンピューターで実行します。ソース、ビルド対象、署名、配布先はその設定で決まります。",
        commands: "プロジェクトのコマンド",
        ack: "このコンピューターでプロジェクトのリリースコマンドを実行することを理解しました。",
        unknown:
          "コマンドの結果が不明です。別のコマンドを実行する前に、このコンピューターまたはリリース先を確認してください。",
      },
      results: {
        finished: "完了",
        failed: "失敗",
        unknown: "結果不明",
        diagnostic: "診断: {{code}}",
        awaiting: "応答を待っています",
      },
      action: {
        openSetup: "設定を開く",
        checkAgain: "再確認",
        waiting: "実行中のツールが終わるまでお待ちください",
        blocked:
          "このビルドでは、この操作に必要なオプションを設定できません。実行するには Amble を更新してください。",
        runningLabel: "{{label}}を実行中",
        notReady: "未準備",
        track: "トラック",
        releaseStatus: "リリースステータス",
        hideOptions: "オプションを非表示",
        options: "オプション",
        optionsSet: "オプション（{{count}} 件設定済み）",
      },
      scaffold: {
        presentAt: "{{path}} に存在します",
        starterFor: "{{path}} のスターター",
        present: "存在します",
        preview: "プレビュー",
        updateAmble:
          "このスターターを安全にプレビューして作成するには、このコンピューターの Amble を更新してください。",
        createTitle: "{{path}} を作成",
        previewHint:
          "以下のスターター全体を確認してください。Amble は既存のファイルを保持します。これはスターターを作成します。撮影する前にテストのセットアップを完了してください。",
        createFile: "ファイルを作成",
      },
      signing: {
        title: "コード署名の認証情報",
        stored:
          "このコンピューターの .amble/store/ にのみ保存されます。Amble にはアップロードされません。",
        repoJson: "証明書リポジトリの JSON",
        saveRepo: "リポジトリを保存",
        matchPassword: "match のパスワード",
        savePassword: "パスワードを保存",
      },
      page: {
        disconnected:
          "このコンピューターに接続されていません。接続が戻るとツールも使えます。",
        intro:
          "選択したコンピューター上の現在のワークスペース用のリリースツールです。セットアップ、撮影、フレーム追加ではリリースはアップロードされません。",
        checkingSetup: "セットアップを確認中...",
        checkSetup: "セットアップをもう一度確認",
        groupsLabel: "リリースツールのグループ",
        testflightNote:
          "テスターへのメール招待は App Store Connect で管理します。外部グループには、変更履歴の What to Test のメモと、配布前の確認が必要です。",
        noActions: "このグループで利用できる操作はありません。",
      },
      tools: {
        title: "リリースツール",
        hint: "TestFlight、スクリーンショット、コード署名など",
      },
    },
  },
  ko: {
    toolkit: {
      targets: {
        mobile: "모바일",
        desktop: "데스크톱",
        web: "웹",
        custom: "사용자 지정",
        local: "로컬",
      },
      tracks: {
        internal: "내부",
        alpha: "Alpha",
        beta: "Beta",
        production: "프로덕션",
      },
      releaseStatuses: {
        draft: "초안",
        completed: "완료",
        halted: "중단됨",
        inProgress: "진행 중",
      },
      statusWords: {
        draft: "초안",
        completed: "완료",
        halted: "중단됨",
        inProgress: "진행 중",
      },
      groups: {
        upload: {
          label: "업로드",
          description: "빌드를 스토어로 보내 처리합니다.",
        },
        testFlight: {
          label: "TestFlight",
          description: "빌드를 TestFlight 테스터에게 배포합니다.",
        },
        qualityChecks: {
          label: "품질 검사",
          description: "출시 전에 메타데이터와 자격 증명을 검증합니다.",
        },
        codeSigning: {
          label: "코드 서명",
          description: "빌드에 필요한 인증서와 프로필을 관리합니다.",
        },
        screenshots: {
          label: "스크린샷",
          description:
            "App Store 및 다른 대상용 스크린샷을 캡처하고 준비합니다.",
        },
        versioning: {
          label: "버전 관리",
          description:
            "이 프로젝트가 스토어에서 이미 사용 중인 빌드 번호를 읽어 옵니다.",
        },
      },
      actions: {
        android_supply: {
          label: "Google Play에 업로드",
          hint: "선택한 출시 상태로 빌드를 Play 트랙에 업로드합니다.",
        },
        ios_deliver: {
          label: "App Store Connect에 업로드",
          hint: ".ipa를 메타데이터 및 스크린샷과 함께 업로드하고, 선택하면 심사에 제출합니다.",
        },
        ios_pilot: {
          label: "TestFlight로 배포",
          hint: "빌드를 TestFlight에 업로드합니다. 그룹을 지정하면 외부 테스터에게 배포되며 베타 심사에 제출될 수 있습니다.",
        },
        ios_latest_testflight_build_number: {
          label: "최신 TestFlight 빌드 읽기",
          hint: "앱의 가장 최근 TestFlight 빌드 번호를 읽어 옵니다.",
        },
        ios_precheck: {
          label: "precheck 실행",
          hint: "제출 전에 App Store 메타데이터를 검사합니다.",
        },
        android_validate_credentials: {
          label: "Play 자격 증명 검증",
          hint: "업로드 전에 Play 서비스 계정 JSON을 확인합니다.",
        },
        ios_match: {
          label: "코드 서명 동기화",
          hint: "서명 저장소에서 인증서와 프로비저닝 프로파일을 동기화합니다.",
        },
        ios_sigh: {
          label: "프로비저닝 프로필 가져오기",
          hint: "앱의 프로비저닝 프로필을 만들거나 다운로드합니다.",
        },
        ios_cert: {
          label: "서명 인증서 가져오기",
          hint: "앱의 서명 인증서를 만들거나 다운로드합니다.",
        },
        ios_pem: {
          label: "푸시 인증서 가져오기",
          hint: "푸시 알림 인증서를 만들거나 갱신합니다.",
        },
        ios_snapshot: {
          label: "iOS 스크린샷 캡처",
          hint: "프로젝트의 UI 테스트를 실행하고 현지화된 스크린샷을 캡처합니다.",
        },
        android_screengrab: {
          label: "Android 스크린샷 캡처",
          hint: "프로젝트의 계측 테스트를 실행하고 스크린샷을 캡처합니다.",
        },
        screenshots_frame: {
          label: "스크린샷에 프레임 추가",
          hint: "캡처한 스크린샷 주위에 기기 프레임을 추가합니다.",
        },
        android_track_version_codes: {
          label: "Play 트랙 버전 코드 읽기",
          hint: "Play 트랙에서 이미 사용 중인 버전 코드를 읽어 옵니다.",
        },
      },
      parameters: {
        submitForReview: {
          label: "심사 제출",
          hint: "업로드 후 빌드를 App Review로 보냅니다.",
        },
        automaticRelease: {
          label: "자동 출시",
          hint: "스토어가 승인하면 바로 출시합니다.",
        },
        phasedRelease: { label: "단계적 출시", hint: "7일에 걸쳐 배포합니다." },
        uploadMetadata: { label: "메타데이터 업로드" },
        uploadScreenshots: { label: "스크린샷 업로드" },
        changelog: { label: "변경 내역" },
        locales: {
          label: "로케일",
          hint: "쉼표로 구분합니다. 예: en-US, fr-FR",
        },
        devices: { label: "기기", hint: "기기 이름을 쉼표로 구분합니다." },
        testers: { label: "테스터", hint: "이메일 주소를 쉼표로 구분합니다." },
        groups: {
          label: "외부 테스트 그룹",
          hint: "기존 TestFlight 그룹을 쉼표로 구분합니다. 외부로 배포되며 Beta App Review에 제출될 수 있습니다. 변경 내역에 What to Test 메모를 추가하고 App Store Connect에서 심사 정보를 완료하세요.",
        },
      },
      messages: {
        optionsTooLong:
          "옵션이 지원되는 길이 또는 값의 개수를 초과했습니다. 실행하기 전에 옵션을 수정하세요.",
        localeCodes:
          "en-US, fr-FR, es-419 같은 로케일 코드를 쉼표로 구분해 입력하세요.",
        simulatorNames:
          "각 시뮬레이터 이름을 한 줄에 쉼표로 구분해 입력하세요.",
        whatToTest:
          "외부 TestFlight 그룹에 배포하기 전에 변경 내역에 What to Test 메모를 추가하세요.",
        metadataChangelog:
          "프로젝트 메타데이터를 업로드할 때는 릴리스 노트를 release_notes.txt 파일에 넣고 변경 내역은 비워 두세요.",
        projectLane:
          "이 프로젝트에 Fastfile 또는 Pluginfile이 있습니다. Amble의 선별된 도구를 실행하기 전에 프로젝트 밖으로 옮기세요.",
        fastlaneMissing:
          "이 컴퓨터에서 Fastlane을 사용할 수 없습니다. 게시 설정으로 돌아가 설치한 다음 다시 확인하세요.",
        hostRejected:
          "호스트가 이 옵션을 받아들이지 못했습니다. 옵션을 확인하고 두 기기 모두에서 Amble를 업데이트하세요.",
        iosSnapshot:
          "iOS 캡처가 끝나지 않았습니다. Mac에서 Xcode, 공유 UI Test 스킴, SnapshotHelper, Snapfile을 확인한 다음 다시 확인하세요.",
        androidScreengrab:
          "Android 캡처가 끝나지 않았습니다. 컴퓨터에서 에뮬레이터 또는 기기, 디버그 및 테스트 APK, Screengrabfile을 확인한 다음 다시 확인하세요.",
        frame:
          "프레임 추가가 끝나지 않았습니다. 컴퓨터에서 ImageMagick, 캡처한 이미지, 기기 프레임을 확인한 다음 다시 확인하세요.",
        check:
          "검사가 끝나지 않았습니다. 컴퓨터에서 저장된 스토어 키와 계정 권한을 확인한 다음 다시 확인하세요.",
        signingTool:
          "서명 도구가 끝나지 않았습니다. 컴퓨터에서 서명 계정, 인증서, 저장소를 확인한 다음 다시 확인하세요.",
        upload:
          "업로드가 끝나지 않았습니다. 다시 실행하기 전에 컴퓨터에서 서명된 빌드와 스토어 권한을 확인하세요.",
        unconfirmedRun:
          "이전 실행이 확인되지 않았습니다. 다시 실행하기 전에 스토어 또는 컴퓨터를 확인하세요.",
        connectionChanged:
          "이 실행 중에 연결이 바뀌었습니다. 다시 실행하기 전에 스토어 또는 컴퓨터를 확인하세요.",
        responseLost:
          "응답이 유실되었습니다. 이 도구가 아직 실행 중일 수 있습니다. 다시 실행하기 전에 스토어 또는 컴퓨터를 확인하세요.",
        toolFinished: "도구가 완료되었습니다.",
        setupUnavailable:
          "이 컴퓨터에서 일부 설정 정보를 가져올 수 없습니다. 기존 스타터 행에는 마지막 확인 결과가 표시됩니다. 연결과 Amble 버전을 확인한 다음 다시 확인하세요.",
        scaffoldFailed:
          "이 스타터를 만들 수 없습니다. 컴퓨터에서 프로젝트 쓰기 권한을 확인하세요.",
        scaffoldWritten:
          "스타터를 만들었습니다. 캡처하기 전에 테스트 설정을 완료하세요.",
        scaffoldRefused:
          "파일이 그대로 보존되었습니다. 이미 있는지, 네이티브 설정이 아직 빠져 있는지 확인하세요.",
        scaffoldLost:
          "응답이 유실되었습니다. 다시 만들기 전에 컴퓨터에 파일이 있는지 확인하세요.",
        signingSaved: "이 컴퓨터에 저장했습니다.",
        signingFailed:
          "자격 증명을 저장할 수 없습니다. 형식과 프로젝트 쓰기 권한을 확인하세요.",
        signingUnconfirmed:
          "저장을 확인할 수 없습니다. 연결을 확인하고 다시 시도하세요.",
        needMacSigning:
          "서명 인증서는 macOS 키체인에 설치됩니다. Mac에 연결한 다음 다시 확인하세요.",
        needPlayKey:
          "설정에서 Google Play 서비스 계정 키를 연결한 다음 다시 확인하세요.",
        needAppStoreKey:
          "설정에서 App Store Connect API 키를 연결한 다음 다시 확인하세요.",
        needSigningRepo:
          "코드 서명에서 인증서 저장소를 저장한 다음 다시 확인하세요.",
        needMatchPassword:
          "코드 서명에서 match 비밀번호를 저장한 다음 다시 확인하세요.",
        needIdentity:
          "이 프로젝트에는 아직 번들 ID나 패키지 이름이 없습니다. 설정에서 추가한 다음 다시 확인하세요.",
        needIdentityNextStep: "설정에서 추가한 다음 다시 확인하세요.",
        needNewerClient:
          "이 앱의 식별 정보를 확인하려면 업데이트된 Amble 클라이언트에서 릴리스 도구를 여세요.",
        needAndroidBundle:
          "서명된 Android 번들이 아직 없습니다. 게시에서 빌드한 다음 실행하세요.",
        needIosArtifact:
          "서명된 .ipa가 아직 없습니다. 게시에서 빌드한 다음 실행하세요.",
        needCapturesForFraming:
          "먼저 스크린샷을 캡처한 다음 선택한 스토어용으로 프레임을 씌우세요.",
        needFramingOutput:
          "먼저 스크린샷을 캡처하세요. 프레임 작업은 iOS는 fastlane/screenshots, Android는 fastlane/metadata/android를 읽습니다.",
        needMacForCapture:
          "iOS 캡처에는 Xcode가 있는 Mac이 필요합니다. Mac에 연결한 다음 다시 확인하세요.",
        needIosProject:
          "먼저 Mac에서 네이티브 iOS 프로젝트를 생성한 다음 Xcode에서 UI 테스트 타깃을 추가하세요.",
        needSnapfile:
          "스크린샷 준비에서 Snapfile을 만들고 편집한 다음 다시 확인하세요.",
        needAndroidProject:
          "먼저 네이티브 Android 프로젝트를 생성하세요(Expo 프로젝트는 npx expo prebuild --platform android). 스토어에는 아무것도 업로드되지 않습니다.",
        needScreengrabfile:
          "스크린샷 준비에서 Screengrabfile을 만들고 편집한 다음 디버그 앱과 테스트 APK를 빌드하세요.",
        needImageMagick:
          "이 컴퓨터에 ImageMagick을 설치한 다음 다시 확인하세요. Fastlane은 첫 실행 때 기기 프레임을 내려받습니다.",
        needXcode:
          "Mac에 Xcode를 설치하고 명령줄 도구를 선택한 다음 다시 확인하세요.",
        needAndroidDevice:
          "Android 에뮬레이터를 시작하거나 기기를 연결해 승인한 다음 다시 확인하세요.",
        needAppleSession:
          "푸시 인증서에는 이 컴퓨터의 Apple ID 세션이 필요합니다. App Store Connect API 키로는 pem을 인증할 수 없습니다. 먼저 호스트에서 Fastlane으로 로그인하세요.",
        needProjectForUiTest:
          "UI 테스트를 만들기 전에 네이티브 iOS 프로젝트를 생성한 다음 Xcode의 공유 UI 테스트 스킴에 추가하세요.",
        needProjectForInstrumentation:
          "계측 테스트를 만들기 전에 네이티브 Android 프로젝트를 생성하세요.",
        consentSaved: "게시에서 이 프로젝트의 구성을 읽을 수 있습니다.",
        consentStale: "검토한 뒤 구성이 변경되었습니다. 다시 읽으세요.",
      },
      common: {
        upload: "업로드",
        back: "뒤로",
        cancel: "취소",
        tryAgain: "다시 시도",
        checkAgain: "다시 확인",
        running: "실행 중...",
        run: "실행",
        ready: "준비됨",
        connectTitle: "게시하려면 연결하세요",
        connectBody: "이 작업 공간을 컴퓨터에 연결한 다음 게시를 다시 여세요.",
        requestFailed:
          "컴퓨터가 이 요청을 완료하지 못했습니다. 컴퓨터의 연결과 게시 권한을 확인한 다음 다시 시도하세요.",
        recheck: "대상을 확인했습니다 — 다시 확인",
        listAnd: " 및 ",
        loadingDestinations: "대상 불러오는 중...",
        reviewAnotherRelease: "다른 릴리스 검토",
        checkBeforeRetry: "다시 시도하기 전에 대상을 확인하세요",
        publishingFailed: "게시 실패",
      },
      irreversible: {
        androidSupply:
          "Android 번들을 {{track}} 트랙에 {{status}} 상태로 게시합니다. 되돌릴 수 없습니다.",
        iosPilot:
          "빌드를 업로드하여 외부 TestFlight 그룹에 배포하며, Apple Beta App Review로 보내질 수 있고 테스터에게 알림이 전송될 수 있습니다. 확인하기 전에 App Store Connect에서 베타 심사 정보를 완료하세요.",
        generic: "이 작업은 되돌릴 수 없습니다.",
        confirmTitle: "{{label}} 확인",
        confirmUpload: "업로드 확인",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "Windows PC",
          linux: "Linux 컴퓨터",
          other: "컴퓨터",
        },
        signingSign: "서명 및 공증",
        signingSkip: "서명 건너뛰기(테스트)",
        destUpload: "빌드 및 업로드",
        destLocal: "설치 프로그램만",
        buildFor: "빌드 대상",
        signing: "서명",
        unsignedBadge: "서명 안 됨",
        unsignedNote: "이 설치 프로그램은 서명 및 공증되지 않았습니다.",
        destination: "대상",
        uploadsTo: "{{provider}}에 업로드합니다.",
        noPublishDestination:
          "이 프로젝트에는 게시 대상이 선언되어 있지 않습니다. electron-builder 구성에 추가하거나 설치 프로그램만 빌드하세요.",
        genericServer: "일반 서버",
        completedTitle: "데스크톱 릴리스 완료",
        installers: "설치 프로그램",
        installersIn: "설치 프로그램은 {{dir}}에 있습니다.",
        outputFolder: "프로젝트의 출력 폴더",
        checkDestination:
          "업로드된 릴리스는 프로젝트에 구성된 대상에서 확인하세요.",
        ackUpload:
          "설치 프로그램을 빌드하여 구성된 대상에 업로드한다는 점을 이해했습니다.",
        ackLocalUnsigned:
          "이 설치 프로그램은 서명되지 않았으며 이 컴퓨터에서의 테스트용이라는 점을 이해했습니다.",
        ackLocalNoCredentials:
          "이 컴퓨터에 서명 자격 증명이 없어 빌드가 서명되지 않거나 실패할 수 있다는 점을 이해했습니다.",
        ackLocal:
          "업로드하지 않고 이 컴퓨터에서 설치 프로그램을 빌드한다는 점을 이해했습니다.",
        ackUploadUnsigned:
          "서명되지 않은 설치 프로그램을 구성된 대상에 업로드한다는 점을 이해했습니다.",
        ackUploadNoCredentials:
          "이 컴퓨터에 서명 자격 증명이 없어 빌드가 서명되지 않거나 실패할 수 있으며, 구성된 대상에 업로드된다는 점을 이해했습니다.",
        effectBasic: "이 컴퓨터에서 데스크톱 설치 프로그램을 빌드합니다",
        effectTitle: "이 {{host}}에서 {{targets}} 설치 프로그램을 빌드합니다",
        desktopWord: "데스크톱",
        effectLocal: "선택된 업로드 대상이 없습니다.",
        effectLocalDir: "설치 프로그램이 {{dir}}에 저장됩니다.",
        effectUpload: "설치 프로그램을 {{destination}}에 업로드합니다.",
        projectDestination: "프로젝트에 구성된 대상",
        cardTitle: "데스크톱 릴리스",
        cardHintConfig:
          "{{path}}로 설치 프로그램을 빌드한 다음 구성된 대상에 업로드합니다.",
        cardHint: "설치 프로그램을 빌드한 다음 구성된 대상에 업로드합니다.",
        unsignedTesting: "이 설치 프로그램은 서명되지 않았으며 테스트용입니다.",
        resultUnknown:
          "결과를 알 수 없습니다. 빌드 또는 업로드가 아직 진행 중일 수 있습니다. 다시 시도하기 전에 구성된 대상을 확인하세요.",
        buildInstallers: "설치 프로그램 빌드",
        publishRelease: "데스크톱 릴리스 게시",
        buildingInstallers: "설치 프로그램 빌드 중...",
        buildingUploading: "빌드 및 업로드 중...",
        inspectErrorTitle: "데스크톱 구성을 확인할 수 없습니다",
        checking: "데스크톱 구성 확인 중...",
        notConfigured: "데스크톱 릴리스가 구성되지 않았습니다",
      },
      scripts: {
        custom: {
          empty: "게시 스크립트 없음",
          setup:
            "이 프로젝트에는 선언된 스크립트가 없습니다. amble.publish.json 또는 package.json에 추가하세요.",
          completed: "게시 명령 완료",
          result: "결과는 프로젝트에 구성된 게시 대상에서 확인하세요.",
          again: "다른 릴리스 검토",
          failed: "게시 실패",
        },
        desktop: {
          empty: "데스크톱 명령 없음",
          setup:
            "amble.publish.json에 빌드 및 릴리스 스크립트를 선언하고 desktop.scripts에서 해당 ID를 선택하세요.",
          completed: "데스크톱 명령 완료",
          result:
            "결과는 프로젝트에 구성된 출력 폴더 또는 릴리스 대상에서 확인하세요.",
          again: "다른 명령 검토",
          failed: "데스크톱 명령 실패",
        },
        runScript: "{{label}} 실행",
        scriptFallback: "스크립트",
        reading: "게시 스크립트 읽는 중...",
        inspectErrorTitle: "프로젝트의 게시 스크립트를 읽을 수 없습니다",
        desktopHeading: "데스크톱 빌드 및 릴리스",
        desktopHint:
          "이 프로젝트에 선언된 명령을 이 컴퓨터에서 실행합니다. 소스, 빌드 대상, 서명, 대상은 해당 구성에 따라 결정됩니다.",
        commands: "프로젝트 명령",
        ack: "이 컴퓨터에서 프로젝트의 릴리스 명령을 실행한다는 점을 이해했습니다.",
        unknown:
          "명령 결과를 알 수 없습니다. 다른 명령을 실행하기 전에 이 컴퓨터 또는 릴리스 대상을 확인하세요.",
      },
      results: {
        finished: "완료됨",
        failed: "실패",
        unknown: "결과 알 수 없음",
        diagnostic: "진단: {{code}}",
        awaiting: "아직 응답을 기다리는 중",
      },
      action: {
        openSetup: "설정 열기",
        checkAgain: "다시 확인",
        waiting: "실행 중인 도구가 끝날 때까지 기다리세요",
        blocked:
          "이 빌드에서는 이 작업에 필요한 옵션을 설정할 수 없습니다. 실행하려면 Amble를 업데이트하세요.",
        runningLabel: "{{label}} 실행 중",
        notReady: "준비되지 않음",
        track: "트랙",
        releaseStatus: "릴리스 상태",
        hideOptions: "옵션 숨기기",
        options: "옵션",
        optionsSet: "옵션({{count}}개 설정됨)",
      },
      scaffold: {
        presentAt: "{{path}}에 있음",
        starterFor: "{{path}}용 스타터",
        present: "있음",
        preview: "미리 보기",
        updateAmble:
          "이 스타터를 안전하게 미리 보고 만들려면 이 컴퓨터의 Amble를 업데이트하세요.",
        createTitle: "{{path}} 만들기",
        previewHint:
          "아래에서 스타터 전체를 검토하세요. Amble는 기존 파일을 보존합니다. 이 작업은 스타터를 만듭니다. 캡처하기 전에 테스트 설정을 완료하세요.",
        createFile: "파일 만들기",
      },
      signing: {
        title: "코드 서명 자격 증명",
        stored:
          "이 컴퓨터의 .amble/store/에만 저장됩니다. Amble로 업로드되지 않습니다.",
        repoJson: "인증서 저장소 JSON",
        saveRepo: "저장소 저장",
        matchPassword: "match 비밀번호",
        savePassword: "비밀번호 저장",
      },
      page: {
        disconnected:
          "이 컴퓨터에 연결되어 있지 않습니다. 연결되면 도구를 다시 사용할 수 있습니다.",
        intro:
          "선택한 컴퓨터의 현재 작업 공간용 릴리스 도구입니다. 설정, 캡처, 프레임 추가는 릴리스를 업로드하지 않습니다.",
        checkingSetup: "설정 확인 중...",
        checkSetup: "설정 다시 확인",
        groupsLabel: "릴리스 도구 그룹",
        testflightNote:
          "테스터 이메일 초대는 App Store Connect에서 관리하세요. 외부 그룹은 변경 내역의 What to Test 메모와 배포 전 확인이 필요합니다.",
        noActions: "이 그룹에서 사용할 수 있는 작업이 없습니다.",
      },
      tools: {
        title: "릴리스 도구",
        hint: "TestFlight, 스크린샷, 코드 서명 등",
      },
    },
  },
  "zh-CN": {
    toolkit: {
      targets: {
        mobile: "移动端",
        desktop: "桌面端",
        web: "网页",
        custom: "自定义",
        local: "本地",
      },
      tracks: {
        internal: "内部",
        alpha: "Alpha",
        beta: "Beta",
        production: "正式",
      },
      releaseStatuses: {
        draft: "草稿",
        completed: "已完成",
        halted: "已暂停",
        inProgress: "进行中",
      },
      statusWords: {
        draft: "草稿",
        completed: "已完成",
        halted: "已暂停",
        inProgress: "进行中",
      },
      groups: {
        upload: { label: "上传", description: "将构建发送到商店进行处理。" },
        testFlight: {
          label: "TestFlight",
          description: "将构建分发给 TestFlight 测试人员。",
        },
        qualityChecks: {
          label: "质量检查",
          description: "在发布前验证元数据和凭据。",
        },
        codeSigning: {
          label: "代码签名",
          description: "管理构建所需的证书和描述文件。",
        },
        screenshots: {
          label: "截图",
          description: "为 App Store 和其他目标捕获并准备截图。",
        },
        versioning: {
          label: "版本",
          description: "读取此项目在商店中已使用的构建号。",
        },
      },
      actions: {
        android_supply: {
          label: "上传到 Google Play",
          hint: "按所选发布状态将构建上传到 Play 轨道。",
        },
        ios_deliver: {
          label: "上传到 App Store Connect",
          hint: "上传 .ipa 及元数据和屏幕截图，可选择同时提交审核。",
        },
        ios_pilot: {
          label: "分发到 TestFlight",
          hint: "将构建上传到 TestFlight。指定群组会分发给外部测试员，并可能提交 Beta 版审核。",
        },
        ios_latest_testflight_build_number: {
          label: "读取最新的 TestFlight 构建",
          hint: "读取应用最近一次 TestFlight 构建的构建号。",
        },
        ios_precheck: {
          label: "运行 precheck",
          hint: "在提交前检查 App Store 元数据。",
        },
        android_validate_credentials: {
          label: "验证 Play 凭据",
          hint: "上传前检查 Play 服务账号 JSON。",
        },
        ios_match: {
          label: "同步代码签名",
          hint: "从你的签名仓库同步证书和描述文件。",
        },
        ios_sigh: {
          label: "获取描述文件",
          hint: "创建或下载应用的描述文件。",
        },
        ios_cert: {
          label: "获取签名证书",
          hint: "创建或下载应用的签名证书。",
        },
        ios_pem: {
          label: "获取推送证书",
          hint: "创建或续期推送通知证书。",
        },
        ios_snapshot: {
          label: "捕获 iOS 截图",
          hint: "运行项目的 UI 测试并捕获本地化截图。",
        },
        android_screengrab: {
          label: "捕获 Android 截图",
          hint: "运行项目的插桩测试并捕获截图。",
        },
        screenshots_frame: {
          label: "为截图添加边框",
          hint: "为已捕获的截图添加设备边框。",
        },
        android_track_version_codes: {
          label: "读取 Play 轨道版本号",
          hint: "读取 Play 轨道上已使用的版本号。",
        },
      },
      parameters: {
        submitForReview: {
          label: "提交审核",
          hint: "上传后将构建发送到 App Review。",
        },
        automaticRelease: {
          label: "自动发布",
          hint: "商店批准后立即发布。",
        },
        phasedRelease: { label: "分阶段发布", hint: "在七天内逐步推出。" },
        uploadMetadata: { label: "上传元数据" },
        uploadScreenshots: { label: "上传截图" },
        changelog: { label: "更新日志" },
        locales: { label: "语言区域", hint: "以逗号分隔，例如 en-US, fr-FR。" },
        devices: { label: "设备", hint: "以逗号分隔的设备名称。" },
        testers: { label: "测试人员", hint: "以逗号分隔的电子邮件地址。" },
        groups: {
          label: "外部测试组",
          hint: "以逗号分隔的现有 TestFlight 组。这会向外部分发，并可能提交 Beta App Review。请在更新日志中添加 What to Test 说明，并在 App Store Connect 中完善审核信息。",
        },
      },
      messages: {
        optionsTooLong:
          "某个选项超出了支持的长度或值的数量。请在运行前编辑选项。",
        localeCodes:
          "请使用 en-US、fr-FR 或 es-419 等语言区域代码，并以逗号分隔。",
        simulatorNames: "请在一行中输入每个模拟器名称，并以逗号分隔。",
        whatToTest:
          "在分发到外部 TestFlight 组之前，请在更新日志中添加 What to Test 说明。",
        metadataChangelog:
          "上传项目元数据时，请将发行说明放入其 release_notes.txt 文件，并将更新日志留空。",
        projectLane:
          "此项目包含 Fastfile 或 Pluginfile。请先将其移出项目，再运行 Amble 的精选工具。",
        fastlaneMissing:
          "此电脑上无法使用 Fastlane。请返回发布设置进行安装，然后重新检查。",
        hostRejected:
          "主机无法接受这些选项。请检查选项，并在两台设备上更新 Amble。",
        iosSnapshot:
          "iOS 捕获未完成。请在 Mac 上检查 Xcode、共享的 UI Test scheme、SnapshotHelper 和 Snapfile，然后重新检查。",
        androidScreengrab:
          "Android 捕获未完成。请在电脑上检查模拟器或设备、调试和测试 APK 以及 Screengrabfile，然后重新检查。",
        frame:
          "添加边框未完成。请在电脑上检查 ImageMagick、已捕获的图片和设备边框，然后重新检查。",
        check:
          "检查未完成。请在电脑上检查已保存的商店密钥和账号权限，然后重新检查。",
        signingTool:
          "签名工具未完成。请在电脑上检查签名账号、证书和仓库，然后重新检查。",
        upload:
          "上传未完成。再次运行前，请在电脑上检查已签名的构建和商店权限。",
        unconfirmedRun: "上一次运行尚未确认。再次运行前，请检查商店或电脑。",
        connectionChanged:
          "此次运行期间连接发生了变化。再次运行前，请检查商店或电脑。",
        responseLost:
          "响应已丢失。此工具可能仍在运行。再次运行前，请检查商店或电脑。",
        toolFinished: "工具已完成。",
        setupUnavailable:
          "此电脑上无法获取部分设置信息。现有模板行显示的是上次检查的结果。请检查连接和 Amble 版本，然后重新检查。",
        scaffoldFailed: "无法创建此模板。请在电脑上检查项目写入权限。",
        scaffoldWritten: "模板已创建。捕获前请先完成测试设置。",
        scaffoldRefused:
          "文件已保留。请检查它是否已存在，或原生设置是否仍然缺失。",
        scaffoldLost: "响应已丢失。重新创建前，请在电脑上检查该文件是否存在。",
        signingSaved: "已保存在此电脑上。",
        signingFailed: "无法保存凭据。请检查其格式和项目写入权限。",
        signingUnconfirmed: "无法确认是否已保存。请检查连接后重试。",
        needMacSigning:
          "签名证书需安装到 macOS 钥匙串。请连接到 Mac，然后重新检查。",
        needPlayKey: "请在设置中连接 Google Play 服务账号密钥，然后重新检查。",
        needAppStoreKey:
          "请在设置中连接 App Store Connect API 密钥，然后重新检查。",
        needSigningRepo: "请在代码签名中保存证书仓库，然后重新检查。",
        needMatchPassword: "请在代码签名中保存 match 密码，然后重新检查。",
        needIdentity:
          "此项目还没有 Bundle ID 或包名。请在设置中添加，然后重新检查。",
        needIdentityNextStep: "请在设置中添加，然后重新检查。",
        needNewerClient:
          "请在更新后的 Amble 客户端中打开发布工具，以检查此应用的标识。",
        needAndroidBundle:
          "此项目还没有已签名的 Android 包。请先在发布中构建，再运行此操作。",
        needIosArtifact:
          "此项目还没有已签名的 .ipa。请先在发布中构建，再运行此操作。",
        needCapturesForFraming: "请先截取屏幕截图，再为所选商店添加边框。",
        needFramingOutput:
          "请先截取屏幕截图。添加边框时，iOS 读取 fastlane/screenshots，Android 读取 fastlane/metadata/android。",
        needMacForCapture:
          "iOS 截图需要装有 Xcode 的 Mac。请连接到 Mac，然后重新检查。",
        needIosProject:
          "请先在 Mac 上生成原生 iOS 项目，再在 Xcode 中添加 UI 测试目标。",
        needSnapfile: "请在截图准备中创建并编辑 Snapfile，然后重新检查。",
        needAndroidProject:
          "请先生成原生 Android 项目（Expo 项目使用 npx expo prebuild --platform android）。此操作不会向商店上传任何内容。",
        needScreengrabfile:
          "请在截图准备中创建并编辑 Screengrabfile，然后构建调试版和测试 APK。",
        needImageMagick:
          "请在此电脑上安装 ImageMagick，然后重新检查。Fastlane 首次运行时会下载设备边框。",
        needXcode: "请在 Mac 上安装 Xcode 并选择其命令行工具，然后重新检查。",
        needAndroidDevice:
          "请启动 Android 模拟器，或连接并授权设备，然后重新检查。",
        needAppleSession:
          "推送证书需要此电脑上的 Apple ID 会话。App Store Connect API 密钥无法授权 pem；请先在主机上用 Fastlane 登录。",
        needProjectForUiTest:
          "创建 UI 测试前请先生成原生 iOS 项目，再将其添加到 Xcode 的共享 UI 测试方案。",
        needProjectForInstrumentation:
          "创建插桩测试前请先生成原生 Android 项目。",
        consentSaved: "发布功能可以读取此项目的配置。",
        consentStale: "配置在你查看后已更改。请重新读取。",
      },
      common: {
        upload: "上传",
        back: "返回",
        cancel: "取消",
        tryAgain: "重试",
        checkAgain: "重新检查",
        running: "正在运行...",
        run: "运行",
        ready: "就绪",
        connectTitle: "请连接后再发布",
        connectBody: "请将此工作区连接到您的电脑，然后重新打开发布。",
        requestFailed:
          "电脑无法完成此请求。请检查其连接和您的发布权限，然后重试。",
        recheck: "我已检查目标 — 重新检查",
        listAnd: "和",
        loadingDestinations: "正在加载目标...",
        reviewAnotherRelease: "查看其他发布",
        checkBeforeRetry: "重试前请检查目标",
        publishingFailed: "发布失败",
      },
      irreversible: {
        androidSupply:
          "这会将 Android 包以“{{status}}”状态发布到 {{track}} 轨道。此操作无法撤销。",
        iosPilot:
          "这会上传构建并分发给外部 TestFlight 组，可能会将其提交给 Apple 进行 Beta App Review，并可能通知测试人员。确认前，请在 App Store Connect 中完善测试版审核信息。",
        generic: "此操作无法撤销。",
        confirmTitle: "确认 {{label}}",
        confirmUpload: "确认上传",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "Windows 电脑",
          linux: "Linux 电脑",
          other: "电脑",
        },
        signingSign: "签名并公证",
        signingSkip: "跳过签名（测试）",
        destUpload: "构建并上传",
        destLocal: "仅安装程序",
        buildFor: "构建目标",
        signing: "签名",
        unsignedBadge: "未签名",
        unsignedNote: "这些安装程序未签名也未公证。",
        destination: "目标",
        uploadsTo: "上传到 {{provider}}。",
        noPublishDestination:
          "此项目未声明发布目标。请将其添加到 electron-builder 配置中，或仅构建安装程序。",
        genericServer: "通用服务器",
        completedTitle: "桌面版发布已完成",
        installers: "安装程序",
        installersIn: "安装程序位于 {{dir}}。",
        outputFolder: "项目的输出文件夹",
        checkDestination: "请在项目配置的目标中查看已上传的发布。",
        ackUpload: "我了解这会构建安装程序并将其上传到已配置的目标。",
        ackLocalUnsigned: "我了解这些安装程序未签名，仅可在此电脑上用于测试。",
        ackLocalNoCredentials:
          "我了解此电脑没有签名凭据，因此构建可能未签名或失败。",
        ackLocal: "我了解这会在此电脑上构建安装程序，但不会上传。",
        ackUploadUnsigned: "我了解这会将未签名的安装程序上传到已配置的目标。",
        ackUploadNoCredentials:
          "我了解此电脑没有签名凭据；构建可能未签名或失败，并且会上传到已配置的目标。",
        effectBasic: "在此电脑上构建桌面安装程序",
        effectTitle: "在此 {{host}} 上构建{{targets}}安装程序",
        desktopWord: "桌面",
        effectLocal: "未选择上传目标。",
        effectLocalDir: "安装程序将写入 {{dir}}。",
        effectUpload: "将安装程序上传到{{destination}}。",
        projectDestination: "项目配置的目标",
        cardTitle: "桌面版发布",
        cardHintConfig: "使用 {{path}} 构建安装程序，然后上传到其配置的目标。",
        cardHint: "构建安装程序，然后上传到已配置的目标。",
        unsignedTesting: "这些安装程序未签名，仅用于测试。",
        resultUnknown:
          "结果未知。构建或上传可能仍在运行。重试前，请检查已配置的目标。",
        buildInstallers: "构建安装程序",
        publishRelease: "发布桌面版",
        buildingInstallers: "正在构建安装程序...",
        buildingUploading: "正在构建并上传...",
        inspectErrorTitle: "无法检查桌面配置",
        checking: "正在检查桌面配置...",
        notConfigured: "桌面版发布尚未配置",
      },
      scripts: {
        custom: {
          empty: "没有发布脚本",
          setup:
            "此项目未声明任何脚本。请在 amble.publish.json 或 package.json 中添加。",
          completed: "发布命令已完成",
          result: "请在项目配置的发布目标中查看结果。",
          again: "查看其他发布",
          failed: "发布失败",
        },
        desktop: {
          empty: "没有桌面命令",
          setup:
            "请在 amble.publish.json 中声明构建和发布脚本，并在 desktop.scripts 中选择其 ID。",
          completed: "桌面命令已完成",
          result: "请在项目配置的输出文件夹或发布目标中查看结果。",
          again: "查看其他命令",
          failed: "桌面命令失败",
        },
        runScript: "运行 {{label}}",
        scriptFallback: "脚本",
        reading: "正在读取发布脚本...",
        inspectErrorTitle: "无法读取项目的发布脚本",
        desktopHeading: "桌面版构建与发布",
        desktopHint:
          "在此电脑上运行此项目声明的命令。来源、构建目标、签名和目标由其配置决定。",
        commands: "项目命令",
        ack: "我了解这会在此电脑上运行项目的发布命令。",
        unknown:
          "某个命令的结果未知。运行其他命令前，请检查此电脑或其发布目标。",
      },
      results: {
        finished: "已完成",
        failed: "失败",
        unknown: "结果未知",
        diagnostic: "诊断：{{code}}",
        awaiting: "仍在等待响应",
      },
      action: {
        openSetup: "打开设置",
        checkAgain: "重新检查",
        waiting: "请等待正在运行的工具完成",
        blocked: "此构建无法设置该操作所需的选项。请更新 Amble 后再运行。",
        runningLabel: "{{label}} 正在运行",
        notReady: "未就绪",
        track: "轨道",
        releaseStatus: "发布状态",
        hideOptions: "隐藏选项",
        options: "选项",
        optionsSet: "选项（已设置 {{count}} 项）",
      },
      scaffold: {
        presentAt: "已存在于 {{path}}",
        starterFor: "{{path}} 的模板",
        present: "已存在",
        preview: "预览",
        updateAmble: "请更新此电脑上的 Amble，以安全地预览并创建此模板。",
        createTitle: "创建 {{path}}",
        previewHint:
          "请在下方查看完整模板。Amble 会保留现有文件。这会创建一个模板；捕获前请先完成测试设置。",
        createFile: "创建文件",
      },
      signing: {
        title: "代码签名凭据",
        stored: "仅存储在此电脑的 .amble/store/ 下，绝不会上传到 Amble。",
        repoJson: "证书仓库 JSON",
        saveRepo: "保存仓库",
        matchPassword: "match 密码",
        savePassword: "保存密码",
      },
      page: {
        disconnected: "未连接到此电脑。恢复连接后即可使用工具。",
        intro:
          "所选电脑上当前工作区的发布工具。设置、捕获和添加边框不会上传发布。",
        checkingSetup: "正在检查设置...",
        checkSetup: "重新检查设置",
        groupsLabel: "发布工具分组",
        testflightNote:
          "请在 App Store Connect 中管理测试人员的邮件邀请。外部组需要在更新日志中添加 What to Test 说明，并在分发前确认。",
        noActions: "此分组没有可用操作。",
      },
      tools: {
        title: "发布工具",
        hint: "TestFlight、截图、代码签名等",
      },
    },
  },
  de: {
    toolkit: {
      targets: {
        mobile: "Mobile",
        desktop: "Desktop",
        web: "Web",
        custom: "Eigene",
        local: "Lokal",
      },
      tracks: {
        internal: "Intern",
        alpha: "Alpha",
        beta: "Beta",
        production: "Produktion",
      },
      releaseStatuses: {
        draft: "Entwurf",
        completed: "Abgeschlossen",
        halted: "Angehalten",
        inProgress: "Läuft",
      },
      statusWords: {
        draft: "Entwurf",
        completed: "Abgeschlossen",
        halted: "angehalten",
        inProgress: "Läuft",
      },
      groups: {
        upload: {
          label: "Hochladen",
          description: "Senden Sie einen Build zur Verarbeitung an den Store.",
        },
        testFlight: {
          label: "TestFlight",
          description: "Verteilen Sie einen Build an Ihre TestFlight Tester.",
        },
        qualityChecks: {
          label: "Qualitätskontrollen",
          description:
            "Validieren Sie Metadaten und Anmeldeinformationen vor dem Versand.",
        },
        codeSigning: {
          label: "Code-Signierung",
          description:
            "Verwalten Sie die Zertifikate und Profile, die ein Build benötigt.",
        },
        screenshots: {
          label: "Screenshots",
          description:
            "Erfassen und bereiten Sie Screenshots für App Store und andere Ziele vor.",
        },
        versioning: {
          label: "Versionierung",
          description:
            "Lesen Sie die Store-Build-Nummern, die dieses Projekt bereits verwendet.",
        },
      },
      actions: {
        android_supply: {
          label: "Hochladen auf Google Play",
          hint: "Lädt den Build mit dem gewählten Veröffentlichungsstatus auf einen Play-Track hoch.",
        },
        ios_deliver: {
          label: "Hochladen auf App Store Connect",
          hint: "Lädt die IPA-Datei mit Metadaten und Screenshots hoch und sendet sie optional zur Überprüfung.",
        },
        ios_pilot: {
          label: "Verteilen an TestFlight",
          hint: "Lädt den Build auf TestFlight hoch. Gruppen verteilen sie an externe Tester und können Beta-App-Rezensionen einreichen.",
        },
        ios_latest_testflight_build_number: {
          label: "Lesen Sie den neuesten Build TestFlight.",
          hint: "Liest die neueste TestFlight Build-Nummer für die App.",
        },
        ios_precheck: {
          label: "Führen Sie eine Vorprüfung durch",
          hint: "Überprüft App Store Metadaten vor der Übermittlung.",
        },
        android_validate_credentials: {
          label: "Validieren Sie die Play-Anmeldeinformationen",
          hint: "Überprüft das Play-Dienstkonto JSON vor einem Upload.",
        },
        ios_match: {
          label: "Codesignatur synchronisieren",
          hint: "Synchronisiert Zertifikate und Bereitstellungsprofile aus Ihrem Signatur-Repository.",
        },
        ios_sigh: {
          label: "Bereitstellungsprofil abrufen",
          hint: "Erstellt das Bereitstellungsprofil der App oder lädt es herunter.",
        },
        ios_cert: {
          label: "Signaturzertifikat erhalten",
          hint: "Erstellt das Signaturzertifikat der App oder lädt es herunter.",
        },
        ios_pem: {
          label: "Holen Sie sich ein Push-Zertifikat",
          hint: "Erstellt oder erneuert das Push-Benachrichtigungszertifikat.",
        },
        ios_snapshot: {
          label: "Erfassen Sie iOS Screenshots",
          hint: "Führt die UI-Tests des Projekts aus und erfasst lokalisierte Screenshots.",
        },
        android_screengrab: {
          label: "Erfassen Sie Android Screenshots",
          hint: "Führt die Instrumentierungstests des Projekts durch und erfasst Screenshots.",
        },
        screenshots_frame: {
          label: "Frame-Screenshots",
          hint: "Fügt Geräterahmen um aufgenommene Screenshots hinzu.",
        },
        android_track_version_codes: {
          label: "Lesen Sie die Versionscodes der Wiedergabetitel",
          hint: "Liest die Versionscodes, die bereits auf einem Play-Track verwendet werden.",
        },
      },
      parameters: {
        submitForReview: {
          label: "Zur Überprüfung einreichen",
          hint: "Sendet den Build nach dem Hochladen an App Review.",
        },
        automaticRelease: {
          label: "Automatisch loslassen",
          hint: "Wird freigegeben, sobald das Geschäft dies genehmigt.",
        },
        phasedRelease: {
          label: "Stufenweise Veröffentlichung",
          hint: "Rollout über sieben Tage.",
        },
        uploadMetadata: {
          label: "Metadaten hochladen",
        },
        uploadScreenshots: {
          label: "Laden Sie Screenshots hoch",
        },
        changelog: {
          label: "Änderungsprotokoll",
        },
        locales: {
          label: "Orte",
          hint: "Durch Kommas getrennt, z.B. en-US, fr-FR.",
        },
        devices: {
          label: "Geräte",
          hint: "Durch Kommas getrennte Gerätenamen.",
        },
        testers: {
          label: "Tester",
          hint: "Durch Kommas getrennte E-Mail-Adressen.",
        },
        groups: {
          label: "Externe Testgruppen",
          hint: "Durch Kommas getrennte bestehende TestFlight-Gruppen. Dies wird extern verteilt und kann eine Beta-App-Bewertung abgeben. Fügen Sie „What to Test“-Notizen im Changelog hinzu und beenden Sie die Überprüfungsinformationen in App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "Eine Option überschreitet die unterstützte Länge oder Anzahl der Werte. Bearbeiten Sie die Optionen vor dem Ausführen.",
        localeCodes:
          "Verwenden Sie durch Kommas getrennte Gebietsschemacodes wie en-US, fr-FR oder es-419.",
        simulatorNames:
          "Geben Sie jeden Simulatornamen in einer Zeile ein, getrennt durch Kommas.",
        whatToTest:
          "Fügen Sie „What to Test“-Notizen im Changelog hinzu, bevor Sie sie an externe TestFlight Gruppen verteilen.",
        metadataChangelog:
          "Fügen Sie beim Hochladen von Projektmetadaten Versionshinweise in die Dateien „release_notes.txt“ ein und lassen Sie das Änderungsprotokoll leer.",
        projectLane:
          "Dieses Projekt enthält ein Fastfile oder Pluginfile. Verschieben Sie es aus dem Projekt, bevor Sie die kuratierten Tools von Amble ausführen.",
        fastlaneMissing:
          "Fastlane ist auf diesem Computer nicht verfügbar. Kehren Sie zum Veröffentlichungs-Setup zurück, um es zu installieren, und überprüfen Sie es dann erneut.",
        hostRejected:
          "Der Gastgeber konnte diese Optionen nicht akzeptieren. Überprüfen Sie die Optionen und aktualisieren Sie Amble auf beiden Geräten.",
        iosSnapshot:
          "iOS Die Aufnahme wurde nicht abgeschlossen. Überprüfen Sie Xcode, das gemeinsame UI-Testschema, SnapshotHelper und Snapfile auf dem Mac und überprüfen Sie es dann erneut.",
        androidScreengrab:
          "Android Die Aufnahme wurde nicht abgeschlossen. Überprüfen Sie den Emulator oder das Gerät, debuggen und testen Sie APKs und Screengrabfile auf dem Computer und überprüfen Sie es dann erneut.",
        frame:
          "Der Rahmen wurde nicht fertiggestellt. Überprüfen Sie ImageMagick, aufgenommene Bilder und Geräterahmen auf dem Computer und überprüfen Sie es dann erneut.",
        check:
          "Die Prüfung wurde nicht abgeschlossen. Überprüfen Sie den gespeicherten Geschäftsschlüssel und die Kontoberechtigungen auf dem Computer und überprüfen Sie ihn dann erneut.",
        signingTool:
          "Das Signiertool wurde nicht beendet. Überprüfen Sie das Signaturkonto, die Zertifikate und das Repository auf dem Computer und überprüfen Sie es dann erneut.",
        upload:
          "Der Upload wurde nicht abgeschlossen. Überprüfen Sie die signierten Build- und Speicherberechtigungen auf dem Computer, bevor Sie ihn erneut ausführen.",
        unconfirmedRun:
          "Ein früherer Lauf wurde nicht bestätigt. Überprüfen Sie den Speicher oder Computer, bevor Sie ihn erneut ausführen.",
        connectionChanged:
          "Die Verbindung hat sich während dieses Laufs geändert. Überprüfen Sie den Speicher oder Computer, bevor Sie ihn erneut ausführen.",
        responseLost:
          "Die Antwort ging verloren. Dieses Tool wird möglicherweise noch ausgeführt. Überprüfen Sie den Speicher oder Computer, bevor Sie ihn erneut ausführen.",
        toolFinished: "Das Werkzeug ist fertig.",
        setupUnavailable:
          "Einige Setup-Informationen sind auf diesem Computer nicht verfügbar. Vorhandene Starterzeilen zeigen die letzte Prüfung. Überprüfen Sie die Verbindung und die Amble-Versionen und überprüfen Sie sie dann erneut.",
        scaffoldFailed:
          "Dieser Starter konnte nicht erstellt werden. Überprüfen Sie den Projekt-Schreibzugriff auf dem Computer.",
        scaffoldWritten:
          "Starter erstellt. Beenden Sie den Testaufbau vor der Aufnahme.",
        scaffoldRefused:
          "Die Datei blieb erhalten. Überprüfen Sie, ob es bereits vorhanden ist oder das native Setup noch fehlt.",
        scaffoldLost:
          "Die Antwort ging verloren. Suchen Sie nach der Datei auf dem Computer, bevor Sie sie erneut erstellen.",
        signingSaved: "Auf diesem Computer gespeichert.",
        signingFailed:
          "Die Anmeldeinformationen konnten nicht gespeichert werden. Überprüfen Sie das Format und den Schreibzugriff auf das Projekt.",
        signingUnconfirmed:
          "Das Speichern konnte nicht bestätigt werden. Überprüfen Sie die Verbindung und versuchen Sie es erneut.",
        needMacSigning:
          "Signaturzertifikate werden im Schlüsselbund macOS installiert. Stellen Sie eine Verbindung zu einem Mac her und überprüfen Sie es erneut.",
        needPlayKey:
          "Verbinden Sie den Dienstkontoschlüssel Google Play im Setup und überprüfen Sie es erneut.",
        needAppStoreKey:
          "Schließen Sie im Setup die Taste App Store an, verbinden Sie sie mit der Taste API und überprüfen Sie es erneut.",
        needSigningRepo:
          "Speichern Sie ein Zertifikats-Repository in der Codesignatur und überprüfen Sie es dann erneut.",
        needMatchPassword:
          "Speichern Sie das Übereinstimmungskennwort in der Codesignatur und überprüfen Sie es erneut.",
        needIdentity:
          "Dieses Projekt hat noch keine Bundle-ID oder keinen Paketnamen. Fügen Sie es im Setup hinzu und überprüfen Sie es erneut.",
        needIdentityNextStep:
          "Fügen Sie es im Setup hinzu und überprüfen Sie es erneut.",
        needNewerClient:
          "Öffnen Sie die Release-Tools in einem aktualisierten Amble-Client, um die App-Identität dieses Projekts zu überprüfen.",
        needAndroidBundle:
          "In diesem Projekt befindet sich noch kein signiertes Android-Bundle. Erstellen Sie es in Publish und führen Sie es dann aus.",
        needIosArtifact:
          "Dieses Projekt enthält noch keine signierte IPA-Datei. Erstellen Sie es in Publish und führen Sie es dann aus.",
        needCapturesForFraming:
          "Machen Sie zunächst Screenshots und rahmen Sie dann die Ausgabe für den ausgewählten Shop ein.",
        needFramingOutput:
          "Machen Sie zuerst Screenshots. Framing liest fastlane/screenshots für iOS oder fastlane/metadata/android für Android.",
        needMacForCapture:
          "iOS Für die Aufnahme ist ein Mac mit Xcode erforderlich. Stellen Sie eine Verbindung zu einem Mac her und überprüfen Sie es erneut.",
        needIosProject:
          "Generieren Sie zuerst das native iOS-Projekt auf Ihrem Mac und fügen Sie dann ein UI-Testziel in Xcode hinzu.",
        needSnapfile:
          "Erstellen und bearbeiten Sie die Snap-Datei unter „Screenshots vorbereiten“ und überprüfen Sie sie dann erneut.",
        needAndroidProject:
          "Generieren Sie zuerst das native Android-Projekt (npx expo prebuild --platform android für ein Expo-Projekt). Dies wird nicht in einen Shop hochgeladen.",
        needScreengrabfile:
          "Erstellen und bearbeiten Sie die Screengrab-Datei unter Screenshots vorbereiten, erstellen Sie dann die Debug-App und testen Sie APKs.",
        needImageMagick:
          "Installieren Sie ImageMagick auf diesem Computer und überprüfen Sie es erneut. Fastlane lädt beim ersten Start Geräteframes herunter.",
        needXcode:
          "Installieren Sie Xcode und wählen Sie die Befehlszeilentools auf dem Mac aus. Überprüfen Sie es dann erneut.",
        needAndroidDevice:
          "Starten Sie einen Android-Emulator oder schließen Sie ein Gerät an und autorisieren Sie es. Überprüfen Sie es dann erneut.",
        needAppleSession:
          "Push-Zertifikate erfordern eine Apple-ID-Sitzung auf diesem Computer. App Store Connect API-Tasten können PEM nicht autorisieren; Melden Sie sich zunächst mit Fastlane auf dem Host an.",
        needProjectForUiTest:
          "Generieren Sie das native iOS-Projekt, bevor Sie einen UI-Test erstellen. Fügen Sie es dann einem gemeinsamen Xcode-UI-Testschema hinzu.",
        needProjectForInstrumentation:
          "Generieren Sie das native Android-Projekt, bevor Sie einen Instrumentierungstest erstellen.",
        consentSaved: "Publish kann die Konfiguration dieses Projekts lesen.",
        consentStale:
          "Die Konfiguration wurde geändert, nachdem Sie sie überprüft haben. Lies es noch einmal.",
      },
      common: {
        upload: "Hochladen",
        back: "Zurück",
        cancel: "Abbrechen",
        tryAgain: "Erneut versuchen",
        checkAgain: "Erneut prüfen",
        running: "Läuft...",
        run: "Ausführen",
        ready: "Bereit",
        connectTitle: "Zum Veröffentlichen eine Verbindung herstellen",
        connectBody:
          "Verbinden Sie diesen Arbeitsbereich mit Ihrem Computer und öffnen Sie dann „Veröffentlichen“ erneut.",
        requestFailed:
          "Der Computer konnte diese Anfrage nicht abschließen. Überprüfen Sie die Verbindung und Ihren Veröffentlichungszugriff und versuchen Sie es dann erneut.",
        recheck: "Ich habe das Ziel überprüft – überprüfen Sie es noch einmal",
        listAnd: "Und",
        loadingDestinations: "Ziele werden geladen...",
        reviewAnotherRelease: "Sehen Sie sich eine andere Veröffentlichung an",
        checkBeforeRetry:
          "Überprüfen Sie das Ziel, bevor Sie es erneut versuchen",
        publishingFailed: "Die Veröffentlichung ist fehlgeschlagen",
      },
      irreversible: {
        androidSupply:
          "Dadurch wird das Paket Android im Track {{track}} mit dem Status {{status}} veröffentlicht. Es kann nicht rückgängig gemacht werden.",
        iosPilot:
          "Dadurch wird der Build hochgeladen und an externe TestFlight Gruppen verteilt, er kann zur Überprüfung der Beta-App an Apple gesendet werden und Tester können benachrichtigt werden. Vervollständigen Sie vor der Bestätigung die Beta-Überprüfungsinformationen in App Store Connect.",
        generic: "Diese Aktion kann nicht rückgängig gemacht werden.",
        confirmTitle: "Bestätigen {{label}}",
        confirmUpload: "Bestätigen Sie den Upload",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "Windows PC",
          linux: "Linux Computer",
          other: "Computer",
        },
        signingSign: "Unterschreiben und notariell beglaubigen",
        signingSkip: "Signieren überspringen (Testen)",
        destUpload: "Erstellen und hochladen",
        destLocal: "Nur für Installateure",
        buildFor: "Bauen für",
        signing: "Unterzeichnung",
        unsignedBadge: "Ohne Vorzeichen",
        unsignedNote:
          "Diese Installateure sind weder unterzeichnet noch notariell beglaubigt.",
        destination: "Ziel",
        uploadsTo: "Hochladen auf {{provider}}.",
        noPublishDestination:
          "Dieses Projekt deklariert kein Veröffentlichungsziel. Fügen Sie einen zu seiner Electron-Builder-Konfiguration hinzu oder erstellen Sie nur Installationsprogramme.",
        genericServer: "Allgemeiner Server",
        completedTitle: "Desktop-Release abgeschlossen",
        installers: "Installateure",
        installersIn: "Installer sind in {{dir}}.",
        outputFolder: "Der Ausgabeordner des Projekts",
        checkDestination:
          "Überprüfen Sie das von Ihrem Projekt konfigurierte Ziel für die hochgeladene Version.",
        ackUpload:
          "Ich verstehe, dass dadurch Installationsprogramme erstellt und auf das konfigurierte Ziel hochgeladen werden.",
        ackLocalUnsigned:
          "Ich verstehe, dass diese Installationsprogramme nicht signiert sind und nur zum Testen auf diesem Computer dienen.",
        ackLocalNoCredentials:
          "Ich verstehe, dass dieser Computer keine Signaturanmeldeinformationen hat, sodass der Build möglicherweise nicht signiert ist oder fehlschlägt.",
        ackLocal:
          "Ich verstehe, dass dadurch Installationsprogramme auf diesem Computer erstellt werden, ohne sie hochzuladen.",
        ackUploadUnsigned:
          "Ich verstehe, dass dadurch nicht signierte Installationsprogramme auf das konfigurierte Ziel hochgeladen werden.",
        ackUploadNoCredentials:
          "Ich verstehe, dass dieser Computer keine Anmeldeinformationen hat. Der Build ist möglicherweise nicht signiert oder schlägt fehl und wird zum konfigurierten Ziel hochgeladen.",
        effectBasic:
          "Erstellen Sie Desktop-Installationsprogramme auf diesem Computer",
        effectTitle:
          "Erstellen Sie {{targets}} Installationsprogramme auf diesem {{host}}",
        desktopWord: "Desktop",
        effectLocal: "Kein Upload-Ziel ausgewählt.",
        effectLocalDir:
          "Installationsprogramme werden auf {{dir}} geschrieben.",
        effectUpload:
          "Lädt die Installationsprogramme auf {{destination}} hoch.",
        projectDestination: "das von Ihrem Projekt konfigurierte Ziel",
        cardTitle: "Desktop-Version",
        cardHintConfig:
          "Erstellt Installationsprogramme mit {{path}} und lädt sie dann an das konfigurierte Ziel hoch.",
        cardHint:
          "Erstellt Installationsprogramme und lädt sie dann zum konfigurierten Ziel hoch.",
        unsignedTesting:
          "Diese Installationsprogramme sind nicht signiert und dienen nur zum Testen.",
        resultUnknown:
          "Das Ergebnis ist unbekannt. Der Build oder Upload wird möglicherweise noch ausgeführt. Überprüfen Sie das konfigurierte Ziel, bevor Sie es erneut versuchen.",
        buildInstallers: "Build-Installer",
        publishRelease: "Desktop-Version veröffentlichen",
        buildingInstallers: "Gebäudeinstallateure...",
        buildingUploading: "Erstellen und Hochladen...",
        inspectErrorTitle:
          "Die Desktop-Konfiguration konnte nicht überprüft werden",
        checking: "Überprüfen der Desktop-Konfiguration...",
        notConfigured: "Die Desktop-Version ist nicht konfiguriert",
      },
      scripts: {
        custom: {
          empty: "Keine Veröffentlichungsskripte",
          setup:
            "Dieses Projekt deklariert keine. Fügen Sie sie unter amble.publish.json oder package.json hinzu.",
          completed: "Veröffentlichungsbefehl abgeschlossen",
          result:
            "Überprüfen Sie das von Ihrem Projekt konfigurierte Veröffentlichungsziel auf das Ergebnis.",
          again: "Sehen Sie sich eine andere Veröffentlichung an",
          failed: "Die Veröffentlichung ist fehlgeschlagen",
        },
        desktop: {
          empty: "Keine Desktop-Befehle",
          setup:
            "Deklarieren Sie Build- und Release-Skripte in amble.publish.json und wählen Sie ihre IDs in desktop.scripts aus.",
          completed: "Desktop-Befehl abgeschlossen",
          result:
            "Überprüfen Sie den von Ihrem Projekt konfigurierten Ausgabeordner oder Veröffentlichungsziel auf das Ergebnis.",
          again: "Überprüfen Sie einen anderen Befehl",
          failed: "Desktop-Befehl fehlgeschlagen",
        },
        runScript: "Führen Sie {{label}} aus",
        scriptFallback: "Skript",
        reading: "Veröffentlichungsskripte werden gelesen...",
        inspectErrorTitle:
          "Die Veröffentlichungsskripte des Projekts konnten nicht gelesen werden",
        desktopHeading: "Desktop-Build und -Release",
        desktopHint:
          "Führen Sie einen von diesem Projekt deklarierten Befehl auf diesem Computer aus. Seine Konfiguration bestimmt die Quelle, die Build-Ziele, die Signatur und das Ziel.",
        commands: "Projektbefehle",
        ack: "Ich verstehe, dass dadurch der Release-Befehl des Projekts auf diesem Computer ausgeführt wird.",
        unknown:
          "Ein Befehlsergebnis ist unbekannt. Überprüfen Sie diesen Computer oder sein Freigabeziel, bevor Sie einen anderen Befehl ausführen.",
      },
      results: {
        finished: "Abgeschlossen",
        failed: "fehlgeschlagen",
        unknown: "Ergebnis unbekannt",
        diagnostic: "Diagnose: {{code}}",
        awaiting: "Warte immer noch auf eine Antwort",
      },
      action: {
        openSetup: "Öffnen Sie Setup",
        checkAgain: "Erneut prüfen",
        waiting: "Warten Sie, bis das laufende Tool beendet ist",
        blocked:
          "Dieser Build kann keine Option festlegen, die diese Aktion benötigt. Aktualisieren Sie Amble, um es auszuführen.",
        runningLabel: "{{label}} läuft",
        notReady: "Nicht bereit",
        track: "Schiene",
        releaseStatus: "Release-Status",
        hideOptions: "Optionen ausblenden",
        options: "Optionen",
        optionsSet: "Optionen ({{count}} gesetzt)",
      },
      scaffold: {
        presentAt: "Anwesend am {{path}}",
        starterFor: "Starter für {{path}}",
        present: "Gegenwärtig",
        preview: "Vorschau",
        updateAmble:
          "Aktualisieren Sie Amble auf diesem Computer, um eine Vorschau dieses Starters anzuzeigen und ihn sicher zu erstellen.",
        createTitle: "Erstellen Sie {{path}}",
        previewHint:
          "Sehen Sie sich unten den vollständigen Starter an. Amble behält vorhandene Dateien bei. Dadurch entsteht ein Starter; Schließen Sie den Testaufbau vor der Aufnahme ab.",
        createFile: "Datei erstellen",
      },
      signing: {
        title: "Anmeldeinformationen für die Codesignatur",
        stored:
          "Nur auf diesem Computer unter .amble/store/ gespeichert. Nie hochgeladen auf Amble.",
        repoJson: "Zertifikats-Repository JSON",
        saveRepo: "Repository speichern",
        matchPassword: "Passen Sie das Passwort an",
        savePassword: "Passwort speichern",
      },
      page: {
        disconnected:
          "Nicht mit diesem Computer verbunden. Die Tools kehren zurück, wenn die Verbindung hergestellt wird.",
        intro:
          "Geben Sie Tools für den aktuellen Arbeitsbereich auf dem ausgewählten Computer frei. Setup, Aufnahme und Framing laden keine Veröffentlichung hoch.",
        checkingSetup: "Setup wird überprüft...",
        checkSetup: "Überprüfen Sie das Setup erneut",
        groupsLabel: "Werkzeuggruppen freigeben",
        testflightNote:
          "Verwalten Sie Tester-E-Mail-Einladungen in App Store Connect. Externe Gruppen benötigen „What to Test“-Notizen im Changelog und eine Bestätigung vor der Verteilung.",
        noActions: "Für diese Gruppe sind keine Aktionen verfügbar.",
      },
      tools: {
        title: "Release-Tools",
        hint: "TestFlight, Screenshots, Codesignatur und mehr",
      },
    },
  },
  id: {
    toolkit: {
      targets: {
        mobile: "Seluler",
        desktop: "Desktop",
        web: "jaring",
        custom: "Kustom",
        local: "Lokal",
      },
      tracks: {
        internal: "Intern",
        alpha: "Alfa",
        beta: "Beta",
        production: "Produksi",
      },
      releaseStatuses: {
        draft: "Draf",
        completed: "Diselesaikan",
        halted: "Dihentikan",
        inProgress: "Berlangsung",
      },
      statusWords: {
        draft: "Draf",
        completed: "Diselesaikan",
        halted: "dihentikan",
        inProgress: "Berlangsung",
      },
      groups: {
        upload: {
          label: "Mengunggah",
          description: "Kirim build ke toko untuk diproses.",
        },
        testFlight: {
          label: "TestFlight",
          description: "Distribusikan build ke penguji TestFlight Anda.",
        },
        qualityChecks: {
          label: "Pemeriksaan kualitas",
          description:
            "Validasi metadata dan kredensial sebelum Anda mengirim.",
        },
        codeSigning: {
          label: "Penandatanganan kode",
          description: "Kelola sertifikat dan profil yang dibutuhkan build.",
        },
        screenshots: {
          label: "Tangkapan layar",
          description:
            "Ambil dan siapkan tangkapan layar untuk App Store dan tujuan lainnya.",
        },
        versioning: {
          label: "Pembuatan versi",
          description: "Baca nomor build toko yang sudah digunakan proyek ini.",
        },
      },
      actions: {
        android_supply: {
          label: "Unggah ke Google Play",
          hint: "Mengupload build ke track Play dengan status rilis yang dipilih.",
        },
        ios_deliver: {
          label: "Unggah ke App Store Hubungkan",
          hint: "Mengunggah .ipa dengan metadata dan tangkapan layar, secara opsional dikirimkan untuk ditinjau.",
        },
        ios_pilot: {
          label: "Distribusikan ke TestFlight",
          hint: "Mengunggah build ke TestFlight. Grup mendistribusikan ke penguji eksternal dan dapat mengirimkan Tinjauan Aplikasi Beta.",
        },
        ios_latest_testflight_build_number: {
          label: "Baca versi TestFlight terbaru",
          hint: "Membaca nomor build TestFlight terbaru untuk aplikasi.",
        },
        ios_precheck: {
          label: "Jalankan pemeriksaan awal",
          hint: "Memeriksa metadata App Store sebelum dikirimkan.",
        },
        android_validate_credentials: {
          label: "Validasi kredensial Play",
          hint: "Memeriksa akun layanan Play JSON sebelum mengunggah.",
        },
        ios_match: {
          label: "Sinkronkan penandatanganan kode",
          hint: "Menyinkronkan sertifikat dan profil penyediaan dari repositori penandatanganan Anda.",
        },
        ios_sigh: {
          label: "Dapatkan profil penyediaan",
          hint: "Membuat atau mengunduh profil penyediaan aplikasi.",
        },
        ios_cert: {
          label: "Dapatkan sertifikat penandatanganan",
          hint: "Membuat atau mengunduh sertifikat penandatanganan aplikasi.",
        },
        ios_pem: {
          label: "Dapatkan sertifikat push",
          hint: "Membuat atau memperbarui sertifikat pemberitahuan push.",
        },
        ios_snapshot: {
          label: "Ambil iOS tangkapan layar",
          hint: "Menjalankan pengujian UI proyek dan mengambil tangkapan layar yang dilokalkan.",
        },
        android_screengrab: {
          label: "Ambil Android tangkapan layar",
          hint: "Menjalankan pengujian instrumentasi proyek dan mengambil tangkapan layar.",
        },
        screenshots_frame: {
          label: "Tangkapan layar bingkai",
          hint: "Menambahkan bingkai perangkat di sekitar tangkapan layar yang diambil.",
        },
        android_track_version_codes: {
          label: "Baca kode versi lagu Play",
          hint: "Membaca kode versi yang sudah digunakan di trek Play.",
        },
      },
      parameters: {
        submitForReview: {
          label: "Kirim untuk ditinjau",
          hint: "Mengirimkan build ke Tinjauan Aplikasi setelah diunggah.",
        },
        automaticRelease: {
          label: "Lepaskan secara otomatis",
          hint: "Dirilis setelah toko menyetujuinya.",
        },
        phasedRelease: {
          label: "Rilis bertahap",
          hint: "Diluncurkan selama tujuh hari.",
        },
        uploadMetadata: {
          label: "Unggah metadata",
        },
        uploadScreenshots: {
          label: "Unggah tangkapan layar",
        },
        changelog: {
          label: "log perubahan",
        },
        locales: {
          label: "Lokal",
          hint: "Dipisahkan koma, mis. en-US, fr-FR.",
        },
        devices: {
          label: "Perangkat",
          hint: "Nama perangkat yang dipisahkan koma.",
        },
        testers: {
          label: "Penguji",
          hint: "Alamat email yang dipisahkan koma.",
        },
        groups: {
          label: "Kelompok pengujian eksternal",
          hint: "Grup TestFlight yang ada yang dipisahkan koma. Ini didistribusikan secara eksternal dan dapat mengirimkan Tinjauan Aplikasi Beta. Tambahkan catatan Apa yang Harus Diuji di Changelog dan selesaikan informasi ulasan di App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "Sebuah opsi melebihi panjang atau jumlah nilai yang didukung. Edit opsi sebelum dijalankan.",
        localeCodes:
          "Gunakan kode lokal seperti en-US, fr-FR atau es-419, dipisahkan dengan koma.",
        simulatorNames:
          "Masukkan setiap nama simulator dalam satu baris, dipisahkan dengan koma.",
        whatToTest:
          "Tambahkan catatan Apa yang Harus Diuji di Changelog sebelum mendistribusikan ke grup TestFlight eksternal.",
        metadataChangelog:
          "Saat mengunggah metadata proyek, masukkan catatan rilis di file rilis_notes.txt dan biarkan Changelog kosong.",
        projectLane:
          "Proyek ini berisi Fastfile atau Pluginfile. Pindahkan dari proyek sebelum menjalankan alat yang dikurasi Amble.",
        fastlaneMissing:
          "Fastlane tidak tersedia di komputer ini. Kembali ke Publish setup untuk menginstalnya, lalu periksa lagi.",
        hostRejected:
          "Tuan rumah tidak dapat menerima opsi ini. Periksa opsi dan perbarui Amble di kedua perangkat.",
        iosSnapshot:
          "iOS penangkapan belum selesai. Periksa Xcode, skema Tes UI bersama, SnapshotHelper dan Snapfile di Mac, lalu periksa lagi.",
        androidScreengrab:
          "Android penangkapan belum selesai. Periksa emulator atau perangkat, debug dan uji APK, dan Screengrabfile di komputer, lalu periksa kembali.",
        frame:
          "Pembingkaian belum selesai. Periksa ImageMagick, gambar yang diambil, dan bingkai perangkat di komputer, lalu periksa kembali.",
        check:
          "Ceknya belum selesai. Periksa kunci penyimpanan dan izin akun yang disimpan di komputer, lalu periksa lagi.",
        signingTool:
          "Alat penandatanganan belum selesai. Periksa akun penandatanganan, sertifikat, dan repositori di komputer, lalu periksa kembali.",
        upload:
          "Pengunggahan tidak selesai. Periksa izin pembuatan dan penyimpanan yang ditandatangani di komputer sebelum menjalankannya kembali.",
        unconfirmedRun:
          "Proses sebelumnya belum dikonfirmasi. Periksa toko atau komputer sebelum menjalankannya kembali.",
        connectionChanged:
          "Koneksi berubah selama proses ini. Periksa toko atau komputer sebelum menjalankannya kembali.",
        responseLost:
          "Responsnya hilang. Alat ini mungkin masih berjalan. Periksa toko atau komputer sebelum menjalankannya kembali.",
        toolFinished: "Alatnya sudah selesai.",
        setupUnavailable:
          "Beberapa informasi pengaturan tidak tersedia dari komputer ini. Baris awal yang ada menunjukkan pemeriksaan terakhir. Periksa koneksi dan versi Amble, lalu periksa lagi.",
        scaffoldFailed:
          "Tidak dapat membuat starter ini. Periksa akses tulis proyek di komputer.",
        scaffoldWritten:
          "Pemula dibuat. Selesaikan pengaturan pengujian sebelum mengambil gambar.",
        scaffoldRefused:
          "File telah disimpan. Periksa apakah sudah ada atau pengaturan asli masih belum ada.",
        scaffoldLost:
          "Responsnya hilang. Periksa file di komputer sebelum membuatnya lagi.",
        signingSaved: "Disimpan di komputer ini.",
        signingFailed:
          "Tidak dapat menyimpan kredensial. Periksa formatnya dan akses tulis proyek.",
        signingUnconfirmed:
          "Tidak dapat mengonfirmasi penyimpanan. Periksa koneksi dan coba lagi.",
        needMacSigning:
          "Sertifikat penandatanganan dipasang ke gantungan kunci macOS. Hubungkan ke Mac, lalu periksa lagi.",
        needPlayKey:
          "Hubungkan kunci akun layanan Google Play di Pengaturan, lalu periksa lagi.",
        needAppStoreKey:
          "Hubungkan kunci App Store Connect API di Setup, lalu periksa kembali.",
        needSigningRepo:
          "Simpan repositori sertifikat di Penandatanganan kode, lalu periksa lagi.",
        needMatchPassword:
          "Simpan kata sandi yang cocok di Penandatanganan kode, lalu periksa kembali.",
        needIdentity:
          "Proyek ini belum memiliki pengidentifikasi bundel atau nama paket. Tambahkan di Setup, lalu periksa lagi.",
        needIdentityNextStep: "Tambahkan di Setup, lalu periksa lagi.",
        needNewerClient:
          "Alat Rilis Terbuka di klien Amble yang diperbarui untuk memeriksa identitas aplikasi proyek ini.",
        needAndroidBundle:
          "Belum ada bundel Android yang ditandatangani dalam proyek ini. Bangun di Publikasikan, lalu jalankan ini.",
        needIosArtifact:
          "Belum ada .ipa yang ditandatangani dalam proyek ini. Bangun di Publikasikan, lalu jalankan ini.",
        needCapturesForFraming:
          "Ambil tangkapan layar terlebih dahulu, lalu bingkai keluaran untuk penyimpanan yang dipilih.",
        needFramingOutput:
          "Tangkap tangkapan layar terlebih dahulu. Framing membaca fastlane/screenshot untuk iOS atau fastlane/metadata/android untuk Android.",
        needMacForCapture:
          "iOS pengambilan membutuhkan Mac dengan Xcode. Hubungkan ke Mac, lalu periksa lagi.",
        needIosProject:
          "Hasilkan proyek asli iOS di Mac Anda terlebih dahulu, lalu tambahkan target Pengujian UI di Xcode.",
        needSnapfile:
          "Buat dan edit Snapfile di Siapkan screenshot, lalu periksa kembali.",
        needAndroidProject:
          "Hasilkan proyek asli Android terlebih dahulu (npx expo prebuild --platform android untuk proyek Expo). Ini tidak diunggah ke toko.",
        needScreengrabfile:
          "Buat dan edit Screengrabfile di Siapkan tangkapan layar, lalu buat aplikasi debug dan uji APK.",
        needImageMagick:
          "Instal ImageMagick di komputer ini, lalu periksa kembali. Fastlane mengunduh bingkai perangkat saat pertama kali dijalankan.",
        needXcode:
          "Instal Xcode dan pilih alat baris perintahnya di Mac, lalu periksa lagi.",
        needAndroidDevice:
          "Mulai emulator Android atau sambungkan dan otorisasi perangkat, lalu periksa lagi.",
        needAppleSession:
          "Sertifikat push memerlukan sesi ID Apple di komputer ini. App Store Hubungkan kunci API tidak dapat mengotorisasi pem; masuk dengan Fastlane di host terlebih dahulu.",
        needProjectForUiTest:
          "Hasilkan proyek asli iOS sebelum membuat pengujian UI. Kemudian tambahkan ke skema Tes Xcode UI bersama.",
        needProjectForInstrumentation:
          "Hasilkan proyek asli Android sebelum membuat uji instrumentasi.",
        consentSaved: "Publikasikan dapat membaca konfigurasi proyek ini.",
        consentStale:
          "Konfigurasi berubah setelah Anda meninjaunya. Baca lagi.",
      },
      common: {
        upload: "Mengunggah",
        back: "Kembali",
        cancel: "Batalkan",
        tryAgain: "Coba lagi",
        checkAgain: "Periksa lagi",
        running: "Berlari...",
        run: "Jalankan",
        ready: "Siap",
        connectTitle: "Hubungkan untuk mempublikasikan",
        connectBody:
          "Hubungkan ruang kerja ini ke komputer Anda, lalu buka kembali Publikasikan.",
        requestFailed:
          "Komputer tidak dapat menyelesaikan permintaan ini. Periksa sambungannya dan akses penerbitan Anda, lalu coba lagi.",
        recheck: "Saya memeriksa tujuannya — periksa ulang",
        listAnd: "Dan",
        loadingDestinations: "Memuat tujuan...",
        reviewAnotherRelease: "Tinjau rilis lain",
        checkBeforeRetry: "Periksa tujuan sebelum mencoba lagi",
        publishingFailed: "Penerbitan gagal",
      },
      irreversible: {
        androidSupply:
          "Ini menerbitkan bundel Android ke trek {{track}} dengan status {{status}}. Hal ini tidak dapat dibatalkan.",
        iosPilot:
          "Ini mengunggah dan mendistribusikan build ke grup TestFlight eksternal, dapat mengirimkannya ke Apple untuk Tinjauan Aplikasi Beta, dan dapat memberi tahu penguji. Lengkapi informasi ulasan beta di App Store Hubungkan sebelum mengonfirmasi.",
        generic: "Tindakan ini tidak dapat dibatalkan.",
        confirmTitle: "Konfirmasi {{label}}",
        confirmUpload: "Konfirmasikan unggahan",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "Windows komputer",
          linux: "Linux komputer",
          other: "komputer",
        },
        signingSign: "Tanda tangani dan notariskan",
        signingSkip: "Lewati penandatanganan (pengujian)",
        destUpload: "Bangun dan unggah",
        destLocal: "Hanya pemasang",
        buildFor: "Membangun untuk",
        signing: "Penandatanganan",
        unsignedBadge: "Tidak ditandatangani",
        unsignedNote: "Pemasang ini tidak ditandatangani atau diaktakan.",
        destination: "Tujuan",
        uploadsTo: "Unggah ke {{provider}}.",
        noPublishDestination:
          "Proyek ini menyatakan tidak ada tujuan penerbitan. Tambahkan satu ke konfigurasi pembuat elektronnya, atau buat pemasang saja.",
        genericServer: "Server umum",
        completedTitle: "Rilis desktop selesai",
        installers: "Pemasang",
        installersIn: "Pemasang ada di {{dir}}.",
        outputFolder: "folder keluaran proyek",
        checkDestination:
          "Periksa tujuan yang dikonfigurasi oleh proyek Anda untuk rilis yang diunggah.",
        ackUpload:
          "Saya memahami ini membangun pemasang dan mengunggahnya ke tujuan yang dikonfigurasi.",
        ackLocalUnsigned:
          "Saya memahami bahwa penginstal ini tidak ditandatangani dan hanya untuk pengujian di komputer ini.",
        ackLocalNoCredentials:
          "Saya memahami komputer ini tidak memiliki kredensial penandatanganan, sehingga pembangunan mungkin tidak ditandatangani atau gagal.",
        ackLocal:
          "Saya memahami ini membuat penginstal di komputer ini tanpa mengunggahnya.",
        ackUploadUnsigned:
          "Saya memahami ini mengunggah penginstal yang tidak ditandatangani ke tujuan yang dikonfigurasi.",
        ackUploadNoCredentials:
          "Saya memahami komputer ini tidak memiliki kredensial penandatanganan; build mungkin tidak ditandatangani atau gagal, dan diunggah ke tujuan yang dikonfigurasi.",
        effectBasic: "Buat penginstal desktop di komputer ini",
        effectTitle: "Bangun pemasang {{targets}} pada {{host}} ini",
        desktopWord: "Desktop",
        effectLocal: "Tidak ada tujuan unggahan yang dipilih.",
        effectLocalDir: "Pemasang ditulis ke {{dir}}.",
        effectUpload: "Unggah penginstal ke {{destination}}.",
        projectDestination: "tujuan yang dikonfigurasi oleh proyek Anda",
        cardTitle: "Rilis desktop",
        cardHintConfig:
          "Membangun installer dengan {{path}}, lalu mengunggahnya ke tujuan yang dikonfigurasi.",
        cardHint: "Buat penginstal, lalu unggah ke tujuan yang dikonfigurasi.",
        unsignedTesting:
          "Pemasang ini tidak ditandatangani dan hanya untuk pengujian.",
        resultUnknown:
          "Hasilnya tidak diketahui. Pembuatan atau pengunggahan mungkin masih berjalan. Periksa tujuan yang dikonfigurasi sebelum mencoba lagi.",
        buildInstallers: "Bangun pemasang",
        publishRelease: "Publikasikan rilis desktop",
        buildingInstallers: "Pemasang bangunan...",
        buildingUploading: "Membangun dan mengunggah...",
        inspectErrorTitle: "Tidak dapat memeriksa konfigurasi desktop",
        checking: "Memeriksa konfigurasi desktop...",
        notConfigured: "Rilis desktop tidak dikonfigurasi",
      },
      scripts: {
        custom: {
          empty: "Tidak ada skrip publikasi",
          setup:
            "Proyek ini menyatakan tidak ada. Tambahkan di bawah amble.publish.json atau package.json.",
          completed: "Perintah publikasi selesai",
          result:
            "Periksa tujuan penerbitan yang dikonfigurasi oleh proyek Anda untuk mengetahui hasilnya.",
          again: "Tinjau rilis lain",
          failed: "Penerbitan gagal",
        },
        desktop: {
          empty: "Tidak ada perintah desktop",
          setup:
            "Deklarasikan skrip build dan rilis di amble.publish.json dan pilih ID-nya di desktop.scripts.",
          completed: "Perintah desktop selesai",
          result:
            "Periksa folder keluaran atau tujuan rilis yang dikonfigurasi oleh proyek Anda untuk mengetahui hasilnya.",
          again: "Tinjau perintah lain",
          failed: "Perintah desktop gagal",
        },
        runScript: "Jalankan {{label}}",
        scriptFallback: "naskah",
        reading: "Membaca skrip terbitan...",
        inspectErrorTitle: "Tidak dapat membaca skrip publikasi proyek",
        desktopHeading: "Pembuatan dan rilis desktop",
        desktopHint:
          "Jalankan perintah yang dideklarasikan oleh proyek ini di komputer ini. Konfigurasinya menentukan sumber, target pembangunan, penandatanganan, dan tujuan.",
        commands: "Perintah proyek",
        ack: "Saya memahami ini menjalankan perintah rilis proyek di komputer ini.",
        unknown:
          "Hasil perintah tidak diketahui. Periksa komputer ini atau tujuan rilisnya sebelum menjalankan perintah lain.",
      },
      results: {
        finished: "Selesai",
        failed: "gagal",
        unknown: "Hasil tidak diketahui",
        diagnostic: "Diagnostik: {{code}}",
        awaiting: "Masih menunggu jawaban",
      },
      action: {
        openSetup: "Buka Pengaturan",
        checkAgain: "Periksa lagi",
        waiting: "Tunggu hingga alat yang sedang berjalan selesai",
        blocked:
          "Build ini tidak dapat menetapkan opsi yang diperlukan tindakan ini. Perbarui Amble untuk menjalankannya.",
        runningLabel: "{{label}} sedang berjalan",
        notReady: "Belum siap",
        track: "Melacak",
        releaseStatus: "Status rilis",
        hideOptions: "Sembunyikan opsi",
        options: "Pilihan",
        optionsSet: "Opsi ({{count}} diatur)",
      },
      scaffold: {
        presentAt: "Hadir di {{path}}",
        starterFor: "Pemula untuk {{path}}",
        present: "Hadiah",
        preview: "Pratinjau",
        updateAmble:
          "Perbarui Amble di komputer ini untuk melihat pratinjau dan membuat starter ini dengan aman.",
        createTitle: "Buat {{path}}",
        previewHint:
          "Tinjau starter lengkap di bawah ini. Amble mempertahankan file yang ada. Ini menciptakan permulaan; selesaikan pengaturan pengujian sebelum mengambil.",
        createFile: "Buat berkas",
      },
      signing: {
        title: "Kredensial penandatanganan kode",
        stored:
          "Hanya disimpan di komputer ini di bawah .amble/store/. Tidak pernah diunggah ke Amble.",
        repoJson: "Repositori sertifikat JSON",
        saveRepo: "Simpan repositori",
        matchPassword: "Cocokkan kata sandi",
        savePassword: "Simpan kata sandi",
      },
      page: {
        disconnected:
          "Tidak terhubung ke komputer ini. Alat kembali ketika koneksi berhasil.",
        intro:
          "Lepaskan alat untuk ruang kerja saat ini di komputer yang dipilih. Penyiapan, pengambilan, dan pembingkaian tidak mengunggah rilis.",
        checkingSetup: "Memeriksa pengaturan...",
        checkSetup: "Periksa pengaturan lagi",
        groupsLabel: "Rilis grup alat",
        testflightNote:
          "Kelola undangan email penguji di App Store Connect. Grup eksternal memerlukan catatan Apa yang Harus Diuji di Changelog dan konfirmasi sebelum distribusi.",
        noActions: "Tidak ada tindakan yang tersedia untuk grup ini.",
      },
      tools: {
        title: "Alat pelepasan",
        hint: "TestFlight, tangkapan layar, penandatanganan kode, dan banyak lagi",
      },
    },
  },
  it: {
    toolkit: {
      targets: {
        mobile: "Mobile",
        desktop: "Desktop",
        web: "Rete",
        custom: "Personalizzato",
        local: "Locale",
      },
      tracks: {
        internal: "Interno",
        alpha: "Alfa",
        beta: "Beta",
        production: "Produzione",
      },
      releaseStatuses: {
        draft: "Bozza",
        completed: "Completato",
        halted: "Fermato",
        inProgress: "In corso",
      },
      statusWords: {
        draft: "Bozza",
        completed: "Completato",
        halted: "fermato",
        inProgress: "In corso",
      },
      groups: {
        upload: {
          label: "Caricamento",
          description: "Invia una build allo store per l'elaborazione.",
        },
        testFlight: {
          label: "TestFlight",
          description: "Distribuisci una build ai tuoi TestFlight tester.",
        },
        qualityChecks: {
          label: "Controlli di qualità",
          description:
            "Convalida metadati e credenziali prima della spedizione.",
        },
        codeSigning: {
          label: "Firma del codice",
          description:
            "Gestisci i certificati e i profili necessari per una build.",
        },
        screenshots: {
          label: "Schermate",
          description:
            "Cattura e prepara screenshot per App Store e altre destinazioni.",
        },
        versioning: {
          label: "Controllo delle versioni",
          description:
            "Leggi i numeri di build del negozio già utilizzati da questo progetto.",
        },
      },
      actions: {
        android_supply: {
          label: "Carica su Google Play",
          hint: "Carica la build su una traccia di riproduzione con lo stato di rilascio scelto.",
        },
        ios_deliver: {
          label: "Carica su App Store Connetti",
          hint: "Carica il file .ipa con metadati e screenshot, inviandolo facoltativamente per la revisione.",
        },
        ios_pilot: {
          label: "Distribuisci a TestFlight",
          hint: "Carica la build su TestFlight. I gruppi distribuiscono a tester esterni e possono inviare la revisione dell'app beta.",
        },
        ios_latest_testflight_build_number: {
          label: "Leggi l'ultima TestFlight build",
          hint: "Legge il numero di build TestFlight più recente dell'app.",
        },
        ios_precheck: {
          label: "Esegui il controllo preliminare",
          hint: "Controlla i metadati App Store prima dell'invio.",
        },
        android_validate_credentials: {
          label: "Convalida le credenziali di gioco",
          hint: "Controlla l'account del servizio Play JSON prima di un caricamento.",
        },
        ios_match: {
          label: "Sincronizza la firma del codice",
          hint: "Sincronizza certificati e profili di provisioning dal tuo repository di firma.",
        },
        ios_sigh: {
          label: "Ottieni il profilo di provisioning",
          hint: "Crea o scarica il profilo di provisioning dell'app.",
        },
        ios_cert: {
          label: "Ottieni il certificato di firma",
          hint: "Crea o scarica il certificato di firma dell'app.",
        },
        ios_pem: {
          label: "Ottieni il certificato push",
          hint: "Crea o rinnova il certificato di notifica push.",
        },
        ios_snapshot: {
          label: "Cattura iOS screenshot",
          hint: "Esegue i test dell'interfaccia utente del progetto e acquisisce screenshot localizzati.",
        },
        android_screengrab: {
          label: "Cattura Android screenshot",
          hint: "Esegue i test della strumentazione del progetto e acquisisce screenshot.",
        },
        screenshots_frame: {
          label: "Schermate di cornici",
          hint: "Aggiunge cornici del dispositivo attorno agli screenshot catturati.",
        },
        android_track_version_codes: {
          label: "Leggi i codici delle versioni dei brani Play",
          hint: "Legge i codici di versione già utilizzati su una traccia Play.",
        },
      },
      parameters: {
        submitForReview: {
          label: "Invia per la revisione",
          hint: "Invia la build alla revisione dell'app dopo il caricamento.",
        },
        automaticRelease: {
          label: "Rilascia automaticamente",
          hint: "Rilascia una volta che il negozio lo approva.",
        },
        phasedRelease: {
          label: "Rilascio graduale",
          hint: "Si estende in sette giorni.",
        },
        uploadMetadata: {
          label: "Carica metadati",
        },
        uploadScreenshots: {
          label: "Carica screenshot",
        },
        changelog: {
          label: "Registro delle modifiche",
        },
        locales: {
          label: "Locali",
          hint: "Separati da virgole, ad es. en-USA, fr-FR.",
        },
        devices: {
          label: "Dispositivi",
          hint: "Nomi dei dispositivi separati da virgole.",
        },
        testers: {
          label: "Tester",
          hint: "Indirizzi email separati da virgole.",
        },
        groups: {
          label: "Gruppi di test esterni",
          hint: "Gruppi TestFlight esistenti separati da virgole. Questo viene distribuito esternamente e può inviare la revisione dell'app beta. Aggiungi le note su Cosa testare nel registro delle modifiche e completa le informazioni sulla revisione in App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "Un'opzione supera la lunghezza o il numero di valori supportati. Modifica le opzioni prima di eseguire.",
        localeCodes:
          "Utilizza codici locali come en-US, fr-FR o es-419, separati da virgole.",
        simulatorNames:
          "Inserisci il nome di ciascun simulatore su una riga, separato da virgole.",
        whatToTest:
          "Aggiunte le note Cosa testare nel registro delle modifiche prima della distribuzione a gruppi esterni TestFlight.",
        metadataChangelog:
          "Quando carichi i metadati del progetto, inserisci le note di rilascio nei relativi file release_notes.txt e lascia il registro delle modifiche vuoto.",
        projectLane:
          "Questo progetto contiene un Fastfile o un Pluginfile. Spostalo fuori dal progetto prima di eseguire gli strumenti selezionati da Amble.",
        fastlaneMissing:
          "Fastlane non è disponibile su questo computer. Torna alla configurazione di pubblicazione per installarlo, quindi controlla di nuovo.",
        hostRejected:
          "L'host non ha potuto accettare queste opzioni. Controlla le opzioni e aggiorna Amble su entrambi i dispositivi.",
        iosSnapshot:
          "La cattura iOS non è terminata. Controlla Xcode, lo schema di test dell'interfaccia utente condiviso, SnapshotHelper e Snapfile sul Mac, quindi controlla di nuovo.",
        androidScreengrab:
          "La cattura Android non è terminata. Controlla l'emulatore o il dispositivo, esegui il debug e testa gli APK e Screengrabfile sul computer, quindi controlla di nuovo.",
        frame:
          "L'inquadratura non è terminata. Controlla ImageMagick, le immagini catturate e i fotogrammi del dispositivo sul computer, quindi controlla di nuovo.",
        check:
          "Il controllo non è terminato. Controlla la chiave del negozio salvata e le autorizzazioni dell'account sul computer, quindi controlla di nuovo.",
        signingTool:
          "Lo strumento di firma non è stato completato. Controlla l'account di firma, i certificati e il repository sul computer, quindi ricontrolla.",
        upload:
          "Il caricamento non è terminato. Controllare la build firmata e archiviare le autorizzazioni sul computer prima di eseguirlo nuovamente.",
        unconfirmedRun:
          "Una corsa precedente non è stata confermata. Controlla il negozio o il computer prima di eseguirlo nuovamente.",
        connectionChanged:
          "La connessione è cambiata durante questa corsa. Controlla il negozio o il computer prima di eseguirlo nuovamente.",
        responseLost:
          "La risposta è andata perduta. Questo strumento potrebbe essere ancora in esecuzione. Controlla il negozio o il computer prima di eseguirlo nuovamente.",
        toolFinished: "Lo strumento è finito.",
        setupUnavailable:
          "Alcune informazioni di configurazione non sono disponibili da questo computer. Le righe iniziali esistenti mostrano l'ultimo controllo. Controllare la connessione e le versioni Amble, quindi controllare di nuovo.",
        scaffoldFailed:
          "Impossibile creare questo antipasto. Controllare l'accesso in scrittura al progetto sul computer.",
        scaffoldWritten:
          "Avviatore creato. Completare la configurazione del test prima dell'acquisizione.",
        scaffoldRefused:
          "Il file è stato conservato. Controlla se esiste già o manca ancora la configurazione nativa.",
        scaffoldLost:
          "La risposta è andata perduta. Verificare la presenza del file sul computer prima di crearlo nuovamente.",
        signingSaved: "Salvato su questo computer.",
        signingFailed:
          "Impossibile salvare la credenziale. Controllane il formato e l'accesso in scrittura al progetto.",
        signingUnconfirmed:
          "Impossibile confermare il salvataggio. Controlla la connessione e riprova.",
        needMacSigning:
          "I certificati di firma sono installati nel portachiavi macOS. Connettiti a un Mac, quindi controlla di nuovo.",
        needPlayKey:
          "Collegare la chiave dell'account di servizio Google Play in Configurazione, quindi controllare di nuovo.",
        needAppStoreKey:
          "Collegare la chiave App Store Collegare API in Configurazione, quindi controllare di nuovo.",
        needSigningRepo:
          "Salvare un repository di certificati in Firma codice, quindi ricontrollare.",
        needMatchPassword:
          "Salva la password di corrispondenza in Firma codice, quindi ricontrolla.",
        needIdentity:
          "Questo progetto non ha ancora un identificatore di bundle o un nome di pacchetto. Aggiungilo in Configurazione, quindi controlla di nuovo.",
        needIdentityNextStep:
          "Aggiungilo in Configurazione, quindi controlla di nuovo.",
        needNewerClient:
          "Strumenti di rilascio aperti in un client Amble aggiornato per verificare l'identità dell'app di questo progetto.",
        needAndroidBundle:
          "Nessun pacchetto Android firmato è ancora presente in questo progetto. Costruiscilo in Pubblica, quindi eseguilo.",
        needIosArtifact:
          "Nessun file .ipa firmato è ancora presente in questo progetto. Costruiscilo in Pubblica, quindi eseguilo.",
        needCapturesForFraming:
          "Cattura prima gli screenshot, quindi inquadra l'output per il negozio selezionato.",
        needFramingOutput:
          "Cattura prima gli screenshot. L'inquadratura legge fastlane/screenshot per iOS o fastlane/metadati/android per Android.",
        needMacForCapture:
          "L'acquisizione iOS richiede un Mac con Xcode. Connettiti a un Mac, quindi controlla di nuovo.",
        needIosProject:
          "Genera prima il progetto nativo iOS sul tuo Mac, quindi aggiungi una destinazione di test dell'interfaccia utente in Xcode.",
        needSnapfile:
          "Crea e modifica lo Snapfile in Prepara screenshot, quindi ricontrolla.",
        needAndroidProject:
          "Genera prima il progetto nativo Android (npx expo prebuild --platform android per un progetto Expo). Questo non viene caricato in un negozio.",
        needScreengrabfile:
          "Crea e modifica il file Screengrab in Prepara screenshot, quindi crea l'app di debug e testa gli APK.",
        needImageMagick:
          "Installa ImageMagick su questo computer, quindi controlla di nuovo. Fastlane scarica i frame del dispositivo alla prima esecuzione.",
        needXcode:
          "Installa Xcode e seleziona i suoi strumenti da riga di comando sul Mac, quindi ricontrolla.",
        needAndroidDevice:
          "Avvia un emulatore Android o connetti e autorizza un dispositivo, quindi controlla di nuovo.",
        needAppleSession:
          "I certificati push richiedono una sessione ID Apple su questo computer. I tasti App Store Connetti API non possono autorizzare pem; accedi prima con Fastlane sull'host.",
        needProjectForUiTest:
          "Genera il progetto nativo iOS prima di creare un test dell'interfaccia utente. Quindi aggiungilo a uno schema di test dell'interfaccia utente Xcode condiviso.",
        needProjectForInstrumentation:
          "Generare il progetto nativo Android prima di creare un test di strumentazione.",
        consentSaved:
          "Pubblica può leggere la configurazione di questo progetto.",
        consentStale:
          "La configurazione è cambiata dopo averla esaminata. Leggilo di nuovo.",
      },
      common: {
        upload: "Caricamento",
        back: "Indietro",
        cancel: "Annulla",
        tryAgain: "Riprova",
        checkAgain: "Ricontrolla",
        running: "Corsa...",
        run: "Esegui",
        ready: "Pronto",
        connectTitle: "Connettiti per pubblicare",
        connectBody:
          "Connetti quest'area di lavoro al tuo computer, quindi riapri Pubblica.",
        requestFailed:
          "The computer couldn't complete this request. Controlla la sua connessione e il tuo accesso alla pubblicazione, quindi riprova.",
        recheck: "I checked the destination — re-check",
        listAnd: "E",
        loadingDestinations: "Caricamento destinazioni...",
        reviewAnotherRelease: "Rivedi un'altra versione",
        checkBeforeRetry: "Check destination before retrying",
        publishingFailed: "Pubblicazione non riuscita",
      },
      irreversible: {
        androidSupply:
          "Questo pubblica il pacchetto Android sulla traccia {{track}} con lo stato {{status}}. Non è possibile annullarlo.",
        iosPilot:
          "Questo carica e distribuisce la build a gruppi esterni TestFlight, può inviarla ad Apple per la revisione dell'app beta e può avvisare i tester. Completa le informazioni sulla revisione della beta in App Store Connettiti prima di confermare.",
        generic: "Questa azione non può essere annullata.",
        confirmTitle: "Conferma {{label}}",
        confirmUpload: "Conferma caricamento",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "WindowsPC",
          linux: "Linuxcomputer",
          other: "computer",
        },
        signingSign: "Firma e autentica",
        signingSkip: "Salta la firma (test)",
        destUpload: "Costruisci e carica",
        destLocal: "Solo installatori",
        buildFor: "Costruisci per",
        signing: "Firma",
        unsignedBadge: "Non firmato",
        unsignedNote: "These installers are not signed or notarized.",
        destination: "Destinazione",
        uploadsTo: "Caricamenti su {{provider}}.",
        noPublishDestination:
          "Questo progetto non dichiara alcuna destinazione di pubblicazione. Aggiungine uno alla sua configurazione di costruzione di elettroni o crea solo installatori.",
        genericServer: "Server generico",
        completedTitle: "Desktop release completed",
        installers: "Installatori",
        installersIn: "Gli installatori sono in {{dir}}.",
        outputFolder: "the project's output folder",
        checkDestination:
          "Controlla la destinazione configurata dal tuo progetto per la versione caricata.",
        ackUpload:
          "Capisco che questo crea programmi di installazione e li carica nella destinazione configurata.",
        ackLocalUnsigned:
          "Comprendo che questi programmi di installazione non sono firmati e vengono utilizzati solo per i test su questo computer.",
        ackLocalNoCredentials:
          "Comprendo che questo computer non ha credenziali di firma, quindi la build potrebbe non essere firmata o non riuscire.",
        ackLocal:
          "Capisco che questo crea programmi di installazione su questo computer senza caricarli.",
        ackUploadUnsigned:
          "Capisco che questo carica programmi di installazione non firmati nella destinazione configurata.",
        ackUploadNoCredentials:
          "Capisco che questo computer non ha credenziali di firma; la build potrebbe non essere firmata o non riuscire e verrà caricata nella destinazione configurata.",
        effectBasic: "Build desktop installers on this computer",
        effectTitle: "Build {{targets}} installers on this {{host}}",
        desktopWord: "Desktop",
        effectLocal: "No upload destination selected.",
        effectLocalDir: "Installers are written to {{dir}}.",
        effectUpload: "Uploads the installers to {{destination}}.",
        projectDestination: "the destination configured by your project",
        cardTitle: "Versione desktop",
        cardHintConfig:
          "Crea programmi di installazione con {{path}}, quindi li carica nella destinazione configurata.",
        cardHint:
          "Crea programmi di installazione, quindi li carica nella destinazione configurata.",
        unsignedTesting:
          "Questi programmi di installazione non sono firmati e vengono utilizzati solo a scopo di test.",
        resultUnknown:
          "Il risultato è sconosciuto. La compilazione o il caricamento potrebbero essere ancora in esecuzione. Controllare la destinazione configurata prima di riprovare.",
        buildInstallers: "Costruisci installatori",
        publishRelease: "Pubblica la versione desktop",
        buildingInstallers: "Installatori edili...",
        buildingUploading: "Creazione e caricamento...",
        inspectErrorTitle:
          "Impossibile verificare la configurazione del desktop",
        checking: "Controllo della configurazione del desktop...",
        notConfigured: "La versione desktop non è configurata",
      },
      scripts: {
        custom: {
          empty: "Non pubblicare script",
          setup:
            "Questo progetto non ne dichiara nessuno. Aggiungili in amble.publish.json o package.json.",
          completed: "Comando di pubblicazione completato",
          result:
            "Controlla la destinazione di pubblicazione configurata dal tuo progetto per il risultato.",
          again: "Rivedi un'altra versione",
          failed: "Pubblicazione non riuscita",
        },
        desktop: {
          empty: "Nessun comando sul desktop",
          setup:
            "Dichiara gli script di compilazione e rilascio in amble.publish.json e seleziona i relativi ID in desktop.scripts.",
          completed: "Comando desktop completato",
          result:
            "Controlla la cartella di output o la destinazione di rilascio configurata dal tuo progetto per il risultato.",
          again: "Rivedi un altro comando",
          failed: "Il comando del desktop non è riuscito",
        },
        runScript: "Esegui {{label}}",
        scriptFallback: "sceneggiatura",
        reading: "Lettura degli script di pubblicazione...",
        inspectErrorTitle:
          "Impossibile leggere gli script di pubblicazione del progetto",
        desktopHeading: "Creazione e rilascio del desktop",
        desktopHint:
          "Esegui un comando dichiarato da questo progetto su questo computer. La sua configurazione determina l'origine, gli obiettivi di compilazione, la firma e la destinazione.",
        commands: "Comandi di progetto",
        ack: "Capisco che questo esegue il comando di rilascio del progetto su questo computer.",
        unknown:
          "Il risultato di un comando è sconosciuto. Controlla questo computer o la sua destinazione di rilascio prima di eseguire un altro comando.",
      },
      results: {
        finished: "Terminato",
        failed: "non riuscito",
        unknown: "Risultato sconosciuto",
        diagnostic: "Diagnostica: {{code}}",
        awaiting: "Ancora in attesa di una risposta",
      },
      action: {
        openSetup: "Apri Configurazione",
        checkAgain: "Ricontrolla",
        waiting: "Attendi il completamento dello strumento in esecuzione",
        blocked:
          "Questa build non può impostare un'opzione necessaria per questa azione. Aggiorna Amble per eseguirlo.",
        runningLabel: "{{label}} è in esecuzione",
        notReady: "Non pronto",
        track: "Traccia",
        releaseStatus: "Stato del rilascio",
        hideOptions: "Nascondi opzioni",
        options: "Opzioni",
        optionsSet: "Opzioni ({{count}} impostato)",
      },
      scaffold: {
        presentAt: "Presente a {{path}}",
        starterFor: "Antipasto per {{path}}",
        present: "Presente",
        preview: "Anteprima",
        updateAmble:
          "Aggiorna Amble su questo computer per visualizzare in anteprima e creare questo antipasto in modo sicuro.",
        createTitle: "Crea {{path}}",
        previewHint:
          "Rivedi lo starter completo di seguito. Amble conserva i file esistenti. Questo crea un antipasto; terminare la configurazione di prova prima dell'acquisizione.",
        createFile: "Crea file",
      },
      signing: {
        title: "Credenziali di firma del codice",
        stored:
          "Memorizzato solo su questo computer in .amble/store/. Mai caricato su Amble.",
        repoJson: "Certificates repository JSON",
        saveRepo: "Salva archivio",
        matchPassword: "Corrispondenza password",
        savePassword: "Salva password",
      },
      page: {
        disconnected:
          "Not connected to this computer. Tools return when the connection does.",
        intro:
          "Rilascia strumenti per l'area di lavoro corrente sul computer selezionato. L'installazione, l'acquisizione e l'inquadratura non caricano una liberatoria.",
        checkingSetup: "Controllo della configurazione...",
        checkSetup: "Controlla di nuovo la configurazione",
        groupsLabel: "Rilascia gruppi di strumenti",
        testflightNote:
          "Gestisci gli inviti email ai tester in App Store Connect. I gruppi esterni richiedono le note Cosa testare nel registro delle modifiche e la conferma prima della distribuzione.",
        noActions: "No actions are available for this group.",
      },
      tools: {
        title: "Strumenti di rilascio",
        hint: "TestFlight, screenshots, code signing, and more",
      },
    },
  },
  pl: {
    toolkit: {
      targets: {
        mobile: "Przenośny",
        desktop: "Komputer",
        web: "Sieć",
        custom: "Własny",
        local: "Lokalnie",
      },
      tracks: {
        internal: "Wewnętrzny",
        alpha: "Alfa",
        beta: "Beta",
        production: "Produkcja",
      },
      releaseStatuses: {
        draft: "Wersja robocza",
        completed: "Ukończone",
        halted: "Zatrzymany",
        inProgress: "W toku",
      },
      statusWords: {
        draft: "Wersja robocza",
        completed: "Ukończone",
        halted: "zatrzymany",
        inProgress: "W toku",
      },
      groups: {
        upload: {
          label: "Wgrywać",
          description: "Wyślij kompilację do sklepu w celu przetworzenia.",
        },
        testFlight: {
          label: "TestFlight",
          description: "Roześlij kompilację swoim TestFlight testerom.",
        },
        qualityChecks: {
          label: "Kontrole jakości",
          description:
            "Przed wysyłką zweryfikuj metadane i dane uwierzytelniające.",
        },
        codeSigning: {
          label: "Podpisywanie kodu",
          description:
            "Zarządzaj certyfikatami i profilami potrzebnymi do kompilacji.",
        },
        screenshots: {
          label: "Zrzuty ekranu",
          description:
            "Przechwytuj i przygotuj zrzuty ekranu dla App Store i innych miejsc docelowych.",
        },
        versioning: {
          label: "Wersjonowanie",
          description:
            "Przeczytaj numery kompilacji sklepu, z których korzysta już ten projekt.",
        },
      },
      actions: {
        android_supply: {
          label: "Prześlij do Google Play",
          hint: "Przesyła kompilację do ścieżki Play z wybranym stanem wydania.",
        },
        ios_deliver: {
          label: "Prześlij do App Store Połącz",
          hint: "Przesyła plik .ipa z metadanymi i zrzutami ekranu, opcjonalnie przesyłając go do sprawdzenia.",
        },
        ios_pilot: {
          label: "Roześlij do TestFlight",
          hint: "Przesyła kompilację do TestFlight. Grupy rozpowszechniają je wśród zewnętrznych testerów i mogą przesyłać recenzje aplikacji Beta.",
        },
        ios_latest_testflight_build_number: {
          label: "Przeczytaj najnowszą kompilację TestFlight.",
          hint: "Odczytuje najnowszy TestFlight numer kompilacji aplikacji.",
        },
        ios_precheck: {
          label: "Uruchom kontrolę wstępną",
          hint: "Sprawdza App Store metadane przed przesłaniem.",
        },
        android_validate_credentials: {
          label: "Sprawdź dane logowania do Play",
          hint: "Sprawdza konto usługi Play JSON przed przesłaniem.",
        },
        ios_match: {
          label: "Synchronizuj podpisywanie kodu",
          hint: "Synchronizuje certyfikaty i profile udostępniania z repozytorium podpisów.",
        },
        ios_sigh: {
          label: "Pobierz profil udostępniania",
          hint: "Tworzy lub pobiera profil informacyjny aplikacji.",
        },
        ios_cert: {
          label: "Zdobądź certyfikat podpisu",
          hint: "Tworzy lub pobiera certyfikat podpisywania aplikacji.",
        },
        ios_pem: {
          label: "Uzyskaj certyfikat push",
          hint: "Tworzy lub odnawia certyfikat powiadomienia push.",
        },
        ios_snapshot: {
          label: "Przechwytuj iOS zrzuty ekranu",
          hint: "Uruchamia testy interfejsu użytkownika projektu i przechwytuje zlokalizowane zrzuty ekranu.",
        },
        android_screengrab: {
          label: "Zrób Android zrzuty ekranu",
          hint: "Uruchamia testy oprzyrządowania projektu i przechwytuje zrzuty ekranu.",
        },
        screenshots_frame: {
          label: "Kadruj zrzuty ekranu",
          hint: "Dodaje ramki urządzeń wokół przechwyconych zrzutów ekranu.",
        },
        android_track_version_codes: {
          label: "Przeczytaj kody wersji utworów Play",
          hint: "Odczytuje kody wersji już używane na ścieżce Play.",
        },
      },
      parameters: {
        submitForReview: {
          label: "Prześlij do sprawdzenia",
          hint: "Po przesłaniu wysyła kompilację do przeglądu aplikacji.",
        },
        automaticRelease: {
          label: "Zwolnij automatycznie",
          hint: "Udostępnia po zatwierdzeniu przez sklep.",
        },
        phasedRelease: {
          label: "Wydanie etapowe",
          hint: "Trwa siedem dni.",
        },
        uploadMetadata: {
          label: "Prześlij metadane",
        },
        uploadScreenshots: {
          label: "Prześlij zrzuty ekranu",
        },
        changelog: {
          label: "Dziennik zmian",
        },
        locales: {
          label: "Lokalizacje",
          hint: "Oddzielone przecinkami, np. en-US, fr-FR.",
        },
        devices: {
          label: "Urządzenia",
          hint: "Nazwy urządzeń oddzielonych przecinkami.",
        },
        testers: {
          label: "Testery",
          hint: "Adresy e-mail rozdzielone przecinkami.",
        },
        groups: {
          label: "Zewnętrzne grupy testujące",
          hint: "Istniejące grupy TestFlight oddzielone przecinkami. To rozpowszechnia się na zewnątrz i może przesłać recenzję aplikacji Beta. Dodaj notatki „Co przetestować” w dzienniku zmian i zakończ przeglądanie informacji w App Store Connect.",
        },
      },
      messages: {
        optionsTooLong:
          "Opcja przekracza obsługiwaną długość lub liczbę wartości. Edytuj opcje przed uruchomieniem.",
        localeCodes:
          "Użyj kodów regionalnych, takich jak en-US, fr-FR lub es-419, oddzielając je przecinkami.",
        simulatorNames:
          "Wprowadź nazwę każdego symulatora w jednym wierszu, oddzielając je przecinkami.",
        whatToTest:
          "Dodaj notatki „Co przetestować” w dzienniku zmian przed rozesłaniem do zewnętrznych TestFlight grup.",
        metadataChangelog:
          "Przesyłając metadane projektu, umieść informacje o wersji w plikach release_notes.txt i pozostaw dziennik zmian pusty.",
        projectLane:
          "Ten projekt zawiera plik Fastfile lub Pluginfile. Usuń go z projektu przed uruchomieniem wybranych narzędzi Amble.",
        fastlaneMissing:
          "Fastlane jest niedostępny na tym komputerze. Wróć do konfiguracji publikowania, aby ją zainstalować, a następnie sprawdź ponownie.",
        hostRejected:
          "Gospodarz nie mógł zaakceptować tych opcji. Sprawdź opcje i zaktualizuj Amble na obu urządzeniach.",
        iosSnapshot:
          "iOS przechwytywanie nie zostało zakończone. Sprawdź Xcode, wspólny schemat testu interfejsu użytkownika, SnapshotHelper i Snapfile na komputerze Mac, a następnie sprawdź ponownie.",
        androidScreengrab:
          "Android przechwytywanie nie zostało zakończone. Sprawdź emulator lub urządzenie, debuguj i przetestuj pliki APK oraz plik Screengrabfile na komputerze, a następnie sprawdź ponownie.",
        frame:
          "Kadrowanie nie zostało ukończone. Sprawdź ImageMagick, przechwycone obrazy i ramki urządzenia na komputerze, a następnie sprawdź ponownie.",
        check:
          "Kontrola nie została zakończona. Sprawdź zapisany klucz sklepu i uprawnienia konta na komputerze, a następnie sprawdź ponownie.",
        signingTool:
          "Narzędzie do podpisywania nie zostało zakończone. Sprawdź konto podpisujące, certyfikaty i repozytorium na komputerze, a następnie sprawdź ponownie.",
        upload:
          "Przesyłanie nie zostało zakończone. Przed ponownym uruchomieniem sprawdź podpisane uprawnienia do kompilacji i przechowywania na komputerze.",
        unconfirmedRun:
          "Poprzedni bieg nie został potwierdzony. Sprawdź sklep lub komputer przed ponownym uruchomieniem.",
        connectionChanged:
          "Połączenie zostało zmienione podczas tego uruchomienia. Sprawdź sklep lub komputer przed ponownym uruchomieniem.",
        responseLost:
          "Odpowiedź została utracona. To narzędzie może nadal działać. Sprawdź sklep lub komputer przed ponownym uruchomieniem.",
        toolFinished: "Narzędzie gotowe.",
        setupUnavailable:
          "Niektóre informacje konfiguracyjne są niedostępne na tym komputerze. Istniejące rzędy początkowe pokazują ostatnią kontrolę. Sprawdź połączenie i wersje Amble, a następnie sprawdź ponownie.",
        scaffoldFailed:
          "Nie można utworzyć tego startera. Sprawdź dostęp do zapisu projektu na komputerze.",
        scaffoldWritten:
          "Rozrusznik stworzony. Zakończ konfigurację testową przed przechwytywaniem.",
        scaffoldRefused:
          "Plik został zachowany. Sprawdź, czy już istnieje, czy nadal brakuje konfiguracji natywnej.",
        scaffoldLost:
          "Odpowiedź została utracona. Przed ponownym utworzeniem sprawdź, czy plik jest na komputerze.",
        signingSaved: "Zapisano na tym komputerze.",
        signingFailed:
          "Nie można zapisać danych logowania. Sprawdź jego format i uprawnienia do zapisu projektu.",
        signingUnconfirmed:
          "Nie udało się potwierdzić zapisu. Sprawdź połączenie i spróbuj ponownie.",
        needMacSigning:
          "Certyfikaty podpisywania są instalowane w pęku kluczy macOS. Połącz się z komputerem Mac i sprawdź ponownie.",
        needPlayKey:
          "Podłącz klucz konta serwisowego Google Play w Instalatorze, a następnie sprawdź ponownie.",
        needAppStoreKey:
          "Podłącz klawisz App Store Połącz API w Instalatorze, a następnie sprawdź ponownie.",
        needSigningRepo:
          "Zapisz repozytorium certyfikatów w obszarze Podpisywanie kodu, a następnie sprawdź ponownie.",
        needMatchPassword:
          "Zapisz pasujące hasło w obszarze Podpisywanie kodu, a następnie sprawdź ponownie.",
        needIdentity:
          "Ten projekt nie ma jeszcze identyfikatora ani nazwy pakietu. Dodaj go w Instalatorze, a następnie sprawdź ponownie.",
        needIdentityNextStep:
          "Dodaj go w Instalatorze, a następnie sprawdź ponownie.",
        needNewerClient:
          "Narzędzia Open Release w zaktualizowanym kliencie Amble, aby sprawdzić tożsamość aplikacji tego projektu.",
        needAndroidBundle:
          "W tym projekcie nie ma jeszcze podpisanego pakietu Android. Zbuduj go w Publish, a następnie uruchom to.",
        needIosArtifact:
          "W tym projekcie nie ma jeszcze podpisanego pliku .ipa. Zbuduj go w Publish, a następnie uruchom to.",
        needCapturesForFraming:
          "Najpierw wykonaj zrzuty ekranu, a następnie wykadruj dane wyjściowe dla wybranego sklepu.",
        needFramingOutput:
          "Najpierw wykonaj zrzuty ekranu. Ramkowanie odczytuje Fastlane/zrzuty ekranu dla iOS lub Fastlane/metadane/Android dla Android.",
        needMacForCapture:
          "iOS przechwytywanie wymaga komputera Mac z Xcode. Połącz się z komputerem Mac i sprawdź ponownie.",
        needIosProject:
          "Najpierw wygeneruj natywny projekt iOS na komputerze Mac, a następnie dodaj cel testu interfejsu użytkownika w Xcode.",
        needSnapfile:
          "Utwórz i edytuj plik Snapfile w obszarze Przygotuj zrzuty ekranu, a następnie sprawdź ponownie.",
        needAndroidProject:
          "Najpierw wygeneruj natywny projekt Android (npx prebuild expo --platform Android dla projektu Expo). To nie jest przesyłane do sklepu.",
        needScreengrabfile:
          "Utwórz i edytuj plik Screengrab w sekcji Przygotuj zrzuty ekranu, a następnie utwórz aplikację do debugowania i przetestuj pliki APK.",
        needImageMagick:
          "Zainstaluj ImageMagick na tym komputerze, a następnie sprawdź ponownie. Fastlane pobiera ramki urządzeń przy pierwszym uruchomieniu.",
        needXcode:
          "Zainstaluj Xcode i wybierz jego narzędzia wiersza poleceń na komputerze Mac, a następnie sprawdź ponownie.",
        needAndroidDevice:
          "Uruchom emulator Android lub podłącz i autoryzuj urządzenie, a następnie sprawdź ponownie.",
        needAppleSession:
          "Certyfikaty Push wymagają sesji Apple ID na tym komputerze. App Store Klucze Connect API nie mogą autoryzować pem; najpierw zaloguj się w Fastlane na hoście.",
        needProjectForUiTest:
          "Wygeneruj natywny projekt iOS przed utworzeniem testu interfejsu użytkownika. Następnie dodaj go do udostępnionego schematu testu interfejsu użytkownika Xcode.",
        needProjectForInstrumentation:
          "Wygeneruj natywny projekt Android przed utworzeniem testu oprzyrządowania.",
        consentSaved: "Publish może odczytać konfigurację tego projektu.",
        consentStale:
          "Konfiguracja została zmieniona po jej sprawdzeniu. Przeczytaj to jeszcze raz.",
      },
      common: {
        upload: "Wgrywać",
        back: "Wstecz",
        cancel: "Anuluj",
        tryAgain: "Spróbuj ponownie",
        checkAgain: "Sprawdź ponownie",
        running: "Działanie...",
        run: "Uruchom",
        ready: "W gotowości",
        connectTitle: "Połącz się, aby opublikować",
        connectBody:
          "Podłącz ten obszar roboczy do komputera, a następnie ponownie otwórz Publikuj.",
        requestFailed:
          "Komputer nie mógł wykonać tego żądania. Sprawdź połączenie i dostęp do publikowania, a następnie spróbuj ponownie.",
        recheck: "Sprawdziłem miejsce docelowe – sprawdź ponownie",
        listAnd: "I",
        loadingDestinations: "Ładowanie miejsc docelowych...",
        reviewAnotherRelease: "Przejrzyj inną wersję",
        checkBeforeRetry: "Sprawdź miejsce docelowe przed ponowną próbą",
        publishingFailed: "Publikowanie nie powiodło się",
      },
      irreversible: {
        androidSupply:
          "Spowoduje to opublikowanie pakietu Android na ścieżce {{track}} ze statusem {{status}}. Nie można tego cofnąć.",
        iosPilot:
          "Spowoduje to przesłanie i dystrybucję kompilacji do zewnętrznych TestFlight grup, może wysłać ją do Apple w celu sprawdzenia aplikacji Beta i może powiadomić testerów. Przed potwierdzeniem uzupełnij informacje dotyczące recenzji wersji beta w App Store Połącz.",
        generic: "Tej akcji nie można cofnąć.",
        confirmTitle: "Potwierdź {{label}}",
        confirmUpload: "Potwierdź przesłanie",
      },
      desktop: {
        hosts: {
          mac: "Prochowiec",
          win: "Windows szt",
          linux: "Linux komputer",
          other: "komputer",
        },
        signingSign: "Podpisz i potwierdź notarialnie",
        signingSkip: "Pomiń podpisywanie (testowanie)",
        destUpload: "Kompiluj i przesyłaj",
        destLocal: "Tylko instalatorzy",
        buildFor: "Buduj dla",
        signing: "Podpisywanie",
        unsignedBadge: "Niepodpisany",
        unsignedNote:
          "Instalatorzy ci nie są podpisani ani notarialnie potwierdzeni.",
        destination: "Miejsce docelowe",
        uploadsTo: "Przesyła do {{provider}}.",
        noPublishDestination:
          "W tym projekcie nie zadeklarowano miejsca docelowego publikacji. Dodaj go do konfiguracji konstruktora elektronów lub zbuduj tylko instalatory.",
        genericServer: "Serwer ogólny",
        completedTitle: "Wersja na komputery stacjonarne została ukończona",
        installers: "Instalatorzy",
        installersIn: "Instalatorzy są w {{dir}}.",
        outputFolder: "folder wyjściowy projektu",
        checkDestination:
          "Sprawdź miejsce docelowe skonfigurowane w Twoim projekcie dla przesłanej wersji.",
        ackUpload:
          "Rozumiem, że powoduje to utworzenie instalatorów i przesłanie ich do skonfigurowanego miejsca docelowego.",
        ackLocalUnsigned:
          "Rozumiem, że te instalatory są niepodpisane i przeznaczone wyłącznie do testowania na tym komputerze.",
        ackLocalNoCredentials:
          "Rozumiem, że ten komputer nie ma poświadczeń do podpisywania, więc kompilacja może być niepodpisana lub zakończyć się niepowodzeniem.",
        ackLocal:
          "Rozumiem, że powoduje to utworzenie instalatorów na tym komputerze bez ich przesyłania.",
        ackUploadUnsigned:
          "Rozumiem, że powoduje to przesłanie niepodpisanych instalatorów do skonfigurowanego miejsca docelowego.",
        ackUploadNoCredentials:
          "Rozumiem, że ten komputer nie ma poświadczeń do podpisywania; kompilacja może być niepodpisana lub zakończyć się niepowodzeniem i zostać przesłana do skonfigurowanego miejsca docelowego.",
        effectBasic: "Zbuduj instalatory pulpitu na tym komputerze",
        effectTitle: "Zbuduj {{targets}} instalatory na tym {{host}}",
        desktopWord: "Komputer",
        effectLocal: "Nie wybrano miejsca docelowego przesyłania.",
        effectLocalDir: "Instalatory są zapisywane w {{dir}}.",
        effectUpload: "Przesyła instalatory do {{destination}}.",
        projectDestination: "miejsce docelowe skonfigurowane w Twoim projekcie",
        cardTitle: "Wydanie na komputer stacjonarny",
        cardHintConfig:
          "Tworzy instalatory za pomocą {{path}}, a następnie przesyła je do skonfigurowanego miejsca docelowego.",
        cardHint:
          "Tworzy instalatory, a następnie przesyła je do skonfigurowanego miejsca docelowego.",
        unsignedTesting:
          "Te instalatory są niepodpisane i służą wyłącznie do testowania.",
        resultUnknown:
          "Wynik jest nieznany. Kompilacja lub przesyłanie może nadal działać. Przed ponowną próbą sprawdź skonfigurowane miejsce docelowe.",
        buildInstallers: "Zbuduj instalatory",
        publishRelease: "Opublikuj wersję na komputery stacjonarne",
        buildingInstallers: "Instalatorzy budynków...",
        buildingUploading: "Tworzenie i przesyłanie...",
        inspectErrorTitle: "Nie można sprawdzić konfiguracji pulpitu",
        checking: "Sprawdzanie konfiguracji pulpitu...",
        notConfigured:
          "Wersja na komputery stacjonarne nie jest skonfigurowana",
      },
      scripts: {
        custom: {
          empty: "Brak skryptów publikowania",
          setup:
            "Ten projekt nie deklaruje żadnego. Dodaj je w amble.publish.json lub package.json.",
          completed: "Polecenie publikowania zakończone",
          result:
            "Aby uzyskać wynik, sprawdź miejsce docelowe publikacji skonfigurowane w projekcie.",
          again: "Przejrzyj inną wersję",
          failed: "Publikowanie nie powiodło się",
        },
        desktop: {
          empty: "Brak poleceń na pulpicie",
          setup:
            "Zadeklaruj skrypty kompilacji i wydania w amble.publish.json i wybierz ich identyfikatory w desktop.scripts.",
          completed: "Polecenie pulpitu zakończone",
          result:
            "Aby uzyskać wynik, sprawdź folder wyjściowy lub miejsce docelowe wydania skonfigurowane w projekcie.",
          again: "Przejrzyj inne polecenie",
          failed: "Polecenie pulpitu nie powiodło się",
        },
        runScript: "Uruchom {{label}}",
        scriptFallback: "scenariusz",
        reading: "Czytanie skryptów publikowania...",
        inspectErrorTitle: "Nie można odczytać skryptów publikowania projektu",
        desktopHeading: "Kompilacja i wydanie komputerów stacjonarnych",
        desktopHint:
          "Uruchom polecenie zadeklarowane przez ten projekt na tym komputerze. Jego konfiguracja określa źródło, cele kompilacji, podpisywanie i miejsce docelowe.",
        commands: "Polecenia projektu",
        ack: "Rozumiem, że uruchamia to polecenie wydania projektu na tym komputerze.",
        unknown:
          "Wynik polecenia jest nieznany. Przed uruchomieniem innego polecenia sprawdź ten komputer lub miejsce docelowe jego wydania.",
      },
      results: {
        finished: "Zakończone",
        failed: "nie powiodło się",
        unknown: "Wynik nieznany",
        diagnostic: "Diagnostyka: {{code}}",
        awaiting: "Nadal czekam na odpowiedź",
      },
      action: {
        openSetup: "Otwórz Instalatora",
        checkAgain: "Sprawdź ponownie",
        waiting: "Poczekaj, aż działające narzędzie zakończy działanie",
        blocked:
          "W tej kompilacji nie można ustawić opcji wymaganej przez to działanie. Zaktualizuj Amble, aby go uruchomić.",
        runningLabel: "{{label}} działa",
        notReady: "Nie gotowy",
        track: "Ścieżka",
        releaseStatus: "Stan wydania",
        hideOptions: "Ukryj opcje",
        options: "Opcje",
        optionsSet: "Opcje ({{count}} ustawione)",
      },
      scaffold: {
        presentAt: "Obecny w {{path}}",
        starterFor: "Rozrusznik dla {{path}}",
        present: "Obecny",
        preview: "Zapowiedź",
        updateAmble:
          "Zaktualizuj Amble na tym komputerze, aby wyświetlić podgląd i bezpiecznie utworzyć ten starter.",
        createTitle: "Utwórz {{path}}",
        previewHint:
          "Przejrzyj pełny starter poniżej. Amble zachowuje istniejące pliki. Tworzy to starter; zakończ konfigurację testową przed przechwytywaniem.",
        createFile: "Utwórz plik",
      },
      signing: {
        title: "Poświadczenia podpisywania kodu",
        stored:
          "Przechowywane wyłącznie na tym komputerze w katalogu .amble/store/. Nigdy nie przesłano do Amble.",
        repoJson: "Repozytorium certyfikatów JSON",
        saveRepo: "Zapisz repozytorium",
        matchPassword: "Dopasuj hasło",
        savePassword: "Zapisz hasło",
      },
      page: {
        disconnected:
          "Brak połączenia z tym komputerem. Narzędzia powracają, gdy nastąpi połączenie.",
        intro:
          "Zwolnij narzędzia dla bieżącego obszaru roboczego na wybranym komputerze. Konfiguracja, przechwytywanie i kadrowanie nie przesyłają wersji.",
        checkingSetup: "Sprawdzam konfigurację...",
        checkSetup: "Sprawdź ponownie konfigurację",
        groupsLabel: "Zwolnij grupy narzędzi",
        testflightNote:
          "Zarządzaj zaproszeniami e-mailowymi dla testerów w App Store Connect. Grupy zewnętrzne wymagają notatek „Co przetestować” w dzienniku zmian i potwierdzenia przed dystrybucją.",
        noActions: "Dla tej grupy nie są dostępne żadne działania.",
      },
      tools: {
        title: "Zwolnij narzędzia",
        hint: "TestFlight, zrzuty ekranu, podpisywanie kodu i inne",
      },
    },
  },
  tr: {
    toolkit: {
      targets: {
        mobile: "Mobil",
        desktop: "Masaüstü",
        web: "ağ",
        custom: "Özel",
        local: "Yerel",
      },
      tracks: {
        internal: "Dahili",
        alpha: "Alfa",
        beta: "Beta",
        production: "Üretme",
      },
      releaseStatuses: {
        draft: "Taslak",
        completed: "Tamamlandı",
        halted: "Durduruldu",
        inProgress: "Sürüyor",
      },
      statusWords: {
        draft: "Taslak",
        completed: "Tamamlandı",
        halted: "durduruldu",
        inProgress: "Sürüyor",
      },
      groups: {
        upload: {
          label: "Yüklemek",
          description: "Bir yapıyı işlenmek üzere mağazaya gönderin.",
        },
        testFlight: {
          label: "TestFlight",
          description: "Bir yapıyı TestFlight test kullanıcılarınıza dağıtın.",
        },
        qualityChecks: {
          label: "Kalite kontrolleri",
          description:
            "Göndermeden önce meta verileri ve kimlik bilgilerini doğrulayın.",
        },
        codeSigning: {
          label: "Kod imzalama",
          description:
            "Bir yapının ihtiyaç duyduğu sertifikaları ve profilleri yönetin.",
        },
        screenshots: {
          label: "Ekran görüntüleri",
          description:
            "App Store ve diğer hedefler için ekran görüntüleri yakalayın ve hazırlayın.",
        },
        versioning: {
          label: "Sürüm oluşturma",
          description:
            "Bu projenin halihazırda kullandığı mağaza yapı numaralarını okuyun.",
        },
      },
      actions: {
        android_supply: {
          label: "Google Play'a yükle",
          hint: "Yapıyı seçilen sürüm durumuyla birlikte bir Play kanalına yükler.",
        },
        ios_deliver: {
          label: "App Store Bağlantısına Yükle",
          hint: ".ipa dosyasını meta veriler ve ekran görüntüleri ile birlikte yükler ve isteğe bağlı olarak incelemeye gönderir.",
        },
        ios_pilot: {
          label: "TestFlight'ya dağıt",
          hint: "Yapıyı TestFlight'ya yükler. Gruplar harici test uzmanlarına dağıtım yapar ve Beta Uygulama İncelemesi gönderebilir.",
        },
        ios_latest_testflight_build_number: {
          label: "En son TestFlight yapıyı okuyun",
          hint: "Uygulamanın en son TestFlight derleme numarasını okur.",
        },
        ios_precheck: {
          label: "Ön kontrolü çalıştır",
          hint: "Gönderimden önce App Store meta veriyi kontrol eder.",
        },
        android_validate_credentials: {
          label: "Play kimlik bilgilerini doğrula",
          hint: "Yüklemeden önce Play hizmet hesabını JSON kontrol eder.",
        },
        ios_match: {
          label: "Kod imzalamayı senkronize et",
          hint: "İmza deponuzdaki sertifikaları ve ön hazırlık profillerini senkronize eder.",
        },
        ios_sigh: {
          label: "Temel hazırlık profilini alın",
          hint: "Uygulamanın temel hazırlık profilini oluşturur veya indirir.",
        },
        ios_cert: {
          label: "İmza sertifikası alın",
          hint: "Uygulamanın imzalama sertifikasını oluşturur veya indirir.",
        },
        ios_pem: {
          label: "Push sertifikası alın",
          hint: "Anlık bildirim sertifikasını oluşturur veya yeniler.",
        },
        ios_snapshot: {
          label: "iOS ekran görüntüsü yakala",
          hint: "Projenin kullanıcı arayüzü testlerini çalıştırır ve yerelleştirilmiş ekran görüntülerini yakalar.",
        },
        android_screengrab: {
          label: "Android ekran görüntüsü yakala",
          hint: "Projenin enstrümantasyon testlerini çalıştırır ve ekran görüntülerini yakalar.",
        },
        screenshots_frame: {
          label: "Ekran görüntülerini çerçeveleyin",
          hint: "Yakalanan ekran görüntülerinin çevresine cihaz çerçeveleri ekler.",
        },
        android_track_version_codes: {
          label: "Parçayı çal sürüm kodlarını okuyun",
          hint: "Bir Çalma parçasında halihazırda kullanılan sürüm kodlarını okur.",
        },
      },
      parameters: {
        submitForReview: {
          label: "İnceleme için gönder",
          hint: "Yüklemeden sonra derlemeyi Uygulama İncelemesine gönderir.",
        },
        automaticRelease: {
          label: "Otomatik olarak serbest bırak",
          hint: "Mağaza onayladığında yayınlanır.",
        },
        phasedRelease: {
          label: "Aşamalı sürüm",
          hint: "Yedi gün boyunca yayınlanır.",
        },
        uploadMetadata: {
          label: "Meta verileri yükle",
        },
        uploadScreenshots: {
          label: "Ekran görüntülerini yükleyin",
        },
        changelog: {
          label: "Değişiklik günlüğü",
        },
        locales: {
          label: "Yerel ayarlar",
          hint: "Virgülle ayrılmış, ör. tr-ABD, fr-FR.",
        },
        devices: {
          label: "Cihazlar",
          hint: "Virgülle ayrılmış cihaz adları.",
        },
        testers: {
          label: "Test kullanıcıları",
          hint: "Virgülle ayrılmış e-posta adresleri.",
        },
        groups: {
          label: "Harici test grupları",
          hint: "Virgülle ayrılmış mevcut TestFlight gruplar. Bu, harici olarak dağıtılır ve Beta Uygulama İncelemesi gönderebilir. Değişiklik Günlüğü'ne Ne Test Edilecek notlarını ekleyin ve App Store Connect'te inceleme bilgilerini tamamlayın.",
        },
      },
      messages: {
        optionsTooLong:
          "Bir seçenek desteklenen uzunluğu veya değer sayısını aşıyor. Çalıştırmadan önce seçenekleri düzenleyin.",
        localeCodes:
          "En-US, fr-FR veya es-419 gibi yerel ayar kodlarını virgülle ayırarak kullanın.",
        simulatorNames:
          "Her simülatörün adını virgülle ayırarak tek satıra girin.",
        whatToTest:
          "Harici TestFlight gruplara dağıtmadan önce Değişiklik Günlüğü'ne Neler Test Edilecek notları ekleyin.",
        metadataChangelog:
          "Proje meta verilerini yüklerken sürüm notlarınırelease_notes.txt dosyalarına koyun ve Changelog'u boş bırakın.",
        projectLane:
          "Bu proje bir Fastfile veya Pluginfile içeriyor. Amble'nin seçilmiş araçlarını çalıştırmadan önce onu projeden çıkarın.",
        fastlaneMissing:
          "Fastlane bu bilgisayarda kullanılamıyor. Kurulumu yüklemek için Yayınlama kurulumuna dönün ve tekrar kontrol edin.",
        hostRejected:
          "Toplantı sahibi bu seçenekleri kabul edemedi. Seçenekleri kontrol edin ve her iki cihazda da Amble öğesini güncelleyin.",
        iosSnapshot:
          "iOS yakalama tamamlanmadı. Mac'te Xcode'u, paylaşılan UI Test şemasını, SnapshotHelper'ı ve Snapfile'ı kontrol edin ve ardından tekrar kontrol edin.",
        androidScreengrab:
          "Android yakalama tamamlanmadı. Emülatörü veya cihazı kontrol edin, APK'larda ve bilgisayardaki Screengrab dosyasında hata ayıklayıp test edin, ardından tekrar kontrol edin.",
        frame:
          "Çerçeveleme tamamlanmadı. Bilgisayardaki ImageMagick'i, çekilen görüntüleri ve cihaz çerçevelerini kontrol edin, ardından tekrar kontrol edin.",
        check:
          "Kontrol tamamlanmadı. Bilgisayardaki kayıtlı mağaza anahtarını ve hesap izinlerini kontrol edin ve ardından tekrar kontrol edin.",
        signingTool:
          "İmzalama aracı tamamlanmadı. Bilgisayardaki imzalama hesabını, sertifikaları ve veri havuzunu kontrol edin ve ardından tekrar kontrol edin.",
        upload:
          "Yükleme tamamlanamadı. Tekrar çalıştırmadan önce bilgisayardaki imzalı derleme ve depolama izinlerini kontrol edin.",
        unconfirmedRun:
          "Daha önceki bir çalışma onaylanmadı. Tekrar çalıştırmadan önce mağazayı veya bilgisayarı kontrol edin.",
        connectionChanged:
          "Bu çalıştırma sırasında bağlantı değişti. Tekrar çalıştırmadan önce mağazayı veya bilgisayarı kontrol edin.",
        responseLost:
          "Yanıt kayboldu. Bu araç hâlâ çalışıyor olabilir. Tekrar çalıştırmadan önce mağazayı veya bilgisayarı kontrol edin.",
        toolFinished: "Araç bitti.",
        setupUnavailable:
          "Bazı kurulum bilgileri bu bilgisayarda kullanılamıyor. Mevcut başlangıç ​​satırları son kontrolü gösterir. Bağlantıyı ve Amble versiyonlarını kontrol edin, ardından tekrar kontrol edin.",
        scaffoldFailed:
          "Bu başlatıcı oluşturulamadı. Bilgisayardaki proje yazma erişimini kontrol edin.",
        scaffoldWritten:
          "Başlatıcı oluşturuldu. Yakalamadan önce test kurulumunu tamamlayın.",
        scaffoldRefused:
          "Dosya korunmuştur. Zaten mevcut olup olmadığını veya yerel kurulumun hala eksik olup olmadığını kontrol edin.",
        scaffoldLost:
          "Yanıt kayboldu. Dosyayı yeniden oluşturmadan önce bilgisayarda olup olmadığını kontrol edin.",
        signingSaved: "Bu bilgisayara kaydedildi.",
        signingFailed:
          "Kimlik bilgisi kaydedilemedi. Formatını ve proje yazma erişimini kontrol edin.",
        signingUnconfirmed:
          "Kaydetme onaylanamadı. Bağlantıyı kontrol edip tekrar deneyin.",
        needMacSigning:
          "İmzalama sertifikaları macOS anahtar zincirine yüklenir. Bir Mac'e bağlanın ve tekrar kontrol edin.",
        needPlayKey:
          "Kurulumda Google Play hizmet hesabı anahtarını bağlayın ve tekrar kontrol edin.",
        needAppStoreKey:
          "Kurulumdaki App Store Connect API anahtarını bağlayın, ardından tekrar kontrol edin.",
        needSigningRepo:
          "Kod imzalamada bir sertifika deposunu kaydedin ve tekrar kontrol edin.",
        needMatchPassword:
          "Eşleşme şifresini Kod imzalamaya kaydedin ve tekrar kontrol edin.",
        needIdentity:
          "Bu projenin henüz paket tanımlayıcısı veya paket adı yok. Kurulum'a ekleyin ve tekrar kontrol edin.",
        needIdentityNextStep: "Kurulum'a ekleyin ve tekrar kontrol edin.",
        needNewerClient:
          "Bu projenin uygulama kimliğini kontrol etmek için güncellenmiş bir Amble istemcide Sürüm araçlarını açın.",
        needAndroidBundle:
          "Bu projede henüz imzalanmış bir Android paket yok. Publish'de oluşturun ve ardından bunu çalıştırın.",
        needIosArtifact:
          "Bu projede henüz imzalanmış bir .ipa yok. Publish'de oluşturun ve ardından bunu çalıştırın.",
        needCapturesForFraming:
          "Önce ekran görüntüleri yakalayın, ardından seçilen mağazanın çıktısını çerçeveleyin.",
        needFramingOutput:
          "Önce ekran görüntülerini yakalayın. Çerçeveleme, iOS için hızlı şeridi/ekran görüntülerini veya Android için hızlı şeridi/meta verileri/android'i okur.",
        needMacForCapture:
          "iOS yakalama için Xcode'lu bir Mac gerekir. Bir Mac'e bağlanın ve tekrar kontrol edin.",
        needIosProject:
          "Önce Mac'inizde yerel iOS projesini oluşturun, ardından Xcode'a bir UI Test hedefi ekleyin.",
        needSnapfile:
          "Ekran görüntülerini hazırlama bölümünde Snapfile'ı oluşturun ve düzenleyin, ardından tekrar kontrol edin.",
        needAndroidProject:
          "Önce yerel Android projesini oluşturun (bir Expo projesi için npx expo prebuild --platform Android). Bu bir mağazaya yüklenmez.",
        needScreengrabfile:
          "Ekran görüntülerini hazırlama bölümünde Screengrab dosyasını oluşturup düzenleyin, ardından hata ayıklama uygulamasını oluşturun ve APK'ları test edin.",
        needImageMagick:
          "ImageMagick'i bu bilgisayara yükleyin ve tekrar kontrol edin. Fastlane, ilk çalıştırmada cihaz çerçevelerini indirir.",
        needXcode:
          "Mac'te Xcode'u yükleyin ve komut satırı araçlarını seçin, ardından tekrar kontrol edin.",
        needAndroidDevice:
          "Bir Android emülatörü başlatın veya bir cihazı bağlayıp yetkilendirin, ardından tekrar kontrol edin.",
        needAppleSession:
          "Push sertifikaları bu bilgisayarda bir Apple Kimliği oturumu gerektirir. App Store Connect API tuşları pem'e yetki veremez; Önce ana bilgisayarda Fastlane ile oturum açın.",
        needProjectForUiTest:
          "Bir kullanıcı arayüzü testi oluşturmadan önce yerel iOS projeyi oluşturun. Daha sonra bunu paylaşılan bir Xcode UI Test şemasına ekleyin.",
        needProjectForInstrumentation:
          "Bir enstrümantasyon testi oluşturmadan önce yerel Android projeyi oluşturun.",
        consentSaved: "Yayınla bu projenin yapılandırmasını okuyabilir.",
        consentStale:
          "Siz inceledikten sonra yapılandırma değişti. Tekrar okuyun.",
      },
      common: {
        upload: "Yüklemek",
        back: "Geri",
        cancel: "Vazgeç",
        tryAgain: "Yeniden Dene",
        checkAgain: "Yeniden denetle",
        running: "Koşma...",
        run: "Çalıştır",
        ready: "Hazır",
        connectTitle: "Yayınlamak için bağlanın",
        connectBody:
          "Bu çalışma alanını bilgisayarınıza bağlayın ve ardından Yayınla'yı yeniden açın.",
        requestFailed:
          "Bilgisayar bu isteği tamamlayamadı. Bağlantısını ve yayınlama erişiminizi kontrol edip tekrar deneyin.",
        recheck: "Hedefi kontrol ettim - tekrar kontrol et",
        listAnd: "Ve",
        loadingDestinations: "Hedefler yükleniyor...",
        reviewAnotherRelease: "Başka bir sürümü inceleyin",
        checkBeforeRetry: "Yeniden denemeden önce hedefi kontrol edin",
        publishingFailed: "Yayınlama başarısız oldu",
      },
      irreversible: {
        androidSupply:
          "Bu, Android paketini {{status}} statüsündeki {{track}} parçaya yayınlar. Bu işlem geri alınamaz.",
        iosPilot:
          "Bu, derlemeyi harici TestFlight gruplara yükler ve dağıtır, bunu Beta Uygulama İncelemesi için Apple'a gönderebilir ve test kullanıcılarını bilgilendirebilir. Onaylamadan önce App Store Connect'teki beta inceleme bilgilerini tamamlayın.",
        generic: "Bu eylem geri alınamaz.",
        confirmTitle: "{{label}}'ı onayla",
        confirmUpload: "Yüklemeyi onayla",
      },
      desktop: {
        hosts: {
          mac: "Mac",
          win: "Windows bilgisayar",
          linux: "Linux bilgisayar",
          other: "bilgisayar",
        },
        signingSign: "İmzalayın ve notere onaylatın",
        signingSkip: "İmzalamayı (test etmeyi) atla",
        destUpload: "Derleyin ve yükleyin",
        destLocal: "Yalnızca yükleyiciler",
        buildFor: "İçin inşa et",
        signing: "İmzalama",
        unsignedBadge: "İmzasız",
        unsignedNote: "Bu yükleyiciler imzalı veya noter tasdikli değildir.",
        destination: "Varış noktası",
        uploadsTo: "{{provider}}'a yüklenir.",
        noPublishDestination:
          "Bu proje herhangi bir yayınlama hedefi bildirmiyor. Elektron oluşturucu konfigürasyonuna bir tane ekleyin veya yalnızca yükleyiciler oluşturun.",
        genericServer: "genel sunucu",
        completedTitle: "Masaüstü sürümü tamamlandı",
        installers: "Kurulumcular",
        installersIn: "Yükleyiciler {{dir}} içindedir.",
        outputFolder: "projenin çıktı klasörü",
        checkDestination:
          "Yüklenen sürüm için projeniz tarafından yapılandırılan hedefi kontrol edin.",
        ackUpload:
          "Bunun yükleyicileri oluşturduğunu ve bunları yapılandırılmış hedefe yüklediğini anlıyorum.",
        ackLocalUnsigned:
          "Bu yükleyicilerin imzasız olduğunu ve yalnızca bu bilgisayarda test amaçlı olduğunu anlıyorum.",
        ackLocalNoCredentials:
          "Bu bilgisayarın imzalama kimlik bilgileri olmadığını, bu nedenle derlemenin imzasız veya başarısız olabileceğini anlıyorum.",
        ackLocal:
          "Bunun, yükleme yapmadan bu bilgisayarda yükleyiciler oluşturduğunu anlıyorum.",
        ackUploadUnsigned:
          "Bunun imzasız yükleyicileri yapılandırılmış hedefe yüklediğini anlıyorum.",
        ackUploadNoCredentials:
          "Bu bilgisayarın imzalama kimlik bilgilerinin olmadığını anlıyorum; derleme imzasız olabilir veya başarısız olabilir ve yapılandırılan hedefe yüklenir.",
        effectBasic: "Bu bilgisayarda masaüstü yükleyiciler oluşturun",
        effectTitle: "Bu {{host}} üzerinde {{targets}} yükleyici oluşturun",
        desktopWord: "Masaüstü",
        effectLocal: "Yükleme hedefi seçilmedi.",
        effectLocalDir: "Yükleyiciler {{dir}}'a yazılır.",
        effectUpload: "Yükleyicileri {{destination}}'a yükler.",
        projectDestination: "projeniz tarafından yapılandırılan hedef",
        cardTitle: "Masaüstü sürümü",
        cardHintConfig:
          "{{path}} ile yükleyiciler oluşturur, ardından bunları yapılandırılan hedefe yükler.",
        cardHint:
          "Yükleyiciler oluşturur ve ardından bunları yapılandırılan hedefe yükler.",
        unsignedTesting:
          "Bu yükleyiciler imzasızdır ve yalnızca test amaçlıdır.",
        resultUnknown:
          "Sonuç bilinmiyor. Derleme veya yükleme hâlâ çalışıyor olabilir. Tekrar denemeden önce yapılandırılan hedefi kontrol edin.",
        buildInstallers: "Yükleyiciler oluşturun",
        publishRelease: "Masaüstü sürümünü yayınla",
        buildingInstallers: "Bina montajcıları...",
        buildingUploading: "Oluşturma ve yükleme...",
        inspectErrorTitle: "Masaüstü yapılandırması kontrol edilemedi",
        checking: "Masaüstü yapılandırması kontrol ediliyor...",
        notConfigured: "Masaüstü sürümü yapılandırılmamış",
      },
      scripts: {
        custom: {
          empty: "Yayınlama komut dosyası yok",
          setup:
            "Bu proje hiçbirini ilan etmiyor. Bunları amble.publish.json veya package.json altına ekleyin.",
          completed: "Yayınlama komutu tamamlandı",
          result:
            "Sonuç için projeniz tarafından yapılandırılan yayınlama hedefini kontrol edin.",
          again: "Başka bir sürümü inceleyin",
          failed: "Yayınlama başarısız oldu",
        },
        desktop: {
          empty: "Masaüstü komutu yok",
          setup:
            "Oluşturma ve yayınlama komut dosyalarını amble.publish.json'da bildirin ve bunların kimliklerini masaüstü.scripts'te seçin.",
          completed: "Masaüstü komutu tamamlandı",
          result:
            "Sonuç için projeniz tarafından yapılandırılan çıktı klasörünü veya sürüm hedefini kontrol edin.",
          again: "Başka bir komutu gözden geçirin",
          failed: "Masaüstü komutu başarısız oldu",
        },
        runScript: "{{label}} çalıştır",
        scriptFallback: "senaryo",
        reading: "Yayınlama komut dosyaları okunuyor...",
        inspectErrorTitle: "Projenin yayınlama komut dosyaları okunamadı",
        desktopHeading: "Masaüstü oluşturma ve yayınlama",
        desktopHint:
          "Bu proje tarafından bildirilen bir komutu bu bilgisayarda çalıştırın. Yapılandırması kaynağı, oluşturma hedeflerini, imzalamayı ve hedefi belirler.",
        commands: "Proje komutları",
        ack: "Bunun, bu bilgisayarda projenin yayın komutunu çalıştırdığını anlıyorum.",
        unknown:
          "Bir komut sonucu bilinmiyor. Başka bir komut çalıştırmadan önce bu bilgisayarı veya yayın hedefini kontrol edin.",
      },
      results: {
        finished: "Tamamlandı",
        failed: "başarısız",
        unknown: "Sonuç bilinmiyor",
        diagnostic: "Teşhis: {{code}}",
        awaiting: "Hala yanıt bekliyorum",
      },
      action: {
        openSetup: "Kurulumu Aç",
        checkAgain: "Yeniden denetle",
        waiting: "Çalışan aracın bitmesini bekleyin",
        blocked:
          "Bu yapı, bu eylemin ihtiyaç duyduğu bir seçeneği belirleyemez. Çalıştırmak için Amble'yi güncelleyin.",
        runningLabel: "{{label}} çalışıyor",
        notReady: "Hazır değil",
        track: "İzlemek",
        releaseStatus: "Sürüm durumu",
        hideOptions: "Seçenekleri gizle",
        options: "Seçenekler",
        optionsSet: "Seçenekler ({{count}} ayarlandı)",
      },
      scaffold: {
        presentAt: "{{path}} saatinde mevcut",
        starterFor: "{{path}} için Başlangıç",
        present: "Sunmak",
        preview: "Önizleme",
        updateAmble:
          "Bu başlatıcıyı güvenli bir şekilde önizlemek ve oluşturmak için bu bilgisayarda Amble dosyasını güncelleyin.",
        createTitle: "{{path}} oluştur",
        previewHint:
          "Aşağıdaki başlatıcının tamamını inceleyin. Amble mevcut dosyaları korur. Bu bir başlangıç ​​yaratır; yakalamadan önce test kurulumunu tamamlayın.",
        createFile: "Dosya oluştur",
      },
      signing: {
        title: "Kod imzalama kimlik bilgileri",
        stored:
          "Yalnızca bu bilgisayarda .amble/store/ altında depolanır. Amble'ye hiç yüklenmedi.",
        repoJson: "Sertifika deposu JSON",
        saveRepo: "Depoyu kaydet",
        matchPassword: "Şifreyi eşleştir",
        savePassword: "Şifreyi kaydet",
      },
      page: {
        disconnected:
          "Bu bilgisayara bağlı değil. Bağlantı kurulduğunda araçlar geri döner.",
        intro:
          "Seçili bilgisayardaki geçerli çalışma alanı için araçları serbest bırakın. Kurulum, yakalama ve çerçeveleme bir yayın yüklemez.",
        checkingSetup: "Kurulum kontrol ediliyor...",
        checkSetup: "Kurulumu tekrar kontrol edin",
        groupsLabel: "Araç gruplarını serbest bırakma",
        testflightNote:
          "App Store Connect'te test kullanıcısı e-posta davetlerini yönetin. Harici gruplar, Değişiklik Günlüğü'nde Ne Test Edilmeli notları ve dağıtımdan önce onay gerektirir.",
        noActions: "Bu grup için herhangi bir işlem mevcut değil.",
      },
      tools: {
        title: "Serbest bırakma araçları",
        hint: "TestFlight, ekran görüntüleri, kod imzalama ve daha fazlası",
      },
    },
  },
  "zh-TW": {
    toolkit: {
      targets: {
        mobile: "移動的",
        desktop: "桌面",
        web: "網路",
        custom: "自訂",
        local: "本機",
      },
      tracks: {
        internal: "內部的",
        alpha: "阿爾法",
        beta: "貝塔",
        production: "生產",
      },
      releaseStatuses: {
        draft: "草稿",
        completed: "已完成",
        halted: "停止",
        inProgress: "進行中",
      },
      statusWords: {
        draft: "草稿",
        completed: "已完成",
        halted: "停止了",
        inProgress: "進行中",
      },
      groups: {
        upload: {
          label: "上傳",
          description: "將建置傳送到商店進行處理。",
        },
        testFlight: {
          label: "TestFlight",
          description: "將建置分發給您的 TestFlight 測試人員。",
        },
        qualityChecks: {
          label: "品質檢查",
          description: "在發貨前驗證元資料和憑證。",
        },
        codeSigning: {
          label: "程式碼簽名",
          description: "管理建置所需的憑證和設定檔。",
        },
        screenshots: {
          label: "截圖",
          description: "擷取並準備 App Store 和其他目的地的螢幕截圖。",
        },
        versioning: {
          label: "版本控制",
          description: "讀取該物品已使用的商店版本號。",
        },
      },
      actions: {
        android_supply: {
          label: "上傳至Google Play",
          hint: "將建置上傳到具有所選發布狀態的 Play 軌道。",
        },
        ios_deliver: {
          label: "上傳至 App Store 連接",
          hint: "上傳包含元資料和螢幕截圖的 .ipa，可選擇提交以供審核。",
        },
        ios_pilot: {
          label: "分發到TestFlight",
          hint: "將建置上傳到 TestFlight。小組分發給外部測試人員，並可以提交 Beta 應用程式審查。",
        },
        ios_latest_testflight_build_number: {
          label: "閱讀最新的 TestFlight 版本",
          hint: "讀取應用程式的最新 TestFlight 版本號。",
        },
        ios_precheck: {
          label: "運行預檢查",
          hint: "提交前檢查 App Store 元資料。",
        },
        android_validate_credentials: {
          label: "驗證 Play 憑證",
          hint: "上傳前檢查 Play 服務帳戶 JSON。",
        },
        ios_match: {
          label: "同步程式碼簽名",
          hint: "從簽章儲存庫同步憑證和設定檔。",
        },
        ios_sigh: {
          label: "取得設定檔",
          hint: "建立或下載應用程式的設定檔。",
        },
        ios_cert: {
          label: "取得簽名證書",
          hint: "建立或下載應用程式的簽章憑證。",
        },
        ios_pem: {
          label: "取得推送憑證",
          hint: "建立或續訂推播通知憑證。",
        },
        ios_snapshot: {
          label: "擷取 iOS 螢幕截圖",
          hint: "執行專案的 UI 測試並擷取本地化螢幕截圖。",
        },
        android_screengrab: {
          label: "擷取 Android 螢幕截圖",
          hint: "運行項目的儀器測試並捕獲螢幕截圖。",
        },
        screenshots_frame: {
          label: "框架截圖",
          hint: "在擷取的螢幕截圖周圍新增裝置框架。",
        },
        android_track_version_codes: {
          label: "讀取播放曲目版本代碼",
          hint: "讀取播放軌道上已使用的版本代碼。",
        },
      },
      parameters: {
        submitForReview: {
          label: "提交審核",
          hint: "上傳後將建置發送至應用程式審核。",
        },
        automaticRelease: {
          label: "自動釋放",
          hint: "店鋪審核通過後發布。",
        },
        phasedRelease: {
          label: "分階段發布",
          hint: "推出時間超過 7 天。",
        },
        uploadMetadata: {
          label: "上傳元數據",
        },
        uploadScreenshots: {
          label: "上傳截圖",
        },
        changelog: {
          label: "變更日誌",
        },
        locales: {
          label: "區域設置",
          hint: "以逗號分隔，例如en-US、fr-FR。",
        },
        devices: {
          label: "裝置",
          hint: "以逗號分隔的設備名稱。",
        },
        testers: {
          label: "測試人員",
          hint: "以逗號分隔的電子郵件地址。",
        },
        groups: {
          label: "外部測試組",
          hint: "以逗號分隔的現有 TestFlight 組。這會在外部分發，並可能提交 Beta 應用程式審核。在變更日誌中新增測試內容註釋，並在 App Store Connect 中完成審核資訊。",
        },
      },
      messages: {
        optionsTooLong: "選項超出了支援的長度或值的數量。運行前編輯選項。",
        localeCodes:
          "使用區域設定代碼，例如 en-US、fr-FR 或 es-419，並以逗號分隔。",
        simulatorNames: "在一行中輸入每個模擬器名稱，以逗號分隔。",
        whatToTest:
          "在分發到外部 TestFlight 群組之前，在變更日誌中新增測試內容註釋。",
        metadataChangelog:
          "上傳項目元資料時，將發行說明放入其release_notes.txt 檔案中，並將Changelog 留空。",
        projectLane:
          "該項目包含 Fastfile 或 Pluginfile。在運行 Amble 精選的工具之前將其移出項目。",
        fastlaneMissing:
          "Fastlane 在此電腦上不可用。返回到發布安裝程式進行安裝，然後再次檢查。",
        hostRejected:
          "主機無法接受這些選項。檢查選項並更新兩台裝置上的 Amble。",
        iosSnapshot:
          "iOS 捕獲未完成。檢查 Xcode、共享 UI Test 方案、Mac 上的 SnapshotHelper 和 Snapfile，然後再檢查。",
        androidScreengrab:
          "Android 捕獲未完成。檢查模擬器或設備，調試並測試電腦上的 APK 和 Screengrabfile，然後再次檢查。",
        frame:
          "框架沒有完成。在電腦上檢查 ImageMagick、捕獲的影像和裝置幀，然後再次檢查。",
        check:
          "檢查沒有完成。檢查電腦上儲存的商店金鑰和帳戶權限，然後再次檢查。",
        signingTool:
          "簽名工具未完成。檢查電腦上的簽名帳戶、憑證和儲存庫，然後再次檢查。",
        upload:
          "上傳沒有完成。在再次運行之前，請檢查電腦上已簽署的建置和儲存權限。",
        unconfirmedRun: "之前的運行尚未得到確認。再次運行前請檢查商店或電腦。",
        connectionChanged:
          "在此運行期間連接發生了變化。再次運行前請檢查商店或電腦。",
        responseLost:
          "響應丟失。該工具可能仍在運行。再次運行前請檢查商店或電腦。",
        toolFinished: "工具完成了。",
        setupUnavailable:
          "某些設定資訊在此電腦上不可用。現有起始行顯示最後一次檢查。檢查連接和Amble版本，然後再次檢查。",
        scaffoldFailed: "無法建立此啟動器。檢查電腦上的項目寫入權限。",
        scaffoldWritten: "啟動器已建立。在捕獲之前完成測試設定。",
        scaffoldRefused:
          "文件被保留。檢查它是否已經存在或本機安裝程式仍然遺失。",
        scaffoldLost: "響應丟失。再次建立文件之前，請檢查電腦上的文件。",
        signingSaved: "儲存在此電腦上。",
        signingFailed: "無法保存憑證。檢查其格式和項目寫入權限。",
        signingUnconfirmed: "無法確認保存。檢查連接並重試。",
        needMacSigning:
          "簽名證書安裝到 macOS 鑰匙圈中。連接到 Mac，然後再次檢查。",
        needPlayKey:
          "在「設定」中連線 Google Play 服務帳戶金鑰，然後再次檢查。",
        needAppStoreKey: "在設定中連接App Store連接API鍵，然後再次檢查。",
        needSigningRepo: "在程式碼簽章中儲存憑證儲存庫，然後再次檢查。",
        needMatchPassword: "將匹配的密碼保存在代碼簽名中，然後再次檢查。",
        needIdentity:
          "該項目還沒有包標識符或包名稱。將其添加到“設定”中，然後再次檢查。",
        needIdentityNextStep: "將其添加到“設定”中，然後再次檢查。",
        needNewerClient:
          "在更新的 Amble 用戶端中開啟發布工具來檢查該專案的應用程式身分。",
        needAndroidBundle:
          "此項目中還沒有簽署的 Android 套件。在發布中建立它，然後運行它。",
        needIosArtifact:
          "此項目中還沒有簽名的 .ipa。在發布中建立它，然後運行它。",
        needCapturesForFraming: "首先捕獲螢幕截圖，然後為所選商店建立輸出。",
        needFramingOutput:
          "首先擷取螢幕截圖。框架讀取iOS的fastlane/螢幕截圖或Android的fastlane/元資料/android。",
        needMacForCapture:
          "iOS 捕獲需要一台裝有 Xcode 的 Mac。連接到 Mac，然後再次檢查。",
        needIosProject:
          "首先在 Mac 上生成本機 iOS 項目，然後在 Xcode 中加入 UI 測試目標。",
        needSnapfile: "在準備螢幕截圖中建立並編輯快照文件，然後再次檢查。",
        needAndroidProject:
          "首先生成本機 Android 項目（npx expo prebuild --platform android for an Expo 項目）。這不會上傳到商店。",
        needScreengrabfile:
          "在準備螢幕截圖中建立並編輯螢幕擷取文件，然後建立偵錯應用程式並測試 APK。",
        needImageMagick:
          "在此計算機上安裝 ImageMagick，然後再次檢查。 Fastlane 在第一次運行時下載設備幀。",
        needXcode: "在 Mac 上安裝 Xcode 並選擇其命令列工具，然後再次檢查。",
        needAndroidDevice:
          "啟動 Android 模擬器或連接並授權設備，然後再次檢查。",
        needAppleSession:
          "推送憑證需要此電腦上的 Apple ID 會話。 App Store 連線 API 金鑰無法授權 pem；首先在主機上使用 Fastlane 登入。",
        needProjectForUiTest:
          "在建立 UI 測試之前生成本機 iOS 專案。然後將其新增至共享 Xcode UI 測試方案。",
        needProjectForInstrumentation:
          "在創建儀器測試之前生成本機 Android 項目。",
        consentSaved: "Publish可以讀取該項目的配置。",
        consentStale: "您查看後配置發生了變化。再讀一遍。",
      },
      common: {
        upload: "上傳",
        back: "返回",
        cancel: "取消",
        tryAgain: "再試一次",
        checkAgain: "再檢查一次",
        running: "跑步...",
        run: "執行",
        ready: "就緒",
        connectTitle: "連接以發布",
        connectBody: "將此工作區連接到您的計算機，然後重新開啟「發布」。",
        requestFailed:
          "計算機無法完成此要求。檢查其連線和您的發布存取權限，然後再試一次。",
        recheck: "我檢查了目的地 - 重新檢查",
        listAnd: "和",
        loadingDestinations: "正在加載目的地...",
        reviewAnotherRelease: "看另一個版本",
        checkBeforeRetry: "重試前檢查目的地",
        publishingFailed: "發布失敗",
      },
      irreversible: {
        androidSupply:
          "這會將 Android 套件發佈到 {{track}} 軌道，狀態為 {{status}}。它無法撤消。",
        iosPilot:
          "這會將建置上傳並分發到外部 TestFlight 群組，可能會將其發送給 Apple 進行 Beta 應用程式審核，並可通知測試人員。確認前請在 App Store Connect 中填寫 Beta 審核資訊。",
        generic: "此操作無法撤銷。",
        confirmTitle: "確認{{label}}",
        confirmUpload: "確認上傳",
      },
      desktop: {
        hosts: {
          mac: "蘋果",
          win: "Windows 電腦",
          linux: "Linux電腦",
          other: "電腦",
        },
        signingSign: "簽名並公證",
        signingSkip: "跳過簽名（測試）",
        destUpload: "建置並上傳",
        destLocal: "僅限安裝人員",
        buildFor: "建置用於",
        signing: "簽約",
        unsignedBadge: "未簽名",
        unsignedNote: "這些安裝程序未經簽名或公證。",
        destination: "目的地",
        uploadsTo: "上傳至{{provider}}。",
        noPublishDestination:
          "該項目聲明沒有發布目的地。將其新增至其電子建構器配置中，或僅建置安裝程式。",
        genericServer: "通用伺服器",
        completedTitle: "桌面版發布完成",
        installers: "安裝人員",
        installersIn: "安裝程式位於 {{dir}} 中。",
        outputFolder: "專案的輸出資料夾",
        checkDestination: "檢查您的專案為上傳的版本配置的目標。",
        ackUpload: "我了解這會建立安裝程式並將它們上傳到配置的目的地。",
        ackLocalUnsigned:
          "我了解這些安裝程式未簽名，僅用於在此電腦上進行測試。",
        ackLocalNoCredentials:
          "我了解這台電腦沒有簽名憑證，因此建置可能未簽署或失敗。",
        ackLocal: "據我所知，這會在這台電腦上建立安裝程式而無需上傳它們。",
        ackUploadUnsigned: "據我所知，這會將未簽署的安裝程式上傳到配置的目標。",
        ackUploadNoCredentials:
          "我了解這台電腦沒有簽名憑證；建置可能未簽署或失敗，並且會上傳到配置的目標。",
        effectBasic: "在此計算機上建立桌面安裝程序",
        effectTitle: "在此 {{host}} 上建置 {{targets}} 安裝程式",
        desktopWord: "桌面",
        effectLocal: "未選擇上傳目的地。",
        effectLocalDir: "安裝程式被寫入{{dir}}。",
        effectUpload: "將安裝程式上傳到 {{destination}}。",
        projectDestination: "您的專案配置的目的地",
        cardTitle: "桌面版",
        cardHintConfig:
          "使用 {{path}} 建立安裝程序，然後將它們上傳到其配置的目的地。",
        cardHint: "建立安裝程序，然後將它們上傳到配置的目標。",
        unsignedTesting: "這些安裝程式未簽名，僅用於測試。",
        resultUnknown:
          "結果未知。建置或上傳可能仍在運行。在重試之前請檢查配置的目標。",
        buildInstallers: "建置安裝程式",
        publishRelease: "發布桌面版本",
        buildingInstallers: "建築安裝工...",
        buildingUploading: "建置並上傳...",
        inspectErrorTitle: "無法檢查桌面配置",
        checking: "檢查桌面配置...",
        notConfigured: "桌面版本未配置",
      },
      scripts: {
        custom: {
          empty: "沒有發布腳本",
          setup:
            "該項目沒有聲明任何內容。將它們加入 amble.publish.json 或 package.json 下。",
          completed: "發布命令完成",
          result: "檢查您的專案配置的發布目的地以取得結果。",
          again: "看另一個版本",
          failed: "發布失敗",
        },
        desktop: {
          empty: "沒有桌面命令",
          setup:
            "在amble.publish.json中聲明建立和發布腳本，並在desktop.scripts中選擇它們的ID。",
          completed: "桌面命令完成",
          result: "檢查專案配置的輸出資料夾或發布目標以取得結果。",
          again: "查看另一個命令",
          failed: "桌面命令失敗",
        },
        runScript: "運行{{label}}",
        scriptFallback: "腳本",
        reading: "正在閱讀發布腳本...",
        inspectErrorTitle: "無法讀取專案的發布腳本",
        desktopHeading: "桌面建置和發布",
        desktopHint:
          "在此計算機上執行此項目聲明的命令。它的配置決定了來源、建置目標、簽章和目的地。",
        commands: "專案指令",
        ack: "我知道這會在這台電腦上運行專案的發布命令。",
        unknown: "命令結果未知。在執行另一個命令之前檢查此電腦或其發布目標。",
      },
      results: {
        finished: "已完成",
        failed: "失敗",
        unknown: "結果未知",
        diagnostic: "診斷：{{code}}",
        awaiting: "仍在等待回复",
      },
      action: {
        openSetup: "開啟設定",
        checkAgain: "再檢查一次",
        waiting: "等待運行工具完成",
        blocked: "此建置無法設定此操作所需的選項。更新 Amble 來運行它。",
        runningLabel: "{{label}} 正在運行",
        notReady: "還沒準備好",
        track: "追蹤",
        releaseStatus: "發布狀態",
        hideOptions: "隱藏選項",
        options: "選項",
        optionsSet: "選項（{{count}} 組）",
      },
      scaffold: {
        presentAt: "出現在 {{path}}",
        starterFor: "{{path}} 的啟動器",
        present: "展示",
        preview: "預覽",
        updateAmble: "在此電腦上更新 Amble 以安全地預覽和建立此啟動器。",
        createTitle: "創建{{path}}",
        previewHint:
          "請參閱下面的完整入門指南。 Amble 保留現有文件。這將創建一個啟動器；在捕獲之前完成測試設定。",
        createFile: "建立文件",
      },
      signing: {
        title: "代碼簽名憑證",
        stored: "僅儲存在此電腦上的 .amble/store/ 下。從未上傳到Amble。",
        repoJson: "憑證儲存庫 JSON",
        saveRepo: "儲存儲存庫",
        matchPassword: "匹配密碼",
        savePassword: "儲存密碼",
      },
      page: {
        disconnected: "未連接到這台電腦。連接完成後，工具將返回。",
        intro: "釋放所選電腦上目前工作區的工具。設定、擷取和取景不會上傳版本。",
        checkingSetup: "正在檢查設定...",
        checkSetup: "再次檢查設定",
        groupsLabel: "發布工具組",
        testflightNote:
          "在 App Store Connect 中管理測試人員電子郵件邀請。外部團體需要在變更日誌中註明測試內容並在分發前確認。",
        noActions: "該組沒有可用的操作。",
      },
      tools: {
        title: "發布工具",
        hint: "TestFlight、螢幕截圖、程式碼簽名等",
      },
    },
  },
} as const;
