import { AuditLogViewer } from "@/components/admin/AuditLogViewer";
import { AdminPageHeader } from "@/components/admin/AdminPrimitives";
import { requireAdminSection } from "@/lib/security/adminSectionGate";

export default async function AdminAuditPage() {
  // Without this, any signed-in role could open the viewer by URL and get its
  // buttons beside a refusal banner and "No audit records found."
  await requireAdminSection("/admin/audit");

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Audit & Security Activity Log"
        description="Inspect immutable records of administrative actions, authentication attempts, and adoption status transitions."
      />

      <AuditLogViewer />
    </div>
  );
}
