// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit),
// Shared/NotificationE2E.swift (envelope, freshness window, replay check) and the preview levels and
// approval rule of ConduitNotificationService/NotificationService.swift, both at
// 83d70cc2f13fdbb123b24e513790870e8c5609a5. Modified by Amble: AES-256-GCM, one key per computer in
// the record the app writes to the shared Keychain group, and Amble's generic words.
import CryptoKit
import Foundation
import Security

/// Opens a push the computer sealed for this phone (`@getpaseo/protocol/push-encryption`).
enum NotificationSealedPush {
    static let dataKey = "ambleSealed"
    static let approveCategory = "lyre.agent-permission"
    static let denyCategory = "lyre.agent-permission.deny"
    private static let maxAge: TimeInterval = 24 * 60 * 60
    private static let maxClockSkew: TimeInterval = 60 * 60
    private static let seenKey = "amble.sealedPush.seen"
    private static let seenLimit = 200

    /// The record push-encryption/ring.ts describes.
    struct Ring {
        let enabled: Bool
        let preview: String
        let keys: [(serverId: String, keyId: String, key: Data)]
    }

    struct Shown {
        let title: String
        let body: String
        let category: String
    }

    static func ring(accessGroup: String?) -> Ring? {
        guard let accessGroup else { return nil }
        // Where expo-secure-store puts it: service "<keychainService>:no-auth", account the item name.
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "amble-push:no-auth",
            kSecAttrAccount as String: Data("amble-push-keys".utf8),
            kSecAttrAccessGroup as String: accessGroup,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let stored = item as? Data else { return nil }
        return parseRing(stored)
    }

    static func parseRing(_ stored: Data) -> Ring? {
        guard let object = (try? JSONSerialization.jsonObject(with: stored)) as? [String: Any],
              (object["v"] as? NSNumber)?.intValue == 1,
              let enabled = object["enabled"] as? Bool,
              let preview = object["preview"] as? String,
              let keys = object["keys"] as? [String: [String: String]]
        else { return nil }
        return Ring(enabled: enabled, preview: preview, keys: keys.compactMap { serverId, entry in
            guard let keyId = entry["keyId"], let key = entry["key"].flatMap(base64URL), key.count == 32 else { return nil }
            return (serverId, keyId, key)
        })
    }

    /// The content, only if a key of the computer it names opens it and it is fresh.
    static func open(_ envelope: [String: Any], ring: Ring, now: Date = Date()) -> [String: Any]? {
        guard (envelope["v"] as? NSNumber)?.intValue == 1,
              let kid = envelope["kid"] as? String,
              let iat = (envelope["iat"] as? NSNumber)?.intValue,
              let nonce = (envelope["n"] as? String).flatMap(base64URL), nonce.count == 12,
              let sealed = (envelope["ct"] as? String).flatMap(base64URL), sealed.count >= 16,
              let entry = ring.keys.first(where: { $0.keyId == kid })
        else { return nil }
        let issuedAt = Date(timeIntervalSince1970: TimeInterval(iat))
        guard issuedAt >= now.addingTimeInterval(-maxAge), issuedAt <= now.addingTimeInterval(maxClockSkew) else { return nil }
        let aad = Data("amble-push/1\nkid=\(kid)\niat=\(iat)".utf8)
        guard let box = try? AES.GCM.SealedBox(combined: nonce + sealed),
              let opened = try? AES.GCM.open(box, using: SymmetricKey(data: entry.key), authenticating: aad),
              let content = (try? JSONSerialization.jsonObject(with: opened)) as? [String: Any],
              let data = content["data"] as? [String: Any],
              data["serverId"] as? String == entry.serverId
        else { return nil }
        return content
    }

    /// False when the same sealed message already arrived as another notification.
    static func firstDelivery(of envelope: [String: Any], as identifier: String, defaults: UserDefaults?) -> Bool {
        guard let defaults, let nonce = envelope["n"] as? String else { return true }
        var seen = defaults.stringArray(forKey: seenKey) ?? []
        if let earlier = seen.first(where: { $0.hasPrefix(nonce + " ") }) {
            return earlier == "\(nonce) \(identifier)"
        }
        seen.append("\(nonce) \(identifier)")
        defaults.set(Array(seen.suffix(seenLimit)), forKey: seenKey)
        return true
    }

    /// What the chosen preview level lets the lock screen show. An unknown level is "generic".
    static func presentation(_ content: [String: Any], preview: String) -> Shown {
        let data = content["data"] as? [String: Any] ?? [:]
        let title = content["title"] as? String ?? ""
        let body = content["body"] as? String ?? ""
        let category = content["categoryId"] as? String ?? ""
        if preview == "full" {
            // Approve only what is shown whole.
            let cut = content["cut"] as? Bool ?? false
            return Shown(title: title, body: body, category: cut && category == approveCategory ? denyCategory : category)
        }
        var shownTitle = "Amble"
        switch data["reason"] as? String {
        case "permission": shownTitle = "Agent needs permission"
        case "error": shownTitle = "Agent needs attention"
        case "finished": shownTitle = "Agent finished"
        default: break
        }
        var shownBody = "Open Amble for details."
        if preview == "names", let name = (data["botName"] as? String) ?? (content["name"] as? String), !name.isEmpty {
            shownBody = name
        }
        return Shown(title: shownTitle, body: shownBody, category: category == approveCategory ? denyCategory : "")
    }

    private static func base64URL(_ value: String) -> Data? {
        var base64 = value.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
        return Data(base64Encoded: base64)
    }
}
