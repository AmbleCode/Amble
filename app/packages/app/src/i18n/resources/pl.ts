// Machine-made translation of the English catalog. Native review is required before release.
// Some strings reuse translations from the MIT-licensed reference source recorded in
// legal/licenses/hermes-conduit-d5fb400c-MIT.txt and legal/third-party-notices.txt.
// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export const pl = {
  dependencyAlerts: {
    title: "Alerty zależności",
    subtitle:
      "GitHub Alerty zależnego robota dla tego repozytorium. Wpływ projektu wymaga zbadania.",
    refresh: "Odśwież alerty",
    reading: "Czytanie alertów…",
    updateHost:
      "Zaktualizuj Amble na tym komputerze, aby czytać alerty zależności.",
    connect: "Połącz się z tym komputerem, aby przeczytać alerty.",
    initial:
      "Odśwież, aby przeczytać alerty przy użyciu istniejącego logowania GitHub CLI tego komputera.",
    needsFullAccess:
      "Alerty zależności wymagają pełnego dostępu do tego komputera i projektu.",
    readAt: "{{repository}} · Przeczytaj {{time}}",
    partial:
      "Wyświetlanie 50 ostatnio zaktualizowanych alertów. To jest częściowa lista.",
    severityLabel: "Poziom",
    chooseSeverity: "Wybierz intensywność",
    noSeverities: "Brak dostępnych poziomów ważności.",
    severity: {
      all: "Wszystkie dotkliwości",
      critical: "Krytyczny",
      high: "Wysoki",
      medium: "Średni",
      low: "Niski",
      unknown: "Nieznane",
    },
    noMatch: "Żadne alerty nie pasują do tego filtra.",
    noOpen:
      "GitHub nie zgłosiło żadnych otwartych alertów w tym odczycie. To nie jest ocena bezpieczeństwa.",
    rowLabel: "Alarm {{number}}: {{package}}, {{severity}}",
    previousRead: "Poprzednie przeczytanie; odświeżyć przed użyciem.",
    scope: {
      runtime: "zależność od czasu wykonania",
      development: "zależność rozwojowa",
      unknown: "zależność o nieznanym zakresie",
    },
    affected: "Dotknięte: {{range}}",
    firstPatched: "Pierwsza poprawiona wersja: {{version}}",
    noPatched: "Nie zgłoszono żadnej poprawionej wersji.",
    githubStatus: "GitHub stan: {{state}}",
    prepare: "Przygotuj projekt naprawy",
    draftField: "Napraw projekt",
    draftAccessibility: "Wersja robocza naprawy zależności",
    draftHint:
      "Przejrzyj i edytuj, a następnie dodaj do rozmowy. Wysyłanie pozostaje wyraźne.",
    add: "Dodaj do wersji roboczej konwersacji",
    clear: "Wyczyść projekt naprawy",
    notice: {
      added: "Dodano do niewysłanej wersji roboczej konwersacji.",
      draftLimit:
        "Zachowaj lub wyczyść bieżącą wersję roboczą naprawy, zanim wybierzesz więcej alertów.",
    },
    errors: {
      DEPENDENCY_ALERTS_BUSY:
        "Trwa odczytywanie innego alertu. Spróbuj ponownie po zakończeniu.",
      DEPENDENCY_ALERTS_DENIED:
        "Alerty zależności wymagają bieżącego pełnego dostępu do tego projektu.",
      DEPENDENCY_ALERTS_CLI_MISSING:
        "GitHub CLI (gh) nie został znaleziony na tym komputerze. Zainstaluj, uruchom `gh auth login`, a następnie odśwież.",
      DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
        "GitHub CLI na tym komputerze nie jest zalogowany lub jego logowanie wygasło. Uruchom tam `gh auth login`, a następnie odśwież.",
      DEPENDENCY_ALERTS_SCOPE_MISSING:
        "Osoba zalogowana GitHub CLI na tym komputerze nie ma uprawnień do odczytu alertów. Uruchom tam `gh auth refresh -h github.com -s security_events`, a następnie odśwież.",
      DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
        "Konto GitHub zalogowane na tym komputerze nie może odczytać alertów tego repozytorium. Sprawdź konto za pomocą `gh auth status`. Wymaga dostępu do zapisu w repozytorium lub roli menedżera bezpieczeństwa; drobnoziarnisty token wymaga również „Alerty Dependabot: Przeczytaj”.",
      DEPENDENCY_ALERTS_DISABLED:
        "Alerty programu Depabot są wyłączone dla tego repozytorium. Administrator repozytorium może je włączyć w ustawieniach zabezpieczeń repozytorium na GitHub, a następnie odświeżyć.",
      DEPENDENCY_ALERTS_ARCHIVED:
        "To repozytorium jest zarchiwizowane, więc GitHub nie udostępnia dla niego alertów Zależnego Robota.",
      DEPENDENCY_ALERTS_RATE_LIMITED:
        "Limit żądań GitHub dla tego konta został wyczerpany. Poczekaj chwilę, a następnie odśwież.",
      DEPENDENCY_ALERTS_NETWORK:
        "Ten komputer nie mógł uzyskać odpowiedzi od GitHub. Sprawdź połączenie internetowe, a następnie odśwież.",
      DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
        "Brakuje pilota Origin tego projektu lub nie ma go na github.com. Alerty zależności wymagają repozytorium github.com; sprawdź za pomocą `git remote -v`.",
      DEPENDENCY_ALERTS_SCOPE_CHANGED:
        "Repozytorium, alert lub rozmowa uległy zmianie. Wersja robocza zostanie zachowana. Przed ponowną próbą sprawdź źródło i miejsce docelowe.",
      DEPENDENCY_ALERTS_INVALID_RESPONSE:
        "GitHub zwróciło nieobsługiwaną lub zbyt dużą odpowiedź na alert. Odśwież, aby spróbować ponownie.",
      DEPENDENCY_ALERTS_NO_REPLY:
        "Komputer, na którym działa ten projekt, nie zwrócił alertów. Sprawdź połączenie z nim, a następnie odśwież.",
      DEPENDENCY_ALERTS_UNAVAILABLE:
        "Nie udało się odczytać alertów. W tym projekcie na tym komputerze uruchom `gh api repos/{owner}/{repo}/dependabot/alerts`, aby zobaczyć odpowiedź GitHub.",
    },
  },
  publicLinks: {
    sectionTitle: "Linki do usług publicznych",
    notMountedTitle: "Łącza publiczne nie są dostępne na tym komputerze",
    notMountedListener:
      "Dodaj dedykowany odbiornik serviceProxy.listen, a następnie zachowaj odbiornik demona obsługujący tylko pętlę zwrotną lub bramkowany hasłem.",
    notMountedPassword:
      "Ustaw hasło demona lub pozostaw słuchacza demona tylko w trybie pętli zwrotnej, a następnie ponownie otwórz ten panel.",
    notMountedCode: "PUBLIC_LINK_NOT_MOUNTED",
  },
  pluginCombobox: {
    searching: "Badawczy…",
    empty: "Brak wyników",
    failed: "Wyszukiwanie nie powiodło się: {{message}}",
  },
  paneFind: {
    connectionFailure:
      "Nie można przeszukać tego czatu. Sprawdź połączenie z hostem i spróbuj ponownie.",
    historyChangedFailure:
      "Czat zmienił się podczas wyszukiwania. Wyszukaj ponownie.",
    revealFailure: "Nie udało się wyświetlić tego meczu. Spróbować ponownie.",
    searching: "Badawczy…",
    loading: "Wczytywanie…",
    failed: "nie powiodło się",
    retry: "Spróbuj ponownie",
    title: "Znajdować",
    placeholder: "Znajdź w okienku",
    close: "Zamknij Znajdź",
    matches: "Znajdź dopasowania",
    previous: "Poprzedni mecz",
    next: "Następny mecz",
    toggleReplace: "Przełącz zamianę",
    replaceWith: "Zamień na",
    replace: "Zastąp",
    replaceAll: "Wymień wszystko",
    noMatches: "Brak dopasowań",
    position: "{{current}} z {{total}}",
    total: "{{total}} pasuje",
  },
  common: {
    bottomSheetBackdrop: "Bottło arkusza Tomka",
    back: "Wstecz",
    loading: "Załadunek...",
    actions: {
      save: "Zapisz",
      back: "Wstecz",
      cancel: "Anuluj",
      close: "Zamknij",
      copy: "Kopiuj",
      copyLine: "Skopiuj linię",
      dismiss: "Zamknij",
      reload: "Przeładować",
      retry: "Spróbuj ponownie",
      search: "Szukaj",
      select: "Wybierać",
      selectAll: "Zaznacz wszystko",
      details: "Szczegóły",
    },
    placeholders: {
      search: "Szukaj...",
    },
    empty: {
      noResults: "Nie znaleziono żadnych wyników",
      noOptionsMatchSearch: "Żadne opcje nie pasują do Twojego wyszukiwania.",
    },
    states: {
      loading: "Załadunek...",
      starting: "Startowy...",
      copied: "Skopiowano",
      copiedLabel: "Skopiowano {{label}}",
      downloadComplete: "Pobieranie zakończone",
      downloadFailed: "Pobieranie nie powiodło się",
    },
    errors: {
      error: "Błąd",
      unableToSave: "Nie udało się zapisać",
      unableToCopy: "Nie można skopiować",
      nameRequired: "Imię i nazwisko jest wymagane",
      daemonUnavailable: "Demon niedostępny",
      daemonClientUnavailable: "Klient Daemon niedostępny",
      daemonClientDisconnected: "Klient Daemon jest odłączony",
      noFileFound: "Nie znaleziono pliku dla {{token}}",
      folderOutsideWorkspace:
        "{{path}} znajduje się poza tym obszarem roboczym",
      unexpectedDictationError:
        "Wystąpił nieoczekiwany błąd podczas obsługi dyktowania.",
      hostNotConnected: "Host nie jest podłączony",
    },
    connectionStatus: {
      online: "W Internecie",
      connecting: "Złączony",
      offline: "Nieaktywny",
      error: "Błąd",
      idle: "Bezczynny",
    },
  },
  shell: {
    menu: {
      toggleSidebar: "Przełącz pasek boczny",
      open: "Otwórz menu",
      close: "Zamknij menu",
    },
    commandCenter: {
      placeholder: "Przeszukaj obszary robocze, pliki i akcje...",
      placeholderWithoutFiles: "Wyszukaj obszary robocze i akcje...",
      filePlaceholder: "Wyszukaj pliki...",
      workspacePlaceholder: "Wyszukaj obszary robocze...",
      actionPlaceholder: "Wyszukaj działania...",
      searchingFiles: "Wyszukiwanie plików...",
      noMatches: "Brak dopasowań",
      actions: "Działania",
      files: "Pliki",
      workspaces: "Obszary robocze",
      recentWorkspaces: "Najnowsze obszary robocze",
      tabs: {
        all: "Wszystkie",
        workspaces: "Obszary robocze",
        files: "Pliki",
        actions: "Działania",
      },
      newAgent: "Nowy agent",
      open: "Otwórz {{name}}",
      openInSidePane: "Otwórz {{name}} w panelu bocznym",
      openInFocusedPane: "Otwórz {{name}} w aktywnym okienku",
      addProject: "Dodaj projekt",
      home: "Dom",
      groupByProject: "Grupuj według projektu",
      groupByStatus: "Grupuj według stanu",
      copyBrowserHostName: "Skopiuj nazwę hosta przeglądarki",
      profileGroupLabel: "Profil",
      profileSearchKeywords:
        "profil zastosuj profil agenta wstępnie ustawiony profil",
      modelGroupLabel: "Model",
      modelSearchKeywords:
        "przełącz model zmień model ustaw model wybierz model",
      thinkingGroupLabel: "Myślenie",
      thinkingSearchKeywords: "rozumowanie, wysiłek, myślenie, myślenie",
      modeGroupLabel: "Tryb",
      modeSearchKeywords: "tryb zatwierdzania uprawnień dostępu",
      planModeGroupLabel: "Tryb planu",
      planModeSearchKeywords: "planowanie planowania tryb planowania",
      fastModeGroupLabel: "Szybki",
      fastModeSearchKeywords: "duża prędkość, małe opóźnienia",
      settingOn: "Włączone",
      settingOff: "Wyłączone",
    },
  },
  composer: {
    placeholders: {
      desktop:
        "Wyślij wiadomość do agenta, oznacz @files lub użyj /commands i /skills",
      mobile: "Wiadomość, @files, /commands",
      fallback: "Wiadomość...",
      terminal: "Prompt",
    },
    input: {
      accessibilityLabel: "Agent wiadomości...",
      terminalAccessibilityLabel: "Monit terminala",
      fullscreen: "Pełny ekran",
      exitFullscreen: "Wyjdź z pełnego ekranu",
      focusHint: "{{shortcut}}, aby ustawić ostrość",
      addAttachment: "Dodaj załącznik",
      interruptAgent: "Agent przerwania",
      queueMessage: "Wiadomość w kolejce",
      sendAndInterrupt: "Wyślij i przerwaj",
      sendAndSteer: "Wysyłaj i kieruj",
      sendMessage: "Wyślij wiadomość",
      longPressToQueue: "Naciśnij długo, aby ustawić się w kolejce",
      longPressToSendNow: "Naciśnij długo, aby wysłać teraz",
      queue: "Kolejka",
      send: "Wyślij",
    },
    cancel: {
      cancelingAgent: "Środek anulujący",
      stopAgent: "Zatrzymaj agenta",
      interrupt: "Przerwij",
    },
    voice: {
      enableVoiceMode: "Włącz tryb głosowy",
      voiceMode: "Tryb głosowy",
      unmuteVoiceMode: "Wyłącz wyciszenie trybu głosu",
      muteVoiceMode: "Tryb wyciszenia głosu",
      stopDictation: "Zatrzymaj dyktowanie",
      startDictation: "Rozpocznij dyktowanie",
      unmuteVoice: "Wyłącz wyciszenie głosu",
      muteVoice: "Wycisz głos",
      dictation: "Dyktando",
      interruptBeforeVoice:
        "Przerwij agentowi przed uruchomieniem trybu głosowego",
    },
    queue: {
      title: "Wiadomości w kolejce",
      edit: "Edytuj wiadomość w kolejce",
      sendNow: "Wyślij teraz wiadomość z kolejki",
      cancel: "Anuluj wiadomość oczekującą w kolejce",
      paused: "Kolejka wstrzymana do czasu wysłania wiadomości",
      sentBy: "Wysłane przez {{title}}",
      agentFinished: "{{title}} zakończone",
      agentErrored: "{{title}} wystąpił błąd",
      agentNeedsPermission: "{{title}} potrzebuje pozwolenia",
      agentClosed: "{{title}} zamknięte",
      changeRequestUpdate: "PR aktualizacja",
      changeRequestUpdate_mr: "MR aktualizacja",
      switchesTo: "Przełącza na {{provider}}",
      attachmentCount_one: "{{count}} załącznik",
      attachmentCount_other: "{{count}} załączniki",
      alreadySending: "Wiadomość jest już wysyłana",
      loadFailed: "Nie udało się wczytać kolejki",
      retry: "Spróbuj ponownie",
    },
    attachments: {
      addImage: "Dodaj obraz",
      pasteImage: "Wklej obraz",
      addFile: "Prześlij plik",
      addIssueOrPr: "Dodaj problem lub PR",
      addIssueOrPr_mr: "Dodaj problem lub MR",
      attachPluginSource: "Dołącz {{source}}",
      dropImagesHere: "Upuść obrazy tutaj",
      dropFilesHere: "Upuść pliki tutaj",
      openImage: "Otwórz załącznik obrazu",
      removeAttachment: "Usuń załącznik",
      removeImage: "Usuń załącznik obrazu",
      removeFile: "Usuń załącznik pliku",
      openGithub: "Otwórz {{kind}} {{number}}",
      removeGithub: "Usuń {{kind}} {{number}}",
      element: "Element",
      openBrowserElement: "Otwórz załącznik elementu przeglądarki",
      removeBrowserElement: "Usuń załącznik elementu przeglądarki",
      openReview: "Otwórz załącznik z recenzją",
      removeReview: "Usuń załącznik z recenzją",
      recentPrompts: "Najnowsze podpowiedzi",
      addMedia: "Dodaj zdjęcia lub filmy",
    },
    errors: {
      removePluginCommandAttachments:
        "Usuń załączniki, aby uruchomić /{{command}}.",
      failedToSend: "Nie udało się wysłać wiadomości",
      failedToCreateAgent: "Nie udało się utworzyć agenta",
      noHostSelected: "Nie wybrano hosta",
      initialPromptRequired: "Wymagany jest monit początkowy",
      alreadyLoading: "Już ładuję",
      uploadFailed: "Nie udało się przesłać pliku",
      noClipboardImage:
        "Brak obrazu w bieżącym schowku. Spróbuj wkleić z klawiatury.",
      pasteImageFailed: "Nie udało się wkleić obrazu",
      fileTooLarge: "{{fileName}} jest za duży (maks. {{size}})",
    },
    providerSwitch: {
      switchingNextMessage:
        "Przełączanie na {{provider}} przy następnej wiadomości",
      switchingAfterTurn: "Po tej turze zmieni się na {{provider}}.",
    },
    clientCommands: {
      archiveAgent: "Zarchiwizuj bieżącego agenta",
      freshDraft: "Zarchiwizuj tego agenta i rozpocznij nową wersję roboczą",
      sendLater:
        "Umieść tę wiadomość w kolejce na określony czas lub po zresetowaniu użycia",
      togglePet: "Pokaż lub ukryj pływającego zwierzaka",
      hatchPet: "Wykluj nowego zwierzaka z opisu",
      orchestration:
        "Uruchom jedno zadanie na modelach tego hosta i innych urządzeniach",
    },
    github: {
      searching: "Badawczy...",
      noResults: "Nie znaleziono żadnych wyników.",
      searchPlaceholder: "Problemy z wyszukiwaniem i PRs...",
      searchPlaceholder_mr: "Problemy z wyszukiwaniem i MRs...",
      title: "Dołącz problem lub PR",
      title_mr: "Dołącz problem lub MR",
    },
    recentPrompts: {
      title: "Najnowsze podpowiedzi",
      searchPlaceholder: "Szukaj podpowiedzi...",
      empty: "W tej rozmowie nie załadowano żadnych podpowiedzi",
      noMatch: "Brak pasujących podpowiedzi",
      hint: "Dodaje tekst do wersji roboczej. Załączniki nie są uwzględnione.",
    },
  },
  agentControls: {
    provider: {
      fallback: "Dostawca",
      select: "Wybierz dostawcę agenta",
    },
    thinking: {
      title: "Myślenie",
      unknown: "Nieznane",
      extraHigh: "Bardzo wysoki",
      select: "Wybierz opcję myślenia",
      selectWithValue: "Wybierz opcję myślenia ({{value}})",
    },
    model: {
      unknown: "Nieznany model",
    },
    features: {
      title: "Cechy",
      open: "Otwórz funkcje agenta",
      on: "Włączone",
      off: "Wyłączone",
    },
    mode: {
      title: "Tryb",
      searchPlaceholder: "Tryby wyszukiwania...",
      selectWithValue: "Wybierz tryb agenta ({{value}})",
      projectGroup: "Z tego projektu",
    },
    sheet: {
      title: "Ustawienia agenta",
    },
    hints: {
      thinking: "Tryb myślenia",
      model: "Zmień model",
      mode: "Zmień tryb",
    },
  },
  agentStream: {
    empty: "Zacznij rozmawiać z tym agentem...",
    scrollToBottom: "Przewiń w dół",
    historyLoadFailed: "Nie udało się wczytać historii agenta",
    messageCapped: "Ta wiadomość została ograniczona ({{bytes}} bajtów).",
    permission: {
      rejectedPlan: "Odrzucony plan",
      approvedPlan: "Zatwierdzony plan",
      canceledPlan: "Anulowany plan",
      plan: "Plan",
      required: "Wymagane pozwolenie",
      deny: "Zaprzeczyć",
      accept: "Przyjąć",
      implement: "Narzędzie",
      question: "Jak chcesz kontynuować?",
      proposedPlan: "Proponowany plan",
    },
  },
  agentPanel: {
    states: {
      notFound: "Nie znaleziono agenta",
      failedToLoad: "Nie udało się załadować agenta",
      reconnecting: "Ponowne łączenie",
      updating: "Aktualizowanie wiadomości",
      loadingAgent: "Agent ładujący",
      loadingHistory: "Ładowanie historii agenta",
      timelineSyncFailed: "Nie udało się odświeżyć historii agenta.",
      timelineSyncRetrying: "Ponawiam próbę…",
      archivingTitle: "Agent archiwizujący...",
      archivingSubtitle: "Poczekaj, aż zarchiwizujemy tego agenta.",
    },
    unavailable: {
      selectedHost: "Wybrany gospodarz",
      unknownHost:
        "Nie można otworzyć tego agenta, ponieważ {{serverLabel}} nie jest skonfigurowany na tym urządzeniu.",
      addHost:
        "Aby kontynuować, dodaj hosta w Ustawieniach lub otwórz agenta na skonfigurowanym serwerze.",
      preparingSession: "Przygotowuję {{serverLabel}} sesję...",
      connecting: "Łączę z {{serverLabel}}...",
      showSoon: "Za chwilę pokażemy tego agenta.",
      showWhenOnline: "Pokażemy tego agenta, gdy host będzie online.",
      reconnectingTo: "Ponowne łączenie z {{serverLabel}}...",
      showAgainWhenReachable:
        "Pokażemy tego agenta ponownie, gdy tylko host będzie osiągalny.",
    },
    archived: {
      callout: "Ten agent jest zarchiwizowany",
      unarchive: "Cofnij archiwizację",
      unarchiving: "Cofam archiwizację...",
    },
  },
  sessions: {
    title: "Historia",
    empty: "Nie ma jeszcze sesji",
    noMatches: "Żadna sesja nie pasuje",
    tooManyMatches: "Zbyt wiele dopasowań — zawęź wyszukiwanie",
    hostLoadFailed: "{{host}}: Nie można załadować historii",
    searchPlaceholder: "Historia wyszukiwania",
    actions: {
      loadMore: "Załaduj więcej",
      clearSearch: "Wyczyść wyszukiwanie",
    },
    matchUser: "Wiadomość użytkownika",
    matchAssistant: "Odpowiedź asystenta",
    contentSearchPartial:
      "{{host}}: Przeszukuje zapisane migawki wiadomości. Może brakować jakiejś historii.",
    contentSearchUnavailable:
      "{{host}}: Wyszukuje tylko nazwy, tytuły i gałęzie.",
    contentSearchLimited:
      "{{host}}: Wyszukiwanie wiadomości osiągnęło limit. Spróbuj węższego wyszukiwania.",
  },
  waiting: {
    title: "oczekuje",
    subtitle: "Czaty oczekują na pewien czas lub na powrót użytkowania",
  },
  sendLater: {
    title: "Wyślij później",
    cancel: "Anuluj",
    submit: "Harmonogram",
    scheduling: "Planowanie...",
    whenLabel: "Kiedy",
    whenHint:
      "Opóźnienie (2h, 45m), godzina (21:30), data (10.12.2026) lub reset.",
    whenPlaceholder: "2h, 21:30, 2026-12-10 lub zresetuj",
    whenInvalid: "Użyj 2h, 21:30, 2026-12-10 lub zresetuj.",
    open: "Wyślij później",
  },
  agentList: {
    fallbackTitle: "Nowa sesja",
    dateSections: {
      recent: "Ostatnie",
      today: "Dzisiaj",
      yesterday: "Wczoraj",
      thisWeek: "W tym tygodniu",
      thisMonth: "W tym miesiącu",
      older: "Starszy",
    },
    status: {
      initializing: "Uruchamianie",
      idle: "Bezczynny",
      running: "W toku",
      error: "Błąd",
      closed: "Zamknięte",
    },
    badges: {
      archived: "Zarchiwizowane",
      pending: "{{count}} w oczekiwaniu",
      attention: "Uwaga",
    },
    archiveSheet: {
      hostOffline: "Hostuj w trybie offline",
      runningAgent: "Ten agent nadal działa. Archiwizacja zatrzyma agenta.",
      archive: "Archiwizuj",
      title: "Agent archiwalny?",
      message:
        "Archiwizacja zatrzymuje tego agenta i usuwa go z aktywnych list na wszystkich podłączonych urządzeniach. Zarządzani subagenci mogą być również archiwizowani. Rozmowa pozostaje zapisana w Zarchiwizowanych czatach, gdzie możesz ją cofnąć z archiwum.",
      failed:
        "Nie można zarchiwizować agenta. Sprawdź połączenie z komputerem i spróbuj ponownie.",
    },
  },
  message: {
    diagram: {
      diagram: "Diagram",
      zoomIn: "Powiększ",
      zoomOut: "Pomniejsz",
      resetZoom: "Zresetuj widok",
      fullscreen: "Pełny ekran",
      viewSource: "Zobacz źródło",
      viewDiagram: "Zobacz diagram",
    },
    actions: {
      copyQuote: "Skopiuj cytat",
      copyCode: "Skopiuj kod",
      copyTurn: "Skopiuj turę",
      copyMessage: "Skopiuj wiadomość",
      forkMenu: "Rozpocznij czat tutaj",
      turnStats: "Włącz statystyki",
      forkInNewTab: "Fork w nowej karcie",
      forkInNewWorkspace: "Rozwidlaj się w nowym obszarze roboczym",
      forkUnavailable: "Zaktualizuj hosta, aby z tego korzystać.",
      forkMissingWorkspace: "Ten agent nie znajduje się w obszarze roboczym.",
      forkFailed: "Nie udało się rozwidlić czatu",
      openFile: "Otwórz plik",
      copied: "Skopiowano",
      forkInNewChat: "Rozpocznij nowy czat",
    },
    attachments: {
      dismissImage: "Odrzuć obraz",
      closeImage: "Zamknij obraz",
      imageLoadFailed: "Nie udało się wczytać obrazu",
      imageUnavailable: "Obraz niedostępny",
      imagePreviewUnavailable: "Podgląd obrazu niedostępny.",
      imagePreviewLoadFailed: "Nie można załadować podglądu obrazu.",
      review: "Przegląd",
      commentsOne: "1 komentarz",
      commentsMany: "{{count}} komentarze",
      textAttachment: "Załącznik tekstowy",
      text: "Tekst",
      file: "Plik",
      openInTab: "Otwórz w zakładce",
      openChatHistory: "Otwórz historię czatów",
      chatHistoryTitle: "Historia czatów",
      chatHistorySnapshot:
        "Oryginalna rozmowa nie jest już dostępna. Wyświetlam kopię zapisaną z tą wiadomością.",
      chatHistoryUnavailable: "Ta historia czatów nie jest już dostępna.",
    },
    speak: {
      header: "Szprycha",
    },
    activity: {
      details: "Szczegóły",
    },
    dictation: {
      insecureContext:
        "Otwórz Amble przez HTTPS lub localhost, aby użyć mikrofonu.",
      unsupported: "Dyktowanie jest niedostępne w tej przeglądarce.",
      noMicrophone: "Podłącz mikrofon i spróbuj ponownie.",
      permissionDenied: "Zezwól na dostęp do mikrofonu i spróbuj ponownie.",
      startFailed: "Nie można rozpocząć dyktowania. Spróbuj ponownie.",
      paused: "Mikrofon przerwany. Oczekiwanie na wznowienie…",
      start: "Rozpocznij dyktowanie głosowe",
      cancel: "Anuluj dyktowanie",
      retry: "Spróbuj ponownie dyktować",
      insert: "Wstaw transkrypcję",
      insertAndSend: "Wstaw transkrypcję i wyślij",
      failed: "Dyktowanie nie powiodło się: {{error}}",
      failedRetry: "Dyktowanie nie powiodło się. Kliknij spróbuj ponownie.",
      liveStarted:
        "Dyktowanie. Słowa pojawiają się w wiadomości w takiej postaci, w jakiej zostały rozpoznane.",
      liveDone: "Pod dyktando dodano {{count}} słów.",
      liveDone_one: "Dyktando dodano {{count}} słowo.",
      liveDone_other: "Pod dyktando dodano {{count}} słów.",
      liveFailedKept:
        "Dyktowanie nie powiodło się. Rozpoznane dotychczas słowa zostaną zachowane w wiadomości.",
    },
    question: {
      responseFailed:
        "Nie udało się wysłać Twojej odpowiedzi. Spróbuj ponownie.",
      submit: "Składać",
      next: "Następny",
      answerPlaceholder: "Wpisz swoją odpowiedź...",
      otherPlaceholder: "Inny...",
    },
    backgroundWork: {
      heartbeat: "Bicie serca",
      pillOne: "1 zadanie w tle",
      pillMany: "{{count}} zadania w tle",
      notRunning: "Już nie biegam",
      dismiss: "Zamknij",
      stop: "Zatrzymaj",
      stopping: "Zatrzymanie…",
      stopError: "Nie udało się potwierdzić zatrzymania.",
      label: "W tle",
      title: "Praca w tle",
      waiting: "Czekam na szczegóły pracy w tle",
      error: "Nie można wczytać pracy w tle",
      retry: "Spróbuj ponownie",
      running: "Działa praca w tle",
      shell: "Powłoka",
      monitor: "Monitor",
      other: "Inna praca",
    },
    todo: {
      title: "Zadania",
      empty: "Nie ma jeszcze żadnych zadań.",
      tasksProgress: "{{completed}}/{{total}} zadania",
      activity: {
        created: "Utworzono {{count}} zadania",
        added: "W dodatku",
        started: "Rozpoczęło się",
        completed: "Ukończone",
      },
      currentTask: "Bieżące zadanie: {{task}}",
    },
    turnFooter: {
      workedFor: "Pracował dla {{duration}}",
    },
    providerSwitch: {
      switched: "Przełączono z {{from}} na {{to}}",
      contextSummary:
        "{{count}} przesłane elementy ({{chars}} / {{budget}} znaki)",
      trimmed: "Przycięty: {{reasons}}",
      reasonTailWindow: "starsza historia za oknem",
      reasonCharBudget: "budżet postaci",
    },
    compaction: {
      loading: "Zagęszczanie...",
      auto: "Kontekst automatycznie zagęszczony",
      manual: "Kontekst skompaktowany ręcznie",
      withTokens: "Kontekst kompaktowy ({{tokens}}K tokenów)",
      completed: "Kontekst zwięzły",
    },
    video: {
      play: "Odtwórz",
      pause: "Wstrzymaj",
      mute: "Wycisz",
      unmute: "Odcisz",
      volume: "Tom",
    },
  },
  importSession: {
    title: "Importuj sesję",
    chooseHostTitle: "Importuj z hosta",
    searchPlaceholder: "Wyszukaj sesje...",
    scope: {
      host: "Sesje w dniu {{host}}",
      workspace: "Ten obszar roboczy",
    },
    filters: {
      all: "Wszystkie",
    },
    status: {
      connectHost: "Połącz się z hostem, aby zaimportować sesje",
      updateHost: "Zaktualizuj hosta, aby importować sesje.",
      noProviders: "Nie włączono żadnych importowalnych dostawców.",
      loading: "Ładowanie ostatnich sesji...",
      failedProvider: "Nie można załadować sesji {{provider}}.",
      failedImport: "Nie można zaimportować wybranej sesji.",
    },
    actions: {
      refresh: "Odśwież sesje",
      showAll: "Pokaż wszystkie",
      loadMore: "Załaduj więcej",
    },
    preview: {
      untitledSession: "Sesja bez tytułu",
      noPrompt: "Brak szybkiego podglądu",
    },
    empty: {
      noRecent: "Brak ostatnich sesji do zaimportowania.",
      noMatches: "Żadna sesja nie pasuje do Twojego wyszukiwania.",
      alreadyImported: "Wszystkie ostatnie sesje zostały już zaimportowane.",
      noProviderSessions: "Nie znaleziono sesji {{provider}}.",
    },
    row: {
      importing: "Importowanie...",
    },
    providerSessions: "Sesje agentów",
    handoff: {
      openExport: "Otwórz plik eksportu",
      searchConversations: "Wyszukaj tytuły rozmów",
      exportLoaded_one: "{{name}} · {{count}} rozmowa gotowa do przejrzenia",
      exportLoaded_other: "{{name}} · {{count}} rozmowy gotowe do przejrzenia",
      ignoredFiles_one: "{{count}} pominięto niepowiązany plik.",
      ignoredFiles_other: "{{count}} pominięto niepowiązane pliki.",
      exportLoaded: "{{name}} · {{count}} rozmowy gotowe do przejrzenia",
      ignoredFiles: "{{count}} pominięto niepowiązane pliki.",
      title: "Plik lub tekst",
      hint: "Przeprowadź rozmowę z ChatGPT, Claude lub innej aplikacji. Wklej tekst czatu lub wyeksportowaną rozmowę JSON, a następnie przejrzyj go przed kontynuowaniem.",
      source: "Oryginalna aplikacja do czatowania",
      input: "Tekst rozmowy lub JSON",
      inputPlaceholder: "Wklej rozmowę lub JSON z eksportu danych",
      review: "Przejrzyj rozmowę",
      conversation: "Wybierz rozmowę",
      showMessage: "Wyświetl pełną wiadomość",
      hideMessage: "Ukryj całą wiadomość",
      contextSource: "Kontekst z {{source}}",
      textOnly:
        "Uwzględniany jest tylko tekst konwersacji. Obrazy, pliki, dane wyjściowe narzędzi i alternatywne gałęzie nie są przesyłane.",
      truncated:
        "Ten podgląd zawiera tylko najnowsze znaki {{limit}}. Zanim przejdziesz dalej, przejrzyj lub zmień dokładny kontekst poniżej.",
      omittedConversations:
        "{{count}} rozmowy nie zawierały obsługiwanego tekstu i zostały pominięte.",
      context: "Kontekst do wysłania",
      contextRequired: "Zanim będziesz kontynuować, dodaj kontekst rozmowy.",
      requestRequired: "Zanim przejdziesz dalej, opisz następny krok.",
      project: "Projekt",
      chooseProject: "Wybierz projekt",
      noProjects:
        "Dodaj lub otwórz projekt na tym komputerze, aby kontynuować w tym kontekście.",
      provider: "Kontynuuj używanie",
      chooseProvider: "Wybierz oprogramowanie agenta",
      noProviders:
        "Aby kontynuować, podłącz oprogramowanie agenta w AI i agentach.",
      loadingProviders: "Sprawdzam dostępne oprogramowanie agenta…",
      providerUnavailable:
        "Wybrane oprogramowanie agenta jest niedostępne. Połącz się ponownie lub wybierz inny.",
      projectUnavailable:
        "Wybrany projekt jest niedostępny. Połącz się ponownie lub wybierz inny.",
      nextRequest: "Co chciałbyś zrobić dalej?",
      requestPlaceholder: "Opisz kolejny krok tego projektu",
      newSession:
        "Spowoduje to utworzenie nowej sesji przy użyciu skonfigurowanego konta i zatwierdzeń wybranego agenta. Nie wznawia oryginalnego czatu internetowego.",
      continue: "Kontynuuj w tym kontekście",
      creating: "Tworzę sesję…",
      sources: {
        chatgpt: "CzatGPT",
        claude: "Claude",
        other: "Kolejna aplikacja",
      },
      errors: {
        empty: "Wklej rozmowę do sprawdzenia.",
        fileTooLarge:
          "Ten plik przekracza 20 MB. Wybierz mniejszy eksport lub wklej jedną rozmowę.",
        invalidArchive:
          "Nie można odczytać tego pliku ZIP. Expoprześlij go ponownie lub wybierz plik konwersacji JSON.",
        unsafeArchive:
          "Ten plik ZIP zawiera nieobsługiwane ścieżki lub wpisy. Zamiast tego wybierz plik konwersacji JSON.",
        archiveTooLarge:
          "Ten kod ZIP przekracza limity importu. Wybierz mniejszy eksport lub jeden plik konwersacji.",
        unsupportedFile: "Wybierz jeden eksport konwersacji JSON, SMS lub ZIP.",
        readFailed:
          "Nie można otworzyć pliku. Wybierz ponownie lub wklej rozmowę.",
        tooLarge:
          "Użyj mniejszego eksportu lub wklej jedną rozmowę (do 2 milionów znaków i 500 rozmów).",
        invalidJson:
          "To JSON jest niekompletne lub nieprawidłowe. Wklej całą rozmowę JSON lub tekst czatu.",
        unsupported:
          "Nie znaleziono obsługiwanego tekstu rozmowy. Wklej tekst czatu, konwersację ChatGPT JSON lub Claude rozmowę JSON.",
        ambiguousBranch:
          "Nie można określić gałęzi konwersacji ChatGPT. Zamiast tego wklej tekst konwersacji.",
        createFailed:
          "Nie można utworzyć sesji. Sprawdź połączenie i spróbuj ponownie; ponowna próba niezmienionego kontekstu powoduje ponowne wykorzystanie tego samego żądania.",
        contextTooLarge:
          "Zanim przejdziesz dalej, skróć kontekst do 24 000 znaków.",
        requestTooLarge:
          "Zanim będziesz kontynuować, skróć następne żądanie do 8 000 znaków.",
      },
    },
    archived: {
      title: "Amble historia",
      open: "Otwórz {{title}}",
      hint: "Czaty, które zarchiwizowałeś. Otwarcie jednego pokazuje, jak było; nic nie jest wysyłane.",
      loading: "Ładowanie zarchiwizowanych czatów…",
      failed: "Nie można wczytać zarchiwizowanych czatów.",
      empty: "Brak zarchiwizowanych czatów.",
      noMatches: "Żadne zarchiwizowane czaty nie pasują.",
    },
    hidden: {
      title: "Ukryci agenci",
      hint: "Agenci ukryci na liście obszarów roboczych. Otwarcie jednego pokazuje, jak było; nic nie jest wysyłane.",
      loading: "Ładowanie ukrytych agentów…",
      failed: "Nie można załadować ukrytych agentów.",
      empty: "Żadnych ukrytych agentów.",
      noMatches: "Żaden ukryty agent nie pasuje.",
    },
    historyFilters: {
      archived: "Zarchiwizowane czaty",
    },
    addAll: {
      action: "Dodaj wszystkie {{provider}} czaty",
      hint: "Dodaje każdy zapisany czat {{provider}} na tym komputerze wraz z folderem projektu. Nic nie jest wysyłane.",
      added_one: "{{count}} rozmowa dodana do Amble.",
      added_other: "{{count}} rozmowy dodane do Amble.",
      failed_one: "Nie można dodać {{count}} rozmowy.",
      failed_other: "Nie można dodać {{count}} rozmów.",
      stop: "Zatrzymaj import",
      resume: "Ponów próbę importu",
      states: {
        discovering: "Znajduję zapisane rozmowy…",
        adding: "Dodawanie rozmów…",
        complete: "Dodano dostępną historię",
        stopped: "Import zatrzymany",
        failed: "Niektóre historie wymagają jeszcze uwagi",
      },
      errors: {
        unsupported:
          "Ta aplikacja nie obsługuje wyszukiwania zapisanej historii na tym komputerze. Istniejące Amble rozmowy pozostają dostępne w Amble historii.",
        discovery:
          "Historii nie można było odczytać. Sprawdź połączenie tego komputera i konfigurację aplikacji, a następnie spróbuj ponownie.",
        import:
          "Nie udało się dodać niektórych rozmów. Twoje pomyślne importy zostaną zapisane; spróbuj ponownie kontynuować to, co pozostało.",
        incomplete:
          "Gospodarz zwrócił rozmowy, które zostały już przetworzone. Funkcja Discovery nie mogła potwierdzić ukończenia. Odśwież połączenie hosta i spróbuj ponownie.",
      },
    },
    webApps: {
      chatgptUnavailable:
        "Zalogowanie się do ChatGPT nie daje Amble dostępu do historii i projektów czatów w Internecie lub aplikacji. Codex sesje na tym komputerze można dodać, wybierając Codex.",
      claudeUnavailable:
        "Amble nie może automatycznie czytać Claude czatów i projektów w Internecie lub aplikacji za pośrednictwem obsługiwanego połączenia z historią osobistą. Claude Sesje kodu na tym komputerze można dodać, wybierając Claude Kod.",
    },
    bulk: {
      done: "Gotowe",
      selected_one: "Wybrano {{count}}.",
      selected_other: "Wybrano {{count}}.",
      selectAllShown: "Wybierz wszystkie pokazane",
      clear: "Wyraźny",
      import_one: "Importuj sesję {{count}}.",
      import_other: "Importuj {{count}} sesje",
      importing: "Importowanie {{completed}} z {{total}}...",
      stop: "Zatrzymaj",
      retryFailed_one: "Ponowna próba {{count}} nie powiodła się",
      retryFailed_other: "Ponowna próba {{count}} nie powiodła się",
      finished: "Zaimportowano {{imported}} z {{total}}",
      failed_one: "{{count}} nie powiodło się",
      failed_other: "{{count}} nie powiodło się",
      stopped: "Zatrzymano",
    },
    continuationHint:
      "Wybierz sesję zapisaną na tym komputerze. Continuing korzysta z oryginalnego oprogramowania agenta i dostępnego konta.",
    fromLink: "Z linku",
    recoveryHint:
      "Zaimportuj ponownie zarchiwizowaną sesję, aby przywrócić jej rozmowę.",
  },
  workspace: {
    route: {
      loading: "Ładowanie obszaru roboczego",
      connecting: "Złączony",
      hostOffline: "{{hostName}} jest offline",
      cannotReachHost: "Nie można osiągnąć {{hostName}}",
      hostStatus: "Stan hosta: {{status}}",
      needsHostUpgrade: "Zaktualizuj hosta, aby przywrócić ten obszar roboczy",
      manageHost: "Zarządzaj hostem",
      recovery: {
        archivedTitle: "Obszar roboczy zarchiwizowany",
        restoreDescription:
          "Przywróć {{workspaceName}}, aby powrócić do swoich agentów. Jego drzewo robocze będzie korzystać z gałęzi {{branch}}.",
        restoreWithoutBranchDescription:
          "Przywróć {{workspaceName}}, aby powrócić do swoich agentów.",
        unarchiveDescription:
          "{{workspaceName}} jest archiwizowane. Cofnij archiwizację, aby otworzyć ją ponownie.",
        restoreAction: "Przywrócić",
        unarchiveAction: "Cofnij archiwizację",
        restoringTitle: "Przywracanie obszaru roboczego",
        restoringAction: "Przywracam...",
        unavailableTitle: "Obszar roboczy niedostępny",
        checkFailedTitle: "Nie udało się sprawdzić obszaru roboczego",
      },
    },
    hoverCard: {
      scriptsAccessibility: "Skrypty obszaru roboczego",
      copyPath: "Kopiuj ścieżkę",
      copyBranchName: "Skopiuj nazwę oddziału",
      copied: "Skopiowano",
    },
    linkActions: {
      openInPaseo: "Otwórz w Amble",
      openInDefaultBrowser: "Otwórz w domyślnej przeglądarce",
      copyLink: "Kopiuj link",
      linkCopiedLabel: "Połączyć",
    },
    fileActions: {
      revealInFiles: "Pokaż w plikach",
      openInDefaultApp: "Otwórz w domyślnej aplikacji",
      pathCopiedLabel: "Ścieżka",
      relativePathCopiedLabel: "Ścieżka względna",
      openInDefaultAppFailed: "Nie można otworzyć pliku w aplikacji domyślnej",
      outsideWorkspace: "Ten plik znajduje się poza obszarem roboczym",
      notFoundInFiles: "Nie znaleziono pliku w Plikach",
      openFile: "Otwórz plik",
      openIn: "Otwórz w {{target}}",
      openToSide: "Otwórz na bok",
      copyPath: "Kopiuj ścieżkę",
      copyRelativePath: "Skopiuj ścieżkę względną",
      revealIn: "Odkryj w {{target}}",
      download: "Pobierać",
      addToChat: "Dodaj do czatu",
      moreActions: "Więcej akcji",
      newFile: "Nowy plik",
      newFolder: "Nowy folder",
      collapseFolder: "Zwiń folder",
      rename: "Zmień nazwę",
      duplicate: "Duplikuj",
      revert: "Odrzuć zmiany",
      delete: "Usuń",
      confirmDelete: {
        fileTitle: "Usunąć plik?",
        folderTitle: "Usunąć folder?",
        message: "„{{name}}” zostanie trwale usunięte.",
        confirm: "Usuń",
        cancel: "Anuluj",
      },
      confirmRevert: {
        title: "Odrzucić zmiany?",
        message: "Zmiany w „{{name}}” zostaną trwale odrzucone.",
        confirm: "Odrzuć",
        cancel: "Anuluj",
        failed: "Nie udało się odrzucić zmian",
      },
      openWithDefault: "Otwórz za pomocą domyślnej aplikacji",
    },
    fileExplorer: {
      selection: {
        select: "Wybierz pliki",
        open: "Otwórz wybrane ({{count}})",
        cancel: "Anuluj",
        hint: "Wybierz pliki, które chcesz otworzyć razem.",
      },
      search: {
        modes: {
          files: "Pliki",
          text: "Wyszukaj tekst",
        },
        placeholders: {
          all: "Szukaj",
          files: "Znajdź plik…",
          text: "Znajdź tekst w plikach…",
        },
        accessibility: {
          searchAll: "Wyszukaj nazwy plików i zapisaną zawartość",
          matchCase: "Sprawa dopasowania",
          matchWholeWord: "Dopasuj całe słowo",
          regex: "Użyj wyrażenia regularnego",
          searchFilenames: "Wyszukaj nazwy plików",
          searchText: "Wyszukaj tekst w plikach",
          clearQuery: "Wyczyść wyszukiwanie",
          clearScope: "Wyczyść zakres wyszukiwania",
        },
        scope: {
          label: "Wyszukiwanie zakresu do pliku lub folderu",
          wholeWorkspace: "Cały obszar roboczy",
          chip: "Zakres: {{path}}",
        },
        states: {
          namesUnavailable:
            "Wyszukiwanie według nazw plików jest niedostępne. Wyszukiwanie treści zakończone.",
          contentsUnavailable:
            "Wyszukiwanie treści jest niedostępne. Wyszukiwanie według nazwy pliku zostało zakończone.",
          searching: "Badawczy...",
          empty: "Brak wyników",
          hostUpdate: "Zaktualizuj hosta, aby wyszukiwał pliki",
          error: "Wyszukiwanie niedostępne. Odśwież i spróbuj ponownie.",
        },
        status: {
          results: "{{count}} wyników",
          truncated: "osiągnięty limit; zawęź wyszukiwanie",
          skipped: "{{count}} wpisy pominięte podczas wyszukiwania",
        },
      },
      filter: {
        placeholder: "Wyszukaj pliki",
        clear: "Wyczyść wyszukiwanie",
        loading: "Wyszukiwanie plików...",
        empty: "Brak pasujących plików",
      },
      sort: {
        name: "Nazwa",
        modified: "Zmodyfikowany",
        size: "Rozmiar",
      },
      context: {
        size: "Rozmiar",
        modified: "Zmodyfikowany",
      },
      actions: {
        back: "Wstecz",
        retry: "Spróbuj ponownie",
        refresh: "Odśwież pliki",
        refreshing: "Odświeżanie plików",
        hideHiddenFiles: "Ukryj ukryte pliki",
        showHiddenFiles: "Pokaż ukryte pliki",
      },
      empty: {
        noFiles: "Brak plików",
        noVisibleFiles: "Brak widocznych plików",
      },
      states: {
        unavailable: "Obszar roboczy jest niedostępny",
        loading: "Ładowanie plików...",
      },
      errors: {
        failedToListDirectory: "Nie udało się wyświetlić katalogu",
        createFailed: "Nie udało się utworzyć wpisu",
        renameFailed: "Nie udało się zmienić nazwy wpisu",
        duplicateFailed: "Nie udało się zduplikować wpisu",
        revealFailed: "Nie udało się ujawnić wpisu",
        deleteFailed: "Nie udało się usunąć wpisu",
      },
      draft: {
        filePlaceholder: "Nazwa pliku",
        folderPlaceholder: "Nazwa folderu",
      },
    },
    setup: {
      updateHost:
        "Zaktualizuj hosta, aby wyświetlić szczegóły konfiguracji obszaru roboczego",
      descriptor: {
        label: "Konfiguracja",
        completed: "Konfiguracja zakończona",
        failed: "Konfiguracja nie powiodła się",
        workspace: "Konfiguracja obszaru roboczego",
        blocked: "Konfiguracja zablokowana",
      },
      status: {
        running: "W toku",
        completed: "Ukończone",
        failed: "nie powiodło się",
        waiting: "Oczekiwanie na dane wyjściowe konfiguracji",
        blocked: "Zablokowany",
      },
      waiting: "Konfiguruję obszar roboczy...",
      blocked: {
        title: "Instalator nie został uruchomiony",
        description:
          "To PR pochodzi z {{repository}}, innego repozytorium. Jego konfiguracja i skrypty mogą uruchamiać kod, którego nie sprawdziłeś.",
        run: "Uruchom instalację",
        runFailed: "Nie udało się uruchomić konfiguracji obszaru roboczego",
      },
      empty: {
        noCommands:
          "Żadne polecenia instalacyjne nie zostały uruchomione dla tego obszaru roboczego.",
      },
      accessibility: {
        noCommands:
          "Żadne polecenia instalacyjne nie zostały uruchomione dla tego obszaru roboczego",
        log: "Dziennik konfiguracji obszaru roboczego",
      },
      log: {
        noOutput: "Brak wyjścia",
      },
    },
    browser: {
      unavailable: {
        title: "Przeglądarka działa tylko na komputerze",
        subtitle:
          "Otwórz ten obszar roboczy w Electronie, aby skorzystać z wbudowanej przeglądarki.",
      },
      session: "Sesja przeglądarki {{browserId}}",
      profiles: {
        default: "domyślny",
        label: "Profil przeglądarki: {{profile}}",
        newProfile: "Nowy profil",
        createProfile: "Utwórz profil",
        namePlaceholder: "Nazwa profilu",
        creating: "Tworzenie...",
        create: "Utwórz",
        duplicateName: "Profil o tej nazwie już istnieje",
        reservedName: "Ta nazwa jest zastrzeżona",
        invalidName: "Użyj maksymalnie 80 znaków",
        notFound: "Nie znaleziono profilu",
        saveFailed: "Nie można zapisać profilu",
        attachFailed: "Nie można otworzyć profilu przeglądarki",
      },
      controls: {
        back: "Wstecz",
        forward: "Do przodu",
        stopLoading: "Zatrzymaj ładowanie",
        refresh: "Odśwież",
        browserUrl: "Przeglądarka URL",
        enterUrl: "Wprowadź URL",
        openDevTools: "Otwórz narzędzia programistyczne przeglądarki",
        cancelSelector: "Anuluj wybór elementu",
        annotateElement: "Opisz element",
        screenshotElement: "Element zrzutu ekranu",
        screenshotCopied: "Skopiowano zrzut ekranu do schowka",
        elementCopied: "Skopiowano element do schowka",
        screenshotFailed: "Nie udało się skopiować zrzutu ekranu",
        selectorLoading: "Poczekaj, aż strona się zakończy",
        selectorFailed: "Nie można uruchomić selektora elementów",
        visualControls: "Kontrole wizualne",
        visualControlsSurface: "Podgląd przeglądarki",
        visualControlsCopied: "Skopiowano zestaw zmian wizualnych",
        visualControlsElementUnavailable:
          "Podgląd na żywo nie może dotrzeć do wybranego elementu w tym miejscu; zbiór zmian pozostaje przeznaczony wyłącznie do eksportu.",
      },
      annotate: {
        title: "Opisz element",
        placeholder: "Wiadomość do agenta w sprawie tego elementu…",
        submit: "Załącz",
        cancel: "Anuluj",
      },
      devices: {
        label: "Rozmiar urządzenia",
        responsive: "Czuły",
      },
      errors: {
        failedToLoad: "Nie udało się załadować strony",
        invalidUrl: "Nieprawidłowa przeglądarka URL",
        unsupportedProtocol:
          "Zablokowana nieobsługiwana przeglądarka URL: {{protocol}}",
      },
      routing: {
        tooltipHost:
          "Przeglądanie {{hostName}}. Kliknij, aby przeglądać lokalnie.",
        tooltipLocal:
          "Przeglądanie lokalne. Kliknij, aby przeglądać {{hostName}}.",
        switchToLocal: "Zmień routing przeglądarki z {{hostName}} na lokalny",
        switchToHost:
          "Przełącz routing przeglądarki z lokalnego na {{hostName}}",
      },
      proxy: {
        connecting: "Łączę z {{hostName}}...",
        reconnecting: "Ponowne łączenie z {{hostName}}...",
        updateTitle: "Zaktualizuj {{hostName}}, aby przeglądać tego hosta",
        updateDescription: "Ten host nie obsługuje jeszcze proxy przeglądarki.",
        offlineTitle: "{{hostName}} jest offline",
        offlineDescription:
          "Poczekaj, aż host ponownie się połączy lub przeglądaj lokalnie.",
        errorTitle: "Nie można połączyć się z serwerem proxy przeglądarki",
        browseLocally: "Przeglądaj lokalnie",
      },
    },
    terminal: {
      hostDisconnected: "Host nie jest podłączony",
      updateHost:
        "Zaktualizuj hosta, aby korzystał z natywnego modułu renderowania terminala.",
      restoreRequiresUpdate: "Zaktualizuj hosta, aby wyświetlić terminale.",
      unableToSubscribe: "Nie można zasubskrybować terminala",
      fileUploaded: "Plik przesłany",
      pasteFileFailed: "Nie udało się wkleić pliku: {{reason}}",
      uploadingFile: "Przesyłanie pliku…",
      connected: "Połączono",
      connecting: "Złączony...",
      connectionError: "Błąd połączenia",
    },
    sheet: {
      openAsTab: "Otwórz jako kartę",
    },
    tabs: {
      loading: "Załadunek...",
      modified: "Niezapisane zmiany",
      loadingAgentTitle: "Ładowanie tytułu agenta",
      fallback: {
        newAgent: "Nowy agent",
        setup: "Konfiguracja",
        workspaceSetup: "Konfiguracja obszaru roboczego",
        terminal: "Terminal",
        browser: "Przeglądarka",
        agent: "Agent",
        workspace: "Obszar roboczy",
        tasks: "Zadania",
        remoteDesktop: "Pulpit zdalny",
        preview: "Zapowiedź",
        localApps: "Pulpit zdalny",
      },
      switcher: {
        trigger: "Przełącz karty ({{count}} otwarte)",
        title: "Zakładki obszaru roboczego",
        searchPlaceholder: "Zakładki wyszukiwania",
      },
      menu: {
        openFor: "Otwórz menu dla {{label}}",
        copyResumeCommand: "Skopiuj polecenie wznowienia",
        copyAgentId: "Skopiuj identyfikator agenta",
        copyTerminalId: "Skopiuj identyfikator terminala",
        copyFilePath: "Skopiuj ścieżkę pliku",
        rename: "Zmień nazwę",
        closeAbove: "Zamknij karty powyżej",
        closeBelow: "Zamknij karty poniżej",
        closeLeft: "Blisko lewej",
        closeRight: "Blisko prawej",
        closeOthers: "Zamknij inne karty",
        moveToMain: "Przejdź do panelu głównego",
        reloadAgent: "Załaduj ponownie agenta",
        reloadAgentTooltip:
          "Załaduj ponownie agenta, aby zaktualizować umiejętności, MCP lub status logowania.",
        close: "Zamknij",
        renameTerminal: "Zmień nazwę terminala",
        renameAgent: "Zmień nazwę agenta",
        archiveAgent: "Agent archiwalny",
        closeFinishedAgents: "Archiwizuj gotowych agentów",
        reattachPanels: "Podłącz ponownie",
        moveToNewWindow: "Przejdź do nowego okna",
        muteTab: "Karta Wycisz",
        unmuteTab: "Wyłącz wyciszenie karty",
        stopTerminal: "Zatrzymaj i zamknij terminal",
      },
      actions: {
        newTab: "Nowa zakładka",
        newAgent: "Nowy agent",
        newTerminal: "Nowy terminal",
        preparingTerminal: "Przygotowanie zakładki terminala",
        preparingTerminalTooltip: "Przygotowanie terminala...",
        newBrowser: "Nowa przeglądarka",
        maximizePane: "Maksymalizuj okienko",
        restorePane: "Przywróć okienko",
        closePane: "Zamknij okienko",
        exitFocusMode: "Wyjdź z trybu ostrości",
        splitRight: "Podziel okienko po prawej stronie",
        splitDown: "Podziel okienko w dół",
        changes: "Zmiany",
        files: "Pliki",
        pullRequest: "Pociągnij żądanie",
        terminalProfilesMenu: "Profile terminali",
        editTerminalProfiles: "Edytuj profile",
        preview: "Zapowiedź",
      },
      explorerSidebar: {
        open: "Otwórz pasek boczny Eksploratora",
        close: "Zamknij pasek boczny Eksploratora",
        toggle: "Przełącz pasek boczny Eksploratora",
        changes: "Zmiany",
        files: "Pliki",
        agents: "Agenci",
        moveLeft: "Przesuń Eksploratora w lewo",
        moveRight: "Przesuń Eksploratora w prawo",
        automaticPlacement: "Użyj automatycznego umieszczania",
      },
      toasts: {
        copyFailed: "Kopiowanie nie powiodło się",
        agentIdCopiedLabel: "Identyfikator agenta",
        terminalIdCopiedLabel: "Identyfikator terminala",
        resumeCommandCopiedLabel: "polecenie wznowienia",
        resumeIdUnavailable: "Identyfikator CV jest niedostępny",
        resumeCommandUnavailable: "Polecenie wznowienia jest niedostępne",
        reloadingAgent: "Ponowne ładowanie agenta...",
        reloadedAgent: "Przeładowany agent",
        reloadedAgentHistoryDiverged:
          "Załadowano ponownie agenta, ale historia dostawcy nie pasuje do tego czatu, więc nie została zsynchronizowana",
        failedToReloadAgent: "Nie udało się przeładować agenta",
        failedToCloseAgent: "Nie udało się zamknąć agenta",
        failedToReattach:
          "Nie można ponownie przymocować paneli. Pozostaw oryginalne okno otwarte i spróbuj ponownie.",
        cannotReattach:
          "Zapisz wszystkie niezapisane panele i zamknij natywne podglądy przed ponownym podłączeniem.",
        failedToMove:
          "Nie można przenieść karty. Pozostaje w oryginalnym oknie.",
      },
      confirmations: {
        close: "Zamknij",
        cancel: "Anuluj",
        archive: "Archiwizuj",
        unsavedTitle: "Niezapisane zmiany",
        unsavedMessage:
          "Na tej karcie znajdują się zmiany, które nie zostały zapisane. Zamknięcie spowoduje odrzucenie wersji roboczej.",
        closeWithoutSaving: "Zamknij bez zapisywania",
        closePaneTitle: "Zamknąć okienko?",
        bulkUnsaved:
          "{{count}} karty zawierają niezapisane zmiany. Zamknięcie spowoduje odrzucenie tych wersji roboczych.",
        closeTerminalTitle: "Zamknąć terminal?",
        closeTerminalMessage:
          "Każdy proces uruchomiony w tym terminalu zostanie natychmiast zatrzymany.",
        archiveRunningAgentTitle: "Zarchiwizować działającego agenta?",
        archiveRunningAgentMessage:
          "Ten agent nadal działa. Archiwizacja spowoduje zatrzymanie agenta i zamknięcie zakładki.",
        closeTabsLeftTitle: "Zamknąć karty po lewej stronie?",
        closeTabsRightTitle: "Zamknąć karty po prawej stronie?",
        closeOtherTabsTitle: "Zamknąć inne karty?",
        bulk: {
          all: "Spowoduje to zarchiwizowanie {{agents}} agentów, zamknięcie {{terminals}} terminali i zamknięcie {{tabs}} kart. Każdy proces działający w zamkniętym terminalu zostanie natychmiast zatrzymany.",
          agentsAndTerminals:
            "Spowoduje to zarchiwizowanie {{agents}} agentów i zamknięcie {{terminals}} terminali. Każdy proces działający w zamkniętym terminalu zostanie natychmiast zatrzymany.",
          terminalsAndTabs:
            "Spowoduje to zamknięcie {{terminals}} terminali i {{tabs}} zakładek. Każdy proces działający w zamkniętym terminalu zostanie natychmiast zatrzymany.",
          agentsAndTabs:
            "Spowoduje to zarchiwizowanie {{agents}} agentów i zamknięcie {{tabs}} kart.",
          terminals:
            "Spowoduje to zamknięcie {{terminals}} terminali. Każdy proces działający w zamkniętym terminalu zostanie natychmiast zatrzymany.",
          tabs: "Spowoduje to zamknięcie {{tabs}} kart.",
          agents: "Spowoduje to zarchiwizowanie {{agents}} agentów.",
        },
        stopTerminalConfirm: "Zatrzymaj się i zamknij",
        closeFinishedAgentsTitle: "Zarchiwizować gotowych agentów?",
      },
    },
    header: {
      actions: {
        workspaceActions: "Działania w obszarze roboczym",
        workspaceActionsUnhealthy:
          "Akcje obszaru roboczego, usługa jest w złej kondycji",
        newAgent: "Nowy agent",
        newTerminal: "Nowy terminal",
        newBrowser: "Nowa karta przeglądarki",
        importSession: "Importuj sesję",
        copyPath: "Skopiuj ścieżkę obszaru roboczego",
        copyBranchName: "Skopiuj nazwę oddziału",
        showSetup: "Pokaż konfigurację",
        publish: "Publikować",
        shareApp: "Udostępnij aplikację",
        dependencyAlerts: "Alerty zależności",
        changes: "Zmiany",
        openInEditor: "Otwórz w edytorze",
        publishDeploy: "Publikuj i wdrażaj",
        deploy: "Wdrożyć",
      },
      toasts: {
        workspacePathUnavailable:
          "Ścieżka obszaru roboczego nie jest jeszcze dostępna",
        branchNameUnavailable: "Nazwa oddziału nie jest dostępna",
        terminalQueued:
          "Przygotowanie przestrzeni roboczej, otwarcie terminala, gdy będzie gotowy...",
        workspacePathCopiedLabel: "Ścieżka obszaru roboczego",
        branchNameCopiedLabel: "Nazwa oddziału",
      },
    },
    scripts: {
      title: "Skrypty",
      actions: {
        copyUrl: "Skopiuj URL",
        openService: "Zobacz usługę",
        restart: "Uruchom ponownie",
        run: "Uruchom",
        stop: "Zatrzymaj",
        view: "Zobacz w terminalu",
      },
      accessibility: {
        trigger: "Skrypty obszaru roboczego",
        openService: "Wyświetl usługę {{scriptName}}.",
        viewTerminal: "Wyświetl terminal {{scriptName}}.",
        runScript: "Uruchom skrypt {{scriptName}}.",
        stopScript: "Zatrzymaj {{scriptName}}",
        restartScript: "Uruchom ponownie {{scriptName}}",
        copyUrl: "Kopiuj {{scriptName}} URL",
        openTunnelUrl: "Otwórz {{scriptName}} tunel URL",
        copyTunnelUrl: "Skopiuj {{scriptName}} tunel URL",
        stopTunnel: "Zatrzymaj {{scriptName}} tunel",
        tunnel: "{{scriptName}} tunel",
        script: "{{scriptName}} skrypt",
      },
      tunnel: {
        title: "Tunel",
        connecting: "Złączony...",
        reconnecting: "Ponowne łączenie...",
        ephemeralNote: "Tymczasowe URL",
        openUrl: "Otwarty tunel URL",
        copyUrl: "Skopiuj tunel URL",
        stop: "Zatrzymaj tunel",
        loadingProviders: "Sprawdzam dostawców tuneli...",
        noProviders: "Brak dostępnych dostawców tuneli.",
        providersLoadFailed: "Nie udało się załadować dostawców tuneli.",
        retry: "Spróbuj ponownie",
        openFailed: "Nie udało się otworzyć tunelu dla {{scriptName}}",
        stopFailed: "Nie udało się zatrzymać tunelu dla {{scriptName}}",
        errorFallback: "Tunel nie powiódł się.",
        unavailable: "Niedostępne",
      },
      states: {
        exitCode: "wyjdź {{code}}",
        startFailed: "Nie udało się uruchomić {{scriptName}}",
        stopFailed: "Nie udało się zatrzymać {{scriptName}}",
        running: "W toku",
        runningCount: "{{count}} działa",
      },
    },
    tree: {
      showFolderTree: "Pokaż drzewo folderów",
      hideFolderTree: "Ukryj drzewo folderów",
    },
    git: {
      actions: {
        moreOptions: "Więcej opcji",
        moreActions: "Więcej akcji",
        commit: {
          label: "Popełniać",
          pending: "Zobowiązanie się...",
          success: "Zaangażowany",
          tooltip: "Etapy wszystkich zmian",
        },
        pull: {
          label: "Ciągnąć",
          pending: "Ciągnięcie...",
          success: "Pociągnięty",
        },
        push: {
          label: "Naciskać",
          pending: "Popychanie...",
          success: "Pchnięty",
        },
        pullAndPush: {
          label: "Pociągnij i pchnij",
          pending: "Ciągnięcie i pchanie...",
          success: "Ciągnął i pchał",
        },
        viewPr: "Zobacz PR",
        viewPr_mr: "Zobacz MR",
        createPr: {
          label: "Utwórz PR",
          pending: "Tworzenie PR...",
          success: "PR Utworzono",
          label_mr: "Utwórz MR",
          pending_mr: "Tworzenie MR...",
          success_mr: "MR Utworzono",
        },
        mergeBranch: {
          label: "Połącz lokalnie",
          pending: "Łączenie...",
          success: "Połączone",
        },
        mergeFromBase: {
          label: "Aktualizacja z {{baseRef}}",
          pending: "Aktualizowanie...",
          success: "Zaktualizowano",
        },
        archive: {
          label: "Archiwizuj obszar roboczy",
          pending: "Archiwizacja...",
          success: "Zarchiwizowane",
        },
        mergePr: {
          squash: "Scal PR (squash)",
          merge: "Scal PR (scal)",
          rebase: "Scal PR (przebazuj)",
          pending: "Łączenie PR...",
          success: "PR połączyły się",
          squash_mr: "Połącz MR (squash)",
          merge_mr: "Scal MR (scal)",
          rebase_mr: "Scal MR (przebazuj)",
          pending_mr: "Łączenie MR...",
          success_mr: "MR połączyły się",
        },
        autoMerge: {
          enableSquash: "Automatyczne scalanie (squash)",
          enableMerge: "Automatyczne scalanie (scalanie)",
          enableRebase: "Automatyczne scalanie (rebase)",
          enabled: "Automatyczne scalanie włączone",
          enabling: "Włączanie automatycznego scalania...",
          disabling: "Wyłączanie automatycznego scalania...",
          disabled: "Automatyczne scalanie wyłączone",
        },
        unavailable: {
          viewPrNoForge:
            "Widok {{noun}} nie jest teraz dostępny, ponieważ {{brand}} nie jest podłączony",
          pullNoRemote:
            "Funkcja Pull nie jest tutaj dostępna, ponieważ ta gałąź nie jest jeszcze połączona z pilotem",
          pullDirty:
            "Funkcja ściągania nie jest dostępna, jeśli masz zmiany lokalne, więc najpierw je zatwierdź lub ukryj",
          pullUpToDate:
            "Funkcja Pull jest niedostępna, ponieważ ta gałąź jest już aktualna",
          pushNoRemote:
            "Funkcja Push nie jest tutaj dostępna, ponieważ ta gałąź nie jest jeszcze połączona z pilotem",
          pushBehind:
            "Funkcja Push nie jest jeszcze dostępna, ponieważ najpierw należy wprowadzić nowsze zmiany",
          pushNothing:
            "Funkcja Push jest niedostępna, ponieważ nie ma nic nowego do wysłania",
          pushUpstreamGone:
            "Push nie jest dostępny, ponieważ gałąź, którą śledzi, już nie istnieje",
          pullAndPushNoRemote:
            "Opcja „Pull” i „Push” nie jest tutaj dostępna, ponieważ ta gałąź nie jest jeszcze połączona z pilotem",
          pullAndPushDirty:
            "Opcja „Pull” i „Push” nie jest dostępna, jeśli masz zmiany lokalne, więc najpierw je zatwierdź lub ukryj",
          pullAndPushNoIncoming:
            "Opcja „Pull” i „Push” jest niedostępna, ponieważ nie ma żadnych przychodzących zmian, które można by najpierw wyciągnąć",
          pullAndPushInSync:
            "Opcja „Pull” i „Push” jest niedostępna, ponieważ ta gałąź jest już zsynchronizowana",
          pullAndPushNothingToPush:
            "Opcja „Pull” i „Push” jest niedostępna, ponieważ po przeciągnięciu nie ma już nic nowego do wysłania",
          createPrNoForge:
            "Utwórz {{noun}} nie jest teraz dostępny, ponieważ {{brand}} nie jest podłączony",
          createPrNoCommits:
            "Opcja Create PR nie jest dostępna, ponieważ w tej gałęzi nie ma jeszcze żadnych nowych zatwierdzeń",
          mergeNoBase:
            "Scalanie nie jest dostępne, ponieważ nie mogliśmy określić gałęzi podstawowej",
          mergeDirty:
            "Scalanie nie jest dostępne, jeśli masz zmiany lokalne, więc najpierw je zatwierdź lub ukryj",
          mergeNothing:
            "Scalanie nie jest dostępne, ponieważ w tej gałęzi nie ma jeszcze niczego nowego do połączenia",
          updateNoBase:
            "Aktualizacja nie jest dostępna, ponieważ nie mogliśmy określić gałęzi podstawowej",
          updateDirty:
            "Aktualizacja nie jest dostępna, jeśli masz zmiany lokalne, więc najpierw je zatwierdź lub ukryj",
          updateCurrent:
            "Aktualizacja nie jest dostępna, ponieważ ta gałąź jest już aktualna z {{baseRef}}",
          mergePrNoGithub:
            "Scalanie PR nie jest teraz dostępne, ponieważ GitHub nie jest połączone",
          archiveNotWorktree:
            "Archiwum nie jest tutaj dostępne, ponieważ ten obszar roboczy nie został utworzony jako drzewo robocze Amble.",
          mergePrNoForge:
            "Scalanie {{noun}} nie jest teraz dostępne, ponieważ {{brand}} nie jest połączone",
          mergePrMissing:
            "Scalanie PR nie jest dostępne, ponieważ nie ma jeszcze żądania ściągnięcia",
          mergePrDraft:
            "Scalanie PR nie jest dostępne, ponieważ żądanie ściągnięcia jest nadal wersją roboczą",
          mergePrMerged:
            "Scal PR nie jest dostępny, ponieważ żądanie ściągnięcia zostało już scalone",
          mergePrClosed:
            "Scalanie PR jest niedostępne, ponieważ żądanie ściągnięcia jest zamknięte",
          mergePrConflicts:
            "Scalanie PR jest niedostępne, ponieważ w żądaniu ściągnięcia występują konflikty",
          mergePrQueue:
            "Scalanie PR nie jest tutaj dostępne, ponieważ to repozytorium korzysta z kolejki scalającej",
          mergePrNotReady:
            "Scalanie {{noun}} nie jest dostępne, dopóki {{brand}} nie zgłosi, że {{noun}} jest gotowy do połączenia",
          autoMergeCannotDisable:
            "Automatyczne scalanie jest włączone, ale to konto nie może go wyłączyć",
        },
        toasts: {
          failedCommit: "Nie udało się zatwierdzić",
          failedPull: "Nie udało się wyciągnąć",
          failedPush: "Nie udało się pchnąć",
          failedPullAndPush: "Nie udało się ciągnąć i pchać",
          failedCreatePr: "Nie udało się utworzyć PR",
          failedMergePr: "Nie udało się połączyć PR",
          failedEnableAutoMerge:
            "Nie udało się włączyć automatycznego scalania",
          failedDisableAutoMerge:
            "Nie udało się wyłączyć automatycznego scalania",
          baseRefUnavailable: "Bazowy numer referencyjny niedostępny",
          failedMerge: "Nie udało się połączyć",
          failedMergeFromBase: "Nie udało się połączyć z bazą",
        },
        archiveWarning: {
          title: "Archiwizować „{{workspaceName}}”?",
          bulkTitle: "Zarchiwizować {{count}} obszary robocze?",
          bulkWorkspaceReason: "{{workspaceName}}: {{reason}}",
          confirm: "Archiwizuj",
          cancel: "Anuluj",
          uncommittedChanges: "Niezatwierdzone zmiany",
          uncommittedChangesWithDiff: "Niezatwierdzone zmiany ({{diffStat}})",
          addedLine: "{{count}} dodano linię",
          addedLines: "{{count}} dodano linie",
          deletedLine: "{{count}} usunięto linię",
          deletedLines: "{{count}} usunięte linie",
          unpushedCommit: "{{count}} cofnięto zatwierdzenie",
          unpushedCommits: "{{count}} niewypchnięte zatwierdzenia",
          message:
            "Spowoduje to zarchiwizowanie całego czatu i wszystkich innych czatów w tym obszarze roboczym. Uruchomione agenty i terminale zostaną zatrzymane.",
        },
      },
      diff: {
        baseBranch: {
          title: "Zmień bazę",
        },
        openChangesTab: "Otwórz kartę Zmiany",
        openDiffTab: "Otwórz zakładkę Porównaj",
        closeChangesTab: "Zamknij kartę Zmiany",
        jumpToFile: {
          title: "Przejdź do pliku",
        },
        binaryFile: "Plik binarny",
        tooLarge: "Różnica jest zbyt duża, aby ją wyświetlić",
        previewTooLargeTitle:
          "Ta różnica jest zbyt duża, aby wyświetlić podgląd",
        previewTooLargeDescription: "Zawęź porównanie, aby wyświetlić je tutaj",
        unified: "Ujednolicona różnica",
        split: "Różnica między sobą",
        switchToUnified: "Przełącz na ujednoliconą różnicę",
        switchToSplit: "Przełącz na różnicę side-by-side",
        options: "Opcje różnicowe",
        inlineDiff: "Wbudowana różnica",
        hideWhitespace: "Ukryj białe znaki",
        showWhitespace: "Pokaż spacje",
        scrollLongLines: "Przewiń długie linie",
        wrapLongLines: "Owiń długie linie",
        collapseAllFolders: "Zwiń wszystkie foldery",
        expandAllFolders: "Rozwiń wszystkie foldery",
        collapseAllFiles: "Zwiń wszystkie pliki",
        expandAllFiles: "Rozwiń wszystkie pliki",
        refreshing: "Orzeźwiający",
        refresh: "Odśwież",
        refreshState: "Odśwież git i stan {{brand}}.",
        failedRefresh: "Nie udało się odświeżyć stanu git.",
        seeUncommittedChanges: "Zobacz niezatwierdzone zmiany",
        seeCommittedChanges: "Zobacz zatwierdzone zmiany",
        checkingRepository: "Sprawdzam repozytorium...",
        notRepository: "To nie jest repozytorium git",
        diffMode: "Tryb różnicowy",
        all: "Wszystkie zmiany",
        uncommitted: "Bezstronny",
        committed: "Zaangażowany",
        branchUnknown: "Nieznane",
        base: "opierać",
        newFile: "Nowe",
        deletedFile: "Usunięto",
        modifiedFile: "Zmodyfikowany",
        commits: {
          title: "Zatwierdza",
          countLabel: "{{count}} zatwierdzenie obszaru roboczego",
          noneAhead:
            "Nie zatwierdzono jeszcze żadnych zatwierdzeń przed {{baseRef}}.",
          fileDiffEmpty: "Brak zmian do wyświetlenia",
          fileDiffError: "Nie udało się załadować pliku różnicowego",
          loading: "Ładowanie zatwierdzeń…",
          loadError: "Nie udało się wczytać zatwierdzeń",
          empty: "Nie ma jeszcze żadnych zatwierdzeń",
        },
      },
      openInEditor: {
        open: "Otwórz",
        chooseEditor: "Wybierz redaktora",
        openIn: "Otwórz obszar roboczy w {{target}}",
        openFileIn: "Otwórz {{fileName}} w {{target}}",
        failedOpen: "Nie udało się otworzyć obszaru roboczego",
      },
      pr: {
        actions: {
          viewPullRequest: "Pogląd",
          openOn: "Otwórz w dniu {{brand}}",
          addToChat: "Dodaj do czatu",
          addAllToChat: "Dodaj wszystkich do czatu",
          addingToChat: "Dodawanie...",
        },
        checksOverview: {
          headline: {
            actionRequired: "Niektóre kontrole wymagają Twojej uwagi",
            failure: "Niektóre kontrole nie powiodły się",
            pending: "Niektóre kontrole nie zostały jeszcze zakończone",
            success: "Wszystkie kontrole przeszły pomyślnie",
            none: "Żadnych kontroli",
          },
          count: {
            actionRequired: "{{count}} wymaga działania",
            warning: "{{count}} ostrzeżenie",
            failure: "{{count}} niepowodzeniem",
            pending: "{{count}} w toku",
            manual: "{{count}} instrukcja",
            success: "{{count}} powiodło się",
            ignored: "{{count}} pominięte",
          },
          detailOne: "{{parts}} sprawdź",
          detailMany: "{{parts}} sprawdza",
          groupOne: {
            actionRequired: "{{count}} wymaga sprawdzenia działania",
            warning: "{{count}} sprawdzenie ostrzeżenia",
            failure: "{{count}} sprawdzenie zakończone niepowodzeniem",
            pending: "{{count}} sprawdzanie w toku",
            manual: "{{count}} sprawdzenie ręczne",
            success: "{{count}} pomyślne sprawdzenie",
            ignored: "{{count}} pominięte sprawdzenie",
          },
          groupMany: {
            actionRequired: "{{count}} wymaga kontroli działań",
            warning: "{{count}} kontrola ostrzeżeń",
            failure: "{{count}} nieudana kontrola",
            pending: "{{count}} w toku sprawdzanie",
            manual: "{{count}} kontrole ręczne",
            success: "{{count}} pomyślne sprawdzenie",
            ignored: "{{count}} pominął kontrole",
          },
        },
        checksSummary: {
          passedLabel: "zakończono pomyślnie",
          failedLabel: "nie powiodło się",
          runningLabel: "W toku",
          passedAccessible: "Kontrole przeszły",
          failedAccessible: "Kontrole nie powiodły się",
          runningAccessible: "Sprawdza działa",
        },
        sections: {
          checks: "Kontrole",
          pipeline: "Rurociąg",
          reviews: "Recenzje",
          activity: "Działalność",
        },
        empty: {
          noJobs: "Brak pracy",
          loadingPipeline: "Ładowanie potoku…",
          pipelineJobsLoadFailed: "Nie można wczytać zadań potoku",
          allowedToFail: "pozwolić na porażkę",
          noActivity: "Brak aktywności",
        },
        approvals: "{{given}} z {{required}} zatwierdzeń",
        accessibility: {
          pullRequest: "Żądanie ściągnięcia #{{number}}",
          pullRequest_mr: "Żądanie połączenia!{{number}}",
          commentActions: "Komentuj działania",
          threadActions: "Działania wątku",
          checkStatus: {
            passed: "zakończono pomyślnie",
            failed: "nie powiodło się",
            warning: "Ostrzeżenie",
            actionRequired: "Wymagane działanie",
            manual: "Ręczny",
            pending: "Aż do",
            skipped: "Pominięto",
            cancelled: "Anulowane",
          },
        },
        states: {
          draft: "Wersja robocza",
          merged: "Połączone",
          closed: "Zamknięte",
          open: "Otwórz",
        },
        activity: {
          commented: "Skomentowano",
          approved: "Zatwierdzony",
          requestedChanges: "Żądane zmiany",
          reviewed: "Recenzja",
        },
        time: {
          justNow: "właśnie",
        },
        thread: {
          discussion: "Temat dyskusji",
          resolved: "Rozwiązane",
          outdated: "Przestarzały",
        },
        errors: {
          statusLoadFailed: "Nie można wczytać stanu żądania ściągnięcia",
          activityLoadFailed:
            "Nie można załadować działania związanego z żądaniem ściągnięcia",
        },
      },
      forgeSetup: {
        installCli:
          "Zainstaluj {{cli}} CLI, aby korzystać z funkcji {{brand}}.",
        signIn: "Uruchom {{command}}, aby skorzystać z funkcji {{brand}}.",
        generic:
          "Skonfiguruj {{brand}} na tym hoście, aby móc korzystać z jego funkcji.",
      },
    },
  },
  workspaceLabels: {
    title: "Etykiety",
    unlabelled: "Nieoznakowane",
    create: "Utwórz etykietę",
    createConfirm: "Utwórz",
    creating: "Tworzenie…",
    name: "Nazwa etykiety",
    updateHostUse: "Zaktualizuj tego hosta, aby używać etykiet.",
    errors: {
      update: "Nie można zaktualizować etykiety",
      load: "Nie można załadować etykiet",
    },
    colors: {
      violet: "Fioletowy",
      sky: "Niebo",
      emerald: "Szmaragd",
      orange: "Pomarańczowy",
      pink: "Różowy",
      indigo: "Indygo",
      teal: "Cyraneczka",
      red: "Czerwony",
      amber: "Bursztyn",
      blue: "Niebieski",
    },
    filter: {
      clear: "Wyczyść filtr",
    },
    manage: {
      open: "Zarządzaj etykietami…",
      title: "Zarządzaj etykietami",
      search: "Szukaj etykiet",
      empty: "Brak etykiet na tym hoście.",
      edit: "Edytuj etykietę",
      editLabel: "Edytuj {{name}}",
      name: "Nazwa",
      color: "Kolor",
      save: "Zapisz",
      delete: "Usuń",
      deleteTitle: "Usunąć {{name}}?",
      deleteMessage_one:
        "Spowoduje to usunięcie etykiety z obszaru roboczego {{count}} na tym hoście.",
      deleteMessage_other:
        "Spowoduje to usunięcie etykiety z {{count}} obszarów roboczych na tym hoście.",
      offline: "Ten host jest offline.",
      updateHost: "Zaktualizuj tego hosta, aby zarządzać etykietami.",
    },
  },
  changelog: {
    title: "Co nowego",
    installed: "Zainstalowane",
    showMore: "Pokaż więcej",
    showAllChanges: "Pokaż wszystkie zmiany",
    hideAllChanges: "Ukryj wszystkie zmiany",
    openWebsite: "Pełny dziennik zmian",
    error: {
      title: "Nie można załadować dziennika zmian",
      description: "Sprawdź połączenie i spróbuj ponownie.",
    },
  },
  sidebar: {
    view: {
      failed: "Nie udało się załadować widoku paska bocznego.",
      useDefault: "Użyj widoku domyślnego",
      readFailed: "Nie można wczytać preferencji widoku paska bocznego.",
      agentUnavailable: "Agent nie jest już dostępny",
      terminalUnavailable: "Terminal nie jest już dostępny",
      projectUnavailable: "Projekt nie jest już dostępny",
    },
    statusGroupAccessibility: "{{label}} grupa",
    statusBucket: {
      needsInput: "Wymaga wkładu",
      failed: "nie powiodło się",
      readyToReview: "Gotowy do przeglądu",
      working: "W trakcie",
      done: "Gotowe",
    },
    display: {
      showBackground: "Pokaż tło",
      trigger: "Wyświetl preferencje",
      heading: "Wyświetlacz",
      sort: {
        label: "Sortuj",
        created: "Stworzony",
        manual: "Ręczny",
        lastPrompt: "Ostatni monit",
        updateHost: "Zaktualizuj hosty, aby posortować obszary robocze",
        byLabel: "Etykieta",
      },
      grouping: {
        label: "Grupowanie",
        project: "Projekt",
        status: "Stan",
        labels: "Etykiety",
        byLabel: "Etykieta",
        none: "Brak grupowania",
        projectLabel: "W ramach projektów według etykiety",
      },
      titleSource: {
        label: "Tytuł",
        title: "Tytuł",
        branch: "Nazwa oddziału",
      },
      show: {
        label: "Pokazywać",
        branch: "Oddział",
        project: "Projekt",
        host: "Gospodarz",
        changeRequest: "Pociągnij żądanie",
        checks: "Kontrole",
        services: "Usługi",
        labels: "Etykiety",
        diff: "Statystyki różnicowe",
        timestamp: "Ostatnia aktywność",
      },
      checks: {
        iconAndText: "Ikona i tekst",
        icon: "Tylko ikona",
        none: "Ukryte",
      },
      hostFilter: {
        label: "Gospodarz",
        all: "Wszyscy gospodarze",
      },
      projectFilter: {
        label: "Projekt",
        all: "Wszystkie projekty",
      },
      workspaceSort: {
        heading: "Sortuj obszary robocze",
        manual: "Ręczny",
        label: "Etykieta",
      },
    },
    filterEmpty: {
      title: "Żadne obszary robocze nie pasują",
      description:
        "Zmień lub wyczyść filtry na pasku bocznym, aby zobaczyć obszary robocze.",
      clear: "Wyczyść filtry",
    },
    pinned: {
      title: "Przypięte",
    },
    host: {
      noHost: "Brak gospodarza",
      switchTitle: "Zmień hosta",
      searchPlaceholder: "Wyszukaj gospodarzy...",
      scope: {
        hint: "Te ustawienia dotyczą tego komputera. Zmiana nazwy podczas połączenia aktualizuje także nazwę, którą widzą inne urządzenia; kolor i plakietka na pasku bocznym są ustawione na tym urządzeniu.",
      },
    },
    actions: {
      addProject: "Dodaj projekt",
      newWorkspace: "Nowe",
      hosts: "Zastępy niebieskie",
      settings: "Ustawienia",
      closeSidebar: "Zamknij pasek boczny",
      moreActions: "Więcej akcji",
      library: "Projekty",
      customize: "Dostosuj pasek boczny",
      collapseSidebar: "Zwiń pasek boczny",
      expandSidebar: "Rozwiń pasek boczny",
      more: "Więcej opcji",
      navigation: "Główna nawigacja",
    },
    footer: {
      usage: "Stosowanie",
    },
    help: {
      trigger: "Pomoc i wsparcie",
      sectionHelp: "Pomoc",
      diagnostics: "Uruchom diagnostykę",
      shortcuts: "Skróty klawiaturowe",
      reportIssue: "Zgłoś problem",
      discord: "Discord",
      github: "Utwórz GitHub problem",
      whatsNew: "Co nowego",
      appName: "Amble",
    },
    sections: {
      sessions: "Historia",
      search: "Szukaj",
      schedules: "Harmonogramy",
      bots: "Boty",
      activity: "Działalność",
      sharedApps: "Udostępnione aplikacje",
      yourProjects: "Twoje projekty",
      backToProjects: "Wracając do Twoich projektów",
    },
    worktreeSetup: {
      title: "Skonfiguruj skrypty drzewa roboczego",
      description:
        "Dodaj polecenia konfiguracyjne, aby nowe drzewa robocze mogły instalować zależności i przygotowywać się automatycznie.",
      openProjectSettings: "Otwórz ustawienia projektu",
    },
    project: {
      actions: {
        menu: "Działania projektowe",
        openSettings: "Otwórz ustawienia projektu",
        openNewWindow: "Otwórz w nowym oknie",
        openNewWindowFailed: "Nie udało się otworzyć nowego okna",
        openFolder: "Otwórz w menedżerze plików",
        openFolderFailed: "Nie można otworzyć folderu",
        remove: "Usuń projekt",
        removing: "Usuwanie...",
        groupByLabel: "Grupuj według etykiety",
      },
      confirmations: {
        removeTitle: "Usunąć projekt?",
        removeMessage:
          "Usunąć „{{projectName}}” z paska bocznego?\n\nPliki na dysku nie zostaną zmienione.",
        removeConfirm: "Usuń",
        cancel: "Anuluj",
      },
      toasts: {
        hostDisconnected: "Host nie jest podłączony",
        removeFailed: "Nie udało się usunąć niektórych obszarów roboczych",
        updateHostToRemove: "Zaktualizuj hosta, aby usunąć projekty.",
      },
      empty: {
        title: "Nie ma jeszcze żadnych projektów",
        description: "Aby rozpocząć, dodaj projekt",
      },
      attentionCount_one: "{{count}} obszar roboczy wymaga uwagi",
      attentionCount_other: "{{count}} obszary robocze wymagają uwagi",
    },
    workspace: {
      status: {
        serviceRunning: "Usługa {{name}} działa",
        serviceUnhealthy: "Usługa {{name}} niezdrowa",
        creating: "Tworzenie...",
      },
      checks: {
        passed: "Zaliczony: {{count}}",
        failed: "Niepowodzenie: {{count}}",
        warning: "Ostrzeżenia: {{count}}",
        actionRequired: "Wymagane działanie: {{count}}",
        manual: "Ręczny: {{count}}",
        pending: "Oczekujące: {{count}}",
      },
      actions: {
        menu: "Działania w obszarze roboczym",
        newWorkspace: "Nowe",
        showMore: "Pokaż więcej",
        showLess: "Pokaż mniej",
        createWorkspaceFor: "Utwórz nowy obszar roboczy dla {{projectName}}",
        copyPath: "Kopiuj ścieżkę",
        copyBranchName: "Skopiuj nazwę oddziału",
        rename: "Zmień nazwę obszaru roboczego",
        pin: "Przypnij do góry",
        unpin: "Odepnij",
        select: "Wybierać",
        archive: "Archiwizuj",
        archiveWorkspace: "Archiwizuj obszar roboczy",
        markAsRead: "Oznacz jako przeczytane",
        markAsUnread: "Oznacz jako nieprzeczytane",
        hideFromSidebar: "Ukryj na pasku bocznym",
        archiving: "Archiwizacja...",
        hiding: "Ukrywanie...",
        agentsNeedingAttention: "Agenci wymagający uwagi",
        openAllRunningChats: "Otwórz wszystkie uruchomione czaty",
        closeFinishedChats_one: "Zamknij zakończony czat ({{count}})",
        closeFinishedChats_other: "Zamknij zakończone czaty ({{count}})",
        closingFinishedChats: "Zamykam zakończone czaty...",
      },
      confirmations: {
        hideTitle: "Ukryć obszar roboczy?",
        hideMessage:
          "Ukryć „{{workspaceName}}” na pasku bocznym?\n\nPliki na dysku nie zostaną zmienione.",
        hideConfirm: "Ukrywać",
        cancel: "Anuluj",
      },
      rename: {
        title: "Zmień nazwę obszaru roboczego",
        submit: "Zmień nazwę",
        invalidBranchName: "Nieprawidłowa nazwa oddziału",
      },
      selection: {
        count: "Wybrano {{count}}.",
        exit: "Wyjdź z wyboru",
      },
      toasts: {
        workspacePathUnavailable: "Ścieżka obszaru roboczego nie jest dostępna",
        pathCopied: "Ścieżka skopiowana",
        branchNameCopied: "Nazwa oddziału skopiowana",
        hostDisconnected: "Host nie jest podłączony",
        hideFailed: "Nie udało się ukryć obszaru roboczego",
        archiveFailed: "Nie udało się zarchiwizować obszaru roboczego",
        archiveMultipleFailed:
          "Nie udało się zarchiwizować {{count}} obszarów roboczych",
        archived: "Obszar roboczy zarchiwizowany",
        archivedCount: "{{count}} zarchiwizowane obszary robocze",
        undoArchive: "Cofnij",
        undoArchiveFailed: "Nie udało się cofnąć archiwum",
        closeFinishedChatsDone: "Zakończone czaty zamknięte ({{count}})",
        closeFinishedChatsFailed:
          "Nie można zamknąć zakończonych czatów ({{count}})",
      },
    },
    tooltips: {
      search: "Znajdź projekty, czaty, ustawienia i polecenia.",
      library: "Przeglądaj projekty i wróć do swojej pracy.",
      activity:
        "Zobacz pracę, która wymaga Twojego wkładu lub jest gotowa do przejrzenia.",
      artifacts: "Przeglądaj zapisane pliki i inne artefakty z czatów.",
      "shared-apps": "Otwórz aplikacje udostępnione temu urządzeniu.",
      history: "Znajdź i ponownie otwórz poprzednie czaty.",
      schedules: "Planuj zadania i zarządzaj pracą cykliczną.",
      "new-workspace":
        "Rozpocznij czat, podgląd aplikacji lub terminal w obszarze roboczym.",
      dots: "Bots: Zawsze aktywni agenci Amble. Daj zadanie agentowi, a on podzieli pracę i zajmie się nią automatycznie w tle.",
      customize:
        "Zarządzaj umiejętnościami, wtyczkami, integracjami i rozszerzeniami.",
      sidebarLayout:
        "Wybierz, które elementy paska bocznego będą wyświetlane i ich kolejność.",
      settings: "Zarządzaj preferencjami, kontami i podłączonymi komputerami.",
      usage: "Sprawdź uprawnienia konta i wykorzystanie dostawcy.",
      help: "Znajdź pomoc, skróty klawiaturowe i narzędzia do rozwiązywania problemów.",
      more: "Otwórz obszar roboczy, konto, rynek i akcje importowania czatu.",
      addProject: "Utwórz projekt lub dodaj istniejący.",
      toggle:
        "Pokaż lub ukryj pasek boczny, aby zwolnić miejsce na swoją pracę.",
      importSession: "Przenieś poprzedni czat agenta do Amble.",
      plugin: "Działania i widoki dostarczone przez {{name}}.",
    },
    search: {
      placeholder: "Szukaj czegokolwiek…",
      clear: "Wyczyść wyszukiwanie",
      noResults: "Brak dopasowań dla „{{query}}”",
      sections: {
        goTo: "Idź do",
        projects: "Projekty",
        chats: "Czaty",
        settings: "Ustawienia",
        computers: "Komputery",
      },
    },
    projectGroups: {
      moveToGroup: "Przejdź do grupy",
      removeFromGroup: "Usuń z grupy",
      newGroup: "Nowa grupa",
      rename: "Zmień nazwę grupy",
      ungroup: "Rozgrupuj",
      actions: {
        menu: "Działania grupowe dla {{name}}",
      },
    },
  },
  newWorkspace: {
    title: "Nowe",
    create: "Utwórz",
    isolation: {
      local: "Katalog projektu",
      worktree: "Nowe drzewo pracy",
      existing: "Istniejące drzewo pracy",
      label: "Izolacja",
    },
    fields: {
      project: "Projekt",
      branch: "Oddział",
      baseNotApplicable: "Nie dotyczy",
      host: "Gospodarz",
      base: "Opierać",
    },
    titlePlaceholder: "Tytuł (opcjonalnie)",
    errors: {
      hostDisconnected: "Host nie jest podłączony",
      createWorktreeFailed: "Nie udało się utworzyć drzewa roboczego",
      composerStateRequired: "Wymagany jest stan kompozytora",
      selectModel: "Wybierz model",
      branchInProjectDirectory:
        "{{branch}} jest zaznaczone w katalogu projektu. Wybierz katalog projektu, aby nad nim pracować, lub rozgałęzij go.",
      branchInWorktree:
        "{{branch}} jest zaznaczone w {{path}}. Wybierz to drzewo robocze w obszarze Istniejące drzewo robocze lub rozgałęzij je.",
      requestKeyConflict:
        "To żądanie czatu kolidowało z wcześniejszą próbą, ponieważ jego klucz żądania był już używany do innej treści. Twoja wiadomość jest bezpieczna; wyślij go ponownie, aby rozpocząć nowy czat.",
    },
    tooltips: {
      project: "Wybierz projekt",
      host: "Wybierz gospodarza",
      isolation: "Wybierz poziom izolacji",
      startingRef: "Wybierz, od czego zacząć",
      worktree: "Wybierz drzewo robocze, w którym chcesz pracować",
      launch: "Wybierz, co chcesz uruchomić",
    },
    refPicker: {
      startingRef: "Rozpoczęcie ref",
      intoBase: "w {{baseRef}}",
      searching: "Badawczy...",
      noMatchingRefs: "Brak pasujących referencji.",
      searchBranches: "Szukaj oddziałów",
      searchPullRequests: "Wyszukaj żądania ściągnięcia",
      searchPullRequests_mr: "Wyszukaj prośby o połączenie",
      branches: "Gałęzie",
      pullRequests: "Ściągnij żądania",
      pullRequests_mr: "Połącz żądania",
      pullRequestsShort: "PRs",
      pullRequestsShort_mr: "MRs",
      branchOff: "Rozchodzić się",
      checkout: "Wymeldować się",
      branchOffHint: "Uruchom z niego nową gałąź",
      checkoutHint: "Pracuj nad tym bezpośrednio",
      base: "Opierać",
      from: "Od",
      branch: "Oddział",
      pullRequest: "Pociągnij żądanie",
      pullRequest_mr: "Żądanie połączenia",
      inProjectDirectory: "W katalogu projektu",
      inWorktree: "W drzewie pracy",
      title: "Zacznij od",
    },
    worktreePicker: {
      title: "Drzewo pracy",
      searchPlaceholder: "Wyszukaj drzewa robocze",
      empty: "Brak pasujących drzew roboczych.",
    },
    launch: {
      title: "Co uruchomić",
      chat: "Czat",
      terminal: "Terminal",
      manageProfiles: "Zarządzaj profilami",
      submit: "Początek",
      promptPlaceholder: "Podpowiedź {{name}}",
      commandPlaceholder:
        "Uruchom polecenie lub pozostaw puste, aby zastąpić pusty terminal",
      profileLabel: "Profil terminala",
      defaultShell: "Domyślna powłoka",
    },
    intents: {
      label: "Jak zacząć",
      change: "Czat",
      changeDescription: "Opisz pomysł, rozwiąż problem lub zadaj pytanie.",
      try: "Zapowiedź",
      tryDescription: "Otwórz podgląd aplikacji bez uruchamiania agenta.",
      terminal: "Terminal",
      terminalDescription: "Uruchom polecenie lub uruchom pustą powłokę.",
    },
    emptyWorkspace: "Utwórz pusty obszar roboczy",
    together:
      "Twoja aplikacja, rozmowy i terminale mogą pozostać otwarte razem.",
  },
  desktop: {
    windowControls: {
      minimize: "Minimalizuj okno",
      maximize: "Maksymalizuj okno",
      restore: "Przywróć okno",
      close: "Zamknij okno",
    },
    quitting: {
      title: "Rezygnacja z Amble...",
      detail: "Zatrzymywanie lokalnego demona.",
    },
    daemon: {
      title: "Demon",
      lifecycle: {
        owned: "Uruchomiony przez tę sesję pulpitu",
        attached: "Dołączony do istniejącego demona",
        ownedMessage: "Ten demon został uruchomiony podczas tej sesji pulpitu.",
        attachedMessage:
          "Ten demon nie został uruchomiony w tej sesji pulpitu.",
        stopTitle: "Zatrzymać lokalnego demona?",
        stopMessage:
          "{{ownership}}\nDom: {{home}}\nPID nadzorcy: {{pid}}\nPraca agenta zostanie przerwana.",
        stop: "Zatrzymaj demona",
        stopping: "Zatrzymanie…",
        stopFailed: "Nie można zatrzymać demona",
        pauseAttached:
          "Wstrzymać automatyczne zarządzanie demonami? Dołączony demon będzie nadal działać.",
        pause: "Wstrzymaj zarządzanie",
        workerUpdated: "Pracownik zaktualizowany do {{version}}",
        supervisorRefresh:
          "Bieżący nadzorca zachowuje swój oryginalny kod. Jego program uruchamiający musi się zatrzymać i uruchomić, aby odświeżyć nadzorcę.",
      },
      status: {
        title: "Stan",
        builtInOnly: "Tutaj pokazany jest tylko wbudowany demon pulpitu",
        running: "W toku",
        notRunning: "nie biegam",
        pid: "PID {{pid}}",
      },
      management: {
        title: "Zarządzaj wbudowanym demonem",
        hint: "Niech Amble uruchomi i zatrzyma wbudowanego demona",
        pauseTitle: "Wstrzymaj wbudowanego demona",
        pauseMessage:
          "Spowoduje to natychmiastowe zatrzymanie wbudowanego demona. Działające agenty i terminale podłączone do wbudowanego demona zostaną zatrzymane.",
        pauseAndStop: "Zatrzymaj się i zatrzymaj",
        registrationFailed:
          "Wbudowany demon został uruchomiony, ale Amble nie mógł zapisać połączenia z hostem lokalnym. Wyłącz i włącz ponownie zarządzanie demonami lub ręcznie dodaj localhost.",
        pausedStopFailed:
          "Wbudowane zarządzanie demonem zostało wstrzymane, ale Amble nie mogło zatrzymać demona.",
        updateFailed:
          "Nie można zaktualizować wbudowanego zarządzania demonami.",
      },
      keepRunning: {
        title: "Po zamknięciu demona pozostaw uruchomiony",
        hint: "Demon nadal działa po zamknięciu Amble",
      },
      logs: {
        title: "Plik dziennika",
        modalTitle: "Dzienniki demona",
        unavailable: "Ścieżka dziennika jest niedostępna",
        empty: "(plik dziennika jest pusty)",
        copied: "Skopiowano ścieżkę dziennika.",
        copyFailed: "Nie można skopiować ścieżki dziennika.",
        open: "Otwórz logi",
        copyPath: "Kopiuj ścieżkę",
      },
      fullStatus: {
        title: "Pełny stan",
        modalTitle: "Stan demona",
        hint: "Uruchamia `amble daemon status` i wyświetla wynik",
        view: "Zobacz stan",
        copied: "Status skopiowany do schowka.",
        fetchFailed: "Nie udało się pobrać statusu demona: {{message}}",
      },
      advancedSettings: "Ustawienia zaawansowane",
      openAdvancedSettings: "Otwórz zaawansowane ustawienia demona",
      versionMismatch:
        "Wersje aplikacji i demona nie są zgodne. Aby uzyskać najlepszą jakość, zaktualizuj obie wersje do tej samej wersji.",
      loadFailed: "Nie można załadować statusu demona pulpitu.",
    },
    updates: {
      status: {
        checking: "Sprawdzam dostępność aktualizacji aplikacji...",
        installing: "Instaluję aktualizację aplikacji...",
        downloadingVersionProgress: "Pobieranie {{version}}... {{percent}}%",
        downloadingProgress: "Pobieram aktualizację aplikacji... {{percent}}%",
        upToDate: "Aplikacja jest aktualna.",
        upToDateWithLastChecked: "Aktualne. Ostatnio sprawdzane o {{time}}.",
        pending: "Poinformujemy Cię, gdy aktualizacja będzie gotowa.",
        pendingWithLastChecked:
          "Poinformujemy Cię, gdy aktualizacja będzie gotowa. Ostatnio sprawdzane o {{time}}.",
        pendingWithVersion:
          "Znaleziono aktualizację: {{version}}. Ściąganie...",
        pendingWithVersionAndLastChecked:
          "Znaleziono aktualizację: {{version}}. Pobieranie... Ostatnio sprawdzane w {{time}}.",
        pendingWithVersionProgress:
          "Znaleziono aktualizację: {{version}}. Pobieram... {{percent}}%",
        pendingWithVersionProgressAndLastChecked:
          "Znaleziono aktualizację: {{version}}. Pobieranie... {{percent}}% Ostatnio sprawdzane w {{time}}.",
        downloadAvailableWithVersion: "Dostępna aktualizacja: {{version}}",
        downloadAvailableWithVersionAndLastChecked:
          "Dostępna aktualizacja: {{version}}. Ostatnio sprawdzane w {{time}}.",
        downloadAvailable: "Dostępna jest aktualizacja aplikacji.",
        downloadAvailableWithLastChecked:
          "Dostępna jest aktualizacja aplikacji. Ostatnio sprawdzane o {{time}}.",
        availableWithVersion: "Aktualizacja gotowa: {{version}}",
        availableWithVersionAndLastChecked:
          "Aktualizacja gotowa: {{version}}. Ostatnio sprawdzane w {{time}}.",
        available: "Aktualizacja aplikacji jest gotowa do zainstalowania.",
        availableWithLastChecked:
          "Aktualizacja aplikacji jest gotowa do zainstalowania. Ostatnio sprawdzane o {{time}}.",
        installed:
          "Zainstalowano aktualizację aplikacji. Wymagane ponowne uruchomienie.",
        failed: "Nie udało się zaktualizować aplikacji.",
        idle: "Stan aktualizacji nie został jeszcze sprawdzony.",
        downloadingWithPercent: "Pobieram aktualizację... {{percent}}%",
      },
      installError:
        "Nie można zainstalować aktualizacji aplikacji komputerowej.",
      callout: {
        downloadingTitle: "Pobieram aktualizację",
        installingTitle: "Instalowanie aktualizacji",
        failedTitle: "Aktualizacja nie powiodła się",
        availableTitle: "Dostępna aktualizacja",
        genericError: "Coś poszło nie tak.",
        whatsNew: "Co nowego",
        downloadingAction: "Ściąganie...",
        installingAction: "Instaluję...",
        downloadAndRestart: "Pobierać",
        installAndRestart: "Zainstaluj i uruchom ponownie",
        downloadingVersionDescription: "Pobieranie {{version}}... {{percent}}%",
        downloadingDescription: "Pobieram aktualizację... {{percent}}%",
        installingDescription: "Instalowanie i ponowne uruchamianie...",
        versionAvailable: "{{version}} jest dostępny do pobrania.",
        newVersionAvailable: "Nowa wersja jest dostępna do pobrania.",
        versionReady: "{{version}} jest gotowy do instalacji.",
        newVersionReady: "Nowa wersja jest gotowa do zainstalowania.",
        restartWarning:
          "Aktualizacja aplikacji zatrzyma działanie agentów i zamknie sesje terminalowe.",
      },
    },
    settings: {
      loadFailed: "Nie można załadować ustawień pulpitu.",
      saveFailed: "Nie można zapisać ustawień pulpitu.",
    },
    rosetta: {
      title: "Pobierz kompilację Apple Silicon",
      runningIntel: "Używasz wersji Intel Amble pod Rosetta na Apple Silicon.",
      highCpu:
        "Powoduje to duże użycie procesora. Pobierz kompilację Apple Silicon, aby to naprawić.",
      download: "Pobierać",
    },
    permissions: {
      notifications: {
        allowed: "Powiadomienia są dozwolone przez system operacyjny.",
        denied: "Powiadomienia są odrzucane w ustawieniach systemu.",
        notGranted: "Powiadomienia nie zostały jeszcze przyznane.",
        webOnly:
          "Stan powiadomień na pulpicie jest dostępny tylko w środowisku wykonawczym sieci Web.",
        supported: "Obsługiwane są powiadomienia na pulpicie.",
        unsupported:
          "Powiadomienia na pulpicie nie są obsługiwane na tej platformie.",
        apiUnavailable:
          "Powiadomienia internetowe API są niedostępne w tym środowisku.",
        requestsWebOnly:
          "Żądania powiadomień na pulpicie są dostępne tylko w środowisku wykonawczym sieci Web.",
        requestUnavailable:
          "Powiadomienie internetowe API requestPermission() jest niedostępne.",
        requestFailed:
          "Nie udało się poprosić o pozwolenie na powiadomienie: {{message}}",
        unexpectedState:
          "Nieoczekiwany stan pozwolenia na powiadomienie: {{state}}",
      },
      microphone: {
        webOnly:
          "Stan mikrofonu stacjonarnego jest dostępny tylko w środowisku wykonawczym sieci Web.",
        navigatorUnavailable: "Nawigator jest niedostępny w tym środowisku.",
        granted: "Dostęp do mikrofonu został przyznany.",
        denied: "Dostęp do mikrofonu jest zabroniony w ustawieniach systemu.",
        notGranted:
          "Pozwolenie na korzystanie z mikrofonu nie zostało jeszcze przyznane.",
        unexpectedState: "Nieoczekiwany stan zezwolenia na mikrofon: {{state}}",
        statusApiUnavailable:
          "Stan mikrofonu API jest niedostępny w tym środowisku wykonawczym. Użyj żądania, aby sprawdzić dostęp.",
        queryFailed: "Nie udało się zapytać o stan mikrofonu: {{message}}",
        captureUnavailable:
          "Przechwytywanie mikrofonu jest niedostępne w tym środowisku.",
        permissionApiUnavailable:
          "Stan uprawnień API jest niedostępny. Użyj żądania, aby sprawdzić dostęp.",
        requestsWebOnly:
          "Żądania dotyczące mikrofonu stacjonarnego są dostępne tylko w środowisku wykonawczym sieci Web.",
        captureApiUnavailable:
          "Przechwytywanie mikrofonu API jest niedostępne w tym środowisku.",
        requestDenied: "Użytkownik lub system odmówił dostępu do mikrofonu.",
        noDevice: "Nie znaleziono żadnego urządzenia z mikrofonem.",
        requestFailed:
          "Nie udało się poprosić o pozwolenie na korzystanie z mikrofonu: {{message}}",
      },
      empty: {
        notifications: "Status powiadomienia nie został jeszcze sprawdzony.",
        microphone: "Stan mikrofonu nie został jeszcze sprawdzony.",
      },
      testNotification: {
        title: "Amble test powiadamiania",
        body: "Jeśli to widzisz, powiadomienia na pulpicie działają.",
        notDelivered:
          "Powiadomienie nie zostało dostarczone. Sprawdź Ustawienia systemowe > Powiadomienia.",
        failed: "Nie udało się wysłać powiadomienia.",
      },
    },
    integrations: {
      cli: {
        statusFailed: "Nie można sprawdzić statusu instalacji CLI.",
        installFailed: "Nie można zainstalować Amble CLI.",
        uninstallFailed: "Nie można odinstalować Amble CLI.",
        keptForeign:
          "Zachowano polecenie, które Amble nie zostało zainstalowane. Usuń go samodzielnie, aby go odinstalować.",
      },
    },
  },
  rootError: {
    title: "Amble napotkał problem.",
    body: "Spróbuj ponownie załadować aplikację. Jeżeli problem będzie się powtarzał, zgłaszając go, podaj poniższe szczegóły.",
    details: "Szczegóły",
  },
  startup: {
    errorTitle: "Coś poszło nie tak",
    errorDescription:
      "Nie udało się uruchomić serwera lokalnego. Jeśli problem będzie się powtarzał, zgłoś problem na GitHub i dołącz poniższe dzienniki.",
    logs: {
      loading: "Ładowanie dzienników demona...",
      unavailable: "Brak dostępnych dzienników demona.",
      loadFailed: "Nie można załadować dzienników demona: {{message}}",
    },
    repair: {
      action: "Napraw pliki startowe",
      actionBusy: "Naprawianie plików startowych...",
      busyDetail:
        "Sprawdzanie plików startowych i potwierdzanie, że żaden host Amble nie jest uruchomiony.",
      backupKept: "Oryginalny plik był przechowywany w {{path}}.",
      results: {
        unavailable:
          "Ta wersja Amble nie może naprawić plików startowych na podłączonym hoście.",
        started: {
          repaired: "Naprawiono plik startowy i uruchomiono hosta lokalnego.",
          filesValid:
            "Pliki startowe były już ważne. Rozpoczął się lokalny gospodarz.",
        },
        notStarted: {
          repaired:
            "Naprawiono plik startowy, ale host lokalny nie uruchomił się.",
          filesValid:
            "Pliki startowe były już prawidłowe, a host lokalny nie został uruchomiony.",
        },
        blocked: {
          startInFlight:
            "Amble już uruchamia hosta lokalnego. Poczekaj, aż się zakończy, a następnie spróbuj ponownie.",
          ownerRunning:
            "Host Amble na tym komputerze nadal działa, więc plik startowy pozostawiono nietknięty.",
          ownerUnverified:
            "Amble nie mógł potwierdzić, czy na tym komputerze działa host, więc plik startowy pozostawiono nietknięty.",
          fileChanged:
            "Plik startowy zmienił się podczas sprawdzania, więc nic nie zostało zastąpione.",
          unsupportedFile: "Amble nie zastąpi tego pliku.",
          readFailed:
            "Amble nie mógł odczytać pliku startowego, więc nic nie zostało zastąpione.",
          replaceFailed:
            "Amble nie mógł zastąpić pliku startowego, więc nic nie zostało przeniesione.",
        },
      },
      prerequisites: {
        stopHost:
          "Zatrzymaj hosta Amble dla tego komputera, a następnie spróbuj ponownie.",
        confirmNoHost:
          "Upewnij się, że na tym komputerze nie działa żaden host Amble, a następnie spróbuj ponownie.",
        retryRepair: "Wybierz ponownie opcję Napraw pliki startowe.",
        inspectFile:
          "Sprawdź poniższy plik i samodzielnie go usuń lub zmień jego nazwę.",
        permissions:
          "Sprawdź, czy Amble może zapisywać w tym folderze, a następnie spróbuj ponownie.",
      },
    },
  },
  openProject: {
    tiles: {
      addProject: {
        title: "Dodaj projekt",
        description: "Otwórz folder na swoim komputerze",
      },
      importSession: {
        title: "Importuj sesję",
        description:
          "Otwórz kod Claude, Codex lub inną sesję rozpoczętą w terminalu",
      },
      setupProviders: {
        title: "Skonfiguruj dostawców",
        description: "Skonfiguruj Claude kod, Codex i nie tylko",
      },
      pairDevice: {
        title: "Sparuj urządzenie",
        description: "Podłącz swój telefon do tego demona",
      },
    },
  },
  projectPicker: {
    placeholder: "Wpisz, aby wyszukać...",
    browse: "Przeglądać…",
    opening: "Otwarcie projektu...",
    searching: "Badawczy...",
    empty: "Zacznij wpisywać ścieżkę",
    errors: {
      directory_not_found: "Nie znaleziono katalogu.",
      open_failed: "Nie można otworzyć projektu.",
    },
    openPath: "Otwarta ścieżka",
  },
  branchSwitcher: {
    triggerTooltip: "Przełącz gałąź obszaru roboczego",
    currentBranch:
      "Obecna gałąź: {{branchName}}. Naciśnij, aby przełączyć oddział.",
    placeholder: "Zmień oddział...",
    searchPlaceholder: "Filtruj gałęzie...",
    empty: "Nie znaleziono oddziałów.",
    failedToLoad:
      "Nie można załadować gałęzi. Otwórz ponownie selektor, aby spróbować jeszcze raz.",
    title: "Zmień oddział",
    uncommittedTitle: "Niezatwierdzone zmiany",
    uncommittedMessage:
      "Masz niezatwierdzone zmiany. Schować je przed zmianą gałęzi?",
    stashAndSwitch: "Schowaj i zmień",
    failedToStash: "Nie udało się ukryć zmian",
    failedToSwitch: "Nie udało się przełączyć oddziału",
    restoreStashTitle: "Przywrócić ukryte zmiany?",
    restoreStashMessage:
      "Ta gałąź ukryła zmiany z poprzedniej sesji. Czy chcesz je przywrócić?",
    restore: "Przywrócić",
    later: "Później",
    stashRestored: "Przywrócono ukryte zmiany",
  },
  agentAutocomplete: {
    searchingWorkspace: "Wyszukiwanie obszaru roboczego...",
    loadingCommands: "Ładowanie poleceń...",
    noFiles: "Nie znaleziono plików ani katalogów",
    noCommands: "Nie znaleziono żadnych poleceń",
    loadingProviderCommands: "Ładowanie {{provider}} poleceń...",
    commandsFailed: "Nie udało się wczytać poleceń",
    providerCommandsFailed: "Nie można załadować poleceń {{provider}}.",
    filesFailed: "Nie udało się przeszukać plików",
    skillTag: "Umiejętność",
    chooseProjectForCommands: "Wybierz projekt, aby zobaczyć polecenia",
    chooseModelForCommands: "Wybierz model, aby zobaczyć polecenia",
    failedToLoad: "Nie udało się załadować",
  },
  loadOlderHistory: {
    failed: "Nie udało się wczytać starszej historii",
  },
  imageAttachmentPicker: {
    permissionTitle: "Wymagane pozwolenie",
    permissionMessage:
      "Aby dołączyć obrazy, zezwól na dostęp do swojej biblioteki zdjęć.",
    errorTitle: "Błąd",
    failedToSelect: "Nie udało się wybrać obrazu",
    dialogTitle: "Dołącz obrazy",
    dialogFilterName: "Obrazy",
  },
  workspaceSetup: {
    title: "Utwórz obszar roboczy",
    errors: {
      failedCreateWorktree: "Nie udało się utworzyć drzewa roboczego",
      failedOpenProject: "Nie udało się otworzyć projektu",
      selectModel: "Wybierz model",
      hostDisconnected: "Host nie jest podłączony",
      pendingRequired: "Żadna konfiguracja obszaru roboczego nie oczekuje",
      composerStateRequired:
        "Wymagany jest stan kompozytora konfiguracji obszaru roboczego",
    },
  },
  onboarding: {
    setup: {
      title: "Amble",
      stepCounter: "Krok {{current}} z {{total}}",
      skip: "Pomiń konfigurację",
      continue: "Dalej",
      finish: "Skończyć",
      steps: {
        appearance: {
          label: "Wygląd",
          title: "Witamy w Amble",
          description: "Zacznijmy od wybrania wyglądu",
        },
        providers: {
          label: "Dostawcy",
          title: "Twoi agenci",
          description:
            "Amble uruchamia agenta CLI już na tym komputerze. Połącz wiele kluczy i kont w Ustawieniach.",
        },
        projects: {
          label: "Projekty",
          title: "Dodaj swoje projekty",
          description: "Gdzie chcesz, aby Twoi agenci pracowali",
          addProject: "Dodaj projekt",
          added: "W dodatku",
          suggestions: {
            loading: "Szukam folderów, w których pracowałeś",
            empty: "Nie znaleziono najnowszych projektów",
            lastUsed: "Ostatnio używane {{time}}",
            addSelected_one: "Dodaj projekt {{count}}.",
            addSelected_other: "Dodaj {{count}} projekty",
            adding: "Dodawanie…",
            addFailed: "Nie udało się dodać tego folderu",
          },
        },
        orchestration: {
          label: "Orkiestracja",
          title: "Pozwól agentom używać Amble",
          description:
            "Pozwól swoim agentom tworzyć obszary robocze i rozmawiać z innymi agentami",
        },
        phone: {
          label: "Przenośny",
          title: "Zabierz ze sobą swoich agentów",
          description:
            "W pełni funkcjonalna natywna aplikacja mobilna umożliwia sterowanie dowolnym Amble komputerem za pomocą telefonu",
          appStore: "App Store",
          googlePlay: "Google Play",
          connectTitle: "Wybierz sposób połączenia",
          connectDocs: "Dokumenty",
          openConnectDocs: "Otwórz dokumentację dotyczącą połączeń",
          recommended: "Polecane",
          relay: {
            title: "Przekaźnik",
            hint: "Szyfrowane od końca do końca, zeskanuj kod QR.",
          },
          tailscale: {
            hint: "Wymaga pewnej konfiguracji",
          },
        },
        plugins: {
          label: "Wtyczki",
          title: "Dodatki",
          description:
            "Wybierz dodatki do pobrania. Możesz je później dodać lub usunąć w Ustawieniach > Wtyczki.",
          designHint:
            "Projektuj i twórz makiety interfejsów wraz ze swoimi agentami.",
          videoHint:
            "Edytuj wideo w panelu głównym, korzystając z pomocy Amble agentów.",
          none: "W tej chwili nie są dostępne żadne dodatki do pobrania. Znajdziesz je później w Ustawieniach > Wtyczki.",
          failed:
            "Niektóre dodatki nie zostały zainstalowane. Spróbuj ponownie lub wyłącz je, aby je pominąć.",
          installed: "Już na tym komputerze",
          installing: "Pobieram i instaluję…",
          done: "Zainstalowane",
          skipped:
            "Pominięte. Możesz zainstalować go później w Ustawieniach > Wtyczki.",
          retry: "Spróbuj ponownie",
          later:
            "Ten komputer nie może stąd pobierać dodatków. Zainstaluj je później, wybierając Ustawienia > Wtyczki.",
        },
      },
    },
    title: "Witamy w Amble",
    subtitle: "Aby rozpocząć, podłącz komputer",
    actions: {
      settings: "Ustawienia",
    },
  },
  modelSelector: {
    title: "Wybierz dostawcę",
    selectModel: "Wybierz model",
    selectedModel: "Wybierz model ({{model}})",
    loading: "Załadunek...",
    loadingShort: "Załadunek",
    loadingSelector: "Ładowanie selektora modelu...",
    error: "Błąd",
    defaultModel: "domyślny",
    profiles: "Profile",
    providers: "Dostawcy",
    models: "Modele",
    model: "Model",
    editProfiles: "Edycja",
    editProfilesLabel: "Edytuj profile agentów",
    createProfile: "Utwórz profil",
    createProfileFromModel: "Utwórz profil z tego modelu",
    profileSaved: "Zapisano „{{name}}”",
    undo: "Cofnij",
    undoProfileSave: "Cofnij zapisywanie profilu",
    editProfileLabel: "Edytuj {{name}}",
    editProfilesCount: "Edytuj profile ({{count}})",
    modelCount: "{{count}} modelu",
    modelCountPlural: "{{count}} modele",
    retry: "Spróbuj ponownie",
    retrying: "Ponawiam próbę...",
    noMatches: "Żaden model nie pasuje do Twojego wyszukiwania",
    noMatchesForQuery: "Żaden model nie pasuje do „{{query}}”",
    searchAllPlaceholder: "Przeszukaj wszystkie modele...",
    searchPlaceholder: "Wyszukaj modele...",
    openProviderSettings: "Otwórz ustawienia {{provider}}.",
    searchModelsAndProfilesPlaceholder: "Wyszukaj modele i profile...",
    olderModels: "Starsze modele ({{count}})",
    allModels: "Wszystkie modele ({{count}})",
    olderTag: "Starszy",
    allModelsTag: "Wszystkie modele",
    connectedSwitchingKeys: "Zapisane klucze",
    addSwitchingConnection: "Dodaj",
    editSwitchingList: "Edytuj listę",
    addSwitchingKey: "Dodaj klucz",
    addSwitchingAccount: "Dodaj konto",
    addToSwitching: "Dodaj {{key}} do automatycznego przełączania",
    removeFromSwitching: "Usuń {{key}} z automatycznego przełączania",
    switchingAdded: "{{key}} dodano do automatycznego przełączania",
    switchingRemoved: "{{key}} usunięto z automatycznego przełączania",
    switchingEmpty: "Nie wybrano żadnych połączeń",
    noMoreSwitchingConnections:
      "Wszystkie dostępne połączenia dla tego dostawcy są już na liście.",
    createSwitchingConnection: "Utwórz nowe połączenie",
    addConnection: "Dodaj połączenie",
    switchingConnectionOwnerOnly:
      "Osoby z pełnym dostępem mogą utworzyć nowe połączenie w Ustawieniach → Połączenia.",
    switchingLimit:
      "Lista ta może zawierać maksymalnie 100 połączeń. Usuń jedno, aby dodać kolejne.",
    keySelectionUnavailable:
      "Zaktualizuj Amble na tym komputerze, aby dodać lub usunąć połączenia z automatycznego przełączania.",
    keySelectionSaveFailed:
      "Nie udało się zapisać listy. Poprzedni wybór jest nadal w użyciu.",
    keyOrder: "Kluczowa kolejność",
    editKeyOrder: "Edytuj zamówienie",
    hideKeyOrder: "Gotowe",
    moveKeyUp: "Przesuń {{key}} w górę",
    moveKeyDown: "Przesuń {{key}} w dół",
    keyMoved: "{{key}} przesunięty na pozycję {{position}}",
    keyOrderSaveFailed:
      "Nie udało się zapisać kolejności kluczy. Poprzednie zamówienie jest nadal aktualne.",
    keyOrderUnavailable:
      "Zaktualizuj Amble na tym komputerze, aby zmienić kolejność klawiszy",
    keyOrderDraftScope: "Używany do nowych rozmów na tym urządzeniu",
    keyOrderAgentScope: "Użyte w tej rozmowie",
    keyCount: "klawisz {{count}}.",
    keyCountPlural: "klawisze {{count}}.",
    connectionCount: "{{count}} połączenie",
    connectionCountPlural: "{{count}} połączenia",
    searchKeysPlaceholder: "Szukaj kluczy...",
    noKeysMatch: "Żaden klucz nie pasuje do Twojego wyszukiwania",
    searchConnectionsPlaceholder: "Wyszukaj połączenia...",
    noConnectionsMatch: "Żadne połączenia nie pasują do Twojego wyszukiwania",
    automaticKeySwitching: "Automatyczne przełączanie kluczy",
    automaticAccountSwitching: "Automatyczne przełączanie kont",
    automaticAccountSwitchingHint:
      "Użyj następnego zalogowanego konta po przekroczeniu limitu wykorzystania lub niepowodzeniu logowania",
    automaticConnectionSwitching: "Automatyczne przełączanie",
    automaticConnectionSwitchingHint:
      "Użyj następnego konta lub klucza API po przekroczeniu limitu użycia lub niepowodzeniu uwierzytelnienia",
    automaticConnectionScope:
      "Zaloguj się do kont i kluczy API dla tego dostawcy",
    automaticAccountScope:
      "Zaloguj się na konta tylko dla tego dostawcy. Klucze API nie są dołączone.",
    noSharedAccountModels:
      "Konta te nie mają wspólnych modeli. Wybierz konto, aby korzystać z jego modeli.",
    switchingEmptyModels:
      "Dodaj połączenie, aby wybrać model automatycznego przełączania.",
    switchingRemovalHint:
      "Usunięcie z tej listy powoduje zachowanie połączenia.",
    automaticKeySwitchingHint:
      "Użyj następnego zapisanego klucza po przekroczeniu limitu szybkości lub awarii klucza",
    automaticKeysShort: "auto",
    searchSharedModelsPlaceholder: "Wyszukaj udostępnione modele...",
    turnOffAutomaticKeys: "Używaj tylko {{key}}.",
    sharedModels: "Udostępnione modele",
    noSharedModels:
      "Te klucze nie mają wspólnych modeli. Wybierz model z indywidualnego klucza lub zmień zapisane klucze w Connections.",
    automaticKeyScope:
      "Tylko zapisane klucze. Połączenia logowania nie są uwzględniane.",
  },
  providerCatalog: {
    title: "Dodaj dostawcę",
    search: "Dostawcy wyszukiwania",
    noProviders: "Nie znaleziono dostawców",
    clearSearch: "Wyczyść wyszukiwanie",
    actions: {
      add: "Dodaj",
      addProvider: "Dodaj {{provider}}",
      adding: "Dodawanie",
      installed: "Zainstalowane",
      cancel: "Anuluj",
      installInstructions: "Instrukcje instalacji",
      installInstructionsFor: "{{provider}} instrukcje instalacji",
    },
    types: {
      acp: "ACP",
    },
    errors: {
      unableToInstall: "Nie można zainstalować dostawcy",
    },
  },
  providerSelection: {
    defaultModel: "domyślny",
    selectModel: "Wybierz model",
    loading: "Załadunek...",
    error: "Błąd",
    unavailable: "Niedostępne",
    unknownError: "Nieznany błąd",
    readiness: {
      initialPromptRequired: "Wymagany jest monit początkowy",
      noProviders: "Brak dostępnych dostawców na wybranym hoście",
      modelDefaultsLoading: "Domyślne ustawienia modelu nadal się ładują",
      noModelAvailable: "Dla wybranego dostawcy nie jest dostępny żaden model",
      workspaceDirectoryNotFound: "Nie znaleziono katalogu obszaru roboczego",
      hostDisconnected: "Host nie jest podłączony",
    },
    notCheckedYet: "Jeszcze nie sprawdzono",
    checkingModels: "Sprawdzanie modeli…",
    failed: "nie powiodło się",
    notCheckedReason: "Nie zgłoszono jeszcze żadnych modeli.",
  },
  devices: {
    title: "Urządzenia",
    waysToConnect: "Sposoby łączenia",
    docs: "Dokumenty",
    docsAccessibility: "Otwórz dokumentację dotyczącą połączeń",
    relay: {
      title: "Przekaźnik",
      hint: "Bez konfiguracji, szyfrowane od początku do końca, zeskanuj kod QR.",
    },
    tailscale: {
      hint: "Bezpośrednio przez sieć ogonową wprowadź adres",
      unavailable: "Tailscale nie działa na tym hoście",
      install: "Zdobądź Tailscale",
      refresh: "Odśwież",
      refreshing: "Orzeźwiający...",
      waiting: "Oczekiwanie na uruchomienie Tailscale na tym hoście",
      alwaysOn:
        "Zawsze włączone, ponieważ ten host akceptuje już połączenia Tailscale.",
      socket: "Wyłączone, ponieważ ten host nasłuchuje na gnieździe lokalnym",
      launch: "Kontrolowane przez polecenie uruchamiające ten host",
      update: "Zaktualizuj tego hosta, aby używać Tailscale",
      updateDocs: "Jak zaktualizować",
      address: "Na telefonie z Tailscale dodaj hosta pod tym adresem",
      statusError: "Nie można sprawdzić Tailscale",
      turnOnError: "Nie można włączyć Tailscale",
      turnOffError: "Nie można wyłączyć Tailscale",
      confirmTitle: "Wyłączyć Tailscale?",
      confirmMessage:
        "To urządzenie jest połączone przez Tailscale i utraci połączenie z hostem.",
      confirmAction: "Wyłącz",
    },
    connected: {
      title: "Połączeni klienci",
      thisDevice: "To urządzenie",
      loading: "Ładowanie podłączonych klientów...",
      empty: "Brak podłączonych klientów",
      unavailable: "Nie można załadować podłączonych klientów",
      updateTitle:
        "Zaktualizuj tego hosta, aby wyświetlić podłączonych klientów",
      updateHint: "Ten host nie zgłasza jeszcze podłączonych klientów",
      permissionTitle: "Wymagane zarządzanie dostępem",
      permissionHint:
        "Twoja sesja nie ma uprawnień do przeglądania podłączonych klientów",
      errorTitle: "Nie można załadować podłączonych klientów",
    },
    hosts: {
      title: "Połączone hosty",
      inbound: "Przychodzące",
      outbound: "Wychodzące",
      unnamed: "Podłączony host",
      routedCount: "{{count}} trasowane",
      routedSession: "Trasowana sesja",
    },
    scopes: {
      fullAccess: "Pełny dostęp",
      readOnly: "Tylko do odczytu",
      countOne: "1 zakres",
      countOther: "{{count}} zakresy",
      none: "Brak",
    },
    transport: {
      local: "Lokalnie",
      tailscale: "Tailscale",
      relay: "Przekaźnik",
      hub: "Centrum",
      via: "Przez {{host}}",
      viaHost: "Za pośrednictwem hosta",
      direct: "Bezpośredni",
    },
    kind: {
      desktop: "Komputer",
      web: "Sieć",
      mobile: "Przenośny",
      hub: "Centrum",
      plugin: "Wtyczka",
      client: "Klient",
    },
    details: {
      permissions: "Uprawnienia",
      connected: "Połączono",
      lastSeen: "Ostatni w Internecie",
      status: "Stan",
      version: "Wersja",
      error: "Błąd",
    },
    status: {
      connecting: "Złączony",
      reconnecting: "Ponowne łączenie",
      offline: "Nieaktywny",
      disabled: "Wyłączony",
      error: "Błąd",
    },
    time: {
      justNow: "Właśnie",
      minutesAgo: "{{count}}m temu",
      hoursAgo: "{{count}}godz. temu",
      daysAgo: "{{count}}d temu",
    },
    relayPaidHint:
      "Premium i wyżej. Bezpłatne połączenia przez sieć lokalną lub Tailscale.",
  },
  pairing: {
    hostPassword: {
      title: "Hasło dla {{host}}",
      label: "Hasło hosta",
    },
    hostConfirmation: {
      title: "Połączyć się z tym hostem?",
      description:
        "Ten host będzie mógł uruchomić kod w tej aplikacji i połączyć się z innymi połączonymi hostami. Połącz się tylko wtedy, gdy go rozpoznasz.",
      descriptionChanged:
        "Ten link zmienia sposób łączenia się z tym hostem. Host będzie mógł uruchomić kod w tej aplikacji i połączyć się z innymi połączonymi hostami. Połącz się tylko wtedy, gdy go rozpoznasz.",
      hostLabel: "Gospodarz",
      fingerprintLabel: "Kluczowy odcisk palca",
      relayLabel: "Przekaźnik",
      connect: "Łączyć",
      savedHostLabel: "Zapisany gospodarz",
      keyChanged: {
        title: "Tożsamość hosta została zmieniona",
        description:
          "W tym łączu używany jest ten sam identyfikator hosta co „{{label}}”, ale inny klucz szyfrowania. Dzieje się tak, jeśli zresetujesz Amble na tym komputerze lub jeśli ktoś będzie próbował podszyć się pod Twojego hosta.",
        passwordNote:
          "Zastąpienie tożsamości usuwa wszelkie zapisane hasła dla tego hosta. Kontynuuj tylko wtedy, gdy samodzielnie zresetujesz tego hosta.",
        savedKeyLabel: "Zapisany klucz",
        newKeyLabel: "Nowy klucz",
        replace: "Zastąp tożsamość hosta",
      },
    },
    connectionMethods: {
      title: "Dodaj połączenie",
      direct: {
        title: "Bezpośrednie połączenie",
        description: "Sieć lokalna lub VPN.",
      },
      remoteSsh: {
        title: "Zdalny SSH",
        description: "Połącz się poprzez klienta stacjonarnego SSH.",
      },
      scanQr: {
        title: "Zeskanuj kod QR.",
        description: "Szyfrowane połączenie przekaźnikowe.",
      },
      pasteLink: {
        title: "Wklej link do parowania",
        description: "Szyfrowane połączenie przekaźnikowe.",
      },
      methodsLabel: "Metody połączenia",
      intentPrompt: "Kontynuuj pracę, łącząc się z Amble na innym komputerze.",
    },
    direct: {
      title: "Bezpośrednie połączenie",
      fields: {
        host: "Gospodarz",
        port: "Port",
        password: "Hasło",
        optional: "Fakultatywny",
        useSsl: "Użyj protokołu SSL",
        connectionUri: "Połączenie URI",
      },
      modes: {
        form: "Formularz",
        uri: "URI",
        uriOnlyLink: "Łącza parujące działają tylko jako URI",
      },
      passwordVisibility: {
        show: "Pokaż hasło",
        hide: "Ukryj hasło",
      },
      actions: {
        cancel: "Anuluj",
        connect: "Łączyć",
        connecting: "Złączony...",
      },
      errors: {
        hostRequired: "Host jest wymagany",
        invalidPort: "Port musi należeć do zakresu od 1 do 65535",
        invalidConnection: "Nieprawidłowe połączenie",
        failedTitle: "Połączenie nie powiodło się",
        failedToConnect: "Nie udało się połączyć z {{endpoint}}.",
        noAdditionalDetails: "{{detail}} (nie podano dodatkowych szczegółów)",
        timedOut:
          "Upłynął limit czasu połączenia. Sprawdź host/port i swoją sieć.",
        refused: "Połączenie odrzucone. Czy serwer działa pod tym adresem?",
        hostNotFound:
          "Nie znaleziono hosta. Sprawdź nazwę hosta i spróbuj ponownie.",
        hostUnreachable:
          "Host jest nieosiągalny. Sprawdź swoją sieć i zaporę sieciową.",
        tlsError:
          "Błąd TLS. Połączenia bezpośrednie korzystają z protokołu SSL tylko wtedy, gdy przed demonem znajduje się terminator TLS.",
        unableToConnect:
          "Nie można się połączyć. Sprawdź host/port i czy demon jest osiągalny.",
        details: "Szczegóły: {{detail}}",
      },
      helper: "Wprowadź adres serwera Amble.",
    },
    remoteSsh: {
      title: "Zdalny SSH",
      helper: "Połącz się z demonem Amble działającym na zdalnym hoście.",
      fields: {
        target: "SSH gospodarz",
        password: "Hasło demona",
        optional: "Fakultatywny",
      },
      passwordVisibility: {
        show: "Pokaż hasło",
        hide: "Ukryj hasło",
      },
      actions: {
        cancel: "Anuluj",
        connect: "Łączyć",
        connecting: "Złączony...",
      },
      errors: {
        targetRequired: "Wymagany jest host SSH.",
        invalidTarget: "Wprowadź prawidłowy adres ssh:// hosta",
        failedToConnect: "Nie można połączyć się przez SSH. {{detail}}",
      },
    },
    link: {
      title: "Wklej link do parowania",
      helper: "Wklej link parujący ze swojego serwera.",
      label: "Link do parowania",
      errors: {
        required: "Wklej link parujący (.../#offer=...)",
        missingOffer: "Link musi zawierać #offer=...",
        emptyOffer: "Ładunek oferty jest pusty",
        invalid: "Nieprawidłowy link do parowania",
        unableToPair: "Nie można sparować hosta",
      },
      alert: {
        failedTitle: "Parowanie nie powiodło się",
      },
      actions: {
        cancel: "Anuluj",
        pair: "Para",
        pairing: "Łączenie w pary...",
      },
    },
    scan: {
      title: "Skanuj QR",
      webUnavailableTitle: "Niedostępne w internecie",
      webUnavailableBody:
        "QR skanowanie nie jest obsługiwane w wersji internetowej. Zamiast tego użyj opcji „Wklej link”.",
      backToSettings: "Powrót do Ustawień",
      cameraPermissionTitle: "Pozwolenie na kamerę",
      cameraPermissionBody:
        "Zezwól na dostęp kamery do skanowania kodu parowania QR z demona.",
      grantPermission: "Udziel pozwolenia",
      pairing: "Łączenie w pary...",
      unableToPair: "Nie można sparować hosta",
      errorTitle: "Błąd",
      notAmbleCode: "Ten kod QR nie jest kodem parowania Amble.",
      invitationFailed:
        "Nie udało się przyjąć tego zaproszenia. Sprawdź, czy jest aktualny i spróbuj ponownie.",
    },
    device: {
      loadingOffer: "Ładowanie oferty parowania...",
      failedToLoadOffer: "Nie udało się załadować oferty parowania.",
      relayDisabled:
        "Przekaźnik nie jest włączony. Włącz przekaźnik, aby sparować urządzenie.",
      enableTitle: "Włączyć przekaźnik?",
      enableDescription:
        "Przekaźnik pozwala temu urządzeniu łączyć się z dowolnego miejsca. Ruch parowania jest szyfrowany od końca do końca.",
      relayDocs: "Jak działa przekaźnik",
      relayDocsAccessibility: "Przeczytaj jak działa przekaźnik Amble.",
      enableRelay: "Włącz przekaźnik",
      enablingRelay: "Włączanie...",
      notNow: "Nie teraz",
      directConnectionHint:
        "Bez przekaźnika połącz się bezpośrednio przez TCP, Tailscale lub inną sieć VPN. Nie utworzono kodu QR.",
      tailscaleDocs: "Skonfiguruj Tailscale",
      tailscaleDocsAccessibility:
        "Przeczytaj, jak połączyć się przez Tailscale",
      updateRequired:
        "Zaktualizuj hosta, aby włączyć przekaźnik z Amble Desktop.",
      unavailable: "Oferta parowania niedostępna.",
      hint: "Zeskanuj ten kod QR za pomocą Amble na swoim telefonie lub skopiuj poniższy link.",
      securityWarning:
        "Traktuj ten link parowania jak hasło. Każdy, kto go posiada, może uzyskać dostęp do tego demona.",
      qrUnavailable: "QR kod niedostępny.",
      qrAccessibility: "Kod parowania QR.",
      retry: "Spróbuj ponownie",
      copy: "Kopiuj",
      copied: "Skopiowano",
    },
  },
  realtimeVoice: {
    actions: {
      mute: "Wycisz głos w czasie rzeczywistym",
      unmute: "Wyłącz wyciszenie głosu w czasie rzeczywistym",
      stop: "Zatrzymaj głos w czasie rzeczywistym i przerwij skręt",
    },
  },
  rewind: {
    tooltip: "Przewiń do tej wiadomości",
    warning: "Tej akcji nie można cofnąć",
    actions: {
      conversation: "Przewiń rozmowę",
      files: "Przewiń pliki",
      both: "Przewiń rozmowę i pliki",
    },
    errors: {
      failed: "Nie udało się przewinąć agenta",
    },
    scopeWarning:
      "Można przywrócić tylko zmiany zapisane przez tego agenta. Polecenia i inne zmiany mogą pozostać.",
    descriptions: {
      conversation:
        "Wróć do tej wiadomości. Bieżące pliki pozostają bez zmian.",
      files:
        "Przywróć prześledzone zmiany w pliku do tego momentu. Czat pozostaje taki, jaki jest.",
      both: "Wróć do tej wiadomości i przywróć prześledzone zmiany w pliku.",
    },
    review: "Przejrzyj zmiany",
    reviewHint: "Przed podjęciem decyzji, co zachować, zobacz edytowane pliki",
  },
  diffViewer: {
    empty: "Brak zmian do wyświetlenia",
  },
  serviceUrl: {
    title: "Otwórz łącze",
    message: "Otworzyć {{url}}?",
    inPaseo: "W Amble",
    externalBrowser: "Przeglądarka zewnętrzna",
    dontAskAgain: "Nie pytaj ponownie",
  },
  downloads: {
    requestTokenFailed: "Nie udało się zażądać tokena pobierania.",
    hostUnavailable: "Host pobierania jest niedostępny.",
    cancelled: "Pobieranie zostało anulowane.",
    failed: "Nie udało się pobrać pliku.",
    httpFailed:
      "Komputer nie mógł wysłać pliku (HTTP {{status}}). Spróbuj pobrać ponownie. (FILE_DOWNLOAD_HTTP_FAILED)",
    shareFile: "Udostępnij plik",
    shareFileNamed: "Udostępnij {{fileName}}",
    saveOrShare: "Zapisz lub udostępnij",
    readyToShare: "Gotowy do zapisania lub udostępnienia",
    shareFailed:
      "Nie można udostępnić pliku. Spróbuj ponownie lub pobierz ponownie. (DOWNLOAD_SHARE_FAILED)",
    open: "Otwórz",
    showInFolder: "Pokaż w folderze",
    openFailed:
      "Nie można otworzyć zapisanego pliku. Spróbuj ponownie lub pokaż go w swoim folderze. (POBIERZ_OPEN_FAILED)",
    revealFailed:
      "Nie można wyświetlić zapisanego pliku. Spróbuj ponownie. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle:
      "Pobieranie przez przekaźnik nie zostało jeszcze skonfigurowane",
    relayWarningMessage:
      "Połącz się bezpośrednio z tym komputerem, a następnie spróbuj pobrać ponownie. Żaden plik nie został pobrany.",
    directRequired:
      "Połącz się bezpośrednio z tym komputerem, a następnie spróbuj pobrać ponownie. Pobieranie plików Relay nie jest jeszcze dostępne. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "Połączenie z komputerem uległo zmianie. Spróbuj pobrać ponownie. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "To urządzenie nie może otworzyć arkusza zapisu ani udostępniania. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    browserStarted: "Pobierz wysłany do Twojej przeglądarki",
  },
  menu: {
    backdrop: "Tło menu",
  },
  subagents: {
    parent: {
      backToParent: "Powrót do rodzica",
      backTo: "Powrót do {{label}}",
      parentAgent: "Agent rodzicielski",
      openParent: "Otwórz rodzica",
      parent: "Roślina mateczna",
    },
    title: "Subagenci",
    pillLabelOne: "1 subagent",
    pillLabelMany: "{{count}} podagenci",
    pillLabelWorking: "{{count}} działa",
    pillLabelFailed: "{{count}} nie powiodło się",
    pillLabelNeedsInputOne: "1 wymaga wprowadzenia",
    pillLabelNeedsInputMany: "{{count}} wymaga wprowadzenia danych",
    pillLabelReadyToReview: "{{count}} gotowy do sprawdzenia",
    detachAction: "Odłącz {{label}}",
    detachTooltip: "Odłącz subagenta",
    archiveAction: "Archiwum {{label}}",
    archiveTooltip: "Archiwum subagenta",
    archiveFinishedAction: "Archiwizuj gotowych subagentów",
    archiveFinishedRetry: "Ponów próbę ({{failed}}/{{total}})",
    pillLabelWorkingOne: "Działa 1 subagent",
    pillLabelCompactRunning: "{{count}} działa",
    pillLabelCompactDone: "{{count}} zrobione",
    rowStateRunning: "W trakcie",
    rowStateNeedsInput: "wymaga wkładu",
    rowStateReadyToReview: "gotowy do przeglądu",
    rowStateFailed: "nie powiodło się",
    modelNotReported: "Model nie został zgłoszony",
    modelNotReportedExplanation: "Dostawca nie zgłosił modelu dla tej tury.",
    rowModelAccessibility: "model {{model}}",
    parentSubagentAction: "Wróćmy do nadrzędnego subagenta",
    parentAgentAction: "Wracając do rozmowy z rodzicami",
  },
  panels: {
    renderError: {
      title: "Nie można wyświetlić tego panelu",
    },
    draft: {
      newAgent: "Nowy agent",
      creatingAgent: "Tworzenie agenta",
    },
    file: {
      filePanels: {
        pickerTitleExtension: "Otwórz pliki .{{extension}} za pomocą",
        pickerTitleFilename: "Otwórz {{filename}} za pomocą",
        dontAskAgain: "Nie pytaj mnie więcej",
        use: "Użyj",
        openWith: "Otwórz za pomocą…",
        alwaysUseExtension: "Zawsze używaj dla .{{extension}}",
        alwaysUseFilename: "Zawsze używaj dla {{filename}}",
        option: "{{title}} — {{owner}}",
        builtin: {
          owner: "Amble",
          markdown: "Markdown",
          html: "HTML",
          image: "Obraz",
          source: "Źródło",
          pdf: "PDF",
          office: "Dokument biurowy",
          apple: "Dokument Apple",
          spreadsheet: "Arkusz kalkulacyjny",
          ebook: "Książka elektroniczna",
          archive: "Archiwizuj",
        },
      },
      directoryMissing: "Nie znaleziono katalogu obszaru roboczego.",
      loading: "Ładowanie pliku...",
      noPreview: "Brak podglądu",
      binaryPreviewUnavailable: "Podgląd binarny niedostępny",
      tooLargeToDisplay: "Ten plik jest zbyt duży, aby go wyświetlić",
      documentUnsupported:
        "{{type}} plików nie może zostać wyświetlonych na tym urządzeniu",
      failedToLoad: "Nie udało się załadować pliku",
      notFound: "Nie znaleziono pliku",
      failedToLoadPreview: "Nie udało się załadować podglądu pliku",
      editor: {
        preview: "Zapowiedź",
        source: "Źródło",
        fileSize: "Rozmiar pliku {{size}}",
        lines: "{{count}} linie",
        editorStatus: "Status redaktora {{status}}",
        unsavedChanges: "Niezapisane zmiany",
        saving: "Oszczędność...",
        saveFailed: "Zapisywanie nie powiodło się",
        changedOnDisk: "Zmieniono na dysku",
        vimMode: "Tryb Vima {{mode}}",
        cursor: "Linia {{line}}, kolumna {{column}}",
        deletedTitle: "Plik usunięty z dysku",
        preservedDescription: "Otwarta kopia zostaje zachowana.",
        conflictDescription:
          "Bufor lokalny został zachowany. Wybierz wersję, którą chcesz zachować.",
        overwrite: "Przepisać",
        reload: "Przeładować",
        reloadTitle: "Załadować ponownie z dysku?",
        reloadMessage: "Zmiany lokalne zostaną utracone.",
        saved: "Zapisano",
        checkFailedTitle: "Nie można sprawdzić pliku na dysku",
        compareVersions: "Porównaj wersje",
        hideComparison: "Ukryj porównanie",
        versionOriginal: "Oryginał (ostatnio załadowany)",
        versionOnComputer: "Na tym komputerze",
        versionYourDraft: "Twoja niezapisana wersja robocza",
      },
      videoLocalOnly:
        "Odtwarzanie wideo jest niedostępne w przypadku połączeń zdalnych. Otwórz go na hoście lub połącz się przez sieć LAN.",
      pdf: {
        download: "Pobierać",
        options: "Opcje",
        continuous: "Ciągłe przewijanie",
        single: "Pojedyncza strona",
        print: "Wydrukować",
        preparingPrint: "Przygotowywanie pliku PDF do druku…",
        printFailed:
          "Nie można wydrukować tego pliku PDF. Pobierz i wydrukuj w aplikacji PDF.",
        zoom: "Brzęczenie",
        title: "Czytnik PDF",
        previous: "Poprzednia strona",
        next: "Następna strona",
        page: "Strona",
        zoomIn: "Powiększ",
        zoomOut: "Pomniejsz",
        fit: "Dopasuj szerokość",
        failed:
          "Nie można wyświetlić tego pliku PDF. Spróbuj go pobrać i otworzyć w aplikacji PDF.",
        password: "Hasło PDF",
        unlock: "Otwórz PDF",
        wrongPassword: "Nieprawidłowe hasło. Spróbuj ponownie.",
        unavailable:
          "Ten komputer nie wysłał zawartości pliku PDF. Pobierz plik lub zaktualizuj Amble na tym komputerze.",
      },
      videoPlayerLabel: "Odtwarzacz wideo dla {{filename}}",
    },
    files: {
      label: "Pliki",
      subtitle: "Pliki obszaru roboczego",
      tooltip: "Przeglądaj pliki obszaru roboczego",
      chooseFile: "Wybierz plik",
    },
    pullRequest: {
      label: "Pociągnij żądanie",
      subtitle: "Wyciągnij szczegóły żądania",
      emptyTitle: "Nie ma jeszcze żądania ściągnięcia",
      emptyDescription:
        "Utwórz żądanie ściągnięcia dla tej transakcji, aby zobaczyć jej szczegóły tutaj.",
    },
    diff: {
      changesLabel: "Zmiany",
      diffLabel: "Różnica",
      changesSubtitle: "Różnica drzewa roboczego",
      commitSubtitle: "Zatwierdź różnicę",
      uncommittedSubtitle: "Niezatwierdzone zmiany",
      baseSubtitle: "W porównaniu z {{baseRef}}",
      directoryMissing: "Nie znaleziono katalogu obszaru roboczego.",
      empty: "Żadnych zmian",
      loadError: "Nie udało się załadować pliku różnicowego",
      capabilityMissing:
        "Zaktualizuj hosta, aby wyświetlić różnice zatwierdzeń.",
    },
    repository: {
      currentRepository: "Aktualne repozytorium",
      repositoryViews: "Widoki repozytorium",
      fetchRemote: "Pobierz {{remote}}",
      openRepositoryIn: "Otwórz repozytorium w {{target}}",
      openIn: "Otwórz w {{target}}",
      noLocalChanges: "Żadnych lokalnych zmian",
      selectChangedFile: "Wybierz zmieniony plik",
      cleanWorktreeHint:
        "W tym drzewie roboczym nie ma niezatwierdzonych zmian. Wybierz, co robić dalej.",
      reviewFilesHint:
        "Wybierz plik po lewej stronie, aby przejrzeć zmiany robocze i etapowe.",
      reviewBranch: "Przejrzyj tę gałąź",
      viewRepositoryFiles: "Wyświetl pliki w swoim repozytorium",
      openRepositoryOnGitHub: "Otwórz stronę repozytorium na GitHub",
      viewOnGitHub: "Zobacz na GitHub",
      gitToolsLabel: "Git narzędzia",
      gitTools: {
        "500": "/500",
        desktopFilter: "Filtr",
        desktopFilterLabel: "Filtruj zmienione pliki",
        desktopFilesCount: "{{count}} zmienił pliki",
        desktopFilterEmpty: "Żaden plik nie pasuje do tego filtra.",
        desktopSummary: "Podsumowanie (wymagane)",
        desktopCommitOptions: "Zatwierdź opcje",
        desktopCommitBranch: "Zaangażuj się w {{branch}}",
        desktopNoChanges: "Żadnych lokalnych zmian",
        metadataScanLimit:
          "Git metadane są zbyt duże, aby można je było bezpiecznie przeskanować. Na wybranym komputerze uruchom `git maintenance run` w tym repozytorium (lub przenieś duże dane narzędzia z folderu .git), a następnie spróbuj ponownie.",
        maintenanceOptimize: "Zoptymalizuj repozytorium",
        maintenanceOrTerminal:
          "Lub uruchom to w terminalu na wybranym komputerze:",
        maintenanceCopyCommand: "Kopiuj polecenie",
        maintenanceReviewTitle: "Zoptymalizować to repozytorium?",
        maintenanceReviewBody:
          "Gałęzie, znaczniki, skrytki, historia i pliki drzewa roboczego nie są usuwane. Możesz to zatrzymać w dowolnym momencie.",
        maintenanceConfirm: "Uruchom konserwację",
        maintenanceNotNow: "Nie teraz",
        maintenancePlanning: "Sprawdzam repozytorium…",
        maintenanceRunning: "Optymalizacja… krok {{current}} z {{total}}",
        maintenanceStop: "Zatrzymaj",
        maintenanceDone:
          "Zoptymalizowany. Wpisy {{before}} → {{after}}. Ładuję ponownie…",
        maintenanceFailed:
          "Konserwacja nie została zakończona. Nic nie zostało usunięte. Spróbuj ponownie lub uruchom polecenie w terminalu.",
        maintenanceCancelled:
          "Konserwacja zatrzymana. Nic nie zostało usunięte.",
        maintenanceUnavailable:
          "Optymalizacja nie jest dostępna dla tego repozytorium lub komputera.",
        maintenancePruneNote:
          "git worktree Prune usuwa rejestrację połączonych drzew roboczych, których folderu brakuje. Żadne pliki drzewa roboczego nie są usuwane, a gałęzie pozostają.",
        maintenancePruneCount:
          "Połączone drzewa robocze z brakującym folderem: {{count}}. git worktree Prune usuwa tylko ich rejestrację; żadne pliki drzewa roboczego nie są usuwane, a gałęzie pozostają.",
        maintenanceSkippedNote:
          "Krok, który nie dotyczył tego repozytorium, został pominięty.",
        localProtectionProtectedReason:
          "Ten lokalny oddział jest chroniony. Poproś osobę z pełnym dostępem o sprawdzenie ochrony przed usunięciem lub zmianą nazwy.",
        localProtectionUnknownReason:
          "Ten oddział lokalny wymaga wyraźnej, niezabezpieczonej decyzji od osoby z pełnym dostępem przed usunięciem lub zmianą nazwy.",
        localProtectionStale:
          "Zmieniono ochronę lokalnego oddziału. Sprawdź ponownie przed kolejną wymianą.",
        localProtectionUnavailable:
          "Ochrona oddziału lokalnego jest niedostępna. Sprawdź wybrany komputer i projekt, a następnie sprawdź ponownie.",
        localProtectionOwner:
          "Tylko osoby z pełnym dostępem mogą zarządzać ochroną lokalnego oddziału.",
        localProtectionUnknownResult:
          "Wynik zmiany zabezpieczenia jest nieznany. Przed kolejną zmianą sprawdź lokalne zabezpieczenie.",
        localProtectionBranchUnknownResult:
          "Wynik zmiany oddziału nie jest znany. Odśwież i sprawdź lokalne oddziały przed kolejną zmianą.",
        localProtectionTitle: "Ochrona oddziałów lokalnych",
        localProtectionHelp:
          "Decyzje dotyczące pełnego dostępu dotyczą lokalnego usunięcia i zmiany nazwy w tym projekcie. Zdalna ochrona jest zarządzana oddzielnie.",
        localProtectionRef: "Pełny numer oddziału lokalnego",
        localProtectionInspect: "Sprawdź lokalne zabezpieczenie",
        localProtectionRetry:
          "Przed kolejną zmianą sprawdź ponownie lokalne zabezpieczenie.",
        localProtectionSave: "Oszczędzaj ochronę lokalnego oddziału",
        localProtectionEffect:
          "Oznacz {{ref}} w projekcie {{project}} jako {{status}}. Chronione lub nieznane decyzje blokują lokalne usuwanie i zmianę nazwy, w tym zmianę nazwy na tę nazwę.",
        remoteCleanupTitle: "Połączone czyszczenie oddziałów zdalnych",
        remoteCleanupDelete: "Wyczyść scalony oddział zdalny",
        remoteCleanupHelp:
          "Wybierz jeden oddział i bazę na tym samym pilocie. Oczyszczanie wymaga jawnej, niechronionej decyzji i lokalnie dostępnych zatwierdzeń potwierdzających, że gałąź została połączona z tą bazą.",
        remoteCleanupBase: "Pełna zdalna baza oddziału nr ref",
        remoteCleanupExample: "Na przykład refs/heads/main",
        remoteCleanupInspect: "Sprawdź scalony oddział zdalny",
        remoteCleanupReview: "Przejrzyj zdalne czyszczenie gałęzi",
        remoteCleanupRetry:
          "Przed kolejnym czyszczeniem sprawdź ponownie gałąź i podstawę.",
        remoteCleanupEffect:
          "Usuń {{ref}} ({{oid}}), połączono z {{baseRef}} ({{baseOid}}), ze zdalnego {{remote}}, miejsca docelowego {{destination}}, w ramach niezabezpieczonej zasady {{revision}}. Gałąź podstawowa, gałęzie lokalne i pliki zostają zachowane.",
        remoteCleanupReady:
          "Oddział ten zostaje połączony z wybraną zdalną bazą.",
        remoteCleanupNotMerged:
          "Nie udowodniono, że ta gałąź jest połączona z wybraną odległą bazą.",
        remoteCleanupObjects:
          "Obiekty zatwierdzeń są niedostępne lokalnie. Sprawdź ponownie po uzyskaniu wymaganych zatwierdzeń za pomocą istniejącego przepływu pracy pobierania.",
        remoteCleanupBaseAbsent: "Brakuje zdalnej gałęzi bazowej.",
        remoteCleanupSameBase: "Oddział kandydujący nie może być własną bazą.",
        remoteDeletionTitle: "Zdalne usuwanie oddziałów",
        remoteDeletionDelete: "Usuń oddział zdalny",
        remoteDeletionHelp:
          "Można usunąć tylko wyraźnie niezabezpieczoną gałąź w tym dokładnie zdalnym miejscu docelowym.",
        remoteDeletionInspect: "Sprawdź usunięcie oddziału zdalnego",
        remoteDeletionReview: "Przejrzyj usuwanie oddziałów zdalnych",
        remoteDeletionRetry:
          "Sprawdź ponownie tę zdalną gałąź przed ponownym usunięciem.",
        remoteDeletionAbsent: "Oddział zdalny jest nieobecny.",
        remoteDeletionEffect:
          "Usuń {{ref}} ({{oid}}) ze zdalnego {{remote}}, miejsca docelowego {{destination}}, w ramach niezabezpieczonej zasady {{revision}}. Spowoduje to usunięcie tylko gałęzi zdalnej. Lokalne gałęzie i pliki zostają zachowane.",
        remoteTagProtectionTitle: "Zdalna ochrona tagów",
        remoteTagProtectionHelp:
          "Decyzje dotyczące tagów dotyczą tego zdalnego miejsca docelowego i pełnego ref. tagu. Decyzje oddziałowe nie przyznają żadnych uprawnień do tagów.",
        remoteTagProtectionSave: "Zapisz zdalną ochronę tagów",
        remoteTagProtectionRetry:
          "Sprawdź ponownie ten zdalny tag przed kolejną zmianą zabezpieczenia.",
        remoteTagProtectionEffect:
          "Oznacz {{ref}} ({{oid}}) na pilocie {{remote}}, miejscu docelowym {{destination}}, jako {{status}}. Zmienia to ochronę tagu tylko dla tego miejsca docelowego i zachowuje tag zdalny.",
        remoteTagDeletionTitle: "Zdalne usunięcie tagu",
        remoteTagDeletionDelete: "Usuń zdalny tag",
        remoteTagDeletionHelp:
          "Można usunąć tylko wyraźnie niezabezpieczony tag w tym konkretnym zdalnym miejscu docelowym.",
        remoteTagDeletionInspect: "Sprawdź zdalne usunięcie tagu",
        remoteTagDeletionReview: "Przejrzyj zdalne usuwanie tagów",
        remoteTagDeletionRetry:
          "Sprawdź ponownie ten zdalny tag przed ponownym usunięciem.",
        remoteTagDeletionAbsent: "Brak tagu zdalnego.",
        remoteTagDeletionEffect:
          "Usuń {{ref}} ({{oid}}) ze zdalnego {{remote}}, miejsca docelowego {{destination}}, w ramach niezabezpieczonej zasady {{revision}}. Spowoduje to usunięcie tylko wybranego zdalnego tagu. Lokalne znaczniki i pliki zostają zachowane.",
        remoteTagDeletionAcknowledge:
          "Rozumiem, że powoduje to usunięcie wybranego zdalnego tagu.",
        remoteProtectionTitle: "Zdalna ochrona oddziałów",
        remoteProtectionHelp:
          "Decyzje dotyczą tego odległego miejsca docelowego i pełnego numeru oddziału. Decyzje oddziałów lokalnych nie przyznają żadnych uprawnień zdalnych.",
        remoteProtectionRef: "Pełny numer oddziału zdalnego",
        remoteProtectionExample: "Na przykład refs/heads/topic",
        remoteProtectionDecision: "Decyzja o ochronie",
        remoteProtectionUnknown: "Nieznana ochrona",
        remoteProtectionProtected: "Chroniony",
        remoteProtectionUnprotected: "Bezbronny",
        remoteProtectionObserved: "Zaobserwowana ochrona: {{status}}",
        remoteProtectionInspect: "Sprawdź zdalną ochronę",
        remoteProtectionReview: "Przejrzyj zmianę dotyczącą ochrony",
        remoteProtectionRetry:
          "Sprawdź ponownie pilota przed kolejną zmianą zabezpieczenia.",
        remoteProtectionSave: "Zapisz zdalną ochronę",
        remoteProtectionEffect:
          "Oznacz {{ref}} ({{oid}}) na pilocie {{remote}}, miejscu docelowym {{destination}}, jako {{status}}. Zmienia to ochronę tylko dla tego miejsca docelowego i zachowuje zdalną gałąź.",
        tagPublishTitle: "Opublikuj tag",
        tagPublishHelp:
          "Przed przejrzeniem publikacji sprawdź wybranego pilota. Istniejące zdalne tagi zostaną zachowane.",
        tagPublishRemote: "Zdalna nazwa",
        tagPublishRef: "Pełny tag ref",
        tagPublishExample: "Na przykład refs/tags/v1.0.0",
        tagPublishInspect: "Sprawdź zdalny tag",
        tagPublishReview: "Przejrzyj publikację",
        tagPublishScope: "Zdalna publikacja tagów",
        tagPublishRetry: "Sprawdź ponownie przed kolejną próbą publikacji.",
        tagPublishEffect:
          "Opublikuj {{ref}} ({{oid}}) na zdalnym {{remote}}. Spowoduje to skontaktowanie się z pilotem i utworzenie tam tego znacznika.",
        readHistory: "Przeczytaj historię",
        showBlame: "Pokaż winę",
        compareChanges: "Porównaj zmiany",
        baseReference: "Bazowe odniesienie",
        headReference: "Odniesienie do głowy",
        optionalReference: "Odniesienie (opcjonalnie)",
        filePath: "Ścieżka pliku",
        optionalFilePath: "Ścieżka pliku (opcjonalnie)",
        firstLine: "Pierwsza linia",
        lineCountBound: "Liczba linii (do 200)",
        followFileRenames: "Śledź zmiany nazw plików",
        followRenames: "Śledź zmiany nazw",
        followingRenames: "Po zmianach nazw",
        renamesNotFollowed: "Zmiany nazw nie są przestrzegane",
        compareReadOnlyExplanation:
          "Porównaj zmiany od wspólnego przodka do Głowy. Spowoduje to odczytanie repozytorium bez zmiany gałęzi lub plików.",
        readConnectRequired:
          "Połącz się z komputerem obsługującym z dostępem do tego obszaru roboczego, aby przeczytać szczegóły repozytorium.",
        readOffline:
          "Nieaktywny. Wyświetlanie szczegółów załadowanego wcześniej repozytorium.",
        readDenied:
          "Te szczegóły repozytorium nie są dostępne przy Twoim dostępie.",
        readUnsupported:
          "Ten komputer nie obsługuje tych szczegółów repozytorium.",
        readFailed: "Nie można załadować szczegółów repozytorium.",
        readLoading: "Ładowanie szczegółów repozytorium…",
        rootComparison: "W porównaniu z pustym drzewem",
        firstParentComparison: "W porównaniu z rodzicem 1 (pierwszym rodzicem)",
        selectedParentComparison: "W porównaniu z rodzicem {{parent}}",
        compareParent: "Porównaj z rodzicem",
        chooseParent: "Wybierz rodzica",
        binary: "Dwójkowy",
        historyOfFile: "Historia tego pliku",
        blameAtCommit: "Wiń za to popełnienie",
        noCommitComparisonChanges: "Brak zmian w plikach w tym porównaniu.",
        backToBranches: "‹ Gałęzie",
        mergeBaseComparison:
          "Zmiany w {{head}} od podstawy połączenia {{base}}",
        showingChangedFiles: "Wyświetlanie {{count}} zmienionych plików",
        noComparisonChanges: "Dla tego porównania nie zwrócono żadnych zmian.",
        continueOlderResults: "Przejdź do starszych wyników",
        loadMore: "Załaduj więcej",
        noMoreResults: "Nie zwrócono więcej wyników.",
        retainedWindowFull:
          "To zachowane okno jest pełne. Kontynuuj bezpośrednio do następnych wyników; wybrana przez Ciebie praca pozostanie zaznaczona.",
        perPathComparison:
          "Porównanie według ścieżki; łączna poprawka zmiany nazwy nie jest wyświetlana.",
        structuredDiffUnavailable:
          "Strukturalna różnica tego pliku jest niedostępna na tym komputerze.",
        backToCommit: "Powrót do zatwierdzenia",
        backToBlame: "Powrót do winy",
        blameProvenance: "Wina · {{path}} @ {{oid}}",
        noLinesInRange: "Brak linii w tym zakresie.",
        previousLines: "Poprzednie linie",
        loadNextLines: "Załaduj kolejne linie",
        searchLoadedCommits: "Wyszukaj załadowane zatwierdzenia",
        searchHistory: "Historia wyszukiwania",
        clearSearch: "Wyczyść wyszukiwanie",
        showingLoadedCommits:
          "Wyświetlanie {{count}} zatwierdzeń. Wyszukiwanie obejmuje tylko załadowane zatwierdzenia.",
        noMatchingLoadedCommits: "Brak pasujących załadowanych zatwierdzeń.",
        continueOlderCommits: "Kontynuuj starsze zatwierdzenia",
        nativeDetailsUpdateRequired:
          "Ten komputer wymaga aktualizacji, aby wyświetlać szczegóły zatwierdzeń natywnych.",
        compareWithCurrentBranch: "Porównaj z obecnym oddziałem…",
        followNeedsPath:
          "Wybierz ścieżkę pliku przed wykonaniem kolejnych zmian nazw.",
        invalidBlameRange:
          "Wprowadź ścieżkę i zakres linii liczb całkowitych składający się z maksymalnie 200 linii.",
        invalidCompareRefs: "Wprowadź dwa prawidłowe Git referencje.",
        invalidHistoryRefPath:
          "Wprowadź prawidłowe odwołanie Git i ścieżkę względną repozytorium.",
        continueHistoryWindow:
          "Przejdź do następnego okna zachowanej historii.",
        continueComparisonWindow:
          "Przejdź do następnego zachowanego okna porównania.",
        selectLines: "Wybierz linie",
        lineSelectionLimit:
          "Wybierz maksymalnie 1000 zmienionych wierszy na operację.",
        selectedPatchTooLarge:
          "Ten wybór jest zbyt duży, aby go zastosować. Wybierz mniej zmienionych linii.",
        finishSelecting: "Zakończ wybieranie",
        selectChangedLine: "Wybierz {{kind}} linię {{line}}",
        stageSelectedLines: "Etap wybranych linii",
        unstageSelectedLines: "Usuń scenę z wybranych linii",
        discardFile: "Odrzuć plik…",
        discardSelectedLinesLabel: "Odrzuć wybrane linie…",
        discardSelectedLines: "Odrzuć wybrane linie",
        discardWorkingFileChanges: "Odrzuć zmiany w plikach roboczych",
        deleteUntrackedFile: "Usuń nieśledzony plik",
        permanentDeleteUntrackedFile:
          "Trwale usuń nieśledzony plik {{path}}. Git nie ma zapisanej wersji do odzyskania. Żadne katalogi nie są usuwane rekurencyjnie.",
        restoreWorkingFromIndex:
          "Przywróć {{path}} z bieżącego indeksu. Zmiany etapowe pozostają nienaruszone; niezatwierdzone robocze zmiany w tym pliku zostaną utracone.",
        untrackedDeleteAcknowledgement:
          "Rozumiem, że ten nieśledzony plik zostanie trwale usunięty i nie będzie można go odzyskać z Git.",
        untrackedLinesAcknowledgement:
          "Rozumiem, że zaznaczony tekst w tym nieśledzonym pliku zostanie trwale usunięty i nie będzie można go odzyskać z Git.",
        discardSelectedLinesMessage:
          "Plik: {{path}}. Wybrane linie: {{count}}. Odrzuć te zmiany robocze. Niezaznaczony tekst roboczy i zmiany etapowe pozostają nienaruszone. Tutaj nie można tego cofnąć.",
        selectedLinesCount: "Wybrane linie: {{count}}",
        selectChangedLinesHint:
          "Wybierz zmienione linie, aby wybrać akcję. Linie kontekstu są tylko do odczytu.",
        clearLineSelection: "Wyczyść wybór",
        conflictDiscardUnavailable:
          "Opcja Odrzuć nie jest dostępna w przypadku plików będących w konflikcie.",
        lineSelectionUnavailable:
          "Wybór linii jest niedostępny dla tej różnicy. Użyj obsługiwanych akcji dotyczących plików lub porcji.",
        nativeOperationUnsupported:
          "Ten komputer Amble nie obsługuje tej Git operacji. Zaktualizuj i odśwież.",
        staleDiffRecovery:
          "Ta różnica uległa zmianie. Odśwież i przejrzyj go przed ponownym wybraniem linii.",
        invalidLineRecovery:
          "Wybrane linie nie odpowiadają już tej różnicy. Odśwież i wybierz je ponownie.",
        unsupportedLineRecovery:
          "Operacje liniowe są niedostępne dla tej różnicy. Użyj obsługiwanej akcji na poziomie pliku.",
        unmergedPathRecovery:
          "Wybór linii i odrzucanie są niedostępne w przypadku plików będących w konflikcie. Otwórz plik, aby go rozwiązać.",
        destructiveConfirmationRequired:
          "Przejrzyj i potwierdź tę destrukcyjną operację przed ponowną próbą.",
        branchActionsAccessibility: "Działania dla oddziału {{name}}",
        stashActionsAccessibility: "Akcje dla skrytki {{index}}",
        remoteActionsAccessibility: "Akcje dla pilota {{name}}",
        operationMerge: "Łączyć",
        operationRebase: "Zmień bazę",
        operationCherryPick: "Czereśnie",
        operationRevert: "Odwracać",
        networkOwnerRequired:
          "Tylko osoby z pełnym dostępem mogą zarządzać pilotami lub pobierać za pomocą natywnych narzędzi Git.",
        accessDenied:
          "Odmowa dostępu do tego repozytorium. Sprawdź dostęp do projektu wybranego komputera.",
        repositoryChangedRetry:
          "Repozytorium uległo zmianie. Odśwież i przejrzyj bieżący stan przed ponowną próbą.",
        repositoryReadChanged:
          "Repozytorium zmieniło się podczas odczytu. Odśwież, aby załadować spójną migawkę.",
        workspaceChangedRetry:
          "Ten obszar roboczy uległ zmianie. Odśwież i sprawdź wybrany obszar roboczy przed ponowną próbą.",
        cleanTreeRequired:
          "Zatwierdź lub schowaj niedokończone zmiany przed rozpoczęciem tej operacji.",
        unresolvedConflictsRecovery:
          "Rozwiąż i zaaranżuj każdy konflikt przed kontynuowaniem.",
        continueRequired:
          "Użyj Kontynuuj dla bieżącej operacji Git zamiast tworzyć zwykłe zatwierdzenie.",
        repositoryOutputLimit:
          "Dane wyjściowe repozytorium są za duże dla tego widoku. Użyj mniejszego wyboru plików lub istniejącego widoku zmian.",
        noMatchingOperation:
          "Operacja Git została zmieniona lub została już zakończona. Odśwież przed kontynuowaniem.",
        repositoryRootRequired:
          "Aby uruchamiać natywne narzędzia Git, ten obszar roboczy musi korzystać z zatwierdzonego katalogu głównego repozytorium.",
        hostUpdateRequired:
          "Amble tego komputera wymaga aktualizacji, aby móc korzystać z rodzimych narzędzi Git.",
        mainlineRequired:
          "Wybierz główny element nadrzędny przed ponownym odtworzeniem tego zatwierdzenia scalania.",
        invalidMainline:
          "Wybierz jednego z rzeczywistych rodziców tego zatwierdzenia scalania.",
        fileAccessDenied:
          "Przy bieżących dostępach tego projektu nie można przeglądać ani wystawiać tego pliku. Wybierz inny plik lub sprawdź dostęp do projektu na komputerze.",
        commitStagedFiles: "Zatwierdź {{count}} pliki przygotowane",
        discardFilesAndReset: "Odrzuć {{count}} zmienione pliki i zresetuj",
        amendCommitWarning:
          "Zmiana zastępuje {{sha}} „{{subject}}”. Jeśli już wypchnięto, inni mogą to mieć i będziesz musiał wymusić wypchnięcie, co nie jest tutaj dostępne.",
        replaceCommitConfirmation:
          "Zastąp {{sha}} treścią wystawioną i tym komunikatem. Jeśli już udostępniono, inne osoby mogą nadal mieć poprzednie zatwierdzenie.",
        operationInProgress: "{{operation}} w toku",
        operationConflictCount: "{{operation}} · {{count}} konflikty",
        continueOperation: "Kontynuuj {{operation}}",
        abortOperation: "Przerwij {{operation}}",
        stagedFilesCount: "Inscenizacja ({{count}})",
        workingFilesCount: "Zmiany ({{count}})",
        conflictFilesCount: "Konflikty ({{count}})",
        remoteBranchesCount: "Oddziały zdalne ({{count}})",
        uncommittedChangesCount: "Masz {{count}} niezatwierdzonych zmian.",
        applyStashConfirmation:
          "Zastosuj stash@{ {{index}} } i usuń jego wpis po pomyślnym zastosowaniu. Konflikty mogą wymagać Twojego wkładu.",
        removeStashConfirmation:
          "Usuń skrytkę@{ {{index}} } ({{subject}}). Zapisane zmiany mogą zostać trwale utracone.",
        optional: "(fakultatywny)",
        inProgress: "W toku",
        aRepositoryOperationIsRunning: "Trwa operacja repozytorium.",
        abort: "Poronić",
        acknowledgeDestructiveOperation: "Potwierdź działanie destrukcyjne",
        addDescription: "Dodaj opis",
        addRemote: "Dodaj pilota",
        added: "W dodatku",
        amendLastCommit: "Zmień ostatnie zatwierdzenie",
        amendingReplaces: "Zmiana zastępuje",
        annotation: "Adnotacja",
        apply: "Stosować",
        applyThisCommitAsANewCommit:
          "Zastosuj to zatwierdzenie jako nowe zatwierdzenie w bieżącej gałęzi. Konflikty mogą wymagać Twojego wkładu.",
        branches: "Gałęzie",
        cancel: "Anuluj",
        cancelTheCurrentGitOperationAndRestore:
          "Anuluj bieżącą operację Git i przywróć jej stan początkowy. Niezatwierdzone zmiany wprowadzone podczas operacji mogą zostać utracone.",
        changed: "Zmieniono",
        changes: "Zmiany",
        changes2: "Zmiany (",
        cherryPickCommit: "Zatwierdzenie typu wiśniówka",
        cherryPick: "Czereśnia…",
        commitSha: "Zatwierdź SHA",
        commitActions: "Podejmuj działania",
        commitOrBranch: "Zatwierdź lub rozgałęzij",
        conflict: "Konflikt",
        conflicts: "Konflikty (",
        conflictsNeedYourInputResolveTheFiles:
          "Konflikty wymagają Twojego wkładu. Rozwiąż pliki, przygotuj je, a następnie kontynuuj lub przerwij.",
        connectAndRefreshTheRepositoryBeforeContinuing:
          "Połącz i odśwież repozytorium przed kontynuowaniem.",
        connectToAComputerThatSupportsNative:
          "Podłącz do komputera obsługującego natywne narzędzia Git.",
        connectToLoadRepositoryData:
          "Połącz się, aby załadować dane repozytorium.",
        continue: "Dalej",
        copied: "Skopiowano",
        createABranchAtThisReflogCommit:
          "Utwórz gałąź w tym zatwierdzeniu reflogu bez resetowania bieżącej gałęzi lub plików roboczych.",
        createANewCommitThatReversesThe:
          "Utwórz nowe zatwierdzenie, które odwraca wybrane zatwierdzenie. Zatwierdzenia scalające wymagające linii głównej nie są tutaj obsługiwane.",
        createBranch: "Utwórz oddział",
        createBranchFromHere: "Utwórz oddział stąd…",
        createBranchHere: "Utwórz oddział tutaj…",
        createRecoveryBranch: "Utwórz gałąź odzyskiwania",
        createTag: "Utwórz tag",
        createTagHere: "Utwórz tag tutaj…",
        current: "Aktualny ·",
        deleteBranch: "Usuń oddział",
        deleteTag: "Usuń tag",
        deleteTheLocalBranchReferenceCommitsMay:
          "Usuń odniesienie do oddziału lokalnego. Zatwierdzenia mogą stać się nieosiągalne. Nie można usunąć bieżącej gałęzi ani gałęzi używanych przez drzewo robocze.",
        deleted: "Usunięto",
        delete: "Usuń…",
        description: "Opis",
        downloadRemoteHistoryWithoutMergingLeaveRemote:
          "Pobierz zdalną historię bez scalania. Aby użyć domyślnego pilota hosta, pozostaw pole Remote puste. Prune usuwa nieaktualne odniesienia do zdalnego śledzenia.",
        dropStash: "Upuść skrytkę",
        drop: "Upuszczać…",
        editUrl: "Edytuj URL…",
        enterACommitSummary: "Wprowadź podsumowanie zatwierdzenia.",
        enterValidValuesForEachRequiredField:
          "Wprowadź prawidłowe wartości dla każdego wymaganego pola. Nazwy i referencje nie mogą zawierać spacji ani Git znaków specjalnych; zdalne URL muszą używać HTTPS lub SSH bez poświadczeń.",
        fetch: "Aportować",
        fetchRemote: "Pobierz zdalnie",
        fetch2: "Aportować:",
        fetch3: "Aportować…",
        findACommitYouLostAndPut:
          "Znajdź utracone zatwierdzenie i umieść na nim gałąź. Nie powoduje to zmiany bieżącej gałęzi ani plików. Host zwraca do 100 lokalnych wpisów reflogu.",
        finishOrAbortTheCurrentGitOperation:
          "Najpierw zakończ lub przerwij bieżącą operację Git.",
        forceDeleteUnmergedBranch: "Wymuś usunięcie niescalonej gałęzi",
        gitToolsDiffFailedThisDiffCould:
          "GIT_TOOLS_DIFF_FAILED: Nie można załadować tej różnicy. Odśwież i wybierz plik ponownie.",
        gitToolsOperationFailedTheOperationFailed:
          "GIT_TOOLS_OPERATION_FAILED: Operacja nie powiodła się lub jej wynik jest nieznany. Odśwież i sprawdź repozytorium przed ponowną próbą.",
        gitToolsReadFailedRepositoryDataCould:
          "GIT_TOOLS_READ_FAILED: Nie można odświeżyć danych repozytorium. Spróbuj ponownie po podłączeniu.",
        gitActionsCommitStagesEverythingAndWrites:
          "Git akcje ▸ Zatwierdzenie inscenizuje wszystko i pisze dla Ciebie wiadomość.",
        stagingFiles: "Przemieszczanie {{count}} plików…",
        unstagingFiles: "Cofanie przechowywania {{count}} plików…",
        filesStaged: "Przygotowane pliki {{count}}.",
        filesUnstaged: "Niesklasyfikowane {{count}} pliki.",
        partialFilesProcessed:
          "Przetworzono tylko {{completed}} z {{total}} plików. Odśwież i sprawdź indeks przed ponowną próbą.",
        refreshBeforeCommit: "Odśwież dane repozytorium przed zatwierdzeniem.",
        mainlineParent:
          "Element nadrzędny linii głównej (tylko zatwierdzenia scalania)",
        mergeRevertCaution:
          "Utwórz nowe zatwierdzenie, które odwraca wybrane zatwierdzenie. W przypadku zatwierdzenia scalającego wybierz element nadrzędny, którego historia powinna pozostać.",
        branchInOtherWorktree:
          "Ta gałąź jest sprawdzana w innym drzewie roboczym.",
        gitTools: "Git narzędzia",
        gitToolsView: "Git widok narzędzi",
        httpsOrSshUrl: "HTTPS lub SSH URL",
        hideDescription: "Ukryj opis",
        hunkStagingIsNotAvailableForThis:
          "Dla tego pliku nie jest dostępna inscenizacja przystojniaków; użyj pliku Stage lub Unstage.",
        iUnderstandTheRebaseAndEditsMade:
          "Rozumiem, że zmiana bazy i zmiany wprowadzone w jej trakcie zostaną porzucone",
        iUnderstandTrackedEditsWillBeOverwritten:
          "Rozumiem, że prześledzone zmiany zostaną nadpisane i nie będzie można ich odzyskać z reflogu",
        iUnderstandUnmergedCommitsMayBecomeUnreachable:
          "Rozumiem, że niescalone zatwierdzenia mogą stać się nieosiągalne",
        includeUntrackedFiles: "Dołącz nieśledzone pliki",
        loadingChanges: "Ładowanie zmian…",
        loadingDiff: "Ładowanie różnicy…",
        local: "Lokalnie",
        markResolved: "Marek rozwiązany",
        mergeIntoCurrentBranch: "Połącz się z bieżącym oddziałem",
        mergeIntoCurrentBranch2: "Połącz się z bieżącym oddziałem…",
        messageOnlyNoStagedChangesIncluded:
          "Tylko wiadomość — nie uwzględniono zmian etapowych.",
        modified: "Zmodyfikowany",
        more: "Więcej",
        name: "Nazwa",
        newBranch: "Nowy oddział",
        newName: "Nowa nazwa",
        newTag: "Nowy znacznik",
        noChangesOnThisSideOfThe: "Brak zmian po tej stronie pliku.",
        noLocalBranches: "Brak lokalnych oddziałów.",
        noReflogEntries: "Brak wpisów reflogowych.",
        noRemotesConfigured: "Nie skonfigurowano żadnych pilotów.",
        noStashesStashSavesUncommittedWorkSo:
          "Żadnych skrytek. Stash zapisuje niezatwierdzoną pracę, dzięki czemu możesz przełączać zadania.",
        noTags: "Brak tagów.",
        noUncommittedChanges: "Żadnych niezatwierdzonych zmian.",
        offline: "Nieaktywny.",
        openToResolve: "Otwórz, aby rozwiązać",
        operationCompleted: "Operacja zakończona.",
        popStash: "Popowa skrytka",
        pop: "Muzyka pop…",
        pruneStaleRemoteBranches: "Przytnij stare, odległe gałęzie",
        push: "Naciskać:",
        rebaseCurrentBranch: "Zmień bazę bieżącej gałęzi",
        rebaseCurrentBranchOntoThis: "Zmień bazę bieżącej gałęzi na tę…",
        recoverCommit: "Odzyskaj zatwierdzenie",
        recovery: "Powrót do zdrowia",
        recoveryBranch: "Oddział odzyskiwania",
        refresh: "Odśwież",
        refreshingRepositoryData: "Odświeżam dane repozytorium…",
        remote: "Zdalny",
        remoteBranches: "Oddziały zdalne (",
        remotes: "Piloty",
        removeRemote: "Usuń pilota",
        removeThisLocalTagRemoteTagsAre:
          "Usuń ten tag lokalny. Zdalne tagi pozostają niezmienione.",
        removeThisRemoteConfigurationAndItsRemote:
          "Usuń tę zdalną konfigurację i jej odniesienia do zdalnego śledzenia. Zdalne repozytorium pozostaje niezmienione.",
        remove: "Usunąć…",
        renameBranch: "Zmień nazwę oddziału",
        renamed: "Zmieniono nazwę",
        rename: "Zmień nazwę…",
        replayTheCurrentBranchOntoThisReference:
          "Odtwórz ponownie bieżącą gałąź w tym odwołaniu. Zatwierdź zmianę tożsamości. Skoordynuj pracę przed przepisaniem udostępnionej pracy.",
        repositoryDataCouldNotBeLoadedLast:
          "Nie można załadować danych repozytorium. Ostatnio załadowane dane mogą być nieaktualne.",
        repositoryOperationsAreUnavailable:
          "Operacje na repozytorium są niedostępne.",
        resetBranch: "Zresetuj oddział",
        resetCurrentBranch: "Zresetuj bieżącą gałąź",
        resetCurrentBranchToHere: "Zresetuj bieżącą gałąź tutaj…",
        resetMode: "Tryb resetowania",
        resolveAndStageAllConflictsBeforeCommitting:
          "Rozwiązuj i organizuj wszystkie konflikty przed ich zatwierdzeniem.",
        resolveFilesAndStageEveryResolutionBefore:
          "Rozwiąż pliki i przeprowadź każde rozwiązanie przed kontynuowaniem.",
        retry: "Spróbuj ponownie",
        revertCommit: "Cofnij zatwierdzenie",
        revert: "Odwracać…",
        saveUrl: "Zapisz URL",
        saveStash: "Zapisz skrytkę",
        saveTrackedStagedAndWorkingChangesAnd:
          "Zapisz prześledzone etapowe i działające zmiany i usuń je z tej transakcji. Nieśledzone pliki pozostaną, chyba że wybrano opcję Uwzględnij nieśledzone.",
        selectAFileToReviewItsWorking:
          "Wybierz plik, aby sprawdzić jego działające lub etapowe zmiany.",
        selectView: "Wybierz widok",
        showingLastLoadedRepositoryData:
          "Wyświetlanie ostatnio załadowanych danych repozytorium.",
        softMovesHeadAndKeepsStagedAnd:
          "Miękkie porusza GŁOWĄ i utrzymuje edycje etapowe i robocze. Mieszane również powodują zmiany w etapach. Twarde zastępuje śledzone pliki tymczasowe i robocze; te zmiany mogą zostać trwale utracone.",
        someFilesMayHaveChangedRefreshAnd:
          "Niektóre pliki mogły ulec zmianie. Odśwież i sprawdź indeks przed ponowną próbą.",
        stage: "Scena",
        stageAll: "Scena wszystkich",
        stageAtLeastOneFileBeforeCommitting:
          "Przygotuj co najmniej jeden plik przed zatwierdzeniem.",
        stageFile: "Plik sceniczny",
        stageHunk: "Przystojniak sceniczny",
        staged: "Wystawiany na scenie",
        staged2: "Inscenizacja (",
        startFrom: "Zacznij od",
        stashChanges: "Zmiany w skrytce",
        stashes: "Skrytki",
        summary: "Streszczenie",
        tags: "Tagi",
        tagsAreLocalToThisComputerS:
          "Tagi są lokalne w repozytorium tego komputera; pchanie tagów nie jest tutaj dostępne.",
        theCommitMessageIsTooLongOr:
          "Komunikat zatwierdzenia jest za długi lub zawiera znaki zerowe.",
        theCurrentBranchCannotBeDeleted: "Nie można usunąć bieżącego oddziału.",
        theCurrentBranchReceivesTheSelectedHistory:
          "Bieżąca gałąź otrzymuje wybraną historię. Najpierw zatwierdź lub ukryj niedokończone zmiany. Konflikty mogą wymagać Twojego wkładu.",
        theSummaryMustBeOneLineWithout:
          "Podsumowanie musi składać się z jednej linii i nie zawierać znaków pustych.",
        thereIsNoCommitToAmend: "Nie ma zobowiązania do zmiany.",
        thisComputerSAmbleNeedsAnUpdate:
          "Amble tego komputera wymaga aktualizacji, aby móc korzystać z rodzimych narzędzi Git. Historia, drzewa robocze i żądanie ściągnięcia pozostają dostępne.",
        typeChanged: "Typ zmieniony",
        unresolvedConflicts: "Nierozwiązane konflikty",
        unstage: "Ze sceny",
        unstageAll: "Usuń wszystko ze sceny",
        unstageFile: "Plik unstage",
        unstageHunk: "Niesceniczny przystojniak",
        untracked: "Nieśledzony",
        updateRemoteUrl: "Zaktualizuj pilota URL",
        working: "W trakcie",
        youHave: "Masz",
        conflicts2: "konflikty",
        stash: "chować na potem@",
        uncommittedChanges: "niezatwierdzone zmiany.",
        ifAlreadyPushedOthersMayHaveIt:
          "Jeśli już został wypchnięty, inni mogą go mieć i będziesz musiał wymusić wypchnięcie, co nie jest tutaj dostępne.",
        allFiles: "‹ Wszystkie pliki",
        replayAbortReplay: "Przerwij powtórkę…",
        replayAnEmptyCommitNeedsYourChoice:
          "Puste zatwierdzenie wymaga Twojego wyboru",
        replayApplyTheReviewedVersionToPathThrough:
          "Zastosuj sprawdzoną wersję do {{path}} za pośrednictwem właściciela pliku. Nieobecna strona usuwa plik. Nie inicjuje to ani nie kontynuuje operacji.",
        replayBinaryVersion: "Wersja binarna",
        replayBinaryVersionsCannotBeAppliedByThis:
          "W tym widoku nie można zastosować wersji binarnych.",
        replayChooseTheUpstreamBoundaryBeforeReviewingCommits:
          "Wybierz górną granicę przed przejrzeniem zatwierdzeń.",
        replayCommitChanges: "Zatwierdź zmiany",
        replayCommitChanges2: "Zatwierdź zmiany…",
        replayCommitReplayEdits: "Zatwierdź zmiany w powtórce",
        replayConflictVersion: "Wersja konfliktowa",
        replayDiscardSavedPlan: "Odrzuć zapisany plan…",
        replayDrop: "Upuszczać",
        replayEdit: "Edycja",
        replayEmptyTextVersion: "Pusta wersja tekstowa",
        replayEnterANonblankSingleLineSummaryOf:
          "Wprowadź niepuste, jednowierszowe podsumowanie o długości do 500 znaków i treści o długości do 20 000 znaków.",
        replayEnterValidGitReferencesBeforeReviewingCommits:
          "Przed sprawdzeniem zatwierdzeń wprowadź prawidłowe Git referencje.",
        replayEveryPreviewedCommitMustAppearExactlyOnce:
          "Każde zatwierdzenie przeglądane na podglądzie musi pojawić się dokładnie raz, łącznie z porzuconymi zatwierdzeniami.",
        replayFixup: "Naprawa",
        replayInspectState: "Sprawdź stan",
        replayInspectTheReplayStateBeforeChoosingThis:
          "Przed wybraniem tej akcji sprawdź stan powtórki.",
        replayInspectTheReplayStateToObtainFresh:
          "Sprawdź stan powtórki, aby uzyskać nowe osłony operacyjne.",
        replayKeepEmptyCommit: "Zachowaj puste zatwierdzenie…",
        replayMoveDown: "Przenieś niżej",
        replayMoveUp: "Przenieś wyżej",
        replayNoReplayInProgress: "Brak trwającego odtwarzania",
        replayNothingResumesUntilYouChooseInspectThe:
          "Nic nie zostanie wznowione, dopóki nie dokonasz wyboru. Przed kontynuowaniem sprawdź bieżący stan.",
        replayOnlyTheCurrentIndexIsCommittedThis:
          "Zatwierdzany jest tylko bieżący indeks. Nie powoduje to wprowadzenia innych zmian.",
        replayOntoReferenceOptional: "Do odniesienia (opcjonalnie)",
        replayPausedToEditACommit: "Wstrzymano, aby edytować zatwierdzenie",
        replayPick: "Wybierać",
        replayPlanSavedNotStarted: "Plan został zapisany, ale nie uruchomiony",
        replayReadyToContinue: "Gotowy do kontynuacji",
        replayReplayAbort: "Powtórka przerwana",
        replayReplayAction: "Powtórz akcję",
        replayReplayDiscard: "Odtwórz ponownie",
        replayReplayKeepEmpty: "Odtwórz ponownie, zachowaj puste",
        replayReplayOrderOldestAtTheTopDropped:
          "Kolejność odtwarzania: najstarsze na górze. Upuszczone zatwierdzenia pozostają widoczne. Gałąź odzyskiwania utrzymuje końcówkę początkową.",
        replayReplaySkip: "Pomiń powtórkę",
        replayResolveReplayConflicts: "Rozwiązuj konflikty dotyczące powtórek",
        replayReviewStart: "Początek recenzji",
        replayReviewACompleteLinearRangePreviewDoes:
          "Przejrzyj pełny zakres liniowy. Podgląd nie przepisuje zatwierdzeń ani plików.",
        replayReviewCommitRewrite: "Przejrzyj ponowne zatwierdzenie",
        replayReviewCommits: "Przegląd zatwierdzeń",
        replayReviewSavedRewrite: "Przejrzyj zapisane przepisanie",
        replayReviewTheActualSavedStepsBeforeConfirming:
          "Przed potwierdzeniem Start przejrzyj aktualnie zapisane kroki. Git zatwierdzenia i pliki pozostają niezmienione aż do uruchomienia.",
        replayReviewThisSavedReplayActionSkippingMay:
          "Przejrzyj zapisaną akcję powtórki. Pomijanie może ponownie zostać wstrzymane; abort przywraca tylko to, co host może zweryfikować. Gałąź odzyskiwania jest zachowywana.",
        replayReword: "Przeredagować",
        replayRewriteAborted: "Przepisywanie zostało przerwane",
        replayRewriteCommitsOnto: "Przepisz zatwierdzenia na…",
        replayRewriteFinished: "Przepisanie zakończone",
        replayRewriteCountCommits: "Przepisz {{count}} zatwierdzenia",
        replayRewritingCommits: "Przepisanie zatwierdzeń…",
        replaySavePersistsThePlanOnThisComputer:
          "Zapisz, aby zachować plan na tym komputerze. Git zatwierdza i pliki zmieniają się tylko po uruchomieniu.",
        replaySavePlan: "Zapisz plan",
        replaySavedPlanUnavailable: "Zapisany plan jest niedostępny",
        replaySkipCommit: "Pomiń zatwierdzenie…",
        replaySquash: "Zdusić",
        replaySquashAndFixupNeedAPrecedingKept:
          "Squash i Fixup wymagają poprzedzającego, zachowanego zatwierdzenia i nie mogą przekroczyć pauzy w edycji.",
        replayStageTheFileToMarkItResolved:
          "Przygotuj plik, aby oznaczyć go jako rozwiązany. Wybór wersji nie inscenizuje tego.",
        replayStartTheReviewedSavedPlanOnBranch:
          "Rozpocznij przeglądany zapisany plan na {{branch}} od {{head}}. Tożsamości zatwierdzeń mogą ulec zmianie; host utrzymuje gałąź odzyskiwania.",
        replayTheCompletePlanIsTooLargeShorten:
          "Cały plan jest za duży. Skróć wiadomości przed zapisaniem.",
        replayTheLastActionMayOrMayNot:
          "Ostatnia akcja mogła zostać ukończona lub nie",
        replayTheQualifiedReplayRuntimeIsUnavailableOn:
          "Kwalifikowane środowisko wykonawcze powtórki jest niedostępne na tym komputerze.",
        replayTheRecoveryBranchIsKeptWhenThe:
          "Gałąź odzyskiwania jest zachowywana po zakończeniu przepisywania.",
        replayTheRepositoryChangedOutsideThisRewrite:
          "Repozytorium zmieniło się poza tym przepisaniem",
        replayTheSavedPlanIsUnavailableInspectThe:
          "Zapisany plan jest niedostępny. Sprawdź stan odtwarzania.",
        replayTheStoppedCommitIsUnavailableInspectThe:
          "Zatrzymane zatwierdzenie jest niedostępne. Sprawdź stan odtwarzania.",
        replayThisComputerDoesNotSupportSavedReplay:
          "Ten komputer nie obsługuje zapisanych planów powtórek.",
        replayThisRewriteWasInterrupted: "To przepisywanie zostało przerwane",
        replayThisSideDeletesTheFile: "Ta strona usuwa plik.",
        replayThisVersionIsUnavailable: "Ta wersja jest niedostępna.",
        replayUpstreamBoundary: "Granica w górę",
        replayUseLabelVersion: "Użyj wersji {{label}}.",
        replayStartAcknowledgement:
          "Rozumiem, że tożsamość zatwierdzeń lub zmiany mogą zostać zmienione lub porzucone.",
        replayStepsRemain: "Pozostało {{count}} kroków",
        replayPlanSummary:
          "{{rewritten}} zatwierdzenia zostaną przepisane, {{dropped}} usunięte, {{edited}} edytowane.",
        operationConflictCount_zero: "{{operation}} · {{count}} konflikty",
        operationConflictCount_one: "{{operation}} · {{count}} konflikt",
        operationConflictCount_two: "{{operation}} · {{count}} konflikty",
        operationConflictCount_few: "{{operation}} · {{count}} konflikty",
        operationConflictCount_many: "{{operation}} · {{count}} konflikty",
        operationConflictCount_other: "{{operation}} · {{count}} konflikty",
        commitStagedFiles_one: "Zatwierdź {{count}} plik przygotowany",
        commitStagedFiles_other: "Zatwierdź {{count}} pliki przygotowane",
        commitStagedFiles_zero: "Zatwierdź {{count}} pliki przygotowane",
        commitStagedFiles_two: "Zatwierdź {{count}} pliki przygotowane",
        commitStagedFiles_few: "Zatwierdź {{count}} pliki przygotowane",
        commitStagedFiles_many: "Zatwierdź {{count}} pliki przygotowane",
        showingChangedFiles_zero: "Wyświetlanie {{count}} zmienionych plików",
        showingChangedFiles_one: "Wyświetlanie {{count}} zmienionego pliku",
        showingChangedFiles_two: "Wyświetlanie {{count}} zmienionych plików",
        showingChangedFiles_few: "Wyświetlanie {{count}} zmienionych plików",
        showingChangedFiles_many: "Wyświetlanie {{count}} zmienionych plików",
        showingChangedFiles_other: "Wyświetlanie {{count}} zmienionych plików",
        showingLoadedCommits_zero:
          "Wyświetlanie {{count}} zatwierdzeń. Wyszukiwanie obejmuje tylko załadowane zatwierdzenia.",
        showingLoadedCommits_one:
          "Wyświetlanie {{count}} zatwierdzenia. Wyszukiwanie obejmuje tylko załadowane zatwierdzenia.",
        showingLoadedCommits_two:
          "Wyświetlanie {{count}} zatwierdzeń. Wyszukiwanie obejmuje tylko załadowane zatwierdzenia.",
        showingLoadedCommits_few:
          "Wyświetlanie {{count}} zatwierdzeń. Wyszukiwanie obejmuje tylko załadowane zatwierdzenia.",
        showingLoadedCommits_many:
          "Wyświetlanie {{count}} zatwierdzeń. Wyszukiwanie obejmuje tylko załadowane zatwierdzenia.",
        showingLoadedCommits_other:
          "Wyświetlanie {{count}} zatwierdzeń. Wyszukiwanie obejmuje tylko załadowane zatwierdzenia.",
        replayRewriteCountCommits_zero: "Przepisz {{count}} zatwierdzenia",
        replayRewriteCountCommits_one: "Przepisz zatwierdzenie {{count}}.",
        replayRewriteCountCommits_two: "Przepisz {{count}} zatwierdzenia",
        replayRewriteCountCommits_few: "Przepisz {{count}} zatwierdzenia",
        replayRewriteCountCommits_many: "Przepisz {{count}} zatwierdzenia",
        replayRewriteCountCommits_other: "Przepisz {{count}} zatwierdzenia",
        replayStepsRemain_zero: "Pozostało {{count}} kroków",
        replayStepsRemain_one: "{{count}} pozostaje krok",
        replayStepsRemain_two: "Pozostało {{count}} kroków",
        replayStepsRemain_few: "Pozostało {{count}} kroków",
        replayStepsRemain_many: "Pozostało {{count}} kroków",
        replayStepsRemain_other: "Pozostało {{count}} kroków",
        replaySubjectUnavailable: "Temat niedostępny",
        replaySavedOntoContext: "{{branch}} · {{head}} → na {{onto}}",
        replaySavedCommitCount: "{{count}} zatwierdza w tym zapisanym planie",
        replayRecoveryStartingTip:
          "Gałąź odzyskiwania zachowuje wskazówkę początkową, gdy rozpoczyna się przepisywanie.",
        replayRecoveryBranchLabel: "Oddział odzyskiwania",
        replayCurrentCommit: "Bieżące zatwierdzenie: {{oid}} · {{subject}}",
        replaySavedCommitCount_one:
          "{{count}} zatwierdź w tym zapisanym planie",
        replaySavedCommitCount_other:
          "{{count}} zatwierdza w tym zapisanym planie",
        replaySavedCommitCount_zero:
          "{{count}} zatwierdza w tym zapisanym planie",
        replaySavedCommitCount_two:
          "{{count}} zatwierdza w tym zapisanym planie",
        replaySavedCommitCount_few:
          "{{count}} zatwierdza w tym zapisanym planie",
        replaySavedCommitCount_many:
          "{{count}} zatwierdza w tym zapisanym planie",
        stashReview: "Przejrzyj skrytkę",
        stashFindLost: "Znajdź zagubione skrytki",
        stashBackToList: "‹ Skrytki",
        stashIndexComponent: "Wystawiony w skrytce",
        stashWorkingComponent: "Praca w skrytce",
        stashUntrackedComponent: "Nieśledzony w schowku",
        stashComponentLabel: "Składnik skrytki",
        stashDateUnavailable: "Data niedostępna",
        stashListedIndex: "Obecnie wymieniony jako skrytka {{index}}",
        stashNotListed: "Ten obiekt nie jest obecnie wymieniony jako skrytka.",
        stashAmbiguousMembership:
          "Ten obiekt ma wiele wpisów w skrytce. Wybierz jawny wpis na liście dla działań związanych z ukrywaniem.",
        stashAbsentUntracked:
          "Ta skrytka nie zawiera komponentu nieśledzonego pliku.",
        stashComponentEmpty: "Brak zmian w plikach w tym komponencie skrytki.",
        stashRecoverReference: "Odzyskaj odwołanie do skrytki",
        stashRecoveryConfirmation:
          "Zapisz {{oid}} jako odniesienie do skrytki. Nie powoduje to jego zastosowania, przywrócenia indeksu ani usunięcia obiektu źródłowego.",
        stashRecoveryIntro:
          "Znajdź zatrzymane obiekty w skrytce i odzyskaj referencje. Odzyskiwanie nie powoduje zastosowania ich zmian.",
        stashScanAgain: "Zeskanuj ponownie",
        stashCandidatesOnPage:
          "{{count}} kandydaci do odzyskania na tej stronie",
        stashScanComplete: "Skanowanie zakończone.",
        stashScanPartial:
          "To skanowanie jest częściowe. Może istnieć więcej zachowanych obiektów.",
        stashScanInspectedCount: "{{count}} sprawdzone obiekty.",
        stashScanExpired:
          "To skanowanie odzyskiwania wygasło. Przed odzyskaniem sprawdź nowy skan.",
        stashScanCandidateMissing:
          "Ten kandydat nie jest objęty bieżącym skanowaniem odzyskiwania.",
        stashRecoveryUnsupported:
          "Ten komputer może sprawdzać kandydatów, ale nie obsługuje odzyskiwania skrytki.",
        stashRecoveryEmpty:
          "W tym skanowaniu nie znaleziono żadnych możliwych do odzyskania ukrytych obiektów.",
        stashRecoveryPartialEmpty:
          "Brak kandydatów na tej częściowej stronie. Skanowanie nie zostało zakończone.",
        stashPagePrevious: "Poprzednia strona",
        stashPageNext: "Następna strona",
        stashRecoveryStored:
          "Odniesienie do skrytki zostało odzyskane. Twój indeks i pliki robocze nie zostały zmienione.",
        stashRecoveryAlreadyListed:
          "Ten schowek jest już wymieniony. Twój indeks i pliki robocze nie zostały zmienione.",
        stashObjectUnavailable:
          "Ten obiekt skrytki nie jest już dostępny. Odśwież listę skrytek lub sprawdź nowy skan odzyskiwania.",
        stashInvalidTopology:
          "Ten obiekt nie jest obsługiwaną skrytką. Wybierz inny obiekt.",
        stashComponentUnavailable: "Ta skrytka nie zawiera tego komponentu.",
        stashScanStale:
          "To skanowanie odzyskiwania zostało zmienione lub wygasło. Przed odzyskaniem sprawdź nowy skan.",
        stashCursorInvalid:
          "Ten kursor strony jest już nieaktualny. Rozpocznij nowe skanowanie.",
        stashCandidateIneligible:
          "Ten kandydat nie kwalifikuje się do bieżącego skanowania. Sprawdź świeży skan.",
        stashRecoveryUnknown:
          "Wynik wyzdrowienia jest nieznany. Odśwież i sprawdź członkostwo w skrytce, zanim spróbujesz ponownie.",
        stashProjectionUnavailable:
          "Bieżące wpisy skrytki nie mogą być bezpiecznie reprezentowane. Przed kontynuowaniem odśwież i przejrzyj jawne wpisy.",
        stashCandidatesOnPage_zero:
          "{{count}} kandydaci do odzyskania na tej stronie",
        stashCandidatesOnPage_one:
          "{{count}} kandydat do odzyskania na tej stronie",
        stashCandidatesOnPage_two:
          "{{count}} kandydaci do odzyskania na tej stronie",
        stashCandidatesOnPage_few:
          "{{count}} kandydaci do odzyskania na tej stronie",
        stashCandidatesOnPage_many:
          "{{count}} kandydaci do odzyskania na tej stronie",
        stashCandidatesOnPage_other:
          "{{count}} kandydaci do odzyskania na tej stronie",
        stashScanInspectedCount_zero: "{{count}} sprawdzone obiekty.",
        stashScanInspectedCount_one: "{{count}} obiekt sprawdzony.",
        stashScanInspectedCount_two: "{{count}} sprawdzone obiekty.",
        stashScanInspectedCount_few: "{{count}} sprawdzone obiekty.",
        stashScanInspectedCount_many: "{{count}} sprawdzone obiekty.",
        stashScanInspectedCount_other: "{{count}} sprawdzone obiekty.",
        refsObject: "Obiekt odniesienia: {{oid}} ({{type}})",
        refsCommit: "Zatwierdź: {{oid}}",
        refsNonCommit: "To odwołanie nie identyfikuje zatwierdzenia.",
        refsSymbolic: "Symboliczne odniesienie do {{ref}}",
        refsUpstream: "Wydobycie: {{ref}}",
        refsUpstreamMissing: "Brakuje upstream: {{ref}}",
        refsNoUpstream: "Nie skonfigurowano przesyłania nadrzędnego.",
        refsUpstreamDivergence:
          "{{ahead}} z przodu, {{behind}} z tyłu w górę rzeki",
        refsBaseDivergence: "{{ahead}} przed, {{behind}} za wybraną bazą",
        refsNoCommonAncestor: "Brak wspólnego przodka",
        refsProtected: "Chronione przez politykę repozytorium",
        refsUnprotected: "Niechroniony polityką repozytorium",
        refsProtectionUnknown: "Ochrona gałęzi nie jest znana.",
        refsPageCount:
          "{{count}} odniesienia na tej stronie; {{total}} w tej obserwacji",
        refsComparedBase: "W porównaniu z {{ref}} w {{oid}}",
        refsNoTagsOnPage: "Brak tagów na tej stronie referencyjnej.",
        refsNoBranchesOnPage: "Brak oddziałów na tej stronie referencyjnej.",
        trackingInspectAgain:
          "Zanim ponownie spróbujesz wprowadzić tę zmianę śledzenia, sprawdź nowe szczegóły referencyjne.",
        trackingRemove: "Usuń powyżej",
        trackingSet: "Ustaw pod prąd",
        trackingConfigure: "Skonfiguruj wcześniej",
        trackingConfigureMenu: "Skonfiguruj przesyłanie strumieniowe…",
        trackingEffect:
          "Zmień konfigurację nadrzędną tego oddziału lokalnego. Nie powoduje to pobierania, wypychania ani zmiany plików roboczych.",
        trackingUpstream: "Oddział górny",
        trackingSelect: "Wybierz upstream z tej strony",
        trackingNoEligible:
          "Brak kwalifikujących się upstreamów na tej stronie.",
        trackingPaging:
          "Wybierz z bieżącej strony referencyjnej. Stronicowanie zachowuje wybrany upstream.",
        trackingStale:
          "Dane referencyjne uległy zmianie. Odśwież i przejrzyj ponownie tę zmianę śledzenia.",
        trackingLocalRequired:
          "Wybierz oddział lokalny, aby skonfigurować śledzenie.",
        trackingUpstreamRequired:
          "Wybierz oddział nadrzędny z listy referencyjnej.",
        trackingInvalidUpstream:
          "Wybierz inną gałąź lokalną lub zdalną z wartością zatwierdzenia.",
        trackingNoUpstream:
          "W tej gałęzi nie ma żadnego elementu nadrzędnego do usunięcia.",
        refsInvalidQuery: "Wpisz HEAD lub prawidłową pełną nazwę referencyjną.",
        refsBaseLabel: "Baza porównawcza",
        reflogRefLabel: "Odniesienie do refloga",
        refsCompare: "Porównaj referencje",
        reflogRead: "Przeczytaj reflog",
        reflogContext: "Refloguj dla {{ref}} w {{oid}}",
        refsUnavailable: "Niedostępne",
        reflogObservedCount: "{{count}} zaobserwowano wpisy reflogu",
        reflogBounded:
          "Ta obserwacja reflogu jest ograniczona. Mogą istnieć starsze wpisy.",
        reflogNoEntriesPage: "Brak wpisów na tej stronie reflogu.",
        refsPageCount_zero:
          "{{count}} odniesienia na tej stronie; {{total}} w tej obserwacji",
        refsPageCount_one:
          "{{count}} odniesienie na tej stronie; {{total}} w tej obserwacji",
        refsPageCount_two:
          "{{count}} odniesienia na tej stronie; {{total}} w tej obserwacji",
        refsPageCount_few:
          "{{count}} odniesienia na tej stronie; {{total}} w tej obserwacji",
        refsPageCount_many:
          "{{count}} odniesienia na tej stronie; {{total}} w tej obserwacji",
        refsPageCount_other:
          "{{count}} odniesienia na tej stronie; {{total}} w tej obserwacji",
        reflogObservedCount_zero: "{{count}} zaobserwowano wpisy reflogu",
        reflogObservedCount_one: "{{count}} zaobserwowano wpis reflog",
        reflogObservedCount_two: "{{count}} zaobserwowano wpisy reflogu",
        reflogObservedCount_few: "{{count}} zaobserwowano wpisy reflogu",
        reflogObservedCount_many: "{{count}} zaobserwowano wpisy reflogu",
        reflogObservedCount_other: "{{count}} zaobserwowano wpisy reflogu",
        refsNameUnsupported:
          "Działania oparte na nazwie są niedostępne dla tej nazwy referencyjnej.",
        worktreesManagedOnly:
          "Tylko zarejestrowane połączone drzewa robocze obsługują tutaj zmiany blokad.",
        worktreesInspectionRequired:
          "To drzewo robocze wymaga sprawdzenia, zanim będzie można zmienić jego blokadę.",
        worktreesStale:
          "Zmieniono szczegóły drzewa roboczego. Odśwież i przejrzyj ponownie tę zmianę blokady.",
        worktreesInspectAgain:
          "Przed ponowną próbą zmiany blokady sprawdź szczegóły świeżego drzewa roboczego.",
        worktreesLockUnsupported:
          "Ten komputer nie obsługuje zmian blokady drzewa roboczego.",
        worktreesUnlockEffect:
          "Usuń blokadę Git z {{name}}. Umożliwia to późniejsze przycinanie lub usuwanie; nie usuwa drzewa roboczego ani nie zmienia jego plików.",
        worktreesLockEffect:
          "Chroń {{name}} przed Git przycięciem lub usunięciem. Nie zmienia to jego gałęzi, indeksu ani plików roboczych.",
        worktreesUnlock: "Odblokuj drzewo robocze",
        worktreesLock: "Zablokuj drzewo robocze",
        worktreesUnlockMenu: "Odblokować drzewo robocze?",
        worktreesLockMenu: "Zablokować drzewo robocze?",
        worktreesDirtyUnknown: "Stan roboczy niedostępny",
        worktreesDirty: "Niezatwierdzone zmiany",
        worktreesClean: "Drzewo robocze czyste",
        worktreesDetached: "Odłączona GŁOWA",
        worktreesMain: "Główna kasa",
        worktreesLinked: "Połączone drzewo robocze",
        worktreesLocked: "Zablokowany",
        worktreesUnlocked: "Odblokowany",
        worktreesMissing:
          "Na dysku brakuje tego zarejestrowanego drzewa roboczego.",
        worktreesPrunable:
          "Git zgłasza, że ​​to drzewo robocze można wyczyścić. Sprawdź to poprzez zarządzanie obszarem roboczym.",
        worktreesScope:
          "Wyświetlane są tylko zarejestrowane obszary robocze dopuszczone przez ten komputer.",
        worktreesOmitted:
          "Inne Git drzewa robocze zostały pominięte. Zarejestruj je w istniejącym przepływie pracy projektu, zanim użyjesz ich tutaj.",
        worktreesEmpty: "Brak zarejestrowanych drzew roboczych na tej stronie.",
        worktreesPageCount:
          "{{count}} obszary robocze na tej stronie; {{total}} przyznał w tej obserwacji",
        worktreesInvalidMetadata:
          "Metadane rejestracji drzewa roboczego są niedostępne lub niespójne. Sprawdź to poprzez zarządzanie obszarem roboczym.",
        worktreesPageCount_zero:
          "{{count}} obszary robocze na tej stronie; {{total}} przyznał w tej obserwacji",
        worktreesPageCount_one:
          "{{count}} obszar roboczy na tej stronie; {{total}} przyznał w tej obserwacji",
        worktreesPageCount_two:
          "{{count}} obszary robocze na tej stronie; {{total}} przyznał w tej obserwacji",
        worktreesPageCount_few:
          "{{count}} obszary robocze na tej stronie; {{total}} przyznał w tej obserwacji",
        worktreesPageCount_many:
          "{{count}} obszary robocze na tej stronie; {{total}} przyznał w tej obserwacji",
        worktreesPageCount_other:
          "{{count}} obszary robocze na tej stronie; {{total}} przyznał w tej obserwacji",
        worktreesAmbiguous:
          "To drzewo robocze ma wiele rejestracji. Przed wymianą zamka sprawdź jego rejestracje.",
        worktreesCommitUnavailable: "Zatwierdzenie niedostępne",
        submodules: "Podmoduły",
        submodulesScope:
          "Podmoduły zapisane przez to repozytorium nadrzędne. Do realizacji transakcji lokalnej wykorzystywane są obiekty już dostępne na tym komputerze.",
        submodulesEmpty:
          "Na tej stronie nie ma żadnych submodułów zarejestrowanych przez rodziców.",
        submodulesPageCount:
          "{{count}} podmoduły na tej stronie; {{total}} zarejestrowane w tej obserwacji",
        submoduleNotInitialized: "Nie zainicjowano",
        submoduleCheckoutUnavailable: "Zamówienie niedostępne",
        submoduleDefinitionUnavailable: "Definicja podmodułu niedostępna",
        submoduleCurrentCommit: "Bieżące zatwierdzenie: {{oid}}",
        submoduleRecordedCommit:
          "Zatwierdzenie zarejestrowane przez rodzica: {{oid}}",
        submoduleIndexCommit: "Zatwierdzenie indeksu gitlink: {{oid}}",
        submoduleIndexConflict:
          "Indeks nadrzędny ma nierozwiązane etapy dla tego podmodułu.",
        submoduleConfiguredBranch: "Skonfigurowana gałąź: {{ref}}",
        submoduleReviewRecorded: "Przejrzyj zarejestrowane zatwierdzenie",
        submoduleReviewIndex: "Przejrzyj zatwierdzenie indeksu",
        submoduleReviewRecordedPath:
          "Przejrzyj zarejestrowane zatwierdzenie dla {{path}}",
        submoduleReviewIndexPath:
          "Przejrzyj zatwierdzenie indeksu dla {{path}}",
        submoduleCheckoutRecorded: "Sprawdź zarejestrowane zatwierdzenie",
        submoduleCheckoutIndex: "Sprawdź zatwierdzenie indeksu",
        submoduleCheckoutEffect:
          "Sprawdź {{path}} w {{oid}}. Spowoduje to zmianę plików roboczych submodułu i odłączenie jego HEAD. HEAD i indeks repozytorium nadrzędnego zostają zachowane. Używane są tylko obiekty lokalne.",
        submoduleResolveIndex:
          "Przed sprawdzeniem tego podmodułu rozwiąż konflikt indeksu nadrzędnego.",
        submoduleInitializationUnavailable:
          "Ten podmoduł nie jest zainicjowany. Kasa lokalna nie może jej zainicjować.",
        submoduleCheckoutDenied:
          "To zamówienie podmodułu jest niedostępne dla tego projektu.",
        submodulePreserveChanges:
          "Zachowaj niezatwierdzone zmiany submodułu przed sprawdzeniem zatwierdzenia.",
        submoduleCurrentUnavailable:
          "Bieżące zatwierdzenie submodułu jest niedostępne.",
        submoduleNoTarget:
          "Ta obserwacja nie ma kwalifikującego się zatwierdzenia dla tego celu.",
        submoduleStale:
          "Zmieniono szczegóły podmodułu. Odśwież i przejrzyj ponownie tę transakcję.",
        submoduleInspectAgain:
          "Zanim ponownie spróbujesz tego dokonać, sprawdź szczegóły nowego podmodułu.",
        submoduleUnknown:
          "Wynik realizacji transakcji jest nieznany. Przed ponowną próbą sprawdź submoduł.",
        submoduleUnsupported:
          "Ten komputer nie obsługuje lokalnego sprawdzania submodułów.",
        submoduleDirty:
          "Zachowaj niezatwierdzone zmiany submodułu i rozwiąż konflikty indeksów przed sprawdzeniem zatwierdzenia.",
        submoduleTargetUnavailable:
          "Wybrane zatwierdzenie nie jest dostępne lokalnie w tym podmodule.",
        submoduleRecursionUnavailable:
          "Rekurencyjne sprawdzanie submodułu jest tutaj niedostępne.",
        submoduleMetadataDenied:
          "Metadane podmodułu nie są dostępne przy bieżącym dostępie tego projektu.",
        submoduleInvalidObservation:
          "Szczegóły podmodułu są niespójne. Odśwież przed sprawdzeniem kasy.",
        submoduleInvalidConfig:
          "Nie można bezpiecznie odczytać konfiguracji submodułu. Sprawdź to przed kontynuowaniem.",
        submodulesPageCount_zero:
          "{{count}} podmoduły na tej stronie; {{total}} zarejestrowane w tej obserwacji",
        submodulesPageCount_one:
          "{{count}} podmoduł na tej stronie; {{total}} zarejestrowane w tej obserwacji",
        submodulesPageCount_two:
          "{{count}} podmoduły na tej stronie; {{total}} zarejestrowane w tej obserwacji",
        submodulesPageCount_few:
          "{{count}} podmoduły na tej stronie; {{total}} zarejestrowane w tej obserwacji",
        submodulesPageCount_many:
          "{{count}} podmoduły na tej stronie; {{total}} zarejestrowane w tej obserwacji",
        submodulesPageCount_other:
          "{{count}} podmoduły na tej stronie; {{total}} zarejestrowane w tej obserwacji",
        lfsFileDetails: "Szczegóły pliku LFS",
        lfsClose: "Zamknij",
        lfsScope:
          "Brak kontaktu z siecią. Nie sprawdzono dostępności narzędzia LFS.",
        lfsOrdinary: "Zwykła treść",
        lfsPointerLike:
          "Treść przypominająca wskaźnik bez atrybutu indeksu LFS",
        lfsPointerContent: "Zawartość wskaźnika LFS",
        lfsHydrated: "Treść zweryfikowana względem obiektu indeksowego LFS",
        lfsModified: "Treść różni się od indeksu obiektu LFS",
        lfsMissing: "Brak treści roboczej LFS",
        lfsUnverified: "Tożsamość treści LFS jest niezweryfikowana",
        lfsAttributes: "Zgłoszone atrybuty filtra lokalnego w repozytorium",
        lfsAttribute: "Filtr LFS",
        lfsAttributeSet: "Zestaw atrybutów",
        lfsAttributeUnset: "Atrybut nieustawiony",
        lfsAttributeUnspecified: "Atrybut nieokreślony",
        lfsAttributeOther: "Inny filtr",
        lfsIndex: "Migawka indeksu",
        lfsWorking: "Plik roboczy",
        lfsEmpty: "Pusta treść",
        lfsNotPointer: "To nie jest wskaźnik LFS",
        lfsIncomplete: "Niekompletny wskaźnik",
        lfsOversized: "Wskaźnik przekracza limit odczytu",
        lfsEncoding: "Nieobsługiwane kodowanie wskaźników",
        lfsSyntax: "Nieprawidłowa składnia wskaźnika",
        lfsVersion: "Nieobsługiwana wersja wskaźnika",
        lfsHash: "Nieprawidłowy skrót obiektu wskaźnikowego",
        lfsSize: "Nieprawidłowy rozmiar zawartości wskaźnika",
        lfsExtension: "Nieobsługiwane rozszerzenie wskaźnika",
        lfsObject: "Obiekt LFS SHA-256: {{oid}}",
        lfsExpectedSize: "Oczekiwany rozmiar zawartości: {{bytes}} bajtów",
        lfsCanonical: "Wskaźnik kanoniczny",
        lfsNoncanonical: "Wskaźnik niekanoniczny",
        lfsExtensionObject: "Rozszerzenie wskaźnika {{name}}: {{oid}}",
        lfsIndexAbsent: "Brak wpisu w indeksie",
        lfsIndexConflicted: "Niescalone wpisy indeksu",
        lfsIndexObject: "Obiekt indeksu: {{oid}}",
        lfsMode: "Tryb Git: {{mode}}",
        lfsBytes: "{{bytes}} bajtów",
        lfsNonregular: "Nie jest to zwykły plik",
        lfsWorkingAbsent: "Brak pliku roboczego",
        lfsCompleteHash: "Pełna treść SHA-256: {{hash}}",
        lfsBoundedHash:
          "Haszowanie było ograniczone. Pełna tożsamość treści jest niezweryfikowana.",
        settings: "Ustawienia repozytorium",
        settingsAuthorName: "Zatwierdź nazwisko autora",
        settingsAuthorEmail: "Zatwierdź adres e-mail autora",
        settingsAutoCrlf: "Konwersja zakończenia linii",
        settingsSafeCrlf: "Bezpieczeństwo zakończenia linii",
        settingsDefaultBranch: "Domyślna gałąź dla nowych repozytoriów",
        settingsInspectAgain:
          "Sprawdź świeże ustawienia repozytorium przed kolejną zmianą.",
        settingsStale:
          "Ustawienia repozytorium zostały zmienione. Odśwież i przejrzyj tę zmianę ponownie.",
        settingsExpired:
          "Ta obserwacja ustawień wygasła. Odśwież przed sprawdzeniem zmiany.",
        settingsUnavailable:
          "Ta wartość lokalna w repozytorium jest niejednoznaczna lub nieprawidłowa i nie można jej tutaj zmienić.",
        settingsWorktreeUnavailable:
          "Nie można było bezpiecznie obserwować ustawień drzewa roboczego. Edycja jest niedostępna.",
        settingsInvalid:
          "Wprowadź poprawną wartość tego ustawienia lub jawnie usuń wartość lokalną w repozytorium.",
        settingsUnchanged:
          "Wybierz inną wartość lub usuń ustawienie lokalne w repozytorium.",
        settingsUnsupported:
          "Ten komputer nie obsługuje zmian ustawień lokalnych w repozytorium.",
        settingsRemove: "Usuń wartość lokalną repozytorium",
        settingsSave: "Zapisz wartość lokalną w repozytorium",
        settingsRemoveEffect:
          "Usuń {{key}} z lokalnej konfiguracji tego repozytorium. Zastąpienia drzewa roboczego i konfiguracja globalna pozostają niezmienione; pliki robocze i indeks zostają zachowane.",
        settingsSaveEffect:
          "Ustaw {{key}} na {{value}} w lokalnej konfiguracji tego repozytorium. Zastąpienia drzewa roboczego i konfiguracja globalna pozostają niezmienione; pliki robocze i indeks zostają zachowane.",
        settingsConfiguration: "Konfiguracja lokalna w repozytorium",
        settingsEditor: "Edytuj ustawienie lokalne repozytorium",
        settingsReview: "Przejrzyj zmianę ustawień",
        settingsEditScope:
          "Zmieni się tylko lokalna konfiguracja tego repozytorium. Zastąpienia drzewa roboczego, dołączone pliki i konfiguracja globalna zostają zachowane.",
        settingsLocalValue: "Wartość lokalna repozytorium",
        settingsChoose: "Wybierz wartość ustawienia",
        settingsRemoveScope:
          "Usunięcie tej wartości lokalnej może spowodować ujawnienie innej skonfigurowanej wartości. Wartości globalne i uwzględnione nie zostały sprawdzone.",
        settingsUnset: "Nie ustawiono w tym pliku",
        settingsDuplicate: "Niedostępne: wiele wartości",
        settingsInvalidValue: "Niedostępne: nieprawidłowa wartość",
        settingsWorktreeValue: "Wartość drzewa roboczego",
        settingsEdit: "Edytuj wartość lokalną w repozytorium",
        settingsWorktreeDisabled:
          "Konfiguracja drzewa roboczego jest wyłączona.",
        settingsWorktreeOverride:
          "Wartości drzewa roboczego mogą przesłaniać wartości lokalne w repozytorium. Nie są one tutaj edytowane.",
        settingsObservedScope:
          "Są to wartości w repozytorium i odpowiednie pliki konfiguracyjne drzewa roboczego, a nie efektywne ustawienia globalne.",
        settingsIncludes:
          "Wykryto dołączone pliki konfiguracyjne, ale ich wartości nie zostały odczytane.",
        settingsPending: "Trwa operacja repozytorium.",
        settingsDenied:
          "Ustawienia repozytorium nie są dostępne przy bieżącym dostępie tego projektu.",
        settingsUnknown:
          "Wynik zmiany ustawień jest nieznany. Sprawdź świeże ustawienia repozytorium przed kolejną zmianą.",
      },
      label: "GitHub",
      subtitle:
        "Zmiany, historia, gałęzie, drzewa robocze i żądania ściągnięcia",
      section: "GitHub widok",
      notGit:
        "Kontrole GitHub wymagają repozytorium Git. Pliki pozostają dostępne w Eksploratorze.",
      history: "Historia",
      branches: "Gałęzie",
      worktrees: "Drzewa robocze",
      pullRequest: "Pociągnij żądanie",
      pullRequest_mr: "Żądanie połączenia",
      changes: "Zmiany",
      currentWorktree: "Bieżące drzewo pracy",
      switchWorktree: "Przełącz drzewo robocze: {{name}}",
      openChanges: "Otwórz zmiany w Eksploratorze",
      changesNeedUpdate:
        "Zaktualizuj Amble na tym komputerze, aby przeglądać i umieszczać pliki tutaj. Zmiany pozostają dostępne w Eksploratorze.",
      repositoryName: "Magazyn",
      currentBranch: "Obecny oddział",
      upToDate: "Na bieżąco z {{upstream}}",
      selectCommit: "Wybierz zatwierdzenie",
      selectCommitHint:
        "Wybierz zatwierdzenie z historii, aby przejrzeć zmiany w nim zawarte.",
      loading: "Ładowanie repozytorium…",
      retry: "Spróbuj ponownie",
      refresh: "Odśwież",
      gitActions: "Git działania",
      help: {
        action: "Pomoc",
        title: "Git pomocy",
        back: "Powrót do repozytorium",
        allTopics: "Wszystkie tematy",
        search: "Wyszukaj Git pomoc",
        noResults:
          "Żaden temat nie pasuje. Wypróbuj polecenie Git lub krótszą frazę.",
        language:
          "Git przewodniki są obecnie w języku angielskim. Przykłady wyjaśniają polecenia terminala; nie prowadzą ich.",
        inAmble: "W Amble",
        howTo: "Jak z niego korzystać",
        examples: "Przykłady terminali",
        exampleHint:
          "Zamień przykładowe ścieżki, gałęzie i nazwy zatwierdzeń. Przeczytaj kroki przed użyciem polecenia.",
        caution: "Zanim będziesz kontynuować",
        manual: "Otwórz Git podręcznik",
        related: "Powiązane tematy",
        loading: "Ładowanie Git pomocy…",
      },
      offline:
        "Komputer odłączony. Wyświetlanie ostatnich znanych danych repozytorium.",
      statusError:
        "Nie można wczytać stanu repozytorium. Użyj opcji Odśwież, aby spróbować ponownie.",
      detachedHead: "Odłączona GŁOWA",
      uncommitted: "Niezatwierdzone zmiany",
      syncStatus: "{{ahead}} naprzód · {{behind}} za {{upstream}}",
      current: "Bieżący",
      historyTitle: "Zaangażuj historię",
      searchHistory: "Szukaj zatwierdzeń według wiadomości, autora lub SHA",
      searchCommits: "Wyszukaj zatwierdzenia",
      clearSearch: "Wyczyść wyszukiwanie",
      recent: "Najnowsza historia",
      ahead: "Przed bazą",
      onBase: "Na bazie",
      onBaseBranch: "Na {{branch}}",
      openCommit: "Otwórz zatwierdzenie",
      changedFiles: "{{count}} zmienił pliki",
      unpushed: "Niepchnięty",
      local: "Lokalnie",
      remote: "Zdalny",
      branchSync: "{{ahead}} przed nami · {{behind}} za pilotem",
      noCommits: "Żadne zatwierdzenia nie pasują do tego widoku.",
      historyLimit:
        "Zatwierdzenia przed bazą i 10 najnowszych zatwierdzeń bazowych.",
      historyUnsupported:
        "Zaktualizuj komputer, aby wyświetlić historię zatwierdzeń.",
      historyError: "Nie można wczytać historii zatwierdzeń.",
      switchBranch: "Zmień oddział",
      searchBranches: "Przeszukuj oddziały lokalne i zdalne",
      searchBranchesShort: "Szukaj oddziałów",
      noBranches: "Brak pasujących gałęzi.",
      branchesError: "Nie można załadować gałęzi.",
      branchLimit: "Do 200 meczów. Szukaj, aby znaleźć inny oddział.",
      archivesShow: "Zarchiwizowane obszary robocze",
      archivesBack: "Aktywne obszary robocze",
      archivesRecovery:
        "Otwórz zarchiwizowany obszar roboczy, aby sprawdzić proces odzyskiwania. Przywróć to osobna, jawna akcja; usuniętych niezatwierdzonych zmian nie można odzyskać.",
      archivesEmpty: "Brak zarchiwizowanych obszarów roboczych na tej stronie.",
      archivesOpen: "Przejrzyj odzyskiwanie",
      archivesOpenNamed: "Sprawdź odzyskiwanie dla {{name}}",
      archivesPrevious: "Poprzednia strona",
      archivesNext: "Następna strona",
      archivesArchive: "Archiwizuj obszar roboczy…",
      archivesArchiveNamed: "Archiwum {{name}}",
      archivesArchiveUnavailable:
        "Archiwizacja jest niedostępna do czasu sprawdzenia obecnego, zarządzanego i odblokowanego połączonego drzewa roboczego.",
      worktreesTitle: "Amble drzewa robocze",
      worktreesScope:
        "Obszary robocze dla tego projektu zarejestrowane w Amble na tym komputerze.",
      worktree: "Drzewo pracy",
      localCheckout: "Lokalny obszar roboczy",
      newWorkspace: "Nowe",
      open: "Otwórz",
    },
  },
  toolCallDetails: {
    error: "Błąd",
    empty: "Brak dodatkowych szczegółów",
    input: "Wejście",
    output: "Wyjście",
    subAgentActivity: "Działalność sub-agenta",
  },
  turnSummary: {
    details: "Wyświetl szczegóły skrętu",
    sentBy: "Wysłane przez {{name}}",
    showMore: "Pokaż więcej",
    showLess: "Pokaż mniej",
  },
  toolCallGroup: {
    thought: "Myśl",
    editedFiles: {
      one: "edytowany plik {{count}}.",
      other: "edytowane {{count}} plików",
    },
    commands: {
      one: "uruchomił polecenie {{count}}.",
      other: "uruchomił polecenia {{count}}.",
    },
    readFiles: {
      one: "przeczytaj plik {{count}}.",
      other: "przeczytaj {{count}} plików",
    },
    searches: {
      one: "przeszukano {{count}} czas",
      other: "przeszukano {{count}} razy",
    },
    otherTools: {
      one: "użyto {{count}} innego narzędzia",
      other: "użył {{count}} innych narzędzi",
    },
    paseoCalls: {
      one: "zwany Amble {{count}} czasem",
      other: "wywoływany Amble {{count}} razy",
    },
    and: "I",
  },
  renameModal: {
    rename: "Zmień nazwę",
    saving: "Oszczędność...",
  },
  sidebarCallout: {
    dismiss: "Zamknij",
    olderRelayDevice: {
      title: "Urządzenie wymaga aktualizacji",
      description:
        "Urządzenie ze starszym Amble próbowało połączyć się przez przekaźnik. Zaktualizuj Amble na tym urządzeniu.",
    },
  },
  contextWindow: {
    noData: "Brak danych kontekstowych",
    accessibilityNoData: "Okno kontekstowe: Brak danych kontekstowych",
    title: "Okno kontekstowe",
    used: "{{percentage}}% wykorzystano",
    tokens: "{{used}} / {{max}} żetony",
    sessionCost: "Koszt sesji {{cost}}",
    accessibility: "Wykorzystano okno kontekstowe {{percentage}}%.",
  },
  review: {
    feedback: {
      send: "Wyślij opinię ({{count}})",
      sending: "Wysyłam opinię ({{count}})",
      chooseAgent: "Wybierz agenta",
      sent: "Opinia wysłana do {{recipient}}",
      "no-agents":
        "Otwórz kartę agenta w tym obszarze roboczym, aby wysłać opinię.",
      disconnected: "Połącz się z gospodarzem, aby przesłać opinię.",
      "no-context": "Zapisane komentarze nie pasują już do tej różnicy.",
      failed: "Nie udało się wysłać opinii. Spróbuj ponownie.",
      prompt: "Proszę zająć się tą recenzją kodu.",
    },
    comment: {
      add: "Dodaj komentarz do recenzji",
      edit: "Edytuj komentarz do recenzji",
      delete: "Usuń komentarz do recenzji",
      label: "Przejrzyj komentarz",
      placeholder: "Zostaw komentarz",
      cancel: "Anuluj",
      cancelAccessibility: "Anuluj komentarz do recenzji",
      save: "Komentarz",
      saveAccessibility: "Zapisz komentarz do recenzji",
    },
  },
  providerUsage: {
    checkUsage: "Sprawdź użycie",
    checkUsageHint: "Dotyczy {{host}} na każdym urządzeniu",
    off: "Użycie jest wyłączone w dniu {{host}}.",
    turnOn: "Włącz",
    options: "Ustawienia",
    host: "Gospodarz",
    refreshFailed: "Nie można odświeżyć użycia",
    notFetched:
      "Jeszcze nie sprawdzone. {{source}} aktualizacje użytkowania tylko po odświeżeniu.",
    noHosts: "Brak podłączonych hostów",
    agentError: "Nie można załadować wykorzystania: {{reason}}",
    pin: "Przypnij",
    unpin: "Odepnij",
    displayAs: "Procenty",
    displayUsed: "Używany",
    displayRemaining: "Pozostały",
    showInSidebar: "Podsumowanie na pasku bocznym",
    showInSidebarHint: "Przypięte okna są widoczne w stopce paska bocznego",
    runToRefresh: "Uruchom {{command}}, aby go odświeżyć.",
    signInAgain: "Zaloguj się ponownie.",
    loginRejected: "Logowanie odrzucone (HTTP {{status}}). {{remedy}}",
    loginExpired: "Logowanie wygasło {{relativeTime}}. {{remedy}}",
    title: "Planuj wykorzystanie",
    refresh: "Odśwież",
    reorderCard: "Zmień kolejność {{source}}",
    sources: "Źródła",
    sourcesCount: "{{shown}} z {{total}}",
    providerInactive: "Dostawca nieaktywny",
    allSourcesHidden: "Nie pokazano żadnych źródeł użycia",
    chooseSources: "Wybierz źródła",
    refreshAll: "Odśwież wszystko",
    refreshing: "Orzeźwiający...",
    loading: "Ładowanie użycia...",
    empty: "Brak danych o użytkowaniu",
    errorTitle: "Nie można wczytać użycia",
    hostUnavailable: "Połącz się z {{host}}, aby zobaczyć wykorzystanie",
    hostUpgradeRequired: "Zaktualizuj {{host}}, aby zobaczyć użycie",
    clientUnavailable: "Połączenie z hostem nie jest gotowe",
    retry: "Spróbuj ponownie",
    tooltipLoading: "Ładowanie wykorzystania planu...",
    status: {
      error: "Błąd",
      unavailable: "Niedostępne",
    },
    values: {
      used: "{{percentage}} użyte",
      remaining: "{{amount}} pozostało",
    },
    labels: {
      session: "Sesja",
      weekly: "Tygodnik",
      monthly: "Miesięczny",
      codeReview: "Przegląd kodu",
      credits: "Kredyty",
      monthlyCredits: "Kredyty miesięczne",
    },
    duration: {
      days: "{{value}}d",
      hours: "{{value}}godz",
      minutes: "{{value}}m",
      pair: "{{first}} {{second}}",
    },
    timing: {
      lastUpdated: "Ostatnia aktualizacja {{relativeTime}}",
      noSuccessfulUpdate: "Brak pomyślnej aktualizacji",
      resetTimePassed: "Minął czas resetowania",
      resettingNow: "resetuję się teraz",
      resetsIn: "resetuje się w {{duration}}",
      retryingIn: "Ponawianie próby za {{duration}}",
      resetsAtWeekday: "{{weekday}} {{time}}",
      resetsAtDate: "{{date}}, {{time}}",
      limitReached: "Limit osiągnięty",
      mayHaveRunOut: "Może się skończył",
      runsOutAt: "kończy się {{time}}",
      justNow: "właśnie",
      daysAgo: "{{value}}d temu",
      hoursAgo: "{{value}}godz. temu",
      minutesAgo: "{{value}}m temu",
      updated: "Zaktualizowano {{relativeTime}}",
      runsOutNow: "kończy się teraz",
      runsOutIn: "kończy się za {{duration}}",
    },
    account: {
      weeklyRemaining: "{{percent}}% pozostało tygodniowo",
      monthlyRemaining: "{{percent}}% pozostałych miesięcznych",
      usageFailed: "Użycie nie powiodło się",
      weeklyUnavailable: "Tygodniowe użycie niedostępne",
      drawerLabel: "{{account}}, {{summary}}",
    },
  },
  settings: {
    title: "Ustawienia",
    loading: "Ładowanie ustawień...",
    groups: {
      app: "To urządzenie",
      host: "Gospodarz",
      thisDevice: "To urządzenie",
      computer: "Komputery",
      interface: "Interfejs",
      behavior: "Zachowanie",
      notifications: "Powiadomienia",
      access: "Dostęp",
      extensions: "Rozszerzenia",
      support: "Wsparcie",
    },
    hostPicker: {
      switchHost: "Zmień hosta",
      local: "Lokalnie",
    },
    backToWorkspace: "Wstecz",
    addHost: "Dodaj hosta",
    enableBuiltInDaemon: "Włącz wbudowanego demona",
    projects: "Projekty",
    projectList: {
      hostLoadFailed:
        "Nie można załadować projektów z hosta {{hostName}}: {{message}}",
      editProject: "Edytuj {{projectName}}",
    },
    groupInfo: "O {{title}}",
    sections: {
      general: "Ogólny",
      hosts: "Zastępy niebieskie",
      chat: "Czat",
      chatAndPanes: "Czat i panele",
      appearance: "Wygląd",
      sidebar: "Pasek boczny",
      editor: "Redaktor",
      files: "Pliki",
      terminal: "Terminal",
      browser: "Przeglądarka",
      shortcuts: "Skróty",
      integrations: "Integracje",
      notifications: "Powiadomienia",
      permissions: "Uprawnienia",
      diagnostics: "Diagnostyka",
      about: "O",
      marketplace: "Rynek",
      account: "Konto",
      billing: "Rozliczenie",
      watch: "Zegarek Apple",
      pairDevice: "Sparuj urządzenie",
      layout: "Układ",
      voice: "Głos",
      validate: "Uprawomocnić",
    },
    clientHosts: {
      title: "Uratowani gospodarze",
      info: "Hosty, z którymi łączy się to urządzenie. Nazwy, ikony, plakietki i trasy mają wpływ tylko na to urządzenie.",
      backToHosts: "Wracając do gospodarzy",
      routesTitle: "Jak to urządzenie się łączy",
      routesInfo:
        "Zapisane trasy, którymi to urządzenie łączy się z tym hostem. Amble wybiera najszybszą dostępną trasę.",
      addRoute: "Dodaj trasę",
      activeRoute: "Aktywne",
    },
    layout: {
      openInSidePane: {
        title: "Otwarta lokalizacja",
        destinations: {
          main: "Panel główny",
          side: "Ubocznie",
          explorer: "Pasek boczny Eksploratora",
        },
        sources: {
          explorerFiles: {
            label: "Kliknięcie pliku na pasku bocznym Eksploratora",
            description:
              "Otwórz pliki wybrane na pasku bocznym Eksploratora obok swojej pracy",
          },
          diffs: {
            label:
              "Kliknięcie zmiany na pasku bocznym Eksploratora lub na czacie",
            description:
              "Otwórz różnice z rozmów Eksploratora i agentów obok swojej pracy",
          },
          chatFiles: {
            label: "Kliknięcie pliku na czacie agenta",
            description:
              "Otwórz łącza do plików i pliki wywołań narzędzi obok konwersacji",
          },
          diffFiles: {
            label: "Kliknięcie pliku w pliku różnicowym",
            description:
              "Pliki open source wybrane z znajdującego się obok pliku różnicowego",
          },
          subagents: {
            label: "Kliknięcie subagenta na czacie agenta",
            description: "Otwórz podagentów obok swojego agenta nadrzędnego",
          },
          pullRequests: {
            label:
              "Kliknięcie żądania ściągnięcia na pasku bocznym Eksploratora",
            description: "Otwórz szczegóły żądania ściągnięcia obok zmian",
          },
          serviceUrls: {
            label: "Kliknięcie usługi skryptu URL",
          },
        },
      },
    },
    editor: {
      title: "Redaktor",
      vimKeybindings: "Skróty klawiszowe Vima",
      vimHint: "Dotyczy plików źródłowych w Internecie i na komputerze.",
    },
    files: {
      title: "Pliki",
      askEveryTime: "Zapytaj za każdym razem",
      askAgain: "Zapytaj ponownie",
      askAgainFor: "Zapytaj ponownie o {{label}}",
      unavailable: "Nie na podłączonym hoście",
      empty: "Panele plików pojawiają się tutaj, gdy wtyczka je doda",
    },
    notifications: {
      title: "Powiadomienia",
      enabled: {
        label: "Włącz powiadomienia",
        description:
          "Otrzymuj powiadomienia od agentów, terminali i wtyczek na tym urządzeniu",
        pausedDescription:
          "Wszystkie powiadomienia, łącznie z wtyczkami, są wstrzymane na tym urządzeniu",
      },
      events: {
        title: "Wydarzenia",
        agentPermission: {
          label: "Agent potrzebuje pozwolenia",
          description: "Zatwierdzenia, plany i pytania",
        },
        agentError: {
          label: "Agent popełnił błąd",
          description: "Gdy agent zatrzymuje się z powodu błędu",
        },
        agentFinished: {
          label: "Agent skończył",
          description: "Kiedy agent zakończy turę",
        },
        terminalNeedsInput: {
          label: "Terminal wymaga wprowadzenia danych",
          description: "Gdy polecenie terminala oczekuje na wprowadzenie",
        },
        terminalFinished: {
          label: "Terminal gotowy",
          description: "Po zakończeniu polecenia terminala",
        },
      },
      plugins: {
        title: "Wtyczki",
        enabled: {
          label: "Powiadomienia o wtyczkach",
          description:
            "Zezwalaj zainstalowanym wtyczkom na wysyłanie powiadomień",
        },
        empty:
          "Zainstalowane wtyczki pojawiają się tutaj, więc możesz je wyciszyć indywidualnie",
      },
      legacyHostTitle: "Zaktualizuj hosta, aby uzyskać preferencje push",
      legacyHostHint:
        "Zaktualizuj podłączone hosty, aby zsynchronizować niestandardowe preferencje powiadomień push z tego urządzenia",
      desktop: {
        title: "Systemowy",
      },
      permission: "Zezwolenie na powiadomienie",
      refreshAccessibility: "Odśwież pozwolenie na powiadomienia",
      playSound: "Odtwórz dźwięk",
      playSoundHint: "Odtwórz dźwięk, gdy nadejdzie powiadomienie na pulpicie",
      test: "Powiadomienie testowe",
      testHint: "Wyślij powiadomienie, korzystając z tych ustawień",
      permissionRequired: "Zezwól na dostęp do powiadomień przed testowaniem",
      send: "Wyślij",
      sending: "Przesyłka...",
      sentTitle: "Wysłano powiadomienie testowe",
      sentDescription: "Amble przekazał powiadomienie systemowi operacyjnemu.",
      sendFailedTitle: "Nie można wysłać powiadomienia testowego",
      scopeHint:
        "Wybierz, co Ci przeszkadza na tym urządzeniu. Pozostałe Twoje urządzenia zachowują własne ustawienia.",
      info: "Alerty dotyczące rozmowy pozostają ciche, dopóki są widoczne i skupione. Uprawnienia do powiadamiania systemu nadal obowiązują.",
      permissionsLink: "Otwórz uprawnienia",
      mode: {
        title: "Powiadom mnie o",
        mine: {
          label: "Tylko moje podpowiedzi",
          description:
            "Ostrzegają Cię tylko monity wysłane z tego urządzenia, w tym monity oczekujące w kolejce. Wybierz poniżej, które wydarzenia.",
        },
        all: {
          label: "Cała aktywność",
          description:
            "Ostrzegają Cię wszystkie monity, a także terminale wymagające uwagi i aplikacje, które nie uruchamiają się. Wybierz poniżej, które wydarzenia.",
        },
        off: {
          label: "Wyłączone",
          description:
            "Wyłącza alerty o aktywności na tym urządzeniu. Aktualizacje, błędy i prośby o pozwolenie pozostają widoczne w Amble.",
        },
      },
      sound: {
        title: "Dźwięk i test",
      },
      delivery: {
        title: "Stan dostawy",
        disconnected:
          "Podłącz ponownie ten komputer, aby zastosować zmiany w powiadomieniach.",
        oldHost:
          "Zaktualizuj hosta Amble tego komputera, aby móc korzystać z ustawień powiadomień.",
      },
      digest: {
        title: "Zakończ podsumowania",
        scopeHint:
          "Rutynowe prace zakończone są grupowane na tym urządzeniu. Pozostałe Twoje urządzenia zachowują własne ustawienia.",
        enabled: {
          label: "Grupa zakończyła pracę",
          hint: "Łączy alerty dotyczące gotowych agentów w jedno podsumowanie. Prośby o pozwolenie, awarie i uwaga terminala zawsze docierają natychmiast.",
        },
        interval: {
          label: "Wysyłaj podsumowanie co",
          option: "Co {{minutes}} minut",
        },
        summary: {
          title: "{{count}} ukończeń",
          more: "+{{count}} więcej",
          truncated: "W tym podsumowaniu pominięto wcześniejsze powiadomienia.",
        },
      },
    },
    hostSections: {
      projects: "Projekty",
      connections: "Znajomości",
      agents: "Agenci",
      tools: "Narzędzia i podpowiedzi",
      agentProfiles: "Profile agentów",
      metadata: "Metadane",
      voice: "Głos",
      workspaces: "Obszary robocze",
      providers: "Dostawcy",
      usage: "Stosowanie",
      terminals: "Terminale",
      plugins: "Wtyczki",
      host: "Przegląd",
      daemon: "Demon",
      startup: {
        label: "Otwórz Amble podczas uruchamiania",
        hint: "Otwórz Amble podczas logowania się na tym komputerze",
        loading: "Ładowanie ustawień uruchamiania...",
        saving: "Oszczędność...",
        development: "Dostępne w zainstalowanej aplikacji komputerowej",
        approval:
          "Zezwól na Amble w macOS Ustawienia systemowe > Ogólne > Elementy logowania",
        blocked: "Włącz Amble w Windows Ustawienia > Aplikacje > Uruchamianie",
        loadFailed:
          "Nie można wczytać ustawień uruchamiania. Spróbuj ponownie. (DESKTOP_STARTUP_READ_FAILED)",
        saveFailed:
          "Nie można zmienić ustawień uruchamiania. Spróbuj ponownie. (DESKTOP_STARTUP_SAVE_FAILED)",
        retry: "Spróbuj ponownie",
      },
      providerUpdates: {
        title: "Aktualizacje dostawcy CLI.",
        label: "Automatycznie aktualizuj dostawcę CLI.",
        hint: "Sprawdzaj co 5 godzin i instaluj na tym komputerze aktualizacje obsługiwane przez Amble. Uruchamianie sesji i niestandardowe CLI polecenia pozostają niezmienione.",
        loading: "Ładowanie ustawień aktualizacji tego komputera…",
        saving: "Zapisywanie…",
        offline:
          "Połącz się z tym komputerem, aby zmienić automatyczne aktualizacje.",
        unavailable:
          "Nie można załadować ustawień aktualizacji tego komputera. Połącz się ponownie, aby spróbować jeszcze raz.",
        failed:
          "Nie można zapisać aktualizacji automatycznych. Spróbuj ponownie. (PROVIDER_AUTO_UPDATE_SAVE_FAILED)",
        lastChecked: "Ostatnio sprawdzane {{time}}.",
        status: {
          updated: "Zaktualizowano {{providers}}.",
          upToDate: "Wszystkie obsługiwane CLI są aktualne.",
          noneChecked: "Żaden zainstalowany CLI nie może zgłosić aktualizacji.",
          failed:
            "{{provider}} nie mogło zaktualizować. Otwórz Ustawienia > AI i agenci i tam je zaktualizuj. ({{reason}})",
          failedUnknown:
            "Dostawca CLI nie mógł dokonać aktualizacji. Otwórz Ustawienia > Sztuczna inteligencja i agenci i tam wypróbuj aktualizację.",
        },
      },
      extensions: "Rozszerzenia",
      webAccess: {
        connectionDisabled:
          "Połączenia internetowe są wyłączone. Włącz Dostęp internetowy, aby móc korzystać z łączy do parowania i odkrywania kont.",
        activationFailed:
          "Nie udało się włączyć połączeń internetowych. Sprawdź ustawienia uruchamiania przekaźnika na tym komputerze, a następnie spróbuj ponownie.",
        on: "Dostęp do Internetu jest dozwolony. Dostępność przekaźnika zależy od ustawień i połączenia tego komputera.",
        off: "Dostęp do sieci jest zablokowany. Amble połączenia przekaźnikowe z tym komputerem są wyłączone.",
        loading: "Ładowanie dostępu do Internetu…",
        failed: "Nie można połączyć się z gospodarzem.",
        title: "Dostęp do Internetu",
        label: "Dostęp do Internetu",
        readOnlyOn: "Dostęp do Internetu dozwolony",
        readOnlyOff: "Dostęp do sieci zablokowany",
        confirmTitle: "Odłączyć się od sieci?",
        confirmMessage:
          "Spowoduje to zatrzymanie przekaźnika i usunięcie dostępu do tego komputera poza siecią. Sparowane urządzenia muszą znajdować się w tej samej sieci lokalnej. Tutaj możesz ponownie włączyć dostęp do Internetu.",
        confirmAction: "Odłączyć",
      },
      lockedHost: {
        title: "Kiedy ten komputer jest zablokowany",
        label: "Zezwalaj na pracę zdalnego agenta, gdy jest zablokowany",
        desktopLabel: "Zezwalaj na zdalny pulpit, gdy jest zablokowany",
        desktopHint:
          "Pozwól urządzeniom z dostępem do komputera stacjonarnego wyświetlać i sterować ekranem blokady, jeśli macOS na to pozwala. Twoje hasło do komputera Mac jest nadal wymagane. Kontynuuj pracę Amble, a Twój Mac nie śpi.",
        locked: "Komputer jest obecnie zablokowany",
        unlocked: "Komputer jest obecnie odblokowany",
        loading: "Ładowanie stanu hosta…",
        enabled: "Włączony",
        disabled: "Wyłączony",
        failed: "Nie można połączyć się z gospodarzem.",
      },
      mcp: "Narzędzia",
      skills: "Umiejętności",
      integrations: "Znajomości",
      addons: "Dodatki",
      performance: "Wydajność",
      network: "Sieć",
      containers: "Kontenery",
      remoteDesktop: "Pulpit zdalny",
      pairDevice: "Sparowane urządzenia",
    },
    plugins: {
      gallery: {
        tabs: {
          installed: "Zainstalowane",
          installedCount: "Zainstalowano · {{count}}",
          browse: "Przeglądać",
        },
        search: {
          installed: "Wyszukiwanie zainstalowane",
          browse: "Szukaj wtyczek",
          clear: "Wyczyść wyszukiwanie",
        },
        filters: {
          category: "Kategoria",
          allCategories: "Wszystkie kategorie",
          sort: "Sortuj",
          popular: "Większość zainstalowana",
          recent: "Niedawno zaktualizowany",
          name: "Nazwa",
        },
        sections: {
          updates: "Aktualizacje",
          installed: "Zainstalowane",
          featured: "Wyróżniony",
          all: "Wszystkie wtyczki",
          overview: "Przegląd",
          details: "Szczegóły",
        },
        installs: "{{installs}} instaluje",
        installs_one: "{{installs}} zainstaluj",
        menu: "Więcej działań wtyczek",
        actions: {
          install: "Zainstaluj",
          installing: "Instaluję…",
          installed: "Zainstalowane",
          retry: "Spróbuj ponownie",
          update: "Aktualizuj",
          updating: "Aktualizowanie…",
          autoUpdate: "Aktualizuj automatycznie",
          updateAll: "Zaktualizuj wszystko",
          turnOn: "Włącz",
          turnOnAll: "Włącz wtyczki",
          turnOff: "Wyłącz wtyczki",
          installFromSource: "Zainstaluj ze źródła",
          submit: "Prześlij wtyczkę",
          repository: "Magazyn",
          showMore: "Pokaż więcej",
          browse: "Przeglądaj wtyczki",
          reportBug: "Zgłoś błąd",
          viewOnNpm: "Zobacz na npm",
          sponsor: "Sponsor",
          sponsorPlatforms: {
            github: "Sponsoruj na GitHub",
            kofi: "Wsparcie dla Ko-fi",
            buymeacoffee: "Kup mi kawę",
            opencollective: "Sponsor w Open Collective",
            patreon: "Wsparcie na Patreonie",
            polar: "Sponsoruj na Polar",
            liberapay: "Przekaż darowiznę na Liberapay",
            paypal: "Przekaż darowiznę za pośrednictwem PayPal",
          },
        },
        off: {
          title: "Wtyczki są wyłączone w dniu {{host}}",
        },
        empty: {
          noMatches: "Żadne wtyczki nie pasują",
        },
        directory: {
          errorTitle: "Nie można załadować katalogu wtyczki",
          update: "Zaktualizuj tego hosta, aby przeglądać wtyczki",
        },
        install: {
          title: "Zainstalować {{name}}?",
          sourceTitle: "Zainstaluj ze źródła",
          author: "Autor",
          source: "Źródło",
          version: "Wersja",
          warningTitle: "Działa z Twoim dostępem w {{host}}",
          warningDescription:
            "Wtyczki nie są piaskownicą. Instaluj tylko zaufany kod.",
          turnsOn:
            "Wtyczki nie są piaskownicą. Instalacja włącza także wtyczki.",
          reviewNotesWarning:
            "Ta wersja zawiera {{count}} uwagi do recenzji. Sprawdź kartę wyników przed instalacją.",
        },
        update: {
          updated: "{{name}} zaktualizowano",
          updatedMany: "{{count}} wtyczki zaktualizowane",
        },
        details: {
          license: "Licencja",
          updated: "Zaktualizowano",
          published: "Opublikowany",
          compatibility: "Zgodność",
          platforms: "Platformy",
          platformNames: {
            desktop: "Komputer",
            web: "Sieć",
            mobile: "Przenośny",
            ios: "iOS",
            android: "Android",
          },
          openImage: "Otwórz obraz",
          author: "Autor",
          morePlugins: "{{count}} wtyczki",
        },
        page: {
          tabs: {
            settings: "Ustawienia",
            overview: "Przegląd",
            scorecard: "Karta wyników",
            updates: "Aktualizacje",
            updatesCount: "Aktualizacje · {{count}}",
            details: "Szczegóły",
          },
          updateHostRequired:
            "Zaktualizuj swojego hosta Amble, aby wyświetlić karty wyników wtyczek i historię wersji.",
          scorecard: {
            notice:
              "Zautomatyzowany i wspomagany sztuczną inteligencją przegląd wersji {{version}}. Pozytywna recenzja nie jest gwarancją bezpieczeństwa.",
            reviewPolicy: "Przejrzyj zasady",
            health: "Zdrowie",
            review: "Przegląd",
            healthGrades: {
              excellent: "Doskonały",
              good: "Dobry",
              fair: "Sprawiedliwy",
              low: "Niski",
            },
            reviewStatuses: {
              passed: "zakończono pomyślnie",
              passed_with_notes: "Przekazano z notatkami",
              unreviewed: "Nierecenzowane",
            },
            signals: {
              hygiene: "Higiena",
              maintenance: "Konserwacja",
              responsiveness: "Reakcja na coś",
              adoption: "Przyjęcie",
            },
            groups: {
              notes: "Przejrzyj notatki",
              passed: "zakończono pomyślnie",
              capabilities: "Możliwości i dostęp",
            },
            noIssues:
              "Podczas przeglądu wersji {{version}} nie znaleziono żadnych problemów.",
            notesCount:
              "{{count}} Znaleziono notatki kontrolne dla wersji {{version}}.",
            unreviewedSummary:
              "Ta wersja nie przeszła jeszcze pełnej, ustrukturyzowanej recenzji.",
            reviewPr: "Recenzja PR",
            baselineTitle: "Zrecenzowano w dniu {{date}}",
            baselineBody:
              "Ten wpis przeszedł kontrolę rejestru przed włączeniem strukturalnych kart wyników.",
          },
          updates: {
            currentPin: "Aktualny pin",
            githubRelease: "GitHub wydanie",
            commitSnapshot: "Zatwierdź migawkę",
            npmPackage: "npm pakiet",
            viewAllReleases: "Wyświetl wszystkie wydania na GitHub",
            viewRepository: "Zobacz repozytorium",
          },
          related: {
            title: "Powiązane wtyczki",
          },
        },
        missing: "Ta wtyczka nie jest zainstalowana ani wymieniona",
      },
      title: "Wtyczki",
      screens: {
        open: "Otwórz",
        offline: "Połącz się z tym hostem, aby otworzyć ustawienia wtyczki.",
        update: "Zaktualizuj tego hosta, aby móc korzystać z ustawień wtyczki.",
        unavailable: "Ten ekran ustawień wtyczki jest niedostępny.",
        backToPlugins: "Wracając do wtyczek",
      },
      clientExecution: {
        promptTitle: "Zezwolić na wtyczkę w tej aplikacji?",
        promptDescription:
          "Ta wtyczka uruchamia kod poza piaskownicą w Amble i może dotrzeć do podłączonych hostów. Zezwalaj tylko na wtyczki, którym ufasz.",
        pluginLabel: "Wtyczka",
        hostLabel: "Gospodarz",
        queueProgress: "{{step}} z {{total}}",
        allow: "Zezwól",
        decline: "Nie pozwalaj",
        blockedBadge: "zablokowany",
        blockedTitle: "Zablokowano na tym urządzeniu",
        blockedDescription:
          "Ta wtyczka działa na hoście, ale jej kod aplikacji jest tutaj zablokowany.",
        surfaceBlocked:
          "Kod aplikacji dla tej wtyczki jest zablokowany na tym urządzeniu.",
        allowAction: "Zezwól na tym urządzeniu",
        blockAction: "Zablokuj na tym urządzeniu",
        allowedToast: "Dozwolone {{name}} na tym urządzeniu",
        blockedToast: "Zablokowano {{name}} na tym urządzeniu",
      },
      trustedTitle: "Wtyczki to zaufany kod",
      trustedDescription:
        "Działają na tym hoście i w aplikacji bez piaskownicy. Instaluj tylko zaufany kod.",
      globalTitle: "Wtyczki",
      globalHint: "Globalny przełącznik dla każdej skonfigurowanej wtyczki",
      sourceLabel: "Źródło wtyczki",
      sourcePlaceholder: "właściciel/slug, katalog, pakiet Git URL lub npm",
      docs: "Dokumenty",
      install: "Zainstaluj wtyczkę",
      installing: "Instaluję…",
      logs: {
        action: "Dzienniki",
        title: "Dzienniki: {{name}}",
        loading: "Ładuję logi…",
        refresh: "Odśwież",
        refreshing: "Orzeźwiający…",
        errorTitle: "Nie można załadować dzienników wtyczek",
        empty: "Nie ma jeszcze wyjścia wtyczki",
      },
      status: {
        running: "W toku",
        disabled: "wyłączony",
        failed: "nie powiodło się",
      },
      actions: {
        menu: "Działania dla {{name}}",
        settings: "Ustawienia",
        reload: "Przeładować",
        reloading: "Ładuję ponownie…",
        enable: "Włączać",
        enabling: "Włączam…",
        disable: "Wyłączyć",
        disabling: "Wyłączam…",
        remove: "Odinstaluj",
        removing: "Odinstalowywanie…",
      },
      feedback: {
        installed: "Zainstalowano {{name}}",
        reload: "Załadowano ponownie {{name}}",
        enable: "Włączono {{name}}",
        disable: "Wyłączone {{name}}",
        remove: "Odinstalowano {{name}}",
        kept: "Zachowane {{name}}",
        globalEnabled: "Wtyczki włączone",
        globalDisabled: "Wtyczki wyłączone",
      },
      removeConfirmTitle: "Odinstalować {{name}}?",
      removeConfirmMessage:
        "Pobrane pliki i ustawienia na tym hoście zostaną usunięte.",
      removeConfirmLocalMessage:
        "Jego ustawienia zostały usunięte. Jego folder pozostaje na dysku.",
      states: {
        offlineTitle: "Host wtyczki jest offline",
        offlineDescription:
          "Połącz się ponownie z tym hostem, aby zarządzać jego wtyczkami.",
        updateTitle: "Zaktualizuj tego hosta, aby zarządzać wtyczkami",
        sourceUpdateTitle: "Zaktualizuj tego hosta, aby zainstalować wtyczki",
        loading: "Ładowanie wtyczek…",
        errorTitle: "Nie można załadować wtyczek",
        retry: "Spróbuj ponownie",
        empty: "Nie skonfigurowano żadnych wtyczek",
        emptyTool: "Nie zainstalowano żadnych rozszerzeń narzędzi",
        emptyInterface: "Nie zainstalowano żadnych wtyczek interfejsu",
      },
      types: {
        all: "Wszystkie",
        tool: "Rozszerzenia narzędzi",
        interface: "Wtyczki interfejsu",
        unknown: "Wtyczka",
      },
      typeHint:
        "Rozszerzenia narzędzi dodają działania agentów. Wtyczki interfejsu dodają ekrany i elementy sterujące. Both to zaufany kod.",
      filterLabel: "Typ",
      discover: {
        title: "Odkryć",
        hint: "Przeglądaj rozszerzenia i wtyczki społeczności. Lista nie instaluje ani nie włącza kodu.",
      },
      details: {
        action: "Szczegóły",
        title: "Szczegóły wtyczki: {{id}}",
        status: "Stan: {{status}}",
        agentTools: "{{count}} działania agenta",
        ownerOnly:
          "Działania agenta korzystają z uprawnień Pełny dostęp. Sesje programistów i tylko aplikacji pozostają odrzucane.",
        trust:
          "Zainstalowane wtyczki uruchamiają zaufany kod na tym komputerze.",
      },
      sourceHint: "Wprowadź źródło do zainstalowania.",
    },
    metadataGeneration: {
      title: "Generowanie metadanych",
      description:
        "Wybierz model i instrukcje, których Amble używa do tytułów obszarów roboczych, nazw gałęzi, komunikatów zatwierdzeń i wersji roboczych żądań ściągnięcia",
      selection: "Wybór modelu",
      automatic: "Automatycznie",
      preferred: "Ręczny",
      automaticHint: "Amble wybiera szybko dostępny model",
      preferredHint: "Wybierz model, z którego korzysta Amble.",
      model: "Model",
      modelHint:
        "Używany jest tylko ten model. Jeśli się nie powiedzie, Amble nie próbuje innego modelu",
      instructions: "Instrukcje",
      instructionsHint:
        "Stosowane do wszystkich wygenerowanych metadanych na tym hoście",
      instructionsPlaceholder:
        "Przykład: napisz w języku chińskim uproszczonym. Zachowaj spójność fraz w tytułach i zatwierdzeniach. Nie używaj myślników.",
      docs: "Dokumenty",
      saveError: "Nie można zaktualizować generowania metadanych",
    },
    voice: {
      offline: "Połącz się z tym hostem, aby skonfigurować głos.",
      updateHost: "Zaktualizuj hosta, aby skonfigurować głos.",
      saveError: "Nie można zaktualizować ustawień głosu",
      provider: "Dostawca",
      providers: {
        local: "Lokalnie",
        openai: "OpenAI",
      },
      voice: "Głos",
      save: "Zapisz",
      retry: "Spróbuj ponownie",
      cancel: "Anuluj",
      model: "Model",
      language: "Język",
      languagePlaceholder: "Automatyczne wykrywanie",
      setBy: "Ustawiane przez zmienną środowiskową na tym komputerze",
      unknownProvider: "Zaktualizuj aplikację, aby skonfigurować {{provider}}",
      sites: {
        dictationStt: "Zamiana mowy na tekst",
        voiceModeStt: "Słucha",
        voiceModeTts: "Mówi",
      },
      dictation: {
        title: "Dyktando",
        enabled: "Dyktando",
        enabledHint: "Zamiast pisać, mów do okna wiadomości",
      },
      voiceMode: {
        title: "Tryb głosowy",
        info: "Tryb głosowy transkrybuje Twoją wypowiedź i czyta na głos odpowiedzi agenta.",
        enabled: "Tryb głosowy",
        enabledHint: "Rozmawiaj ze swoimi agentami bez użycia rąk",
      },
      openai: {
        apiKey: "Klucz API",
        apiKeyHint: "Zapisano na hoście i nigdy więcej nie pokazano.",
        keyPlaceholder: "sk-...",
        savedKeyPlaceholder: "Zapisano",
        missingKey: "Brak klucza API.",
        baseUrl: "Baza URL",
        baseUrlHint:
          "Dla serwerów zgodnych z OpenAI. Pozostaw puste, aby użyć OpenAI.",
      },
      models: {
        loading: "Ładowanie modeli głosu...",
        loadError: "Nie udało się wczytać modeli lokalnych",
        none: "Brak dostępnych modeli",
        downloaded: "Pobrano",
        inUse: "W użyciu",
        recommended: "Polecane",
        download: "Pobierać",
        downloadAction: "Pobierz {{label}}",
        downloading: "Ściąganie...",
        downloadingPercent: "Pobieranie {{percent}}%",
        extracting: "Ekstrahujący...",
        delete: "Usuń",
        deleteAction: "Usuń {{label}}",
        deleteTitle: "Usunąć {{label}}?",
        deleteMessage:
          "To zwalnia {{size}}. Możesz pobrać go ponownie później.",
        languages: "{{label}} języki",
        moreLanguages: "{{languages}} i {{count}} więcej",
      },
      speed: "Tempo",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "Amerykański angielski",
          british: "Brytyjski angielski",
          spanish: "hiszpański",
          french: "francuski",
          hindi: "hinduski",
          italian: "włoski",
          japanese: "japoński",
          portuguese: "portugalski",
          chinese: "chiński",
        },
        addonHint:
          "Brzmi natywnie dzięki dodatkowi do wymowy. Bez tego Amble czyta tekst zapisany alfabetem łacińskim z wymową angielską i nie potrafi czytać pisma hindi.",
        unsupportedHint:
          "Język japoński i chiński nie są jeszcze obsługiwane. Amble czyta tekst zapisany alfabetem łacińskim z wymową angielską i nie może odczytać tego pisma.",
        genders: {
          female: "Kobieta",
          male: "Mężczyzna",
        },
      },
      hostedSection: "Hostowany głos",
      hostedNoComputer:
        "Podłącz komputer, aby zobaczyć limit udostępnianego głosu.",
      hostedUnknown: "Ten komputer nie zgłasza limitu hostowanego głosu.",
      hostedUnlimited: "Uwzględnione w Twoim planie na {{computerName}}.",
      hostedRemaining: "{{minutes}} pozostało min dla {{computerName}}.",
      hostedExhausted: "Brak czasu hostowanego głosu dla {{computerName}}.",
      permissionRequired:
        "Ustawienia głosu wymagają dostępu do zarządzania komputerem na tym komputerze.",
      loadError: "Nie udało się wczytać ustawień głosu",
      modeSection: "Tryb głosowy",
      dictationSection: "Dyktando",
      thisDeviceSection: "To urządzenie",
      computerSection: "Komputer: {{computerName}}",
      computerSectionNone: "Komputer",
      needsUpdate: "Ten komputer wymaga aktualizacji",
      ownerRequired:
        "Ustawienia głosu wymagają pełnego dostępu na tym komputerze.",
      offlineLastKnown:
        "Komputer offline. Wyświetlanie ostatnich znanych ustawień głosu; połącz się ponownie, aby je zmienić.",
      audioSection: "Audio",
      audioReady: "W tym urządzeniu dostępne jest wyjście audio.",
      audioUnavailable: "Wyjście audio nie jest dostępne w tym oknie.",
      dictationRow: "Dyktando",
      dictationRowHint: "Dyktuj kompozytorowi za pomocą przycisku mikrofonu.",
      modeLabel: "Tryb głosowy",
      modeHint: "Porozmawiaj z bezczynnym agentem kompozytora.",
      active: "W użyciu",
      available: "Dostępny",
      unavailable: "Niedostępne",
      deviceNote:
        "System żąda dostępu do mikrofonu przy pierwszym uruchomieniu dyktowania lub trybu głosowego. Nic nie jest włączane automatycznie.",
      testAudio: "Testuj dźwięk",
      testAudioHint: "Odtwórz krótki dźwięk przez głośniki tego urządzenia.",
    },
    general: {
      title: "Ogólny",
      sending: "WYSYŁANIE",
      setup: {
        label: "Konfiguracja pierwszego uruchomienia",
        description:
          "Przejdź jeszcze raz przez wygląd, dostawców, projekty i parowanie telefonów",
        action: "Pokaż konfigurację ponownie",
      },
      botsLayout: {
        label: "Bots układ",
        description:
          "Nowością jest przeprojektowany Bots z tablicami, kafelkami, przestrzeniami i narzędziami. Legacy to poprzedni układ. Obowiązuje od razu na tym urządzeniu.",
        new: "Nowe",
        legacy: "Dziedzictwo",
      },
      pluginExecutionBypass: {
        label: "Uruchamiaj wtyczki bez pytania",
        description:
          "Każdy podłączony host może uruchomić kod wtyczki w Amble i dotrzeć do innych hostów",
        confirmTitle: "Uruchamiać wtyczki bez pytania?",
        confirmMessage:
          "Każdy podłączony host może uruchomić kod wtyczki w Amble i dotrzeć do innych podłączonych hostów. Włącz tę opcję tylko wtedy, gdy ufasz każdemu hostowi, z którym się łączysz.",
        confirmAction: "Włącz",
      },
      browserData: {
        title: "Dane przeglądarki",
        profilesTitle: "Profile przeglądarki",
        siteData: "Pliki cookie i dane witryn",
        description:
          "Karty korzystające z tego samego profilu udostępniają dane logowania i dane witryn",
        defaultHint: "Używany przez nowe karty przeglądarki",
        defaultWithTabsHint:
          "Używane przez nowe karty przeglądarki · {{count}} otwarte",
        openTabs: "{{count}} otwarte",
        clear: "Wyczyść dane przeglądarki",
        clearData: "Wyczyść dane",
        clearing: "Clearing...",
        profileActions: "Działania dla {{name}}",
        edit: "Edycja",
        remove: "Usuń",
        editProfileTitle: "Edytuj profil",
        nameLabel: "Nazwa",
        colorLabel: "Kolor",
        confirmTitle: "Wyczyścić dane przeglądarki?",
        confirmMessage:
          "Witryny zostaną wylogowane, a otwarte karty przeglądarki zostaną ponownie załadowane.",
        confirmProfileClearTitle: "Wyczyścić dane dla {{name}}?",
        confirmProfileClearMessage:
          "Witryny zostaną wylogowane, a otwarte karty przy użyciu {{name}} zostaną ponownie załadowane.",
        confirmRemoveTitle: "Usunąć profil {{name}}?",
        confirmRemoveMessage:
          "Spowoduje to trwałe usunięcie plików cookie, pamięci podręcznej i danych witryn z dysku.",
        confirmRemoveWithTabsMessage:
          "Spowoduje to trwałe usunięcie plików cookie, pamięci podręcznej i danych witryn z dysku. {{count}} otwarte karty przeglądarki korzystające z tego profilu zostaną zamknięte.",
        success: "Dane przeglądarki zostały usunięte",
        error: "Nie można wyczyścić danych przeglądarki",
        removeSuccess: "Usunięto {{name}}",
        removeError: "Nie można usunąć profilu przeglądarki",
      },
      defaultSend: {
        label: "Domyślne wysyłanie",
        descriptions: {
          interrupt:
            "Gdy agent jest uruchomiony, klawisz Enter przerywa. Kolejki Command/Ctrl+Enter.",
          steer:
            "Gdy agent jest uruchomiony, Enter steruje aktywnym zakrętem. Kolejki Command/Ctrl+Enter.",
          queue:
            "Gdy agent jest uruchomiony, wprowadź kolejki. Command/Ctrl+Enter przesyła.",
        },
        commandEnterDescriptions: {
          interrupt:
            "Gdy agent jest uruchomiony, {{modifier}}+Enter przerywa. Enter wstawia nową linię.",
          steer:
            "Gdy agent jest uruchomiony, {{modifier}}+Enter steruje aktywną turą. Enter wstawia nową linię.",
          queue:
            "Gdy agent jest uruchomiony, {{modifier}}+Enter kolejek. Enter wstawia nową linię.",
        },
        options: {
          interrupt: "Przerwij",
          steer: "Pokieruj",
          queue: "Kolejka",
        },
        nativeHint:
          "Wybierz działanie Send, gdy agent jest uruchomiony. Kliknij Wyślij, aby przesłać.",
      },
      sendShortcut: {
        label: "Wyślij skrót",
        options: {
          enter: "Wchodzić",
          "mod-enter": "{{modifier}}+Enter",
        },
      },
      serviceUrls: {
        options: {
          ask: "Zapytać",
          inApp: "W Amble",
          external: "Przeglądarka zewnętrzna",
        },
        label: "Otwieranie linków",
        description:
          "Tam, gdzie uruchamiane są skrypty URL i linki otwierające nowe okno na karcie przeglądarki Amble, przejdź",
      },
      terminalScrollback: {
        label: "Przewijanie terminala",
        description: "Linie przechowywane we wbudowanym buforze terminala",
        accessibilityLabel: "Linie przewijania terminala",
        error: "Wprowadź całkowitą liczbę wierszy od {{min}} do {{max}}.",
      },
      autoExpandReasoning: {
        label: "Zawsze rozwijaj rozumowanie",
        description:
          "Pokaż domyślnie w pełni rozwinięte bloki myślenia agenta i łańcucha myślowego",
      },
      chatDisplay: {
        label: "Wyświetlanie czatu",
        description: "Ile pracy agenta pokazuje czat",
        options: {
          full: "Pełny",
          collapseToolCalls: "Zwiń wywołania narzędzi",
          collapseTurns: "Zwiń zakręty",
        },
        accessibilityLabel: "Wyświetlanie czatu: {{value}}",
      },
      language: {
        label: "Język",
        description: "Język aplikacji",
        options: {
          system: "Systemowy",
          ar: "arabski",
          en: "angielski",
          es: "hiszpański",
          fr: "francuski",
          ja: "japoński",
          ko: "koreański",
          ptBR: "brazylijski portugalski",
          ru: "rosyjski",
          zhCN: "Uproszczony chiński",
        },
      },
      showThinking: {
        label: "Pokaż myślenie",
        description:
          "Żądaj i pokazuj podsumowania uzasadnień, jeśli jest to możliwe. Prośby dotyczą nowych odpowiedzi.",
      },
      syncSection: "Synchronizuj",
      preview: {
        title: "Zapowiedź",
        scope:
          "Zamknij bezczynne podglądy i zatrzymaj hostowane aplikacje na {{computerName}}. Nigdy nie wyłącza automatycznego zamykania w przypadku braku aktywności.",
        local: "Limit czasu bezczynności sieci LAN",
        localHint:
          "Ten komputer i bezpośrednie połączenia. Wartość domyślna: 2 godziny.",
        relay: "Limit czasu bezczynności przekaźnika",
        relayHint: "Połączenia poprzez przekaźnik. Wartość domyślna: 30 minut.",
        compatibility: "Kompatybilność przeglądarki",
        olderViewers:
          "Starsi widzowie mogą zachować własny, krótszy limit oglądania. Oczyszczanie hosta wykorzystuje te ustawienia; istniejące pary zostają zachowane.",
        never: "Nigdy",
        minutes: "{{count}} minut",
        hours_one: "{{count}} godzina",
        hours_other: "{{count}} godzin",
        disconnected:
          "Połącz się z {{computerName}}, aby zmienić limity czasowe podglądu.",
        loading: "Ładowanie limitów czasowych podglądu…",
        saving: "Zapisywanie limitów czasowych podglądu…",
        updateRequired:
          "Zaktualizuj Amble na {{computerName}}, aby zmienić limity czasowe podglądu.",
        ownerRequired:
          "Tylko osoby z pełnym dostępem do {{computerName}} mogą zmieniać limity czasowe podglądu.",
        saveFailed:
          "Nie można zapisać limitów czasowych podglądu. Sprawdź połączenie z komputerem i spróbuj ponownie. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    diagnostics: {
      title: "Diagnostyka",
      testAudio: "Testuj dźwięk",
      playTest: "Zagraj w test",
      playing: "Gra...",
      playbackFailed: "Odtwarzanie nie powiodło się: {{message}}",
      app: {
        title: "Diagnostyka aplikacji",
        rowTitle: "Diagnostyka aplikacji",
        rowHint:
          "Zbierz szczegóły połączenia, demona, dostawcy, pulpitu i dziennika",
        run: "Uruchom",
        running: "Uruchamiam diagnostykę...",
        copyLabel: "diagnostyczny",
        copyAccessibility: "Kopiuj diagnostykę",
        copyFailed: "Nie udało się skopiować pliku diagnostycznego",
        refreshAccessibility: "Odśwież diagnostykę",
        refreshingAccessibility: "Odświeżająca diagnostyka",
        progress: {
          client: "Klient",
          desktop: "Komputer",
        },
      },
      errorHistory: {
        quickUnresolvedCount: "Nierozwiązany ({{count}})",
        quickAllCount: "Wszystkie problemy ({{count}})",
        title: "Historia błędów",
        rowTitle: "Historia błędów na urządzeniu",
        rowHint:
          "Awarie związane z parowaniem, kompilacjami, podglądami, uprawnieniami i samą aplikacją",
        emptyHint:
          "Nie zarejestrowano jeszcze żadnych awarii. Problemy pojawiają się tutaj ze swoim czasem i kodem.",
        open: "Pogląd",
        summary: "{{count}} nagrane na {{devices}} urządzeniach",
        latest: "Najnowsze: {{code}} o {{time}}",
        deviceHint: "{{device}} · {{kind}} · {{count}} wpisy",
        entryMeta: "{{severity}} · {{state}} · {{time}}",
        copied: "Skopiowano szczegóły błędu",
        copiedAll: "Skopiowano historię błędów",
        copyFailed: "Nie można skopiować historii błędów",
        copyAll: "Kopia zredagowana",
        clearDeviceLabel: "Wyraźny",
        clearDevice: "Wyczyść historię błędów dla {{device}}",
        clearAll: "Wyczyść historię błędów",
        filterAll: "Wszystkie",
        filterDevice: "Urządzenie",
        filterCode: "Kod",
        filterResolution: "Stan",
        filterDate: "Data",
        severity: {
          info: "Informacje",
          warning: "Ostrzeżenie",
          error: "Błąd",
          fatal: "Śmiertelny",
        },
        resolution: {
          all: "Wszystkie",
          open: "Otwórz",
          retrying: "Ponawiam próbę",
          resolved: "Rozwiązane",
          dismissed: "Zwolniony",
          superseded: "Zastąpione",
        },
        range: {
          all: "W dowolnym momencie",
          "24h": "Ostatnie 24 godziny",
          "7d": "Ostatnie 7 dni",
          "30d": "Ostatnie 30 dni",
        },
        action: {
          retry: "Spróbuj ponownie",
          regrant: "Udziel ponownie",
          restart: "Uruchom ponownie",
          copy: "Kopiuj",
          resolve: "Marek rozwiązany",
          dismiss: "Zamknij",
          reopen: "Otworzyć na nowo",
        },
        followUpRetry: "Ponów działanie, które się nie powiodło.",
        followUpRegrant:
          "Przyznaj dostęp ponownie w sekcji Urządzenia i dostęp.",
        followUpRestart:
          "Uruchom ponownie aplikację lub usługę, która uległa awarii.",
        recentTitle: "Najnowsze problemy",
        recentSubtitle:
          "Przeglądaj i rozwiązuj problemy z połączeniem i dostępem.",
        quickAll: "Wszystkie problemy",
        quickUnresolved: "Nie rozwiązany",
        localSource:
          "Nagrano na tym urządzeniu. Amble nie zbiera logów z innych komputerów.",
        scopedSource:
          "Wyświetlane są tylko problemy z udostępnionych aplikacji.",
        whatToDoNext: "Co dalej robić",
        technicalDetails: "Szczegóły techniczne",
        techCode: "Kod",
        techLocalTime: "Czas lokalny",
        techReview: "Przejrzyj te szczegóły, zanim je udostępnisz.",
        copyDetails: "Skopiuj zredagowane szczegóły",
        filtersToggle: "Filtry",
        showAll: "Pokaż wszystkie {{count}} problemy",
        occurrences: "{{count}} zapisane zdarzenia",
        historyTitle: "Historia zdarzeń",
        historyHint:
          "Zapisane wystąpienia, najnowsze jako pierwsze. Starsze zapisy nie mogą być już przechowywane.",
        moreOccurrences: "Pokaż więcej wystąpień",
        techSession: "Sesja",
        techTransport: "Połączenie",
        howRetry: "Jak spróbować ponownie",
        howRegrant: "Jak ponownie się połączyć",
        howRestart: "Jak uruchomić ponownie",
      },
    },
    about: {
      title: "O",
      appVersion: "Wersja aplikacji",
      whatsNewHint: "Informacje o wydaniu dla każdej wersji",
      thisDevice: "To urządzenie",
      connectedHosts: "Połączone hosty",
      offline: "Nieaktywny",
      versionDiffers: "Wersja różni się od tego urządzenia",
      releaseChannel: {
        label: "Zwolnij kanał",
        description:
          "Przejdź do wersji beta, aby szybciej otrzymywać aktualizacje i pomóc je kształtować",
        stable: "Stabilny",
        beta: "Beta",
      },
      autoUpdate: {
        label: "Automatyczne aktualizacje",
        options: {
          automatic: "auto",
          notify: "Powiadamiaj",
          off: "Wyłączone",
        },
        descriptions: {
          automatic: "Sprawdzaj i pobieraj aktualizacje w tle",
          notify:
            "Sprawdź dostępność aktualizacji, ale pobieraj tylko wtedy, gdy tak zdecydujesz",
          off: "Nigdy nie sprawdzaj automatycznie. Sprawdź tylko po kliknięciu przycisku Sprawdź",
        },
      },
      updates: {
        label: "Aktualizacje aplikacji",
        readyToInstall: "Gotowy do instalacji: {{version}}",
        downloadTitle: "Pobierz aktualizację pulpitu",
        downloadMessage:
          "Spowoduje to pobranie i zainstalowanie aktualizacji Amble na tym komputerze",
        downloadConfirm: "Pobierz i zainstaluj",
        download: "Pobierać",
        downloadTo: "Pobierz {{version}}",
        downloading: "Ściąganie...",
        installTitle: "Zainstaluj aktualizację pulpitu",
        installMessage: "To aktualizuje Amble na tym komputerze",
        installConfirm: "Zainstaluj aktualizację",
        update: "Aktualizuj",
        updateTo: "Zaktualizuj do {{version}}",
        installing: "Instaluję...",
        check: "Sprawdzać",
        checking: "Kontrola...",
        alertTitle: "Błąd",
        alertMessage:
          "Nie można otworzyć okna dialogowego potwierdzenia aktualizacji.",
        automaticDownload: "Pobierz aktualizacje automatycznie",
        automaticDownloadDescription:
          "Pobierz aktualizacje w tle i zastosuj je po ponownym uruchomieniu Amble",
      },
    },
    appearance: {
      theme: {
        title: "Motyw",
        accessibilityLabel: "Motyw: {{value}}",
        options: {
          light: "Jasny",
          dark: "Ciemny",
          zinc: "Cynk",
          midnight: "Północ",
          claude: "Claude",
          ghostty: "Upiorny",
          pureBlack: "Czysta czerń",
          auto: "Systemowy",
          forest: "Las",
          teal: "Cyraneczka",
          plum: "Śliwka",
          rose: "Róża",
        },
      },
      detailLevel: {
        title: "Poziom szczegółowości",
      },
      chatOutline: {
        title: "Nawigacja na czacie",
        description:
          "Wyświetl podgląd monitów i przejdź do wcześniejszych wiadomości",
      },
      sidebar: {
        view: {
          title: "Widok paska bocznego",
          label: "Pogląd",
          default: "Widok domyślny",
          unavailable:
            "Wybrany widok jest niedostępny lub wyłączony. Wyświetlam widok domyślny.",
        },
        header: {
          title: "Chodnikowiec",
          description:
            "Wybierz, które elementy mają być wyświetlane u góry paska bocznego i w jakiej kolejności",
        },
        footer: {
          title: "Stopka",
          description:
            "Wybierz, które wiersze mają się pojawiać na dole paska bocznego i w jakiej kolejności. Dodaj projekt, a wiersz ikon będzie zawsze widoczny",
        },
        moveUp: "Przenieś wyżej",
        moveDown: "Przenieś niżej",
        description:
          "Dostosuj pasek boczny na tym urządzeniu. Użyj przełączników, aby pokazać lub ukryć elementy nawigacyjne, a strzałek, aby zmienić ich kolejność.",
      },
      fonts: {
        title: "Czcionki",
        systemDefault: "Domyślne systemowe",
        interfaceFont: "Czcionka interfejsu",
        interfaceFontHint:
          "Używane w całej aplikacji. Pozostaw puste dla ustawień domyślnych systemu",
        interfaceFontAccessibility: "Rodzina czcionek interfejsu",
        interfaceSize: "Rozmiar interfejsu",
        interfaceSizeHint:
          "Używany do nawigacji, elementów sterujących i etykiet",
        interfaceSizeAccessibility: "Rozmiar czcionki interfejsu",
        contentSize: "Rozmiar treści",
        contentSizeHint: "Używany do tekstu czatu i renderowany Markdown",
        contentSizeAccessibility: "Rozmiar czcionki treści",
        codeFont: "Czcionka kodu",
        codeFontHint:
          "Używane w kodzie, różnicach i wynikach terminala. Pozostaw puste dla ustawień domyślnych systemu",
        codeFontAccessibility: "Rodzina czcionek kodu",
        codeSize: "Rozmiar kodu",
        codeSizeHint: "Używane do kodu, różnic i wyników terminala",
        codeSizeAccessibility: "Rozmiar czcionki kodu",
        searchPlaceholder: "Wyszukaj czcionki",
        useCustomFont: "Użyj",
        searchSizePlaceholder: "Wyszukaj rozmiary",
      },
      layout: {
        title: "Układ",
        contentWidth: "Szerokość treści",
        contentWidthHint: "Szerokość czatu, kompozytora i Markdown podglądów",
        contentWidthDefault: "domyślny",
        contentWidthWide: "Szeroki",
        contentWidthFull: "Pełny",
        contentWidthCustom: "Szerokość niestandardowa · {{width}} px",
        pillsPosition: "Pozycja pigułek",
        pillsPositionHint:
          "Miejsce, w którym znajdują się zadania, subagenci i zmiany: nad kompozytorem lub na górze czatu",
        pillsPositionBottom: "Powyżej kompozytor",
        pillsPositionTop: "Początek czatu",
        contentWidthAccessibility: "Szerokość treści w pikselach",
        reset: "Resetuj",
        resetAccessibility: "Zresetuj szerokość zawartości do domyślnej",
        contentWidthError:
          "Wprowadź numeryczną szerokość treści od {{min}} do {{max}} pikseli.",
      },
      syntax: {
        title: "Składnia",
        highlightTheme: "Zaznacz motyw",
        highlightThemeHint: "Kolory kodu, niezależne od motywu aplikacji",
        highlightThemeAccessibility: "Wyróżnij motyw: {{value}}",
        previewAccessibility:
          "Podgląd na żywo typografii treści, motywu składni i czcionki kodu",
        previewContent: "Czytelna treść i podgląd kodu",
      },
      composerIndicator: {
        title: "Wskaźnik kompozytora",
        label: "Utwory",
        options: {
          "context-and-usage": "Kontekst i użycie",
          context: "Kontekst",
          usage: "Stosowanie",
        },
        descriptions: {
          "context-and-usage":
            "Pierścień: użyty kontekst. Numer: wybrane użycie konta.",
          context: "Pierścień i numer: użyty kontekst.",
          usage: "Dzwonek i numer: wybrane użycie konta.",
        },
      },
      terminal: {
        title: "Terminal",
        scope: "Wygląd na tym urządzeniu.",
        followCodeFont: "Postępuj zgodnie z czcionką kodu",
        followCodeSize: "Postępuj zgodnie z rozmiarem kodu",
        inherit:
          "Pozostaw puste pole, aby podążać za czcionką motywu lub kodu. Rozmiar czcionki: {{minFontSize}}–{{maxFontSize}}. Kolory: #RGB lub #RRGGBB.",
        colors: "Kolory terminali",
        save: "Zapisz wygląd terminala",
        reset: "Zresetuj wygląd terminala",
        importTitle: "Importuj wygląd Ghostty",
        chooseFile: "Wybierz plik konfiguracyjny",
        pasteOnDevice:
          "Wklej poniżej tekst konfiguracji, aby zaimportować go na to urządzenie.",
        configText: "Ghostty tekst konfiguracji",
        review: "Przejrzyj import",
        changes: "Zmiany do zastosowania",
        noChanges: "Nie znaleziono obsługiwanych ustawień wyglądu.",
        unsupported:
          "Linia {{line}}: {{key}} nie jest obsługiwana i zostanie pominięta.",
        applyImport: "Zastosuj sprawdzony wygląd",
        preview: "Podgląd wyglądu terminala",
        invalidField:
          "Użyj nazwy rodziny czcionek, rozmiaru od {{minFontSize}} do {{maxFontSize}} lub koloru szesnastkowego.",
        errors: {
          invalidValue:
            "Linia {{line}}: nieprawidłowa wartość wyglądu. Napraw to przed zastosowaniem.",
          invalidLine: "Linia {{line}}: oczekiwany klucz = wartość.",
          tooLarge: "Tekst konfiguracji musi mieć rozmiar 64 KiB lub mniejszy.",
        },
        status: {
          saved: "Zapisano wygląd terminala.",
          saveFailed:
            "Nie można zapisać wyglądu terminala. Twoje zmiany zostaną zachowane; spróbuj ponownie.",
          reviewChanged:
            "Tekst konfiguracji został zmieniony. Przejrzyj go ponownie przed złożeniem wniosku.",
          invalidFields: "Napraw zaznaczone pola wyglądu przed zapisaniem.",
          fileFailed:
            "Nie można odczytać wybranego pliku. Wybierz ponownie lub wklej tekst.",
          tooLarge: "Tekst konfiguracji musi mieć rozmiar 64 KiB lub mniejszy.",
        },
        fields: {
          fontFamily: "Czcionka terminala",
          fontSize: "Rozmiar czcionki terminala",
          background: "W tle",
          foreground: "Tekst",
          cursor: "Kursor",
          cursorAccent: "Tekst kursora",
          selectionBackground: "Tło wyboru",
          selectionForeground: "Tekst wyboru",
          black: "ANSI 0 — czarny",
          red: "ANSI 1 – czerwony",
          green: "ANSI 2 – zielony",
          yellow: "ANSI 3 – żółty",
          blue: "ANSI 4 – niebieski",
          magenta: "ANSI 5 – purpurowy",
          cyan: "ANSI 6 – cyjan",
          white: "ANSI 7 – biały",
          brightBlack: "ANSI 8 – Jasna czerń",
          brightRed: "ANSI 9 – Jasnoczerwony",
          brightGreen: "ANSI 10 – Jasnozielony",
          brightYellow: "ANSI 11 – Jasnożółty",
          brightBlue: "ANSI 12 – Jasnoniebieski",
          brightMagenta: "ANSI 13 – Jasna magenta",
          brightCyan: "ANSI 14 – Jasny cyjan",
          brightWhite: "ANSI 15 – Jasnobiały",
        },
      },
    },
    shortcuts: {
      dialogTitle: "Skróty",
      searchPlaceholder: "Wyszukaj skróty",
      unavailableOnMobile:
        "Skróty klawiaturowe są dostępne tylko na komputerze",
      capturePrompt: "Naciśnij skrót...",
      captureIndexPrompt: "Zakończ cyfrą od 1 do 9.",
      unassigned: "Nie ustawiono",
      actions: {
        menu: "Działania dla {{name}}",
        done: "Gotowe",
        cancel: "Anuluj",
        bind: "Wiązać",
        rebind: "Połącz ponownie",
        clear: "Wyraźny",
        reset: "Przywróć ustawienia domyślne",
        resetAll: "Zresetuj wszystko",
        clearSearch: "Wyczyść wyszukiwanie",
      },
      sections: {
        general: "Ogólny",
        workspaces: "Projekty i obszary robocze",
        tabsPanes: "Karty i panele",
        layout: "Układ",
        agentInput: "Wejście agenta",
        remoteDesktop: "Pulpit zdalny",
      },
      help: {
        openProject: "Otwórz projekt",
        newWorkspace: "Nowe",
        newWorktree: "Nowe drzewo pracy",
        archiveWorkspace: "Archiwizuj obszar roboczy",
        newTab: "Nowa zakładka",
        closeCurrentTab: "Zamknij bieżącą kartę",
        jumpToWorkspace: "Przejdź do obszaru roboczego",
        switchRecentWorkspace: "Przełącz ostatni obszar roboczy",
        switchRecentWorkspaceReverse:
          "Przełącz ostatni obszar roboczy (odwrotnie)",
        jumpToTab: "Przejdź do zakładki",
        previousWorkspace: "Poprzedni obszar roboczy",
        nextWorkspace: "Następny obszar roboczy",
        previousTab: "Poprzednia zakładka",
        nextTab: "Następna zakładka",
        splitPaneRight: "Podziel okienko po prawej stronie",
        splitPaneDown: "Podziel okienko w dół",
        focusPaneLeft: "Panel fokusu po lewej stronie",
        focusPaneRight: "Okienko fokusu po prawej stronie",
        focusPaneUp: "Okienko ostrości w górę",
        focusPaneDown: "Okienko ostrości w dół",
        moveTabLeft: "Przesuń kartę w lewo",
        moveTabRight: "Przesuń kartę w prawo",
        moveTabUp: "Przesuń kartę w górę",
        moveTabDown: "Przesuń kartę w dół",
        closePane: "Zamknij okienko",
        newTerminal: "Nowy terminal",
        searchFiles: "Wyszukaj pliki",
        toggleCommandCenter: "Przełącz centrum dowodzenia",
        showKeyboardShortcuts: "Pokaż skróty klawiaturowe",
        toggleLeftSidebar: "Przełącz lewy pasek boczny",
        toggleRightSidebar: "Przełącz pasek boczny Eksploratora",
        toggleBothSidebars: "Przełącz oba paski boczne",
        toggleSettings: "Przełącz ustawienia",
        toggleFocusMode: "Przełącz tryb ostrości",
        cycleTheme: "Temat cyklu",
        focusMessageInput: "Skoncentruj wprowadzanie wiadomości",
        toggleModelPicker: "Przełącz selektor modelu",
        cycleEffort: "Wysiłek rowerowy",
        cycleAgentMode: "Tryb agenta cyklicznego",
        toggleVoiceMode: "Przełącz tryb głosowy",
        startStopDictation: "Rozpocznij/zatrzymaj dyktowanie",
        interruptAgent: "Agent przerwania",
        sendMessage: "Wyślij wiadomość",
        queueMessage: "Wiadomość w kolejce",
        muteUnmuteVoiceMode: "Wycisz/wyłącz wyciszenie trybu głosu",
        switchProject: "Zmień projekt",
        closeRemoteDesktop: "Zamknij Pulpit zdalny",
        exitRemoteDesktopFullscreen: "Wyjdź z pełnego ekranu",
      },
      helpNotes: {
        showKeyboardShortcuts:
          "Dostępne, gdy fokus nie znajduje się w polu tekstowym lub terminalu.",
        closeRemoteDesktop: "Rozłącza aktywną sesję pulpitu zdalnego.",
        exitRemoteDesktopFullscreen:
          "Pozostawia połączoną sesję pulpitu zdalnego.",
      },
    },
    integrations: {
      title: "Integracje",
      docs: {
        cli: "CLI dokumentacja",
        openCli: "Otwórz CLI dokumentację",
      },
      commandLine: {
        title: "Linia poleceń",
        description: "Kontroluj i skryptuj agentów ze swojego terminala",
        accessibilityLabel: "Zainstaluj Amble CLI",
      },
      beta: "Beta",
      slack: {
        description: "Przeczytaj Slack wątki, do których linkujesz",
      },
      teams: {
        description:
          "Przeczytaj wątki Microsoft Teams, do których prowadzi link",
      },
      discord: {
        description:
          "Przeczytaj Discord wiadomości serwera i pobliską dyskusję, korzystając z łącza",
        tokenLabel: "Bot żeton",
        tokenHint:
          "Utwórz bota Discord, włącz funkcję Treść wiadomości i zainstaluj go za pomocą opcji Wyświetl kanał i Przeczytaj historię wiadomości. Wklej jego token bota. Zapisanie przechowuje token; dostęp jest sprawdzany podczas czytania linku.",
      },
      linear: {
        description:
          "Pozwól agentom przeczytać powiązany problem Linear i jego komentarze. Oddzielone od połączenia Zadania.",
        tokenLabel: "Klawisz osobisty API.",
        tokenHint:
          "Utwórz osobisty klucz API w Linear Ustawienia → Bezpieczeństwo i dostęp z uprawnieniami do odczytu dla potrzebnych zespołów. Zapisywanie przechowuje klucz; dostęp jest sprawdzany podczas czytania linku.",
      },
      github: {
        description:
          "Przeczytaj GitHub dyskusje dotyczące problemów i żądań ściągnięcia z linków, które udostępniasz.",
        tokenLabel: "Osobisty token dostępu",
        tokenHint:
          "Użyj szczegółowego tokena dla potrzebnych repozytoriów, z problemami i żądaniami ściągnięcia ustawionymi na tylko do odczytu. Może być wymagana zgoda organizacji. To połączenie jest niezależne od logowania GitHub CLI.",
      },
      notion: {
        description:
          "Przeczytaj informacje o projekcie Notion i strony referencyjne z udostępnianych linków.",
        tokenLabel: "Token połączenia wewnętrznego",
        tokenHint:
          "Utwórz wewnętrzne połączenie Notion z włączoną opcją Czytaj zawartość, a następnie dodaj je do każdej strony za pomocą menu Połączenia. Wklej tutaj jego token; czytelne są tylko udostępnione strony.",
      },
      connection: {
        setupGuide: "Przewodnik konfiguracji",
        openSetupGuide: "Otwórz {{provider}} przewodnik konfiguracji",
        tokenLabel: "Token dostępu",
        tokenPlaceholder: "Wklej swój token dostępu",
        showToken: "Pokaż token",
        hideToken: "Ukryj token",
        tokenHint:
          "Wklej token, którego host może użyć do odczytania wiadomości.",
        save: "Zapisz",
        saving: "Oszczędność...",
        saveFailed: "Nie udało się zapisać tokena.",
        updateHost: "Zaktualizuj hosta, aby zarządzać integracjami.",
        saved: "Dane uwierzytelniające zapisane",
        connected: "Połączono",
        notConnected: "Nie połączono",
        connect: "Łączyć",
        replace: "Wymień token",
        disconnect: "Odłączyć",
        removeFailed: "Nie udało się rozłączyć.",
      },
      talkToAmble: "Porozmawiaj z Amble",
      connectedServices: "Połączone usługi",
      workInProgress: "Prace w toku",
    },
    permissions: {
      title: "Uprawnienia",
      microphone: "Mikrofon",
      refresh: "Odśwież",
      refreshing: "Orzeźwiający...",
      refreshAccessibility: "Odśwież uprawnienia pulpitu",
      actions: {
        granted: "Nadany",
        request: "Wniosek",
        requesting: "Żądanie...",
      },
    },
    host: {
      password: {
        guidance:
          "Usuń tego hosta i dodaj go ponownie, podając hasło, o które prosi ten demon.",
      },
      appearance: {
        title: "Wygląd",
        name: {
          label: "Nazwa",
        },
        icon: {
          label: "Ikona",
          accessibilityLabel: "Ikona, {{value}}",
          auto: "auto",
          autoDetected: "Automatycznie ({{icon}})",
          options: {
            server: "Serwer",
            laptop: "Laptopa",
            desktop: "Komputer",
            mini: "Mini",
            workstation: "Stacja robocza",
            cloud: "Chmura",
            container: "Pojemnik",
            board: "Komputer jednopłytkowy",
            terminal: "Terminal",
            automatic: "Automatyczny (system operacyjny)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            monitor: "Komputer",
          },
          autoSystem: "Auto (pasuje do systemu tego komputera)",
          upload: "Prześlij własne…",
          uploadHint: "Jeden plik .ico, do 1 MB",
          replace: "Zastąp obraz…",
          remove: "Usuń obraz",
          uploaded: "Przesłana ikona",
          uploading: "Przesyłanie…",
          errors: {
            HOST_ICON_INVALID:
              "Wybierz jeden prawidłowy plik .ico. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE:
              "Wybierz plik .ico mniejszy niż 1 MB. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "Nie można przesłać ikony. Spróbuj ponownie. (HOST_ICON_UPLOAD_FAILED)",
          },
        },
        color: {
          label: "Kolor",
          accessibilityLabel: "Kolor, {{value}}",
          options: {
            none: "domyślny",
            violet: "Fioletowy",
            sky: "Niebo",
            emerald: "Szmaragd",
            orange: "Pomarańczowy",
            pink: "Różowy",
            indigo: "Indygo",
            teal: "Cyraneczka",
            red: "Czerwony",
            amber: "Bursztyn",
            blue: "Niebieski",
          },
        },
        badge: {
          label: "Odznaka na pasku bocznym",
          accessibilityLabel: "Plakietka na pasku bocznym, {{value}}",
          options: {
            name: "Nazwa",
            icon: "Tylko ikona",
            hidden: "Ukryte",
          },
        },
        preview: {
          workspaceName: "mój obszar roboczy",
          hidden: "Ukryty: brak plakietki na pasku bocznym.",
          rowOff:
            "Etykiety komputerów są wyłączone dla wierszy paska bocznego.",
          singleHost:
            "Pokazuje się, gdy na pasku bocznym znajduje się drugi komputer.",
          label: "Zapowiedź",
        },
      },
      notFound: "Nie znaleziono hosta",
      badges: {
        relay: "Przekaźnik",
        local: "Lokalnie",
        remoteSsh: "Zdalny SSH",
      },
      connectionKinds: {
        local: "Lokalnie",
        relay: "Przekaźnik",
        tailscale: "Tailscale",
        ssh: "SSH",
        direct: "Bezpośredni",
        routed: "Przez",
      },
      connections: {
        title: "Znajomości",
        removeTitle: "Usuń połączenie",
        removeMessage: "Usunąć {{name}}? Tego nie można cofnąć.",
        removeAction: "Usuń",
        removeErrorTitle: "Błąd",
        removeErrorMessage: "Nie można usunąć połączenia",
        timeout: "Limit czasu",
        actions: "{{name}} akcje",
      },
      pairDevices: {
        rowTitle: "Sparuj urządzenie",
        title: "Sparuj urządzenia",
        rowHint:
          "Zeskanuj kod QR lub skopiuj link, aby połączyć telefon z tym hostem",
      },
      skills: {
        sectionTitle: "Umiejętności",
        title: "Amble umiejętności",
        description:
          "Zainstaluj dołączoną pomoc, wtyczki i umiejętności orkiestracji",
        docs: "Umiejętności",
        openDocs: "Otwarta dokumentacja umiejętności",
        unavailable:
          "Połącz się z tym hostem, aby zarządzać umiejętnościami orkiestracji",
        unsupported:
          "Zaktualizuj tego hosta, aby zarządzać umiejętnościami orkiestracji",
        statusFailed: "Nie można sprawdzić stanu umiejętności orkiestracji.",
        updateFailed: "Nie można zaktualizować umiejętności orkiestracji.",
        uninstallFailed: "Nie można odinstalować umiejętności orkiestracji.",
        saveSelectionFailed:
          "Nie można zapisać wybranych umiejętności orkiestracji.",
        updateAvailable: "Dostępna aktualizacja",
        updateTitle: "Zaktualizować Amble umiejętności?",
        uninstallTitle: "Odinstalować Amble umiejętności?",
        uninstallMessage:
          "Usuwa wszystkie Amble umiejętności orkiestracji z ~/.agents, ~/.claude, ~/.codex na tym hoście.",
        choose: "Wybierz umiejętności",
        chooseAll: "Wszystkie umiejętności",
        chooseAllHint:
          "Zachowaj zainstalowane wszystkie umiejętności zawarte w pakiecie, łącznie z tymi dodanymi później.",
        chooseList: "Bunumiejętności",
        chooseEmpty: "Ten host nie łączy żadnych umiejętności.",
        removeTitle: "Usunąć odznaczone umiejętności?",
        removeMessage:
          "{{skills}} zostanie usunięte z ~/.agents, ~/.claude, ~/.codex i ~/.gemini/config na tym hoście. Wszystko, co dodasz do tych folderów umiejętności, również zostanie usunięte.",
        saveFailed: "Nie można zapisać wybranych umiejętności.",
        actions: {
          update: "Aktualizuj",
          working: "Pracujący...",
          remove: "Usuń",
          uninstall: "Odinstaluj",
          save: "Zapisz",
          saving: "Oszczędność...",
          cancel: "Anuluj",
          install: "Zainstaluj",
          installing: "Instaluję...",
          installed: "Zainstalowane",
        },
        operations: {
          add: "Dodaj umiejętność",
          update: "Aktualizuj umiejętność",
          delete: "Usuń umiejętność",
        },
        catalog: {
          title: "Umiejętności",
          scope:
            "Zainstalowane i dołączone umiejętności na {{computer}}. Foldery umiejętności projektu znajdują się poza tym widokiem obejmującym cały komputer.",
          scopeProjects:
            "Umiejętności w {{computer}} i zarejestrowanych projektach. Umiejętności projektowe dotyczą agentów pracujących w tym projekcie.",
          projectLabel: "Projekt: {{project}}",
          computerLabel: "Komputer: {{computer}}",
          unsupported:
            "Zaktualizuj ten komputer, aby przeglądać i edytować umiejętności.",
          offline:
            "Połącz się z tym komputerem, aby zobaczyć jego umiejętności.",
          offlineDraft:
            "Ten komputer jest offline. Twój niezapisany projekt umiejętności powróci, gdy ponownie się połączy.",
          ownerOnly:
            "Tylko osoby z pełnym dostępem mogą przeglądać umiejętności obejmujące cały host.",
          search: "Szukaj umiejętności",
          refresh: "Odśwież",
          clearSearch: "Wyczyść wyszukiwanie umiejętności",
          allProviders: "Wszyscy agenci",
          providerFilter: "Filtruj umiejętności według agenta: {{provider}}",
          resultCount: "{{shown}} z {{total}} umiejętności",
          resetFilters: "Wyczyść filtry",
          noResults: "Żadne umiejętności nie pasują do tych filtrów.",
          loading: "Ładowanie umiejętności…",
          loadFailed: "Nie można załadować umiejętności z tego komputera.",
          missing:
            "Ta umiejętność nie jest już dostępna na tym komputerze. Odśwież listę.",
          empty: "Brak pasujących umiejętności na tym komputerze.",
          choose: "Wybierz umiejętność, aby przeczytać jej instrukcje.",
          bundled: "Amble w pakiecie",
          userOwned: "Własność użytkownika",
          projectOwned: "Właściciel projektu",
          installed: "Zainstalowane",
          available: "Dostępny",
          detailMeta: "{{source}} · {{providers}}",
          instructions: "Instrukcje dotyczące umiejętności",
          files: "Powiązane pliki: {{files}}",
          none: "Brak",
          readOnlyAccess:
            "Twoje połączenie może odczytywać umiejętności, ale nie może ich zmieniać.",
          managedHint:
            "BunInstrukcje dled są zarządzane przez Amble. Usuń tę umiejętność z agentów lub edytuj własną kopię umiejętności.",
          edit: "Edytuj instrukcje",
          reload: "Załaduj najnowsze",
          unsavedDraft:
            "Zapisz lub anuluj wersję roboczą przed wybraniem innej umiejętności.",
          saveFailed:
            "Nie można zapisać instrukcji umiejętności. Twoja wersja robocza nadal tu jest.",
          conflict:
            "Ta umiejętność została zmieniona na komputerze. Twoja wersja robocza nadal tu jest; Załaduj najnowsze odrzuca je i otwiera bieżącą wersję.",
          removeConflict:
            "Ta umiejętność została zmieniona na komputerze. Odśwież go przed usunięciem.",
          removeTitle: "Usunąć {{name}}?",
          removeManagedEffect:
            "Usuń {{name}} z Amble zarządzanych folderów umiejętności agenta na {{computer}}. Dołączona kopia katalogu pozostaje. Host potwierdzi każdy folder, który usunie.",
          removeUserEffect:
            "Usuń SKILL.md {{name}} na {{computer}}. Jego pliki towarzyszące pozostają w folderze umiejętności.",
          removeProjectEffect:
            "Usuń SKILL.md użytkownika {{name}} z projektu {{project}} na {{computer}}. Jego pliki towarzyszące pozostają w folderze umiejętności.",
          removeFailed:
            "Nie można usunąć umiejętności. Odśwież i spróbuj ponownie.",
        },
        updateFallback: "Zsynchronizuj dołączone umiejętności z tym hostem.",
      },
      tools: {
        instructionsTitle: "Instrukcje",
        toolsTitle: "Narzędzia agenta",
        pluginNote:
          "Narzędzia dodane przez wtyczki również podążają za narzędziami Włącz",
        updateHostForGroups:
          "Zaktualizuj ten host, aby skonfigurować poszczególne grupy narzędzi",
        groups: {
          orchestration: {
            title: "Orkiestracja",
            hint: "Zarządzaj obszarami roboczymi, agentami, terminalami i skryptami",
          },
          schedules: {
            title: "Harmonogramy",
            hint: "Twórz harmonogramy i pulsy oraz zarządzaj nimi",
          },
          changeRequests: {
            title: "PR oglądanie",
            hint: "Oglądaj żądania ściągnięcia i łączenia żądań aktualizacji",
          },
          browser: {
            title: "Przeglądarka",
            hint: "Kontroluj Amble karty przeglądarki, w tym stan zalogowania. Włącz tylko dla agentów, którym ufasz.",
          },
        },
      },
      orchestration: {
        title: "Orkiestracja",
        unavailable: "Połącz się z tym hostem, aby zarządzać orkiestracją",
        enableTools: {
          title: "Włącz Amble narzędzia",
          hint: "Agenci będą mogli zarządzać drzewami pracy, agentami i harmonogramami",
          accessibilityLabel: "Wstrzyknij Amble narzędzia",
          updateFailed: "Nie można zaktualizować narzędzi.",
        },
        systemPrompt: {
          title: "Monit systemowy",
          hint: "Dodaje monit systemowy do wszystkich agentów",
          sheetTitle: "Dołącz monit systemowy",
          accessibilityLabel: "Dołącz monit systemowy",
          placeholder: "Zawsze staraj się, aby odpowiedzi były zwięzłe.",
          edit: "Edycja",
          reset: "Resetuj",
          save: "Zapisz",
          saving: "Oszczędność...",
        },
      },
      agents: {
        unavailable: "Połącz się z tym hostem, aby zarządzać agentami",
        resumeOnStartup: {
          title: "Wznów działanie agentów po ponownym uruchomieniu",
          info: "Otwórz ponownie agenty, które działały, gdy host się zatrzymał, i wyślij monit o wznowienie. Ma zastosowanie po łagodnym ponownym uruchomieniu i awarii.",
          hint: "Kontynuuj przerwaną pracę automatycznie.",
          prompt: "Wznów monit",
          edit: "Edycja",
          editAccessibilityLabel: "Edytuj monit",
        },
        idleRuntimeCleanup: {
          title: "Zwolnij bezczynnych agentów",
          hint: "Zwolnij pamięć po godzinie bezczynności.",
          info: "Zatrzymuje proces agenta, zachowując jego konwersację. Wyślij wiadomość, aby wznowić.\n\nAktywna praca, oczekujące powiadomienia i kontrole bezpieczeństwa dostawcy uniemożliwiają czyszczenie.",
        },
      },
      workspaces: {
        unavailable:
          "Połącz się z tym hostem, aby zarządzać obszarami roboczymi",
      },
      terminalProfiles: {
        unavailable:
          "Połącz się z tym hostem, aby zarządzać profilami terminali",
        sectionTitle: "Profile terminali",
        editProfile: "Edytuj profil",
        addProfileTitle: "Dodaj profil terminala",
        editProfileTitle: "Edytuj profil terminala",
        namePlaceholder: "Claude Kod",
        commandPlaceholder: "klaudia",
        argsPlaceholder: "--niebezpiecznie-pomiń-pozwolenia",
        nameLabel: "Nazwa",
        commandLabel: "Polecenie",
        argsLabel: "Argumenty",
        nameRequired: "Imię i nazwisko jest wymagane",
        commandRequired: "Wymagane jest polecenie",
        argsHint: "Argumenty rozdzielane Space przekazywane do polecenia",
        saving: "Oszczędność...",
        remove: "Usuń",
        removeConfirmTitle: "Usunąć profil?",
        removeConfirmMessage: "Usunąć „{{name}}”?",
        moveUp: "Przenieś wyżej",
        moveDown: "Przenieś niżej",
        save: "Zapisz",
        emptyState:
          "Nie ma jeszcze profili. Dodaj jeden, aby uruchomić terminale za pomocą określonego polecenia.",
      },
      agentProfiles: {
        sectionTitle: "Profile agentów",
        sectionDescription:
          "Zapisz ustawienia agenta, które możesz szybko wybrać i których agenci mogą używać do delegowania pracy",
        unavailable: "Połącz się z tym hostem, aby zarządzać profilami agentów",
        unsupported:
          "Na tym hoście działa demon, który nie obsługuje jeszcze profili agentów",
        emptyState:
          "Nie ma jeszcze profili. Dodaj jednego, aby uruchomić agentów od zapisanego dostawcy i modelu.",
        addProfileTitle: "Dodaj profil agenta",
        newProfile: "Nowy profil",
        editProfile: "Edytuj profil",
        editProfileTitle: "Edytuj profil agenta",
        nameLabel: "Nazwa",
        namePlaceholder: "Działanie interfejsu użytkownika",
        iconLabel: "Ikona",
        noIcon: "Brak",
        providerLabel: "Dostawca",
        providerPlaceholder: "Wybierz dostawcę",
        noProviders: "Na tym hoście nie ma dostępnych dostawców",
        modelLabel: "Model",
        noModels: "Ten dostawca nie ma modeli do wyboru",
        modeLabel: "Tryb",
        noModes: "Ten dostawca nie ma trybów do wyboru",
        thinkingLabel: "Myślenie",
        noThinkingOptions: "W tym modelu nie ma poziomów myślenia",
        featuresLabel: "Cechy",
        featureCount: "{{count}} funkcje",
        featureCountOne: "{{count}} funkcja",
        systemPromptLabel: "Monit systemowy",
        systemPromptPlaceholder:
          "Skoncentruj się na układzie, dostępności i tokenach projektowych.",
        systemPromptHint: "Dotyczy wyłącznie nowych agentów",
        notesLabel: "Kiedy używać",
        notesPlaceholder:
          "Używaj do pracy z interfejsem użytkownika — komponenty, układ i tokeny projektowe.",
        notesHint: "Informuje agentów, kiedy wybrać ten profil",
        save: "Zapisz",
        saving: "Oszczędność...",
        remove: "Usuń",
        removeConfirmTitle: "Usunąć profil?",
        removeConfirmMessage: "Usunąć „{{name}}”?",
        moveUp: "Przenieś wyżej",
        moveDown: "Przenieś niżej",
        searchPlaceholder: "Przeszukaj profile",
        clearSearch: "Wyczyść wyszukiwanie",
        noSearchMatches: "Żaden profil nie pasuje do „{{query}}”",
        noRoutingNote: "Brak notatki",
        duplicate: "Duplikuj",
        copyName: "{{name}} (kopia)",
        moveToTop: "Przejdź na górę",
        profileActions: "Działania dla {{name}}",
        reorderProfile: "Zmień kolejność {{name}}",
        previousProfile: "Poprzedni profil",
        nextProfile: "Następny profil",
        chooseModelPlaceholder: "Wybierz model",
        searchModelsPlaceholder: "Wyszukaj modele",
        chooseModelSubtitle: "Wybierz model",
        customizeSettings: "Dostosuj ustawienia",
        addRoutingNoteShort: "Dodaj notatkę",
        providerOptionsLabel: "{{provider}} opcje",
        discardTitle: "Odrzucić zmiany?",
        discardMessage: "Masz niezapisane zmiany w tym profilu.",
        discardConfirm: "Odrzuć",
        columns: {
          profile: "Profil",
          runtime: "Model i czas działania",
          whenToUse: "Kiedy używać",
        },
      },
      daemon: {
        runtimeTitle: "Czas działania agenta",
        rename: {
          editLabel: "Edytuj etykietę",
          title: "Zmień nazwę hosta",
          placeholder: "Mój gospodarz",
          submit: "Zmień nazwę",
          unsupported:
            "Wersja tego komputera Amble nie może zmienić jego nazwy w sieci. Zaktualizuj Amble na tym komputerze, a następnie spróbuj ponownie.",
          offlineNote:
            "Tutaj zmieniono nazwę. Ten komputer jest w trybie offline, więc jego nazwa w sieci nie została zmieniona.",
        },
        restart: {
          title: "Uruchom ponownie demona",
          hint: "Uruchamia ponownie proces demona. Aplikacja połączy się ponownie automatycznie",
          confirm: "Uruchom ponownie",
          confirmTitle: "Uruchom ponownie {{name}}",
          confirmMessage:
            "Spowoduje to ponowne uruchomienie demona. Działający na nim agenci będą działać dalej; aplikacja połączy się ponownie automatycznie.",
          restarting: "Ponowne uruchamianie...",
          unableToReconnectTitle: "Nie można ponownie połączyć",
          unableToReconnectMessage:
            "{{name}} nie wrócił do trybu online. Sprawdź, czy został uruchomiony ponownie.",
          unavailableTitle: "Host niedostępny",
          unavailableMessage:
            "Ten host nie jest podłączony. Przed ponownym uruchomieniem poczekaj, aż przejdzie w tryb online.",
          offlineTitle: "Hostuj w trybie offline",
          offlineMessage:
            "Ten host jest offline. Amble automatycznie łączy się ponownie. Przed ponownym uruchomieniem poczekaj, aż urządzenie będzie ponownie online.",
          requestFailedTitle: "Błąd",
          requestFailedMessage:
            "Nie udało się wysłać żądania ponownego uruchomienia. Amble automatycznie łączy się ponownie. Spróbuj ponownie, gdy host wyświetli się jako online.",
          closeTerminals: "Uruchom ponownie i zamknij terminale",
          closeTerminalsHint:
            "Uruchom ponownie i zamknij każdy terminal działający na tym hoście.",
          closeTerminalsConfirmMessage:
            "Spowoduje to ponowne uruchomienie demona i zamknięcie wszystkich terminali, kończąc działające w nich programy. Aplikacja połączy się ponownie automatycznie.",
          dialogFailedMessage:
            "Nie można otworzyć okna dialogowego potwierdzenia ponownego uruchomienia.",
        },
        update: {
          desktopManagedHint:
            "Tym demonem zarządza Amble Desktop. Zaktualizuj Amble Pulpit na hoście.",
          title: "Aktualizuj demona",
          hint: "Zaktualizuj demona do najnowszej wersji i uruchom go ponownie",
          confirm: "Aktualizuj",
          confirmTitle: "Aktualizacja {{name}}",
          confirmMessage:
            "Spowoduje to aktualizację demona do najnowszej wersji i ponowne uruchomienie. Uruchomienie agentów zostanie na chwilę przerwane.",
          updating: "Aktualizowanie...",
          phaseStarting: "Przygotowuję aktualizację...",
          phaseDownloading: "Pobieram pakiety...",
          phaseInstalling: "Instaluję...",
          phaseComplete: "Aktualizacja zakończona, uruchamiam ponownie...",
          unableToReconnectTitle: "Nie można ponownie połączyć",
          unableToReconnectMessage:
            "{{name}} nie wrócił do trybu online po aktualizacji. Sprawdź, czy demon został uruchomiony ponownie.",
          unavailableTitle: "Host niedostępny",
          unavailableMessage:
            "Ten host nie jest podłączony. Przed aktualizacją poczekaj, aż pojawi się online.",
          offlineTitle: "Hostuj w trybie offline",
          offlineMessage:
            "Ten host jest offline. Przed aktualizacją poczekaj, aż urządzenie znów będzie online.",
          requestFailedTitle: "Aktualizacja nie powiodła się",
          requestFailedMessage: "Nie udało się zaktualizować demona: {{error}}",
          dialogFailedMessage:
            "Nie można otworzyć okna dialogowego potwierdzenia aktualizacji.",
        },
        dangerZone: "Strefa niebezpieczeństwa",
        remove: {
          title: "Usuń hosta",
          localTitle: "Usuń połączenie localhost",
          hint: "Usuwa tego hosta i jego zapisane połączenia z tego urządzenia",
          localHint:
            "Usuwa localhost z tego urządzenia i zatrzymuje wbudowanego demona",
          localConfirmTitle: "Usunąć połączenie localhost i zatrzymać demona?",
          confirmMessage:
            "Usunąć {{name}}? Spowoduje to usunięcie zapisanych połączeń.",
          localConfirmMessage:
            "Spowoduje to usunięcie połączenia hosta lokalnego, wyłączenie wbudowanego zarządzania demonami i zatrzymanie zarządzanego demona. Zdalne hosty pozostają połączone.",
          errorTitle: "Błąd",
          errorMessage: "Nie można usunąć hosta",
          localErrorMessage: "Nie można usunąć połączenia localhost",
        },
        repair: {
          title: "Naprawa",
          hint: "Amble kontynuuje samodzielną próbę. Napraw kontrole teraz: ponownie sprawdza zapisane adresy tego komputera i, w przypadku komputerów sparowanych z kontem, odświeża sposób dotarcia do nich.",
          action: "Naprawa",
          repairing: "Naprawa...",
          retryIn: "Spróbuj ponownie za {{seconds}}s",
          connected: "Połączono przez {{route}}.",
          connectedLatency: "Połączono przez {{route}} ({{latency}}).",
          unknownRoute: "zapisany adres",
          passwordRequired: "Ten komputer potrzebuje hasła do połączenia.",
          incorrectPassword: "Zapisane hasło nie zostało zaakceptowane.",
          stillOffline:
            "Nadal offline. Sprawdź, czy komputer jest włączony i czy Amble działa.",
          error: "Naprawa nie powiodła się: {{message}}",
        },
      },
      peerConsent: {
        sectionTitle: "Koordynacja rówieśnicza",
        sectionHint:
          "Domyślnie wyłączone. Połączone komputery mogą koordynować agentów z tym hostem. Potencjalnie niebezpieczne: ich agenci mogą tu działać bez nadzoru, więc podłączaj tylko komputery, które kontrolujesz.",
        enableTitle: "Pozwól na koordynację rówieśniczą",
        enableHint:
          "Inne komputery mogą koordynować współpracę z tym hostem po ich zaakceptowaniu",
        devicesTitle: "Urządzenia",
        devicesEmpty:
          "Żadne inne komputery nie są jeszcze połączone z tą aplikacją.",
        statusConnected: "Połączono",
        statusPending: "Czekam na Twoją akceptację",
        connect: "Łączyć",
        accept: "Przyjąć",
        decline: "Odmów",
        remove: "Odłączyć",
        warning:
          "Potencjalnie niebezpieczne: połączone komputery pozwalają agentom na interakcję bez nadzoru. Both komputery muszą zaakceptować połączenie.",
        requestToastTitle: "{{host}} chce się połączyć",
        acceptedTitle: "Połączenie zaakceptowane",
        acceptedBody:
          "Zaakceptuj żądanie w dniu {{host}}, aby zakończyć połączenie.",
        removedTitle: "Połączenie usunięte",
        declined: "Żądanie połączenia zostało odrzucone.",
        acceptFailed:
          "Żądanie nie jest już dostępne. Poproś drugi komputer o ponowne połączenie.",
        connectFailed:
          "Nie udało się dotrzeć do {{host}}. Aby zaakceptować żądanie, musi być on-line.",
        saveFailed:
          "Nie można zaktualizować ustawień koordynacji równorzędnej.",
        auditTitle: "Aktywność rówieśnicza",
        auditRefresh: "Odśwież",
        auditEmpty: "Nie ma jeszcze żadnej aktywności rówieśniczej.",
        offline: "Ten komputer jest offline.",
        failed: "Gospodarz odrzucił tę prośbę.",
      },
      modelOrchestration: {
        crossHost: {
          statusOnline: "Połączono",
          statusOffline: "Nieaktywny",
          sectionTitle: "Podłączone urządzenia",
          empty:
            "Sparuj inny komputer, aby delegować pracę pomiędzy urządzeniami",
          approvalRequired: "Potrzebuje dostępu",
          coordinatorBadge: "koordynator",
          enable: "Deleguj do {{host}}",
          noProviders: "Połącz się z dostawcą na {{host}}, aby wybrać modele",
          offlineHint: "{{host}} nie jest teraz podłączony",
          addModel: "Dodaj model podagenta",
          removeModel: "Usuń subagenta {{model}} z {{host}}",
          unavailable:
            "{{model}} nie znajduje się w katalogu dostawców {{host}}.",
          workspaceOn: "Obszar roboczy na {{host}}",
          sectionHint:
            "Deleguj pracę agentom na innych podłączonych komputerach",
        },
        saveError: "Nie można zapisać ustawień aranżacji",
        crossHostTask: {
          open: "Uruchom zadanie",
          openHint: "Uruchom agenta na każdym wybranym urządzeniu",
          title: "Uruchom na różnych urządzeniach",
          run: "Uruchom",
          running: "Startowy...",
          failed: "Niepowodzenie: {{message}}",
          plannedWork: "Planowana praca",
          workerLimit:
            "Usuń modele podagentów, aby nie przekroczyć limitu uruchomienia",
          resultsTitle: "Wyniki",
          resultRefresh: "Odśwież wyniki",
          resultStatus: "Stan: {{status}}",
          resultChanges: "Zmienione pliki",
          resultNoChanges: "Żadnych zmian w plikach",
          resultOpen: "Otwórz czat",
          resultOffline: "Host offline — tylko stan",
          conflictTitle: "Działa tu inne urządzenie",
          conflictRow:
            "{{host}} posiada {{claims}} aktywnych roszczeń do tego repozytorium i oddziału",
          conflictHint:
            "Kontynuowanie może spowodować nakładanie się edycji. Amble nigdy nie łączy się automatycznie.",
          conflictConfirm: "Kontynuuj mimo to",
          problem: {
            "host-not-selected": "urządzenie nie zostało wybrane",
            "host-disconnected": "urządzenie nie jest podłączone",
            "empty-prompt": "puste zadanie",
            "missing-model": "brak modelu subagenta",
            "missing-workspace": "nie wybrano obszaru roboczego",
          },
          taskLabel: "Zadanie",
          taskPlaceholder: "Opisz, co powinny robić komputery",
          workspaceLabel: "Obszar roboczy",
          chooseWorkspace: "Wybierz obszar roboczy",
          noWorkspace: "Na tym urządzeniu nie znaleziono obszaru roboczego",
          noTargets: "Włącz co najmniej jeden komputer poniżej.",
          taskRequired: "Opisz, co powinny robić komputery",
          targetsUnavailable: "Podłącz lub zatwierdź każdy włączony komputer",
          startOnComputers_one: "Zacznij na 1 komputerze",
          startOnComputers_other: "Uruchom na {{count}} komputerach",
          dispatched: "Agent zaczął",
          coordinatorGroupTitle: "Koordynator",
          computersGroupTitle: "Komputery robią robotę",
          computersGroupHint:
            "Każdy komputer, który włączasz, ma swoją część z własnymi modelami i obszarem roboczym",
          planningTitle: "Jak podzielić",
          planningHint:
            "Koordynator czyta Twoje zadanie i rozdziela je pomiędzy poniższe komputery",
          splitOrchestrate: "Plany koordynatora",
          splitBroadcast: "Wszędzie to samo zadanie",
          broadcastHint: "Każdy komputer poniżej otrzymuje to samo zadanie",
          planningUnavailable:
            "Włącz orkiestrację i wybierz model koordynatora, aby automatycznie dzielić pracę",
          planningWorkspace: "Obszar roboczy koordynatora na {{host}}",
          planning: "Planowanie...",
          plan: "Plan",
          runPlan: "Uruchom plan",
          retryFailed: "Spróbuj ponownie dla niedokończonych subagentów",
          runComplete: "Uruchom kompletny",
          runCompleteHint:
            "Rozpocznij kolejny przebieg, aby wysłać go ponownie",
          newRun: "Rozpocznij kolejny bieg",
          clearPlan: "Przejrzysty plan",
          orchestratorUnavailable: "Komputer koordynatora nie jest podłączony",
          orchestratorWorkspaceRequired: "Wybierz obszar roboczy koordynatora",
          planInvalid: "Nie można było skorzystać z planu koordynatora",
          planUnavailable: "Planowanie nie powiodło się: {{message}}",
          orchestratorHostLabel: "Komputer koordynatora",
          orchestratorHostHint: "Który podłączony komputer planuje pracę",
          mainModelLabel: "Model koordynatora",
          chooseMainModel: "Wybierz model na tym komputerze",
          mainModelUnavailable:
            "Ten model jest niedostępny na wybranym komputerze",
          workerCount_one:
            "{{count}} pomocnik na {{computers}} komputerze · limit {{limit}}",
          workerCount_other:
            "{{count}} pomocnicy na {{computers}} komputerach · limit {{limit}}",
          saveToSettings: "Zapisz jako domyślny",
          workerDropped:
            "Pracownik nie mógł rozpocząć; pozostałe urządzenia nadal działają.",
        },
        sectionTitle: "Orkiestracja modelu",
        description:
          "Jeden model planuje i przekazuje część pracy innym wybranym modelom.",
        loading: "Ładowanie ustawień aranżacji...",
        enableTitle: "Użyj aranżacji modelu",
        enableHint: "Koordynator deleguje pracę wybranym modelom podagentów",
        autoSelectModelsTitle: "Wybierz modele według zadania",
        autoSelectModelsHint:
          "Można wykorzystać nieco więcej funkcji orkiestratora do dodatkowego planowania.",
        orchestratorTitle: "Model orkiestratora",
        orchestratorHint: "Planuje pracę i decyduje, co przekazać.",
        subAgentsTitle: "Modele sub-agentów",
        subAgentsHint: "Modele, które mogą zająć część pracy.",
        noProviders: "Połącz się z dostawcą, aby wybrać modele",
        modelUnavailable: "{{model}} nie znajduje się w katalogu dostawców",
        clear: "Wyraźny",
        clearOrchestrator: "Przejrzysty model orkiestratora",
        removeSubAgent: "Usuń subagenta {{model}}",
      },
      remoteDesktop: {
        apps: {
          browseTitle: "Przeglądaj aplikacje",
          browseSearch: "Wyszukaj aplikacje...",
          browseLoading: "Szukam aplikacji na tym hoście...",
          browseEmpty:
            "Na tym hoście nie znaleziono żadnych zainstalowanych aplikacji.",
          browseNoMatches:
            "Żadna aplikacja nie pasuje do Twojego wyszukiwania.",
          browseUnsupported:
            "Przeglądanie aplikacji nie jest dostępne na tym hoście.",
          browseError:
            "Nie udało się wyświetlić listy aplikacji na tym hoście.",
          browseRetry: "Spróbuj ponownie",
          title: "Aplikacje nadające się do przesyłania strumieniowego",
          projectsLabel: "Projekty",
          projectsHint:
            "Gdzie ta aplikacja pojawia się w podglądach projektów. Dostęp do transmisji strumieniowej pozostaje taki sam.",
          allProjects: "Wszystkie projekty",
          selectedProjects: "Wybrane projekty",
          searchProjects: "Wyszukaj projekty",
          noProjects: "Brak pasujących projektów na tym komputerze.",
          chooseProject:
            "Wybierz co najmniej jeden projekt lub wybierz opcję Wszystkie projekty.",
          unavailableProjectName: "Niedostępny projekt",
          unavailableProjectHint:
            "Zapisany identyfikator {{id}}. Odznacz, aby go usunąć.",
          clearProjectSearch: "Wyczyść wyszukiwanie projektów",
          selectedCount_one: "Wybrano {{count}}.",
          selectedCount_other: "Wybrano {{count}}.",
          scopeLabel: "Projekty: {{scope}}",
          scopeOtherProjects: "Tylko inne projekty",
          scopeMore_one: "+{{count}} więcej",
          scopeMore_other: "+{{count}} więcej",
          scopeUnavailable_one: "{{count}} projekt niedostępny",
          scopeUnavailable_other: "{{count}} niedostępne projekty",
          empty:
            "Nie ma jeszcze aplikacji do przesyłania strumieniowego. Dodaj aplikację, aby przesyłać strumieniowo.",
          edit: "Edycja",
          addTitle: "Dodaj aplikację do przesyłania strumieniowego",
          editTitle: "Edytuj aplikację do przesyłania strumieniowego",
          kindLabel: "Rodzaj",
          targetLabel: "Cel",
          targetHintUnity:
            "Pakiet aplikacji, program uruchamiający lub plik wykonywalny na hoście",
          targetHintFile: "Cel pliku lub polecenia na hoście",
          browseAction: "Przeglądaj aplikacje",
          labelLabel: "Etykieta",
          save: "Zapisz",
          removeTitle: "Usunąć aplikację do przesyłania strumieniowego?",
          removeMessage: "Usunąć „{{name}}”?",
          removeConfirm: "Usuń",
          unavailableProject: "Niedostępny projekt ({{id}})",
        },
        liveStatus: {
          checking: "Sprawdzam dostępność ekranu…",
          connect: "Połącz się, aby sprawdzić udostępnianie ekranu",
          failed: "Kontrola ekranu nie powiodła się",
          busy: "Ekran w użyciu",
          ready: "Gotowe do udostępniania ekranu",
          permission: "Wymagane pozwolenie na ekran",
          disconnected: "Udostępnianie ekranu zostało odłączone",
          noScreens: "Brak dostępnego ekranu",
          unsupported: "Udostępnianie ekranu nie jest obsługiwane",
          denied: "Odmowa dostępu do pulpitu",
          unavailable: "Ekran niedostępny",
          connected: "Połączono",
          offline: "Nieaktywny",
        },
        unavailableOffline:
          "Połącz się z tym hostem, aby zarządzać zdalnym pulpitem",
        unavailableNotInstalled:
          "Aplikacje zdalne są niedostępne na tym hoście",
        errors: {
          saveTitle: "Nie można zapisać ustawień pulpitu zdalnego",
          connectionBusy:
            "Połączenie z tym komputerem zostało zresetowane przed zapisaniem zmiany. Nic nie zostało zmienione. Poczekaj chwilę i spróbuj ponownie. Kod pomocniczy: {{code}}",
        },
      },
      cliAgents: {
        title: "Projekt CLIs",
        intro:
          "Zapisz CLI według nazwy i polecenia, znajdź narzędzia na tym komputerze lub połącz pracę w projekcie. Argumenty i opcje zaawansowane są dostępne w profilach terminali.",
        configuredTools: "Zapisano CLIs",
        searchTools: "Wyszukaj projekt CLIs",
        noToolMatches: "Żadne zapisane CLI nie pasują do tego wyszukiwania.",
        noConfiguredTools:
          "Dodaj CLI według nazwy i polecenia lub znajdź je na tym komputerze.",
        addProjectCli: "Dodaj CLI",
        toolName: "Nazwa",
        commandPrefix: "Przedrostek polecenia lub ścieżka pliku wykonywalnego",
        nameRequired: "Wprowadź nazwę tego CLI (do 80 znaków).",
        commandRequired:
          "Wprowadź jedno polecenie, takie jak kodeks lub bezwzględną ścieżkę pliku wykonywalnego. Dodaj argumenty w profilach terminali.",
        saveFailed:
          "Nie udało się zapisać tego CLI. Twoje wpisy zostaną zachowane; spróbuj ponownie.",
        saving: "Zapisywanie…",
        saveCli: "Zapisz CLI",
        findTools: "Znajdź CLIs",
        finding: "Odkrycie…",
        foundTools: "Znaleziono na tym komputerze · nie dodano",
        findScope:
          "Sprawdza popularne CLI polecenia i zapisane profile. Znaleziono oznacza, że ​​plik wykonywalny istnieje; logowanie i gotowość nie są sprawdzane.",
        findCommand: "Znajdź inne polecenie lub ścieżkę pliku wykonywalnego",
        checkCommand: "Znajdź polecenie",
        addFound: "Dodaj",
        addNamedCli: "Dodaj {{name}}",
        noneFound:
          "Nie znaleziono dodatkowych CLI. Możesz wyszukać inne polecenie lub dodać je ręcznie.",
        findFailed:
          "CLI wyszukiwanie nie powiodło się. Wybierz Znajdź CLI, aby spróbować ponownie, lub dodaj CLI ręcznie.",
        findPartial: "Niektórych poleceń nie można było sprawdzić.",
        findUnsupported:
          "Zaktualizuj Amble na tym komputerze, aby znaleźć CLI. Nadal możesz dodać polecenie ręcznie.",
        lastConnected: "Ostatnio połączone {{time}}",
        otherConnections: "Inne CLI połączenia",
        otherConnectionsHint:
          "Otwarte terminale Amble i wcześniej obsługiwane sesje AI pozostają dostępne tutaj.",
        allProfiles: "Wszystkie profile terminali",
        browseTools: "Projekt CLIs",
        offline: "Ten komputer jest offline.",
        unsupported:
          "Ten komputer nie obsługuje jeszcze CLI połączeń służbowych.",
        ownerOnly: "Tylko osoby z pełnym dostępem mogą łączyć CLI pracę.",
        connectExisting: "Podłącz istniejącego agenta",
        attachTerminal: "Podłącz otwarty terminal",
        refresh: "Odśwież",
        workspace: "Wybierz projekt i obszar roboczy dla tej akcji",
        noWorkspace: "Utwórz obszar roboczy przed podłączeniem agenta.",
        scope:
          "Tylko agenci w {{project}} / {{workspace}} mogą przeczytać to podsumowanie.",
        detected: "Wykryte sesje dostawcy",
        discoveryHint:
          "Sesje Claude, Codex, OpenCode i Pi pojawiają się, gdy ich dostawcy ujawniają metadane sesji lokalnej. Wykryta sesja nie jest dowodem na to, że jej CLI działa.",
        noneDetected:
          "W tym obszarze roboczym nie wykryto żadnych niepołączonych sesji.",
        openTerminals: "Otwórz terminale obszaru roboczego",
        terminalHint:
          "Wybierz terminal już otwarty w tym obszarze roboczym. Amble udostępnia Twoje podsumowanie; nie czyta danych wyjściowych terminala ani nie przejmuje kontroli.",
        noOpenTerminals:
          "W tym obszarze roboczym nie są otwarte żadne niepołączone terminale.",
        discoveryPartial:
          "Nie udało się wyszukać niektórych dostawców. Odśwież po sprawdzeniu ich lokalnej instalacji.",
        profile: "Profil terminala",
        profileHint:
          "Wybrany zapisany profil zostanie uruchomiony w tym obszarze roboczym. Logowanie, opcje i uprawnienia pozostają w narzędziu; proces końcowy nie dowodzi, że praca się powiodła.",
        noProfile: "Nie skonfigurowano żadnego profilu terminala.",
        setupProvider: "Zainstaluj lub zaloguj się do tego dostawcy",
        installRequiredLocal:
          "Brakuje tego CLI na wybranym komputerze. Zakończ konfigurację Amble, a następnie wybierz opcję Rozpocznij ponownie.",
        installRequiredRemote:
          "Brakuje tego CLI na wybranym komputerze. Zaktualizuj tam Amble, aby włączyć konfigurację zarządzaną, a następnie wybierz opcję Uruchom ponownie.",
        toolMissing:
          "Tego narzędzia brakuje na wybranym komputerze. Sprawdź zapisany profil terminala i instalację, a następnie wybierz opcję Uruchom ponownie.",
        summary: "Podsumowanie pracy udostępnione temu obszarowi roboczemu",
        summaryInputLabel: "Podsumowanie pracy",
        summaryPlaceholder: "Nad czym pracuje to narzędzie?",
        submitConnect: "Połącz się i udostępniaj pracę",
        submitAttach: "Dołączaj i udostępniaj swoją pracę",
        submitStart: "Rozpocznij i udostępnij pracę",
        connected: "Połączona praca",
        noneConnected: "Żadna CLI praca nie jest podłączona do tego komputera.",
        offlineUnavailable:
          "Połączona praca jest niedostępna, gdy ten komputer jest w trybie offline.",
        offlineKnown:
          "Komputer offline. Pokazywanie ostatniej znanej pracy; stan mógł ulec zmianie.",
        offlineStatus: "Host offline · ostatni znany status",
        terminalOpen: "Terminal otwarty; wynik zadania nieznany",
        terminalExited: "Terminal wyszedł; wynik zadania nieznany",
        terminalMissing: "Terminal niedostępny; wynik zadania nieznany",
        recent: "Ostatnio aktywny",
        stale: "Nieświeży",
        providerUnavailable: "Dostawca niedostępny",
        sessionMissing: "Brak sesji",
        openTerminal: "Otwórz terminal",
        disconnect: "Odłączyć",
        disconnectTitle: "Odłączyć CLI pracę?",
        disconnectEffect:
          "Usunąć „{{task}}” ze współdzielonego kontekstu służbowego? Nie powoduje to zatrzymania ani kontrolowania sesji lub terminala {{provider}}.",
        discoveryFailed:
          "CLI odkrycie sesji nie powiodło się. Odśwież, aby spróbować ponownie.",
        listFailed: "Nie można załadować połączonej pracy CLI.",
        refreshFailed: "CLI praca nie mogła zostać odświeżona.",
        connectFailed: "CLI połączenie agenta nie powiodło się.",
        connectSessionMissing:
          "Ta sesja nie znajduje się już w wybranym obszarze roboczym. Odśwież listę.",
        terminalMissingError:
          "Ten terminal nie jest już otwarty w wybranym obszarze roboczym. Odśwież listę.",
        connectAlreadyConnected: "Ta sesja jest już połączona. Odśwież listę.",
        connectAlreadyManaged:
          "Ta sesja jest już agentem Amble i nie wymaga osobnego połączenia.",
        connectWorkspaceUnavailable:
          "Wybrany obszar roboczy jest niedostępny. Wybierz aktywny obszar roboczy.",
        launchSummaryRequired:
          "Dodaj podsumowanie pracy przed uruchomieniem agenta.",
        launchProfileMissing:
          "Ten profil terminala nie jest już dostępny. Wybierz inny profil.",
        launchProfileUnsupported: "Wybierz nazwany profil terminala.",
        launchUncertain:
          "Wynik uruchomienia jest niepewny. Przed ponowną próbą sprawdź połączoną pracę i terminal w obszarze roboczym.",
        disconnectFailed: "CLI nie można odłączyć pracy.",
        lookupStatus: {
          found: "Znaleziony",
          "not-found": "Nie znaleziono",
          unknown: "Nie udało się sprawdzić",
        },
        configuredUnverified:
          "Skonfigurowany profil · instalacja nie sprawdzona · brak daty połączenia",
        startTerminal: "Rozpocznij projekt CLI",
        untitled: "Sesja bez tytułu",
        lastActivity: "Ostatnia aktywność {{time}}",
        projectUnavailable: "Projekt niedostępny",
        workspaceUnavailable: "Obszar roboczy niedostępny",
      },
      wake: {
        title: "Obudź ten komputer",
        allow: "Zezwól na zdalne budzenie",
        sameNetwork: "Musi znajdować się w tej samej sieci lokalnej",
        legacy:
          "Nie zapisano żadnej reguły poziomu dostępu. Istniejące uprawnienia budzenia dla poszczególnych urządzeń nadal obowiązują. Zmiana któregokolwiek elementu sterującego zastępuje je tą regułą obowiązującą na całym komputerze.",
        loading: "Ładuję ustawienia wybudzania…",
        unavailable:
          "Ustawienia budzenia są niedostępne. Połącz się ponownie i spróbuj ponownie.",
        offline:
          "Ten komputer jest offline. Połącz się ponownie, aby zmienić ustawienia wybudzania.",
        ownerOnly:
          "Tylko osoby z pełnym dostępem mogą zmieniać ustawienia wybudzania.",
        saveFailed:
          "Nie udało się zapisać ustawień wybudzania. Połącz się ponownie i spróbuj ponownie. ({{code}})",
        description: "Użyj innego urządzenia w tej samej sieci lokalnej.",
        setup: "Konfiguracja budzenia",
        setupRequired: "Zezwól temu urządzeniu na wybudzenie {{computer}}.",
        setupConnect:
          "1. Zaloguj się na każdym urządzeniu. Połącz się, gdy komputer jest wybudzony.",
        setupPermission:
          "2. W Ustawieniach → Przegląd osoba z pełnym dostępem włącza opcję Zezwalaj na zdalne budzenie.",
        setupLegacyPermission:
          "2. Zaktualizuj Amble na komputerze, a następnie ktoś z pełnym dostępem włączy opcję Zezwalaj na zdalne budzenie w Ustawieniach → Przegląd.",
        setupHardware:
          "3. Włącz funkcję Wake-on-LAN w oprogramowaniu sprzętowym komputera i ustawieniach karty sieciowej.",
        setupRemembered:
          "Instalator przetrwa ponowne uruchomienie aplikacji. Wylogowanie lub usunięcie konta kasuje je.",
        setupSleeping: "Komputer śpiący nie musi sprawdzać logowania.",
      },
      containersUnavailable:
        "Wersja Amble tego komputera nie obsługuje usług kontenerów tymczasowych. Zaktualizuj Amble na tym komputerze, aby móc korzystać z kontenerów.",
    },
    providers: {
      title: "Dostawcy",
      addProvider: "Dodaj dostawcę",
      list: {
        add: "Dostawca",
        updatingTo: "Aktualizuję do {{version}}...",
      },
      detail: {
        backToProviders: "Powrót do dostawców",
        notOnHost: "Tego dostawcy nie ma na tym hoście",
        enabled: "Włączony",
        unavailableTitle: "{{name}} jest niedostępne",
        troubleshooting: "Rozwiązywanie problemów",
        status: "Stan dostawcy",
        checked: "Sprawdzone {{time}}",
        diagnosticReport: "Raport diagnostyczny",
        docs: "Dokumenty",
        dangerZone: "Strefa niebezpieczeństwa",
        removeHint: "Usuwa tego dostawcę z pliku config.json",
      },
      providerDetails: "{{name}} szczegóły dostawcy",
      enableProvider: "Włącz {{name}}",
      unavailable: "Połącz się z tym hostem, aby zobaczyć dostawców",
      loading: "Załadunek...",
      addErrorTitle: "Nie można dodać dostawcy",
      updateErrorTitle: "Nie można zaktualizować dostawcy",
      actions: {
        menu: "{{name}} akcje",
        remove: "Usuń dostawcę",
        removing: "Usuwanie...",
        setUp: "Skonfiguruj",
        setUpNamed: "Skonfiguruj {{name}}",
      },
      remove: {
        confirmTitle: "Usunąć {{name}}?",
        confirmMessage:
          "Spowoduje to usunięcie wpisu dostawcy z pliku config.json. Nie można tego cofnąć.",
        confirm: "Usuń",
        errorTitle: "Nie można usunąć dostawcy",
      },
      statuses: {
        disabled: "Wyłączony",
        loading: "Załadunek",
        error: "Błąd",
        available: "Dostępny",
        notInstalled: "Nie zainstalowano",
        notCheckedWhileDisabled: "Niezaznaczone, gdy jest wyłączone",
        unavailable: "Niedostępne",
        activated: "Aktywowany",
      },
      models: {
        one: "1 model",
        many: "{{count}} modele",
        addModel: "Dodaj model",
        addCustomTitle: "Dodaj niestandardowy model",
        modelId: "Identyfikator modelu",
        modelIdPlaceholder: "np. openai/gpt-5",
        add: "Dodaj",
        adding: "Dodawanie...",
        failedToSave: "Nie udało się zapisać modelu",
        removeModel: "Usuń {{id}}",
        searchPlaceholder: "Wyszukaj modele",
        loading: "Ładowanie modeli...",
        retry: "Spróbuj ponownie",
        retrying: "Ponawiam próbę...",
        noSearchMatches: "Żaden model nie pasuje do Twojego wyszukiwania",
        noneDetected: "Nie wykryto żadnych modeli",
        shownInfo:
          "Sprawdzone modele pojawiają się jako pierwsze w pickerach. Wyszukiwanie nadal znajduje resztę.",
        shownCount: "Pokazano ({{count}})",
        allShown: "Pokazano wszystkie modele",
        resetShown: "Resetuj",
        resetShownLabel: "Pokaż wszystkie modele w selektorach",
        shownReset: "Wyświetlanie wszystkich modeli",
        failedToSaveShown: "Nie udało się zapisać pokazanych modeli",
        noCustom: "Brak modeli niestandardowych",
        title: "Modele",
        custom: "Modele niestandardowe",
        updated: "Zaktualizowano {{time}}",
        discovered: "Wykryte",
        hide: "Ukrywać",
        show: "Pokazywać",
        hideAccessibility: "Ukryj {{name}} w selektorze modeli",
        showAccessibility: "Pokaż {{name}} w selektorze modelu",
      },
      installation: {
        title: "Instalacja",
        version: "Wersja",
        installed: "Zainstalowane",
        notInstalled: "Nie zainstalowano",
        install: "Zainstaluj",
        checking: "Kontrola...",
        failed: "Nie udało się sprawdzić tej instalacji",
        updates: "Aktualizacje",
        upToDate: "Aktualne",
        updateAvailable: "Dostępna aktualizacja",
        updateInstructions: "Instrukcje aktualizacji",
        update: "Aktualizuj",
        updating: "Aktualizowanie...",
        updated: "Zaktualizowano",
        updateFailed: "Aktualizacja nie powiodła się",
        outputTruncated: "Wcześniejsza produkcja została usunięta.",
        updatesFailed: "Nie udało się sprawdzić dostępności aktualizacji",
        installInstructions: "Instrukcje instalacji",
      },
      diagnostic: {
        title: "Diagnostyczny",
        button: "Diagnostyczny",
        refresh: "Odśwież",
        refreshing: "Orzeźwiający...",
        copyLabel: "diagnostyczny",
        copyAccessibility: "Kopiuj diagnostykę",
        copyFailed: "Nie udało się skopiować pliku diagnostycznego",
        refreshAccessibility: "Odśwież diagnostykę",
        refreshingAccessibility: "Odświeżająca diagnostyka",
        running: "Uruchamiam diagnostykę...",
        none: "Brak możliwości diagnostyki",
        failedToFetch: "Nie udało się pobrać diagnostyki",
        unknownError: "Nieznany błąd",
      },
    },
    project: {
      noEditableTarget: "Tego projektu nie można edytować na tym hoście.",
      backToProjects: "Wracając do projektów",
      edit: {
        title: "Edytuj projekt",
        name: "Nazwa",
        nameLabel: "Nazwa projektu",
        icon: "Ikona",
        chooseImage: "Wybierz obraz",
        useAutomatic: "Użyj automatycznego",
        imageUrl: "Obraz lub strona internetowa URL",
        save: "Zapisz zmiany",
        savedToast: "Projekt zaktualizowany",
      },
      readFailures: {
        invalidTitle: "Nie można przeanalizować pliku paseo.json",
        invalidDescription:
          "Napraw plik na dysku, a następnie załaduj go ponownie.",
        missingTitle: "Ten host nie ma tego projektu",
        missingSingleHost:
          "Wybrany host nie ma żadnych danych o tym projekcie.",
        transportTitle: "Nie można załadować pliku paseo.json",
        transportFallback: "Gospodarz nie odpowiedział.",
        failedTitle: "Nie można załadować pliku paseo.json",
        failedDescription: "Załaduj ponownie, aby spróbować ponownie.",
      },
      worktree: {
        title: "Haki cyklu życia Worktree",
        info: "Polecenia uruchamiane podczas tworzenia lub usuwania drzewa roboczego dla tego projektu",
        docs: "Dokumenty",
        docsTooltip:
          "Zobacz dokumentację, aby uzyskać więcej szczegółów i zmiennych środowiskowych dostępnych dla tych poleceń",
        setup: "Konfiguracja",
        setupAccessibility: "Polecenia konfiguracji drzewa roboczego",
        uncommittedTitle: "Zatwierdź zmiany w pliku paseo.json",
        uncommittedDescription:
          "Nowe drzewa robocze korzystają ze skryptu instalacyjnego z wybranej gałęzi podstawowej.",
        teardown: "Zburzenie",
        teardownAccessibility: "Polecenia rozrywania drzewa roboczego",
      },
      scripts: {
        title: "Skrypty",
        info: "Długotrwałe usługi i jednorazowe polecenia, które możesz uruchomić z dowolnego agenta w tym projekcie",
        empty: "Nie ma jeszcze żadnych skryptów.",
        untitled: "Scenariusz bez tytułu",
        port: "port {{port}}",
        menuAccessibility: "Otwórz menu skryptu",
        removeTitle: "Usunąć skrypt?",
        removeMessage: "Usunąć {{name}}?",
        removeFallbackName: "ten skrypt",
        name: "Nazwa",
        command: "Polecenie",
        nameAccessibility: "Nazwa skryptu",
        commandAccessibility: "Polecenie skryptu",
        nameRequired: "Imię i nazwisko jest wymagane",
        commandRequired: "Wymagane jest polecenie",
        newScript: "Nowy skrypt",
        editScript: "Edytuj {{name}}",
        runAsService: "Uruchom jako usługę",
        serviceHint: "Amble nadzoruje proces i przydziela dostępny port",
        actions: {
          add: "Dodaj skrypt",
          edit: "Edycja",
          remove: "Usuń",
        },
        nameDuplicate: "Skrypt o tej nazwie już istnieje.",
      },
      metadata: {
        title: "Generowanie metadanych",
        info: "Instrukcje specyficzne dla projektu wprowadzone do podpowiedzi AI, których Amble używa do generowania metadanych — użyj ich do egzekwowania konwencji swojego zespołu, takich jak nazewnictwo oddziałów, styl zatwierdzania lub format PR",
        branchName: "Nazwy oddziałów",
        branchNamePlaceholder:
          "Przedrostek gałęzi za pomocą feat/ lub fix/, mb/ dla gałęzi osobistych",
        commitMessage: "Zatwierdź wiadomości",
        commitMessagePlaceholder:
          "Użyj konwencjonalnych zatwierdzeń z zakresem",
        pullRequest: "Ściągnij żądania",
        pullRequestPlaceholder:
          "Lead z podsumowaniem w jednym akapicie, dołącz sekcję Plan testów",
      },
      writeFailures: {
        staleTitle: "Konfiguracja zmieniona na dysku",
        staleDescription:
          "Załaduj ponownie, aby pobrać najnowszy plik paseo.json przed zapisaniem.",
        failedTitle: "Nie udało się zapisać pliku paseo.json",
        failedDescription:
          "Spróbuj ponownie lub załaduj ponownie najnowszą wersję z dysku.",
      },
      actions: {
        reload: "Przeładować",
        tryAgain: "Spróbuj ponownie",
        save: "Zapisz",
        saved: "Projekt zapisany",
        saving: "Oszczędność...",
        cancel: "Anuluj",
      },
    },
    aiAgents: {
      choosePage: "Wybierz stronę: {{page}}",
      subtitle:
        "Połącz konto modelowe. Wybierz agenta, który będzie pracował nad Twoim projektem.",
      tabs: {
        connections: "Znajomości",
        agentSoftware: "Dostawcy",
        routing: "Rozgromienie",
        usage: "Stosowanie",
        experiments: "Eksperymenty",
        tools: "Narzędzia",
        toolsAndPrompts: "Narzędzia i podpowiedzi",
      },
      agentSoftware: {
        yourAgents: "Twoi agenci",
        yourAgentsHint:
          "Agenci to narzędzia wiersza poleceń współpracujące z kodem i plikami.",
        browseCatalog: "Przeglądaj katalog agentów",
        modelsNote: "W każdej rozmowie wybierane są modele.",
        tools: {
          title: "Narzędzia i uprawnienia",
          description: "Dostęp przez przeglądarkę",
        },
        instructions: {
          title: "Instrukcje",
          description: "Niestandardowe instrukcje i kontekst",
        },
        orchestration: {
          title: "Orkiestracja i połączone komputery",
          description: "Koordynuj agentów na swoich urządzeniach",
        },
        metadata: {
          title: "Generowanie metadanych",
          description:
            "Generuj metadane projektu za pomocą sztucznej inteligencji",
        },
      },
      openToolsAndPrompts: "Otwórz Narzędzia i podpowiedzi",
      readOnlyToolSetup: "Konfiguracja narzędzia tylko do odczytu",
      title: "Sztuczna inteligencja i agenci",
      groupLabel: "Sztuczna inteligencja i agenci",
      guidedAdvancedHint:
        "Przełącz na pełny wygląd, aby zobaczyć wszystkie ustawienia AI.",
      orchestration: {
        navigation: {
          heading: "Wybierz sekcję",
          local: "Wybierz modele, pracowników, narzędzia i instrukcje.",
          "cross-host":
            "Koordynuj zadania i kontroluj dostęp między komputerami.",
          "remote-agent":
            "Używaj modeli z innych komputerów; udostępnij modele tego komputera.",
        },
        agentSettings: "Narzędzia i instrukcje agenta",
        saveFailed:
          "Nie można zapisać tego ustawienia. Twoje zmiany zostaną zachowane; spróbuj ponownie.",
      },
      connections: {
        actions: "{{name}} akcje",
        title: "Znajomości",
        description: "Połącz modele kont, z których mogą korzystać agenci",
      },
      tools: {
        search: "Narzędzia wyszukiwania",
        savedCount: "Zapisane MCP serwery · {{count}}",
        custom: "Niestandardowe narzędzie...",
        noMatches: "Brak pasujących narzędzi",
        clearSearch: "Wyczyść wyszukiwanie",
        resumeDraft: "Wznów wersję roboczą",
        figmaEligibility: "Figma kwalifikowalność...",
        title: "Narzędzia",
        subtitle:
          "Pozwól agentom na {{computer}} korzystać z innych aplikacji i usług za pośrednictwem serwerów MCP.",
        appliesAfterSave: "Dotyczy agentów uruchomionych po zapisaniu.",
        count: "Narzędzia · {{count}}",
        add: "Dodaj narzędzie",
        addAria: "Dodaj narzędzie",
        pasteAConfig: "Wklej konfigurację",
        loading: "Ładowanie narzędzi…",
        offline: "Offline — połącz się ponownie, aby wprowadzić zmiany.",
        readOnly: "Tylko osoby z pełnym dostępem mogą zmieniać narzędzia.",
        olderHost: "Zaktualizuj {{computer}}, aby dodać narzędzia.",
        empty: {
          title: "Żadne narzędzia nie są jeszcze podłączone",
          body: "Podłącz serwer MCP, aby umożliwić agentom korzystanie z innej aplikacji — np. bazy danych, narzędzia do śledzenia problemów lub narzędzia do projektowania.",
        },
        loadError: "Nie można załadować narzędzi. {{diagnostic}}",
        saveError: "Nie można zapisać tego narzędzia. {{diagnostic}}",
        retry: "Spróbuj ponownie",
        row: {
          localSubtitle: "Polecenie lokalne · {{command}}",
          remoteSubtitle: "Zdalny · {{host}}",
          oauthSignIn: "Zalogować się…",
          oauthSignInAgain: "Zaloguj się ponownie…",
          oauthDisconnect: "Wyloguj się",
          oauthConnected: "Zalogowano",
          oauthPending: "Zakończ logowanie w przeglądarce w dniu {{computer}}…",
          oauthNeedsSignIn:
            "Logowanie wygasło. Wybierz opcję Zaloguj się ponownie.",
          oauthFailed: "Logowanie nie zostało zakończone ({{code}}).",
          oauthConfirmTitle: "Zalogować się do {{name}}?",
          oauthConfirmBody:
            "Amble otworzy przeglądarkę na komputerze hosta, aby zalogować się do {{host}}. Zanim się zalogujesz, sprawdź adres w przeglądarce.",
          local: "Lokalne polecenie",
          remote: "Serwer zdalny",
          actions: "{{name}} akcje",
          edit: "Edycja",
          duplicate: "Duplikuj",
          remove: "Usuń",
          removeTitle: "Usunąć {{name}}?",
          removeBody:
            "Agenci, którzy rozpoczęli pracę później, nie będą mieli tego. Działający agenci zachowują swoje obecne narzędzia.",
        },
        support: {
          worksWith: "Działa z {{agents}}.",
          exceptions: "{{agents}} nie może jeszcze korzystać z narzędzi.",
          none: "{{agents}} nie może jeszcze korzystać z narzędzi.",
          rowAlwaysLoad: "Zawsze ładuj jest używane tylko przez Claude.",
        },
        type: {
          localTitle: "Lokalne polecenie",
          localBody: "Uruchamia program na {{computer}} (stdio).",
          remoteTitle: "Serwer zdalny",
          remoteBody: "Łączy się z URL (HTTP lub SSE).",
        },
        field: {
          name: "Nazwa",
          nameHint: "Agenci widzą tę nazwę.",
          namePlaceholder: "githubie",
          command: "Polecenie",
          commandPlaceholder: "npx",
          arguments: "Argumenty",
          argumentsHint: "Jeden argument na linię.",
          argumentsPlaceholder: "-y\n@modelcontextprotocol/server-github",
          url: "URL",
          urlHint: "HTTPS, z wyjątkiem hosta lokalnego.",
          urlPlaceholder: "https://mcp.example.com/mcp",
          transport: "Transport",
          http: "HTTP",
          sse: "SSE",
          env: "Zmienne środowiskowe",
          addVariable: "+ Dodaj zmienną",
          headers: "Nagłówki",
          addHeader: "+ Dodaj nagłówek",
          secretName: "Nazwa",
          secretValue: "Wartość",
          newSecretValue: "Nowa wartość",
          replace: "Zastąp",
          savedSecret: "Zapisano",
          revealSecret: "Pokaż wartość",
          hideSecret: "Ukryj wartość",
        },
        advanced: {
          title: "Zaawansowane",
          alwaysLoadLabel: "Zawsze ładuj funkcje tego narzędzia",
          alwaysLoadHint:
            "tylko Claude. Pomija wyszukiwanie narzędzi; używa większego kontekstu.",
        },
        trust: {
          local:
            "To polecenie jest uruchamiane na {{computer}} na koncie użytkownika przy każdym uruchomieniu agenta. Dodawaj tylko narzędzia, którym ufasz.",
        },
        validation: {
          nameRequired: "Wpisz nazwę.",
          nameInvalid: "Używaj tylko liter, cyfr i - i _.",
          nameReserved:
            "„{{name}}” jest zarezerwowane dla własnych narzędzi Amble.",
          nameDuplicate: "Narzędzie o nazwie „{{name}}” już istnieje.",
          commandRequired: "Wprowadź polecenie uruchomienia.",
          urlRequired: "Wprowadź URL.",
          urlInvalid: "Wprowadź pełne URL, łącznie z https://.",
          urlInsecure:
            "Użyj HTTPS. Zwykły HTTP jest dozwolony tylko dla hosta lokalnego.",
          secretKeyInvalid: "Wprowadź prawidłową nazwę tego wpisu.",
          secretValueRequired: "Wprowadź wartość lub usuń wiersz.",
        },
        actions: {
          add: "Dodaj narzędzie",
          save: "Zapisz zmiany",
          cancel: "Anuluj",
          discardTitle: "Odrzucić zmiany?",
          discardBody: "Zmiany dokonane w tym narzędziu zostaną utracone.",
          discard: "Odrzuć",
          keepEditing: "Edytuj dalej",
          saving: "Zapisywanie…",
          duplicateName: "{{name}}-kopia",
        },
        paste: {
          title: "Wklej konfigurację",
          body: "Wklej JSON z dokumentacji narzędzia.",
          placeholder:
            '{\n  "mcpServers": {\n    "github": { "polecenie": "npx", "args": ["-y", "serwer-github"] }\n  }\n}',
          detected_one: "Znaleziono serwer {{count}}.",
          detected_other: "Znaleziono {{count}} serwery",
          addValid_one: "Dodaj 1 narzędzie",
          addValid_other: "Dodaj narzędzia {{count}}.",
          transport: {
            local: "Lokalne polecenie",
            http: "Zdalny (HTTP)",
            sse: "Zdalny (SSE)",
          },
          noneValid: "Brak narzędzi do dodania",
          issue: {
            invalidJson: "To nie jest ważne JSON.",
            notAnObject: "Oczekiwano JSON obiektu narzędzi.",
            noServers: "Nie znaleziono w nim żadnych narzędzi JSON.",
            unknownShape: "Nie jest to narzędzie zrozumiałe dla tej wersji.",
            nameReserved: "Używa zarezerwowanej nazwy {{name}}",
            missingCommand: "Brakujące polecenie",
            missingUrl: "Brakuje URL",
            conflictsExisting: "Zastąpi istniejące „{{name}}”",
          },
        },
      },
    },
    containers: {
      refresh: "Odśwież",
      temporaryBadge: "Tymczasowy",
      actions: "Działania dla {{name}}",
      tabs: {
        running: "Kontenery",
        temporary: "Tymczasowy",
        runningInfo:
          "Każdy kontener raportowany przez środowisko wykonawcze na tym komputerze. Nowsze hosty obejmują także zatrzymane kontenery i kontrolę cyklu życia.",
        temporaryInfo:
          "Jednorazowe pojemniki Amble utworzone na tym komputerze. Zatrzymują się i są usuwane automatycznie.",
      },
      runtime: {
        available: "{{runtime}} dostępne",
        checking: "Sprawdzanie…",
        unavailable: "Brak środowiska uruchomieniowego kontenera",
        unavailableMessage:
          "Docker lub Podmana brakuje lub jest on zatrzymany na tym komputerze.",
        code: "Kod: {{code}}",
        checkAgain: "Sprawdź ponownie",
        setupDocker: "Skonfiguruj Docker",
        unavailableHint: "Zainstaluj Docker lub Podman na tym komputerze.",
      },
      search: {
        placeholder: "Znajdź pojemnik…",
        clear: "Wyczyść wyszukiwanie",
        empty: "Żaden kontener nie pasuje do tego wyszukiwania.",
      },
      state: {
        running: "W toku",
      },
      health: {
        healthy: "Zdrowy",
        unhealthy: "Niezdrowy",
        starting: "Rozpoczęcie sprawdzania stanu",
      },
      details: {
        toggle: "Pokaż szczegóły dla {{name}}",
        id: "Identyfikator kontenera",
        image: "Obraz",
        command: "Polecenie",
        size: "Rozmiar",
        cpu: "CPU",
        memory: "Pamięć",
        created: "Stworzony",
        expires: "Wygasa",
        ports: "Porty",
        status: "Stan",
      },
      remaining: {
        expiresIn: "Wygasa za {{duration}}",
        expired: "Wygasły",
      },
      remove: {
        menu: "Usuń pojemnik…",
        confirmTitle: "Usunąć pojemnik?",
        confirmMessage:
          "Spowoduje to zatrzymanie i usunięcie {{name}} z tego komputera.",
        action: "Usuń",
      },
      tools: {
        title: "{{name}} narzędzia",
        logs: "Dzienniki",
        inspect: "Sprawdzać",
        exec: "Uruchom polecenie",
        files: "Przeglądaj pliki",
        refresh: "Odśwież",
        run: "Uruchom",
        list: "Lista",
        read: "Przeczytaj plik",
        command: "Polecenie",
        commandPlaceholder: "Wprowadź polecenie powłoki",
        path: "Ścieżka kontenerowa",
        loading: "Wczytywanie…",
        empty: "Brak wyjścia.",
        error:
          "Narzędzie kontenera nie powiodło się. Sprawdź stan kontenera i spróbuj ponownie.",
        truncated:
          "Dane wyjściowe zostały skrócone, aby widok był responsywny.",
      },
      manage: {
        start: "Włącz",
        stop: "Zatrzymaj",
        restart: "Uruchom ponownie",
        pause: "Wstrzymaj",
        unpause: "Wznów",
        error:
          "Nie udało się zmienić kontenera. Sprawdź jego aktualny stan i spróbuj ponownie.",
      },
      running: {
        empty: "Brak działających kontenerów.",
        loading: "Ładuję działające kontenery…",
        offline:
          "Połącz się z tym komputerem, aby zobaczyć działające kontenery.",
        errorLoad:
          "Nie można odczytać listy kontenerów z tego komputera. Spróbuj ponownie.",
        errorDenied:
          "To urządzenie nie może wyświetlać kontenerów na tym komputerze.",
        errorUnavailable:
          "Docker lub Podman nie jest zainstalowany lub dostępny na tym komputerze.",
      },
      temporary: {
        empty: "Brak kontenerów tymczasowych.",
        offline:
          "Połącz się z tym komputerem, aby zarządzać kontenerami tymczasowymi.",
        errorLoad:
          "Nie udało się wczytać kontenerów tymczasowych. Połącz się ponownie z tym komputerem i spróbuj jeszcze raz.",
        errorCreate:
          "Nie udało się utworzyć kontenera. Sprawdź obraz i czas działania komputera.",
        errorRemove: "Nie udało się usunąć kontenera. Spróbuj ponownie.",
        errorUnavailable:
          "Na tym komputerze nie jest dostępne żadne środowisko uruchomieniowe kontenera.",
      },
      list: {
        loading: "Ładowanie kontenerów…",
      },
      create: {
        title: "Utwórz tymczasowy kontener",
        info: "Jednorazowe środowisko do testowania na tym komputerze.",
        imageHint: "Użyj dowolnego obrazu Docker lub zgodnego z Podman.",
        action: "Utwórz kontener",
        creating: "Tworzenie…",
      },
      form: {
        image: "Obraz",
        imageRequired: "Wpisz nazwę obrazu.",
        imageInvalid: "Użyj prawidłowego odniesienia do obrazu kontenera.",
        name: "Imię (opcjonalnie)",
        namePlaceholder: "amble-tmp-…",
        nameInvalid: "Używaj liter, cyfr, kropek, myślników i podkreśleń.",
        ttl: "Usuń po",
        ttlHint: "Pojemnik zatrzymuje się i jest usuwany sam.",
        ttlOptions: {
          minutes15: "15 minut",
          minutes60: "1 godzina",
          minutes240: "4 godziny",
          minutes1440: "24 godziny",
        },
      },
      subtitle:
        "Sprawdzaj i kontroluj kontenery lub utwórz środowiska tymczasowe na tym komputerze.",
      scope: "{{name}} — zmiany tutaj obowiązują na tym komputerze",
    },
    addons: {
      title: "Dodatki",
      trustedTitle: "Zaufany kod",
      trustedDescription:
        "Działają na tym hoście i w aplikacji bez piaskownicy. Instaluj tylko zaufany kod.",
      empty: "Nie skonfigurowano żadnych dodatków",
      discoverHint:
        "Przeglądaj dodatki, które dodają powierzchnię roboczą lub edytor. Lista nie instaluje ani nie włącza kodu.",
      sourceLabel: "Źródło dodatku",
      sourcePlaceholder: "katalog, Git URL lub npm pakiet",
      sourceHint: "Wprowadź źródło do zainstalowania.",
      install: "Zainstaluj dodatek",
      installing: "Instalowanie.",
    },
    ambleTools: {
      computerUse: {
        label: "Korzystanie z komputera",
        hint: "Agenci mogą czytać i obsługiwać dozwolone aplikacje komputerowe na tym komputerze. Amble sam i jego monity o zatwierdzenie są zawsze odrzucane.",
        on: "Włączone",
        off: "Wyłączone",
        loading: "Kontrola...",
        failed:
          "Nie można odczytać ustawienia. Spróbuj ponownie z tego komputera.",
        unsupportedOs:
          "Potrzeby korzystania z komputera macOS {{version}} lub nowszy. Zaktualizuj ten komputer, aby z niego korzystać.",
        helperMissing:
          "W tej instalacji brakuje dołączonego pomocnika Open Computer Use. Zainstaluj ponownie lub zaktualizuj Amble, a następnie spróbuj ponownie.",
        confirmTitle: "Włączyć korzystanie z komputera?",
        confirmMessage:
          "Agenci będą mogli klikać i pisać aplikacje, które dodasz na tym komputerze. Dodaj tylko te aplikacje, z którymi czujesz się komfortowo. Sam Amble i jego monity o zatwierdzenie nigdy nie mogą być kontrolowane. Stop powoduje odebranie kontroli każdemu agentowi na tym komputerze.",
        confirmAction: "Włącz",
        allowlistLabel: "Dozwolone aplikacje",
        allowlistHint:
          "Jedna nazwa aplikacji w wierszu, zgodnie z listą aplikacji. Nazwa odpowiada działającej aplikacji, nigdy tytułowi okna.",
        allowlistPlaceholder: "TekstEdytuj\nGoogleChrome",
        allowlistPlaceholderWindows: "Notatnik\nGoogleChrome",
        allowlistPlaceholderOther: "GoogleChrome",
        saveAllowlist: "Zapisz",
        browse: "Przeglądaj aplikacje",
        browseTitle: "Wybierz aplikacje",
        browseSearch: "Wyszukaj aplikacje",
        browseLoading: "Szukam zainstalowanych aplikacji...",
        browseFailed:
          "Nie można wyświetlić listy zainstalowanych aplikacji. Zamiast tego wpisz nazwy w polu.",
        browseEmpty: "Żadna aplikacja nie pasuje do tego wyszukiwania.",
        browseOther: "Również na Twojej liście",
        browseDone: "Gotowe",
        readOnlyOn: "Włączone dla tego komputera",
        readOnlyOff: "Wyłączone na tym komputerze",
      },
      title: "Amble Narzędzia",
      description:
        "Wbudowane narzędzia, instrukcje i umiejętności dla agentów na tym komputerze.",
      browserAccess: "Narzędzia przeglądarki",
      relatedSettings: "Powiązane narzędzia",
      externalTools: "Narzędzia zewnętrzne (MCP)",
      open: "Otwórz",
    },
    hostGroups: {
      devices: "Komputer",
      apps: "praca",
      extensions: "Rozszerzyć",
    },
    search: {
      placeholder: "Ustawienia wyszukiwania",
      noResults: "Nie znaleziono ustawień",
      paths: {
        typography: "Typografia",
        advancedTypography: "Zaawansowana typografia",
      },
    },
  },
  workspaceSwitcher: {
    title: "Najnowsze obszary robocze",
    empty: "Brak ostatnich obszarów roboczych",
    hints: {
      cycleKey: "Patka",
      cycle: "cykl",
      jump: "skok",
      releaseKey: "Zwolnij {{modifier}}",
      switch: "Przełącz",
      cancel: "Anuluj",
    },
  },
  watchCompanion: {
    title: "Zegarek Apple",
    status: {
      paired: "Sparowane",
      installed: "Oglądaj zainstalowaną aplikację",
      reachable: "Osiągalne teraz",
      lastSnapshot: "Ostatnia migawka",
      never: "Nie ma jeszcze migawki",
      yes: "Tak",
      no: "NIE",
      unavailable: "Ta wersja nie obejmuje zegarka towarzyszącego.",
    },
    background: {
      title: "Uruchom w tle",
      hint: "Wybierz tę opcję na zegarku. Domyślnie wyłączone. Gdy jest włączony, zegarek może odświeżać status, odbierać połączenia i dostarczać dziennik, gdy jego aplikacja jest zamknięta. Wysyłanie i zatwierdzanie nadal wymaga otwarcia Amble na tym iPhonie.",
    },
    capabilities: {
      title: "Co potrafi zegarek",
      voiceNotes: "Notatki głosowe",
      approvals: "Zatwierdź jedno oczekujące żądanie",
      fullCommand: "Pokaż całe polecenie",
      queuedSend: "Poczekaj na zajętą ​​pogawędkę",
      liveCalls: "Połączenia na żywo",
      hints: {
        voiceNotes:
          "Nagrywa na zegarku i transkrybuje na telefonie. Nic nie jest wysyłane bez sprawdzenia.",
        approvals:
          "Zezwól raz lub Odmów, a żądanie zostanie ponownie sprawdzone po udzieleniu odpowiedzi.",
        fullCommand:
          "Całość zredagowana, możliwość przewijania. Zezwalaj jest wyłączone, gdy zostało wycięte.",
        queuedSend:
          "Jedna notatka może poczekać na zajęty czat z opcją Anuluj i 10-minutowym wygaśnięciem.",
        liveCalls:
          "Dwukierunkowy głos na pierwszym planie za pośrednictwem własnego dostawcy, jeśli jest włączony.",
      },
    },
    ring: {
      title: "Zadzwoń na zegarek",
      agent: "Wymagać",
      hint: "Dzwoni sparowany zegarek dla tego agenta. Połączenie rozpoczyna się dopiero po odebraniu na zegarku.",
      action: "Zegarek pierścionkowy",
      none: "Otwórz czat z podłączonym komputerem, aby zadzwonić na zegarek.",
      sent: "Dzwonię na zegarek przez {{title}}.",
      failed:
        "Nie można było zadzwonić na zegarek. Sprawdź połączenie zegarka.",
    },
    runtime: {
      title: "Środowisko wykonawcze głosu hosta",
      host: "Komputer",
      status: "Stan",
      action: "Komponent opcjonalny",
      hint: "Przesłane przez SHA-256. Instaluje się dopiero po potwierdzeniu i można go usunąć w dowolnym momencie.",
      install: "Zainstaluj",
      remove: "Usuń",
      installTitle: "Zainstalować środowisko wykonawcze głosu zegarka?",
      installMessage:
        "Instaluje opcjonalne środowisko wykonawcze na {{host}} z przypiętej wersji. Można go później usunąć.",
      removeTitle: "Usunąć środowisko wykonawcze głosu zegarka?",
      removeMessage:
        "Obserwuj, jak połączenia wracają do stanu niedostępnego, dopóki nie zostaną ponownie zainstalowane.",
      installed: "Zobacz, jak zainstalowane jest środowisko wykonawcze głosu.",
      removed: "Usunięto środowisko wykonawcze głosu.",
      failed: "Żądanie dotyczące uruchomienia głosu zegarka nie powiodło się.",
      unavailable: "Połącz się z tym komputerem, aby sprawdzić czas działania.",
      loading: "Sprawdzanie…",
      statusInstalled: "Zainstalowano ({{version}})",
      statusAbsent: "Nie zainstalowano",
    },
    log: {
      title: "Obejrzyj dziennik problemów",
      hint: "Tylko wydarzenia i terminy. Żadnych notatek, tytułów, ścieżek ani dźwięku.",
      empty: "Nie zarejestrowano żadnych problemów z zegarkiem.",
      summary: "{{events}} zdarzenia, {{size}}",
      share: "Udostępnij dziennik",
      clear: "Wyczyść dziennik",
      clearTitle: "Wyczyścić dziennik problemów z zegarkiem?",
      clearMessage:
        "Spowoduje to usunięcie zarejestrowanych zdarzeń z tego telefonu.",
      shared: "Obejrzyj udostępniony dziennik problemów.",
      shareFailed: "Nie można udostępnić dziennika problemów z zegarkiem.",
      cleared: "Dziennik problemów zegarka został usunięty.",
    },
  },
  voicePreview: {
    label: "Podgląd głosu",
    hint: "Posłuchaj krótkiej próbki języka angielskiego w wybranym głosie i szybkości.",
    openAiHint:
      "Posłuchaj krótkiej próbki wybranego głosu. Używa klucza OpenAI zapisanego na tym komputerze.",
    play: "Odtwórz",
    stop: "Zatrzymaj",
    loading: "Przygotowanie próbki…",
    playing: "Odtwarzam próbkę…",
    testMessage: {
      label: "Wiadomość testowa",
      change: "Zmień wiadomość testową",
      title: "Zmień wiadomość testową",
      field: "Wiadomość testowa",
      reset: "Przywróć ustawienia domyślne",
      counter: "{{length}} / {{max}}",
      tooLong: "Zachowaj maksymalnie {{max}} znaków.",
      usesDefault: "Zostanie użyty komunikat domyślny.",
    },
    blocked: {
      offline:
        "Ten komputer jest offline. Podłącz go ponownie, aby odsłuchać próbkę.",
      saveModel: "Zapisz, aby usłyszeć głosy z wybranego modelu.",
      saveOpenAi: "Zapisz te OpenAI zmiany, aby usłyszeć ten głos.",
      modelChecking: "Sprawdzanie modelu głosu…",
      modelDownloading: "Trwa pobieranie modelu głosu.",
      modelMissing:
        "Model głosu nie został jeszcze pobrany. Pobierz go poniżej.",
    },
    failed: {
      offline:
        "Komputer przeszedł w tryb offline. Podłącz go ponownie i spróbuj ponownie.",
      outdated: "Zaktualizuj Amble na tym komputerze, aby słyszeć głosy.",
      localNotSetUp: "Głos lokalny nie jest skonfigurowany na tym komputerze.",
      openAiNotSetUp:
        "OpenAI głos nie jest gotowy na tym komputerze. Sprawdź, czy klucz został zapisany i czy tryb głosowy jest włączony.",
      openAiFailed:
        "OpenAI nie mógł wykonać próbki. Sprawdź klucz, adres i model.",
      addon:
        "Dodatek do wymowy nie mógł mówić tym głosem. Zainstaluj go ponownie na tym komputerze.",
      playback: "To urządzenie nie mogło odtworzyć próbki.",
      host: "Komputer nie mógł wykonać próbki. Spróbuj ponownie.",
    },
    replyFailed: {
      message:
        "Nie udało mi się przeczytać tej odpowiedzi na głos. {{reason}} ({{code}})",
      offline: "Komputer jest offline. Podłącz go ponownie i spróbuj ponownie.",
      outdated:
        "Zaktualizuj Amble na tym komputerze, aby czytać odpowiedzi na głos.",
      localNotSetUp: "Głos lokalny nie jest skonfigurowany na tym komputerze.",
      openAiNotSetUp:
        "OpenAI głos nie jest gotowy na tym komputerze. Sprawdź, czy klucz został zapisany i czy tryb głosowy jest włączony.",
      openAiFailed:
        "OpenAI nie mógł wypowiedzieć tej odpowiedzi. Sprawdź klucz, adres i model.",
      addon:
        "Dodatek do wymowy nie mógł mówić tym głosem. Zainstaluj go ponownie na tym komputerze.",
      playback: "To urządzenie nie mogło odtworzyć dźwięku.",
      host: "Głos komputera nie mógł wypowiedzieć tej odpowiedzi.",
    },
  },
  botsHeadings: {
    other: "Inne boty",
    expand: "Pokaż {{name}}, {{total}} boty",
    collapse: "Ukryj {{name}}, {{total}} boty",
    teamChat: "Otwórz czat zespołu",
    moveUp: "Przenieś wyżej",
    moveDown: "Przenieś niżej",
    settings: "Zmień nazwę lub usuń",
    inProject: "W projekcie {{name}}",
    newProject: "Nowy projekt",
    add: "Dodaj",
    limit:
      "Masz 64 projekty, najwięcej Amble utrzymuje. Usuń jedno, aby dodać kolejne.",
    none: "W żadnym projekcie",
    hint: "Bot jest wymieniony pod każdym jego projektem. Projekt grupuje boty i nie daje im dostępu.",
  },
  replySpeed: {
    setting: "Pokaż szybkość odpowiedzi",
    hint: "Pokazuje tokeny na sekundę w ramach odpowiedzi, gdy oprogramowanie agenta zgłasza to (Pi, OMP i OpenCode 2). Przechowywane na tym urządzeniu.",
    value: "~{{rate}} tok/s",
    spoken: "Zapisywane z szybkością około {{rate}} tokenów na sekundę",
  },
  connectionUsage: {
    backAt: "Powrót o {{time}}",
    used: "{{percentage}}% wykorzystano",
  },
  quickAccess: {
    bar: "Pasek szybkiego dostępu",
    home: "Dom",
    computers: "Komputery",
    manageComputers: "Zarządzaj komputerami",
    account: "Konto",
    signedIn: "Zalogowano",
    signedOut: "Nie zalogowany",
    signIn: "Zaloguj się",
    accountSettings: "Ustawienia konta",
    moreDestinations: "Więcej",
    newChat: "Nowe",
    projects: "Projekty",
  },
  cloudUsage: {
    title: "Amble Cloud użycie",
    runningTime: "Czas pracy",
    storage: "Składowanie",
    storageHint:
      "Dysk jest przechowywany teraz, także wtedy, gdy komputery są zatrzymane.",
    hours: "{{used}} godz",
    hoursOfIncluded: "{{used}} z {{included}} godz. wliczony w cenę",
    gib: "{{used}} GiB",
    gibOfIncluded: "{{used}} z {{included}} GiB",
    percentUsed: "{{percent}}% wykorzystano",
    lastDays: "Ostatnie {{days}} dni",
    rollingWindow:
      "Liczone w ciągu {{days}}-dniowego okna, więc nie ma ustalonej daty resetu. Czas działania maleje wraz z wiekiem.",
    unconfirmed:
      "Obejmuje czas, w którym nie potwierdzono jeszcze zatrzymania, np. komputer jest uruchomiony.",
    exhausted: "Zawarte godziny pracy zostały wykorzystane.",
    updated: "Zaktualizowano {{time}}",
    noUsage: "Brak użycia chmury w ciągu ostatnich {{days}} dni.",
    notIncluded: "Amble Cloud nie jest uwzględniony w Twoim obecnym planie.",
    loading: "Ładowanie użycia chmury…",
    unavailable: "Korzystanie z chmury jest obecnie niedostępne.",
    stale:
      "Odświeżanie nie powiodło się. Wyświetlanie ostatniego znanego użycia.",
    signedOut:
      "Zaloguj się na swoje konto Amble, aby zobaczyć wykorzystanie chmury.",
    signInAgain: "Zaloguj się ponownie, aby zobaczyć wykorzystanie chmury.",
    refresh: "Odśwież",
    refreshLabel: "Odśwież użycie chmury",
    openCloud: "Otwórz Amble Cloud",
  },
  modelCatalogue: {
    costLow: "Niższy koszt",
    costHigh: "Wyższy koszt",
    retiresOn: "Odchodzi na emeryturę {{date}}",
    retired: "Emerytowany",
    remapped: "{{from}} przeszedł na emeryturę, więc Amble używa {{to}}.",
  },
  reactions: {
    react: "Dodaj reakcję",
    remove: "Usuwa twoją reakcję",
    yours: "Twoja reakcja: {{emoji}}",
    agents: "Reakcja agenta: {{emoji}}",
    failed: "Nie udało się zapisać Twojej reakcji. Spróbuj ponownie.",
    names: {
      thumbsUp: "Kciuki w górę",
      thumbsDown: "Kciuk w dół",
      heart: "Serce",
      laugh: "Śmiech",
      surprised: "Zaskoczony",
      sad: "Smutny",
    },
  },
  computerControl: {
    line: "Ten agent kontroluje {{app}} na {{computer}}",
    lineNoComputer: "Ten agent kontroluje {{app}}",
    pill: "Sterowanie {{app}}",
    stopAction: "Przestań kontrolować {{app}} na {{computer}}",
    stopActionNoComputer: "Przestań kontrolować {{app}}",
    stop: "Zatrzymaj",
    hint: "Zatrzymuje kontrolę komputera na tym komputerze. Podczas następnej akcji każdego agenta na komputerze pojawi się ponowne pytanie.",
    failed: "Nie udało się tego zatrzymać. Spróbuj ponownie.",
  },
  appBadge: {
    title: "Odznaka ikony aplikacji",
    mode: {
      unread: "Nieprzeczytane czaty",
      needsYou: "Potrzebuje tylko ciebie",
      off: "Wyłączone",
    },
    caption: {
      unread:
        "Zlicza czaty z odpowiedzią, której nie widziałeś, lub oczekującą na Ciebie zgodą lub pytaniem.",
      needsYou:
        "Zlicza czaty wymagające Twojego wkładu: zatwierdzenia, pytania i niewidoczne awarie.",
      off: "Ikona Amble nie pokazuje numeru.",
    },
    closed: {
      title: "Podczas gdy Amble jest zamknięty",
      ios: "Alerty komputera aktualizują numer. Inne zmiany i wszystko, co ma wyłączone alerty, zostaną wyświetlone po otwarciu Amble.",
      android:
        "Android oznacza ikonę podczas oczekiwania na alert. Numer zostanie zaktualizowany po otwarciu Amble.",
    },
    blocked: {
      title: "Nie można wyświetlić numeru",
      ios: "Zezwól na powiadomienia i plakietki dla Amble w iOS Ustawieniach.",
      android:
        "Ten program uruchamiający nie wyświetla liczb na ikonach aplikacji lub powiadomienia Amble są wyłączone.",
    },
    oldHost:
      "Zaktualizuj Amble na tym komputerze, aby jego alerty mogły aktualizować numer.",
  },
  desktopKeyBar: {
    name: "Pasek klawiatury",
    escape: "Ucieczka",
    tab: "Patka",
    enter: "Wchodzić",
    up: "Strzałka w górę",
    down: "Strzałka w dół",
    left: "Strzałka w lewo",
    right: "Strzałka w prawo",
    ctrl: "klawisz kontrolny",
    alt: "Alt",
    shift: "Zmiana",
    meta: "Meta",
    modifierHint: "Dotyczy tylko następnego klawisza.",
    metaHint:
      "Klawisz Windows na Windows, polecenie na komputerze Mac. Dotyczy tylko następnego klawisza.",
    pending: "Następny klucz: {{keys}}",
    paste: "Pasta",
    pasteLabel: "Wklej na komputerze",
    pasteHint:
      "Wysyła skrót do wklejania z komputera. Wkleja schowek komputera, a nie tego urządzenia.",
    more: "Więcej",
    tools: "Narzędzia klawiatury",
    toolsHint: "Klawisze funkcyjne, Strona główna, Koniec, Usuń i skróty.",
    showKeyboard: "Pokaż klawiaturę",
    hideKeyboard: "Ukryj klawiaturę",
    needsControl: "Przejmij kontrolę nad korzystaniem z paska klawiatury.",
    needsConnection:
      "Pasek klawiatury jest dostępny, gdy komputer stacjonarny jest podłączony i gotowy.",
    sendFailed:
      "Nie można wysłać danych wejściowych z klawiatury. Połącz się ponownie, aby spróbować jeszcze raz.",
    sendDenied:
      "Pasek klawiatury jest niedostępny. Sprawdź połączenie i uprawnienia kontrolne.",
  },
  recoveredDatabase: {
    title: "Amble odzyskał zapisane dane",
    partial:
      "Amble nie mógł odczytać swojej bazy danych, więc uruchomił nową. Przywrócono: {{restored}}. Nie można odczytać: {{unreadable}}.",
    nothing:
      "Amble nie mógł odczytać swojej bazy danych, więc uruchomił nową. Nie można było odczytać niczego ze starego pliku.",
    copy: "Nietknięta kopia znajduje się w {{path}}. Amble nigdy go nie usuwa.",
  },
  helpCenter: {
    browseTopics: "Przeglądaj tematy",
    allTopics: "Wszystkie tematy",
    expandAll: "Rozwiń odpowiedzi",
    collapseAll: "Zwiń odpowiedzi",
    articleCount: "Artykuły: {{count}}",
    results: "Wyniki: {{count}}",
    noResultsHint:
      "Wypróbuj funkcję lub działanie, takie jak łączenie, podgląd, modelowanie lub publikowanie.",
    recovery: "Jeśli potrzebujesz pomocy",
    englishDetails:
      "Szczegółowe przewodniki są obecnie w języku angielskim. Istniejące przetłumaczone odpowiedzi pozostają dostępne.",
    categories: {
      start: "Pierwsze kroki",
      connections: "Komputery i dostęp",
      projects: "Projekty i przestrzenie robocze",
      agents: "Sztuczna inteligencja i agenci",
      bot: "Bots i Spaces",
      apps: "Podglądy, udostępnianie i publikowanie",
      files: "Pliki, Git i terminale",
      activity: "Aktywność i harmonogramy",
      settings: "Ustawienia i dodatki",
      recovery: "Rozwiązywanie problemów i wsparcie",
    },
    articles: {
      bot: {
        title: "Rozpocznij Bot rozmowę specjalistyczną",
        text: "Bots to zawsze aktywni agenci Amble: daj zadanie agentowi, a on podzieli pracę i zajmie się nią automatycznie w tle. Strona Bots to także widok specjalisty i dokumentu Amble. Specjalista przechowuje swoją tożsamość, instrukcje i autoryzowane referencje oddzielnie od wpisywanego przez Ciebie zadania.",
        steps: [
          "Otwórz Bots z głównej nawigacji, a następnie wybierz specjalistę od BOTSÓW. Jego kompozytor lądowania korzysta z wybranego komputera i dostępnych opcji modelu/profilu.",
          "Użyj plusa wiersza specjalisty lub wbudowanego nowego czatu, aby rozpocząć następną wersję roboczą konwersacji tego specjalisty. Plus obok nagłówka BOTS tworzy nowego specjalistę i zamiast tego otwiera jego ustawienia.",
          "Nazwij nowego lub nienazwanego specjalistę w jego ustawieniach przed rozpoczęciem czatu. Przejrzyj zawarte w nim instrukcje, modele i wybrane odniesienia, nie odrzucając bieżącej wersji roboczej.",
          "Wpisz żądanie i Wyślij jawnie. Sugerowane podpowiedzi i przygotowane żądania stron są wersjami roboczymi, dopóki ich nie wyślesz. Ostatnie czaty powoduje powrót do istniejących rozmów.",
        ],
        recovery:
          "Jeśli wybrany model, komputer lub grant jest niedostępny, postępuj zgodnie ze wskazówkami dotyczącymi konfiguracji lub dostępu. Zmiana specjalistów pozwala zachować wersje robocze i nie przerywa pracy już uruchomionej na hoście.",
      },
      "bot-settings": {
        title: "Skonfiguruj specjalistę i jego narzędzia",
        text: "Ustawienia specjalistyczne definiują wskazówki i preferowane miejsca docelowe. Preferencje urządzenia nie są uprawnieniami hosta, a wybranie modelu nie powoduje jego uruchomienia.",
        steps: [
          "Otwórz ustawienia specjalisty, aby edytować jego nazwę, instrukcje, autoryzowane Spaces i domyślne miejsce docelowe. Przed zapisaniem sprawdź wybranego specjalistę.",
          "Wybierz dostępny bezpośredni model/profil dla tego specjalisty. Przejrzyj prośbę o przyznanie zgody z pierwszego monitu podczas tworzenia konwersacji kanonicznej.",
          "W opcjach Bots' Narzędzia sprawdź zarejestrowane narzędzia i ich oddzielne decyzje Włączone i Zapytaj w pierwszej kolejności. Zarządzaj zarejestrowanymi narzędziami otwiera istniejące ustawienia narzędzi wybranego komputera.",
        ],
        recovery:
          "Obsługa narzędzi zarządzanych zależy od dostawcy i bieżącej sesji hosta. Zapisany przełącznik lub wykryte narzędzie nie stanowi dowodu wymuszenia ani nie ustanawia subskrypcji zdarzenia. Zwykłe uprawnienia powłoki dostawcy, sieci i pulpitu zachowują własną kontrolę.",
      },
      spaces: {
        title: "Organizuj Spaces i strony",
        text: "Spaces organizują Bots strony i ich hierarchię. Notatki lokalne są danymi urządzenia i pozostają niezależne od logowania do chmury; nie są one automatycznie udostępniane komputerowi.",
        steps: [
          "Otwórz Spaces w Bots i wybierz Space. Użyj istniejących elementów sterujących wyszukiwaniem, sortowaniem i siatką/listą, aby znaleźć stronę lub utworzyć stronę w zamierzonej hierarchii.",
          "Otwórz stronę w aktywnym edytorze. Edytuj bogatą zawartość lub źródło, korzystając z dostępnych elementów sterujących, i zachowaj wszelkie ostrzeżenia dotyczące zapisu lub konfliktu przed opuszczeniem.",
          "Użyj konwersacji na stronie, jeśli chcesz, aby agent pracował z tą stroną. Przed wysłaniem przejrzyj wybrane referencje i przygotowane zapytanie.",
          "Skorzystaj z eksportu Markdown strony lub sprawdzonych ustawień Bots — kopii zapasowej/importu kopii urządzenia, gdy potrzebujesz kopii. Zaimportowane dane urządzenia nie zapewniają dostępu do hosta.",
        ],
        recovery:
          "Jeśli zapisywanie się nie powiedzie, pozostaw edytor otwarty i spróbuj ponowić, wyeksportować lub odzyskać w przypadku konfliktu. Widoczna strona lokalna nie jest dowodem na to, że komputer ją otrzymał.",
      },
      "bot-pages": {
        title: "Połącz Space i udostępnij stronę",
        text: "Połączenie Space powoduje utworzenie pustych metadanych Space na wybranym komputerze. Tylko wyraźne udostępnienie przenosi stronę; lokalne wersje robocze i wersje komputerowe mogą się wówczas różnić.",
        steps: [
          "Użyj akcji łączenia komputera Space i zweryfikuj zamierzony komputer oraz Space. Do działań hosta wymagane jest połączenie i bieżący dostęp.",
          "Wybierz akcję Udostępnij strony, jeśli chcesz przenieść tę stronę. Przejrzyj stronę i wszelkie uprawnienia do odczytu/zapisu przyznane przez istniejącego właściciela.",
          "W przypadku konfliktu wersji urządzenia i komputera otwórz porównanie, sprawdź obie wersje robocze i potwierdź zamierzoną wersję. Zachowaj dokładną wersję i Space powiązanie wskazane w recenzji.",
          "Przed zatwierdzeniem zmian przejrzyj propozycje stron agenta. Utraconą lub przedawnioną odpowiedź na recenzję należy sprawdzić pod kątem zachowanej tożsamości odzyskiwania, a nie odtwarzać ją ponownie jako nową edycję.",
        ],
        recovery:
          "Odśwież zachowuje brudne lokalne przeciągi. Odmowa odczytu w trybie offline lub odmowa nie jest dowodem na to, że udostępniona strona została usunięta. Połącz się ponownie lub zapytaj właściciela, a następnie sprawdź aktualne wersje przed nadpisaniem.",
      },
      "bot-knowledge": {
        title: "Przejrzyj wspomnienia i propozycje uczenia się",
        text: "Bots' Narzędzie Wspomnienia i badania pokazuje autoryzowaną wiedzę dotyczącą wybranej rozmowy. Wspomnienia i preferencje dotyczące uczenia się to pułapy; host jest właścicielem rzeczywistego dostępu i wykonania.",
        steps: [
          "Otwórz Memories & Research i wybierz zamierzony komputer, rozmowę i specjalistę. Zanim przeczytasz lub edytujesz wspomnienie, sprawdź dokładny kontekst.",
          "Użyj jawnych akcji edycji pamięci, zapisywania lub przywoływania. Recall przygotowuje niewysłane żądanie; nie wysyła cichego monitu.",
          "Przed zatwierdzeniem wspomnienia lub umiejętności przejrzyj przechwycone dowody uczenia się i niezmienną propozycję. Otwarcie opisu projektu lub przeglądu importu umiejętności nie powoduje jego zapisania ani zainstalowania.",
          "Użyj istniejących elementów sterujących Zapisz, Podgląd i Zastosuj u właściciela docelowego. Publikowanie zatwierdzonych umiejętności to oddzielna, sprawdzana czynność od zbierania dowodów.",
        ],
        recovery:
          "W przypadku nieaktualnych wersji, utraty dostępu lub niepewnego zapisu zachowaj wersję roboczą i sprawdź bieżący stan hosta przed ponowną próbą. Włączenie późniejszej nauki nie powoduje wstecznego zapisania wcześniejszej historii rozmów.",
      },
      "bot-research": {
        title: "Przeprowadź lub przygotuj Bots badania",
        text: "Badanie uwzględnia pytanie, cytowane zapisy źródłowe, ograniczenia i rzeczywisty wynik wybranej rozmowy. Opening Research nie uruchamia żadnego modelu, usługi wyszukiwania ani monitorowania.",
        steps: [
          "Otwórz Wspomnienia i badania > Badania. Wpisz pytanie i przejrzyj wszelkie zapytania publiczne, źródła URL i zgodę na pamięć.",
          "Jeżeli obsługiwany jest dedykowany biegacz, wybierz jego kwalifikujący się model badawczy i istniejącą zarejestrowaną usługę wyszukiwania. Wybór ten jest niezależny od zwykłego modelu czatu specjalisty.",
          "Użyj opcji Uruchom jawnie lub Przygotuj na czacie, aby przygotować niewysłane żądanie w ramach istniejącej konwersacji. Zarządzaj usługą wyszukiwania otwiera normalnego właściciela konfiguracji Narzędzi hosta.",
          "Przeczytaj przechwycony brief, tytuły źródłowe/URLy/fragmenty, ograniczenia i częściowe, nieudane lub anulowane wyniki. Odniesienia do źródeł stanowią zgłoszony dowód, a nie niezależną gwarancję, że każde twierdzenie jest prawidłowe.",
        ],
        recovery:
          "Jeśli wyszukiwanie natywne jest niedostępne, skorzystaj z oferowanych jawnych URL wskazówek lub wskazówek dotyczących konfiguracji. Samo wykrycie narzędzia nie powoduje utworzenia ciągłej subskrypcji zdarzeń ani usługi monitorowania. Nieznane wyniki są sprawdzane, a nie automatycznie powtarzane w innym modelu.",
      },
      tools: {
        title: "Wybierz Narzędzia lub Narzędzia obszaru roboczego",
        text: "Narzędzia i podpowiedzi obejmują MCP narzędzia o zasięgu komputerowym, Amble Narzędzia i instrukcje dla agentów. Natywne narzędzia obszaru roboczego stanowią oddzielny ekran obszaru roboczego.",
        steps: [
          "Otwórz Ustawienia > wybrany komputer > Narzędzia i podpowiedzi. Dodaj lub edytuj zapisane narzędzia, wklej konfigurację lub przetestuj połączenie zapisanego narzędzia.",
          "Poniżej zapisanych narzędzi Amble Narzędzia zawierają dostęp między komputerami, instrukcje agenta, narzędzia przeglądarki, korzystanie z komputera, podpowiedzi i umiejętności związane z metadanymi. W przypadku konfiguracji tylko do odczytu i zapisanych interfejsów użytkownika GitHub lub Linear otwórz stronę Połączenia na komputerze i przejrzyj konfigurację, wsparcie dostawcy oraz zaufanie przed zapisaniem.",
          "Używaj narzędzi Workspace do natywnych zadań, tablicy, środowisk i czyszczenia, jeśli host je obsługuje. Wybierz jawnie dozwolony obszar roboczy; ten wybór nie powoduje zmiany aktywnego obszaru roboczego.",
          "Workspace Tools Add otwiera istniejący formularz połączenia, statusu lub przepisu; nie zapisuje, nie uruchamia poleceń ani nie udziela dostępu.",
        ],
        recovery:
          "Konfiguracja agenta MCP nie ustanawia natywnego połączenia Jira/Linear. Hosty offline, odrzucone i nieobsługiwane mają różne możliwości odzyskiwania; użyj stanu pokazanego przez rzeczywistą funkcję.",
      },
      tasks: {
        title: "Użyj Jira lub Linear zadań",
        text: "Natywne zadania wykorzystują zapisane połączenia Jira lub Linear wybranego komputera. Jest to niezależne od ustawień agenta w trybie tylko do odczytu MCP, a wybór projektu/zespołu dostawcy pozostaje w obszarze Zadań.",
        steps: [
          "Otwórz Narzędzia obszaru roboczego > Zadania, jeśli są oferowane. Użyj opcji Dodaj, aby otworzyć istniejący formularz połączenia natywnego, a następnie zakończ jego jawną konfigurację i zapisz przepływ.",
          "Gdy host online i Twój dostęp do zarządzania/zapisu spełniają kryteria i skonfigurowane jest źródło natywne Jira lub Linear, otwórz Zadania z menu Obszar roboczy + lub panelu Nowa karta w dowolnym trybie interfejsu.",
          "Wybierz projekt/zespół źródłowy i dostawcy w Zadaniach. Przeczytaj listę problemów i szczegóły, a następnie przed przesłaniem przejrzyj wszelkie działania dotyczące tworzenia, edytowania, przenoszenia lub obszaru roboczego powiązanego z problemem.",
          "W przypadku oczekującej lub niepewnej operacji dostawcy sprawdź zachowany dziennik operacji i odzyskiwanie. Nie twórz zduplikowanych problemów ani połączeń, aby zastąpić nieznany wynik.",
        ],
        recovery:
          "Źródła są obecnie dostępne w zasięgu komputera; Amble nie wnioskuje połączenia między projektem a modułem śledzącym na podstawie bieżącego obszaru roboczego. Jeśli nie ma Zadań, sprawdź natywne metadane źródła, możliwości hosta, połączenie i uprawnienia.",
      },
      board: {
        title: "Planuj pracę z Workspace Board",
        text: "Tablica śledzi stan ręcznego planowania projektu. Status karty lub notatka o postępie nie potwierdzają ukończenia agenta, skryptu, testu lub powiązanego zadania.",
        steps: [
          "Otwórz Narzędzia obszaru roboczego > Tablicę obszaru roboczego dla zamierzonego obszaru roboczego/projektu. Użyj przycisku Dodaj, aby skoncentrować istniejący formularz stanu Dodaj, gdy chcesz utworzyć nową kolumnę.",
          "Skorzystaj ze statusu karty, opcji Przesuń w górę/Przesuń w dół, notatki o postępie i opcji Otwórz. Nieprzypisana zachowuje zapisaną notatkę o postępie, gdy karta nie ma kolumny statusu.",
          "Użyj jawnych akcji Zmień nazwę, Przesuń w lewo/prawo lub Usuń kolumnę. Usunięcie niepustego statusu wymaga wybrania statusu zastępczego.",
          "Jeśli jest to obsługiwane, włącz opcję Połącz aktualizacje zadań, a następnie opcję Sprawdź połączone zadania. Wybierz przejście i potwierdź jego sprawdzenie przed Aktualizuj połączone zadanie; sama zmiana kolumny tablicy nie powoduje zmiany dostawcy.",
        ],
        recovery:
          "W przypadku konfliktu wersji zachowaj notatkę lokalną i przejrzyj odświeżoną migawkę hosta przed ponownym zapisaniem. Nieudana aktualizacja połączonego zadania pozostawia status tablicy bez zmian.",
      },
      environments: {
        title: "Przejrzyj i uruchom przepis na środowisko obszaru roboczego",
        text: "Środowiska zarządzają jawną recepturą obszaru roboczego i jego środowiskiem wykonawczym. Wymaga aktualnych możliwości hosta i uprawnień do zarządzania/zapisu; samo otwarcie panelu nie zapewnia niczego.",
        steps: [
          "Otwórz Narzędzia obszaru roboczego > Środowisko programistyczne dla odpowiedniego komputera, projektu i obszaru roboczego. Dodaj ujawnia istniejący edytor przepisów.",
          "Edytuj i zatwierdź aktualny przepis JSON, zapisz go przez jego właściciela i poproś o sprawdzenie polecenia. Edycja unieważnia starą recenzję; nieprawidłowy JSON nie może przesłać wcześniejszego ważnego przepisu.",
          "Przeczytaj dokładnie sprawdzone polecenie i użyj polecenia Uruchom sprawdzone tylko wtedy, gdy zamierzony jest jego efekt. Sama recenzja nic nie daje.",
          "Użyj jawnych akcji obszaru roboczego Połącz lub Otwórz środowisko po potwierdzeniu wyniku środowiska wykonawczego. Zapisane Amble połączenia i SSH uwierzytelnienie/przegląd klucza hosta zachowują swoich obecnych właścicieli.",
        ],
        recovery:
          "W przypadku utraconej odpowiedzi Odśwież i sprawdź środowisko wykonawcze. Ponów próbę dostarczenia sprawdzonego polecenia, jeśli jest oferowana, ponownie wykorzystuje pierwotną tożsamość przeglądu/operacji; Destroy zachowuje swoje destrukcyjne potwierdzenie. Nie uruchamiaj zamiennika Utwórz automatycznie.",
      },
      cleanup: {
        title: "Przejrzyj czyszczenie obszaru roboczego",
        text: "Workspace Cleanup skanuje i przegląda kandydatów za pośrednictwem istniejącego właściciela hosta. Lista kandydatów nie stanowi pozwolenia na archiwizację lub usunięcie aktywnej pracy.",
        steps: [
          "Otwórz Narzędzia obszaru roboczego > Oczyszczanie obszaru roboczego dla zamierzonego projektu. Sprawdź aktualne powody komputera, projektu i ochrony.",
          "Uruchom oferowany skan, sprawdź dane kandydata i wybierz tylko te prace, które zamierzasz wyczyścić.",
          "Przejrzyj dokładnie proponowane efekty i uzupełnij istniejące potwierdzenie archiwum. Zachowaj aktywną pracę, wersje robocze i chronione zasoby u ich obecnych właścicieli.",
        ],
        recovery:
          "Jeśli zakres, dostęp lub stan kandydata ulegną zmianie, odśwież i przejrzyj ponownie. Oczyszczanie ma akcję Otwórz, a nie formularz Dodaj i nie jest procesem automatycznego scalania ani usuwania gałęzi.",
      },
      overview: {
        title: "Jak działa Amble.",
        text: "Amble łączy prace projektowe, rozmowy AI i aplikacje na żywo. Komputer obsługuje pliki i procesy; podłączone urządzenie pokazuje pracę, na którą pozwolił Ci jego właściciel.",
        steps: [
          "Zacznij w Projektach. Wybierz komputer, a następnie projekt lub udostępnioną aplikację. Przed otwarciem lub zmianą pracy sprawdź nazwę komputera.",
          "Otwórz obszar roboczy, aby zachować konwersację i powiązane z nią widoki razem. Na komputerze aplikacja i rozmowa mogą pojawiać się obok siebie; kompaktowe układy umożliwiają przełączanie między nimi.",
          "Poproś agenta o zmianę, skorzystaj z terminala lub rozpocznij podgląd aplikacji. Są to osobne akcje: otwarcie projektu lub przeczytanie Pomocy nie uruchamia agenta ani aplikacji.",
          "Przejrzyj wynik przed udostępnieniem zaproszenia lub opublikowaniem informacji. Sam działający proces nie gwarantuje, że aplikacja działa.",
        ],
        recovery:
          "Nowy w Amble? Otwórz opcjonalny przewodnik poniżej. Możesz go zamknąć i wrócić do swojej pracy; jawne opcje konfiguracji są obsługiwane przez istniejące ustawienia.",
      },
      navigation: {
        title: "Znajdź swoją drogę Amble",
        text: "Projekty to miejsce, w którym można znaleźć projekty i udostępnione aplikacje. Aktywność pomaga wrócić do pracy wymagającej uwagi. Ustawienia odróżniają to urządzenie od wybranego komputera.",
        steps: [
          "Aby znaleźć pracę, użyj wyszukiwarki projektów i filtrów komputera lub projektu. Jeśli brakuje zapisanego elementu, przed utworzeniem kolejnego projektu sprawdź filtry i widok prac archiwalnych.",
          "Otwórz rozmowę, aplikację lub kartę pomocniczą w obszarze roboczym. W Uproszczonych otwórz Narzędzia programistyczne, aby uzyskać zaawansowane sterowanie obszarem roboczym; Opcja Pełna powoduje, że więcej elementów sterujących jest widocznych.",
          "Na telefonie użyj menu głównego, aby powrócić do projektów i akcji Pliki lub narzędzia w obszarze roboczym w celu obsługi widoków. Podgląd aplikacji ma swój własny powrót do Agenta.",
          "Użyj ? menu pomocy, informacji o wersji, diagnostyki i raportowania problemów. Skróty klawiaturowe pojawiają się na urządzeniach, które je obsługują.",
        ],
        recovery:
          "Przełączenie widoku nie oznacza zatrzymania jego pracy. Użyj własnej akcji zatrzymującej aplikacji, agenta lub terminala, gdy masz zamiar ją zakończyć.",
      },
      interface: {
        title: "Wybierz opcję Uproszczony lub Pełny",
        text: "Ustawienia > Wygląd > Interfejs zmienia ilość szczegółów obszaru roboczego pokazywanych na tym urządzeniu. Nie zapewnia dostępu programistycznego ani nie zmienia uprawnień podłączonego komputera.",
        steps: [
          "Wybierz opcję Uproszczony, aby przejść od projektów poprzez konwersację, podgląd i udostępnianie, korzystając z narzędzi programistycznych dostępnych po ujawnieniu.",
          "Wybierz opcję Pełny, aby uzyskać gęstszy obszar roboczy i widoczne narzędzia pomocnicze. Both prezentacje korzystają z tych samych miejsc docelowych publikacji obsługiwanych przez hosta.",
          "Użyj opcji Wygląd i układ, aby dostosować interfejs, szerokość zawartości i preferencje panelu. Zapisane wybory należą do istniejących elementów sterujących ustawieniami.",
        ],
        recovery:
          "Brakujące działanie może wymagać podłączonego komputera, odpowiednich możliwości lub pozwolenia. Zmiana interfejsu nie może spełnić tych wymagań.",
      },
      account: {
        title: "Czy potrzebuję konta Amble?",
        text: "Praca lokalna i istniejące bezpośrednie połączenia z komputerem mogą być używane bez konta Amble. Konto Amble i konto dostawcy AI służą różnym celom.",
        steps: [
          "W przypadku nowej instalacji skorzystaj z dostępnych opcji logowania lub wybierz Kontynuuj bez konta. Możesz wrócić do ustawień konta później.",
          "Zarządzaj swoim kontem Amble w Ustawieniach > Konto. Po zalogowaniu się przez e-mail wybierz komputery, które chcesz sparować i użyj opcji Sparuj i kontynuuj lub Kontynuuj bez nowego parowania.",
          "Skonfiguruj login lub klucz dostawcy kodowania w ustawieniach AI i agentów wybranego komputera. Zalogowanie się do Amble nie powoduje zalogowania się do każdego dostawcy AI.",
        ],
        recovery:
          "Usługi oparte na koncie mogą mieć własne wymagania dotyczące logowania i planu. Jeśli usługa konta jest niedostępna, skorzystaj z obsługiwanej pracy lokalnej i odzyskiwania pokazanego przez tę usługę.",
      },
      walkthrough: {
        title: "Otwórz lub opuść opcjonalny przewodnik",
        text: "Przewodnik jest opcjonalnym wprowadzeniem i przewodnikiem po konfiguracji. Jest ona dostępna w Pomocy oraz w Ustawieniach > Wsparcie > Informacje > Otwórz przewodnik.",
        steps: [
          "Jeśli potrzebujesz wskazówek, wybierz opcjonalny przewodnik poniżej. Pierwsza sesja Projektów może również obejmować opcję Potrzebujesz instrukcji?. Wyświetlenie tej oferty nie powoduje otwarcia przewodnika.",
          "Czytaj lekcje we własnym tempie. Połączenie, uprawnienia, nazewnictwo komputerów i konfiguracja agenta wykorzystują istniejące elementy sterujące, jeśli ma to zastosowanie.",
          "Wybierz opcję Przejdź do wideo, aby dotrzeć do ostatniej lekcji, jeśli jest dostępna. Odtwarzanie wideo jest jawne, a pisemne instrukcje pozostają dostępne.",
          "Wybierz opcję Zamknij przewodnik, aby wyjść, lub Otwórz Amble na końcu, aby powrócić do normalnych projektów lub uruchomienia wybranej pracy.",
        ],
        recovery:
          "Jeśli nie można załadować przewodnika, użyj akcji Ponów próbę lub Zamknij przewodnik. Zamknięcie nie cofa wyraźnie zapisanych opcji konfiguracji.",
      },
      connect: {
        title: "Podłącz komputer",
        text: "Podłącz komputer będący właścicielem projektu lub aplikacji, której chcesz użyć. Zapisany wpis komputera jest niezależny od aktualnie działającego połączenia.",
        steps: [
          "W Projektach wybierz Połącz lub Dodaj komputer. Wybierz jedną z metod połączenia dostępnych na tym urządzeniu.",
          "Postępuj zgodnie z parowaniem, adresem lub przebiegiem zaproszeń tej metody. Przed przyjęciem prośby o parowanie lub żądanie dostępu potwierdź zamiar komputera.",
          "Po połączeniu wybierz dozwolony projekt lub udostępnioną aplikację. Samo parowanie nie zapewnia edycji projektu, terminali ani kontroli na całym pulpicie.",
        ],
        recovery:
          "Jeśli komputer jest offline, otwórz tam Amble i sprawdź jego ustawienia połączenia i sieć. Zachowaj zapisane połączenie podczas sprawdzania; tymczasowe rozłączenie nie wymaga jego usunięcia.",
      },
      "connection-methods": {
        title: "Wybierz metodę połączenia",
        text: "Przepływ Connect oferuje metody obsługiwane przez Twoje urządzenie i wybrany komputer. Dostępność może się różnić w zależności od komputera, telefonu i przeglądarki.",
        steps: [
          "W przypadku pobliskiego komputera skorzystaj z oferowanego wykrywania sieci lokalnej lub bezpośredniego przepływu adresów. Trzymaj oba urządzenia w sieci, która umożliwia im wzajemny kontakt.",
          "Aby otrzymać zaproszenie, otwórz dostarczony link lub zeskanuj jego kod QR i wypełnij wyświetlane potwierdzenie. Zaproszenia zapewniają dostęp wyłącznie opisany przez ich właściciela.",
          "W przypadku komputera z kontem zaloguj się na wybrane konto i wybierz komputery do sparowania. W przypadku niepowodzenia parowania można ponowić próbę.",
          "Użyj zaawansowanego gniazda, rury lub opcji SSH tylko wtedy, gdy bieżące urządzenie to oferuje i masz właściwe miejsce docelowe. Są to metody połączenia, a nie przyznanie uprawnień.",
        ],
        recovery:
          "Nieobsługiwana metoda wykrywania różni się od wyszukiwania, w wyniku którego nie znaleziono żadnych komputerów. Postępuj zgodnie z wyświetlanymi ograniczeniami i wybierz inną obsługiwaną metodę.",
      },
      reconnect: {
        title: "Podłącz ponownie komputer offline",
        text: "Komputer offline nie może dostarczać świeżych danych projektu, filmów z aplikacji ani odpowiedzi agentów. Zapisane wpisy mogą nadal zawierać ostatnie znane informacje.",
        steps: [
          "Sprawdź nazwę komputera i stan połączenia w Projekty lub w Ustawieniach > Połączenia wybranego komputera.",
          "Upewnij się, że Amble działa na komputerze, jest obudzony i oba końce mają dostęp do sieci. Połącz się ponownie, korzystając z dostępnej akcji zapisanego połączenia.",
          "Jeśli zmieniła się sieć, adres lub ścieżka przekaźnika, przejrzyj zapisane szczegóły połączenia. Przed utworzeniem kolejnego parowania skorzystaj z podpowiedzi dotyczących ponownej próby błędu lub wskazówek dotyczących połączenia.",
          "Po ponownym połączeniu odśwież odpowiedni widok i potwierdź jego status. Odzyskane połączenie samo w sobie nie stanowi dowodu na ponowne uruchomienie zatrzymanego podglądu lub nieudanego zadania.",
        ],
        recovery:
          "Jeśli dostęp został cofnięty, ponowne połączenie nie może go przywrócić. Poproś właściciela komputera lub aplikacji o nowy, odpowiedni dostęp.",
      },
      viewer: {
        title: "Co może zrobić przeglądarka działająca tylko w aplikacji?",
        text: "Dostęp tylko do aplikacji umożliwia korzystanie z aplikacji udostępnionych bezpośrednio. Nie zapewnia plików źródłowych, agentów, terminali, ustawień hosta ani dostępu do całego pulpitu.",
        steps: [
          "Otwórz udostępnioną aplikację w Projektach lub wykorzystaj zaproszenie właściciela do aplikacji Udostępnij.",
          "Użyj dostępnych w aplikacji elementów sterujących wprowadzaniem i nawigacją. Dostęp tylko do aplikacji nie obejmuje plików źródłowych, agentów, terminali, ustawień hosta ani dostępu do całego pulpitu.",
          "Jeśli chcesz edytować projekt lub skorzystać z czatu agenta, poproś właściciela komputera o dostęp programistyczny do tego projektu.",
        ],
        recovery:
          "Jeśli aplikacja zniknie lub dostęp zostanie odrzucony, poproś jej właściciela o sprawdzenie udostępniania i podglądu dostępności. Zmiany interfejsu i inne parowanie nie poszerzają zakresu uprawnień dotyczących tylko aplikacji.",
      },
      access: {
        title: "Zrozumienie dostępu właściciela, programisty i aplikacji",
        text: "Podłączenie, parowanie i autoryzacja są oddzielne. Do komputera należą decyzje dotyczące dostępu, w tym dotyczące projektów i udostępnionych aplikacji, z których może korzystać urządzenie.",
        steps: [
          "Sprawdź, czy masz połączenie z zamierzonym komputerem i korzystasz z zamierzonego projektu lub udostępnionej aplikacji.",
          "W przypadku prac programistycznych poproś właściciela o przyznanie wymaganego dostępu do jawnego projektu. Dozwolony projekt nie autoryzuje każdego folderu na komputerze.",
          "Zarządzaj zaproszeniami i dostępem do urządzeń w ramach istniejących ustawień udostępniania i zaufanych urządzeń. Potwierdź zakres przed utworzeniem lub zaakceptowaniem zaproszenia.",
          "Podczas usuwania dostępu użyj akcji unieważnienia właściciela dotacji. Odwołanie kończy dotknięte sesje; różni się to od zwykłego zamykania widoku na urządzeniu.",
        ],
        recovery:
          "W przypadku odmowy działania poproś właściciela o sprawdzenie wymaganego dotacji. Nigdy nie wklejaj tokenów ani szczegółów prywatnych zaproszeń do publikacji publicznych.",
      },
      project: {
        title: "Wybierz lub dodaj projekt",
        text: "Projekt identyfikuje źródło i aplikację na konkretnym komputerze. Obszar roboczy to miejsce do pracy w ramach projektu.",
        steps: [
          "W Projektach wybierz komputer i projekt, z którego możesz korzystać. Przed edycją sprawdź obydwie nazwy.",
          "Wybierz opcję Dodaj projekt, aby skorzystać z metod folderu, klonowania lub importu oferowanych przez ten komputer. Wybierz zamierzone miejsce docelowe i wykonaj weryfikację przed potwierdzeniem.",
          "Otwórz projekt i wybierz istniejący obszar roboczy lub rozpocznij nowy. Istniejące projekty, foldery i obszary robocze to osobne wybory.",
        ],
        recovery:
          "W przypadku brakującego projektu sprawdź filtry komputera i projektów, pracę zarchiwizowaną i stan połączenia. W przypadku braku uprawnień poproś właściciela komputera, zamiast przenosić pliki poza zatwierdzony projekt.",
      },
      workspace: {
        title: "Korzystaj z rozmów i wspierających widoków obszaru roboczego",
        text: "Obszar roboczy łączy konwersację i widoki pomocnicze. Projekt, komputer i drzewo robocze określają, na które pliki i procesy mają wpływ dane działania.",
        steps: [
          "Otwórz obszar roboczy w Projektach. Zanim poprosisz o zmiany, sprawdź kontekst komputera, projektu i gałęzi lub drzewa roboczego.",
          "Użyj istniejącej karty lub menu narzędzi obszaru roboczego, aby otworzyć Pliki, Zmiany, terminal, podgląd lub dostępny panel wtyczek.",
          "Na szerokim ekranie ustaw widoki wspierające obok rozmowy. Na kompaktowych ekranach przełączaj widoki i korzystaj z opcji powrotu, aby wrócić.",
          "Przed zamknięciem lub zatrzymaniem czegokolwiek odróżnij panel konwersacji od działającego agenta i kartę terminala od jego procesu. Postępuj zgodnie z wyświetlanym potwierdzeniem, gdy praca jest aktywna.",
        ],
        recovery:
          "Jeśli widok należy do innego komputera lub obszaru roboczego, przed kontynuowaniem wróć do zamierzonego obszaru roboczego. Nie interpretuj widocznego starego widoku jako świeżo załadowanych danych.",
      },
      "workspace-start": {
        title: "Zacznij od czatu, podglądu lub terminala",
        text: "Ekran Nowy oddziela wybór trybu początkowego od jego uruchomienia. Wybranie trybu lub profilu terminala nie powoduje wysłania wiadomości ani rozpoczęcia procesu.",
        steps: [
          "Wybierz żądany komputer i projekt na ekranie Nowy, a następnie otwórz selektor startowy.",
          "Wybierz Czat, aby użyć kompozytora, Podgląd, aby użyć akcji rozpoczęcia podglądu, lub wpis Terminal, aby użyć domyślnego terminala lub skonfigurowanego profilu CLI.",
          "Aby zmienić profil terminala, wybierz opcję Zarządzaj profilami u dołu sekcji Terminal. Profile należą do wybranego komputera.",
          "Przejrzyj wybrany cel i użyj jawnej akcji podstawowej trybu. Błędy konfiguracji i uprawnień pozostają po stronie istniejącego właściciela tej akcji.",
        ],
        recovery:
          "Jeśli tryb jest niedostępny, sprawdź możliwości wybranego hosta i wymaganą konfigurację. Zachowaj niedokończoną wersję roboczą kompozytora podczas rozwiązywania konfiguracji.",
      },
      archive: {
        title: "Zamknij lub zarchiwizuj pracę",
        text: "Zamknięcie panelu, archiwizacja pracy i usunięcie plików projektu daje różne skutki. Użyj akcji odpowiadającej temu, co zamierzasz zatrzymać lub usunąć.",
        steps: [
          "Użyj opcji Zamknij, aby usunąć otwarte okienko konwersacji, jeśli chcesz zmienić układ. Bieżąca praca agenta i jej wersje robocze zachowują swojego dotychczasowego właściciela.",
          "Użyj Archiwum z obszaru roboczego lub zarządzanego menu podrzędnego, aby przenieść je z aktywnej listy. Przed zaakceptowaniem postępuj zgodnie z każdym potwierdzeniem działającego agenta.",
          "Otwórz zarchiwizowane prace w Projektach, aby znaleźć zachowane prace. Sprawdź właściwy komputer i filtry, jeśli nie są od razu widoczne.",
        ],
        recovery:
          "Przeczytaj uważnie destrukcyjne potwierdzenia. Archiwizacja nie jest połączeniem Git, kopią zapasową systemu plików ani pozwoleniem na usunięcie gałęzi lub katalogu projektu.",
      },
      chat: {
        title: "Poproś agenta o zmianę",
        text: "Wybrany komputer uruchamia agenta kodującego i dostarcza dostępnych dostawców i modele. Podpowiedź może udostępniać wybrane treści projektu temu dostawcy.",
        steps: [
          "Otwórz rozmowę dotyczącą zamierzonego projektu. Opisz oczekiwany wynik, odpowiedni kontekst i wszelkie ograniczenia.",
          "Wybierz dostępnego agenta, model i tryb zadania. Skonfiguruj brakujących dostawców w ustawieniach wybranego komputera > AI i agenci.",
          "Przejrzyj załączniki i kontekst projektu, a następnie wyślij bezpośrednio. Odpowiadaj na wszelkie prośby o pozwolenie lub zatwierdzenie za pomocą wyświetlanych elementów sterujących.",
          "Przeczytaj ostateczną odpowiedź, sprawdź zmienione pliki i wypróbuj zachowanie aplikacji, której dotyczy problem. Ukończona tura agenta nie jest zdaniem egzaminu ani publikacją.",
        ],
        recovery:
          "W przypadku nieudanego żądania zachowaj szczegóły konwersacji i diagnostyki. Przed ponowną próbą sprawdź gotowość dostawcy, dostępność modelu, połączenie i limit.",
      },
      ai: {
        title: "Wybierz oprogramowanie AI i modeluj połączenia",
        text: "Oprogramowanie kodujące, połączenia modeli i routing to powiązane, ale odrębne ustawienia. Zainstalowany agent nadal potrzebuje użytecznego połączenia modelowego.",
        steps: [
          "Otwórz ustawienia wybranego komputera > AI i agenci. Użyj oprogramowania agenta, aby sprawdzić obsługiwane narzędzia i profile.",
          "Użyj Połączeń dla kont dostawców lub kluczy. Postępuj zgodnie z procedurą logowania lub konfiguracją klucza dostawcy; trzymaj dane uwierzytelniające z dala od czatu, zrzutów ekranu i raportów publicznych.",
          "Wróć do kompozytora i wybierz dostępnego agenta i modela. Użyj opcji Użycie, aby sprawdzić raporty faktycznie dostarczane przez dostawcę.",
        ],
        recovery:
          "Lista katalogowa lub zapisane dane uwierzytelniające nie dowodzą, że wnioskowanie jest gotowe. Postępuj zgodnie ze zgłoszonym błędem uwierzytelniania, instalacji, możliwości lub usługi.",
      },
      models: {
        title: "Znajdź modele i ustawienia routingu",
        text: "Kompozytor pokazuje modele udostępnione przez wybrany komputer i dostawcę. Zaawansowane elementy sterujące routingiem należą do istniejących ustawień AI i agentów.",
        steps: [
          "Otwórz selektor modeli i przeszukaj dostępną listę. Przed wysłaniem sprawdź wybranego dostawcę, model i wszelkie obsługiwane opcje uzasadnienia lub trybu.",
          "W przypadku brakującego modelu sprawdź połączenie jego dostawcy i włączony wybór modelu. Nazwa pojawiająca się w katalogu nie gwarantuje dostępu do Twojego konta.",
          "W całości użyj Routingu dla dostawców i kluczy, modeli i tras, aktywności i ustawień. Zachowaj wyraźne wybory podczas włączania dodatkowych modeli.",
        ],
        recovery:
          "Jeśli trasa lub model zawiedzie, użyj rzeczywistych kontroli błędów i konfiguracji. Nie próbuj ponownie, dodając zduplikowane zapisane klucze lub publikując zapisane poświadczenia.",
      },
      permissions: {
        title: "Odpowiadaj na zatwierdzenia i uprawnienia agentów",
        text: "Agent może poprosić o zgodę przed działaniem chronionym. Odczytanie żądania, zmiana prezentacji lub sparowanie urządzenia nie powoduje zatwierdzenia tej akcji.",
        steps: [
          "Przeczytaj żądane działanie, projekt i zakres komputera. Sprawdź wszelkie polecenia lub pliki, których to dotyczy, dostarczone przez powierzchnię zatwierdzania.",
          "Zatwierdź tylko wtedy, gdy opisana operacja jest zgodna z Twoimi intencjami, lub odrzuć ją i wyjaśnij potrzebną zmianę w rozmowie.",
          "Użyj istniejącego właściciela ustawień, aby uzyskać trwałe zmiany uprawnień. Jednorazowa zgoda i zapisana polisa mogą mieć różny zakres.",
        ],
        recovery:
          "Jeśli uprawnienia nie są dostępne dla Twojego urządzenia, zapytaj właściciela komputera. Ukryta kontrola lub działający agent nie stanowią dowodu autoryzacji.",
      },
      "task-modes": {
        title: "Wybierz tryb zadania",
        text: "Tryby zadań zmieniają sposób, w jaki Amble organizuje żądania agenta. Dostępność modelu, zatwierdzenia, skonfigurowane limity i uprawnienia hosta nadal obowiązują.",
        steps: [
          "Otwórz menu trybu zadań obok kompozytora i wybierz tryb obsługiwany przez bieżący komputer i agenta.",
          "Użyj opcji Wielozadaniowość, jeśli chcesz delegować przydatne podzadania podagentom. Próbuje delegować także w przypadku późniejszych żądań, honoruje jawną liczbę pracowników i ponownie wykorzystuje istniejące przydziały do ​​dalszych działań.",
          "Jeśli delegowanie jest zablokowane, sprawdź zgłoszone narzędzie, uprawnienia lub limit wydajności oraz potwierdzoną liczbę pracowników. Żądani pracownicy i uruchomieni pracownicy różnią się.",
          "Menedżer jest częścią aplikacji i ma własną stronę oraz rozmowy. Nie przyznaje uprawnień do wykonywania ani dostawcy.",
        ],
        recovery:
          "Zapisane wybory i istniejące rozmowy zostaną zachowane. Gospodarz nadal decyduje o możliwościach, pozwoleniach i zatwierdzeniu.",
      },
      subagents: {
        title: "Śledź pracę subagenta",
        text: "Podagenci pokazują dzieci utworzone w ramach bieżącego czatu, w tym dzieci korzystające z różnych komputerów. Nie jest to katalog każdego agenta na każdym komputerze.",
        steps: [
          "Otwórz Subagentów w bieżącej rozmowie i wybierz dziecko, aby przeczytać jego pracę. Na tej liście pominięto komputery offline.",
          "Użyj konwersacji nadrzędnej, aby wysłać dalsze prace za pośrednictwem istniejącego właściciela zadania, zamiast tworzyć niepowiązany zduplikowany projekt.",
          "Wybierz opcję Zamknij dla otwartego okienka konwersacji dziecka, jeśli chcesz tylko zmienić układ. Wybierz opcję Archiwizuj dla zarządzanego elementu podrzędnego, jeśli zamierzasz go zarchiwizować, i postępuj zgodnie z potwierdzeniem bieżącej pracy.",
        ],
        recovery:
          "W przypadku komputera offline użyj zapisanych ustawień połączenia i odzyskiwania. Zamknięcie okienka konwersacji podrzędnej nie anuluje bieżącej pracy dziecka.",
      },
      usage: {
        title: "Poznaj użycie i limity",
        text: "Raporty użytkowania zależą od podłączonego dostawcy i usługi konta. Brakujące raporty, salda i liczba pozostałych żądań opisują różne rzeczy.",
        steps: [
          "Otwórz opcję Użycie na pasku bocznym lub w ustawieniach AI i agentów wybranego komputera. Sprawdź jakie konto, dostawcę i okres raportowania opisuje wyświetlona wartość.",
          "Porównaj plan lub dodatek pokazany w Ustawieniach z raportem użycia dla tego samego konta i okresu, zanim zmienisz dostawców lub modele.",
          "W przypadku błędu przydziału lub uwierzytelnienia wykonaj czynności odzyskiwania istniejącego konta lub dostawcy. Nieudany wniosek może mieć inny wynik przyjęcia niż wypełniony.",
        ],
        recovery:
          "W przypadku niedostępnych raportów podłącz się ponownie lub skorzystaj z kontroli konta obsługiwanej przez dostawcę. Nigdy nie wnioskuj o pozostałym limicie na podstawie starej rozmowy lub nieskonfigurowanej usługi.",
      },
      preview: {
        title: "Uruchom i korzystaj z podglądu aplikacji",
        text: "Podgląd uruchamia skonfigurowaną aplikację projektu na komputerze i umożliwia interakcję z nią autoryzowanemu urządzeniu. Cykle życia agenta i aplikacji są niezależne.",
        steps: [
          "Otwórz zamierzony projekt lub obszar roboczy, wybierz akcję aplikacji lub podglądu i użyj opcji Rozpocznij podgląd, jeśli jest dostępna.",
          "Postępuj zgodnie z brakującymi wskazówkami dotyczącymi konfiguracji, aby przejrzeć polecenia uruchamiania aplikacji i cel. Rozpoczęcie procesu nie gwarantuje, że aplikacja będzie gotowa.",
          "Korzystaj z aplikacji, gdy podgląd informuje, że jest ona dostępna. Na komputerze, podgląd uruchamiania może umieścić aplikację i jej terminale startowe obok rozmowy.",
          "Zatrzymaj aplikację za pomocą elementów sterujących podglądem lub zatrzymaj agenta za pomocą elementów sterujących konwersacją, w zależności od tego, którą pracę zamierzasz zakończyć.",
        ],
        recovery:
          "W przypadku nieudanego uruchomienia sprawdź terminal startowy i wskazówki dotyczące ponownej próby lub konfiguracji dotyczące błędu. Widzowie korzystający tylko z aplikacji powinni poprosić właściciela o uruchomienie lub naprawę udostępnionej aplikacji.",
      },
      "preview-controls": {
        title: "Nawiguj po elementach sterujących aplikacji i podglądu",
        text: "Prezentacja podglądu, nawigacja w aplikacji i kontrola procesu mają osobne efekty. Zachowaj widoczność ścieżki powrotnej do obszaru roboczego podczas zmiany prezentacji.",
        steps: [
          "Użyj elementów sterujących aplikacji i agenta, aby poruszać się między aplikacją a konwersacją. Wybierz aplikacje mobilne z Projektów lub programu uruchamiającego.",
          "Otwórz zarządzanie podglądem za pomocą ikony klucza dla dostępnych działań bieżącej aplikacji. Używaj istniejących elementów sterujących uruchamianiem, zatrzymywaniem lub celem tylko wtedy, gdy zamierzone są te efekty.",
          "Jeśli w przeglądarce dostępne są elementy sterujące Wstecz i Dalej, włącz je w opcjach podglądu. Wyświetlenie elementów sterujących nawigacją nie wymaga ponownego uruchomienia aplikacji.",
          "W przypadku podglądów aplikacji natywnych skorzystaj z dostępnych narzędzi Workspace, zrzutów ekranu i kontroli aktywności. Dostęp tylko do aplikacji zachowuje ograniczone możliwości kontroli.",
        ],
        recovery:
          "Jeśli dane wejściowe lub treść przestaną się aktualizować, przed ponownym załadowaniem sprawdź połączenie podglądu i stan dostępu. Unikaj odrzucania niezapisanych danych wejściowych w aplikacji podczas sprawdzania.",
      },
      sharing: {
        title: "Udostępnij zaproszenie do aplikacji",
        text: "Udostępnij aplikację zapewnia dostęp tylko do rozwiązanej aplikacji. Różni się to od publikowania wydania lub udostępniania strony internetowej Amble.",
        steps: [
          "Wybierz opcję Udostępnij aplikację w projekcie. Przed utworzeniem zaproszenia sprawdź komputer, aplikację i zakres dotyczący tylko aplikacji.",
          "Utwórz zaproszenie bezpośrednio, a następnie wyślij jego link lub kod QR. Odbiorca ma pięć minut na jego wykorzystanie; to okno nie jest czasem życia przyznanego dostępu.",
          "Zapewnij dostępność hosta i aplikacji odbiorcy. Przejrzyj udostępnione urządzenia i w razie potrzeby usuń dostęp za pomocą istniejących opcji udostępniania.",
        ],
        recovery:
          "W przypadku niedostępnej akcji aplikacji Udostępnij sprawdź gotowość podglądu, połączenie z komputerem i uprawnienia do udostępniania. W przypadku wygasłego zaproszenia utwórz jawnie nowe.",
      },
      publish: {
        title: "Opublikuj aplikację lub utwórz kompilację lokalną",
        text: "Publikowanie przygotowuje wersję dla obsługiwanego miejsca docelowego. Link do podglądu, zaproszenie do udostępnionej aplikacji i opublikowana wersja sklepu lub strony internetowej to różne wyniki.",
        steps: [
          "Otwórz pasek boczny Eksploratora z nagłówka obszaru roboczego i wybierz kartę Publikuj. Uproszczona i pełna oferta tych samych miejsc docelowych obsługiwanych przez hosta.",
          "Sprawdź projekt, komputer, wybrane źródło i miejsce docelowe. Użyj opcji Lokalny, aby uzyskać dostęp do lokalnego przepływu pracy kompilacji lub wybierz obsługiwany sklep, komputer stacjonarny, stronę internetową lub niestandardowe miejsce docelowe, które zamierzasz.",
          "Uzupełnij brakującą konfigurację miejsca docelowego, przejrzyj efekt wydania i potwierdź jawną akcję publikowania lub budowania. Zapisane wersje robocze i konfiguracja docelowa pozostają w tym przepływie pracy.",
          "Po zakończeniu sprawdź powstały artefakt lub miejsce docelowe. Polecenie kończące lub zwracające URL samo w sobie nie sprawdza dostępności publicznej.",
        ],
        recovery:
          "Jeśli wynik jest nieznany, przed ponowną próbą sprawdź istniejący stan wydania i odzyskiwanie. Zachowaj potwierdzenia i wymagania dotyczące zezwoleń na publikację.",
      },
      "remote-desktop": {
        title: "Przeglądaj lub kontroluj zdalny pulpit",
        text: "Pulpit zdalny jest niezależny od podglądu aplikacji. Wykorzystuje istniejący dostęp komputera i uprawnienia systemu operacyjnego; udostępnianie tylko aplikacji nie autoryzuje pulpitu.",
        steps: [
          "Otwórz wpis pulpitu zdalnego wybranego komputera, jeśli jest dostępny, wybierz żądany ekran i postępuj zgodnie ze wskazówkami dotyczącymi dostępu i uprawnień.",
          "Widz przejmuje kontrolę, gdy komputer na to pozwala. Wybierz Tylko wyświetlaj, aby oglądać bez wysyłania danych. Sterowanie, jakość, dźwięk i wybór ekranu zachowują odrębne elementy sterujące.",
          "Użyj opcji Pełny ekran, aby uzyskać większy widok. Na telefonie przesuń palcem do wewnątrz od dowolnej krawędzi, aby przywrócić ukryte elementy sterujące; w przeglądarce użyj wyjścia pełnoekranowego lub skonfigurowanego skrótu.",
          "Po zakończeniu użyj opcji Rozłącz. Przejrzyj skróty klawiaturowe pod kątem bieżących powiązań przy zamykaniu/pełnym ekranie, zamiast zakładać stałą kombinację klawiszy.",
        ],
        recovery:
          "W przypadku odmowy lub pustego przechwytywania sprawdź uprawnienia hosta do przechwytywania/wprowadzania danych oraz stan sesji. Kontrola na całym pulpicie nie rozszerza uprawnień innych projektów ani agentów.",
      },
      "remote-allowance": {
        title: "Poznaj ograniczenia zdalnego widzenia",
        text: "Zdalny podgląd może zależeć od konta, ruchu i ograniczeń czasowych. Zapoznaj się z limitem i odzyskiwaniem zgłoszonym przez podłączony host i usługę.",
        steps: [
          "Sprawdź, czy sesja korzysta ze ścieżki lokalnej/IPC, bezpośredniej sieci LAN czy ścieżki zdalnej. Obecna bezpłatna polityka rezerwuje nieograniczony czas na przeglądanie lokalne/IPC i bezpośrednio w sieci LAN.",
          "Jeśli aktywny jest zaktualizowany dodatek zdalny, usługa Bezpłatna obejmuje 30 minut na konto w miesiącu UTC na zdalny podgląd aplikacji. Jednoczesne sesje wydłużają czas i host musi się zalogować. Zdalny pulpit oddalony od sieci lokalnej wymaga wersji Premium lub wyższej, podczas gdy pulpit lokalny i bezpośredni LAN pozostaje nieograniczony.",
          "Poziomy płatne usuwają limit czasu bezpłatnego, zachowując jednocześnie pozostałe limity. Sprawdź aktualny plan konta i dostępność usług w istniejących opcjach członkostwa.",
        ],
        recovery:
          "Wyczerpany limit oglądania kończy przeglądanie, a nie parowanie, wysyłanie wiadomości lub pracę agenta. Starszy host lub nieaktywowana usługa może zgłaszać inną dostępność; śledzić jego aktualny stan.",
      },
      files: {
        title: "Przeglądaj i edytuj pliki projektu",
        text: "Pliki i Eksplorator pokazują zawartość w autoryzowanym zakresie wybranego projektu. Przed edycją sprawdź obszar roboczy i drzewo robocze.",
        steps: [
          "Otwórz Pliki lub Eksplorator za pomocą narzędzi lub elementów sterujących w obszarze roboczym. Wybierz obsługiwany plik, aby go wyświetlić lub użyj dostępnego edytora.",
          "Zapisz poprzez istniejącą akcję edytora. Zachowaj niezapisane wersje robocze podczas przełączania widoków pomocniczych lub zmiany układu.",
          "Jeśli plik został zmieniony poza Twoim edytorem, porównaj wersje i celowo wybierz opcję Załaduj ponownie lub Zastąp. Nadpisanie może zastąpić zmianę zewnętrzną.",
        ],
        recovery:
          "W przypadku niedostępnego pliku sprawdź połączenie, autoryzację i wybrane źródło. Folder funkcji lub widoczna nazwa pliku nie stanowią pozwolenia na dostęp do ścieżek poza zatwierdzonym projektem.",
      },
      changes: {
        title: "Przejrzyj zmiany i konflikty",
        text: "Zmiany pokazuje zmiany robocze lub etapowe wybranego obszaru roboczego. Konflikt wymaga sprawdzenia dokładnych wersji przed jego rozwiązaniem.",
        steps: [
          "Otwórz Zmiany w Eksploratorze lub na powierzchni GitHub i wybierz odpowiedni plik oraz stronę roboczą/przygotowaną.",
          "Przeczytaj różnicę przed przygotowaniem, odrzuceniem lub zastosowaniem rozwiązania. Używaj akcji liniowych lub porcji tylko wtedy, gdy bieżący host je obsługuje i oferuje.",
          "W przypadku konfliktu sprawdź dostępne wersje w edytorze konfliktów i zapisz zamierzone rozwiązanie. Zachowaj istniejące potwierdzenia nadpisywania i niszczenia.",
        ],
        recovery:
          "Jeśli różnica jest nieaktualna, odśwież wybrany widok repozytorium i sprawdź jego źródło. Odświeżenie niekoniecznie jest pobierane z pilota Git.",
      },
      github: {
        title: "Użyj GitHub, gałęzi i drzew roboczych",
        text: "Powierzchnia GitHub prowadzi do edytowanych plików w bieżącym drzewie roboczym. Korzysta z istniejącego repozytorium, właścicieli uprawnień postojowych i hostów.",
        steps: [
          "Otwórz GitHub i sprawdź bieżący komputer, projekt, drzewo robocze i gałąź. Użyj opcji Zmiany dla plików roboczych/przestawionych, a następnie przygotuj pliki, które chcesz dołączyć.",
          "Przed użyciem akcji ręcznego zatwierdzenia przejrzyj komunikat zestawu etapowego i zatwierdzenia. Ten przepływ pracy zatwierdza indeks etapowy; inne wygenerowane akcje zatwierdzenia mogą mieć inny zakres.",
          "Użyj selektora drzewa roboczego dla zarejestrowanych obszarów roboczych w tym projekcie i bieżącej gałęzi do przełączania gałęzi chronionych. Przed przełączeniem ze zmianami postępuj zgodnie z monitami dotyczącymi przechowywania lub przywracania.",
          "Użyj Historii, Drzew roboczych i PR/MR dla odpowiednich widoków. Otwórz Git narzędzia do zaawansowanych operacji oddziałowych, skrytek, zdalnych i innych obsługiwanych operacji.",
        ],
        recovery:
          "Na starszym hoście bez natywnych narzędzi Git postępuj zgodnie ze wskazówkami dotyczącymi aktualizacji lub Otwórz zmiany w Eksploratorze. Nie usuwaj drzewa roboczego ani gałęzi jedynie w celu naprawienia problemu z wyświetlaniem.",
      },
      terminal: {
        title: "Otwórz terminal lub profil CLI.",
        text: "Terminal działa na wybranym komputerze w zatwierdzonym kontekście obszaru roboczego. Zamknięcie jej poglądu i zakończenie procesu to odrębne decyzje.",
        steps: [
          "Otwórz Terminal na ekranie Nowy lub w menu narzędzi/kart obszaru roboczego. Wybierz domyślny terminal lub skonfigurowany profil, a następnie użyj jawnej akcji uruchamiania.",
          "Zarządzaj profilami w ustawieniach wybranego komputera > Terminale. Przed uruchomieniem poleceń przejrzyj profil i cel.",
          "Sprawdź zarówno stan połączenia terminala, jak i stan procesu. Ponowne podłączenie widoku terminala nie oznacza, że ​​polecenie się powiodło.",
          "Po zakończeniu użyj istniejących elementów sterujących zatrzymaniem lub zamknięciem i postępuj zgodnie z potwierdzeniem aktywnego procesu.",
        ],
        recovery:
          "W przypadku błędów uruchamiania sprawdź rzeczywisty błąd terminala i konfigurację profilu. Wygląd terminala jest opcjonalnym rozszerzeniem; terminal i profile pozostają wbudowane.",
      },
      activity: {
        title: "Znajdź pracę wymagającą uwagi",
        text: "Grupy zadań realnie pracują według uwagi i postępu, np. Wymaga Twojego wkładu, Gotowe do przeglądu i Pracujące. Procesy aplikacji i uwaga agentów to różne sygnały.",
        steps: [
          "Otwórz działanie i sprawdź zakres komputera/projektu oraz filtry.",
          "Wybierz odpowiednią rozmowę, aby ją przeczytać lub odpowiedzieć. Samo otwarcie działania nie powoduje potwierdzenia wszystkich elementów.",
          "Przejrzyj wynik lub odpowiedz na faktyczną prośbę o zatwierdzenie/wprowadzenie danych w tej rozmowie. Stan działania nie gwarantuje prawidłowego działania aplikacji ani przejścia weryfikacji.",
        ],
        recovery:
          "Jeśli status wydaje się nieaktualny, sprawdź połączenie hosta i najnowsze dane rozmowy. Zachowaj uruchomioną pracę podczas diagnozowania brakującej aktualizacji.",
      },
      schedules: {
        title: "Utwórz harmonogram lub zarządzaj nim",
        text: "Harmonogramy uruchamiają skonfigurowane zadania dla projektu na komputerze. Zależą one od istniejących wymagań dotyczących hosta, dostawcy i uprawnień.",
        steps: [
          "Otwórz Harmonogramy i utwórz lub edytuj wpis. Jeśli potrzebny jest wybór komputera, wybierz opcję Host przed projektem, a następnie opisz zadanie.",
          "Przejrzyj powtórzenia, czas i strefę czasową. W przypadku niestandardowego crona zachowaj dokładne wyrażenie i zapisaną strefę czasową; zmiany czasu letniego mogą mieć wpływ na lokalne czasy wykonania.",
          "Wybierz dostępnego agenta, model i opcje zaawansowane, a następnie zapisz jawnie. Użyj istniejącej akcji Uruchom, Wstrzymaj, Edytuj lub Usuń dla zapisanego harmonogramu.",
        ],
        recovery:
          "W przypadku pominiętego lub nieudanego uruchomienia sprawdź stan harmonogramu, łączność z komputerem i gotowość dostawcy. Podczas rozwiązywania problemów nie wymyślaj rytmu zastępczego.",
      },
      notifications: {
        title: "Skonfiguruj powiadomienia na tym urządzeniu",
        text: "Preferencje powiadomień opisują, w jaki sposób urządzenie powinno Cię ostrzegać. O tym, czy może nadejść alert zewnętrzny, nadal decydują uprawnienia systemu operacyjnego i dostępność komputera.",
        steps: [
          "Otwórz Ustawienia > Powiadomienia na urządzeniu odbierającym i wybierz obsługiwany tryb powiadomień.",
          "Sprawdź uprawnienia systemu operacyjnego lub ograniczenia dostarczania niezależnie od wybranych preferencji. Aktywność może pozostać widoczna w Amble nawet wtedy, gdy alerty zewnętrzne są niedostępne.",
          "Użyj dostępnych elementów sterujących dźwiękiem i testem, aby sprawdzić obsługiwaną ścieżkę tego urządzenia. Sprawdź ponownie połączenie wybranego komputera, jeśli od tego zależy dostawa.",
        ],
        recovery:
          "Wybrany tryb lub pomyślny test lokalny nie dowodzą, że komputer offline może dostarczyć późniejszy alert. Postępuj zgodnie ze zgłoszonymi wskazówkami dotyczącymi uprawnień i połączeń.",
      },
      "settings-search": {
        title: "Znajdź ustawienie i sprawdź jego zakres",
        text: "Ustawienia oddzielają to urządzenie, Twoje konto, wybrany komputer i konfigurację projektu. Podobnie wyglądające nazwy mogą mieć wpływ na różne zakresy.",
        steps: [
          "Otwórz Ustawienia i wyszukaj potrzebną funkcję lub kontrolę. Wybierz wynik, aby wyświetlić jego rzeczywiste miejsce docelowe, w tym zwiniętą grupę zaawansowaną, jeśli ma to zastosowanie.",
          "Przed edycją sprawdź nazwę urządzenia lub komputera. Alias ​​lokalny na urządzeniu i nazwa obejmująca cały komputer to różne ustawienia.",
          "Użyj istniejącego zachowania Zapisz, Zastosuj lub natychmiastowego zapisu pokazanego przez tego właściciela. Nieprawidłowe dane wejściowe należy poprawić przed przesłaniem; przechowuj wersje robocze podczas otwierania ujawnień.",
        ],
        recovery:
          "W przypadku brakującego ustawienia sprawdź obsługę platformy, połączenie, dostęp i ujawnienie interfejsu. Dostępność usługi konta nie determinuje możliwości korzystania z lokalnych preferencji.",
      },
      plugins: {
        title: "Zarządzaj wtyczkami i rozszerzeniami",
        text: "Wtyczki wykonywalne i rozszerzenia dostępne wyłącznie w katalogu różnią się od siebie. Lista, podgląd lub ilustracja nie potwierdzają, że kod został zainstalowany i czy można go uruchomić na tej platformie.",
        steps: [
          "Otwórz ustawienia wtyczek lub rozszerzeń wybranego komputera dla funkcji, którymi chcesz zarządzać.",
          "Przed użyciem obsługiwanej akcji instalacji lub włączenia przejrzyj wymagania dotyczące źródła, zaufania, zgodności i platformy.",
          "Otwórz ustawienia zainstalowanej wtyczki poprzez jej istniejący wpis. Użyj elementów sterujących właściciela, aby ją wyłączyć lub usunąć, zachowując wszelkie zachowane preferencje opisane przez tę funkcję.",
        ],
        recovery:
          "Klienci sklepu natywnego mogą ograniczać pobrane rozszerzenia wykonywalne. Postępuj zgodnie z rzeczywistymi ograniczeniami platformy, zamiast traktować kartę katalogową jako ścieżkę instalacji.",
      },
      marketplace: {
        title: "Przeglądaj aplikacje i szablony z Marketplace",
        text: "Marketplace udostępnia metadane katalogu, podglądy oraz działania instalacyjne lub źródłowe obsługiwane przez obecną platformę. Podgląd jest niezależny od Twojego własnego projektu.",
        steps: [
          "Otwórz Marketplace i skorzystaj z opcji wyszukiwania i katalogu, aby znaleźć aplikację lub szablon. Przeczytaj informacje o źródle i platformie.",
          "Skorzystaj z dostępnego podglądu, aby sprawdzić przykład. Jeśli zamierzasz utworzyć własną kopię, skorzystaj z obsługiwanej akcji dodawania, pobierania lub źródła.",
          "Aby utworzyć projekt, wybierz zamierzony komputer i miejsce docelowe, a następnie przeprowadź istniejącą weryfikację. Następnie skonfiguruj i uruchom podgląd projektu za pośrednictwem jego normalnego właściciela.",
        ],
        recovery:
          "Jeśli nie można załadować danych katalogu lub obrazów, sprawdź łączność i zgłoszony stan. Widoczny wpis offline nie oznacza, że ​​aktualnie dostępny jest jego zdalny podgląd lub pobranie.",
      },
      "terminal-appearance": {
        title: "Dostosuj wygląd terminala",
        text: "Terminal Appearance to opcjonalne rozszerzenie czcionek, kolorów, podglądu i sprawdzonego importu Ghostty. Przestrzenie robocze terminala, profile i kontrola procesów pozostają wbudowane.",
        steps: [
          "Jeśli zainstalowane jest obsługiwane rozszerzenie, otwórz Ustawienia > wybrany komputer > Wtyczki > Wygląd terminala lub jego akcję w Centrum dowodzenia.",
          "Edytuj czcionki i kolory, sprawdź podgląd i zapisz za pomocą elementów sterujących rozszerzenia. W przypadku importu Ghostty wybierz plik i przejrzyj proponowane wartości przed zastosowaniem.",
          "Użyj opcji Resetuj celowo, jeśli chcesz wyczyścić nadpisania wyglądu. Usunięcie rozszerzenia powoduje zachowanie zapisanych zastąpień lokalnych na urządzeniu.",
        ],
        recovery:
          "Jeśli rozszerzenie jest nieobecne lub nie jest obsługiwane, zwykłe terminale nadal działają. W przypadku problemów z instalacją skorzystaj ze wskazówek dotyczących zaufania, zgodności i platformy wtyczek.",
      },
      website: {
        title: "Udostępnij Amble lub oceń aplikację",
        text: "Udostępnij Amble udostępnia publiczną Amble stronę internetową. Nie udostępnia Twojego projektu, plików ani zaproszenia do aplikacji.",
        steps: [
          "Otwórz Ustawienia > Wsparcie > Informacje i wybierz Udostępnij Amble.",
          "Wybierz Udostępnij link, aby otworzyć usługę udostępniania urządzenia, lub Skopiuj link do przygotowanej wiadomości i linku do strony internetowej. Otwarcie menu nie powoduje żadnej akcji.",
          "Na obsługiwanych urządzeniach Android lub iOS użyj Rate Amble, aby otworzyć wskazany sklep. Ocena pozostaje opcjonalna.",
        ],
        recovery:
          "Jeśli udostępnianie jest niedostępne, wybierz opcję Kopiuj link. Otwarcie arkusza akcji nie stanowi potwierdzenia dostawy; zamiast tego użyj aplikacji Udostępnij w projekcie, aby zaprosić kogoś do aplikacji.",
      },
      unavailable: {
        title:
          "Dlaczego aplikacja podglądu lub udostępniania jest niedostępna?",
        text: "Podgląd i udostępnianie zależą od połączenia komputera, gotowości aplikacji, obsługiwanych możliwości i odpowiedniego dostępu. Każde wymaganie ma swoje własne odzyskiwanie.",
        steps: [
          "Sprawdź, czy wybrany komputer jest podłączony i czy otwierasz zamierzoną aplikację lub projekt.",
          "Właściciele lub programiści mogą otworzyć podgląd konfiguracji i sprawdzić błędy uruchamiania lub brakujące polecenia aplikacji. Aby uzyskać dostęp tylko do aplikacji, poproś właściciela aplikacji o jej uruchomienie.",
          "W przypadku aplikacji Udostępnij sprawdź uprawnienia do udostępniania i rozwiązaną aplikację. Utworzenie nowego zaproszenia nie naprawia nieudanego uruchomienia aplikacji.",
        ],
        recovery:
          "Użyj konfiguracji konkretnego błędu lub spróbuj ponownie. W przypadku odmowy lub cofnięcia dostępu skontaktuj się z właścicielem; w przypadku komputera offline, najpierw podłącz go ponownie.",
      },
      "provider-recovery": {
        title: "Napraw niedostępnego agenta lub model",
        text: "Oprogramowanie agenta, uwierzytelnianie konta, dostępność modelu i łączność z hostem mogą niezależnie zawieść. Skorzystaj ze zgłoszonego niepowodzenia, aby wybrać kolejny krok.",
        steps: [
          "Zachowaj nieudaną rozmowę i przeczytaj jej błąd. Upewnij się, że odpowiedni komputer jest podłączony.",
          "W ustawieniach AI i agentów tego komputera sprawdź gotowość oprogramowania agenta i połączenie wybranego dostawcy. Ukończ oferowane logowanie lub odzyskiwanie klucza bezpośrednio.",
          "Sprawdź dostęp do modelu i limity użytkowania. Wybierz inny już dostępny model tylko wtedy, gdy odpowiada Twoim zamierzeniom, a następnie ponów jawne żądanie.",
        ],
        recovery:
          "Jeśli dostawca zgłosi przestój lub limit przydziału, wielokrotne identyczne próby mogą nie pomóc. Zapisz zredagowany błąd i czas pomocy technicznej; nigdy nie ujawniaj kluczy ani tokenów logowania.",
      },
      diagnostics: {
        title: "Bezpiecznie zbieraj dane diagnostyczne",
        text: "Diagnostyka opisuje bieżący stan aplikacji i połączenia na potrzeby rozwiązywania problemów. Otwarcie Pomocy nie uruchamia automatycznie diagnostyki.",
        steps: [
          "Wybierz opcję Diagnostyka poniżej lub z opcji ? menu. Ustawienia zachowują również swoje elementy diagnostyczne.",
          "Przeczytaj raport i jego wersję aplikacji/komputera oraz kontekst połączenia. Użyj jawnej kontrolki diagnostycznej Kopiuj, jeśli zamierzasz ją udostępnić.",
          "Przed opublikowaniem przejrzyj skopiowany tekst i zrzuty ekranu. Usuń ze swojego raportu treść projektu prywatnego, dane uwierzytelniające i szczegóły zaproszenia.",
        ],
        recovery:
          "Raport diagnostyczny jest dowodem, a nie automatyczną naprawą. Postępuj zgodnie z zawartymi w nim wskazówkami lub dołącz sprawdzony raport do jasnego opisu problemu.",
      },
      "issue-report": {
        title: "Zgłoś problem lub poproś o pomoc",
        text: "? akcja dotycząca problemu GitHub w menu otwiera miejsce docelowe zgłaszania problemów Amble. Sprawy publiczne nadają się do powtarzalnych problemów z produktami, a nie do tajemnic lub prywatnych plików projektów.",
        steps: [
          "Najpierw poszukaj odpowiedniego przewodnika i własnego odzyskiwania błędu. Zachowaj bieżącą pracę i zapisz, czego się spodziewałeś i co faktycznie się wydarzyło.",
          "Zbierz wersję aplikacji Amble, wersję komputera, którego dotyczy problem, urządzenie/platformę i krótką sekwencję odtwarzającą problem. Dołącz kod diagnostyczny, gdy zostanie wyświetlony.",
          "Wybierz akcję dotyczącą problemu GitHub poniżej lub w ? menu. Przejrzyj istniejące raporty dotyczące miejsca docelowego, a następnie skorzystaj z odpowiedniego formularza zgłoszenia.",
          "Udostępniaj tylko sprawdzone dane diagnostyczne i zrzuty ekranu. Wspomnij, czy problem dotyczy pracy lokalnej, komputera zdalnego, udostępnionej aplikacji czy opublikowanej wersji.",
        ],
        recovery:
          "GitHub może poprosić Cię o zalogowanie się. Zgłoszenie problemu nie zapewnia pomocy technicznej dostępu do Twojego komputera lub projektu, a to Centrum pomocy nie rozpoczyna rozmowy z pomocą techniczną AI.",
      },
      updates: {
        title: "Sprawdź wersje, aktualizacje i informacje o wydaniu",
        text: "Aplikacja na Twoim urządzeniu i host na podłączonym komputerze mogą mieć różne wersje. Nowsza funkcja może wymagać nowszego hosta bez zmiany istniejących zapisanych połączeń.",
        steps: [
          "Używać ? > Co nowego, aby przeczytać informacje o wersji. Sprawdź wersję tej aplikacji, wybierając Ustawienia > Wsparcie > Informacje.",
          "Użyj ? wskazówki dotyczące wersji podłączonego komputera w menu lub ustawienia tego komputera w celu zidentyfikowania wersji hosta. Stan offline różni się od nieznanej zainstalowanej wersji.",
          "Postępuj zgodnie z istniejącym powiadomieniem o aktualizacji lub kontrolą aktualizacji dla platformy, której dotyczy problem. Zapisz pracę i postępuj zgodnie ze wskazówkami dotyczącymi ponownego uruchomienia lub instalatora przed zastosowaniem aktualizacji.",
        ],
        recovery:
          "W przypadku możliwości oznaczonej jako niedostępna na starszym hoście użyj obsługiwanego rozwiązania zastępczego lub zaktualizuj tego hosta. Nie usuwaj par ani zapisanych połączeń w ramach aktualizacji, chyba że wymaga tego jawna migracja.",
      },
    },
  },
  providerRestrictions: {
    title: "Obowiązują ograniczenia dostawcy",
    body: "Niektórzy dostawcy ograniczają udostępnianie lub wypożyczanie dostępu. Nie udostępniaj modeli od dostawców, którzy mają ograniczenia: może to spowodować zablokowanie Twojego konta. Sprawdź warunki każdego dostawcy.",
    restricted: "Ograniczony",
    restrictedHint:
      "{{provider}} ogranicza udostępnianie lub pożyczanie dostępu.",
    termsLink: "Warunki dostawcy",
    termsLabel: "{{provider}} warunki korzystania z usługi",
  },
  mobileSubscriptionRead: {
    checking: "Sprawdzam stan subskrypcji…",
    unreachable:
      "Nie można połączyć się z usługą subskrypcji. Spróbuj ponownie sprawdzić swój plan.",
    appleUnavailable:
      "App Store nie może teraz zweryfikować statusu subskrypcji. Spróbuj ponownie później.",
    storeUnavailable:
      "Sklep Twojego urządzenia jest niedostępny. Spróbuj ponownie połączyć się ze sklepem.",
    retry: "Spróbuj ponownie",
    unavailable:
      "Stan subskrypcji jest niedostępny. Spróbuj ponownie sprawdzić swój plan.",
  },
  purchaseHostNote: {
    mobileNote:
      "Twoja subskrypcja dotyczy Twojego konta. Aby subskrybować, nie jest potrzebne połączenie z komputerem.",
    note: "Subskrybuj za pomocą konta, na którym zalogowany jest Twój Amble Host. Aktualizacja aktualizuje tego hosta.",
  },
  projectRemovalSchedules: {
    title: "Aktywne harmonogramy korzystają z tego projektu",
    message:
      "Przy następnym uruchomieniu tych harmonogramów można ponownie dodać „{{projectName}}”. Pliki na dysku nie zostaną zmienione.",
    moveTo: "Przenieś do",
    chooseProject: "Wybierz projekt",
    noDestination:
      "Żaden inny projekt na tym komputerze nie może uruchomić tych harmonogramów.",
    moveHint:
      "Przeniesione harmonogramy działają w folderze wybranego projektu. Pliki nie są przenoszone.",
    checkFailed:
      "Amble nie mógł sprawdzić każdego komputera pod kątem harmonogramów korzystających z tego projektu.",
    failed: "Nie można zaktualizować: {{names}}. Projekt nie został usunięty.",
    pause: "Wstrzymaj i usuń",
    move: "Przesuń i usuń",
    keep: "Usuń tylko",
  },
  retiredHostedModel: {
    label: "Model niedostępny",
    reason:
      "Amble nie oferuje już tego modelu ani dostawcy (modele hostowane i OmniRoute). Aby kontynuować, wybierz innego dostawcę lub model.",
  },
  remoteViewingAllowance: {
    desktopOffNetwork:
      "Zdalny pulpit poza siecią lokalną jest dostępny w wersji Amble Premium i nowszej. Połącz się z tej samej sieci lub uaktualnij plan komputera.",
    desktopOffNetworkWithoutPurchases:
      "Pulpit zdalny poza siecią lokalną nie jest dostępny w planie tego komputera. Nadal możesz łączyć się przez sieć lokalną.",
    localOnlyTitle: "Zdalny podgląd jest dostępny w wersji Premium i wyższej",
    localOnlyBody:
      "Zdalny podgląd poza siecią lokalną jest dostępny w wersji Amble Premium i nowszej. Sieć lokalna nadal działa. Połącz się z tej samej sieci lub uaktualnij plan komputera.",
    localOnlyBodyWithoutPurchases:
      "Zdalny podgląd poza siecią lokalną nie jest dostępny w abonamencie tego komputera. Sieć lokalna nadal działa.",
    unavailableWithoutPurchases:
      "Zdalny podgląd jest niedostępny. Sprawdź logowanie komputera i pozostały limit lub połącz się przez sieć lokalną.",
    exhaustedWithoutPurchases:
      "Czas zdalnego przeglądania konta tego komputera został wykorzystany w tym miesiącu. Nadal możesz łączyć się przez sieć lokalną.",
    exhaustedWithoutPurchasesReset:
      "Czas zdalnego przeglądania konta tego komputera został wykorzystany w tym miesiącu. Resetuje {{date}}. Nadal możesz łączyć się przez sieć lokalną.",
    exhaustedTitle: "Wykorzystano czas zdalnego podglądu",
    exhaustedBody:
      "Wykorzystałeś 30 minut zdalnego podglądu w tym miesiącu. Aby kontynuować, przejdź na wersję Premium.",
    exhaustedBodyReset:
      "Wykorzystałeś 30 minut zdalnego podglądu w tym miesiącu. Resetuje {{date}} lub uaktualnia do wersji Premium, aby kontynuować.",
    ownerBody:
      "Czas zdalnego przeglądania konta tego komputera został wykorzystany w tym miesiącu. Właściciel konta może przejść na wersję Premium, aby kontynuować.",
    hoursUsedTitle: "Miesięczny zdalny podgląd został wykorzystany",
    hoursUsedBody:
      "Wykorzystałeś godziny zdalnego oglądania w tym miesiącu w ramach swojego planu. Sieć lokalna nadal działa.",
    hoursUsedBodyReset:
      "Wykorzystałeś godziny zdalnego oglądania w tym miesiącu w ramach swojego planu. Resetują {{date}}. Sieć lokalna nadal działa.",
    probableTitle: "Zdalny podgląd niedostępny",
    probableBody:
      "Konto tego komputera może nie mieć już 30 bezpłatnych minut zdalnego przeglądania w tym miesiącu lub może zostać wylogowane z Amble. Właściciel konta może przejść na wersję Premium, aby kontynuować.",
    upgrade: "Uaktualnij do wersji Premium",
    dismiss: "Zamknij",
    code: "Kod: {{code}}",
    selfConnect: "Skonfiguruj własne połączenie",
    selfConnectAccessibility:
      "Przeczytaj jak połączyć się bez przekaźnika Amble.",
  },
  multiAccountNotice: {
    notice:
      "Amble umożliwia podłączenie więcej niż jednego konta. Posiadanie kilku kont nie zawsze jest sprzeczne z zasadami dostawcy, ale używanie ich w celu przekraczania limitów użytkowania może być niezgodne z prawem, a Twój dostawca może je oznaczyć lub zawiesić. Korzystaj wyłącznie z własnych kont i nigdy ich nie udostępniaj.",
    noticeStrict:
      "Amble umożliwia połączenie więcej niż jednego konta, ale używanie kilku kont w celu przekroczenia limitów użytkowania jest wyraźnie zabronione przez tego dostawcę, a Twoje konta mogą zostać zawieszone. Korzystaj wyłącznie z własnych kont i nigdy ich nie udostępniaj.",
    switching:
      "Zmiana konta w celu przekroczenia limitów użytkowania może złamać zasady Twojego dostawcy.",
    termsLink: "Warunki dostawcy",
    termsLabel: "{{provider}} warunki korzystania z usługi",
  },
  ambleRouting: {
    tab: "Amble Trasowanie",
    loading: "Ładowanie tras…",
    emptyTitle: "Dodaj swój pierwszy model",
    emptyBody:
      "Wybierz zapisany klucz lub login i model, a następnie dodaj więcej, aby Amble miał gdzie kontynuować.",
    add: {
      open: "Dodaj model",
      title: "Dodaj model",
      connection: "Klucz lub login",
      connectionPlaceholder: "Wybierz klucz lub login",
      model: "Model",
      modelPlaceholder: "Wybierz model",
      noConnections:
        "Na tym komputerze nie są gotowe żadne zapisane klucze ani loginy.",
      openConnections: "Otwórz Połączenia",
      noModels: "Brak modeli na liście",
      submit: "Dodaj do listy",
      cancel: "Anuluj",
      allowNewService: "Zezwól na przełączanie na {{service}}",
      notNow: "Nie teraz",
      validation: {
        missing_connection: "Wybierz klucz lub login.",
        missing_model: "Wybierz model.",
        duplicate: "Ten model jest już wymieniony dla tego klucza lub loginu.",
        unknown: "Ten wybór nie jest już dostępny.",
        full: "Lista jest pełna.",
      },
    },
    returnToTop: {
      label: "Wróć do góry po zresetowaniu",
      hint: "Wróć do pierwszego wpisu, gdy jego limit zostanie wyczyszczony.",
    },
    row: {
      position: "Pozycja {{index}}",
      moveUp: "Przesuń {{model}} w górę",
      moveDown: "Przesuń {{model}} w dół",
      remove: "Usuń {{model}}",
      use: "Użyj {{model}}",
      reorder: "Zmień kolejność {{model}}",
      subscription: "Logowanie do subskrypcji",
      manualOnly: "Tylko ręczne",
      defaultModel: "Domyślny model",
      missingConnection: "Niedostępne",
    },
    health: {
      running: "Amble Routing jest uruchomiony",
      runningOn: "Amble Routing jest uruchomiony · {{name}}",
      movedTo: "Amble Trasa przeniesiona do {{name}} · {{reason}}",
      moved: "Amble Trasowanie przeniesione na następne konto · {{reason}}",
      exhausted: "Amble Routing: każde konto ma swój limit",
      paused: "Amble Routing wyłączony",
      reason: {
        usage: "osiągnięto limit sesji",
        rate: "osiągnięto limit stawki",
        authentication: "potrzebne logowanie",
        error: "błąd dostawcy",
      },
      unavailable: {
        unsupported: "Amble Stan routingu niedostępny na tym komputerze",
        stale: "Amble Stan routingu jest nieaktualny",
        unreachable: "Amble Stan routingu niedostępny",
        error: "Amble Routing wymaga uwagi",
      },
    },
    mode: {
      short: "Zaczyna się w",
      label: "Tryb uruchamiania dla {{model}}",
      providerDefault: "Domyślny dostawca",
      unknown: "{{mode}} (nieoferowane)",
      acceptDefault: "Zezwalaj na własne zatwierdzenia",
      acceptDefaultLabel:
        "Zezwalaj {{model}} na używanie własnych zatwierdzeń, gdy Amble przełącza tutaj czat",
      acceptDefaultHint:
        "Ten dostawca nie ma trybów uprawnień. Wyłączone, Amble nie przełączy na niego czatu. Włączone, czat działa z domyślnymi zatwierdzeniami dostawcy.",
    },
    status: {
      ready: "W gotowości",
      active: "Aktywne",
      cooling: "Chłodzenie do {{time}}",
      coolingUnknown: "Ochładzanie",
      attention: "Wymaga uwagi",
      attentionSignIn: "Wymaga uwagi: zaloguj się ponownie",
      attentionMissing: "Wymaga uwagi: klucz lub login są niedostępne",
      off: "Wyłączone",
      stale: "Stan może być nieaktualny.",
    },
    saving: "Zapisywanie…",
    saveError: {
      failed: "Nie udało się zapisać. Lista wróciła do stanu poprzedniego.",
      denied:
        "Nie zapisano. Tylko osoby z pełnym dostępem mogą zmieniać routing.",
      offline: "Nie zapisano. Ten komputer jest offline.",
      conflict:
        "Lista została zmieniona w innym miejscu. Został ponownie załadowany; spróbuj ponownie.",
      dismiss: "Zamknij",
      unknown:
        "Nie udało się potwierdzić zapisu. Pokazuje co ma teraz ten komputer.",
      consent:
        "Dodano, ale przejście do jego usługi nie jest jeszcze dozwolone. Usuń go i dodaj ponownie.",
    },
    state: {
      retry: "Spróbuj ponownie",
      offlineTitle: "Nie można połączyć się z tym komputerem",
      offlineBody: "Połącz się ponownie, aby zobaczyć i edytować trasy.",
      deniedTitle: "Routingiem zarządzają osoby z pełnym dostępem",
      deniedBody: "Poproś osobę z pełnym dostępem o zmianę tej listy.",
      unsupportedTitle:
        "Zaktualizuj ten komputer, aby móc korzystać z Amble Routingu",
      unsupportedBody:
        "Amble tego komputera nie obsługuje jeszcze Amble routingu.",
      failedTitle: "Nie udało się wczytać tras",
      failedBody: "Nic nie zostało zmienione. Spróbuj ponownie.",
      detail: "Szczegóły: {{detail}}",
    },
    picker: {
      unavailable: "Amble Nie można jeszcze uruchomić routingu.",
      openSettings: "Otwórz ustawienia routingu",
      listLabel: "Amble Routing kont w kolejności priorytetów",
      serving: "Serwuję teraz",
      standby: "Następny w kolejce",
      off: "Wyłączone",
      atLimit: "Na granicy",
      atLimitUntil: "Na granicy: {{reason}}, z powrotem na {{time}}",
    },
    diagnostic: {
      title: "Nie można odczytać zapisanej listy tras",
      body: "Amble zaczął od pustej listy i pozostawił uszkodzony plik nietknięty. Zapisywanie może być niedostępne, dopóki nie zostanie to naprawione.",
    },
    disclosure: {
      notice:
        "Korzystaj tylko z kont, które posiadasz i za które płacisz. Kiedy jeden zwróci błąd, Amble kontynuuje następny. To jest dla osób posiadających wiele płatnych kont, a nie do przeskakiwania między bezpłatnymi kontami lub bezpłatnymi poziomami. Niektórzy dostawcy ograniczają liczbę kont, jakie może posiadać jedna osoba, lub nie zezwalają na dodatkowe konta lub projekty w celu obejścia limitów użytkowania. Jesteś odpowiedzialny za przestrzeganie warunków każdego dostawcy.",
      header:
        "Amble próbuje je w kolejności. Jeśli jeden się nie powiedzie, następny kontynuuje rozmowę. Nadal obowiązują własne warunki i ograniczenia każdej usługi.",
      newServiceNote:
        "Przełączenie na {{service}} powoduje wysłanie historii tego czatu, w tym zawartości plików i wyników narzędzi, do {{service}}.",
      separateAccounts:
        "Jestem właścicielem tego konta i warunki jego dostawcy pozwalają mi korzystać z niego w ten sposób.",
      multipleLogins:
        "Na liście znajduje się więcej niż jeden login subskrypcji {{service}}. Amble nie będzie przełączać się między nimi automatycznie.",
      freeTier:
        "{{service}} może korzystać z darmowych czatów w celu ulepszania swoich produktów.",
    },
  },
  credentialPool: {
    title: "Konta i klucze",
    info: "Konta i API klucze Amble mogą być używane dla każdego dostawcy, w podanej kolejności. Zapisano na tym komputerze.",
    add: "Dodaj konto",
    addShort: "Dodaj",
    loading: "Ładowanie kont i kluczy…",
    retry: "Spróbuj ponownie",
    loadError: "Nie udało się wczytać kont i kluczy.",
    offlineTitle: "Ten komputer jest offline",
    offlineBody:
      "Połącz się z tym komputerem, aby zarządzać jego kontami i kluczami.",
    emptyTitle: "Nie ma jeszcze kont ani kluczy",
    emptyBody:
      "Dodaj konto lub klucz API albo pozwól Amble używać loginów, do których jesteś już zalogowany na tym komputerze.",
    kind: {
      apiKey: "Klucz API",
      signedIn: "Zalogowano",
      account: "Zaloguj się na konto",
    },
    source: {
      environment: "Ze swojego środowiska",
      claudeCode: "Udostępnione kodowi Claude.",
      codexCli: "Skopiowano z Codex CLI",
    },
    status: {
      ready: "W gotowości",
      cooling: "Chłodzenie do {{time}}",
      coolingNoTime: "Ochładzanie",
      needsSignIn: "Wymaga zalogowania",
      needsSignInReason: "Wymaga zalogowania ({{reason}})",
      paused: "Niektóre modele wstrzymały się",
    },
    reason: {
      rate: "limit stawki",
      billing: "Rozliczenie",
      signIn: "logowanie wygasło",
    },
    duplicate: "To samo konto co {{label}}; nie dodaje to dodatkowego limitu.",
    menu: {
      turnOn: "Włącz",
      checkAndTurnOn: "Sprawdź klucz i włącz",
      turnOff: "Wyłącz",
      edit: "Edycja",
      rename: "Zmień nazwę",
      signIn: "Zaloguj się",
      label: "Działania dla {{label}}",
      moveUp: "Przenieś wyżej",
      moveDown: "Przenieś niżej",
      refresh: "Odśwież logowanie",
      reset: "Zresetuj stan",
      remove: "Usuń",
    },
    remove: {
      cliMessage:
        "Usuń to połączenie z Amble. Jego pliki logowania i konwersacji pozostają na tym komputerze.",
      title: "Usunąć {{label}}?",
      message:
        "Spowoduje to usunięcie zapisanego loginu lub klucza dla {{label}} z tego komputera. Nie wylogowuje Cię z {{provider}}.",
      confirm: "Usuń",
    },
    rotation: {
      label: "Obrót dla {{provider}}",
      title: "Obrót",
      cacheNote:
        "Zmiana konta w trakcie rozmowy powoduje, że dostawca ponownie przeczyta całą rozmowę za pełną cenę, ponieważ pamięci podręczne należą do jednego konta.",
      fillFirst: "Używaj w kolejności",
      fillFirstHint:
        "Korzystaj z pierwszego konta aż do jego wyczerpania, potem z kolejnego.",
      roundRobin: "Zmieniać się",
      roundRobinHint:
        "Za każdym razem, gdy zostanie użyte, przejdź do następnego konta.",
      leastUsed: "Najrzadziej używany",
      leastUsedHint: "Użyj konta z jak dotąd najmniejszą liczbą żądań.",
      random: "Losowy",
      randomHint: "Wybierz dowolne gotowe konto.",
    },
    adopt: {
      title: "Użyj loginów, na które już jestem zalogowany",
      body: "Amble użyje kodu Claude i Codex loginów znajdujących się już na tym komputerze oraz dowolnych kluczy API w środowisku. Claude Login kodu jest udostępniany i odświeżany na miejscu lub na komputerze Mac kopiowanym z pęku kluczy, jeśli na to pozwolisz; Codex zostało skopiowane. Wyłączenie tej opcji powoduje usunięcie tych wpisów. Nie wylogowuje Cię z Claude Code ani Codex.",
      confirmTitle: "Użyć istniejących loginów?",
      confirmMessage:
        "Amble użyje kodu Claude i Codex loginów na tym komputerze oraz dowolnych kluczy API w środowisku.",
      confirm: "Włącz",
    },
    keychain: {
      title: "Claude Logowanie kodem w pęku kluczy",
      body: "Nie skopiowane. Amble może zalogować się na tym komputerze za pomocą pęku kluczy dopiero po zezwoleniu na kopiowanie.",
      allow: "Przejrzyj i zezwól",
      allowed:
        "Amble może przechowywać kopię tokena dostępu do pęku kluczy tego komputera w prywatnym pliku. Wyłączenie powyższego ustawienia powoduje jego usunięcie wraz z historią czatów zapisaną na tym koncie.",
      confirmTitle: "Skopiować dane logowania do pęku kluczy?",
      confirmMessage:
        "Ten komputer to komputer Mac, na którym Claude Code przechowuje dane logowania w pęku kluczy. Aby z niego skorzystać, Amble kopiuje swój krótkotrwały token dostępu do prywatnego pliku w folderze konta Amble na tym komputerze, który może być odczytany tylko przez twoje konto użytkownika. Token odnowienia nie jest kopiowany, a element pęku kluczy nie ulega zmianie. macOS może poprosić o pozwolenie na tym komputerze. Wyłączenie korzystania z istniejących loginów lub wylogowanie się z Kodu Claude powoduje usunięcie konta, kopii i historii czatów zapisanej na tym koncie.",
      confirm: "Skopiuj token",
      decline: "Nie kopiuj",
    },
    connection: {
      off: "Wyłączone",
      unverified:
        "Klucz nie jest sprawdzany: ten dostawca nie obsługuje sprawdzania",
      copiedLogin:
        "Skopiowane z innego komputera i zapisane tutaj jako zwykły plik. Usuń go i zamiast tego zaloguj się na tym komputerze.",
    },
    sheet: {
      chooseCli: "{{agent}} zaloguj się",
      chooseCliHint:
        "Nazwij konto, a następnie zaloguj się za pomocą {{agent}} CLI.",
      title: "Dodaj konto",
      chooseClaude: "Claude zaloguj się",
      chooseClaudeHint:
        "Zatwierdź dostęp w przeglądarce, a następnie wklej kod.",
      chooseCodex: "Codex zaloguj się",
      chooseCodexHint: "Wprowadź jednorazowy kod na stronie logowania.",
      chooseKey: "Klucz API",
      chooseKeyHint: "Wklej klucz dostawcy. Jest zapisany na tym komputerze.",
      back: "Wstecz",
      close: "Zamknij",
      cancel: "Anuluj",
      done: "Gotowe",
    },
    key: {
      provider: "Dostawca",
      providerPlaceholder: "Wybierz dostawcę",
      name: "Nazwa",
      namePlaceholder: "Na przykład praca",
      apiKey: "Klucz API",
      apiKeyPlaceholder: "Wklej klucz",
      endpoint: "Punkt końcowy (opcjonalnie)",
      endpointPlaceholder: "https://",
      note: "Zapisano na tym komputerze. Klucz nie pojawi się tu więcej.",
      save: "Zapisz klucz",
      saved: "Klucz zapisany.",
      errorProvider: "Wybierz dostawcę.",
      errorKey: "Wklej klucz.",
    },
    login: {
      starting: "Rozpoczynam logowanie…",
      openLink: "Otwórz stronę logowania",
      copyLink: "Kopiuj link",
      copied: "Skopiowano",
      claudeSteps:
        "Otwórz stronę logowania, zatwierdź dostęp, a następnie wklej wyświetlony kod.",
      codeLabel: "Kod ze strony logowania",
      codePlaceholder: "Wklej kod",
      finish: "Zakończ logowanie",
      codexSteps:
        "Otwórz stronę logowania i wprowadź ten kod. Amble kończy się samo.",
      userCode: "Twój kod",
      copyCode: "Skopiuj kod",
      waiting: "Oczekiwanie na zatwierdzenie…",
      added: "Zalogowano. Konto zostało dodane.",
      failed: "Logowanie nie zostało zakończone.",
      expired: "To logowanie wygasło. Zacznij od nowa.",
      retry: "Zacznij od nowa",
      errorCode: "Najpierw wklej kod.",
    },
    missingAgent: {
      status: "{{agent}} nie jest zainstalowany na tym komputerze",
      body: "To konto jest zalogowane, ale nic nie może na nim działać, dopóki nie zostanie zainstalowany {{agent}}.",
      setUp: "Skonfiguruj {{agent}}",
      beforeSignIn:
        "{{agent}} nie jest zainstalowany na tym komputerze. Możesz się teraz zalogować; z konta można korzystać po zainstalowaniu {{agent}}.",
    },
    naming: {
      name: "Imię (opcjonalnie)",
      placeholder: "Pozostaw puste, aby użyć adresu e-mail konta",
    },
  },
  heartbeatTiming: {
    nextIn: "następny w {{time}}",
    due: "termin teraz",
    running: "biegnę teraz",
  },
  documentTools: {
    remoteImages: {
      notice: "Obrazy internetowe zablokowane: {{count}}",
      load: "Załaduj obrazy",
      loadLabel: "Załaduj zablokowane obrazy internetowe do tego dokumentu",
      blockedLabel: "Zdalny obraz zablokowany",
    },
    quoteAsk: {
      action: "Cytuj i pytaj",
      actionLabel: "Zapytaj o wybrany fragment na nowym czacie",
      busy: "Rozpoczynam czat…",
      note: "Po naciśnięciu przycisku wysyła tylko wybrany fragment i ścieżkę tego pliku do nowego czatu. Nic innego z dokumentu nie jest udostępniane.",
      noModel:
        "Żaden model nie jest dostępny dla nowego czatu. Najpierw otwórz czat w tym obszarze roboczym.",
      disconnected:
        "Brak połączenia z hostem. Spróbuj ponownie, gdy wszystko wróci.",
      failed: "Nie można rozpocząć czatu. Spróbuj ponownie.",
    },
    openDocuments: {
      all: "Wszystkie {{count}}",
      label: "Otwarte dokumenty: {{count}}",
    },
  },
  ambleCloud: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Uaktualnij, aby używać Amble Cloud",
    upgradeRequiredHint:
      "Hostowane komputery Amble Cloud są dołączone do wersji Amble Pro i nowszych. Nadal możesz skonfigurować własną chmurę poniżej.",
    webAccessRequired: "Dostęp do Internetu jest wymagany do Amble Cloud",
    webAccessHint:
      "Na tym komputerze otwórz Ustawienia > Komputer > Uprawnienia i włącz Dostęp do Internetu, a następnie sprawdź ponownie.",
    checkWebAccess: "Sprawdź dostęp do Internetu",
    byoc: {
      title: "Przynieś własną chmurę",
      notRequired: "Amble Cloud nie jest wymagane",
      intro:
        "Uruchom Amble na serwerze Linux, który kontrolujesz. Twoje repozytoria i logowania agentów pozostają na tym serwerze, a dostęp do nich można uzyskać z innych urządzeń za pośrednictwem przekaźnika.",
      stepInstall: "1. Zainstaluj Amble na serwerze",
      stepInstallHint: "Potrzebuje Node.js 20 lub nowszego.",
      stepStart: "2. Uruchom hosta",
      stepStartHint:
        "Uruchamia hosta i łączy go z przekaźnikiem. Żaden port wejściowy nie jest otwarty.",
      stepApprove: "3. Zatwierdź ten komputer",
      stepApproveHint:
        "Uruchom na serwerze. Przed zatwierdzeniem przejrzyj żądany dostęp pełnego hosta.",
      stepConnect: "4. Podłącz go tutaj",
      stepConnectHint: "Wklej link parujący wydrukowany na serwerze.",
      connect: "Podłącz serwer",
      copy: "Kopiuj",
    },
    instances: "Instancje w chmurze",
    subscription: "Subskrypcja w chmurze",
    allowance:
      "100 godzin pracy i 10 GiB przestrzeni dyskowej na płatny okres, z rzetelnym pomiarem danych wychodzących (limit ogłaszany podczas pomiaru statków).",
    includedInPro: "Dołączone do wersji Amble Pro i nowszych.",
    planName: "Amble Cloud",
    upgradeToPro: "Uaktualnij do wersji Amble Pro",
    opening: "Otwór…",
    manage: "Zarządzaj subskrypcją",
    subscriptionLoading: "Sprawdzanie Amble Cloud…",
    signInRequired:
      "Zaloguj się na swoje konto Amble, aby korzystać z hosta Amble Cloud. Należy do konta, a nie do tego komputera.",
    purchaseUnavailable: "Amble Cloud nie można teraz dodać",
    purchaseUnavailableHint:
      "Nie można było uzyskać płatności. Nic nie zostało naliczone. Spróbuj ponownie później.",
    awaitingPayment:
      "Zakończ płatność w oknie kasy. Amble Cloud włącza się tutaj po potwierdzeniu płatności.",
    includedLabel: "Zawarte w Amble Pro",
    includedHint:
      "Twój plan obejmuje Amble Cloud, więc nie ma nic do kupienia.",
    includedOverlap:
      "Twój oddzielny dodatek do chmury przestaje się odnawiać i pozostaje aktywny do {{date}}.",
    activeLabel: "Amble Cloud jest aktywne",
    activeHint:
      "Odnawia {{date}}. Komputery w chmurze i ich dane zostaną zachowane, jeśli anulujesz subskrypcję.",
    activeHintNoDate:
      "Komputery w chmurze i ich dane zostaną zachowane, jeśli anulujesz subskrypcję.",
    endingLabel: "Amble Cloud kończy się {{date}}",
    endingHint:
      "Do tego czasu zachowujesz dostęp. Następnie Twoje komputery i dane w chmurze zostaną zachowane, ale ich utworzenie lub uruchomienie wymaga Amble Cloud.",
    botsLabel: "Bots w chmurze",
    botsHint:
      "Bots rozpoczęło się od czatu na tym komputerze, uruchomionego tutaj, gdy jest on uruchomiony. Zatrzymany komputer nie wykonuje zaplanowanej pracy.",
  },
  executionLocation: {
    runningOn: "Działa na {{where}}",
    thisComputer: "ten komputer",
  },
  scheduleRunOn: {
    runOn: "Biegnij dalej",
    thisComputer: "Ten komputer",
    cloud: "Amble Cloud",
    none: "Nie znaleziono celu uruchomienia",
    cloudHint:
      "Amble Cloud uruchamia komputer w chmurze i korzysta z czasu w chmurze. Wymaga Amble Cloud i dostępu do Internetu na tym komputerze. Jeśli nie można go uruchomić, cykl zostanie pominięty i zostanie wyświetlony komunikat.",
  },
  botsActions: {
    approve: "Zatwierdź",
    decline: "Odmów",
    approved: "Zatwierdzony",
    apps: "Aplikacje",
    setUpInTools: "Skonfiguruj w Połączeniach",
    tryAgain: "Spróbuj ponownie",
    turnOff: "Wyłącz",
    turningOff: "Wyłączam…",
    allow: "Zezwól",
    allowedWithoutAsking: "Dozwolone bez pytania",
    deleteSpecialistTitle: "Usunąć specjalistę?",
    deleteSpecialistMessage:
      "Spowoduje to usunięcie tego specjalisty, jego lokalnej wersji roboczej zadania i harmonogramów. Istniejące Amble rozmowy pozostają w Historii.",
    deleteSpecialistConfirm: "Usuń specjalistę",
    deleteSpecialistFailed:
      "Nie można odwołać istniejącego dostępu do czatu ani usunąć harmonogramów tego specjalisty. Podłącz ponownie połączone komputery i spróbuj ponownie. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "Nie jest połączony z komputerem, więc czaty tego Bot nie mogą jeszcze otwierać jego stron. Otwórz ustawienia tego Space i wybierz Link Space. ({{code}})",
    spaceWaiting: "Czeka na Twoją zgodę",
    spaceRequested:
      "Wymagane w ustawieniach Bot. Zatwierdzenie powoduje jednorazowe zastosowanie.",
  },
  extensionDemo: {
    title: "Demonstracja",
    unavailable: "Nie ma jeszcze dostępnej wersji demonstracyjnej",
    staticNotice:
      "Obrazy z prawdziwego rozszerzenia. Przeglądanie nic nie instaluje.",
    imageUnavailable: "Ten obraz demonstracyjny jest niedostępny.",
    step: "Krok {{number}} z {{total}}",
    stepButton: "Krok {{number}}: {{caption}}",
    previous: "Poprzedni krok",
    next: "Następny krok",
    play: "Odtwórz animację",
    pause: "Wstrzymaj animację",
    agentUses: "Co mogą zrobić agenci",
    walkthrough:
      "{{name}} instrukcja demonstracyjna. Aby zmienić krok, użyj klawiszy strzałek w lewo i w prawo.",
    recorded:
      "Nagrano z {{name}} {{version}}. Przeglądanie tego nic nie instaluje.",
    versionMismatch:
      "Nagrano z {{name}} {{version}}; wymieniona wersja to {{current}}. Przeglądanie tego nic nie instaluje.",
  },
  chatShare: {
    menu: "Udostępnij czat",
    shareEntry: "Udostępniaj",
    snapshotTitle: "Udostępnij migawkę",
    snapshotHint: "Kopia tylko do odczytu, którą wysyłasz jako kod",
    inviteTitle: "Zaproś do tego czatu",
    inviteHint: "Na żywo: ludzie przyłączają się Amble i biorą udział",
    chooserUnavailable:
      "Niedostępne tutaj: tego czatu nie można udostępniać w ten sposób lub ten komputer wymaga aktualizacji.",
    title: "Udostępnij ten czat",
    intro:
      "Niech inny czat na tym komputerze przeczyta ten. Widzi tylko wiadomości i odpowiedzi, a nie dane wyjściowe narzędzia, pliki czy załączniki. Tylko do odczytu i kończy się samoistnie.",
    lasts: "Trwa",
    minutes15: "15 minut",
    hour1: "1 godzina",
    hours4: "4 godziny",
    create: "Utwórz kod czatu",
    creating: "Tworzenie kodu...",
    codeLabel: "Kod czatu",
    copyPrompt: "Kopiuj prompt",
    copied: "Monit skopiowany",
    how: "Wklej monit do drugiego czatu. Ten kod jest wyświetlany raz.",
    active: "Aktywne kody",
    none: "Brak aktywnych kodów.",
    detail: "Kończy się {{time}} · {{reads}} z {{max}} wykorzystanych odczytów",
    revoke: "Przestań się dzielić",
    done: "Gotowe",
    unavailable:
      "Udostępnianie czatu wymaga nowszej wersji na tym komputerze. Zaktualizuj go, aby udostępniać czaty. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Na tym czacie jest już najwięcej aktywnych kodów. Najpierw przestań udostępniać jeden. (CHAT_SHARE_LIMIT)",
    failed:
      "Nie udało się zaktualizować udostępniania. Twój czat pozostaje niezmieniony. (CHAT_SHARE_FAILED)",
    hostedLabel: "Niech też przeczytają to inne moje komputery",
    hostedDetail:
      "Przesyła zaszyfrowaną kopię do usługi Twojego konta, aby komputer, który nie jest z nią połączony, mógł ją odczytać. Otwiera go tylko kod. Kopia jest migawką i jest usuwana po zakończeniu kodu.",
    hostedBadge: "Inne komputery",
    signIn:
      "Zaloguj się na swoje konto, aby udostępnić innym komputerom. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  shareIn: {
    title: "Wyślij do Amble",
    intro:
      "Wybierz projekt, aby rozpocząć czat z tymi {{count}} obrazami. Nic nie zostanie wysłane, dopóki ich nie wyślesz.",
    intro_one:
      "Wybierz projekt, aby rozpocząć czat z tym obrazem. Nic nie zostanie wysłane, dopóki tego nie wyślesz.",
    intro_other:
      "Wybierz projekt, aby rozpocząć czat z tymi {{count}} obrazami. Nic nie zostanie wysłane, dopóki ich nie wyślesz.",
    skipped:
      "{{count}} udostępnione elementy nie były obrazami i zostały pominięte.",
    skipped_one:
      "{{count}} udostępniony element nie był obrazem i został pominięty.",
    skipped_other:
      "{{count}} udostępnione elementy nie były obrazami i zostały pominięte.",
    noProjects:
      "Brak dostępnych projektów. Otwórz Amble, podłącz komputer i dodaj projekt, a następnie udostępnij ponownie.",
    failed:
      "Nie można przygotować obrazów. Nic nie zostało wysłane. Spróbuj ponownie lub anuluj. (SHARE_IN_FAILED)",
    cancel: "Anuluj",
    linkTitle: "Nowy czat z linku",
    linkIntro:
      "Wybierz projekt, aby rozpocząć czat z tym tekstem. Nic nie zostanie wysłane, dopóki tego nie wyślesz.",
    linkTooLong:
      "Tekst tego linku jest za długi, aby go otworzyć. Nic nie zostało wysłane. (SHARE_IN_LINK_TOO_LONG)",
    linkFailed:
      "Nie można rozpocząć czatu. Nic nie zostało wysłane. Spróbuj ponownie lub anuluj. (SHARE_IN_FAILED)",
    linkNoProjects:
      "Brak dostępnych projektów. Podłącz komputer i dodaj projekt, a następnie otwórz link ponownie.",
  },
  sharedChat: {
    menu: "Udostępnij ten czat",
    title: "Udostępnij ten czat",
    can: "Każdy, kto ma link, może dołączyć do aplikacji Amble, przeczytać całą historię tego czatu i wysyłać wiadomości do tego agenta. Historia obejmuje myślenie, polecenia, ich wyniki i zawartość plików.",
    cannot:
      "W aplikacji nie mogą odpowiadać na prośby o uprawnienia, zmieniać modelu, trybu i ustawień ani otwierać innych czatów. Za pośrednictwem agenta mogą dotrzeć do wszystkiego, na co pozwalają jego narzędzia.",
    warningTitle: "Sprawdź zanim udostępnisz",
    warning:
      "Każdy, kto otrzyma ten link, będzie mógł przeczytać historię tego czatu, w tym pliki i dane wyjściowe poleceń, które mogą zawierać sekrety. Mogą zmusić agenta do uruchamiania poleceń oraz odczytywania i zmieniania plików na tym komputerze do czasu wygaśnięcia łącza lub zatrzymania udostępniania. W zależności od agenta i jego trybu może to zrobić bez pytania.",
    currentMode: "Tryb uprawnień tego czatu to teraz {{mode}}.",
    warningAfter:
      "Zatrzymanie udostępniania kończy bieżącą odpowiedź. Nie cofa zmian ani nie zatrzymuje programów działających w tle, harmonogramów ani innych już uruchomionych agentów.",
    approvals:
      "Gdy agent o to poprosi, może na to pozwolić tylko osoba korzystająca z Twojej aplikacji Amble. Agent, który może uruchamiać polecenia na tym komputerze, mógłby obejść ten problem.",
    confirmTitle: "Utworzyć link do tego czatu?",
    confirm: "Rozumiem, utwórz link",
    timing:
      "Jednocześnie można podłączyć do 8 osób. Link wygasa po 7 dniach, chyba że go odnowisz. Zamknięcie lub zarchiwizowanie tego czatu kończy udostępnianie.",
    create: "Utwórz łącze",
    creating: "Tworzenie...",
    link: "Połączyć",
    linkHint:
      "Wyślij to prywatnie. Jest to pokazane raz. Aby dołączyć, wklej go w Amble w obszarze Dodaj komputer, Dołącz do udostępnionego czatu.",
    copy: "Kopiuj link",
    copied: "Link skopiowany",
    lanOnly:
      "Osoby muszą znajdować się w Twojej sieci lokalnej. Włącz zdalny dostęp, aby mogli połączyć się z innego miejsca.",
    nobody: "Nikt nie jest podłączony. Link kończy się {{time}}.",
    here: "Połączono: {{names}}. Link kończy się {{time}}.",
    renew: "Odnów na 7 dni",
    stop: "Przestań się dzielić",
    done: "Gotowe",
    ended: "Udostępnianie zakończone.",
    bannerLink:
      "Każda osoba mająca link może dołączyć do tego czatu do {{time}}.",
    bannerShared: "Udostępniono {{names}}. Link kończy się {{time}}.",
    bannerEnding:
      "Link do udostępniania wkrótce się zakończy, {{time}}. Odnów, aby zachować.",
    bannerExpired: "Link do udostępniania wygasł.",
    bannerClosed:
      "Udostępnianie zakończyło się, ponieważ ten czat został zamknięty.",
    bannerAttempts:
      "Udostępnianie zakończyło się po zbyt wielu błędnych próbach dołączenia.",
    bannerEnded: "Udostępnianie zakończone.",
    manage: "Zarządzać",
    closeTitle: "Zakończyć udostępnianie?",
    closeMessage:
      "Ten czat jest udostępniony. Zamknięcie kończy udostępnianie i rozłącza każdego, kto dołączył.",
    archiveMessage:
      "Ten czat jest udostępniony. Archiwizacja kończy udostępnianie i rozłącza każdego, kto dołączył.",
    workspaceMessage:
      "Czat tutaj jest udostępniony. Archiwizowanie obszaru roboczego kończy udostępnianie i rozłącza każdą osobę, która dołączyła.",
    manyMessage:
      "{{count}} z tych czatów jest udostępnionych. Kontynuowanie kończy udostępnianie i rozłącza każdego, kto dołączył.",
    confirmEnd: "Zakończ udostępnianie i kontynuuj",
    cancel: "Anuluj",
    closeFailed:
      "Nie można było zakończyć udostępniania, więc nic nie zostało zamknięte. Sprawdź połączenie tego komputera. (WORKSPACE_SHARE_UNAVAILABLE)",
    reasonParent:
      "Ten czat podlega innemu agentowi, więc nie można go udostępnić.",
    reasonManaged: "Bot i czaty menedżera nie mogą być udostępniane.",
    reasonShared: "Ten czat jest już udostępniony.",
    reasonWorkspace: "Obszar roboczy jest niedostępny.",
    reasonNoRoute:
      "Najpierw włącz sieć lokalną lub dostęp zdalny na tym komputerze.",
    reasonPlan: "Udostępnianie czatu wymaga płatnego planu na tym komputerze.",
    reasonLimit:
      "Udostępniono zbyt wiele czatów. Najpierw przestań udostępniać jeden.",
    failed: "Nie udało się zaktualizować udostępniania. ({{code}})",
    guestTitle: "Wspólny czat",
    joinOption: "Dołącz do udostępnionego czatu",
    joinOptionHint: "Wklej link do jednego czatu na czyimś komputerze.",
    joinIntro: "Wklej link, który otrzymałeś.",
    joinPlaceholder: "Udostępniony link do czatu",
    yourName: "Twoje imię i nazwisko (opcjonalnie)",
    join: "Dołączyć",
    joining: "Złączony...",
    openBefore: "To łącze miało się zakończyć {{time}}.",
    saved: "Twoje udostępnione czaty",
    sectionTitle: "Wspólne czaty",
    empty:
      "Nie ma jeszcze żadnych udostępnionych czatów. Dołącz do jednego za pomocą linku.",
    open: "Otwórz",
    remove: "Usuń",
    back: "Wstecz",
    statusIdle: "W gotowości",
    statusWorking: "Pracujący...",
    statusWaiting: "Czekam na odpowiedź właściciela na zapytanie",
    statusError: "Agent napotkał błąd",
    statusUnavailable: "Niedostępne",
    statusOffline: "Nie podłączony. Ponawiam próbę...",
    you: "Ty",
    owner: "Właściciel",
    agent: "Agent",
    thinking: "Myślenie",
    todo: "Do zrobienia",
    toolRunning: "W toku",
    toolCompleted: "Zakończone",
    toolFailed: "nie powiodło się",
    toolCanceled: "Odwołany",
    showDetails: "Pokaż szczegóły",
    hideDetails: "Ukryj szczegóły",
    showAll: "Pokaż wszystkie {{count}} linie",
    truncated: "Wytnij tutaj. Reszta nie jest wysyłana.",
    people: "Tutaj teraz: {{names}}",
    appearAs: "Pojawiasz się jako {{name}}",
    changeName: "Zmień nazwę",
    saveName: "Zapisz nazwę",
    messagePlaceholder: "Napisz do agenta",
    send: "Wyślij",
    guestEnding: "Ten link wkrótce się zakończy, {{time}}.",
    endedTitle: "Ten udostępniony czat dobiegł końca",
    endedMessage:
      "Właściciel przestał udostępniać lub zamknął lub zarchiwizował czat.",
    expiredTitle: "Ten link wygasł",
    expiredMessage: "Poproś właściciela o nowy link.",
    invalidInvitation:
      "Ten link nie działa. Może być niekompletny lub już nie istnieć. (WORKSPACE_SHARE_INVITATION_INVALID)",
    guestsFull:
      "Z tym linkiem połączonych jest już 8 osób. (WORKSPACE_SHARE_GUESTS_FULL)",
    sendWaiting:
      "Agent czeka na odpowiedź właściciela na zapytanie. Wyślij ponownie później.",
    sendLimited: "Za dużo wiadomości. Poczekaj chwilę.",
    unreachable:
      "Nie można połączyć się z drugim komputerem. Sprawdź, czy jest on włączony i online. (WORKSPACE_SHARE_UNAVAILABLE)",
    guestFailed: "Coś poszło nie tak. ({{code}})",
    accessLabel: "Dostęp",
    viewOnly: "Tylko przeglądaj",
    viewOnlyHint: "Mogą czytać ten czat na żywo. Nie mogą wysyłać wiadomości.",
    canSend: "Może wysyłać wiadomości",
    canSendHint:
      "Mogą wysłać wiadomość do agenta. Nie mogą zatwierdzać próśb ani zmieniać ustawień.",
    durationLabel: "Link trwa",
    durationHour: "1 godzina",
    durationDay: "1 dzień",
    durationWeek: "7 dni",
    detailsTitle: "Co mogą zobaczyć i zrobić",
    seesHistory:
      "Przeczytaj na żywo całą historię tego czatu, łącznie z poleceniami, ich wynikami i zawartością plików. Mogą one zawierać tajemnice.",
    canRunCommands:
      "Wysyłaj wiadomości, które mogą zmusić agenta do uruchamiania poleceń oraz odczytywania lub zmiany plików na tym komputerze.",
    onlyYouApprove:
      "Tylko Ty w swojej aplikacji Amble możesz zezwolić na żądanie.",
    cannotDo:
      "Nie mogą odpowiadać na prośby o uprawnienia, zmieniać modelu, trybu lub ustawień, ani otwierać innych czatów, plików ani terminali.",
    limitsLine:
      "Do 8 osób jednocześnie. Zamknięcie lub zarchiwizowanie tego czatu kończy udostępnianie.",
    modeBadge: "Tryb uprawnień: {{mode}}. Agent może działać bez pytania.",
    viewOnlyNotice:
      "Tylko przeglądaj. Możesz czytać ten czat, ale nie możesz wysyłać wiadomości.",
    renewLink: "Odnów łącze",
    viewOnlyUnsupported:
      "Amble tego komputera jest zbyt stary, aby tworzyć łącza tylko do przeglądania. Najpierw zaktualizuj. (WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED)",
    viewOnlyOlder:
      "Komputer Amble tego komputera jest zbyt stary, aby tworzyć łącza tylko do przeglądania, więc łącza tutaj mogą wysyłać wiadomości. Zaktualizuj go, aby uzyskać tylko widok.",
    modeTagView: "Tylko przeglądaj",
    modeTagSend: "Mogę wysłać",
  },
  dangerousCommands: {
    title: "Niebezpieczna kontrola poleceń",
    hint: "Ten komputer pyta przed poleceniem, z którego nie ma odwrotu, takim jak usunięcie dysku lub folderu domowego, sformatowanie dysku, wyczyszczenie urządzenia lub wyłączenie. Claude pyta przed wykonaniem polecenia; innym agentom tylko wtedy, gdy poproszą o pozwolenie. To nie jest piaskownica.",
    status: {
      loading: "Ładowanie ustawień tego komputera…",
      on: "NA. Polecenia te czekają na jednorazowe zatwierdzenie w każdym trybie agenta.",
      off: "Wyłączony. Polecenia te wyświetlają ostrzeżenie i decyduje tryb zatwierdzania agenta.",
      environmentOff:
        "Wyłączone, ustawione przez AMBLE_DANGEROUS_COMMAND_FLOOR=wyłączone na tym komputerze. Usuń tę zmienną, aby użyć tego przełącznika.",
      unreadable:
        "Amble nie mógł odczytać pliku niebezpieczne-polecenia.json na tym komputerze, więc zaznaczenie pozostaje włączone, a plik nie jest zmieniany.",
      failed:
        "Nie można odczytać ustawień tego komputera. Połącz się ponownie i spróbuj ponownie.",
      saveFailed:
        "Nie udało się zapisać. Poprzednie ustawienie nadal obowiązuje.",
    },
    confirm: {
      title: "Wyłączyć sprawdzanie niebezpiecznych poleceń?",
      message:
        "Polecenia, bez których nie ma odwrotu, nie będą już czekać na Twoją akceptację. Wyświetlą ostrzeżenie, a o tym zadecyduje tryb zatwierdzania Twojego agenta.",
      action: "Wyłącz sprawdzanie",
    },
    retry: "Spróbuj ponownie",
  },
  agentProtections: {
    title: "Bezpieczeństwo",
    info: "Co agenci na tym komputerze mogą zrobić z innymi agentami i ich ustawieniami. Wszystkie są włączone, chyba że je wyłączysz.",
    items: {
      limitHelperFreedom: {
        title: "Pomocnicy nie mają większej wolności niż ich twórca",
        hint: "Agent nie może uruchomić ani zmienić pomocnika ani tutaj, ani na innym komputerze, dlatego prosi o mniejszą liczbę zatwierdzeń niż agent.",
        warning:
          "Agenci będą mogli uruchamiać pomocników na podłączonych komputerach lub u innych dostawców, którzy działają z mniejszą liczbą zatwierdzeń niż oni. Inne kontrole zatwierdzające Amble pozostają włączone.",
      },
      manageOwnAgentsOnly: {
        title: "Agenci zmieniają tylko swoich pomocników",
        hint: "Agent może zmienić ustawienia siebie i agentów, których uruchomił, a nie innych Twoich czatów.",
        warning:
          "Każdy agent będzie mógł zmienić nazwę i konfigurację innych czatów oraz przenieść je na inne konto lub dostawcę.",
      },
      approveOwnAgentsOnly: {
        title: "Agenci odpowiadają tylko na prośby swoich pomocników",
        hint: "Agent może odpowiadać na prośby o uprawnienia tylko od agentów, których uruchomił i nie może zatwierdzać większej swobody, niż ma.",
        warning:
          "Każdy agent będzie mógł zatwierdzać żądania innych agentów, w tym plany i uprawnienia, które będą obowiązywać przez dłuższy czas.",
      },
      protectOwnerSchedules: {
        title: "Chroń swoje harmonogramy",
        hint: "Agent nie może edytować, wznawiać ani uruchamiać harmonogramu, który wymagałby mniejszej liczby zatwierdzeń niż agent.",
        warning:
          "Agenci będą mogli zmieniać, wznawiać i uruchamiać Twoje harmonogramy, w tym te, które działają bez pytania.",
      },
      protectInternalLabels: {
        title: "Chroń własne etykiety Amble.",
        hint: "Agenci nie mogą zapisywać etykiet, których Amble używa do śledzenia harmonogramów, przełączania kont i tego, kto zaczął kogo.",
        warning:
          "Agenci będą mogli pisać wewnętrzne etykiety Amble, które mogą zmieniać sposób grupowania, ograniczania lub przełączania czatów. Etykiety określające, kto zaczął, kogo są chronione, gdy powyższe ustawienie pomocnika jest włączone.",
      },
    },
    confirm: {
      title: "Wyłączyć tę ochronę?",
      action: "Wyłącz",
    },
    status: {
      loading: "Ładowanie ustawień tego komputera…",
      failed:
        "Nie można odczytać ustawień tego komputera. Połącz się ponownie i spróbuj ponownie.",
      saveFailed:
        "Nie udało się zapisać. Poprzednie ustawienie nadal obowiązuje.",
    },
    retry: "Spróbuj ponownie",
  },
  prRepair: {
    deliveryRejected:
      "Zadanie odrzucone. Twój wybór zostanie zachowany. Sprawdź dostęp, a następnie spróbuj ponownie jawnie.",
    issuesNeedRefresh:
      "Załaduj problemy ponownie przed segregacją. Poprzednia strona jest już nieaktualna.",
    checkAssignment: "Sprawdź zadanie",
    title: "Napraw informację zwrotną",
    agent: "Agent obszaru roboczego",
    chooseAgent: "Wybierz bezczynnego agenta w tym drzewie roboczym.",
    noAgents:
      "Rozpocznij czat w tym obszarze roboczym, a następnie wróć tutaj.",
    fix: "Napraw wybrane opinie",
    open: "Otwórz",
    assigned: "Przydzielony",
    fixProposed: "Zaproponowano poprawkę",
    verified: "Zweryfikowane",
    failed: "nie powiodło się",
    assigning: "Przypisywanie…",
    deliveryUnknown:
      "Przypisanie nie zostało potwierdzone. Otwórz agenta przed podjęciem dalszych działań.",
    turn: "Wiadomość o przypisaniu: {{id}}",
    openAgent: "Otwarty agent",
    source: "Zobacz źródło",
    markProposed: "Zaznacz zaproponowaną poprawkę",
    linkRun: "Sprawdź i połącz uruchomienie testowe",
    reopen: "Otwórz ponownie opinię",
    runHelp:
      "Uruchom testy i sprawdź przetestowaną zawartość w wyniku przeglądu, a następnie połącz tutaj późniejsze uruchomienie.",
    recordedOutcome:
      "Tylko zarejestrowany wynik testu. Przejrzyj komentarze i zdalny CI wymagają osobnego przeglądu; późniejsze zmiany mogą unieważnić ten dowód.",
    openRun: "Otwórz terminal testowy",
    optional: "Przejrzyj i wyślij segregację",
    draftsOnly:
      "Wynikiem są wersje robocze na czacie agenta. Przejrzyj i opublikuj je ręcznie.",
    draftReady:
      "Przydzielono wersję roboczą zadania. Otwórz agenta, aby zobaczyć jego wynik.",
    anotherDraft: "Przygotuj kolejny projekt",
    review: "Przejrzyj to PR",
    loadIssues: "Problemy z ładowaniem",
    loading: "Ładowanie opinii…",
    denied: "Odmowa dostępu.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: Nie można załadować opinii. Odśwież GitHub, aby spróbować ponownie.",
    emptyIssues:
      "Na załadowanej stronie nie znaleziono żadnych otwartych problemów.",
    triage: "Kwestie segregacji",
    revision:
      "Wersja lokalna: {{revision}} · Zdalna świeżość głowicy niezweryfikowana",
    empty: "Brak praktycznych informacji zwrotnych.",
    offline:
      "Offline — wyświetlanie ostatniej znanej opinii. Połącz się, aby przypisać pracę.",
    branchMismatch:
      "Otwórz drzewo robocze PR i odśwież GitHub przed przypisaniem pracy.",
    updateHost:
      "Zaktualizuj Amble na tym komputerze, aby bezpiecznie przypisywać opinie.",
  },
  contextControls: {
    restoreStopped:
      "Przywracanie zatrzymane. Poniższe wersje pochodzą z wcześniejszej recenzji; bieżące pliki mogły ulec zmianie. Zachowaj obie wersje, sprawdź bieżące pliki i wróć do nowej recenzji. (REWIND_REVIEW_REQUIRED)",
    coverage: "Co jest chronione?",
    messageCoverage:
      "Wiadomość Cofnij: zaobserwowany pierwszy plan Claude Zapisz/edytuj zmiany tylko w istniejącym śledzonym źródle. Istniejące wcześniej ręczne zmiany w innych śledzonych plikach pozostają wykluczone i muszą pozostać niezmienione.",
    notCovered:
      "Inni dostawcy, polecenia powłoki, pomocnicy, nieśledzone/nowe/usunięte/połączone/wykluczone pliki, działania zewnętrzne i historia bez zaobserwowanych dowodów nie są objęte chronioną wiadomością Cofnij.",
    editorCoverage:
      "Punkty kontrolne plików: zapisywanie kwalifikujących się edytorów, ręczne kamienie milowe i wstępne przywracanie zawartości u dowolnego dostawcy. Otwórz punkty kontrolne pliku w panelu źródłowym, aby sprawdzić wersje.",
    protection:
      "Nowsze ręczne przywracanie bloków roboczych. Zachowaj obie wersje i porównaj je przed wybraniem edycji; bez wymuszonego nadpisywania.",
    limits:
      "Host lokalny i związany z projektem. Dowody wiadomości: bieżąca sesja, 32 kotwice, 64 edycje/pliki, 128 KiB/plik, 256 KiB podglądu; jednorazowa recenzja wygasa za 2 minuty. Historia edytora: 20 migawek lub 4 MiB/plik.",
  },
  repositoryMemory: {
    initialSave: "Najpierw zapisz",
    scopeLabel: "Zakres pamięci",
    worktree: "To drzewo pracy",
    repository: "To repozytorium",
    off: "Wyłączone",
    scopeHint:
      "Zakres repozytorium udostępnia stabilne decyzje w połączonych drzewach roboczych na tym komputerze. Istniejące wpisy drzewa roboczego pozostają lokalne.",
    offHint:
      "Zapisywanie i przywracanie decyzji są wyłączone. Zapisane wpisy i wersje robocze zostaną zachowane.",
    stableHint:
      "Zapisuj tylko stabilne decyzje lub konwencje dla tego repozytorium. Nie zapisuj sekretów, wersji roboczych ani transkrypcji.",
    unavailable:
      "Pamięć repozytorium jest niedostępna. Sprawdź dostęp do głównej kasy lub wybierz To drzewo robocze.",
    sourceWorktree: "Źródłowe drzewo robocze",
    author: "Agent autora",
    basedOnRevision: "Na podstawie rewizji",
    repositoryRevision: "Wersja odczytu repozytorium",
    superseded:
      "Starsze lub zastąpione lokalnie decyzje pozostają przechowywane: {{total}}.",
  },
  clientErrors: {
    sendToAgent: "Wyślij do agenta",
    sending: "Przesyłka...",
    copyDetails: "Skopiuj szczegóły",
    copied: "Skopiowano szczegóły błędu",
    sent: "Raport o błędach wysłany do agenta",
    draftOpened: "Wybierz model i wyślij raport o błędach",
    unavailable:
      "Żaden agent programisty nie jest dostępny, aby otrzymać ten błąd.",
    fallbackCopied:
      "Agent niedostępny. Zamiast tego skopiowano szczegóły błędu.",
    recovery: {
      interruptedTitle: "Połączenie przerwane",
      revokedTitle: "Ta aplikacja nie jest już Ci udostępniana",
      expiredTitle: "Ta sesja oglądania wygasła",
      accessTitle: "Dostęp nie jest możliwy",
      unsupportedTitle: "To urządzenie nie obsługuje tej aplikacji",
      unavailableTitle: "Aplikacja jest niedostępna",
      launchFailedTitle: "Nie można uruchomić aplikacji",
      unknownTitle: "Połączenie aplikacji nie powiodło się",
      updateRequiredTitle: "Aby kontynuować, zaktualizuj hosta i aplikację",
      interruptedBody:
        "Twoje połączenie zostało przerwane. Połącz się ponownie, aby kontynuować.",
      revokedBody:
        "Ta aplikacja nie jest już Ci udostępniana. Poproś właściciela aplikacji o nowe zaproszenie.",
      expiredBody:
        "Ta sesja oglądania wygasła. Aby kontynuować, poproś właściciela aplikacji o nowe zaproszenie.",
      accessBody:
        "Dostęp nie jest możliwy. Poproś właściciela aplikacji o nowe zaproszenie.",
      unsupportedBody:
        "Amble na tym urządzeniu nie może wyświetlić tej aplikacji. Zaktualizuj Amble tutaj, aby kontynuować.",
      unavailableBody:
        "Aplikacja jest obecnie niedostępna. Sprawdź połączenie i spróbuj ponownie.",
      launchFailedBody:
        "Nie można uruchomić aplikacji. Sprawdź hosta i spróbuj ponownie.",
      updateRequiredBody:
        "Zaktualizuj Amble na tym urządzeniu i hoście, a następnie spróbuj ponownie.",
      unknownBody:
        "Coś poszło nie tak podczas otwierania aplikacji. Sprawdź połączenie i spróbuj ponownie.",
      footerTitle: "Dostęp tylko przez aplikację",
      footerBody:
        "Z aplikacji udostępnionych można korzystać wyłącznie w Amble.",
      reconnect: "Spróbuj połączyć się ponownie",
      reconnecting: "Ponowne łączenie…",
      backToApps: "Wróć do aplikacji",
      useInvitation: "Skorzystaj z zaproszenia",
    },
  },
  phoneAudit: {
    legal: {
      licenses: "Licencje stron trzecich",
      scope:
        "Uwagi dotyczące zidentyfikowanych komponentów. Nie jest to pełny wykaz spakowanych zależności.",
      loading: "Ładowanie powiązanych powiadomień…",
      unavailable:
        "LEGAL_NOTICES_UNAVAILABLE: Nie można przeczytać dołączonych powiadomień.",
      privacy: "Polityka prywatności",
    },
  },
  installSteps: {
    title: "Konfigurowanie {{provider}}",
    retry: "Ponów instalację",
    copy: "Skopiuj szczegóły",
    copied: "Skopiowano",
    cancel: "Anuluj instalację",
    keptProgress:
      "Gotowe stopnie zostają zachowane. Spróbuj ponownie, aby kontynuować.",
    continues: "Amble będzie kontynuować instalację po jej zakończeniu.",
    found:
      "Znaleziono npm {{npm}} (Node.js {{node}}) w {{path}}. Już zainstalowany, więc Amble z niego korzysta.",
    step: {
      computer: "Sprawdzam ten komputer",
      runtime: "Konfigurowanie Node.js i npm",
      provider: "Instalowanie {{provider}}",
      verify: "Sprawdzanie instalacji",
      connect: "Podłączanie {{provider}} do Amble",
      signin: "Zaloguj się do {{provider}}",
      npm: "Sprawdzanie, czy npm jest zainstalowany",
      consent: "Możesz zainstalować Node.js i npm",
    },
    state: {
      pending: "oczekuje",
      active: "W toku",
      done: "Gotowe",
      failed: "nie powiodło się",
      cancelled: "Anulowane",
      waiting: "Potrzebuje twojego OK",
      declined: "Nie zainstalowano",
    },
    detail: {
      computer: "Sprawdzam, czy jest już zainstalowany.",
      runtime:
        "Amble używa własnej kopii Node.js i npm. Twoje nie uległy zmianie.",
      provider: "Pobieranie i instalowanie go. Może to potrwać minutę.",
      verify: "Upewniam się, że się zacznie.",
      connect: "Dodanie go do Amble.",
      signin: "Następnie się zalogujesz.",
      npm: "Szukam Node.js i npm na tym komputerze.",
      consent: "Amble czeka na Twoją odpowiedź poniżej.",
    },
    npmResult: {
      missing: "Nie znaleziono na tym komputerze.",
      tooOld: "Plik Node.js na tym komputerze ({{version}}) jest za stary.",
      unusable: "Znaleziono, ale Amble nie mógł go uruchomić.",
    },
    consent: {
      title: "Zainstalować Node.js i npm dla {{provider}}?",
      missing: "Node.js i npm nie są zainstalowane na tym komputerze.",
      tooOld:
        "Node.js na tym komputerze ({{version}}) jest starszy niż {{minimum}}, którego potrzebuje {{provider}}.",
      unusable: "Amble nie mógł uruchomić Node.js na tym komputerze.",
      what: "Zezwól instaluje prywatną kopię w pamięci Amble. Nic innego na tym komputerze się nie zmienia.",
      expires:
        "Jeśli nie odbierzesz, nic nie zostanie zainstalowane, a instalacja zostanie zatrzymana po kilku minutach.",
      allow: "Zezwól",
      deny: "Nie teraz",
    },
    declined: {
      title: "Nic nie zostało zainstalowane",
      body: "Zdecydowałeś się nie instalować Node.js i npm, więc {{provider}} nie zostało skonfigurowane. Aby kontynuować samodzielnie, zainstaluj Node.js {{minimum}} lub nowszą wersję, a następnie wybierz opcję Ponów instalację.",
      expiredBody:
        "Nie otrzymano żadnej odpowiedzi, więc nic nie zostało zainstalowane. Wybierz opcję Ponów instalację, aby rozpocząć od nowa.",
      commands:
        "Aby samodzielnie zainstalować Node.js, uruchom jedną z poniższych opcji:",
      copyCommands: "Kopiuj polecenia",
      linux: "Na Linux użyj menedżera pakietów lub witryny nodejs.org.",
    },
  },
  productHelp: {
    searchHelp: "Wyszukaj Amble pomoc",
    helpTopics: "Korzystanie z Amble",
    title: "Pomoc i wsparcie",
    faq: "Pomoc / często zadawane pytania",
    faqHint: "Konta, dostęp i podglądy.",
    openFaq: "Otwórz często zadawane pytania",
    closeFaq: "Zamknij często zadawane pytania",
    accountQuestion: "Czy potrzebuję konta Amble?",
    accountAnswer:
      "Pracuj lokalnie i łącz komputery bez konta Amble. Skonfiguruj logowanie dostawcy lub klucze w AI i agentach w Ustawieniach komputera.",
    viewerQuestion: "Co może zrobić przeglądarka działająca tylko w aplikacji?",
    viewerAnswer:
      "Korzystaj z udostępnionych Ci aplikacji. Aby edytować projekt lub porozmawiać na czacie, poproś osobę z pełnym dostępem o dostęp programistyczny.",
    previewQuestion:
      "Dlaczego aplikacja podglądu lub udostępniania jest niedostępna?",
    previewAnswer:
      "Podłącz komputer i postępuj zgodnie ze wskazówkami dotyczącymi konfiguracji podglądu lub ponów próbę. W przypadku braku dostępu zapytaj właściciela aplikacji.",
    shareQuestion: "Czy Share Amble udostępnia mój projekt?",
    shareAnswer:
      "Udostępnia naszą stronę internetową. Aby zaprosić kogoś do wypróbowania Twojej aplikacji, użyj aplikacji Udostępnij w projekcie.",
    walkthrough: "Opcjonalny przewodnik",
    walkthroughHint:
      "Wybierz swój styl pracy, podłącz komputer i skonfiguruj agentów kodujących. Zamknij w dowolnym momencie.",
    walkthroughLoadFailed:
      "Nie udało się wczytać instrukcji. Twoje zapisane połączenia pozostają niezmienione.",
    openGuide: "Otwórz przewodnik",
    offer: "Potrzebujesz instrukcji?",
    rate: "Stawka Amble",
    rateHint: "Otwiera {{store}}.",
    ratingOpened: "Żądano {{store}}. Oceń Amble tam.",
    ratingFailed:
      "Nie można otworzyć {{store}} (LYRE_PRODUCT_RATE_FAILED). Spróbuj ponownie, gdy sklep będzie dostępny.",
    developerNoteTitle: "Notatka od dewelopera",
    developerNote:
      "Amble został stworzony przez jednego programistę, który pracuje nad tym, aby tworzenie stron internetowych i aplikacji było nieco łatwiejsze w podróży. Byłbym wdzięczny za ocenę i komentarze na temat ulepszeń, które chciałbyś zobaczyć.",
    sendComments: "Wyślij komentarze",
    feedbackFailed:
      "Nie można otworzyć Discord (LYRE_PRODUCT_FEEDBACK_FAILED). Sprawdź połączenie i spróbuj ponownie.",
    share: "Udostępnij Amble",
    shareHint: "Udostępnij naszą stronę lub skopiuj wiadomość i link.",
    shareLink: "Udostępnij link",
    copyLink: "Kopiuj link",
    copySearch: "Skopiuj link Amble.",
    shareMessage:
      "Spróbuj Amble pracować nad aplikacjami z agentami AI i wyświetlać ich podgląd na swoich urządzeniach.",
    copied: "Amble wiadomość i link skopiowane.",
    copyFailed:
      "Nie można skopiować (LYRE_PRODUCT_COPY_FAILED). Spróbuj ponownie lub użyj opcji Udostępnij Amble.",
    sharingCancelled: "Udostępnianie anulowane. Nic nie zostało skopiowane.",
    sharingUnavailable:
      "Udostępnianie jest tutaj niedostępne. W Udostępnij Amble wybierz opcję Kopiuj link.",
    sharingOpened:
      "Otwarto arkusz udostępniania. Amble nie może potwierdzić dostawy.",
    sharingFailed:
      "Nie można udostępnić (LYRE_PRODUCT_SHARE_FAILED). Spróbuj ponownie lub wybierz opcję Skopiuj link z udostępniania Amble.",
    overviewTitle: "Jak działa Amble.",
    overviewText:
      "Na Twoim komputerze działa aplikacja. Podłącz swoje urządzenia, aby wprowadzić i wypróbować zmiany.",
    connectTitle: "Podłącz komputer",
    connectDefault:
      "W Projektach wybierz Połącz (Dodaj komputer). Do użytku lokalnego nie jest wymagane konto Amble.",
    selectedComputer: "Twój wybrany komputer",
    connectDeveloper:
      "{{computer}} jest połączone. Następnie wybierz projekt w Projektach.",
    connectViewer:
      "{{computer}} jest połączone. Następnie wybierz udostępnioną aplikację w Projektach.",
    connectOffline:
      "{{computer}} nie jest podłączony. Użyj opcji Połącz w projektach lub w ustawieniach połączenia komputera.",
    projectTitle: "Wybierz projekt w Projektach",
    projectDeveloper:
      "W Projektach wybierz swój komputer i otwórz projekt, do którego masz dostęp, lub wybierz Dodaj projekt.",
    projectViewer:
      "Otwórz udostępnioną aplikację w Projektach. W przypadku edycji poproś osobę z pełnym dostępem o dostęp do projektu.",
    projectOffline:
      "Edycja projektu jest niedostępna. Podłącz komputer, a następnie wybierz projekt w Projektach.",
    chatTitle: "Poproś o zmianę na czacie",
    chatDeveloper:
      "Opisz swoją zmianę na czacie projektu. Wybierz agenta i model, a następnie wyślij. Skonfiguruj agentów w Ustawieniach komputera > AI i agenci.",
    chatViewer:
      "Zmiany w czacie są niedostępne w przypadku dostępu tylko do aplikacji. Poproś osobę z pełnym dostępem o zmiany lub dostęp do projektu.",
    chatOffline: "Podłącz komputer zanim poprosisz o zmianę na czacie.",
    previewTitle: "Wypróbuj aplikację w wersji zapoznawczej",
    previewDeveloper:
      "Wybierz opcję Aplikacja / Wypróbuj tę aplikację, a następnie Rozpocznij podgląd, jeśli jest dostępny. W razie potrzeby postępuj zgodnie ze wskazówkami dotyczącymi konfiguracji lub ponów próbę. Możesz zatrzymać aplikację i agenta oddzielnie.",
    previewViewer:
      "Otwórz udostępnioną aplikację w Projektach. Jeśli jest niedostępny, poproś osobę z pełnym dostępem o jego uruchomienie lub przywrócenie dostępu.",
    previewOffline:
      "Podgląd jest niedostępny. Podłącz komputer, a następnie otwórz aplikację w Projektach.",
    shareAppTitle: "Udostępnij swoją aplikację",
    shareAppDeveloper:
      "Wybierz Udostępnij aplikację w projekcie, zaznacz aplikację i dostęp tylko do aplikacji, a następnie utwórz zaproszenie. Wyślij jego link lub kod QR. Odbiorcy mają pięć minut na realizację; dostęp będzie kontynuowany później. Usuń dostęp do elementów sterujących udostępnianiem. Jeśli jest niedostępny, sprawdź konfigurację podglądu i uprawnienia do udostępniania.",
    shareAppViewer:
      "Poproś osobę z pełnym dostępem o zaproszenie do aplikacji Udostępnij. Dostęp tylko do aplikacji nie umożliwia tworzenia zaproszeń.",
    shareAppOffline:
      "Podłącz komputer, a następnie wybierz opcję Udostępnij aplikację w projekcie, jeśli jest dostępna.",
    computerRowTitle: "Twój komputer obsługuje aplikację",
    computerRowDetail:
      "Twoje pliki projektu i aplikacja pozostają na podłączonym komputerze.",
    phoneRowTitle: "Twój telefon wypróbuje wynik",
    phoneRowDetail:
      "Otwórz i użyj zatwierdzonej wersji zapoznawczej aplikacji.",
    aiRowTitle: "Sztuczna inteligencja to Twój wybór",
    aiRowDetail:
      "Wybierz dostawcę kodowania. Może otrzymywać podpowiedzi i wybraną treść projektu.",
    pace: "Podążaj we własnym tempie.",
    back: "Wstecz",
    closeGuide: "Zamknij przewodnik",
    guideSuffix: "Opis przejścia",
    progress: "Krok {{step}} z {{total}}",
    progressAccessibility: "Krok {{step}} z {{total}}: {{label}}",
    finish: "Zakończ przewodnik",
    next: "Następny krok",
    exitTitle: "Wyjść Amble?",
    exitMessage: "Po ponownym otwarciu będziesz mógł wrócić do pracy Amble.",
    exit: "Wyjście",
  },
  workspaceNotifications: {
    title: "Powiadomienia",
    muted: "Wyciszony",
    loading: "Ładowanie preferencji powiadomień...",
    scope:
      "Ten obszar roboczy na tym urządzeniu. Aktywność pozostaje widoczna w Amble.",
    off: "Powiadomienia są wyłączone.",
    until: "Wyciszony do {{time}}",
    offline:
      "Podłącz ponownie ten komputer, aby zastosować zmiany w powiadomieniach push. Zapisany wybór dotyczy już alertów lokalnych.",
    olderHost:
      "Zaktualizuj Amble na tym komputerze, aby wyciszyć powiadomienia push w obszarze roboczym. Zapisany wybór dotyczy tylko alertów lokalnych.",
    globalOff:
      "Wszystkie alerty dotyczące aktywności są wyłączone w Ustawieniach. Wznowienie tego obszaru roboczego powoduje zachowanie tego ustawienia.",
    resume: "Wznów powiadomienia",
    turnOff: "Wyłącz powiadomienia",
    duration15: "Wycisz na 15 minut",
    duration60: "Wyciszenie na 1 godzinę",
    duration120: "Wycisz na 2 godziny",
    duration480: "Wyciszenie na 8 godzin",
    duration1440: "Wyciszenie na 1 dzień",
  },
  projectContext: {
    compatibility: {
      title: "Zgodność projektu",
      scope: "Sprawdza {{project}} w tym obszarze roboczym.",
      explanation:
        "Przed kontynuowaniem współpracy z innym agentem zapoznaj się z istniejącymi instrukcjami, zasadami, umiejętnościami i konfiguracją.",
      scan: "Sprawdź zgodność projektu",
      scanning: "Sprawdzam pliki projektu…",
      refresh: "Sprawdź ponownie",
      unavailable: "Połącz się z tym komputerem, aby sprawdzić pliki projektu.",
      missingWorkspace: "Wybierz obszar roboczy, aby sprawdzić pliki projektu.",
      selectedProvider: "Wybrane oprogramowanie agenta",
      providerUnknown: "Dostawca nie został zgłoszony",
      providerReady: "Gotowy na nowe sesje",
      providerNotInstalled: "Nie zainstalowano na tym komputerze",
      providerDisabled: "Wyłączone na tym komputerze",
      providerUnavailable: "Obecnie niedostępne",
      providerUnreported: "Gotowość nie zgłoszona",
      toolsSupported:
        "Obsługiwane narzędzia zewnętrzne; połączenie i ładowanie nie są tutaj zgłaszane.",
      toolsUnsupported:
        "Ten dostawca nie zgłasza żadnego zewnętrznego wsparcia narzędziowego MCP.",
      toolsUnknown: "Nie zgłoszono obsługi narzędzi zewnętrznych.",
      model: "Model sesji: {{model}}",
      mode: "Tryb sesji: {{mode}}",
      version: "Zainstalowana wersja nie została zgłoszona.",
      filesTitle: "Znaleziono w tym obszarze roboczym",
      found: "Znaleziono · Zakres obszaru roboczego",
      instructions: "Instrukcje",
      rules: "Zasady",
      skills: "Umiejętność",
      commands: "Polecenie",
      agents: "Definicja agenta",
      configuration: "Konfiguracja",
      shared: "Udostępnione pliki agenta",
      claude: "Claude plików",
      codex: "Codex plików",
      opencode: "OpenCode plików",
      rowDetail: "{{kind}} · {{origin}} · {{scope}}",
      workspace: "Obszar roboczy",
      open: "Otwórz plik",
      openNamed: "Otwórz {{path}}",
      empty:
        "W zaznaczonych lokalizacjach nie znaleziono obsługiwanych plików konfiguracyjnych.",
      notChecked:
        "Niezaznaczone: {{path}}. Odmówiono dostępu lub katalog był niedostępny. (COMPATIBILITY_DIRECTORY_UNAVAILABLE)",
      incomplete:
        "Ta kontrola osiągnęła swój limit. Mogą istnieć inne pliki; użyj plików, aby sprawdzić więcej.",
      stale:
        "Poprzednia kontrola. Sprawdź ponownie po ponownym połączeniu lub powrocie do tego obszaru roboczego.",
      loaded: "Nie zgłoszono ładowania środowiska wykonawczego",
      loadedHint:
        "Znalezienie pliku nie potwierdza, że ​​ta sesja go załadowała. Wersje dostawców, import instrukcji, wykluczenia i ustawienia konta mogą zmieniać używane metody.",
      boundary:
        "Sprawdza nazwy plików tylko w tym obszarze roboczym i znanych folderach agentów. Ustawienia użytkownika, komputera i folderu nadrzędnego nie są sprawdzane. Nic nie jest kopiowane, włączane ani uruchamiane.",
      tools: "Zarządzaj narzędziami",
      software: "Oprogramowanie agenta",
    },
    title: "Kontekst projektu",
    references: "Referencje",
    connections: "Znajomości",
    compatibilityTab: "Zgodność",
    applied: "Referencje dodane do wersji roboczej konwersacji.",
    applyFailed:
      "Nie można dodać odnośników. Twoje zapisane referencje pozostają dostępne.",
    close: "Zamknij",
    tabHelp: {
      references:
        "Zapisz uwagi do projektu, łącza i odniesienia do plików projektu na tym urządzeniu, a następnie wybierz, co dodać do żądania.",
      connections:
        "Skonfiguruj narzędzia zewnętrzne dla tego komputera. Zarządzaj pełną listą w Ustawieniach > Sztuczna inteligencja i agenci > Narzędzia.",
      compatibility:
        "Przed użyciem innego agenta sprawdź ten obszar roboczy, aby uzyskać instrukcje, reguły i konfigurację agenta. Znalezione pliki nie dowodzą, że zostały załadowane.",
      memory:
        "Zapisz opis projektu i sprawdzone decyzje, a następnie wybierz, co dodać do wniosku.",
      knowledge:
        "Wybierz dokumenty projektu, wyszukaj ich tekst i dodaj cytowane fragmenty do wniosku.",
      semantic:
        "Wyszukaj zaindeksowane źródło projektu według znaczenia lub dokładnego tekstu. Wymagana jest lokalna konfiguracja osadzania i jawne indeksowanie.",
      inspect:
        "Sprawdź zgłoszony kontekst i szczegóły czasu działania wybranej konwersacji. Dostępne również z poziomu miernika kontekstu.",
      automation:
        "Przygotuj edytowalne przepisy na żądania i zapisane wstępne ustawienia recenzji. Dodanie jednego do żądania nie powoduje jego uruchomienia.",
    },
  },
  designContext: {
    applying: "Dodawanie odniesień do wersji roboczej…",
    title: "Referencje projektowe",
    scope: "Zapisano na tym urządzeniu przez {{project}}",
    loading: "Ładowanie referencji…",
    loadFailed:
      "Nie można odczytać zapisanych referencji. Spróbuj ponownie bez ich zmiany.",
    saveFailed:
      "Nie można zapisać odnośników. Twoje zmiany pozostaną tutaj; spróbuj ponownie zapisać.",
    retry: "Spróbuj ponownie",
    emptyTitle: "Nie ma jeszcze żadnych referencji",
    empty:
      "Przechowuj zatwierdzone uwagi do projektu, łącza i zasoby projektu razem. Dodaj odniesienie do ponownego użycia w swoich żądaniach.",
    selectionHint:
      "Wybierz zapisane referencje, aby dodać je do następnego zapytania.",
    useAction: "Dodaj do prośby",
    name: "Nazwa",
    fileHint:
      "Użyj ścieżki związanej z projektem, takiej jak design/logo.png. Dostępność i dostęp do plików są sprawdzane, gdy agent je odczytuje.",
    approvalHint:
      "Przejrzyj tę treść przed zapisaniem. Zapisane referencje dodawane są dopiero po ich wybraniu; nie zmieniają instrukcji agenta.",
    approve: "Zatwierdź to odniesienie",
    approved: "Referencje zatwierdzone",
    select: "Wybierz {{title}}",
    deselect: "Odznacz {{title}}",
    selected: "Wybrany",
    selectAction: "Wybierać",
    edit: "Edycja",
    remove: "Usuń",
    removeTitle: "Usunąć odniesienie do projektu?",
    removeBody:
      "Spowoduje to usunięcie zapisanego odniesienia z tego urządzenia. Pliki projektu i istniejące wersje robocze konwersacji zostaną zachowane.",
    save: "Zapisz odniesienie",
    cancel: "Anuluj",
    use_one: "Dodaj {{count}} odwołanie do żądania",
    use_other: "Dodaj {{count}} referencje do żądania",
    add: {
      note: "Dodaj notatkę",
      link: "Dodaj link",
      file: "Dodaj zasób projektu",
    },
    kinds: {
      note: "Uwaga projektowa",
      link: "Link referencyjny",
      file: "Plik projektu lub zasób",
    },
    values: {
      note: "Uwagi projektowe",
      link: "HTTPS link referencyjny",
      file: "Ścieżka w tym projekcie",
    },
    errors: {
      titleRequired: "Wpisz nazwę.",
      valueRequired: "Wprowadź treść referencyjną.",
      invalidLink:
        "Wprowadź łącze HTTPS bez wbudowanej nazwy użytkownika i hasła.",
      invalidPath:
        "Wprowadź względną ścieżkę projektu bez segmentów folderu nadrzędnego.",
      tooLong: "Skróć to odniesienie.",
      approvalRequired:
        "Przejrzyj i zatwierdź to odniesienie przed zapisaniem.",
      limitReached:
        "Zachowaj do 40 referencji na projekt. Edytuj lub usuń istniejący.",
    },
  },
  activity: {
    sectionNeedsInput: "Potrzebuje Twojego wkładu",
    clearNotifications: "Wyczyść powiadomienia",
    clearNotificationsFailed:
      "Nie udało się wyczyścić powiadomień. Spróbuj ponownie.",
    sectionReady: "Gotowy do przeglądu",
    title: "Działalność",
    subtitle: "Na wybranych komputerach",
    headline: {
      needs_one: "{{count}} potrzebuje cię",
      needs_other: "{{count}} potrzebuję cię",
      clear: "Nic cię teraz nie potrzebuje",
      review_one: "{{count}} gotowy do sprawdzenia",
      review_other: "{{count}} gotowy do sprawdzenia",
      working_one: "{{count}} działa",
      working_other: "{{count}} działa",
      scope: "na wybranych komputerach",
    },
    sectionWorking: "W trakcie",
    loading: "Sprawdzam komputery…",
    offline:
      "Wybrany komputer jest w trybie offline. Pokazuję to, co ostatnio widziałeś.",
    noHosts: "Podłącz komputer, aby zobaczyć aktywność.",
    stale:
      "Ten komputer jest offline. Wyświetlanie ostatniej znanej aktywności.",
    pending_one: "{{count}} żądanie oczekujące",
    pending_other: "{{count}} żądania oczekujące",
    tasks: "{{completed}}/{{total}} zadania",
    liveWire: {
      title: "Przewód pod napięciem",
      cacheNotice:
        "Bieżące zadania i zadania oraz zdarzenia koordynacyjne zapisane w pamięci podręcznej na tym urządzeniu. Otwórz rozmowę, aby zobaczyć jej pełną historię.",
      empty:
        "Brak wydarzeń koordynacyjnych i przypisanych zadań w tym zakresie.",
      open: "Otwarta rozmowa: {{title}}",
      kind: {
        task: "Zadanie",
        message: "Wiadomość agenta",
        handoff: "Przekazanie",
        assignment: "Zadanie",
      },
      status: {
        in_progress: "W toku",
        pending: "Aż do",
        completed: "Ukończone",
        running: "W trakcie",
        idle: "Bezczynny",
        initializing: "Uruchamianie",
        error: "nie powiodło się",
        failed: "nie powiodło się",
        canceled: "Odwołany",
        closed: "Zamknięte",
        executing: "W toku",
      },
    },
    filter: {
      workspace: "Obszar roboczy: {{name}}",
      allWorkspaces: "Wszystkie obszary robocze",
      selectedWorkspace: "Wybrany obszar roboczy",
      project: "Projekt",
      allComputers: "Wszystkie komputery",
      noMatch: "Brak pasującej aktywności",
      noMatchScope: "Brak aktywności na {{computer}} w {{project}}",
      showAllComputers: "Pokaż wszystkie komputery",
      noMatchBody:
        "Nie ma tu nic dla tego komputera lub projektu. Wyczyść filtry, aby zobaczyć całą aktywność.",
      allProjects: "Wszystkie projekty",
      clear: "Wyczyść filtry",
      overview: "Przegląd",
      needsAttention: "Wymaga uwagi",
      working: "W trakcie",
    },
    state: {
      needsInput: "Potrzebuje Twojego wkładu",
      failed: "nie powiodło się",
      ready: "W gotowości",
      running: "W trakcie",
    },
    action: {
      respond: "Reagować",
      review: "Przegląd",
      open: "Otwórz",
    },
    upcoming: {
      title: "Nadchodzące",
      manage: "Zarządzaj harmonogramami",
      empty: "Brak nadchodzących harmonogramów",
    },
    empty: {
      title: "Wszyscy jesteście zajęci",
      overview:
        "Nic nie wymaga uwagi i nic nie działa. Lista działań jest jasna.",
      needsAttention: "Nic nie wymaga teraz Twojego wkładu.",
      working: "Żaden agent w tej chwili nie pracuje.",
    },
  },
  modelDiscovery: {
    title: "Znajdź serwery w tej sieci",
    description:
      "Przeszukaj ten komputer i jego sieć lokalną w poszukiwaniu serwerów modelowych, które już uruchomiłeś. Nic nie jest zapisywane automatycznie.",
    search: "Przeszukaj tę sieć",
    searchingAction: "Badawczy…",
    scanAgain: "Zeskanuj ponownie",
    searching: "Przeszukiwanie tej sieci...",
    searchingHint:
      "Poszukuję serwerów Ollama, LM Studio i innych lokalnych serwerów modelowych.",
    resultsTitle: "Znaleziono {{count}} serwery",
    modelCount: "{{count}} modele",
    scannedHosts: "Sprawdzono {{count}} adresy",
    emptyTitle: "Nie znaleziono serwerów modelowych",
    emptyDescription:
      "Upewnij się, że serwer Twojego modelu działa i że to urządzenie znajduje się w tej samej sieci.",
    errorTitle: "Nie mogliśmy przeszukać tej sieci",
    errorDescription: "Połącz się ponownie z hostem i spróbuj ponownie.",
    localScanFailed:
      "Odświeżanie modelu lokalnego nie powiodło się. Wyniki sieci są nadal dostępne.",
    timeoutTitle: "Poszukiwania przerwano wcześniej",
    timeoutDescription:
      "Niektórzy gospodarze nie odpowiedzieli na czas. Spróbuj ponownie.",
    truncated: "Niektóre wyniki zostały ukryte, aby lista była ograniczona.",
    use: "Łączyć",
    useAccessibility: "Połącz się z {{address}}",
    location: {
      computer: "Ten komputer",
      network: "W sieci",
    },
    source: {
      loopback: "ten komputer",
      lan: "skanowanie sieci",
      "local-hostname": "nazwa lokalna",
      mdns: "mDNS",
    },
    status: {
      reachable: "Osiągalny",
      "authentication-required": "Wymagane logowanie",
      "discovery-unavailable": "Brak katalogu",
    },
  },
  sessionLinks: {
    visibleMessages: "Wybrane widoczne wiadomości",
    browserLink: "Link do przeglądarki",
    chooseHint:
      "Podgląd wybranych widocznych wiadomości przed utworzeniem łącza w przeglądarce. Podczas podglądu nic nie jest przesyłane.",
    accessTitle: "Dostęp do linku",
    accessEffect:
      "Każda osoba posiadająca łącze może czytać i kopiować wybraną migawkę do czasu jej wygaśnięcia lub jej odwołania. Jest on przechowywany na Twoim koncie Amble i pozostaje dostępny, gdy komputer jest offline. Przed utworzeniem łącza przejrzyj inne poufne informacje.",
    excluded:
      "Udostępniane są tylko wybrane widoczne wiadomości. Narzędzia, rozumowanie, pliki, obrazy i dostęp do komputera są wyłączone.",
    oneHour: "1 godzina",
    oneDay: "1 dzień",
    sevenDays: "7 dni",
    expires: "Wygasa {{time}}",
    open: "Otwórz łącze",
    manage: "Zarządzaj swoimi linkami",
    refresh: "Odśwież linki",
    notLoaded: "Linki nie zostały załadowane.",
    empty: "Brak aktywnych linków.",
    revoke: "Unieważnij link",
    viewerTitle: "Wspólna rozmowa",
    viewerScope:
      "Wybrana migawka tylko do odczytu. Nie jest przyznawany dostęp do komputera ani projektu.",
    loading: "Ładowanie rozmowy…",
    unavailable:
      "Ten link jest nieprawidłowy, wygasł, unieważniony lub niedostępny. Poproś nadawcę o nowy link lub odśwież, aby sprawdzić połączenie.",
    refreshViewer: "Odśwież rozmowę",
    partial:
      "To jest częściowa rozmowa. Uwzględniane są tylko wiadomości wybrane przez nadawcę.",
    user: "Użytkownik",
    assistant: "Asystent",
    copy: "Kopiuj link",
    create: "Utwórz łącze",
    copied: "Link skopiowany.",
    selectedPreview: "Wybrany zrzut ekranu",
  },
  taskConnections: {
    title: "Połącz swoją pracę",
    scope:
      "Narzędzia dla nowych agentów na {{computer}}. Działający agenci zachowują swoje obecne narzędzia.",
    allTools: "Wszystkie narzędzia",
    configured:
      "Skonfigurowano na tym komputerze. Uwierzytelnianie i dostępność są sprawdzane podczas łączenia się agenta.",
    review: "Przejrzyj konfigurację",
    setUp: "Skonfiguruj tryb tylko do odczytu",
    useConnections: "Użyj Połączeń",
    eligibility: "Sprawdź kwalifikowalność",
    guide: "Przewodnik konfiguracji",
    states: {
      loading: "Ładowanie narzędzi tego komputera…",
      offline: "Podłącz ten komputer, aby zobaczyć zapisane narzędzia.",
      olderHost: "Zaktualizuj ten komputer, aby zarządzać narzędziami.",
      denied: "Zarządzanie narzędziami wymaga dostępu do ustawień komputera.",
      error:
        "Nie można załadować narzędzi. Otwórz Wszystkie narzędzia, aby spróbować ponownie.",
    },
    descriptions: {
      github: "Repozytoria, problemy, żądania ściągnięcia i kontrole.",
      linear: "Zagadnienie i kontekst projektu.",
      figma: "Kontekst projektu z zatwierdzonych plików Figma.",
    },
    requirements: {
      github:
        "Wymaga tokena GitHub lub przepływu OAuth obsługiwanego przez dostawcę.",
      linear:
        "Wymaga klucza Linear API lub przepływu OAuth obsługiwanego przez dostawcę.",
      figma:
        "Figma wymaga zatwierdzonego przez katalog MCP klienta, uprawnionego dostępu do konta i uwierzytelnienia. Amble Kwalifikowalność klienta jest niezweryfikowana.",
    },
  },
  botsComputerPane: {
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
  computerUseBots: {
    title: "Bots na tym komputerze",
    hint: "Bots z połączonymi kontami nie może korzystać z narzędzi do obsługi komputera na tym komputerze, chyba że je włączysz. Inne Bots skorzystaj z przełącznika powyżej. Włączony Bot może korzystać tylko z dozwolonych aplikacji; Amble sam i jego karty akceptacji są zawsze odrzucane.",
    computerOff:
      "Korzystanie z komputera jest wyłączone, więc te przełączniki jeszcze nie działają.",
    empty: "Nie Bot z podłączonymi kontami na tym komputerze.",
    loading: "Ładowanie Bots...",
    failed:
      "Nie można załadować Bots. Spróbuj ponownie lub zaktualizuj Amble na tym komputerze.",
    saveFailed:
      "Nie udało się zapisać. Przełączniki pokazują, co zostało zapisane.",
    retry: "Spróbuj ponownie",
    unnamed: "Bez nazwy Bot {{id}}",
    confirmTitle: "Zezwolić {{name}} na korzystanie z tego komputera?",
    confirmMessage:
      "To Bot odczytuje zawartość z połączonych kont i będzie mogło klikać i pisać tak jak Ty, tylko w dozwolonych aplikacjach. Sam Amble i jego monity o zatwierdzenie nigdy nie mogą być kontrolowane, a wyłączenie Bot wycofuje już otwarte żądanie. Dozwolona przeglądarka może uzyskać dostęp do dowolnej witryny. Nie ma jeszcze przycisku Przejmij. Wyłączenie powoduje odrzucenie późniejszych połączeń z komputerem; jeden już uruchomiony kończy się.",
    confirmAction: "Włączać",
  },
  botsApprovalCard: {
    eyebrow: "Prośba o zatwierdzenie",
    title: "Bot chce użyć {{tool}} na {{server}}",
    expires: "Wygasa {{time}}",
    details: "Dokładne szczegóły",
    kind: {
      pay: "Płaci lub przekazuje pieniądze",
      delete: "Usuwa coś",
      send: "Wysyła do innych osób",
      share: "Udostępnia innym osobom",
      post: "Publikuje lub publikuje posty",
      credential_change: "Zmienia ustawienia logowania lub zabezpieczeń",
    },
    answer: {
      once: "Pozwól raz",
      conversation: "Pozwól na tę rozmowę",
      conversationHint:
        "Bot robi to teraz i wykonuje tę samą czynność ponownie w tej rozmowie, bez pytania.",
      always: "Zawsze pozwalaj tutaj",
      alwaysHint:
        "Bot robi to teraz i od tej chwili wykonuje tę samą czynność bez pytania. Aby to zatrzymać, zmień to narzędzie w ustawieniach Bots.",
      deny: "Zaprzeczyć",
      more: "Więcej możliwości wyboru",
    },
    state: {
      checking: "Sprawdzam to żądanie",
      offline:
        "Komputer jest w trybie offline, dlatego nie można tutaj odpowiedzieć na to żądanie. Czeka na Ciebie w ustawieniach Bots.",
      failed: "Nie można wyświetlić tego żądania ({{code}}).",
      allowedOnce: "Dozwolone raz",
      allowedConversation: "Zezwolono na tę rozmowę",
      allowedAlways: "Zawsze dozwolone",
      denied: "Zaprzeczony",
      expired: "Ta prośba wygasła, zanim została udzielona odpowiedź.",
      settled: "Ta prośba nie oczekuje już na odpowiedź.",
      done: "Pobiegło.",
      unknown:
        "Zaczęło się, ale Amble nie potrafi powiedzieć, czy się skończyło. Nie został ponownie uruchomiony.",
      notDone: "Aplikacja zgłosiła błąd.",
    },
    askAgain: "Zapytaj agenta ponownie",
    askedAgain: "Zapytał agenta",
  },
  botsHandoffCard: {
    eyebrow: "Zmiana danych uwierzytelniających",
    title: "Bot nie może zmienić loginu w {{host}}",
    titleNoHost: "Bot nie może zmienić loginu w tej witrynie",
    body: "Zrób to sam w przeglądarce, a następnie powiedz Bot, co się stało. Bot nigdy nie wpisuje hasła ani kodu zabezpieczającego.",
    did: "Zrobiłem to sam",
    decline: "Nie rób tego",
    sent: "Powiedziałem Bot",
    failed:
      "Nie można było powiedzieć Bot ({{code}}). Spróbuj ponownie na czacie.",
  },
  botsStanding: {
    autoReview: {
      title: "Automatyczna recenzja",
      hint: "Inteligentny przegląd pozwala wybranemu modelowi odpowiedzieć na Bot akcję, o którą w przeciwnym razie byś się zapytał. Dotyczy każdego Bot na tym komputerze. Może zatwierdzić tylko akcję niskiego ryzyka dla tej akcji, odrzucić niebezpieczną lub wysłać do ciebie niepewną. Nigdy nie widzi haseł, plików cookie, tokenów, plików ani wpisanych sekretów. Jest to wygoda, a nie granica bezpieczeństwa, a osoba kontrolująca konto tego komputera może przepisać jego dziennik.",
      manual: "Ręczny",
      manualHint:
        "Każde działanie cię o to prosi. To jest ustawienie domyślne.",
      smart: "Inteligentny",
      warningGeneral:
        "Zatwierdzenie odpowiada na jedną akcję. Model może być błędny, a automatyczna decyzja nie stanowi granicy bezpieczeństwa. Każda automatyczna decyzja jest zapisywana w dzienniku na tym komputerze, zanim zacznie obowiązywać; ktoś, kto kontroluje konto tego komputera, mógłby przepisać ten dziennik.",
      warningSmart:
        "Inteligentny przegląd wykorzystuje model do oceny ryzyka. Działania o niskim ryzyku są automatycznie zatwierdzane tylko w przypadku tych działań. Naprawdę niebezpieczne działania są automatycznie odrzucane. Niepewne przypadki są eskalowane do monitu ręcznego. Pieniądze, dane uwierzytelniające, usuwanie, wysyłanie, udostępnianie i publikowanie zawsze Cię o to proszą i nigdy nie docierają do modelu. Zamiast tego pojawi się komunikat o błędzie, przekroczeniu limitu czasu lub niejasnej odpowiedzi.",
      chainBad:
        "Dziennik decyzji nie został sprawdzony, więc automatyczna recenzja nie będzie działać, a Bot zadaje pytanie za każdym razem. ({{code}})",
      modelHint:
        "Wybierz jeden z samodzielnie skonfigurowanych modeli. Nic nie jest wysyłane do dostawcy, którego nie skonfigurowałeś.",
      noModels:
        "Żaden skonfigurowany dostawca nie jest gotowy. Najpierw skonfiguruj je w Ustawieniach → AI i agenci.",
      guidanceLabel: "Wskazówki dla recenzenta",
      guidanceHint:
        "Powiedz, do czego Twoja organizacja potrzebuje danej osoby lub co jest rutyną. Wbudowane bezpieczeństwo nadal jest na pierwszym miejscu. Sprawdź to przed zapisaniem.",
      checkGuidance: "Sprawdź wskazówki",
      saveGuidance: "Zapisz wskazówki",
      guidanceSaved: "Wskazówki zapisane.",
      guidanceOk:
        "Czyta się jako wskazówki. Wbudowane bezpieczeństwo nadal jest na pierwszym miejscu.",
      guidanceRefused: "To nie zostanie zapisane. {{reason}}",
      ackHint:
        "Włączenie powoduje zapisanie następującego zdania: wybrany model może pozwolić na zwykłe działania, może uniemożliwić wykonanie niebezpiecznego działania, każda decyzja jest rejestrowana, a każdy błąd, przekroczenie limitu czasu lub niejasna odpowiedź powoduje pytanie.",
      turnOn: "Włącz inteligentną recenzję",
      turnedOn:
        "Włączony. Działa tylko wtedy, gdy recenzent odpowie, a decyzja zostanie odnotowana; w przeciwnym razie zapyta.",
      on: "Włączone: {{provider}} · {{model}}",
      turnOff: "Wyłącz inteligentną recenzję",
      turnedOff: "Wyłączony. Zapyta cię ponownie.",
      killAll: "Wyłącz wszędzie",
      killed: "Wyłączone dla każdego Bot na tym komputerze.",
      failed: "Nie można tego zmienić ({{code}}).",
      replayTitle: "Sprawdź najnowsze decyzje",
      replayHint:
        "Uruchamia recenzenta z bieżącymi wskazówkami dotyczącymi ostatnich 25 decyzji, na które odpowiedziałeś. Daje to do 25 wywołań modeli, po jednym dla każdego. Nic nie jest zapisane.",
      replayRun: "Sprawdź najnowsze decyzje",
      replayDone: "Test zakończony.",
      replaySummary:
        "Zgadzam się z Tobą w dniu {{agreed}} z {{reviewed}}. Przepuściłoby {{letThrough}}, któremu zaprzeczyłeś, zaprzeczyło {{denied}}, na które pozwoliłeś, i zapytało o {{asked}}, na które pozwoliłeś. {{unreviewed}} nie miał użytecznej odpowiedzi.",
      replayNone: "Brak jeszcze decyzji do przetestowania.",
      replayRow:
        "{{summary}} — ty: {{owner}}; recenzent: {{would}}. {{reason}}",
      replayOwnerAllow: "dozwolony",
      replayOwnerDeny: "zaprzeczony",
      replayWouldProceed: "pobiegłby",
      replayWouldDeny: "zaprzeczyłby",
      replayWouldAsk: "zapytałby",
      recentTitle: "Ostatnie decyzje",
      recentNone: "Jeszcze żaden.",
      recent: {
        allow: "{{time}}: pobiegł bez pytania. {{reason}}",
        deny: "{{time}}: odrzucono bez pytania. {{reason}}",
        ask: "{{time}}: zapytałem cię. {{reason}}",
        error: "{{time}}: recenzent nie powiódł się. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "Włączone",
        disabled: "wyłączony",
        killed: "wszędzie wyłączone",
        guidance: "wytyczne uległy zmianie",
      },
    },
    list: {
      title: "Dozwolone bez pytania",
      hint: "Te akcje są uruchamiane bez uprzedniego pytania. Wyłącz jedno, a Bot zapyta ponownie następnym razem.",
      empty: "Nic nie jest dozwolone bez prośby o to Bot.",
      scope: {
        conversation: "Do tej rozmowy",
        always: "Zawsze tutaj",
      },
      kind: {
        delete: "Usuwanie",
        send: "Wysyłanie do innych osób",
        post: "Publikowanie lub publikowanie",
      },
      lastUsed: "Ostatnio używane {{time}}",
      neverUsed: "Jeszcze nie używany",
      reference: "Uruchom odwołanie do audytu {{ref}}",
      turnOff: "Wyłącz",
      turnOffFor: "Wyłącz {{scope}} dla {{tool}}",
      turningOff: "Wyłączanie",
      turnedOff: "Wyłączony. Następnym razem Bot pyta pierwszy.",
      unavailable:
        "Nie można odczytać listy dozwolonych działań. Dopóki nie będzie to możliwe, każde działanie najpierw prosi. ({{code}})",
      failed: "Nie można tego wyłączyć ({{code}}). Jest to nadal dozwolone.",
      denied:
        "Tylko właściciel może zmienić to, co jest dozwolone, bez pytania.",
      otherTools: "Inne narzędzia",
    },
    whatIf: {
      title: "A co jeśli",
      hint: "Opisz jedną akcję, aby zobaczyć wszystkie elementy sterujące, które spełnia. Nic nie jest otwierane.",
      address: "Adres strony",
      label: "Tekst przycisku lub pola (opcjonalnie)",
      stepLabel: "Krok",
      step: {
        navigate: "Otwórz stronę",
        click: "Trzask",
        type: "Typ",
      },
      run: "Pokaż odpowiedź",
      checking: "Sprawdzanie…",
      failed: "Nie udało się sprawdzić. {{code}}",
      unsupported: "Jeszcze niedostępne na tym komputerze. Zaktualizuj to.",
      verdict: {
        runs: "Działałby bez pytania.",
        asks: "Najpierw zapytałoby ciebie.",
        blocked: "Twoje zasady by to zablokowały.",
        owner_does_it: "To pozostałoby tobie.",
        never: "To nigdy nie jest dozwolone.",
      },
      control: {
        never_allowed: "Ustalone limity",
        sign_in: "Logowania i hasła",
        rules: "Zasady Twojej witryny",
        always_ask: "Działania, które zawsze pytają",
        ask_first: "Pytaj przed każdym działaniem",
      },
      result: {
        passes: "Przechodzi",
        asks: "Pyta cię",
        stops: "Zatrzymuje to",
        not_reached: "Nie osiągnięto",
      },
      rule: "Reguła {{n}}",
      limit:
        "Zapisana opcja Zawsze zezwalaj na odpowiedź lub automatyczna recenzja może odpowiedzieć na krok, w którym pojawia się pytanie.",
    },
    rulesCheck: {
      covers:
        "Wybierz witryny, które mogą być otwierane i wykorzystywane przez działania komputera tego Bot. Reguły blokowe wygrywają. Zwykłe narzędzia przeglądarki, pliki do pobrania, przesłania, polecenia i pliki nie są uwzględnione.",
      notSetUp:
        "Na tym komputerze nie zapisano żadnych zapisów tego czatu jako tego Bot, więc nie można jeszcze dla niego ustawić reguł. Rozpocznij nowy czat z tym Bot na tym komputerze, a następnie spróbuj ponownie. ({{code}})",
      title: "Wypróbuj witrynę",
      hint: "Zobacz, co te reguły zrobią ze stroną, zanim Bot spróbuje tego zrobić. Nic nie jest otwierane.",
      address: "Adres witryny",
      kindLabel: "Co by zrobił Bot.",
      kind: {
        navigate: "Otwórz stronę",
        interact: "Kliknij lub wpisz na stronie",
      },
      run: "Sprawdzać",
      checking: "Kontrola",
      usingDraft: "Korzystanie z niezapisanych zmian.",
      usingSaved: "Korzystanie z zapisanych reguł.",
      fixRules: "Napraw powyższe zasady, aby je sprawdzić.",
      allowed: "Dozwolony",
      blocked: "Zablokowany",
      byRule: "Reguła {{n}} decyduje: {{pattern}}",
      byDefault:
        "Żadna reguła nie pasuje do tej witryny, dlatego obowiązuje ustawienie dla niedopasowanych witryn.",
      notAddress:
        "To nie jest adres internetowy, który może otworzyć Bot. Musi zaczynać się od http:// lub https://, i jest blokowany, gdy istnieją jakiekolwiek reguły.",
      previewNote:
        "Pytasz także przed każdą akcją, więc to będzie czekać na Twoją akceptację.",
      failed: "Sprawdzanie nie mogło zostać przeprowadzone ({{code}}).",
      unavailable:
        "Na tym komputerze nie można jeszcze edytować reguł komputera. Zaktualizuj Amble, aby z nich skorzystać.",
    },
  },
  workspaceCleanup: {
    reasonBotRun: "Bot biegnij",
    reasonAutomationRun: "Zaplanuj bieg",
  },
  botsPets: {
    look: {
      title: "Jak Bots wygląda",
      hint: "Jedno spojrzenie na każde Bot na tym urządzeniu. Bot trzyma swojego zwierzaka i podnosi go, gdy jego wygląd to Pet.",
      pet: "Zwierzak domowy",
      petHint: "Każde Bot pokazuje swojego zwierzaka lub postać.",
      orb: "Kula",
      orbHint:
        "Każde Bot przedstawia kolorową kulę, która pozostaje taka sama dla tej Bot.",
      unknown:
        "Wygląd zapisany przez inną wersję Amble nie jest tutaj dostępny. Bots pokazuj jako zwierzak, dopóki go nie wybierzesz.",
      pickerNote:
        "Bots są wyświetlane jako kule na tym urządzeniu. Ten zwierzak pojawia się, gdy jego wygląd jest ustawiony na Zwierzę w ustawieniach Bots.",
    },
    roster: {
      show: "Pokaż {{name}}. {{status}}",
      showPlain: "Pokaż {{name}}",
      current: "Aktualny bot",
      teamChats: "Czaty zespołowe",
      yourBots: "Twoje Bots",
    },
  },
  chatHistory: {
    open: "Otwórz załącznik historii czatów",
    title: "Historia czatów",
    snapshot:
      "Oryginalna rozmowa nie jest już dostępna. Wyświetlam kopię zapisaną z tą wiadomością.",
    unavailable: "Ta historia czatów nie jest już dostępna.",
  },
  botsPersonMemory: {
    title: "Udostępnione wszystkim Twoim Bots",
    hint: "Dodane przez Ciebie fakty są udostępniane wszystkim Twoim Bots na tym komputerze. Fakty, o których Bot dowiadujemy się podczas pracy, pozostają z tym Bot.",
    computer: "Na {{name}}",
    add: "Zapamiętaj fakt",
    fieldLabel: "Fakt",
    fieldHint:
      "Podawany każdemu Bot na początku nowej rozmowy. Starsze rozmowy zachowują to, co miały.",
    save: "Zapisz",
    cancel: "Anuluj",
    edit: "Edycja",
    forget: "Zapomnij",
    use: "Wykorzystaj ten fakt: {{fact}}",
    sourceOwner: "Dodane przez Ciebie",
    sourceBot: "Odebrany przez Bot",
    shared: "Wspólny",
    paused: "Wstrzymane",
    count: "{{count}} z {{limit}} faktów",
    loading: "Ładowanie udostępnionych faktów…",
    empty:
      "Nie ma jeszcze żadnych wspólnych faktów. Dodaj jeden z Zapamiętaj fakt.",
    unavailable:
      "Udostępniane fakty są niedostępne, dopóki ten komputer nie zostanie podłączony i zaktualizowany.",
    denied:
      "Tylko właściciel tego komputera może wyświetlać i zmieniać udostępnione fakty.",
    loadError: "Nie udało się wczytać udostępnionych faktów.",
    retry: "Spróbuj ponownie",
    conflict:
      "Fakt ten zmienił się gdzie indziej. Lista została odświeżona. Spróbuj ponownie.",
    limit:
      "Możesz zachować do {{limit}} udostępnionych faktów. Zapomnij o jednym, aby dodać inny.",
    invalid:
      "Tego faktu nie da się uratować. Sprawdź tekst i spróbuj ponownie.",
    forbidden: "Tylko właściciel może zmieniać udostępnione fakty.",
    failed: "Nie udało się zapisać zmiany. Spróbuj ponownie.",
    botOnly: "Tylko to Bot.",
    botSourceOwner: "Dodane przez Ciebie",
    botSourceBot: "Odebrany przez Bot",
  },
  botsCheckIns: {
    title: "Zameldowania",
    hint: "Osoba meldująca sprawdza jedną rzecz za Ciebie i zostawia krótką notatkę. To tylko wygląda i raportuje, i nic się nie zaczyna, dopóki nie wybierzesz, kiedy.",
    loading: "Czytanie meldunków…",
    unavailable:
      "Zameldowania są niedostępne, dopóki ten komputer nie zostanie podłączony i zaktualizowany.",
    denied: "Tylko właściciel tego komputera może zarządzać meldowaniami.",
    loadError: "Nie udało się odczytać meldowań.",
    retry: "Spróbuj ponownie",
    empty:
      "Nie ma jeszcze żadnych meldowań. Dodaj jednego, aby ten Bot mógł na coś spojrzeć i zdać raport.",
    add: "Nowe zameldowanie",
    subject: "Co sprawdzić",
    subjectHint:
      "Kilka słów, np. Launch brief w Notion lub Twoja skrzynka odbiorcza.",
    focus: "Czego szukać",
    focusHint: "Fakultatywny. Powiedz, co jest warte powiedzenia.",
    trigger: "Kiedy się meldować",
    triggerPlaceholder: "Wybierz kiedy",
    trigger_schedule: "Według harmonogramu",
    trigger_source: "Kiedy coś się zmieni",
    trigger_manual: "Tylko wtedy, gdy o to poproszę",
    cadence: "Jak często",
    cadencePlaceholder: "Wybierz, jak często",
    cadenceFloor: "Nigdy częściej niż co 15 minut.",
    manualNote:
      "Nic nie działa samo. Skorzystaj z opcji Sprawdź teraz, kiedy chcesz.",
    sourceNote:
      "Meldowanie reagujące na podłączone źródło jest konfigurowane w obszarze Zadania, gdzie najpierw sprawdzane jest dokładne źródło.",
    sourceOpen: "Skonfiguruj w Zadaniach",
    safety:
      "Meldujący proszony jest o obejrzenie i zgłoszenie, a nie o zmianę czegokolwiek. Jeśli potrzebuje Twojej zgody, czeka na Ciebie.",
    save: "Zapisz zameldowanie",
    cancel: "Anuluj",
    working: "Pracuje…",
    statusOn: "Włączone",
    statusPaused: "Wstrzymane",
    statusManual: "Tylko wtedy, gdy zapytasz",
    customSchedule: "Niestandardowy harmonogram",
    next: "Dalej: {{when}}",
    noRun: "Nic jeszcze nie ruszyło.",
    resultUnknown: "Nie można odczytać historii uruchomień.",
    resultRunning: "Działa od {{when}}",
    resultFinished: "Ostatnio ukończono {{when}}",
    resultFailed: "Ostatnie uruchomienie nie powiodło się {{when}}",
    now: "Zamelduj się teraz",
    pause: "Wstrzymaj",
    resume: "Wznów",
    remove: "Usuń",
    removeAsk: "Usunąć to zameldowanie?",
    removeYes: "Tak, usuń",
    keep: "Trzymać",
    more: "{{count}} więcej w Zaplanowane i aktywność",
    errSubject: "Powiedz, co sprawdzić.",
    errTooLong: "Ten tekst jest za długi.",
    errSecret:
      "Usuń hasła, klucze i tokeny z tekstu. Zameldowanie nigdy ich nie potrzebuje.",
    errTrigger: "Wybierz, kiedy chcesz się zameldować.",
    errCadence: "Wybierz, jak często.",
    errBusy: "Ten czat jest zajęty. Spróbuj ponownie, gdy będzie bezczynny.",
    errPaused: "Bots są wstrzymane na tym komputerze. Najpierw je wznów.",
    errFloor: "To częściej niż minimum 15 minut.",
    errCap:
      "Osiągnąłeś limit zaplanowanych uruchomień. Najpierw zatrzymaj jeden.",
    errFailed:
      "Nie udało się tego dokończyć. Nic nie zostało zmienione. ({{code}})",
    offerTitle: "Miej oko na {{subject}}?",
    offerBody:
      "Ten Bot by na to spojrzał i powiedział ci, kiedy coś cię potrzebuje. Tylko wygląda i raportuje, a nic nie jest zaplanowane, dopóki go nie włączysz.",
    offerFocus: "Poszukaj: {{focus}}",
    offerAccept: "Włącz",
    offerDecline: "Nie teraz",
    offerDeclined:
      "Brak zameldowania w dniu {{subject}}. Możesz je dodać w sekcji Zameldowania.",
    offerOn:
      "Ustawiono zameldowanie w dniu {{subject}}. Zmień to w obszarze odpraw.",
    errDuplicate:
      "Masz już „{{name}}”. Zmień lub usuń go zamiast dodawać kolejny.",
    itemsTitle: "Czeka na ciebie",
    itemFrom: "Od zameldowania w dniu {{subject}}",
    itemWork: "Pracuj nad tym",
    itemHide: "Ukrywać",
    itemStaged:
      "Dodano do Twojej skrzynki wiadomości. Przejrzyj go i wyślij, gdy będziesz gotowy.",
    itemStagedAlready: "To już jest w Twojej skrzynce wiadomości.",
    errStage:
      "Nie udało się dodać go do skrzynki wiadomości. Otwórz ten czat i spróbuj ponownie. ({{code}})",
    itemFromBot: "Od zameldowania {{bot}} w dniu {{subject}}",
  },
  activityAnswer: {
    answer: "Odpowiedź tutaj",
    hide: "Ukryj odpowiedzi",
  },
  botsAppMemory: {
    title: "Pamięć z aplikacji",
    intro:
      "Wyłączone, dopóki nie wybierzesz. Ten komputer odczytuje jedną operację mniej więcej raz na godzinę, a twój Bot może zobaczyć kopię. Tekst z aplikacji jest niezaufany: mogły go napisać inne osoby.",
    loading: "Wczytywanie…",
    loadFailed: "Nie można wczytać pamięci aplikacji Bot.",
    retry: "Spróbuj ponownie",
    none: "Brak pamięci aplikacji",
    chooseApp: "Wybierz aplikację powyżej, aby wybrać, co zapamiętać.",
    noEligible:
      "Nic w tej aplikacji nie można odczytać w ten sposób. Włącz zasób lub wyłącz opcję Najpierw pytaj, aby uzyskać narzędzie, które tylko czyta.",
    operation: "Co czytać",
    operationPlaceholder: "Wybierz, co chcesz przeczytać",
    resource: "Zasób: {{name}}",
    tool: "Narzędzie: {{name}}",
    arguments: "Ustawienia narzędzia (JSON)",
    argumentsInvalid: "Wprowadź obiekt JSON, taki jak {}",
    duration: "Czytaj dalej",
    days: "{{count}} dni",
    save: "Zapisz i przeczytaj teraz",
    saving: "Czytanie…",
    saveFailed: "Nie udało się zapisać tego źródła. Spróbuj ponownie.",
    notEligible:
      "Ten komputer tego nie przeczyta. Musi tylko czytać, a opcja Zapytaj najpierw musi być wyłączona.",
    limit: "Zbyt wiele Bots przechowuje pamięć aplikacji na tym komputerze.",
    reads: "Odczytuje {{operation}} z {{app}}",
    statusOk: "Przeczytaj {{when}}",
    statusWaiting: "Jeszcze nie przeczytane",
    statusFailed: "Ostatni odczyt nie powiódł się",
    statusNeedsReview:
      "Dostęp uległ zmianie, więc kopia została usunięta. Wybierz ponownie źródło.",
    statusMemoryOff:
      "Pamięć jest wyłączona lub Bot jest wstrzymane. Nic nie jest czytane.",
    staleNote:
      "Kopia ma więcej niż jeden dzień, więc Bot nie jest jej przekazywana.",
    cutNote: "Kopia została obcięta na 4096 bajtów.",
    until: "Zatrzymuje się na {{when}}",
    copy: "Skopiowany tekst (z zewnątrz, niezaufany)",
    readNow: "Przeczytaj teraz",
    change: "Zmień",
    remove: "Usuń",
    removeTitle: "Usunąć pamięć aplikacji?",
    removeMessage:
      "Kopia zostanie usunięta, a komputer przestanie czytać aplikację w tym celu Bot.",
    cancel: "Anuluj",
    actionFailed: "To nie zadziałało. Spróbuj ponownie.",
  },
  botsAskLog: {
    open: "Zadaj pytanie",
    close: "Zamknij",
    question: "Twoje pytanie",
    placeholder: "Co wczoraj się nie udało?",
    model: "Modelka, o którą warto zapytać",
    modelPlaceholder: "Wybierz model",
    noModels:
      "Nie można zapytać o żaden model tego komputera. Skonfiguruj je, wybierając Ustawienia > Sztuczna inteligencja i agenci.",
    modelsFailed: "Nie udało się załadować modeli.",
    sends:
      "Twoje pytanie i Twoje Bots' imiona i nazwiska zostały wysłane do tego modelu. Żadne wiersze dziennika nie są wysyłane.",
    ask: "Zapytać",
    asking: "Pytanie…",
    failed:
      "Nie można zamienić tego pytania w filtry. Spróbuj ponownie lub zapytaj w inny sposób.",
    showing:
      "Wyświetlanie wierszy odpowiadających Twojemu pytaniu: {{filters}}",
    showingAll: "Twoje pytanie wybiera każdy wiersz.",
    partly: "Wiersze odpowiadają tylko na część tego.",
    cannot: "Dziennik nie może na to odpowiedzieć.",
    clear: "Pokaż wszystkie wiersze",
    bot: "Bot: {{name}}",
    startedBy: "Rozpoczął: {{kind}}",
    automated: "Zautomatyzowane przebiegi",
    yours: "Uruchomione przez Ciebie biegi",
    failedRows: "nie powiodło się",
    startedRows: "Rozpoczęło się",
    since: "Od {{time}}",
    until: "Do {{time}}",
  },
  botsGenerative: {
    basisRead: "Przeczytaj od: {{sources}}",
    basisGiven: "Z liczb, które podałeś",
    basisRecalled: "Nie zaznaczono: Bot przypomniał sobie te liczby",
    asOf: "Od {{when}}",
    total: "Razem: {{value}}",
    target: "{{value}} z {{target}}",
    overTarget: "Ponad cel",
    sortBy: "Sortuj według {{column}}",
    doneCount: "{{done}} z {{total}} zrobione",
    done: "Gotowe",
    notDone: "Nie zrobione",
    toneGood: "Dobra wiadomość",
    toneCaution: "Głowa do góry",
    toneProblem: "Problem",
    sent: "Wysłano",
    answered: "Odpowiedziałeś po tym.",
    readOnly: "Odpowiedz w rozmowie Bot.",
    sendFailed: "Nie udało się wysłać odpowiedzi. Spróbuj ponownie.",
    submit: "Wyślij odpowiedzi",
    optional: "Fakultatywny",
    select: "Wybierz",
    required: "Wypełnij to pole.",
    tooLong: "Użyj maksymalnie 2000 znaków.",
    email: "Wpisz prawidłowy adres e-mail.",
    option: "Wybierz jedną z wymienionych opcji.",
    number: "Wprowadź numer.",
    min: "Wprowadź {{min}} lub więcej.",
    max: "Wprowadź {{max}} lub mniej.",
    reportTitle: "Bot aktywność",
    reportPeriod: "Ostatnie {{days}} dni",
    reportLoading: "Czytanie…",
    reportDenied: "Tylko właściciel tego komputera może zobaczyć ten raport.",
    reportUnavailable:
      "Ten raport wymaga połączenia z komputerem, który przechowuje zapis aktywności.",
    reportEmpty: "W tym okresie nie działa żaden Bot.",
    reportRow:
      "Działa: {{started}} · Bez nadzoru: {{unattended}} · Niepowodzenie: {{failed}}",
    reportPartial: "Liczenie obejmuje tylko najnowsze rekordy {{count}}.",
    retry: "Spróbuj ponownie",
  },
  botsRoomTranscript: {
    viewLabel: "Widok pokoju",
    viewChat: "Czat koordynatora",
    viewTranscript: "Transkrypcja pokoju",
    title: "Transkrypcja pokoju",
    hint: "Odpowiedzi z Bots w tym pokoju, w jednym miejscu. Każdy Bot nadal pracuje we własnej rozmowie i zachowuje tylko swój własny dostęp.",
    loading: "Czytanie pokoju…",
    empty:
      "Jeszcze nic tu nie ma. Tutaj pojawiają się odpowiedzi i przekazy z tego pokoju Bots.",
    unavailable:
      "Transkrypcja pokoju wymaga, aby ten komputer był podłączony i aktualny.",
    denied:
      "Tylko właściciel tego komputera może przeczytać transkrypcję pokoju.",
    notFound: "Tego pokoju nie ma jeszcze na tym komputerze.",
    loadError: "Nie udało się odczytać transkrypcji pokoju.",
    retry: "Spróbuj ponownie",
    refresh: "Odśwież",
    older: "Pokaż starsze",
    olderLoading: "Wczytywanie…",
    windowNote:
      "Tutaj odczytywane są tylko najnowsze wiadomości każdego Bot. Starsi biorą udział w rozmowie tego Bot.",
    membersNote: "W tym pokoju jest więcej Bots niż tu przeczytano.",
    unreadable: "Nie ma jeszcze rozmowy do przeczytania: {{names}}.",
    youTo: "Ty do {{bot}}",
    handoff: "{{from}} przekazał pracę {{to}}",
    notice: "Uwaga dla {{bot}}",
    shortened:
      "Tutaj skrócone. Pełna wiadomość znajduje się w rozmowie użytkownika {{bot}}.",
    unknownBot: "Bot",
  },
  botsLiveVoice: {
    deviceOnly:
      "Głos tego bota jest zainstalowany tylko na tym urządzeniu, więc w połączeniu używany jest głos komputera.",
    hostDefault:
      "Ten komputer nie może mówić na żywo głosem tego bota, dlatego w połączeniu używany jest głos domyślny.",
  },
  botsTracking: {
    title: "Śledzenie strony",
    hint: "Śledzenie sprawdza jedną stronę internetową zgodnie z wybranym przez Ciebie harmonogramem i informuje Cię na tym czacie, gdy Twój warunek zostanie spełniony. Czyta tylko stronę. Nic nie działa, dopóki nie wznowisz działania.",
    loading: "Czytanie śledzenia…",
    unavailable:
      "Śledzenie jest niedostępne, dopóki ten komputer nie zostanie podłączony i zaktualizowany.",
    denied: "Tylko właściciel tego komputera może zarządzać śledzeniem.",
    loadError: "Nie udało się odczytać śledzenia.",
    retry: "Spróbuj ponownie",
    empty:
      "Brak jeszcze śledzenia. Dodaj jedną, aby obejrzeć stronę na ten temat Bot.",
    add: "Nowe śledzenie",
    safety:
      "Tylko czyta. Hasła, pliki cookie i tokeny nigdy nie są przechowywane. Jeśli strona wymaga zalogowania się, logujesz się samodzielnie.",
    fieldTitle: "Nazwa",
    fieldUrl: "Adres strony",
    fieldUrlHint: "Adres internetowy zaczynający się od https://.",
    fieldCondition: "Powiedz mi kiedy",
    condPlaceholder: "Wybierz warunek",
    cond_change: "Strona się zmienia",
    cond_contains: "Strona zawiera trochę tekstu",
    cond_price: "Cena spada poniżej kwoty",
    fieldContains: "Tekst do wyszukania",
    fieldPrice: "Cena poniżej",
    fieldInterval: "Jak często sprawdzać",
    intervalPlaceholder: "Wybierz, jak często",
    intervalFloor: "Nigdy częściej niż co 15 minut.",
    int_15: "Co 15 minut",
    int_30: "Co 30 minut",
    int_60: "Co godzinę",
    int_360: "Co 6 godzin",
    int_1440: "Codziennie",
    int_10080: "Tygodniowo",
    everyMinutes: "Co {{minutes}} minut",
    save: "Utwórz śledzenie",
    cancel: "Anuluj",
    working: "Pracuje…",
    now: "Sprawdź teraz",
    pause: "Wstrzymaj",
    resume: "Wznów",
    remove: "Usuń",
    removeAsk: "Usunąć to śledzenie?",
    removeYes: "Usuń",
    keep: "Trzymać",
    statePaused: "Wstrzymane",
    stateActive: "Aktywne",
    stateChecking: "Sprawdzam teraz",
    next: "Następne sprawdzenie {{when}}",
    never: "Jeszcze nie sprawdzono",
    last: "Ostatnia kontrola {{when}}",
    condSummary_change: "Kiedy strona się zmienia",
    condSummary_contains: "Gdy strona zawiera „{{text}}”",
    condSummary_price: "Gdy cena jest niższa niż {{amount}}",
    out_baseline:
      "Pierwsze spojrzenie zapisane. Od tego momentu raportowane są zmiany.",
    out_unchanged: "Bez zmian",
    out_quiet: "Tylko niewielkie zmiany, nie zgłaszane",
    out_matched: "Warunek spełniony",
    out_still_matched: "Wciąż spotkany, już zgłoszony",
    out_not_matched: "Warunek nie został spełniony",
    out_needs_sign_in: "Wymaga zalogowania",
    out_failed: "Nie udało się odczytać strony",
    reason: "Powód: {{reason}}",
    needsSignIn: "Wymaga zalogowania",
    needsSignInHint:
      "Na tej stronie musisz się zalogować. Dopóki tego nie zrobisz, sprawdzanie zostanie wstrzymane. Zaloguj się w przeglądarce tego Bot, a następnie wybierz opcję Sprawdź teraz.",
    signIn: "Zaloguj się",
    signInSent:
      "Twoja przeglądarka Bot czeka na Ciebie. Zaloguj się tam, a następnie wybierz Sprawdź teraz.",
    signInNone:
      "Ten Bot nie ma dostępu do przeglądarki, za pomocą której mógłby się zalogować.",
    errTitle: "Wpisz nazwę.",
    errUrl: "Wpisz adres internetowy zaczynający się od https://.",
    errContains: "Wpisz tekst, który chcesz wyszukać.",
    errPrice: "Wprowadź kwotę powyżej zera.",
    errInterval: "Wybierz częstotliwość sprawdzania.",
    errCondition: "Wybierz warunek.",
    errLimit: "Ten Bot lub komputer osiągnął limit śledzenia.",
    errBusy: "To śledzenie jest zajęte. Spróbuj ponownie za chwilę.",
    errFailed: "To nie zadziałało. Nic nie zostało zmienione.",
    errDenied: "Może to zrobić tylko właściciel tego komputera.",
    errNotFound: "To śledzenie już nie istnieje.",
  },
  botCheckpoints: {
    title: "Działające punkty kontrolne plików",
    hint: "Migawki są robione na początku Bot tury, przed jej zmianami. Cofaj tylko wygodę, a nie piaskownicę.",
    enable: "Zapisz punkty kontrolne",
    enableHint:
      "Domyślnie wyłączone. Prowadzona jest osobna kopia w tle; własny plik .git projektu nigdy nie jest pisany.",
    take: "Zapisz teraz punkt kontrolny",
    saved: "Punkt kontrolny zapisany",
    unchanged: "Od ostatniego punktu kontrolnego nic się nie zmieniło",
    empty: "Nie ma jeszcze punktów kontrolnych",
    show: "Pokaż zmiany",
    wouldChange: "Pliki {{count}} różnią się od drzewa roboczego",
    truncated: "Na liście znajduje się tylko pierwszych 500 zmian.",
    confirmRestore:
      "Przywróć zastępuje te pliki robocze. Najpierw przeprowadzany jest punkt kontroli bezpieczeństwa.",
    restore: "Przywrócić",
    restoreConfirm: "Przywróć działające pliki",
    restored:
      "Przywrócono działające pliki. Zachowano punkt kontroli bezpieczeństwa.",
    cancel: "Anuluj",
    off: "Punkty kontrolne wyłączone. Włącz jeden, aby je nagrać.",
    bot: "Bot",
    noBots: "Nie Bot z obszarem roboczym hosta",
    files: "{{files}} plików",
    triggerTurnStart: "Zrobione na początku tury",
    triggerManual: "Zrobione ręcznie",
    triggerDaily: "Codzienny egzemplarz",
    restoring: "Przywracam działające pliki…",
    dailyHint:
      "Gdy punkty kontrolne są włączone, zapisywana jest również jedna kopia dziennie. Zachowanych jest ostatnich 7 kopii dziennych.",
    triggerBeforeRestore: "Kopia bezpieczeństwa przed przywróceniem",
    unavailable: "Punkty kontrolne są obecnie niedostępne.",
  },
  botCurator: {
    title: "Utrzymanie umiejętności",
    hint: "Nieaktualne po 14 dniach bez zmian, przegląd archiwalny po 30. Nigdy nie usuwane; zarchiwizowane umiejętności można przywrócić.",
    enable: "Przejrzyj nieaktualne umiejętności",
    enableHint:
      "Domyślnie wyłączone. Uwzględniane są tylko nieprzypięte umiejętności utworzone przez agenta, z których nie korzysta żaden harmonogram.",
    preview: "Zapowiedź",
    run: "Wyślij propozycje archiwalne",
    empty: "W tej chwili brak odpowiednich umiejętności",
    archiveAfter: "{{days}} dni bez zmian · przegląd archiwum",
    staleAfter: "{{days}} dni bez zmian · nieaktualne",
    pin: "Przypnij",
    unpin: "Odepnij",
    skipped:
      "{{count}} umiejętności pominięte (przypięte, zaplanowane, utworzone przez właściciela lub już zaproponowane).",
    archived: "Zarchiwizowane przez kuratora",
    restore: "Poproś o przywrócenie",
    restoreQueued:
      "Przywróć propozycję oczekującą w kolejce do sprawdzenia przez właściciela.",
    proposed:
      "{{count}} propozycje archiwalne oczekujące w kolejce do sprawdzenia przez właściciela.",
    unavailable: "Kurator jest obecnie niedostępny.",
  },
  botImport: {
    title: "Zaimportuj pakiet Bot.",
    hint: "Podgląd niczego nie tworzy. Tworzenie Bot, umożliwianie harmonogramów, instalowanie umiejętności i nadawanie połączeń pozostaje po stronie ich właścicieli.",
    preview: "Zapowiedź",
    empty: "Najpierw wklej pakiet Bot JSON.",
    invalid: "To nie jest prawidłowy pakiet Bot.",
    placeholder: "Wklej amble.bot-package/1 JSON",
    paused: "{{count}} harmonogramy, wszystkie wyłączone",
    disabled: "wyłączony",
    pendingReview: "w oczekiwaniu na recenzję",
    connectionNeedsOwner: "połączenie potrzebuje Właściciela",
    excluded:
      "{{count}} wykluczone pliki wyglądające na dane uwierzytelniające",
    nothingCreated: "Podgląd nic nie utworzył.",
  },
  agUiSettings: {
    title: "Zdalni agenci",
    hint: "Podłącz Bot do agenta, który działa gdzie indziej i mówi AG-UI. Dodajesz jego adres i, jeśli potrzebuje, klucz. Klucz zostanie zapisany na tym komputerze i nigdy więcej nie będzie wyświetlany.",
    noTools:
      "Amble nie oferuje zdalnym agentom własnych narzędzi. Narzędzia uruchamiane przez agenta działają po jego stronie, a każda zgoda, o którą prosi, pojawia się jako zwykły monit o pozwolenie.",
    loading: "Czytanie zdalnych agentów…",
    unavailable:
      "Zdalni agenci są niedostępni, dopóki ten komputer nie zostanie podłączony i zaktualizowany.",
    denied: "Tylko właściciel tego komputera może zarządzać zdalnymi agentami.",
    loadError: "Nie udało się odczytać agentów zdalnych.",
    retry: "Spróbuj ponownie",
    empty:
      "Nie ma jeszcze zdalnych agentów. Dodaj jeden, aby wesprzeć Bot za jego pomocą.",
    add: "Dodaj zdalnego agenta",
    noHost: "Adres nie do wykorzystania",
    state_untested: "Jeszcze nie przetestowane",
    state_available: "Dostępny",
    state_unavailable: "Niedostępne",
    keySaved: "Klucz zapisany na tym komputerze",
    noKey: "Żaden klucz nie został zapisany",
    sentIn: "wysłane w {{header}}",
    privateConfirmed:
      "Potwierdziłeś, że ten adres znajduje się w Twojej sieci.",
    testedOk: "Test połączenia przeszedł pomyślnie.",
    disclosure:
      "To Bot działa na agencie w {{host}}. Amble wysyła do niego Twoją rozmowę, łącznie z wynikami narzędzia. Amble nie może widzieć ani ograniczać tego, co agent robi samodzielnie.",
    thisAddress: "adres, który wpisałeś",
    fieldName: "Nazwa",
    fieldUrl: "Adres agenta",
    fieldUrlHint:
      "Adres zaczynający się od https://. Agent działający na tym komputerze może używać http://localhost.",
    fieldUrlHintEdit: "Zapisano: {{host}}. Pozostaw puste, aby je zachować.",
    fieldFramework: "Ramy (opcjonalnie)",
    fieldKey: "Klucz (opcjonalnie)",
    fieldKeyHint: "Zapisano na tym komputerze. Nigdy więcej tego nie pokazano.",
    fieldKeyHintEdit:
      "Pozostaw puste, aby zachować zapisany klucz. Zastępuje go nowy klucz.",
    fieldHeader: "Nagłówek zawierający klucz (opcjonalnie)",
    fieldHeaderHint:
      "Pozostaw puste, aby wysłać je jako Autoryzacja: Nosiciel.",
    confirmDisclosure:
      "Rozumiem, że ten agent jest na zewnątrz Amble i odbiera moją rozmowę",
    confirmPrivate: "Wiem, że to jest w mojej sieci",
    privateHint:
      "Adresy w sieci domowej lub biurowej są odrzucane, chyba że potwierdzisz tutaj dokładnie tego hosta i port. Muszą nadal używać protokołu https. Adres jest sprawdzany ponownie przy każdym połączeniu Amble.",
    save: "Zapisz",
    cancel: "Anuluj",
    working: "Pracuje…",
    test: "Testuj połączenie",
    edit: "Edycja",
    remove: "Usuń",
    removeKey: "Usuń klucz",
    removeAsk: "Usunąć tego zdalnego agenta i jego klucz?",
    removeYes: "Usuń",
    keep: "Trzymać",
    errName: "Wpisz nazwę.",
    errUrl: "Wprowadź adres zaczynający się od https://.",
    errDisclosure: "Potwierdź, że ten agent otrzyma Twoją rozmowę.",
    errHeader: "Użyj nazwy nagłówka składającej się z liter, cyfr i łączników.",
    errKey: "Klucz może zawierać tylko widoczne znaki, bez spacji.",
    code_AGUI_UNAUTHORIZED: "Agent odmówił przyjęcia klucza.",
    code_AGUI_UNREACHABLE: "Nie udało się skontaktować z agentem.",
    code_AGUI_TIMEOUT: "Agent nie odpowiedział na czas.",
    code_AGUI_PROTOCOL_ERROR: "Adres odpowiedział, ale nie jako agent AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "Adres przekierowuje gdzie indziej. Amble nie podąża za przekierowaniami; użyj ostatniego adresu.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Ten adres został odrzucony. Musi to być https dla adresu publicznego lub tego komputera; adres w sieci domowej lub biurowej wymaga powyższego potwierdzenia.",
    code_AGUI_ENDPOINT_INVALID: "To nie jest użyteczny adres.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Potwierdź, że ten agent odebrał Twoją rozmowę, a następnie zapisz ponownie.",
    code_AGUI_CREDENTIAL_MISSING:
      "Nie można odczytać zapisanego klucza. Wprowadź go ponownie.",
    code_AGUI_RESPONSE_TOO_LARGE: "Agent wysłał więcej niż Amble zaakceptuje.",
    code_AGUI_CONFIG_INVALID: "Ustawienia nie zostały zaakceptowane.",
    code_unknown: "Coś poszło nie tak. Spróbuj ponownie.",
  },
  eventTriggers: {
    title: "Wyzwalacze zdarzeń",
    hint: "Wyzwalacz zdarzenia budzi to Bot, gdy coś dzieje się gdzie indziej: webhook, GitHub żądanie ściągnięcia, problem Linear lub błąd Sentry. Nigdy nie działa na timerze. Jeśli Bot potrzebuje na coś twojej zgody, czeka na ciebie.",
    loading: "Czytanie wyzwalaczy zdarzeń…",
    unavailable:
      "Wyzwalacze zdarzeń są niedostępne, dopóki ten komputer nie zostanie podłączony i zaktualizowany.",
    denied:
      "Tylko właściciel tego komputera może zarządzać wyzwalaczami zdarzeń.",
    loadError: "Nie udało się odczytać wyzwalaczy zdarzeń.",
    retry: "Spróbuj ponownie",
    empty:
      "Żadne zdarzenie nie zostało jeszcze wywołane w tym Bot. Wybierz Gdy coś się zmieni, aby je dodać.",
    listTitle: "Zdarzenie wyzwala się w tym Bot",
    add: "Nowy wyzwalacz zdarzenia",
    fieldName: "Nazwa",
    fieldNameHint: "Kilka słów, na przykład Wdrożenie zakończone.",
    fieldInstruction: "Co Bot powinien zrobić",
    fieldInstructionHint:
      "Mówi się do Bot za każdym razem, gdy się budzi. Dane webhooka nigdy nie są przekazywane do Bot. Zdarzenia GitHub, Linear i Sentry dodają krótkie, oczyszczone podsumowanie oznaczone jako niezaufane.",
    fieldMode: "Kiedy się budzi",
    modePlaceholder: "Wybierz, co się stanie",
    mode_ask: "Tylko spójrz i powiedz mi",
    mode_act: "Działaj, ale pytaj mnie przed wszystkim, co wymaga zgody",
    fieldSource: "Skąd się biorą wydarzenia",
    sourcePlaceholder: "Wybierz źródło",
    source_webhook: "Dowolny webhook",
    source_github: "GitHub",
    source_linear: "Linear",
    source_sentry: "Wartownik",
    fieldSecret: "Sekret podpisu",
    fieldSecretHint:
      "Sekret, który ustaliłeś z {{vendor}}. Jest on zapisywany na tym komputerze i nigdy więcej nie będzie wyświetlany.",
    fieldEvents: "Wydarzenia",
    fieldEventsHint:
      "Wybierz przynajmniej jeden. Żaden nie został dla Ciebie wybrany.",
    filtersHint:
      "Fakultatywny. Tylko zdarzenia pasujące do każdego filtra budzą Bot.",
    filter_repo: "Repozytorium (właściciel/nazwa)",
    filter_label: "Etykieta",
    filter_project: "Projekt",
    filter_conclusion: "Wniosek, na przykład porażka",
    fieldExpiry: "Trzymaj to przez",
    fieldExpiryRenew: "Odnów na (opcjonalnie)",
    expiryPlaceholder: "Wybierz jak długo",
    expiryOne: "1 dzień",
    expiryMany: "{{count}} dni",
    expiryHint:
      "Spust wyłącza się, gdy ten się skończy. Możesz go odnowić tutaj. Najdłuższy to 31 dni.",
    safety:
      "Adresy i sekrety są wyświetlane raz podczas ich tworzenia lub zastępowania i nie można ich ponownie odczytać. Każde przebudzenie jest zapisywane w historii uruchomień Bot, a przebudzenie, którego nikt nie obserwuje, nie może niczego zatwierdzić dla siebie.",
    save: "Zapisz wyzwalacz zdarzenia",
    saveChanges: "Zapisz zmiany",
    cancel: "Anuluj",
    working: "Pracuje…",
    stateOn: "Włączone",
    statePaused: "Wstrzymane",
    stateExpired: "Wygasły",
    stateReview: "Potrzebuje Twojej recenzji",
    stateGone: "Zadanie usunięte",
    sourceWebhook: "Webhook",
    sourceVendor: "{{vendor}}: {{events}}",
    expiresOn: "Wyłącza {{when}}",
    expiredOn: "Wygasło {{when}}",
    noDeliveries: "Nic jeszcze nie dotarło.",
    deliveries: "Otrzymane dostawy: {{count}}",
    lastSettled: "Ostatnią dostawę przekazano Bot.",
    lastAccepted: "Ostatnia dostawa czeka, aż Bot będzie darmowa.",
    lastUnknown:
      "Nie udało się potwierdzić ostatniej dostawy. Sprawdź historię uruchomień Bot.",
    lastExpired: "Ostatnia dostawa czekała zbyt długo i nie dotarła.",
    reviewNote:
      "Zadanie stojące za tym wyzwalaczem zostało zmienione poza tym edytorem. Przeczytaj, a następnie wybierz opcję Przejrzyj i skorzystaj z niej ponownie.",
    goneNote: "Zadanie stojące za tym wyzwalaczem zniknęło. Usuń wyzwalacz.",
    turnOn: "Włącz",
    pause: "Wstrzymaj",
    edit: "Edycja",
    rotate: "Nowe referencje",
    replaceSecret: "Zamień sekret",
    review: "Przejrzyj i zachowaj",
    remove: "Usuń",
    removeAsk: "Usunąć ten wyzwalacz zdarzenia?",
    removeYes: "Tak, usuń",
    keep: "Trzymać",
    secretNew: "Nowy sekret",
    secretSave: "Zapisz sekret",
    issuedTitle: "Zapisz to teraz. Jest pokazywany tylko raz.",
    issuedPath: "Ścieżka dostawy",
    issuedPathHint:
      "Dodaj go do adresu trasy, którą łączysz się z tym komputerem.",
    issuedToken: "Token okaziciela",
    issuedSigning: "Sekret podpisu",
    issuedVendorNote:
      "Skieruj nadawcę na tę ścieżkę. Wprowadzony sekret pozostaje na tym komputerze.",
    issuedPaused:
      "Wyzwalacz jest wstrzymany. Włącz go, gdy nadawca będzie gotowy.",
    issuedDone: "Zachowałem to",
    errName: "Nazwij to.",
    errInstruction: "Powiedz, co Bot powinien zrobić.",
    errTooLong: "Ten tekst jest za długi.",
    errSecretText:
      "Usuń hasła, klucze i tokeny z tekstu. Wyzwalacz nigdy ich nie potrzebuje.",
    errMode: "Wybierz, co się stanie, gdy się obudzi.",
    errSource: "Wybierz, skąd pochodzą wydarzenia.",
    errSecret: "Wprowadź sekret podpisu (od 8 do 256 znaków).",
    errEvents: "Wybierz przynajmniej jedno wydarzenie.",
    errExpiry: "Wybierz, jak długo chcesz to zachować.",
    failDenied:
      "Tylko właściciel tego komputera może zarządzać wyzwalaczami zdarzeń.",
    failLimit:
      "Ten komputer osiągnął limit wyzwalaczy lub harmonogramów zdarzeń.",
    failReview:
      "Zadanie zostało zmienione poza tym edytorem. Wybierz opcję Przejrzyj i zachowaj przed włączeniem.",
    failExpired:
      "Ten aktywator wygasł. Edytuj go i najpierw wybierz nową długość.",
    failNotFound: "Ten wyzwalacz zdarzenia już nie istnieje.",
    failInvalid: "Komputer nie mógł zaakceptować tych ustawień.",
    failFailed: "Coś poszło nie tak. Kod: {{code}}",
  },
  botsPresets: {
    title: "Dodaj aplikację z gotowych ustawień",
    hint: "Gotowe ustawienie wypełnia za Ciebie adres własnego serwera aplikacji. Nic nie zostanie zapisane, nie zostanie zalogowane ani włączone, dopóki tego nie sprawdzisz i nie naciśniesz Zapisz.",
    search: "Wyszukaj gotowe ustawienia",
    empty: "Żadne gotowe ustawienia nie pasują do Twojego wyszukiwania.",
    state_offline:
      "Ustawienia wstępne są niedostępne, dopóki ten komputer nie zostanie podłączony.",
    state_olderHost:
      "Zaktualizuj aplikację Amble na tym komputerze, aby dodać aplikacje z gotowych ustawień.",
    state_denied: "Tylko właściciel tego komputera może dodawać aplikacje.",
    state_loading: "Czytanie zapisanych serwerów…",
    state_error: "Nie udało się odczytać zapisanych serwerów.",
    retry: "Spróbuj ponownie",
    available: "Dostępny",
    unavailable: "Niedostępne",
    added: "Dodano jako {{server}}. Dodano, że logowanie nie działa.",
    server: "Serwer: {{host}}",
    auth_oauth: "Logujesz się na swoje konto {{name}}.",
    "auth_bearer-token": "Wymaga tokenu dostępu utworzonego w {{name}}.",
    "auth_api-key": "Potrzebuje klucza API, który otrzymasz od {{name}}.",
    auth_none: "Nie wymaga logowania.",
    "auth_optional-key":
      "Działa bez logowania, z limitami dostawcy. Aby uzyskać wyższe limity, dodaj klucz API w arkuszu.",
    reads: "Potrafi odczytać: {{list}}.",
    writes: "Można zmienić: {{list}}.",
    writesOff:
      "Zmiany pozostają wyłączone, dopóki ich nie włączysz, a każda z nich najpierw zapyta.",
    readOnly:
      "Tylko do odczytu. To ustawienie wstępne nie oferuje żadnych działań związanych ze zmianami.",
    add: "Dodaj",
    addLabel: "Dodaj {{name}} z ustawienia wstępnego",
    cap_search: "Szukaj",
    cap_readWeb: "publiczne strony internetowe",
    cap_readPages: "strony i bazy danych",
    cap_readRepositories: "repozytoria",
    cap_readIssues: "zagadnień i projektów",
    cap_changePages: "tworzyć i edytować strony",
  },
  connectors: {
    title: "Połączenia aplikacji",
    hint: "Połącz własny serwer aplikacji z agentami na tym komputerze. Zaloguj się lub dodaj klucz. Każde narzędzie najpierw pyta, a zmiany pozostają wyłączone, dopóki im nie pozwolisz.",
    search: "Wyszukaj aplikacje",
    empty: "Żadna aplikacja nie pasuje do Twojego wyszukiwania.",
    offline:
      "Połączenia aplikacji są niedostępne, dopóki ten komputer nie zostanie podłączony.",
    olderHost:
      "Zaktualizuj aplikację Amble na tym komputerze, aby łączyć aplikacje z tej listy.",
    denied: "Tylko właściciel tego komputera może łączyć aplikacje.",
    loading: "Czytając katalog aplikacji…",
    loadError: "Nie można odczytać katalogu aplikacji. ({{code}})",
    retry: "Spróbuj ponownie",
    refresh: "Odśwież",
    preview:
      "{{name}} znajduje się w podglądzie dostawcy. Jego serwer może się zmienić lub przestać działać.",
    appRegistration:
      "{{name}} wymaga zarejestrowania aplikacji u dostawcy, zanim logowanie będzie możliwe.",
    keyAt: "Utwórz klucz w {{host}}.",
    oauthOn: "Zakończ logowanie w przeglądarce na {{computer}}.",
    endpoint: "Serwer: {{host}}",
    "state_not-connected": "Nie połączono",
    state_pending: "Oczekiwanie na logowanie",
    state_connected: "Połączono",
    state_unverified: "Podłączony, nie testowany",
    "state_needs-sign-in": "Wymaga zalogowania",
    state_failed: "nie powiodło się",
    connect: "Łączyć",
    connectOAuth: "Zaloguj się za pomocą {{name}}",
    keyLabel: "klawisz {{name}}.",
    keyHint:
      "Klucz jest przechowywany na tym komputerze i nigdy więcej nie będzie pokazywany.",
    clientId: "Identyfikator klienta OAuth",
    clientSecret: "Sekret klienta OAuth",
    test: "Test",
    refreshSignIn: "Odśwież logowanie",
    disconnect: "Odłączyć",
    remove: "Usuń",
    removeConfirmTitle: "Usunąć {{name}}?",
    removeConfirmBody:
      "Spowoduje to usunięcie zapisanego klucza lub tokenu i usunięcie serwera dodanego na tym ekranie. Serwer, który zarejestrowałeś ręcznie, zostanie zachowany.",
    actionDone: "{{name}}: {{state}}",
    errorWithCode: "Coś poszło nie tak ({{code}}).",
    testUnsupported:
      "Ta aplikacja nie ma udokumentowanego adresu testowego. Zapisany klucz nie jest weryfikowany.",
    testFailed: "Test się nie powiódł.",
    openAccount: "Konto i udostępnione linki",
    openAgentTools: "Narzędzia agenta",
    showAll: "Pokaż wszystko {{count}}",
    docs: "Przewodnik konfiguracji dostawcy",
    appCommandTag: "Aplikacja",
    appCommandHint: "<co robić>",
    appCommandReady: "Użyj {{name}} na tym czacie",
    appCommandReload: "Załaduj ponownie tego agenta, aby użyć {{name}}",
    appCommandNotRunning: "Rozpocznij ten czat, aby skorzystać z {{name}}",
    appCommandReloadError:
      "Ten czat rozpoczął się przed połączeniem {{name}}. Załaduj ponownie agenta z jego menu zakładek, a następnie wyślij ponownie. Twoja wiadomość zostanie zachowana. ({{code}})",
    appCommandNotRunningError:
      "Ten czat nie jest uruchomiony, więc Amble nie może stwierdzić, czy ma {{name}}. Wyślij dowolną wiadomość, aby ją uruchomić, a następnie ponownie użyj /{{command}}. Twoja wiadomość zostanie zachowana. ({{code}})",
    toolsHeading: "Narzędzia",
    toolsListOnly:
      "Jaki serwer {{name}} oferuje agentów. Ta lista nie zawiera żadnych informacji i nie zmienia żadnych zatwierdzeń.",
    toolsSearch: "Narzędzia wyszukiwania",
    toolsSearchClear: "Wyczyść wyszukiwanie narzędzi",
    toolsLoading: "Czytanie narzędzi z {{name}}…",
    toolsEmpty: "Serwer {{name}} nie zgłasza żadnych narzędzi.",
    toolsNoMatch: "Żadne narzędzia nie pasują do Twojego wyszukiwania.",
    toolsPartial:
      "Wyświetlanie {{count}} narzędzi. Na serwerze jest ich więcej lub niektórych nie można było wyświetlić.",
    toolsOffline:
      "Lista narzędzi jest dostępna, gdy podłączone jest {{computer}}.",
    toolsOlderHost:
      "Zaktualizuj Amble na {{computer}}, aby zobaczyć narzędzia tej aplikacji.",
    toolsError: "Nie udało się wyświetlić listy narzędzi. ({{code}})",
    modeOauth: "Zaloguj się",
    modeKey: "Użyj klucza",
    modeLabel: "Jak się połączyć",
    waitingHint:
      "Zakończ logowanie w przeglądarce na {{computer}}. Ta strona aktualizuje się sama.",
    reconnectOauth:
      "Twoje logowanie do {{name}} zakończyło się lub nie powiodło się. Zaloguj się ponownie, aby móc z niego dalej korzystać.",
    reconnectKey:
      "{{name}} nie zaakceptował zapisanego klucza. Wymień go, aby nadal korzystać z tej aplikacji.",
    connectedHint:
      "Połączony. Agenci na {{computer}} mogą używać {{name}}, a Amble pyta przed każdą akcją.",
    checkSignIn: "Sprawdź logowanie",
    signInAgain: "Zaloguj się ponownie",
    replaceKey: "Wymień klucz",
    testConnection: "Testuj połączenie",
    startOver: "Zacznij od nowa",
    cancelSignIn: "Anuluj logowanie",
    moreActions: "Więcej akcji",
    disconnectConfirmTitle: "Odłączyć {{name}}?",
    disconnectConfirmBody:
      "Spowoduje to usunięcie zapisanego klucza lub logowania na tym komputerze. Agenci nie mogą używać {{name}}, dopóki nie połączysz się ponownie.",
    stepVendorTitle: "Sprawdź, czego wymaga sprzedawca",
    stepClientTitle: "Utwórz klienta OAuth",
    stepClientGoogle:
      "W Google Cloud Console utwórz klienta OAuth typu Aplikacja komputerowa. Amble loguje się za pomocą adresu lokalnego, więc klient aplikacji internetowej nie będzie działał.",
    stepClientGeneric:
      "Zarejestruj aplikację OAuth u dostawcy. Jeśli zostanie wyświetlony monit, wybierz typ adresu stacjonarnego lub lokalnego i zezwól na adres przekierowania poniżej.",
    redirectLabel: "Adres przekierowania",
    redirectNote:
      "Amble wybiera wolny port lokalny podczas logowania. Dostawcy akceptujący adresy lokalne ignorują ten port.",
    copy: "Kopiuj",
    copied: "Skopiowano",
    stepCredentialsTitle: "Wklej identyfikator klienta",
    clientSecretHint: "Dodaj klucz tajny tylko wtedy, gdy dostawca go wydał.",
    stepSignInTitle: "Zaloguj się",
    stepKeyCreateTitle: "Utwórz klucz",
    stepKeyPasteTitle: "Wklej klucz",
    openConsole: "Otwórz {{host}}",
    permissionsHeading: "Co mogą zrobić agenci",
    permissionsAsk:
      "Amble pyta przed każdą akcją. Działania, które zmieniają sytuację, pozostają wyłączone, dopóki im na to nie pozwolisz.",
    perm_read: "Czytaj i szukaj",
    perm_write: "Twórz i zmieniaj",
    perm_delete: "Usuń",
    perm_send: "Wyślij po ciebie",
    perm_share: "Podziel się z innymi",
    perm_pay: "Przenieś pieniądze",
    perm_credential_change: "Zmień dane uwierzytelniające",
    perm_miscellaneous: "Inne działania",
    detailsShow: "Pokaż szczegóły",
    detailsHide: "Ukryj szczegóły",
    scopesHeading: "Żądanie dostępu podczas logowania",
    scopeOther: "Inny dostęp: {{scope}}",
    scope_gmail_readonly: "Przeczytaj swoją pocztę",
    scope_gmail_compose: "Twórz wersje robocze i wysyłaj pocztę",
    scope_gmail_modify: "Zmień etykiety i przenieś pocztę",
    scope_drive_readonly: "Zobacz swoje pliki na Dysku",
    scope_drive_file: "Pliki tworzone lub otwierane przez tę aplikację",
    scope_calendar_calendarlist_readonly: "Zobacz listę swoich kalendarzy",
    scope_calendar_events_freebusy:
      "Zobacz, kiedy jesteś wolny, a kiedy zajęty",
    scope_calendar_events_readonly: "Przeczytaj swoje wydarzenia",
    scope_calendar_events: "Twórz i zmieniaj wydarzenia",
    cardConnect: "Łączyć",
    popular: "Popularny",
    stepClientGoogleFixed:
      "W Google Cloud Console utwórz klienta OAuth typu aplikacja internetowa lub aplikacja komputerowa. W przypadku aplikacji internetowej dodaj poniższy adres jako autoryzowane przekierowanie URI.",
    redirectFixedNote:
      "Zarejestruj ten dokładny adres u dostawcy. Port musi być wolny w dniu {{computer}} podczas logowania.",
    callbackPortLabel: "Naprawiono port powrotny (opcjonalnie)",
    callbackPortHint:
      "Pozostaw puste, a Amble wybierze wolny port. Ustaw tę opcję, jeśli sprzedawca potrzebuje dokładnego adresu zwrotnego.",
    callbackPortInvalid: "Użyj liczby całkowitej od 1024 do 65535.",
    keptClient:
      "Korzystanie z klienta {{clientId}}, który wprowadziłeś wcześniej.",
    useDifferentClient: "Użyj innego klienta",
    errors_MCP_OAUTH_PORT_BUSY:
      "Ten port zwrotny jest już używany. Zamknij to, co go używa, lub wybierz inny port i zaktualizuj adres u dostawcy.",
    errors_MCP_OAUTH_PORT_INVALID:
      "Port zwrotny musi być liczbą całkowitą z zakresu od 1024 do 65535.",
  },
  botsLearning: {
    switch: "Ucz się z moich czatów",
    hint: "Domyślnie wyłączone. Gdy ta opcja jest włączona, uruchamiana jest oddzielna rozmowa edukacyjna według poniższego harmonogramu, w której proponowane są wspomnienia i umiejętności do przejrzenia w sekcji Recenzja nauki. Nigdy niczego sama nie aprobuje.",
    needsSetup:
      "Aby włączyć tę opcję, wybierz poniżej rozmowę szkoleniową i harmonogram, a następnie zapisz konfigurację.",
    confirmTitle: "Uczysz się z moich czatów?",
    confirmMessage:
      "W swoim harmonogramie oddzielna rozmowa edukacyjna zawiera notatki z badań, które zarchiwizowałeś w tym celu Bot, oraz proponuje wspomnienia i umiejętności. Zatwierdzasz lub odrzucasz każdy z nich. Nic się nie zmieni bez Twojej zgody.",
    confirmOn: "Włącz",
    failed:
      "Nie udało się zmienić harmonogramu zajęć. Nic nie zostało zmienione.",
  },
  botsTeach: {
    title: "Naucz tego Bot",
    hint: "Opisz zadanie lub wklej wykonane kroki. Bot zamienia to w propozycje, które przeglądasz poniżej. Nic się nie zmienia, dopóki jednego nie zatwierdzisz, a Bot nie może zatwierdzić własnego.",
    modeDescribe: "Opisz to",
    modeSteps: "Wklej moje kroki",
    wantLabel: "Czym powinien się stać?",
    wantAny: "Niech Bot zadecyduje",
    wantFact: "Fakt",
    wantSkill: "Umiejętność",
    wantInstruction: "Instrukcja",
    titleLabel: "Imię (opcjonalnie)",
    textLabel: "Czego powinno się uczyć?",
    stepsLabel: "Kroki, które podjąłeś",
    counter: "{{count}} z {{max}} znaków",
    secret:
      "Wygląda na to, że zawiera hasło, klucz lub token. Usuń go i powiedz, gdzie Bot powinien cię o to poprosić. (BOT_TEACH_SECRET)",
    tooLong: "Zachowaj nauczanie do {{max}} znaków. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Zachowaj nazwę składającą się z {{max}} znaków. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Zezwól na badania w obszarze Dostęp i uprawnienia przed nauczaniem.",
    needLearning:
      "Zezwól na sprawdzone propozycje zajęć w obszarze Dostęp i uprawnienia przed rozpoczęciem nauczania.",
    needEnrollment:
      "Ta rozmowa nie jest zaliczana do nauki. Ucz z nowej, pustej rozmowy, z dozwoloną nauką.",
    needMemory:
      "Jawne wspomnienia specjalistyczne są wyłączone, więc możesz przeglądać fakty, ale nie zapisywać ich, dopóki na to nie pozwolisz.",
    limits: "Co najwyżej {{count}} propozycje pochodzą z jednego nauczania.",
    prepare: "Przygotuj prośbę o nauczanie",
    prepared:
      "Prośba o nauczanie przygotowana w niewysłanym Amble kompozytorze. Przejrzyj i wyślij tam. Propozycje pojawiają się poniżej w sekcji Sprawdzone szkolenia i nic się nie zmienia, dopóki ich nie zatwierdzisz.",
    failed:
      "Nie można przygotować prośby o nauczanie. Twój tekst nadal tu jest. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Zapisz moje kroki",
    recHint:
      "Rejestruje to, co klikasz i piszesz na tej karcie, dopóki nie przestaniesz. Hasła, numery kart, tokeny i inne wrażliwe pola nigdy nie są rejestrowane. Nic nie zostanie wysłane ani nauczone, dopóki nie zapoznasz się z krokami w Naucz tego Bot i wyślesz je samodzielnie. W tekście recenzji to, co wpiszesz lub wybierzesz, będzie widoczne tylko jako element zastępczy nazwany na cześć pola, nigdy jako wartość.",
    recIndicator: "Nagranie",
    recCount: "{{count}} kroków do tej pory",
    recStop: "Zatrzymaj nagrywanie",
    recFailed: "To nie zadziałało. Nic nie zostało nagrane. ({{code}})",
    recDone:
      "{{count}} zarejestrowanych kroków. Otwórz Naucz tego Bot (zakładka Wiedza, Nauka), aby przejrzeć je i wysłać do swojego Bot.",
    recDoneCut:
      "{{count}} zarejestrowanych kroków. Nagranie zostało obcięte do granic możliwości. Otwórz Naucz tego Bot (zakładka Wiedza, Nauka), aby to przejrzeć.",
    recDiscard: "Odrzuć nagranie",
    recReady:
      "Zapisałeś {{count}} kroków w przeglądarce Bot. Przejrzyj je i edytuj, a następnie przygotuj żądanie.",
    recUse: "Skorzystaj z moich nagranych kroków",
    recUsed:
      "Dodano nagrane kroki. Przejrzyj je przed przygotowaniem wniosku. Tekst strony w nich jest niezaufany i nie został uruchomiony.",
  },
  agentBrowserPreview: {
    title: "Używa przeglądarki",
    open: "Otwórz kartę",
    enlarge: "Powiększ podgląd",
    shrink: "Zmniejsz podgląd",
    hide: "Ukryj podgląd przeglądarki",
    secret: "Ukryty, gdy pole hasła jest aktywne",
    noPicture: "Brak obrazu z tej przeglądarki",
  },
  browserAgentAccess: {
    label: "Tylko agenci, którym zezwolę, mogą korzystać z przeglądarki",
    hintAll:
      "Każdy agent może korzystać z przeglądarki Amble, gdy narzędzia przeglądarki są włączone.",
    hintListed:
      "Z przeglądarki Amble mogą korzystać wyłącznie agenci i obszary robocze wymienione poniżej.",
    listLabel: "Dozwolone agenty i obszary robocze",
    listHelp:
      "Po jednym w wierszu, jako agent:ID lub obszar roboczy:ID. Agent utworzony przez innego agenta jest niedozwolony, chyba że on lub jego obszar roboczy znajduje się na liście.",
    placeholder: "obszar roboczy: identyfikator mojego obszaru roboczego",
    confirmTitle: "Pozwolić każdemu agentowi korzystać z przeglądarki?",
    confirmMessage:
      "Każdy agent na tym komputerze będzie mógł korzystać z przeglądarki Amble, łącznie z agentami utworzonymi przez innych agentów.",
    confirmAction: "Zezwalaj na wszystkich agentów",
    invalid: "Nie można odczytać: {{lines}}. Użyj agenta:ID lub workspace:ID.",
    status: {
      loading: "Wczytywanie…",
      saved: "Zapisano.",
      failed: "Nie udało się skontaktować z gospodarzem.",
    },
  },
  botsKnowledge: {
    researchSourcesNote:
      "Źródła podaje agent. Traktuj je jako dane referencyjne, a nie niezależnie zweryfikowany dowód.",
    researchStartTitle: "Rozpocznij zadanie badawcze",
    researchStartHint:
      "Zadaj pytanie. Możesz dodać maksymalnie trzy zapytania tematyczne i maksymalnie pięć źródeł publicznych URL. Amble przygotowuje żądanie na niewysłanym czacie; przeglądasz i wysyłasz.",
    researchSavedTitle: "Zapisane badania",
    researchEmpty:
      "Nie ma jeszcze zapisanych badań. Rozpocznij zadanie powyżej; Tutaj pojawiają się zapisy dotyczące badań agenta.",
    researchShowDetails: "Pokaż szczegóły",
    researchHideDetails: "Ukryj szczegóły",
    researchSourceCount: "Źródła: {{count}}",
    researchSourcesHeading:
      "Źródła (dane referencyjne przekazane przez agenta)",
    outcomeComplete: "Kompletny",
    outcomePartial: "Częściowy",
    outcomeFailed: "nie powiodło się",
    outcomeCancelled: "Anulowane",
    stateLoading: "Ładowanie rekordów…",
    stateDeniedHeadline: "Odmówiono dostępu do tych rejestrów",
    stateDeniedNext:
      "Sprawdź, czy ta rozmowa nadal ma Bots dostęp do Space, a następnie odśwież.",
    stateUnavailableHeadline: "Zapisy są niedostępne",
    stateUnavailableNext:
      "Ten komputer nie odpowiedział. Sprawdź, czy jest online i działa Amble, a następnie odśwież.",
    stateStaleHeadline: "Wyświetlanie zapisów z wcześniej",
    stateStaleNext:
      "Ostatnie odświeżenie nie powiodło się, więc to, co widzisz, może być nieaktualne. Odśwież, aby spróbować ponownie.",
    stateFailedHeadline: "Nie udało się wczytać rekordów",
    stateFailedNext:
      "Nic nie zostało zmienione. Odśwież, aby spróbować ponownie.",
    memoryOffTitle: "Pamięć jest wyłączona",
    memoryOffDetail:
      "Pamięć jest domyślnie wyłączona. Gdy jest wyłączona, na początku nowych sesji nic nie jest zapisywane ani stosowane. Włączenie tej opcji umożliwia dodawanie wspomnień; nadal zatwierdzasz każdego z nich.",
    memoryOnTitle: "Pamięć jest włączona",
    memoryOnDetail:
      "Zapisane wspomnienia są stosowane na początku nowych sesji. Możesz wyłączyć pamięć w obszarze Dostęp i uprawnienia.",
    memoryTurnOn: "Włącz pamięć",
    memoryWhat:
      "Wspomnienie jest stałym faktem stosowanym na początku nowych sesji. W tym celu jest on zapisywany na tym komputerze Bot. Usunięcie nie może cofnąć wysłanych rozmów.",
    memoryEmpty:
      "Nie ma jeszcze żadnych wspomnień. Wspomnienie jest stałym faktem stosowanym na początku nowych sesji. Zatwierdzasz każdy z nich; agenci mogą jedynie proponować.",
    memoryLoading: "Ładowanie wspomnień…",
    memoryNoMatch: "Żadne wspomnienia nie pasują.",
    memorySearch: "Szukaj wspomnień",
    memoryAddTitle: "Dodaj wspomnienie",
    memoryEditTitle: "Edytuj pamięć",
    memoryEditHint:
      "Edytujesz wersję {{revision}}. Zapisanie pierwszego sprawdza, czy nikt go nie zmieniał od chwili otwarcia.",
    memoryAdd: "Dodaj pamięć",
    memorySaveChanges: "Zapisz zmiany",
    memoryCancelEdit: "Anuluj edycję",
    memoryEdit: "Edycja",
    memoryRemove: "Usuń",
    memoryAdded: "Dodano pamięć.",
    memorySaved: "Pamięć zapisana.",
    memorySavedTitle: "Zapisane wspomnienia ({{count}})",
    memoryScope: "Zakres: {{bot}}, na tym komputerze",
    removeConfirmTitle: "Usunąć pamięć?",
    removeConfirmMessage:
      "Uniemożliwia to wycofanie tego w przyszłości Bot. Wcześniej wysłane prośby pozostają w ich rozmowach.",
    conflictTitle: "To wspomnienie uległo zmianie podczas edycji",
    conflictChecking: "Sprawdzam, co jest teraz zapisane…",
    conflictBody:
      "Najpierw zapisano inną zmianę i jest to teraz wersja {{revision}}. Twój tekst nadal znajduje się w poniższej formie i nic nie zostało nadpisane.",
    conflictGone:
      "To wspomnienie zostało usunięte przed zapisaniem. Twój tekst jest nadal w poniższym formularzu i nic nie zginęło.",
    conflictSavedNow: "Zapisano teraz:",
    conflictKeepMine: "Zachowaj mój tekst",
    conflictKeepNotice:
      "Twój tekst zostanie zachowany i teraz bazuje na najnowszej wersji. Przejrzyj go, a następnie wybierz Zapisz zmiany.",
    conflictSaveAsNew: "Zapisz moje jako nowe wspomnienie",
    conflictSaveAsNewNotice:
      "Twój tekst zostanie zachowany jako nowa wersja robocza pamięci. Wybierz opcję Dodaj pamięć, aby ją zapisać.",
    conflictDismiss: "Zamknij",
    conflictRemoveTitle: "Ta pamięć uległa zmianie, zanim została usunięta",
    conflictRemoveBody:
      "Jest to obecnie wersja {{revision}}, więc nie została usunięta. Przejrzyj bieżącą wersję, a następnie usuń ją ponownie, jeśli nadal chcesz.",
    conflictRemoveGone:
      "To wspomnienie zostało już usunięte. Nie ma nic więcej do zrobienia.",
    conflictReview: "Przejrzyj zapisane wspomnienia",
    learningLoading: "Ładowanie stanu nauki…",
    learningUnavailableHeadline: "Stan uczenia się niedostępny",
    learningUnavailableDetail:
      "Nie można wczytać zapisów tej rozmowy. Odśwież, aby spróbować ponownie.",
    learningHostHeadline: "Nauka jest niedostępna na tym komputerze",
    learningHostDetail:
      "Ten komputer nie mógł potwierdzić, że rozmowa jest nowa, więc nie może zarejestrować rozmów w procesie uczenia się. Zaktualizuj Amble na tym komputerze lub podłącz go ponownie, a następnie rozpocznij nową rozmowę edukacyjną.",
    learningOffHeadline: "Nauka jest wyłączona",
    learningOffEnrolledDetail:
      "Zezwól na sprawdzone propozycje szkoleń w obszarze Dostęp i uprawnienia, aby z nich korzystać.",
    learningOffLateDetail:
      "Ta rozmowa rozpoczęła się bez nauki, a rejestracja nie może zostać później zmieniona. Rozpocznij nową rozmowę edukacyjną, aby zebrać dowody i otrzymać propozycje.",
    learningNotEnrolledHeadline: "Niezapisany",
    learningNotEnrolledDetail:
      "Ta rozmowa nie została zarejestrowana na początku i nie można jej później zmienić. Rozpocznij nową rozmowę edukacyjną, aby zebrać dowody i otrzymać propozycje.",
    learningEnrolledHeadline: "Przyjęty",
    learningEvidence: "Zdobyte dowody",
    learningNoEvidence: "Nie ma jeszcze dowodów",
    learningWaiting: "Czekam na Twoją recenzję: {{count}}",
    learningNoneWaiting: "Żadne propozycje nie czekają",
    startLearning: "Rozpocznij nową rozmowę edukacyjną",
    startLearningHint:
      "Otwiera pustą rozmowę z tym Bot z dalszą nauką. Nic nie jest wysyłane i ta rozmowa pozostaje niezmieniona.",
    startLearningOpened:
      "Nowa pusta rozmowa jest gotowa. Wyślij tam swoją pierwszą wiadomość, aby rozpocząć naukę.",
    startLearningPolicyOff:
      "Nauka jest w tym przypadku wyłączona Bot. Włącz opcję Sprawdzone propozycje zajęć w ustawieniach Bot, a następnie spróbuj ponownie.",
    startLearningFailed: "Nie można otworzyć nowej rozmowy.",
    proposalsWaitingTitle: "Czekam na Twoją recenzję",
    proposalsHistoryTitle: "Historia",
    proposalsEmpty:
      "Nie ma jeszcze propozycji zajęć. Propozycje złożone przez agenta czekają tutaj na Twoją recenzję.",
    proposalApprove: "Zatwierdź",
    proposalReject: "Odrzuć",
    decisionPending: "oczekuje",
    decisionApproved: "Zatwierdzony",
    decisionRejected: "Odrzucony",
    kindMemory: "Pamięć",
    kindSkill: "Projekt umiejętności",
    approveMemoryConsequence:
      "Zatwierdzenie powoduje zapisanie dokładnie tego tekstu w pamięci tego komputera. Odrzucenie niczego nie ratuje.",
    approveSkillConsequence:
      "Zatwierdzenie akceptuje tylko tę wersję roboczą. Zastosowanie go otwiera okno przeglądu umiejętności. Odrzucenie niczego nie ratuje.",
  },
  botsSettings: {
    title: "Boty",
    scope: "Te ustawienia dotyczą Bot rozmów w {{host}}",
    activity: "Wszystko Bots na tym komputerze",
    connections: "Znajomości",
    botConnections: "Bot połączeń",
    modeOff: "Nigdy",
    modeAsk: "Zapytaj za każdym razem",
    modeAllowed: "Zawsze zezwalaj",
    hostOffHint: "Bots nie może używać połączeń poprzez Bot narzędzia",
    hostAskHint:
      "Każde użycie czeka na Twoją zgodę, nawet to, na które wcześniej wyraziłeś zgodę",
    hostAllowedHint:
      "Każdy Bot używa tylko tego, co dla niego włączyłeś. Wrażliwe działania wciąż wymagają",
    scopeNote:
      "Obejmuje połączenia Bots używane za pośrednictwem narzędzi Amble Bot, w tym nowe Bot czaty, zegarki i powiązane Slack wątki. Czat Bot może także korzystać z narzędzi swojego oprogramowania agenta w trybie uprawnień tego czatu. Te ustawienia tego nie zmieniają.",
    available: "Dostępne dla Bots",
    blocked: "Nigdy, za każdym Bot",
    unsupported: "Bots nie może jeszcze korzystać z tego rodzaju połączenia",
    noConnections: "Brak połączeń na tym komputerze",
    manageConnections: "Zarządzaj połączeniami",
    open: "Otwórz",
    computer: "Komputer",
    browser: "Dostęp przez przeglądarkę",
    browserOn:
      "Włączone dla każdego agenta. Bots przeglądaj tylko w przeglądarce wbudowanej w Amble.",
    browserOff: "Wyłączone dla każdego agenta",
    eachBot: "Każdy Bot",
    noBots: "Jeszcze nie Bots.",
    openBots: "Otwórz Bots",
    unnamed: "Nowy Bot",
    unknownBot: "Bot zapisane na tym komputerze",
    summary: "Połączenia: {{mode}}. Włączono: {{count}}",
    botOffHint: "To Bot nie może używać połączeń poprzez Bot narzędzia",
    botAskHint: "Każde użycie tego Bot czeka na Twoją zgodę",
    botAllowedHint:
      "To Bot wykorzystuje to, co dla niego włączyłeś. Wrażliwe działania wciąż wymagają",
    computerOff:
      "Ten komputer jest ustawiony na Nigdy, więc ten Bot nie może z nich korzystać",
    computerAsk: "Ten komputer pyta za każdym razem, na co pozwala Bot.",
    botServerOn: "W tym celu Bot",
    botServerOff: "Wyłączone za to Bot",
    botServerNotSetUp:
      "Nie skonfigurowano do tego Bot. Dodaj go ze strony Połączenia Bot.",
    openBotSettings: "Otwórz ustawienia Bot.",
    openBotSettingsHint:
      "Reguły komputerowe, harmonogramy, Spaces, pamięć i inne",
    defaults: "Wartości domyślne na tym urządzeniu",
    newChats: "Nowe czaty z tego urządzenia",
    loading: "Wczytywanie…",
    saving: "Zapisywanie…",
    offline: "Połącz się z tym komputerem, aby zmienić jego ustawienia Bot.",
    update:
      "Zaktualizuj Amble na tym komputerze, aby ustawić tutaj połączenia Bot.",
    failed: "Bot nie udało się odczytać ustawień połączenia ({{code}})",
    retry: "Spróbuj ponownie",
    conflict:
      "Ustawienia te zostały zmienione w innym miejscu. Przejrzyj je i spróbuj ponownie ({{code}})",
    saveFailed:
      "Nie udało się zapisać. Wyświetlone zostaną aktualne ustawienia komputera ({{code}})",
  },
  idleChatUnload: {
    title: "Wyładuj bezczynne czaty",
    hint: "Zwolnij pamięć na tym komputerze, zamykając oprogramowanie agenta bezczynnych czatów. Zapisane czaty zostaną wznowione przy następnej wiadomości.",
    off: "Wyłączone",
    minutes: "{{count}} min",
    unloaded: "Czat został wyładowany z pamięci.",
    retained:
      "Nie rozładowany. Czat jest zajęty, oczekuje na wprowadzenie danych lub trwają prace.",
    failed: "Nie udało się rozładować tego czatu. Spróbuj ponownie.",
    action: "Wyładuj z pamięci",
  },
  scheduleForm: {
    makeChanges: "Zmień zadanie lub rytm, aby zapisać ten harmonogram.",
    chooseHost: "Wybierz komputer, na którym chcesz utworzyć ten harmonogram.",
    chooseProject: "Wybierz projekt, aby utworzyć ten harmonogram.",
    chooseAgent: "Wybierz agenta, który utworzy ten harmonogram.",
    describeTask: "Opisz zadanie do zaplanowania.",
    chooseWorkspace: "Wybierz dostępną przestrzeń do pracy.",
    chooseModel: "Wybierz dostępny model.",
    checkCadence: "Sprawdź rytm harmonogramu.",
    availability:
      "Twój komputer musi być dostępny podczas wykonywania zadania.",
  },
  "Add a task": "Dodaj zadanie",
  "Needs attention": "Wymaga uwagi",
  Completed: "Ukończone",
  "Remove bot from project": "Usuń bota z projektu",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "Zapisana aplikacja została usunięta. Odśwież listę aplikacji, aby zaktualizować ten widok.",
      forgetAction: "Zapomnij aplikację na tym urządzeniu",
      forgetTitle: "Zapomnieć {{appName}} na tym urządzeniu?",
      forgetMessage:
        "Usuń zapisaną aplikację z tego urządzenia. Dostęp do hosta, inne aplikacje i parowanie komputerów pozostają niezmienione. Możesz dodać go ponownie za pomocą zaproszenia.",
      forgetConfirm: "Zapomnij o aplikacji",
      cancel: "Anuluj",
      forgetDenied:
        "Tej zapisanej aplikacji nie można tutaj zapomnieć. Odśwież listę aplikacji i spróbuj ponownie.",
      forgetUnavailable:
        "Zaktualizuj Amble, aby zapomnieć tę zapisaną aplikację na tym urządzeniu.",
      forgetStorageFailed:
        "Nie można usunąć zapisanej aplikacji. Odblokuj to urządzenie i spróbuj ponownie.",
      forgetFailed:
        "Nie można usunąć zapisanej aplikacji. Odśwież listę aplikacji i spróbuj ponownie.",
    },
  },
  orchestrate: {
    title: "Orkiestrować",
    renderError:
      "Nie można otworzyć programu Orchestrate. Zamknij to okno dialogowe i spróbuj ponownie. Twój czat jest nadal dostępny.",
    cancel: "Anuluj",
    saveAsDefault: "Zapisz jako domyślny",
    modeHeading: "Jak to powinno działać?",
    changeMode: "Zmień",
    taskLabel: "Zadanie",
    attachmentsTravel_one:
      "Załącznik {{count}} tego czatu jest przesyłany wraz z biegiem.",
    attachmentsTravel_other:
      "Załączniki {{count}} tego czatu są przesyłane wraz z przebiegiem.",
    attachmentsStayInChat_one:
      "W tym trybie używany jest tekst zadania. Załącznik {{count}} tego czatu pozostaje na czacie.",
    attachmentsStayInChat_other:
      "W tym trybie używany jest tekst zadania. Załączniki {{count}} tego czatu pozostają na czacie.",
    attachmentsUnsupported_one:
      "W tym trybie nie można przenieść załącznika {{count}} do tego czatu. Usuń go lub użyj opcji Na tym komputerze.",
    attachmentsUnsupported_other:
      "W tym trybie nie można przenosić załączników {{count}} tego czatu. Usuń je lub użyj opcji Na tym komputerze.",
    section: {
      whereItRuns: "Gdzie biegnie",
      models: "Modele",
      project: "Projekt",
    },
    mode: {
      local: {
        title: "Na tym komputerze",
        description: "Agent tego czatu uruchamia tutaj pomocników.",
        unavailableNoChat: "Otwórz czat, aby rozpocząć od niego pomocników.",
      },
      crossHost: {
        title: "Przez komputery",
        description: "Plany jednego komputera; inni robią części.",
        unavailableNoComputer: "Aby z tego skorzystać, sparuj inny komputer.",
      },
      remoteAgent: {
        title: "Zdalny agent tutaj",
        description: "Nad tym projektem pracuje model na innym komputerze.",
      },
    },
    task: {
      local: "Nad czym agent tego czatu powinien pracować z pomocnikami?",
      crossHost: "Co koordynator powinien podzielić pomiędzy komputery?",
      remoteAgent: "Nad czym powinien pracować zdalny model w tym projekcie?",
    },
    local: {
      mainAgentLabel: "Główny agent",
      mainAgentHint: "Twój obecny czat planuje pracę i uruchamia pomocników.",
      noModel: "Model, z którego korzysta ten czat.",
      noChatAgent: "Otwórz czat, aby rozpocząć od niego pomocników.",
      taskRequired: "Najpierw opisz zadanie.",
      agentBusy:
        "Ten agent jest zajęty. Poczekaj, aż tura się zakończy, lub ją zatrzymaj.",
      nativeCommandHelpers:
        "Polecenia natywne korzystają z zapisanych modeli pomocniczych. Przywróć te modele, zapisz ten wybór jako domyślny lub zamiast tego opisz zadanie.",
      helperModelsHint: "Pomocnicy zaczynają na tym komputerze od tych modeli.",
      noHelperModels:
        "Nie zapisano żadnych modeli pomocniczych. Główny agent wybierze pomocników od własnego dostawcy.",
      noProviders: "Żaden dostawca na tym komputerze nie jest jeszcze gotowy.",
      removeHelper: "Usuń model pomocniczy {{model}}",
      startHelpers: "Uruchom pomocników",
    },
  },
  remoteAgent: {
    modelFromLabel: "Modelka z",
    modelFromHint:
      "Model działa na drugim komputerze; jego narzędzia plikowe działają tutaj.",
    chooseComputer: "Wybierz komputer",
    chooseModelHint: "Wybierz model",
    noOtherComputer:
      "Żaden inny komputer nie jest podłączony do tego komputera.",
    noUsableComputer:
      "Włącz udostępnianie modelu na innym komputerze, aby móc korzystać z jego modeli.",
    noProject: "Najpierw otwórz projekt na tym komputerze.",
    selectionLimit: "Ten komputer ma już maksymalnie 32 modele zdalne.",
    selectionSaveFailed: "Nie można zapisać tego modelu na tym komputerze.",
    savingSelection: "Zapisywanie modelu na tym komputerze…",
    capabilityNote:
      "Może czytać, edytować i tworzyć pliki w tym projekcie. Polecenia terminala nie są jeszcze dostępne dla modeli zdalnych.",
    start: "Uruchom zdalnego agenta",
    state: {
      ready: "Udostępnianie modeli",
      loading: "Sprawdzanie modeli…",
      offline:
        "Offline · podłącz ponownie ten komputer, aby móc korzystać z jego modeli",
      unsupported: "Potrzebuje aktualizacji, aby udostępniać modele",
      denied: "Udostępnianie modelu jest wyłączone na tym komputerze",
      noRunnableModel:
        "Żaden model na nim nie może jeszcze rozpocząć tutaj agenta.",
    },
    stateSuffix: {
      ready: "Udostępnianie modeli",
      loading: "Sprawdzanie…",
      offline: "Nieaktywny",
      unsupported: "Wymagana aktualizacja",
      denied: "Dzielenie się",
    },
    blocked: {
      hostUnsupported:
        "Zaktualizuj ten komputer, aby uruchomić model z innego.",
      hostDisconnected:
        "Połącz się z tym komputerem, aby uruchomić agenta zdalnego.",
      noComputer:
        "Sparuj inny komputer, aby korzystać z działającego na nim modelu.",
      noSharing: "Włącz udostępnianie modelu na drugim komputerze.",
      noTask: "Najpierw opisz zadanie.",
      chooseComputer: "Wybierz komputer, który udostępnia model.",
      chooseModel: "Wybierz model z tego komputera.",
      modelNotSaved:
        "Zapisuję ten model na tym komputerze. Spróbuj ponownie za chwilę.",
    },
    runsOnLabel: "Działa dalej",
    chooseProject: "Wybierz projekt",
    searchProjects: "Wyszukaj projekty",
    noMatchingProjects: "Brak pasujących projektów.",
    noSharingDetail:
      "Żaden komputer nie udostępnia jeszcze modeli temu komputerowi.",
  },
  localApps: {
    open: "Otwórz aplikację",
    start: "Uruchom aplikację",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Otwórz w Studio",
    unavailableProject:
      "Ten projekt nie jest obecnie dostępny na tym komputerze.",
    empty: "Ten projekt nie ma jeszcze aplikacji, którą można by wyświetlić.",
    setUp: "Skonfiguruj polecenia startowe",
    nativeNote:
      "Aplikacje komputerowe otwierają się we własnych oknach. Amble nie może przenieść już działającego na przód.",
    showDesktop: "Pokaż aplikacje komputerowe i zapisane",
    backToApps: "Powrót do Pulpitu zdalnego",
    status: {
      unavailable: "Niedostępne",
      stopped: "Zatrzymano",
      running: "Działa we własnym oknie",
      ready: "W gotowości",
      checking: "Sprawdzanie gotowości",
      notReady: "Biegnę, nie jestem gotowy",
      private: "Otwiera widok prywatny",
    },
    chooseHost: {
      message: "Wybierz komputer do wyświetlenia.",
      action: "Wybierz komputer",
    },
    title: "Pulpit zdalny",
  },
  manager: {
    plannedOutput: "Planowane wyjście",
    journey: {
      approval: "Aprobata",
      work: "praca",
      approved: "Zatwierdzony",
      notStarted: "Nie rozpoczęto",
      unknown: "Stan niedostępny",
      workFinished: "Praca skończona",
    },
    newProject: "Utwórz projekt",
    newProjectApproval:
      "Uruchom zadanie zatwierdza utworzenie tego projektu i obszaru roboczego.",
    computer: "Komputer",
    plannedWorkspace: "Planowane miejsce pracy",
    title: "Menedżer",
    delegatedTask: "Zadanie z innego komputera",
    hostScope: "Wśród projektów",
    projectScope: "Ten projekt",
    tasksTeams: "Zadania i zespoły",
    tasks: "Zadania",
    teams: "Zespoły",
    noTasks: "Nie ma jeszcze żadnych zadań",
    noTeams: "Nie ma jeszcze żadnych zespołów",
    loading: "Menedżer ładowania",
    offline: "Komputer offline",
    unavailable: "Menedżer niedostępny",
    unsupported: "Ten dostawca nie obsługuje Menedżera",
    denied: "Dostęp menedżera niedostępny",
    retry: "Spróbuj ponownie",
    chooseComputer: "Wybierz komputer",
    connect: "Łączyć",
    editProposal: "Edytuj propozycję",
    startTask: "Rozpocznij zadanie",
    stopTask: "Zatrzymaj zadanie",
    saveProposal: "Zapisz propozycję",
    cancelConfirmTitle: "Zatrzymać to zadanie?",
    cancelConfirmMessage:
      "Zatrzymaj pozostałą pracę tego zadania. Inne zadania i rozmowy trwają.",
    cancelConfirmAction: "Zatrzymaj zadanie",
    review: "Przegląd",
    reviewer: "Recenzent",
    openReviewer: "Otwórz czat recenzenta",
    openOutput: "Otwórz wyjście",
    output: "Wyjście",
    sources: "Źródła",
    team: "Zespół",
    details: "Szczegóły zespołu i modelu",
    sourceUnavailable: "Wybrane źródło jest niedostępne",
    loadMore: "Załaduj więcej",
    back: "Wstecz",
    close: "Zamknij",
    save: "Zapisz",
    titleLabel: "Tytuł",
    outcome: "Oczekiwany wynik",
    purpose: "Zamiar",
    role: "Rola",
    provider: "Dostawca",
    model: "Model",
    outputPath: "Ścieżka wyjściowa",
    maxWorkers: "Pracownicy pracujący jednocześnie",
    runningSeconds: "Czas działania (sekundy)",
    costLimit: "Zgłoszony limit kosztów (USD)",
    limitsHint:
      "Można egzekwować tylko limity obsługiwane przez wybranego dostawcę",
    projectContext: "Opis projektu i źródła",
    description: "Opis projektu",
    noSources: "Brak wybranych źródeł",
    addSource: "Dodaj źródło",
    removeSource: "Usuń źródło",
    sourceTitle: "Nazwa źródła",
    sourcePath: "Ścieżka związana z projektem",
    sourceFormat: "Format",
    sourceProvider: "Dostawca złącza",
    sourceUrl: "Wybrano łącze HTTPS.",
    sourceLocal: "Plik lokalny",
    sourceConnector: "Łącze złącza",
    saveContext: "Zapisz opis i źródła",
    saveTeam: "Zapisz drużynę",
    teamName: "Nazwa zespołu",
    teamPurpose: "Cel zespołu",
    addSpecialist: "Dodaj specjalistę",
    specialists: "Specjaliści",
    revisionConflict: "Ten zapis uległ zmianie. Odśwież przed zapisaniem.",
    uncertain: "Wynik jest niepewny. Odśwież przed ponowną próbą.",
    invalid: "Przejrzyj wprowadzone wartości",
    saveFailed: "Nie udało się zapisać. Sprawdź połączenie i spróbuj ponownie.",
    scopeChanged: "Wybrany komputer lub projekt uległ zmianie",
    reviewUnavailable: "Dowody przeglądu są niedostępne",
    unknownCost: "Raportowanie kosztów niedostępne",
    noProjectContext: "Konfiguracja projektu niedostępna",
    state: {
      proposed: "Zaproponowano",
      awaiting_approval: "Oczekiwanie na zatwierdzenie",
      queued: "W kolejce",
      working: "W trakcie",
      needs_input: "Potrzebuje Twojego wkładu",
      in_review: "W recenzji",
      ready: "Gotowy do przeglądu",
      complete: "Kompletny",
      failed: "nie powiodło się",
      cancelled: "Anulowane",
      uncertain: "Niepewny",
      waiting_remote: "Czekam na komputer",
    },
    reviewState: {
      pending: "Recenzja w toku",
      working: "Przeglądanie",
      passed: "Recenzja przeszła",
      needs_rework: "Wymaga przeróbki",
      unavailable: "Recenzja niedostępna",
      stale: "Recenzja nieaktualna",
      failed: "Przegląd nie powiódł się",
    },
  },
  library: {
    projectsHeading: "Projekty",
    allComputers: "Wszystkie komputery",
    connected: "{{n}} podłączony",
    connection: {
      noticeTitle: "{{host}} wymaga uwagi",
      offlineDescription:
        "Projekty na tym komputerze będą niedostępne do czasu ponownego połączenia.",
      needsAttentionOne: "{{n}} wymaga uwagi",
      needsAttentionMany: "{{n}} wymagają uwagi",
      retry: "Ponów próbę połączenia",
      retrying: "Ponawiam próbę…",
      review: "Przejrzyj połączenie",
      details: "Szczegóły połączenia",
    },
    title: "Twoje projekty",
    subtitle:
      "Kontynuuj od miejsca, w którym przerwałeś, lub rozpocznij coś nowego.",
    searchPlaceholder: "Znajdź projekt…",
    searchPlaceholderCompact: "Znajdź projekt…",
    searchClear: "Wyczyść wyszukiwanie",
    actions: {
      newProject: "Nowy projekt",
      addProject: "Dodaj projekt",
      addComputer: "Dodaj komputer",
      connectHost: "Połącz się z hostem",
      justChat: "Po prostu porozmawiaj",
    },
    filters: {
      all: "Wszystkie",
      recent: "Ostatnie",
      running: "W toku",
    },
    states: {
      openFolderFailed: "Nie można otworzyć tego folderu.",
      noHostsTitle: "Nie ma jeszcze komputerów",
      noHostsDescription: "Podłącz komputer, aby zobaczyć tutaj jego projekty.",
      browserHostTitle: "Twoja przeglądarka potrzebuje hosta Amble.",
      browserHostDescription:
        "Połącz się z Amble działającym na komputerze, aby pracować z projektami i agentami. Otwórz Amble na tym komputerze, a następnie połącz się tutaj, korzystając z łącza parującego lub kodu QR. Potrzebujesz gospodarza? Pobierz Amble poniżej.",
      noProjectsTitle: "Nie ma jeszcze żadnych projektów",
      noProjectsDescription: "Aby rozpocząć, dodaj projekt lub otwórz folder.",
      noMatchTitle: "Brak pasujących projektów",
      noMatchDescription: "Wypróbuj inne wyszukiwanie lub filtr.",
      noRunningTitle: "Nic nie działa",
      noRunningDescription:
        "Projekty pojawiają się tutaj, gdy aplikacja lub agent jest aktywny.",
      offline:
        "Niektóre komputery są offline. Projekty zapisane w pamięci podręcznej pozostają dostępne.",
    },
    status: {
      scripts: "Skrypty działają",
      appRunning: "Aplikacja działa",
      working: "W trakcie",
      needsInput: "Wymaga wkładu",
      ready: "Gotowy do przeglądu",
      failed: "nie powiodło się",
      idle: "Bezczynny",
      unknown: "Niedostępne",
      compact: {
        ready: "W gotowości",
        needsInput: "Wejście",
        working: "W trakcie",
        scripts: "Skrypty",
        unknown: "Niedostępne",
        unknownOffline: "Nieaktywny",
      },
    },
    card: {
      openAction: "Otwórz",
      open: "Otwórz {{name}}",
      detailsAction: "Szczegóły",
      details: "Szczegóły dla {{name}}",
      noWorkspaces: "Brak obszarów roboczych",
      workspaceCountOne: "{{n}} obszar roboczy",
      workspaceCountMany: "{{n}} obszary robocze",
      hostCountMany: "{{n}} komputery",
      offlineHosts: "{{n}} offline",
      mostRecent: "Najnowsza rozmowa",
      noRecentTask: "Brak niedawnej rozmowy",
    },
    setup: {
      heading: "Zacznij coś nowego",
      addProject: {
        title: "Dodaj projekt",
        description: "Wyszukuj, przeglądaj, klonuj lub utwórz folder projektu",
      },
      importSession: {
        title: "Zaimportuj rozmowę",
        description:
          "Kontynuuj sesję agenta lub przynieś kontekst z ChatGPT, Claude i innych czatów",
      },
      setupProviders: {
        title: "Połącz modele AI",
        description: "Claude Kod, Codex i więcej",
      },
      pairDevice: {
        title: "Sparuj urządzenie",
        description: "Podłącz telefon do tego komputera",
      },
    },
  },
  productNavigation: {
    allProjects: "Wszystkie projekty",
    connection: {
      checking: "Sprawdzam połączenie z {{host}}…",
      connecting: "Łączę z {{host}}…",
      reconnecting: "Ponowne łączenie z {{host}}…",
      failed: "Nie można połączyć się z {{host}}",
      retry: "Spróbuj ponownie",
      retryLabel: "Spróbuj ponownie połączyć się z {{host}}",
      connections: "Znajomości",
      connectionsLabel: "Ustawienia połączenia dla {{host}}",
    },
    hostCard: {
      openSettingsLabel: "Otwórz ustawienia {{host}}.",
      addDevice: "Dodaj urządzenie",
      chooseComputer: "Wybierz komputer",
      refreshComputers: "Odśwież komputery",
      refreshError: {
        discovery:
          "Wyszukiwanie w pobliżu jest niedostępne. Sprawdzono zapisane połączenia. (NET_DISCOVERY_BLOCKED)",
        connection:
          "Niektóre komputery nie mogły się połączyć. Sprawdź ustawienia połączenia i spróbuj ponownie.",
      },
    },
    workspaceTools: {
      back: "Powrót do podglądów i narzędzi",
      previewErrorsTitle: "Podgląd błędów",
      previewErrorsSubtitle: "Ostrzeżenia i błędy z uruchomionej aplikacji",
    },
  },
  backgroundProcesses: {
    title: "W tle",
    scope: "Natywne polecenia powłoki w tej konwersacji.",
    unavailable:
      "Stan procesu w tle jest niedostępny. Sprawdź połączenie, a następnie odśwież.",
    unsupported: "Ten dostawca nie obsługuje kontroli procesów w tle.",
    stopUnsupported:
      "Zatrzymywanie poszczególnych procesów jest niedostępne dla tego dostawcy.",
    refresh: "Odśwież",
    stateRunning: "W toku",
    stateUnavailable: "Stan niedostępny",
    shell: "Polecenie powłoki {{number}}",
    stop: "Zatrzymaj",
    stopping: "Zatrzymanie…",
  },
  uiRecovery: {
    openProjects: "Otwórz projekty",
    workspaceMissing:
      "Ten obszar roboczy nie znajduje się już na liście. Być może został zarchiwizowany, usunięty lub nie został załadowany.",
    noMatchingAddons: "Żadne dodatki nie pasują do tych filtrów.",
    interfaceSavesImmediately:
      "Wybranie interfejsu powoduje jego natychmiastowe zapisanie na tym urządzeniu.",
    saveAndContinue: "Zapisz i kontynuuj",
    accessSaveHint:
      "Zapisz i kontynuuj powoduje zastosowanie zmian w nazwie tego komputera i ustawieniach dostępu.",
    overwriteTitle: "Zastąpić wersję na tym komputerze?",
    overwriteMessage:
      "Wersja na tym komputerze zostanie zastąpiona niezapisaną wersją roboczą.",
    addFolderTitle: "Dodaj projekt",
    addFolderMessage: "Dodać ten folder do projektów? {{path}}",
  },
  bots: {
    newBot: "Nowy bot",
    deleteBot: "Usuń bota",
    hostBrowserUnavailable:
      "Nie można uruchomić przeglądarki na tym komputerze. Spróbuj ponownie lub sprawdź, czy komputer działa i czy ma zainstalowaną przeglądarkę.",
    hostBrowserAllow: "Zezwól na automatyzację przeglądarki tego komputera",
    hostBrowserHint:
      "Specjalista ten korzysta z przeglądarki na własnym komputerze. Zezwolenie na to powoduje otwarcie tam karty przeglądarki.",
  },
  "Give this bot a task": "Daj temu botowi zadanie",
  "Choose an outcome and when to check in.":
    "Wybierz wynik i kiedy się zgłosić.",
  "Refreshing tasks…": "Odświeżanie zadań…",
  "{{count}} more tasks": "{{count}} więcej zadań",
  "Active tasks": "Aktywne zadania",
  Scheduled: "Zaplanowane",
  "Task options": "Opcje zadań",
  "Task actions: {{name}}": "Działania związane z zadaniem: {{name}}",
  "Task details": "Szczegóły zadania",
  "Hide task details": "Ukryj szczegóły zadania",
  "Bot actions: {{name}}": "Bot akcje: {{name}}",
  "Hide task form": "Ukryj formularz zadania",
  compareImplementations: {
    title: "Porównaj wdrożenia",
    experimental: "Eksperymentalny",
    hint: "Spróbuj tego samego zadania z dwoma agentami w oddzielnych drzewach roboczych. Zapisane porównania pozostają dostępne po wyłączeniu.",
    startEntry: "Wypróbuj dwa sposoby",
    savedEntry: "Zapisane porównania",
    back: "Powrót do obszaru roboczego",
    readOnly:
      "Ten eksperyment jest wyłączony. Zapisane porównania są tylko do odczytu; przebiegi pozostają w swoich obszarach roboczych.",
    unavailable:
      "Aby skorzystać z porównań, otwórz projekt na podłączonym komputerze, którego jesteś właścicielem.",
    loading: "Ładowanie zapisanych porównań…",
    task: "Zadanie",
    taskPlaceholder: "Opisz zadanie, które powinni wykonać obaj agenci",
    profile: "Podejdź do profilu {{side}}.",
    profilePlaceholder: "Wybierz profil agenta",
    noProfiles:
      "Skonfiguruj profil agenta w Ustawienia > AI i agenci > Oprogramowanie agenta.",
    cost: "Dwa uruchomienia zużywają mniej więcej dwa razy więcej zasobów dostawcy. Każdy działa w swoim własnym drzewie roboczym.",
    cleanBase:
      "Zacznij od czystej gałęzi z zatwierdzonymi zmianami. Niezatwierdzone pliki nie są kopiowane.",
    start: "Rozpocznij dwa biegi",
    refresh: "Odśwież biegi",
    empty: "Brak zapisanych porównań dla tego obszaru roboczego.",
    approach: "Podejście {{side}}",
    base: "Baza {{head}} · cel {{branch}}",
    openRun: "Otwarty bieg",
    changes: "Zmiany",
    stop: "Zatrzymaj ten bieg",
    use: "Użyj tego",
    useTitle: "Podejście zintegrowane {{side}}?",
    useMessage:
      "Połącz zatwierdzone zmiany tego podejścia w {{branch}}. Both przejazdy muszą zostać zatrzymane, a obie kasy czyste. Drugie drzewo robocze zostaje zachowane.",
    cancel: "Anuluj",
    archive: "Archiwizuj inny przebieg",
    archiveTitle: "Zarchiwizować drugi przebieg?",
    archiveMessage:
      "Zarchiwizuj swojego agenta i obszar roboczy. Amble może usunąć to zarządzane drzewo robocze. Niezatwierdzone zmiany wymagają najpierw odzyskania w obszarze roboczym.",
    recovery:
      "Otwórz przebiegi, aby sprawdzić nieznane wyniki lub rozwiązać Git konflikty. Żadna akcja nie jest podejmowana automatycznie.",
    refreshFirst:
      "Zatrzymaj oba przebiegi, przejrzyj zmiany i wyniki testów, a następnie Odśwież przebiegi przed dokonaniem wyboru.",
    historicalTests:
      "Testy: {{status}} · nagrane {{time}} · aktualna treść niezweryfikowana",
    noTests:
      "Testy: niedostępne. Uruchom testy w obszarze roboczym tego uruchomienia.",
    needsInput: "Potrzebuje Twojego wkładu",
    testStatuses: {
      running: "W toku",
      passed: "zakończono pomyślnie",
      failed: "nie powiodło się",
      cancelled: "Anulowane",
      unknown: "Nieznane",
    },
    diffLoading: "Ładowanie zmian…",
    diffUnavailable:
      "Zmiany są niedostępne. Otwórz widok Zmiany tego przebiegu, aby sprawdzić dostęp i limity.",
    diffEmpty: "Nie zgłoszono żadnych zmian w odniesieniu do przejętej bazy.",
    operationError:
      "Nie można zakończyć działania porównawczego ({{code}}). Zanim przejdziesz dalej, sprawdź ten komputer i oba obszary robocze.",
    phases: {
      preparing: "Przygotowanie drzew roboczych",
      running: "Rozpoczęły się biegi",
      review: "Gotowy do porównania",
      integrating: "Wynik integracji w oczekiwaniu",
      integrated: "Wybrane podejście zintegrowane",
      unknown: "Wynik nieznany",
    },
    statuses: {
      pending: "Przydział w oczekiwaniu",
      prepared: "Drzewo robocze gotowe",
      starting: "Uruchamianie",
      initializing: "Inicjowanie",
      running: "W trakcie",
      idle: "Zatrzymano",
      error: "Błąd uruchomienia",
      closed: "Zamknięte",
      unknown: "Nieznane",
      archived: "Zarchiwizowane",
    },
  },
  verificationRuns: {
    refresh: "Odśwież historię",
    linkConversation: "Połącz bieżącą rozmowę",
    offline:
      "Połącz się z tym komputerem, aby przejrzeć zapisane przebiegi testowe.",
    denied:
      "Dostęp do zapisanych przebiegów nie jest już dostępny dla tego obszaru roboczego.",
    artifactCaptured: "Schwytany {{time}}",
    referenceSaved: "Odniesienie {{time}}",
    title: "Zapisane przebiegi testowe",
    localOnly:
      "Zapisano na tym urządzeniu. Wyniki mają charakter historyczny; aktualna treść nie jest weryfikowana.",
    empty: "Brak zapisanych przebiegów testowych dla tego obszaru roboczego.",
    checking: "Sprawdzasz dostęp?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE? Za pomocą tego połączenia nie można uzyskać dostępu do zapisanych przebiegów.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED? Nie udało się zapisać historii. Potwierdzenie zostanie zachowane do ponownej próby.",
    latest: "Ostatni bieg",
    select: "Przejrzyj ten bieg",
    selected: "Wybrane do recenzji",
    forget: "Zapomnij",
    forgetTitle: "Zapomnieć zapisany bieg?",
    forgetMessage:
      "Usuwa zapisane metadane tego urządzenia. Testy, rozmowy i pliki są przechowywane.",
    cancel: "Anuluj",
    openConversation: "Otwarta rozmowa",
    openArtifact: "Podgląd zapisanego artefaktu",
    refsUnavailable:
      "Zapisane referencje są niedostępne lub nie są już autoryzowane.",
    link: "Połącz wybrane zrzuty ekranu",
    linked: "Wybrane zapisane referencje połączone.",
    missing:
      "Niewysłane lub brakujące zrzuty ekranu nie mogą zostać zapisane jako odniesienia do historii.",
    pending: "Wynik nie został zgłoszony",
    captured: "Zapisano {{time}}",
    finished: "Zakończono {{time}}",
    started: "Rozpoczęto {{time}}",
  },
  artifactsLibrary: {
    published: "Opublikowany",
    timeFrame: "Ramy czasowe",
    timeFrames: {
      last30: "Ostatnie 30 dni",
      last60: "Ostatnie 60 dni",
      last90: "Ostatnie 90 dni",
      all: "Cały czas",
    },
    emptyTimeFrame: "Brak artefaktów w tym przedziale czasowym",
    filters: "Filtry i porządek",
    title: "Artefakty",
    thumbnailLoading: "Ładowanie miniatury...",
    thumbnailUnavailable: "Miniatura niedostępna",
    search:
      "Szukaj według nazwy, projektu, obszaru roboczego lub ścieżki pliku",
    searchMore: "Znajdź więcej",
    moreAvailable:
      "Znajdź więcej, aby kontynuować wyszukiwanie zapisanych rozmów.",
    clearSearch: "Wyczyść wyszukiwanie artefaktów",
    clearFilters: "Wyczyść filtry",
    computer: "Komputer",
    project: "Projekt",
    workspace: "Obszar roboczy",
    type: "Typ",
    sort: "Zamówienie",
    allComputers: "Wszystkie komputery",
    allProjects: "Wszystkie projekty",
    allWorkspaces: "Wszystkie obszary robocze",
    allTypes: "Wszystkie typy",
    all: "Wszystkie artefakty",
    favorites: "Ulubione",
    favorite: "Ulubiony {{name}}",
    unfavorite: "Usuń {{name}} z ulubionych",
    preview: "Podgląd {{name}}",
    conversation: "Otwórz rozmowę dla {{name}}",
    refresh: "Odśwież",
    retry: "Spróbuj ponownie",
    opening: "Otwieram artefakt…",
    unavailable:
      "Ten artefakt jest niedostępny. Sprawdź połączenie komputera i dostęp do projektu, a następnie spróbuj ponownie. [ARTIFACT_NIEDOSTĘPNY]",
    empty: "Nie ma jeszcze artefaktów w zapisanych rozmowach",
    noMatches: "Żadne artefakty nie pasują do tych filtrów",
    loading: "Przeglądanie zapisanych rozmów…",
    incomplete:
      "Nie można przeszukać niektórych komputerów. Połącz się ponownie i odśwież, aby spróbować ponownie.",
    connect: "Podłącz komputer z Projektów, aby przeglądać jego artefakty",
    openLibrary: "Otwórz projekty",
    results_one:
      "{{count}} artefakt · daty pokazują ostatnie zapisane odniesienie",
    results_other:
      "{{count}} artefakty · daty pokazują najnowsze zapisane odniesienia",
    resultsSoFar_one:
      "{{count}} artefakt dotychczas · wyszukiwanie nie zostało zakończone",
    resultsSoFar_other:
      "{{count}} artefakty do tej pory · wyszukiwanie jest niekompletne",
    sortOrder: {
      latest: "Najpierw najnowsze",
      oldest: "Najpierw najstarszy",
      name: "Nazwa A–Z",
    },
    archive: "Archiwizuj",
    archived: "Zarchiwizowane",
    restore: "Przywrócić",
    delete: "Usuń",
    cancel: "Anuluj",
    deleteConfirm:
      "Usunąć ten artefakt i wszystkie jego wersje? Tego nie można cofnąć.",
    kind: {
      generated: "Stworzony przez agenta",
      working: "Pliki robocze",
      screenshot: "Zrzuty ekranu",
      recording: "Nagrania",
      file: "Udostępnione pliki",
    },
    subtitle: "Pliki z zapisanych rozmów i elementy opublikowane przez agentów",
    previewPublished: "Podgląd opublikowany {{name}}",
    publishedAll: "Wszystko opublikowane",
    publishedType: "Opublikowano: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "Obraz",
      diagram: "Diagram",
    },
    showArchived: "Pokaż zarchiwizowane opublikowane",
    publishedLoadFailed:
      "Nie można załadować elementów opublikowanych w dniu {{computer}}.",
    publishedRetry: "Spróbuj ponownie opublikować elementy w {{computer}}",
    publishedUnlinked:
      "Ukryte opublikowane elementy: {{count}}. Opublikowane elementy nie są połączone z projektem ani obszarem roboczym.",
    publishedOutsideTimeFrame:
      "Starsze pozycje opublikowane poza tymi ramami czasowymi: {{count}}. Wybierz opcję Cały czas, aby je zobaczyć.",
    publishedOpenFailed: "Nie można otworzyć tego opublikowanego elementu.",
    publishedNoReply:
      "Komputer nie odpowiedział. Sprawdź ten element przed ponowną próbą.",
  },
  spreadsheet: {
    editable: "Edytowalne",
    unsaved: "Niezapisane zmiany",
    saveChanges: "Zapisz zmiany",
    cellValue: "Komórka {{address}} wartość lub formuła",
    conflict:
      "Plik został zmieniony na komputerze. Załaduj ponownie, aby sprawdzić przed zapisaniem.",
    editFailed:
      "Nie można zapisać tych zmian. Komórki chronione, scalone, tablicowe lub ze wspólną formułą mogą wymagać programu Excel. Twoje zmiany zostaną zachowane.",
    editNote:
      "Edytuj wartości komórek lub formuły. Excel ponownie oblicza formuły po otwarciu. Poprzedź tekst apostrofem, aby zachować go jako tekst.",
    viewOnly: "Tylko do odczytu",
    zoom: "Brzęczenie",
    download: "Pobierać",
    downloadFile: "Pobierz {{filename}}",
    saveFailed:
      "Nie można zapisać tego arkusza kalkulacyjnego. Spróbuj pobrać ponownie. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "Zapisz lub udostępnij otwarty arkusz.",
    open: "Otwórz arkusz kalkulacyjny",
    readOnly: "Tylko do odczytu · Formuły pokazują zapisane wyniki",
    rows: "Wiersze {{start}}–{{end}} z {{count}}",
    previous: "Poprzednie rzędy",
    next: "Kolejne rzędy",
    limited:
      "Podgląd ograniczony do pierwszych 10 000 wierszy i 200 kolumn. Otwórz w aplikacji arkusza kalkulacyjnego, aby zobaczyć resztę.",
    selectCell: "Wybierz komórkę, aby przeczytać jej pełną wartość i formułę.",
    empty: "Ten arkusz jest pusty.",
    failed:
      "Nie można odczytać tego arkusza kalkulacyjnego. Może być uszkodzony lub chroniony hasłem. Otwórz go w aplikacji arkusza kalkulacyjnego.",
    tooLarge:
      "Ten arkusz kalkulacyjny przekracza limit podglądu. Wybierz plik o rozmiarze mniejszym niż 8 MB lub otwórz go w aplikacji arkusza kalkulacyjnego.",
    unavailable:
      "Host nie zwrócił bajtów arkusza kalkulacyjnego. Spróbuj pobrać z menu Pliki.",
    unsupported:
      "Wybierz plik Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), CSV lub TSV.",
  },
  reviewPacket: {
    checksUnavailable: "Nie udało się przechwycić kontroli podglądu.",
    filesUnavailable: "Nie udało się przechwycić zmienionych plików.",
    omittedChecks: "{{count}} kontrole pominięte przez limit pakietów.",
    omittedFiles: "{{count}} pliki pominięte przez limit pakietów.",
    imageLimit: "Do 8 obrazów PNG/JPEG · 8 MB każdy · Łącznie 24 MB.",
    listLimit: "Wyświetlanie do 40 przechwyceń.",
    imageName: "{{name}} ({{number}})",
    viewImage: "Zobacz {{name}}",
    previewUnavailable:
      "Podgląd zrzutu ekranu jest niedostępny. Wybierz ostatnie przechwycenie w formacie PNG lub JPEG.",
    title: "Przejrzyj wynik",
    reviewResult: "Przejrzyj wynik",
    changes: "Zmiany",
    scope: "{{project}} na {{computer}}",
    explanation:
      "Przechwytuj kontrole podglądu i podsumowania zmienionych plików, a następnie wybieraj zrzuty ekranu do archiwum recenzji.",
    prepare: "Przechwytuj wyniki",
    captureHint:
      "Zbiera podsumowania zmienionych plików, kontrole podglądu HTTP i dostępne obserwacje konsoli w celu przeglądu lub eksportu. Uruchom testy projektu osobno.",
    refresh: "Przechwytuj ponownie",
    checking: "Przechwytywanie wyników…",
    checkLimit:
      "Kontrole podglądu weryfikują HTTP odpowiedzi. Testy projektów i błędy po stronie przeglądarki nie są sprawdzane.",
    noChecks: "Nie zwrócono żadnych zarejestrowanych kontroli podglądu.",
    noFiles: "Nie zwrócono żadnych zmienionych plików.",
    unavailable: "Połącz ten obszar roboczy, aby uchwycić wyniki recenzji.",
    captured: "Schwytany {{time}}",
    screenshots: "Zrzuty ekranu i adnotacje",
    noScreenshots:
      "Dołącz zrzut ekranu do rozmowy lub dodaj adnotację do podglądu, aby był on dostępny tutaj.",
    select: "Uwzględnij {{name}}",
    selected: "Dołączony",
    include: "Włączać",
    notes: "Przejrzyj notatki",
    notesPlaceholder: "Na co powinien zwrócić uwagę recenzent?",
    export: "Export ZIP",
    exporting: "Przygotowuję archiwum…",
    exported: "Przygotowano archiwum recenzji.",
    failed:
      "Nie można przygotować archiwum recenzji. Spróbuj ponownie, używając mniejszej liczby zrzutów ekranu.",
    share: "Udostępnij aplikację",
    shareHint:
      "Udostępnianie korzysta z istniejących kontroli dostępu do aplikacji i zaproszeń.",
    files: "Zmienione pliki (niezatwierdzone)",
    checks: "Kontrole podglądu",
    partial:
      "Niektóre wyniki są niedostępne. Ich status pozostanie widoczny w archiwum.",
    close: "Zamknij",
  },
  linkActions: {
    openInApp: "Otwórz w Amble",
    openInDefaultBrowser: "Otwórz w domyślnej przeglądarce",
    openLink: "Otwórz łącze",
    copyLink: "Kopiuj link",
  },
};
