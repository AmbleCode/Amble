import ExpoModulesCore
import Foundation
import Darwin

/**
 * Client-side Wake-on-LAN sender. Ported from the retired
 * `apps/mobile/modules/amble-wake` module, keeping only the `send` capability:
 * host discovery is owned by the client-preview/account features.
 *
 * Each call validates the unicast MAC and the bounded destination list, then
 * sends one fixed 102-byte magic packet across the fixed wake ports to the
 * host-derived destinations, the limited broadcast, every current IPv4
 * interface broadcast, and ff02::1 on each current interface.
 */
public class AmbleWakeModule: Module {
  private static let ports: [UInt16] = [9, 7]

  public func definition() -> ModuleDefinition {
    Name("AmbleWake")
    AsyncFunction("send") { (mac: String, destinations: [String]) in
      try Self.sendWake(mac: mac, destinations: destinations)
    }.runOnQueue(.global(qos: .utility))
  }

  private static func fail() -> NSError {
    NSError(domain: "WAKE_SEND_FAILED", code: 1)
  }

  private static func validMac(_ mac: String) -> [UInt8]? {
    let pattern = "^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$"
    guard mac.range(of: pattern, options: .regularExpression) != nil else { return nil }
    let bytes = mac.split(separator: ":").compactMap { UInt8($0, radix: 16) }
    guard bytes.count == 6, bytes.contains(where: { $0 != 0 }), bytes[0] & 1 == 0 else {
      return nil
    }
    return bytes
  }

  private static func parseIPv4(_ value: String) -> [UInt8]? {
    let parts = value.split(separator: ".", omittingEmptySubsequences: false)
    guard parts.count == 4 else { return nil }
    var octets: [UInt8] = []
    for part in parts {
      guard !part.isEmpty, part.count <= 3, part.allSatisfy({ $0.isNumber }),
        let octet = UInt8(String(part))
      else { return nil }
      octets.append(octet)
    }
    return octets
  }

  private static func isPrivateIPv4(_ octets: [UInt8]) -> Bool {
    guard octets.count == 4 else { return false }
    return octets[0] == 10 || (octets[0] == 172 && (16...31).contains(octets[1])) ||
      (octets[0] == 192 && octets[1] == 168) || (octets[0] == 169 && octets[1] == 254)
  }

  private static func isAllowedDestination(_ value: String) -> Bool {
    if value == "255.255.255.255" { return true }
    if value.lowercased() == "ff02::1" { return true }
    guard let octets = parseIPv4(value) else { return false }
    return isPrivateIPv4(octets)
  }

  private static func formatIPv4(_ octets: [UInt8]) -> String {
    octets.map { String($0) }.joined(separator: ".")
  }

  private static func localDestinations(
    explicit: [String]
  ) -> (ipv4: [String], ipv6Indexes: [UInt32]) {
    var ipv4 = Set<String>()
    var ipv6Indexes = Set<UInt32>()
    for destination in explicit where destination.lowercased() != "ff02::1" {
      ipv4.insert(destination)
    }
    ipv4.insert("255.255.255.255")
    var interfacesPointer: UnsafeMutablePointer<ifaddrs>?
    guard getifaddrs(&interfacesPointer) == 0, let first = interfacesPointer else {
      return (ipv4.sorted(), [])
    }
    defer { freeifaddrs(interfacesPointer) }
    var cursor: UnsafeMutablePointer<ifaddrs>? = first
    while let item = cursor {
      cursor = item.pointee.ifa_next
      let flags = item.pointee.ifa_flags
      guard (flags & UInt32(IFF_UP)) != 0, (flags & UInt32(IFF_LOOPBACK)) == 0,
        let address = item.pointee.ifa_addr
      else { continue }
      let name = String(cString: item.pointee.ifa_name)
      let nameIndex = name.withCString { if_nametoindex($0) }
      if nameIndex > 0 { ipv6Indexes.insert(nameIndex) }
      guard address.pointee.sa_family == sa_family_t(AF_INET) else { continue }
      let sin = unsafeBitCast(address, to: UnsafePointer<sockaddr_in>.self)
      var hostAddress = sin.pointee.sin_addr
      var hostBuffer = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
      guard inet_ntop(AF_INET, &hostAddress, &hostBuffer, socklen_t(INET_ADDRSTRLEN)) != nil,
        let hostOctets = parseIPv4(String(cString: hostBuffer)), isPrivateIPv4(hostOctets)
      else { continue }
      var maskOctets: [UInt8] = [255, 255, 255, 255]
      if let maskPointer = item.pointee.ifa_netmask {
        let maskSin = unsafeBitCast(maskPointer, to: UnsafePointer<sockaddr_in>.self)
        var maskAddress = maskSin.pointee.sin_addr
        var maskBuffer = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
        if inet_ntop(AF_INET, &maskAddress, &maskBuffer, socklen_t(INET_ADDRSTRLEN)) != nil,
          let parsedMask = parseIPv4(String(cString: maskBuffer)) {
          maskOctets = parsedMask
        }
      }
      let broadcastOctets = (0..<4).map { hostOctets[$0] | (255 ^ maskOctets[$0]) }
      let broadcast = formatIPv4(broadcastOctets)
      if isPrivateIPv4(broadcastOctets) || broadcast == "255.255.255.255" {
        ipv4.insert(broadcast)
      }
    }
    return (ipv4.sorted(), ipv6Indexes.sorted())
  }

