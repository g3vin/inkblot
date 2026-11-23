# 07 · The pre-bash hook blocks only what it means to block

## Problem
Measured. `scripts/claude/pre-bash.mjs` matches patterns against the whole command string:
`:29-40` for recursive grep, and `:45-53` for `cat` of the typeshare output and
`cat`/`head` of the tokenizer JSON. A `head` of the typeshare file is allowed today.

It blocks innocent commands:
- `git commit -m "avoid grep -r"`, with exit 2.
- A heredoc whose **body** contains `grep -r`.
- Any command that names the typeshare file anywhere and also contains `cat`, even when
  `cat` acts on another file. The test at `:50` matches anywhere in the string.

This planning run hit it three times. Each false block costs a retry and teaches agents to
distrust the hook.

## Change
- `scripts/claude/shellWords.mjs` (≤150 lines, with a header) splits a command into simple
  commands on `;`, `&&`, `||`, `|` and newlines, outside quotes. It drops heredoc bodies
  (`<<TAG` … `TAG`) and the contents of quoted strings that are **arguments of non-shell
  commands**, such as a commit message.
- Recursive grep is blocked when any word of a simple command is `grep`, `egrep` or
  `rgrep`, and that grep's own flags include `-r`, `-R` or `--recursive`.
- Wrapper words (`xargs`, `find … -exec`, `time`, `env`, `sudo`, `nice`, `command`) are
  skipped when locating the grep word, so everything blocked today stays blocked.
  `sh -c '…'` and `bash -c '…'` have their string argument parsed recursively.
- A huge-file read is blocked when `cat`, `head`, `tail`, `less`, `more` or `bat` takes
  that file as an argument in the same simple command. The current per-file rules carry
  over unchanged: `head` of the typeshare file stays allowed, as today.
- Messages are unchanged. `private-writing.mjs` is untouched.
- New suite `tests/unit/claudehooks.mjs`, added to SUITES, feeds hook JSON on stdin and
  asserts exit codes for a table of 30 or more commands.
  - **True positives**, all blocked today and still blocked:
    - plain `grep -r`, `-R` and `--recursive`
    - `xargs grep -r`, `find . -exec grep -r x {} \;`, `time grep -r`, `env X=1 grep -r`,
      `sudo grep -rn`, `bash -c 'grep -r x .'`
    - `cat` of the typeshare file
    - `cat`, `head`, `tail` and `bat` of the tokenizer
    - `cat <typeshare> | rg x`
  - **False positives**, now allowed: the commit message, the heredoc body, and
    `echo "<typeshare path>" && cat README.md`.
  - Unchanged cases: `rg` on any file, and `head` of the typeshare file.

## Contract
- `npm test -- claudehooks` passes.
- Before the change, run the same table against `main`'s hook in a temp worktree: every
  true positive exits 2 there too. This proves the table matches today's behaviour.
- Hook latency per call is no higher than main's. Measure
  `time node scripts/claude/pre-bash.mjs < case.json` 20 times on each side, interleaved;
  the head median is ≤ the base median + 2 ms.
- No-regression: `npm run check`.

## Risks
None from the list. A parser gap could let a real recursive grep through, which is why the
true-positive table is checked against main first.

## Depends on
—
