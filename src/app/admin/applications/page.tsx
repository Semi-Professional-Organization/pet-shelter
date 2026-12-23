import { ApplicationDataTable } from "@/components/admin/ApplicationDataTable";
import { getApplications } from "@/actions/applications";
import { requireAdminSection } from "@/lib/security/adminSectionGate";
import { hasPermission, PERMISSIONS } from "@/lib/security/rbac";

/**
 * An approval emails every applicant it turns down via `after()`, which runs inside this route's
 * budget, a quarter of a second apart. A short platform default would drop the last ones silently.
 */
export const maxDuration = 60;

export default async function AdminApplicationsPage() {
  // Refuses a role without VIEW_APPLICATIONS with the 403 page. The data load
  // below used to be the only check, and its refusal was swallowed, so such a role
  // got the browser's sample applications with every review control live.
  const session = await requireAdminSection("/admin/applications");

  // getApplications re-checks the same capability. Not caught: a failure that fell
  // through to the client board's fallback would show the browser's sample
  // applicants as though they were the shelter's.
  const applications = await getApplications();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          Adoption Applications Board
        </h1>
        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
          Review incoming adoption questionnaires, perform reference checks, and approve adoption meet-and-greets.
        </p>
      </div>

      {/* Reading applications and deciding them are separate permissions: STAFF and
          Animal Managers may read but not decide, and only a Super Admin may delete.
          The board offers each member only the review controls the server will accept. */}
      <ApplicationDataTable
        initialApplications={applications}
        canReview={hasPermission(session, PERMISSIONS.REVIEW_APPLICATIONS)}
        canDelete={hasPermission(session, PERMISSIONS.DELETE_APPLICATIONS)}
      />
    </div>
  );
}
