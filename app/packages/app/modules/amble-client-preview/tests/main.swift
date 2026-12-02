import Foundation
import Security
import Network

setbuf(stdout, nil)

func require(_ condition: @autoclosure () -> Bool, _ label: String) {
  if !condition() { fatalError("FAILED: \(label)") }
}
func wait(_ semaphore: DispatchSemaphore, _ seconds: Double) -> DispatchTimeoutResult {
  let end = Date().addingTimeInterval(seconds)
  while Date() < end {
    if semaphore.wait(timeout: .now()) == .success { return .success }
    RunLoop.current.run(until: Date().addingTimeInterval(0.01))
  }
  return .timedOut
}
func denies(_ label: String, _ action: () throws -> Void) {
  do { try action(); fatalError("FAILED denial: \(label)") } catch {}
}
var flow = PreviewFlowControl()
denies("write before start") { try flow.enqueue(1) }
try flow.start()
denies("duplicate start") { try flow.start() }
for _ in 0..<4 { try flow.received(65536) }
require(flow.allowance == 0, "read window full")
denies("oversized read") { try flow.received(1) }
denies("forged credit") { try flow.credit(262145) }
denies("zero credit") { try flow.credit(0) }
try flow.credit(3)
require(flow.allowance == 3, "partial credit")
try flow.credit(262141)
require(flow.outstanding == 0 && flow.allowance == 65536, "full credit recovery")
for _ in 0..<64 { try flow.received(1) }
require(flow.allowance == 0, "frame count bound")
try flow.credit(1)
require(flow.allowance > 0, "frame slot recovery")
for _ in 0..<4 { try flow.enqueue(65536) }
denies("write window full") { try flow.enqueue(1) }
flow.written(65536)
try flow.enqueue(1)
denies("oversized write frame") { try flow.enqueue(65537) }
print("PASS credit window, frames, replayed/forged credit and write bounds")

func makeCertificate(server: Bool, now: Date = Date()) throws -> SecCertificate {
  var error: Unmanaged<CFError>?
  let key = SecKeyCreateRandomKey([kSecAttrKeyType: kSecAttrKeyTypeRSA, kSecAttrKeySizeInBits: 2048] as CFDictionary, &error)!
  let bytes = try PreviewIdentity.certificateData(key: key, name: "Amble test", server: server, now: now)
  return SecCertificateCreateWithData(nil, bytes as CFData)!
}
func trust(_ certificate: SecCertificate) -> SecTrust {
  var result: SecTrust?
  require(SecTrustCreateWithCertificates(certificate, SecPolicyCreateBasicX509(), &result) == errSecSuccess, "create trust")
  return result!
}
let serverCertificate = try makeCertificate(server: true)
let clientCertificate = try makeCertificate(server: false)
require(PreviewTrust.accepts(trust(serverCertificate), certificate: serverCertificate, server: true), "valid loopback server")
require(PreviewTrust.accepts(trust(clientCertificate), certificate: clientCertificate, server: false), "valid client")
require(!PreviewTrust.accepts(trust(serverCertificate), certificate: clientCertificate, server: true), "wrong identity pin")
require(!PreviewTrust.accepts(trust(clientCertificate), certificate: clientCertificate, server: true), "client cannot be server")
require(!PreviewTrust.accepts(trust(serverCertificate), certificate: serverCertificate, server: false), "server cannot be client")
let expired = try makeCertificate(server: true, now: Date().addingTimeInterval(-172800))
require(!PreviewTrust.accepts(trust(expired), certificate: expired, server: true), "expired certificate")
print("PASS certificate pin, signature, role, loopback SAN and expiry")

