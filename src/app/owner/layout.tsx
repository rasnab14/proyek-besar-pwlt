import Sidebar from "@/components/layout/Sidebar";
import MobileNav from "@/components/layout/MobileNav";
import PageTransition from "@/components/layout/PageTransition";
import RouteProgressBar from "@/components/layout/RouteProgressBar";
import { resolveAuthAccount } from "@/lib/supabase/auth-profile";
import { createServerSupabaseClient } from "@/server/supabase/server";
import type { Role } from "@/lib/nav-config";

export default async function OwnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let effectiveRole: Role = "owner";
  try {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase.auth.getUser();
    if (data?.user) {
      const account = await resolveAuthAccount(supabase, data.user);
      effectiveRole = account.role === "owner" ? "owner" : "admin";
    }
  } catch {
    effectiveRole = "owner";
  }

  return (
    <div className="app-layout">
      <RouteProgressBar />
      <MobileNav role={effectiveRole} />
      <Sidebar role={effectiveRole} />
      <div className="app-main">
        <PageTransition>{children}</PageTransition>
      </div>
    </div>
  );
}
