"use client";
import { usePortal } from "@/hooks/use-portal";
import { Overview, PageHeading } from "./overview";
import { ServiceCatalog, ServicePage } from "@/components/services/service-page";
import { TransactionTable } from "@/components/tables/transactions";
import { WalletPage } from "@/components/wallet/wallet-page";
import { ProfilePage, PasswordPage } from "./account-pages";
import { SupportPage } from "./support-page";
import {
  UsersPage,
  ServiceManagement,
  ProvidersPage,
  AllocationPage,
  AnnouncementsPage,
  CommissionsPage,
  ReportsPage,
  PaymentsPage,
  AuditPage,
  SettingsPage,
} from "./management-pages";
import Link from "next/link";
import { Button } from "@/components/ui/button";
export function Screen({ path = [] }: { path?: string[] }) {
  const { data } = usePortal();
  const [section, sub] = path;
  const admin = data.profile.role === "admin";
  if (!section) return <Overview />;
  if (section === "services" && sub) return <ServicePage code={sub} />;
  if (section === "services") return admin ? <ServiceManagement /> : <ServiceCatalog />;
  if (section === "pricing" && admin) return <ServiceManagement />;
  if (section === "wallet") return admin && !sub ? <AllocationPage /> : <WalletPage tab={sub} />;
  if (["transactions", "history", "failed", "refunds"].includes(section))
    return (
      <>
        <PageHeading
          title={
            section === "failed"
              ? "A closer look at what didn't go through."
              : section === "refunds"
                ? "Put things right, with a clear record."
                : "Every request has a story."
          }
          description={
            section === "refunds"
              ? "Open a successful transaction to issue an authorized refund with a recorded reason."
              : "Search, filter, and download your complete service history."
          }
        />
        <section className="card">
          <TransactionTable failedOnly={section === "failed"} />
        </section>
      </>
    );
  if (section === "reports") return <ReportsPage />;
  if (section === "support" || section === "tickets") return <SupportPage />;
  if (section === "announcements") return <AnnouncementsPage />;
  if (section === "profile") return <ProfilePage />;
  if (section === "password") return <PasswordPage />;
  if (section === "commissions" && data.profile.role !== "retailer") return <CommissionsPage />;
  if (section === "retailers" && data.profile.role !== "retailer")
    return <UsersPage type="retailer" />;
  if (section === "allocations" && data.profile.role === "distributor") return <AllocationPage />;
  if (section === "users" && admin) return <UsersPage />;
  if (section === "distributors" && admin) return <UsersPage type="distributor" />;
  if (section === "providers" && admin) return <ProvidersPage />;
  if (section === "payments" && admin) return <PaymentsPage />;
  if (section === "audit" && admin) return <AuditPage />;
  if ((section === "settings" || section === "security") && admin)
    return <SettingsPage security={section === "security"} />;
  return (
    <section className="card empty-state">
      <h1>Page not found</h1>
      <p>Head back to your workspace to continue.</p>
      <Button asChild>
        <Link href={`/${data.profile.role}`}>Return to dashboard</Link>
      </Button>
    </section>
  );
}
