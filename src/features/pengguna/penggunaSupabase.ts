import { createClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import { isNumericDbId } from "@/features/barang/barangSupabase";
import { resolveCurrentStaffActor } from "@/features/pengeluaran/pengeluaranSupabase";
import type {
  IzinKhususKode,
  MatriksAksesAdminMap,
  PenggunaRecord,
  RiwayatPenggunaItem,
  StatusAkun,
} from "./types";

interface DbPenggunaRow {
  id: number;
  auth_user_id: string | null;
  nama_lengkap: string;
  username: string;
  email: string | null;
  peran: "owner" | "admin";
  status: StatusAkun;
  perlu_ganti_password: boolean;
  terakhir_login: string | null;
  dibuat_pada: string;
  diubah_pada: string;
}

interface DbPenggunaIzinRow {
  pengguna_id: number;
  izin_kode: string;
}

const VALID_IZIN = new Set<IzinKhususKode>([
  "laporan_keuangan",
  "laporan_penyewaan",
  "laporan_penjualan",
  "laporan_stok",
  "laporan_pelanggan",
  "pembatalan_booking",
]);

const BULAN_PENDEK = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

function formatTanggalPendek(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getDate()} ${BULAN_PENDEK[d.getMonth()]} ${d.getFullYear()}`;
}

function formatWaktuPendek(iso: string | null | undefined): string {
  if (!iso) return "Belum pernah masuk";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const jam = String(d.getHours()).padStart(2, "0");
  const mnt = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${BULAN_PENDEK[d.getMonth()]} ${d.getFullYear()}, ${jam}.${mnt}`;
}

export async function fetchAllPenggunaFromSupabase(): Promise<PenggunaRecord[] | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const [userRes, izinRes, riwRes] = await Promise.all([
    client.from("pengguna").select("*").order("id", { ascending: true }),
    client.from("pengguna_izin").select("pengguna_id, izin_kode"),
    client
      .from("riwayat_aktivitas")
      .select("id, pengguna_id, entitas_id, data_sesudah, waktu")
      .eq("entitas", "pengguna")
      .order("waktu", { ascending: false })
      .limit(100),
  ]);

  if (userRes.error) {
    throw new Error(`Gagal memuat data pengguna: ${userRes.error.message}`);
  }

  const users = (userRes.data || []) as DbPenggunaRow[];
  const izinRows = (izinRes.data || []) as DbPenggunaIzinRow[];
  const riwRows = (riwRes.data || []) as Array<{
    id: number;
    pengguna_id: number | null;
    entitas_id: string | null;
    data_sesudah: Record<string, unknown> | null;
    waktu: string;
  }>;

  const nameMap = new Map<number, string>();
  users.forEach((u) => nameMap.set(Number(u.id), u.nama_lengkap));

  const izinByUser = new Map<number, IzinKhususKode[]>();
  izinRows.forEach((row) => {
    const k = String(row.izin_kode) as IzinKhususKode;
    if (!VALID_IZIN.has(k)) return;
    const uId = Number(row.pengguna_id);
    const list = izinByUser.get(uId) || [];
    if (!list.includes(k)) list.push(k);
    izinByUser.set(uId, list);
  });

  const primaryOwnerId = users.find((u) => u.peran === "owner")?.id;

  return users.map((u) => {
    const uId = Number(u.id);
    const unameTag = `@${u.username.toLowerCase()}`;
    const userLogs: RiwayatPenggunaItem[] = riwRows
      .filter(
        (r) =>
          (r.entitas_id && r.entitas_id.toLowerCase() === unameTag) ||
          Number(r.pengguna_id) === uId
      )
      .slice(0, 10)
      .map((r) => ({
        id: `rp-${r.id}`,
        waktu: formatWaktuPendek(r.waktu),
        aksi: String(r.data_sesudah?.keterangan || "Perubahan data akun"),
        oleh: (r.pengguna_id ? nameMap.get(Number(r.pengguna_id)) : undefined) || "Owner",
      }));

    if (userLogs.length === 0) {
      userLogs.push({
        id: `rp-init-${uId}`,
        waktu: formatWaktuPendek(u.dibuat_pada),
        aksi: u.peran === "owner" ? "Akun Owner Utama terdaftar di sistem." : "Akun Admin terdaftar.",
        oleh: "Sistem",
      });
    }

    return {
      id: String(uId),
      namaLengkap: u.nama_lengkap,
      username: u.username,
      email: u.email || "",
      telepon: "",
      peran: u.peran,
      status: u.status,
      izinKhusus: u.peran === "owner" ? [] : izinByUser.get(uId) || [],
      perluGantiPassword: Boolean(u.perlu_ganti_password),
      terakhirLogin: formatWaktuPendek(u.terakhir_login),
      dibuatPada: formatTanggalPendek(u.dibuat_pada),
      diubahPada: formatTanggalPendek(u.diubah_pada),
      isPrimaryOwner: u.peran === "owner" && u.id === primaryOwnerId,
      riwayat: userLogs,
    };
  });
}

