import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { appMode, repository } from "@/server/repositories";
import { loginErrors } from "@/lib/auth-messages";
import { LoginForm } from "@/components/forms/login-screen";
import { RegisterForm, RecoveryForm, AccountState, MfaForm } from "@/components/forms/auth-forms";
export const dynamic = "force-dynamic";
type Props = {
  params: Promise<{ screen: string }>;
  searchParams: Promise<{ error?: string | string[]; demo?: string }>;
};
const titles: Record<string, string> = {
  login: "Sign in",
  register: "Create an account",
  "forgot-password": "Forgot password",
  "reset-password": "Reset password",
  "account-pending": "Account approval pending",
  "account-suspended": "Account suspended",
  "verify-email": "Verify your email",
  mfa: "Verify administrator sign-in",
};
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { screen } = await params;
  return { title: Object.hasOwn(titles, screen) ? titles[screen] : "Account" };
}
export default async function AuthPage({ params, searchParams }: Props) {
  const { screen } = await params;
  if (screen === "login") {
    const query = await searchParams;
    const errorCode = query.error;
    let support: { mobile?: string; whatsapp?: string } = {};
    try {
      const settings = await repository().get("application_settings", "portal");
      const mobile = String(settings?.support_mobile || "").replace(/[\s()-]/g, "");
      const whatsapp = String(settings?.whatsapp_url || "");
      support = {
        mobile: /^\+?[0-9]{10,15}$/.test(mobile) ? mobile : undefined,
        whatsapp: /^https:\/\/wa\.me\/[0-9]+$/.test(whatsapp) ? whatsapp : undefined,
      };
    } catch {
      // Sign-in remains available while the backend is being configured.
    }
    return (
      <LoginForm
        demo={process.env.NODE_ENV !== "production" && appMode() === "demo" && query.demo === "1"}
        copyrightYear={Number(
          new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Kolkata" }).format(
            new Date(),
          ),
        )}
        initialError={
          typeof errorCode === "string" && Object.hasOwn(loginErrors, errorCode)
            ? loginErrors[errorCode]
            : ""
        }
        support={support}
      />
    );
  }
  if (screen === "register")
    return (
      <Suspense>
        <RegisterForm />
      </Suspense>
    );
  if (screen === "forgot-password") return <RecoveryForm />;
  if (screen === "reset-password") return <RecoveryForm reset />;
  if (["account-pending", "account-suspended", "verify-email"].includes(screen))
    return <AccountState state={screen} />;
  if (screen === "mfa") return <MfaForm />;
  notFound();
}
