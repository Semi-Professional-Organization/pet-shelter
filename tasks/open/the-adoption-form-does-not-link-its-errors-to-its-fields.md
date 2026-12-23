# The adoption form does not link its errors to its fields

**Status:** open · opened 2026-12-23 · found while reviewing #264

`Field` in `src/components/features/adoptions/AdoptionFormFields.tsx` gives a field's hint and error the ids
`<id>-hint` and `<id>-error`. Nothing reads them in the adoption form: `AdoptionWizard.tsx` has 15 of these
fields and no `aria-describedby`. An error is read aloud when it appears, but someone who comes back to the
field with a screen reader hears neither the error nor the hint. On the identity card field that hint says
the number is never shown in public. WCAG 1.3.1 and 3.3.1.

The gap is older than #264. `VolunteerForm.tsx` shows the fix: its `control` function lists the ids. Not
tried with a real screen reader.

**Settles when:** each control in the adoption form lists its hint and its error, with a test like the one in
`tests/components/VolunteerForm.test.tsx` ("gives each empty field its own sentence").
