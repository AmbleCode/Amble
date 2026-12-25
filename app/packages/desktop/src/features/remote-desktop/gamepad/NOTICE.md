# Gamepad passthrough: sources and notices

Nothing from ViGEmClient, ViGEmBus or SDL_GameControllerDB is copied, vendored or bundled
here. Amble ships no driver, no `ViGEmClient.dll` and no controller database. The texts are
kept for the two projects the feature talks to at run time, so anyone who later bundles
either one has the notice ready (it would then also have to go into
`legal/third-party-notices.txt` and the synced notices).

| Source                                                                                | Licence                                 | Use here                                                                                                                        |
| ------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Browser Gamepad API (W3C) and its "standard" mapping                                  | W3C document licence; an API, no code   | Viewer reads pad state                                                                                                          |
| Microsoft XInput documentation (`XINPUT_GAMEPAD_*` button bits, `XUSB_REPORT` fields) | Public API documentation, no code       | Wire button bits and report shape                                                                                               |
| ViGEmClient, https://github.com/nefarius/ViGEmClient (archived upstream)              | MIT, `LICENSE` read 2026-12-22          | The helper declares its public C function names (P/Invoke) and loads a `ViGEmClient.dll` the person supplies. No source copied. |
| ViGEmBus, https://github.com/nefarius/ViGEmBus (archived upstream)                    | BSD-3-Clause, `LICENSE` read 2026-12-22 | The driver the DLL talks to. Installed by the person; not shipped.                                                              |
| SDL_GameControllerDB, https://github.com/mdqinc/SDL_GameControllerDB                  | zlib                                    | NOT used. Only pads reporting the "standard" mapping are sent.                                                                  |

Not used, and never to be copied or translated: Moonlight, Sunshine and Apollo (GPLv3). Their
behaviour was read only to learn what features exist (ADR-0450).

## ViGEmClient licence (MIT)

    MIT License

    Copyright (c) 2018 Benjamin Höglinger-Stelzer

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

## ViGEmBus licence (BSD-3-Clause)

    BSD 3-Clause License

    Copyright (c) 2016-2020, Nefarius Software Solutions e.U.
    All rights reserved.

    Redistribution and use in source and binary forms, with or without
    modification, are permitted provided that the following conditions are met:

    1. Redistributions of source code must retain the above copyright notice, this
       list of conditions and the following disclaimer.

    2. Redistributions in binary form must reproduce the above copyright notice,
       this list of conditions and the following disclaimer in the documentation
       and/or other materials provided with the distribution.

    3. Neither the name of the copyright holder nor the names of its
       contributors may be used to endorse or promote products derived from
       this software without specific prior written permission.

    THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
    AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
    IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
    DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
    FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
    DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
    SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
    CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
    OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
    OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
