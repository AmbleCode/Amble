# Verification checklist

`VerificationChecklist` presents five independent lint/type/build/test/browser rows
for the currently previewed project review preset. It receives only real host check
receipts and explicit existing-owner actions; it runs no process and owns no timer.
Missing setup and unsupported declarations stay visible. Each row offers Run check
and explicit Check evidence, with the actual execution outcome/time/source hash.
A successful test/browser process is **completed; test outcome unavailable** without
structured test results. Existing Project tests is the structured evidence owner.

Source labels say **Matched at last check**, **Source or policy changed**, or
**Source freshness unknown**. A changed preset version/policy cannot inherit another
preset's pass. Host receipts are scoped to the exact project/workspace and compare
bounded before/after/current source identities plus script definition revisions.
No historical receipt, reconnect or export establishes a current pass. Review JSON
and Markdown keep the checklist separate from HTTP, Tests and Console; the public
verification-runs helper strips historical currentness. Existing capture, repair,
selected failures, saved test history, console, images and export controls remain.
