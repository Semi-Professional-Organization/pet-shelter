import { AdminPageHeader } from "@/components/admin/AdminPrimitives";
import { VolunteerApplicationList } from "@/components/admin/VolunteerApplicationList";
import { requireAdminSection } from "@/lib/security/adminSectionGate";
import { listVolunteerApplications } from "@/lib/server/volunteerApplicationRepository";

export default async function AdminVolunteersPage() {
  // The only check on this read: the list comes straight from the repository, not through an action.
  await requireAdminSection("/admin/volunteers");

  // Not caught: the section's error card says the database may be out of reach, and an empty list
  // would say that nobody applied.
  const applications = await listVolunteerApplications();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Volunteer Applications"
        description="People who applied on the Get Involved page, oldest first. Contact them, then delete the application. Each one is deleted about a month after it arrived."
      />

      <VolunteerApplicationList applications={applications} />
    </div>
  );
}