  private static func sendIPv4(packet: [UInt8], destinations: [String]) -> Bool {
    var anySent = false
    let socketFD = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP)
    guard socketFD >= 0 else { return false }
    defer { Darwin.close(socketFD) }
    var enabled: Int32 = 1
    guard setsockopt(
      socketFD, SOL_SOCKET, SO_BROADCAST, &enabled,
      socklen_t(MemoryLayout.size(ofValue: enabled))
    ) == 0 else { return false }
    for destination in destinations {
      var address = in_addr()
      guard inet_pton(AF_INET, destination, &address) == 1 else { continue }
      for port in ports {
        var target = sockaddr_in()
        target.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        target.sin_family = sa_family_t(AF_INET)
        target.sin_port = port.bigEndian
        target.sin_addr = address
        let sent = packet.withUnsafeBytes { payload in
          withUnsafePointer(to: &target) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
              sendto(
                socketFD, payload.baseAddress, payload.count, 0, $0,
                socklen_t(MemoryLayout<sockaddr_in>.size))
            }
          }
        }
        if sent == packet.count { anySent = true }
      }
    }
    return anySent
  }

  private static func sendIPv6(packet: [UInt8], interfaces: [UInt32]) -> Bool {
    guard !interfaces.isEmpty else { return false }
    var multicast = in6_addr()
    guard inet_pton(AF_INET6, "ff02::1", &multicast) == 1 else { return false }
    var anySent = false
    for interfaceIndex in interfaces {
      let socketFD = socket(AF_INET6, SOCK_DGRAM, IPPROTO_UDP)
      guard socketFD >= 0 else { continue }
      defer { Darwin.close(socketFD) }
      var hops: Int32 = 1
      setsockopt(
        socketFD, IPPROTO_IPV6, IPV6_MULTICAST_HOPS, &hops,
        socklen_t(MemoryLayout.size(ofValue: hops)))
      var scope = interfaceIndex
      setsockopt(
        socketFD, IPPROTO_IPV6, IPV6_MULTICAST_IF, &scope,
        socklen_t(MemoryLayout.size(ofValue: scope)))
      for port in ports {
        var target = sockaddr_in6()
        target.sin6_len = UInt8(MemoryLayout<sockaddr_in6>.size)
        target.sin6_family = sa_family_t(AF_INET6)
        target.sin6_port = port.bigEndian
        target.sin6_addr = multicast
        target.sin6_scope_id = interfaceIndex
        let sent = packet.withUnsafeBytes { payload in
          withUnsafePointer(to: &target) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
              sendto(
                socketFD, payload.baseAddress, payload.count, 0, $0,
                socklen_t(MemoryLayout<sockaddr_in6>.size))
            }
          }
        }
        if sent == packet.count { anySent = true }
      }
    }
    return anySent
  }

  private static func sendWake(mac: String, destinations: [String]) throws {
    guard destinations.count > 0, destinations.count <= 32,
      destinations.allSatisfy({ isAllowedDestination($0) }), let bytes = validMac(mac)
    else { throw fail() }
    let packet = [UInt8](repeating: 255, count: 6) + Array(repeating: bytes, count: 16).flatMap { $0 }
    let planned = localDestinations(explicit: destinations)
    let sentIPv4 = sendIPv4(packet: packet, destinations: planned.ipv4)
    let sentIPv6 = sendIPv6(packet: packet, interfaces: planned.ipv6Indexes)
    guard sentIPv4 || sentIPv6 else { throw fail() }
  }
}
