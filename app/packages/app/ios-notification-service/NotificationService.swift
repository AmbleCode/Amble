// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// ConduitNotificationService/NotificationService.swift at 7fd8c2127faad08ed6efb3f93be9543e0aa0e358
// (the sender-picture step from e435d2d654b0d33a74fe8634b279ed433b536162). Modified by Amble: Amble's
// pushes are not end-to-end encrypted, so the decryption, generic copy, room replacement, approval,
// Pulse and badge-ledger steps are left out; the Bot is read from the push data the Owner's own
// computer sent through Expo (`profile`, `botName`), and the text, category, badge and sound are
// left exactly as they arrived. NSLock.withLock (iOS 16) is replaced by `locked` for iOS 15.1.
import UserNotifications

/// Shows a push from a Bot as a message from that Bot, with the Bot's face
/// instead of Amble's icon (NotificationSenderPicture). The host sends a
/// Bot's push with `mutable-content`, so iOS hands it here first. A push that
/// names no Bot, or a Bot with no picture in the app group, is delivered as
/// it arrived. Nothing this extension writes is trusted by Amble on tap.
final class NotificationService: UNNotificationServiceExtension {
    // didReceive and serviceExtensionTimeWillExpire may run on different
    // threads; the lock makes sure the handler is called exactly once.
    private let lock = NSLock()
    private var contentHandler: ((UNNotificationContent) -> Void)?
    private var fallback: UNMutableNotificationContent?

    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        locked { self.contentHandler = contentHandler }
        guard let content = request.content.mutableCopy() as? UNMutableNotificationContent else {
            return hand(request.content)
        }
        // Prepared up front so a timeout delivers the push as it arrived.
        locked { fallback = content.mutableCopy() as? UNMutableNotificationContent }

        let data = Self.pushData(content.userInfo)
        let profile = data["profile"] as? String
        let botName = NotificationAvatars.oneLine((data["botName"] as? String) ?? "")
        guard !botName.isEmpty else { return hand(content) }
        let sender = NotificationAvatars.sender(
            profile: profile,
            botName: botName,
            title: content.title,
            conversation: data["agentId"] as? String
        )
        NotificationSenderPicture.apply(
            to: content,
            sender: sender,
            picture: NotificationAvatars.picture(profile: profile)
        ) { [weak self] content in
            self?.hand(content)
        }
    }

    override func serviceExtensionTimeWillExpire() {
        if let fallback = locked({ fallback }) { hand(fallback) }
    }

    /// Expo delivers the host's `data` under `body`; older payloads put it at the top level.
    static func pushData(_ userInfo: [AnyHashable: Any]) -> [String: Any] {
        if let body = userInfo["body"] as? [String: Any] { return body }
        var data: [String: Any] = [:]
        for (key, value) in userInfo { if let key = key as? String { data[key] = value } }
        return data
    }

    /// NSLock.withLock needs iOS 16; Amble supports iOS 15.1.
    private func locked<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }

    private func hand(_ content: UNNotificationContent) {
        let handler: ((UNNotificationContent) -> Void)? = locked {
            defer { contentHandler = nil }
            return contentHandler
        }
        handler?(content)
    }
}
