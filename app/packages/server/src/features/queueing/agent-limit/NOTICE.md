# Third-party notice

The agent limit is adapted from bb's concurrency-limit plugin
(`plugins/concurrency-limit/`, mainly `server.ts` and `limits.ts`), at commit
`feac1ee3f2bd688486932c96b30e91faefe5bd5f` of https://github.com/get-bb/bb, under the MIT License.

Taken: the rule for when a new turn waits (count the running threads before an idle thread gets
a message, never hold a message for a running one, recheck as turns end). Amble's version is
built in, holds messages in Amble's own durable queue, has one limit per computer, and adds the
parent and subagent rule.

The bb license text:

> MIT License
>
> Copyright (c) 2026 Michael Yong
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
