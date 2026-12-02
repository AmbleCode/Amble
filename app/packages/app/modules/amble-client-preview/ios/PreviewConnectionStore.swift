import Foundation
import Security

/// App-only grants stay in the app's device-local Keychain. Owner credentials use the existing owner store.
enum PreviewConnectionStore {
  private static let query: [CFString: Any] = [
    kSecClass: kSecClassGenericPassword,
    kSecAttrService: "net.lyrestudio.preview.connections.v1",
    kSecAttrAccount: "connections"
  ]
  static func read() throws -> String {
    var request = query; request[kSecReturnData] = true; request[kSecMatchLimit] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(request as CFDictionary, &result)
    if status == errSecItemNotFound { return "[]" }
    guard status == errSecSuccess, let data = result as? Data, data.count <= 2_000_000,
      let value = String(data: data, encoding: .utf8) else { throw PreviewFailure("PREVIEW_CREDENTIALS_UNAVAILABLE") }
    return value
  }
  static func save(_ json: String) throws {
    guard let data = json.data(using: .utf8), data.count <= 8192,
      let item = try JSONSerialization.jsonObject(with: data) as? [String: Any],
      Set(item.keys) == Set(["connectionId", "label", "credential", "offer"]),
      let id = item["connectionId"] as? String, !id.isEmpty, id.utf8.count <= 200,
      let label = item["label"] as? String, label.count <= 80,
      let credential = item["credential"] as? String, !credential.isEmpty, credential.utf8.count <= 1024,
      item["offer"] is [String: Any],
      let oldData = try read().data(using: .utf8),
      var entries = try JSONSerialization.jsonObject(with: oldData) as? [[String: Any]] else {
      throw PreviewFailure("PREVIEW_CREDENTIALS_UNAVAILABLE")
    }
    entries.removeAll { ($0["connectionId"] as? String) == id }; entries.append(item)
    guard entries.count <= 256 else { throw PreviewFailure("PREVIEW_CREDENTIALS_UNAVAILABLE") }
    try write(entries)
  }
  static func removeAccountConnection(id: String, serverId: String) throws {
    guard id.hasPrefix("account:"), id.utf8.count <= 200,
      let data = try read().data(using: .utf8),
      var entries = try JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
      throw PreviewFailure("PREVIEW_CREDENTIALS_UNAVAILABLE")
    }
    entries.removeAll { entry in
      (entry["connectionId"] as? String) == id &&
        ((entry["offer"] as? [String: Any])?["serverId"] as? String) == serverId
    }
    try write(entries)
  }
  static func removeManualConnection(expected json: String) throws {
    guard let data = json.data(using: .utf8), data.count <= 8192,
      let expected = try JSONSerialization.jsonObject(with: data) as? [String: Any],
      let id = expected["connectionId"] as? String, !id.isEmpty, id.utf8.count <= 200,
      !id.hasPrefix("account:"), expected["credential"] is String, expected["offer"] is [String: Any] else {
      throw PreviewFailure("PREVIEW_ACCESS_DENIED")
    }
    guard let oldData = try read().data(using: .utf8),
      var entries = try JSONSerialization.jsonObject(with: oldData) as? [[String: Any]] else {
      throw PreviewFailure("PREVIEW_CREDENTIALS_UNAVAILABLE")
    }
    let matches = entries.indices.filter { (entries[$0]["connectionId"] as? String) == id }
    guard matches.count == 1, let index = matches.first,
      NSDictionary(dictionary: entries[index]).isEqual(to: expected) else {
      throw PreviewFailure("PREVIEW_ACCESS_DENIED")
    }
    entries.remove(at: index)
    try write(entries)
  }
  private static func write(_ entries: [[String: Any]]) throws {
    let encoded = try JSONSerialization.data(withJSONObject: entries)
    guard encoded.count <= 2_000_000 else { throw PreviewFailure("PREVIEW_CREDENTIALS_UNAVAILABLE") }
    let update: [CFString: Any] = [kSecValueData: encoded]
    var status = SecItemUpdate(query as CFDictionary, update as CFDictionary)
    if status == errSecItemNotFound {
      var insertion = query; insertion[kSecValueData] = encoded
      insertion[kSecAttrAccessible] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
      status = SecItemAdd(insertion as CFDictionary, nil)
    }
    guard status == errSecSuccess else { throw PreviewFailure("PREVIEW_CREDENTIALS_UNAVAILABLE") }
  }
}
