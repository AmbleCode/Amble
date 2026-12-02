import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

test("Android's real loopback gateway forwards bounded requests, frames responses and closes sockets", () => {
  const directory = mkdtempSync(join(tmpdir(), "amble-file-media-java-"));
  const binary = (name: string) =>
    process.env.JAVA_HOME
      ? join(process.env.JAVA_HOME, "bin", name + (process.platform === "win32" ? ".exe" : ""))
      : name;
  try {
    const harness = join(directory, "FileMediaGatewayTest.java");
    writeFileSync(
      harness,
      `package org.amble.preview;
import java.net.*; import java.nio.charset.StandardCharsets; import java.util.*; import java.util.concurrent.*;
public class FileMediaGatewayTest {
  public static void main(String[] args) throws Exception {
    BlockingQueue<Map<String,Object>> events = new LinkedBlockingQueue<>();
    FileMediaGateway gateway = new FileMediaGateway("owner", events::offer);
    URI uri = new URI(gateway.uri());
    if (!uri.getHost().equals("127.0.0.1")) throw new AssertionError("non-local bind");
    try (Socket socket = new Socket(uri.getHost(), uri.getPort())) {
      socket.setSoTimeout(3000);
      socket.getOutputStream().write(("GET " + uri.getPath() + " HTTP/1.1\\r\\nHost: " + uri.getAuthority() + "\\r\\nRange: bytes=10-12\\r\\n\\r\\n").getBytes(StandardCharsets.UTF_8));
      Map<String,Object> event = events.poll(3, TimeUnit.SECONDS);
      if (event == null || !event.get("id").equals("owner")) throw new AssertionError("no request");
      String stream = (String)event.get("streamId");
      String request = new String(Base64.getDecoder().decode((String)event.get("request")), StandardCharsets.UTF_8);
      if (!request.contains("Range: bytes=10-12")) throw new AssertionError("lost range");
      gateway.write(stream, Base64.getEncoder().encodeToString("HTTP/1.1 206 Partial Content\\r\\nContent-Length: 3\\r\\nConnection: close\\r\\n\\r\\nabc".getBytes(StandardCharsets.UTF_8)));
      gateway.closeStream(stream);
      String response = new String(socket.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
      if (!response.endsWith("abc")) throw new AssertionError("lost response");
      try { gateway.write(stream, "YQ=="); throw new AssertionError("closed stream wrote"); } catch(java.io.IOException expected) {}
    } finally { gateway.close(); }
    for (int attempt = 0; attempt < 20; attempt++) {
      try { new Socket(uri.getHost(), uri.getPort()).close(); throw new AssertionError("listener retained"); } catch(java.io.IOException expected) {}
    }
    CountDownLatch requested = new CountDownLatch(2);
    FileMediaGateway retiring = new FileMediaGateway("retiring", event -> {
      if (Boolean.TRUE.equals(event.get("closed"))) throw new IllegalStateException("destroyed JS context");
      requested.countDown();
    });
    URI retiringUri = new URI(retiring.uri());
    try (Socket first = new Socket(retiringUri.getHost(), retiringUri.getPort());
         Socket second = new Socket(retiringUri.getHost(), retiringUri.getPort())) {
      for (Socket socket : new Socket[] {first, second}) {
        socket.setSoTimeout(3000);
        socket.getOutputStream().write(("GET " + retiringUri.getPath() + " HTTP/1.1\\r\\nHost: " + retiringUri.getAuthority() + "\\r\\n\\r\\n").getBytes(StandardCharsets.UTF_8));
      }
      if (!requested.await(3, TimeUnit.SECONDS)) throw new AssertionError("requests did not start");
      retiring.close();
      if (first.getInputStream().read() != -1 || second.getInputStream().read() != -1) throw new AssertionError("context loss retained sockets");
    } finally { retiring.close(); }
    System.out.print("PASS");
  }
}`,
    );
    execFileSync(
      binary("javac"),
      [
        "-d",
        directory,
        fileURLToPath(
          new URL(
            "../../../../modules/amble-client-preview/android/src/main/java/org/amble/preview/FileMediaGateway.java",
            import.meta.url,
          ),
        ),
        harness,
      ],
      { timeout: 30_000 },
    );
    expect(
      execFileSync(binary("java"), ["-cp", directory, "org.amble.preview.FileMediaGatewayTest"], {
        timeout: 10_000,
        encoding: "utf8",
      }),
    ).toBe("PASS");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 45_000);
