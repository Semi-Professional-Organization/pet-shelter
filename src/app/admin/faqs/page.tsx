import { FaqDataTable } from "@/components/admin/FaqDataTable";
import { AdminPageHeader } from "@/components/admin/AdminPrimitives";
import { requireAdminSection } from "@/lib/security/adminSectionGate";
import { listFaqRecords } from "@/lib/server/faqRepository";

export const dynamic = "force-dynamic";

/**
 * FAQ content management.
 *
 * The same capability is enforced again inside every action in `@/actions/faqs`,
 * so this check controls what is rendered rather than what is permitted.
 */
export default async function AdminFaqsPage() {
  // Verified, so a suspended editor's unexpired cookie does not render the drafts.
  await requireAdminSection("/admin/faqs");

  const faqs = await listFaqRecords();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="FAQ Knowledge Base"
        description={
          <>
            Questions and answers shown on the public{" "}
            <a href="/faq" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
              FAQ page
            </a>{" "}
            and in the FAQ section of the animals directory. Changes go live
            immediately, and every edit is recorded in the audit log.
          </>
        }
      />

      <FaqDataTable initialFaqs={faqs} />
    </div>
  );
}
