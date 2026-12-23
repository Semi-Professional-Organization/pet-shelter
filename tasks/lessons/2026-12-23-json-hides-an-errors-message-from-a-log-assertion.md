# JSON hides an Error's message, so it cannot prove a log line leaves one out

**Learned:** 2026-12-23

A test for #263 made the database fail with an error that quoted the applicant's name, then asserted
that `JSON.stringify(consoleError.mock.calls)` did not contain it. Logging the raw error passed too:
`JSON.stringify(new Error("Aisyah"))` is `{}`. Node's console does print the message.

**Rule:** to assert that a log line leaves something out, render the calls with `inspect` from
`node:util`, as the console does, and see the test fail with the raw error logged.
