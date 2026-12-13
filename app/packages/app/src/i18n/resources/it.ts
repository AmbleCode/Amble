// Machine-made translation of the English catalog. Native review is required before release.
// Some strings reuse translations from the MIT-licensed reference source recorded in
// legal/licenses/hermes-conduit-d5fb400c-MIT.txt and legal/third-party-notices.txt.
// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export const it = {
  dependencyAlerts: {
    title: "Avvisi di dipendenza",
    subtitle:
      "GitHub Avvisi Dependabot per questo repository. L’impatto del progetto richiede un’indagine.",
    refresh: "Aggiorna avvisi",
    reading: "Lettura degli avvisi...",
    updateHost:
      "Aggiorna Amble su questo computer per leggere gli avvisi sulle dipendenze.",
    connect: "Connettiti a questo computer per leggere gli avvisi.",
    initial:
      "Aggiorna per leggere gli avvisi utilizzando l'accesso GitHub CLI esistente di questo computer.",
    needsFullAccess:
      "Gli avvisi di dipendenza richiedono l'accesso completo a questo computer e progetto.",
    readAt: "{{repository}} · Leggi {{time}}",
    partial:
      "Mostra 50 degli avvisi aggiornati più recentemente. Questo è un elenco parziale.",
    severityLabel: "Gravità",
    chooseSeverity: "Scegli la gravità",
    noSeverities: "Nessuna gravità disponibile.",
    severity: {
      all: "Tutte le gravità",
      critical: "Critica",
      high: "Alta",
      medium: "Media",
      low: "Bassa",
      unknown: "Sconosciuto",
    },
    noMatch: "Nessun avviso corrisponde a questo filtro.",
    noOpen:
      "GitHub non ha segnalato alcun avviso aperto a questa lettura. Questa non è una valutazione della sicurezza.",
    rowLabel: "Avviso {{number}}: {{package}}, {{severity}}",
    previousRead: "Lettura precedente; rinfrescare prima dell'uso.",
    scope: {
      runtime: "dipendenza dal tempo di esecuzione",
      development: "dipendenza dallo sviluppo",
      unknown: "dipendenza di ambito sconosciuto",
    },
    affected: "Interessati: {{range}}",
    firstPatched: "Prima versione con patch: {{version}}",
    noPatched: "Nessuna versione patchata segnalata.",
    githubStatus: "GitHub stato: {{state}}",
    prepare: "Preparare il progetto di riparazione",
    draftField: "Bozza di riparazione",
    draftAccessibility: "Bozza di riparazione delle dipendenze",
    draftHint:
      "Rivedi e modifica, quindi aggiungi alla conversazione. L'invio rimane esplicito.",
    add: "Aggiungi alla bozza della conversazione",
    clear: "Cancella progetto di riparazione",
    notice: {
      added: "Aggiunto a una bozza di conversazione non inviata.",
      draftLimit:
        "Conserva o cancella la bozza di riparazione corrente prima di selezionare altri avvisi.",
    },
    errors: {
      DEPENDENCY_ALERTS_BUSY:
        "È in corso un'altra lettura dell'avviso. Riprovare al termine.",
      DEPENDENCY_ALERTS_DENIED:
        "Gli avvisi di dipendenza richiedono l'accesso completo corrente a questo progetto.",
      DEPENDENCY_ALERTS_CLI_MISSING:
        "GitHub CLI (gh) non è stato trovato su questo computer. Installalo, esegui `gh auth login`, quindi aggiorna.",
      DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
        "GitHub CLI su questo computer non ha effettuato l'accesso oppure il suo accesso è scaduto. Esegui `gh auth login` lì, quindi aggiorna.",
      DEPENDENCY_ALERTS_SCOPE_MISSING:
        "L'accesso GitHub CLI su questo computer non dispone dell'autorizzazione per leggere gli avvisi. Esegui `gh auth refresh -h github.com -s security_events` lì, quindi aggiorna.",
      DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
        "L'account GitHub registrato su questo computer non può leggere gli avvisi di questo repository. Controlla l'account con `gh auth status`. È necessario l'accesso in scrittura al repository o il ruolo di responsabile della sicurezza; un token a grana fine necessita anche di “Avvisi Dependabot: Leggi”.",
      DEPENDENCY_ALERTS_DISABLED:
        "Gli avvisi Dependabot sono disattivati ​​per questo repository. Un amministratore del repository può attivarli nelle impostazioni di sicurezza del repository su GitHub, quindi aggiornare.",
      DEPENDENCY_ALERTS_ARCHIVED:
        "Questo repository è archiviato, quindi GitHub non fornisce avvisi Dependabot al riguardo.",
      DEPENDENCY_ALERTS_RATE_LIMITED:
        "Il limite di richieste di GitHub per questo account è esaurito. Aspetta un po', poi aggiorna.",
      DEPENDENCY_ALERTS_NETWORK:
        "Questo computer non è riuscito a ottenere una risposta da GitHub. Controlla la sua connessione Internet, quindi aggiorna.",
      DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
        "Il telecomando di origine di questo progetto manca o non è su github.com. Gli avvisi di dipendenza richiedono un repository github.com; verificare con `git remote -v`.",
      DEPENDENCY_ALERTS_SCOPE_CHANGED:
        "Il repository, l'avviso o la conversazione sono cambiati. La tua bozza viene mantenuta. Controlla l'origine e la destinazione prima di riprovare.",
      DEPENDENCY_ALERTS_INVALID_RESPONSE:
        "GitHub ha restituito una risposta di avviso non supportata o di dimensioni eccessive. Aggiorna per riprovare.",
      DEPENDENCY_ALERTS_NO_REPLY:
        "Il computer che esegue questo progetto non ha restituito avvisi. Controlla la connessione ad esso, quindi aggiorna.",
      DEPENDENCY_ALERTS_UNAVAILABLE:
        "Impossibile leggere gli avvisi. In questo progetto su quel computer, esegui `gh api repos/{owner}/{repo}/dependabot/alerts` per vedere la risposta di GitHub.",
    },
  },
  publicLinks: {
    sectionTitle: "Collegamenti di servizio pubblico",
    notMountedTitle:
      "I collegamenti pubblici non sono disponibili su questo computer",
    notMountedListener:
      "Aggiungi un ascoltatore serviceProxy.listen dedicato, quindi mantieni l'ascoltatore daemon di solo loopback o protetto da password.",
    notMountedPassword:
      "Imposta una password del demone o mantieni il solo loopback del listener del demone, quindi riapri questo pannello.",
    notMountedCode: "PUBLIC_LINK_NOT_MOUNTED",
  },
  pluginCombobox: {
    searching: "Ricerca…",
    empty: "Nessun risultato",
    failed: "Ricerca non riuscita: {{message}}",
  },
  paneFind: {
    connectionFailure:
      "Impossibile cercare in questa chat. Controlla la connessione host e riprova.",
    historyChangedFailure:
      "La chat è cambiata durante la ricerca. Cerca di nuovo.",
    revealFailure: "Impossibile mostrare questa corrispondenza. Riprova.",
    searching: "Ricerca…",
    loading: "Caricamento…",
    failed: "non riuscito",
    retry: "Riprova",
    title: "Trovare",
    placeholder: "Trova nel riquadro",
    close: "Chiudi Trova",
    matches: "Trova corrispondenze",
    previous: "Partita precedente",
    next: "Prossima partita",
    toggleReplace: "Attiva/disattiva la sostituzione",
    replaceWith: "Sostituisci con",
    replace: "Sostituisci",
    replaceAll: "Sostituisci tutto",
    noMatches: "Nessuna corrispondenza",
    position: "{{current}} di {{total}}",
    total: "{{total}} corrispondenze",
  },
  common: {
    bottomSheetBackdrop: "Botfondale del foglio Tom",
    back: "Indietro",
    loading: "Caricamento...",
    actions: {
      save: "Salva",
      back: "Indietro",
      cancel: "Annulla",
      close: "Chiudi",
      copy: "Copia",
      copyLine: "Copia riga",
      dismiss: "Chiudi",
      reload: "Ricaricare",
      retry: "Riprova",
      search: "Cerca",
      select: "Selezionare",
      selectAll: "Seleziona tutto",
      details: "Dettagli",
    },
    placeholders: {
      search: "Ricerca...",
    },
    empty: {
      noResults: "Nessun risultato trovato",
      noOptionsMatchSearch: "Nessuna opzione corrisponde alla tua ricerca.",
    },
    states: {
      loading: "Caricamento...",
      starting: "Di partenza...",
      copied: "Copiato",
      copiedLabel: "Copiato {{label}}",
      downloadComplete: "Scaricamento completato",
      downloadFailed: "Download non riuscito",
    },
    errors: {
      error: "Errore",
      unableToSave: "Impossibile salvare",
      unableToCopy: "Impossibile copiare",
      nameRequired: "Il nome è obbligatorio",
      daemonUnavailable: "Demone non disponibile",
      daemonClientUnavailable: "Client demone non disponibile",
      daemonClientDisconnected: "Il client demone è disconnesso",
      noFileFound: "Nessun file trovato per {{token}}",
      folderOutsideWorkspace: "{{path}} è esterno a quest'area di lavoro",
      unexpectedDictationError:
        "Si è verificato un errore imprevisto durante la gestione della dettatura.",
      hostNotConnected: "L'host non è connesso",
    },
    connectionStatus: {
      online: "In linea",
      connecting: "Connessione",
      offline: "Non in linea",
      error: "Errore",
      idle: "Oziare",
    },
  },
  shell: {
    menu: {
      toggleSidebar: "Attiva/disattiva la barra laterale",
      open: "Apri il menu",
      close: "Chiudi menù",
    },
    commandCenter: {
      placeholder: "Cerca aree di lavoro, file e azioni...",
      placeholderWithoutFiles: "Cerca aree di lavoro e azioni...",
      filePlaceholder: "Cerca file...",
      workspacePlaceholder: "Cerca aree di lavoro...",
      actionPlaceholder: "Cerca azioni...",
      searchingFiles: "Ricerca file...",
      noMatches: "Nessuna corrispondenza",
      actions: "Azioni",
      files: "File",
      workspaces: "Spazi di lavoro",
      recentWorkspaces: "Aree di lavoro recenti",
      tabs: {
        all: "Tutti",
        workspaces: "Spazi di lavoro",
        files: "File",
        actions: "Azioni",
      },
      newAgent: "Nuovo agente",
      open: "Apri {{name}}",
      openInSidePane: "Apri {{name}} nel riquadro laterale",
      openInFocusedPane: "Apri {{name}} nel riquadro focalizzato",
      addProject: "Aggiungi progetto",
      home: "Casa",
      groupByProject: "Raggruppa per progetto",
      groupByStatus: "Raggruppa per stato",
      copyBrowserHostName: "Copia il nome host del browser",
      profileGroupLabel: "Profilo",
      profileSearchKeywords:
        "profilo applica profilo profilo agente preimpostato",
      modelGroupLabel: "Modello",
      modelSearchKeywords:
        "cambia modello cambia modello imposta modello seleziona modello",
      thinkingGroupLabel: "Pensiero",
      thinkingSearchKeywords: "ragionamento sforzo pensare pensare",
      modeGroupLabel: "Modalità",
      modeSearchKeywords: "accedere alla modalità di approvazione dei permessi",
      planModeGroupLabel: "Modalità pianificazione",
      planModeSearchKeywords:
        "pianificare la modalità di pianificazione del piano",
      fastModeGroupLabel: "Veloce",
      fastModeSearchKeywords: "alta velocità e bassa latenza",
      settingOn: "Attivato",
      settingOff: "Disattivato",
    },
  },
  composer: {
    placeholders: {
      desktop:
        "Invia un messaggio all'agente, tagga @files o utilizza /commands e /skills",
      mobile: "Messaggio, @files, /commands",
      fallback: "Messaggio...",
      terminal: "Prompt",
    },
    input: {
      accessibilityLabel: "Agente messaggi...",
      terminalAccessibilityLabel: "Richiesta del terminale",
      fullscreen: "A schermo intero",
      exitFullscreen: "Esci dallo schermo intero",
      focusHint: "{{shortcut}} per mettere a fuoco",
      addAttachment: "Aggiungi allegato",
      interruptAgent: "Agente di interruzione",
      queueMessage: "Messaggio in coda",
      sendAndInterrupt: "Invia e interrompi",
      sendAndSteer: "Invia e guida",
      sendMessage: "Invia messaggio",
      longPressToQueue: "Premi a lungo per mettere in coda",
      longPressToSendNow: "Premi a lungo per inviare adesso",
      queue: "In coda",
      send: "Invia",
    },
    cancel: {
      cancelingAgent: "Agente annullatore",
      stopAgent: "Interrompi l’agente",
      interrupt: "Interrompi",
    },
    voice: {
      enableVoiceMode: "Abilita la modalità vocale",
      voiceMode: "Modalità vocale",
      unmuteVoiceMode: "Attiva la modalità vocale",
      muteVoiceMode: "Modalità vocale disattivata",
      stopDictation: "Interrompi dettatura",
      startDictation: "Inizia la dettatura",
      unmuteVoice: "Attiva voce",
      muteVoice: "Voce muta",
      dictation: "Dettatura",
      interruptBeforeVoice:
        "Interrompere l'agente prima di avviare la modalità vocale",
    },
    queue: {
      title: "Messaggi in coda",
      edit: "Modifica messaggio in coda",
      sendNow: "Invia subito il messaggio in coda",
      cancel: "Annulla il messaggio in coda",
      paused: "Coda in pausa finché non invii un messaggio",
      sentBy: "Inviato da {{title}}",
      agentFinished: "{{title}} finito",
      agentErrored: "{{title}} ha commesso un errore",
      agentNeedsPermission: "{{title}} necessita dell'autorizzazione",
      agentClosed: "{{title}} chiuso",
      changeRequestUpdate: "PR aggiornamento",
      changeRequestUpdate_mr: "MR aggiornamento",
      switchesTo: "Passa a {{provider}}",
      attachmentCount_one: "{{count}} allegato",
      attachmentCount_other: "{{count}} allegati",
      alreadySending: "Il messaggio è già in fase di invio",
      loadFailed: "Impossibile caricare la coda",
      retry: "Riprova",
    },
    attachments: {
      addImage: "Aggiungi immagine",
      pasteImage: "Incolla l'immagine",
      addFile: "Carica file",
      addIssueOrPr: "Aggiungi problema o PR",
      addIssueOrPr_mr: "Aggiungi problema o MR",
      attachPluginSource: "Allega {{source}}",
      dropImagesHere: "Rilascia le immagini qui",
      dropFilesHere: "Rilascia i file qui",
      openImage: "Apri l'immagine allegata",
      removeAttachment: "Rimuovi l'allegato",
      removeImage: "Rimuovi l'immagine allegata",
      removeFile: "Rimuovere il file allegato",
      openGithub: "Apri {{kind}} {{number}}",
      removeGithub: "Rimuovi {{kind}} {{number}}",
      element: "Elemento",
      openBrowserElement: "Apri l'allegato dell'elemento del browser",
      removeBrowserElement: "Rimuovi l'allegato dell'elemento del browser",
      openReview: "Apri l'allegato di recensione",
      removeReview: "Rimuovi l'allegato della recensione",
      recentPrompts: "Suggerimenti recenti",
      addMedia: "Aggiungi foto o video",
    },
    errors: {
      removePluginCommandAttachments:
        "Rimuovi gli allegati per eseguire /{{command}}.",
      failedToSend: "Impossibile inviare il messaggio",
      failedToCreateAgent: "Impossibile creare l'agente",
      noHostSelected: "Nessun host selezionato",
      initialPromptRequired: "È richiesto il prompt iniziale",
      alreadyLoading: "Già in caricamento",
      uploadFailed: "Impossibile caricare il file",
      noClipboardImage:
        "Nessuna immagine negli appunti correnti. Prova a incollare dalla tastiera.",
      pasteImageFailed: "Impossibile incollare l'immagine",
      fileTooLarge: "{{fileName}} è troppo grande (massimo {{size}})",
    },
    providerSwitch: {
      switchingNextMessage: "Passaggio a {{provider}} nel messaggio successivo",
      switchingAfterTurn: "Passerà a {{provider}} dopo questo turno",
    },
    clientCommands: {
      archiveAgent: "Archivia l'agente corrente",
      freshDraft: "Archivia questo agente e inizia una nuova bozza",
      sendLater:
        "Metti in coda questo messaggio per un determinato orario o per quando l'utilizzo viene reimpostato",
      togglePet: "Mostra o nascondi l'animale galleggiante",
      hatchPet: "Fai schiudere un nuovo animale domestico da una descrizione",
      orchestration:
        "Esegui un'attività sui modelli di questo host e sugli altri tuoi dispositivi",
    },
    github: {
      searching: "Ricerca...",
      noResults: "Nessun risultato trovato",
      searchPlaceholder: "Problemi di ricerca e PRs...",
      searchPlaceholder_mr: "Problemi di ricerca e MRs...",
      title: "Allega problema o PR",
      title_mr: "Allega problema o MR",
    },
    recentPrompts: {
      title: "Suggerimenti recenti",
      searchPlaceholder: "Richieste di ricerca...",
      empty: "Nessun prompt caricato in questa conversazione",
      noMatch: "Nessuna richiesta corrispondente",
      hint: "Aggiunge testo alla bozza. Gli allegati non sono inclusi.",
    },
  },
  agentControls: {
    provider: {
      fallback: "Provider",
      select: "Seleziona il fornitore dell'agente",
    },
    thinking: {
      title: "Pensiero",
      unknown: "Sconosciuto",
      extraHigh: "Molto alta",
      select: "Seleziona l'opzione di pensiero",
      selectWithValue: "Seleziona l'opzione di pensiero ({{value}})",
    },
    model: {
      unknown: "Modello sconosciuto",
    },
    features: {
      title: "Caratteristiche",
      open: "Funzionalità dell'agente aperto",
      on: "Attivato",
      off: "Disattivato",
    },
    mode: {
      title: "Modalità",
      searchPlaceholder: "Modalità di ricerca...",
      selectWithValue: "Seleziona la modalità agente ({{value}})",
      projectGroup: "Da questo progetto",
    },
    sheet: {
      title: "Impostazioni dell'agente",
    },
    hints: {
      thinking: "Modalità di pensiero",
      model: "Cambia modello",
      mode: "Cambia modalità",
    },
  },
  agentStream: {
    empty: "Inizia a chattare con questo agente...",
    scrollToBottom: "Scorri fino in fondo",
    historyLoadFailed: "Impossibile caricare la cronologia dell'agente",
    messageCapped: "Questo messaggio è stato limitato ({{bytes}} byte).",
    permission: {
      rejectedPlan: "Piano rifiutato",
      approvedPlan: "Piano approvato",
      canceledPlan: "Piano annullato",
      plan: "Piano",
      required: "Autorizzazione richiesta",
      deny: "Negare",
      accept: "Accettare",
      implement: "Attrezzo",
      question: "Come vorresti procedere?",
      proposedPlan: "Piano proposto",
    },
  },
  agentPanel: {
    states: {
      notFound: "Agente non trovato",
      failedToLoad: "Impossibile caricare l'agente",
      reconnecting: "Riconnessione",
      updating: "Aggiornamento dei messaggi",
      loadingAgent: "Agente di caricamento",
      loadingHistory: "Caricamento cronologia agente",
      timelineSyncFailed: "Impossibile aggiornare la cronologia dell'agente.",
      timelineSyncRetrying: "Nuovo tentativo…",
      archivingTitle: "Agente di archiviazione...",
      archivingSubtitle: "Attendi mentre archiviamo questo agente.",
    },
    unavailable: {
      selectedHost: "Ospite selezionato",
      unknownHost:
        "Impossibile aprire questo agente perché {{serverLabel}} non è configurato su questo dispositivo.",
      addHost:
        "Aggiungi l'host in Impostazioni o apri un agente su un server configurato per continuare.",
      preparingSession:
        "Preparazione della sessione {{serverLabel}} in corso...",
      connecting: "Connessione a {{serverLabel}}...",
      showSoon: "Mostreremo questo agente tra un momento.",
      showWhenOnline:
        "Mostreremo questo agente una volta che l'host sarà online.",
      reconnectingTo: "Riconnessione a {{serverLabel}}...",
      showAgainWhenReachable:
        "Mostreremo nuovamente questo agente non appena l'host sarà raggiungibile.",
    },
    archived: {
      callout: "Questo agente è archiviato",
      unarchive: "Annulla l'archiviazione",
      unarchiving: "Annullamento dell'archiviazione in corso...",
    },
  },
  sessions: {
    title: "Storia",
    empty: "Nessuna sessione ancora",
    noMatches: "Nessuna sessione corrisponde",
    tooManyMatches: "Troppe corrispondenze: restringi la ricerca",
    hostLoadFailed: "{{host}}: Impossibile caricare la cronologia",
    searchPlaceholder: "Cronologia delle ricerche",
    actions: {
      loadMore: "Carica di più",
      clearSearch: "Cancella ricerca",
    },
    matchUser: "Messaggio dell'utente",
    matchAssistant: "Risposta dell'assistente",
    contentSearchPartial:
      "{{host}}: cerca le istantanee dei messaggi salvati. Potrebbe mancare parte della cronologia.",
    contentSearchUnavailable: "{{host}}: cerca solo nomi, titoli e rami.",
    contentSearchLimited:
      "{{host}}: la ricerca dei messaggi ha raggiunto il limite. Prova una ricerca più ristretta.",
  },
  waiting: {
    title: "in attesa",
    subtitle: "Chat in attesa di un orario o del ritorno dell'utilizzo",
  },
  sendLater: {
    title: "Invia più tardi",
    cancel: "Annulla",
    submit: "Pianificazione",
    scheduling: "Pianificazione...",
    whenLabel: "Quando",
    whenHint:
      "Un ritardo (2h,45m), un'ora (21:30), una data (10-12-2026) o un ripristino.",
    whenPlaceholder: "2h, 21:30, 2026-12-10 o reimpostato",
    whenInvalid: "Utilizza 2h, 21:30, 2026-12-10 o reimposta.",
    open: "Invia più tardi",
  },
  agentList: {
    fallbackTitle: "Nuova sessione",
    dateSections: {
      recent: "Recenti",
      today: "Oggi",
      yesterday: "Ieri",
      thisWeek: "Questa settimana",
      thisMonth: "Questo mese",
      older: "Più vecchio",
    },
    status: {
      initializing: "Avvio",
      idle: "Oziare",
      running: "In esecuzione",
      error: "Errore",
      closed: "Chiuso",
    },
    badges: {
      archived: "Archiviato",
      pending: "{{count}} in sospeso",
      attention: "Attenzione",
    },
    archiveSheet: {
      hostOffline: "Ospita offline",
      runningAgent:
        "Questo agente è ancora in esecuzione. L'archiviazione interromperà l'agente.",
      archive: "Archivia",
      title: "Agente d'archivio?",
      message:
        "L'archiviazione arresta questo agente e lo rimuove dagli elenchi attivi su tutti i dispositivi connessi. È inoltre possibile archiviare gli agenti secondari gestiti. La conversazione rimane salvata nelle Chat archiviate, dove puoi rimuoverla dall'archivio.",
      failed:
        "Impossibile archiviare l'agente. Controlla la connessione del computer e riprova.",
    },
  },
  message: {
    diagram: {
      diagram: "Diagramma",
      zoomIn: "Ingrandisci",
      zoomOut: "Rimpicciolisci",
      resetZoom: "Reimposta vista",
      fullscreen: "A schermo intero",
      viewSource: "Visualizza fonte",
      viewDiagram: "Visualizza il diagramma",
    },
    actions: {
      copyQuote: "Copia citazione",
      copyCode: "Copia il codice",
      copyTurn: "Copia il turno",
      copyMessage: "Copia messaggio",
      forkMenu: "Chatta su fork da qui",
      turnStats: "Statistiche di svolta",
      forkInNewTab: "Biforca in una nuova scheda",
      forkInNewWorkspace: "Fork in una nuova area di lavoro",
      forkUnavailable: "Aggiorna l'host per usarlo.",
      forkMissingWorkspace: "Questo agente non è in uno spazio di lavoro.",
      forkFailed: "Impossibile effettuare il fork della chat",
      openFile: "Apri file",
      copied: "Copiato",
      forkInNewChat: "Entra in una nuova chat",
    },
    attachments: {
      dismissImage: "Ignora immagine",
      closeImage: "Chiudi immagine",
      imageLoadFailed: "Impossibile caricare l'immagine",
      imageUnavailable: "Immagine non disponibile",
      imagePreviewUnavailable: "Anteprima dell'immagine non disponibile.",
      imagePreviewLoadFailed: "Impossibile caricare l'anteprima dell'immagine.",
      review: "Revisione",
      commentsOne: "1 commento",
      commentsMany: "{{count}} commenti",
      textAttachment: "Allegato testo",
      text: "Testo",
      file: "File",
      openInTab: "Apri nella scheda",
      openChatHistory: "Apri la cronologia della chat",
      chatHistoryTitle: "Cronologia chat",
      chatHistorySnapshot:
        "La conversazione originale non è più disponibile. Mostra la copia salvata con questo messaggio.",
      chatHistoryUnavailable: "Questa cronologia chat non è più disponibile.",
    },
    speak: {
      header: "Parlato",
    },
    activity: {
      details: "Dettagli",
    },
    dictation: {
      insecureContext:
        "Apri Amble su HTTPS o localhost per utilizzare il microfono.",
      unsupported: "La dettatura non è disponibile in questo browser.",
      noMicrophone: "Collega un microfono e riprova.",
      permissionDenied: "Consenti l'accesso al microfono e riprova.",
      startFailed: "Impossibile avviare la dettatura. Riprova.",
      paused: "Microfono interrotto. In attesa di riprendere…",
      start: "Avvia la dettatura vocale",
      cancel: "Annulla dettatura",
      retry: "Riprovare la dettatura",
      insert: "Inserisci la trascrizione",
      insertAndSend: "Inserisci la trascrizione e invia",
      failed: "Dettatura non riuscita: {{error}}",
      failedRetry: "La dettatura non è riuscita. Tocca Riprova.",
      liveStarted:
        "Dettare. Le parole appaiono nel messaggio man mano che vengono riconosciute.",
      liveDone: "La dettatura ha aggiunto {{count}} parole.",
      liveDone_one: "Dettatura aggiunta {{count}} parola.",
      liveDone_other: "La dettatura ha aggiunto {{count}} parole.",
      liveFailedKept:
        "La dettatura non è riuscita. Le parole riconosciute finora vengono mantenute nel messaggio.",
    },
    question: {
      responseFailed: "Impossibile inviare la risposta. Riprova.",
      submit: "Invia",
      next: "Prossimo",
      answerPlaceholder: "Digita la tua risposta...",
      otherPlaceholder: "Altro...",
    },
    backgroundWork: {
      heartbeat: "Battito del cuore",
      pillOne: "1 attività in background",
      pillMany: "{{count}} attività in background",
      notRunning: "Non più in esecuzione",
      dismiss: "Chiudi",
      stop: "Interrompi",
      stopping: "Arresto…",
      stopError: "Impossibile confermare l'interruzione.",
      label: "In background",
      title: "Lavoro di fondo",
      waiting: "In attesa di dettagli sul lavoro di base",
      error: "Impossibile caricare il lavoro in background",
      retry: "Riprova",
      running: "Lavoro in background in esecuzione",
      shell: "Conchiglia",
      monitor: "Monitorare",
      other: "Altro lavoro",
    },
    todo: {
      title: "Attività",
      empty: "Nessuna attività ancora.",
      tasksProgress: "{{completed}}/{{total}} attività",
      activity: {
        created: "Attività create {{count}}.",
        added: "Aggiunto",
        started: "Iniziato",
        completed: "Completato",
      },
      currentTask: "Compito attuale: {{task}}",
    },
    turnFooter: {
      workedFor: "Ha lavorato per {{duration}}",
    },
    providerSwitch: {
      switched: "Passato da {{from}} a {{to}}",
      contextSummary:
        "{{count}} elementi trasferiti ({{chars}} / {{budget}} caratteri)",
      trimmed: "Ritagliato: {{reasons}}",
      reasonTailWindow: "storia più vecchia oltre la finestra",
      reasonCharBudget: "bilancio del personaggio",
    },
    compaction: {
      loading: "Compattazione...",
      auto: "Contesto compattato automaticamente",
      manual: "Contesto compattato manualmente",
      withTokens: "Contesto compattato ({{tokens}}K token)",
      completed: "Contesto compattato",
    },
    video: {
      play: "Riproduci",
      pause: "Pausa",
      mute: "Silenzia",
      unmute: "Riattiva",
      volume: "Volume",
    },
  },
  importSession: {
    title: "Importa sessione",
    chooseHostTitle: "Importa dall'host",
    searchPlaceholder: "Cerca sessioni...",
    scope: {
      host: "Sessioni su {{host}}",
      workspace: "Questo spazio di lavoro",
    },
    filters: {
      all: "Tutti",
    },
    status: {
      connectHost: "Connettiti a un host per importare sessioni",
      updateHost: "Aggiorna l'host per importare le sessioni.",
      noProviders: "Nessun provider importabile è abilitato.",
      loading: "Caricamento sessioni recenti...",
      failedProvider: "Impossibile caricare {{provider}} sessioni",
      failedImport: "Impossibile importare la sessione selezionata.",
    },
    actions: {
      refresh: "Aggiorna le sessioni",
      showAll: "Mostra tutto",
      loadMore: "Carica di più",
    },
    preview: {
      untitledSession: "Sessione senza titolo",
      noPrompt: "Nessuna anteprima immediata",
    },
    empty: {
      noRecent: "Nessuna sessione recente da importare.",
      noMatches: "Nessuna sessione corrisponde alla tua ricerca.",
      alreadyImported: "Tutte le sessioni recenti sono già importate.",
      noProviderSessions: "Nessuna {{provider}} sessione trovata.",
    },
    row: {
      importing: "Importazione...",
    },
    providerSessions: "Sessioni dell'agente",
    handoff: {
      openExport: "Apri il file di esportazione",
      searchConversations: "Cerca i titoli delle conversazioni",
      exportLoaded_one:
        "{{name}} · {{count}} conversazione pronta per essere rivista",
      exportLoaded_other:
        "{{name}} · {{count}} conversazioni pronte per essere riviste",
      ignoredFiles_one: "{{count}} file non correlato omesso.",
      ignoredFiles_other: "{{count}} file non correlati omessi.",
      exportLoaded:
        "{{name}} · {{count}} conversazioni pronte per essere riviste",
      ignoredFiles: "{{count}} file non correlati omessi.",
      title: "File o testo",
      hint: "Porta una conversazione da ChatGPT, Claude o un'altra app. Incolla il testo della chat o la conversazione esportata JSON, quindi rivedilo prima di continuare.",
      source: "Applicazione di chat originale",
      input: "Testo della conversazione o JSON",
      inputPlaceholder:
        "Incolla una conversazione o il JSON dall'esportazione dei dati",
      review: "Rivedi la conversazione",
      conversation: "Scegli una conversazione",
      showMessage: "Visualizza il messaggio completo",
      hideMessage: "Nascondi il messaggio completo",
      contextSource: "Contesto da {{source}}",
      textOnly:
        "È incluso solo il testo della conversazione. Immagini, file, output dello strumento e rami alternativi non vengono trasferiti.",
      truncated:
        "Questa anteprima include solo i caratteri {{limit}} più recenti. Rivedi o modifica il contesto esatto di seguito prima di continuare.",
      omittedConversations:
        "{{count}} conversazioni non avevano testo supportato e sono state saltate.",
      context: "Contesto da inviare",
      contextRequired:
        "Aggiungi il contesto della conversazione prima di continuare.",
      requestRequired: "Descrivi il passaggio successivo prima di continuare.",
      project: "Progetto",
      chooseProject: "Scegli un progetto",
      noProjects:
        "Aggiungi o apri un progetto su questo computer per continuare con questo contesto.",
      provider: "Continua a utilizzare",
      chooseProvider: "Scegli il software dell'agente",
      noProviders:
        "Connetti il ​​software dell'agente in AI e agenti per continuare.",
      loadingProviders: "Verifica del software dell'agente disponibile…",
      providerUnavailable:
        "Il software dell'agente selezionato non è disponibile. Riconnettiti o scegline un altro.",
      projectUnavailable:
        "Il progetto selezionato non è disponibile. Riconnettiti o scegline un altro.",
      nextRequest: "Cosa ti piacerebbe fare dopo?",
      requestPlaceholder: "Descrivi il prossimo passo per questo progetto",
      newSession:
        "Ciò crea una nuova sessione utilizzando l'account configurato e le approvazioni dell'agente selezionato. Non riprende la chat web originale.",
      continue: "Continua con questo contesto",
      creating: "Creazione sessione…",
      sources: {
        chatgpt: "ChatGPT",
        claude: "Claude",
        other: "Un'altra applicazione",
      },
      errors: {
        empty: "Incolla una conversazione da rivedere.",
        fileTooLarge:
          "Questo file supera i 20 MB. Scegli un'esportazione più piccola o incolla una conversazione.",
        invalidArchive:
          "Impossibile leggere questo ZIP. Exportalo di nuovo o scegli il file di conversazione JSON.",
        unsafeArchive:
          "Questo ZIP contiene percorsi o voci non supportati. Scegli invece il file di conversazione JSON.",
        archiveTooLarge:
          "Questo ZIP supera i limiti di importazione. Scegli un'esportazione più piccola o un file di conversazione.",
        unsupportedFile:
          "Scegli un'esportazione di conversazione JSON, di testo o ZIP.",
        readFailed:
          "Impossibile aprire il file. Sceglilo di nuovo o incolla la conversazione.",
        tooLarge:
          "Utilizza un'esportazione più piccola o incolla una conversazione (fino a 2 milioni di caratteri e 500 conversazioni).",
        invalidJson:
          "Questo JSON è incompleto o non valido. Incolla la conversazione completa JSON o il testo della chat.",
        unsupported:
          "Non è stato trovato alcun testo di conversazione supportato. Incolla il testo della chat, la conversazione ChatGPT JSON o la conversazione Claude JSON.",
        ambiguousBranch:
          "Impossibile determinare il ramo della conversazione ChatGPT. Incolla invece il testo della conversazione.",
        createFailed:
          "Impossibile creare la sessione. Controlla la connessione e riprova; riprovare il contesto invariato riutilizza la stessa richiesta.",
        contextTooLarge:
          "Riduci il contesto a 24.000 caratteri prima di continuare.",
        requestTooLarge:
          "Riduci la richiesta successiva a 8.000 caratteri prima di continuare.",
      },
    },
    archived: {
      title: "Amble storia",
      open: "Apri {{title}}",
      hint: "Chat che hai archiviato. Aprendone uno lo si mostra com'era; non viene inviato nulla.",
      loading: "Caricamento chat archiviate…",
      failed: "Impossibile caricare le chat archiviate.",
      empty: "Nessuna chat archiviata.",
      noMatches: "Nessuna chat archiviata corrisponde.",
    },
    hidden: {
      title: "Agenti nascosti",
      hint: "Agenti nascosti dall'elenco dell'area di lavoro. Aprendone uno lo si mostra com'era; non viene inviato nulla.",
      loading: "Caricamento agenti nascosti…",
      failed: "Impossibile caricare gli agenti nascosti.",
      empty: "Nessun agente nascosto.",
      noMatches: "Nessun agente nascosto corrisponde.",
    },
    historyFilters: {
      archived: "Chat archiviate",
    },
    addAll: {
      action: "Aggiungi tutte le {{provider}} chat",
      hint: "Aggiunge ogni chat {{provider}} salvata su questo computer, con la relativa cartella di progetto. Non viene inviato nulla.",
      added_one: "{{count}} conversazione aggiunta a Amble.",
      added_other: "{{count}} conversazioni aggiunte a Amble.",
      failed_one: "Impossibile aggiungere la conversazione {{count}}.",
      failed_other: "Impossibile aggiungere {{count}} conversazioni.",
      stop: "Interrompi l'importazione",
      resume: "Riprovare l'importazione",
      states: {
        discovering: "Ricerca delle conversazioni salvate…",
        adding: "Aggiunta di conversazioni…",
        complete: "Cronologia disponibile aggiunta",
        stopped: "L'importazione è stata interrotta",
        failed: "Parte della storia necessita ancora di attenzione",
      },
      errors: {
        unsupported:
          "Questa app non supporta il rilevamento della cronologia salvata su questo computer. Le sue conversazioni Amble esistenti rimangono disponibili nella cronologia Amble.",
        discovery:
          "Non è stato possibile leggere la storia. Controlla la connessione di questo computer e la configurazione dell'app, quindi riprova.",
        import:
          "Impossibile aggiungere alcune conversazioni. Le tue importazioni riuscite vengono salvate; riprovare a continuare con ciò che rimane.",
        incomplete:
          "L'host ha restituito conversazioni già elaborate. Il rilevamento non ha potuto confermare il completamento. Aggiorna la connessione host e riprova.",
      },
    },
    webApps: {
      chatgptUnavailable:
        "L'accesso a ChatGPT non fornisce a Amble l'accesso alla cronologia e ai progetti della chat web o dell'app. È possibile aggiungere Codex sessioni su questo computer scegliendo Codex.",
      claudeUnavailable:
        "Amble non può leggere automaticamente Claude chat e progetti web o app tramite una connessione con cronologia personale supportata. Claude Le sessioni di codice su questo computer possono essere aggiunte scegliendo Claude Codice.",
    },
    bulk: {
      done: "Fatto",
      selected_one: "{{count}} selezionato",
      selected_other: "{{count}} selezionato",
      selectAllShown: "Seleziona tutto mostrato",
      clear: "Chiara",
      import_one: "Importa {{count}} sessione",
      import_other: "Importa {{count}} sessioni",
      importing: "Importazione di {{completed}} di {{total}}...",
      stop: "Interrompi",
      retryFailed_one: "Riprova {{count}} non riuscita",
      retryFailed_other: "Riprova {{count}} non riuscita",
      finished: "Importato {{imported}} di {{total}}",
      failed_one: "{{count}} non è riuscito",
      failed_other: "{{count}} non è riuscito",
      stopped: "Interrotto",
    },
    continuationHint:
      "Scegli una sessione salvata su questo computer. Continuando utilizza il software agente originale e l'account disponibile.",
    fromLink: "Dal collegamento",
    recoveryHint:
      "Importa nuovamente una sessione archiviata per ripristinarne la conversazione.",
  },
  workspace: {
    route: {
      loading: "Caricamento dell'area di lavoro",
      connecting: "Connessione",
      hostOffline: "{{hostName}} è offline",
      cannotReachHost: "Impossibile raggiungere {{hostName}}",
      hostStatus: "Stato dell'ospite: {{status}}",
      needsHostUpgrade:
        "Aggiorna il tuo host per ripristinare questo spazio di lavoro",
      manageHost: "Gestisci ospite",
      recovery: {
        archivedTitle: "Area di lavoro archiviata",
        restoreDescription:
          "Ripristina {{workspaceName}} per tornare ai suoi agenti. Il suo albero di lavoro utilizzerà il ramo {{branch}}.",
        restoreWithoutBranchDescription:
          "Ripristina {{workspaceName}} per tornare ai suoi agenti.",
        unarchiveDescription:
          "{{workspaceName}} è archiviato. Annulla l'archiviazione per aprirlo di nuovo.",
        restoreAction: "Ripristinare",
        unarchiveAction: "Annulla l'archiviazione",
        restoringTitle: "Ripristino dello spazio di lavoro",
        restoringAction: "Ripristino...",
        unavailableTitle: "Spazio di lavoro non disponibile",
        checkFailedTitle: "Impossibile controllare l'area di lavoro",
      },
    },
    hoverCard: {
      scriptsAccessibility: "Script dell'area di lavoro",
      copyPath: "Copia percorso",
      copyBranchName: "Copia il nome del ramo",
      copied: "Copiato",
    },
    linkActions: {
      openInPaseo: "Apri tra Amble",
      openInDefaultBrowser: "Apri nel browser predefinito",
      copyLink: "Copia link",
      linkCopiedLabel: "Collegamento",
    },
    fileActions: {
      revealInFiles: "Rivela nei file",
      openInDefaultApp: "Apri nell'app predefinita",
      pathCopiedLabel: "Sentiero",
      relativePathCopiedLabel: "Percorso relativo",
      openInDefaultAppFailed: "Impossibile aprire il file nell'app predefinita",
      outsideWorkspace: "Questo file è esterno all'area di lavoro",
      notFoundInFiles: "File non trovato in File",
      openFile: "Apri file",
      openIn: "Apri tra {{target}}",
      openToSide: "Aperto lateralmente",
      copyPath: "Copia percorso",
      copyRelativePath: "Copia il percorso relativo",
      revealIn: "Rivela in {{target}}",
      download: "Scaricamento",
      addToChat: "Aggiungi alla chat",
      moreActions: "Più azioni",
      newFile: "Nuovo fascicolo",
      newFolder: "Nuova cartella",
      collapseFolder: "Comprimi cartella",
      rename: "Rinomina",
      duplicate: "Duplica",
      revert: "Annulla modifiche",
      delete: "Elimina",
      confirmDelete: {
        fileTitle: "Eliminare il file?",
        folderTitle: "Eliminare la cartella?",
        message: '"{{name}}" verrà eliminato definitivamente.',
        confirm: "Elimina",
        cancel: "Annulla",
      },
      confirmRevert: {
        title: "Eliminare le modifiche?",
        message:
          'Le modifiche a "{{name}}" verranno eliminate definitivamente.',
        confirm: "Scarta",
        cancel: "Annulla",
        failed: "Impossibile eliminare le modifiche",
      },
      openWithDefault: "Apri con l'applicazione predefinita",
    },
    fileExplorer: {
      selection: {
        select: "Seleziona i file",
        open: "Apri selezionato ({{count}})",
        cancel: "Annulla",
        hint: "Seleziona i file da aprire insieme.",
      },
      search: {
        modes: {
          files: "File",
          text: "Cerca testo",
        },
        placeholders: {
          all: "Cerca",
          files: "Trova un file...",
          text: "Trova testo nei file...",
        },
        accessibility: {
          searchAll: "Cerca nomi di file e contenuti salvati",
          matchCase: "Caso di corrispondenza",
          matchWholeWord: "Abbina la parola intera",
          regex: "Utilizza l'espressione regolare",
          searchFilenames: "Cerca nomi di file",
          searchText: "Cerca testo nei file",
          clearQuery: "Cancella ricerca",
          clearScope: "Cancella ambito di ricerca",
        },
        scope: {
          label: "Ricerca nell'ambito di un file o di una cartella",
          wholeWorkspace: "Intero spazio di lavoro",
          chip: "Ambito: {{path}}",
        },
        states: {
          namesUnavailable:
            "La ricerca del nome file non è disponibile. Ricerca contenuto completata.",
          contentsUnavailable:
            "La ricerca del contenuto non è disponibile. Ricerca nome file completata.",
          searching: "Ricerca...",
          empty: "Nessun risultato",
          hostUpdate: "Aggiorna l'host per cercare i file",
          error: "Ricerca non disponibile. Aggiorna e riprova.",
        },
        status: {
          results: "{{count}} risultati",
          truncated: "limite raggiunto; restringi la ricerca",
          skipped: "{{count}} voci saltate nelle ricerche",
        },
      },
      filter: {
        placeholder: "Cerca file",
        clear: "Cancella ricerca",
        loading: "Ricerca file...",
        empty: "Nessun file corrispondente",
      },
      sort: {
        name: "Nome",
        modified: "Modificato",
        size: "Dimensione",
      },
      context: {
        size: "Dimensione",
        modified: "Modificato",
      },
      actions: {
        back: "Indietro",
        retry: "Riprova",
        refresh: "Aggiorna i file",
        refreshing: "Aggiornamento dei file",
        hideHiddenFiles: "Nascondi i file nascosti",
        showHiddenFiles: "Mostra file nascosti",
      },
      empty: {
        noFiles: "Nessun file",
        noVisibleFiles: "Nessun file visibile",
      },
      states: {
        unavailable: "L'area di lavoro non è disponibile",
        loading: "Caricamento file...",
      },
      errors: {
        failedToListDirectory: "Impossibile elencare la directory",
        createFailed: "Impossibile creare la voce",
        renameFailed: "Impossibile rinominare la voce",
        duplicateFailed: "Impossibile duplicare la voce",
        revealFailed: "Impossibile rivelare l'ingresso",
        deleteFailed: "Impossibile eliminare la voce",
      },
      draft: {
        filePlaceholder: "Nome del file",
        folderPlaceholder: "Nome della cartella",
      },
    },
    setup: {
      updateHost:
        "Aggiorna l'host per visualizzare i dettagli di configurazione dell'area di lavoro",
      descriptor: {
        label: "Configurazione",
        completed: "Configurazione completata",
        failed: "L'installazione non è riuscita",
        workspace: "Configurazione dell'area di lavoro",
        blocked: "Installazione bloccata",
      },
      status: {
        running: "In esecuzione",
        completed: "Completato",
        failed: "non riuscito",
        waiting: "In attesa dell'output di configurazione",
        blocked: "Bloccato",
      },
      waiting: "Configurazione dell'area di lavoro...",
      blocked: {
        title: "L'installazione non è stata eseguita",
        description:
          "Questo PR proviene da {{repository}}, un repository diverso. La sua configurazione e i suoi script potrebbero eseguire codice che non hai esaminato.",
        run: "Esegui la configurazione",
        runFailed: "Impossibile eseguire la configurazione dell'area di lavoro",
      },
      empty: {
        noCommands:
          "Nessun comando di installazione eseguito per questa area di lavoro.",
      },
      accessibility: {
        noCommands:
          "Nessun comando di installazione eseguito per questa area di lavoro",
        log: "Registro di configurazione dell'area di lavoro",
      },
      log: {
        noOutput: "Nessuna uscita",
      },
    },
    browser: {
      unavailable: {
        title: "Il browser è solo desktop",
        subtitle:
          "Apri questo spazio di lavoro in Electron per utilizzare il browser integrato.",
      },
      session: "Sessione del browser {{browserId}}",
      profiles: {
        default: "predefinito",
        label: "Profilo del browser: {{profile}}",
        newProfile: "Nuovo profilo",
        createProfile: "Crea profilo",
        namePlaceholder: "Nome del profilo",
        creating: "Creazione...",
        create: "Crea",
        duplicateName: "Esiste già un profilo con questo nome",
        reservedName: "Questo nome è riservato",
        invalidName: "Utilizza fino a 80 caratteri",
        notFound: "Profilo non trovato",
        saveFailed: "Impossibile salvare il profilo",
        attachFailed: "Impossibile aprire il profilo del browser",
      },
      controls: {
        back: "Indietro",
        forward: "Inoltrare",
        stopLoading: "Smetti di caricare",
        refresh: "Aggiorna",
        browserUrl: "Navigatore URL",
        enterUrl: "Inserisci URL",
        openDevTools: "Apri gli strumenti di sviluppo del browser",
        cancelSelector: "Annulla il selettore dell'elemento",
        annotateElement: "Annota elemento",
        screenshotElement: "Elemento schermata",
        screenshotCopied: "Screenshot copiato negli appunti",
        elementCopied: "Elemento copiato negli appunti",
        screenshotFailed: "Impossibile copiare lo screenshot",
        selectorLoading:
          "Attendi il completamento del caricamento della pagina",
        selectorFailed: "Impossibile avviare il selettore degli elementi",
        visualControls: "Controlli visivi",
        visualControlsSurface: "Anteprima del browser",
        visualControlsCopied: "Set di modifiche visive copiato",
        visualControlsElementUnavailable:
          "L'anteprima dal vivo non può raggiungere l'elemento selezionato qui; l'insieme di modifiche rimane di sola esportazione.",
      },
      annotate: {
        title: "Annota elemento",
        placeholder: "Messaggio all'agente su questo elemento...",
        submit: "Allega",
        cancel: "Annulla",
      },
      devices: {
        label: "Dimensioni del dispositivo",
        responsive: "Reattivo",
      },
      errors: {
        failedToLoad: "Impossibile caricare la pagina",
        invalidUrl: "Browser non valido URL",
        unsupportedProtocol:
          "Browser non supportato bloccato URL: {{protocol}}",
      },
      routing: {
        tooltipHost:
          "Sfogliando {{hostName}}. Fare clic per navigare localmente.",
        tooltipLocal:
          "Navigazione locale. Fare clic per sfogliare {{hostName}}.",
        switchToLocal: "Cambia il routing del browser da {{hostName}} a Locale",
        switchToHost: "Cambia il routing del browser da Locale a {{hostName}}",
      },
      proxy: {
        connecting: "Connessione a {{hostName}}...",
        reconnecting: "Riconnessione a {{hostName}}...",
        updateTitle: "Aggiorna {{hostName}} per esplorare questo host",
        updateDescription:
          "Questo host non supporta ancora il proxy del browser.",
        offlineTitle: "{{hostName}} è offline",
        offlineDescription:
          "Attendi che l'host si ricolleghi o navighi localmente.",
        errorTitle: "Impossibile connettere il proxy del browser",
        browseLocally: "Sfoglia localmente",
      },
    },
    terminal: {
      hostDisconnected: "L'host non è connesso",
      updateHost:
        "Aggiorna l'host per utilizzare il renderer del terminale nativo.",
      restoreRequiresUpdate: "Aggiorna l'host per visualizzare i terminali.",
      unableToSubscribe: "Impossibile iscriversi al terminale",
      fileUploaded: "File caricato",
      pasteFileFailed: "Impossibile incollare il file: {{reason}}",
      uploadingFile: "Caricamento file…",
      connected: "Connesso",
      connecting: "Connessione...",
      connectionError: "Errore di connessione",
    },
    sheet: {
      openAsTab: "Apri come scheda",
    },
    tabs: {
      loading: "Caricamento...",
      modified: "Modifiche non salvate",
      loadingAgentTitle: "Titolo dell'agente di caricamento",
      fallback: {
        newAgent: "Nuovo agente",
        setup: "Configurazione",
        workspaceSetup: "Configurazione dell'area di lavoro",
        terminal: "Terminale",
        browser: "Navigatore",
        agent: "Agente",
        workspace: "Spazio di lavoro",
        tasks: "Attività",
        remoteDesktop: "Desktop remoto",
        preview: "Anteprima",
        localApps: "Desktop remoto",
      },
      switcher: {
        trigger: "Cambia scheda ({{count}} aperto)",
        title: "Schede dell'area di lavoro",
        searchPlaceholder: "Schede di ricerca",
      },
      menu: {
        openFor: "Apri il menu per {{label}}",
        copyResumeCommand: "Copia il comando di ripresa",
        copyAgentId: "Copia ID agente",
        copyTerminalId: "Copia l'ID del terminale",
        copyFilePath: "Copia il percorso del file",
        rename: "Rinomina",
        closeAbove: "Chiudi le schede sopra",
        closeBelow: "Chiudi le schede qui sotto",
        closeLeft: "Vicino a sinistra",
        closeRight: "Vicino a destra",
        closeOthers: "Chiudi le altre schede",
        moveToMain: "Passa al pannello principale",
        reloadAgent: "Ricarica l'agente",
        reloadAgentTooltip:
          "Ricarica l'agente per aggiornare competenze, MCPo stato di accesso.",
        close: "Chiudi",
        renameTerminal: "Rinominare il terminale",
        renameAgent: "Rinomina agente",
        archiveAgent: "Agente di archivio",
        closeFinishedAgents: "Archivia gli agenti finiti",
        reattachPanels: "Riattaccare",
        moveToNewWindow: "Passa a una nuova finestra",
        muteTab: "Scheda Disattiva",
        unmuteTab: "Scheda Attiva audio",
        stopTerminal: "Arrestare e chiudere il terminale",
      },
      actions: {
        newTab: "Nuova scheda",
        newAgent: "Nuovo agente",
        newTerminal: "Nuovo terminale",
        preparingTerminal: "Preparazione della scheda terminale",
        preparingTerminalTooltip: "Preparazione del terminale...",
        newBrowser: "Nuovo navigatore",
        maximizePane: "Riquadro Ingrandisci",
        restorePane: "Riquadro Ripristina",
        closePane: "Chiudi riquadro",
        exitFocusMode: "Uscire dalla modalità di messa a fuoco",
        splitRight: "Riquadro diviso a destra",
        splitDown: "Riquadro diviso verso il basso",
        changes: "Cambiamenti",
        files: "File",
        pullRequest: "Richiesta pull",
        terminalProfilesMenu: "Profili terminali",
        editTerminalProfiles: "Modifica profili",
        preview: "Anteprima",
      },
      explorerSidebar: {
        open: "Apri la barra laterale di Explorer",
        close: "Chiudi la barra laterale di Explorer",
        toggle: "Attiva/disattiva la barra laterale di Explorer",
        changes: "Cambiamenti",
        files: "File",
        agents: "Agenti",
        moveLeft: "Sposta Explorer a sinistra",
        moveRight: "Sposta Explorer a destra",
        automaticPlacement: "Utilizza il posizionamento automatico",
      },
      toasts: {
        copyFailed: "Copia non riuscita",
        agentIdCopiedLabel: "ID dell'agente",
        terminalIdCopiedLabel: "Identificativo del terminale",
        resumeCommandCopiedLabel: "riprendere il comando",
        resumeIdUnavailable: "ID curriculum non disponibile",
        resumeCommandUnavailable: "Comando di ripresa non disponibile",
        reloadingAgent: "Agente di ricarica...",
        reloadedAgent: "Agente ricaricato",
        reloadedAgentHistoryDiverged:
          "Agente ricaricato, ma la cronologia del provider non corrisponde a questa chat, quindi non è stata sincronizzata",
        failedToReloadAgent: "Impossibile ricaricare l'agente",
        failedToCloseAgent: "Impossibile chiudere l'agente",
        failedToReattach:
          "Impossibile riattaccare i pannelli. Mantieni aperta la finestra originale e riprova.",
        cannotReattach:
          "Salva tutti i pannelli non salvati e chiudi le anteprime native prima di ricollegarli.",
        failedToMove:
          "Impossibile spostare la scheda. Rimane nella finestra originale.",
      },
      confirmations: {
        close: "Chiudi",
        cancel: "Annulla",
        archive: "Archivia",
        unsavedTitle: "Modifiche non salvate",
        unsavedMessage:
          "Questa scheda contiene modifiche che non sono state salvate. Chiudendolo, la bozza verrà eliminata.",
        closeWithoutSaving: "Chiudi senza salvare",
        closePaneTitle: "Chiudere il riquadro?",
        bulkUnsaved:
          "Le schede {{count}} presentano modifiche non salvate. La chiusura eliminerà quelle bozze.",
        closeTerminalTitle: "Chiudere il terminale?",
        closeTerminalMessage:
          "Qualsiasi processo in esecuzione in questo terminale verrà interrotto immediatamente.",
        archiveRunningAgentTitle: "Archiviare l'agente in esecuzione?",
        archiveRunningAgentMessage:
          "Questo agente è ancora in esecuzione. L'archiviazione interromperà l'agente e chiuderà la scheda.",
        closeTabsLeftTitle: "Chiudere le schede a sinistra?",
        closeTabsRightTitle: "Chiudere le schede a destra?",
        closeOtherTabsTitle: "Chiudere altre schede?",
        bulk: {
          all: "Ciò archivierà {{agents}} agente/i, chiuderà {{terminals}} terminale/i e chiuderà {{tabs}} scheda/e. Qualsiasi processo in esecuzione in un terminale chiuso verrà interrotto immediatamente.",
          agentsAndTerminals:
            "Ciò archivierà {{agents}} agente/i e chiuderà {{terminals}} terminale/i. Qualsiasi processo in esecuzione in un terminale chiuso verrà interrotto immediatamente.",
          terminalsAndTabs:
            "Questa operazione chiuderà i terminali {{terminals}} e le schede {{tabs}}. Qualsiasi processo in esecuzione in un terminale chiuso verrà interrotto immediatamente.",
          agentsAndTabs:
            "Ciò archivierà {{agents}} agente/i e chiuderà {{tabs}} scheda/e.",
          terminals:
            "Questo chiuderà i terminali {{terminals}}. Qualsiasi processo in esecuzione in un terminale chiuso verrà interrotto immediatamente.",
          tabs: "Questa operazione chiuderà le schede {{tabs}}.",
          agents: "Questo archivierà {{agents}} agente(i).",
        },
        stopTerminalConfirm: "Fermati e chiudi",
        closeFinishedAgentsTitle: "Archiviare gli agenti finiti?",
      },
    },
    header: {
      actions: {
        workspaceActions: "Azioni dell'area di lavoro",
        workspaceActionsUnhealthy:
          "Azioni dell'area di lavoro, un servizio non è integro",
        newAgent: "Nuovo agente",
        newTerminal: "Nuovo terminale",
        newBrowser: "Nuova scheda del browser",
        importSession: "Importa sessione",
        copyPath: "Copia il percorso dell'area di lavoro",
        copyBranchName: "Copia il nome del ramo",
        showSetup: "Mostra configurazione",
        publish: "Pubblicare",
        shareApp: "Condividi l'app",
        dependencyAlerts: "Avvisi di dipendenza",
        changes: "Cambiamenti",
        openInEditor: "Apri nell'editor",
        publishDeploy: "Pubblica e distribuisci",
        deploy: "Distribuire",
      },
      toasts: {
        workspacePathUnavailable:
          "Il percorso dell'area di lavoro non è ancora disponibile",
        branchNameUnavailable: "Nome della filiale non disponibile",
        terminalQueued:
          "Preparazione dell'area di lavoro, apertura del terminale quando pronto...",
        workspacePathCopiedLabel: "Percorso dell'area di lavoro",
        branchNameCopiedLabel: "Nome della filiale",
      },
    },
    scripts: {
      title: "Script",
      actions: {
        copyUrl: "Copia URL",
        openService: "Visualizza il servizio",
        restart: "Ricomincia",
        run: "Esegui",
        stop: "Interrompi",
        view: "Visualizza nel terminale",
      },
      accessibility: {
        trigger: "Script dell'area di lavoro",
        openService: "Visualizza il servizio {{scriptName}}.",
        viewTerminal: "Visualizza il terminale {{scriptName}}.",
        runScript: "Esegui lo script {{scriptName}}.",
        stopScript: "Interrompi {{scriptName}}",
        restartScript: "Riavvia {{scriptName}}",
        copyUrl: "Copia {{scriptName}} URL",
        openTunnelUrl: "Apri {{scriptName}} tunnel URL",
        copyTunnelUrl: "Copia {{scriptName}} tunnel URL",
        stopTunnel: "Arresta il tunnel {{scriptName}}.",
        tunnel: "{{scriptName}} tunnel",
        script: "{{scriptName}} sceneggiatura",
      },
      tunnel: {
        title: "Tunnel",
        connecting: "Connessione...",
        reconnecting: "Riconnessione...",
        ephemeralNote: "Temporaneo URL",
        openUrl: "Tunnel aperto URL",
        copyUrl: "Copia tunnel URL",
        stop: "Fermare il tunnel",
        loadingProviders: "Controllo dei fornitori di tunnel in corso...",
        noProviders: "Nessun fornitore di tunnel disponibile.",
        providersLoadFailed: "Impossibile caricare i provider del tunnel.",
        retry: "Riprova",
        openFailed: "Impossibile aprire il tunnel per {{scriptName}}",
        stopFailed: "Impossibile arrestare il tunnel per {{scriptName}}",
        errorFallback: "Il tunnel è fallito.",
        unavailable: "Non disponibile",
      },
      states: {
        exitCode: "esci {{code}}",
        startFailed: "Impossibile avviare {{scriptName}}",
        stopFailed: "Impossibile arrestare {{scriptName}}",
        running: "In esecuzione",
        runningCount: "{{count}} in esecuzione",
      },
    },
    tree: {
      showFolderTree: "Mostra l'albero delle cartelle",
      hideFolderTree: "Nascondi l'albero delle cartelle",
    },
    git: {
      actions: {
        moreOptions: "Più opzioni",
        moreActions: "Più azioni",
        commit: {
          label: "Impegnarsi",
          pending: "Impegnarsi...",
          success: "Impegnato",
          tooltip: "Mette in scena tutte le modifiche",
        },
        pull: {
          label: "Tiro",
          pending: "Tirando...",
          success: "Tirato",
        },
        push: {
          label: "Spingere",
          pending: "Spingendo...",
          success: "Spinto",
        },
        pullAndPush: {
          label: "Tirare e spingere",
          pending: "Tirare e spingere...",
          success: "Tirato e spinto",
        },
        viewPr: "Visualizza PR",
        viewPr_mr: "Visualizza MR",
        createPr: {
          label: "Crea PR",
          pending: "Creazione PR...",
          success: "PR Creato",
          label_mr: "Crea MR",
          pending_mr: "Creazione di MR...",
          success_mr: "MR Creato",
        },
        mergeBranch: {
          label: "Unisci localmente",
          pending: "Fusione...",
          success: "Uniti",
        },
        mergeFromBase: {
          label: "Aggiornamento da {{baseRef}}",
          pending: "Aggiornamento...",
          success: "Aggiornato",
        },
        archive: {
          label: "Archiviare l'area di lavoro",
          pending: "Archiviazione...",
          success: "Archiviato",
        },
        mergePr: {
          squash: "Unisci PR (zucca)",
          merge: "Unisci PR (unisci)",
          rebase: "Unisci PR (ribase)",
          pending: "Unione PR...",
          success: "PR si sono fusi",
          squash_mr: "Unisci MR (zucca)",
          merge_mr: "Unisci MR (unisci)",
          rebase_mr: "Unisci MR (ribase)",
          pending_mr: "Unione MR...",
          success_mr: "MR si sono fusi",
        },
        autoMerge: {
          enableSquash: "Unione automatica (schiaccia)",
          enableMerge: "Unione automatica (unione)",
          enableRebase: "Unione automatica (ribase)",
          enabled: "Unione automatica abilitata",
          enabling: "Abilitazione dell'unione automatica...",
          disabling: "Disattivazione dell'unione automatica...",
          disabled: "Unione automatica disabilitata",
        },
        unavailable: {
          viewPrNoForge:
            "La visualizzazione {{noun}} non è disponibile al momento perché {{brand}} non è connesso",
          pullNoRemote:
            "Pull non è disponibile qui perché questo ramo non è ancora connesso a un telecomando",
          pullDirty:
            "Il pull non è disponibile mentre sono presenti modifiche locali, quindi esegui prima il commit o l'archiviazione",
          pullUpToDate:
            "Il pull non è disponibile perché questo ramo è già aggiornato",
          pushNoRemote:
            "Push non è disponibile qui perché questo ramo non è ancora connesso a un telecomando",
          pushBehind:
            "Push non è ancora disponibile perché ci sono modifiche più recenti da introdurre prima",
          pushNothing:
            "Il push non è disponibile perché non c'è nulla di nuovo da inviare",
          pushUpstreamGone:
            "Push non è disponibile perché il ramo tracciato da questo non esiste più",
          pullAndPushNoRemote:
            "Pull and push non è disponibile qui perché questo ramo non è ancora connesso a un telecomando",
          pullAndPushDirty:
            "Pull and push non è disponibile mentre sono presenti modifiche locali, quindi esegui prima il commit o l'archiviazione",
          pullAndPushNoIncoming:
            "Pull e push non è disponibile perché non ci sono modifiche in arrivo da estrarre prima",
          pullAndPushInSync:
            "Pull e push non sono disponibili perché questo ramo è già sincronizzato",
          pullAndPushNothingToPush:
            "Tira e spingi non è disponibile perché non c'è nulla di nuovo da inviare dopo aver tirato",
          createPrNoForge:
            "Crea {{noun}} non è disponibile al momento perché {{brand}} non è connesso",
          createPrNoCommits:
            "Crea PR non è disponibile perché questo ramo non ha ancora nuovi commit",
          mergeNoBase:
            "L'unione non è disponibile perché non è stato possibile determinare il ramo base",
          mergeDirty:
            "L'unione non è disponibile mentre sono presenti modifiche locali, quindi esegui prima il commit o l'archiviazione",
          mergeNothing:
            "L'unione non è disponibile perché questo ramo non ha ancora nulla di nuovo da unire",
          updateNoBase:
            "L'aggiornamento non è disponibile perché non è stato possibile determinare il ramo di base",
          updateDirty:
            "L'aggiornamento non è disponibile mentre sono presenti modifiche locali, quindi esegui prima il commit o l'archiviazione",
          updateCurrent:
            "L'aggiornamento non è disponibile perché questo ramo è già aggiornato con {{baseRef}}",
          mergePrNoGithub:
            "Unisci PR non è disponibile al momento perché GitHub non è connesso",
          archiveNotWorktree:
            "L'archivio non è disponibile qui perché questo spazio di lavoro non è stato creato come albero di lavoro Amble.",
          mergePrNoForge:
            "Unisci {{noun}} non è disponibile al momento perché {{brand}} non è connesso",
          mergePrMissing:
            "Unisci PR non è disponibile perché non esiste ancora una richiesta pull",
          mergePrDraft:
            "Unisci PR non è disponibile perché la richiesta pull è ancora una bozza",
          mergePrMerged:
            "Unisci PR non è disponibile perché la richiesta pull è già unita",
          mergePrClosed:
            "L'unione PR non è disponibile perché la richiesta pull è chiusa",
          mergePrConflicts:
            "L'unione PR non è disponibile perché la richiesta pull presenta conflitti",
          mergePrQueue:
            "Unisci PR non è disponibile qui perché questo repository utilizza una coda di unione",
          mergePrNotReady:
            "L'unione {{noun}} non è disponibile finché {{brand}} non segnala che {{noun}} è pronto per l'unione",
          autoMergeCannotDisable:
            "L'unione automatica è abilitata, ma questo account non può disabilitarla",
        },
        toasts: {
          failedCommit: "Impegno non riuscito",
          failedPull: "Impossibile tirare",
          failedPush: "Impossibile spingere",
          failedPullAndPush: "Impossibile tirare e spingere",
          failedCreatePr: "Impossibile creare PR",
          failedMergePr: "Impossibile unire PR",
          failedEnableAutoMerge: "Impossibile abilitare l'unione automatica",
          failedDisableAutoMerge: "Impossibile disattivare l'unione automatica",
          baseRefUnavailable: "Riferimento base non disponibile",
          failedMerge: "Impossibile unire",
          failedMergeFromBase: "Impossibile unire dalla base",
        },
        archiveWarning: {
          title: 'Archivio "{{workspaceName}}"?',
          bulkTitle: "Archiviare {{count}} spazi di lavoro?",
          bulkWorkspaceReason: "{{workspaceName}}: {{reason}}",
          confirm: "Archivia",
          cancel: "Annulla",
          uncommittedChanges: "Modifiche non vincolate",
          uncommittedChangesWithDiff: "Modifiche non confermate ({{diffStat}})",
          addedLine: "{{count}} riga aggiunta",
          addedLines: "{{count}} ha aggiunto righe",
          deletedLine: "{{count}} riga eliminata",
          deletedLines: "{{count}} righe cancellate",
          unpushedCommit: "{{count}} commit non inviato",
          unpushedCommits: "{{count}} commit non inviati",
          message:
            "In questo modo si archivia l'intera chat e tutte le altre chat in quest'area di lavoro. Gli agenti e i terminali in esecuzione verranno arrestati.",
        },
      },
      diff: {
        baseBranch: {
          title: "Cambia base",
        },
        openChangesTab: "Apri la scheda Modifiche",
        openDiffTab: "Apri la scheda Differenze",
        closeChangesTab: "Chiudi la scheda Modifiche",
        jumpToFile: {
          title: "Vai al file",
        },
        binaryFile: "File binario",
        tooLarge: "Diff troppo grande per essere visualizzato",
        previewTooLargeTitle:
          "Questa differenza è troppo grande per l'anteprima",
        previewTooLargeDescription:
          "Restringi il confronto per visualizzarne l'anteprima qui",
        unified: "Differenziale unificato",
        split: "Differenza affiancata",
        switchToUnified: "Passa al differenziale unificato",
        switchToSplit: "Passa al differenziale affiancato",
        options: "Opzioni differenziali",
        inlineDiff: "Diff. in linea",
        hideWhitespace: "Nascondi gli spazi bianchi",
        showWhitespace: "Mostra spazi bianchi",
        scrollLongLines: "Scorri righe lunghe",
        wrapLongLines: "Avvolgi lunghe file",
        collapseAllFolders: "Comprimi tutte le cartelle",
        expandAllFolders: "Espandi tutte le cartelle",
        collapseAllFiles: "Comprimi tutti i file",
        expandAllFiles: "Espandi tutti i file",
        refreshing: "Rinfrescante",
        refresh: "Aggiorna",
        refreshState: "Aggiorna git e lo stato {{brand}}.",
        failedRefresh: "Impossibile aggiornare lo stato git.",
        seeUncommittedChanges: "Visualizza le modifiche non confermate",
        seeCommittedChanges: "Visualizza le modifiche apportate",
        checkingRepository: "Controllo dell'archivio...",
        notRepository: "Non un repository git",
        diffMode: "Modalità differenziale",
        all: "Tutti i cambiamenti",
        uncommitted: "Senza impegno",
        committed: "Impegnato",
        branchUnknown: "Sconosciuto",
        base: "base",
        newFile: "Nuovi",
        deletedFile: "Eliminato",
        modifiedFile: "Modificato",
        commits: {
          title: "Si impegna",
          countLabel: "{{count}} commit dell'area di lavoro",
          noneAhead: "Nessun commit prima di {{baseRef}} ancora",
          fileDiffEmpty: "Nessuna modifica da visualizzare",
          fileDiffError: "Impossibile caricare il file diff",
          loading: "Caricamento commit…",
          loadError: "Impossibile caricare i commit",
          empty: "Nessun impegno ancora",
        },
      },
      openInEditor: {
        open: "Apri",
        chooseEditor: "Scegli editore",
        openIn: "Apri l'area di lavoro in {{target}}",
        openFileIn: "Apri {{fileName}} in {{target}}",
        failedOpen: "Impossibile aprire l'area di lavoro",
      },
      pr: {
        actions: {
          viewPullRequest: "Visualizzazione",
          openOn: "Apri il {{brand}}",
          addToChat: "Aggiungi alla chat",
          addAllToChat: "Aggiungi tutto alla chat",
          addingToChat: "Aggiunta...",
        },
        checksOverview: {
          headline: {
            actionRequired: "Alcuni controlli richiedono la tua attenzione",
            failure: "Alcuni controlli non hanno avuto esito positivo",
            pending: "Alcuni controlli non sono ancora stati completati",
            success: "Tutti i controlli sono stati superati",
            none: "Nessun controllo",
          },
          count: {
            actionRequired: "{{count}} necessita di azione",
            warning: "{{count}} avviso",
            failure: "{{count}} in errore",
            pending: "{{count}} in corso",
            manual: "{{count}} manuale",
            success: "{{count}} riuscito",
            ignored: "{{count}} saltato",
          },
          detailOne: "{{parts}} controlla",
          detailMany: "{{parts}} controlli",
          groupOne: {
            actionRequired: "{{count}} necessita di un controllo dell'azione",
            warning: "{{count}} controllo degli avvisi",
            failure: "{{count}} controllo non superato",
            pending: "{{count}} controllo in corso",
            manual: "{{count}} controllo manuale",
            success: "{{count}} controllo riuscito",
            ignored: "{{count}} ha saltato il controllo",
          },
          groupMany: {
            actionRequired: "{{count}} necessita di controlli di azione",
            warning: "{{count}} controlli di avviso",
            failure: "{{count}} controlli falliti",
            pending: "{{count}} controlli in corso",
            manual: "{{count}} controlli manuali",
            success: "{{count}} controlli riusciti",
            ignored: "{{count}} ha saltato i controlli",
          },
        },
        checksSummary: {
          passedLabel: "superato",
          failedLabel: "non riuscito",
          runningLabel: "In esecuzione",
          passedAccessible: "I controlli sono stati superati",
          failedAccessible: "I controlli sono falliti",
          runningAccessible: "Controlli in corso",
        },
        sections: {
          checks: "Controlli",
          pipeline: "Conduttura",
          reviews: "Recensioni",
          activity: "Attività",
        },
        empty: {
          noJobs: "Nessun lavoro",
          loadingPipeline: "Caricamento pipeline…",
          pipelineJobsLoadFailed:
            "Impossibile caricare i processi della pipeline",
          allowedToFail: "permesso di fallire",
          noActivity: "Nessuna attività ancora",
        },
        approvals: "{{given}} di {{required}} approvazioni",
        accessibility: {
          pullRequest: "Richiesta pull n.{{number}}",
          pullRequest_mr: "Richiesta di unione !{{number}}",
          commentActions: "Azioni di commento",
          threadActions: "Azioni del thread",
          checkStatus: {
            passed: "superato",
            failed: "non riuscito",
            warning: "Avviso",
            actionRequired: "Azione richiesta",
            manual: "Manuale",
            pending: "In attesa di",
            skipped: "Saltato",
            cancelled: "Annullato",
          },
        },
        states: {
          draft: "Bozza",
          merged: "Uniti",
          closed: "Chiuso",
          open: "Apri",
        },
        activity: {
          commented: "Commentato",
          approved: "Approvato",
          requestedChanges: "Modifiche richieste",
          reviewed: "Recensito",
        },
        time: {
          justNow: "proprio adesso",
        },
        thread: {
          discussion: "Filo di discussione",
          resolved: "Risolti",
          outdated: "Obsoleto",
        },
        errors: {
          statusLoadFailed:
            "Impossibile caricare lo stato della richiesta pull",
          activityLoadFailed:
            "Impossibile caricare l'attività della richiesta pull",
        },
      },
      forgeSetup: {
        installCli:
          "Installare {{cli}} CLI per utilizzare le funzionalità {{brand}}.",
        signIn: "Esegui {{command}} per utilizzare le funzionalità {{brand}}.",
        generic:
          "Configura {{brand}} su questo host per utilizzarne le funzionalità.",
      },
    },
  },
  workspaceLabels: {
    title: "Etichette",
    unlabelled: "Senza etichetta",
    create: "Crea etichetta",
    createConfirm: "Crea",
    creating: "Creazione…",
    name: "Nome dell'etichetta",
    updateHostUse: "Aggiorna questo host per utilizzare le etichette.",
    errors: {
      update: "Impossibile aggiornare l'etichetta",
      load: "Impossibile caricare le etichette",
    },
    colors: {
      violet: "Viola",
      sky: "Cielo",
      emerald: "Smeraldo",
      orange: "Arancia",
      pink: "Rosa",
      indigo: "Indaco",
      teal: "Verde acqua",
      red: "Rosso",
      amber: "Ambra",
      blue: "Blu",
    },
    filter: {
      clear: "Cancella filtro",
    },
    manage: {
      open: "Gestisci etichette…",
      title: "Gestisci le etichette",
      search: "Cerca etichette",
      empty: "Nessuna etichetta su questo host.",
      edit: "Modifica etichetta",
      editLabel: "Modifica {{name}}",
      name: "Nome",
      color: "Colore",
      save: "Salva",
      delete: "Elimina",
      deleteTitle: "Eliminare {{name}}?",
      deleteMessage_one:
        "Ciò rimuove l'etichetta dall'area di lavoro {{count}} su questo host.",
      deleteMessage_other:
        "Ciò rimuove l'etichetta dalle aree di lavoro {{count}} su questo host.",
      offline: "Questo host è offline.",
      updateHost: "Aggiorna questo host per gestire le etichette.",
    },
  },
  changelog: {
    title: "Cosa c'è di nuovo",
    installed: "Installato",
    showMore: "Mostra altro",
    showAllChanges: "Mostra tutte le modifiche",
    hideAllChanges: "Nascondi tutte le modifiche",
    openWebsite: "Registro delle modifiche completo",
    error: {
      title: "Impossibile caricare il registro delle modifiche",
      description: "Controlla la connessione e riprova.",
    },
  },
  sidebar: {
    view: {
      failed: "Impossibile caricare la vista della barra laterale.",
      useDefault: "Utilizza la visualizzazione predefinita",
      readFailed:
        "Impossibile caricare la preferenza di visualizzazione della barra laterale.",
      agentUnavailable: "L'agente non è più disponibile",
      terminalUnavailable: "Il terminale non è più disponibile",
      projectUnavailable: "Il progetto non è più disponibile",
    },
    statusGroupAccessibility: "{{label}} gruppo",
    statusBucket: {
      needsInput: "Ha bisogno di input",
      failed: "non riuscito",
      readyToReview: "Pronto per la revisione",
      working: "In corso",
      done: "Fatto",
    },
    display: {
      showBackground: "Mostra lo sfondo",
      trigger: "Visualizza le preferenze",
      heading: "Display",
      sort: {
        label: "Ordina",
        created: "Creato",
        manual: "Manuale",
        lastPrompt: "Ultimo suggerimento",
        updateHost: "Aggiorna gli host per ordinare gli spazi di lavoro",
        byLabel: "Etichetta",
      },
      grouping: {
        label: "Raggruppamento",
        project: "Progetto",
        status: "Stato",
        labels: "Etichette",
        byLabel: "Etichetta",
        none: "Nessun raggruppamento",
        projectLabel: "All'interno dei progetti per etichetta",
      },
      titleSource: {
        label: "Titolo",
        title: "Titolo",
        branch: "Nome della filiale",
      },
      show: {
        label: "Spettacolo",
        branch: "Ramo",
        project: "Progetto",
        host: "Ospite",
        changeRequest: "Richiesta pull",
        checks: "Controlli",
        services: "Servizi",
        labels: "Etichette",
        diff: "Statistiche sulle differenze",
        timestamp: "Ultima attività",
      },
      checks: {
        iconAndText: "Icona e testo",
        icon: "Solo icona",
        none: "Nascosto",
      },
      hostFilter: {
        label: "Ospite",
        all: "Tutti gli host",
      },
      projectFilter: {
        label: "Progetto",
        all: "Tutti i progetti",
      },
      workspaceSort: {
        heading: "Ordina gli spazi di lavoro",
        manual: "Manuale",
        label: "Etichetta",
      },
    },
    filterEmpty: {
      title: "Nessuna area di lavoro corrisponde",
      description:
        "Modifica o deseleziona i filtri della barra laterale per visualizzare le aree di lavoro.",
      clear: "Cancella filtri",
    },
    pinned: {
      title: "In evidenza",
    },
    host: {
      noHost: "Nessun ospite",
      switchTitle: "Cambia host",
      searchPlaceholder: "Cerca host...",
      scope: {
        hint: "Queste impostazioni si applicano a questo computer. La ridenominazione durante la connessione aggiorna anche il nome visualizzato dagli altri dispositivi; il colore e il badge della barra laterale sono impostati su questo dispositivo.",
      },
    },
    actions: {
      addProject: "Aggiungi progetto",
      newWorkspace: "Nuovi",
      hosts: "Ospiti",
      settings: "Impostazioni",
      closeSidebar: "Chiudi la barra laterale",
      moreActions: "Più azioni",
      library: "Progetti",
      customize: "Personalizza la barra laterale",
      collapseSidebar: "Comprimi la barra laterale",
      expandSidebar: "Espandi la barra laterale",
      more: "Più opzioni",
      navigation: "Navigazione principale",
    },
    footer: {
      usage: "Utilizzo",
    },
    help: {
      trigger: "Aiuto e supporto",
      sectionHelp: "Aiuto",
      diagnostics: "Esegui la diagnostica",
      shortcuts: "Scorciatoie da tastiera",
      reportIssue: "Segnala un problema",
      discord: "Discord",
      github: "Crea GitHub problema",
      whatsNew: "Cosa c'è di nuovo",
      appName: "Amble",
    },
    sections: {
      sessions: "Storia",
      search: "Cerca",
      schedules: "Orari",
      bots: "Bot",
      activity: "Attività",
      sharedApps: "App condivise",
      yourProjects: "I tuoi progetti",
      backToProjects: "Torniamo ai tuoi progetti",
    },
    worktreeSetup: {
      title: "Configura gli script dell'albero di lavoro",
      description:
        "Aggiungi comandi di installazione in modo che i nuovi alberi di lavoro possano installare dipendenze e prepararsi automaticamente.",
      openProjectSettings: "Apri le impostazioni del progetto",
    },
    project: {
      actions: {
        menu: "Azioni del progetto",
        openSettings: "Apri le impostazioni del progetto",
        openNewWindow: "Apri in una nuova finestra",
        openNewWindowFailed: "Impossibile aprire una nuova finestra",
        openFolder: "Apri nel file manager",
        openFolderFailed: "Impossibile aprire la cartella",
        remove: "Rimuovi progetto",
        removing: "Rimozione...",
        groupByLabel: "Raggruppa per etichetta",
      },
      confirmations: {
        removeTitle: "Rimuovere il progetto?",
        removeMessage:
          'Rimuovere "{{projectName}}" dalla barra laterale?\n\nI file su disco non verranno modificati.',
        removeConfirm: "Rimuovi",
        cancel: "Annulla",
      },
      toasts: {
        hostDisconnected: "L'host non è connesso",
        removeFailed: "Impossibile rimuovere alcune aree di lavoro",
        updateHostToRemove: "Aggiorna l'host per rimuovere i progetti.",
      },
      empty: {
        title: "Nessun progetto ancora",
        description: "Aggiungi un progetto per iniziare",
      },
      attentionCount_one: "{{count}} lo spazio di lavoro richiede attenzione",
      attentionCount_other:
        "{{count}} gli spazi di lavoro richiedono attenzione",
    },
    workspace: {
      status: {
        serviceRunning: "Servizio {{name}} in esecuzione",
        serviceUnhealthy: "Servizio {{name}} non integro",
        creating: "Creazione...",
      },
      checks: {
        passed: "Superato: {{count}}",
        failed: "Non riuscito: {{count}}",
        warning: "Avvertenze: {{count}}",
        actionRequired: "Azione richiesta: {{count}}",
        manual: "Manuale: {{count}}",
        pending: "In attesa: {{count}}",
      },
      actions: {
        menu: "Azioni dell'area di lavoro",
        newWorkspace: "Nuovi",
        showMore: "Mostra altro",
        showLess: "Mostra meno",
        createWorkspaceFor:
          "Crea un nuovo spazio di lavoro per {{projectName}}",
        copyPath: "Copia percorso",
        copyBranchName: "Copia il nome del ramo",
        rename: "Rinominare l'area di lavoro",
        pin: "Appunta in alto",
        unpin: "Non fissare",
        select: "Selezionare",
        archive: "Archivia",
        archiveWorkspace: "Archiviare l'area di lavoro",
        markAsRead: "Segna come letto",
        markAsUnread: "Segna come non letto",
        hideFromSidebar: "Nascondi dalla barra laterale",
        archiving: "Archiviazione...",
        hiding: "Nascondersi...",
        agentsNeedingAttention: "Agenti che necessitano di attenzione",
        openAllRunningChats: "Apri tutte le chat in corso",
        closeFinishedChats_one: "Chiudi la chat terminata ({{count}})",
        closeFinishedChats_other: "Chiudi le chat terminate ({{count}})",
        closingFinishedChats: "Chiusura delle chat finite...",
      },
      confirmations: {
        hideTitle: "Nascondere l'area di lavoro?",
        hideMessage:
          'Nascondere "{{workspaceName}}" dalla barra laterale?\n\nI file su disco non verranno modificati.',
        hideConfirm: "Nascondere",
        cancel: "Annulla",
      },
      rename: {
        title: "Rinominare l'area di lavoro",
        submit: "Rinomina",
        invalidBranchName: "Nome della filiale non valido",
      },
      selection: {
        count: "{{count}} selezionato",
        exit: "Esci dalla selezione",
      },
      toasts: {
        workspacePathUnavailable:
          "Percorso dell'area di lavoro non disponibile",
        pathCopied: "Percorso copiato",
        branchNameCopied: "Nome della filiale copiato",
        hostDisconnected: "L'host non è connesso",
        hideFailed: "Impossibile nascondere l'area di lavoro",
        archiveFailed: "Impossibile archiviare l'area di lavoro",
        archiveMultipleFailed:
          "Impossibile archiviare {{count}} aree di lavoro",
        archived: "Area di lavoro archiviata",
        archivedCount: "{{count}} spazi di lavoro archiviati",
        undoArchive: "Annulla",
        undoArchiveFailed: "Impossibile annullare l'archivio",
        closeFinishedChatsDone: "Chat terminate chiuse ({{count}})",
        closeFinishedChatsFailed:
          "Impossibile chiudere le chat terminate ({{count}})",
      },
    },
    tooltips: {
      search: "Trova progetti, chat, impostazioni e comandi.",
      library: "Sfoglia i progetti e torna al tuo lavoro.",
      activity:
        "Visualizza il lavoro che richiede il tuo input o che è pronto per la revisione.",
      artifacts: "Sfoglia i file salvati e altri elementi dalle tue chat.",
      "shared-apps": "Apri le app condivise con questo dispositivo.",
      history: "Trova e riapri le chat precedenti.",
      schedules: "Pianifica le attività e gestisci il lavoro ricorrente.",
      "new-workspace":
        "Avvia una chat, un'anteprima dell'app o un terminale in un'area di lavoro.",
      dots: "Bots: agenti sempre attivi di Amble. Assegna un compito a un agente e suddivide il lavoro e lo gestisce automaticamente in background.",
      customize: "Gestisci competenze, plugin, integrazioni ed estensioni.",
      sidebarLayout:
        "Scegli quali elementi della barra laterale visualizzare e il loro ordine.",
      settings: "Gestisci preferenze, account e computer collegati.",
      usage:
        "Controlla le disponibilità dell'account e l'utilizzo del fornitore.",
      help: "Trova assistenza, scorciatoie da tastiera e strumenti per la risoluzione dei problemi.",
      more: "Apri azioni di importazione di spazio di lavoro, account, marketplace e chat.",
      addProject: "Crea un progetto o aggiungine uno esistente.",
      toggle:
        "Mostra o nascondi la barra laterale per fare spazio al tuo lavoro.",
      importSession: "Porta una chat precedente dell'agente in Amble.",
      plugin: "Azioni e visualizzazioni fornite da {{name}}.",
    },
    search: {
      placeholder: "Cerca qualsiasi cosa...",
      clear: "Cancella ricerca",
      noResults: 'Nessuna corrispondenza per "{{query}}"',
      sections: {
        goTo: "Vai a",
        projects: "Progetti",
        chats: "Chat",
        settings: "Impostazioni",
        computers: "Computer",
      },
    },
    projectGroups: {
      moveToGroup: "Passa al gruppo",
      removeFromGroup: "Rimuovi dal gruppo",
      newGroup: "Nuovo gruppo",
      rename: "Rinominare il gruppo",
      ungroup: "Separa",
      actions: {
        menu: "Azioni di gruppo per {{name}}",
      },
    },
  },
  newWorkspace: {
    title: "Nuovi",
    create: "Crea",
    isolation: {
      local: "Directory del progetto",
      worktree: "Nuovo albero di lavoro",
      existing: "Albero di lavoro esistente",
      label: "Isolamento",
    },
    fields: {
      project: "Progetto",
      branch: "Ramo",
      baseNotApplicable: "Non applicabile",
      host: "Ospite",
      base: "Base",
    },
    titlePlaceholder: "Titolo (facoltativo)",
    errors: {
      hostDisconnected: "L'host non è connesso",
      createWorktreeFailed: "Impossibile creare l'albero di lavoro",
      composerStateRequired: "Lo stato del compositore è obbligatorio",
      selectModel: "Seleziona un modello",
      branchInProjectDirectory:
        "{{branch}} è stato estratto nella directory del progetto. Scegli la directory del progetto per lavorarci sopra o diramala.",
      branchInWorktree:
        "{{branch}} è stato estratto in {{path}}. Scegli quell'albero di lavoro in Albero di lavoro esistente o diramalo.",
      requestKeyConflict:
        "Questa richiesta di chat è in conflitto con un tentativo precedente perché la relativa chiave di richiesta era già utilizzata per contenuti diversi. Il tuo messaggio è al sicuro; invialo di nuovo per avviare una nuova chat.",
    },
    tooltips: {
      project: "Scegli il progetto",
      host: "Scegli l'ospite",
      isolation: "Scegli il livello di isolamento",
      startingRef: "Scegli da dove iniziare",
      worktree: "Scegli l'albero di lavoro in cui lavorare",
      launch: "Scegli cosa lanciare",
    },
    refPicker: {
      startingRef: "Rif. iniziale",
      intoBase: "in {{baseRef}}",
      searching: "Ricerca...",
      noMatchingRefs: "Nessun riferimento corrispondente.",
      searchBranches: "Cerca filiali",
      searchPullRequests: "Cerca richieste pull",
      searchPullRequests_mr: "Cerca richieste di unione",
      branches: "Rami",
      pullRequests: "Tirare le richieste",
      pullRequests_mr: "Unisci le richieste",
      pullRequestsShort: "PRs",
      pullRequestsShort_mr: "MRs",
      branchOff: "Diramarsi",
      checkout: "Guardare",
      branchOffHint: "Inizia un nuovo ramo da esso",
      checkoutHint: "Lavoraci direttamente",
      base: "Base",
      from: "Da",
      branch: "Ramo",
      pullRequest: "Richiesta pull",
      pullRequest_mr: "Richiesta di unione",
      inProjectDirectory: "Nella directory del progetto",
      inWorktree: "In un albero di lavoro",
      title: "Inizia da",
    },
    worktreePicker: {
      title: "Albero di lavoro",
      searchPlaceholder: "Cerca alberi di lavoro",
      empty: "Nessun albero di lavoro corrispondente.",
    },
    launch: {
      title: "Cosa lanciare",
      chat: "Chat",
      terminal: "Terminale",
      manageProfiles: "Gestisci i profili",
      submit: "Lancio",
      promptPlaceholder: "Richiedi {{name}}",
      commandPlaceholder:
        "Esegui un comando o lascia vuoto per un terminale vuoto",
      profileLabel: "Profilo terminale",
      defaultShell: "Shell predefinita",
    },
    intents: {
      label: "Come iniziare",
      change: "Chat",
      changeDescription:
        "Descrivi un'idea, risolvi un problema o fai una domanda.",
      try: "Anteprima",
      tryDescription: "Apri l'anteprima dell'app senza avviare un agente.",
      terminal: "Terminale",
      terminalDescription: "Esegui un comando o avvia una shell vuota.",
    },
    emptyWorkspace: "Crea uno spazio di lavoro vuoto",
    together:
      "La tua app, le tue conversazioni e i tuoi terminali possono rimanere aperti insieme.",
  },
  desktop: {
    windowControls: {
      minimize: "Riduci a icona la finestra",
      maximize: "Ingrandisci la finestra",
      restore: "Finestra di ripristino",
      close: "Chiudi la finestra",
    },
    quitting: {
      title: "Uscire da Amble...",
      detail: "Arresto del demone locale.",
    },
    daemon: {
      title: "Demone",
      lifecycle: {
        owned: "Lanciato da questa sessione del desktop",
        attached: "Attaccato a un demone esistente",
        ownedMessage:
          "Questo demone è stato avviato da questa sessione del desktop.",
        attachedMessage:
          "Questo demone non è stato avviato da questa sessione del desktop.",
        stopTitle: "Arrestare il demone locale?",
        stopMessage:
          "{{ownership}}\nCasa: {{home}}\nPID supervisore: {{pid}}\nIl lavoro dell'agente in esecuzione verrà interrotto.",
        stop: "Arresta demone",
        stopping: "Arresto…",
        stopFailed: "Impossibile arrestare il demone",
        pauseAttached:
          "Mettere in pausa la gestione automatica del demone? Il demone allegato continuerà a funzionare.",
        pause: "Gestione della pausa",
        workerUpdated: "Lavoratore aggiornato a {{version}}",
        supervisorRefresh:
          "Il supervisore in esecuzione mantiene il suo codice originale. Il suo launcher deve arrestarsi e avviarlo per aggiornare il supervisore.",
      },
      status: {
        title: "Stato",
        builtInOnly: "Qui viene mostrato solo il demone desktop integrato",
        running: "In esecuzione",
        notRunning: "non correre",
        pid: "PID{{pid}}",
      },
      management: {
        title: "Gestisci il demone integrato",
        hint: "Lasciamo che Amble avvii e arresti il ​​demone integrato",
        pauseTitle: "Metti in pausa il demone integrato",
        pauseMessage:
          "Ciò interromperà immediatamente il demone integrato. Gli agenti e i terminali in esecuzione collegati al demone integrato verranno interrotti.",
        pauseAndStop: "Metti in pausa e fermati",
        registrationFailed:
          "Il demone integrato è stato avviato, ma Amble non è riuscito a salvare la connessione localhost. Disattiva e riattiva la gestione dei demoni oppure aggiungi manualmente l'host locale.",
        pausedStopFailed:
          "La gestione del demone integrato è stata sospesa, ma Amble non è riuscito a fermare il demone.",
        updateFailed:
          "Impossibile aggiornare la gestione del demone integrato.",
      },
      keepRunning: {
        title: "Mantieni il demone in esecuzione dopo l'uscita",
        hint: "Daemon continua a funzionare quando esci Amble",
      },
      logs: {
        title: "File di registro",
        modalTitle: "Registri del demone",
        unavailable: "Percorso del registro non disponibile",
        empty: "(il file di registro è vuoto)",
        copied: "Percorso del registro copiato.",
        copyFailed: "Impossibile copiare il percorso del registro.",
        open: "Apri i log",
        copyPath: "Copia percorso",
      },
      fullStatus: {
        title: "Stato completo",
        modalTitle: "Stato del demone",
        hint: "Esegue `amble daemon status` e mostra l'output",
        view: "Visualizza lo stato",
        copied: "Stato copiato negli appunti.",
        fetchFailed: "Impossibile recuperare lo stato del demone: {{message}}",
      },
      advancedSettings: "Impostazioni avanzate",
      openAdvancedSettings: "Apri le impostazioni avanzate del demone",
      versionMismatch:
        "Le versioni dell'app e del demone non corrispondono. Aggiorna entrambi alla stessa versione per la migliore esperienza.",
      loadFailed: "Impossibile caricare lo stato del demone desktop.",
    },
    updates: {
      status: {
        checking: "Controllo degli aggiornamenti dell'app in corso...",
        installing: "Installazione dell'aggiornamento dell'app...",
        downloadingVersionProgress:
          "Download in corso {{version}}... {{percent}}%",
        downloadingProgress:
          "Download dell'aggiornamento dell'app in corso... {{percent}}%",
        upToDate: "L'app è aggiornata.",
        upToDateWithLastChecked: "Aggiornato. Ultimo controllo alle {{time}}.",
        pending: "Ti faremo sapere quando l'aggiornamento sarà pronto.",
        pendingWithLastChecked:
          "Ti faremo sapere quando l'aggiornamento sarà pronto. Ultimo controllo alle {{time}}.",
        pendingWithVersion:
          "Aggiornamento trovato: {{version}}. Download in corso...",
        pendingWithVersionAndLastChecked:
          "Aggiornamento trovato: {{version}}. Download in corso... Ultimo controllo alle {{time}}.",
        pendingWithVersionProgress:
          "Aggiornamento trovato: {{version}}. Download in corso... {{percent}}%",
        pendingWithVersionProgressAndLastChecked:
          "Aggiornamento trovato: {{version}}. Download in corso... {{percent}}% Ultimo controllo alle {{time}}.",
        downloadAvailableWithVersion: "Aggiornamento disponibile: {{version}}",
        downloadAvailableWithVersionAndLastChecked:
          "Aggiornamento disponibile: {{version}}. Ultimo controllo su {{time}}.",
        downloadAvailable: "È disponibile un aggiornamento dell'app.",
        downloadAvailableWithLastChecked:
          "È disponibile un aggiornamento dell'app. Ultimo controllo alle {{time}}.",
        availableWithVersion: "Aggiornamento pronto: {{version}}",
        availableWithVersionAndLastChecked:
          "Aggiornamento pronto: {{version}}. Ultimo controllo su {{time}}.",
        available: "Un aggiornamento dell'app è pronto per l'installazione.",
        availableWithLastChecked:
          "Un aggiornamento dell'app è pronto per l'installazione. Ultimo controllo alle {{time}}.",
        installed: "Aggiornamento dell'app installato. È necessario riavviare.",
        failed: "Impossibile aggiornare l'app.",
        idle: "Lo stato dell'aggiornamento non è stato ancora controllato.",
        downloadingWithPercent:
          "Download dell'aggiornamento in corso... {{percent}}%",
      },
      installError: "Impossibile installare l'aggiornamento dell'app desktop.",
      callout: {
        downloadingTitle: "Download dell'aggiornamento",
        installingTitle: "Installazione dell'aggiornamento",
        failedTitle: "Aggiornamento non riuscito",
        availableTitle: "Aggiornamento disponibile",
        genericError: "Qualcosa è andato storto.",
        whatsNew: "Cosa c'è di nuovo",
        downloadingAction: "Download in corso...",
        installingAction: "Installazione...",
        downloadAndRestart: "Scaricamento",
        installAndRestart: "Installa e riavvia",
        downloadingVersionDescription:
          "Download in corso {{version}}... {{percent}}%",
        downloadingDescription:
          "Download dell'aggiornamento in corso... {{percent}}%",
        installingDescription: "Installazione e riavvio...",
        versionAvailable: "{{version}} è disponibile per il download.",
        newVersionAvailable:
          "Una nuova versione è disponibile per il download.",
        versionReady: "{{version}} è pronto per l'installazione.",
        newVersionReady: "Una nuova versione è pronta per l'installazione.",
        restartWarning:
          "L'aggiornamento dell'app interromperà l'esecuzione degli agenti e chiuderà le sessioni del terminale.",
      },
    },
    settings: {
      loadFailed: "Impossibile caricare le impostazioni del desktop.",
      saveFailed: "Impossibile salvare le impostazioni del desktop.",
    },
    rosetta: {
      title: "Scarica la build di Apple Silicon",
      runningIntel:
        "Stai eseguendo la build Intel di Amble sotto Rosetta su Apple Silicon.",
      highCpu:
        "Ciò causa un utilizzo elevato della CPU. Scarica la build Apple Silicon per risolverlo.",
      download: "Scaricamento",
    },
    permissions: {
      notifications: {
        allowed: "Le notifiche sono consentite dal sistema operativo.",
        denied: "Le notifiche vengono negate nelle impostazioni di sistema.",
        notGranted: "Le notifiche non sono state ancora concesse.",
        webOnly:
          "Lo stato delle notifiche desktop è disponibile solo in runtime Web.",
        supported: "Sono supportate le notifiche desktop.",
        unsupported:
          "Le notifiche desktop non sono supportate su questa piattaforma.",
        apiUnavailable:
          "La notifica Web API non è disponibile in questo ambiente.",
        requestsWebOnly:
          "Le richieste di notifica desktop sono disponibili solo in runtime Web.",
        requestUnavailable:
          "La notifica Web API requestPermission() non è disponibile.",
        requestFailed:
          "Impossibile richiedere l'autorizzazione alla notifica: {{message}}",
        unexpectedState:
          "Stato di autorizzazione delle notifiche imprevisto: {{state}}",
      },
      microphone: {
        webOnly:
          "Lo stato del microfono desktop è disponibile solo in runtime Web.",
        navigatorUnavailable: "Navigator non è disponibile in questo ambiente.",
        granted: "L'accesso al microfono è concesso.",
        denied:
          "L'accesso al microfono è negato nelle impostazioni di sistema.",
        notGranted:
          "L'autorizzazione per l'uso del microfono non è stata ancora concessa.",
        unexpectedState:
          "Stato di autorizzazione del microfono imprevisto: {{state}}",
        statusApiUnavailable:
          "Lo stato del microfono API non è disponibile in questo runtime. Utilizzare Richiesta per verificare l'accesso.",
        queryFailed:
          "Impossibile interrogare lo stato del microfono: {{message}}",
        captureUnavailable:
          "L'acquisizione dal microfono non è disponibile in questo ambiente.",
        permissionApiUnavailable:
          "Lo stato dell'autorizzazione API non è disponibile. Utilizzare Richiesta per verificare l'accesso.",
        requestsWebOnly:
          "Le richieste di microfono desktop sono disponibili solo in runtime Web.",
        captureApiUnavailable:
          "L'acquisizione tramite microfono API non è disponibile in questo ambiente.",
        requestDenied:
          "L'autorizzazione al microfono è stata negata dall'utente o dal sistema.",
        noDevice: "Nessun dispositivo microfono trovato.",
        requestFailed:
          "Impossibile richiedere l'autorizzazione al microfono: {{message}}",
      },
      empty: {
        notifications:
          "Lo stato della notifica non è stato ancora controllato.",
        microphone: "Lo stato del microfono non è stato ancora controllato.",
      },
      testNotification: {
        title: "Amble test di notifica",
        body: "Se riesci a vederlo, le notifiche sul desktop funzionano.",
        notDelivered:
          "La notifica non è stata consegnata. Controlla Impostazioni di sistema > Notifiche.",
        failed: "Impossibile inviare la notifica.",
      },
    },
    integrations: {
      cli: {
        statusFailed:
          "Impossibile verificare lo stato di installazione di CLI.",
        installFailed: "Impossibile installare Amble CLI.",
        uninstallFailed: "Impossibile disinstallare Amble CLI.",
        keptForeign:
          "Mantenuto un comando che Amble non ha installato. Rimuovilo tu stesso per disinstallarlo.",
      },
    },
  },
  rootError: {
    title: "Amble ha riscontrato un problema.",
    body: "Riprova a ricaricare l'app. Se il problema persiste, includi i dettagli di seguito quando lo segnali.",
    details: "Dettagli",
  },
  startup: {
    errorTitle: "Qualcosa è andato storto",
    errorDescription:
      "Impossibile avviare il server locale. Se il problema persiste, segnala il problema su GitHub e includi i registri di seguito.",
    logs: {
      loading: "Caricamento dei registri del demone...",
      unavailable: "Nessun registro del demone disponibile.",
      loadFailed: "Impossibile caricare i registri del demone: {{message}}",
    },
    repair: {
      action: "Ripara i file di avvio",
      actionBusy: "Riparazione dei file di avvio...",
      busyDetail:
        "Controllo dei file di avvio e conferma che nessun host Amble è in esecuzione.",
      backupKept: "Il file originale è stato conservato in {{path}}.",
      results: {
        unavailable:
          "Questa versione Amble non può riparare i file di avvio sull'host connesso.",
        started: {
          repaired: "Riparato il file di avvio e avviato l'host locale.",
          filesValid:
            "I file di avvio erano già validi. L'host locale è iniziato.",
        },
        notStarted: {
          repaired:
            "Riparato il file di avvio, ma l'host locale non si è avviato.",
          filesValid:
            "I file di avvio erano già validi e l'host locale non è stato avviato.",
        },
        blocked: {
          startInFlight:
            "Amble sta già avviando l'host locale. Attendi che finisca, quindi riprova.",
          ownerRunning:
            "Un host Amble è ancora in esecuzione per questo computer, quindi il file di avvio è stato lasciato intatto.",
          ownerUnverified:
            "Amble non è riuscito a verificare se un host è in esecuzione per questo computer, quindi il file di avvio è stato lasciato intatto.",
          fileChanged:
            "Il file di avvio è cambiato durante il controllo, quindi non è stato sostituito nulla.",
          unsupportedFile: "Amble non sostituirà questo file.",
          readFailed:
            "Amble non è riuscito a leggere il file di avvio, quindi non è stato sostituito nulla.",
          replaceFailed:
            "Amble non ha potuto sostituire il file di avvio, quindi non è stato spostato nulla.",
        },
      },
      prerequisites: {
        stopHost: "Arresta l'host Amble per questo computer, quindi riprova.",
        confirmNoHost:
          "Confermare che nessun host Amble sia in esecuzione per questo computer, quindi riprovare.",
        retryRepair: "Scegli nuovamente Ripristina file di avvio.",
        inspectFile:
          "Esamina il file seguente e rimuovilo o rinominalo tu stesso.",
        permissions:
          "Verifica che Amble possa scrivere su quella cartella, quindi riprova.",
      },
    },
  },
  openProject: {
    tiles: {
      addProject: {
        title: "Aggiungi un progetto",
        description: "Apri una cartella sul tuo computer",
      },
      importSession: {
        title: "Importa sessione",
        description:
          "Apri un Claude Codice, Codex o un'altra sessione avviata in un terminale",
      },
      setupProviders: {
        title: "Fornitori di installazione",
        description: "Configura Claude Codice, Codex e altro",
      },
      pairDevice: {
        title: "Accoppia dispositivo",
        description: "Collega il tuo telefono a questo demone",
      },
    },
  },
  projectPicker: {
    placeholder: "Digita per cercare...",
    browse: "Sfoglia...",
    opening: "Progetto di apertura...",
    searching: "Ricerca...",
    empty: "Inizia a digitare un percorso",
    errors: {
      directory_not_found: "Directory non trovata.",
      open_failed: "Impossibile aprire il progetto.",
    },
    openPath: "Percorso aperto",
  },
  branchSwitcher: {
    triggerTooltip: "Cambia ramo dell'area di lavoro",
    currentBranch: "Ramo attuale: {{branchName}}. Premere per cambiare ramo.",
    placeholder: "Cambia ramo...",
    searchPlaceholder: "Filtra rami...",
    empty: "Nessun ramo trovato.",
    failedToLoad:
      "Impossibile caricare i rami. Riapri il selettore per riprovare.",
    title: "Cambia ramo",
    uncommittedTitle: "Modifiche non vincolate",
    uncommittedMessage:
      "Hai modifiche non confermate. Metterli da parte prima di cambiare filiale?",
    stashAndSwitch: "Metti da parte e cambia",
    failedToStash: "Impossibile memorizzare le modifiche",
    failedToSwitch: "Impossibile cambiare ramo",
    restoreStashTitle: "Ripristinare le modifiche nascoste?",
    restoreStashMessage:
      "Questo ramo ha nascosto le modifiche da una sessione precedente. Vorresti ripristinarli?",
    restore: "Ripristinare",
    later: "Dopo",
    stashRestored: "Modifiche nascoste ripristinate",
  },
  agentAutocomplete: {
    searchingWorkspace: "Ricerca nell'area di lavoro...",
    loadingCommands: "Caricamento comandi...",
    noFiles: "Nessun file o directory trovato",
    noCommands: "Nessun comando trovato",
    loadingProviderCommands: "Caricamento comandi {{provider}}...",
    commandsFailed: "Impossibile caricare i comandi",
    providerCommandsFailed: "Impossibile caricare i comandi {{provider}}.",
    filesFailed: "Impossibile cercare i file",
    skillTag: "Abilità",
    chooseProjectForCommands: "Scegli un progetto per vedere i comandi",
    chooseModelForCommands: "Seleziona un modello per vedere i comandi",
    failedToLoad: "Impossibile caricare",
  },
  loadOlderHistory: {
    failed: "Impossibile caricare la cronologia precedente",
  },
  imageAttachmentPicker: {
    permissionTitle: "Permesso richiesto",
    permissionMessage:
      "Consenti l'accesso alla tua libreria fotografica per allegare immagini.",
    errorTitle: "Errore",
    failedToSelect: "Impossibile selezionare l'immagine",
    dialogTitle: "Allega immagini",
    dialogFilterName: "Immagini",
  },
  workspaceSetup: {
    title: "Crea spazio di lavoro",
    errors: {
      failedCreateWorktree: "Impossibile creare l'albero di lavoro",
      failedOpenProject: "Impossibile aprire il progetto",
      selectModel: "Seleziona un modello",
      hostDisconnected: "L'host non è connesso",
      pendingRequired:
        "Nessuna configurazione dell'area di lavoro è in sospeso",
      composerStateRequired:
        "Lo stato del compositore della configurazione dell'area di lavoro è obbligatorio",
    },
  },
  onboarding: {
    setup: {
      title: "Amble",
      stepCounter: "Passaggio {{current}} di {{total}}",
      skip: "Salta la configurazione",
      continue: "Continua",
      finish: "Fine",
      steps: {
        appearance: {
          label: "Aspetto",
          title: "Benvenuti a Amble",
          description: "Iniziamo scegliendo uno sguardo",
        },
        providers: {
          label: "Fornitori",
          title: "I tuoi agenti",
          description:
            "Amble esegue gli agenti CLI già su questo computer. Connetti più chiavi e account in Impostazioni.",
        },
        projects: {
          label: "Progetti",
          title: "Aggiungi i tuoi progetti",
          description: "Dove vuoi che lavorino i tuoi agenti",
          addProject: "Aggiungi progetto",
          added: "Aggiunto",
          suggestions: {
            loading: "Cercare le cartelle in cui hai lavorato",
            empty: "Nessun progetto recente trovato",
            lastUsed: "Ultimo utilizzo {{time}}",
            addSelected_one: "Aggiungi {{count}} progetto",
            addSelected_other: "Aggiungi {{count}} progetti",
            adding: "Aggiunta…",
            addFailed: "Impossibile aggiungere questa cartella",
          },
        },
        orchestration: {
          label: "Orchestrazione",
          title: "Consenti agli agenti di utilizzare Amble",
          description:
            "Consenti ai tuoi agenti di creare spazi di lavoro e di parlare con altri agenti",
        },
        phone: {
          label: "Mobile",
          title: "Porta i tuoi agenti con te",
          description:
            "L'app mobile nativa con tutte le funzionalità ti consente di controllare qualsiasi Amble computer dal tuo telefono",
          appStore: "App Store",
          googlePlay: "Google Play",
          connectTitle: "Scegli come connetterti",
          connectDocs: "Documenti",
          openConnectDocs: "Apri la documentazione sulla connettività",
          recommended: "Consigliato",
          relay: {
            title: "Relè",
            hint: "Crittografato end-to-end, scansiona un codice QR.",
          },
          tailscale: {
            hint: "Richiede alcune impostazioni",
          },
        },
        plugins: {
          label: "Plugin",
          title: "Componenti aggiuntivi",
          description:
            "Scegli i componenti aggiuntivi da scaricare. Puoi aggiungerli o rimuoverli in seguito in Impostazioni > Plugin.",
          designHint:
            "Progetta e crea modelli di interfacce insieme ai tuoi agenti.",
          videoHint:
            "Modifica il video nel pannello principale con l'aiuto degli agenti Amble.",
          none: "Nessun componente aggiuntivo è disponibile per il download al momento. Puoi trovarli più avanti in Impostazioni > Plugin.",
          failed:
            "Alcuni componenti aggiuntivi non sono stati installati. Riprova o disattivali per saltarli.",
          installed: "Già su questo computer",
          installing: "Download e installazione…",
          done: "Installato",
          skipped:
            "Saltato. Puoi installarlo in seguito in Impostazioni > Plugin.",
          retry: "Riprova",
          later:
            "Questo computer non può scaricare componenti aggiuntivi da qui. Installali in seguito da Impostazioni > Plugin.",
        },
      },
    },
    title: "Benvenuti a Amble",
    subtitle: "Collega il tuo computer per iniziare",
    actions: {
      settings: "Impostazioni",
    },
  },
  modelSelector: {
    title: "Seleziona fornitore",
    selectModel: "Seleziona modello",
    selectedModel: "Seleziona il modello ({{model}})",
    loading: "Caricamento...",
    loadingShort: "Caricamento",
    loadingSelector: "Caricamento del selettore del modello...",
    error: "Errore",
    defaultModel: "predefinito",
    profiles: "Profili",
    providers: "Fornitori",
    models: "Modelli",
    model: "Modello",
    editProfiles: "Modifica",
    editProfilesLabel: "Modifica i profili degli agenti",
    createProfile: "Crea profilo",
    createProfileFromModel: "Crea un profilo da questo modello",
    profileSaved: '"{{name}}" salvato',
    undo: "Annulla",
    undoProfileSave: "Annulla il salvataggio del profilo",
    editProfileLabel: "Modifica {{name}}",
    editProfilesCount: "Modifica profili ({{count}})",
    modelCount: "{{count}} modello",
    modelCountPlural: "{{count}} modelli",
    retry: "Riprova",
    retrying: "Nuovo tentativo...",
    noMatches: "Nessun modello corrisponde alla tua ricerca",
    noMatchesForQuery: 'Nessun modello corrisponde a "{{query}}"',
    searchAllPlaceholder: "Cerca tutti i modelli...",
    searchPlaceholder: "Cerca modelli...",
    openProviderSettings: "Apri le impostazioni {{provider}}.",
    searchModelsAndProfilesPlaceholder: "Cerca modelli e profili...",
    olderModels: "Modelli precedenti ({{count}})",
    allModels: "Tutti i modelli ({{count}})",
    olderTag: "Più vecchio",
    allModelsTag: "Tutti i modelli",
    connectedSwitchingKeys: "Chiavi salvate",
    addSwitchingConnection: "Aggiungi",
    editSwitchingList: "Modifica elenco",
    addSwitchingKey: "Aggiungi chiave",
    addSwitchingAccount: "Aggiungi conto",
    addToSwitching: "Aggiungi {{key}} alla commutazione automatica",
    removeFromSwitching: "Rimuovere {{key}} dalla commutazione automatica",
    switchingAdded: "{{key}} aggiunto alla commutazione automatica",
    switchingRemoved: "{{key}} rimosso dalla commutazione automatica",
    switchingEmpty: "Nessuna connessione selezionata",
    noMoreSwitchingConnections:
      "Tutte le connessioni disponibili per questo provider sono già nell'elenco.",
    createSwitchingConnection: "Crea una nuova connessione",
    addConnection: "Aggiungi connessione",
    switchingConnectionOwnerOnly:
      "Le persone con accesso completo possono creare una nuova connessione in Impostazioni → Connessioni.",
    switchingLimit:
      "Questo elenco può contenere fino a 100 connessioni. Rimuovine uno per aggiungerne un altro.",
    keySelectionUnavailable:
      "Aggiorna Amble su questo computer per aggiungere o rimuovere connessioni dalla commutazione automatica.",
    keySelectionSaveFailed:
      "Impossibile salvare l'elenco. La selezione precedente è ancora in uso.",
    keyOrder: "Ordine chiave",
    editKeyOrder: "Modifica ordine",
    hideKeyOrder: "Fatto",
    moveKeyUp: "Sposta {{key}} in alto",
    moveKeyDown: "Sposta {{key}} in basso",
    keyMoved: "{{key}} spostato nella posizione {{position}}",
    keyOrderSaveFailed:
      "Impossibile salvare l'ordine delle chiavi. Resta in vigore l'ordinanza precedente.",
    keyOrderUnavailable:
      "Aggiorna Amble su questo computer per modificare l'ordine delle chiavi",
    keyOrderDraftScope:
      "Utilizzato per nuove conversazioni su questo dispositivo",
    keyOrderAgentScope: "Utilizzato per questa conversazione",
    keyCount: "tasto {{count}}.",
    keyCountPlural: "{{count}} tasti",
    connectionCount: "{{count}} connessione",
    connectionCountPlural: "{{count}} connessioni",
    searchKeysPlaceholder: "Cerca chiavi...",
    noKeysMatch: "Nessuna chiave corrisponde alla tua ricerca",
    searchConnectionsPlaceholder: "Cerca connessioni...",
    noConnectionsMatch: "Nessuna connessione corrisponde alla tua ricerca",
    automaticKeySwitching: "Commutazione automatica della chiave",
    automaticAccountSwitching: "Cambio automatico dell'account",
    automaticAccountSwitchingHint:
      "Utilizza il successivo account a cui hai effettuato l'accesso dopo un limite di utilizzo o un errore di accesso",
    automaticConnectionSwitching: "Commutazione automatica",
    automaticConnectionSwitchingHint:
      "Utilizzare l'account successivo o la chiave API dopo un limite di utilizzo o un errore di autenticazione",
    automaticConnectionScope:
      "Account di accesso e chiavi API per questo provider",
    automaticAccountScope:
      "Account di accesso solo per questo provider. Le chiavi API non sono incluse.",
    noSharedAccountModels:
      "Questi resoconti non hanno modelli in comune. Scegli un account per utilizzare i suoi modelli.",
    switchingEmptyModels:
      "Aggiungi una connessione per scegliere un modello per la commutazione automatica.",
    switchingRemovalHint:
      "La rimozione da questo elenco mantiene la connessione salvata.",
    automaticKeySwitchingHint:
      "Utilizza la chiave salvata successiva dopo un limite di velocità o un errore della chiave",
    automaticKeysShort: "auto",
    searchSharedModelsPlaceholder: "Cerca modelli condivisi...",
    turnOffAutomaticKeys: "Utilizzare solo {{key}}.",
    sharedModels: "Modelli condivisi",
    noSharedModels:
      "Queste chiavi non hanno modelli in comune. Scegli un modello da una chiave individuale o modifica le chiavi salvate in Connessioni.",
    automaticKeyScope:
      "Solo chiavi salvate. Le connessioni di accesso non sono incluse.",
  },
  providerCatalog: {
    title: "Aggiungi fornitore",
    search: "Cerca provider",
    noProviders: "Nessun fornitore trovato",
    clearSearch: "Cancella ricerca",
    actions: {
      add: "Aggiungi",
      addProvider: "Aggiungi {{provider}}",
      adding: "Aggiunta",
      installed: "Installato",
      cancel: "Annulla",
      installInstructions: "Istruzioni per l'installazione",
      installInstructionsFor: "{{provider}} istruzioni di installazione",
    },
    types: {
      acp: "ACP",
    },
    errors: {
      unableToInstall: "Impossibile installare il fornitore",
    },
  },
  providerSelection: {
    defaultModel: "predefinito",
    selectModel: "Seleziona modello",
    loading: "Caricamento...",
    error: "Errore",
    unavailable: "Non disponibile",
    unknownError: "Errore sconosciuto",
    readiness: {
      initialPromptRequired: "È richiesto il prompt iniziale",
      noProviders: "Nessun provider disponibile sull'host selezionato",
      modelDefaultsLoading:
        "Le impostazioni predefinite del modello sono ancora in caricamento",
      noModelAvailable:
        "Nessun modello disponibile per il fornitore selezionato",
      workspaceDirectoryNotFound: "Directory dell'area di lavoro non trovata",
      hostDisconnected: "L'host non è connesso",
    },
    notCheckedYet: "Non ancora verificato",
    checkingModels: "Controllo dei modelli…",
    failed: "non riuscito",
    notCheckedReason: "Nessun modello è stato ancora segnalato.",
  },
  devices: {
    title: "Dispositivi",
    waysToConnect: "Modi per connettersi",
    docs: "Documenti",
    docsAccessibility: "Apri la documentazione sulla connettività",
    relay: {
      title: "Relè",
      hint: "Nessuna configurazione, crittografia end-to-end, scansione di un codice QR.",
    },
    tailscale: {
      hint: "Direttamente sulla tailnet, inserisci un indirizzo",
      unavailable: "Tailscale non è in esecuzione su questo host",
      install: "Ottieni Tailscale",
      refresh: "Aggiorna",
      refreshing: "Rinfrescante...",
      waiting: "In attesa dell'avvio di Tailscale su questo host",
      alwaysOn:
        "Sempre attivo, perché questo host accetta già Tailscale connessioni",
      socket:
        "Disattivato, poiché questo host è in ascolto su un socket locale",
      launch: "Controllato dal comando che avvia questo host",
      update: "Aggiorna questo host per utilizzare Tailscale",
      updateDocs: "Come aggiornare",
      address:
        "Su un telefono con Tailscale, aggiungi un host a questo indirizzo",
      statusError: "Impossibile controllare Tailscale",
      turnOnError: "Impossibile accendere Tailscale",
      turnOffError: "Impossibile disattivare Tailscale",
      confirmTitle: "Disattivare Tailscale?",
      confirmMessage:
        "Questo dispositivo è connesso tramite Tailscale e perderà la connessione all'host.",
      confirmAction: "Disattiva",
    },
    connected: {
      title: "Clienti connessi",
      thisDevice: "Questo dispositivo",
      loading: "Caricamento dei client connessi...",
      empty: "Nessun client connesso",
      unavailable: "Impossibile caricare i client connessi",
      updateTitle: "Aggiorna questo host per visualizzare i client connessi",
      updateHint: "Questo host non segnala ancora i client connessi",
      permissionTitle: "È richiesta la gestione degli accessi",
      permissionHint:
        "La tua sessione non dispone dell'autorizzazione per visualizzare i client connessi",
      errorTitle: "Impossibile caricare i client connessi",
    },
    hosts: {
      title: "Host connessi",
      inbound: "In entrata",
      outbound: "In uscita",
      unnamed: "Ospite connesso",
      routedCount: "{{count}} instradato",
      routedSession: "Sessione instradata",
    },
    scopes: {
      fullAccess: "Accesso completo",
      readOnly: "Sola lettura",
      countOne: "1 ambito",
      countOther: "{{count}} ambiti",
      none: "Nessuna",
    },
    transport: {
      local: "Locale",
      tailscale: "Tailscale",
      relay: "Relè",
      hub: "Centro",
      via: "Tramite {{host}}",
      viaHost: "Tramite ospite",
      direct: "Diretto",
    },
    kind: {
      desktop: "Desktop",
      web: "Rete",
      mobile: "Mobile",
      hub: "Centro",
      plugin: "Collegare",
      client: "Cliente",
    },
    details: {
      permissions: "Autorizzazioni",
      connected: "Connesso",
      lastSeen: "L'ultima on-line",
      status: "Stato",
      version: "Versione",
      error: "Errore",
    },
    status: {
      connecting: "Connessione",
      reconnecting: "Riconnessione",
      offline: "Non in linea",
      disabled: "Disabilitato",
      error: "Errore",
    },
    time: {
      justNow: "Proprio adesso",
      minutesAgo: "{{count}}m fa",
      hoursAgo: "{{count}}h fa",
      daysAgo: "{{count}}d fa",
    },
    relayPaidHint:
      "Premium e superiori. Connessione gratuita alla rete locale o Tailscale.",
  },
  pairing: {
    hostPassword: {
      title: "Password per {{host}}",
      label: "Password dell'ospite",
    },
    hostConfirmation: {
      title: "Connettersi a questo host?",
      description:
        "Questo host sarà in grado di eseguire il codice in questa app e raggiungere gli altri host connessi. Connettiti solo se lo riconosci.",
      descriptionChanged:
        "Questo collegamento modifica il modo in cui ti connetti a questo host. L'host sarà in grado di eseguire il codice in questa app e raggiungere gli altri host connessi. Connettiti solo se lo riconosci.",
      hostLabel: "Ospite",
      fingerprintLabel: "Impronta digitale della chiave",
      relayLabel: "Relè",
      connect: "Collegare",
      savedHostLabel: "Ospite salvato",
      keyChanged: {
        title: "L'identità dell'host è cambiata",
        description:
          'Questo collegamento utilizza lo stesso ID host di "{{label}}", ma una chiave di crittografia diversa. Ciò accade se reimposti Amble su quella macchina o se qualcuno sta tentando di impersonare il tuo host.',
        passwordNote:
          "La sostituzione dell'identità cancella qualsiasi password salvata per questo host. Continua solo se reimposti tu stesso questo host.",
        savedKeyLabel: "Chiave salvata",
        newKeyLabel: "Nuova chiave",
        replace: "Sostituisci l'identità dell'host",
      },
    },
    connectionMethods: {
      title: "Aggiungi connessione",
      direct: {
        title: "Connessione diretta",
        description: "Rete locale o VPN.",
      },
      remoteSsh: {
        title: "Remoto SSH",
        description: "Connettersi tramite il client desktop SSH.",
      },
      scanQr: {
        title: "Eseguire la scansione del codice QR.",
        description: "Connessione relè crittografata.",
      },
      pasteLink: {
        title: "Incolla il collegamento di abbinamento",
        description: "Connessione relè crittografata.",
      },
      methodsLabel: "Metodi di connessione",
      intentPrompt:
        "Continua il tuo lavoro collegandoti a Amble su un altro computer.",
    },
    direct: {
      title: "Connessione diretta",
      fields: {
        host: "Ospite",
        port: "Porta",
        password: "Password",
        optional: "Opzionale",
        useSsl: "Utilizza SSL",
        connectionUri: "Connessione URI",
      },
      modes: {
        form: "Modulo",
        uri: "URI",
        uriOnlyLink: "I collegamenti di accoppiamento funzionano solo come URI",
      },
      passwordVisibility: {
        show: "Mostra password",
        hide: "Nascondi la password",
      },
      actions: {
        cancel: "Annulla",
        connect: "Collegare",
        connecting: "Connessione...",
      },
      errors: {
        hostRequired: "L'host è obbligatorio",
        invalidPort: "La porta deve essere compresa tra 1 e 65535",
        invalidConnection: "Connessione non valida",
        failedTitle: "Connessione non riuscita",
        failedToConnect: "Non siamo riusciti a connetterci a {{endpoint}}.",
        noAdditionalDetails: "{{detail}} (nessun dettaglio aggiuntivo fornito)",
        timedOut:
          "Connessione scaduta. Controlla l'host/la porta e la tua rete.",
        refused:
          "Connessione rifiutata. Il server è in esecuzione a questo indirizzo?",
        hostNotFound: "Host non trovato. Controlla il nome host e riprova.",
        hostUnreachable:
          "L'host è irraggiungibile. Controlla la tua rete e il firewall.",
        tlsError:
          "Errore TLS. Le connessioni dirette utilizzano SSL solo quando un terminatore TLS si trova davanti al demone.",
        unableToConnect:
          "Impossibile connettersi. Controlla l'host/porta e che il demone sia raggiungibile.",
        details: "Dettagli: {{detail}}",
      },
      helper: "Inserisci l'indirizzo di un server Amble.",
    },
    remoteSsh: {
      title: "Remoto SSH",
      helper: "Connettersi a un demone Amble in esecuzione sull'host remoto.",
      fields: {
        target: "SSH ospite",
        password: "Password del demone",
        optional: "Opzionale",
      },
      passwordVisibility: {
        show: "Mostra password",
        hide: "Nascondi la password",
      },
      actions: {
        cancel: "Annulla",
        connect: "Collegare",
        connecting: "Connessione...",
      },
      errors: {
        targetRequired: "SSH host è obbligatorio",
        invalidTarget: "Inserisci un host ssh:// valido",
        failedToConnect: "Impossibile connettersi tramite SSH. {{detail}}",
      },
    },
    link: {
      title: "Incolla il collegamento di abbinamento",
      helper: "Incolla il collegamento di accoppiamento dal tuo server.",
      label: "Collegamento di accoppiamento",
      errors: {
        required: "Incolla un collegamento di abbinamento (.../#offer=...)",
        missingOffer: "Il collegamento deve includere #offerta=...",
        emptyOffer: "Il payload dell'offerta è vuoto",
        invalid: "Collegamento di accoppiamento non valido",
        unableToPair: "Impossibile associare l'host",
      },
      alert: {
        failedTitle: "Associazione non riuscita",
      },
      actions: {
        cancel: "Annulla",
        pair: "Paio",
        pairing: "Associazione...",
      },
    },
    scan: {
      title: "Scansione QR",
      webUnavailableTitle: "Non disponibile sul web",
      webUnavailableBody:
        'QR la scansione non è supportata nella build web. Utilizza invece "Incolla collegamento".',
      backToSettings: "Torna alle Impostazioni",
      cameraPermissionTitle: "Autorizzazione della fotocamera",
      cameraPermissionBody:
        "Consenti l'accesso alla fotocamera per scansionare il codice di accoppiamento QR dal tuo demone.",
      grantPermission: "Concedere l'autorizzazione",
      pairing: "Associazione...",
      unableToPair: "Impossibile associare l'host",
      errorTitle: "Errore",
      notAmbleCode: "Quel codice QR non è un codice di accoppiamento Amble.",
      invitationFailed:
        "Non potevo accettare quell'invito. Controlla che sia aggiornato e riprova.",
    },
    device: {
      loadingOffer: "Caricamento offerta di abbinamento...",
      failedToLoadOffer: "Impossibile caricare l'offerta di abbinamento.",
      relayDisabled:
        "Il relè non è abilitato. Abilita il relè per associare un dispositivo.",
      enableTitle: "Abilitare il relè?",
      enableDescription:
        "Relay consente a questo dispositivo di connettersi da qualsiasi luogo. Il traffico di accoppiamento è crittografato end-to-end.",
      relayDocs: "Come funziona il relè",
      relayDocsAccessibility: "Leggi come funziona il relè Amble.",
      enableRelay: "Abilita relè",
      enablingRelay: "Abilitazione...",
      notNow: "Non ora",
      directConnectionHint:
        "Senza inoltro, connettiti direttamente tramite TCP, Tailscale o un'altra VPN. Non viene creato alcun codice QR.",
      tailscaleDocs: "Configura Tailscale",
      tailscaleDocsAccessibility: "Leggi come connetterti tramite Tailscale",
      updateRequired:
        "Aggiorna l'host per abilitare l'inoltro dal Amble Desktop.",
      unavailable: "Offerta di abbinamento non disponibile.",
      hint: "Scansiona questo codice QR con Amble sul tuo telefono o copia il link sottostante.",
      securityWarning:
        "Tratta questo collegamento di accoppiamento come una password. Chiunque ne sia in possesso può accedere a questo demone.",
      qrUnavailable: "QR codice non disponibile.",
      qrAccessibility: "Codice di abbinamento QR.",
      retry: "Riprova",
      copy: "Copia",
      copied: "Copiato",
    },
  },
  realtimeVoice: {
    actions: {
      mute: "Disattiva la voce in tempo reale",
      unmute: "Riattiva la voce in tempo reale",
      stop: "Interrompe la voce in tempo reale e interrompe la svolta",
    },
  },
  rewind: {
    tooltip: "Riavvolgi questo messaggio",
    warning: "Questa azione non può essere annullata",
    actions: {
      conversation: "Riavvolgi la conversazione",
      files: "Riavvolgi i file",
      both: "Riavvolgi conversazioni e file",
    },
    errors: {
      failed: "Impossibile riavvolgere l'agente",
    },
    scopeWarning:
      "È possibile ripristinare solo le modifiche salvate da questo agente. I comandi e altre modifiche potrebbero rimanere.",
    descriptions: {
      conversation:
        "Ritorna a questo messaggio. I file correnti rimangono così come sono.",
      files:
        "Ripristina le modifiche ai file tracciate fino a questo punto. La chat rimane così com'è.",
      both: "Torna a questo messaggio e ripristina le modifiche ai file tracciate.",
    },
    review: "Esaminare le modifiche",
    reviewHint:
      "Visualizza i file modificati prima di decidere cosa conservare",
  },
  diffViewer: {
    empty: "Nessuna modifica da visualizzare",
  },
  serviceUrl: {
    title: "Apri collegamento",
    message: "Aprire {{url}}?",
    inPaseo: "Nel Amble",
    externalBrowser: "Browser esterno",
    dontAskAgain: "Non chiedermelo più",
  },
  downloads: {
    requestTokenFailed: "Impossibile richiedere il token di download.",
    hostUnavailable: "L'host di download non è disponibile.",
    cancelled: "Il download è stato annullato.",
    failed: "Impossibile scaricare il file.",
    httpFailed:
      "Il computer non è riuscito a inviare il file (HTTP {{status}}). Prova a scaricare di nuovo. (FILE_DOWNLOAD_HTTP_FAILED)",
    shareFile: "Condividi file",
    shareFileNamed: "Condividi {{fileName}}",
    saveOrShare: "Salva o condividi",
    readyToShare: "Pronto per salvare o condividere",
    shareFailed:
      "Impossibile condividere il file. Riprova o scaricalo di nuovo. (DOWNLOAD_SHARE_FAILED)",
    open: "Apri",
    showInFolder: "Mostra nella cartella",
    openFailed:
      "Impossibile aprire il file salvato. Riprova o mostralo nella sua cartella. (DOWNLOAD_OPEN_FAILED)",
    revealFailed:
      "Non è stato possibile visualizzare il file salvato. Riprova. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "I download di inoltro non sono ancora configurati",
    relayWarningMessage:
      "Connettiti direttamente a questo computer, quindi riprova a eseguire il download. Nessun file è stato scaricato.",
    directRequired:
      "Connettiti direttamente a questo computer, quindi riprova a eseguire il download. I download dei relè non sono ancora disponibili. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "La connessione al computer è cambiata. Prova a scaricare di nuovo. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "Questo dispositivo non può aprire il foglio di salvataggio o condivisione. (FILE_DOWNLOAD_SAVE_NON DISPONIBILE)",
    browserStarted: "Download inviato al tuo browser",
  },
  menu: {
    backdrop: "Sfondo del menu",
  },
  subagents: {
    parent: {
      backToParent: "Torniamo al genitore",
      backTo: "Torna a {{label}}",
      parentAgent: "Agente genitore",
      openParent: "Genitore aperto",
      parent: "Genitore",
    },
    title: "Subagenti",
    pillLabelOne: "1 subagente",
    pillLabelMany: "{{count}} subagenti",
    pillLabelWorking: "{{count}} funzionante",
    pillLabelFailed: "{{count}} non è riuscito",
    pillLabelNeedsInputOne: "1 necessita di input",
    pillLabelNeedsInputMany: "{{count}} necessitano di input",
    pillLabelReadyToReview: "{{count}} pronto per la revisione",
    detachAction: "Stacca {{label}}",
    detachTooltip: "Stacca il subagente",
    archiveAction: "Archivio {{label}}",
    archiveTooltip: "Subagente archivio",
    archiveFinishedAction: "Archivia i subagenti terminati",
    archiveFinishedRetry: "Riprova ({{failed}}/{{total}})",
    pillLabelWorkingOne: "1 subagente funzionante",
    pillLabelCompactRunning: "{{count}} in esecuzione",
    pillLabelCompactDone: "{{count}} fatto",
    rowStateRunning: "In corso",
    rowStateNeedsInput: "necessita di input",
    rowStateReadyToReview: "pronto per la revisione",
    rowStateFailed: "non riuscito",
    modelNotReported: "Modello non segnalato",
    modelNotReportedExplanation:
      "Il fornitore non ha segnalato il modello per questo turno.",
    rowModelAccessibility: "modello {{model}}",
    parentSubagentAction: "Torna al subagente principale",
    parentAgentAction: "Torniamo alla conversazione con i genitori",
  },
  panels: {
    renderError: {
      title: "Impossibile mostrare questo pannello",
    },
    draft: {
      newAgent: "Nuovo agente",
      creatingAgent: "Agente di creazione",
    },
    file: {
      filePanels: {
        pickerTitleExtension: "Apri i file .{{extension}} con",
        pickerTitleFilename: "Apri {{filename}} con",
        dontAskAgain: "Non chiedermelo più",
        use: "Usa",
        openWith: "Apri con…",
        alwaysUseExtension: "Utilizzare sempre per .{{extension}}",
        alwaysUseFilename: "Utilizza sempre per {{filename}}",
        option: "{{title}} — {{owner}}",
        builtin: {
          owner: "Amble",
          markdown: "Markdown",
          html: "HTML",
          image: "Immagine",
          source: "Fonte",
          pdf: "PDF",
          office: "Documento d'ufficio",
          apple: "Documento Apple",
          spreadsheet: "Foglio di calcolo",
          ebook: "E-libro",
          archive: "Archivia",
        },
      },
      directoryMissing: "Directory dell'area di lavoro non trovata.",
      loading: "Caricamento file...",
      noPreview: "Nessuna anteprima disponibile",
      binaryPreviewUnavailable: "Anteprima binaria non disponibile",
      tooLargeToDisplay: "Questo file è troppo grande per essere visualizzato",
      documentUnsupported:
        "{{type}} file non possono essere visualizzati su questo dispositivo",
      failedToLoad: "Impossibile caricare il file",
      notFound: "File non trovato",
      failedToLoadPreview: "Impossibile caricare l'anteprima del file",
      editor: {
        preview: "Anteprima",
        source: "Fonte",
        fileSize: "Dimensioni del file {{size}}",
        lines: "{{count}} righe",
        editorStatus: "Stato dell'editore {{status}}",
        unsavedChanges: "Modifiche non salvate",
        saving: "Risparmio...",
        saveFailed: "Salvataggio non riuscito",
        changedOnDisk: "Modificato su disco",
        vimMode: "Modalità Vim {{mode}}",
        cursor: "Riga {{line}}, colonna {{column}}",
        deletedTitle: "File eliminato sul disco",
        preservedDescription: "La copia aperta viene conservata.",
        conflictDescription:
          "Il buffer locale è stato preservato. Scegli quale versione mantenere.",
        overwrite: "Sovrascrivi",
        reload: "Ricaricare",
        reloadTitle: "Ricaricare dal disco?",
        reloadMessage: "Le modifiche locali andranno perse.",
        saved: "Salvato",
        checkFailedTitle: "Impossibile controllare il file sul disco",
        compareVersions: "Confronta le versioni",
        hideComparison: "Nascondi il confronto",
        versionOriginal: "Originale (ultimo caricato)",
        versionOnComputer: "Su questo computer",
        versionYourDraft: "La tua bozza non salvata",
      },
      videoLocalOnly:
        "La riproduzione video non è disponibile su connessioni remote. Aprilo sull'host o connettiti tramite LAN.",
      pdf: {
        download: "Scaricamento",
        options: "Opzioni",
        continuous: "Scorrimento continuo",
        single: "Pagina singola",
        print: "Stampa",
        preparingPrint: "Preparazione del PDF per la stampa…",
        printFailed:
          "Impossibile stampare questo PDF. Scaricalo e stampalo in un'app PDF.",
        zoom: "Zoom",
        title: "Lettore PDF",
        previous: "Pagina precedente",
        next: "Pagina successiva",
        page: "Pagina",
        zoomIn: "Ingrandisci",
        zoomOut: "Rimpicciolisci",
        fit: "Adatta alla larghezza",
        failed:
          "Impossibile visualizzare questo PDF. Prova a scaricarlo e ad aprirlo in un'app PDF.",
        password: "Password PDF",
        unlock: "Apri PDF",
        wrongPassword: "Password errata. Riprova.",
        unavailable:
          "Questo computer non ha inviato i contenuti PDF. Scarica il file o aggiorna Amble su quel computer.",
      },
      videoPlayerLabel: "Lettore video per {{filename}}",
    },
    files: {
      label: "File",
      subtitle: "File dell'area di lavoro",
      tooltip: "Sfoglia i file dell'area di lavoro",
      chooseFile: "Scegli un file",
    },
    pullRequest: {
      label: "Richiesta pull",
      subtitle: "Estrai i dettagli della richiesta",
      emptyTitle: "Nessuna richiesta pull ancora",
      emptyDescription:
        "Crea una richiesta pull per questo checkout per vederne i dettagli qui.",
    },
    diff: {
      changesLabel: "Cambiamenti",
      diffLabel: "Diff",
      changesSubtitle: "Albero di lavoro diff",
      commitSubtitle: "Differenza di commit",
      uncommittedSubtitle: "Modifiche non vincolate",
      baseSubtitle: "Rispetto a {{baseRef}}",
      directoryMissing: "Directory dell'area di lavoro non trovata.",
      empty: "Nessun cambiamento",
      loadError: "Impossibile caricare il differenziale",
      capabilityMissing:
        "Aggiorna l'host per visualizzare le differenze di commit.",
    },
    repository: {
      currentRepository: "Deposito attuale",
      repositoryViews: "Viste del repository",
      fetchRemote: "Recupera {{remote}}",
      openRepositoryIn: "Apri il repository in {{target}}",
      openIn: "Apri tra {{target}}",
      noLocalChanges: "Nessun cambiamento locale",
      selectChangedFile: "Seleziona un file modificato",
      cleanWorktreeHint:
        "Non sono presenti modifiche non confermate in questo albero di lavoro. Scegli cosa fare dopo.",
      reviewFilesHint:
        "Seleziona un file a sinistra per esaminarne il funzionamento e le modifiche graduali.",
      reviewBranch: "Esamina questo ramo",
      viewRepositoryFiles: "Visualizza i file nel tuo repository",
      openRepositoryOnGitHub: "Apri la pagina del repository su GitHub",
      viewOnGitHub: "Visualizza su GitHub",
      gitToolsLabel: "Git strumenti",
      gitTools: {
        "500": "/500",
        desktopFilter: "Filtro",
        desktopFilterLabel: "Filtra i file modificati",
        desktopFilesCount: "{{count}} ha cambiato file",
        desktopFilterEmpty: "Nessun file corrisponde a questo filtro.",
        desktopSummary: "Riepilogo (richiesto)",
        desktopCommitOptions: "Opzioni di impegno",
        desktopCommitBranch: "Impegnati con {{branch}}",
        desktopNoChanges: "Nessun cambiamento locale",
        metadataScanLimit:
          "Git i metadati sono troppo grandi per essere scansionati in modo sicuro. Sul computer selezionato, esegui `git maintenance run` in questo repository (o sposta i dati degli strumenti di grandi dimensioni fuori dalla cartella .git), quindi riprova.",
        maintenanceOptimize: "Ottimizza il deposito",
        maintenanceOrTerminal:
          "Oppure eseguilo in un terminale sul computer selezionato:",
        maintenanceCopyCommand: "Copia comando",
        maintenanceReviewTitle: "Ottimizzare questo repository?",
        maintenanceReviewBody:
          "Rami, tag, archivi, cronologia e file dell'albero di lavoro non vengono eliminati. Puoi interromperlo in qualsiasi momento.",
        maintenanceConfirm: "Eseguire la manutenzione",
        maintenanceNotNow: "Non ora",
        maintenancePlanning: "Controllo del repository…",
        maintenanceRunning:
          "Ottimizzazione… passaggio {{current}} di {{total}}",
        maintenanceStop: "Interrompi",
        maintenanceDone:
          "Ottimizzato. Voci {{before}} → {{after}}. Ricaricamento in corso...",
        maintenanceFailed:
          "La manutenzione non è terminata. Niente è stato cancellato. Riprova o esegui il comando in un terminale.",
        maintenanceCancelled:
          "La manutenzione è stata interrotta. Niente è stato cancellato.",
        maintenanceUnavailable:
          "Optimize non è disponibile per questo repository o computer.",
        maintenancePruneNote:
          "git worktree prune rimuove la registrazione degli alberi di lavoro collegati la cui cartella risulta mancante. Nessun file dell'albero di lavoro viene eliminato e i rami rimangono.",
        maintenancePruneCount:
          "Alberi di lavoro collegati con una cartella mancante: {{count}}. git worktree prune rimuove solo la loro registrazione; nessun file dell'albero di lavoro viene eliminato e i rami rimangono.",
        maintenanceSkippedNote:
          "È stato saltato un passaggio che non si applicava a questo repository.",
        localProtectionProtectedReason:
          "Questa filiale locale è protetta. Chiedi a qualcuno con accesso completo di esaminarne la protezione prima di eliminarlo o rinominarlo.",
        localProtectionUnknownReason:
          "Questo ramo locale necessita di una decisione esplicita e non protetta da parte di qualcuno con accesso completo prima dell'eliminazione o della ridenominazione.",
        localProtectionStale:
          "La protezione del ramo locale è cambiata. Ispezionarlo di nuovo prima di un'altra modifica.",
        localProtectionUnavailable:
          "La protezione del ramo locale non è disponibile. Verificare il computer e il progetto selezionati, quindi ispezionarli nuovamente.",
        localProtectionOwner:
          "Solo le persone con accesso completo possono gestire la protezione della filiale locale.",
        localProtectionUnknownResult:
          "Il risultato della modifica della protezione è sconosciuto. Ispezionare la protezione locale prima di un'altra modifica.",
        localProtectionBranchUnknownResult:
          "Il risultato della modifica del ramo è sconosciuto. Aggiorna e ispeziona le filiali locali prima di un altro cambiamento.",
        localProtectionTitle: "Protezione della filiale locale",
        localProtectionHelp:
          "Le decisioni sull'accesso completo si applicano all'eliminazione locale e alla ridenominazione in questo progetto. La protezione remota è gestita separatamente.",
        localProtectionRef: "Rif. filiale locale completa",
        localProtectionInspect: "Ispezionare la protezione locale",
        localProtectionRetry:
          "Ispezionare nuovamente la protezione locale prima di un'altra modifica.",
        localProtectionSave: "Salva la protezione della filiale locale",
        localProtectionEffect:
          "Contrassegna {{ref}} nel progetto {{project}} come {{status}}. Le decisioni protette o sconosciute bloccano l'eliminazione e la ridenominazione locale, inclusa la ridenominazione con questo nome.",
        remoteCleanupTitle: "Pulizia dei rami remoti unita",
        remoteCleanupDelete: "Pulisci il ramo remoto unito",
        remoteCleanupHelp:
          "Seleziona un ramo e una base sullo stesso telecomando. La pulizia richiede una decisione esplicita non protetta e commit disponibili localmente che dimostrino che il ramo si è unito a quella base.",
        remoteCleanupBase: "Ramo base remoto completo rif",
        remoteCleanupExample: "Ad esempio, arbitri/testa/principale",
        remoteCleanupInspect: "Ispeziona il ramo remoto unito",
        remoteCleanupReview: "Esaminare la pulizia dei rami remoti",
        remoteCleanupRetry:
          "Ispeziona nuovamente il ramo e la base prima di un'altra pulizia.",
        remoteCleanupEffect:
          "Elimina {{ref}} ({{oid}}), unito in {{baseRef}} ({{baseOid}}), dal remoto {{remote}}, destinazione {{destination}}, con criterio non protetto {{revision}}. Il ramo base, i rami locali e i file vengono conservati.",
        remoteCleanupReady:
          "Questo ramo viene unito alla base remota selezionata.",
        remoteCleanupNotMerged:
          "Questo ramo non risulta unito alla base remota selezionata.",
        remoteCleanupObjects:
          "Gli oggetti commit non sono disponibili localmente. Esamina nuovamente dopo aver ottenuto i commit richiesti tramite il flusso di lavoro di recupero esistente.",
        remoteCleanupBaseAbsent: "Il ramo base remoto è assente.",
        remoteCleanupSameBase:
          "La filiale candidata non può essere la propria base.",
        remoteDeletionTitle: "Cancellazione ramo remoto",
        remoteDeletionDelete: "Elimina ramo remoto",
        remoteDeletionHelp:
          "È possibile eliminare solo un ramo esplicitamente non protetto su questa esatta destinazione remota.",
        remoteDeletionInspect: "Ispeziona l'eliminazione del ramo remoto",
        remoteDeletionReview: "Esaminare l'eliminazione del ramo remoto",
        remoteDeletionRetry:
          "Ispeziona nuovamente questo ramo remoto prima di un'altra eliminazione.",
        remoteDeletionAbsent: "Il ramo remoto è assente.",
        remoteDeletionEffect:
          "Elimina {{ref}} ({{oid}}) dal remoto {{remote}}, destinazione {{destination}}, con criterio non protetto {{revision}}. Ciò rimuove solo il ramo remoto. I rami e i file locali vengono conservati.",
        remoteTagProtectionTitle: "Protezione remota dei tag",
        remoteTagProtectionHelp:
          "Le decisioni sui tag si applicano a questa destinazione remota e al rif tag completo. Le decisioni del ramo non concedono alcuna autorità sui tag.",
        remoteTagProtectionSave: "Salva la protezione dei tag remoti",
        remoteTagProtectionRetry:
          "Ispezionare nuovamente questo tag remoto prima di un'altra modifica alla protezione.",
        remoteTagProtectionEffect:
          "Contrassegnare {{ref}} ({{oid}}) sul telecomando {{remote}}, destinazione {{destination}}, come {{status}}. Ciò modifica la protezione del tag solo per questa destinazione e preserva il tag remoto.",
        remoteTagDeletionTitle: "Cancellazione remota dei tag",
        remoteTagDeletionDelete: "Elimina tag remoto",
        remoteTagDeletionHelp:
          "È possibile eliminare solo un tag esplicitamente non protetto su questa esatta destinazione remota.",
        remoteTagDeletionInspect: "Ispeziona l'eliminazione dei tag remoti",
        remoteTagDeletionReview: "Esaminare l'eliminazione dei tag remoti",
        remoteTagDeletionRetry:
          "Ispeziona nuovamente questo tag remoto prima di un'altra eliminazione.",
        remoteTagDeletionAbsent: "Il tag remoto è assente.",
        remoteTagDeletionEffect:
          "Elimina {{ref}} ({{oid}}) dal remoto {{remote}}, destinazione {{destination}}, con criterio non protetto {{revision}}. Ciò rimuove solo il tag remoto selezionato. I tag e i file locali vengono conservati.",
        remoteTagDeletionAcknowledge:
          "Capisco che questo elimina il tag remoto selezionato.",
        remoteProtectionTitle: "Protezione del ramo remoto",
        remoteProtectionHelp:
          "Le decisioni si applicano a questa destinazione remota e al rif. completo della filiale. Le decisioni delle filiali locali non concedono alcuna autorità remota.",
        remoteProtectionRef: "Rif. filiale remota completa",
        remoteProtectionExample: "Ad esempio, riferimenti/teste/argomento",
        remoteProtectionDecision: "Decisione di protezione",
        remoteProtectionUnknown: "Protezione sconosciuta",
        remoteProtectionProtected: "Protetto",
        remoteProtectionUnprotected: "Non protetto",
        remoteProtectionObserved: "Protezione osservata: {{status}}",
        remoteProtectionInspect: "Ispezionare la protezione remota",
        remoteProtectionReview: "Esaminare la modifica della protezione",
        remoteProtectionRetry:
          "Ispezionare nuovamente il telecomando prima di un'altra modifica della protezione.",
        remoteProtectionSave: "Salva protezione remota",
        remoteProtectionEffect:
          "Contrassegnare {{ref}} ({{oid}}) sul telecomando {{remote}}, destinazione {{destination}}, come {{status}}. Ciò modifica la protezione solo per questa destinazione e preserva il ramo remoto.",
        tagPublishTitle: "Pubblica etichetta",
        tagPublishHelp:
          "Ispezionare il telecomando selezionato prima di rivedere la pubblicazione. I tag remoti esistenti vengono conservati.",
        tagPublishRemote: "Nome remoto",
        tagPublishRef: "Rif. etichetta completa",
        tagPublishExample: "Ad esempio, refs/tags/v1.0.0",
        tagPublishInspect: "Ispezionare il tag remoto",
        tagPublishReview: "Revisione della pubblicazione",
        tagPublishScope: "Pubblicazione tag remota",
        tagPublishRetry:
          "Ispezionare nuovamente prima di un altro tentativo di pubblicazione.",
        tagPublishEffect:
          "Pubblica {{ref}} ({{oid}}) sul {{remote}} remoto. Questo contatta il telecomando e crea questo tag lì.",
        readHistory: "Leggi la storia",
        showBlame: "Mostra la colpa",
        compareChanges: "Confronta i cambiamenti",
        baseReference: "Riferimento di base",
        headReference: "Riferimento capo",
        optionalReference: "Riferimento (facoltativo)",
        filePath: "Percorso del file",
        optionalFilePath: "Percorso del file (facoltativo)",
        firstLine: "Prima riga",
        lineCountBound: "Conteggio righe (fino a 200)",
        followFileRenames: "Segui le rinominazioni dei file",
        followRenames: "Segui le rinominazioni",
        followingRenames: "In seguito rinomina",
        renamesNotFollowed: "Le ridenominazioni non sono seguite",
        compareReadOnlyExplanation:
          "Confronta i cambiamenti dall'antenato comune a Head. Questo legge il repository senza modificare il ramo o i file.",
        readConnectRequired:
          "Connettersi a un computer di supporto con accesso a quest'area di lavoro per leggere i dettagli del repository.",
        readOffline:
          "Non in linea. Visualizzazione dei dettagli del repository caricato in precedenza.",
        readDenied:
          "Questi dettagli del repository non sono disponibili con il tuo accesso.",
        readUnsupported:
          "Questo computer non supporta questi dettagli del repository.",
        readFailed: "Impossibile caricare i dettagli del repository.",
        readLoading: "Caricamento dei dettagli del repository…",
        rootComparison: "Rispetto ad un albero vuoto",
        firstParentComparison: "Rispetto al genitore 1 (primo genitore)",
        selectedParentComparison: "Rispetto al genitore {{parent}}",
        compareParent: "Confronta con il genitore",
        chooseParent: "Scegli genitore",
        binary: "Binario",
        historyOfFile: "Storia di questo file",
        blameAtCommit: "Colpa di questo impegno",
        noCommitComparisonChanges:
          "Nessuna modifica ai file in questo confronto.",
        backToBranches: "< Rami",
        mergeBaseComparison:
          "Modifiche su {{head}} dalla fusione base {{base}}",
        showingChangedFiles: "Visualizzazione di {{count}} file modificati",
        noComparisonChanges:
          "Per questo confronto non sono state restituite modifiche.",
        continueOlderResults: "Continua con i risultati più vecchi",
        loadMore: "Carica di più",
        noMoreResults: "Nessun altro risultato restituito.",
        retainedWindowFull:
          "Questa finestra mantenuta è piena. Continuare esplicitamente ai risultati successivi; il tuo lavoro selezionato rimane selezionato.",
        perPathComparison:
          "Confronto per percorso; non viene mostrata una patch di ridenominazione combinata.",
        structuredDiffUnavailable:
          "Il differenziale strutturato di questo file non è disponibile da questo computer.",
        backToCommit: "Torniamo a impegnarci",
        backToBlame: "Torniamo alla colpa",
        blameProvenance: "Colpa · {{path}} @ {{oid}}",
        noLinesInRange: "Nessuna riga in questo intervallo.",
        previousLines: "Righe precedenti",
        loadNextLines: "Carica le righe successive",
        searchLoadedCommits: "Cerca i commit caricati",
        searchHistory: "Cronologia delle ricerche",
        clearSearch: "Cancella ricerca",
        showingLoadedCommits:
          "Visualizzazione di {{count}} commit. La ricerca copre solo i commit caricati.",
        noMatchingLoadedCommits: "Nessun commit caricato corrispondente.",
        continueOlderCommits: "Continua con i commit precedenti",
        nativeDetailsUpdateRequired:
          "Questo computer necessita di un aggiornamento per mostrare i dettagli del commit nativo.",
        compareWithCurrentBranch: "Confronta con la filiale attuale…",
        followNeedsPath:
          "Scegli un percorso file prima di procedere alla ridenominazione.",
        invalidBlameRange:
          "Immettere un percorso e un intervallo di righe con numeri interi fino a 200 righe.",
        invalidCompareRefs: "Inserisci due riferimenti Git validi.",
        invalidHistoryRefPath:
          "Immettere un riferimento Git valido e un percorso relativo al repository.",
        continueHistoryWindow:
          "Passa alla successiva finestra della cronologia conservata.",
        continueComparisonWindow:
          "Passare alla successiva finestra di confronto conservata.",
        selectLines: "Seleziona linee",
        lineSelectionLimit:
          "Selezionare al massimo 1.000 righe modificate per operazione.",
        selectedPatchTooLarge:
          "Questa selezione è troppo grande per essere applicata. Seleziona meno righe modificate.",
        finishSelecting: "Completa la selezione",
        selectChangedLine: "Seleziona {{kind}} riga {{line}}",
        stageSelectedLines: "Linee selezionate dello stage",
        unstageSelectedLines: "Rimuovi la scena dalle linee selezionate",
        discardFile: "Elimina file...",
        discardSelectedLinesLabel: "Scarta le righe selezionate...",
        discardSelectedLines: "Scarta le righe selezionate",
        discardWorkingFileChanges: "Elimina le modifiche al file di lavoro",
        deleteUntrackedFile: "Elimina il file non tracciato",
        permanentDeleteUntrackedFile:
          "Elimina definitivamente il file non tracciato {{path}}. Git non ha una versione salvata da recuperare. Nessuna directory viene rimossa in modo ricorsivo.",
        restoreWorkingFromIndex:
          "Ripristina {{path}} dall'indice corrente. I cambiamenti graduali rimangono intatti; le modifiche di lavoro non salvate in questo file andranno perse.",
        untrackedDeleteAcknowledgement:
          "Sono consapevole che questo file non tracciato verrà eliminato definitivamente e non potrà essere recuperato da Git.",
        untrackedLinesAcknowledgement:
          "Sono consapevole che il testo selezionato in questo file non tracciato verrà rimosso in modo permanente e non potrà essere recuperato da Git.",
        discardSelectedLinesMessage:
          "File: {{path}}. Righe selezionate: {{count}}. Eliminare queste modifiche operative. Il testo di lavoro non selezionato e le modifiche graduali rimangono intatti. L'operazione non può essere annullata qui.",
        selectedLinesCount: "Righe selezionate: {{count}}",
        selectChangedLinesHint:
          "Seleziona le righe modificate per scegliere un'azione. Le righe di contesto sono di sola lettura.",
        clearLineSelection: "Cancella selezione",
        conflictDiscardUnavailable:
          "L'eliminazione non è disponibile per i file in conflitto.",
        lineSelectionUnavailable:
          "La selezione della linea non è disponibile per questo differenziale. Utilizza le azioni file o blocchi supportate.",
        nativeOperationUnsupported:
          "Il Amble di questo computer non supporta questa operazione Git. Aggiornalo e aggiorna.",
        staleDiffRecovery:
          "Questa differenza è cambiata. Aggiornalo e rivedilo prima di selezionare nuovamente le righe.",
        invalidLineRecovery:
          "Le linee selezionate non corrispondono più a questa differenza. Aggiornali e selezionali di nuovo.",
        unsupportedLineRecovery:
          "Le operazioni di linea non sono disponibili per questa differenza. Utilizza un'azione a livello di file supportata.",
        unmergedPathRecovery:
          "La selezione e l'eliminazione della riga non sono disponibili per i file in conflitto. Apri il file per risolverlo.",
        destructiveConfirmationRequired:
          "Esaminare e confermare questa operazione distruttiva prima di riprovare.",
        branchActionsAccessibility: "Azioni per la filiale {{name}}",
        stashActionsAccessibility: "Azioni per la scorta {{index}}",
        remoteActionsAccessibility: "Azioni per remoto {{name}}",
        operationMerge: "Unisci",
        operationRebase: "Ribasare",
        operationCherryPick: "Scegli la ciliegia",
        operationRevert: "Ripristina",
        networkOwnerRequired:
          "Solo le persone con accesso completo possono gestire i telecomandi o recuperare con gli strumenti nativi Git.",
        accessDenied:
          "L'accesso a questo repository è negato. Controlla l'accesso al progetto del computer selezionato.",
        repositoryChangedRetry:
          "Il deposito è cambiato. Aggiorna e rivedi lo stato corrente prima di riprovare.",
        repositoryReadChanged:
          "Il repository è cambiato durante la lettura. Aggiorna per caricare uno snapshot coerente.",
        workspaceChangedRetry:
          "Questo spazio di lavoro è cambiato. Aggiorna e verifica l'area di lavoro selezionata prima di riprovare.",
        cleanTreeRequired:
          "Effettua il commit o l'archiviazione delle modifiche non completate prima di iniziare questa operazione.",
        unresolvedConflictsRecovery:
          "Risolvi e metti in scena ogni conflitto prima di continuare.",
        continueRequired:
          "Utilizza Continua per l'operazione Git corrente invece di creare un commit ordinario.",
        repositoryOutputLimit:
          "L'output del repository è troppo grande per questa visualizzazione. Utilizza una selezione di file più piccola o la visualizzazione Modifiche esistente.",
        noMatchingOperation:
          "L'operazione Git è cambiata o è già terminata. Aggiorna prima di continuare.",
        repositoryRootRequired:
          "Questo spazio di lavoro deve utilizzare la radice del repository approvata per eseguire gli strumenti nativi Git.",
        hostUpdateRequired:
          "Il Amble di questo computer necessita di un aggiornamento per utilizzare gli strumenti nativi Git.",
        mainlineRequired:
          "Seleziona un genitore della linea principale prima di riprodurre questo commit di unione.",
        invalidMainline:
          "Scegli uno dei genitori effettivi di questo commit di unione.",
        fileAccessDenied:
          "Questo file non può essere visualizzato o gestito con l'accesso corrente di questo progetto. Scegli un altro file o controlla l'accesso al progetto del computer.",
        commitStagedFiles: "Applica {{count}} file in stage",
        discardFilesAndReset:
          "Elimina {{count}} i file modificati e ripristina",
        amendCommitWarning:
          "La modifica sostituisce {{sha}} “{{subject}}”. Se già spinto, altri potrebbero averlo e dovrai forzare la spinta, cosa che non è disponibile qui.",
        replaceCommitConfirmation:
          "Sostituisci {{sha}} con i contenuti allestiti e questo messaggio. Se già condiviso, altre persone potrebbero avere ancora il commit precedente.",
        operationInProgress: "{{operation}} in corso",
        operationConflictCount: "{{operation}} · {{count}} conflitti",
        continueOperation: "Continua {{operation}}",
        abortOperation: "Interrompi {{operation}}",
        stagedFilesCount: "In scena ({{count}})",
        workingFilesCount: "Modifiche ({{count}})",
        conflictFilesCount: "Conflitti ({{count}})",
        remoteBranchesCount: "Filiali remote ({{count}})",
        uncommittedChangesCount: "Hai {{count}} modifiche non confermate.",
        applyStashConfirmation:
          "Applica stash@{ {{index}} } e rimuovi la relativa voce dopo aver completato l'applicazione con successo. I conflitti potrebbero richiedere il tuo contributo.",
        removeStashConfirmation:
          "Rimuovi stash@{ {{index}} } ({{subject}}). Le modifiche salvate potrebbero andare perse in modo permanente.",
        optional: "(opzionale)",
        inProgress: "In corso",
        aRepositoryOperationIsRunning:
          "È in esecuzione un'operazione di repository.",
        abort: "Interrompere",
        acknowledgeDestructiveOperation: "Riconoscere l'operazione distruttiva",
        addDescription: "Aggiungi descrizione",
        addRemote: "Aggiungi telecomando",
        added: "Aggiunto",
        amendLastCommit: "Modifica l'ultimo commit",
        amendingReplaces: "La modifica sostituisce",
        annotation: "Annotazione",
        apply: "Fare domanda a",
        applyThisCommitAsANewCommit:
          "Applica questo commit come nuovo commit sul ramo corrente. I conflitti potrebbero richiedere il tuo contributo.",
        branches: "Rami",
        cancel: "Annulla",
        cancelTheCurrentGitOperationAndRestore:
          "Annulla l'operazione Git corrente e ripristina lo stato iniziale. Le modifiche non confermate apportate durante l'operazione potrebbero andare perse.",
        changed: "Cambiato",
        changes: "Cambiamenti",
        changes2: "Modifiche (",
        cherryPickCommit: "Impegno selezionato",
        cherryPick: "Scelta della ciliegia…",
        commitSha: "Impegna SHA",
        commitActions: "Commettere azioni",
        commitOrBranch: "Commettere o diramare",
        conflict: "Conflitto",
        conflicts: "Conflitti (",
        conflictsNeedYourInputResolveTheFiles:
          "I conflitti hanno bisogno del tuo contributo. Risolvere i file, metterli in scena, quindi continuare o interrompere.",
        connectAndRefreshTheRepositoryBeforeContinuing:
          "Connetti e aggiorna il repository prima di continuare.",
        connectToAComputerThatSupportsNative:
          "Connettersi a un computer che supporti gli strumenti nativi Git.",
        connectToLoadRepositoryData:
          "Connettiti per caricare i dati del repository.",
        continue: "Continua",
        copied: "Copiato",
        createABranchAtThisReflogCommit:
          "Crea un ramo in questo commit di reflog senza reimpostare il ramo corrente o i file di lavoro.",
        createANewCommitThatReversesThe:
          "Crea un nuovo commit che inverte il commit selezionato. I commit di unione che richiedono una linea principale non sono supportati qui.",
        createBranch: "Crea ramo",
        createBranchFromHere: "Crea ramo da qui...",
        createBranchHere: "Crea ramo qui…",
        createRecoveryBranch: "Crea ramo di ripristino",
        createTag: "Crea etichetta",
        createTagHere: "Crea tag qui...",
        current: "Attuale ·",
        deleteBranch: "Elimina ramo",
        deleteTag: "Elimina etichetta",
        deleteTheLocalBranchReferenceCommitsMay:
          "Elimina il riferimento alla filiale locale. I commit potrebbero diventare irraggiungibili. Il ramo corrente e i rami utilizzati da un albero di lavoro non possono essere eliminati.",
        deleted: "Eliminato",
        delete: "Elimina…",
        description: "Descrizione",
        downloadRemoteHistoryWithoutMergingLeaveRemote:
          "Scarica la cronologia remota senza unirla. Lascia vuoto Remoto per utilizzare il telecomando predefinito dell'host. Prune rimuove i riferimenti di tracciamento remoto obsoleti.",
        dropStash: "Lascia la scorta",
        drop: "Gocciolare…",
        editUrl: "Modifica URL...",
        enterACommitSummary: "Inserisci un riepilogo del commit.",
        enterValidValuesForEachRequiredField:
          "Inserisci valori validi per ciascun campo obbligatorio. Nomi e riferimenti non possono contenere spazi o Git caratteri speciali; i URL remoti devono utilizzare HTTPS o SSH senza credenziali.",
        fetch: "Andare a prendere",
        fetchRemote: "Recupera il telecomando",
        fetch2: "Andare a prendere:",
        fetch3: "Andare a prendere…",
        findACommitYouLostAndPut:
          "Trova un commit che hai perso e inseriscici un ramo. Ciò non modifica il ramo o i file correnti. L'host restituisce fino a 100 voci di reflog locali.",
        finishOrAbortTheCurrentGitOperation:
          "Terminare o interrompere prima l'operazione Git corrente.",
        forceDeleteUnmergedBranch: "Forza l'eliminazione del ramo non unito",
        gitToolsDiffFailedThisDiffCould:
          "GIT_TOOLS_DIFF_FAILED: impossibile caricare questa differenza. Aggiorna e seleziona nuovamente il file.",
        gitToolsOperationFailedTheOperationFailed:
          "GIT_TOOLS_OPERATION_FAILED: l'operazione non è riuscita o il suo risultato è sconosciuto. Aggiorna e controlla il repository prima di riprovare.",
        gitToolsReadFailedRepositoryDataCould:
          "GIT_TOOLS_READ_FAILED: impossibile aggiornare i dati del repository. Riprova una volta connesso.",
        gitActionsCommitStagesEverythingAndWrites:
          "Git azioni ▸ Commit mette in scena tutto e scrive un messaggio per te.",
        stagingFiles: "Gestione temporanea dei file {{count}}…",
        unstagingFiles:
          "Rimozione della gestione temporanea dei file {{count}}…",
        filesStaged: "File allestiti {{count}}.",
        filesUnstaged: "File {{count}} non organizzati.",
        partialFilesProcessed:
          "Sono stati elaborati solo {{completed}} file su {{total}}. Aggiorna e controlla l'indice prima di riprovare.",
        refreshBeforeCommit: "Aggiorna i dati del repository prima del commit.",
        mainlineParent: "Genitore principale (solo commit di unione)",
        mergeRevertCaution:
          "Crea un nuovo commit che inverte il commit selezionato. Per un commit di unione, scegli il genitore di cui dovrebbe rimanere la cronologia.",
        branchInOtherWorktree:
          "Questo ramo è stato estratto in un altro albero di lavoro.",
        gitTools: "Git strumenti",
        gitToolsView: "Git vista strumenti",
        httpsOrSshUrl: "HTTPS o SSH URL",
        hideDescription: "Nascondi descrizione",
        hunkStagingIsNotAvailableForThis:
          "La gestione temporanea dei blocchi non è disponibile per questo file; utilizzare il file Stage o il file Unstage.",
        iUnderstandTheRebaseAndEditsMade:
          "Comprendo che il rebase e le modifiche apportate durante esso verranno abbandonate",
        iUnderstandTrackedEditsWillBeOverwritten:
          "Capisco che le modifiche tracciate verranno sovrascritte e non potranno essere recuperate dal reflog",
        iUnderstandUnmergedCommitsMayBecomeUnreachable:
          "Capisco che i commit separati potrebbero diventare irraggiungibili",
        includeUntrackedFiles: "Includi file non tracciati",
        loadingChanges: "Caricamento modifiche…",
        loadingDiff: "Caricamento differenziale...",
        local: "Locale",
        markResolved: "Marco ha risolto",
        mergeIntoCurrentBranch: "Unisciti al ramo corrente",
        mergeIntoCurrentBranch2: "Unisci nel ramo corrente…",
        messageOnlyNoStagedChangesIncluded:
          "Solo messaggio: nessuna modifica graduale inclusa.",
        modified: "Modificato",
        more: "Altro",
        name: "Nome",
        newBranch: "Nuova filiale",
        newName: "Nuovo nome",
        newTag: "Nuova etichetta",
        noChangesOnThisSideOfThe: "Nessuna modifica su questo lato del file.",
        noLocalBranches: "Nessuna filiale locale.",
        noReflogEntries: "Nessuna voce di reinserimento.",
        noRemotesConfigured: "Nessun telecomando configurato.",
        noStashesStashSavesUncommittedWorkSo:
          "Nessuna scorta. Stash salva il lavoro non impegnato in modo da poter cambiare attività.",
        noTags: "Nessun tag.",
        noUncommittedChanges: "Nessuna modifica non vincolata.",
        offline: "Non in linea.",
        openToResolve: "Aperto a risolvere",
        operationCompleted: "Operazione completata.",
        popStash: "Stanza pop",
        pop: "Pop…",
        pruneStaleRemoteBranches: "Pota i rami remoti e stantii",
        push: "Spingere:",
        rebaseCurrentBranch: "Ribasare il ramo corrente",
        rebaseCurrentBranchOntoThis: "Ribasare il ramo corrente su questo...",
        recoverCommit: "Recupera il commit",
        recovery: "Recupero",
        recoveryBranch: "Ramo di recupero",
        refresh: "Aggiorna",
        refreshingRepositoryData: "Aggiornamento dei dati del repository…",
        remote: "Remoto",
        remoteBranches: "Filiali remote (",
        remotes: "Telecomandi",
        removeRemote: "Rimuovere il telecomando",
        removeThisLocalTagRemoteTagsAre:
          "Rimuovi questo tag locale. I tag remoti rimangono invariati.",
        removeThisRemoteConfigurationAndItsRemote:
          "Rimuovi questa configurazione remota e i relativi riferimenti di tracciamento remoto. L'archivio remoto è invariato.",
        remove: "Rimuovere…",
        renameBranch: "Rinominare il ramo",
        renamed: "Rinominato",
        rename: "Rinomina…",
        replayTheCurrentBranchOntoThisReference:
          "Riproduci il ramo corrente su questo riferimento. Impegnarsi nel cambiamento delle identità. Coordinarsi prima di riscrivere il lavoro condiviso.",
        repositoryDataCouldNotBeLoadedLast:
          "Impossibile caricare i dati del repository. Gli ultimi dati caricati potrebbero essere obsoleti.",
        repositoryOperationsAreUnavailable:
          "Le operazioni del repository non sono disponibili.",
        resetBranch: "Reimposta ramo",
        resetCurrentBranch: "Reimposta il ramo corrente",
        resetCurrentBranchToHere: "Reimposta il ramo corrente qui…",
        resetMode: "Modalità di ripristino",
        resolveAndStageAllConflictsBeforeCommitting:
          "Risolvi e metti in scena tutti i conflitti prima di impegnarti.",
        resolveFilesAndStageEveryResolutionBefore:
          "Risolvi i file e organizza ogni risoluzione prima di continuare.",
        retry: "Riprova",
        revertCommit: "Ripristina il commit",
        revert: "Ripristina...",
        saveUrl: "Salva URL",
        saveStash: "Risparmia scorta",
        saveTrackedStagedAndWorkingChangesAnd:
          "Salva le modifiche in fase e in corso monitorate e rimuovile da questo checkout. I file non tracciati rimangono a meno che non sia selezionato Includi non tracciati.",
        selectAFileToReviewItsWorking:
          "Seleziona un file per esaminarne le modifiche operative o graduali.",
        selectView: "Seleziona vista",
        showingLastLoadedRepositoryData:
          "Visualizzazione degli ultimi dati del repository caricati.",
        softMovesHeadAndKeepsStagedAnd:
          "Soft sposta HEAD e mantiene le modifiche in fase e funzionanti. Anche le modifiche miste vengono disattivate. Sostituisce i file temporanei e di lavoro tracciati; tali modifiche potrebbero andare perse in modo permanente.",
        someFilesMayHaveChangedRefreshAnd:
          "Alcuni file potrebbero essere cambiati. Aggiorna e controlla l'indice prima di riprovare.",
        stage: "Palcoscenico",
        stageAll: "Metti in scena tutto",
        stageAtLeastOneFileBeforeCommitting:
          "Metti in scena almeno un file prima del commit.",
        stageFile: "Fascicolo di scena",
        stageHunk: "Pezzo da palco",
        staged: "In scena",
        staged2: "In scena (",
        startFrom: "Inizia da",
        stashChanges: "Modifiche alla scorta",
        stashes: "Scorte",
        summary: "Riepilogo",
        tags: "Tag",
        tagsAreLocalToThisComputerS:
          "I tag sono locali nel repository di questo computer; il push dei tag non è disponibile qui.",
        theCommitMessageIsTooLongOr:
          "Il messaggio di commit è troppo lungo o contiene caratteri nulli.",
        theCurrentBranchCannotBeDeleted:
          "Il ramo corrente non può essere eliminato.",
        theCurrentBranchReceivesTheSelectedHistory:
          "Il ramo corrente riceve la cronologia selezionata. Effettua prima il commit o l'archiviazione delle modifiche non completate. I conflitti potrebbero richiedere il tuo contributo.",
        theSummaryMustBeOneLineWithout:
          "Il riepilogo deve essere una riga senza caratteri nulli.",
        thereIsNoCommitToAmend: "Non c'è alcun impegno da modificare.",
        thisComputerSAmbleNeedsAnUpdate:
          "Il Amble di questo computer necessita di un aggiornamento per utilizzare gli strumenti nativi Git. La cronologia, gli alberi di lavoro e la richiesta pull rimangono disponibili.",
        typeChanged: "Tipo cambiato",
        unresolvedConflicts: "Conflitti irrisolti",
        unstage: "Senza scena",
        unstageAll: "Togli tutto dalla scena",
        unstageFile: "File non stage",
        unstageHunk: "Pezzo fuori scena",
        untracked: "Non tracciato",
        updateRemoteUrl: "Aggiorna telecomando URL",
        working: "In corso",
        youHave: "Hai",
        conflicts2: "conflitti",
        stash: "scorta@",
        uncommittedChanges: "cambiamenti non vincolati.",
        ifAlreadyPushedOthersMayHaveIt:
          '" Se già spinto, altri potrebbero averlo e dovrai forzare la spinta, cosa che non è disponibile qui.',
        allFiles: "‹ Tutti i file",
        replayAbortReplay: "Interrompi riproduzione…",
        replayAnEmptyCommitNeedsYourChoice:
          "Un commit vuoto necessita della tua scelta",
        replayApplyTheReviewedVersionToPathThrough:
          "Applica la versione rivista a {{path}} tramite il proprietario del file. Un lato assente cancella il file. Ciò non mette in scena né continua l'operazione.",
        replayBinaryVersion: "Versione binaria",
        replayBinaryVersionsCannotBeAppliedByThis:
          "Le versioni binarie non possono essere applicate da questa visualizzazione.",
        replayChooseTheUpstreamBoundaryBeforeReviewingCommits:
          "Scegli il limite a monte prima di rivedere i commit.",
        replayCommitChanges: "Impegna le modifiche",
        replayCommitChanges2: "Applica modifiche...",
        replayCommitReplayEdits: "Applica le modifiche al replay",
        replayConflictVersion: "Versione in conflitto",
        replayDiscardSavedPlan: "Elimina il piano salvato...",
        replayDrop: "Gocciolare",
        replayEdit: "Modifica",
        replayEmptyTextVersion: "Versione di testo vuota",
        replayEnterANonblankSingleLineSummaryOf:
          "Inserisci un riepilogo non vuoto, su una sola riga, composto da un massimo di 500 caratteri e un corpo composto da un massimo di 20.000 caratteri.",
        replayEnterValidGitReferencesBeforeReviewingCommits:
          "Inserisci Git riferimenti validi prima di rivedere i commit.",
        replayEveryPreviewedCommitMustAppearExactlyOnce:
          "Ogni commit visualizzato in anteprima deve apparire esattamente una volta, inclusi i commit eliminati.",
        replayFixup: "Correzione",
        replayInspectState: "Ispezionare lo stato",
        replayInspectTheReplayStateBeforeChoosingThis:
          "Ispeziona lo stato del replay prima di scegliere questa azione.",
        replayInspectTheReplayStateToObtainFresh:
          "Ispeziona lo stato di riproduzione per ottenere nuove protezioni operative.",
        replayKeepEmptyCommit: "Mantieni commit vuoto...",
        replayMoveDown: "Sposta giù",
        replayMoveUp: "Sposta su",
        replayNoReplayInProgress: "Nessuna riproduzione in corso",
        replayNothingResumesUntilYouChooseInspectThe:
          "Niente riprende finché non scegli. Ispezionare lo stato attuale prima di continuare.",
        replayOnlyTheCurrentIndexIsCommittedThis:
          "Viene impegnato solo l'indice corrente. Ciò non mette in scena altri cambiamenti.",
        replayOntoReferenceOptional: "Su riferimento (facoltativo)",
        replayPausedToEditACommit: "In pausa per modificare un commit",
        replayPick: "Scegliere",
        replayPlanSavedNotStarted: "Piano salvato, non avviato",
        replayReadyToContinue: "Pronto per continuare",
        replayReplayAbort: "Interruzione della riproduzione",
        replayReplayAction: "Azione di ripetizione",
        replayReplayDiscard: "Riproduci lo scarto",
        replayReplayKeepEmpty: "Riproduci keep-empty",
        replayReplayOrderOldestAtTheTopDropped:
          "Ordine di riproduzione: il più vecchio in alto. I commit eliminati rimangono visibili. Un ramo di recupero mantiene la punta di partenza.",
        replayReplaySkip: "Riproduci salta",
        replayResolveReplayConflicts: "Risolvi i conflitti di riproduzione",
        replayReviewStart: "Inizio revisione",
        replayReviewACompleteLinearRangePreviewDoes:
          "Esamina una gamma lineare completa. L'anteprima non riscrive commit o file.",
        replayReviewCommitRewrite: "Esaminare la riscrittura del commit",
        replayReviewCommits: "Esaminare i commit",
        replayReviewSavedRewrite: "Rivedi la riscrittura salvata",
        replayReviewTheActualSavedStepsBeforeConfirming:
          "Rivedi i passaggi effettivamente salvati prima di confermare Avvia. Git commit e file rimangono invariati fino all'avvio.",
        replayReviewThisSavedReplayActionSkippingMay:
          "Rivedi questa azione di replay salvata. Se si salta, potrebbe verificarsi una nuova pausa; abort ripristina solo ciò che l'host può verificare. Il ramo di ripristino viene mantenuto.",
        replayReword: "Riformulare",
        replayRewriteAborted: "Riscrittura interrotta",
        replayRewriteCommitsOnto: "Riscrivi i commit su...",
        replayRewriteFinished: "Riscrittura terminata",
        replayRewriteCountCommits: "Riscrivi {{count}} commit",
        replayRewritingCommits: "Riscrittura dei commit...",
        replaySavePersistsThePlanOnThisComputer:
          "Il salvataggio mantiene il piano su questo computer. Git esegue il commit e i file cambiano solo all'avvio.",
        replaySavePlan: "Salva piano",
        replaySavedPlanUnavailable: "Piano salvato non disponibile",
        replaySkipCommit: "Salta commit...",
        replaySquash: "Schiacciare",
        replaySquashAndFixupNeedAPrecedingKept:
          "Squash e Fixup necessitano di un commit mantenuto precedente e non possono attraversare una pausa di modifica.",
        replayStageTheFileToMarkItResolved:
          "Metti in stage il file per contrassegnarlo come risolto. La scelta di una versione non la mette in scena.",
        replayStartTheReviewedSavedPlanOnBranch:
          "Avvia il piano salvato rivisto il {{branch}} da {{head}}. Le identità del commit possono cambiare; l'host mantiene un ramo di ripristino.",
        replayTheCompletePlanIsTooLargeShorten:
          "Il piano completo è troppo grande. Accorcia i suoi messaggi prima di salvare.",
        replayTheLastActionMayOrMayNot:
          "L'ultima azione potrebbe essere stata completata o meno",
        replayTheQualifiedReplayRuntimeIsUnavailableOn:
          "Il runtime di riproduzione qualificato non è disponibile su questo computer.",
        replayTheRecoveryBranchIsKeptWhenThe:
          "Il ramo di ripristino viene mantenuto al termine della riscrittura.",
        replayTheRepositoryChangedOutsideThisRewrite:
          "Il repository è cambiato al di fuori di questa riscrittura",
        replayTheSavedPlanIsUnavailableInspectThe:
          "Il piano salvato non è disponibile. Ispeziona lo stato della riproduzione.",
        replayTheStoppedCommitIsUnavailableInspectThe:
          "Il commit interrotto non è disponibile. Ispeziona lo stato della riproduzione.",
        replayThisComputerDoesNotSupportSavedReplay:
          "Questo computer non supporta i piani di riproduzione salvati.",
        replayThisRewriteWasInterrupted:
          "Questa riscrittura è stata interrotta",
        replayThisSideDeletesTheFile: "Questo lato elimina il file.",
        replayThisVersionIsUnavailable: "Questa versione non è disponibile.",
        replayUpstreamBoundary: "Confine a monte",
        replayUseLabelVersion: "Utilizza la versione {{label}}.",
        replayStartAcknowledgement:
          "Sono consapevole che le identità di commit o le modifiche potrebbero essere modificate o abbandonate.",
        replayStepsRemain: "Rimangono {{count}} passi",
        replayPlanSummary:
          "{{rewritten}} commit verranno riscritti, {{dropped}} eliminati, {{edited}} modificati.",
        operationConflictCount_zero: "{{operation}} · {{count}} conflitti",
        operationConflictCount_one: "{{operation}} · {{count}} conflitto",
        operationConflictCount_two: "{{operation}} · {{count}} conflitti",
        operationConflictCount_few: "{{operation}} · {{count}} conflitti",
        operationConflictCount_many: "{{operation}} · {{count}} conflitti",
        operationConflictCount_other: "{{operation}} · {{count}} conflitti",
        commitStagedFiles_one: "Applica {{count}} file di staging",
        commitStagedFiles_other: "Applica {{count}} file in stage",
        commitStagedFiles_zero: "Applica {{count}} file in stage",
        commitStagedFiles_two: "Applica {{count}} file in stage",
        commitStagedFiles_few: "Applica {{count}} file in stage",
        commitStagedFiles_many: "Applica {{count}} file in stage",
        showingChangedFiles_zero:
          "Visualizzazione di {{count}} file modificati",
        showingChangedFiles_one:
          "Visualizzazione del file modificato {{count}}.",
        showingChangedFiles_two: "Visualizzazione di {{count}} file modificati",
        showingChangedFiles_few: "Visualizzazione di {{count}} file modificati",
        showingChangedFiles_many:
          "Visualizzazione di {{count}} file modificati",
        showingChangedFiles_other:
          "Visualizzazione di {{count}} file modificati",
        showingLoadedCommits_zero:
          "Visualizzazione di {{count}} commit. La ricerca copre solo i commit caricati.",
        showingLoadedCommits_one:
          "Mostrando {{count}} commit. La ricerca copre solo i commit caricati.",
        showingLoadedCommits_two:
          "Visualizzazione di {{count}} commit. La ricerca copre solo i commit caricati.",
        showingLoadedCommits_few:
          "Visualizzazione di {{count}} commit. La ricerca copre solo i commit caricati.",
        showingLoadedCommits_many:
          "Visualizzazione di {{count}} commit. La ricerca copre solo i commit caricati.",
        showingLoadedCommits_other:
          "Visualizzazione di {{count}} commit. La ricerca copre solo i commit caricati.",
        replayRewriteCountCommits_zero: "Riscrivi {{count}} commit",
        replayRewriteCountCommits_one: "Riscrivi {{count}} commit",
        replayRewriteCountCommits_two: "Riscrivi {{count}} commit",
        replayRewriteCountCommits_few: "Riscrivi {{count}} commit",
        replayRewriteCountCommits_many: "Riscrivi {{count}} commit",
        replayRewriteCountCommits_other: "Riscrivi {{count}} commit",
        replayStepsRemain_zero: "Rimangono {{count}} passi",
        replayStepsRemain_one: "Resta il {{count}} passaggio",
        replayStepsRemain_two: "Rimangono {{count}} passi",
        replayStepsRemain_few: "Rimangono {{count}} passi",
        replayStepsRemain_many: "Rimangono {{count}} passi",
        replayStepsRemain_other: "Rimangono {{count}} passi",
        replaySubjectUnavailable: "Oggetto non disponibile",
        replaySavedOntoContext: "{{branch}} · {{head}} → su {{onto}}",
        replaySavedCommitCount: "{{count}} si impegna in questo piano salvato",
        replayRecoveryStartingTip:
          "Un ramo di ripristino conserva il suggerimento iniziale quando inizia la riscrittura.",
        replayRecoveryBranchLabel: "Ramo di recupero",
        replayCurrentCommit: "Impegno attuale: {{oid}} · {{subject}}",
        replaySavedCommitCount_one:
          "{{count}} impegnati in questo piano salvato",
        replaySavedCommitCount_other:
          "{{count}} si impegna in questo piano salvato",
        replaySavedCommitCount_zero:
          "{{count}} si impegna in questo piano salvato",
        replaySavedCommitCount_two:
          "{{count}} si impegna in questo piano salvato",
        replaySavedCommitCount_few:
          "{{count}} si impegna in questo piano salvato",
        replaySavedCommitCount_many:
          "{{count}} si impegna in questo piano salvato",
        stashReview: "Rivedi la scorta",
        stashFindLost: "Trova le scorte perdute",
        stashBackToList: "‹ Scorte",
        stashIndexComponent: "Messo in scena nella scorta",
        stashWorkingComponent: "Lavorare di nascosto",
        stashUntrackedComponent: "Non rintracciato nella scorta",
        stashComponentLabel: "Componente di scorta",
        stashDateUnavailable: "Data non disponibile",
        stashListedIndex: "Attualmente elencato come scorta {{index}}",
        stashNotListed:
          "Questo oggetto non è attualmente elencato come scorta.",
        stashAmbiguousMembership:
          "Questo oggetto ha più voci di scorta. Scegli una voce di elenco esplicita per le azioni stash.",
        stashAbsentUntracked:
          "Questa scorta non ha componenti di file non tracciati.",
        stashComponentEmpty:
          "Nessuna modifica ai file in questo componente stash.",
        stashRecoverReference: "Recupera il riferimento alla scorta",
        stashRecoveryConfirmation:
          "Conserva {{oid}} come riferimento alla scorta. Ciò non lo applica, ripristina l'indice o elimina l'oggetto di origine.",
        stashRecoveryIntro:
          "Trova oggetti nascosti conservati e recupera un riferimento. Il ripristino non applica le modifiche.",
        stashScanAgain: "Scansiona di nuovo",
        stashCandidatesOnPage:
          "{{count}} candidati al recupero in questa pagina",
        stashScanComplete: "La scansione è stata completata.",
        stashScanPartial:
          "Questa scansione è parziale. Potrebbero esistere più oggetti conservati.",
        stashScanInspectedCount: "{{count}} oggetti ispezionati.",
        stashScanExpired:
          "Questa scansione di ripristino è scaduta. Ispezionare una nuova scansione prima del ripristino.",
        stashScanCandidateMissing:
          "Questo candidato non è presente nella scansione di recupero corrente.",
        stashRecoveryUnsupported:
          "Questo computer può ispezionare i candidati ma non supporta il ripristino dello stash.",
        stashRecoveryEmpty:
          "In questa scansione non è stato trovato alcun oggetto nascosto recuperabile.",
        stashRecoveryPartialEmpty:
          "Nessun candidato in questa pagina parziale. La scansione non è completa.",
        stashPagePrevious: "Pagina precedente",
        stashPageNext: "Pagina successiva",
        stashRecoveryStored:
          "Il riferimento alla scorta è stato recuperato. L'indice e i file di lavoro non sono stati modificati.",
        stashRecoveryAlreadyListed:
          "Questa scorta è già elencata. L'indice e i file di lavoro non sono stati modificati.",
        stashObjectUnavailable:
          "Questo oggetto nascosto non è più disponibile. Aggiorna l'elenco delle scorte o esamina una nuova scansione di recupero.",
        stashInvalidTopology:
          "Questo oggetto non è una scorta supportata. Scegli un altro oggetto.",
        stashComponentUnavailable:
          "Questa scorta non contiene quel componente.",
        stashScanStale:
          "Questa scansione di ripristino è cambiata o è scaduta. Ispezionare una nuova scansione prima del ripristino.",
        stashCursorInvalid:
          "Questo cursore di pagina non è più valido. Avvia una nuova scansione.",
        stashCandidateIneligible:
          "Questo candidato non è idoneo per la scansione corrente. Ispezionare una nuova scansione.",
        stashRecoveryUnknown:
          "Il risultato del recupero è sconosciuto. Aggiorna e controlla l'appartenenza allo stash prima di riprovare.",
        stashProjectionUnavailable:
          "Le voci di scorta correnti non possono essere rappresentate in modo sicuro. Aggiorna e rivedi le voci esplicite prima di continuare.",
        stashCandidatesOnPage_zero:
          "{{count}} candidati al recupero in questa pagina",
        stashCandidatesOnPage_one:
          "{{count}} candidato al recupero in questa pagina",
        stashCandidatesOnPage_two:
          "{{count}} candidati al recupero in questa pagina",
        stashCandidatesOnPage_few:
          "{{count}} candidati al recupero in questa pagina",
        stashCandidatesOnPage_many:
          "{{count}} candidati al recupero in questa pagina",
        stashCandidatesOnPage_other:
          "{{count}} candidati al recupero in questa pagina",
        stashScanInspectedCount_zero: "{{count}} oggetti ispezionati.",
        stashScanInspectedCount_one: "{{count}} oggetto ispezionato.",
        stashScanInspectedCount_two: "{{count}} oggetti ispezionati.",
        stashScanInspectedCount_few: "{{count}} oggetti ispezionati.",
        stashScanInspectedCount_many: "{{count}} oggetti ispezionati.",
        stashScanInspectedCount_other: "{{count}} oggetti ispezionati.",
        refsObject: "Oggetto rif: {{oid}} ({{type}})",
        refsCommit: "Impegno: {{oid}}",
        refsNonCommit: "Questo riferimento non identifica un commit.",
        refsSymbolic: "Riferimento simbolico a {{ref}}",
        refsUpstream: "A monte: {{ref}}",
        refsUpstreamMissing: "Manca a monte: {{ref}}",
        refsNoUpstream: "Nessun upstream configurato.",
        refsUpstreamDivergence: "{{ahead}} avanti, {{behind}} dietro a monte",
        refsBaseDivergence:
          "{{ahead}} davanti, {{behind}} dietro la base selezionata",
        refsNoCommonAncestor: "Nessun antenato comune",
        refsProtected: "Protetto dalla politica del repository",
        refsUnprotected: "Non protetto dalla politica del repository",
        refsProtectionUnknown: "La protezione del ramo è sconosciuta.",
        refsPageCount:
          "{{count}} riferimenti in questa pagina; {{total}} in questa osservazione",
        refsComparedBase: "Rispetto a {{ref}} a {{oid}}",
        refsNoTagsOnPage: "Nessun tag in questa pagina di riferimento.",
        refsNoBranchesOnPage: "Nessun ramo in questa pagina di riferimento.",
        trackingInspectAgain:
          "Controlla i nuovi dettagli di riferimento prima di provare di nuovo questa modifica di monitoraggio.",
        trackingRemove: "Rimuovere a monte",
        trackingSet: "Impostato a monte",
        trackingConfigure: "Configura a monte",
        trackingConfigureMenu: "Configura a monte...",
        trackingEffect:
          "Modifica la configurazione upstream di questo ramo locale. Questo non recupera, invia o modifica i file di lavoro.",
        trackingUpstream: "Ramo a monte",
        trackingSelect: "Seleziona un upstream da questa pagina",
        trackingNoEligible: "Nessun upstream idoneo in questa pagina.",
        trackingPaging:
          "Scegli dalla pagina di riferimento corrente. La paginazione preserva l'upstream selezionato.",
        trackingStale:
          "I dettagli di riferimento sono cambiati. Aggiorna e rivedi nuovamente questa modifica di rilevamento.",
        trackingLocalRequired:
          "Scegli una filiale locale per configurare il monitoraggio.",
        trackingUpstreamRequired:
          "Scegli un ramo a monte dall'elenco di riferimento.",
        trackingInvalidUpstream:
          "Scegli un ramo locale o remoto con valore di commit diverso.",
        trackingNoUpstream: "Questo ramo non ha alcun upstream da rimuovere.",
        refsInvalidQuery:
          "Inserisci HEAD o un nome di riferimento completo valido.",
        refsBaseLabel: "Base di confronto",
        reflogRefLabel: "Riferimento al relog",
        refsCompare: "Confronta i riferimenti",
        reflogRead: "Leggi il reflog",
        reflogContext:
          "Effettua nuovamente il login per {{ref}} presso {{oid}}",
        refsUnavailable: "Non disponibile",
        reflogObservedCount: "{{count}} voci di reflog osservate",
        reflogBounded:
          "Questa osservazione di reflusso è limitata. Potrebbero esistere voci più vecchie.",
        reflogNoEntriesPage: "Nessuna voce in questa pagina di reflog.",
        refsPageCount_zero:
          "{{count}} riferimenti in questa pagina; {{total}} in questa osservazione",
        refsPageCount_one:
          "{{count}} riferimento in questa pagina; {{total}} in questa osservazione",
        refsPageCount_two:
          "{{count}} riferimenti in questa pagina; {{total}} in questa osservazione",
        refsPageCount_few:
          "{{count}} riferimenti in questa pagina; {{total}} in questa osservazione",
        refsPageCount_many:
          "{{count}} riferimenti in questa pagina; {{total}} in questa osservazione",
        refsPageCount_other:
          "{{count}} riferimenti in questa pagina; {{total}} in questa osservazione",
        reflogObservedCount_zero: "{{count}} voci di reflog osservate",
        reflogObservedCount_one: "{{count}} voce di reflog osservata",
        reflogObservedCount_two: "{{count}} voci di reflog osservate",
        reflogObservedCount_few: "{{count}} voci di reflog osservate",
        reflogObservedCount_many: "{{count}} voci di reflog osservate",
        reflogObservedCount_other: "{{count}} voci di reflog osservate",
        refsNameUnsupported:
          "Le azioni basate sul nome non sono disponibili per questo nome di riferimento.",
        worktreesManagedOnly:
          "Solo gli alberi di lavoro collegati registrati supportano le modifiche ai blocchi qui.",
        worktreesInspectionRequired:
          "Questo albero di lavoro necessita di ispezione prima che il suo blocco possa essere modificato.",
        worktreesStale:
          "I dettagli dell'albero di lavoro sono cambiati. Aggiorna e rivedi nuovamente la modifica del blocco.",
        worktreesInspectAgain:
          "Esamina i nuovi dettagli dell'albero di lavoro prima di provare nuovamente a modificare il blocco.",
        worktreesLockUnsupported:
          "Questo computer non supporta le modifiche al blocco dell'albero di lavoro.",
        worktreesUnlockEffect:
          "Rimuovere il blocco Git da {{name}}. Ciò consente una successiva potatura o rimozione; non rimuove l'albero di lavoro né modifica i suoi file.",
        worktreesLockEffect:
          "Proteggi {{name}} dalla Git potatura o rimozione. Ciò non modifica il ramo, l'indice o i file di lavoro.",
        worktreesUnlock: "Sblocca l'albero di lavoro",
        worktreesLock: "Blocca l'albero di lavoro",
        worktreesUnlockMenu: "Sbloccare l'albero di lavoro?",
        worktreesLockMenu: "Bloccare l'albero di lavoro?",
        worktreesDirtyUnknown: "Stato lavorativo non disponibile",
        worktreesDirty: "Modifiche non vincolate",
        worktreesClean: "Albero funzionante pulito",
        worktreesDetached: "TESTA staccata",
        worktreesMain: "Cassa principale",
        worktreesLinked: "Albero di lavoro collegato",
        worktreesLocked: "Bloccato",
        worktreesUnlocked: "Sbloccato",
        worktreesMissing: "Questo albero di lavoro registrato manca dal disco.",
        worktreesPrunable:
          "Git segnala questo albero di lavoro come potabile. Ispezionarlo tramite la gestione dello spazio di lavoro.",
        worktreesScope:
          "Vengono visualizzate solo le aree di lavoro registrate ammesse da questo computer.",
        worktreesOmitted:
          "Altri Git alberi di lavoro sono stati omessi. Registrateli tramite il flusso di lavoro del progetto esistente prima di utilizzarli qui.",
        worktreesEmpty: "Nessun albero di lavoro registrato in questa pagina.",
        worktreesPageCount:
          "{{count}} aree di lavoro in questa pagina; {{total}} ha ammesso in questa osservazione",
        worktreesInvalidMetadata:
          "I metadati di registrazione dell'albero di lavoro non sono disponibili o sono incoerenti. Ispezionarlo tramite la gestione dello spazio di lavoro.",
        worktreesPageCount_zero:
          "{{count}} aree di lavoro in questa pagina; {{total}} ha ammesso in questa osservazione",
        worktreesPageCount_one:
          "{{count}} area di lavoro in questa pagina; {{total}} ha ammesso in questa osservazione",
        worktreesPageCount_two:
          "{{count}} aree di lavoro in questa pagina; {{total}} ha ammesso in questa osservazione",
        worktreesPageCount_few:
          "{{count}} aree di lavoro in questa pagina; {{total}} ha ammesso in questa osservazione",
        worktreesPageCount_many:
          "{{count}} aree di lavoro in questa pagina; {{total}} ha ammesso in questa osservazione",
        worktreesPageCount_other:
          "{{count}} aree di lavoro in questa pagina; {{total}} ha ammesso in questa osservazione",
        worktreesAmbiguous:
          "Questo albero di lavoro ha più registrazioni. Ispezionare le sue registrazioni prima di cambiare la serratura.",
        worktreesCommitUnavailable: "Impegno non disponibile",
        submodules: "Sottomoduli",
        submodulesScope:
          "Sottomoduli registrati da questo repository principale. Il checkout locale utilizza oggetti già disponibili su questo computer.",
        submodulesEmpty:
          "Nessun sottomodulo registrato dai genitori in questa pagina.",
        submodulesPageCount:
          "{{count}} sottomoduli in questa pagina; {{total}} registrato in questa osservazione",
        submoduleNotInitialized: "Non inizializzato",
        submoduleCheckoutUnavailable: "Pagamento non disponibile",
        submoduleDefinitionUnavailable:
          "Definizione del sottomodulo non disponibile",
        submoduleCurrentCommit: "Impegno attuale: {{oid}}",
        submoduleRecordedCommit: "Commit registrato dal genitore: {{oid}}",
        submoduleIndexCommit: "Indice gitlink commit: {{oid}}",
        submoduleIndexConflict:
          "L'indice principale presenta fasi non risolte per questo sottomodulo.",
        submoduleConfiguredBranch: "Ramo configurato: {{ref}}",
        submoduleReviewRecorded: "Esaminare il commit registrato",
        submoduleReviewIndex: "Esaminare il commit dell'indice",
        submoduleReviewRecordedPath:
          "Esamina il commit registrato per {{path}}",
        submoduleReviewIndexPath: "Esamina il commit dell'indice per {{path}}",
        submoduleCheckoutRecorded: "Controlla il commit registrato",
        submoduleCheckoutIndex: "Controlla il commit dell'indice",
        submoduleCheckoutEffect:
          "Dai un'occhiata a {{path}} su {{oid}}. Ciò modifica i file di lavoro del sottomodulo e stacca il suo HEAD. L'HEAD e l'indice del repository principale vengono conservati. Vengono utilizzati solo oggetti locali.",
        submoduleResolveIndex:
          "Risolvere il conflitto dell'indice principale prima di estrarre questo sottomodulo.",
        submoduleInitializationUnavailable:
          "Questo sottomodulo non è inizializzato. Il checkout locale non può inizializzarlo.",
        submoduleCheckoutDenied:
          "Il checkout del sottomodulo non è disponibile per questo progetto.",
        submodulePreserveChanges:
          "Conserva le modifiche non confermate del sottomodulo prima di eseguire il check-out di un commit.",
        submoduleCurrentUnavailable:
          "Il commit corrente del sottomodulo non è disponibile.",
        submoduleNoTarget:
          "Questa osservazione non ha alcun impegno idoneo per quell'obiettivo.",
        submoduleStale:
          "I dettagli del sottomodulo sono cambiati. Aggiorna e rivedi nuovamente questo checkout.",
        submoduleInspectAgain:
          "Ispeziona i nuovi dettagli del sottomodulo prima di provare di nuovo a eseguire il pagamento.",
        submoduleUnknown:
          "Il risultato del checkout è sconosciuto. Ispezionare il sottomodulo prima di riprovare.",
        submoduleUnsupported:
          "Questo computer non supporta il checkout del sottomodulo locale.",
        submoduleDirty:
          "Conserva le modifiche non salvate del sottomodulo e risolvi i conflitti di indice prima di eseguire il check-out di un commit.",
        submoduleTargetUnavailable:
          "Il commit selezionato non è disponibile localmente in questo sottomodulo.",
        submoduleRecursionUnavailable:
          "Il checkout ricorsivo del sottomodulo non è disponibile qui.",
        submoduleMetadataDenied:
          "I metadati del sottomodulo non sono disponibili con l'accesso corrente di questo progetto.",
        submoduleInvalidObservation:
          "I dettagli del sottomodulo non sono coerenti. Aggiorna prima di rivedere un checkout.",
        submoduleInvalidConfig:
          "La configurazione del sottomodulo non può essere letta in modo sicuro. Ispezionarlo prima di continuare.",
        submodulesPageCount_zero:
          "{{count}} sottomoduli in questa pagina; {{total}} registrato in questa osservazione",
        submodulesPageCount_one:
          "{{count}} sottomodulo in questa pagina; {{total}} registrato in questa osservazione",
        submodulesPageCount_two:
          "{{count}} sottomoduli in questa pagina; {{total}} registrato in questa osservazione",
        submodulesPageCount_few:
          "{{count}} sottomoduli in questa pagina; {{total}} registrato in questa osservazione",
        submodulesPageCount_many:
          "{{count}} sottomoduli in questa pagina; {{total}} registrato in questa osservazione",
        submodulesPageCount_other:
          "{{count}} sottomoduli in questa pagina; {{total}} registrato in questa osservazione",
        lfsFileDetails: "Dettagli del file LFS",
        lfsClose: "Chiudi",
        lfsScope:
          "Rete non contattata. La disponibilità dello strumento LFS non è stata verificata.",
        lfsOrdinary: "Contenuto ordinario",
        lfsPointerLike:
          "Contenuto simile a un puntatore senza un attributo LFS dell'indice",
        lfsPointerContent: "Contenuto del puntatore LFS",
        lfsHydrated:
          "Contenuto verificato rispetto all'oggetto LFS dell'indice",
        lfsModified: "Il contenuto differisce dall'oggetto indice LFS",
        lfsMissing: "Manca il contenuto funzionante di LFS",
        lfsUnverified: "L'identità del contenuto LFS non è verificata",
        lfsAttributes: "Attributi del filtro locale del repository segnalati",
        lfsAttribute: "Filtro LFS",
        lfsAttributeSet: "Insieme di attributi",
        lfsAttributeUnset: "Attributo non impostato",
        lfsAttributeUnspecified: "Attributo non specificato",
        lfsAttributeOther: "Altro filtro",
        lfsIndex: "Istantanea dell'indice",
        lfsWorking: "Fascicolo di lavoro",
        lfsEmpty: "Contenuto vuoto",
        lfsNotPointer: "Non un puntatore LFS",
        lfsIncomplete: "Puntatore incompleto",
        lfsOversized: "Il puntatore supera il limite di lettura",
        lfsEncoding: "Codifica del puntatore non supportata",
        lfsSyntax: "Sintassi del puntatore non valida",
        lfsVersion: "Versione del puntatore non supportata",
        lfsHash: "Hash dell'oggetto puntatore non valido",
        lfsSize: "Dimensione del contenuto del puntatore non valida",
        lfsExtension: "Estensione del puntatore non supportata",
        lfsObject: "Oggetto LFS SHA-256: {{oid}}",
        lfsExpectedSize: "Dimensione del contenuto prevista: {{bytes}} byte",
        lfsCanonical: "Puntatore canonico",
        lfsNoncanonical: "Puntatore non canonico",
        lfsExtensionObject: "Estensione del puntatore {{name}}: {{oid}}",
        lfsIndexAbsent: "Nessuna voce di indice",
        lfsIndexConflicted: "Voci di indice non unite",
        lfsIndexObject: "Oggetto indice: {{oid}}",
        lfsMode: "Modalità Git: {{mode}}",
        lfsBytes: "{{bytes}} byte",
        lfsNonregular: "Non un file normale",
        lfsWorkingAbsent: "File di lavoro mancante",
        lfsCompleteHash: "Contenuto completo SHA-256: {{hash}}",
        lfsBoundedHash:
          "L'hashing era limitato. L'identità completa del contenuto non è verificata.",
        settings: "Impostazioni dell'archivio",
        settingsAuthorName: "Impegna il nome dell'autore",
        settingsAuthorEmail: "Invia l'e-mail dell'autore",
        settingsAutoCrlf: "Conversione della fine della riga",
        settingsSafeCrlf: "Sicurezza di fine linea",
        settingsDefaultBranch: "Ramo predefinito per nuovi repository",
        settingsInspectAgain:
          "Ispeziona le nuove impostazioni del repository prima di un'altra modifica.",
        settingsStale:
          "Le impostazioni del repository sono cambiate. Aggiorna e rivedi nuovamente questa modifica.",
        settingsExpired:
          "L'osservazione delle impostazioni è scaduta. Aggiorna prima di rivedere una modifica.",
        settingsUnavailable:
          "Questo valore locale del repository è ambiguo o non valido e non può essere modificato qui.",
        settingsWorktreeUnavailable:
          "Non è stato possibile osservare le impostazioni dell'albero di lavoro in modo sicuro. La modifica non è disponibile.",
        settingsInvalid:
          "Inserisci un valore valido per questa impostazione o rimuovi esplicitamente il valore repository-local.",
        settingsUnchanged:
          "Scegli un valore diverso o rimuovi l'impostazione locale del repository.",
        settingsUnsupported:
          "Questo computer non supporta le modifiche alle impostazioni locali del repository.",
        settingsRemove: "Rimuovere il valore locale del repository",
        settingsSave: "Salva il valore locale del repository",
        settingsRemoveEffect:
          "Rimuovi {{key}} dalla configurazione locale di questo repository. Le sostituzioni dell'albero di lavoro e la configurazione globale rimangono invariate; i file di lavoro e l'indice vengono conservati.",
        settingsSaveEffect:
          "Imposta {{key}} su {{value}} nella configurazione locale di questo repository. Le sostituzioni dell'albero di lavoro e la configurazione globale rimangono invariate; i file di lavoro e l'indice vengono conservati.",
        settingsConfiguration: "Configurazione locale del repository",
        settingsEditor: "Modifica l'impostazione locale del repository",
        settingsReview: "Rivedere la modifica delle impostazioni",
        settingsEditScope:
          "Verrà modificata solo la configurazione locale di questo repository. Le sostituzioni dell'albero di lavoro, i file inclusi e la configurazione globale vengono conservati.",
        settingsLocalValue: "Valore locale del repository",
        settingsChoose: "Scegli un valore di impostazione",
        settingsRemoveScope:
          "La rimozione di questo valore locale potrebbe esporre un altro valore configurato. I valori globali e inclusi non sono stati controllati.",
        settingsUnset: "Non impostato in questo file",
        settingsDuplicate: "Non disponibile: più valori",
        settingsInvalidValue: "Non disponibile: valore non valido",
        settingsWorktreeValue: "Valore dell'albero di lavoro",
        settingsEdit: "Modifica il valore locale del repository",
        settingsWorktreeDisabled:
          "La configurazione dell'albero di lavoro è disabilitata.",
        settingsWorktreeOverride:
          "I valori dell'albero di lavoro possono sovrascrivere i valori locali del repository. Non vengono modificati qui.",
        settingsObservedScope:
          "Questi sono valori nel repository e nei file di configurazione dell'albero di lavoro applicabili, non impostazioni globali effettive.",
        settingsIncludes:
          "Sono stati rilevati i file di configurazione inclusi ma i relativi valori non sono stati letti.",
        settingsPending: "È in corso un'operazione di archiviazione.",
        settingsDenied:
          "Le impostazioni del repository non sono disponibili con l'accesso corrente di questo progetto.",
        settingsUnknown:
          "Il risultato della modifica delle impostazioni è sconosciuto. Ispeziona le nuove impostazioni del repository prima di un'altra modifica.",
      },
      label: "GitHub",
      subtitle:
        "Modifiche, cronologia, rami, alberi di lavoro e richieste pull",
      section: "GitHub vista",
      notGit:
        "I GitHub controlli necessitano di un Git repository. I file rimangono disponibili in Explorer.",
      history: "Storia",
      branches: "Rami",
      worktrees: "Alberi di lavoro",
      pullRequest: "Richiesta pull",
      pullRequest_mr: "Richiesta di unione",
      changes: "Cambiamenti",
      currentWorktree: "Albero di lavoro corrente",
      switchWorktree: "Cambia albero di lavoro: {{name}}",
      openChanges: "Apri Modifiche in Explorer",
      changesNeedUpdate:
        "Aggiorna Amble su questo computer per rivedere e organizzare i file qui. Le modifiche rimangono disponibili in Explorer.",
      repositoryName: "Deposito",
      currentBranch: "Ramo attuale",
      upToDate: "Aggiornato con {{upstream}}",
      selectCommit: "Seleziona un impegno",
      selectCommitHint:
        "Scegli un commit dalla cronologia per esaminarne le modifiche.",
      loading: "Caricamento archivio…",
      retry: "Riprova",
      refresh: "Aggiorna",
      gitActions: "Git azioni",
      help: {
        action: "Aiuto",
        title: "Git aiuto",
        back: "Torna al deposito",
        allTopics: "Tutti gli argomenti",
        search: "Cerca Git aiuto",
        noResults:
          "Nessun argomento corrisponde. Prova un comando Git o una frase più breve.",
        language:
          "Git le guide sono attualmente in inglese. Gli esempi spiegano i comandi del terminale; non li eseguono.",
        inAmble: "Nel Amble",
        howTo: "Come usarlo",
        examples: "Esempi di terminali",
        exampleHint:
          "Sostituisci percorsi, rami e nomi di commit di esempio. Leggere i passaggi prima di utilizzare un comando.",
        caution: "Prima di continuare",
        manual: "Apri il manuale Git.",
        related: "Argomenti correlati",
        loading: "Caricamento della guida Git…",
      },
      offline:
        "Computer disconnesso. Visualizzazione degli ultimi dati del repository conosciuti.",
      statusError:
        "Impossibile caricare lo stato del repository. Utilizzare Aggiorna per riprovare.",
      detachedHead: "TESTA staccata",
      uncommitted: "Modifiche non vincolate",
      syncStatus: "{{ahead}} davanti · {{behind}} dietro {{upstream}}",
      current: "Attuale",
      historyTitle: "Commetti la cronologia",
      searchHistory: "Cerca commit per messaggio, autore o SHA",
      searchCommits: "La ricerca si impegna",
      clearSearch: "Cancella ricerca",
      recent: "Storia recente",
      ahead: "Davanti alla base",
      onBase: "Sulla base",
      onBaseBranch: "Il {{branch}}",
      openCommit: "Apri commit",
      changedFiles: "{{count}} ha cambiato file",
      unpushed: "Non spinto",
      local: "Locale",
      remote: "Remoto",
      branchSync: "{{ahead}} davanti · {{behind}} dietro il telecomando",
      noCommits: "Nessun commit corrisponde a questa visualizzazione.",
      historyLimit: "Commit prima della base e dei 10 commit base più recenti.",
      historyUnsupported:
        "Aggiorna il computer per visualizzare la cronologia dei commit.",
      historyError: "Impossibile caricare la cronologia dei commit.",
      switchBranch: "Cambia ramo",
      searchBranches: "Cerca filiali locali e remote",
      searchBranchesShort: "Cerca filiali",
      noBranches: "Nessun ramo corrispondente.",
      branchesError: "Impossibile caricare i rami.",
      branchLimit: "Fino a 200 partite. Cerca per trovare un'altra filiale.",
      archivesShow: "Aree di lavoro archiviate",
      archivesBack: "Spazi di lavoro attivi",
      archivesRecovery:
        "Aprire un'area di lavoro archiviata per esaminare il ripristino. Il ripristino è un'azione esplicita separata; le modifiche cancellate non salvate non possono essere recuperate.",
      archivesEmpty: "Nessuno spazio di lavoro archiviato in questa pagina.",
      archivesOpen: "Rivedere il recupero",
      archivesOpenNamed: "Esamina il recupero per {{name}}",
      archivesPrevious: "Pagina precedente",
      archivesNext: "Pagina successiva",
      archivesArchive: "Archivia area di lavoro…",
      archivesArchiveNamed: "Archivio {{name}}",
      archivesArchiveUnavailable:
        "L'archiviazione non è disponibile finché non viene revisionato un albero di lavoro collegato presente, gestito e sbloccato.",
      worktreesTitle: "Amble alberi di lavoro",
      worktreesScope:
        "Aree di lavoro per questo progetto registrate in Amble su questo computer.",
      worktree: "Albero di lavoro",
      localCheckout: "Spazio di lavoro locale",
      newWorkspace: "Nuovi",
      open: "Apri",
    },
  },
  toolCallDetails: {
    error: "Errore",
    empty: "Nessun ulteriore dettaglio disponibile",
    input: "Input",
    output: "Output",
    subAgentActivity: "Attività del sub-agente",
  },
  turnSummary: {
    details: "Visualizza i dettagli della svolta",
    sentBy: "Inviato da {{name}}",
    showMore: "Mostra altro",
    showLess: "Mostra meno",
  },
  toolCallGroup: {
    thought: "Pensiero",
    editedFiles: {
      one: "file {{count}} modificato",
      other: "file {{count}} modificati",
    },
    commands: {
      one: "ha eseguito il comando {{count}}.",
      other: "ha eseguito {{count}} comandi",
    },
    readFiles: {
      one: "leggere il file {{count}}.",
      other: "leggere {{count}} file",
    },
    searches: {
      one: "cercato {{count}} volta",
      other: "cercato {{count}} volte",
    },
    otherTools: {
      one: "utilizzato {{count}} altro strumento",
      other: "utilizzato {{count}} altri strumenti",
    },
    paseoCalls: {
      one: "chiamato Amble {{count}} tempo",
      other: "chiamato Amble {{count}} volte",
    },
    and: "E",
  },
  renameModal: {
    rename: "Rinomina",
    saving: "Risparmio...",
  },
  sidebarCallout: {
    dismiss: "Chiudi",
    olderRelayDevice: {
      title: "Il dispositivo necessita di un aggiornamento",
      description:
        "Un dispositivo con un Amble più vecchio ha tentato di connettersi tramite il relè. Aggiorna Amble su quel dispositivo.",
    },
  },
  contextWindow: {
    noData: "Nessun dato di contesto",
    accessibilityNoData: "Finestra di contesto: nessun dato di contesto",
    title: "Finestra di contesto",
    used: "{{percentage}}% utilizzato",
    tokens: "{{used}} / {{max}} gettoni",
    sessionCost: "Costo della sessione {{cost}}",
    accessibility: "Finestra di contesto {{percentage}}% utilizzata",
  },
  review: {
    feedback: {
      send: "Invia feedback ({{count}})",
      sending: "Invio feedback ({{count}})",
      chooseAgent: "Scegli un agente",
      sent: "Feedback inviato a {{recipient}}",
      "no-agents":
        "Apri una scheda agente in quest'area di lavoro per inviare feedback.",
      disconnected: "Connettiti all'host per inviare feedback.",
      "no-context":
        "I commenti salvati non corrispondono più a questa differenza.",
      failed: "Impossibile inviare feedback. Riprova.",
      prompt: "Si prega di risolvere questa revisione del codice.",
    },
    comment: {
      add: "Aggiungi commento alla recensione",
      edit: "Modifica commento di revisione",
      delete: "Elimina il commento di revisione",
      label: "Commento di revisione",
      placeholder: "Lascia un commento",
      cancel: "Annulla",
      cancelAccessibility: "Annulla il commento di revisione",
      save: "Commento",
      saveAccessibility: "Salva commento di revisione",
    },
  },
  providerUsage: {
    checkUsage: "Controlla l'utilizzo",
    checkUsageHint: "Si applica a {{host}} su ogni dispositivo",
    off: "L'utilizzo è disattivato su {{host}}.",
    turnOn: "Attiva",
    options: "Impostazioni",
    host: "Ospite",
    refreshFailed: "Impossibile aggiornare l'utilizzo",
    notFetched:
      "Non ancora controllato. {{source}} l'utilizzo si aggiorna solo quando lo aggiorni.",
    noHosts: "Nessun host connesso",
    agentError: "Impossibile caricare l'utilizzo: {{reason}}",
    pin: "Fissa",
    unpin: "Non fissare",
    displayAs: "Percentuali",
    displayUsed: "Usato",
    displayRemaining: "Rimanente",
    showInSidebar: "Riepilogo nella barra laterale",
    showInSidebarHint:
      "Le finestre bloccate vengono visualizzate nel piè di pagina della barra laterale",
    runToRefresh: "Esegui {{command}} per aggiornarlo.",
    signInAgain: "Accedi di nuovo.",
    loginRejected: "Accesso rifiutato (HTTP {{status}}). {{remedy}}",
    loginExpired: "Accesso scaduto {{relativeTime}}. {{remedy}}",
    title: "Pianificare l'utilizzo",
    refresh: "Aggiorna",
    reorderCard: "Riordina {{source}}",
    sources: "Fonti",
    sourcesCount: "{{shown}} di {{total}}",
    providerInactive: "Fornitore inattivo",
    allSourcesHidden: "Nessuna fonte di utilizzo mostrata",
    chooseSources: "Scegli le fonti",
    refreshAll: "Aggiorna tutto",
    refreshing: "Rinfrescante...",
    loading: "Caricamento utilizzo...",
    empty: "Nessun dato di utilizzo",
    errorTitle: "Impossibile caricare l'utilizzo",
    hostUnavailable: "Connettiti a {{host}} per vedere l'utilizzo",
    hostUpgradeRequired: "Aggiorna {{host}} per vedere l'utilizzo",
    clientUnavailable: "La connessione host non è pronta",
    retry: "Riprova",
    tooltipLoading: "Caricamento utilizzo piano...",
    status: {
      error: "Errore",
      unavailable: "Non disponibile",
    },
    values: {
      used: "{{percentage}} utilizzato",
      remaining: "{{amount}} rimasto",
    },
    labels: {
      session: "Sessione",
      weekly: "Settimanale",
      monthly: "Mensile",
      codeReview: "Revisione del codice",
      credits: "Crediti",
      monthlyCredits: "Crediti mensili",
    },
    duration: {
      days: "{{value}}d",
      hours: "{{value}}h",
      minutes: "{{value}}m",
      pair: "{{first}} {{second}}",
    },
    timing: {
      lastUpdated: "Ultimo aggiornamento {{relativeTime}}",
      noSuccessfulUpdate: "Nessun aggiornamento riuscito",
      resetTimePassed: "È trascorso il tempo di ripristino",
      resettingNow: "reimpostando ora",
      resetsIn: "si ripristina tra {{duration}}",
      retryingIn: "Nuovo tentativo tra {{duration}}",
      resetsAtWeekday: "{{weekday}} {{time}}",
      resetsAtDate: "{{date}}, {{time}}",
      limitReached: "Limite raggiunto",
      mayHaveRunOut: "Potrebbe essere finito",
      runsOutAt: "esaurisce {{time}}",
      justNow: "proprio adesso",
      daysAgo: "{{value}}d fa",
      hoursAgo: "{{value}}h fa",
      minutesAgo: "{{value}}m fa",
      updated: "Aggiornato {{relativeTime}}",
      runsOutNow: "si esaurisce adesso",
      runsOutIn: "scade tra {{duration}}",
    },
    account: {
      weeklyRemaining: "{{percent}}% settimanale rimanente",
      monthlyRemaining: "{{percent}}% mensile rimanente",
      usageFailed: "Utilizzo non riuscito",
      weeklyUnavailable: "Utilizzo settimanale non disponibile",
      drawerLabel: "{{account}}, {{summary}}",
    },
  },
  settings: {
    title: "Impostazioni",
    loading: "Caricamento impostazioni...",
    groups: {
      app: "Questo dispositivo",
      host: "Ospite",
      thisDevice: "Questo dispositivo",
      computer: "Computer",
      interface: "Interfaccia",
      behavior: "Comportamento",
      notifications: "Notifiche",
      access: "Accesso",
      extensions: "Estensioni",
      support: "Supporto",
    },
    hostPicker: {
      switchHost: "Cambia host",
      local: "Locale",
    },
    backToWorkspace: "Indietro",
    addHost: "Aggiungi ospite",
    enableBuiltInDaemon: "Abilita il demone integrato",
    projects: "Progetti",
    projectList: {
      hostLoadFailed:
        "Impossibile caricare i progetti dall'host {{hostName}}: {{message}}",
      editProject: "Modifica {{projectName}}",
    },
    groupInfo: "Circa {{title}}",
    sections: {
      general: "Generale",
      hosts: "Ospiti",
      chat: "Chat",
      chatAndPanes: "Chat e riquadri",
      appearance: "Aspetto",
      sidebar: "Barra laterale",
      editor: "Editore",
      files: "File",
      terminal: "Terminale",
      browser: "Navigatore",
      shortcuts: "Scorciatoie",
      integrations: "Integrazioni",
      notifications: "Notifiche",
      permissions: "Autorizzazioni",
      diagnostics: "Diagnostica",
      about: "Di",
      marketplace: "Mercato",
      account: "Account",
      billing: "Addebito",
      watch: "Apple Osservare",
      pairDevice: "Associa un dispositivo",
      layout: "Disposizione",
      voice: "Voce",
      validate: "Convalidare",
    },
    clientHosts: {
      title: "Host salvati",
      info: "Host a cui si connette questo dispositivo. Nomi, icone, badge e percorsi qui influenzano solo questo dispositivo.",
      backToHosts: "Torniamo agli host",
      routesTitle: "Come si connette questo dispositivo",
      routesInfo:
        "Percorsi salvati utilizzati da questo dispositivo per raggiungere questo host. Amble sceglie il percorso più veloce disponibile.",
      addRoute: "Aggiungi percorso",
      activeRoute: "Attivo",
    },
    layout: {
      openInSidePane: {
        title: "Posizione aperta",
        destinations: {
          main: "Pannello principale",
          side: "Di lato",
          explorer: "Barra laterale di Esplora risorse",
        },
        sources: {
          explorerFiles: {
            label: "Facendo clic su un file nella barra laterale di Explorer",
            description:
              "Apri i file selezionati nella barra laterale di Explorer accanto al tuo lavoro",
          },
          diffs: {
            label:
              "Facendo clic su una modifica nella barra laterale di Explorer o in una chat",
            description:
              "Apri le differenze da Explorer e dalle conversazioni degli agenti accanto al tuo lavoro",
          },
          chatFiles: {
            label: "Facendo clic su un file in una chat dell'agente",
            description:
              "Apri i collegamenti ai file e i file di chiamata agli strumenti accanto alla conversazione",
          },
          diffFiles: {
            label: "Facendo clic su un file in un file diff",
            description:
              "File open source selezionati da un diff accanto ad esso",
          },
          subagents: {
            label:
              "Facendo clic su un agente secondario in una chat dell'agente",
            description:
              "Apri gli agenti secondari accanto al loro agente principale",
          },
          pullRequests: {
            label:
              "Facendo clic su una richiesta pull nella barra laterale di Explorer",
            description:
              "Aprire i dettagli della richiesta pull accanto a Modifiche",
          },
          serviceUrls: {
            label: "Facendo clic sul servizio di uno script URL",
          },
        },
      },
    },
    editor: {
      title: "Editore",
      vimKeybindings: "Combinazioni di tasti Vim",
      vimHint: "Si applica ai file di origine sul Web e sul desktop.",
    },
    files: {
      title: "File",
      askEveryTime: "Chiedi ogni volta",
      askAgain: "Chiedi di nuovo",
      askAgainFor: "Richiedi nuovamente {{label}}",
      unavailable: "Non su un host connesso",
      empty:
        "I pannelli dei file vengono visualizzati qui quando un plugin ne aggiunge uno",
    },
    notifications: {
      title: "Notifiche",
      enabled: {
        label: "Abilita notifiche",
        description:
          "Ricevi notifiche da agenti, terminali e plug-in su questo dispositivo",
        pausedDescription:
          "Tutte le notifiche, inclusi i plug-in, sono in pausa su questo dispositivo",
      },
      events: {
        title: "Eventi",
        agentPermission: {
          label: "L'agente necessita dell'autorizzazione",
          description: "Approvazioni, piani e domande",
        },
        agentError: {
          label: "L'agente ha commesso un errore",
          description: "Quando un agente si ferma con un errore",
        },
        agentFinished: {
          label: "L'agente ha finito",
          description: "Quando un agente completa un turno",
        },
        terminalNeedsInput: {
          label: "Il terminale necessita di input",
          description: "Quando un comando del terminale è in attesa di input",
        },
        terminalFinished: {
          label: "Terminale finito",
          description: "Al termine di un comando da terminale",
        },
      },
      plugins: {
        title: "Plugin",
        enabled: {
          label: "Notifiche sui plugin",
          description: "Consenti ai plugin installati di inviare notifiche",
        },
        empty:
          "I plugin installati vengono visualizzati qui in modo da poterli disattivare individualmente",
      },
      legacyHostTitle: "Aggiorna host per le preferenze push",
      legacyHostHint:
        "Aggiorna gli host connessi per sincronizzare le preferenze di notifica push personalizzate da questo dispositivo",
      desktop: {
        title: "Sistema",
      },
      permission: "Autorizzazione di notifica",
      refreshAccessibility: "Aggiorna l'autorizzazione alla notifica",
      playSound: "Riproduci il suono",
      playSoundHint:
        "Riproduci un suono quando arriva una notifica sul desktop",
      test: "Notifica di prova",
      testHint: "Invia una notifica utilizzando queste impostazioni",
      permissionRequired: "Consenti l'accesso alle notifiche prima del test",
      send: "Invia",
      sending: "Invio...",
      sentTitle: "Notifica di prova inviata",
      sentDescription: "Amble ha consegnato la notifica al sistema operativo.",
      sendFailedTitle: "Impossibile inviare la notifica di prova",
      scopeHint:
        "Scegli cosa ti interrompe su questo dispositivo. Gli altri tuoi dispositivi mantengono le proprie impostazioni.",
      info: "Gli avvisi di una conversazione rimangono silenziosi mentre è visibile e focalizzata. Le autorizzazioni per le notifiche di sistema continuano a essere valide.",
      permissionsLink: "Apri autorizzazioni",
      mode: {
        title: "Avvisami su",
        mine: {
          label: "Solo i miei suggerimenti",
          description:
            "Solo i prompt inviati da questo dispositivo ti avvisano, inclusi i prompt in coda. Scegli quali eventi di seguito.",
        },
        all: {
          label: "Tutte le attività",
          description:
            "Tutti i messaggi ti avvisano, oltre ai terminali che richiedono attenzione e alle app che non si avviano. Scegli quali eventi di seguito.",
        },
        off: {
          label: "Disattivato",
          description:
            "Disattiva gli avvisi di attività su questo dispositivo. Aggiornamenti, errori e richieste di autorizzazione rimangono visibili in Amble.",
        },
      },
      sound: {
        title: "Suono e prova",
      },
      delivery: {
        title: "Stato di consegna",
        disconnected:
          "Riconnetti questo computer per applicare le modifiche alle notifiche.",
        oldHost:
          "Aggiorna l'host Amble di questo computer per utilizzare le impostazioni di notifica.",
      },
      digest: {
        title: "Completare i riepiloghi",
        scopeHint:
          "Il lavoro finito di routine è raggruppato su questo dispositivo. Gli altri tuoi dispositivi mantengono le proprie impostazioni.",
        enabled: {
          label: "Il gruppo ha terminato il lavoro",
          hint: "Combina gli avvisi dell'agente terminato in un unico riepilogo. Le richieste di autorizzazione, i guasti e l'attenzione terminale arrivano sempre immediatamente.",
        },
        interval: {
          label: "Invia riepilogo ogni",
          option: "Ogni {{minutes}} minuti",
        },
        summary: {
          title: "{{count}} completamenti",
          more: "+{{count}} altro",
          truncated:
            "Gli avvisi precedenti sono stati omessi da questo riepilogo.",
        },
      },
    },
    hostSections: {
      projects: "Progetti",
      connections: "Connessioni",
      agents: "Agenti",
      tools: "Strumenti e suggerimenti",
      agentProfiles: "Profili degli agenti",
      metadata: "Metadati",
      voice: "Voce",
      workspaces: "Spazi di lavoro",
      providers: "Fornitori",
      usage: "Utilizzo",
      terminals: "Terminali",
      plugins: "Plugin",
      host: "Panoramica",
      daemon: "Demone",
      startup: {
        label: "Apri Amble all'avvio",
        hint: "Apri Amble quando accedi a questo computer",
        loading: "Caricamento impostazione di avvio...",
        saving: "Risparmio...",
        development: "Disponibile nell'app desktop installata",
        approval:
          "Consenti Amble in macOS Impostazioni di sistema > Generali > Elementi di accesso",
        blocked: "Abilita Amble in Windows Impostazioni > App > Avvio",
        loadFailed:
          "Impossibile caricare l'impostazione di avvio. Riprova. (DESKTOP_STARTUP_READ_FAILED)",
        saveFailed:
          "Impossibile modificare l'impostazione di avvio. Riprova. (DESKTOP_STARTUP_SAVE_FAILED)",
        retry: "Riprova",
      },
      providerUpdates: {
        title: "Aggiornamenti del fornitore CLI.",
        label: "Aggiorna automaticamente i provider CLI.",
        hint: "Controlla ogni 5 ore e installa gli aggiornamenti supportati da Amble su questo computer. Le sessioni in esecuzione e i comandi personalizzati CLI rimangono invariati.",
        loading:
          "Caricamento dell'impostazione di aggiornamento di questo computer…",
        saving: "Salvataggio…",
        offline:
          "Connettiti a questo computer per modificare gli aggiornamenti automatici.",
        unavailable:
          "Impossibile caricare le impostazioni di aggiornamento di questo computer. Riconnettiti per riprovare.",
        failed:
          "Impossibile salvare gli aggiornamenti automatici. Riprova. (PROVIDER_AUTO_UPDATE_SAVE_FAILED)",
        lastChecked: "Ultimo controllo {{time}}.",
        status: {
          updated: "Aggiornato {{providers}}.",
          upToDate: "Tutti i CLI supportati sono aggiornati.",
          noneChecked: "Nessun CLI installato può segnalare un aggiornamento.",
          failed:
            "{{provider}} non è riuscito ad aggiornare. Apri Impostazioni > AI e agenti e aggiornalo lì. ({{reason}})",
          failedUnknown:
            "Un provider CLI non è riuscito ad aggiornare. Apri Impostazioni > AI e agenti e prova il suo aggiornamento lì.",
        },
      },
      extensions: "Estensioni",
      webAccess: {
        connectionDisabled:
          "Le connessioni Web sono disabilitate. Attiva Accesso Web per utilizzare i collegamenti di abbinamento e il rilevamento dell'account.",
        activationFailed:
          "Impossibile abilitare le connessioni web. Controlla le impostazioni di avvio relè di questo computer, quindi riprova.",
        on: "L'accesso Web è consentito. La disponibilità dell'inoltro dipende dalle impostazioni e dalla connessione di questo computer.",
        off: "L'accesso Web è bloccato. Amble le connessioni di inoltro a questo computer sono disabilitate.",
        loading: "Caricamento accesso Web…",
        failed: "Impossibile raggiungere l'host.",
        title: "Accesso Web",
        label: "Accesso Web",
        readOnlyOn: "Accesso Web consentito",
        readOnlyOff: "Accesso Web bloccato",
        confirmTitle: "Disconnettersi dal web?",
        confirmMessage:
          "Ciò arresta l'inoltro e rimuove l'accesso fuori rete a questo computer. I dispositivi accoppiati devono trovarsi sulla stessa rete locale. Puoi riattivare l'accesso web qui.",
        confirmAction: "Disconnetti",
      },
      lockedHost: {
        title: "Quando questo computer è bloccato",
        label:
          "Consenti il ​​funzionamento dell'agente remoto mentre è bloccato",
        desktopLabel: "Consenti desktop remoto mentre è bloccato",
        desktopHint:
          "Consenti ai dispositivi con accesso al desktop di visualizzare e controllare la schermata di blocco quando macOS lo consente. La password del tuo Mac è ancora richiesta. Mantieni Amble in esecuzione e il tuo Mac attivo.",
        locked: "Il computer è attualmente bloccato",
        unlocked: "Il computer è attualmente sbloccato",
        loading: "Caricamento stato host…",
        enabled: "Abilitato",
        disabled: "Disabilitato",
        failed: "Impossibile raggiungere l'host.",
      },
      mcp: "Strumenti",
      skills: "Skill",
      integrations: "Connessioni",
      addons: "Componenti aggiuntivi",
      performance: "Prestazione",
      network: "Rete",
      containers: "Contenitori",
      remoteDesktop: "Desktop remoto",
      pairDevice: "Dispositivi accoppiati",
    },
    plugins: {
      gallery: {
        tabs: {
          installed: "Installato",
          installedCount: "Installato · {{count}}",
          browse: "Sfoglia",
        },
        search: {
          installed: "Ricerca installata",
          browse: "Cerca plugin",
          clear: "Cancella ricerca",
        },
        filters: {
          category: "Categoria",
          allCategories: "Tutte le categorie",
          sort: "Ordina",
          popular: "La maggior parte installata",
          recent: "Aggiornato di recente",
          name: "Nome",
        },
        sections: {
          updates: "Aggiornamenti",
          installed: "Installato",
          featured: "In primo piano",
          all: "Tutti i plugin",
          overview: "Panoramica",
          details: "Dettagli",
        },
        installs: "{{installs}} si installa",
        installs_one: "{{installs}} installa",
        menu: "Altre azioni del plugin",
        actions: {
          install: "Installa",
          installing: "Installazione…",
          installed: "Installato",
          retry: "Riprova",
          update: "Aggiorna",
          updating: "Aggiornamento…",
          autoUpdate: "Aggiorna automaticamente",
          updateAll: "Aggiorna tutto",
          turnOn: "Attiva",
          turnOnAll: "Attiva i plugin",
          turnOff: "Disattiva i plugin",
          installFromSource: "Installa dal sorgente",
          submit: "Invia un plug-in",
          repository: "Deposito",
          showMore: "Mostra altro",
          browse: "Sfoglia i plugin",
          reportBug: "Segnala un bug",
          viewOnNpm: "Visualizza su npm",
          sponsor: "Sponsor",
          sponsorPlatforms: {
            github: "Sponsor su GitHub",
            kofi: "Supporto su Ko-fi",
            buymeacoffee: "Comprami un caffè",
            opencollective: "Sponsor su Open Collective",
            patreon: "Supporto su Patreon",
            polar: "Sponsor su Polar",
            liberapay: "Dona su Liberapay",
            paypal: "Dona tramite PayPal",
          },
        },
        off: {
          title: "I plugin sono disattivati ​​su {{host}}",
        },
        empty: {
          noMatches: "Nessun plugin corrisponde",
        },
        directory: {
          errorTitle: "Impossibile caricare la directory del plugin",
          update: "Aggiorna questo host per sfogliare i plugin",
        },
        install: {
          title: "Installare {{name}}?",
          sourceTitle: "Installa dal sorgente",
          author: "Autore",
          source: "Fonte",
          version: "Versione",
          warningTitle: "Funziona con il tuo accesso su {{host}}",
          warningDescription:
            "I plugin non sono sandbox. Installa solo il codice di cui ti fidi.",
          turnsOn:
            "I plugin non sono sandbox. L'installazione attiva anche i plugin.",
          reviewNotesWarning:
            "Questa versione contiene {{count}} note di revisione. Controllare la scorecard prima dell'installazione.",
        },
        update: {
          updated: "{{name}} aggiornato",
          updatedMany: "{{count}} plugin aggiornati",
        },
        details: {
          license: "Licenza",
          updated: "Aggiornato",
          published: "Pubblicato",
          compatibility: "Compatibilità",
          platforms: "Piattaforme",
          platformNames: {
            desktop: "Desktop",
            web: "Rete",
            mobile: "Mobile",
            ios: "iOS",
            android: "Android",
          },
          openImage: "Apri l'immagine",
          author: "Autore",
          morePlugins: "{{count}} plugin",
        },
        page: {
          tabs: {
            settings: "Impostazioni",
            overview: "Panoramica",
            scorecard: "Scheda segnapunti",
            updates: "Aggiornamenti",
            updatesCount: "Aggiornamenti · {{count}}",
            details: "Dettagli",
          },
          updateHostRequired:
            "Aggiorna il tuo host Amble per visualizzare le scorecard dei plugin e la cronologia delle revisioni.",
          scorecard: {
            notice:
              "Revisione automatizzata e assistita dall'intelligenza artificiale della versione {{version}}. Una revisione positiva non è una garanzia di sicurezza.",
            reviewPolicy: "Rivedere la politica",
            health: "Salute",
            review: "Revisione",
            healthGrades: {
              excellent: "Eccellente",
              good: "Bene",
              fair: "Giusto",
              low: "Bassa",
            },
            reviewStatuses: {
              passed: "superato",
              passed_with_notes: "Superato con appunti",
              unreviewed: "Non revisionato",
            },
            signals: {
              hygiene: "Igiene",
              maintenance: "Manutenzione",
              responsiveness: "Reattività",
              adoption: "Adozione",
            },
            groups: {
              notes: "Rivedere le note",
              passed: "superato",
              capabilities: "Funzionalità e accesso",
            },
            noIssues:
              "Nessun problema riscontrato nella revisione della versione {{version}}.",
            notesCount:
              "{{count}} note di revisione trovate per la versione {{version}}.",
            unreviewedSummary:
              "Questa versione non ha ancora completato una revisione strutturata completa.",
            reviewPr: "Recensione PR",
            baselineTitle: "Recensito su {{date}}",
            baselineBody:
              "Questo elenco ha superato la revisione del registro prima che le scorecard strutturate fossero abilitate.",
          },
          updates: {
            currentPin: "Perno corrente",
            githubRelease: "GitHub rilascio",
            commitSnapshot: "Conferma istantanea",
            npmPackage: "Pacchetto npm.",
            viewAllReleases: "Visualizza tutte le versioni su GitHub",
            viewRepository: "Visualizza archivio",
          },
          related: {
            title: "Plugin correlati",
          },
        },
        missing: "Questo plugin non è installato o elencato",
      },
      title: "Plugin",
      screens: {
        open: "Apri",
        offline:
          "Connettiti a questo host per aprire le impostazioni del plug-in.",
        update:
          "Aggiorna questo host per utilizzare le impostazioni del plug-in.",
        unavailable:
          "Questa schermata delle impostazioni del plugin non è disponibile.",
        backToPlugins: "Torniamo ai plugin",
      },
      clientExecution: {
        promptTitle: "Consentire il plug-in in questa app?",
        promptDescription:
          "Questo plugin esegue codice senza sandbox in Amble e può raggiungere i tuoi host connessi. Consenti solo plugin di cui ti fidi.",
        pluginLabel: "Collegare",
        hostLabel: "Ospite",
        queueProgress: "{{step}} di {{total}}",
        allow: "Consenti",
        decline: "Non permettere",
        blockedBadge: "bloccato",
        blockedTitle: "Bloccato su questo dispositivo",
        blockedDescription:
          "Questo plugin viene eseguito sull'host, ma il codice dell'app è bloccato qui.",
        surfaceBlocked:
          "Il codice dell'app per questo plug-in è bloccato su questo dispositivo.",
        allowAction: "Consenti su questo dispositivo",
        blockAction: "Blocca su questo dispositivo",
        allowedToast: "Consentito {{name}} su questo dispositivo",
        blockedToast: "Bloccato {{name}} su questo dispositivo",
      },
      trustedTitle: "I plugin sono codici affidabili",
      trustedDescription:
        "Vengono eseguiti su questo host e all'interno dell'app senza sandboxing. Installa solo il codice di cui ti fidi.",
      globalTitle: "Plugin",
      globalHint: "Switch globale per ogni plugin configurato",
      sourceLabel: "Sorgente del plugin",
      sourcePlaceholder:
        "proprietario/slug, directory, pacchetto Git URL o npm",
      docs: "Documenti",
      install: "Installa il plug-in",
      installing: "Installazione…",
      logs: {
        action: "Registri",
        title: "Registri: {{name}}",
        loading: "Caricamento registri…",
        refresh: "Aggiorna",
        refreshing: "Rinfrescante…",
        errorTitle: "Impossibile caricare i log dei plugin",
        empty: "Nessun output del plugin ancora",
      },
      status: {
        running: "In esecuzione",
        disabled: "disabilitato",
        failed: "non riuscito",
      },
      actions: {
        menu: "Azioni per {{name}}",
        settings: "Impostazioni",
        reload: "Ricaricare",
        reloading: "Ricaricamento in corso...",
        enable: "Abilitare",
        enabling: "Abilitazione...",
        disable: "Disabilita",
        disabling: "Disabilitazione…",
        remove: "Disinstallare",
        removing: "Disinstallazione…",
      },
      feedback: {
        installed: "Installato {{name}}",
        reload: "Ricaricato {{name}}",
        enable: "Abilitato {{name}}",
        disable: "Disabilitato {{name}}",
        remove: "Disinstallato {{name}}",
        kept: "Mantenuto {{name}}",
        globalEnabled: "Plugin abilitati",
        globalDisabled: "Plugin disabilitati",
      },
      removeConfirmTitle: "Disinstallare {{name}}?",
      removeConfirmMessage:
        "Il download e le impostazioni su questo host vengono eliminati.",
      removeConfirmLocalMessage:
        "Le sue impostazioni vengono cancellate. La sua cartella rimane sul disco.",
      states: {
        offlineTitle: "L'host del plugin è offline",
        offlineDescription: "Riconnettiti a questo host per gestirne i plugin.",
        updateTitle: "Aggiorna questo host per gestire i plugin",
        sourceUpdateTitle: "Aggiorna questo host per installare i plugin",
        loading: "Caricamento plugin...",
        errorTitle: "Impossibile caricare i plugin",
        retry: "Riprova",
        empty: "Nessun plugin configurato",
        emptyTool: "Nessuna estensione dello strumento installata",
        emptyInterface: "Nessun plugin di interfaccia installato",
      },
      types: {
        all: "Tutti",
        tool: "Estensioni degli strumenti",
        interface: "Plugin di interfaccia",
        unknown: "Collegare",
      },
      typeHint:
        "Le estensioni dello strumento aggiungono azioni dell'agente. I plugin di interfaccia aggiungono schermate e controlli. Both sono codici attendibili.",
      filterLabel: "Tipo",
      discover: {
        title: "Scoprire",
        hint: "Sfoglia le estensioni e i plugin della community. L'elenco non installa né abilita il codice.",
      },
      details: {
        action: "Dettagli",
        title: "Dettagli plug-in: {{id}}",
        status: "Stato: {{status}}",
        agentTools: "{{count}} azioni dell'agente",
        ownerOnly:
          "Le azioni dell'agente utilizzano l'autorità di accesso completo. Le sessioni solo per sviluppatori e app rimangono negate.",
        trust:
          "I plugin installati eseguono codice attendibile su questo computer.",
      },
      sourceHint: "Inserisci una fonte da installare.",
    },
    metadataGeneration: {
      title: "Generazione di metadati",
      description:
        "Scegli il modello e le istruzioni che Amble utilizza per i titoli degli spazi di lavoro, i nomi dei rami, i messaggi di commit e le bozze delle richieste pull",
      selection: "Selezione del modello",
      automatic: "Automatico",
      preferred: "Manuale",
      automaticHint: "Amble sceglie un modello rapidamente disponibile",
      preferredHint: "Scegli il modello utilizzato da Amble.",
      model: "Modello",
      modelHint:
        "Viene utilizzato solo questo modello. Se fallisce, Amble non prova un altro modello",
      instructions: "Istruzioni",
      instructionsHint: "Applicato a tutti i metadati generati su questo host",
      instructionsPlaceholder:
        "Esempio: scrivere in cinese semplificato. Mantieni la frase coerente tra titoli e commit. Non usare i trattini.",
      docs: "Documenti",
      saveError: "Impossibile aggiornare la generazione dei metadati",
    },
    voice: {
      offline: "Connettiti a questo host per configurare la voce.",
      updateHost: "Aggiorna l'host per configurare la voce.",
      saveError: "Impossibile aggiornare le impostazioni vocali",
      provider: "Provider",
      providers: {
        local: "Locale",
        openai: "OpenAI",
      },
      voice: "Voce",
      save: "Salva",
      retry: "Riprova",
      cancel: "Annulla",
      model: "Modello",
      language: "Lingua",
      languagePlaceholder: "Rilevamento automatico",
      setBy: "Impostato da una variabile di ambiente su questo computer",
      unknownProvider: "Aggiorna l'app per configurare {{provider}}",
      sites: {
        dictationStt: "Discorso in testo",
        voiceModeStt: "In ascolto",
        voiceModeTts: "Sta parlando",
      },
      dictation: {
        title: "Dettatura",
        enabled: "Dettatura",
        enabledHint: "Parla nella finestra del messaggio invece di digitare",
      },
      voiceMode: {
        title: "Modalità vocale",
        info: "La modalità vocale trascrive ciò che dici e legge ad alta voce le risposte degli agenti.",
        enabled: "Modalità vocale",
        enabledHint: "Parla con i tuoi agenti a mani libere",
      },
      openai: {
        apiKey: "Chiave API",
        apiKeyHint: "Salvato sull'host e mai più mostrato.",
        keyPlaceholder: "sk-...",
        savedKeyPlaceholder: "Salvato",
        missingKey: "API chiave mancante",
        baseUrl: "Base URL",
        baseUrlHint:
          "Per server compatibili con OpenAI. Lasciare vuoto per utilizzare OpenAI.",
      },
      models: {
        loading: "Caricamento modelli vocali...",
        loadError: "Impossibile caricare i modelli locali",
        none: "Nessun modello disponibile",
        downloaded: "Scaricato",
        inUse: "In uso",
        recommended: "Consigliato",
        download: "Scaricamento",
        downloadAction: "Scarica {{label}}",
        downloading: "Download in corso...",
        downloadingPercent: "Download in corso {{percent}}%",
        extracting: "Estrazione...",
        delete: "Elimina",
        deleteAction: "Elimina {{label}}",
        deleteTitle: "Eliminare {{label}}?",
        deleteMessage:
          "Questo libera {{size}}. Puoi scaricarlo di nuovo più tardi.",
        languages: "{{label}} lingue",
        moreLanguages: "{{languages}} e {{count}} altro",
      },
      speed: "Velocità",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "Inglese americano",
          british: "Inglese britannico",
          spanish: "spagnolo",
          french: "francese",
          hindi: "hindi",
          italian: "Italiano",
          japanese: "giapponese",
          portuguese: "portoghese",
          chinese: "cinese",
        },
        addonHint:
          "Sembra nativo con il componente aggiuntivo per la pronuncia. Senza di esso, Amble legge il testo in caratteri latini con pronuncia inglese e non può leggere i caratteri hindi.",
        unsupportedHint:
          "Il giapponese e il cinese non sono ancora supportati. Amble legge il testo in caratteri latini con pronuncia inglese e non riesce a leggere questo carattere.",
        genders: {
          female: "femmina",
          male: "maschio",
        },
      },
      hostedSection: "Voce ospitata",
      hostedNoComputer:
        "Collega un computer per visualizzare la disponibilità vocale ospitata.",
      hostedUnknown:
        "Questo computer non segnala un'indennità vocale ospitata.",
      hostedUnlimited: "Incluso nel tuo piano per {{computerName}}.",
      hostedRemaining: "{{minutes}} min rimanenti per {{computerName}}.",
      hostedExhausted:
        "Non rimane alcun tempo vocale ospitato per {{computerName}}.",
      permissionRequired:
        "Le impostazioni vocali richiedono l'accesso alla gestione del computer su questo computer.",
      loadError: "Impossibile caricare le impostazioni vocali",
      modeSection: "Modalità vocale",
      dictationSection: "Dettatura",
      thisDeviceSection: "Questo dispositivo",
      computerSection: "Computer: {{computerName}}",
      computerSectionNone: "Computer",
      needsUpdate: "Questo computer necessita di un aggiornamento",
      ownerRequired:
        "Le impostazioni vocali richiedono l'accesso completo su questo computer.",
      offlineLastKnown:
        "Computer non in linea. Mostra le ultime impostazioni vocali conosciute; riconnettersi per modificarli.",
      audioSection: "Audio",
      audioReady: "L'uscita audio è disponibile su questo dispositivo.",
      audioUnavailable: "L'uscita audio non è disponibile in questa finestra.",
      dictationRow: "Dettatura",
      dictationRowHint: "Detta al compositore con il pulsante del microfono.",
      modeLabel: "Modalità vocale",
      modeHint: "Parla con un agente inattivo del compositore.",
      active: "In uso",
      available: "Disponibile",
      unavailable: "Non disponibile",
      deviceNote:
        "L'accesso al microfono viene richiesto dal sistema la prima volta che si avvia la dettatura o la modalità vocale. Niente viene abilitato automaticamente.",
      testAudio: "Prova l'audio",
      testAudioHint:
        "Riproduci un breve tono attraverso gli altoparlanti di questo dispositivo.",
    },
    general: {
      title: "Generale",
      sending: "INVIO",
      setup: {
        label: "Configurazione di prima esecuzione",
        description:
          "Ripercorri l'aspetto, i fornitori, i progetti e l'accoppiamento del telefono",
        action: "Mostra di nuovo la configurazione",
      },
      botsLayout: {
        label: "Bots disposizione",
        description:
          "La novità è la Bots ridisegnata con tabelloni, tessere, spazi e strumenti. Legacy è il layout precedente. Si applica immediatamente su questo dispositivo.",
        new: "Nuovi",
        legacy: "Eredità",
      },
      pluginExecutionBypass: {
        label: "Esegui i plugin senza chiedere",
        description:
          "Qualsiasi host connesso può eseguire il codice plug-in all'interno di Amble e raggiungere gli altri host",
        confirmTitle: "Eseguire i plugin senza chiedere?",
        confirmMessage:
          "Qualsiasi host connesso può eseguire il codice plug-in all'interno di Amble e raggiungere gli altri host connessi. Attiva questa opzione solo se ti fidi di ogni host a cui ti connetti.",
        confirmAction: "Attiva",
      },
      browserData: {
        title: "Dati del browser",
        profilesTitle: "Profili del browser",
        siteData: "Cookie e dati dei siti",
        description:
          "Le schede che utilizzano lo stesso profilo condividono gli accessi e i dati del sito",
        defaultHint: "Utilizzato dalle nuove schede del browser",
        defaultWithTabsHint:
          "Utilizzato dalle nuove schede del browser · {{count}} aperto",
        openTabs: "{{count}} aperto",
        clear: "Cancella i dati del browser",
        clearData: "Cancella dati",
        clearing: "Cancellazione...",
        profileActions: "Azioni per {{name}}",
        edit: "Modifica",
        remove: "Rimuovi",
        editProfileTitle: "Modifica profilo",
        nameLabel: "Nome",
        colorLabel: "Colore",
        confirmTitle: "Cancellare i dati del browser?",
        confirmMessage:
          "I siti verranno disconnessi e le schede del browser aperte verranno ricaricate.",
        confirmProfileClearTitle: "Cancellare i dati per {{name}}?",
        confirmProfileClearMessage:
          "I siti verranno disconnessi e le schede aperte utilizzando {{name}} verranno ricaricate.",
        confirmRemoveTitle: "Rimuovere il profilo {{name}}?",
        confirmRemoveMessage:
          "Ciò elimina permanentemente i cookie, la cache e i dati del sito dal disco.",
        confirmRemoveWithTabsMessage:
          "Ciò elimina permanentemente i cookie, la cache e i dati del sito dal disco. Le {{count}} schede del browser aperte utilizzando questo profilo verranno chiuse.",
        success: "Dati del browser cancellati",
        error: "Impossibile cancellare i dati del browser",
        removeSuccess: "Rimosso {{name}}",
        removeError: "Impossibile rimuovere il profilo del browser",
      },
      defaultSend: {
        label: "Invio predefinito",
        descriptions: {
          interrupt:
            "Quando l'agente è in esecuzione, Invio interrompe. Code Comando/Ctrl+Invio.",
          steer:
            "Quando l'agente è in esecuzione, Invio gestisce il turno attivo. Code Comando/Ctrl+Invio.",
          queue:
            "Quando l'agente è in esecuzione, Inserisci le code. Comando/Ctrl+Invio invia.",
        },
        commandEnterDescriptions: {
          interrupt:
            "Quando l'agente è in esecuzione, {{modifier}}+Invio interrompe. Invio inserisce una nuova riga.",
          steer:
            "Quando l'agente è in esecuzione, {{modifier}}+Invio gestisce il turno attivo. Invio inserisce una nuova riga.",
          queue:
            "Quando l'agente è in esecuzione, {{modifier}}+Invio code. Invio inserisce una nuova riga.",
        },
        options: {
          interrupt: "Interrompi",
          steer: "Reindirizza",
          queue: "In coda",
        },
        nativeHint:
          "Scegli cosa fa Invia mentre l'agente è in esecuzione. Tocca Invia per inviare.",
      },
      sendShortcut: {
        label: "Invia scorciatoia",
        options: {
          enter: "Entra",
          "mod-enter": "{{modifier}}+Invio",
        },
      },
      serviceUrls: {
        options: {
          ask: "Chiedere",
          inApp: "Nel Amble",
          external: "Browser esterno",
        },
        label: "Collegamenti di apertura",
        description:
          "Se si eseguono URL script e collegamenti che aprono una nuova finestra in una scheda del browser Amble, andare",
      },
      terminalScrollback: {
        label: "Scorrimento del terminale",
        description: "Linee mantenute nel buffer terminale integrato",
        accessibilityLabel: "Righe di scrollback del terminale",
        error: "Immettere un numero intero di righe da {{min}} a {{max}}.",
      },
      autoExpandReasoning: {
        label: "Espandi sempre il ragionamento",
        description:
          "Mostra il pensiero dell'agente e i blocchi della catena di pensiero completamente espansi per impostazione predefinita",
      },
      chatDisplay: {
        label: "Visualizzazione della chat",
        description: "Quanto lavoro di un agente viene mostrato nella chat",
        options: {
          full: "Pieno",
          collapseToolCalls: "Chiamate dello strumento Comprimi",
          collapseTurns: "Il collasso si trasforma",
        },
        accessibilityLabel: "Visualizzazione della chat: {{value}}",
      },
      language: {
        label: "Lingua",
        description: "Lingua dell'app",
        options: {
          system: "Sistema",
          ar: "arabo",
          en: "Inglese",
          es: "spagnolo",
          fr: "francese",
          ja: "giapponese",
          ko: "coreano",
          ptBR: "Portoghese brasiliano",
          ru: "russo",
          zhCN: "Cinese semplificato",
        },
      },
      showThinking: {
        label: "Mostra il pensiero",
        description:
          "Richiedere e mostrare riepiloghi del ragionamento ove supportato. Le richieste si applicano alle nuove risposte.",
      },
      syncSection: "Sincronizzazione",
      preview: {
        title: "Anteprima",
        scope:
          "Chiudi le anteprime inattive e interrompi le app ospitate su {{computerName}}. Non disabilita mai la chiusura automatica per inattività.",
        local: "Limite del tempo di inattività della LAN",
        localHint:
          "Questo computer e connessioni dirette. Impostazione predefinita: 2 ore.",
        relay: "Limite del tempo di inattività del relè",
        relayHint:
          "Connessioni tramite relè. Impostazione predefinita: 30 minuti.",
        compatibility: "Compatibilità del visualizzatore",
        olderViewers:
          "Gli spettatori più anziani possono mantenere un limite di visualizzazione più breve. La pulizia dell'host utilizza queste impostazioni; gli accoppiamenti esistenti vengono conservati.",
        never: "Mai",
        minutes: "{{count}} minuti",
        hours_one: "{{count}} ora",
        hours_other: "{{count}} ore",
        disconnected:
          "Connettiti a {{computerName}} per modificare i limiti di tempo dell'anteprima.",
        loading: "Caricamento dei limiti di tempo dell'anteprima…",
        saving: "Salvataggio dei limiti di tempo dell'anteprima…",
        updateRequired:
          "Aggiorna Amble il {{computerName}} per modificare i limiti di tempo dell'anteprima.",
        ownerRequired:
          "Solo le persone con accesso completo a {{computerName}} possono modificare i limiti di tempo dell'anteprima.",
        saveFailed:
          "Impossibile salvare i limiti di tempo dell'anteprima. Controlla la connessione del computer e riprova. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    diagnostics: {
      title: "Diagnostica",
      testAudio: "Prova l'audio",
      playTest: "Gioca alla prova",
      playing: "Giocando...",
      playbackFailed: "Riproduzione non riuscita: {{message}}",
      app: {
        title: "Diagnostica dell'app",
        rowTitle: "Diagnostica dell'app",
        rowHint:
          "Raccogli i dettagli di connessione, demone, provider, desktop e registro",
        run: "Esegui",
        running: "Esecuzione della diagnostica...",
        copyLabel: "diagnostico",
        copyAccessibility: "Copia diagnostica",
        copyFailed: "Impossibile copiare la diagnostica",
        refreshAccessibility: "Aggiorna la diagnostica",
        refreshingAccessibility: "Aggiornamento della diagnostica",
        progress: {
          client: "Cliente",
          desktop: "Desktop",
        },
      },
      errorHistory: {
        quickUnresolvedCount: "Irrisolto ({{count}})",
        quickAllCount: "Tutti i problemi ({{count}})",
        title: "Cronologia degli errori",
        rowTitle: "Cronologia degli errori per dispositivo",
        rowHint:
          "Errori derivanti da abbinamento, build, anteprime, autorizzazioni e dall'app stessa",
        emptyHint:
          "Nessun guasto ancora registrato. I problemi appaiono qui con il loro tempo e codice.",
        open: "Visualizzazione",
        summary: "{{count}} registrati su {{devices}} dispositivi",
        latest: "Più recente: {{code}} alle {{time}}",
        deviceHint: "{{device}} · {{kind}} · {{count}} voci",
        entryMeta: "{{severity}} · {{state}} · {{time}}",
        copied: "Dettagli dell'errore copiati",
        copiedAll: "Cronologia degli errori copiata",
        copyFailed: "Impossibile copiare la cronologia degli errori",
        copyAll: "Copia oscurata",
        clearDeviceLabel: "Chiara",
        clearDevice: "Cancella cronologia errori per {{device}}",
        clearAll: "Cancella la cronologia degli errori",
        filterAll: "Tutti",
        filterDevice: "Dispositivo",
        filterCode: "Codice",
        filterResolution: "Stato",
        filterDate: "Data",
        severity: {
          info: "Info",
          warning: "Avviso",
          error: "Errore",
          fatal: "Fatale",
        },
        resolution: {
          all: "Tutti",
          open: "Apri",
          retrying: "Nuovo tentativo",
          resolved: "Risolti",
          dismissed: "Licenziato",
          superseded: "Sostituito",
        },
        range: {
          all: "In qualsiasi momento",
          "24h": "Ultime 24 ore",
          "7d": "Ultimi 7 giorni",
          "30d": "Ultimi 30 giorni",
        },
        action: {
          retry: "Riprova",
          regrant: "Riconcedere",
          restart: "Ricomincia",
          copy: "Copia",
          resolve: "Marco ha risolto",
          dismiss: "Chiudi",
          reopen: "Riaprire",
        },
        followUpRetry: "Riprovare l'azione non riuscita.",
        followUpRegrant:
          "Concedi nuovamente l'accesso in Dispositivi e accesso.",
        followUpRestart: "Riavvia l'app o il servizio che non è riuscito.",
        recentTitle: "Problemi recenti",
        recentSubtitle:
          "Visualizza e risolvi i problemi di connessione e accesso.",
        quickAll: "Tutti i problemi",
        quickUnresolved: "Irrisolto",
        localSource:
          "Registrato su questo dispositivo. Amble non raccoglie registri da altri computer.",
        scopedSource:
          "Vengono visualizzati solo i problemi delle tue app condivise.",
        whatToDoNext: "Cosa fare dopo",
        technicalDetails: "Dettagli tecnici",
        techCode: "Codice",
        techLocalTime: "Ora locale",
        techReview: "Rivedi questi dettagli prima di condividerli.",
        copyDetails: "Copia i dettagli oscurati",
        filtersToggle: "Filtri",
        showAll: "Mostra tutti i {{count}} problemi",
        occurrences: "{{count}} occorrenze salvate",
        historyTitle: "Storia degli eventi",
        historyHint:
          "Occorrenze salvate, prima la più recente. I record più vecchi potrebbero non essere più conservati.",
        moreOccurrences: "Mostra più occorrenze",
        techSession: "Sessione",
        techTransport: "Connessione",
        howRetry: "Come riprovare",
        howRegrant: "Come riconnettersi",
        howRestart: "Come ripartire",
      },
    },
    about: {
      title: "Di",
      appVersion: "Versione dell'app",
      whatsNewHint: "Note sulla versione per ogni versione",
      thisDevice: "Questo dispositivo",
      connectedHosts: "Host connessi",
      offline: "Non in linea",
      versionDiffers: "La versione è diversa da questo dispositivo",
      releaseChannel: {
        label: "Canale di rilascio",
        description:
          "Passa alla versione beta per ricevere gli aggiornamenti prima e contribuire a modellarli",
        stable: "Stabile",
        beta: "Beta",
      },
      autoUpdate: {
        label: "Aggiornamenti automatici",
        options: {
          automatic: "auto",
          notify: "Avvisa",
          off: "Disattivato",
        },
        descriptions: {
          automatic: "Controlla e scarica gli aggiornamenti in background",
          notify:
            "Controlla gli aggiornamenti, ma scaricali solo quando lo desideri",
          off: "Non controllare mai automaticamente. Controlla solo quando fai clic su Controlla",
        },
      },
      updates: {
        label: "Aggiornamenti dell'app",
        readyToInstall: "Pronto per l'installazione: {{version}}",
        downloadTitle: "Scarica l'aggiornamento del desktop",
        downloadMessage:
          "Questo scarica e installa l'aggiornamento Amble su questo computer",
        downloadConfirm: "Scarica e installa",
        download: "Scaricamento",
        downloadTo: "Scarica {{version}}",
        downloading: "Download in corso...",
        installTitle: "Installa l'aggiornamento del desktop",
        installMessage: "Questo aggiorna Amble su questo computer",
        installConfirm: "Installa l'aggiornamento",
        update: "Aggiorna",
        updateTo: "Aggiorna a {{version}}",
        installing: "Installazione...",
        check: "Controllo",
        checking: "Controllo...",
        alertTitle: "Errore",
        alertMessage:
          "Impossibile aprire la finestra di dialogo di conferma dell'aggiornamento.",
        automaticDownload: "Scarica gli aggiornamenti automaticamente",
        automaticDownloadDescription:
          "Scarica gli aggiornamenti in background e applicali al riavvio Amble",
      },
    },
    appearance: {
      theme: {
        title: "Tema",
        accessibilityLabel: "Tema: {{value}}",
        options: {
          light: "Chiaro",
          dark: "Scuro",
          zinc: "Zinco",
          midnight: "Mezzanotte",
          claude: "Claude",
          ghostty: "Fantasma",
          pureBlack: "Nero puro",
          auto: "Sistema",
          forest: "Foresta",
          teal: "Verde acqua",
          plum: "Prugna",
          rose: "Rosa",
        },
      },
      detailLevel: {
        title: "Livello di dettaglio",
      },
      chatOutline: {
        title: "Navigazione nella chat",
        description:
          "Visualizza in anteprima le tue richieste e passa ai messaggi precedenti",
      },
      sidebar: {
        view: {
          title: "Vista della barra laterale",
          label: "Visualizzazione",
          default: "Visualizzazione predefinita",
          unavailable:
            "La vista selezionata non è disponibile o è disabilitata. Visualizzazione della vista predefinita.",
        },
        header: {
          title: "Intestazione",
          description:
            "Scegli quali elementi visualizzare nella parte superiore della barra laterale e in quale ordine",
        },
        footer: {
          title: "Piè di pagina",
          description:
            "Scegli quali righe visualizzare nella parte inferiore della barra laterale e in quale ordine. Aggiungi progetto e la riga dell'icona verrà sempre visualizzata",
        },
        moveUp: "Sposta su",
        moveDown: "Sposta giù",
        description:
          "Personalizza la barra laterale su questo dispositivo. Utilizza gli interruttori per mostrare o nascondere gli elementi di navigazione e le frecce per modificarne l'ordine.",
      },
      fonts: {
        title: "Caratteri",
        systemDefault: "Predefinito del sistema",
        interfaceFont: "Carattere dell'interfaccia",
        interfaceFontHint:
          "Utilizzato nell'app. Lasciare vuoto per impostazione predefinita del sistema",
        interfaceFontAccessibility: "Famiglia di caratteri dell'interfaccia",
        interfaceSize: "Dimensioni dell'interfaccia",
        interfaceSizeHint:
          "Utilizzato per la navigazione, i controlli e le etichette",
        interfaceSizeAccessibility: "Dimensione del carattere dell'interfaccia",
        contentSize: "Dimensione del contenuto",
        contentSizeHint: "Utilizzato per il testo della chat e reso Markdown",
        contentSizeAccessibility: "Dimensione del carattere del contenuto",
        codeFont: "Carattere del codice",
        codeFontHint:
          "Utilizzato nel codice, nelle differenze e nell'output del terminale. Lasciare vuoto per impostazione predefinita del sistema",
        codeFontAccessibility: "Famiglia di caratteri del codice",
        codeSize: "Dimensione del codice",
        codeSizeHint:
          "Utilizzato per codice, differenze e output del terminale",
        codeSizeAccessibility: "Dimensione del carattere del codice",
        searchPlaceholder: "Cerca caratteri",
        useCustomFont: "Usa",
        searchSizePlaceholder: "Cerca dimensioni",
      },
      layout: {
        title: "Disposizione",
        contentWidth: "Larghezza del contenuto",
        contentWidthHint:
          "Ampiezza della chat, del compositore e delle anteprime Markdown.",
        contentWidthDefault: "predefinito",
        contentWidthWide: "Largo",
        contentWidthFull: "Pieno",
        contentWidthCustom: "Larghezza personalizzata · {{width}} px",
        pillsPosition: "Posizione delle pillole",
        pillsPositionHint:
          "Dove si trovano attività, agenti secondari e modifiche: sopra il compositore o sopra la chat",
        pillsPositionBottom: "Sopra il compositore",
        pillsPositionTop: "Inizio chat",
        contentWidthAccessibility: "Larghezza del contenuto in pixel",
        reset: "Reimposta",
        resetAccessibility:
          "Ripristina la larghezza del contenuto sui valori predefiniti",
        contentWidthError:
          "Immettere una larghezza del contenuto numerico compresa tra {{min}} e {{max}} pixel.",
      },
      syntax: {
        title: "Sintassi",
        highlightTheme: "Evidenzia il tema",
        highlightThemeHint:
          "Colori per il codice, indipendentemente dal tema dell'app",
        highlightThemeAccessibility: "Tema evidenziato: {{value}}",
        previewAccessibility:
          "Anteprima in tempo reale della tipografia del contenuto, del tema della sintassi e del carattere del codice",
        previewContent: "Contenuto leggibile e anteprima del codice",
      },
      composerIndicator: {
        title: "Indicatore del compositore",
        label: "Tracce",
        options: {
          "context-and-usage": "Contesto e utilizzo",
          context: "Contesto",
          usage: "Utilizzo",
        },
        descriptions: {
          "context-and-usage":
            "Anello: contesto utilizzato. Numero: utilizzo dell'account selezionato.",
          context: "Anello e numero: contesto utilizzato.",
          usage: "Suoneria e numero: utilizzo dell'account selezionato.",
        },
      },
      terminal: {
        title: "Terminale",
        scope: "Aspetto su questo dispositivo.",
        followCodeFont: "Segui il carattere del codice",
        followCodeSize: "Segui la dimensione del codice",
        inherit:
          "Lascia un campo vuoto per seguire il tema o il carattere del codice. Dimensione carattere: {{minFontSize}}–{{maxFontSize}}. Colori: #RGB o #RRGGBB.",
        colors: "Colori terminali",
        save: "Salva l'aspetto del terminale",
        reset: "Ripristina l'aspetto del terminale",
        importTitle: "Importa l'aspetto di Ghostty",
        chooseFile: "Scegli il file di configurazione",
        pasteOnDevice:
          "Incolla il testo di configurazione qui sotto per importarlo su questo dispositivo.",
        configText: "Testo di configurazione fantasma",
        review: "Esamina l'importazione",
        changes: "Modifiche da applicare",
        noChanges: "Nessuna impostazione di aspetto supportata trovata.",
        unsupported:
          "Riga {{line}}: {{key}} non è supportata e verrà ignorata.",
        applyImport: "Applicare l'aspetto rivisto",
        preview: "Anteprima dell'aspetto del terminale",
        invalidField:
          "Utilizza il nome di una famiglia di caratteri, una dimensione da {{minFontSize}} a {{maxFontSize}} o un colore esadecimale.",
        errors: {
          invalidValue:
            "Riga {{line}}: valore di aspetto non valido. Risolvilo prima dell'applicazione.",
          invalidLine: "Riga {{line}}: chiave prevista = valore.",
          tooLarge:
            "Il testo di configurazione deve essere di 64 KiB o inferiore.",
        },
        status: {
          saved: "Aspetto del terminale salvato.",
          saveFailed:
            "Impossibile salvare l'aspetto del terminale. Le tue modifiche vengono mantenute; riprova.",
          reviewChanged:
            "Il testo di configurazione è stato modificato. Rivedilo di nuovo prima di fare domanda.",
          invalidFields:
            "Correggi i campi di aspetto contrassegnati prima di salvare.",
          fileFailed:
            "Impossibile leggere il file selezionato. Sceglilo di nuovo o incolla il testo.",
          tooLarge:
            "Il testo di configurazione deve essere di 64 KiB o inferiore.",
        },
        fields: {
          fontFamily: "Carattere del terminale",
          fontSize: "Dimensione del carattere del terminale",
          background: "In background",
          foreground: "Testo",
          cursor: "Cursore",
          cursorAccent: "Testo del cursore",
          selectionBackground: "Sfondo di selezione",
          selectionForeground: "Testo di selezione",
          black: "ANSI 0 - Nero",
          red: "ANSI 1 - Rosso",
          green: "ANSI 2 - Verde",
          yellow: "ANSI 3 - Giallo",
          blue: "ANSI 4 - Blu",
          magenta: "ANSI 5-Magenta",
          cyan: "ANSI 6 - Ciano",
          white: "ANSI 7 - Bianco",
          brightBlack: "ANSI 8 - Nero brillante",
          brightRed: "ANSI 9 - Rosso brillante",
          brightGreen: "ANSI 10 - Verde brillante",
          brightYellow: "ANSI 11 - Giallo brillante",
          brightBlue: "ANSI 12 - Blu brillante",
          brightMagenta: "ANSI 13 - Magenta brillante",
          brightCyan: "ANSI 14 - Ciano brillante",
          brightWhite: "ANSI 15 - Bianco brillante",
        },
      },
    },
    shortcuts: {
      dialogTitle: "Scorciatoie",
      searchPlaceholder: "Cerca scorciatoie",
      unavailableOnMobile:
        "Le scorciatoie da tastiera sono disponibili solo su desktop",
      capturePrompt: "Premi la scorciatoia...",
      captureIndexPrompt: "Termina con un numero da 1 a 9.",
      unassigned: "Non impostata",
      actions: {
        menu: "Azioni per {{name}}",
        done: "Fatto",
        cancel: "Annulla",
        bind: "Legamento",
        rebind: "Rilegare",
        clear: "Chiara",
        reset: "Ripristina le impostazioni predefinite",
        resetAll: "Reimposta tutto",
        clearSearch: "Cancella ricerca",
      },
      sections: {
        general: "Generale",
        workspaces: "Progetti e spazi di lavoro",
        tabsPanes: "Schede e riquadri",
        layout: "Disposizione",
        agentInput: "Ingresso dell'agente",
        remoteDesktop: "Desktop remoto",
      },
      help: {
        openProject: "Apri progetto",
        newWorkspace: "Nuovi",
        newWorktree: "Nuovo albero di lavoro",
        archiveWorkspace: "Archiviare l'area di lavoro",
        newTab: "Nuova scheda",
        closeCurrentTab: "Chiudi la scheda corrente",
        jumpToWorkspace: "Vai all'area di lavoro",
        switchRecentWorkspace: "Cambia area di lavoro recente",
        switchRecentWorkspaceReverse: "Cambia area di lavoro recente (inverso)",
        jumpToTab: "Vai alla scheda",
        previousWorkspace: "Area di lavoro precedente",
        nextWorkspace: "Area di lavoro successiva",
        previousTab: "Scheda precedente",
        nextTab: "Scheda successiva",
        splitPaneRight: "Riquadro diviso a destra",
        splitPaneDown: "Riquadro diviso verso il basso",
        focusPaneLeft: "Riquadro di messa a fuoco a sinistra",
        focusPaneRight: "Riquadro di messa a fuoco a destra",
        focusPaneUp: "Riquadro di messa a fuoco in alto",
        focusPaneDown: "Riquadro di messa a fuoco in basso",
        moveTabLeft: "Sposta la scheda a sinistra",
        moveTabRight: "Sposta la scheda a destra",
        moveTabUp: "Sposta la scheda in alto",
        moveTabDown: "Sposta la scheda verso il basso",
        closePane: "Chiudi riquadro",
        newTerminal: "Nuovo terminale",
        searchFiles: "Cerca file",
        toggleCommandCenter: "Attiva/disattiva il centro di comando",
        showKeyboardShortcuts: "Mostra scorciatoie da tastiera",
        toggleLeftSidebar: "Attiva/disattiva la barra laterale sinistra",
        toggleRightSidebar: "Attiva/disattiva la barra laterale di Explorer",
        toggleBothSidebars: "Attiva/disattiva entrambe le barre laterali",
        toggleSettings: "Attiva/disattiva le impostazioni",
        toggleFocusMode: "Attiva/disattiva la modalità di messa a fuoco",
        cycleTheme: "Tema del ciclo",
        focusMessageInput: "Focus sull'input del messaggio",
        toggleModelPicker: "Attiva/disattiva il selettore del modello",
        cycleEffort: "Sforzo del ciclo",
        cycleAgentMode: "Modalità agente del ciclo",
        toggleVoiceMode: "Attiva/disattiva la modalità vocale",
        startStopDictation: "Avvia/interrompe la dettatura",
        interruptAgent: "Agente di interruzione",
        sendMessage: "Invia messaggio",
        queueMessage: "Messaggio in coda",
        muteUnmuteVoiceMode: "Modalità vocale disattiva/attiva",
        switchProject: "Cambia progetto",
        closeRemoteDesktop: "Chiudi Desktop remoto",
        exitRemoteDesktopFullscreen: "Esci dallo schermo intero",
      },
      helpNotes: {
        showKeyboardShortcuts:
          "Disponibile quando lo stato attivo non è in un campo di testo o in un terminale.",
        closeRemoteDesktop:
          "Disconnette la sessione di desktop remoto focalizzata.",
        exitRemoteDesktopFullscreen:
          "Lascia connessa la sessione del desktop remoto.",
      },
    },
    integrations: {
      title: "Integrazioni",
      docs: {
        cli: "CLI documenti",
        openCli: "Apri la documentazione CLI.",
      },
      commandLine: {
        title: "Riga di comando",
        description: "Controlla e script agenti dal tuo terminale",
        accessibilityLabel: "Installare Amble CLI",
      },
      beta: "Beta",
      slack: {
        description: "Leggi le Slack discussioni a cui ti colleghi",
      },
      teams: {
        description: "Leggi i thread di Microsoft Teams a cui ti colleghi",
      },
      discord: {
        description:
          "Leggi Discord messaggi del server e discussioni nelle vicinanze da un collegamento",
        tokenLabel: "Bot gettone",
        tokenHint:
          "Crea un bot Discord, abilita l'intento Contenuto messaggio e installalo con Visualizza canale e Leggi cronologia messaggi. Incolla il suo token bot. Il salvataggio memorizza il token; l'accesso viene controllato durante la lettura di un collegamento.",
      },
      linear: {
        description:
          "Consenti agli agenti di leggere un problema Linear collegato e i relativi commenti. Separato dalla connessione Attività.",
        tokenLabel: "Chiave personale API.",
        tokenHint:
          "Crea una chiave personale API in Linear Impostazioni → Sicurezza e accesso con autorizzazione di lettura per i team di cui hai bisogno. Il salvataggio memorizza la chiave; l'accesso viene controllato durante la lettura di un collegamento.",
      },
      github: {
        description:
          "Leggi le discussioni sul problema GitHub e sulle richieste pull dai link che condividi.",
        tokenLabel: "Token di accesso personale",
        tokenHint:
          "Utilizza un token a grana fine per i repository di cui hai bisogno, con Issues e Pull request impostate su sola lettura. Potrebbe essere necessaria l'approvazione dell'organizzazione. Questa connessione è separata dall'accesso GitHub CLI.",
      },
      notion: {
        description:
          "Leggi i brief del progetto Notion e le pagine di riferimento dai link che condividi.",
        tokenLabel: "Token di connessione interna",
        tokenHint:
          "Crea una connessione Notion interna con Leggi contenuto abilitato, quindi aggiungila a ciascuna pagina tramite il menu Connessioni della pagina. Incolla qui il suo token; sono leggibili solo le pagine condivise.",
      },
      connection: {
        setupGuide: "Guida all'installazione",
        openSetupGuide: "Apri la guida alla configurazione {{provider}}.",
        tokenLabel: "Token di accesso",
        tokenPlaceholder: "Incolla il tuo token di accesso",
        showToken: "Mostra gettone",
        hideToken: "Nascondi gettone",
        tokenHint:
          "Incolla un token che l'host può utilizzare per leggere i messaggi.",
        save: "Salva",
        saving: "Risparmio...",
        saveFailed: "Impossibile salvare il token.",
        updateHost: "Aggiorna l'host per gestire le integrazioni.",
        saved: "Credenziali salvate",
        connected: "Connesso",
        notConnected: "Non connesso",
        connect: "Collegare",
        replace: "Sostituisci gettone",
        disconnect: "Disconnetti",
        removeFailed: "Impossibile disconnettersi.",
      },
      talkToAmble: "Parla con Amble",
      connectedServices: "Servizi connessi",
      workInProgress: "Lavori in corso",
    },
    permissions: {
      title: "Autorizzazioni",
      microphone: "Microfono",
      refresh: "Aggiorna",
      refreshing: "Rinfrescante...",
      refreshAccessibility: "Aggiorna le autorizzazioni del desktop",
      actions: {
        granted: "Concesso",
        request: "Richiesta",
        requesting: "Richiesta...",
      },
    },
    host: {
      password: {
        guidance:
          "Rimuovi questo host e aggiungilo di nuovo con la password richiesta da questo demone.",
      },
      appearance: {
        title: "Aspetto",
        name: {
          label: "Nome",
        },
        icon: {
          label: "Icona",
          accessibilityLabel: "Icona, {{value}}",
          auto: "auto",
          autoDetected: "Automatico ({{icon}})",
          options: {
            server: "Server",
            laptop: "Computer portatile",
            desktop: "Desktop",
            mini: "Mini",
            workstation: "Stazione di lavoro",
            cloud: "Nuvola",
            container: "Contenitore",
            board: "PC a scheda singola",
            terminal: "Terminale",
            automatic: "Automatico (sistema operativo)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            monitor: "Desktop",
          },
          autoSystem: "Auto (corrisponde al sistema di questo computer)",
          upload: "Carica il tuo...",
          uploadHint: "Un file .ico, fino a 1 MB",
          replace: "Sostituisci immagine…",
          remove: "Rimuovi l'immagine",
          uploaded: "Icona caricata",
          uploading: "Caricamento…",
          errors: {
            HOST_ICON_INVALID:
              "Scegli un file .ico valido. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE:
              "Scegli un file .ico più piccolo di 1 MB. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "Impossibile caricare l'icona. Riprova. (HOST_ICON_UPLOAD_FAILED)",
          },
        },
        color: {
          label: "Colore",
          accessibilityLabel: "Colore, {{value}}",
          options: {
            none: "predefinito",
            violet: "Viola",
            sky: "Cielo",
            emerald: "Smeraldo",
            orange: "Arancia",
            pink: "Rosa",
            indigo: "Indaco",
            teal: "Verde acqua",
            red: "Rosso",
            amber: "Ambra",
            blue: "Blu",
          },
        },
        badge: {
          label: "Distintivo della barra laterale",
          accessibilityLabel: "Badge della barra laterale, {{value}}",
          options: {
            name: "Nome",
            icon: "Solo icona",
            hidden: "Nascosto",
          },
        },
        preview: {
          workspaceName: "il mio spazio di lavoro",
          hidden: "Nascosto: nessun badge nella barra laterale.",
          rowOff:
            "Le etichette dei computer sono disattivate per le righe della barra laterale.",
          singleHost:
            "Viene visualizzato quando la barra laterale ha un secondo computer.",
          label: "Anteprima",
        },
      },
      notFound: "Host non trovato",
      badges: {
        relay: "Relè",
        local: "Locale",
        remoteSsh: "Remoto SSH",
      },
      connectionKinds: {
        local: "Locale",
        relay: "Relè",
        tailscale: "Tailscale",
        ssh: "SSH",
        direct: "Diretto",
        routed: "Via",
      },
      connections: {
        title: "Connessioni",
        removeTitle: "Rimuovere la connessione",
        removeMessage:
          "Rimuovere {{name}}? Questa operazione non può essere annullata.",
        removeAction: "Rimuovi",
        removeErrorTitle: "Errore",
        removeErrorMessage: "Impossibile rimuovere la connessione",
        timeout: "Tempo scaduto",
        actions: "{{name}} azioni",
      },
      pairDevices: {
        rowTitle: "Associa un dispositivo",
        title: "Associa i dispositivi",
        rowHint:
          "Scansiona un codice QR o copia un collegamento per connettere il tuo telefono a questo host",
      },
      skills: {
        sectionTitle: "Skill",
        title: "Amble competenze",
        description:
          "Installa la guida in bundle, il plug-in e le competenze di orchestrazione",
        docs: "Skill",
        openDocs: "Documentazione aperta sulle competenze",
        unavailable:
          "Connettiti a questo host per gestire le capacità di orchestrazione",
        unsupported:
          "Aggiorna questo host per gestire le capacità di orchestrazione",
        statusFailed:
          "Impossibile controllare lo stato delle competenze di orchestrazione.",
        updateFailed: "Impossibile aggiornare le competenze di orchestrazione.",
        uninstallFailed:
          "Impossibile disinstallare le competenze di orchestrazione.",
        saveSelectionFailed:
          "Impossibile salvare la selezione delle competenze di orchestrazione.",
        updateAvailable: "Aggiornamento disponibile",
        updateTitle: "Aggiornare le competenze Amble?",
        uninstallTitle: "Disinstallare le competenze Amble?",
        uninstallMessage:
          "Rimuove tutte le Amble capacità di orchestrazione da ~/.agents, ~/.claude, ~/.codex su questo host.",
        choose: "Scegli le abilità",
        chooseAll: "Tutte le abilità",
        chooseAllHint:
          "Mantieni installate tutte le abilità in bundle, comprese quelle aggiunte in seguito.",
        chooseList: "Bunabilità acquisite",
        chooseEmpty: "Questo host non raggruppa competenze.",
        removeTitle: "Rimuovere le abilità deselezionate?",
        removeMessage:
          "{{skills}} verrà eliminato da ~/.agents, ~/.claude, ~/.codex e ~/.gemini/config su questo host. Anche tutto ciò che hai aggiunto all'interno di quelle cartelle delle competenze viene eliminato.",
        saveFailed: "Impossibile salvare la selezione delle abilità.",
        actions: {
          update: "Aggiorna",
          working: "Lavorando...",
          remove: "Rimuovi",
          uninstall: "Disinstallare",
          save: "Salva",
          saving: "Risparmio...",
          cancel: "Annulla",
          install: "Installa",
          installing: "Installazione...",
          installed: "Installato",
        },
        operations: {
          add: "Aggiungi abilità",
          update: "Aggiorna abilità",
          delete: "Elimina abilità",
        },
        catalog: {
          title: "Skill",
          scope:
            "Competenze installate e raggruppate su {{computer}}. Le cartelle delle competenze di progetto sono esterne a questa visualizzazione a livello di computer.",
          scopeProjects:
            "Competenze su {{computer}} e nei suoi progetti registrati. Le competenze di progetto si applicano agli agenti che lavorano in quel progetto.",
          projectLabel: "Progetto: {{project}}",
          computerLabel: "Computer: {{computer}}",
          unsupported:
            "Aggiorna questo computer per sfogliare e modificare le competenze.",
          offline:
            "Connettiti a questo computer per visualizzarne le competenze.",
          offlineDraft:
            "Questo computer è offline. La bozza delle tue abilità non salvate verrà restituita quando si riconnetterà.",
          ownerOnly:
            "Solo le persone con accesso completo possono esplorare le sue competenze a livello di host.",
          search: "Cerca skill",
          refresh: "Aggiorna",
          clearSearch: "Cancella ricerca di abilità",
          allProviders: "Tutti gli agenti",
          providerFilter: "Filtra le competenze per agente: {{provider}}",
          resultCount: "{{shown}} di {{total}} competenze",
          resetFilters: "Cancella filtri",
          noResults: "Nessuna competenza corrisponde a questi filtri.",
          loading: "Caricamento abilità…",
          loadFailed: "Impossibile caricare le competenze da questo computer.",
          missing:
            "Questa competenza non è più disponibile su questo computer. Aggiorna l'elenco.",
          empty: "Nessuna competenza corrispondente su questo computer.",
          choose: "Scegli un'abilità per leggerne le istruzioni.",
          bundled: "Amble in bundle",
          userOwned: "Di proprietà dell'utente",
          projectOwned: "Progetto di proprietà",
          installed: "Installato",
          available: "Disponibile",
          detailMeta: "{{source}} · {{providers}}",
          instructions: "Istruzioni di abilità",
          files: "File correlati: {{files}}",
          none: "Nessuna",
          readOnlyAccess:
            "La tua connessione può leggere le abilità ma non può cambiarle.",
          managedHint:
            "Bunle istruzioni eseguite sono gestite da Amble. Rimuovi questa competenza dagli agenti o modifica la tua copia della competenza.",
          edit: "Modifica istruzioni",
          reload: "Ricarica più recente",
          unsavedDraft:
            "Salva o annulla la bozza prima di scegliere un'altra abilità.",
          saveFailed:
            "Impossibile salvare le istruzioni sulle abilità. La tua bozza è ancora qui.",
          conflict:
            "Questa abilità è cambiata sul computer. La tua bozza è ancora qui; Ricarica l'ultimo lo scarta e apre la versione corrente.",
          removeConflict:
            "Questa abilità è cambiata sul computer. Aggiornarlo prima di rimuoverlo.",
          removeTitle: "Rimuovere {{name}}?",
          removeManagedEffect:
            "Rimuovi {{name}} dalle cartelle delle competenze dell'agente gestito da Amble su {{computer}}. La copia del catalogo in bundle rimane. L'host confermerà ogni cartella che vorrebbe eliminare.",
          removeUserEffect:
            "Rimuovi SKILL.md di {{name}} su {{computer}}. I file associati rimangono nella cartella delle competenze.",
          removeProjectEffect:
            "Rimuovi SKILL.md di {{name}} dal progetto {{project}} su {{computer}}. I file associati rimangono nella cartella delle competenze.",
          removeFailed: "Impossibile rimuovere l'abilità. Aggiorna e riprova.",
        },
        updateFallback: "Sincronizza le competenze in bundle con questo host.",
      },
      tools: {
        instructionsTitle: "Istruzioni",
        toolsTitle: "Strumenti dell'agente",
        pluginNote:
          "Anche gli strumenti aggiunti dai plugin seguono Abilita strumenti",
        updateHostForGroups:
          "Aggiorna questo host per configurare singoli gruppi di strumenti",
        groups: {
          orchestration: {
            title: "Orchestrazione",
            hint: "Gestisci spazi di lavoro, agenti, terminali e script",
          },
          schedules: {
            title: "Orari",
            hint: "Crea e gestisci pianificazioni e heartbeat",
          },
          changeRequests: {
            title: "PR guardando",
            hint: "Guarda le richieste pull e unisci le richieste per gli aggiornamenti",
          },
          browser: {
            title: "Navigatore",
            hint: "Controlla le Amble schede del browser, incluso lo stato di accesso. Abilita solo per gli agenti di cui ti fidi.",
          },
        },
      },
      orchestration: {
        title: "Orchestrazione",
        unavailable: "Connettiti a questo host per gestire l'orchestrazione",
        enableTools: {
          title: "Abilita gli strumenti Amble.",
          hint: "Gli agenti saranno in grado di gestire alberi di lavoro, agenti e pianificazioni",
          accessibilityLabel: "Iniettare Amble strumenti",
          updateFailed: "Impossibile aggiornare gli strumenti.",
        },
        systemPrompt: {
          title: "Richiesta di sistema",
          hint: "Aggiunge un prompt di sistema a tutti gli agenti",
          sheetTitle: "Aggiungi il prompt del sistema",
          accessibilityLabel: "Aggiungi il prompt del sistema",
          placeholder: "Mantieni sempre le risposte concise.",
          edit: "Modifica",
          reset: "Reimposta",
          save: "Salva",
          saving: "Risparmio...",
        },
      },
      agents: {
        unavailable: "Connettiti a questo host per gestire gli agenti",
        resumeOnStartup: {
          title: "Riprendi gli agenti dopo il riavvio",
          info: "Riapri gli agenti che erano in funzione quando l'host si è interrotto e invia la richiesta di ripresa. Si applica dopo riavvii e arresti anomali regolari.",
          hint: "Continuare automaticamente il lavoro interrotto.",
          prompt: "Riprendi la richiesta",
          edit: "Modifica",
          editAccessibilityLabel: "Modifica richiesta",
        },
        idleRuntimeCleanup: {
          title: "Rilascia gli agenti inattivi",
          hint: "Libera memoria dopo un'ora di inattività.",
          info: "Interrompe il processo dell'agente mantenendone la conversazione. Invia un messaggio per riprendere.\n\nIl lavoro attivo, le notifiche in sospeso e i controlli di sicurezza del fornitore impediscono la pulizia.",
        },
      },
      workspaces: {
        unavailable: "Connettiti a questo host per gestire gli spazi di lavoro",
      },
      terminalProfiles: {
        unavailable:
          "Connettiti a questo host per gestire i profili del terminale",
        sectionTitle: "Profili terminali",
        editProfile: "Modifica profilo",
        addProfileTitle: "Aggiungi profilo terminale",
        editProfileTitle: "Modifica profilo terminale",
        namePlaceholder: "ClaudeCod",
        commandPlaceholder: "claude",
        argsPlaceholder: "--pericolosamente-salta-permessi",
        nameLabel: "Nome",
        commandLabel: "Comando",
        argsLabel: "Argomenti",
        nameRequired: "Il nome è obbligatorio",
        commandRequired: "È necessario il comando",
        argsHint: "Space-argomenti separati passati al comando",
        saving: "Risparmio...",
        remove: "Rimuovi",
        removeConfirmTitle: "Rimuovere il profilo?",
        removeConfirmMessage: 'Rimuovere "{{name}}"?',
        moveUp: "Sposta su",
        moveDown: "Sposta giù",
        save: "Salva",
        emptyState:
          "Nessun profilo ancora. Aggiungine uno per avviare i terminali con un comando specifico.",
      },
      agentProfiles: {
        sectionTitle: "Profili degli agenti",
        sectionDescription:
          "Salva le impostazioni dell'agente che puoi selezionare rapidamente e che gli agenti possono utilizzare per delegare il lavoro",
        unavailable:
          "Connettiti a questo host per gestire i profili degli agenti",
        unsupported:
          "Questo host esegue un demone che non supporta ancora i profili agente",
        emptyState:
          "Nessun profilo ancora. Aggiungine uno per avviare gli agenti da un provider e modello salvati.",
        addProfileTitle: "Aggiungi il profilo dell'agente",
        newProfile: "Nuovo profilo",
        editProfile: "Modifica profilo",
        editProfileTitle: "Modifica il profilo dell'agente",
        nameLabel: "Nome",
        namePlaceholder: "Lavoro sull'interfaccia utente",
        iconLabel: "Icona",
        noIcon: "Nessuna",
        providerLabel: "Provider",
        providerPlaceholder: "Seleziona un fornitore",
        noProviders: "Nessun provider disponibile su questo host",
        modelLabel: "Modello",
        noModels: "Questo fornitore non ha modelli tra cui scegliere",
        modeLabel: "Modalità",
        noModes: "Questo fornitore non ha modalità tra cui scegliere",
        thinkingLabel: "Pensiero",
        noThinkingOptions: "Questo modello non ha livelli di pensiero",
        featuresLabel: "Caratteristiche",
        featureCount: "{{count}} caratteristiche",
        featureCountOne: "{{count}} funzione",
        systemPromptLabel: "Richiesta di sistema",
        systemPromptPlaceholder:
          "Concentrati su layout, accessibilità e token di progettazione.",
        systemPromptHint: "Si applica solo ai nuovi agenti",
        notesLabel: "Quando usarlo",
        notesPlaceholder:
          "Utilizzare per il lavoro sull'interfaccia utente: componenti, layout e token di progettazione.",
        notesHint: "Indica agli agenti quando scegliere questo profilo",
        save: "Salva",
        saving: "Risparmio...",
        remove: "Rimuovi",
        removeConfirmTitle: "Rimuovere il profilo?",
        removeConfirmMessage: 'Rimuovere "{{name}}"?',
        moveUp: "Sposta su",
        moveDown: "Sposta giù",
        searchPlaceholder: "Cerca profili",
        clearSearch: "Cancella ricerca",
        noSearchMatches: 'Nessun profilo corrisponde a "{{query}}"',
        noRoutingNote: "Nessuna nota",
        duplicate: "Duplica",
        copyName: "{{name}} (copia)",
        moveToTop: "Sposta in alto",
        profileActions: "Azioni per {{name}}",
        reorderProfile: "Riordina {{name}}",
        previousProfile: "Profilo precedente",
        nextProfile: "Profilo successivo",
        chooseModelPlaceholder: "Seleziona un modello",
        searchModelsPlaceholder: "Cerca modelli",
        chooseModelSubtitle: "Seleziona un modello",
        customizeSettings: "Personalizza le impostazioni",
        addRoutingNoteShort: "Aggiungi una nota",
        providerOptionsLabel: "{{provider}} opzioni",
        discardTitle: "Eliminare le modifiche?",
        discardMessage: "Hai modifiche non salvate a questo profilo.",
        discardConfirm: "Scarta",
        columns: {
          profile: "Profilo",
          runtime: "Modello e durata",
          whenToUse: "Quando usarlo",
        },
      },
      daemon: {
        runtimeTitle: "Tempo di esecuzione dell'agente",
        rename: {
          editLabel: "Modifica etichetta",
          title: "Rinomina ospite",
          placeholder: "Il mio ospite",
          submit: "Rinomina",
          unsupported:
            "La versione Amble di questo computer non può rinominarlo sulla rete. Aggiorna Amble su quel computer, quindi riprova.",
          offlineNote:
            "Rinominato qui. Questo computer è offline, quindi il suo nome sulla rete non è stato modificato.",
        },
        restart: {
          title: "Riavvia il demone",
          hint: "Riavvia il processo del demone. L'app si ricollegherà automaticamente",
          confirm: "Ricomincia",
          confirmTitle: "Riavvia {{name}}",
          confirmMessage:
            "Questo riavvierà il demone. Gli agenti che lo utilizzano continueranno a funzionare; l'app si ricollegherà automaticamente.",
          restarting: "Riavvio...",
          unableToReconnectTitle: "Impossibile riconnettersi",
          unableToReconnectMessage:
            "{{name}} non è tornato online. Verifica che sia stato riavviato.",
          unavailableTitle: "Ospite non disponibile",
          unavailableMessage:
            "Questo host non è connesso. Attendi che torni online prima di riavviare.",
          offlineTitle: "Ospita offline",
          offlineMessage:
            "Questo host è offline. Amble si riconnette automaticamente: attendi che sia di nuovo online prima di riavviare.",
          requestFailedTitle: "Errore",
          requestFailedMessage:
            "Impossibile inviare la richiesta di riavvio. Amble si riconnette automaticamente: riprova quando l'host risulta online.",
          closeTerminals: "Riavviare e chiudere i terminali",
          closeTerminalsHint:
            "Riavvia e chiudi anche tutti i terminali in esecuzione su questo host.",
          closeTerminalsConfirmMessage:
            "Questo riavvierà il demone e chiuderà tutti i terminali su di esso, terminando i programmi in esecuzione al suo interno. L'app si ricollegherà automaticamente.",
          dialogFailedMessage:
            "Impossibile aprire la finestra di dialogo di conferma del riavvio.",
        },
        update: {
          desktopManagedHint:
            "Questo demone è gestito da Amble Desktop. Aggiorna Amble Desktop sull'host.",
          title: "Demone di aggiornamento",
          hint: "Aggiorna il demone all'ultima versione e riavvialo",
          confirm: "Aggiorna",
          confirmTitle: "Aggiorna {{name}}",
          confirmMessage:
            "Questo aggiornerà il demone alla versione più recente e lo riavvierà. Gli agenti in esecuzione verranno brevemente interrotti.",
          updating: "Aggiornamento...",
          phaseStarting: "Preparazione aggiornamento...",
          phaseDownloading: "Download dei pacchetti...",
          phaseInstalling: "Installazione...",
          phaseComplete: "Aggiornamento completato, riavvio...",
          unableToReconnectTitle: "Impossibile riconnettersi",
          unableToReconnectMessage:
            "{{name}} non è tornato online dopo l'aggiornamento. Verificare che il demone sia stato riavviato.",
          unavailableTitle: "Ospite non disponibile",
          unavailableMessage:
            "Questo host non è connesso. Attendi che sia online prima dell'aggiornamento.",
          offlineTitle: "Ospita offline",
          offlineMessage:
            "Questo host è offline. Attendi che torni online prima di aggiornare.",
          requestFailedTitle: "Aggiornamento non riuscito",
          requestFailedMessage: "Impossibile aggiornare il demone: {{error}}",
          dialogFailedMessage:
            "Impossibile aprire la finestra di dialogo di conferma dell'aggiornamento.",
        },
        dangerZone: "Zona pericolosa",
        remove: {
          title: "Rimuovi ospite",
          localTitle: "Rimuovi la connessione all'host locale",
          hint: "Rimuove questo host e le relative connessioni salvate da questo dispositivo",
          localHint:
            "Rimuove localhost da questo dispositivo e arresta il demone integrato",
          localConfirmTitle:
            "Rimuovere la connessione localhost e arrestare il demone?",
          confirmMessage:
            "Rimuovere {{name}}? Ciò eliminerà le sue connessioni salvate.",
          localConfirmMessage:
            "Ciò rimuoverà la connessione all'host locale, disattiverà la gestione del daemon integrata e interromperà il daemon gestito. Gli host remoti rimangono connessi.",
          errorTitle: "Errore",
          errorMessage: "Impossibile rimuovere l'host",
          localErrorMessage:
            "Impossibile rimuovere la connessione all'host locale",
        },
        repair: {
          title: "Riparazione",
          hint: "Amble continua a riprovare da solo. Ripara controlla adesso: ricontrolla gli indirizzi salvati di questo computer e, per i computer associati all'account, aggiorna come raggiungerli.",
          action: "Riparazione",
          repairing: "Riparazione...",
          retryIn: "Riprova tra {{seconds}}s",
          connected: "Connesso tramite {{route}}.",
          connectedLatency: "Connesso tramite {{route}} ({{latency}}).",
          unknownRoute: "l'indirizzo salvato",
          passwordRequired:
            "Questo computer necessita di una password per connettersi.",
          incorrectPassword: "La password salvata non è stata accettata.",
          stillOffline:
            "Ancora offline. Controlla che il computer sia acceso e che Amble sia in esecuzione.",
          error: "Riparazione non riuscita: {{message}}",
        },
      },
      peerConsent: {
        sectionTitle: "Coordinamento tra pari",
        sectionHint:
          "Disattivato per impostazione predefinita. I computer connessi possono coordinare gli agenti con questo host. Potenzialmente pericoloso: i loro agenti possono agire qui senza supervisione, quindi collega solo i computer che controlli.",
        enableTitle: "Consentire il coordinamento tra pari",
        enableHint:
          "Altri computer possono coordinarsi con questo host dopo averli accettati",
        devicesTitle: "Dispositivi",
        devicesEmpty: "Nessun altro computer è ancora connesso a questa app.",
        statusConnected: "Connesso",
        statusPending: "In attesa della tua accettazione",
        connect: "Collegare",
        accept: "Accettare",
        decline: "Rifiuta",
        remove: "Disconnetti",
        warning:
          "Potenzialmente pericoloso: i computer connessi consentono ai reciproci agenti di interagire senza supervisione. I computer Both devono accettare la connessione.",
        requestToastTitle: "{{host}} vuole connettersi",
        acceptedTitle: "Connessione accettata",
        acceptedBody:
          "Accetta la richiesta su {{host}} per completare la connessione.",
        removedTitle: "Connessione rimossa",
        declined: "Richiesta di connessione rifiutata.",
        acceptFailed:
          "La richiesta non è più disponibile. Chiedi all'altro computer di connettersi nuovamente.",
        connectFailed:
          "Impossibile raggiungere {{host}}. Deve essere online per accettare la richiesta.",
        saveFailed:
          "Impossibile aggiornare le impostazioni di coordinamento peer.",
        auditTitle: "Attività tra pari",
        auditRefresh: "Aggiorna",
        auditEmpty: "Nessuna attività tra pari ancora.",
        offline: "Questo computer è offline.",
        failed: "L'host ha rifiutato la richiesta.",
      },
      modelOrchestration: {
        crossHost: {
          statusOnline: "Connesso",
          statusOffline: "Non in linea",
          sectionTitle: "Dispositivi connessi",
          empty:
            "Associa un altro computer per delegare il lavoro su più dispositivi",
          approvalRequired: "Necessita di accesso",
          coordinatorBadge: "coordinatore",
          enable: "Delega a {{host}}",
          noProviders:
            "Connetti un provider su {{host}} per scegliere i modelli",
          offlineHint: "{{host}} non è connesso in questo momento",
          addModel: "Aggiungi il modello di sub-agente",
          removeModel: "Rimuovi il sub-agente {{model}} su {{host}}",
          unavailable:
            "{{model}} non è nel catalogo dei fornitori di {{host}}.",
          workspaceOn: "Spazio di lavoro su {{host}}",
          sectionHint:
            "Delega il lavoro agli agenti sugli altri computer connessi",
        },
        saveError: "Impossibile salvare le impostazioni di orchestrazione",
        crossHostTask: {
          open: "Esegui un'attività",
          openHint: "Avvia un agente su ciascun dispositivo selezionato",
          title: "Corri su tutti i dispositivi",
          run: "Esegui",
          running: "Di partenza...",
          failed: "Non riuscito: {{message}}",
          plannedWork: "Lavoro pianificato",
          workerLimit:
            "Rimuovere i modelli di subagente per rimanere entro il limite di esecuzione",
          resultsTitle: "Risultati",
          resultRefresh: "Aggiorna i risultati",
          resultStatus: "Stato: {{status}}",
          resultChanges: "File modificati",
          resultNoChanges: "Nessuna modifica al file",
          resultOpen: "Apri chat",
          resultOffline: "Host offline: solo stato",
          conflictTitle: "Un altro dispositivo funziona qui",
          conflictRow:
            "{{host}} detiene {{claims}} crediti attivi su questo pronti contro termine e filiale",
          conflictHint:
            "Continuare potrebbe causare modifiche sovrapposte. Amble non si unisce mai automaticamente.",
          conflictConfirm: "Continua comunque",
          problem: {
            "host-not-selected": "dispositivo non selezionato",
            "host-disconnected": "dispositivo non connesso",
            "empty-prompt": "compito vuoto",
            "missing-model": "nessun modello di sub-agente",
            "missing-workspace": "nessuna area di lavoro selezionata",
          },
          taskLabel: "Attività",
          taskPlaceholder: "Descrivi cosa dovrebbero fare i computer",
          workspaceLabel: "Spazio di lavoro",
          chooseWorkspace: "Scegli lo spazio di lavoro",
          noWorkspace: "Nessuna area di lavoro trovata su questo dispositivo",
          noTargets: "Accendi almeno un computer qui sotto.",
          taskRequired: "Descrivi cosa dovrebbero fare i computer",
          targetsUnavailable: "Connetti o approva ogni computer che hai acceso",
          startOnComputers_one: "Inizia su 1 computer",
          startOnComputers_other: "Inizia su {{count}} computer",
          dispatched: "L'agente ha iniziato",
          coordinatorGroupTitle: "Coordinatore",
          computersGroupTitle: "I computer che fanno il lavoro",
          computersGroupHint:
            "Ogni computer che accendi esegue la sua parte con i propri modelli e la propria area di lavoro",
          planningTitle: "Come dividere",
          planningHint:
            "Il coordinatore legge il tuo compito e lo divide tra i computer sottostanti",
          splitOrchestrate: "Piani del coordinatore",
          splitBroadcast: "Stesso compito ovunque",
          broadcastHint:
            "Ogni computer riportato di seguito riceve lo stesso compito",
          planningUnavailable:
            "Abilita l'orchestrazione e scegli un modello di orchestratore per suddividere automaticamente il lavoro",
          planningWorkspace: "Area di lavoro del coordinatore su {{host}}",
          planning: "Pianificazione...",
          plan: "Piano",
          runPlan: "Esegui il piano",
          retryFailed: "Riprovare con gli agenti secondari non completati",
          runComplete: "Esegui completato",
          runCompleteHint: "Avvia un'altra corsa per inviarlo di nuovo",
          newRun: "Inizia un'altra corsa",
          clearPlan: "Piano chiaro",
          orchestratorUnavailable: "Il computer coordinatore non è collegato",
          orchestratorWorkspaceRequired:
            "Scegli uno spazio di lavoro del coordinatore",
          planInvalid:
            "Non è stato possibile utilizzare il piano del coordinatore",
          planUnavailable: "Pianificazione non riuscita: {{message}}",
          orchestratorHostLabel: "Computer coordinatore",
          orchestratorHostHint: "Quale computer collegato pianifica il lavoro",
          mainModelLabel: "Modello del coordinatore",
          chooseMainModel: "Scegli un modello su questo computer",
          mainModelUnavailable:
            "Questo modello non è disponibile sul computer selezionato",
          workerCount_one:
            "{{count}} aiutante su {{computers}} computer · limite {{limit}}",
          workerCount_other:
            "{{count}} helper su {{computers}} computer · limite {{limit}}",
          saveToSettings: "Salva come predefinito",
          workerDropped:
            "Un lavoratore non poteva iniziare; gli altri dispositivi continuano a funzionare.",
        },
        sectionTitle: "Orchestrazione del modello",
        description:
          "Un modello pianifica e consegna parti del lavoro agli altri modelli scelti.",
        loading: "Caricamento delle impostazioni di orchestrazione...",
        enableTitle: "Utilizzare l'orchestrazione del modello",
        enableHint:
          "I delegati dell'orchestratore lavorano sui modelli sub-agente selezionati",
        autoSelectModelsTitle: "Scegli i modelli per attività",
        autoSelectModelsHint:
          "Può utilizzare un po' più dell'utilizzo dell'agente di orchestrazione per una pianificazione aggiuntiva.",
        orchestratorTitle: "Modello dell'orchestratore",
        orchestratorHint: "Pianifica il lavoro e decide cosa affidare.",
        subAgentsTitle: "Modelli di sub-agente",
        subAgentsHint: "Modelli che possono riprendere parti dell'opera.",
        noProviders: "Collega un fornitore per scegliere i modelli",
        modelUnavailable: "{{model}} non è nel catalogo del provider",
        clear: "Chiara",
        clearOrchestrator: "Modello di orchestrazione chiaro",
        removeSubAgent: "Rimuovi sub-agente {{model}}",
      },
      remoteDesktop: {
        apps: {
          browseTitle: "Sfoglia le app",
          browseSearch: "Cerca app...",
          browseLoading: "Ricerca di app su questo host...",
          browseEmpty: "Nessuna app installata trovata su questo host.",
          browseNoMatches: "Nessuna app corrisponde alla tua ricerca.",
          browseUnsupported:
            "La navigazione delle app non è disponibile su questo host.",
          browseError: "Impossibile elencare le app su questo host.",
          browseRetry: "Riprova",
          title: "App streaming",
          projectsLabel: "Progetti",
          projectsHint:
            "Dove appare questa app nelle anteprime del progetto. L'accesso allo streaming rimane lo stesso.",
          allProjects: "Tutti i progetti",
          selectedProjects: "Progetti selezionati",
          searchProjects: "Cerca progetti",
          noProjects: "Nessun progetto corrispondente su questo computer.",
          chooseProject:
            "Scegli almeno un progetto o seleziona Tutti i progetti.",
          unavailableProjectName: "Progetto non disponibile",
          unavailableProjectHint:
            "ID salvato {{id}}. Deseleziona per rimuoverlo.",
          clearProjectSearch: "Cancella la ricerca del progetto",
          selectedCount_one: "{{count}} selezionato",
          selectedCount_other: "{{count}} selezionato",
          scopeLabel: "Progetti: {{scope}}",
          scopeOtherProjects: "Solo altri progetti",
          scopeMore_one: "+{{count}} altro",
          scopeMore_other: "+{{count}} altro",
          scopeUnavailable_one: "{{count}} progetto non disponibile",
          scopeUnavailable_other: "{{count}} progetti non disponibili",
          empty:
            "Nessuna app riproducibile in streaming ancora. Aggiungi un'app per trasmetterlo in streaming.",
          edit: "Modifica",
          addTitle: "Aggiungi app streaming",
          editTitle: "Modifica l'app streaming",
          kindLabel: "Tipo",
          targetLabel: "Bersaglio",
          targetHintUnity:
            "Pacchetto di app, programma di avvio o eseguibile sull'host",
          targetHintFile: "Destinazione del file o del comando sull'host",
          browseAction: "Sfoglia le app",
          labelLabel: "Etichetta",
          save: "Salva",
          removeTitle: "Rimuovere l'app per lo streaming?",
          removeMessage: 'Rimuovere "{{name}}"?',
          removeConfirm: "Rimuovi",
          unavailableProject: "Progetto non disponibile ({{id}})",
        },
        liveStatus: {
          checking: "Verifica disponibilità schermo…",
          connect: "Connettiti per verificare la condivisione dello schermo",
          failed: "Il controllo dello schermo non è riuscito",
          busy: "Schermo in uso",
          ready: "Condivisione dello schermo pronta",
          permission: "È necessaria l'autorizzazione allo schermo",
          disconnected: "Condivisione dello schermo disconnessa",
          noScreens: "Nessuna schermata disponibile",
          unsupported: "Condivisione dello schermo non supportata",
          denied: "Accesso al desktop negato",
          unavailable: "Schermo non disponibile",
          connected: "Connesso",
          offline: "Non in linea",
        },
        unavailableOffline:
          "Connettiti a questo host per gestire il desktop remoto",
        unavailableNotInstalled:
          "Le app remote non sono disponibili su questo host",
        errors: {
          saveTitle: "Impossibile salvare le impostazioni del desktop remoto",
          connectionBusy:
            "La connessione a questo computer è stata reimpostata prima del salvataggio della modifica. Niente è stato cambiato. Aspetta un attimo e riprova. Codice supporto: {{code}}",
        },
      },
      cliAgents: {
        title: "Progetto CLIs",
        intro:
          "Salva un CLI per nome e comando, trova strumenti su questo computer o collega il lavoro a un progetto. Argomenti e opzioni avanzate sono disponibili nei profili Terminale.",
        configuredTools: "CLI salvati",
        searchTools: "Cerca progetto CLIs",
        noToolMatches: "Nessun CLI salvato corrisponde a questa ricerca.",
        noConfiguredTools:
          "Aggiungi un CLI per nome e comando oppure trovane uno su questo computer.",
        addProjectCli: "Aggiungi CLI",
        toolName: "Nome",
        commandPrefix: "Prefisso del comando o percorso dell'eseguibile",
        nameRequired: "Immettere un nome per questo CLI (fino a 80 caratteri).",
        commandRequired:
          "Inserisci un comando, ad esempio codex, o un percorso eseguibile assoluto. Aggiungi argomenti nei profili Terminale.",
        saveFailed:
          "Impossibile salvare questo CLI. Le tue voci vengono conservate; riprova.",
        saving: "Salvataggio…",
        saveCli: "Salva CLI",
        findTools: "Trova CLIs",
        finding: "Trovare...",
        foundTools: "Trovato su questo computer · non aggiunto",
        findScope:
          "Controlla i comandi CLI comuni e i profili salvati. Trovato significa che l'eseguibile esiste; l'accesso e la disponibilità non vengono controllati.",
        findCommand: "Trova un altro comando o percorso eseguibile",
        checkCommand: "Trova comando",
        addFound: "Aggiungi",
        addNamedCli: "Aggiungi {{name}}",
        noneFound:
          "Nessun CLI aggiuntivo trovato. Puoi cercare un altro comando o aggiungerne uno manualmente.",
        findFailed:
          "CLI ricerca non riuscita. Scegli Trova CLI per riprovare o aggiungi un CLI manualmente.",
        findPartial: "Impossibile controllare alcuni comandi.",
        findUnsupported:
          "Aggiorna Amble su questo computer per trovare CLI. È comunque possibile aggiungere un comando manualmente.",
        lastConnected: "Ultimo collegamento {{time}}",
        otherConnections: "Altri CLI collegamenti",
        otherConnectionsHint:
          "I terminali Amble aperti e le sessioni AI precedentemente supportate rimangono disponibili qui.",
        allProfiles: "Tutti i profili dei terminali",
        browseTools: "Progetto CLIs",
        offline: "Questo computer è offline.",
        unsupported:
          "Questo computer non supporta ancora CLI connessioni di lavoro.",
        ownerOnly:
          "Solo le persone con Accesso completo possono connettere il lavoro CLI.",
        connectExisting: "Connetti l'agente esistente",
        attachTerminal: "Collegare il terminale aperto",
        refresh: "Aggiorna",
        workspace: "Scegli il progetto e l'area di lavoro per questa azione",
        noWorkspace: "Crea uno spazio di lavoro prima di connettere un agente.",
        scope:
          "Solo gli agenti in {{project}}/{{workspace}} possono leggere questo riepilogo.",
        detected: "Sessioni del provider rilevate",
        discoveryHint:
          "Le sessioni Claude, Codex, OpenCode e Pi vengono visualizzate quando i relativi fornitori espongono metadati della sessione locale. Una sessione rilevata non è la prova che il suo CLI sia in esecuzione.",
        noneDetected:
          "Non è stata rilevata alcuna sessione non connessa in quest'area di lavoro.",
        openTerminals: "Terminali aperti dell'area di lavoro",
        terminalHint:
          "Scegli un terminale già aperto in quest'area di lavoro. Amble condivide il tuo riepilogo; non legge l'output del terminale né prende il controllo.",
        noOpenTerminals:
          "Nessun terminale non connesso è aperto in quest'area di lavoro.",
        discoveryPartial:
          "Impossibile cercare alcuni fornitori. Aggiorna dopo aver controllato l'installazione locale.",
        profile: "Profilo terminale",
        profileHint:
          "Il profilo salvato selezionato viene avviato in quest'area di lavoro. L'accesso, le opzioni e le autorizzazioni rimangono nello strumento; un processo terminale non dimostra che il lavoro abbia avuto successo.",
        noProfile: "Nessun profilo terminale è configurato.",
        setupProvider: "Installa o accedi a questo provider",
        installRequiredLocal:
          "Questo CLI non è presente sul computer selezionato. Termina la configurazione Amble, quindi scegli di nuovo Avvia.",
        installRequiredRemote:
          "Questo CLI non è presente sul computer selezionato. Aggiorna Amble qui per abilitare la configurazione gestita, quindi scegli di nuovo Avvia.",
        toolMissing:
          "Questo strumento non è presente sul computer selezionato. Controlla il profilo del terminale salvato e l'installazione, quindi scegli di nuovo Avvia.",
        summary: "Riepilogo del lavoro condiviso con questa area di lavoro",
        summaryInputLabel: "Riepilogo del lavoro",
        summaryPlaceholder: "Su cosa sta lavorando questo strumento?",
        submitConnect: "Connettiti e condividi il lavoro",
        submitAttach: "Allega e condividi il lavoro",
        submitStart: "Inizia e condividi il lavoro",
        connected: "Lavoro connesso",
        noneConnected: "Nessun lavoro CLI è collegato a questo computer.",
        offlineUnavailable:
          "Il lavoro connesso non è disponibile mentre il computer è offline.",
        offlineKnown:
          "Computer non in linea. Mostra l'ultimo lavoro conosciuto; lo stato potrebbe essere cambiato.",
        offlineStatus: "Host offline · ultimo stato noto",
        terminalOpen: "Terminale aperto; risultato del compito sconosciuto",
        terminalExited: "Terminale uscito; risultato del compito sconosciuto",
        terminalMissing:
          "Terminale non disponibile; risultato del compito sconosciuto",
        recent: "Attivo di recente",
        stale: "Stanco",
        providerUnavailable: "Fornitore non disponibile",
        sessionMissing: "Sessione mancante",
        openTerminal: "Terminale aperto",
        disconnect: "Disconnetti",
        disconnectTitle: "Disconnetti CLI lavoro?",
        disconnectEffect:
          'Rimuovere "{{task}}" dal contesto di lavoro condiviso? Ciò non arresta né controlla la sessione o il terminale {{provider}}.',
        discoveryFailed:
          "CLI rilevamento della sessione non riuscito. Aggiorna per riprovare.",
        listFailed: "Impossibile caricare il lavoro connesso CLI.",
        refreshFailed: "Impossibile aggiornare il lavoro CLI.",
        connectFailed: "CLI connessione all'agente non riuscita.",
        connectSessionMissing:
          "Questa sessione non è più nell'area di lavoro selezionata. Aggiorna l'elenco.",
        terminalMissingError:
          "Questo terminale non è più aperto nell'area di lavoro selezionata. Aggiorna l'elenco.",
        connectAlreadyConnected:
          "Questa sessione è già connessa. Aggiorna l'elenco.",
        connectAlreadyManaged:
          "Questa sessione è già un agente Amble e non necessita di una connessione separata.",
        connectWorkspaceUnavailable:
          "L'area di lavoro selezionata non è disponibile. Scegli uno spazio di lavoro attivo.",
        launchSummaryRequired:
          "Aggiungi un riepilogo del lavoro prima di avviare l'agente.",
        launchProfileMissing:
          "Questo profilo terminale non è più disponibile. Scegli un altro profilo.",
        launchProfileUnsupported: "Scegli un profilo terminale denominato.",
        launchUncertain:
          "Il risultato del lancio è incerto. Controllare il lavoro connesso e il terminale dell'area di lavoro prima di riprovare.",
        disconnectFailed: "Impossibile interrompere il lavoro CLI.",
        lookupStatus: {
          found: "Trovato",
          "not-found": "Non trovato",
          unknown: "Impossibile verificare",
        },
        configuredUnverified:
          "Profilo configurato · installazione non verificata · nessuna data di connessione",
        startTerminal: "Avvia progetto CLI",
        untitled: "Sessione senza titolo",
        lastActivity: "Ultima attività {{time}}",
        projectUnavailable: "Progetto non disponibile",
        workspaceUnavailable: "Spazio di lavoro non disponibile",
      },
      wake: {
        title: "Riattiva questo computer",
        allow: "Consenti riattivazione remota",
        sameNetwork: "Deve essere sulla stessa rete locale",
        legacy:
          "Nessuna regola del livello di accesso è stata salvata. Le autorizzazioni di riattivazione per dispositivo esistenti continuano a essere valide. La modifica di uno dei controlli li sostituisce con questa regola a livello di computer.",
        loading: "Caricamento delle impostazioni di attivazione…",
        unavailable:
          "Le impostazioni di riattivazione non sono disponibili. Riconnettiti e riprova.",
        offline:
          "Questo computer è offline. Riconnettiti per modificare le impostazioni di attivazione.",
        ownerOnly:
          "Solo le persone con accesso completo possono modificare le impostazioni di attivazione.",
        saveFailed:
          "Impossibile salvare le impostazioni di attivazione. Riconnettiti e riprova. ({{code}})",
        description: "Utilizza un altro dispositivo sulla stessa rete locale.",
        setup: "Configurazione della sveglia",
        setupRequired:
          "Consenti a questo dispositivo di riattivarsi {{computer}}.",
        setupConnect:
          "1. Accedi su ciascun dispositivo. Connettiti mentre il computer è attivo.",
        setupPermission:
          "2. In Impostazioni → Panoramica, qualcuno con accesso completo attiva Consenti riattivazione remota.",
        setupLegacyPermission:
          "2. Aggiorna Amble sul computer, quindi qualcuno con accesso completo attiva Consenti riattivazione remota in Impostazioni → Panoramica.",
        setupHardware:
          "3. Abilitare Wake-on-LAN nel firmware del computer e nelle impostazioni dell'adattatore di rete.",
        setupRemembered:
          "La configurazione sopravvive al riavvio dell'app. La disconnessione o la rimozione dell'account lo cancellano.",
        setupSleeping:
          "Non è necessario che il computer in sospensione controlli l'accesso.",
      },
      containersUnavailable:
        "La versione Amble di questo computer non dispone del servizio contenitori temporanei. Aggiorna Amble su quel computer per utilizzare i contenitori.",
    },
    providers: {
      title: "Fornitori",
      addProvider: "Aggiungi fornitore",
      list: {
        add: "Provider",
        updatingTo: "Aggiornamento a {{version}}...",
      },
      detail: {
        backToProviders: "Torniamo ai fornitori",
        notOnHost: "Questo provider non è su questo host",
        enabled: "Abilitato",
        unavailableTitle: "{{name}} non è disponibile",
        troubleshooting: "Risoluzione dei problemi",
        status: "Stato del fornitore",
        checked: "Controllato {{time}}",
        diagnosticReport: "Rapporto diagnostico",
        docs: "Documenti",
        dangerZone: "Zona pericolosa",
        removeHint: "Elimina questo provider da config.json",
      },
      providerDetails: "{{name}} dettagli del fornitore",
      enableProvider: "Abilita {{name}}",
      unavailable: "Connettiti a questo host per vedere i fornitori",
      loading: "Caricamento...",
      addErrorTitle: "Impossibile aggiungere fornitore",
      updateErrorTitle: "Impossibile aggiornare il fornitore",
      actions: {
        menu: "{{name}} azioni",
        remove: "Rimuovi fornitore",
        removing: "Rimozione...",
        setUp: "Configura",
        setUpNamed: "Configura {{name}}",
      },
      remove: {
        confirmTitle: "Rimuovere {{name}}?",
        confirmMessage:
          "Ciò elimina la voce del provider da config.json. Non è possibile annullarlo.",
        confirm: "Rimuovi",
        errorTitle: "Impossibile rimuovere il fornitore",
      },
      statuses: {
        disabled: "Disabilitato",
        loading: "Caricamento",
        error: "Errore",
        available: "Disponibile",
        notInstalled: "Non installato",
        notCheckedWhileDisabled: "Non selezionato mentre è disabilitato",
        unavailable: "Non disponibile",
        activated: "Attivato",
      },
      models: {
        one: "1 modello",
        many: "{{count}} modelli",
        addModel: "Aggiungi modello",
        addCustomTitle: "Aggiungi modello personalizzato",
        modelId: "ID modello",
        modelIdPlaceholder: "per esempio. openai/gpt-5",
        add: "Aggiungi",
        adding: "Aggiunta...",
        failedToSave: "Impossibile salvare il modello",
        removeModel: "Rimuovi {{id}}",
        searchPlaceholder: "Cerca modelli",
        loading: "Caricamento modelli...",
        retry: "Riprova",
        retrying: "Nuovo tentativo...",
        noSearchMatches: "Nessun modello corrisponde alla tua ricerca",
        noneDetected: "Nessun modello rilevato",
        shownInfo:
          "I modelli selezionati vengono visualizzati per primi nei raccoglitori. La ricerca trova ancora il resto.",
        shownCount: "Mostrato ({{count}})",
        allShown: "Tutti i modelli mostrati",
        resetShown: "Reimposta",
        resetShownLabel: "Mostra tutti i modelli nei selezionatori",
        shownReset: "Mostrando tutti i modelli",
        failedToSaveShown: "Impossibile salvare i modelli mostrati",
        noCustom: "Nessun modello personalizzato",
        title: "Modelli",
        custom: "Modelli personalizzati",
        updated: "Aggiornato {{time}}",
        discovered: "Rilevati",
        hide: "Nascondere",
        show: "Spettacolo",
        hideAccessibility: "Nascondi {{name}} dal selettore modello",
        showAccessibility: "Mostra {{name}} nel selettore modello",
      },
      installation: {
        title: "Installazione",
        version: "Versione",
        installed: "Installato",
        notInstalled: "Non installato",
        install: "Installa",
        checking: "Controllo...",
        failed: "Impossibile controllare questa installazione",
        updates: "Aggiornamenti",
        upToDate: "Aggiornato",
        updateAvailable: "Aggiornamento disponibile",
        updateInstructions: "Aggiorna le istruzioni",
        update: "Aggiorna",
        updating: "Aggiornamento...",
        updated: "Aggiornato",
        updateFailed: "Aggiornamento non riuscito",
        outputTruncated: "La produzione precedente è stata abbandonata.",
        updatesFailed: "Impossibile verificare la presenza di aggiornamenti",
        installInstructions: "Istruzioni per l'installazione",
      },
      diagnostic: {
        title: "Diagnostico",
        button: "Diagnostico",
        refresh: "Aggiorna",
        refreshing: "Rinfrescante...",
        copyLabel: "diagnostico",
        copyAccessibility: "Copia diagnostica",
        copyFailed: "Impossibile copiare la diagnostica",
        refreshAccessibility: "Aggiorna la diagnostica",
        refreshingAccessibility: "Aggiornamento della diagnostica",
        running: "Esecuzione della diagnostica...",
        none: "Nessuna diagnostica disponibile",
        failedToFetch: "Impossibile recuperare la diagnostica",
        unknownError: "Errore sconosciuto",
      },
    },
    project: {
      noEditableTarget: "Questo progetto non è modificabile su questo host.",
      backToProjects: "Torniamo ai progetti",
      edit: {
        title: "Modifica progetto",
        name: "Nome",
        nameLabel: "Nome del progetto",
        icon: "Icona",
        chooseImage: "Scegli l'immagine",
        useAutomatic: "Usa automatico",
        imageUrl: "Immagine o sito web URL",
        save: "Salva modifiche",
        savedToast: "Progetto aggiornato",
      },
      readFailures: {
        invalidTitle: "Non è stato possibile analizzare paseo.json",
        invalidDescription: "Correggi il file sul disco, quindi ricaricalo.",
        missingTitle: "Questo host non ha questo progetto",
        missingSingleHost:
          "L'host selezionato non ha traccia di questo progetto.",
        transportTitle: "Impossibile caricare paseo.json",
        transportFallback: "L'host non ha risposto.",
        failedTitle: "Impossibile caricare paseo.json",
        failedDescription: "Ricarica per riprovare.",
      },
      worktree: {
        title: "Hook del ciclo di vita di Worktree",
        info: "Comandi che vengono eseguiti quando un albero di lavoro viene creato o eliminato per questo progetto",
        docs: "Documenti",
        docsTooltip:
          "Consulta la documentazione per maggiori dettagli e le variabili di ambiente disponibili per questi comandi",
        setup: "Configurazione",
        setupAccessibility: "Comandi di configurazione dell'albero di lavoro",
        uncommittedTitle: "Applica le modifiche a paseo.json",
        uncommittedDescription:
          "I nuovi alberi di lavoro utilizzano lo script di installazione dal ramo base selezionato.",
        teardown: "Smontaggio",
        teardownAccessibility: "Comandi di smontaggio dell'albero di lavoro",
      },
      scripts: {
        title: "Script",
        info: "Servizi a lunga esecuzione e comandi una tantum che puoi avviare da qualsiasi agente in questo progetto",
        empty: "Ancora nessuno script.",
        untitled: "Sceneggiatura senza titolo",
        port: "porto {{port}}",
        menuAccessibility: "Apri il menu degli script",
        removeTitle: "Rimuovere lo script?",
        removeMessage: "Rimuovere {{name}}?",
        removeFallbackName: "questa sceneggiatura",
        name: "Nome",
        command: "Comando",
        nameAccessibility: "Nome della sceneggiatura",
        commandAccessibility: "Comando di script",
        nameRequired: "Il nome è obbligatorio",
        commandRequired: "È necessario il comando",
        newScript: "Nuova sceneggiatura",
        editScript: "Modifica {{name}}",
        runAsService: "Esegui come servizio",
        serviceHint:
          "Amble supervisiona il processo e assegna una porta disponibile",
        actions: {
          add: "Aggiungi sceneggiatura",
          edit: "Modifica",
          remove: "Rimuovi",
        },
        nameDuplicate: "Esiste già uno script con questo nome.",
      },
      metadata: {
        title: "Generazione di metadati",
        info: "Istruzioni specifiche del progetto inserite nei prompt dell'intelligenza artificiale che Amble utilizza per generare metadati: usali per applicare le convenzioni del tuo team come la denominazione dei rami, lo stile di commit o il formato PR",
        branchName: "Nomi delle filiali",
        branchNamePlaceholder:
          "Prefisso rami con feat/ o fix/, mb/ per rami personali",
        commitMessage: "Invia messaggi",
        commitMessagePlaceholder:
          "Utilizzare commit convenzionali con un ambito",
        pullRequest: "Tirare le richieste",
        pullRequestPlaceholder:
          "Condurre un riepilogo di un paragrafo e includere una sezione relativa al piano di test",
      },
      writeFailures: {
        staleTitle: "Configurazione modificata sul disco",
        staleDescription:
          "Ricarica per recuperare l'ultimo paseo.json prima di salvare.",
        failedTitle: "Impossibile salvare paseo.json",
        failedDescription:
          "Riprova o ricarica la versione più recente dal disco.",
      },
      actions: {
        reload: "Ricaricare",
        tryAgain: "Riprova",
        save: "Salva",
        saved: "Progetto salvato",
        saving: "Risparmio...",
        cancel: "Annulla",
      },
    },
    aiAgents: {
      choosePage: "Scegli la pagina: {{page}}",
      subtitle:
        "Connetti un account modello. Scegli l'agente che lavora al tuo progetto.",
      tabs: {
        connections: "Connessioni",
        agentSoftware: "Fornitori",
        routing: "Instradamento",
        usage: "Utilizzo",
        experiments: "Esperimenti",
        tools: "Strumenti",
        toolsAndPrompts: "Strumenti e suggerimenti",
      },
      agentSoftware: {
        yourAgents: "I tuoi agenti",
        yourAgentsHint:
          "Gli agenti sono strumenti da riga di comando che funzionano con il codice e i file.",
        browseCatalog: "Sfoglia il catalogo degli agenti",
        modelsNote:
          "I modelli vengono selezionati all'interno di ogni conversazione.",
        tools: {
          title: "Strumenti e autorizzazioni",
          description: "Accesso al browser",
        },
        instructions: {
          title: "Istruzioni",
          description: "Istruzioni e contesto personalizzati",
        },
        orchestration: {
          title: "Orchestrazione e computer connessi",
          description: "Coordina gli agenti sui tuoi dispositivi",
        },
        metadata: {
          title: "Generazione di metadati",
          description:
            "Genera metadati di progetto con l'intelligenza artificiale",
        },
      },
      openToolsAndPrompts: "Apri Strumenti e istruzioni",
      readOnlyToolSetup: "Configurazione dello strumento di sola lettura",
      title: "IA e agenti",
      groupLabel: "IA e agenti",
      guidedAdvancedHint:
        "Passa a Completo in Aspetto per vedere tutte le impostazioni AI.",
      orchestration: {
        navigation: {
          heading: "Scegli una sezione",
          local: "Scegli modelli, lavoratori, strumenti e istruzioni.",
          "cross-host":
            "Coordinare le attività e controllare l'accesso tra computer.",
          "remote-agent":
            "Utilizzare modelli di altri computer; condividi i modelli di questo computer.",
        },
        agentSettings: "Strumenti e istruzioni dell'agente",
        saveFailed:
          "Impossibile salvare questa impostazione. Le tue modifiche vengono mantenute; riprova.",
      },
      connections: {
        actions: "{{name}} azioni",
        title: "Connessioni",
        description:
          "Connetti gli account modello che gli agenti possono utilizzare",
      },
      tools: {
        search: "Strumenti di ricerca",
        savedCount: "MCP server salvati · {{count}}",
        custom: "Strumento personalizzato...",
        noMatches: "Nessuno strumento corrispondente",
        clearSearch: "Cancella ricerca",
        resumeDraft: "Riprendi la bozza",
        figmaEligibility: "Figma idoneità...",
        title: "Strumenti",
        subtitle:
          "Consenti agli agenti su {{computer}} di utilizzare altre app e servizi tramite i server MCP.",
        appliesAfterSave: "Si applica agli agenti avviati dopo il salvataggio.",
        count: "Strumenti · {{count}}",
        add: "Aggiungi strumento",
        addAria: "Aggiungi strumento",
        pasteAConfig: "Incolla una configurazione",
        loading: "Caricamento strumenti…",
        offline: "Offline: riconnettiti per apportare modifiche.",
        readOnly:
          "Solo le persone con accesso completo possono modificare gli strumenti.",
        olderHost: "Aggiorna {{computer}} per aggiungere strumenti.",
        empty: {
          title: "Nessuno strumento ancora connesso",
          body: "Connetti un server MCP per consentire agli agenti di utilizzare un'altra app, come un database, un sistema di monitoraggio dei problemi o uno strumento di progettazione.",
        },
        loadError: "Impossibile caricare gli strumenti. {{diagnostic}}",
        saveError: "Impossibile salvare questo strumento. {{diagnostic}}",
        retry: "Riprova",
        row: {
          localSubtitle: "Comando locale · {{command}}",
          remoteSubtitle: "Remoto · {{host}}",
          oauthSignIn: "Registrazione…",
          oauthSignInAgain: "Accedi di nuovo…",
          oauthDisconnect: "disconnessione",
          oauthConnected: "Accesso effettuato",
          oauthPending: "Completa l'accesso nel browser il {{computer}}...",
          oauthNeedsSignIn: "Accesso scaduto. Scegli di nuovo Accedi.",
          oauthFailed: "L'accesso non è stato completato ({{code}}).",
          oauthConfirmTitle: "Accedi a {{name}}?",
          oauthConfirmBody:
            "Amble aprirà il browser sul computer host per accedere a {{host}}. Controlla l'indirizzo nel browser prima di accedere.",
          local: "Comando locale",
          remote: "Server remoto",
          actions: "{{name}} azioni",
          edit: "Modifica",
          duplicate: "Duplica",
          remove: "Rimuovi",
          removeTitle: "Rimuovere {{name}}?",
          removeBody:
            "Gli agenti avviati più tardi non lo avranno. Gli agenti in esecuzione mantengono gli strumenti attuali.",
        },
        support: {
          worksWith: "Funziona con {{agents}}.",
          exceptions: "{{agents}} non può ancora utilizzare gli strumenti.",
          none: "{{agents}} non può ancora utilizzare gli strumenti.",
          rowAlwaysLoad: "Carica sempre viene utilizzato solo da Claude.",
        },
        type: {
          localTitle: "Comando locale",
          localBody: "Esegue un programma su {{computer}} (stdio).",
          remoteTitle: "Server remoto",
          remoteBody: "Si connette a URL (HTTP o SSE).",
        },
        field: {
          name: "Nome",
          nameHint: "Gli agenti vedono questo nome.",
          namePlaceholder: "github",
          command: "Comando",
          commandPlaceholder: "npx",
          arguments: "Argomenti",
          argumentsHint: "Un argomento per riga.",
          argumentsPlaceholder: "-y\n@modelcontextprotocol/server-github",
          url: "URL",
          urlHint: "HTTPS, eccetto localhost.",
          urlPlaceholder: "https://mcp.example.com/mcp",
          transport: "Trasporto",
          http: "HTTP",
          sse: "SSE",
          env: "Variabili d'ambiente",
          addVariable: "+ Aggiungi variabile",
          headers: "Intestazioni",
          addHeader: "+ Aggiungi intestazione",
          secretName: "Nome",
          secretValue: "Valore",
          newSecretValue: "Nuovo valore",
          replace: "Sostituisci",
          savedSecret: "Salvato",
          revealSecret: "Mostra valore",
          hideSecret: "Nascondi valore",
        },
        advanced: {
          title: "Avanzate",
          alwaysLoadLabel: "Carica sempre le funzioni di questo strumento",
          alwaysLoadHint:
            "Solo Claude. Salta la ricerca degli strumenti; utilizza più contesto.",
        },
        trust: {
          local:
            "Questo comando viene eseguito su {{computer}} con il tuo account utente ogni volta che viene avviato un agente. Aggiungi solo strumenti di cui ti fidi.",
        },
        validation: {
          nameRequired: "Inserisci un nome.",
          nameInvalid: "Utilizzare solo lettere, numeri e - e _.",
          nameReserved: '"{{name}}" è riservato agli strumenti di Amble.',
          nameDuplicate: 'Uno strumento denominato "{{name}}" esiste già.',
          commandRequired: "Immettere il comando da eseguire.",
          urlRequired: "Immettere un URL.",
          urlInvalid: "Inserisci un URL completo, incluso https://.",
          urlInsecure:
            "Utilizzare HTTPS. Plain HTTP è consentito solo per localhost.",
          secretKeyInvalid: "Inserisci un nome valido per questa voce.",
          secretValueRequired: "Inserisci un valore o rimuovi la riga.",
        },
        actions: {
          add: "Aggiungi strumento",
          save: "Salva modifiche",
          cancel: "Annulla",
          discardTitle: "Eliminare le modifiche?",
          discardBody: "Le tue modifiche a questo strumento andranno perse.",
          discard: "Scarta",
          keepEditing: "Continua a modificare",
          saving: "Salvataggio…",
          duplicateName: "{{name}}-copia",
        },
        paste: {
          title: "Incolla una configurazione",
          body: "Incolla JSON dai documenti di uno strumento.",
          placeholder:
            '{\n  "mcpServer": {\n    "github": { "command": "npx", "args": ["-y", "server-github"] }\n  }\n}',
          detected_one: "{{count}} server trovato",
          detected_other: "{{count}} server trovati",
          addValid_one: "Aggiungi 1 strumento",
          addValid_other: "Aggiungi {{count}} strumenti",
          transport: {
            local: "Comando locale",
            http: "Remoto (HTTP)",
            sse: "Remoto (SSE)",
          },
          noneValid: "Nessuno strumento da aggiungere",
          issue: {
            invalidJson: "Questo non è valido JSON.",
            notAnObject: "Era previsto un JSON oggetto di strumenti.",
            noServers: "Nessuno strumento trovato in quel JSON.",
            unknownShape: "Non è uno strumento che questa versione comprende.",
            nameReserved: "Utilizza il nome riservato {{name}}",
            missingCommand: "Comando mancante",
            missingUrl: "Mancante URL",
            conflictsExisting: 'Sostituirà il tuo attuale "{{name}}"',
          },
        },
      },
    },
    containers: {
      refresh: "Aggiorna",
      temporaryBadge: "Temporaneo",
      actions: "Azioni per {{name}}",
      tabs: {
        running: "Contenitori",
        temporary: "Temporaneo",
        runningInfo:
          "Ogni contenitore segnalato dal runtime su questo computer. Gli host più recenti includono anche contenitori arrestati e controlli del ciclo di vita.",
        temporaryInfo:
          "Contenitori monouso Amble creati su questo computer. Si fermano e vengono rimossi automaticamente.",
      },
      runtime: {
        available: "{{runtime}} disponibile",
        checking: "Verifica…",
        unavailable: "Nessun runtime del contenitore",
        unavailableMessage:
          "Docker o Podman manca o è interrotto su questo computer.",
        code: "Codice: {{code}}",
        checkAgain: "Ricontrolla",
        setupDocker: "Configura Docker",
        unavailableHint: "Installa Docker o Podman su questo computer.",
      },
      search: {
        placeholder: "Trova un contenitore...",
        clear: "Cancella ricerca",
        empty: "Nessun contenitore corrisponde a questa ricerca.",
      },
      state: {
        running: "In esecuzione",
      },
      health: {
        healthy: "Salutare",
        unhealthy: "Malsano",
        starting: "Al via il controllo sanitario",
      },
      details: {
        toggle: "Mostra dettagli per {{name}}",
        id: "ID contenitore",
        image: "Immagine",
        command: "Comando",
        size: "Dimensione",
        cpu: "CPU",
        memory: "Memoria",
        created: "Creato",
        expires: "Scade",
        ports: "Porti",
        status: "Stato",
      },
      remaining: {
        expiresIn: "Scade tra {{duration}}",
        expired: "Scaduto",
      },
      remove: {
        menu: "Rimuovi contenitore...",
        confirmTitle: "Rimuovere il contenitore?",
        confirmMessage: "Ciò interrompe e rimuove {{name}} da questo computer.",
        action: "Rimuovi",
      },
      tools: {
        title: "{{name}} strumenti",
        logs: "Registri",
        inspect: "Ispezionare",
        exec: "Esegui comando",
        files: "Sfoglia i file",
        refresh: "Aggiorna",
        run: "Esegui",
        list: "Elenco",
        read: "Leggi il file",
        command: "Comando",
        commandPlaceholder: "Inserisci un comando di shell",
        path: "Percorso del contenitore",
        loading: "Caricamento…",
        empty: "Nessuna uscita.",
        error:
          "Lo strumento contenitore non è riuscito. Controlla lo stato del contenitore e riprova.",
        truncated:
          "L'output è stato abbreviato per mantenere questa visualizzazione reattiva.",
      },
      manage: {
        start: "Avvia",
        stop: "Interrompi",
        restart: "Ricomincia",
        pause: "Pausa",
        unpause: "Riprendi",
        error:
          "Impossibile cambiare il contenitore. Controlla il suo stato attuale e riprova.",
      },
      running: {
        empty: "Nessun contenitore funzionante.",
        loading: "Caricamento dei contenitori in esecuzione…",
        offline:
          "Connettiti a questo computer per visualizzarne i contenitori in esecuzione.",
        errorLoad:
          "Impossibile leggere l'elenco dei contenitori da questo computer. Riprova.",
        errorDenied:
          "Questo dispositivo non è autorizzato a visualizzare i contenitori su questo computer.",
        errorUnavailable:
          "Docker o Podman non è installato o raggiungibile su questo computer.",
      },
      temporary: {
        empty: "Nessun contenitore temporaneo.",
        offline:
          "Connettiti a questo computer per gestire i contenitori temporanei.",
        errorLoad:
          "Impossibile caricare i contenitori temporanei. Riconnettiti a questo computer e riprova.",
        errorCreate:
          "Impossibile creare il contenitore. Controlla l'immagine e il tempo di esecuzione del computer.",
        errorRemove: "Impossibile rimuovere il contenitore. Riprova.",
        errorUnavailable:
          "Nessun runtime del contenitore è disponibile su questo computer.",
      },
      list: {
        loading: "Caricamento contenitori...",
      },
      create: {
        title: "Crea contenitore temporaneo",
        info: "Un ambiente usa e getta per eseguire test su questo computer.",
        imageHint:
          "Utilizza qualsiasi immagine Docker o compatibile con Podman.",
        action: "Crea contenitore",
        creating: "Creazione…",
      },
      form: {
        image: "Immagine",
        imageRequired: "Inserisci un nome per l'immagine.",
        imageInvalid:
          "Utilizza un riferimento all'immagine del contenitore valido.",
        name: "Nome (facoltativo)",
        namePlaceholder: "ambio-tmp-…",
        nameInvalid:
          "Utilizza lettere, cifre, punti, trattini o trattini bassi.",
        ttl: "Rimuovere dopo",
        ttlHint: "Il contenitore si ferma e si rimuove da solo.",
        ttlOptions: {
          minutes15: "15 minuti",
          minutes60: "1 ora",
          minutes240: "4 ore",
          minutes1440: "24 ore",
        },
      },
      subtitle:
        "Ispeziona e controlla i contenitori o crea ambienti temporanei su questo computer.",
      scope: "{{name}}: le modifiche qui si applicano a questo computer",
    },
    addons: {
      title: "Componenti aggiuntivi",
      trustedTitle: "Codice affidabile",
      trustedDescription:
        "Vengono eseguiti su questo host e all'interno dell'app senza sandboxing. Installa solo il codice di cui ti fidi.",
      empty: "Nessun componente aggiuntivo configurato",
      discoverHint:
        "Sfoglia i componenti aggiuntivi che aggiungono una superficie di lavoro o un editor. L'elenco non installa né abilita il codice.",
      sourceLabel: "Fonte aggiuntiva",
      sourcePlaceholder: "directory, pacchetto Git URL o npm.",
      sourceHint: "Inserisci una fonte da installare.",
      install: "Installa il componente aggiuntivo",
      installing: "Installazione.",
    },
    ambleTools: {
      computerUse: {
        label: "Uso del computer",
        hint: "Gli agenti possono leggere e utilizzare le app desktop consentite su questo computer. Amble stesso e le sue richieste di approvazione vengono sempre rifiutati.",
        on: "Attivato",
        off: "Disattivato",
        loading: "Controllo...",
        failed:
          "Impossibile leggere l'impostazione. Riprova da questo computer.",
        unsupportedOs:
          "Esigenze di utilizzo del computer macOS {{version}} o successive. Aggiorna questo computer per usarlo.",
        helperMissing:
          "In questa installazione manca l'assistente Open Computer Use in bundle. Reinstallare o aggiornare Amble, quindi riprovare.",
        confirmTitle: "Attivare l'uso del computer?",
        confirmMessage:
          "Gli agenti potranno fare clic e digitare le app che aggiungi su questo computer. Aggiungi solo le app con cui ti senti a tuo agio. Amble stesso e le sue richieste di approvazione non possono mai essere controllati. Stop ritira il controllo per ogni agente su questo computer.",
        confirmAction: "Attiva",
        allowlistLabel: "Applicazioni consentite",
        allowlistHint:
          "Un nome di app per riga, come riportato nell'elenco delle app. Un nome corrisponde a un'applicazione in esecuzione, mai al titolo di una finestra.",
        allowlistPlaceholder: "Modifica testo\nGoogle Cromo",
        allowlistPlaceholderWindows: "Blocco note\nGoogle Cromo",
        allowlistPlaceholderOther: "Google Cromo",
        saveAllowlist: "Salva",
        browse: "Sfoglia le app",
        browseTitle: "Scegli le applicazioni",
        browseSearch: "Cerca applicazioni",
        browseLoading: "Ricerca delle applicazioni installate...",
        browseFailed:
          "Impossibile elencare le applicazioni installate. Digitare invece i nomi nella casella.",
        browseEmpty: "Nessuna applicazione corrisponde a questa ricerca.",
        browseOther: "Anche nella tua lista",
        browseDone: "Fatto",
        readOnlyOn: "Acceso per questo computer",
        readOnlyOff: "Disattivato su questo computer",
      },
      title: "Amble Strumenti",
      description:
        "Strumenti, istruzioni e competenze integrati per gli agenti su questo computer.",
      browserAccess: "Strumenti del browser",
      relatedSettings: "Strumenti correlati",
      externalTools: "Strumenti esterni (MCP)",
      open: "Apri",
    },
    hostGroups: {
      devices: "Computer",
      apps: "lavoro",
      extensions: "Estendere",
    },
    search: {
      placeholder: "Impostazioni di ricerca",
      noResults: "Nessuna impostazione trovata",
      paths: {
        typography: "Tipografia",
        advancedTypography: "Tipografia avanzata",
      },
    },
  },
  workspaceSwitcher: {
    title: "Aree di lavoro recenti",
    empty: "Nessuna area di lavoro recente",
    hints: {
      cycleKey: "Tab",
      cycle: "ciclo",
      jump: "salto",
      releaseKey: "Rilascia {{modifier}}",
      switch: "Cambia",
      cancel: "Annulla",
    },
  },
  watchCompanion: {
    title: "Apple Osservare",
    status: {
      paired: "Accoppiato",
      installed: "Guarda l'app installata",
      reachable: "Raggiungibile ora",
      lastSnapshot: "L'ultima istantanea",
      never: "Nessuna istantanea ancora",
      yes: "SÌ",
      no: "NO",
      unavailable: "Il compagno dell'orologio non è incluso in questa build.",
    },
    background: {
      title: "Esegui in background",
      hint: "Scegli questo sull'orologio. Disattivato per impostazione predefinita. Mentre è acceso, l'orologio può aggiornare lo stato, rispondere alle chiamate e fornire il registro mentre l'app è chiusa. L'invio e l'approvazione devono ancora essere aperti su Amble su questo iPhone.",
    },
    capabilities: {
      title: "Cosa può fare l'orologio",
      voiceNotes: "Note vocali",
      approvals: "Approva una richiesta in attesa",
      fullCommand: "Mostra il comando completo",
      queuedSend: "Aspetta una chat impegnativa",
      liveCalls: "Chiamate dal vivo",
      hints: {
        voiceNotes:
          "Registra sull'orologio e trascrive al telefono. Niente viene inviato senza revisione.",
        approvals:
          "Consenti una volta o Nega, con la richiesta ricontrollata quando rispondi.",
        fullCommand:
          "L'intero comando redatto, scorrevole. Consenti è disabilitato quando è stato tagliato.",
        queuedSend:
          "Una nota può attendere una chat impegnativa, con Annulla e una scadenza di 10 minuti.",
        liveCalls:
          "Voce bidirezionale in primo piano tramite il proprio provider, se abilitato.",
      },
    },
    ring: {
      title: "Suona l'orologio",
      agent: "Chiama per",
      hint: "Fa suonare l'orologio associato per questo agente. La chiamata inizia solo quando rispondi sull'orologio.",
      action: "Orologio ad anello",
      none: "Apri una chat con un computer connesso per far suonare l'orologio.",
      sent: "Suona l'orologio per {{title}}.",
      failed:
        "Impossibile suonare l'orologio. Controlla la connessione dell'orologio.",
    },
    runtime: {
      title: "Runtime vocale host",
      host: "Computer",
      status: "Stato",
      action: "Componente opzionale",
      hint: "Appuntato da SHA-256. Si installa solo dopo la conferma e può essere rimosso in qualsiasi momento.",
      install: "Installa",
      remove: "Rimuovi",
      installTitle: "Installare il runtime vocale dell'orologio?",
      installMessage:
        "Installa il runtime facoltativo su {{host}} dalla versione aggiunta. Può essere rimosso in seguito.",
      removeTitle: "Rimuovere il runtime vocale dell'orologio?",
      removeMessage:
        "Le chiamate di controllo tornano allo stato non disponibile finché non vengono installate nuovamente.",
      installed: "Guarda il runtime vocale installato.",
      removed: "Guarda il runtime vocale rimosso.",
      failed: "La richiesta di runtime di Watch Voice non è riuscita.",
      unavailable: "Connettiti a questo computer per verificare il runtime.",
      loading: "Verifica…",
      statusInstalled: "Installato ({{version}})",
      statusAbsent: "Non installato",
    },
    log: {
      title: "Guarda il registro dei problemi",
      hint: "Solo eventi e orari. Nessuna nota, titolo, percorso o audio.",
      empty: "Nessun problema con l'orologio registrato.",
      summary: "{{events}} eventi, {{size}}",
      share: "Condividi registro",
      clear: "Cancella registro",
      clearTitle: "Cancellare il registro dei problemi dell'orologio?",
      clearMessage:
        "Gli eventi registrati verranno rimossi da questo telefono.",
      shared: "Guarda il registro dei problemi condiviso.",
      shareFailed:
        "Impossibile condividere il registro dei problemi dell'orologio.",
      cleared: "Il registro dei problemi dell'orologio è stato cancellato.",
    },
  },
  voicePreview: {
    label: "Anteprima vocale",
    hint: "Ascolta un breve campione inglese con la voce e la velocità selezionate.",
    openAiHint:
      "Ascolta un breve campione nella voce selezionata. Utilizza la chiave OpenAI salvata su quel computer.",
    play: "Riproduci",
    stop: "Interrompi",
    loading: "Preparazione del campione...",
    playing: "Riproduzione del campione...",
    testMessage: {
      label: "Messaggio di prova",
      change: "Modifica messaggio di prova",
      title: "Modificare il messaggio di prova",
      field: "Messaggio di prova",
      reset: "Ripristina le impostazioni predefinite",
      counter: "{{length}} / {{max}}",
      tooLong: "Mantienilo a {{max}} caratteri o meno.",
      usesDefault: "Verrà utilizzato il messaggio predefinito.",
    },
    blocked: {
      offline:
        "Questo computer è offline. Ricollegatelo per ascoltare un campione.",
      saveModel: "Salva per ascoltare le voci del modello che hai scelto.",
      saveOpenAi: "Salva queste OpenAI modifiche per ascoltare questa voce.",
      modelChecking: "Controllo del modello vocale…",
      modelDownloading: "Il modello vocale è ancora in fase di download.",
      modelMissing:
        "Il modello vocale non è stato ancora scaricato. Scaricalo qui sotto.",
    },
    failed: {
      offline: "Il computer è andato offline. Ricollegalo e riprova.",
      outdated: "Aggiorna Amble su quel computer per sentire le voci.",
      localNotSetUp: "La voce locale non è impostata su quel computer.",
      openAiNotSetUp:
        "OpenAI la voce non è pronta su quel computer. Verifica che la chiave sia salvata e che la modalità vocale sia attiva.",
      openAiFailed:
        "OpenAI non è riuscito a realizzare il campione. Controlla la chiave, l'indirizzo e il modello.",
      addon:
        "Il componente aggiuntivo per la pronuncia non è in grado di pronunciare questa voce. Reinstallarlo su quel computer.",
      playback: "Questo dispositivo non è riuscito a riprodurre il campione.",
      host: "Il computer non è riuscito a creare il campione. Riprova.",
    },
    replyFailed: {
      message:
        "Non ho potuto leggere questa risposta ad alta voce. {{reason}} ({{code}})",
      offline: "Il computer è offline. Ricollegalo e riprova.",
      outdated:
        "Aggiorna Amble su quel computer per leggere le risposte ad alta voce.",
      localNotSetUp: "La voce locale non è impostata su quel computer.",
      openAiNotSetUp:
        "OpenAI la voce non è pronta su quel computer. Verifica che la chiave sia salvata e che la modalità vocale sia attiva.",
      openAiFailed:
        "OpenAI non ha potuto pronunciare questa risposta. Controlla la chiave, l'indirizzo e il modello.",
      addon:
        "Il componente aggiuntivo per la pronuncia non è in grado di pronunciare questa voce. Reinstallarlo su quel computer.",
      playback: "Questo dispositivo non è in grado di riprodurre l'audio.",
      host: "La voce del computer non poteva pronunciare questa risposta.",
    },
  },
  botsHeadings: {
    other: "Altri bot",
    expand: "Mostra {{name}}, {{total}} bot",
    collapse: "Nascondi {{name}}, {{total}} bot",
    teamChat: "Apri la chat di squadra",
    moveUp: "Sposta su",
    moveDown: "Sposta giù",
    settings: "Rinomina o elimina",
    inProject: "Nel progetto {{name}}",
    newProject: "Nuovo progetto",
    add: "Aggiungi",
    limit:
      "Hai 64 progetti, il maggior numero di Amble mantiene. Eliminane uno per aggiungerne un altro.",
    none: "In nessun progetto",
    hint: "Il bot è elencato sotto ciascuno dei suoi progetti. Un progetto raggruppa i bot e non fornisce loro alcun accesso.",
  },
  replySpeed: {
    setting: "Mostra la velocità di risposta",
    hint: "Mostra i token al secondo sotto una risposta quando il software dell'agente lo segnala (Pi, OMP e OpenCode 2). Conservato su questo dispositivo.",
    value: "~{{rate}} tok/s",
    spoken: "Scritto a circa {{rate}} token al secondo",
  },
  connectionUsage: {
    backAt: "Di ritorno a {{time}}",
    used: "{{percentage}}% utilizzato",
  },
  quickAccess: {
    bar: "Barra di accesso rapido",
    home: "Casa",
    computers: "Computer",
    manageComputers: "Gestire i computer",
    account: "Account",
    signedIn: "Accesso effettuato",
    signedOut: "Non ho effettuato l'accesso",
    signIn: "Accedi",
    accountSettings: "Impostazioni dell'account",
    moreDestinations: "Altro",
    newChat: "Nuovi",
    projects: "Progetti",
  },
  cloudUsage: {
    title: "Amble Cloud utilizzo",
    runningTime: "Tempo di esecuzione",
    storage: "Magazzinaggio",
    storageHint: "Disco conservato ora, anche mentre i computer sono fermi.",
    hours: "{{used}} ore",
    hoursOfIncluded: "{{used}} di {{included}} ore incluse",
    gib: "{{used}}GiB",
    gibOfIncluded: "{{used}} di {{included}} GiB",
    percentUsed: "{{percent}}% utilizzato",
    lastDays: "Ultimi {{days}} giorni",
    rollingWindow:
      "Contato su una finestra temporale continua di {{days}} giorni, quindi non esiste una data di ripristino fissa. Il tempo di esecuzione diminuisce con l'invecchiamento.",
    unconfirmed:
      "Include il tempo senza interruzioni ancora confermate, ad esempio un computer in funzione adesso.",
    exhausted: "Le ore di funzionamento incluse sono esaurite.",
    updated: "Aggiornato {{time}}",
    noUsage: "Nessun utilizzo del cloud negli ultimi {{days}} giorni.",
    notIncluded: "Amble Cloud non è incluso nel tuo piano attuale.",
    loading: "Caricamento utilizzo cloud…",
    unavailable: "L'utilizzo del cloud non è disponibile al momento.",
    stale:
      "Aggiornamento non riuscito. Visualizzazione dell'ultimo utilizzo noto.",
    signedOut: "Accedi al tuo account Amble per vedere l'utilizzo del cloud.",
    signInAgain: "Accedi di nuovo per visualizzare l'utilizzo del cloud.",
    refresh: "Aggiorna",
    refreshLabel: "Aggiorna l'utilizzo del cloud",
    openCloud: "Apri Amble Cloud",
  },
  modelCatalogue: {
    costLow: "Costo inferiore",
    costHigh: "Costo più elevato",
    retiresOn: "Va in pensione {{date}}",
    retired: "Pensionato",
    remapped:
      "{{from}} è andato in pensione, quindi Amble sta utilizzando {{to}}.",
  },
  reactions: {
    react: "Aggiungi una reazione",
    remove: "Rimuove la tua reazione",
    yours: "La tua reazione: {{emoji}}",
    agents: "La reazione dell'agente: {{emoji}}",
    failed: "Impossibile salvare la tua reazione. Riprova.",
    names: {
      thumbsUp: "Pollice su",
      thumbsDown: "Pollice in giù",
      heart: "Cuore",
      laugh: "Ridere",
      surprised: "Sorpreso",
      sad: "Triste",
    },
  },
  computerControl: {
    line: "Questo agente controlla {{app}} su {{computer}}",
    lineNoComputer: "Questo agente controlla {{app}}",
    pill: "Controllo {{app}}",
    stopAction: "Smetti di controllare {{app}} su {{computer}}",
    stopActionNoComputer: "Smetti di controllare {{app}}",
    stop: "Interrompi",
    hint: "Interrompe il controllo del computer su questo computer. L'azione successiva sul desktop di ogni agente te lo chiede di nuovo.",
    failed: "Non potevo fermarlo. Riprova.",
  },
  appBadge: {
    title: "Distintivo dell'icona dell'app",
    mode: {
      unread: "Chat non lette",
      needsYou: "Ha bisogno solo di te",
      off: "Disattivato",
    },
    caption: {
      unread:
        "Conta le chat con una risposta che non hai visto o un'approvazione o una domanda che ti aspetta.",
      needsYou:
        "Conta le chat che necessitano del tuo input: approvazioni, domande e fallimenti invisibili.",
      off: "L'icona di Amble non mostra alcun numero.",
    },
    closed: {
      title: "Mentre Amble è chiuso",
      ios: "Gli avvisi di un computer aggiornano il numero. Altre modifiche e qualsiasi cosa con avvisi disattivati ​​vengono visualizzati quando si apre Amble.",
      android:
        "Android contrassegna l'icona mentre è in attesa un avviso. Il numero si aggiorna quando si apre Amble.",
    },
    blocked: {
      title: "Il numero non può essere mostrato",
      ios: "Consenti notifiche e badge per Amble nelle Impostazioni iOS.",
      android:
        "Questo launcher non mostra i numeri sulle icone delle app oppure le notifiche di Amble sono disattivate.",
    },
    oldHost:
      "Aggiorna Amble su questo computer in modo che i suoi avvisi possano aggiornare il numero.",
  },
  desktopKeyBar: {
    name: "Barra della tastiera",
    escape: "Fuga",
    tab: "Tab",
    enter: "Entra",
    up: "Freccia su",
    down: "Freccia giù",
    left: "Freccia sinistra",
    right: "Freccia destra",
    ctrl: "Ctrl",
    alt: "Alt",
    shift: "Spostare",
    meta: "Meta",
    modifierHint: "Si applica solo al tasto successivo.",
    metaHint:
      "Tasto Windows su Windows, Comando su Mac. Si applica solo al tasto successivo.",
    pending: "Chiave successiva: {{keys}}",
    paste: "Impasto",
    pasteLabel: "Incolla sul computer",
    pasteHint:
      "Invia il collegamento per incollare del computer. Incolla gli appunti del computer, non quelli di questo dispositivo.",
    more: "Altro",
    tools: "Strumenti da tastiera",
    toolsHint: "Tasti funzione, Home, Fine, Elimina e scorciatoie.",
    showKeyboard: "Mostra tastiera",
    hideKeyboard: "Nascondi tastiera",
    needsControl: "Prendi il controllo per utilizzare la barra della tastiera.",
    needsConnection:
      "La barra della tastiera è disponibile quando il desktop è connesso e pronto.",
    sendFailed:
      "Impossibile inviare l'input da tastiera. Riconnettiti per riprovare.",
    sendDenied:
      "La barra della tastiera non è disponibile. Controlla la connessione e controlla i permessi.",
  },
  recoveredDatabase: {
    title: "Amble ha recuperato i dati salvati",
    partial:
      "Amble non è riuscito a leggere il suo database, quindi ne ha avviato uno nuovo. Restaurato: {{restored}}. Impossibile leggere: {{unreadable}}.",
    nothing:
      "Amble non è riuscito a leggere il suo database, quindi ne ha avviato uno nuovo. Non è stato possibile leggere nulla nel vecchio file.",
    copy: "Una copia intatta si trova in {{path}}. Amble non lo elimina mai.",
  },
  helpCenter: {
    browseTopics: "Sfoglia gli argomenti",
    allTopics: "Tutti gli argomenti",
    expandAll: "Espandi le risposte",
    collapseAll: "Comprimi le risposte",
    articleCount: "Articoli: {{count}}",
    results: "Risultati: {{count}}",
    noResultsHint:
      "Prova una funzionalità o un'azione, ad esempio connetti, visualizza in anteprima, modella o pubblica.",
    recovery: "Se hai bisogno di aiuto",
    englishDetails:
      "Le guide dettagliate sono attualmente in inglese. Le risposte tradotte esistenti rimangono disponibili.",
    categories: {
      start: "Iniziare",
      connections: "Computer e accesso",
      projects: "Progetti e spazi di lavoro",
      agents: "IA e agenti",
      bot: "Bots e Spaces",
      apps: "Anteprime, condivisione e pubblicazione",
      files: "File, Git e terminali",
      activity: "Attività e orari",
      settings: "Impostazioni e componenti aggiuntivi",
      recovery: "Risoluzione dei problemi e supporto",
    },
    articles: {
      bot: {
        title: "Avvia una conversazione con uno specialista Bot.",
        text: "Bots sono gli agenti sempre attivi di Amble: assegna un compito a un agente e lui suddivide il lavoro e lo gestisce automaticamente in background. La pagina Bots è anche la visualizzazione specialistica e documentale di Amble. Uno specialista mantiene la sua identità, le istruzioni e i riferimenti autorizzati separati dall'attività digitata.",
        steps: [
          "Apri Bots dalla navigazione principale, quindi scegli uno specialista in BOTS. Il suo compositore di atterraggio utilizza il computer selezionato e le scelte di modello/profilo disponibili.",
          "Utilizza il segno più o la Nuova chat in linea della riga dello specialista per avviare la bozza della conversazione successiva di quello specialista. Il segno più accanto all'intestazione BOTS crea un nuovo specialista e ne apre invece le impostazioni.",
          "Assegna un nome a uno specialista nuovo o senza nome nelle sue impostazioni prima di avviare una chat. Rivedi le sue istruzioni, il modello e le scelte di riferimento senza scartare la bozza attuale.",
          "Digita la richiesta e Invia in modo esplicito. I suggerimenti suggeriti e le richieste di pagine preparate sono bozze finché non vengono inviate. Le chat recenti ritornano alle conversazioni esistenti.",
        ],
        recovery:
          "Se il modello, il computer o la concessione selezionati non sono disponibili, segui la relativa configurazione o la guida all'accesso. Il passaggio da uno specialista all'altro preserva le bozze e non interrompe il lavoro già in esecuzione sull'host.",
      },
      "bot-settings": {
        title: "Configura uno specialista e i suoi strumenti",
        text: "Le impostazioni specialistiche definiscono la guida e le destinazioni preferite. Le preferenze del dispositivo non sono autorizzazioni dell'host e la scelta di un modello non lo esegue.",
        steps: [
          "Apri le impostazioni dello specialista per modificarne il nome, le istruzioni, il Spaces autorizzato e la destinazione predefinita. Controlla lo specialista selezionato prima di salvare.",
          "Scegli un modello/profilo diretto disponibile per quello specialista. Esamina la richiesta di concessione del primo prompt durante la creazione della conversazione canonica.",
          "Nei controlli Strumenti di Bots, ispeziona gli strumenti registrati e le loro decisioni separate Abilitato e Chiedi prima. Gestisci strumenti registrati apre le impostazioni degli Strumenti esistenti del computer selezionato.",
        ],
        recovery:
          "Il supporto degli strumenti gestiti dipende dal provider e dalla sessione host corrente. Un passaggio salvato o uno strumento rilevato non dimostra l'applicazione né stabilisce una sottoscrizione a un evento. Le normali autorizzazioni per la shell, la rete e il desktop del provider mantengono i propri controlli.",
      },
      spaces: {
        title: "Organizza Spaces e pagine",
        text: "Spaces organizza le Bots pagine e la loro gerarchia. Le note locali sono dati del dispositivo e rimangono indipendenti dall'accesso al cloud; non vengono condivisi automaticamente con un computer.",
        steps: [
          "Aprire Spaces in Bots e selezionare Space. Utilizza i controlli di ricerca, ordinamento e griglia/elenco esistenti per trovare una pagina o creare una pagina nella gerarchia prevista.",
          "Apri una pagina nell'editor focalizzato. Modifica il suo ricco contenuto o la sua fonte utilizzando i controlli disponibili e conserva qualsiasi avviso di salvataggio o conflitto prima di uscire.",
          "Utilizza una conversazione sulla pagina quando vuoi che un agente lavori con quella pagina. Esamina le referenze selezionate e la richiesta preparata prima dell'invio.",
          "Utilizza l'esportazione Markdown della pagina o il backup/importazione della copia del dispositivo revisionato delle impostazioni Bots quando hai bisogno di una copia. I dati del dispositivo importati non trasmettono l'accesso all'host.",
        ],
        recovery:
          "Se il salvataggio fallisce, mantieni aperto l'editor e utilizza la possibilità di riprovare, esportare o ripristinare i conflitti. Una pagina locale visibile non è la prova che un computer l'ha ricevuta.",
      },
      "bot-pages": {
        title: "Collega un Space e condividi una pagina",
        text: "Il collegamento di un Space crea metadati Space vuoti sul computer selezionato. Solo una condivisione esplicita trasferisce una pagina; le bozze locali e le versioni per computer possono quindi differire.",
        steps: [
          "Utilizzare l'azione di collegamento al computer di Space e verificare il computer desiderato e Space. Per le azioni dell'host sono necessari la connessione e l'accesso corrente.",
          "Scegli esplicitamente l'azione Condividi della pagina quando desideri che la pagina venga trasferita. Esaminare la pagina e qualsiasi concessione di lettura/scrittura tramite il proprietario esistente.",
          "Quando le versioni del dispositivo e del computer sono in conflitto, apri il confronto, esamina entrambe le bozze e conferma la versione desiderata. Mantieni la revisione esatta e l'associazione Space mostrate dalla recensione.",
          "Esamina le proposte della pagina agente prima di approvare le modifiche. Una risposta di revisione persa o scaduta deve essere esaminata attraverso la sua identità di ripristino conservata anziché riprodotta come una nuova modifica.",
        ],
        recovery:
          "Aggiorna preserva le bozze locali sporche. Una lettura offline o negata non costituisce prova che una pagina condivisa sia stata eliminata. Riconnettiti o chiedi al proprietario, quindi controlla le versioni correnti prima di sovrascrivere.",
      },
      "bot-knowledge": {
        title: "Rivedere ricordi e proposte di apprendimento",
        text: "Bots' L'utilità Ricordi e ricerca mostra la conoscenza autorizzata per la conversazione selezionata. I ricordi e le preferenze di apprendimento sono limiti; l'host possiede l'accesso e l'esecuzione effettivi.",
        steps: [
          "Apri Ricordi e ricerca e seleziona il computer, la conversazione e lo specialista desiderati. Controlla il contesto esatto prima di leggere o modificare un ricordo.",
          "Utilizzare azioni esplicite di modifica, salvataggio o richiamo della memoria. Recall prepara una richiesta non inviata; non invia silenziosamente un prompt.",
          "Esamina le prove di apprendimento acquisite e la proposta immutabile prima di approvare un ricordo o un'abilità. L'apertura di un brief di progetto o di una revisione dell'importazione di competenze non ne comporta il salvataggio né l'installazione.",
          "Utilizza i controlli Salva, Anteprima e Applica esistenti nel proprietario della destinazione. La pubblicazione di una competenza approvata è un'azione di revisione separata dalla raccolta di prove.",
        ],
        recovery:
          "Per revisioni obsolete, perdita di accesso o scrittura incerta, conserva la bozza e controlla lo stato host corrente prima di riprovare. L'abilitazione dell'apprendimento successivo non registra retroattivamente la cronologia delle conversazioni precedenti.",
      },
      "bot-research": {
        title: "Eseguire o preparare la ricerca Bots.",
        text: "La ricerca conserva la domanda, i record della fonte citata, i limiti e il risultato effettivo con la conversazione selezionata. Opening Research non avvia alcun modello, servizio di ricerca o monitoraggio.",
        steps: [
          "Apri Ricordi e ricerche > Ricerca. Inserisci la domanda ed esamina eventuali query pubbliche, fonti URL e attivazione della memoria.",
          "Laddove il corridore dedicato sia supportato, seleziona il suo modello di ricerca ammissibile e un servizio di ricerca registrato esistente. Questa scelta è indipendente dal modello ordinario di chat dello specialista.",
          "Utilizza Esegui in modo esplicito o Prepara in chat per organizzare una richiesta non inviata attraverso la conversazione esistente. Gestisci servizio di ricerca apre il normale proprietario della configurazione Strumenti dell'host.",
          "Leggi il brief acquisito, i titoli/URL/estratti delle fonti, le limitazioni e gli esiti parziali, falliti o annullati. I riferimenti alle fonti sono prove riportate, non una garanzia indipendente che ogni affermazione sia corretta.",
        ],
        recovery:
          "Se la ricerca nativa non è disponibile, utilizzare le URL pubbliche esplicite offerte o la guida alla configurazione. Il rilevamento degli strumenti da solo non crea una sottoscrizione di eventi continua o un servizio di monitoraggio. I risultati sconosciuti vengono ispezionati e non rieseguiti automaticamente su un altro modello.",
      },
      tools: {
        title: "Scegli Strumenti o Strumenti dell'area di lavoro",
        text: "Strumenti e prompt contiene strumenti MCP per computer, strumenti Amble e istruzioni per l'agente. Gli strumenti dell'area di lavoro nativa sono una schermata dell'area di lavoro separata.",
        steps: [
          "Apri Impostazioni > computer selezionato > Strumenti e istruzioni. Aggiungi o modifica strumenti salvati, incolla una configurazione o testa la connessione di uno strumento salvato.",
          "Sotto gli strumenti salvati, Amble Strumenti contiene l'accesso a più computer, le istruzioni dell'agente, gli strumenti del browser, l'uso del computer, le richieste di metadati e le competenze. Per la configurazione di sola lettura GitHub o Linear e le UI degli strumenti salvate, aprire la pagina Connessioni del computer ed esaminare la configurazione, il supporto del fornitore e l'attendibilità prima di salvare.",
          "Utilizza gli strumenti dell'area di lavoro per attività, schede, ambienti e pulizia nativi laddove l'host li supporta. Selezionare esplicitamente un'area di lavoro consentita; questa selezione non modifica l'area di lavoro attiva.",
          "Strumenti dell'area di lavoro Aggiungi apre il modulo di connessione, stato o ricetta esistente; non salva, non esegue un comando né concede l'accesso.",
        ],
        recovery:
          "La configurazione dell'agente MCP non stabilisce una connessione nativa Jira/Linear. Gli host offline, negati e non supportati hanno un ripristino diverso; utilizzare lo stato mostrato dalla funzione effettiva.",
      },
      tasks: {
        title: "Utilizzare le attività Jira o Linear.",
        text: "Native Task utilizza le connessioni Jira o Linear salvate del computer selezionato. È separato dall'impostazione di sola lettura MCP dell'agente e la selezione del progetto/team del fornitore rimane all'interno di Attività.",
        steps: [
          "Apri Strumenti dell'area di lavoro > Attività, dove offerto. Utilizza Aggiungi per aprire il modulo di connessione nativa esistente, quindi completa la sua configurazione esplicita e salva il flusso.",
          "Quando l'host online e l'accesso in scrittura/gestione sono qualificati ed è configurata un'origine nativa Jira o Linear, aprire Attività dal menu Area di lavoro + o dal pannello Nuova scheda in una delle modalità Interfaccia.",
          "Scegli il progetto/team di origine e fornitore in Attività. Leggi l'elenco dei problemi e i dettagli, quindi esamina qualsiasi azione di creazione, modifica, transizione o area di lavoro collegata al problema prima dell'invio.",
          "Per un'operazione del provider in sospeso o incerta, ispezionare il registro delle operazioni conservate e il ripristino. Non creare problemi o connessioni duplicati per sostituire un risultato sconosciuto.",
        ],
        recovery:
          "Le fonti sono attualmente di ambito informatico; Amble non deduce una connessione da progetto a tracker dall'area di lavoro corrente. Se Attività è assente, controlla i metadati di origine nativi, la funzionalità dell'host, la connessione e le autorizzazioni.",
      },
      board: {
        title: "Pianificare il lavoro con la lavagna dell'area di lavoro",
        text: "La scheda tiene traccia dello stato di pianificazione manuale del progetto. Lo stato o la nota di avanzamento di una scheda non prova che un agente, uno script, un test o un'attività collegata siano stati completati.",
        steps: [
          "Aprire Strumenti dell'area di lavoro > Scheda dell'area di lavoro per l'area di lavoro/progetto desiderato. Utilizza Aggiungi per evidenziare il modulo di stato Aggiungi esistente quando desideri una nuova colonna.",
          "Utilizza lo stato di una carta, Sposta su/Sposta giù, nota di avanzamento e controlli Apri. Non assegnato mantiene la nota di avanzamento memorizzata quando una carta non ha una colonna di stato.",
          "Utilizzare le azioni esplicite Rinomina, Sposta a sinistra/destra o Elimina colonna. L'eliminazione di uno stato non vuoto richiede la selezione di uno stato sostitutivo.",
          "Se supportato, attiva Collega aggiornamenti attività, quindi Controlla attività collegate. Scegli una transizione e conferma la sua revisione prima di aggiornare l'attività collegata; la sola modifica di una colonna della scheda non esegue la transizione del fornitore.",
        ],
        recovery:
          "In caso di conflitto di revisione, mantieni la nota locale e rivedi lo snapshot dell'host aggiornato prima di salvare nuovamente. Un aggiornamento dell'attività collegata non riuscito lascia lo stato della scheda invariato.",
      },
      environments: {
        title: "Esaminare ed eseguire una ricetta per l'ambiente di lavoro",
        text: "Gli ambienti gestiscono una ricetta esplicita dell'area di lavoro e il relativo runtime. Richiede la capacità host corrente e l'autorità di gestione/scrittura; semplicemente aprendo il pannello non si fornisce nulla.",
        steps: [
          "Aprire Strumenti dell'area di lavoro > Ambiente di sviluppo per il computer, il progetto e l'area di lavoro desiderati. Aggiungi rivela l'editor di ricette esistente.",
          "Modifica e convalida la ricetta JSON effettiva, salva tramite il suo proprietario e richiedi una revisione del comando. La modifica invalida la vecchia recensione; non valido JSON non può inviare una ricetta valida precedente.",
          "Leggi l'esatto comando rivisto e utilizza Esegui comando rivisto solo quando ne intendi l'effetto. La revisione in sé non esegue nulla.",
          "Utilizzare le azioni esplicite Connetti o Apri area di lavoro dell'ambiente dopo un risultato di runtime confermato. Le Amble connessioni salvate e la SSH autenticazione/revisione della chiave host mantengono i proprietari esistenti.",
        ],
        recovery:
          "Per una risposta persa, Aggiorna e controlla il runtime. Riprovare l'invio del comando rivisto riutilizza l'identità di revisione/operazione originale quando offerta; Distruggere conserva la sua conferma distruttiva. Non avviare automaticamente una creazione sostitutiva.",
      },
      cleanup: {
        title: "Esaminare la pulizia dell'area di lavoro",
        text: "La pulizia dell'area di lavoro analizza ed esamina i candidati tramite il proprietario host esistente. Un elenco di candidati non consente di archiviare o rimuovere il lavoro attivo.",
        steps: [
          "Apri Strumenti dell'area di lavoro > Pulizia dell'area di lavoro per il progetto desiderato. Controlla il computer corrente, il progetto e i motivi di protezione.",
          "Esegui la scansione offerta, controlla i dettagli del candidato e seleziona solo il lavoro che intendi ripulire.",
          "Esamina gli esatti effetti proposti e completa la conferma dell'archivio esistente. Mantieni il lavoro attivo, le bozze e le risorse protette con i proprietari esistenti.",
        ],
        recovery:
          "Se l'ambito, l'accesso o lo stato del candidato cambiano, aggiorna e rivedi di nuovo. La pulizia prevede un'azione Apri anziché un modulo Aggiungi e non è un flusso di lavoro di unione o eliminazione automatica dei rami.",
      },
      overview: {
        title: "Come funziona Amble.",
        text: "Amble collega il lavoro di progetto, le conversazioni AI e le app live. Un computer ospita file e processi; un dispositivo connesso mostra l'opera che il suo proprietario ti ha consentito di utilizzare.",
        steps: [
          "Inizia in Progetti. Scegli un computer, quindi un progetto o un'app condivisa. Controllare il nome del computer prima di aprire o modificare lavoro.",
          "Apri uno spazio di lavoro per tenere insieme una conversazione e le sue opinioni di supporto. Sul desktop, l'app e la conversazione possono apparire una accanto all'altra; i layout compatti forniscono un modo per passare da uno all'altro.",
          "Chiedi una modifica a un agente, utilizza un terminale o avvia un'anteprima dell'app. Si tratta di azioni separate: l'apertura di un progetto o la lettura della Guida non avvia un agente o un'app.",
          "Controlla il risultato prima di condividere un invito o pubblicare una liberatoria. Un processo in esecuzione da solo non stabilisce che un'app funzioni.",
        ],
        recovery:
          "Nuovo in Amble? Apri la procedura dettagliata opzionale di seguito. Puoi chiuderlo e tornare al tuo lavoro; le scelte di configurazione esplicite sono gestite dalle impostazioni esistenti.",
      },
      navigation: {
        title: "Orientarsi Amble",
        text: "Progetti è il luogo in cui trovare progetti e app condivise. L'attività ti aiuta a tornare al lavoro che richiede attenzione. Le impostazioni distinguono questo dispositivo da un computer selezionato.",
        steps: [
          "Utilizza la ricerca di progetti e i relativi filtri di computer o di progetto per trovare lavoro. Se manca un elemento salvato, controlla i filtri e la visualizzazione del lavoro archiviato prima di creare un altro progetto.",
          "Apri la conversazione, l'app o la scheda di supporto di un'area di lavoro. In Semplificato, apri Strumenti per sviluppatori per controlli avanzati dell'area di lavoro; Completo mantiene visibili più controlli.",
          "Su un telefono, utilizza il menu principale per tornare a Progetti e alle azioni File o strumenti dell'area di lavoro per supportare le visualizzazioni. L'anteprima dell'app ha il proprio ritorno all'Agente.",
          "Utilizzare il ? menu per Guida, note sulla versione, diagnostica e segnalazione dei problemi. Le scorciatoie da tastiera vengono visualizzate sui dispositivi che le supportano.",
        ],
        recovery:
          "Cambiare vista non significa interromperne il lavoro. Utilizza l'azione di arresto dell'app, dell'agente o del terminale quando intendi terminarla.",
      },
      interface: {
        title: "Scegli Semplificato o Completo",
        text: "Impostazioni > Aspetto > Interfaccia modifica la quantità di dettagli dell'area di lavoro mostrati su questo dispositivo. Non concede l'accesso allo sviluppo né modifica le autorizzazioni del computer connesso.",
        steps: [
          "Scegli Semplificato per passare dai Progetti alla conversazione, all'anteprima e alla condivisione, con gli strumenti per sviluppatori disponibili tramite un'informativa.",
          "Scegli Completo per uno spazio di lavoro più denso e i suoi strumenti di supporto visibili. Le presentazioni Both utilizzano le stesse destinazioni di pubblicazione supportate dall'host.",
          "Utilizza Aspetto e layout per regolare l'interfaccia, la larghezza del contenuto e le preferenze del riquadro. Le scelte salvate appartengono ai controlli delle impostazioni esistenti.",
        ],
        recovery:
          "Un'azione mancante potrebbe richiedere un computer connesso, una funzionalità o un'autorizzazione applicabile. La modifica dell'interfaccia non può soddisfare tali requisiti.",
      },
      account: {
        title: "Ho bisogno di un account Amble?",
        text: "Il lavoro locale e le connessioni dirette al computer esistenti possono essere utilizzati senza un account Amble. Un account Amble e un account di un fornitore di intelligenza artificiale hanno scopi diversi.",
        steps: [
          "In una nuova installazione, utilizza le opzioni di accesso disponibili o scegli Continua senza un account. Potrai tornare alle impostazioni dell'account in un secondo momento.",
          "Gestisci il tuo account Amble in Impostazioni > Account. Dopo l'accesso tramite e-mail, seleziona i computer che intendi associare e utilizza Associa e continua oppure Continua senza un nuovo abbinamento.",
          "Configura l'accesso o la chiave di un fornitore di codifica nelle impostazioni AI e agenti del computer selezionato. L'accesso a Amble non implica l'accesso a tutti i provider di intelligenza artificiale.",
        ],
        recovery:
          "I servizi supportati da account possono avere requisiti di accesso e di piano specifici. Se il servizio account non è disponibile, utilizza il lavoro locale supportato e il ripristino mostrato da tale servizio.",
      },
      walkthrough: {
        title: "Apri o esci dalla procedura dettagliata opzionale",
        text: "La procedura dettagliata è un'introduzione facoltativa e una guida alla configurazione. È disponibile da Guida e da Impostazioni > Supporto > Informazioni > Apri guida.",
        steps: [
          "Scegli la procedura dettagliata facoltativa di seguito se desideri ricevere assistenza. La prima sessione Progetti può anche offrire Hai bisogno di una procedura dettagliata?. La visualizzazione dell'offerta non apre la guida.",
          "Leggi le lezioni al tuo ritmo. Connessione, autorizzazioni, denominazione del computer e configurazione dell'agente utilizzano i controlli esistenti, ove applicabile.",
          "Scegli Passa al video per raggiungere la lezione finale, se offerta. La riproduzione del video è esplicita e rimangono disponibili istruzioni scritte.",
          "Scegli Chiudi guida per uscire o Apri Amble alla fine per tornare ai normali progetti o all'avvio del lavoro selezionato.",
        ],
        recovery:
          "Se non è possibile caricare la guida, utilizzare l'azione Riprova o Chiudi guida. La chiusura non annulla le scelte di configurazione salvate esplicitamente.",
      },
      connect: {
        title: "Collega un computer",
        text: "Collega il computer a cui appartiene il progetto o l'app che desideri utilizzare. Una voce del computer salvata è separata da una connessione attualmente funzionante.",
        steps: [
          "In Progetti, scegli Connetti o Aggiungi un computer. Scegli uno dei metodi di connessione disponibili su questo dispositivo.",
          "Segui il flusso di abbinamento, indirizzo o invito di quel metodo. Confermare il computer desiderato prima di accettare una richiesta di accoppiamento o accesso.",
          "Dopo la connessione, scegli un progetto consentito o un'app condivisa. Il solo accoppiamento non garantisce la modifica del progetto, i terminali o il controllo dell'intero desktop.",
        ],
        recovery:
          "Se il computer è offline, apri Amble lì e controlla le impostazioni di connessione e la rete. Mantieni la connessione salvata durante l'indagine; una disconnessione temporanea non richiede l'eliminazione.",
      },
      "connection-methods": {
        title: "Scegli un metodo di connessione",
        text: "Il flusso Connect offre i metodi supportati dal tuo dispositivo e dal computer selezionato. La disponibilità può variare tra desktop, telefono e browser.",
        steps: [
          "Per un computer nelle vicinanze, utilizzare il rilevamento della rete locale offerto o il flusso di indirizzi diretto. Mantieni entrambi i dispositivi su una rete che consenta loro di raggiungersi tra loro.",
          "Per un invito, aprire il collegamento fornito o scansionare il relativo codice QR e completare la conferma visualizzata. Gli inviti concedono solo l'accesso descritto dal proprietario.",
          "Per un computer con account, accedi all'account desiderato e seleziona i computer da associare. Un accoppiamento fallito rimane disponibile per un nuovo tentativo.",
          "Utilizza un'opzione avanzata di socket, pipe o SSH solo quando il dispositivo corrente lo offre e hai la destinazione corretta. Questi sono metodi di connessione, non concessioni di autorizzazioni.",
        ],
        recovery:
          "Un metodo di rilevamento non supportato è diverso da una ricerca che non ha trovato computer. Segui la limitazione visualizzata e scegli un altro metodo supportato.",
      },
      reconnect: {
        title: "Riconnettere un computer offline",
        text: "Un computer offline non può fornire dati aggiornati sul progetto, video dell'app o risposte dell'agente. Le voci salvate potrebbero ancora mostrare le ultime informazioni conosciute.",
        steps: [
          "Controlla il nome del computer e lo stato della connessione in Progetti o in Impostazioni > Connessioni del computer selezionato.",
          "Assicurati che Amble sia in esecuzione sul computer, che sia attivo e che entrambe le estremità abbiano accesso alla rete. Riconnettiti utilizzando l'azione disponibile della connessione salvata.",
          "Se una rete, un indirizzo o un percorso di inoltro sono cambiati, rivedere i dettagli della connessione salvati. Utilizzare il nuovo tentativo dell'errore o la guida alla connessione prima di creare un altro abbinamento.",
          "Una volta riconnesso, aggiorna la vista interessata e confermane lo stato. Una connessione ripristinata non dimostra di per sé che un'anteprima interrotta o un'attività non riuscita sia stata riavviata.",
        ],
        recovery:
          "Se l'accesso è stato revocato, la riconnessione non potrà ripristinarlo. Chiedi al proprietario del computer o dell'app il nuovo accesso appropriato.",
      },
      viewer: {
        title: "Cosa può fare un visualizzatore solo app?",
        text: "L'accesso solo alle app ti consente di utilizzare app condivise esplicitamente. Non fornisce file di origine, agenti, terminali, impostazioni host o accesso all'intero desktop.",
        steps: [
          "Apri un'app condivisa da Projects o riscatta l'invito all'app Condividi del proprietario.",
          "Utilizza i controlli di input e navigazione disponibili nell'app. L'accesso solo alle app non include file di origine, agenti, terminali, impostazioni host o accesso all'intero desktop.",
          "Se devi modificare un progetto o utilizzare la chat dell'agente, chiedi al proprietario del computer l'accesso per lo sviluppo a quel progetto.",
        ],
        recovery:
          "Se l'app scompare o l'accesso viene negato, chiedi al proprietario di verificare la condivisione e la disponibilità in anteprima. Le modifiche all'interfaccia e un altro abbinamento non ampliano la concessione della sola app.",
      },
      access: {
        title:
          "Comprendere l'accesso del proprietario, dello sviluppatore e dell'app",
        text: "Connessione, abbinamento e autorizzazione sono separati. Il computer possiede le decisioni di accesso, inclusi i progetti e le app condivise che un dispositivo può utilizzare.",
        steps: [
          "Verifica di essere connesso al computer desiderato e di utilizzare il progetto o l'app condivisa prevista.",
          "Per il lavoro di sviluppo, chiedere al proprietario di concedere l'accesso richiesto al progetto esplicito. Un progetto consentito non autorizza tutte le cartelle del computer.",
          "Gestisci gli inviti e l'accesso ai dispositivi nella condivisione esistente e nei controlli dei dispositivi attendibili. Conferma l'ambito prima di creare o accettare un invito.",
          "Quando rimuovi l'accesso, utilizza l'azione di revoca del proprietario della concessione. La revoca pone fine alle sessioni interessate; è diverso dal chiudere semplicemente una vista sul tuo dispositivo.",
        ],
        recovery:
          "Per un'azione negata, chiedi al proprietario di rivedere la concessione richiesta. Non incollare mai token o dettagli di invito privato in un problema pubblico.",
      },
      project: {
        title: "Scegli o aggiungi un progetto",
        text: "Un progetto identifica l'origine e l'app su un particolare computer. Uno spazio di lavoro è un luogo in cui lavorare all'interno di quel progetto.",
        steps: [
          "In Progetti, seleziona il computer e un progetto che sei autorizzato a utilizzare. Controlla entrambi i nomi prima di modificarli.",
          "Scegli Aggiungi un progetto per utilizzare la cartella, clonare o importare i metodi offerti da quel computer. Selezionare la destinazione prevista e seguire la convalida prima di confermare.",
          "Apri il progetto e scegli uno spazio di lavoro esistente o iniziane uno nuovo. I progetti, le cartelle e gli spazi di lavoro esistenti sono scelte separate.",
        ],
        recovery:
          "Per un progetto mancante, controlla i filtri del computer e dei progetti, il lavoro archiviato e lo stato della connessione. In caso di autorizzazione mancante, chiedi al proprietario del computer invece di spostare i file all'esterno del progetto approvato.",
      },
      workspace: {
        title:
          "Utilizza conversazioni e visualizzazioni di supporto dell'area di lavoro",
        text: "Uno spazio di lavoro mantiene insieme la conversazione e le visualizzazioni di supporto. Il progetto, il computer e l'albero di lavoro determinano su quali file e processi vengono influenzate le azioni.",
        steps: [
          "Apri l'area di lavoro da Progetti. Controlla il contesto del computer, del progetto e del ramo o dell'albero di lavoro prima di chiedere modifiche.",
          "Utilizza la scheda esistente dell'area di lavoro o il menu Strumenti per aprire File, Modifiche, un terminale, un'anteprima o un pannello plug-in disponibile.",
          "Su un ampio schermo, disponi le visualizzazioni di supporto accanto alla conversazione. Sugli schermi compatti, cambia visualizzazione e utilizza i controlli di ritorno per tornare indietro.",
          "Prima di chiudere o interrompere qualsiasi cosa, distingui un riquadro di conversazione dal suo agente in esecuzione e una scheda terminale dal suo processo. Seguire la conferma visualizzata quando il lavoro è attivo.",
        ],
        recovery:
          "Se una vista appartiene a un altro computer o area di lavoro, tornare all'area di lavoro desiderata prima di continuare. Non interpretare una vecchia vista visibile come dati appena caricati.",
      },
      "workspace-start": {
        title: "Inizia con Chat, Anteprima o Terminale",
        text: "La schermata Nuovo separa la scelta di una modalità di avvio dal suo avvio. La selezione di una modalità o di un profilo terminale non invia un messaggio né avvia un processo.",
        steps: [
          "Scegli il computer desiderato e proietta nella schermata Nuovo, quindi apri il selettore di avvio.",
          "Scegli Chat per utilizzare il compositore, Anteprima per utilizzare l'azione di avvio dell'anteprima o una voce Terminale per utilizzare il terminale predefinito o un profilo CLI configurato.",
          "Per le modifiche al profilo del terminale, seleziona Gestisci profili nella parte inferiore della sezione Terminale. I profili appartengono al computer selezionato.",
          "Esamina il target selezionato e utilizza l'azione primaria esplicita della modalità. Gli errori di configurazione e autorizzazione rimangono del proprietario esistente dell'azione.",
        ],
        recovery:
          "Se una modalità non è disponibile, controlla le capacità dell'host selezionato e la configurazione richiesta. Conserva una bozza del compositore incompiuta mentre risolvi la configurazione.",
      },
      archive: {
        title: "Chiudi o archivia il lavoro",
        text: "La chiusura di un riquadro, l'archiviazione del lavoro e l'eliminazione dei file di progetto hanno effetti diversi. Utilizza l'azione che corrisponde a ciò che intendi interrompere o rimuovere.",
        steps: [
          "Utilizza Chiudi per rimuovere un riquadro di conversazione aperto quando desideri modificare il layout. Il lavoro in corso dell'agente e le relative bozze mantengono il proprietario esistente.",
          "Utilizza Archivio dall'area di lavoro o dal menu del bambino gestito per spostarlo fuori dall'elenco attivo. Seguire l'eventuale conferma dell'agente in esecuzione prima di accettare.",
          "Apri il lavoro archiviato da Progetti per trovare il lavoro conservato. Controllare il computer e i filtri corretti se non sono immediatamente visibili.",
        ],
        recovery:
          "Leggi attentamente le conferme distruttive. L'archiviazione non è un'unione Git, un backup del file system o l'autorizzazione a eliminare un ramo o una directory di progetto.",
      },
      chat: {
        title: "Chiedi a un agente un cambiamento",
        text: "Il computer selezionato esegue l'agente di codifica e fornisce i provider e i modelli disponibili. Un prompt può condividere il contenuto del progetto selezionato con quel fornitore.",
        steps: [
          "Apri la conversazione del progetto previsto. Descrivi il risultato che desideri, il contesto di riferimento ed eventuali vincoli.",
          "Scegli un agente, un modello e una modalità attività disponibili. Configura i provider mancanti nelle Impostazioni > AI e agenti del computer selezionato.",
          "Esamina gli allegati e il contesto del progetto, quindi inviali in modo esplicito. Rispondere a qualsiasi richiesta di autorizzazione o approvazione tramite i controlli visualizzati.",
          "Leggi la risposta finale, esamina i file modificati e prova il comportamento dell'app interessato. Un turno di agente completato non è un test positivo o un rilascio pubblicato.",
        ],
        recovery:
          "Per una richiesta non riuscita, conserva la conversazione e i dettagli diagnostici. Controlla la disponibilità del provider, la disponibilità del modello, la connessione e la quota prima di riprovare.",
      },
      ai: {
        title: "Scegli il software AI e le connessioni del modello",
        text: "Il software di codifica, le connessioni del modello e il routing sono impostazioni correlate ma distinte. Un agente installato necessita ancora di una connessione al modello utilizzabile.",
        steps: [
          "Apri le Impostazioni > AI e agenti del computer selezionato. Utilizza il software agente per controllare gli strumenti e i profili supportati.",
          "Utilizzare Connessioni per account o chiavi del provider. Segui l'accesso del provider o la configurazione della chiave; mantenere le credenziali fuori da chat, screenshot e segnalazioni pubbliche.",
          "Torna dal compositore e scegli un agente e un modello disponibili. Utilizzare Utilizzo per controllare i report effettivamente forniti dal provider.",
        ],
        recovery:
          "Un elenco di catalogo o una credenziale salvata non dimostra che l'inferenza sia pronta. Seguire l'errore di autenticazione, installazione, funzionalità o servizio segnalato.",
      },
      models: {
        title: "Trova modelli e impostazioni di routing",
        text: "Il compositore mostra i modelli messi a disposizione dal computer e dal provider selezionati. I controlli di routing avanzati appartengono alle impostazioni AI e agenti esistenti.",
        steps: [
          "Apri il selettore del modello e cerca nell'elenco disponibile. Prima di inviare, controlla il provider selezionato, il modello ed eventuali opzioni di ragionamento o modalità supportate.",
          "Per un modello mancante, controlla la connessione al provider e la selezione del modello abilitata. Un nome che appare in un catalogo non stabilisce l'accesso al tuo account.",
          "Nella versione completa, utilizza Routing per Provider e chiavi, Modelli e percorsi, Attività e Impostazioni. Conserva le selezioni esplicite quando abiliti modelli aggiuntivi.",
        ],
        recovery:
          "Se un percorso o un modello fallisce, utilizza l'errore effettivo e i controlli di configurazione. Non riprovare aggiungendo chiavi salvate duplicate o pubblicando credenziali archiviate.",
      },
      permissions: {
        title:
          "Rispondere alle approvazioni e alle autorizzazioni degli agenti",
        text: "Un agente può richiedere l'approvazione prima di un'azione protetta. La lettura di una richiesta, la modifica della presentazione o l'associazione di un dispositivo non approvano tale azione.",
        steps: [
          "Leggere l'azione richiesta, il progetto e l'ambito del computer. Ispezionare qualsiasi comando o file interessato fornito dalla superficie di approvazione.",
          "Approva solo quando l'operazione descritta corrisponde al tuo intento oppure negala e spiega il cambiamento necessario nella conversazione.",
          "Utilizza il proprietario delle impostazioni esistente per modifiche permanenti delle autorizzazioni. Un'approvazione una tantum e una policy salvata possono avere ambiti diversi.",
        ],
        recovery:
          "Se un'autorizzazione non è disponibile per il tuo dispositivo, chiedi al proprietario del computer. Un controllo nascosto o un agente in esecuzione non costituisce prova di autorizzazione.",
      },
      "task-modes": {
        title: "Scegli una modalità di attività",
        text: "Le modalità attività modificano il modo in cui Amble organizza una richiesta dell'agente. Si applicano comunque la disponibilità del modello, le approvazioni, i limiti configurati e le autorizzazioni dell'host.",
        steps: [
          "Apri il menu della modalità attività accanto al compositore e scegli una modalità supportata dal computer e dall'agente correnti.",
          "Utilizza Multitasking quando desideri che attività secondarie utili siano delegate agli agenti secondari. Tenta la delega anche sulle richieste successive, rispetta un conteggio esplicito dei lavoratori e riutilizza le assegnazioni esistenti per i follow-up.",
          "Se la delega è bloccata, controlla lo strumento segnalato, l'autorizzazione o il limite di capacità e il conteggio dei lavoratori confermato. I lavoratori richiesti e i lavoratori in esecuzione sono diversi.",
          "Manager fa parte dell'app e ha la propria pagina e conversazioni. Non concede autorizzazioni di esecuzione o provider.",
        ],
        recovery:
          "Le scelte salvate e le conversazioni esistenti vengono conservate. L'host decide comunque capacità, autorizzazione e approvazione.",
      },
      subagents: {
        title: "Segui il lavoro del subagente",
        text: "I subagenti mostrano i bambini creati dalla chat corrente, inclusi i bambini tra computer. Non è una directory di ogni agente su ogni computer.",
        steps: [
          "Apri Subagenti nella conversazione corrente e seleziona un bambino per leggerne il lavoro. I computer offline vengono omessi da questo elenco.",
          "Utilizza la conversazione principale per inviare il lavoro di follow-up tramite il proprietario dell'assegnazione esistente invece di creare un'assegnazione duplicata non correlata.",
          "Scegli Chiudi per il riquadro di conversazione aperta di un bambino quando desideri solo modificare il layout. Scegli Archivia per un bambino gestito quando intendi archiviarlo e segui la conferma del lavoro in corso.",
        ],
        recovery:
          "Per un computer offline, utilizza la connessione salvata e i controlli di ripristino. La chiusura del riquadro di conversazione di un bambino non annulla il lavoro in corso del bambino.",
      },
      usage: {
        title: "Comprendere l'utilizzo e le quote",
        text: "I report sull'utilizzo dipendono dal provider connesso e dal servizio dell'account. I report mancanti, i saldi e i conteggi delle richieste rimanenti descrivono cose diverse.",
        steps: [
          "Apri Utilizzo dalla barra laterale o dalle impostazioni AI e agenti del computer selezionato. Controlla quale conto, fornitore e periodo di riferimento descrive il valore visualizzato.",
          "Confronta un piano o un'indennità mostrata in Impostazioni con l'utilizzo riportato per lo stesso account e periodo prima di cambiare fornitore o modello.",
          "Per una quota o un errore di autenticazione, seguire il ripristino dell'account o del provider esistente. Una richiesta fallita può avere un esito di ammissione diverso da una richiesta completata.",
        ],
        recovery:
          "Per i report non disponibili, riconnettiti o utilizza i controlli dell'account supportati dal provider. Non dedurre mai l'indennità rimanente da una vecchia conversazione o da un servizio non configurato.",
      },
      preview: {
        title: "Avvia e utilizza l'anteprima dell'app",
        text: "Un'anteprima esegue l'app configurata del progetto sul suo computer e consente a un dispositivo autorizzato di interagire con essa. I cicli di vita dell'agente e dell'app sono indipendenti.",
        steps: [
          "Apri il progetto o l'area di lavoro desiderata, scegli l'app o l'azione di anteprima e utilizza Avvia anteprima quando offerto.",
          "Segui le indicazioni di configurazione mancanti per rivedere i comandi di avvio e la destinazione dell'app. L'avvio di un processo non garantisce che l'app sia pronta.",
          "Utilizza l'app quando l'anteprima segnala che è disponibile. Sul desktop, l'avvio in anteprima può posizionare l'app e i relativi terminali di avvio accanto alla conversazione.",
          "Arresta l'app con i suoi controlli di anteprima o arresta l'agente con i suoi controlli di conversazione, a seconda del lavoro che intendi terminare.",
        ],
        recovery:
          "In caso di avvio non riuscito, controllare il terminale di avvio e il nuovo tentativo di errore o la guida alla configurazione. Gli utenti che utilizzano solo l'app devono chiedere al proprietario di avviare o riparare l'app condivisa.",
      },
      "preview-controls": {
        title: "Esplora l'app e controlla l'anteprima",
        text: "La presentazione in anteprima, la navigazione nell'app e i controlli del processo hanno effetti separati. Mantieni visibile il percorso di ritorno allo spazio di lavoro quando cambi presentazione.",
        steps: [
          "Utilizza i controlli App e Agente per spostarti tra l'app e la sua conversazione. Seleziona le app sul dispositivo mobile da Projects o dal launcher.",
          "Apri la gestione dell'anteprima tramite l'icona della chiave inglese per le azioni disponibili dell'app corrente. Utilizza i controlli di avvio, arresto o destinazione esistenti solo quando intendi ottenere tali effetti.",
          "Se sono disponibili i controlli Avanti e Indietro del browser, abilitali tramite le opzioni di anteprima. La visualizzazione dei controlli di navigazione non richiede il riavvio dell'app.",
          "Nelle anteprime delle app native, utilizza gli strumenti di Workspace, gli screenshot e i controlli delle attività disponibili. L'accesso solo all'app mantiene i suoi controlli limitati.",
        ],
        recovery:
          "Se l'input o il contenuto smette di aggiornarsi, controlla la connessione dell'anteprima e lo stato di accesso prima di ricaricare. Evita di eliminare input non salvati nell'app durante l'indagine.",
      },
      sharing: {
        title: "Condividi l'invito di un'app",
        text: "Condividi app crea l'accesso solo app all'app risolta. È diverso dal pubblicare un comunicato o condividere il sito web Amble.",
        steps: [
          "Scegli Condividi app nel progetto. Controlla il computer, l'app e l'ambito Solo app prima di creare un invito.",
          "Crea l'invito in modo esplicito, quindi invia il collegamento o il codice QR. Il destinatario ha cinque minuti per riscattarlo; quella finestra non è la durata dell'accesso concesso.",
          "Mantieni l'host e l'app disponibili per il destinatario. Esamina i dispositivi condivisi e rimuovi l'accesso tramite i controlli di condivisione esistenti quando necessario.",
        ],
        recovery:
          "Per un'azione Condividi app non disponibile, controlla la disponibilità dell'anteprima, la connessione al computer e l'autorizzazione di condivisione. Per un invito scaduto, creane uno nuovo in modo esplicito.",
      },
      publish: {
        title: "Pubblica un'app o crea una build locale",
        text: "La pubblicazione prepara una versione per una destinazione supportata. Un collegamento di anteprima, un invito ad un'app condivisa e uno store pubblicato o una versione web sono risultati diversi.",
        steps: [
          "Apri la barra laterale di Explorer dall'intestazione dell'area di lavoro e scegli la scheda Pubblica. Semplificato e Completo offrono le stesse destinazioni supportate dall'host.",
          "Controlla il progetto, il computer, la sorgente e la destinazione selezionate. Utilizza Locale per un flusso di lavoro di compilazione locale disponibile oppure scegli lo store, il desktop, il Web o la destinazione personalizzata supportata che desideri.",
          "Completa la configurazione mancante della destinazione, esamina l'effetto del rilascio e conferma l'azione esplicita di pubblicazione o creazione. Le bozze salvate e la configurazione di destinazione rimangono con quel flusso di lavoro.",
          "Dopo il completamento, ispeziona l'artefatto o la destinazione risultante. Un comando che termina o restituisce un URL non verifica di per sé la disponibilità pubblica.",
        ],
        recovery:
          "Se il risultato è sconosciuto, controllare lo stato della versione esistente e il ripristino prima di riprovare. Conserva le conferme e i requisiti di autorizzazione alla pubblicazione.",
      },
      "remote-desktop": {
        title: "Visualizza o controlla un desktop remoto",
        text: "Desktop remoto è separato dall'anteprima dell'app. Utilizza l'accesso esistente del computer e le autorizzazioni del sistema operativo; la condivisione delle sole app non autorizza il desktop.",
        steps: [
          "Apri la voce del desktop remoto del computer selezionato, se disponibile, seleziona la schermata desiderata e segui le indicazioni per l'accesso e l'autorizzazione.",
          "Lo spettatore prende il controllo quando il computer lo consente. Scegli Visualizza solo per guardare senza inviare input. Controllo, qualità, audio e selezione dello schermo mantengono i loro controlli separati.",
          "Utilizza lo schermo intero per una visualizzazione più ampia. Su un telefono, scorri verso l'interno da entrambi i bordi laterali per ripristinare i controlli nascosti; su un browser utilizza l'uscita a schermo intero o il collegamento configurato.",
          "Utilizzare Disconnetti al termine. Controlla le scorciatoie da tastiera per le attuali associazioni di chiusura/schermo intero invece di assumere una combinazione di tasti fissa.",
        ],
        recovery:
          "Per un'acquisizione negata o vuota, controlla l'autorizzazione dell'host per l'acquisizione dello schermo/input e lo stato della sessione. Il controllo dell'intero desktop non espande le autorizzazioni di altri progetti o agenti.",
      },
      "remote-allowance": {
        title: "Comprendere i limiti della visualizzazione remota",
        text: "La visualizzazione remota può essere soggetta a limiti di account, traffico e tempo. Leggi l'indennità e il recupero segnalati dall'host e dal servizio connessi.",
        steps: [
          "Controlla se la sessione utilizza locale/IPC, LAN diretta o un percorso remoto. L'attuale politica gratuita riserva un tempo illimitato per la visualizzazione locale/IPC e LAN diretta.",
          "Laddove è attiva la disponibilità remota aggiornata, la tariffa gratuita include 30 minuti per account per mese UTC per le anteprime delle app remote. Le sessioni simultanee aggiungono tempo e l'host deve accedere. Il desktop remoto lontano dalla rete locale richiede Premium o versione successiva, mentre il desktop LAN locale e diretto rimane illimitato.",
          "I livelli a pagamento rimuovono il limite di tempo libero mantenendo le altre quote. Controlla il piano dell'account effettivo e la disponibilità del servizio nei controlli di abbonamento esistenti.",
        ],
        recovery:
          "Un'indennità di visualizzazione esaurita pone fine alla visualizzazione, non all'associazione, alla messaggistica o all'esecuzione del lavoro dell'agente. Un host più vecchio o un servizio non attivato potrebbero riportare disponibilità diverse; seguire il suo stato attuale.",
      },
      files: {
        title: "Sfoglia e modifica i file di progetto",
        text: "File ed Explorer mostrano il contenuto nell'ambito autorizzato del progetto selezionato. Controllare l'area di lavoro e l'albero di lavoro prima della modifica.",
        steps: [
          "Apri File o Esplora risorse tramite gli strumenti dell'area di lavoro o i controlli scheda. Seleziona un file supportato per visualizzarlo o utilizza l'editor disponibile.",
          "Salva tramite l'azione esistente dell'editor. Conserva le bozze non salvate quando passi alle visualizzazioni di supporto o modifichi il layout.",
          "Se un file è stato modificato al di fuori del tuo editor, confronta le versioni e scegli Ricarica o Sovrascrivi deliberatamente. La sovrascrittura può sostituire la modifica esterna.",
        ],
        recovery:
          "Per un file non disponibile, controlla la connessione, l'autorizzazione e la fonte selezionata. Una cartella di funzionalità o un nome file visibile non sono autorizzati ad accedere a percorsi esterni al progetto approvato.",
      },
      changes: {
        title: "Esaminare cambiamenti e conflitti",
        text: "Modifiche mostra le modifiche operative o graduali dell'area di lavoro selezionata. Un conflitto richiede l'ispezione delle versioni esatte prima di risolverlo.",
        steps: [
          "Apri Modifiche da Explorer o dalla superficie GitHub e seleziona il file rilevante e il lato di lavoro/in scena.",
          "Leggi la differenza prima di mettere in scena, scartare o applicare una risoluzione. Utilizza le azioni line o hunk solo quando l'host corrente le supporta e le offre.",
          "In caso di conflitto, controlla le versioni disponibili nell'editor dei conflitti e salva la risoluzione prevista. Conservare le conferme di sovrascrittura e distruttive esistenti.",
        ],
        recovery:
          "Se un differenziale è obsoleto, aggiorna la vista del repository selezionato e controlla la sua origine. Un aggiornamento non è necessariamente un recupero dal telecomando Git.",
      },
      github: {
        title: "Utilizzare GitHub, rami e alberi di lavoro",
        text: "La superficie GitHub conduce ai file modificati nell'albero di lavoro corrente. Utilizza il repository esistente, la gestione temporanea e i proprietari delle autorizzazioni dell'host.",
        steps: [
          "Apri GitHub e controlla il computer, il progetto, l'albero di lavoro e il ramo correnti. Utilizza Modifiche per file di lavoro/in fase di stage, quindi metti in stage i file che intendi includere.",
          "Esaminare la serie di fasi e il messaggio di commit prima di utilizzare l'azione di commit manuale. Tale flusso di lavoro impegna l'indice organizzato; altre azioni di commit generate possono avere un ambito diverso.",
          "Utilizza il selettore dell'albero di lavoro per le aree di lavoro registrate in questo progetto e il ramo corrente per il cambio di ramo protetto. Segui qualsiasi richiesta di scorta o ripristino prima di passare alle modifiche.",
          "Utilizzare History, Worktrees e PR/MR per le rispettive visualizzazioni. Strumenti aperti Git per operazioni avanzate di branch, stash, remote e altre operazioni supportate.",
        ],
        recovery:
          "Su un host meno recente senza la funzionalità degli strumenti nativi Git, seguire la guida all'aggiornamento o Apri modifiche in Esplora risorse. Non eliminare un albero di lavoro o un ramo semplicemente per risolvere un problema di visualizzazione.",
      },
      terminal: {
        title: "Apri un terminale o un profilo CLI.",
        text: "Un terminale viene eseguito sul computer selezionato nel contesto dell'area di lavoro approvata. Chiudere la sua visione e terminare il suo processo sono decisioni separate.",
        steps: [
          "Apri Terminale dalla schermata Nuovo o dal menu strumenti/scheda dell'area di lavoro. Scegli il terminale predefinito o un profilo configurato, quindi utilizza l'azione di avvio esplicito.",
          "Gestisci i profili nelle Impostazioni > Terminali del computer selezionato. Esaminare il profilo e la destinazione prima di eseguire i comandi.",
          "Controllare sia lo stato della connessione del terminale che lo stato del processo. La riconnessione di una vista terminale non dimostra che un comando ha avuto successo.",
          "Al termine, utilizzare i controlli di arresto o chiusura esistenti e seguire la conferma del processo attivo.",
        ],
        recovery:
          "Per gli errori di avvio, controllare l'errore effettivo del terminale e la configurazione del profilo. L'aspetto del terminale è un'estensione opzionale; il terminale e i profili rimangono integrati.",
      },
      activity: {
        title: "Trova un lavoro che richieda attenzione",
        text: "I gruppi di attività funzionano realmente in base all'attenzione e ai progressi, ad esempio Richiede il tuo input, Pronto per la revisione e Al lavoro. I processi delle app e l'attenzione degli agenti sono segnali diversi.",
        steps: [
          "Apri Attività e controlla l'ambito e i filtri del computer/progetto.",
          "Seleziona la conversazione corrispondente per leggere o rispondere. La semplice apertura di Attività non riconosce ogni elemento.",
          "Esamina il risultato o rispondi all'effettiva richiesta di approvazione/input in quella conversazione. Uno stato in esecuzione non garantisce che l'app sia integra o che la verifica venga superata.",
        ],
        recovery:
          "Se uno stato sembra obsoleto, controlla la connessione all'host e i dati più recenti della conversazione. Conserva il lavoro in esecuzione mentre diagnostichi un aggiornamento mancante.",
      },
      schedules: {
        title: "Creare o gestire una pianificazione",
        text: "Le pianificazioni eseguono attività configurate per un progetto su un computer. Dipendono dai requisiti di host, provider e autorizzazione esistenti.",
        steps: [
          "Apri Orari e crea o modifica una voce. Selezionare Host prima di Progetto quando è necessaria la selezione di un computer, quindi descrivere l'attività.",
          "Controlla la ripetizione, l'ora e il fuso orario. Per cron personalizzato, mantieni l'espressione esatta e il fuso orario memorizzato; le transizioni all'ora legale possono influire sui tempi di esecuzione locale.",
          "Scegli l'agente, il modello e le opzioni avanzate disponibili, quindi salva in modo esplicito. Utilizza l'azione Esegui, Pausa, Modifica o Elimina esistente per una pianificazione salvata.",
        ],
        recovery:
          "In caso di corsa mancata o non riuscita, controlla lo stato della pianificazione, la connettività del computer e la disponibilità del provider. Non inventare una cadenza sostitutiva durante la risoluzione dei problemi.",
      },
      notifications: {
        title: "Configura le notifiche su questo dispositivo",
        text: "Le preferenze di notifica descrivono come questo dispositivo dovrebbe avvisarti. L'autorizzazione del sistema operativo e la disponibilità della consegna del computer determinano comunque se può arrivare un avviso esterno.",
        steps: [
          "Apri Impostazioni > Notifiche sul dispositivo ricevente e scegli una modalità di notifica supportata.",
          "Esamina le autorizzazioni del sistema operativo o le limitazioni di consegna separatamente dalla preferenza selezionata. L'attività può rimanere visibile all'interno di Amble anche quando gli avvisi esterni non sono disponibili.",
          "Utilizza i controlli audio e di prova disponibili per verificare il percorso supportato da questo dispositivo. Ricontrolla la connessione del computer selezionato se la consegna dipende da questo.",
        ],
        recovery:
          "Una modalità selezionata o un test locale riuscito non dimostrano che un computer offline possa inviare un avviso successivo. Seguire le autorizzazioni riportate e le indicazioni sulla connessione.",
      },
      "settings-search": {
        title: "Trova un'impostazione e controllane l'ambito",
        text: "Le impostazioni separano questo dispositivo, il tuo account, un computer selezionato e la configurazione del progetto. Nomi dall'aspetto simile possono influenzare ambiti diversi.",
        steps: [
          "Apri Impostazioni e cerca la funzionalità o il controllo di cui hai bisogno. Seleziona il risultato per rivelarne la destinazione effettiva, incluso un gruppo avanzato compresso, ove applicabile.",
          "Controllare il nome del dispositivo o del computer prima della modifica. Un alias locale del dispositivo e un nome a livello di computer sono impostazioni diverse.",
          "Utilizza il comportamento esistente di salvataggio, applicazione o salvataggio immediato mostrato da quel proprietario. L'input non valido deve essere corretto prima dell'invio; conservare le bozze quando si aprono le informative.",
        ],
        recovery:
          "Per un'impostazione mancante, controlla il supporto della piattaforma, la connessione, l'accesso e la divulgazione dell'interfaccia. La disponibilità del servizio account non determina se è possibile utilizzare le preferenze locali.",
      },
      plugins: {
        title: "Gestisci plugin ed estensioni",
        text: "I plugin eseguibili e le estensioni solo catalogo sono distinti. Un elenco, un'anteprima o un'illustrazione non stabilisce che il codice sia stato installato o possa essere eseguito su questa piattaforma.",
        steps: [
          "Apri le impostazioni dei plugin o delle estensioni del computer selezionato per la funzionalità che intendi gestire.",
          "Esamina i requisiti di origine, attendibilità, compatibilità e piattaforma prima di utilizzare un'installazione supportata o abilitare un'azione.",
          "Apri le impostazioni di un plug-in installato tramite la sua voce esistente. Utilizza i controlli del proprietario per disabilitarlo o rimuoverlo, mantenendo le preferenze conservate descritte da tale funzionalità.",
        ],
        recovery:
          "I client del negozio nativo possono limitare le estensioni eseguibili scaricate. Seguire le limitazioni effettive della piattaforma invece di considerare una scheda di catalogo come un percorso di installazione.",
      },
      marketplace: {
        title: "Sfoglia le app e i modelli del Marketplace",
        text: "Marketplace fornisce metadati del catalogo, anteprime e azioni di installazione o di origine supportate dalla piattaforma corrente. Un'anteprima è separata dal tuo progetto.",
        steps: [
          "Apri Marketplace e utilizza i controlli di ricerca e catalogo per trovare un'app o un modello. Leggi la fonte e le informazioni sulla piattaforma.",
          "Utilizza l'anteprima disponibile per esaminare l'esempio. Utilizza un'azione di aggiunta, download o origine supportata quando intendi creare la tua copia.",
          "Per la creazione del progetto, scegli il computer e la destinazione desiderati e completa la convalida esistente. Quindi configura e avvia l'anteprima del progetto tramite il suo normale proprietario.",
        ],
        recovery:
          "Se non è possibile caricare i dati o le immagini del catalogo, verificare la connettività e lo stato segnalato. Un elenco offline visibile non dimostra che l'anteprima remota o il download sia attualmente disponibile.",
      },
      "terminal-appearance": {
        title: "Personalizza l'aspetto del terminale",
        text: "Terminal Appearance è un'estensione opzionale per caratteri, colori, anteprima e importazione Ghostty rivista. Le aree di lavoro del terminale, i profili e il controllo dei processi rimangono integrati.",
        steps: [
          "Se l'estensione supportata è installata, apri Impostazioni > computer selezionato > Plugin > Aspetto terminale o la sua azione nel Centro di comando.",
          "Modifica caratteri e colori, esamina l'anteprima e salva tramite i controlli dell'estensione. Per l'importazione di Ghostty, scegli un file e rivedi i valori proposti prima di applicarli.",
          "Utilizzare Ripristina deliberatamente quando si desidera cancellare le sostituzioni dell'aspetto. La rimozione dell'estensione mantiene le sostituzioni locali del dispositivo salvate.",
        ],
        recovery:
          "Se l'estensione è assente o non supportata, i terminali normali continuano a funzionare. Utilizza l'attendibilità del plugin, la compatibilità e la guida della piattaforma per problemi di installazione.",
      },
      website: {
        title: "Condividi Amble o valuta l'app",
        text: "Condividi Amble condivide il sito web pubblico Amble. Non condivide il tuo progetto, i tuoi file o l'invito di un'app.",
        steps: [
          "Apri Impostazioni > Supporto > Informazioni e scegli Condividi Amble.",
          "Scegli Condividi collegamento per aprire il servizio di condivisione del dispositivo oppure Copia collegamento per il messaggio preparato e il collegamento al sito Web. L'apertura del menu non esegue alcuna azione.",
          "Sui dispositivi supportati Android o iOS, utilizzare Rate Amble per aprire il negozio indicato. La valutazione rimane facoltativa.",
        ],
        recovery:
          "Se la condivisione non è disponibile, scegli Copia collegamento. L'apertura di un foglio di condivisione non conferma la consegna; utilizzare invece Condividi app nel progetto per invitare qualcuno a un'app.",
      },
      unavailable: {
        title: "Perché l'app Anteprima o Condividi non è disponibile?",
        text: "L'anteprima e la condivisione dipendono dalla connessione del computer, dalla disponibilità dell'app, dalle funzionalità supportate e dall'accesso appropriato. Ogni requisito ha il proprio recupero.",
        steps: [
          "Verifica che il computer selezionato sia connesso e che stai aprendo l'app o il progetto desiderato.",
          "Per i proprietari o gli sviluppatori, aprire la configurazione dell'anteprima e controllare gli errori di avvio o i comandi dell'app mancanti. Per l'accesso solo all'app, chiedi al proprietario dell'app di avviarla.",
          "Per Condividi app, controlla l'autorizzazione di condivisione e l'app risolta. La creazione di un nuovo invito non ripara un avvio dell'app non riuscito.",
        ],
        recovery:
          "Utilizzare la configurazione dell'errore specifico o riprovare. Per accessi negati o revocati contattare il titolare; per un computer offline, ricollegalo prima.",
      },
      "provider-recovery": {
        title: "Correggi un agente o un modello non disponibile",
        text: "Il software dell'agente, l'autenticazione dell'account, la disponibilità del modello e la connettività dell'host possono fallire in modo indipendente. Utilizzare l'errore segnalato per scegliere il passaggio successivo.",
        steps: [
          "Conserva la conversazione fallita e leggi il suo errore. Confermare che il computer desiderato sia collegato.",
          "Nelle impostazioni AI e agenti del computer, controlla la disponibilità del software dell'agente e la connessione al provider selezionato. Completa in modo esplicito l'accesso offerto o il ripristino della chiave.",
          "Controlla l'accesso al modello e i limiti di utilizzo. Scegli un altro modello già disponibile solo se corrisponde al tuo intento, quindi riprova esplicitamente la richiesta.",
        ],
        recovery:
          "Se un provider segnala un'interruzione o un limite di quota, tentativi identici ripetuti potrebbero non essere d'aiuto. Registrare l'errore redatto e il tempo per il supporto; non rivelare mai chiavi o token di accesso.",
      },
      diagnostics: {
        title: "Raccogli la diagnostica in modo sicuro",
        text: "La diagnostica descrive l'app corrente e lo stato della connessione per la risoluzione dei problemi. L'apertura della Guida non esegue automaticamente la diagnostica.",
        steps: [
          "Scegli Diagnostica di seguito o dal ? menu. Le impostazioni mantengono anche i controlli diagnostici.",
          "Leggere il report, la versione dell'app/del computer e il contesto di connessione. Utilizzare il controllo diagnostico Copia esplicito se si intende condividerlo.",
          "Rivedi il testo e gli screenshot copiati prima di pubblicare. Rimuovi il contenuto del progetto privato, le credenziali e i dettagli dell'invito dal tuo rapporto.",
        ],
        recovery:
          "Un rapporto diagnostico è una prova, non una riparazione automatica. Seguire le linee guida effettive o allegare il rapporto esaminato a una descrizione chiara del problema.",
      },
      "issue-report": {
        title: "Segnala un problema o richiedi aiuto",
        text: "IL ? L'azione relativa ai problemi del menu GitHub apre la destinazione di segnalazione dei problemi di Amble. Le questioni pubbliche sono adatte per problemi di prodotto riproducibili, non per segreti o file di progetto privati.",
        steps: [
          "Cerca innanzitutto la guida pertinente e il ripristino dell'errore. Conserva il lavoro attuale e registra ciò che ti aspettavi e ciò che è realmente accaduto.",
          "Raccogli la versione dell'app Amble, la versione del computer interessato, il dispositivo/la piattaforma e una breve sequenza che riproduce il problema. Includere un codice diagnostico quando ne viene mostrato uno.",
          "Scegli l'azione relativa al problema GitHub di seguito o nel riquadro ? menu. Esamina i report esistenti della destinazione, quindi utilizza il modulo di emissione appropriato.",
          "Condividi solo la diagnostica e gli screenshot esaminati. Indica se il problema riguarda il lavoro locale, un computer remoto, un'app condivisa o una versione pubblicata.",
        ],
        recovery:
          "GitHub potrebbe chiederti di accedere. La segnalazione di un problema non garantisce l'accesso di supporto al tuo computer o progetto e questo Centro assistenza non avvia una conversazione di supporto AI.",
      },
      updates: {
        title: "Controlla versioni, aggiornamenti e note di rilascio",
        text: "L'app sul tuo dispositivo e l'host su un computer connesso possono avere versioni diverse. Una funzionalità più recente potrebbe richiedere un host più recente senza modificare le connessioni salvate esistenti.",
        steps: [
          "Utilizzo ? > Novità per leggere le note di rilascio. Controlla la versione di questa app in Impostazioni > Supporto > Informazioni.",
          "Utilizzare il ? i suggerimenti sulla versione del computer connesso del menu o le impostazioni del computer per identificarne la versione host. Lo stato offline è diverso da una versione installata sconosciuta.",
          "Segui la notifica di aggiornamento esistente o i controlli di aggiornamento per la piattaforma interessata. Salva il lavoro e segui le indicazioni di riavvio o di installazione prima di applicare un aggiornamento.",
        ],
        recovery:
          "Per una funzionalità contrassegnata come non disponibile su un host precedente, utilizzare il fallback supportato o aggiornare l'host. Non eliminare abbinamenti o connessioni salvate come passaggio di aggiornamento a meno che una migrazione esplicita non lo richieda.",
      },
    },
  },
  providerRestrictions: {
    title: "Si applicano restrizioni del fornitore",
    body: "Alcuni fornitori limitano l'accesso alla condivisione o al prestito. Non condividere modelli di fornitori che hanno restrizioni: il tuo account potrebbe essere bannato. Controlla i termini di ciascun fornitore.",
    restricted: "Limitato",
    restrictedHint:
      "{{provider}} limita l'accesso alla condivisione o al prestito.",
    termsLink: "Termini del fornitore",
    termsLabel: "{{provider}} termini di servizio",
  },
  mobileSubscriptionRead: {
    checking: "Verifica dello stato dell'abbonamento…",
    unreachable:
      "Impossibile raggiungere il servizio di abbonamento. Riprova a controllare il tuo piano.",
    appleUnavailable:
      "Il App Store non può verificare lo stato dell'abbonamento in questo momento. Riprova più tardi.",
    storeUnavailable:
      "Lo store del tuo dispositivo non è disponibile. Riprovare la connessione al negozio.",
    retry: "Riprova",
    unavailable:
      "Lo stato dell'abbonamento non è disponibile. Riprova a controllare il tuo piano.",
  },
  purchaseHostNote: {
    mobileNote:
      "Il tuo abbonamento si applica al tuo account. Per abbonarsi non è necessaria alcuna connessione al computer.",
    note: "Iscriviti con l'account con cui il tuo Amble Host ha effettuato l'accesso. L'aggiornamento aggiorna l'host.",
  },
  projectRemovalSchedules: {
    title: "Le pianificazioni attive utilizzano questo progetto",
    message:
      'L\'esecuzione successiva di queste pianificazioni può aggiungere nuovamente "{{projectName}}". I file su disco non verranno modificati.',
    moveTo: "Sposta in",
    chooseProject: "Scegli un progetto",
    noDestination:
      "Nessun altro progetto su questo computer può eseguire queste pianificazioni.",
    moveHint:
      "Le pianificazioni spostate vengono eseguite nella cartella del progetto scelto. I file non vengono spostati.",
    checkFailed:
      "Amble non è riuscito a controllare le pianificazioni di tutti i computer che utilizzano questo progetto.",
    failed:
      "Impossibile aggiornare: {{names}}. Il progetto non è stato rimosso.",
    pause: "Metti in pausa e rimuovi",
    move: "Sposta e rimuovi",
    keep: "Rimuovi solo",
  },
  retiredHostedModel: {
    label: "Modello non disponibile",
    reason:
      "Amble non offre più questo modello o fornitore (modelli ospitati e OmniRoute). Scegli un altro fornitore o modello per continuare.",
  },
  remoteViewingAllowance: {
    desktopOffNetwork:
      "Il desktop remoto lontano dalla rete locale è disponibile su Amble Premium e versioni successive. Connettiti dalla stessa rete o aggiorna il piano del computer.",
    desktopOffNetworkWithoutPurchases:
      "Il desktop remoto lontano dalla rete locale non è disponibile nel piano di questo computer. È comunque possibile connettersi tramite la rete locale.",
    localOnlyTitle:
      "La visualizzazione remota è disponibile su Premium e versioni successive",
    localOnlyBody:
      "La visualizzazione remota lontano dalla rete locale è disponibile su Amble Premium e versioni successive. La rete locale funziona ancora. Connettiti dalla stessa rete o aggiorna il piano del computer.",
    localOnlyBodyWithoutPurchases:
      "La visualizzazione remota lontano dalla rete locale non è disponibile sul piano di questo computer. La rete locale funziona ancora.",
    unavailableWithoutPurchases:
      "La visualizzazione remota non è disponibile. Controlla l'accesso del computer e la disponibilità rimanente oppure connettiti tramite la rete locale.",
    exhaustedWithoutPurchases:
      "Il tempo di visualizzazione remota per l'account di questo computer è esaurito per questo mese. È comunque possibile connettersi tramite la rete locale.",
    exhaustedWithoutPurchasesReset:
      "Il tempo di visualizzazione remota per l'account di questo computer è esaurito per questo mese. Reimposta {{date}}. È comunque possibile connettersi tramite la rete locale.",
    exhaustedTitle: "Tempo di visione remota esaurito",
    exhaustedBody:
      "Hai utilizzato i tuoi 30 minuti di visione remota per questo mese. Passa a Premium per continuare.",
    exhaustedBodyReset:
      "Hai utilizzato i tuoi 30 minuti di visione remota per questo mese. Si reimposta {{date}} o passa a Premium per continuare.",
    ownerBody:
      "Il tempo di visualizzazione remota per l'account di questo computer è esaurito per questo mese. Il proprietario dell'account può passare a Premium per continuare.",
    hoursUsedTitle: "Visualizzazione remota mensile esaurita",
    hoursUsedBody:
      "Hai utilizzato le ore di visione remota di questo mese nel tuo piano. La rete locale funziona ancora.",
    hoursUsedBodyReset:
      "Hai utilizzato le ore di visione remota di questo mese nel tuo piano. Reimpostano {{date}}. La rete locale funziona ancora.",
    probableTitle: "Visualizzazione remota non disponibile",
    probableBody:
      "L'account di questo computer potrebbe aver esaurito i 30 minuti gratuiti di visualizzazione remota questo mese o essere disconnesso da Amble. Il proprietario dell'account può passare a Premium per continuare.",
    upgrade: "Passa a Premium",
    dismiss: "Chiudi",
    code: "Codice: {{code}}",
    selfConnect: "Configura la tua connessione",
    selfConnectAccessibility: "Leggi come connettersi senza il relè di Amble.",
  },
  multiAccountNotice: {
    notice:
      "Amble supporta la connessione di più di un account. Possedere più account non è sempre contrario alle regole di un fornitore, ma utilizzarli per superare i limiti di utilizzo potrebbe esserlo e il tuo fornitore potrebbe contrassegnarli o sospenderli. Utilizza solo i tuoi account e non condividerli mai.",
    noticeStrict:
      "Amble supporta la connessione di più di un account, ma l'utilizzo di più account per superare i limiti di utilizzo è espressamente vietato da questo fornitore e i tuoi account potrebbero essere sospesi. Utilizza solo i tuoi account e non condividerli mai.",
    switching:
      "Cambiare account per superare i limiti di utilizzo potrebbe infrangere le regole del tuo provider.",
    termsLink: "Termini del fornitore",
    termsLabel: "{{provider}} termini di servizio",
  },
  ambleRouting: {
    tab: "Amble Itinerario",
    loading: "Caricamento percorso…",
    emptyTitle: "Aggiungi il tuo primo modello",
    emptyBody:
      "Scegli una chiave salvata o un login e un modello, quindi aggiungine altri in modo che Amble abbia un posto dove continuare.",
    add: {
      open: "Aggiungi modello",
      title: "Aggiungi un modello",
      connection: "Chiave o login",
      connectionPlaceholder: "Scegli una chiave o accedi",
      model: "Modello",
      modelPlaceholder: "Scegli un modello",
      noConnections:
        "Nessuna chiave o accesso salvato è pronto su questo computer.",
      openConnections: "Apri Connessioni",
      noModels: "Nessun modello elencato",
      submit: "Aggiungi all'elenco",
      cancel: "Annulla",
      allowNewService: "Consenti il ​​passaggio a {{service}}",
      notNow: "Non ora",
      validation: {
        missing_connection: "Scegli una chiave o accedi.",
        missing_model: "Scegli un modello.",
        duplicate: "Quel modello è già elencato per questa chiave o login.",
        unknown: "Quella scelta non è più disponibile.",
        full: "L'elenco è pieno.",
      },
    },
    returnToTop: {
      label: "Torna all'inizio una volta ripristinato",
      hint: "Torna alla prima voce una volta cancellato il limite.",
    },
    row: {
      position: "Posizione {{index}}",
      moveUp: "Sposta {{model}} in alto",
      moveDown: "Sposta {{model}} in basso",
      remove: "Rimuovi {{model}}",
      use: "Utilizza {{model}}",
      reorder: "Riordina {{model}}",
      subscription: "Accesso all'abbonamento",
      manualOnly: "Solo manuale",
      defaultModel: "Modello predefinito",
      missingConnection: "Non disponibile",
    },
    health: {
      running: "Amble Il routing è in esecuzione",
      runningOn: "Amble Il routing è in esecuzione · {{name}}",
      movedTo: "Amble Rotta spostata in {{name}} · {{reason}}",
      moved: "Amble Routing spostato all'account successivo · {{reason}}",
      exhausted: "Amble Routing: ogni account è al limite",
      paused: "Amble Il routing è disattivato",
      reason: {
        usage: "limite della sessione raggiunto",
        rate: "limite di tariffa raggiunto",
        authentication: "è necessario effettuare l'accesso",
        error: "errore del fornitore",
      },
      unavailable: {
        unsupported:
          "Amble Stato del routing non disponibile su questo computer",
        stale: "Amble Lo stato del routing non è aggiornato",
        unreachable: "Amble Stato del percorso non disponibile",
        error: "Amble Il routing richiede attenzione",
      },
    },
    mode: {
      short: "Inizia tra",
      label: "Modalità di avvio per {{model}}",
      providerDefault: "Impostazione predefinita del fornitore",
      unknown: "{{mode}} (non offerto)",
      acceptDefault: "Consentire le proprie approvazioni",
      acceptDefaultLabel:
        "Consenti a {{model}} di utilizzare le proprie approvazioni quando Amble cambia una chat qui",
      acceptDefaultHint:
        "Questo provider non ha modalità di autorizzazione. Se disattivato, Amble non attiverà alcuna chat su di esso. Su, la chat viene eseguita con le approvazioni predefinite del provider.",
    },
    status: {
      ready: "Pronto",
      active: "Attivo",
      cooling: "Raffreddamento fino al {{time}}",
      coolingUnknown: "Raffreddamento",
      attention: "Richiede attenzione",
      attentionSignIn: "Richiede attenzione: accedi di nuovo",
      attentionMissing: "Richiede attenzione: chiave o login non disponibili",
      off: "Disattivato",
      stale: "Lo stato potrebbe non essere aggiornato.",
    },
    saving: "Salvataggio…",
    saveError: {
      failed: "Impossibile salvare. La lista è tornata com'era.",
      denied:
        "Non salvato. Solo le persone con accesso completo possono modificare il percorso.",
      offline: "Non salvato. Questo computer è offline.",
      conflict:
        "L'elenco è cambiato da qualche altra parte. È stato ricaricato; riprova.",
      dismiss: "Chiudi",
      unknown:
        "Impossibile confermare il salvataggio. Mostra ciò che ha questo computer adesso.",
      consent:
        "Aggiunto, ma il passaggio al suo servizio non è ancora consentito. Rimuovilo e aggiungilo di nuovo.",
    },
    state: {
      retry: "Riprova",
      offlineTitle: "Impossibile raggiungere questo computer",
      offlineBody: "Riconnettiti per visualizzare e modificare il percorso.",
      deniedTitle: "Il routing è gestito da persone con accesso completo",
      deniedBody:
        "Chiedi a qualcuno con accesso completo di modificare questo elenco.",
      unsupportedTitle: "Aggiorna questo computer per utilizzare Amble Routing",
      unsupportedBody:
        "Il Amble di questo computer non include ancora il Amble Routing.",
      failedTitle: "Impossibile caricare il percorso",
      failedBody: "Niente è stato cambiato. Riprova.",
      detail: "Dettagli: {{detail}}",
    },
    picker: {
      unavailable: "Amble Il routing non può ancora essere eseguito.",
      openSettings: "Apri le impostazioni del percorso",
      listLabel: "Amble Account di routing in ordine di priorità",
      serving: "Serviamo adesso",
      standby: "Il prossimo in fila",
      off: "Disattivato",
      atLimit: "Al suo limite",
      atLimitUntil: "Al limite: {{reason}}, di nuovo a {{time}}",
    },
    diagnostic: {
      title: "Impossibile leggere l'elenco di routing salvato",
      body: "Amble ha iniziato con un elenco vuoto e ha mantenuto intatto il file danneggiato. Il salvataggio potrebbe non essere disponibile finché il problema non viene risolto.",
    },
    disclosure: {
      notice:
        "Utilizza solo gli account che possiedi e per i quali paghi. Quando uno restituisce un errore, Amble continua con quello successivo. Questo è per le persone con più account a pagamento, non per saltare tra account gratuiti o livelli gratuiti. Alcuni fornitori limitano il numero di account che una persona può detenere o non consentono account o progetti aggiuntivi per aggirare i limiti di utilizzo. Sei responsabile del rispetto dei termini di ciascun fornitore.",
      header:
        "Amble li prova in ordine. Se uno fallisce, quello successivo continua la chat. Si applicano comunque i termini e i limiti di ciascun servizio.",
      newServiceNote:
        "Il passaggio a {{service}} invia la cronologia di questa chat, inclusi i contenuti del file e i risultati dello strumento, a {{service}}.",
      separateAccounts:
        "Possiedo questo account e i termini del suo fornitore mi consentono di utilizzarlo in questo modo.",
      multipleLogins:
        "È elencato più di un {{service}} accesso all'abbonamento. Amble non passerà da uno all'altro automaticamente.",
      freeTier:
        "{{service}} può utilizzare le chat di livello gratuito per migliorare i propri prodotti.",
    },
  },
  credentialPool: {
    title: "Conti e chiavi",
    info: "Account e API chiavi Amble che possono essere utilizzati per ciascun provider, nell'ordine mostrato. Salvato su questo computer.",
    add: "Aggiungi conto",
    addShort: "Aggiungi",
    loading: "Caricamento account e chiavi…",
    retry: "Riprova",
    loadError: "Impossibile caricare account e chiavi.",
    offlineTitle: "Questo computer è offline",
    offlineBody:
      "Connettiti a questo computer per gestirne gli account e le chiavi.",
    emptyTitle: "Nessun account o chiave ancora",
    emptyBody:
      "Aggiungi un account o una chiave API oppure consenti a Amble di utilizzare i dati di accesso a cui hai già effettuato l'accesso su questo computer.",
    kind: {
      apiKey: "Chiave API",
      signedIn: "Accesso effettuato",
      account: "Accedi all'account",
    },
    source: {
      environment: "Dal tuo ambiente",
      claudeCode: "Condiviso con Claude Codice",
      codexCli: "Copiato da Codex CLI",
    },
    status: {
      ready: "Pronto",
      cooling: "Raffreddamento fino al {{time}}",
      coolingNoTime: "Raffreddamento",
      needsSignIn: "Serve l'accesso",
      needsSignInReason: "È necessario accedere ({{reason}})",
      paused: "Alcuni modelli sono stati messi in pausa",
    },
    reason: {
      rate: "limite di tariffa",
      billing: "Addebito",
      signIn: "accesso scaduto",
    },
    duplicate:
      "Stesso account di {{label}}; questo non aggiunge alcun limite aggiuntivo.",
    menu: {
      turnOn: "Attiva",
      checkAndTurnOn: "Controllare la chiave e accendere",
      turnOff: "Disattiva",
      edit: "Modifica",
      rename: "Rinomina",
      signIn: "Accedi",
      label: "Azioni per {{label}}",
      moveUp: "Sposta su",
      moveDown: "Sposta giù",
      refresh: "Aggiorna l'accesso",
      reset: "Ripristina lo stato",
      remove: "Rimuovi",
    },
    remove: {
      cliMessage:
        "Rimuovi questa connessione da Amble. I file di accesso e di conversazione rimangono su questo computer.",
      title: "Rimuovere {{label}}?",
      message:
        "Questa operazione elimina il login o la chiave salvati per {{label}} da questo computer. Non ti disconnette da {{provider}}.",
      confirm: "Rimuovi",
    },
    rotation: {
      label: "Rotazione per {{provider}}",
      title: "Rotazione",
      cacheNote:
        "Cambiare account nel mezzo di una conversazione fa sì che il fornitore rilegga l'intera conversazione a prezzo pieno, perché le cache appartengono a un account.",
      fillFirst: "Utilizzare in ordine",
      fillFirstHint:
        "Utilizza il primo account fino ad esaurimento, poi il successivo.",
      roundRobin: "A turno",
      roundRobinHint:
        "Passa all'account successivo ogni volta che ne viene utilizzato uno.",
      leastUsed: "Meno usato",
      leastUsedHint: "Utilizza l'account con meno richieste finora.",
      random: "Casuale",
      randomHint: "Scegli qualsiasi account pronto.",
    },
    adopt: {
      title: "Utilizza gli accessi con cui ho già effettuato l'accesso",
      body: "Amble utilizzerà il codice Claude e gli accessi Codex già presenti su questo computer e qualsiasi chiave API nell'ambiente. Claude Il login del codice viene condiviso e aggiornato sul posto o su un Mac copiato dal portachiavi una volta consentito; Codex viene copiato. La disattivazione rimuove tali voci. Non ti disconnette da Claude Code o Codex.",
      confirmTitle: "Utilizzare gli accessi esistenti?",
      confirmMessage:
        "Amble utilizzerà il codice Claude e gli accessi Codex su questo computer e qualsiasi chiave API nell'ambiente.",
      confirm: "Attiva",
    },
    keychain: {
      title: "Claude Accesso tramite codice nel portachiavi",
      body: "Non copiato. Amble può utilizzare l'accesso tramite portachiavi su questo computer solo dopo aver consentito la copia.",
      allow: "Rivedi e consenti",
      allowed:
        "Amble può conservare una copia del token di accesso al portachiavi di questo computer in un file privato. La disattivazione dell'impostazione precedente la rimuove, insieme alla cronologia chat archiviata con quell'account.",
      confirmTitle: "Copiare l'accesso al portachiavi?",
      confirmMessage:
        "Questo computer è un Mac, dove Claude Code mantiene l'accesso nel portachiavi. Per usarlo, Amble copia il suo token di accesso di breve durata in un file privato nella cartella dell'account di Amble su quel computer, leggibile solo dal tuo account utente. Il token di rinnovo non viene copiato e l'elemento Portachiavi non viene modificato. macOS potrebbe chiedere il permesso su quel computer. Disattivando l'uso degli accessi esistenti o disconnettendosi da Claude Codice, si rimuovono l'account, la copia e la cronologia chat archiviati con quell'account.",
      confirm: "Copia gettone",
      decline: "Non copiare",
    },
    connection: {
      off: "Disattivato",
      unverified:
        "Chiave non verificata: questo provider non ha alcun controllo supportato",
      copiedLogin:
        "Copiato da un altro computer e archiviato come file semplice qui. Rimuovilo e accedi invece da questo computer.",
    },
    sheet: {
      chooseCli: "{{agent}} accedi",
      chooseCliHint:
        "Assegna un nome all'account, quindi accedi con {{agent}} CLI.",
      title: "Aggiungi conto",
      chooseClaude: "Claude accedi",
      chooseClaudeHint:
        "Approva l'accesso nel tuo browser, quindi incolla il codice.",
      chooseCodex: "Codex accedi",
      chooseCodexHint: "Inserisci un codice monouso nella pagina di accesso.",
      chooseKey: "Chiave API",
      chooseKeyHint:
        "Incolla la chiave di un provider. È salvato su questo computer.",
      back: "Indietro",
      close: "Chiudi",
      cancel: "Annulla",
      done: "Fatto",
    },
    key: {
      provider: "Provider",
      providerPlaceholder: "Scegli un provider",
      name: "Nome",
      namePlaceholder: "Ad esempio, Lavoro",
      apiKey: "Chiave API",
      apiKeyPlaceholder: "Incolla una chiave",
      endpoint: "Endpoint (facoltativo)",
      endpointPlaceholder: "https://",
      note: "Salvato su questo computer. La chiave non apparirà più qui.",
      save: "Salva chiave",
      saved: "Chiave salvata.",
      errorProvider: "Scegli un fornitore.",
      errorKey: "Incolla una chiave.",
    },
    login: {
      starting: "Avvio dell'accesso…",
      openLink: "Apri la pagina di accesso",
      copyLink: "Copia link",
      copied: "Copiato",
      claudeSteps:
        "Apri la pagina di accesso, approva l'accesso, quindi incolla il codice visualizzato.",
      codeLabel: "Codice dalla pagina di accesso",
      codePlaceholder: "Incolla il codice",
      finish: "Completa l'accesso",
      codexSteps:
        "Apri la pagina di accesso e inserisci questo codice. Amble termina da solo.",
      userCode: "Il tuo codice",
      copyCode: "Copia il codice",
      waiting: "In attesa di approvazione…",
      added: "Accesso effettuato. L'account è stato aggiunto.",
      failed: "L'accesso non è stato completato.",
      expired: "Questo accesso è scaduto. Ricominciare.",
      retry: "Ricominciare",
      errorCode: "Incolla prima il codice.",
    },
    missingAgent: {
      status: "{{agent}} non è installato su questo computer",
      body: "È stato effettuato l'accesso a questo account, ma non è possibile eseguire nulla finché non viene installato {{agent}}.",
      setUp: "Configura {{agent}}",
      beforeSignIn:
        "{{agent}} non è installato su questo computer. Puoi accedere adesso; l'account può essere utilizzato una volta installato {{agent}}.",
    },
    naming: {
      name: "Nome (facoltativo)",
      placeholder: "Lascia vuoto per utilizzare l'e-mail dell'account",
    },
  },
  heartbeatTiming: {
    nextIn: "successivo in {{time}}",
    due: "dovuto adesso",
    running: "correndo adesso",
  },
  documentTools: {
    remoteImages: {
      notice: "Immagini Web bloccate: {{count}}",
      load: "Carica immagini",
      loadLabel: "Carica le immagini web bloccate in questo documento",
      blockedLabel: "Immagine remota bloccata",
    },
    quoteAsk: {
      action: "Cita e chiedi",
      actionLabel:
        "Chiedi informazioni sul passaggio selezionato in una nuova chat",
      busy: "Avvio della chat…",
      note: "Invia solo il passaggio selezionato e il percorso di questo file a una nuova chat quando premi il pulsante. Nient'altro del documento viene condiviso.",
      noModel:
        "Nessun modello è disponibile per una nuova chat. Apri prima una chat in quest'area di lavoro.",
      disconnected: "Non connesso all'host. Riprova quando torna.",
      failed: "Impossibile avviare la chat. Riprova.",
    },
    openDocuments: {
      all: "Tutti {{count}}",
      label: "Documenti aperti: {{count}}",
    },
  },
  ambleCloud: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Aggiorna per utilizzare Amble Cloud",
    upgradeRequiredHint:
      "I computer ospitati Amble Cloud sono inclusi con Amble Pro e versioni successive. Puoi comunque configurare il tuo cloud qui sotto.",
    webAccessRequired: "È richiesto l'accesso Web per Amble Cloud",
    webAccessHint:
      "Su questo computer, apri Impostazioni > Computer > Autorizzazioni e attiva Accesso Web, quindi controlla di nuovo.",
    checkWebAccess: "Controlla l'accesso al Web",
    byoc: {
      title: "Porta la tua nuvola",
      notRequired: "Amble Cloud non è obbligatorio",
      intro:
        "Esegui Amble su un server Linux che controlli. I tuoi repository e gli accessi agli agenti rimangono su quel server e puoi raggiungerlo dagli altri dispositivi tramite il relè.",
      stepInstall: "1. Installare Amble sul server",
      stepInstallHint: "Richiede Node.js 20 o versione successiva.",
      stepStart: "2. Avviare l'host",
      stepStartHint:
        "Avvia l'host e lo collega al relè. Nessuna porta in entrata è aperta.",
      stepApprove: "3. Approva questo computer",
      stepApproveHint:
        "Esegui sul server. Controlla l'accesso completo dell'host richiesto prima di approvare.",
      stepConnect: "4. Collegalo qui",
      stepConnectHint:
        "Incolla il collegamento di accoppiamento stampato dal server.",
      connect: "Connetti un server",
      copy: "Copia",
    },
    instances: "Istanze cloud",
    subscription: "Abbonamento al cloud",
    allowance:
      "100 ore di funzionamento e 10 GiB di spazio di archiviazione per periodo pagato, con dati in uscita misurati in modo equo (indennità annunciata durante la misurazione delle navi).",
    includedInPro: "Incluso con Amble Pro e versioni successive.",
    planName: "Amble Cloud",
    upgradeToPro: "Passa a Amble Pro",
    opening: "Apertura…",
    manage: "Gestisci l'abbonamento",
    subscriptionLoading: "Controllo Amble Cloud...",
    signInRequired:
      "Accedi al tuo account Amble per utilizzare l'hosting Amble Cloud. Appartiene all'account, non a questo computer.",
    purchaseUnavailable:
      "Amble Cloud non può essere aggiunto in questo momento",
    purchaseUnavailableHint:
      "Impossibile raggiungere la fatturazione. Non è stato addebitato nulla. Riprova più tardi.",
    awaitingPayment:
      "Completa il pagamento nella finestra di pagamento. Amble Cloud si attiva qui una volta confermato il pagamento.",
    includedLabel: "Incluso in Amble Pro",
    includedHint:
      "Il tuo piano include Amble Cloud, quindi non c'è nulla da acquistare.",
    includedOverlap:
      "Il tuo componente aggiuntivo Cloud separato interrompe il rinnovo e rimane attivo fino al {{date}}.",
    activeLabel: "Amble Cloud è attivo",
    activeHint:
      "Rinnova {{date}}. I computer cloud e i relativi dati vengono conservati in caso di annullamento.",
    activeHintNoDate:
      "I computer cloud e i relativi dati vengono conservati in caso di annullamento.",
    endingLabel: "Amble Cloud termina {{date}}",
    endingHint:
      "Mantieni l'accesso fino ad allora. Successivamente i tuoi computer e dati cloud vengono conservati, ma è necessario crearne o avviarne uno Amble Cloud.",
    botsLabel: "Bots su Cloud",
    botsHint:
      "Bots è iniziato da una chat su questo computer eseguita qui mentre è in esecuzione. Un computer arrestato non esegue il lavoro pianificato.",
  },
  executionLocation: {
    runningOn: "In esecuzione su {{where}}",
    thisComputer: "questo computer",
  },
  scheduleRunOn: {
    runOn: "Corri avanti",
    thisComputer: "Questo computer",
    cloud: "Amble Cloud",
    none: "Nessun target di corsa trovato",
    cloudHint:
      "Amble Cloud esegue l'avvio del computer cloud e l'utilizzo del tempo cloud. Richiede Amble Cloud e accesso Web su questo computer. Se non può iniziare, la corsa viene saltata e ti viene comunicato.",
  },
  botsActions: {
    approve: "Approva",
    decline: "Rifiuta",
    approved: "Approvato",
    apps: "App",
    setUpInTools: "Configurato in Connessioni",
    tryAgain: "Riprova",
    turnOff: "Disattiva",
    turningOff: "Spegnimento...",
    allow: "Consenti",
    allowedWithoutAsking: "Consentito senza chiedere",
    deleteSpecialistTitle: "Eliminare lo specialista?",
    deleteSpecialistMessage:
      "Verranno rimossi lo specialista, la bozza dell'attività locale e le relative pianificazioni. Le conversazioni esistenti Amble rimangono nella Cronologia.",
    deleteSpecialistConfirm: "Elimina specialista",
    deleteSpecialistFailed:
      "Impossibile revocare l'accesso alla chat esistente o eliminare le pianificazioni di questo specialista. Ricollegare i computer collegati e riprovare. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "Non collegato a un computer, quindi le chat di questo Bot non possono ancora aprire le sue pagine. Apri le impostazioni di questo Space e scegli Link Space. ({{code}})",
    spaceWaiting: "In attesa della tua approvazione",
    spaceRequested:
      "Richiesto nelle impostazioni Bot. L'approvazione lo applica una volta.",
  },
  extensionDemo: {
    title: "Dimostrazione",
    unavailable: "Nessuna demo ancora disponibile",
    staticNotice:
      "Immagini dall'interno reale. La visualizzazione non installa nulla.",
    imageUnavailable: "Questa immagine dimostrativa non è disponibile.",
    step: "Passaggio {{number}} di {{total}}",
    stepButton: "Passaggio {{number}}: {{caption}}",
    previous: "Passaggio precedente",
    next: "Prossimo passo",
    play: "Riproduci l'animazione",
    pause: "Metti in pausa l'animazione",
    agentUses: "Cosa possono fare gli agenti",
    walkthrough:
      "{{name}} procedura dettagliata dimostrativa. Utilizzare i tasti freccia sinistra e destra per cambiare passaggio.",
    recorded:
      "Registrato da {{name}} {{version}}. Visualizzandolo non si installa nulla.",
    versionMismatch:
      "Registrato da {{name}} {{version}}; la versione elencata è {{current}}. Visualizzandolo non si installa nulla.",
  },
  chatShare: {
    menu: "Condividi chat",
    shareEntry: "Condividi",
    snapshotTitle: "Condividi un'istantanea",
    snapshotHint: "Copia di sola lettura inviata come codice",
    inviteTitle: "Invita a questa chat",
    inviteHint: "Dal vivo: le persone si uniscono a Amble e prendono parte",
    chooserUnavailable:
      "Non disponibile qui: questa chat non può essere condivisa in questo modo o questo computer necessita di un aggiornamento.",
    title: "Condividi questa chat",
    intro:
      "Lascia che un'altra chat su questo computer legga questo. Vede solo i messaggi e le risposte, non l'output dello strumento, i file o gli allegati. Di sola lettura e termina da solo.",
    lasts: "Dura",
    minutes15: "15 minuti",
    hour1: "1 ora",
    hours4: "4 ore",
    create: "Crea codice chat",
    creating: "Creazione del codice...",
    codeLabel: "Codice chat",
    copyPrompt: "Copia prompt",
    copied: "Richiesta copiata",
    how: "Incolla il messaggio nell'altra chat. Questo codice viene mostrato una volta.",
    active: "Codici attivi",
    none: "Nessun codice attivo.",
    detail: "Termina {{time}} · {{reads}} di {{max}} letture utilizzate",
    revoke: "Smetti di condividere",
    done: "Fatto",
    unavailable:
      "Per la condivisione della chat è necessaria una versione più recente su questo computer. Aggiornalo per condividere le chat. (CHAT_SHARE_NON DISPONIBILE)",
    limit:
      "Questa chat ha già i codici più attivi. Prima smetti di condividerne uno. (CHAT_SHARE_LIMIT)",
    failed:
      "Impossibile aggiornare la condivisione. La tua chat è rimasta invariata. (CHAT_SHARE_FAILED)",
    hostedLabel: "Lascia che lo leggano anche gli altri miei computer",
    hostedDetail:
      "Carica una copia crittografata sul servizio del tuo account in modo che un computer non connesso a questo possa leggerla. Solo il codice lo apre. La copia è un'istantanea e viene eliminata al termine del codice.",
    hostedBadge: "Altri computer",
    signIn:
      "Accedi al tuo account per condividere con altri computer. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  shareIn: {
    title: "Invia a Amble",
    intro:
      "Scegli un progetto per avviare una chat con queste {{count}} immagini. Non viene inviato nulla finché non li invii.",
    intro_one:
      "Scegli un progetto per avviare una chat con questa immagine. Non viene inviato nulla finché non lo invii.",
    intro_other:
      "Scegli un progetto per avviare una chat con queste {{count}} immagini. Non viene inviato nulla finché non li invii.",
    skipped:
      "{{count}} gli elementi condivisi non erano immagini e sono stati esclusi.",
    skipped_one:
      "{{count}} l'elemento condiviso non era un'immagine ed è stato omesso.",
    skipped_other:
      "{{count}} gli elementi condivisi non erano immagini e sono stati esclusi.",
    noProjects:
      "Nessun progetto disponibile. Apri Amble, collega un computer e aggiungi un progetto, quindi condividi di nuovo.",
    failed:
      "Impossibile preparare le immagini. Non è stato inviato nulla. Riprova o annulla. (SHARE_IN_FAILED)",
    cancel: "Annulla",
    linkTitle: "Nuova chat da un collegamento",
    linkIntro:
      "Scegli un progetto per avviare una chat con questo testo. Non viene inviato nulla finché non lo invii.",
    linkTooLong:
      "Il testo di questo collegamento è troppo lungo per essere aperto. Non è stato inviato nulla. (SHARE_IN_LINK_TOO_LONG)",
    linkFailed:
      "Impossibile avviare la chat. Non è stato inviato nulla. Riprova o annulla. (SHARE_IN_FAILED)",
    linkNoProjects:
      "Nessun progetto disponibile. Collega un computer e aggiungi un progetto, quindi apri nuovamente il collegamento.",
  },
  sharedChat: {
    menu: "Condividi questa chat",
    title: "Condividi questa chat",
    can: "Chiunque abbia il collegamento può unirsi all'app Amble, leggere l'intera cronologia di questa chat e inviare messaggi a questo agente. La cronologia include il pensiero, i comandi, il loro output e il contenuto del file.",
    cannot:
      "Nell'app non possono rispondere alle richieste di autorizzazione, modificare il modello, la modalità o le impostazioni o aprire altre chat. Attraverso l'agente possono raggiungere tutto ciò che i suoi strumenti consentono.",
    warningTitle: "Controlla prima di condividere",
    warning:
      "Chiunque ottenga questo collegamento può leggere la cronologia di questa chat, inclusi i file e l'output dei comandi, che potrebbero contenere segreti. Possono fare in modo che l'agente esegua comandi e legga o modifichi file su questo computer fino alla scadenza del collegamento o all'interruzione della condivisione. A seconda dell'agente e della sua modalità, potrebbe farlo senza chiedertelo.",
    currentMode: "La modalità di autorizzazione di questa chat ora è {{mode}}.",
    warningAfter:
      "L'interruzione della condivisione termina la risposta corrente. Non annulla le modifiche né interrompe i programmi in background, le pianificazioni o altri agenti già avviati.",
    approvals:
      "Quando l'agente lo chiede, solo una persona che utilizza la tua app Amble può consentirlo. Un agente in grado di eseguire comandi su questo computer potrebbe aggirare il problema.",
    confirmTitle: "Creare un collegamento per questa chat?",
    confirm: "Ho capito, crea il collegamento",
    timing:
      "Possono essere collegate fino a 8 persone contemporaneamente. Il collegamento termina dopo 7 giorni a meno che non lo rinnovi. La chiusura o l'archiviazione di questa chat termina la condivisione.",
    create: "Crea collegamento",
    creating: "Creazione...",
    link: "Collegamento",
    linkHint:
      "Inviamelo in privato. Viene mostrato una volta. Per partecipare, incollalo in Amble sotto Aggiungi computer, Partecipa a una chat condivisa.",
    copy: "Copia link",
    copied: "Collegamento copiato",
    lanOnly:
      "Le persone devono essere sulla tua rete locale. Attiva l'accesso remoto per consentire loro di connettersi da altrove.",
    nobody: "Nessuno è connesso. Il collegamento termina {{time}}.",
    here: "Connesso: {{names}}. Il collegamento termina {{time}}.",
    renew: "Rinnovare per 7 giorni",
    stop: "Smetti di condividere",
    done: "Fatto",
    ended: "La condivisione è terminata.",
    bannerLink:
      "Chiunque abbia il collegamento può partecipare a questa chat fino al giorno {{time}}.",
    bannerShared: "Condiviso con {{names}}. Il collegamento termina {{time}}.",
    bannerEnding:
      "Il collegamento di condivisione terminerà a breve, {{time}}. Rinnovare per mantenerlo.",
    bannerExpired: "Il collegamento di condivisione è scaduto.",
    bannerClosed:
      "La condivisione è terminata perché questa chat è stata chiusa.",
    bannerAttempts:
      "La condivisione è terminata dopo troppi tentativi errati di adesione.",
    bannerEnded: "La condivisione è terminata.",
    manage: "Maneggio",
    closeTitle: "Terminare la condivisione?",
    closeMessage:
      "Questa chat è condivisa. Chiudendolo si termina la condivisione e si disconnette chiunque abbia aderito.",
    archiveMessage:
      "Questa chat è condivisa. L'archiviazione termina la condivisione e disconnette chiunque abbia aderito.",
    workspaceMessage:
      "Una chat qui è condivisa. L'archiviazione dell'area di lavoro termina la condivisione e disconnette chiunque abbia aderito.",
    manyMessage:
      "{{count}} di queste chat sono condivise. Continuando si termina la condivisione e si disconnette chiunque abbia aderito.",
    confirmEnd: "Termina la condivisione e continua",
    cancel: "Annulla",
    closeFailed:
      "Non è stato possibile terminare la condivisione, quindi non è stato chiuso nulla. Controlla la connessione di questo computer. (WORKSPACE_SHARE_NON DISPONIBILE)",
    reasonParent:
      "Questa chat fa capo a un altro agente, quindi non può essere condivisa.",
    reasonManaged: "Le chat Bot e Manager non possono essere condivise.",
    reasonShared: "Questa chat è già condivisa.",
    reasonWorkspace: "L'area di lavoro non è disponibile.",
    reasonNoRoute:
      "Attiva prima la rete locale o l'accesso remoto su questo computer.",
    reasonPlan:
      "La condivisione di una chat richiede un piano a pagamento su questo computer.",
    reasonLimit:
      "Sono condivise troppe chat. Prima smetti di condividerne uno.",
    failed: "Impossibile aggiornare la condivisione. ({{code}})",
    guestTitle: "Chiacchierata condivisa",
    joinOption: "Partecipa a una chat condivisa",
    joinOptionHint:
      "Incolla un collegamento a una chat sul computer di qualcuno.",
    joinIntro: "Incolla il link che ti è stato inviato.",
    joinPlaceholder: "Collegamento alla chat condivisa",
    yourName: "Il tuo nome (facoltativo)",
    join: "Giuntura",
    joining: "Connessione...",
    openBefore: "Questo collegamento è stato impostato per terminare {{time}}.",
    saved: "Le tue chat condivise",
    sectionTitle: "Chat condivise",
    empty:
      "Nessuna chat condivisa ancora. Partecipa a uno con un collegamento.",
    open: "Apri",
    remove: "Rimuovi",
    back: "Indietro",
    statusIdle: "Pronto",
    statusWorking: "Lavorando...",
    statusWaiting: "In attesa che il proprietario risponda ad una richiesta",
    statusError: "L'agente ha riscontrato un errore",
    statusUnavailable: "Non disponibile",
    statusOffline: "Non connesso. Nuovo tentativo...",
    you: "Tu",
    owner: "Proprietario",
    agent: "Agente",
    thinking: "Pensiero",
    todo: "Fare",
    toolRunning: "In esecuzione",
    toolCompleted: "Terminato",
    toolFailed: "non riuscito",
    toolCanceled: "Annullato",
    showDetails: "Mostra dettagli",
    hideDetails: "Nascondi dettagli",
    showAll: "Mostra tutte le {{count}} righe",
    truncated: "Taglia qui. Il resto non viene inviato.",
    people: "Qui ora: {{names}}",
    appearAs: "Appari come {{name}}",
    changeName: "Cambia nome",
    saveName: "Salva nome",
    messagePlaceholder: "Invia un messaggio all'agente",
    send: "Invia",
    guestEnding: "Questo collegamento terminerà presto, {{time}}.",
    endedTitle: "Questa chat condivisa è terminata",
    endedMessage:
      "Il proprietario ha interrotto la condivisione oppure ha chiuso o archiviato la chat.",
    expiredTitle: "Questo collegamento è scaduto",
    expiredMessage: "Chiedi al proprietario un nuovo collegamento.",
    invalidInvitation:
      "Questo collegamento non funziona. Potrebbe essere incompleto o non esistere più. (WORKSPACE_SHARE_INVITATION_INVALID)",
    guestsFull:
      "Questo collegamento ha già 8 persone collegate. (WORKSPACE_SHARE_GUESTS_FULL)",
    sendWaiting:
      "L'agente sta aspettando che il proprietario risponda a una richiesta. Invia di nuovo in seguito.",
    sendLimited: "Troppi messaggi. Apetta un minuto.",
    unreachable:
      "Impossibile raggiungere l'altro computer. Controlla che sia attivo e in linea. (WORKSPACE_SHARE_NON DISPONIBILE)",
    guestFailed: "Qualcosa è andato storto. ({{code}})",
    accessLabel: "Accesso",
    viewOnly: "Visualizza solo",
    viewOnlyHint:
      "Possono leggere questa chat dal vivo. Non possono inviare messaggi.",
    canSend: "Può inviare messaggi",
    canSendHint:
      "Possono inviare un messaggio all'agente. Non possono approvare richieste o modificare impostazioni.",
    durationLabel: "Il collegamento dura",
    durationHour: "1 ora",
    durationDay: "1 giorno",
    durationWeek: "7 giorni",
    detailsTitle: "Cosa possono vedere e fare",
    seesHistory:
      "Leggi l'intera cronologia di questa chat, dal vivo, inclusi i comandi, il loro output e il contenuto dei file. Questi possono contenere segreti.",
    canRunCommands:
      "Invia messaggi che possono far sì che l'agente esegua comandi e legga o modifichi file su questo computer.",
    onlyYouApprove:
      "Solo tu, nella tua Amble app, puoi consentire una richiesta.",
    cannotDo:
      "Non possono rispondere alle richieste di autorizzazione, modificare il modello, la modalità o le impostazioni o aprire altre chat, file o terminali.",
    limitsLine:
      "Fino a 8 persone contemporaneamente. La chiusura o l'archiviazione di questa chat termina la condivisione.",
    modeBadge:
      "Modalità di autorizzazione: {{mode}}. L'agente può agire senza chiedere.",
    viewOnlyNotice:
      "Visualizza solo. Puoi leggere questa chat ma non inviare messaggi.",
    renewLink: "Rinnova collegamento",
    viewOnlyUnsupported:
      "Il Amble di questo computer è troppo vecchio per creare collegamenti di sola visualizzazione. Aggiornalo prima. (WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED)",
    viewOnlyOlder:
      "Il Amble di questo computer è troppo vecchio per creare collegamenti di sola visualizzazione, quindi i collegamenti qui possono inviare messaggi. Aggiornalo per ottenere la sola visualizzazione.",
    modeTagView: "Visualizza solo",
    modeTagSend: "Può inviare",
  },
  dangerousCommands: {
    title: "Controllo dei comandi pericoloso",
    hint: "Questo computer richiede prima un comando senza possibilità di ritorno, come l'eliminazione di un'unità o la cartella Inizio, la formattazione di un disco, la cancellazione dei dati di un dispositivo o lo spegnimento. Claude chiede prima dell'esecuzione del comando; altri agenti solo quando chiedono il permesso. Questa non è una sandbox.",
    status: {
      loading: "Caricamento delle impostazioni di questo computer…",
      on: "SU. Questi comandi attendono l'approvazione una tantum in ogni modalità agente.",
      off: "Spento. Questi comandi mostrano un avviso e la modalità di approvazione del tuo agente decide.",
      environmentOff:
        "Disattivato, impostato da AMBLE_DANGEROUS_COMMAND_FLOOR=disattivato su questo computer. Rimuovi quella variabile per utilizzare questa opzione.",
      unreadable:
        "Amble non è riuscito a leggere Dangerous-Commands.json su questo computer, quindi il controllo rimane attivo e il file non viene modificato.",
      failed:
        "Impossibile leggere le impostazioni di questo computer. Riconnettiti e riprova.",
      saveFailed:
        "Impossibile salvare. L'impostazione precedente è ancora in vigore.",
    },
    confirm: {
      title: "Disattivare il controllo dei comandi pericolosi?",
      message:
        "I comandi senza ritorno non attenderanno più la tua approvazione. Mostreranno un avviso e la modalità di approvazione del tuo agente deciderà.",
      action: "Disattiva il controllo",
    },
    retry: "Riprova",
  },
  agentProtections: {
    title: "Sicurezza",
    info: "Cosa possono fare gli agenti su questo computer ad altri agenti e le relative impostazioni. Sono tutti accesi a meno che non li spegni.",
    items: {
      limitHelperFreedom: {
        title: "Gli aiutanti non ottengono più libertà del loro creatore",
        hint: "Un agente non può avviare o modificare un helper, qui o su un altro computer, quindi richiede meno approvazioni rispetto all'agente.",
        warning:
          "Gli agenti potranno avviare helper su computer connessi o su altri provider che agiscono con meno approvazioni di loro. Gli altri controlli di approvazione di Amble rimangono attivi.",
      },
      manageOwnAgentsOnly: {
        title: "Gli agenti cambiano solo i propri aiutanti",
        hint: "Un agente può modificare le impostazioni proprie e degli agenti che ha avviato, non delle altre chat.",
        warning:
          "Qualsiasi agente sarà in grado di rinominare e riconfigurare le altre tue chat e spostarle su un altro account o provider.",
      },
      approveOwnAgentsOnly: {
        title: "Gli agenti rispondono solo alle richieste dei propri aiutanti",
        hint: "Un agente può rispondere alle richieste di autorizzazione solo dagli agenti che ha avviato e non può approvare più libertà di quella di cui dispone.",
        warning:
          "Qualsiasi agente sarà in grado di approvare le richieste di altri agenti, inclusi piani e autorizzazioni che durano.",
      },
      protectOwnerSchedules: {
        title: "Proteggi i tuoi programmi",
        hint: "Un agente non può modificare, riprendere o eseguire una pianificazione che agirebbe con meno approvazioni rispetto all'agente.",
        warning:
          "Gli agenti saranno in grado di modificare, riprendere ed eseguire i tuoi programmi, compresi quelli che vengono eseguiti senza chiedere.",
      },
      protectInternalLabels: {
        title: "Proteggi le etichette di Amble.",
        hint: "Gli agenti non possono scrivere le etichette che Amble utilizza per tenere traccia delle pianificazioni, del cambio di account e di chi ha avviato chi.",
        warning:
          "Gli agenti potranno scrivere le etichette interne di Amble, che possono modificare il modo in cui le chat vengono raggruppate, limitate o scambiate. Le etichette per chi ha avviato chi rimane protetto mentre è attiva un'impostazione di supporto sopra.",
      },
    },
    confirm: {
      title: "Disattivare questa protezione?",
      action: "Disattiva",
    },
    status: {
      loading: "Caricamento delle impostazioni di questo computer…",
      failed:
        "Impossibile leggere le impostazioni di questo computer. Riconnettiti e riprova.",
      saveFailed:
        "Impossibile salvare. L'impostazione precedente è ancora in vigore.",
    },
    retry: "Riprova",
  },
  prRepair: {
    deliveryRejected:
      "Assegnazione rifiutata. La tua selezione viene mantenuta. Controlla l'accesso, quindi riprova esplicitamente.",
    issuesNeedRefresh:
      "Caricare nuovamente i problemi prima della valutazione. La pagina precedente non è più attuale.",
    checkAssignment: "Controlla l'assegnazione",
    title: "Riparare il feedback",
    agent: "Agente dell'area di lavoro",
    chooseAgent: "Scegli un agente inattivo in questo albero di lavoro.",
    noAgents: "Avvia una chat in quest'area di lavoro, quindi torna qui.",
    fix: "Correggi il feedback selezionato",
    open: "Apri",
    assigned: "Assegnato",
    fixProposed: "Correzione proposta",
    verified: "Verificato",
    failed: "non riuscito",
    assigning: "Assegnazione…",
    deliveryUnknown:
      "Assegnazione non confermata. Aprire l'agente prima di intraprendere ulteriori azioni.",
    turn: "Messaggio di assegnazione: {{id}}",
    openAgent: "Agente aperto",
    source: "Visualizza fonte",
    markProposed: "Contrassegnare la correzione proposta",
    linkRun: "Controllare e collegare l'esecuzione del test",
    reopen: "Riapri il feedback",
    runHelp:
      "Esegui i test e controlla il contenuto testato nel risultato della revisione, quindi collega qui l'esecuzione successiva.",
    recordedOutcome:
      "Solo risultato del test registrato. I commenti di revisione e l'elemento della configurazione remoto necessitano di una revisione separata; modifiche successive potrebbero invalidare questa prova.",
    openRun: "Terminale di prova aperto",
    optional: "Rivedere ed emettere triage",
    draftsOnly:
      "I risultati sono bozze nella chat dell'agente. Controllali e pubblicali manualmente.",
    draftReady:
      "Bozza di compito assegnato. Apri l'agente per il suo risultato.",
    anotherDraft: "Prepara un'altra bozza",
    review: "Rivedi questo PR",
    loadIssues: "Problemi di caricamento",
    loading: "Caricamento feedback...",
    denied: "Accesso negato.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: impossibile caricare il feedback. Aggiorna GitHub per riprovare.",
    emptyIssues: "Nessun problema aperto trovato nella pagina caricata.",
    triage: "Problemi di triage",
    revision:
      "Revisione locale: {{revision}} · Freschezza della testa remota non verificata",
    empty: "Nessun feedback utilizzabile.",
    offline:
      "Offline: mostra l'ultimo feedback noto. Connettiti per assegnare il lavoro.",
    branchMismatch:
      "Apri l'albero di lavoro di PR e aggiorna GitHub prima di assegnare il lavoro.",
    updateHost:
      "Aggiorna Amble su questo computer per assegnare il feedback in modo sicuro.",
  },
  contextControls: {
    restoreStopped:
      "Il restauro si è fermato. Le versioni seguenti provengono dalla recensione precedente; i file correnti potrebbero essere cambiati. Conserva entrambe le versioni, esamina i file correnti e torna indietro per una nuova revisione. (REWIND_REVIEW_REQUIRED)",
    coverage: "Cosa è protetto?",
    messageCoverage:
      "Messaggio Annulla: primo piano osservato Claude Scrivi/modifica le modifiche solo nella sorgente tracciata esistente. Le modifiche manuali preesistenti in altri file tracciati rimangono escluse e devono rimanere invariate.",
    notCovered:
      "Altri provider, comandi shell, helper, file non tracciati/nuovi/eliminati/collegati/esclusi, azioni esterne e cronologia senza prove osservate non sono coperti dal messaggio protetto Annulla.",
    editorCoverage:
      "Punti di controllo dei file: salvataggi idonei dell'editor, tappe manuali e contenuti pre-ripristino, con qualsiasi provider. Apri checkpoint file nel riquadro origine per controllare le versioni.",
    protection:
      "Il lavoro manuale più recente blocca il restauro. Conserva entrambe le versioni e confrontale prima di scegliere una modifica; nessuna sovrascrittura forzata.",
    limits:
      "Host locale e legato al progetto. Prova del messaggio: sessione corrente, 32 ancore, 64 modifiche/file, 128 KiB/file, anteprima 256 KiB; la revisione monouso scade tra 2 minuti. Cronologia dell'editor: 20 istantanee o 4 MiB/file.",
  },
  repositoryMemory: {
    initialSave: "Primo salvataggio",
    scopeLabel: "Ambito di memoria",
    worktree: "Questo albero di lavoro",
    repository: "Questo deposito",
    off: "Disattivato",
    scopeHint:
      "L'ambito del repository condivide decisioni stabili tra alberi di lavoro collegati su questo computer. Le voci dell'albero di lavoro esistenti rimangono locali.",
    offHint:
      "Il salvataggio e il richiamo delle decisioni sono disattivati. Le voci e le bozze salvate vengono conservate.",
    stableHint:
      "Salva solo decisioni o convenzioni stabili per questo repository. Non salvare segreti, bozze o trascrizioni.",
    unavailable:
      "La memoria del repository non è disponibile. Controlla l'accesso al checkout principale o scegli Questo albero di lavoro.",
    sourceWorktree: "Albero di lavoro di origine",
    author: "Agente dell'autore",
    basedOnRevision: "Basato sulla revisione",
    repositoryRevision: "Revisione di lettura del repository",
    superseded:
      "Le decisioni precedenti o sovrascritte localmente rimangono archiviate: {{total}}.",
  },
  clientErrors: {
    sendToAgent: "Invia all'agente",
    sending: "Invio...",
    copyDetails: "Copia i dettagli",
    copied: "Dettagli dell'errore copiati",
    sent: "Rapporto di errore inviato all'agente",
    draftOpened: "Scegli un modello e invia la segnalazione di errori",
    unavailable:
      "Nessun agente sviluppatore è disponibile per ricevere questo errore.",
    fallbackCopied: "Agente non disponibile. Dettagli dell'errore copiati.",
    recovery: {
      interruptedTitle: "Connessione interrotta",
      revokedTitle: "Questa app non è più condivisa con te",
      expiredTitle: "Questa sessione di visualizzazione è scaduta",
      accessTitle: "L'accesso non è disponibile",
      unsupportedTitle: "Questo dispositivo non supporta l'app",
      unavailableTitle: "L'app non è disponibile",
      launchFailedTitle: "Impossibile avviare l'app",
      unknownTitle: "La connessione all'app non è riuscita",
      updateRequiredTitle: "Aggiorna l'host e l'app per continuare",
      interruptedBody:
        "La tua connessione è stata interrotta. Riconnettiti per continuare.",
      revokedBody:
        "Questa app non è più condivisa con te. Chiedi al proprietario dell'app un nuovo invito.",
      expiredBody:
        "Questa sessione di visualizzazione è scaduta. Chiedi al proprietario dell'app un nuovo invito per continuare.",
      accessBody:
        "L'accesso non è disponibile. Chiedi al proprietario dell'app un nuovo invito.",
      unsupportedBody:
        "Amble su questo dispositivo non può mostrare questa app. Aggiorna Amble qui per continuare.",
      unavailableBody:
        "L'app non è disponibile al momento. Controlla la connessione e riprova.",
      launchFailedBody:
        "Impossibile avviare l'app. Controlla l'host, quindi riprova.",
      updateRequiredBody:
        "Aggiorna Amble su questo dispositivo e sull'host, quindi riprova.",
      unknownBody:
        "Qualcosa è andato storto durante l'apertura dell'app. Controlla la connessione e riprova.",
      footerTitle: "Accesso solo tramite app",
      footerBody: "Puoi utilizzare le app condivise solo in Amble.",
      reconnect: "Prova a riconnetterti",
      reconnecting: "Riconnessione…",
      backToApps: "Torniamo alle tue app",
      useInvitation: "Usa un invito",
    },
  },
  phoneAudit: {
    legal: {
      licenses: "Licenze di terze parti",
      scope:
        "Avvisi per componenti identificati. Questo non è un inventario completo delle dipendenze pacchettizzate.",
      loading: "Caricamento avvisi raggruppati...",
      unavailable:
        "LEGAL_NOTICES_UNAVAILABLE: impossibile leggere gli avvisi raggruppati.",
      privacy: "Informativa sulla privacy",
    },
  },
  installSteps: {
    title: "Configurazione {{provider}}",
    retry: "Riprovare l'installazione",
    copy: "Copia i dettagli",
    copied: "Copiato",
    cancel: "Annulla l'installazione",
    keptProgress:
      "I passaggi finiti vengono mantenuti. Riprova per continuare.",
    continues: "Amble continuerà la configurazione al termine.",
    found:
      "npm {{npm}} trovato (Node.js {{node}}) in {{path}}. Già installato, quindi Amble lo utilizza.",
    step: {
      computer: "Controllo questo computer",
      runtime: "Configurazione di Node.js e npm",
      provider: "Installazione {{provider}}",
      verify: "Controllo dell'installazione",
      connect: "Collegamento da {{provider}} a Amble",
      signin: "Accedi a {{provider}}",
      npm: "Verifica se npm è installato",
      consent: "OK per installare Node.js e npm",
    },
    state: {
      pending: "in attesa",
      active: "In corso",
      done: "Fatto",
      failed: "non riuscito",
      cancelled: "Annullato",
      waiting: "Ha bisogno del tuo OK",
      declined: "Non installato",
    },
    detail: {
      computer: "Verifica se è già installato.",
      runtime:
        "Amble utilizza la propria copia di Node.js e npm. I tuoi non sono cambiati.",
      provider:
        "Scaricandolo e installandolo. L'operazione può richiedere un minuto.",
      verify: "Assicurandosi che inizi.",
      connect: "Aggiungendolo a Amble.",
      signin: "Successivamente effettuerai l'accesso.",
      npm: "Cerco Node.js e npm su questo computer.",
      consent: "Amble attende la tua risposta qui sotto.",
    },
    npmResult: {
      missing: "Non trovato su questo computer.",
      tooOld: "Il Node.js su questo computer ({{version}}) è troppo vecchio.",
      unusable: "Trovato, ma Amble non è riuscito a eseguirlo.",
    },
    consent: {
      title: "Installare Node.js e npm per {{provider}}?",
      missing: "Node.js e npm non sono installati su questo computer.",
      tooOld:
        "Il Node.js su questo computer ({{version}}) è più vecchio di {{minimum}}, di cui {{provider}} ha bisogno.",
      unusable: "Amble non è riuscito a eseguire Node.js su questo computer.",
      what: "Consenti installa una copia privata nella memoria di Amble. Nient'altro su questo computer cambia.",
      expires:
        "Se non rispondi, non viene installato nulla e l'installazione si interrompe dopo pochi minuti.",
      allow: "Consenti",
      deny: "Non ora",
    },
    declined: {
      title: "Non è stato installato nulla",
      body: "Hai scelto di non installare Node.js e npm, quindi {{provider}} non è stato configurato. Per continuare, installa Node.js {{minimum}} o una versione successiva, quindi scegli Riprova installazione.",
      expiredBody:
        "Non è stata data alcuna risposta, quindi non è stato installato nulla. Scegli Riprova installazione per ricominciare.",
      commands: "Per installare tu stesso Node.js, esegui uno di questi:",
      copyCommands: "Copia comandi",
      linux: "Su Linux, utilizza il tuo gestore pacchetti o nodejs.org.",
    },
  },
  productHelp: {
    searchHelp: "Cerca Amble aiuto",
    helpTopics: "Utilizzando Amble",
    title: "Aiuto e supporto",
    faq: "Aiuto/FAQ",
    faqHint: "Account, accessi e anteprime.",
    openFaq: "Apri le domande frequenti",
    closeFaq: "Chiudi le domande frequenti",
    accountQuestion: "Ho bisogno di un account Amble?",
    accountAnswer:
      "Lavora localmente e collega i computer senza un account Amble. Configura l'accesso o le chiavi del provider in AI e agenti nelle Impostazioni del computer.",
    viewerQuestion: "Cosa può fare un visualizzatore solo app?",
    viewerAnswer:
      "Utilizza le app condivise con te. Per modifiche al progetto o chat, chiedi a qualcuno con accesso completo l'accesso per lo sviluppo.",
    previewQuestion: "Perché l'app Anteprima o Condividi non è disponibile?",
    previewAnswer:
      "Collega il computer e segui la configurazione dell'anteprima o riprova la guida. Per l'accesso mancante, chiedi al proprietario dell'app.",
    shareQuestion: "Share Amble condivide il mio progetto?",
    shareAnswer:
      "Condivide il nostro sito web. Per invitare qualcuno a provare la tua app, utilizza Condividi app nel progetto.",
    walkthrough: "Procedura dettagliata facoltativa",
    walkthroughHint:
      "Scegli il tuo stile di lavoro, collega un computer e configura gli agenti di codifica. Chiudi in qualsiasi momento.",
    walkthroughLoadFailed:
      "Impossibile caricare la procedura dettagliata. Le connessioni salvate rimangono invariate.",
    openGuide: "Apri la guida",
    offer: "Hai bisogno di una soluzione?",
    rate: "Valuta Amble",
    rateHint: "Apre {{store}}.",
    ratingOpened: "Richiesto {{store}}. Valuta Amble lì.",
    ratingFailed:
      "Impossibile aprire {{store}} (LYRE_PRODUCT_RATE_FAILED). Riprova quando il negozio sarà disponibile.",
    developerNoteTitle: "Una nota dello sviluppatore",
    developerNote:
      "Amble è stato creato da uno sviluppatore che lavora per rendere lo sviluppo di siti Web e app un po' più semplice quando sei in movimento. Gradirei una valutazione e commenti sui miglioramenti che vorresti vedere.",
    sendComments: "Invia commenti",
    feedbackFailed:
      "Impossibile aprire Discord (LYRE_PRODUCT_FEEDBACK_FAILED). Controlla la connessione e riprova.",
    share: "Condividi Amble",
    shareHint:
      "Condividi il nostro sito Web o copia un messaggio e un collegamento.",
    shareLink: "Condividi collegamento",
    copyLink: "Copia link",
    copySearch: "Copia il collegamento Amble.",
    shareMessage:
      "Prova Amble a lavorare su app con agenti AI e visualizzane l'anteprima sui tuoi dispositivi.",
    copied: "Amble messaggio e collegamento copiati.",
    copyFailed:
      "Impossibile copiare (LYRE_PRODUCT_COPY_FAILED). Riprova o utilizza Condividi Amble.",
    sharingCancelled: "Condivisione annullata. Niente è stato copiato.",
    sharingUnavailable:
      "La condivisione non è disponibile qui. In Condividi Amble, scegli Copia collegamento.",
    sharingOpened:
      "Foglio di condivisione aperto. Amble non può confermare la consegna.",
    sharingFailed:
      "Impossibile condividere (LYRE_PRODUCT_SHARE_FAILED). Riprova o scegli Copia collegamento da Condividi Amble.",
    overviewTitle: "Come funziona Amble.",
    overviewText:
      "Il tuo computer esegue l'app. Connetti i tuoi dispositivi per apportare e provare modifiche.",
    connectTitle: "Collega un computer",
    connectDefault:
      "In Progetti, scegli Connetti (Aggiungi un computer). L'uso locale non richiede un account Amble.",
    selectedComputer: "Il tuo computer selezionato",
    connectDeveloper:
      "{{computer}} è connesso. Successivamente, scegli un progetto in Progetti.",
    connectViewer:
      "{{computer}} è connesso. Quindi, scegli un'app condivisa in Progetti.",
    connectOffline:
      "{{computer}} non è connesso. Utilizza Connetti in Progetti o nelle impostazioni di connessione del computer.",
    projectTitle: "Scegli un progetto in Progetti",
    projectDeveloper:
      "In Progetti, scegli il tuo computer e apri un progetto a cui hai accesso oppure scegli Aggiungi un progetto.",
    projectViewer:
      "Apri un'app condivisa in Projects. Per le modifiche, chiedi a qualcuno con accesso completo l'accesso al progetto.",
    projectOffline:
      "La modifica del progetto non è disponibile. Collega il computer, quindi scegli un progetto in Progetti.",
    chatTitle: "Chiedi un cambiamento nella chat",
    chatDeveloper:
      "Descrivi il tuo cambiamento nella chat del progetto. Scegli un agente e un modello, quindi invia. Configura gli agenti nelle Impostazioni del computer > AI e agenti.",
    chatViewer:
      "Le modifiche alla chat non sono disponibili con l'accesso solo tramite app. Chiedi a qualcuno con accesso completo modifiche o accesso al progetto.",
    chatOffline:
      "Collega il computer prima di chiedere una modifica nella chat.",
    previewTitle: "Prova l'app in anteprima",
    previewDeveloper:
      "Scegli App/Prova questa app, quindi Avvia anteprima se offerta. Segui la configurazione o riprova le indicazioni, se necessario. Puoi arrestare l'app e l'agente separatamente.",
    previewViewer:
      "Apri un'app condivisa in Projects. Se non disponibile, chiedi a qualcuno con accesso completo di avviarlo o ripristinare l'accesso.",
    previewOffline:
      "L'anteprima non è disponibile. Collega il computer, quindi apri l'app da Progetti.",
    shareAppTitle: "Condividi la tua app",
    shareAppDeveloper:
      "Scegli Condividi app nel progetto, controlla l'app e l'accesso solo app, quindi crea un invito. Invia il suo collegamento o il codice QR. I destinatari hanno cinque minuti per riscattare; l'accesso continua successivamente. Rimuovi l'accesso ai controlli di condivisione. Se non disponibile, controlla la configurazione dell'anteprima e l'autorizzazione di condivisione.",
    shareAppViewer:
      "Chiedi a qualcuno con accesso completo un invito all'app Condividi. L'accesso solo all'app non può creare inviti.",
    shareAppOffline:
      "Collega il computer, quindi scegli Condividi app nel progetto, se disponibile.",
    computerRowTitle: "Il tuo computer ospita l'app",
    computerRowDetail:
      "I file di progetto e l'app rimangono sul computer connesso.",
    phoneRowTitle: "Il telefono prova il risultato",
    phoneRowDetail: "Apri e utilizza un'anteprima dell'app approvata.",
    aiRowTitle: "L'intelligenza artificiale è una tua scelta",
    aiRowDetail:
      "Scegli il tuo fornitore di codifica. Potrebbe ricevere richieste e contenuto del progetto selezionato.",
    pace: "Segui al tuo ritmo.",
    back: "Indietro",
    closeGuide: "Chiudi guida",
    guideSuffix: "Procedura dettagliata",
    progress: "Passaggio {{step}} di {{total}}",
    progressAccessibility: "Passaggio {{step}} di {{total}}: {{label}}",
    finish: "Completa la procedura dettagliata",
    next: "Prossimo passo",
    exitTitle: "Uscire da Amble?",
    exitMessage: "Potrai tornare al tuo lavoro alla riapertura Amble.",
    exit: "Uscita",
  },
  workspaceNotifications: {
    title: "Notifiche",
    muted: "Silenziato",
    loading: "Caricamento delle preferenze di notifica...",
    scope:
      "Quest'area di lavoro su questo dispositivo. L'attività rimane visibile in Amble.",
    off: "Le notifiche sono disattivate.",
    until: "Disattivato fino al {{time}}",
    offline:
      "Riconnetti questo computer per applicare le modifiche alle notifiche push. La tua scelta salvata si applica già agli avvisi locali.",
    olderHost:
      "Aggiorna Amble su questo computer per disattivare le notifiche push per area di lavoro. La scelta salvata si applica solo agli avvisi locali.",
    globalOff:
      "Tutti gli avvisi di attività sono disattivati ​​nelle Impostazioni. La ripresa di quest'area di lavoro mantiene tale impostazione.",
    resume: "Riprendi le notifiche",
    turnOff: "Disattiva le notifiche",
    duration15: "Muto per 15 minuti",
    duration60: "Muto per 1 ora",
    duration120: "Muto per 2 ore",
    duration480: "Muto per 8 ore",
    duration1440: "Muto per 1 giorno",
  },
  projectContext: {
    compatibility: {
      title: "Compatibilità del progetto",
      scope: "Seleziona {{project}} in quest'area di lavoro.",
      explanation:
        "Consulta le istruzioni, le regole, le competenze e la configurazione esistenti prima di continuare con un altro agente.",
      scan: "Verifica la compatibilità del progetto",
      scanning: "Controllo dei file di progetto…",
      refresh: "Ricontrolla",
      unavailable:
        "Connettiti a questo computer per controllare i file di progetto.",
      missingWorkspace:
        "Scegli un'area di lavoro per controllarne i file di progetto.",
      selectedProvider: "Software dell'agente selezionato",
      providerUnknown: "Fornitore non segnalato",
      providerReady: "Pronti per nuove sessioni",
      providerNotInstalled: "Non installato su questo computer",
      providerDisabled: "Disabilitato su questo computer",
      providerUnavailable: "Attualmente non disponibile",
      providerUnreported: "Prontezza non segnalata",
      toolsSupported:
        "Strumenti esterni supportati; connessione e caricamento non sono riportati qui.",
      toolsUnsupported:
        "Questo fornitore non segnala alcun supporto per strumenti esterni MCP.",
      toolsUnknown: "Supporto per strumenti esterni non segnalato.",
      model: "Modello di sessione: {{model}}",
      mode: "Modalità sessione: {{mode}}",
      version: "Versione installata non segnalata.",
      filesTitle: "Trovato in questo spazio di lavoro",
      found: "Trovato · Ambito dell'area di lavoro",
      instructions: "Istruzioni",
      rules: "Regole",
      skills: "Abilità",
      commands: "Comando",
      agents: "Definizione dell'agente",
      configuration: "Configurazione",
      shared: "File dell'agente condiviso",
      claude: "Claude file",
      codex: "Codex file",
      opencode: "OpenCode file",
      rowDetail: "{{kind}} · {{origin}} · {{scope}}",
      workspace: "Spazio di lavoro",
      open: "Apri file",
      openNamed: "Apri {{path}}",
      empty:
        "Nessun file di configurazione supportato trovato nelle posizioni selezionate.",
      notChecked:
        "Non selezionato: {{path}}. L'accesso è stato negato o la directory non era disponibile. (COMPATIBILITY_DIRECTORY_NON DISPONIBILE)",
      incomplete:
        "Questo controllo ha raggiunto il suo limite. Potrebbero esistere altri file; utilizzare File per ispezionare di più.",
      stale:
        "Controllo precedente. Ricontrolla dopo esserti ricollegato o tornato a quest'area di lavoro.",
      loaded: "Caricamento del runtime non segnalato",
      loadedHint:
        "La ricerca di un file non conferma che questa sessione lo ha caricato. Le versioni del fornitore, le importazioni di istruzioni, le esclusioni e le impostazioni dell'account possono modificare ciò che viene utilizzato.",
      boundary:
        "Controlla i nomi dei file solo in quest'area di lavoro e nelle cartelle dell'agente conosciute. Le impostazioni dell'utente, del computer e della cartella principale non vengono controllate. Niente viene copiato, abilitato o eseguito.",
      tools: "Gestire gli strumenti",
      software: "Software dell'agente",
    },
    title: "Contesto del progetto",
    references: "Riferimenti",
    connections: "Connessioni",
    compatibilityTab: "Compatibilità",
    applied: "Riferimenti aggiunti alla bozza della conversazione.",
    applyFailed:
      "Impossibile aggiungere riferimenti. I tuoi riferimenti salvati rimangono disponibili.",
    close: "Chiudi",
    tabHelp: {
      references:
        "Salva note di progettazione, collegamenti e riferimenti ai file di progetto su questo dispositivo, quindi scegli cosa aggiungere a una richiesta.",
      connections:
        "Configura strumenti esterni per questo computer. Gestisci l'elenco completo in Impostazioni > AI e agenti > Strumenti.",
      compatibility:
        "Controlla questa area di lavoro per le istruzioni, le regole e la configurazione dell'agente prima di utilizzare un altro agente. I file trovati non dimostrano che siano stati caricati.",
      memory:
        "Salva il brief del progetto e le decisioni riviste, quindi scegli cosa aggiungere a una richiesta.",
      knowledge:
        "Seleziona i documenti del progetto, cercane il testo e aggiungi i passaggi citati a una richiesta.",
      semantic:
        "Cerca la fonte del progetto indicizzato per significato o testo esatto. Sono necessarie la configurazione dell'incorporamento locale e l'indicizzazione esplicita.",
      inspect:
        "Esamina il contesto segnalato e i dettagli di runtime della conversazione selezionata. Disponibile anche dal misuratore di contesto.",
      automation:
        "Prepara ricette di richiesta modificabili e preimpostazioni di revisione salvate. L'aggiunta di uno a una richiesta non la esegue.",
    },
  },
  designContext: {
    applying: "Aggiunta di riferimenti alla bozza…",
    title: "Riferimenti progettuali",
    scope: "Salvato su questo dispositivo per {{project}}",
    loading: "Caricamento riferimenti...",
    loadFailed:
      "Impossibile leggere i riferimenti salvati. Riprovare senza modificarli.",
    saveFailed:
      "Impossibile salvare i riferimenti. Le tue modifiche rimangono qui; riprova a salvare.",
    retry: "Riprova",
    emptyTitle: "Nessun riferimento ancora",
    empty:
      "Conserva insieme le note di progettazione, i collegamenti e le risorse del progetto approvati. Aggiungi un riferimento da riutilizzare nelle tue richieste.",
    selectionHint:
      "Seleziona i riferimenti salvati per aggiungerli alla tua prossima richiesta.",
    useAction: "Aggiungi alla richiesta",
    name: "Nome",
    fileHint:
      "Utilizza un percorso relativo al progetto, ad esempio design/logo.png. La disponibilità e l'accesso al file vengono controllati quando il tuo agente lo legge.",
    approvalHint:
      "Controlla questo contenuto prima di salvare. I riferimenti salvati vengono aggiunti solo quando li scegli; non modificano le istruzioni dell'agente.",
    approve: "Approva questo riferimento",
    approved: "Riferimento approvato",
    select: "Seleziona {{title}}",
    deselect: "Deseleziona {{title}}",
    selected: "Selezionato",
    selectAction: "Selezionare",
    edit: "Modifica",
    remove: "Rimuovi",
    removeTitle: "Rimuovere il riferimento al progetto?",
    removeBody:
      "Il riferimento salvato verrà rimosso da questo dispositivo. I file di progetto e le bozze delle conversazioni esistenti vengono conservati.",
    save: "Salva riferimento",
    cancel: "Annulla",
    use_one: "Aggiungi {{count}} riferimento alla richiesta",
    use_other: "Aggiungi {{count}} riferimenti alla richiesta",
    add: {
      note: "Aggiungi nota",
      link: "Aggiungi collegamento",
      file: "Aggiungi risorsa di progetto",
    },
    kinds: {
      note: "Nota di progettazione",
      link: "Collegamento di riferimento",
      file: "File o risorsa di progetto",
    },
    values: {
      note: "Note di progettazione",
      link: "HTTPS collegamento di riferimento",
      file: "Percorso all'interno di questo progetto",
    },
    errors: {
      titleRequired: "Inserisci un nome.",
      valueRequired: "Inserisci il contenuto di riferimento.",
      invalidLink:
        "Inserisci un collegamento HTTPS senza nome utente o password incorporati.",
      invalidPath:
        "Inserisci un percorso di progetto relativo senza segmenti di cartella principale.",
      tooLong: "Abbreviare questo riferimento.",
      approvalRequired:
        "Esamina e approva questo riferimento prima di salvare.",
      limitReached:
        "Conserva fino a 40 referenze per progetto. Modifica o rimuovi uno esistente.",
    },
  },
  activity: {
    sectionNeedsInput: "Ha bisogno del tuo contributo",
    clearNotifications: "Notifiche chiare",
    clearNotificationsFailed: "Impossibile cancellare le notifiche. Riprova.",
    sectionReady: "Pronto per la revisione",
    title: "Attività",
    subtitle: "Sui computer selezionati",
    headline: {
      needs_one: "{{count}} ha bisogno di te",
      needs_other: "{{count}} ha bisogno di te",
      clear: "Niente ha bisogno di te in questo momento",
      review_one: "{{count}} pronto per la revisione",
      review_other: "{{count}} pronto per la revisione",
      working_one: "{{count}} funzionante",
      working_other: "{{count}} funzionante",
      scope: "sui computer selezionati",
    },
    sectionWorking: "In corso",
    loading: "Controllo dei computer...",
    offline:
      "Il computer selezionato è offline. Mostra ciò che hai visto l'ultima volta.",
    noHosts: "Collega un computer per visualizzare l'attività.",
    stale: "Questo computer è offline. Mostra l'ultima attività nota.",
    pending_one: "{{count}} richiesta in attesa",
    pending_other: "{{count}} richieste in attesa",
    tasks: "{{completed}}/{{total}} attività",
    liveWire: {
      title: "Filo sotto tensione",
      cacheNotice:
        "Incarichi e attività attuali, oltre agli eventi di coordinamento memorizzati nella cache di questo dispositivo. Apri una conversazione per la sua cronologia completa.",
      empty:
        "Nessun evento di coordinamento o attività assegnata disponibile in questo ambito.",
      open: "Conversazione aperta: {{title}}",
      kind: {
        task: "Attività",
        message: "Messaggio dell'agente",
        handoff: "Giù le mani",
        assignment: "Compito",
      },
      status: {
        in_progress: "In corso",
        pending: "In attesa di",
        completed: "Completato",
        running: "In corso",
        idle: "Oziare",
        initializing: "Avvio",
        error: "non riuscito",
        failed: "non riuscito",
        canceled: "Annullato",
        closed: "Chiuso",
        executing: "In corso",
      },
    },
    filter: {
      workspace: "Spazio di lavoro: {{name}}",
      allWorkspaces: "Tutti gli spazi di lavoro",
      selectedWorkspace: "Area di lavoro selezionata",
      project: "Progetto",
      allComputers: "Tutti i computer",
      noMatch: "Nessuna attività corrispondente",
      noMatchScope: "Nessuna attività su {{computer}} in {{project}}",
      showAllComputers: "Mostra tutti i computer",
      noMatchBody:
        "Niente qui per questo computer o progetto. Cancella i filtri per vedere tutte le attività.",
      allProjects: "Tutti i progetti",
      clear: "Cancella filtri",
      overview: "Panoramica",
      needsAttention: "Richiede attenzione",
      working: "In corso",
    },
    state: {
      needsInput: "Ha bisogno del tuo contributo",
      failed: "non riuscito",
      ready: "Pronto",
      running: "In corso",
    },
    action: {
      respond: "Rispondere",
      review: "Revisione",
      open: "Apri",
    },
    upcoming: {
      title: "Prossimamente",
      manage: "Gestisci gli orari",
      empty: "Nessun programma imminente",
    },
    empty: {
      title: "Sei tutto preso",
      overview:
        "Niente ha bisogno di attenzione e niente funziona. L'elenco delle attività è chiaro.",
      needsAttention: "Niente ha bisogno del tuo contributo in questo momento.",
      working: "Nessun agente sta lavorando in questo momento.",
    },
  },
  modelDiscovery: {
    title: "Trova server su questa rete",
    description:
      "Cerca in questo computer e nella sua rete locale i server modello che già utilizzi. Niente viene salvato automaticamente.",
    search: "Cerca in questa rete",
    searchingAction: "Ricerca…",
    scanAgain: "Scansiona di nuovo",
    searching: "Ricerca in questa rete...",
    searchingHint:
      "Alla ricerca di Ollama, LM Studio e altri server modello locali.",
    resultsTitle: "{{count}} server trovati",
    modelCount: "{{count}} modelli",
    scannedHosts: "Indirizzi {{count}} controllati",
    emptyTitle: "Nessun server modello trovato",
    emptyDescription:
      "Assicurati che il server modello sia in esecuzione e che questo dispositivo sia sulla stessa rete.",
    errorTitle: "Impossibile eseguire la ricerca in questa rete",
    errorDescription: "Riconnettiti all'host e riprova.",
    localScanFailed:
      "Aggiornamento del modello locale non riuscito. I risultati della rete sono ancora disponibili.",
    timeoutTitle: "La ricerca si è interrotta presto",
    timeoutDescription: "Alcuni host non hanno risposto in tempo. Riprova.",
    truncated:
      "Alcuni risultati sono stati nascosti per mantenere l'elenco limitato.",
    use: "Collegare",
    useAccessibility: "Connetti a {{address}}",
    location: {
      computer: "Questo computer",
      network: "In rete",
    },
    source: {
      loopback: "questo computer",
      lan: "scansione della rete",
      "local-hostname": "nome locale",
      mdns: "mDNS",
    },
    status: {
      reachable: "Raggiungibile",
      "authentication-required": "È richiesto l'accesso",
      "discovery-unavailable": "Nessun catalogo",
    },
  },
  sessionLinks: {
    visibleMessages: "Messaggi visibili selezionati",
    browserLink: "Collegamento al browser",
    chooseHint:
      "Visualizza l'anteprima dei messaggi visibili selezionati prima di creare un collegamento nel browser. Durante l'anteprima non viene caricato nulla.",
    accessTitle: "Accesso al collegamento",
    accessEffect:
      "Chiunque abbia il collegamento può leggere e copiare lo snapshot selezionato fino alla scadenza o fino alla revoca. Viene memorizzato nel tuo account Amble e rimane disponibile quando il computer è offline. Esamina altre informazioni sensibili prima di creare il collegamento.",
    excluded:
      "Vengono condivisi solo i messaggi visibili selezionati. Sono esclusi strumenti, ragionamenti, file, immagini e accessi informatici.",
    oneHour: "1 ora",
    oneDay: "1 giorno",
    sevenDays: "7 giorni",
    expires: "Scade {{time}}",
    open: "Apri collegamento",
    manage: "Gestisci i tuoi collegamenti",
    refresh: "Aggiorna i collegamenti",
    notLoaded: "I collegamenti non sono stati caricati.",
    empty: "Nessun collegamento attivo.",
    revoke: "Revoca collegamento",
    viewerTitle: "Conversazione condivisa",
    viewerScope:
      "Istantanea selezionata di sola lettura. Non è concesso l'accesso al computer o al progetto.",
    loading: "Caricamento conversazione…",
    unavailable:
      "Questo collegamento non è valido, è scaduto, revocato o non disponibile. Chiedi al mittente un nuovo collegamento o aggiorna per verificare la connessione.",
    refreshViewer: "Aggiorna conversazione",
    partial:
      "Questa è una conversazione parziale. Vengono inclusi solo i messaggi selezionati dal mittente.",
    user: "Utente",
    assistant: "Assistente",
    copy: "Copia link",
    create: "Crea collegamento",
    copied: "Collegamento copiato.",
    selectedPreview: "Istantanea selezionata",
  },
  taskConnections: {
    title: "Collega il tuo lavoro",
    scope:
      "Strumenti per nuovi agenti su {{computer}}. Gli agenti in esecuzione mantengono gli strumenti attuali.",
    allTools: "Tutti gli strumenti",
    configured:
      "Configurato su questo computer. L'autenticazione e la disponibilità vengono controllate quando un agente si connette.",
    review: "Rivedere la configurazione",
    setUp: "Imposta la sola lettura",
    useConnections: "Usa Connessioni",
    eligibility: "Verifica l'idoneità",
    guide: "Guida all'installazione",
    states: {
      loading: "Caricamento degli strumenti di questo computer…",
      offline: "Collega questo computer per vedere gli strumenti salvati.",
      olderHost: "Aggiorna questo computer per gestire gli strumenti.",
      denied:
        "Gli strumenti di gestione richiedono l'accesso alle impostazioni del computer.",
      error:
        "Impossibile caricare gli strumenti. Apri Tutti gli strumenti per riprovare.",
    },
    descriptions: {
      github: "Repository, issue, pull request e controlli.",
      linear: "Problema e contesto del progetto.",
      figma: "Contesto di progettazione da file Figma approvati.",
    },
    requirements: {
      github:
        "Richiede un token GitHub o un flusso OAuth supportato dal provider.",
      linear:
        "Richiede una chiave Linear API o un flusso OAuth supportato dal provider.",
      figma:
        "Figma richiede un cliente MCP approvato dal catalogo, accesso all'account idoneo e autenticazione. Amble l'idoneità del cliente non è verificata.",
    },
  },
  botsComputerPane: {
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
  computerUseBots: {
    title: "Bots su questo computer",
    hint: "Bots con account collegati non può utilizzare gli strumenti di utilizzo del computer di questo computer a meno che non li attivi. Altri Bots seguono l'interruttore sopra. Un Bot acceso può utilizzare solo le app consentite; Amble stesso e le sue carte di approvazione vengono sempre rifiutati.",
    computerOff:
      "L'uso del computer è disattivato, quindi queste opzioni non hanno ancora alcun effetto.",
    empty: "Nessun Bot con account collegati su questo computer.",
    loading: "Caricamento Bots...",
    failed:
      "Impossibile caricare Bots. Riprova o aggiorna Amble su questo computer.",
    saveFailed:
      "Impossibile salvare. Gli interruttori mostrano ciò che è stato salvato.",
    retry: "Riprova",
    unnamed: "Senza nome Bot {{id}}",
    confirmTitle: "Lasciare che {{name}} usi questo computer?",
    confirmMessage:
      "Questo Bot legge i contenuti dai suoi account collegati e sarà in grado di fare clic e digitare come te, solo nelle app consentite. Amble stesso e le sue richieste di approvazione non possono mai essere controllati e lo spegnimento di Bot ritira una richiesta che ha già aperto. Un browser consentito può raggiungere qualsiasi sito. Non esiste ancora alcun pulsante Prendi il controllo. Spegnendolo si rifiutano le successive chiamate di utilizzo del computer; uno già in esecuzione finisce.",
    confirmAction: "Accendi",
  },
  botsApprovalCard: {
    eyebrow: "Richiesta di approvazione",
    title: "Il Bot vuole usare {{tool}} su {{server}}",
    expires: "Scade {{time}}",
    details: "Dettagli esatti",
    kind: {
      pay: "Paga o sposta denaro",
      delete: "Elimina qualcosa",
      send: "Invia ad altre persone",
      share: "Condivisioni con altre persone",
      post: "Posta o pubblica",
      credential_change: "Modifica un'impostazione di accesso o di sicurezza",
    },
    answer: {
      once: "Consenti una volta",
      conversation: "Consenti questa conversazione",
      conversationHint:
        "Il Bot lo fa adesso e ripete la stessa azione in questa conversazione senza chiedere.",
      always: "Consenti sempre qui",
      alwaysHint:
        "Il Bot lo fa adesso, e d'ora in poi farà la stessa azione senza chiedere. Per interromperlo, modifica questo strumento nelle impostazioni Bots.",
      deny: "Negare",
      more: "Più scelte",
    },
    state: {
      checking: "Controllo questa richiesta",
      offline:
        "Il computer è offline, quindi non è possibile rispondere a questa richiesta qui. Ti aspetta nelle impostazioni Bots.",
      failed: "Impossibile mostrare questa richiesta ({{code}}).",
      allowedOnce: "Consentito una volta",
      allowedConversation: "Autorizzato per questa conversazione",
      allowedAlways: "Sempre consentito",
      denied: "Negato",
      expired: "Questa richiesta è scaduta prima di ricevere risposta.",
      settled: "Questa richiesta non è più in attesa di risposta.",
      done: "Ha funzionato.",
      unknown:
        "È iniziato, ma Amble non può dire se sia finito. Non è stato eseguito di nuovo.",
      notDone: "L'app ha segnalato un errore.",
    },
    askAgain: "Chiedi di nuovo all'agente",
    askedAgain: "Ha chiesto all'agente",
  },
  botsHandoffCard: {
    eyebrow: "Modifica delle credenziali",
    title: "Il Bot non può modificare un accesso su {{host}}",
    titleNoHost: "Il Bot non può modificare l'accesso su questo sito web",
    body: "Fallo tu stesso nel browser, quindi racconta al Bot cosa è successo. Il Bot non digita mai una password o un codice di sicurezza.",
    did: "L'ho fatto io stesso",
    decline: "Non farlo",
    sent: "Detto al Bot",
    failed:
      "Non è stato possibile raccontare il Bot ({{code}}). Riprova dalla chat.",
  },
  botsStanding: {
    autoReview: {
      title: "Revisione automatica",
      hint: "La revisione intelligente consente al modello scelto di rispondere a un'azione Bot che altrimenti verrebbe richiesta da te. Si applica a ogni Bot su questo computer. Può approvare un'azione a basso rischio solo per quell'azione, negarne un'altra pericolosa o inviarti un'azione incerta. Non vede mai password, cookie, token, file o segreti digitati. È una comodità, non un limite di sicurezza, e qualcuno che controlla l'account di questo computer potrebbe riscriverne il registro.",
      manual: "Manuale",
      manualHint:
        "Ogni azione te lo chiede. Questa è l'impostazione predefinita.",
      smart: "Smart",
      warningGeneral:
        "Un'approvazione risponde ad un'azione. Un modello può essere sbagliato e una decisione automatica non costituisce un limite di sicurezza. Ogni decisione automatica viene scritta in un registro su questo computer prima che abbia effetto; qualcuno che controlla l'account di questo computer potrebbe riscrivere quel registro.",
      warningSmart:
        "La revisione intelligente utilizza un modello per valutare il rischio. Le azioni a basso rischio vengono approvate automaticamente solo per quell'azione. Le azioni veramente pericolose vengono negate automaticamente. I casi incerti passano a un prompt manuale. Denaro, credenziali, cancellazione, invio, condivisione e distacco te lo chiedono sempre e non raggiungono mai la modella. Qualsiasi errore, timeout o risposta poco chiara te lo chiede invece.",
      chainBad:
        "Il registro delle decisioni non è stato verificato, quindi la revisione automatica non funzionerà e Bot te lo chiederà ogni volta. ({{code}})",
      modelHint:
        "Scegli uno dei tuoi modelli configurati. Non viene inviato nulla a un provider che non hai configurato.",
      noModels:
        "Nessun provider configurato è pronto. Configurane prima uno in Impostazioni → AI e agenti.",
      guidanceLabel: "Guida per il revisore",
      guidanceHint:
        "Spiega per cosa la tua organizzazione ha bisogno di una persona o qual è la routine. La sicurezza integrata è ancora al primo posto. Controllalo prima di salvare.",
      checkGuidance: "Controlla la guida",
      saveGuidance: "Salva la guida",
      guidanceSaved: "Guida salvata.",
      guidanceOk:
        "Legge come guida. La sicurezza integrata è ancora al primo posto.",
      guidanceRefused: "Questo non verrà salvato. {{reason}}",
      ackHint:
        "Accendendolo si registra questa frase: un modello da te scelto può consentire azioni ordinarie, può negare un'azione pericolosa, ogni decisione viene registrata, e qualsiasi errore, timeout o risposta poco chiara te lo chiede.",
      turnOn: "Attiva la revisione intelligente",
      turnedOn:
        "Acceso. Agisce solo quando il revisore risponde e la decisione viene registrata; altrimenti te lo chiede.",
      on: "Acceso: {{provider}} · {{model}}",
      turnOff: "Disattiva la revisione intelligente",
      turnedOff: "Spento. Te lo chiede di nuovo.",
      killAll: "Spegni ovunque",
      killed: "Disattivato per ogni Bot su questo computer.",
      failed: "Impossibile modificare questo valore ({{code}}).",
      replayTitle: "Test sulle decisioni recenti",
      replayHint:
        "Esegue il revisore con le tue indicazioni attuali sulle ultime 25 decisioni a cui hai risposto. Ciò comporta fino a 25 chiamate di modello, una per ciascuna. Niente viene salvato.",
      replayRun: "Test sulle decisioni recenti",
      replayDone: "Prova terminata.",
      replaySummary:
        "D'accordo con te il {{agreed}} di {{reviewed}}. Avrebbe lasciato passare {{letThrough}} che hai negato, negato {{denied}} che hai consentito e chiesto informazioni su {{asked}} che hai consentito. {{unreviewed}} non aveva una risposta utilizzabile.",
      replayNone: "Nessuna decisione con risposta da testare ancora.",
      replayRow: "{{summary}} — tu: {{owner}}; revisore: {{would}}. {{reason}}",
      replayOwnerAllow: "consentito",
      replayOwnerDeny: "negato",
      replayWouldProceed: "correrebbe",
      replayWouldDeny: "negherebbe",
      replayWouldAsk: "chiederebbe",
      recentTitle: "Decisioni recenti",
      recentNone: "Nessuno ancora.",
      recent: {
        allow: "{{time}}: eseguito senza chiedere. {{reason}}",
        deny: "{{time}}: negato senza chiedere. {{reason}}",
        ask: "{{time}}: te l'ho chiesto. {{reason}}",
        error: "{{time}}: revisore non riuscito. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "Attivato",
        disabled: "spento",
        killed: "spento ovunque",
        guidance: "la guida è cambiata",
      },
    },
    list: {
      title: "Consentito senza chiedere",
      hint: "Queste azioni vengono eseguite senza prima chiedertelo. Spegnine uno e Bot te lo chiederà di nuovo la volta successiva.",
      empty: "Nulla è permesso senza chiedere questo Bot.",
      scope: {
        conversation: "Per questa conversazione",
        always: "Sempre qui",
      },
      kind: {
        delete: "Eliminazione",
        send: "Invio ad altre persone",
        post: "Inserimento o pubblicazione",
      },
      lastUsed: "Ultimo utilizzo {{time}}",
      neverUsed: "Non ancora utilizzato",
      reference: "Esegui riferimento controllo {{ref}}",
      turnOff: "Disattiva",
      turnOffFor: "Disattiva {{scope}} per {{tool}}",
      turningOff: "Spegnimento",
      turnedOff: "Spento. Il Bot lo chiederà per primo la prossima volta.",
      unavailable:
        "Impossibile leggere l'elenco delle azioni consentite. Finché può, ogni azione chiede prima. ({{code}})",
      failed:
        "Non è stato possibile disattivarlo ({{code}}). È ancora consentito.",
      denied:
        "Solo il proprietario può modificare ciò che è consentito senza chiedere.",
      otherTools: "Altri strumenti",
    },
    whatIf: {
      title: "Cosa succede se",
      hint: "Descrivi un'azione per vedere ogni controllo che incontrerebbe. Non è aperto nulla.",
      address: "Indirizzo della pagina",
      label: "Pulsante o testo del campo (facoltativo)",
      stepLabel: "Fare un passo",
      step: {
        navigate: "Apri pagina",
        click: "Clic",
        type: "Tipo",
      },
      run: "Mostra la risposta",
      checking: "Verifica…",
      failed: "Impossibile verificare. {{code}}",
      unsupported: "Non ancora disponibile su questo computer. Aggiornalo.",
      verdict: {
        runs: "Funzionerebbe senza chiedere.",
        asks: "Te lo chiederebbe prima.",
        blocked: "Le tue regole lo bloccherebbero.",
        owner_does_it: "Sarebbe lasciato a te il compito.",
        never: "Non è mai consentito.",
      },
      control: {
        never_allowed: "Limiti fissi",
        sign_in: "Accessi e password",
        rules: "Le regole del tuo sito",
        always_ask: "Azioni che chiedono sempre",
        ask_first: "Chiedi prima di ogni azione",
      },
      result: {
        passes: "Passa",
        asks: "Te lo chiede",
        stops: "Lo ferma",
        not_reached: "Non raggiunto",
      },
      rule: "Regola {{n}}",
      limit:
        "Una risposta Consenti sempre salvata o una revisione automatica può rispondere a un passaggio che richiede.",
    },
    rulesCheck: {
      covers:
        "Scegli quali siti le azioni del computer di questo Bot possono aprire e utilizzare. Le regole del blocco vincono. I normali strumenti del browser, download, caricamenti, comandi e file non sono coperti.",
      notSetUp:
        "Questo computer non ha record salvati di questa chat come questo di Bot, quindi non è ancora possibile impostare le regole per questo. Avvia una nuova chat con questo Bot su questo computer, quindi riprova. ({{code}})",
      title: "Prova un sito",
      hint: "Scopri cosa farebbero queste regole con una pagina prima che Bot la provi. Non è aperto nulla.",
      address: "Indirizzo del sito",
      kindLabel: "Cosa farebbero i Bot?",
      kind: {
        navigate: "Apri la pagina",
        interact: "Fare clic o digitare nella pagina",
      },
      run: "Controllo",
      checking: "Controllo",
      usingDraft: "Utilizzando le modifiche non salvate.",
      usingSaved: "Utilizzando le regole salvate.",
      fixRules: "Correggi le regole sopra per controllarle.",
      allowed: "Consentito",
      blocked: "Bloccato",
      byRule: "La regola {{n}} decide: {{pattern}}",
      byDefault:
        "Nessuna regola corrisponde a questo sito, pertanto viene applicata l'impostazione per i siti senza corrispondenza.",
      notAddress:
        "Questo non è un indirizzo web che Bot può aprire. Deve iniziare con http:// o https://, e viene bloccato quando esistono regole.",
      previewNote:
        "Chiedi anche prima di ogni azione, quindi aspetterebbe la tua approvazione.",
      failed: "Impossibile eseguire il controllo ({{code}}).",
      unavailable:
        "Le regole del computer non possono ancora essere modificate su questo computer. Aggiorna Amble per usarli.",
    },
  },
  workspaceCleanup: {
    reasonBotRun: "Bot correre",
    reasonAutomationRun: "Pianificazione dell'esecuzione",
  },
  botsPets: {
    look: {
      title: "Come appaiono Bots.",
      hint: "Uno sguardo per ogni Bot su questo dispositivo. Un Bot tiene il proprio animale domestico e lo riprende quando l'aspetto è Animale domestico.",
      pet: "Animale domestico",
      petHint: "Ogni Bot mostra il suo animale domestico o personaggio.",
      orb: "Sfera",
      orbHint:
        "Ciascuna Bot mostra una sfera colorata che rimane la stessa per quella Bot.",
      unknown:
        "Un look salvato da un'altra versione di Amble non è disponibile qui. Bots viene visualizzato come Animale domestico finché non ne scegli uno.",
      pickerNote:
        "Bots vengono visualizzati come sfere su questo dispositivo. Questo animale domestico viene visualizzato quando l'aspetto è impostato su Animale domestico nelle impostazioni Bots.",
    },
    roster: {
      show: "Mostra {{name}}. {{status}}",
      showPlain: "Mostra {{name}}",
      current: "Bot attuale",
      teamChats: "Chat di squadra",
      yourBots: "Il tuo Bots",
    },
  },
  chatHistory: {
    open: "Apri l'allegato della cronologia chat",
    title: "Cronologia chat",
    snapshot:
      "La conversazione originale non è più disponibile. Mostra la copia salvata con questo messaggio.",
    unavailable: "Questa cronologia chat non è più disponibile.",
  },
  botsPersonMemory: {
    title: "Condiviso con tutti i tuoi Bots",
    hint: "I fatti che aggiungi vengono condivisi con tutti i tuoi Bots su questo computer. I fatti che un Bot apprende mentre lavora restano con quel Bot.",
    computer: "Il {{name}}",
    add: "Ricorda un fatto",
    fieldLabel: "Fatto",
    fieldHint:
      "Dato a ogni Bot all'inizio di una nuova conversazione. Le conversazioni più vecchie mantengono ciò che avevano.",
    save: "Salva",
    cancel: "Annulla",
    edit: "Modifica",
    forget: "Dimentica",
    use: "Utilizza questo fatto: {{fact}}",
    sourceOwner: "Aggiunto da te",
    sourceBot: "Ritirato da un Bot",
    shared: "Condiviso",
    paused: "In pausa",
    count: "{{count}} di {{limit}} fatti",
    loading: "Caricamento fatti condivisi…",
    empty:
      "Nessun fatto condiviso ancora. Aggiungine uno con Ricorda un fatto.",
    unavailable:
      "I fatti condivisi non saranno disponibili finché il computer non sarà connesso e aggiornato.",
    denied:
      "Solo il proprietario di questo computer può vedere o modificare i fatti condivisi.",
    loadError: "Impossibile caricare i fatti condivisi.",
    retry: "Riprova",
    conflict:
      "Questo fatto è cambiato altrove. L'elenco è stato aggiornato. Riprova.",
    limit:
      "Puoi conservare fino a {{limit}} fatti condivisi. Dimenticatene uno per aggiungerne un altro.",
    invalid:
      "Questo fatto non può essere salvato. Controlla il testo e riprova.",
    forbidden: "Solo il proprietario può modificare i fatti condivisi.",
    failed: "Impossibile salvare la modifica. Riprova.",
    botOnly: "Solo questo Bot.",
    botSourceOwner: "Aggiunto da te",
    botSourceBot: "Ritirato dal Bot",
  },
  botsCheckIns: {
    title: "Check-in",
    hint: "Un addetto al check-in controlla una cosa per te e lascia una breve nota. Si limita a eseguire ricerche e report e non viene avviato nulla finché non scegli quando.",
    loading: "Leggendo i check-in...",
    unavailable:
      "I check-in non saranno disponibili finché il computer non sarà connesso e aggiornato.",
    denied: "Solo il proprietario di questo computer può gestire i check-in.",
    loadError: "Impossibile leggere i check-in.",
    retry: "Riprova",
    empty:
      "Nessun check-in ancora. Aggiungine uno per far sì che questo Bot guardi qualcosa e riferisca.",
    add: "Nuovo check-in",
    subject: "Cosa controllare",
    subjectHint:
      "Poche parole, ad esempio Avvia brief in Notion o La tua casella di posta.",
    focus: "Cosa cercare",
    focusHint: "Opzionale. Di' ciò che conta che valga la pena dirtelo.",
    trigger: "Quando effettuare il check-in",
    triggerPlaceholder: "Scegli quando",
    trigger_schedule: "Secondo un programma",
    trigger_source: "Quando qualcosa cambia",
    trigger_manual: "Solo quando lo chiedo",
    cadence: "Quante volte",
    cadencePlaceholder: "Scegli quanto spesso",
    cadenceFloor: "Mai più spesso di ogni 15 minuti.",
    manualNote:
      "Niente funziona da solo. Utilizza Check in now quando lo desideri.",
    sourceNote:
      "Un check-in che reagisce a una fonte connessa viene impostato in Attività, dove controlli prima la fonte esatta.",
    sourceOpen: "Configura in Attività",
    safety:
      "A un check-in viene chiesto di guardare e segnalare, di non cambiare nulla. Se ha bisogno della tua approvazione, ti aspetta.",
    save: "Salva il check-in",
    cancel: "Annulla",
    working: "Al lavoro…",
    statusOn: "Attivato",
    statusPaused: "In pausa",
    statusManual: "Solo quando lo chiedi",
    customSchedule: "Programma personalizzato",
    next: "Successivo: {{when}}",
    noRun: "Non è ancora stato eseguito nulla.",
    resultUnknown: "Impossibile leggere la cronologia delle corse.",
    resultRunning: "In esecuzione dal {{when}}",
    resultFinished: "Ultimo finito {{when}}",
    resultFailed: "L'ultima esecuzione non è riuscita {{when}}",
    now: "Effettua il check-in adesso",
    pause: "Pausa",
    resume: "Riprendi",
    remove: "Rimuovi",
    removeAsk: "Rimuovere questo check-in?",
    removeYes: "Sì, rimuovi",
    keep: "Mantenere",
    more: "{{count}} altro in Programmazione e attività",
    errSubject: "Di' cosa controllare.",
    errTooLong: "Quel testo è troppo lungo.",
    errSecret:
      "Rimuovi password, chiavi e token dal testo. Un check-in non ne ha mai bisogno.",
    errTrigger: "Scegli quando effettuare il check-in.",
    errCadence: "Scegli quanto spesso.",
    errBusy: "Questa chat è occupata. Riprovare quando è inattivo.",
    errPaused: "Bots sono in pausa su questo computer. Riprenderli prima.",
    errFloor: "Questo è più spesso del minimo di 15 minuti.",
    errCap:
      "Hai raggiunto il limite delle corse programmate. Mettine prima in pausa uno.",
    errFailed: "Impossibile completarlo. Niente è stato cambiato. ({{code}})",
    offerTitle: "Tieni d'occhio {{subject}}?",
    offerBody:
      "Questo Bot lo guarderà e ti dirà quando qualcosa ha bisogno di te. Si limita a osservare e segnalare e non è pianificato nulla finché non lo accendi.",
    offerFocus: "Cerca: {{focus}}",
    offerAccept: "Attiva",
    offerDecline: "Non ora",
    offerDeclined:
      "Nessun check-in il {{subject}}. Puoi aggiungerne uno in Check-in.",
    offerOn: "È impostato un check-in su {{subject}}. Modificalo in Check-in.",
    errDuplicate:
      'Hai già "{{name}}". Modificalo o rimuovilo invece di aggiungerne un altro.',
    itemsTitle: "Ha bisogno di te",
    itemFrom: "Dal check-in il {{subject}}",
    itemWork: "Lavoraci sopra",
    itemHide: "Nascondere",
    itemStaged:
      "Aggiunto alla tua casella di messaggio. Controllalo e invialo quando sei pronto.",
    itemStagedAlready: "Questo è già nella tua casella di messaggio.",
    errStage:
      "Impossibile aggiungerlo alla tua casella di messaggio. Apri questa chat e riprova. ({{code}})",
    itemFromBot: "Dal check-in di {{bot}} il {{subject}}",
  },
  activityAnswer: {
    answer: "Rispondi qui",
    hide: "Nascondi le risposte",
  },
  botsAppMemory: {
    title: "Memoria da un'app",
    intro:
      "Spento finché non lo scegli. Questo computer legge un'operazione circa una volta all'ora e il tuo Bot può guardare la copia. Il testo delle app non è attendibile: altre persone potrebbero averlo scritto.",
    loading: "Caricamento…",
    loadFailed: "Impossibile caricare la memoria dell'app di questo Bot.",
    retry: "Riprova",
    none: "Nessuna memoria dell'app",
    chooseApp: "Scegli un'app qui sopra per scegliere cosa ricordare.",
    noEligible:
      "Niente in questa app può essere letto in questo modo. Attiva una risorsa o disattiva Chiedi prima per uno strumento che legge solo.",
    operation: "Cosa leggere",
    operationPlaceholder: "Scegli cosa leggere",
    resource: "Risorsa: {{name}}",
    tool: "Strumento: {{name}}",
    arguments: "Impostazioni per lo strumento (JSON)",
    argumentsInvalid: "Inserisci un oggetto JSON, ad esempio {}",
    duration: "Continua a leggere per",
    days: "{{count}} giorni",
    save: "Salva e leggi ora",
    saving: "Lettura…",
    saveFailed: "Impossibile salvare la fonte. Riprova.",
    notEligible:
      "Questo computer non lo leggerà. Deve solo leggere e Chiedi prima deve essere disattivato.",
    limit: "Troppe Bots mantengono la memoria dell'app su questo computer.",
    reads: "Legge {{operation}} da {{app}}",
    statusOk: "Leggi {{when}}",
    statusWaiting: "Non ancora letto",
    statusFailed: "L'ultima lettura non è riuscita",
    statusNeedsReview:
      "L'accesso è cambiato, quindi la copia è stata eliminata. Scegli di nuovo la fonte.",
    statusMemoryOff:
      "La memoria è disattivata o Bot è in pausa. Non viene letto nulla.",
    staleNote:
      "La copia è vecchia di più di un giorno, quindi il Bot non gli è stato fornito.",
    cutNote: "La copia è stata tagliata a 4.096 byte.",
    until: "Si ferma il {{when}}",
    copy: "Testo copiato (dall'esterno, non attendibile)",
    readNow: "Leggi ora",
    change: "Modifica",
    remove: "Rimuovi",
    removeTitle: "Rimuovere la memoria dell'app?",
    removeMessage:
      "La copia viene eliminata e questo computer smette di leggere l'app per questo Bot.",
    cancel: "Annulla",
    actionFailed: "Non ha funzionato. Riprova.",
  },
  botsAskLog: {
    open: "Fai una domanda",
    close: "Chiudi",
    question: "La tua domanda",
    placeholder: "Cosa non è riuscito ieri?",
    model: "Modello da chiedere",
    modelPlaceholder: "Scegli un modello",
    noModels:
      "Nessun modello su questo computer può essere richiesto. Configurane uno in Impostazioni > AI e agenti.",
    modelsFailed: "Impossibile caricare i modelli.",
    sends:
      "La tua domanda e i tuoi nomi Bots vengono inviati a questa modella. Non viene inviata alcuna riga di log.",
    ask: "Chiedere",
    asking: "Chiedendo…",
    failed:
      "Impossibile trasformare la domanda in filtri. Riprova o chiedi in un altro modo.",
    showing: "Visualizzazione delle righe per la tua domanda: {{filters}}",
    showingAll: "La tua domanda seleziona ogni riga.",
    partly: "Le righe rispondono solo in parte.",
    cannot: "Il registro non può rispondere a questa domanda.",
    clear: "Mostra tutte le righe",
    bot: "Bot: {{name}}",
    startedBy: "Iniziato da: {{kind}}",
    automated: "Corse automatizzate",
    yours: "Esecuzioni che hai iniziato",
    failedRows: "non riuscito",
    startedRows: "Iniziato",
    since: "Da {{time}}",
    until: "Fino al {{time}}",
  },
  botsGenerative: {
    basisRead: "Leggi da: {{sources}}",
    basisGiven: "Dalle cifre che hai fornito",
    basisRecalled: "Non selezionato: il Bot ha ricordato queste cifre",
    asOf: "A partire dal {{when}}",
    total: "Totale: {{value}}",
    target: "{{value}} di {{target}}",
    overTarget: "Oltre l'obiettivo",
    sortBy: "Ordina per {{column}}",
    doneCount: "{{done}} di {{total}} fatto",
    done: "Fatto",
    notDone: "Non fatto",
    toneGood: "Buone notizie",
    toneCaution: "Dritta",
    toneProblem: "Problema",
    sent: "Inviato",
    answered: "Hai risposto dopo questo.",
    readOnly: "Rispondi nella conversazione di Bot.",
    sendFailed: "Impossibile inviare la risposta. Riprova.",
    submit: "Invia risposte",
    optional: "Opzionale",
    select: "Scegli",
    required: "Compila questo campo.",
    tooLong: "Utilizza 2.000 caratteri o meno.",
    email: "Inserisci un indirizzo email valido.",
    option: "Scegli una delle opzioni elencate.",
    number: "Inserisci un numero.",
    min: "Inserisci {{min}} o più.",
    max: "Inserisci {{max}} o meno.",
    reportTitle: "Bot attività",
    reportPeriod: "Ultimi {{days}} giorni",
    reportLoading: "Attività di lettura...",
    reportDenied:
      "Solo il proprietario di questo computer può visualizzare questo rapporto.",
    reportUnavailable:
      "Questo rapporto necessita di una connessione a un computer che conserva il registro dell'attività.",
    reportEmpty: "Nessuna Bot esecuzione in questo periodo.",
    reportRow:
      "Esecuzioni: {{started}} · Automatica: {{unattended}} · Non riuscita: {{failed}}",
    reportPartial: "I conteggi coprono solo i record {{count}} più recenti.",
    retry: "Riprova",
  },
  botsRoomTranscript: {
    viewLabel: "Vista della camera",
    viewChat: "Chiacchierata del coordinatore",
    viewTranscript: "Trascrizione della stanza",
    title: "Trascrizione della stanza",
    hint: "Risposte dai Bots in questa stanza, in un unico posto. Ciascuno Bot continua a lavorare nella propria conversazione e mantiene solo il proprio accesso.",
    loading: "Leggendo la stanza…",
    empty:
      "Niente qui ancora. Le risposte e i passaggi da Bots di questa stanza vengono visualizzati qui.",
    unavailable:
      "La trascrizione della stanza necessita che questo computer sia connesso e aggiornato.",
    denied:
      "Solo il proprietario di questo computer può leggere la trascrizione della stanza.",
    notFound: "Questa stanza non è ancora su questo computer.",
    loadError: "Non sono riuscito a leggere la trascrizione della stanza.",
    retry: "Riprova",
    refresh: "Aggiorna",
    older: "Mostra più vecchio",
    olderLoading: "Caricamento…",
    windowNote:
      "Qui vengono letti solo gli ultimi messaggi di ciascun Bot. Quelli più vecchi sono nella conversazione di quello stesso Bot.",
    membersNote: "Questa stanza ha più Bots di quelli letti qui.",
    unreadable: "Nessuna conversazione da leggere ancora: {{names}}.",
    youTo: "Tu a {{bot}}",
    handoff: "{{from}} ha affidato il lavoro a {{to}}",
    notice: "Nota per {{bot}}",
    shortened:
      "Ridotto qui. Il messaggio completo si trova nella conversazione di {{bot}}.",
    unknownBot: "Bot",
  },
  botsLiveVoice: {
    deviceOnly:
      "La voce di questo bot è installata solo su questo dispositivo, quindi la chiamata utilizza la voce del computer.",
    hostDefault:
      "Questo computer non può riprodurre la voce di questo bot dal vivo, quindi la chiamata utilizza la sua voce predefinita.",
  },
  botsTracking: {
    title: "Tracciamenti delle pagine",
    hint: "Un monitoraggio esamina una pagina Web in base a un programma scelto e ti informa in questa chat quando la tua condizione è soddisfatta. Legge solo la pagina. Non viene eseguito nulla finché non lo riprendi.",
    loading: "Lettura dei tracciamenti…",
    unavailable:
      "Le rilevazioni non saranno disponibili finché il computer non sarà connesso e aggiornato.",
    denied:
      "Solo il proprietario di questo computer può gestire i tracciamenti.",
    loadError: "Impossibile leggere i tracciamenti.",
    retry: "Riprova",
    empty:
      "Nessun tracciamento ancora. Aggiungine uno per guardare una pagina per questo Bot.",
    add: "Nuovo monitoraggio",
    safety:
      "Sola lettura. Password, cookie e token non vengono mai memorizzati. Se una pagina richiede l'accesso, accedi tu stesso.",
    fieldTitle: "Nome",
    fieldUrl: "Indirizzo della pagina",
    fieldUrlHint: "Un indirizzo web che inizia con https://.",
    fieldCondition: "Dimmi quando",
    condPlaceholder: "Scegli una condizione",
    cond_change: "La pagina cambia",
    cond_contains: "La pagina contiene del testo",
    cond_price: "Un prezzo scende al di sotto di un importo",
    fieldContains: "Testo da cercare",
    fieldPrice: "Prezzo sotto",
    fieldInterval: "Quanto spesso controllare",
    intervalPlaceholder: "Scegli quanto spesso",
    intervalFloor: "Mai più spesso di ogni 15 minuti.",
    int_15: "Ogni 15 minuti",
    int_30: "Ogni 30 minuti",
    int_60: "Ogni ora",
    int_360: "Ogni 6 ore",
    int_1440: "Ogni giorno",
    int_10080: "Ogni settimana",
    everyMinutes: "Ogni {{minutes}} minuti",
    save: "Crea monitoraggio",
    cancel: "Annulla",
    working: "Al lavoro…",
    now: "Controlla ora",
    pause: "Pausa",
    resume: "Riprendi",
    remove: "Elimina",
    removeAsk: "Eliminare questo monitoraggio?",
    removeYes: "Elimina",
    keep: "Mantenere",
    statePaused: "In pausa",
    stateActive: "Attivo",
    stateChecking: "Controllo adesso",
    next: "Prossimo controllo {{when}}",
    never: "Non ancora verificato",
    last: "Ultimo controllo {{when}}",
    condSummary_change: "Quando la pagina cambia",
    condSummary_contains: 'Quando la pagina contiene "{{text}}"',
    condSummary_price: "Quando un prezzo è inferiore a {{amount}}",
    out_baseline:
      "Primo sguardo salvato. Da qui in poi vengono segnalate le modifiche.",
    out_unchanged: "Nessun cambiamento",
    out_quiet: "Solo piccole modifiche, non segnalate",
    out_matched: "Condizione soddisfatta",
    out_still_matched: "Ancora incontrato, già segnalato",
    out_not_matched: "Condizione non soddisfatta",
    out_needs_sign_in: "Serve l'accesso",
    out_failed: "Impossibile leggere la pagina",
    reason: "Motivo: {{reason}}",
    needsSignIn: "Serve l'accesso",
    needsSignInHint:
      "È necessario che tu acceda a questa pagina. I controlli verranno interrotti finché non lo farai. Accedi tu stesso nel browser di questo Bot, quindi seleziona Controlla ora.",
    signIn: "Accedi",
    signInSent:
      "Il browser del tuo Bot ti sta aspettando. Accedi lì, quindi seleziona Controlla ora.",
    signInNone: "Questo Bot non ha accesso al browser con cui accedere.",
    errTitle: "Inserisci un nome.",
    errUrl: "Inserisci un indirizzo web che inizi con https://.",
    errContains: "Inserisci il testo da cercare.",
    errPrice: "Inserisci un importo superiore a zero.",
    errInterval: "Scegli la frequenza con cui controllare.",
    errCondition: "Scegli una condizione.",
    errLimit: "Questo Bot o computer ha raggiunto il limite di tracciamenti.",
    errBusy: "Quel monitoraggio è occupato. Riprova tra un attimo.",
    errFailed: "Non ha funzionato. Niente è stato cambiato.",
    errDenied: "Solo il proprietario di questo computer può farlo.",
    errNotFound: "Quel tracciamento non esiste più.",
  },
  botCheckpoints: {
    title: "Punti di controllo del file di lavoro",
    hint: "Le istantanee vengono scattate all'inizio di un turno Bot, prima delle sue modifiche. Annulla solo la comodità, non una sandbox.",
    enable: "Salva i checkpoint",
    enableHint:
      "Disattivato per impostazione predefinita. Viene conservata una copia shadow separata; il file .git del progetto non viene mai scritto.",
    take: "Salva un checkpoint adesso",
    saved: "Punto di controllo salvato",
    unchanged: "Non è cambiato nulla dall'ultimo checkpoint",
    empty: "Nessun checkpoint ancora",
    show: "Mostra modifiche",
    wouldChange: "I file {{count}} differiscono dall'albero di lavoro",
    truncated: "Vengono elencate solo le prime 500 modifiche.",
    confirmRestore:
      "Il ripristino sovrascrive questi file di lavoro. Per prima cosa viene effettuato un controllo di sicurezza.",
    restore: "Ripristinare",
    restoreConfirm: "Ripristina i file di lavoro",
    restored:
      "File di lavoro ripristinati. È stato mantenuto un posto di controllo di sicurezza.",
    cancel: "Annulla",
    off: "I checkpoint sono disattivati. Accendine uno per registrarli.",
    bot: "Bot",
    noBots: "Ancora nessun Bot con uno spazio di lavoro host",
    files: "{{files}} file",
    triggerTurnStart: "Preso all'inizio del turno",
    triggerManual: "Preso manualmente",
    triggerDaily: "Copia quotidiana",
    restoring: "Ripristino dei file di lavoro…",
    dailyHint:
      "Mentre i checkpoint sono attivi, viene salvata anche una copia al giorno. Vengono conservate le ultime 7 copie giornaliere.",
    triggerBeforeRestore: "Copia di sicurezza prima del ripristino",
    unavailable: "I checkpoint non sono disponibili al momento.",
  },
  botCurator: {
    title: "Mantenimento delle abilità",
    hint: "Stanco dopo 14 giorni invariati, revisione dell'archivio dopo 30. Non elimina mai; le competenze archiviate possono essere ripristinate.",
    enable: "Rivedi le abilità obsolete",
    enableHint:
      "Disattivato per impostazione predefinita. Vengono prese in considerazione solo le competenze sbloccate e create dall'agente che non vengono utilizzate da alcuna pianificazione.",
    preview: "Anteprima",
    run: "Invia proposte di archivio",
    empty: "Nessuna competenza idonea al momento",
    archiveAfter: "{{days}} giorni invariati · revisione dell'archivio",
    staleAfter: "{{days}} giorni invariati · obsoleto",
    pin: "Fissa",
    unpin: "Non fissare",
    skipped:
      "{{count}} competenze saltate (appuntate, pianificate, create dal proprietario o già proposte).",
    archived: "Archiviato dal curatore",
    restore: "Richiedi ripristino",
    restoreQueued:
      "Ripristina la proposta in coda per la revisione del proprietario.",
    proposed:
      "{{count}} archivia le proposte in coda per la revisione del proprietario.",
    unavailable: "Il curatore non è disponibile in questo momento.",
  },
  botImport: {
    title: "Importa un pacchetto Bot.",
    hint: "L'anteprima non crea nulla. La creazione del Bot, l'abilitazione dei programmi, l'installazione delle competenze e la concessione delle connessioni rimangono ai rispettivi proprietari.",
    preview: "Anteprima",
    empty: "Incolla prima un Bot pacchetto JSON.",
    invalid: "Questo non è un pacchetto Bot valido.",
    placeholder: "Incolla amble.bot-package/1 JSON",
    paused: "{{count}} pianificazioni, tutte disabilitate",
    disabled: "disabilitato",
    pendingReview: "in attesa di revisione",
    connectionNeedsOwner: "la connessione necessita del Proprietario",
    excluded: "{{count}} file con aspetto credenziale esclusi",
    nothingCreated: "L'anteprima non ha creato nulla.",
  },
  agUiSettings: {
    title: "Agenti remoti",
    hint: "Connetti un Bot a un agente che viene eseguito da qualche altra parte e parla AG-UI. Aggiungi il suo indirizzo e, se ne ha bisogno, una chiave. La chiave viene salvata su questo computer e non viene mai più mostrata.",
    noTools:
      "Amble non offre i propri strumenti a un agente remoto. Gli strumenti eseguiti dall'agente vengono eseguiti dalla sua parte e qualsiasi approvazione richiesta viene visualizzata come la consueta richiesta di autorizzazione.",
    loading: "Lettura degli agenti remoti…",
    unavailable:
      "Gli agenti remoti non saranno disponibili finché il computer non sarà connesso e aggiornato.",
    denied:
      "Solo il proprietario di questo computer può gestire gli agenti remoti.",
    loadError: "Impossibile leggere gli agenti remoti.",
    retry: "Riprova",
    empty:
      "Nessun agente remoto ancora. Aggiungine uno per sostenere un Bot con esso.",
    add: "Aggiungi agente remoto",
    noHost: "Indirizzo non utilizzabile",
    state_untested: "Non ancora testato",
    state_available: "Disponibile",
    state_unavailable: "Non disponibile",
    keySaved: "Chiave salvata su questo computer",
    noKey: "Nessuna chiave salvata",
    sentIn: "inviato in {{header}}",
    privateConfirmed: "Hai confermato che questo indirizzo è sulla tua rete.",
    testedOk: "Test di connessione superato.",
    disclosure:
      "Questo Bot viene eseguito su un agente presso {{host}}. Amble invia la tua conversazione, inclusi i risultati dello strumento. Amble non può vedere o limitare ciò che fa l'agente da solo.",
    thisAddress: "l'indirizzo che hai inserito",
    fieldName: "Nome",
    fieldUrl: "Indirizzo dell'agente",
    fieldUrlHint:
      "Un indirizzo che inizia con https://. Un agente in esecuzione su questo computer può utilizzare http://localhost.",
    fieldUrlHintEdit: "Salvato: {{host}}. Lascia vuoto per mantenerlo.",
    fieldFramework: "Quadro (facoltativo)",
    fieldKey: "Chiave (opzionale)",
    fieldKeyHint: "Salvato su questo computer. Non viene mai più mostrato.",
    fieldKeyHintEdit:
      "Lascia vuoto per mantenere la chiave salvata. Una nuova chiave la sostituisce.",
    fieldHeader: "Intestazione che porta la chiave (facoltativo)",
    fieldHeaderHint:
      "Lascia vuoto per inviarlo come Autorizzazione: Al portatore.",
    confirmDisclosure:
      "Mi risulta che questo agente si trovi all'esterno di Amble e riceva la mia conversazione",
    confirmPrivate: "So che questo è sulla mia rete",
    privateHint:
      "Gli indirizzi su una rete domestica o aziendale vengono rifiutati a meno che non confermi qui l'host e la porta esatti. Devono comunque utilizzare https. L'indirizzo viene controllato nuovamente ogni volta che Amble si connette.",
    save: "Salva",
    cancel: "Annulla",
    working: "Al lavoro…",
    test: "Verifica connessione",
    edit: "Modifica",
    remove: "Rimuovi",
    removeKey: "Rimuovi chiave",
    removeAsk: "Rimuovere questo agente remoto e la relativa chiave?",
    removeYes: "Rimuovi",
    keep: "Mantenere",
    errName: "Inserisci un nome.",
    errUrl: "Inserisci un indirizzo che inizi con https://.",
    errDisclosure: "Conferma che questo agente riceve la tua conversazione.",
    errHeader:
      "Utilizza un nome di intestazione composto da lettere, cifre e trattini.",
    errKey: "La chiave può contenere solo caratteri visibili, senza spazi.",
    code_AGUI_UNAUTHORIZED: "L'agente ha rifiutato la chiave.",
    code_AGUI_UNREACHABLE: "Non è stato possibile raggiungere l'agente.",
    code_AGUI_TIMEOUT: "L'agente non ha risposto in tempo.",
    code_AGUI_PROTOCOL_ERROR:
      "L'indirizzo ha risposto, ma non come agente AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "L'indirizzo reindirizza da qualche altra parte. Amble non segue i reindirizzamenti; utilizzare l'indirizzo finale.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Questo indirizzo è rifiutato. Deve essere https a un indirizzo pubblico o a questo computer; un indirizzo su una rete domestica o aziendale necessita della conferma di cui sopra.",
    code_AGUI_ENDPOINT_INVALID: "Questo non è un indirizzo utilizzabile.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Conferma che questo agente riceve la tua conversazione, quindi salva di nuovo.",
    code_AGUI_CREDENTIAL_MISSING:
      "Impossibile leggere la chiave salvata. Inseriscilo di nuovo.",
    code_AGUI_RESPONSE_TOO_LARGE: "L'agente inviato più di Amble accetterà.",
    code_AGUI_CONFIG_INVALID: "Le impostazioni non sono state accettate.",
    code_unknown: "Qualcosa è andato storto. Riprova.",
  },
  eventTriggers: {
    title: "Gli eventi si attivano",
    hint: "Un trigger di evento riattiva questo Bot quando succede qualcosa altrove: un webhook, una richiesta pull GitHub, un problema Linear o un errore Sentry. Non funziona mai con un timer. Se il Bot ha bisogno della tua approvazione per qualcosa, ti aspetta.",
    loading: "La lettura dell'evento attiva...",
    unavailable:
      "I trigger di eventi non sono disponibili finché il computer non è connesso e aggiornato.",
    denied:
      "Solo il proprietario di questo computer può gestire gli attivatori di eventi.",
    loadError: "Impossibile leggere i trigger di evento.",
    retry: "Riprova",
    empty:
      "Nessun evento si attiva ancora su questo Bot. Scegli Quando cambia qualcosa per aggiungerne uno.",
    listTitle: "L'evento si attiva su questo Bot",
    add: "Nuovo trigger di eventi",
    fieldName: "Nome",
    fieldNameHint: "Poche parole, ad esempio Distribuzione terminata.",
    fieldInstruction: "Cosa dovrebbero fare i Bot",
    fieldInstructionHint:
      "Detto al Bot ogni volta che si sveglia. I dati di un webhook non vengono mai passati al Bot. Gli eventi GitHub, Linear e Sentry aggiungono un breve riepilogo pulito contrassegnato come non attendibile.",
    fieldMode: "Quando si sveglia",
    modePlaceholder: "Scegli cosa succede",
    mode_ask: "Guarda e dimmi soltanto",
    mode_act:
      "Agisci, ma chiedimelo prima di tutto ciò che necessita di approvazione",
    fieldSource: "Da dove provengono gli eventi",
    sourcePlaceholder: "Scegli una fonte",
    source_webhook: "Qualsiasi webhook",
    source_github: "GitHub",
    source_linear: "Linear",
    source_sentry: "Sentinella",
    fieldSecret: "Firma segreta",
    fieldSecretHint:
      "Il segreto che hai impostato con {{vendor}}. Viene salvato su questo computer e non viene mai più mostrato.",
    fieldEvents: "Eventi",
    fieldEventsHint: "Scegline almeno uno. Nessuno è stato scelto per te.",
    filtersHint:
      "Opzionale. Solo gli eventi che corrispondono a ogni filtro riattivano il Bot.",
    filter_repo: "Repository (proprietario/nome)",
    filter_label: "Etichetta",
    filter_project: "Progetto",
    filter_conclusion: "Conclusione, ad esempio fallimento",
    fieldExpiry: "Continua così per",
    fieldExpiryRenew: "Rinnova per (facoltativo)",
    expiryPlaceholder: "Scegli quanto tempo",
    expiryOne: "1 giorno",
    expiryMany: "{{count}} giorni",
    expiryHint:
      "Un trigger si spegne quando questo si esaurisce. Puoi rinnovarlo qui. Il più lungo è di 31 giorni.",
    safety:
      "Indirizzi e segreti vengono visualizzati una volta, quando li crei o li sostituisci, e non possono essere riletti. Ogni scia viene scritta nella cronologia delle corse di Bot e una scia che nessuno sta guardando non può approvare nulla da sola.",
    save: "Salva trigger di evento",
    saveChanges: "Salva modifiche",
    cancel: "Annulla",
    working: "Al lavoro…",
    stateOn: "Attivato",
    statePaused: "In pausa",
    stateExpired: "Scaduto",
    stateReview: "Ha bisogno della tua recensione",
    stateGone: "Attività rimossa",
    sourceWebhook: "Webhook",
    sourceVendor: "{{vendor}}: {{events}}",
    expiresOn: "Spegne {{when}}",
    expiredOn: "Scaduto {{when}}",
    noDeliveries: "Non è ancora arrivato nulla.",
    deliveries: "Consegne ricevute: {{count}}",
    lastSettled: "L'ultima consegna è stata consegnata al Bot.",
    lastAccepted: "L'ultima consegna è in attesa che il Bot sia gratuito.",
    lastUnknown:
      "Non è stato possibile confermare l'ultima consegna. Controlla la cronologia delle corse di Bot.",
    lastExpired:
      "L'ultima consegna ha aspettato troppo a lungo e non è stata eseguita.",
    reviewNote:
      "L'attività dietro questo trigger è cambiata al di fuori di questo editor. Leggilo, quindi scegli Rivedi e continua a usarlo di nuovo.",
    goneNote:
      "Il compito dietro questo fattore scatenante è svanito. Elimina il trigger.",
    turnOn: "Attiva",
    pause: "Pausa",
    edit: "Modifica",
    rotate: "Nuove credenziali",
    replaceSecret: "Sostituisci segreto",
    review: "Rivedi e conserva",
    remove: "Elimina",
    removeAsk: "Eliminare questo attivatore di evento?",
    removeYes: "Sì, cancella",
    keep: "Mantenere",
    secretNew: "Nuovo segreto",
    secretSave: "Salva segreto",
    issuedTitle: "Salva questo adesso. Viene mostrato una sola volta.",
    issuedPath: "Percorso di consegna",
    issuedPathHint:
      "Aggiungilo all'indirizzo del percorso che utilizzi per raggiungere questo computer.",
    issuedToken: "Gettone al portatore",
    issuedSigning: "Firma segreta",
    issuedVendorNote:
      "Indirizzare il mittente a questo percorso. Il segreto che hai inserito rimane su questo computer.",
    issuedPaused:
      "Il trigger è in pausa. Accendilo quando il mittente è pronto.",
    issuedDone: "L'ho salvato",
    errName: "Dategli un nome.",
    errInstruction: "Dì cosa dovrebbe fare il Bot.",
    errTooLong: "Quel testo è troppo lungo.",
    errSecretText:
      "Rimuovi password, chiavi e token dal testo. Un trigger non ne ha mai bisogno.",
    errMode: "Scegli cosa succede quando si sveglia.",
    errSource: "Scegli da dove provengono gli eventi.",
    errSecret: "Immettere il segreto della firma, da 8 a 256 caratteri.",
    errEvents: "Scegli almeno un evento.",
    errExpiry: "Scegli per quanto tempo tenerlo acceso.",
    failDenied:
      "Solo il proprietario di questo computer può gestire gli attivatori di eventi.",
    failLimit:
      "Questo computer ha raggiunto il limite di attivazioni o pianificazioni di eventi.",
    failReview:
      "L'attività è cambiata al di fuori di questo editor. Scegli Rivedi e continua prima di accenderlo.",
    failExpired:
      "Questo trigger è scaduto. Modificalo e scegli prima una nuova lunghezza.",
    failNotFound: "Quel trigger di evento non esiste più.",
    failInvalid: "Il computer non è riuscito ad accettare tali impostazioni.",
    failFailed: "Qualcosa è andato storto. Codice: {{code}}",
  },
  botsPresets: {
    title: "Aggiungi un'app da una preimpostazione",
    hint: "Una preimpostazione inserisce per te l'indirizzo del server di un'app. Niente viene salvato, effettuato l'accesso o attivato finché non lo controlli e premi Salva.",
    search: "Cerca preimpostazioni",
    empty: "Nessuna preimpostazione corrisponde alla tua ricerca.",
    state_offline:
      "Le preimpostazioni non sono disponibili finché il computer non viene collegato.",
    state_olderHost:
      "Aggiorna l'app Amble su questo computer per aggiungere app dalle preimpostazioni.",
    state_denied: "Solo il proprietario di questo computer può aggiungere app.",
    state_loading: "Lettura dei tuoi server salvati...",
    state_error: "Impossibile leggere i server salvati.",
    retry: "Riprova",
    available: "Disponibile",
    unavailable: "Non disponibile",
    added:
      "Aggiunto come {{server}}. L'aggiunta non dimostra che l'accesso funziona.",
    server: "Server: {{host}}",
    auth_oauth: "Accedi con il tuo account {{name}}.",
    "auth_bearer-token": "È necessario un token di accesso creato in {{name}}.",
    "auth_api-key": "Richiede una chiave API che ottieni da {{name}}.",
    auth_none: "Non è necessario effettuare l'accesso.",
    "auth_optional-key":
      "Funziona senza effettuare l'accesso, con i limiti del provider. Per limiti più alti, aggiungi la sua chiave API nel foglio.",
    reads: "Può leggere: {{list}}.",
    writes: "Può cambiare: {{list}}.",
    writesOff:
      "Le modifiche rimangono disattivate finché non le attivi e ognuna chiede per prima.",
    readOnly:
      "Sola lettura. Questa preimpostazione non offre azioni di modifica.",
    add: "Aggiungi",
    addLabel: "Aggiungi {{name}} da una preimpostazione",
    cap_search: "Cerca",
    cap_readWeb: "pagine web pubbliche",
    cap_readPages: "pagine e database",
    cap_readRepositories: "repository",
    cap_readIssues: "questioni e progetti",
    cap_changePages: "creare e modificare pagine",
  },
  connectors: {
    title: "Connessioni dell'app",
    hint: "Connetti il ​​server di un'app agli agenti su questo computer. Accedi o aggiungi una chiave. Ogni strumento lo richiede per primo e le azioni di modifica rimangono disattivate finché non le consenti.",
    search: "Cerca app",
    empty: "Nessuna app corrisponde alla tua ricerca.",
    offline:
      "Le connessioni alle app non sono disponibili finché questo computer non viene connesso.",
    olderHost:
      "Aggiorna l'app Amble su questo computer per connettere le app da questo elenco.",
    denied: "Solo il proprietario di questo computer può connettere le app.",
    loading: "Leggendo il catalogo delle app...",
    loadError: "Impossibile leggere il catalogo delle app. ({{code}})",
    retry: "Riprova",
    refresh: "Aggiorna",
    preview:
      "{{name}} è nell'anteprima del fornitore. Il suo server potrebbe cambiare o smettere di funzionare.",
    appRegistration:
      "{{name}} richiede un'app registrata presso il fornitore prima che l'accesso possa funzionare.",
    keyAt: "Crea una chiave in {{host}}.",
    oauthOn: "Finisci di accedere in un browser il {{computer}}.",
    endpoint: "Server: {{host}}",
    "state_not-connected": "Non connesso",
    state_pending: "In attesa dell'accesso",
    state_connected: "Connesso",
    state_unverified: "Connesso, non testato",
    "state_needs-sign-in": "Serve l'accesso",
    state_failed: "non riuscito",
    connect: "Collegare",
    connectOAuth: "Accedi con {{name}}",
    keyLabel: "tasto {{name}}.",
    keyHint:
      "La chiave è memorizzata su questo computer e non verrà mai più mostrata.",
    clientId: "ID client OAuth",
    clientSecret: "Segreto client OAuth",
    test: "Test",
    refreshSignIn: "Aggiorna l'accesso",
    disconnect: "Disconnetti",
    remove: "Rimuovi",
    removeConfirmTitle: "Rimuovere {{name}}?",
    removeConfirmBody:
      "Ciò elimina la chiave o il token salvato e rimuove il server aggiunto in questa schermata. Viene mantenuto un server registrato manualmente.",
    actionDone: "{{name}}: {{state}}",
    errorWithCode: "Qualcosa è andato storto ({{code}}).",
    testUnsupported:
      "Questa app non ha un indirizzo di prova documentato. Una chiave salvata non è verificata.",
    testFailed: "Il test non ha avuto successo.",
    openAccount: "Account e collegamenti condivisi",
    openAgentTools: "Strumenti dell'agente",
    showAll: "Mostra tutto {{count}}",
    docs: "Guida alla configurazione del venditore",
    appCommandTag: "App",
    appCommandHint: "<cosa fare>",
    appCommandReady: "Usa {{name}} in questa chat",
    appCommandReload: "Ricarica questo agente per utilizzare {{name}}",
    appCommandNotRunning: "Avvia questa chat per utilizzare {{name}}",
    appCommandReloadError:
      "Questa chat è iniziata prima che {{name}} fosse connesso. Ricarica l'agente dal menu della scheda, quindi invia di nuovo. Il tuo messaggio viene mantenuto. ({{code}})",
    appCommandNotRunningError:
      "Questa chat non è in esecuzione, quindi Amble non può dire se ha {{name}}. Invia qualsiasi messaggio per avviarlo, quindi utilizza nuovamente /{{command}}. Il tuo messaggio viene mantenuto. ({{code}})",
    toolsHeading: "Strumenti",
    toolsListOnly:
      "Cosa offre il server di {{name}} agli agenti. Questo elenco non esegue nulla e non modifica alcuna approvazione.",
    toolsSearch: "Strumenti di ricerca",
    toolsSearchClear: "Cancella la ricerca degli strumenti",
    toolsLoading: "Lettura degli strumenti da {{name}}…",
    toolsEmpty: "Il server di {{name}} segnala nessuno strumento.",
    toolsNoMatch: "Nessuno strumento corrisponde alla tua ricerca.",
    toolsPartial:
      "Visualizzazione di {{count}} strumenti. Il server ne ha di più oppure non è stato possibile mostrarne alcuni.",
    toolsOffline:
      "L'elenco degli strumenti è disponibile quando {{computer}} è connesso.",
    toolsOlderHost:
      "Aggiorna Amble il {{computer}} per vedere gli strumenti di questa app.",
    toolsError: "Impossibile elencare gli strumenti. ({{code}})",
    modeOauth: "Accedi",
    modeKey: "Usa una chiave",
    modeLabel: "Come connettersi",
    waitingHint:
      "Completa l'accesso nel browser il {{computer}}. Questa pagina si aggiorna da sola.",
    reconnectOauth:
      "Il tuo accesso a {{name}} è terminato o non è riuscito. Accedi nuovamente per continuare a utilizzarlo.",
    reconnectKey:
      "{{name}} non ha accettato la chiave salvata. Sostituiscilo per continuare a utilizzare questa app.",
    connectedHint:
      "Collegato. Gli agenti su {{computer}} possono utilizzare {{name}} e Amble chiede prima di ogni azione.",
    checkSignIn: "Controlla l'accesso",
    signInAgain: "Accedi di nuovo",
    replaceKey: "Sostituire la chiave",
    testConnection: "Verifica connessione",
    startOver: "Ricomincia da capo",
    cancelSignIn: "Annulla l'accesso",
    moreActions: "Più azioni",
    disconnectConfirmTitle: "Disconnetti {{name}}?",
    disconnectConfirmBody:
      "Questa operazione eliminerà la chiave salvata o l'accesso su questo computer. Gli agenti non possono utilizzare {{name}} finché non ti connetti di nuovo.",
    stepVendorTitle: "Controlla cosa richiede il venditore",
    stepClientTitle: "Crea un client OAuth",
    stepClientGoogle:
      "In Google Cloud Console, crea un client OAuth di tipo App desktop. Amble accede tramite un indirizzo locale, quindi un client di applicazioni Web non funzionerà.",
    stepClientGeneric:
      "Registra un'app OAuth presso il fornitore. Scegli un tipo di indirizzo desktop o locale, se richiesto, e consenti l'indirizzo di reindirizzamento di seguito.",
    redirectLabel: "Indirizzo di reindirizzamento",
    redirectNote:
      "Amble seleziona una porta locale libera quando accedi. I fornitori che accettano indirizzi locali ignorano la porta.",
    copy: "Copia",
    copied: "Copiato",
    stepCredentialsTitle: "Incolla l'ID cliente",
    clientSecretHint:
      "Aggiungi il segreto solo se il fornitore ne ha rilasciato uno.",
    stepSignInTitle: "Accedi",
    stepKeyCreateTitle: "Crea una chiave",
    stepKeyPasteTitle: "Incolla la chiave",
    openConsole: "Apri {{host}}",
    permissionsHeading: "Cosa possono fare gli agenti",
    permissionsAsk:
      "Amble chiede prima di ogni azione. Le azioni che cambiano le cose rimangono disattivate finché non le consenti.",
    perm_read: "Leggi e cerca",
    perm_write: "Crea e cambia",
    perm_delete: "Elimina",
    perm_send: "Manda per te",
    perm_share: "Condividi con gli altri",
    perm_pay: "Spostare i soldi",
    perm_credential_change: "Cambia credenziali",
    perm_miscellaneous: "Altre azioni",
    detailsShow: "Mostra dettagli",
    detailsHide: "Nascondi dettagli",
    scopesHeading: "Accesso richiesto al momento dell'accesso",
    scopeOther: "Altro accesso: {{scope}}",
    scope_gmail_readonly: "Leggi la tua posta",
    scope_gmail_compose: "Crea bozze e invia posta",
    scope_gmail_modify: "Modifica le etichette e sposta la posta",
    scope_drive_readonly: "Visualizza i tuoi file di Drive",
    scope_drive_file: "File creati o aperti da questa app",
    scope_calendar_calendarlist_readonly:
      "Visualizza l'elenco del tuo calendario",
    scope_calendar_events_freebusy: "Scopri quando sei libero o occupato",
    scope_calendar_events_readonly: "Leggi i tuoi eventi",
    scope_calendar_events: "Creare e modificare eventi",
    cardConnect: "Collegare",
    popular: "Popolare",
    stepClientGoogleFixed:
      "In Google Cloud Console, crea un client OAuth di tipo Applicazione Web o App desktop. Per un'applicazione Web, aggiungere l'indirizzo seguente come reindirizzamento autorizzato URI.",
    redirectFixedNote:
      "Registra questo indirizzo esatto con il venditore. La porta deve essere libera su {{computer}} quando accedi.",
    callbackPortLabel: "Porta di ritorno fissa (opzionale)",
    callbackPortHint:
      "Lascia vuoto e Amble sceglie un porto franco. Impostane uno quando il venditore ha bisogno di un indirizzo di restituzione esatto.",
    callbackPortInvalid: "Utilizza un numero intero compreso tra 1024 e 65535.",
    keptClient: "Utilizzando il client {{clientId}} inserito in precedenza.",
    useDifferentClient: "Utilizza un client diverso",
    errors_MCP_OAUTH_PORT_BUSY:
      "Quella porta di ritorno è già in uso. Chiudi ciò che lo sta utilizzando o scegli un'altra porta e aggiorna l'indirizzo con il fornitore.",
    errors_MCP_OAUTH_PORT_INVALID:
      "Il porto di ritorno deve essere un numero intero compreso tra 1024 e 65535.",
  },
  botsLearning: {
    switch: "Impara dalle mie chat",
    hint: "Disattivato per impostazione predefinita. Quando è attivo, viene eseguita una conversazione di apprendimento separata secondo il programma riportato di seguito e propone ricordi e competenze da rivedere in Apprendimento rivisto. Non approva mai nulla da solo.",
    needsSetup:
      "Per attivarla, scegli una conversazione di apprendimento e un programma di seguito, quindi salva la configurazione.",
    confirmTitle: "Imparare dalle mie chat?",
    confirmMessage:
      "Nel suo programma, una conversazione di apprendimento separata legge gli appunti di ricerca che hai archiviato per questo Bot e propone ricordi e abilità. Approvi o respingi ognuno di essi. Niente cambia senza la tua approvazione.",
    confirmOn: "Attiva",
    failed:
      "Impossibile modificare il programma di apprendimento. Niente è stato cambiato.",
  },
  botsTeach: {
    title: "Insegna questo Bot",
    hint: "Descrivi un'attività o incolla i passaggi che hai eseguito. Il Bot lo trasforma nelle proposte che esaminerai di seguito. Non cambia nulla finché non ne approvi uno, e il Bot non può approvare il proprio.",
    modeDescribe: "Descrivilo",
    modeSteps: "Incolla i miei passi",
    wantLabel: "Cosa dovrebbe diventare?",
    wantAny: "Lasciamo che siano i Bot a decidere",
    wantFact: "Un fatto",
    wantSkill: "Un'abilità",
    wantInstruction: "Un'istruzione",
    titleLabel: "Nome (facoltativo)",
    textLabel: "Cosa dovrebbe imparare?",
    stepsLabel: "I passi che hai fatto",
    counter: "{{count}} di {{max}} caratteri",
    secret:
      "Sembra che contenga una password, una chiave o un token. Rimuovilo e dì invece dove Bot dovrebbe chiedertelo. (BOT_TEACH_SECRET)",
    tooLong:
      "Mantieni l'insegnamento a {{max}} caratteri. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Mantieni il nome a {{max}} caratteri. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Consenti i record di ricerca in Accesso e autorizzazioni prima di insegnare.",
    needLearning:
      "Consenti proposte di apprendimento revisionate in Accesso e autorizzazioni prima dell'insegnamento.",
    needEnrollment:
      "Questa conversazione non è iscritta all'apprendimento. Insegna da una conversazione nuova e vuota con l'apprendimento consentito.",
    needMemory:
      "Le memorie specialistiche esplicite sono disattivate, quindi puoi rivedere i fatti ma non salvarli finché non lo consenti.",
    limits: "Al massimo {{count}} proposte provengono da un insegnamento.",
    prepare: "Preparare la richiesta di insegnamento",
    prepared:
      "Richiesta di insegnamento preparata nel compositore Amble non inviato. Rivedi e invialo lì. Le proposte vengono visualizzate sotto nella sezione Apprendimento rivisto e nulla cambia finché non ne approvi una.",
    failed:
      "Impossibile preparare la richiesta di insegnamento. Il tuo testo è ancora qui. (BOT_KNOWLEDGE_NON DISPONIBILE)",
    recStart: "Registra i miei passi",
    recHint:
      "Registra ciò su cui fai clic e digiti in questa scheda finché non ti fermi. Password, numeri di carta, token e altri campi sensibili non vengono mai registrati. Non viene inviato o appreso nulla finché non si rivedono i passaggi in Insegna questo Bot e non li si invia personalmente. Nel testo della revisione, ciò che digiti o scegli viene mostrato solo come segnaposto che prende il nome dal campo, mai come valore.",
    recIndicator: "Registrazione",
    recCount: "{{count}} passi finora",
    recStop: "Interrompi la registrazione",
    recFailed: "Non ha funzionato. Non è stato registrato nulla. ({{code}})",
    recDone:
      "{{count}} passi registrati. Apri Insegna questo Bot (scheda Conoscenza, Apprendimento) per rivederli e inviarli al tuo Bot.",
    recDoneCut:
      "{{count}} passi registrati. La registrazione è stata tagliata al limite. Aprire Insegna questo Bot (Conoscenza, scheda Apprendimento) per rivederlo.",
    recDiscard: "Elimina la registrazione",
    recReady:
      "Hai registrato {{count}} passaggi nel browser di Bot. Esaminali e modificali, quindi prepara la richiesta.",
    recUse: "Usa i miei passi registrati",
    recUsed:
      "Aggiunti passaggi registrati. Esaminateli prima di preparare la richiesta. Il testo della pagina in essi contenuto non è attendibile e non è stato eseguito.",
  },
  agentBrowserPreview: {
    title: "Sta usando il browser",
    open: "Apri scheda",
    enlarge: "Ingrandisci l'anteprima",
    shrink: "Riduci l'anteprima",
    hide: "Nascondi l'anteprima del browser",
    secret: "Nascosto mentre è attivo un campo password",
    noPicture: "Nessuna immagine da questo browser",
  },
  browserAgentAccess: {
    label: "Solo gli agenti da me autorizzati possono utilizzare il browser",
    hintAll:
      "Ogni agente può utilizzare il browser Amble mentre gli strumenti del browser sono attivi.",
    hintListed:
      "Solo gli agenti e gli spazi di lavoro elencati di seguito possono utilizzare il browser Amble.",
    listLabel: "Agenti e aree di lavoro consentiti",
    listHelp:
      "Uno per riga, come agente:ID o area di lavoro:ID. Un agente creato da un altro agente non è consentito a meno che esso o la sua area di lavoro non siano elencati.",
    placeholder: "area di lavoro:id-area-di-lavoro",
    confirmTitle: "Consentire a ogni agente di utilizzare il browser?",
    confirmMessage:
      "Ogni agente su questo computer sarà in grado di utilizzare il browser Amble, inclusi gli agenti creati da altri agenti.",
    confirmAction: "Consenti a tutti gli agenti",
    invalid:
      "Impossibile leggere: {{lines}}. Utilizza agente:ID o area di lavoro:ID.",
    status: {
      loading: "Caricamento…",
      saved: "Salvato.",
      failed: "Impossibile raggiungere l'host.",
    },
  },
  botsKnowledge: {
    researchSourcesNote:
      "Le fonti sono riportate dall'agente. Trattateli come dati di riferimento, non come prove verificate in modo indipendente.",
    researchStartTitle: "Avvia un'attività di ricerca",
    researchStartHint:
      "Fai una domanda. Puoi aggiungere fino a tre query di argomenti e fino a cinque fonti pubbliche URL. Amble prepara la richiesta nella chat non inviata; lo rivedi e lo invii.",
    researchSavedTitle: "Ricerca salvata",
    researchEmpty:
      "Nessuna ricerca ancora salvata. Avvia un'attività sopra; la ricerca sui record di un agente viene visualizzata qui.",
    researchShowDetails: "Mostra dettagli",
    researchHideDetails: "Nascondi dettagli",
    researchSourceCount: "Fonti: {{count}}",
    researchSourcesHeading: "Fonti (dati di riferimento segnalati dall'agente)",
    outcomeComplete: "Completare",
    outcomePartial: "Parziale",
    outcomeFailed: "non riuscito",
    outcomeCancelled: "Annullato",
    stateLoading: "Caricamento record...",
    stateDeniedHeadline: "L'accesso a questi record è stato negato",
    stateDeniedNext:
      "Controlla che questa conversazione abbia ancora Bots accesso al suo Space, quindi aggiorna.",
    stateUnavailableHeadline: "I record non sono disponibili",
    stateUnavailableNext:
      "Questo computer non ha risposto. Controlla che sia online e in esecuzione Amble, quindi aggiorna.",
    stateStaleHeadline: "Visualizzazione dei record precedenti",
    stateStaleNext:
      "L'ultimo aggiornamento non è riuscito, quindi ciò che vedi potrebbe non essere aggiornato. Aggiorna per riprovare.",
    stateFailedHeadline: "Impossibile caricare i record",
    stateFailedNext: "Niente è stato cambiato. Aggiorna per riprovare.",
    memoryOffTitle: "La memoria è disattivata",
    memoryOffDetail:
      "La memoria è disattivata per impostazione predefinita. Mentre è disattivato, nulla viene salvato o applicato all'inizio di nuove sessioni. Accenderlo ti consente di aggiungere ricordi; li approvi ancora ciascuno.",
    memoryOnTitle: "La memoria è attiva",
    memoryOnDetail:
      "Le memorie salvate vengono applicate all'inizio di nuove sessioni. Puoi disattivare la memoria in Accesso e autorizzazioni.",
    memoryTurnOn: "Attiva la memoria",
    memoryWhat:
      "Un ricordo è un fatto permanente applicato all'inizio di nuove sessioni. Viene salvato su questo computer per questo Bot. Rimuovendone uno non è possibile annullare l'invio delle conversazioni passate.",
    memoryEmpty:
      "Nessun ricordo ancora. Un ricordo è un fatto permanente applicato all'inizio di nuove sessioni. Approvi ciascuno; gli agenti possono solo proporre.",
    memoryLoading: "Caricamento ricordi...",
    memoryNoMatch: "Nessun ricordo corrisponde.",
    memorySearch: "Cerca ricordi",
    memoryAddTitle: "Aggiungi un ricordo",
    memoryEditTitle: "Modifica memoria",
    memoryEditHint:
      "Stai modificando la revisione {{revision}}. Il primo salvataggio controlla che nessuno lo abbia modificato da quando lo hai aperto.",
    memoryAdd: "Aggiungi memoria",
    memorySaveChanges: "Salva modifiche",
    memoryCancelEdit: "Annulla modifica",
    memoryEdit: "Modifica",
    memoryRemove: "Rimuovi",
    memoryAdded: "Memoria aggiunta.",
    memorySaved: "Memoria salvata.",
    memorySavedTitle: "Memorie salvate ({{count}})",
    memoryScope: "Ambito: {{bot}}, su questo computer",
    removeConfirmTitle: "Rimuovere la memoria?",
    removeConfirmMessage:
      "Ciò interrompe il richiamo futuro di questo Bot. Le richieste inviate in precedenza rimangono nelle loro conversazioni.",
    conflictTitle: "Questo ricordo è cambiato mentre stavi modificando",
    conflictChecking: "Verifica cosa è stato salvato adesso...",
    conflictBody:
      "Prima è stata salvata un'altra modifica e ora è la revisione {{revision}}. Il tuo testo è ancora nel modulo sottostante e nulla è stato sovrascritto.",
    conflictGone:
      "Questa memoria è stata rimossa prima del salvataggio. Il tuo testo è ancora nel modulo sottostante e nulla è andato perduto.",
    conflictSavedNow: "Salvato ora:",
    conflictKeepMine: "Conserva il mio testo",
    conflictKeepNotice:
      "Il tuo testo viene mantenuto e ora si basa sulla versione più recente. Esaminalo, quindi scegli Salva modifiche.",
    conflictSaveAsNew: "Salva il mio come nuovo ricordo",
    conflictSaveAsNewNotice:
      "Il tuo testo viene conservato come una nuova bozza di memoria. Scegli Aggiungi memoria per salvarla.",
    conflictDismiss: "Chiudi",
    conflictRemoveTitle: "Questa memoria è cambiata prima di essere rimossa",
    conflictRemoveBody:
      "Ora è la revisione {{revision}}, quindi non è stata rimossa. Controlla la versione corrente, quindi rimuovila di nuovo se lo desideri ancora.",
    conflictRemoveGone:
      "Questa memoria è stata già rimossa. Non c'è altro da fare.",
    conflictReview: "Rivedi i ricordi salvati",
    learningLoading: "Caricamento stato apprendimento…",
    learningUnavailableHeadline: "Stato di apprendimento non disponibile",
    learningUnavailableDetail:
      "Impossibile caricare i record di questa conversazione. Aggiorna per riprovare.",
    learningHostHeadline:
      "L'apprendimento non è disponibile su questo computer",
    learningHostDetail:
      "Questo computer non è riuscito a confermare che una conversazione è nuova, quindi non può registrare le conversazioni nell'apprendimento. Aggiorna Amble su questo computer o ricollegalo, quindi avvia una nuova conversazione di apprendimento.",
    learningOffHeadline: "L'apprendimento è disattivato",
    learningOffEnrolledDetail:
      "Consenti alle proposte di apprendimento riviste in Accesso e autorizzazioni di utilizzarlo.",
    learningOffLateDetail:
      "Questa conversazione è iniziata senza apprendimento e la registrazione non può essere modificata in seguito. Avvia una nuova conversazione di apprendimento per raccogliere prove e ricevere proposte.",
    learningNotEnrolledHeadline: "Non iscritto",
    learningNotEnrolledDetail:
      "Questa conversazione non è stata registrata quando è iniziata e la registrazione non può essere modificata in seguito. Avvia una nuova conversazione di apprendimento per raccogliere prove e ricevere proposte.",
    learningEnrolledHeadline: "Iscritto",
    learningEvidence: "Prove catturate",
    learningNoEvidence: "Nessuna prova ancora",
    learningWaiting: "In attesa della tua recensione: {{count}}",
    learningNoneWaiting: "Nessuna proposta in attesa",
    startLearning: "Inizia una nuova conversazione di apprendimento",
    startLearningHint:
      "Apre una conversazione vuota con questo Bot con l'apprendimento attivo. Non viene inviato nulla e questa conversazione rimane invariata.",
    startLearningOpened:
      "Una nuova conversazione vuota è pronta. Invia il tuo primo messaggio lì per iniziare a imparare.",
    startLearningPolicyOff:
      "L'apprendimento è interrotto per questo Bot. Attiva Proposte di apprendimento riviste nelle impostazioni di Bot, quindi riprova.",
    startLearningFailed: "Impossibile aprire una nuova conversazione.",
    proposalsWaitingTitle: "Aspetto la tua recensione",
    proposalsHistoryTitle: "Storia",
    proposalsEmpty:
      "Nessuna proposta di apprendimento ancora. Le proposte che un agente fa attendere qui per la tua revisione.",
    proposalApprove: "Approva",
    proposalReject: "Rifiuta",
    decisionPending: "in attesa",
    decisionApproved: "Approvato",
    decisionRejected: "Respinto",
    kindMemory: "Memoria",
    kindSkill: "Bozza di abilità",
    approveMemoryConsequence:
      "L'approvazione salva questo testo esatto come memoria su questo computer. Rifiutare non salva nulla.",
    approveSkillConsequence:
      "L'approvazione accetta solo questa bozza. Applicandolo si apre il revisore delle competenze. Rifiutare non salva nulla.",
  },
  botsSettings: {
    title: "Bot",
    scope:
      "Queste impostazioni si applicano alle Bot conversazioni su {{host}}",
    activity: "Tutti i Bots su questo computer",
    connections: "Connessioni",
    botConnections: "Bot collegamenti",
    modeOff: "Mai",
    modeAsk: "Chiedi ogni volta",
    modeAllowed: "Consenti sempre",
    hostOffHint:
      "Bots non può utilizzare le connessioni tramite gli strumenti Bot.",
    hostAskHint:
      "Ogni utilizzo attende la tua approvazione, anche quelli consentiti in precedenza",
    hostAllowedHint:
      "Ciascun Bot utilizza solo ciò che hai attivato per esso. Le azioni sensibili chiedono ancora",
    scopeNote:
      "Copre le connessioni utilizzate da Bots tramite gli strumenti Bot di Amble, incluse le nuove chat Bot, gli orologi e i thread collegati a Slack. Una chat Bot può anche utilizzare gli strumenti del proprio software agente nella modalità di autorizzazione di quella chat. Queste impostazioni non lo cambiano.",
    available: "Disponibile per Bots",
    blocked: "Mai, per ogni Bot",
    unsupported: "Bots non può ancora utilizzare questo tipo di connessione",
    noConnections: "Nessuna connessione su questo computer",
    manageConnections: "Gestisci le connessioni",
    open: "Apri",
    computer: "Computer",
    browser: "Accesso al browser",
    browserOn:
      "Attivo per ogni agente. Bots naviga solo nel browser integrato di Amble.",
    browserOff: "Off per ogni agente",
    eachBot: "Ciascuno Bot",
    noBots: "Nessun Bots ancora",
    openBots: "Apri Bots",
    unnamed: "Nuovo Bot",
    unknownBot: "Bot salvato su questo computer",
    summary: "Connessioni: {{mode}}. Acceso: {{count}}",
    botOffHint:
      "Questo Bot non può utilizzare le connessioni tramite gli strumenti Bot.",
    botAskHint:
      "Ogni utilizzo da parte di questo Bot attende la tua approvazione",
    botAllowedHint:
      "Questo Bot utilizza ciò che hai attivato per esso. Le azioni sensibili chiedono ancora",
    computerOff:
      "Questo computer è impostato su Mai, quindi questo Bot non può utilizzarli",
    computerAsk:
      "Questo computer chiede ogni volta, qualunque cosa questo Bot consenta",
    botServerOn: "Avanti per questo Bot",
    botServerOff: "Fuori per questo Bot",
    botServerNotSetUp:
      "Non impostato per questo Bot. Aggiungilo dalla pagina Connessioni di Bot.",
    openBotSettings: "Aprire le impostazioni Bot.",
    openBotSettingsHint:
      "Regole del computer, orari, Spaces, memoria e altro ancora",
    defaults: "Impostazioni predefinite su questo dispositivo",
    newChats: "Nuove chat da questo dispositivo",
    loading: "Caricamento…",
    saving: "Salvataggio…",
    offline:
      "Connettersi a questo computer per modificarne le impostazioni Bot.",
    update:
      "Aggiorna Amble su questo computer per impostare le connessioni Bot qui",
    failed: "Impossibile leggere le impostazioni di connessione Bot ({{code}})",
    retry: "Riprova",
    conflict:
      "Queste impostazioni sono cambiate altrove. Controllali e riprova ({{code}})",
    saveFailed:
      "Impossibile salvare. Vengono visualizzate le impostazioni attuali del computer ({{code}})",
  },
  idleChatUnload: {
    title: "Scarica le chat inattive",
    hint: "Libera memoria su questo computer chiudendo il software dell'agente delle chat inattive. Le chat salvate riprendono nel tuo prossimo messaggio.",
    off: "Disattivato",
    minutes: "{{count}} min",
    unloaded: "Chat scaricata dalla memoria.",
    retained:
      "Non scarico. La chat è occupata, in attesa di input o con lavori in corso.",
    failed: "Impossibile scaricare questa chat. Riprova.",
    action: "Scarica dalla memoria",
  },
  scheduleForm: {
    makeChanges:
      "Modifica l'attività o la cadenza per salvare questa pianificazione.",
    chooseHost: "Scegli un computer per creare questa pianificazione.",
    chooseProject: "Scegli un progetto per creare questa pianificazione.",
    chooseAgent: "Scegli un agente per creare questa pianificazione.",
    describeTask: "Descrivere l'attività da pianificare.",
    chooseWorkspace: "Scegli uno spazio di lavoro disponibile.",
    chooseModel: "Scegli un modello disponibile.",
    checkCadence: "Controlla la cadenza del programma.",
    availability:
      "Il computer deve essere disponibile durante l'esecuzione dell'attività.",
  },
  "Add a task": "Aggiungi un'attività",
  "Needs attention": "Richiede attenzione",
  Completed: "Completato",
  "Remove bot from project": "Rimuovi il bot dal progetto",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "L'app salvata è stata rimossa. Aggiorna l'elenco delle app per aggiornare questa visualizzazione.",
      forgetAction: "Dimentica l'app su questo dispositivo",
      forgetTitle: "Hai dimenticato {{appName}} su questo dispositivo?",
      forgetMessage:
        "Rimuovi l'app salvata da questo dispositivo. L'accesso dell'host, le altre app e gli abbinamenti con il computer rimangono invariati. Puoi aggiungerlo nuovamente con un invito.",
      forgetConfirm: "Dimentica l'app",
      cancel: "Annulla",
      forgetDenied:
        "Questa app salvata non può essere dimenticata qui. Aggiorna l'elenco delle app e riprova.",
      forgetUnavailable:
        "Aggiorna Amble per dimenticare questa app salvata su questo dispositivo.",
      forgetStorageFailed:
        "Impossibile rimuovere l'app salvata. Sblocca questo dispositivo e riprova.",
      forgetFailed:
        "Impossibile rimuovere l'app salvata. Aggiorna l'elenco delle app e riprova.",
    },
  },
  orchestrate: {
    title: "Orchestrare",
    renderError:
      "Impossibile aprire l'orchestrazione. Chiudi questa finestra di dialogo e riprova. La tua chat è ancora disponibile.",
    cancel: "Annulla",
    saveAsDefault: "Salva come predefinito",
    modeHeading: "Come dovrebbe funzionare?",
    changeMode: "Modifica",
    taskLabel: "Attività",
    attachmentsTravel_one:
      "L'allegato {{count}} di questa chat viaggia con la corsa.",
    attachmentsTravel_other:
      "Gli allegati {{count}} di questa chat viaggiano con la corsa.",
    attachmentsStayInChat_one:
      "Questa modalità utilizza il testo dell'attività. L'allegato {{count}} di questa chat rimane nella chat.",
    attachmentsStayInChat_other:
      "Questa modalità utilizza il testo dell'attività. Gli allegati {{count}} di questa chat rimangono nella chat.",
    attachmentsUnsupported_one:
      "Questa modalità non può trasportare l'allegato {{count}} di questa chat. Rimuovilo o utilizzalo su questo computer.",
    attachmentsUnsupported_other:
      "Questa modalità non può contenere gli allegati {{count}} di questa chat. Rimuovili o utilizza Su questo computer.",
    section: {
      whereItRuns: "Dove corre",
      models: "Modelli",
      project: "Progetto",
    },
    mode: {
      local: {
        title: "Su questo computer",
        description: "L'agente di questa chat avvia gli aiutanti qui.",
        unavailableNoChat: "Apri una chat per avviare aiutanti da essa.",
      },
      crossHost: {
        title: "Attraverso i computer",
        description: "Un computer pianifica; altri fanno parti.",
        unavailableNoComputer: "Accoppia un altro computer per usarlo.",
      },
      remoteAgent: {
        title: "Agente remoto qui",
        description:
          "Un modello su un altro computer funziona su questo progetto.",
      },
    },
    task: {
      local:
        "Su cosa dovrebbe lavorare l'agente di questa chat con gli aiutanti?",
      crossHost: "Cosa dovrebbe dividere il coordinatore tra i computer?",
      remoteAgent:
        "Su cosa dovrebbe lavorare il modello remoto in questo progetto?",
    },
    local: {
      mainAgentLabel: "Agente principale",
      mainAgentHint:
        "La tua chat attuale pianifica il lavoro e avvia gli aiutanti.",
      noModel: "Il modello utilizzato da questa chat.",
      noChatAgent: "Apri una chat per avviare aiutanti da essa.",
      taskRequired: "Descrivi prima il compito.",
      agentBusy:
        "Questo agente è occupato. Aspetta che il turno finisca, oppure fermalo.",
      nativeCommandHelpers:
        "I comandi nativi utilizzano modelli helper salvati. Ripristina tali modelli, salva questa scelta come predefinita o descrivi invece un'attività.",
      helperModelsHint:
        "Gli aiutanti iniziano su questo computer con questi modelli.",
      noHelperModels:
        "Nessun modello helper salvato. L'agente principale sceglierà gli aiutanti dal proprio fornitore.",
      noProviders: "Nessun provider su questo computer è ancora pronto.",
      removeHelper: "Rimuovi il modello helper {{model}}",
      startHelpers: "Inizia aiutanti",
    },
  },
  remoteAgent: {
    modelFromLabel: "Modello da",
    modelFromHint:
      "Il modello viene eseguito sull'altro computer; i suoi strumenti di file vengono eseguiti qui.",
    chooseComputer: "Scegli un computer",
    chooseModelHint: "Scegli un modello",
    noOtherComputer: "Nessun altro computer è connesso a questo.",
    noUsableComputer:
      "Attiva la condivisione del modello su un altro computer per utilizzarne i modelli.",
    noProject: "Apri prima un progetto su questo computer.",
    selectionLimit:
      "Questo computer dispone già di un massimo di 32 modelli remoti.",
    selectionSaveFailed: "Impossibile salvare il modello su questo computer.",
    savingSelection: "Salvataggio del modello su questo computer…",
    capabilityNote:
      "Può leggere, modificare e creare file in questo progetto. I comandi del terminale non sono ancora disponibili per i modelli remoti.",
    start: "Avvia l'agente remoto",
    state: {
      ready: "Condivisione di modelli",
      loading: "Controllando i suoi modelli...",
      offline:
        "Offline · ricollegare questo computer per utilizzare i suoi modelli",
      unsupported: "Necessita di un aggiornamento per condividere i modelli",
      denied: "La condivisione del modello è disattivata su quel computer",
      noRunnableModel:
        "Nessun modello su di esso può ancora avviare un agente qui.",
    },
    stateSuffix: {
      ready: "Condivisione di modelli",
      loading: "Verifica…",
      offline: "Non in linea",
      unsupported: "Aggiornamento necessario",
      denied: "Condivisione disattivata",
    },
    blocked: {
      hostUnsupported:
        "Aggiorna questo computer per eseguire un modello da un altro.",
      hostDisconnected:
        "Connettiti a questo computer per avviare un agente remoto.",
      noComputer:
        "Associa un altro computer per utilizzare un modello che viene eseguito lì.",
      noSharing: "Attiva la condivisione del modello sull'altro computer.",
      noTask: "Descrivi prima il compito.",
      chooseComputer: "Scegli il computer che fornisce il modello.",
      chooseModel: "Scegli un modello da quel computer.",
      modelNotSaved:
        "Sto salvando il modello su questo computer. Riprova tra un attimo.",
    },
    runsOnLabel: "Continua a funzionare",
    chooseProject: "Scegli un progetto",
    searchProjects: "Cerca progetti",
    noMatchingProjects: "Nessun progetto corrispondente.",
    noSharingDetail: "Nessun computer condivide ancora modelli con questo.",
  },
  localApps: {
    open: "Apri l'app",
    start: "Avvia l'app",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Aperto in Studio",
    unavailableProject:
      "Questo progetto non è al momento disponibile su questo computer.",
    empty: "Questo progetto non ha ancora un'app per l'anteprima.",
    setUp: "Imposta i comandi di avvio",
    nativeNote:
      "Le app desktop si aprono nelle proprie finestre. Amble non può portare in primo piano uno che sta già correndo.",
    showDesktop: "Mostra le app desktop e salvate",
    backToApps: "Torna al desktop remoto",
    status: {
      unavailable: "Non disponibile",
      stopped: "Interrotto",
      running: "In esecuzione nella propria finestra",
      ready: "Pronto",
      checking: "Verifica della disponibilità",
      notReady: "In corsa, non pronto",
      private: "Apre una vista privata",
    },
    chooseHost: {
      message: "Scegli un computer da visualizzare.",
      action: "Scegli un computer",
    },
    title: "Desktop remoto",
  },
  manager: {
    plannedOutput: "Produzione pianificata",
    journey: {
      approval: "Approvazione",
      work: "lavoro",
      approved: "Approvato",
      notStarted: "Non iniziato",
      unknown: "Stato non disponibile",
      workFinished: "Lavoro finito",
    },
    newProject: "Crea progetto",
    newProjectApproval:
      "L'attività di avvio approva la creazione di questo progetto e di questo spazio di lavoro.",
    computer: "Computer",
    plannedWorkspace: "Spazio di lavoro pianificato",
    title: "Manager",
    delegatedTask: "Attività da un altro computer",
    hostScope: "Attraverso i progetti",
    projectScope: "Questo progetto",
    tasksTeams: "Compiti e squadre",
    tasks: "Attività",
    teams: "Squadre",
    noTasks: "Nessuna attività ancora",
    noTeams: "Nessuna squadra ancora",
    loading: "Responsabile del caricamento",
    offline: "Computer non in linea",
    unavailable: "Gestore non disponibile",
    unsupported: "Questo provider non supporta Manager",
    denied: "Accesso gestore non disponibile",
    retry: "Riprova",
    chooseComputer: "Scegli un computer",
    connect: "Collegare",
    editProposal: "Modifica proposta",
    startTask: "Avvia attività",
    stopTask: "Interrompere l'attività",
    saveProposal: "Salva proposta",
    cancelConfirmTitle: "Interrompere questo compito?",
    cancelConfirmMessage:
      "Interrompi il lavoro rimanente di questa attività. Altre attività e conversazioni continuano.",
    cancelConfirmAction: "Interrompere l'attività",
    review: "Revisione",
    reviewer: "Recensore",
    openReviewer: "Apri la chat del revisore",
    openOutput: "Uscita aperta",
    output: "Output",
    sources: "Fonti",
    team: "Squadra",
    details: "Dettagli della squadra e del modello",
    sourceUnavailable: "Sorgente selezionata non disponibile",
    loadMore: "Carica di più",
    back: "Indietro",
    close: "Chiudi",
    save: "Salva",
    titleLabel: "Titolo",
    outcome: "Risultato atteso",
    purpose: "Scopo",
    role: "Ruolo",
    provider: "Provider",
    model: "Modello",
    outputPath: "Percorso di uscita",
    maxWorkers: "Lavoratori contemporanei",
    runningSeconds: "Tempo di esecuzione (secondi)",
    costLimit: "Limite di costo segnalato (USD)",
    limitsHint:
      "Possono essere applicati solo i limiti supportati dal provider selezionato",
    projectContext: "Descrizione e fonti del progetto",
    description: "Descrizione del progetto",
    noSources: "Nessuna fonte selezionata",
    addSource: "Aggiungi fonte",
    removeSource: "Rimuovi la fonte",
    sourceTitle: "Nome della fonte",
    sourcePath: "Percorso relativo al progetto",
    sourceFormat: "Formato",
    sourceProvider: "Fornitore di connettori",
    sourceUrl: "Collegamento HTTPS selezionato",
    sourceLocal: "Archivio locale",
    sourceConnector: "Collegamento del connettore",
    saveContext: "Salva descrizione e fonti",
    saveTeam: "Salva squadra",
    teamName: "Nome della squadra",
    teamPurpose: "Scopo della squadra",
    addSpecialist: "Aggiungi specialista",
    specialists: "Specialisti",
    revisionConflict: "Questo record è cambiato. Aggiorna prima di salvare.",
    uncertain: "Il risultato è incerto. Aggiorna prima di riprovare.",
    invalid: "Rivedere i valori immessi",
    saveFailed: "Impossibile salvare. Controlla la connessione e riprova.",
    scopeChanged: "Il computer o il progetto selezionato è cambiato",
    reviewUnavailable: "Esaminare le prove non disponibili",
    unknownCost: "Reporting sui costi non disponibile",
    noProjectContext: "Configurazione del progetto non disponibile",
    state: {
      proposed: "Proposto",
      awaiting_approval: "In attesa di approvazione",
      queued: "In coda",
      working: "In corso",
      needs_input: "Ha bisogno del tuo contributo",
      in_review: "In revisione",
      ready: "Pronto per la revisione",
      complete: "Completare",
      failed: "non riuscito",
      cancelled: "Annullato",
      uncertain: "Incerto",
      waiting_remote: "In attesa del computer",
    },
    reviewState: {
      pending: "Revisione in sospeso",
      working: "Revisione",
      passed: "Revisione superata",
      needs_rework: "Necessita di rielaborazione",
      unavailable: "Recensione non disponibile",
      stale: "Recensione obsoleta",
      failed: "Revisione fallita",
    },
  },
  library: {
    projectsHeading: "Progetti",
    allComputers: "Tutti i computer",
    connected: "{{n}} connesso",
    connection: {
      noticeTitle: "{{host}} necessita di attenzione",
      offlineDescription:
        "I progetti su questo computer non saranno disponibili finché non si riconnetterà.",
      needsAttentionOne: "{{n}} necessita di attenzione",
      needsAttentionMany: "{{n}} hanno bisogno di attenzione",
      retry: "Riprovare la connessione",
      retrying: "Nuovo tentativo…",
      review: "Esaminare la connessione",
      details: "Dettagli di connessione",
    },
    title: "I tuoi progetti",
    subtitle: "Riprendi da dove avevi interrotto o inizia qualcosa di nuovo.",
    searchPlaceholder: "Trova un progetto...",
    searchPlaceholderCompact: "Trova un progetto...",
    searchClear: "Cancella ricerca",
    actions: {
      newProject: "Nuovo progetto",
      addProject: "Aggiungi progetto",
      addComputer: "Aggiungi un computer",
      connectHost: "Connettiti a un host",
      justChat: "Basta chattare",
    },
    filters: {
      all: "Tutti",
      recent: "Recenti",
      running: "In esecuzione",
    },
    states: {
      openFolderFailed: "Impossibile aprire quella cartella.",
      noHostsTitle: "Nessun computer ancora",
      noHostsDescription: "Collega un computer per vedere i suoi progetti qui.",
      browserHostTitle: "Il tuo browser necessita di un host Amble.",
      browserHostDescription:
        "Connettiti a Amble in esecuzione su un computer per lavorare con progetti e agenti. Apri Amble su quel computer, quindi connettiti qui utilizzando il collegamento di accoppiamento o il codice QR. Hai bisogno di un ospite? Scarica Amble di seguito.",
      noProjectsTitle: "Nessun progetto ancora",
      noProjectsDescription:
        "Aggiungi un progetto o apri una cartella per iniziare.",
      noMatchTitle: "Nessun progetto corrispondente",
      noMatchDescription: "Prova una ricerca o un filtro diverso.",
      noRunningTitle: "Non funziona nulla",
      noRunningDescription:
        "I progetti vengono visualizzati qui quando un'app o un agente è attivo.",
      offline:
        "Alcuni computer sono offline. I progetti memorizzati nella cache rimangono disponibili.",
    },
    status: {
      scripts: "Script in esecuzione",
      appRunning: "Applicazione in esecuzione",
      working: "In corso",
      needsInput: "Ha bisogno di input",
      ready: "Pronto per la revisione",
      failed: "non riuscito",
      idle: "Oziare",
      unknown: "Non disponibile",
      compact: {
        ready: "Pronto",
        needsInput: "Input",
        working: "In corso",
        scripts: "Script",
        unknown: "Non disponibile",
        unknownOffline: "Non in linea",
      },
    },
    card: {
      openAction: "Apri",
      open: "Apri {{name}}",
      detailsAction: "Dettagli",
      details: "Dettagli per {{name}}",
      noWorkspaces: "Nessuno spazio di lavoro",
      workspaceCountOne: "{{n}} area di lavoro",
      workspaceCountMany: "{{n}} spazi di lavoro",
      hostCountMany: "{{n}} computer",
      offlineHosts: "{{n}} non in linea",
      mostRecent: "Conversazione più recente",
      noRecentTask: "Nessuna conversazione recente",
    },
    setup: {
      heading: "Inizia qualcosa di nuovo",
      addProject: {
        title: "Aggiungi un progetto",
        description: "Cerca, sfoglia, clona o crea una cartella di progetto",
      },
      importSession: {
        title: "Importa una conversazione",
        description:
          "Continua una sessione dell'agente o porta il contesto da ChatGPT, Claude e altre chat",
      },
      setupProviders: {
        title: "Connetti modelli IA",
        description: "Claude Codice, Codex e altro ancora",
      },
      pairDevice: {
        title: "Accoppia dispositivo",
        description: "Collega il tuo telefono a questo computer",
      },
    },
  },
  productNavigation: {
    allProjects: "Tutti i progetti",
    connection: {
      checking: "Verifica della connessione a {{host}}…",
      connecting: "Connessione a {{host}}...",
      reconnecting: "Riconnessione a {{host}}…",
      failed: "Impossibile connettersi a {{host}}",
      retry: "Riprova",
      retryLabel: "Riprova la connessione a {{host}}",
      connections: "Connessioni",
      connectionsLabel: "Impostazioni di connessione per {{host}}",
    },
    hostCard: {
      openSettingsLabel: "Apri le impostazioni {{host}}.",
      addDevice: "Aggiungi un dispositivo",
      chooseComputer: "Scegli un computer",
      refreshComputers: "Aggiorna i computer",
      refreshError: {
        discovery:
          "La ricerca nelle vicinanze non è disponibile. Le connessioni salvate sono state controllate. (NET_DISCOVERY_BLOCKED)",
        connection:
          "Alcuni computer non sono riusciti a connettersi. Controlla le impostazioni di connessione e riprova.",
      },
    },
    workspaceTools: {
      back: "Torna alle anteprime e agli strumenti",
      previewErrorsTitle: "Errori di anteprima",
      previewErrorsSubtitle: "Avvisi ed errori dall'app in esecuzione",
    },
  },
  backgroundProcesses: {
    title: "In background",
    scope: "Comandi nativi della shell in questa conversazione.",
    unavailable:
      "Lo stato del processo in background non è disponibile. Controlla la connessione, quindi aggiorna.",
    unsupported:
      "Questo provider non supporta i controlli dei processi in background.",
    stopUnsupported:
      "L'arresto dei singoli processi non è disponibile per questo provider.",
    refresh: "Aggiorna",
    stateRunning: "In esecuzione",
    stateUnavailable: "Stato non disponibile",
    shell: "Comando shell {{number}}",
    stop: "Interrompi",
    stopping: "Arresto…",
  },
  uiRecovery: {
    openProjects: "Progetti aperti",
    workspaceMissing:
      "Questa area di lavoro non è più elencata. Potrebbe essere stato archiviato, rimosso o non caricato.",
    noMatchingAddons:
      "Nessun componente aggiuntivo corrisponde a questi filtri.",
    interfaceSavesImmediately:
      "La scelta di un'interfaccia la salva immediatamente su questo dispositivo.",
    saveAndContinue: "Salva e continua",
    accessSaveHint:
      "Salva e continua applica le modifiche al nome e alle impostazioni di accesso di questo computer.",
    overwriteTitle: "Sovrascrivere la versione su questo computer?",
    overwriteMessage:
      "La versione su questo computer verrà sostituita dalla bozza non salvata.",
    addFolderTitle: "Aggiungi progetto",
    addFolderMessage: "Aggiungere questa cartella a Progetti? {{path}}",
  },
  bots: {
    newBot: "Nuovo robot",
    deleteBot: "Elimina il bot",
    hostBrowserUnavailable:
      "Impossibile avviare il browser su questo computer. Riprova o verifica che il computer sia in esecuzione e che abbia il browser installato.",
    hostBrowserAllow: "Consenti l'automazione del browser di questo computer",
    hostBrowserHint:
      "Questo specialista utilizza il browser sul proprio computer. Consentindolo si apre una scheda del browser lì.",
  },
  "Give this bot a task": "Assegna un compito a questo bot",
  "Choose an outcome and when to check in.":
    "Scegli un risultato e quando effettuare il check-in.",
  "Refreshing tasks…": "Aggiornamento delle attività...",
  "{{count}} more tasks": "{{count}} altre attività",
  "Active tasks": "Compiti attivi",
  Scheduled: "Pianificato",
  "Task options": "Opzioni dell'attività",
  "Task actions: {{name}}": "Azioni dell'attività: {{name}}",
  "Task details": "Dettagli dell'attività",
  "Hide task details": "Nascondi i dettagli dell'attività",
  "Bot actions: {{name}}": "Bot azioni: {{name}}",
  "Hide task form": "Nascondi il modulo dell'attività",
  compareImplementations: {
    title: "Confronta le implementazioni",
    experimental: "Sperimentale",
    hint: "Prova la stessa attività con due agenti in alberi di lavoro separati. I confronti salvati rimangono disponibili anche quando disattivati.",
    startEntry: "Prova due modi",
    savedEntry: "Confronti salvati",
    back: "Ritorno allo spazio di lavoro",
    readOnly:
      "Questo esperimento è interrotto. I confronti salvati sono di sola lettura; le corse rimangono nelle rispettive aree di lavoro.",
    unavailable:
      "Per utilizzare i confronti, apri un progetto su un computer connesso di tua proprietà.",
    loading: "Caricamento dei confronti salvati…",
    task: "Attività",
    taskPlaceholder:
      "Descrivi l'attività che entrambi gli agenti dovrebbero provare",
    profile: "Avvicinati al profilo {{side}}.",
    profilePlaceholder: "Scegli un profilo agente",
    noProfiles:
      "Configura un profilo agente in Impostazioni > AI e agenti > Software agente.",
    cost: "Due esecuzioni utilizzano circa il doppio dell'utilizzo del provider. Ciascuno viene eseguito nel proprio albero di lavoro.",
    cleanBase:
      "Inizia da un ramo pulito con modifiche apportate. I file non salvati non vengono copiati.",
    start: "Inizia due corse",
    refresh: "Aggiorna le corse",
    empty: "Nessun confronto salvato per questa area di lavoro.",
    approach: "Avvicinamento {{side}}",
    base: "Base {{head}} · bersaglio {{branch}}",
    openRun: "Corsa aperta",
    changes: "Cambiamenti",
    stop: "Interrompi questa corsa",
    use: "Usa questo",
    useTitle: "Approccio integrato {{side}}?",
    useMessage:
      "Unisci le modifiche confermate di questo approccio in {{branch}}. Le corse di Both devono essere interrotte ed entrambe le casse pulite. L'altro albero di lavoro viene mantenuto.",
    cancel: "Annulla",
    archive: "Archivia altra corsa",
    archiveTitle: "Archiviare l'altra esecuzione?",
    archiveMessage:
      "Archiviare l'agente e l'area di lavoro. Amble può rimuovere questo albero di lavoro gestito. Le modifiche non confermate richiedono prima il ripristino nell'area di lavoro.",
    recovery:
      "Apri le corse per verificare risultati sconosciuti o risolvere Git conflitti. Nessuna azione viene ritentata automaticamente.",
    refreshFirst:
      "Interrompere entrambe le esecuzioni, rivedere le modifiche e testare i risultati, quindi aggiornare le esecuzioni prima di scegliere.",
    historicalTests:
      "Test: {{status}} · registrato {{time}} · contenuto attuale non verificato",
    noTests:
      "Test: non disponibile. Esegui test nell'area di lavoro di questa esecuzione.",
    needsInput: "Ha bisogno del tuo contributo",
    testStatuses: {
      running: "In esecuzione",
      passed: "superato",
      failed: "non riuscito",
      cancelled: "Annullato",
      unknown: "Sconosciuto",
    },
    diffLoading: "Caricamento modifiche…",
    diffUnavailable:
      "Le modifiche non sono disponibili. Apri la visualizzazione Modifiche di questa esecuzione per verificare l'accesso e i limiti.",
    diffEmpty: "Nessun cambiamento riportato rispetto alla base catturata.",
    operationError:
      "Impossibile terminare l'azione di confronto ({{code}}). Controlla questo computer ed entrambi gli spazi di lavoro prima di continuare.",
    phases: {
      preparing: "Preparazione degli alberi di lavoro",
      running: "Le corse sono iniziate",
      review: "Pronto per il confronto",
      integrating: "In attesa dell'esito dell'integrazione",
      integrated: "Approccio selezionato integrato",
      unknown: "Risultato sconosciuto",
    },
    statuses: {
      pending: "Assegnazione in sospeso",
      prepared: "Albero di lavoro pronto",
      starting: "Avvio",
      initializing: "Inizializzazione",
      running: "In corso",
      idle: "Interrotto",
      error: "Errore di esecuzione",
      closed: "Chiuso",
      unknown: "Sconosciuto",
      archived: "Archiviato",
    },
  },
  verificationRuns: {
    refresh: "Aggiorna la cronologia",
    linkConversation: "Collega la conversazione corrente",
    offline:
      "Connettiti a questo computer per rivedere le esecuzioni di test salvate.",
    denied:
      "L'accesso alle esecuzioni salvate non è più disponibile per questa area di lavoro.",
    artifactCaptured: "Catturato {{time}}",
    referenceSaved: "Referenziato {{time}}",
    title: "Esecuzioni di test salvate",
    localOnly:
      "Salvato su questo dispositivo. I risultati sono storici; il contenuto attuale non è verificato.",
    empty: "Nessuna esecuzione di test salvata per questa area di lavoro.",
    checking: "Controllare l'accesso?",
    unavailable:
      "VERIFICATION_RUNS_NON DISPONIBILE? Non è possibile accedere alle corse salvate con questa connessione.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? Impossibile salvare la cronologia. La ricevuta viene conservata per un nuovo tentativo.",
    latest: "Ultima corsa",
    select: "Rivedi questa corsa",
    selected: "Selezionato per la revisione",
    forget: "Dimentica",
    forgetTitle: "Dimenticare questa corsa salvata?",
    forgetMessage:
      "Rimuove i metadati salvati di questo dispositivo. Test, conversazioni e file vengono conservati.",
    cancel: "Annulla",
    openConversation: "Conversazione aperta",
    openArtifact: "Anteprima dell'artefatto salvato",
    refsUnavailable:
      "I riferimenti salvati non sono disponibili o non sono più autorizzati.",
    link: "Collega gli screenshot selezionati",
    linked: "Riferimenti salvati selezionati collegati.",
    missing:
      "Gli screenshot non inviati o mancanti non possono essere salvati come riferimenti alla cronologia.",
    pending: "Risultato non riportato",
    captured: "Salvato {{time}}",
    finished: "Finito {{time}}",
    started: "Iniziato {{time}}",
  },
  artifactsLibrary: {
    published: "Pubblicato",
    timeFrame: "Arco temporale",
    timeFrames: {
      last30: "Ultimi 30 giorni",
      last60: "Ultimi 60 giorni",
      last90: "Ultimi 90 giorni",
      all: "Tutto il tempo",
    },
    emptyTimeFrame: "Nessun artefatto in questo intervallo di tempo",
    filters: "Filtri e ordine",
    title: "Artefatti",
    thumbnailLoading: "Caricamento miniatura...",
    thumbnailUnavailable: "Miniatura non disponibile",
    search: "Cerca per nome, progetto, area di lavoro o percorso del file",
    searchMore: "Scopri di più",
    moreAvailable:
      "Trova altro per continuare a cercare le conversazioni salvate.",
    clearSearch: "Cancella la ricerca degli artefatti",
    clearFilters: "Cancella filtri",
    computer: "Computer",
    project: "Progetto",
    workspace: "Spazio di lavoro",
    type: "Tipo",
    sort: "Ordine",
    allComputers: "Tutti i computer",
    allProjects: "Tutti i progetti",
    allWorkspaces: "Tutti gli spazi di lavoro",
    allTypes: "Tutti i tipi",
    all: "Tutti gli artefatti",
    favorites: "Preferiti",
    favorite: "Preferito {{name}}",
    unfavorite: "Rimuovi {{name}} dai preferiti",
    preview: "Anteprima {{name}}",
    conversation: "Apri conversazione per {{name}}",
    refresh: "Aggiorna",
    retry: "Riprova",
    opening: "Apertura dell'artefatto…",
    unavailable:
      "Questo artefatto non è disponibile. Controlla la connessione al computer e l'accesso al progetto, quindi riprova. [ARTIFACT_NON DISPONIBILE]",
    empty: "Nessun artefatto ancora presente nelle conversazioni salvate",
    noMatches: "Nessun artefatto corrisponde a questi filtri",
    loading: "Esaminando le conversazioni salvate...",
    incomplete:
      "Impossibile eseguire la ricerca su alcuni computer. Riconnettiti e aggiorna per riprovare.",
    connect: "Collega un computer da Progetti per sfogliarne gli artefatti",
    openLibrary: "Progetti aperti",
    results_one:
      "{{count}} artefatto · le date mostrano l'ultimo riferimento salvato",
    results_other:
      "{{count}} artefatti · le date mostrano l'ultimo riferimento salvato",
    resultsSoFar_one: "{{count}} artefatto finora · la ricerca è incompleta",
    resultsSoFar_other: "{{count}} artefatti finora · la ricerca è incompleta",
    sortOrder: {
      latest: "Prima l'ultima",
      oldest: "Prima il più vecchio",
      name: "Nome dalla A alla Z",
    },
    archive: "Archivia",
    archived: "Archiviato",
    restore: "Ripristinare",
    delete: "Elimina",
    cancel: "Annulla",
    deleteConfirm:
      "Eliminare questo artefatto e tutte le sue versioni? Questa operazione non può essere annullata.",
    kind: {
      generated: "Creato dall'agente",
      working: "File di lavoro",
      screenshot: "Schermate",
      recording: "Registrazioni",
      file: "File condivisi",
    },
    subtitle:
      "File delle conversazioni salvate e degli elementi pubblicati dagli agenti",
    previewPublished: "Anteprima pubblicata {{name}}",
    publishedAll: "Tutto pubblicato",
    publishedType: "Pubblicato: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "Immagine",
      diagram: "Diagramma",
    },
    showArchived: "Mostra archiviato pubblicato",
    publishedLoadFailed:
      "Impossibile caricare gli elementi pubblicati su {{computer}}.",
    publishedRetry: "Riprova gli articoli pubblicati su {{computer}}",
    publishedUnlinked:
      "Elementi pubblicati nascosti: {{count}}. Gli elementi pubblicati non sono collegati a un progetto o a un'area di lavoro.",
    publishedOutsideTimeFrame:
      "Elementi pubblicati più vecchi al di fuori di questo intervallo di tempo: {{count}}. Scegli Tutto per vederli.",
    publishedOpenFailed: "Impossibile aprire questo elemento pubblicato.",
    publishedNoReply:
      "Il computer non ha risposto. Controlla questo elemento prima di riprovare.",
  },
  spreadsheet: {
    editable: "Modificabile",
    unsaved: "Modifiche non salvate",
    saveChanges: "Salva modifiche",
    cellValue: "Valore o formula della cella {{address}}.",
    conflict:
      "Il file è cambiato sul computer. Ricarica per rivederlo prima di salvare.",
    editFailed:
      "Impossibile salvare queste modifiche. Le celle protette, unite, di matrice o con formula condivisa potrebbero richiedere Excel. Le tue modifiche verranno mantenute.",
    editNote:
      "Modifica i valori o le formule delle celle. Excel ricalcola le formule quando viene aperto. Prefisso il testo con un apostrofo per mantenerlo come testo.",
    viewOnly: "Sola lettura",
    zoom: "Zoom",
    download: "Scaricamento",
    downloadFile: "Scarica {{filename}}",
    saveFailed:
      "Impossibile salvare questo foglio di lavoro. Prova a scaricare di nuovo. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "Salva o condividi il foglio aperto.",
    open: "Apri il foglio di calcolo",
    readOnly: "Sola lettura · Le formule mostrano i risultati salvati",
    rows: "Righe {{start}}–{{end}} di {{count}}",
    previous: "Righe precedenti",
    next: "Righe successive",
    limited:
      "Anteprima limitata alle prime 10.000 righe e 200 colonne. Apri in un'app per fogli di calcolo per vedere il resto.",
    selectCell:
      "Seleziona una cella per leggerne il valore completo e la formula.",
    empty: "Questo foglio di lavoro è vuoto.",
    failed:
      "Impossibile leggere questo foglio di calcolo. Potrebbe essere danneggiato o protetto da password. Aprilo in un'app per fogli di calcolo.",
    tooLarge:
      "Questo foglio di lavoro supera il limite di anteprima. Scegli un file di dimensioni inferiori a 8 MB o aprilo in un'app per fogli di calcolo.",
    unavailable:
      "L'host non ha restituito i byte del foglio di calcolo. Prova Scarica dal menu File.",
    unsupported:
      "Scegli un file Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), CSV o TSV.",
  },
  reviewPacket: {
    checksUnavailable: "Impossibile acquisire i controlli di anteprima.",
    filesUnavailable: "Impossibile acquisire i file modificati.",
    omittedChecks: "{{count}} controlli omessi dal limite di pacchetti.",
    omittedFiles: "{{count}} file omessi dal limite di pacchetti.",
    imageLimit: "Fino a 8 immagini PNG/JPEG · 8 MB ciascuna · 24 MB in totale.",
    listLimit: "Visualizzazione di un massimo di 40 acquisizioni.",
    imageName: "{{name}} ({{number}})",
    viewImage: "Visualizza {{name}}",
    previewUnavailable:
      "L'anteprima dello screenshot non è disponibile. Scegli un'acquisizione PNG o JPEG recente.",
    title: "Risultato della revisione",
    reviewResult: "Risultato della revisione",
    changes: "Cambiamenti",
    scope: "{{project}} su {{computer}}",
    explanation:
      "Acquisisci controlli di anteprima e riepiloghi dei file modificati, quindi scegli gli screenshot per un archivio di revisioni.",
    prepare: "Cattura i risultati",
    captureHint:
      "Raccoglie riepiloghi dei file modificati, anteprima dei controlli HTTP e osservazioni della console disponibili per la revisione o l'esportazione. Esegui i test del progetto separatamente.",
    refresh: "Cattura di nuovo",
    checking: "Acquisizione dei risultati...",
    checkLimit:
      "I controlli di anteprima verificano le HTTP risposte. I test del progetto e gli errori lato browser non vengono controllati.",
    noChecks: "Non è stato restituito alcun controllo di anteprima registrato.",
    noFiles: "Non è stato restituito alcun file modificato.",
    unavailable:
      "Connetti questa area di lavoro per acquisire i risultati della revisione.",
    captured: "Catturato {{time}}",
    screenshots: "Schermate e annotazioni",
    noScreenshots:
      "Allega uno screenshot a una conversazione o annota l'anteprima per renderla disponibile qui.",
    select: "Includi {{name}}",
    selected: "Incluso",
    include: "Includi",
    notes: "Rivedere le note",
    notesPlaceholder:
      "A cosa dovrebbe provare o a cosa dovrebbe prestare attenzione il revisore?",
    export: "ExportZIP",
    exporting: "Preparazione archivio…",
    exported: "Archivio delle revisioni preparato.",
    failed:
      "Impossibile preparare l'archivio delle recensioni. Riprova con meno screenshot.",
    share: "Condividi l'app",
    shareHint:
      "La condivisione utilizza i controlli di accesso e invito dell'app esistenti.",
    files: "File modificati (non impegnati)",
    checks: "Controlli in anteprima",
    partial:
      "Alcuni risultati non sono disponibili. Il loro stato rimarrà visibile nell'archivio.",
    close: "Chiudi",
  },
  linkActions: {
    openInApp: "Apri tra Amble",
    openInDefaultBrowser: "Apri nel browser predefinito",
    openLink: "Apri collegamento",
    copyLink: "Copia link",
  },
};
