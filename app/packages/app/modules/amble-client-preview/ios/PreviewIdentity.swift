import Foundation
import Security

struct PreviewFailure: Error {
  let code: String
  init(_ code: String) { self.code = code }
}

/// Fresh in-memory TLS identities. No private key is persisted or exported.
final class PreviewIdentity {
  let certificate: SecCertificate
  let identity: SecIdentity

  init(server: Bool) throws {
    var error: Unmanaged<CFError>?
    guard let key = SecKeyCreateRandomKey([
      kSecAttrKeyType: kSecAttrKeyTypeRSA,
      kSecAttrKeySizeInBits: 2048
    ] as CFDictionary, &error) else { throw PreviewFailure("PREVIEW_TLS_REJECTED") }
    let data = try Self.certificateData(key: key, name: "Amble viewer " + UUID().uuidString, server: server)
    guard let certificate = SecCertificateCreateWithData(nil, data as CFData),
      let identity = SecIdentityCreate(nil, certificate, key) else {
      throw PreviewFailure("PREVIEW_TLS_REJECTED")
    }
    self.certificate = certificate
    self.identity = identity
  }

  /// X.509 DER with a fresh RSA key, SHA-256 signature, EKU and an exact loopback SAN.
  static func certificateData(key: SecKey, name: String, server: Bool, now: Date = Date()) throws -> Data {
    var error: Unmanaged<CFError>?
    guard let publicKey = SecKeyCopyPublicKey(key),
      let publicBytes = SecKeyCopyExternalRepresentation(publicKey, &error) as Data? else {
      throw PreviewFailure("PREVIEW_TLS_REJECTED")
    }
    let algorithm = DER.sequence(DER.oid([1,2,840,113549,1,1,11]) + DER.wrap(5, Data()))
    let subject = DER.sequence(DER.wrap(0x31, DER.sequence(DER.oid([2,5,4,3]) + DER.wrap(12, Data(name.utf8)))))
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.timeZone = TimeZone(secondsFromGMT: 0)
    formatter.dateFormat = "yyyyMMddHHmmss'Z'"
    let validity = DER.sequence([-60.0, 86400.0].reduce(Data()) {
      $0 + DER.wrap(0x18, Data(formatter.string(from: now.addingTimeInterval($1)).utf8))
    })
    let spki = DER.sequence(DER.sequence(DER.oid([1,2,840,113549,1,1,1]) + DER.wrap(5, Data())) + DER.bits(publicBytes))
    func ext(_ oid: [UInt64], _ content: Data, critical: Bool = false) -> Data {
      DER.sequence(DER.oid(oid) + (critical ? DER.wrap(1, Data([0xff])) : Data()) + DER.wrap(4, content))
    }
    var extensions = ext([2,5,29,19], DER.sequence(Data()), critical: true)
      + ext([2,5,29,15], DER.wrap(3, Data([5, 0xa0])), critical: true)
      + ext([2,5,29,37], DER.sequence(DER.oid([1,3,6,1,5,5,7,3,server ? 1 : 2])))
    if server { extensions += ext([2,5,29,17], DER.sequence(DER.wrap(0x87, Data([127,0,0,1])))) }
    var serial = Data(count: 16)
    let randomStatus = serial.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, 16, $0.baseAddress!) }
    guard randomStatus == errSecSuccess else { throw PreviewFailure("PREVIEW_TLS_REJECTED") }
    serial[0] &= 0x7f
    serial[0] |= 1
    let tbs = DER.sequence(DER.wrap(0xa0, DER.wrap(2, Data([2]))) + DER.wrap(2, serial)
      + algorithm + subject + validity + subject + spki + DER.wrap(0xa3, DER.sequence(extensions)))
    guard let signature = SecKeyCreateSignature(key, .rsaSignatureMessagePKCS1v15SHA256, tbs as CFData, &error) as Data? else {
      throw PreviewFailure("PREVIEW_TLS_REJECTED")
    }
    return DER.sequence(tbs + algorithm + DER.bits(signature))
  }
}

private enum DER {
  static func wrap(_ tag: UInt8, _ bytes: Data) -> Data {
    var count = bytes.count
    var length = Data()
    if count < 128 { length.append(UInt8(count)) }
    else {
      while count > 0 { length.insert(UInt8(count & 255), at: 0); count >>= 8 }
      length.insert(0x80 | UInt8(length.count), at: 0)
    }
    return Data([tag]) + length + bytes
  }
  static func sequence(_ bytes: Data) -> Data { wrap(0x30, bytes) }
  static func bits(_ bytes: Data) -> Data { wrap(3, Data([0]) + bytes) }
  static func oid(_ parts: [UInt64]) -> Data {
    var bytes = Data([UInt8(parts[0] * 40 + parts[1])])
    for part in parts.dropFirst(2) {
      var value = part
      var encoded = Data([UInt8(value & 127)])
      value >>= 7
      while value > 0 { encoded.insert(UInt8(value & 127) | 128, at: 0); value >>= 7 }
      bytes += encoded
    }
    return wrap(6, bytes)
  }
}
