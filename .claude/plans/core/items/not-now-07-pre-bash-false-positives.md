# 07 · The pre-bash hook blocks only what it means to block

## Problem
Measured. Read from `scripts/claude/pre-bash.mjs:29-60`:
- **Recursive grep (`:30-43`).** The command is split into segments on
  `&& || | ; \n`. In each segment, any word matching `/^(e|f)?grep$/` (unless it follows
  `git`) with a `-r`, `-R` or `--recursive` flag blocks, unless an `--exclude-dir` flag is
  present.
- **Huge files (`:44-56`).** `cat`, `head`, `tail`, `less`, `more` or `bat` **anywhere**
  in the command, together with the tokenizer name **anywhere**, blocks. So does `cat`,
  `less`, `more` or `bat` anywhere together with the typeshare path anywhere. `head` and
  `tail` of the typeshare file are allowed.

That gives these measured false positives, three of which hit this planning run:
- `git commit -m "avoid grep -r"`: the segment contains the word `grep` with `-r`.
- A heredoc body line `grep -r foo`: newline splitting makes it a segment.
- `node -e '…'` or a script string containing `grep -r` text.
- `echo "<typeshare path>" && cat README.md`, and
  `rg -o … <tokenizer> | sort | uniq -c` followed by a `head` elsewhere: the file-name
  and verb tests don't need to be in the same segment.

What is **not** blocked today, and stays unblocked: `bash -c 'grep -r x .'` (the word is
`'grep`).

## Change
- Keep the current rules and add precision only:
  1. **The recursive-grep test** works on a blanked copy of the command:
     - Heredoc bodies are blanked, **except** a heredoc fed to `bash`, `sh`, `zsh`,
       `node`, `python` or `python3`. Its body is code, so it keeps today's per-line
       treatment.
     - The contents of single-quoted strings are blanked.
     - In double-quoted strings, everything is blanked except `$( … )` and backtick
       substitutions, which are code.
     - Quote characters stay, so segments split where they do today.
  2. **The huge-file test** works on the **original, unblanked** text, per segment.
     Segments are found by splitting the blanked copy and taking the same character
     ranges from the original. So the verb and the file must be in the same segment,
     but a quoted path still counts. A `$( … )` inside quotes is its own segment.
- Unchanged: the `/^(e|f)?grep$/` word rule (fgrep included), the `git grep` allowance,
  the `--exclude-dir` allowance, `xargs`/`find -exec`/`time`/`env`/`sudo` before grep
  (still blocked, since the grep word is in the segment), and all messages.
- Put the blanking helper in `scripts/claude/shellText.mjs` (≤60 lines, with a header).
- Extend **`tests/unit/hooks.mjs`** (it already covers pre-bash at `:49-53`) rather than
  adding a suite.

## Contract
- New cases in `hooks.mjs`.
  - **Unchanged blocks:** `grep -rn foo src`, `fgrep -r x .`, `egrep -R x .`,
    `xargs grep -r x`, `find . -name '*.js' -exec grep -r x {} \;`, `time grep -r x .`,
    `env A=1 grep -r x .`, `sudo grep -rn x .`, `cat` of the typeshare file,
    `cat`/`head`/`tail`/`bat` of the tokenizer, `cat <typeshare> | rg x`,
    `cat "src/types/inkblot-core.ts"`, `less '<tokenizer path>'`, `echo "$(cat src/types/inkblot-core.ts)"`,
    a backtick `cat src/types/inkblot-core.ts` inside double quotes, `bash <<EOF` with a body line
    `grep -r x .`, and `node <<EOF` with a body that runs `cat src/types/inkblot-core.ts`.
  - **Unchanged allows:** `git grep -r foo`, `grep -r --exclude-dir=node_modules x .`,
    `rg foo src | grep -v bar`, `head -5` of the typeshare file, and
    `bash -c 'grep -r x .'`.
  - **Now allowed:** the commit message, the heredoc body, the `node -e` string, the
    `echo … && cat README.md` case, and an `rg -o` of the tokenizer with a `head` in
    another segment.
- Each "unchanged" case is run against **main's** hook as well, via a temp worktree, and
  gives the same exit code. That proves the cases reflect today.
- Latency: 20 interleaved runs per side of
  `node scripts/claude/pre-bash.mjs < case.json`. The head median is ≤ the base median
  + 2 ms. Process start dominates both.
- No-regression: `npm test -- hooks` and `npm run check`.

## Risks
None from the list. `private-writing.mjs` is untouched.

## Depends on
—
