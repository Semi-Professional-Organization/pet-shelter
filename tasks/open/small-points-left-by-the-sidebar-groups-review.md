# Small points left by the sidebar groups review

**Status:** open · opened 2026-12-24 · from code-review pass 2 of pull request #508. All were rated Low.

1. **Settings needs a scroll on a small laptop when the volunteer responses link shows.** At 1366 x 657
   the link in the footer leaves 411px for a list of 446px (measured by the reviewer). The list shows a
   scrollbar. Removing the Google Form links, planned in pull request #501, would remove the cause.
2. **A failed section does not say which one it is** when the sidebar is collapsed on a desktop:
   `src/app/admin/error.tsx` has one general heading, and the top bar's title now shows on phones only.
3. **The collapsed sidebar cannot scroll.** In a very short window its last icons are cut off. This was so
   before the groups: `SidebarContent` in `src/components/ui/sidebar.tsx` hides its overflow when collapsed.

**Settles when:** each point is fixed, or the owner declines it here.
