@AGENTS.md

# CLAUDE.md — frontend ownership for AtlasForge

This file adds Claude-specific frontend rules. It does **not** replace `AGENTS.md` (imported above) or `~/.claude/CLAUDE.md`; where they overlap, the stricter rule wins. Do not edit `AGENTS.md` / `AGENTS_ADDENDUM.md` from here.

## Role and boundaries

Claude owns: frontend engineering, UI/UX, browser testing and visual verification for this repo.

**Frontend (edit freely, under the gates below):**
`src/app/**` (pages, layout, `globals.css`; **not** `src/app/api/**`), `src/components/**`, `*.module.css`, new `src/styles/**`, `scripts/*browser*`/UI verification scripts, `docs/screenshots/**`, `docs/ui-audit/**`, `UI_ROADMAP.md`, `UI_PROGRESS.md`.

**Contract / backend (read-only without explicit approval):**
`src/app/api/**`, `src/lib/{ai,cloud,generation,map,persistence,studio,observability}/**`, `src/lib/geometry/**` (existing files), `src/lib/export/**`, `src/lib/editor/{history,transactions}.ts`, `supabase/**`, `benchmarks/**`, `.github/**`, `vercel.json`, env handling. Consume their interfaces as they are; do not change validators, schema, API shapes or generation output. If the UI needs a change there, record it as a *request* in `UI_ROADMAP.md` §5 and wait for the user to assign an owner.
`src/lib/editor/workspace.ts` mixes UI preferences with document helpers: UI-preference functions may be edited; document-mutation helpers are contract.
Additive **new** pure helpers in `src/lib/geometry/` (e.g. snapping) require approval first.

## Provider isolation (inherited, restated)

Never invoke Codex or any non-Anthropic provider. No automatic fallback. If usage limits are hit, stop and wait. Same-provider delegation is allowed: Sonnet is primary; Opus only for bounded, read-only critique when it clearly adds value. Do not inherit Codex's backend responsibilities.

## Gates (non-negotiable)

1. **UI implementation gate** (`AGENTS.md`): before any broad frontend change — one representative screen from real application components in `/design-preview`, real 1440 px browser screenshot, human approval. A screenshot is not approval. The Dec 5 contract in `docs/editor-ui.md` stays authoritative; `docs/ui-audit/DESIGN_DIRECTION.md` §7 lists the proposed deltas that need approval.
2. **Gate-exempt** work: defects, accessibility and performance fixes that keep the approved layout (roadmap items marked `E`).
3. No public content (marketing, posts, releases, deployments) without explicit approval. Verify every claim you write; mark measurements with their environment.
4. Never replace missing functionality with decorative controls. A control that cannot work must be absent or disabled **with a stated reason**.
5. Do not modify CI workflows or deploy without approval.

## Next.js version warning

This repo uses Next 16 / React 19 with breaking changes. Before writing Next-specific code read the relevant guide in `node_modules/next/dist/docs/`. Heed deprecation notices. (`next dev` here recompiles and reloads continuously on this WSL checkout; use `npm run build` + `next start` for browser checks.)

## Frontend engineering rules

- TypeScript strict, no `any`, no disabled lint/type checks. Keep rendering separate from editor state; keep geometry in world coordinates; UI never mutates documents except through the existing commit/validate path.
- One styling system for new work: CSS Modules + CSS custom-property tokens (target `src/styles/tokens.css`). No hex literals in components; no new Tailwind utility usage in workspace components; no web-font dependency.
- Minimum text 12 px; controls ≥ 32 px desktop / 44 px touch; every control has an accessible name; state is never colour alone; honour `prefers-reduced-motion` and `prefers-color-scheme`.
- Keyboard: shortcuts ignored while typing; Escape cancels only the active interaction (see `DESIGN_DIRECTION.md` §8).
- Performance budget (software-rendered headless baseline in `docs/ui-audit/perf-before.json`): at the 2,000-feature cap, panel toggle/tray open ≤ 150 ms, wheel p95 ≤ 40 ms. Keep pointer-move paths out of React state.
- Prefer many small components over extending `EditorWorkspace.tsx`; do not add to its long-line style. `MapEditor.tsx` is dead code — do not extend it; deletion needs approval.
- Preserve existing functionality while restructuring; update the traceability table in `UI_PROGRESS.md` when a control moves.

## Verification

- Targeted tests while working; at batch boundaries: `npm run lint`, `npm run test`, `npm run build`; browser checks via a production server (`npm run build && next start`), not `next dev`.
- Required browser matrix for UI changes: 1440×900, 1366×768, 900×800, 390×844 × light/dark; keyboard-only pass; axe 0 serious/critical violations; no console errors.
- Real screenshots only (Playwright against the running app). Store before/after pairs under `docs/ui-audit/{before,after}/`.
- Redirect verbose output to log files; read concise summaries first; at most two attempts per failed fix, then report the blocker.

### Running Chromium in this WSL environment

Playwright's Chromium needs `libnspr4`/`libnss3`; there is no sudo. Without installing anything system-wide:

```bash
mkdir -p "$SCRATCH/debs" "$SCRATCH/libs" && cd "$SCRATCH/debs" && apt-get download libnspr4 libnss3
for f in *.deb; do dpkg-deb -x "$f" "$SCRATCH/libs"; done
export LD_LIBRARY_PATH="$SCRATCH/libs/usr/lib/x86_64-linux-gnu"
```

Fonts in this sandbox fall back to DejaVu Sans; typeface-specific judgments need a macOS/Windows check.

## Git and documentation

- Follow the `AGENTS.md` git workflow. The working tree contains **uncommitted Codex-authored doc/script changes**; stage only files this task touched, by explicit path. Never `git add .`/`-A`.
- Commit messages: conventional, scoped; end with the attribution line the harness provides.
- The local branch can carry commits Claude did not author; **ask before pushing** if a push would publish someone else's unpushed commits.
- Keep `UI_PROGRESS.md` current after each batch (what changed, evidence, open questions). Keep `UI_ROADMAP.md` as the plan of record; change priorities there, not ad hoc.
- Responsibility transfers (e.g. taking on backend work) require explicit user approval.
