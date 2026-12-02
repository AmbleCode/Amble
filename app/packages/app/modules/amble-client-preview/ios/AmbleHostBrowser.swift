import Foundation
import Darwin
import ExpoModulesCore

final class AmbleHostBrowser: NSObject, NetServiceBrowserDelegate, NetServiceDelegate {
  private let browser = NetServiceBrowser()
  private var services: [NetService] = []
  private var hosts: [String: [String: Any]] = [:]
  private var promise: Promise?
  private var deadline: DispatchWorkItem?
  /** Streams each resolved host so the client does not wait for the deadline. */
  var onUpdate: (([[String: Any]]) -> Void)?

  func start(_ promise: Promise) {
    stop()
    self.promise = promise
    browser.delegate = self
    browser.searchForServices(ofType: "_originai._tcp.", inDomain: "local.")
    let deadline = DispatchWorkItem { [weak self] in self?.stop() }
    self.deadline = deadline
    DispatchQueue.main.asyncAfter(deadline: .now() + 6, execute: deadline)
  }

  func stop(_ failed: Bool = false) {
    deadline?.cancel()
    deadline = nil
    browser.stop()
    browser.delegate = nil
    for service in services {
      service.stop()
      service.delegate = nil
    }
    services.removeAll()
    let pending = promise
    promise = nil
    if failed {
      pending?.reject(
        "NET_DISCOVERY_BLOCKED",
        "Nearby computer search is unavailable. Check local network permission."
      )
    } else {
      pending?.resolve(Array(hosts.values))
    }
    hosts.removeAll()
  }

  func netServiceBrowser(_ browser: NetServiceBrowser, didNotSearch errorDict: [String: NSNumber]) {
    stop(true)
  }

  func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
    guard promise != nil, services.count < 32 else { return }
    services.append(service)
    service.delegate = self
    service.resolve(withTimeout: 4)
  }

  func netServiceBrowser(_ browser: NetServiceBrowser, didRemove service: NetService, moreComing: Bool) {
    if hosts.removeValue(forKey: service.name) != nil {
      onUpdate?(Array(hosts.values))
    }
  }

  func netServiceDidResolveAddress(_ sender: NetService) {
    guard promise != nil, (1...65535).contains(sender.port) else { return }
    let txt = NetService.dictionary(fromTXTRecord: sender.txtRecordData() ?? Data())
    let transport = txt["transport"].flatMap { String(data: $0, encoding: .utf8) } ?? ""
    guard transport == "http" || transport == "https" else { return }
    for data in sender.addresses ?? [] {
      var address = [CChar](repeating: 0, count: Int(NI_MAXHOST))
      let found = data.withUnsafeBytes { raw -> Bool in
        guard let base = raw.baseAddress, data.count >= MemoryLayout<sockaddr>.size else { return false }
        let pointer = base.assumingMemoryBound(to: sockaddr.self)
        guard pointer.pointee.sa_family == sa_family_t(AF_INET) else { return false }
        return getnameinfo(
          pointer,
          socklen_t(data.count),
          &address,
          socklen_t(address.count),
          nil,
          0,
          NI_NUMERICHOST
        ) == 0
      }
      if found {
        hosts[sender.name] = [
          "name": txt["name"].flatMap { String(data: $0, encoding: .utf8) } ?? sender.name,
          "address": String(cString: address),
          "port": sender.port,
          "transport": transport,
          "platform": txt["platform"].flatMap { String(data: $0, encoding: .utf8) } ?? "",
        ]
        break
      }
    }
    if hosts[sender.name] != nil {
      onUpdate?(Array(hosts.values))
    }
  }
}
