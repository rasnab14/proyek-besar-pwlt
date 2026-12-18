import {
  createClient,
  getBrowserSessionUser,
  isSupabaseConfigured,
} from "@/lib/supabase/browser";
import { uploadImageDataUrlWithStatus } from "@/features/barang/barangSupabase";
import type { AvatarColor, ProfilAkunRecord, ProfilRole } from "./types";

interface DbPenggunaProfilRow {
  id: number;
  auth_user_id: string | null;
  nama_lengkap: string;
  username: string;
  email: string | null;
  telepon: string | null;
  peran: "owner" | "admin";
  terakhir_login: string | null;
  dibuat_pada: string;
  diubah_pada: string;
}

const BULAN_PENDEK = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

function formatWaktuProfil(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  const jam = String(d.getHours()).padStart(2, "0");
  const mnt = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${BULAN_PENDEK[d.getMonth()]} ${d.getFullYear()}, ${jam}.${mnt} WIB`;
}

export async function fetchCurrentProfilFromSupabase(): Promise<{
  role: ProfilRole;
  record: ProfilAkunRecord;
} | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const user = await getBrowserSessionUser(client);
  if (!user) return null;

  let row: DbPenggunaProfilRow | null = null;
  const { data: byUuid } = await client
    .from("pengguna")
    .select("id, auth_user_id, nama_lengkap, username, email, telepon, peran, terakhir_login, dibuat_pada, diubah_pada")
    .eq("auth_user_id", user.id)
    .maybeSingle<DbPenggunaProfilRow>();
  if (byUuid) {
    row = byUuid;
  } else if (user.email) {
    const { data: byEmail } = await client
      .from("pengguna")
      .select("id, auth_user_id, nama_lengkap, username, email, telepon, peran, terakhir_login, dibuat_pada, diubah_pada")
      .eq("email", user.email)
      .maybeSingle<DbPenggunaProfilRow>();
    if (byEmail) row = byEmail;
  }

  if (!row) return null;

  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const role: ProfilRole = row.peran === "owner" ? "owner" : "admin";
  const avatarColor = (meta.avatar_color as AvatarColor) || "night";

  return {
    role,
    record: {
      role,
      namaLengkap: row.nama_lengkap,
      username: row.username,
      email: row.email || user.email || "",
      telepon: row.telepon || String(meta.telepon || ""),
      bio: String(
        meta.bio ||
          (role === "owner"
            ? "Pemilik dan penanggung jawab operasional 19 Summit Rental & Store."
            : "Petugas operasional kasir & pemeriksaan unit sewa (08.00 – 21.00 WIB).")
      ),
      cabang: String(meta.cabang || "19 Summit Adventure — Pusat"),
      fotoDataUrl:
        typeof meta.avatar_url === "string" &&
        meta.avatar_url &&
        !meta.avatar_url.startsWith("data:")
          ? meta.avatar_url
          : undefined,
      avatarColor,
      terakhirDiubah: formatWaktuProfil(row.diubah_pada, "Belum ada perubahan"),
      terakhirUbahPassword: String(meta.terakhir_ubah_password || "Tersinkronisasi"),
      terakhirLogin: formatWaktuProfil(row.terakhir_login, "Baru saja"),
    },
  };
}

export async function syncSaveProfilToSupabase(
  patch: Partial<Omit<ProfilAkunRecord, "role">>
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const user = await getBrowserSessionUser(client);
  if (!user) return;

  let targetPenggunaId: number | null = null;
  const { data: byUuid } = await client
    .from("pengguna")
    .select("id")
    .eq("auth_user_id", user.id)
    .maybeSingle<{ id: number }>();
  if (byUuid) {
    targetPenggunaId = Number(byUuid.id);
  } else if (user.email) {
    const { data: byEmail } = await client
      .from("pengguna")
      .select("id")
      .eq("email", user.email)
      .maybeSingle<{ id: number }>();
    if (byEmail) targetPenggunaId = Number(byEmail.id);
  }

  if (!targetPenggunaId) {
    throw new Error("Data akun pengguna tidak ditemukan di database.");
  }

  let uploadedAvatarUrl = patch.fotoDataUrl;
  if (patch.fotoDataUrl && patch.fotoDataUrl.startsWith("data:image/")) {
    const uploadRes = await uploadImageDataUrlWithStatus(
      client,
      "avatar",
      `user-${user.id}`,
      patch.fotoDataUrl
    );
    if (!uploadRes.ok || !uploadRes.url) {
      throw new Error(
        !uploadRes.ok
          ? uploadRes.error
          : "Gagal mengunggah foto profil ke penyimpanan. Pastikan ukuran file maksimal 2 MB."
      );
    }
    uploadedAvatarUrl = uploadRes.url;
  }

  const nowIso = new Date().toISOString();
  const updateDb: Record<string, unknown> = {
    diubah_pada: nowIso,
  };
  if (patch.namaLengkap !== undefined) updateDb.nama_lengkap = patch.namaLengkap.trim();
  if (patch.username !== undefined) updateDb.username = patch.username.trim().toLowerCase();
  if (patch.email !== undefined) updateDb.email = patch.email.trim() || null;
  if (patch.telepon !== undefined) updateDb.telepon = patch.telepon.trim() || null;

  const { data: updatedRow, error: dbErr } = await client
    .from("pengguna")
    .update(updateDb)
    .eq("id", targetPenggunaId)
    .select("id")
    .maybeSingle<{ id: number }>();

  if (dbErr) {
    throw new Error(`Gagal memperbarui data pengguna: ${dbErr.message}`);
  }
  if (!updatedRow) {
    throw new Error("Data profil pengguna gagal diperbarui (akses atau baris tidak ditemukan).");
  }

  const nextEmailClean = patch.email?.trim().toLowerCase();
  const shouldUpdateAuthEmail =
    Boolean(nextEmailClean) && nextEmailClean !== (user.email || "").toLowerCase();

  const { error: metaErr } = await client.auth.updateUser({
    ...(shouldUpdateAuthEmail ? { email: nextEmailClean } : {}),
    data: {
      nama_lengkap: patch.namaLengkap?.trim(),
      username: patch.username?.trim().toLowerCase(),
      telepon: patch.telepon?.trim() || "",
      bio: patch.bio?.trim() || "",
      cabang: patch.cabang?.trim() || "19 Summit Adventure — Pusat",
      avatar_color: patch.avatarColor || "night",
      avatar_url:
        uploadedAvatarUrl && !uploadedAvatarUrl.startsWith("data:")
          ? uploadedAvatarUrl
          : "",
    },
  });
  if (metaErr) {
    throw new Error(`Profil tersimpan ke DB, namun gagal menyinkronkan ke Auth: ${metaErr.message}`);
  }
}
