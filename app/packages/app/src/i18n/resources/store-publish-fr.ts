/** French translation of the mobile (Google Play / App Store) Publish workflow. */
export const storePublishFr = {
  loadingLocal: "Chargement des options de build local…",
  title: "Publier",
  unavailable:
    "La publication n'est pas disponible pour cette connexion. Demandez au propriétaire de l'ordinateur d'autoriser Publier.",
  trigger: { label: "Publier ce projet", text: "Publier" },
  header: { fallbackProject: "Ce projet", fallbackComputer: "l’ordinateur sélectionné" },
  destination: { heading: "Où souhaitez-vous publier ?", current: "Destination : {{target}}" },
  steps: { setup: "Configuration", review: "Vérification", publish: "Publication" },
  store: {
    group: "Boutique",
    androidTagline: "Android",
    iosTagline: "iPhone et iPad",
    openPlayConsole: "Ouvrir Google Play Console",
    openAppStoreConnect: "Ouvrir App Store Connect",
  },
  disconnected: {
    title: "Connectez-vous à votre ordinateur",
    description:
      "La publication s’exécute sur votre ordinateur. Reconnectez-vous pour continuer ; vos réglages sont conservés ici.",
  },
  source: {
    label: "Compiler depuis",
    saved: "Votre choix par défaut pour ce projet est enregistré sur cet appareil.",
    locked: "Espace de travail actuel synchronisé sur ce Mac",
    currentTitle: "Espace de travail actuel",
    currentHint: "Utilise les fichiers sur lesquels vous travaillez en ce moment.",
    branchTitle: "Une autre branche",
    branchHint:
      "Basculez cet espace de travail sur la branche choisie avant de compiler. Commitez d’abord les modifications locales.",
  },
  branch: {
    loading: "Recherche des branches...",
    none: "Ce projet n’a aucune branche git : il n’y a donc rien à publier. Connectez-le d’abord à git, ou publiez l’arborescence actuelle.",
    chooseLabel: "Choisissez une branche à publier",
    searchPlaceholder: "Rechercher une branche",
    noMatch: "Aucune branche correspondante",
    choose: "Choisir une branche",
  },
  consent: {
    title: "Lire la configuration de ce projet ?",
    body: "Publish ne peut vérifier l'identité de l'app et les réglages de publication qu'en exécutant le code de configuration de ce projet. Amble demande une fois par projet, puis à chaque modification de app.config.js ou app.config.ts.",
    action: "Lire la configuration",
  },
  status: { done: "Terminé", manual: "Étape manuelle", todo: "À faire" },
  link: {
    openDocs: "Ouvrir la documentation",
    openFailed: "Impossible d’ouvrir votre navigateur. Ouvrez {{url}} manuellement.",
    storeOpenFailed: "Impossible d’ouvrir la boutique. Ouvrez {{url}} dans votre navigateur.",
  },
  entry: {
    saving: "Enregistrement...",
    androidIdLabel: "Nom de package Google Play",
    iosIdLabel: "Identifiant de bundle App Store",
    saveAppId: "Enregistrer l’ID de l’app",
    appIdHint:
      "Cet ID permanent relie les builds à votre fiche sur la boutique. Utilisez le même ID que votre app existante, ou choisissez-en un pour une nouvelle app.",
    credentialPlaceholder: "Collez le contenu de la clé JSON",
    credentialHint:
      "Cette clé permet à votre ordinateur d’envoyer des fichiers vers votre compte de boutique. Elle reste sur cet ordinateur et est exclue des commits.",
    credentialLabel: "JSON des identifiants de la boutique",
    saveKey: "Enregistrer la clé",
  },
  prereq: {
    helpLabel: "Aide pour {{label}}",
    next: "Ensuite : {{fix}}",
    openGuide: "Ouvrir le guide",
    moreDetail: "Plus de détails",
    lessDetail: "Moins de détails",
    installing: "Installation...",
    back: "Retour",
    whatIsNeeded: "Ce qu’il faut",
  },
  running: {
    title: "Compilation et envoi en cours…",
    body: "Votre ordinateur prépare le build signé et l’envoie à {{store}}. Cela peut prendre plusieurs minutes.",
    keepRunning:
      "Laissez Amble et votre ordinateur allumés. Vous pouvez fermer cette feuille et revenir voir le résultat.",
  },
  uncertain: {
    title: "En attente de confirmation",
    checkStore: "Vérifier la boutique",
    resolved: "J’ai vérifié : la publication s’est arrêtée",
  },
  failed: {
    title: "La publication nécessite votre attention",
    saved:
      "Vos réglages sont enregistrés. Une nouvelle vérification ne lancera pas un autre envoi.",
    retry: "Vérifier et réessayer",
  },
  setup: {
    finish_one: "Terminer la configuration · {{count}} restante",
    finish_other: "Terminer la configuration · {{count}} restantes",
    oneMore: "Encore une étape avant de publier",
    completeOnce:
      "À faire une seule fois. Amble réutilisera vos réglages enregistrés pour les prochaines mises à jour.",
    updating: "Mise à jour de la configuration…",
    checking: "Vérification de la configuration…",
    showingLast: "Dernière vérification affichée pendant que Amble recherche des changements.",
    checklist: "Liste de configuration",
    checkAgain: "Vérifier à nouveau",
    saving: "Enregistrement de la configuration…",
    incomplete: "La configuration est incomplète",
    reconnect: "Reconnectez-vous à votre ordinateur",
    remaining_one: "{{count}} étape de configuration restante",
    remaining_other: "{{count}} étapes de configuration restantes",
    continueToReview: "Passer à la vérification",
  },
  result: {
    title: "Envoi réussi",
    ios: "Votre build est prêt à être traité dans App Store Connect. Vérifiez-le là-bas avant de le publier.",
    another: "Publier une autre mise à jour",
    done: "Terminé",
  },
  ready: {
    title: "Prêt à publier",
    titleUpdate: "Prêt à publier une mise à jour",
    settings: "Vos réglages enregistrés sont prêts. Vérifiez la destination, puis publiez.",
    chooseTrack: "Choisissez un canal de publication à l’étape suivante",
    storeProcessing: "Traitement par la boutique",
    fromBranch: "Depuis la branche {{branch}}",
    fromWorkspace: "Depuis votre espace de travail actuel, modifications locales comprises",
    versionBump: "La version Android sera incrémentée pour cet envoi.",
    androidNext:
      "Continuez pour choisir votre canal et vérifier la publication. Rien n’est encore envoyé.",
    iosNext: "Publier compile votre app et l’envoie pour traitement par la boutique.",
  },
  review: {
    heading: "Choisissez votre publication",
    intro: "Vérifiez qui pourra recevoir ce build avant de publier.",
    trackLabel: "Canal Google Play",
    afterUpload: "Après l’envoi",
    internalOnly:
      "Cet ordinateur ne prend en charge que les brouillons internes. Mettez Amble à jour sur l’ordinateur pour choisir un autre canal ou soumettre une publication.",
    draftTitle: "Enregistrer comme brouillon",
    draftHint: "Terminez la publication dans Play Console.",
    submitTitle: "Soumettre la publication",
    submitHint: "Publication après les vérifications obligatoires de Google.",
    ack: "Je comprends que cela soumet une publication de production publique, qui peut devenir disponible après l’approbation de Google Play.",
    confirmDraft: "Envoyer le brouillon",
    confirmSubmit: "Soumettre la publication",
    confirmProduction: "Soumettre la publication de production",
    confirmIos: "Créer la publication",
    backToReview: "Retour à la vérification",
    effectIos:
      "Publier compile le .ipa App Store sur ce Mac et l’envoie pour traitement dans App Store Connect.",
    effectIosUpload: "Votre build sera envoyé pour traitement dans App Store Connect.",
    effectDraft: "Publier compile et envoie un brouillon. Votre app ne devient pas publique.",
    effectSubmit:
      "Google Play peut exiger une vérification ou une configuration supplémentaire avant que cette publication soit disponible.",
  },
  tracks: {
    internal: "Test interne",
    alpha: "Test fermé",
    beta: "Test ouvert",
    production: "Production",
    internalHint: "Vos testeurs internes",
    alphaHint: "Les groupes de test que vous avez choisis",
    betaHint: "Toute personne pouvant rejoindre votre test",
    productionHint: "Votre audience Google Play",
  },
  summary: {
    destination: "Destination",
    googlePlayTrack: "Google Play · {{track}}",
    appId: "ID de l’app",
    appIdMissing: "Non indiqué par cet ordinateur",
    version: "Version actuelle",
    versionCode: "Code de version actuel",
    atBuild: "Déterminé par le projet lors de la compilation",
    willIncrement:
      "Le processus de publication du projet incrémente le code de version avant la compilation. Le code final est confirmé par le build.",
    staticNote:
      "Les valeurs de version proviennent de la configuration statique du projet. Des réglages de build dynamiques peuvent les remplacer.",
    buildSource: "Source du build",
    branchValue: "Branche : {{branch}}",
    workspaceValue: "Espace de travail actuel",
    workspaceBranchValue: "Espace de travail actuel · {{branch}}",
    dirty:
      "Votre espace de travail contient des modifications non commitées. Un build de l’espace de travail actuel les inclut.",
    release: "Publication",
    releaseIos: "Envoi pour traitement par App Store Connect",
    releaseDraft: "Brouillon · non publié aux utilisateurs",
    releaseSubmit: "Soumission · soumise à la vérification de Google Play",
    androidNote:
      "La fiche de la boutique, les captures d’écran, les pays et les groupes de testeurs existants restent tels que configurés dans Play Console. Une publication de production soumise vise toute l’audience configurée, pas un pourcentage progressif.",
    iosNote:
      "Vérifiez le build traité et les exigences de soumission dans App Store Connect avant la publication.",
  },
  androidResult: {
    draft:
      "Votre build est un brouillon sur le canal {{track}}. Il n’est pas encore public. Vérifiez-le et publiez-le dans Google Play Console.",
    submitted:
      "Votre build a été soumis à {{track}}. La vérification de Google Play, les réglages de publication et l’éligibilité du canal déterminent quand il sera disponible. Consultez son statut dans Google Play Console.",
  },
  messages: {
    signing:
      "La signature a échoué. Vérifiez la configuration de signature de publication de l’app et la clé d’envoi, puis relancez la vérification et réessayez.",
    access:
      "La destination a refusé l’accès. Vérifiez le compte de la boutique, la clé enregistrée et les autorisations de publication, puis relancez la vérification et réessayez.",
    build:
      "La compilation a échoué. Corrigez les erreurs de build du projet sur votre ordinateur, puis relancez la vérification et réessayez.",
    stopped:
      "La publication s’est arrêtée avant la fin. Vérifiez le build du projet et les réglages de destination sur votre ordinateur, puis relancez la vérification et réessayez.",
    connectFirst:
      "Connectez-vous à votre ordinateur, puis vérifiez à nouveau. Vos réglages sont enregistrés.",
    releaseUnconfirmed:
      "Cet ordinateur n’a pas pu confirmer la destination de publication choisie. Mettez Amble à jour sur l’ordinateur et vérifiez à nouveau avant de publier.",
    checkFailed:
      "Impossible de vérifier ce projet. Reconnectez-vous à votre ordinateur et vérifiez à nouveau. Aucune publication n’a été lancée.",
    consentFailed:
      "Impossible de lire la configuration de ce projet. Reconnectez-vous à l'ordinateur et réessayez.",
    saveFailed:
      "Impossible d’enregistrer ces informations. Reconnectez-vous à votre ordinateur et réessayez.",
    installing: "Installation de l’outil d’envoi sur votre ordinateur…",
    installUnconfirmed:
      "Impossible de confirmer l’installation. Vérifiez les prérequis avant de réessayer.",
    trackUnconfirmed:
      "L’envoi est terminé, mais l’ordinateur n’a pas confirmé le canal ni l’état de publication choisis. Consultez Google Play Console avant de lancer un autre envoi.",
    resultUnconfirmed:
      "L’ordinateur n’a pas confirmé le résultat. La publication est peut-être encore en cours. Vérifiez la boutique et l’ordinateur avant de lancer un autre envoi.",
    appIdInvalid:
      "Utilisez un ID d’app tel que com.votresociete.app. Sur Android, chaque partie doit commencer par une lettre.",
    keyTooLarge:
      "Cette clé est trop volumineuse. Collez uniquement le fichier de clé JSON de la boutique.",
    keyIncomplete: "Collez la clé JSON complète, accolades d’ouverture et de fermeture comprises.",
    keyNotObject: "Collez l’objet de clé JSON que vous avez téléchargé depuis la boutique.",
    keyNeeds: "Cette clé nécessite {{fields}}. Vérifiez que vous avez copié le fichier entier.",
  },
  host: {
    appIdentity: "Identité de l’app",
    pushWork: "Pousser votre travail",
    credentials: "Identifiants {{store}}",
    androidProject: "Projet Android",
    androidTools: "Outils de compilation Android",
    releaseSigning: "Signature de publication",
    appleHardware: "Matériel Apple",
    iosBuild: "Build iOS",
    identityOk: "Ce projet est publié sous l’identifiant {{identifier}}.",
    identityMissing: "Ce projet n’a pas encore d’identifiant de bundle ni de nom de package.",
    identityFixAndroid:
      "Définissez expo.android.package dans app.json (ou app.config.js), puis vérifiez à nouveau.",
    identityFixIos:
      "Définissez expo.ios.bundleIdentifier dans app.json (ou app.config.js), puis vérifiez à nouveau.",
    identityDynamic: "L’identité de l’app de ce projet dépend d’une configuration exécutable.",
    identityDynamicFix:
      "Ouvrez Publier dans un client Amble à jour pour lire la configuration de ce projet et vérifier la publication.",
    gitOk: "Votre travail sera commité et poussé vers {{target}}.",
    gitNoRemote: "Ce projet n’a aucun dépôt distant git vers lequel pousser.",
    gitNone: "Ce projet n’est pas connecté à git.",
    gitFix:
      "Connectez le projet à un dépôt distant git, ou choisissez de publier l’arborescence actuelle.",
    fastlaneOk: "L’outil d’envoi, fastlane, est installé sur cet ordinateur.",
    fastlaneMissing: "L’outil d’envoi, fastlane, n’est pas installé sur cet ordinateur.",
    fastlaneFix:
      "Installez fastlane une seule fois (gratuit et open source), puis vérifiez à nouveau. Exécutez : {{command}}",
    credentialsOk: "Un fichier d’identifiants {{store}} est connecté à ce projet.",
    credentialsMissing: "Aucun identifiant {{store}} n’est connecté à ce projet.",
    credentialsFix:
      "Placez {{file}} dans .amble/store/ à l’intérieur du projet, ou faites pointer {{env}} vers ce fichier. Gardez les identifiants hors des commits.",
    androidProjectGenerated: "Le projet Android natif est généré.",
    androidProjectWillGenerate: "Le projet Android natif sera généré avant la compilation.",
    toolsOk: "Un JDK et le SDK Android sont disponibles sur cet ordinateur.",
    toolsMissing: "Les outils de compilation Android ne sont pas disponibles sur cet ordinateur.",
    toolsFix: "Installez un JDK et le SDK Android, puis vérifiez à nouveau.",
    signingOk:
      "Une configuration de signature de publication avec un vrai keystore d’envoi est en place.",
    signingMissing:
      "Ce projet n’a aucune signature de publication Android : un build serait signé en mode debug et rejeté par Play.",
    signingFix:
      "Ajoutez un signingConfig de publication avec votre keystore d’envoi (pas debug.keystore) dans android/app/build.gradle.",
    hostOk: "Ce Mac peut signer et envoyer le build iOS.",
    hostManual: "Les builds iOS doivent être signés et envoyés depuis un Mac.",
    hostFix: "Lancez Amble sur un Mac pour compiler et envoyer cette app.",
    iosReadyGenerated:
      "Xcode archivera et exportera le .ipa App Store. Le projet iOS natif est généré.",
    iosReadyWillGenerate:
      "Xcode archivera et exportera le .ipa App Store. Le projet iOS natif sera généré avant la compilation.",
    iosMissing:
      "Xcode et ses outils en ligne de commande sont nécessaires pour compiler et signer l’app iOS.",
    iosFix:
      "Installez Xcode, ouvrez-le une fois et connectez-vous avec votre Apple ID, puis vérifiez à nouveau.",
    reasonNoIdentity:
      "Ce projet n’a pas encore son propre identifiant de bundle ni son propre nom de package.",
    nextNoIdentity:
      "Définissez l’identifiant de l’app dans les réglages du projet, puis réessayez.",
    reasonNoArtifact: "Aucun build signé à soumettre pour l’instant.",
    nextNoArtifact: "Générez d’abord un artefact pour la boutique, puis soumettez ce fichier.",
    reasonArtifactMissing: "Le fichier du build signé est introuvable.",
    nextArtifactMissing: "Régénérez l’artefact, puis soumettez le nouveau fichier.",
    reasonNeedsMac: "Les envois iOS nécessitent du matériel Apple pour livrer le build.",
    nextNeedsMac: "Lancez ceci sur un Mac. Voir {{doc}}.",
    reasonNoFastlane:
      "L’outil d’envoi vers la boutique, fastlane, n’est pas installé sur cet ordinateur.",
    nextNoFastlane: "Installez fastlane une seule fois (gratuit et open source), puis réessayez.",
    nextConnectCredentials: "Connectez vos identifiants de boutique, puis réessayez.",
    reasonConfigCode:
      "L’identité de l’app de ce projet n’a pas été vérifiée, car sa configuration exécute du code du projet.",
    nextConfigCode:
      "Ouvrez Publier dans un client Amble à jour pour lire la configuration de ce projet et vérifier la publication.",
    savedCredential:
      "Enregistré dans .amble/store/{{file}} sur cet ordinateur. Il n’est jamais envoyé à Amble.",
    savedIdentityAndroid: "{{identifier}} enregistré comme expo.android.package dans app.json.",
    savedIdentityIos: "{{identifier}} enregistré comme expo.ios.bundleIdentifier dans app.json.",
    credentialNotJson:
      "Ce n’est pas un JSON valide. Collez le fichier de clé entier, accolades comprises.",
    credentialNotKey:
      "Ce JSON n’est pas un fichier de clé. Collez l’objet que vous avez téléchargé.",
    credentialMissingFields:
      "Il manque {{fields}} à cette clé. Vérifiez que vous avez téléchargé le bon fichier.",
    noAppJson:
      "Aucun app.json n’a été trouvé dans ce projet. Créez-en un, ou définissez l’identité avec app.config.js.",
    appJsonNotObject: "app.json ne contient pas d’objet JSON.",
    appJsonInvalid: "app.json n’est pas un JSON valide. Corrigez-le, puis réessayez.",
  },
  screenshots: {
    prepare: "1. Préparer les tests de captures d’écran",
    iosOne:
      "Sur un Mac, générez le projet iOS natif si besoin. Dans Xcode, créez une cible UI Test et partagez son scheme.",
    iosTwo:
      "Ajoutez SnapshotHelper.swift de Fastlane et le test de départ à cette cible. Modifiez le Snapfile avec le chemin de votre ios/*.xcworkspace, le scheme partagé et les noms des simulateurs installés. Le test appelle setupSnapshot avant le lancement et capture l’écran d’accueil ; ajoutez de la navigation pour d’autres écrans.",
    androidOne:
      "Générez d’abord le projet Android natif. Pour Expo, exécutez npx expo prebuild --platform android. Cette étape n’envoie aucune publication.",
    androidTwo:
      "Ajoutez les dépendances screengrab et de test AndroidX, AndroidJUnitRunner et les autorisations de captures en debug décrites dans le guide. Définissez le package et MainActivity dans le test de départ.",
    androidThree:
      "Compilez l’app debug et les tests d’instrumentation avec les tâches Gradle assembleDebug et assembleAndroidTest. Définissez app_package_name, app_apk_path et tests_apk_path dans le Screengrabfile, puis démarrez un émulateur ou connectez un appareil autorisé.",
    preview:
      "Prévisualisez chaque modèle avant de le créer. Les fichiers existants sont conservés. La régénération des dossiers natifs peut supprimer les tests ; gardez votre configuration sous gestion de version.",
    openGuide: "Ouvrir le guide de configuration de Fastlane",
    linkFailed:
      "Impossible d’ouvrir le guide. Vérifiez la connexion de votre navigateur et réessayez.",
    captureFrame: "2. Capturer · 3. Encadrer (facultatif)",
    captureText:
      "La capture exécute vos tests avec les langues et appareils configurés. L’encadrement utilise ImageMagick et télécharge les cadres d’appareil au premier lancement. Les images iOS se trouvent dans fastlane/screenshots ; celles d’Android dans fastlane/metadata/android.",
    reviewUse: "4. Vérifier et utiliser dans la fiche de la boutique",
    reviewIos:
      "Vérifiez les images capturées sur le Mac. Dans Envoi, activez Envoyer les captures d’écran lors de l’envoi vers App Store Connect. Les images App Store encadrées nécessitent un Framefile.json avec un arrière-plan et les dimensions de sortie exigées par la boutique.",
    reviewAndroid:
      "Vérifiez les images capturées sur l’ordinateur, puis ajoutez-les à votre fiche Google Play dans Play Console. L’action de publication Android de Amble envoie le build ; les modifications des captures et de la fiche se font dans Play Console.",
  },
  guide: {
    "app-identity": {
      title: "Définir l’identité de l’app",
      p1: "Chaque publication sur une boutique nécessite l’identifiant de bundle (Apple) ou le nom de package (Google Play) propre au projet. Il doit correspondre à l’app que vous avez déjà créée sur la boutique.",
      p2: "Dans app.json, définissez expo.android.package pour Google Play et expo.ios.bundleIdentifier pour l’App Store. Ne réutilisez pas l’identité d’une autre app.",
      p3: "Après l’avoir définie, lancez un nouveau build pour que l’identifiant soit intégré à l’app.",
      link1: "Référence de la configuration d’app Expo",
    },
    "git-source": {
      title: "Publier depuis une branche",
      p1: "Publier l’arborescence actuelle ne nécessite pas git. Publier depuis une branche exige que le projet soit un dépôt git avec cette branche disponible : Amble bascule sur la branche, puis compile son état commité.",
      p2: "Amble ne change jamais de branche tant que l’arbre de travail contient des modifications non commitées. Commitez-les ou mettez-les de côté (stash) d’abord, ou publiez l’arborescence actuelle.",
      p3: "Vos identifiants de boutique restent dans .amble/ à l’intérieur du projet ; Amble ne les inclut jamais dans un commit.",
      link1: "Dépôts distants git",
    },
    "install-fastlane": {
      title: "Installer fastlane",
      p1: "fastlane est l’outil gratuit et open source qui envoie votre build signé vers Google Play ou App Store Connect. Il s’exécute sur votre ordinateur et ne nécessite aucun compte Amble.",
      p2: "Il nécessite Ruby 3.1 ou plus récent. Sur macOS, le plus simple est Homebrew, qui apporte son propre Ruby : exécutez brew install fastlane. Si Ruby est déjà installé, exécutez gem install fastlane.",
      p3: "Vérifiez que tout fonctionne avec fastlane --version, puis revenez ici et vérifiez à nouveau. Amble peut lancer l’installation pour vous s’il trouve un gestionnaire de paquets compatible.",
      link1: "Guide d’installation de fastlane",
      link2: "Projet fastlane (MIT)",
    },
    "play-credentials": {
      title: "Connecter Google Play",
      p1: "Ouvrez Play Console, allez dans Détails du compte et notez l’ID du projet Google Cloud indiqué.",
      p2: "Dans ce projet Google Cloud, activez l’API Google Play Android Developer, puis créez un compte de service et téléchargez sa clé JSON.",
      p3: "Dans Play Console, ouvrez Utilisateurs et autorisations et invitez l’adresse e-mail du compte de service. Accordez-lui les autorisations de publication.",
      p4: "Enregistrez le JSON téléchargé sous .amble/store/play-service-account.json dans le projet, ou faites pointer la variable d’environnement SUPPLY_JSON_KEY vers ce fichier. Gardez-le hors des commits.",
      p5: "Vous pouvez vérifier la clé avec fastlane run validate_play_store_json_key json_key:<path>.",
      link1: "Configuration de Play dans fastlane",
      link2: "Ouvrir Google Play Console",
    },
    "apple-credentials": {
      title: "Connecter App Store Connect",
      p1: "Dans App Store Connect, ouvrez Utilisateurs et accès, puis Intégrations, puis API App Store Connect, et créez une clé d’équipe avec accès à l’envoi.",
      p2: "Notez l’Issuer ID et le Key ID, puis téléchargez le fichier .p8. Apple ne permet de le télécharger qu’une seule fois : conservez-le en lieu sûr.",
      p3: "Regroupez key_id, issuer_id et le contenu du .p8 dans un seul fichier JSON. Enregistrez-le sous .amble/store/asc-api-key.json, ou faites pointer ASC_API_KEY_PATH vers ce fichier.",
      p4: "C’est une clé d’envoi. Ce n’est ni la clé des achats intégrés ni le mot de passe de votre Apple ID.",
      link1: "Utiliser l’API App Store Connect",
      link2: "Ouvrir App Store Connect",
    },
    "android-signing": {
      title: "Configurer la signature de publication",
      p1: "Google Play rejette un bundle signé avec le keystore debug : le projet a donc besoin de son propre keystore d’envoi. Conservez le keystore et ses mots de passe en lieu sûr ; les perdre vous empêcherait de mettre l’app à jour.",
      p2: "Générez-en un avec keytool, puis ajoutez un signingConfig de publication qui pointe vers le storeFile dans android/app/build.gradle et utilisez-le dans le build type release.",
      p3: "Amble refuse de compiler tant que seule la configuration debug du modèle est présente, car le bundle obtenu ne serait pas accepté.",
      link1: "Identifiants locaux Expo",
      link2: "Signature des apps Android",
    },
    "android-toolchain": {
      title: "Installer les outils de compilation Android",
      p1: "Un build de publication nécessite un JDK et le SDK Android. Android Studio installe les deux en une seule étape.",
      p2: "Android Studio définit ANDROID_HOME pour vous. Si vous avez installé le SDK autrement, définissez ANDROID_HOME ou ANDROID_SDK_ROOT afin que Gradle le trouve.",
      p3: "Amble réutilise le Gradle wrapper du projet : inutile d’installer Gradle séparément.",
      link1: "Installer Android Studio",
    },
    "ios-build": {
      title: "Compiler iOS sur ce Mac",
      p1: "Apple exige que les builds iOS soient signés et envoyés depuis un Mac. Amble exécute le build ici, puis envoie le .ipa App Store.",
      p2: "Installez Xcode et ses outils en ligne de commande, ouvrez Xcode une fois et connectez-vous avec votre Apple ID. Amble utilise la signature automatique de Xcode : inutile d’exporter certificats ou profils.",
      p3: "Amble incrémente expo.ios.buildNumber avant chaque publication pour qu’App Store Connect accepte un nouvel envoi. La clé App Store Connect envoie le build ; elle ne le signe pas.",
      link1: "Signature de code avec fastlane",
      link2: "Introduction aux builds Expo",
    },
    "build-android": {
      title: "Compiler et envoyer le bundle",
      p1: "Amble incrémente expo.android.versionCode, génère le projet natif s’il est absent et lance pour vous le build de publication Gradle.",
      p2: "Le build produit un .aab dans android/app/build/outputs/bundle/release/app-release.aab.",
      p3: "Les envois démarrent sur le canal interne sous forme de publication en brouillon. Passez en production lors d’une étape distincte et délibérée, une fois vos tests terminés.",
      link1: "Canaux de publication Google Play",
    },
  },
} as const;
