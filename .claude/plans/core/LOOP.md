# Running one core-health item

One item per session. The main session is the **generator**; a fresh subagent is the
**evaluator**.

State passes between sessions through the files in `.claude/plans/core/`, which live on
disk in the working tree. The directory is untracked today. The first session asks the user
once whether to commit it on its own `docs/core-health-plan` branch. Either way,
`progress.json` on disk is the source of truth.

CLAUDE.md binds every step, above all "Never read the writer's documents". Measure only on
`/?mock`, `showcase/fixtures/` and the `tests/unit/` stubs.

## Statuses

- `todo`: not started.
- `doing`: in progress this session.
- `passed`: the evaluator passed it and it is committed on its branch, but it isn't on
  `main` yet.
- `done`: merged into `main`.
- `blocked`: two failed attempts, an unmet gate, or a contract that can't be met without
  breaking the regression rule.

Dependencies count only when `done`. A dependent item must branch from a `main` that
already contains what it depends on, and its `ab --base main` gate must measure against
that same `main`.

## 1. Pick

1. Read `progress.json`. If an item is `doing`, a previous session stopped midway. Check
   its branch: if the work is committed, run step 3 on it. Otherwise `git switch main`,
   leave the branch, and set it back to `todo` (its `attempts` already counts that try).
2. If an item is `passed`, ask the user whether to merge it (CONTRIBUTING.md: merge
   commit, delete the branch).
   - On a merge: set it `done` and record the merge sha.
   - Otherwise leave it, and its dependents stay unavailable.
3. Take the first `todo` item, in file order (rank order), whose `depends_on` are all
   `done`.
4. If it has a `gate`, quote the item's gate text to the user and ask.
   - No → set `blocked`, `last_result: "awaiting sign-off"`, and pick again.
5. Set `doing`, `attempts += 1`, and save.
6. Read the item file and PLAN.md's "Regression rule" section. Read nothing else in
   `.claude/plans/core/` except the baseline numbers the item cites: grep `baseline.md`,
   don't read it whole.

## 2. Generate (main session)

1. Branch from an up-to-date `main` per CONTRIBUTING.md (`<type>/<topic>`, e.g.
   `perf/toolbar-dedupe`).
2. Run the contract's **measuring** commands on the branch before changing anything, and
   keep their output. For `ab` contracts, the gate compares against `main` itself, so
   there's no need to match baseline.md.
3. Make the change in **Change**, and only that. If it goes past about 400 changed lines,
   stop, split the item into two files (`NNa`, `NNb`) with entries in `progress.json`, and
   do only the first.
4. Run the contract's commands. Use the `checks` agent for long runs (`npm run check`,
   `npm run check:rust`, the full `npm test`).
5. Run the `tidy` skill.
6. Commit on the branch, with Conventional Commits and no co-author or "Generated with"
   lines.

## 3. Evaluate (fresh subagent)

Spawn a `general-purpose` subagent with no prior context. Give it the item file path, the
branch name, `git diff main...HEAD --stat`, and this brief:

> You are a skeptical reviewer. Your default is to reject. Models grading their own work
> talk themselves into passing it; you are here to stop that. For this one item:
> (1) Re-run every command in its Contract yourself and record the numbers. Run
>     `perf.mjs ab` only where the Contract names it, and never skip one it names.
> (2) Apply the "Regression rule" in .claude/plans/core/PLAN.md: no primary metric worse
>     after the Holm correction; bundle never larger; for lazy-load items, no first-use
>     regression at either `--after`; no resource-for-resource trade; assertion count
>     never lower.
> (3) Read the whole diff. Look for lost behaviour, weakened, skipped or deleted tests,
>     changed output, relaxed thresholds, and work outside the item's scope.
> (4) Confirm no writer data was touched: mock, fixtures and stubs only.
> Return at most 40 lines: PASS or FAIL, the numbers, and for a FAIL the reasons and what
> would fix them.

## 4. Decide

- **PASS**: set `passed`, and set `last_result` to `"<metric before → after>; <branch>
  <sha>"`. Ask the user whether to merge now. On a yes, merge, then set `done`.
- **FAIL, first attempt**: fix the evaluator's points, then evaluate again with a **new**
  evaluator.
- **FAIL, second attempt**:
  - `git switch main`, and leave the branch unmerged.
  - Set `blocked`, with `last_result` holding the evaluator's reasons.
- Never work on one item more than twice in total.
- Keep `progress.json` valid:
  `node -e "JSON.parse(require('fs').readFileSync('.claude/plans/core/progress.json'))"`.

## 5. Stop

After one item, stop and tell the user:
- The item and its result in one line.
- Anything `passed` that is waiting for a merge.
- The next eligible item, and its gate if it has one.
- That this is a good moment to `/compact`.
