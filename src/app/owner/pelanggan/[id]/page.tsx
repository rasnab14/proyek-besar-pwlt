// app/owner/pelanggan/[id]/page.tsx
import { DetailPelangganContent } from "@/features/pelanggan";
import { resolveAuthAccount } from "@/lib/supabase/auth-profile";
import { createServerSupabaseClient } from "@/server/supabase/server";

interface OwnerDetailPelangganPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function OwnerDetailPelangganPage({ params }: OwnerDetailPelangganPageProps) {
  const { id } = await params;
  let effectiveRole: "owner" | "admin" = "owner";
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
    <DetailPelangganContent
      id={id}
      role={effectiveRole}
      backHref={effectiveRole === "owner" ? "/owner/pelanggan" : "/owner/laporan/pelanggan"}
    />
  );
}
