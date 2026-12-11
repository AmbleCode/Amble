# Independent Manager review qualification

Import through `index.ts`. `prepareReview(task, attemptId, authority)` reads actual
authorized deliverable bytes, verifies their revision, size and digest, and decodes
their stored content through the same bytes-only bounded worker as selected Knowledge.
It returns `{ request, objective, inspectionReceipt }`. No second parser is used.
The host must persist the private receipt beside the execution attempt before queuing
its exact objective. `createManagerReviewRequest` and `createManagerReviewPrompt`
require that actual receipt as their third argument. Metadata-only review is unavailable.

`ManagerReviewInspectionReceiptSchema` validates the private packet's bounded decoded
passages, full shared output identities/revisions, saved-content coverage constraints,
content digests, source digests and inspection digest. It contains no output bytes,
credentials or native conversation IDs. `managerReviewInspectionDigest` uses the same
canonical schema ordering as the runtime validator. The packet stays host metadata;
the reviewer receives only bounded locators/text and their explicit constraints.

`qualifyReview` composes injected current authority, actual output reads, source
revalidation, current agent/native-conversation lookup and exact canonical reviewer
turn/item evidence. The reviewer must be a different agent and a different native
conversation from every producer. Missing native identity or canonical successful
turn evidence remains unqualified. Idle, a last reply, a file link or queue success
alone supplies no review proof.

Each selected source retains its owning host's approved manifest revision. The global
proposal manifest is the source Manager's selection generation. Fresh source evidence
must match every approved field, including its host manifest, selection, revision,
digest, connection generation and passages; only the observation time `readAt` is ignored.

Native conversation independence compares provider and actual native key across hosts.
Current host/project/workspace/agent placement remains separately checked through the
trusted inspection port; changing a host label never creates reviewer independence.

The strict JSON verdict is data from that exact committed reviewer item. Task,
proposal/result/attempt revisions, request digest, outputs and sources must match.
Qualification re-reads and re-decodes actual outputs and checks that the private
inspection matches. The canonical committed dispatch objective must equal the exact
packet-produced helper prompt. Actual outputs/sources and canonical evidence are read
again before qualification. Required `assertInspectionCurrent(task, receipt, authority)`
fences actual output/source snapshots before prepared content is returned;
`assertEvidenceCurrent(input, evidence)` supplies the final native/canonical/snapshot
fence. It returns a promise, qualification awaits it, and a rejection refuses the verdict. These trusted private ports are not wire fields, copied grants or provider assertions.

Each inspection has at most 30 passages and 24,000 text characters across all outputs.
The inherited decoder byte/format limits still apply. Spreadsheet values/formulas are
saved content, without recalculation; Office omits layout/media and some authored
content; PDF supplies stored text without OCR/layout verification; Apple may supply a
saved preview. Truncation, omitted content and absent text remain explicit constraints.
A passed verdict cannot qualify if an output has no inspectable stored text. Limited
coverage is repeated in the public summary; it is never full-data acceptance.

`close()` cancels owned preparation/qualification decoder jobs. Await `settled()` during
host teardown; the underlying worker owns its timer, abort subscriptions and disposal.

The returned shared `ManagerReview` includes a bounded summary and actual reviewer
placement/turn/item/text digest, never its full transcript or native session key.
`passed` means this review qualifies; it does not complete the task. Core still owns
the independent Manager outcome check, persistence/CAS, repairs, cancellation and
completion. No missing host port or test fixture qualifies installed/live behavior.
