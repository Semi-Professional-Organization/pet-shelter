# The agent scripts met their cost target, and no further command is built

**Decided:** 2026-12-23, by the owner on the figures below · settles issues 159 and 162

## What was measured

`node scripts/agent.mjs usage --price-as claude-opus-5-5`, from the merge of the context meter
(`e6fafab4`, 2026-10-21) to 2026-12-23, against the baseline taken before it. Dollars are list-price
equivalents.

| Measure | Baseline | Target | Since the meter |
|---|---:|---:|---:|
| Mean cost of a main-session request | $0.143 | at least 20% lower | $0.104, 27% lower |
| Cold resumes, as a share of cost | 10.2% | below 5% | 2.3% |
| What a `pr` command could still save | 1.1% | | 1.2% |
| What a `gates` command could still save | 1.4% | | 0.7% |

The work differed between the two periods, so this shows the target was met and not that the meter
alone did it. `usage` cannot see quality.

**So `pr` and `gates` are not built**, nor the commands planned after them. Together they could save
about 2% of cost, less than building and maintaining them is likely to take.

## The kill conditions

1. **Mean cost not 10% lower once `pr` and `gates` had merged:** never came due, since they are not built.
2. **A command used in under half of its family's calls:** not judged. The only family with a command is
   `orient`, and only its short form exists, which runs as a hook.
3. **Fewer than three of the first five sessions past 300K handing off before 500K:** did not fire. Four
   of the five did.
4. **`recall` not called in the sessions that continue the first five hand-offs:** did not fire as
   written, so **`recall` stays**. The first two hand-offs were written while the meter was being built,
   and the sessions that continued them each searched the session before: `28c4bf74`
   searched `5fbaaa5d`, and `2f246382` searched `28c4bf74`. Counted only from the merge, which the condition
   does not say, it would have fired: none of the sessions that continued the next five called it. A later
   one did: `2efdfebf` ran several searches on 2026-12-23 to continue the volunteer intake work.

## What stays as it is

Limits declined in review and still true, for whoever next changes these scripts:

- `recall` with no `--session` refuses when hand-offs from two or more other sessions are present, and it
  does not take a hand-off's path. It holds a whole transcript in memory while it searches.
- The meter's markers and `recall`'s logs assume one user per temp folder, as on Windows.
- `usage`, `meter`, `ledger` and `recall` each parse their own command line; `parseArgs` from `node:util`
  could replace all four.
- An assistant line with no usage counts as a request of 0 tokens. A hand-off whose header was edited by
  hand reads as unknown, and `ledger handoff` then refuses to replace it.
- The meter's hook added 0.34 s to a tool call when measured on 2026-10-21, of which 0.22 s is starting
  node.
- Whether `CLAUDE_CODE_SESSION_ID` is right after `/clear` was not checked.

## The usage command's known misses

They are left in place, because nothing is built on the shares any more. Only the first was measured:

- A `|` or `;` inside an unquoted `$( … )` splits the command there. It changed the family of 1 call in
  14,004, at most 0.01 percentage points of any share.
- `vitest run unit` runs a whole tier but reads as a targeted run. None of 862 targeted runs did this.
- A `package.json` script that passes a name filter would read as passing a path. No script does.
- Not measured: a message typed while a long tool runs is counted two ways; the first request of a resumed
  transcript counts wholly as expiry cost; a fork on a file system without creation times can own its
  parent's requests; each call is parsed several times.

**This would be reopened by** a mean cost per main-session request back above $0.114, which is 20% under
the baseline.
