import Foundation
import Network

func require(_ condition: @autoclosure () -> Bool, _ label: String) {
  if !condition() { fatalError("FAILED: \(label)") }
}
func wait(_ semaphore: DispatchSemaphore) {
  require(semaphore.wait(timeout: .now() + 10) == .success, "callback timed out")
}
let lock = NSLock()
var requests: [String] = []
var streams: [String] = []
var closures = Set<String>()
var gateway: FileMediaGateway!
gateway = try FileMediaGateway(id: "authorized-owner") { event in
  require(event["id"] as? String == "authorized-owner", "source ownership")
  guard let stream = event["streamId"] as? String else { fatalError("missing stream") }
  if event["closed"] as? Bool == true {
    lock.lock(); closures.insert(stream); lock.unlock()
    return
  }
  guard let encoded = event["request"] as? String, let bytes = Data(base64Encoded: encoded),
    let request = String(data: bytes, encoding: .utf8) else { fatalError("missing bounded request") }
  require(bytes.count <= 16384, "header bounds")
  lock.lock(); requests.append(request); streams.append(stream); lock.unlock()
}
let opened = DispatchSemaphore(value: 0)
var url: URL!
gateway.start { result in
  guard case .success(let value) = result, let parsed = URL(string: value) else { fatalError("open failed") }
  url = parsed; opened.signal()
}
wait(opened)
require(url.host == "localhost", "ATS-compatible local origin")
require(url.path.count > 64 && url.query == nil, "opaque source path")

// Connect to the IPv4 endpoint directly. Only localhost is exposed to the WebView.
func connect() -> NWConnection {
  let socket = NWConnection(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: UInt16(url.port!))!, using: .tcp)
  let ready = DispatchSemaphore(value: 0)
  socket.stateUpdateHandler = { state in
    if case .ready = state { ready.signal() }
    if case .failed = state { fatalError("connection failed") }
  }
  socket.start(queue: DispatchQueue(label: "file-media-test-client"))
  wait(ready)
  return socket
}
func send(_ connection: NWConnection, _ text: String) {
  let completed = DispatchSemaphore(value: 0)
  connection.send(content: Data(text.utf8), completion: .contentProcessed { error in
    require(error == nil, "request write"); completed.signal()
  })
  wait(completed)
}
func nextRequest(_ count: Int) -> String {
  let end = Date().addingTimeInterval(10)
  while Date() < end {
    lock.lock(); let value = streams.count >= count ? streams[count - 1] : nil; lock.unlock()
    if let value { return value }
    Thread.sleep(forTimeInterval: 0.01)
  }
  fatalError("request was not forwarded")
}
func write(_ stream: String, _ data: Data, succeeds: Bool = true) {
  let completed = DispatchSemaphore(value: 0)
  gateway.write(stream, data.base64EncodedString()) { result in
    if case .success = result { require(succeeds, "forged/oversized write admitted") }
    else { require(!succeeds, "valid response rejected") }
    completed.signal()
  }
  wait(completed)
}
func response(_ connection: NWConnection) -> Data {
  let completed = DispatchSemaphore(value: 0)
  var result = Data()
  func receive() {
    connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { bytes, _, complete, error in
      if let bytes { result.append(bytes) }
      if complete || error != nil { completed.signal() }
      else { receive() }
    }
  }
  receive(); wait(completed)
  return result
}
for (index, range) in ["0-1", "999900-", "100-199"].enumerated() {
  let socket = connect()
  send(socket, "GET \(url.path) HTTP/1.1\r\nHost: localhost:\(url.port!)\r\nRange: bytes=\(range)\r\n\r\n")
  let stream = nextRequest(index + 1)
  lock.lock(); let raw = requests[index]; lock.unlock()
  require(raw.contains("Range: bytes=\(range)\r\n"), "Safari range preserved")
  write("wrong-stream", Data([1]), succeeds: false)
  write(stream, Data(repeating: 1, count: 65537), succeeds: false)
  let body = Data("ab".utf8)
  let reply = Data("HTTP/1.1 206 Partial Content\r\nContent-Length: 2\r\nConnection: close\r\n\r\n".utf8) + body
  write(stream, reply)
  gateway.closeStream(stream)
  require(response(socket) == reply, "response bytes flushed before stream retirement")
  write(stream, body, succeeds: false)
  socket.cancel()
}
print("PASS real Swift sockets: probe/tail/backward headers, ownership, write bounds and EOF")
let outstanding = connect()
send(outstanding, "GET \(url.path) HTTP/1.1\r\nHost: localhost:\(url.port!)\r\n\r\n")
_ = nextRequest(4)
gateway.close()
require(response(outstanding).isEmpty, "closing source releases paused socket")
outstanding.cancel()
let denied = DispatchSemaphore(value: 0)
let afterClose = NWConnection(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: UInt16(url.port!))!, using: .tcp)
afterClose.stateUpdateHandler = { state in
  if case .ready = state { fatalError("listener retained after close") }
  if case .failed = state { denied.signal() }
  if case .waiting = state { denied.signal() }
}
afterClose.start(queue: DispatchQueue(label: "file-media-test-closed"))
wait(denied); afterClose.cancel()
print("PASS source disposal releases socket and listener")
