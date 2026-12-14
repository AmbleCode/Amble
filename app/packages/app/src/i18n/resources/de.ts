// Machine-made translation of the English catalog. Native review is required before release.
// Some strings reuse translations from the MIT-licensed reference source recorded in
// legal/licenses/hermes-conduit-d5fb400c-MIT.txt and legal/third-party-notices.txt.
// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export const de = {
  dependencyAlerts: {
    title: "Abhängigkeitswarnungen",
    subtitle:
      "GitHub Dependabot-Warnungen für dieses Repository. Die Auswirkungen des Projekts müssen untersucht werden.",
    refresh: "Benachrichtigungen aktualisieren",
    reading: "Benachrichtigungen werden gelesen…",
    updateHost:
      "Aktualisieren Sie Amble auf diesem Computer, um Abhängigkeitswarnungen zu lesen.",
    connect:
      "Stellen Sie eine Verbindung zu diesem Computer her, um Warnungen zu lesen.",
    initial:
      "Aktualisieren Sie, um Warnungen mit der vorhandenen GitHub CLI-Anmeldung dieses Computers zu lesen.",
    needsFullAccess:
      "Abhängigkeitswarnungen erfordern Vollzugriff auf diesen Computer und dieses Projekt.",
    readAt: "{{repository}} · Lesen Sie {{time}}",
    partial:
      "Zeigt 50 der zuletzt aktualisierten Warnungen. Dies ist eine unvollständige Liste.",
    severityLabel: "Dringlichkeit",
    chooseSeverity: "Wählen Sie den Schweregrad",
    noSeverities: "Keine Schweregrade verfügbar.",
    severity: {
      all: "Alle Schweregrade",
      critical: "Kritisch",
      high: "Hoch",
      medium: "Mittel",
      low: "Niedrig",
      unknown: "Unbekannt",
    },
    noMatch: "Keine Warnungen entsprechen diesem Filter.",
    noOpen:
      "GitHub hat bei dieser Lektüre keine offenen Warnungen gemeldet. Dies ist keine Sicherheitsbewertung.",
    rowLabel: "Warnung {{number}}: {{package}}, {{severity}}",
    previousRead: "Vorherige Lektüre; vor Gebrauch auffrischen.",
    scope: {
      runtime: "Laufzeitabhängigkeit",
      development: "Entwicklungsabhängigkeit",
      unknown: "Abhängigkeit unbekannten Umfangs",
    },
    affected: "Betroffen: {{range}}",
    firstPatched: "Erste gepatchte Version: {{version}}",
    noPatched: "Keine gepatchte Version gemeldet.",
    githubStatus: "GitHub Status: {{state}}",
    prepare: "Reparaturentwurf erstellen",
    draftField: "Reparaturentwurf",
    draftAccessibility: "Entwurf zur Abhängigkeitsreparatur",
    draftHint:
      "Überprüfen und bearbeiten Sie es und fügen Sie es dann zu Ihrer Konversation hinzu. Das Senden bleibt explizit.",
    add: "Zum Gesprächsentwurf hinzufügen",
    clear: "Klarer Reparaturentwurf",
    notice: {
      added: "Zu einem nicht gesendeten Konversationsentwurf hinzugefügt.",
      draftLimit:
        "Behalten oder löschen Sie Ihren aktuellen Reparaturentwurf, bevor Sie weitere Benachrichtigungen auswählen.",
    },
    errors: {
      DEPENDENCY_ALERTS_BUSY:
        "Eine weitere Warnungslesung wird ausgeführt. Versuchen Sie es erneut, wenn der Vorgang abgeschlossen ist.",
      DEPENDENCY_ALERTS_DENIED:
        "Abhängigkeitswarnungen erfordern aktuellen Vollzugriff auf dieses Projekt.",
      DEPENDENCY_ALERTS_CLI_MISSING:
        "GitHub CLI (gh) wurde auf diesem Computer nicht gefunden. Installieren Sie es, führen Sie `gh auth login` aus und aktualisieren Sie es.",
      DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
        "GitHub CLI auf diesem Computer ist nicht angemeldet oder die Anmeldung ist abgelaufen. Führen Sie dort `gh auth login` aus und aktualisieren Sie dann.",
      DEPENDENCY_ALERTS_SCOPE_MISSING:
        "Der GitHub CLI-Anmeldung auf diesem Computer fehlt die Berechtigung zum Lesen von Warnungen. Führen Sie dort `gh auth refresh -h github.com -s security_events` aus und aktualisieren Sie dann.",
      DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
        "Das auf diesem Computer angemeldete Konto GitHub kann die Warnungen dieses Repositorys nicht lesen. Überprüfen Sie das Konto mit `gh auth status`. Es benötigt Schreibzugriff auf das Repository oder die Rolle des Sicherheitsmanagers; Ein feinkörniges Token benötigt außerdem „Dependabot-Warnungen: Lesen“.",
      DEPENDENCY_ALERTS_DISABLED:
        "Dependabot-Warnungen sind für dieses Repository deaktiviert. Ein Repository-Administrator kann sie in den Sicherheitseinstellungen des Repositorys unter GitHub aktivieren und dann aktualisieren.",
      DEPENDENCY_ALERTS_ARCHIVED:
        "Dieses Repository ist archiviert, daher stellt GitHub keine Dependabot-Warnungen dafür bereit.",
      DEPENDENCY_ALERTS_RATE_LIMITED:
        "Das Anfragelimit von GitHub für dieses Konto ist aufgebraucht. Warten Sie eine Weile und aktualisieren Sie dann.",
      DEPENDENCY_ALERTS_NETWORK:
        "Dieser Computer konnte keine Antwort von GitHub erhalten. Überprüfen Sie die Internetverbindung und aktualisieren Sie sie.",
      DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
        "Die Original-Remote dieses Projekts fehlt oder ist nicht auf github.com. Abhängigkeitswarnungen benötigen ein github.com-Repository; Überprüfen Sie mit `git remote -v`.",
      DEPENDENCY_ALERTS_SCOPE_CHANGED:
        "Das Repository, die Warnung oder die Konversation hat sich geändert. Ihr Entwurf bleibt erhalten. Überprüfen Sie die Quelle und das Ziel, bevor Sie es erneut versuchen.",
      DEPENDENCY_ALERTS_INVALID_RESPONSE:
        "GitHub hat eine nicht unterstützte oder übergroße Alarmantwort zurückgegeben. Aktualisieren Sie, um es erneut zu versuchen.",
      DEPENDENCY_ALERTS_NO_REPLY:
        "Der Computer, auf dem dieses Projekt ausgeführt wird, hat keine Warnungen zurückgegeben. Überprüfen Sie die Verbindung dazu und aktualisieren Sie sie anschließend.",
      DEPENDENCY_ALERTS_UNAVAILABLE:
        "Warnungen konnten nicht gelesen werden. Führen Sie in diesem Projekt auf diesem Computer `gh api repos/{owner}/{repo}/dependabot/alerts` aus, um die Antwort von GitHub anzuzeigen.",
    },
  },
  publicLinks: {
    sectionTitle: "Links zum öffentlichen Dienst",
    notMountedTitle:
      "Auf diesem Computer sind keine öffentlichen Links verfügbar",
    notMountedListener:
      "Fügen Sie einen dedizierten serviceProxy.listen-Listener hinzu und behalten Sie dann bei, dass der Daemon-Listener nur Loopback oder passwortgeschützt ist.",
    notMountedPassword:
      "Legen Sie ein Daemon-Passwort fest oder behalten Sie bei, dass der Daemon-Listener nur Loopback verwendet, und öffnen Sie dann dieses Fenster erneut.",
    notMountedCode: "PUBLIC_LINK_NOT_MOUNTED",
  },
  pluginCombobox: {
    searching: "Suche...",
    empty: "Keine Ergebnisse",
    failed: "Suche fehlgeschlagen: {{message}}",
  },
  paneFind: {
    connectionFailure:
      "Dieser Chat konnte nicht durchsucht werden. Überprüfen Sie die Hostverbindung und versuchen Sie es erneut.",
    historyChangedFailure:
      "Der Chat hat sich während der Suche geändert. Suchen Sie erneut.",
    revealFailure:
      "Diese Übereinstimmung konnte nicht angezeigt werden. Wiederholen.",
    searching: "Suche...",
    loading: "Wird geladen …",
    failed: "fehlgeschlagen",
    retry: "Erneut versuchen",
    title: "Finden",
    placeholder: "Suchen im Bereich",
    close: "Schließen Sie die Suche",
    matches: "Finden Sie Übereinstimmungen",
    previous: "Vorheriges Spiel",
    next: "Nächstes Spiel",
    toggleReplace: "Ersetzen umschalten",
    replaceWith: "Ersetzen durch",
    replace: "Ersetzen",
    replaceAll: "Alles ersetzen",
    noMatches: "Keine Übereinstimmungen",
    position: "{{current}} von {{total}}",
    total: "{{total}} Übereinstimmungen",
  },
  common: {
    bottomSheetBackdrop: "Bot Tom-Blatt-Hintergrund",
    back: "Zurück",
    loading: "Laden...",
    actions: {
      save: "Sichern",
      back: "Zurück",
      cancel: "Abbrechen",
      close: "Schließen",
      copy: "Kopieren",
      copyLine: "Zeile kopieren",
      dismiss: "Schließen",
      reload: "Neu laden",
      retry: "Erneut versuchen",
      search: "Suchen",
      select: "Wählen",
      selectAll: "Alles auswählen",
      details: "Details",
    },
    placeholders: {
      search: "Suchen...",
    },
    empty: {
      noResults: "Keine Ergebnisse gefunden",
      noOptionsMatchSearch: "Keine Optionen entsprechen Ihrer Suche.",
    },
    states: {
      loading: "Laden...",
      starting: "Beginnt...",
      copied: "Kopiert",
      copiedLabel: "Kopiert {{label}}",
      downloadComplete: "Download abgeschlossen",
      downloadFailed: "Der Download ist fehlgeschlagen",
    },
    errors: {
      error: "Fehler",
      unableToSave: "Speichern nicht möglich",
      unableToCopy: "Kopieren nicht möglich",
      nameRequired: "Name ist erforderlich",
      daemonUnavailable: "Daemon nicht verfügbar",
      daemonClientUnavailable: "Daemon-Client nicht verfügbar",
      daemonClientDisconnected: "Daemon-Client ist nicht verbunden",
      noFileFound: "Keine Datei gefunden für {{token}}",
      folderOutsideWorkspace:
        "{{path}} befindet sich außerhalb dieses Arbeitsbereichs",
      unexpectedDictationError:
        "Beim Bearbeiten des Diktats ist ein unerwarteter Fehler aufgetreten.",
      hostNotConnected: "Der Host ist nicht verbunden",
    },
    connectionStatus: {
      online: "Online",
      connecting: "Verbinden",
      offline: "Offline",
      error: "Fehler",
      idle: "Leerlauf",
    },
  },
  shell: {
    menu: {
      toggleSidebar: "Seitenleiste umschalten",
      open: "Menü öffnen",
      close: "Menü schließen",
    },
    commandCenter: {
      placeholder: "Durchsuchen Sie Arbeitsbereiche, Dateien und Aktionen ...",
      placeholderWithoutFiles: "Arbeitsbereiche und Aktionen durchsuchen...",
      filePlaceholder: "Dateien durchsuchen...",
      workspacePlaceholder: "Arbeitsbereiche durchsuchen...",
      actionPlaceholder: "Suchaktionen...",
      searchingFiles: "Dateien werden gesucht...",
      noMatches: "Keine Übereinstimmungen",
      actions: "Aktionen",
      files: "Dateien",
      workspaces: "Arbeitsbereiche",
      recentWorkspaces: "Aktuelle Arbeitsbereiche",
      tabs: {
        all: "Alle",
        workspaces: "Arbeitsbereiche",
        files: "Dateien",
        actions: "Aktionen",
      },
      newAgent: "Neuer Agent",
      open: "Öffnen Sie {{name}}",
      openInSidePane: "Öffnen Sie {{name}} im Seitenbereich",
      openInFocusedPane: "Öffnen Sie {{name}} im fokussierten Bereich",
      addProject: "Projekt hinzufügen",
      home: "Heim",
      groupByProject: "Nach Projekt gruppieren",
      groupByStatus: "Nach Status gruppieren",
      copyBrowserHostName: "Kopieren Sie den Hostnamen des Browsers",
      profileGroupLabel: "Profil",
      profileSearchKeywords: "Profil Profilagent-Profilvoreinstellung anwenden",
      modelGroupLabel: "Modell",
      modelSearchKeywords:
        "Modell wechseln Modell ändern Modell einstellen Modell auswählen Modell auswählen",
      thinkingGroupLabel: "Denkt nach",
      thinkingSearchKeywords: "Argumentation Anstrengung Denken denken",
      modeGroupLabel: "Modus",
      modeSearchKeywords: "Zugriffsberechtigungsgenehmigungsmodus",
      planModeGroupLabel: "Planmodus",
      planModeSearchKeywords: "Planplanungsplanmodus",
      fastModeGroupLabel: "Schnell",
      fastModeSearchKeywords: "hohe Geschwindigkeit, geringe Latenz",
      settingOn: "Ein",
      settingOff: "Aus",
    },
  },
  composer: {
    placeholders: {
      desktop:
        "Schreiben Sie dem Agenten eine Nachricht, markieren Sie @files oder verwenden Sie /commands und /skills.",
      mobile: "Nachricht, @files, /commands",
      fallback: "Nachricht...",
      terminal: "Prompt",
    },
    input: {
      accessibilityLabel: "Nachrichtenagent...",
      terminalAccessibilityLabel: "Terminal-Eingabeaufforderung",
      fullscreen: "Vollbild",
      exitFullscreen: "Beenden Sie den Vollbildmodus",
      focusHint: "{{shortcut}} zum Fokussieren",
      addAttachment: "Anhang hinzufügen",
      interruptAgent: "Interrupt-Agent",
      queueMessage: "Warteschlangennachricht",
      sendAndInterrupt: "Senden und unterbrechen",
      sendAndSteer: "Senden und steuern",
      sendMessage: "Nachricht senden",
      longPressToQueue: "Lange drücken, um in die Warteschlange zu gelangen",
      longPressToSendNow: "Lange drücken, um jetzt zu senden",
      queue: "Einreihen",
      send: "Senden",
    },
    cancel: {
      cancelingAgent: "Stornierender Agent",
      stopAgent: "Agent stoppen",
      interrupt: "Unterbrechen",
    },
    voice: {
      enableVoiceMode: "Aktivieren Sie den Sprachmodus",
      voiceMode: "Sprachmodus",
      unmuteVoiceMode: "Stummschaltung des Sprachmodus aufheben",
      muteVoiceMode: "Sprachmodus stumm schalten",
      stopDictation: "Diktieren beenden",
      startDictation: "Diktat starten",
      unmuteVoice: "Stummschaltung der Stimme aufheben",
      muteVoice: "Stumme Stimme",
      dictation: "Diktat",
      interruptBeforeVoice:
        "Unterbrechen Sie den Agenten, bevor Sie den Sprachmodus starten",
    },
    queue: {
      title: "Nachrichten in der Warteschlange",
      edit: "Nachricht in der Warteschlange bearbeiten",
      sendNow: "Senden Sie jetzt eine Nachricht in der Warteschlange",
      cancel: "Nachricht in der Warteschlange abbrechen",
      paused:
        "Die Warteschlange wurde angehalten, bis Sie eine Nachricht senden",
      sentBy: "Gesendet von {{title}}",
      agentFinished: "{{title}} fertig",
      agentErrored: "{{title}} fehlerhaft",
      agentNeedsPermission: "{{title}} benötigt eine Erlaubnis",
      agentClosed: "{{title}} geschlossen",
      changeRequestUpdate: "PR Update",
      changeRequestUpdate_mr: "MR Update",
      switchesTo: "Wechselt zu {{provider}}",
      attachmentCount_one: "{{count}} Anhang",
      attachmentCount_other: "{{count}} Anhänge",
      alreadySending: "Die Nachricht wird bereits gesendet",
      loadFailed: "Die Warteschlange konnte nicht geladen werden",
      retry: "Erneut versuchen",
    },
    attachments: {
      addImage: "Bild hinzufügen",
      pasteImage: "Bild einfügen",
      addFile: "Datei hochladen",
      addIssueOrPr: "Problem hinzufügen oder PR",
      addIssueOrPr_mr: "Problem hinzufügen oder MR",
      attachPluginSource: "{{source}} anhängen",
      dropImagesHere: "Legen Sie Bilder hier ab",
      dropFilesHere: "Legen Sie die Dateien hier ab",
      openImage: "Bildanhang öffnen",
      removeAttachment: "Anhang entfernen",
      removeImage: "Bildanhang entfernen",
      removeFile: "Dateianhang entfernen",
      openGithub: "Öffnen Sie {{kind}} {{number}}",
      removeGithub: "Entfernen {{kind}} {{number}}",
      element: "Element",
      openBrowserElement: "Browser-Element-Anhang öffnen",
      removeBrowserElement: "Entfernen Sie den Browserelement-Anhang",
      openReview: "Bewertungsanhang öffnen",
      removeReview: "Bewertungsanhang entfernen",
      recentPrompts: "Aktuelle Eingabeaufforderungen",
      addMedia: "Fügen Sie Fotos oder Videos hinzu",
    },
    errors: {
      removePluginCommandAttachments:
        "Entfernen Sie Anhänge, um /{{command}} auszuführen.",
      failedToSend: "Nachricht konnte nicht gesendet werden",
      failedToCreateAgent: "Agent konnte nicht erstellt werden",
      noHostSelected: "Kein Host ausgewählt",
      initialPromptRequired: "Eine erste Aufforderung ist erforderlich",
      alreadyLoading: "Wird bereits geladen",
      uploadFailed: "Datei konnte nicht hochgeladen werden",
      noClipboardImage:
        "Kein Bild in der aktuellen Zwischenablage. Versuchen Sie, über Ihre Tastatur einzufügen.",
      pasteImageFailed: "Das Bild konnte nicht eingefügt werden",
      fileTooLarge: "{{fileName}} ist zu groß (maximal {{size}})",
    },
    providerSwitch: {
      switchingNextMessage:
        "Wechselt bei der nächsten Nachricht zu {{provider}}.",
      switchingAfterTurn: "Wechselt nach dieser Runde zu {{provider}}.",
    },
    clientCommands: {
      archiveAgent: "Archivieren Sie den aktuellen Agenten",
      freshDraft:
        "Archivieren Sie diesen Agenten und starten Sie einen neuen Entwurf",
      sendLater:
        "Stellen Sie diese Nachricht für einen bestimmten Zeitraum oder für den Fall, dass die Nutzung zurückgesetzt wird, in die Warteschlange",
      togglePet: "Das schwebende Haustier ein- oder ausblenden",
      hatchPet:
        "Schlüpfen Sie anhand einer Beschreibung aus einem neuen Haustier",
      orchestration:
        "Führen Sie eine Aufgabe auf den Modellen dieses Hosts und Ihren anderen Geräten aus",
    },
    github: {
      searching: "Suche...",
      noResults: "Keine Ergebnisse gefunden.",
      searchPlaceholder: "Suchprobleme und PRs...",
      searchPlaceholder_mr: "Suchprobleme und MRs...",
      title: "Problem anhängen oder PR",
      title_mr: "Problem anhängen oder MR",
    },
    recentPrompts: {
      title: "Aktuelle Eingabeaufforderungen",
      searchPlaceholder: "Suchaufforderungen...",
      empty:
        "In dieser Konversation wurden keine Eingabeaufforderungen geladen",
      noMatch: "Keine passenden Eingabeaufforderungen",
      hint: "Fügt Ihrem Entwurf Text hinzu. Anhänge sind nicht im Lieferumfang enthalten.",
    },
  },
  agentControls: {
    provider: {
      fallback: "Anbieter",
      select: "Wählen Sie den Agentenanbieter aus",
    },
    thinking: {
      title: "Denkt nach",
      unknown: "Unbekannt",
      extraHigh: "Sehr hoch",
      select: "Denkoption auswählen",
      selectWithValue: "Denkoption auswählen ({{value}})",
    },
    model: {
      unknown: "Unbekanntes Modell",
    },
    features: {
      title: "Merkmale",
      open: "Offene Agentenfunktionen",
      on: "Ein",
      off: "Aus",
    },
    mode: {
      title: "Modus",
      searchPlaceholder: "Suchmodi...",
      selectWithValue: "Agentenmodus auswählen ({{value}})",
      projectGroup: "Aus diesem Projekt",
    },
    sheet: {
      title: "Agenteneinstellungen",
    },
    hints: {
      thinking: "Denkmodus",
      model: "Modell wechseln",
      mode: "Modus ändern",
    },
  },
  agentStream: {
    empty: "Beginnen Sie mit diesem Agenten zu chatten...",
    scrollToBottom: "Scrollen Sie nach unten",
    historyLoadFailed: "Der Agentenverlauf konnte nicht geladen werden",
    messageCapped: "Diese Nachricht wurde begrenzt ({{bytes}} Bytes).",
    permission: {
      rejectedPlan: "Abgelehnter Plan",
      approvedPlan: "Genehmigter Plan",
      canceledPlan: "Abgebrochener Plan",
      plan: "Vorhaben",
      required: "Erlaubnis erforderlich",
      deny: "Leugnen",
      accept: "Akzeptieren",
      implement: "Implementieren",
      question: "Wie möchten Sie fortfahren?",
      proposedPlan: "Vorgeschlagener Plan",
    },
  },
  agentPanel: {
    states: {
      notFound: "Agent nicht gefunden",
      failedToLoad: "Der Agent konnte nicht geladen werden",
      reconnecting: "Wieder verbinden",
      updating: "Nachrichten aktualisieren",
      loadingAgent: "Ladeagent",
      loadingHistory: "Agentenverlauf wird geladen",
      timelineSyncFailed:
        "Der Agentenverlauf konnte nicht aktualisiert werden.",
      timelineSyncRetrying: "Erneuter Versuch…",
      archivingTitle: "Archivierungsagent...",
      archivingSubtitle:
        "Bitte warten Sie, während wir diesen Agenten archivieren.",
    },
    unavailable: {
      selectedHost: "Ausgewählter Gastgeber",
      unknownHost:
        "Dieser Agent kann nicht geöffnet werden, da {{serverLabel}} auf diesem Gerät nicht konfiguriert ist.",
      addHost:
        "Fügen Sie den Host in den Einstellungen hinzu oder öffnen Sie einen Agenten auf einem konfigurierten Server, um fortzufahren.",
      preparingSession: "{{serverLabel}} Sitzung wird vorbereitet...",
      connecting: "Verbindung mit {{serverLabel}} herstellen...",
      showSoon: "Wir werden diesen Agenten gleich zeigen.",
      showWhenOnline:
        "Wir zeigen diesen Agenten an, sobald der Host online ist.",
      reconnectingTo: "Verbindung zu {{serverLabel}} wird wiederhergestellt...",
      showAgainWhenReachable:
        "Wir werden diesen Agenten erneut anzeigen, sobald der Host erreichbar ist.",
    },
    archived: {
      callout: "Dieser Agent ist archiviert",
      unarchive: "Dearchivieren",
      unarchiving: "Archivierung wird aufgehoben...",
    },
  },
  sessions: {
    title: "Geschichte",
    empty: "Noch keine Sitzungen",
    noMatches: "Keine Sitzungen stimmen überein",
    tooManyMatches: "Zu viele Übereinstimmungen – grenzen Sie Ihre Suche ein",
    hostLoadFailed: "{{host}}: Der Verlauf konnte nicht geladen werden",
    searchPlaceholder: "Suchverlauf",
    actions: {
      loadMore: "Mehr laden",
      clearSearch: "Suche löschen",
    },
    matchUser: "Benutzernachricht",
    matchAssistant: "Antwort des Assistenten",
    contentSearchPartial:
      "{{host}}: Durchsucht gespeicherte Nachrichten-Schnappschüsse. Möglicherweise fehlt ein Teil der Historie.",
    contentSearchUnavailable:
      "{{host}}: Durchsucht nur Namen, Titel und Branchen.",
    contentSearchLimited:
      "{{host}}: Die Nachrichtensuche hat ihr Limit erreicht. Versuchen Sie eine engere Suche.",
  },
  waiting: {
    title: "wartet",
    subtitle:
      "Chats warten auf eine gewisse Zeit oder auf die Rückkehr der Nutzung",
  },
  sendLater: {
    title: "Später senden",
    cancel: "Abbrechen",
    submit: "Zeitplan",
    scheduling: "Terminplanung...",
    whenLabel: "Wann",
    whenHint:
      "Eine Verzögerung (2h, 45m), eine Uhrzeit (21:30 Uhr), ein Datum (10.12.2026) oder ein Reset.",
    whenPlaceholder: "2h, 21:30 Uhr, 10.12.2026 oder zurückgesetzt",
    whenInvalid: "Verwenden Sie 2h, 21:30 Uhr, 10.12.2026 oder zurücksetzen.",
    open: "Später senden",
  },
  agentList: {
    fallbackTitle: "Neue Sitzung",
    dateSections: {
      recent: "Letzte",
      today: "Heute",
      yesterday: "Gestern",
      thisWeek: "Diese Woche",
      thisMonth: "Diesen Monat",
      older: "Älter",
    },
    status: {
      initializing: "Wird gestartet",
      idle: "Leerlauf",
      running: "Läuft",
      error: "Fehler",
      closed: "Geschlossen",
    },
    badges: {
      archived: "Archiviert",
      pending: "{{count}} ausstehend",
      attention: "Aufmerksamkeit",
    },
    archiveSheet: {
      hostOffline: "Hosten Sie offline",
      runningAgent:
        "Dieser Agent läuft noch. Durch die Archivierung wird der Agent gestoppt.",
      archive: "Archivieren",
      title: "Archivagent?",
      message:
        "Durch die Archivierung wird dieser Agent gestoppt und aus den aktiven Listen auf allen verbundenen Geräten entfernt. Verwaltete Subagenten können auch archiviert werden. Die Konversation bleibt in den archivierten Chats gespeichert, wo Sie sie aus dem Archiv entfernen können.",
      failed:
        "Der Agent konnte nicht archiviert werden. Überprüfen Sie die Computerverbindung und versuchen Sie es erneut.",
    },
  },
  message: {
    diagram: {
      diagram: "Diagramm",
      zoomIn: "Vergrößern",
      zoomOut: "Herauszoomen",
      resetZoom: "Ansicht zurücksetzen",
      fullscreen: "Vollbild",
      viewSource: "Quelle ansehen",
      viewDiagram: "Diagramm ansehen",
    },
    actions: {
      copyQuote: "Zitat kopieren",
      copyCode: "Code kopieren",
      copyTurn: "Wende kopieren",
      copyMessage: "Nachricht kopieren",
      forkMenu: "Fork-Chat von hier aus",
      turnStats: "Turn-Statistiken",
      forkInNewTab: "Geben Sie einen neuen Tab ein",
      forkInNewWorkspace: "Geben Sie einen neuen Arbeitsbereich ein",
      forkUnavailable: "Aktualisieren Sie den Host, um dies zu verwenden.",
      forkMissingWorkspace:
        "Dieser Agent befindet sich nicht in einem Arbeitsbereich.",
      forkFailed: "Der Chat konnte nicht aufgeteilt werden",
      openFile: "Datei öffnen",
      copied: "Kopiert",
      forkInNewChat: "Betreten Sie einen neuen Chat",
    },
    attachments: {
      dismissImage: "Bild verwerfen",
      closeImage: "Bild schließen",
      imageLoadFailed: "Bild konnte nicht geladen werden",
      imageUnavailable: "Bild nicht verfügbar",
      imagePreviewUnavailable: "Bildvorschau nicht verfügbar.",
      imagePreviewLoadFailed: "Bildvorschau konnte nicht geladen werden.",
      review: "Überprüfung",
      commentsOne: "1 Kommentar",
      commentsMany: "{{count}} Kommentare",
      textAttachment: "Textanhang",
      text: "Text",
      file: "Datei",
      openInTab: "Im Tab öffnen",
      openChatHistory: "Chatverlauf öffnen",
      chatHistoryTitle: "Chatverlauf",
      chatHistorySnapshot:
        "Die ursprüngliche Konversation ist nicht mehr verfügbar. Zeigt die mit dieser Nachricht gespeicherte Kopie.",
      chatHistoryUnavailable: "Dieser Chatverlauf ist nicht mehr verfügbar.",
    },
    speak: {
      header: "Speiche",
    },
    activity: {
      details: "Details",
    },
    dictation: {
      insecureContext:
        "Öffnen Sie Amble über HTTPS oder localhost, um das Mikrofon zu verwenden.",
      unsupported: "Das Diktat ist in diesem Browser nicht verfügbar.",
      noMicrophone:
        "Schließen Sie ein Mikrofon an und versuchen Sie es erneut.",
      permissionDenied:
        "Erlauben Sie den Mikrofonzugriff und versuchen Sie es erneut.",
      startFailed:
        "Das Diktat konnte nicht gestartet werden. Versuchen Sie es erneut.",
      paused: "Mikrofon unterbrochen. Ich warte auf die Wiederaufnahme …",
      start: "Starten Sie das Sprachdiktieren",
      cancel: "Diktieren abbrechen",
      retry: "Diktat erneut versuchen",
      insert: "Transkription einfügen",
      insertAndSend: "Transkript einfügen und versenden",
      failed: "Diktat fehlgeschlagen: {{error}}",
      failedRetry:
        "Das Diktat ist fehlgeschlagen. Tippen Sie auf „Wiederholen“.",
      liveStarted:
        "Diktieren. Wörter erscheinen in der Nachricht, sobald sie erkannt werden.",
      liveDone: "Durch das Diktat wurden {{count}} Wörter hinzugefügt.",
      liveDone_one: "Diktat hat {{count}} Wort hinzugefügt.",
      liveDone_other: "Durch das Diktat wurden {{count}} Wörter hinzugefügt.",
      liveFailedKept:
        "Das Diktat ist fehlgeschlagen. Die bisher erkannten Wörter bleiben in der Nachricht erhalten.",
    },
    question: {
      responseFailed:
        "Ihre Antwort konnte nicht gesendet werden. Versuchen Sie es erneut.",
      submit: "Einreichen",
      next: "Nächste",
      answerPlaceholder: "Geben Sie Ihre Antwort ein...",
      otherPlaceholder: "Andere...",
    },
    backgroundWork: {
      heartbeat: "Herzschlag",
      pillOne: "1 Hintergrundaufgabe",
      pillMany: "{{count}} Hintergrundaufgaben",
      notRunning: "Läuft nicht mehr",
      dismiss: "Schließen",
      stop: "Stoppen",
      stopping: "Anhalten…",
      stopError: "Stopp konnte nicht bestätigt werden.",
      label: "Im Hintergrund",
      title: "Hintergrundarbeit",
      waiting: "Warten auf Details zur Hintergrundarbeit",
      error: "Hintergrundarbeit konnte nicht geladen werden",
      retry: "Erneut versuchen",
      running: "Hintergrundarbeit läuft",
      shell: "Hülse",
      monitor: "Monitor",
      other: "Andere Arbeit",
    },
    todo: {
      title: "Aufgaben",
      empty: "Noch keine Aufgaben.",
      tasksProgress: "{{completed}}/{{total}} Aufgaben",
      activity: {
        created: "{{count}} Aufgaben erstellt",
        added: "Hinzugefügt",
        started: "Begonnen",
        completed: "Abgeschlossen",
      },
      currentTask: "Aktuelle Aufgabe: {{task}}",
    },
    turnFooter: {
      workedFor: "Arbeitete für {{duration}}",
    },
    providerSwitch: {
      switched: "Von {{from}} auf {{to}} umgestellt",
      contextSummary:
        "{{count}} Elemente übertragen ({{chars}} / {{budget}} Zeichen)",
      trimmed: "Gekürzt: {{reasons}}",
      reasonTailWindow: "ältere Geschichte jenseits des Fensters",
      reasonCharBudget: "Charakterbudget",
    },
    compaction: {
      loading: "Verdichten...",
      auto: "Kontext automatisch komprimiert",
      manual: "Kontext manuell komprimiert",
      withTokens: "Kontextkomprimiert ({{tokens}}K Token)",
      completed: "Kontext verdichtet",
    },
    video: {
      play: "Abspielen",
      pause: "Pausieren",
      mute: "Stumm",
      unmute: "Stumm aus",
      volume: "Volumen",
    },
  },
  importSession: {
    title: "Sitzung importieren",
    chooseHostTitle: "Vom Host importieren",
    searchPlaceholder: "Suchsitzungen...",
    scope: {
      host: "Sitzungen am {{host}}",
      workspace: "Dieser Arbeitsbereich",
    },
    filters: {
      all: "Alle",
    },
    status: {
      connectHost:
        "Stellen Sie eine Verbindung zu einem Host her, um Sitzungen zu importieren",
      updateHost: "Aktualisieren Sie den Host, um Sitzungen zu importieren.",
      noProviders: "Es sind keine importierbaren Anbieter aktiviert.",
      loading: "Letzte Sitzungen werden geladen...",
      failedProvider: "{{provider}} Sitzungen konnten nicht geladen werden",
      failedImport: "Die ausgewählte Sitzung konnte nicht importiert werden.",
    },
    actions: {
      refresh: "Sitzungen aktualisieren",
      showAll: "Alle anzeigen",
      loadMore: "Mehr laden",
    },
    preview: {
      untitledSession: "Sitzung ohne Titel",
      noPrompt: "Keine sofortige Vorschau",
    },
    empty: {
      noRecent: "Keine aktuellen Sitzungen zum Importieren.",
      noMatches: "Keine Sitzungen entsprechen Ihrer Suche.",
      alreadyImported: "Alle letzten Sitzungen sind bereits importiert.",
      noProviderSessions: "Keine {{provider}} Sitzungen gefunden.",
    },
    row: {
      importing: "Importieren...",
    },
    providerSessions: "Agentensitzungen",
    handoff: {
      openExport: "Exportdatei öffnen",
      searchConversations: "Suchen Sie nach Konversationstiteln",
      exportLoaded_one:
        "{{name}} · {{count}} Konversation zur Überprüfung bereit",
      exportLoaded_other:
        "{{name}} · {{count}} Gespräche zur Überprüfung bereit",
      ignoredFiles_one: "{{count}} nicht verwandte Datei weggelassen.",
      ignoredFiles_other: "{{count}} nicht verwandte Dateien weggelassen.",
      exportLoaded: "{{name}} · {{count}} Gespräche zur Überprüfung bereit",
      ignoredFiles: "{{count}} nicht verwandte Dateien weggelassen.",
      title: "Datei oder Text",
      hint: "Bringen Sie eine Unterhaltung von ChatGPT, Claude oder einer anderen App mit. Fügen Sie den Chattext oder die exportierte Konversation JSON ein und überprüfen Sie sie, bevor Sie fortfahren.",
      source: "Original-Chat-App",
      input: "Gesprächstext oder JSON",
      inputPlaceholder:
        "Fügen Sie eine Konversation oder das JSON aus Ihrem Datenexport ein",
      review: "Überprüfen Sie das Gespräch",
      conversation: "Wählen Sie ein Gespräch",
      showMessage: "Vollständige Nachricht anzeigen",
      hideMessage: "Vollständige Nachricht ausblenden",
      contextSource: "Kontext von {{source}}",
      textOnly:
        "Es ist nur Konversationstext enthalten. Bilder, Dateien, Werkzeugausgaben und alternative Zweige werden nicht übertragen.",
      truncated:
        "Diese Vorschau enthält nur die neuesten {{limit}} Zeichen. Überprüfen oder bearbeiten Sie den genauen Kontext unten, bevor Sie fortfahren.",
      omittedConversations:
        "{{count}} Konversationen hatten keinen unterstützten Text und wurden übersprungen.",
      context: "Zu sendender Kontext",
      contextRequired:
        "Fügen Sie den Konversationskontext hinzu, bevor Sie fortfahren.",
      requestRequired:
        "Beschreiben Sie den nächsten Schritt, bevor Sie fortfahren.",
      project: "Projekt",
      chooseProject: "Wählen Sie ein Projekt",
      noProjects:
        "Fügen Sie ein Projekt auf diesem Computer hinzu oder öffnen Sie ein Projekt, um mit diesem Kontext fortzufahren.",
      provider: "Weiter verwenden",
      chooseProvider: "Wählen Sie Agentensoftware",
      noProviders:
        "Verbinden Sie die Agentensoftware in AI & Agents, um fortzufahren.",
      loadingProviders: "Verfügbare Agentensoftware wird geprüft…",
      providerUnavailable:
        "Die ausgewählte Agentensoftware ist nicht verfügbar. Stellen Sie die Verbindung erneut her oder wählen Sie eine andere aus.",
      projectUnavailable:
        "Das ausgewählte Projekt ist nicht verfügbar. Stellen Sie die Verbindung erneut her oder wählen Sie eine andere aus.",
      nextRequest: "Was möchten Sie als Nächstes tun?",
      requestPlaceholder:
        "Beschreiben Sie den nächsten Schritt für dieses Projekt",
      newSession:
        "Dadurch wird eine neue Sitzung mit dem konfigurierten Konto und den Genehmigungen des ausgewählten Agenten erstellt. Ihr ursprünglicher Web-Chat wird dadurch nicht fortgesetzt.",
      continue: "Fahren Sie mit diesem Kontext fort",
      creating: "Sitzung erstellen…",
      sources: {
        chatgpt: "ChatGPT",
        claude: "Claude",
        other: "Eine weitere App",
      },
      errors: {
        empty: "Fügen Sie eine Konversation ein, um sie zu überprüfen.",
        fileTooLarge:
          "Diese Datei ist größer als 20 MB. Wählen Sie einen kleineren Export oder fügen Sie eine Konversation ein.",
        invalidArchive:
          "Diese ZIP-Datei konnte nicht gelesen werden. Export es erneut oder wählt seine Konversationsdatei JSON aus.",
        unsafeArchive:
          "Diese ZIP-Datei enthält nicht unterstützte Pfade oder Einträge. Wählen Sie stattdessen die Konversationsdatei JSON aus.",
        archiveTooLarge:
          "Diese Postleitzahl überschreitet die Importbeschränkungen. Wählen Sie einen kleineren Export oder eine Konversationsdatei.",
        unsupportedFile:
          "Wählen Sie einen JSON-, Text- oder ZIP-Konversationsexport.",
        readFailed:
          "Die Datei konnte nicht geöffnet werden. Wählen Sie es erneut aus oder fügen Sie die Konversation ein.",
        tooLarge:
          "Verwenden Sie einen kleineren Export oder fügen Sie eine Konversation ein (bis zu 2 Millionen Zeichen und 500 Konversationen).",
        invalidJson:
          "Dieses JSON ist unvollständig oder ungültig. Fügen Sie die komplette Konversation JSON oder den Chattext ein.",
        unsupported:
          "Es wurde kein unterstützter Konversationstext gefunden. Fügen Sie den Chattext, die ChatGPT-Konversation JSON oder die Claude Konversation JSON ein.",
        ambiguousBranch:
          "Der ChatGPT-Konversationszweig konnte nicht ermittelt werden. Fügen Sie stattdessen den Konversationstext ein.",
        createFailed:
          "Die Sitzung konnte nicht erstellt werden. Überprüfen Sie die Verbindung und versuchen Sie es erneut. Bei einem erneuten Versuch mit unverändertem Kontext wird dieselbe Anforderung erneut verwendet.",
        contextTooLarge:
          "Kürzen Sie den Kontext auf 24.000 Zeichen, bevor Sie fortfahren.",
        requestTooLarge:
          "Kürzen Sie die nächste Anfrage auf 8.000 Zeichen, bevor Sie fortfahren.",
      },
    },
    archived: {
      title: "Amble Geschichte",
      open: "Öffnen Sie {{title}}",
      hint: "Von Ihnen archivierte Chats. Wenn man eines öffnet, sieht man es so, wie es war; es wird nichts gesendet.",
      loading: "Archivierte Chats werden geladen…",
      failed: "Archivierte Chats konnten nicht geladen werden.",
      empty: "Keine archivierten Chats.",
      noMatches: "Es stimmen keine archivierten Chats überein.",
    },
    hidden: {
      title: "Versteckte Agenten",
      hint: "Aus der Arbeitsbereichsliste ausgeblendete Agenten. Wenn man eines öffnet, sieht man es so, wie es war; es wird nichts gesendet.",
      loading: "Versteckte Agenten werden geladen…",
      failed: "Ausgeblendete Agenten konnten nicht geladen werden.",
      empty: "Keine versteckten Agenten.",
      noMatches: "Es stimmen keine versteckten Agenten überein.",
    },
    historyFilters: {
      archived: "Archivierte Chats",
    },
    addAll: {
      action: "Alle {{provider}} Chats hinzufügen",
      hint: "Fügt jeden gespeicherten {{provider}}-Chat auf diesem Computer mit seinem Projektordner hinzu. Es wird nichts gesendet.",
      added_one: "{{count}} Konversation hinzugefügt zu Amble.",
      added_other: "{{count}} Konversationen hinzugefügt zu Amble.",
      failed_one: "{{count}} Konversation konnte nicht hinzugefügt werden.",
      failed_other:
        "{{count}} Konversationen konnten nicht hinzugefügt werden.",
      stop: "Stoppen Sie den Import",
      resume: "Wiederholen Sie den Import",
      states: {
        discovering: "Gespeicherte Konversationen finden…",
        adding: "Konversationen hinzufügen…",
        complete: "Verfügbarer Verlauf hinzugefügt",
        stopped: "Der Import wurde gestoppt",
        failed: "Ein Teil der Geschichte muss noch beachtet werden",
      },
      errors: {
        unsupported:
          "Diese App unterstützt die Erkennung des gespeicherten Verlaufs auf diesem Computer nicht. Die vorhandenen Amble-Konversationen bleiben im Amble-Verlauf verfügbar.",
        discovery:
          "Die Geschichte konnte nicht gelesen werden. Überprüfen Sie die Verbindung dieses Computers und die Einrichtung der App und versuchen Sie es dann erneut.",
        import:
          "Einige Konversationen konnten nicht hinzugefügt werden. Ihre erfolgreichen Importe werden gespeichert; Versuchen Sie es erneut, um mit dem Rest fortzufahren.",
        incomplete:
          "Der Host hat Konversationen zurückgegeben, die bereits verarbeitet wurden. Discovery konnte den Abschluss nicht bestätigen. Aktualisieren Sie die Hostverbindung und versuchen Sie es erneut.",
      },
    },
    webApps: {
      chatgptUnavailable:
        "Durch die ChatGPT-Anmeldung erhalten Sie Amble keinen Zugriff auf Ihren Web- oder App-Chat-Verlauf und Ihre Projekte. Codex Sitzungen auf diesem Computer können durch Auswahl von Codex hinzugefügt werden.",
      claudeUnavailable:
        "Amble kann Claude Web- oder App-Chats und Projekte nicht automatisch über eine unterstützte persönliche Verlaufsverbindung lesen. Claude Codesitzungen auf diesem Computer können durch Auswahl von Claude Code hinzugefügt werden.",
    },
    bulk: {
      done: "Fertig",
      selected_one: "{{count}} ausgewählt",
      selected_other: "{{count}} ausgewählt",
      selectAllShown: "Wählen Sie alle angezeigten aus",
      clear: "Klar",
      import_one: "{{count}} Sitzung importieren",
      import_other: "{{count}} Sitzungen importieren",
      importing: "{{completed}} von {{total}} wird importiert...",
      stop: "Stoppen",
      retryFailed_one: "Wiederholung {{count}} fehlgeschlagen",
      retryFailed_other: "Wiederholung {{count}} fehlgeschlagen",
      finished: "Importiert {{imported}} von {{total}}",
      failed_one: "{{count}} fehlgeschlagen",
      failed_other: "{{count}} fehlgeschlagen",
      stopped: "Gestoppt",
    },
    continuationHint:
      "Wählen Sie eine auf diesem Computer gespeicherte Sitzung aus. Continuing verwendet die ursprüngliche Agentensoftware und das verfügbare Konto.",
    fromLink: "Von Link",
    recoveryHint:
      "Importieren Sie eine archivierte Sitzung erneut, um die Konversation wiederherzustellen.",
  },
  workspace: {
    route: {
      loading: "Arbeitsbereich wird geladen",
      connecting: "Verbinden",
      hostOffline: "{{hostName}} ist offline",
      cannotReachHost: "{{hostName}} kann nicht erreicht werden",
      hostStatus: "Hoststatus: {{status}}",
      needsHostUpgrade:
        "Aktualisieren Sie Ihren Host, um diesen Arbeitsbereich wiederherzustellen",
      manageHost: "Host verwalten",
      recovery: {
        archivedTitle: "Arbeitsbereich archiviert",
        restoreDescription:
          "Stellen Sie {{workspaceName}} wieder her, um zu seinen Agenten zurückzukehren. Sein Arbeitsbaum wird den Zweig {{branch}} verwenden.",
        restoreWithoutBranchDescription:
          "Stellen Sie {{workspaceName}} wieder her, um zu seinen Agenten zurückzukehren.",
        unarchiveDescription:
          "{{workspaceName}} ist archiviert. Entpacken Sie es, um es erneut zu öffnen.",
        restoreAction: "Wiederherstellen",
        unarchiveAction: "Dearchivieren",
        restoringTitle: "Arbeitsbereich wird wiederhergestellt",
        restoringAction: "Wiederherstellung...",
        unavailableTitle: "Arbeitsbereich nicht verfügbar",
        checkFailedTitle: "Der Arbeitsbereich konnte nicht überprüft werden",
      },
    },
    hoverCard: {
      scriptsAccessibility: "Arbeitsbereichsskripte",
      copyPath: "Pfad kopieren",
      copyBranchName: "Filialnamen kopieren",
      copied: "Kopiert",
    },
    linkActions: {
      openInPaseo: "Geöffnet in Amble",
      openInDefaultBrowser: "Im Standardbrowser öffnen",
      copyLink: "Link kopieren",
      linkCopiedLabel: "Link",
    },
    fileActions: {
      revealInFiles: "In Dateien offenbaren",
      openInDefaultApp: "In der Standard-App öffnen",
      pathCopiedLabel: "Weg",
      relativePathCopiedLabel: "Relativer Pfad",
      openInDefaultAppFailed:
        "Die Datei konnte nicht in ihrer Standard-App geöffnet werden",
      outsideWorkspace:
        "Diese Datei befindet sich außerhalb des Arbeitsbereichs",
      notFoundInFiles: "Datei nicht in Dateien gefunden",
      openFile: "Datei öffnen",
      openIn: "Öffnen in {{target}}",
      openToSide: "Zur Seite offen",
      copyPath: "Pfad kopieren",
      copyRelativePath: "Relativen Pfad kopieren",
      revealIn: "Enthüllung in {{target}}",
      download: "Herunterladen",
      addToChat: "Zum Chat hinzufügen",
      moreActions: "Weitere Aktionen",
      newFile: "Neue Datei",
      newFolder: "Neuer Ordner",
      collapseFolder: "Ordner einklappen",
      rename: "Umbenennen",
      duplicate: "Duplizieren",
      revert: "Änderungen verwerfen",
      delete: "Löschen",
      confirmDelete: {
        fileTitle: "Datei löschen?",
        folderTitle: "Ordner löschen?",
        message: "„{{name}}“ wird dauerhaft gelöscht.",
        confirm: "Löschen",
        cancel: "Abbrechen",
      },
      confirmRevert: {
        title: "Änderungen verwerfen?",
        message: "Änderungen an „{{name}}“ werden dauerhaft verworfen.",
        confirm: "Verwerfen",
        cancel: "Abbrechen",
        failed: "Änderungen konnten nicht verworfen werden",
      },
      openWithDefault: "Mit Standardanwendung öffnen",
    },
    fileExplorer: {
      selection: {
        select: "Wählen Sie Dateien aus",
        open: "Ausgewählte öffnen ({{count}})",
        cancel: "Abbrechen",
        hint: "Wählen Sie Dateien aus, die Sie gemeinsam öffnen möchten.",
      },
      search: {
        modes: {
          files: "Dateien",
          text: "Suchtext",
        },
        placeholders: {
          all: "Suchen",
          files: "Eine Datei finden…",
          text: "Text in Dateien suchen…",
        },
        accessibility: {
          searchAll: "Durchsuchen Sie Dateinamen und gespeicherte Inhalte",
          matchCase: "Streichholzetui",
          matchWholeWord: "Ganzes Wort zuordnen",
          regex: "Verwenden Sie reguläre Ausdrücke",
          searchFilenames: "Dateinamen suchen",
          searchText: "Suchen Sie nach Text in Dateien",
          clearQuery: "Suche löschen",
          clearScope: "Suchbereich löschen",
        },
        scope: {
          label: "Bereichssuche auf eine Datei oder einen Ordner",
          wholeWorkspace: "Ganzer Arbeitsbereich",
          chip: "Geltungsbereich: {{path}}",
        },
        states: {
          namesUnavailable:
            "Die Suche nach Dateinamen ist nicht verfügbar. Inhaltssuche abgeschlossen.",
          contentsUnavailable:
            "Die Inhaltssuche ist nicht verfügbar. Suche nach Dateinamen abgeschlossen.",
          searching: "Suche...",
          empty: "Keine Ergebnisse",
          hostUpdate: "Aktualisieren Sie den Host, um Dateien zu durchsuchen",
          error:
            "Suche nicht verfügbar. Aktualisieren Sie und versuchen Sie es erneut.",
        },
        status: {
          results: "{{count}} Ergebnisse",
          truncated: "Grenze erreicht; Grenzen Sie Ihre Suche ein",
          skipped: "{{count}} Einträge wurden bei Suchanfragen übersprungen",
        },
      },
      filter: {
        placeholder: "Dateien durchsuchen",
        clear: "Suche löschen",
        loading: "Dateien werden gesucht...",
        empty: "Keine passenden Dateien",
      },
      sort: {
        name: "Name",
        modified: "Geändert",
        size: "Größe",
      },
      context: {
        size: "Größe",
        modified: "Geändert",
      },
      actions: {
        back: "Zurück",
        retry: "Erneut versuchen",
        refresh: "Dateien aktualisieren",
        refreshing: "Dateien aktualisieren",
        hideHiddenFiles: "Versteckte Dateien ausblenden",
        showHiddenFiles: "Versteckte Dateien anzeigen",
      },
      empty: {
        noFiles: "Keine Dateien",
        noVisibleFiles: "Keine sichtbaren Dateien",
      },
      states: {
        unavailable: "Der Arbeitsbereich ist nicht verfügbar",
        loading: "Dateien werden geladen...",
      },
      errors: {
        failedToListDirectory: "Verzeichnis konnte nicht aufgelistet werden",
        createFailed: "Eintrag konnte nicht erstellt werden",
        renameFailed: "Eintrag konnte nicht umbenannt werden",
        duplicateFailed: "Der Eintrag konnte nicht dupliziert werden",
        revealFailed: "Eintrag konnte nicht angezeigt werden",
        deleteFailed: "Eintrag konnte nicht gelöscht werden",
      },
      draft: {
        filePlaceholder: "Dateiname",
        folderPlaceholder: "Ordnername",
      },
    },
    setup: {
      updateHost:
        "Aktualisieren Sie den Host, um Details zur Arbeitsbereichseinrichtung anzuzeigen",
      descriptor: {
        label: "Einrichtung",
        completed: "Einrichtung abgeschlossen",
        failed: "Die Einrichtung ist fehlgeschlagen",
        workspace: "Arbeitsbereichseinrichtung",
        blocked: "Setup blockiert",
      },
      status: {
        running: "Läuft",
        completed: "Abgeschlossen",
        failed: "fehlgeschlagen",
        waiting: "Warten auf Setup-Ausgabe",
        blocked: "Blockiert",
      },
      waiting: "Arbeitsbereich einrichten...",
      blocked: {
        title: "Setup wurde nicht ausgeführt",
        description:
          "Dieses PR stammt von {{repository}}, einem anderen Repository. Das Setup und die Skripte könnten Code ausführen, den Sie nicht überprüft haben.",
        run: "Führen Sie das Setup aus",
        runFailed:
          "Die Einrichtung des Arbeitsbereichs konnte nicht ausgeführt werden",
      },
      empty: {
        noCommands:
          "Für diesen Arbeitsbereich wurden keine Setup-Befehle ausgeführt.",
      },
      accessibility: {
        noCommands:
          "Für diesen Arbeitsbereich wurden keine Setup-Befehle ausgeführt",
        log: "Protokoll zur Einrichtung des Arbeitsbereichs",
      },
      log: {
        noOutput: "Keine Ausgabe",
      },
    },
    browser: {
      unavailable: {
        title: "Der Browser ist nur für den Desktop verfügbar",
        subtitle:
          "Öffnen Sie diesen Arbeitsbereich in Electron, um den integrierten Browser zu verwenden.",
      },
      session: "Browsersitzung {{browserId}}",
      profiles: {
        default: "Standard",
        label: "Browserprofil: {{profile}}",
        newProfile: "Neues Profil",
        createProfile: "Profil erstellen",
        namePlaceholder: "Profilname",
        creating: "Erstellen...",
        create: "Erstellen",
        duplicateName: "Ein Profil mit diesem Namen existiert bereits",
        reservedName: "Dieser Name ist reserviert",
        invalidName: "Verwenden Sie bis zu 80 Zeichen",
        notFound: "Profil nicht gefunden",
        saveFailed: "Profil kann nicht gespeichert werden",
        attachFailed: "Browserprofil kann nicht geöffnet werden",
      },
      controls: {
        back: "Zurück",
        forward: "Nach vorne",
        stopLoading: "Hören Sie auf zu laden",
        refresh: "Aktualisieren",
        browserUrl: "Browser URL",
        enterUrl: "Geben Sie URL ein.",
        openDevTools: "Öffnen Sie die Browser-Entwicklungstools",
        cancelSelector: "Elementauswahl abbrechen",
        annotateElement: "Element mit Anmerkungen versehen",
        screenshotElement: "Screenshot-Element",
        screenshotCopied: "Screenshot in die Zwischenablage kopiert",
        elementCopied: "Element in die Zwischenablage kopiert",
        screenshotFailed: "Screenshot konnte nicht kopiert werden",
        selectorLoading: "Warten Sie, bis die Seite vollständig geladen ist",
        selectorFailed: "Elementauswahl konnte nicht gestartet werden",
        visualControls: "Visuelle Kontrollen",
        visualControlsSurface: "Browservorschau",
        visualControlsCopied: "Visuelles Änderungsset kopiert",
        visualControlsElementUnavailable:
          "Die Live-Vorschau kann das ausgewählte Element hier nicht erreichen. Der Änderungssatz bleibt nur exportierbar.",
      },
      annotate: {
        title: "Element mit Anmerkungen versehen",
        placeholder: "Nachricht an den Agenten zu diesem Element…",
        submit: "Anhängen",
        cancel: "Abbrechen",
      },
      devices: {
        label: "Gerätegröße",
        responsive: "Reaktionsfreudig",
      },
      errors: {
        failedToLoad: "Seite konnte nicht geladen werden",
        invalidUrl: "Ungültiger Browser URL",
        unsupportedProtocol:
          "Blockierter nicht unterstützter Browser URL: {{protocol}}",
      },
      routing: {
        tooltipHost:
          "Durchsuchen von {{hostName}}. Klicken Sie hier, um lokal zu suchen.",
        tooltipLocal:
          "Lokales Surfen. Klicken Sie hier, um {{hostName}} zu durchsuchen.",
        switchToLocal:
          "Schalten Sie das Browser-Routing von {{hostName}} auf „Lokal“ um",
        switchToHost: "Browser-Routing von Lokal auf {{hostName}} umstellen",
      },
      proxy: {
        connecting: "Verbindung mit {{hostName}} herstellen...",
        reconnecting: "Verbindung zu {{hostName}} wird wiederhergestellt...",
        updateTitle:
          "Aktualisieren Sie {{hostName}}, um diesen Host zu durchsuchen",
        updateDescription: "Dieser Host unterstützt noch kein Browser-Proxy.",
        offlineTitle: "{{hostName}} ist offline",
        offlineDescription:
          "Warten Sie, bis der Host die Verbindung wiederherstellt oder lokal durchsucht.",
        errorTitle:
          "Es konnte keine Verbindung zum Browser-Proxy hergestellt werden",
        browseLocally: "Lokal durchsuchen",
      },
    },
    terminal: {
      hostDisconnected: "Der Host ist nicht verbunden",
      updateHost:
        "Aktualisieren Sie den Host, um den nativen Terminal-Renderer zu verwenden.",
      restoreRequiresUpdate:
        "Aktualisieren Sie den Host, um Terminals anzuzeigen.",
      unableToSubscribe: "Terminal kann nicht abonniert werden",
      fileUploaded: "Datei hochgeladen",
      pasteFileFailed: "Datei konnte nicht eingefügt werden: {{reason}}",
      uploadingFile: "Datei wird hochgeladen…",
      connected: "Verbunden",
      connecting: "Verbinden...",
      connectionError: "Verbindungsfehler",
    },
    sheet: {
      openAsTab: "Als Tab öffnen",
    },
    tabs: {
      loading: "Laden...",
      modified: "Nicht gespeicherte Änderungen",
      loadingAgentTitle: "Titel des Ladeagenten",
      fallback: {
        newAgent: "Neuer Agent",
        setup: "Einrichtung",
        workspaceSetup: "Arbeitsbereichseinrichtung",
        terminal: "Terminal",
        browser: "Browser",
        agent: "Agent",
        workspace: "Arbeitsbereich",
        tasks: "Aufgaben",
        remoteDesktop: "Remotedesktop",
        preview: "Vorschau",
        localApps: "Remotedesktop",
      },
      switcher: {
        trigger: "Tabs wechseln ({{count}} geöffnet)",
        title: "Arbeitsbereich-Registerkarten",
        searchPlaceholder: "Suchregisterkarten",
      },
      menu: {
        openFor: "Menü für {{label}} öffnen",
        copyResumeCommand: "Befehl zum Fortsetzen kopieren",
        copyAgentId: "Agent-ID kopieren",
        copyTerminalId: "Terminal-ID kopieren",
        copyFilePath: "Dateipfad kopieren",
        rename: "Umbenennen",
        closeAbove: "Tabs oben schließen",
        closeBelow: "Schließen Sie die Tabs unten",
        closeLeft: "Ganz links",
        closeRight: "Ganz rechts",
        closeOthers: "Andere Tabs schließen",
        moveToMain: "Wechseln Sie zum Hauptfenster",
        reloadAgent: "Agent neu laden",
        reloadAgentTooltip:
          "Laden Sie den Agenten neu, um Fertigkeiten, MCPs oder den Anmeldestatus zu aktualisieren.",
        close: "Schließen",
        renameTerminal: "Terminal umbenennen",
        renameAgent: "Agent umbenennen",
        archiveAgent: "Archivagent",
        closeFinishedAgents: "Archivieren Sie fertige Agenten",
        reattachPanels: "Wieder anbringen",
        moveToNewWindow: "In neues Fenster verschieben",
        muteTab: "Registerkarte „Stumm“.",
        unmuteTab: "Registerkarte „Stummschaltung aufheben“.",
        stopTerminal: "Terminal anhalten und schließen",
      },
      actions: {
        newTab: "Neuer Tab",
        newAgent: "Neuer Agent",
        newTerminal: "Neues Terminal",
        preparingTerminal: "Terminal-Tab vorbereiten",
        preparingTerminalTooltip: "Terminal wird vorbereitet...",
        newBrowser: "Neuer Browser",
        maximizePane: "Bereich maximieren",
        restorePane: "Bereich wiederherstellen",
        closePane: "Fenster schließen",
        exitFocusMode: "Verlassen Sie den Fokusmodus",
        splitRight: "Geteilter Bereich rechts",
        splitDown: "Geteilter Bereich nach unten",
        changes: "Änderungen",
        files: "Dateien",
        pullRequest: "Pull-Anfrage",
        terminalProfilesMenu: "Terminalprofile",
        editTerminalProfiles: "Profile bearbeiten",
        preview: "Vorschau",
      },
      explorerSidebar: {
        open: "Öffnen Sie die Explorer-Seitenleiste",
        close: "Schließen Sie die Explorer-Seitenleiste",
        toggle: "Explorer-Seitenleiste umschalten",
        changes: "Änderungen",
        files: "Dateien",
        agents: "Agenten",
        moveLeft: "Bewegen Sie den Explorer nach links",
        moveRight: "Bewegen Sie den Explorer nach rechts",
        automaticPlacement: "Verwenden Sie die automatische Platzierung",
      },
      toasts: {
        copyFailed: "Der Kopiervorgang ist fehlgeschlagen",
        agentIdCopiedLabel: "Agenten-ID",
        terminalIdCopiedLabel: "Terminal-ID",
        resumeCommandCopiedLabel: "Befehl zum Fortsetzen",
        resumeIdUnavailable: "Lebenslauf-ID nicht verfügbar",
        resumeCommandUnavailable: "Resume-Befehl nicht verfügbar",
        reloadingAgent: "Nachladeagent...",
        reloadedAgent: "Neu geladener Agent",
        reloadedAgentHistoryDiverged:
          "Agent neu geladen, aber der Verlauf des Anbieters stimmt nicht mit diesem Chat überein, daher wurde er nicht synchronisiert",
        failedToReloadAgent: "Der Agent konnte nicht neu geladen werden",
        failedToCloseAgent: "Der Agent konnte nicht geschlossen werden",
        failedToReattach:
          "Die Paneele konnten nicht wieder angebracht werden. Lassen Sie das ursprüngliche Fenster geöffnet und versuchen Sie es erneut.",
        cannotReattach:
          "Speichern Sie alle nicht gespeicherten Panels und schließen Sie die native Vorschau, bevor Sie sie erneut anhängen.",
        failedToMove:
          "Die Registerkarte konnte nicht verschoben werden. Es verbleibt im Originalfenster.",
      },
      confirmations: {
        close: "Schließen",
        cancel: "Abbrechen",
        archive: "Archivieren",
        unsavedTitle: "Nicht gespeicherte Änderungen",
        unsavedMessage:
          "Diese Registerkarte enthält Änderungen, die nicht gespeichert wurden. Durch das Schließen wird der Entwurf verworfen.",
        closeWithoutSaving: "Schließen ohne zu speichern",
        closePaneTitle: "Fenster schließen?",
        bulkUnsaved:
          "{{count}} Registerkarte(n) haben nicht gespeicherte Änderungen. Beim Abschluss werden diese Entwürfe verworfen.",
        closeTerminalTitle: "Terminal schließen?",
        closeTerminalMessage:
          "Jeder laufende Prozess in diesem Terminal wird sofort gestoppt.",
        archiveRunningAgentTitle: "Archiv läuft Agent?",
        archiveRunningAgentMessage:
          "Dieser Agent läuft noch. Durch die Archivierung wird der Agent gestoppt und die Registerkarte geschlossen.",
        closeTabsLeftTitle: "Tabs links schließen?",
        closeTabsRightTitle: "Tabs rechts schließen?",
        closeOtherTabsTitle: "Andere Tabs schließen?",
        bulk: {
          all: "Dadurch werden {{agents}} Agent(en) archiviert, {{terminals}} Terminal(s) geschlossen und {{tabs}} Registerkarte(n) geschlossen. Jeder laufende Prozess in einem geschlossenen Terminal wird sofort gestoppt.",
          agentsAndTerminals:
            "Dadurch werden {{agents}} Agent(en) archiviert und {{terminals}} Terminal(s) geschlossen. Jeder laufende Prozess in einem geschlossenen Terminal wird sofort gestoppt.",
          terminalsAndTabs:
            "Dadurch werden {{terminals}} Terminal(s) und {{tabs}} Registerkarte(n) geschlossen. Jeder laufende Prozess in einem geschlossenen Terminal wird sofort gestoppt.",
          agentsAndTabs:
            "Dadurch werden {{agents}} Agent(en) archiviert und {{tabs}} Registerkarte(n) geschlossen.",
          terminals:
            "Dadurch werden {{terminals}} Terminal(s) geschlossen. Jeder laufende Prozess in einem geschlossenen Terminal wird sofort gestoppt.",
          tabs: "Dadurch werden {{tabs}} Registerkarte(n) geschlossen.",
          agents: "Dadurch werden {{agents}} Agent(en) archiviert.",
        },
        stopTerminalConfirm: "Anhalten und schließen",
        closeFinishedAgentsTitle: "Archiv fertige Agenten?",
      },
    },
    header: {
      actions: {
        workspaceActions: "Arbeitsbereichsaktionen",
        workspaceActionsUnhealthy:
          "Arbeitsbereichsaktionen, ein Dienst ist fehlerhaft",
        newAgent: "Neuer Agent",
        newTerminal: "Neues Terminal",
        newBrowser: "Neuer Browser-Tab",
        importSession: "Sitzung importieren",
        copyPath: "Arbeitsbereichspfad kopieren",
        copyBranchName: "Filialnamen kopieren",
        showSetup: "Setup anzeigen",
        publish: "Veröffentlichen",
        shareApp: "App teilen",
        dependencyAlerts: "Abhängigkeitswarnungen",
        changes: "Änderungen",
        openInEditor: "Im Editor öffnen",
        publishDeploy: "Veröffentlichen und bereitstellen",
        deploy: "Einsetzen",
      },
      toasts: {
        workspacePathUnavailable:
          "Der Arbeitsbereichspfad ist noch nicht verfügbar",
        branchNameUnavailable: "Filialname nicht verfügbar",
        terminalQueued:
          "Arbeitsbereich vorbereiten, Terminal öffnen, wenn es fertig ist ...",
        workspacePathCopiedLabel: "Arbeitsbereichspfad",
        branchNameCopiedLabel: "Filialname",
      },
    },
    scripts: {
      title: "Skripte",
      actions: {
        copyUrl: "Kopieren URL",
        openService: "Service ansehen",
        restart: "Neustart",
        run: "Ausführen",
        stop: "Stoppen",
        view: "Im Terminal anzeigen",
      },
      accessibility: {
        trigger: "Arbeitsbereichsskripte",
        openService: "Dienst {{scriptName}} anzeigen",
        viewTerminal: "Terminal {{scriptName}} anzeigen",
        runScript: "Führen Sie das Skript {{scriptName}} aus",
        stopScript: "Stopp {{scriptName}}",
        restartScript: "Neustart {{scriptName}}",
        copyUrl: "Kopieren {{scriptName}} URL",
        openTunnelUrl: "Öffnen Sie den Tunnel {{scriptName}} URL",
        copyTunnelUrl: "Kopieren Sie {{scriptName}} Tunnel URL",
        stopTunnel: "Stoppen Sie den {{scriptName}}-Tunnel",
        tunnel: "{{scriptName}} Tunnel",
        script: "{{scriptName}}-Skript",
      },
      tunnel: {
        title: "Tunnel",
        connecting: "Verbinden...",
        reconnecting: "Verbindung wird wieder hergestellt...",
        ephemeralNote: "Vorübergehend URL",
        openUrl: "Offener Tunnel URL",
        copyUrl: "Tunnel kopieren URL",
        stop: "Tunnel stoppen",
        loadingProviders: "Tunnelanbieter werden überprüft...",
        noProviders: "Keine Tunnelanbieter verfügbar.",
        providersLoadFailed: "Tunnelanbieter konnten nicht geladen werden.",
        retry: "Erneut versuchen",
        openFailed: "Tunnel konnte für {{scriptName}} nicht geöffnet werden",
        stopFailed:
          "Der Tunnel konnte für {{scriptName}} nicht gestoppt werden.",
        errorFallback: "Der Tunnel ist fehlgeschlagen.",
        unavailable: "Nicht verfügbar",
      },
      states: {
        exitCode: "Beenden {{code}}",
        startFailed: "{{scriptName}} konnte nicht gestartet werden",
        stopFailed: "{{scriptName}} konnte nicht gestoppt werden",
        running: "Läuft",
        runningCount: "{{count}} läuft",
      },
    },
    tree: {
      showFolderTree: "Ordnerbaum anzeigen",
      hideFolderTree: "Ordnerbaum ausblenden",
    },
    git: {
      actions: {
        moreOptions: "Weitere Optionen",
        moreActions: "Weitere Aktionen",
        commit: {
          label: "Begehen",
          pending: "Sich verpflichten...",
          success: "Engagiert",
          tooltip: "Stellt alle Änderungen bereit",
        },
        pull: {
          label: "Ziehen",
          pending: "Ziehen...",
          success: "Gezogen",
        },
        push: {
          label: "Drücken",
          pending: "Schieben...",
          success: "Gedrängt",
        },
        pullAndPush: {
          label: "Ziehen und drücken",
          pending: "Ziehen und schieben...",
          success: "Gezogen und geschoben",
        },
        viewPr: "Anzeigen PR",
        viewPr_mr: "Anzeigen MR",
        createPr: {
          label: "Erstellen Sie PR",
          pending: "Erstellen von PR...",
          success: "PR Erstellt",
          label_mr: "Erstellen Sie MR",
          pending_mr: "Erstellen von MR...",
          success_mr: "MR Erstellt",
        },
        mergeBranch: {
          label: "Lokal zusammenführen",
          pending: "Zusammenführen...",
          success: "Zusammengeführt",
        },
        mergeFromBase: {
          label: "Update von {{baseRef}}",
          pending: "Aktualisierung...",
          success: "Aktualisiert",
        },
        archive: {
          label: "Archiv-Arbeitsbereich",
          pending: "Archivierung...",
          success: "Archiviert",
        },
        mergePr: {
          squash: "Zusammenführen PR (Squash)",
          merge: "Zusammenführen PR (zusammenführen)",
          rebase: "Zusammenführen PR (Rebase)",
          pending: "Zusammenführen von PR...",
          success: "PR fusioniert",
          squash_mr: "Zusammenführen MR (Kürbis)",
          merge_mr: "Zusammenführen MR (zusammenführen)",
          rebase_mr: "Zusammenführen MR (Rebase)",
          pending_mr: "Zusammenführen von MR...",
          success_mr: "MR fusioniert",
        },
        autoMerge: {
          enableSquash: "Automatische Zusammenführung (Squash)",
          enableMerge: "Automatische Zusammenführung (Zusammenführung)",
          enableRebase: "Automatische Zusammenführung (Rebase)",
          enabled: "Automatische Zusammenführung aktiviert",
          enabling: "Automatische Zusammenführung wird aktiviert...",
          disabling: "Automatische Zusammenführung wird deaktiviert...",
          disabled: "Automatische Zusammenführung deaktiviert",
        },
        unavailable: {
          viewPrNoForge:
            "Die Ansicht {{noun}} ist derzeit nicht verfügbar, da {{brand}} nicht verbunden ist",
          pullNoRemote:
            "Pull ist hier nicht verfügbar, da dieser Zweig noch nicht mit einer Fernbedienung verbunden ist",
          pullDirty:
            "Pull ist nicht verfügbar, solange Sie lokale Änderungen haben, also schreiben Sie sie zuerst fest oder speichern Sie sie",
          pullUpToDate:
            "Pull ist nicht verfügbar, da dieser Zweig bereits aktuell ist",
          pushNoRemote:
            "Push ist hier nicht verfügbar, da dieser Zweig noch nicht mit einer Fernbedienung verbunden ist",
          pushBehind:
            "Push ist noch nicht verfügbar, da zuerst neuere Änderungen vorgenommen werden müssen",
          pushNothing:
            "Push ist nicht verfügbar, da nichts Neues zu senden ist",
          pushUpstreamGone:
            "Push ist nicht verfügbar, da der Zweig, den dieser verfolgt, nicht mehr existiert",
          pullAndPushNoRemote:
            "Pull und Push sind hier nicht verfügbar, da dieser Zweig noch nicht mit einer Fernbedienung verbunden ist",
          pullAndPushDirty:
            "Pull und Push sind nicht verfügbar, solange Sie lokale Änderungen vorgenommen haben. Übertragen oder speichern Sie diese daher zuerst",
          pullAndPushNoIncoming:
            "„Pull and Push“ ist nicht verfügbar, da keine eingehenden Änderungen vorliegen, die zuerst abgerufen werden müssen",
          pullAndPushInSync:
            "Pull und Push sind nicht verfügbar, da dieser Zweig bereits synchronisiert ist",
          pullAndPushNothingToPush:
            "Ziehen und Drücken ist nicht verfügbar, da nach dem Ziehen nichts Neues gesendet werden kann",
          createPrNoForge:
            "„{{noun}} erstellen“ ist derzeit nicht verfügbar, da {{brand}} nicht verbunden ist",
          createPrNoCommits:
            "„Create PR“ ist nicht verfügbar, da dieser Zweig noch keine neuen Commits hat",
          mergeNoBase:
            "Die Zusammenführung ist nicht verfügbar, da wir den Basiszweig nicht ermitteln konnten",
          mergeDirty:
            "Das Zusammenführen ist nicht verfügbar, solange Sie lokale Änderungen haben. Übertragen oder speichern Sie diese daher zuerst",
          mergeNothing:
            "Die Zusammenführung ist nicht verfügbar, da dieser Zweig noch nichts Neues zum Zusammenführen enthält",
          updateNoBase:
            "Das Update ist nicht verfügbar, da wir den Basiszweig nicht ermitteln konnten",
          updateDirty:
            "Das Update ist nicht verfügbar, solange Sie lokale Änderungen haben. Übertragen oder speichern Sie diese daher zuerst",
          updateCurrent:
            "Das Update ist nicht verfügbar, da dieser Zweig bereits mit {{baseRef}} auf dem neuesten Stand ist.",
          mergePrNoGithub:
            "Zusammenführen PR ist derzeit nicht verfügbar, da GitHub nicht verbunden ist",
          archiveNotWorktree:
            "Das Archiv ist hier nicht verfügbar, da dieser Arbeitsbereich nicht als Amble Arbeitsbaum erstellt wurde",
          mergePrNoForge:
            "Die Zusammenführung von {{noun}} ist derzeit nicht verfügbar, da {{brand}} nicht verbunden ist",
          mergePrMissing:
            "Merge PR ist nicht verfügbar, da noch keine Pull-Anfrage vorliegt",
          mergePrDraft:
            "Merge PR ist nicht verfügbar, da es sich bei der Pull-Anfrage noch um einen Entwurf handelt",
          mergePrMerged:
            "Zusammenführen PR ist nicht verfügbar, da die Pull-Anfrage bereits zusammengeführt ist",
          mergePrClosed:
            "Merge PR ist nicht verfügbar, da die Pull-Anfrage geschlossen ist",
          mergePrConflicts:
            "Merge PR ist nicht verfügbar, da die Pull-Anfrage Konflikte aufweist",
          mergePrQueue:
            "Merge PR ist hier nicht verfügbar, da dieses Repository eine Merge-Warteschlange verwendet",
          mergePrNotReady:
            "Die Zusammenführung von {{noun}} ist erst verfügbar, wenn {{brand}} meldet, dass {{noun}} zur Zusammenführung bereit ist",
          autoMergeCannotDisable:
            "Die automatische Zusammenführung ist aktiviert, kann aber von diesem Konto nicht deaktiviert werden",
        },
        toasts: {
          failedCommit: "Festschreiben fehlgeschlagen",
          failedPull: "Ziehen fehlgeschlagen",
          failedPush: "Pushen ist fehlgeschlagen",
          failedPullAndPush: "Ziehen und Drücken fehlgeschlagen",
          failedCreatePr: "Fehler beim Erstellen von PR",
          failedMergePr: "Zusammenführung fehlgeschlagen PR",
          failedEnableAutoMerge:
            "Die automatische Zusammenführung konnte nicht aktiviert werden",
          failedDisableAutoMerge:
            "Die automatische Zusammenführung konnte nicht deaktiviert werden",
          baseRefUnavailable: "Basisreferenz nicht verfügbar",
          failedMerge: "Zusammenführung fehlgeschlagen",
          failedMergeFromBase: "Zusammenführung von der Basis fehlgeschlagen",
        },
        archiveWarning: {
          title: "Archiv „{{workspaceName}}“?",
          bulkTitle: "{{count}} Arbeitsbereiche archivieren?",
          bulkWorkspaceReason: "{{workspaceName}}: {{reason}}",
          confirm: "Archivieren",
          cancel: "Abbrechen",
          uncommittedChanges: "Nicht festgeschriebene Änderungen",
          uncommittedChangesWithDiff:
            "Nicht festgeschriebene Änderungen ({{diffStat}})",
          addedLine: "{{count}} Zeile hinzugefügt",
          addedLines: "{{count}} Zeilen hinzugefügt",
          deletedLine: "{{count}} Zeile gelöscht",
          deletedLines: "{{count}} gelöschte Zeilen",
          unpushedCommit: "{{count}} ungepushter Commit",
          unpushedCommits: "{{count}} ungepushte Commits",
          message:
            "Dadurch werden der gesamte Chat und alle anderen Chats in diesem Arbeitsbereich archiviert. Laufende Agenten und Terminals werden gestoppt.",
        },
      },
      diff: {
        baseBranch: {
          title: "Basis wechseln",
        },
        openChangesTab: "Öffnen Sie die Registerkarte „Änderungen“.",
        openDiffTab: "Öffnen Sie die Registerkarte „Diff“.",
        closeChangesTab: "Schließen Sie die Registerkarte „Änderungen“.",
        jumpToFile: {
          title: "Zur Datei springen",
        },
        binaryFile: "Binärdatei",
        tooLarge: "Diff zu groß für die Anzeige",
        previewTooLargeTitle: "Dieser Unterschied ist zu groß für die Vorschau",
        previewTooLargeDescription:
          "Grenzen Sie den Vergleich ein, um ihn hier in der Vorschau anzuzeigen",
        unified: "Einheitliches Diff",
        split: "Side-by-Side-Diff",
        switchToUnified: "Wechseln Sie zum einheitlichen Diff",
        switchToSplit: "Wechseln Sie zum Side-by-Side-Diff",
        options: "Unterschiedliche Optionen",
        inlineDiff: "Inline-Diff",
        hideWhitespace: "Leerzeichen ausblenden",
        showWhitespace: "Leerzeichen anzeigen",
        scrollLongLines: "Scrollen Sie durch lange Zeilen",
        wrapLongLines: "Wickeln Sie lange Schlangen ein",
        collapseAllFolders: "Alle Ordner reduzieren",
        expandAllFolders: "Erweitern Sie alle Ordner",
        collapseAllFiles: "Alle Dateien reduzieren",
        expandAllFiles: "Erweitern Sie alle Dateien",
        refreshing: "Erfrischend",
        refresh: "Aktualisieren",
        refreshState: "Git und {{brand}}-Status aktualisieren",
        failedRefresh: "Der Git-Status konnte nicht aktualisiert werden.",
        seeUncommittedChanges: "Nicht festgeschriebene Änderungen anzeigen",
        seeCommittedChanges: "Festgeschriebene Änderungen anzeigen",
        checkingRepository: "Repository wird überprüft...",
        notRepository: "Kein Git-Repository",
        diffMode: "Diff-Modus",
        all: "Alle Änderungen",
        uncommitted: "Ungebunden",
        committed: "Engagiert",
        branchUnknown: "Unbekannt",
        base: "Base",
        newFile: "Neu",
        deletedFile: "Gelöscht",
        modifiedFile: "Geändert",
        commits: {
          title: "Commits",
          countLabel: "{{count}} Workspace-Commits",
          noneAhead: "Noch keine Commits vor {{baseRef}}.",
          fileDiffEmpty: "Keine Änderungen an der Anzeige",
          fileDiffError: "Dateiunterschied konnte nicht geladen werden",
          loading: "Commits werden geladen…",
          loadError: "Commits konnten nicht geladen werden",
          empty: "Noch keine Commits",
        },
      },
      openInEditor: {
        open: "Öffnen",
        chooseEditor: "Wählen Sie Editor",
        openIn: "Arbeitsbereich öffnen in {{target}}",
        openFileIn: "Öffnen Sie {{fileName}} in {{target}}",
        failedOpen: "Der Arbeitsbereich konnte nicht geöffnet werden",
      },
      pr: {
        actions: {
          viewPullRequest: "Sicht",
          openOn: "Geöffnet am {{brand}}",
          addToChat: "Zum Chat hinzufügen",
          addAllToChat: "Alle zum Chat hinzufügen",
          addingToChat: "Hinzufügen...",
        },
        checksOverview: {
          headline: {
            actionRequired: "Einige Kontrollen erfordern Ihre Aufmerksamkeit",
            failure: "Einige Prüfungen waren nicht erfolgreich",
            pending: "Einige Prüfungen sind noch nicht abgeschlossen",
            success: "Alle Prüfungen sind bestanden",
            none: "Keine Schecks",
          },
          count: {
            actionRequired: "{{count}} muss gehandelt werden",
            warning: "{{count}} Warnung",
            failure: "{{count}} schlägt fehl",
            pending: "{{count}} in Bearbeitung",
            manual: "{{count}} Handbuch",
            success: "{{count}} erfolgreich",
            ignored: "{{count}} übersprungen",
          },
          detailOne: "{{parts}} prüfen",
          detailMany: "{{parts}} prüft",
          groupOne: {
            actionRequired: "{{count}} benötigt Aktionsprüfung",
            warning: "{{count}} Warnprüfung",
            failure: "{{count}} Prüfung fehlgeschlagen",
            pending: "{{count}} in Bearbeitung",
            manual: "{{count}} manuelle Prüfung",
            success: "{{count}} erfolgreiche Prüfung",
            ignored: "{{count}} Prüfung übersprungen",
          },
          groupMany: {
            actionRequired: "{{count}} benötigt Aktionsprüfungen",
            warning: "{{count}} Warnprüfungen",
            failure: "{{count}} Prüfungen sind fehlgeschlagen",
            pending: "{{count}} laufende Prüfungen",
            manual: "{{count}} manuelle Prüfungen",
            success: "{{count}} erfolgreiche Prüfungen",
            ignored: "{{count}} hat Schecks übersprungen",
          },
        },
        checksSummary: {
          passedLabel: "bestanden",
          failedLabel: "fehlgeschlagen",
          runningLabel: "Läuft",
          passedAccessible: "Schecks bestanden",
          failedAccessible: "Überprüfungen sind fehlgeschlagen",
          runningAccessible: "Kontrollen laufen",
        },
        sections: {
          checks: "Schecks",
          pipeline: "Pipeline",
          reviews: "Rezensionen",
          activity: "Aktivität",
        },
        empty: {
          noJobs: "Keine Jobs",
          loadingPipeline: "Pipeline wird geladen…",
          pipelineJobsLoadFailed: "Pipeline-Jobs konnten nicht geladen werden",
          allowedToFail: "scheitern lassen",
          noActivity: "Noch keine Aktivität",
        },
        approvals: "{{given}} von {{required}} Genehmigungen",
        accessibility: {
          pullRequest: "Pull-Anfrage #{{number}}",
          pullRequest_mr: "Zusammenführungsanfrage!{{number}}",
          commentActions: "Kommentieren Sie Aktionen",
          threadActions: "Thread-Aktionen",
          checkStatus: {
            passed: "bestanden",
            failed: "fehlgeschlagen",
            warning: "Warnung",
            actionRequired: "Aktion erforderlich",
            manual: "Manuell",
            pending: "Ausstehend",
            skipped: "Übersprungen",
            cancelled: "Abgebrochen",
          },
        },
        states: {
          draft: "Entwurf",
          merged: "Zusammengeführt",
          closed: "Geschlossen",
          open: "Öffnen",
        },
        activity: {
          commented: "Kommentiert",
          approved: "Genehmigt",
          requestedChanges: "Gewünschte Änderungen",
          reviewed: "Bewertet",
        },
        time: {
          justNow: "soeben",
        },
        thread: {
          discussion: "Diskussionsthread",
          resolved: "Erledigt",
          outdated: "Veraltet",
        },
        errors: {
          statusLoadFailed:
            "Der Pull-Request-Status konnte nicht geladen werden",
          activityLoadFailed:
            "Die Pull-Request-Aktivität konnte nicht geladen werden",
        },
      },
      forgeSetup: {
        installCli:
          "Installieren Sie {{cli}} CLI, um die Funktionen {{brand}} zu nutzen.",
        signIn:
          "Führen Sie {{command}} aus, um {{brand}}-Funktionen zu nutzen.",
        generic:
          "Richten Sie {{brand}} auf diesem Host ein, um seine Funktionen zu nutzen.",
      },
    },
  },
  workspaceLabels: {
    title: "Etiketten",
    unlabelled: "Unbeschriftet",
    create: "Etikett erstellen",
    createConfirm: "Erstellen",
    creating: "Erstellen…",
    name: "Labelname",
    updateHostUse: "Aktualisieren Sie diesen Host, um Labels zu verwenden.",
    errors: {
      update: "Das Etikett konnte nicht aktualisiert werden",
      load: "Etiketten können nicht geladen werden",
    },
    colors: {
      violet: "Violett",
      sky: "Himmel",
      emerald: "Smaragd",
      orange: "Orange",
      pink: "Pink",
      indigo: "Indigo",
      teal: "Blaugrün",
      red: "Rot",
      amber: "Bernstein",
      blue: "Blau",
    },
    filter: {
      clear: "Filter löschen",
    },
    manage: {
      open: "Etiketten verwalten…",
      title: "Etiketten verwalten",
      search: "Suchen Sie nach Etiketten",
      empty: "Keine Labels auf diesem Host.",
      edit: "Label bearbeiten",
      editLabel: "Bearbeiten {{name}}",
      name: "Name",
      color: "Farbe",
      save: "Sichern",
      delete: "Löschen",
      deleteTitle: "{{name}} löschen?",
      deleteMessage_one:
        "Dadurch wird die Bezeichnung vom Arbeitsbereich {{count}} auf diesem Host entfernt.",
      deleteMessage_other:
        "Dadurch wird die Bezeichnung von {{count}} Arbeitsbereichen auf diesem Host entfernt.",
      offline: "Dieser Host ist offline.",
      updateHost: "Aktualisieren Sie diesen Host, um Labels zu verwalten.",
    },
  },
  changelog: {
    title: "Was ist neu",
    installed: "Installiert",
    showMore: "Mehr anzeigen",
    showAllChanges: "Alle Änderungen anzeigen",
    hideAllChanges: "Alle Änderungen ausblenden",
    openWebsite: "Vollständiges Änderungsprotokoll",
    error: {
      title: "Das Änderungsprotokoll konnte nicht geladen werden",
      description:
        "Überprüfen Sie Ihre Verbindung und versuchen Sie es erneut.",
    },
  },
  sidebar: {
    view: {
      failed: "Die Seitenleistenansicht konnte nicht geladen werden.",
      useDefault: "Standardansicht verwenden",
      readFailed:
        "Ihre Einstellung für die Seitenleistenansicht konnte nicht geladen werden.",
      agentUnavailable: "Agent ist nicht mehr verfügbar",
      terminalUnavailable: "Terminal ist nicht mehr verfügbar",
      projectUnavailable: "Das Projekt ist nicht mehr verfügbar",
    },
    statusGroupAccessibility: "{{label}} Gruppe",
    statusBucket: {
      needsInput: "Braucht Input",
      failed: "fehlgeschlagen",
      readyToReview: "Bereit zur Überprüfung",
      working: "In Arbeit",
      done: "Fertig",
    },
    display: {
      showBackground: "Hintergrund anzeigen",
      trigger: "Anzeigeeinstellungen",
      heading: "Anzeige",
      sort: {
        label: "Sortieren",
        created: "Erstellt",
        manual: "Manuell",
        lastPrompt: "Letzte Aufforderung",
        updateHost: "Aktualisieren Sie Hosts, um Arbeitsbereiche zu sortieren",
        byLabel: "Label",
      },
      grouping: {
        label: "Gruppierung",
        project: "Projekt",
        status: "Status",
        labels: "Etiketten",
        byLabel: "Label",
        none: "Keine Gruppierung",
        projectLabel: "Innerhalb von Projekten nach Label",
      },
      titleSource: {
        label: "Titel",
        title: "Titel",
        branch: "Filialname",
      },
      show: {
        label: "Zeigen",
        branch: "Zweig",
        project: "Projekt",
        host: "Gastgeber",
        changeRequest: "Pull-Anfrage",
        checks: "Schecks",
        services: "Dienstleistungen",
        labels: "Etiketten",
        diff: "Diff-Statistiken",
        timestamp: "Letzte Aktivität",
      },
      checks: {
        iconAndText: "Symbol und Text",
        icon: "Nur Symbol",
        none: "Ausgeblendet",
      },
      hostFilter: {
        label: "Gastgeber",
        all: "Alle Gastgeber",
      },
      projectFilter: {
        label: "Projekt",
        all: "Alle Projekte",
      },
      workspaceSort: {
        heading: "Arbeitsbereiche sortieren",
        manual: "Manuell",
        label: "Label",
      },
    },
    filterEmpty: {
      title: "Es stimmen keine Arbeitsbereiche überein",
      description:
        "Ändern oder löschen Sie die Filter in der Seitenleiste, um Arbeitsbereiche anzuzeigen.",
      clear: "Filter löschen",
    },
    pinned: {
      title: "Angeheftet",
    },
    host: {
      noHost: "Kein Gastgeber",
      switchTitle: "Host wechseln",
      searchPlaceholder: "Gastgeber suchen...",
      scope: {
        hint: "Diese Einstellungen gelten für diesen Computer. Durch das Umbenennen während der Verbindung wird auch der Name aktualisiert, den andere Geräte sehen. Auf diesem Gerät sind die Farbe und das Seitenleisten-Logo festgelegt.",
      },
    },
    actions: {
      addProject: "Projekt hinzufügen",
      newWorkspace: "Neu",
      hosts: "Gastgeber",
      settings: "Einstellungen",
      closeSidebar: "Seitenleiste schließen",
      moreActions: "Weitere Aktionen",
      library: "Projekte",
      customize: "Seitenleiste anpassen",
      collapseSidebar: "Seitenleiste einklappen",
      expandSidebar: "Seitenleiste erweitern",
      more: "Weitere Optionen",
      navigation: "Hauptnavigation",
    },
    footer: {
      usage: "Verwendung",
    },
    help: {
      trigger: "Hilfe und Unterstützung",
      sectionHelp: "Helfen",
      diagnostics: "Führen Sie eine Diagnose durch",
      shortcuts: "Tastaturkürzel",
      reportIssue: "Melden Sie ein Problem",
      discord: "Discord",
      github: "Erstellen Sie ein GitHub-Problem",
      whatsNew: "Was ist neu",
      appName: "Amble",
    },
    sections: {
      sessions: "Geschichte",
      search: "Suchen",
      schedules: "Zeitpläne",
      bots: "Bots",
      activity: "Aktivität",
      sharedApps: "Geteilte Apps",
      yourProjects: "Ihre Projekte",
      backToProjects: "Zurück zu Ihren Projekten",
    },
    worktreeSetup: {
      title: "Worktree-Skripte einrichten",
      description:
        "Fügen Sie Setup-Befehle hinzu, damit neue Arbeitsbäume Abhängigkeiten installieren und sich automatisch vorbereiten können.",
      openProjectSettings: "Öffnen Sie die Projekteinstellungen",
    },
    project: {
      actions: {
        menu: "Projektaktionen",
        openSettings: "Öffnen Sie die Projekteinstellungen",
        openNewWindow: "In neuem Fenster öffnen",
        openNewWindowFailed: "Es konnte kein neues Fenster geöffnet werden",
        openFolder: "Im Dateimanager öffnen",
        openFolderFailed: "Der Ordner konnte nicht geöffnet werden",
        remove: "Projekt entfernen",
        removing: "Entfernen...",
        groupByLabel: "Nach Label gruppieren",
      },
      confirmations: {
        removeTitle: "Projekt entfernen?",
        removeMessage:
          "„{{projectName}}“ aus der Seitenleiste entfernen?\n\nDateien auf der Festplatte werden nicht geändert.",
        removeConfirm: "Entfernen",
        cancel: "Abbrechen",
      },
      toasts: {
        hostDisconnected: "Der Host ist nicht verbunden",
        removeFailed: "Einige Arbeitsbereiche konnten nicht entfernt werden",
        updateHostToRemove:
          "Aktualisieren Sie den Host, um Projekte zu entfernen.",
      },
      empty: {
        title: "Noch keine Projekte",
        description: "Fügen Sie ein Projekt hinzu, um loszulegen",
      },
      attentionCount_one: "{{count}} Arbeitsbereich braucht Aufmerksamkeit",
      attentionCount_other: "{{count}} Arbeitsbereiche brauchen Aufmerksamkeit",
    },
    workspace: {
      status: {
        serviceRunning: "Dienst {{name}} läuft",
        serviceUnhealthy: "Dienst {{name}} fehlerhaft",
        creating: "Erstellen...",
      },
      checks: {
        passed: "Bestanden: {{count}}",
        failed: "Fehlgeschlagen: {{count}}",
        warning: "Warnungen: {{count}}",
        actionRequired: "Aktion erforderlich: {{count}}",
        manual: "Handbuch: {{count}}",
        pending: "Ausstehend: {{count}}",
      },
      actions: {
        menu: "Arbeitsbereichsaktionen",
        newWorkspace: "Neu",
        showMore: "Mehr anzeigen",
        showLess: "Weniger anzeigen",
        createWorkspaceFor:
          "Erstellen Sie einen neuen Arbeitsbereich für {{projectName}}",
        copyPath: "Pfad kopieren",
        copyBranchName: "Filialnamen kopieren",
        rename: "Arbeitsbereich umbenennen",
        pin: "Oben feststecken",
        unpin: "Lösen",
        select: "Wählen",
        archive: "Archivieren",
        archiveWorkspace: "Archiv-Arbeitsbereich",
        markAsRead: "Als gelesen markieren",
        markAsUnread: "Als ungelesen markieren",
        hideFromSidebar: "Aus der Seitenleiste ausblenden",
        archiving: "Archivierung...",
        hiding: "Versteckt...",
        agentsNeedingAttention: "Agenten brauchen Aufmerksamkeit",
        openAllRunningChats: "Öffnen Sie alle laufenden Chats",
        closeFinishedChats_one: "Beendeten Chat schließen ({{count}})",
        closeFinishedChats_other: "Beendete Chats schließen ({{count}})",
        closingFinishedChats: "Beendete Chats werden geschlossen...",
      },
      confirmations: {
        hideTitle: "Arbeitsbereich ausblenden?",
        hideMessage:
          "„{{workspaceName}}“ aus der Seitenleiste ausblenden?\n\nDateien auf der Festplatte werden nicht geändert.",
        hideConfirm: "Verstecken",
        cancel: "Abbrechen",
      },
      rename: {
        title: "Arbeitsbereich umbenennen",
        submit: "Umbenennen",
        invalidBranchName: "Ungültiger Filialname",
      },
      selection: {
        count: "{{count}} ausgewählt",
        exit: "Auswahl verlassen",
      },
      toasts: {
        workspacePathUnavailable: "Arbeitsbereichspfad nicht verfügbar",
        pathCopied: "Pfad kopiert",
        branchNameCopied: "Filialname kopiert",
        hostDisconnected: "Der Host ist nicht verbunden",
        hideFailed: "Der Arbeitsbereich konnte nicht ausgeblendet werden",
        archiveFailed: "Der Arbeitsbereich konnte nicht archiviert werden",
        archiveMultipleFailed:
          "{{count}} Arbeitsbereiche konnten nicht archiviert werden",
        archived: "Arbeitsbereich archiviert",
        archivedCount: "{{count}} Arbeitsbereiche archiviert",
        undoArchive: "Rückgängig",
        undoArchiveFailed:
          "Die Archivierung konnte nicht rückgängig gemacht werden",
        closeFinishedChatsDone: "Beendete Chats geschlossen ({{count}})",
        closeFinishedChatsFailed:
          "Beendete Chats konnten nicht geschlossen werden ({{count}})",
      },
    },
    tooltips: {
      search: "Finden Sie Projekte, Chats, Einstellungen und Befehle.",
      library:
        "Durchsuchen Sie Projekte und kehren Sie zu Ihrer Arbeit zurück.",
      activity:
        "Sehen Sie sich Arbeiten an, die Ihren Input benötigen oder zur Überprüfung bereit sind.",
      artifacts:
        "Durchsuchen Sie gespeicherte Dateien und andere Artefakte aus Ihren Chats.",
      "shared-apps": "Öffnen Sie Apps, die mit diesem Gerät geteilt wurden.",
      history: "Frühere Chats finden und erneut öffnen.",
      schedules:
        "Planen Sie Aufgaben und verwalten Sie wiederkehrende Arbeiten.",
      "new-workspace":
        "Starten Sie einen Chat, eine App-Vorschau oder ein Terminal in einem Arbeitsbereich.",
      dots: "Bots: Die ständig aktiven Agenten von Amble. Geben Sie einem Agenten eine Aufgabe, dieser teilt die Arbeit auf und erledigt sie automatisch im Hintergrund.",
      customize:
        "Verwalten Sie Fähigkeiten, Plugins, Integrationen und Erweiterungen.",
      sidebarLayout:
        "Wählen Sie aus, welche Seitenleistenelemente angezeigt werden und in welcher Reihenfolge.",
      settings: "Verwalten Sie Einstellungen, Konten und verbundene Computer.",
      usage: "Überprüfen Sie Kontoguthaben und Anbieternutzung.",
      help: "Hier finden Sie Hilfe, Tastaturkürzel und Tools zur Fehlerbehebung.",
      more: "Öffnen Sie Arbeitsbereich-, Konto-, Marktplatz- und Chat-Importaktionen.",
      addProject:
        "Erstellen Sie ein Projekt oder fügen Sie ein vorhandenes hinzu.",
      toggle:
        "Blenden Sie die Seitenleiste ein oder aus, um Platz für Ihre Arbeit zu schaffen.",
      importSession: "Bringen Sie einen früheren Agenten-Chat in Amble.",
      plugin: "Von {{name}} bereitgestellte Aktionen und Ansichten.",
    },
    search: {
      placeholder: "Suchen Sie alles ...",
      clear: "Suche löschen",
      noResults: "Keine Treffer für „{{query}}“",
      sections: {
        goTo: "Gehe zu",
        projects: "Projekte",
        chats: "Chats",
        settings: "Einstellungen",
        computers: "Computer",
      },
    },
    projectGroups: {
      moveToGroup: "In die Gruppe verschieben",
      removeFromGroup: "Aus der Gruppe entfernen",
      newGroup: "Neue Gruppe",
      rename: "Gruppe umbenennen",
      ungroup: "Gruppierung aufheben",
      actions: {
        menu: "Gruppenaktionen für {{name}}",
      },
    },
  },
  newWorkspace: {
    title: "Neu",
    create: "Erstellen",
    isolation: {
      local: "Projektverzeichnis",
      worktree: "Neuer Arbeitsbaum",
      existing: "Vorhandener Arbeitsbaum",
      label: "Isolierung",
    },
    fields: {
      project: "Projekt",
      branch: "Zweig",
      baseNotApplicable: "Nicht zutreffend",
      host: "Gastgeber",
      base: "Base",
    },
    titlePlaceholder: "Titel (optional)",
    errors: {
      hostDisconnected: "Der Host ist nicht verbunden",
      createWorktreeFailed: "Arbeitsbaum konnte nicht erstellt werden",
      composerStateRequired: "Der Komponistenstatus ist erforderlich",
      selectModel: "Wählen Sie ein Modell aus",
      branchInProjectDirectory:
        "{{branch}} ist im Projektverzeichnis ausgecheckt. Wählen Sie das Projektverzeichnis, um daran zu arbeiten, oder verzweigen Sie davon.",
      branchInWorktree:
        "{{branch}} ist in {{path}} ausgecheckt. Wählen Sie diesen Arbeitsbaum unter Vorhandener Arbeitsbaum aus oder verzweigen Sie ihn.",
      requestKeyConflict:
        "Diese Chat-Anfrage stand im Konflikt mit einem früheren Versuch, da der Anfrageschlüssel bereits für andere Inhalte verwendet wurde. Ihre Nachricht ist sicher; Senden Sie es erneut, um einen neuen Chat zu starten.",
    },
    tooltips: {
      project: "Wählen Sie das Projekt",
      host: "Wählen Sie den Gastgeber",
      isolation: "Wählen Sie die Isolationsstufe",
      startingRef: "Wählen Sie, wo Sie beginnen möchten",
      worktree: "Wählen Sie den Arbeitsbaum aus, in dem Sie arbeiten möchten",
      launch: "Wählen Sie aus, was gestartet werden soll",
    },
    refPicker: {
      startingRef: "Startref",
      intoBase: "in {{baseRef}}",
      searching: "Suche...",
      noMatchingRefs: "Keine passenden Referenzen.",
      searchBranches: "Filialen durchsuchen",
      searchPullRequests: "Suchen Sie nach Pull-Anfragen",
      searchPullRequests_mr: "Suche nach Zusammenführungsanfragen",
      branches: "Zweige",
      pullRequests: "Pull-Anfragen",
      pullRequests_mr: "Anfragen zusammenführen",
      pullRequestsShort: "PRs",
      pullRequestsShort_mr: "MRs",
      branchOff: "Abzweigen",
      checkout: "Kasse",
      branchOffHint: "Starten Sie daraus einen neuen Zweig",
      checkoutHint: "Arbeiten Sie direkt daran",
      base: "Base",
      from: "Von",
      branch: "Zweig",
      pullRequest: "Pull-Anfrage",
      pullRequest_mr: "Zusammenführungsanfrage",
      inProjectDirectory: "Im Projektverzeichnis",
      inWorktree: "In einem Arbeitsbaum",
      title: "Beginnen Sie mit",
    },
    worktreePicker: {
      title: "Arbeitsbaum",
      searchPlaceholder: "Arbeitsbäume durchsuchen",
      empty: "Keine passenden Arbeitsbäume.",
    },
    launch: {
      title: "Was soll gestartet werden?",
      chat: "Chat",
      terminal: "Terminal",
      manageProfiles: "Profile verwalten",
      submit: "Start",
      promptPlaceholder: "Aufforderung {{name}}",
      commandPlaceholder:
        "Führen Sie einen Befehl aus oder lassen Sie das Feld leer, um ein leeres Terminal zu erhalten",
      profileLabel: "Terminalprofil",
      defaultShell: "Standard-Shell",
    },
    intents: {
      label: "Wie fange ich an?",
      change: "Chat",
      changeDescription:
        "Beschreiben Sie eine Idee, beheben Sie ein Problem oder stellen Sie eine Frage.",
      try: "Vorschau",
      tryDescription:
        "Öffnen Sie die App-Vorschau, ohne einen Agenten zu starten.",
      terminal: "Terminal",
      terminalDescription:
        "Führen Sie einen Befehl aus oder starten Sie eine leere Shell.",
    },
    emptyWorkspace: "Erstellen Sie einen leeren Arbeitsbereich",
    together:
      "Ihre App, Gespräche und Terminals können gemeinsam geöffnet bleiben.",
  },
  desktop: {
    windowControls: {
      minimize: "Fenster minimieren",
      maximize: "Fenster maximieren",
      restore: "Fenster wiederherstellen",
      close: "Fenster schließen",
    },
    quitting: {
      title: "Beenden Amble...",
      detail: "Stoppen des lokalen Daemons.",
    },
    daemon: {
      title: "Dämon",
      lifecycle: {
        owned: "Wird von dieser Desktop-Sitzung gestartet",
        attached: "An einen vorhandenen Daemon angehängt",
        ownedMessage:
          "Dieser Daemon wurde von dieser Desktop-Sitzung gestartet.",
        attachedMessage:
          "Dieser Daemon wurde von dieser Desktop-Sitzung nicht gestartet.",
        stopTitle: "Lokalen Daemon stoppen?",
        stopMessage:
          "{{ownership}}\nStartseite: {{home}}\nSupervisor-PID: {{pid}}\nDie laufende Agentenarbeit wird unterbrochen.",
        stop: "Stoppen Sie den Dämon",
        stopping: "Anhalten…",
        stopFailed: "Daemon konnte nicht gestoppt werden",
        pauseAttached:
          "Automatische Daemon-Verwaltung pausieren? Der angehängte Daemon läuft weiter.",
        pause: "Management pausieren",
        workerUpdated: "Arbeiter aktualisiert auf {{version}}",
        supervisorRefresh:
          "Der laufende Supervisor behält seinen ursprünglichen Code. Sein Launcher muss ihn stoppen und starten, um den Supervisor zu aktualisieren.",
      },
      status: {
        title: "Status",
        builtInOnly: "Hier wird nur der integrierte Desktop-Daemon angezeigt",
        running: "Läuft",
        notRunning: "läuft nicht",
        pid: "PID {{pid}}",
      },
      management: {
        title: "Integrierten Daemon verwalten",
        hint: "Lassen Sie Amble den integrierten Daemon starten und stoppen",
        pauseTitle: "Anhalten des integrierten Daemons",
        pauseMessage:
          "Dadurch wird der integrierte Daemon sofort gestoppt. Die Ausführung von Agenten und Terminals, die mit dem integrierten Daemon verbunden sind, wird gestoppt.",
        pauseAndStop: "Innehalten und anhalten",
        registrationFailed:
          "Der integrierte Daemon wurde gestartet, aber Amble konnte die Localhost-Verbindung nicht speichern. Schalten Sie die Daemon-Verwaltung aus und wieder ein oder fügen Sie localhost manuell hinzu.",
        pausedStopFailed:
          "Die integrierte Daemon-Verwaltung wurde angehalten, aber Amble konnte den Daemon nicht stoppen.",
        updateFailed:
          "Die integrierte Daemon-Verwaltung kann nicht aktualisiert werden.",
      },
      keepRunning: {
        title: "Lassen Sie den Daemon nach dem Beenden weiterlaufen",
        hint: "Daemon läuft weiter, wenn Sie beenden Amble",
      },
      logs: {
        title: "Protokolldatei",
        modalTitle: "Daemon-Protokolle",
        unavailable: "Protokollpfad nicht verfügbar",
        empty: "(Protokolldatei ist leer)",
        copied: "Protokollpfad kopiert.",
        copyFailed: "Der Protokollpfad konnte nicht kopiert werden.",
        open: "Protokolle öffnen",
        copyPath: "Pfad kopieren",
      },
      fullStatus: {
        title: "Vollständiger Status",
        modalTitle: "Daemon-Status",
        hint: "Führt `amble daemon status` aus und zeigt die Ausgabe an",
        view: "Status anzeigen",
        copied: "Status in die Zwischenablage kopiert.",
        fetchFailed: "Daemon-Status konnte nicht abgerufen werden: {{message}}",
      },
      advancedSettings: "Erweiterte Einstellungen",
      openAdvancedSettings: "Öffnen Sie die erweiterten Daemon-Einstellungen",
      versionMismatch:
        "App- und Daemon-Versionen stimmen nicht überein. Aktualisieren Sie beide auf die gleiche Version, um das beste Erlebnis zu erzielen.",
      loadFailed: "Der Desktop-Daemon-Status kann nicht geladen werden.",
    },
    updates: {
      status: {
        checking: "Suche nach App-Updates...",
        installing: "App-Update wird installiert...",
        downloadingVersionProgress:
          "Herunterladen von {{version}}... {{percent}}%",
        downloadingProgress: "App-Update wird heruntergeladen... {{percent}}%",
        upToDate: "App ist auf dem neuesten Stand.",
        upToDateWithLastChecked:
          "Auf dem neuesten Stand. Zuletzt überprüft am {{time}}.",
        pending: "Wir informieren Sie, wenn das Update fertig ist.",
        pendingWithLastChecked:
          "Wir informieren Sie, wenn das Update fertig ist. Zuletzt überprüft am {{time}}.",
        pendingWithVersion: "Update gefunden: {{version}}. Herunterladen...",
        pendingWithVersionAndLastChecked:
          "Update gefunden: {{version}}. Wird heruntergeladen... Zuletzt überprüft bei {{time}}.",
        pendingWithVersionProgress:
          "Update gefunden: {{version}}. Wird heruntergeladen... {{percent}}%",
        pendingWithVersionProgressAndLastChecked:
          "Update gefunden: {{version}}. Wird heruntergeladen... {{percent}}% Zuletzt überprüft am {{time}}.",
        downloadAvailableWithVersion: "Update verfügbar: {{version}}",
        downloadAvailableWithVersionAndLastChecked:
          "Update verfügbar: {{version}}. Zuletzt überprüft am {{time}}.",
        downloadAvailable: "Ein App-Update ist verfügbar.",
        downloadAvailableWithLastChecked:
          "Ein App-Update ist verfügbar. Zuletzt überprüft am {{time}}.",
        availableWithVersion: "Update bereit: {{version}}",
        availableWithVersionAndLastChecked:
          "Update bereit: {{version}}. Zuletzt überprüft am {{time}}.",
        available: "Ein App-Update ist zur Installation bereit.",
        availableWithLastChecked:
          "Ein App-Update ist zur Installation bereit. Zuletzt überprüft am {{time}}.",
        installed: "App-Update installiert. Neustart erforderlich.",
        failed: "App konnte nicht aktualisiert werden.",
        idle: "Der Update-Status wurde noch nicht überprüft.",
        downloadingWithPercent: "Update wird heruntergeladen... {{percent}}%",
      },
      installError: "Das Desktop-App-Update kann nicht installiert werden.",
      callout: {
        downloadingTitle: "Update wird heruntergeladen",
        installingTitle: "Update installieren",
        failedTitle: "Update fehlgeschlagen",
        availableTitle: "Update verfügbar",
        genericError: "Etwas ist schief gelaufen.",
        whatsNew: "Was ist neu",
        downloadingAction: "Herunterladen...",
        installingAction: "Installieren...",
        downloadAndRestart: "Herunterladen",
        installAndRestart: "Installieren und neu starten",
        downloadingVersionDescription:
          "Herunterladen von {{version}}... {{percent}}%",
        downloadingDescription: "Update wird heruntergeladen... {{percent}}%",
        installingDescription: "Installieren und neu starten...",
        versionAvailable: "{{version}} steht zum Download zur Verfügung.",
        newVersionAvailable: "Eine neue Version steht zum Download bereit.",
        versionReady: "{{version}} ist zur Installation bereit.",
        newVersionReady: "Eine neue Version ist zur Installation bereit.",
        restartWarning:
          "Durch ein Upgrade der App werden keine Agenten mehr ausgeführt und Terminalsitzungen geschlossen.",
      },
    },
    settings: {
      loadFailed: "Desktop-Einstellungen können nicht geladen werden.",
      saveFailed: "Desktop-Einstellungen können nicht gespeichert werden.",
    },
    rosetta: {
      title: "Laden Sie den Apple Silicon-Build herunter",
      runningIntel:
        "Sie führen den Intel-Build von Amble unter Rosetta auf Apple Silicon aus.",
      highCpu:
        "Dies führt zu einer hohen CPU-Auslastung. Laden Sie den Apple Silicon Build herunter, um das Problem zu beheben.",
      download: "Herunterladen",
    },
    permissions: {
      notifications: {
        allowed: "Benachrichtigungen werden vom Betriebssystem zugelassen.",
        denied:
          "Benachrichtigungen werden in den Systemeinstellungen abgelehnt.",
        notGranted: "Benachrichtigungen wurden noch nicht erteilt.",
        webOnly:
          "Der Desktop-Benachrichtigungsstatus ist nur in der Web-Laufzeitumgebung verfügbar.",
        supported: "Desktop-Benachrichtigungen werden unterstützt.",
        unsupported:
          "Desktop-Benachrichtigungen werden auf dieser Plattform nicht unterstützt.",
        apiUnavailable:
          "Die Webbenachrichtigung API ist in dieser Umgebung nicht verfügbar.",
        requestsWebOnly:
          "Desktop-Benachrichtigungsanfragen sind nur in der Web-Laufzeitumgebung verfügbar.",
        requestUnavailable:
          "Webbenachrichtigung API requestPermission() ist nicht verfügbar.",
        requestFailed:
          "Benachrichtigungsberechtigung konnte nicht angefordert werden: {{message}}",
        unexpectedState:
          "Unerwarteter Benachrichtigungsberechtigungsstatus: {{state}}",
      },
      microphone: {
        webOnly:
          "Der Status des Desktop-Mikrofons ist nur in der Web-Laufzeitumgebung verfügbar.",
        navigatorUnavailable:
          "Navigator ist in dieser Umgebung nicht verfügbar.",
        granted: "Der Zugriff auf das Mikrofon wird gewährt.",
        denied:
          "Der Zugriff auf das Mikrofon ist in den Systemeinstellungen verweigert.",
        notGranted: "Die Mikrofonberechtigung wurde noch nicht erteilt.",
        unexpectedState: "Unerwarteter Mikrofon-Berechtigungsstatus: {{state}}",
        statusApiUnavailable:
          "Der Mikrofonstatus API ist in dieser Laufzeit nicht verfügbar. Verwenden Sie „Anfrage“, um den Zugriff zu überprüfen.",
        queryFailed:
          "Mikrofonstatus konnte nicht abgefragt werden: {{message}}",
        captureUnavailable:
          "Die Mikrofonaufnahme ist in dieser Umgebung nicht verfügbar.",
        permissionApiUnavailable:
          "Der Berechtigungsstatus API ist nicht verfügbar. Verwenden Sie „Anfrage“, um den Zugriff zu überprüfen.",
        requestsWebOnly:
          "Desktop-Mikrofonanfragen sind nur in der Web-Laufzeitumgebung verfügbar.",
        captureApiUnavailable:
          "Die Mikrofonaufnahme API ist in dieser Umgebung nicht verfügbar.",
        requestDenied:
          "Die Mikrofonberechtigung wurde vom Benutzer oder System verweigert.",
        noDevice: "Es wurde kein Mikrofongerät gefunden.",
        requestFailed:
          "Mikrofonberechtigung konnte nicht angefordert werden: {{message}}",
      },
      empty: {
        notifications:
          "Der Benachrichtigungsstatus wurde noch nicht überprüft.",
        microphone: "Der Mikrofonstatus wurde noch nicht überprüft.",
      },
      testNotification: {
        title: "Amble Benachrichtigungstest",
        body: "Wenn Sie dies sehen, funktionieren Desktop-Benachrichtigungen.",
        notDelivered:
          "Die Benachrichtigung wurde nicht zugestellt. Überprüfen Sie Systemeinstellungen > Benachrichtigungen.",
        failed: "Benachrichtigung konnte nicht gesendet werden.",
      },
    },
    integrations: {
      cli: {
        statusFailed:
          "Der Installationsstatus CLI konnte nicht überprüft werden.",
        installFailed: "Amble CLI konnte nicht installiert werden.",
        uninstallFailed: "Amble CLI konnte nicht deinstalliert werden.",
        keptForeign:
          "Ein Befehl wurde beibehalten, der Amble nicht installiert wurde. Entfernen Sie es selbst, um es zu deinstallieren.",
      },
    },
  },
  rootError: {
    title: "Amble ist auf ein Problem gestoßen.",
    body: "Versuchen Sie erneut, die App neu zu laden. Wenn dies weiterhin vorkommt, geben Sie bei der Meldung die folgenden Details an.",
    details: "Details",
  },
  startup: {
    errorTitle: "Etwas ist schief gelaufen",
    errorDescription:
      "Der lokale Server konnte nicht gestartet werden. Sollte dies weiterhin passieren, melden Sie das Problem bitte unter GitHub und fügen Sie die Protokolle unten bei.",
    logs: {
      loading: "Daemon-Protokolle werden geladen...",
      unavailable: "Keine Daemon-Protokolle verfügbar.",
      loadFailed: "Daemon-Protokolle können nicht geladen werden: {{message}}",
    },
    repair: {
      action: "Reparieren Sie Startdateien",
      actionBusy: "Startdateien werden repariert...",
      busyDetail:
        "Überprüfen Sie die Startdateien und stellen Sie sicher, dass kein Amble Host ausgeführt wird.",
      backupKept: "Die Originaldatei wurde unter {{path}} aufbewahrt.",
      results: {
        unavailable:
          "Diese Amble-Version kann keine Startdateien auf dem verbundenen Host reparieren.",
        started: {
          repaired:
            "Die Startdatei wurde repariert und der lokale Host gestartet.",
          filesValid:
            "Die Startdateien waren bereits gültig. Der lokale Host wurde gestartet.",
        },
        notStarted: {
          repaired:
            "Die Startdatei wurde repariert, aber der lokale Host wurde nicht gestartet.",
          filesValid:
            "Die Startdateien waren bereits gültig und der lokale Host wurde nicht gestartet.",
        },
        blocked: {
          startInFlight:
            "Amble startet bereits den lokalen Host. Warten Sie, bis der Vorgang abgeschlossen ist, und versuchen Sie es dann erneut.",
          ownerRunning:
            "Für diesen Computer läuft noch ein Amble-Host, daher wurde die Startdatei nicht verändert.",
          ownerUnverified:
            "Amble konnte nicht bestätigen, ob ein Host für diesen Computer ausgeführt wird, daher wurde die Startdatei nicht geändert.",
          fileChanged:
            "Die Startdatei wurde während der Überprüfung geändert, sodass nichts ersetzt wurde.",
          unsupportedFile: "Amble wird diese Datei nicht ersetzen.",
          readFailed:
            "Amble konnte die Startdatei nicht lesen, daher wurde nichts ersetzt.",
          replaceFailed:
            "Amble konnte die Startdatei nicht ersetzen, daher wurde nichts verschoben.",
        },
      },
      prerequisites: {
        stopHost:
          "Stoppen Sie den Amble-Host für diesen Computer und versuchen Sie es dann erneut.",
        confirmNoHost:
          "Vergewissern Sie sich, dass für diesen Computer kein Amble-Host ausgeführt wird, und versuchen Sie es dann erneut.",
        retryRepair: "Wählen Sie erneut „Startdateien reparieren“.",
        inspectFile:
          "Überprüfen Sie die Datei unten und entfernen Sie sie oder benennen Sie sie selbst um.",
        permissions:
          "Überprüfen Sie, ob Amble in diesen Ordner schreiben kann, und versuchen Sie es dann erneut.",
      },
    },
  },
  openProject: {
    tiles: {
      addProject: {
        title: "Fügen Sie ein Projekt hinzu",
        description: "Öffnen Sie einen Ordner auf Ihrem Computer",
      },
      importSession: {
        title: "Sitzung importieren",
        description:
          "Öffnen Sie einen Claude-Code, Codex oder eine andere Sitzung, die Sie in einem Terminal gestartet haben",
      },
      setupProviders: {
        title: "Setup-Anbieter",
        description: "Konfigurieren Sie Claude-Code, Codex und mehr",
      },
      pairDevice: {
        title: "Gerät koppeln",
        description: "Verbinden Sie Ihr Telefon mit diesem Daemon",
      },
    },
  },
  projectPicker: {
    placeholder: "Zum Suchen eingeben...",
    browse: "Durchsuchen…",
    opening: "Eröffnungsprojekt...",
    searching: "Suche...",
    empty: "Beginnen Sie mit der Eingabe eines Pfads",
    errors: {
      directory_not_found: "Verzeichnis nicht gefunden.",
      open_failed: "Projekt konnte nicht geöffnet werden.",
    },
    openPath: "Offener Weg",
  },
  branchSwitcher: {
    triggerTooltip: "Arbeitsbereichszweig wechseln",
    currentBranch:
      "Aktueller Zweig: {{branchName}}. Drücken, um den Zweig zu wechseln.",
    placeholder: "Zweig wechseln...",
    searchPlaceholder: "Zweige filtern...",
    empty: "Keine Filialen gefunden.",
    failedToLoad:
      "Zweige konnten nicht geladen werden. Öffnen Sie die Auswahl erneut, um es erneut zu versuchen.",
    title: "Zweig wechseln",
    uncommittedTitle: "Nicht festgeschriebene Änderungen",
    uncommittedMessage:
      "Sie haben nicht festgeschriebene Änderungen. Bevor Sie die Filiale wechseln, verstauen Sie sie?",
    stashAndSwitch: "Verstecken und wechseln",
    failedToStash: "Die Änderungen konnten nicht gespeichert werden",
    failedToSwitch: "Zweig konnte nicht gewechselt werden",
    restoreStashTitle: "Gespeicherte Änderungen wiederherstellen?",
    restoreStashMessage:
      "In diesem Zweig sind Änderungen aus einer vorherigen Sitzung gespeichert. Möchten Sie sie wiederherstellen?",
    restore: "Wiederherstellen",
    later: "Später",
    stashRestored: "Gespeicherte Änderungen wiederhergestellt",
  },
  agentAutocomplete: {
    searchingWorkspace: "Arbeitsbereich wird durchsucht...",
    loadingCommands: "Befehle werden geladen...",
    noFiles: "Keine Dateien oder Verzeichnisse gefunden",
    noCommands: "Keine Befehle gefunden",
    loadingProviderCommands: "{{provider}} Befehle werden geladen...",
    commandsFailed: "Befehle konnten nicht geladen werden",
    providerCommandsFailed: "{{provider}} Befehle konnten nicht geladen werden",
    filesFailed: "Dateien konnten nicht durchsucht werden",
    skillTag: "Fähigkeit",
    chooseProjectForCommands:
      "Wählen Sie ein Projekt aus, um Befehle anzuzeigen",
    chooseModelForCommands: "Wählen Sie ein Modell aus, um Befehle anzuzeigen",
    failedToLoad: "Laden fehlgeschlagen",
  },
  loadOlderHistory: {
    failed: "Der ältere Verlauf konnte nicht geladen werden",
  },
  imageAttachmentPicker: {
    permissionTitle: "Erlaubnis erforderlich",
    permissionMessage:
      "Bitte erlauben Sie den Zugriff auf Ihre Fotobibliothek, um Bilder anzuhängen.",
    errorTitle: "Fehler",
    failedToSelect: "Bild konnte nicht ausgewählt werden",
    dialogTitle: "Hängen Sie Bilder an",
    dialogFilterName: "Bilder",
  },
  workspaceSetup: {
    title: "Arbeitsbereich erstellen",
    errors: {
      failedCreateWorktree: "Arbeitsbaum konnte nicht erstellt werden",
      failedOpenProject: "Das Projekt konnte nicht geöffnet werden",
      selectModel: "Wählen Sie ein Modell aus",
      hostDisconnected: "Der Host ist nicht verbunden",
      pendingRequired: "Es steht keine Arbeitsbereichseinrichtung aus",
      composerStateRequired:
        "Der Composer-Status für das Workspace-Setup ist erforderlich",
    },
  },
  onboarding: {
    setup: {
      title: "Amble",
      stepCounter: "Schritt {{current}} von {{total}}",
      skip: "Einrichtung überspringen",
      continue: "Weiter",
      finish: "Beenden",
      steps: {
        appearance: {
          label: "Erscheinungsbild",
          title: "Willkommen bei Amble",
          description: "Beginnen wir mit der Auswahl eines Looks",
        },
        providers: {
          label: "Anbieter",
          title: "Ihre Agenten",
          description:
            "Amble führt den Agenten aus, CLIs bereits auf diesem Computer. Verbinden Sie mehrere Schlüssel und Konten in den Einstellungen.",
        },
        projects: {
          label: "Projekte",
          title: "Fügen Sie Ihre Projekte hinzu",
          description: "Wo sollen Ihre Agenten arbeiten?",
          addProject: "Projekt hinzufügen",
          added: "Hinzugefügt",
          suggestions: {
            loading: "Suchen Sie nach Ordnern, in denen Sie gearbeitet haben",
            empty: "Keine aktuellen Projekte gefunden",
            lastUsed: "Zuletzt verwendet {{time}}",
            addSelected_one: "{{count}} Projekt hinzufügen",
            addSelected_other: "Fügen Sie {{count}} Projekte hinzu",
            adding: "Hinzufügen…",
            addFailed: "Dieser Ordner konnte nicht hinzugefügt werden",
          },
        },
        orchestration: {
          label: "Orchestrierung",
          title: "Lassen Sie Agenten Amble verwenden",
          description:
            "Lassen Sie Ihre Agenten Arbeitsbereiche erstellen und mit anderen Agenten sprechen",
        },
        phone: {
          label: "Mobile",
          title: "Nehmen Sie Ihre Agenten mit",
          description:
            "Mit der voll ausgestatteten nativen mobilen App können Sie jeden Amble Computer von Ihrem Telefon aus steuern",
          appStore: "App Store",
          googlePlay: "Google Play",
          connectTitle:
            "Wählen Sie, wie Sie eine Verbindung herstellen möchten",
          connectDocs: "Dokumente",
          openConnectDocs: "Öffnen Sie die Konnektivitätsdokumentation",
          recommended: "Empfohlen",
          relay: {
            title: "Relais",
            hint: "Ende-zu-Ende-verschlüsselt, scannen Sie einen QR-Code",
          },
          tailscale: {
            hint: "Erfordert einige Einstellungen",
          },
        },
        plugins: {
          label: "Plugins",
          title: "Add-ons",
          description:
            "Wählen Sie Add-ons zum Herunterladen aus. Sie können sie später unter Einstellungen > Plugins hinzufügen oder entfernen.",
          designHint:
            "Entwerfen und modellieren Sie gemeinsam mit Ihren Agenten Schnittstellen.",
          videoHint:
            "Bearbeiten Sie das Video im Hauptfenster mit Hilfe von Amble Agenten.",
          none: "Derzeit sind keine Add-ons zum Herunterladen verfügbar. Sie finden sie später unter Einstellungen > Plugins.",
          failed:
            "Einige Add-ons wurden nicht installiert. Versuchen Sie es erneut oder schalten Sie sie aus, um sie zu überspringen.",
          installed: "Bereits auf diesem Computer",
          installing: "Herunterladen und Installieren…",
          done: "Installiert",
          skipped:
            "Übersprungen. Sie können es später unter Einstellungen > Plugins installieren.",
          retry: "Erneut versuchen",
          later:
            "Dieser Computer kann von hier aus keine Add-ons herunterladen. Installieren Sie sie später über Einstellungen > Plugins.",
        },
      },
    },
    title: "Willkommen bei Amble",
    subtitle: "Schließen Sie Ihren Computer an, um loszulegen",
    actions: {
      settings: "Einstellungen",
    },
  },
  modelSelector: {
    title: "Anbieter auswählen",
    selectModel: "Modell auswählen",
    selectedModel: "Modell auswählen ({{model}})",
    loading: "Laden...",
    loadingShort: "Laden",
    loadingSelector: "Modellauswahl wird geladen...",
    error: "Fehler",
    defaultModel: "Standard",
    profiles: "Profile",
    providers: "Anbieter",
    models: "Modelle",
    model: "Modell",
    editProfiles: "Bearbeiten",
    editProfilesLabel: "Bearbeiten Sie Agentenprofile",
    createProfile: "Profil erstellen",
    createProfileFromModel: "Erstellen Sie ein Profil aus diesem Modell",
    profileSaved: "Gespeichert „{{name}}“",
    undo: "Rückgängig",
    undoProfileSave: "Speichern des Profils rückgängig machen",
    editProfileLabel: "Bearbeiten {{name}}",
    editProfilesCount: "Profile bearbeiten ({{count}})",
    modelCount: "{{count}} Modell",
    modelCountPlural: "{{count}} Modelle",
    retry: "Erneut versuchen",
    retrying: "Erneuter Versuch...",
    noMatches: "Keine Modelle entsprechen Ihrer Suche",
    noMatchesForQuery: "Keine Modelle stimmen mit „{{query}}“ überein.",
    searchAllPlaceholder: "Alle Modelle durchsuchen...",
    searchPlaceholder: "Modelle suchen...",
    openProviderSettings: "Öffnen Sie die {{provider}}-Einstellungen",
    searchModelsAndProfilesPlaceholder: "Modelle und Profile suchen...",
    olderModels: "Ältere Modelle ({{count}})",
    allModels: "Alle Modelle ({{count}})",
    olderTag: "Älter",
    allModelsTag: "Alle Modelle",
    connectedSwitchingKeys: "Gespeicherte Schlüssel",
    addSwitchingConnection: "Hinzufügen",
    editSwitchingList: "Liste bearbeiten",
    addSwitchingKey: "Schlüssel hinzufügen",
    addSwitchingAccount: "Konto hinzufügen",
    addToSwitching: "Fügen Sie {{key}} zur automatischen Umschaltung hinzu",
    removeFromSwitching:
      "Entfernen Sie {{key}} aus der automatischen Umschaltung",
    switchingAdded: "{{key}} zur automatischen Umschaltung hinzugefügt",
    switchingRemoved: "{{key}} aus der automatischen Umschaltung entfernt",
    switchingEmpty: "Keine Verbindungen ausgewählt",
    noMoreSwitchingConnections:
      "Alle verfügbaren Verbindungen für diesen Anbieter sind bereits in der Liste enthalten.",
    createSwitchingConnection: "Erstellen Sie eine neue Verbindung",
    addConnection: "Verbindung hinzufügen",
    switchingConnectionOwnerOnly:
      "Personen mit Vollzugriff können unter Einstellungen → Verbindungen eine neue Verbindung erstellen.",
    switchingLimit:
      "Diese Liste kann bis zu 100 Verbindungen enthalten. Entfernen Sie eines, um ein weiteres hinzuzufügen.",
    keySelectionUnavailable:
      "Aktualisieren Sie Amble auf diesem Computer, um Verbindungen zur automatischen Umschaltung hinzuzufügen oder daraus zu entfernen.",
    keySelectionSaveFailed:
      "Die Liste konnte nicht gespeichert werden. Die vorherige Auswahl wird weiterhin verwendet.",
    keyOrder: "Schlüsselreihenfolge",
    editKeyOrder: "Bestellung bearbeiten",
    hideKeyOrder: "Fertig",
    moveKeyUp: "Bewegen Sie {{key}} nach oben",
    moveKeyDown: "Bewegen Sie {{key}} nach unten",
    keyMoved: "{{key}} wurde an Position {{position}} verschoben",
    keyOrderSaveFailed:
      "Die Schlüsselreihenfolge konnte nicht gespeichert werden. Die vorherige Bestellung wird weiterhin verwendet.",
    keyOrderUnavailable:
      "Aktualisieren Sie Amble auf diesem Computer, um die Tastenreihenfolge zu ändern",
    keyOrderDraftScope: "Wird für neue Gespräche auf diesem Gerät verwendet",
    keyOrderAgentScope: "Wird für dieses Gespräch verwendet",
    keyCount: "{{count}}-Taste",
    keyCountPlural: "{{count}}-Tasten",
    connectionCount: "{{count}}-Verbindung",
    connectionCountPlural: "{{count}} Verbindungen",
    searchKeysPlaceholder: "Suchschlüssel...",
    noKeysMatch: "Zu Ihrer Suche passen keine Schlüssel",
    searchConnectionsPlaceholder: "Verbindungen suchen...",
    noConnectionsMatch: "Zu Ihrer Suche passen keine Verbindungen",
    automaticKeySwitching: "Automatische Schlüsselumschaltung",
    automaticAccountSwitching: "Automatischer Kontowechsel",
    automaticAccountSwitchingHint:
      "Verwenden Sie nach einer Nutzungsbeschränkung oder einem Anmeldefehler das nächste angemeldete Konto",
    automaticConnectionSwitching: "Automatische Umschaltung",
    automaticConnectionSwitchingHint:
      "Verwenden Sie nach einer Nutzungsbeschränkung oder einem Authentifizierungsfehler das nächste Konto oder die Taste API.",
    automaticConnectionScope:
      "Anmeldekonten und API Schlüssel für diesen Anbieter",
    automaticAccountScope:
      "Anmeldekonten nur für diesen Anbieter. API Schlüssel sind nicht im Lieferumfang enthalten.",
    noSharedAccountModels:
      "Diese Konten haben keine gemeinsamen Modelle. Wählen Sie ein Konto aus, um dessen Modelle zu verwenden.",
    switchingEmptyModels:
      "Fügen Sie eine Verbindung hinzu, um ein Modell für die automatische Umschaltung auszuwählen.",
    switchingRemovalHint:
      "Durch das Entfernen aus dieser Liste bleibt die Verbindung erhalten.",
    automaticKeySwitchingHint:
      "Verwenden Sie nach einer Ratenbegrenzung oder einem Schlüsselfehler den nächsten gespeicherten Schlüssel",
    automaticKeysShort: "automatisch",
    searchSharedModelsPlaceholder: "Geteilte Modelle suchen...",
    turnOffAutomaticKeys: "Verwenden Sie nur {{key}}.",
    sharedModels: "Geteilte Modelle",
    noSharedModels:
      "Diese Schlüssel haben keine gemeinsamen Modelle. Wählen Sie ein Modell aus einem einzelnen Schlüssel oder ändern Sie Ihre gespeicherten Schlüssel in Connections.",
    automaticKeyScope:
      "Nur gespeicherte Schlüssel. Anmeldeverbindungen sind nicht enthalten.",
  },
  providerCatalog: {
    title: "Anbieter hinzufügen",
    search: "Suchanbieter",
    noProviders: "Keine Anbieter gefunden",
    clearSearch: "Suche löschen",
    actions: {
      add: "Hinzufügen",
      addProvider: "{{provider}} hinzufügen",
      adding: "Hinzufügen",
      installed: "Installiert",
      cancel: "Abbrechen",
      installInstructions: "Installationsanweisungen",
      installInstructionsFor: "{{provider}} Installationsanweisungen",
    },
    types: {
      acp: "ACP",
    },
    errors: {
      unableToInstall: "Anbieter konnte nicht installiert werden",
    },
  },
  providerSelection: {
    defaultModel: "Standard",
    selectModel: "Modell auswählen",
    loading: "Laden...",
    error: "Fehler",
    unavailable: "Nicht verfügbar",
    unknownError: "Unbekannter Fehler",
    readiness: {
      initialPromptRequired: "Eine erste Aufforderung ist erforderlich",
      noProviders: "Auf dem ausgewählten Host sind keine Anbieter verfügbar",
      modelDefaultsLoading: "Die Modellstandards werden noch geladen",
      noModelAvailable:
        "Für den ausgewählten Anbieter ist kein Modell verfügbar",
      workspaceDirectoryNotFound: "Arbeitsbereichsverzeichnis nicht gefunden",
      hostDisconnected: "Der Host ist nicht verbunden",
    },
    notCheckedYet: "Noch nicht geprüft",
    checkingModels: "Modelle prüfen…",
    failed: "fehlgeschlagen",
    notCheckedReason: "Es wurden noch keine Modelle gemeldet.",
  },
  devices: {
    title: "Geräte",
    waysToConnect: "Möglichkeiten zur Verbindung",
    docs: "Dokumente",
    docsAccessibility: "Öffnen Sie die Konnektivitätsdokumentation",
    relay: {
      title: "Relais",
      hint: "Kein Setup, Ende-zu-Ende-verschlüsselt, scannen Sie einen QR-Code",
    },
    tailscale: {
      hint: "Geben Sie direkt über Ihr Tailnet eine Adresse ein",
      unavailable: "Tailscale läuft nicht auf diesem Host",
      install: "Holen Sie sich Tailscale",
      refresh: "Aktualisieren",
      refreshing: "Erfrischend...",
      waiting: "Warten auf den Start von Tailscale auf diesem Host",
      alwaysOn:
        "Immer aktiv, da dieser Host bereits Tailscale Verbindungen akzeptiert",
      socket: "Aus, da dieser Host auf einem lokalen Socket lauscht",
      launch: "Wird durch den Befehl gesteuert, der diesen Host startet",
      update: "Aktualisieren Sie diesen Host, um Tailscale zu verwenden.",
      updateDocs: "So aktualisieren Sie",
      address:
        "Fügen Sie auf einem Telefon mit Tailscale einen Host unter dieser Adresse hinzu",
      statusError: "Konnte nicht überprüft werden Tailscale",
      turnOnError: "Tailscale konnte nicht aktiviert werden",
      turnOffError: "Tailscale konnte nicht ausgeschaltet werden",
      confirmTitle: "Tailscale ausschalten?",
      confirmMessage:
        "Dieses Gerät ist über Tailscale verbunden und verliert die Verbindung zum Host.",
      confirmAction: "Ausschalten",
    },
    connected: {
      title: "Verbundene Kunden",
      thisDevice: "Dieses Gerät",
      loading: "Verbundene Clients werden geladen...",
      empty: "Keine verbundenen Clients",
      unavailable: "Verbundene Clients können nicht geladen werden",
      updateTitle:
        "Aktualisieren Sie diesen Host, um verbundene Clients anzuzeigen",
      updateHint: "Dieser Host meldet noch keine verbundenen Clients",
      permissionTitle: "Zugriffsverwaltung erforderlich",
      permissionHint:
        "Ihre Sitzung verfügt nicht über die Berechtigung, verbundene Clients anzuzeigen",
      errorTitle: "Verbundene Clients konnten nicht geladen werden",
    },
    hosts: {
      title: "Verbundene Hosts",
      inbound: "Eingehend",
      outbound: "Ausgehend",
      unnamed: "Verbundener Host",
      routedCount: "{{count}} geroutet",
      routedSession: "Geroutete Sitzung",
    },
    scopes: {
      fullAccess: "Voller Zugriff",
      readOnly: "Schreibgeschützt",
      countOne: "1 Umfang",
      countOther: "{{count}} Bereiche",
      none: "Keine",
    },
    transport: {
      local: "Lokal",
      tailscale: "Tailscale",
      relay: "Relais",
      hub: "Nabe",
      via: "Über {{host}}",
      viaHost: "Über den Gastgeber",
      direct: "Direkt",
    },
    kind: {
      desktop: "Desktop",
      web: "Web",
      mobile: "Mobile",
      hub: "Nabe",
      plugin: "Plugin",
      client: "Kunde",
    },
    details: {
      permissions: "Berechtigungen",
      connected: "Verbunden",
      lastSeen: "Zuletzt online",
      status: "Status",
      version: "Version",
      error: "Fehler",
    },
    status: {
      connecting: "Verbinden",
      reconnecting: "Wieder verbinden",
      offline: "Offline",
      disabled: "Deaktiviert",
      error: "Fehler",
    },
    time: {
      justNow: "Soeben",
      minutesAgo: "Vor {{count}}m",
      hoursAgo: "Vor {{count}}h",
      daysAgo: "Vor {{count}}d",
    },
    relayPaidHint:
      "Premium und höher. Kostenlose Verbindung über Ihr lokales Netzwerk oder Tailscale.",
  },
  pairing: {
    hostPassword: {
      title: "Passwort für {{host}}",
      label: "Host-Passwort",
    },
    hostConfirmation: {
      title: "Mit diesem Host verbinden?",
      description:
        "Dieser Host kann Code in dieser App ausführen und Ihre anderen verbundenen Hosts erreichen. Verbinden Sie sich nur, wenn Sie es erkennen.",
      descriptionChanged:
        "Dieser Link ändert die Art und Weise, wie Sie eine Verbindung zu diesem Host herstellen. Der Host kann Code in dieser App ausführen und Ihre anderen verbundenen Hosts erreichen. Verbinden Sie sich nur, wenn Sie es erkennen.",
      hostLabel: "Gastgeber",
      fingerprintLabel: "Schlüsselfingerabdruck",
      relayLabel: "Relais",
      connect: "Verbinden",
      savedHostLabel: "Host gespeichert",
      keyChanged: {
        title: "Hostidentität geändert",
        description:
          "Dieser Link verwendet dieselbe Host-ID wie „{{label}}“, aber einen anderen Verschlüsselungsschlüssel. Dies geschieht, wenn Sie Amble auf diesem Computer zurücksetzen oder wenn jemand versucht, sich als Ihr Host auszugeben.",
        passwordNote:
          "Durch das Ersetzen der Identität werden alle gespeicherten Passwörter für diesen Host gelöscht. Fahren Sie nur fort, wenn Sie diesen Host selbst zurücksetzen.",
        savedKeyLabel: "Schlüssel gespeichert",
        newKeyLabel: "Neuer Schlüssel",
        replace: "Ersetzen Sie die Hostidentität",
      },
    },
    connectionMethods: {
      title: "Verbindung hinzufügen",
      direct: {
        title: "Direkte Verbindung",
        description: "Lokales Netzwerk oder VPN.",
      },
      remoteSsh: {
        title: "Fernbedienung SSH",
        description:
          "Stellen Sie eine Verbindung über den Desktop-Client SSH her.",
      },
      scanQr: {
        title: "Scannen Sie den Code QR.",
        description: "Verschlüsselte Relay-Verbindung.",
      },
      pasteLink: {
        title: "Kopplungslink einfügen",
        description: "Verschlüsselte Relay-Verbindung.",
      },
      methodsLabel: "Verbindungsmethoden",
      intentPrompt:
        "Setzen Sie Ihre Arbeit fort, indem Sie eine Verbindung zu Amble auf einem anderen Computer herstellen.",
    },
    direct: {
      title: "Direkte Verbindung",
      fields: {
        host: "Gastgeber",
        port: "Hafen",
        password: "Passwort",
        optional: "Optional",
        useSsl: "Verwenden Sie SSL",
        connectionUri: "Verbindung URI",
      },
      modes: {
        form: "Bilden",
        uri: "URI",
        uriOnlyLink: "Pairing-Links funktionieren nur als URI",
      },
      passwordVisibility: {
        show: "Passwort anzeigen",
        hide: "Passwort verbergen",
      },
      actions: {
        cancel: "Abbrechen",
        connect: "Verbinden",
        connecting: "Verbinden...",
      },
      errors: {
        hostRequired: "Gastgeber ist erforderlich",
        invalidPort: "Der Port muss zwischen 1 und 65535 liegen",
        invalidConnection: "Ungültige Verbindung",
        failedTitle: "Verbindung fehlgeschlagen",
        failedToConnect:
          "Es konnte keine Verbindung zu {{endpoint}} hergestellt werden.",
        noAdditionalDetails: "{{detail}} (keine weiteren Details angegeben)",
        timedOut:
          "Zeitüberschreitung bei der Verbindung. Überprüfen Sie den Host/Port und Ihr Netzwerk.",
        refused: "Verbindung abgelehnt. Läuft der Server unter dieser Adresse?",
        hostNotFound:
          "Host nicht gefunden. Überprüfen Sie den Hostnamen und versuchen Sie es erneut.",
        hostUnreachable:
          "Host ist nicht erreichbar. Überprüfen Sie Ihr Netzwerk und Ihre Firewall.",
        tlsError:
          "TLS-Fehler. Direkte Verbindungen verwenden SSL nur, wenn sich ein TLS-Terminator vor dem Daemon befindet.",
        unableToConnect:
          "Es kann keine Verbindung hergestellt werden. Überprüfen Sie den Host/Port und ob der Daemon erreichbar ist.",
        details: "Einzelheiten: {{detail}}",
      },
      helper: "Geben Sie die Adresse eines Amble-Servers ein.",
    },
    remoteSsh: {
      title: "Fernbedienung SSH",
      helper:
        "Stellen Sie eine Verbindung zu einem Amble-Daemon her, der auf dem Remote-Host ausgeführt wird.",
      fields: {
        target: "SSH Gastgeber",
        password: "Daemon-Passwort",
        optional: "Optional",
      },
      passwordVisibility: {
        show: "Passwort anzeigen",
        hide: "Passwort verbergen",
      },
      actions: {
        cancel: "Abbrechen",
        connect: "Verbinden",
        connecting: "Verbinden...",
      },
      errors: {
        targetRequired: "SSH Host ist erforderlich",
        invalidTarget: "Geben Sie einen gültigen ssh://-Host ein",
        failedToConnect:
          "Es kann keine Verbindung über SSH hergestellt werden. {{detail}}",
      },
    },
    link: {
      title: "Kopplungslink einfügen",
      helper: "Fügen Sie den Kopplungslink von Ihrem Server ein.",
      label: "Kopplungslink",
      errors: {
        required: "Fügen Sie einen Kopplungslink ein (.../#offer=...)",
        missingOffer: "Der Link muss #offer=... enthalten.",
        emptyOffer: "Die Angebotsnutzlast ist leer",
        invalid: "Ungültiger Kopplungslink",
        unableToPair: "Host konnte nicht gekoppelt werden",
      },
      alert: {
        failedTitle: "Die Kopplung ist fehlgeschlagen",
      },
      actions: {
        cancel: "Abbrechen",
        pair: "Paar",
        pairing: "Paarung...",
      },
    },
    scan: {
      title: "Scannen QR",
      webUnavailableTitle: "Nicht im Internet verfügbar",
      webUnavailableBody:
        "QR Das Scannen wird im Web-Build nicht unterstützt. Verwenden Sie stattdessen „Link einfügen“.",
      backToSettings: "Zurück zu den Einstellungen",
      cameraPermissionTitle: "Kameraerlaubnis",
      cameraPermissionBody:
        "Erlauben Sie der Kamera den Zugriff, um den Kopplungscode QR von Ihrem Daemon zu scannen.",
      grantPermission: "Erteilen Sie die Erlaubnis",
      pairing: "Paarung...",
      unableToPair: "Host konnte nicht gekoppelt werden",
      errorTitle: "Fehler",
      notAmbleCode: "Dieser QR-Code ist kein Amble-Pairing-Code.",
      invitationFailed:
        "Konnte diese Einladung nicht annehmen. Überprüfen Sie, ob es aktuell ist, und versuchen Sie es erneut.",
    },
    device: {
      loadingOffer: "Pairing-Angebot wird geladen...",
      failedToLoadOffer: "Das Pairing-Angebot konnte nicht geladen werden.",
      relayDisabled:
        "Relais ist nicht aktiviert. Aktivieren Sie das Relais, um ein Gerät zu koppeln.",
      enableTitle: "Relais aktivieren?",
      enableDescription:
        "Mit Relay kann dieses Gerät von überall aus eine Verbindung herstellen. Der Pairing-Verkehr ist Ende-zu-Ende-verschlüsselt.",
      relayDocs: "So funktioniert das Relais",
      relayDocsAccessibility: "Lesen Sie, wie das Amble-Relais funktioniert",
      enableRelay: "Relais aktivieren",
      enablingRelay: "Aktivieren...",
      notNow: "Nicht jetzt",
      directConnectionHint:
        "Stellen Sie ohne Relay eine direkte Verbindung über TCP, Tailscale oder ein anderes VPN her. Es wird kein QR-Code erstellt.",
      tailscaleDocs: "Einrichten Tailscale",
      tailscaleDocsAccessibility:
        "Lesen Sie, wie Sie eine Verbindung über Tailscale herstellen.",
      updateRequired:
        "Aktualisieren Sie den Host, um Relay vom Amble Desktop zu aktivieren.",
      unavailable: "Pairing-Angebot nicht verfügbar.",
      hint: "Scannen Sie diesen QR-Code mit Amble auf Ihrem Telefon oder kopieren Sie den Link unten.",
      securityWarning:
        "Behandeln Sie diesen Kopplungslink wie ein Passwort. Jeder, der es besitzt, kann auf diesen Daemon zugreifen.",
      qrUnavailable: "QR Code nicht verfügbar.",
      qrAccessibility: "Pairing-Code QR.",
      retry: "Erneut versuchen",
      copy: "Kopieren",
      copied: "Kopiert",
    },
  },
  realtimeVoice: {
    actions: {
      mute: "Echtzeitstimme stumm schalten",
      unmute: "Stummschaltung der Echtzeitstimme aufheben",
      stop: "Stoppen Sie die Echtzeitstimme und unterbrechen Sie das Abbiegen",
    },
  },
  rewind: {
    tooltip: "Zurück zu dieser Nachricht",
    warning: "Diese Aktion kann nicht rückgängig gemacht werden",
    actions: {
      conversation: "Gespräch zurückspulen",
      files: "Dateien zurückspulen",
      both: "Unterhaltungen und Dateien zurückspulen",
    },
    errors: {
      failed: "Agent konnte nicht zurückgespult werden",
    },
    scopeWarning:
      "Nur von diesem Agenten gespeicherte Änderungen können wiederhergestellt werden. Befehle und andere Änderungen können erhalten bleiben.",
    descriptions: {
      conversation:
        "Kehren Sie zu dieser Nachricht zurück. Aktuelle Dateien bleiben unverändert.",
      files:
        "Verfolgte Dateiänderungen bis zu diesem Punkt wiederherstellen. Der Chat bleibt so wie er ist.",
      both: "Kehren Sie zu dieser Nachricht zurück und stellen Sie die nachverfolgten Dateiänderungen wieder her.",
    },
    review: "Überprüfen Sie die Änderungen",
    reviewHint:
      "Sehen Sie sich die bearbeiteten Dateien an, bevor Sie entscheiden, was Sie behalten möchten",
  },
  diffViewer: {
    empty: "Keine Änderungen an der Anzeige",
  },
  serviceUrl: {
    title: "Link öffnen",
    message: "{{url}} öffnen?",
    inPaseo: "In Amble",
    externalBrowser: "Externer Browser",
    dontAskAgain: "Fragen Sie nicht noch einmal",
  },
  downloads: {
    requestTokenFailed: "Download-Token konnte nicht angefordert werden.",
    hostUnavailable: "Der Download-Host ist nicht verfügbar.",
    cancelled: "Der Download wurde abgebrochen.",
    failed: "Datei konnte nicht heruntergeladen werden.",
    httpFailed:
      "Der Computer konnte die Datei nicht senden (HTTP {{status}}). Versuchen Sie den Download erneut. (FILE_DOWNLOAD_HTTP_FAILED)",
    shareFile: "Datei teilen",
    shareFileNamed: "Teilen {{fileName}}",
    saveOrShare: "Speichern oder teilen",
    readyToShare: "Bereit zum Speichern oder Teilen",
    shareFailed:
      "Die Datei konnte nicht geteilt werden. Versuchen Sie es erneut oder laden Sie es erneut herunter. (DOWNLOAD_SHARE_FAILED)",
    open: "Öffnen",
    showInFolder: "Im Ordner anzeigen",
    openFailed:
      "Die gespeicherte Datei konnte nicht geöffnet werden. Versuchen Sie es erneut oder zeigen Sie es in seinem Ordner an. (DOWNLOAD_OPEN_FAILED)",
    revealFailed:
      "Die gespeicherte Datei konnte nicht angezeigt werden. Versuchen Sie es erneut. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Relay-Downloads sind noch nicht eingerichtet",
    relayWarningMessage:
      "Stellen Sie eine direkte Verbindung zu diesem Computer her und versuchen Sie dann erneut, den Download durchzuführen. Es wurde keine Datei heruntergeladen.",
    directRequired:
      "Stellen Sie eine direkte Verbindung zu diesem Computer her und versuchen Sie dann erneut, den Download durchzuführen. Relay-Downloads sind noch nicht verfügbar. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "Die Computerverbindung hat sich geändert. Versuchen Sie den Download erneut. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "Dieses Gerät kann das Speicher- oder Freigabeblatt nicht öffnen. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    browserStarted: "Download an Ihren Browser gesendet",
  },
  menu: {
    backdrop: "Menühintergrund",
  },
  subagents: {
    parent: {
      backToParent: "Zurück zu den Eltern",
      backTo: "Zurück zu {{label}}",
      parentAgent: "Elternagent",
      openParent: "Übergeordnetes Element öffnen",
      parent: "Elternteil",
    },
    title: "Subagenten",
    pillLabelOne: "1 Unteragent",
    pillLabelMany: "{{count}} Subagenten",
    pillLabelWorking: "{{count}} funktioniert",
    pillLabelFailed: "{{count}} fehlgeschlagen",
    pillLabelNeedsInputOne: "1 benötigt Eingaben",
    pillLabelNeedsInputMany: "{{count}} benötigt Eingabe",
    pillLabelReadyToReview: "{{count}} bereit zur Überprüfung",
    detachAction: "Trennen Sie {{label}}",
    detachTooltip: "Subagent trennen",
    archiveAction: "Archiv {{label}}",
    archiveTooltip: "Archiv-Subagent",
    archiveFinishedAction: "Archivieren Sie fertige Subagenten",
    archiveFinishedRetry: "Wiederholen ({{failed}}/{{total}})",
    pillLabelWorkingOne: "1 Subagent arbeitet",
    pillLabelCompactRunning: "{{count}} läuft",
    pillLabelCompactDone: "{{count}} erledigt",
    rowStateRunning: "In Arbeit",
    rowStateNeedsInput: "braucht Input",
    rowStateReadyToReview: "bereit zur Überprüfung",
    rowStateFailed: "fehlgeschlagen",
    modelNotReported: "Modell nicht gemeldet",
    modelNotReportedExplanation:
      "Der Anbieter hat das Modell für diesen Zug nicht gemeldet.",
    rowModelAccessibility: "Modell {{model}}",
    parentSubagentAction: "Zurück zum übergeordneten Subagenten",
    parentAgentAction: "Zurück zum Elterngespräch",
  },
  panels: {
    renderError: {
      title: "Dieses Panel kann nicht angezeigt werden",
    },
    draft: {
      newAgent: "Neuer Agent",
      creatingAgent: "Agent erstellen",
    },
    file: {
      filePanels: {
        pickerTitleExtension: "Öffnen Sie .{{extension}}-Dateien mit",
        pickerTitleFilename: "Öffnen Sie {{filename}} mit",
        dontAskAgain: "Frag mich nicht noch einmal",
        use: "Verwenden",
        openWith: "Öffnen Sie mit…",
        alwaysUseExtension: "Immer verwenden für .{{extension}}",
        alwaysUseFilename: "Immer verwenden für {{filename}}",
        option: "{{title}} – {{owner}}",
        builtin: {
          owner: "Amble",
          markdown: "Markdown",
          html: "HTML",
          image: "Bild",
          source: "Quelle",
          pdf: "PDF",
          office: "Office-Dokument",
          apple: "Apple-Dokument",
          spreadsheet: "Kalkulationstabelle",
          ebook: "E-Book",
          archive: "Archivieren",
        },
      },
      directoryMissing: "Arbeitsbereichsverzeichnis nicht gefunden.",
      loading: "Datei wird geladen...",
      noPreview: "Keine Vorschau verfügbar",
      binaryPreviewUnavailable: "Binärvorschau nicht verfügbar",
      tooLargeToDisplay: "Diese Datei ist zu groß zum Anzeigen",
      documentUnsupported:
        "{{type}} Dateien können auf diesem Gerät nicht angezeigt werden",
      failedToLoad: "Datei konnte nicht geladen werden",
      notFound: "Datei nicht gefunden",
      failedToLoadPreview: "Dateivorschau konnte nicht geladen werden",
      editor: {
        preview: "Vorschau",
        source: "Quelle",
        fileSize: "Dateigröße {{size}}",
        lines: "{{count}} Zeilen",
        editorStatus: "Editorstatus {{status}}",
        unsavedChanges: "Nicht gespeicherte Änderungen",
        saving: "Sparen...",
        saveFailed: "Speichern fehlgeschlagen",
        changedOnDisk: "Auf der Festplatte geändert",
        vimMode: "Vim-Modus {{mode}}",
        cursor: "Zeile {{line}}, Spalte {{column}}",
        deletedTitle: "Datei auf der Festplatte gelöscht",
        preservedDescription: "Die geöffnete Kopie bleibt erhalten.",
        conflictDescription:
          "Der lokale Puffer blieb erhalten. Wählen Sie aus, welche Version Sie behalten möchten.",
        overwrite: "Überschreiben",
        reload: "Neu laden",
        reloadTitle: "Von der Festplatte neu laden?",
        reloadMessage: "Ihre lokalen Änderungen gehen verloren.",
        saved: "Gespeichert",
        checkFailedTitle:
          "Die Datei auf der Festplatte konnte nicht überprüft werden",
        compareVersions: "Versionen vergleichen",
        hideComparison: "Vergleich ausblenden",
        versionOriginal: "Original (zuletzt geladen)",
        versionOnComputer: "Auf diesem Computer",
        versionYourDraft: "Ihr nicht gespeicherter Entwurf",
      },
      videoLocalOnly:
        "Die Videowiedergabe ist über Remoteverbindungen nicht verfügbar. Öffnen Sie es auf dem Host oder stellen Sie eine Verbindung über LAN her.",
      pdf: {
        download: "Herunterladen",
        options: "Optionen",
        continuous: "Kontinuierliches Scrollen",
        single: "Einzelne Seite",
        print: "Drucken",
        preparingPrint: "PDF wird für den Druck vorbereitet…",
        printFailed:
          "Dieses PDF konnte nicht gedruckt werden. Laden Sie es herunter und drucken Sie es in einer PDF-App aus.",
        zoom: "Zoom",
        title: "PDF-Reader",
        previous: "Vorherige Seite",
        next: "Nächste Seite",
        page: "Seite",
        zoomIn: "Vergrößern",
        zoomOut: "Herauszoomen",
        fit: "Breite anpassen",
        failed:
          "Dieses PDF konnte nicht angezeigt werden. Laden Sie es herunter und öffnen Sie es in einer PDF-App.",
        password: "PDF-Passwort",
        unlock: "PDF öffnen",
        wrongPassword: "Falsches Passwort. Versuchen Sie es erneut.",
        unavailable:
          "Dieser Computer hat den PDF-Inhalt nicht gesendet. Laden Sie die Datei herunter oder aktualisieren Sie Amble auf diesem Computer.",
      },
      videoPlayerLabel: "Videoplayer für {{filename}}",
    },
    files: {
      label: "Dateien",
      subtitle: "Arbeitsbereichsdateien",
      tooltip: "Durchsuchen Sie Arbeitsbereichsdateien",
      chooseFile: "Wählen Sie eine Datei",
    },
    pullRequest: {
      label: "Pull-Anfrage",
      subtitle: "Details zur Pull-Anfrage",
      emptyTitle: "Noch keine Pull-Anfrage",
      emptyDescription:
        "Erstellen Sie eine Pull-Anfrage für diesen Checkout, um die Details hier anzuzeigen.",
    },
    diff: {
      changesLabel: "Änderungen",
      diffLabel: "Diff",
      changesSubtitle: "Arbeitsbaumdifferenz",
      commitSubtitle: "Commit-Diff",
      uncommittedSubtitle: "Nicht festgeschriebene Änderungen",
      baseSubtitle: "Im Vergleich zu {{baseRef}}",
      directoryMissing: "Arbeitsbereichsverzeichnis nicht gefunden.",
      empty: "Keine Änderungen",
      loadError: "Diff konnte nicht geladen werden",
      capabilityMissing:
        "Aktualisieren Sie den Host, um Commit-Unterschiede anzuzeigen.",
    },
    repository: {
      currentRepository: "Aktuelles Repository",
      repositoryViews: "Repository-Ansichten",
      fetchRemote: "Holen Sie sich {{remote}}",
      openRepositoryIn: "Öffnen Sie das Repository in {{target}}",
      openIn: "Öffnen in {{target}}",
      noLocalChanges: "Keine lokalen Änderungen",
      selectChangedFile: "Wählen Sie eine geänderte Datei aus",
      cleanWorktreeHint:
        "In diesem Arbeitsbaum gibt es keine nicht festgeschriebenen Änderungen. Wählen Sie, was als Nächstes zu tun ist.",
      reviewFilesHint:
        "Wählen Sie links eine Datei aus, um deren funktionierende und bereitgestellte Änderungen zu überprüfen.",
      reviewBranch: "Überprüfen Sie diesen Zweig",
      viewRepositoryFiles: "Sehen Sie sich die Dateien in Ihrem Repository an",
      openRepositoryOnGitHub: "Öffnen Sie die Repository-Seite unter GitHub",
      viewOnGitHub: "Anzeigen auf GitHub",
      gitToolsLabel: "Git Werkzeuge",
      gitTools: {
        "500": "/500",
        desktopFilter: "Filter",
        desktopFilterLabel: "Geänderte Dateien filtern",
        desktopFilesCount: "{{count}} Dateien geändert",
        desktopFilterEmpty: "Keine Dateien entsprechen diesem Filter.",
        desktopSummary: "Zusammenfassung (erforderlich)",
        desktopCommitOptions: "Commit-Optionen",
        desktopCommitBranch: "Verpflichten Sie sich zu {{branch}}",
        desktopNoChanges: "Keine lokalen Änderungen",
        metadataScanLimit:
          "Git Metadaten sind zu groß, um sicher gescannt zu werden. Führen Sie auf dem ausgewählten Computer `git maintenance run` in diesem Repository aus (oder verschieben Sie große Werkzeugdaten aus dem .git-Ordner) und versuchen Sie es dann erneut.",
        maintenanceOptimize: "Repository optimieren",
        maintenanceOrTerminal:
          "Oder führen Sie dies in einem Terminal auf dem ausgewählten Computer aus:",
        maintenanceCopyCommand: "Befehl kopieren",
        maintenanceReviewTitle: "Dieses Repository optimieren?",
        maintenanceReviewBody:
          "Zweige, Tags, Stashes, Verlaufs- und Arbeitsbaumdateien werden nicht gelöscht. Sie können es jederzeit stoppen.",
        maintenanceConfirm: "Führen Sie die Wartung durch",
        maintenanceNotNow: "Nicht jetzt",
        maintenancePlanning: "Das Repository wird überprüft…",
        maintenanceRunning: "Optimierung… Schritt {{current}} von {{total}}",
        maintenanceStop: "Stoppen",
        maintenanceDone:
          "Optimiert. Einträge {{before}} → {{after}}. Neuladen…",
        maintenanceFailed:
          "Die Wartung wurde nicht abgeschlossen. Es wurde nichts gelöscht. Versuchen Sie es erneut oder führen Sie den Befehl in einem Terminal aus.",
        maintenanceCancelled:
          "Die Wartung wurde gestoppt. Es wurde nichts gelöscht.",
        maintenanceUnavailable:
          "Optimize ist für dieses Repository oder diesen Computer nicht verfügbar.",
        maintenancePruneNote:
          "git worktree prune entfernt die Registrierung verknüpfter Arbeitsbäume, deren Ordner fehlt. Es werden keine Arbeitsbaumdateien gelöscht und die Zweige bleiben erhalten.",
        maintenancePruneCount:
          "Verknüpfte Arbeitsbäume mit fehlendem Ordner: {{count}}. git worktree prune entfernt nur ihre Registrierung; Es werden keine Arbeitsbaumdateien gelöscht und die Zweige bleiben erhalten.",
        maintenanceSkippedNote:
          "Ein Schritt, der für dieses Repository nicht zutraf, wurde übersprungen.",
        localProtectionProtectedReason:
          "Dieser lokale Zweig ist geschützt. Bitten Sie jemanden mit Vollzugriff, den Schutz zu überprüfen, bevor Sie es löschen oder umbenennen.",
        localProtectionUnknownReason:
          "Dieser lokale Zweig benötigt vor dem Löschen oder Umbenennen eine ausdrückliche ungeschützte Entscheidung von jemandem mit Vollzugriff.",
        localProtectionStale:
          "Der lokale Zweigschutz wurde geändert. Überprüfen Sie es noch einmal, bevor Sie eine weitere Änderung vornehmen.",
        localProtectionUnavailable:
          "Der lokale Zweigschutz ist nicht verfügbar. Überprüfen Sie den ausgewählten Computer und das Projekt und überprüfen Sie es dann erneut.",
        localProtectionOwner:
          "Nur Personen mit Vollzugriff können den lokalen Zweigstellenschutz verwalten.",
        localProtectionUnknownResult:
          "Das Ergebnis der Schutzänderung ist unbekannt. Überprüfen Sie vor einer weiteren Änderung den lokalen Schutz.",
        localProtectionBranchUnknownResult:
          "Das Ergebnis der Zweigänderung ist unbekannt. Aktualisieren und überprüfen Sie lokale Zweige vor einer weiteren Änderung.",
        localProtectionTitle: "Schutz lokaler Zweigstellen",
        localProtectionHelp:
          "Vollzugriffsentscheidungen gelten für das lokale Löschen und Umbenennen in diesem Projekt. Der Fernschutz wird separat verwaltet.",
        localProtectionRef: "Vollständige lokale Filialreferenz",
        localProtectionInspect: "Überprüfen Sie den örtlichen Schutz",
        localProtectionRetry:
          "Überprüfen Sie den lokalen Schutz erneut, bevor Sie eine weitere Änderung vornehmen.",
        localProtectionSave: "Speichern Sie den lokalen Zweigschutz",
        localProtectionEffect:
          "Markieren Sie {{ref}} im Projekt {{project}} als {{status}}. Geschützte oder unbekannte Entscheidungen blockieren das lokale Löschen und Umbenennen, einschließlich der Umbenennung auf diesen Namen.",
        remoteCleanupTitle: "Zusammengeführte Remote-Zweigbereinigung",
        remoteCleanupDelete:
          "Bereinigen Sie den zusammengeführten Remote-Zweig",
        remoteCleanupHelp:
          "Wählen Sie einen Zweig und eine Basis auf derselben Fernbedienung aus. Die Bereinigung erfordert eine explizite ungeschützte Entscheidung und lokal verfügbare Commits, die beweisen, dass der Zweig mit dieser Basis zusammengeführt wurde.",
        remoteCleanupBase: "Vollständige Referenz für den Remote-Basiszweig",
        remoteCleanupExample: "Zum Beispiel refs/heads/main",
        remoteCleanupInspect:
          "Untersuchen Sie den zusammengeführten Remote-Zweig",
        remoteCleanupReview: "Überprüfen Sie die Bereinigung von Remotezweigen",
        remoteCleanupRetry:
          "Überprüfen Sie den Zweig und die Basis erneut, bevor Sie eine weitere Reinigung durchführen.",
        remoteCleanupEffect:
          "Löschen Sie {{ref}} ({{oid}}), zusammengeführt in {{baseRef}} ({{baseOid}}), von Remote {{remote}}, Ziel {{destination}}, unter ungeschützter Richtlinie {{revision}}. Der Basiszweig, lokale Zweige und Dateien bleiben erhalten.",
        remoteCleanupReady:
          "Dieser Zweig wird mit der ausgewählten Remote-Basis zusammengeführt.",
        remoteCleanupNotMerged:
          "Dieser Zweig wurde nachweislich nicht mit der ausgewählten Remote-Basis zusammengeführt.",
        remoteCleanupObjects:
          "Commit-Objekte sind lokal nicht verfügbar. Überprüfen Sie erneut, nachdem Sie die erforderlichen Commits über den vorhandenen Abruf-Workflow erhalten haben.",
        remoteCleanupBaseAbsent: "Der Remote-Basiszweig fehlt.",
        remoteCleanupSameBase:
          "Der Kandidatenzweig kann nicht seine eigene Basis sein.",
        remoteDeletionTitle: "Löschen von Remote-Zweigen",
        remoteDeletionDelete: "Remote-Zweig löschen",
        remoteDeletionHelp:
          "Nur ein explizit ungeschützter Zweig auf genau diesem Remote-Ziel kann gelöscht werden.",
        remoteDeletionInspect: "Überprüfen Sie die Löschung des Remote-Zweigs",
        remoteDeletionReview: "Überprüfen Sie die Löschung des Remote-Zweigs",
        remoteDeletionRetry:
          "Überprüfen Sie diesen Remote-Zweig erneut, bevor Sie ihn erneut löschen.",
        remoteDeletionAbsent: "Remote-Zweig fehlt.",
        remoteDeletionEffect:
          "Löschen Sie {{ref}} ({{oid}}) von Remote {{remote}}, Ziel {{destination}}, unter ungeschützter Richtlinie {{revision}}. Dadurch wird nur der Remote-Zweig entfernt. Lokale Zweige und Dateien bleiben erhalten.",
        remoteTagProtectionTitle: "Remote-Tag-Schutz",
        remoteTagProtectionHelp:
          "Tag-Entscheidungen gelten für dieses Remote-Ziel und die vollständige Tag-Referenz. Zweigentscheidungen gewähren keine Tag-Autorität.",
        remoteTagProtectionSave: "Speichern Sie den Remote-Tag-Schutz",
        remoteTagProtectionRetry:
          "Überprüfen Sie dieses Remote-Tag erneut, bevor Sie eine weitere Schutzänderung vornehmen.",
        remoteTagProtectionEffect:
          "Markieren Sie {{ref}} ({{oid}}) auf der Fernbedienung {{remote}}, Ziel {{destination}}, als {{status}}. Dadurch wird der Tag-Schutz nur für dieses Ziel geändert und das Remote-Tag bleibt erhalten.",
        remoteTagDeletionTitle: "Remote-Tag-Löschung",
        remoteTagDeletionDelete: "Remote-Tag löschen",
        remoteTagDeletionHelp:
          "Nur ein explizit ungeschütztes Tag auf genau diesem Remote-Ziel kann gelöscht werden.",
        remoteTagDeletionInspect: "Überprüfen Sie die Remote-Tag-Löschung",
        remoteTagDeletionReview: "Überprüfen Sie die Remote-Tag-Löschung",
        remoteTagDeletionRetry:
          "Überprüfen Sie dieses Remote-Tag erneut, bevor Sie es erneut löschen.",
        remoteTagDeletionAbsent: "Remote-Tag fehlt.",
        remoteTagDeletionEffect:
          "Löschen Sie {{ref}} ({{oid}}) von Remote {{remote}}, Ziel {{destination}}, unter ungeschützter Richtlinie {{revision}}. Dadurch wird nur das ausgewählte Remote-Tag entfernt. Lokale Tags und Dateien bleiben erhalten.",
        remoteTagDeletionAcknowledge:
          "Ich verstehe, dass dadurch das ausgewählte Remote-Tag gelöscht wird.",
        remoteProtectionTitle: "Schutz für entfernte Zweigstellen",
        remoteProtectionHelp:
          "Entscheidungen gelten für dieses Remote-Ziel und die vollständige Zweigreferenz. Lokale Zweigstellenentscheidungen gewähren keine Remote-Autorität.",
        remoteProtectionRef: "Vollständige Remote-Zweigreferenz",
        remoteProtectionExample: "Zum Beispiel refs/heads/topic",
        remoteProtectionDecision: "Schutzentscheidung",
        remoteProtectionUnknown: "Unbekannter Schutz",
        remoteProtectionProtected: "Geschützt",
        remoteProtectionUnprotected: "Ungeschützt",
        remoteProtectionObserved: "Beobachteter Schutz: {{status}}",
        remoteProtectionInspect: "Überprüfen Sie den Fernschutz",
        remoteProtectionReview: "Überprüfen Sie die Schutzänderung",
        remoteProtectionRetry:
          "Überprüfen Sie diese Fernbedienung erneut, bevor Sie eine weitere Schutzänderung vornehmen.",
        remoteProtectionSave: "Speichern Sie den Fernschutz",
        remoteProtectionEffect:
          "Markieren Sie {{ref}} ({{oid}}) auf der Fernbedienung {{remote}}, Ziel {{destination}}, als {{status}}. Dadurch wird der Schutz nur für dieses Ziel geändert und der Remote-Zweig bleibt erhalten.",
        tagPublishTitle: "Tag veröffentlichen",
        tagPublishHelp:
          "Überprüfen Sie die ausgewählte Fernbedienung, bevor Sie die Veröffentlichung überprüfen. Vorhandene Remote-Tags bleiben erhalten.",
        tagPublishRemote: "Remote-Name",
        tagPublishRef: "Vollständige Tag-Referenz",
        tagPublishExample: "Beispiel: refs/tags/v1.0.0",
        tagPublishInspect: "Überprüfen Sie das Remote-Tag",
        tagPublishReview: "Rezensionspublikation",
        tagPublishScope: "Remote-Tag-Veröffentlichung",
        tagPublishRetry:
          "Überprüfen Sie es erneut, bevor Sie einen weiteren Veröffentlichungsversuch unternehmen.",
        tagPublishEffect:
          "Veröffentlichen Sie {{ref}} ({{oid}}) auf Remote {{remote}}. Dadurch wird die Fernbedienung kontaktiert und dort dieses Tag erstellt.",
        readHistory: "Geschichte lesen",
        showBlame: "Zeigen Sie Schuld",
        compareChanges: "Vergleichen Sie Änderungen",
        baseReference: "Basisreferenz",
        headReference: "Kopfreferenz",
        optionalReference: "Referenz (optional)",
        filePath: "Dateipfad",
        optionalFilePath: "Dateipfad (optional)",
        firstLine: "Erste Zeile",
        lineCountBound: "Zeilenanzahl (bis zu 200)",
        followFileRenames: "Folgen Sie den Dateiumbenennungen",
        followRenames: "Umbenennungen folgen",
        followingRenames: "Nachfolgende Umbenennungen",
        renamesNotFollowed: "Umbenennungen werden nicht befolgt",
        compareReadOnlyExplanation:
          "Vergleichen Sie Änderungen vom gemeinsamen Vorfahren zu Head. Dadurch wird das Repository gelesen, ohne Ihren Zweig oder Ihre Dateien zu ändern.",
        readConnectRequired:
          "Stellen Sie eine Verbindung zu einem unterstützenden Computer mit Zugriff auf diesen Arbeitsbereich her, um Repository-Details zu lesen.",
        readOffline: "Offline. Zeigt zuvor geladene Repository-Details an.",
        readDenied:
          "Diese Repository-Details sind mit Ihrem Zugriff nicht verfügbar.",
        readUnsupported:
          "Dieser Computer unterstützt diese Repository-Details nicht.",
        readFailed: "Repository-Details konnten nicht geladen werden.",
        readLoading: "Repository-Details werden geladen…",
        rootComparison: "Verglichen mit einem leeren Baum",
        firstParentComparison:
          "Im Vergleich zu Elternteil 1 (erster Elternteil)",
        selectedParentComparison:
          "Im Vergleich zum Mutterunternehmen {{parent}}",
        compareParent: "Vergleichen Sie mit den Eltern",
        chooseParent: "Wählen Sie Eltern",
        binary: "Binär",
        historyOfFile: "Verlauf dieser Datei",
        blameAtCommit: "Schuld an diesem Commit",
        noCommitComparisonChanges:
          "In diesem Vergleich wurden keine Dateiänderungen vorgenommen.",
        backToBranches: "‹ Filialen",
        mergeBaseComparison:
          "Änderungen am {{head}} seit der Zusammenführungsbasis {{base}}",
        showingChangedFiles: "Es werden {{count}} geänderte Dateien angezeigt",
        noComparisonChanges:
          "Für diesen Vergleich wurden keine Änderungen zurückgegeben.",
        continueOlderResults: "Weiter zu älteren Ergebnissen",
        loadMore: "Mehr laden",
        noMoreResults: "Es wurden keine weiteren Ergebnisse zurückgegeben.",
        retainedWindowFull:
          "Dieses beibehaltene Fenster ist voll. Fahren Sie explizit mit den nächsten Ergebnissen fort; Ihr ausgewähltes Werk bleibt ausgewählt.",
        perPathComparison:
          "Vergleich pro Pfad; Ein kombinierter Umbenennungspatch wird nicht angezeigt.",
        structuredDiffUnavailable:
          "Der strukturierte Diff dieser Datei ist auf diesem Computer nicht verfügbar.",
        backToCommit: "Zurück zum Commit",
        backToBlame: "Zurück zur Schuld",
        blameProvenance: "Schuld · {{path}} @ {{oid}}",
        noLinesInRange: "Keine Zeilen in diesem Bereich.",
        previousLines: "Vorherige Zeilen",
        loadNextLines: "Nächste Zeilen laden",
        searchLoadedCommits: "Durchsuchen Sie geladene Commits",
        searchHistory: "Suchverlauf",
        clearSearch: "Suche löschen",
        showingLoadedCommits:
          "Es werden {{count}} Commits angezeigt. Die Suche deckt nur geladene Commits ab.",
        noMatchingLoadedCommits: "Keine passenden geladenen Commits.",
        continueOlderCommits: "Fahren Sie mit älteren Commits fort",
        nativeDetailsUpdateRequired:
          "Dieser Computer benötigt ein Update, um native Commit-Details anzuzeigen.",
        compareWithCurrentBranch: "Vergleichen Sie mit der aktuellen Branche…",
        followNeedsPath:
          "Wählen Sie einen Dateipfad, bevor Sie Umbenennungen durchführen.",
        invalidBlameRange:
          "Geben Sie einen Pfad und einen ganzzahligen Zeilenbereich von bis zu 200 Zeilen ein.",
        invalidCompareRefs: "Geben Sie zwei gültige Git Referenzen ein.",
        invalidHistoryRefPath:
          "Geben Sie eine gültige Git-Referenz und einen Repository-relativen Pfad ein.",
        continueHistoryWindow:
          "Fahren Sie mit dem nächsten Fenster mit gespeichertem Verlauf fort.",
        continueComparisonWindow:
          "Fahren Sie mit dem nächsten beibehaltenen Vergleichsfenster fort.",
        selectLines: "Wählen Sie Zeilen aus",
        lineSelectionLimit:
          "Wählen Sie maximal 1.000 geänderte Zeilen pro Vorgang aus.",
        selectedPatchTooLarge:
          "Diese Auswahl ist zu groß, um sie anzuwenden. Wählen Sie weniger geänderte Zeilen aus.",
        finishSelecting: "Beenden Sie die Auswahl",
        selectChangedLine: "Wählen Sie {{kind}} Zeile {{line}}",
        stageSelectedLines: "Ausgewählte Zeilen in Szene setzen",
        unstageSelectedLines:
          "Heben Sie die Bereitstellung ausgewählter Zeilen auf",
        discardFile: "Datei verwerfen…",
        discardSelectedLinesLabel: "Ausgewählte Zeilen verwerfen…",
        discardSelectedLines: "Ausgewählte Zeilen verwerfen",
        discardWorkingFileChanges: "Änderungen an der Arbeitsdatei verwerfen",
        deleteUntrackedFile: "Nicht verfolgte Datei löschen",
        permanentDeleteUntrackedFile:
          "Löschen Sie die nicht verfolgte Datei {{path}} dauerhaft. Git hat keine gespeicherte Version zum Wiederherstellen. Es werden keine Verzeichnisse rekursiv entfernt.",
        restoreWorkingFromIndex:
          "Stellen Sie {{path}} aus dem aktuellen Index wieder her. Gestaffelte Änderungen bleiben erhalten; Nicht festgeschriebene Arbeitsänderungen in dieser Datei gehen verloren.",
        untrackedDeleteAcknowledgement:
          "Ich verstehe, dass diese nicht verfolgte Datei dauerhaft gelöscht wird und nicht von Git wiederhergestellt werden kann.",
        untrackedLinesAcknowledgement:
          "Ich verstehe, dass der ausgewählte Text in dieser nicht verfolgten Datei dauerhaft entfernt wird und nicht von Git wiederhergestellt werden kann.",
        discardSelectedLinesMessage:
          "Datei: {{path}}. Ausgewählte Zeilen: {{count}}. Verwerfen Sie diese Arbeitsänderungen. Nicht ausgewählter Arbeitstext und bereitgestellte Änderungen bleiben erhalten. Dies kann hier nicht rückgängig gemacht werden.",
        selectedLinesCount: "Ausgewählte Zeilen: {{count}}",
        selectChangedLinesHint:
          "Wählen Sie geänderte Zeilen aus, um eine Aktion auszuwählen. Kontextzeilen sind schreibgeschützt.",
        clearLineSelection: "Klare Auswahl",
        conflictDiscardUnavailable:
          "„Verwerfen“ ist für in Konflikt stehende Dateien nicht verfügbar.",
        lineSelectionUnavailable:
          "Die Zeilenauswahl ist für diesen Unterschied nicht verfügbar. Verwenden Sie die unterstützten Datei- oder Hunk-Aktionen.",
        nativeOperationUnsupported:
          "Amble dieses Computers unterstützt diesen Git-Vorgang nicht. Aktualisieren Sie es und aktualisieren Sie es.",
        staleDiffRecovery:
          "Dieser Unterschied hat sich geändert. Aktualisieren und überprüfen Sie es, bevor Sie erneut Zeilen auswählen.",
        invalidLineRecovery:
          "Die ausgewählten Zeilen stimmen nicht mehr mit diesem Unterschied überein. Aktualisieren Sie sie und wählen Sie sie erneut aus.",
        unsupportedLineRecovery:
          "Zeilenoperationen sind für diesen Unterschied nicht verfügbar. Verwenden Sie eine unterstützte Aktion auf Dateiebene.",
        unmergedPathRecovery:
          "Zeilenauswahl und Verwerfen sind für in Konflikt stehende Dateien nicht verfügbar. Öffnen Sie die Datei, um das Problem zu beheben.",
        destructiveConfirmationRequired:
          "Überprüfen und bestätigen Sie diesen destruktiven Vorgang, bevor Sie es erneut versuchen.",
        branchActionsAccessibility: "Aktionen für Zweig {{name}}",
        stashActionsAccessibility: "Aktionen für Stash {{index}}",
        remoteActionsAccessibility: "Aktionen für Remote {{name}}",
        operationMerge: "Verschmelzen",
        operationRebase: "Rebase",
        operationCherryPick: "Rosinenpickerei",
        operationRevert: "Zurücksetzen",
        networkOwnerRequired:
          "Nur Personen mit Vollzugriff können Remotes verwalten oder mit nativen Git-Tools abrufen.",
        accessDenied:
          "Der Zugriff auf dieses Repository wurde verweigert. Überprüfen Sie den Projektzugriff des ausgewählten Computers.",
        repositoryChangedRetry:
          "Das Repository hat sich geändert. Aktualisieren und überprüfen Sie den aktuellen Status, bevor Sie es erneut versuchen.",
        repositoryReadChanged:
          "Das Repository hat sich während des Lesevorgangs geändert. Aktualisieren Sie, um einen konsistenten Snapshot zu laden.",
        workspaceChangedRetry:
          "Dieser Arbeitsbereich hat sich geändert. Aktualisieren und überprüfen Sie den ausgewählten Arbeitsbereich, bevor Sie es erneut versuchen.",
        cleanTreeRequired:
          "Übernehmen oder speichern Sie nicht abgeschlossene Änderungen, bevor Sie diesen Vorgang starten.",
        unresolvedConflictsRecovery:
          "Lösen und inszenieren Sie jeden Konflikt, bevor Sie fortfahren.",
        continueRequired:
          "Verwenden Sie Continue für den aktuellen Git-Vorgang, anstatt einen gewöhnlichen Commit zu erstellen.",
        repositoryOutputLimit:
          "Die Repository-Ausgabe ist für diese Ansicht zu groß. Verwenden Sie eine kleinere Dateiauswahl oder die vorhandene Änderungsansicht.",
        noMatchingOperation:
          "Der Vorgang Git wurde geändert oder ist bereits abgeschlossen. Aktualisieren Sie, bevor Sie fortfahren.",
        repositoryRootRequired:
          "Dieser Arbeitsbereich muss das genehmigte Repository-Stammverzeichnis verwenden, um native Git-Tools auszuführen.",
        hostUpdateRequired:
          "Der Amble dieses Computers benötigt ein Update, um native Git-Tools verwenden zu können.",
        mainlineRequired:
          "Wählen Sie eine übergeordnete Hauptlinie aus, bevor Sie diesen Zusammenführungs-Commit wiederholen.",
        invalidMainline:
          "Wählen Sie eines der tatsächlichen übergeordneten Elemente dieses Merge-Commits aus.",
        fileAccessDenied:
          "Diese Datei kann mit dem aktuellen Zugriff dieses Projekts nicht angezeigt oder bereitgestellt werden. Wählen Sie eine andere Datei oder überprüfen Sie den Projektzugriff des Computers.",
        commitStagedFiles: "Übertragen Sie {{count}} bereitgestellte Dateien",
        discardFilesAndReset:
          "{{count}} geänderte Dateien verwerfen und zurücksetzen",
        amendCommitWarning:
          "Die Änderung ersetzt {{sha}} „{{subject}}“. Wenn es bereits gepusht wurde, kann es sein, dass andere es haben und Sie müssen das Pushen erzwingen, was hier nicht verfügbar ist.",
        replaceCommitConfirmation:
          "Ersetzen Sie {{sha}} durch den bereitgestellten Inhalt und diese Nachricht. Wenn bereits geteilt, haben andere Personen möglicherweise noch das vorherige Commit.",
        operationInProgress: "{{operation}} in Bearbeitung",
        operationConflictCount: "{{operation}} · {{count}} Konflikte",
        continueOperation: "Weiter {{operation}}",
        abortOperation: "Abbrechen {{operation}}",
        stagedFilesCount: "Inszeniert ({{count}})",
        workingFilesCount: "Änderungen ({{count}})",
        conflictFilesCount: "Konflikte ({{count}})",
        remoteBranchesCount: "Remote-Zweige ({{count}})",
        uncommittedChangesCount:
          "Sie haben {{count}} nicht festgeschriebene Änderungen.",
        applyStashConfirmation:
          "Wenden Sie stash@{ {{index}} } an und entfernen Sie den Eintrag nach erfolgreicher Anwendung. Konflikte erfordern möglicherweise Ihren Beitrag.",
        removeStashConfirmation:
          "Stash@{ {{index}} } ({{subject}}) entfernen. Gespeicherte Änderungen können dauerhaft verloren gehen.",
        optional: "(optional)",
        inProgress: "Läuft",
        aRepositoryOperationIsRunning:
          "Ein Repository-Vorgang wird ausgeführt.",
        abort: "Abbrechen",
        acknowledgeDestructiveOperation: "Zerstörerischen Betrieb quittieren",
        addDescription: "Beschreibung hinzufügen",
        addRemote: "Fernbedienung hinzufügen",
        added: "Hinzugefügt",
        amendLastCommit: "Letztes Commit ändern",
        amendingReplaces: "Änderung ersetzt",
        annotation: "Anmerkung",
        apply: "Anwenden",
        applyThisCommitAsANewCommit:
          "Wenden Sie diesen Commit als neuen Commit auf den aktuellen Zweig an. Konflikte erfordern möglicherweise Ihren Beitrag.",
        branches: "Zweige",
        cancel: "Abbrechen",
        cancelTheCurrentGitOperationAndRestore:
          "Brechen Sie den aktuellen Git-Vorgang ab und stellen Sie den Ausgangszustand wieder her. Nicht übernommene Änderungen, die während des Vorgangs vorgenommen wurden, gehen möglicherweise verloren.",
        changed: "Geändert",
        changes: "Änderungen",
        changes2: "Änderungen (",
        cherryPickCommit: "Rosinenpick-Commit",
        cherryPick: "Rosinenpick…",
        commitSha: "Commit SHA",
        commitActions: "Commit-Aktionen",
        commitOrBranch: "Festschreiben oder Verzweigen",
        conflict: "Konflikt",
        conflicts: "Konflikte (",
        conflictsNeedYourInputResolveTheFiles:
          "Konflikte brauchen Ihren Input. Lösen Sie die Dateien auf, stellen Sie sie bereit und fahren Sie dann fort oder brechen Sie den Vorgang ab.",
        connectAndRefreshTheRepositoryBeforeContinuing:
          "Verbinden Sie das Repository und aktualisieren Sie es, bevor Sie fortfahren.",
        connectToAComputerThatSupportsNative:
          "Stellen Sie eine Verbindung zu einem Computer her, der native Git-Tools unterstützt.",
        connectToLoadRepositoryData:
          "Stellen Sie eine Verbindung her, um Repository-Daten zu laden.",
        continue: "Weiter",
        copied: "Kopiert",
        createABranchAtThisReflogCommit:
          "Erstellen Sie bei diesem Reflog-Commit einen Zweig, ohne den aktuellen Zweig oder die Arbeitsdateien zurückzusetzen.",
        createANewCommitThatReversesThe:
          "Erstellen Sie einen neuen Commit, der den ausgewählten Commit rückgängig macht. Merge-Commits, die eine Hauptzeile erfordern, werden hier nicht unterstützt.",
        createBranch: "Zweig erstellen",
        createBranchFromHere: "Von hier aus Zweig erstellen…",
        createBranchHere: "Hier Zweig erstellen…",
        createRecoveryBranch: "Erstellen Sie einen Wiederherstellungszweig",
        createTag: "Tag erstellen",
        createTagHere: "Hier Tag erstellen…",
        current: "Aktuell ·",
        deleteBranch: "Zweig löschen",
        deleteTag: "Tag löschen",
        deleteTheLocalBranchReferenceCommitsMay:
          "Löschen Sie den lokalen Zweigverweis. Commits können nicht mehr erreichbar sein. Der aktuelle Zweig und die von einem Arbeitsbaum verwendeten Zweige können nicht gelöscht werden.",
        deleted: "Gelöscht",
        delete: "Löschen …",
        description: "Beschreibung",
        downloadRemoteHistoryWithoutMergingLeaveRemote:
          "Laden Sie den Remote-Verlauf herunter, ohne ihn zusammenzuführen. Lassen Sie „Remote“ leer, um die Standard-Remote des Hosts zu verwenden. Prune entfernt veraltete Remote-Tracking-Referenzen.",
        dropStash: "Lass den Vorrat fallen",
        drop: "Fallen…",
        editUrl: "Bearbeiten URL…",
        enterACommitSummary: "Geben Sie eine Commit-Zusammenfassung ein.",
        enterValidValuesForEachRequiredField:
          "Geben Sie für jedes erforderliche Feld gültige Werte ein. Namen und Referenzen dürfen keine Leerzeichen oder Git Sonderzeichen enthalten; Remote-URLs müssen anmeldeinformationsfreie HTTPS oder SSH verwenden.",
        fetch: "Bringen",
        fetchRemote: "Fernbedienung abrufen",
        fetch2: "Bringen:",
        fetch3: "Bringen…",
        findACommitYouLostAndPut:
          "Suchen Sie einen Commit, den Sie verloren haben, und fügen Sie einen Zweig darauf ein. Dadurch werden Ihr aktueller Zweig oder Ihre Dateien nicht geändert. Der Host gibt bis zu 100 lokale Reflog-Einträge zurück.",
        finishOrAbortTheCurrentGitOperation:
          "Beenden oder brechen Sie zuerst den aktuellen Git-Vorgang ab.",
        forceDeleteUnmergedBranch:
          "Erzwingen Sie das Löschen eines nicht zusammengeführten Zweigs",
        gitToolsDiffFailedThisDiffCould:
          "GIT_TOOLS_DIFF_FAILED: Dieses Diff konnte nicht geladen werden. Aktualisieren Sie die Datei und wählen Sie sie erneut aus.",
        gitToolsOperationFailedTheOperationFailed:
          "GIT_TOOLS_OPERATION_FAILED: Der Vorgang ist fehlgeschlagen oder sein Ergebnis ist unbekannt. Aktualisieren und überprüfen Sie das Repository, bevor Sie es erneut versuchen.",
        gitToolsReadFailedRepositoryDataCould:
          "GIT_TOOLS_READ_FAILED: Repository-Daten konnten nicht aktualisiert werden. Versuchen Sie es erneut, wenn die Verbindung hergestellt ist.",
        gitActionsCommitStagesEverythingAndWrites:
          "Git Aktionen ▸ Commit inszeniert alles und schreibt eine Nachricht für Sie.",
        stagingFiles: "{{count}} Dateien bereitstellen…",
        unstagingFiles: "{{count}} Dateien werden entladen…",
        filesStaged: "Bereitgestellte {{count}}-Dateien.",
        filesUnstaged: "Nicht bereitgestellte {{count}} Dateien.",
        partialFilesProcessed:
          "Es wurden nur {{completed}} von {{total}} Dateien verarbeitet. Aktualisieren und überprüfen Sie den Index, bevor Sie es erneut versuchen.",
        refreshBeforeCommit:
          "Aktualisieren Sie die Repository-Daten vor dem Festschreiben.",
        mainlineParent: "Übergeordnete Hauptlinie (nur Merge-Commits)",
        mergeRevertCaution:
          "Erstellen Sie einen neuen Commit, der den ausgewählten Commit rückgängig macht. Wählen Sie für einen Merge-Commit das übergeordnete Element aus, dessen Verlauf erhalten bleiben soll.",
        branchInOtherWorktree:
          "Dieser Zweig wird in einem anderen Arbeitsbaum ausgecheckt.",
        gitTools: "Git Werkzeuge",
        gitToolsView: "Git Werkzeugansicht",
        httpsOrSshUrl: "HTTPS oder SSH URL",
        hideDescription: "Beschreibung ausblenden",
        hunkStagingIsNotAvailableForThis:
          "Für diese Datei ist kein Hunk-Staging verfügbar. Verwenden Sie die Stage-Datei oder die Unstage-Datei.",
        iUnderstandTheRebaseAndEditsMade:
          "Ich verstehe, dass das Rebase und die dabei vorgenommenen Änderungen aufgegeben werden",
        iUnderstandTrackedEditsWillBeOverwritten:
          "Ich verstehe, dass nachverfolgte Änderungen überschrieben werden und nicht aus dem Reflog wiederhergestellt werden können",
        iUnderstandUnmergedCommitsMayBecomeUnreachable:
          "Ich verstehe, dass nicht zusammengeführte Commits möglicherweise nicht mehr erreichbar sind",
        includeUntrackedFiles: "Schließen Sie nicht verfolgte Dateien ein",
        loadingChanges: "Änderungen werden geladen…",
        loadingDiff: "Unterschiede werden geladen…",
        local: "Lokal",
        markResolved: "Mark hat es gelöst",
        mergeIntoCurrentBranch: "In den aktuellen Zweig einbinden",
        mergeIntoCurrentBranch2: "Mit aktuellem Zweig zusammenführen…",
        messageOnlyNoStagedChangesIncluded:
          "Nur Nachricht – keine gestaffelten Änderungen enthalten.",
        modified: "Geändert",
        more: "Mehr",
        name: "Name",
        newBranch: "Neue Filiale",
        newName: "Neuer Name",
        newTag: "Neuer Tag",
        noChangesOnThisSideOfThe:
          "Keine Änderungen auf dieser Seite der Datei.",
        noLocalBranches: "Keine lokalen Filialen.",
        noReflogEntries: "Keine Reflog-Einträge.",
        noRemotesConfigured: "Keine Fernbedienungen konfiguriert.",
        noStashesStashSavesUncommittedWorkSo:
          "Keine Vorräte. Stash speichert nicht festgeschriebene Arbeit, sodass Sie Aufgaben wechseln können.",
        noTags: "Keine Tags.",
        noUncommittedChanges: "Keine nicht festgeschriebenen Änderungen.",
        offline: "Offline.",
        openToResolve: "Offen für eine Lösung",
        operationCompleted: "Vorgang abgeschlossen.",
        popStash: "Pop-Vorrat",
        pop: "Pop…",
        pruneStaleRemoteBranches: "Beschneiden Sie abgestandene Äste",
        push: "Drücken:",
        rebaseCurrentBranch: "Rebase des aktuellen Zweigs",
        rebaseCurrentBranchOntoThis:
          "Rebasieren Sie den aktuellen Zweig auf diesem ...",
        recoverCommit: "Commit wiederherstellen",
        recovery: "Erholung",
        recoveryBranch: "Wiederherstellungszweig",
        refresh: "Aktualisieren",
        refreshingRepositoryData: "Repository-Daten werden aktualisiert…",
        remote: "Fernbedienung",
        remoteBranches: "Remote-Filialen (",
        remotes: "Fernbedienungen",
        removeRemote: "Fernbedienung entfernen",
        removeThisLocalTagRemoteTagsAre:
          "Entfernen Sie dieses lokale Tag. Remote-Tags bleiben unverändert.",
        removeThisRemoteConfigurationAndItsRemote:
          "Entfernen Sie diese Remote-Konfiguration und ihre Remote-Tracking-Referenzen. Das Remote-Repository bleibt unverändert.",
        remove: "Entfernen…",
        renameBranch: "Zweig umbenennen",
        renamed: "Umbenannt",
        rename: "Umbenennen …",
        replayTheCurrentBranchOntoThisReference:
          "Spielen Sie den aktuellen Zweig auf dieser Referenz ab. Begehen Sie Identitätsänderungen. Koordinieren Sie sich, bevor Sie die gemeinsame Arbeit neu schreiben.",
        repositoryDataCouldNotBeLoadedLast:
          "Repository-Daten konnten nicht geladen werden. Die zuletzt geladenen Daten sind möglicherweise veraltet.",
        repositoryOperationsAreUnavailable:
          "Repository-Vorgänge sind nicht verfügbar.",
        resetBranch: "Zweig zurücksetzen",
        resetCurrentBranch: "Aktuellen Zweig zurücksetzen",
        resetCurrentBranchToHere: "Aktuellen Zweig hierher zurücksetzen…",
        resetMode: "Reset-Modus",
        resolveAndStageAllConflictsBeforeCommitting:
          "Lösen und inszenieren Sie alle Konflikte, bevor Sie sich verpflichten.",
        resolveFilesAndStageEveryResolutionBefore:
          "Lösen Sie Dateien auf und stellen Sie jede Lösung bereit, bevor Sie fortfahren.",
        retry: "Erneut versuchen",
        revertCommit: "Commit zurücksetzen",
        revert: "Zurücksetzen…",
        saveUrl: "Speichern URL",
        saveStash: "Speichern Sie Ihren Vorrat",
        saveTrackedStagedAndWorkingChangesAnd:
          "Speichern Sie nachverfolgte bereitgestellte und funktionierende Änderungen und entfernen Sie sie aus diesem Checkout. Nicht verfolgte Dateien bleiben erhalten, es sei denn, „Nicht verfolgte einschließen“ ist ausgewählt.",
        selectAFileToReviewItsWorking:
          "Wählen Sie eine Datei aus, um deren funktionierende oder bereitgestellte Änderungen zu überprüfen.",
        selectView: "Ansicht auswählen",
        showingLastLoadedRepositoryData:
          "Zeigt die zuletzt geladenen Repository-Daten an.",
        softMovesHeadAndKeepsStagedAnd:
          "Soft bewegt den KOPF und behält die inszenierten und funktionierenden Bearbeitungen bei. Gemischt, auch nicht inszenierte Bearbeitungen. Hard ersetzt nachverfolgte bereitgestellte und Arbeitsdateien; Diese Änderungen können dauerhaft verloren gehen.",
        someFilesMayHaveChangedRefreshAnd:
          "Einige Dateien haben sich möglicherweise geändert. Aktualisieren und überprüfen Sie den Index, bevor Sie es erneut versuchen.",
        stage: "Bühne",
        stageAll: "Alles inszenieren",
        stageAtLeastOneFileBeforeCommitting:
          "Stellen Sie mindestens eine Datei bereit, bevor Sie sie festschreiben.",
        stageFile: "Bühnendatei",
        stageHunk: "Bühnenkerl",
        staged: "Inszeniert",
        staged2: "Inszeniert (",
        startFrom: "Beginnen Sie mit",
        stashChanges: "Stash-Änderungen",
        stashes: "Versteckt",
        summary: "Zusammenfassung",
        tags: "Schlagworte",
        tagsAreLocalToThisComputerS:
          "Tags befinden sich lokal im Repository dieses Computers. Das Pushen von Tags ist hier nicht verfügbar.",
        theCommitMessageIsTooLongOr:
          "Die Commit-Nachricht ist zu lang oder enthält Nullzeichen.",
        theCurrentBranchCannotBeDeleted:
          "Der aktuelle Zweig kann nicht gelöscht werden.",
        theCurrentBranchReceivesTheSelectedHistory:
          "Der aktuelle Zweig erhält den ausgewählten Verlauf. Übertragen oder speichern Sie zunächst unvollendete Änderungen. Konflikte erfordern möglicherweise Ihren Beitrag.",
        theSummaryMustBeOneLineWithout:
          "Die Zusammenfassung muss eine Zeile ohne Nullzeichen sein.",
        thereIsNoCommitToAmend: "Es besteht keine Verpflichtung zur Änderung.",
        thisComputerSAmbleNeedsAnUpdate:
          "Der Amble dieses Computers benötigt ein Update, um native Git-Tools verwenden zu können. Verlauf, Arbeitsbäume und Pull-Anfrage bleiben verfügbar.",
        typeChanged: "Typ geändert",
        unresolvedConflicts: "Ungelöste Konflikte",
        unstage: "Unbühne",
        unstageAll: "Alles aus der Bühne bringen",
        unstageFile: "Datei aus der Bereitstellung entfernen",
        unstageHunk: "Nicht auf der Bühne stehender Adonis",
        untracked: "Nicht verfolgt",
        updateRemoteUrl: "Remote aktualisieren URL",
        working: "In Arbeit",
        youHave: "Du hast",
        conflicts2: "Konflikte",
        stash: "stash@",
        uncommittedChanges: "nicht festgeschriebene Änderungen.",
        ifAlreadyPushedOthersMayHaveIt:
          "Wenn dies bereits geschehen ist, kann es sein, dass andere es haben und Sie müssen es erzwingen, es zu drücken, was hier nicht verfügbar ist.",
        allFiles: "‹ Alle Dateien",
        replayAbortReplay: "Wiedergabe abbrechen…",
        replayAnEmptyCommitNeedsYourChoice:
          "Ein leeres Commit erfordert Ihre Wahl",
        replayApplyTheReviewedVersionToPathThrough:
          "Wenden Sie die überprüfte Version über den Dateieigentümer auf {{path}} an. Eine abwesende Seite löscht die Datei. Dadurch wird der Vorgang weder inszeniert noch fortgesetzt.",
        replayBinaryVersion: "Binäre Version",
        replayBinaryVersionsCannotBeAppliedByThis:
          "Binärversionen können von dieser Ansicht nicht angewendet werden.",
        replayChooseTheUpstreamBoundaryBeforeReviewingCommits:
          "Wählen Sie die Upstream-Grenze, bevor Sie Commits überprüfen.",
        replayCommitChanges: "Änderungen übernehmen",
        replayCommitChanges2: "Änderungen übernehmen…",
        replayCommitReplayEdits: "Wiederholungsänderungen übernehmen",
        replayConflictVersion: "Konfliktversion",
        replayDiscardSavedPlan: "Gespeicherten Plan verwerfen…",
        replayDrop: "Fallen",
        replayEdit: "Bearbeiten",
        replayEmptyTextVersion: "Leere Textversion",
        replayEnterANonblankSingleLineSummaryOf:
          "Geben Sie eine nicht leere, einzeilige Zusammenfassung mit bis zu 500 Zeichen und einen Text mit bis zu 20.000 Zeichen ein.",
        replayEnterValidGitReferencesBeforeReviewingCommits:
          "Geben Sie gültige Git Referenzen ein, bevor Sie Commits überprüfen.",
        replayEveryPreviewedCommitMustAppearExactlyOnce:
          "Jeder in der Vorschau angezeigte Commit muss genau einmal erscheinen, einschließlich gelöschter Commits.",
        replayFixup: "Reparatur",
        replayInspectState: "Zustand prüfen",
        replayInspectTheReplayStateBeforeChoosingThis:
          "Überprüfen Sie den Wiedergabestatus, bevor Sie diese Aktion auswählen.",
        replayInspectTheReplayStateToObtainFresh:
          "Überprüfen Sie den Wiedergabestatus, um neue Operationswächter zu erhalten.",
        replayKeepEmptyCommit: "Leeres Commit belassen …",
        replayMoveDown: "Nach unten",
        replayMoveUp: "Nach oben",
        replayNoReplayInProgress: "Keine Wiedergabe läuft",
        replayNothingResumesUntilYouChooseInspectThe:
          "Nichts wird fortgesetzt, bis Sie eine Auswahl treffen. Überprüfen Sie den aktuellen Status, bevor Sie fortfahren.",
        replayOnlyTheCurrentIndexIsCommittedThis:
          "Nur der aktuelle Index wird festgeschrieben. Dadurch werden keine weiteren Änderungen vorgenommen.",
        replayOntoReferenceOptional: "Zur Referenz (optional)",
        replayPausedToEditACommit: "Angehalten, um einen Commit zu bearbeiten",
        replayPick: "Wählen",
        replayPlanSavedNotStarted: "Plan gespeichert, nicht gestartet",
        replayReadyToContinue: "Bereit, weiterzumachen",
        replayReplayAbort: "Abbruch der Wiedergabe",
        replayReplayAction: "Aktion wiederholen",
        replayReplayDiscard: "Wiederholung verwerfen",
        replayReplayKeepEmpty: "Wiederholung ohne Inhalt",
        replayReplayOrderOldestAtTheTopDropped:
          "Reihenfolge der Wiedergabe: Älteste oben. Verworfene Commits bleiben sichtbar. Ein Wiederherstellungszweig behält den Starttipp.",
        replayReplaySkip: "Wiederholung überspringen",
        replayResolveReplayConflicts: "Lösen Sie Wiedergabekonflikte",
        replayReviewStart: "Überprüfung starten",
        replayReviewACompleteLinearRangePreviewDoes:
          "Überprüfen Sie einen vollständigen linearen Bereich. Die Vorschau schreibt keine Commits oder Dateien neu.",
        replayReviewCommitRewrite: "Überprüfung des Commit-Rewrites",
        replayReviewCommits: "Überprüfen Sie Commits",
        replayReviewSavedRewrite: "Überprüfen Sie die gespeicherte Neufassung",
        replayReviewTheActualSavedStepsBeforeConfirming:
          "Überprüfen Sie die tatsächlich gespeicherten Schritte, bevor Sie „Start“ bestätigen. Git Commits und Dateien bleiben bis zum Start unverändert.",
        replayReviewThisSavedReplayActionSkippingMay:
          "Sehen Sie sich diese gespeicherte Wiederholungsaktion an. Das Überspringen kann erneut pausieren; Abort stellt nur das wieder her, was der Host überprüfen kann. Der Wiederherstellungszweig bleibt erhalten.",
        replayReword: "Umformulieren",
        replayRewriteAborted: "Neuschreiben abgebrochen",
        replayRewriteCommitsOnto: "Commits umschreiben auf…",
        replayRewriteFinished: "Umschreiben abgeschlossen",
        replayRewriteCountCommits: "Schreiben Sie {{count}} Commits neu",
        replayRewritingCommits: "Commits neu schreiben…",
        replaySavePersistsThePlanOnThisComputer:
          "Durch Speichern bleibt der Plan auf diesem Computer bestehen. Git Commits und Dateien ändern sich nur, wenn Sie starten.",
        replaySavePlan: "Plan speichern",
        replaySavedPlanUnavailable: "Gespeicherter Plan nicht verfügbar",
        replaySkipCommit: "Commit überspringen…",
        replaySquash: "Quetschen",
        replaySquashAndFixupNeedAPrecedingKept:
          "Squash und Fixup erfordern einen vorangegangenen Commit und dürfen keine Bearbeitungspause überschreiten.",
        replayStageTheFileToMarkItResolved:
          "Stellen Sie die Datei bereit, um sie als gelöst zu markieren. Durch die Auswahl einer Version wird diese nicht inszeniert.",
        replayStartTheReviewedSavedPlanOnBranch:
          "Starten Sie den überprüften gespeicherten Plan am {{branch}} von {{head}}. Commit-Identitäten können sich ändern; Der Host führt einen Wiederherstellungszweig.",
        replayTheCompletePlanIsTooLargeShorten:
          "Der Gesamtplan ist zu groß. Kürzen Sie die Nachrichten vor dem Speichern.",
        replayTheLastActionMayOrMayNot:
          "Die letzte Aktion wurde möglicherweise abgeschlossen oder auch nicht",
        replayTheQualifiedReplayRuntimeIsUnavailableOn:
          "Die qualifizierte Wiedergabelaufzeit ist auf diesem Computer nicht verfügbar.",
        replayTheRecoveryBranchIsKeptWhenThe:
          "Der Wiederherstellungszweig bleibt erhalten, wenn das Neuschreiben abgeschlossen ist.",
        replayTheRepositoryChangedOutsideThisRewrite:
          "Das Repository hat sich außerhalb dieser Neufassung geändert",
        replayTheSavedPlanIsUnavailableInspectThe:
          "Der gespeicherte Plan ist nicht verfügbar. Überprüfen Sie den Wiedergabestatus.",
        replayTheStoppedCommitIsUnavailableInspectThe:
          "Der gestoppte Commit ist nicht verfügbar. Überprüfen Sie den Wiedergabestatus.",
        replayThisComputerDoesNotSupportSavedReplay:
          "Dieser Computer unterstützt keine gespeicherten Wiedergabepläne.",
        replayThisRewriteWasInterrupted:
          "Dieses Umschreiben wurde unterbrochen",
        replayThisSideDeletesTheFile: "Diese Seite löscht die Datei.",
        replayThisVersionIsUnavailable: "Diese Version ist nicht verfügbar.",
        replayUpstreamBoundary: "Stromaufwärts gelegene Grenze",
        replayUseLabelVersion: "Verwenden Sie die Version {{label}}.",
        replayStartAcknowledgement:
          "Mir ist bewusst, dass Commit-Identitäten oder -Bearbeitungen geändert oder aufgegeben werden können.",
        replayStepsRemain: "Es verbleiben noch {{count}} Schritte",
        replayPlanSummary:
          "{{rewritten}} Commits werden neu geschrieben, {{dropped}} gelöscht, {{edited}} bearbeitet.",
        operationConflictCount_zero: "{{operation}} · {{count}} Konflikte",
        operationConflictCount_one: "{{operation}} · {{count}} Konflikt",
        operationConflictCount_two: "{{operation}} · {{count}} Konflikte",
        operationConflictCount_few: "{{operation}} · {{count}} Konflikte",
        operationConflictCount_many: "{{operation}} · {{count}} Konflikte",
        operationConflictCount_other: "{{operation}} · {{count}} Konflikte",
        commitStagedFiles_one: "Commit {{count}} bereitgestellte Datei",
        commitStagedFiles_other:
          "Übertragen Sie {{count}} bereitgestellte Dateien",
        commitStagedFiles_zero:
          "Übertragen Sie {{count}} bereitgestellte Dateien",
        commitStagedFiles_two:
          "Übertragen Sie {{count}} bereitgestellte Dateien",
        commitStagedFiles_few:
          "Übertragen Sie {{count}} bereitgestellte Dateien",
        commitStagedFiles_many:
          "Übertragen Sie {{count}} bereitgestellte Dateien",
        showingChangedFiles_zero:
          "Es werden {{count}} geänderte Dateien angezeigt",
        showingChangedFiles_one: "{{count}} geänderte Datei wird angezeigt",
        showingChangedFiles_two:
          "Es werden {{count}} geänderte Dateien angezeigt",
        showingChangedFiles_few:
          "Es werden {{count}} geänderte Dateien angezeigt",
        showingChangedFiles_many:
          "Es werden {{count}} geänderte Dateien angezeigt",
        showingChangedFiles_other:
          "Es werden {{count}} geänderte Dateien angezeigt",
        showingLoadedCommits_zero:
          "Es werden {{count}} Commits angezeigt. Die Suche deckt nur geladene Commits ab.",
        showingLoadedCommits_one:
          "{{count}} Commit wird angezeigt. Die Suche deckt nur geladene Commits ab.",
        showingLoadedCommits_two:
          "Es werden {{count}} Commits angezeigt. Die Suche deckt nur geladene Commits ab.",
        showingLoadedCommits_few:
          "Es werden {{count}} Commits angezeigt. Die Suche deckt nur geladene Commits ab.",
        showingLoadedCommits_many:
          "Es werden {{count}} Commits angezeigt. Die Suche deckt nur geladene Commits ab.",
        showingLoadedCommits_other:
          "Es werden {{count}} Commits angezeigt. Die Suche deckt nur geladene Commits ab.",
        replayRewriteCountCommits_zero: "Schreiben Sie {{count}} Commits neu",
        replayRewriteCountCommits_one: "Schreiben Sie {{count}} Commit neu",
        replayRewriteCountCommits_two: "Schreiben Sie {{count}} Commits neu",
        replayRewriteCountCommits_few: "Schreiben Sie {{count}} Commits neu",
        replayRewriteCountCommits_many: "Schreiben Sie {{count}} Commits neu",
        replayRewriteCountCommits_other: "Schreiben Sie {{count}} Commits neu",
        replayStepsRemain_zero: "Es verbleiben noch {{count}} Schritte",
        replayStepsRemain_one: "{{count}} Schritt bleibt bestehen",
        replayStepsRemain_two: "Es verbleiben noch {{count}} Schritte",
        replayStepsRemain_few: "Es verbleiben noch {{count}} Schritte",
        replayStepsRemain_many: "Es verbleiben noch {{count}} Schritte",
        replayStepsRemain_other: "Es verbleiben noch {{count}} Schritte",
        replaySubjectUnavailable: "Betreff nicht verfügbar",
        replaySavedOntoContext: "{{branch}} · {{head}} → auf {{onto}}",
        replaySavedCommitCount:
          "{{count}} Commits in diesem gespeicherten Plan",
        replayRecoveryStartingTip:
          "Ein Wiederherstellungszweig behält den Starttipp bei, wenn das Umschreiben beginnt.",
        replayRecoveryBranchLabel: "Wiederherstellungszweig",
        replayCurrentCommit: "Aktueller Commit: {{oid}} · {{subject}}",
        replaySavedCommitCount_one:
          "{{count}} Commit in diesem gespeicherten Plan",
        replaySavedCommitCount_other:
          "{{count}} Commits in diesem gespeicherten Plan",
        replaySavedCommitCount_zero:
          "{{count}} Commits in diesem gespeicherten Plan",
        replaySavedCommitCount_two:
          "{{count}} Commits in diesem gespeicherten Plan",
        replaySavedCommitCount_few:
          "{{count}} Commits in diesem gespeicherten Plan",
        replaySavedCommitCount_many:
          "{{count}} Commits in diesem gespeicherten Plan",
        stashReview: "Überprüfen Sie den Vorrat",
        stashFindLost: "Finden Sie verlorene Vorräte",
        stashBackToList: "‹ Verstecke",
        stashIndexComponent: "Im Vorrat inszeniert",
        stashWorkingComponent: "Arbeiten im Versteck",
        stashUntrackedComponent: "Unverfolgt im Versteck",
        stashComponentLabel: "Stash-Komponente",
        stashDateUnavailable: "Datum nicht verfügbar",
        stashListedIndex: "Derzeit als Stash {{index}} gelistet",
        stashNotListed: "Dieses Objekt ist derzeit nicht als Stash aufgeführt.",
        stashAmbiguousMembership:
          "Dieses Objekt verfügt über mehrere Stash-Einträge. Wählen Sie einen expliziten Listeneintrag für Stash-Aktionen.",
        stashAbsentUntracked:
          "Dieser Stash enthält keine nicht verfolgte Dateikomponente.",
        stashComponentEmpty:
          "Keine Dateiänderungen in dieser Stash-Komponente.",
        stashRecoverReference: "Stash-Referenz wiederherstellen",
        stashRecoveryConfirmation:
          "Speichern Sie {{oid}} als Stash-Referenz. Dies gilt nicht für die Anwendung, die Wiederherstellung des Index oder das Löschen des Quellobjekts.",
        stashRecoveryIntro:
          "Finden Sie aufbewahrte Stash-Objekte und stellen Sie eine Referenz wieder her. Die Wiederherstellung übernimmt ihre Änderungen nicht.",
        stashScanAgain: "Noch einmal scannen",
        stashCandidatesOnPage:
          "{{count}} Wiederherstellungskandidaten auf dieser Seite",
        stashScanComplete: "Der Scan ist abgeschlossen.",
        stashScanPartial:
          "Dieser Scan ist teilweise. Es können weitere beibehaltene Objekte vorhanden sein.",
        stashScanInspectedCount: "{{count}} Objekte überprüft.",
        stashScanExpired:
          "Dieser Wiederherstellungsscan ist abgelaufen. Überprüfen Sie vor der Wiederherstellung einen neuen Scan.",
        stashScanCandidateMissing:
          "Dieser Kandidat befindet sich nicht im aktuellen Wiederherstellungsscan.",
        stashRecoveryUnsupported:
          "Dieser Computer kann Kandidaten prüfen, unterstützt jedoch keine Stash-Wiederherstellung.",
        stashRecoveryEmpty:
          "Bei diesem Scan wurden keine wiederherstellbaren Stash-Objekte gefunden.",
        stashRecoveryPartialEmpty:
          "Keine Kandidaten auf dieser Teilseite. Der Scan ist nicht abgeschlossen.",
        stashPagePrevious: "Vorherige Seite",
        stashPageNext: "Nächste Seite",
        stashRecoveryStored:
          "Die Stash-Referenz wurde wiederhergestellt. Ihr Index und Ihre Arbeitsdateien wurden nicht geändert.",
        stashRecoveryAlreadyListed:
          "Dieser Vorrat ist bereits aufgeführt. Ihr Index und Ihre Arbeitsdateien wurden nicht geändert.",
        stashObjectUnavailable:
          "Dieses Stash-Objekt ist nicht mehr verfügbar. Aktualisieren Sie die Stash-Liste oder prüfen Sie einen neuen Wiederherstellungsscan.",
        stashInvalidTopology:
          "Dieses Objekt ist kein unterstützter Stash. Wählen Sie ein anderes Objekt.",
        stashComponentUnavailable:
          "Dieser Stash enthält diese Komponente nicht.",
        stashScanStale:
          "Dieser Wiederherstellungsscan wurde geändert oder ist abgelaufen. Überprüfen Sie vor der Wiederherstellung einen neuen Scan.",
        stashCursorInvalid:
          "Dieser Seitencursor ist nicht mehr gültig. Starten Sie einen neuen Scan.",
        stashCandidateIneligible:
          "Dieser Kandidat ist für den aktuellen Scan nicht geeignet. Überprüfen Sie einen neuen Scan.",
        stashRecoveryUnknown:
          "Das Wiederherstellungsergebnis ist unbekannt. Aktualisieren und überprüfen Sie die Stash-Mitgliedschaft, bevor Sie es erneut versuchen.",
        stashProjectionUnavailable:
          "Die aktuellen Stash-Einträge können nicht sicher dargestellt werden. Aktualisieren und überprüfen Sie explizite Einträge, bevor Sie fortfahren.",
        stashCandidatesOnPage_zero:
          "{{count}} Wiederherstellungskandidaten auf dieser Seite",
        stashCandidatesOnPage_one:
          "{{count}} Wiederherstellungskandidat auf dieser Seite",
        stashCandidatesOnPage_two:
          "{{count}} Wiederherstellungskandidaten auf dieser Seite",
        stashCandidatesOnPage_few:
          "{{count}} Wiederherstellungskandidaten auf dieser Seite",
        stashCandidatesOnPage_many:
          "{{count}} Wiederherstellungskandidaten auf dieser Seite",
        stashCandidatesOnPage_other:
          "{{count}} Wiederherstellungskandidaten auf dieser Seite",
        stashScanInspectedCount_zero: "{{count}} Objekte überprüft.",
        stashScanInspectedCount_one: "{{count}} Objekt überprüft.",
        stashScanInspectedCount_two: "{{count}} Objekte überprüft.",
        stashScanInspectedCount_few: "{{count}} Objekte überprüft.",
        stashScanInspectedCount_many: "{{count}} Objekte überprüft.",
        stashScanInspectedCount_other: "{{count}} Objekte überprüft.",
        refsObject: "Ref-Objekt: {{oid}} ({{type}})",
        refsCommit: "Commit: {{oid}}",
        refsNonCommit: "Diese Referenz identifiziert keinen Commit.",
        refsSymbolic: "Symbolischer Verweis auf {{ref}}",
        refsUpstream: "Upstream: {{ref}}",
        refsUpstreamMissing: "Upstream fehlt: {{ref}}",
        refsNoUpstream: "Kein Upstream konfiguriert.",
        refsUpstreamDivergence:
          "{{ahead}} voraus, {{behind}} dahinter stromaufwärts",
        refsBaseDivergence:
          "{{ahead}} voraus, {{behind}} hinter der ausgewählten Basis",
        refsNoCommonAncestor: "Kein gemeinsamer Vorfahre",
        refsProtected: "Geschützt durch Repository-Richtlinie",
        refsUnprotected: "Nicht durch Repository-Richtlinie geschützt",
        refsProtectionUnknown: "Zweigschutz ist unbekannt.",
        refsPageCount:
          "{{count}} Referenzen auf dieser Seite; {{total}} in dieser Beobachtung",
        refsComparedBase: "Verglichen mit {{ref}} bei {{oid}}",
        refsNoTagsOnPage: "Keine Tags auf dieser Referenzseite.",
        refsNoBranchesOnPage:
          "Auf dieser Referenzseite sind keine Zweige vorhanden.",
        trackingInspectAgain:
          "Überprüfen Sie die neuen Referenzdetails, bevor Sie diese Tracking-Änderung erneut versuchen.",
        trackingRemove: "Upstream entfernen",
        trackingSet: "Upstream einstellen",
        trackingConfigure: "Upstream konfigurieren",
        trackingConfigureMenu: "Upstream konfigurieren…",
        trackingEffect:
          "Ändern Sie die Upstream-Konfiguration dieses lokalen Zweigs. Dadurch werden keine Arbeitsdateien abgerufen, gepusht oder geändert.",
        trackingUpstream: "Upstream-Zweig",
        trackingSelect: "Wählen Sie auf dieser Seite einen Upstream aus",
        trackingNoEligible:
          "Auf dieser Seite sind keine berechtigten Upstreams vorhanden.",
        trackingPaging:
          "Wählen Sie aus der aktuellen Referenzseite. Beim Paging bleibt Ihr ausgewählter Upstream erhalten.",
        trackingStale:
          "Referenzdetails geändert. Aktualisieren Sie diese Tracking-Änderung und überprüfen Sie sie noch einmal.",
        trackingLocalRequired:
          "Wählen Sie einen lokalen Zweig aus, um die Nachverfolgung zu konfigurieren.",
        trackingUpstreamRequired:
          "Wählen Sie aus der Referenzliste einen Upstream-Zweig aus.",
        trackingInvalidUpstream:
          "Wählen Sie einen anderen lokalen oder Remote-Zweig mit Commit-Wert.",
        trackingNoUpstream: "Dieser Zweig hat keinen Upstream zum Entfernen.",
        refsInvalidQuery:
          "Geben Sie HEAD oder einen gültigen vollständigen Referenznamen ein.",
        refsBaseLabel: "Vergleichsbasis",
        reflogRefLabel: "Reflog-Referenz",
        refsCompare: "Vergleichen Sie Referenzen",
        reflogRead: "Reflog lesen",
        reflogContext: "Reflog für {{ref}} bei {{oid}}",
        refsUnavailable: "Nicht verfügbar",
        reflogObservedCount: "{{count}} Reflog-Einträge beobachtet",
        reflogBounded:
          "Diese Reflog-Beobachtung ist begrenzt. Es können ältere Einträge vorhanden sein.",
        reflogNoEntriesPage: "Keine Einträge auf dieser Reflog-Seite.",
        refsPageCount_zero:
          "{{count}} Referenzen auf dieser Seite; {{total}} in dieser Beobachtung",
        refsPageCount_one:
          "{{count}} Referenz auf dieser Seite; {{total}} in dieser Beobachtung",
        refsPageCount_two:
          "{{count}} Referenzen auf dieser Seite; {{total}} in dieser Beobachtung",
        refsPageCount_few:
          "{{count}} Referenzen auf dieser Seite; {{total}} in dieser Beobachtung",
        refsPageCount_many:
          "{{count}} Referenzen auf dieser Seite; {{total}} in dieser Beobachtung",
        refsPageCount_other:
          "{{count}} Referenzen auf dieser Seite; {{total}} in dieser Beobachtung",
        reflogObservedCount_zero: "{{count}} Reflog-Einträge beobachtet",
        reflogObservedCount_one: "{{count}} Reflog-Eintrag beobachtet",
        reflogObservedCount_two: "{{count}} Reflog-Einträge beobachtet",
        reflogObservedCount_few: "{{count}} Reflog-Einträge beobachtet",
        reflogObservedCount_many: "{{count}} Reflog-Einträge beobachtet",
        reflogObservedCount_other: "{{count}} Reflog-Einträge beobachtet",
        refsNameUnsupported:
          "Namensbasierte Aktionen sind für diesen Referenznamen nicht verfügbar.",
        worktreesManagedOnly:
          "Nur registrierte verknüpfte Arbeitsbäume unterstützen hier Sperränderungen.",
        worktreesInspectionRequired:
          "Dieser Arbeitsbaum muss überprüft werden, bevor seine Sperre geändert werden kann.",
        worktreesStale:
          "Arbeitsbaumdetails geändert. Aktualisieren Sie diese Sperränderung und überprüfen Sie sie noch einmal.",
        worktreesInspectAgain:
          "Überprüfen Sie die Details des neuen Arbeitsbaums, bevor Sie diese Sperränderung erneut versuchen.",
        worktreesLockUnsupported:
          "Dieser Computer unterstützt keine Worktree-Sperränderungen.",
        worktreesUnlockEffect:
          "Entfernen Sie die Git-Sperre von {{name}}. Dies ermöglicht ein späteres Beschneiden oder Entfernen; Der Arbeitsbaum wird nicht entfernt und seine Dateien werden nicht geändert.",
        worktreesLockEffect:
          "Schützen Sie {{name}} vor Git Beschneiden oder Entfernen. Der Zweig, der Index oder die Arbeitsdateien werden dadurch nicht geändert.",
        worktreesUnlock: "Arbeitsbaum entsperren",
        worktreesLock: "Arbeitsbaum sperren",
        worktreesUnlockMenu: "Arbeitsbaum entsperren?",
        worktreesLockMenu: "Arbeitsbaum sperren?",
        worktreesDirtyUnknown: "Arbeitsstatus nicht verfügbar",
        worktreesDirty: "Nicht festgeschriebene Änderungen",
        worktreesClean: "Baum sauber arbeiten",
        worktreesDetached: "Freistehender KOPF",
        worktreesMain: "Hauptkasse",
        worktreesLinked: "Verknüpfter Arbeitsbaum",
        worktreesLocked: "Gesperrt",
        worktreesUnlocked: "Entsperrt",
        worktreesMissing:
          "Dieser registrierte Arbeitsbaum fehlt auf der Festplatte.",
        worktreesPrunable:
          "Git meldet diesen Arbeitsbaum als beschneidbar. Überprüfen Sie es über die Arbeitsbereichsverwaltung.",
        worktreesScope:
          "Es werden nur registrierte Arbeitsbereiche angezeigt, die von diesem Computer zugelassen wurden.",
        worktreesOmitted:
          "Andere Git Arbeitsbäume wurden weggelassen. Registrieren Sie sie über den bestehenden Projektworkflow, bevor Sie sie hier verwenden.",
        worktreesEmpty: "Auf dieser Seite sind keine Arbeitsbäume registriert.",
        worktreesPageCount:
          "{{count}} Arbeitsbereiche auf dieser Seite; {{total}} gab in dieser Beobachtung zu",
        worktreesInvalidMetadata:
          "Die Metadaten der Worktree-Registrierung sind nicht verfügbar oder inkonsistent. Überprüfen Sie es über die Arbeitsbereichsverwaltung.",
        worktreesPageCount_zero:
          "{{count}} Arbeitsbereiche auf dieser Seite; {{total}} gab in dieser Beobachtung zu",
        worktreesPageCount_one:
          "{{count}} Arbeitsbereich auf dieser Seite; {{total}} gab in dieser Beobachtung zu",
        worktreesPageCount_two:
          "{{count}} Arbeitsbereiche auf dieser Seite; {{total}} gab in dieser Beobachtung zu",
        worktreesPageCount_few:
          "{{count}} Arbeitsbereiche auf dieser Seite; {{total}} gab in dieser Beobachtung zu",
        worktreesPageCount_many:
          "{{count}} Arbeitsbereiche auf dieser Seite; {{total}} gab in dieser Beobachtung zu",
        worktreesPageCount_other:
          "{{count}} Arbeitsbereiche auf dieser Seite; {{total}} gab in dieser Beobachtung zu",
        worktreesAmbiguous:
          "Dieser Arbeitsbaum hat mehrere Registrierungen. Überprüfen Sie die Registrierungen, bevor Sie das Schloss wechseln.",
        worktreesCommitUnavailable: "Commit nicht verfügbar",
        submodules: "Submodule",
        submodulesScope:
          "Von diesem übergeordneten Repository aufgezeichnete Submodule. Beim lokalen Checkout werden Objekte verwendet, die bereits auf diesem Computer verfügbar sind.",
        submodulesEmpty:
          "Auf dieser Seite gibt es keine übergeordneten aufgezeichneten Submodule.",
        submodulesPageCount:
          "{{count}} Submodule auf dieser Seite; {{total}} wurde in dieser Beobachtung aufgezeichnet",
        submoduleNotInitialized: "Nicht initialisiert",
        submoduleCheckoutUnavailable: "Kasse nicht möglich",
        submoduleDefinitionUnavailable: "Submoduldefinition nicht verfügbar",
        submoduleCurrentCommit: "Aktueller Commit: {{oid}}",
        submoduleRecordedCommit:
          "Von den Eltern aufgezeichnetes Commit: {{oid}}",
        submoduleIndexCommit: "Index-Gitlink-Commit: {{oid}}",
        submoduleIndexConflict:
          "Der übergeordnete Index weist unaufgelöste Phasen für dieses Untermodul auf.",
        submoduleConfiguredBranch: "Konfigurierter Zweig: {{ref}}",
        submoduleReviewRecorded: "Überprüfen Sie den aufgezeichneten Commit",
        submoduleReviewIndex: "Überprüfen Sie den Index-Commit",
        submoduleReviewRecordedPath:
          "Überprüfen Sie den aufgezeichneten Commit für {{path}}",
        submoduleReviewIndexPath:
          "Überprüfen Sie den Index-Commit für {{path}}",
        submoduleCheckoutRecorded:
          "Schauen Sie sich den aufgezeichneten Commit an",
        submoduleCheckoutIndex: "Schauen Sie sich den Index-Commit an",
        submoduleCheckoutEffect:
          "Schauen Sie sich {{path}} unter {{oid}} an. Dadurch werden die Arbeitsdateien des Submoduls geändert und sein HEAD abgetrennt. Der HEAD und der Index des übergeordneten Repositorys bleiben erhalten. Es werden nur lokale Objekte verwendet.",
        submoduleResolveIndex:
          "Lösen Sie den übergeordneten Indexkonflikt, bevor Sie dieses Submodul auschecken.",
        submoduleInitializationUnavailable:
          "Dieses Submodul ist nicht initialisiert. Der lokale Checkout kann es nicht initialisieren.",
        submoduleCheckoutDenied:
          "Das Auschecken dieses Submoduls ist für dieses Projekt nicht verfügbar.",
        submodulePreserveChanges:
          "Behalten Sie die nicht festgeschriebenen Änderungen des Submoduls bei, bevor Sie ein Festschreiben auschecken.",
        submoduleCurrentUnavailable:
          "Das aktuelle Commit des Submoduls ist nicht verfügbar.",
        submoduleNoTarget:
          "Für diese Beobachtung gibt es keinen geeigneten Commit für dieses Ziel.",
        submoduleStale:
          "Submoduldetails geändert. Aktualisieren Sie diesen Checkout und überprüfen Sie ihn noch einmal.",
        submoduleInspectAgain:
          "Überprüfen Sie die Details des neuen Submoduls, bevor Sie diesen Checkout erneut durchführen.",
        submoduleUnknown:
          "Das Checkout-Ergebnis ist unbekannt. Überprüfen Sie das Submodul, bevor Sie es erneut versuchen.",
        submoduleUnsupported:
          "Dieser Computer unterstützt das lokale Auschecken von Submodulen nicht.",
        submoduleDirty:
          "Behalten Sie die nicht festgeschriebenen Änderungen des Submoduls bei und lösen Sie Indexkonflikte, bevor Sie ein Festschreiben auschecken.",
        submoduleTargetUnavailable:
          "Der ausgewählte Commit ist in diesem Submodul lokal nicht verfügbar.",
        submoduleRecursionUnavailable:
          "Das rekursive Auschecken von Submodulen ist hier nicht verfügbar.",
        submoduleMetadataDenied:
          "Submodul-Metadaten sind mit dem aktuellen Zugriff dieses Projekts nicht verfügbar.",
        submoduleInvalidObservation:
          "Submoduldetails sind inkonsistent. Aktualisieren Sie, bevor Sie einen Checkout überprüfen.",
        submoduleInvalidConfig:
          "Die Submodulkonfiguration kann nicht sicher gelesen werden. Überprüfen Sie es, bevor Sie fortfahren.",
        submodulesPageCount_zero:
          "{{count}} Submodule auf dieser Seite; {{total}} wurde in dieser Beobachtung aufgezeichnet",
        submodulesPageCount_one:
          "{{count}} Submodul auf dieser Seite; {{total}} wurde in dieser Beobachtung aufgezeichnet",
        submodulesPageCount_two:
          "{{count}} Submodule auf dieser Seite; {{total}} wurde in dieser Beobachtung aufgezeichnet",
        submodulesPageCount_few:
          "{{count}} Submodule auf dieser Seite; {{total}} wurde in dieser Beobachtung aufgezeichnet",
        submodulesPageCount_many:
          "{{count}} Submodule auf dieser Seite; {{total}} wurde in dieser Beobachtung aufgezeichnet",
        submodulesPageCount_other:
          "{{count}} Submodule auf dieser Seite; {{total}} wurde in dieser Beobachtung aufgezeichnet",
        lfsFileDetails: "Details zur LFS-Datei",
        lfsClose: "Schließen",
        lfsScope:
          "Netzwerk nicht kontaktiert. Die Verfügbarkeit des LFS-Tools wurde nicht überprüft.",
        lfsOrdinary: "Gewöhnlicher Inhalt",
        lfsPointerLike: "Zeigerartiger Inhalt ohne Index-LFS-Attribut",
        lfsPointerContent: "Inhalt des LFS-Zeigers",
        lfsHydrated: "Inhalt anhand des Index-LFS-Objekts überprüft",
        lfsModified: "Der Inhalt unterscheidet sich vom Index-LFS-Objekt",
        lfsMissing: "LFS-Arbeitsinhalt fehlt",
        lfsUnverified: "Die Identität des LFS-Inhalts ist nicht bestätigt",
        lfsAttributes: "Gemeldete Repository-lokale Filterattribute",
        lfsAttribute: "LFS-Filter",
        lfsAttributeSet: "Attributsatz",
        lfsAttributeUnset: "Attribut nicht festgelegt",
        lfsAttributeUnspecified: "Attribut nicht angegeben",
        lfsAttributeOther: "Anderer Filter",
        lfsIndex: "Index-Snapshot",
        lfsWorking: "Arbeitsdatei",
        lfsEmpty: "Leerer Inhalt",
        lfsNotPointer: "Kein LFS-Zeiger",
        lfsIncomplete: "Unvollständiger Zeiger",
        lfsOversized: "Der Zeiger überschreitet das Leselimit",
        lfsEncoding: "Nicht unterstützte Zeigerkodierung",
        lfsSyntax: "Ungültige Zeigersyntax",
        lfsVersion: "Nicht unterstützte Zeigerversion",
        lfsHash: "Ungültiger Zeigerobjekt-Hash",
        lfsSize: "Ungültige Größe des Zeigerinhalts",
        lfsExtension: "Nicht unterstützte Zeigererweiterung",
        lfsObject: "LFS-Objekt SHA-256: {{oid}}",
        lfsExpectedSize: "Erwartete Inhaltsgröße: {{bytes}} Bytes",
        lfsCanonical: "Kanonischer Zeiger",
        lfsNoncanonical: "Nichtkanonischer Zeiger",
        lfsExtensionObject: "Zeigererweiterung {{name}}: {{oid}}",
        lfsIndexAbsent: "Kein Indexeintrag",
        lfsIndexConflicted: "Nicht zusammengeführte Indexeinträge",
        lfsIndexObject: "Indexobjekt: {{oid}}",
        lfsMode: "Git Modus: {{mode}}",
        lfsBytes: "{{bytes}} Bytes",
        lfsNonregular: "Keine reguläre Datei",
        lfsWorkingAbsent: "Fehlende Arbeitsdatei",
        lfsCompleteHash: "Vollständiger Inhalt SHA-256: {{hash}}",
        lfsBoundedHash:
          "Das Hashing war begrenzt. Die vollständige Inhaltsidentität ist nicht bestätigt.",
        settings: "Repository-Einstellungen",
        settingsAuthorName: "Namen des Autors festlegen",
        settingsAuthorEmail: "E-Mail des Autors festlegen",
        settingsAutoCrlf: "Konvertierung des Zeilenendes",
        settingsSafeCrlf: "Sicherheit am Zeilenende",
        settingsDefaultBranch: "Standardzweig für neue Repositorys",
        settingsInspectAgain:
          "Überprüfen Sie die neuen Repository-Einstellungen vor einer weiteren Änderung.",
        settingsStale:
          "Repository-Einstellungen geändert. Aktualisieren Sie diese Änderung und überprüfen Sie sie erneut.",
        settingsExpired:
          "Diese Einstellungsbeobachtung ist abgelaufen. Aktualisieren Sie, bevor Sie eine Änderung überprüfen.",
        settingsUnavailable:
          "Dieser Repository-lokale Wert ist mehrdeutig oder ungültig und kann hier nicht geändert werden.",
        settingsWorktreeUnavailable:
          "Worktree-Einstellungen konnten nicht sicher beobachtet werden. Die Bearbeitung ist nicht möglich.",
        settingsInvalid:
          "Geben Sie einen gültigen Wert für diese Einstellung ein oder entfernen Sie explizit den Repository-lokalen Wert.",
        settingsUnchanged:
          "Wählen Sie einen anderen Wert oder entfernen Sie die Repository-lokale Einstellung.",
        settingsUnsupported:
          "Dieser Computer unterstützt keine Repository-lokalen Einstellungsänderungen.",
        settingsRemove: "Repository-lokalen Wert entfernen",
        settingsSave: "Repository-lokalen Wert speichern",
        settingsRemoveEffect:
          "Entfernen Sie {{key}} aus der lokalen Konfiguration dieses Repositorys. Worktree-Überschreibungen und globale Konfiguration bleiben unverändert; Arbeitsdateien und Index bleiben erhalten.",
        settingsSaveEffect:
          "Setzen Sie {{key}} in der lokalen Konfiguration dieses Repositorys auf {{value}}. Worktree-Überschreibungen und globale Konfiguration bleiben unverändert; Arbeitsdateien und Index bleiben erhalten.",
        settingsConfiguration: "Repository-lokale Konfiguration",
        settingsEditor: "Repository-lokale Einstellung bearbeiten",
        settingsReview: "Überprüfen Sie die Einstellungsänderung",
        settingsEditScope:
          "Es ändert sich nur die lokale Konfiguration dieses Repositorys. Worktree-Überschreibungen, enthaltene Dateien und globale Konfiguration bleiben erhalten.",
        settingsLocalValue: "Repository-lokaler Wert",
        settingsChoose: "Wählen Sie einen Einstellungswert",
        settingsRemoveScope:
          "Durch das Entfernen dieses lokalen Werts wird möglicherweise ein anderer konfigurierter Wert verfügbar gemacht. Globale und eingeschlossene Werte wurden nicht überprüft.",
        settingsUnset: "In dieser Datei nicht festgelegt",
        settingsDuplicate: "Nicht verfügbar: mehrere Werte",
        settingsInvalidValue: "Nicht verfügbar: ungültiger Wert",
        settingsWorktreeValue: "Worktree-Wert",
        settingsEdit: "Repository-lokalen Wert bearbeiten",
        settingsWorktreeDisabled: "Die Worktree-Konfiguration ist deaktiviert.",
        settingsWorktreeOverride:
          "Worktree-Werte können Repository-lokale Werte überschreiben. Sie werden hier nicht bearbeitet.",
        settingsObservedScope:
          "Hierbei handelt es sich um Werte im Repository und in den entsprechenden Worktree-Konfigurationsdateien, nicht um wirksame globale Einstellungen.",
        settingsIncludes:
          "Enthaltene Konfigurationsdateien wurden erkannt, ihre Werte wurden jedoch nicht gelesen.",
        settingsPending: "Ein Repository-Vorgang wird ausgeführt.",
        settingsDenied:
          "Repository-Einstellungen sind mit dem aktuellen Zugriff dieses Projekts nicht verfügbar.",
        settingsUnknown:
          "Das Ergebnis der Einstellungsänderung ist unbekannt. Überprüfen Sie die neuen Repository-Einstellungen vor einer weiteren Änderung.",
      },
      label: "GitHub",
      subtitle: "Änderungen, Verlauf, Zweige, Arbeitsbäume und Pull-Anfragen",
      section: "GitHub Ansicht",
      notGit:
        "GitHub-Steuerelemente benötigen ein Git-Repository. Dateien bleiben im Explorer verfügbar.",
      history: "Geschichte",
      branches: "Zweige",
      worktrees: "Arbeitsbäume",
      pullRequest: "Pull-Anfrage",
      pullRequest_mr: "Zusammenführungsanfrage",
      changes: "Änderungen",
      currentWorktree: "Aktueller Arbeitsbaum",
      switchWorktree: "Arbeitsbaum wechseln: {{name}}",
      openChanges: "Öffnen Sie Änderungen im Explorer",
      changesNeedUpdate:
        "Aktualisieren Sie Amble auf diesem Computer, um Dateien hier zu überprüfen und bereitzustellen. Änderungen bleiben im Explorer verfügbar.",
      repositoryName: "Repository",
      currentBranch: "Aktueller Zweig",
      upToDate: "Auf dem neuesten Stand mit {{upstream}}",
      selectCommit: "Wählen Sie einen Commit aus",
      selectCommitHint:
        "Wählen Sie einen Commit aus dem Verlauf aus, um dessen Änderungen zu überprüfen.",
      loading: "Repository wird geladen…",
      retry: "Erneut versuchen",
      refresh: "Aktualisieren",
      gitActions: "Git Aktionen",
      help: {
        action: "Helfen",
        title: "Git Hilfe",
        back: "Zurück zum Repository",
        allTopics: "Alle Themen",
        search: "Durchsuchen Sie Git Hilfe",
        noResults:
          "Es stimmen keine Themen überein. Versuchen Sie es mit einem Git-Befehl oder einer kürzeren Phrase.",
        language:
          "Git Leitfäden sind derzeit auf Englisch. Beispiele erläutern Terminalbefehle; Sie führen sie nicht aus.",
        inAmble: "In Amble",
        howTo: "Wie man es benutzt",
        examples: "Terminalbeispiele",
        exampleHint:
          "Ersetzen Sie Beispielpfade, Zweige und Commit-Namen. Lesen Sie die Schritte, bevor Sie einen Befehl verwenden.",
        caution: "Bevor Sie fortfahren",
        manual: "Öffnen Sie das Handbuch Git.",
        related: "Verwandte Themen",
        loading: "Git Hilfe wird geladen…",
      },
      offline:
        "Computer getrennt. Zeigt die letzten bekannten Repository-Daten an.",
      statusError:
        "Der Repository-Status konnte nicht geladen werden. Verwenden Sie „Aktualisieren“, um es erneut zu versuchen.",
      detachedHead: "Freistehender KOPF",
      uncommitted: "Nicht festgeschriebene Änderungen",
      syncStatus: "{{ahead}} voraus · {{behind}} hinter {{upstream}}",
      current: "Aktuell",
      historyTitle: "Commit-Verlauf",
      searchHistory: "Durchsuchen Sie Commits nach Nachricht, Autor oder SHA",
      searchCommits: "Such-Commits",
      clearSearch: "Suche löschen",
      recent: "Jüngste Geschichte",
      ahead: "Vor der Basis",
      onBase: "Auf der Basis",
      onBaseBranch: "Am {{branch}}",
      openCommit: "Commit öffnen",
      changedFiles: "{{count}} Dateien geändert",
      unpushed: "Ungepusht",
      local: "Lokal",
      remote: "Fernbedienung",
      branchSync: "{{ahead}} voraus · {{behind}} hinter der Fernbedienung",
      noCommits: "Keine Commits stimmen mit dieser Ansicht überein.",
      historyLimit:
        "Commits vor der Basis und den 10 aktuellsten Basis-Commits.",
      historyUnsupported:
        "Aktualisieren Sie den Computer, um den Commit-Verlauf anzuzeigen.",
      historyError: "Der Commit-Verlauf konnte nicht geladen werden.",
      switchBranch: "Zweig wechseln",
      searchBranches: "Durchsuchen Sie lokale und entfernte Filialen",
      searchBranchesShort: "Filialen durchsuchen",
      noBranches: "Keine passenden Zweige.",
      branchesError: "Zweige konnten nicht geladen werden.",
      branchLimit: "Bis zu 200 Spiele. Suchen Sie nach einer anderen Filiale.",
      archivesShow: "Archivierte Arbeitsbereiche",
      archivesBack: "Aktive Arbeitsbereiche",
      archivesRecovery:
        "Öffnen Sie einen archivierten Arbeitsbereich, um die Wiederherstellung zu überprüfen. Die Wiederherstellung ist eine separate explizite Aktion. Gelöschte, nicht festgeschriebene Änderungen können nicht wiederhergestellt werden.",
      archivesEmpty: "Keine archivierten Arbeitsbereiche auf dieser Seite.",
      archivesOpen: "Überprüfen Sie die Wiederherstellung",
      archivesOpenNamed: "Überprüfen Sie die Wiederherstellung für {{name}}",
      archivesPrevious: "Vorherige Seite",
      archivesNext: "Nächste Seite",
      archivesArchive: "Archivarbeitsbereich…",
      archivesArchiveNamed: "Archiv {{name}}",
      archivesArchiveUnavailable:
        "Die Archivierung ist erst verfügbar, wenn ein vorhandener, verwalteter, entsperrter verknüpfter Arbeitsbaum überprüft wird.",
      worktreesTitle: "Amble Arbeitsbäume",
      worktreesScope:
        "Arbeitsbereiche für dieses Projekt, registriert in Amble auf diesem Computer.",
      worktree: "Arbeitsbaum",
      localCheckout: "Lokaler Arbeitsbereich",
      newWorkspace: "Neu",
      open: "Öffnen",
    },
  },
  toolCallDetails: {
    error: "Fehler",
    empty: "Keine weiteren Details verfügbar",
    input: "Eingabe",
    output: "Ausgabe",
    subAgentActivity: "Aktivität des Unteragenten",
  },
  turnSummary: {
    details: "Abbiegedetails anzeigen",
    sentBy: "Gesendet von {{name}}",
    showMore: "Mehr anzeigen",
    showLess: "Weniger anzeigen",
  },
  toolCallGroup: {
    thought: "Gedanke",
    editedFiles: {
      one: "bearbeitete {{count}}-Datei",
      other: "bearbeitete {{count}} Dateien",
    },
    commands: {
      one: "führte den Befehl {{count}} aus",
      other: "hat {{count}} Befehle ausgeführt",
    },
    readFiles: {
      one: "{{count}}-Datei lesen",
      other: "{{count}} Dateien lesen",
    },
    searches: {
      one: "{{count}} Mal gesucht",
      other: "{{count}} Mal gesucht",
    },
    otherTools: {
      one: "verwendete {{count}} anderes Tool",
      other: "verwendete {{count}} andere Tools",
    },
    paseoCalls: {
      one: "genannt Amble {{count}} Zeit",
      other: "Amble {{count}} Mal aufgerufen",
    },
    and: "Und",
  },
  renameModal: {
    rename: "Umbenennen",
    saving: "Sparen...",
  },
  sidebarCallout: {
    dismiss: "Schließen",
    olderRelayDevice: {
      title: "Gerät benötigt ein Update",
      description:
        "Ein Gerät mit einem älteren Amble hat versucht, eine Verbindung über das Relais herzustellen. Aktualisieren Sie Amble auf diesem Gerät.",
    },
  },
  contextWindow: {
    noData: "Keine Kontextdaten",
    accessibilityNoData: "Kontextfenster: Keine Kontextdaten",
    title: "Kontextfenster",
    used: "{{percentage}}% verwendet",
    tokens: "{{used}} / {{max}} Token",
    sessionCost: "Sitzungskosten {{cost}}",
    accessibility: "Kontextfenster {{percentage}}% verwendet",
  },
  review: {
    feedback: {
      send: "Feedback senden ({{count}})",
      sending: "Feedback senden ({{count}})",
      chooseAgent: "Wählen Sie einen Agenten",
      sent: "Feedback gesendet an {{recipient}}",
      "no-agents":
        "Öffnen Sie in diesem Arbeitsbereich eine Agenten-Registerkarte, um Feedback zu senden.",
      disconnected:
        "Stellen Sie eine Verbindung zum Host her, um Feedback zu senden.",
      "no-context":
        "Gespeicherte Kommentare stimmen nicht mehr mit diesem Unterschied überein.",
      failed: "Feedback konnte nicht gesendet werden. Versuchen Sie es erneut.",
      prompt: "Bitte lesen Sie diese Codeüberprüfung.",
    },
    comment: {
      add: "Bewertungskommentar hinzufügen",
      edit: "Bewertungskommentar bearbeiten",
      delete: "Bewertungskommentar löschen",
      label: "Kommentar überprüfen",
      placeholder: "Hinterlassen Sie einen Kommentar",
      cancel: "Abbrechen",
      cancelAccessibility: "Bewertungskommentar abbrechen",
      save: "Kommentar",
      saveAccessibility: "Bewertungskommentar speichern",
    },
  },
  providerUsage: {
    checkUsage: "Überprüfen Sie die Nutzung",
    checkUsageHint: "Gilt für {{host}} auf jedem Gerät",
    off: "Die Nutzung ist am {{host}} deaktiviert.",
    turnOn: "Einschalten",
    options: "Einstellungen",
    host: "Gastgeber",
    refreshFailed: "Die Nutzung konnte nicht aktualisiert werden",
    notFetched:
      "Noch nicht überprüft. {{source}} Die Nutzung wird nur aktualisiert, wenn Sie sie aktualisieren.",
    noHosts: "Keine verbundenen Hosts",
    agentError: "Nutzung konnte nicht geladen werden: {{reason}}",
    pin: "Anheften",
    unpin: "Lösen",
    displayAs: "Prozentsätze",
    displayUsed: "Gebraucht",
    displayRemaining: "Übrig",
    showInSidebar: "Zusammenfassung in der Seitenleiste",
    showInSidebarHint:
      "Angeheftete Fenster werden in der Fußzeile der Seitenleiste angezeigt",
    runToRefresh: "Führen Sie {{command}} aus, um es zu aktualisieren.",
    signInAgain: "Melden Sie sich erneut an.",
    loginRejected: "Anmeldung abgelehnt (HTTP {{status}}). {{remedy}}",
    loginExpired: "Anmeldung abgelaufen {{relativeTime}}. {{remedy}}",
    title: "Nutzung planen",
    refresh: "Aktualisieren",
    reorderCard: "{{source}} neu anordnen",
    sources: "Quellen",
    sourcesCount: "{{shown}} von {{total}}",
    providerInactive: "Anbieter inaktiv",
    allSourcesHidden: "Keine Nutzungsquellen angezeigt",
    chooseSources: "Wählen Sie Quellen",
    refreshAll: "Alles aktualisieren",
    refreshing: "Erfrischend...",
    loading: "Nutzung wird geladen...",
    empty: "Keine Nutzungsdaten",
    errorTitle: "Die Nutzung konnte nicht geladen werden",
    hostUnavailable:
      "Stellen Sie eine Verbindung zu {{host}} her, um die Nutzung anzuzeigen",
    hostUpgradeRequired:
      "Aktualisieren Sie {{host}}, um die Nutzung anzuzeigen",
    clientUnavailable: "Die Hostverbindung ist nicht bereit",
    retry: "Erneut versuchen",
    tooltipLoading: "Plannutzung wird geladen...",
    status: {
      error: "Fehler",
      unavailable: "Nicht verfügbar",
    },
    values: {
      used: "{{percentage}} verwendet",
      remaining: "{{amount}} übrig",
    },
    labels: {
      session: "Sitzung",
      weekly: "Wöchentlich",
      monthly: "Monatlich",
      codeReview: "Codeüberprüfung",
      credits: "Credits",
      monthlyCredits: "Monatliche Credits",
    },
    duration: {
      days: "{{value}}d",
      hours: "{{value}}h",
      minutes: "{{value}}m",
      pair: "{{first}} {{second}}",
    },
    timing: {
      lastUpdated: "Zuletzt aktualisiert {{relativeTime}}",
      noSuccessfulUpdate: "Kein erfolgreiches Update",
      resetTimePassed: "Die Rücksetzzeit ist abgelaufen",
      resettingNow: "Jetzt zurücksetzen",
      resetsIn: "wird in {{duration}} zurückgesetzt",
      retryingIn: "Erneuter Versuch in {{duration}}",
      resetsAtWeekday: "{{weekday}} {{time}}",
      resetsAtDate: "{{date}}, {{time}}",
      limitReached: "Limit erreicht",
      mayHaveRunOut: "Möglicherweise aufgebraucht",
      runsOutAt: "geht aus {{time}}",
      justNow: "soeben",
      daysAgo: "Vor {{value}}d",
      hoursAgo: "Vor {{value}}h",
      minutesAgo: "Vor {{value}}m",
      updated: "Aktualisiert {{relativeTime}}",
      runsOutNow: "läuft jetzt aus",
      runsOutIn: "läuft aus in {{duration}}",
    },
    account: {
      weeklyRemaining: "{{percent}}% wöchentlich verbleibend",
      monthlyRemaining: "{{percent}}% monatlich verbleibend",
      usageFailed: "Die Nutzung ist fehlgeschlagen",
      weeklyUnavailable: "Wöchentliche Nutzung nicht verfügbar",
      drawerLabel: "{{account}}, {{summary}}",
    },
  },
  settings: {
    title: "Einstellungen",
    loading: "Einstellungen werden geladen...",
    groups: {
      app: "Dieses Gerät",
      host: "Gastgeber",
      thisDevice: "Dieses Gerät",
      computer: "Computer",
      interface: "Schnittstelle",
      behavior: "Verhalten",
      notifications: "Mitteilungen",
      access: "Zugang",
      extensions: "Erweiterungen",
      support: "Support",
    },
    hostPicker: {
      switchHost: "Host wechseln",
      local: "Lokal",
    },
    backToWorkspace: "Zurück",
    addHost: "Host hinzufügen",
    enableBuiltInDaemon: "Aktivieren Sie den integrierten Daemon",
    projects: "Projekte",
    projectList: {
      hostLoadFailed:
        "Projekte konnten nicht vom Host {{hostName}} geladen werden: {{message}}",
      editProject: "Bearbeiten {{projectName}}",
    },
    groupInfo: "Über {{title}}",
    sections: {
      general: "Allgemein",
      hosts: "Gastgeber",
      chat: "Chat",
      chatAndPanes: "Chat und Fenster",
      appearance: "Erscheinungsbild",
      sidebar: "Seitenleiste",
      editor: "Editor",
      files: "Dateien",
      terminal: "Terminal",
      browser: "Browser",
      shortcuts: "Schnellbefehle",
      integrations: "Integrationen",
      notifications: "Mitteilungen",
      permissions: "Berechtigungen",
      diagnostics: "Diagnose",
      about: "Um",
      marketplace: "Marktplatz",
      account: "Konto",
      billing: "Abrechnung",
      watch: "Apple Watch",
      pairDevice: "Koppeln Sie ein Gerät",
      layout: "Layout",
      voice: "Sprachmodus",
      validate: "Bestätigen",
    },
    clientHosts: {
      title: "Gespeicherte Gastgeber",
      info: "Hosts, mit denen dieses Gerät eine Verbindung herstellt. Namen, Symbole, Abzeichen und Routen betreffen hier nur dieses Gerät.",
      backToHosts: "Zurück zu den Gastgebern",
      routesTitle: "So verbindet sich dieses Gerät",
      routesInfo:
        "Gespeicherte Routen, die dieses Gerät verwendet, um diesen Host zu erreichen. Amble wählt die schnellste verfügbare Route.",
      addRoute: "Route hinzufügen",
      activeRoute: "Aktiv",
    },
    layout: {
      openInSidePane: {
        title: "Standort öffnen",
        destinations: {
          main: "Hauptpanel",
          side: "Auf der Seite",
          explorer: "Explorer-Seitenleiste",
        },
        sources: {
          explorerFiles: {
            label: "Klicken Sie in der Explorer-Seitenleiste auf eine Datei",
            description:
              "Öffnen Sie in der Explorer-Seitenleiste ausgewählte Dateien neben Ihrer Arbeit",
          },
          diffs: {
            label:
              "Klicken auf eine Änderung in der Explorer-Seitenleiste oder in einem Chat",
            description:
              "Öffnen Sie neben Ihrer Arbeit auch Unterschiede aus Explorer- und Agentengesprächen",
          },
          chatFiles: {
            label: "Klicken Sie in einem Agenten-Chat auf eine Datei",
            description:
              "Öffnen Sie Dateilinks und Tool-Call-Dateien neben der Konversation",
          },
          diffFiles: {
            label: "Klicken Sie auf eine Datei in einem Diff",
            description:
              "Aus einem Diff daneben ausgewählte Open-Source-Dateien",
          },
          subagents: {
            label: "Klicken Sie in einem Agenten-Chat auf einen Subagenten",
            description:
              "Öffnen Sie Subagenten neben ihrem übergeordneten Agenten",
          },
          pullRequests: {
            label:
              "Klicken Sie in der Explorer-Seitenleiste auf eine Pull-Anfrage",
            description:
              "Öffnen Sie die Pull-Request-Details neben „Änderungen“.",
          },
          serviceUrls: {
            label: "Klicken auf den Dienst eines Skripts URL",
          },
        },
      },
    },
    editor: {
      title: "Editor",
      vimKeybindings: "Vim-Tastenkombinationen",
      vimHint: "Gilt für Quelldateien im Web und auf dem Desktop.",
    },
    files: {
      title: "Dateien",
      askEveryTime: "Fragen Sie jedes Mal",
      askAgain: "Fragen Sie noch einmal",
      askAgainFor: "Bitten Sie noch einmal um {{label}}",
      unavailable: "Nicht auf einem verbundenen Host",
      empty:
        "Dateifenster werden hier angezeigt, wenn ein Plugin eines hinzufügt",
    },
    notifications: {
      title: "Mitteilungen",
      enabled: {
        label: "Benachrichtigungen aktivieren",
        description:
          "Erhalten Sie Benachrichtigungen von Agenten, Terminals und Plugins auf diesem Gerät",
        pausedDescription:
          "Alle Benachrichtigungen, einschließlich Plugins, werden auf diesem Gerät angehalten",
      },
      events: {
        title: "Veranstaltungen",
        agentPermission: {
          label: "Der Agent benötigt eine Erlaubnis",
          description: "Genehmigungen, Pläne und Fragen",
        },
        agentError: {
          label: "Agent hat einen Fehler gemacht",
          description: "Wenn ein Agent mit einem Fehler stoppt",
        },
        agentFinished: {
          label: "Agent ist fertig",
          description: "Wenn ein Agent einen Zug abschließt",
        },
        terminalNeedsInput: {
          label: "Das Terminal benötigt Eingaben",
          description: "Wenn ein Terminalbefehl auf eine Eingabe wartet",
        },
        terminalFinished: {
          label: "Terminal fertig",
          description: "Wenn ein Terminalbefehl abgeschlossen ist",
        },
      },
      plugins: {
        title: "Plugins",
        enabled: {
          label: "Plugin-Benachrichtigungen",
          description:
            "Erlauben Sie installierten Plugins, Benachrichtigungen zu senden",
        },
        empty:
          "Installierte Plugins werden hier angezeigt, sodass Sie sie einzeln stummschalten können",
      },
      legacyHostTitle: "Host für Push-Einstellungen aktualisieren",
      legacyHostHint:
        "Aktualisieren Sie verbundene Hosts, um benutzerdefinierte Push-Benachrichtigungseinstellungen von diesem Gerät zu synchronisieren",
      desktop: {
        title: "System",
      },
      permission: "Benachrichtigungsberechtigung",
      refreshAccessibility: "Benachrichtigungsberechtigung aktualisieren",
      playSound: "Ton abspielen",
      playSoundHint:
        "Spielen Sie einen Ton ab, wenn eine Desktop-Benachrichtigung eintrifft",
      test: "Testbenachrichtigung",
      testHint: "Senden Sie eine Benachrichtigung mit diesen Einstellungen",
      permissionRequired:
        "Erlauben Sie den Zugriff auf Benachrichtigungen vor dem Testen",
      send: "Senden",
      sending: "Senden...",
      sentTitle: "Testbenachrichtigung gesendet",
      sentDescription:
        "Amble übergab die Benachrichtigung an das Betriebssystem.",
      sendFailedTitle: "Testbenachrichtigung kann nicht gesendet werden",
      scopeHint:
        "Wählen Sie aus, was Sie auf diesem Gerät unterbricht. Ihre anderen Geräte behalten ihre eigenen Einstellungen.",
      info: "Die Benachrichtigungen einer Konversation bleiben still, während sie sichtbar und fokussiert ist. Die Berechtigungen für Systembenachrichtigungen gelten weiterhin.",
      permissionsLink: "Öffnen Sie Berechtigungen",
      mode: {
        title: "Benachrichtigen Sie mich über",
        mine: {
          label: "Nur meine Aufforderungen",
          description:
            "Nur von diesem Gerät gesendete Aufforderungen benachrichtigen Sie, einschließlich Aufforderungen in der Warteschlange. Wählen Sie unten die gewünschten Veranstaltungen aus.",
        },
        all: {
          label: "Alle Aktivitäten",
          description:
            "Alle Eingabeaufforderungen machen Sie darauf aufmerksam, außerdem erfordern Terminals Aufmerksamkeit und Apps, die nicht gestartet werden können. Wählen Sie unten die gewünschten Veranstaltungen aus.",
        },
        off: {
          label: "Aus",
          description:
            "Aktiviert Aktivitätswarnungen auf diesem Gerät. Aktualisierungen, Fehler und Berechtigungsanfragen bleiben in Amble sichtbar.",
        },
      },
      sound: {
        title: "Ton & Test",
      },
      delivery: {
        title: "Lieferstatus",
        disconnected:
          "Schließen Sie diesen Computer erneut an, um die Benachrichtigungsänderungen zu übernehmen.",
        oldHost:
          "Aktualisieren Sie den Amble-Host dieses Computers, um Benachrichtigungseinstellungen zu verwenden.",
      },
      digest: {
        title: "Zusammenfassungen fertigstellen",
        scopeHint:
          "Auf diesem Gerät werden routinemäßig erledigte Arbeiten gruppiert. Ihre anderen Geräte behalten ihre eigenen Einstellungen.",
        enabled: {
          label: "Die Gruppe hat ihre Arbeit beendet",
          hint: "Fasst Benachrichtigungen über abgeschlossene Agenten in einer Zusammenfassung zusammen. Genehmigungsanfragen, Fehler und Terminal-Aufmerksamkeit treffen immer sofort ein.",
        },
        interval: {
          label: "Zusammenfassung alle senden",
          option: "Alle {{minutes}} Minuten",
        },
        summary: {
          title: "{{count}} Abschlüsse",
          more: "+{{count}} mehr",
          truncated:
            "Frühere Hinweise wurden in dieser Zusammenfassung weggelassen.",
        },
      },
    },
    hostSections: {
      projects: "Projekte",
      connections: "Verbindungen",
      agents: "Agenten",
      tools: "Tools und Eingabeaufforderungen",
      agentProfiles: "Agentenprofile",
      metadata: "Metadaten",
      voice: "Sprachmodus",
      workspaces: "Arbeitsbereiche",
      providers: "Anbieter",
      usage: "Verwendung",
      terminals: "Terminals",
      plugins: "Plugins",
      host: "Übersicht",
      daemon: "Dämon",
      startup: {
        label: "Öffnen Sie Amble beim Start",
        hint: "Öffnen Sie Amble, wenn Sie sich an diesem Computer anmelden",
        loading: "Starteinstellung wird geladen...",
        saving: "Sparen...",
        development: "Verfügbar in der installierten Desktop-App",
        approval:
          "Erlauben Sie Amble in macOS Systemeinstellungen > Allgemein > Anmeldeelemente",
        blocked: "Aktivieren Sie Amble in Windows Einstellungen > Apps > Start",
        loadFailed:
          "Die Starteinstellung konnte nicht geladen werden. Versuchen Sie es erneut. (DESKTOP_STARTUP_READ_FAILED)",
        saveFailed:
          "Die Starteinstellung konnte nicht geändert werden. Versuchen Sie es erneut. (DESKTOP_STARTUP_SAVE_FAILED)",
        retry: "Erneut versuchen",
      },
      providerUpdates: {
        title: "Aktualisierungen des Anbieters CLI.",
        label: "Anbieter CLIs automatisch aktualisieren",
        hint: "Überprüfen Sie alle 5 Stunden und installieren Sie Amble-unterstützte Updates auf diesem Computer. Laufende Sitzungen und benutzerdefinierte CLI-Befehle bleiben unverändert.",
        loading: "Die Update-Einstellung dieses Computers wird geladen …",
        saving: "Wird gespeichert …",
        offline:
          "Stellen Sie eine Verbindung zu diesem Computer her, um automatische Updates zu ändern.",
        unavailable:
          "Die Update-Einstellung dieses Computers konnte nicht geladen werden. Stellen Sie die Verbindung wieder her, um es erneut zu versuchen.",
        failed:
          "Automatische Updates konnten nicht gespeichert werden. Versuchen Sie es erneut. (PROVIDER_AUTO_UPDATE_SAVE_FAILED)",
        lastChecked: "Zuletzt überprüft {{time}}.",
        status: {
          updated: "Aktualisiert {{providers}}.",
          upToDate: "Alle unterstützten CLIs sind auf dem neuesten Stand.",
          noneChecked: "Kein installiertes CLI kann ein Update melden.",
          failed:
            "{{provider}} konnte nicht aktualisiert werden. Öffnen Sie Einstellungen > KI & Agenten und aktualisieren Sie es dort. ({{reason}})",
          failedUnknown:
            "Ein Anbieter CLI konnte nicht aktualisiert werden. Öffnen Sie Einstellungen > KI & Agenten und versuchen Sie dort das Update.",
        },
      },
      extensions: "Erweiterungen",
      webAccess: {
        connectionDisabled:
          "Webverbindungen sind deaktiviert. Aktivieren Sie den Webzugriff, um Kopplungslinks und Kontoerkennung zu verwenden.",
        activationFailed:
          "Webverbindungen konnten nicht aktiviert werden. Überprüfen Sie die Relay-Starteinstellungen dieses Computers und versuchen Sie es dann erneut.",
        on: "Webzugriff ist erlaubt. Die Verfügbarkeit des Relais hängt von den Einstellungen und der Verbindung dieses Computers ab.",
        off: "Der Webzugriff ist blockiert. Amble Relay-Verbindungen zu diesem Computer sind deaktiviert.",
        loading: "Webzugriff wird geladen…",
        failed: "Der Host kann nicht erreicht werden.",
        title: "Webzugriff",
        label: "Webzugriff",
        readOnlyOn: "Webzugriff erlaubt",
        readOnlyOff: "Webzugriff blockiert",
        confirmTitle: "Verbindung zum Internet trennen?",
        confirmMessage:
          "Dadurch wird das Relay gestoppt und der Zugriff außerhalb des Netzwerks auf diesen Computer entfernt. Gekoppelte Geräte müssen sich im selben lokalen Netzwerk befinden. Hier können Sie den Webzugriff wieder aktivieren.",
        confirmAction: "Trennen",
      },
      lockedHost: {
        title: "Wenn dieser Computer gesperrt ist",
        label:
          "Ermöglichen Sie die Arbeit von Remote-Agenten im gesperrten Zustand",
        desktopLabel: "Remote-Desktop im gesperrten Zustand zulassen",
        desktopHint:
          "Lassen Sie Geräte mit Desktop-Zugriff den Sperrbildschirm anzeigen und steuern, wenn macOS dies zulässt. Ihr Mac-Passwort ist weiterhin erforderlich. Lassen Sie Amble laufen und Ihr Mac ist wach.",
        locked: "Der Computer ist derzeit gesperrt",
        unlocked: "Der Computer ist derzeit entsperrt",
        loading: "Hoststatus wird geladen…",
        enabled: "Ermöglicht",
        disabled: "Deaktiviert",
        failed: "Der Host kann nicht erreicht werden.",
      },
      mcp: "Tools",
      skills: "Skills",
      integrations: "Verbindungen",
      addons: "Add-ons",
      performance: "Leistung",
      network: "Netzwerk",
      containers: "Container",
      remoteDesktop: "Remotedesktop",
      pairDevice: "Gekoppelte Geräte",
    },
    plugins: {
      gallery: {
        tabs: {
          installed: "Installiert",
          installedCount: "Installiert · {{count}}",
          browse: "Durchsuchen",
        },
        search: {
          installed: "Suche installiert",
          browse: "Plugins durchsuchen",
          clear: "Suche löschen",
        },
        filters: {
          category: "Kategorie",
          allCategories: "Alle Kategorien",
          sort: "Sortieren",
          popular: "Die meisten installiert",
          recent: "Kürzlich aktualisiert",
          name: "Name",
        },
        sections: {
          updates: "Aktualisierungen",
          installed: "Installiert",
          featured: "Hervorgehoben",
          all: "Alle Plugins",
          overview: "Übersicht",
          details: "Details",
        },
        installs: "{{installs}} wird installiert",
        installs_one: "{{installs}} installieren",
        menu: "Weitere Plugin-Aktionen",
        actions: {
          install: "Installieren",
          installing: "Installieren…",
          installed: "Installiert",
          retry: "Erneut versuchen",
          update: "Aktualisieren",
          updating: "Wird aktualisiert …",
          autoUpdate: "Automatisch aktualisieren",
          updateAll: "Alles aktualisieren",
          turnOn: "Einschalten",
          turnOnAll: "Plugins aktivieren",
          turnOff: "Schalten Sie Plugins aus",
          installFromSource: "Von der Quelle installieren",
          submit: "Senden Sie ein Plugin",
          repository: "Repository",
          showMore: "Mehr anzeigen",
          browse: "Durchsuchen Sie Plugins",
          reportBug: "Melden Sie einen Fehler",
          viewOnNpm: "Anzeigen auf npm",
          sponsor: "Sponsor",
          sponsorPlatforms: {
            github: "Sponsor am GitHub",
            kofi: "Unterstützung für Ko-Fi",
            buymeacoffee: "Kauf mir einen Kaffee",
            opencollective: "Sponsor bei Open Collective",
            patreon: "Unterstützung auf Patreon",
            polar: "Sponsor auf Polar",
            liberapay: "Spenden Sie auf Liberapay",
            paypal: "Spenden Sie über PayPal",
          },
        },
        off: {
          title: "Plugins sind am {{host}} deaktiviert",
        },
        empty: {
          noMatches: "Es stimmen keine Plugins überein",
        },
        directory: {
          errorTitle: "Das Plugin-Verzeichnis kann nicht geladen werden",
          update: "Aktualisieren Sie diesen Host, um Plugins zu durchsuchen",
        },
        install: {
          title: "{{name}} installieren?",
          sourceTitle: "Von der Quelle installieren",
          author: "Autor",
          source: "Quelle",
          version: "Version",
          warningTitle: "Läuft mit Ihrem Zugriff auf {{host}}",
          warningDescription:
            "Plugins unterliegen keiner Sandbox. Installieren Sie nur Code, dem Sie vertrauen.",
          turnsOn:
            "Plugins unterliegen keiner Sandbox. Durch die Installation werden auch Plugins aktiviert.",
          reviewNotesWarning:
            "Diese Version enthält {{count}} Rezensionsnotizen. Überprüfen Sie die Scorecard vor der Installation.",
        },
        update: {
          updated: "{{name}} aktualisiert",
          updatedMany: "{{count}} Plugins aktualisiert",
        },
        details: {
          license: "Lizenz",
          updated: "Aktualisiert",
          published: "Veröffentlicht",
          compatibility: "Kompatibilität",
          platforms: "Plattformen",
          platformNames: {
            desktop: "Desktop",
            web: "Web",
            mobile: "Mobile",
            ios: "iOS",
            android: "Android",
          },
          openImage: "Bild öffnen",
          author: "Autor",
          morePlugins: "{{count}} Plugins",
        },
        page: {
          tabs: {
            settings: "Einstellungen",
            overview: "Übersicht",
            scorecard: "Scorecard",
            updates: "Aktualisierungen",
            updatesCount: "Aktualisierungen · {{count}}",
            details: "Details",
          },
          updateHostRequired:
            "Aktualisieren Sie Ihren Amble-Host, um Plugin-Scorecards und den Revisionsverlauf anzuzeigen.",
          scorecard: {
            notice:
              "Automatisierte und KI-gestützte Überprüfung der Version {{version}}. Eine bestandene Bewertung ist keine Sicherheitsgarantie.",
            reviewPolicy: "Überprüfungsrichtlinie",
            health: "Health",
            review: "Überprüfung",
            healthGrades: {
              excellent: "Exzellent",
              good: "Gut",
              fair: "Gerecht",
              low: "Niedrig",
            },
            reviewStatuses: {
              passed: "bestanden",
              passed_with_notes: "Mit Notizen bestanden",
              unreviewed: "Nicht rezensiert",
            },
            signals: {
              hygiene: "Hygiene",
              maintenance: "Wartung",
              responsiveness: "Reaktionsfähigkeit",
              adoption: "Annahme",
            },
            groups: {
              notes: "Überprüfen Sie die Notizen",
              passed: "bestanden",
              capabilities: "Funktionen und Zugriff",
            },
            noIssues:
              "Bei der Überprüfung der Version {{version}} wurden keine Probleme gefunden.",
            notesCount:
              "{{count}} Rezensionsnotizen für Version {{version}} gefunden.",
            unreviewedSummary:
              "Diese Version hat noch keine vollständige strukturierte Überprüfung abgeschlossen.",
            reviewPr: "Rezension PR",
            baselineTitle: "Bewertet am {{date}}",
            baselineBody:
              "Dieser Eintrag hat die Registrierungsprüfung bestanden, bevor strukturierte Scorecards aktiviert wurden.",
          },
          updates: {
            currentPin: "Aktueller Pin",
            githubRelease: "GitHub Veröffentlichung",
            commitSnapshot: "Snapshot festschreiben",
            npmPackage: "npm Paket",
            viewAllReleases: "Alle Veröffentlichungen anzeigen auf GitHub",
            viewRepository: "Repository anzeigen",
          },
          related: {
            title: "Verwandte Plugins",
          },
        },
        missing: "Dieses Plugin ist nicht installiert oder aufgeführt",
      },
      title: "Plugins",
      screens: {
        open: "Öffnen",
        offline:
          "Stellen Sie eine Verbindung zu diesem Host her, um die Plugin-Einstellungen zu öffnen.",
        update:
          "Aktualisieren Sie diesen Host, um Plugin-Einstellungen zu verwenden.",
        unavailable:
          "Dieser Plugin-Einstellungsbildschirm ist nicht verfügbar.",
        backToPlugins: "Zurück zu Plugins",
      },
      clientExecution: {
        promptTitle: "Plugin in dieser App zulassen?",
        promptDescription:
          "Dieses Plugin führt Code ohne Sandbox in Amble aus und kann Ihre verbundenen Hosts erreichen. Erlauben Sie nur Plugins, denen Sie vertrauen.",
        pluginLabel: "Plugin",
        hostLabel: "Gastgeber",
        queueProgress: "{{step}} von {{total}}",
        allow: "Erlauben",
        decline: "Nicht zulassen",
        blockedBadge: "blockiert",
        blockedTitle: "Auf diesem Gerät blockiert",
        blockedDescription:
          "Dieses Plugin läuft auf dem Host, aber sein App-Code ist hier blockiert.",
        surfaceBlocked:
          "Der App-Code für dieses Plugin ist auf diesem Gerät blockiert.",
        allowAction: "Auf diesem Gerät zulassen",
        blockAction: "Auf diesem Gerät blockieren",
        allowedToast: "Erlaubt {{name}} auf diesem Gerät",
        blockedToast: "Blockiert {{name}} auf diesem Gerät",
      },
      trustedTitle: "Plugins sind vertrauenswürdiger Code",
      trustedDescription:
        "Sie laufen auf diesem Host und innerhalb der App ohne Sandboxing. Installieren Sie nur Code, dem Sie vertrauen.",
      globalTitle: "Plugins",
      globalHint: "Globaler Schalter für jedes konfigurierte Plugin",
      sourceLabel: "Plugin-Quelle",
      sourcePlaceholder: "Eigentümer/Slug, Verzeichnis, Git URL oder npm Paket",
      docs: "Dokumente",
      install: "Plugin installieren",
      installing: "Installieren…",
      logs: {
        action: "Protokolle",
        title: "Protokolle: {{name}}",
        loading: "Protokolle werden geladen…",
        refresh: "Aktualisieren",
        refreshing: "Erfrischend…",
        errorTitle: "Plugin-Protokolle können nicht geladen werden",
        empty: "Noch keine Plugin-Ausgabe",
      },
      status: {
        running: "Läuft",
        disabled: "deaktiviert",
        failed: "fehlgeschlagen",
      },
      actions: {
        menu: "Aktionen für {{name}}",
        settings: "Einstellungen",
        reload: "Neu laden",
        reloading: "Neuladen…",
        enable: "Aktivieren",
        enabling: "Aktivieren…",
        disable: "Deaktivieren",
        disabling: "Deaktivieren…",
        remove: "Deinstallieren",
        removing: "Deinstallation…",
      },
      feedback: {
        installed: "Installiert {{name}}",
        reload: "Neu geladen {{name}}",
        enable: "Aktiviert {{name}}",
        disable: "Deaktiviert {{name}}",
        remove: "Deinstalliert {{name}}",
        kept: "Behalten {{name}}",
        globalEnabled: "Plugins aktiviert",
        globalDisabled: "Plugins deaktiviert",
      },
      removeConfirmTitle: "{{name}} deinstallieren?",
      removeConfirmMessage:
        "Der Download und die Einstellungen auf diesem Host werden gelöscht.",
      removeConfirmLocalMessage:
        "Seine Einstellungen werden gelöscht. Sein Ordner bleibt auf der Festplatte.",
      states: {
        offlineTitle: "Plugin-Host ist offline",
        offlineDescription:
          "Stellen Sie erneut eine Verbindung zu diesem Host her, um seine Plugins zu verwalten.",
        updateTitle: "Aktualisieren Sie diesen Host, um Plugins zu verwalten",
        sourceUpdateTitle:
          "Aktualisieren Sie diesen Host, um Plugins zu installieren",
        loading: "Plugins werden geladen…",
        errorTitle: "Plugins können nicht geladen werden",
        retry: "Erneut versuchen",
        empty: "Keine Plugins konfiguriert",
        emptyTool: "Keine Tool-Erweiterungen installiert",
        emptyInterface: "Keine Schnittstellen-Plugins installiert",
      },
      types: {
        all: "Alle",
        tool: "Werkzeugerweiterungen",
        interface: "Schnittstellen-Plugins",
        unknown: "Plugin",
      },
      typeHint:
        "Tool-Erweiterungen fügen Agentenaktionen hinzu. Schnittstellen-Plugins fügen Bildschirme und Steuerelemente hinzu. Both sind vertrauenswürdiger Code.",
      filterLabel: "Typ",
      discover: {
        title: "Entdecken",
        hint: "Durchsuchen Sie Erweiterungen und Community-Plugins. Der Eintrag installiert oder aktiviert keinen Code.",
      },
      details: {
        action: "Details",
        title: "Plugin-Details: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} Agentenaktionen",
        ownerOnly:
          "Agentenaktionen nutzen die Vollzugriffsberechtigung. Entwickler- und reine App-Sitzungen bleiben weiterhin verweigert.",
        trust:
          "Installierte Plugins führen vertrauenswürdigen Code auf diesem Computer aus.",
      },
      sourceHint: "Geben Sie eine Quelle zur Installation ein.",
    },
    metadataGeneration: {
      title: "Metadatengenerierung",
      description:
        "Wählen Sie das Modell und die Anweisungen aus, die Amble für Arbeitsbereichstitel, Zweignamen, Commit-Nachrichten und Pull-Request-Entwürfe verwendet",
      selection: "Modellauswahl",
      automatic: "Automatisch",
      preferred: "Manuell",
      automaticHint: "Amble wählt ein schnell verfügbares Modell",
      preferredHint: "Wählen Sie das Modell aus, das Amble verwendet",
      model: "Modell",
      modelHint:
        "Es wird nur dieses Modell verwendet. Wenn dies fehlschlägt, versucht Amble kein anderes Modell",
      instructions: "Anweisungen",
      instructionsHint:
        "Wird auf alle generierten Metadaten auf diesem Host angewendet",
      instructionsPlaceholder:
        "Beispiel: Schreiben Sie in vereinfachtem Chinesisch. Halten Sie die Formulierungen über Titel und Commits hinweg konsistent. Verwenden Sie keine Bindestriche.",
      docs: "Dokumente",
      saveError: "Die Metadatengenerierung kann nicht aktualisiert werden",
    },
    voice: {
      offline:
        "Stellen Sie eine Verbindung zu diesem Host her, um die Sprache zu konfigurieren.",
      updateHost:
        "Aktualisieren Sie den Host, um die Sprache zu konfigurieren.",
      saveError: "Spracheinstellungen können nicht aktualisiert werden",
      provider: "Anbieter",
      providers: {
        local: "Lokal",
        openai: "OpenAI",
      },
      voice: "Sprachmodus",
      save: "Sichern",
      retry: "Erneut versuchen",
      cancel: "Abbrechen",
      model: "Modell",
      language: "Sprache",
      languagePlaceholder: "Automatische Erkennung",
      setBy: "Wird durch eine Umgebungsvariable auf diesem Computer festgelegt",
      unknownProvider:
        "Aktualisieren Sie die App, um {{provider}} zu konfigurieren.",
      sites: {
        dictationStt: "Speech-to-Text",
        voiceModeStt: "Hört zu",
        voiceModeTts: "Spricht",
      },
      dictation: {
        title: "Diktat",
        enabled: "Diktat",
        enabledHint:
          "Sprechen Sie in das Nachrichtenfeld, anstatt etwas einzugeben",
      },
      voiceMode: {
        title: "Sprachmodus",
        info: "Der Sprachmodus transkribiert, was Sie sagen, und liest die Antworten des Agenten laut vor.",
        enabled: "Sprachmodus",
        enabledHint: "Sprechen Sie freihändig mit Ihren Agenten",
      },
      openai: {
        apiKey: "API-Schlüssel",
        apiKeyHint: "Auf dem Host gespeichert und nie wieder angezeigt.",
        keyPlaceholder: "sk-...",
        savedKeyPlaceholder: "Gespeichert",
        missingKey: "API Schlüssel fehlt",
        baseUrl: "Basis URL",
        baseUrlHint:
          "Für OpenAI-kompatible Server. Leer lassen, um OpenAI zu verwenden.",
      },
      models: {
        loading: "Sprachmodelle werden geladen...",
        loadError: "Lokale Modelle konnten nicht geladen werden",
        none: "Keine Modelle verfügbar",
        downloaded: "Heruntergeladen",
        inUse: "In Verwendung",
        recommended: "Empfohlen",
        download: "Herunterladen",
        downloadAction: "Herunterladen {{label}}",
        downloading: "Herunterladen...",
        downloadingPercent: "Herunterladen von {{percent}}%",
        extracting: "Extrahieren...",
        delete: "Löschen",
        deleteAction: "{{label}} löschen",
        deleteTitle: "{{label}} löschen?",
        deleteMessage:
          "Dadurch wird {{size}} freigegeben. Sie können es später erneut herunterladen.",
        languages: "{{label}} Sprachen",
        moreLanguages: "{{languages}} und {{count}} mehr",
      },
      speed: "Geschwindigkeit",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "Amerikanisches Englisch",
          british: "Britisches Englisch",
          spanish: "Spanisch",
          french: "Französisch",
          hindi: "Hindi",
          italian: "Italienisch",
          japanese: "japanisch",
          portuguese: "Portugiesisch",
          chinese: "chinesisch",
        },
        addonHint:
          "Klingt mit dem Aussprache-Add-on nativ. Ohne sie liest Amble lateinische Texte mit englischer Aussprache und kann keine Hindi-Schrift lesen.",
        unsupportedHint:
          "Japanisch und Chinesisch werden noch nicht unterstützt. Amble liest Text in lateinischer Schrift mit englischer Aussprache und kann diese Schrift nicht lesen.",
        genders: {
          female: "weiblich",
          male: "männlich",
        },
      },
      hostedSection: "Gehostete Stimme",
      hostedNoComputer:
        "Schließen Sie einen Computer an, um dessen gehostetes Sprachkontingent anzuzeigen.",
      hostedUnknown: "Dieser Computer meldet kein Hosted-Voice-Kontingent.",
      hostedUnlimited: "In Ihrem Plan für {{computerName}} enthalten.",
      hostedRemaining: "{{minutes}} Minuten verbleiben für {{computerName}}.",
      hostedExhausted:
        "Für {{computerName}} verbleibt keine gehostete Sprachzeit.",
      permissionRequired:
        "Für Spracheinstellungen ist Computerverwaltungszugriff auf diesem Computer erforderlich.",
      loadError: "Spracheinstellungen konnten nicht geladen werden",
      modeSection: "Sprachmodus",
      dictationSection: "Diktat",
      thisDeviceSection: "Dieses Gerät",
      computerSection: "Computer: {{computerName}}",
      computerSectionNone: "Computer",
      needsUpdate: "Dieser Computer benötigt ein Update",
      ownerRequired:
        "Für die Spracheinstellungen ist Vollzugriff auf diesem Computer erforderlich.",
      offlineLastKnown:
        "Computer offline. Anzeige der zuletzt bekannten Spracheinstellungen; Stellen Sie die Verbindung erneut her, um sie zu ändern.",
      audioSection: "Audio",
      audioReady: "Auf diesem Gerät ist eine Audioausgabe verfügbar.",
      audioUnavailable:
        "Die Audioausgabe ist in diesem Fenster nicht verfügbar.",
      dictationRow: "Diktat",
      dictationRowHint:
        "Diktieren Sie mit der Mikrofontaste in den Komponisten.",
      modeLabel: "Sprachmodus",
      modeHint: "Sprechen Sie mit einem untätigen Agenten des Komponisten.",
      active: "In Verwendung",
      available: "Verfügbar",
      unavailable: "Nicht verfügbar",
      deviceNote:
        "Wenn Sie den Diktier- oder Sprachmodus zum ersten Mal starten, fordert Ihr System den Zugriff auf das Mikrofon an. Nichts wird automatisch aktiviert.",
      testAudio: "Audio testen",
      testAudioHint:
        "Spielen Sie einen kurzen Ton über die Lautsprecher dieses Geräts ab.",
    },
    general: {
      title: "Allgemein",
      sending: "WIRD GESENDET",
      setup: {
        label: "Erstmaliges Setup",
        description:
          "Gehen Sie noch einmal Aussehen, Anbieter, Projekte und Telefonkopplung durch",
        action: "Setup erneut anzeigen",
      },
      botsLayout: {
        label: "Bots-Layout",
        description:
          "Neu ist das neu gestaltete Bots mit Brettern, Kacheln, Räumen und Werkzeugen. Legacy ist das bisherige Layout. Gilt sofort für dieses Gerät.",
        new: "Neu",
        legacy: "Vermächtnis",
      },
      pluginExecutionBypass: {
        label: "Führen Sie Plugins aus, ohne zu fragen",
        description:
          "Jeder verbundene Host kann Plugin-Code in Amble ausführen und Ihre anderen Hosts erreichen",
        confirmTitle: "Plugins ausführen, ohne zu fragen?",
        confirmMessage:
          "Jeder verbundene Host kann Plugin-Code in Amble ausführen und Ihre anderen verbundenen Hosts erreichen. Aktivieren Sie dies nur, wenn Sie jedem Host vertrauen, mit dem Sie eine Verbindung herstellen.",
        confirmAction: "Einschalten",
      },
      browserData: {
        title: "Browserdaten",
        profilesTitle: "Browserprofile",
        siteData: "Cookies und Websitedaten",
        description:
          "Tabs, die dasselbe Profil verwenden, teilen Anmelde- und Site-Daten",
        defaultHint: "Wird von neuen Browser-Registerkarten verwendet",
        defaultWithTabsHint:
          "Wird von neuen Browser-Registerkarten verwendet · {{count}} geöffnet",
        openTabs: "{{count}} geöffnet",
        clear: "Browserdaten löschen",
        clearData: "Daten löschen",
        clearing: "Clearing...",
        profileActions: "Aktionen für {{name}}",
        edit: "Bearbeiten",
        remove: "Entfernen",
        editProfileTitle: "Profil bearbeiten",
        nameLabel: "Name",
        colorLabel: "Farbe",
        confirmTitle: "Browserdaten löschen?",
        confirmMessage:
          "Websites werden abgemeldet und geöffnete Browser-Tabs werden neu geladen.",
        confirmProfileClearTitle: "Daten für {{name}} löschen?",
        confirmProfileClearMessage:
          "Websites werden abgemeldet und geöffnete Tabs mit {{name}} werden neu geladen.",
        confirmRemoveTitle: "Profil {{name}} entfernen?",
        confirmRemoveMessage:
          "Dadurch werden Cookies, Cache und Websitedaten dauerhaft von der Festplatte gelöscht.",
        confirmRemoveWithTabsMessage:
          "Dadurch werden Cookies, Cache und Websitedaten dauerhaft von der Festplatte gelöscht. {{count}} Geöffnete Browser-Registerkarten, die dieses Profil verwenden, werden geschlossen.",
        success: "Browserdaten gelöscht",
        error: "Browserdaten können nicht gelöscht werden",
        removeSuccess: "Entfernt {{name}}",
        removeError: "Das Browserprofil konnte nicht entfernt werden",
      },
      defaultSend: {
        label: "Standardversand",
        descriptions: {
          interrupt:
            "Wenn der Agent ausgeführt wird, unterbricht Enter. Befehls-/Strg+Eingabe-Warteschlangen.",
          steer:
            "Wenn der Agent ausgeführt wird, steuert Enter die aktive Runde. Befehls-/Strg+Eingabe-Warteschlangen.",
          queue:
            "Wenn der Agent ausgeführt wird, geben Sie Warteschlangen ein. Befehl/Strg+Eingabetaste sendet.",
        },
        commandEnterDescriptions: {
          interrupt:
            "Wenn der Agent ausgeführt wird, unterbricht {{modifier}}+Enter. Enter fügt eine neue Zeile ein.",
          steer:
            "Wenn der Agent ausgeführt wird, steuert {{modifier}}+Eingabe die aktive Runde. Enter fügt eine neue Zeile ein.",
          queue:
            "Wenn der Agent ausgeführt wird, {{modifier}}+Enter-Warteschlangen. Enter fügt eine neue Zeile ein.",
        },
        options: {
          interrupt: "Unterbrechen",
          steer: "Nachsteuern",
          queue: "Einreihen",
        },
        nativeHint:
          "Wählen Sie aus, was Send tun soll, während der Agent ausgeführt wird. Tippen Sie zum Absenden auf „Senden“.",
      },
      sendShortcut: {
        label: "Verknüpfung senden",
        options: {
          enter: "Eingeben",
          "mod-enter": "{{modifier}}+Eingabetaste",
        },
      },
      serviceUrls: {
        options: {
          ask: "Fragen",
          inApp: "In Amble",
          external: "Externer Browser",
        },
        label: "Links öffnen",
        description:
          "Wohin gehen URLs von Skripten und Links, die ein neues Fenster in einem Amble Browser-Tab öffnen?",
      },
      terminalScrollback: {
        label: "Terminal-Scrollback",
        description: "Leitungen werden im eingebauten Terminalpuffer gehalten",
        accessibilityLabel: "Terminal-Scrollback-Zeilen",
        error: "Geben Sie eine ganze Zeilenzahl von {{min}} bis {{max}} ein.",
      },
      autoExpandReasoning: {
        label: "Erweitern Sie Ihre Argumentation immer",
        description:
          "Agentendenken und Gedankenkettenblöcke werden standardmäßig vollständig erweitert angezeigt",
      },
      chatDisplay: {
        label: "Chat-Anzeige",
        description:
          "Wie viel von der Arbeit eines Agenten wird im Chat angezeigt?",
        options: {
          full: "Voll",
          collapseToolCalls: "Werkzeugaufrufe ausblenden",
          collapseTurns: "Kollapsdrehungen",
        },
        accessibilityLabel: "Chat-Anzeige: {{value}}",
      },
      language: {
        label: "Sprache",
        description: "App-Sprache",
        options: {
          system: "System",
          ar: "Arabisch",
          en: "Englisch",
          es: "Spanisch",
          fr: "Französisch",
          ja: "japanisch",
          ko: "Koreanisch",
          ptBR: "Brasilianisches Portugiesisch",
          ru: "Russisch",
          zhCN: "Vereinfachtes Chinesisch",
        },
      },
      showThinking: {
        label: "Zeigen Sie Denken",
        description:
          "Fordern Sie Begründungszusammenfassungen an und zeigen Sie diese an, sofern dies unterstützt wird. Anfragen gelten für neue Antworten.",
      },
      syncSection: "Synchronisieren",
      preview: {
        title: "Vorschau",
        scope:
          "Schließen Sie Leerlaufvorschauen und stoppen Sie gehostete Apps auf {{computerName}}. Deaktiviert niemals das automatische Schließen bei Inaktivität.",
        local: "LAN-Leerlaufzeitlimit",
        localHint:
          "Dieser Computer und direkte Verbindungen. Standard: 2 Stunden.",
        relay: "Leerlaufzeitbegrenzung des Relais",
        relayHint: "Verbindungen über Relay. Standard: 30 Minuten.",
        compatibility: "Viewer-Kompatibilität",
        olderViewers:
          "Ältere Zuschauer können ihr eigenes kürzeres Sehlimit behalten. Bei der Hostbereinigung werden diese Einstellungen verwendet. bestehende Paarungen bleiben erhalten.",
        never: "Niemals",
        minutes: "{{count}} Minuten",
        hours_one: "{{count}} Stunde",
        hours_other: "{{count}} Stunden",
        disconnected:
          "Stellen Sie eine Verbindung zu {{computerName}} her, um die Vorschauzeitlimits zu ändern.",
        loading: "Zeitlimits für die Vorschau werden geladen…",
        saving: "Vorschauzeitlimits werden gespeichert…",
        updateRequired:
          "Aktualisieren Sie Amble am {{computerName}}, um die Vorschauzeitlimits zu ändern.",
        ownerRequired:
          "Nur Personen mit Vollzugriff auf {{computerName}} können die Vorschauzeitlimits ändern.",
        saveFailed:
          "Vorschauzeitlimits konnten nicht gespeichert werden. Überprüfen Sie die Computerverbindung und versuchen Sie es erneut. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    diagnostics: {
      title: "Diagnose",
      testAudio: "Audio testen",
      playTest: "Spieltest",
      playing: "Spielen...",
      playbackFailed: "Wiedergabe fehlgeschlagen: {{message}}",
      app: {
        title: "App-Diagnose",
        rowTitle: "App-Diagnose",
        rowHint:
          "Erfassen Sie Verbindungs-, Daemon-, Anbieter-, Desktop- und Protokolldetails",
        run: "Ausführen",
        running: "Diagnose wird ausgeführt...",
        copyLabel: "diagnostisch",
        copyAccessibility: "Diagnose kopieren",
        copyFailed: "Fehler beim Kopieren der Diagnose",
        refreshAccessibility: "Diagnose aktualisieren",
        refreshingAccessibility: "Erfrischende Diagnose",
        progress: {
          client: "Kunde",
          desktop: "Desktop",
        },
      },
      errorHistory: {
        quickUnresolvedCount: "Ungelöst ({{count}})",
        quickAllCount: "Alle Ausgaben ({{count}})",
        title: "Fehlerhistorie",
        rowTitle: "Fehlerverlauf pro Gerät",
        rowHint:
          "Fehler durch Kopplung, Builds, Vorschauen, Berechtigungen und die App selbst",
        emptyHint:
          "Es wurden noch keine Ausfälle registriert. Hier treten Probleme mit ihrer Zeit und ihrem Code auf.",
        open: "Sicht",
        summary: "{{count}} auf {{devices}} Geräten aufgezeichnet",
        latest: "Zuletzt: {{code}} um {{time}}",
        deviceHint: "{{device}} · {{kind}} · {{count}} Einträge",
        entryMeta: "{{severity}} · {{state}} · {{time}}",
        copied: "Fehlerdetails kopiert",
        copiedAll: "Fehlerhistorie kopiert",
        copyFailed: "Der Fehlerverlauf konnte nicht kopiert werden",
        copyAll: "Kopie redigiert",
        clearDeviceLabel: "Klar",
        clearDevice: "Fehlerverlauf für {{device}} löschen",
        clearAll: "Fehlerhistorie löschen",
        filterAll: "Alle",
        filterDevice: "Gerät",
        filterCode: "Code",
        filterResolution: "Status",
        filterDate: "Termin",
        severity: {
          info: "Info",
          warning: "Warnung",
          error: "Fehler",
          fatal: "Tödlich",
        },
        resolution: {
          all: "Alle",
          open: "Öffnen",
          retrying: "Erneuter Versuch",
          resolved: "Erledigt",
          dismissed: "Entlassen",
          superseded: "Abgelöst",
        },
        range: {
          all: "Jederzeit",
          "24h": "Letzte 24 Stunden",
          "7d": "Letzte 7 Tage",
          "30d": "Letzte 30 Tage",
        },
        action: {
          retry: "Erneut versuchen",
          regrant: "Erneut gewähren",
          restart: "Neustart",
          copy: "Kopieren",
          resolve: "Mark hat es gelöst",
          dismiss: "Schließen",
          reopen: "Wieder öffnen",
        },
        followUpRetry: "Wiederholen Sie die fehlgeschlagene Aktion.",
        followUpRegrant:
          "Gewähren Sie den Zugriff unter „Geräte & Zugriff“ erneut.",
        followUpRestart:
          "Starten Sie die fehlgeschlagene App oder den fehlgeschlagenen Dienst neu.",
        recentTitle: "Aktuelle Ausgaben",
        recentSubtitle:
          "Verbindungs- und Zugriffsprobleme anzeigen und beheben.",
        quickAll: "Alle Probleme",
        quickUnresolved: "Ungelöst",
        localSource:
          "Auf diesem Gerät aufgezeichnet. Amble sammelt keine Protokolle von anderen Computern.",
        scopedSource:
          "Es werden nur Probleme aus Ihren freigegebenen Apps angezeigt.",
        whatToDoNext: "Was als nächstes zu tun ist",
        technicalDetails: "Technische Details",
        techCode: "Code",
        techLocalTime: "Ortszeit",
        techReview: "Überprüfen Sie diese Details, bevor Sie sie weitergeben.",
        copyDetails: "Kopieren Sie redigierte Details",
        filtersToggle: "Filter",
        showAll: "Alle {{count}} Probleme anzeigen",
        occurrences: "{{count}} gespeicherte Vorkommen",
        historyTitle: "Vorkommensgeschichte",
        historyHint:
          "Gespeicherte Vorkommen, neueste zuerst. Ältere Aufzeichnungen dürfen nicht mehr aufbewahrt werden.",
        moreOccurrences: "Weitere Vorkommnisse anzeigen",
        techSession: "Sitzung",
        techTransport: "Verbindung",
        howRetry: "So versuchen Sie es erneut",
        howRegrant: "So stellen Sie die Verbindung wieder her",
        howRestart: "So starten Sie neu",
      },
    },
    about: {
      title: "Um",
      appVersion: "App-Version",
      whatsNewHint: "Versionshinweise für jede Version",
      thisDevice: "Dieses Gerät",
      connectedHosts: "Verbundene Hosts",
      offline: "Offline",
      versionDiffers: "Version weicht von diesem Gerät ab",
      releaseChannel: {
        label: "Release-Kanal",
        description:
          "Wechseln Sie zur Beta, um Updates früher zu erhalten und diese mitzugestalten",
        stable: "Stabil",
        beta: "Beta",
      },
      autoUpdate: {
        label: "Automatische Updates",
        options: {
          automatic: "automatisch",
          notify: "Benachrichtigen",
          off: "Aus",
        },
        descriptions: {
          automatic: "Überprüfen und laden Sie Updates im Hintergrund herunter",
          notify:
            "Suchen Sie nach Updates, aber laden Sie sie nur herunter, wenn Sie dies wünschen",
          off: "Überprüfen Sie niemals automatisch. Überprüfen Sie dies nur, wenn Sie auf „Prüfen“ klicken",
        },
      },
      updates: {
        label: "App-Updates",
        readyToInstall: "Bereit zur Installation: {{version}}",
        downloadTitle: "Laden Sie das Desktop-Update herunter",
        downloadMessage:
          "Dadurch wird das Update Amble auf diesen Computer heruntergeladen und installiert",
        downloadConfirm: "Herunterladen und installieren",
        download: "Herunterladen",
        downloadTo: "Herunterladen {{version}}",
        downloading: "Herunterladen...",
        installTitle: "Desktop-Update installieren",
        installMessage: "Dadurch wird Amble auf diesem Computer aktualisiert",
        installConfirm: "Update installieren",
        update: "Aktualisieren",
        updateTo: "Update auf {{version}}",
        installing: "Installieren...",
        check: "Überprüfen",
        checking: "Überprüfung...",
        alertTitle: "Fehler",
        alertMessage:
          "Der Update-Bestätigungsdialog kann nicht geöffnet werden.",
        automaticDownload: "Laden Sie Updates automatisch herunter",
        automaticDownloadDescription:
          "Laden Sie Updates im Hintergrund herunter und wenden Sie sie beim Neustart an Amble",
      },
    },
    appearance: {
      theme: {
        title: "Design",
        accessibilityLabel: "Thema: {{value}}",
        options: {
          light: "Hell",
          dark: "Dunkel",
          zinc: "Zink",
          midnight: "Mitternacht",
          claude: "Claude",
          ghostty: "Geisterhaft",
          pureBlack: "Reines Schwarz",
          auto: "System",
          forest: "Wald",
          teal: "Blaugrün",
          plum: "Pflaume",
          rose: "Rose",
        },
      },
      detailLevel: {
        title: "Detailebene",
      },
      chatOutline: {
        title: "Chat-Navigation",
        description:
          "Sehen Sie sich Ihre Eingabeaufforderungen in der Vorschau an und springen Sie zu früheren Nachrichten",
      },
      sidebar: {
        view: {
          title: "Seitenleistenansicht",
          label: "Sicht",
          default: "Standardansicht",
          unavailable:
            "Die ausgewählte Ansicht ist nicht verfügbar oder deaktiviert. Standardansicht wird angezeigt.",
        },
        header: {
          title: "Kopfzeile",
          description:
            "Wählen Sie aus, welche Elemente oben in der Seitenleiste angezeigt werden und in welcher Reihenfolge",
        },
        footer: {
          title: "Fußzeile",
          description:
            "Wählen Sie aus, welche Zeilen unten in der Seitenleiste angezeigt werden und in welcher Reihenfolge. Wenn Sie ein Projekt hinzufügen, wird die Symbolzeile immer angezeigt",
        },
        moveUp: "Nach oben",
        moveDown: "Nach unten",
        description:
          "Passen Sie die Seitenleiste auf diesem Gerät an. Verwenden Sie die Schalter, um Navigationselemente ein- oder auszublenden, und die Pfeile, um deren Reihenfolge zu ändern.",
      },
      fonts: {
        title: "Schriftarten",
        systemDefault: "Systemstandard",
        interfaceFont: "Schnittstellenschriftart",
        interfaceFontHint:
          "Wird in der gesamten App verwendet. Für den Systemstandard leer lassen",
        interfaceFontAccessibility: "Interface-Schriftfamilie",
        interfaceSize: "Schnittstellengröße",
        interfaceSizeHint:
          "Wird für Navigation, Steuerelemente und Beschriftungen verwendet",
        interfaceSizeAccessibility: "Schriftgröße der Benutzeroberfläche",
        contentSize: "Inhaltsgröße",
        contentSizeHint: "Wird für Chattext verwendet und gerendert Markdown",
        contentSizeAccessibility: "Schriftgröße des Inhalts",
        codeFont: "Codeschriftart",
        codeFontHint:
          "Wird in Code, Diffs und der Terminalausgabe verwendet. Für den Systemstandard leer lassen",
        codeFontAccessibility: "Code-Schriftfamilie",
        codeSize: "Codegröße",
        codeSizeHint:
          "Wird für Code, Unterschiede und Terminalausgabe verwendet",
        codeSizeAccessibility: "Code-Schriftgröße",
        searchPlaceholder: "Schriftarten suchen",
        useCustomFont: "Verwenden",
        searchSizePlaceholder: "Suchgrößen",
      },
      layout: {
        title: "Layout",
        contentWidth: "Inhaltsbreite",
        contentWidthHint: "Breite der Chat-, Composer- und Markdown-Vorschau",
        contentWidthDefault: "Standard",
        contentWidthWide: "Breit",
        contentWidthFull: "Voll",
        contentWidthCustom: "Benutzerdefinierte Breite · {{width}} px",
        pillsPosition: "Pillenposition",
        pillsPositionHint:
          "Wo sich Aufgaben, Subagenten und Änderungen befinden: über dem Composer oder oben im Chat",
        pillsPositionBottom: "Oben Komponist",
        pillsPositionTop: "Oben im Chat",
        contentWidthAccessibility: "Inhaltsbreite in Pixel",
        reset: "Zurücksetzen",
        resetAccessibility: "Inhaltsbreite auf Standard zurücksetzen",
        contentWidthError:
          "Geben Sie eine numerische Inhaltsbreite von {{min}} bis {{max}} Pixel ein.",
      },
      syntax: {
        title: "Syntax",
        highlightTheme: "Thema hervorheben",
        highlightThemeHint: "Farben für Code, unabhängig vom App-Theme",
        highlightThemeAccessibility: "Highlight-Thema: {{value}}",
        previewAccessibility:
          "Live-Vorschau der Inhaltstypografie, des Syntaxthemas und der Codeschriftart",
        previewContent: "Lesbare Inhalts- und Codevorschau",
      },
      composerIndicator: {
        title: "Komponistenindikator",
        label: "Spuren",
        options: {
          "context-and-usage": "Kontext und Verwendung",
          context: "Kontext",
          usage: "Verwendung",
        },
        descriptions: {
          "context-and-usage":
            "Ring: Verwendeter Kontext. Nummer: ausgewählte Kontonutzung.",
          context: "Klingelton und Nummer: Verwendeter Kontext.",
          usage: "Klingelton und Nummer: ausgewählte Kontonutzung.",
        },
      },
      terminal: {
        title: "Terminal",
        scope: "Aussehen auf diesem Gerät.",
        followCodeFont: "Folgen Sie der Codeschriftart",
        followCodeSize: "Befolgen Sie die Codegröße",
        inherit:
          "Lassen Sie ein Feld leer, um dem Thema oder der Codeschriftart zu folgen. Schriftgröße: {{minFontSize}}–{{maxFontSize}}. Farben: #RGB oder #RRGGBB.",
        colors: "Terminalfarben",
        save: "Terminal-Erscheinungsbild speichern",
        reset: "Terminaldarstellung zurücksetzen",
        importTitle: "Geisterhaftes Erscheinungsbild importieren",
        chooseFile: "Wählen Sie die Konfigurationsdatei",
        pasteOnDevice:
          "Fügen Sie unten den Konfigurationstext ein, um ihn auf dieses Gerät zu importieren.",
        configText: "Ghostty-Konfigurationstext",
        review: "Überprüfen Sie den Import",
        changes: "Änderungen gelten",
        noChanges: "Keine unterstützten Darstellungseinstellungen gefunden.",
        unsupported:
          "Zeile {{line}}: {{key}} wird nicht unterstützt und wird übersprungen.",
        applyImport: "Übernehmen Sie das überprüfte Erscheinungsbild",
        preview: "Vorschau des Terminal-Erscheinungsbilds",
        invalidField:
          "Verwenden Sie einen Schriftfamiliennamen, eine Größe von {{minFontSize}} bis {{maxFontSize}} oder eine Hexadezimalfarbe.",
        errors: {
          invalidValue:
            "Zeile {{line}}: ungültiger Darstellungswert. Beheben Sie das Problem vor der Anwendung.",
          invalidLine: "Zeile {{line}}: erwarteter Schlüssel = Wert.",
          tooLarge: "Der Konfigurationstext darf maximal 64 KiB groß sein.",
        },
        status: {
          saved: "Terminal-Erscheinungsbild gespeichert.",
          saveFailed:
            "Das Erscheinungsbild des Terminals konnte nicht gespeichert werden. Ihre Änderungen bleiben erhalten; versuchen Sie es erneut.",
          reviewChanged:
            "Konfigurationstext geändert. Überprüfen Sie es noch einmal, bevor Sie sich bewerben.",
          invalidFields:
            "Korrigieren Sie die markierten Erscheinungsfelder vor dem Speichern.",
          fileFailed:
            "Die ausgewählte Datei konnte nicht gelesen werden. Wählen Sie es erneut aus oder fügen Sie den Text ein.",
          tooLarge: "Der Konfigurationstext darf maximal 64 KiB groß sein.",
        },
        fields: {
          fontFamily: "Terminal-Schriftart",
          fontSize: "Terminal-Schriftgröße",
          background: "Im Hintergrund",
          foreground: "Text",
          cursor: "Cursor",
          cursorAccent: "Cursortext",
          selectionBackground: "Auswahlhintergrund",
          selectionForeground: "Auswahltext",
          black: "ANSI 0 – Schwarz",
          red: "ANSI 1 – Rot",
          green: "ANSI 2 – Grün",
          yellow: "ANSI 3 – Gelb",
          blue: "ANSI 4 – Blau",
          magenta: "ANSI 5 – Magenta",
          cyan: "ANSI 6 – Cyan",
          white: "ANSI 7 – Weiß",
          brightBlack: "ANSI 8 – Helles Schwarz",
          brightRed: "ANSI 9 – Leuchtendes Rot",
          brightGreen: "ANSI 10 – Hellgrün",
          brightYellow: "ANSI 11 – Leuchtendes Gelb",
          brightBlue: "ANSI 12 – Hellblau",
          brightMagenta: "ANSI 13 – Helles Magenta",
          brightCyan: "ANSI 14 – Helles Cyan",
          brightWhite: "ANSI 15 – Helles Weiß",
        },
      },
    },
    shortcuts: {
      dialogTitle: "Schnellbefehle",
      searchPlaceholder: "Suchverknüpfungen",
      unavailableOnMobile: "Tastaturkürzel sind nur auf dem Desktop verfügbar",
      capturePrompt: "Tastenkombination drücken...",
      captureIndexPrompt: "Beenden Sie mit einer Zahl von 1 bis 9.",
      unassigned: "Nicht gesetzt",
      actions: {
        menu: "Aktionen für {{name}}",
        done: "Fertig",
        cancel: "Abbrechen",
        bind: "Binden",
        rebind: "Neu binden",
        clear: "Klar",
        reset: "Auf Standard zurücksetzen",
        resetAll: "Alles zurücksetzen",
        clearSearch: "Suche löschen",
      },
      sections: {
        general: "Allgemein",
        workspaces: "Projekte und Arbeitsbereiche",
        tabsPanes: "Registerkarten und Fenster",
        layout: "Layout",
        agentInput: "Agenteneingabe",
        remoteDesktop: "Remotedesktop",
      },
      help: {
        openProject: "Projekt öffnen",
        newWorkspace: "Neu",
        newWorktree: "Neuer Arbeitsbaum",
        archiveWorkspace: "Archiv-Arbeitsbereich",
        newTab: "Neuer Tab",
        closeCurrentTab: "Aktuelle Registerkarte schließen",
        jumpToWorkspace: "Zum Arbeitsbereich springen",
        switchRecentWorkspace: "Aktuellen Arbeitsbereich wechseln",
        switchRecentWorkspaceReverse:
          "Letzten Arbeitsbereich wechseln (umgekehrt)",
        jumpToTab: "Zur Registerkarte springen",
        previousWorkspace: "Vorheriger Arbeitsbereich",
        nextWorkspace: "Nächster Arbeitsbereich",
        previousTab: "Vorheriger Tab",
        nextTab: "Nächste Registerkarte",
        splitPaneRight: "Geteilter Bereich rechts",
        splitPaneDown: "Geteilter Bereich nach unten",
        focusPaneLeft: "Fokusbereich links",
        focusPaneRight: "Fokusbereich rechts",
        focusPaneUp: "Fokusfenster nach oben",
        focusPaneDown: "Fokusbereich nach unten",
        moveTabLeft: "Tab nach links verschieben",
        moveTabRight: "Tab nach rechts verschieben",
        moveTabUp: "Tab nach oben verschieben",
        moveTabDown: "Tab nach unten verschieben",
        closePane: "Fenster schließen",
        newTerminal: "Neues Terminal",
        searchFiles: "Dateien durchsuchen",
        toggleCommandCenter: "Kommandozentrale umschalten",
        showKeyboardShortcuts: "Tastaturkürzel anzeigen",
        toggleLeftSidebar: "Linke Seitenleiste umschalten",
        toggleRightSidebar: "Explorer-Seitenleiste umschalten",
        toggleBothSidebars: "Schalten Sie beide Seitenleisten um",
        toggleSettings: "Einstellungen umschalten",
        toggleFocusMode: "Fokusmodus umschalten",
        cycleTheme: "Thema „Zyklus“.",
        focusMessageInput: "Fokusnachrichteneingabe",
        toggleModelPicker: "Modellauswahl umschalten",
        cycleEffort: "Zyklusaufwand",
        cycleAgentMode: "Cycle-Agent-Modus",
        toggleVoiceMode: "Sprachmodus umschalten",
        startStopDictation: "Diktat starten/stoppen",
        interruptAgent: "Interrupt-Agent",
        sendMessage: "Nachricht senden",
        queueMessage: "Warteschlangennachricht",
        muteUnmuteVoiceMode:
          "Sprachmodus stummschalten/Stummschaltung aufheben",
        switchProject: "Projekt wechseln",
        closeRemoteDesktop: "Schließen Sie den Remotedesktop",
        exitRemoteDesktopFullscreen: "Verlassen Sie den Vollbildmodus",
      },
      helpNotes: {
        showKeyboardShortcuts:
          "Verfügbar, wenn der Fokus nicht in einem Textfeld oder Terminal liegt.",
        closeRemoteDesktop: "Trennt die fokussierte Remotedesktopsitzung.",
        exitRemoteDesktopFullscreen:
          "Lässt die Verbindung zur Remote-Desktop-Sitzung bestehen.",
      },
    },
    integrations: {
      title: "Integrationen",
      docs: {
        cli: "CLI Dokumente",
        openCli: "Öffnen Sie die Dokumentation CLI.",
      },
      commandLine: {
        title: "Befehlszeile",
        description: "Kontroll- und Skriptagenten von Ihrem Terminal aus",
        accessibilityLabel: "Installieren Sie die Amble CLI",
      },
      beta: "Beta",
      slack: {
        description: "Lesen Sie die Slack Threads, auf die Sie verlinken",
      },
      teams: {
        description:
          "Lesen Sie die Microsoft Teams-Threads, auf die Sie verlinken",
      },
      discord: {
        description:
          "Lesen Sie Discord Servernachrichten und Diskussionen in der Nähe über einen Link",
        tokenLabel: "Bot Token",
        tokenHint:
          "Erstellen Sie einen Discord-Bot, aktivieren Sie die Absicht „Nachrichteninhalt“ und installieren Sie ihn mit „Kanal anzeigen“ und „Nachrichtenverlauf lesen“. Fügen Sie das Bot-Token ein. Speichern speichert den Token; Beim Lesen eines Links wird der Zugriff überprüft.",
      },
      linear: {
        description:
          "Lassen Sie Agenten ein verknüpftes Linear-Problem und seine Kommentare lesen. Getrennt von der Aufgabenverbindung.",
        tokenLabel: "Persönlicher API-Schlüssel",
        tokenHint:
          "Erstellen Sie unter Linear Einstellungen → Sicherheit & Zugriff einen persönlichen API-Schlüssel mit Leseberechtigung für die Teams, die Sie benötigen. Speichern speichert den Schlüssel; Beim Lesen eines Links wird der Zugriff überprüft.",
      },
      github: {
        description:
          "Lesen Sie GitHub Problem- und Pull-Request-Diskussionen über die von Ihnen geteilten Links.",
        tokenLabel: "Persönlicher Zugriffstoken",
        tokenHint:
          "Verwenden Sie ein differenziertes Token für die benötigten Repositorys, wobei Issues und Pull-Anfragen auf schreibgeschützt eingestellt sind. Möglicherweise ist eine Genehmigung der Organisation erforderlich. Diese Verbindung ist unabhängig von der GitHub CLI-Anmeldung.",
      },
      notion: {
        description:
          "Lesen Sie Kurzbeschreibungen und Referenzseiten zu Notion-Projekten über die von Ihnen geteilten Links.",
        tokenLabel: "Internes Verbindungstoken",
        tokenHint:
          "Erstellen Sie eine interne Notion-Verbindung mit aktivierter Option „Inhalt lesen“ und fügen Sie sie dann über das Menü „Verbindungen“ der Seite jeder Seite hinzu. Fügen Sie den Token hier ein. Nur freigegebene Seiten sind lesbar.",
      },
      connection: {
        setupGuide: "Einrichtungsanleitung",
        openSetupGuide: "Öffnen Sie die Einrichtungsanleitung {{provider}}.",
        tokenLabel: "Zugriffstoken",
        tokenPlaceholder: "Fügen Sie Ihr Zugriffstoken ein",
        showToken: "Token anzeigen",
        hideToken: "Token ausblenden",
        tokenHint:
          "Fügen Sie ein Token ein, das der Host zum Lesen von Nachrichten verwenden kann.",
        save: "Sichern",
        saving: "Sparen...",
        saveFailed: "Das Token konnte nicht gespeichert werden.",
        updateHost:
          "Aktualisieren Sie den Host, um Integrationen zu verwalten.",
        saved: "Anmeldedaten gespeichert",
        connected: "Verbunden",
        notConnected: "Nicht verbunden",
        connect: "Verbinden",
        replace: "Token ersetzen",
        disconnect: "Trennen",
        removeFailed: "Die Verbindung konnte nicht getrennt werden.",
      },
      talkToAmble: "Sprich mit Amble",
      connectedServices: "Vernetzte Dienste",
      workInProgress: "In Arbeit",
    },
    permissions: {
      title: "Berechtigungen",
      microphone: "Mikrofon",
      refresh: "Aktualisieren",
      refreshing: "Erfrischend...",
      refreshAccessibility: "Desktop-Berechtigungen aktualisieren",
      actions: {
        granted: "Gewährt",
        request: "Anfrage",
        requesting: "Anfrage...",
      },
    },
    host: {
      password: {
        guidance:
          "Entfernen Sie diesen Host und fügen Sie ihn erneut mit dem Passwort hinzu, nach dem dieser Daemon fragt.",
      },
      appearance: {
        title: "Erscheinungsbild",
        name: {
          label: "Name",
        },
        icon: {
          label: "Symbol",
          accessibilityLabel: "Symbol, {{value}}",
          auto: "automatisch",
          autoDetected: "Automatisch ({{icon}})",
          options: {
            server: "Server",
            laptop: "Laptop",
            desktop: "Desktop",
            mini: "Mini",
            workstation: "Arbeitsplatz",
            cloud: "Wolke",
            container: "Container",
            board: "Einplatinen-PC",
            terminal: "Terminal",
            automatic: "Automatisch (Betriebssystem)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            monitor: "Desktop",
          },
          autoSystem: "Auto (entspricht dem System dieses Computers)",
          upload: "Laden Sie Ihre eigenen hoch…",
          uploadHint: "Eine .ico-Datei, bis zu 1 MB",
          replace: "Bild ersetzen…",
          remove: "Bild entfernen",
          uploaded: "Hochgeladenes Symbol",
          uploading: "Hochladen…",
          errors: {
            HOST_ICON_INVALID:
              "Wählen Sie eine gültige .ico-Datei. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE:
              "Wählen Sie eine .ico-Datei, die kleiner als 1 MB ist. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "Das Symbol konnte nicht hochgeladen werden. Versuchen Sie es erneut. (HOST_ICON_UPLOAD_FAILED)",
          },
        },
        color: {
          label: "Farbe",
          accessibilityLabel: "Farbe, {{value}}",
          options: {
            none: "Standard",
            violet: "Violett",
            sky: "Himmel",
            emerald: "Smaragd",
            orange: "Orange",
            pink: "Pink",
            indigo: "Indigo",
            teal: "Blaugrün",
            red: "Rot",
            amber: "Bernstein",
            blue: "Blau",
          },
        },
        badge: {
          label: "Seitenleistenabzeichen",
          accessibilityLabel: "Seitenleistenabzeichen, {{value}}",
          options: {
            name: "Name",
            icon: "Nur Symbol",
            hidden: "Ausgeblendet",
          },
        },
        preview: {
          workspaceName: "mein-arbeitsbereich",
          hidden: "Versteckt: kein Abzeichen in der Seitenleiste.",
          rowOff:
            "Computerbeschriftungen sind für Seitenleistenzeilen deaktiviert.",
          singleHost:
            "Wird angezeigt, sobald die Seitenleiste über einen zweiten Computer verfügt.",
          label: "Vorschau",
        },
      },
      notFound: "Host nicht gefunden",
      badges: {
        relay: "Relais",
        local: "Lokal",
        remoteSsh: "Fernbedienung SSH",
      },
      connectionKinds: {
        local: "Lokal",
        relay: "Relais",
        tailscale: "Tailscale",
        ssh: "SSH",
        direct: "Direkt",
        routed: "Über",
      },
      connections: {
        title: "Verbindungen",
        removeTitle: "Verbindung entfernen",
        removeMessage:
          "{{name}} entfernen? Dies kann nicht rückgängig gemacht werden.",
        removeAction: "Entfernen",
        removeErrorTitle: "Fehler",
        removeErrorMessage: "Die Verbindung konnte nicht entfernt werden",
        timeout: "Time-out",
        actions: "{{name}} Aktionen",
      },
      pairDevices: {
        rowTitle: "Koppeln Sie ein Gerät",
        title: "Geräte koppeln",
        rowHint:
          "Scannen Sie einen QR-Code oder kopieren Sie einen Link, um Ihr Telefon mit diesem Host zu verbinden",
      },
      skills: {
        sectionTitle: "Skills",
        title: "Amble Fähigkeiten",
        description:
          "Installieren Sie gebündelte Hilfe, Plugins und Orchestrierungskenntnisse",
        docs: "Skills",
        openDocs: "Offene Kompetenzdokumentation",
        unavailable:
          "Stellen Sie eine Verbindung zu diesem Host her, um Orchestrierungskompetenzen zu verwalten",
        unsupported:
          "Aktualisieren Sie diesen Host, um Orchestrierungsfähigkeiten zu verwalten",
        statusFailed:
          "Der Status der Orchestrierungskompetenzen kann nicht überprüft werden.",
        updateFailed:
          "Die Orchestrierungsfähigkeiten können nicht aktualisiert werden.",
        uninstallFailed:
          "Orchestrierungskompetenzen können nicht deinstalliert werden.",
        saveSelectionFailed:
          "Die Auswahl der Orchestrierungskompetenzen konnte nicht gespeichert werden.",
        updateAvailable: "Update verfügbar",
        updateTitle: "Amble Fähigkeiten aktualisieren?",
        uninstallTitle: "Amble Fähigkeiten deinstallieren?",
        uninstallMessage:
          "Entfernt alle Amble Orchestrierungsfähigkeiten von ~/.agents, ~/.claude, ~/.codex auf diesem Host.",
        choose: "Wählen Sie Fähigkeiten",
        chooseAll: "Alle Fähigkeiten",
        chooseAllHint:
          "Lassen Sie alle gebündelten Fertigkeiten installiert, auch die später hinzugefügten.",
        chooseList: "Bungelernte Fähigkeiten",
        chooseEmpty: "Dieser Gastgeber bündelt keine Fähigkeiten.",
        removeTitle: "Abgewählte Fertigkeiten entfernen?",
        removeMessage:
          "{{skills}} wird aus ~/.agents, ~/.claude, ~/.codex und ~/.gemini/config auf diesem Host gelöscht. Alles, was Sie in diesen Skill-Ordnern hinzugefügt haben, wird ebenfalls gelöscht.",
        saveFailed: "Ihre Skill-Auswahl konnte nicht gespeichert werden.",
        actions: {
          update: "Aktualisieren",
          working: "Arbeiten...",
          remove: "Entfernen",
          uninstall: "Deinstallieren",
          save: "Sichern",
          saving: "Sparen...",
          cancel: "Abbrechen",
          install: "Installieren",
          installing: "Installieren...",
          installed: "Installiert",
        },
        operations: {
          add: "Fertigkeit hinzufügen",
          update: "Fertigkeit aktualisieren",
          delete: "Fertigkeit löschen",
        },
        catalog: {
          title: "Skills",
          scope:
            "Installierte und gebündelte Fähigkeiten auf {{computer}}. Projekt-Skill-Ordner liegen außerhalb dieser computerweiten Ansicht.",
          scopeProjects:
            "Kenntnisse auf {{computer}} und in seinen registrierten Projekten. Projektfähigkeiten gelten für Agenten, die in diesem Projekt arbeiten.",
          projectLabel: "Projekt: {{project}}",
          computerLabel: "Computer: {{computer}}",
          unsupported:
            "Aktualisieren Sie diesen Computer, um Fertigkeiten zu durchsuchen und zu bearbeiten.",
          offline:
            "Stellen Sie eine Verbindung zu diesem Computer her, um seine Fähigkeiten anzuzeigen.",
          offlineDraft:
            "Dieser Computer ist offline. Ihr nicht gespeicherter Fertigkeitsentwurf wird zurückgegeben, wenn die Verbindung wiederhergestellt wird.",
          ownerOnly:
            "Nur Personen mit Vollzugriff können die hostweiten Fähigkeiten durchsuchen.",
          search: "Skills durchsuchen",
          refresh: "Aktualisieren",
          clearSearch: "Übersichtliche Skill-Suche",
          allProviders: "Alle Agenten",
          providerFilter: "Fähigkeiten nach Agent filtern: {{provider}}",
          resultCount: "{{shown}} von {{total}} Fertigkeiten",
          resetFilters: "Filter löschen",
          noResults: "Keine Fertigkeiten entsprechen diesen Filtern.",
          loading: "Fertigkeiten werden geladen…",
          loadFailed:
            "Die Fertigkeiten konnten nicht von diesem Computer geladen werden.",
          missing:
            "Dieser Skill ist auf diesem Computer nicht mehr verfügbar. Aktualisieren Sie die Liste.",
          empty: "Keine passenden Fähigkeiten auf diesem Computer.",
          choose:
            "Wählen Sie eine Fertigkeit aus, um deren Anweisungen zu lesen.",
          bundled: "Amble gebündelt",
          userOwned: "Benutzereigentum",
          projectOwned: "Projektbesitz",
          installed: "Installiert",
          available: "Verfügbar",
          detailMeta: "{{source}} · {{providers}}",
          instructions: "Fertigkeitsanweisungen",
          files: "Verwandte Dateien: {{files}}",
          none: "Keine",
          readOnlyAccess:
            "Ihre Verbindung kann Fähigkeiten lesen, sie jedoch nicht ändern.",
          managedHint:
            "Bungeführte Anweisungen werden von Amble verwaltet. Entfernen Sie diesen Skill von Agenten oder bearbeiten Sie Ihre eigene Skill-Kopie.",
          edit: "Anweisungen bearbeiten",
          reload: "Neueste neu laden",
          unsavedDraft:
            "Speichern oder brechen Sie Ihren Entwurf ab, bevor Sie eine andere Fertigkeit auswählen.",
          saveFailed:
            "Fertigkeitsanweisungen konnten nicht gespeichert werden. Ihr Entwurf ist noch hier.",
          conflict:
            "Diese Fähigkeit hat sich am Computer geändert. Ihr Entwurf ist noch hier; Neu laden verwirft es und öffnet die aktuelle Version.",
          removeConflict:
            "Diese Fähigkeit hat sich am Computer geändert. Aktualisieren Sie es, bevor Sie es entfernen.",
          removeTitle: "{{name}} entfernen?",
          removeManagedEffect:
            "Entfernen Sie {{name}} aus den von Amble verwalteten Agenten-Skill-Ordnern auf {{computer}}. Das mitgelieferte Katalogexemplar verbleibt. Der Host bestätigt jeden Ordner, den er löschen möchte.",
          removeUserEffect:
            "Entfernen Sie {{name}}s SKILL.md auf {{computer}}. Die Begleitdateien verbleiben im Skill-Ordner.",
          removeProjectEffect:
            "Entfernen Sie SKILL.md von {{name}} aus dem Projekt {{project}} auf {{computer}}. Die Begleitdateien verbleiben im Skill-Ordner.",
          removeFailed:
            "Der Skill konnte nicht entfernt werden. Aktualisieren Sie und versuchen Sie es erneut.",
        },
        updateFallback:
          "Gebündelte Fertigkeiten mit diesem Host synchronisieren.",
      },
      tools: {
        instructionsTitle: "Anweisungen",
        toolsTitle: "Agenten-Tools",
        pluginNote:
          "Von Plugins hinzugefügte Tools folgen ebenfalls den Enable-Tools",
        updateHostForGroups:
          "Aktualisieren Sie diesen Host, um einzelne Werkzeuggruppen zu konfigurieren",
        groups: {
          orchestration: {
            title: "Orchestrierung",
            hint: "Verwalten Sie Arbeitsbereiche, Agenten, Terminals und Skripte",
          },
          schedules: {
            title: "Zeitpläne",
            hint: "Erstellen und verwalten Sie Zeitpläne und Heartbeats",
          },
          changeRequests: {
            title: "PR zuschauen",
            hint: "Beobachten Sie Pull-Requests und Merge-Requests für Updates",
          },
          browser: {
            title: "Browser",
            hint: "Steuern Sie Amble Browser-Registerkarten, einschließlich des Anmeldestatus. Nur für Agenten aktivieren, denen Sie vertrauen.",
          },
        },
      },
      orchestration: {
        title: "Orchestrierung",
        unavailable:
          "Stellen Sie eine Verbindung zu diesem Host her, um die Orchestrierung zu verwalten",
        enableTools: {
          title: "Aktivieren Sie Amble Tools",
          hint: "Agenten können Arbeitsbäume, Agenten und Zeitpläne verwalten",
          accessibilityLabel: "Injizieren Sie Amble Werkzeuge",
          updateFailed: "Tools können nicht aktualisiert werden.",
        },
        systemPrompt: {
          title: "Systemaufforderung",
          hint: "Fügt allen Agenten eine Systemaufforderung hinzu",
          sheetTitle: "Systemaufforderung anhängen",
          accessibilityLabel: "Systemaufforderung anhängen",
          placeholder: "Halten Sie die Antworten immer prägnant.",
          edit: "Bearbeiten",
          reset: "Zurücksetzen",
          save: "Sichern",
          saving: "Sparen...",
        },
      },
      agents: {
        unavailable:
          "Stellen Sie eine Verbindung zu diesem Host her, um Agenten zu verwalten",
        resumeOnStartup: {
          title: "Setzen Sie die Agenten nach dem Neustart fort",
          info: "Öffnen Sie erneut Agenten, die beim Stoppen des Hosts funktionierten, und senden Sie die Wiederaufnahmeaufforderung. Gilt nach ordnungsgemäßen Neustarts und Abstürzen.",
          hint: "Unterbrochene Arbeit automatisch fortsetzen.",
          prompt: "Aufforderung zum Fortsetzen",
          edit: "Bearbeiten",
          editAccessibilityLabel: "Eingabeaufforderung bearbeiten",
        },
        idleRuntimeCleanup: {
          title: "Geben Sie inaktive Agenten frei",
          hint: "Geben Sie nach einer Stunde Inaktivität Speicherplatz frei.",
          info: "Stoppt den Prozess des Agenten, während das Gespräch weitergeführt wird. Senden Sie eine Nachricht, um fortzufahren.\n\nAktive Arbeit, ausstehende Benachrichtigungen und Sicherheitsüberprüfungen des Anbieters verhindern eine Bereinigung.",
        },
      },
      workspaces: {
        unavailable:
          "Stellen Sie eine Verbindung zu diesem Host her, um Arbeitsbereiche zu verwalten",
      },
      terminalProfiles: {
        unavailable:
          "Stellen Sie eine Verbindung zu diesem Host her, um Terminalprofile zu verwalten",
        sectionTitle: "Terminalprofile",
        editProfile: "Profil bearbeiten",
        addProfileTitle: "Terminalprofil hinzufügen",
        editProfileTitle: "Terminalprofil bearbeiten",
        namePlaceholder: "Claude Code",
        commandPlaceholder: "Claude",
        argsPlaceholder: "--dangerously-skip-permissions",
        nameLabel: "Name",
        commandLabel: "Befehl",
        argsLabel: "Argumente",
        nameRequired: "Name ist erforderlich",
        commandRequired: "Befehl ist erforderlich",
        argsHint:
          "Space-getrennte Argumente, die an den Befehl übergeben werden",
        saving: "Sparen...",
        remove: "Entfernen",
        removeConfirmTitle: "Profil entfernen?",
        removeConfirmMessage: "„{{name}}“ entfernen?",
        moveUp: "Nach oben",
        moveDown: "Nach unten",
        save: "Sichern",
        emptyState:
          "Noch keine Profile. Fügen Sie eines hinzu, um Terminals mit einem bestimmten Befehl zu starten.",
      },
      agentProfiles: {
        sectionTitle: "Agentenprofile",
        sectionDescription:
          "Speichern Sie Agenteneinstellungen, die Sie schnell auswählen können und die Agenten zum Delegieren von Arbeit verwenden können",
        unavailable:
          "Stellen Sie eine Verbindung zu diesem Host her, um Agentenprofile zu verwalten",
        unsupported:
          "Auf diesem Host wird ein Daemon ausgeführt, der noch keine Agentenprofile unterstützt",
        emptyState:
          "Noch keine Profile. Fügen Sie einen hinzu, um Agenten von einem gespeicherten Anbieter und Modell aus zu starten.",
        addProfileTitle: "Agentenprofil hinzufügen",
        newProfile: "Neues Profil",
        editProfile: "Profil bearbeiten",
        editProfileTitle: "Agentenprofil bearbeiten",
        nameLabel: "Name",
        namePlaceholder: "UI-Arbeit",
        iconLabel: "Symbol",
        noIcon: "Keine",
        providerLabel: "Anbieter",
        providerPlaceholder: "Wählen Sie einen Anbieter aus",
        noProviders: "Auf diesem Host sind keine Anbieter verfügbar",
        modelLabel: "Modell",
        noModels: "Dieser Anbieter hat keine Modelle zur Auswahl",
        modeLabel: "Modus",
        noModes: "Dieser Anbieter hat keine Modi zur Auswahl",
        thinkingLabel: "Denkt nach",
        noThinkingOptions: "Dieses Modell hat keine Denkebenen",
        featuresLabel: "Merkmale",
        featureCount: "{{count}} Funktionen",
        featureCountOne: "{{count}}-Funktion",
        systemPromptLabel: "Systemaufforderung",
        systemPromptPlaceholder:
          "Konzentrieren Sie sich auf Layout, Zugänglichkeit und Design-Tokens.",
        systemPromptHint: "Gilt nur für neue Agenten",
        notesLabel: "Wann zu verwenden",
        notesPlaceholder:
          "Verwendung für UI-Arbeiten – Komponenten, Layout und Design-Tokens.",
        notesHint: "Teilt Agenten mit, wann sie dieses Profil auswählen sollen",
        save: "Sichern",
        saving: "Sparen...",
        remove: "Entfernen",
        removeConfirmTitle: "Profil entfernen?",
        removeConfirmMessage: "„{{name}}“ entfernen?",
        moveUp: "Nach oben",
        moveDown: "Nach unten",
        searchPlaceholder: "Suchprofile",
        clearSearch: "Suche löschen",
        noSearchMatches: "Keine Profile stimmen mit „{{query}}“ überein.",
        noRoutingNote: "Keine Notiz",
        duplicate: "Duplizieren",
        copyName: "{{name}} (Kopie)",
        moveToTop: "Nach oben verschieben",
        profileActions: "Aktionen für {{name}}",
        reorderProfile: "{{name}} neu anordnen",
        previousProfile: "Vorheriges Profil",
        nextProfile: "Nächstes Profil",
        chooseModelPlaceholder: "Wählen Sie ein Modell aus",
        searchModelsPlaceholder: "Modelle suchen",
        chooseModelSubtitle: "Wählen Sie ein Modell aus",
        customizeSettings: "Passen Sie die Einstellungen an",
        addRoutingNoteShort: "Fügen Sie eine Notiz hinzu",
        providerOptionsLabel: "{{provider}} Optionen",
        discardTitle: "Änderungen verwerfen?",
        discardMessage:
          "Sie haben nicht gespeicherte Änderungen an diesem Profil.",
        discardConfirm: "Verwerfen",
        columns: {
          profile: "Profil",
          runtime: "Modell & Laufzeit",
          whenToUse: "Wann zu verwenden",
        },
      },
      daemon: {
        runtimeTitle: "Agentenlaufzeit",
        rename: {
          editLabel: "Label bearbeiten",
          title: "Host umbenennen",
          placeholder: "Mein Gastgeber",
          submit: "Umbenennen",
          unsupported:
            "Die Amble-Version dieses Computers kann ihn im Netzwerk nicht umbenennen. Aktualisieren Sie Amble auf diesem Computer und versuchen Sie es dann erneut.",
          offlineNote:
            "Hier umbenannt. Dieser Computer ist offline, daher wurde sein Name im Netzwerk nicht geändert.",
        },
        restart: {
          title: "Starten Sie den Daemon neu",
          hint: "Startet den Daemon-Prozess neu. Die App stellt die Verbindung automatisch wieder her",
          confirm: "Neustart",
          confirmTitle: "Neustart {{name}}",
          confirmMessage:
            "Dadurch wird der Daemon neu gestartet. Agenten, die darauf laufen, werden weitermachen; Die App stellt die Verbindung automatisch wieder her.",
          restarting: "Neustart...",
          unableToReconnectTitle:
            "Es kann keine erneute Verbindung hergestellt werden",
          unableToReconnectMessage:
            "{{name}} ist nicht wieder online gegangen. Bitte überprüfen Sie, ob es neu gestartet wurde.",
          unavailableTitle: "Host nicht verfügbar",
          unavailableMessage:
            "Dieser Host ist nicht verbunden. Warten Sie, bis es online ist, bevor Sie es neu starten.",
          offlineTitle: "Hosten Sie offline",
          offlineMessage:
            "Dieser Host ist offline. Amble verbindet sich automatisch wieder – warten Sie, bis es wieder online ist, bevor Sie es neu starten.",
          requestFailedTitle: "Fehler",
          requestFailedMessage:
            "Die Neustartanforderung konnte nicht gesendet werden. Amble stellt die Verbindung automatisch wieder her. Versuchen Sie es erneut, sobald der Host als online angezeigt wird.",
          closeTerminals: "Starten Sie die Terminals neu und schließen Sie sie",
          closeTerminalsHint:
            "Starten Sie jedes auf diesem Host ausgeführte Terminal neu und schließen Sie es.",
          closeTerminalsConfirmMessage:
            "Dadurch wird der Daemon neu gestartet und alle darauf befindlichen Terminals geschlossen, wodurch die darin ausgeführten Programme beendet werden. Die App stellt die Verbindung automatisch wieder her.",
          dialogFailedMessage:
            "Der Bestätigungsdialog für den Neustart kann nicht geöffnet werden.",
        },
        update: {
          desktopManagedHint:
            "Dieser Daemon wird von Amble Desktop verwaltet. Aktualisieren Sie Amble Desktop auf dem Host.",
          title: "Daemon aktualisieren",
          hint: "Aktualisieren Sie den Daemon auf die neueste Version und starten Sie ihn neu",
          confirm: "Aktualisieren",
          confirmTitle: "Aktualisieren {{name}}",
          confirmMessage:
            "Dadurch wird der Daemon auf die neueste Version aktualisiert und neu gestartet. Laufende Agenten werden kurzzeitig unterbrochen.",
          updating: "Aktualisierung...",
          phaseStarting: "Update wird vorbereitet...",
          phaseDownloading: "Pakete werden heruntergeladen...",
          phaseInstalling: "Installieren...",
          phaseComplete: "Update abgeschlossen, Neustart...",
          unableToReconnectTitle:
            "Es kann keine erneute Verbindung hergestellt werden",
          unableToReconnectMessage:
            "{{name}} war nach der Aktualisierung nicht wieder online. Bitte überprüfen Sie, ob der Daemon neu gestartet wurde.",
          unavailableTitle: "Host nicht verfügbar",
          unavailableMessage:
            "Dieser Host ist nicht verbunden. Warten Sie, bis es online ist, bevor Sie es aktualisieren.",
          offlineTitle: "Hosten Sie offline",
          offlineMessage:
            "Dieser Host ist offline. Warten Sie, bis es wieder online ist, bevor Sie es aktualisieren.",
          requestFailedTitle: "Update fehlgeschlagen",
          requestFailedMessage:
            "Der Daemon konnte nicht aktualisiert werden: {{error}}",
          dialogFailedMessage:
            "Der Update-Bestätigungsdialog kann nicht geöffnet werden.",
        },
        dangerZone: "Gefahrenzone",
        remove: {
          title: "Host entfernen",
          localTitle: "Entfernen Sie die Localhost-Verbindung",
          hint: "Entfernt diesen Host und seine gespeicherten Verbindungen von diesem Gerät",
          localHint:
            "Entfernt localhost von diesem Gerät und stoppt den integrierten Daemon",
          localConfirmTitle:
            "Localhost-Verbindung entfernen und Daemon stoppen?",
          confirmMessage:
            "{{name}} entfernen? Dadurch werden die gespeicherten Verbindungen gelöscht.",
          localConfirmMessage:
            "Dadurch wird die Localhost-Verbindung entfernt, die integrierte Daemon-Verwaltung deaktiviert und der verwaltete Daemon gestoppt. Remote-Hosts bleiben verbunden.",
          errorTitle: "Fehler",
          errorMessage: "Host kann nicht entfernt werden",
          localErrorMessage:
            "Die Localhost-Verbindung konnte nicht entfernt werden",
        },
        repair: {
          title: "Reparieren",
          hint: "Amble versucht es immer wieder von selbst. Reparaturprüfungen jetzt: Die gespeicherten Adressen dieses Computers werden erneut überprüft und bei mit einem Konto gekoppelten Computern wird aktualisiert, wie man ihn erreicht.",
          action: "Reparieren",
          repairing: "Reparieren...",
          retryIn: "Versuchen Sie es in {{seconds}}s erneut",
          connected: "Verbunden über {{route}}.",
          connectedLatency: "Verbunden über {{route}} ({{latency}}).",
          unknownRoute: "die gespeicherte Adresse",
          passwordRequired:
            "Dieser Computer benötigt zum Herstellen einer Verbindung ein Passwort.",
          incorrectPassword:
            "Das gespeicherte Passwort wurde nicht akzeptiert.",
          stillOffline:
            "Immer noch offline. Überprüfen Sie, ob der Computer eingeschaltet ist und Amble ausgeführt wird.",
          error: "Reparatur fehlgeschlagen: {{message}}",
        },
      },
      peerConsent: {
        sectionTitle: "Peer-Koordination",
        sectionHint:
          "Standardmäßig deaktiviert. Angeschlossene Computer können Agenten mit diesem Host koordinieren. Potenziell gefährlich: Ihre Agenten können hier unbeaufsichtigt agieren. Schließen Sie daher nur Computer an, die Sie kontrollieren.",
        enableTitle: "Ermöglichen Sie die Koordination unter Kollegen",
        enableHint:
          "Andere Computer können sich mit diesem Host koordinieren, nachdem Sie sie akzeptiert haben",
        devicesTitle: "Geräte",
        devicesEmpty:
          "Es sind noch keine anderen Computer mit dieser App verbunden.",
        statusConnected: "Verbunden",
        statusPending: "Ich warte auf Ihre Zustimmung",
        connect: "Verbinden",
        accept: "Akzeptieren",
        decline: "Ablehnen",
        remove: "Trennen",
        warning:
          "Potenziell gefährlich: Durch verbundene Computer können die Agenten des jeweils anderen unbeaufsichtigt interagieren. Both Computer müssen die Verbindung akzeptieren.",
        requestToastTitle: "{{host}} möchte eine Verbindung herstellen",
        acceptedTitle: "Verbindung akzeptiert",
        acceptedBody:
          "Akzeptieren Sie die Anfrage auf {{host}}, um die Verbindung abzuschließen.",
        removedTitle: "Verbindung entfernt",
        declined: "Verbindungsanfrage abgelehnt.",
        acceptFailed:
          "Die Anfrage ist nicht mehr verfügbar. Bitten Sie den anderen Computer, erneut eine Verbindung herzustellen.",
        connectFailed:
          "{{host}} konnte nicht erreicht werden. Um die Anfrage anzunehmen, muss es online sein.",
        saveFailed:
          "Die Peer-Koordinationseinstellungen können nicht aktualisiert werden.",
        auditTitle: "Peer-Aktivität",
        auditRefresh: "Aktualisieren",
        auditEmpty: "Noch keine Peer-Aktivität.",
        offline: "Dieser Computer ist offline.",
        failed: "Der Gastgeber lehnte die Anfrage ab.",
      },
      modelOrchestration: {
        crossHost: {
          statusOnline: "Verbunden",
          statusOffline: "Offline",
          sectionTitle: "Angeschlossene Geräte",
          empty:
            "Koppeln Sie einen anderen Computer, um die Arbeit geräteübergreifend zu delegieren",
          approvalRequired: "Benötigt Zugriff",
          coordinatorBadge: "Koordinator",
          enable: "Delegieren an {{host}}",
          noProviders:
            "Verbinden Sie einen Anbieter unter {{host}}, um Modelle auszuwählen",
          offlineHint: "{{host}} ist derzeit nicht verbunden",
          addModel: "Subagentenmodell hinzufügen",
          removeModel: "Subagent {{model}} auf {{host}} entfernen",
          unavailable: "{{model}} ist nicht im Anbieterkatalog von {{host}}",
          workspaceOn: "Arbeitsbereich auf {{host}}",
          sectionHint:
            "Delegieren Sie die Arbeit an Agenten auf Ihren anderen verbundenen Computern",
        },
        saveError:
          "Orchestrierungseinstellungen können nicht gespeichert werden",
        crossHostTask: {
          open: "Führen Sie eine Aufgabe aus",
          openHint: "Starten Sie auf jedem ausgewählten Gerät einen Agenten",
          title: "Führen Sie geräteübergreifend aus",
          run: "Ausführen",
          running: "Beginnt...",
          failed: "Fehlgeschlagen: {{message}}",
          plannedWork: "Geplante Arbeit",
          workerLimit:
            "Entfernen Sie Subagentenmodelle, um innerhalb des Ausführungslimits zu bleiben",
          resultsTitle: "Ergebnisse",
          resultRefresh: "Ergebnisse aktualisieren",
          resultStatus: "Status: {{status}}",
          resultChanges: "Geänderte Dateien",
          resultNoChanges: "Keine Dateiänderungen",
          resultOpen: "Chat öffnen",
          resultOffline: "Host offline – nur Status",
          conflictTitle: "Hier funktioniert ein anderes Gerät",
          conflictRow:
            "{{host}} hält {{claims}} aktive Ansprüche auf dieses Repo und diesen Zweig",
          conflictHint:
            "Beim Fortfahren kann es zu überlappenden Bearbeitungen kommen. Amble wird nie automatisch zusammengeführt.",
          conflictConfirm: "Machen Sie trotzdem weiter",
          problem: {
            "host-not-selected": "Gerät nicht ausgewählt",
            "host-disconnected": "Gerät nicht angeschlossen",
            "empty-prompt": "leere Aufgabe",
            "missing-model": "kein Subagentenmodell",
            "missing-workspace": "Kein Arbeitsbereich ausgewählt",
          },
          taskLabel: "Aufgabe",
          taskPlaceholder: "Beschreiben Sie, was die Computer tun sollen",
          workspaceLabel: "Arbeitsbereich",
          chooseWorkspace: "Wählen Sie einen Arbeitsbereich",
          noWorkspace: "Auf diesem Gerät wurde kein Arbeitsbereich gefunden",
          noTargets: "Schalten Sie unten mindestens einen Computer ein.",
          taskRequired: "Beschreiben Sie, was die Computer tun sollen",
          targetsUnavailable:
            "Verbinden oder genehmigen Sie jeden Computer, den Sie eingeschaltet haben",
          startOnComputers_one: "Beginnen Sie auf einem Computer",
          startOnComputers_other: "Starten Sie auf {{count}} Computern",
          dispatched: "Agent gestartet",
          coordinatorGroupTitle: "Koordinator",
          computersGroupTitle: "Computer erledigen die Arbeit",
          computersGroupHint:
            "Jeder Computer, den Sie einschalten, führt seinen Teil mit seinen eigenen Modellen und seinem eigenen Arbeitsbereich aus",
          planningTitle: "So teilen Sie",
          planningHint:
            "Der Koordinator liest Ihre Aufgabe und teilt sie auf die folgenden Computer auf",
          splitOrchestrate: "Koordinatorpläne",
          splitBroadcast: "Überall die gleiche Aufgabe",
          broadcastHint:
            "Jeder unten aufgeführte Computer erhält die gleiche Aufgabe",
          planningUnavailable:
            "Aktivieren Sie die Orchestrierung und wählen Sie ein Orchestrator-Modell aus, um die Arbeit automatisch aufzuteilen",
          planningWorkspace: "Arbeitsbereich des Koordinators auf {{host}}",
          planning: "Planung...",
          plan: "Vorhaben",
          runPlan: "Laufplan",
          retryFailed: "Nicht abgeschlossene Subagenten erneut versuchen",
          runComplete: "Lauf abgeschlossen",
          runCompleteHint:
            "Starten Sie einen weiteren Lauf, um es erneut zu senden",
          newRun: "Starten Sie einen weiteren Lauf",
          clearPlan: "Klarer Plan",
          orchestratorUnavailable:
            "Der Koordinatorcomputer ist nicht verbunden",
          orchestratorWorkspaceRequired:
            "Wählen Sie einen Koordinator-Arbeitsbereich",
          planInvalid:
            "Der Plan des Koordinators konnte nicht verwendet werden",
          planUnavailable: "Planung fehlgeschlagen: {{message}}",
          orchestratorHostLabel: "Koordinatorcomputer",
          orchestratorHostHint:
            "Welcher angeschlossene Computer plant die Arbeit?",
          mainModelLabel: "Koordinatormodell",
          chooseMainModel: "Wählen Sie ein Modell auf diesem Computer",
          mainModelUnavailable:
            "Dieses Modell ist auf dem ausgewählten Computer nicht verfügbar",
          workerCount_one:
            "{{count}} Helfer auf {{computers}} Computer · Limit {{limit}}",
          workerCount_other:
            "{{count}} Helfer auf {{computers}} Computern · begrenzen {{limit}}",
          saveToSettings: "Als Standard speichern",
          workerDropped:
            "Ein Arbeiter konnte nicht starten; Die anderen Geräte laufen weiter.",
        },
        sectionTitle: "Modellorchestrierung",
        description:
          "Ein Modell plant und übergibt Teile der Arbeit an die anderen von Ihnen ausgewählten Modelle.",
        loading: "Orchestrierungseinstellungen werden geladen...",
        enableTitle: "Verwenden Sie Modellorchestrierung",
        enableHint:
          "Der Orchestrator delegiert die Arbeit an die ausgewählten Subagentenmodelle",
        autoSelectModelsTitle: "Wählen Sie Modelle pro Aufgabe aus",
        autoSelectModelsHint:
          "Für zusätzliche Planung wird möglicherweise etwas mehr Nutzung des Orchestrators benötigt.",
        orchestratorTitle: "Orchestrator-Modell",
        orchestratorHint:
          "Plant die Arbeit und entscheidet, was übergeben werden soll.",
        subAgentsTitle: "Subagentenmodelle",
        subAgentsHint: "Modelle, die Teile der Arbeit übernehmen können.",
        noProviders: "Verbinden Sie einen Anbieter, um Modelle auszuwählen",
        modelUnavailable: "{{model}} ist nicht im Anbieterkatalog enthalten",
        clear: "Klar",
        clearOrchestrator: "Klares Orchestrator-Modell",
        removeSubAgent: "Subagent entfernen {{model}}",
      },
      remoteDesktop: {
        apps: {
          browseTitle: "Apps durchsuchen",
          browseSearch: "Apps suchen...",
          browseLoading: "Suche nach Apps auf diesem Host...",
          browseEmpty:
            "Auf diesem Host wurden keine installierten Apps gefunden.",
          browseNoMatches: "Keine Apps entsprechen Ihrer Suche.",
          browseUnsupported:
            "App-Browsing ist auf diesem Host nicht verfügbar.",
          browseError: "Auf diesem Host konnten keine Apps aufgelistet werden.",
          browseRetry: "Erneut versuchen",
          title: "Streambare Apps",
          projectsLabel: "Projekte",
          projectsHint:
            "Wo diese App in Projektvorschauen angezeigt wird. Der Streaming-Zugriff bleibt gleich.",
          allProjects: "Alle Projekte",
          selectedProjects: "Ausgewählte Projekte",
          searchProjects: "Projekte suchen",
          noProjects: "Keine passenden Projekte auf diesem Computer.",
          chooseProject:
            "Wählen Sie mindestens ein Projekt oder wählen Sie „Alle Projekte“ aus.",
          unavailableProjectName: "Nicht verfügbares Projekt",
          unavailableProjectHint:
            "Gespeicherte ID {{id}}. Deaktivieren Sie das Kontrollkästchen, um es zu entfernen.",
          clearProjectSearch: "Übersichtliche Projektsuche",
          selectedCount_one: "{{count}} ausgewählt",
          selectedCount_other: "{{count}} ausgewählt",
          scopeLabel: "Projekte: {{scope}}",
          scopeOtherProjects: "Nur andere Projekte",
          scopeMore_one: "+{{count}} mehr",
          scopeMore_other: "+{{count}} mehr",
          scopeUnavailable_one: "{{count}} nicht verfügbares Projekt",
          scopeUnavailable_other: "{{count}} nicht verfügbare Projekte",
          empty:
            "Noch keine streambaren Apps. Fügen Sie eine App hinzu, um es zu streamen.",
          edit: "Bearbeiten",
          addTitle: "Streambare App hinzufügen",
          editTitle: "Streambare App bearbeiten",
          kindLabel: "Art",
          targetLabel: "Ziel",
          targetHintUnity:
            "App-Bundle, Launcher oder ausführbare Datei auf dem Host",
          targetHintFile: "Datei- oder Befehlsziel auf dem Host",
          browseAction: "Apps durchsuchen",
          labelLabel: "Label",
          save: "Sichern",
          removeTitle: "Streambare App entfernen?",
          removeMessage: "„{{name}}“ entfernen?",
          removeConfirm: "Entfernen",
          unavailableProject: "Nicht verfügbares Projekt ({{id}})",
        },
        liveStatus: {
          checking: "Bildschirmverfügbarkeit prüfen…",
          connect:
            "Stellen Sie eine Verbindung her, um die Bildschirmfreigabe zu überprüfen",
          failed: "Die Bildschirmprüfung ist fehlgeschlagen",
          busy: "Bildschirm im Einsatz",
          ready: "Bildschirmfreigabe bereit",
          permission: "Bildschirmberechtigung erforderlich",
          disconnected: "Bildschirmfreigabe unterbrochen",
          noScreens: "Kein Bildschirm verfügbar",
          unsupported: "Bildschirmfreigabe wird nicht unterstützt",
          denied: "Desktop-Zugriff verweigert",
          unavailable: "Bildschirm nicht verfügbar",
          connected: "Verbunden",
          offline: "Offline",
        },
        unavailableOffline:
          "Stellen Sie eine Verbindung zu diesem Host her, um den Remote-Desktop zu verwalten",
        unavailableNotInstalled:
          "Remote-Apps sind auf diesem Host nicht verfügbar",
        errors: {
          saveTitle:
            "Remote-Desktop-Einstellungen können nicht gespeichert werden",
          connectionBusy:
            "Die Verbindung zu diesem Computer wurde zurückgesetzt, bevor die Änderung gespeichert wurde. Es wurde nichts geändert. Warten Sie einen Moment und versuchen Sie es erneut. Support-Code: {{code}}",
        },
      },
      cliAgents: {
        title: "Projekt CLIs",
        intro:
          "Speichern Sie ein CLI nach Namen und Befehl, suchen Sie nach Tools auf diesem Computer oder verknüpfen Sie Arbeiten in einem Projekt. Argumente und erweiterte Optionen sind in Terminalprofilen verfügbar.",
        configuredTools: "CLIs gespeichert",
        searchTools: "Suchprojekte CLIs",
        noToolMatches:
          "Keine gespeicherten CLIs stimmen mit dieser Suche überein.",
        noConfiguredTools:
          "Fügen Sie einen CLI nach Name und Befehl hinzu oder suchen Sie einen auf diesem Computer.",
        addProjectCli: "Hinzufügen CLI",
        toolName: "Name",
        commandPrefix: "Befehlspräfix oder ausführbarer Pfad",
        nameRequired:
          "Geben Sie einen Namen für dieses CLI ein (bis zu 80 Zeichen).",
        commandRequired:
          "Geben Sie einen Befehl ein, z. B. Codex, oder einen absoluten ausführbaren Pfad. Fügen Sie Argumente in Terminalprofilen hinzu.",
        saveFailed:
          "Dieses CLI konnte nicht gespeichert werden. Ihre Eingaben bleiben erhalten; versuchen Sie es erneut.",
        saving: "Wird gespeichert …",
        saveCli: "Speichern CLI",
        findTools: "Finden Sie CLIs",
        finding: "Finden…",
        foundTools: "Auf diesem Computer gefunden · nicht hinzugefügt",
        findScope:
          "Überprüft allgemeine CLI-Befehle und Ihre gespeicherten Profile. Gefunden bedeutet, dass die ausführbare Datei vorhanden ist. Anmeldung und Bereitschaft werden nicht überprüft.",
        findCommand:
          "Suchen Sie nach einem anderen Befehl oder ausführbaren Pfad",
        checkCommand: "Befehl finden",
        addFound: "Hinzufügen",
        addNamedCli: "{{name}} hinzufügen",
        noneFound:
          "Keine weiteren CLIs gefunden. Sie können nach einem anderen Befehl suchen oder manuell einen hinzufügen.",
        findFailed:
          "CLI Suche fehlgeschlagen. Wählen Sie „CLIs suchen“, um es noch einmal zu versuchen, oder fügen Sie manuell ein CLI“ hinzu.",
        findPartial: "Einige Befehle konnten nicht überprüft werden.",
        findUnsupported:
          "Aktualisieren Sie Amble auf diesem Computer, um CLIs zu finden. Sie können einen Befehl weiterhin manuell hinzufügen.",
        lastConnected: "Zuletzt verbunden {{time}}",
        otherConnections: "Andere CLI Verbindungen",
        otherConnectionsHint:
          "Offene Amble Terminals und zuvor unterstützte KI-Sitzungen bleiben hier verfügbar.",
        allProfiles: "Alle Terminalprofile",
        browseTools: "Projekt CLIs",
        offline: "Dieser Computer ist offline.",
        unsupported:
          "Dieser Computer unterstützt CLI Arbeitsverbindungen noch nicht.",
        ownerOnly:
          "Nur Personen mit Vollzugriff können CLI mit der Arbeit verbinden.",
        connectExisting: "Vorhandenen Agenten verbinden",
        attachTerminal: "Offene Klemme anbringen",
        refresh: "Aktualisieren",
        workspace: "Wählen Sie Projekt und Arbeitsbereich für diese Aktion",
        noWorkspace:
          "Erstellen Sie einen Arbeitsbereich, bevor Sie einen Agenten verbinden.",
        scope:
          "Nur Agenten in {{project}} / {{workspace}} können diese Zusammenfassung lesen.",
        detected: "Erkannte Anbietersitzungen",
        discoveryHint:
          "Claude-, Codex-, OpenCode- und Pi-Sitzungen werden angezeigt, wenn ihre Anbieter lokale Sitzungsmetadaten offenlegen. Eine erkannte Sitzung ist kein Beweis dafür, dass ihre CLI ausgeführt wird.",
        noneDetected:
          "In diesem Arbeitsbereich wurden keine nicht verbundenen Sitzungen erkannt.",
        openTerminals: "Arbeitsbereichsterminals öffnen",
        terminalHint:
          "Wählen Sie ein Terminal aus, das bereits in diesem Arbeitsbereich geöffnet ist. Amble teilt Ihre Zusammenfassung; Es liest weder die Terminalausgabe noch übernimmt es die Kontrolle.",
        noOpenTerminals:
          "In diesem Arbeitsbereich sind keine nicht verbundenen Terminals geöffnet.",
        discoveryPartial:
          "Einige Anbieter konnten nicht durchsucht werden. Aktualisieren Sie, nachdem Sie die lokale Installation überprüft haben.",
        profile: "Terminalprofil",
        profileHint:
          "Das ausgewählte gespeicherte Profil wird in diesem Arbeitsbereich gestartet. Die Anmeldung, Optionen und Berechtigungen verbleiben beim Tool; Ein Endprozess beweist nicht, dass die Arbeit erfolgreich war.",
        noProfile: "Es ist kein Terminalprofil konfiguriert.",
        setupProvider:
          "Installieren Sie diesen Anbieter oder melden Sie sich bei ihm an",
        installRequiredLocal:
          "Dieses CLI fehlt auf dem ausgewählten Computer. Beenden Sie die Einrichtung Amble und wählen Sie dann erneut „Starten“.",
        installRequiredRemote:
          "Dieses CLI fehlt auf dem ausgewählten Computer. Aktualisieren Sie dort Amble, um das verwaltete Setup zu aktivieren, und wählen Sie dann erneut „Starten“.",
        toolMissing:
          "Dieses Tool fehlt auf dem ausgewählten Computer. Überprüfen Sie das gespeicherte Terminalprofil und die Installation und wählen Sie dann erneut „Starten“.",
        summary: "Mit diesem Arbeitsbereich geteilte Arbeitszusammenfassung",
        summaryInputLabel: "Zusammenfassung der Arbeit",
        summaryPlaceholder: "Woran arbeitet dieses Tool?",
        submitConnect: "Vernetzen Sie sich und teilen Sie Ihre Arbeit",
        submitAttach: "Arbeit anhängen und teilen",
        submitStart: "Beginnen Sie mit der Arbeit und teilen Sie sie",
        connected: "Vernetzte Arbeit",
        noneConnected: "Mit diesem Computer ist keine CLI Arbeit verbunden.",
        offlineUnavailable:
          "Vernetzte Arbeit ist nicht verfügbar, solange dieser Computer offline ist.",
        offlineKnown:
          "Computer offline. Letztes bekanntes Werk anzeigen; Der Status hat sich möglicherweise geändert.",
        offlineStatus: "Host offline · letzter bekannter Status",
        terminalOpen: "Terminal offen; Aufgabenergebnis unbekannt",
        terminalExited: "Terminal verlassen; Aufgabenergebnis unbekannt",
        terminalMissing: "Terminal nicht verfügbar; Aufgabenergebnis unbekannt",
        recent: "Kürzlich aktiv",
        stale: "Abgestanden",
        providerUnavailable: "Anbieter nicht verfügbar",
        sessionMissing: "Sitzung fehlt",
        openTerminal: "Terminal öffnen",
        disconnect: "Trennen",
        disconnectTitle: "CLI Arbeit trennen?",
        disconnectEffect:
          "„{{task}}“ aus dem gemeinsamen Arbeitskontext entfernen? Dadurch wird die {{provider}}-Sitzung oder das Terminal nicht gestoppt oder gesteuert.",
        discoveryFailed:
          "CLI Sitzungserkennung fehlgeschlagen. Aktualisieren Sie, um es erneut zu versuchen.",
        listFailed: "Verbundene CLI Arbeiten konnten nicht geladen werden.",
        refreshFailed: "CLI Arbeit konnte nicht aktualisiert werden.",
        connectFailed: "CLI Agentenverbindung fehlgeschlagen.",
        connectSessionMissing:
          "Diese Sitzung befindet sich nicht mehr im ausgewählten Arbeitsbereich. Aktualisieren Sie die Liste.",
        terminalMissingError:
          "Dieses Terminal ist im ausgewählten Arbeitsbereich nicht mehr geöffnet. Aktualisieren Sie die Liste.",
        connectAlreadyConnected:
          "Diese Sitzung ist bereits verbunden. Aktualisieren Sie die Liste.",
        connectAlreadyManaged:
          "Diese Sitzung ist bereits ein Amble-Agent und benötigt keine separate Verbindung.",
        connectWorkspaceUnavailable:
          "Der ausgewählte Arbeitsbereich ist nicht verfügbar. Wählen Sie einen aktiven Arbeitsbereich.",
        launchSummaryRequired:
          "Fügen Sie eine Arbeitszusammenfassung hinzu, bevor Sie den Agenten starten.",
        launchProfileMissing:
          "Dieses Terminalprofil ist nicht mehr verfügbar. Wählen Sie ein anderes Profil.",
        launchProfileUnsupported: "Wählen Sie ein benanntes Terminalprofil.",
        launchUncertain:
          "Startergebnis ist ungewiss. Überprüfen Sie die verbundene Arbeit und das Workspace-Terminal, bevor Sie es erneut versuchen.",
        disconnectFailed: "CLI Die Arbeit konnte nicht getrennt werden.",
        lookupStatus: {
          found: "Gefunden",
          "not-found": "Nicht gefunden",
          unknown: "Konnte nicht überprüft werden",
        },
        configuredUnverified:
          "Konfiguriertes Profil · Installation nicht überprüft · kein Verbindungsdatum",
        startTerminal: "Projekt starten CLI",
        untitled: "Sitzung ohne Titel",
        lastActivity: "Letzte Aktivität {{time}}",
        projectUnavailable: "Projekt nicht verfügbar",
        workspaceUnavailable: "Arbeitsbereich nicht verfügbar",
      },
      wake: {
        title: "Wecken Sie diesen Computer auf",
        allow: "Remote Wake zulassen",
        sameNetwork: "Muss sich im selben lokalen Netzwerk befinden",
        legacy:
          "Es wurde keine Zugriffsebenenregel gespeichert. Bestehende Aktivierungsberechtigungen pro Gerät gelten weiterhin. Wenn Sie eines der Steuerelemente ändern, werden diese durch diese computerweite Regel ersetzt.",
        loading: "Weckeinstellungen werden geladen…",
        unavailable:
          "Wake-Einstellungen sind nicht verfügbar. Stellen Sie die Verbindung wieder her und versuchen Sie es erneut.",
        offline:
          "Dieser Computer ist offline. Stellen Sie die Verbindung erneut her, um die Aktivierungseinstellungen zu ändern.",
        ownerOnly:
          "Nur Personen mit Vollzugriff können die Weckeinstellungen ändern.",
        saveFailed:
          "Weckeinstellungen konnten nicht gespeichert werden. Stellen Sie die Verbindung wieder her und versuchen Sie es erneut. ({{code}})",
        description:
          "Verwenden Sie ein anderes Gerät im selben lokalen Netzwerk.",
        setup: "Wake-Setup",
        setupRequired: "Erlaube diesem Gerät, {{computer}} aufzuwecken.",
        setupConnect:
          "1. Melden Sie sich auf jedem Gerät an. Stellen Sie eine Verbindung her, während der Computer aktiv ist.",
        setupPermission:
          "2. Unter Einstellungen → Übersicht aktiviert jemand mit Vollzugriff die Option „Fernaktivierung zulassen“.",
        setupLegacyPermission:
          "2. Aktualisieren Sie Amble auf dem Computer, dann aktiviert jemand mit Vollzugriff unter Einstellungen → Übersicht die Option „Fernaktivierung zulassen“.",
        setupHardware:
          "3. Aktivieren Sie Wake-on-LAN in den Firmware- und Netzwerkadaptereinstellungen des Computers.",
        setupRemembered:
          "Das Setup übersteht App-Neustarts. Durch Abmelden oder Entfernen des Kontos wird es gelöscht.",
        setupSleeping:
          "Der schlafende Computer muss die Anmeldung nicht überprüfen.",
      },
      containersUnavailable:
        "Die Amble-Version dieses Computers verfügt über keinen temporären Containerdienst. Aktualisieren Sie Amble auf diesem Computer, um Container zu verwenden.",
    },
    providers: {
      title: "Anbieter",
      addProvider: "Anbieter hinzufügen",
      list: {
        add: "Anbieter",
        updatingTo: "Aktualisierung auf {{version}}...",
      },
      detail: {
        backToProviders: "Zurück zu den Anbietern",
        notOnHost: "Dieser Anbieter ist nicht auf diesem Host",
        enabled: "Ermöglicht",
        unavailableTitle: "{{name}} ist nicht verfügbar",
        troubleshooting: "Fehlerbehebung",
        status: "Anbieterstatus",
        checked: "Geprüft {{time}}",
        diagnosticReport: "Diagnosebericht",
        docs: "Dokumente",
        dangerZone: "Gefahrenzone",
        removeHint: "Löscht diesen Anbieter aus config.json",
      },
      providerDetails: "{{name}} Anbieterdetails",
      enableProvider: "Aktivieren Sie {{name}}",
      unavailable:
        "Stellen Sie eine Verbindung zu diesem Host her, um Anbieter anzuzeigen",
      loading: "Laden...",
      addErrorTitle: "Anbieter konnte nicht hinzugefügt werden",
      updateErrorTitle: "Anbieter konnte nicht aktualisiert werden",
      actions: {
        menu: "{{name}} Aktionen",
        remove: "Anbieter entfernen",
        removing: "Entfernen...",
        setUp: "Einrichten",
        setUpNamed: "{{name}} einrichten",
      },
      remove: {
        confirmTitle: "{{name}} entfernen?",
        confirmMessage:
          "Dadurch wird der Anbietereintrag aus config.json gelöscht. Es kann nicht rückgängig gemacht werden.",
        confirm: "Entfernen",
        errorTitle: "Der Anbieter konnte nicht entfernt werden",
      },
      statuses: {
        disabled: "Deaktiviert",
        loading: "Laden",
        error: "Fehler",
        available: "Verfügbar",
        notInstalled: "Nicht installiert",
        notCheckedWhileDisabled:
          "Wird im deaktivierten Zustand nicht überprüft",
        unavailable: "Nicht verfügbar",
        activated: "Aktiviert",
      },
      models: {
        one: "1 Modell",
        many: "{{count}} Modelle",
        addModel: "Modell hinzufügen",
        addCustomTitle: "Benutzerdefiniertes Modell hinzufügen",
        modelId: "Modell-ID",
        modelIdPlaceholder: "z.B. openai/gpt-5",
        add: "Hinzufügen",
        adding: "Hinzufügen...",
        failedToSave: "Modell konnte nicht gespeichert werden",
        removeModel: "{{id}} entfernen",
        searchPlaceholder: "Modelle suchen",
        loading: "Modelle werden geladen...",
        retry: "Erneut versuchen",
        retrying: "Erneuter Versuch...",
        noSearchMatches: "Keine Modelle entsprechen Ihrer Suche",
        noneDetected: "Keine Modelle erkannt",
        shownInfo:
          "Karierte Modelle werden in der Auswahl zuerst angezeigt. Die Suche findet immer noch den Rest.",
        shownCount: "Angezeigt ({{count}})",
        allShown: "Alle abgebildeten Modelle",
        resetShown: "Zurücksetzen",
        resetShownLabel: "Alle Modelle in der Auswahl anzeigen",
        shownReset: "Alle Modelle werden angezeigt",
        failedToSaveShown:
          "Die angezeigten Modelle konnten nicht gespeichert werden",
        noCustom: "Keine Sondermodelle",
        title: "Modelle",
        custom: "Kundenspezifische Modelle",
        updated: "Aktualisiert {{time}}",
        discovered: "Gefunden",
        hide: "Verstecken",
        show: "Zeigen",
        hideAccessibility: "Verstecke {{name}} vor der Modellauswahl",
        showAccessibility: "Zeigen Sie {{name}} in der Modellauswahl an",
      },
      installation: {
        title: "Installation",
        version: "Version",
        installed: "Installiert",
        notInstalled: "Nicht installiert",
        install: "Installieren",
        checking: "Überprüfung...",
        failed: "Diese Installation konnte nicht überprüft werden",
        updates: "Aktualisierungen",
        upToDate: "Auf dem neuesten Stand",
        updateAvailable: "Update verfügbar",
        updateInstructions: "Anweisungen zum Aktualisieren",
        update: "Aktualisieren",
        updating: "Aktualisierung...",
        updated: "Aktualisiert",
        updateFailed: "Update fehlgeschlagen",
        outputTruncated: "Frühere Ausgaben wurden eingestellt.",
        updatesFailed: "Es konnte nicht nach Updates gesucht werden",
        installInstructions: "Installationsanweisungen",
      },
      diagnostic: {
        title: "Diagnose",
        button: "Diagnose",
        refresh: "Aktualisieren",
        refreshing: "Erfrischend...",
        copyLabel: "diagnostisch",
        copyAccessibility: "Diagnose kopieren",
        copyFailed: "Fehler beim Kopieren der Diagnose",
        refreshAccessibility: "Diagnose aktualisieren",
        refreshingAccessibility: "Erfrischende Diagnose",
        running: "Diagnose wird ausgeführt...",
        none: "Keine Diagnose verfügbar",
        failedToFetch: "Fehler beim Abrufen der Diagnose",
        unknownError: "Unbekannter Fehler",
      },
    },
    project: {
      noEditableTarget:
        "Dieses Projekt kann auf diesem Host nicht bearbeitet werden.",
      backToProjects: "Zurück zu Projekten",
      edit: {
        title: "Projekt bearbeiten",
        name: "Name",
        nameLabel: "Projektname",
        icon: "Symbol",
        chooseImage: "Bild auswählen",
        useAutomatic: "Automatisch verwenden",
        imageUrl: "Bild oder Website URL",
        save: "Änderungen sichern",
        savedToast: "Projekt aktualisiert",
      },
      readFailures: {
        invalidTitle: "paseo.json konnte nicht analysiert werden",
        invalidDescription:
          "Korrigieren Sie die Datei auf der Festplatte und laden Sie sie dann neu.",
        missingTitle: "Dieser Host hat dieses Projekt nicht",
        missingSingleHost:
          "Der ausgewählte Host verfügt über keine Aufzeichnung dieses Projekts.",
        transportTitle: "Paseo.json konnte nicht geladen werden",
        transportFallback: "Der Gastgeber antwortete nicht.",
        failedTitle: "Paseo.json konnte nicht geladen werden",
        failedDescription: "Neu laden, um es erneut zu versuchen.",
      },
      worktree: {
        title: "Worktree-Lebenszyklus-Hooks",
        info: "Befehle, die ausgeführt werden, wenn ein Arbeitsbaum für dieses Projekt erstellt oder abgebaut wird",
        docs: "Dokumente",
        docsTooltip:
          "Weitere Einzelheiten und die für diese Befehle verfügbaren Umgebungsvariablen finden Sie in der Dokumentation",
        setup: "Einrichtung",
        setupAccessibility: "Worktree-Setup-Befehle",
        uncommittedTitle: "Übernehmen Sie paseo.json-Änderungen",
        uncommittedDescription:
          "Neue Arbeitsbäume verwenden das Setup-Skript aus dem von Ihnen ausgewählten Basiszweig.",
        teardown: "Abreißen",
        teardownAccessibility: "Worktree-Teardown-Befehle",
      },
      scripts: {
        title: "Skripte",
        info: "Lang laufende Dienste und einmalige Befehle, die Sie von jedem Agenten in diesem Projekt starten können",
        empty: "Noch keine Skripte.",
        untitled: "Unbenanntes Drehbuch",
        port: "Port {{port}}",
        menuAccessibility: "Skriptmenü öffnen",
        removeTitle: "Skript entfernen?",
        removeMessage: "{{name}} entfernen?",
        removeFallbackName: "dieses Skript",
        name: "Name",
        command: "Befehl",
        nameAccessibility: "Skriptname",
        commandAccessibility: "Skriptbefehl",
        nameRequired: "Name ist erforderlich",
        commandRequired: "Befehl ist erforderlich",
        newScript: "Neues Drehbuch",
        editScript: "Bearbeiten {{name}}",
        runAsService: "Als Dienst ausführen",
        serviceHint:
          "Amble überwacht den Prozess und weist einen verfügbaren Port zu",
        actions: {
          add: "Skript hinzufügen",
          edit: "Bearbeiten",
          remove: "Entfernen",
        },
        nameDuplicate: "Ein Skript mit diesem Namen existiert bereits.",
      },
      metadata: {
        title: "Metadatengenerierung",
        info: "Projektspezifische Anweisungen, die in die KI-Eingabeaufforderungen eingefügt werden, die Amble zum Generieren von Metadaten verwendet – verwenden Sie sie, um die Konventionen Ihres Teams wie Zweigbenennung, Commit-Stil oder PR-Format durchzusetzen",
        branchName: "Filialnamen",
        branchNamePlaceholder:
          "Stellen Sie Zweigen feat/ oder fix/, mb/ für persönliche Zweige voran",
        commitMessage: "Übermitteln Sie Nachrichten",
        commitMessagePlaceholder:
          "Verwenden Sie herkömmliche Commits mit einem Bereich",
        pullRequest: "Pull-Anfragen",
        pullRequestPlaceholder:
          "Beginnen Sie mit einer Zusammenfassung aus einem Absatz und fügen Sie einen Testplanabschnitt hinzu",
      },
      writeFailures: {
        staleTitle: "Konfiguration auf der Festplatte geändert",
        staleDescription:
          "Laden Sie es neu, um vor dem Speichern die neueste paseo.json abzurufen.",
        failedTitle: "Paseo.json konnte nicht gespeichert werden",
        failedDescription:
          "Versuchen Sie es erneut oder laden Sie die neueste Version erneut von der Festplatte.",
      },
      actions: {
        reload: "Neu laden",
        tryAgain: "Erneut versuchen",
        save: "Sichern",
        saved: "Projekt gespeichert",
        saving: "Sparen...",
        cancel: "Abbrechen",
      },
    },
    aiAgents: {
      choosePage: "Seite wählen: {{page}}",
      subtitle:
        "Verknüpfen Sie ein Modellkonto. Wählen Sie den Agenten, der an Ihrem Projekt arbeitet.",
      tabs: {
        connections: "Verbindungen",
        agentSoftware: "Anbieter",
        routing: "Routenführung",
        usage: "Verwendung",
        experiments: "Experimente",
        tools: "Tools",
        toolsAndPrompts: "Tools und Eingabeaufforderungen",
      },
      agentSoftware: {
        yourAgents: "Ihre Agenten",
        yourAgentsHint:
          "Agenten sind Befehlszeilentools, die mit Ihrem Code und Ihren Dateien arbeiten.",
        browseCatalog: "Durchsuchen Sie den Agentenkatalog",
        modelsNote: "In jedem Gespräch werden Modelle ausgewählt.",
        tools: {
          title: "Tools und Berechtigungen",
          description: "Browserzugriff",
        },
        instructions: {
          title: "Anweisungen",
          description: "Benutzerdefinierte Anweisungen und Kontext",
        },
        orchestration: {
          title: "Orchestrierung und angeschlossene Computer",
          description: "Koordinieren Sie Agenten auf Ihren Geräten",
        },
        metadata: {
          title: "Metadatengenerierung",
          description: "Generieren Sie Projektmetadaten mit KI",
        },
      },
      openToolsAndPrompts: "Öffnen Sie „Tools & Eingabeaufforderungen“.",
      readOnlyToolSetup: "Schreibgeschütztes Tool-Setup",
      title: "KI und Agenten",
      groupLabel: "KI und Agenten",
      guidedAdvancedHint:
        "Wechseln Sie in der Darstellung zu „Vollständig“, um alle KI-Einstellungen anzuzeigen.",
      orchestration: {
        navigation: {
          heading: "Wählen Sie einen Abschnitt",
          local: "Wählen Sie Modelle, Arbeiter, Werkzeuge und Anweisungen.",
          "cross-host":
            "Koordinieren Sie Aufgaben und kontrollieren Sie den Zugriff zwischen Computern.",
          "remote-agent":
            "Verwenden Sie Modelle von anderen Computern; Teilen Sie die Modelle dieses Computers.",
        },
        agentSettings: "Tools und Anweisungen für Agenten",
        saveFailed:
          "Diese Einstellung konnte nicht gespeichert werden. Ihre Änderungen bleiben erhalten; versuchen Sie es erneut.",
      },
      connections: {
        actions: "{{name}} Aktionen",
        title: "Verbindungen",
        description:
          "Verbinden Sie die Modellkonten, die Agenten verwenden können",
      },
      tools: {
        search: "Suchwerkzeuge",
        savedCount: "Gespeicherte MCP Server · {{count}}",
        custom: "Benutzerdefiniertes Werkzeug...",
        noMatches: "Keine passenden Werkzeuge",
        clearSearch: "Suche löschen",
        resumeDraft: "Lebenslaufentwurf",
        figmaEligibility: "Figma Berechtigung...",
        title: "Tools",
        subtitle:
          "Lassen Sie Agenten auf {{computer}} andere Apps und Dienste über MCP Server nutzen.",
        appliesAfterSave:
          "Gilt für Agenten, die nach dem Speichern gestartet werden.",
        count: "Werkzeuge · {{count}}",
        add: "Werkzeug hinzufügen",
        addAria: "Werkzeug hinzufügen",
        pasteAConfig: "Fügen Sie eine Konfiguration ein",
        loading: "Werkzeuge werden geladen…",
        offline:
          "Offline – stellen Sie die Verbindung wieder her, um Änderungen vorzunehmen.",
        readOnly: "Nur Personen mit Vollzugriff können Tools ändern.",
        olderHost: "Aktualisieren Sie {{computer}}, um Tools hinzuzufügen.",
        empty: {
          title: "Noch keine Werkzeuge verbunden",
          body: "Verbinden Sie einen MCP-Server, um Agenten die Nutzung einer anderen App zu ermöglichen – wie einer Datenbank, einem Issue-Tracker oder einem Design-Tool.",
        },
        loadError: "Werkzeuge konnten nicht geladen werden. {{diagnostic}}",
        saveError:
          "Dieses Tool konnte nicht gespeichert werden. {{diagnostic}}",
        retry: "Erneut versuchen",
        row: {
          localSubtitle: "Lokaler Befehl · {{command}}",
          remoteSubtitle: "Fernbedienung · {{host}}",
          oauthSignIn: "Anmelden…",
          oauthSignInAgain: "Melden Sie sich erneut an…",
          oauthDisconnect: "Abmelden",
          oauthConnected: "Angemeldet",
          oauthPending: "Beenden Sie die Anmeldung im Browser am {{computer}}…",
          oauthNeedsSignIn: "Anmeldung abgelaufen. Wählen Sie erneut Anmelden.",
          oauthFailed: "Die Anmeldung wurde nicht abgeschlossen ({{code}}).",
          oauthConfirmTitle: "Bei {{name}} anmelden?",
          oauthConfirmBody:
            "Amble öffnet den Browser auf dem Host-Computer, um sich bei {{host}} anzumelden. Überprüfen Sie die Adresse im Browser, bevor Sie sich anmelden.",
          local: "Lokaler Befehl",
          remote: "Remote-Server",
          actions: "{{name}} Aktionen",
          edit: "Bearbeiten",
          duplicate: "Duplizieren",
          remove: "Entfernen",
          removeTitle: "{{name}} entfernen?",
          removeBody:
            "Später gestartete Agenten haben es nicht. Laufende Agenten behalten ihre aktuellen Tools.",
        },
        support: {
          worksWith: "Funktioniert mit {{agents}}.",
          exceptions: "{{agents}} kann noch keine Tools verwenden.",
          none: "{{agents}} kann noch keine Tools verwenden.",
          rowAlwaysLoad: "Always Load wird nur von Claude verwendet.",
        },
        type: {
          localTitle: "Lokaler Befehl",
          localBody: "Führt ein Programm auf {{computer}} (stdio) aus.",
          remoteTitle: "Remote-Server",
          remoteBody: "Verbindet sich mit einem URL (HTTP oder SSE).",
        },
        field: {
          name: "Name",
          nameHint: "Agenten sehen diesen Namen.",
          namePlaceholder: "Github",
          command: "Befehl",
          commandPlaceholder: "npx",
          arguments: "Argumente",
          argumentsHint: "Ein Argument pro Zeile.",
          argumentsPlaceholder: "-y\n@modelcontextprotocol/server-github",
          url: "URL",
          urlHint: "HTTPS, außer localhost.",
          urlPlaceholder: "https://mcp.example.com/mcp",
          transport: "Transport",
          http: "HTTP",
          sse: "SSE",
          env: "Umgebungsvariablen",
          addVariable: "+ Variable hinzufügen",
          headers: "Überschriften",
          addHeader: "+ Kopfzeile hinzufügen",
          secretName: "Name",
          secretValue: "Wert",
          newSecretValue: "Neuer Wert",
          replace: "Ersetzen",
          savedSecret: "Gespeichert",
          revealSecret: "Wert zeigen",
          hideSecret: "Wert verbergen",
        },
        advanced: {
          title: "Erweitert",
          alwaysLoadLabel: "Laden Sie immer die Funktionen dieses Tools",
          alwaysLoadHint:
            "Nur Claude. Überspringt die Werkzeugsuche; verwendet mehr Kontext.",
        },
        trust: {
          local:
            "Dieser Befehl wird unter {{computer}} mit Ihrem Benutzerkonto ausgeführt, wenn ein Agent gestartet wird. Fügen Sie nur Tools hinzu, denen Sie vertrauen.",
        },
        validation: {
          nameRequired: "Geben Sie einen Namen ein.",
          nameInvalid: "Verwenden Sie nur Buchstaben, Zahlen, - und _.",
          nameReserved:
            "„{{name}}“ ist für die eigenen Werkzeuge von Amble reserviert.",
          nameDuplicate:
            "Ein Tool mit dem Namen „{{name}}“ ist bereits vorhanden.",
          commandRequired: "Geben Sie den auszuführenden Befehl ein.",
          urlRequired: "Geben Sie ein URL ein.",
          urlInvalid:
            "Geben Sie einen vollständigen URL ein, einschließlich https://.",
          urlInsecure:
            "Verwenden Sie HTTPS. Einfaches HTTP ist nur für localhost zulässig.",
          secretKeyInvalid:
            "Geben Sie einen gültigen Namen für diesen Eintrag ein.",
          secretValueRequired:
            "Geben Sie einen Wert ein oder entfernen Sie die Zeile.",
        },
        actions: {
          add: "Werkzeug hinzufügen",
          save: "Änderungen sichern",
          cancel: "Abbrechen",
          discardTitle: "Änderungen verwerfen?",
          discardBody: "Ihre Änderungen an diesem Tool gehen verloren.",
          discard: "Verwerfen",
          keepEditing: "Bearbeiten Sie weiter",
          saving: "Wird gespeichert …",
          duplicateName: "{{name}}-Kopie",
        },
        paste: {
          title: "Fügen Sie eine Konfiguration ein",
          body: "Fügen Sie JSON aus den Dokumenten eines Tools ein.",
          placeholder:
            "{\n  „mcpServers“: {\n    „github“: { „command“: „npx“, „args“: [“-y“, „server-github“] }\n  }\n}",
          detected_one: "{{count}} Server gefunden",
          detected_other: "{{count}} Server gefunden",
          addValid_one: "1 Werkzeug hinzufügen",
          addValid_other: "Fügen Sie {{count}} Werkzeuge hinzu",
          transport: {
            local: "Lokaler Befehl",
            http: "Fernbedienung (HTTP)",
            sse: "Remote (SSE)",
          },
          noneValid: "Keine Tools zum Hinzufügen",
          issue: {
            invalidJson: "Das ist nicht gültig JSON.",
            notAnObject: "Erwartet wurde ein JSON-Objekt von Werkzeugen.",
            noServers: "Darin wurden keine Werkzeuge gefunden JSON.",
            unknownShape: "Kein Tool, das diese Version versteht.",
            nameReserved: "Verwendet den reservierten Namen {{name}}",
            missingCommand: "Fehlender Befehl",
            missingUrl: "Fehlt URL",
            conflictsExisting: "Ersetzt Ihr bestehendes „{{name}}“",
          },
        },
      },
    },
    containers: {
      refresh: "Aktualisieren",
      temporaryBadge: "Vorübergehend",
      actions: "Aktionen für {{name}}",
      tabs: {
        running: "Container",
        temporary: "Vorübergehend",
        runningInfo:
          "Jeder Container, den die Laufzeit auf diesem Computer meldet. Neuere Hosts umfassen außerdem gestoppte Container und Lebenszykluskontrollen.",
        temporaryInfo:
          "Auf diesem Computer erstellte Einwegbehälter Amble. Sie stoppen und werden automatisch entfernt.",
      },
      runtime: {
        available: "{{runtime}} verfügbar",
        checking: "Wird geprüft …",
        unavailable: "Keine Containerlaufzeit",
        unavailableMessage:
          "Docker oder Podman fehlt oder ist auf diesem Computer gestoppt.",
        code: "Code: {{code}}",
        checkAgain: "Erneut prüfen",
        setupDocker: "Einrichten Docker",
        unavailableHint:
          "Installieren Sie Docker oder Podman auf diesem Computer.",
      },
      search: {
        placeholder: "Finden Sie einen Container…",
        clear: "Suche löschen",
        empty: "Zu dieser Suche passen keine Container.",
      },
      state: {
        running: "Läuft",
      },
      health: {
        healthy: "Gesund",
        unhealthy: "Ungesund",
        starting: "Gesundheitscheck beginnt",
      },
      details: {
        toggle: "Details anzeigen für {{name}}",
        id: "Container-ID",
        image: "Bild",
        command: "Befehl",
        size: "Größe",
        cpu: "CPU",
        memory: "Gedächtnis",
        created: "Erstellt",
        expires: "Läuft ab",
        ports: "Häfen",
        status: "Status",
      },
      remaining: {
        expiresIn: "Läuft in {{duration}} ab",
        expired: "Abgelaufen",
      },
      remove: {
        menu: "Behälter entfernen…",
        confirmTitle: "Behälter entfernen?",
        confirmMessage:
          "Dadurch wird {{name}} von diesem Computer gestoppt und entfernt.",
        action: "Entfernen",
      },
      tools: {
        title: "{{name}} Werkzeuge",
        logs: "Protokolle",
        inspect: "Überprüfen",
        exec: "Befehl ausführen",
        files: "Durchsuchen Sie Dateien",
        refresh: "Aktualisieren",
        run: "Ausführen",
        list: "Liste",
        read: "Datei lesen",
        command: "Befehl",
        commandPlaceholder: "Geben Sie einen Shell-Befehl ein",
        path: "Containerpfad",
        loading: "Wird geladen …",
        empty: "Keine Ausgabe.",
        error:
          "Das Container-Tool ist fehlgeschlagen. Überprüfen Sie den Containerstatus und versuchen Sie es erneut.",
        truncated:
          "Die Ausgabe wurde gekürzt, um diese Ansicht reaktionsfähig zu halten.",
      },
      manage: {
        start: "Starten",
        stop: "Stoppen",
        restart: "Neustart",
        pause: "Pausieren",
        unpause: "Fortsetzen",
        error:
          "Der Container konnte nicht geändert werden. Überprüfen Sie den aktuellen Status und versuchen Sie es erneut.",
      },
      running: {
        empty: "Keine laufenden Container.",
        loading: "Laufende Container werden geladen…",
        offline:
          "Stellen Sie eine Verbindung zu diesem Computer her, um die ausgeführten Container anzuzeigen.",
        errorLoad:
          "Die Containerliste von diesem Computer konnte nicht gelesen werden. Versuchen Sie es erneut.",
        errorDenied:
          "Dieses Gerät darf keine Container auf diesem Computer anzeigen.",
        errorUnavailable:
          "Docker oder Podman ist auf diesem Computer nicht installiert oder erreichbar.",
      },
      temporary: {
        empty: "Keine temporären Container.",
        offline:
          "Stellen Sie eine Verbindung zu diesem Computer her, um temporäre Container zu verwalten.",
        errorLoad:
          "Temporäre Container konnten nicht geladen werden. Stellen Sie eine erneute Verbindung zu diesem Computer her und versuchen Sie es erneut.",
        errorCreate:
          "Der Container konnte nicht erstellt werden. Überprüfen Sie das Image und die Laufzeit des Computers.",
        errorRemove:
          "Der Container konnte nicht entfernt werden. Versuchen Sie es erneut.",
        errorUnavailable:
          "Auf diesem Computer ist keine Containerlaufzeit verfügbar.",
      },
      list: {
        loading: "Container laden…",
      },
      create: {
        title: "Erstellen Sie einen temporären Container",
        info: "Eine Einwegumgebung zum Testen auf diesem Computer.",
        imageHint:
          "Verwenden Sie ein beliebiges Docker oder Podman-kompatibles Bild.",
        action: "Container erstellen",
        creating: "Erstellen…",
      },
      form: {
        image: "Bild",
        imageRequired: "Geben Sie einen Bildnamen ein.",
        imageInvalid: "Verwenden Sie eine gültige Container-Image-Referenz.",
        name: "Name (optional)",
        namePlaceholder: "amble-tmp-…",
        nameInvalid:
          "Verwenden Sie Buchstaben, Ziffern, Punkte, Bindestriche oder Unterstriche.",
        ttl: "Danach entfernen",
        ttlHint: "Der Behälter stoppt und wird von selbst entfernt.",
        ttlOptions: {
          minutes15: "15 Minuten",
          minutes60: "1 Stunde",
          minutes240: "4 Stunden",
          minutes1440: "24 Stunden",
        },
      },
      subtitle:
        "Überprüfen und steuern Sie Container oder erstellen Sie temporäre Umgebungen auf diesem Computer.",
      scope: "{{name}} – Änderungen hier gelten für diesen Computer",
    },
    addons: {
      title: "Add-ons",
      trustedTitle: "Vertrauenswürdiger Code",
      trustedDescription:
        "Sie laufen auf diesem Host und innerhalb der App ohne Sandboxing. Installieren Sie nur Code, dem Sie vertrauen.",
      empty: "Keine Add-ons konfiguriert",
      discoverHint:
        "Durchsuchen Sie Add-ons, die eine Arbeitsbereichsoberfläche oder einen Editor hinzufügen. Der Eintrag installiert oder aktiviert keinen Code.",
      sourceLabel: "Add-on-Quelle",
      sourcePlaceholder: "Verzeichnis, Git URL oder npm Paket",
      sourceHint: "Geben Sie eine Quelle zur Installation ein.",
      install: "Add-on installieren",
      installing: "Installieren.",
    },
    ambleTools: {
      computerUse: {
        label: "Computernutzung",
        hint: "Agenten können die erlaubten Desktop-Apps auf diesem Computer lesen und bedienen. Amble selbst und seine Genehmigungsaufforderungen werden stets abgelehnt.",
        on: "Ein",
        off: "Aus",
        loading: "Überprüfung...",
        failed:
          "Die Einstellung konnte nicht gelesen werden. Versuchen Sie es erneut von diesem Computer aus.",
        unsupportedOs:
          "Computernutzung erfordert macOS {{version}} oder höher. Aktualisieren Sie diesen Computer, um ihn zu verwenden.",
        helperMissing:
          "Der mitgelieferte Open Computer Use-Helfer fehlt in dieser Installation. Installieren oder aktualisieren Sie Amble neu und versuchen Sie es dann erneut.",
        confirmTitle: "Computernutzung einschalten?",
        confirmMessage:
          "Agenten können auf die von Ihnen auf diesem Computer hinzugefügten Apps klicken und diese eingeben. Fügen Sie nur Apps hinzu, mit denen Sie vertraut sind. Amble selbst und seine Genehmigungsaufforderungen können niemals kontrolliert werden. Stop entzieht jedem Agenten auf diesem Computer die Kontrolle.",
        confirmAction: "Einschalten",
        allowlistLabel: "Zulässige Anwendungen",
        allowlistHint:
          "Ein App-Name pro Zeile, wie in der App-Liste angegeben. Ein Name entspricht einer laufenden Anwendung, niemals einem Fenstertitel.",
        allowlistPlaceholder: "TextEdit\nGoogle Chrome",
        allowlistPlaceholderWindows: "Notizblock\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "Sichern",
        browse: "Apps durchsuchen",
        browseTitle: "Wählen Sie Anwendungen",
        browseSearch: "Suchanwendungen",
        browseLoading: "Auf der Suche nach installierten Anwendungen...",
        browseFailed:
          "Installierte Anwendungen konnten nicht aufgelistet werden. Geben Sie stattdessen die Namen in das Feld ein.",
        browseEmpty: "Zu dieser Suche passen keine Anwendungen.",
        browseOther: "Steht auch auf Ihrer Liste",
        browseDone: "Fertig",
        readOnlyOn: "Ein für diesen Computer",
        readOnlyOff: "Aus auf diesem Computer",
      },
      title: "Amble Werkzeuge",
      description:
        "Integrierte Tools, Anweisungen und Fähigkeiten für Agenten auf diesem Computer.",
      browserAccess: "Browser-Tools",
      relatedSettings: "Zugehörige Werkzeuge",
      externalTools: "Externe Tools (MCP)",
      open: "Öffnen",
    },
    hostGroups: {
      devices: "Computer",
      apps: "arbeit",
      extensions: "Verlängern",
    },
    search: {
      placeholder: "Sucheinstellungen",
      noResults: "Keine Einstellungen gefunden",
      paths: {
        typography: "Typografie",
        advancedTypography: "Fortgeschrittene Typografie",
      },
    },
  },
  workspaceSwitcher: {
    title: "Aktuelle Arbeitsbereiche",
    empty: "Keine aktuellen Arbeitsbereiche",
    hints: {
      cycleKey: "Tab",
      cycle: "Zyklus",
      jump: "springen",
      releaseKey: "Freigeben {{modifier}}",
      switch: "Wechseln",
      cancel: "Abbrechen",
    },
  },
  watchCompanion: {
    title: "Apple Watch",
    status: {
      paired: "Gepaart",
      installed: "Watch-App installiert",
      reachable: "Jetzt erreichbar",
      lastSnapshot: "Letzter Schnappschuss",
      never: "Noch kein Schnappschuss",
      yes: "Ja",
      no: "NEIN",
      unavailable: "Der Uhrenbegleiter ist in diesem Build nicht enthalten.",
    },
    background: {
      title: "Im Hintergrund ausführen",
      hint: "Wählen Sie dies auf der Uhr aus. Standardmäßig deaktiviert. Während die Uhr eingeschaltet ist, kann sie den Status aktualisieren, Anrufe entgegennehmen und ihr Protokoll übermitteln, während die App geschlossen ist. Das Senden und Genehmigen muss noch Amble auf diesem iPhone geöffnet werden.",
    },
    capabilities: {
      title: "Was die Uhr kann",
      voiceNotes: "Sprachnotizen",
      approvals: "Genehmigen Sie eine Warteanfrage",
      fullCommand: "Den vollständigen Befehl anzeigen",
      queuedSend: "Warten Sie auf einen geschäftigen Chat",
      liveCalls: "Live-Anrufe",
      hints: {
        voiceNotes:
          "Aufzeichnungen auf der Uhr und Transkriptionen am Telefon. Nichts wird ohne Überprüfung gesendet.",
        approvals:
          "Einmal zulassen oder ablehnen, wobei die Anfrage erneut überprüft wird, wenn Sie antworten.",
        fullCommand:
          "Der gesamte redigierte Befehl, scrollbar. Zulassen war beim Ausschneiden deaktiviert.",
        queuedSend:
          "Eine Notiz kann auf einen besetzten Chat warten, mit Abbrechen und einem Ablauf von 10 Minuten.",
        liveCalls:
          "Zwei-Wege-Sprachübertragung im Vordergrund über Ihren eigenen Anbieter, sofern aktiviert.",
      },
    },
    ring: {
      title: "Läuten Sie Ihre Uhr",
      agent: "Fordern",
      hint: "Läutet die gekoppelte Uhr für diesen Agenten. Der Anruf beginnt erst, wenn Sie auf der Uhr antworten.",
      action: "Ringuhr",
      none: "Öffnen Sie einen Chat mit einem verbundenen Computer, um die Uhr anzurufen.",
      sent: "Die Uhr klingelt für {{title}}.",
      failed:
        "Die Uhr konnte nicht klingeln. Überprüfen Sie die Verbindung der Uhr.",
    },
    runtime: {
      title: "Host-Sprachlaufzeit",
      host: "Computer",
      status: "Status",
      action: "Optionale Komponente",
      hint: "Gepinnt von SHA-256. Wird erst nach Ihrer Bestätigung installiert und kann jederzeit entfernt werden.",
      install: "Installieren",
      remove: "Entfernen",
      installTitle: "Watch Voice Runtime installieren?",
      installMessage:
        "Installiert die optionale Laufzeit auf {{host}} aus der angehefteten Version. Es kann später entfernt werden.",
      removeTitle: "Watch Voice Runtime entfernen?",
      removeMessage:
        "Watch Calls fallen bis zur erneuten Installation in den Status „Nicht verfügbar“ zurück.",
      installed: "Watch Voice Runtime installiert.",
      removed: "Sprachlaufzeit ansehen entfernt.",
      failed: "Die Watch-Voice-Laufzeitanforderung ist fehlgeschlagen.",
      unavailable:
        "Stellen Sie eine Verbindung zu diesem Computer her, um die Laufzeit zu überprüfen.",
      loading: "Wird geprüft …",
      statusInstalled: "Installiert ({{version}})",
      statusAbsent: "Nicht installiert",
    },
    log: {
      title: "Sehen Sie sich das Problemprotokoll an",
      hint: "Nur Veranstaltungen und Uhrzeiten. Keine Notizen, Titel, Pfade oder Audio.",
      empty: "Es wurden keine Probleme mit der Uhr registriert.",
      summary: "{{events}} Ereignisse, {{size}}",
      share: "Protokoll teilen",
      clear: "Protokoll löschen",
      clearTitle: "Problemprotokoll der Uhr löschen?",
      clearMessage:
        "Dadurch werden die aufgezeichneten Ereignisse von diesem Telefon entfernt.",
      shared: "Sehen Sie sich das freigegebene Problemprotokoll an.",
      shareFailed:
        "Das Überwachungsproblemprotokoll konnte nicht geteilt werden.",
      cleared: "Watch-Problemprotokoll gelöscht.",
    },
  },
  voicePreview: {
    label: "Sprachvorschau",
    hint: "Hören Sie ein kurzes englisches Beispiel in der ausgewählten Stimme und Geschwindigkeit.",
    openAiHint:
      "Hören Sie ein kurzes Beispiel in der ausgewählten Stimme. Es verwendet die auf diesem Computer gespeicherte Taste OpenAI.",
    play: "Abspielen",
    stop: "Stoppen",
    loading: "Vorbereitung der Probe…",
    playing: "Das Sample wird abgespielt…",
    testMessage: {
      label: "Testnachricht",
      change: "Testnachricht ändern",
      title: "Testnachricht ändern",
      field: "Testnachricht",
      reset: "Auf Standard zurücksetzen",
      counter: "{{length}} / {{max}}",
      tooLong: "Beschränken Sie sich auf maximal {{max}} Zeichen.",
      usesDefault: "Es wird die Standardnachricht verwendet.",
    },
    blocked: {
      offline:
        "Dieser Computer ist offline. Schließen Sie es erneut an, um eine Probe anzuhören.",
      saveModel:
        "Speichern Sie, um Stimmen des von Ihnen ausgewählten Modells zu hören.",
      saveOpenAi:
        "Speichern Sie diese OpenAI Änderungen, um diese Stimme zu hören.",
      modelChecking: "Überprüfung des Sprachmodells…",
      modelDownloading: "Das Sprachmodell wird noch heruntergeladen.",
      modelMissing:
        "Das Sprachmodell wurde noch nicht heruntergeladen. Laden Sie es unten herunter.",
    },
    failed: {
      offline:
        "Der Computer ging offline. Schließen Sie es erneut an und versuchen Sie es erneut.",
      outdated:
        "Aktualisieren Sie Amble auf diesem Computer, um Stimmen zu hören.",
      localNotSetUp:
        "Auf diesem Computer ist die lokale Sprachübertragung nicht eingerichtet.",
      openAiNotSetUp:
        "OpenAI Die Stimme ist auf diesem Computer nicht bereit. Überprüfen Sie, ob ein Schlüssel gespeichert ist und der Sprachmodus aktiviert ist.",
      openAiFailed:
        "OpenAI konnte die Probe nicht erstellen. Überprüfen Sie Schlüssel, Adresse und Modell.",
      addon:
        "Das Aussprache-Add-on konnte diese Stimme nicht sprechen. Installieren Sie es erneut auf diesem Computer.",
      playback: "Dieses Gerät konnte das Sample nicht abspielen.",
      host: "Der Computer konnte die Probe nicht erstellen. Versuchen Sie es erneut.",
    },
    replyFailed: {
      message:
        "Diese Antwort konnte nicht laut vorgelesen werden. {{reason}} ({{code}})",
      offline:
        "Der Computer ist offline. Schließen Sie es erneut an und versuchen Sie es erneut.",
      outdated:
        "Aktualisieren Sie Amble auf diesem Computer, um Antworten vorzulesen.",
      localNotSetUp:
        "Auf diesem Computer ist die lokale Sprachübertragung nicht eingerichtet.",
      openAiNotSetUp:
        "OpenAI Die Stimme ist auf diesem Computer nicht bereit. Überprüfen Sie, ob ein Schlüssel gespeichert ist und der Sprachmodus aktiviert ist.",
      openAiFailed:
        "OpenAI konnte diese Antwort nicht sprechen. Überprüfen Sie Schlüssel, Adresse und Modell.",
      addon:
        "Das Aussprache-Add-on konnte diese Stimme nicht sprechen. Installieren Sie es erneut auf diesem Computer.",
      playback: "Dieses Gerät konnte den Ton nicht wiedergeben.",
      host: "Die Stimme des Computers konnte diese Antwort nicht sprechen.",
    },
  },
  botsHeadings: {
    other: "Andere Bots",
    expand: "Zeige {{name}}, {{total}} Bots",
    collapse: "Verstecke {{name}}, {{total}} Bots",
    teamChat: "Öffnen Sie den Team-Chat",
    moveUp: "Nach oben",
    moveDown: "Nach unten",
    settings: "Umbenennen oder löschen",
    inProject: "Im Projekt {{name}}",
    newProject: "Neues Projekt",
    add: "Hinzufügen",
    limit:
      "Sie haben 64 Projekte, die meisten Amble behalten. Löschen Sie einen, um einen weiteren hinzuzufügen.",
    none: "In keinem Projekt",
    hint: "Der Bot ist unter jedem seiner Projekte aufgeführt. Ein Projekt gruppiert Bots und gewährt ihnen keinen Zugriff.",
  },
  replySpeed: {
    setting: "Antwortgeschwindigkeit anzeigen",
    hint: "Zeigt Token pro Sekunde unter einer Antwort an, wenn die Agent-Software diese meldet (Pi, OMP und OpenCode 2). Auf diesem Gerät gespeichert.",
    value: "~{{rate}} tok/s",
    spoken: "Geschrieben mit etwa {{rate}} Token pro Sekunde",
  },
  connectionUsage: {
    backAt: "Zurück bei {{time}}",
    used: "{{percentage}}% verwendet",
  },
  quickAccess: {
    bar: "Schnellzugriffsleiste",
    home: "Heim",
    computers: "Computer",
    manageComputers: "Computer verwalten",
    account: "Konto",
    signedIn: "Angemeldet",
    signedOut: "Nicht angemeldet",
    signIn: "Anmelden",
    accountSettings: "Kontoeinstellungen",
    moreDestinations: "Mehr",
    newChat: "Neu",
    projects: "Projekte",
  },
  cloudUsage: {
    title: "Amble Cloud Nutzung",
    runningTime: "Laufzeit",
    storage: "Lagerung",
    storageHint:
      "Die Festplatte bleibt jetzt erhalten, auch wenn die Computer angehalten sind.",
    hours: "{{used}} Std",
    hoursOfIncluded: "{{used}} von {{included}} Stunden enthalten",
    gib: "{{used}} GiB",
    gibOfIncluded: "{{used}} von {{included}} GiB",
    percentUsed: "{{percent}}% verwendet",
    lastDays: "Letzte {{days}} Tage",
    rollingWindow:
      "Wird über ein fortlaufendes Fenster von {{days}} Tagen gezählt, daher gibt es kein festes Rücksetzdatum. Mit zunehmendem Alter nimmt die Laufzeit ab.",
    unconfirmed:
      "Beinhaltet die Zeit ohne bestätigten Stopp, z. B. wenn der Computer gerade läuft.",
    exhausted: "Die inkludierten Betriebsstunden sind aufgebraucht.",
    updated: "Aktualisiert {{time}}",
    noUsage: "Keine Cloud-Nutzung in den letzten {{days}} Tagen.",
    notIncluded: "Amble Cloud ist nicht in Ihrem aktuellen Plan enthalten.",
    loading: "Cloud-Nutzung wird geladen…",
    unavailable: "Die Cloud-Nutzung ist derzeit nicht verfügbar.",
    stale:
      "Aktualisierung fehlgeschlagen. Zeigt die letzte bekannte Nutzung an.",
    signedOut:
      "Melden Sie sich bei Ihrem Amble-Konto an, um die Cloud-Nutzung anzuzeigen.",
    signInAgain: "Melden Sie sich erneut an, um die Cloud-Nutzung anzuzeigen.",
    refresh: "Aktualisieren",
    refreshLabel: "Cloud-Nutzung aktualisieren",
    openCloud: "Öffnen Sie Amble Cloud",
  },
  modelCatalogue: {
    costLow: "Niedrigere Kosten",
    costHigh: "Höhere Kosten",
    retiresOn: "Geht in den Ruhestand {{date}}",
    retired: "Im Ruhestand",
    remapped: "{{from}} ist im Ruhestand, daher verwendet Amble {{to}}.",
  },
  reactions: {
    react: "Fügen Sie eine Reaktion hinzu",
    remove: "Entfernt Ihre Reaktion",
    yours: "Ihre Reaktion: {{emoji}}",
    agents: "Die Reaktion des Agenten: {{emoji}}",
    failed:
      "Ihre Reaktion konnte nicht gespeichert werden. Versuchen Sie es erneut.",
    names: {
      thumbsUp: "Daumen hoch",
      thumbsDown: "Daumen runter",
      heart: "Herz",
      laugh: "Lachen",
      surprised: "Überrascht",
      sad: "Traurig",
    },
  },
  computerControl: {
    line: "Dieser Agent kontrolliert {{app}} auf {{computer}}",
    lineNoComputer: "Dieser Agent kontrolliert {{app}}",
    pill: "Steuern von {{app}}",
    stopAction: "Stoppen Sie die Steuerung von {{app}} auf {{computer}}",
    stopActionNoComputer: "Hör auf zu kontrollieren {{app}}",
    stop: "Stoppen",
    hint: "Stoppt die Computersteuerung auf diesem Computer. Bei der nächsten Desktop-Aktion jedes Agenten werden Sie erneut gefragt.",
    failed: "Konnte es nicht stoppen. Versuchen Sie es erneut.",
  },
  appBadge: {
    title: "App-Symbol-Abzeichen",
    mode: {
      unread: "Ungelesene Chats",
      needsYou: "Braucht nur dich",
      off: "Aus",
    },
    caption: {
      unread:
        "Zählt die Chats, bei denen eine Antwort, die Sie nicht gesehen haben, oder bei denen eine Genehmigung oder Frage auf Sie wartet.",
      needsYou:
        "Zählt die Chats, die Ihren Input benötigen: Genehmigungen, Fragen und unsichtbare Fehler.",
      off: "Das Symbol von Amble zeigt keine Nummer.",
    },
    closed: {
      title: "Während Amble geschlossen ist",
      ios: "Die Warnungen eines Computers aktualisieren die Nummer. Andere Änderungen und alles, bei dem Warnungen deaktiviert sind, werden angezeigt, wenn Sie Amble öffnen.",
      android:
        "Android markiert das Symbol, während eine Warnung wartet. Die Nummer wird aktualisiert, wenn Sie Amble öffnen.",
    },
    blocked: {
      title: "Die Nummer kann nicht angezeigt werden",
      ios: "Erlauben Sie Benachrichtigungen und Abzeichen für Amble in den iOS-Einstellungen.",
      android:
        "Dieser Launcher zeigt keine Zahlen auf App-Symbolen an oder die Benachrichtigungen von Amble sind deaktiviert.",
    },
    oldHost:
      "Aktualisieren Sie Amble auf diesem Computer, damit seine Warnungen die Nummer aktualisieren können.",
  },
  desktopKeyBar: {
    name: "Tastaturleiste",
    escape: "Flucht",
    tab: "Tab",
    enter: "Eingeben",
    up: "Pfeil nach oben",
    down: "Pfeil nach unten",
    left: "Pfeil nach links",
    right: "Pfeil nach rechts",
    ctrl: "Strg",
    alt: "Alt",
    shift: "Schicht",
    meta: "Meta",
    modifierHint: "Gilt nur für die nächste Taste.",
    metaHint:
      "Windows-Taste auf Windows, Befehl auf einem Mac. Gilt nur für die nächste Taste.",
    pending: "Nächster Schlüssel: {{keys}}",
    paste: "Paste",
    pasteLabel: "Auf dem Computer einfügen",
    pasteHint:
      "Sendet die Einfügeverknüpfung des Computers. Es wird die Zwischenablage des Computers eingefügt, nicht die dieses Geräts.",
    more: "Mehr",
    tools: "Tastaturwerkzeuge",
    toolsHint: "Funktionstasten, Home, Ende, Löschen und Verknüpfungen.",
    showKeyboard: "Tastatur anzeigen",
    hideKeyboard: "Tastatur ausblenden",
    needsControl:
      "Übernehmen Sie die Kontrolle, um die Tastaturleiste zu verwenden.",
    needsConnection:
      "Die Tastaturleiste ist verfügbar, wenn der Desktop angeschlossen und betriebsbereit ist.",
    sendFailed:
      "Tastatureingabe konnte nicht gesendet werden. Stellen Sie die Verbindung wieder her, um es erneut zu versuchen.",
    sendDenied:
      "Die Tastaturleiste ist nicht verfügbar. Überprüfen Sie die Verbindungs- und Steuerungsberechtigung.",
  },
  recoveredDatabase: {
    title: "Amble hat seine gespeicherten Daten wiederhergestellt",
    partial:
      "Amble konnte seine Datenbank nicht lesen und hat daher eine neue gestartet. Wiederhergestellt: {{restored}}. Konnte nicht gelesen werden: {{unreadable}}.",
    nothing:
      "Amble konnte seine Datenbank nicht lesen und hat daher eine neue gestartet. In der alten Datei konnte nichts gelesen werden.",
    copy: "Eine unberührte Kopie befindet sich bei {{path}}. Amble löscht es nie.",
  },
  helpCenter: {
    browseTopics: "Themen durchsuchen",
    allTopics: "Alle Themen",
    expandAll: "Erweitern Sie die Antworten",
    collapseAll: "Antworten einklappen",
    articleCount: "Artikel: {{count}}",
    results: "Ergebnisse: {{count}}",
    noResultsHint:
      "Probieren Sie eine Funktion oder Aktion aus, z. B. Verbinden, Vorschau, Modellieren oder Veröffentlichen.",
    recovery: "Wenn Sie Hilfe benötigen",
    englishDetails:
      "Ausführliche Anleitungen sind derzeit auf Englisch verfügbar. Vorhandene übersetzte Antworten bleiben verfügbar.",
    categories: {
      start: "Erste Schritte",
      connections: "Computer und Zugang",
      projects: "Projekte & Arbeitsbereiche",
      agents: "KI und Agenten",
      bot: "Bots & Spaces",
      apps: "Vorschauen, Teilen und Veröffentlichen",
      files: "Dateien, Git und Terminals",
      activity: "Aktivität und Zeitpläne",
      settings: "Einstellungen und Add-ons",
      recovery: "Fehlerbehebung und Support",
    },
    articles: {
      bot: {
        title: "Starten Sie ein Bot Fachgespräch",
        text: "Bots sind die Always-On-Agenten von Amble: Geben Sie einem Agenten eine Aufgabe, dieser teilt die Arbeit auf und erledigt sie automatisch im Hintergrund. Die Seite Bots ist zugleich die Fach- und Dokumentenansicht von Amble. Ein Spezialist bewahrt seine Identität, Anweisungen und autorisierten Referenzen getrennt von der von Ihnen eingegebenen Aufgabe auf.",
        steps: [
          "Öffnen Sie Bots in der Hauptnavigation und wählen Sie dann einen BOTS-Spezialisten aus. Sein Landing Composer verwendet den ausgewählten Computer und die verfügbaren Modell-/Profiloptionen.",
          "Verwenden Sie das Pluszeichen oder den Inline-Neuer Chat der Spezialistenzeile, um den nächsten Gesprächsentwurf dieses Spezialisten zu starten. Das Pluszeichen neben der BOTS-Überschrift erstellt einen neuen Spezialisten und öffnet stattdessen dessen Einstellungen.",
          "Geben Sie einem neuen oder namenlosen Spezialisten in seinen Einstellungen einen Namen, bevor Sie einen Chat starten. Überprüfen Sie die Anweisungen, Modelle und Referenzoptionen, ohne den aktuellen Entwurf zu verwerfen.",
          "Geben Sie die Anfrage ein und senden Sie sie explizit. Vorgeschlagene Eingabeaufforderungen und vorbereitete Seitenanfragen sind Entwürfe, bis Sie sie senden. Aktuelle Chats kehren zu bestehenden Konversationen zurück.",
        ],
        recovery:
          "Wenn das ausgewählte Modell, der Computer oder der Zuschuss nicht verfügbar ist, folgen Sie dessen Einrichtungs- oder Zugriffsanweisungen. Durch den Wechsel von Spezialisten bleiben Entwürfe erhalten und die Arbeit, die bereits auf dem Host ausgeführt wird, wird nicht gestoppt.",
      },
      "bot-settings": {
        title: "Konfigurieren Sie einen Spezialisten und seine Tools",
        text: "Spezielle Einstellungen definieren Führung und bevorzugte Ziele. Geräteeinstellungen sind keine Hostberechtigungen und die Auswahl eines Modells führt nicht zur Ausführung.",
        steps: [
          "Öffnen Sie die Einstellungen des Spezialisten, um dessen Namen, Anweisungen, autorisierte Spaces und Standardziele zu bearbeiten. Überprüfen Sie vor dem Speichern den ausgewählten Spezialisten.",
          "Wählen Sie ein verfügbares Direktmodell/Profil für diesen Spezialisten. Überprüfen Sie den Zuschussantrag der ersten Eingabeaufforderung, wenn Sie dessen kanonische Konversation erstellen.",
          "Überprüfen Sie in den Tools-Steuerelementen von Bots registrierte Tools und ihre separaten Entscheidungen „Aktiviert“ und „Zuerst fragen“. Registrierte Tools verwalten öffnet die vorhandenen Tools-Einstellungen des ausgewählten Computers.",
        ],
        recovery:
          "Die Unterstützung verwalteter Tools hängt vom Anbieter und der aktuellen Hostsitzung ab. Ein gespeicherter Schalter oder ein erkanntes Tool stellt keinen Beweis für die Durchsetzung dar und begründet kein Ereignisabonnement. Gewöhnliche Shell-, Netzwerk- und Desktop-Berechtigungen von Anbietern behalten ihre eigenen Kontrollen.",
      },
      spaces: {
        title: "Organisieren Sie Spaces und Seiten",
        text: "Spaces organisieren Bots Seiten und ihre Hierarchie. Lokale Notizen sind Gerätedaten und bleiben unabhängig von der Cloud-Anmeldung; Sie werden nicht automatisch mit einem Computer geteilt.",
        steps: [
          "Öffnen Sie Spaces in Bots und wählen Sie ein Space aus. Verwenden Sie die vorhandenen Such-, Sortier- und Raster-/Listensteuerelemente, um eine Seite zu finden oder eine Seite in der beabsichtigten Hierarchie zu erstellen.",
          "Öffnen Sie eine Seite im fokussierten Editor. Bearbeiten Sie den umfangreichen Inhalt oder die Quelle mit den verfügbaren Steuerelementen und bewahren Sie alle Speicher- oder Konfliktwarnungen auf, bevor Sie das Programm verlassen.",
          "Verwenden Sie eine Seitenkonversation, wenn Sie möchten, dass ein Agent mit dieser Seite arbeitet. Überprüfen Sie vor dem Absenden die ausgewählten Referenzen und die vorbereitete Anfrage.",
          "Verwenden Sie den Markdown-Export der Seite oder die überprüfte Gerätekopie-Sicherung/Importierung der Bots-Einstellungen, wenn Sie eine Kopie benötigen. Importierte Gerätedaten vermitteln keinen Hostzugriff.",
        ],
        recovery:
          "Wenn das Speichern fehlschlägt, lassen Sie den Editor geöffnet und verwenden Sie die Funktion „Wiederholen“, „Exportieren“ oder „Konfliktwiederherstellung“. Eine sichtbare lokale Seite ist kein Beweis dafür, dass ein Computer sie empfangen hat.",
      },
      "bot-pages": {
        title: "Verlinken Sie einen Space und teilen Sie eine Seite",
        text: "Durch das Verknüpfen eines Space werden leere Space-Metadaten auf dem ausgewählten Computer erstellt. Nur eine explizite Freigabe überträgt eine Seite; lokale Entwürfe und Computerversionen können dann unterschiedlich sein.",
        steps: [
          "Verwenden Sie die Computerverknüpfungsaktion von Space und überprüfen Sie den vorgesehenen Computer und Space. Für Host-Aktionen sind Verbindung und aktueller Zugriff erforderlich.",
          "Wählen Sie die Aktion „Teilen“ der Seite explizit aus, wenn Sie die Seite übertragen möchten. Überprüfen Sie die Seite und etwaige Lese-/Schreibberechtigungen durch den bestehenden Eigentümer.",
          "Wenn Geräte- und Computerversionen in Konflikt geraten, öffnen Sie den Vergleich, überprüfen Sie beide Entwürfe und bestätigen Sie die beabsichtigte Version. Behalten Sie die genaue Revision und Space Zuordnung bei, die in der Rezension angezeigt wird.",
          "Überprüfen Sie Vorschläge für Agentenseiten, bevor Sie Änderungen genehmigen. Eine verlorene oder abgelaufene Überprüfungsantwort muss anhand ihrer beibehaltenen Wiederherstellungsidentität überprüft werden und darf nicht als neue Bearbeitung wiedergegeben werden.",
        ],
        recovery:
          "Durch die Aktualisierung bleiben fehlerhafte lokale Entwürfe erhalten. Ein Offline- oder verweigerter Lesevorgang ist kein Beweis dafür, dass eine freigegebene Seite gelöscht wurde. Stellen Sie die Verbindung erneut her oder fragen Sie den Besitzer und überprüfen Sie dann die aktuellen Versionen, bevor Sie sie überschreiben.",
      },
      "bot-knowledge": {
        title: "Überprüfen Sie Erinnerungen und Lernvorschläge",
        text: "Bots Das Dienstprogramm „Erinnerungen und Forschung“ zeigt autorisiertes Wissen für die ausgewählte Konversation an. Erinnerungen und Lernpräferenzen sind Obergrenzen; Der Host besitzt den tatsächlichen Zugriff und die Ausführung.",
        steps: [
          "Öffnen Sie Memories & Research und wählen Sie den gewünschten Computer, das Gespräch und den Spezialisten aus. Überprüfen Sie den genauen Kontext, bevor Sie eine Erinnerung lesen oder bearbeiten.",
          "Verwenden Sie explizite Aktionen zum Bearbeiten, Speichern oder Abrufen des Speichers. Recall bereitet eine nicht gesendete Anfrage vor; Es wird keine stillschweigende Eingabeaufforderung gesendet.",
          "Überprüfen Sie die erfassten Lernnachweise und den unveränderlichen Vorschlag, bevor Sie eine Erinnerung oder Fähigkeit genehmigen. Durch das Öffnen einer Projektbeschreibung oder einer Fertigkeitsimportüberprüfung wird diese weder gespeichert noch installiert.",
          "Verwenden Sie die vorhandenen Steuerelemente „Speichern“, „Vorschau“ und „Anwenden“ im Zielbesitzer. Die Veröffentlichung einer genehmigten Fertigkeit ist eine von der Beweiserhebung getrennte überprüfte Maßnahme.",
        ],
        recovery:
          "Bei veralteten Revisionen, Zugriffsverlusten oder unsicheren Schreibvorgängen bewahren Sie den Entwurf auf und überprüfen Sie den aktuellen Hoststatus, bevor Sie es erneut versuchen. Durch die Aktivierung des späteren Lernens wird der frühere Gesprächsverlauf nicht rückwirkend registriert.",
      },
      "bot-research": {
        title:
          "Führen Sie Bots Forschungsarbeiten durch oder bereiten Sie sie vor",
        text: "Die Forschung behält die Frage, zitierte Quellenaufzeichnungen, Einschränkungen und das tatsächliche Ergebnis mit dem ausgewählten Gespräch bei. Die Eröffnungsrecherche startet keinen Modell-, Suchdienst- oder Überwachungsdienst.",
        steps: [
          "Öffnen Sie Erinnerungen und Forschung > Forschung. Geben Sie die Frage ein und überprüfen Sie alle öffentlichen Abfragen, Quellen URLs und Speicher-Opt-Ins.",
          "Wenn der dedizierte Läufer unterstützt wird, wählen Sie sein geeignetes Forschungsmodell und einen vorhandenen registrierten Suchdienst aus. Diese Wahl ist unabhängig vom gewöhnlichen Chat-Modell des Spezialisten.",
          "Verwenden Sie Explizit „Ausführen“ oder „Im Chat vorbereiten“, um eine nicht gesendete Anfrage über die bestehende Konversation bereitzustellen. Suchdienst verwalten öffnet den normalen Tools-Konfigurationseigentümer des Hosts.",
          "Lesen Sie die erfasste Kurzbeschreibung, Quellentitel/URLs/Auszüge, Einschränkungen und teilweise, fehlgeschlagene oder abgesagte Ergebnisse. Quellenangaben sind gemeldete Beweise und keine unabhängige Garantie dafür, dass jede Behauptung korrekt ist.",
        ],
        recovery:
          "Wenn die native Suche nicht verfügbar ist, verwenden Sie die angebotenen expliziten öffentlichen URLs oder Setup-Anleitungen. Die Tool-Erkennung allein führt nicht zu einem laufenden Ereignisabonnement oder Überwachungsdienst. Unbekannte Ergebnisse werden überprüft und nicht automatisch auf einem anderen Modell erneut ausgeführt.",
      },
      tools: {
        title: "Wählen Sie „Extras“ oder „Arbeitsbereichstools“.",
        text: "Tools & Eingabeaufforderungen enthalten computergestützte MCP Tools, Amble Tools und Agentenanweisungen. Native Workspace Tools sind ein separater Arbeitsbereichsbildschirm.",
        steps: [
          "Öffnen Sie Einstellungen > ausgewählter Computer > Extras und Eingabeaufforderungen. Fügen Sie gespeicherte Werkzeuge hinzu oder bearbeiten Sie sie, fügen Sie eine Konfiguration ein oder testen Sie eine gespeicherte Werkzeugverbindung.",
          "Unter den gespeicherten Tools enthält Amble Tools den computerübergreifenden Zugriff, Agentenanweisungen, Browser-Tools, Computernutzung, Metadaten-Eingabeaufforderungen und Fähigkeiten. Für GitHub oder Linear schreibgeschützte Setups und gespeicherte Tool-Benutzeroberflächen öffnen Sie die Seite „Verbindungen“ des Computers und überprüfen Sie vor dem Speichern die Konfiguration, die Anbieterunterstützung und die Vertrauenswürdigkeit.",
          "Verwenden Sie Workspace Tools für native Aufgaben, Boards, Umgebungen und Aufräumarbeiten, sofern der Host dies unterstützt. Wählen Sie explizit einen zulässigen Arbeitsbereich aus; Diese Auswahl ändert nicht Ihren aktiven Arbeitsbereich.",
          "Workspace Tools Add öffnet die vorhandene Verbindung, den Status oder das Rezeptformular. Es speichert nicht, führt keinen Befehl aus und gewährt keinen Zugriff.",
        ],
        recovery:
          "Die Konfiguration des Agenten MCP stellt keine native Jira/Linear-Verbindung her. Offline-Hosts, abgelehnte Hosts und nicht unterstützte Hosts haben unterschiedliche Wiederherstellungsmethoden. Verwenden Sie den Status, der von der tatsächlichen Funktion angezeigt wird.",
      },
      tasks: {
        title: "Verwenden Sie Jira oder Linear Aufgaben",
        text: "Native Tasks verwendet die gespeicherten Jira- oder Linear-Verbindungen des ausgewählten Computers. Es ist von der schreibgeschützten MCP-Einrichtung eines Agenten getrennt und die Projekt-/Teamauswahl des Anbieters bleibt innerhalb von Aufgaben.",
        steps: [
          "Öffnen Sie Workspace-Tools > Aufgaben, sofern angeboten. Verwenden Sie „Hinzufügen“, um das vorhandene native Verbindungsformular zu öffnen, schließen Sie dann seine explizite Konfiguration ab und speichern Sie den Ablauf.",
          "Wenn der Online-Host und Ihr Verwaltungs-/Schreibzugriff qualifiziert sind und eine native Jira- oder Linear-Quelle konfiguriert ist, öffnen Sie „Aufgaben“ über den Arbeitsbereich + das Menü oder die Registerkarte „Neu“ in einem der Schnittstellenmodi.",
          "Wählen Sie unter „Aufgaben“ das Quell- und Anbieterprojekt/Team aus. Lesen Sie die Problemliste und die Details und überprüfen Sie dann alle Aktionen zum Erstellen, Bearbeiten, Übergang oder mit dem Problem verknüpften Arbeitsbereich, bevor Sie sie einreichen.",
          "Überprüfen Sie bei einem ausstehenden oder unsicheren Anbietervorgang das Protokoll des beibehaltenen Vorgangs und die Wiederherstellung. Erstellen Sie keine doppelten Probleme oder Verbindungen, um ein unbekanntes Ergebnis zu ersetzen.",
        ],
        recovery:
          "Die Quellen sind derzeit computergesteuert. Amble leitet keine Projekt-zu-Tracker-Verbindung aus dem aktuellen Arbeitsbereich ab. Wenn „Tasks“ nicht vorhanden ist, überprüfen Sie die Metadaten der nativen Quelle, die Hostfähigkeit, die Verbindung und die Berechtigungen.",
      },
      board: {
        title: "Planen Sie Ihre Arbeit mit dem Workspace Board",
        text: "Das Board verfolgt den manuellen Projektplanungsstatus. Der Status oder die Fortschrittsnotiz einer Karte beweist nicht, dass ein Agent, ein Skript, ein Test oder eine verknüpfte Aufgabe abgeschlossen wurde.",
        steps: [
          "Öffnen Sie Arbeitsbereich-Tools > Arbeitsbereich-Board für den gewünschten Arbeitsbereich/Projekt. Verwenden Sie „Hinzufügen“, um das vorhandene Formular „Status hinzufügen“ zu fokussieren, wenn Sie eine neue Spalte benötigen.",
          "Verwenden Sie die Status-, Nach-oben-/Nach-unten-, Fortschrittsnotiz- und Öffnen-Steuerelemente einer Karte. „Nicht zugewiesen“ behält seine gespeicherte Fortschrittsnotiz bei, wenn eine Karte keine Statusspalte hat.",
          "Verwenden Sie die expliziten Aktionen „Umbenennen“, „Nach links/rechts verschieben“ oder „Spalte löschen“. Um einen nicht leeren Status zu löschen, muss ein Ersatzstatus ausgewählt werden.",
          "Wenn dies unterstützt wird, aktivieren Sie „Aufgabenaktualisierungen verknüpfen“ und dann „Verknüpfte Aufgaben prüfen“. Wählen Sie einen Übergang aus und bestätigen Sie dessen Überprüfung, bevor Sie die verknüpfte Aufgabe aktualisieren. Das Ändern einer Board-Spalte allein führt diesen Anbieterwechsel nicht durch.",
        ],
        recovery:
          "Bewahren Sie bei einem Revisionskonflikt Ihre lokale Notiz auf und überprüfen Sie den aktualisierten Host-Snapshot, bevor Sie ihn erneut speichern. Bei einem fehlgeschlagenen Linked-Task-Update bleibt der Board-Status unverändert.",
      },
      environments: {
        title:
          "Überprüfen Sie ein Rezept für eine Arbeitsbereichsumgebung und führen Sie es aus",
        text: "Umgebungen verwalten ein explizites Arbeitsbereichsrezept und seine Laufzeit. Es erfordert die aktuelle Hostfähigkeit und Verwaltungs-/Schreibberechtigung; Das bloße Öffnen des Panels bringt nichts.",
        steps: [
          "Öffnen Sie Arbeitsbereichstools > Entwicklungsumgebung für den gewünschten Computer, das Projekt und den Arbeitsbereich. Durch Hinzufügen wird der vorhandene Rezepteditor angezeigt.",
          "Bearbeiten und validieren Sie das eigentliche JSON-Rezept, speichern Sie es über seinen Besitzer und fordern Sie eine Befehlsüberprüfung an. Durch die Bearbeitung wird die alte Bewertung ungültig; ungültig JSON kann kein früheres gültiges Rezept einreichen.",
          "Lesen Sie den genauen überprüften Befehl und verwenden Sie den überprüften Befehl nur dann, wenn Sie seine Wirkung beabsichtigen. Rezension selbst läuft nichts.",
          "Verwenden Sie die expliziten Arbeitsbereichsaktionen „Verbinden“ oder „Umgebung öffnen“ nach einem bestätigten Laufzeitergebnis. Gespeicherte Amble Verbindungen und SSH Authentifizierung/Hostschlüsselüberprüfung behalten ihre bestehenden Besitzer.",
        ],
        recovery:
          "Bei einer verlorenen Antwort aktualisieren und überprüfen Sie die Laufzeit. Beim erneuten Versuch der überprüften Befehlsübermittlung wird die ursprüngliche Überprüfungs-/Vorgangsidentität wiederverwendet, wenn sie angeboten wird. Destroy behält seine destruktive Bestätigung. Starten Sie nicht automatisch eine Ersatzerstellung.",
      },
      cleanup: {
        title: "Überprüfen Sie die Bereinigung des Arbeitsbereichs",
        text: "Die Workspace-Bereinigung scannt und überprüft Kandidaten über ihren bestehenden Host-Eigentümer. Eine Kandidatenliste ist keine Erlaubnis, aktive Arbeiten zu archivieren oder zu entfernen.",
        steps: [
          "Öffnen Sie Arbeitsbereichstools > Arbeitsbereichsbereinigung für das gewünschte Projekt. Überprüfen Sie den aktuellen Computer, das Projekt und die Schutzgründe.",
          "Führen Sie den angebotenen Scan durch, überprüfen Sie die Kandidatendetails und wählen Sie nur die Arbeit aus, die Sie bereinigen möchten.",
          "Überprüfen Sie die genauen vorgeschlagenen Auswirkungen und vervollständigen Sie die vorhandene Archivbestätigung. Behalten Sie aktive Arbeiten, Entwürfe und geschützte Ressourcen bei ihren bestehenden Eigentümern.",
        ],
        recovery:
          "Wenn sich Umfang, Zugriff oder Kandidatenstatus ändern, aktualisieren und überprüfen Sie es erneut. Bei der Bereinigung handelt es sich nicht um einen Workflow zum automatischen Zusammenführen oder Löschen von Zweigen, sondern um eine Aktion „Öffnen“ anstelle eines Formulars „Hinzufügen“.",
      },
      overview: {
        title: "Wie Amble funktioniert",
        text: "Amble verbindet Projektarbeit, KI-Gespräche und Live-Apps. Ein Computer hostet die Dateien und Prozesse; Ein angeschlossenes Gerät zeigt die Arbeit an, die Ihnen sein Besitzer zur Nutzung gestattet hat.",
        steps: [
          "Beginnen Sie in Projekten. Wählen Sie einen Computer und dann ein Projekt oder eine freigegebene App. Überprüfen Sie den Computernamen, bevor Sie ein Werk öffnen oder ändern.",
          "Öffnen Sie einen Arbeitsbereich, um ein Gespräch und die unterstützenden Ansichten zusammenzuhalten. Auf dem Desktop können die App und die Konversation nebeneinander angezeigt werden. Kompakte Layouts bieten die Möglichkeit, zwischen ihnen zu wechseln.",
          "Bitten Sie einen Agenten um eine Änderung, nutzen Sie ein Terminal oder starten Sie eine App-Vorschau. Dies sind separate Aktionen: Durch das Öffnen eines Projekts oder das Lesen der Hilfe wird weder ein Agent noch eine App gestartet.",
          "Überprüfen Sie das Ergebnis, bevor Sie eine Einladung teilen oder eine Veröffentlichung veröffentlichen. Ein laufender Prozess allein stellt noch nicht sicher, dass eine App funktioniert.",
        ],
        recovery:
          "Neu bei Amble? Öffnen Sie die optionale exemplarische Vorgehensweise unten. Sie können es schließen und zu Ihrer Arbeit zurückkehren; Explizite Setup-Auswahlmöglichkeiten werden durch ihre vorhandenen Einstellungen gehandhabt.",
      },
      navigation: {
        title: "Finden Sie sich zurecht Amble",
        text: "Unter „Projekte“ finden Sie Projekte und freigegebene Apps. Aktivität hilft Ihnen, wieder an die Arbeit zurückzukehren, die Aufmerksamkeit erfordert. Die Einstellungen unterscheiden dieses Gerät von einem ausgewählten Computer.",
        steps: [
          "Verwenden Sie die Projektsuche und die zugehörigen Computer- oder Projektfilter, um Arbeit zu finden. Wenn ein gespeichertes Element fehlt, überprüfen Sie die Filter und die Archivierungsansicht, bevor Sie ein anderes Projekt erstellen.",
          "Öffnen Sie die Konversation, App oder unterstützende Registerkarte eines Arbeitsbereichs. Öffnen Sie in der vereinfachten Version die Entwicklertools für erweiterte Arbeitsbereichssteuerelemente. Bei Voll bleiben mehr Steuerelemente sichtbar.",
          "Verwenden Sie auf einem Telefon das Hauptmenü, um zu Projekten und den Dateien oder Werkzeugaktionen des Arbeitsbereichs für unterstützende Ansichten zurückzukehren. Die App-Vorschau verfügt über eine eigene Rückkehr zum Agent.",
          "Verwenden Sie das ? Menü für Hilfe, Versionshinweise, Diagnose und Problemberichte. Tastaturkürzel werden auf Geräten angezeigt, die sie unterstützen.",
        ],
        recovery:
          "Eine Ansicht zu wechseln bedeutet nicht, ihre Arbeit einzustellen. Verwenden Sie die Stopp-Aktion der App, des Agenten oder des Terminals, wenn Sie sie beenden möchten.",
      },
      interface: {
        title: "Wählen Sie Vereinfacht oder Vollständig",
        text: "Einstellungen > Darstellung > Benutzeroberfläche ändert, wie viele Arbeitsbereichsdetails auf diesem Gerät angezeigt werden. Es gewährt keinen Entwicklungszugriff und ändert auch nicht die Berechtigungen des verbundenen Computers.",
        steps: [
          "Wählen Sie „Vereinfacht“, um von Projekten durch Konversation, Vorschau und Freigabe zu wechseln, wobei Entwicklertools über eine Offenlegung verfügbar sind.",
          "Wählen Sie „Vollständig“ für den dichten Arbeitsbereich und die sichtbaren unterstützenden Werkzeuge. Both-Präsentationen verwenden dieselben vom Host unterstützten Veröffentlichungsziele.",
          "Verwenden Sie „Darstellung“ und „Layout“, um die Benutzeroberfläche, die Inhaltsbreite und die Bereichseinstellungen anzupassen. Gespeicherte Auswahlmöglichkeiten gehören zu den vorhandenen Einstellungssteuerelementen.",
        ],
        recovery:
          "Eine fehlende Aktion erfordert möglicherweise einen angeschlossenen Computer, eine entsprechende Fähigkeit oder Erlaubnis. Changing Interface kann diese Anforderungen nicht erfüllen.",
      },
      account: {
        title: "Benötige ich ein Amble-Konto?",
        text: "Lokales Arbeiten und bestehende direkte Computerverbindungen können ohne Amble-Konto genutzt werden. Ein Amble-Konto und ein KI-Anbieterkonto dienen unterschiedlichen Zwecken.",
        steps: [
          "Nutzen Sie bei einer Neuinstallation die verfügbaren Anmeldeoptionen oder wählen Sie „Ohne Konto fortfahren“. Sie können später zu den Kontoeinstellungen zurückkehren.",
          "Verwalten Sie Ihr Amble-Konto unter Einstellungen > Konto. Wählen Sie nach der E-Mail-Anmeldung die Computer aus, die Sie koppeln möchten, und verwenden Sie „Koppeln und fortfahren“ oder „Weiter ohne neues Koppeln“.",
          "Richten Sie die Anmeldung oder den Schlüssel eines Codierungsanbieters in den AI- und Agenten-Einstellungen des ausgewählten Computers ein. Durch die Anmeldung bei Amble werden Sie nicht bei jedem KI-Anbieter angemeldet.",
        ],
        recovery:
          "Für kontogestützte Dienste können eigene Anmelde- und Plananforderungen gelten. Wenn der Kontodienst nicht verfügbar ist, verwenden Sie die unterstützte lokale Arbeit und die von diesem Dienst angezeigte Wiederherstellung.",
      },
      walkthrough: {
        title: "Öffnen oder verlassen Sie die optionale Komplettlösung",
        text: "Bei der exemplarischen Vorgehensweise handelt es sich um eine optionale Einführung und Einrichtungsanleitung. Es ist in der Hilfe und unter Einstellungen > Support > Info > Anleitung öffnen verfügbar.",
        steps: [
          "Wählen Sie unten „Optionale exemplarische Vorgehensweise“, wenn Sie eine Anleitung benötigen. Die erste Projektsitzung bietet möglicherweise auch „Brauchen Sie eine exemplarische Vorgehensweise?“ an. Durch die Anzeige dieses Angebots wird der Leitfaden nicht geöffnet.",
          "Lesen Sie die Lektionen in Ihrem eigenen Tempo. Verbindung, Berechtigungen, Computerbenennung und Agenteneinrichtung verwenden gegebenenfalls ihre vorhandenen Steuerelemente.",
          "Wählen Sie „Zum Video springen“, um zur letzten Lektion zu gelangen, sofern diese angeboten wird. Die Videowiedergabe ist explizit und schriftliche Anweisungen bleiben verfügbar.",
          "Wählen Sie „Anleitung schließen“, um zu verlassen, oder „Amble am Ende öffnen“, um zu den normalen Projekten oder dem Start ausgewählter Arbeiten zurückzukehren.",
        ],
        recovery:
          "Wenn die Anleitung nicht geladen werden kann, verwenden Sie die Aktion „Wiederholen“ oder „Führung schließen“. Durch das Schließen werden die von Ihnen explizit gespeicherten Setup-Entscheidungen nicht rückgängig gemacht.",
      },
      connect: {
        title: "Schließen Sie einen Computer an",
        text: "Schließen Sie den Computer an, der das Projekt oder die App besitzt, die Sie verwenden möchten. Ein gespeicherter Computereintrag ist unabhängig von einer aktuell funktionierenden Verbindung.",
        steps: [
          "Wählen Sie in „Projekte“ „Verbinden“ oder „Computer hinzufügen“. Wählen Sie eine der auf diesem Gerät verfügbaren Verbindungsmethoden.",
          "Folgen Sie dem Kopplungs-, Adress- oder Einladungsablauf dieser Methode. Bestätigen Sie den vorgesehenen Computer, bevor Sie eine Kopplungs- oder Zugriffsanfrage annehmen.",
          "Wählen Sie nach dem Herstellen der Verbindung ein zulässiges Projekt oder eine freigegebene App aus. Durch die Kopplung allein sind keine Projektbearbeitung, Terminals oder die Kontrolle über den gesamten Desktop möglich.",
        ],
        recovery:
          "Wenn der Computer offline ist, öffnen Sie dort Amble und überprüfen Sie seine Verbindungseinstellungen und sein Netzwerk. Behalten Sie während der Untersuchung die gespeicherte Verbindung bei; Eine vorübergehende Trennung erfordert kein Löschen.",
      },
      "connection-methods": {
        title: "Wählen Sie eine Verbindungsmethode",
        text: "Der Connect-Flow bietet die von Ihrem Gerät und dem ausgewählten Computer unterstützten Methoden. Die Verfügbarkeit kann zwischen Desktop, Telefon und Browser unterschiedlich sein.",
        steps: [
          "Verwenden Sie für einen Computer in der Nähe die angebotene lokale Netzwerkerkennung oder den direkten Adressfluss. Halten Sie beide Geräte in einem Netzwerk, das es ihnen ermöglicht, sich gegenseitig zu erreichen.",
          "Öffnen Sie für eine Einladung den bereitgestellten Link oder scannen Sie den Code QR und füllen Sie die angezeigte Bestätigung aus. Einladungen gewähren nur den von ihrem Eigentümer beschriebenen Zugriff.",
          "Melden Sie sich bei einem Kontocomputer beim gewünschten Konto an und wählen Sie die zu koppelnden Computer aus. Ein Kopplungsfehler bleibt für einen erneuten Versuch verfügbar.",
          "Verwenden Sie eine erweiterte Socket-, Pipe- oder SSH-Option nur, wenn das aktuelle Gerät diese anbietet und Sie das richtige Ziel haben. Dies sind Verbindungsmethoden, keine Berechtigungserteilungen.",
        ],
        recovery:
          "Eine nicht unterstützte Erkennungsmethode unterscheidet sich von einer Suche, bei der keine Computer gefunden wurden. Befolgen Sie die angezeigte Einschränkung und wählen Sie eine andere unterstützte Methode.",
      },
      reconnect: {
        title: "Verbinden Sie einen Offline-Computer erneut",
        text: "Ein Offline-Computer kann keine neuen Projektdaten, App-Videos oder Agentenantworten bereitstellen. Gespeicherte Einträge zeigen möglicherweise immer noch die letzten bekannten Informationen an.",
        steps: [
          "Überprüfen Sie den Computernamen und den Verbindungsstatus in „Projekte“ oder unter „Einstellungen > Verbindungen“ des ausgewählten Computers.",
          "Stellen Sie sicher, dass Amble auf dem Computer ausgeführt wird, er aktiv ist und beide Enden Netzwerkzugriff haben. Stellen Sie die Verbindung mit der verfügbaren Aktion der gespeicherten Verbindung wieder her.",
          "Wenn sich ein Netzwerk, eine Adresse oder ein Relay-Pfad geändert hat, überprüfen Sie die gespeicherten Verbindungsdetails. Verwenden Sie den Wiederholungsversuch oder die Verbindungsanleitung des Fehlers, bevor Sie eine weitere Kopplung erstellen.",
          "Wenn die Verbindung wiederhergestellt ist, aktualisieren Sie die betroffene Ansicht und bestätigen Sie ihren Status. Eine wiederhergestellte Verbindung allein beweist nicht, dass eine gestoppte Vorschau oder eine fehlgeschlagene Aufgabe neu gestartet wurde.",
        ],
        recovery:
          "Wenn der Zugriff widerrufen wurde, kann er durch eine erneute Verbindung nicht wiederhergestellt werden. Fragen Sie den Computer- oder App-Besitzer nach dem entsprechenden neuen Zugang.",
      },
      viewer: {
        title: "Was kann ein reiner App-Viewer tun?",
        text: "Mit dem Nur-App-Zugriff können Sie explizit freigegebene Apps verwenden. Es bietet keine Quelldateien, Agenten, Terminals, Hosteinstellungen oder Zugriff auf den gesamten Desktop.",
        steps: [
          "Öffnen Sie eine freigegebene App über Projekte oder lösen Sie die App-Freigabeeinladung des Besitzers ein.",
          "Nutzen Sie die verfügbaren Eingabe- und Navigationssteuerelemente der App. Der reine App-Zugriff umfasst keine Quelldateien, Agenten, Terminals, Hosteinstellungen oder den Zugriff auf den gesamten Desktop.",
          "Wenn Sie ein Projekt bearbeiten oder den Agenten-Chat verwenden müssen, bitten Sie den Computerbesitzer um Entwicklungszugriff auf dieses Projekt.",
        ],
        recovery:
          "Wenn die App verschwindet oder der Zugriff verweigert wird, bitten Sie den Besitzer, die Freigabe- und Vorschau-Verfügbarkeit zu prüfen. Schnittstellenänderungen und eine andere Kopplung führen nicht zu einer Erweiterung einer Nur-App-Berechtigung.",
      },
      access: {
        title: "Verstehen Sie Eigentümer-, Entwickler- und App-Zugriff",
        text: "Verbindung, Kopplung und Autorisierung erfolgen getrennt. Der Computer besitzt Zugriffsentscheidungen, einschließlich der Projekte und freigegebenen Apps, die ein Gerät verwenden kann.",
        steps: [
          "Überprüfen Sie, ob Sie mit dem vorgesehenen Computer verbunden sind und das vorgesehene Projekt oder die freigegebene App verwenden.",
          "Lassen Sie für Entwicklungsarbeiten den Eigentümer den erforderlichen Zugriff auf das explizite Projekt gewähren. Ein zugelassenes Projekt autorisiert nicht jeden Ordner auf dem Computer.",
          "Verwalten Sie Einladungen und Gerätezugriff in den vorhandenen Freigabe- und vertrauenswürdigen Gerätesteuerungen. Bestätigen Sie den Umfang, bevor Sie eine Einladung erstellen oder annehmen.",
          "Wenn Sie den Zugriff entfernen, verwenden Sie die Widerrufsaktion des Bewilligungseigentümers. Durch den Widerruf werden betroffene Sitzungen beendet; Es unterscheidet sich vom einfachen Schließen einer Ansicht auf Ihrem Gerät.",
        ],
        recovery:
          "Bitten Sie bei einer abgelehnten Klage den Eigentümer, den erforderlichen Zuschuss zu überprüfen. Fügen Sie niemals Token oder private Einladungsdetails in eine öffentliche Ausgabe ein.",
      },
      project: {
        title: "Wählen Sie ein Projekt aus oder fügen Sie es hinzu",
        text: "Ein Projekt identifiziert die Quelle und App auf einem bestimmten Computer. Ein Arbeitsbereich ist ein Ort zum Arbeiten innerhalb dieses Projekts.",
        steps: [
          "Wählen Sie unter Projekte den Computer und ein Projekt aus, das Sie verwenden dürfen. Überprüfen Sie beide Namen, bevor Sie sie bearbeiten.",
          "Wählen Sie „Projekt hinzufügen“, um die von diesem Computer angebotenen Ordner-, Klon- oder Importmethoden zu verwenden. Wählen Sie das gewünschte Ziel aus und folgen Sie der Validierung, bevor Sie bestätigen.",
          "Öffnen Sie das Projekt und wählen Sie einen vorhandenen Arbeitsbereich aus oder starten Sie einen neuen. Vorhandene Projekte, Ordner und Arbeitsbereiche sind separate Auswahlmöglichkeiten.",
        ],
        recovery:
          "Überprüfen Sie bei einem fehlenden Projekt die Computer- und Projektfilter, die archivierte Arbeit und den Verbindungsstatus. Bei fehlender Berechtigung fragen Sie den Computerbesitzer, anstatt Dateien außerhalb des genehmigten Projekts zu verschieben.",
      },
      workspace: {
        title:
          "Nutzen Sie Gespräche und unterstützende Arbeitsbereichsansichten",
        text: "Ein Arbeitsbereich hält seine Gespräche und unterstützenden Ansichten zusammen. Sein Projekt, Computer und Arbeitsbaum bestimmen, auf welche Dateien und Prozesse sich die Aktionen auswirken.",
        steps: [
          "Öffnen Sie den Arbeitsbereich über Projekte. Überprüfen Sie den Computer-, Projekt- und Zweig- oder Arbeitsbaumkontext, bevor Sie Änderungen anfordern.",
          "Verwenden Sie die vorhandene Registerkarte oder das Tools-Menü des Arbeitsbereichs, um Dateien, Änderungen, ein Terminal, eine Vorschau oder ein verfügbares Plugin-Panel zu öffnen.",
          "Ordnen Sie auf einem Breitbildschirm unterstützende Ansichten neben dem Gespräch an. Wechseln Sie auf kompakten Bildschirmen die Ansicht und verwenden Sie die Zurück-Steuerelemente, um zurückzukehren.",
          "Bevor Sie etwas schließen oder stoppen, unterscheiden Sie einen Konversationsbereich von seinem laufenden Agenten und eine Terminal-Registerkarte von seinem Prozess. Folgen Sie der angezeigten Bestätigung, wenn die Arbeit aktiv ist.",
        ],
        recovery:
          "Wenn eine Ansicht zu einem anderen Computer oder Arbeitsbereich gehört, kehren Sie zum gewünschten Arbeitsbereich zurück, bevor Sie fortfahren. Interpretieren Sie eine sichtbare alte Ansicht nicht als frisch geladene Daten.",
      },
      "workspace-start": {
        title: "Beginnen Sie mit Chat, Vorschau oder Terminal",
        text: "Der Bildschirm „Neu“ trennt die Auswahl eines Startmodus vom Starten. Durch die Auswahl eines Modus oder Terminalprofils wird weder eine Nachricht gesendet noch ein Prozess gestartet.",
        steps: [
          "Wählen Sie auf dem Bildschirm „Neu“ den gewünschten Computer und das gewünschte Projekt aus und öffnen Sie dann die Startauswahl.",
          "Wählen Sie „Chat“, um den Composer zu verwenden, „Vorschau“, um die Vorschau-Startaktion zu verwenden, oder einen Terminaleintrag, um das Standardterminal oder ein konfiguriertes CLI-Profil zu verwenden.",
          "Für Terminalprofiländerungen wählen Sie unten im Abschnitt „Terminal“ die Option „Profile verwalten“. Profile gehören zum ausgewählten Computer.",
          "Überprüfen Sie das ausgewählte Ziel und verwenden Sie die explizite Primäraktion des Modus. Setup- und Berechtigungsfehler verbleiben beim aktuellen Eigentümer dieser Aktion.",
        ],
        recovery:
          "Wenn ein Modus nicht verfügbar ist, überprüfen Sie die Funktionen des ausgewählten Hosts und die erforderliche Einrichtung. Behalten Sie einen unvollendeten Composer-Entwurf bei, während Sie die Konfiguration auflösen.",
      },
      archive: {
        title: "Arbeiten schließen oder archivieren",
        text: "Das Schließen eines Fensters, das Archivieren von Arbeiten und das Löschen von Projektdateien haben unterschiedliche Auswirkungen. Verwenden Sie die Aktion, die dem entspricht, was Sie stoppen oder entfernen möchten.",
        steps: [
          "Verwenden Sie „Schließen“, um einen geöffneten Konversationsbereich zu entfernen, wenn Sie das Layout ändern möchten. Laufende Maklerarbeiten und deren Entwürfe behalten ihren bisherigen Eigentümer.",
          "Verwenden Sie „Archivieren“ im Arbeitsbereich oder im Menü des verwalteten untergeordneten Elements, um es aus der aktiven Liste zu verschieben. Befolgen Sie alle Bestätigungen des laufenden Agenten, bevor Sie zustimmen.",
          "Öffnen Sie archivierte Arbeiten in „Projekte“, um aufbewahrte Arbeiten zu finden. Überprüfen Sie den richtigen Computer und die richtigen Filter, wenn diese nicht sofort sichtbar sind.",
        ],
        recovery:
          "Lesen Sie destruktive Bestätigungen sorgfältig durch. Bei der Archivierung handelt es sich nicht um eine Git Zusammenführung, eine Dateisystemsicherung oder die Erlaubnis, einen Zweig oder ein Projektverzeichnis zu löschen.",
      },
      chat: {
        title: "Bitten Sie einen Agenten um Abwechslung",
        text: "Der ausgewählte Computer führt den Codierungsagenten aus und stellt die verfügbaren Anbieter und Modelle bereit. Eine Eingabeaufforderung kann ausgewählte Projektinhalte mit diesem Anbieter teilen.",
        steps: [
          "Öffnen Sie die Konversation des gewünschten Projekts. Beschreiben Sie das gewünschte Ergebnis, den relevanten Kontext und etwaige Einschränkungen.",
          "Wählen Sie einen verfügbaren Agenten, ein Modell und einen Aufgabenmodus. Konfigurieren Sie fehlende Anbieter in den Einstellungen > AI & Agents des ausgewählten Computers.",
          "Überprüfen Sie Anhänge und den Projektkontext und senden Sie sie dann explizit. Reagieren Sie auf jede Berechtigungs- oder Genehmigungsanfrage über die angezeigten Steuerelemente.",
          "Lesen Sie die endgültige Antwort, überprüfen Sie die geänderten Dateien und testen Sie das betroffene App-Verhalten. Eine abgeschlossene Agentenrunde ist kein bestandener Test oder eine veröffentlichte Veröffentlichung.",
        ],
        recovery:
          "Bewahren Sie bei einer fehlgeschlagenen Anfrage die Konversations- und Diagnosedetails auf. Überprüfen Sie die Bereitschaft des Anbieters, die Modellverfügbarkeit, die Verbindung und das Kontingent, bevor Sie es erneut versuchen.",
      },
      ai: {
        title: "Wählen Sie KI-Software und Modellverbindungen",
        text: "Codierungssoftware, Modellverbindungen und Routing sind verwandte, aber unterschiedliche Einstellungen. Ein installierter Agent benötigt weiterhin eine nutzbare Modellverbindung.",
        steps: [
          "Öffnen Sie die Einstellungen > AI & Agents des ausgewählten Computers. Verwenden Sie die Agent-Software, um unterstützte Tools und Profile zu überprüfen.",
          "Verwenden Sie Verbindungen für Anbieterkonten oder Schlüssel. Befolgen Sie die Anmelde- oder Schlüsseleinrichtung des Anbieters. Halten Sie Anmeldedaten von Chats, Screenshots und öffentlichen Berichten fern.",
          "Kehren Sie zum Komponisten zurück und wählen Sie einen verfügbaren Agenten und ein Modell aus. Verwenden Sie die Verwendung, um die Berichte zu überprüfen, die der Anbieter tatsächlich bereitstellt.",
        ],
        recovery:
          "Eine Katalogliste oder gespeicherte Anmeldeinformationen beweisen nicht, dass die Inferenz bereit ist. Befolgen Sie den gemeldeten Authentifizierungs-, Installations-, Funktions- oder Dienstfehler.",
      },
      models: {
        title: "Finden Sie Modelle und Routing-Einstellungen",
        text: "Der Composer zeigt Modelle an, die vom ausgewählten Computer und Anbieter zur Verfügung gestellt werden. Erweiterte Routing-Steuerelemente gehören zu den vorhandenen AI- und Agenten-Einstellungen.",
        steps: [
          "Öffnen Sie die Modellauswahl und durchsuchen Sie die verfügbare Liste. Überprüfen Sie vor dem Senden den ausgewählten Anbieter, das Modell und alle unterstützten Argumentations- oder Modusoptionen.",
          "Überprüfen Sie bei einem fehlenden Modell dessen Anbieterverbindung und die aktivierte Modellauswahl. Das Erscheinen eines Namens in einem Katalog begründet keinen Zugriff unter Ihrem Konto.",
          "Verwenden Sie Routing vollständig für Anbieter und Schlüssel, Modelle und Routen, Aktivität und Einstellungen. Behalten Sie explizite Auswahlen bei, wenn Sie zusätzliche Modelle aktivieren.",
        ],
        recovery:
          "Wenn eine Route oder ein Modell fehlschlägt, verwenden Sie die tatsächlichen Fehler- und Setup-Kontrollen. Versuchen Sie es nicht erneut, indem Sie doppelt gespeicherte Schlüssel hinzufügen oder gespeicherte Anmeldeinformationen veröffentlichen.",
      },
      permissions: {
        title: "Reagieren Sie auf Agentengenehmigungen und -berechtigungen",
        text: "Ein Agent kann vor einer geschützten Aktion eine Genehmigung anfordern. Durch das Lesen einer Anfrage, das Ändern der Präsentation oder das Koppeln eines Geräts wird diese Aktion nicht genehmigt.",
        steps: [
          "Lesen Sie die angeforderte Aktion, das Projekt und den Computerumfang. Überprüfen Sie alle Befehle oder betroffenen Dateien, die von der Genehmigungsoberfläche bereitgestellt werden.",
          "Genehmigen Sie nur, wenn der beschriebene Vorgang Ihrer Absicht entspricht, oder lehnen Sie ihn ab und erläutern Sie die erforderliche Änderung im Gespräch.",
          "Verwenden Sie den vorhandenen Einstellungseigentümer für dauerhafte Berechtigungsänderungen. Eine einmalige Genehmigung und eine gespeicherte Richtlinie können unterschiedliche Geltungsbereiche haben.",
        ],
        recovery:
          "Wenn für Ihr Gerät keine Berechtigung verfügbar ist, fragen Sie den Computerbesitzer. Ein verstecktes Steuerelement oder ein laufender Agent sind kein Beweis für eine Berechtigung.",
      },
      "task-modes": {
        title: "Wählen Sie einen Aufgabenmodus",
        text: "Aufgabenmodi ändern, wie Amble eine Agentenanfrage organisiert. Es gelten weiterhin Modellverfügbarkeit, Genehmigungen, konfigurierte Limits und Hostberechtigungen.",
        steps: [
          "Öffnen Sie das Aufgabenmodusmenü neben dem Composer und wählen Sie einen Modus aus, der vom aktuellen Computer und Agent unterstützt wird.",
          "Verwenden Sie Multitask, wenn Sie nützliche Unteraufgaben an Subagenten delegieren möchten. Es versucht auch bei späteren Anfragen eine Delegation, berücksichtigt eine explizite Worker-Anzahl und verwendet bestehende Zuweisungen für Folgemaßnahmen wieder.",
          "Wenn die Delegation blockiert ist, überprüfen Sie das gemeldete Werkzeug, die Berechtigung oder die Kapazitätsgrenze sowie die bestätigte Mitarbeiterzahl. Angeforderte Arbeiter und laufende Arbeiter sind unterschiedlich.",
          "Manager ist Teil der App und verfügt über eine eigene Seite und Konversationen. Es werden keine Ausführungs- oder Anbieterberechtigungen gewährt.",
        ],
        recovery:
          "Gespeicherte Entscheidungen und bestehende Konversationen bleiben erhalten. Der Gastgeber entscheidet weiterhin über Fähigkeiten, Erlaubnis und Genehmigung.",
      },
      subagents: {
        title: "Befolgen Sie die Arbeit des Subagenten",
        text: "Subagenten zeigt untergeordnete Elemente an, die vom aktuellen Chat erstellt wurden, einschließlich computerübergreifender untergeordneter Elemente. Es handelt sich nicht um ein Verzeichnis aller Agenten auf jedem Computer.",
        steps: [
          "Öffnen Sie Subagenten in der aktuellen Konversation und wählen Sie ein Kind aus, um dessen Arbeit zu lesen. Offline-Computer werden in dieser Liste nicht aufgeführt.",
          "Verwenden Sie die übergeordnete Konversation, um Folgearbeiten über den vorhandenen Aufgabeneigentümer zu senden, anstatt eine unabhängige Duplikataufgabe zu erstellen.",
          "Wählen Sie „Schließen“ für den offenen Unterhaltungsbereich eines Kindes, wenn Sie nur das Layout ändern möchten. Wählen Sie „Archivieren“ für ein verwaltetes untergeordnetes Element aus, wenn Sie es archivieren möchten, und folgen Sie der Bestätigung der laufenden Arbeit.",
        ],
        recovery:
          "Verwenden Sie für einen Offline-Computer die gespeicherten Verbindungs- und Wiederherstellungssteuerungen. Durch das Schließen eines untergeordneten Konversationsfensters wird die laufende Arbeit des Kindes nicht abgebrochen.",
      },
      usage: {
        title: "Verstehen Sie Nutzung und Kontingente",
        text: "Nutzungsberichte hängen vom verbundenen Anbieter und Kontodienst ab. Fehlende Berichte, Salden und verbleibende Anforderungszahlen beschreiben unterschiedliche Dinge.",
        steps: [
          "Öffnen Sie „Nutzung“ in der Seitenleiste oder in den AI- und Agenten-Einstellungen des ausgewählten Computers. Prüfen Sie, welches Konto, welchen Anbieter und welchen Berichtszeitraum der angezeigte Wert beschreibt.",
          "Vergleichen Sie einen in den Einstellungen angezeigten Plan oder Zuschuss mit der für dasselbe Konto und denselben Zeitraum gemeldeten Nutzung, bevor Sie den Anbieter oder das Modell wechseln.",
          "Befolgen Sie bei einem Kontingent- oder Authentifizierungsfehler die Wiederherstellung des vorhandenen Kontos oder Anbieters. Ein fehlgeschlagener Antrag kann zu einem anderen Zulassungsergebnis führen als ein abgeschlossener.",
        ],
        recovery:
          "Bei nicht verfügbaren Berichten stellen Sie die Verbindung erneut her oder verwenden Sie die unterstützten Kontosteuerungen des Anbieters. Schließen Sie niemals aus einer alten Konversation oder einem nicht konfigurierten Dienst auf das verbleibende Guthaben zurück.",
      },
      preview: {
        title: "Starten und nutzen Sie eine App-Vorschau",
        text: "In einer Vorschau wird die konfigurierte App des Projekts auf dem Computer ausgeführt und ein autorisiertes Gerät kann damit interagieren. Agenten- und App-Lebenszyklen sind unabhängig.",
        steps: [
          "Öffnen Sie das gewünschte Projekt oder den gewünschten Arbeitsbereich, wählen Sie dessen App- oder Vorschauaktion aus und verwenden Sie „Vorschau starten“, sofern angeboten.",
          "Befolgen Sie die fehlenden Einrichtungsanweisungen, um die Startbefehle und das Ziel der App zu überprüfen. Das Starten eines Prozesses ist keine Garantie dafür, dass die App bereit ist.",
          "Verwenden Sie die App, wenn die Vorschau meldet, dass sie verfügbar ist. Auf dem Desktop kann die Startvorschau die App und ihre Startterminals neben der Konversation platzieren.",
          "Stoppen Sie die App mit ihren Vorschau-Steuerelementen oder den Agenten mit seinen Konversations-Steuerelementen, je nachdem, welche Arbeit Sie beenden möchten.",
        ],
        recovery:
          "Überprüfen Sie bei einem fehlgeschlagenen Start das Startterminal und die Wiederholungs- oder Einrichtungsanweisungen für den Fehler. Nur-App-Zuschauer sollten den Eigentümer bitten, die freigegebene App zu starten oder zu reparieren.",
      },
      "preview-controls": {
        title: "Navigieren Sie durch die App und die Vorschau-Steuerelemente",
        text: "Vorschaupräsentation, App-Navigation und Prozesssteuerung haben separate Auswirkungen. Halten Sie den Rückpfad zu Ihrem Arbeitsbereich sichtbar, wenn Sie die Präsentation ändern.",
        steps: [
          "Verwenden Sie die App- und Agent-Steuerelemente, um zwischen der App und ihrer Konversation zu wechseln. Wählen Sie Apps auf Mobilgeräten aus Projekten oder dem Launcher aus.",
          "Öffnen Sie die Vorschauverwaltung über das Schraubenschlüsselsymbol für die verfügbaren Aktionen der aktuellen App. Verwenden Sie die vorhandenen Start-, Stopp- oder Zielsteuerelemente nur, wenn Sie diese Effekte beabsichtigen.",
          "Wenn im Browser Vor- und Zurück-Steuerelemente verfügbar sind, aktivieren Sie diese über die Vorschauoptionen. Für die Anzeige der Navigationssteuerung ist kein Neustart der App erforderlich.",
          "Verwenden Sie bei nativen App-Vorschauen die verfügbaren Workspace-Tools, Screenshots und Aktivitätssteuerelemente. Der Nur-App-Zugriff behält seine eingeschränkten Kontrollen.",
        ],
        recovery:
          "Wenn Eingaben oder Inhalte nicht mehr aktualisiert werden, überprüfen Sie vor dem erneuten Laden die Vorschauverbindung und den Zugriffsstatus. Vermeiden Sie es, während der Untersuchung nicht gespeicherte Eingaben in der App zu verwerfen.",
      },
      sharing: {
        title: "Teilen Sie eine App-Einladung",
        text: "„App teilen“ erstellt einen Nur-App-Zugriff auf die aufgelöste App. Es unterscheidet sich vom Veröffentlichen einer Veröffentlichung oder dem Teilen der Amble-Website.",
        steps: [
          "Wählen Sie im Projekt die Option „App teilen“. Überprüfen Sie den Computer-, App- und Nur-App-Bereich, bevor Sie eine Einladung erstellen.",
          "Erstellen Sie die Einladung explizit und senden Sie dann den Link oder den QR-Code. Für die Einlösung hat der Empfänger fünf Minuten Zeit; Dieses Fenster entspricht nicht der Lebensdauer des gewährten Zugriffs.",
          "Halten Sie den Host und die App für den Empfänger verfügbar. Überprüfen Sie freigegebene Geräte und entfernen Sie bei Bedarf den Zugriff über die vorhandenen Freigabekontrollen.",
        ],
        recovery:
          "Überprüfen Sie bei einer nicht verfügbaren Aktion „App teilen“ die Vorschaubereitschaft, die Computerverbindung und die Freigabeberechtigung. Erstellen Sie für eine abgelaufene Einladung explizit eine neue.",
      },
      publish: {
        title:
          "Veröffentlichen Sie eine App oder erstellen Sie einen lokalen Build",
        text: "Durch die Veröffentlichung wird eine Veröffentlichung für ein unterstütztes Ziel vorbereitet. Ein Vorschau-Link, eine Einladung zur geteilten App und eine veröffentlichte Store- oder Web-Veröffentlichung sind unterschiedliche Ergebnisse.",
        steps: [
          "Öffnen Sie die Explorer-Seitenleiste in der Kopfzeile des Arbeitsbereichs und wählen Sie die Registerkarte „Veröffentlichen“. „Simplified“ und „Full“ bieten dieselben Ziele, die vom Host unterstützt werden.",
          "Überprüfen Sie das Projekt, den Computer, die ausgewählte Quelle und das Ziel. Verwenden Sie „Lokal“ für einen verfügbaren lokalen Build-Workflow oder wählen Sie den von Ihnen gewünschten unterstützten Store, Desktop, Web oder benutzerdefinierten Zielort aus.",
          "Vervollständigen Sie die fehlende Einrichtung des Ziels, überprüfen Sie den Release-Effekt und bestätigen Sie die explizite Veröffentlichungs- oder Build-Aktion. Gespeicherte Entwürfe und Zielkonfigurationen bleiben in diesem Workflow erhalten.",
          "Überprüfen Sie nach Abschluss das resultierende Artefakt oder Ziel. Ein Befehl, der ein URL beendet oder zurückgibt, überprüft nicht allein die öffentliche Verfügbarkeit.",
        ],
        recovery:
          "Wenn das Ergebnis unbekannt ist, überprüfen Sie den vorhandenen Release-Status und die Wiederherstellung, bevor Sie es erneut versuchen. Bewahren Sie Bestätigungen und Veröffentlichungsberechtigungsanforderungen auf.",
      },
      "remote-desktop": {
        title: "Zeigen Sie einen Remote-Desktop an oder steuern Sie ihn",
        text: "Remotedesktop ist von einer App-Vorschau getrennt. Es nutzt die vorhandenen Zugriffs- und Betriebssystemberechtigungen des Computers. Durch die reine App-Freigabe wird der Desktop nicht autorisiert.",
        steps: [
          "Öffnen Sie den Remote-Desktop-Eintrag des ausgewählten Computers (falls angeboten), wählen Sie den gewünschten Bildschirm aus und befolgen Sie die Zugriffs- und Berechtigungsanweisungen.",
          "Der Betrachter übernimmt die Kontrolle, wenn der Computer dies zulässt. Wählen Sie „Nur anzeigen“, um das Video anzusehen, ohne Eingaben zu senden. Steuerung, Qualität, Audio und Bildschirmauswahl behalten ihre separaten Steuerelemente.",
          "Verwenden Sie „Vollbild“ für eine größere Ansicht. Wischen Sie auf einem Telefon von einer der Seitenkanten nach innen, um ausgeblendete Steuerelemente wiederherzustellen. Verwenden Sie in einem Browser den Vollbild-Exit oder Ihre konfigurierte Verknüpfung.",
          "Verwenden Sie „Trennen“, wenn Sie fertig sind. Überprüfen Sie die Tastaturkürzel für aktuelle Schließ-/Vollbild-Bindungen, anstatt von einer festen Tastenkombination auszugehen.",
        ],
        recovery:
          "Überprüfen Sie bei einer verweigerten oder leeren Aufnahme die Bildschirmaufnahme-/Eingabeberechtigung des Hosts und den Sitzungsstatus. Durch die Steuerung des gesamten Desktops werden andere Projekt- oder Agentenberechtigungen nicht erweitert.",
      },
      "remote-allowance": {
        title: "Verstehen Sie die Grenzen der Fernanzeige",
        text: "Die Fernanzeige kann Konto-, Verkehrs- und Zeitlimits unterliegen. Lesen Sie die vom verbundenen Host und Dienst gemeldeten Zuschüsse und Wiederherstellungen.",
        steps: [
          "Überprüfen Sie, ob die Sitzung lokal/IPC, direktes LAN oder einen Remote-Pfad verwendet. Die aktuelle kostenlose Richtlinie reserviert unbegrenzte Zeit für die lokale/IPC- und direkte LAN-Anzeige.",
          "Wenn das aktualisierte Remote-Kontingent aktiv ist, beinhaltet Free 30 Minuten pro Konto und UTC-Monat für Remote-App-Vorschauen. Gleichzeitige Sitzungen verlängern ihre Zeit und der Host muss sich anmelden. Für Remote-Desktops außerhalb des lokalen Netzwerks ist Premium oder höher erforderlich, während lokale und direkte LAN-Desktops unbegrenzt bleiben.",
          "Bei kostenpflichtigen Stufen entfällt die Obergrenze für die freie Zeit, während die anderen Kontingente beibehalten werden. Überprüfen Sie den tatsächlichen Kontoplan und die Serviceverfügbarkeit in den vorhandenen Mitgliedschaftskontrollen.",
        ],
        recovery:
          "Wenn das Kontingent für die Anzeige erschöpft ist, endet das Anzeigen, nicht aber das Koppeln, Versenden von Nachrichten oder Ausführen von Agentenarbeiten. Ein älterer Host oder ein nicht aktivierter Dienst meldet möglicherweise eine andere Verfügbarkeit; Verfolgen Sie den tatsächlichen Status.",
      },
      files: {
        title: "Projektdateien durchsuchen und bearbeiten",
        text: "Dateien und Explorer zeigen Inhalte innerhalb des autorisierten Bereichs des ausgewählten Projekts an. Überprüfen Sie vor der Bearbeitung den Arbeitsbereich und den Arbeitsbaum.",
        steps: [
          "Öffnen Sie Dateien oder den Explorer über die Tools oder Tab-Steuerelemente des Arbeitsbereichs. Wählen Sie eine unterstützte Datei aus, um sie anzuzeigen, oder verwenden Sie den verfügbaren Editor.",
          "Speichern Sie über die vorhandene Aktion des Editors. Behalten Sie nicht gespeicherte Entwürfe bei, wenn Sie unterstützende Ansichten wechseln oder das Layout ändern.",
          "Wenn sich eine Datei außerhalb Ihres Editors geändert hat, vergleichen Sie die Versionen und wählen Sie bewusst „Neu laden“ oder „Überschreiben“. Überschreiben kann die externe Änderung ersetzen.",
        ],
        recovery:
          "Überprüfen Sie bei einer nicht verfügbaren Datei die Verbindung, die Autorisierung und die ausgewählte Quelle. Ein Feature-Ordner oder ein sichtbarer Dateiname berechtigt nicht zum Zugriff auf Pfade außerhalb des genehmigten Projekts.",
      },
      changes: {
        title: "Überprüfen Sie Änderungen und Konflikte",
        text: "„Änderungen“ zeigt die aktuellen oder bereitgestellten Änderungen des ausgewählten Arbeitsbereichs an. Bei einem Konflikt müssen vor der Lösung die genauen Versionen überprüft werden.",
        steps: [
          "Öffnen Sie „Changes“ über den Explorer oder die GitHub-Oberfläche und wählen Sie die entsprechende Datei und die Arbeits-/bereitgestellte Seite aus.",
          "Lesen Sie den Unterschied, bevor Sie eine Lösung bereitstellen, verwerfen oder anwenden. Verwenden Sie Zeilen- oder Hunk-Aktionen nur, wenn der aktuelle Host sie unterstützt und anbietet.",
          "Überprüfen Sie bei einem Konflikt die verfügbaren Versionen im Konflikteditor und speichern Sie die beabsichtigte Lösung. Behalten Sie die vorhandenen Überschreibungs- und Zerstörungsbestätigungen bei.",
        ],
        recovery:
          "Wenn ein Diff veraltet ist, aktualisieren Sie die ausgewählte Repository-Ansicht und überprüfen Sie seine Quelle. Eine Aktualisierung ist nicht unbedingt ein Abruf von der Git-Fernbedienung.",
      },
      github: {
        title: "Benutzen Sie GitHub, Zweige und Arbeitsbäume",
        text: "Die GitHub-Oberfläche führt mit bearbeiteten Dateien in den aktuellen Arbeitsbaum. Es nutzt die vorhandenen Repository-, Staging- und Host-Berechtigungsinhaber.",
        steps: [
          "Öffnen Sie GitHub und überprüfen Sie den aktuellen Computer, das Projekt, den Arbeitsbaum und den Zweig. Verwenden Sie „Änderungen“ für Arbeits-/bereitgestellte Dateien und stellen Sie dann die Dateien bereit, die Sie einschließen möchten.",
          "Überprüfen Sie den bereitgestellten Satz und die Commit-Nachricht, bevor Sie die manuelle Commit-Aktion verwenden. Dieser Workflow schreibt den bereitgestellten Index fest; Andere generierte Commit-Aktionen können einen anderen Umfang haben.",
          "Verwenden Sie die Arbeitsbaumauswahl für registrierte Arbeitsbereiche in diesem Projekt und den aktuellen Zweig für den geschützten Zweigwechsel. Befolgen Sie alle Stash- oder Wiederherstellungsaufforderungen, bevor Sie mit Änderungen wechseln.",
          "Verwenden Sie Verlauf, Arbeitsbäume und PR/MR für ihre jeweiligen Ansichten. Öffnen Sie Git Tools für erweiterte Branch-, Stash-, Remote- und andere unterstützte Vorgänge.",
        ],
        recovery:
          "Befolgen Sie auf einem älteren Host ohne die native Git-Tools-Funktion die Aktualisierungsanleitung oder öffnen Sie Änderungen im Explorer. Löschen Sie einen Arbeitsbaum oder Zweig nicht nur, um ein Anzeigeproblem zu beheben.",
      },
      terminal: {
        title: "Öffnen Sie ein Terminal oder ein CLI-Profil",
        text: "Ein Terminal wird auf dem ausgewählten Computer in seinem genehmigten Arbeitsbereichskontext ausgeführt. Das Schließen der Ansicht und das Beenden des Prozesses sind getrennte Entscheidungen.",
        steps: [
          "Öffnen Sie Terminal über den Bildschirm „Neu“ oder über das Tools-/Registerkartenmenü des Arbeitsbereichs. Wählen Sie das Standardterminal oder ein konfiguriertes Profil und verwenden Sie dann die explizite Startaktion.",
          "Verwalten Sie Profile in den Einstellungen > Terminals des ausgewählten Computers. Überprüfen Sie das Profil und das Ziel, bevor Sie Befehle ausführen.",
          "Überprüfen Sie sowohl den Terminalverbindungsstatus als auch den Prozessstatus. Das erneute Verbinden einer Terminalansicht beweist nicht, dass ein Befehl erfolgreich war.",
          "Verwenden Sie nach Abschluss die vorhandenen Steuerelemente zum Stoppen oder Schließen und folgen Sie der Bestätigung des aktiven Prozesses.",
        ],
        recovery:
          "Überprüfen Sie bei Startfehlern die tatsächliche Fehler- und Profilkonfiguration des Terminals. Das Erscheinungsbild des Terminals ist eine optionale Erweiterung; Terminal und Profile bleiben eingebaut.",
      },
      activity: {
        title: "Finden Sie Arbeit, die Aufmerksamkeit erfordert",
        text: "Die Aktivität gruppiert echte Arbeit nach Aufmerksamkeit und Fortschritt, z. B. „Benötigt Ihren Input“, „Bereit zur Überprüfung“ und „Arbeiten“. App-Prozesse und Agentenaufmerksamkeit sind unterschiedliche Signale.",
        steps: [
          "Öffnen Sie „Aktivität“ und überprüfen Sie den Computer-/Projektumfang und die Filter.",
          "Wählen Sie die entsprechende Konversation aus, um sie zu lesen oder zu beantworten. Durch das bloße Öffnen der Aktivität werden nicht alle Elemente bestätigt.",
          "Überprüfen Sie das Ergebnis oder beantworten Sie die eigentliche Genehmigungs-/Eingabeanfrage in diesem Gespräch. Der Status „Laufend“ garantiert nicht, dass die App funktionsfähig ist oder die Überprüfung besteht.",
        ],
        recovery:
          "Wenn ein Status veraltet erscheint, überprüfen Sie die Hostverbindung und die neuesten Daten der Konversation. Behalten Sie die laufende Arbeit bei, während Sie ein fehlendes Update diagnostizieren.",
      },
      schedules: {
        title: "Erstellen oder verwalten Sie einen Zeitplan",
        text: "Zeitpläne führen konfigurierte Aufgaben für ein Projekt auf einem Computer aus. Sie hängen von den bestehenden Host-, Provider- und Berechtigungsanforderungen ab.",
        steps: [
          "Öffnen Sie Zeitpläne und erstellen oder bearbeiten Sie einen Eintrag. Wählen Sie Host vor Projekt aus, wenn eine Computerauswahl erforderlich ist, und beschreiben Sie dann die Aufgabe.",
          "Überprüfen Sie Wiederholung, Uhrzeit und Zeitzone. Behalten Sie für benutzerdefinierte Crons den genauen Ausdruck und die gespeicherte Zeitzone bei. Sommerzeitumstellungen können sich auf die lokalen Ausführungszeiten auswirken.",
          "Wählen Sie den verfügbaren Agenten, das Modell und die erweiterten Optionen aus und speichern Sie dann explizit. Verwenden Sie die vorhandenen Aktionen „Ausführen“, „Pause“, „Bearbeiten“ oder „Löschen“ für einen gespeicherten Zeitplan.",
        ],
        recovery:
          "Überprüfen Sie bei einem verpassten oder fehlgeschlagenen Lauf den Status dieses Zeitplans, die Computerkonnektivität und die Bereitschaft des Anbieters. Erfinden Sie bei der Fehlerbehebung keinen Ersatzrhythmus.",
      },
      notifications: {
        title: "Richten Sie Benachrichtigungen auf diesem Gerät ein",
        text: "In den Benachrichtigungseinstellungen wird beschrieben, wie dieses Gerät Sie benachrichtigen soll. Die Betriebssystemberechtigung und die Bereitstellungsverfügbarkeit des Computers bestimmen weiterhin, ob eine externe Warnung eintreffen kann.",
        steps: [
          "Öffnen Sie Einstellungen > Benachrichtigungen auf dem empfangenden Gerät und wählen Sie einen unterstützten Benachrichtigungsmodus aus.",
          "Überprüfen Sie die Berechtigungs- oder Bereitstellungsbeschränkungen des Betriebssystems getrennt von Ihrer ausgewählten Präferenz. Die Aktivität kann innerhalb von Amble sichtbar bleiben, auch wenn externe Warnungen nicht verfügbar sind.",
          "Verwenden Sie die verfügbaren Sound- und Teststeuerelemente, um den unterstützten Pfad dieses Geräts zu überprüfen. Überprüfen Sie die Verbindung des ausgewählten Computers erneut, wenn die Lieferung davon abhängt.",
        ],
        recovery:
          "Ein ausgewählter Modus oder ein erfolgreicher lokaler Test beweisen nicht, dass ein Offline-Computer eine spätere Warnung übermitteln kann. Befolgen Sie die angegebenen Berechtigungs- und Verbindungsanweisungen.",
      },
      "settings-search": {
        title: "Suchen Sie eine Einstellung und überprüfen Sie deren Umfang",
        text: "Die Einstellungen trennen dieses Gerät, Ihr Konto, einen ausgewählten Computer und die Projektkonfiguration. Ähnlich aussehende Namen können sich auf unterschiedliche Bereiche auswirken.",
        steps: [
          "Öffnen Sie die Einstellungen und suchen Sie nach der Funktion oder Steuerung, die Sie benötigen. Wählen Sie das Ergebnis aus, um sein tatsächliches Ziel anzuzeigen, einschließlich einer minimierten erweiterten Gruppe, falls zutreffend.",
          "Überprüfen Sie vor der Bearbeitung den Geräte- oder Computernamen. Ein gerätelokaler Alias ​​und ein computerweiter Name sind unterschiedliche Einstellungen.",
          "Verwenden Sie das vorhandene Verhalten „Speichern“, „Anwenden“ oder „Sofortiges Speichern“, das von diesem Eigentümer angezeigt wird. Ungültige Eingaben müssen vor der Übermittlung korrigiert werden; Bewahren Sie beim Öffnen von Offenlegungen Entwürfe auf.",
        ],
        recovery:
          "Überprüfen Sie bei einer fehlenden Einstellung Plattformunterstützung, Verbindung, Zugriff und Schnittstellenoffenlegung. Die Verfügbarkeit des Kontodienstes bestimmt nicht, ob lokale Einstellungen verwendet werden können.",
      },
      plugins: {
        title: "Verwalten Sie Plugins und Erweiterungen",
        text: "Ausführbare Plugins und Nur-Katalog-Erweiterungen sind unterschiedlich. Eine Auflistung, Vorschau oder Abbildung stellt keinen Beweis dafür dar, dass der Code installiert wurde oder auf dieser Plattform ausgeführt werden kann.",
        steps: [
          "Öffnen Sie die Plugin- oder Erweiterungseinstellungen des ausgewählten Computers für die Funktion, die Sie verwalten möchten.",
          "Überprüfen Sie die Quell-, Vertrauens-, Kompatibilitäts- und Plattformanforderungen, bevor Sie eine unterstützte Installations- oder Aktivierungsaktion verwenden.",
          "Öffnen Sie die Einstellungen eines installierten Plugins über den vorhandenen Eintrag. Verwenden Sie die Besitzersteuerelemente, um es zu deaktivieren oder zu entfernen und dabei alle von dieser Funktion beschriebenen beibehaltenen Einstellungen beizubehalten.",
        ],
        recovery:
          "Native Store-Clients können heruntergeladene ausführbare Erweiterungen einschränken. Befolgen Sie die tatsächliche Plattformbeschränkung, anstatt eine Katalogkarte als Installationspfad zu behandeln.",
      },
      marketplace: {
        title: "Durchsuchen Sie Marketplace-Apps und -Vorlagen",
        text: "Marketplace bietet Katalogmetadaten, Vorschauen und die von der aktuellen Plattform unterstützten Installations- oder Quellaktionen. Eine Vorschau ist unabhängig von Ihrem eigenen Projekt.",
        steps: [
          "Öffnen Sie Marketplace und verwenden Sie die Such- und Katalogsteuerelemente, um eine App oder Vorlage zu finden. Lesen Sie die Quellen- und Plattforminformationen.",
          "Nutzen Sie die verfügbare Vorschau, um das Beispiel zu prüfen. Verwenden Sie eine unterstützte Aktion „Hinzufügen“, „Herunterladen“ oder „Quelle“, wenn Sie beabsichtigen, Ihre eigene Kopie zu erstellen.",
          "Wählen Sie für die Projekterstellung den gewünschten Computer und das Ziel aus und schließen Sie die vorhandene Validierung ab. Konfigurieren Sie dann die Vorschau dieses Projekts und starten Sie es über seinen normalen Eigentümer.",
        ],
        recovery:
          "Wenn Katalogdaten oder Bilder nicht geladen werden können, überprüfen Sie die Konnektivität und den gemeldeten Status. Ein sichtbarer Offline-Eintrag beweist nicht, dass die Remote-Vorschau oder der Remote-Download derzeit verfügbar ist.",
      },
      "terminal-appearance": {
        title: "Passen Sie das Erscheinungsbild des Terminals an",
        text: "Terminal Appearance ist eine optionale Erweiterung für Schriftarten, Farben, Vorschau und den überprüften Ghostty-Import. Terminal-Arbeitsbereiche, Profile und Prozesssteuerung bleiben integriert.",
        steps: [
          "Wenn die unterstützte Erweiterung installiert ist, öffnen Sie Einstellungen > ausgewählter Computer > Plugins > Terminaldarstellung oder die entsprechende Command Center-Aktion.",
          "Bearbeiten Sie Schriftarten und Farben, überprüfen Sie die Vorschau und speichern Sie sie über die Steuerelemente der Erweiterung. Wählen Sie für den Ghostty-Import eine Datei aus und überprüfen Sie die vorgeschlagenen Werte, bevor Sie sie anwenden.",
          "Verwenden Sie „Zurücksetzen“ bewusst, wenn Sie die Darstellungsüberschreibungen löschen möchten. Durch das Entfernen der Erweiterung bleiben gespeicherte gerätelokale Überschreibungen erhalten.",
        ],
        recovery:
          "Wenn die Erweiterung fehlt oder nicht unterstützt wird, funktionieren normale Terminals weiterhin. Nutzen Sie bei Installationsproblemen die Plugin-Vertrauens-, Kompatibilitäts- und Plattformanleitung.",
      },
      website: {
        title: "Teile Amble oder bewerte die App",
        text: "Teilen Amble teilt die öffentliche Amble Website. Ihr Projekt, Ihre Dateien oder eine App-Einladung werden nicht geteilt.",
        steps: [
          "Öffnen Sie Einstellungen > Support > Info und wählen Sie „Teilen“ Amble.",
          "Wählen Sie „Link teilen“, um den Freigabedienst des Geräts zu öffnen, oder „Link kopieren“ für die vorbereitete Nachricht und den Website-Link. Beim Öffnen des Menüs wird keine Aktion ausgeführt.",
          "Auf unterstützten Android- oder iOS-Geräten verwenden Sie Rate Amble, um den angegebenen Store zu öffnen. Die Bewertung bleibt optional.",
        ],
        recovery:
          "Wenn die Freigabe nicht verfügbar ist, wählen Sie Link kopieren. Durch das Öffnen eines Aktienblatts wird die Lieferung nicht bestätigt. Verwenden Sie stattdessen „App teilen“ im Projekt, um jemanden zu einer App einzuladen.",
      },
      unavailable: {
        title: "Warum ist die Vorschau- oder Share-App nicht verfügbar?",
        text: "Vorschau und Freigabe hängen von der Computerverbindung, der App-Bereitschaft, den unterstützten Funktionen und dem entsprechenden Zugriff ab. Jede Anforderung hat ihre eigene Wiederherstellung.",
        steps: [
          "Überprüfen Sie, ob der ausgewählte Computer angeschlossen ist und Sie die gewünschte App oder das gewünschte Projekt öffnen.",
          "Öffnen Sie als Eigentümer oder Entwickler das Vorschau-Setup und überprüfen Sie Startfehler oder fehlende App-Befehle. Für einen reinen App-Zugriff bitten Sie den App-Besitzer, die App zu starten.",
          "Überprüfen Sie für „App teilen“ die Freigabeberechtigung und die aufgelöste App. Durch das Erstellen einer neuen Einladung wird ein fehlgeschlagener App-Start nicht behoben.",
        ],
        recovery:
          "Verwenden Sie die Setup- oder Wiederholungsaktion des spezifischen Fehlers. Bei verweigertem oder widerrufenem Zugriff wenden Sie sich bitte an den Eigentümer. Bei einem Offline-Computer schließen Sie ihn zunächst wieder an.",
      },
      "provider-recovery": {
        title:
          "Reparieren Sie einen nicht verfügbaren Agenten oder ein nicht verfügbares Modell",
        text: "Agentensoftware, Kontoauthentifizierung, Modellverfügbarkeit und Hostkonnektivität können unabhängig voneinander ausfallen. Nutzen Sie den gemeldeten Fehler, um den nächsten Schritt auszuwählen.",
        steps: [
          "Behalten Sie das fehlgeschlagene Gespräch und lesen Sie den Fehler. Vergewissern Sie sich, dass der gewünschte Computer angeschlossen ist.",
          "Überprüfen Sie in den AI & Agents-Einstellungen dieses Computers die Bereitschaft der Agentensoftware und die ausgewählte Anbieterverbindung. Schließen Sie die angebotene Anmeldung oder Schlüsselwiederherstellung explizit ab.",
          "Überprüfen Sie die Modellzugriffs- und Nutzungsbeschränkungen. Wählen Sie nur dann ein anderes bereits verfügbares Modell aus, wenn es Ihren Absichten entspricht, und wiederholen Sie die Anfrage dann explizit.",
        ],
        recovery:
          "Wenn ein Anbieter einen Ausfall oder eine Kontingentbegrenzung meldet, helfen wiederholte identische Wiederholungsversuche möglicherweise nicht weiter. Notieren Sie den korrigierten Fehler und die Zeit für den Support. Geben Sie niemals Schlüssel oder Anmeldetokens weiter.",
      },
      diagnostics: {
        title: "Sammeln Sie Diagnosedaten sicher",
        text: "Die Diagnose beschreibt den aktuellen App- und Verbindungsstatus zur Fehlerbehebung. Beim Öffnen der Hilfe wird die Diagnose nicht automatisch ausgeführt.",
        steps: [
          "Wählen Sie unten „Diagnose“ oder aus dem Feld „?“ aus. Speisekarte. Die Einstellungen behalten auch ihre Diagnosekontrollen bei.",
          "Lesen Sie den Bericht und seine App-/Computerversion und seinen Verbindungskontext. Verwenden Sie das explizite Diagnosesteuerelement „Kopieren“, wenn Sie es freigeben möchten.",
          "Überprüfen Sie kopierte Texte und Screenshots, bevor Sie sie veröffentlichen. Entfernen Sie private Projektinhalte, Anmeldeinformationen und Einladungsdetails aus Ihrem Bericht.",
        ],
        recovery:
          "Ein Diagnosebericht ist ein Beweis, keine automatische Reparatur. Befolgen Sie die tatsächlichen Anweisungen oder fügen Sie dem überprüften Bericht eine klare Problembeschreibung bei.",
      },
      "issue-report": {
        title: "Melden Sie ein Problem oder fordern Sie Hilfe an",
        text: "Der ? Die Problemaktion GitHub im Menü öffnet das Problemberichtsziel von Amble. Öffentliche Ausgaben eignen sich für reproduzierbare Produktprobleme, nicht für Geheimnisse oder private Projektdateien.",
        steps: [
          "Suchen Sie zunächst nach der entsprechenden Anleitung und der Fehlerbehebung selbst. Behalten Sie die aktuelle Arbeit bei und halten Sie fest, was Sie erwartet haben und was tatsächlich passiert ist.",
          "Erfassen Sie die Amble App-Version, die betroffene Computerversion, das Gerät/die Plattform und eine kurze Sequenz, die das Problem reproduziert. Geben Sie einen Diagnosecode an, wenn einer angezeigt wird.",
          "Wählen Sie die Problemaktion GitHub unten oder im ? Speisekarte. Überprüfen Sie die vorhandenen Berichte des Reiseziels und verwenden Sie dann das entsprechende Problemformular.",
          "Geben Sie nur überprüfte Diagnosen und Screenshots weiter. Erwähnen Sie, ob das Problem eine lokale Arbeit, einen Remotecomputer, eine gemeinsam genutzte App oder eine veröffentlichte Version betrifft.",
        ],
        recovery:
          "GitHub fordert Sie möglicherweise auf, sich anzumelden. Durch das Melden eines Problems wird kein Support-Zugriff auf Ihren Computer oder Ihr Projekt gewährt, und dieses Hilfecenter startet kein AI-Support-Gespräch.",
      },
      updates: {
        title: "Überprüfen Sie Versionen, Updates und Versionshinweise",
        text: "Die App auf Ihrem Gerät und der Host auf einem angeschlossenen Computer können unterschiedliche Versionen haben. Für eine neuere Funktion ist möglicherweise ein neuerer Host erforderlich, ohne dass vorhandene gespeicherte Verbindungen geändert werden müssen.",
        steps: [
          "Verwenden ? > Was gibt es Neues? Lesen Sie die Versionshinweise. Überprüfen Sie die Version dieser App unter Einstellungen > Support > Info.",
          "Verwenden Sie das ? Verwenden Sie die Versionshinweise des Menüs zum verbundenen Computer oder die Einstellungen dieses Computers, um seine Host-Version zu identifizieren. Der Offline-Status unterscheidet sich von einer unbekannten installierten Version.",
          "Befolgen Sie die vorhandenen Update-Benachrichtigungen oder Update-Kontrollen für die betroffene Plattform. Speichern Sie die Arbeit und befolgen Sie alle Neustart- oder Installationsanweisungen, bevor Sie ein Update anwenden.",
        ],
        recovery:
          "Für eine Funktion, die auf einem älteren Host als nicht verfügbar markiert ist, verwenden Sie den unterstützten Fallback oder aktualisieren Sie diesen Host. Löschen Sie keine Paarungen oder gespeicherten Verbindungen als Aktualisierungsschritt, es sei denn, eine explizite Migration erfordert dies.",
      },
    },
  },
  providerRestrictions: {
    title: "Es gelten Anbieterbeschränkungen",
    body: "Einige Anbieter schränken das Teilen oder Verleihen des Zugriffs ein. Geben Sie keine Modelle von Anbietern weiter, für die Einschränkungen gelten. Dies kann dazu führen, dass Ihr Konto gesperrt wird. Überprüfen Sie die Bedingungen jedes Anbieters.",
    restricted: "Eingeschränkt",
    restrictedHint:
      "{{provider}} schränkt den Zugriff auf das Teilen oder Verleihen ein.",
    termsLink: "Bedingungen des Anbieters",
    termsLabel: "{{provider}} Nutzungsbedingungen",
  },
  mobileSubscriptionRead: {
    checking: "Abonnementstatus wird geprüft…",
    unreachable:
      "Der Abonnementdienst kann nicht erreicht werden. Versuchen Sie erneut, Ihren Plan zu überprüfen.",
    appleUnavailable:
      "Der App Store kann den Abonnementstatus derzeit nicht überprüfen. Versuchen Sie es später noch einmal.",
    storeUnavailable:
      "Der Store Ihres Geräts ist nicht verfügbar. Versuchen Sie erneut, die Store-Verbindung herzustellen.",
    retry: "Erneut versuchen",
    unavailable:
      "Der Abonnementstatus ist nicht verfügbar. Versuchen Sie erneut, Ihren Plan zu überprüfen.",
  },
  purchaseHostNote: {
    mobileNote:
      "Ihr Abonnement gilt für Ihr Konto. Zum Abonnieren ist keine Computerverbindung erforderlich.",
    note: "Abonnieren Sie mit dem Konto, bei dem Ihr Amble Gastgeber angemeldet ist. Das Upgrade aktualisiert diesen Host.",
  },
  projectRemovalSchedules: {
    title: "Aktive Zeitpläne verwenden dieses Projekt",
    message:
      "Bei der nächsten Ausführung dieser Zeitpläne kann „{{projectName}}“ wieder hinzugefügt werden. Dateien auf der Festplatte werden nicht geändert.",
    moveTo: "Verschieben nach",
    chooseProject: "Wählen Sie ein Projekt",
    noDestination:
      "Kein anderes Projekt auf diesem Computer kann diese Zeitpläne ausführen.",
    moveHint:
      "Verschobene Zeitpläne werden im Ordner des ausgewählten Projekts ausgeführt. Dateien werden nicht verschoben.",
    checkFailed:
      "Amble konnte nicht auf jedem Computer nach Zeitplänen suchen, die dieses Projekt verwenden.",
    failed:
      "Konnte nicht aktualisiert werden: {{names}}. Das Projekt wurde nicht entfernt.",
    pause: "Anhalten und entfernen",
    move: "Verschieben und entfernen",
    keep: "Nur entfernen",
  },
  retiredHostedModel: {
    label: "Modell nicht verfügbar",
    reason:
      "Amble bietet dieses Modell bzw. diesen Anbieter nicht mehr an (gehostete Modelle und OmniRoute). Wählen Sie einen anderen Anbieter oder ein anderes Modell, um fortzufahren.",
  },
  remoteViewingAllowance: {
    desktopOffNetwork:
      "Remote-Desktop außerhalb Ihres lokalen Netzwerks ist ab Amble Premium verfügbar. Stellen Sie eine Verbindung über dasselbe Netzwerk her oder aktualisieren Sie den Plan des Computers.",
    desktopOffNetworkWithoutPurchases:
      "Remote-Desktop außerhalb Ihres lokalen Netzwerks ist im Plan dieses Computers nicht verfügbar. Sie können weiterhin eine Verbindung über das lokale Netzwerk herstellen.",
    localOnlyTitle: "Remote Viewing ist ab Premium verfügbar",
    localOnlyBody:
      "Die Fernanzeige außerhalb Ihres lokalen Netzwerks ist auf Amble Premium und höher verfügbar. Das lokale Netzwerk funktioniert weiterhin. Stellen Sie eine Verbindung über dasselbe Netzwerk her oder aktualisieren Sie den Plan des Computers.",
    localOnlyBodyWithoutPurchases:
      "Die Remote-Anzeige außerhalb Ihres lokalen Netzwerks ist im Plan dieses Computers nicht verfügbar. Das lokale Netzwerk funktioniert weiterhin.",
    unavailableWithoutPurchases:
      "Die Fernanzeige ist nicht verfügbar. Überprüfen Sie die Anmeldung des Computers und das verbleibende Kontingent oder stellen Sie eine Verbindung über das lokale Netzwerk her.",
    exhaustedWithoutPurchases:
      "Die Remote-Anzeigezeit für das Konto dieses Computers ist für diesen Monat aufgebraucht. Sie können weiterhin eine Verbindung über das lokale Netzwerk herstellen.",
    exhaustedWithoutPurchasesReset:
      "Die Remote-Anzeigezeit für das Konto dieses Computers ist für diesen Monat aufgebraucht. Es setzt {{date}} zurück. Sie können weiterhin eine Verbindung über das lokale Netzwerk herstellen.",
    exhaustedTitle: "Die Remote-Viewing-Zeit ist aufgebraucht",
    exhaustedBody:
      "Sie haben Ihre 30 Minuten Remote Viewing für diesen Monat genutzt. Upgraden Sie auf Premium, um fortzufahren.",
    exhaustedBodyReset:
      "Sie haben Ihre 30 Minuten Remote Viewing für diesen Monat genutzt. Es setzt {{date}} zurück oder führt ein Upgrade auf Premium durch, um fortzufahren.",
    ownerBody:
      "Die Remote-Anzeigezeit für das Konto dieses Computers ist für diesen Monat aufgebraucht. Der Kontoinhaber kann auf Premium upgraden, um fortzufahren.",
    hoursUsedTitle: "Monatliche Fernanzeige aufgebraucht",
    hoursUsedBody:
      "Sie haben die Remote Viewing-Stunden dieses Monats in Ihrem Plan verwendet. Das lokale Netzwerk funktioniert weiterhin.",
    hoursUsedBodyReset:
      "Sie haben die Remote Viewing-Stunden dieses Monats in Ihrem Plan verwendet. Sie setzen {{date}} zurück. Das lokale Netzwerk funktioniert weiterhin.",
    probableTitle: "Fernanzeige nicht verfügbar",
    probableBody:
      "Möglicherweise sind für das Konto dieses Computers in diesem Monat keine 30 kostenlosen Minuten für die Remote-Anzeige mehr verfügbar oder es ist von Amble abgemeldet. Der Kontoinhaber kann auf Premium upgraden, um fortzufahren.",
    upgrade: "Upgrade auf Premium",
    dismiss: "Schließen",
    code: "Code: {{code}}",
    selfConnect: "Richten Sie Ihre eigene Verbindung ein",
    selfConnectAccessibility:
      "Lesen Sie, wie Sie eine Verbindung ohne das Relais von Amble herstellen",
  },
  multiAccountNotice: {
    notice:
      "Amble unterstützt die Verbindung von mehr als einem Konto. Das Führen mehrerer Konten verstößt nicht immer gegen die Regeln eines Anbieters. Die Verwendung mehrerer Konten, um die Nutzungsbeschränkungen zu überschreiten, kann jedoch verstoßen, und Ihr Anbieter kann sie kennzeichnen oder sperren. Benutzen Sie nur Ihre eigenen Konten und geben Sie diese niemals weiter.",
    noticeStrict:
      "Amble unterstützt die Verbindung von mehr als einem Konto. Die Verwendung mehrerer Konten zur Überschreitung der Nutzungsbeschränkungen ist von diesem Anbieter jedoch ausdrücklich untersagt und Ihre Konten können gesperrt werden. Benutzen Sie nur Ihre eigenen Konten und geben Sie diese niemals weiter.",
    switching:
      "Wenn Sie das Konto wechseln, um die Nutzungsbeschränkungen zu überschreiten, verstoßen Sie möglicherweise gegen die Regeln Ihres Anbieters.",
    termsLink: "Bedingungen des Anbieters",
    termsLabel: "{{provider}} Nutzungsbedingungen",
  },
  ambleRouting: {
    tab: "Amble Routing",
    loading: "Route wird geladen…",
    emptyTitle: "Fügen Sie Ihr erstes Modell hinzu",
    emptyBody:
      "Wählen Sie einen gespeicherten Schlüssel oder Login und ein Modell aus und fügen Sie dann weitere hinzu, damit Amble irgendwo weitermachen kann.",
    add: {
      open: "Modell hinzufügen",
      title: "Fügen Sie ein Modell hinzu",
      connection: "Schlüssel oder Login",
      connectionPlaceholder: "Wählen Sie einen Schlüssel oder ein Login",
      model: "Modell",
      modelPlaceholder: "Wählen Sie ein Modell",
      noConnections:
        "Auf diesem Computer sind keine gespeicherten Schlüssel oder Anmeldungen verfügbar.",
      openConnections: "Offene Verbindungen",
      noModels: "Keine Modelle aufgeführt",
      submit: "Zur Liste hinzufügen",
      cancel: "Abbrechen",
      allowNewService: "Wechseln zu {{service}} zulassen",
      notNow: "Nicht jetzt",
      validation: {
        missing_connection: "Wählen Sie einen Schlüssel oder ein Login.",
        missing_model: "Wählen Sie ein Modell.",
        duplicate:
          "Dieses Modell ist bereits für diesen Schlüssel oder Login aufgeführt.",
        unknown: "Diese Wahl ist nicht mehr verfügbar.",
        full: "Die Liste ist voll.",
      },
    },
    returnToTop: {
      label: "Beim Zurücksetzen nach oben zurückkehren",
      hint: "Kehren Sie zum ersten Eintrag zurück, sobald das Limit erreicht ist.",
    },
    row: {
      position: "Position {{index}}",
      moveUp: "Bewegen Sie {{model}} nach oben",
      moveDown: "Bewegen Sie {{model}} nach unten",
      remove: "{{model}} entfernen",
      use: "Verwenden Sie {{model}}",
      reorder: "{{model}} neu anordnen",
      subscription: "Abonnement-Login",
      manualOnly: "Nur manuell",
      defaultModel: "Standardmodell",
      missingConnection: "Nicht verfügbar",
    },
    health: {
      running: "Amble Routing läuft",
      runningOn: "Amble Routing läuft · {{name}}",
      movedTo: "Amble Routing verschoben auf {{name}} · {{reason}}",
      moved:
        "Amble Weiterleitung auf das nächste Konto verschoben · {{reason}}",
      exhausted: "Amble Routing: Jedes Konto ist an seiner Grenze",
      paused: "Amble Routing ist ausgeschaltet",
      reason: {
        usage: "Sitzungslimit erreicht",
        rate: "Ratenlimit erreicht",
        authentication: "Anmeldung erforderlich",
        error: "Anbieterfehler",
      },
      unavailable: {
        unsupported: "Amble Routing-Status auf diesem Computer nicht verfügbar",
        stale: "Amble Der Routing-Status ist veraltet",
        unreachable: "Amble Routing-Status nicht verfügbar",
        error: "Amble Routing erfordert Aufmerksamkeit",
      },
    },
    mode: {
      short: "Beginnt in",
      label: "Startmodus für {{model}}",
      providerDefault: "Anbietervorgabe",
      unknown: "{{mode}} (nicht angeboten)",
      acceptDefault: "Eigene Genehmigungen zulassen",
      acceptDefaultLabel:
        "Erlauben Sie {{model}}, seine eigenen Genehmigungen zu verwenden, wenn Amble hier einen Chat wechselt",
      acceptDefaultHint:
        "Dieser Anbieter verfügt über keine Berechtigungsmodi. Ausgeschaltet, Amble schaltet keinen Chat darauf um. Der Chat läuft mit den eigenen Standardgenehmigungen des Anbieters.",
    },
    status: {
      ready: "Bereit",
      active: "Aktiv",
      cooling: "Abkühlen bis {{time}}",
      coolingUnknown: "Abkühlung",
      attention: "Bitte prüfen",
      attentionSignIn: "Benötigt Aufmerksamkeit: Melden Sie sich erneut an",
      attentionMissing:
        "Benötigt Aufmerksamkeit: Schlüssel oder Login nicht verfügbar",
      off: "Aus",
      stale: "Der Status ist möglicherweise veraltet.",
    },
    saving: "Wird gespeichert …",
    saveError: {
      failed:
        "Konnte nicht gespeichert werden. Die Liste ist wieder so, wie sie war.",
      denied:
        "Nicht gespeichert. Nur Personen mit Vollzugriff können das Routing ändern.",
      offline: "Nicht gespeichert. Dieser Computer ist offline.",
      conflict:
        "Die Liste wurde an anderer Stelle geändert. Es wurde neu geladen; versuchen Sie es erneut.",
      dismiss: "Schließen",
      unknown:
        "Das Speichern konnte nicht bestätigt werden. Zeigt, was dieser Computer jetzt hat.",
      consent:
        "Hinzugefügt, aber der Wechsel zu seinem Dienst ist noch nicht erlaubt. Entfernen Sie es und fügen Sie es erneut hinzu.",
    },
    state: {
      retry: "Erneut versuchen",
      offlineTitle: "Dieser Computer kann nicht erreicht werden",
      offlineBody:
        "Stellen Sie die Verbindung erneut her, um die Route anzuzeigen und zu bearbeiten.",
      deniedTitle: "Das Routing wird von Personen mit Vollzugriff verwaltet",
      deniedBody: "Bitten Sie jemanden mit Vollzugriff, diese Liste zu ändern.",
      unsupportedTitle:
        "Aktualisieren Sie diesen Computer, um Amble Routing zu verwenden",
      unsupportedBody:
        "Amble dieses Computers enthält noch kein Amble Routing.",
      failedTitle: "Routing konnte nicht geladen werden",
      failedBody: "Es wurde nichts geändert. Versuchen Sie es erneut.",
      detail: "Einzelheiten: {{detail}}",
    },
    picker: {
      unavailable: "Amble Routing kann noch nicht ausgeführt werden.",
      openSettings: "Öffnen Sie die Routing-Einstellungen",
      listLabel: "Amble Konten in Prioritätsreihenfolge weiterleiten",
      serving: "Wird jetzt serviert",
      standby: "Als nächstes dran",
      off: "Aus",
      atLimit: "Am Limit",
      atLimitUntil: "Am Limit: {{reason}}, zurück bei {{time}}",
    },
    diagnostic: {
      title: "Die gespeicherte Routingliste konnte nicht gelesen werden",
      body: "Amble begann mit einer leeren Liste und ließ die beschädigte Datei unberührt. Das Speichern ist möglicherweise nicht verfügbar, bis das Problem behoben ist.",
    },
    disclosure: {
      notice:
        "Verwenden Sie nur Konten, die Sie besitzen und für die Sie bezahlen. Wenn einer einen Fehler zurückgibt, fährt Amble mit dem nächsten fort. Dies ist für Personen mit mehreren kostenpflichtigen Konten gedacht und nicht für den Wechsel zwischen kostenlosen Konten oder kostenlosen Stufen. Einige Anbieter beschränken die Anzahl der Konten, die eine Person besitzen darf, oder erlauben keine zusätzlichen Konten oder Projekte, um die Nutzungsbeschränkungen zu umgehen. Sie sind dafür verantwortlich, die Bedingungen des jeweiligen Anbieters einzuhalten.",
      header:
        "Amble probiert diese der Reihe nach aus. Wenn einer fehlschlägt, setzt der nächste Ihren Chat fort. Es gelten weiterhin die eigenen Bedingungen und Beschränkungen jedes Dienstes.",
      newServiceNote:
        "Wenn Sie zu {{service}} wechseln, wird der Verlauf dieses Chats, einschließlich Dateiinhalten und Tool-Ergebnissen, an {{service}} gesendet.",
      separateAccounts:
        "Ich besitze dieses Konto und die Bedingungen des Anbieters gestatten mir die Nutzung auf diese Weise.",
      multipleLogins:
        "Es ist mehr als ein {{service}}-Abonnement-Login aufgeführt. Amble wechselt nicht automatisch zwischen ihnen.",
      freeTier:
        "{{service}} kann kostenlose Chats nutzen, um seine Produkte zu verbessern.",
    },
  },
  credentialPool: {
    title: "Konten und Schlüssel",
    info: "Konten und API Schlüssel Amble können für jeden Anbieter in der angezeigten Reihenfolge verwendet werden. Auf diesem Computer gespeichert.",
    add: "Konto hinzufügen",
    addShort: "Hinzufügen",
    loading: "Konten und Schlüssel werden geladen…",
    retry: "Erneut versuchen",
    loadError: "Konten und Schlüssel konnten nicht geladen werden.",
    offlineTitle: "Dieser Computer ist offline",
    offlineBody:
      "Stellen Sie eine Verbindung zu diesem Computer her, um seine Konten und Schlüssel zu verwalten.",
    emptyTitle: "Noch keine Konten oder Schlüssel",
    emptyBody:
      "Fügen Sie ein Konto oder einen API-Schlüssel hinzu oder lassen Sie Amble die Logins verwenden, mit denen Sie bereits auf diesem Computer angemeldet sind.",
    kind: {
      apiKey: "API-Schlüssel",
      signedIn: "Angemeldet",
      account: "Anmeldekonto",
    },
    source: {
      environment: "Aus Ihrer Umgebung",
      claudeCode: "Geteilt mit Claude Code",
      codexCli: "Kopiert von Codex CLI",
    },
    status: {
      ready: "Bereit",
      cooling: "Abkühlen bis {{time}}",
      coolingNoTime: "Abkühlung",
      needsSignIn: "Anmeldung nötig",
      needsSignInReason: "Anmeldung erforderlich ({{reason}})",
      paused: "Einige Modelle machten eine Pause",
    },
    reason: {
      rate: "Tarifbegrenzung",
      billing: "Abrechnung",
      signIn: "Anmeldung abgelaufen",
    },
    duplicate:
      "Gleiches Konto wie {{label}}; Dadurch wird kein zusätzliches Limit hinzugefügt.",
    menu: {
      turnOn: "Einschalten",
      checkAndTurnOn: "Schlüssel prüfen und einschalten",
      turnOff: "Ausschalten",
      edit: "Bearbeiten",
      rename: "Umbenennen",
      signIn: "Anmelden",
      label: "Aktionen für {{label}}",
      moveUp: "Nach oben",
      moveDown: "Nach unten",
      refresh: "Anmeldung aktualisieren",
      reset: "Status zurücksetzen",
      remove: "Entfernen",
    },
    remove: {
      cliMessage:
        "Entfernen Sie diese Verbindung aus Amble. Die Anmelde- und Konversationsdateien verbleiben auf diesem Computer.",
      title: "{{label}} entfernen?",
      message:
        "Dadurch wird der gespeicherte Login oder Schlüssel für {{label}} von diesem Computer gelöscht. Sie werden dadurch nicht von {{provider}} abgemeldet.",
      confirm: "Entfernen",
    },
    rotation: {
      label: "Drehung für {{provider}}",
      title: "Drehung",
      cacheNote:
        "Das Wechseln des Kontos während einer Konversation führt dazu, dass der Anbieter die gesamte Konversation zum vollen Preis erneut liest, da Caches zu einem Konto gehören.",
      fillFirst: "In der richtigen Reihenfolge verwenden",
      fillFirstHint:
        "Benutzen Sie das erste Konto, bis es aufgebraucht ist, dann das nächste.",
      roundRobin: "Abwechselnd",
      roundRobinHint: "Wechseln Sie bei jeder Nutzung zum nächsten Konto.",
      leastUsed: "Am wenigsten genutzt",
      leastUsedHint:
        "Benutzen Sie das Konto mit den bisher wenigsten Anfragen.",
      random: "Zufällig",
      randomHint: "Wählen Sie ein beliebiges fertiges Konto aus.",
    },
    adopt: {
      title: "Verwenden Sie Logins, bei denen ich bereits angemeldet bin",
      body: "Amble verwendet den Claude-Code und die Codex-Anmeldungen, die sich bereits auf diesem Computer befinden, sowie alle API-Schlüssel in der Umgebung. Claude Die Anmeldung des Codes wird vor Ort geteilt und aktualisiert oder auf einem Mac aus dem Schlüsselbund kopiert, sobald Sie dies zulassen; Codex wird kopiert. Wenn Sie dies deaktivieren, werden diese Einträge entfernt. Es meldet Sie nicht von Claude Code oder Codex ab.",
      confirmTitle: "Vorhandene Logins nutzen?",
      confirmMessage:
        "Amble verwendet den Claude-Code und die Codex-Anmeldungen auf diesem Computer sowie alle API-Schlüssel in der Umgebung.",
      confirm: "Einschalten",
    },
    keychain: {
      title: "Claude Code-Anmeldung im Schlüsselbund",
      body: "Nicht kopiert. Amble kann eine Schlüsselbundanmeldung auf diesem Computer nur verwenden, nachdem Sie das Kopieren zugelassen haben.",
      allow: "Überprüfen und zulassen",
      allowed:
        "Amble kann eine Kopie des Schlüsselbund-Zugriffstokens dieses Computers in einer privaten Datei aufbewahren. Wenn Sie die obige Einstellung deaktivieren, wird sie zusammen mit dem mit diesem Konto gespeicherten Chat-Verlauf entfernt.",
      confirmTitle: "Schlüsselbund-Anmeldung kopieren?",
      confirmMessage:
        "Bei diesem Computer handelt es sich um einen Mac, bei dem Claude Code seine Anmeldung im Schlüsselbund behält. Um es zu verwenden, kopiert Amble sein kurzlebiges Zugriffstoken in eine private Datei im Kontoordner von Amble auf diesem Computer, die nur von Ihrem Benutzerkonto gelesen werden kann. Der Erneuerungstoken wird nicht kopiert und das Schlüsselbundelement wird nicht geändert. macOS kann auf diesem Computer um Erlaubnis bitten. Wenn Sie die Verwendung bestehender Anmeldungen deaktivieren oder sich vom Claude-Code abmelden, werden das Konto, die Kopie und der mit diesem Konto gespeicherte Chat-Verlauf entfernt.",
      confirm: "Token kopieren",
      decline: "Nicht kopieren",
    },
    connection: {
      off: "Aus",
      unverified:
        "Schlüssel nicht geprüft: Dieser Anbieter unterstützt keine Prüfung",
      copiedLogin:
        "Von einem anderen Computer kopiert und hier als einfache Datei gespeichert. Entfernen Sie es und melden Sie sich stattdessen auf diesem Computer an.",
    },
    sheet: {
      chooseCli: "{{agent}} Anmeldung",
      chooseCliHint:
        "Benennen Sie das Konto und melden Sie sich dann mit {{agent}} CLI an.",
      title: "Konto hinzufügen",
      chooseClaude: "Claude Anmelden",
      chooseClaudeHint:
        "Genehmigen Sie den Zugriff in Ihrem Browser und fügen Sie dann den Code ein.",
      chooseCodex: "Codex Anmelden",
      chooseCodexHint: "Geben Sie auf der Anmeldeseite einen Einmalcode ein.",
      chooseKey: "API-Schlüssel",
      chooseKeyHint:
        "Fügen Sie den Schlüssel eines Anbieters ein. Es ist auf diesem Computer gespeichert.",
      back: "Zurück",
      close: "Schließen",
      cancel: "Abbrechen",
      done: "Fertig",
    },
    key: {
      provider: "Anbieter",
      providerPlaceholder: "Anbieter wählen",
      name: "Name",
      namePlaceholder: "Zum Beispiel Arbeit",
      apiKey: "API-Schlüssel",
      apiKeyPlaceholder: "Fügen Sie einen Schlüssel ein",
      endpoint: "Endpunkt (optional)",
      endpointPlaceholder: "https://",
      note: "Auf diesem Computer gespeichert. Der Schlüssel wird hier nicht mehr angezeigt.",
      save: "Schlüssel sichern",
      saved: "Schlüssel gespeichert.",
      errorProvider: "Wählen Sie einen Anbieter.",
      errorKey: "Fügen Sie einen Schlüssel ein.",
    },
    login: {
      starting: "Anmeldung wird gestartet…",
      openLink: "Anmeldeseite öffnen",
      copyLink: "Link kopieren",
      copied: "Kopiert",
      claudeSteps:
        "Öffnen Sie die Anmeldeseite, genehmigen Sie den Zugriff und fügen Sie dann den angezeigten Code ein.",
      codeLabel: "Code von der Anmeldeseite",
      codePlaceholder: "Fügen Sie den Code ein",
      finish: "Beenden Sie die Anmeldung",
      codexSteps:
        "Öffnen Sie die Anmeldeseite und geben Sie diesen Code ein. Amble wird von selbst beendet.",
      userCode: "Ihr Code",
      copyCode: "Code kopieren",
      waiting: "Warten auf Genehmigung…",
      added: "Angemeldet. Das Konto wurde hinzugefügt.",
      failed: "Die Anmeldung wurde nicht abgeschlossen.",
      expired: "Diese Anmeldung ist abgelaufen. Beginnen Sie erneut.",
      retry: "Beginnen Sie erneut",
      errorCode: "Fügen Sie zuerst den Code ein.",
    },
    missingAgent: {
      status: "{{agent}} ist auf diesem Computer nicht installiert",
      body: "Dieses Konto ist angemeldet, aber es kann nichts darauf ausgeführt werden, bis {{agent}} installiert ist.",
      setUp: "{{agent}} einrichten",
      beforeSignIn:
        "{{agent}} ist auf diesem Computer nicht installiert. Sie können sich jetzt anmelden; Das Konto kann verwendet werden, sobald {{agent}} installiert ist.",
    },
    naming: {
      name: "Name (optional)",
      placeholder:
        "Lassen Sie das Feld leer, um die E-Mail-Adresse des Kontos zu verwenden",
    },
  },
  heartbeatTiming: {
    nextIn: "als nächstes in {{time}}",
    due: "jetzt fällig",
    running: "läuft jetzt",
  },
  documentTools: {
    remoteImages: {
      notice: "Webbilder blockiert: {{count}}",
      load: "Bilder laden",
      loadLabel: "Laden Sie die blockierten Webbilder in dieses Dokument",
      blockedLabel: "Remote-Bild blockiert",
    },
    quoteAsk: {
      action: "Zitieren und fragen",
      actionLabel:
        "Fragen Sie in einem neuen Chat nach der ausgewählten Passage",
      busy: "Chat wird gestartet…",
      note: "Sendet nur die ausgewählte Passage und den Pfad dieser Datei an einen neuen Chat, wenn Sie auf die Schaltfläche klicken. Nichts anderes aus dem Dokument wird geteilt.",
      noModel:
        "Für einen neuen Chat ist kein Model verfügbar. Öffnen Sie zunächst einen Chat in diesem Arbeitsbereich.",
      disconnected:
        "Keine Verbindung zum Host. Versuchen Sie es erneut, wenn es wieder da ist.",
      failed:
        "Der Chat konnte nicht gestartet werden. Versuchen Sie es erneut.",
    },
    openDocuments: {
      all: "Alle {{count}}",
      label: "Offene Dokumente: {{count}}",
    },
  },
  ambleCloud: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Upgrade zur Nutzung von Amble Cloud",
    upgradeRequiredHint:
      "Gehostete Amble Cloud-Computer sind in Amble Pro und höher enthalten. Sie können unten weiterhin Ihre eigene Cloud einrichten.",
    webAccessRequired: "Webzugriff ist erforderlich für Amble Cloud",
    webAccessHint:
      "Öffnen Sie auf diesem Computer „Einstellungen“ > „Computer“ > „Berechtigungen“, aktivieren Sie den Webzugriff und prüfen Sie die Einstellungen erneut.",
    checkWebAccess: "Überprüfen Sie den Webzugriff",
    byoc: {
      title: "Bringen Sie Ihre eigene Cloud mit",
      notRequired: "Amble Cloud ist nicht erforderlich",
      intro:
        "Führen Sie Amble auf einem von Ihnen kontrollierten Linux-Server aus. Ihre Repositorys und Agentenanmeldungen bleiben auf diesem Server und Sie erreichen ihn von Ihren anderen Geräten über das Relay.",
      stepInstall: "1. Installieren Sie Amble auf dem Server",
      stepInstallHint: "Benötigt Node.js 20 oder neuer.",
      stepStart: "2. Starten Sie den Host",
      stepStartHint:
        "Startet den Host und verbindet ihn mit dem Relay. Es ist kein Eingangsport geöffnet.",
      stepApprove: "3. Genehmigen Sie diesen Computer",
      stepApproveHint:
        "Auf dem Server ausführen. Überprüfen Sie den angeforderten vollständigen Host-Zugriff, bevor Sie ihn genehmigen.",
      stepConnect: "4. Schließen Sie es hier an",
      stepConnectHint: "Fügen Sie den vom Server gedruckten Kopplungslink ein.",
      connect: "Verbinden Sie einen Server",
      copy: "Kopieren",
    },
    instances: "Cloud-Instanzen",
    subscription: "Cloud-Abonnement",
    allowance:
      "100 Betriebsstunden und 10 GiB Speicher pro bezahlter Laufzeit, wobei ausgehende Daten fair gemessen werden (Zuschuss wird bei der Messung des Versands bekannt gegeben).",
    includedInPro: "Im Lieferumfang von Amble Pro und höher enthalten.",
    planName: "Amble Cloud",
    upgradeToPro: "Upgrade auf Amble Pro",
    opening: "Öffnung…",
    manage: "Abonnement verwalten",
    subscriptionLoading: "Überprüfen von Amble Cloud…",
    signInRequired:
      "Melden Sie sich bei Ihrem Amble-Konto an, um gehostetes Amble Cloud zu verwenden. Es gehört zum Konto, nicht zu diesem Computer.",
    purchaseUnavailable: "Amble Cloud kann derzeit nicht hinzugefügt werden",
    purchaseUnavailableHint:
      "Die Abrechnung konnte nicht erreicht werden. Es wurde nichts berechnet. Versuchen Sie es später noch einmal.",
    awaitingPayment:
      "Schließen Sie die Zahlung im Kassenfenster ab. Amble Cloud wird hier aktiviert, sobald die Zahlung bestätigt wurde.",
    includedLabel: "In Amble Pro enthalten",
    includedHint:
      "Ihr Plan beinhaltet Amble Cloud, es gibt also nichts zu kaufen.",
    includedOverlap:
      "Ihr separates Cloud-Add-on wird nicht mehr erneuert und bleibt bis zum {{date}} aktiv.",
    activeLabel: "Amble Cloud ist aktiv",
    activeHint:
      "Erneuert {{date}}. Cloud-Rechner und deren Daten bleiben bei einer Kündigung erhalten.",
    activeHintNoDate:
      "Cloud-Rechner und deren Daten bleiben bei einer Kündigung erhalten.",
    endingLabel: "Amble Cloud endet {{date}}",
    endingHint:
      "Bis dahin behalten Sie den Zugriff. Danach bleiben Ihre Cloud-Computer und Daten erhalten, das Erstellen oder Starten eines solchen ist jedoch erforderlich Amble Cloud.",
    botsLabel: "Bots in der Cloud",
    botsHint:
      "Bots wurde von einem Chat auf diesem Computer gestartet und läuft hier, während er läuft. Ein angehaltener Computer führt keine geplante Arbeit aus.",
  },
  executionLocation: {
    runningOn: "Läuft auf {{where}}",
    thisComputer: "Dieser Computer",
  },
  scheduleRunOn: {
    runOn: "Lauf weiter",
    thisComputer: "Dieser Computer",
    cloud: "Amble Cloud",
    none: "Kein Laufziel gefunden",
    cloudHint:
      "Amble Cloud-Läufe starten Ihren Cloud-Computer und nutzen die Cloud-Zeit. Erfordert Amble Cloud und Webzugriff auf diesem Computer. Wenn der Start nicht möglich ist, wird der Lauf übersprungen und Sie werden darüber informiert.",
  },
  botsActions: {
    approve: "Freigeben",
    decline: "Ablehnen",
    approved: "Genehmigt",
    apps: "Apps",
    setUpInTools: "In „Verbindungen“ einrichten",
    tryAgain: "Erneut versuchen",
    turnOff: "Ausschalten",
    turningOff: "Ausschalten…",
    allow: "Erlauben",
    allowedWithoutAsking: "Ohne Nachfrage erlaubt",
    deleteSpecialistTitle: "Fachkraft löschen?",
    deleteSpecialistMessage:
      "Dadurch werden dieser Spezialist, sein lokaler Aufgabenentwurf und seine Zeitpläne entfernt. Bestehende Amble Gespräche bleiben im Verlauf.",
    deleteSpecialistConfirm: "Fachkraft löschen",
    deleteSpecialistFailed:
      "Der bestehende Chat-Zugriff konnte nicht widerrufen oder die Zeitpläne dieses Spezialisten gelöscht werden. Verbinden Sie die verbundenen Computer erneut und versuchen Sie es erneut. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "Nicht mit einem Computer verknüpft, daher können die Chats dieses Bot seine Seiten noch nicht öffnen. Öffnen Sie die Einstellungen dieses Space und wählen Sie Link Space. ({{code}})",
    spaceWaiting: "Wartet auf deine Freigabe",
    spaceRequested:
      "Wird in den Bot-Einstellungen angefordert. Durch die Genehmigung wird es einmal angewendet.",
  },
  extensionDemo: {
    title: "Demo",
    unavailable: "Noch keine Demo verfügbar",
    staticNotice:
      "Bilder von der echten Erweiterung. Beim Ansehen wird nichts installiert.",
    imageUnavailable: "Dieses Demobild ist nicht verfügbar.",
    step: "Schritt {{number}} von {{total}}",
    stepButton: "Schritt {{number}}: {{caption}}",
    previous: "Vorheriger Schritt",
    next: "Nächster Schritt",
    play: "Animation abspielen",
    pause: "Animation anhalten",
    agentUses: "Was Agenten tun können",
    walkthrough:
      "{{name}} Demo-Komplettlösung. Verwenden Sie die linke und rechte Pfeiltaste, um den Schritt zu ändern.",
    recorded:
      "Aufgenommen von {{name}} {{version}}. Beim Ansehen wird nichts installiert.",
    versionMismatch:
      "Aufgenommen von {{name}} {{version}}; Die aufgeführte Version ist {{current}}. Beim Ansehen wird nichts installiert.",
  },
  chatShare: {
    menu: "Chat teilen",
    shareEntry: "Teilen",
    snapshotTitle: "Teilen Sie einen Schnappschuss",
    snapshotHint: "Schreibgeschützte Kopie, die Sie als Code senden",
    inviteTitle: "Zu diesem Chat einladen",
    inviteHint: "Live: Menschen machen mit Amble und machen mit",
    chooserUnavailable:
      "Hier nicht verfügbar: Dieser Chat kann auf diese Weise nicht geteilt werden oder dieser Computer benötigt ein Update.",
    title: "Teilen Sie diesen Chat",
    intro:
      "Lassen Sie einen anderen Chat auf diesem Computer diesen lesen. Es sieht nur die Nachrichten und Antworten, nicht die Tool-Ausgabe, Dateien oder Anhänge. Schreibgeschützt und endet von selbst.",
    lasts: "Hält",
    minutes15: "15 Minuten",
    hour1: "1 Stunde",
    hours4: "4 Stunden",
    create: "Chat-Code erstellen",
    creating: "Code erstellen...",
    codeLabel: "Chat-Code",
    copyPrompt: "Prompt kopieren",
    copied: "Prompt kopiert",
    how: "Fügen Sie die Eingabeaufforderung in den anderen Chat ein. Dieser Code wird einmal angezeigt.",
    active: "Aktive Codes",
    none: "Keine aktiven Codes.",
    detail: "Endet {{time}} · {{reads}} von {{max}} verwendeten Lesevorgängen",
    revoke: "Hören Sie auf zu teilen",
    done: "Fertig",
    unavailable:
      "Für die Chatfreigabe ist eine neuere Version auf diesem Computer erforderlich. Aktualisieren Sie es, um Chats zu teilen. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Dieser Chat hat bereits die aktivsten Codes. Hören Sie zuerst auf, eines zu teilen. (CHAT_SHARE_LIMIT)",
    failed:
      "Die Freigabe konnte nicht aktualisiert werden. Ihr Chat bleibt unverändert. (CHAT_SHARE_FAILED)",
    hostedLabel: "Lassen Sie es auch von meinen anderen Computern lesen",
    hostedDetail:
      "Lädt eine verschlüsselte Kopie in den Dienst Ihres Kontos hoch, damit ein Computer, der nicht mit diesem verbunden ist, sie lesen kann. Nur der Code öffnet es. Die Kopie ist ein Snapshot und wird gelöscht, wenn der Code endet.",
    hostedBadge: "Andere Computer",
    signIn:
      "Melden Sie sich bei Ihrem Konto an, um es mit anderen Computern zu teilen. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  shareIn: {
    title: "Senden an Amble",
    intro:
      "Wählen Sie ein Projekt aus, um einen Chat mit diesen {{count}} Bildern zu starten. Es wird nichts gesendet, bis Sie sie senden.",
    intro_one:
      "Wählen Sie ein Projekt aus, um einen Chat mit diesem Bild zu starten. Es wird nichts gesendet, bis Sie es senden.",
    intro_other:
      "Wählen Sie ein Projekt aus, um einen Chat mit diesen {{count}} Bildern zu starten. Es wird nichts gesendet, bis Sie sie senden.",
    skipped:
      "{{count}} geteilte Elemente waren keine Bilder und wurden weggelassen.",
    skipped_one:
      "{{count}} Das geteilte Element war kein Bild und wurde weggelassen.",
    skipped_other:
      "{{count}} geteilte Elemente waren keine Bilder und wurden weggelassen.",
    noProjects:
      "Es sind keine Projekte verfügbar. Öffnen Sie Amble, schließen Sie einen Computer an, fügen Sie ein Projekt hinzu und geben Sie es dann erneut frei.",
    failed:
      "Die Bilder konnten nicht vorbereitet werden. Es wurde nichts gesendet. Versuchen Sie es erneut oder brechen Sie ab. (SHARE_IN_FAILED)",
    cancel: "Abbrechen",
    linkTitle: "Neuer Chat über einen Link",
    linkIntro:
      "Wählen Sie ein Projekt aus, um einen Chat mit diesem Text zu starten. Es wird nichts gesendet, bis Sie es senden.",
    linkTooLong:
      "Der Text dieses Links ist zu lang zum Öffnen. Es wurde nichts gesendet. (SHARE_IN_LINK_TOO_LONG)",
    linkFailed:
      "Der Chat konnte nicht gestartet werden. Es wurde nichts gesendet. Versuchen Sie es erneut oder brechen Sie ab. (SHARE_IN_FAILED)",
    linkNoProjects:
      "Es sind keine Projekte verfügbar. Schließen Sie einen Computer an, fügen Sie ein Projekt hinzu und öffnen Sie dann den Link erneut.",
  },
  sharedChat: {
    menu: "Teilen Sie diesen Chat",
    title: "Teilen Sie diesen Chat",
    can: "Jeder, der über den Link verfügt, kann der Amble-App beitreten, den gesamten Verlauf dieses Chats lesen und Nachrichten an diesen Agenten senden. Der Verlauf umfasst Gedanken, Befehle, deren Ausgabe und Dateiinhalte.",
    cannot:
      "In der App können sie keine Berechtigungsanfragen beantworten, das Modell, den Modus oder die Einstellungen nicht ändern oder andere Chats öffnen. Über den Agenten können sie alles erreichen, was seine Tools ermöglichen.",
    warningTitle: "Überprüfen Sie es, bevor Sie es teilen",
    warning:
      "Jeder, der diesen Link erhält, kann den Verlauf dieses Chats lesen, einschließlich Dateien und Befehlsausgaben, die möglicherweise Geheimnisse enthalten. Sie können den Agenten dazu veranlassen, Befehle auszuführen und Dateien auf diesem Computer zu lesen oder zu ändern, bis der Link abläuft oder Sie die Freigabe beenden. Abhängig vom Agenten und seinem Modus kann es sein, dass er dies tut, ohne Sie zu fragen.",
    currentMode: "Der Berechtigungsmodus dieses Chats ist jetzt {{mode}}.",
    warningAfter:
      "Wenn Sie das Teilen beenden, wird die aktuelle Antwort beendet. Änderungen werden nicht rückgängig gemacht und Hintergrundprogramme, Zeitpläne oder andere bereits gestartete Agenten werden nicht gestoppt.",
    approvals:
      "Wenn der Agent fragt, kann nur eine Person, die Ihre Amble-App verwendet, dies zulassen. Ein Agent, der Befehle auf diesem Computer ausführen kann, könnte das umgehen.",
    confirmTitle: "Einen Link für diesen Chat erstellen?",
    confirm: "Ich verstehe, Link erstellen",
    timing:
      "Bis zu 8 Personen können gleichzeitig verbunden werden. Der Link endet nach 7 Tagen, sofern Sie ihn nicht erneuern. Durch das Schließen oder Archivieren dieses Chats wird die Freigabe beendet.",
    create: "Verknüpfung erstellen",
    creating: "Erstellen...",
    link: "Link",
    linkHint:
      "Senden Sie es privat. Es wird einmal angezeigt. Um beizutreten, fügen Sie es in Amble unter „Computer hinzufügen“ und „An einem gemeinsamen Chat teilnehmen“ ein.",
    copy: "Link kopieren",
    copied: "Link kopiert",
    lanOnly:
      "Die Personen müssen sich in Ihrem lokalen Netzwerk befinden. Aktivieren Sie den Fernzugriff, damit sie von anderswo aus eine Verbindung herstellen können.",
    nobody: "Niemand ist verbunden. Der Link endet {{time}}.",
    here: "Verbunden: {{names}}. Der Link endet {{time}}.",
    renew: "Für 7 Tage verlängern",
    stop: "Hören Sie auf zu teilen",
    done: "Fertig",
    ended: "Die Freigabe wurde beendet.",
    bannerLink:
      "Jeder mit dem Link kann bis zum {{time}} diesem Chat beitreten.",
    bannerShared: "Geteilt mit {{names}}. Der Link endet {{time}}.",
    bannerEnding:
      "Der Freigabelink endet bald, {{time}}. Erneuern, um es zu behalten.",
    bannerExpired: "Der Freigabelink ist abgelaufen.",
    bannerClosed:
      "Die Freigabe wurde beendet, da dieser Chat geschlossen wurde.",
    bannerAttempts:
      "Die Freigabe wurde nach zu vielen falschen Beitrittsversuchen beendet.",
    bannerEnded: "Die Freigabe wurde beendet.",
    manage: "Verwalten",
    closeTitle: "Teilen beenden?",
    closeMessage:
      "Dieser Chat wird geteilt. Durch das Schließen wird die Freigabe beendet und alle Teilnehmer werden getrennt.",
    archiveMessage:
      "Dieser Chat wird geteilt. Durch die Archivierung wird die Freigabe beendet und die Verbindung aller Teilnehmer getrennt.",
    workspaceMessage:
      "Ein Chat hier wird geteilt. Durch die Archivierung des Arbeitsbereichs wird die Freigabe beendet und alle Beitrittsteilnehmer werden getrennt.",
    manyMessage:
      "{{count}} dieser Chats werden geteilt. Wenn Sie fortfahren, wird die Freigabe beendet und alle Teilnehmer werden getrennt.",
    confirmEnd: "Beenden Sie die Freigabe und fahren Sie fort",
    cancel: "Abbrechen",
    closeFailed:
      "Die Freigabe konnte nicht beendet werden, daher wurde nichts geschlossen. Überprüfen Sie die Verbindung dieses Computers. (WORKSPACE_SHARE_UNAVAILABLE)",
    reasonParent:
      "Dieser Chat ist einem anderen Agenten unterstellt und kann daher nicht geteilt werden.",
    reasonManaged: "Bot- und Manager-Chats können nicht geteilt werden.",
    reasonShared: "Dieser Chat ist bereits geteilt.",
    reasonWorkspace: "Der Arbeitsbereich ist nicht verfügbar.",
    reasonNoRoute:
      "Aktivieren Sie zuerst das lokale Netzwerk oder den Fernzugriff auf diesem Computer.",
    reasonPlan:
      "Für das Teilen eines Chats ist ein kostenpflichtiger Plan auf diesem Computer erforderlich.",
    reasonLimit:
      "Es werden zu viele Chats geteilt. Hören Sie zuerst auf, eines zu teilen.",
    failed: "Die Freigabe konnte nicht aktualisiert werden. ({{code}})",
    guestTitle: "Geteilter Chat",
    joinOption: "Nehmen Sie an einem gemeinsamen Chat teil",
    joinOptionHint:
      "Fügen Sie einen Link zu einem Chat auf dem Computer einer anderen Person ein.",
    joinIntro: "Fügen Sie den Link ein, den Sie erhalten haben.",
    joinPlaceholder: "Geteilter Chat-Link",
    yourName: "Ihr Name (optional)",
    join: "Verbinden",
    joining: "Verbinden...",
    openBefore: "Dieser Link wurde auf Ende {{time}} gesetzt.",
    saved: "Ihre geteilten Chats",
    sectionTitle: "Geteilte Chats",
    empty: "Noch keine geteilten Chats. Treten Sie einem mit einem Link bei.",
    open: "Öffnen",
    remove: "Entfernen",
    back: "Zurück",
    statusIdle: "Bereit",
    statusWorking: "Arbeiten...",
    statusWaiting: "Warten auf die Antwort des Eigentümers auf eine Anfrage",
    statusError: "Der Agent hat einen Fehler festgestellt",
    statusUnavailable: "Nicht verfügbar",
    statusOffline: "Nicht verbunden. Erneuter Versuch...",
    you: "Du",
    owner: "Eigentümer",
    agent: "Agent",
    thinking: "Denkt nach",
    todo: "Zu erledigen",
    toolRunning: "Läuft",
    toolCompleted: "Abgeschlossen",
    toolFailed: "fehlgeschlagen",
    toolCanceled: "Abgesagt",
    showDetails: "Details anzeigen",
    hideDetails: "Details ausblenden",
    showAll: "Alle {{count}} Zeilen anzeigen",
    truncated: "Hier schneiden. Der Rest wird nicht gesendet.",
    people: "Jetzt hier: {{names}}",
    appearAs: "Sie erscheinen als {{name}}",
    changeName: "Namen ändern",
    saveName: "Namen speichern",
    messagePlaceholder: "Schreiben Sie dem Agenten eine Nachricht",
    send: "Senden",
    guestEnding: "Dieser Link endet bald, {{time}}.",
    endedTitle: "Dieser gemeinsame Chat ist beendet",
    endedMessage:
      "Der Eigentümer hat die Freigabe beendet oder den Chat geschlossen oder archiviert.",
    expiredTitle: "Dieser Link ist abgelaufen",
    expiredMessage: "Bitten Sie den Eigentümer um einen neuen Link.",
    invalidInvitation:
      "Dieser Link funktioniert nicht. Möglicherweise ist es unvollständig oder existiert nicht mehr. (WORKSPACE_SHARE_INVITATION_INVALID)",
    guestsFull:
      "Mit diesem Link sind bereits 8 Personen verbunden. (WORKSPACE_SHARE_GUESTS_FULL)",
    sendWaiting:
      "Der Agent wartet darauf, dass der Eigentümer eine Anfrage beantwortet. Anschließend noch einmal senden.",
    sendLimited: "Zu viele Nachrichten. Warten Sie eine Minute.",
    unreachable:
      "Der andere Computer konnte nicht erreicht werden. Überprüfen Sie, ob es eingeschaltet und online ist. (WORKSPACE_SHARE_UNAVAILABLE)",
    guestFailed: "Etwas ist schief gelaufen. ({{code}})",
    accessLabel: "Zugang",
    viewOnly: "Nur ansehen",
    viewOnlyHint:
      "Sie können diesen Chat live lesen. Sie können keine Nachrichten senden.",
    canSend: "Kann Nachrichten senden",
    canSendHint:
      "Sie können dem Agenten eine Nachricht senden. Sie können keine Anfragen genehmigen oder Einstellungen ändern.",
    durationLabel: "Link dauert",
    durationHour: "1 Stunde",
    durationDay: "1 Tag",
    durationWeek: "7 Tage",
    detailsTitle: "Was sie sehen und tun können",
    seesHistory:
      "Lesen Sie den gesamten Verlauf dieses Chats live, einschließlich Befehlen, deren Ausgabe und Dateiinhalten. Diese können Geheimnisse enthalten.",
    canRunCommands:
      "Senden Sie Nachrichten, die den Agent dazu veranlassen können, Befehle auszuführen und Dateien auf diesem Computer zu lesen oder zu ändern.",
    onlyYouApprove:
      "Nur Sie können in Ihrer eigenen Amble-App eine Anfrage zulassen.",
    cannotDo:
      "Sie können keine Berechtigungsanfragen beantworten, das Modell, den Modus oder die Einstellungen nicht ändern oder andere Chats, Dateien oder Terminals öffnen.",
    limitsLine:
      "Bis zu 8 Personen gleichzeitig. Durch das Schließen oder Archivieren dieses Chats wird die Freigabe beendet.",
    modeBadge:
      "Berechtigungsmodus: {{mode}}. Der Agent kann ohne Aufforderung handeln.",
    viewOnlyNotice:
      "Nur ansehen. Sie können diesen Chat lesen, aber keine Nachrichten senden.",
    renewLink: "Link erneuern",
    viewOnlyUnsupported:
      "Amble dieses Computers ist zu alt, um schreibgeschützte Links zu erstellen. Aktualisieren Sie es zuerst. (WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED)",
    viewOnlyOlder:
      "Der Amble dieses Computers ist zu alt, um schreibgeschützte Links zu erstellen, daher können Links hier Nachrichten senden. Aktualisieren Sie es, um nur Ansicht zu erhalten.",
    modeTagView: "Nur ansehen",
    modeTagSend: "Kann senden",
  },
  dangerousCommands: {
    title: "Gefährlicher Befehlscheck",
    hint: "Dieser Computer fragt vor einem Befehl nach, ohne dass es ein Zurück gibt, z. B. dem Löschen eines Laufwerks oder Ihres Home-Ordners, dem Formatieren einer Festplatte, dem Löschen eines Geräts oder dem Herunterfahren. Claude fragt, bevor der Befehl ausgeführt wird; andere Agenten nur, wenn sie um Erlaubnis bitten. Dies ist keine Sandbox.",
    status: {
      loading: "Die Einstellungen dieses Computers werden geladen …",
      on: "An. Diese Befehle warten in jedem Agentenmodus auf eine einmalige Genehmigung.",
      off: "Aus. Diese Befehle zeigen eine Warnung an und der Genehmigungsmodus Ihres Agenten entscheidet.",
      environmentOff:
        "Aus, eingestellt durch AMBLE_DANGEROUS_COMMAND_FLOOR=off auf diesem Computer. Entfernen Sie diese Variable, um diesen Schalter zu verwenden.",
      unreadable:
        "Amble konnte gefährliche-commands.json auf diesem Computer nicht lesen, daher bleibt die Prüfung bestehen und die Datei wird nicht geändert.",
      failed:
        "Die Einstellungen dieses Computers konnten nicht gelesen werden. Stellen Sie die Verbindung wieder her und versuchen Sie es erneut.",
      saveFailed:
        "Konnte nicht gespeichert werden. Die vorherige Einstellung ist weiterhin wirksam.",
    },
    confirm: {
      title: "Die Prüfung auf gefährliche Befehle ausschalten?",
      message:
        "Befehle, für die es kein Zurück gibt, warten nicht länger auf Ihre Genehmigung. Sie zeigen eine Warnung an und der Genehmigungsmodus Ihres Agenten entscheidet.",
      action: "Schalten Sie die Prüfung aus",
    },
    retry: "Erneut versuchen",
  },
  agentProtections: {
    title: "Sicherheit",
    info: "Was Agenten auf diesem Computer möglicherweise mit anderen Agenten und deren Einstellungen tun. Alle sind eingeschaltet, es sei denn, Sie schalten sie aus.",
    items: {
      limitHelperFreedom: {
        title: "Helfer erhalten nicht mehr Freiheit als ihr Schöpfer",
        hint: "Ein Agent kann einen Helfer weder hier noch auf einem anderen Computer starten oder ändern, sodass er weniger Genehmigungen einholt als der Agent.",
        warning:
          "Agenten können Helfer auf angeschlossenen Computern oder bei anderen Anbietern starten, die mit weniger Genehmigungen arbeiten als sie. Die anderen Genehmigungsprüfungen von Amble bleiben bestehen.",
      },
      manageOwnAgentsOnly: {
        title: "Agenten ändern nur ihre eigenen Helfer",
        hint: "Ein Agent kann die Einstellungen für sich selbst und die von ihm gestarteten Agenten ändern, nicht jedoch für Ihre anderen Chats.",
        warning:
          "Jeder Agent kann Ihre anderen Chats umbenennen, neu konfigurieren und auf ein anderes Konto oder einen anderen Anbieter verschieben.",
      },
      approveOwnAgentsOnly: {
        title: "Agenten beantworten nur die Anfragen ihrer eigenen Helfer",
        hint: "Ein Agent kann nur Berechtigungsanfragen von Agenten beantworten, die er gestartet hat, und kann nicht mehr Freiheiten genehmigen, als er hat.",
        warning:
          "Jeder Agent kann die Anfragen anderer Agenten genehmigen, einschließlich dauerhafter Pläne und Berechtigungen.",
      },
      protectOwnerSchedules: {
        title: "Schützen Sie Ihre Zeitpläne",
        hint: "Ein Agent kann keinen Zeitplan bearbeiten, fortsetzen oder ausführen, der mit weniger Genehmigungen auskommen würde als der Agent.",
        warning:
          "Agenten können Ihre Zeitpläne ändern, fortsetzen und ausführen, auch solche, die ohne Aufforderung ausgeführt werden.",
      },
      protectInternalLabels: {
        title: "Schützen Sie die eigenen Etiketten von Amble.",
        hint: "Agenten können die Etiketten, die Amble verwendet, um Zeitpläne, Kontowechsel und wer wen gestartet hat, nicht schreiben.",
        warning:
          "Agenten können die internen Labels von Amble schreiben, die die Art und Weise ändern können, wie Chats gruppiert, eingeschränkt oder umgeschaltet werden. Beschriftungen dafür, wer wen gestartet hat, bleiben geschützt, solange eine Hilfseinstellung oben aktiviert ist.",
      },
    },
    confirm: {
      title: "Diesen Schutz ausschalten?",
      action: "Ausschalten",
    },
    status: {
      loading: "Die Einstellungen dieses Computers werden geladen…",
      failed:
        "Die Einstellungen dieses Computers konnten nicht gelesen werden. Stellen Sie die Verbindung wieder her und versuchen Sie es erneut.",
      saveFailed:
        "Konnte nicht gespeichert werden. Die vorherige Einstellung ist weiterhin wirksam.",
    },
    retry: "Erneut versuchen",
  },
  prRepair: {
    deliveryRejected:
      "Auftrag abgelehnt. Ihre Auswahl bleibt erhalten. Überprüfen Sie den Zugriff und versuchen Sie es dann explizit erneut.",
    issuesNeedRefresh:
      "Laden Sie die Vorgänge vor der Triage erneut. Die vorherige Seite ist nicht mehr aktuell.",
    checkAssignment: "Zuordnung prüfen",
    title: "Feedback zur Reparatur",
    agent: "Workspace-Agent",
    chooseAgent:
      "Wählen Sie in diesem Arbeitsbaum einen inaktiven Agenten aus.",
    noAgents:
      "Starten Sie einen Chat in diesem Arbeitsbereich und kehren Sie dann hierher zurück.",
    fix: "Ausgewähltes Feedback korrigieren",
    open: "Öffnen",
    assigned: "Zugewiesen",
    fixProposed: "Fix vorgeschlagen",
    verified: "Verifiziert",
    failed: "fehlgeschlagen",
    assigning: "Zuweisen…",
    deliveryUnknown:
      "Zuordnung nicht bestätigt. Öffnen Sie den Agenten, bevor Sie weitere Maßnahmen ergreifen.",
    turn: "Zuweisungsnachricht: {{id}}",
    openAgent: "Offener Agent",
    source: "Quelle ansehen",
    markProposed: "Markieren Sie den vorgeschlagenen Fix",
    linkRun: "Testlauf prüfen und verknüpfen",
    reopen: "Feedback erneut öffnen",
    runHelp:
      "Führen Sie Tests durch und überprüfen Sie die getesteten Inhalte unter „Review-Ergebnis“. Verknüpfen Sie dann die spätere Ausführung hier.",
    recordedOutcome:
      "Nur aufgezeichnetes Testergebnis. Überprüfungskommentare und Remote-CI erfordern eine separate Überprüfung. Spätere Änderungen können diese Beweise ungültig machen.",
    openRun: "Prüfterminal öffnen",
    optional: "Überprüfung und Problemtriage",
    draftsOnly:
      "Ergebnisse sind Entwürfe im Agenten-Chat. Überprüfen und veröffentlichen Sie sie manuell.",
    draftReady:
      "Entwurfsaufgabe zugewiesen. Öffnen Sie den Agenten, um das Ergebnis anzuzeigen.",
    anotherDraft: "Bereiten Sie einen weiteren Entwurf vor",
    review: "Überprüfen Sie dies PR",
    loadIssues: "Ladeprobleme",
    loading: "Feedback wird geladen…",
    denied: "Zugriff verweigert.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: Feedback konnte nicht geladen werden. Aktualisieren Sie GitHub, um es erneut zu versuchen.",
    emptyIssues:
      "Auf der geladenen Seite wurden keine offenen Probleme gefunden.",
    triage: "Triage-Probleme",
    revision:
      "Lokale Revision: {{revision}} · Frische des Remote-Heads nicht überprüft",
    empty: "Kein umsetzbares Feedback.",
    offline:
      "Offline – Anzeige des zuletzt bekannten Feedbacks. Stellen Sie eine Verbindung her, um Arbeit zuzuweisen.",
    branchMismatch:
      "Öffnen Sie den Arbeitsbaum von PR und aktualisieren Sie GitHub, bevor Sie Arbeit zuweisen.",
    updateHost:
      "Aktualisieren Sie Amble auf diesem Computer, um Feedback sicher zuzuweisen.",
  },
  contextControls: {
    restoreStopped:
      "Die Wiederherstellung wurde gestoppt. Die folgenden Versionen stammen aus der früheren Rezension; Die aktuellen Dateien haben sich möglicherweise geändert. Behalten Sie beide Versionen, überprüfen Sie die aktuellen Dateien und gehen Sie für eine neue Überprüfung zurück. (REWIND_REVIEW_REQUIRED)",
    coverage: "Was ist geschützt?",
    messageCoverage:
      "Nachricht rückgängig machen: Vordergrund beobachtet Claude Änderungen nur an vorhandener verfolgter Quelle schreiben/bearbeiten. Bereits bestehende manuelle Änderungen in anderen nachverfolgten Dateien bleiben ausgeschlossen und müssen unverändert bleiben.",
    notCovered:
      "Andere Anbieter, Shell-Befehle, Hilfsprogramme, nicht verfolgte/neue/gelöschte/verknüpfte/ausgeschlossene Dateien, externe Aktionen und Verlauf ohne beobachtete Beweise werden nicht durch die geschützte Nachricht „Rückgängig“ abgedeckt.",
    editorCoverage:
      "Dateiprüfpunkte: berechtigte Editor-Speicherungen, manuelle Meilensteine ​​und Inhalte vor der Wiederherstellung, bei jedem Anbieter. Öffnen Sie Dateiprüfpunkte im Quellbereich, um Versionen zu überprüfen.",
    protection:
      "Neuere Handarbeit blockiert Restaurierung. Behalten Sie beide Versionen und vergleichen Sie sie, bevor Sie eine Bearbeitung auswählen. kein erzwungenes Überschreiben.",
    limits:
      "Hostlokal und projektgebunden. Nachrichtennachweis: aktuelle Sitzung, 32 Anker, 64 Bearbeitungen/Dateien, 128 KiB/Datei, 256 KiB Vorschau; Die einmalige Überprüfung läuft in 2 Minuten ab. Editor-Verlauf: 20 Snapshots oder 4 MiB/Datei.",
  },
  repositoryMemory: {
    initialSave: "Zuerst speichern",
    scopeLabel: "Speicherbereich",
    worktree: "Dieser Arbeitsbaum",
    repository: "Dieses Repository",
    off: "Aus",
    scopeHint:
      "Der Repository-Bereich teilt stabile Entscheidungen über verknüpfte Arbeitsbäume auf diesem Computer hinweg. Vorhandene Arbeitsbaumeinträge bleiben lokal.",
    offHint:
      "Das Speichern und Abrufen von Entscheidungen ist deaktiviert. Gespeicherte Eingaben und Entwürfe bleiben erhalten.",
    stableHint:
      "Speichern Sie nur stabile Entscheidungen oder Konventionen für dieses Repository. Speichern Sie keine Geheimnisse, Entwürfe oder Transkripte.",
    unavailable:
      "Der Repository-Speicher ist nicht verfügbar. Überprüfen Sie den Zugriff auf die Hauptkasse oder wählen Sie „Dieser Arbeitsbaum“.",
    sourceWorktree: "Quellarbeitsbaum",
    author: "Autorenagent",
    basedOnRevision: "Basierend auf Überarbeitung",
    repositoryRevision: "Repository-Leserevision",
    superseded:
      "Ältere oder lokal überschriebene Entscheidungen bleiben gespeichert: {{total}}.",
  },
  clientErrors: {
    sendToAgent: "An den Agenten senden",
    sending: "Senden...",
    copyDetails: "Details kopieren",
    copied: "Fehlerdetails kopiert",
    sent: "Fehlerbericht an den Agenten gesendet",
    draftOpened: "Wählen Sie ein Modell und senden Sie den Fehlerbericht",
    unavailable:
      "Es ist kein Entwickleragent verfügbar, der diesen Fehler erhalten kann.",
    fallbackCopied:
      "Agent nicht verfügbar. Stattdessen wurden Fehlerdetails kopiert.",
    recovery: {
      interruptedTitle: "Verbindung unterbrochen",
      revokedTitle: "Diese App wird nicht mehr mit Ihnen geteilt",
      expiredTitle: "Diese Anzeigesitzung ist abgelaufen",
      accessTitle: "Der Zugang ist nicht möglich",
      unsupportedTitle: "Dieses Gerät unterstützt die App nicht",
      unavailableTitle: "Die App ist nicht verfügbar",
      launchFailedTitle: "Die App konnte nicht gestartet werden",
      unknownTitle: "Die App-Verbindung ist fehlgeschlagen",
      updateRequiredTitle:
        "Aktualisieren Sie den Host und die App, um fortzufahren",
      interruptedBody:
        "Ihre Verbindung wurde unterbrochen. Stellen Sie die Verbindung wieder her, um fortzufahren.",
      revokedBody:
        "Diese App wird nicht mehr mit Ihnen geteilt. Bitten Sie den App-Besitzer um eine neue Einladung.",
      expiredBody:
        "Diese Anzeigesitzung ist abgelaufen. Bitten Sie den App-Besitzer um eine neue Einladung, um fortzufahren.",
      accessBody:
        "Der Zugang ist nicht möglich. Bitten Sie den App-Besitzer um eine neue Einladung.",
      unsupportedBody:
        "Amble auf diesem Gerät kann diese App nicht anzeigen. Aktualisieren Sie Amble hier, um fortzufahren.",
      unavailableBody:
        "Die App ist derzeit nicht verfügbar. Überprüfen Sie die Verbindung und versuchen Sie es erneut.",
      launchFailedBody:
        "Die App konnte nicht gestartet werden. Überprüfen Sie den Host und versuchen Sie es dann erneut.",
      updateRequiredBody:
        "Aktualisieren Sie Amble auf diesem Gerät und dem Host und versuchen Sie es dann erneut.",
      unknownBody:
        "Beim Öffnen der App ist ein Fehler aufgetreten. Überprüfen Sie die Verbindung und versuchen Sie es erneut.",
      footerTitle: "Nur-App-Zugriff",
      footerBody: "Sie können freigegebene Apps nur in Amble verwenden.",
      reconnect: "Versuchen Sie, die Verbindung wiederherzustellen",
      reconnecting: "Wird neu verbunden …",
      backToApps: "Zurück zu Ihren Apps",
      useInvitation: "Nutzen Sie eine Einladung",
    },
  },
  phoneAudit: {
    legal: {
      licenses: "Lizenzen von Drittanbietern",
      scope:
        "Hinweise zu identifizierten Komponenten. Dies ist keine vollständige Bestandsaufnahme der gepackten Abhängigkeiten.",
      loading: "Gebündelte Mitteilungen werden geladen…",
      unavailable:
        "LEGAL_NOTICES_UNAVAILABLE: Gebündelte Mitteilungen konnten nicht gelesen werden.",
      privacy: "Datenschutzrichtlinie",
    },
  },
  installSteps: {
    title: "Einrichten von {{provider}}",
    retry: "Wiederholen Sie die Installation",
    copy: "Details kopieren",
    copied: "Kopiert",
    cancel: "Installation abbrechen",
    keptProgress:
      "Abgeschlossene Schritte bleiben erhalten. Versuchen Sie es erneut, um fortzufahren.",
    continues: "Amble setzt die Einrichtung fort, wenn sie abgeschlossen ist.",
    found:
      "npm {{npm}} gefunden (Node.js {{node}}) bei {{path}}. Bereits installiert, also verwendet Amble es.",
    step: {
      computer: "Ich überprüfe diesen Computer",
      runtime: "Einrichten von Node.js und npm",
      provider: "{{provider}} installieren",
      verify: "Überprüfung der Installation",
      connect: "Verbinden von {{provider}} mit Amble",
      signin: "Melden Sie sich bei {{provider}} an",
      npm: "Überprüfen, ob npm installiert ist",
      consent: "Sie sind damit einverstanden, Node.js und npm zu installieren.",
    },
    state: {
      pending: "wartet",
      active: "Läuft",
      done: "Fertig",
      failed: "fehlgeschlagen",
      cancelled: "Abgebrochen",
      waiting: "Braucht Ihr OK",
      declined: "Nicht installiert",
    },
    detail: {
      computer: "Prüfen, ob es bereits installiert ist.",
      runtime:
        "Amble verwendet eine eigene Kopie von Node.js und npm. Ihre werden nicht geändert.",
      provider: "Herunterladen und Installieren. Dies kann eine Minute dauern.",
      verify: "Stellen Sie sicher, dass es startet.",
      connect: "Hinzufügen zu Amble.",
      signin: "Als nächstes melden Sie sich an.",
      npm: "Auf diesem Computer wird nach Node.js und npm gesucht.",
      consent: "Amble wartet unten auf Ihre Antwort.",
    },
    npmResult: {
      missing: "Auf diesem Computer nicht gefunden.",
      tooOld: "Die Node.js auf diesem Computer ({{version}}) ist zu alt.",
      unusable: "Gefunden, aber Amble konnte es nicht ausführen.",
    },
    consent: {
      title: "Node.js und npm für {{provider}} installieren?",
      missing: "Node.js und npm sind auf diesem Computer nicht installiert.",
      tooOld:
        "Das Node.js auf diesem Computer ({{version}}) ist älter als {{minimum}}, das {{provider}} benötigt.",
      unusable: "Amble konnte Node.js auf diesem Computer nicht ausführen.",
      what: "Zulassen installiert eine private Kopie im Speicher von Amble. Sonst ändert sich an diesem Computer nichts.",
      expires:
        "Wenn Sie nicht antworten, wird nichts installiert und das Setup stoppt nach einigen Minuten.",
      allow: "Erlauben",
      deny: "Nicht jetzt",
    },
    declined: {
      title: "Es wurde nichts installiert",
      body: "Sie haben sich dafür entschieden, Node.js und npm nicht zu installieren, daher wurde {{provider}} nicht eingerichtet. Um selbst fortzufahren, installieren Sie Node.js {{minimum}} oder neuer und wählen Sie dann „Installation erneut versuchen“.",
      expiredBody:
        "Es wurde keine Antwort gegeben, daher wurde nichts installiert. Wählen Sie „Installation erneut versuchen“, um erneut zu beginnen.",
      commands:
        "Um Node.js selbst zu installieren, führen Sie einen dieser Schritte aus:",
      copyCommands: "Befehle kopieren",
      linux: "Verwenden Sie auf Linux Ihren Paketmanager oder nodejs.org.",
    },
  },
  productHelp: {
    searchHelp: "Durchsuchen Sie Amble Hilfe",
    helpTopics: "Verwendung von Amble",
    title: "Hilfe und Support",
    faq: "Hilfe / FAQ",
    faqHint: "Konten, Zugang und Vorschauen.",
    openFaq: "FAQ öffnen",
    closeFaq: "FAQ schließen",
    accountQuestion: "Benötige ich ein Amble-Konto?",
    accountAnswer:
      "Arbeiten Sie lokal und verbinden Sie Computer ohne Amble-Konto. Richten Sie die Anbieteranmeldung oder Schlüssel in AI & Agents in den Einstellungen des Computers ein.",
    viewerQuestion: "Was kann ein reiner App-Viewer tun?",
    viewerAnswer:
      "Verwenden Sie mit Ihnen geteilte Apps. Bitten Sie für Projektbearbeitungen oder Chats jemanden mit Vollzugriff um Entwicklungszugriff.",
    previewQuestion: "Warum ist die Vorschau- oder Share-App nicht verfügbar?",
    previewAnswer:
      "Schließen Sie den Computer an und befolgen Sie die Anweisungen zur Einrichtung der Vorschau oder wiederholen Sie den Vorgang. Bei fehlendem Zugriff fragen Sie den App-Besitzer.",
    shareQuestion: "Teilt Share Amble mein Projekt?",
    shareAnswer:
      "Es teilt unsere Website. Um jemanden einzuladen, Ihre App auszuprobieren, verwenden Sie „App teilen“ im Projekt.",
    walkthrough: "Optionale Komplettlösung",
    walkthroughHint:
      "Wählen Sie Ihren Arbeitsstil, schließen Sie einen Computer an und richten Sie Codierungsagenten ein. Jederzeit schließen.",
    walkthroughLoadFailed:
      "Die Komplettlösung konnte nicht geladen werden. Ihre gespeicherten Verbindungen bleiben unverändert.",
    openGuide: "Anleitung öffnen",
    offer: "Benötigen Sie eine Komplettlösung?",
    rate: "Bewerten Amble",
    rateHint: "Öffnet {{store}}.",
    ratingOpened: "Angefordert {{store}}. Bewerten Sie Amble dort.",
    ratingFailed:
      "{{store}} konnte nicht geöffnet werden (LYRE_PRODUCT_RATE_FAILED). Versuchen Sie es erneut, wenn der Store verfügbar ist.",
    developerNoteTitle: "Eine Anmerkung des Entwicklers",
    developerNote:
      "Amble wurde von einem Entwickler entwickelt, der daran arbeitet, die Website- und App-Entwicklung unterwegs etwas einfacher zu machen. Ich würde mich über eine Bewertung und Kommentare zu den Verbesserungen freuen, die Sie sehen möchten.",
    sendComments: "Kommentare senden",
    feedbackFailed:
      "Discord konnte nicht geöffnet werden (LYRE_PRODUCT_FEEDBACK_FAILED). Überprüfen Sie Ihre Verbindung und versuchen Sie es erneut.",
    share: "Teilen Amble",
    shareHint:
      "Teilen Sie unsere Website oder kopieren Sie eine Nachricht und einen Link.",
    shareLink: "Link teilen",
    copyLink: "Link kopieren",
    copySearch: "Link Amble kopieren",
    shareMessage:
      "Versuchen Sie Amble, mit KI-Agenten an Apps zu arbeiten und sie auf Ihren Geräten in der Vorschau anzuzeigen.",
    copied: "Amble Nachricht und Link kopiert.",
    copyFailed:
      "Konnte nicht kopiert werden (LYRE_PRODUCT_COPY_FAILED). Versuchen Sie es erneut oder verwenden Sie „Teilen“ Amble.",
    sharingCancelled: "Teilen abgebrochen. Es wurde nichts kopiert.",
    sharingUnavailable:
      "Das Teilen ist hier nicht möglich. Wählen Sie unter „Teilen“ Amble die Option „Link kopieren“.",
    sharingOpened:
      "Freigabeblatt geöffnet. Amble kann die Lieferung nicht bestätigen.",
    sharingFailed:
      "Konnte nicht geteilt werden (LYRE_PRODUCT_SHARE_FAILED). Versuchen Sie es erneut oder wählen Sie Link aus Teilen kopieren Amble.",
    overviewTitle: "Wie Amble funktioniert",
    overviewText:
      "Auf Ihrem Computer wird die App ausgeführt. Verbinden Sie Ihre Geräte, um Änderungen vorzunehmen und auszuprobieren.",
    connectTitle: "Schließen Sie einen Computer an",
    connectDefault:
      "Wählen Sie in „Projekte“ „Verbinden“ (Computer hinzufügen). Für die lokale Nutzung ist kein Amble-Konto erforderlich.",
    selectedComputer: "Ihr ausgewählter Computer",
    connectDeveloper:
      "{{computer}} ist verbunden. Wählen Sie als Nächstes ein Projekt unter Projekte aus.",
    connectViewer:
      "{{computer}} ist verbunden. Wählen Sie als Nächstes eine freigegebene App in „Projekte“ aus.",
    connectOffline:
      "{{computer}} ist nicht verbunden. Verwenden Sie Connect in Projekten oder die Verbindungseinstellungen des Computers.",
    projectTitle: "Wählen Sie unter Projekte ein Projekt aus",
    projectDeveloper:
      "Wählen Sie in „Projekte“ Ihren Computer aus und öffnen Sie ein Projekt, auf das Sie Zugriff haben, oder wählen Sie „Projekt hinzufügen“.",
    projectViewer:
      "Öffnen Sie eine freigegebene App in „Projekte“. Bitten Sie für Bearbeitungen jemanden mit Vollzugriff um Projektzugriff.",
    projectOffline:
      "Die Projektbearbeitung ist nicht verfügbar. Schließen Sie den Computer an und wählen Sie dann unter „Projekte“ ein Projekt aus.",
    chatTitle: "Bitten Sie im Chat um eine Änderung",
    chatDeveloper:
      "Beschreiben Sie Ihre Änderung im Projektchat. Wählen Sie einen Agenten und ein Model aus und senden Sie dann ab. Richten Sie Agenten in den Einstellungen > KI & Agenten des Computers ein.",
    chatViewer:
      "Chat-Änderungen sind bei Nur-App-Zugriff nicht verfügbar. Bitten Sie jemanden mit Vollzugriff um Änderungen oder Projektzugriff.",
    chatOffline:
      "Schließen Sie den Computer an, bevor Sie im Chat um eine Änderung bitten.",
    previewTitle: "Probieren Sie die App in der Vorschau aus",
    previewDeveloper:
      "Wählen Sie „App/Diese App testen“ und dann „Vorschau starten“, falls angeboten. Folgen Sie der Einrichtung oder wiederholen Sie die Anleitung bei Bedarf. Sie können die App und den Agenten separat stoppen.",
    previewViewer:
      "Öffnen Sie eine freigegebene App in „Projekte“. Wenn dies nicht möglich ist, bitten Sie jemanden mit Vollzugriff, es zu starten oder Ihren Zugriff wiederherzustellen.",
    previewOffline:
      "Vorschau ist nicht verfügbar. Schließen Sie den Computer an und öffnen Sie dann die App über Projekte.",
    shareAppTitle: "Teilen Sie Ihre App",
    shareAppDeveloper:
      "Wählen Sie im Projekt „App teilen“, überprüfen Sie die App und den Nur-App-Zugriff und erstellen Sie dann eine Einladung. Senden Sie den Link oder den QR-Code. Für die Einlösung haben die Empfänger fünf Minuten Zeit; Der Zugriff bleibt danach bestehen. Entfernen Sie den Zugriff auf Freigabekontrollen. Falls nicht verfügbar, überprüfen Sie die Vorschau-Einrichtung und die Freigabeberechtigung.",
    shareAppViewer:
      "Bitten Sie jemanden mit Vollzugriff um eine Einladung zur Share-App. Beim Nur-App-Zugriff können keine Einladungen erstellt werden.",
    shareAppOffline:
      "Schließen Sie den Computer an und wählen Sie dann „App im Projekt teilen“, falls verfügbar.",
    computerRowTitle: "Ihr Computer hostet die App",
    computerRowDetail:
      "Ihre Projektdateien und Ihre App bleiben auf dem angeschlossenen Computer.",
    phoneRowTitle: "Ihr Telefon versucht das Ergebnis",
    phoneRowDetail: "Öffnen und verwenden Sie eine genehmigte App-Vorschau.",
    aiRowTitle: "KI ist Ihre Wahl",
    aiRowDetail:
      "Wählen Sie Ihren Codierungsanbieter. Es kann Eingabeaufforderungen und ausgewählte Projektinhalte empfangen.",
    pace: "Folgen Sie in Ihrem eigenen Tempo.",
    back: "Zurück",
    closeGuide: "Anleitung schließen",
    guideSuffix: "Komplettlösung",
    progress: "Schritt {{step}} von {{total}}",
    progressAccessibility: "Schritt {{step}} von {{total}}: {{label}}",
    finish: "Beenden Sie die Komplettlösung",
    next: "Nächster Schritt",
    exitTitle: "Beenden Amble?",
    exitMessage:
      "Sie können zu Ihrer Arbeit zurückkehren, wenn Sie Amble wieder öffnen.",
    exit: "Ausfahrt",
  },
  workspaceNotifications: {
    title: "Mitteilungen",
    muted: "Stummgeschaltet",
    loading: "Benachrichtigungseinstellungen werden geladen...",
    scope:
      "Dieser Arbeitsbereich auf diesem Gerät. Die Aktivität bleibt in Amble sichtbar.",
    off: "Benachrichtigungen sind deaktiviert.",
    until: "Stummgeschaltet bis {{time}}",
    offline:
      "Verbinden Sie diesen Computer erneut, um die Push-Benachrichtigungsänderungen zu übernehmen. Ihre gespeicherte Auswahl gilt bereits für lokale Benachrichtigungen.",
    olderHost:
      "Aktualisieren Sie Amble auf diesem Computer, um Push-Benachrichtigungen pro Arbeitsbereich stummzuschalten. Ihre gespeicherte Auswahl gilt nur für lokale Warnungen.",
    globalOff:
      "Alle Aktivitätswarnungen sind in den Einstellungen deaktiviert. Beim Fortsetzen dieses Arbeitsbereichs bleibt diese Einstellung erhalten.",
    resume: "Benachrichtigungen fortsetzen",
    turnOff: "Deaktivieren Sie Benachrichtigungen",
    duration15: "Stummschaltung für 15 Minuten",
    duration60: "Stummschaltung für 1 Stunde",
    duration120: "Stummschaltung für 2 Stunden",
    duration480: "Stummschaltung für 8 Stunden",
    duration1440: "Stummschaltung für 1 Tag",
  },
  projectContext: {
    compatibility: {
      title: "Projektkompatibilität",
      scope: "Überprüft {{project}} in diesem Arbeitsbereich.",
      explanation:
        "Sehen Sie sich die vorhandenen Anweisungen, Regeln, Fähigkeiten und Konfigurationen an, bevor Sie mit einem anderen Agenten fortfahren.",
      scan: "Überprüfen Sie die Projektkompatibilität",
      scanning: "Projektdateien werden geprüft…",
      refresh: "Erneut prüfen",
      unavailable:
        "Stellen Sie eine Verbindung zu diesem Computer her, um Projektdateien zu überprüfen.",
      missingWorkspace:
        "Wählen Sie einen Arbeitsbereich aus, um dessen Projektdateien zu überprüfen.",
      selectedProvider: "Ausgewählte Agentensoftware",
      providerUnknown: "Anbieter nicht gemeldet",
      providerReady: "Bereit für neue Sitzungen",
      providerNotInstalled: "Nicht auf diesem Computer installiert",
      providerDisabled: "Auf diesem Computer deaktiviert",
      providerUnavailable: "Derzeit nicht verfügbar",
      providerUnreported: "Bereitschaft nicht gemeldet",
      toolsSupported:
        "Externe Tools werden unterstützt; Verbindung und Belastung werden hier nicht gemeldet.",
      toolsUnsupported:
        "Dieser Anbieter meldet keine externe MCP Tool-Unterstützung.",
      toolsUnknown: "Unterstützung für externe Tools wurde nicht gemeldet.",
      model: "Sitzungsmodell: {{model}}",
      mode: "Sitzungsmodus: {{mode}}",
      version: "Installierte Version nicht gemeldet.",
      filesTitle: "Gefunden in diesem Arbeitsbereich",
      found: "Gefunden · Arbeitsbereichsbereich",
      instructions: "Anweisungen",
      rules: "Regeln",
      skills: "Fähigkeit",
      commands: "Befehl",
      agents: "Agentendefinition",
      configuration: "Konfiguration",
      shared: "Gemeinsam genutzte Agentendateien",
      claude: "Claude Dateien",
      codex: "Codex Dateien",
      opencode: "OpenCode Dateien",
      rowDetail: "{{kind}} · {{origin}} · {{scope}}",
      workspace: "Arbeitsbereich",
      open: "Datei öffnen",
      openNamed: "Öffnen Sie {{path}}",
      empty:
        "An den überprüften Speicherorten wurden keine unterstützten Konfigurationsdateien gefunden.",
      notChecked:
        "Nicht geprüft: {{path}}. Der Zugriff wurde verweigert oder das Verzeichnis war nicht verfügbar. (COMPATIBILITY_DIRECTORY_UNAVAILABLE)",
      incomplete:
        "Diese Prüfung hat ihr Limit erreicht. Möglicherweise sind noch andere Dateien vorhanden. Verwenden Sie Dateien, um weitere Informationen zu erhalten.",
      stale:
        "Vorheriger Scheck. Überprüfen Sie es erneut, nachdem Sie die Verbindung wiederhergestellt haben oder zu diesem Arbeitsbereich zurückgekehrt sind.",
      loaded: "Das Laden zur Laufzeit wurde nicht gemeldet",
      loadedHint:
        "Das Auffinden einer Datei bestätigt nicht, dass diese Sitzung sie geladen hat. Anbieterversionen, Instruktionsimporte, Ausschlüsse und Kontoeinstellungen können die Verwendung ändern.",
      boundary:
        "Überprüft Dateinamen nur in diesem Arbeitsbereich und bekannten Agent-Ordnern. Benutzer-, Computer- und übergeordnete Ordnereinstellungen werden nicht überprüft. Es wird nichts kopiert, aktiviert oder ausgeführt.",
      tools: "Werkzeuge verwalten",
      software: "Agentensoftware",
    },
    title: "Projektkontext",
    references: "Referenzen",
    connections: "Verbindungen",
    compatibilityTab: "Kompatibilität",
    applied: "Referenzen, die Ihrem Gesprächsentwurf hinzugefügt wurden.",
    applyFailed:
      "Referenzen konnten nicht hinzugefügt werden. Ihre gespeicherten Referenzen bleiben weiterhin verfügbar.",
    close: "Schließen",
    tabHelp: {
      references:
        "Speichern Sie Designnotizen, Links und Projektdateireferenzen auf diesem Gerät und wählen Sie dann aus, was Sie einer Anfrage hinzufügen möchten.",
      connections:
        "Konfigurieren Sie externe Tools für diesen Computer. Verwalten Sie die vollständige Liste unter Einstellungen > KI & Agenten > Tools.",
      compatibility:
        "Überprüfen Sie diesen Arbeitsbereich auf Agentenanweisungen, Regeln und Konfiguration, bevor Sie einen anderen Agenten verwenden. Gefundene Dateien beweisen nicht, dass sie geladen wurden.",
      memory:
        "Speichern Sie eine Projektbeschreibung und überprüfte Entscheidungen und wählen Sie dann aus, was Sie einer Anfrage hinzufügen möchten.",
      knowledge:
        "Wählen Sie Projektdokumente aus, durchsuchen Sie deren Text und fügen Sie zitierte Passagen zu einer Anfrage hinzu.",
      semantic:
        "Durchsuchen Sie die indizierte Projektquelle nach Bedeutung oder genauem Text. Lokale Einbettungseinrichtung und explizite Indizierung sind erforderlich.",
      inspect:
        "Überprüfen Sie den gemeldeten Kontext und die Laufzeitdetails der ausgewählten Konversation. Auch über die Kontextanzeige verfügbar.",
      automation:
        "Bereiten Sie bearbeitbare Anforderungsrezepte und gespeicherte Überprüfungsvoreinstellungen vor. Durch das Hinzufügen einer Anforderung zu einer Anforderung wird diese nicht ausgeführt.",
    },
  },
  designContext: {
    applying: "Referenzen zu Ihrem Entwurf hinzufügen…",
    title: "Designreferenzen",
    scope: "Auf diesem Gerät gespeichert für {{project}}",
    loading: "Referenzen werden geladen…",
    loadFailed:
      "Gespeicherte Referenzen konnten nicht gelesen werden. Versuchen Sie es erneut, ohne sie zu ändern.",
    saveFailed:
      "Referenzen konnten nicht gespeichert werden. Ihre Änderungen bleiben hier; Versuchen Sie es erneut mit Speichern.",
    retry: "Erneut versuchen",
    emptyTitle: "Noch keine Referenzen",
    empty:
      "Halten Sie genehmigte Designnotizen, Links und Projektressourcen zusammen. Fügen Sie eine Referenz zur Wiederverwendung in Ihren Anfragen hinzu.",
    selectionHint:
      "Wählen Sie gespeicherte Referenzen aus, um sie Ihrer nächsten Anfrage hinzuzufügen.",
    useAction: "Zur Anfrage hinzufügen",
    name: "Name",
    fileHint:
      "Verwenden Sie einen projektrelativen Pfad, z. B. design/logo.png. Die Verfügbarkeit und der Zugriff der Datei werden überprüft, wenn Ihr Agent sie liest.",
    approvalHint:
      "Überprüfen Sie diesen Inhalt, bevor Sie ihn speichern. Gespeicherte Referenzen werden nur hinzugefügt, wenn Sie sie auswählen. Sie ändern die Anweisungen des Agenten nicht.",
    approve: "Genehmigen Sie diese Referenz",
    approved: "Referenz genehmigt",
    select: "Wählen Sie {{title}}",
    deselect: "Deaktivieren Sie {{title}}",
    selected: "Ausgewählt",
    selectAction: "Wählen",
    edit: "Bearbeiten",
    remove: "Entfernen",
    removeTitle: "Designreferenz entfernen?",
    removeBody:
      "Dadurch wird die gespeicherte Referenz von diesem Gerät entfernt. Projektdateien und bestehende Gesprächsentwürfe bleiben erhalten.",
    save: "Referenz speichern",
    cancel: "Abbrechen",
    use_one: "{{count}}-Referenz zur Anfrage hinzufügen",
    use_other: "Fügen Sie der Anfrage {{count}} Referenzen hinzu",
    add: {
      note: "Notiz hinzufügen",
      link: "Link hinzufügen",
      file: "Projekt-Asset hinzufügen",
    },
    kinds: {
      note: "Designhinweis",
      link: "Referenzlink",
      file: "Projektdatei oder Asset",
    },
    values: {
      note: "Designhinweise",
      link: "HTTPS Referenzlink",
      file: "Pfad innerhalb dieses Projekts",
    },
    errors: {
      titleRequired: "Geben Sie einen Namen ein.",
      valueRequired: "Geben Sie den Referenzinhalt ein.",
      invalidLink:
        "Geben Sie einen HTTPS-Link ohne eingebetteten Benutzernamen oder Passwort ein.",
      invalidPath:
        "Geben Sie einen relativen Projektpfad ohne übergeordnete Ordnersegmente ein.",
      tooLong: "Kürzen Sie diese Referenz.",
      approvalRequired:
        "Überprüfen und genehmigen Sie diese Referenz, bevor Sie sie speichern.",
      limitReached:
        "Behalten Sie bis zu 40 Referenzen pro Projekt. Bearbeiten oder entfernen Sie ein vorhandenes.",
    },
  },
  activity: {
    sectionNeedsInput: "Benötigt Ihren Input",
    clearNotifications: "Klare Benachrichtigungen",
    clearNotificationsFailed:
      "Benachrichtigungen konnten nicht gelöscht werden. Versuchen Sie es erneut.",
    sectionReady: "Bereit zur Überprüfung",
    title: "Aktivität",
    subtitle: "Auf Ihren ausgewählten Computern",
    headline: {
      needs_one: "{{count}} braucht dich",
      needs_other: "{{count}} brauche dich",
      clear: "Im Moment braucht dich nichts",
      review_one: "{{count}} bereit zur Überprüfung",
      review_other: "{{count}} bereit zur Überprüfung",
      working_one: "{{count}} funktioniert",
      working_other: "{{count}} funktioniert",
      scope: "auf Ihren ausgewählten Computern",
    },
    sectionWorking: "In Arbeit",
    loading: "Überprüfen Sie Ihre Computer…",
    offline:
      "Ihr ausgewählter Computer ist offline. Zeigt, was Sie zuletzt gesehen haben.",
    noHosts: "Schließen Sie einen Computer an, um die Aktivität anzuzeigen.",
    stale:
      "Dieser Computer ist offline. Zeigt die letzte bekannte Aktivität an.",
    pending_one: "{{count}} Anfrage wartet",
    pending_other: "{{count}} Anfragen warten",
    tasks: "{{completed}}/{{total}} Aufgaben",
    liveWire: {
      title: "Live-Draht",
      cacheNotice:
        "Aktuelle Zuweisungen und Aufgaben sowie auf diesem Gerät zwischengespeicherte Koordinationsereignisse. Öffnen Sie eine Konversation für den vollständigen Verlauf.",
      empty:
        "In diesem Umfang sind keine Koordinationsveranstaltungen oder zugewiesenen Aufgaben verfügbar.",
      open: "Offenes Gespräch: {{title}}",
      kind: {
        task: "Aufgabe",
        message: "Agentennachricht",
        handoff: "Weiterleiten",
        assignment: "Abtretung",
      },
      status: {
        in_progress: "Läuft",
        pending: "Ausstehend",
        completed: "Abgeschlossen",
        running: "In Arbeit",
        idle: "Leerlauf",
        initializing: "Wird gestartet",
        error: "fehlgeschlagen",
        failed: "fehlgeschlagen",
        canceled: "Abgesagt",
        closed: "Geschlossen",
        executing: "Läuft",
      },
    },
    filter: {
      workspace: "Arbeitsbereich: {{name}}",
      allWorkspaces: "Alle Arbeitsbereiche",
      selectedWorkspace: "Ausgewählter Arbeitsbereich",
      project: "Projekt",
      allComputers: "Alle Computer",
      noMatch: "Keine passende Aktivität",
      noMatchScope: "Keine Aktivität auf {{computer}} in {{project}}",
      showAllComputers: "Alle Computer anzeigen",
      noMatchBody:
        "Hier gibt es nichts für diesen Computer oder dieses Projekt. Löschen Sie die Filter, um alle Aktivitäten anzuzeigen.",
      allProjects: "Alle Projekte",
      clear: "Filter löschen",
      overview: "Übersicht",
      needsAttention: "Bitte prüfen",
      working: "In Arbeit",
    },
    state: {
      needsInput: "Benötigt Ihren Input",
      failed: "fehlgeschlagen",
      ready: "Bereit",
      running: "In Arbeit",
    },
    action: {
      respond: "Antworten",
      review: "Überprüfung",
      open: "Öffnen",
    },
    upcoming: {
      title: "Demnächst",
      manage: "Zeitpläne verwalten",
      empty: "Keine bevorstehenden Termine",
    },
    empty: {
      title: "Ihr seid alle beschäftigt",
      overview:
        "Nichts braucht Aufmerksamkeit und nichts funktioniert. Die Aktivitätsliste ist übersichtlich.",
      needsAttention: "Im Moment braucht nichts Ihre Eingabe.",
      working: "Im Moment ist kein Agent im Einsatz.",
    },
  },
  modelDiscovery: {
    title: "Finden Sie Server in diesem Netzwerk",
    description:
      "Durchsuchen Sie diesen Computer und sein lokales Netzwerk nach Modellservern, die Sie bereits ausführen. Es wird nichts automatisch gespeichert.",
    search: "Durchsuchen Sie dieses Netzwerk",
    searchingAction: "Suche...",
    scanAgain: "Noch einmal scannen",
    searching: "Suche in diesem Netzwerk...",
    searchingHint:
      "Auf der Suche nach Ollama, LM Studio und anderen lokalen Modellservern.",
    resultsTitle: "{{count}} Server gefunden",
    modelCount: "{{count}} Modelle",
    scannedHosts: "{{count}} Adressen überprüft",
    emptyTitle: "Keine Modellserver gefunden",
    emptyDescription:
      "Stellen Sie sicher, dass Ihr Modellserver läuft und dass sich dieses Gerät im selben Netzwerk befindet.",
    errorTitle: "Wir konnten dieses Netzwerk nicht durchsuchen",
    errorDescription:
      "Stellen Sie erneut eine Verbindung zum Host her und versuchen Sie es erneut.",
    localScanFailed:
      "Die Aktualisierung des lokalen Modells ist fehlgeschlagen. Netzwerkergebnisse sind noch verfügbar.",
    timeoutTitle: "Die Suche wurde vorzeitig abgebrochen",
    timeoutDescription:
      "Einige Gastgeber antworteten nicht rechtzeitig. Versuchen Sie es erneut.",
    truncated:
      "Einige Ergebnisse wurden ausgeblendet, um die Liste begrenzt zu halten.",
    use: "Verbinden",
    useAccessibility: "Mit {{address}} verbinden",
    location: {
      computer: "Dieser Computer",
      network: "Im Netzwerk",
    },
    source: {
      loopback: "Dieser Computer",
      lan: "Netzwerkscan",
      "local-hostname": "lokaler Name",
      mdns: "mDNS",
    },
    status: {
      reachable: "Erreichbar",
      "authentication-required": "Anmeldung erforderlich",
      "discovery-unavailable": "Kein Katalog",
    },
  },
  sessionLinks: {
    visibleMessages: "Ausgewählte sichtbare Nachrichten",
    browserLink: "Browser-Link",
    chooseHint:
      "Sehen Sie sich ausgewählte sichtbare Nachrichten in der Vorschau an, bevor Sie einen Browser-Link erstellen. Während der Vorschau wird nichts hochgeladen.",
    accessTitle: "Linkzugriff",
    accessEffect:
      "Jeder, der über den Link verfügt, kann diesen ausgewählten Snapshot lesen und kopieren, bis er abläuft oder Sie ihn widerrufen. Es wird in Ihrem Amble-Konto gespeichert und bleibt verfügbar, wenn dieser Computer offline ist. Überprüfen Sie andere vertrauliche Informationen, bevor Sie den Link erstellen.",
    excluded:
      "Nur die ausgewählten sichtbaren Nachrichten werden geteilt. Ausgenommen sind Tools, Begründungen, Dateien, Bilder und Computerzugriff.",
    oneHour: "1 Stunde",
    oneDay: "1 Tag",
    sevenDays: "7 Tage",
    expires: "Läuft ab {{time}}",
    open: "Link öffnen",
    manage: "Verwalten Sie Ihre Links",
    refresh: "Links aktualisieren",
    notLoaded: "Links wurden nicht geladen.",
    empty: "Keine aktiven Links.",
    revoke: "Link widerrufen",
    viewerTitle: "Geteiltes Gespräch",
    viewerScope:
      "Schreibgeschützter ausgewählter Snapshot. Es wird kein Computer- oder Projektzugriff gewährt.",
    loading: "Konversation wird geladen…",
    unavailable:
      "Dieser Link ist ungültig, abgelaufen, widerrufen oder nicht verfügbar. Bitten Sie den Absender um einen neuen Link oder aktualisieren Sie ihn, um die Verbindung zu überprüfen.",
    refreshViewer: "Unterhaltung aktualisieren",
    partial:
      "Dies ist ein Teilgespräch. Es werden nur die vom Absender ausgewählten Nachrichten berücksichtigt.",
    user: "Benutzer",
    assistant: "Assistent",
    copy: "Link kopieren",
    create: "Verknüpfung erstellen",
    copied: "Link kopiert.",
    selectedPreview: "Ausgewählter Schnappschuss",
  },
  taskConnections: {
    title: "Vernetzen Sie Ihre Arbeit",
    scope:
      "Tools für neue Agenten auf {{computer}}. Laufende Agenten behalten ihre aktuellen Tools.",
    allTools: "Alle Werkzeuge",
    configured:
      "Auf diesem Computer konfiguriert. Authentifizierung und Verfügbarkeit werden überprüft, wenn ein Agent eine Verbindung herstellt.",
    review: "Überprüfen Sie die Einrichtung",
    setUp: "Schreibgeschützt einrichten",
    useConnections: "Nutzen Sie Verbindungen",
    eligibility: "Prüfen Sie die Berechtigung",
    guide: "Einrichtungsanleitung",
    states: {
      loading: "Die Tools dieses Computers werden geladen…",
      offline:
        "Schließen Sie diesen Computer an, um seine gespeicherten Tools anzuzeigen.",
      olderHost: "Aktualisieren Sie diesen Computer, um Tools zu verwalten.",
      denied:
        "Für die Verwaltung von Tools ist Zugriff auf die Computereinstellungen erforderlich.",
      error:
        "Werkzeuge konnten nicht geladen werden. Öffnen Sie „Alle Tools“, um es erneut zu versuchen.",
    },
    descriptions: {
      github: "Repositories, Issues, Pull Requests und Checks.",
      linear: "Problem- und Projektkontext.",
      figma: "Designkontext aus genehmigten Figma Dateien.",
    },
    requirements: {
      github:
        "Erfordert ein GitHub-Token oder einen vom Anbieter unterstützten OAuth-Flow.",
      linear:
        "Erfordert einen Linear API-Schlüssel oder einen vom Anbieter unterstützten OAuth-Flow.",
      figma:
        "Figma erfordert einen vom Katalog genehmigten MCP Client, berechtigten Kontozugriff und Authentifizierung. Amble Die Berechtigung des Kunden ist nicht bestätigt.",
    },
  },
  botsComputerPane: {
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
  computerUseBots: {
    title: "Bots auf diesem Computer",
    hint: "Bots mit verbundenen Konten können die Computernutzungstools dieses Computers nicht verwenden, es sei denn, Sie schalten sie ein. Andere Bots folgen dem Schalter oben. Ein eingeschalteter Bot kann nur die erlaubten Apps nutzen; Amble selbst und seine Genehmigungskarten werden stets abgelehnt.",
    computerOff:
      "Die Computernutzung ist deaktiviert, daher haben diese Schalter noch keine Wirkung.",
    empty: "Nein Bot mit verbundenen Konten auf diesem Computer.",
    loading: "Laden Bots...",
    failed:
      "Bots konnte nicht geladen werden. Versuchen Sie es erneut oder aktualisieren Sie Amble auf diesem Computer.",
    saveFailed:
      "Konnte nicht gespeichert werden. Die Schalter zeigen an, was gespeichert wird.",
    retry: "Erneut versuchen",
    unnamed: "Unbenannt Bot {{id}}",
    confirmTitle: "{{name}} diesen Computer benutzen lassen?",
    confirmMessage:
      "Dieser Bot liest Inhalte aus seinen verbundenen Konten und kann nur in den zugelassenen Apps klicken und tippen, während Sie möchten. Amble selbst und seine Genehmigungsaufforderungen können niemals kontrolliert werden, und wenn man Bot ausschaltet, wird eine bereits offene Anfrage zurückgezogen. Ein zugelassener Browser kann jede Site erreichen. Es gibt noch keine Schaltfläche „Übernehmen“. Durch das Ausschalten werden spätere Computernutzungsaufrufe verweigert; einer, der bereits läuft, endet.",
    confirmAction: "Einschalten",
  },
  botsApprovalCard: {
    eyebrow: "Genehmigungsanfrage",
    title: "Die Bot möchte {{tool}} auf {{server}} verwenden",
    expires: "Läuft ab {{time}}",
    details: "Genaue Angaben",
    kind: {
      pay: "Zahlt oder bewegt Geld",
      delete: "Löscht etwas",
      send: "Sendet an andere Personen",
      share: "Mit anderen Leuten teilen",
      post: "Beiträge oder Veröffentlichungen",
      credential_change: "Ändert eine Anmelde- oder Sicherheitseinstellung",
    },
    answer: {
      once: "Einmal zulassen",
      conversation: "Lassen Sie dieses Gespräch zu",
      conversationHint:
        "Der Bot macht es jetzt und führt die gleiche Aktion in diesem Gespräch noch einmal durch, ohne zu fragen.",
      always: "Hier immer zulassen",
      alwaysHint:
        "Der Bot macht es jetzt und von nun an ohne Nachfrage die gleiche Aktion. Um es zu stoppen, ändern Sie dieses Tool in den Bots-Einstellungen.",
      deny: "Leugnen",
      more: "Mehr Auswahl",
    },
    state: {
      checking: "Ich prüfe diese Anfrage",
      offline:
        "Der Computer ist offline, daher kann diese Anfrage hier nicht beantwortet werden. Es wartet in den Bots-Einstellungen auf Sie.",
      failed: "Diese Anfrage konnte nicht angezeigt werden ({{code}}).",
      allowedOnce: "Einmal erlaubt",
      allowedConversation: "Für dieses Gespräch zugelassen",
      allowedAlways: "Immer erlaubt",
      denied: "Bestritten",
      expired: "Diese Anfrage ist abgelaufen, bevor sie beantwortet wurde.",
      settled: "Diese Anfrage wartet nicht mehr auf eine Antwort.",
      done: "Es lief.",
      unknown:
        "Es hat angefangen, aber Amble kann nicht sagen, ob es zu Ende war. Es wurde nicht erneut ausgeführt.",
      notDone: "Die App hat einen Fehler gemeldet.",
    },
    askAgain: "Fragen Sie den Agenten noch einmal",
    askedAgain: "Fragte den Agenten",
  },
  botsHandoffCard: {
    eyebrow: "Änderung der Anmeldedaten",
    title: "Der Bot kann eine Anmeldung am {{host}} nicht ändern.",
    titleNoHost:
      "Die Bot können eine Anmeldung auf dieser Website nicht ändern",
    body: "Machen Sie es selbst im Browser und sagen Sie dann Bot, was passiert ist. Der Bot gibt niemals ein Passwort oder einen Sicherheitscode ein.",
    did: "Ich habe es selbst gemacht",
    decline: "Tu es nicht",
    sent: "Sagte dem Bot",
    failed:
      "Dem Bot konnte nicht gesagt werden ({{code}}). Versuchen Sie es noch einmal im Chat.",
  },
  botsStanding: {
    autoReview: {
      title: "Automatische Überprüfung",
      hint: "Durch die intelligente Überprüfung kann ein von Ihnen ausgewähltes Modell eine Bot Aktion beantworten, die Sie sonst gefragt hätte. Es gilt für alle Bot auf diesem Computer. Es kann eine Aktion mit geringem Risiko nur für diese Aktion genehmigen, eine gefährliche Aktion ablehnen oder Ihnen eine unsichere Aktion zusenden. Es sieht niemals Passwörter, Cookies, Token, Dateien oder eingegebene Geheimnisse. Es handelt sich um eine Annehmlichkeit, nicht um eine Sicherheitsgrenze, und jemand, der das Konto dieses Computers kontrolliert, könnte dessen Protokoll neu schreiben.",
      manual: "Manuell",
      manualHint: "Jede Aktion fragt dich. Dies ist die Standardeinstellung.",
      smart: "Smart",
      warningGeneral:
        "Eine Genehmigung beantwortet eine Aktion. Ein Modell kann falsch sein und eine automatische Entscheidung stellt keine Sicherheitsgrenze dar. Jede automatische Entscheidung wird vor ihrem Inkrafttreten in ein Protokoll auf diesem Computer geschrieben; Jemand, der das Konto dieses Computers kontrolliert, könnte dieses Protokoll neu schreiben.",
      warningSmart:
        "Smart Review verwendet ein Modell zur Risikobewertung. Aktionen mit geringem Risiko werden nur für diese Aktion automatisch genehmigt. Wirklich gefährliche Aktionen werden automatisch abgelehnt. Unsichere Fälle eskalieren zu einer manuellen Eingabeaufforderung. Geld, Anmeldeinformationen, Löschen, Senden, Teilen und Posten fragen Sie immer und erreichen das Modell nie. Bei Fehlern, Zeitüberschreitungen oder unklaren Antworten werden Sie stattdessen gefragt.",
      chainBad:
        "Das Entscheidungsprotokoll wurde nicht ausgecheckt, daher funktioniert die automatische Überprüfung nicht und Sie werden jedes Mal von Bot gefragt. ({{code}})",
      modelHint:
        "Wählen Sie eines Ihrer selbst konfigurierten Modelle. Es wird nichts an einen Anbieter gesendet, den Sie nicht eingerichtet haben.",
      noModels:
        "Kein konfigurierter Anbieter ist bereit. Richten Sie zunächst eines unter „Einstellungen“ → „KI & Agenten“ ein.",
      guidanceLabel: "Leitfaden für den Rezensenten",
      guidanceHint:
        "Sagen Sie, wofür Ihre Organisation eine Person braucht oder was Routine ist. Die eingebaute Sicherheit steht immer noch an erster Stelle. Überprüfen Sie es vor dem Speichern.",
      checkGuidance: "Überprüfen Sie die Anleitung",
      saveGuidance: "Anleitung speichern",
      guidanceSaved: "Anleitung gespeichert.",
      guidanceOk:
        "Liest sich als Anleitung. Die eingebaute Sicherheit steht immer noch an erster Stelle.",
      guidanceRefused: "Dies wird nicht gespeichert. {{reason}}",
      ackHint:
        "Wenn Sie es einschalten, wird dieser Satz aufgezeichnet: Ein von Ihnen ausgewähltes Modell kann gewöhnliche Aktionen zulassen, eine gefährliche Aktion kann es verweigern, jede Entscheidung wird aufgezeichnet und jeder Fehler, jede Zeitüberschreitung oder unklare Antwort fragt Sie.",
      turnOn: "Aktivieren Sie die intelligente Überprüfung",
      turnedOn:
        "Eingeschaltet. Es wird nur dann gehandelt, wenn der Gutachter antwortet und die Entscheidung protokolliert wird; sonst fragt es dich.",
      on: "Am: {{provider}} · {{model}}",
      turnOff: "Deaktivieren Sie die intelligente Überprüfung",
      turnedOff: "Ausgeschaltet. Es fragt dich noch einmal.",
      killAll: "Überall abschalten",
      killed: "Für alle Bot auf diesem Computer deaktiviert.",
      failed: "Dies konnte nicht geändert werden ({{code}}).",
      replayTitle: "Testen Sie aktuelle Entscheidungen",
      replayHint:
        "Führt den Prüfer mit Ihrer aktuellen Anleitung zu den letzten 25 Entscheidungen durch, auf die Sie geantwortet haben. Das macht bis zu 25 Modellaufrufe, jeweils einen. Es wird nichts gespeichert.",
      replayRun: "Testen Sie aktuelle Entscheidungen",
      replayDone: "Test beendet.",
      replaySummary:
        "Einverstanden mit Ihnen am {{agreed}} von {{reviewed}}. Es hätte durchgelassen, {{letThrough}}, was Sie abgelehnt haben, {{denied}}, das Sie zugelassen haben, abgelehnt und nach {{asked}} gefragt, das Sie zugelassen haben. {{unreviewed}} hatte keine brauchbare Antwort.",
      replayNone: "Noch keine beantworteten Entscheidungen zum Testen.",
      replayRow:
        "{{summary}} – Sie: {{owner}}; Rezensent: {{would}}. {{reason}}",
      replayOwnerAllow: "erlaubt",
      replayOwnerDeny: "bestritten",
      replayWouldProceed: "würde laufen",
      replayWouldDeny: "würde leugnen",
      replayWouldAsk: "würde fragen",
      recentTitle: "Aktuelle Entscheidungen",
      recentNone: "Noch keine.",
      recent: {
        allow: "{{time}}: rannte ohne zu fragen. {{reason}}",
        deny: "{{time}}: ohne Nachfrage abgelehnt. {{reason}}",
        ask: "{{time}}: habe dich gefragt. {{reason}}",
        error: "{{time}}: Prüfer ist fehlgeschlagen. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "Eingeschaltet",
        disabled: "ausgeschaltet",
        killed: "überall ausgeschaltet",
        guidance: "Anleitung geändert",
      },
    },
    list: {
      title: "Ohne Nachfrage erlaubt",
      hint: "Diese Aktionen werden ausgeführt, ohne dass Sie vorher gefragt werden müssen. Schalten Sie einen aus und der Bot fragt beim nächsten Mal erneut.",
      empty: "Nichts ist erlaubt, ohne darum zu bitten Bot.",
      scope: {
        conversation: "Für dieses Gespräch",
        always: "Immer hier",
      },
      kind: {
        delete: "Löschen",
        send: "An andere Personen senden",
        post: "Posten oder Veröffentlichen",
      },
      lastUsed: "Zuletzt verwendet {{time}}",
      neverUsed: "Noch nicht verwendet",
      reference: "Audit-Referenz ausführen {{ref}}",
      turnOff: "Ausschalten",
      turnOffFor: "Deaktivieren Sie {{scope}} für {{tool}}",
      turningOff: "Ausschalten",
      turnedOff: "Ausgeschaltet. Der Bot fragt beim nächsten Mal zuerst.",
      unavailable:
        "Die Liste der erlaubten Aktionen konnte nicht gelesen werden. Bis es soweit ist, fragt jede Aktion zuerst nach. ({{code}})",
      failed:
        "Dies konnte nicht ausgeschaltet werden ({{code}}). Es ist weiterhin erlaubt.",
      denied: "Nur der Eigentümer kann ungefragt ändern, was erlaubt ist.",
      otherTools: "Andere Werkzeuge",
    },
    whatIf: {
      title: "Was ist, wenn",
      hint: "Beschreiben Sie eine Aktion, um alle Kontrollen zu sehen, denen sie entsprechen würde. Es wird nichts geöffnet.",
      address: "Seitenadresse",
      label: "Schaltflächen- oder Feldtext (optional)",
      stepLabel: "Schritt",
      step: {
        navigate: "Seite öffnen",
        click: "Klicken",
        type: "Typ",
      },
      run: "Zeigen Sie die Antwort",
      checking: "Wird geprüft …",
      failed: "Konnte nicht überprüft werden. {{code}}",
      unsupported:
        "Noch nicht auf diesem Computer verfügbar. Aktualisieren Sie es.",
      verdict: {
        runs: "Es würde ohne Aufforderung laufen.",
        asks: "Es würde Sie zuerst fragen.",
        blocked: "Ihre Regeln würden es blockieren.",
        owner_does_it: "Es wäre Ihnen überlassen, dies zu tun.",
        never: "Es ist niemals erlaubt.",
      },
      control: {
        never_allowed: "Feste Grenzen",
        sign_in: "Anmeldungen und Passwörter",
        rules: "Ihre Website-Regeln",
        always_ask: "Aktionen, die immer fragen",
        ask_first: "Fragen Sie vor jeder Aktion",
      },
      result: {
        passes: "Pässe",
        asks: "Fragt dich",
        stops: "Stoppt es",
        not_reached: "Nicht erreicht",
      },
      rule: "Regel {{n}}",
      limit:
        "Eine gespeicherte Antwort „Immer zulassen“ oder eine automatische Überprüfung kann einen Schritt beantworten, bei dem eine Frage gestellt wird.",
    },
    rulesCheck: {
      covers:
        "Wählen Sie aus, welche Websites die Computeraktionen dieses Bot öffnen und verwenden können. Blockregeln gewinnen. Gewöhnliche Browser-Tools, Downloads, Uploads, Befehle und Dateien sind nicht abgedeckt.",
      notSetUp:
        "Dieser Computer hat keine gespeicherte Aufzeichnung dieses Chats wie dieser Bot, daher können noch keine Regeln dafür festgelegt werden. Starten Sie einen neuen Chat mit diesem Bot auf diesem Computer und versuchen Sie es dann erneut. ({{code}})",
      title: "Probieren Sie eine Website aus",
      hint: "Sehen Sie, was diese Regeln mit einer Seite bewirken würden, bevor Bot es versucht. Es wird nichts geöffnet.",
      address: "Site-Adresse",
      kindLabel: "Was die Bot tun würden",
      kind: {
        navigate: "Öffnen Sie die Seite",
        interact: "Klicken oder tippen Sie auf der Seite",
      },
      run: "Überprüfen",
      checking: "Überprüfung",
      usingDraft: "Verwendung Ihrer nicht gespeicherten Änderungen.",
      usingSaved: "Verwendung der gespeicherten Regeln.",
      fixRules:
        "Korrigieren Sie die oben genannten Regeln, um sie zu überprüfen.",
      allowed: "Erlaubt",
      blocked: "Blockiert",
      byRule: "Regel {{n}} entscheidet: {{pattern}}",
      byDefault:
        "Keine Regel stimmt mit dieser Site überein, daher gilt die Einstellung für nicht übereinstimmende Sites.",
      notAddress:
        "Dies ist keine Webadresse, die Bot öffnen kann. Es muss mit http:// oder https://, beginnen und wird blockiert, sobald Regeln vorhanden sind.",
      previewNote:
        "Sie fragen auch vor jeder Aktion nach, sodass diese auf Ihre Zustimmung wartet.",
      failed: "Die Prüfung konnte nicht ausgeführt werden ({{code}}).",
      unavailable:
        "Computerregeln können auf diesem Computer noch nicht bearbeitet werden. Aktualisieren Sie Amble, um sie zu verwenden.",
    },
  },
  workspaceCleanup: {
    reasonBotRun: "Bot laufen",
    reasonAutomationRun: "Lauf planen",
  },
  botsPets: {
    look: {
      title: "Wie Bots aussieht",
      hint: "Ein Blick für jedes Bot auf diesem Gerät. Ein Bot behält sein eigenes Haustier und holt es wieder hoch, wenn der Look „Haustier“ ist.",
      pet: "Haustier",
      petHint: "Jedes Bot zeigt sein Haustier oder seinen Charakter.",
      orb: "Kugel",
      orbHint:
        "Jedes Bot zeigt eine farbige Kugel, die für dieses Bot gleich bleibt.",
      unknown:
        "Ein von einer anderen Version von Amble gespeicherter Look ist hier nicht verfügbar. Bots als Haustier anzeigen, bis Sie eines auswählen.",
      pickerNote:
        "Bots werden auf diesem Gerät als Kugeln angezeigt. Dieses Haustier erscheint, wenn das Aussehen in den Bots-Einstellungen auf „Haustier“ eingestellt ist.",
    },
    roster: {
      show: "{{name}} anzeigen. {{status}}",
      showPlain: "Zeige {{name}}",
      current: "Aktueller Bot",
      teamChats: "Team-Chats",
      yourBots: "Ihr Bots",
    },
  },
  chatHistory: {
    open: "Öffnen Sie den Anhang zum Chatverlauf",
    title: "Chatverlauf",
    snapshot:
      "Die ursprüngliche Konversation ist nicht mehr verfügbar. Zeigt die mit dieser Nachricht gespeicherte Kopie.",
    unavailable: "Dieser Chatverlauf ist nicht mehr verfügbar.",
  },
  botsPersonMemory: {
    title: "Geteilt mit all Ihren Bots",
    hint: "Die von Ihnen hinzugefügten Fakten werden mit allen Ihren Bots auf diesem Computer geteilt. Fakten, die ein Bot während der Arbeit aufnimmt, bleiben dabei Bot.",
    computer: "Am {{name}}",
    add: "Erinnern Sie sich an eine Tatsache",
    fieldLabel: "Tatsache",
    fieldHint:
      "Wird jedem Bot zu Beginn eines neuen Gesprächs gegeben. Ältere Gespräche behalten, was sie hatten.",
    save: "Sichern",
    cancel: "Abbrechen",
    edit: "Bearbeiten",
    forget: "Vergessen",
    use: "Nutzen Sie diese Tatsache: {{fact}}",
    sourceOwner: "Von Ihnen hinzugefügt",
    sourceBot: "Von einem Bot aufgegriffen",
    shared: "Geteilt",
    paused: "Pausiert",
    count: "{{count}} von {{limit}} Fakten",
    loading: "Geteilte Fakten werden geladen…",
    empty:
      "Noch keine geteilten Fakten. Fügen Sie eine mit „Eine Tatsache merken“ hinzu.",
    unavailable:
      "Freigegebene Fakten sind erst verfügbar, wenn dieser Computer angeschlossen und auf dem neuesten Stand ist.",
    denied:
      "Nur der Besitzer dieses Computers kann freigegebene Fakten sehen oder ändern.",
    loadError: "Geteilte Fakten konnten nicht geladen werden.",
    retry: "Erneut versuchen",
    conflict:
      "Diese Tatsache hat sich an anderer Stelle geändert. Die Liste wurde aktualisiert. Versuchen Sie es erneut.",
    limit:
      "Sie können bis zu {{limit}} geteilte Fakten behalten. Vergessen Sie eins, um ein anderes hinzuzufügen.",
    invalid:
      "Diese Tatsache kann nicht gerettet werden. Überprüfen Sie den Text und versuchen Sie es erneut.",
    forbidden: "Nur der Eigentümer kann geteilte Fakten ändern.",
    failed:
      "Die Änderung konnte nicht gespeichert werden. Versuchen Sie es erneut.",
    botOnly: "Nur dieses Bot.",
    botSourceOwner: "Von Ihnen hinzugefügt",
    botSourceBot: "Aufgegriffen von der Bot",
  },
  botsCheckIns: {
    title: "Check-ins",
    hint: "Ein Check-in schaut sich eine Sache für Sie an und hinterlässt eine kurze Notiz. Es sieht nur nach und berichtet, und nichts startet, bis Sie den Zeitpunkt auswählen.",
    loading: "Check-ins lesen…",
    unavailable:
      "Check-ins sind erst möglich, wenn dieser Computer angeschlossen und auf dem neuesten Stand ist.",
    denied: "Nur der Besitzer dieses Computers kann Check-ins verwalten.",
    loadError: "Check-ins konnten nicht gelesen werden.",
    retry: "Erneut versuchen",
    empty:
      "Noch keine Check-ins. Fügen Sie eine hinzu, damit sich dieser Bot etwas ansieht und darüber Bericht erstattet.",
    add: "Neuer Check-in",
    subject: "Was Sie überprüfen sollten",
    subjectHint:
      "Ein paar Worte, zum Beispiel Einführungsbrief in Notion oder Ihr Posteingang.",
    focus: "Worauf Sie achten sollten",
    focusHint: "Optional. Sagen Sie, was es wert ist, Ihnen erzählt zu werden.",
    trigger: "Wann Sie einchecken sollten",
    triggerPlaceholder: "Wählen Sie wann",
    trigger_schedule: "Nach einem Zeitplan",
    trigger_source: "Wenn sich etwas ändert",
    trigger_manual: "Nur wenn ich frage",
    cadence: "Wie oft",
    cadencePlaceholder: "Wählen Sie, wie oft",
    cadenceFloor: "Nie öfter als alle 15 Minuten.",
    manualNote:
      "Nichts läuft von alleine. Nutzen Sie „Jetzt einchecken“, wann immer Sie möchten.",
    sourceNote:
      "Ein Check-in, der auf eine verbundene Quelle reagiert, wird unter Aufgaben eingerichtet, wo Sie zunächst die genaue Quelle überprüfen.",
    sourceOpen: "In Aufgaben einrichten",
    safety:
      "Ein Check-in wird gebeten, nachzuschauen und sich zu melden, nichts zu ändern. Wenn es Ihre Zustimmung benötigt, wartet es auf Sie.",
    save: "Check-in sparen",
    cancel: "Abbrechen",
    working: "Arbeitet …",
    statusOn: "Ein",
    statusPaused: "Pausiert",
    statusManual: "Nur wenn du fragst",
    customSchedule: "Benutzerdefinierter Zeitplan",
    next: "Weiter: {{when}}",
    noRun: "Es ist noch nichts gelaufen.",
    resultUnknown: "Der Laufverlauf konnte nicht gelesen werden.",
    resultRunning: "Läuft seit {{when}}",
    resultFinished: "Zuletzt fertig {{when}}",
    resultFailed: "Letzter Lauf fehlgeschlagen {{when}}",
    now: "Checken Sie jetzt ein",
    pause: "Pausieren",
    resume: "Fortsetzen",
    remove: "Entfernen",
    removeAsk: "Diesen Check-in entfernen?",
    removeYes: "Ja, entfernen",
    keep: "Halten",
    more: "{{count}} mehr in Geplant & Aktivität",
    errSubject: "Sagen Sie, was überprüft werden soll.",
    errTooLong: "Der Text ist zu lang.",
    errSecret:
      "Entfernen Sie Passwörter, Schlüssel und Token aus dem Text. Ein Check-in braucht sie nie.",
    errTrigger: "Wählen Sie, wann Sie einchecken möchten.",
    errCadence: "Wählen Sie, wie oft.",
    errBusy:
      "Dieser Chat ist beschäftigt. Versuchen Sie es erneut, wenn es im Leerlauf ist.",
    errPaused:
      "Bots sind auf diesem Computer angehalten. Nehmen Sie sie zunächst wieder auf.",
    errFloor: "Das ist häufiger als das 15-Minuten-Minimum.",
    errCap:
      "Sie haben das Limit der geplanten Ausführungen erreicht. Halten Sie zuerst einen an.",
    errFailed:
      "Das konnte nicht abgeschlossen werden. Es wurde nichts geändert. ({{code}})",
    offerTitle: "{{subject}} im Auge behalten?",
    offerBody:
      "Dieser Bot würde es sich ansehen und dir sagen, wann etwas dich braucht. Es sieht nur nach und meldet Berichte, und nichts wird geplant, bis Sie es einschalten.",
    offerFocus: "Suchen Sie nach: {{focus}}",
    offerAccept: "Einschalten",
    offerDecline: "Nicht jetzt",
    offerDeclined:
      "Kein Check-in am {{subject}}. Sie können einen unter „Check-ins“ hinzufügen.",
    offerOn:
      "Ein Check-in am {{subject}} ist eingerichtet. Ändern Sie es unter Check-ins.",
    errDuplicate:
      "Sie haben bereits „{{name}}“. Ändern oder entfernen Sie es, anstatt ein anderes hinzuzufügen.",
    itemsTitle: "Braucht dich",
    itemFrom: "Ab dem Check-in am {{subject}}",
    itemWork: "Arbeite daran",
    itemHide: "Verstecken",
    itemStaged:
      "Zu Ihrem Nachrichtenfeld hinzugefügt. Überprüfen Sie es und senden Sie es, wenn Sie bereit sind.",
    itemStagedAlready: "Das steht bereits in Ihrem Nachrichtenfeld.",
    errStage:
      "Es konnte nicht zu Ihrem Nachrichtenfeld hinzugefügt werden. Öffnen Sie diesen Chat und versuchen Sie es erneut. ({{code}})",
    itemFromBot: "Ab dem Check-in von {{bot}} am {{subject}}",
  },
  activityAnswer: {
    answer: "Antworten Sie hier",
    hide: "Antworten ausblenden",
  },
  botsAppMemory: {
    title: "Speicher aus einer App",
    intro:
      "Aus, bis Sie sich entscheiden. Dieser Computer liest etwa einmal pro Stunde einen Vorgang, und Ihr Bot kann sich die Kopie ansehen. Text aus Apps ist nicht vertrauenswürdig: Möglicherweise haben ihn andere Personen geschrieben.",
    loading: "Wird geladen …",
    loadFailed: "Der App-Speicher dieses Bot konnte nicht geladen werden.",
    retry: "Erneut versuchen",
    none: "Kein App-Speicher",
    chooseApp:
      "Wählen Sie oben eine App aus, um auszuwählen, was Sie sich merken möchten.",
    noEligible:
      "Nichts in dieser App kann auf diese Weise gelesen werden. Aktivieren Sie eine Ressource oder deaktivieren Sie „Zuerst fragen“ für ein Tool, das nur liest.",
    operation: "Was zu lesen ist",
    operationPlaceholder: "Wählen Sie aus, was Sie lesen möchten",
    resource: "Ressource: {{name}}",
    tool: "Werkzeug: {{name}}",
    arguments: "Einstellungen für das Tool (JSON)",
    argumentsInvalid: "Geben Sie ein JSON-Objekt ein, z. B. {}",
    duration: "Lesen Sie weiter für",
    days: "{{count}} Tage",
    save: "Jetzt speichern und lesen",
    saving: "Lektüre…",
    saveFailed:
      "Diese Quelle konnte nicht gespeichert werden. Versuchen Sie es erneut.",
    notEligible:
      "Dieser Computer wird das nicht lesen. Es darf nur gelesen werden und „Zuerst fragen“ muss deaktiviert sein.",
    limit: "Zu viel Bots App-Speicher auf diesem Computer behalten.",
    reads: "Liest {{operation}} von {{app}}",
    statusOk: "Lesen Sie {{when}}",
    statusWaiting: "Noch nicht gelesen",
    statusFailed: "Der letzte Lesevorgang ist fehlgeschlagen",
    statusNeedsReview:
      "Der Zugriff hat sich geändert, daher wurde die Kopie gelöscht. Wählen Sie die Quelle erneut aus.",
    statusMemoryOff:
      "Der Speicher ist ausgeschaltet oder Bot ist angehalten. Es wird nichts gelesen.",
    staleNote:
      "Da die Kopie älter als einen Tag ist, wird sie dem Bot nicht ausgehändigt.",
    cutNote: "Die Kopie wurde auf 4.096 Bytes gekürzt.",
    until: "Stoppt am {{when}}",
    copy: "Kopierter Text (von außerhalb, nicht vertrauenswürdig)",
    readNow: "Jetzt lesen",
    change: "Ändern",
    remove: "Entfernen",
    removeTitle: "App-Speicher entfernen?",
    removeMessage:
      "Die Kopie wird gelöscht und dieser Computer hört für diesen Zeitraum auf, die App zu lesen Bot.",
    cancel: "Abbrechen",
    actionFailed: "Das hat nicht funktioniert. Versuchen Sie es erneut.",
  },
  botsAskLog: {
    open: "Eine Frage stellen",
    close: "Schließen",
    question: "Deine Frage",
    placeholder: "Was ist gestern fehlgeschlagen?",
    model: "Modell zu fragen",
    modelPlaceholder: "Wählen Sie ein Modell",
    noModels:
      "Es kann kein Modell auf diesem Computer angefragt werden. Richten Sie eine unter „Einstellungen“ > „KI & Agenten“ ein.",
    modelsFailed: "Die Modelle konnten nicht geladen werden.",
    sends:
      "Ihre Frage und Ihre Bots‘ Namen werden an dieses Modell gesendet. Es werden keine Protokollzeilen gesendet.",
    ask: "Fragen",
    asking: "Fragen…",
    failed:
      "Diese Frage konnte nicht in Filter umgewandelt werden. Versuchen Sie es noch einmal oder fragen Sie anders.",
    showing: "Zeilen für Ihre Frage werden angezeigt: {{filters}}",
    showingAll: "Ihre Frage wählt jede Zeile aus.",
    partly: "Die Zeilen beantworten nur einen Teil davon.",
    cannot: "Das Log kann das nicht beantworten.",
    clear: "Alle Zeilen anzeigen",
    bot: "Bot: {{name}}",
    startedBy: "Gestartet von: {{kind}}",
    automated: "Automatisierte Läufe",
    yours: "Läufe, die du gestartet hast",
    failedRows: "fehlgeschlagen",
    startedRows: "Begonnen",
    since: "Von {{time}}",
    until: "Bis {{time}}",
  },
  botsGenerative: {
    basisRead: "Lesen aus: {{sources}}",
    basisGiven: "Aus Zahlen, die Sie angegeben haben",
    basisRecalled: "Nicht überprüft: Die Bot erinnerte sich an diese Zahlen",
    asOf: "Stand {{when}}",
    total: "Gesamt: {{value}}",
    target: "{{value}} von {{target}}",
    overTarget: "Über dem Ziel",
    sortBy: "Sortieren nach {{column}}",
    doneCount: "{{done}} von {{total}} erledigt",
    done: "Fertig",
    notDone: "Nicht erledigt",
    toneGood: "Gute Nachrichten",
    toneCaution: "Kopf hoch",
    toneProblem: "Problem",
    sent: "Gesendet",
    answered: "Sie haben danach geantwortet.",
    readOnly: "Antworten Sie im Gespräch mit Bot.",
    sendFailed:
      "Ihre Antwort konnte nicht gesendet werden. Versuchen Sie es erneut.",
    submit: "Antworten senden",
    optional: "Optional",
    select: "Auswählen",
    required: "Füllen Sie dieses Feld aus.",
    tooLong: "Verwenden Sie maximal 2.000 Zeichen.",
    email: "Geben Sie eine gültige E-Mail-Adresse ein.",
    option: "Wählen Sie eine der aufgeführten Optionen.",
    number: "Geben Sie eine Zahl ein.",
    min: "Geben Sie {{min}} oder mehr ein.",
    max: "Geben Sie {{max}} oder weniger ein.",
    reportTitle: "Bot Aktivität",
    reportPeriod: "Letzte {{days}} Tage",
    reportLoading: "Leseaktivität…",
    reportDenied:
      "Nur der Besitzer dieses Computers kann diesen Bericht sehen.",
    reportUnavailable:
      "Für diesen Bericht ist eine Verbindung zu einem Computer erforderlich, der die Aktivitätsaufzeichnung führt.",
    reportEmpty: "In diesem Zeitraum werden keine Bot ausgeführt.",
    reportRow:
      "Läufe: {{started}} · Unbeaufsichtigt: {{unattended}} · Fehlgeschlagen: {{failed}}",
    reportPartial:
      "Die Zählungen umfassen nur die neuesten {{count}} Datensätze.",
    retry: "Erneut versuchen",
  },
  botsRoomTranscript: {
    viewLabel: "Zimmeransicht",
    viewChat: "Koordinator-Chat",
    viewTranscript: "Raumprotokoll",
    title: "Raumprotokoll",
    hint: "Antworten von den Bots in diesem Raum, an einer Stelle. Jeder Bot arbeitet weiterhin in seiner eigenen Konversation und behält nur seinen eigenen Zugriff.",
    loading: "Den Raum lesen…",
    empty:
      "Hier ist noch nichts. Antworten und Übergaben von Bots dieses Raums erscheinen hier.",
    unavailable:
      "Für das Raumprotokoll muss dieser Computer angeschlossen und auf dem neuesten Stand sein.",
    denied: "Nur der Besitzer dieses Computers kann das Raumprotokoll lesen.",
    notFound: "Dieser Raum ist noch nicht auf diesem Computer.",
    loadError: "Das Zimmerprotokoll konnte nicht gelesen werden.",
    retry: "Erneut versuchen",
    refresh: "Aktualisieren",
    older: "Älter anzeigen",
    olderLoading: "Wird geladen …",
    windowNote:
      "Hier werden nur die neuesten Nachrichten von jedem Bot gelesen. Ältere sind in der eigenen Konversation von Bot.",
    membersNote: "Dieser Raum hat mehr Bots als hier gelesen werden.",
    unreadable: "Noch kein Gespräch zum Lesen: {{names}}.",
    youTo: "Sie zu {{bot}}",
    handoff: "{{from}} hat die Arbeit an {{to}} übergeben",
    notice: "Hinweis für {{bot}}",
    shortened:
      "Hier gekürzt. Die vollständige Nachricht befindet sich in der eigenen Konversation von {{bot}}.",
    unknownBot: "Bot",
  },
  botsLiveVoice: {
    deviceOnly:
      "Die Stimme dieses Bots ist nur auf diesem Gerät installiert, sodass der Anruf die Stimme des Computers verwendet.",
    hostDefault:
      "Dieser Computer kann die Stimme dieses Bots nicht live sprechen, daher wird für den Anruf seine Standardstimme verwendet.",
  },
  botsTracking: {
    title: "Seitenverfolgung",
    hint: "Ein Tracking schaut sich eine Webseite nach einem von Ihnen gewählten Zeitplan an und teilt Ihnen in diesem Chat mit, wann Ihre Bedingung erfüllt ist. Es liest nur die Seite. Es läuft nichts, bis Sie es fortsetzen.",
    loading: "Trackings lesen…",
    unavailable:
      "Trackings sind erst verfügbar, wenn dieser Computer angeschlossen und auf dem neuesten Stand ist.",
    denied: "Nur der Besitzer dieses Computers kann Trackings verwalten.",
    loadError: "Trackings konnten nicht gelesen werden.",
    retry: "Erneut versuchen",
    empty:
      "Noch keine Trackings. Fügen Sie eine hinzu, um eine Seite dafür anzusehen Bot.",
    add: "Neues Tracking",
    safety:
      "Nur zum Lesen. Passwörter, Cookies und Token werden niemals gespeichert. Wenn Sie sich für eine Seite anmelden müssen, melden Sie sich selbst an.",
    fieldTitle: "Name",
    fieldUrl: "Seitenadresse",
    fieldUrlHint: "Eine Webadresse, die mit https://. beginnt",
    fieldCondition: "Sag mir wann",
    condPlaceholder: "Wählen Sie eine Bedingung",
    cond_change: "Die Seite ändert sich",
    cond_contains: "Die Seite enthält Text",
    cond_price: "Ein Preis fällt unter einen Betrag",
    fieldContains: "Zu suchender Text",
    fieldPrice: "Preis unten",
    fieldInterval: "Wie oft muss überprüft werden?",
    intervalPlaceholder: "Wählen Sie, wie oft",
    intervalFloor: "Nie öfter als alle 15 Minuten.",
    int_15: "Alle 15 Minuten",
    int_30: "Alle 30 Minuten",
    int_60: "Stündlich",
    int_360: "Alle 6 Stunden",
    int_1440: "Täglich",
    int_10080: "Jede Woche",
    everyMinutes: "Alle {{minutes}} Minuten",
    save: "Tracking erstellen",
    cancel: "Abbrechen",
    working: "Arbeitet …",
    now: "Jetzt prüfen",
    pause: "Pausieren",
    resume: "Fortsetzen",
    remove: "Löschen",
    removeAsk: "Dieses Tracking löschen?",
    removeYes: "Löschen",
    keep: "Halten",
    statePaused: "Pausiert",
    stateActive: "Aktiv",
    stateChecking: "Jetzt prüfen",
    next: "Nächste Prüfung {{when}}",
    never: "Noch nicht geprüft",
    last: "Letzte Überprüfung {{when}}",
    condSummary_change: "Wenn sich die Seite ändert",
    condSummary_contains: "Wenn die Seite „{{text}}“ enthält",
    condSummary_price: "Wenn ein Preis unter {{amount}} liegt",
    out_baseline:
      "Erster Blick gespeichert. Änderungen werden ab hier gemeldet.",
    out_unchanged: "Keine Änderung",
    out_quiet: "Nur kleine Änderungen, nicht gemeldet",
    out_matched: "Bedingung erfüllt",
    out_still_matched: "Noch getroffen, schon berichtet",
    out_not_matched: "Bedingung nicht erfüllt",
    out_needs_sign_in: "Anmeldung nötig",
    out_failed: "Die Seite konnte nicht gelesen werden",
    reason: "Grund: {{reason}}",
    needsSignIn: "Anmeldung nötig",
    needsSignInHint:
      "Für diese Seite müssen Sie sich anmelden. Die Überprüfungen werden gestoppt, bis Sie dies tun. Melden Sie sich im Browser dieses Bot an und wählen Sie dann „Jetzt prüfen“.",
    signIn: "Anmelden",
    signInSent:
      "Der Browser Ihres Bot wartet auf Sie. Melden Sie sich dort an und wählen Sie dann „Jetzt prüfen“.",
    signInNone: "Dieses Bot hat keinen Browserzugriff zum Anmelden.",
    errTitle: "Geben Sie einen Namen ein.",
    errUrl: "Geben Sie eine Webadresse ein, die mit https://. beginnt.",
    errContains: "Geben Sie den zu suchenden Text ein.",
    errPrice: "Geben Sie einen Betrag über Null ein.",
    errInterval: "Wählen Sie aus, wie oft überprüft werden soll.",
    errCondition: "Wählen Sie eine Bedingung.",
    errLimit: "Dieser Bot oder Computer hat sein Tracking-Limit erreicht.",
    errBusy:
      "Das Tracking ist beschäftigt. Versuchen Sie es gleich noch einmal.",
    errFailed: "Das hat nicht funktioniert. Es wurde nichts geändert.",
    errDenied: "Das kann nur der Besitzer dieses Computers.",
    errNotFound: "Dieses Tracking existiert nicht mehr.",
  },
  botCheckpoints: {
    title: "Prüfpunkte für Arbeitsdateien",
    hint: "Schnappschüsse werden zu Beginn einer Bot-Runde gemacht, bevor sie sich ändert. Nur aus Bequemlichkeit, nicht als Sandbox.",
    enable: "Kontrollpunkte speichern",
    enableHint:
      "Standardmäßig deaktiviert. Es wird eine separate Schattenkopie aufbewahrt; Die eigene .git-Datei des Projekts wird nie geschrieben.",
    take: "Speichern Sie jetzt einen Kontrollpunkt",
    saved: "Checkpoint gespeichert",
    unchanged: "Seit dem letzten Kontrollpunkt hat sich nichts geändert",
    empty: "Noch keine Kontrollpunkte",
    show: "Änderungen anzeigen",
    wouldChange: "{{count}} Dateien weichen vom Arbeitsbaum ab",
    truncated: "Es werden nur die ersten 500 Änderungen aufgeführt.",
    confirmRestore:
      "Beim Wiederherstellen werden diese Arbeitsdateien überschrieben. Zuerst wird eine Sicherheitskontrolle durchgeführt.",
    restore: "Wiederherstellen",
    restoreConfirm: "Arbeitsdateien wiederherstellen",
    restored:
      "Arbeitsdateien wiederhergestellt. Es wurde ein Sicherheitskontrollpunkt eingerichtet.",
    cancel: "Abbrechen",
    off: "Kontrollpunkte sind deaktiviert. Schalten Sie einen ein, um sie aufzunehmen.",
    bot: "Bot",
    noBots: "Noch kein Bot mit einem Host-Arbeitsbereich",
    files: "{{files}} Dateien",
    triggerTurnStart: "Aufgenommen zu Beginn der Kurve",
    triggerManual: "Manuell aufgenommen",
    triggerDaily: "Tägliches Exemplar",
    restoring: "Arbeitsdateien werden wiederhergestellt…",
    dailyHint:
      "Während die Kontrollpunkte aktiviert sind, wird auch eine Kopie pro Tag gespeichert. Die letzten 7 Tagesexemplare werden aufbewahrt.",
    triggerBeforeRestore: "Sicherheitskopie vor der Wiederherstellung",
    unavailable: "Kontrollpunkte sind derzeit nicht verfügbar.",
  },
  botCurator: {
    title: "Aufrechterhaltung der Fähigkeiten",
    hint: "Veraltet nach 14 unveränderten Tagen, Archivüberprüfung nach 30. Wird nie gelöscht; Archivierte Fähigkeiten können wiederhergestellt werden.",
    enable: "Überprüfen Sie veraltete Fähigkeiten",
    enableHint:
      "Standardmäßig deaktiviert. Es werden nur vom Agenten erstellte, nicht angeheftete Fertigkeiten berücksichtigt, die in keinem Zeitplan verwendet werden.",
    preview: "Vorschau",
    run: "Archivvorschläge senden",
    empty: "Derzeit sind keine qualifizierten Fähigkeiten verfügbar",
    archiveAfter: "{{days}} Tage unverändert · Archivübersicht",
    staleAfter: "{{days}} Tage unverändert · veraltet",
    pin: "Anheften",
    unpin: "Lösen",
    skipped:
      "{{count}} Fertigkeiten übersprungen (angepinnt, geplant, vom Eigentümer erstellt oder bereits vorgeschlagen).",
    archived: "Archiviert vom Kurator",
    restore: "Wiederherstellung anfordern",
    restoreQueued:
      "Wiederherstellungsvorschlag steht zur Überprüfung durch den Eigentümer in der Warteschlange.",
    proposed:
      "{{count}} Archivvorschläge stehen in der Warteschlange für die Überprüfung durch den Eigentümer.",
    unavailable: "Der Kurator ist derzeit nicht erreichbar.",
  },
  botImport: {
    title: "Importieren Sie ein Bot-Paket",
    hint: "Vorschau erzeugt nichts. Das Erstellen der Bot, das Aktivieren von Zeitplänen, das Installieren von Fähigkeiten und das Gewähren von Verbindungen bleiben bei ihren Besitzern.",
    preview: "Vorschau",
    empty: "Fügen Sie zuerst ein Bot-Paket JSON ein.",
    invalid: "Das ist kein gültiges Bot-Paket.",
    placeholder: "Amble.bot-package/1 einfügen JSON",
    paused: "{{count}} Zeitpläne, alle deaktiviert",
    disabled: "deaktiviert",
    pendingReview: "noch ausstehende Überprüfung",
    connectionNeedsOwner: "Die Verbindung erfordert den Eigentümer",
    excluded:
      "{{count}} Dateien, die nach Anmeldeinformationen aussehen, ausgeschlossen",
    nothingCreated: "Vorschau hat nichts erstellt.",
  },
  agUiSettings: {
    title: "Remote-Agenten",
    hint: "Verbinden Sie einen Bot mit einem Agenten, der woanders läuft und AG-UI spricht. Sie fügen seine Adresse und, falls erforderlich, einen Schlüssel hinzu. Der Schlüssel wird auf diesem Computer gespeichert und nie wieder angezeigt.",
    noTools:
      "Amble bietet einem Remote-Agenten keine eigenen Tools an. Tools, die der Agent selbst ausführt, laufen nebenbei, und jede von ihm angeforderte Genehmigung erscheint als übliche Berechtigungsaufforderung.",
    loading: "Remote-Agenten lesen…",
    unavailable:
      "Remote-Agenten sind erst verfügbar, wenn dieser Computer verbunden und auf dem neuesten Stand ist.",
    denied: "Nur der Besitzer dieses Computers kann Remote-Agenten verwalten.",
    loadError: "Remote-Agenten konnten nicht gelesen werden.",
    retry: "Erneut versuchen",
    empty:
      "Noch keine Remote-Agenten. Fügen Sie eins hinzu, um ein Bot damit zu untermauern.",
    add: "Remote-Agent hinzufügen",
    noHost: "Adresse nicht verwendbar",
    state_untested: "Noch nicht getestet",
    state_available: "Verfügbar",
    state_unavailable: "Nicht verfügbar",
    keySaved: "Schlüssel auf diesem Computer gespeichert",
    noKey: "Kein Schlüssel gespeichert",
    sentIn: "gesendet in {{header}}",
    privateConfirmed:
      "Sie haben bestätigt, dass sich diese Adresse in Ihrem eigenen Netzwerk befindet.",
    testedOk: "Verbindungstest bestanden.",
    disclosure:
      "Dieses Bot läuft auf einem Agenten unter {{host}}. Amble sendet ihm Ihre Konversation, einschließlich der Tool-Ergebnisse. Amble kann nicht sehen oder einschränken, was der Agent selbst tut.",
    thisAddress: "die von Ihnen eingegebene Adresse",
    fieldName: "Name",
    fieldUrl: "Agentenadresse",
    fieldUrlHint:
      "Eine Adresse, die mit https://. beginnt. Ein auf diesem Computer ausgeführter Agent kann http://localhost. verwenden.",
    fieldUrlHintEdit:
      "Gespeichert: {{host}}. Lassen Sie das Feld leer, um es aufzubewahren.",
    fieldFramework: "Framework (optional)",
    fieldKey: "Schlüssel (optional)",
    fieldKeyHint:
      "Auf diesem Computer gespeichert. Es wird nie wieder gezeigt.",
    fieldKeyHintEdit:
      "Lassen Sie das Feld leer, um den gespeicherten Schlüssel zu behalten. Ein neuer Schlüssel ersetzt ihn.",
    fieldHeader: "Header, der den Schlüssel trägt (optional)",
    fieldHeaderHint:
      "Lassen Sie das Feld leer, um es als Autorisierung: Inhaber zu senden.",
    confirmDisclosure:
      "Ich verstehe, dass dieser Agent außerhalb von Amble ist und mein Gespräch empfängt",
    confirmPrivate: "Ich weiß, dass dies in meinem Netzwerk ist",
    privateHint:
      "Adressen in einem Heim- oder Büronetzwerk werden abgelehnt, es sei denn, Sie bestätigen hier genau diesen Host und Port. Sie müssen weiterhin https verwenden. Die Adresse wird jedes Mal erneut überprüft, wenn Amble eine Verbindung herstellt.",
    save: "Sichern",
    cancel: "Abbrechen",
    working: "Arbeitet …",
    test: "Verbindung testen",
    edit: "Bearbeiten",
    remove: "Entfernen",
    removeKey: "Schlüssel entfernen",
    removeAsk: "Diesen Remote-Agenten und seinen Schlüssel entfernen?",
    removeYes: "Entfernen",
    keep: "Halten",
    errName: "Geben Sie einen Namen ein.",
    errUrl: "Geben Sie eine Adresse ein, die mit https://. beginnt.",
    errDisclosure: "Bestätigen Sie, dass dieser Agent Ihr Gespräch empfängt.",
    errHeader:
      "Verwenden Sie einen Kopfnamen, der aus Buchstaben, Ziffern und Bindestrichen besteht.",
    errKey:
      "Der Schlüssel darf nur sichtbare Zeichen ohne Leerzeichen enthalten.",
    code_AGUI_UNAUTHORIZED: "Der Agent lehnte die Schlüsselübergabe ab.",
    code_AGUI_UNREACHABLE: "Der Agent konnte nicht erreicht werden.",
    code_AGUI_TIMEOUT: "Der Agent antwortete nicht rechtzeitig.",
    code_AGUI_PROTOCOL_ERROR:
      "Die Adresse hat geantwortet, jedoch nicht als AG-UI-Agent.",
    code_AGUI_REDIRECT_REFUSED:
      "Die Adresse leitet an eine andere Stelle weiter. Amble folgt keinen Weiterleitungen; Verwenden Sie die endgültige Adresse.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Diese Adresse wird abgelehnt. Es muss sich um https zu einer öffentlichen Adresse oder diesem Computer handeln; Eine Adresse in einem Heim- oder Büronetzwerk benötigt die oben stehende Bestätigung.",
    code_AGUI_ENDPOINT_INVALID: "Das ist keine brauchbare Adresse.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Bestätigen Sie, dass dieser Agent Ihr Gespräch empfängt, und speichern Sie es dann erneut.",
    code_AGUI_CREDENTIAL_MISSING:
      "Der gespeicherte Schlüssel konnte nicht gelesen werden. Geben Sie es erneut ein.",
    code_AGUI_RESPONSE_TOO_LARGE:
      "Der Agent, der mehr als Amble gesendet hat, wird akzeptiert.",
    code_AGUI_CONFIG_INVALID: "Die Einstellungen wurden nicht übernommen.",
    code_unknown: "Etwas ist schief gelaufen. Versuchen Sie es erneut.",
  },
  eventTriggers: {
    title: "Ereignisauslöser",
    hint: "Ein Ereignisauslöser aktiviert diesen Bot, wenn an anderer Stelle etwas passiert: ein Webhook, eine GitHub Pull-Anfrage, ein Linear Problem oder ein Sentry-Fehler. Es läuft nie mit einem Timer. Wenn der Bot für etwas Ihre Zustimmung benötigt, wartet er auf Sie.",
    loading: "Leseereignis löst aus…",
    unavailable:
      "Ereignisauslöser sind erst verfügbar, wenn dieser Computer angeschlossen und auf dem neuesten Stand ist.",
    denied:
      "Nur der Besitzer dieses Computers kann Ereignisauslöser verwalten.",
    loadError: "Ereignisauslöser konnten nicht gelesen werden.",
    retry: "Erneut versuchen",
    empty:
      "Für dieses Bot wird noch kein Ereignis ausgelöst. Wählen Sie „Wenn sich etwas ändert“, um eine hinzuzufügen.",
    listTitle: "Ereignis löst dieses Bot aus",
    add: "Neuer Ereignisauslöser",
    fieldName: "Name",
    fieldNameHint: "Ein paar Worte, zum Beispiel Deploy beendet.",
    fieldInstruction: "Was die Bot tun sollte",
    fieldInstructionHint:
      "Wird dem Bot jedes Mal gesagt, wenn es aufwacht. Die Daten eines Webhooks werden niemals an Bot übergeben. GitHub, Linear und Sentry-Ereignisse fügen eine kurze bereinigte Zusammenfassung hinzu, die als nicht vertrauenswürdig markiert ist.",
    fieldMode: "Wenn es aufwacht",
    modePlaceholder: "Wählen Sie, was passiert",
    mode_ask: "Schauen Sie nur und sagen Sie es mir",
    mode_act:
      "Handeln Sie, aber fragen Sie mich vor allem, was einer Genehmigung bedarf",
    fieldSource: "Woher Ereignisse kommen",
    sourcePlaceholder: "Wählen Sie eine Quelle",
    source_webhook: "Jeder Webhook",
    source_github: "GitHub",
    source_linear: "Linear",
    source_sentry: "Posten",
    fieldSecret: "Unterzeichnungsgeheimnis",
    fieldSecretHint:
      "Das Geheimnis, das Sie mit {{vendor}} eingerichtet haben. Es wird auf diesem Computer gespeichert und nie wieder angezeigt.",
    fieldEvents: "Veranstaltungen",
    fieldEventsHint:
      "Wählen Sie mindestens eine aus. Keines ist für Sie ausgewählt.",
    filtersHint:
      "Optional. Nur Ereignisse, die mit jedem Filter übereinstimmen, wecken Bot.",
    filter_repo: "Repository (Eigentümer/Name)",
    filter_label: "Label",
    filter_project: "Projekt",
    filter_conclusion: "Fazit, zum Beispiel Scheitern",
    fieldExpiry: "Lass es an",
    fieldExpiryRenew: "Erneuern für (optional)",
    expiryPlaceholder: "Wählen Sie, wie lange",
    expiryOne: "1 Tag",
    expiryMany: "{{count}} Tage",
    expiryHint:
      "Ein Auslöser schaltet sich aus, wenn dieser aufgebraucht ist. Sie können es hier erneuern. Die längste beträgt 31 Tage.",
    safety:
      "Adressen und Geheimnisse werden beim Erstellen oder Ersetzen einmalig angezeigt und können nicht zurückgelesen werden. Jeder Wake wird in den Laufverlauf des Bot geschrieben, und ein Wake, den niemand beobachtet, kann nichts für sich selbst genehmigen.",
    save: "Ereignisauslöser speichern",
    saveChanges: "Änderungen sichern",
    cancel: "Abbrechen",
    working: "Arbeitet …",
    stateOn: "Ein",
    statePaused: "Pausiert",
    stateExpired: "Abgelaufen",
    stateReview: "Benötigt Ihre Bewertung",
    stateGone: "Aufgabe entfernt",
    sourceWebhook: "Webhook",
    sourceVendor: "{{vendor}}: {{events}}",
    expiresOn: "Schaltet {{when}} aus",
    expiredOn: "Abgelaufen {{when}}",
    noDeliveries: "Es ist noch nichts angekommen.",
    deliveries: "Eingegangene Lieferungen: {{count}}",
    lastSettled: "Die letzte Lieferung wurde der Bot übergeben.",
    lastAccepted: "Die letzte Lieferung wartet darauf, dass die Bot frei ist.",
    lastUnknown:
      "Die letzte Lieferung konnte nicht bestätigt werden. Überprüfen Sie den Laufverlauf von Bot.",
    lastExpired:
      "Die letzte Lieferung hat zu lange gewartet und ist nicht ausgeführt worden.",
    reviewNote:
      "Die Aufgabe hinter diesem Trigger hat sich außerhalb dieses Editors geändert. Lesen Sie es, wählen Sie dann „Überprüfen“ und verwenden Sie es erneut.",
    goneNote:
      "Die Aufgabe hinter diesem Auslöser ist weg. Löschen Sie den Auslöser.",
    turnOn: "Einschalten",
    pause: "Pausieren",
    edit: "Bearbeiten",
    rotate: "Neue Anmeldeinformationen",
    replaceSecret: "Geheimnis ersetzen",
    review: "Überprüfen und aufbewahren",
    remove: "Löschen",
    removeAsk: "Diesen Ereignisauslöser löschen?",
    removeYes: "Ja, löschen",
    keep: "Halten",
    secretNew: "Neues Geheimnis",
    secretSave: "Geheimnis bewahren",
    issuedTitle: "Speichern Sie dies jetzt. Es wird nur einmal angezeigt.",
    issuedPath: "Lieferweg",
    issuedPathHint:
      "Fügen Sie es zur Adresse der Route hinzu, über die Sie diesen Computer erreichen.",
    issuedToken: "Inhabertoken",
    issuedSigning: "Unterzeichnungsgeheimnis",
    issuedVendorNote:
      "Richten Sie den Absender auf diesen Pfad. Das von Ihnen eingegebene Geheimnis bleibt auf diesem Computer.",
    issuedPaused:
      "Der Auslöser ist pausiert. Schalten Sie es ein, wenn der Sender bereit ist.",
    issuedDone: "Ich habe es gespeichert",
    errName: "Geben Sie ihm einen Namen.",
    errInstruction: "Sagen Sie, was die Bot tun soll.",
    errTooLong: "Der Text ist zu lang.",
    errSecretText:
      "Entfernen Sie Passwörter, Schlüssel und Token aus dem Text. Ein Auslöser braucht sie nie.",
    errMode: "Wählen Sie, was passiert, wenn es aufwacht.",
    errSource: "Wählen Sie aus, woher Ereignisse kommen.",
    errSecret: "Geben Sie das Signaturgeheimnis ein, 8 bis 256 Zeichen.",
    errEvents: "Wählen Sie mindestens eine Veranstaltung aus.",
    errExpiry: "Wählen Sie, wie lange es eingeschaltet bleiben soll.",
    failDenied:
      "Nur der Besitzer dieses Computers kann Ereignisauslöser verwalten.",
    failLimit:
      "Dieser Computer hat sein Limit für Ereignisauslöser oder Zeitpläne erreicht.",
    failReview:
      "Die Aufgabe wurde außerhalb dieses Editors geändert. Wählen Sie „Überprüfen und behalten“, bevor Sie es aktivieren.",
    failExpired:
      "Dieser Auslöser ist abgelaufen. Bearbeiten Sie es und wählen Sie zunächst eine neue Länge.",
    failNotFound: "Dieser Ereignisauslöser existiert nicht mehr.",
    failInvalid: "Der Computer konnte diese Einstellungen nicht akzeptieren.",
    failFailed: "Etwas ist schief gelaufen. Code: {{code}}",
  },
  botsPresets: {
    title: "Fügen Sie eine App aus einer Voreinstellung hinzu",
    hint: "Eine Voreinstellung füllt die Adresse des eigenen Servers einer App für Sie aus. Es wird nichts gespeichert, angemeldet oder aktiviert, bis Sie es überprüfen und auf Speichern klicken.",
    search: "Suchvoreinstellungen",
    empty: "Keine Voreinstellungen entsprechen Ihrer Suche.",
    state_offline:
      "Voreinstellungen sind erst verfügbar, wenn dieser Computer angeschlossen ist.",
    state_olderHost:
      "Aktualisieren Sie die Amble-App auf diesem Computer, um Apps aus Voreinstellungen hinzuzufügen.",
    state_denied: "Nur der Besitzer dieses Computers kann Apps hinzufügen.",
    state_loading: "Lesen Sie Ihre gespeicherten Server ...",
    state_error: "Ihre gespeicherten Server konnten nicht gelesen werden.",
    retry: "Erneut versuchen",
    available: "Verfügbar",
    unavailable: "Nicht verfügbar",
    added:
      "Hinzugefügt als {{server}}. Hinzugefügt beweist nicht, dass die Anmeldung funktioniert.",
    server: "Server: {{host}}",
    auth_oauth: "Sie melden sich mit Ihrem {{name}}-Konto an.",
    "auth_bearer-token":
      "Benötigt ein Zugriffstoken, das Sie in {{name}} erstellen.",
    "auth_api-key":
      "Benötigt einen API-Schlüssel, den Sie von {{name}} erhalten.",
    auth_none: "Keine Anmeldung erforderlich.",
    "auth_optional-key":
      "Funktioniert ohne Anmeldung, mit den Limits des Anbieters. Für höhere Grenzwerte fügen Sie den Schlüssel API in das Blatt ein.",
    reads: "Kann lesen: {{list}}.",
    writes: "Kann sich ändern: {{list}}.",
    writesOff:
      "Änderungen bleiben deaktiviert, bis Sie sie aktivieren, und bei jeder Änderung wird zuerst nachgefragt.",
    readOnly: "Nur lesen. Diese Voreinstellung bietet keine Änderungsaktionen.",
    add: "Hinzufügen",
    addLabel: "Fügen Sie {{name}} aus einer Voreinstellung hinzu",
    cap_search: "Suchen",
    cap_readWeb: "öffentliche Webseiten",
    cap_readPages: "Seiten und Datenbanken",
    cap_readRepositories: "Repositories",
    cap_readIssues: "Themen und Projekte",
    cap_changePages: "Seiten erstellen und bearbeiten",
  },
  connectors: {
    title: "App-Verbindungen",
    hint: "Verbinden Sie den eigenen Server einer App mit den Agenten auf diesem Computer. Melden Sie sich an oder fügen Sie einen Schlüssel hinzu. Jedes Tool fragt zuerst nach und Änderungsaktionen bleiben deaktiviert, bis Sie sie zulassen.",
    search: "Apps suchen",
    empty: "Keine Apps entsprechen Ihrer Suche.",
    offline:
      "App-Verbindungen sind erst verfügbar, wenn dieser Computer verbunden ist.",
    olderHost:
      "Aktualisieren Sie die Amble-App auf diesem Computer, um Apps aus dieser Liste zu verbinden.",
    denied: "Nur der Besitzer dieses Computers kann Apps verbinden.",
    loading: "Den App-Katalog lesen…",
    loadError: "Der App-Katalog konnte nicht gelesen werden. ({{code}})",
    retry: "Erneut versuchen",
    refresh: "Aktualisieren",
    preview:
      "{{name}} befindet sich in der Vorschau des Anbieters. Der Server kann sich ändern oder nicht mehr funktionieren.",
    appRegistration:
      "{{name}} erfordert eine App, die Sie beim Anbieter registrieren müssen, bevor die Anmeldung funktionieren kann.",
    keyAt: "Erstellen Sie einen Schlüssel bei {{host}}.",
    oauthOn:
      "Sie haben die Anmeldung in einem Browser am {{computer}} abgeschlossen.",
    endpoint: "Server: {{host}}",
    "state_not-connected": "Nicht verbunden",
    state_pending: "Warten auf die Anmeldung",
    state_connected: "Verbunden",
    state_unverified: "Verbunden, nicht getestet",
    "state_needs-sign-in": "Anmeldung nötig",
    state_failed: "fehlgeschlagen",
    connect: "Verbinden",
    connectOAuth: "Anmelden mit {{name}}",
    keyLabel: "{{name}}-Taste",
    keyHint:
      "Der Schlüssel wird auf diesem Computer gespeichert und nie wieder angezeigt.",
    clientId: "OAuth-Client-ID",
    clientSecret: "OAuth-Client-Geheimnis",
    test: "Prüfen",
    refreshSignIn: "Anmeldung aktualisieren",
    disconnect: "Trennen",
    remove: "Entfernen",
    removeConfirmTitle: "{{name}} entfernen?",
    removeConfirmBody:
      "Dadurch wird der gespeicherte Schlüssel oder Token gelöscht und der in diesem Bildschirm hinzugefügte Server entfernt. Ein Server, den Sie manuell registriert haben, bleibt erhalten.",
    actionDone: "{{name}}: {{state}}",
    errorWithCode: "Es ist ein Fehler aufgetreten ({{code}}).",
    testUnsupported:
      "Für diese App gibt es keine dokumentierte Testadresse. Ein gespeicherter Schlüssel wird nicht verifiziert.",
    testFailed: "Der Test war nicht erfolgreich.",
    openAccount: "Konto und freigegebene Links",
    openAgentTools: "Agenten-Tools",
    showAll: "Alle anzeigen {{count}}",
    docs: "Einrichtungsanleitung des Anbieters",
    appCommandTag: "App",
    appCommandHint: "<was zu tun ist>",
    appCommandReady: "Verwenden Sie in diesem Chat {{name}}.",
    appCommandReload: "Laden Sie diesen Agenten neu, um {{name}} zu verwenden.",
    appCommandNotRunning: "Starten Sie diesen Chat, um {{name}} zu verwenden",
    appCommandReloadError:
      "Dieser Chat begann, bevor {{name}} verbunden wurde. Laden Sie den Agenten über sein Registerkartenmenü neu und senden Sie ihn erneut. Ihre Nachricht wird gespeichert. ({{code}})",
    appCommandNotRunningError:
      "Dieser Chat läuft nicht, daher kann Amble nicht sagen, ob er {{name}} hat. Senden Sie eine beliebige Nachricht, um es zu starten, und verwenden Sie dann erneut /{{command}}. Ihre Nachricht wird gespeichert. ({{code}})",
    toolsHeading: "Tools",
    toolsListOnly:
      "Was der Server von {{name}} Agenten bietet. Diese Liste führt nichts aus und ändert keine Genehmigungen.",
    toolsSearch: "Suchwerkzeuge",
    toolsSearchClear: "Übersichtliche Werkzeugsuche",
    toolsLoading: "Lesen der Tools von {{name}}…",
    toolsEmpty: "Der Server von {{name}} meldet keine Tools.",
    toolsNoMatch: "Zu Ihrer Suche passen keine Tools.",
    toolsPartial:
      "Es werden {{count}} Werkzeuge angezeigt. Der Server hat mehr oder einige konnten nicht angezeigt werden.",
    toolsOffline:
      "Die Werkzeugliste ist verfügbar, wenn {{computer}} verbunden ist.",
    toolsOlderHost:
      "Aktualisieren Sie Amble auf {{computer}}, um die Tools dieser App anzuzeigen.",
    toolsError: "Die Tools konnten nicht aufgelistet werden. ({{code}})",
    modeOauth: "Anmelden",
    modeKey: "Benutzen Sie einen Schlüssel",
    modeLabel: "So verbinden Sie sich",
    waitingHint:
      "Beenden Sie die Anmeldung im Browser am {{computer}}. Diese Seite aktualisiert sich von selbst.",
    reconnectOauth:
      "Ihre Anmeldung bei {{name}} wurde beendet oder ist fehlgeschlagen. Melden Sie sich erneut an, um es weiterhin zu verwenden.",
    reconnectKey:
      "{{name}} hat den gespeicherten Schlüssel nicht akzeptiert. Ersetzen Sie es, um diese App weiterhin zu verwenden.",
    connectedHint:
      "Verbunden. Agenten auf {{computer}} können {{name}} verwenden, und Amble fragt vor jeder Aktion.",
    checkSignIn: "Überprüfen Sie die Anmeldung",
    signInAgain: "Erneut anmelden",
    replaceKey: "Schlüssel ersetzen",
    testConnection: "Verbindung testen",
    startOver: "Neu anfangen",
    cancelSignIn: "Anmeldung abbrechen",
    moreActions: "Weitere Aktionen",
    disconnectConfirmTitle: "{{name}} trennen?",
    disconnectConfirmBody:
      "Dadurch wird der gespeicherte Schlüssel oder die Anmeldung auf diesem Computer gelöscht. Agenten können {{name}} erst verwenden, wenn Sie erneut eine Verbindung herstellen.",
    stepVendorTitle: "Prüfen Sie, was der Anbieter benötigt",
    stepClientTitle: "Erstellen Sie einen OAuth-Client",
    stepClientGoogle:
      "Erstellen Sie in der Google Cloud Console einen OAuth-Client vom Typ Desktop-App. Amble meldet sich über eine lokale Adresse an, sodass ein Webanwendungsclient nicht funktioniert.",
    stepClientGeneric:
      "Registrieren Sie eine OAuth-App beim Anbieter. Wählen Sie einen Desktop- oder lokalen Adresstyp aus, wenn Sie dazu aufgefordert werden, und lassen Sie die Weiterleitungsadresse unten zu.",
    redirectLabel: "Umleitungsadresse",
    redirectNote:
      "Amble wählt bei der Anmeldung einen freien lokalen Port aus. Anbieter, die lokale Adressen akzeptieren, ignorieren den Port.",
    copy: "Kopieren",
    copied: "Kopiert",
    stepCredentialsTitle: "Fügen Sie die Client-ID ein",
    clientSecretHint:
      "Fügen Sie das Geheimnis nur hinzu, wenn der Anbieter eines ausgegeben hat.",
    stepSignInTitle: "Anmelden",
    stepKeyCreateTitle: "Erstellen Sie einen Schlüssel",
    stepKeyPasteTitle: "Fügen Sie den Schlüssel ein",
    openConsole: "Öffnen Sie {{host}}",
    permissionsHeading: "Was Agenten tun können",
    permissionsAsk:
      "Amble fragt vor jeder Aktion. Aktionen, die Dinge ändern, bleiben deaktiviert, bis Sie sie zulassen.",
    perm_read: "Lesen und suchen",
    perm_write: "Kreieren und verändern",
    perm_delete: "Löschen",
    perm_send: "Schicken Sie für Sie",
    perm_share: "Mit anderen teilen",
    perm_pay: "Geld bewegen",
    perm_credential_change: "Anmeldeinformationen ändern",
    perm_miscellaneous: "Andere Aktionen",
    detailsShow: "Details anzeigen",
    detailsHide: "Details ausblenden",
    scopesHeading: "Zugriff wird bei der Anmeldung angefordert",
    scopeOther: "Anderer Zugriff: {{scope}}",
    scope_gmail_readonly: "Lesen Sie Ihre Mail",
    scope_gmail_compose: "Erstellen Sie Entwürfe und versenden Sie E-Mails",
    scope_gmail_modify: "Etiketten ändern und Post verschieben",
    scope_drive_readonly: "Sehen Sie sich Ihre Drive-Dateien an",
    scope_drive_file: "Dateien, die diese App erstellt oder öffnet",
    scope_calendar_calendarlist_readonly:
      "Sehen Sie sich Ihre Kalenderliste an",
    scope_calendar_events_freebusy:
      "Sehen Sie, wann Sie frei oder beschäftigt sind",
    scope_calendar_events_readonly: "Lesen Sie Ihre Ereignisse",
    scope_calendar_events: "Ereignisse erstellen und ändern",
    cardConnect: "Verbinden",
    popular: "Beliebt",
    stepClientGoogleFixed:
      "Erstellen Sie in der Google Cloud Console einen OAuth-Client vom Typ Webanwendung oder Desktop-App. Fügen Sie für eine Webanwendung die Adresse unten als autorisierte Weiterleitung hinzu URI.",
    redirectFixedNote:
      "Registrieren Sie diese genaue Adresse beim Anbieter. Der Port muss bei der Anmeldung auf {{computer}} frei sein.",
    callbackPortLabel: "Fester Rücklaufanschluss (optional)",
    callbackPortHint:
      "Lassen Sie es leer und Amble wählt einen freien Port aus. Legen Sie eine fest, wenn der Anbieter eine genaue Rücksendeadresse benötigt.",
    callbackPortInvalid: "Verwenden Sie eine ganze Zahl von 1024 bis 65535.",
    keptClient:
      "Verwenden Sie den Client {{clientId}}, den Sie zuvor eingegeben haben.",
    useDifferentClient: "Verwenden Sie einen anderen Client",
    errors_MCP_OAUTH_PORT_BUSY:
      "Dieser Rücklaufanschluss wird bereits verwendet. Schließen Sie, was ihn verwendet, oder wählen Sie einen anderen Port und aktualisieren Sie die Adresse beim Anbieter.",
    errors_MCP_OAUTH_PORT_INVALID:
      "Der Rückgabeport muss eine ganze Zahl zwischen 1024 und 65535 sein.",
  },
  botsLearning: {
    switch: "Lernen Sie aus meinen Chats",
    hint: "Standardmäßig deaktiviert. Wenn diese Option aktiviert ist, läuft ein separates Lerngespräch nach dem unten stehenden Zeitplan und schlägt Ihnen Erinnerungen und Fähigkeiten vor, die Sie unter „Überprüftes Lernen“ überprüfen können. Es genehmigt nie selbst etwas.",
    needsSetup:
      "Um dies zu aktivieren, wählen Sie unten ein Lerngespräch und einen Zeitplan aus und speichern Sie dann die Einrichtung.",
    confirmTitle: "Aus meinen Chats lernen?",
    confirmMessage:
      "Ein separates Lerngespräch liest nach seinem Zeitplan die Forschungsnotizen, die Sie hierfür archiviert haben Bot und schlägt Erinnerungen und Fähigkeiten vor. Sie genehmigen oder lehnen jedes einzelne ab. Ohne Ihre Zustimmung ändert sich nichts.",
    confirmOn: "Einschalten",
    failed:
      "Der Lernplan konnte nicht geändert werden. Es wurde nichts geändert.",
  },
  botsTeach: {
    title: "Lehren Sie dies Bot",
    hint: "Beschreiben Sie eine Aufgabe oder fügen Sie die Schritte ein, die Sie unternommen haben. Das Bot wandelt es in Vorschläge um, die Sie unten überprüfen. Es ändert sich nichts, bis Sie eines genehmigen, und das Bot kann sein eigenes nicht genehmigen.",
    modeDescribe: "Beschreiben Sie es",
    modeSteps: "Füge meine Schritte ein",
    wantLabel: "Was soll daraus werden?",
    wantAny: "Lassen Sie die Bot entscheiden",
    wantFact: "Eine Tatsache",
    wantSkill: "Eine Fähigkeit",
    wantInstruction: "Eine Anweisung",
    titleLabel: "Name (optional)",
    textLabel: "Was soll es lernen?",
    stepsLabel: "Die Schritte, die Sie unternommen haben",
    counter: "{{count}} von {{max}} Zeichen",
    secret:
      "Es sieht so aus, als ob es ein Passwort, einen Schlüssel oder einen Token enthält. Entfernen Sie es und sagen Sie, wo Bot Sie stattdessen danach fragen soll. (BOT_TEACH_SECRET)",
    tooLong:
      "Beschränken Sie die Lehre auf {{max}} Zeichen. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Beschränken Sie den Namen auf {{max}} Zeichen. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Erlauben Sie Forschungsaufzeichnungen unter „Zugriff und Berechtigungen vor dem Unterrichten“.",
    needLearning:
      "Lassen Sie überprüfte Lernvorschläge vor dem Unterrichten unter „Zugriff und Berechtigungen“ zu.",
    needEnrollment:
      "Dieses Gespräch ist nicht für das Lernen angemeldet. Lehren Sie aus einem neuen, leeren Gespräch, wobei das Lernen erlaubt ist.",
    needMemory:
      "Explizite Fachspeicher sind deaktiviert, sodass Sie Fakten überprüfen, aber erst speichern können, wenn Sie dies zulassen.",
    limits: "Höchstens {{count}} Vorschläge stammen aus einer Lehre.",
    prepare: "Unterrichtsanfrage vorbereiten",
    prepared:
      "Unterrichtsanfrage im nicht gesendeten Amble Komponisten vorbereitet. Überprüfen Sie es und senden Sie es dorthin. Vorschläge werden unten unter „Überprüftes Lernen“ angezeigt und es ändert sich nichts, bis Sie einen genehmigen.",
    failed:
      "Die Unterrichtsanfrage konnte nicht vorbereitet werden. Dein Text ist noch da. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Zeichnen Sie meine Schritte auf",
    recHint:
      "Zeichnet auf, was Sie auf dieser Registerkarte anklicken und eingeben, bis Sie aufhören. Passwörter, Kartennummern, Token und andere sensible Felder werden niemals aufgezeichnet. Es wird nichts gesendet oder gelernt, bis Sie die Schritte unter „Teach this“ Bot überprüfen und sie selbst senden. Im Überprüfungstext wird das, was Sie eingeben oder auswählen, nur als Platzhalter angezeigt, der nach dem Feld benannt ist, niemals als Wert.",
    recIndicator: "Aufnahme",
    recCount: "Bisher {{count}} Schritte",
    recStop: "Stoppen Sie die Aufnahme",
    recFailed:
      "Das hat nicht funktioniert. Es wurde nichts aufgezeichnet. ({{code}})",
    recDone:
      "{{count}} Schritte aufgezeichnet. Öffnen Sie „Teach this Bot“ (Registerkarte „Wissen“, „Lernen“), um sie zu überprüfen und an Ihr Bot zu senden.",
    recDoneCut:
      "{{count}} Schritte aufgezeichnet. Die Aufnahme wurde am Limit gekürzt. Öffnen Sie „Teach this Bot“ (Registerkarte „Wissen“, „Lernen“), um es zu überprüfen.",
    recDiscard: "Aufnahme verwerfen",
    recReady:
      "Sie haben {{count}} Schritte im Browser von Bot aufgezeichnet. Überprüfen und bearbeiten Sie sie und bereiten Sie dann die Anfrage vor.",
    recUse: "Benutze meine aufgezeichneten Schritte",
    recUsed:
      "Aufgezeichnete Schritte hinzugefügt. Überprüfen Sie diese, bevor Sie die Anfrage vorbereiten. Der darin enthaltene Seitentext ist nicht vertrauenswürdig und wurde nicht ausgeführt.",
  },
  agentBrowserPreview: {
    title: "Nutzt den Browser",
    open: "Tab öffnen",
    enlarge: "Vorschau vergrößern",
    shrink: "Vorschau verkleinern",
    hide: "Browservorschau ausblenden",
    secret: "Ausgeblendet, während ein Passwortfeld fokussiert ist",
    noPicture: "Kein Bild von diesem Browser",
  },
  browserAgentAccess: {
    label: "Nur Agenten, die ich erlaube, können den Browser verwenden",
    hintAll:
      "Jeder Agent kann den Browser Amble verwenden, während die Browser-Tools aktiviert sind.",
    hintListed:
      "Nur die unten aufgeführten Agenten und Arbeitsbereiche können den Browser Amble verwenden.",
    listLabel: "Zulässige Agenten und Arbeitsbereiche",
    listHelp:
      "Eine pro Zeile, als agent:ID oder workspace:ID. Ein Agent, den ein anderer Agent erstellt, ist nicht zulässig, es sei denn, er oder sein Arbeitsbereich sind aufgeführt.",
    placeholder: "Arbeitsbereich:meine-Arbeitsbereich-ID",
    confirmTitle: "Lassen Sie jeden Agenten den Browser verwenden?",
    confirmMessage:
      "Jeder Agent auf diesem Computer kann den Browser Amble verwenden, einschließlich Agenten, die andere Agenten erstellen.",
    confirmAction: "Alle Agenten zulassen",
    invalid:
      "Konnte nicht lesen: {{lines}}. Verwenden Sie agent:ID oder workspace:ID.",
    status: {
      loading: "Wird geladen …",
      saved: "Gespeichert.",
      failed: "Der Host konnte nicht erreicht werden.",
    },
  },
  botsKnowledge: {
    researchSourcesNote:
      "Quellen werden vom Agenten angegeben. Behandeln Sie sie als Referenzdaten und nicht als unabhängig überprüften Beweis.",
    researchStartTitle: "Starten Sie eine Forschungsaufgabe",
    researchStartHint:
      "Eine Frage stellen. Sie können bis zu drei Themenabfragen und bis zu fünf öffentliche Quellen URLs hinzufügen. Amble bereitet die Anfrage in Ihrem nicht gesendeten Chat vor; Sie überprüfen und senden es.",
    researchSavedTitle: "Gespeicherte Recherche",
    researchEmpty:
      "Noch keine gespeicherte Recherche. Starten Sie oben eine Aufgabe. Die Recherche zu den Aufzeichnungen eines Agenten erscheint hier.",
    researchShowDetails: "Details anzeigen",
    researchHideDetails: "Details ausblenden",
    researchSourceCount: "Quellen: {{count}}",
    researchSourcesHeading: "Quellen (vom Agenten gemeldete Referenzdaten)",
    outcomeComplete: "Vollständig",
    outcomePartial: "Teilweise",
    outcomeFailed: "fehlgeschlagen",
    outcomeCancelled: "Abgebrochen",
    stateLoading: "Datensätze werden geladen…",
    stateDeniedHeadline:
      "Der Zugriff auf diese Aufzeichnungen wurde verweigert",
    stateDeniedNext:
      "Überprüfen Sie, ob diese Konversation noch Bots Zugriff auf ihre Space hat, und aktualisieren Sie sie dann.",
    stateUnavailableHeadline: "Datensätze sind nicht verfügbar",
    stateUnavailableNext:
      "Dieser Computer hat nicht geantwortet. Überprüfen Sie, ob es online ist und ausgeführt wird Amble, und aktualisieren Sie es dann.",
    stateStaleHeadline: "Zeigt Aufzeichnungen von früher",
    stateStaleNext:
      "Die letzte Aktualisierung ist fehlgeschlagen. Das, was Sie sehen, ist möglicherweise veraltet. Aktualisieren Sie, um es erneut zu versuchen.",
    stateFailedHeadline: "Datensätze konnten nicht geladen werden",
    stateFailedNext:
      "Es wurde nichts geändert. Aktualisieren Sie, um es erneut zu versuchen.",
    memoryOffTitle: "Der Speicher ist ausgeschaltet",
    memoryOffDetail:
      "Der Speicher ist standardmäßig deaktiviert. Solange es deaktiviert ist, wird beim Start neuer Sitzungen nichts gespeichert oder angewendet. Wenn Sie es einschalten, können Sie Erinnerungen hinzufügen. Sie genehmigen immer noch jeden einzelnen.",
    memoryOnTitle: "Der Speicher ist aktiviert",
    memoryOnDetail:
      "Gespeicherte Erinnerungen werden zu Beginn neuer Sitzungen angewendet. Sie können den Speicher unter Zugriff und Berechtigungen deaktivieren.",
    memoryTurnOn: "Speicher einschalten",
    memoryWhat:
      "Eine Erinnerung ist eine ständige Tatsache, die zu Beginn neuer Sitzungen angewendet wird. Es wird hierfür auf diesem Computer gespeichert Bot. Durch das Entfernen können vergangene Konversationen nicht rückgängig gemacht werden.",
    memoryEmpty:
      "Noch keine Erinnerungen. Eine Erinnerung ist eine ständige Tatsache, die zu Beginn neuer Sitzungen angewendet wird. Sie genehmigen jeden einzelnen; Agenten können nur Vorschläge machen.",
    memoryLoading: "Erinnerungen werden geladen…",
    memoryNoMatch: "Keine Erinnerungen stimmen überein.",
    memorySearch: "Erinnerungen suchen",
    memoryAddTitle: "Fügen Sie eine Erinnerung hinzu",
    memoryEditTitle: "Speicher bearbeiten",
    memoryEditHint:
      "Sie bearbeiten Revision {{revision}}. Beim ersten Speichern wird sichergestellt, dass seit dem Öffnen niemand Änderungen vorgenommen hat.",
    memoryAdd: "Speicher hinzufügen",
    memorySaveChanges: "Änderungen sichern",
    memoryCancelEdit: "Bearbeitung abbrechen",
    memoryEdit: "Bearbeiten",
    memoryRemove: "Entfernen",
    memoryAdded: "Speicher hinzugefügt.",
    memorySaved: "Speicher gespeichert.",
    memorySavedTitle: "Gespeicherte Erinnerungen ({{count}})",
    memoryScope: "Geltungsbereich: {{bot}}, auf diesem Computer",
    removeConfirmTitle: "Speicher entfernen?",
    removeConfirmMessage:
      "Dadurch wird der zukünftige Rückruf für dieses Bot gestoppt. Zuvor gesendete Anfragen bleiben in ihren Konversationen erhalten.",
    conflictTitle: "Diese Erinnerung hat sich während der Bearbeitung geändert",
    conflictChecking: "Überprüfen Sie, was jetzt gespeichert ist ...",
    conflictBody:
      "Eine weitere Änderung wurde zuerst gespeichert und ist nun Revision {{revision}}. Ihr Text befindet sich immer noch in der untenstehenden Form und es wurde nichts überschrieben.",
    conflictGone:
      "Dieser Speicher wurde vor dem Speichern entfernt. Ihr Text befindet sich immer noch in der untenstehenden Form und es ist nichts verloren gegangen.",
    conflictSavedNow: "Jetzt gespeichert:",
    conflictKeepMine: "Behalte meinen Text",
    conflictKeepNotice:
      "Ihr Text bleibt erhalten und baut nun auf der neuesten Version auf. Überprüfen Sie es und wählen Sie dann „Änderungen speichern“.",
    conflictSaveAsNew: "Speichern Sie meine als neue Erinnerung",
    conflictSaveAsNewNotice:
      "Ihr Text bleibt als neuer Speicherentwurf erhalten. Wählen Sie Speicher hinzufügen, um es zu speichern.",
    conflictDismiss: "Schließen",
    conflictRemoveTitle:
      "Dieser Speicher hat sich geändert, bevor er entfernt wurde",
    conflictRemoveBody:
      "Es ist jetzt Revision {{revision}} und wurde daher nicht entfernt. Überprüfen Sie die aktuelle Version und entfernen Sie sie dann erneut, wenn Sie dies dennoch möchten.",
    conflictRemoveGone:
      "Dieser Speicher wurde bereits entfernt. Es gibt nichts mehr zu tun.",
    conflictReview: "Überprüfen Sie gespeicherte Erinnerungen",
    learningLoading: "Lernstatus wird geladen…",
    learningUnavailableHeadline: "Lernstatus nicht verfügbar",
    learningUnavailableDetail:
      "Die Aufzeichnungen dieser Konversation konnten nicht geladen werden. Aktualisieren Sie, um es erneut zu versuchen.",
    learningHostHeadline: "Auf diesem Computer ist kein Lernen möglich",
    learningHostDetail:
      "Dieser Computer konnte nicht bestätigen, dass eine Konversation neu ist, daher kann er Konversationen nicht für das Lernen registrieren. Aktualisieren Sie Amble auf diesem Computer oder verbinden Sie ihn erneut und starten Sie dann ein neues Lerngespräch.",
    learningOffHeadline: "Lernen ist aus",
    learningOffEnrolledDetail:
      "Erlauben Sie überprüften Lernvorschlägen unter „Zugriff und Berechtigungen“ die Verwendung.",
    learningOffLateDetail:
      "Dieses Gespräch begann ohne etwas zu lernen und die Anmeldung kann später nicht mehr geändert werden. Starten Sie ein neues Lerngespräch, um Beweise zu sammeln und Vorschläge zu erhalten.",
    learningNotEnrolledHeadline: "Nicht eingeschrieben",
    learningNotEnrolledDetail:
      "Diese Konversation wurde zu Beginn nicht registriert und die Registrierung kann später nicht mehr geändert werden. Starten Sie ein neues Lerngespräch, um Beweise zu sammeln und Vorschläge zu erhalten.",
    learningEnrolledHeadline: "Eingeschrieben",
    learningEvidence: "Beweise erfasst",
    learningNoEvidence: "Noch keine Beweise",
    learningWaiting: "Warten auf Ihre Bewertung: {{count}}",
    learningNoneWaiting: "Keine Vorschläge warten",
    startLearning: "Starten Sie ein neues Lerngespräch",
    startLearningHint:
      "Öffnet eine leere Konversation mit diesem Bot mit eingeschaltetem Lernen. Es wird nichts gesendet und diese Konversation bleibt unverändert.",
    startLearningOpened:
      "Ein neues leeres Gespräch ist fertig. Senden Sie Ihre erste Nachricht dorthin, um mit dem Lernen zu beginnen.",
    startLearningPolicyOff:
      "Das Lernen ist hierfür unterbrochen Bot. Aktivieren Sie „Überprüfte Lernvorschläge“ in den Einstellungen von Bot und versuchen Sie es dann erneut.",
    startLearningFailed: "Es konnte keine neue Konversation geöffnet werden.",
    proposalsWaitingTitle: "Warten auf Ihre Bewertung",
    proposalsHistoryTitle: "Geschichte",
    proposalsEmpty:
      "Noch keine Lernvorschläge. Vorschläge, die ein Makler macht, warten hier auf Ihre Bewertung.",
    proposalApprove: "Freigeben",
    proposalReject: "Ablehnen",
    decisionPending: "wartet",
    decisionApproved: "Genehmigt",
    decisionRejected: "Abgelehnt",
    kindMemory: "Gedächtnis",
    kindSkill: "Fertigkeitsentwurf",
    approveMemoryConsequence:
      "Durch die Genehmigung wird genau dieser Text als Speicher auf diesem Computer gespeichert. Eine Ablehnung rettet nichts.",
    approveSkillConsequence:
      "Durch die Genehmigung wird nur dieser Entwurf akzeptiert. Wenn Sie es anwenden, wird der Skill-Reviewer geöffnet. Eine Ablehnung rettet nichts.",
  },
  botsSettings: {
    title: "Bots",
    scope: "Diese Einstellungen gelten für Bot Gespräche am {{host}}",
    activity: "Alle Bots auf diesem Computer",
    connections: "Verbindungen",
    botConnections: "Bot Verbindungen",
    modeOff: "Niemals",
    modeAsk: "Fragen Sie jedes Mal",
    modeAllowed: "Immer erlauben",
    hostOffHint: "Bots kann keine Verbindungen über Bot-Tools verwenden",
    hostAskHint:
      "Jede Nutzung wartet auf Ihre Genehmigung, auch die, die Sie zuvor genehmigt haben",
    hostAllowedHint:
      "Jedes Bot verwendet nur das, was Sie dafür aktiviert haben. Sensible Aktionen fragen immer noch",
    scopeNote:
      "Deckt die Nutzung von Verbindungen Bots über die Bot Tools von Amble ab, einschließlich neuer Bot Chats, Überwachungen und verknüpfter Slack Threads. Ein Bot-Chat kann im Berechtigungsmodus dieses Chats auch die eigenen Tools seiner Agentensoftware verwenden. Daran ändern diese Einstellungen nichts.",
    available: "Verfügbar für Bots",
    blocked: "Niemals, für jeden Bot",
    unsupported: "Bots kann diese Art der Verbindung noch nicht nutzen",
    noConnections: "Keine Verbindungen auf diesem Computer",
    manageConnections: "Verbindungen verwalten",
    open: "Öffnen",
    computer: "Computer",
    browser: "Browserzugriff",
    browserOn:
      "Für jeden Agenten aktiviert. Bots nur im integrierten Browser von Amble durchsuchen",
    browserOff: "Aus für jeden Agenten",
    eachBot: "Jeder Bot",
    noBots: "Noch kein Bots.",
    openBots: "Öffnen Sie Bots",
    unnamed: "Neu Bot",
    unknownBot: "Bot auf diesem Computer gespeichert",
    summary: "Verbindungen: {{mode}}. Eingeschaltet: {{count}}",
    botOffHint: "Dieses Bot kann keine Verbindungen über Bot-Tools verwenden",
    botAskHint: "Jede Nutzung durch diesen Bot bedarf Ihrer Zustimmung",
    botAllowedHint:
      "Dieses Bot verwendet das, was Sie dafür aktiviert haben. Sensible Aktionen fragen immer noch",
    computerOff:
      "Dieser Computer ist auf „Nie“ eingestellt, daher kann dieser Bot sie nicht verwenden",
    computerAsk:
      "Dieser Computer fragt jedes Mal, was auch immer dieser Bot zulässt",
    botServerOn: "Hierfür Bot",
    botServerOff: "Aus für dieses Bot",
    botServerNotSetUp:
      "Nicht dafür eingerichtet Bot. Fügen Sie es über die Seite „Verbindungen“ von Bot hinzu",
    openBotSettings: "Öffnen Sie die Bot-Einstellungen",
    openBotSettingsHint: "Computerregeln, Zeitpläne, Spaces, Speicher und mehr",
    defaults: "Standardeinstellungen auf diesem Gerät",
    newChats: "Neue Chats von diesem Gerät",
    loading: "Wird geladen …",
    saving: "Wird gespeichert …",
    offline:
      "Stellen Sie eine Verbindung zu diesem Computer her, um dessen Bot-Einstellungen zu ändern",
    update:
      "Aktualisieren Sie Amble auf diesem Computer, um hier Bot Verbindungen einzurichten",
    failed:
      "Bot Verbindungseinstellungen konnten nicht gelesen werden ({{code}})",
    retry: "Erneut versuchen",
    conflict:
      "Diese Einstellungen wurden an anderer Stelle geändert. Überprüfen Sie sie und versuchen Sie es erneut ({{code}})",
    saveFailed:
      "Konnte nicht gespeichert werden. Die aktuellen Einstellungen des Computers werden angezeigt ({{code}})",
  },
  idleChatUnload: {
    title: "Entladen Sie inaktive Chats",
    hint: "Geben Sie Speicherplatz auf diesem Computer frei, indem Sie die Agent-Software von Idle Chats schließen. Gespeicherte Chats werden bei Ihrer nächsten Nachricht fortgesetzt.",
    off: "Aus",
    minutes: "{{count}} min",
    unloaded: "Chat aus dem Speicher entladen.",
    retained:
      "Nicht entladen. Der Chat ist beschäftigt, wartet auf Eingaben oder es wird gerade gearbeitet.",
    failed:
      "Dieser Chat konnte nicht entladen werden. Versuchen Sie es erneut.",
    action: "Aus dem Speicher entladen",
  },
  scheduleForm: {
    makeChanges:
      "Ändern Sie die Aufgabe oder den Rhythmus, um diesen Zeitplan zu speichern.",
    chooseHost:
      "Wählen Sie einen Computer aus, um diesen Zeitplan zu erstellen.",
    chooseProject:
      "Wählen Sie ein Projekt aus, um diesen Zeitplan zu erstellen.",
    chooseAgent:
      "Wählen Sie einen Agenten aus, um diesen Zeitplan zu erstellen.",
    describeTask: "Beschreiben Sie die zu planende Aufgabe.",
    chooseWorkspace: "Wählen Sie einen verfügbaren Arbeitsbereich.",
    chooseModel: "Wählen Sie ein verfügbares Modell.",
    checkCadence: "Überprüfen Sie die Kadenz des Zeitplans.",
    availability:
      "Ihr Computer muss verfügbar sein, wenn die Aufgabe ausgeführt wird.",
  },
  "Add a task": "Fügen Sie eine Aufgabe hinzu",
  "Needs attention": "Bitte prüfen",
  Completed: "Abgeschlossen",
  "Remove bot from project": "Bot aus Projekt entfernen",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "Die gespeicherte App wurde entfernt. Aktualisieren Sie die App-Liste, um diese Ansicht zu aktualisieren.",
      forgetAction: "Vergessen Sie die App auf diesem Gerät",
      forgetTitle: "{{appName}} auf diesem Gerät vergessen?",
      forgetMessage:
        "Entfernen Sie diese gespeicherte App von diesem Gerät. Host-Zugriff, andere Apps und Computer-Kopplungen bleiben unverändert. Sie können es mit einer Einladung erneut hinzufügen.",
      forgetConfirm: "App vergessen",
      cancel: "Abbrechen",
      forgetDenied:
        "Diese gespeicherte App darf hier nicht vergessen werden. Aktualisieren Sie die App-Liste und versuchen Sie es erneut.",
      forgetUnavailable:
        "Aktualisieren Sie Amble, um diese gespeicherte App auf diesem Gerät zu vergessen.",
      forgetStorageFailed:
        "Die gespeicherte App konnte nicht entfernt werden. Entsperren Sie dieses Gerät und versuchen Sie es erneut.",
      forgetFailed:
        "Die gespeicherte App konnte nicht entfernt werden. Aktualisieren Sie die App-Liste und versuchen Sie es erneut.",
    },
  },
  orchestrate: {
    title: "Orchestrieren",
    renderError:
      "Orchestrate konnte nicht geöffnet werden. Schließen Sie dieses Dialogfeld und versuchen Sie es erneut. Ihr Chat ist weiterhin verfügbar.",
    cancel: "Abbrechen",
    saveAsDefault: "Als Standard speichern",
    modeHeading: "Wie soll das ablaufen?",
    changeMode: "Ändern",
    taskLabel: "Aufgabe",
    attachmentsTravel_one:
      "Der {{count}}-Anhang dieses Chats wandert mit dem Lauf.",
    attachmentsTravel_other:
      "Die {{count}} Anhänge dieses Chats verbreiten sich mit der Zeit.",
    attachmentsStayInChat_one:
      "Dieser Modus verwendet den Aufgabentext. Der {{count}}-Anhang dieses Chats bleibt im Chat.",
    attachmentsStayInChat_other:
      "Dieser Modus verwendet den Aufgabentext. Die {{count}} Anhänge dieses Chats bleiben im Chat.",
    attachmentsUnsupported_one:
      "Dieser Modus kann den {{count}}-Anhang dieses Chats nicht übertragen. Entfernen Sie es oder verwenden Sie „Auf diesem Computer“.",
    attachmentsUnsupported_other:
      "Dieser Modus kann die {{count}} Anhänge dieses Chats nicht übertragen. Entfernen Sie sie oder verwenden Sie „Auf diesem Computer“.",
    section: {
      whereItRuns: "Wo es läuft",
      models: "Modelle",
      project: "Projekt",
    },
    mode: {
      local: {
        title: "Auf diesem Computer",
        description: "Der Agent dieses Chats startet hier Helfer.",
        unavailableNoChat:
          "Öffnen Sie einen Chat, um daraus Helfer zu starten.",
      },
      crossHost: {
        title: "Über Computer hinweg",
        description: "Ein Computer plant; andere machen Teile.",
        unavailableNoComputer:
          "Koppeln Sie einen anderen Computer, um dies zu verwenden.",
      },
      remoteAgent: {
        title: "Remote-Agent hier",
        description:
          "Ein Modell auf einem anderen Computer arbeitet an diesem Projekt.",
      },
    },
    task: {
      local: "Woran sollte der Agent dieses Chats mit Helfern arbeiten?",
      crossHost: "Was sollte der Koordinator zwischen den Computern aufteilen?",
      remoteAgent: "Woran soll das Remote-Modell in diesem Projekt arbeiten?",
    },
    local: {
      mainAgentLabel: "Hauptagent",
      mainAgentHint: "Ihr aktueller Chat plant die Arbeit und startet Helfer.",
      noModel: "Das Modell, das dieser Chat verwendet.",
      noChatAgent: "Öffnen Sie einen Chat, um daraus Helfer zu starten.",
      taskRequired: "Beschreiben Sie zunächst die Aufgabe.",
      agentBusy:
        "Dieser Agent ist beschäftigt. Warten Sie, bis die Kurve beendet ist, oder stoppen Sie sie.",
      nativeCommandHelpers:
        "Native Befehle verwenden gespeicherte Hilfsmodelle. Stellen Sie diese Modelle wieder her, speichern Sie diese Auswahl als Standard oder beschreiben Sie stattdessen eine Aufgabe.",
      helperModelsHint:
        "Helfer starten auf diesem Rechner mit diesen Modellen.",
      noHelperModels:
        "Keine Hilfsmodelle gespeichert. Der Hauptagent wählt Helfer seines eigenen Anbieters aus.",
      noProviders: "Für diesen Computer ist noch kein Anbieter bereit.",
      removeHelper: "Hilfsmodell entfernen {{model}}",
      startHelpers: "Helfer starten",
    },
  },
  remoteAgent: {
    modelFromLabel: "Modell von",
    modelFromHint:
      "Das Modell läuft auf dem anderen Computer; Die Dateitools werden hier ausgeführt.",
    chooseComputer: "Wählen Sie einen Computer",
    chooseModelHint: "Wählen Sie ein Modell",
    noOtherComputer: "An diesen ist kein anderer Computer angeschlossen.",
    noUsableComputer:
      "Aktivieren Sie die Modellfreigabe auf einem anderen Computer, um dessen Modelle zu verwenden.",
    noProject: "Öffnen Sie zunächst ein Projekt auf diesem Computer.",
    selectionLimit:
      "Dieser Computer verfügt bereits über maximal 32 Remote-Modelle.",
    selectionSaveFailed:
      "Dieses Modell konnte nicht auf diesem Computer gespeichert werden.",
    savingSelection: "Modell auf diesem Computer speichern…",
    capabilityNote:
      "Kann Dateien in diesem Projekt lesen, bearbeiten und erstellen. Terminalbefehle sind für Remote-Modelle noch nicht verfügbar.",
    start: "Starten Sie den Remote-Agenten",
    state: {
      ready: "Modelle teilen",
      loading: "Überprüfung seiner Modelle…",
      offline:
        "Offline · Schließen Sie diesen Computer erneut an, um seine Modelle zu verwenden",
      unsupported: "Benötigt ein Update, um Modelle zu teilen",
      denied: "Die Modellfreigabe ist auf diesem Computer deaktiviert",
      noRunnableModel:
        "Hier kann noch kein Model darauf einen Agenten starten.",
    },
    stateSuffix: {
      ready: "Modelle teilen",
      loading: "Wird geprüft …",
      offline: "Offline",
      unsupported: "Update erforderlich",
      denied: "Teilen",
    },
    blocked: {
      hostUnsupported:
        "Aktualisieren Sie diesen Computer, um ein Modell von einem anderen auszuführen.",
      hostDisconnected:
        "Stellen Sie eine Verbindung zu diesem Computer her, um einen Remote-Agenten zu starten.",
      noComputer:
        "Koppeln Sie einen anderen Computer, um ein dort ausgeführtes Modell zu verwenden.",
      noSharing: "Aktivieren Sie die Modellfreigabe auf dem anderen Computer.",
      noTask: "Beschreiben Sie zunächst die Aufgabe.",
      chooseComputer:
        "Wählen Sie den Computer aus, der das Modell bereitstellt.",
      chooseModel: "Wählen Sie ein Modell von diesem Computer.",
      modelNotSaved:
        "Speichern Sie das Modell auf diesem Computer. Versuchen Sie es gleich noch einmal.",
    },
    runsOnLabel: "Läuft weiter",
    chooseProject: "Wählen Sie ein Projekt",
    searchProjects: "Projekte suchen",
    noMatchingProjects: "Keine passenden Projekte.",
    noSharingDetail: "Bisher teilt noch kein Computer Modelle mit diesem.",
  },
  localApps: {
    open: "App öffnen",
    start: "App starten",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Im Studio öffnen",
    unavailableProject:
      "Dieses Projekt ist derzeit auf diesem Computer nicht verfügbar.",
    empty: "Für dieses Projekt gibt es noch keine App zur Vorschau.",
    setUp: "Startbefehle einrichten",
    nativeNote:
      "Desktop-Apps werden in eigenen Fenstern geöffnet. Amble kann einen bereits laufenden nicht nach vorne bringen.",
    showDesktop: "Desktop und gespeicherte Apps anzeigen",
    backToApps: "Zurück zum Remotedesktop",
    status: {
      unavailable: "Nicht verfügbar",
      stopped: "Gestoppt",
      running: "Läuft in einem eigenen Fenster",
      ready: "Bereit",
      checking: "Bereitschaft prüfen",
      notReady: "Läuft, nicht bereit",
      private: "Öffnet eine private Ansicht",
    },
    chooseHost: {
      message: "Wählen Sie einen Computer zum Anzeigen aus.",
      action: "Wählen Sie einen Computer",
    },
    title: "Remotedesktop",
  },
  manager: {
    plannedOutput: "Geplante Ausgabe",
    journey: {
      approval: "Genehmigung",
      work: "arbeit",
      approved: "Genehmigt",
      notStarted: "Nicht begonnen",
      unknown: "Status nicht verfügbar",
      workFinished: "Arbeit beendet",
    },
    newProject: "Projekt erstellen",
    newProjectApproval:
      "Aufgabe starten genehmigt die Erstellung dieses Projekts und Arbeitsbereichs.",
    computer: "Computer",
    plannedWorkspace: "Geplanter Arbeitsbereich",
    title: "Manager",
    delegatedTask: "Aufgabe von einem anderen Computer",
    hostScope: "Projektübergreifend",
    projectScope: "Dieses Projekt",
    tasksTeams: "Aufgaben & Teams",
    tasks: "Aufgaben",
    teams: "Mannschaften",
    noTasks: "Noch keine Aufgaben",
    noTeams: "Noch keine Teams",
    loading: "Lademanager",
    offline: "Computer offline",
    unavailable: "Manager nicht verfügbar",
    unsupported: "Dieser Anbieter unterstützt Manager nicht",
    denied: "Managerzugriff nicht verfügbar",
    retry: "Erneut versuchen",
    chooseComputer: "Wählen Sie einen Computer",
    connect: "Verbinden",
    editProposal: "Vorschlag bearbeiten",
    startTask: "Aufgabe starten",
    stopTask: "Aufgabe stoppen",
    saveProposal: "Vorschlag speichern",
    cancelConfirmTitle: "Diese Aufgabe stoppen?",
    cancelConfirmMessage:
      "Stoppen Sie die verbleibende Arbeit dieser Aufgabe. Andere Aufgaben und Gespräche werden fortgesetzt.",
    cancelConfirmAction: "Aufgabe stoppen",
    review: "Überprüfung",
    reviewer: "Rezensent",
    openReviewer: "Öffnen Sie den Reviewer-Chat",
    openOutput: "Ausgabe öffnen",
    output: "Ausgabe",
    sources: "Quellen",
    team: "Team",
    details: "Team- und Modelldetails",
    sourceUnavailable: "Ausgewählte Quelle nicht verfügbar",
    loadMore: "Mehr laden",
    back: "Zurück",
    close: "Schließen",
    save: "Sichern",
    titleLabel: "Titel",
    outcome: "Erwartetes Ergebnis",
    purpose: "Zweck",
    role: "Rolle",
    provider: "Anbieter",
    model: "Modell",
    outputPath: "Ausgabepfad",
    maxWorkers: "Gleichzeitige Arbeiter",
    runningSeconds: "Laufzeit (Sekunden)",
    costLimit: "Gemeldetes Kostenlimit (USD)",
    limitsHint:
      "Es können nur vom ausgewählten Anbieter unterstützte Limits erzwungen werden",
    projectContext: "Projektbeschreibung und Quellen",
    description: "Projektbeschreibung",
    noSources: "Keine ausgewählten Quellen",
    addSource: "Quelle hinzufügen",
    removeSource: "Quelle entfernen",
    sourceTitle: "Quellenname",
    sourcePath: "Projektrelativer Pfad",
    sourceFormat: "Format",
    sourceProvider: "Connector-Anbieter",
    sourceUrl: "Ausgewählter HTTPS-Link",
    sourceLocal: "Lokale Datei",
    sourceConnector: "Verbindungslink",
    saveContext: "Beschreibung und Quellen speichern",
    saveTeam: "Team retten",
    teamName: "Teamname",
    teamPurpose: "Teamzweck",
    addSpecialist: "Spezialist hinzufügen",
    specialists: "Spezialisten",
    revisionConflict:
      "Dieser Datensatz wurde geändert. Vor dem Speichern aktualisieren.",
    uncertain:
      "Das Ergebnis ist ungewiss. Aktualisieren Sie die Datei, bevor Sie es erneut versuchen.",
    invalid: "Überprüfen Sie die eingegebenen Werte",
    saveFailed:
      "Konnte nicht gespeichert werden. Überprüfen Sie die Verbindung und versuchen Sie es erneut.",
    scopeChanged:
      "Der ausgewählte Computer oder das ausgewählte Projekt hat sich geändert",
    reviewUnavailable: "Überprüfungsnachweise nicht verfügbar",
    unknownCost: "Kostenberichte nicht verfügbar",
    noProjectContext: "Projektkonfiguration nicht verfügbar",
    state: {
      proposed: "Vorgeschlagen",
      awaiting_approval: "Warten auf Genehmigung",
      queued: "In Warteschlange",
      working: "In Arbeit",
      needs_input: "Benötigt Ihren Input",
      in_review: "Im Rückblick",
      ready: "Bereit zur Überprüfung",
      complete: "Vollständig",
      failed: "fehlgeschlagen",
      cancelled: "Abgebrochen",
      uncertain: "Unsicher",
      waiting_remote: "Warten auf Computer",
    },
    reviewState: {
      pending: "Überprüfung steht noch aus",
      working: "Überprüfung",
      passed: "Bewertung bestanden",
      needs_rework: "Muss nachgearbeitet werden",
      unavailable: "Rezension nicht verfügbar",
      stale: "Bewertung veraltet",
      failed: "Die Überprüfung ist fehlgeschlagen",
    },
  },
  library: {
    projectsHeading: "Projekte",
    allComputers: "Alle Computer",
    connected: "{{n}} verbunden",
    connection: {
      noticeTitle: "{{host}} braucht Aufmerksamkeit",
      offlineDescription:
        "Projekte auf diesem Computer sind erst verfügbar, wenn die Verbindung wiederhergestellt wird.",
      needsAttentionOne: "{{n}} braucht Aufmerksamkeit",
      needsAttentionMany: "{{n}} brauchen Aufmerksamkeit",
      retry: "Verbindung erneut versuchen",
      retrying: "Erneuter Versuch…",
      review: "Überprüfen Sie die Verbindung",
      details: "Verbindungsdetails",
    },
    title: "Ihre Projekte",
    subtitle:
      "Machen Sie dort weiter, wo Sie aufgehört haben, oder beginnen Sie etwas Neues.",
    searchPlaceholder: "Finden Sie ein Projekt…",
    searchPlaceholderCompact: "Finden Sie ein Projekt…",
    searchClear: "Suche löschen",
    actions: {
      newProject: "Neues Projekt",
      addProject: "Projekt hinzufügen",
      addComputer: "Fügen Sie einen Computer hinzu",
      connectHost: "Stellen Sie eine Verbindung zu einem Host her",
      justChat: "Chatten Sie einfach",
    },
    filters: {
      all: "Alle",
      recent: "Letzte",
      running: "Läuft",
    },
    states: {
      openFolderFailed: "Dieser Ordner kann nicht geöffnet werden.",
      noHostsTitle: "Noch keine Computer",
      noHostsDescription:
        "Schließen Sie einen Computer an, um seine Projekte hier anzuzeigen.",
      browserHostTitle: "Ihr Browser benötigt einen Amble-Host",
      browserHostDescription:
        "Stellen Sie eine Verbindung zu Amble her, das auf einem Computer ausgeführt wird, um mit Projekten und Agenten zu arbeiten. Öffnen Sie Amble auf diesem Computer und stellen Sie dann über den Pairing-Link oder den QR-Code hier eine Verbindung her. Brauchen Sie einen Gastgeber? Laden Sie Amble unten herunter.",
      noProjectsTitle: "Noch keine Projekte",
      noProjectsDescription:
        "Fügen Sie ein Projekt hinzu oder öffnen Sie einen Ordner, um zu beginnen.",
      noMatchTitle: "Keine passenden Projekte",
      noMatchDescription:
        "Versuchen Sie es mit einer anderen Suche oder einem anderen Filter.",
      noRunningTitle: "Es läuft nichts",
      noRunningDescription:
        "Projekte werden hier angezeigt, wenn eine App oder ein Agent aktiv ist.",
      offline:
        "Einige Computer sind offline. Zwischengespeicherte Projekte bleiben verfügbar.",
    },
    status: {
      scripts: "Skripte laufen",
      appRunning: "App läuft",
      working: "In Arbeit",
      needsInput: "Braucht Input",
      ready: "Bereit zur Überprüfung",
      failed: "fehlgeschlagen",
      idle: "Leerlauf",
      unknown: "Nicht verfügbar",
      compact: {
        ready: "Bereit",
        needsInput: "Eingabe",
        working: "In Arbeit",
        scripts: "Skripte",
        unknown: "Nicht verfügbar",
        unknownOffline: "Offline",
      },
    },
    card: {
      openAction: "Öffnen",
      open: "Öffnen Sie {{name}}",
      detailsAction: "Details",
      details: "Details für {{name}}",
      noWorkspaces: "Keine Arbeitsbereiche",
      workspaceCountOne: "{{n}} Arbeitsbereich",
      workspaceCountMany: "{{n}} Arbeitsbereiche",
      hostCountMany: "{{n}} Computer",
      offlineHosts: "{{n}} offline",
      mostRecent: "Letztes Gespräch",
      noRecentTask: "Kein aktuelles Gespräch",
    },
    setup: {
      heading: "Beginnen Sie etwas Neues",
      addProject: {
        title: "Fügen Sie ein Projekt hinzu",
        description:
          "Suchen, durchsuchen, klonen oder erstellen Sie einen Projektordner",
      },
      importSession: {
        title: "Importieren Sie eine Konversation",
        description:
          "Setzen Sie eine Agentensitzung fort oder bringen Sie Kontext aus ChatGPT, Claude und anderen Chats mit",
      },
      setupProviders: {
        title: "KI-Modelle verbinden",
        description: "Claude Code, Codex und mehr",
      },
      pairDevice: {
        title: "Gerät koppeln",
        description: "Verbinden Sie Ihr Telefon mit diesem Computer",
      },
    },
  },
  productNavigation: {
    allProjects: "Alle Projekte",
    connection: {
      checking: "Verbindung zu {{host}} wird überprüft…",
      connecting: "Verbindung mit {{host}} herstellen…",
      reconnecting: "Verbindung zu {{host}} wird wiederhergestellt…",
      failed: "Es kann keine Verbindung zu {{host}} hergestellt werden.",
      retry: "Erneut versuchen",
      retryLabel: "Verbindung zu {{host}} erneut versuchen",
      connections: "Verbindungen",
      connectionsLabel: "Verbindungseinstellungen für {{host}}",
    },
    hostCard: {
      openSettingsLabel: "Öffnen Sie die {{host}}-Einstellungen",
      addDevice: "Fügen Sie ein Gerät hinzu",
      chooseComputer: "Wählen Sie einen Computer",
      refreshComputers: "Computer auffrischen",
      refreshError: {
        discovery:
          "Die Suche in der Nähe ist nicht verfügbar. Gespeicherte Verbindungen wurden überprüft. (NET_DISCOVERY_BLOCKED)",
        connection:
          "Einige Computer konnten keine Verbindung herstellen. Überprüfen Sie die Verbindungseinstellungen und versuchen Sie es erneut.",
      },
    },
    workspaceTools: {
      back: "Zurück zu Vorschauen und Tools",
      previewErrorsTitle: "Vorschaufehler",
      previewErrorsSubtitle: "Warnungen und Fehler der laufenden App",
    },
  },
  backgroundProcesses: {
    title: "Im Hintergrund",
    scope: "Native Shell-Befehle in diesem Gespräch.",
    unavailable:
      "Der Status des Hintergrundprozesses ist nicht verfügbar. Überprüfen Sie die Verbindung und aktualisieren Sie sie anschließend.",
    unsupported:
      "Dieser Anbieter unterstützt keine Hintergrundprozesskontrollen.",
    stopUnsupported:
      "Das Stoppen einzelner Prozesse ist für diesen Anbieter nicht möglich.",
    refresh: "Aktualisieren",
    stateRunning: "Läuft",
    stateUnavailable: "Status nicht verfügbar",
    shell: "Shell-Befehl {{number}}",
    stop: "Stoppen",
    stopping: "Anhalten…",
  },
  uiRecovery: {
    openProjects: "Offene Projekte",
    workspaceMissing:
      "Dieser Arbeitsbereich ist nicht mehr aufgeführt. Möglicherweise wurde es archiviert, entfernt oder nicht geladen.",
    noMatchingAddons: "Keine Add-ons passen zu diesen Filtern.",
    interfaceSavesImmediately:
      "Durch die Auswahl einer Schnittstelle wird diese sofort auf diesem Gerät gespeichert.",
    saveAndContinue: "Speichern und fortfahren",
    accessSaveHint:
      "Mit „Speichern und fortfahren“ werden Änderungen am Namen und an den Zugriffseinstellungen dieses Computers vorgenommen.",
    overwriteTitle: "Die Version auf diesem Computer überschreiben?",
    overwriteMessage:
      "Die Version auf diesem Computer wird durch Ihren nicht gespeicherten Entwurf ersetzt.",
    addFolderTitle: "Projekt hinzufügen",
    addFolderMessage: "Diesen Ordner zu Projekten hinzufügen? {{path}}",
  },
  bots: {
    newBot: "Neuer Bot",
    deleteBot: "Bot löschen",
    hostBrowserUnavailable:
      "Der Browser auf diesem Computer konnte nicht gestartet werden. Versuchen Sie es noch einmal oder überprüfen Sie, ob der Computer läuft und der Browser installiert ist.",
    hostBrowserAllow: "Automatisierung des Browsers dieses Computers zulassen",
    hostBrowserHint:
      "Dieser Spezialist nutzt den Browser auf seinem eigenen Computer. Wenn Sie es zulassen, wird dort ein Browser-Tab geöffnet.",
  },
  "Give this bot a task": "Geben Sie diesem Bot eine Aufgabe",
  "Choose an outcome and when to check in.":
    "Wählen Sie ein Ergebnis und einen Zeitpunkt für den Check-in.",
  "Refreshing tasks…": "Erfrischende Aufgaben…",
  "{{count}} more tasks": "{{count}} weitere Aufgaben",
  "Active tasks": "Aktive Aufgaben",
  Scheduled: "Geplant",
  "Task options": "Aufgabenoptionen",
  "Task actions: {{name}}": "Aufgabenaktionen: {{name}}",
  "Task details": "Aufgabendetails",
  "Hide task details": "Aufgabendetails ausblenden",
  "Bot actions: {{name}}": "Bot Aktionen: {{name}}",
  "Hide task form": "Aufgabenformular ausblenden",
  compareImplementations: {
    title: "Vergleichen Sie Implementierungen",
    experimental: "Experimental",
    hint: "Versuchen Sie dieselbe Aufgabe mit zwei Agenten in separaten Arbeitsbäumen. Gespeicherte Vergleiche bleiben verfügbar, wenn sie deaktiviert sind.",
    startEntry: "Versuchen Sie es auf zwei Arten",
    savedEntry: "Gespeicherte Vergleiche",
    back: "Zurück zum Arbeitsbereich",
    readOnly:
      "Dieses Experiment ist deaktiviert. Gespeicherte Vergleiche sind schreibgeschützt; Die Läufe bleiben in ihren Arbeitsbereichen.",
    unavailable:
      "Um Vergleiche zu verwenden, öffnen Sie ein Projekt auf einem angeschlossenen Computer, der Ihnen gehört.",
    loading: "Gespeicherte Vergleiche werden geladen…",
    task: "Aufgabe",
    taskPlaceholder:
      "Beschreiben Sie die Aufgabe, die beide Agenten ausführen sollten",
    profile: "Annäherung an das Profil {{side}}.",
    profilePlaceholder: "Wählen Sie ein Agentenprofil",
    noProfiles:
      "Konfigurieren Sie ein Agentenprofil unter Einstellungen > KI & Agenten > Agentensoftware.",
    cost: "Zwei Läufe verbrauchen ungefähr das Doppelte der Anbieternutzung. Jeder läuft in seinem eigenen Arbeitsbaum.",
    cleanBase:
      "Beginnen Sie mit einem sauberen Zweig mit festgeschriebenen Änderungen. Nicht festgeschriebene Dateien werden nicht kopiert.",
    start: "Starten Sie zwei Läufe",
    refresh: "Aktualisierungsläufe",
    empty: "Für diesen Arbeitsbereich wurden keine Vergleiche gespeichert.",
    approach: "Anfahrt {{side}}",
    base: "Basis {{head}} · Ziel {{branch}}",
    openRun: "Offener Lauf",
    changes: "Änderungen",
    stop: "Stoppen Sie diesen Lauf",
    use: "Verwenden Sie dieses",
    useTitle: "Ansatz integrieren {{side}}?",
    useMessage:
      "Führen Sie die festgeschriebenen Änderungen dieses Ansatzes in {{branch}} zusammen. Both-Läufe müssen gestoppt und beide Checkouts sauber sein. Der andere Arbeitsbaum bleibt erhalten.",
    cancel: "Abbrechen",
    archive: "Anderen Lauf archivieren",
    archiveTitle: "Den anderen Lauf archivieren?",
    archiveMessage:
      "Archivieren Sie seinen Agenten und Arbeitsbereich. Amble kann diesen verwalteten Arbeitsbaum entfernen. Nicht festgeschriebene Änderungen müssen zunächst im Arbeitsbereich wiederhergestellt werden.",
    recovery:
      "Öffnen Sie die Läufe, um unbekannte Ergebnisse zu überprüfen oder Git Konflikte zu lösen. Es wird keine Aktion automatisch wiederholt.",
    refreshFirst:
      "Stoppen Sie beide Läufe, überprüfen Sie die Änderungen und Testergebnisse und aktualisieren Sie dann die Läufe, bevor Sie eine Auswahl treffen.",
    historicalTests:
      "Tests: {{status}} · aufgezeichnet {{time}} · aktueller Inhalt nicht überprüft",
    noTests:
      "Tests: nicht verfügbar. Führen Sie Tests im Arbeitsbereich dieses Laufs aus.",
    needsInput: "Benötigt Ihren Input",
    testStatuses: {
      running: "Läuft",
      passed: "bestanden",
      failed: "fehlgeschlagen",
      cancelled: "Abgebrochen",
      unknown: "Unbekannt",
    },
    diffLoading: "Änderungen werden geladen…",
    diffUnavailable:
      "Änderungen sind nicht verfügbar. Öffnen Sie die Ansicht „Änderungen“ dieses Laufs, um den Zugriff und die Beschränkungen zu überprüfen.",
    diffEmpty: "Für die eroberte Basis wurden keine Änderungen gemeldet.",
    operationError:
      "Die Vergleichsaktion konnte nicht abgeschlossen werden ({{code}}). Überprüfen Sie diesen Computer und beide Arbeitsbereiche, bevor Sie fortfahren.",
    phases: {
      preparing: "Arbeitsbäume vorbereiten",
      running: "Die Läufe haben begonnen",
      review: "Bereit zum Vergleich",
      integrating: "Integrationsergebnis steht noch aus",
      integrated: "Ausgewählter Ansatz integriert",
      unknown: "Ergebnis unbekannt",
    },
    statuses: {
      pending: "Zuteilung steht noch aus",
      prepared: "Arbeitsbaum bereit",
      starting: "Wird gestartet",
      initializing: "Initialisierung",
      running: "In Arbeit",
      idle: "Gestoppt",
      error: "Ausführungsfehler",
      closed: "Geschlossen",
      unknown: "Unbekannt",
      archived: "Archiviert",
    },
  },
  verificationRuns: {
    refresh: "Verlauf aktualisieren",
    linkConversation: "Aktuelle Konversation verknüpfen",
    offline:
      "Stellen Sie eine Verbindung zu diesem Computer her, um gespeicherte Testläufe anzuzeigen.",
    denied:
      "Der Zugriff auf gespeicherte Läufe ist für diesen Arbeitsbereich nicht mehr verfügbar.",
    artifactCaptured: "Erfasst {{time}}",
    referenceSaved: "Referenziert {{time}}",
    title: "Gespeicherte Testläufe",
    localOnly:
      "Auf diesem Gerät gespeichert. Die Ergebnisse sind historisch; Der aktuelle Inhalt wird nicht überprüft.",
    empty: "Für diesen Arbeitsbereich wurden keine Testläufe gespeichert.",
    checking: "Zugriff prüfen?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Auf gespeicherte Läufe kann über diese Verbindung nicht zugegriffen werden.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? Der Verlauf konnte nicht gespeichert werden. Die Quittung wird für einen erneuten Versuch aufbewahrt.",
    latest: "Letzter Lauf",
    select: "Überprüfen Sie diesen Lauf",
    selected: "Zur Überprüfung ausgewählt",
    forget: "Vergessen",
    forgetTitle: "Diesen gespeicherten Lauf vergessen?",
    forgetMessage:
      "Entfernt die gespeicherten Metadaten dieses Geräts. Tests, Gespräche und Dateien werden aufbewahrt.",
    cancel: "Abbrechen",
    openConversation: "Offenes Gespräch",
    openArtifact: "Vorschau des gespeicherten Artefakts",
    refsUnavailable:
      "Gespeicherte Referenzen sind nicht verfügbar oder nicht mehr berechtigt.",
    link: "Ausgewählte Screenshots verlinken",
    linked: "Ausgewählte gespeicherte Referenzen verlinkt.",
    missing:
      "Nicht gesendete oder fehlende Screenshots können nicht als Verlaufsreferenzen gespeichert werden.",
    pending: "Ergebnis nicht gemeldet",
    captured: "Gespeichert {{time}}",
    finished: "Fertig {{time}}",
    started: "Gestartet {{time}}",
  },
  artifactsLibrary: {
    published: "Veröffentlicht",
    timeFrame: "Zeitrahmen",
    timeFrames: {
      last30: "Letzte 30 Tage",
      last60: "Letzte 60 Tage",
      last90: "Letzte 90 Tage",
      all: "Alle Zeiten",
    },
    emptyTimeFrame: "Keine Artefakte in diesem Zeitraum",
    filters: "Filter und Bestellung",
    title: "Artefakte",
    thumbnailLoading: "Miniaturansicht wird geladen...",
    thumbnailUnavailable: "Miniaturansicht nicht verfügbar",
    search: "Suchen Sie nach Name, Projekt, Arbeitsbereich oder Dateipfad",
    searchMore: "Finden Sie mehr",
    moreAvailable:
      "Finden Sie mehr, um die Suche nach gespeicherten Konversationen fortzusetzen.",
    clearSearch: "Klare Artefaktsuche",
    clearFilters: "Filter löschen",
    computer: "Computer",
    project: "Projekt",
    workspace: "Arbeitsbereich",
    type: "Typ",
    sort: "Befehl",
    allComputers: "Alle Computer",
    allProjects: "Alle Projekte",
    allWorkspaces: "Alle Arbeitsbereiche",
    allTypes: "Alle Arten",
    all: "Alle Artefakte",
    favorites: "Favoriten",
    favorite: "Favorit {{name}}",
    unfavorite: "Entfernen Sie {{name}} aus den Favoriten",
    preview: "Vorschau {{name}}",
    conversation: "Offenes Gespräch für {{name}}",
    refresh: "Aktualisieren",
    retry: "Erneut versuchen",
    opening: "Eröffnungsartefakt…",
    unavailable:
      "Dieses Artefakt ist nicht verfügbar. Überprüfen Sie die Computerverbindung und den Projektzugriff und versuchen Sie es dann erneut. [ARTIFACT_UNAVAILABLE]",
    empty: "Noch keine Artefakte in gespeicherten Konversationen",
    noMatches: "Keine Artefakte entsprechen diesen Filtern",
    loading: "Gespeicherte Gespräche durchsehen …",
    incomplete:
      "Einige Computer konnten nicht durchsucht werden. Stellen Sie die Verbindung wieder her und aktualisieren Sie die Verbindung, um es noch einmal zu versuchen.",
    connect:
      "Verbinden Sie einen Computer über Projekte, um dessen Artefakte zu durchsuchen",
    openLibrary: "Offene Projekte",
    results_one:
      "{{count}} Artefakt · Datumsangaben zeigen die zuletzt gespeicherte Referenz",
    results_other:
      "{{count}} Artefakte · Datumsangaben zeigen die zuletzt gespeicherte Referenz",
    resultsSoFar_one: "{{count}} Artefakt bisher · Suche ist unvollständig",
    resultsSoFar_other:
      "Bisher {{count}} Artefakte · Die Suche ist unvollständig",
    sortOrder: {
      latest: "Das Neueste zuerst",
      oldest: "Älteste zuerst",
      name: "Nennen Sie A–Z",
    },
    archive: "Archivieren",
    archived: "Archiviert",
    restore: "Wiederherstellen",
    delete: "Löschen",
    cancel: "Abbrechen",
    deleteConfirm:
      "Dieses Artefakt und alle seine Versionen löschen? Dies kann nicht rückgängig gemacht werden.",
    kind: {
      generated: "Erstellt vom Agenten",
      working: "Arbeitsdateien",
      screenshot: "Screenshots",
      recording: "Aufnahmen",
      file: "Geteilte Dateien",
    },
    subtitle:
      "Dateien aus gespeicherten Gesprächen und von Agenten veröffentlichte Elemente",
    previewPublished: "Vorschau veröffentlicht {{name}}",
    publishedAll: "Alles veröffentlicht",
    publishedType: "Veröffentlicht: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "Bild",
      diagram: "Diagramm",
    },
    showArchived: "Archiviert veröffentlicht anzeigen",
    publishedLoadFailed:
      "Veröffentlichte Artikel auf {{computer}} konnten nicht geladen werden.",
    publishedRetry: "Veröffentlichte Artikel auf {{computer}} erneut versuchen",
    publishedUnlinked:
      "Versteckte veröffentlichte Elemente: {{count}}. Veröffentlichte Elemente sind nicht mit einem Projekt oder Arbeitsbereich verknüpft.",
    publishedOutsideTimeFrame:
      "Ältere veröffentlichte Artikel außerhalb dieses Zeitraums: {{count}}. Wählen Sie „Alle Zeiten“, um sie anzuzeigen.",
    publishedOpenFailed:
      "Dieses veröffentlichte Element konnte nicht geöffnet werden.",
    publishedNoReply:
      "Der Computer antwortete nicht. Überprüfen Sie diesen Punkt, bevor Sie es erneut versuchen.",
  },
  spreadsheet: {
    editable: "Bearbeitbar",
    unsaved: "Nicht gespeicherte Änderungen",
    saveChanges: "Änderungen sichern",
    cellValue: "Wert oder Formel der Zelle {{address}}.",
    conflict:
      "Die Datei wurde auf dem Computer geändert. Laden Sie es erneut, um es vor dem Speichern zu überprüfen.",
    editFailed:
      "Diese Änderungen konnten nicht gespeichert werden. Für geschützte, verbundene Zellen, Array-Zellen oder Zellen mit gemeinsam genutzten Formeln ist möglicherweise Excel erforderlich. Ihre Änderungen bleiben erhalten.",
    editNote:
      "Bearbeiten Sie Zellwerte oder Formeln. Excel berechnet Formeln beim Öffnen neu. Stellen Sie dem Text ein Apostroph voran, damit er als Text erhalten bleibt.",
    viewOnly: "Schreibgeschützt",
    zoom: "Zoom",
    download: "Herunterladen",
    downloadFile: "Herunterladen {{filename}}",
    saveFailed:
      "Diese Tabelle konnte nicht gespeichert werden. Versuchen Sie den Download erneut. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "Geöffnetes Blatt speichern oder teilen.",
    open: "Tabellenkalkulation öffnen",
    readOnly: "Schreibgeschützt · Formeln zeigen gespeicherte Ergebnisse an",
    rows: "Zeilen {{start}}–{{end}} von {{count}}",
    previous: "Vorherige Zeilen",
    next: "Nächste Reihen",
    limited:
      "Die Vorschau ist auf die ersten 10.000 Zeilen und 200 Spalten beschränkt. Öffnen Sie es in einer Tabellenkalkulations-App, um den Rest anzuzeigen.",
    selectCell:
      "Wählen Sie eine Zelle aus, um deren vollständigen Wert und die Formel zu lesen.",
    empty: "Dieses Arbeitsblatt ist leer.",
    failed:
      "Diese Tabelle konnte nicht gelesen werden. Möglicherweise ist es beschädigt oder passwortgeschützt. Öffnen Sie es in einer Tabellenkalkulations-App.",
    tooLarge:
      "Diese Tabelle überschreitet das Vorschaulimit. Wählen Sie eine Datei unter 8 MB oder öffnen Sie sie in einer Tabellenkalkulations-App.",
    unavailable:
      "Der Host hat keine Tabellenkalkulationsbytes zurückgegeben. Versuchen Sie es mit dem Herunterladen über das Menü „Dateien“.",
    unsupported:
      "Wählen Sie eine Excel- (.xlsx, .xls, .xlsm), OpenDocument- (.ods), CSV- oder TSV-Datei.",
  },
  reviewPacket: {
    checksUnavailable: "Vorschauschecks konnten nicht erfasst werden.",
    filesUnavailable: "Geänderte Dateien konnten nicht erfasst werden.",
    omittedChecks:
      "{{count}} Prüfungen werden durch das Paketlimit weggelassen.",
    omittedFiles: "{{count}} Dateien werden vom Paketlimit ausgelassen.",
    imageLimit: "Bis zu 8 PNG/JPEG-Bilder · jeweils 8 MB · insgesamt 24 MB.",
    listLimit: "Es werden bis zu 40 Aufnahmen angezeigt.",
    imageName: "{{name}} ({{number}})",
    viewImage: "Anzeigen {{name}}",
    previewUnavailable:
      "Die Screenshot-Vorschau ist nicht verfügbar. Wählen Sie eine aktuelle PNG- oder JPEG-Aufnahme.",
    title: "Überprüfen Sie das Ergebnis",
    reviewResult: "Überprüfen Sie das Ergebnis",
    changes: "Änderungen",
    scope: "{{project}} am {{computer}}",
    explanation:
      "Erfassen Sie Vorschauprüfungen und Zusammenfassungen geänderter Dateien und wählen Sie dann Screenshots für ein Überprüfungsarchiv aus.",
    prepare: "Erfassen Sie Ergebnisse",
    captureHint:
      "Sammelt geänderte Dateizusammenfassungen, Vorschauprüfungen HTTP und verfügbare Konsolenbeobachtungen zur Überprüfung oder zum Export. Führen Sie Projekttests separat durch.",
    refresh: "Erneut erfassen",
    checking: "Ergebnisse erfassen…",
    checkLimit:
      "Vorschauprüfungen überprüfen HTTP Antworten. Projekttests und browserseitige Fehler werden nicht überprüft.",
    noChecks: "Es wurden keine registrierten Vorschauschecks zurückgegeben.",
    noFiles: "Es wurden keine geänderten Dateien zurückgegeben.",
    unavailable:
      "Verbinden Sie diesen Arbeitsbereich, um Überprüfungsergebnisse zu erfassen.",
    captured: "Erfasst {{time}}",
    screenshots: "Screenshots und Anmerkungen",
    noScreenshots:
      "Hängen Sie einen Screenshot an eine Konversation an oder kommentieren Sie die Vorschau, um sie hier verfügbar zu machen.",
    select: "Einschließen {{name}}",
    selected: "Im Lieferumfang enthalten",
    include: "Enthalten",
    notes: "Überprüfen Sie die Notizen",
    notesPlaceholder: "Was sollte der Rezensent versuchen oder beachten?",
    export: "Export ZIP",
    exporting: "Archiv wird vorbereitet…",
    exported: "Rezensionsarchiv vorbereitet.",
    failed:
      "Das Bewertungsarchiv konnte nicht erstellt werden. Versuchen Sie es erneut mit weniger Screenshots.",
    share: "App teilen",
    shareHint:
      "Beim Teilen werden die vorhandenen App-Zugriffs- und Einladungskontrollen verwendet.",
    files: "Geänderte Dateien (nicht festgeschrieben)",
    checks: "Vorschau der Schecks",
    partial:
      "Einige Ergebnisse sind nicht verfügbar. Ihr Status bleibt im Archiv sichtbar.",
    close: "Schließen",
  },
  linkActions: {
    openInApp: "Geöffnet in Amble",
    openInDefaultBrowser: "Im Standardbrowser öffnen",
    openLink: "Link öffnen",
    copyLink: "Link kopieren",
  },
};
