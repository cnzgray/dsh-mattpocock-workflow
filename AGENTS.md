# AGENTS.md

DSH plugin written in TypeScript, managed with pnpm, on Node 24. The full standards live in `CONTRIBUTING.md`.

## Commands

- The only check that must pass before merging: `pnpm check`. Passing it is enough to merge; there are no other gates.
- Build: `pnpm build` (output in `lib/`, not committed).
- Single test: `pnpm vitest run <path>`.

## Directory layering

`core` (pure logic) ← `adapters` (external systems) ← `host` (server-side assembly); `client` (UI) depends only on `protocol` (message types). The dependency direction is checked by dependency-cruiser, and a violation fails `pnpm check`. Each layer's conventions are written in its own directory's README.md.

## Hard rules

- Write only TypeScript; never add hand-written `.js`; use `.ts` suffixes in imports;
- Keep tests next to the source; test names describe behavior, not ticket numbers;
- Do not commit build artifacts, temporary files, or files over 1 MB;
- Commit subject: `<type>(<scope>): <Chinese description>`;
- Never rewrite `main`'s history or force-push to `main`; development branches may be rebased before merge.

Rules a tool can check do not belong here: change the lint, dependency rules or test configuration instead of adding entries to this file.

## Branch model

Single trunk (trunk-based): `main` is the only long-lived branch — no `develop`, `release/*`, or
`staging`. Development branches, including Orca worktree branches named
`<bugfix|feat>/<ticket>[-<slug>]`, fork from `main`, stay short-lived, and are deleted once merged;
merges into `main` are linear — rebase the branch and fast-forward, or squash the PR, never
`--no-ff`; `pr/*` branches exist only to receive external PRs. Releases ride annotated `vX.Y.Z`
tags on `main`, never release branches. See the release process in `CONTRIBUTING.md`.

## Issue tracker, triage labels and domain docs

### Issue tracker

Issues and specs live in GitHub Issues (`cnzgray/dsh-mattpocock-workflow`) and are operated with `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the default labels: status labels `needs-triage` / `needs-info` / `ready-for-agent` / `ready-for-human` / `wontfix`, and classification labels `bug` / `enhancement`. See `docs/agents/triage-labels.md`.

### Domain docs

single-context: the root `GLOSSARY.md` (created as needed) plus `docs/adr/`. See `docs/agents/domain.md`.
