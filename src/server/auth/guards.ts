import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { IzinKhususKode } from "@/features/pengguna/types";
import { ApiError } from "@/server/http/response";
import { createServerSupabaseClient } from "@/server/supabase/server";

export type StaffRole = "owner" | "admin";
export type StaffStatus = "aktif" | "nonaktif";

export const ALL_IZIN_CODES: readonly IzinKhususKode[] = [
  "laporan_keuangan",
  "laporan_penyewaan",
  "laporan_penjualan",
  "laporan_stok",
  "laporan_pelanggan",
  "pembatalan_booking",
];

interface PenggunaRow {
  id: number | string;
  auth_user_id: string | null;
  nama_lengkap: string;
  username: string;
  email: string | null;
  peran: StaffRole;
  status: StaffStatus;
  perlu_ganti_password: boolean;
}

export interface AuthContext {
  authUser: User;
  penggunaId: number;
  namaLengkap: string;
  username: string;
  email: string | null;
  role: StaffRole;
  status: StaffStatus;
  perluGantiPassword: boolean;
  izinKhusus: IzinKhususKode[];
  supabase: SupabaseClient;
}

export interface RequireAuthOptions {
  /** Izinkan akses meski perlu_ganti_password = true (mis. endpoint /api/auth/me atau ganti password). */
  allowPasswordChangePending?: boolean;
}

/**
 * Guard utama server:
 * 1. Validasi JWT pengguna dengan Supabase Auth (`getUser()`).
 * 2. Ambil data otoritatif dari tabel `public.pengguna` & `public.pengguna_izin`.
 * 3. Tolak akun nonaktif atau belum mengganti password hasil reset Owner.
 */
export async function requireAuth(
  options: RequireAuthOptions = {}
): Promise<AuthContext> {
  let supabase: SupabaseClient;
  try {
    supabase = await createServerSupabaseClient();
  } catch (err) {
    throw new ApiError(
      503,
      "CONFIG_ERROR",
      err instanceof Error ? err.message : "Konfigurasi Supabase belum siap."
    );
  }

  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError || !userData?.user) {
    throw new ApiError(
      401,
      "UNAUTHORIZED",
      "Sesi tidak ditemukan atau sudah berakhir. Silakan masuk kembali."
    );
  }

  const authUser = userData.user;
  let pengguna: PenggunaRow | null = null;

  const { data: byAuthId, error: byAuthErr } = await supabase
    .from("pengguna")
    .select(
      "id, auth_user_id, nama_lengkap, username, email, peran, status, perlu_ganti_password"
    )
    .eq("auth_user_id", authUser.id)
    .maybeSingle<PenggunaRow>();

  if (!byAuthErr && byAuthId) {
    pengguna = byAuthId;
  } else if (authUser.email) {
    const { data: byEmail } = await supabase
      .from("pengguna")
      .select(
        "id, auth_user_id, nama_lengkap, username, email, peran, status, perlu_ganti_password"
      )
      .eq("email", authUser.email)
      .maybeSingle<PenggunaRow>();
    if (byEmail) {
      pengguna = byEmail;
    }
  }

  if (!pengguna) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akun belum terdaftar sebagai pengguna sistem."
    );
  }

  if (pengguna.status !== "aktif") {
    throw new ApiError(
      403,
      "ACCOUNT_INACTIVE",
      "Akun Anda berstatus nonaktif. Hubungi Owner untuk mengaktifkan kembali akses."
    );
  }

  if (pengguna.perlu_ganti_password && !options.allowPasswordChangePending) {
    throw new ApiError(
      403,
      "PASSWORD_CHANGE_REQUIRED",
      "Anda wajib mengganti password terlebih dahulu di halaman Profil."
    );
  }

  const penggunaId =
    typeof pengguna.id === "number" ? pengguna.id : Number(pengguna.id);

  let izinKhusus: IzinKhususKode[] = [];
  if (pengguna.peran === "owner") {
    izinKhusus = [...ALL_IZIN_CODES];
  } else {
    const { data: izinRows } = await supabase
      .from("pengguna_izin")
      .select("izin_kode")
      .eq("pengguna_id", penggunaId);

    if (Array.isArray(izinRows)) {
      izinKhusus = izinRows
        .map((row) => String(row.izin_kode) as IzinKhususKode)
        .filter((kode) => ALL_IZIN_CODES.includes(kode));
    }
  }

  return {
    authUser,
    penggunaId,
    namaLengkap: pengguna.nama_lengkap,
    username: pengguna.username,
    email: pengguna.email,
    role: pengguna.peran,
    status: pengguna.status,
    perluGantiPassword: Boolean(pengguna.perlu_ganti_password),
    izinKhusus,
    supabase,
  };
}

/** Guard peran khusus: misalnya `requireRole("owner")` untuk endpoint eksklusif Owner. */
export async function requireRole(
  allowedRoles: StaffRole | StaffRole[],
  options: RequireAuthOptions = {}
): Promise<AuthContext> {
  const ctx = await requireAuth(options);
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];

  if (!roles.includes(ctx.role)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki hak peran untuk mengakses fitur ini."
    );
  }

  return ctx;
}

/** Guard izin khusus (Owner otomatis lolos; Admin diperiksa terhadap `pengguna_izin`). */
export async function requirePermission(
  izinKode: IzinKhususKode,
  options: RequireAuthOptions = {}
): Promise<AuthContext> {
  const ctx = await requireAuth(options);

  if (ctx.role !== "owner" && !ctx.izinKhusus.includes(izinKode)) {
    throw new ApiError(
      403,
      "PERMISSION_DENIED",
      `Akses ditolak. Diperlukan izin khusus: ${izinKode}.`
    );
  }

  return ctx;
}
