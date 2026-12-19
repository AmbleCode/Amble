//! Counterpart of `chunked-transport.test.ts`. A resolved drain is followed by `pump`, which
//! stands in for the microtasks an `await` would run.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use amble_protocol::logic::devices::transport::chunked::{
    ChunkedTransport, Frame, Io, Promise, ReceiveError,
};

type Shared<T> = Rc<RefCell<T>>;

fn shared<T: Default>() -> Shared<T> {
    Rc::default()
}

fn transport(io: Io) -> ChunkedTransport {
    ChunkedTransport::new(io).unwrap()
}

/// A transport that writes at once and records what it delivers.
fn receiver(frame_bytes: usize) -> (Shared<ChunkedTransport>, Shared<Vec<Frame>>) {
    let delivered: Shared<Vec<Frame>> = shared();
    let sink = delivered.clone();
    let io = Io::new(
        frame_bytes,
        |_, _| Ok(None),
        move |frame| {
            sink.borrow_mut().push(frame);
            Ok(())
        },
    );
    (Rc::new(RefCell::new(transport(io))), delivered)
}

/// A sender whose frames are recorded and handed straight to `peer`.
fn piped(
    frame_bytes: usize,
    peer: &Shared<ChunkedTransport>,
) -> (ChunkedTransport, Shared<Vec<Frame>>) {
    let frames: Shared<Vec<Frame>> = shared();
    let (sink, peer) = (frames.clone(), peer.clone());
    let io = Io::new(
        frame_bytes,
        move |frame: Frame, _| {
            sink.borrow_mut().push(frame.clone());
            peer.borrow_mut().receive(frame).unwrap();
            Ok(None)
        },
        |_| Ok(()),
    );
    (transport(io), frames)
}

fn text(value: &str) -> Frame {
    Frame::Text(value.into())
}

fn chunk(bytes: &[u8]) -> Frame {
    Frame::Binary(bytes.to_vec())
}

fn fulfilled(promise: &Promise) -> bool {
    promise.state() == Some(Ok(()))
}

fn rejected_with(promise: &Promise, part: &str) -> bool {
    matches!(promise.state(), Some(Err(error)) if error.contains(part))
}

/// A writer whose every write stays pending until the returned slot's promise is resolved.
fn blocking_writer(
    drain: &Shared<Option<Promise>>,
) -> impl FnMut(Frame, bool) -> Result<Option<Promise>, String> + 'static {
    let drain = drain.clone();
    move |_, _| {
        let promise = Promise::new();
        *drain.borrow_mut() = Some(promise.clone());
        Ok(Some(promise))
    }
}

/// Only the first write is held back.
fn first_write_blocks(
    drain: &Shared<Option<Promise>>,
) -> impl FnMut(Frame, bool) -> Result<Option<Promise>, String> + 'static {
    let mut inner = blocking_writer(drain);
    let mut blocked = true;
    move |frame, wait| {
        if std::mem::take(&mut blocked) {
            inner(frame, wait)
        } else {
            Ok(None)
        }
    }
}

fn resolve(drain: &Shared<Option<Promise>>) {
    drain.borrow().as_ref().unwrap().resolve();
}

fn failures(io: &mut Io) -> Shared<Vec<String>> {
    let failures: Shared<Vec<String>> = shared();
    let sink = failures.clone();
    io.on_failure = Some(Box::new(move |error| sink.borrow_mut().push(error.into())));
    failures
}

#[test]
fn delivers_a_large_utf8_logical_message_once_preserving_order() {
    let (peer, delivered) = receiver(17);
    peer.borrow_mut().enabled = true;
    let (mut sender, frames) = piped(17, &peer);
    sender.enabled = true;
    let message = text(&"🌍".repeat(100));
    let sent = sender.send(message.clone()).unwrap();
    sender.pump();
    assert!(fulfilled(&sent));
    assert_eq!(*delivered.borrow(), [message]);
    let frames = frames.borrow();
    assert!(frames.len() > 1);
    assert!(frames
        .iter()
        .all(|frame| matches!(frame, Frame::Binary(bytes) if bytes.len() <= 17)));
}

