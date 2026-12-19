# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.15.2] - 2026-12-19

### Fixed

- `orrery exec` no longer always fails with "Uncommitted changes detected" on Windows: git pathspec and stash-message arguments now use double quotes, which `cmd.exe` understands (#60).

## [0.15.1] - 2026-05-30

### Fixed

- Review loops now block a step when max iterations are reached without approval instead of marking the step complete.

## [0.15.0] - 2026-05-17

### Changed

- Tightened skill descriptions (`discovery`, `orrery-execute`, `orrery-verify`, `orrery-review`, `orrery-report`, `refine-plan`, `simulate-plan`) to explicitly scope them to orrery plans so non-orrery agents (e.g., codex) stop triggering them for generic coding/planning tasks

## [0.14.4] - 2026-05-02

### Fixed

- Plans with blocked steps were incorrectly archived as complete, preventing resume

## [0.14.3] - 2026-05-02

### Fixed

- `.agent-work/exec.lock` being tracked caused "Uncommitted changes detected" on resume
- Work directory now creates a `.gitignore` to prevent transient runtime files from being tracked

## [0.14.2] - 2026-05-01

### Fixed

- Resume mode was unreachable when all plans had `work_branch` set (regression from `4e0b8b8`)
- Resume command now passes the resolved plan file to the orchestrator (fixes auto-detected plan forwarding)
- Parallel step cherry-pick used wrong git context, silently losing changes from step worktrees

### Added

- Integration test sandbox for running real agents against a controlled target repo (`test/integration/`)

## [0.14.1] - 2026-03-26

### Fixed

- Suppress noisy "Skipping unconfigured agents" warning when using default agent priority (only warn when `ORRERY_AGENT_PRIORITY` is explicitly set)

## [0.14.0] - 2026-03-26

### Added

- `stop` command to halt running orchestrations (supports `--graceful` to finish current step first)

### Fixed

- `resume --plan` no longer attempts to git-commit the plan file when using a worktree, fixing failures when the plan file lives outside the git tree

## [0.13.1] - 2026-03-26

### Fixed

- Failover now triggers on any agent error, not just specific error patterns

## [0.13.0] - 2026-03-01

### Added

- `--on-complete <command>` option for `exec` and `resume` commands to run a shell command when the orchestrator finishes, with plan context passed as `ORRERY_*` environment variables
- `--background` flag on `orrery resume` to run resume as a detached background process with per-plan log file
- Concurrent plan execution via git worktrees: `orrery exec --plan <file>` now runs each plan in an isolated worktree with a per-plan lock, allowing multiple plans to execute simultaneously
- `orrery status --plan <name>` now finds completed plans in the completed directory
- `orrery status` listing shows completed plans in a separate "Completed" section
- Plan detail view shows `completed_at` timestamp and per-plan log file path when available
- Per-plan locks (`exec-<planId>.lock`) enable concurrent `--plan` executions without interference
- `orrery status` shows active per-plan executions with PID, start time, and worktree path
- `orrery resume --plan <file>` automatically detects and resumes inside existing plan worktrees
- `ORRERY_REPO_ROOT` env var ensures `.agent-work/` is found correctly from inside worktrees
- Per-plan log files (`exec-<planId>.log`) for background execution to prevent interleaved output across concurrent plans

### Fixed

- `orrery resume --plan <file>` now correctly re-enters existing worktrees for killed plan executions instead of reporting "No new plans to process"

## [0.12.0] - 2026-02-22

### Added

- Project-scoped isolation: `ORRERY_WORK_DIR` now auto-scopes to a `<basename>-<hash>` subdirectory per project, preventing plan conflicts across repos
- `--background` flag on `orrery exec` to run orchestration as a detached background process with log file
- `--plan <file>` option on `orrery resume` to resume a specific plan without branch auto-detection
- Execution locking prevents concurrent `orrery exec`/`orrery resume` runs within a project
- `orrery status` shows active execution status and detects stale lock files
- `orrery plans-dir` command prints the resolved plans directory path (respects `ORRERY_WORK_DIR`)
- Skill files now use `orrery plans-dir` instead of hardcoded `.agent-work/plans/` paths

## [0.11.0] - 2026-02-08

### Added

- `manual` command and HELP.md reference document for comprehensive CLI documentation

## [0.10.0] - 2026-01-25

### Fixed

- Firewall init script now uses `-exist` flag for ipset commands to prevent errors on re-runs
- Plan step execution now respects plan order: serial steps act as implicit barriers for subsequent steps
- `partitionSteps()` no longer prioritizes parallel steps over serial steps regardless of plan position
- Parallel worktrees now created in `.worktrees/` inside repo instead of at filesystem root
- Parallel step progress now shows batch "(X-Y of Z)" format instead of confusing duplicate counts

### Added

- Parallel execution mode with git worktree isolation via `--parallel` flag or `ORRERY_PARALLEL_ENABLED=true`
- `ORRERY_PARALLEL_MAX` environment variable to control maximum concurrent agents (default: 3)
- Git worktree utilities: `addWorktree`, `removeWorktree`, `listWorktrees`, `getCommitRange`, `cherryPick`, `deleteBranch`
- Discovery skill now includes dependency detection rules, parallelization safety rules, and project structure guidance
- Refine-plan skill now includes dependency detection rules and parallelization safety checks
- Plan validation now warns when parallel steps modify the same files

## [0.9.1] - 2026-01-24

### Fixed

- Preserve original execute agent commit message through review cycles instead of using edit agent's generic message

## [0.9.0] - 2026-01-24

### Added

- `ORRERY_AGENT_TIMEOUT` environment variable to configure agent failover timeout (default: 900000ms / 15 minutes)

### Changed

- Added visual separator between steps in orchestration console output

### Fixed

- Review agent now discovers new/untracked files using `git status --porcelain` instead of only `git diff`

## [0.8.0] - 2026-01-24

### Added

- Review feedback now logged to console with severity, file location, and comment details when issues are found
- Step reports now include `reviews` array with iteration history and feedback for persistence

## [0.7.2] - 2026-01-24

### Fixed

- Fixed E2BIG error when reviewing large diffs by removing embedded context from review prompts; review agent now reads plan files and runs git diff directly

## [0.7.1] - 2026-01-24

### Changed

- CLI version flag changed from `-V` to `-v`
- Simplified `resume` command description
- Added missing directories to npm package files

## [0.7.0] - 2026-01-24

### Changed

- orrery-execute and orrery-verify skills now reference project guideline files (CLAUDE.md, AGENTS.md, etc.) and plan metadata.notes for project-specific guidelines

## [0.6.0] - 2026-01-23

### Added

- Added `--review` flag to enable iterative review/edit loops after each step until approved (or max iterations).
- Added `ORRERY_REVIEW_ENABLED` environment variable to devcontainer template.
- Added `ORRERY_REVIEW_MAX_ITERATIONS` environment variable to control review-edit loop iterations.

### Fixed

- Agents no longer block on expected `.agent-work/` changes made by orchestrator before execution.

### Changed

- `orrery orchestrate` no longer requires `gh` CLI for PR creation; outputs a clickable URL and PR info instead.
- Discovery skill now outputs next step options (refine-plan, simulate-plan, orrery exec) after plan creation.

## [0.5.0]

- Baseline release of the Orrery CLI and workflow orchestration tooling.
- This changelog starts at 0.5.0; earlier versions were not documented.

[Unreleased]: https://github.com/CaseyHaralson/orrery/compare/v0.13.1...HEAD
[0.13.1]: https://github.com/CaseyHaralson/orrery/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/CaseyHaralson/orrery/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/CaseyHaralson/orrery/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/CaseyHaralson/orrery/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/CaseyHaralson/orrery/compare/v0.9.1...v0.10.0
[0.9.1]: https://github.com/CaseyHaralson/orrery/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/CaseyHaralson/orrery/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/CaseyHaralson/orrery/compare/v0.7.2...v0.8.0
[0.7.2]: https://github.com/CaseyHaralson/orrery/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/CaseyHaralson/orrery/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/CaseyHaralson/orrery/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/CaseyHaralson/orrery/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/CaseyHaralson/orrery/releases/tag/v0.5.0
