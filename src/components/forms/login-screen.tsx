"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import {
  Eye,
  EyeOff,
  Headset,
  LoaderCircle,
  LockKeyhole,
  Printer,
  ShieldCheck,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { Brand } from "@/components/ui/brand";
import { api } from "@/hooks/use-portal";
import { loginSchema } from "@/lib/validation/schemas";
import { inter } from "@/lib/fonts";
import theme from "@/components/ui/as-theme.module.css";
import styles from "./login-screen.module.css";
import { LoginIllustration } from "./login-illustration";
import type { Role } from "@/types/portal";

export function LoginForm({
  demo = false,
  initialError = "",
  copyrightYear,
  support,
}: {
  demo?: boolean;
  initialError?: string;
  copyrightYear: number;
  support?: { mobile?: string; whatsapp?: string };
}) {
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const submitting = useRef(false);
  const supportDialog = useRef<HTMLDialogElement>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "", remember: false },
  });
  const passwordField = register("password");

  async function signin(values: z.input<typeof loginSchema>) {
    if (submitting.current) return;
    submitting.current = true;
    setError("");
    setLoading(true);
    try {
      const result = await api<{ redirect: string }>("auth/login", values);
      window.location.assign(result.redirect);
    } catch (error) {
      setError(
        error instanceof TypeError || error instanceof SyntaxError
          ? "We couldn't connect. Check your connection and try again."
          : error instanceof Error
            ? error.message
            : "We couldn't sign you in. Please try again.",
      );
      submitting.current = false;
      setLoading(false);
    }
  }

  const logo = (
    <div className={styles.brand}>
      <Brand name="AS Technology" tagline={null} />
    </div>
  );

  return (
    <div className={`${inter.variable} ${theme.theme} ${styles.screen}`} data-login-screen>
      <div className={styles.surface}>
        <aside className={styles.brandPanel} aria-labelledby="login-platform-title">
          {logo}
          <div className={styles.intro}>
            <h2 id="login-platform-title">
              India&apos;s SuperFast
              <br />
              <span>Print Portal</span>
            </h2>
            <p>
              One secure workspace for document services, wallet recharge and everyday printing.
            </p>
            <div className={styles.illustration}>
              <LoginIllustration />
            </div>
            <ul className={styles.features} aria-label="Platform features">
              <li>
                <span className={styles.featureIcon}>
                  <ShieldCheck size={17} aria-hidden="true" />
                </span>
                Secure Document Services
              </li>
              <li>
                <span className={styles.featureIcon}>
                  <Wallet size={17} aria-hidden="true" />
                </span>
                Instant Wallet Recharge
              </li>
              <li>
                <span className={styles.featureIcon}>
                  <Printer size={17} aria-hidden="true" />
                </span>
                Easy Document Printing
              </li>
            </ul>
          </div>
        </aside>
        <main className={styles.formPanel}>
          <div className={styles.formContent}>
            <div className={styles.mobileBrand}>{logo}</div>
            <h1 className={styles.heading}>Welcome Back</h1>
            <p className={styles.subtitle}>Sign in to your retailer account</p>
            <form
              className={styles.form}
              method="post"
              action="/auth/sign-in"
              noValidate
              aria-busy={loading}
              onSubmit={handleSubmit(signin)}
            >
              <div className={styles.field}>
                <div className={styles.fieldLabel}>
                  <label htmlFor="login-email">Email or Mobile Number</label>
                  <span className={styles.required} aria-hidden="true">
                    *
                  </span>
                </div>
                <div className={styles.inputWrap}>
                  <UserRound size={18} className={styles.inputIcon} aria-hidden="true" />
                  <input
                    id="login-email"
                    type="text"
                    inputMode="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    maxLength={254}
                    placeholder="Email or mobile number"
                    className={styles.input}
                    {...register("email")}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? "login-email-error" : undefined}
                  />
                </div>
                {errors.email && (
                  <p id="login-email-error" className={styles.error} role="alert">
                    {errors.email.message}
                  </p>
                )}
              </div>
              <div className={styles.field}>
                <div className={styles.fieldLabel}>
                  <label htmlFor="login-password">Password</label>
                  <span className={styles.required} aria-hidden="true">
                    *
                  </span>
                </div>
                <div className={styles.inputWrap}>
                  <LockKeyhole size={18} className={styles.inputIcon} aria-hidden="true" />
                  <input
                    id="login-password"
                    type={visible ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    required
                    maxLength={128}
                    className={`${styles.input} ${styles.passwordInput}`}
                    {...passwordField}
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={
                      [errors.password && "login-password-error", capsLock && "login-caps-lock"]
                        .filter(Boolean)
                        .join(" ") || undefined
                    }
                    onKeyDown={(event) => setCapsLock(event.getModifierState("CapsLock"))}
                    onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
                    onBlur={(event) => {
                      passwordField.onBlur(event);
                      setCapsLock(false);
                    }}
                  />
                  <button
                    type="button"
                    className={styles.visibility}
                    onClick={() => setVisible(!visible)}
                    aria-label={visible ? "Hide password" : "Show password"}
                    aria-pressed={visible}
                    aria-controls="login-password"
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {errors.password && (
                  <p id="login-password-error" className={styles.error} role="alert">
                    {errors.password.message}
                  </p>
                )}
                {capsLock && (
                  <p id="login-caps-lock" className={styles.capsLock} role="status">
                    Caps Lock is on.
                  </p>
                )}
              </div>
              <div className={styles.options}>
                <label className={styles.remember}>
                  <input type="checkbox" {...register("remember")} />
                  Remember Me
                </label>
                <Link href="/forgot-password" className={styles.link}>
                  Forgot Password?
                </Link>
              </div>
              {error && (
                <p className={styles.submitError} role="alert">
                  {error}
                </p>
              )}
              <button type="submit" className={styles.submit} disabled={loading} aria-live="polite">
                {loading && <LoaderCircle size={18} className="spin" aria-hidden="true" />}
                {loading ? "Signing in…" : "Sign In"}
              </button>
            </form>
            <p className={styles.register}>
              Don&apos;t have an account?
              <Link href="/register" className={styles.link}>
                Register Now
              </Link>
            </p>
            <p className={styles.support}>
              <a
                href="#contact-support"
                className={styles.link}
                aria-haspopup="dialog"
                aria-controls="contact-support"
                onClick={(event) => {
                  event.preventDefault();
                  supportDialog.current?.showModal();
                }}
              >
                <Headset size={17} aria-hidden="true" />
                Contact Support
              </a>
            </p>
            {demo && (
              <details className={styles.demo}>
                <summary>Local demo accounts</summary>
                <div className={styles.demoRoles}>
                  {(["retailer", "distributor", "admin"] as Role[]).map((role) => (
                    <button
                      key={role}
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        signin({
                          email: `${role}@astech.demo`,
                          password: "Demo@12345",
                          remember: false,
                        })
                      }
                    >
                      {role === "admin"
                        ? "Super Admin"
                        : role === "distributor"
                          ? "Distributor"
                          : "Retailer"}
                    </button>
                  ))}
                </div>
                <small>
                  Synthetic data and demo credits. Demo password: <code>Demo@12345</code>
                </small>
              </details>
            )}
          </div>
        </main>
      </div>
      <footer className={styles.footer}>
        <div className={styles.footerRow}>
          <p>© {copyrightYear} AS Technology. All rights reserved.</p>
          <nav className={styles.footerLinks} aria-label="Legal">
            <Link href="/policies/privacy" className={styles.link}>
              Privacy Policy
            </Link>
            <Link href="/policies/terms" className={styles.link}>
              Terms &amp; Conditions
            </Link>
          </nav>
        </div>
        <p className={styles.disclaimer}>
          <ShieldCheck size={14} aria-hidden="true" />
          Private digital service platform. Not affiliated with any government organization.
        </p>
      </footer>
      <dialog
        ref={supportDialog}
        id="contact-support"
        className={styles.supportDialog}
        aria-labelledby="contact-support-title"
        aria-describedby="contact-support-description"
      >
        <div className={styles.dialogHeader}>
          <h2 id="contact-support-title">Contact Support</h2>
          <button
            type="button"
            className={styles.dialogClose}
            aria-label="Close support"
            onClick={() => supportDialog.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        <p id="contact-support-description">
          {support?.mobile || support?.whatsapp
            ? "Contact the portal support team for help accessing your account."
            : "For help accessing your account, contact the portal administrator who registered your shop. If you've forgotten your password, you can request a recovery email."}
        </p>
        <div className={styles.dialogActions}>
          {support?.whatsapp && (
            <a className={styles.link} href={support.whatsapp}>
              WhatsApp Support
            </a>
          )}
          {support?.mobile && (
            <a className={styles.link} href={`tel:${support.mobile}`}>
              Call Support
            </a>
          )}
          <Link className={styles.link} href="/forgot-password">
            Reset your password
          </Link>
        </div>
      </dialog>
    </div>
  );
}
