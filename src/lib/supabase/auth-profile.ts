import type { SupabaseClient, User } from "@supabase/supabase-js";

export type AuthRole = "owner" | "admin";
export type AuthAccountStatus = "aktif" | "nonaktif";

export interface ResolvedAuthAccount {
  penggunaId: number | null;
  role: AuthRole;
  status: AuthAccountStatus;
  perluGantiPassword: boolean;
  source: "pengguna" | "app_metadata" | "profil" | "dev_fallback" | "default";
}

interface PenggunaAuthRow {
  id: number | string;
  peran: string | null;
  status: string | null;
  perlu_ganti_password: boolean | null;
}

/** Mengaktifkan shortcut/fallback demo hanya di mode development. */
export function isDevDemoMode(): boolean {
  return process.env.NODE_ENV === "development";
}

function normalizeRole(value: unknown): AuthRole {
  return String(value ?? "").toLowerCase() === "owner" ? "owner" : "admin";
}

function normalizeStatus(value: unknown): AuthAccountStatus {
  return String(value ?? "").toLowerCase() === "nonaktif" ? "nonaktif" : "aktif";
}

/**
 * Mengambil peran, status akun, dan status wajib ganti password
 * dari sumber otoritatif (tabel pengguna / app_metadata server),
 * tanpa memercayai cookie atau user_metadata yang bisa diubah client.
 */
export async function resolveAuthAccount(
  supabase: SupabaseClient,
  user: User
): Promise<ResolvedAuthAccount> {
  // 1. Prioritas utama: tabel pengguna (mencocokkan auth_user_id UUID, fallback email)
  let penggunaRow: PenggunaAuthRow | null = null;

  try {
    const { data } = await supabase
      .from("pengguna")
      .select("id, peran, status, perlu_ganti_password")
      .eq("auth_user_id", user.id)
      .maybeSingle<PenggunaAuthRow>();
    if (data) {
      penggunaRow = data;
    }
  } catch {
    // Abaikan jika tabel belum tersedia atau query gagal
  }

  if (!penggunaRow && user.email) {
    try {
      const { data } = await supabase
        .from("pengguna")
        .select("id, peran, status, perlu_ganti_password")
        .eq("email", user.email)
        .maybeSingle<PenggunaAuthRow>();
      if (data) {
        penggunaRow = data;
      }
    } catch {
      // Abaikan dan lanjut ke sumber berikutnya
    }
  }

  if (penggunaRow) {
    const parsedId =
      typeof penggunaRow.id === "number" ? penggunaRow.id : Number(penggunaRow.id) || null;
    return {
      penggunaId: parsedId,
      role: normalizeRole(penggunaRow.peran),
      status: normalizeStatus(penggunaRow.status),
      perluGantiPassword: Boolean(penggunaRow.perlu_ganti_password),
      source: "pengguna",
    };
  }

  // 2. app_metadata (hanya dapat diubah oleh server / service_role)
  const appMeta = user.app_metadata ?? {};
  const rawAppRole = String(appMeta.role || appMeta.peran || "").toLowerCase();
  if (rawAppRole === "owner" || rawAppRole === "admin") {
    return {
      penggunaId: null,
      role: rawAppRole,
      status: normalizeStatus(appMeta.status),
      perluGantiPassword: Boolean(appMeta.perlu_ganti_password),
      source: "app_metadata",
    };
  }

  // 3. Tabel kompatibilitas profil
  try {
    const { data: profile } = await supabase
      .from("profil")
      .select("role")
      .eq("id", user.id)
      .maybeSingle<{ role: string | null }>();
    const profileRole = String(profile?.role ?? "").toLowerCase();
    if (profileRole === "owner" || profileRole === "admin") {
      return {
        penggunaId: null,
        role: profileRole,
        status: "aktif",
        perluGantiPassword: false,
        source: "profil",
      };
    }
  } catch {
    // Lanjut ke fallback berikutnya
  }

  // 4. Fallback khusus development jika DB/metadata belum terisi
  if (isDevDemoMode() && user.email?.toLowerCase().includes("owner")) {
    return {
      penggunaId: null,
      role: "owner",
      status: "aktif",
      perluGantiPassword: false,
      source: "dev_fallback",
    };
  }

  // 5. Default least privilege
  return {
    penggunaId: null,
    role: "admin",
    status: "aktif",
    perluGantiPassword: false,
    source: "default",
  };
}