export async function syncCreateAdminViaApi(input: {
  namaLengkap: string;
  username: string;
  email?: string;
  telepon?: string;
  password: string;
  wajibGantiPassword: boolean;
  izinKhusus?: IzinKhususKode[];
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/owner/pengguna", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      error?: { message?: string };
    };
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        error: json.error?.message || "Gagal membuat akun Admin.",
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghubungi server.",
    };
  }
}

export async function syncResetPasswordViaApi(
  id: string,
  tempPassword: string,
  wajibGantiPassword: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/owner/pengguna", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reset_password",
        id,
        tempPassword,
        wajibGantiPassword,
      }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      error?: { message?: string };
    };
    if (!res.ok || !json.ok) {
      return {
        ok: false,
        error: json.error?.message || "Gagal mengatur ulang password pengguna.",
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghubungi server.",
    };
  }
}

export async function syncUpdatePenggunaInSupabase(
  id: string,
  patch: {
    namaLengkap: string;
    username: string;
    email?: string;
    status: StatusAkun;
  }
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isNumericDbId(id)) {
    return { ok: false, error: "ID pengguna tidak valid." };
  }
  const client = createClient();
  if (!client) {
    return { ok: false, error: "Koneksi Supabase belum tersedia." };
  }

  const uId = Number(id);
  const cleanUser = patch.username.trim().toLowerCase();
  const cleanEmail = patch.email?.trim() || null;

  const { data: dupUser } = await client
    .from("pengguna")
    .select("id")
    .ilike("username", cleanUser)
    .neq("id", uId)
    .maybeSingle();
  if (dupUser) {
    return { ok: false, error: `Nama pengguna "${cleanUser}" sudah digunakan akun lain.` };
  }

  const actor = await resolveCurrentStaffActor(client);
  const { error } = await client
    .from("pengguna")
    .update({
      nama_lengkap: patch.namaLengkap.trim(),
      username: cleanUser,
      email: cleanEmail,
      status: patch.status,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", uId);

  if (error) {
    return { ok: false, error: error.message };
  }

  await client.from("riwayat_aktivitas").insert({
    pengguna_id: actor.id,
    jenis: "ubah",
    entitas: "pengguna",
    entitas_id: `@${cleanUser}`,
    data_sesudah: {
      kode: `@${cleanUser}`,
      keterangan: `Memperbarui akun ${patch.namaLengkap.trim()} (@${cleanUser}) [status: ${patch.status}].`,
    },
  });

  return { ok: true };
}

export async function syncUpdateIzinKhususInSupabase(
  id: string,
  izinKhusus: IzinKhususKode[]
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isNumericDbId(id)) {
    return { ok: false, error: "ID pengguna tidak valid." };
  }
  const client = createClient();
  if (!client) {
    return { ok: false, error: "Koneksi Supabase belum tersedia." };
  }

  const uId = Number(id);
  const actor = await resolveCurrentStaffActor(client);
  const cleanIzin = Array.from(new Set(izinKhusus.filter((k) => VALID_IZIN.has(k))));

  const { error: delErr } = await client
    .from("pengguna_izin")
    .delete()
    .eq("pengguna_id", uId);
  if (delErr) {
    return { ok: false, error: delErr.message };
  }

  if (cleanIzin.length > 0) {
    const { error: insErr } = await client.from("pengguna_izin").insert(
      cleanIzin.map((kode) => ({
        pengguna_id: uId,
        izin_kode: kode,
        diberikan_oleh: actor.id,
      }))
    );
    if (insErr) {
      return { ok: false, error: insErr.message };
    }
  }

  await client.from("riwayat_aktivitas").insert({
    pengguna_id: actor.id,
    jenis: "ubah",
    entitas: "pengguna",
    entitas_id: String(uId),
    data_sesudah: {
      kode: String(uId),
      keterangan:
        cleanIzin.length > 0
          ? `Memperbarui hak akses khusus: ${cleanIzin.join(", ")}.`
          : "Mencabut seluruh hak akses khusus pengguna.",
    },
  });

  return { ok: true };
}

export async function fetchMatriksAksesFromSupabase(): Promise<Partial<MatriksAksesAdminMap> | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const { data, error } = await client
    .from("pengaturan")
    .select("nilai")
    .eq("kunci", "matriks_hak_akses")
    .maybeSingle<{ nilai: Partial<MatriksAksesAdminMap> }>();

  if (error || !data?.nilai) return null;
  return data.nilai;
}

export async function syncMatriksAksesToSupabase(
  matriks: MatriksAksesAdminMap
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const { error } = await client.from("pengaturan").upsert(
    {
      kunci: "matriks_hak_akses",
      nilai: matriks,
      catatan: "Konfigurasi matriks hak akses menu Admin yang dikelola Owner",
    },
    { onConflict: "kunci" }
  );

  if (error) {
    throw new Error(`Gagal menyimpan matriks hak akses: ${error.message}`);
  }
}
