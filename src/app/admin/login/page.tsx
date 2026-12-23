"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  PawPrint,
  Lock,
  ArrowLeft,
  AlertCircle,
  ShieldCheck,
  UserPlus,
  LogIn,
  Send,
  CheckCircle2,
  Eye,
  EyeOff,
  Clock,
} from "lucide-react";
import { enterAdminConsole, requestStaffAccess, signInStaff } from "@/lib/client/adminAuth";
import {
  ACCESS_REQUEST_NAME_MAX_LENGTH,
  ACCESS_REQUEST_NOTE_MAX_LENGTH,
  ACCESS_REQUEST_TTL_DAYS,
} from "@/lib/domain/member";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const EMPTY_REQUEST = { name: "", email: "", note: "" };

export default function AdminLoginPage() {
  const [activeTab, setActiveTab] = useState<"login" | "request">("login");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Form states
  const [loginData, setLoginData] = useState({ email: "", password: "" });

  const [requestData, setRequestData] = useState(EMPTY_REQUEST);

  // Countdown timer for rate limiting
  useEffect(() => {
    if (countdown === null || countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev === null || prev <= 1) {
          setError(null);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const result = await signInStaff(loginData.email, loginData.password);
    if (result.success) {
      enterAdminConsole();
    } else {
      if (result.retryAfterSeconds) {
        setCountdown(result.retryAfterSeconds);
      }
      setError(result.error || "Invalid staff email or password.");
      setIsSubmitting(false);
    }
  };

  // A request signs nobody in, so success stays on this page: no cached user, no
  // `enterAdminConsole`. The reply is the server's, identical for every address (#322).
  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setIsSubmitting(true);

    const result = await requestStaffAccess({
      name: requestData.name,
      email: requestData.email,
      note: requestData.note,
    });

    if (result.success) {
      setSuccess(result.message ?? null);
      setRequestData(EMPTY_REQUEST);
    } else {
      if (result.retryAfterSeconds) {
        setCountdown(result.retryAfterSeconds);
      }
      setError(result.error || "Your request could not be sent. Please check your details.");
    }
    setIsSubmitting(false);
  };

  const switchTab = (tab: "login" | "request") => {
    setActiveTab(tab);
    setError(null);
    setSuccess(null);
  };

  const handleQuickDemoLogin = async (email: string, pass: string) => {
    setLoginData({ email, password: pass });
    setError(null);
    setIsSubmitting(true);
    const result = await signInStaff(email, pass);
    if (result.success) {
      enterAdminConsole();
    } else {
      setError(result.error || "Quick demo login failed.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-work-ground px-6 py-10 sm:px-8 lg:px-10">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to Public Shelter Site
        </Link>

        <div className="mb-2 flex items-center gap-2.5">
          <div className="flex size-10 items-center justify-center rounded-mark bg-primary text-primary-foreground">
            <PawPrint className="size-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-bold leading-tight tracking-tight text-foreground">
              Hope for Strays
            </h1>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Shelter Management & Staff Portal
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="overflow-hidden rounded-card bg-work-panel">
          {/* Tab Selector */}
          <div className="grid grid-cols-2 border-b border-border text-xs font-bold uppercase tracking-wider">
            <button
              type="button"
              aria-pressed={activeTab === "login"}
              onClick={() => switchTab("login")}
              className={`flex items-center justify-center gap-2 border-b-2 py-3.5 transition-colors focus-visible:-outline-offset-2 ${
                activeTab === "login"
                  ? "border-primary-ink bg-work-panel text-primary-ink"
                  : "border-transparent bg-muted/40 text-muted-foreground hover:text-foreground"
              }`}
            >
              <LogIn className="size-3.5" aria-hidden="true" />
              Sign In
            </button>
            <button
              type="button"
              aria-pressed={activeTab === "request"}
              onClick={() => switchTab("request")}
              className={`flex items-center justify-center gap-2 border-b-2 py-3.5 transition-colors focus-visible:-outline-offset-2 ${
                activeTab === "request"
                  ? "border-primary-ink bg-work-panel text-primary-ink"
                  : "border-transparent bg-muted/40 text-muted-foreground hover:text-foreground"
              }`}
            >
              <UserPlus className="size-3.5" aria-hidden="true" />
              Request Access
            </button>
          </div>

          <div className="p-6 sm:p-8">
            {/* Keep both live regions mounted without margin or parent space-y-* so empty slots add no gap; hide the ticking countdown from screen readers. */}
            <div role="alert">
              {error && (
                <div className="mb-6 flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive">
                  {countdown ? <Clock className="size-4 shrink-0 animate-spin" aria-hidden="true" /> : <AlertCircle className="size-4 shrink-0" aria-hidden="true" />}
                  <span>
                    {error}{" "}
                    <span aria-hidden="true">
                      {countdown && countdown > 0 ? `(${countdown}s remaining)` : null}
                    </span>
                  </span>
                </div>
              )}
            </div>

            <div role="status">
              {success && (
                <div className="mb-6 flex items-center gap-2 rounded-md border border-success-border bg-success-surface p-3.5 text-xs text-success-text">
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  <span>{success}</span>
                </div>
              )}
            </div>

            {/* TAB 1: SIGN IN */}
            {activeTab === "login" && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-bold text-foreground">Sign In to Staff Portal</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Access shelter records, applications, and animal management.
                  </p>
                </div>

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="login-email" className="text-xs font-semibold">
                      Staff Email
                    </Label>
                    <Input
                      id="login-email"
                      type="email"
                      required
                      value={loginData.email}
                      onChange={(e) => setLoginData((prev) => ({ ...prev, email: e.target.value }))}
                      placeholder="admin@hopeforstrays.org"
                      className="py-2.5 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="login-password" className="text-xs font-semibold">
                      Password
                    </Label>
                    <div className="relative">
                      <Input
                        id="login-password"
                        type={showPassword ? "text" : "password"}
                        required
                        value={loginData.password}
                        onChange={(e) => setLoginData((prev) => ({ ...prev, password: e.target.value }))}
                        placeholder="••••••••"
                        className="py-2.5 pr-10 font-mono text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        tabIndex={-1}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={isSubmitting || (countdown !== null && countdown > 0)}
                    className="mt-2 w-full gap-1.5 py-2.5"
                  >
                    <Lock className="size-3.5" aria-hidden="true" />
                    {isSubmitting ? "Authenticating..." : "Sign In to Portal"}
                  </Button>
                </form>
              </div>
            )}

            {/* TAB 2: REQUEST ACCESS. Records a request a Super Admin reviews; it creates no
                account and signs nobody in (#322). */}
            {activeTab === "request" && (
              <div className="space-y-5">
                <div>
                  <h2 id="request-access-heading" className="text-base font-bold text-foreground">
                    Request Staff Access
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    A Super Admin reviews every request. If yours is approved, you will receive an
                    invitation email to set your password. Requests lapse after{" "}
                    {ACCESS_REQUEST_TTL_DAYS} days.
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    We keep your name, email and note to review the request.
                  </p>
                </div>

                <form
                  aria-labelledby="request-access-heading"
                  onSubmit={handleRequestSubmit}
                  className="space-y-3.5"
                >
                  <div className="space-y-1">
                    <Label htmlFor="request-name" className="text-xs font-semibold">
                      Full Name
                    </Label>
                    <Input
                      id="request-name"
                      type="text"
                      required
                      autoComplete="name"
                      maxLength={ACCESS_REQUEST_NAME_MAX_LENGTH}
                      value={requestData.name}
                      onChange={(e) => setRequestData((prev) => ({ ...prev, name: e.target.value }))}
                      placeholder="e.g. Nurul Huda"
                      className="py-2 text-sm"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="request-email" className="text-xs font-semibold">
                      Email Address
                    </Label>
                    <Input
                      id="request-email"
                      type="email"
                      required
                      autoComplete="email"
                      maxLength={254}
                      value={requestData.email}
                      onChange={(e) => setRequestData((prev) => ({ ...prev, email: e.target.value }))}
                      placeholder="you@example.com"
                      className="py-2 text-sm"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="request-note" className="text-xs font-semibold">
                      How are you connected to the shelter?{" "}
                      <span className="font-normal normal-case tracking-normal text-muted-foreground">
                        (optional)
                      </span>
                    </Label>
                    <Textarea
                      id="request-note"
                      rows={3}
                      maxLength={ACCESS_REQUEST_NOTE_MAX_LENGTH}
                      aria-describedby="request-note-count"
                      value={requestData.note}
                      onChange={(e) => setRequestData((prev) => ({ ...prev, note: e.target.value }))}
                      placeholder="e.g. I volunteer at the Saturday adoption drives."
                      className="py-2 text-sm"
                    />
                    <p id="request-note-count" className="text-right text-2xs text-muted-foreground">
                      {requestData.note.length}/{ACCESS_REQUEST_NOTE_MAX_LENGTH} characters
                    </p>
                  </div>

                  <Button
                    type="submit"
                    disabled={isSubmitting || (countdown !== null && countdown > 0)}
                    className="mt-3 w-full gap-1.5 py-2.5"
                  >
                    <Send className="size-3.5" aria-hidden="true" />
                    {/* Not "Request Access": that is the view switcher's name, and a screen
                        reader's button list held two of them. */}
                    {isSubmitting ? "Sending request..." : "Send Request"}
                  </Button>
                </form>
              </div>
            )}
          </div>

          {/* The offline demo only. Every one of these passwords is published in this
              repository, and loginAction refuses them in production; see
              src/lib/security/publishedPasswords.ts. Gated here so a production page
              neither advertises them nor ships them in its bundle. */}
          {activeTab === "login" && process.env.NODE_ENV !== "production" && (
            <div className="space-y-2.5 border-t border-border bg-muted/30 px-6 py-5 text-xs sm:px-8">
              <div className="flex items-center gap-1.5 font-bold text-foreground">
                <ShieldCheck className="size-4 text-success-text" aria-hidden="true" />
                <span>1-Click Quick Demo Staff Sign In</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
                {[
                  { role: "Super Admin", email: "admin@hopeforstrays.org", pass: "admin123" },
                  { role: "Volunteer Coord.", email: "coordinator@hopeforstrays.org", pass: "coord123" },
                  { role: "Animal Manager", email: "animals@hopeforstrays.org", pass: "animal123" },
                  { role: "Content Editor", email: "content@hopeforstrays.org", pass: "content123" },
                  { role: "Staff", email: "staff@hopeforstrays.org", pass: "staff123" },
                ].map((demo) => (
                  <Button
                    key={demo.role}
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => handleQuickDemoLogin(demo.email, demo.pass)}
                  >
                    {demo.role}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
