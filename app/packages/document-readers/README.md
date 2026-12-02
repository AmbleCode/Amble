# Bounded document decoding

These pure readers are shared by Amble's document viewers and host-owned selected
knowledge. The original Office, spreadsheet and Apple implementations retain their
format checks, limits and error identities here. Client compatibility files re-export
the public entries; they do not maintain another decoder.

`spreadsheet/formats` classifies file names and MIME hints without importing the
spreadsheet or archive decoders. File classification uses this entry; viewers
load the full `spreadsheet` entry only when they need to decode supplied bytes.

`office`, `spreadsheet` and `apple` accept already authorized bytes. Their `guards`
entries preserve the primitives used by existing saved-layout readers. No reader
downloads source files, follows document links, executes macros or grants access.
The filesystem and connector owners still authorize every read and delivery.

The lazy Node-only `pdf` entry extracts stored page text from bytes through the
existing PDF.js dependency, with package-local font/CMap assets. It does not render,
execute document actions, perform OCR or infer text from scanned images. It reports
encrypted, malformed, empty and limited sources explicitly. Host worker cancellation
and resource ownership belong to the Manager knowledge adapter.

Office section/block positions are content locators, not reconstructed physical
pages. Spreadsheet values are saved values; formulas are not calculated. Apple
documents may expose an embedded PDF, stored text or only an image preview; an image
preview supplies no knowledge text.

Relocation and input-specific checks are recorded in
`output/manager-modes-20261012/knowledge-review`. Production decoder tests do not
establish provider, installed-host, remote-background or physical-device acceptance.
