# API keys agents never see

`index.ts` is the public entry point. The owner connects Bitwarden Secrets Manager (`bws`) in
Settings > Integrations > API keys and defines each key an agent may use. Agents get two tools,
`list_api_keys` and `call_api` (ADR-0425).

- **No value reaches the model.** Keys are read from `bws` on the host, only after approval, and
  go straight into the request header. Only the access token and the definitions are stored,
  encrypted (`store.ts`). Neither is ever returned to a client or a tool.
- **Owner-bound origin.** A definition names one https origin and how the key is sent. An agent
  chooses the method, a path on that origin and a JSON body of at most 4 KB. It cannot set
  headers or the origin, and redirects are refused.
- **Every call asks.** The card shows the key name, method, full URL and body. Only the owner's
  own app can allow it. A definition edited while the card is open cancels the call.
- **Replies.** The agent gets the status. Reply text is returned only for a key the owner marked
  readable, capped at 64 KB, with the key and its base64, URL, JSON and hex forms removed. An API
  that returns the key in some other form is trusted by that choice.
- Settings requests are the owner-only `api_keys.manage.*` RPC.

## Upstream

Follows [paseo-secrets-manager](https://github.com/Assistedly-Inc/paseo-secrets-manager) at
`0cec8b66e92848435b9bab5b405f1a6768a43da7`, `server/bitwarden.ts`, `server/http-action.ts` and
`server/approvals.ts` (Apache-2.0, Copyright 2026 Zhou Yurui). Re-expressed over Amble's private
files, process runner and permission prompts; no code was copied. Differences: keys are defined
in Settings instead of a hand-edited `actions.json`, the agent supplies the path and body (shown
before sending) instead of a fixed action, and reply text can be shared per key. It also runs on
Windows.
