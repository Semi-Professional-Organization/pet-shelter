# The outside judge

This file is for other work. On repository work, the lane and `AGENTS.md` decide the reviews and the judges.

Felix, October 2026: "Do not ask the model to judge itself... insist on outside validation. Ideally that's a tool the model can run to get feedback immediately." This file explains how to do that.

## Order of judges
1. **A tool that measures.** Tests, `ffprobe`, a loudness meter, Lighthouse, axe, a schema validator, a query re-run that reproduces a number, a rendered screenshot. Tools are fast, cheap and can't be flattered. Run them first and fix what they find.
2. **A different model.** A model of another family than yours, by the command of the section "In this repository" in `SKILL.md` for your runtime: a Claude author gets the Codex judge, and a Codex author gets the Claude judge. Both run read-only and persist nothing. A different model family has different blind spots from yours.
3. **A fresh instance.** If the other family isn't installed or is stopped, or gives no verdict after the retry below, use a fresh process of your own family with no conversation history and read-only file access, by the command of that section for that family. Note which judge ran, and every attempt that failed.

Independence is stated, not assumed. Compare the judge's model family with yours, and report one of `different_family`, `same_family_fresh_context` or `unknown`. A same-family judge still beats self-grading, but it shares more of your blind spots.

**Fails closed.** A reply counts as a verdict only if every dimension has a number from 1 to 10 and a line of evidence, plus a top fault and a fix. Anything else is `invalid`. A judge that exits cleanly with no readable verdict gets one retry. If the retry also has none, go to the next judge in the order above, and if none is left, report it as no verdict. Keep each failed reply in your notes, so the failure can be diagnosed. Write each verdict as a new entry and name the files it judged.

If none of these can run, record `"judge: none available: <reason>"` in `gaps`. Never fill the hole with your own score.

## What the judge sees
- **The brief:** what was asked, who it's for, the money moment, the bar. Write it as the person and the audience would state it.
- **The artifact:** the deliverable itself as the person will receive it.
- **The evidence:** tool reports, screenshots, contact sheets, the fact sheet.
- **Not** your verdict, your reasoning, your flight log or your opinion of how it went. A judge that knows what you think anchors on it.

Nothing copies the artifacts or redacts them for you: you build the folder by hand, and the section "In this repository" says what may go into it. Per-person privacy rules live in the profile.

## Preparing each medium
Prepare each medium by hand:
| Medium | What the judge gets |
|---|---|
| Video (.mp4, .mov, .webm, .m4v) | `ffprobe` summary (duration, resolution, fps, audio, loudness if measured), a contact sheet of ~24 evenly spaced frames, a **hook sheet** (first 3 s) and a **CTA sheet** (last 6 s), and a whisper transcript with timestamps. |
| Web page (.html) | Rendered screenshots at 390 px (mobile) and 1440 px (desktop) via headless Chrome, plus the HTML source. |
| Images | The images themselves. |
| Text, markdown, data, code | The files, read directly by the judge in its sandbox. |
| A folder | Everything inside, with the rules above applied per file. |

Stills and a transcript can't show a video's pacing, its sound or how a cut feels. Measure those with tools (cut timing, loudness, silence gaps), pass the numbers in as evidence, and tell the person what the judge couldn't see.

If a medium needs a capture that the table does not list (say, a live app that has to be clicked through), make it yourself: screenshots, a GIF, a recording or a log. Then pass those in as artifacts.

## The rubric
Each dimension is scored 1–10, and each score comes with one line of evidence.
| Dimension | The question |
|---|---|
| **fit** | Does it do exactly what was asked, for the person and audience in the brief? |
| **depth** | Is the top professional's method visible, built from raw material with real instruments? Is it correct? |
| **craft** | No rough edges, intentional choices, a bespoke rather than generic feel? Does it follow the fundamentals of its medium? |
| **money_moment** | How well does it drive the decision it exists to cause (the CTA, the buy, the yes)? |
| **truth** | Is every claim sourced or verifiable, with nothing invented and unknowns labelled? |
| **delight** | Is there something unasked-for that is obviously right and that the person would keep? |

The judge also names the **top fault** (the single change that would most improve the work) and the **would-keep list** (the unasked-for things a reader would keep).

**Default bar:** every dimension ≥ 8 and truth ≥ 9. A truth failure is a fail regardless of the other scores. Raise the bar for Max runs or for reusable work.

## The loop
Before an expensive build, judge the plan, script or storyboard as round 0. It is logged but never counts as the verdict on the finished work.

```
round 1: judge → fix the top fault (and anything truth-related) → round 2: judge → ...
```
- Fix the **top fault** first. It's usually worth more than everything else on the list combined.
- Re-run the tool checks after every fix, because fixes break things.
- Stop when the bar is met or the tier's rounds are used up (Lean 1, Standard 3, Max 5). If the bar isn't met, report the last verdict as it stands and own it in the gaps as `"bar: ..."`. That's an honest result, not a failure of the skill. A final fail that no gap owns is not an honest report.
- For Max: build two variants and judge them blind: give the judge both in both orders with neutral labels, and name a winner only when the two orders agree. A judge that picks whichever entry it saw first (or second) both times is showing position bias, so call it `no_consistent_winner`. Then the same judge command run with another model (`-m` for Codex, `--model` for Claude) scores the final version too. Both runs must pass on the same final version, and you note which files that was.

## Reading the verdict
Read the verdict that the judge returns: `verdict`, `scores`, `top_fault`, `fix`, `would_keep` and your note on independence. In our own tests one blind pairwise order picked the second-shown entry both times, so pair a blind A/B with an absolute score of each candidate when the call matters. If the judge was stopped, gave no verdict, gave an invalid one, or could not run, there is no verdict. Say so, and don't guess what it would have said.

## Writing the brief file
```markdown
# Brief
Ask (verbatim): <the person's words>
Deliverable: <what exactly is being judged>
Audience: <who will see it, and in what situation (scrolling a phone, deciding to buy...)>
Money moment: <the decision it exists to cause>
Stretch targets: <the measurable ones, with how they were measured>
Constraints: <brand rules, length, platform, facts that must hold>
Run limits: <what this run could not do, e.g. nothing sent, no live checkout, no production writes. Put these in from round 1 so the judge scores the work against what was possible; changing the brief mid-loop resets the comparison>
Facts the judge can check against: <path to fact sheet or source data, if any>
```
