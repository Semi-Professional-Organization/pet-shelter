"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, PawPrint, ShieldCheck } from "lucide-react";
import { acceptInvitation } from "@/actions/members";
import { cacheUser, enterAdminConsole } from "@/lib/client/adminAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Staff invitation redemption.
 *
 * Reached from the emailed link by someone who has no session yet, so the
 * admin layout deliberately exempts this route from its sign-in redirect. The
 * token in the query string is the only credential; it is verified server-side
 * against a stored scrypt hash.
 */
function AcceptInvitationForm() {
  const searchParams = useSearchParams();

  const token = searchParams.get("token") ?? "";
  const email = searchParams.get("email") ?? "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [mustSignIn, setMustSignIn] = useState(false);

  const linkIsComplete = token.length > 0 && email.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match. Please verify.");
      return;
    }

    setIsSubmitting(true);
    let result: Awaited<ReturnType<typeof acceptInvitation>>;
    try {
      result = await acceptInvitation({ email, token, password, confirmPassword });
    } catch (err) {
      console.error("[invite] activation failed before returning a result", err);
      // The link may be spent by now, and trying it again would then be told it is not valid.
      setError(
        "We could not reach the server, and your account may already be active. Try signing in with the password you just chose. If that does not work, activate it again here."
      );
      setIsSubmitting(false);
      return;
    }

    if (result.success && !result.data) {
      // Active, but nobody was signed in. The link is spent, so trying it again would be refused.
      setMustSignIn(true);
      return;
    }

    if (result.success) {
      setDone(true);
      // Accepting signs the new member in. Cache them as sign-in does, or a first session
      // check that fails would leave the console with nobody and send them to the sign-in
      // page; then land them in whichever section the invited role opens, by a fresh
      // document load.
      if (result.data) cacheUser(result.data);
      enterAdminConsole();
      return;
    }

    setError(result.error || "This invitation could not be activated.");
    setIsSubmitting(false);
  };

  if (!linkIsComplete) {
    return (
      <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive">
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          This invitation link is incomplete. Open the link exactly as it appears in
          your email, or ask a Super Admin to resend the invitation.
        </span>
      </div>
    );
  }

  if (mustSignIn) {
    return (
      <div
        role="status"
        className="flex items-start gap-2 rounded-md border border-success-border bg-success-surface p-4 text-xs text-success-text"
      >
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Your password is set, but we could not sign you in just now.{" "}
          <Link href="/admin/login" className="underline">
            Sign in
          </Link>{" "}
          with it to continue.
        </span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {done && (
        <div className="flex items-center gap-2 rounded-md border border-success-border bg-success-surface p-3.5 text-xs text-success-text">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>Account activated. Taking you to the staff portal...</span>
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Staff Email</Label>
        <Input value={email} readOnly disabled className="font-mono" />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="invite-password">
          Choose a Password (min 8)
        </Label>
        <Input
          id="invite-password"
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          className="font-mono"
        />
      </div>

      <div className="space-y-1.5">
        <Label
          htmlFor="invite-confirm-password"
        >
          Confirm Password
        </Label>
        <Input
          id="invite-confirm-password"
          type="password"
          required
          minLength={8}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="••••••••"
          className="font-mono"
        />
      </div>

      <Button type="submit" disabled={isSubmitting || done} className="w-full gap-1.5">
        {isSubmitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="size-4" aria-hidden="true" />}
        Activate Staff Account
      </Button>

      <p className="text-center text-xs leading-relaxed text-muted-foreground">
        Already activated?{" "}
        <Link href="/admin/login" className="underline hover:text-foreground">
          Sign in instead
        </Link>
        .
      </p>
    </form>
  );
}

export default function AcceptInvitationPage() {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-work-ground px-6 py-10 sm:px-8 lg:px-10">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex size-10 items-center justify-center rounded-mark bg-primary text-primary-foreground">
            <PawPrint className="size-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-bold leading-tight tracking-tight text-foreground">
              Hope for Strays
            </h1>
            <p className="text-sm font-semibold text-muted-foreground">
              Activate Your Staff Account
            </p>
          </div>
        </div>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Card>
          <CardContent>
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-8 text-muted-foreground">
                  <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                </div>
              }
            >
              <AcceptInvitationForm />
            </Suspense>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
