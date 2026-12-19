use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{mpsc, Mutex};
use std::time::Duration;

use amble_protocol::logic::accounts::{
    parse_persisted_external_protocols, serialize_persisted_external_protocols,
    ExternalProtocolPolicy, ExternalProtocolPromptRequest, ExternalProtocolPromptResult,
    ExternalProtocolStorage,
};

#[derive(Default)]
struct Memory(Mutex<Vec<String>>);

impl ExternalProtocolStorage for Memory {
    fn load(&self) -> Result<Vec<String>, String> {
        Ok(self.0.lock().expect("storage").clone())
    }

    fn save(&self, protocols: &[String]) -> Result<(), String> {
        *self.0.lock().expect("storage") = protocols.to_vec();
        Ok(())
    }
}

fn answer(allowed: bool, always_allow: bool) -> ExternalProtocolPromptResult {
    ExternalProtocolPromptResult {
        allowed,
        always_allow,
    }
}

#[test]
fn allows_web_urls_and_rejects_blocked_or_internal_urls_without_prompting() {
    let prompts = AtomicUsize::new(0);
    let policy = ExternalProtocolPolicy::new(Memory::default(), |_| {
        prompts.fetch_add(1, Ordering::SeqCst);
        Ok(answer(true, false))
    });
    for (url, allowed) in [
        ("https://paseo.sh/docs", true),
        ("http://localhost:3000", true),
        ("paseo://h/s1/agent/a1", false),
        ("paseo://pair#offer=abc", false),
        ("file:///etc/passwd", false),
        ("intent://scan", false),
        ("ms-msdt:/id", false),
    ] {
        assert_eq!(policy.authorize(Some(url), ()), allowed, "{url}");
    }
    assert_eq!(prompts.load(Ordering::SeqCst), 0);
}

#[test]
fn prompts_for_custom_schemes_remembers_always_allow_and_resets_cleanly() {
    let asked: Mutex<Vec<ExternalProtocolPromptRequest<&str>>> = Mutex::new(Vec::new());
    let policy = ExternalProtocolPolicy::new(Memory::default(), |request| {
        let mut asked = asked.lock().expect("requests");
        asked.push(request);
        Ok(match asked.len() {
            1 => answer(true, false),
            2 => answer(true, true),
            _ => answer(false, true),
        })
    });
    let prompts = || asked.lock().expect("requests").len();
    let listed = || policy.list_allowed_protocols();

    assert!(policy.authorize(Some("VSCODE://file/one.ts"), "win-1"));
    assert_eq!(
        asked.lock().expect("requests")[0],
        ExternalProtocolPromptRequest {
            protocol: "vscode:".into(),
            url: "vscode://file/one.ts".into(),
            context: "win-1",
        }
    );
    assert!(listed().is_empty());

    assert!(policy.authorize(Some("vscode://file/two.ts"), "win-2"));
    assert!(policy.authorize(Some("vscode://file/three.ts"), "win-2"));
    assert_eq!(prompts(), 2);
    assert_eq!(listed(), ["vscode:"]);

    assert!(!policy.authorize(Some("cursor://file/a.ts"), "win-1"));
    assert_eq!(listed(), ["vscode:"]);

    policy.reset_allowed_protocols().expect("reset");
    assert!(listed().is_empty());
    assert!(policy.storage().0.lock().expect("storage").is_empty());
}

#[test]
fn serializes_concurrent_prompts_drops_duplicate_urls_and_respects_reset_races() {
    let wait = Duration::from_secs(10);
    let (asked, prompts) = mpsc::channel::<String>();
    let (replies, answers) = mpsc::channel::<ExternalProtocolPromptResult>();
    let answers = Mutex::new(answers);
    let policy = ExternalProtocolPolicy::new(Memory::default(), move |request| {
        asked.send(request.url).map_err(|error| error.to_string())?;
        answers
            .lock()
            .expect("answers")
            .recv_timeout(wait)
            .map_err(|error| error.to_string())
    });
    std::thread::scope(|scope| {
        let request_a = scope.spawn(|| policy.authorize(Some("vscode://file/a.ts"), ()));
        assert_eq!(
            prompts.recv_timeout(wait).expect("prompt"),
            "vscode://file/a.ts"
        );
        // The same URL again, while the first is waiting.
        assert!(!policy.authorize(Some("vscode://file/a.ts"), ()));
        let request_b = scope.spawn(|| policy.authorize(Some("vscode://file/b.ts"), ()));
        // Only one prompt is open at a time.
        assert!(prompts.recv_timeout(Duration::from_millis(100)).is_err());

        // Reset while A is waiting: approving with always-allow must not restore storage.
        policy.reset_allowed_protocols().expect("reset");
        replies.send(answer(true, true)).expect("reply");
        assert!(request_a.join().expect("A"));

        // B still gets its own prompt because A's always-allow was invalidated.
        assert_eq!(
            prompts.recv_timeout(wait).expect("prompt"),
            "vscode://file/b.ts"
        );
        assert!(policy.list_allowed_protocols().is_empty());
        replies.send(answer(false, false)).expect("reply");
        assert!(!request_b.join().expect("B"));
    });
}

#[test]
fn filters_tampered_persisted_entries_and_fails_closed_on_corrupt_json() {
    let json = serde_json::json!({
        "version": 1,
        "allowedProtocols": ["file:", "paseo:", "intent:", "VSCODE:", "cursor:", "bad scheme"],
    })
    .to_string();
    assert_eq!(
        parse_persisted_external_protocols(&json),
        Ok(vec!["cursor:".to_owned(), "vscode:".to_owned()])
    );
    let serialized = serialize_persisted_external_protocols(&["ZED:", "file:", "paseo:", "zed:"]);
    assert_eq!(
        parse_persisted_external_protocols(&serialized),
        Ok(vec!["zed:".to_owned()])
    );
    assert!(parse_persisted_external_protocols("{bad").is_err());
}
