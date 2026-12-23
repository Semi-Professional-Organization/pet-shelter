# The code-review pass

`AGENTS.md`, section "The code-review pass", says when a pass is required and which files count as
code. This file holds the nine points of that rule. Read it in any lane before you start, count or
post a pass.

1. Before launch, pin the PR base branch and both commits with
   `gh pr view <number> --json baseRefName,baseRefOid,headRefOid`. List changed code paths between
   their merge base and the pinned head with rename detection off. Separate paths present at the
   head from paths removed since the merge base. Give both lists and the full head and merge-base
   SHAs to a new read-only context that did not write the code or share the conversation. It changes
   no file and no branch. Its one git write is `git fetch origin <sha>`.
   It reads present paths at the head and removed paths at the merge base using `git show <sha>:<path>`
   or a clean checkout at that commit. It checks surviving references at the head for breakage from
   each removal, and reviews for bugs, broken rules, and false comments or claims.
   It stays on the task. It finds the lines that the pull request adds or changes with
   `git diff --no-renames <merge base> <head>`, reports on those lines and on code or a document
   that the change makes fail or false, and reads the rest of each file only to judge them. A defect
   elsewhere that it reports anyway has result (d) of point 4.
   Accept one final JSON object from that run. `commit` and `mergeBase` are the full pinned SHAs of
   the head and merge base. `files` and `deletedFiles` are arrays of the present and removed paths
   read, respectively. Each array contains exactly the required repository-relative paths once each,
   or `[]` when none. `findings` is an array of supported findings, or `[]` when none. Each finding has
   nonempty `path`, `location`, `problem` and `failureExample` strings plus a `severity` from point 4.
   Supply the point 4 severity rubric at launch. Give a concrete input or situation,
   expected behaviour and actual failure for each finding. Reject missing or invalid fields. The parent parses the report and checks both
   SHAs and both path sets against the launch inputs. Check file-read evidence when the runner
   exposes it. Apply points 3 and 5 before counting.
2. Each runtime starts the new context with its own tools, by the method in its Midwife skill. Read
   that method in any lane. Claude Code: section 4 of `.claude/skills/midwife/SKILL.md`. Antigravity
   and Codex: the section "Review and deliver" of `.agents/skills/midwife/SKILL.md`. Copilot: the
   section "Review and deliver" of `.github/skills/midwife/SKILL.md`. If a listed runtime cannot
   start a new context, wait for the owner's waiver before reporting ready when review passes are
   required. For an unlisted runtime, record why no method is available and apply the same waiver rule.
   In either case, write "no independent pass ran" in the PR's "Code review passes" list.
   When review passes are required,
   only the owner can supply the missing review status by running
   `node scripts/ops/review-status.mjs waive <pr> --reason <text> --open <K>`.
   Reconcile K across all heads using point 9 before requesting a waiver. The owner must
   confirm zero open blockers. The CLI cannot infer earlier findings from the current head.
   A later push needs a new waiver.
   A missing-pass waiver cannot clear known blockers or waive Diogenes review or CI. A run that starts and
   fails is governed by point 3, not this exception.
3. A run stays pending while it is active. An expired wait alone leaves it pending. Before launch,
   set finite limits for status checks and cancellation confirmation. If the runner shows completed
   reads of required paths and supports cancellation, check for a final report after 15 minutes
   without progress from launch or the last first read of a required path. Only a newly completed
   required path resets that clock. Otherwise use an invocation with a finite execution budget set
   before launch. At the limit, check the run and recover any final report. If it is still stalled
   or past its execution budget, cancel it and confirm termination. If its state stays unknown or
   cancellation cannot be confirmed, report it as blocked and keep the existing run for follow-up.
   Start a replacement only after confirming the previous run ended.
   An ended run without a valid report under point 1 is failed. After two failed runs in a row, stop,
   report "review not run", and the owner decides. A valid report from a completed run counts
   regardless of duration, subject to point 5. A push during the run can leave a valid report at an
   older head. It counts for the new head when point 5 requires no new pass after that push: post
   its status with `--read` set
   to the older head that it read (point 9), and the command refuses when code changed. Otherwise it gets no number: write
   "older head" in its line of the list "Code review passes". Run it again at the new head, and give its findings their results with those of
   that pass.