#[test]
fn preserves_binary_kind_and_leaves_legacy_frames_unchanged() {
    let (peer, delivered) = receiver(8);
    let (mut sender, frames) = piped(8, &peer);
    let data = chunk(&[5; 40]);
    assert!(fulfilled(&sender.send(data.clone()).unwrap()));
    assert_eq!(*frames.borrow(), std::slice::from_ref(&data));
    frames.borrow_mut().clear();
    sender.enabled = true;
    peer.borrow_mut().enabled = true;
    let sent = sender.send(data.clone()).unwrap();
    sender.pump();
    assert!(fulfilled(&sent));
    assert_eq!(frames.borrow().len(), 10);
    assert_eq!(*delivered.borrow(), [data.clone(), data]);
}

#[test]
fn rejects_malformed_sequences_and_drops_incomplete_transfers_on_close() {
    let (peer, delivered) = receiver(8);
    let mut peer = peer.borrow_mut();
    peer.enabled = true;
    peer.receive(chunk(&[0x31, 1, 0, 1, 65])).unwrap();
    let error = peer.receive(text("interrupted")).unwrap_err();
    assert!(matches!(&error, ReceiveError::Protocol(message) if message.contains("Interrupted")));
    peer.receive(chunk(&[0x31, 1, 0, 2, 66])).unwrap();
    assert!(delivered.borrow().is_empty());
}

#[test]
fn waits_for_drain_before_the_next_chunk_and_preserves_logical_ordering() {
    let frames: Shared<Vec<Frame>> = shared();
    let drain = Promise::new();
    let (sink, first_drain) = (frames.clone(), drain.clone());
    let mut sender = transport(Io::new(
        8,
        move |frame, _| {
            sink.borrow_mut().push(frame);
            Ok((sink.borrow().len() == 1).then(|| first_drain.clone()))
        },
        |_| Ok(()),
    ));
    sender.enabled = true;
    let first = sender.send(text("abcdefghij")).unwrap();
    let next = chunk(&[1, 2, 3, 4]);
    let second = sender.send(next.clone()).unwrap();
    sender.pump();
    assert_eq!(frames.borrow().len(), 1);
    assert_eq!(sender.queued_byte_length(), 4);
    drain.resolve();
    sender.pump();
    assert!(fulfilled(&first) && fulfilled(&second));
    assert_eq!(frames.borrow().len(), 4);
    assert_eq!(frames.borrow()[3], next);
    assert_eq!(sender.queued_byte_length(), 0);
}

#[test]
fn rejects_malformed_chunk_metadata() {
    let rows: [&[u8]; 5] = [
        &[0x31, 2, 0, 3, 65],
        &[0x31, 1, 2, 3, 65],
        &[0x31, 1, 0, 4, 65],
        &[0x31, 1, 0, 2, 65],
        &[0x31, 1, 0, 1],
    ];
    for bytes in rows {
        let mut peer = transport(Io::new(
            8,
            |_, _| Ok(None),
            |_| panic!("Unexpected delivery"),
        ));
        peer.enabled = true;
        assert!(
            matches!(peer.receive(chunk(bytes)), Err(ReceiveError::Protocol(_))),
            "{bytes:?}"
        );
    }
}

#[test]
fn reconnect_discards_partial_state_and_requires_negotiation_again() {
    let delivered: Shared<Vec<Frame>> = shared();
    let create = || {
        let sink = delivered.clone();
        transport(Io::new(
            8,
            |_, _| Ok(None),
            move |frame| {
                sink.borrow_mut().push(frame);
                Ok(())
            },
        ))
    };
    let mut old = create();
    old.enabled = true;
    old.receive(chunk(&[0x31, 1, 0, 1, 65])).unwrap();
    old.close();
    old.receive(chunk(&[0x31, 1, 0, 2, 66])).unwrap();
    let mut fresh = create();
    assert!(!fresh.enabled);
    fresh.enabled = true;
    fresh.receive(chunk(&[0x31, 1, 0, 3, 67])).unwrap();
    assert_eq!(*delivered.borrow(), [text("C")]);
}

