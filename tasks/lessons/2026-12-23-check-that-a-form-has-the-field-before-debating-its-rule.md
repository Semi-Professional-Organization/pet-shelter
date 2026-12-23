# Check that a form has the field before debating its rule

**Learned:** 2026-12-23

An issue said the pet form stopped staff entering a puppy with its true birthday and its mother's
intake date. It was open for three months, rewritten twice and reviewed twice, and each version
argued about the rule: drop it, keep it, add a line of help. The form has no control for the intake
date and never had one. The value is a hidden default, so the case could not be typed, and the line
of help had no field to sit beside.

The schema, the submit payload and `watch("intakeDate")` all name the field, so reading any of them
looks like proof that staff fill it in. Rendering the form and asking for the label settled it in
one line. It also showed the real fault: the hidden default was the UTC day, which refused an animal
born that morning.

**Rule:** before planning a change to what a form accepts, list the controls it renders and trace
each value in the rule to a control or to a default. If a value is a default, the bug is in the
default, or in the missing control.
