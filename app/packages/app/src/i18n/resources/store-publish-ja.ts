/** Japanese translation for the mobile (Google Play / App Store) Publish workflow. */
export const storePublishJa = {
  loadingLocal: "ローカルビルドの設定を読み込み中…",
  title: "公開",
  unavailable:
    "この接続では公開できません。コンピューターの所有者に「公開」を許可するよう依頼してください。",
  trigger: { label: "このプロジェクトを公開", text: "公開" },
  header: { fallbackProject: "このプロジェクト", fallbackComputer: "選択中のコンピュータ" },
  destination: { heading: "どこに公開しますか?", current: "公開先: {{target}}" },
  steps: { setup: "セットアップ", review: "確認", publish: "公開" },
  store: {
    group: "ストア",
    androidTagline: "Android",
    iosTagline: "iPhone と iPad",
    openPlayConsole: "Google Play Console を開く",
    openAppStoreConnect: "App Store Connect を開く",
  },
  disconnected: {
    title: "コンピュータに接続",
    description:
      "公開はお使いのコンピュータで実行されます。再接続して続行してください。設定はここに保存されています。",
  },
  source: {
    label: "ビルド元",
    saved: "このプロジェクトの既定値はこのデバイスに保存されています。",
    locked: "この Mac と同期済みの現在のワークスペース",
    currentTitle: "現在のワークスペース",
    currentHint: "今作業しているファイルを使用します。",
    branchTitle: "別のブランチ",
    branchHint:
      "ビルド前にこのワークスペースを選択したブランチに切り替えます。先にローカルの変更をコミットしてください。",
  },
  branch: {
    loading: "ブランチを検索中...",
    none: "このプロジェクトには git ブランチがないため、リリース元がありません。先に git に接続するか、現在のツリーを公開してください。",
    chooseLabel: "リリース元のブランチを選択",
    searchPlaceholder: "ブランチを検索",
    noMatch: "一致するブランチはありません",
    choose: "ブランチを選択",
  },
  consent: {
    title: "このプロジェクトの設定を読み取りますか？",
    body: "Publish がアプリ ID と公開設定を確認するには、このプロジェクトの設定コードを実行する必要があります。Amble はプロジェクトごとに一度、app.config.js または app.config.ts が変わったときに再度確認します。",
    action: "設定を読み取る",
  },
  status: { done: "完了", manual: "手動の手順", todo: "未対応" },
  link: {
    openDocs: "ドキュメントを開く",
    openFailed: "ブラウザを開けませんでした。{{url}} を手動で開いてください。",
    storeOpenFailed: "ストアを開けませんでした。ブラウザで {{url}} を開いてください。",
  },
  entry: {
    saving: "保存中...",
    androidIdLabel: "Google Play のパッケージ名",
    iosIdLabel: "App Store のバンドル ID",
    saveAppId: "アプリ ID を保存",
    appIdHint:
      "この ID は変更できず、ビルドをストアの掲載情報に紐付けます。既存アプリと同じ ID を使うか、新しいアプリ用の ID を決めてください。",
    credentialPlaceholder: "JSON キーの内容を貼り付け",
    credentialHint:
      "このキーにより、コンピュータからストアアカウントにアップロードできます。キーはそのコンピュータ上にのみ保存され、コミットには含まれません。",
    credentialLabel: "ストア認証情報の JSON",
    saveKey: "キーを保存",
  },
  prereq: {
    helpLabel: "{{label}} のヘルプ",
    next: "次の手順: {{fix}}",
    openGuide: "ガイドを開く",
    moreDetail: "詳細を表示",
    lessDetail: "詳細を隠す",
    installing: "インストール中...",
    back: "戻る",
    whatIsNeeded: "必要なもの",
  },
  running: {
    title: "ビルドとアップロード中…",
    body: "コンピュータが署名済みビルドを準備し、{{store}} に送信しています。数分かかる場合があります。",
    keepRunning:
      "Amble とコンピュータを起動したままにしてください。このシートを閉じても、あとで結果を確認できます。",
  },
  uncertain: {
    title: "確認待ち",
    checkStore: "ストアを確認",
    resolved: "確認しました。リリースは停止しています",
  },
  failed: {
    title: "公開に対応が必要です",
    saved: "設定は保存されています。再確認しても、新たなアップロードは始まりません。",
    retry: "確認して再試行",
  },
  setup: {
    finish_other: "セットアップを完了 · 残り {{count}} 件",
    oneMore: "公開前にあと 1 つ手順が必要です",
    completeOnce:
      "これらは一度だけ行えば完了です。以降の更新では、Amble が保存済みの設定を再利用します。",
    updating: "セットアップを更新中…",
    checking: "セットアップを確認中…",
    showingLast: "Amble が変更を確認している間は、前回の確認結果を表示しています。",
    checklist: "セットアップのチェックリスト",
    checkAgain: "再確認",
    saving: "セットアップを保存中…",
    incomplete: "セットアップが完了していません",
    reconnect: "コンピュータに再接続",
    remaining_other: "セットアップの残り手順: {{count}} 件",
    continueToReview: "確認へ進む",
  },
  result: {
    title: "アップロードが完了しました",
    ios: "ビルドは App Store Connect で処理を待っています。リリース前にそちらで内容を確認してください。",
    another: "別のアップデートを公開",
    done: "完了",
  },
  ready: {
    title: "公開の準備ができました",
    titleUpdate: "アップデートを公開する準備ができました",
    settings: "保存済みの設定で準備できています。公開先を確認してから公開してください。",
    chooseTrack: "次のステップでリリーストラックを選択します",
    storeProcessing: "ストアでの処理",
    fromBranch: "ブランチ {{branch}} から",
    fromWorkspace: "現在のワークスペースから(ローカルの変更を含む)",
    versionBump: "このアップロードでは Android のバージョンが上がります。",
    androidNext: "続行してトラックを選択し、リリースを確認します。まだ何もアップロードされません。",
    iosNext: "公開すると、アプリをビルドしてストアでの処理用にアップロードします。",
  },
  review: {
    heading: "リリースを選択",
    intro: "公開前に、このビルドを受け取れる対象を確認してください。",
    trackLabel: "Google Play のトラック",
    afterUpload: "アップロード後",
    internalOnly:
      "このコンピュータは内部ドラフトのみ対応しています。別のトラックを選んだりリリースを送信したりするには、コンピュータの Amble を更新してください。",
    draftTitle: "ドラフトとして保存",
    draftHint: "Play Console でリリースを仕上げます。",
    submitTitle: "リリースを送信",
    submitHint: "Google の必須チェック後にリリースされます。",
    ack: "これが一般向けの本番リリースを送信するものであり、Google Play の承認後に公開される可能性があることを理解しました。",
    confirmDraft: "ドラフトをアップロード",
    confirmSubmit: "リリースを送信",
    confirmProduction: "本番リリースを送信",
    confirmIos: "リリースを作成",
    backToReview: "確認に戻る",
    effectIos:
      "公開すると、この Mac で App Store 用の .ipa をビルドし、App Store Connect での処理用にアップロードします。",
    effectIosUpload: "ビルドは App Store Connect での処理用にアップロードされます。",
    effectDraft: "公開すると、ドラフトをビルドしてアップロードします。アプリは一般公開されません。",
    effectSubmit:
      "このリリースが利用可能になるまでに、Google Play の審査や追加の設定が必要になる場合があります。",
  },
  tracks: {
    internal: "内部テスト",
    alpha: "クローズドテスト",
    beta: "オープンテスト",
    production: "本番",
    internalHint: "内部テスターのみ",
    alphaHint: "選択したテストグループ",
    betaHint: "テストに参加できるすべてのユーザー",
    productionHint: "Google Play のすべてのユーザー",
  },
  summary: {
    destination: "公開先",
    googlePlayTrack: "Google Play · {{track}}",
    appId: "アプリ ID",
    appIdMissing: "このコンピュータからは取得できませんでした",
    version: "現在のバージョン",
    versionCode: "現在のバージョンコード",
    atBuild: "ビルド時にプロジェクトによって決まります",
    willIncrement:
      "プロジェクトのリリース処理により、ビルド前にバージョンコードが上がります。最終的なコードはビルドで確定します。",
    staticNote:
      "バージョン値はプロジェクトの静的な設定から取得しています。動的なビルド設定で上書きされる場合があります。",
    buildSource: "ビルド元",
    branchValue: "ブランチ: {{branch}}",
    workspaceValue: "現在のワークスペース",
    workspaceBranchValue: "現在のワークスペース · {{branch}}",
    dirty:
      "ワークスペースにコミットされていない変更があります。現在のワークスペースからのビルドには、それらが含まれます。",
    release: "リリース",
    releaseIos: "App Store Connect での処理用にアップロード",
    releaseDraft: "ドラフト · ユーザーにはリリースされません",
    releaseSubmit: "送信 · Google Play の審査が必要です",
    androidNote:
      "既存のストア掲載情報、スクリーンショット、国、テスターグループは Play Console の設定のまま維持されます。本番リリースを送信すると、段階的な割合ではなく、設定済みの全ユーザーが対象になります。",
    iosNote: "リリース前に、App Store Connect で処理済みのビルドと審査要件を確認してください。",
  },
  androidResult: {
    draft:
      "ビルドは {{track}} トラックのドラフトです。まだ公開されていません。Google Play Console で確認してリリースしてください。",
    submitted:
      "ビルドを {{track}} に送信しました。利用可能になる時期は、Google Play の審査、公開設定、トラックの対象条件によって決まります。状況は Google Play Console で確認してください。",
  },
  messages: {
    signing:
      "署名に失敗しました。アプリのリリース署名の設定とアップロードキーを確認してから、確認画面でやり直してください。",
    access:
      "公開先からアクセスを拒否されました。ストアのアカウント、保存済みのキー、公開権限を確認してから、確認画面でやり直してください。",
    build:
      "ビルドに失敗しました。コンピュータでプロジェクトのビルドエラーを修正してから、確認画面でやり直してください。",
    stopped:
      "公開が完了する前に停止しました。コンピュータでプロジェクトのビルドと公開先の設定を確認してから、確認画面でやり直してください。",
    connectFirst: "コンピュータに接続してから、もう一度確認してください。設定は保存されています。",
    releaseUnconfirmed:
      "このコンピュータでは、選択したリリース先を確認できませんでした。コンピュータの Amble を更新し、再確認してから公開してください。",
    checkFailed:
      "このプロジェクトを確認できませんでした。コンピュータに再接続して、もう一度確認してください。公開は開始されていません。",
    consentFailed:
      "このプロジェクトの設定を読み取れませんでした。コンピューターに再接続して、もう一度お試しください。",
    saveFailed:
      "この情報を保存できませんでした。コンピュータに再接続して、もう一度保存してください。",
    installing: "コンピュータにアップロードツールをインストール中…",
    installUnconfirmed:
      "インストールを確認できませんでした。再度インストールする前に、必要な条件を確認してください。",
    trackUnconfirmed:
      "アップロードは完了しましたが、コンピュータから選択したトラックとリリースの状態を確認できませんでした。次のアップロードを始める前に、Google Play Console を確認してください。",
    resultUnconfirmed:
      "コンピュータから結果を確認できていません。リリースがまだ実行中の可能性があります。次のアップロードを始める前に、ストアとコンピュータを確認してください。",
    appIdInvalid:
      "com.yourcompany.app のような形式のアプリ ID を使用してください。Android では、各部分の先頭は英字にする必要があります。",
    keyTooLarge: "このキーは大きすぎます。ストアの JSON キーファイルのみを貼り付けてください。",
    keyIncomplete: "開始と終了の波括弧を含め、JSON キー全体を貼り付けてください。",
    keyNotObject: "ストアからダウンロードした JSON キーのオブジェクトを貼り付けてください。",
    keyNeeds: "このキーには {{fields}} が必要です。ファイル全体をコピーしたか確認してください。",
  },
  host: {
    appIdentity: "アプリの識別情報",
    pushWork: "作業内容をプッシュ",
    credentials: "{{store}} の認証情報",
    androidProject: "Android プロジェクト",
    androidTools: "Android ビルドツール",
    releaseSigning: "リリース署名",
    appleHardware: "Apple ハードウェア",
    iosBuild: "iOS ビルド",
    identityOk: "このプロジェクトは {{identifier}} として公開されます。",
    identityMissing: "このプロジェクトには、まだバンドル ID またはパッケージ名がありません。",
    identityFixAndroid:
      "app.json(または app.config.js)で expo.android.package を設定してから、再確認してください。",
    identityFixIos:
      "app.json(または app.config.js)で expo.ios.bundleIdentifier を設定してから、再確認してください。",
    identityDynamic: "このプロジェクトのアプリ識別情報は、実行可能な設定に依存しています。",
    identityDynamicFix:
      "更新された Amble クライアントで公開を開くと、このプロジェクトの設定を読み取ってリリースを確認できます。",
    gitOk: "作業内容はコミットされ、{{target}} にプッシュされます。",
    gitNoRemote: "このプロジェクトにはプッシュ先の git リモートがありません。",
    gitNone: "このプロジェクトは git に接続されていません。",
    gitFix: "プロジェクトを git リモートに接続するか、現在のツリーの公開を選択してください。",
    fastlaneOk: "アップロードツールの fastlane は、このコンピュータにインストール済みです。",
    fastlaneMissing:
      "アップロードツールの fastlane が、このコンピュータにインストールされていません。",
    fastlaneFix:
      "fastlane を一度インストールしてから(無料のオープンソース)、再確認してください。実行するコマンド: {{command}}",
    credentialsOk: "このプロジェクトには {{store}} の認証情報ファイルが接続されています。",
    credentialsMissing: "このプロジェクトには {{store}} の認証情報が接続されていません。",
    credentialsFix:
      "{{file}} をプロジェクト内の .amble/store/ に置くか、{{env}} でそのパスを指定してください。認証情報はコミットに含めないでください。",
    androidProjectGenerated: "ネイティブの Android プロジェクトは生成済みです。",
    androidProjectWillGenerate: "ネイティブの Android プロジェクトは、ビルド前に生成されます。",
    toolsOk: "このコンピュータでは JDK と Android SDK を利用できます。",
    toolsMissing: "このコンピュータでは Android ビルドツールを利用できません。",
    toolsFix: "JDK と Android SDK をインストールしてから、再確認してください。",
    signingOk: "本物のアップロードキーストアを使ったリリース署名の設定が済んでいます。",
    signingMissing:
      "このプロジェクトには Android のリリース署名が設定されていないため、ビルドはデバッグ署名となり、Play に拒否されます。",
    signingFix:
      "android/app/build.gradle に、アップロードキーストア(debug.keystore ではないもの)を使うリリース用の signingConfig を追加してください。",
    hostOk: "この Mac で iOS ビルドの署名とアップロードができます。",
    hostManual: "iOS ビルドの署名とアップロードは Mac から行う必要があります。",
    hostFix: "このアプリをビルドしてアップロードするには、Mac で Amble を実行してください。",
    iosReadyGenerated:
      "Xcode が App Store 用の .ipa をアーカイブしてエクスポートします。ネイティブの iOS プロジェクトは生成済みです。",
    iosReadyWillGenerate:
      "Xcode が App Store 用の .ipa をアーカイブしてエクスポートします。ネイティブの iOS プロジェクトは、ビルド前に生成されます。",
    iosMissing: "iOS アプリのビルドと署名には、Xcode とそのコマンドラインツールが必要です。",
    iosFix:
      "Xcode をインストールし、一度起動して Apple ID でサインインしてから、再確認してください。",
    reasonNoIdentity:
      "このプロジェクトには、まだ独自のバンドル ID またはパッケージ名がありません。",
    nextNoIdentity: "プロジェクト設定でアプリの識別子を設定してから、もう一度お試しください。",
    reasonNoArtifact: "送信できる署名済みビルドがまだありません。",
    nextNoArtifact: "先にストア用の成果物をビルドしてから、そのファイルを送信してください。",
    reasonArtifactMissing: "署名済みビルドのファイルが見つかりませんでした。",
    nextArtifactMissing: "成果物をビルドし直してから、新しいファイルを送信してください。",
    reasonNeedsMac: "iOS のアップロードには、ビルドを届けるための Apple ハードウェアが必要です。",
    nextNeedsMac: "Mac で実行してください。{{doc}} を参照してください。",
    reasonNoFastlane:
      "ストア用のアップロードツール fastlane が、このコンピュータにインストールされていません。",
    nextNoFastlane:
      "fastlane を一度インストールしてから(無料のオープンソース)、もう一度お試しください。",
    nextConnectCredentials: "ストアの認証情報を接続してから、もう一度お試しください。",
    reasonConfigCode:
      "このプロジェクトの設定はプロジェクトのコードを実行するため、アプリの識別情報はまだ確認されていません。",
    nextConfigCode:
      "更新された Amble クライアントで公開を開くと、このプロジェクトの設定を読み取ってリリースを確認できます。",
    savedCredential:
      "このコンピュータの .amble/store/{{file}} に保存しました。Amble にアップロードされることはありません。",
    savedIdentityAndroid: "{{identifier}} を app.json の expo.android.package に保存しました。",
    savedIdentityIos: "{{identifier}} を app.json の expo.ios.bundleIdentifier に保存しました。",
    credentialNotJson:
      "有効な JSON ではありません。波括弧を含め、キーファイル全体を貼り付けてください。",
    credentialNotKey:
      "その JSON はキーファイルではありません。ダウンロードしたオブジェクトを貼り付けてください。",
    credentialMissingFields:
      "このキーには {{fields}} がありません。正しいファイルをダウンロードしたか確認してください。",
    noAppJson:
      "このプロジェクトに app.json が見つかりません。作成するか、app.config.js で識別情報を設定してください。",
    appJsonNotObject: "app.json に JSON オブジェクトが含まれていません。",
    appJsonInvalid: "app.json が有効な JSON ではありません。修正してから、もう一度お試しください。",
  },
  screenshots: {
    prepare: "1. スクリーンショットテストを準備",
    iosOne:
      "Mac で、必要に応じてネイティブの iOS プロジェクトを生成します。Xcode で UI Test ターゲットを作成し、そのスキームを共有します。",
    iosTwo:
      "Fastlane の SnapshotHelper.swift とスターターテストをそのターゲットに追加します。Snapfile に、ios/*.xcworkspace のパス、共有スキーム、インストール済みシミュレータ名を設定します。テストは起動前に setupSnapshot を呼び出し、ホーム画面を撮影します。ほかの画面も撮影するには、画面遷移を追加してください。",
    androidOne:
      "先にネイティブの Android プロジェクトを生成します。Expo では npx expo prebuild --platform android を実行します。この手順ではリリースはアップロードされません。",
    androidTwo:
      "ガイドに記載のとおり、screengrab と AndroidX テストの依存関係、AndroidJUnitRunner、デバッグ用のスクリーンショット権限を追加します。スターターテストでパッケージと MainActivity を設定します。",
    androidThree:
      "Gradle の assembleDebug と assembleAndroidTest タスクで、デバッグアプリとインストルメンテーションテストをビルドします。Screengrabfile に app_package_name、app_apk_path、tests_apk_path を設定し、エミュレータを起動するか、承認済みのデバイスを接続します。",
    preview:
      "各スターターは、作成前にプレビューできます。既存のファイルは保持されます。ネイティブフォルダを再生成するとテストが削除される場合があるため、設定はソース管理に保存してください。",
    openGuide: "Fastlane のセットアップガイドを開く",
    linkFailed: "ガイドを開けませんでした。ブラウザの接続を確認して、もう一度お試しください。",
    captureFrame: "2. 撮影 · 3. フレーム追加(任意)",
    captureText:
      "撮影では、設定したロケールとデバイスでテストを実行します。フレーム追加には ImageMagick を使用し、初回実行時にデバイスフレームをダウンロードします。iOS の画像は fastlane/screenshots に、Android の画像は fastlane/metadata/android に保存されます。",
    reviewUse: "4. 確認してストアの掲載情報で使用",
    reviewIos:
      "撮影した画像を Mac で確認します。アップロードで、App Store Connect へのアップロード時にスクリーンショットのアップロードを有効にします。フレーム付きの App Store 画像には、背景とストア指定の出力サイズを定義した Framefile.json が必要です。",
    reviewAndroid:
      "撮影した画像をコンピュータで確認してから、Play Console で Google Play の掲載情報に追加します。Amble の Android リリース操作はビルドをアップロードします。スクリーンショットと掲載情報の変更は Play Console で行います。",
  },
  guide: {
    "app-identity": {
      title: "アプリの識別情報を設定",
      p1: "ストアにリリースするには、プロジェクト固有のバンドル ID(Apple)またはパッケージ名(Google Play)が必要です。ストアで作成済みのアプリと一致している必要があります。",
      p2: "app.json で、Google Play 用に expo.android.package、App Store 用に expo.ios.bundleIdentifier を設定します。ほかのアプリの識別情報を使い回さないでください。",
      p3: "設定後は、識別子がアプリに組み込まれるよう、新しくビルドし直してください。",
      link1: "Expo アプリ設定リファレンス",
    },
    "git-source": {
      title: "ブランチからリリース",
      p1: "現在のツリーの公開に git は不要です。ブランチからリリースするには、プロジェクトが git リポジトリで、そのブランチが利用できる必要があります。Amble はブランチに切り替えてから、コミット済みの状態をビルドします。",
      p2: "作業ツリーにコミットされていない変更がある間、Amble がブランチを切り替えることはありません。先にコミットまたは退避するか、現在のツリーを公開してください。",
      p3: "ストアの認証情報はプロジェクト内の .amble/ に保存され、Amble がコミットに含めることはありません。",
      link1: "Git リモート",
    },
    "install-fastlane": {
      title: "fastlane をインストール",
      p1: "fastlane は、署名済みビルドを Google Play または App Store Connect にアップロードする、無料のオープンソースツールです。お使いのコンピュータ上で動作し、Amble アカウントは不要です。",
      p2: "Ruby 3.1 以降で動作します。macOS では、独自の Ruby が付属する Homebrew が最も簡単です。brew install fastlane を実行してください。Ruby がすでにある環境では、gem install fastlane を実行します。",
      p3: "fastlane --version で動作を確認してから、戻って再確認してください。対応するパッケージマネージャが見つかれば、Amble がインストールを実行することもできます。",
      link1: "fastlane インストールガイド",
      link2: "fastlane プロジェクト(MIT)",
    },
    "play-credentials": {
      title: "Google Play に接続",
      p1: "Play Console を開き、アカウントの詳細に表示されている Google Cloud プロジェクト ID を控えます。",
      p2: "その Google Cloud プロジェクトで Google Play Android Developer API を有効にし、サービスアカウントを作成して JSON キーをダウンロードします。",
      p3: "Play Console のユーザーと権限で、サービスアカウントのメールアドレスを招待し、リリース権限を付与します。",
      p4: "ダウンロードした JSON をプロジェクト内の .amble/store/play-service-account.json として保存するか、環境変数 SUPPLY_JSON_KEY でそのパスを指定します。このファイルはコミットに含めないでください。",
      p5: "fastlane run validate_play_store_json_key json_key:<path> でキーを検証できます。",
      link1: "fastlane の Play セットアップ",
      link2: "Google Play Console を開く",
    },
    "apple-credentials": {
      title: "App Store Connect に接続",
      p1: "App Store Connect で、ユーザとアクセス、続いて統合、App Store Connect API の順に開き、アップロード権限のあるチームキーを作成します。",
      p2: "Issuer ID と Key ID を控え、.p8 ファイルをダウンロードします。ダウンロードできるのは一度だけなので、大切に保管してください。",
      p3: "key_id、issuer_id、.p8 の内容を 1 つの JSON ファイルにまとめます。.amble/store/asc-api-key.json として保存するか、ASC_API_KEY_PATH でそのパスを指定します。",
      p4: "これはアップロード用のキーです。アプリ内課金のキーでも、Apple ID のパスワードでもありません。",
      link1: "App Store Connect API の使い方",
      link2: "App Store Connect を開く",
    },
    "android-signing": {
      title: "リリース署名を設定",
      p1: "Google Play は、デバッグキーストアで署名されたバンドルを拒否するため、プロジェクト専用のアップロードキーストアが必要です。キーストアとパスワードは安全な場所に保管してください。失うと、アプリを更新できなくなります。",
      p2: "keytool でキーストアを生成し、android/app/build.gradle に、その storeFile を指すリリース用の signingConfig を追加して、リリースのビルドタイプで使用します。",
      p3: "テンプレートのデバッグ設定しかない間、Amble はビルドを行いません。生成されるバンドルが受け付けられないためです。",
      link1: "Expo のローカル認証情報",
      link2: "Android アプリの署名",
    },
    "android-toolchain": {
      title: "Android ビルドツールをインストール",
      p1: "リリースビルドには JDK と Android SDK が必要です。Android Studio なら、両方を一度にインストールできます。",
      p2: "Android Studio は ANDROID_HOME を自動で設定します。SDK を別の方法でインストールした場合は、Gradle が見つけられるよう、ANDROID_HOME または ANDROID_SDK_ROOT を設定してください。",
      p3: "Amble はプロジェクトの Gradle ラッパーを再利用するため、Gradle を別途インストールする必要はありません。",
      link1: "Android Studio をインストール",
    },
    "ios-build": {
      title: "この Mac で iOS をビルド",
      p1: "Apple では、iOS ビルドの署名とアップロードを Mac から行う必要があります。Amble はここでビルドし、App Store 用の .ipa をアップロードします。",
      p2: "Xcode とそのコマンドラインツールをインストールし、Xcode を一度起動して Apple ID でサインインします。Amble は Xcode の自動署名を使用するため、証明書やプロファイルを書き出す必要はありません。",
      p3: "Amble はリリースのたびに expo.ios.buildNumber を上げるため、App Store Connect は繰り返しのアップロードも受け付けます。App Store Connect のキーはビルドのアップロードに使われ、署名には使われません。",
      link1: "fastlane のコード署名",
      link2: "Expo ビルドの概要",
    },
    "build-android": {
      title: "バンドルをビルドしてアップロード",
      p1: "Amble は expo.android.versionCode を上げ、ネイティブプロジェクトがなければ生成し、Gradle のリリースビルドを実行します。",
      p2: "ビルドにより、android/app/build/outputs/bundle/release/app-release.aab に .aab が生成されます。",
      p3: "アップロードは、内部トラックのドラフトリリースとして始まります。テスト後に、本番への昇格を別の手順として慎重に行ってください。",
      link1: "Google Play のリリーストラック",
    },
  },
} as const;
