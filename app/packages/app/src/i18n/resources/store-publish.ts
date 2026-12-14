import type { SupportedLocale } from "../locales";
import { storePublishAr } from "./store-publish-ar";
import { storePublishEn } from "./store-publish-en";
import { storePublishEs } from "./store-publish-es";
import { storePublishFr } from "./store-publish-fr";
import { storePublishJa } from "./store-publish-ja";
import { storePublishKo } from "./store-publish-ko";
import { storePublishPtBr } from "./store-publish-pt-BR";
import { storePublishRu } from "./store-publish-ru";
import { storePublishUk } from "./store-publish-uk";
import { storePublishZhCn } from "./store-publish-zh-CN";

/** Mobile (Google Play / App Store) Publish workflow copy, composed beside each locale. */
export const storePublishResources = {
  ar: storePublishAr,
  en: storePublishEn,
  es: storePublishEs,
  fr: storePublishFr,
  ja: storePublishJa,
  ko: storePublishKo,
  "pt-BR": storePublishPtBr,
  ru: storePublishRu,
  uk: storePublishUk,
  "zh-CN": storePublishZhCn,
  de: {
    title: "Veröffentlichen",
    unavailable:
      "Die Veröffentlichung ist für diese Verbindung nicht verfügbar. Bitten Sie den Besitzer des Computers, die Veröffentlichung zuzulassen.",
    trigger: {
      label: "Veröffentlichen Sie dieses Projekt",
      text: "Veröffentlichen",
    },
    header: {
      fallbackProject: "Dieses Projekt",
      fallbackComputer: "dem ausgewählten Computer",
    },
    destination: {
      heading: "Wo möchten Sie veröffentlichen?",
      current: "Ziel: {{target}}",
    },
    steps: {
      setup: "Einrichtung",
      review: "Überprüfung",
      publish: "Veröffentlichen",
    },
    store: {
      group: "Speichern",
      androidTagline: "Android",
      iosTagline: "iPhone und iPad",
      openPlayConsole: "Öffnen Sie die Google Play-Konsole",
      openAppStoreConnect: "Öffnen Sie App Store Verbinden",
    },
    disconnected: {
      title: "Stellen Sie eine Verbindung zu Ihrem Computer her",
      description:
        "Die Veröffentlichung erfolgt auf Ihrem Computer. Stellen Sie die Verbindung wieder her, um fortzufahren. Ihre Einstellungen bleiben hier erhalten.",
    },
    source: {
      label: "Bauen Sie aus",
      saved:
        "Ihre Standardeinstellung für dieses Projekt wird auf diesem Gerät gespeichert.",
      locked: "Aktueller Arbeitsbereich auf diesem Mac synchronisiert",
      currentTitle: "Aktueller Arbeitsbereich",
      currentHint: "Verwenden Sie die Dateien, an denen Sie gerade arbeiten.",
      branchTitle: "Eine andere Branche",
      branchHint:
        "Wechseln Sie diesen Arbeitsbereich vor dem Erstellen in den ausgewählten Zweig. Übernehmen Sie zuerst lokale Änderungen.",
    },
    branch: {
      loading: "Auf der Suche nach Filialen...",
      none: "Dieses Projekt hat keine Git-Zweige, daher gibt es nichts, aus dem man etwas veröffentlichen könnte. Verbinden Sie es zuerst mit Git oder veröffentlichen Sie den aktuellen Baum.",
      chooseLabel:
        "Wählen Sie einen Zweig aus, aus dem Sie die Freigabe vornehmen möchten",
      searchPlaceholder: "Filialen durchsuchen",
      noMatch: "Keine passenden Zweige",
      choose: "Wählen Sie eine Filiale",
    },
    status: {
      done: "Fertig",
      manual: "Manueller Schritt",
      todo: "Zu tun",
    },
    consent: {
      title: "Konfiguration dieses Projekts lesen?",
      body: "Publish kann die App-Identität und die Release-Einstellungen nur überprüfen, indem der Konfigurationscode dieses Projekts ausgeführt wird. Amble fragt einmal nach diesem Projekt und erneut, wenn sich app.config.js oder app.config.ts ändert.",
      action: "Konfiguration lesen",
    },
    link: {
      openDocs: "Dokumente öffnen",
      openFailed:
        "Ihr Browser konnte nicht geöffnet werden. Öffnen Sie {{url}} manuell.",
      storeOpenFailed:
        "Der Shop konnte nicht geöffnet werden. Öffnen Sie {{url}} in Ihrem Browser.",
    },
    entry: {
      saving: "Sparen...",
      androidIdLabel: "Google Play Paketname",
      iosIdLabel: "App Store Bundle-ID",
      saveAppId: "App-ID speichern",
      appIdHint:
        "Diese permanente ID verbindet Builds mit Ihrem Store-Eintrag. Verwenden Sie dieselbe ID wie Ihre bestehende App oder wählen Sie eine für eine neue App.",
      credentialPlaceholder: "Fügen Sie den Schlüsselinhalt JSON ein",
      credentialHint:
        "Mit diesem Schlüssel können Sie von Ihrem Computer aus Daten auf Ihr Geschäftskonto hochladen. Es verbleibt auf diesem Computer und wird von Commits ferngehalten.",
      credentialLabel: "Anmeldeinformationen speichern JSON",
      saveKey: "Schlüssel sichern",
    },
    prereq: {
      helpLabel: "Hilfe bei {{label}}",
      next: "Weiter: {{fix}}",
      openGuide: "Anleitung öffnen",
      moreDetail: "Mehr Details",
      lessDetail: "Weniger Details",
      installing: "Installieren...",
      back: "Zurück",
      whatIsNeeded: "Was benötigt wird",
    },
    running: {
      title: "Erstellen und Hochladen…",
      body: "Ihr Computer bereitet den signierten Build vor und sendet ihn an {{store}}. Dies kann mehrere Minuten dauern.",
      keepRunning:
        "Halten Sie Amble und Ihren Computer am Laufen. Sie können dieses Blatt schließen und zurückkehren, um das Ergebnis anzuzeigen.",
    },
    uncertain: {
      title: "Warten auf Bestätigung",
      checkStore: "Überprüfen Sie den Laden",
      resolved: "Ich habe es überprüft – die Veröffentlichung wurde gestoppt",
    },
    failed: {
      title: "Das Veröffentlichen braucht Aufmerksamkeit",
      saved:
        "Ihre Einstellungen werden gespeichert. Durch eine erneute Überprüfung wird kein weiterer Upload gestartet.",
      retry: "Überprüfen Sie es und versuchen Sie es erneut",
    },
    setup: {
      finish_one: "Einrichtung abschließen · {{count}} übrig",
      finish_other: "Einrichtung abschließen · {{count}} übrig",
      oneMore: "Noch ein Schritt vor der Veröffentlichung",
      completeOnce:
        "Füllen Sie diese einmal aus. Amble wird Ihre gespeicherten Einstellungen für zukünftige Updates wiederverwenden.",
      updating: "Setup wird aktualisiert…",
      checking: "Setup wird überprüft…",
      showingLast:
        "Zeigt die letzte Prüfung an, während Amble nach Änderungen sucht.",
      checklist: "Checkliste für die Einrichtung",
      checkAgain: "Erneut prüfen",
      saving: "Setup speichern…",
      incomplete: "Die Einrichtung ist unvollständig",
      reconnect: "Stellen Sie die Verbindung zu Ihrem Computer wieder her",
      remaining_one: "{{count}} verbleibender Einrichtungsschritt",
      remaining_other: "{{count}} verbleibende Einrichtungsschritte",
      continueToReview: "Lesen Sie weiter",
    },
    result: {
      title: "Erfolgreich hochgeladen",
      ios: "Ihr Build ist zur Verarbeitung in App Store Connect bereit. Überprüfen Sie es dort, bevor Sie es veröffentlichen.",
      another: "Veröffentlichen Sie ein weiteres Update",
      done: "Fertig",
    },
    ready: {
      title: "Bereit zur Veröffentlichung",
      titleUpdate: "Bereit, ein Update zu veröffentlichen",
      settings:
        "Ihre gespeicherten Einstellungen sind fertig. Überprüfen Sie das Ziel und veröffentlichen Sie es dann.",
      chooseTrack: "Wählen Sie im nächsten Schritt einen Release-Track",
      storeProcessing: "Filialabwicklung",
      fromBranch: "Aus Zweig {{branch}}",
      fromWorkspace:
        "Von Ihrem aktuellen Arbeitsbereich, einschließlich lokaler Änderungen",
      versionBump: "Die Version Android wird für diesen Upload erhöht.",
      androidNext:
        "Wählen Sie weiterhin Ihren Titel aus und überprüfen Sie die Veröffentlichung. Es ist noch nichts hochgeladen.",
      iosNext:
        "Veröffentlichen Sie Builds und laden Sie Ihre App zur Store-Verarbeitung hoch.",
    },
    review: {
      heading: "Wählen Sie Ihre Veröffentlichung",
      intro:
        "Überprüfen Sie, wer diesen Build erhalten kann, bevor Sie ihn veröffentlichen.",
      trackLabel: "Google Play Spur",
      afterUpload: "Nach dem Hochladen",
      internalOnly:
        "Dieser Computer unterstützt nur interne Entwürfe. Aktualisieren Sie Amble auf dem Computer, um einen anderen Titel auszuwählen oder eine Veröffentlichung einzureichen.",
      draftTitle: "Als Entwurf speichern",
      draftHint: "Beenden Sie die Veröffentlichung in der Play Console.",
      submitTitle: "Freigabe einreichen",
      submitHint:
        "Veröffentlichung nach den erforderlichen Prüfungen durch Google.",
      ack: "Ich verstehe, dass dies eine öffentliche Produktionsfreigabe darstellt, die nach Google Play Genehmigung verfügbar werden kann.",
      confirmDraft: "Entwurf hochladen",
      confirmSubmit: "Freigabe einreichen",
      confirmProduction: "Produktionsfreigabe einreichen",
      confirmIos: "Freigabe vornehmen",
      backToReview: "Zurück zur Rezension",
      effectIos:
        "Publishing erstellt die App Store .ipa auf diesem Mac und lädt sie zur Verarbeitung in App Store Connect hoch.",
      effectIosUpload:
        "Ihr Build wird zur Verarbeitung in App Store Connect hochgeladen.",
      effectDraft:
        "Beim Veröffentlichen wird ein Entwurf erstellt und hochgeladen. Dadurch wird Ihre App nicht veröffentlicht.",
      effectSubmit:
        "Google Play erfordert möglicherweise eine Überprüfung oder zusätzliche Einrichtung, bevor diese Version verfügbar wird.",
    },
    tracks: {
      internal: "Interne Tests",
      alpha: "Geschlossener Test",
      beta: "Offene Prüfung",
      production: "Produktion",
      internalHint: "Ihre internen Tester",
      alphaHint: "Ihre ausgewählten Testgruppen",
      betaHint: "Jeder, der berechtigt ist, an Ihrem Test teilzunehmen",
      productionHint: "Ihr Google Play Publikum",
    },
    summary: {
      destination: "Ziel",
      googlePlayTrack: "Google Play · {{track}}",
      appId: "App-ID",
      appIdMissing: "Von diesem Computer nicht gemeldet",
      version: "Aktuelle Version",
      versionCode: "Aktueller Versionscode",
      atBuild: "Wird durch das Projekt zum Zeitpunkt der Erstellung bestimmt",
      willIncrement:
        "Der Veröffentlichungsprozess des Projekts erhöht den Versionscode vor dem Erstellen. Der endgültige Code wird durch den Build bestätigt.",
      staticNote:
        "Versionswerte stammen aus der statischen Projektkonfiguration. Dynamische Build-Einstellungen können diese überschreiben.",
      buildSource: "Quelle erstellen",
      branchValue: "Zweig: {{branch}}",
      workspaceValue: "Aktueller Arbeitsbereich",
      workspaceBranchValue: "Aktueller Arbeitsbereich · {{branch}}",
      dirty:
        "Ihr Arbeitsbereich enthält nicht festgeschriebene Änderungen. Ein Build für den aktuellen Arbeitsbereich enthält sie.",
      release: "Freigeben",
      releaseIos: "Hochladen für App Store Connect-Verarbeitung",
      releaseDraft: "Entwurf · nicht für Benutzer freigegeben",
      releaseSubmit:
        "Einreichen · vorbehaltlich einer Überprüfung durch Google Play.",
      androidNote:
        "Vorhandene Store-Einträge, Screenshots, Länder und Testergruppen bleiben wie in der Play Console konfiguriert. Eine eingereichte Produktionsversion richtet sich an die vollständig konfigurierte Zielgruppe und nicht an einen gestaffelten Prozentsatz.",
      iosNote:
        "Überprüfen Sie vor der Veröffentlichung die verarbeiteten Build- und Übermittlungsanforderungen in App Store Connect.",
    },
    androidResult: {
      draft:
        "Ihr Build ist ein Entwurf auf der Spur {{track}}. Es ist noch nicht öffentlich. Überprüfen und veröffentlichen Sie es in der Google Play-Konsole.",
      submitted:
        "Ihr Build wurde an {{track}} übermittelt. Google Play Überprüfung, Veröffentlichungseinstellungen und Titelberechtigung bestimmen, wann es verfügbar wird. Überprüfen Sie den Status in der Google Play-Konsole.",
    },
    messages: {
      signing:
        "Das Signieren ist fehlgeschlagen. Überprüfen Sie die Release-Signatur-Konfiguration und den Upload-Schlüssel der App, überprüfen Sie sie und versuchen Sie es erneut.",
      access:
        "Das Ziel verweigerte den Zugriff. Überprüfen Sie das Store-Konto, den gespeicherten Schlüssel und die Veröffentlichungsberechtigungen, überprüfen Sie es dann und versuchen Sie es erneut.",
      build:
        "Build fehlgeschlagen. Beheben Sie die Buildfehler des Projekts auf Ihrem Computer, überprüfen Sie es dann und versuchen Sie es erneut.",
      stopped:
        "Die Veröffentlichung wurde vor Abschluss gestoppt. Überprüfen Sie die Projekterstellungs- und Zieleinstellungen auf Ihrem Computer, überprüfen Sie sie dann und versuchen Sie es erneut.",
      connectFirst:
        "Stellen Sie eine Verbindung zu Ihrem Computer her und überprüfen Sie es erneut. Ihre Einstellungen werden gespeichert.",
      releaseUnconfirmed:
        "Dieser Computer konnte das ausgewählte Veröffentlichungsziel nicht bestätigen. Aktualisieren Sie Amble auf dem Computer und überprüfen Sie es erneut, bevor Sie es veröffentlichen.",
      checkFailed:
        "Dieses Projekt konnte nicht überprüft werden. Stellen Sie die Verbindung zu Ihrem Computer wieder her und überprüfen Sie es erneut. Es wurde keine Veröffentlichung gestartet.",
      saveFailed:
        "Diese Informationen konnten nicht gespeichert werden. Stellen Sie eine erneute Verbindung zu Ihrem Computer her und versuchen Sie erneut zu speichern.",
      consentFailed:
        "Die Konfiguration dieses Projekts konnte nicht gelesen werden. Stellen Sie eine erneute Verbindung zu Ihrem Computer her und versuchen Sie es erneut.",
      installing: "Das Upload-Tool auf Ihrem Computer installieren…",
      installUnconfirmed:
        "Die Installation konnte nicht bestätigt werden. Überprüfen Sie die Anforderungen, bevor Sie die Installation erneut versuchen.",
      trackUnconfirmed:
        "Der Upload wurde abgeschlossen, aber der Computer hat den ausgewählten Titel und den Veröffentlichungsstatus nicht bestätigt. Überprüfen Sie die Google Play-Konsole, bevor Sie einen weiteren Upload starten.",
      resultUnconfirmed:
        "Der Computer hat das Ergebnis nicht bestätigt. Möglicherweise läuft die Veröffentlichung noch. Überprüfen Sie den Store und den Computer, bevor Sie einen weiteren Upload starten.",
      appIdInvalid:
        "Verwenden Sie eine App-ID wie com.yourcompany.app. Jeder Teil muss mit einem Buchstaben für Android beginnen.",
      keyTooLarge:
        "Dieser Schlüssel ist zu groß. Fügen Sie nur die Schlüsseldatei JSON des Geschäfts ein.",
      keyIncomplete:
        "Fügen Sie den vollständigen Schlüssel JSON ein, einschließlich der öffnenden und schließenden Klammern.",
      keyNotObject:
        "Fügen Sie das Schlüsselobjekt JSON ein, das Sie aus dem Store heruntergeladen haben.",
      keyNeeds:
        "Dieser Schlüssel benötigt {{fields}}. Überprüfen Sie, ob Sie die gesamte Datei kopiert haben.",
    },
    host: {
      appIdentity: "App-Identität",
      pushWork: "Fordern Sie Ihre Arbeit",
      credentials: "{{store}} Anmeldeinformationen",
      androidProject: "Android Projekt",
      androidTools: "Android Build-Tools",
      releaseSigning: "Unterzeichnung der Veröffentlichung",
      appleHardware: "Apple-Hardware",
      iosBuild: "iOS bauen",
      identityOk: "Dieses Projekt wird als {{identifier}} veröffentlicht.",
      identityMissing:
        "Dieses Projekt hat noch keine Bundle-ID oder keinen Paketnamen.",
      identityFixAndroid:
        "Legen Sie expo.android.package in app.json (oder app.config.js) fest und überprüfen Sie es erneut.",
      identityFixIos:
        "Legen Sie expo.ios.bundleIdentifier in app.json (oder app.config.js) fest und überprüfen Sie es erneut.",
      identityDynamic:
        "Die App-Identität dieses Projekts hängt von der ausführbaren Konfiguration ab.",
      identityDynamicFix:
        "Öffnen Sie Publish in einem aktualisierten Amble-Client, um die Konfiguration dieses Projekts zu lesen und die Version zu überprüfen.",
      gitOk:
        "Ihre Arbeit wird festgeschrieben und an {{target}} weitergeleitet.",
      gitNoRemote:
        "Dieses Projekt hat keine Git-Remote, auf die es pushen kann.",
      gitNone: "Dieses Projekt ist nicht mit Git verbunden.",
      gitFix:
        "Verbinden Sie das Projekt mit einer Git-Remote oder veröffentlichen Sie den aktuellen Baum.",
      fastlaneOk:
        "Auf diesem Computer ist das Upload-Tool fastlane installiert.",
      fastlaneMissing:
        "Das Upload-Tool Fastlane ist auf diesem Computer nicht installiert.",
      fastlaneFix:
        "Installieren Sie Fastlane einmal (kostenlos, Open Source) und überprüfen Sie es dann erneut. Lauf: {{command}}",
      credentialsOk:
        "Für dieses Projekt ist eine {{store}}-Anmeldeinformationsdatei verbunden.",
      credentialsMissing:
        "Für dieses Projekt sind keine {{store}} Anmeldeinformationen verbunden.",
      credentialsFix:
        "Fügen Sie {{file}} in .amble/store/ innerhalb des Projekts ein oder zeigen Sie {{env}} darauf. Halten Sie Anmeldeinformationen von Commits fern.",
      androidProjectGenerated: "Das native Android-Projekt wird generiert.",
      androidProjectWillGenerate:
        "Das native Android-Projekt wird vor dem Build generiert.",
      toolsOk:
        "Auf diesem Computer sind ein JDK und das Android SDK verfügbar.",
      toolsMissing:
        "Die Android Build-Tools sind auf diesem Computer nicht verfügbar.",
      toolsFix:
        "Installieren Sie ein JDK und das Android SDK und überprüfen Sie es dann erneut.",
      signingOk:
        "Eine Release-Signatur-Konfiguration mit einem echten Upload-Keystore wird eingerichtet.",
      signingMissing:
        "Für dieses Projekt ist keine Android Release-Signierung eingerichtet, sodass ein Build von Play debuggt und abgelehnt wird.",
      signingFix:
        "Fügen Sie eine Release-Signaturkonfiguration mit Ihrem Upload-Keystore (nicht debug.keystore) in android/app/build.gradle hinzu.",
      hostOk: "Dieser Mac kann den Build iOS signieren und hochladen.",
      hostManual:
        "iOS Builds müssen signiert und von einem Mac hochgeladen werden.",
      hostFix:
        "Führen Sie Amble auf einem Mac aus, um diese App zu erstellen und hochzuladen.",
      iosReadyGenerated:
        "Xcode archiviert und exportiert die App Store .ipa. Das native iOS-Projekt wird generiert.",
      iosReadyWillGenerate:
        "Xcode archiviert und exportiert die App Store .ipa. Das native iOS-Projekt wird vor dem Build generiert.",
      iosMissing:
        "Xcode und seine Befehlszeilentools werden zum Erstellen und Signieren der iOS-App benötigt.",
      iosFix:
        "Installieren Sie Xcode, öffnen Sie es einmal, melden Sie sich mit Ihrer Apple-ID an und überprüfen Sie es dann erneut.",
      reasonNoIdentity:
        "Dieses Projekt verfügt noch nicht über eine eigene Bundle-ID oder einen eigenen Paketnamen.",
      nextNoIdentity:
        "Legen Sie die Kennung der App in den Projekteinstellungen fest und versuchen Sie es dann erneut.",
      reasonNoArtifact: "Es gibt noch keinen signierten Build zum Einreichen.",
      nextNoArtifact:
        "Erstellen Sie zuerst ein Store-Artefakt und übermitteln Sie dann diese Datei.",
      reasonArtifactMissing:
        "Die signierte Build-Datei konnte nicht gefunden werden.",
      nextArtifactMissing:
        "Erstellen Sie das Artefakt neu und übermitteln Sie dann die neue Datei.",
      reasonNeedsMac:
        "iOS Uploads benötigen Apple-Hardware, um den Build bereitzustellen.",
      nextNeedsMac: "Führen Sie dies auf einem Mac aus. Siehe {{doc}}.",
      reasonNoFastlane:
        "Das Store-Upload-Tool Fastlane ist auf diesem Computer nicht installiert.",
      nextNoFastlane:
        "Installieren Sie Fastlane einmal (kostenlos, Open Source) und versuchen Sie es dann erneut.",
      nextConnectCredentials:
        "Verknüpfen Sie Ihre Shop-Zugangsdaten und versuchen Sie es dann erneut.",
      reasonConfigCode:
        "Die App-Identität dieses Projekts wurde nicht überprüft, da in seiner Konfiguration Projektcode ausgeführt wird.",
      nextConfigCode:
        "Öffnen Sie Publish in einem aktualisierten Amble-Client, um die Konfiguration dieses Projekts zu lesen und die Version zu überprüfen.",
      savedCredential:
        "Auf diesem Computer unter .amble/store/{{file}} gespeichert. Es wird nie auf Amble hochgeladen.",
      savedIdentityAndroid:
        "{{identifier}} als expo.android.package in app.json gespeichert.",
      savedIdentityIos:
        "Gespeichert {{identifier}} als expo.ios.bundleIdentifier in app.json.",
      credentialNotJson:
        "Das ist nicht gültig JSON. Fügen Sie die gesamte Schlüsseldatei einschließlich der geschweiften Klammern ein.",
      credentialNotKey:
        "Das JSON ist keine Schlüsseldatei. Fügen Sie das heruntergeladene Objekt ein.",
      credentialMissingFields:
        "Dieser Schlüssel fehlt {{fields}}. Überprüfen Sie, ob Sie die richtige Datei heruntergeladen haben.",
      noAppJson:
        "In diesem Projekt wurde keine app.json gefunden. Erstellen Sie eine oder legen Sie die Identität mit app.config.js fest.",
      appJsonNotObject: "app.json enthält kein JSON-Objekt.",
      appJsonInvalid:
        "app.json ist ungültig JSON. Beheben Sie das Problem und versuchen Sie es erneut.",
    },
    screenshots: {
      prepare: "1. Bereiten Sie Screenshot-Tests vor",
      iosOne:
        "Generieren Sie auf einem Mac bei Bedarf das native iOS-Projekt. Erstellen Sie in Xcode ein UI-Testziel und geben Sie sein Schema frei.",
      iosTwo:
        "Fügen Sie SnapshotHelper.swift von Fastlane und den Startertest zu diesem Ziel hinzu. Bearbeiten Sie die Snap-Datei mit Ihrem ios/*.xcworkspace-Pfad, dem freigegebenen Schema und den Namen der installierten Simulatoren. Der Test ruft setupSnapshot vor dem Start auf und erfasst den Startbildschirm; Fügen Sie die Navigation für weitere Bildschirme hinzu.",
      androidOne:
        "Generieren Sie zuerst das native Android-Projekt. Führen Sie für Expo npx expo prebuild --platform android aus. Bei diesem Schritt wird kein Release hochgeladen.",
      androidTwo:
        "Fügen Sie die im Handbuch beschriebenen Screengrab- und AndroidX-Testabhängigkeiten, AndroidJUnitRunner und Debug-Screenshot-Berechtigungen hinzu. Legen Sie das Paket und die MainActivity im Startertest fest.",
      androidThree:
        "Erstellen Sie die Debug-App und die Instrumentierungstests mit den AssembleDebug-AssembleAndroidTest-Aufgaben von Gradle. Legen Sie app_package_name, app_apk_path und testen_apk_path in der Screengrab-Datei fest und starten Sie dann einen Emulator oder schließen Sie ein autorisiertes Gerät an.",
      preview:
        "Sehen Sie sich jeden Starter in der Vorschau an, bevor Sie ihn erstellen. Vorhandene Dateien bleiben erhalten. Durch die native Ordnerregenerierung können Tests entfernt werden. Behalten Sie Ihr Setup in der Quellcodeverwaltung.",
      openGuide: "Öffnen Sie die Fastlane-Einrichtungsanleitung",
      linkFailed:
        "Der Leitfaden konnte nicht geöffnet werden. Überprüfen Sie Ihre Browserverbindung und versuchen Sie es erneut.",
      captureFrame: "2. Aufnahme · 3. Rahmen (optional)",
      captureText:
        "Capture führt Ihre Tests mit den konfigurierten Gebietsschemas und Geräten aus. Framing verwendet ImageMagick und lädt beim ersten Durchlauf Geräterahmen herunter. iOS Bilder sind in Fastlane/Screenshots; Android Bilder sind in fastlane/metadata/android.",
      reviewUse: "4. Überprüfen und verwenden Sie es im Store-Eintrag",
      reviewIos:
        "Überprüfen Sie die aufgenommenen Bilder auf dem Mac. Aktivieren Sie unter „Hochladen“ die Option „Screenshots hochladen“, wenn Sie auf App Store Connect hochladen. Gerahmte App Store-Bilder benötigen eine Framefile.json mit einem Hintergrund und den erforderlichen Ausgabeabmessungen des Shops.",
      reviewAndroid:
        "Überprüfen Sie die aufgenommenen Bilder auf dem Computer und fügen Sie sie dann zu Ihrem Google Play-Eintrag in der Play Console hinzu. Ambles Android Release-Aktion lädt den Build hoch; Screenshot- und Auflistungsänderungen bleiben in der Play Console.",
    },
    guide: {
      "app-identity": {
        title: "Legen Sie die App-Identität fest",
        p1: "Jede Store-Version benötigt die projekteigene Bundle-ID (Apple) oder den Paketnamen (Google Play). Sie muss mit der App übereinstimmen, die Sie bereits im Store erstellt haben.",
        p2: "Legen Sie in app.json expo.android.package für Google Play und expo.ios.bundleIdentifier für App Store fest. Verwenden Sie nicht die Identität einer anderen App wieder.",
        p3: "Führen Sie nach dem Festlegen einen neuen Build aus, damit die Kennung in die App integriert wird.",
        link1: "Expo Referenz zur App-Konfiguration",
      },
      "git-source": {
        title: "Entlassung aus einer Filiale",
        p1: "Für die Veröffentlichung des aktuellen Baums ist kein Git erforderlich. Für die Freigabe aus einem Zweig muss das Projekt ein Git-Repository sein, in dem dieser Zweig verfügbar ist: Amble wechselt zum Zweig und erstellt dann seinen Commit-Status.",
        p2: "Amble wechselt niemals Zweige, während der Arbeitsbaum nicht festgeschriebene Änderungen aufweist. Übertragen oder speichern Sie sie zuerst oder veröffentlichen Sie stattdessen den aktuellen Baum.",
        p3: "Ihre Store-Anmeldeinformationen bleiben innerhalb des Projekts in .amble/; Amble schließt sie niemals in einen Commit ein.",
        link1: "Git Fernbedienungen",
      },
      "install-fastlane": {
        title: "Fastlane installieren",
        p1: "fastlane ist das kostenlose Open-Source-Tool, das Ihren signierten Build auf Google Play oder App Store Connect hochlädt. Es läuft auf Ihrem Computer und benötigt kein Amble Konto.",
        p2: "Es läuft auf Ruby 3.1 oder neuer. Auf macOS ist Homebrew der einfachste Weg, der seinen eigenen Ruby mitbringt: run brew install fastlane. Überall dort, wo Ruby bereits installiert ist, führen Sie gem install fastlane aus.",
        p3: "Bestätigen Sie, dass es mit fastlane --version funktioniert hat, und überprüfen Sie es dann noch einmal. Amble kann die Installation für Sie ausführen, wenn ein unterstützter Paketmanager gefunden wird.",
        link1: "Fastlane-Installationsanleitung",
        link2: "Fastlane-Projekt (MIT)",
      },
      "play-credentials": {
        title: "Verbinden Google Play",
        p1: "Öffnen Sie die Play Console, gehen Sie zu den Kontodetails und notieren Sie sich die dort aufgeführte Google Cloud-Projekt-ID.",
        p2: "Aktivieren Sie in diesem Google Cloud-Projekt den Google Play Android Developer API, erstellen Sie dann ein Dienstkonto und laden Sie dessen Schlüssel JSON herunter.",
        p3: "Öffnen Sie in der Play Console „Benutzer und Berechtigungen“ und laden Sie die E-Mail-Adresse des Dienstkontos ein. Erteilen Sie ihm Freigabeberechtigungen.",
        p4: "Speichern Sie das heruntergeladene JSON als .amble/store/play-service-account.json im Projekt oder verweisen Sie mit der Umgebungsvariablen SUPPLY_JSON_KEY darauf. Halten Sie diese Datei von Commits fern.",
        p5: "Sie können den Schlüssel mit fastlane run validate_play_store_json_key json_key:<path> überprüfen.",
        link1: "Fastlane Play-Setup",
        link2: "Öffnen Sie die Google Play-Konsole",
      },
      "apple-credentials": {
        title: "Verbinden App Store Verbinden",
        p1: "Öffnen Sie in App Store Connect „Benutzer und Zugriff“, dann „Integrationen“, dann App Store Connect API und erstellen Sie einen Teamschlüssel mit Upload-Zugriff.",
        p2: "Notieren Sie sich die Aussteller-ID und die Schlüssel-ID und laden Sie dann die .p8-Datei herunter. Apple erlaubt Ihnen, es nur einmal herunterzuladen, also bewahren Sie es sicher auf.",
        p3: "Kombinieren Sie key_id, Issuer_id und den Inhalt der .p8-Datei in einer JSON-Datei. Speichern Sie es als .amble/store/asc-api-key.json oder zeigen Sie mit ASC_API_KEY_PATH darauf.",
        p4: "Dies ist ein Upload-Schlüssel. Es handelt sich nicht um den In-App-Kaufschlüssel und nicht um Ihr Apple-ID-Passwort.",
        link1: "Verwenden von App Store Verbinden Sie API",
        link2: "Öffnen Sie App Store Verbinden",
      },
      "android-signing": {
        title: "Richten Sie die Release-Signierung ein",
        p1: "Google Play lehnt ein mit dem Debug-Keystore signiertes Bundle ab, daher benötigt das Projekt einen eigenen Upload-Keystore. Bewahren Sie den Schlüsselspeicher und seine Passwörter an einem sicheren Ort auf. Wenn Sie sie verlieren, können Sie die App nicht aktualisieren.",
        p2: "Generieren Sie eine mit keytool, fügen Sie dann eine Release-SigningConfig hinzu, die auf die StoreFile in android/app/build.gradle verweist, und verwenden Sie sie aus dem Release-Build-Typ.",
        p3: "Amble weigert sich zu erstellen, solange nur die Debug-Vorlagenkonfiguration vorhanden ist, da das resultierende Bundle nicht akzeptiert würde.",
        link1: "Expo lokale Anmeldeinformationen",
        link2: "Android App-Signierung",
      },
      "android-toolchain": {
        title: "Installieren Sie die Build-Tools Android.",
        p1: "Ein Release-Build benötigt ein JDK und das Android SDK. Android Studio installiert beides in einem Schritt.",
        p2: "Android Studio legt ANDROID_HOME für Sie fest. Wenn Sie das SDK auf andere Weise installiert haben, legen Sie ANDROID_HOME oder ANDROID_SDK_ROOT fest, damit Gradle es finden kann.",
        p3: "Amble verwendet den Gradle-Wrapper des Projekts wieder, sodass Sie Gradle nicht separat installieren müssen.",
        link1: "Installieren Sie Android Studio",
      },
      "ios-build": {
        title: "Erstellen Sie iOS auf diesem Mac",
        p1: "Apple verlangt, dass iOS Builds von einem Mac signiert und hochgeladen werden. Amble führt den Build hier aus und lädt dann die App Store .ipa hoch.",
        p2: "Installieren Sie Xcode und seine Befehlszeilentools, öffnen Sie Xcode einmal und melden Sie sich mit Ihrer Apple-ID an. Amble verwendet die automatische Signatur von Xcode, sodass Sie keine Zertifikate oder Profile exportieren müssen.",
        p3: "Amble erhöht expo.ios.buildNumber vor jeder Veröffentlichung, sodass App Store Connect einen wiederholten Upload akzeptiert. Der App Store Connect-Schlüssel lädt den Build hoch; es unterschreibt es nicht.",
        link1: "Fastlane-Codesign",
        link2: "Expo Build-Einführung",
      },
      "build-android": {
        title: "Erstellen Sie das Bundle und laden Sie es hoch",
        p1: "Amble erweitert expo.android.versionCode, generiert das native Projekt, wenn es fehlt, und führt den Gradle-Release-Build für Sie aus.",
        p2: "Der Build erzeugt eine .aab unter android/app/build/outputs/bundle/release/app-release.aab.",
        p3: "Uploads beginnen auf dem internen Track als Entwurfsversion. Führen Sie die Hochstufung in die Produktion als separaten, bewussten Schritt durch, sobald Sie es getestet haben.",
        link1: "Google Play Release-Tracks",
      },
    },
  },
  id: {
    title: "Menerbitkan",
    unavailable:
      "Penerbitan tidak tersedia untuk koneksi ini. Minta pemilik komputer untuk mengizinkan Publikasikan.",
    trigger: {
      label: "Publikasikan proyek ini",
      text: "Menerbitkan",
    },
    header: {
      fallbackProject: "Proyek ini",
      fallbackComputer: "komputer yang dipilih",
    },
    destination: {
      heading: "Di mana Anda ingin mempublikasikannya?",
      current: "Tujuan: {{target}}",
    },
    steps: {
      setup: "Penyiapan",
      review: "Tinjauan",
      publish: "Menerbitkan",
    },
    store: {
      group: "Toko",
      androidTagline: "Android",
      iosTagline: "iPhone dan iPad",
      openPlayConsole: "Buka Google Play Konsol",
      openAppStoreConnect: "Buka App Store Hubungkan",
    },
    disconnected: {
      title: "Hubungkan ke komputer Anda",
      description:
        "Penerbitan berjalan di komputer Anda. Hubungkan kembali untuk melanjutkan; pengaturan Anda disimpan di sini.",
    },
    source: {
      label: "Bangun dari",
      saved: "Default Anda untuk proyek ini disimpan di perangkat ini.",
      locked: "Menyinkronkan ruang kerja saat ini di Mac ini",
      currentTitle: "Ruang kerja saat ini",
      currentHint: "Gunakan file yang sedang Anda kerjakan sekarang.",
      branchTitle: "Cabang yang berbeda",
      branchHint:
        "Alihkan ruang kerja ini ke cabang yang dipilih sebelum membangun. Komit perubahan lokal terlebih dahulu.",
    },
    branch: {
      loading: "Mencari cabang...",
      none: "Proyek ini tidak memiliki cabang git, jadi tidak ada yang bisa dirilis. Hubungkan ke git terlebih dahulu, atau publikasikan pohon saat ini.",
      chooseLabel: "Pilih cabang tempat rilisnya",
      searchPlaceholder: "Cari cabang",
      noMatch: "Tidak ada cabang yang cocok",
      choose: "Pilih cabang",
    },
    status: {
      done: "Selesai",
      manual: "Langkah manual",
      todo: "Untuk melakukan",
    },
    consent: {
      title: "Baca konfigurasi proyek ini?",
      body: "Publish dapat memeriksa identitas aplikasi dan pengaturan rilis hanya dengan menjalankan kode konfigurasi proyek ini. Amble menanyakan proyek ini sekali dan lagi kapan app.config.js atau app.config.ts berubah.",
      action: "Baca konfigurasi",
    },
    link: {
      openDocs: "Buka dokumen",
      openFailed:
        "Tidak dapat membuka browser Anda. Buka {{url}} secara manual.",
      storeOpenFailed:
        "Tidak dapat membuka toko. Buka {{url}} di browser Anda.",
    },
    entry: {
      saving: "Penghematan...",
      androidIdLabel: "Google Play nama paket",
      iosIdLabel: "App Store pengidentifikasi bundel",
      saveAppId: "Simpan ID aplikasi",
      appIdHint:
        "ID permanen ini menghubungkan build ke listingan toko Anda. Gunakan ID yang sama dengan aplikasi Anda yang sudah ada, atau pilih salah satu untuk aplikasi baru.",
      credentialPlaceholder: "Tempel konten kunci JSON",
      credentialHint:
        "Kunci ini memungkinkan komputer Anda mengunggah ke akun toko Anda. Itu tetap di komputer itu dan tidak dikomit.",
      credentialLabel: "Simpan kredensial JSON",
      saveKey: "Simpan kunci",
    },
    prereq: {
      helpLabel: "Bantuan dengan {{label}}",
      next: "Berikutnya: {{fix}}",
      openGuide: "Buka panduan",
      moreDetail: "Lebih detailnya",
      lessDetail: "Kurang detail",
      installing: "Memasang...",
      back: "Kembali",
      whatIsNeeded: "Apa yang dibutuhkan",
    },
    running: {
      title: "Membangun dan mengunggah…",
      body: "Komputer Anda sedang menyiapkan build yang ditandatangani dan mengirimkannya ke {{store}}. Proses ini dapat memakan waktu beberapa menit.",
      keepRunning:
        "Biarkan Amble dan komputer Anda tetap berjalan. Anda dapat menutup sheet ini dan kembali untuk melihat hasilnya.",
    },
    uncertain: {
      title: "Menunggu kepastian",
      checkStore: "Periksa toko",
      resolved: "Saya sudah memeriksanya — rilis telah dihentikan",
    },
    failed: {
      title: "Penerbitan perlu mendapat perhatian",
      saved:
        "Pengaturan Anda disimpan. Memeriksa lagi tidak akan memulai unggahan lainnya.",
      retry: "Periksa dan coba lagi",
    },
    setup: {
      finish_other: "Selesaikan penyiapan · {{count}} tersisa",
      oneMore: "Satu langkah lagi sebelum dipublikasikan",
      completeOnce:
        "Selesaikan ini sekali. Amble akan menggunakan kembali pengaturan yang Anda simpan untuk pembaruan di masa mendatang.",
      updating: "Memperbarui penyiapan…",
      checking: "Memeriksa penyiapan…",
      showingLast:
        "Menampilkan pemeriksaan terakhir saat Amble memeriksa perubahan.",
      checklist: "Daftar periksa pengaturan",
      checkAgain: "Periksa lagi",
      saving: "Menyimpan penyiapan…",
      incomplete: "Penyiapan tidak lengkap",
      reconnect: "Hubungkan kembali ke komputer Anda",
      remaining_other: "{{count}} langkah penyiapan tersisa",
      continueToReview: "Lanjutkan meninjau",
    },
    result: {
      title: "Berhasil diunggah",
      ios: "Build Anda siap diproses di App Store Connect. Tinjau di sana sebelum merilisnya.",
      another: "Publikasikan pembaruan lainnya",
      done: "Selesai",
    },
    ready: {
      title: "Siap dipublikasikan",
      titleUpdate: "Siap mempublikasikan pembaruan",
      settings:
        "Pengaturan yang Anda simpan sudah siap. Tinjau tujuannya, lalu publikasikan.",
      chooseTrack: "Pilih jalur rilis di langkah berikutnya",
      storeProcessing: "Pemrosesan toko",
      fromBranch: "Dari cabang {{branch}}",
      fromWorkspace: "Dari ruang kerja Anda saat ini, termasuk perubahan lokal",
      versionBump: "Versi Android akan ditingkatkan untuk unggahan ini.",
      androidNext:
        "Lanjutkan memilih lagu Anda dan tinjau rilisnya. Belum ada yang diunggah.",
      iosNext:
        "Publikasikan build dan unggah aplikasi Anda untuk pemrosesan penyimpanan.",
    },
    review: {
      heading: "Pilih rilis Anda",
      intro:
        "Tinjau siapa yang dapat menerima build ini sebelum Anda mempublikasikannya.",
      trackLabel: "Google Play jalur",
      afterUpload: "Setelah diunggah",
      internalOnly:
        "Komputer ini hanya mendukung draf internal. Perbarui Amble di komputer untuk memilih trek lain atau mengirimkan rilis.",
      draftTitle: "Simpan sebagai draf",
      draftHint: "Selesaikan rilis di Konsol Play.",
      submitTitle: "Kirim rilis",
      submitHint: "Rilis setelah pemeriksaan wajib Google.",
      ack: "Saya memahami bahwa ini mengirimkan rilis produksi publik, yang dapat tersedia setelah persetujuan Google Play.",
      confirmDraft: "Unggah draf",
      confirmSubmit: "Kirim rilis",
      confirmProduction: "Kirimkan rilis produksi",
      confirmIos: "Lakukan pelepasan",
      backToReview: "Kembali ke ulasan",
      effectIos:
        "Penerbitan membuat App Store .ipa di Mac ini dan mengunggahnya untuk diproses di App Store Connect.",
      effectIosUpload:
        "Bangunan Anda akan diunggah untuk diproses di App Store Connect.",
      effectDraft:
        "Penerbitan membuat dan mengunggah draf. Itu tidak menjadikan aplikasi Anda publik.",
      effectSubmit:
        "Google Play mungkin memerlukan peninjauan atau penyiapan tambahan sebelum rilis ini tersedia.",
    },
    tracks: {
      internal: "Pengujian dalaman",
      alpha: "Pengujian tertutup",
      beta: "Pengujian terbuka",
      production: "Produksi",
      internalHint: "Penguji internal Anda",
      alphaHint: "Grup pengujian yang Anda pilih",
      betaHint: "Siapa pun yang memenuhi syarat untuk mengikuti tes Anda",
      productionHint: "Audiens Google Play Anda",
    },
    summary: {
      destination: "Tujuan",
      googlePlayTrack: "Google Play · {{track}}",
      appId: "ID Aplikasi",
      appIdMissing: "Tidak dilaporkan oleh komputer ini",
      version: "Versi saat ini",
      versionCode: "Kode versi saat ini",
      atBuild: "Ditentukan oleh proyek pada waktu pembangunan",
      willIncrement:
        "Proses rilis proyek meningkatkan kode versi sebelum dibuat. Kode terakhir dikonfirmasi oleh build.",
      staticNote:
        "Nilai versi berasal dari konfigurasi proyek statis. Pengaturan build dinamis dapat menimpanya.",
      buildSource: "Membangun sumber",
      branchValue: "Cabang: {{branch}}",
      workspaceValue: "Ruang kerja saat ini",
      workspaceBranchValue: "Ruang kerja saat ini · {{branch}}",
      dirty:
        "Ruang kerja Anda memiliki perubahan yang belum dikomit. Pembangunan ruang kerja saat ini menyertakannya.",
      release: "Melepaskan",
      releaseIos: "Unggah untuk App Store Pemrosesan koneksi",
      releaseDraft: "Draf · tidak dirilis ke pengguna",
      releaseSubmit: "Kirim · tunduk pada Google Play peninjauan",
      androidNote:
        "Listingan toko, screenshot, negara, dan grup penguji yang ada tetap seperti yang dikonfigurasi di Konsol Play. Rilis produksi yang dikirimkan menargetkan audiens yang dikonfigurasi secara penuh, bukan persentase bertahap.",
      iosNote:
        "Tinjau persyaratan pembuatan dan pengiriman yang diproses di App Store Connect sebelum rilis.",
    },
    androidResult: {
      draft:
        "Build Anda adalah draf di track {{track}}. Ini belum dipublikasikan. Tinjau dan rilis di Google Play Konsol.",
      submitted:
        "Bangunan Anda telah dikirimkan ke {{track}}. Google Play tinjauan, pengaturan penerbitan, dan kelayakan pelacakan menentukan kapan tersedia. Periksa statusnya di Google Play Konsol.",
    },
    messages: {
      signing:
        "Penandatanganan gagal. Periksa konfigurasi penandatanganan rilis aplikasi dan kunci upload, lalu tinjau dan coba lagi.",
      access:
        "Tujuan menolak akses. Periksa akun toko, kunci tersimpan, dan izin penerbitan, lalu tinjau dan coba lagi.",
      build:
        "Pembuatan gagal. Perbaiki kesalahan pembangunan proyek di komputer Anda, lalu tinjau dan coba lagi.",
      stopped:
        "Penerbitan dihentikan sebelum selesai. Periksa pembuatan proyek dan pengaturan tujuan di komputer Anda, lalu tinjau dan coba lagi.",
      connectFirst:
        "Hubungkan ke komputer Anda, lalu periksa lagi. Pengaturan Anda disimpan.",
      releaseUnconfirmed:
        "Komputer ini tidak dapat mengonfirmasi tujuan rilis yang dipilih. Perbarui Amble di komputer dan periksa lagi sebelum dipublikasikan.",
      checkFailed:
        "Tidak dapat memeriksa proyek ini. Hubungkan kembali ke komputer Anda dan periksa lagi. Tidak ada penerbitan yang dimulai.",
      saveFailed:
        "Tidak dapat menyimpan informasi ini. Sambungkan kembali ke komputer Anda dan coba simpan lagi.",
      consentFailed:
        "Tidak dapat membaca konfigurasi proyek ini. Sambungkan kembali ke komputer Anda dan coba lagi.",
      installing: "Memasang alat unggah di komputer Anda…",
      installUnconfirmed:
        "Tidak dapat mengonfirmasi pemasangan. Periksa persyaratan sebelum mencoba menginstal lagi.",
      trackUnconfirmed:
        "Pengunggahan selesai, namun komputer tidak mengonfirmasi trek yang dipilih dan status rilis. Periksa Google Play Konsol sebelum memulai unggahan lainnya.",
      resultUnconfirmed:
        "Komputer belum mengkonfirmasi hasilnya. Rilisnya mungkin masih berjalan. Periksa toko dan komputer sebelum memulai pengunggahan lainnya.",
      appIdInvalid:
        "Gunakan ID aplikasi seperti com.perusahaananda.app. Setiap bagian harus diawali dengan huruf untuk Android.",
      keyTooLarge:
        "Kunci ini terlalu besar. Tempelkan hanya file kunci JSON toko.",
      keyIncomplete:
        "Tempelkan kunci JSON lengkap, termasuk kurung kurawal pembuka dan kurung kurawal penutup.",
      keyNotObject: "Tempel objek kunci JSON yang Anda unduh dari toko.",
      keyNeeds:
        "Kunci ini memerlukan {{fields}}. Periksa apakah Anda menyalin seluruh file.",
    },
    host: {
      appIdentity: "Identitas aplikasi",
      pushWork: "Dorong pekerjaan Anda",
      credentials: "{{store}} kredensial",
      androidProject: "Android proyek",
      androidTools: "Android alat pembuatan",
      releaseSigning: "Penandatanganan rilis",
      appleHardware: "perangkat keras Apple",
      iosBuild: "iOS membangun",
      identityOk: "Proyek ini diterbitkan sebagai {{identifier}}.",
      identityMissing:
        "Proyek ini belum memiliki pengidentifikasi bundel atau nama paket.",
      identityFixAndroid:
        "Setel expo.android.package di app.json (atau app.config.js), lalu periksa lagi.",
      identityFixIos:
        "Setel expo.ios.bundleIdentifier di app.json (atau app.config.js), lalu periksa lagi.",
      identityDynamic:
        "Identitas aplikasi proyek ini bergantung pada konfigurasi yang dapat dieksekusi.",
      identityDynamicFix:
        "Buka Publikasikan di klien Amble yang diperbarui untuk membaca konfigurasi proyek ini dan memeriksa rilisnya.",
      gitOk: "Pekerjaan Anda akan dikomit dan didorong ke {{target}}.",
      gitNoRemote: "Proyek ini tidak memiliki remote git untuk dijalankan.",
      gitNone: "Proyek ini tidak terhubung ke git.",
      gitFix:
        "Hubungkan proyek ke git remote, atau pilih untuk mempublikasikan pohon saat ini.",
      fastlaneOk: "Alat unggah, fastlane, diinstal di komputer ini.",
      fastlaneMissing: "Alat unggah, fastlane, tidak diinstal di komputer ini.",
      fastlaneFix:
        "Instal fastlane satu kali (gratis, open source), lalu periksa lagi. Jalankan: {{command}}",
      credentialsOk: "File kredensial {{store}} terhubung untuk proyek ini.",
      credentialsMissing:
        "Tidak ada kredensial {{store}} yang terhubung untuk proyek ini.",
      credentialsFix:
        "Letakkan {{file}} di .amble/store/ di dalam proyek, atau arahkan {{env}} ke sana. Jauhkan kredensial dari komitmen.",
      androidProjectGenerated: "Proyek asli Android dihasilkan.",
      androidProjectWillGenerate:
        "Proyek asli Android akan dibuat sebelum pembangunan.",
      toolsOk: "JDK dan Android SDK tersedia di komputer ini.",
      toolsMissing: "Alat pembangunan Android tidak tersedia di komputer ini.",
      toolsFix: "Instal JDK dan Android SDK, lalu periksa lagi.",
      signingOk:
        "Konfigurasi penandatanganan rilis dengan keystore unggahan sebenarnya telah disiapkan.",
      signingMissing:
        "Proyek ini belum menyiapkan penandatanganan rilis Android, sehingga build akan ditandatangani debug dan ditolak oleh Play.",
      signingFix:
        "Tambahkan SigningConfig rilis dengan keystore unggahan Anda (bukan debug.keystore) di Android/app/build.gradle.",
      hostOk: "Mac ini dapat menandatangani dan mengunggah versi iOS.",
      hostManual: "iOS build harus ditandatangani dan diunggah dari Mac.",
      hostFix:
        "Jalankan Amble di Mac untuk membuat dan mengunggah aplikasi ini.",
      iosReadyGenerated:
        "Xcode akan mengarsipkan dan mengekspor App Store .ipa. Proyek asli iOS dihasilkan.",
      iosReadyWillGenerate:
        "Xcode akan mengarsipkan dan mengekspor App Store .ipa. Proyek asli iOS akan dibuat sebelum pembangunan.",
      iosMissing:
        "Xcode dan alat baris perintahnya diperlukan untuk membuat dan menandatangani aplikasi iOS.",
      iosFix:
        "Instal Xcode, buka sekali, dan masuk dengan ID Apple Anda, lalu periksa lagi.",
      reasonNoIdentity:
        "Proyek ini belum memiliki pengidentifikasi bundel atau nama paketnya sendiri.",
      nextNoIdentity:
        "Tetapkan pengenal aplikasi di pengaturan proyek, lalu coba lagi.",
      reasonNoArtifact:
        "Belum ada bangunan yang ditandatangani untuk diserahkan.",
      nextNoArtifact:
        "Bangun artefak toko terlebih dahulu, lalu kirimkan file itu.",
      reasonArtifactMissing:
        "File build yang ditandatangani tidak dapat ditemukan.",
      nextArtifactMissing: "Bangun kembali artefak, lalu kirimkan file baru.",
      reasonNeedsMac:
        "iOS unggahan memerlukan perangkat keras Apple untuk mengirimkan build.",
      nextNeedsMac: "Jalankan ini di Mac. Lihat {{doc}}.",
      reasonNoFastlane:
        "Alat unggah toko, fastlane, tidak diinstal di komputer ini.",
      nextNoFastlane:
        "Instal fastlane satu kali (gratis, open source), lalu coba lagi.",
      nextConnectCredentials: "Hubungkan kredensial toko Anda, lalu coba lagi.",
      reasonConfigCode:
        "Identitas aplikasi proyek ini belum diperiksa karena konfigurasinya menjalankan kode proyek.",
      nextConfigCode:
        "Buka Publikasikan di klien Amble yang diperbarui untuk membaca konfigurasi proyek ini dan memeriksa rilisnya.",
      savedCredential:
        "Disimpan ke .amble/store/{{file}} di komputer ini. Itu tidak pernah diunggah ke Amble.",
      savedIdentityAndroid:
        "Disimpan {{identifier}} sebagai expo.android.package di app.json.",
      savedIdentityIos:
        "Disimpan {{identifier}} sebagai expo.ios.bundleIdentifier di app.json.",
      credentialNotJson:
        "Itu tidak sah JSON. Rekatkan seluruh file kunci, termasuk kurung kurawal.",
      credentialNotKey:
        "JSON itu bukan file kunci. Tempel objek yang Anda unduh.",
      credentialMissingFields:
        "Kunci ini tidak ada {{fields}}. Periksa apakah Anda mengunduh file yang benar.",
      noAppJson:
        "Tidak ada app.json yang ditemukan dalam proyek ini. Buat satu, atau atur identitas dengan app.config.js.",
      appJsonNotObject: "app.json tidak berisi objek JSON.",
      appJsonInvalid: "app.json tidak valid JSON. Perbaiki, lalu coba lagi.",
    },
    screenshots: {
      prepare: "1. Siapkan tes tangkapan layar",
      iosOne:
        "Di Mac, buat proyek asli iOS jika diperlukan. Di Xcode, buat target Tes UI dan bagikan skemanya.",
      iosTwo:
        "Tambahkan SnapshotHelper.swift Fastlane dan pengujian starter ke target tersebut. Edit Snapfile dengan jalur ios/*.xcworkspace Anda, skema bersama, dan nama simulator yang diinstal. Tes ini memanggil setupSnapshot sebelum diluncurkan dan menangkap layar beranda; tambahkan navigasi untuk lebih banyak layar.",
      androidOne:
        "Hasilkan proyek asli Android terlebih dahulu. Untuk Expo, jalankan npx expo prebuild --platform android. Langkah ini tidak mengunggah rilis.",
      androidTwo:
        "Tambahkan dependensi screengrab dan AndroidX test, AndroidJUnitRunner dan debug izin tangkapan layar yang dijelaskan dalam panduan ini. Atur paket dan MainActivity di tes starter.",
      androidThree:
        "Bangun aplikasi debug dan pengujian instrumentasi dengan tugas pengujian assembleDebug assembleAndroidGradle. Tetapkan app_package_name, app_apk_path, dan tes_apk_path di Screengrabfile, lalu mulai emulator atau sambungkan perangkat resmi.",
      preview:
        "Pratinjau setiap starter sebelum membuatnya. File yang ada dipertahankan. Regenerasi folder asli dapat menghapus tes; simpan pengaturan Anda di kontrol sumber.",
      openGuide: "Buka panduan pengaturan Fastlane",
      linkFailed:
        "Tidak dapat membuka panduan. Periksa koneksi browser Anda dan coba lagi.",
      captureFrame: "2. Tangkap · 3. Bingkai (opsional)",
      captureText:
        "Capture menjalankan pengujian Anda dengan lokal dan perangkat yang dikonfigurasi. Pembingkaian menggunakan ImageMagick dan mengunduh bingkai perangkat saat pertama kali dijalankan. iOS gambar dalam fastlane/tangkapan layar; Android gambar berada di fastlane/metadata/android.",
      reviewUse: "4. Tinjau dan gunakan dalam daftar toko",
      reviewIos:
        "Tinjau gambar yang diambil di Mac. Di Unggah, aktifkan Unggah tangkapan layar saat mengunggah ke App Store Connect. Gambar berbingkai App Store memerlukan Framefile.json dengan latar belakang dan dimensi keluaran yang diperlukan penyimpanan.",
      reviewAndroid:
        "Tinjau gambar yang diambil di komputer, lalu tambahkan ke daftar Google Play Anda di Konsol Play. Tindakan rilis Amble] Android mengunggah build; tangkapan layar dan perubahan daftar tetap ada di Konsol Play.",
    },
    guide: {
      "app-identity": {
        title: "Tetapkan identitas aplikasi",
        p1: "Setiap rilis toko memerlukan pengidentifikasi bundel proyek sendiri (Apple) atau nama paket (Google Play). Itu harus cocok dengan aplikasi yang sudah Anda buat di toko.",
        p2: "Di app.json, setel expo.android.package untuk Google Play dan expo.ios.bundleIdentifier untuk App Store. Jangan menggunakan kembali identitas aplikasi lain.",
        p3: "Setelah mengaturnya, jalankan build baru sehingga pengenal dimasukkan ke dalam aplikasi.",
        link1: "Expo referensi konfigurasi aplikasi",
      },
      "git-source": {
        title: "Lepaskan dari cabang",
        p1: "Menerbitkan pohon saat ini tidak memerlukan git. Melepaskan dari suatu cabang memerlukan proyek untuk menjadi repositori git dengan cabang tersebut tersedia: Amble beralih ke cabang tersebut, lalu membangun status komitmennya.",
        p2: "Amble tidak pernah berpindah cabang saat pohon yang berfungsi memiliki perubahan yang tidak dikomit. Komit atau sembunyikan terlebih dahulu, atau publikasikan pohon saat ini.",
        p3: "Kredensial toko Anda tetap berada di .amble/ di dalam proyek; Amble tidak pernah memasukkannya ke dalam komit.",
        link1: "Git kendali jarak jauh",
      },
      "install-fastlane": {
        title: "Instal jalur cepat",
        p1: "fastlane adalah alat sumber terbuka gratis yang mengunggah bangunan yang Anda tandatangani ke Google Play atau App Store Connect. Ini berjalan di komputer Anda dan tidak memerlukan akun Amble.",
        p2: "Ini berjalan pada Ruby 3.1 atau lebih baru. Di macOS rute paling sederhana adalah Homebrew, yang menghadirkan Ruby-nya sendiri: jalankan brew install fastlane. Di mana pun Ruby sudah terinstal, jalankan gem install fastlane.",
        p3: "Konfirmasikan bahwa ini berfungsi dengan fastlane --version, lalu kembali dan periksa lagi. Amble dapat menjalankan instalasi untuk Anda ketika menemukan manajer paket yang didukung.",
        link1: "panduan pemasangan fastlane",
        link2: "proyek jalur cepat (MIT)",
      },
      "play-credentials": {
        title: "Hubungkan Google Play",
        p1: "Buka Konsol Play, buka Detail akun, dan catat ID proyek Google Cloud yang tercantum di sana.",
        p2: "Dalam proyek Google Cloud tersebut, aktifkan Google Play Android Pengembang API, lalu buat akun layanan dan unduh kunci JSON-nya.",
        p3: "Di Konsol Play, buka Pengguna dan izin, lalu undang email akun layanan. Berikan izin rilis.",
        p4: "Simpan JSON yang diunduh sebagai .amble/store/play-service-account.json di dalam proyek, atau arahkan variabel lingkungan SUPPLY_JSON_KEY ke sana. Jauhkan file ini dari komitmen.",
        p5: "Anda dapat memverifikasi kunci dengan menjalankan fastlane validasi_play_store_json_key json_key:<path>.",
        link1: "pengaturan Fastlane Play",
        link2: "Buka Google Play Konsol",
      },
      "apple-credentials": {
        title: "Hubungkan App Store Hubungkan",
        p1: "Di App Store Connect, buka Pengguna dan Akses, lalu Integrasi, lalu App Store Connect API, dan buat Kunci Tim dengan akses unggah.",
        p2: "Catat Issuer ID dan Key ID, lalu download file .p8. Apple mengizinkan Anda mengunduhnya hanya sekali, jadi simpanlah dengan aman.",
        p3: "Gabungkan key_id, issuer_id dan konten .p8 menjadi satu file JSON. Simpan sebagai .amble/store/asc-api-key.json, atau arahkan ASC_API_KEY_PATH ke sana.",
        p4: "Ini adalah kunci unggah. Ini bukan kunci Pembelian Dalam Aplikasi dan bukan kata sandi ID Apple Anda.",
        link1: "Menggunakan App Store Hubungkan API",
        link2: "Buka App Store Hubungkan",
      },
      "android-signing": {
        title: "Siapkan penandatanganan rilis",
        p1: "Google Play menolak bundel yang ditandatangani dengan keystore debug, sehingga proyek memerlukan keystore unggahannya sendiri. Simpan keystore dan kata sandinya di tempat yang aman; kehilangannya berarti Anda tidak dapat memperbarui aplikasi.",
        p2: "Hasilkan dengan keytool, lalu tambahkan rilis SigningConfig yang menunjuk ke storeFile di Android/app/build.gradle dan gunakan dari tipe build rilis.",
        p3: "Amble menolak untuk membangun ketika hanya konfigurasi debug template yang ada, karena bundel yang dihasilkan tidak akan diterima.",
        link1: "Expo kredensial lokal",
        link2: "Android penandatanganan aplikasi",
      },
      "android-toolchain": {
        title: "Instal alat pembangunan Android",
        p1: "Versi rilis memerlukan JDK dan Android SDK. Android Studio menginstal keduanya dalam satu langkah.",
        p2: "Android Studio menetapkan ANDROID_HOME untuk Anda. Jika Anda memasang SDK dengan cara lain, setel ANDROID_HOME atau ANDROID_SDK_ROOT agar Gradle dapat menemukannya.",
        p3: "Amble menggunakan kembali pembungkus Gradle proyek, sehingga Anda tidak perlu menginstal Gradle secara terpisah.",
        link1: "Instal Android Studio",
      },
      "ios-build": {
        title: "Bangun iOS di Mac ini",
        p1: "Apple mengharuskan iOS build untuk ditandatangani dan diunggah dari Mac. Amble menjalankan build di sini, lalu mengunggah App Store .ipa.",
        p2: "Instal Xcode dan alat baris perintahnya, buka Xcode sekali, dan masuk dengan ID Apple Anda. Amble menggunakan penandatanganan otomatis Xcode, jadi Anda tidak perlu mengekspor sertifikat atau profil.",
        p3: "Amble menambah expo.ios.buildNumber sebelum setiap rilis sehingga App Store Connect menerima unggahan berulang. Kunci App Store Connect mengunggah build; itu tidak menandatanganinya.",
        link1: "perancangan kode fastlane",
        link2: "Expo membangun pengenalan",
      },
      "build-android": {
        title: "Bangun dan unggah bundelnya",
        p1: "Amble menggantikan expo.android.versionCode, menghasilkan proyek asli ketika tidak ada, dan menjalankan versi rilis Gradle untuk Anda.",
        p2: "Build menghasilkan .aab di bawah Android/app/build/outputs/bundle/release/app-release.aab.",
        p3: "Pengunggahan dimulai di jalur internal sebagai rilis draf. Promosikan ke produksi sebagai langkah terpisah dan disengaja setelah Anda mengujinya.",
        link1: "Google Play merilis lagu",
      },
    },
  },
  it: {
    title: "Pubblicare",
    unavailable:
      "La pubblicazione non è disponibile per questa connessione. Chiedi al proprietario del computer di consentire la pubblicazione.",
    trigger: {
      label: "Pubblica questo progetto",
      text: "Pubblicare",
    },
    header: {
      fallbackProject: "Questo progetto",
      fallbackComputer: "il computer selezionato",
    },
    destination: {
      heading: "Dove vuoi pubblicare?",
      current: "Destinazione: {{target}}",
    },
    steps: {
      setup: "Configurazione",
      review: "Revisione",
      publish: "Pubblicare",
    },
    store: {
      group: "Negozio",
      androidTagline: "Android",
      iosTagline: "iPhone e iPad",
      openPlayConsole: "Apri la Console Google Play.",
      openAppStoreConnect: "Apri App Store Connetti",
    },
    disconnected: {
      title: "Collegati al tuo computer",
      description:
        "La pubblicazione viene eseguita sul tuo computer. Riconnettiti per continuare; le tue impostazioni vengono mantenute qui.",
    },
    source: {
      label: "Costruisci da",
      saved:
        "L'impostazione predefinita per questo progetto è salvata su questo dispositivo.",
      locked: "Area di lavoro corrente sincronizzata su questo Mac",
      currentTitle: "Area di lavoro attuale",
      currentHint: "Usa i file su cui stai lavorando adesso.",
      branchTitle: "Un ramo diverso",
      branchHint:
        "Passa questo spazio di lavoro al ramo selezionato prima di costruire. Effettuare prima le modifiche locali.",
    },
    branch: {
      loading: "Alla ricerca di filiali...",
      none: "Questo progetto non ha rami git, quindi non c'è nulla da cui rilasciare. Collegalo prima a git o pubblica l'albero corrente.",
      chooseLabel: "Scegli un ramo da cui rilasciare",
      searchPlaceholder: "Cerca filiali",
      noMatch: "Nessun ramo corrispondente",
      choose: "Scegli un ramo",
    },
    status: {
      done: "Fatto",
      manual: "Passaggio manuale",
      todo: "Fare",
    },
    consent: {
      title: "Leggi la configurazione di questo progetto?",
      body: "La pubblicazione può controllare l'identità dell'app e le impostazioni di rilascio solo eseguendo il codice di configurazione di questo progetto. Amble richiede una volta questo progetto e un'altra volta quando app.config.js o app.config.ts cambia.",
      action: "Leggi la configurazione",
    },
    link: {
      openDocs: "Apri documenti",
      openFailed: "Impossibile aprire il browser. Apri {{url}} manualmente.",
      storeOpenFailed:
        "Impossibile aprire il negozio. Apri {{url}} nel tuo browser.",
    },
    entry: {
      saving: "Risparmio...",
      androidIdLabel: "Google Play nome del pacchetto",
      iosIdLabel: "App Store identificatore del pacchetto",
      saveAppId: "Save app ID",
      appIdHint:
        "Questo ID permanente collega le build alla tua scheda dello Store. Utilizza lo stesso ID della tua app esistente o scegline uno per una nuova app.",
      credentialPlaceholder: "Incolla il contenuto della chiave JSON.",
      credentialHint:
        "Questa chiave consente al tuo computer di caricare sul tuo account del negozio. Rimane su quel computer e viene tenuto fuori dai commit.",
      credentialLabel: "Credenziali del negozio JSON",
      saveKey: "Salva chiave",
    },
    prereq: {
      helpLabel: "Help with {{label}}",
      next: "Successivo: {{fix}}",
      openGuide: "Apri la guida",
      moreDetail: "More detail",
      lessDetail: "Meno dettagli",
      installing: "Installazione...",
      back: "Indietro",
      whatIsNeeded: "Cosa è necessario",
    },
    running: {
      title: "Creazione e caricamento…",
      body: "Il tuo computer sta preparando la build firmata e la sta inviando a {{store}}. L'operazione può richiedere diversi minuti.",
      keepRunning:
        "Mantieni Amble e il tuo computer in funzione. Puoi chiudere questo foglio e tornare per vedere il risultato.",
    },
    uncertain: {
      title: "Waiting for confirmation",
      checkStore: "Check the store",
      resolved: "Ho controllato: il rilascio è stato interrotto",
    },
    failed: {
      title: "L’editoria ha bisogno di attenzione",
      saved:
        "Your settings are saved. Ricontrollando non verrà avviato un altro caricamento.",
      retry: "Check and try again",
    },
    setup: {
      finish_one: "Termina la configurazione · {{count}} rimanenti",
      finish_other: "Termina la configurazione · {{count}} rimanenti",
      oneMore: "Ancora un passo prima della pubblicazione",
      completeOnce:
        "Complete these once. Amble riutilizzerà le impostazioni salvate per aggiornamenti futuri.",
      updating: "Updating setup…",
      checking: "Checking setup…",
      showingLast:
        "Mostra l'ultimo controllo mentre Amble verifica le modifiche.",
      checklist: "Setup checklist",
      checkAgain: "Ricontrolla",
      saving: "Saving setup…",
      incomplete: "Setup is incomplete",
      reconnect: "Riconnettiti al computer",
      remaining_one: "{{count}} passaggio di configurazione rimanente",
      remaining_other: "{{count}} passaggi di configurazione rimanenti",
      continueToReview: "Continue to review",
      finish_many: "Termina la configurazione · {{count}} rimanenti",
      remaining_many: "{{count}} passaggi di configurazione rimanenti",
    },
    result: {
      title: "Uploaded successfully",
      ios: "La tua build è pronta per l'elaborazione in App Store Connect. Rivedilo lì prima di rilasciarlo.",
      another: "Publish another update",
      done: "Fatto",
    },
    ready: {
      title: "Ready to publish",
      titleUpdate: "Pronto per pubblicare un aggiornamento",
      settings:
        "Le tue impostazioni salvate sono pronte. Controlla la destinazione, quindi pubblica.",
      chooseTrack: "Scegli un percorso di rilascio nel passaggio successivo",
      storeProcessing: "Elaborazione del negozio",
      fromBranch: "From branch {{branch}}",
      fromWorkspace:
        "Dall'area di lavoro corrente, comprese le modifiche locali",
      versionBump:
        "La versione Android verrà aumentata per questo caricamento.",
      androidNext:
        "Continua a scegliere la tua traccia e rivedi la release. Nothing is uploaded yet.",
      iosNext:
        "Pubblica build e carica la tua app per l'elaborazione nello store.",
    },
    review: {
      heading: "Choose your release",
      intro: "Controlla chi può ricevere questa build prima di pubblicarla.",
      trackLabel: "Google Play track",
      afterUpload: "Dopo il caricamento",
      internalOnly:
        "Questo computer supporta solo le bozze interne. Aggiorna Amble sul computer per scegliere un'altra traccia o inviare una pubblicazione.",
      draftTitle: "Save as draft",
      draftHint: "Completa il rilascio in Play Console.",
      submitTitle: "Submit release",
      submitHint: "Rilascio dopo i controlli richiesti da Google.",
      ack: "Comprendo che questo invia una versione di produzione pubblica, che può diventare disponibile dopo l'approvazione di Google Play.",
      confirmDraft: "Upload draft",
      confirmSubmit: "Submit release",
      confirmProduction: "Invia la versione di produzione",
      confirmIos: "Make release",
      backToReview: "Torna alla recensione",
      effectIos:
        "La pubblicazione crea il file App Store .ipa su questo Mac e lo carica per l'elaborazione in App Store Connect.",
      effectIosUpload:
        "La tua build verrà caricata per l'elaborazione in App Store Connect.",
      effectDraft:
        "La pubblicazione crea e carica una bozza. Non rende pubblica la tua app.",
      effectSubmit:
        "Google Play potrebbe richiedere una revisione o una configurazione aggiuntiva prima che questa versione diventi disponibile.",
    },
    tracks: {
      internal: "Test interni",
      alpha: "Test chiuso",
      beta: "Test aperti",
      production: "Produzione",
      internalHint: "I tuoi tester interni",
      alphaHint: "I tuoi gruppi di test selezionati",
      betaHint: "Chiunque sia idoneo a partecipare al tuo test",
      productionHint: "Il tuo Google Play pubblico",
    },
    summary: {
      destination: "Destinazione",
      googlePlayTrack: "Google Play · {{track}}",
      appId: "ID dell'app",
      appIdMissing: "Non segnalato da questo computer",
      version: "Versione attuale",
      versionCode: "Codice della versione corrente",
      atBuild: "Determinato dal progetto in fase di costruzione",
      willIncrement:
        "Il processo di rilascio del progetto aumenta il codice della versione prima della creazione. Il codice finale è confermato dal build.",
      staticNote:
        "I valori della versione provengono dalla configurazione statica del progetto. Le impostazioni di build dinamiche possono sovrascriverle.",
      buildSource: "Costruisci fonte",
      branchValue: "Filiale: {{branch}}",
      workspaceValue: "Area di lavoro attuale",
      workspaceBranchValue: "Area di lavoro attuale · {{branch}}",
      dirty:
        "L'area di lavoro presenta modifiche non confermate. Una build dell'area di lavoro corrente li include.",
      release: "Pubblicazione",
      releaseIos: "Carica per App Store Elaborazione connessione",
      releaseDraft: "Bozza · non rilasciata agli utenti",
      releaseSubmit: "Invia · soggetto a Google Play revisione",
      androidNote:
        "La scheda dello Store, gli screenshot, i paesi e i gruppi di tester esistenti rimangono configurati in Play Console. Una versione di produzione inviata è destinata all'intero pubblico configurato, non a una percentuale graduale.",
      iosNote:
        "Esaminare i requisiti di compilazione e invio elaborati in App Store Connect prima del rilascio.",
    },
    androidResult: {
      draft:
        "La tua build è una bozza sul percorso {{track}}. Non è ancora pubblico. Rivedilo e rilascialo nella Google Play Console.",
      submitted:
        "La tua build è stata inviata a {{track}}. Google Play la revisione, le impostazioni di pubblicazione e l'idoneità al monitoraggio determinano quando diventa disponibile. Controllane lo stato nella Google Play Console.",
    },
    messages: {
      signing:
        "Firma non riuscita. Controlla la configurazione della firma della versione dell'app e la chiave di caricamento, quindi controlla e riprova.",
      access:
        "La destinazione ha rifiutato l'accesso. Controlla l'account del negozio, la chiave salvata e le autorizzazioni di pubblicazione, quindi controlla e riprova.",
      build:
        "Creazione non riuscita. Correggi gli errori di compilazione del progetto sul tuo computer, quindi rivedi e riprova.",
      stopped:
        "La pubblicazione è stata interrotta prima del completamento. Controlla le impostazioni di creazione e destinazione del progetto sul tuo computer, quindi controlla e riprova.",
      connectFirst:
        "Connettiti al computer, quindi controlla di nuovo. Le tue impostazioni vengono salvate.",
      releaseUnconfirmed:
        "Questo computer non è riuscito a confermare la destinazione di rilascio selezionata. Aggiorna Amble sul computer e ricontrolla prima di pubblicare.",
      checkFailed:
        "Impossibile controllare questo progetto. Riconnettiti al computer e controlla di nuovo. Non è stata avviata alcuna pubblicazione.",
      saveFailed:
        "Impossibile salvare queste informazioni. Riconnettiti al computer e prova a salvare nuovamente.",
      consentFailed:
        "Impossibile leggere la configurazione di questo progetto. Riconnettiti al computer e riprova.",
      installing:
        "Installazione dello strumento di caricamento sul tuo computer…",
      installUnconfirmed:
        "Impossibile confermare l'installazione. Verificare i requisiti prima di provare a eseguire nuovamente l'installazione.",
      trackUnconfirmed:
        "Il caricamento è terminato, ma il computer non ha confermato la traccia selezionata e lo stato di rilascio. Controlla la Google Play Console prima di iniziare un altro caricamento.",
      resultUnconfirmed:
        "Il computer non ha confermato il risultato. Il rilascio potrebbe essere ancora in corso. Controlla il negozio e il computer prima di iniziare un altro caricamento.",
      appIdInvalid:
        "Utilizza un ID app come com.tuaazienda.app. Ciascuna parte deve iniziare con una lettera per Android.",
      keyTooLarge:
        "Questa chiave è troppo grande. Incolla solo il file chiave JSON del negozio.",
      keyIncomplete:
        "Incolla la chiave JSON completa, comprese le parentesi graffe di apertura e chiusura.",
      keyNotObject:
        "Incolla l'oggetto chiave JSON che hai scaricato dallo store.",
      keyNeeds:
        "Questa chiave richiede {{fields}}. Controlla di aver copiato l'intero file.",
    },
    host: {
      appIdentity: "Identità dell'app",
      pushWork: "Spingi il tuo lavoro",
      credentials: "{{store}} credenziali",
      androidProject: "Android progetto",
      androidTools: "Android creare strumenti",
      releaseSigning: "Firma del rilascio",
      appleHardware: "Hardware Apple",
      iosBuild: "iOS costruire",
      identityOk: "Questo progetto pubblica come {{identifier}}.",
      identityMissing:
        "Questo progetto non ha ancora un identificatore di bundle o un nome di pacchetto.",
      identityFixAndroid:
        "Imposta expo.android.package in app.json (o app.config.js), quindi ricontrolla.",
      identityFixIos:
        "Imposta expo.ios.bundleIdentifier in app.json (o app.config.js), quindi controlla di nuovo.",
      identityDynamic:
        "L'identità dell'app di questo progetto dipende dalla configurazione dell'eseguibile.",
      identityDynamicFix:
        "Apri Pubblica in un client Amble aggiornato per leggere la configurazione di questo progetto e verificare la versione.",
      gitOk: "Il tuo lavoro verrà impegnato e inviato a {{target}}.",
      gitNoRemote: "Questo progetto non ha un telecomando Git a cui inviare.",
      gitNone: "Questo progetto non è connesso a Git.",
      gitFix:
        "Connetti il ​​progetto a un telecomando git o scegli di pubblicare l'albero corrente.",
      fastlaneOk:
        "Su questo computer è installato lo strumento di caricamento Fastlane.",
      fastlaneMissing:
        "Lo strumento di caricamento Fastlane non è installato su questo computer.",
      fastlaneFix:
        "Installa fastlane una volta (gratuito, open source), quindi controlla di nuovo. Esegui: {{command}}",
      credentialsOk:
        "Un file di credenziali {{store}} è connesso per questo progetto.",
      credentialsMissing:
        "Nessuna credenziale {{store}} connessa per questo progetto.",
      credentialsFix:
        "Inserisci {{file}} in .amble/store/ all'interno del progetto o punta {{env}} su di esso. Mantieni le credenziali fuori dai commit.",
      androidProjectGenerated: "Viene generato il progetto nativo Android.",
      androidProjectWillGenerate:
        "Il progetto nativo Android verrà generato prima della compilazione.",
      toolsOk: "Su questo computer sono disponibili un JDK e Android SDK.",
      toolsMissing:
        "Gli strumenti di creazione Android non sono disponibili su questo computer.",
      toolsFix: "Installa un JDK e l'SDK Android, quindi controlla di nuovo.",
      signingOk:
        "Viene configurata una configurazione di firma del rilascio con un archivio chiavi di caricamento reale.",
      signingMissing:
        "Per questo progetto non è impostata la firma della versione Android, pertanto una build verrebbe firmata per il debug e rifiutata da Play.",
      signingFix:
        "Aggiungi una release SignConfig con il tuo archivio chiavi di caricamento (non debug.keystore) in Android/app/build.gradle.",
      hostOk: "Questo Mac può firmare e caricare la build iOS.",
      hostManual: "iOS le build devono essere firmate e caricate da un Mac.",
      hostFix: "Esegui Amble su un Mac per creare e caricare questa app.",
      iosReadyGenerated:
        "Xcode archivierà ed esporterà il file App Store .ipa. Viene generato il progetto nativo iOS.",
      iosReadyWillGenerate:
        "Xcode archivierà ed esporterà il file App Store .ipa. Il progetto nativo iOS verrà generato prima della compilazione.",
      iosMissing:
        "Xcode e i suoi strumenti da riga di comando sono necessari per creare e firmare l'app iOS.",
      iosFix:
        "Installa Xcode, aprilo una volta e accedi con il tuo ID Apple, quindi controlla di nuovo.",
      reasonNoIdentity:
        "Questo progetto non ha ancora un proprio identificatore di bundle o un nome di pacchetto.",
      nextNoIdentity:
        "Imposta l'identificatore dell'app nelle impostazioni del progetto, quindi riprova.",
      reasonNoArtifact: "Non esiste ancora alcuna build firmata da inviare.",
      nextNoArtifact:
        "Crea prima un elemento del negozio, quindi invia il file.",
      reasonArtifactMissing: "Impossibile trovare il file di build firmato.",
      nextArtifactMissing:
        "Ricostruisci l'artefatto, quindi invia il nuovo file.",
      reasonNeedsMac:
        "iOS i caricamenti richiedono l'hardware Apple per consegnare la build.",
      nextNeedsMac: "Eseguilo su un Mac. Vedi {{doc}}.",
      reasonNoFastlane:
        "Lo strumento di caricamento del negozio, fastlane, non è installato su questo computer.",
      nextNoFastlane:
        "Installa fastlane una volta (gratuito, open source), quindi riprova.",
      nextConnectCredentials:
        "Connetti le credenziali del tuo negozio, quindi riprova.",
      reasonConfigCode:
        "L'identità dell'app di questo progetto non è stata verificata perché la sua configurazione esegue il codice del progetto.",
      nextConfigCode:
        "Apri Pubblica in un client Amble aggiornato per leggere la configurazione di questo progetto e verificare la versione.",
      savedCredential:
        "Salvato in .amble/store/{{file}} su questo computer. Non viene mai caricato su Amble.",
      savedIdentityAndroid:
        "Salvato {{identifier}} come expo.android.package in app.json.",
      savedIdentityIos:
        "Salvato {{identifier}} come expo.ios.bundleIdentifier in app.json.",
      credentialNotJson:
        "Questo non è valido JSON. Incolla l'intero file chiave, comprese le parentesi graffe.",
      credentialNotKey:
        "Quel JSON non è un file chiave. Incolla l'oggetto che hai scaricato.",
      credentialMissingFields:
        "Questa chiave manca {{fields}}. Controlla di aver scaricato il file giusto.",
      noAppJson:
        "Nessun app.json trovato in questo progetto. Creane uno o imposta l'identità con app.config.js.",
      appJsonNotObject: "app.json non contiene un oggetto JSON.",
      appJsonInvalid: "app.json non è valido JSON. Risolvilo, quindi riprova.",
    },
    screenshots: {
      prepare: "1. Preparare i test degli screenshot",
      iosOne:
        "Su un Mac, genera il progetto nativo iOS, se necessario. In Xcode, crea una destinazione del test dell'interfaccia utente e condividi il suo schema.",
      iosTwo:
        "Aggiungi SnapshotHelper.swift di Fastlane e il test iniziale a quella destinazione. Modifica lo Snapfile con il percorso ios/*.xcworkspace, lo schema condiviso e i nomi del simulatore installato. Il test chiama setupSnapshot prima del lancio e cattura la schermata iniziale; aggiungi la navigazione per più schermate.",
      androidOne:
        "Generare prima il progetto nativo Android. Per Expo, esegui npx expo prebuild --platform android. Questo passaggio non carica una versione.",
      androidTwo:
        "Aggiungi le dipendenze screengrab e AndroidX test, AndroidJUnitRunner e le autorizzazioni di debug degli screenshot descritte nella guida. Imposta il pacchetto e MainActivity nel test iniziale.",
      androidThree:
        "Crea l'app di debug e i test di strumentazione con le attività assembleDebug assembleAndroidTest di Gradle. Imposta app_package_name, app_apk_path e tests_apk_path nel file Screengrab, quindi avvia un emulatore o collega un dispositivo autorizzato.",
      preview:
        "Visualizza l'anteprima di ogni antipasto prima di crearlo. I file esistenti vengono conservati. La rigenerazione della cartella nativa può rimuovere i test; mantieni la configurazione nel controllo del codice sorgente.",
      openGuide: "Apri la guida all'installazione di Fastlane",
      linkFailed:
        "Impossibile aprire la guida. Controlla la connessione del browser e riprova.",
      captureFrame: "2. Cattura · 3. Inquadratura (opzionale)",
      captureText:
        "Capture esegue i test con le impostazioni locali e i dispositivi configurati. Il framing utilizza ImageMagick e scarica i frame del dispositivo alla prima esecuzione. iOS le immagini sono in corsia di sorpasso/screenshot; Android le immagini sono in fastlane/metadata/android.",
      reviewUse: "4. Revisione e utilizzo nella scheda dello Store",
      reviewIos:
        "Rivedi le immagini catturate sul Mac. In Carica, attiva Carica screenshot durante il caricamento su App Store Connect. Le immagini App Store incorniciate necessitano di un Framefile.json con uno sfondo e le dimensioni di output richieste dal negozio.",
      reviewAndroid:
        "Rivedi le immagini catturate sul computer, quindi aggiungile al tuo elenco Google Play in Play Console. L'azione di rilascio Android di Amble carica la build; lo screenshot e le modifiche all'elenco rimangono nella Play Console.",
    },
    guide: {
      "app-identity": {
        title: "Imposta l'identità dell'app",
        p1: "Ogni versione dello Store necessita dell'identificatore del bundle del progetto (Apple) o del nome del pacchetto (Google Play). Deve corrispondere all'app che hai già creato nello store.",
        p2: "In app.json, imposta expo.android.package per Google Play e expo.ios.bundleIdentifier per App Store. Non riutilizzare l'identità di un'altra app.",
        p3: "Dopo averlo impostato, esegui una nuova build in modo che l'identificatore venga inserito nell'app.",
        link1: "Expo riferimento alla configurazione dell'app",
      },
      "git-source": {
        title: "Rilascio da un ramo",
        p1: "La pubblicazione dell'albero corrente non richiede git. Il rilascio da un ramo richiede che il progetto sia un repository git con quel ramo disponibile: Amble passa al ramo, quindi crea il suo stato impegnato.",
        p2: "Amble non cambia mai ramo mentre l'albero di lavoro ha modifiche non confermate. Prima salvali o memorizzali oppure pubblica invece l'albero corrente.",
        p3: "Le credenziali del tuo negozio rimangono in .amble/ all'interno del progetto; Amble non li include mai in un commit.",
        link1: "Git telecomandi",
      },
      "install-fastlane": {
        title: "Installa la corsia veloce",
        p1: "fastlane è lo strumento gratuito e open source che carica la tua build firmata su Google Play o App Store Connect. Funziona sul tuo computer e non richiede alcun account Amble.",
        p2: "Funziona su Ruby 3.1 o successivo. Su macOS il percorso più semplice è Homebrew, che porta il proprio Ruby: esegui brew install fastlane. Ovunque Ruby sia già installato, esegui gem install fastlane.",
        p3: "Conferma che abbia funzionato con fastlane --version, quindi torna indietro e controlla di nuovo. Amble può eseguire l'installazione per te quando trova un gestore di pacchetti supportato.",
        link1: "guida all'installazione di fastlane",
        link2: "progetto corsia veloce (MIT)",
      },
      "play-credentials": {
        title: "Connetti Google Play",
        p1: "Apri Play Console, vai a Dettagli account e prendi nota dell'ID progetto Google Cloud elencato lì.",
        p2: "Nel progetto Google Cloud, abilita lo sviluppatore Google Play Android API, quindi crea un account di servizio e scarica la relativa chiave JSON.",
        p3: "In Play Console, apri Utenti e autorizzazioni e invita l'e-mail dell'account di servizio. Concedergli i permessi di rilascio.",
        p4: "Salva il JSON scaricato come .amble/store/play-service-account.json all'interno del progetto o punta la variabile di ambiente SUPPLY_JSON_KEY su di esso. Mantieni questo file fuori dai commit.",
        p5: "Puoi verificare la chiave con fastlane run validate_play_store_json_key json_key:<path>.",
        link1: "configurazione fastlane Play",
        link2: "Apri la Console Google Play.",
      },
      "apple-credentials": {
        title: "Connetti App Store Connetti",
        p1: "In App Store Connect, apri Utenti e accesso, quindi Integrazioni, quindi App Store Connect API e crea una chiave team con accesso al caricamento.",
        p2: "Annota l'ID dell'emittente e l'ID della chiave, quindi scarica il file .p8. Apple ti consente di scaricarlo solo una volta, quindi tienilo al sicuro.",
        p3: "Combina key_id, issuer_id e il contenuto di .p8 in un unico file JSON. Salvalo come .amble/store/asc-api-key.json o puntalo su ASC_API_KEY_PATH.",
        p4: "Questa è una chiave di caricamento. Non è la chiave di acquisto in-app e non la password del tuo ID Apple.",
        link1: "Utilizzando App Store Connetti API",
        link2: "Apri App Store Connetti",
      },
      "android-signing": {
        title: "Configura la firma della versione",
        p1: "Google Play rifiuta un bundle firmato con il keystore di debug, quindi il progetto necessita del proprio keystore di caricamento. Conservare il keystore e le relative password in un luogo sicuro; perderli significa che non puoi aggiornare l'app.",
        p2: "Generane uno con keytool, quindi aggiungi una release SignatureConfig che punti allo storeFile in android/app/build.gradle e utilizzala dal tipo di build di rilascio.",
        p3: "Amble rifiuta di compilare mentre è presente solo la configurazione di debug del modello, perché il pacchetto risultante non verrebbe accettato.",
        link1: "Expo credenziali locali",
        link2: "Android firma dell'app",
      },
      "android-toolchain": {
        title: "Installa gli strumenti di creazione Android.",
        p1: "Una build di rilascio necessita di un JDK e dell'SDK Android. Android Studio li installa entrambi in un unico passaggio.",
        p2: "Android Studio imposta ANDROID_HOME per te. Se hai installato l'SDK in un altro modo, imposta ANDROID_HOME o ANDROID_SDK_ROOT in modo che Gradle possa trovarlo.",
        p3: "Amble riutilizza il wrapper Gradle del progetto, quindi non è necessario installare Gradle separatamente.",
        link1: "Installa AndroidStudio",
      },
      "ios-build": {
        title: "Costruisci iOS su questo Mac",
        p1: "Apple richiede che le build iOS siano firmate e caricate da un Mac. Amble esegue la build qui, quindi carica il file App Store .ipa.",
        p2: "Installa Xcode e i suoi strumenti da riga di comando, apri Xcode una volta e accedi con il tuo ID Apple. Amble utilizza la firma automatica di Xcode, quindi non è necessario esportare certificati o profili.",
        p3: "Amble aggiunge expo.ios.buildNumber prima di ogni rilascio in modo che App Store Connect accetti un caricamento ripetuto. La chiave App Store Connect carica la build; non lo firma.",
        link1: "coprogettazione fastlane",
        link2: "Expo costruisci l'introduzione",
      },
      "build-android": {
        title: "Crea e carica il pacchetto",
        p1: "Amble esegue il bump di expo.android.versionCode, genera il progetto nativo quando manca ed esegue la build di rilascio di Gradle per te.",
        p2: "La build produce un .aab in android/app/build/outputs/bundle/release/app-release.aab.",
        p3: "I caricamenti iniziano nel percorso interno come bozza di rilascio. Promuovilo alla produzione come passaggio separato e deliberato dopo averlo testato.",
        link1: "Google Play tracce di rilascio",
      },
    },
  },
  pl: {
    title: "Publikować",
    unavailable:
      "Publikowanie nie jest dostępne w przypadku tego połączenia. Poproś właściciela komputera o zezwolenie na publikację.",
    trigger: {
      label: "Opublikuj ten projekt",
      text: "Publikować",
    },
    header: {
      fallbackProject: "Ten projekt",
      fallbackComputer: "wybrany komputer",
    },
    destination: {
      heading: "Gdzie chcesz publikować?",
      current: "Miejsce docelowe: {{target}}",
    },
    steps: {
      setup: "Konfiguracja",
      review: "Przegląd",
      publish: "Publikować",
    },
    store: {
      group: "Sklep",
      androidTagline: "Android",
      iosTagline: "iPhone'a i iPada",
      openPlayConsole: "Otwórz konsolę Google Play.",
      openAppStoreConnect: "Otwórz App Store Połącz",
    },
    disconnected: {
      title: "Połącz się z komputerem",
      description:
        "Publikowanie odbywa się na Twoim komputerze. Połącz się ponownie, aby kontynuować; Twoje ustawienia są tutaj przechowywane.",
    },
    source: {
      label: "Buduj z",
      saved:
        "Twoje ustawienia domyślne dla tego projektu są zapisane na tym urządzeniu.",
      locked: "Zsynchronizowano bieżący obszar roboczy na tym komputerze Mac",
      currentTitle: "Bieżący obszar roboczy",
      currentHint: "Użyj plików, nad którymi teraz pracujesz.",
      branchTitle: "Inna gałąź",
      branchHint:
        "Przed rozpoczęciem budowy przełącz ten obszar roboczy na wybraną gałąź. Najpierw zatwierdź zmiany lokalne.",
    },
    branch: {
      loading: "Szukam gałęzi...",
      none: "Ten projekt nie ma gałęzi git, więc nie ma z czego zwalniać. Najpierw połącz go z git lub opublikuj bieżące drzewo.",
      chooseLabel: "Wybierz gałąź, z której chcesz zwolnić",
      searchPlaceholder: "Szukaj oddziałów",
      noMatch: "Brak pasujących gałęzi",
      choose: "Wybierz oddział",
    },
    status: {
      done: "Gotowe",
      manual: "Krok ręczny",
      todo: "Zrobić",
    },
    consent: {
      title: "Przeczytaj konfigurację tego projektu?",
      body: "Publish może sprawdzić tożsamość aplikacji i ustawienia wersji tylko poprzez uruchomienie kodu konfiguracyjnego tego projektu. Amble pyta raz o ten projekt i ponownie, gdy zmieni się app.config.js lub app.config.ts.",
      action: "Przeczytaj konfigurację",
    },
    link: {
      openDocs: "Otwórz dokumenty",
      openFailed: "Nie można otworzyć przeglądarki. Otwórz {{url}} ręcznie.",
      storeOpenFailed:
        "Nie udało się otworzyć sklepu. Otwórz {{url}} w swojej przeglądarce.",
    },
    entry: {
      saving: "Oszczędność...",
      androidIdLabel: "Google Play nazwa pakietu",
      iosIdLabel: "App Store identyfikator pakietu",
      saveAppId: "Zapisz identyfikator aplikacji",
      appIdHint:
        "Ten stały identyfikator łączy kompilacje z informacjami o aplikacji. Użyj tego samego identyfikatora, co istniejąca aplikacja, lub wybierz go dla nowej aplikacji.",
      credentialPlaceholder: "Wklej zawartość klucza JSON.",
      credentialHint:
        "Ten klucz umożliwia przesyłanie danych z komputera na konto w sklepie. Pozostaje na tym komputerze i nie podlega zatwierdzeniom.",
      credentialLabel: "Dane logowania do sklepu JSON",
      saveKey: "Zapisz klucz",
    },
    prereq: {
      helpLabel: "Pomoc z {{label}}",
      next: "Dalej: {{fix}}",
      openGuide: "Otwórz przewodnik",
      moreDetail: "Więcej szczegółów",
      lessDetail: "Mniej szczegółów",
      installing: "Instaluję...",
      back: "Wstecz",
      whatIsNeeded: "Co jest potrzebne",
    },
    running: {
      title: "Tworzenie i przesyłanie…",
      body: "Twój komputer przygotowuje podpisaną kompilację i wysyła ją do {{store}}. Może to potrwać kilka minut.",
      keepRunning:
        "Utrzymuj Amble i swój komputer w działaniu. Możesz zamknąć ten arkusz i wrócić, aby zobaczyć wynik.",
    },
    uncertain: {
      title: "Czekam na potwierdzenie",
      checkStore: "Sprawdź sklep",
      resolved: "Sprawdziłem – wydawanie zostało zatrzymane",
    },
    failed: {
      title: "Publikowanie wymaga uwagi",
      saved:
        "Twoje ustawienia zostały zapisane. Ponowne sprawdzenie nie spowoduje rozpoczęcia kolejnego przesyłania.",
      retry: "Sprawdź i spróbuj ponownie",
    },
    setup: {
      finish_one: "Zakończ konfigurację · Pozostało {{count}}.",
      finish_other: "Zakończ konfigurację · Pozostało {{count}}.",
      oneMore: "Jeszcze jeden krok przed publikacją",
      completeOnce:
        "Ukończ je raz. Amble ponownie wykorzysta zapisane ustawienia do przyszłych aktualizacji.",
      updating: "Aktualizuję konfigurację…",
      checking: "Sprawdzam konfigurację…",
      showingLast:
        "Wyświetlanie ostatniego sprawdzenia podczas Amble sprawdzania zmian.",
      checklist: "Lista kontrolna konfiguracji",
      checkAgain: "Sprawdź ponownie",
      saving: "Zapisuję konfigurację…",
      incomplete: "Konfiguracja jest niekompletna",
      reconnect: "Połącz się ponownie z komputerem",
      remaining_one: "{{count}} pozostały krok konfiguracji",
      remaining_other: "{{count}} pozostałe kroki konfiguracji",
      continueToReview: "Kontynuuj recenzję",
      finish_few: "Zakończ konfigurację · Pozostało {{count}}.",
      finish_many: "Zakończ konfigurację · Pozostało {{count}}.",
      remaining_few: "{{count}} pozostałe kroki konfiguracji",
      remaining_many: "{{count}} pozostałe kroki konfiguracji",
    },
    result: {
      title: "Przesłano pomyślnie",
      ios: "Twoja kompilacja jest gotowa do przetworzenia w App Store Connect. Przejrzyj go tam przed publikacją.",
      another: "Opublikuj kolejną aktualizację",
      done: "Gotowe",
    },
    ready: {
      title: "Gotowe do publikacji",
      titleUpdate: "Gotowy do opublikowania aktualizacji",
      settings:
        "Twoje zapisane ustawienia są gotowe. Sprawdź miejsce docelowe, a następnie opublikuj.",
      chooseTrack: "W następnym kroku wybierz ścieżkę wydania",
      storeProcessing: "Przetwarzanie sklepu",
      fromBranch: "Z oddziału {{branch}}",
      fromWorkspace:
        "Z bieżącego obszaru roboczego, łącznie ze zmianami lokalnymi",
      versionBump: "Wersja Android zostanie zwiększona dla tego przesłania.",
      androidNext:
        "Kontynuuj wybór utworu i przejrzyj wydanie. Nic nie zostało jeszcze przesłane.",
      iosNext:
        "Publish kompiluje i przesyła aplikację do przetwarzania w sklepie.",
    },
    review: {
      heading: "Wybierz swoje wydanie",
      intro: "Przed opublikowaniem sprawdź, kto może otrzymać tę kompilację.",
      trackLabel: "Google Play utwór",
      afterUpload: "Po przesłaniu",
      internalOnly:
        "Ten komputer obsługuje tylko wersje robocze wewnętrzne. Zaktualizuj Amble na komputerze, aby wybrać inny utwór lub przesłać wydanie.",
      draftTitle: "Zapisz jako wersję roboczą",
      draftHint: "Dokończ publikację w Konsoli Play.",
      submitTitle: "Prześlij wydanie",
      submitHint: "Zwolnij po wymaganej kontroli Google.",
      ack: "Rozumiem, że dotyczy to publicznej wersji produkcyjnej, która może zostać udostępniona po zatwierdzeniu Google Play.",
      confirmDraft: "Prześlij wersję roboczą",
      confirmSubmit: "Prześlij wydanie",
      confirmProduction: "Prześlij wersję produkcyjną",
      confirmIos: "Dokonaj uwolnienia",
      backToReview: "Powrót do recenzji",
      effectIos:
        "Publishing tworzy plik App Store .ipa na tym komputerze Mac i przesyła go do przetworzenia w App Store Connect.",
      effectIosUpload:
        "Twoja kompilacja zostanie przesłana do przetworzenia w App Store Connect.",
      effectDraft:
        "Publishing tworzy i przesyła wersję roboczą. Nie powoduje to upublicznienia Twojej aplikacji.",
      effectSubmit:
        "Google Play może wymagać sprawdzenia lub dodatkowej konfiguracji, zanim ta wersja będzie dostępna.",
    },
    tracks: {
      internal: "Testy wewnętrzne",
      alpha: "Zamknięte testy",
      beta: "Otwarte testy",
      production: "Produkcja",
      internalHint: "Twoi wewnętrzni testerzy",
      alphaHint: "Wybrane przez Ciebie grupy testowe",
      betaHint:
        "Każdy, kto kwalifikuje się do przyłączenia się do Twojego testu",
      productionHint: "Twoi Google Play odbiorcy",
    },
    summary: {
      destination: "Miejsce docelowe",
      googlePlayTrack: "Google Play · {{track}}",
      appId: "Identyfikator aplikacji",
      appIdMissing: "Nie zgłoszone przez ten komputer",
      version: "Aktualna wersja",
      versionCode: "Aktualny kod wersji",
      atBuild: "Określane przez projekt w czasie kompilacji",
      willIncrement:
        "Proces wydawania projektu zwiększa kod wersji przed kompilacją. Ostateczny kod jest potwierdzany przez kompilację.",
      staticNote:
        "Wartości wersji pochodzą ze statycznej konfiguracji projektu. Ustawienia kompilacji dynamicznej mogą je zastąpić.",
      buildSource: "Źródło kompilacji",
      branchValue: "Oddział: {{branch}}",
      workspaceValue: "Bieżący obszar roboczy",
      workspaceBranchValue: "Bieżący obszar roboczy · {{branch}}",
      dirty:
        "Twój obszar roboczy zawiera niezatwierdzone zmiany. Zawiera je kompilacja bieżącego obszaru roboczego.",
      release: "Uwolnienie",
      releaseIos: "Prześlij dla App Store Przetwarzanie połączenia",
      releaseDraft: "Wersja robocza · nie udostępniona użytkownikom",
      releaseSubmit: "Prześlij · z zastrzeżeniem Google Play recenzji",
      androidNote:
        "Istniejące informacje o aplikacji, zrzuty ekranu, kraje i grupy testerów pozostają takie same, jak skonfigurowane w Konsoli Play. Przesłana wersja produkcyjna jest skierowana do w pełni skonfigurowanych odbiorców, a nie do docelowej wartości procentowej.",
      iosNote:
        "Przejrzyj przetworzone wymagania dotyczące kompilacji i przesyłania w App Store Connect przed wydaniem.",
    },
    androidResult: {
      draft:
        "Twoja kompilacja jest wersją roboczą na ścieżce {{track}}. To jeszcze nie jest publiczne. Przejrzyj i opublikuj go w konsoli Google Play.",
      submitted:
        "Twoja kompilacja została przesłana do {{track}}. Google Play sprawdzanie, ustawienia publikowania i kwalifikowalność utworu określają, kiedy stanie się on dostępny. Sprawdź jego status w konsoli Google Play.",
    },
    messages: {
      signing:
        "Podpisanie nie powiodło się. Sprawdź konfigurację podpisywania wersji aplikacji i klucz przesyłania, a następnie przejrzyj i spróbuj ponownie.",
      access:
        "Miejsce docelowe odmówiło dostępu. Sprawdź konto sklepu, zapisany klucz i uprawnienia do publikowania, a następnie przejrzyj i spróbuj ponownie.",
      build:
        "Kompilacja nie powiodła się. Napraw błędy kompilacji projektu na swoim komputerze, a następnie sprawdź i spróbuj ponownie.",
      stopped:
        "Publikowanie zostało zatrzymane przed zakończeniem. Sprawdź ustawienia kompilacji projektu i miejsca docelowego na swoim komputerze, a następnie przejrzyj je i spróbuj ponownie.",
      connectFirst:
        "Połącz się z komputerem i sprawdź ponownie. Twoje ustawienia zostały zapisane.",
      releaseUnconfirmed:
        "Ten komputer nie mógł potwierdzić wybranego miejsca docelowego wydania. Zaktualizuj Amble na komputerze i sprawdź ponownie przed publikacją.",
      checkFailed:
        "Nie udało się sprawdzić tego projektu. Podłącz ponownie do komputera i sprawdź ponownie. Nie rozpoczęto publikacji.",
      saveFailed:
        "Nie udało się zapisać tych informacji. Połącz się ponownie z komputerem i spróbuj ponownie zapisać.",
      consentFailed:
        "Nie udało się odczytać konfiguracji tego projektu. Połącz się ponownie z komputerem i spróbuj ponownie.",
      installing: "Instalowanie narzędzia do przesyłania na komputerze…",
      installUnconfirmed:
        "Nie udało się potwierdzić instalacji. Przed ponowną próbą instalacji sprawdź wymagania.",
      trackUnconfirmed:
        "Przesyłanie zostało zakończone, ale komputer nie potwierdził wybranego utworu i stanu wydania. Sprawdź Google Play konsolę przed rozpoczęciem kolejnego przesyłania.",
      resultUnconfirmed:
        "Komputer nie potwierdził wyniku. Wydanie może nadal działać. Przed rozpoczęciem kolejnego przesyłania sprawdź sklep i komputer.",
      appIdInvalid:
        "Użyj identyfikatora aplikacji, takiego jak com.twojafirma.app. Każda część musi zaczynać się od litery oznaczającej Android.",
      keyTooLarge:
        "Ten klucz jest za duży. Wklej tylko plik klucza sklepu JSON.",
      keyIncomplete:
        "Wklej cały klucz JSON, łącznie z nawiasami otwierającymi i zamykającymi.",
      keyNotObject: "Wklej obiekt klucza JSON pobrany ze sklepu.",
      keyNeeds:
        "Ten klucz wymaga {{fields}}. Sprawdź, czy skopiowałeś cały plik.",
    },
    host: {
      appIdentity: "Tożsamość aplikacji",
      pushWork: "Pchnij swoją pracę",
      credentials: "{{store}} dane uwierzytelniające",
      androidProject: "Android projekt",
      androidTools: "Android narzędzia do budowania",
      releaseSigning: "Zwolnij podpisanie",
      appleHardware: "Sprzęt Apple",
      iosBuild: "iOS kompilacja",
      identityOk: "Ten projekt jest publikowany jako {{identifier}}.",
      identityMissing:
        "Ten projekt nie ma jeszcze identyfikatora ani nazwy pakietu.",
      identityFixAndroid:
        "Ustaw expo.android.package w app.json (lub app.config.js), a następnie sprawdź ponownie.",
      identityFixIos:
        "Ustaw expo.ios.bundleIdentifier w app.json (lub app.config.js), a następnie sprawdź ponownie.",
      identityDynamic:
        "Tożsamość aplikacji tego projektu zależy od konfiguracji pliku wykonywalnego.",
      identityDynamicFix:
        "Otwórz opcję Publikuj w zaktualizowanym kliencie Amble, aby przeczytać konfigurację tego projektu i sprawdzić wersję.",
      gitOk: "Twoja praca zostanie zatwierdzona i przekazana do {{target}}.",
      gitNoRemote:
        "W tym projekcie nie ma pilota git, do którego można przekazać.",
      gitNone: "Ten projekt nie jest połączony z git.",
      gitFix:
        "Połącz projekt ze zdalnym git lub wybierz publikację bieżącego drzewa.",
      fastlaneOk:
        "Narzędzie do przesyłania, Fastlane, jest zainstalowane na tym komputerze.",
      fastlaneMissing:
        "Narzędzie do przesyłania Fastlane nie jest zainstalowane na tym komputerze.",
      fastlaneFix:
        "Zainstaluj raz Fastlane (bezpłatny, open source), a następnie sprawdź ponownie. Uruchom: {{command}}",
      credentialsOk:
        "Dla tego projektu podłączony jest plik danych uwierzytelniających {{store}}.",
      credentialsMissing:
        "Dla tego projektu nie są połączone żadne dane uwierzytelniające {{store}}.",
      credentialsFix:
        "Umieść {{file}} w .amble/store/ wewnątrz projektu lub wskaż {{env}} na niego. Trzymaj dane uwierzytelniające z dala od zatwierdzeń.",
      androidProjectGenerated: "Generowany jest projekt natywny Android.",
      androidProjectWillGenerate:
        "Projekt natywny Android zostanie wygenerowany przed kompilacją.",
      toolsOk: "Na tym komputerze dostępne są pakiety JDK i Android SDK.",
      toolsMissing:
        "Narzędzia do kompilacji Android nie są dostępne na tym komputerze.",
      toolsFix: "Zainstaluj JDK i Android SDK, a następnie sprawdź ponownie.",
      signingOk:
        "Skonfigurowano konfigurację podpisywania wersji z prawdziwym magazynem kluczy przesyłania.",
      signingMissing:
        "W tym projekcie nie skonfigurowano Android podpisywania wersji, więc kompilacja zostanie podpisana przez debugowanie i odrzucona przez Play.",
      signingFix:
        "Dodaj konfigurację podpisywania wersji z magazynem kluczy przesyłania (nie debug.keystore) w Android/app/build.gradle.",
      hostOk: "Ten komputer Mac może podpisywać i przesyłać kompilację iOS.",
      hostManual:
        "iOS kompilacje muszą zostać podpisane i przesłane z komputera Mac.",
      hostFix:
        "Uruchom Amble na komputerze Mac, aby zbudować i przesłać tę aplikację.",
      iosReadyGenerated:
        "Xcode zarchiwizuje i wyeksportuje plik App Store .ipa. Generowany jest projekt natywny iOS.",
      iosReadyWillGenerate:
        "Xcode zarchiwizuje i wyeksportuje plik App Store .ipa. Projekt natywny iOS zostanie wygenerowany przed kompilacją.",
      iosMissing:
        "Do zbudowania i podpisania aplikacji iOS potrzebny jest Xcode i jego narzędzia wiersza poleceń.",
      iosFix:
        "Zainstaluj Xcode, otwórz go raz i zaloguj się przy użyciu swojego Apple ID, a następnie sprawdź ponownie.",
      reasonNoIdentity:
        "Ten projekt nie ma jeszcze własnego identyfikatora pakietu ani nazwy pakietu.",
      nextNoIdentity:
        "Ustaw identyfikator aplikacji w ustawieniach projektu i spróbuj ponownie.",
      reasonNoArtifact: "Nie ma jeszcze podpisanej kompilacji do przesłania.",
      nextNoArtifact:
        "Najpierw utwórz artefakt sklepu, a następnie prześlij ten plik.",
      reasonArtifactMissing: "Nie można znaleźć podpisanego pliku kompilacji.",
      nextArtifactMissing: "Odbuduj artefakt, a następnie prześlij nowy plik.",
      reasonNeedsMac:
        "iOS przesyłanie wymaga sprzętu Apple, aby dostarczyć kompilację.",
      nextNeedsMac: "Uruchom to na komputerze Mac. Zobacz {{doc}}.",
      reasonNoFastlane:
        "Narzędzie do przesyłania do sklepu Fastlane nie jest zainstalowane na tym komputerze.",
      nextNoFastlane:
        "Zainstaluj raz Fastlane (bezpłatny, open source), a następnie spróbuj ponownie.",
      nextConnectCredentials:
        "Połącz dane logowania do sklepu i spróbuj ponownie.",
      reasonConfigCode:
        "Tożsamość aplikacji tego projektu nie została sprawdzona, ponieważ w jej konfiguracji uruchamiany jest kod projektu.",
      nextConfigCode:
        "Otwórz opcję Publikuj w zaktualizowanym kliencie Amble, aby przeczytać konfigurację tego projektu i sprawdzić wersję.",
      savedCredential:
        "Zapisano w pliku .amble/store/{{file}} na tym komputerze. Nigdy nie jest przesyłany do Amble.",
      savedIdentityAndroid:
        "Zapisano {{identifier}} jako expo.android.package w app.json.",
      savedIdentityIos:
        "Zapisano {{identifier}} jako expo.ios.bundleIdentifier w pliku app.json.",
      credentialNotJson:
        "To nie jest ważne JSON. Wklej cały plik klucza, łącznie z nawiasami klamrowymi.",
      credentialNotKey:
        "To JSON nie jest plikiem klucza. Wklej pobrany obiekt.",
      credentialMissingFields:
        "Brakuje tego klucza {{fields}}. Sprawdź, czy pobrałeś właściwy plik.",
      noAppJson:
        "W tym projekcie nie znaleziono pliku app.json. Utwórz go lub ustaw tożsamość za pomocą app.config.js.",
      appJsonNotObject: "app.json nie zawiera obiektu JSON.",
      appJsonInvalid:
        "app.json jest nieprawidłowy JSON. Napraw to i spróbuj ponownie.",
    },
    screenshots: {
      prepare: "1. Przygotuj testy zrzutów ekranu",
      iosOne:
        "W razie potrzeby na komputerze Mac wygeneruj natywny projekt iOS. W Xcode utwórz cel testu interfejsu użytkownika i udostępnij jego schemat.",
      iosTwo:
        "Dodaj plik SnapshotHelper.swift Fastlane i test startowy do tego celu. Edytuj plik Snapfile, podając ścieżkę ios/*.xcworkspace, udostępniony schemat i nazwy zainstalowanych symulatorów. Test wywołuje setupSnapshot przed uruchomieniem i przechwytuje ekran główny; dodaj nawigację dla większej liczby ekranów.",
      androidOne:
        "Najpierw wygeneruj projekt natywny Android. Dla Expo uruchom npx prebuild expo --platform Android. Ten krok nie powoduje przesłania wersji.",
      androidTwo:
        "Dodaj zależności testowe do zrzutu ekranu i AndroidX, AndroidJUnitRunner i uprawnienia do debugowania zrzutów ekranu opisane w przewodniku. Ustaw pakiet i MainActivity w teście startowym.",
      androidThree:
        "Twórz testy aplikacji do debugowania i oprzyrządowania za pomocą zadań assembleDebug assembleAndroidTest firmy Gradle. Ustaw nazwę_pakietu aplikacji, ścieżkę_apk_aplikacji i ścieżkę_testu_apk w pliku Screengrab, a następnie uruchom emulator lub podłącz autoryzowane urządzenie.",
      preview:
        "Wyświetl podgląd każdego startera przed jego utworzeniem. Istniejące pliki zostaną zachowane. Natywna regeneracja folderów może usunąć testy; zachowaj kontrolę nad konfiguracją źródła.",
      openGuide: "Otwórz przewodnik konfiguracji Fastlane",
      linkFailed:
        "Nie można otworzyć przewodnika. Sprawdź połączenie przeglądarki i spróbuj ponownie.",
      captureFrame: "2. Przechwytywanie · 3. Ramka (opcjonalnie)",
      captureText:
        "Program Capture uruchamia testy ze skonfigurowanymi ustawieniami regionalnymi i urządzeniami. Framing wykorzystuje ImageMagick i pobiera ramki urządzeń przy pierwszym uruchomieniu. iOS obrazy znajdują się w Fastlane/zrzutach ekranu; Android obrazy znajdują się w Fastlane/metadata/Android.",
      reviewUse: "4. Przejrzyj i użyj w informacjach o sklepie",
      reviewIos:
        "Przejrzyj przechwycone obrazy na komputerze Mac. W obszarze Przesyłanie włącz opcję Przesyłaj zrzuty ekranu podczas przesyłania do App Store Connect. Obrazy w ramkach App Store wymagają pliku Framefile.json z tłem i wymaganymi przez sklep wymiarami wyjściowymi.",
      reviewAndroid:
        "Przejrzyj przechwycone obrazy na komputerze, a następnie dodaj je do swojego Google Play wpisu w Konsoli Play. Akcja wydania Amble Android powoduje przesłanie kompilacji; zmiany zrzutu ekranu i listy pozostają w Konsoli Play.",
    },
    guide: {
      "app-identity": {
        title: "Ustaw tożsamość aplikacji",
        p1: "Każda wersja sklepu wymaga własnego identyfikatora pakietu projektu (Apple) lub nazwy pakietu (Google Play). Musi pasować do aplikacji, którą już utworzyłeś w sklepie.",
        p2: "W pliku app.json ustaw expo.android.package na Google Play i expo.ios.bundleIdentifier na App Store. Nie używaj ponownie tożsamości innej aplikacji.",
        p3: "Po ustawieniu uruchom nową kompilację, aby identyfikator został zapisany w aplikacji.",
        link1: "Expo informacje o konfiguracji aplikacji",
      },
      "git-source": {
        title: "Zwolnij z gałęzi",
        p1: "Publikowanie bieżącego drzewa nie wymaga gita. Wypuszczenie z gałęzi wymaga, aby projekt był repozytorium git z dostępną tą gałęzią: Amble przełącza do gałęzi, a następnie buduje jej zatwierdzony stan.",
        p2: "Amble nigdy nie przełącza gałęzi, gdy drzewo robocze zawiera niezatwierdzone zmiany. Najpierw zatwierdź je lub ukryj albo zamiast tego opublikuj bieżące drzewo.",
        p3: "Dane uwierzytelniające Twojego sklepu pozostają w pliku .amble/ wewnątrz projektu; Amble nigdy nie uwzględnia ich w zatwierdzeniu.",
        link1: "Git piloty",
      },
      "install-fastlane": {
        title: "Zainstaluj Fastlane",
        p1: "Fastlane to bezpłatne narzędzie typu open source, które przesyła podpisaną kompilację do Google Play lub App Store Connect. Działa na Twoim komputerze i nie wymaga konta Amble.",
        p2: "Działa na Ruby 3.1 lub nowszym. Na macOS najprostszą trasą jest Homebrew, który przynosi własny Ruby: uruchom brew install fastlane. Gdziekolwiek Ruby jest już zainstalowany, uruchom gem install fastlane.",
        p3: "Potwierdź, że zadziałało z fastlane --version, a następnie wróć i sprawdź ponownie. Amble może uruchomić instalację, gdy znajdzie obsługiwanego menedżera pakietów.",
        link1: "przewodnik instalacji Fastlane",
        link2: "projekt Fastlane (MIT)",
      },
      "play-credentials": {
        title: "Połącz Google Play",
        p1: "Otwórz Konsolę Play, przejdź do szczegółów konta i zanotuj podany tam identyfikator projektu Google Cloud.",
        p2: "W tym projekcie Google Cloud włącz Google Play Android Programistę API, następnie utwórz konto usługi i pobierz jego klucz JSON.",
        p3: "W Konsoli Play otwórz Użytkownicy i uprawnienia i zaproś e-mail do konta usługi. Przyznaj mu uprawnienia do zwalniania.",
        p4: "Zapisz pobrany plik JSON jako .amble/store/play-service-account.json w projekcie lub wskaż na niego zmienną środowiskową SUPPLY_JSON_KEY. Trzymaj ten plik z dala od zatwierdzeń.",
        p5: "Możesz zweryfikować klucz za pomocą szybkiego uruchomienia valid_play_store_json_key json_key:<path>.",
        link1: "Szybka konfiguracja gry",
        link2: "Otwórz konsolę Google Play.",
      },
      "apple-credentials": {
        title: "Połącz App Store Połącz",
        p1: "W App Store Connect otwórz Użytkownicy i dostęp, następnie Integracje, następnie App Store Connect API i utwórz klucz zespołu z dostępem do przesyłania.",
        p2: "Zanotuj identyfikator wystawcy i identyfikator klucza, a następnie pobierz plik .p8. Apple umożliwia pobranie go tylko raz, więc przechowuj go w bezpiecznym miejscu.",
        p3: "Połącz identyfikator_klucza, identyfikator_wystawcy i zawartość pliku .p8 w jeden plik JSON. Zapisz go jako .amble/store/asc-api-key.json lub wskaż na niego ASC_API_KEY_PATH.",
        p4: "To jest klucz przesyłania. Nie jest to klucz zakupów w aplikacji ani hasło Apple ID.",
        link1: "Korzystanie z App Store Połącz API",
        link2: "Otwórz App Store Połącz",
      },
      "android-signing": {
        title: "Skonfiguruj podpisywanie wersji",
        p1: "Google Play odrzuca pakiet podpisany za pomocą magazynu kluczy debugowania, więc projekt potrzebuje własnego magazynu kluczy przesyłania. Przechowuj magazyn kluczy i jego hasła w bezpiecznym miejscu; ich utrata oznacza, że ​​nie można zaktualizować aplikacji.",
        p2: "Wygeneruj go za pomocą narzędzia keytool, następnie dodaj konfigurację podpisywania wersji, która wskazuje plik storeFile w Android/app/build.gradle i użyj go z poziomu kompilacji wydania.",
        p3: "Amble odmawia kompilacji, gdy obecna jest tylko konfiguracja debugowania szablonu, ponieważ powstały pakiet nie zostałby zaakceptowany.",
        link1: "Expo dane uwierzytelniające lokalne",
        link2: "Android podpisywanie aplikacji",
      },
      "android-toolchain": {
        title: "Zainstaluj narzędzia do kompilacji Android.",
        p1: "Kompilacja wydania wymaga JDK i Android SDK. Android Studio instaluje oba w jednym kroku.",
        p2: "Android Studio ustawia dla Ciebie system ANDROID_HOME. Jeśli zainstalowałeś SDK w inny sposób, ustaw ANDROID_HOME lub ANDROID_SDK_ROOT, aby Gradle mógł go znaleźć.",
        p3: "Amble ponownie wykorzystuje opakowanie Gradle projektu, więc nie musisz instalować Gradle osobno.",
        link1: "Zainstaluj Android Studio",
      },
      "ios-build": {
        title: "Kompiluj iOS na tym komputerze Mac",
        p1: "Firma Apple wymaga podpisania i przesłania iOS kompilacji z komputera Mac. Amble uruchamia tutaj kompilację, a następnie przesyła App Store plik .ipa.",
        p2: "Zainstaluj Xcode i jego narzędzia wiersza poleceń, otwórz raz Xcode i zaloguj się przy użyciu swojego Apple ID. Amble korzysta z automatycznego podpisywania Xcode, więc nie musisz eksportować certyfikatów ani profili.",
        p3: "Amble podbija expo.ios.buildNumber przed każdą wersją, więc App Store Connect akceptuje powtórne przesyłanie. Klawisz App Store Connect przesyła kompilację; tego nie podpisze.",
        link1: "współprojektowanie Fastlane",
        link2: "Expo wprowadzenie do kompilacji",
      },
      "build-android": {
        title: "Zbuduj i prześlij pakiet",
        p1: "Amble podbija expo.android.versionCode, generuje projekt natywny, gdy go brakuje, i uruchamia kompilację wydania Gradle.",
        p2: "Kompilacja tworzy plik .aab w pliku android/app/build/outputs/bundle/release/app-release.aab.",
        p3: "Przesyłanie rozpoczyna się na ścieżce wewnętrznej jako wersja robocza. Promuj produkt do produkcji jako oddzielny, przemyślany krok po jego przetestowaniu.",
        link1: "Google Play wypuszcza utwory",
      },
    },
  },
  tr: {
    title: "Yayınla",
    unavailable:
      "Bu bağlantı için yayınlama kullanılamıyor. Bilgisayarın sahibinden Yayınlamaya izin vermesini isteyin.",
    trigger: {
      label: "Bu projeyi yayınla",
      text: "Yayınla",
    },
    header: {
      fallbackProject: "Bu proje",
      fallbackComputer: "seçilen bilgisayar",
    },
    destination: {
      heading: "Nerede yayınlamak istiyorsunuz?",
      current: "Hedef: {{target}}",
    },
    steps: {
      setup: "Kurulum",
      review: "İnceleme",
      publish: "Yayınla",
    },
    store: {
      group: "Mağaza",
      androidTagline: "Android",
      iosTagline: "iPhone ve iPad",
      openPlayConsole: "Google Play Konsolunu Aç",
      openAppStoreConnect: "App Store Bağlan'ı açın",
    },
    disconnected: {
      title: "Bilgisayarınıza bağlanın",
      description:
        "Yayınlama bilgisayarınızda çalışır. Devam etmek için yeniden bağlanın; ayarlarınız burada tutulur.",
    },
    source: {
      label: "Şuradan oluştur:",
      saved: "Bu proje için varsayılanınız bu cihaza kaydedildi.",
      locked: "Bu Mac'te senkronize edilmiş mevcut çalışma alanı",
      currentTitle: "Mevcut çalışma alanı",
      currentHint: "Şu anda üzerinde çalıştığınız dosyaları kullanın.",
      branchTitle: "Farklı bir şube",
      branchHint:
        "Oluşturmadan önce bu çalışma alanını seçilen şubeye değiştirin. Önce yerel değişiklikleri gerçekleştirin.",
    },
    branch: {
      loading: "Şube aranıyor...",
      none: "Bu projenin git şubesi yok, dolayısıyla yayınlanacak hiçbir şey yok. Önce onu git'e bağlayın veya mevcut ağacı yayınlayın.",
      chooseLabel: "Serbest bırakılacak bir şube seçin",
      searchPlaceholder: "Şube ara",
      noMatch: "Eşleşen şube yok",
      choose: "Bir şube seçin",
    },
    status: {
      done: "Bitti",
      manual: "Manuel adım",
      todo: "yapmak",
    },
    consent: {
      title: "Bu projenin yapılandırmasını okudunuz mu?",
      body: "Yayınlama, uygulama kimliğini kontrol edebilir ve ayarları yalnızca bu projenin yapılandırma kodunu çalıştırarak yayınlayabilir. Amble bu proje için bir kez sorar ve app.config.js veya app.config.ts değiştiğinde tekrar sorar.",
      action: "Yapılandırmayı oku",
    },
    link: {
      openDocs: "Dokümanları aç",
      openFailed: "Tarayıcınız açılamadı. {{url}}'ı manuel olarak açın.",
      storeOpenFailed:
        "Mağaza açılamadı. Tarayıcınızda {{url}} dosyasını açın.",
    },
    entry: {
      saving: "Kaydediliyor...",
      androidIdLabel: "Google Play paket adı",
      iosIdLabel: "App Store paket tanımlayıcı",
      saveAppId: "Uygulama kimliğini kaydet",
      appIdHint:
        "Bu kalıcı kimlik, yapıları mağaza girişinize bağlar. Mevcut uygulamanızla aynı kimliği kullanın veya yeni uygulama için bir tane seçin.",
      credentialPlaceholder: "JSON anahtar içeriğini yapıştırın",
      credentialHint:
        "Bu anahtar, bilgisayarınızın mağaza hesabınıza yükleme yapmasını sağlar. O bilgisayarda kalır ve taahhütlerin dışında tutulur.",
      credentialLabel: "Kimlik bilgilerini sakla JSON",
      saveKey: "Anahtarı kaydet",
    },
    prereq: {
      helpLabel: "{{label}} ile ilgili yardım",
      next: "Sonraki: {{fix}}",
      openGuide: "Kılavuzu aç",
      moreDetail: "Daha fazla detay",
      lessDetail: "Daha az ayrıntı",
      installing: "Yükleniyor...",
      back: "Geri",
      whatIsNeeded: "Neye ihtiyaç var",
    },
    running: {
      title: "Oluşturma ve yükleme…",
      body: "Bilgisayarınız imzalı yapıyı hazırlıyor ve onu {{store}} adresine gönderiyor. Bu birkaç dakika sürebilir.",
      keepRunning:
        "Amble ve bilgisayarınızı çalışır durumda tutun. Bu sayfayı kapatabilir ve sonucu görmek için geri dönebilirsiniz.",
    },
    uncertain: {
      title: "Onay bekleniyor",
      checkStore: "Mağazayı kontrol edin",
      resolved: "Kontrol ettim; sürüm durduruldu",
    },
    failed: {
      title: "Yayınlamaya dikkat edilmesi gerekiyor",
      saved:
        "Ayarlarınız kaydedildi. Tekrar kontrol etmek başka bir yüklemeyi başlatmayacaktır.",
      retry: "Kontrol edip tekrar deneyin",
    },
    setup: {
      finish_one: "Kurulumu bitir · {{count}} kaldı",
      finish_other: "Kurulumu bitir · {{count}} kaldı",
      oneMore: "Yayınlanmadan önce bir adım daha",
      completeOnce:
        "Bunları bir kez tamamlayın. Amble gelecekteki güncellemeler için kayıtlı ayarlarınızı yeniden kullanacak.",
      updating: "Kurulum güncelleniyor…",
      checking: "Kurulum kontrol ediliyor…",
      showingLast:
        "Amble değişiklikleri kontrol ederken son kontrol gösteriliyor.",
      checklist: "Kurulum kontrol listesi",
      checkAgain: "Yeniden denetle",
      saving: "Kurulum kaydediliyor…",
      incomplete: "Kurulum tamamlanmadı",
      reconnect: "Bilgisayarınıza yeniden bağlanın",
      remaining_one: "{{count}} kurulum adımı kaldı",
      remaining_other: "{{count}} kurulum adımı kaldı",
      continueToReview: "İncelemeye devam edin",
    },
    result: {
      title: "Başarıyla yüklendi",
      ios: "Yapınız App Store Connect'te işlenmeye hazır. Yayınlamadan önce orada inceleyin.",
      another: "Başka bir güncelleme yayınla",
      done: "Bitti",
    },
    ready: {
      title: "Yayınlanmaya hazır",
      titleUpdate: "Güncelleme yayınlamaya hazır",
      settings:
        "Kayıtlı ayarlarınız hazır. Hedefi inceleyin ve ardından yayınlayın.",
      chooseTrack: "Sonraki adımda bir yayın kanalı seçin",
      storeProcessing: "Mağaza işleme",
      fromBranch: "Şubeden {{branch}}",
      fromWorkspace:
        "Yerel değişiklikler de dahil olmak üzere mevcut çalışma alanınızdan",
      versionBump: "Bu yükleme için Android sürümü artırılacak.",
      androidNext:
        "Parçanızı seçmeye ve sürümü incelemeye devam edin. Henüz hiçbir şey yüklenmedi.",
      iosNext: "Yayınla, uygulamanızı mağazada işlemek üzere derler ve yükler.",
    },
    review: {
      heading: "Yayınınızı seçin",
      intro: "Yayınlamadan önce bu yapıyı kimlerin alabileceğini inceleyin.",
      trackLabel: "Google Play parça",
      afterUpload: "Yüklemeden sonra",
      internalOnly:
        "Bu bilgisayar yalnızca dahili taslakları destekler. Başka bir parça seçmek veya bir sürüm göndermek için bilgisayarda Amble güncelleyin.",
      draftTitle: "Taslak olarak kaydet",
      draftHint: "Sürümü Play Console'da tamamlayın.",
      submitTitle: "Sürümü gönder",
      submitHint: "Google'ın gerekli kontrollerinden sonra serbest bırakın.",
      ack: "Bunun, Google Play onayından sonra kullanıma sunulabilecek bir genel üretim sürümü sunduğunu anlıyorum.",
      confirmDraft: "Taslağı yükle",
      confirmSubmit: "Sürümü gönder",
      confirmProduction: "Üretim yayınını gönder",
      confirmIos: "Yayını yap",
      backToReview: "İncelemeye geri dön",
      effectIos:
        "Yayınlama, bu Mac'te App Store .ipa dosyasını oluşturur ve bunu App Store Connect'te işlenmek üzere yükler.",
      effectIosUpload:
        "Yapınız App Store Connect'te işlenmek üzere yüklenecek.",
      effectDraft:
        "Yayınlama bir taslak oluşturur ve yükler. Uygulamanızı herkese açık hale getirmez.",
      effectSubmit:
        "Google Play bu sürüm kullanıma sunulmadan önce inceleme veya ek kurulum gerektirebilir.",
    },
    tracks: {
      internal: "Dahili test",
      alpha: "Kapalı test",
      beta: "Açık test",
      production: "Üretme",
      internalHint: "Dahili test kullanıcılarınız",
      alphaHint: "Seçtiğiniz test gruplarınız",
      betaHint: "Testinize katılmaya uygun olan herkes",
      productionHint: "Google Play kitleniz",
    },
    summary: {
      destination: "Varış noktası",
      googlePlayTrack: "Google Play · {{track}}",
      appId: "Uygulama kimliği",
      appIdMissing: "Bu bilgisayar tarafından bildirilmedi",
      version: "Güncel sürüm",
      versionCode: "Geçerli sürüm kodu",
      atBuild: "İnşaat sırasında proje tarafından belirlenir",
      willIncrement:
        "Projenin yayınlanma süreci, oluşturulmadan önce sürüm kodunu artırır. Son kod derleme tarafından onaylanır.",
      staticNote:
        "Sürüm değerleri statik proje yapılandırmasından gelir. Dinamik derleme ayarları bunları geçersiz kılabilir.",
      buildSource: "Kaynak oluştur",
      branchValue: "Şube: {{branch}}",
      workspaceValue: "Mevcut çalışma alanı",
      workspaceBranchValue: "Mevcut çalışma alanı · {{branch}}",
      dirty:
        "Çalışma alanınızda kaydedilmemiş değişiklikler var. Geçerli bir çalışma alanı yapısı bunları içerir.",
      release: "Serbest bırakmak",
      releaseIos: "App Store Bağlantı işleme için yükle",
      releaseDraft: "Taslak · kullanıcılara yayınlanmadı",
      releaseSubmit: "Gönder · Google Play incelemeye tabidir",
      androidNote:
        "Mevcut mağaza girişi, ekran görüntüleri, ülkeler ve test kullanıcısı grupları Play Console'da yapılandırıldığı şekilde kalır. Gönderilen bir üretim sürümü, aşamalı bir yüzdeyi değil, yapılandırılmış hedef kitlenin tamamını hedefler.",
      iosNote:
        "Yayınlanmadan önce App Store Connect'te işlenen derleme ve gönderim gereksinimlerini gözden geçirin.",
    },
    androidResult: {
      draft:
        "Yapınız {{track}} yolundaki bir taslaktır. Henüz kamuya açıklanmadı. Google Play Konsolunda inceleyip yayınlayın.",
      submitted:
        "Derlemeniz {{track}} adresine gönderildi. Google Play inceleme, yayınlama ayarları ve uygunluğun izlenmesi, ne zaman kullanılabilir olacağını belirler. Google Play Konsolunda durumunu kontrol edin.",
    },
    messages: {
      signing:
        "İmzalama başarısız oldu. Uygulamanın sürüm imzalama yapılandırmasını ve yükleme anahtarını kontrol edin, ardından inceleyip tekrar deneyin.",
      access:
        "Hedef erişimi reddetti. Mağaza hesabını, kayıtlı anahtarı ve yayınlama izinlerini kontrol edin, ardından inceleyip tekrar deneyin.",
      build:
        "Derleme başarısız oldu. Projenin derleme hatalarını bilgisayarınızda düzeltin, ardından inceleyip tekrar deneyin.",
      stopped:
        "Yayınlama tamamlanmadan durduruldu. Bilgisayarınızdaki proje oluşturma ve hedef ayarlarını kontrol edin, ardından gözden geçirip tekrar deneyin.",
      connectFirst:
        "Bilgisayarınıza bağlanın ve tekrar kontrol edin. Ayarlarınız kaydedildi.",
      releaseUnconfirmed:
        "Bu bilgisayar seçilen sürüm hedefini doğrulayamadı. Bilgisayarda Amble dosyasını güncelleyin ve yayınlamadan önce tekrar kontrol edin.",
      checkFailed:
        "Bu proje kontrol edilemedi. Bilgisayarınıza tekrar bağlanıp tekrar kontrol edin. Yayına başlanmadı.",
      saveFailed:
        "Bu bilgi kaydedilemedi. Bilgisayarınıza yeniden bağlanın ve kaydetmeyi tekrar deneyin.",
      consentFailed:
        "Bu projenin yapılandırması okunamadı. Bilgisayarınıza yeniden bağlanın ve tekrar deneyin.",
      installing: "Yükleme aracı bilgisayarınıza yükleniyor…",
      installUnconfirmed:
        "Kurulum onaylanamadı. Tekrar yüklemeyi denemeden önce gereksinimleri kontrol edin.",
      trackUnconfirmed:
        "Yükleme tamamlandı ancak bilgisayar seçilen parçayı ve yayın durumunu onaylamadı. Başka bir yüklemeye başlamadan önce Google Play Konsolunu kontrol edin.",
      resultUnconfirmed:
        "Bilgisayar sonucu onaylamadı. Sürüm hâlâ çalışıyor olabilir. Başka bir yüklemeye başlamadan önce mağazayı ve bilgisayarı kontrol edin.",
      appIdInvalid:
        "com.sirketiniz.app gibi bir uygulama kimliği kullanın. Her bölüm Android harfiyle başlamalıdır.",
      keyTooLarge:
        "Bu anahtar çok büyük. Yalnızca mağazanın JSON anahtar dosyasını yapıştırın.",
      keyIncomplete:
        "Açma ve kapama parantezleri de dahil olmak üzere JSON tuşunun tamamını yapıştırın.",
      keyNotObject: "Mağazadan indirdiğiniz JSON anahtar nesnesini yapıştırın.",
      keyNeeds:
        "Bu anahtarın {{fields}}'a ihtiyacı var. Dosyanın tamamını kopyaladığınızdan emin olun.",
    },
    host: {
      appIdentity: "Uygulama kimliği",
      pushWork: "İşinizi zorlayın",
      credentials: "{{store}} kimlik bilgileri",
      androidProject: "Android proje",
      androidTools: "Android oluşturma araçları",
      releaseSigning: "İmzalamayı yayınla",
      appleHardware: "Apple donanımı",
      iosBuild: "iOS inşa",
      identityOk: "Bu proje {{identifier}} olarak yayınlanıyor.",
      identityMissing:
        "Bu projenin henüz paket tanımlayıcısı veya paket adı yok.",
      identityFixAndroid:
        "expo.android.package'ı app.json'da (veya app.config.js) ayarlayın ve tekrar kontrol edin.",
      identityFixIos:
        "expo.ios.bundleIdentifier'ı app.json'da (veya app.config.js) ayarlayın ve tekrar kontrol edin.",
      identityDynamic:
        "Bu projenin uygulama kimliği yürütülebilir yapılandırmaya bağlıdır.",
      identityDynamicFix:
        "Bu projenin yapılandırmasını okumak ve sürümü kontrol etmek için güncellenmiş bir Amble istemcide Yayınlamayı açın.",
      gitOk: "Çalışmanız kaydedilecek ve {{target}} konumuna aktarılacak.",
      gitNoRemote: "Bu projede basılacak git uzaktan kumandası yok.",
      gitNone: "Bu proje git'e bağlı değil.",
      gitFix:
        "Projeyi bir git uzaktan kumandasına bağlayın veya mevcut ağacı yayınlamayı seçin.",
      fastlaneOk: "Yükleme aracı fastlane bu bilgisayarda yüklü.",
      fastlaneMissing: "Fastlane yükleme aracı bu bilgisayarda yüklü değil.",
      fastlaneFix:
        "Fastlane'i bir kez yükleyin (ücretsiz, açık kaynak), ardından tekrar kontrol edin. Çalıştır: {{command}}",
      credentialsOk:
        "Bu proje için bir {{store}} kimlik bilgisi dosyası bağlandı.",
      credentialsMissing:
        "Bu proje için hiçbir {{store}} kimlik bilgisi bağlı değil.",
      credentialsFix:
        "Projenin içindeki .amble/store/ içine {{file}} koyun veya {{env}}'in üzerine gelin. Kimlik bilgilerini taahhütlerin dışında tutun.",
      androidProjectGenerated: "Yerel Android projesi oluşturuldu.",
      androidProjectWillGenerate:
        "Yerel Android projesi derlemeden önce oluşturulacak.",
      toolsOk: "Bu bilgisayarda bir JDK ve Android SDK mevcuttur.",
      toolsMissing: "Android derleme araçları bu bilgisayarda mevcut değil.",
      toolsFix:
        "Bir JDK ve Android SDK yükleyin, ardından tekrar kontrol edin.",
      signingOk:
        "Gerçek bir yükleme anahtar deposuna sahip bir sürüm imzalama yapılandırması ayarlanır.",
      signingMissing:
        "Bu projenin Android sürüm imzalama ayarı yok, bu nedenle bir derlemenin hata ayıklama imzası atılacak ve Play tarafından reddedilecektir.",
      signingFix:
        "Android/app/build.gradle dosyasına yükleme anahtar deponuzla (debug.keystore değil) bir sürümsigningConfig ekleyin.",
      hostOk: "Bu Mac iOS yapısını imzalayabilir ve yükleyebilir.",
      hostManual: "iOS derlemeler Mac'ten imzalanmalı ve yüklenmelidir.",
      hostFix:
        "Bu uygulamayı oluşturmak ve yüklemek için Mac'te Amble komutunu çalıştırın.",
      iosReadyGenerated:
        "Xcode, App Store .ipa dosyasını arşivleyecek ve dışa aktaracaktır. Yerel iOS projesi oluşturuldu.",
      iosReadyWillGenerate:
        "Xcode, App Store .ipa dosyasını arşivleyecek ve dışa aktaracaktır. Yerel iOS proje derlemeden önce oluşturulacak.",
      iosMissing:
        "iOS uygulamasını oluşturmak ve imzalamak için Xcode ve komut satırı araçlarına ihtiyaç vardır.",
      iosFix:
        "Xcode'u yükleyin, bir kez açın ve Apple Kimliğinizle giriş yapın, ardından tekrar kontrol edin.",
      reasonNoIdentity:
        "Bu projenin henüz kendi paket tanımlayıcısı veya paket adı yok.",
      nextNoIdentity:
        "Uygulamanın tanımlayıcısını proje ayarlarında ayarlayın ve tekrar deneyin.",
      reasonNoArtifact: "Henüz gönderilecek imzalı bir yapı yok.",
      nextNoArtifact:
        "Önce bir mağaza yapısı oluşturun, ardından bu dosyayı gönderin.",
      reasonArtifactMissing: "İmzalı derleme dosyası bulunamadı.",
      nextArtifactMissing:
        "Yapıyı yeniden oluşturun ve ardından yeni dosyayı gönderin.",
      reasonNeedsMac:
        "iOS yüklemelerin derlemeyi sunabilmesi için Apple donanımına ihtiyacı var.",
      nextNeedsMac: "Bunu bir Mac'te çalıştırın. Bkz. {{doc}}.",
      reasonNoFastlane:
        "Mağaza yükleme aracı fastlane bu bilgisayarda yüklü değil.",
      nextNoFastlane:
        "Fastlane'i bir kez yükleyin (ücretsiz, açık kaynak), ardından tekrar deneyin.",
      nextConnectCredentials:
        "Mağaza kimlik bilgilerinizi bağlayın ve tekrar deneyin.",
      reasonConfigCode:
        "Bu projenin uygulama kimliği, yapılandırması proje kodunu çalıştırdığından kontrol edilmedi.",
      nextConfigCode:
        "Bu projenin yapılandırmasını okumak ve sürümü kontrol etmek için güncellenmiş bir Amble istemcide Yayınlamayı açın.",
      savedCredential:
        "Bu bilgisayarda .amble/store/{{file}} konumuna kaydedildi. Hiçbir zaman Amble'e yüklenmez.",
      savedIdentityAndroid:
        "{{identifier}} app.json'da expo.android.package olarak kaydedildi.",
      savedIdentityIos:
        "{{identifier}}, app.json'da expo.ios.bundleIdentifier olarak kaydedildi.",
      credentialNotJson:
        "Bu geçerli değil JSON. Parantez dahil anahtar dosyasının tamamını yapıştırın.",
      credentialNotKey:
        "Bu JSON bir anahtar dosyası değil. İndirdiğiniz nesneyi yapıştırın.",
      credentialMissingFields:
        "Bu anahtarda {{fields}} eksik. Doğru dosyayı indirip indirmediğinizi kontrol edin.",
      noAppJson:
        "Bu projede app.json bulunamadı. Bir tane oluşturun veya app.config.js ile kimliği ayarlayın.",
      appJsonNotObject: "app.json bir JSON nesnesi içermiyor.",
      appJsonInvalid: "app.json geçerli değil JSON. Düzeltip tekrar deneyin.",
    },
    screenshots: {
      prepare: "1. Ekran görüntüsü testleri hazırlayın",
      iosOne:
        "Mac'te gerekirse yerel iOS projesini oluşturun. Xcode'da bir UI Test hedefi oluşturun ve şemasını paylaşın.",
      iosTwo:
        "Fastlane'in SnapshotHelper.swift'ini ve başlangıç ​​testini bu hedefe ekleyin. Snapfile'ı ios/*.xcworkspace yolunuz, paylaşılan şemanız ve kurulu simülatör adlarınızla düzenleyin. Test, başlatmadan önce setupSnapshot'ı çağırır ve ana ekranı yakalar; daha fazla ekran için gezinme ekleyin.",
      androidOne:
        "Önce yerel Android projeyi oluşturun. Expo için, npx expo prebuild --platform Android'i çalıştırın. Bu adım bir sürümü yüklemez.",
      androidTwo:
        "Kılavuzda açıklanan ekran yakalama ve AndroidX test bağımlılıklarını, AndroidJUnitRunner ve hata ayıklama ekran görüntüsü izinlerini ekleyin. Başlangıç ​​testinde paketi ve MainActivity'yi ayarlayın.",
      androidThree:
        "Gradle'ın assembleDebug assembleAndroidTest görevleriyle hata ayıklama uygulamasını ve enstrümantasyon testlerini oluşturun. Screengrab dosyasında app_package_name, app_apk_path ve test_apk_path'ı ayarlayın, ardından bir emülatör başlatın veya yetkili bir cihaza bağlanın.",
      preview:
        "Her başlatıcıyı oluşturmadan önce önizleyin. Mevcut dosyalar korunur. Yerel klasörün yenilenmesi testleri kaldırabilir; kurulumunuzu kaynak kontrolünde tutun.",
      openGuide: "Fastlane kurulum kılavuzunu açın",
      linkFailed:
        "Kılavuz açılamadı. Tarayıcı bağlantınızı kontrol edip tekrar deneyin.",
      captureFrame: "2. Yakalama · 3. Çerçeve (isteğe bağlı)",
      captureText:
        "Capture, testlerinizi yapılandırılmış yerel ayarlar ve cihazlarla çalıştırır. Çerçeveleme, ImageMagick'i kullanır ve ilk çalıştırmada cihaz çerçevelerini indirir. iOS görüntüler hızlı şeritte/ekran görüntülerindedir; Android görseller fastlane/meta veriler/android konumundadır.",
      reviewUse: "4. Mağaza girişinde inceleyin ve kullanın",
      reviewIos:
        "Yakalanan görüntüleri Mac'te inceleyin. Yükleme'de, App Store Connect'e yükleme yaparken Ekran görüntülerini yükle seçeneğini etkinleştirin. Çerçeveli App Store görseller, arka planı ve mağazanın gerekli çıktı boyutlarını içeren bir Framefile.json dosyasına ihtiyaç duyar.",
      reviewAndroid:
        "Yakalanan görüntüleri bilgisayarda inceleyin ve ardından bunları Play Console'daki Google Play listenize ekleyin. Amble'nin Android yayınlama eylemi derlemeyi yükler; ekran görüntüsü ve listeleme değişiklikleri Play Console'da kalır.",
    },
    guide: {
      "app-identity": {
        title: "Uygulama kimliğini ayarlayın",
        p1: "Her mağaza sürümü, projenin kendi paket tanımlayıcısına (Apple) veya paket adına (Google Play) ihtiyaç duyar. Mağazada önceden oluşturduğunuz uygulamayla eşleşmelidir.",
        p2: "app.json'da, Google Play için expo.android.package'ı ve App Store için expo.ios.bundleIdentifier'ı ayarlayın. Başka bir uygulamanın kimliğini yeniden kullanmayın.",
        p3: "Ayarladıktan sonra, tanımlayıcının uygulamaya eklenmesi için yeni bir yapı çalıştırın.",
        link1: "Expo uygulama yapılandırma referansı",
      },
      "git-source": {
        title: "Şubeden çıkış",
        p1: "Mevcut ağacın yayınlanmasının git'e ihtiyacı yok. Bir şubeden yayınlamak için projenin o şubenin mevcut olduğu bir git deposu olması gerekir: Amble şubeye geçer, ardından kararlı durumunu oluşturur.",
        p2: "Amble çalışma ağacında kaydedilmemiş değişiklikler varken asla dal değiştirmez. Önce bunları işleyin veya saklayın ya da bunun yerine mevcut ağacı yayınlayın.",
        p3: "Mağaza kimlik bilgileriniz proje içinde .amble/ dosyasında kalır; Amble onları asla bir işleme dahil etmez.",
        link1: "Git uzaktan kumanda",
      },
      "install-fastlane": {
        title: "Fastlane'i yükle",
        p1: "fastlane, imzalı yapınızı Google Play veya App Store Connect'e yükleyen ücretsiz, açık kaynaklı bir araçtır. Bilgisayarınızda çalışır ve Amble hesabına ihtiyaç duymaz.",
        p2: "Ruby 3.1 veya daha yeni sürümlerde çalışır. macOS üzerinde en basit rota, kendi Ruby'sini getiren Homebrew'dur: run Brew install fastlane. Ruby'nin kurulu olduğu her yerde gem install fastlane komutunu çalıştırın.",
        p3: "Fastlane --version ile çalıştığını doğrulayın, ardından geri gelip tekrar kontrol edin. Amble desteklenen bir paket yöneticisi bulduğunda kurulumu sizin için çalıştırabilir.",
        link1: "fastlane kurulum kılavuzu",
        link2: "fastlane projesi (MIT)",
      },
      "play-credentials": {
        title: "Google Play'a bağlan",
        p1: "Play Console'u açın, Hesap ayrıntılarına gidin ve orada listelenen Google Cloud proje kimliğini not edin.",
        p2: "Bu Google Cloud projesinde, Google Play Android Geliştiriciyi API etkinleştirin, ardından bir hizmet hesabı oluşturun ve onun JSON anahtarını indirin.",
        p3: "Play Console'da Kullanıcılar ve izinler'i açın ve hizmet hesabı e-postasını davet edin. Yayın izinlerini verin.",
        p4: "İndirilen JSON dosyasını proje içinde .amble/store/play-service-account.json olarak kaydedin veya SUPPLY_JSON_KEY ortam değişkenini ona yönlendirin. Bu dosyayı taahhütlerin dışında tutun.",
        p5: "Fastlane run validate_play_store_json_key json_key:<path> ile anahtarı doğrulayabilirsiniz.",
        link1: "fastlane Oynatma kurulumu",
        link2: "Google Play Konsolunu Aç",
      },
      "apple-credentials": {
        title: "Bağlan App Store Bağlan",
        p1: "App Store Bağlan'da, Kullanıcılar ve Erişim'i, ardından Entegrasyonlar'ı, ardından App Store Bağlan'ı API açın ve yükleme erişimi olan bir Ekip Anahtarı oluşturun.",
        p2: "Veren Kimliğini ve Anahtar Kimliğini not edin ve ardından .p8 dosyasını indirin. Apple yalnızca bir kez indirmenize izin verir, bu nedenle onu güvende tutun.",
        p3: "Key_id, issuer_id ve .p8 içeriğini tek bir JSON dosyasında birleştirin. Bunu .amble/store/asc-api-key.json olarak kaydedin veya ASC_API_KEY_PATH'in üzerine gelin.",
        p4: "Bu bir yükleme anahtarıdır. Bu, Uygulama İçi Satın Alma anahtarı veya Apple Kimliği parolanız değildir.",
        link1: "App Store Bağlantısını Kullanma API",
        link2: "App Store Bağlan'ı açın",
      },
      "android-signing": {
        title: "Sürüm imzalamayı ayarlama",
        p1: "Google Play, hata ayıklama anahtar deposuyla imzalanmış bir paketi reddediyor, bu nedenle projenin kendi yükleme anahtar deposuna ihtiyacı var. Anahtar deposunu ve şifrelerini güvenli bir yerde saklayın; bunları kaybetmek, uygulamayı güncelleyemeyeceğiniz anlamına gelir.",
        p2: "Keytool ile bir tane oluşturun, ardından Android/app/build.gradle dosyasındaki StoreFile'ı işaret eden bir sürüm SigningConfig ekleyin ve onu sürüm oluşturma türünden kullanın.",
        p3: "Amble yalnızca şablon hata ayıklama yapılandırması mevcutken oluşturmayı reddediyor çünkü sonuçta ortaya çıkan paket kabul edilmiyor.",
        link1: "Expo yerel kimlik bilgileri",
        link2: "Android uygulama imzalama",
      },
      "android-toolchain": {
        title: "Android derleme araçlarını yükleyin",
        p1: "Sürüm derlemesinin bir JDK'ya ve Android SDK'ya ihtiyacı vardır. Android Studio her ikisini de tek adımda yükler.",
        p2: "Android Studio sizin için Android_HOME ayarını yapıyor. SDK'yı başka bir şekilde kurduysanız, Gradle'ın bulabilmesi için ANDROID_HOME veya ANDROID_SDK_ROOT'u ayarlayın.",
        p3: "Amble projenin Gradle sarmalayıcısını yeniden kullanır, dolayısıyla Gradle'ı ayrı olarak kurmanıza gerek yoktur.",
        link1: "Android Studio'yu yükleyin",
      },
      "ios-build": {
        title: "Bu Mac'te iOS oluşturun",
        p1: "Apple, iOS yapının imzalanmasını ve Mac'ten yüklenmesini gerektirir. Amble derlemeyi burada çalıştırır, ardından App Store .ipa'yı yükler.",
        p2: "Xcode'u ve komut satırı araçlarını yükleyin, Xcode'u bir kez açın ve Apple Kimliğinizle oturum açın. Amble, Xcode'un otomatik imzalama özelliğini kullanır, dolayısıyla sertifikaları veya profilleri dışa aktarmanıza gerek kalmaz.",
        p3: "Amble her sürümden önce expo.ios.buildNumber'ı yükseltir, böylece App Store Connect tekrarlanan bir yüklemeyi kabul eder. App Store Connect anahtarı yapıyı yükler; imzalamaz.",
        link1: "fastlane kodlaması",
        link2: "Expo derleme tanıtımı",
      },
      "build-android": {
        title: "Paketi oluşturun ve yükleyin",
        p1: "Amble expo.android.versionCode'u yükseltir, eksik olduğunda yerel projeyi oluşturur ve sizin için Gradle sürüm yapısını çalıştırır.",
        p2: "Derleme, Android/app/build/outputs/bundle/release/app-release.aab altında bir .aab üretir.",
        p3: "Yüklemeler, taslak sürüm olarak dahili kanalda başlar. Test ettikten sonra ayrı ve bilinçli bir adım olarak üretime geçin.",
        link1: "Google Play yayın parçaları",
      },
    },
  },
  "zh-TW": {
    title: "發布",
    unavailable: "此連線無法進行發布。請求計算機的所有者允許發布。",
    trigger: {
      label: "發布此項目",
      text: "發布",
    },
    header: {
      fallbackProject: "這個項目",
      fallbackComputer: "所選計算機",
    },
    destination: {
      heading: "您想在哪裡發布？",
      current: "目的地：{{target}}",
    },
    steps: {
      setup: "設定",
      review: "檢閱",
      publish: "發布",
    },
    store: {
      group: "店鋪",
      androidTagline: "Android",
      iosTagline: "iPhone 和 iPad",
      openPlayConsole: "開啟 Google Play 控制台",
      openAppStoreConnect: "開啟 App Store 連接",
    },
    disconnected: {
      title: "連接到您的計算機",
      description: "發佈在您的電腦上運行。重新連接以繼續；您的設定保存在這裡。",
    },
    source: {
      label: "建構自",
      saved: "您對此項目的預設設定保存在此裝置上。",
      locked: "同步此 Mac 上的目前工作區",
      currentTitle: "目前工作空間",
      currentHint: "使用您現在正在處理的文件。",
      branchTitle: "不同的分支",
      branchHint: "在建置之前將此工作區切換到選定的分支。首先提交本地更改。",
    },
    branch: {
      loading: "尋找分行...",
      none: "這個專案沒有 git 分支，所以沒有什麼可以發布的。先連接到git，或發布目前樹。",
      chooseLabel: "選擇要發布的分支",
      searchPlaceholder: "搜尋分行",
      noMatch: "沒有匹配的分支",
      choose: "選擇分行",
    },
    status: {
      done: "完成",
      manual: "手動步驟",
      todo: "要做的事",
    },
    consent: {
      title: "閱讀該項目的配置？",
      body: "Publish只能透過執行該專案的配置程式碼來檢查應用程式身分和發佈設定。 Amble 詢問此項目一次，並在 app.config.js 或 app.config.ts 更改時再次詢問。",
      action: "讀取配置",
    },
    link: {
      openDocs: "開啟文件",
      openFailed: "無法開啟您的瀏覽器。手動開啟{{url}}。",
      storeOpenFailed: "無法開啟商店。在瀏覽器中開啟 {{url}}。",
    },
    entry: {
      saving: "儲存...",
      androidIdLabel: "Google Play 套件名稱",
      iosIdLabel: "App Store 套件標識符",
      saveAppId: "儲存應用程式 ID",
      appIdHint:
        "此永久 ID 將建置連接到您的商品詳情。使用與現有應用程式相同的 ID，或為新應用程式選擇 ID。",
      credentialPlaceholder: "貼上JSON關鍵內容",
      credentialHint:
        "此密鑰可讓您的電腦上傳到您的商店帳戶。它保留在該計算機上並且不被提交。",
      credentialLabel: "儲存憑證 JSON",
      saveKey: "儲存金鑰",
    },
    prereq: {
      helpLabel: "幫助 {{label}}",
      next: "下一頁： {{fix}}",
      openGuide: "開啟指南",
      moreDetail: "更多細節",
      lessDetail: "細節較少",
      installing: "正在安裝...",
      back: "返回",
      whatIsNeeded: "需要什麼",
    },
    running: {
      title: "建置並上傳...",
      body: "您的電腦正在準備簽署的版本並將其發送到 {{store}}。這可能需要幾分鐘的時間。",
      keepRunning:
        "保持 Amble 和您的電腦運作。您可以關閉此工作表並返回查看結果。",
    },
    uncertain: {
      title: "等待確認",
      checkStore: "檢查商店",
      resolved: "我已經查過了——發布已停止",
    },
    failed: {
      title: "出版需要注意",
      saved: "您的設定已儲存。再次檢查不會開始另一次上傳。",
      retry: "檢查並重試",
    },
    setup: {
      finish_other: "完成設定 · 剩餘 {{count}}",
      oneMore: "發布前還有一步",
      completeOnce:
        "完成這些一次。 Amble 將重複使用您已儲存的設定以供將來更新。",
      updating: "正在更新設定...",
      checking: "正在檢查設定...",
      showingLast: "在 Amble 檢查變更時顯示最後一次檢查。",
      checklist: "設定清單",
      checkAgain: "再檢查一次",
      saving: "正在儲存設定...",
      incomplete: "設定不完整",
      reconnect: "重新連接到您的計算機",
      remaining_other: "剩餘的 {{count}} 設定步驟",
      continueToReview: "繼續審核",
    },
    result: {
      title: "上傳成功",
      ios: "您的建置已準備好在 App Store Connect 中進行處理。在發布之前先對其進行審查。",
      another: "發布另一個更新",
      done: "完成",
    },
    ready: {
      title: "準備發布",
      titleUpdate: "準備發布更新",
      settings: "您儲存的設定已準備就緒。查看目的地，然後發布。",
      chooseTrack: "在下一步中選擇發布軌道",
      storeProcessing: "門市加工",
      fromBranch: "來自分支 {{branch}}",
      fromWorkspace: "從您目前的工作空間，包括本地更改",
      versionBump: "此次上傳將增加 Android 版本。",
      androidNext: "繼續選擇您的曲目並查看發行版。尚未上傳任何內容。",
      iosNext: "Publish 建立並上傳您的應用程式以供商店處理。",
    },
    review: {
      heading: "選擇您的版本",
      intro: "在發布之前查看誰可以接收此版本。",
      trackLabel: "Google Play 曲目",
      afterUpload: "上傳後",
      internalOnly:
        "此計算機僅支援內部草稿。在電腦上更新 Amble 以選擇其他曲目或提交版本。",
      draftTitle: "另存為草稿",
      draftHint: "在 Play 管理中心完成發布。",
      submitTitle: "提交版本",
      submitHint: "經過 Google 的必要檢查後發布。",
      ack: "據我所知，這提交了一個公共生產版本，該版本可以在 Google Play 批准後可用。",
      confirmDraft: "上傳草稿",
      confirmSubmit: "提交版本",
      confirmProduction: "提交生產版本",
      confirmIos: "進行發布",
      backToReview: "回評論",
      effectIos:
        "發布會在此 Mac 上建置 App Store .ipa 並將其上傳以在 App Store Connect 中進行處理。",
      effectIosUpload: "您的建置將上傳到 App Store Connect 中進行處理。",
      effectDraft: "發佈建置並上傳草稿。它不會公開您的應用程式。",
      effectSubmit:
        "Google Play 可能需要在此版本可用之前進行審核或進行其他設定。",
    },
    tracks: {
      internal: "內部測試",
      alpha: "封閉測試",
      beta: "開放測試",
      production: "生產",
      internalHint: "您的內部測試人員",
      alphaHint: "您選擇的測試組",
      betaHint: "任何有資格參加您的測試的人",
      productionHint: "您的 Google Play 觀眾",
    },
    summary: {
      destination: "目的地",
      googlePlayTrack: "Google Play · {{track}}",
      appId: "應用程式ID",
      appIdMissing: "這台計算機未報告",
      version: "目前版本",
      versionCode: "目前版本代碼",
      atBuild: "Determined by the project at build time",
      willIncrement:
        "專案的發布過程在建置之前增加了版本程式碼。最終程式碼由建置確認。",
      staticNote: "版本值來自靜態項目配置。動態建置設定可以覆蓋它們。",
      buildSource: "建構原始碼",
      branchValue: "分支：{{branch}}",
      workspaceValue: "目前工作空間",
      workspaceBranchValue: "目前工作區·{{branch}}",
      dirty:
        "Your workspace has uncommitted changes. A current-workspace build includes them.",
      release: "發布",
      releaseIos: "Upload for App Store Connect processing",
      releaseDraft: "Draft · not released to users",
      releaseSubmit: "Submit · subject to Google Play review",
      androidNote:
        "現有的商品詳情、螢幕截圖、國家/地區和測試人員群組將保持 Play 管理中心中的配置不變。提交的生產版本針對的是完整配置的受眾，而不是分階段的百分比。",
      iosNote: "在發布前查看 App Store Connect 中已處理的建置和提交要求。",
    },
    androidResult: {
      draft:
        "您的建置是 {{track}} 軌道上的草稿。目前尚未公開。在 Google Play 控制台中查看並發布它。",
      submitted:
        "您的建置已提交至 {{track}}。 Google Play 審查、發佈設定和追蹤資格決定了它何時可用。在 Google Play 控制台中檢查其狀態。",
    },
    messages: {
      signing:
        "簽名失敗。檢查應用程式的發布簽章配置和上傳金鑰，然後檢查並重試。",
      access:
        "目的地拒絕訪問。檢查商店帳戶、儲存的金鑰和發布權限，然後檢查並重試。",
      build: "建置失敗。在您的電腦上修復專案的建置錯誤，然後檢查並重試。",
      stopped:
        "出版在完成之前停止。檢查計算機上的項目建置和目標設置，然後檢查並重試。",
      connectFirst: "連接到您的計算機，然後再次檢查。您的設定已儲存。",
      releaseUnconfirmed:
        "此計算機無法確認所選的發布目標。在電腦上更新 Amble 並在發布前再次檢查。",
      checkFailed:
        "無法檢查該項目。重新連接到您的電腦並再次檢查。沒有開始出版。",
      saveFailed: "無法儲存此資訊。重新連接到您的電腦並再次嘗試儲存。",
      consentFailed: "無法讀取該項目的配置。重新連接到您的電腦並重試。",
      installing: "Installing the upload tool on your computer…",
      installUnconfirmed: "無法確認安裝。在嘗試再次安裝之前檢查要求。",
      trackUnconfirmed:
        "上傳完成，但電腦未確認所選曲目和發布狀態。在開始另一次上傳之前檢查 Google Play 控制台。",
      resultUnconfirmed:
        "計算機尚未確認結果。該版本可能仍在運行。在開始另一次上傳之前檢查商店和電腦。",
      appIdInvalid:
        "使用應用程式 ID，例如 com.yourcompany.app。每個部分必須以 Android 字母開頭。",
      keyTooLarge: "這把鑰匙太大了。僅貼上商店的 JSON 密鑰檔案。",
      keyIncomplete: "貼上完整的 JSON 鍵，包括左大括號和右大括號。",
      keyNotObject: "貼上您從商店下載的 JSON 金鑰物件。",
      keyNeeds: "該密鑰需要{{fields}}。檢查您是否複製了整個文件。",
    },
    host: {
      appIdentity: "應用程式身份",
      pushWork: "推動你的工作",
      credentials: "{{store}} 憑證",
      androidProject: "Android項目",
      androidTools: "Android 建置工具",
      releaseSigning: "發布簽約",
      appleHardware: "蘋果硬體",
      iosBuild: "iOS 構建",
      identityOk: "該項目發佈為{{identifier}}。",
      identityMissing: "該項目還沒有包標識符或包名稱。",
      identityFixAndroid:
        "在app.json（或app.config.js）中設定expo.android.package，然後再次檢查。",
      identityFixIos:
        "在app.json（或app.config.js）中設定expo.ios.bundleIdentifier，然後再檢查。",
      identityDynamic: "該項目的應用程式標識取決於可執行配置。",
      identityDynamicFix:
        "在更新的 Amble 用戶端中開啟 Publish 以讀取該項目的配置並檢查版本。",
      gitOk: "您的工作將被提交並推進到 {{target}}。",
      gitNoRemote: "該專案沒有可推送的 git 遠端版本。",
      gitNone: "該項目未連接到git。",
      gitFix: "將項目連接到 git 遠端，或選擇發佈目前樹。",
      fastlaneOk: "此電腦上安裝了上傳工具 fastlane。",
      fastlaneMissing: "此電腦上未安裝上傳工具 fastlane。",
      fastlaneFix:
        "安裝一次 fastlane（免費、開源），然後再檢查一次。運行：{{command}}",
      credentialsOk: "為此項目連接了 {{store}} 憑證文件。",
      credentialsMissing: "沒有為此項目連接 {{store}} 憑證。",
      credentialsFix:
        "將 {{file}} 放入專案內的 .amble/store/ 中，或將 {{env}} 指向它。將憑證保留在提交之外。",
      androidProjectGenerated: "生成本機 Android 項目。",
      androidProjectWillGenerate: "本機 Android 專案將在建置之前產生。",
      toolsOk: "此電腦上有 JDK 和 Android SDK。",
      toolsMissing: "Android 建置工具在此電腦上不可用。",
      toolsFix: "安裝 JDK 和 Android SDK，然後再檢查。",
      signingOk: "設定具有真實上傳金鑰庫的發布簽章配置。",
      signingMissing:
        "該項目沒有設定 Android 發布簽名，因此建置將被調試簽名並被 Play 拒絕。",
      signingFix:
        "在 android/app/build.gradle 中使用您的上傳金鑰庫（不是 debug.keystore）新增發布簽名配置。",
      hostOk: "此 Mac 可以簽名並上傳 iOS 版本。",
      hostManual: "iOS 版本必須從 Mac 進行簽署和上傳。",
      hostFix: "在 Mac 上執行 Amble 以建置並上傳此應用程式。",
      iosReadyGenerated:
        "Xcode 將會存檔並匯出 App Store .ipa。生成本機 iOS 項目。",
      iosReadyWillGenerate:
        "Xcode 將會存檔並匯出 App Store .ipa。本機 iOS 專案將在建置之前產生。",
      iosMissing: "需要 Xcode 及其命令列工具來建置和簽署 iOS 應用程式。",
      iosFix:
        "安裝 Xcode，打開一次，然後使用您的 Apple ID 登錄，然後再次檢查。",
      reasonNoIdentity: "該項目還沒有自己的包標識符或包名稱。",
      nextNoIdentity: "在專案設定中設定應用程式的標識符，然後重試。",
      reasonNoArtifact: "尚無要提交的已簽名建置。",
      nextNoArtifact: "首先建立商店工件，然後提交該文件。",
      reasonArtifactMissing: "找不到已簽署的建置檔。",
      nextArtifactMissing: "重建工件，然後提交新檔案。",
      reasonNeedsMac: "iOS 上傳需要 Apple 硬體來交付建置。",
      nextNeedsMac: "在 Mac 上運行它。參見{{doc}}。",
      reasonNoFastlane: "此電腦上未安裝商店上傳工具 fastlane。",
      nextNoFastlane: "安裝一次 fastlane（免費、開源），然後再試一次。",
      nextConnectCredentials: "連接您的商店憑證，然後重試。",
      reasonConfigCode:
        "該專案的應用程式身分尚未經過檢查，因為其配置運行專案程式碼。",
      nextConfigCode:
        "在更新的 Amble 用戶端中開啟 Publish 以讀取該項目的配置並檢查版本。",
      savedCredential:
        "儲存到此電腦上的 .amble/store/{{file}}。它永遠不會上傳到Amble。",
      savedIdentityAndroid:
        "在 app.json 中將 {{identifier}} 儲存為 expo.android.package。",
      savedIdentityIos:
        "在 app.json 中將 {{identifier}} 儲存為 expo.ios.bundleIdentifier。",
      credentialNotJson: "這是無效的 JSON。貼上整個金鑰文件，包括大括號。",
      credentialNotKey: "該 JSON 不是密鑰檔。貼上您下載的物件。",
      credentialMissingFields:
        "此鍵缺失 {{fields}}。檢查您是否下載了正確的檔案。",
      noAppJson:
        "該項目中沒有找到app.json。建立一個，或使用 app.config.js 設定身分。",
      appJsonNotObject: "app.json 不包含 JSON 物件。",
      appJsonInvalid: "app.json 無效 JSON。修復它，然後重試。",
    },
    screenshots: {
      prepare: "1.準備截圖測試",
      iosOne:
        "在 Mac 上，如果需要，生成本機 iOS 專案。在 Xcode 中，建立一個 UI 測試目標並分享其方案。",
      iosTwo:
        "將 Fastlane 的 SnapshotHelper.swift 和啟動測試新增至該目標。使用 ios/*.xcworkspace 路徑、共享方案和已安裝的模擬器名稱編輯 Snapfile。該測試在啟動前調用 setupSnapshot 並捕獲主螢幕；添加更多螢幕的導航。",
      androidOne:
        "首先生成本機 Android 項目。對於 Expo，運行 npx expo prebuild --platform android。此步驟不上傳版本。",
      androidTwo:
        "新增指南中所述的螢幕截圖和 AndroidX 測試依賴項、AndroidJUnitRunner 和偵錯螢幕截圖權限。在啟動測試中設定套件和MainActivity。",
      androidThree:
        "使用 Gradle 的 assembleDebug assembleAndroidTest 任務建立調試應用程式和儀器測試。在Screengrabfile中設定app_package_name、app_apk_path和tests_apk_path，然後啟動模擬器或連接授權裝置。",
      preview:
        "在創建每個啟動器之前預覽它。現有文件將被保留。本機資料夾重新產生可以刪除測試；將您的設定保留在原始碼管理中。",
      openGuide: "打開 Fastlane 設定指南",
      linkFailed: "無法開啟指南。檢查您的瀏覽器連線並重試。",
      captureFrame: "2. 捕捉 · 3. 幀（選購）",
      captureText:
        "Capture 使用配置的區域設定和設備運行測試。 Framing 使用 ImageMagick 並在首次運行時下載裝置幀。 iOS 影像位於 fastlane/螢幕截圖中； Android 影像位於 fastlane/metadata/android 中。",
      reviewUse: "4. 在商品詳情中查看和使用",
      reviewIos:
        "在 Mac 上查看捕獲的影像。在「上傳」中，啟用上傳至 App Store Connect 時上傳螢幕截圖。框架 App Store 映像需要具有背景和商店所需的輸出尺寸的 Framefile.json。",
      reviewAndroid:
        "在電腦上查看所擷取的影像，然後將其新增至 Play 管理中心內的 Google Play 清單中。 Amble 的 Android 發佈作業上傳建置；螢幕截圖和清單變更保留在 Play 管理中心內。",
    },
    guide: {
      "app-identity": {
        title: "設定應用程式標識",
        p1: "每個商店版本都需要項目自己的套件識別碼 (Apple) 或套件名稱 (Google Play)。它必須與您已在商店中建立的應用程式相符。",
        p2: "在 app.json 中，為 Google Play 設定 expo.android.package，為 App Store 設定 expo.ios.bundleIdentifier。不要重複使用其他應用程式的身份。",
        p3: "設定後，運行新的構建，以便將標識符烘焙到應用程式中。",
        link1: "Expo 應用程式設定參考",
      },
      "git-source": {
        title: "從分支發布",
        p1: "發布當前樹不需要 git。從分支發布需要專案是一個具有可用分支的 git 儲存庫： Amble 切換到分支，然後建立其提交狀態。",
        p2: "當工作樹有未提交的變更時，Amble 從不切換分支。首先提交或隱藏它們，或發布當前樹。",
        p3: "您的商店憑證保留在項目內的 .amble/ 中； Amble 永遠不會將它們包含在提交中。",
        link1: "Git 遙控器",
      },
      "install-fastlane": {
        title: "安裝快速通道",
        p1: "fastlane 是一款免費的開源工具，可將您簽署的版本上傳至 Google Play 或 App Store Connect。它在您的電腦上運行，不需要 Amble 帳戶。",
        p2: "它在 Ruby 3.1 或更高版本上運行。在 macOS 上，最簡單的路線是 Homebrew，它帶來了自己的 Ruby：運行brew install fastlane。在任何已安裝 Ruby 的地方，運行 gem install fastlane。",
        p3: "確認它與 fastlane --version 一起工作，然後回來再次檢查。 Amble 可以在找到受支援的套件管理器時為您執行安裝。",
        link1: "快速通道安裝指南",
        link2: "快車道計畫（麻省理工學院）",
      },
      "play-credentials": {
        title: "連接 Google Play",
        p1: "打開 Play 管理中心，前往帳戶詳細信息，然後記下其中列出的 Google Cloud 專案 ID。",
        p2: "在該 Google Cloud 專案中，啟用 Google Play Android 開發人員 API，然後建立服務帳戶並下載其 JSON 金鑰。",
        p3: "在 Play 管理中心中，開啟使用者和權限並邀請服務帳號電子郵件。授予其釋放權限。",
        p4: "將下載的 JSON 儲存為專案內的 .amble/store/play-service-account.json，或將 SUPPLY_JSON_KEY 環境變數指向它。請勿提交此文件。",
        p5: "您可以使用 fastlane run validate_play_store_json_key json_key:<path> 來驗證金鑰。",
        link1: "fastlane 播放設定",
        link2: "開啟 Google Play 控制台",
      },
      "apple-credentials": {
        title: "連接 App Store 連接",
        p1: "在 App Store Connect 中，開啟使用者和存取權限，然後開啟集成，然後開啟 App Store 連線 API，並建立具有上傳存取權限的團隊金鑰。",
        p2: "記下發行者 ID 和金鑰 ID，然後下載 .p8 檔案。 Apple 只允許您下載一次，所以請確保安全。",
        p3: "將 key_id、issuer_id 和 .p8 的內容合併到一個 JSON 檔案中。將其另存為 .amble/store/asc-api-key.json，或將 ASC_API_KEY_PATH 指向它。",
        p4: "這是上傳密鑰。它不是應用程式內購買金鑰，也不是您的 Apple ID 密碼。",
        link1: "使用 App Store 連結 API",
        link2: "開啟 App Store 連接",
      },
      "android-signing": {
        title: "設定發布簽名",
        p1: "Google Play 拒絕使用偵錯金鑰庫簽署的套件，因此該專案需要自己的上傳金鑰庫。將金鑰庫及其密碼保存在安全的地方；遺失它們意味著您無法更新應用程式。",
        p2: "使用 keytool 產生一個，然後新增一個指向 android/app/build.gradle 中的 storeFile 的發布簽章配置，並從發佈建置類型中使用它。",
        p3: "Amble 在僅存在模板調試配置時拒絕構建，因為生成的包不會被接受。",
        link1: "Expo 本機憑證",
        link2: "Android 應用程式簽名",
      },
      "android-toolchain": {
        title: "安裝 Android 建置工具",
        p1: "發布版本需要 JDK 和 Android SDK。 Android Studio 一步安裝兩者。",
        p2: "Android Studio 為您設定 ANDROID_HOME。如果您以其他方式安裝了 SDK，請設定 ANDROID_HOME 或 ANDROID_SDK_ROOT 以便 Gradle 可以找到它。",
        p3: "Amble 重複使用專案的 Gradle 包裝器，因此您不需要單獨安裝 Gradle。",
        link1: "安裝 Android Studio",
      },
      "ios-build": {
        title: "在這台 Mac 上建置 iOS",
        p1: "Apple 要求 iOS 版本從 Mac 簽名和上傳。 Amble 在此處運行構建，然後上傳 App Store .ipa。",
        p2: "安裝 Xcode 及其命令列工具，開啟 Xcode 一次，然後使用您的 Apple ID 登入。 Amble 使用 Xcode 的自動簽名，因此您無需匯出憑證或設定檔。",
        p3: "Amble 在每次發布之前都會增加 expo.ios.buildNumber，因此 App Store Connect 接受重複上傳。 App Store 連接鍵上傳建置；它沒有簽署。",
        link1: "快速通道協同設計",
        link2: "Expo建構簡介",
      },
      "build-android": {
        title: "建置並上傳包",
        p1: "Amble 碰撞 expo.android.versionCode，在缺少時生成本機項目，並為您運行 Gradle 版本構建。",
        p2: "建置會在 android/app/build/outputs/bundle/release/app-release.aab 下產生 .aab。",
        p3: "上傳以草稿版本的形式在內部軌道上開始。測試完成後，將其作為一個單獨的、深思熟慮的步驟升級到生產。",
        link1: "Google Play 發行曲目",
      },
    },
  },
} as const;

export function withStorePublish<Resource extends object>(
  resource: Resource,
  locale: SupportedLocale,
) {
  return { ...resource, storePublish: storePublishResources[locale] };
}
