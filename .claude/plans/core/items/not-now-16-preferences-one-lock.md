# 16 · Preferences: one lock per update

## Problem
Inferred from reading; this is a latent lost update.
- `PreferenceStore::set` (`inkblot-core` `preferences.rs:143-147`) runs load → insert →
  persist with no single lock around all three, so two concurrent `preferences_set` calls
  can lose an update.
- `load` holds the `scopes` mutex only across `read_to_string` (`:100-108`).
- `noteExcerpt` calls `preferences_set` 1 s after an autosave whose excerpt changed
  (`src/lib/docExcerpts.js:91-96`), so concurrent sets from different scopes are
  plausible.

An atomic write (temp file plus rename, with or without fsync) would add per-call cost.
It is in PLAN.md's "Not now" as the user's call.

## Change
- Hold one `Mutex` guard for the whole read-modify-write in `set`, and in every other
  mutating method. No change to I/O or format.
- A deterministic concurrency test needs a seam:
  - A `#[cfg(test)]` hook, `before_persist: Option<Arc<Barrier>>`, which `set` waits on
    between insert and persist.
  - The test parks thread A at the barrier, runs thread B's `set` (on the new code it
    blocks on the lock, so B uses a timeout to show it waits), releases A, then asserts
    both keys are present.
  - On today's code, the same sequence loses A's or B's key every time.

## Contract
- The deterministic test passes. Run it against main's `set` first (copy the old body into
  the test as `set_old`) and show it fails there. This proves the test can fail.
- Latency: an `#[ignore]` test times 500 interleaved uncontended `set` calls, old against
  new, on a temp directory. The new median is ≤ the old median + 1%. Taking an uncontended
  mutex costs nanoseconds against milliseconds of file I/O.
- No-regression: `npm run check:rust`, `cd src-tauri && cargo build -q --workspace`, and
  the JS preference-hydration suites (`npm run affected`).

## Risks
None from the list. CLAUDE.md lists preferences.json as private writer data, so test only
on temp directories.

## Depends on
—
