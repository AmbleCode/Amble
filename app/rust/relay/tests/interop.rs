//! Live interop with the built TypeScript relay over 127.0.0.1.
//!
//! This test is the Rust peer; `interop/driver.mjs` is the TypeScript peer and
//! makes the assertions. Each case is one TCP connection carrying frames of
//! `[kind u8][length u32 BE][payload]`: WebSocket text, binary and close frames,
//! plus JSON control messages. The Rust channel echoes every application frame.
//!
//! Skipped when Node or `app/packages/relay/dist` is missing (build it with
//! `npm run build` in `app/packages/relay`).

use amble_relay::base64::base64_to_bytes;
use amble_relay::*;
use serde_json::{json, Value};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::tcp::{OwnedReadHalf, OwnedWriteHalf};
use tokio::net::{TcpListener, TcpStream};
use tokio::process::Command;
use tokio::sync::{mpsc, watch};

const TEXT: u8 = 0;
const BINARY: u8 = 1;
const CLOSE: u8 = 2;
const CONTROL: u8 = 3;

struct SocketTransport {
    handler: Mutex<Option<Arc<dyn TransportHandler>>>,
    out: mpsc::UnboundedSender<(u8, Vec<u8>)>,
    close_sent: AtomicBool,
}

impl SocketTransport {
    fn report(&self, event: Value) {
        let _ = self.out.send((CONTROL, event.to_string().into_bytes()));
    }

    fn handler(&self) -> Option<Arc<dyn TransportHandler>> {
        self.handler.lock().unwrap().clone()
    }
}

impl Transport for SocketTransport {
    fn send(&self, data: Frame) -> SendFuture {
        let _ = self.out.send(match data {
            Frame::Text(text) => (TEXT, text.into_bytes()),
            Frame::Binary(bytes) => (BINARY, bytes),
        });
        Box::pin(std::future::ready(Ok(())))
    }

    fn close(&self, code: u16, reason: &str) {
        if !self.close_sent.swap(true, Ordering::SeqCst) {
            let close = json!({"code": code, "reason": reason}).to_string();
            let _ = self.out.send((CLOSE, close.into_bytes()));
        }
    }

    fn set_handler(&self, handler: Arc<dyn TransportHandler>) {
        *self.handler.lock().unwrap() = Some(handler);
    }
}

async fn read_frame(socket: &mut OwnedReadHalf) -> Option<(u8, Vec<u8>)> {
    let kind = socket.read_u8().await.ok()?;
    let length = socket.read_u32().await.ok()?;
    let mut payload = vec![0; length as usize];
    socket.read_exact(&mut payload).await.ok()?;
    Some((kind, payload))
}

async fn write_frames(
    mut socket: OwnedWriteHalf,
    mut frames: mpsc::UnboundedReceiver<(u8, Vec<u8>)>,
) {
    while let Some((kind, payload)) = frames.recv().await {
        let mut frame = vec![kind];
        frame.extend_from_slice(&(payload.len() as u32).to_be_bytes());
        frame.extend_from_slice(&payload);
        if socket.write_all(&frame).await.is_err() {
            break;
        }
    }
}

type Channel = Arc<dyn SecureChannel>;

/// Application callbacks: report to the driver, and queue frames for the echo.
fn events(
    transport: &Arc<SocketTransport>,
    received: mpsc::UnboundedSender<Frame>,
) -> EncryptedChannelEvents {
    let (closed, errored) = (transport.clone(), transport.clone());
    EncryptedChannelEvents::new()
        .on_message(move |data| {
            let _ = received.send(data);
        })
        .on_close(move |code, reason| {
            closed.report(json!({"event": "closed", "code": code, "reason": reason}));
        })
        .on_error(move |error| {
            errored.report(json!({"event": "error", "message": error.message()}));
        })
}

fn report_refusal(transport: &SocketTransport, error: &SecureChannelError) {
    let (code, reason) = match error.rejected() {
        Some(rejected) => (rejected.close_code, rejected.close_reason.clone()),
        // The host picks the close for a failed handshake.
        None => (1011, "handshake failed".to_owned()),
    };
    transport.report(json!({
        "event": "refused",
        "message": error.message(),
        "policy": error.rejected().is_some(),
    }));
    transport.close(code, &reason);
}

