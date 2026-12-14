/** English source for the mobile (Google Play / App Store) Publish workflow. */
export const storePublishEn = {
  loadingLocal: "Loading local build options…",
  title: "Publish",
  unavailable:
    "Publishing isn't available for this connection. Ask the computer's owner to allow Publish.",
  trigger: { label: "Publish this project", text: "Publish" },
  header: { fallbackProject: "This project", fallbackComputer: "the selected computer" },
  destination: { heading: "Where do you want to publish?", current: "Destination: {{target}}" },
  steps: { setup: "Setup", review: "Review", publish: "Publish" },
  store: {
    group: "Store",
    androidTagline: "Android",
    iosTagline: "iPhone and iPad",
    openPlayConsole: "Open Google Play Console",
    openAppStoreConnect: "Open App Store Connect",
  },
  disconnected: {
    title: "Connect to your computer",
    description:
      "Publishing runs on your computer. Reconnect to continue; your settings are kept here.",
  },
  source: {
    label: "Build from",
    saved: "Your default for this project is saved on this device.",
    locked: "Synchronized current workspace on this Mac",
    currentTitle: "Current workspace",
    currentHint: "Use the files you are working on now.",
    branchTitle: "A different branch",
    branchHint:
      "Switch this workspace to the selected branch before building. Commit local changes first.",
  },
  branch: {
    loading: "Looking for branches...",
    none: "This project has no git branches, so there is nothing to release from. Connect it to git first, or publish the current tree.",
    chooseLabel: "Choose a branch to release from",
    searchPlaceholder: "Search branches",
    noMatch: "No matching branches",
    choose: "Choose a branch",
  },
  status: { done: "Done", manual: "Manual step", todo: "To do" },
  consent: {
    title: "Read this project's configuration?",
    body: "Publish can check the app identity and release settings only by running this project's configuration code. Amble asks once for this project and again when app.config.js or app.config.ts changes.",
    action: "Read configuration",
  },
  link: {
    openDocs: "Open docs",
    openFailed: "Could not open your browser. Open {{url}} manually.",
    storeOpenFailed: "Couldn't open the store. Open {{url}} in your browser.",
  },
  entry: {
    saving: "Saving...",
    androidIdLabel: "Google Play package name",
    iosIdLabel: "App Store bundle identifier",
    saveAppId: "Save app ID",
    appIdHint:
      "This permanent ID connects builds to your store listing. Use the same ID as your existing app, or choose one for a new app.",
    credentialPlaceholder: "Paste the JSON key contents",
    credentialHint:
      "This key lets your computer upload to your store account. It stays on that computer and is kept out of commits.",
    credentialLabel: "Store credential JSON",
    saveKey: "Save key",
  },
  prereq: {
    helpLabel: "Help with {{label}}",
    next: "Next: {{fix}}",
    openGuide: "Open guide",
    moreDetail: "More detail",
    lessDetail: "Less detail",
    installing: "Installing...",
    back: "Back",
    whatIsNeeded: "What is needed",
  },
  running: {
    title: "Building and uploading…",
    body: "Your computer is preparing the signed build and sending it to {{store}}. This can take several minutes.",
    keepRunning:
      "Keep Amble and your computer running. You can close this sheet and return to see the result.",
  },
  uncertain: {
    title: "Waiting for confirmation",
    checkStore: "Check the store",
    resolved: "I've checked — the release has stopped",
  },
  failed: {
    title: "Publishing needs attention",
    saved: "Your settings are saved. Checking again will not start another upload.",
    retry: "Check and try again",
  },
  setup: {
    finish_one: "Finish setup · {{count}} remaining",
    finish_other: "Finish setup · {{count}} remaining",
    oneMore: "One more step before publishing",
    completeOnce: "Complete these once. Amble will reuse your saved settings for future updates.",
    updating: "Updating setup…",
    checking: "Checking setup…",
    showingLast: "Showing the last check while Amble checks for changes.",
    checklist: "Setup checklist",
    checkAgain: "Check again",
    saving: "Saving setup…",
    incomplete: "Setup is incomplete",
    reconnect: "Reconnect to your computer",
    remaining_one: "{{count}} setup step remaining",
    remaining_other: "{{count}} setup steps remaining",
    continueToReview: "Continue to review",
  },
  result: {
    title: "Uploaded successfully",
    ios: "Your build is ready for processing in App Store Connect. Review it there before releasing it.",
    another: "Publish another update",
    done: "Done",
  },
  ready: {
    title: "Ready to publish",
    titleUpdate: "Ready to publish an update",
    settings: "Your saved settings are ready. Review the destination, then publish.",
    chooseTrack: "Choose a release track in the next step",
    storeProcessing: "Store processing",
    fromBranch: "From branch {{branch}}",
    fromWorkspace: "From your current workspace, including local changes",
    versionBump: "The Android version will be increased for this upload.",
    androidNext: "Continue to choose your track and review the release. Nothing is uploaded yet.",
    iosNext: "Publish builds and uploads your app for store processing.",
  },
  review: {
    heading: "Choose your release",
    intro: "Review who can receive this build before you publish.",
    trackLabel: "Google Play track",
    afterUpload: "After upload",
    internalOnly:
      "This computer supports internal drafts only. Update Amble on the computer to choose another track or submit a release.",
    draftTitle: "Save as draft",
    draftHint: "Finish the release in Play Console.",
    submitTitle: "Submit release",
    submitHint: "Release after Google's required checks.",
    ack: "I understand this submits a public production release, which can become available after Google Play approval.",
    confirmDraft: "Upload draft",
    confirmSubmit: "Submit release",
    confirmProduction: "Submit production release",
    confirmIos: "Make release",
    backToReview: "Back to review",
    effectIos:
      "Publishing builds the App Store .ipa on this Mac and uploads it for processing in App Store Connect.",
    effectIosUpload: "Your build will be uploaded for processing in App Store Connect.",
    effectDraft: "Publishing builds and uploads a draft. It does not make your app public.",
    effectSubmit:
      "Google Play may require review or additional setup before this release becomes available.",
  },
  tracks: {
    internal: "Internal testing",
    alpha: "Closed testing",
    beta: "Open testing",
    production: "Production",
    internalHint: "Your internal testers",
    alphaHint: "Your selected testing groups",
    betaHint: "Anyone eligible to join your test",
    productionHint: "Your Google Play audience",
  },
  summary: {
    destination: "Destination",
    googlePlayTrack: "Google Play · {{track}}",
    appId: "App ID",
    appIdMissing: "Not reported by this computer",
    version: "Current version",
    versionCode: "Current version code",
    atBuild: "Determined by the project at build time",
    willIncrement:
      "The project's release process increases the version code before building. The final code is confirmed by the build.",
    staticNote:
      "Version values come from static project configuration. Dynamic build settings can override them.",
    buildSource: "Build source",
    branchValue: "Branch: {{branch}}",
    workspaceValue: "Current workspace",
    workspaceBranchValue: "Current workspace · {{branch}}",
    dirty: "Your workspace has uncommitted changes. A current-workspace build includes them.",
    release: "Release",
    releaseIos: "Upload for App Store Connect processing",
    releaseDraft: "Draft · not released to users",
    releaseSubmit: "Submit · subject to Google Play review",
    androidNote:
      "Existing store listing, screenshots, countries and tester groups stay as configured in Play Console. A submitted production release targets the full configured audience, not a staged percentage.",
    iosNote:
      "Review the processed build and submission requirements in App Store Connect before release.",
  },
  androidResult: {
    draft:
      "Your build is a draft on the {{track}} track. It is not public yet. Review and release it in Google Play Console.",
    submitted:
      "Your build was submitted to {{track}}. Google Play review, publishing settings and track eligibility determine when it becomes available. Check its status in Google Play Console.",
  },
  messages: {
    signing:
      "Signing failed. Check the app's release signing configuration and upload key, then review and try again.",
    access:
      "The destination refused access. Check the store account, saved key and publishing permissions, then review and try again.",
    build:
      "Build failed. Fix the project's build errors on your computer, then review and try again.",
    stopped:
      "Publishing stopped before completion. Check the project build and destination settings on your computer, then review and try again.",
    connectFirst: "Connect to your computer, then check again. Your settings are saved.",
    releaseUnconfirmed:
      "This computer could not confirm the selected release destination. Update Amble on the computer and check again before publishing.",
    checkFailed:
      "Couldn't check this project. Reconnect to your computer and check again. No publishing was started.",
    saveFailed: "Couldn't save this information. Reconnect to your computer and try saving again.",
    consentFailed:
      "Couldn't read this project's configuration. Reconnect to your computer and try again.",
    installing: "Installing the upload tool on your computer…",
    installUnconfirmed:
      "Couldn't confirm the installation. Check the requirements before trying to install again.",
    trackUnconfirmed:
      "The upload finished, but the computer did not confirm the selected track and release status. Check Google Play Console before starting another upload.",
    resultUnconfirmed:
      "The computer hasn't confirmed the result. The release may still be running. Check the store and the computer before starting another upload.",
    appIdInvalid:
      "Use an app ID such as com.yourcompany.app. Each part must start with a letter for Android.",
    keyTooLarge: "This key is too large. Paste only the store's JSON key file.",
    keyIncomplete: "Paste the complete JSON key, including the opening and closing braces.",
    keyNotObject: "Paste the JSON key object you downloaded from the store.",
    keyNeeds: "This key needs {{fields}}. Check that you copied the whole file.",
  },
  host: {
    appIdentity: "App identity",
    pushWork: "Push your work",
    credentials: "{{store}} credentials",
    androidProject: "Android project",
    androidTools: "Android build tools",
    releaseSigning: "Release signing",
    appleHardware: "Apple hardware",
    iosBuild: "iOS build",
    identityOk: "This project publishes as {{identifier}}.",
    identityMissing: "This project has no bundle identifier or package name yet.",
    identityFixAndroid:
      "Set expo.android.package in app.json (or app.config.js), then check again.",
    identityFixIos:
      "Set expo.ios.bundleIdentifier in app.json (or app.config.js), then check again.",
    identityDynamic: "This project's app identity depends on executable configuration.",
    identityDynamicFix:
      "Open Publish in an updated Amble client to read this project's configuration and check the release.",
    gitOk: "Your work will be committed and pushed to {{target}}.",
    gitNoRemote: "This project has no git remote to push to.",
    gitNone: "This project is not connected to git.",
    gitFix: "Connect the project to a git remote, or choose to publish the current tree.",
    fastlaneOk: "The upload tool, fastlane, is installed on this computer.",
    fastlaneMissing: "The upload tool, fastlane, is not installed on this computer.",
    fastlaneFix: "Install fastlane once (free, open source), then check again. Run: {{command}}",
    credentialsOk: "A {{store}} credential file is connected for this project.",
    credentialsMissing: "No {{store}} credentials are connected for this project.",
    credentialsFix:
      "Put {{file}} in .amble/store/ inside the project, or point {{env}} at it. Keep credentials out of commits.",
    androidProjectGenerated: "The native Android project is generated.",
    androidProjectWillGenerate: "The native Android project will be generated before the build.",
    toolsOk: "A JDK and the Android SDK are available on this computer.",
    toolsMissing: "The Android build tools are not available on this computer.",
    toolsFix: "Install a JDK and the Android SDK, then check again.",
    signingOk: "A release signing config with a real upload keystore is set up.",
    signingMissing:
      "This project has no Android release signing set up, so a build would be debug-signed and rejected by Play.",
    signingFix:
      "Add a release signingConfig with your upload keystore (not debug.keystore) in android/app/build.gradle.",
    hostOk: "This Mac can sign and upload the iOS build.",
    hostManual: "iOS builds must be signed and uploaded from a Mac.",
    hostFix: "Run Amble on a Mac to build and upload this app.",
    iosReadyGenerated:
      "Xcode will archive and export the App Store .ipa. The native iOS project is generated.",
    iosReadyWillGenerate:
      "Xcode will archive and export the App Store .ipa. The native iOS project will be generated before the build.",
    iosMissing: "Xcode and its command line tools are needed to build and sign the iOS app.",
    iosFix: "Install Xcode, open it once, and sign in with your Apple ID, then check again.",
    reasonNoIdentity: "This project does not have its own bundle identifier or package name yet.",
    nextNoIdentity: "Set the app's identifier in project settings, then try again.",
    reasonNoArtifact: "There is no signed build to submit yet.",
    nextNoArtifact: "Build a store artifact first, then submit that file.",
    reasonArtifactMissing: "The signed build file could not be found.",
    nextArtifactMissing: "Rebuild the artifact, then submit the new file.",
    reasonNeedsMac: "iOS uploads need Apple hardware to deliver the build.",
    nextNeedsMac: "Run this on a Mac. See {{doc}}.",
    reasonNoFastlane: "The store upload tool, fastlane, is not installed on this computer.",
    nextNoFastlane: "Install fastlane once (free, open source), then try again.",
    nextConnectCredentials: "Connect your store credentials, then try again.",
    reasonConfigCode:
      "This project's app identity has not been checked because its configuration runs project code.",
    nextConfigCode:
      "Open Publish in an updated Amble client to read this project's configuration and check the release.",
    savedCredential:
      "Saved to .amble/store/{{file}} on this computer. It is never uploaded to Amble.",
    savedIdentityAndroid: "Saved {{identifier}} as expo.android.package in app.json.",
    savedIdentityIos: "Saved {{identifier}} as expo.ios.bundleIdentifier in app.json.",
    credentialNotJson: "That is not valid JSON. Paste the whole key file, including the braces.",
    credentialNotKey: "That JSON is not a key file. Paste the object you downloaded.",
    credentialMissingFields:
      "This key is missing {{fields}}. Check that you downloaded the right file.",
    noAppJson:
      "No app.json was found in this project. Create one, or set the identity with app.config.js.",
    appJsonNotObject: "app.json does not contain a JSON object.",
    appJsonInvalid: "app.json is not valid JSON. Fix it, then try again.",
  },
  screenshots: {
    prepare: "1. Prepare screenshot tests",
    iosOne:
      "On a Mac, generate the native iOS project if needed. In Xcode, create a UI Test target and share its scheme.",
    iosTwo:
      "Add Fastlane’s SnapshotHelper.swift and the starter test to that target. Edit the Snapfile with your ios/*.xcworkspace path, shared scheme and installed simulator names. The test calls setupSnapshot before launch and captures the home screen; add navigation for more screens.",
    androidOne:
      "Generate the native Android project first. For Expo, run npx expo prebuild --platform android. This step does not upload a release.",
    androidTwo:
      "Add the screengrab and AndroidX test dependencies, AndroidJUnitRunner and debug screenshot permissions described in the guide. Set the package and MainActivity in the starter test.",
    androidThree:
      "Build the debug app and instrumentation tests with Gradle’s assembleDebug assembleAndroidTest tasks. Set app_package_name, app_apk_path and tests_apk_path in the Screengrabfile, then start an emulator or connect an authorized device.",
    preview:
      "Preview each starter before creating it. Existing files are preserved. Native folder regeneration can remove tests; keep your setup in source control.",
    openGuide: "Open Fastlane setup guide",
    linkFailed: "Could not open the guide. Check your browser connection and try again.",
    captureFrame: "2. Capture · 3. Frame (optional)",
    captureText:
      "Capture runs your tests with the configured locales and devices. Framing uses ImageMagick and downloads device frames on its first run. iOS images are in fastlane/screenshots; Android images are in fastlane/metadata/android.",
    reviewUse: "4. Review and use in the store listing",
    reviewIos:
      "Review the captured images on the Mac. In Upload, enable Upload screenshots when uploading to App Store Connect. Framed App Store images need a Framefile.json with a background and the store’s required output dimensions.",
    reviewAndroid:
      "Review the captured images on the computer, then add them to your Google Play listing in Play Console. Amble’s Android release action uploads the build; screenshot and listing changes stay in Play Console.",
  },
  guide: {
    "app-identity": {
      title: "Set the app identity",
      p1: "Every store release needs the project's own bundle identifier (Apple) or package name (Google Play). It must match the app you already created in the store.",
      p2: "In app.json, set expo.android.package for Google Play and expo.ios.bundleIdentifier for the App Store. Do not reuse another app's identity.",
      p3: "After setting it, run a fresh build so the identifier is baked into the app.",
      link1: "Expo app config reference",
    },
    "git-source": {
      title: "Release from a branch",
      p1: "Publishing the current tree needs no git. Releasing from a branch needs the project to be a git repository with that branch available: Amble switches to the branch, then builds its committed state.",
      p2: "Amble never switches branches while the working tree has uncommitted changes. Commit or stash them first, or publish the current tree instead.",
      p3: "Your store credentials stay in .amble/ inside the project; Amble never includes them in a commit.",
      link1: "Git remotes",
    },
    "install-fastlane": {
      title: "Install fastlane",
      p1: "fastlane is the free, open-source tool that uploads your signed build to Google Play or App Store Connect. It runs on your computer and needs no Amble account.",
      p2: "It runs on Ruby 3.1 or newer. On macOS the simplest route is Homebrew, which brings its own Ruby: run brew install fastlane. Anywhere Ruby is already installed, run gem install fastlane.",
      p3: "Confirm it worked with fastlane --version, then come back and check again. Amble can run the install for you when it finds a supported package manager.",
      link1: "fastlane install guide",
      link2: "fastlane project (MIT)",
    },
    "play-credentials": {
      title: "Connect Google Play",
      p1: "Open Play Console, go to Account details, and note the Google Cloud project ID listed there.",
      p2: "In that Google Cloud project, enable the Google Play Android Developer API, then create a service account and download its JSON key.",
      p3: "In Play Console, open Users and permissions and invite the service-account email. Grant it release permissions.",
      p4: "Save the downloaded JSON as .amble/store/play-service-account.json inside the project, or point the SUPPLY_JSON_KEY environment variable at it. Keep this file out of commits.",
      p5: "You can verify the key with fastlane run validate_play_store_json_key json_key:<path>.",
      link1: "fastlane Play setup",
      link2: "Open Google Play Console",
    },
    "apple-credentials": {
      title: "Connect App Store Connect",
      p1: "In App Store Connect, open Users and Access, then Integrations, then App Store Connect API, and create a Team Key with upload access.",
      p2: "Note the Issuer ID and the Key ID, then download the .p8 file. Apple lets you download it only once, so keep it safe.",
      p3: "Combine key_id, issuer_id and the contents of the .p8 into one JSON file. Save it as .amble/store/asc-api-key.json, or point ASC_API_KEY_PATH at it.",
      p4: "This is an upload key. It is not the In-App Purchase key and not your Apple ID password.",
      link1: "Using the App Store Connect API",
      link2: "Open App Store Connect",
    },
    "android-signing": {
      title: "Set up release signing",
      p1: "Google Play rejects a bundle signed with the debug keystore, so the project needs its own upload keystore. Keep the keystore and its passwords somewhere safe; losing them means you cannot update the app.",
      p2: "Generate one with keytool, then add a release signingConfig that points at the storeFile in android/app/build.gradle and use it from the release build type.",
      p3: "Amble refuses to build while only the template debug config is present, because the resulting bundle would not be accepted.",
      link1: "Expo local credentials",
      link2: "Android app signing",
    },
    "android-toolchain": {
      title: "Install the Android build tools",
      p1: "A release build needs a JDK and the Android SDK. Android Studio installs both in one step.",
      p2: "Android Studio sets ANDROID_HOME for you. If you installed the SDK another way, set ANDROID_HOME or ANDROID_SDK_ROOT so Gradle can find it.",
      p3: "Amble reuses the project's Gradle wrapper, so you do not need to install Gradle separately.",
      link1: "Install Android Studio",
    },
    "ios-build": {
      title: "Build iOS on this Mac",
      p1: "Apple requires iOS builds to be signed and uploaded from a Mac. Amble runs the build here, then uploads the App Store .ipa.",
      p2: "Install Xcode and its command line tools, open Xcode once, and sign in with your Apple ID. Amble uses Xcode's automatic signing, so you do not need to export certificates or profiles.",
      p3: "Amble bumps expo.ios.buildNumber before each release so App Store Connect accepts a repeat upload. The App Store Connect key uploads the build; it does not sign it.",
      link1: "fastlane codesigning",
      link2: "Expo build introduction",
    },
    "build-android": {
      title: "Build and upload the bundle",
      p1: "Amble bumps expo.android.versionCode, generates the native project when it is missing, and runs the Gradle release build for you.",
      p2: "The build produces an .aab under android/app/build/outputs/bundle/release/app-release.aab.",
      p3: "Uploads start on the internal track as a draft release. Promote to production as a separate, deliberate step once you have tested it.",
      link1: "Google Play release tracks",
    },
  },
} as const;
