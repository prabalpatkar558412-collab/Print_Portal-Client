import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import type { Role } from "@/types/portal";
import { authorize } from "@/server/security/auth";
import { PortalError } from "@/server/security/errors";
import { repository } from "@/server/repositories";
import { PortalService } from "@/server/services/portal";
import { PortalApp } from "./shell";
export async function ServerLayout({ role, children }: { role: Role; children: ReactNode }) {
  let user;
  try {
    user = await authorize([role]);
  } catch (error) {
    if (error instanceof PortalError && error.code === "MFA_REQUIRED") redirect("/mfa");
    if (error instanceof PortalError && error.message.includes("pending"))
      redirect("/account-pending");
    if (error instanceof PortalError && error.message.includes("suspended"))
      redirect("/account-suspended");
    redirect("/login?error=access");
  }
  const data = await new PortalService(repository()).bootstrap(user);
  return <PortalApp initialData={data}>{children}</PortalApp>;
}