#[test]
fn bounds_logical_messages_waiting_behind_a_blocked_writer() {
    let drain: Shared<Option<Promise>> = shared();
    let mut sender = transport(Io::new(32 * 1024 * 1024, blocking_writer(&drain), |_| {
        Ok(())
    }));
    let first = sender
        .send(Frame::Binary(vec![0; 100 * 1024 * 1024]))
        .unwrap();
    let overflow = sender.send(text("one more byte")).unwrap();
    assert!(rejected_with(&overflow, "queue"));
    resolve(&drain);
    sender.pump();
    assert!(fulfilled(&first));
}

#[test]
fn requests_drain_for_chunks_while_ordinary_frames_keep_the_immediate_write_path() {
    let waits: Shared<Vec<bool>> = shared();
    let sink = waits.clone();
    let mut sender = transport(Io::new(
        8,
        move |_, wait| {
            sink.borrow_mut().push(wait);
            Ok(None)
        },
        |_| Ok(()),
    ));
    sender.enabled = true;
    assert!(fulfilled(&sender.send(text("small")).unwrap()));
    let large = sender.send(text("abcdefghij")).unwrap();
    sender.pump();
    assert!(fulfilled(&large));
    assert_eq!(*waits.borrow(), [false, true, true, true]);
}

#[test]
fn charges_queued_ascii_messages_by_their_utf8_bytes() {
    let drain: Shared<Option<Promise>> = shared();
    let mut sender = transport(Io::new(
        32 * 1024 * 1024,
        first_write_blocks(&drain),
        |_| Ok(()),
    ));
    sender.enabled = true;
    let first = sender.send(chunk(&[1])).unwrap();
    let message = "x".repeat(10 * 1024 * 1024);
    let queued: Vec<_> = (0..4)
        .map(|_| sender.send(text(&message)).unwrap())
        .collect();
    assert_eq!(sender.queued_byte_length(), 40 * 1024 * 1024);
    resolve(&drain);
    sender.pump();
    assert!(fulfilled(&first));
    assert_eq!(queued.iter().filter(|sent| fulfilled(sent)).count(), 4);
}

#[test]
fn notifies_the_socket_owner_when_an_awaited_send_overflows_the_queue() {
    let drain: Shared<Option<Promise>> = shared();
    let mut io = Io::new(32 * 1024 * 1024, blocking_writer(&drain), |_| Ok(()));
    let failed = failures(&mut io);
    let mut sender = transport(io);
    let first = sender
        .send(Frame::Binary(vec![0; 100 * 1024 * 1024]))
        .unwrap();
    let overflow = sender.send(text("extra")).unwrap();
    assert!(rejected_with(&overflow, "queue"));
    resolve(&drain);
    sender.pump();
    assert!(fulfilled(&first));
    assert_eq!(failed.borrow().len(), 1);
}

#[test]
fn bounds_retained_reassembly_memory_for_many_one_byte_chunks() {
    // TypeScript measures heap growth in a Node child; here the reassembly buffer is read.
    let delivered = Rc::new(Cell::new(0));
    let sink = delivered.clone();
    let mut peer = transport(Io::new(
        8,
        |_, _| Ok(None),
        move |frame| {
            sink.set(frame.byte_length());
            Ok(())
        },
    ));
    peer.enabled = true;
    peer.receive(chunk(&[0x31, 1, 1, 1, 65])).unwrap();
    for _ in 0..300_000 {
        peer.receive(chunk(&[0x31, 1, 1, 0, 65])).unwrap();
    }
    assert!(peer.assembly_capacity() < 8 * 1024 * 1024);
    peer.receive(chunk(&[0x31, 1, 1, 2, 66])).unwrap();
    assert_eq!(delivered.get(), 300_002);
}

