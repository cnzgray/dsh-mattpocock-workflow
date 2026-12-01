English | [简体中文](README.zh-CN.md)

# dsh-mattpocock-workflow

A MattWorkflow task panel plugin that runs the [mattpocock/skills](https://github.com/mattpocock/skills) workflow inside DSH.

It adds a "MattWorkflow" tab to the right sidebar with four views:

- **List**: reads the current workspace's tickets and the "ready / blocked / closed" counts, supports filtering by status and by "assigned to me / created by me" (the two are independent, can be enabled together to take the union, and combine with the status filter), sorting by status/updated time/created time/number/title, and fills the prompts behind "new feature", "+ bug", "to-spec feature" and each ticket's skill badge into the current session or a new session according to the user's choice.
  "+ New feature" injects the plugin's bundled `/mattwf-feature` and a "one-line requirement" slot, and "+ bug" injects `/mattwf-bug` and three slots: symptom / reproduction steps / expected behavior; the two intake commands only write the report as one raw ticket — bugs get `bug` + `needs-triage`, features get only `needs-triage`, and classification is left to `/triage`; they do not reproduce, read code or split tickets, and after creating the ticket they give the ticket link and one line of next-step advice and stop.
  The intake commands are registered in memory with the plugin and are not written to the user's skills directory.
  The plugin also registers `/mattwf-close`: after changes are merged, when the user explicitly invokes it with the ticket reference, the agent reads the ticket's requirements, the subsequent changes and comments, and judges whether the ticket can be closed; if it can, it first writes the rationale as a comment and then closes the ticket (GitHub / GitLab / Gitea use their respective CLI, local Markdown changes `Status:` to `resolved`); if it cannot close or cannot judge, it only reports what is missing and does not touch the ticket or its status labels.
  "+ to-spec feature" injects `/to-spec` and a "requirement description:" slot without going through intake first: when the requirement is already clear, the skill directly creates a feature ticket with a spec and `ready-for-agent`, which is then split and implemented as needed; ticket creation and labeling both live in the skill body, and the panel does not perform them on the skill's behalf.
  Clicking a ticket row opens the details; the skill badges on list rows and in the detail header share the same judgment, and only a click fills in the corresponding skill's prompt; tickets that cannot be worked show a reason badge and offer no injection entry.
  An open ticket's row and detail header also offer the manual skills (`/research`, `/codebase-design`, `/prototype`) through the same "Manual skills" menu; the panel never recommends them on its own. In the detail header the menu sits just before the close action. Each item names the situation it fits and splits into two actions: the left fills the gesture plus reference (such as `/research #25`) into the current session, the right starts a new session with the same prompt.
  Rows with a body excerpt show a one-line plain-text excerpt under the title (at most 240 code points); rows without one take no space.
  The detail header has a manual refresh button: it re-reads this ticket and syncs the list snapshot; on failure it keeps the old content and explains the reason below the header instead of turning the details into an error page.
  Ticket prompts contain only the skill gesture and the ticket reference (such as `/implement #40`); fetching, implementing, verifying and reviewing are all written in the skill body, and the panel does not restate them.
  The three buttons at the top and the ticket skill badges are all split actions: the primary key fills the current session, and the small arrow on the right opens a new session directly with the same prompt (reusing the current workspace; the draft policy is append and nothing is sent automatically). Session actions in the environment check still only fill the current session.
  When the host does not provide new-session capability, only the small arrow is disabled, and the reason is given in the hover text and in the capability diagnostics.
  By default only unclosed tickets are shown, sorted "ready → blocked → other open → closed"; filters, person toggles, sort key, layout and direction are remembered per workspace and restored when the panel is reopened or that workspace is switched back to.
  Preferences live only in browser local storage and are not cleaned up when a workspace is deleted; at most 50 workspace entries are kept; when storage is unavailable the panel silently falls back to the default view.
  At the right end of the list header, to the left of the layout toggle and in the same segmented group, there is an "inline display" icon (sliders); the popover it opens has four toggles: assignee, author, created time and updated time; author and created time are on by default (matching the inline information before the toggles existed), updated time and assignee are off by default, and all four toggles are remembered per workspace.
  When author and assignee are both shown, each group gets a visible "Author" / "Assignees" label so even identical names stay distinguishable; when only one group is shown, the label is omitted to keep the row compact.
  Created time no longer depends on the author: rows without an author (local Markdown) also show "Created X", and the time is still shown when the author toggle is off; a bare relative created time is kept only when author and created time share a line.
  With "updated time" on, the time area appends "Updated Y"; when it sits next to the created time, both segments carry their prefixes.
  With "assignee" on, assignee names with avatars are shown after the labels (at most two, the rest folded into `+N` with the full list on hover); a missing avatar URL falls back to a colored initial; rows without assignees render no placeholder; the local Markdown backend does not offer the assignee toggle.
  The list supports two layouts, **flat** and **parent-child**, flat by default: the parent-child layout builds a tree from tickets that are loaded and pass the current filters, indents child tickets level by level, and lets a parent row collapse its whole subtree and show the number of visible child tickets; when a parent ticket is filtered out, not yet loaded, in another repository or is a GitLab epic, the child ticket rises to the top level and shows a parent-reference badge, without fabricating a parent row.
  GitHub uses native sub-issues, GitLab uses work item hierarchy (after the list returns, it is filled in with one GraphQL call per batch of up to 100 tickets; on failure only the parent-child layout is disabled and the list works as usual), and local Markdown uses a `Parent:` line; Gitea has no native sub-issues and uses `Part of #<number>` on the first line of the child ticket body.
  Layout only changes the organization: judgment, counts, filtering, sorting, skill badges, prompt injection and details are all unchanged; layout is remembered per workspace, and switching it sends no request.

- **Overview**: gives on one screen the project identity (repository, backend, instance host, snapshot time, sample size), a pressure overview (three tier cards for size / blockage / staleness), key numbers (open backlog, ready capacity, awaiting triage, stale tickets, opened and closed in the last 30 days, net inflow), status and classification composition bars, and at most 5 tickets that most deserve attention first. Each of the three dimensions is tiered on its own, and the overall tier is the heaviest dimension; every conclusion carries the specific fact that triggered it. Clicking a ticket in the attention list switches to the list and locates it. Metrics the backend cannot provide show "unavailable" and state what is missing, rather than approximating with 0 or the updated time; when the sample is truncated, closure-type metrics are marked "may be underestimated" and the net inflow derived from closure counts is marked "may be overestimated";

- **Flow help**: opened by the tips icon at the top of the panel, with tabs by scenario, using vertically laid out SVG flowcharts to explain the intake and triage state machine, the feature chain, the direct-to-spec path when the requirement is already clear, the bug chain, the trade-off between `/grill-with-docs` and `/wayfinder`, and the review, PR and close-ticket steps after implementation (`/mattwf-close`). The diagrams are not clickable, the legend distinguishes the plugin's bundled `mattwf-` commands from matt skills, and nodes where the agent stops and waits for the user to send the next command are marked; entering from the list or the environment check returns to the original view and filters; below the diagrams, a manual-skills catalog lists the gestures the panel never recommends on its own (`/research`, `/codebase-design`, `/prototype`) and the situation each one fits.

- **Environment check**: on opening, automatically checks item by item the home directory, backend selection, whether the backend CLI is installed and logged in, whether the repository is reachable, whether the workspace is initialized, the local ticket directory (only for the local Markdown backend, or when the backend is undetermined), and whether the skills used by the panel are installed. Each failed item gives a remedy matching its cause: workspace, skill and local-ticket items get session actions (fill the prompt only, do not send), CLI, login and remote items get copyable commands and documentation links, and timeouts and probe failures get "re-check". When a prerequisite fails, later items are marked "skipped" and an entry to jump to the root-cause item is offered. The collapsed "capability diagnostics" at the bottom lists whether the DSH host services and UI extension points used by the panel (including new-session capability) are available, and missing items state their impact and how to fix them. The plugin's bundled `mattwf-` commands do not count as "skills the user needs to install". When two or more skills are missing, a "skill bundle install" card appears above the check list, installing all missing skills at once with a single prompt; skills are installed to the user's home directory by default (`~/.agents/skills`, and `~/.dsh/skills` works too) and apply to all workspaces.

The panel itself only reads tickets and the environment: it does not modify tickets, install, log in, change the user's workspace files, or send prompts automatically; ticket creation and closure are performed by the agent using the tracker's own mechanisms as directed by the plugin commands, and the remedy area only provides commands and prompts without executing them.

## Installation

All three methods have the same effect, so pick one; all require DSH `>= 0.2.0-rc.2`.

1. **Install from npm by package name**: `dsh plugin --profile <profile> add @cnzgray/dsh-mattpocock-workflow`.
   This is the only channel that supports checking for updates and upgrading in place from the "Plugins" page; the package is published by CI with trusted publishing (OIDC) and carries provenance.
2. **Install from Git with one command**: `dsh plugin --profile <profile> add github:cnzgray/dsh-mattpocock-workflow`.
   The repository's own `prepare` builds the host entry and the client bundle from source.
3. **Download a prebuilt tarball from a Release**: take
   `cnzgray-dsh-mattpocock-workflow-<version>.tgz` from GitHub Releases, then run
   `dsh plugin --profile <profile> add /absolute/path/<file>.tgz`. The tarball already contains the build artifacts, and installation does not trigger build scripts,
   which suits restricted networks or keeping a pinned version offline.

Desktop profiles are managed by the app itself; install from the "Plugins" page. The installation confirmation states the source (npm version, Git commit or
tarball asset) and whether this installation will run build scripts. The commands above are for self-managed profiles such as web / tui.

### If installation fails

Installing from Git runs the repository's `prepare`, and pnpm 10 and later block dependency build scripts by default. DSH's installation UI offers
**"Allow these scripts and retry"**; click it. With the CLI, add the key suggested by the pnpm error **verbatim** to the profile's
`pnpm-workspace.yaml` (the line `<key>: true` under `allowBuilds`). The key is the spec of this installation; different pnpm versions
may or may not include the trailing commit hash, so use what pnpm prints:

```yaml
allowBuilds:
  '@cnzgray/dsh-mattpocock-workflow@github:cnzgray/dsh-mattpocock-workflow#<commit>': true
```

Installing from a Release tarball does not need this step; installing from npm likewise does not trigger build scripts.

### Uninstall

`dsh plugin --profile <profile> remove @cnzgray/dsh-mattpocock-workflow`; on Desktop, remove it from the "Plugins" page.
Uninstalling also removes the bundle layer from the profile, but does not delete the plugin's own snapshot cache
(`$DSH_HOME/cache/dsh-mattpocock-workflow/`, see below); delete it manually when needed.

## Interface language

Panel copy follows DSH's interface language (Settings → General → Language); Chinese and English are currently provided, and other languages display English
along DSH's fallback chain. After switching languages the panel updates immediately, with no need to refresh the page or reopen the panel. The plugin has no separate
language switch; DSH's language setting is the only source.

- When the host provides the locale service, the plugin registers its own namespace dictionary (`@cnzgray/dsh-mattpocock-workflow`) on the browser side,
  and the panel takes its words through the same translation entry; a locale service that becomes ready after the panel can also connect;
- When the host has no locale service (older DSH), the panel uses its built-in Chinese dictionary and behaves as before the integration;
  the "capability diagnostics" at the bottom of the environment check records the "interface language service" as missing;
- All of the panel's own UI copy lives in `src/client/messages.ts`: Chinese is the source of the key set, and English must cover the same set of keys (a missing translation fails at compile time);
- Prompts injected into the session also follow the interface language, but skill gestures and skill names (such as `/implement`), repository names, ticket references,
  status/classification label literals, commands, paths and links stay as they are;
- The plugin's title and description under "Settings → Plugins" come from the `locale/<language>.json` shipped with the package (English is the baseline);
  `package.json`'s `description` is only a fallback. To add a language, add a dictionary file in the same directory as `en`
  and add the corresponding dictionary in `src/client/messages.ts`; when only Chinese and English are shipped, other languages automatically display English.

The panel saves the most recent successfully fetched ticket data (the local snapshot store) in its own cache directory, so the first screen has data and tickets stay viewable when the remote is unavailable:

- Location: `$DSH_HOME/cache/dsh-mattpocock-workflow/`, or `~/.dsh/cache/dsh-mattpocock-workflow/` when `DSH_HOME` is not set; when the directory is not writable it falls back to the system temporary directory.
- One file per workspace, storing the raw tickets returned by the backend, each ticket's assignees, the current logged-in user and the fetch time, but not judgment results; judgments are recomputed by the current rules.
  Since cache format 7, older entries without structured assignees, excerpts or comment counts are invalidated entirely and fully re-fetched, so data with missing fields is not treated as complete.
- Opening the panel first reads the store (without a remote request), then starts a refresh that brings the store up to date: with a usable store and a backend that supports increments only changed tickets are fetched, otherwise everything is re-fetched. Incremental results are reconciled against the backend's authoritative total; a mismatch (tickets were deleted remotely) makes that run fall back to a full fetch.
- While the panel is open, if the agent creates tickets, changes labels or status, or closes tickets with the tracker CLI, the panel does one incremental refresh itself after that turn ends;
  if what comes back matches what is displayed the UI is left untouched, and only changed data is updated; in either case, filters, sorting, the ticket being viewed and the prompt draft in the input box are unaffected.
- The UI marks whether data is "live" or from the "local cache"; when a refresh fails it keeps the old data and explains the failure, without clearing the screen.
- The cache lives only in the plugin's own directory; it writes neither the workspace nor the repository. After uninstalling the plugin the directory remains on disk; use "Clear local snapshot store" in the environment check, or delete the directory directly.

The ticket backend is chosen automatically from the `origin` remote:

- `github.com` → GitHub, read through `gh`;
- `gitlab.com`, or a self-hosted instance where `glab` is logged in → GitLab, read through `glab`, supporting nested groups;
- a self-hosted Gitea instance where `tea` is logged in → Gitea, read through `tea`;
- anything else (no git, no remote, host mismatch) → local Markdown, reading
  `.scratch/<feature>/issues/*.md`.

The top of the panel marks the current backend (GitHub / GitLab / Gitea / local); the Gitea backend also shows the instance host, making multiple
self-hosted instances easy to tell apart. All four backends share the same judgment, counts, filtering/sorting and prompt injection. GitHub fetches
the current logged-in user, each ticket's structured assignees, body excerpt and comment count in the same GraphQL query; GitLab / Gitea query `/user` once in parallel outside the list, and the list response carries descriptions and comment counts. A failed identity query does not affect the list;
the person filter row simply does not appear. Local Markdown has no authors or assignees, so the person filter row is not shown.

The source of parent-child relations differs by backend, and is used only to organize the list:

- GitHub: the list GraphQL also fetches the parent ticket number and its repository; same-repository parents are stored as `#<number>`, cross-repository ones as the full `owner/repo#<number>`, with no additional request;
- GitLab: the list still goes through the issue API (returning issues and tasks by default), and after it returns, parents are filled in with one
  `workItems` GraphQL call per batch of up to 100 iids; a parent that is an Issue / Task is stored as `#iid`, and an Epic as `&iid` as an out-of-list reference.
  A failed hierarchy query only marks this snapshot as having no parent-child capability, and the list works as usual; when the incremental parent-child capability differs from the store's, it falls back to a full re-fetch;
- Gitea: no native sub-issues, so parent-child capability is a convention: the **first non-empty line** of the child ticket body says `Part of #<number>`
  (that is how tickets published by `to-tickets` attach to their source spec), parsed from the existing list response with no additional request. If this line is not the first non-empty line, carries a blockquote / heading prefix
  or extra text, uses a cross-repository form, or is self-referential, it is treated as having no parent; task lists in a parent's body are not parsed; blocking dependencies are not treated as parents;
- Local Markdown: write `Parent: NN` in the same front matter as `Status:` / `Blocked by:`, and only another ticket existing under the same feature is recognized;
  a `Parent:` in comments, a missing one, self-references and cross-feature references are all treated as having no parent.

GitLab native blocking relations: the first screen waits only for the list, blocker counts first fall back to the description, and native blocker counts are filled in after the list is displayed.
When the list response carries `blocking_issues_count`, support is determined directly; otherwise the instance host is probed once, and when supported, one batch
GraphQL query fetches the blocker counts. When unsupported (the Community edition returns
`200` plus an empty array for the links API) or the probe fails, only the `Blocked by:` description fallback is used, with no per-ticket requests. Probe results are cached per instance host,
so a refresh does not probe again.

## Requirements

- DSH `>= 0.2.0-rc.2`;
- GitHub: GitHub CLI installed and logged in (`gh auth login`);
- GitLab: GitLab CLI installed and logged in (`glab auth login`); a self-hosted instance requires logging in to that instance.
  The minimum supported version is `glab` 1.126 (the version this plugin was verified against); earlier versions are untested, and when login state detection fails it falls back to local Markdown;
- Gitea: `tea` 0.16 or later installed and logged in to the instance (`tea login add`); a self-hosted instance requires logging in to that instance;
- The current workspace is a git repository with a remote; or put tickets directly in `.scratch/<feature>/issues/NN-<slug>.md`
  (see [local ticket conventions](docs/local-issues.md)).
- When a workspace has multiple remotes, `origin` wins; when the same host appears in both `glab` and `tea` login lists, it is treated as
  GitLab.

When `gh` / `glab` / `tea` is missing or not logged in, the list shows the corresponding action hint and offers a "view environment check" entry; a failure to read `.scratch` only shows a file-permission hint.
When a self-hosted GitLab or Gitea is not logged in to the corresponding CLI, the panel falls back to local Markdown and marks "local" at the top; the environment check names whether installation or login is missing,
and gives actionable suggestions such as `gh auth login` / `glab auth login` / `tea login add`.
After the Gitea backend has been selected, if `tea` disappears, the token expires or permissions are insufficient, the list shows an install or re-login hint
(`tea-missing` / `tea-unauthenticated`), and the three Gitea items in the environment check reach the same conclusion.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md). During development, `pnpm dev` watches both the host and client builds, and with DSH HMR
a save refreshes immediately. Each layer's conventions are written in `src/<layer>/README.md`, and the dependency direction is checked by
`.dependency-cruiser.json`; for domain terms see [GLOSSARY.md](GLOSSARY.md).

## License

MIT
