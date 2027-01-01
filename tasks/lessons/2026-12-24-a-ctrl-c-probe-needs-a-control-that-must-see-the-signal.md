# A Ctrl+C probe on Windows needs a control process that must see the signal

**Learned:** 2026-12-24

A probe sent Ctrl+C to `npm run test:db:docker` and the run carried on to its end, container and all. That
read as "the clean-up does not work". The script was right and the probe was wrong: a process started
from a background shell job (`( ... ) &` in Git Bash) inherits "ignore Ctrl+C", and hands it to every
process it starts.

**Rule:** when a probe sends a signal, start beside it a small process that only prints the signal it
gets. No line from that one means the probe is broken, and the run says nothing about the script. On
Windows, call `SetConsoleCtrlHandler(NULL, FALSE)` before starting the process under test, which clears
the inherited setting, and send the event from a process attached to its console.
