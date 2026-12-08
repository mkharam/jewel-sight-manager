---
name: ship
description: Check, commit and publish a finished change in jewel-sight-manager — merge main, typecheck, tests, lint, commit, push the working branch and main, then confirm the GitHub Pages deploy. Use when work is done and the owner wants it live.
---

1. `git fetch -q origin main && git merge --no-edit origin/main` (other agents push to main — merge, never force).
2. `npx tsc --noEmit -p tsconfig.app.json` · `npx vitest run` · `npx eslint <changed files>` — all clean, or fix first.
3. Commit with a short Arabic message (what changed, in the owner's words) and the attribution trailers the
   session gives you. No model names.
4. Push: `git push -q origin <working branch> && git push -q origin HEAD:main`
   (skip `main` if the owner said «قولي قبل ما تنشر» and hasn't confirmed).
5. Verify, polling every 30 s until the run for your commit completes:
   `gh api "repos/mkharam/jewel-sight-manager/actions/runs?branch=main&per_page=1" --jq '.workflow_runs[0] | "\(.head_sha[0:7]) \(.status) \(.conclusion)"'`
6. Tell the owner in one or two Libyan-Arabic lines what is now live.
