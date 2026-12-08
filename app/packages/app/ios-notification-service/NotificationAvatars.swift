// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/Notifications/NotificationAvatarFiles.swift (reading) and the `Sender` part of
// Shared/Notifications/NotificationAvatars.swift at 7fd8c2127faad08ed6efb3f93be9543e0aa0e358.
// Modified by Amble: the app (TypeScript, features/navigation/notification-avatars) writes the
// copies; the App Group comes from this extension's Info.plist (AmbleNotificationAppGroup), and every
// copy is in the unscoped bucket because a Bot id is unique across the person's computers.
import Foundation

/// Bot pictures on notifications: each push shows the face of the Bot it
/// is from, not Amble's icon (iOS Communication Notifications).
///
/// Amble leaves a small still copy of every Bot's picture in the app group,
/// so this extension finds the Bot's face offline, at once, and without
/// Amble running: at most `maxPixels` on a side, as PNG, keyed by the Bot id
/// trimmed and lowercased.
enum NotificationAvatars {
    static let directoryName = "notification-avatars"
    /// Notifications draw the face at most about 60 pt; 3x plus headroom.
    static let maxPixels = 256
    static let unscopedBucket = "unscoped"

    /// The app group shared with Amble, written into Info.plist at prebuild.
    static var appGroup: String? {
        Bundle.main.object(forInfoDictionaryKey: "AmbleNotificationAppGroup") as? String
    }

    /// The app group folder; nil where the target has no app group.
    static var sharedRoot: URL? {
        guard let appGroup else { return nil }
        return FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
            .appendingPathComponent(directoryName, isDirectory: true)
    }

    /// The Bot id as routing reads it, nil when empty.
    static func profileKey(_ profile: String?) -> String? {
        let key = profile?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
        return key.isEmpty ? nil : key
    }

    static func fileName(for profileKey: String) -> String {
        let encoded = Data(profileKey.utf8).base64EncodedString()
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "=", with: "")
        return "profile-\(encoded).png"
    }

    static func url(profile: String?, root: URL?) -> URL? {
        guard let root, let key = profileKey(profile) else { return nil }
        return root
            .appendingPathComponent(unscopedBucket, isDirectory: true)
            .appendingPathComponent(fileName(for: key), isDirectory: false)
    }

    /// The copy's bytes for the extension; nil when the Bot has no picture
    /// here yet, which keeps Amble's icon on that push.
    static func picture(profile: String?, root: URL? = sharedRoot) -> Data? {
        guard let url = url(profile: profile, root: root) else { return nil }
        return try? Data(contentsOf: url)
    }

    // MARK: The sender iOS shows

    /// Who a push is from, as iOS's communication notification shows it:
    /// the Bot, with its face, in a conversation per chat. `groupName` is
    /// the notification's own title ("Agent finished"), so the push keeps
    /// the title it had; nil when the title is only the Bot's name.
    struct Sender: Equatable {
        let handle: String
        let displayName: String
        let conversationID: String
        let groupName: String?
    }

    /// nil when the push names no Bot. The conversation is the agent's chat,
    /// so a Bot's pushes for one chat join one conversation (Apple requires
    /// messages of a conversation to share an identifier); the `chat/`
    /// segment keeps a chat id from ever colliding with a Bot id, which the
    /// chatless fallback (`handle`) keys by.
    static func sender(profile: String?, botName: String, title: String, conversation: String?) -> Sender? {
        guard let key = profileKey(profile) else { return nil }
        let handle = "amble:\(unscopedBucket)/\(key)"
        let chat = conversation?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let heading = oneLine(title)
        return Sender(
            handle: handle,
            displayName: botName,
            conversationID: chat.isEmpty ? handle : "amble:\(unscopedBucket)/chat/\(chat)",
            groupName: heading.isEmpty || heading == botName ? nil : heading
        )
    }

    /// Text on one line with single spaces, as the Bot's name is spelled.
    static func oneLine(_ text: String) -> String {
        text.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }
}
