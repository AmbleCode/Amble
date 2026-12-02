import ExpoModulesCore
import Foundation
import Darwin

/**
 * Client-side Wake-on-LAN sender. Ported from the retired
 * `apps/mobile/modules/amble-wake` module, keeping only the `send` capability:
 * host discovery is owned by the client-preview/account features.
 */
public class AmbleWakeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AmbleWake")
    AsyncFunction("send") { (mac: String, broadcast: String) in
      let fail = NSError(domain: "WAKE_SEND_FAILED", code: 1)
      let parts = broadcast.split(separator: ".").compactMap { UInt8($0) }
      guard parts.count == 4, parts[0] == 10 || (parts[0] == 172 && (16...31).contains(parts[1])) ||
        (parts[0] == 192 && parts[1] == 168) || (parts[0] == 169 && parts[1] == 254),
        mac.range(of: "^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$", options: .regularExpression) != nil else { throw fail }
      let bytes = mac.split(separator: ":").compactMap { UInt8($0, radix: 16) }
      guard bytes.count == 6, bytes.contains(where: { $0 != 0 }), bytes[0] & 1 == 0 else { throw fail }
      let packet = [UInt8](repeating: 255, count: 6) + Array(repeating: bytes, count: 16).flatMap { $0 }
      let socketFD = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP)
      guard socketFD >= 0 else { throw fail }
      defer { Darwin.close(socketFD) }
      var enabled: Int32 = 1
      guard setsockopt(socketFD, SOL_SOCKET, SO_BROADCAST, &enabled, socklen_t(MemoryLayout.size(ofValue: enabled))) == 0 else { throw fail }
      var target = sockaddr_in()
      target.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
      target.sin_family = sa_family_t(AF_INET)
      target.sin_port = UInt16(9).bigEndian
      guard inet_pton(AF_INET, broadcast, &target.sin_addr) == 1 else { throw fail }
      for _ in 0..<3 {
        let sent = packet.withUnsafeBytes { payload in
          withUnsafePointer(to: &target) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
              sendto(socketFD, payload.baseAddress, payload.count, 0, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
          }
        }
        guard sent == packet.count else { throw fail }
      }
    }.runOnQueue(.global(qos: .utility))
  }
}
