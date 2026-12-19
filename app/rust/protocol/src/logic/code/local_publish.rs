//! `localPublishMessage` of `src/local-publish.ts`.

/// Every diagnostic code with its fixed guidance.
pub const LOCAL_PUBLISH_MESSAGES: [(&str, &str); 19] = [
    (
        "LOCAL_PUBLISH_UNAVAILABLE",
        "Local publishing is unavailable. Reconnect to the host and check again.",
    ),
    (
        "LOCAL_PUBLISH_INVALID_CONFIG",
        "These build settings are invalid. Review the fields and save again.",
    ),
    (
        "LOCAL_PUBLISH_STALE_CONFIG",
        "Build settings changed. Review the saved settings before saving your edits.",
    ),
    (
        "LOCAL_PUBLISH_SCOPE_DENIED",
        "This app's approved project is unavailable or changed. Review its project and save the settings again.",
    ),
    (
        "LOCAL_PUBLISH_AUTOMATION_DENIED",
        "This project does not allow automated commands. Review project setup before building.",
    ),
    (
        "LOCAL_PUBLISH_CAPACITY",
        "Local publishing reached a storage or resource limit. Review the retained builds on the host.",
    ),
    (
        "LOCAL_PUBLISH_BUSY",
        "Another local build is running. Try again when it finishes.",
    ),
    (
        "LOCAL_PUBLISH_BUILD_FAILED",
        "The build failed. Check the project's build command and try again.",
    ),
    (
        "LOCAL_PUBLISH_BUILD_TIMEOUT",
        "The build exceeded its time limit. Check the project's build command before trying again.",
    ),
    (
        "LOCAL_PUBLISH_BUILD_CANCELED",
        "The build stopped. Start another build when you are ready.",
    ),
    (
        "LOCAL_PUBLISH_OUTPUT_DENIED",
        "The build output contains an unsupported or private file. Review the output folder.",
    ),
    (
        "LOCAL_PUBLISH_OUTPUT_CHANGED",
        "Build files changed during verification. Build again from stable output.",
    ),
    (
        "LOCAL_PUBLISH_OUTPUT_MISSING",
        "The expected build output is missing. Check the build command and output folder.",
    ),
    (
        "LOCAL_PUBLISH_START_FAILED",
        "The built app could not start. Review its production start command.",
    ),
    (
        "LOCAL_PUBLISH_HEALTH_FAILED",
        "The built app did not pass its availability check. Review its server and health path.",
    ),
    (
        "LOCAL_PUBLISH_SAVE_FAILED",
        "Build settings or release state could not be saved. Check the host and try again.",
    ),
    (
        "LOCAL_PUBLISH_STOPPED",
        "This app is stopped. Its owner can start the retained build.",
    ),
    (
        "LOCAL_PUBLISH_RELEASE_MISSING",
        "That build or file is unavailable. Refresh the build list.",
    ),
    (
        "LOCAL_PUBLISH_INTERRUPTED",
        "The host stopped before the build finished. Start another build when it is ready.",
    ),
];

/// The guidance for `code`; `None` for a code this list does not know.
pub fn local_publish_message(code: &str) -> Option<&'static str> {
    LOCAL_PUBLISH_MESSAGES
        .iter()
        .find(|(known, _)| *known == code)
        .map(|(_, message)| *message)
}
