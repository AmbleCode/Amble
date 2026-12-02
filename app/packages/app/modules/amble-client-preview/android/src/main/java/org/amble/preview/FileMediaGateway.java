package org.amble.preview;

import java.io.*;
import java.net.*;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;

/** Loopback only. No filesystem, remote addresses, pairing credentials or preview authority. */
public final class FileMediaGateway implements AutoCloseable {
  public interface Events { void emit(Map<String,Object> event); }
  private final String id;
  private final Events events;
  private final ServerSocket server;
  private final String path;
  private final Map<String,Socket> sockets = new ConcurrentHashMap<>();
  private final ExecutorService requests = Executors.newFixedThreadPool(4);
  private final Thread listener;
  private volatile boolean closed;

  public FileMediaGateway(String id, Events events) throws IOException {
    this.id = id; this.events = events;
    byte[] random = new byte[24]; new SecureRandom().nextBytes(random);
    StringBuilder key = new StringBuilder(); for (byte b : random) key.append(String.format("%02x", b & 255));
    path = "/" + key;
    server = new ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"));
    listener = new Thread(() -> {
      while (!closed) try {
        Socket socket = server.accept();
        synchronized (this) {
          if (closed || sockets.size() >= 4) { socket.close(); continue; }
          String stream = UUID.randomUUID().toString(); sockets.put(stream, socket);
          requests.execute(() -> read(stream, socket));
        }
      } catch (IOException | RejectedExecutionException error) { if (!closed) close(); }
    }, "amble-file-media-listener"); listener.setDaemon(true); listener.start();
  }
  public String uri() { return "http://127.0.0.1:" + server.getLocalPort() + path; }
  private void emit(String stream, String request) {
    Map<String,Object> event = new HashMap<>(); event.put("id", id); event.put("streamId", stream);
    if (request == null) event.put("closed", true); else event.put("request", request);
    // A destroyed JS context must not interrupt socket or executor disposal.
    try { events.emit(event); } catch (RuntimeException ignored) { }
  }
  private void read(String stream, Socket socket) {
    try {
      socket.setSoTimeout(10000);
      ByteArrayOutputStream header = new ByteArrayOutputStream(); int state = 0;
      while (header.size() < 16384) {
        int b = socket.getInputStream().read(); if (b < 0) throw new EOFException(); header.write(b);
        int expected = state == 0 || state == 2 ? 13 : 10;
        state = b == expected ? state + 1 : b == 13 ? 1 : 0;
        if (state == 4) { emit(stream, Base64.getEncoder().encodeToString(header.toByteArray()));
          // Source disposal closes paused sockets; response completion also closes this stream.
          socket.setSoTimeout(0); socket.getInputStream().read(); break; }
      }
    } catch (Exception ignored) { }
    finally { closeStream(stream); }
  }
  public void write(String stream, String encoded) throws IOException {
    if (encoded.length() > 87384) throw new IOException("DOWNLOAD_DENIED");
    byte[] bytes = Base64.getDecoder().decode(encoded);
    Socket socket = sockets.get(stream);
    if (closed || socket == null || bytes.length == 0 || bytes.length > 65536) throw new IOException("DOWNLOAD_DENIED");
    synchronized (socket) { socket.getOutputStream().write(bytes); socket.getOutputStream().flush(); }
  }
  public void closeStream(String stream) {
    Socket socket = sockets.remove(stream); if (socket == null) return;
    try { socket.close(); } catch (IOException ignored) { } emit(stream, null);
  }
  public void close() {
    List<String> retired = new ArrayList<>();
    synchronized (this) {
      if (!closed) {
        closed = true;
        try { server.close(); } catch (IOException ignored) { }
        for (String stream : sockets.keySet()) {
          Socket socket = sockets.remove(stream);
          if (socket == null) continue;
          try { socket.close(); } catch (IOException ignored) { }
          retired.add(stream);
        }
        requests.shutdownNow();
      }
    }
    // Event handlers can reenter disposal; never call them under admission's lock.
    for (String stream : retired) emit(stream, null);
    // Linux may retain the listening fd until the blocked accept has unwound.
    // Do not return a disposed gateway while its listener can still accept.
    // Join outside the admission monitor, and never join the listener itself.
    if (Thread.currentThread() != listener) {
      boolean interrupted = false;
      for (;;) {
        try { listener.join(); break; }
        catch (InterruptedException ignored) { interrupted = true; }
      }
      if (interrupted) Thread.currentThread().interrupt();
    }
  }
}
