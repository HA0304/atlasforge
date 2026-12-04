
# AtlasForge — Agent Instructions

## Project
AtlasForge is a browser-based fictionagl map editor.

## Stack
- Next.js App Router
- TypeScript
- Tailwind CSS
- Native SVG rendering
- npm
- Vitest for unit tests
- Vercel deployment

## MVP
1. Canvas with pan and zoom
2. Polygon creation, selection and editing
3. Text labels
4. Browser autosave
5. JSON import/export
6. Undo for editor actions

## Architecture
- Store geometry in fixed world coordinates.
- Keep rendering separate from editor state.
- Separate geometry, serialization and UI modules.
- Use a versioned JSON document format.
- Do not introduce a backend or database.
- Avoid unnecessary dependencies.

## Quality Rules
- Use TypeScript types; avoid `any`.
- Implement real functionality, not mock buttons.
- Add unit tests for pure geometry functions.
- Validate imported JSON.
- Handle empty and malformed maps.
- Do not disable ESLint or TypeScript checks.
- Do not modify CI workflows without approval.
- Never commit credentials or secrets.
- Keep commits scoped and descriptive.

## Completion Checks
- npm run lint
- npm run test
- npm run build

## Git workflow

- Automatically commit and push each completed, verified feature batch.
- Run relevant tests before committing.
- Stage only task-related files, never blindly use `git add .`.
- Use descriptive conventional commit messages.
- Push to the current feature branch only.
- Never push directly to `main`.
- Do not auto-merge pull requests.
- Never force-push, rebase, reset history, delete remote branches, or update unrelated remote branches.
- Never commit credentials, `.env` files, or generated artifacts.
- If tests fail, do not commit or push.
- If a push fails, report the error. Do not attempt destructive fixes.
- Report the commit hash and remote branch after a successful push.

## Token-efficient development rules

- Never dump entire files with cat unless they are small and directly relevant.
- Prefer rg and bounded sed output for source inspection.
- Read architecture documents once per task, not repeatedly.
- Run targeted tests during implementation.
- Run full tests, lint and build only at batch boundaries.
- Redirect verbose test/build output to log files.
- Inspect concise failure summaries before detailed traces.
- Maximum two attempts per failed fix before reporting the blocker.
- Never change test expectations merely to make tests pass.
- Do not skip tests for changed business logic.
- Return only changed files, test results and unresolved issues.
- Commit and push completed, verified task-related changes automatically under the Git workflow above. Deployments require explicit approval.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