4. For each finding the reviewer gives a severity and a concrete example showing the
   situation, expected behaviour and actual failure. The owner may change the severity.
   Preserve the original rating, record each change and its reason, and use the current
   rating for decisions. If the owner gives no reason, record "not measured".

   - **Critical** — data loss, security or tenant leak, wrong money or patient records.
   - **High** — a main task fails or gives wrong results with no reasonable workaround.
   - **Medium** — a limited fault with a workaround.
   - **Low** — a minor issue.

   Before accepting Medium or Low for personal data, authentication, money,
   irreversible changes or failed notifications, record the worst credible failure,
   who is affected and the available workaround or its absence. Apply the rubric
   above. Flag uncertain impact for investigation and preserve the original rating.

   Keep evidence separate from severity. Give each finding one result when established.
   An unresolved evidence question stays visible and cannot count as a dismissal.

   - (a) A committed test fails at the reviewed head and passes with the fix.
   - (b) "Confirmed by reading" — a real fault that no test can show. Cite the lines and explain why.
   - (c) "Not reproduced" — record the attempted test or command and result, or lines proving
     the claim false, in "Code review passes". No blocker remains.
   - (d) "Pre-existing" — outside added or changed lines and not caused by the PR. Any
     reproducing test also fails at the merge base. List under "Proposed issues" and propose
     separate work. Do not fix it here. No owner answer is required. A changed file alone
     does not disqualify (d), but any implicated changed line or newly broken dependency does.

   Keep the same finding identity, evidence and owner decisions across passes. A fix does
   not erase its history. Reopen if the failure persists.
5. A counted pass covers the head until a push changes a file that counts as code in the diff of the
   pull request against its merge base. Then a new pass is required. A push of other files needs
   none. A rebase or a merge of `main` needs none when it changes no file that counts as code in that
   diff. A change of the base branch of the pull request needs a new pass: the diff can then hold
   code that the pass never read, and `review-status.mjs post` cannot see that change.
6. Stop at the first counted pass covering the head with no open Critical or High and every
   Medium fixed or deferred by the owner. Apply points 7 and 8 first. Record the evidence and
   remaining Low items. End the loop immediately, including when only Low findings
   remain. Before another pass identify the independent code change, new blocker
   or coverage change required by point 5. A Low-only push violates point 7 even
   though point 5 still requires review of the resulting code. When blockers were
   open, identify which fixes required another pass. Readiness still requires all other applicable checks and merging
   requires owner authorization.
7. At the first Critical, High or Medium finding, inspect the
   whole affected area for related faults before fixing. Walk relevant inputs, callers and
   failure paths. Record related findings under point 4 and fix the in-scope faults together
   in one batch. Repeat for newly affected areas. Exclude (c) and (d) from repair obligations.
   - Fix every Critical and High and review the fixes again. Keep them open until verified by
     a covering pass, even when the correction alone would not trigger point 5.
   - Fix each Medium or record the owner's explicit deferral in "Deviations and open items".
     Without a fix or that decision it stays open. Apply point 5 to any code push.
   - List Low findings. They never trigger another pass alone. Do not push a Low-only fix
     as part of this loop. A later independent change still follows point 5.

   There is no fixed pass limit. Apply the owner stop in point 8 even if all new
   Critical and High defects have since been fixed.
8. Stop and ask the owner before further fixes or merge when two consecutive fix rounds
   each introduce at least one new Critical or High defect. List the rounds, defects and open
   items. Wait for the answer even in an unattended session. On permission to continue,
   restart the streak. Permission cannot clear a blocker.
   Compare each batch with its pre-fix revision. Count only defects caused by that batch,
   not repeats or newly discovered older faults. A round with no new Critical or High breaks
   the streak. Two defects in one batch count as one round. A new Critical in one round
   followed by a new High in the next triggers the stop. Reassess after owner rerating.
