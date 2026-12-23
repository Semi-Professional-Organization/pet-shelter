# A failed query is logged by its codes, not its text

**Decided:** 2026-12-23, by the owner (part of #394)

A database error's text can quote the row or the search terms it was given. The log lines that can
receive one go through `describeFailureWithoutValues` (`src/lib/failureForLog.ts`): the error's name,
codes, model, constraint and column. The donation and sponsorship actions' own log lines follow in a
later change.

- **What staff lose:** an error from our own code or from Node is logged by its name and code, without
  its sentence or its stack, so the log no longer gives the file and line. The line itself says which
  operation failed. The members screen's lines did not, and now do, and work put off until after a
  response must name its job, which the compiler checks.
- **Every error, not only Prisma's.** Telling them apart would print an unrecognised one whole.
- **What the browser is told:** a guard's refusal, the first problem with the input, or a fixed message
  (`src/lib/actionFailure.ts`). Pets and applications follow with the donation actions.
- **Emails:** a refused email logs its status and template, and the audit log's `EMAIL_FAILED` entry
  keeps the recipient and the provider's answer. A photo update that fails names the pet and the
  sponsorship, because one that fails before the send leaves no such entry. Outside production, a
  server with no mail key still prints the recipient, for whoever is developing.

**Not chosen:** a test that scans the source for raw errors in log calls. The lines written since the
list was made all got it right.