// Native integration runs only when explicitly requested; identities remain in memory.
if CommandLine.arguments.contains("--gateway") {
  let server = try PreviewIdentity(server: true)
  let client = try PreviewIdentity(server: false)
  require(PreviewTrust.accepts(trust(server.certificate), certificate: server.certificate, server: true), "generated server identity trust")
  require(PreviewTrust.accepts(trust(client.certificate), certificate: client.certificate, server: false), "generated client identity trust")
  let opened = DispatchSemaphore(value: 0)
  let served = DispatchSemaphore(value: 0)
  let body = Data("HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\nAmble".utf8)
  var gateway: PreviewGateway!
  gateway = try PreviewGateway(server: server, client: client) { type, id, data in
    if type == "open" { opened.signal(); gateway.startStream(id) }
    if type == "data", let data {
      require(String(data: data, encoding: .utf8)?.hasPrefix("GET /") == true, "request crossed authenticated gateway")
      gateway.credit(id, data.count)
      gateway.write(id, body.base64EncodedString()) { result in
        if case .success = result { served.signal() }
      }
    }
  }
  let started = DispatchSemaphore(value: 0)
  var url: URL!
  gateway.start { result in if case .success(let address) = result { url = address }; started.signal() }
  require(wait(started, 15) == .success && url != nil, "gateway started")
  require(url.host == "127.0.0.1", "loopback bind")
  let tls = NWProtocolTLS.Options()
  sec_protocol_options_set_local_identity(tls.securityProtocolOptions, sec_identity_create(client.identity)!)
  sec_protocol_options_set_verify_block(tls.securityProtocolOptions, { _, value, complete in
    let allowed = PreviewTrust.accepts(sec_trust_copy_ref(value).takeRetainedValue(), certificate: server.certificate, server: true)
    complete(allowed)
  }, .global())
  let connection = NWConnection(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: UInt16(url.port!))!, using: NWParameters(tls: tls))
  let received = DispatchSemaphore(value: 0)
  connection.stateUpdateHandler = { state in
    if case .failed(let error) = state { print("TLS client failed:", error) }
    if case .ready = state {
      connection.send(content: Data("GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n".utf8), completion: .contentProcessed { _ in })
      connection.receive(minimumIncompleteLength: body.count, maximumLength: 65536) { data, _, _, _ in
        require(data == body, "HTTP response through mutual TLS")
        received.signal()
      }
    }
  }
  connection.start(queue: .global())
  require(wait(opened, 15) == .success, "mutual TLS admitted")
  require(wait(received, 15) == .success, "page response received")
  require(wait(served, 5) == .success, "write acknowledged")
  connection.cancel()
  let unauthorized = NWConnection(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: UInt16(url.port!))!, using: .tcp)
  unauthorized.stateUpdateHandler = { state in if case .ready = state { unauthorized.send(content: Data("GET / HTTP/1.1\r\n\r\n".utf8), completion: .contentProcessed { _ in }) } }
  unauthorized.start(queue: .global())
  require(wait(opened, 2) == .timedOut, "plaintext socket denied")
  unauthorized.cancel()
  func deniedClient(_ identity: PreviewIdentity?, _ expectedServer: SecCertificate, _ label: String) {
    let options = NWProtocolTLS.Options()
    if let identity { sec_protocol_options_set_local_identity(options.securityProtocolOptions, sec_identity_create(identity.identity)!) }
    sec_protocol_options_set_verify_block(options.securityProtocolOptions, { _, trust, complete in
      complete(PreviewTrust.accepts(sec_trust_copy_ref(trust).takeRetainedValue(), certificate: expectedServer, server: true))
    }, .global())
    let probe = NWConnection(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: UInt16(url.port!))!, using: NWParameters(tls: options))
    probe.start(queue: .global())
    require(wait(opened, 2) == .timedOut, label)
    probe.cancel()
  }
  deniedClient(nil, server.certificate, "missing client identity denied")
  let stranger = try PreviewIdentity(server: false)
  deniedClient(stranger, server.certificate, "wrong client identity denied")
  deniedClient(client, serverCertificate, "wrong server pin denied")
  gateway.suspend()
  deniedClient(client, server.certificate, "suspended gateway denies even the authenticated viewer")
  gateway.resume()
  gateway.close()
  print("PASS loopback mutual TLS, HTTP bytes, plaintext/missing identity/wrong identity/wrong pin denials and suspension")
}
