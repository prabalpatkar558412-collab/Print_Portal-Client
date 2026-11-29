import { redirect } from "next/navigation";
import { currentProfile } from "@/server/security/auth";
export const dynamic = "force-dynamic";
export default async function Home() {
  const profile = await currentProfile();
  redirect(
    profile
      ? profile.status === "pending"
        ? "/account-pending"
        : profile.status === "suspended"
          ? "/account-suspended"
          : `/${profile.role}`
      : "/login",
  );
}
