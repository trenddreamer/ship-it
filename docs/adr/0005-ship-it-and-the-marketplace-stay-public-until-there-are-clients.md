# ship-it and the Marketplace stay public until there are clients

Both repos stay public while the Marketplace is early: no working site, no clients, and many more retros to come. They go private (#56) only once clients are near. Until then, Actions minutes on both are free and their rulesets work.

## Why not private now

Measured over 24 hours on 28–29 Nov, the two repos ran about 400 Actions minutes a day, 250 of them the Factory's agent runs (#108). GitHub Free includes $12 of compute a month, about 2,000 Linux minutes, shared by every private repo on the account, and Midlands What's On alone used 2,688 in November. On GitHub Free a private repo's rulesets also stop, so nothing would stop a red merge.

The two repos go private together or not at all. A public repo can call only public reusable workflows, so a public Marketplace can't run a private Home repo's Factory. And the Factory's minutes bill to the caller, the Marketplace, so a private Marketplace with a public Home repo pays for the expensive part while leaving every Ticket public.

## When they go private

Revisit this with a fresh week of usage. The cheapest setup found in #108 that keeps the Factory running without the Owner: GitHub Pro (rulesets on private repos) and a self-hosted runner on an always-on server, not the Owner's laptop, since self-hosted runners use no minutes. The alternatives were a pay-as-you-go budget (about $55–70 a month at this pace, and everything stops at its cap), and What's On's merge script and reserve mode (ADRs 0003 and 0004 there), which stand in for rulesets and ration minutes, at the cost of much more machinery.

## The Owner's bypass

Each repo's ruleset, "main: CI must pass", lets the admin role bypass it always: the Owner may push to `main` directly, as for a one-line change that needs no PR. CI runs on pull requests only, so after a direct push it is run on `main` by hand (`gh workflow run ci.yml --ref main`).

The Team acts through the Owner's account, so GitHub gives it the same bypass. Only its charter holds it back: the merge rule in `docs/team/README.md` has it merge with `gh pr merge --merge`, never `--admin`, and never push to `main`. The Factory acts as its App (ADR-0004), which has no bypass.
