import Sidebar from "@/components/layout/Sidebar";
import MobileNav from "@/components/layout/MobileNav";
import PageTransition from "@/components/layout/PageTransition";
import RouteProgressBar from "@/components/layout/RouteProgressBar";
import { resolveAuthAccount } from "@/lib/supabase/auth-profile";
import { createServerSupabaseClient } from "@/server/supabase/server";
import type { Role } from "@/lib/nav-config";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let effectiveRole: Role = "admin";
  let userName: string | undefined;

  try {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase.auth.getUser();
    if (data?.user) {
      const account = await resolveAuthAccount(supabase, data.user);
      effectiveRole = account.role === "owner" ? "owner" : "admin";
      if (account.penggunaId) {
        const { data: pRow } = await supabase
          .from("pengguna")
          .select("nama_lengkap")
          .eq("id", account.penggunaId)
          .maybeSingle<{ nama_lengkap: string }>();
        if (pRow?.nama_lengkap) {
          userName = pRow.nama_lengkap;
        }
      }
      if (!userName && typeof data.user.user_metadata?.nama_lengkap === "string") {
        userName = data.user.user_metadata.nama_lengkap;
      }
    }
  } catch {
    effectiveRole = "admin";
  }

  return (
    <div className="app-layout">
      <RouteProgressBar />
      <MobileNav role={effectiveRole} userName={userName} />
      <Sidebar role={effectiveRole} userName={userName} />
      <div className="app-main">
        <PageTransition>{children}</PageTransition>
      </div>
    </div>
  );
}
