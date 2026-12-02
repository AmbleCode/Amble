# Song reviewed learning delivery

Public entry: `index.ts`. The feature owns metadata, independent canonical learner
configuration and immutable published-skill snapshots. It creates no agent,
scheduler, filesystem gateway or provider client.

`BotsLearningService` composes the existing authorized knowledge owner and injected
canonical model/schedule validation. `configure` admits only a distinct enrolled
same-specialist canonical agent with its actual model. The exact selected schedule
keeps its canonical enabled state. `publish` requires an owner-approved immutable
skill proposal. `withdraw` revokes future reads, including prior snapshots, while
preserving the publication and original proposal.

The canonical turn owner calls `prepareTurn` before inference and must abort the
turn if opted-in delivery cannot be admitted. Its context index contains only
quoted names, immutable IDs and digests. Tools require the exact admitted
`snapshot_id` and the trusted `assertSnapshotCurrent` callback before and after
awaiting results. There is no mutable latest-snapshot fallback. Tool reads recheck
current caller, exact page/knowledge binding and independent delivery consent.
Owner-only `preview_publication` combines the exact approved `SKILL.md` with up to
eight explicitly supplied UTF-8 text companions. Every exact path, byte digest and
content is reviewed before `publish` accepts the preview's bundle digest. Paths
are canonical portable relative paths; traversal, case/prefix collisions, invalid
Unicode, binary controls and oversized files/bundles fail before persistence.
Each file is at most 24,000 UTF-8 bytes and the bundle at most 64 KiB. This in-memory
bundle never reads project paths, extracts an archive, installs or executes a file.
The canonical file tool reads only an exact reviewed path from the admitted
immutable version. Withdrawal and current grants fence all companion reads too.
Absent/empty companions preserve original publication digests and snapshots.

Knowledge collection uses `isConfiguredCollector` through the knowledge-host
adapter, which additionally verifies each source's current page grant and
revision. Only originally enrolled, explicitly archived evidence is eligible.
Collection does not approve or publish its results. Current whole-Song pause is
injected by the runtime owner.

Implementation, retention map and evidence:
`docs/implementation/song-parity-learning-20261019.md`.

The host-only fourth `prepareTurn` argument binds canonical run identity in the
existing immutable snapshot record. Wire actions cannot supply that token and
wire digests remain unchanged. `readPublishedVersion`, `inspectDeliveryMetadata`
and `readRunDeliveryMetadata` expose exact authorized publication/selection
evidence to skill effectiveness; metadata never supplies withdrawn skill text.
There is no latest-snapshot or timestamp fallback and no second evidence store.

`readPublishedVersionProof` adds a host-private mutation-generation proof around
that same authorized immutable publication read. Existing learning persistence
commits invalidate it synchronously before awaiting the save, including failed
commits conservatively. It proves mutations through this owner only; it is not
an external-file observer or synchronous Knowledge-binding authorization. The
learning source adapter composes original project/agent identity and request
lifetime before final publication egress. No new store or watcher is created.
