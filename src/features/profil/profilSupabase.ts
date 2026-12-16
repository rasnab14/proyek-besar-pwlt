import { createClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import { uploadImageDataUrlIfNeeded } from "@/features/barang/barangSupabase";
import type { AvatarColor, ProfilAkunRecord, ProfilRole } from "./types";

interface DbPenggunaProfilRow {
  id: number;
  auth_user_id: string | null;
  nama_lengkap: string;
  username: string;
  email: string | null;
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

  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return null;

  let row: DbPenggunaProfilRow | null = null;
  const { data: byUuid } = await client
    .from("pengguna")
    .select("id, auth_user_id, nama_lengkap, username, email, peran, terakhir_login, dibuat_pada, diubah_pada")
    .eq("auth_user_id", user.id)
    .maybeSingle<DbPenggunaProfilRow>();
  if (byUuid) {
    row = byUuid;
  } else if (user.email) {
    const { data: byEmail } = await client
      .from("pengguna")
      .select("id, auth_user_id, nama_lengkap, username, email, peran, terakhir_login, dibuat_pada, diubah_pada")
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
      telepon: String(meta.telepon || ""),
      bio: String(
        meta.bio ||
          (role === "owner"
            ? "Pemilik dan penanggung jawab operasional 19 Summit Rental & Store."
            : "Petugas operasional kasir & pemeriksaan unit sewa (08.00 – 21.00 WIB).")
      ),
      cabang: String(meta.cabang || "19 Summit Adventure — Pusat"),
      fotoDataUrl: typeof meta.avatar_url === "string" && meta.avatar_url ? meta.avatar_url : undefined,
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

  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return;

  let uploadedAvatarUrl = patch.fotoDataUrl;
  if (patch.fotoDataUrl && patch.fotoDataUrl.startsWith("data:image/")) {
    uploadedAvatarUrl =
      (await uploadImageDataUrlIfNeeded(
        client,
        "avatar" as "barang",
        `user-${user.id}`,
        patch.fotoDataUrl
      )) || patch.fotoDataUrl;
  }

  const nowIso = new Date().toISOString();
  const updateDb: Record<string, unknown> = {
    diubah_pada: nowIso,
  };
  if (patch.namaLengkap !== undefined) updateDb.nama_lengkap = patch.namaLengkap.trim();
  if (patch.username !== undefined) updateDb.username = patch.username.trim().toLowerCase();
  if (patch.email !== undefined) updateDb.email = patch.email.trim() || null;

  const query = client.from("pengguna").update(updateDb);
  const { error: dbErr } = await query.eq("auth_user_id", user.id);
  if (dbErr) {
    throw new Error(`Gagal memperbarui data pengguna: ${dbErr.message}`);
  }

  const { error: metaErr } = await client.auth.updateUser({
    data: {
      nama_lengkap: patch.namaLengkap?.trim(),
      username: patch.username?.trim().toLowerCase(),
      telepon: patch.telepon?.trim() || "",
      bio: patch.bio?.trim() || "",
      cabang: patch.cabang?.trim() || "19 Summit Adventure — Pusat",
      avatar_color: patch.avatarColor || "night",
      avatar_url: uploadedAvatarUrl || "",
    },
  });
  if (metaErr) {
    console.warn("[profilSupabase] Gagal memperbarui metadata auth:", metaErr.message);
  }
}
