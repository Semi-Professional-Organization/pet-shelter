"use client";

import { useEffect } from "react";
import { DatabaseZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";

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
    <Card
      role="alert"
      className="mx-auto max-w-lg items-center gap-4 px-6 text-center sm:px-8"
    >
      <IconTile variant="subtle" size="lg">
        <DatabaseZap aria-hidden="true" />
      </IconTile>

      <div className="max-w-md space-y-1.5">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
          This section could not be loaded
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          The database may be out of reach. You do not need to sign in again. Wait a few minutes, then
          try again.
        </p>
        {error.digest && (
          <p className="font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>
        )}
      </div>

      <Button type="button" variant="outline" onClick={retry}>
        Try Again
      </Button>
    </Card>
  );
}
