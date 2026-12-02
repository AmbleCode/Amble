import Foundation
import Network
import Security

/// Loopback-only mutual TLS. Every accepted socket maps to the already authorized fixed host target.
final class PreviewGateway {
  typealias Event = (String, String, Data?) -> Void
  private let queue = DispatchQueue(label: "net.lyrestudio.preview.gateway")
  private let listener: NWListener
  private let event: Event
  private var streams: [String: Stream] = [:]
  private var closed = false
  private var suspended = false
  private var ready: ((Result<URL, Error>) -> Void)?

  private final class Stream {
    let id = UUID().uuidString
    let connection: NWConnection
    var flow = PreviewFlowControl()
    var opened = false
    var reading = false
    var writes: [UUID: (Result<Void, Error>) -> Void] = [:]
    init(_ connection: NWConnection) { self.connection = connection }
  }

  init(server: PreviewIdentity, client: PreviewIdentity, event: @escaping Event) throws {
    self.event = event
    let tls = NWProtocolTLS.Options()
    guard let identity = sec_identity_create(server.identity) else { throw PreviewFailure("PREVIEW_TLS_REJECTED") }
    sec_protocol_options_set_local_identity(tls.securityProtocolOptions, identity)
    sec_protocol_options_set_min_tls_protocol_version(tls.securityProtocolOptions, .TLSv12)
    sec_protocol_options_set_peer_authentication_required(tls.securityProtocolOptions, true)
    let clientCertificate = client.certificate
    sec_protocol_options_set_verify_block(tls.securityProtocolOptions, { _, trust, complete in
      let nativeTrust = sec_trust_copy_ref(trust).takeRetainedValue()
      complete(PreviewTrust.accepts(nativeTrust, certificate: clientCertificate, server: false))
    }, queue)
    let parameters = NWParameters(tls: tls, tcp: NWProtocolTCP.Options())
    parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
    listener = try NWListener(using: parameters)
  }

  func start(_ completion: @escaping (Result<URL, Error>) -> Void) {
    queue.async {
      self.ready = completion
      self.listener.stateUpdateHandler = { [weak self] state in
        guard let self else { return }
        switch state {
        case .ready:
          if let port = self.listener.port,
            let url = URL(string: "https://127.0.0.1:\(port.rawValue)/") {
            self.finishReady(.success(url))
          } else { self.stop() }
        case .failed: self.stop()
        default: break
        }
      }
      self.listener.newConnectionHandler = { [weak self] in self?.accept($0) }
      self.listener.start(queue: self.queue)
      self.queue.asyncAfter(deadline: .now() + 10) { [weak self] in
        if self?.ready != nil { self?.stop() }
      }
    }
  }

  private func finishReady(_ result: Result<URL, Error>) {
    let callback = ready; ready = nil; callback?(result)
  }

  private func accept(_ connection: NWConnection) {
    guard !closed, !suspended, streams.count < 8 else { connection.cancel(); return }
    let stream = Stream(connection)
    streams[stream.id] = stream
    connection.stateUpdateHandler = { [weak self, weak stream] state in
      guard let self, let stream, self.streams[stream.id] === stream else { return }
      switch state {
      case .ready:
        stream.opened = true
        self.event("open", stream.id, nil)
      case .failed, .cancelled: self.close(stream)
      default: break
      }
    }
    connection.start(queue: queue)
    queue.asyncAfter(deadline: .now() + 10) { [weak self, weak stream] in
      if let stream, !stream.opened { self?.close(stream) }
    }
  }

  func startStream(_ id: String) {
    queue.async {
      guard let stream = self.streams[id], stream.opened, !self.suspended else { return }
      do { try stream.flow.start(); self.read(stream) } catch { self.close(stream) }
    }
  }

  func credit(_ id: String, _ count: Int) {
    queue.async {
      guard let stream = self.streams[id] else { return }
      do { try stream.flow.credit(count); self.read(stream) } catch { self.close(stream) }
    }
  }

  private func read(_ stream: Stream) {
    guard streams[stream.id] === stream, !closed, !suspended, !stream.reading,
      stream.flow.allowance > 0 else { return }
    stream.reading = true
    stream.connection.receive(minimumIncompleteLength: 1, maximumLength: stream.flow.allowance) { [weak self, weak stream] data, _, complete, error in
      guard let self, let stream, self.streams[stream.id] === stream else { return }
      stream.reading = false
      if let data, !data.isEmpty {
        do { try stream.flow.received(data.count); self.event("data", stream.id, data) }
        catch { self.close(stream); return }
      }
      if complete || error != nil { self.close(stream) } else { self.read(stream) }
    }
  }

  func write(_ id: String, _ encoded: String, completion: @escaping (Result<Void, Error>) -> Void) {
    queue.async {
      guard !self.closed, !self.suspended, let stream = self.streams[id],
        encoded.utf8.count <= 87384, let data = Data(base64Encoded: encoded) else {
        completion(.failure(PreviewFailure("PREVIEW_FRAME_DENIED"))); return
      }
      do { try stream.flow.enqueue(data.count) }
      catch { completion(.failure(error)); self.close(stream); return }
      let request = UUID()
      stream.writes[request] = completion
      stream.connection.send(content: data, completion: .contentProcessed { [weak self, weak stream] error in
        guard let self, let stream, self.streams[id] === stream,
          let callback = stream.writes.removeValue(forKey: request) else { return }
        stream.flow.written(data.count)
        callback(error == nil ? .success(()) : .failure(PreviewFailure("PREVIEW_DISCONNECTED")))
        if error != nil { self.close(stream) }
      })
      self.queue.asyncAfter(deadline: .now() + 10) { [weak self, weak stream] in
        if let stream, stream.writes[request] != nil { self?.close(stream) }
      }
    }
  }

  func closeStream(_ id: String) { queue.async { if let stream = self.streams[id] { self.close(stream) } } }
  private func close(_ stream: Stream) {
    guard streams.removeValue(forKey: stream.id) != nil else { return }
    stream.connection.stateUpdateHandler = nil
    stream.connection.cancel()
    let callbacks = stream.writes.values; stream.writes.removeAll()
    for callback in callbacks { callback(.failure(PreviewFailure("PREVIEW_DISCONNECTED"))) }
    if stream.opened { event("closed", stream.id, nil) }
  }
  func suspend() { queue.async { self.suspended = true; for stream in Array(self.streams.values) { self.close(stream) } } }
  func resume() { queue.async { if !self.closed { self.suspended = false } } }
  func close() { queue.async { self.stop() } }
  private func stop() {
    guard !closed else { return }
    closed = true
    listener.newConnectionHandler = nil
    listener.stateUpdateHandler = nil
    listener.cancel()
    for stream in Array(streams.values) { close(stream) }
    finishReady(.failure(PreviewFailure("PREVIEW_CONNECTION_TIMEOUT")))
  }
}
