import { DatabaseZap } from "lucide-react";

import { BulletinDataTable } from "@/components/admin/BulletinDataTable";
import { AdminPageHeader } from "@/components/admin/AdminPrimitives";
import { Card, CardContent } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { requireAdminSection } from "@/lib/security/adminSectionGate";
import { listBulletinsAction } from "@/actions/bulletins";
import { shelterToday } from "@/lib/domain/bulletinSchedule";
import type { BulletinRecord } from "@/types/bulletin";

export const dynamic = "force-dynamic";

/**
 * Community bulletin management.
 *
 * `MANAGE_CONTENT` is enforced again inside every action in `@/actions/bulletins`,
 * so this check controls what is rendered rather than what is permitted.
 *
 * This page is where bulletin editing now lives. It used to live on `/bulletins`
 * — the public page — behind a "Staff Admin Access" button that rendered for
 * every visitor and wrote to their own browser. The admin nav sent staff to that
 * public page, so anyone who posted there believed they had published something.
 */
export default async function AdminBulletinsPage() {
  // Verified, so a suspended editor's unexpired cookie does not render the drafts.
  await requireAdminSection("/admin/bulletins");

  /**
   * Read through the action rather than reaching past it into the repository.
   *
   * The gate above decides what this page *renders*; `listBulletinsAction`
   * re-asserts `MANAGE_CONTENT` on the server and is what actually permits the
   * read, so the drafts below are gated by the same call a client would face.
   * `tests/unit/bulletins.test.ts` holds that gate to anonymous, STAFF,
   * VOLUNTEER and COORDINATOR, and proves the query never runs for them.
   *
   * The underlying reader has no fixture fallback on purpose — an editor must
   * not be shown rows whose ids the database does not have, because every Edit
   * and Delete on them would fail with "not found" while the table insisted the
   * data was there. So an outage arrives as `success: false` and is reported
   * plainly, rather than as the framework's error page, which tells an editor
   * nothing about whether their previous save survived.
   */
  const result = await listBulletinsAction();

  if (!result.success || !result.data) {
    return (
      <Card className="max-w-xl">
        <CardContent className="space-y-3">
          <IconTile variant="subtle">
            <DatabaseZap aria-hidden="true" />
          </IconTile>
          <h1 className="font-heading text-xl font-bold text-foreground">
            Bulletins are unavailable
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {result.error ?? "The bulletin list could not be loaded."} Until this
            is fixed, the public feeds cannot show anything posted here either.
          </p>
        </CardContent>
      </Card>
    );
  }

  const bulletins: BulletinRecord[] = result.data;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Community Bulletins"
        description={
          <>
            Notices shown on the{" "}
            <a href="/" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
              home page
            </a>
            , the{" "}
            <a href="/pets" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
              animals directory
            </a>{" "}
            and the{" "}
            <a href="/bulletins" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
              bulletins page
            </a>
            . Changes go live immediately, and every edit is recorded in the audit log.
          </>
        }
      />

      <BulletinDataTable initialBulletins={bulletins} today={shelterToday()} />
    </div>
  );
}
