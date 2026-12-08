Read [CONTRIBUTING.md](https://github.com/AmbleCode/Amble/blob/main/CONTRIBUTING.md) first. Do not report a vulnerability in a pull
request.

## Problem

<!-- What was wrong or missing, from the user's point of view. Link the issue. -->

## Change

<!-- What you changed, and anything you deliberately left out. -->

## Testing

<!-- Commands you ran and their results. For interface changes, screenshots or a recording from
each affected platform. Name the platforms you could not test. -->

## Checklist

- [ ] One focused change
- [ ] Tests cover the new behaviour and fail without the change
- [ ] `npm run typecheck`, `node scripts/lint-ratchet.mjs` and `npm run format:check` pass in `app/`, and
      the change adds no `npm run lint` errors
- [ ] Failures a user can see carry a diagnostic code
- [ ] No new security claim that the code does not enforce
- [ ] Protocol changes work with older clients and daemons, or there is no protocol change
- [ ] `node scripts/check-change-notices.mjs` and `node scripts/check-licences.mjs` pass
- [ ] Copied code or assets are named here, with their source and licence, or there are none
- [ ] Commits are signed off (`git commit -s`; proposed term, see CONTRIBUTING.md)
