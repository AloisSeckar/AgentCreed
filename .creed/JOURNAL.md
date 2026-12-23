# Journal

Refer to [/src/.creed/JOURNAL.md](../src/.creed/JOURNAL.md) for description and usage details of this file.

Project decisions and lessons learned follow:

## 2026-12-23

- `creed-qa` picks its scope from the worktree: uncommitted changes only when dirty, the whole project when clean. It skips the `creed-dev` worktree check because users often run it before committing.
- `creed-qa` logs at most 10 new findings per run, so weaker models do not fill the backlog with weak items.
- `creed-dev` uses one limit of 3 consecutive failed attempts for all troubleshooting. The older limit of 2 attempts for a repeating build or test failure contradicted it and was removed.

## 2026-12-20

- Keep test fixtures and symlink targets inside the project to comply with filesystem boundaries.