#[test]
fn accounts_for_queued_utf8_text_exactly() {
    // The TypeScript rows as UTF-16: three hold a lone surrogate, which a Rust string
    // cannot. `TextEncoder` writes U+FFFD for it, as `from_utf16_lossy` does.
    let rows: [&[u16]; 6] = [
        &[0x41, 0x53, 0x43, 0x49, 0x49],
        &[0x4e2d],
        &[0xd83c, 0xdf0d],
        &[0xd800],
        &[0xdc00],
        &[0xd800, 0x78],
    ];
    for (units, bytes) in rows.into_iter().zip([5, 3, 4, 3, 3, 4]) {
        let drain: Shared<Option<Promise>> = shared();
        let mut sender = transport(Io::new(1024, first_write_blocks(&drain), |_| Ok(())));
        let first = sender.send(chunk(&[1])).unwrap();
        let second = sender
            .send(Frame::Text(String::from_utf16_lossy(units)))
            .unwrap();
        assert_eq!(sender.queued_byte_length(), bytes, "{units:x?}");
        resolve(&drain);
        sender.pump();
        assert!(fulfilled(&first) && fulfilled(&second));
    }
}

#[test]
fn notifies_the_owner_once_when_an_accepted_writer_fails() {
    let mut io = Io::new(
        1024,
        |_, _| {
            let promise = Promise::new();
            promise.reject("write failed");
            Ok(Some(promise))
        },
        |_| Ok(()),
    );
    let failed = failures(&mut io);
    let mut sender = transport(io);
    let sent = sender.send_with(text("hello"), true, None).unwrap();
    sender.pump();
    assert!(rejected_with(&sent, "write failed"));
    assert_eq!(*failed.borrow(), ["write failed"]);
    assert!(sender
        .send(text("again"))
        .unwrap_err()
        .contains("Transport closed"));
    assert_eq!(*failed.borrow(), ["write failed"]);
}

#[test]
fn a_pre_write_rejection_preserves_the_sender() {
    for chunked in [false, true] {
        let reject = Rc::new(Cell::new(true));
        let flag = reject.clone();
        let mut io = Io::new(
            8,
            move |_, _| {
                if flag.get() {
                    Err("capacity".into())
                } else {
                    Ok(None)
                }
            },
            |_| Ok(()),
        );
        let failed = failures(&mut io);
        let mut sender = transport(io);
        sender.enabled = chunked;
        assert!(sender
            .send(text("abcdefghij"))
            .unwrap_err()
            .contains("capacity"));
        assert!(failed.borrow().is_empty());
        reject.set(false);
        let sibling = sender.send(text("sibling")).unwrap();
        sender.pump();
        assert!(fulfilled(&sibling), "chunked={chunked}");
    }
}

#[test]
fn a_queued_pre_write_rejection_does_not_poison_the_next_logical_send() {
    let drain = Promise::new();
    let delivered: Shared<Vec<Frame>> = shared();
    let (blocked, sink) = (drain.clone(), delivered.clone());
    let mut io = Io::new(
        1024,
        move |frame, _| match &frame {
            Frame::Text(value) if value == "blocked" => Ok(Some(blocked.clone())),
            Frame::Text(value) if value == "reject" => Err("capacity".into()),
            _ => {
                sink.borrow_mut().push(frame);
                Ok(None)
            }
        },
        |_| Ok(()),
    );
    let failed = failures(&mut io);
    let mut sender = transport(io);
    let first = sender.send(text("blocked")).unwrap();
    let rejected = sender.send(text("reject")).unwrap();
    let sibling = sender.send(text("sibling")).unwrap();
    drain.resolve();
    sender.pump();
    assert!(fulfilled(&first));
    assert!(matches!(rejected.state(), Some(Err(_))));
    assert!(fulfilled(&sibling));
    assert_eq!(*delivered.borrow(), [text("sibling")]);
    assert!(failed.borrow().is_empty());
}

#[test]
fn delivery_errors_leave_framing_usable() {
    for chunked in [false, true] {
        let fail = Rc::new(Cell::new(true));
        let delivered: Shared<Vec<Frame>> = shared();
        let (flag, sink) = (fail.clone(), delivered.clone());
        let mut sender = transport(Io::new(
            64,
            |_, _| Ok(None),
            move |frame| {
                if flag.get() {
                    return Err("listener failed".into());
                }
                sink.borrow_mut().push(frame);
                Ok(())
            },
        ));
        sender.enabled = chunked;
        let frame = if chunked {
            chunk(&[0x31, 1, 0, 3, 65])
        } else {
            text("A")
        };
        assert_eq!(
            sender.receive(frame.clone()),
            Err(ReceiveError::Delivery("listener failed".into()))
        );
        fail.set(false);
        sender.receive(frame).unwrap();
        assert_eq!(*delivered.borrow(), [text("A")], "chunked={chunked}");
        assert!(fulfilled(&sender.send(text("still connected")).unwrap()));
    }
}

