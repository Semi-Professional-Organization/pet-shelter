# Repeat the measurement that showed a timing fault before trusting its fix

**Learned:** 2026-12-23

A review said a late render could put older text back into the gallery's search box. A probe on a
production build, with the processor slowed six times, showed it in 3 of 12 rounds. My first fix had a
sound argument and green tests, and the same probe then showed the fault in 4 of 7 rounds. The second
fix, a different design, showed it in 0 of 27.

The unit test for the first fix passed because I had written it from the same wrong idea of the order
of events.

**Rule:** for a fault of timing, keep the probe that reproduced it and run it again, same settings, on
the fix. When the count does not reach zero, change the design instead of adjusting the attempt.