9. At acceptance of each counted pass, run `node scripts/ops/review-record.mjs`
   from the repository root with one JSON object on stdin. Set `report` to
   the original point 1 object, `pass` to N and `open` to K (defined below).
   Set `introduced` to the fix round, revisions and new defect IDs and ratings,
   "none" when verified or "not measured" when unknown. For N above one supply
   `previousOpen` (K before the change), `reason` ("blocker fix", "independent change",
   "new blocker" or "coverage change") and `detail` naming the change or finding.
   Use coverage change only when point 5 requires it. Check the reason and fix
   attribution against the revisions. The command cannot establish causation,
   owner decisions or the point 8 stop. Apply point 8 before acting on its output.

   Preserve the generated JSON in the PR pass list once per counted pass.
   Its UTC recordedAt marks acceptance when run immediately. If delayed, give
   the actual acceptance time and source separately or write "not measured".
   Never regenerate a row on a repost. Append changed K and the reason.
   The size is for the read revision. At merge use the same repository measurement
   for the final change if it differs. Do not publish raw reports or private data.

   After each counted pass, run
   `node scripts/ops/review-status.mjs post <pr> --read <the commit that the pass read> --pass <N> --open <K> --fork <mergeBase>`.
   Always use
   the full merge-base SHA from the original report. The status records the current merge base. A changed merge base invalidates that status.
   K counts each distinct open Critical or High plus each Medium neither fixed nor deferred
   by the owner, including unresolved findings carried from older heads. Exclude Low, (c)
   and (d). The caller computes K. The CLI validates the number, not the underlying findings.
   The command writes the commit status `Code review` on the current head of the pull request:
   `success` when K is 0, `failure` otherwise, so the number of passes stays readable. Its
   description names the pass and the commit that it read. When that commit is not the head, the
   command first compares the two and refuses when a file that counts as code differs (point 5):
   then run the pass at the head. When K changes and the pass still covers the head, repost with the same `--read`, the same pass
   number and the new K. After any push, check coverage under point 5 and reconcile the status with
   the outstanding findings. A force-push back to a previously reviewed commit can restore its
   existing status. That status alone does not establish current coverage. If a new pass is required,
   run it before reporting ready or arming a merge. If the existing pass still covers the head,
   repost with the same `--read` and current K when the status is missing or stale.
   Before merging, reconcile K across heads, then pin the current head SHA, target branch and target tip SHA.
   Require passing CI on the pinned head. Immediately before submission, confirm the branch
   and run `node scripts/ops/review-status.mjs check <pr> --open <K> --head <head SHA> --base <target tip SHA>`.
   Require success. Even a docs-only head with no status needs an explicit zero count. If the target branch changes, run a fresh pass. If its tip moves, refresh
   the pins and reassess coverage. Use a target guard where available. A head-only merge API
   cannot prevent a concurrent retarget or rewind. Keep the target stable during submission.
   Submit the merge with the same expected head SHA. If it moves,
   reassess coverage and checks before retrying. Do not arm automatic merges that can accept
   later pushes without these checks. Do not assume a remote branch rule enforces this local check.
   The pull request body holds a short list "Code review passes", with one line per ended run. Give the reason for a failed run
   and reference the runner's report when it is retained and accessible. Use existing runner state
   for progress. Record a run reference in the task record only when needed to resume it. Keep extra
   diagnostic output only to explain a failure, verify a result, or meet an evidence requirement.
   A failed run has "failed" in its line, and a pass of point 3 that gets no number has "older head".
   Only counted passes get a number. Name the
   runtime and how it started the new context. The count belongs to the pull request, not to a
   session: a new session, a rebase or a merge of `main` does not reset it. A pull request that
   changes only files that do not count as code needs no pass and writes "no pass needed" in the list.

   During the ten-PR trial, follow the [report instructions](../tasks/open/midwife-review-trial.md).
   Use this trial record on every PR, including zero-pass PRs. Preserve per-pass counts as
   reported. Record reratings separately. Write "not measured" for missing observations.

       Change: <type, size S/M/L and added code lines using the PR work-tier rules>
       Counted passes: <total>
       Pass <N> | read <SHA> | mergeBase <SHA> | runtime / launch | Critical <n>, High <n>, Medium <n>, Low <n> | open <K>
       Impact: <worst credible failure, affected party, workaround when point 4 applies>
       Findings: <ID, original severity, location, failure example, evidence (a)-(d), disposition>
       Owner changes: <ID, old -> new, reason and decision reference or none>
       Fix round <ID>: <before -> after, defects introduced with IDs and severities or none>
       Review stopped because: <reason, including any required owner decision>
       Post-merge Critical / High: <pending until merged, then IDs, severity, links and observation date>

   For both trial cohorts check at 7 and 30 days after each merge. Record actual
   check and discovery dates, attribution, original IDs if known and evidence.
   Compare equal windows only. Mark overdue checks and missing observations.
   Update the same PR record on discovery of a post-merge Critical or High. Distinguish
   "none observed as of <date>" from an unexamined PR.