#[test]
fn unpaced_transports_retain_ordinary_outbound_admission_and_accept_inbound_chunks() {
    let frames: Shared<Vec<Frame>> = shared();
    let delivered: Shared<Vec<Frame>> = shared();
    let (out, sink) = (frames.clone(), delivered.clone());
    let mut io = Io::new(
        8,
        move |frame: Frame, _| {
            out.borrow_mut().push(frame.clone());
            match &frame {
                Frame::Text(value) if value.len() > 8 => Err("single frame limit".into()),
                _ => Ok(None),
            }
        },
        move |frame| {
            sink.borrow_mut().push(frame);
            Ok(())
        },
    );
    io.supports_drain = false;
    let mut sender = transport(io);
    sender.enabled = true;
    assert!(sender
        .send(text("too large for one frame"))
        .unwrap_err()
        .contains("single frame limit"));
    assert_eq!(*frames.borrow(), [text("too large for one frame")]);
    sender.receive(chunk(&[0x31, 1, 0, 3, 65])).unwrap();
    assert_eq!(*delivered.borrow(), [text("A")]);
    assert!(fulfilled(&sender.send(text("small")).unwrap()));
}

#[test]
fn fills_an_ordered_writers_window_while_keeping_chunk_sequences_contiguous() {
    let (peer, delivered) = receiver(8);
    peer.borrow_mut().enabled = true;
    let drain = Promise::new();
    let frames: Shared<Vec<Frame>> = shared();
    let (sink, pending, target) = (frames.clone(), drain.clone(), peer.clone());
    let mut io = Io::new(
        8,
        move |frame: Frame, _| {
            sink.borrow_mut().push(frame.clone());
            target.borrow_mut().receive(frame).unwrap();
            Ok(Some(pending.clone()))
        },
        |_| Ok(()),
    );
    io.supports_concurrent_writes = true;
    let mut sender = transport(io);
    sender.enabled = true;
    let first = sender.send(text("one")).unwrap();
    let second = sender.send(text("two")).unwrap();
    assert_eq!(*delivered.borrow(), [text("one"), text("two")]);
    assert_eq!(sender.queued_byte_length(), 0);
    let large = sender.send(text("large message")).unwrap();
    let after = sender.send(text("after")).unwrap();
    assert_eq!(frames.borrow().len(), 3);
    assert_eq!(sender.queued_byte_length(), 5);
    drain.resolve();
    sender.pump();
    assert!([first, second, large, after].iter().all(fulfilled));
    assert_eq!(
        *delivered.borrow(),
        ["one", "two", "large message", "after"].map(text)
    );
    assert_eq!(sender.queued_byte_length(), 0);
}

#[test]
fn accounts_for_independently_draining_writes_and_a_rejected_admission() {
    let first_drain = Promise::new();
    let second_drain = Promise::new();
    let (one, two) = (first_drain.clone(), second_drain.clone());
    let mut io = Io::new(
        8,
        move |frame, _| match &frame {
            Frame::Text(value) if value == "reject" => Err("capacity".into()),
            Frame::Text(value) if value == "one" => Ok(Some(one.clone())),
            _ => Ok(Some(two.clone())),
        },
        |_| Ok(()),
    );
    io.supports_concurrent_writes = true;
    let mut sender = transport(io);
    let first = sender.send(text("one")).unwrap();
    let second = sender.send(text("two")).unwrap();
    assert!(sender
        .send(text("reject"))
        .unwrap_err()
        .contains("capacity"));
    assert_eq!(sender.queued_byte_length(), 0);
    second_drain.resolve();
    sender.pump();
    assert!(fulfilled(&second));
    assert_eq!(sender.queued_byte_length(), 0);
    first_drain.resolve();
    sender.pump();
    assert!(fulfilled(&first));
    assert_eq!(sender.queued_byte_length(), 0);
    let usable = sender.send(text("usable")).unwrap();
    sender.pump();
    assert!(fulfilled(&usable));
}
