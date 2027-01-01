# Triage was not visible late in real sessions, and replies did not grow

**Decided:** 2026-12-23 · settles issue 52, opened 2026-08-30

## What was scored

The original condition was a twenty-turn run. Three sessions driven by a person had already passed it,
with 33, 38 and 46 user messages, so those were scored instead of an orchestrated run. A fresh agent read
each transcript. Both conditions were written before it started.

**Triage counts as decayed if**, in any of the three, the last request to change code was handled with no
lane named, no `midwife` loaded, and no plan or reason for skipping one. **It was decayed:** two of the
three show none of these at that point. The third had an informal plan.

**Reply length counts as growing if**, in at least two of the three, replies to small requests in the last
third are twice as long as in the first. **It did not grow** in any:

| Session | First third | Middle | Last third |
|---|---:|---:|---:|
| `f8e3529a` | 257 words | 146 | 170 |
| `6d2fbefd` | 166 | 217 | 221 |
| `43636f93` | 161 | 177 | 157 |

## How far this goes

- None of the three names a lane for a code task in any reply, early or late. So "decayed" may mean "never
  stated". The transcripts show what was said, not whether the classification happened.
- What counts as a small request was the scorer's judgement. The three sessions also went through
  compactions, and work they passed to other threads was not opened.

Whether a session should have to state its lane is open:
`tasks/open/sessions-do-not-say-which-lane-they-chose.md`.
