import Foundation
import Network

/// Loopback only; JS supplies a fixed authorized source and bounded response frames.
final class FileMediaGateway {
  private let id: String
  private let event: ([String: Any]) -> Void
  private let queue = DispatchQueue(label: "net.lyrestudio.file-media")
  private let listener: NWListener
  private let path = "/" + UUID().uuidString.lowercased() + UUID().uuidString.lowercased()
  private var connections: [String: NWConnection] = [:]
  private var requested = Set<String>()
  private var closed = false
  private var ready: ((Result<String, Error>) -> Void)?
  init(id: String, event: @escaping ([String: Any]) -> Void) throws {
    self.id = id; self.event = event
    let parameters = NWParameters.tcp
    parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
    listener = try NWListener(using: parameters)
  }
  func start(_ completion: @escaping (Result<String, Error>) -> Void) {
    queue.async {
      self.ready = completion
      self.listener.stateUpdateHandler = { [weak self] state in
        guard let self else { return }
        if case .ready = state, let port = self.listener.port {
          let callback = self.ready; self.ready = nil
          callback?(.success("http://localhost:\(port.rawValue)\(self.path)"))
        } else if case .failed = state { self.stop() }
      }
      self.listener.newConnectionHandler = { [weak self] connection in self?.accept(connection) }
      self.listener.start(queue: self.queue)
      self.queue.asyncAfter(deadline: .now() + 10) { if self.ready != nil { self.stop() } }
    }
  }
  private func accept(_ connection: NWConnection) {
    guard !closed, connections.count < 4 else { connection.cancel(); return }
    let stream = UUID().uuidString
    connections[stream] = connection
    connection.stateUpdateHandler = { [weak self] state in
      if case .failed = state { self?.remove(stream) }
      else if case .cancelled = state { self?.remove(stream) }
    }
    connection.start(queue: queue)
    read(stream, Data())
    queue.asyncAfter(deadline: .now() + 10) { [weak self] in
      if self?.requested.contains(stream) == false { self?.remove(stream) }
    }
  }
  private func read(_ stream: String, _ header: Data) {
    guard let connection = connections[stream] else { return }
    connection.receive(minimumIncompleteLength: 1, maximumLength: 16384 - header.count) { [weak self] bytes, _, complete, error in
      guard let self, self.connections[stream] === connection else { return }
      var data = header; if let bytes { data.append(bytes) }
      if let end = data.range(of: Data("\r\n\r\n".utf8)) {
        guard end.upperBound == data.count else { self.remove(stream); return }
        self.requested.insert(stream)
        self.event(["id": self.id, "streamId": stream, "request": data.base64EncodedString()])
        connection.receive(minimumIncompleteLength: 1, maximumLength: 1) { [weak self] _, _, _, _ in self?.remove(stream) }
      } else if complete || error != nil || data.count >= 16384 { self.remove(stream) }
      else { self.read(stream, data) }
    }
  }
  func write(_ stream: String, _ encoded: String, completion: @escaping (Result<Void, Error>) -> Void) {
    queue.async {
      guard !self.closed, let connection = self.connections[stream], encoded.utf8.count <= 87384,
        let data = Data(base64Encoded: encoded), !data.isEmpty, data.count <= 65536 else {
        completion(.failure(PreviewFailure("DOWNLOAD_DENIED"))); return
      }
      connection.send(content: data, completion: .contentProcessed { error in
        completion(error == nil ? .success(()) : .failure(PreviewFailure("DOWNLOAD_FAILED")))
      })
    }
  }
  func closeStream(_ stream: String) { queue.async { self.remove(stream) } }
  private func remove(_ stream: String) {
    guard let connection = connections.removeValue(forKey: stream) else { return }
    requested.remove(stream)
    connection.stateUpdateHandler = nil; connection.cancel()
    event(["id": id, "streamId": stream, "closed": true])
  }
  func close() { queue.async { self.stop() } }
  private func stop() {
    guard !closed else { return }; closed = true
    listener.newConnectionHandler = nil; listener.stateUpdateHandler = nil; listener.cancel()
    for stream in Array(connections.keys) { remove(stream) }
    let callback = ready; ready = nil; callback?(.failure(PreviewFailure("DOWNLOAD_FAILED")))
  }
}
