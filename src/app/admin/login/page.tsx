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
    <div className="min-h-screen bg-card flex flex-col justify-center py-10 px-6 sm:px-8 lg:px-10">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground mb-6"
        >
          <ArrowLeft className="size-4" />
          Back to Public Shelter Site
        </Link>

        <div className="flex items-center gap-2.5 mb-2">
          <div className="flex size-10 items-center justify-center bg-primary text-primary-foreground">
            <PawPrint className="size-5" />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground leading-tight">
              Hope for Strays
            </h1>
            <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
              Shelter Management & Staff Portal
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="border border-border bg-background shadow-xs">
          {/* Tab Selector */}
          <div className="grid grid-cols-2 border-b border-border text-xs font-bold uppercase tracking-wider">
            <button
              type="button"
              aria-pressed={activeTab === "login"}
              onClick={() => switchTab("login")}
              className={`py-3.5 flex items-center justify-center gap-2 transition-colors border-b-2 ${
                activeTab === "login"
                  ? "border-foreground text-foreground bg-background"
                  : "border-transparent text-muted-foreground hover:text-foreground bg-muted/40"
              }`}
            >
              <LogIn className="size-3.5" />
              Sign In
            </button>
            <button
              type="button"
              aria-pressed={activeTab === "request"}
              onClick={() => switchTab("request")}
              className={`py-3.5 flex items-center justify-center gap-2 transition-colors border-b-2 ${
                activeTab === "request"
                  ? "border-foreground text-foreground bg-background"
                  : "border-transparent text-muted-foreground hover:text-foreground bg-muted/40"
              }`}
            >
              <UserPlus className="size-3.5" />
              Request Access
            </button>
          </div>

          <div className="p-6 sm:p-8">
            {/* Both live regions stay mounted, so a message is announced when it arrives. The
                body is not a `space-y-*` stack: that gave each empty region a bottom margin,
                24px above the form on every visit. Each banner carries its own margin instead.
                The countdown is hidden from them: it ticks every second, and the message
                already says how long to wait. */}
            <div role="alert">
              {error && (
                <div className="mb-6 bg-destructive/10 border border-destructive/30 p-3.5 text-xs text-destructive flex items-center gap-2">
                  {countdown ? <Clock className="size-4 shrink-0 animate-spin" /> : <AlertCircle className="size-4 shrink-0" />}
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
                <div className="mb-6 bg-success-surface border border-success-accent/30 p-3.5 text-xs text-success-text flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>{success}</span>
                </div>
              )}
            </div>

            {/* TAB 1: SIGN IN */}
            {activeTab === "login" && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-bold text-foreground">Sign In to Staff Portal</h2>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    Access shelter records, applications, and animal management.
                  </p>
                </div>

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="login-email" className="text-xs font-bold uppercase tracking-wider">
                      Staff Email
                    </Label>
                    <Input
                      id="login-email"
                      type="email"
                      required
                      value={loginData.email}
                      onChange={(e) => setLoginData((prev) => ({ ...prev, email: e.target.value }))}
                      placeholder="admin@hopeforstrays.org"
                      className="text-sm py-2.5"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="login-password" className="text-xs font-bold uppercase tracking-wider">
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
                        className="text-sm py-2.5 font-mono pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={isSubmitting || (countdown !== null && countdown > 0)}
                    className="w-full text-xs font-semibold uppercase tracking-wider py-2.5 mt-2"
                  >
                    <Lock className="size-3.5 mr-1.5" />
                    {isSubmitting ? "Authenticating..." : "Sign In to Portal"}
                  </Button>
                </form>

                {/* The offline demo only. Every one of these passwords is published in this
                    repository, and loginAction refuses them in production; see
                    src/lib/security/publishedPasswords.ts. Gated here so a production page
                    neither advertises them nor ships them in its bundle. */}
                {process.env.NODE_ENV !== "production" && (
                  <div className="border-t border-border pt-4 bg-muted/20 -mx-6 -mb-6 sm:-mx-8 sm:-mb-8 p-4 sm:p-6 space-y-2.5 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-foreground">
                      <ShieldCheck className="size-4 text-success-text " />
                      <span>1-Click Quick Demo Staff Sign In</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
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
                          className="text-2xs font-semibold"
                        >
                          {demo.role}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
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
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    A Super Admin reviews every request. If yours is approved, you will receive an
                    invitation email to set your password. Requests lapse after{" "}
                    {ACCESS_REQUEST_TTL_DAYS} days.
                  </p>
                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                    We keep your name, email and note to review the request.
                  </p>
                </div>

                <form
                  aria-labelledby="request-access-heading"
                  onSubmit={handleRequestSubmit}
                  className="space-y-3.5"
                >
                  <div className="space-y-1">
                    <Label htmlFor="request-name" className="text-xs font-bold uppercase tracking-wider">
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
                      className="text-sm py-2"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="request-email" className="text-xs font-bold uppercase tracking-wider">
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
                      className="text-sm py-2"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="request-note" className="text-xs font-bold uppercase tracking-wider">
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
                      className="text-sm py-2"
                    />
                    <p id="request-note-count" className="text-2xs text-muted-foreground text-right">
                      {requestData.note.length}/{ACCESS_REQUEST_NOTE_MAX_LENGTH} characters
                    </p>
                  </div>

                  <Button
                    type="submit"
                    disabled={isSubmitting || (countdown !== null && countdown > 0)}
                    className="w-full text-xs font-semibold uppercase tracking-wider py-2.5 mt-3"
                  >
                    <Send className="size-3.5 mr-1.5" />
                    {/* Not "Request Access": that is the view switcher's name, and a screen
                        reader's button list held two of them. */}
                    {isSubmitting ? "Sending request..." : "Send Request"}
                  </Button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