/// Starts the Rust end described by `config` and publishes its channel once open.
fn start(
    config: &Value,
    transport: &Arc<SocketTransport>,
    events: EncryptedChannelEvents,
    opened: watch::Sender<Option<Channel>>,
) {
    let text = |name: &str| config[name].as_str().unwrap_or_default().to_owned();
    let protected = config["minimum"] == "protected";
    let minimum = if protected {
        SecurityMode::Protected
    } else {
        SecurityMode::Legacy
    };
    let clock = config["nowMs"]
        .as_i64()
        .map(|now| -> Clock { Arc::new(move || now) });
    // "plain" selects the channel an older release has: the legacy box protocol only.
    let plain = config["api"] == "plain";
    let report_open = {
        let transport = transport.clone();
        move |channel: Channel| {
            let mode = match channel.security_mode() {
                Ok(SecurityMode::Protected) => "protected",
                _ => "legacy",
            };
            transport.report(json!({"event": "open", "mode": mode}));
            let _ = opened.send(Some(channel));
        }
    };

    if config["role"] == "daemon" {
        let secret = base64_to_bytes(&text("secretKey")).unwrap();
        let pair = KeyPair::from_secret_key(secret.try_into().unwrap());
        let transport = transport.clone();
        if plain {
            let opening = create_daemon_channel(transport.clone(), pair, events);
            tokio::spawn(async move {
                match opening.await {
                    Ok(channel) => report_open(channel),
                    Err(error) => report_refusal(&transport, &error.into()),
                }
            });
        } else {
            let mut options = DaemonSecureChannelOptions::new(pair).minimum(minimum);
            options.events = events;
            if let Some(clock) = clock {
                options.clock = clock;
            }
            let opening = open_daemon_secure_channel(transport.clone(), options);
            tokio::spawn(async move {
                match opening.await {
                    Ok(channel) => report_open(channel),
                    Err(error) => report_refusal(&transport, &error),
                }
            });
        }
        return;
    }

    let public_key = text("daemonPublicKey");
    let channel: Channel = if plain {
        create_client_channel(transport.clone(), &public_key, events).unwrap()
    } else {
        let mut options = ClientSecureChannelOptions::new(public_key);
        options.minimum_mode = minimum;
        options.peer_protocol =
            (config["peerProtocol"] == "amble-v2").then_some(PeerProtocol::AmbleV2);
        options.events = events;
        if let Some(clock) = clock {
            options.clock = clock;
        }
        match open_client_secure_channel(transport.clone(), options) {
            Ok(channel) => channel,
            Err(error) => return report_refusal(transport, &error),
        }
    };
    for queued in config["sendOnStart"].as_array().into_iter().flatten() {
        drop(channel.send(queued.as_str().unwrap().into()));
    }
    let opening = channel.clone();
    let report_open = Mutex::new(Some(report_open));
    channel.on_transition_to_open(Arc::new(move || {
        if let Some(report) = report_open.lock().unwrap().take() {
            report(opening.clone());
        }
    }));
}

async fn serve(socket: TcpStream) {
    let (mut reader, writer) = socket.into_split();
    let (out, frames) = mpsc::unbounded_channel();
    tokio::spawn(write_frames(writer, frames));
    let transport = Arc::new(SocketTransport {
        handler: Mutex::new(None),
        out,
        close_sent: AtomicBool::new(false),
    });

    let Some((CONTROL, config)) = read_frame(&mut reader).await else {
        return;
    };
    let config: Value = serde_json::from_slice(&config).unwrap();
    let (received, mut echo) = mpsc::unbounded_channel();
    let (opened, mut channel) = watch::channel(None);
    start(&config, &transport, events(&transport, received), opened);

    let mut echo_channel = channel.clone();
    let echoing = transport.clone();
    tokio::spawn(async move {
        let Ok(open) = echo_channel
            .wait_for(Option::is_some)
            .await
            .map(|c| c.clone())
        else {
            return;
        };
        let open = open.unwrap();
        while let Some(data) = echo.recv().await {
            if let Err(error) = open.send(data).await {
                echoing.report(json!({"event": "sendFailed", "message": error.message()}));
            }
        }
    });

    while let Some((kind, payload)) = read_frame(&mut reader).await {
        match kind {
            TEXT | BINARY => {
                let data = if kind == TEXT {
                    Frame::Text(String::from_utf8(payload).unwrap())
                } else {
                    Frame::Binary(payload)
                };
                if let Some(handler) = transport.handler() {
                    drop(handler.handle_message(TransportMessage {
                        data,
                        is_binary: kind == BINARY,
                    }));
                }
            }
            CLOSE => {
                let close: Value = serde_json::from_slice(&payload).unwrap();
                let code = close["code"].as_u64().unwrap() as u16;
                let reason = close["reason"].as_str().unwrap();
                // Complete the close handshake, as a WebSocket does.
                transport.close(code, reason);
                if let Some(handler) = transport.handler() {
                    handler.handle_close(code, reason);
                }
            }
            _ => {
                let command: Value = serde_json::from_slice(&payload).unwrap();
                if command["cmd"] == "close" {
                    let open = channel
                        .borrow_and_update()
                        .clone()
                        .expect("an open channel");
                    open.close_with(
                        command["code"].as_u64().unwrap() as u16,
                        command["reason"].as_str().unwrap(),
                    );
                }
            }
        }
    }
}

/// Written straight to stderr so it shows even when the test passes.
fn notice(text: &str) {
    let _ = writeln!(std::io::stderr(), "interop: {text}");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn typescript_and_rust_interoperate() {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    let dist = manifest.join("../../packages/relay/dist/secure-channel.js");
    if !dist.exists() {
        return notice("SKIPPED: app/packages/relay/dist is missing (run `npm run build` there)");
    }
    if Command::new("node")
        .arg("--version")
        .output()
        .await
        .is_err()
    {
        return notice("SKIPPED: node is not installed");
    }

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let connections = Arc::new(AtomicUsize::new(0));
    let accepted = connections.clone();
    tokio::spawn(async move {
        while let Ok((socket, _)) = listener.accept().await {
            accepted.fetch_add(1, Ordering::SeqCst);
            tokio::spawn(serve(socket));
        }
    });

    let mut node = Command::new("node");
    node.arg(manifest.join("interop/driver.mjs"))
        .arg(port.to_string())
        .kill_on_drop(true);
    let output = tokio::time::timeout(Duration::from_secs(120), node.output())
        .await
        .expect("the interop driver timed out")
        .unwrap();
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(
        output.status.success(),
        "interop failed:\n{stdout}\n{stderr}"
    );
    let cases = connections.load(Ordering::SeqCst);
    assert!(
        stdout.contains(&format!("{cases} cases passed")),
        "driver did not finish:\n{stdout}"
    );
    notice(&format!("{cases} TypeScript <-> Rust cases passed"));
}
