/** Korean translation for the mobile (Google Play / App Store) Publish workflow. */
export const storePublishKo = {
  loadingLocal: "로컬 빌드 옵션을 불러오는 중…",
  title: "게시",
  unavailable: "이 연결에서는 게시할 수 없습니다. 컴퓨터 소유자에게 게시 허용을 요청하세요.",
  trigger: { label: "이 프로젝트 게시", text: "게시" },
  header: { fallbackProject: "이 프로젝트", fallbackComputer: "선택한 컴퓨터" },
  destination: { heading: "어디에 게시할까요?", current: "게시 대상: {{target}}" },
  steps: { setup: "설정", review: "검토", publish: "게시" },
  store: {
    group: "스토어",
    androidTagline: "Android",
    iosTagline: "iPhone 및 iPad",
    openPlayConsole: "Google Play Console 열기",
    openAppStoreConnect: "App Store Connect 열기",
  },
  disconnected: {
    title: "컴퓨터에 연결",
    description:
      "게시는 컴퓨터에서 실행됩니다. 계속하려면 다시 연결하세요. 설정은 이 기기에 저장되어 있습니다.",
  },
  source: {
    label: "빌드 소스",
    saved: "이 프로젝트의 기본값이 이 기기에 저장되어 있습니다.",
    locked: "이 Mac과 동기화된 현재 워크스페이스",
    currentTitle: "현재 워크스페이스",
    currentHint: "지금 작업 중인 파일을 사용합니다.",
    branchTitle: "다른 브랜치",
    branchHint:
      "빌드하기 전에 이 워크스페이스를 선택한 브랜치로 전환합니다. 먼저 로컬 변경 사항을 커밋하세요.",
  },
  branch: {
    loading: "브랜치를 찾는 중...",
    none: "이 프로젝트에는 git 브랜치가 없어 릴리스할 기준이 없습니다. 먼저 git에 연결하거나 현재 트리를 게시하세요.",
    chooseLabel: "릴리스할 브랜치 선택",
    searchPlaceholder: "브랜치 검색",
    noMatch: "일치하는 브랜치가 없습니다",
    choose: "브랜치 선택",
  },
  consent: {
    title: "이 프로젝트의 구성을 읽을까요?",
    body: "Publish가 앱 ID와 배포 설정을 확인하려면 이 프로젝트의 구성 코드를 실행해야 합니다. Amble은 프로젝트마다 한 번, app.config.js 또는 app.config.ts가 바뀌면 다시 묻습니다.",
    action: "구성 읽기",
  },
  status: { done: "완료", manual: "수동 단계", todo: "할 일" },
  link: {
    openDocs: "문서 열기",
    openFailed: "브라우저를 열 수 없습니다. {{url}} 주소를 직접 여세요.",
    storeOpenFailed: "스토어를 열 수 없습니다. 브라우저에서 {{url}} 주소를 여세요.",
  },
  entry: {
    saving: "저장 중...",
    androidIdLabel: "Google Play 패키지 이름",
    iosIdLabel: "App Store 번들 식별자",
    saveAppId: "앱 ID 저장",
    appIdHint:
      "이 ID는 변경할 수 없으며, 빌드를 스토어 등록 정보와 연결합니다. 기존 앱과 같은 ID를 사용하거나 새 앱용 ID를 정하세요.",
    credentialPlaceholder: "JSON 키 내용을 붙여넣으세요",
    credentialHint:
      "이 키를 사용하면 컴퓨터에서 스토어 계정으로 업로드할 수 있습니다. 키는 해당 컴퓨터에만 저장되며 커밋에는 포함되지 않습니다.",
    credentialLabel: "스토어 인증 정보 JSON",
    saveKey: "키 저장",
  },
  prereq: {
    helpLabel: "{{label}} 도움말",
    next: "다음 단계: {{fix}}",
    openGuide: "가이드 열기",
    moreDetail: "자세히 보기",
    lessDetail: "간단히 보기",
    installing: "설치 중...",
    back: "뒤로",
    whatIsNeeded: "필요한 항목",
  },
  running: {
    title: "빌드 및 업로드 중…",
    body: "컴퓨터에서 서명된 빌드를 준비하여 {{store}}(으)로 보내는 중입니다. 몇 분 걸릴 수 있습니다.",
    keepRunning:
      "Amble와 컴퓨터를 계속 실행해 두세요. 이 시트를 닫았다가 나중에 돌아와 결과를 확인할 수 있습니다.",
  },
  uncertain: {
    title: "확인 대기 중",
    checkStore: "스토어 확인",
    resolved: "확인했습니다. 릴리스가 중단되었습니다",
  },
  failed: {
    title: "게시에 확인이 필요합니다",
    saved: "설정은 저장되었습니다. 다시 확인해도 새 업로드가 시작되지 않습니다.",
    retry: "확인 후 다시 시도",
  },
  setup: {
    finish_other: "설정 완료 · {{count}}개 남음",
    oneMore: "게시하기 전에 한 단계가 더 필요합니다",
    completeOnce:
      "한 번만 완료하면 됩니다. 이후 업데이트에서는 Amble가 저장된 설정을 다시 사용합니다.",
    updating: "설정을 업데이트하는 중…",
    checking: "설정을 확인하는 중…",
    showingLast: "Amble가 변경 사항을 확인하는 동안 지난 확인 결과를 표시합니다.",
    checklist: "설정 체크리스트",
    checkAgain: "다시 확인",
    saving: "설정을 저장하는 중…",
    incomplete: "설정이 완료되지 않았습니다",
    reconnect: "컴퓨터에 다시 연결",
    remaining_other: "남은 설정 단계 {{count}}개",
    continueToReview: "검토로 계속",
  },
  result: {
    title: "업로드 완료",
    ios: "빌드가 App Store Connect에서 처리될 준비가 되었습니다. 릴리스하기 전에 그곳에서 검토하세요.",
    another: "다른 업데이트 게시",
    done: "완료",
  },
  ready: {
    title: "게시 준비 완료",
    titleUpdate: "업데이트 게시 준비 완료",
    settings: "저장된 설정이 준비되었습니다. 게시 대상을 검토한 다음 게시하세요.",
    chooseTrack: "다음 단계에서 릴리스 트랙을 선택합니다",
    storeProcessing: "스토어 처리",
    fromBranch: "브랜치 {{branch}} 기준",
    fromWorkspace: "현재 워크스페이스 기준(로컬 변경 사항 포함)",
    versionBump: "이번 업로드에서는 Android 버전이 올라갑니다.",
    androidNext: "계속해서 트랙을 선택하고 릴리스를 검토하세요. 아직 아무것도 업로드되지 않습니다.",
    iosNext: "게시하면 앱을 빌드하여 스토어 처리를 위해 업로드합니다.",
  },
  review: {
    heading: "릴리스 선택",
    intro: "게시하기 전에 이 빌드를 받을 수 있는 대상을 검토하세요.",
    trackLabel: "Google Play 트랙",
    afterUpload: "업로드 후",
    internalOnly:
      "이 컴퓨터는 내부 초안만 지원합니다. 다른 트랙을 선택하거나 릴리스를 제출하려면 컴퓨터의 Amble를 업데이트하세요.",
    draftTitle: "초안으로 저장",
    draftHint: "Play Console에서 릴리스를 마무리합니다.",
    submitTitle: "릴리스 제출",
    submitHint: "Google의 필수 검사를 거쳐 릴리스됩니다.",
    ack: "이 작업은 공개 프로덕션 릴리스를 제출하며, Google Play 승인 후 사용할 수 있게 될 수 있음을 이해했습니다.",
    confirmDraft: "초안 업로드",
    confirmSubmit: "릴리스 제출",
    confirmProduction: "프로덕션 릴리스 제출",
    confirmIos: "릴리스 만들기",
    backToReview: "검토로 돌아가기",
    effectIos:
      "게시하면 이 Mac에서 App Store용 .ipa를 빌드하여 App Store Connect에서 처리되도록 업로드합니다.",
    effectIosUpload: "빌드가 App Store Connect에서 처리되도록 업로드됩니다.",
    effectDraft: "게시하면 초안을 빌드하여 업로드합니다. 앱이 공개되지는 않습니다.",
    effectSubmit:
      "이 릴리스를 사용할 수 있게 되려면 Google Play의 검토나 추가 설정이 필요할 수 있습니다.",
  },
  tracks: {
    internal: "내부 테스트",
    alpha: "비공개 테스트",
    beta: "공개 테스트",
    production: "프로덕션",
    internalHint: "내부 테스터",
    alphaHint: "선택한 테스트 그룹",
    betaHint: "테스트에 참여할 수 있는 모든 사용자",
    productionHint: "Google Play의 모든 사용자",
  },
  summary: {
    destination: "게시 대상",
    googlePlayTrack: "Google Play · {{track}}",
    appId: "앱 ID",
    appIdMissing: "이 컴퓨터에서 확인되지 않음",
    version: "현재 버전",
    versionCode: "현재 버전 코드",
    atBuild: "빌드 시점에 프로젝트에서 결정됩니다",
    willIncrement:
      "프로젝트의 릴리스 과정에서 빌드 전에 버전 코드가 올라갑니다. 최종 코드는 빌드에서 확정됩니다.",
    staticNote:
      "버전 값은 프로젝트의 정적 구성에서 가져옵니다. 동적 빌드 설정이 이 값을 덮어쓸 수 있습니다.",
    buildSource: "빌드 소스",
    branchValue: "브랜치: {{branch}}",
    workspaceValue: "현재 워크스페이스",
    workspaceBranchValue: "현재 워크스페이스 · {{branch}}",
    dirty:
      "워크스페이스에 커밋되지 않은 변경 사항이 있습니다. 현재 워크스페이스 빌드에는 이 변경 사항이 포함됩니다.",
    release: "릴리스",
    releaseIos: "App Store Connect 처리를 위해 업로드",
    releaseDraft: "초안 · 사용자에게 릴리스되지 않음",
    releaseSubmit: "제출 · Google Play 검토 대상",
    androidNote:
      "기존 스토어 등록 정보, 스크린샷, 국가, 테스터 그룹은 Play Console에서 구성한 그대로 유지됩니다. 프로덕션 릴리스를 제출하면 단계적 비율이 아니라 구성된 전체 대상에게 배포됩니다.",
    iosNote: "릴리스하기 전에 App Store Connect에서 처리된 빌드와 제출 요건을 검토하세요.",
  },
  androidResult: {
    draft:
      "빌드가 {{track}} 트랙에 초안으로 저장되었습니다. 아직 공개되지 않았습니다. Google Play Console에서 검토하고 릴리스하세요.",
    submitted:
      "빌드가 {{track}}에 제출되었습니다. 사용할 수 있게 되는 시점은 Google Play 검토, 게시 설정, 트랙 참여 자격에 따라 결정됩니다. 상태는 Google Play Console에서 확인하세요.",
  },
  messages: {
    signing:
      "서명에 실패했습니다. 앱의 릴리스 서명 구성과 업로드 키를 확인한 다음 검토 단계에서 다시 시도하세요.",
    access:
      "게시 대상에서 접근을 거부했습니다. 스토어 계정, 저장된 키, 게시 권한을 확인한 다음 검토 단계에서 다시 시도하세요.",
    build:
      "빌드에 실패했습니다. 컴퓨터에서 프로젝트의 빌드 오류를 수정한 다음 검토 단계에서 다시 시도하세요.",
    stopped:
      "게시가 완료되기 전에 중단되었습니다. 컴퓨터에서 프로젝트 빌드와 게시 대상 설정을 확인한 다음 검토 단계에서 다시 시도하세요.",
    connectFirst: "컴퓨터에 연결한 다음 다시 확인하세요. 설정은 저장되어 있습니다.",
    releaseUnconfirmed:
      "이 컴퓨터에서 선택한 릴리스 대상을 확인하지 못했습니다. 컴퓨터의 Amble를 업데이트하고 다시 확인한 후 게시하세요.",
    checkFailed:
      "이 프로젝트를 확인하지 못했습니다. 컴퓨터에 다시 연결하여 다시 확인하세요. 게시는 시작되지 않았습니다.",
    consentFailed: "이 프로젝트의 구성을 읽지 못했습니다. 컴퓨터에 다시 연결한 뒤 다시 시도하세요.",
    saveFailed: "이 정보를 저장하지 못했습니다. 컴퓨터에 다시 연결한 다음 다시 저장해 보세요.",
    installing: "컴퓨터에 업로드 도구를 설치하는 중…",
    installUnconfirmed: "설치를 확인하지 못했습니다. 다시 설치하기 전에 요구 사항을 확인하세요.",
    trackUnconfirmed:
      "업로드는 끝났지만 컴퓨터에서 선택한 트랙과 릴리스 상태를 확인해 주지 않았습니다. 다른 업로드를 시작하기 전에 Google Play Console을 확인하세요.",
    resultUnconfirmed:
      "컴퓨터에서 결과를 확인해 주지 않았습니다. 릴리스가 아직 진행 중일 수 있습니다. 다른 업로드를 시작하기 전에 스토어와 컴퓨터를 확인하세요.",
    appIdInvalid:
      "com.yourcompany.app 같은 앱 ID를 사용하세요. Android에서는 각 부분이 문자로 시작해야 합니다.",
    keyTooLarge: "키가 너무 큽니다. 스토어의 JSON 키 파일만 붙여넣으세요.",
    keyIncomplete: "여는 중괄호와 닫는 중괄호를 포함한 전체 JSON 키를 붙여넣으세요.",
    keyNotObject: "스토어에서 다운로드한 JSON 키 객체를 붙여넣으세요.",
    keyNeeds: "이 키에는 {{fields}}이(가) 필요합니다. 파일 전체를 복사했는지 확인하세요.",
  },
  host: {
    appIdentity: "앱 식별 정보",
    pushWork: "작업 내용 푸시",
    credentials: "{{store}} 인증 정보",
    androidProject: "Android 프로젝트",
    androidTools: "Android 빌드 도구",
    releaseSigning: "릴리스 서명",
    appleHardware: "Apple 하드웨어",
    iosBuild: "iOS 빌드",
    identityOk: "이 프로젝트는 {{identifier}}(으)로 게시됩니다.",
    identityMissing: "이 프로젝트에는 아직 번들 식별자나 패키지 이름이 없습니다.",
    identityFixAndroid:
      "app.json(또는 app.config.js)에서 expo.android.package를 설정한 다음 다시 확인하세요.",
    identityFixIos:
      "app.json(또는 app.config.js)에서 expo.ios.bundleIdentifier를 설정한 다음 다시 확인하세요.",
    identityDynamic: "이 프로젝트의 앱 식별 정보는 실행 가능한 구성에 따라 달라집니다.",
    identityDynamicFix:
      "업데이트된 Amble 클라이언트에서 게시를 열면 이 프로젝트의 구성을 읽고 릴리스를 확인할 수 있습니다.",
    gitOk: "작업 내용이 커밋되어 {{target}}(으)로 푸시됩니다.",
    gitNoRemote: "이 프로젝트에는 푸시할 git 원격 저장소가 없습니다.",
    gitNone: "이 프로젝트는 git에 연결되어 있지 않습니다.",
    gitFix: "프로젝트를 git 원격 저장소에 연결하거나 현재 트리 게시를 선택하세요.",
    fastlaneOk: "업로드 도구인 fastlane이 이 컴퓨터에 설치되어 있습니다.",
    fastlaneMissing: "업로드 도구인 fastlane이 이 컴퓨터에 설치되어 있지 않습니다.",
    fastlaneFix:
      "fastlane을 한 번 설치(무료 오픈 소스)한 다음 다시 확인하세요. 실행할 명령: {{command}}",
    credentialsOk: "이 프로젝트에 {{store}} 인증 정보 파일이 연결되어 있습니다.",
    credentialsMissing: "이 프로젝트에 연결된 {{store}} 인증 정보가 없습니다.",
    credentialsFix:
      "{{file}} 파일을 프로젝트 안의 .amble/store/에 두거나 {{env}}에 해당 경로를 지정하세요. 인증 정보는 커밋에 포함하지 마세요.",
    androidProjectGenerated: "네이티브 Android 프로젝트가 생성되어 있습니다.",
    androidProjectWillGenerate: "네이티브 Android 프로젝트가 빌드 전에 생성됩니다.",
    toolsOk: "이 컴퓨터에서 JDK와 Android SDK를 사용할 수 있습니다.",
    toolsMissing: "이 컴퓨터에서 Android 빌드 도구를 사용할 수 없습니다.",
    toolsFix: "JDK와 Android SDK를 설치한 다음 다시 확인하세요.",
    signingOk: "실제 업로드 키 저장소를 사용하는 릴리스 서명 구성이 설정되어 있습니다.",
    signingMissing:
      "이 프로젝트에는 Android 릴리스 서명이 설정되어 있지 않아, 빌드하면 디버그 서명이 되어 Play에서 거부됩니다.",
    signingFix:
      "android/app/build.gradle에 업로드 키 저장소(debug.keystore가 아닌 것)를 사용하는 릴리스용 signingConfig를 추가하세요.",
    hostOk: "이 Mac에서 iOS 빌드에 서명하고 업로드할 수 있습니다.",
    hostManual: "iOS 빌드는 Mac에서 서명하고 업로드해야 합니다.",
    hostFix: "이 앱을 빌드하고 업로드하려면 Mac에서 Amble를 실행하세요.",
    iosReadyGenerated:
      "Xcode가 App Store용 .ipa를 아카이브하고 내보냅니다. 네이티브 iOS 프로젝트가 생성되어 있습니다.",
    iosReadyWillGenerate:
      "Xcode가 App Store용 .ipa를 아카이브하고 내보냅니다. 네이티브 iOS 프로젝트가 빌드 전에 생성됩니다.",
    iosMissing: "iOS 앱을 빌드하고 서명하려면 Xcode와 명령줄 도구가 필요합니다.",
    iosFix: "Xcode를 설치하고 한 번 실행하여 Apple ID로 로그인한 다음 다시 확인하세요.",
    reasonNoIdentity: "이 프로젝트에는 아직 고유한 번들 식별자나 패키지 이름이 없습니다.",
    nextNoIdentity: "프로젝트 설정에서 앱 식별자를 지정한 다음 다시 시도하세요.",
    reasonNoArtifact: "아직 제출할 서명된 빌드가 없습니다.",
    nextNoArtifact: "먼저 스토어용 아티팩트를 빌드한 다음 해당 파일을 제출하세요.",
    reasonArtifactMissing: "서명된 빌드 파일을 찾을 수 없습니다.",
    nextArtifactMissing: "아티팩트를 다시 빌드한 다음 새 파일을 제출하세요.",
    reasonNeedsMac: "iOS 업로드로 빌드를 전달하려면 Apple 하드웨어가 필요합니다.",
    nextNeedsMac: "Mac에서 실행하세요. {{doc}}을(를) 참고하세요.",
    reasonNoFastlane: "스토어 업로드 도구인 fastlane이 이 컴퓨터에 설치되어 있지 않습니다.",
    nextNoFastlane: "fastlane을 한 번 설치(무료 오픈 소스)한 다음 다시 시도하세요.",
    nextConnectCredentials: "스토어 인증 정보를 연결한 다음 다시 시도하세요.",
    reasonConfigCode:
      "이 프로젝트의 구성이 프로젝트 코드를 실행하므로 앱 식별 정보를 아직 확인하지 못했습니다.",
    nextConfigCode:
      "업데이트된 Amble 클라이언트에서 게시를 열면 이 프로젝트의 구성을 읽고 릴리스를 확인할 수 있습니다.",
    savedCredential:
      "이 컴퓨터의 .amble/store/{{file}}에 저장했습니다. Amble에 업로드되지 않습니다.",
    savedIdentityAndroid: "{{identifier}}을(를) app.json의 expo.android.package로 저장했습니다.",
    savedIdentityIos: "{{identifier}}을(를) app.json의 expo.ios.bundleIdentifier로 저장했습니다.",
    credentialNotJson: "올바른 JSON이 아닙니다. 중괄호를 포함한 키 파일 전체를 붙여넣으세요.",
    credentialNotKey: "해당 JSON은 키 파일이 아닙니다. 다운로드한 객체를 붙여넣으세요.",
    credentialMissingFields:
      "이 키에 {{fields}}이(가) 없습니다. 올바른 파일을 다운로드했는지 확인하세요.",
    noAppJson:
      "이 프로젝트에서 app.json을 찾을 수 없습니다. 새로 만들거나 app.config.js로 식별 정보를 설정하세요.",
    appJsonNotObject: "app.json에 JSON 객체가 없습니다.",
    appJsonInvalid: "app.json이 올바른 JSON이 아닙니다. 수정한 다음 다시 시도하세요.",
  },
  screenshots: {
    prepare: "1. 스크린샷 테스트 준비",
    iosOne:
      "Mac에서 필요하면 네이티브 iOS 프로젝트를 생성합니다. Xcode에서 UI Test 타깃을 만들고 해당 스킴을 공유합니다.",
    iosTwo:
      "Fastlane의 SnapshotHelper.swift와 스타터 테스트를 그 타깃에 추가합니다. Snapfile에 ios/*.xcworkspace 경로, 공유 스킴, 설치된 시뮬레이터 이름을 지정합니다. 테스트는 실행 전에 setupSnapshot을 호출하고 홈 화면을 캡처합니다. 더 많은 화면을 캡처하려면 화면 이동 동작을 추가하세요.",
    androidOne:
      "먼저 네이티브 Android 프로젝트를 생성합니다. Expo에서는 npx expo prebuild --platform android를 실행합니다. 이 단계에서는 릴리스를 업로드하지 않습니다.",
    androidTwo:
      "가이드에 설명된 대로 screengrab 및 AndroidX 테스트 종속성, AndroidJUnitRunner, 디버그 스크린샷 권한을 추가합니다. 스타터 테스트에서 패키지와 MainActivity를 지정합니다.",
    androidThree:
      "Gradle의 assembleDebug assembleAndroidTest 작업으로 디버그 앱과 계측 테스트를 빌드합니다. Screengrabfile에 app_package_name, app_apk_path, tests_apk_path를 지정한 다음 에뮬레이터를 시작하거나 승인된 기기를 연결합니다.",
    preview:
      "각 스타터는 만들기 전에 미리 볼 수 있습니다. 기존 파일은 그대로 유지됩니다. 네이티브 폴더를 다시 생성하면 테스트가 삭제될 수 있으니 설정은 소스 제어에 보관하세요.",
    openGuide: "Fastlane 설정 가이드 열기",
    linkFailed: "가이드를 열 수 없습니다. 브라우저 연결을 확인하고 다시 시도하세요.",
    captureFrame: "2. 캡처 · 3. 프레임 추가(선택)",
    captureText:
      "캡처는 구성된 로캘과 기기로 테스트를 실행합니다. 프레임 추가에는 ImageMagick을 사용하며, 처음 실행할 때 기기 프레임을 다운로드합니다. iOS 이미지는 fastlane/screenshots에, Android 이미지는 fastlane/metadata/android에 저장됩니다.",
    reviewUse: "4. 검토하고 스토어 등록 정보에 사용",
    reviewIos:
      "Mac에서 캡처된 이미지를 검토합니다. 업로드에서 App Store Connect로 업로드할 때 스크린샷 업로드를 사용 설정하세요. 프레임이 있는 App Store 이미지에는 배경과 스토어에서 요구하는 출력 크기를 지정한 Framefile.json이 필요합니다.",
    reviewAndroid:
      "컴퓨터에서 캡처된 이미지를 검토한 다음 Play Console에서 Google Play 등록 정보에 추가하세요. Amble의 Android 릴리스 작업은 빌드를 업로드하며, 스크린샷과 등록 정보 변경은 Play Console에서 합니다.",
  },
  guide: {
    "app-identity": {
      title: "앱 식별 정보 설정",
      p1: "스토어 릴리스에는 프로젝트 고유의 번들 식별자(Apple) 또는 패키지 이름(Google Play)이 필요합니다. 스토어에서 이미 만든 앱과 일치해야 합니다.",
      p2: "app.json에서 Google Play용으로 expo.android.package를, App Store용으로 expo.ios.bundleIdentifier를 설정하세요. 다른 앱의 식별 정보를 재사용하지 마세요.",
      p3: "설정한 후에는 식별자가 앱에 반영되도록 새로 빌드하세요.",
      link1: "Expo 앱 구성 레퍼런스",
    },
    "git-source": {
      title: "브랜치에서 릴리스",
      p1: "현재 트리를 게시할 때는 git이 필요 없습니다. 브랜치에서 릴리스하려면 프로젝트가 git 저장소여야 하고 해당 브랜치를 사용할 수 있어야 합니다. Amble가 브랜치로 전환한 다음 커밋된 상태를 빌드합니다.",
      p2: "작업 트리에 커밋되지 않은 변경 사항이 있으면 Amble는 브랜치를 전환하지 않습니다. 먼저 커밋하거나 스태시하거나, 현재 트리를 대신 게시하세요.",
      p3: "스토어 인증 정보는 프로젝트 안의 .amble/에 보관되며 Amble는 이를 커밋에 포함하지 않습니다.",
      link1: "Git 원격 저장소",
    },
    "install-fastlane": {
      title: "fastlane 설치",
      p1: "fastlane은 서명된 빌드를 Google Play 또는 App Store Connect에 업로드하는 무료 오픈 소스 도구입니다. 컴퓨터에서 실행되며 Amble 계정이 필요 없습니다.",
      p2: "Ruby 3.1 이상에서 실행됩니다. macOS에서는 자체 Ruby를 함께 설치하는 Homebrew가 가장 간단합니다. brew install fastlane을 실행하세요. Ruby가 이미 설치된 환경이라면 gem install fastlane을 실행하세요.",
      p3: "fastlane --version으로 확인한 다음 돌아와서 다시 확인하세요. 지원되는 패키지 관리자가 있으면 Amble가 설치를 대신 실행할 수도 있습니다.",
      link1: "fastlane 설치 가이드",
      link2: "fastlane 프로젝트(MIT)",
    },
    "play-credentials": {
      title: "Google Play 연결",
      p1: "Play Console을 열고 계정 세부정보에 표시된 Google Cloud 프로젝트 ID를 메모하세요.",
      p2: "해당 Google Cloud 프로젝트에서 Google Play Android Developer API를 사용 설정한 다음 서비스 계정을 만들고 JSON 키를 다운로드하세요.",
      p3: "Play Console의 사용자 및 권한에서 서비스 계정 이메일을 초대하고 릴리스 권한을 부여하세요.",
      p4: "다운로드한 JSON을 프로젝트 안에 .amble/store/play-service-account.json으로 저장하거나, SUPPLY_JSON_KEY 환경 변수에 해당 경로를 지정하세요. 이 파일은 커밋에 포함하지 마세요.",
      p5: "fastlane run validate_play_store_json_key json_key:<path>로 키를 검증할 수 있습니다.",
      link1: "fastlane Play 설정",
      link2: "Google Play Console 열기",
    },
    "apple-credentials": {
      title: "App Store Connect 연결",
      p1: "App Store Connect에서 사용자 및 액세스, 통합, App Store Connect API 순서로 열고 업로드 권한이 있는 팀 키를 만드세요.",
      p2: "Issuer ID와 Key ID를 메모한 다음 .p8 파일을 다운로드하세요. Apple에서는 한 번만 다운로드할 수 있으니 안전하게 보관하세요.",
      p3: "key_id, issuer_id, .p8 파일의 내용을 하나의 JSON 파일로 합치세요. .amble/store/asc-api-key.json으로 저장하거나 ASC_API_KEY_PATH에 해당 경로를 지정하세요.",
      p4: "이것은 업로드용 키입니다. 앱 내 구입 키도, Apple ID 비밀번호도 아닙니다.",
      link1: "App Store Connect API 사용하기",
      link2: "App Store Connect 열기",
    },
    "android-signing": {
      title: "릴리스 서명 설정",
      p1: "Google Play는 디버그 키 저장소로 서명된 번들을 거부하므로 프로젝트 전용 업로드 키 저장소가 필요합니다. 키 저장소와 비밀번호는 안전한 곳에 보관하세요. 분실하면 앱을 업데이트할 수 없습니다.",
      p2: "keytool로 키 저장소를 생성한 다음, android/app/build.gradle에 해당 storeFile을 가리키는 릴리스용 signingConfig를 추가하고 release 빌드 유형에서 사용하세요.",
      p3: "템플릿의 디버그 구성만 있는 동안에는 Amble가 빌드를 거부합니다. 생성된 번들이 승인되지 않기 때문입니다.",
      link1: "Expo 로컬 인증 정보",
      link2: "Android 앱 서명",
    },
    "android-toolchain": {
      title: "Android 빌드 도구 설치",
      p1: "릴리스 빌드에는 JDK와 Android SDK가 필요합니다. Android Studio를 설치하면 두 가지를 한 번에 설치할 수 있습니다.",
      p2: "Android Studio는 ANDROID_HOME을 자동으로 설정합니다. SDK를 다른 방법으로 설치했다면 Gradle이 찾을 수 있도록 ANDROID_HOME 또는 ANDROID_SDK_ROOT를 설정하세요.",
      p3: "Amble는 프로젝트의 Gradle 래퍼를 재사용하므로 Gradle을 따로 설치할 필요가 없습니다.",
      link1: "Android Studio 설치",
    },
    "ios-build": {
      title: "이 Mac에서 iOS 빌드",
      p1: "Apple은 iOS 빌드를 Mac에서 서명하고 업로드하도록 요구합니다. Amble는 여기서 빌드한 다음 App Store용 .ipa를 업로드합니다.",
      p2: "Xcode와 명령줄 도구를 설치하고, Xcode를 한 번 실행하여 Apple ID로 로그인하세요. Amble는 Xcode의 자동 서명을 사용하므로 인증서나 프로파일을 내보낼 필요가 없습니다.",
      p3: "Amble는 릴리스마다 expo.ios.buildNumber를 올려 App Store Connect가 반복 업로드를 받아들이도록 합니다. App Store Connect 키는 빌드를 업로드하는 데 쓰이며 서명에는 쓰이지 않습니다.",
      link1: "fastlane 코드 서명",
      link2: "Expo 빌드 소개",
    },
    "build-android": {
      title: "번들 빌드 및 업로드",
      p1: "Amble가 expo.android.versionCode를 올리고, 네이티브 프로젝트가 없으면 생성한 다음 Gradle 릴리스 빌드를 실행합니다.",
      p2: "빌드하면 android/app/build/outputs/bundle/release/app-release.aab 경로에 .aab가 만들어집니다.",
      p3: "업로드는 내부 트랙에 초안 릴리스로 시작됩니다. 테스트를 마친 뒤 프로덕션 승격은 별도의 단계로 신중하게 진행하세요.",
      link1: "Google Play 릴리스 트랙",
    },
  },
} as const;
