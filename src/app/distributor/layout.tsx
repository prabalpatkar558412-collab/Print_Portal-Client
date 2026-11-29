import type { ReactNode } from "react";
import { ServerLayout } from "@/components/dashboard/server-layout";
export const dynamic = "force-dynamic";
export default function Layout({ children }: { children: ReactNode }) {
  return <ServerLayout role="distributor">{children}</ServerLayout>;
}
