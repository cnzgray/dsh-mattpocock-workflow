English | [简体中文](README.zh-CN.md)

# skills

Skills shipped with the plugin (skill bodies and seed templates are English only, and file names match upstream). The directory structure mirrors upstream [mattpocock/skills](https://github.com/mattpocock/skills):
`skills/<category>/<skill name>/`; skill files keep their upstream file names (such as `issue-tracker-gitea.md`), with no separate directories and no translation copies.
When upstream skills are upgraded, align by the same file name.

## Ticket backend seed templates

Under `engineering/setup-matt-pocock-skills/` there is one seed template per ticket backend; when initializing a workspace, choose one of them and write it into
`docs/agents/issue-tracker.md`. Templates for GitHub, GitLab and local Markdown come with the upstream skills; the one this plugin adds is
the Gitea version: `issue-tracker-gitea.md`.

Conventions for initializing the Gitea backend:

1. When the host of the current workspace's `origin` remote matches the host of a login in `tea logins list --output json`, recommend
   Gitea by default; the user may also choose it manually;
2. If Gitea is chosen but no matching login exists, stop and have the user run `tea login add` first; do not write a configuration that cannot work;
3. When `tea --version` is below 0.16, suggest upgrading; `tea api --include` and `--description-file` depend on this version;
4. The completion criterion is that running `tea api /repos/{owner}/{repo}` in the repository directory returns repository information (`tea repo` only lists repositories
   and cannot judge the current directory);
5. First use `tea labels list --output json` to see which triage labels are missing, then use `tea labels create` to add them, and finally write the seed template.
