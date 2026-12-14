# Gemini CLI planning and review

Use Gemini CLI for planning before substantive implementation and for review before handoff. Run it from the repository root.

## Project rules

- Read `AGENTS.md` first and treat it as the authoritative project policy.
- Read `README.md` for project architecture and setup, then task-specific guides in `docs/` that apply.
- Preserve unrelated changes and existing functionality.
- Keep credentials and environment secrets outside prompts and repository files.

## Cost and run limits

- Treat each Gemini run as a deliberate use of paid resources. Prepare focused context and finish local validation before review.
- Combine related changes into one review. Reuse completed findings; repeat only after material fixes, an incomplete run, or an explicit request.
- Run Gemini checks sequentially, with at least 60 seconds between separate runs.
- If Gemini reports a spending-cap limit, stop retries and report the blocker. Do not change spending limits, models, or thinking levels without direction.

## Setup

Install the official CLI if it is not already available:

```sh
npm install --global @google/gemini-cli
gemini --version
```

Start Gemini from this directory:

```sh
gemini
```

On first use, trust this project directory at the workspace prompt and sign in using the supported Google sign-in flow. Keep credentials outside this repository. Check loaded context with `/memory show` when needed.

## Planning

Before substantive implementation, ask Gemini for a plan:

```sh
gemini --approval-mode=plan --prompt 'Plan this task: <task>. Start with these reference files: <paths>. Read AGENTS.md, README.md, relevant task guidance, and code directly related to this task. Return affected files, implementation steps, Payload access-control and data-integrity risks where relevant, and focused validation. Do not implement changes.'
```

Replace `<task>` with the actual requirements and constraints, `<paths>` with the nearest applicable reference files (or say none apply), and include expected behavior. Check the plan against the code and resolve material gaps before making changes. Do not launch another Gemini process from inside a Gemini session; within Gemini, use `/plan <task>` instead.

## Review

After implementation and focused validation, ask Gemini to review the changes:

```sh
gemini --approval-mode=plan --prompt 'Review this task: <task>. Review only these changed files: <paths>. Validation results: <validation>. Read AGENTS.md and the supplied staged and unstaged diffs for those paths. Read listed untracked files directly. Inspect surrounding code or direct callers only to verify a concrete potential issue. Report actionable bugs, regressions, access-control issues, and missing tests caused by these changes. Include severity, file, line, and reasoning. Do not edit files. State explicitly if there are no findings, and list inspection limits.'
```

Replace `<task>`, `<paths>`, and `<validation>` with the task, explicit changed-file list, and completed checks plus anything not run. Include relevant tests and untracked files. Supply sanitized diffs for those paths because plan mode can deny Git inspection; exclude secrets and unrelated changes. For committed changes, provide exact base and head revisions and limit the diff to the listed paths. For generated files, include the source schema or component changes and corresponding generated diff sections. Expand scope only to investigate a concrete potential issue. Check each finding against the code, fix confirmed problems within scope, and run relevant validation after fixes. Request another focused review after material fixes. Report unresolved findings and validation limits at handoff. Treat Gemini output as advice, not proof.

## Execution and troubleshooting

- Start Gemini from the repository root so `AGENTS.md`, `GEMINI.md`, and relevant changed files are in its workspace.
- Run application commands from their prescribed directories. Use `--approval-mode=plan` for headless planning and review. Do not use `--yolo` or auto-edit mode.
- If Gemini reports that `GEMINI_API_KEY` is missing, that alone does not prove the user is signed out. Use the approved execution and authentication flow; do not ask for or expose secrets, rotate keys, or change auth settings without authorization.
- If a sandbox run fails because it cannot access existing CLI authentication, request the runner's standard host-execution approval and retry the same read-only command with existing auth. Do not bypass approval with another tool. If authentication also fails, report the error without secrets; use the existing interactive Google sign-in when appropriate.
- Plan mode can deny shell commands, scripts, or Git inspection. If inspection is denied, provide Gemini with sanitized status, diffs, and relevant code. Do not broaden permissions to bypass these limits.
- Exclude `.env` files, tokens, keys, raw authentication settings, credential output, and raw database rows from supplied context.
- Wait for process completion and a substantive response before reporting planning or review as complete. If a run hangs or returns only blank output, stop it cleanly. Report partial reviews, exact blockers, and omitted steps honestly.

## Validation

Follow the validation commands required by `AGENTS.md` and the task-specific guide. Available project commands include:

- `pnpm generate:types` after Payload schema changes.
- `pnpm generate:importmap` after adding or changing admin components.
- `pnpm lint` for lint checks.
- `pnpm test:int` and `pnpm test:e2e` for the corresponding test suites when required by the task.
- `pnpm build` for a production build when appropriate.

For Payload changes, check access control, transaction handling in hooks, generated types, and admin import maps where relevant. If Gemini cannot run, report the exact blocker and the omitted planning or review step.

## References

- [Official installation guide](https://geminicli.com/docs/get-started/installation/)
- [Authentication guide](https://geminicli.com/docs/get-started/authentication/)
- [Plan mode](https://geminicli.com/docs/cli/plan-mode/)
- [Configuration reference](https://geminicli.com/docs/reference/configuration/)
