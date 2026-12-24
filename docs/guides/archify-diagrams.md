Optional upstream example only. This project does not assume these CI checks or repository URLs.

# Archify diagrams

Archify is a skill in `.agents/skills/archify/`, mirrored to `.claude/skills/` and `.github/skills/`.
It turns a JSON candidate into a checked, standalone HTML diagram. This guide gives the steps for a
diagram that goes into this repository. The decisions behind it are in
[the decision record](../ledger/decisions/2026-10-22-archify-is-vendored-and-diagram-html-uses-git-lfs.md).

[How an Archify diagram reaches a pull request](../diagrams/archify/diagram-delivery.png) shows the
steps below as a diagram.

## When to make a diagram

A diagram is optional. Make one when a picture can change a decision. Examples are a state
machine, a flow across a tenant or trust boundary, and a structure that a reviewer must check
against the code. Do not draw what the text already makes clear.

A diagram goes into the code pull request that it explains. A pull request that adds only diagrams
is a docs-only pull request, which `AGENTS.md` forbids.

## Set up Git LFS once in each clone

The HTML and PNG files of a diagram are stored with Git LFS. Install Git LFS first
from <https://git-lfs.com>. Git for Windows already includes it. Then run this once in each clone,
from the repository folder:

```bash
git lfs install
```

The command writes the LFS hooks into `.git/hooks/`. Without the `pre-push` hook, `git push` sends
the pointer and not the file, and a later checkout with LFS fails. `git lfs install` does not
replace a `pre-push` hook that is already there. Check that the hook calls Git LFS before you push
a diagram. Each command prints one of two lines:

```bash
grep -qs "git lfs pre-push" "$(git rev-parse --git-path hooks)/pre-push" && echo "LFS hook installed" || echo "NO LFS HOOK: do not push a diagram"
```

In PowerShell:

```powershell
$hook = "$(git rev-parse --git-path hooks)/pre-push"
if ((Test-Path $hook) -and (Select-String -Quiet -SimpleMatch "git lfs pre-push" -Path $hook)) { "LFS hook installed" } else { "NO LFS HOOK: do not push a diagram" }
```

If it says there is no LFS hook, and another tool owns `pre-push`, add the line
`git lfs pre-push "$@"` to that hook.

If a checkout or `git worktree add` stops with "smudge filter lfs failed" (no network, or an
expired sign-in), set `GIT_LFS_SKIP_SMUDGE=1` for that command. The diagram files then stay
pointers, and `git lfs pull` gets them later.

An LFS object that is pushed to GitHub uses the storage quota, and it cannot be removed afterwards.
Squash the drafts of a diagram into one commit before the first push. The hook uploads the file
of each pushed commit, not only of the last one.

## Make a diagram

Run one diagram at a time. `finalize` and `visual-check` each start Chrome, and a computer that is
low on memory can drop the session.

1. Turn off the update check of Archify. Without this, a run can ask the network for a newer
   version (at most once a day). `.claude/settings.json` sets it for Claude Code sessions. In
   another shell or agent, set it yourself.

   ```bash
   export ARCHIFY_UPDATE_CHECK_DISABLED=1
   ```

   In PowerShell: `$env:ARCHIFY_UPDATE_CHECK_DISABLED = "1"`.

2. Make a work folder under `.archify/` at the repository root, for example
   `.archify/workflow-order-refund-20261023-140512/`. End the name with the date and the time to
   the second (`YYYYMMDD-HHMMSS`), as the skill does, so that two runs never share a folder. Git
   ignores `.archify/`.
3. Write the candidate as `candidate.json` in that folder, as the skill says. Set `meta.output` to
   `<work folder>/<slug>.html`. Use a slug of lower-case letters, digits and hyphens, with no dot.
4. Run `finalize` from the repository root:

   ```bash
   node .claude/skills/archify/bin/archify.mjs finalize <type> <work folder>/candidate.json <work folder>/<slug>.html --quality showcase --json
   ```

   For a diagram of real code, whose candidate has `meta.repository` or node `sources`, add
   `--repo-root .` before `--quality`, as the skill says. Set `meta.repository.revision` to a
   commit that is already on `main`, such as `git merge-base HEAD origin/main`: a commit of your
   branch can disappear in a squash, and its source links then fail. A non-zero exit is a failure.
   The skill tells you how to repair the candidate.
5. Take the PNG with `visual-check`. It uses Chrome with no window and needs no click:

   ```bash
   node .claude/skills/archify/bin/archify.mjs visual-check <work folder>/<slug>.html --summary --require-provenance --out-dir <work folder>/visual-check
   ```

   It writes four screenshots. Open `<slug>.visual-check.2048x1320.light.png` and check that it
   shows the whole diagram. The 1440x900 screenshots can cut off the bottom of a tall diagram, and
   cards (`cards` in the candidate) can fall below the screenshot. Leave cards out, or put their
   facts in the task record.
6. Copy three files to `docs/diagrams/<topic>/`, and nothing else:

   | From the work folder | To `docs/diagrams/<topic>/` | Stored in |
   |---|---|---|
   | `<slug>.html` | `<slug>.html` | Git LFS |
   | `candidate.json` | `<slug>.json` | normal git, so a diff shows the change |
   | `visual-check/<slug>.visual-check.2048x1320.light.png` | `<slug>.png` | Git LFS |

   Do not copy the receipts (`*.finalize.json`, `*.delivery.json`, `*.browser-check.json` and the
   others). Some of them hold absolute paths of your computer.
7. Stage the files and check them:

   ```bash
   git add -- docs/diagrams/<topic>
   git lfs status
   ```

   `git lfs status` must list the HTML and the PNG as `LFS` and the JSON as `Git`. If it lists
   them as `Git`, Git LFS is not set up: do not commit. The repository test
   `packages/tests/infra/archify-diagrams.test.ts` fails in CI when a diagram HTML or PNG is a
   normal blob, or when another file is in `docs/diagrams/`.
8. In the task record, say in one or two sentences what the diagram shows and what it settled. Give
   the PNG to the completion reviewer with the diff. A diagram is the author's model of the change,
   so the reviewer checks it against the code.

To change a diagram later, copy `<slug>.json` into a new work folder as `candidate.json`, set
`meta.output` to that folder, and do steps 4 to 7 again.

## Link a diagram

GitHub shows an LFS PNG inline, but it does not show an HTML file as a page: a link to the HTML
gives a download. Link the PNG, with the full commit SHA:

`https://github.com/Nexometry/Nexometry/blob/<full sha>/docs/diagrams/<topic>/<slug>.png`

Link only a file that is in a pushed commit. A `raw.githubusercontent.com` link to an LFS file
returns the pointer text, not the image. The standup agents follow the same rules.

## Put a diagram on a slide

Use the PNG. `<slug>.png` in `docs/diagrams/<topic>/` is the 2048x1320 light screenshot. Insert
the file as a picture. For a dark slide, render the diagram again from `<slug>.json` (steps 2 to 5)
and use `<slug>.visual-check.2048x1320.dark.png` from the new work folder. It is not committed.

The viewer of the HTML also has an Export menu with full-diagram PNG and SVG downloads. That menu
needs a click, and this guide has not tested its SVG output.
