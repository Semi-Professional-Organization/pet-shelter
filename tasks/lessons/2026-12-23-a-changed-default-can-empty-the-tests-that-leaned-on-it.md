# A changed default can empty the tests that leaned on the old one

**Learned:** 2026-12-23

Bulletins were signed with the editor's own name, and a test gave the editor a blank name to prove that
their email address was never used instead. #115 made "Shelter Team" the default. That test passed no
byline, so it would have stayed green while no longer reaching the code it guards: the default
answers before any name is read. It had to ask for "My name" explicitly.

Even then it tried only a blank name. A reviewer found the case it missed: a member whose name *is*
an email address, which the page would have published.

**Rule:** when a default changes, find every test that relied on the old one, including those that
still pass, and make it state the input it is about. Then ask which other inputs reach the same guard.
