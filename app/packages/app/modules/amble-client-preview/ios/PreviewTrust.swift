import Foundation
import Security

/// Pin first, then validate validity, usage and (for the server) the exact loopback SAN.
enum PreviewTrust {
  static func accepts(_ trust: SecTrust, certificate: SecCertificate, server: Bool) -> Bool {
    guard let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate], chain.count == 1,
      SecCertificateCopyData(chain[0]) == SecCertificateCopyData(certificate) else { return false }
    guard SecTrustSetAnchorCertificates(trust, [certificate] as CFArray) == errSecSuccess,
      SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess,
      SecTrustSetPolicies(trust, SecPolicyCreateSSL(server, server ? "127.0.0.1" as CFString : nil)) == errSecSuccess else { return false }
    SecTrustSetNetworkFetchAllowed(trust, false)
    return SecTrustEvaluateWithError(trust, nil)
  }
}
