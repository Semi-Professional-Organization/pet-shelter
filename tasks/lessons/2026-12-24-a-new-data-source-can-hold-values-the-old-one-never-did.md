# A new data source can hold values the old one never did

**Learned:** 2026-12-24

The match quiz ranked the ten bundled animals, none of them adopted. #307 gave it the published list,
which was the right list, and every test passed. That list can hold adopted animals and can be empty,
and the quiz handled neither: an adopted animal could take one of the three places shown. The
completion review and its re-check asked whether the right animals arrived. The code-review pass asked
what else could arrive, and found it.

**Rule:** when code moves from one source of records to another (a bundled file to the database, a
cache to the server), compare the old source's distinct values with every value the new one allows, for
each field the reader shows or decides on. Count the empty list as a value. Write one test for each
new one.
