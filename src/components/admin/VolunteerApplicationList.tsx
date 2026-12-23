"use client";

import { useRef, useState, useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";

import { deleteVolunteerApplicationAction } from "@/actions/volunteers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  VolunteerApplicationRecord,
  VolunteerHelpType,
  Weekday,
} from "@/lib/validations/volunteer";

const HELP_LABELS: Record<VolunteerHelpType, string> = {
  shifts: "Regular sessions",
  projects: "Project days",
};

const DAY_LABELS: Record<Weekday, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

/** The labels of stored values. One that is no longer offered shows as it was stored. */
const labelled = (values: string[], labels: Record<string, string>) =>
  values.map((value) => labels[value] ?? value).join(", ");

/** In shelter time, so that the server and every browser print the same day. */
const formatDate = (date: Date) =>
  date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kuala_Lumpur",
  });

/**
 * The number to dial, or null when the text holds more than one plain number. Stripping "ext 12" or
 * a dialler code such as *21*012#, or joining the two lines of "345 6789/33", would call something the
 * applicant did not write.
 *
 * ceiling: "+60 (0)12-345 6789" dials a zero too many, and digits after a space are joined on. The link
 * shows the number as it was typed.
 */
const dialable = (phone: string) =>
  /^[\d\s()+.\u2013-]+$/.test(phone) ? phone.replace(/[^\d+]/g, "") : null;

const linkClass = "font-semibold text-foreground underline underline-offset-2";

/** The volunteer applications waiting for the coordinator, each with one action: delete (#264). */
export function VolunteerApplicationList({ applications }: { applications: VolunteerApplicationRecord[] }) {
  // Kept while the dialog closes, so that its text does not go blank first.
  const [target, setTarget] = useState<VolunteerApplicationRecord | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, startDeleting] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** Whether a delete was sent, after which the card and its button may go at any moment. */
  const wasSent = useRef(false);

  const ask = (application: VolunteerApplicationRecord) => {
    wasSent.current = false;
    setTarget(application);
    setError(null);
    setIsOpen(true);
  };

  const confirm = () =>
    startDeleting(async () => {
      if (!target) return;
      wasSent.current = true;
      setError(null);
      try {
        const result = await deleteVolunteerApplicationAction(target.id);
        // In a transition, so that the dialog closes with the new list and not a moment before it.
        if (result.success) startDeleting(() => setIsOpen(false));
        else setError(result.error);
      } catch {
        setError(
          "We could not confirm that this application was deleted. Check your connection, then reload the page to see."
        );
      }
    });

  return (
    <section className="space-y-4">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="font-heading text-lg font-bold text-foreground"
      >
        {applications.length === 0
          ? "No applications right now."
          : `${applications.length} ${applications.length === 1 ? "application" : "applications"}`}
      </h2>

      <ul className="grid gap-4 lg:grid-cols-2">
        {applications.map((application) => (
          <li key={application.id}>
            <Card size="sm" className="h-full wrap-anywhere">
              <CardHeader>
                <CardTitle as="h3">{application.name}</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Received {formatDate(application.createdAt)}. Deleted on or after{" "}
                  {formatDate(application.expiresAt)}.
                </p>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                  <dt className="text-muted-foreground">Phone</dt>
                  <dd>
                    {dialable(application.phone) ? (
                      <a href={`tel:${dialable(application.phone)}`} className={linkClass}>
                        {application.phone}
                      </a>
                    ) : (
                      application.phone
                    )}
                  </dd>
                  <dt className="text-muted-foreground">Email</dt>
                  <dd>
                    <a href={`mailto:${application.email}`} className={linkClass}>
                      {application.email}
                    </a>
                  </dd>
                  <dt className="text-muted-foreground">Help</dt>
                  <dd>{labelled(application.helpTypes, HELP_LABELS)}</dd>
                  {application.availableDays.length > 0 && (
                    <>
                      <dt className="text-muted-foreground">Days</dt>
                      <dd>{labelled(application.availableDays, DAY_LABELS)}</dd>
                    </>
                  )}
                  {application.notes && (
                    <>
                      <dt className="text-muted-foreground">Note</dt>
                      <dd>{application.notes}</dd>
                    </>
                  )}
                </dl>
                <Button
                  variant="destructive"
                  size="sm"
                  className="mt-auto self-start"
                  aria-label={`Delete ${application.name}'s application`}
                  onClick={() => ask(application)}
                >
                  <Trash2 aria-hidden="true" />
                  Delete
                </Button>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>

      <Dialog open={isOpen} onOpenChange={(open) => !open && !isDeleting && setIsOpen(false)}>
        <DialogContent
          className="wrap-anywhere"
          // Back to the card's button after a cancel, else to the heading, which gives the new count.
          finalFocus={() => (wasSent.current ? headingRef.current : true)}
        >
          <DialogHeader>
            <DialogTitle>{`Delete ${target?.name}'s application?`}</DialogTitle>
            <DialogDescription>
              {`Phone: ${target?.phone}. This cannot be undone. Keep a copy of their details only if they are joining.`}
            </DialogDescription>
          </DialogHeader>

          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" disabled={isDeleting} onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" disabled={isDeleting} onClick={confirm}>
              {isDeleting && <Loader2 className="animate-spin" aria-hidden="true" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
