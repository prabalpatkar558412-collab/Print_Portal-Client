"use client";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ShieldCheck,
  Zap,
  CircleCheck,
  FileCheck2,
  LoaderCircle,
  Mail,
  Clock3,
  ShieldAlert,
  KeyRound,
} from "lucide-react";
import { Brand } from "@/components/ui/brand";
import { Button } from "@/components/ui/button";
import { api } from "@/hooks/use-portal";
import { registrationSchema } from "@/lib/validation/schemas";
export function AuthStory() {
  return (
    <aside className="auth-story">
      <Brand />
      <div className="auth-story-content">
        <span className="auth-eyebrow">
          <Zap size={15} fill="currentColor" />
          MADE FOR YOUR EVERYDAY
        </span>
        <h2>
          Big possibilities.
          <br />
          <em>One simple portal.</em>
        </h2>
        <p>
          Your customers count on you. Count on us for the digital services that keep your business
          moving.
        </p>
        <div className="auth-illustration" aria-hidden>
          <div className="auth-demo-card">
            <div className="auth-demo-card-top">
              <strong>Your next service, sorted.</strong>
              <span className="icon-tile purple">
                <FileCheck2 size={22} />
              </span>
            </div>
            <p>Fast. Simple. All in one place.</p>
            <span />
            <span />
          </div>
          <div className="auth-success-bubble">
            <span className="icon-tile green small">
              <CircleCheck size={20} />
            </span>
            <div>
              <strong>A little less waiting.</strong>
              <small>A lot more getting things done.</small>
            </div>
          </div>
        </div>
      </div>
      <p className="auth-story-footer">
        <ShieldCheck size={16} />
        Private service platform. Not a government website.
      </p>
      <span className="auth-orbit" />
    </aside>
  );
}
function AuthLegal() {
  return (
    <p className="auth-legal">
      By using this portal, you agree to our <Link href="/policies/terms">Terms of Service</Link>{" "}
      and <Link href="/policies/privacy">Privacy Policy</Link>.<br />
      AS TECHNOLOGY is a private service platform.
    </p>
  );
}
export function RegisterForm() {
  const search = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof registrationSchema>>({ resolver: zodResolver(registrationSchema) });
  const fields = [
    ["full_name", "Full name", "Your full name", "text"],
    ["shop_name", "Shop name", "Your business name", "text"],
    ["mobile", "Mobile number", "10-digit mobile number", "tel"],
    ["email", "Email address", "you@yourbusiness.com", "email"],
    ["state", "State", "Your state", "text"],
    ["district", "District", "Your district", "text"],
    ["pin_code", "PIN code", "6-digit PIN code", "text"],
    ["password", "Password", "A strong, unique password", "password"],
    ["confirm_password", "Confirm password", "Enter your password again", "password"],
  ] as const;
  return (
    <div className="auth-page registration-page">
      <AuthStory />
      <main className="auth-main">
        <div className="auth-form-container auth-registration">
          <div className="auth-mobile-brand">
            <Brand />
          </div>
          <h1>Create your retailer account.</h1>
          <p className="auth-subtitle">
            Create your retailer account. We&apos;ll review it before you get started.
          </p>
          {search.get("invite") && (
            <div className="info-box">
              You&apos;re joining through a distributor invitation. Account approval is still
              required.
            </div>
          )}
          <form
            className="auth-form"
            method="post"
            onSubmit={handleSubmit(async (values) => {
              setLoading(true);
              setError("");
              try {
                const result = await api<{ redirect: string }>("auth/register", {
                  ...values,
                  invite: search.get("invite") || undefined,
                });
                window.location.assign(result.redirect);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Registration failed");
                setLoading(false);
              }
            })}
          >
            <div className="form-grid">
              {fields.map(([name, label, placeholder, type]) => (
                <label key={name}>
                  {label}
                  <input
                    required
                    type={type}
                    placeholder={placeholder}
                    autoComplete={
                      name.includes("password")
                        ? "new-password"
                        : name === "email"
                          ? "email"
                          : "off"
                    }
                    {...register(name)}
                    aria-invalid={Boolean(errors[name])}
                    aria-describedby={errors[name] ? `register-${name}-error` : undefined}
                  />
                  {errors[name] && (
                    <span id={`register-${name}-error`} className="field-error" role="alert">
                      {errors[name]?.message}
                    </span>
                  )}
                </label>
              ))}
            </div>
            <small className="field-help">
              Use 10+ characters with uppercase, lowercase, a number and a symbol. No identity
              documents are needed for registration.
            </small>
            <label className="checkbox-label">
              <input type="checkbox" required />
              <span>
                I agree to the <Link href="/policies/terms">Terms of Service</Link> and{" "}
                <Link href="/policies/privacy">Privacy Policy</Link>.
              </span>
            </label>
            {error && (
              <p className="error-box" role="alert">
                {error}
              </p>
            )}
            <Button disabled={loading}>
              {loading && <LoaderCircle className="spin" size={17} />}Create retailer account
            </Button>
          </form>
          <p className="auth-switch">
            Already part of the network? <Link href="/login">Sign in</Link>
          </p>
        </div>
        <AuthLegal />
      </main>
    </div>
  );
}
export function RecoveryForm({ reset = false }: { reset?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <div className="simple-auth-page">
      <section className="simple-auth-card">
        <Brand />
        <span className="icon-tile purple mb-4">
          <KeyRound size={24} />
        </span>
        <h1>{reset ? "A fresh start for your password." : "Let's get you back in."}</h1>
        <p>
          {reset
            ? "Choose a strong new password to secure your account."
            : "Enter your email address and we'll help you reset your password."}
        </p>
        <form
          className="stack-form"
          method="post"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const v = Object.fromEntries(new FormData(e.currentTarget));
            if (reset && v.password !== v.confirm_password) {
              setError("Passwords do not match");
              setBusy(false);
              return;
            }
            try {
              const result = await api<{ message?: string; redirect?: string }>(
                `auth/${reset ? "reset" : "recover"}`,
                v,
              );
              if (result.redirect) window.location.assign(result.redirect);
              else setMessage(result.message || "Request received");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Request failed");
            } finally {
              setBusy(false);
            }
          }}
        >
          {reset ? (
            <>
              <label>
                New password
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  maxLength={128}
                  required
                />
              </label>
              <label>
                Confirm new password
                <input
                  name="confirm_password"
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  required
                />
              </label>
              <small className="field-help">
                10+ characters, uppercase, lowercase, number, and symbol.
              </small>
            </>
          ) : (
            <label>
              Email address
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                placeholder="you@yourbusiness.com"
              />
            </label>
          )}
          {message && (
            <div className="info-box" role="status">
              {message}
            </div>
          )}
          {error && (
            <p className="error-box" role="alert">
              {error}
            </p>
          )}
          <Button disabled={busy}>
            {busy && <LoaderCircle className="spin" size={16} />}
            {reset ? "Set new password" : "Send recovery instructions"}
          </Button>
          <Link href="/login" className="text-link">
            Back to sign in
          </Link>
        </form>
      </section>
    </div>
  );
}
export function AccountState({ state }: { state: string }) {
  const pending = state === "account-pending";
  const verify = state === "verify-email";
  const Icon = pending ? Clock3 : verify ? Mail : ShieldAlert;
  return (
    <main className="simple-auth-page">
      <section className="account-state">
        <Brand />
        <span className={`icon-tile ${pending ? "orange" : verify ? "purple" : "red"}`}>
          <Icon size={35} />
        </span>
        <h1>
          {pending
            ? "You're almost ready to go."
            : verify
              ? "A little check of your inbox."
              : "Your account is suspended."}
        </h1>
        <p>
          {pending
            ? "Your account is waiting for administrator approval. Once approved, you can sign in and start using the portal."
            : verify
              ? "Open the verification email to confirm your address. Your retailer account will then wait for administrator approval."
              : "Service access is currently paused for this account. Contact the portal administrator for help."}
        </p>
        <Button asChild>
          <Link href="/login">Back to sign in</Link>
        </Button>
      </section>
    </main>
  );
}
export function MfaForm() {
  const [factor, setFactor] = useState("");
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function setup() {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ factors: { id: string; status: string }[] }>(
        "auth/mfa-factors",
        {},
      );
      const existing = result.factors.find((f) => f.status === "verified");
      if (existing) setFactor(existing.id);
      else {
        const enrollment = await api<{ id: string; totp: { qr_code: string } }>(
          "auth/mfa-enroll",
          {},
        );
        setFactor(enrollment.id);
        setQr(enrollment.totp.qr_code);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "MFA could not be loaded");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="simple-auth-page">
      <section className="simple-auth-card">
        <Brand />
        <h1>One more layer of protection.</h1>
        <p>Administrator access requires a six-digit authenticator code.</p>
        {!factor ? (
          <Button disabled={busy} onClick={setup}>
            {busy && <LoaderCircle className="spin" size={16} />}Set up or verify authenticator
          </Button>
        ) : (
          <form
            className="stack-form"
            method="post"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await api("auth/mfa-verify", {
                  factor_id: factor,
                  code: new FormData(e.currentTarget).get("code"),
                });
                window.location.assign(new URL("/admin", window.location.origin).href);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Invalid code");
              } finally {
                setBusy(false);
              }
            }}
          >
            {qr && (
              <>
                <p>Scan this QR code in your authenticator app.</p>
                {/* Supabase returns an SVG data URI; it is rendered as an image, never injected as HTML. */}
                <Image
                  unoptimized
                  src={qr}
                  alt="Authenticator enrollment QR code"
                  width={190}
                  height={190}
                  className="mfa-qr"
                />
              </>
            )}
            <label>
              Authenticator code
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                placeholder="000000"
              />
            </label>
            <Button disabled={busy}>
              {busy && <LoaderCircle className="spin" size={16} />}Verify and continue
            </Button>
          </form>
        )}
        {error && (
          <p className="error-box" role="alert">
            {error}
          </p>
        )}
        <Link className="text-link mt-6" href="/login">
          Back to sign in
        </Link>
      </section>
    </div>
  );
}
