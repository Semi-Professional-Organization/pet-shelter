"use client";

import { useEffect } from "react";
import { DatabaseZap } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Shown inside the console, tabs and all, when a section cannot be rendered.
 *
 * The case it is here for is a database outage. A section's gate cannot check who is signed in and
 * throws `SessionCheckUnavailableError`; without this file Next.js would replace the whole console with
 * its own error page. The error's text is never shown: a database error can quote a row.
 */
export default function AdminSectionError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("[admin] A section could not be shown:", error.digest ?? error.name);
  }, [error]);

  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="flex size-12 items-center justify-center bg-muted text-foreground border border-border">
        <DatabaseZap className="size-6" aria-hidden="true" />
      </div>

      <div className="space-y-1.5 max-w-md">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
          This section could not be loaded
        </h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          The database may be out of reach. You do not need to sign in again. Wait a few minutes, then
          try again.
        </p>
        {error.digest && (
          <p className="text-xs text-muted-foreground font-mono">Reference: {error.digest}</p>
        )}
      </div>

      <Button type="button" variant="outline" onClick={retry}>
        Try Again
      </Button>
    </div>
  );
}
