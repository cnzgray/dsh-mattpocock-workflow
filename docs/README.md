# Documentation

## Language policy

- **User documentation** is maintained in English, with the Simplified Chinese translation next to
  it as `*.zh-CN.md`. `README.md` and `GLOSSARY.md` are the canonical English files; their
  translations are `README.zh-CN.md` and `GLOSSARY.zh-CN.md`. Every pair starts with a language
  switcher, and a content change updates both files in the same commit.
- **Agent operating docs** (`AGENTS.md`, `docs/agents/*.md`) are English only: they configure the
  agent workflow and are not user documentation.
- **Skill bodies and seed templates** (`skills/<category>/<skill>/**/*.md`) are English only: they
  are prompt content and do not follow the panel language. Directory READMEs are documentation and
  follow the user-documentation rule above.
- **Panel UI** is localized at runtime through DSH's interface language; catalogs live in
  `locale/*.json`, and panel components do not carry their own user-facing literals.
- **Working notes and convention references** under `docs/adr/`, `docs/design/`, `docs/research/`,
  plus `CONTRIBUTING.md` and `docs/local-issues.md`, keep the language they were written in; new
  user-facing documentation follows the English-canonical rule above.

## Guides

Paired documents (English canonical, `*.zh-CN.md` next to it):

| Topic                             | English                       | 简体中文                            |
| --------------------------------- | ----------------------------- | ----------------------------------- |
| Project overview and installation | [README](../README.md)        | [README](../README.zh-CN.md)        |
| Domain terms                      | [GLOSSARY](../GLOSSARY.md)    | [GLOSSARY](../GLOSSARY.zh-CN.md)    |
| Skills shipped with the plugin    | [skills](../skills/README.md) | [skills](../skills/README.zh-CN.md) |

Other docs (kept in their current language):

- [CONTRIBUTING.md](../CONTRIBUTING.md) — development and release guide
- [local-issues.md](local-issues.md) — local ticket format reference
- [ADR 0001](adr/0001-versioned-folder-snapshot-store.md) — snapshot library decision

Agent operating docs (English only):

- [Issue tracker and spec workflow](agents/issue-tracker.md)
- [Triage labels](agents/triage-labels.md)
- [Domain docs](agents/domain.md)
