# Frequently asked questions

Honesty is a policy here. If something costs money, is not open to you or does not work yet, these
answers should say so. If one is wrong or missing, please
[ask in Discussions](https://github.com/AmbleCode/Amble/discussions).

## What is Amble?

At its core, Amble is an ADE (agentic development environment): a place to work and build with
coding agents without being tied to one location. It is also my attempt to bring many of the
features you usually only get from hosted services to agents running on your own computer.

A program on your computer runs the agents and holds your projects. The desktop, phone, tablet,
web and command-line apps connect to it.

## Why are there accounts?

So you do not have to set up every connection again each time you get a new device. Sign in, pick
your computers from the list and pair with them.

Accounts also make hosted services possible, such as cloud hosting for people who want to work
with AI on a hosted computer and not their own.

## Do I need an account?

No. You can choose **Continue without an account**, pair your devices yourself and work over your
own computer or local network.

## What costs money?

The code in this repository is free to use and source available under
[PolyForm Shield 1.0.0](LICENSE). Services that I have to run and pay for are not all free:

- Amble's hosted relay, which connects you when you are away from your own network, needs a paid
  plan, with monthly limits. That covers remote messaging, app previews and Remote Desktop.

The Free plan works on your own computer and local network, with no time limit on viewing. Away
from home, you can also connect through a network you set up yourself. Current plans are shown in
the app and on [amblecode.com](https://amblecode.com).

Dictation and voice mode run on your own computer, free and with no daily limit, once you set up its
speech model.

Amble includes no AI model access. You sign in to your own agents and providers, and they bill you.

## Why Remote Desktop?

Agents running on your own machine can use a lot of it, and I want you to be able to keep
developing from whatever device you have to hand. Remote Desktop lets that powerful computer do
the work while you see and control it from somewhere else.

## Does my computer need to stay on?

Yes. Your agents, code and terminals are on it. If it is off or asleep, the other apps have
nothing to connect to.

## Is Amble open source?

No. It is source available. You can read, use, change and share Amble's code under
[PolyForm Shield 1.0.0](LICENSE), but not to provide a product that competes with Amble. Code from
other projects keeps its own licence, the plugin SDK, protocol, client and relay packages
remain under Apache-2.0, and versions published before this change stay under Apache-2.0. [NOTICE](NOTICE) has
the details.

The apps, the program that runs on your computer, the command-line tool and the code they use to
talk through a relay are in this repository. The relay service, Amble Cloud, and the services behind
accounts, subscriptions and billing are not.

## Is cloud hosting available?

Not as a finished product. Amble Cloud is still being worked on, and the phone apps do not include
it.

## Where do my code and messages go?

Your projects stay on your computer. What you ask an agent, and whatever the agent reads to answer,
goes to the AI provider you chose for that agent, under that provider's terms.

If you connect through a relay, that traffic is encrypted between your device and
your computer. Accounts and hosted services keep the information they need to work, such as your
sign-in and how much of your plan you have used.

## Do you track what I do?

The apps in this repository include no third-party advertising, analytics or crash-reporting
library. Hosted services record what they need to run and to apply plan limits.

## Is it safe to let agents run on my computer?

Treat an agent like a person with access to your account on that computer. The agent's own
permission prompts depend on the agent and its mode. Amble's own extra checks, its approval cards
and limits, are off by default; turn them on under Settings > Permissions. Amble does not sandbox
plugins, extensions or project scripts. Install and run only what you trust, and read the
[security policy](SECURITY.md) before you expose your computer to a network.

## Which agents can I use?

Claude Code, Codex, GitHub Copilot, OpenCode and others, with your own accounts and keys. See
[providers](app/docs/providers.md) and [custom providers](app/docs/custom-providers.md).

## Can I change it or make my own version?

Yes. Add plugins and extensions, bring your own providers, or fork it. The licence does not cover
the Amble name and logos; see [TRADEMARKS.md](TRADEMARKS.md). Building from source does not give
access to hosted services or a paid plan.

## Where do I get help?

See [SUPPORT.md](SUPPORT.md). Community help is given when people have time, so there is no
guaranteed response time. Report security problems privately, as described in
[SECURITY.md](SECURITY.md).
