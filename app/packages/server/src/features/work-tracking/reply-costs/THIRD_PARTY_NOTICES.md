# Third-party notices

## TokenLedger

The idea and parts of the code (the append-only store in `store.ts`, the sidebar row in
`app/packages/app/src/features/work-tracking/reply-costs/sidebar-row.tsx`, including the local-midnight range) are adapted from
https://github.com/stv1024/token-ledger (commit e898cc4f7158e97e8ea7449c3530c8c7d388df68).

Changes by Amble Contributors: rewritten around the per-reply figures Amble's providers report; the
upstream price tables, cost estimates and session-total reconstruction are not included.

MIT License

Copyright (c) 2026 TokenLedger contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
