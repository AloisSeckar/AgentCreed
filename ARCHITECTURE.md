# AgentCreed

Generic content shipped to target projects is in [src/ARCHITECTURE.md](./src/ARCHITECTURE.md). Rules for handling this file are defined in [src/AGENTS.md](./src/AGENTS.md).

## Overview

Methodology framework for AI-assisted development, shipped as an NPM CLI (`agentcreed`) that scaffolds and merges instruction files (`AGENTS.md`, `ARCHITECTURE.md`, `SECURITY.md`) and agent skills into a target project.

## Tech Stack

| Category        | Technology                                                    |
| --------------- | ------------------------------------------------------------- |
| Language        | JavaScript (ES modules, `"type": "module"`)                   |
| Runtime         | Node.js >=22.13.0 (`engines` field)                           |
| Package manager | pnpm 12.23.0 (`packageManager` field)                         |
| Dependencies    | `elrh-cosca` ^0.6.0 (CLI helpers: prompts, messages, file IO) |
| Testing         | Vitest ^5.1.2 with Vitest snapshots                           |
| Infrastructure  | None (no CI workflows, no containers)                         |

## Architecture

Single-package CLI. Templates are not bundled - they are downloaded at runtime from GitHub release tag `v<CREED_VERSION>` (`src/` folder).

```text
npx agentcreed <cmd> [true|false]
        │
   bin/cli.js ──► bin/setup.js  ──► download src/<file> from GitHub (CREED_FILES_URL)
   (`update` logs deprecation        ├─ missing file → create from template
    warning and delegates here)      └─ existing file → merge in memory (preserving CRLF), write if changed
```

Setup also updates `.creed/.meta` (`CREED_META_FILE`) via `updateMetaFile()` with `version: <CREED_VERSION>` and `check: never`, preserving other entries and without downloading a template. Whether `.creed/.meta` already existed before updating determines the closing skill hint (`creed-check` if it existed, `creed-scan` otherwise).

Just before that, it calls `setupAgentSettings()` (`bin/utils/install.js`), which always prompts (regardless of automatic mode) with one multi-choice question over the entries of `CREED_AGENT_SETTINGS` and merges the picked agent permission files (`.vscode/settings.json`, `.claude/settings.json`, `.gemini/settings.json`, `.cursor/cli.json`) via `updateJsonFile` from the template of the same path. Only the listed key paths are merged; dots inside a VS Code setting ID are escaped with a backslash so it stays a flat key.

The `creed-check` skill (not the CLI) updates `check` in `.creed/.meta` with the timestamp of its last run. Setting `check: never` during setup lets the next `creed-scan` or `creed-check` run skip the git status and pull check of `creed-dev`.

Before every write to an existing or new managed path, the CLI verifies through `elrh-cosca` (`pathExists`, `updateJsonFile`, `updateYamlFile`) that the path resolves inside the working directory, so symlinks or junctions pointing outside are rejected. Setup calls `pathExists` directly when choosing between creating and merging a file, and `assertContained()` in `bin/utils/install.js` repeats the check in `writeContainedFile()`.

Managed content is delimited by `CREED_BLOCK_BEGIN` / `CREED_BLOCK_END` marker lines. Each processed file ends up with exactly one managed block: setup replaces an existing block entirely with the template block and adds it when missing. The merged document is: custom H1 (or template headline) → managed block → user content (anything outside the block, which includes text found before it). For skills, the frontmatter always comes from the template. Files with several blocks are rejected.

## Key Directories

- `bin/` - CLI entry (`cli.js`, where `update` is a deprecated alias) and setup command implementation (`setup.js`)
- `bin/utils/` - shared constants (version, template URL, markers, managed file list) and `install.js` (template download, merge/replace of managed blocks, metadata file updating)
- `src/` - templates distributed to target projects (`AGENTS.md`, `ARCHITECTURE.md`, `SECURITY.md`, `.creed/SUGGESTIONS.md`, `.creed/BACKLOG.md`, `.creed/JOURNAL.md`, `.agents/skills/*`, and agent permission configs `.vscode/settings.json`, `.claude/settings.json`, `.gemini/settings.json`, `.cursor/cli.json`); root `AGENTS.md`, `ARCHITECTURE.md` and `SECURITY.md` point to them and add project-specific content
- `.agents/skills/` - stub skills pointing to `src/.agents/skills/` so agent harnesses discover them in this repo; running `setup` or `update` here would merge full template content into them
- `test/` - Vitest suite for setup and CLI behavior (temporary directories inside the project, mocked `https.get` and `readline`, Vitest snapshots)
- `playground/` - manual sandbox; `test.js` runs the CLI against `void/` (empty project) and `established/` (pre-existing files)
- `.creed/` - versioned agent work files; `SUGGESTIONS.md` (pending findings about agent instructions), `BACKLOG.md` (pending project tasks) and `JOURNAL.md` (open journal of decisions and lessons learned) are merged/updated by setup and update like other managed files, and `.meta` stores `key: value` metadata (`version` and `check` timestamp or `never`) updated by setup and `creed-check`
- `.vscode/` - editor file associations and VS Code terminal auto-approve permissions (`settings.json`)

The `README.md` describes usage and merge behavior.

Skills shipped in `src/.agents/skills/`:

- `creed-dev` - wrapping skill with high-level way of working
- `creed-scan` - scaffolds project-specific info (based on <https://www.skills.sh/cloudai-x/claude-workflow-v2/analyzing-projects>)
- `creed-check` - checks consistency of instruction files and accuracy of documentation
- `creed-explain` - explains what the agent did in the last iteration and why
- `creed-qa` - on an explicit request, reviews uncommitted changes (or the whole project if the worktree is clean) and records actionable findings

## Entry Points

- CLI: `bin/cli.js` (`bin.agentcreed` in `package.json`)
- Package main: `index.js` (prints usage hint only)
- Tests: `pnpm test`
- Manual sandbox: `node playground/test.js setup|update` (hits GitHub, modifies playground files)

## Conventions

- ESM imports, `node:` prefix for built-ins
- No semicolons (unless required by syntax), single quotes, 2-space indentation
- LF line endings in the repository (via `.gitattributes`)
- Exported functions are documented with JSDoc; exported constants have one-line `/** */` comments.
- Managed file paths are defined in `bin/utils/constants.js` and reused across CLI code.
- The CLI prefers `elrh-cosca` helpers for file operations and also uses Node.js filesystem APIs.

## Quick Commands

| Action  | Command                             |
| ------- | ----------------------------------- |
| Install | `pnpm install`                      |
| Test    | `pnpm test`                         |
| Try CLI | `node playground/test.js setup`     |

No lint, format, build or git-hook tooling is configured.
