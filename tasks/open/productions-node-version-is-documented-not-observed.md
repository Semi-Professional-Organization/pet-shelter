# Production's Node version is probably 26, while CI tests 24

**Status:** ASSERTED · opened 2026-10-20 · rewritten 2026-12-23, when Vercel's rule was read

CI reads its version from `.nvmrc`, which says `24`. `package.json` declares
`"engines": { "node": "^22.22.2 || ^24.15.0 || >=26.0.0" }`, and Vercel lets `engines` override the
project setting.

On 2026-12-23 Vercel's page "Supported Node.js versions" listed 26.x (the default), 24.x and 22.x.
Its published build code (`@vercel/build-utils` 15.17.0, `getSupportedNodeVersion`) takes the newest
listed major that the range allows. Run against that rule, our range gives 26, and so did
`>=20.0.0`, which stood until that day. So production most likely runs a major that no CI job tests,
and it got there with no change in this repository, which is the risk this entry named in October.
Not observed: no build log has been read, and Vercel can limit the majors a project is offered.

The difference is real for some code. Node 26 refuses a shortened GCM tag by itself and Node 24 does
not (`tasks/lessons/2026-12-23-run-a-security-red-on-the-node-major-production-uses.md`).

**Settles when:** the owner reads the version production uses (the latest production deployment's
build log, or Vercel → Settings → Build and Deployment → Node.js Version). Then `.nvmrc` and
`engines.node` both name that major (`"26.x"` or `"24.x"`), so production does not move at that
moment and cannot move later without a commit. Changing `engines` changes what Vercel reads, so it is
a deploy. The comment about Node in `.github/workflows/ci.yml` and the version in
`docs/runbooks/OPERATIONAL_RUNBOOK.md` change with it.
