import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/browser";
import { isNumericDbId } from "@/features/barang/barangSupabase";
import type {
  KategoriPengeluaran,
  MetodeBayarBiaya,
  PengeluaranRecord,
  RiwayatPerubahanPengeluaran,
  StatusBayarBiaya,
} from "./types";

interface DbKategoriPengeluaranRow {
  id: number;
  nama: string;
  aktif: boolean;
  dihapus_pada: string | null;
}

interface DbPengeluaranRow {
  id: number;
  keterangan: string;
  kategori_id: number;
  tanggal: string;
  nominal: number;
  metode: string | null;
  status_bayar: string;
  tgl_bayar: string | null;
  jatuh_tempo: string | null;
  lampiran_url: string | null;
  catatan: string | null;
  dibuat_oleh: number | null;
  diubah_oleh: number | null;
  dihapus_pada: string | null;
  dibuat_pada: string;
  diubah_pada: string;
}

interface DbPenggunaSimple {
  id: number;
  nama_lengkap: string;
  peran: string;
}

interface DbRiwayatPengeluaranRow {
  id: number;
  pengguna_id: number | null;
  jenis: string;
  entitas_id: string | null;
  data_sebelum: Record<string, unknown> | null;
  data_sesudah: Record<string, unknown> | null;
  alasan: string | null;
  waktu: string;
}

export interface PengeluaranHydrationPayload {
  kategori: KategoriPengeluaran[];
  pengeluaran: PengeluaranRecord[];
}

export function dbMetodeToUi(metode: string | null | undefined): MetodeBayarBiaya | undefined {
  switch (String(metode || "").toLowerCase()) {
    case "tunai":
      return "Tunai";
    case "qris":
      return "QRIS";
    case "transfer":
      return "Transfer";
    default:
      return undefined;
  }
}

export function uiMetodeToDb(metode: MetodeBayarBiaya | undefined): "tunai" | "qris" | "transfer" | null {
  switch (metode) {
    case "Tunai":
      return "tunai";
    case "QRIS":
      return "qris";
    case "Transfer":
      return "transfer";
    default:
      return null;
  }
}

function formatWaktuTimeline(iso: string | null | undefined): string {
  if (!iso) return "-";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(parsed)
    .replace(/\./g, ":");
}

function extractFileNameFromPath(pathOrName: string | null | undefined): string | undefined {
  if (!pathOrName) return undefined;
  const trimmed = pathOrName.trim();
  if (!trimmed) return undefined;
  const clean = trimmed.split("?")[0];
  const segments = clean.split("/");
  const last = segments[segments.length - 1] || clean;
  // Hilangkan prefix timestamp jika ada (mis. 1730000000000-nota.pdf)
  return last.replace(/^\d{10,}-/, "");
}

function formatFieldValue(key: string, val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  if (key === "nominal") return `Rp ${(Number(val) || 0).toLocaleString("id-ID")}`;
  if (key === "status_bayar") {
    return val === "sudah_dibayar" ? "Sudah dibayar" : "Belum dibayar";
  }
  return String(val);
}

const PENGELUARAN_FIELD_LABELS: Record<string, string> = {
  keterangan: "Keterangan",
  kategori: "Kategori",
  tanggal: "Tanggal",
  nominal: "Nominal",
  status_bayar: "Status",
  metode: "Metode",
  tgl_bayar: "Tgl bayar",
  jatuh_tempo: "Jatuh tempo",
  catatan: "Catatan",
  lampiran_url: "Lampiran",
};

function describeActivityRow(act: DbRiwayatPengeluaranRow): string {
  if (act.jenis === "tambah") {
    return act.alasan || "Pengeluaran dicatat";
  }
  if (act.jenis === "hapus") {
    return act.alasan ? `Dihapus (${act.alasan})` : "Pengeluaran dihapus";
  }
  const before = act.data_sebelum || {};
  const after = act.data_sesudah || {};
  const changedKeys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(
    (k) => String(before[k] ?? "") !== String(after[k] ?? "")
  );
  if (changedKeys.length > 0) {
    const parts = changedKeys.map((k) => {
      const label = PENGELUARAN_FIELD_LABELS[k] || k;
      return `${label}: ${formatFieldValue(k, before[k])} → ${formatFieldValue(k, after[k])}`;
    });
    return parts.join(" · ");
  }
  return act.alasan || (act.jenis === "ubah_status" ? "Status pembayaran diperbarui" : "Data pengeluaran diperbarui");
}

function buildRiwayatFromDbRow(
  row: DbPengeluaranRow,
  penggunaMap: Map<number, string>,
  aktivitasRows: DbRiwayatPengeluaranRow[] = []
): RiwayatPerubahanPengeluaran[] {
  if (aktivitasRows.length > 0) {
    return aktivitasRows.map((act) => ({
      id: `act-${act.id}`,
      waktu: formatWaktuTimeline(act.waktu),
      oleh:
        (act.pengguna_id ? penggunaMap.get(Number(act.pengguna_id)) : undefined) ||
        "Staf",
      aksi: describeActivityRow(act),
    }));
  }

  const creatorName =
    (row.dibuat_oleh ? penggunaMap.get(row.dibuat_oleh) : undefined) || "Staf";
  const editorName =
    (row.diubah_oleh ? penggunaMap.get(row.diubah_oleh) : undefined) || creatorName;

  const list: RiwayatPerubahanPengeluaran[] = [
    {
      id: `log-create-${row.id}`,
      waktu: formatWaktuTimeline(row.dibuat_pada),
      oleh: creatorName,
      aksi: "Pengeluaran dicatat",
    },
  ];

  if (row.diubah_pada && row.diubah_pada !== row.dibuat_pada) {
    const createdMs = new Date(row.dibuat_pada).getTime();
    const updatedMs = new Date(row.diubah_pada).getTime();
    if (!Number.isNaN(createdMs) && !Number.isNaN(updatedMs) && updatedMs - createdMs > 2000) {
      list.unshift({
        id: `log-update-${row.id}`,
        waktu: formatWaktuTimeline(row.diubah_pada),
        oleh: editorName,
        aksi: "Data pengeluaran diperbarui",
      });
    }
  }

  return list;
}

function mapDbPengeluaranRow(
  row: DbPengeluaranRow,
  kategoriMap: Map<number, string>,
  penggunaMap: Map<number, string>,
  aktivitasRows: DbRiwayatPengeluaranRow[] = [],
  signedUrlMap?: Map<string, string>
): PengeluaranRecord {
  const statusBayar: StatusBayarBiaya =
    row.status_bayar === "belum_dibayar" ? "belum_dibayar" : "sudah_dibayar";
  const katIdNum = Number(row.kategori_id);
  const rawPath = row.lampiran_url?.trim() || undefined;
  const resolvedSigned = rawPath
    ? rawPath.startsWith("http://") || rawPath.startsWith("https://")
      ? rawPath
      : signedUrlMap?.get(rawPath)
    : undefined;

  return {
    id: String(row.id),
    keterangan: row.keterangan,
    kategoriId: String(katIdNum),
    kategoriNama: kategoriMap.get(katIdNum) || "Operasional",
    tanggal: String(row.tanggal),
    nominal: Number(row.nominal) || 0,
    statusBayar,
    metode: statusBayar === "sudah_dibayar" ? dbMetodeToUi(row.metode) : undefined,
    tglBayar: row.tgl_bayar || undefined,
    jatuhTempo: row.jatuh_tempo || undefined,
    catatan: row.catatan || undefined,
    lampiranNama: extractFileNameFromPath(rawPath),
    lampiranPath: rawPath,
    lampiranSignedUrl: resolvedSigned,
    riwayat: buildRiwayatFromDbRow(row, penggunaMap, aktivitasRows),
  };
}

export async function getPengeluaranLampiranSignedUrl(
  pathOrUrl: string | undefined | null
): Promise<string | null> {
  if (!pathOrUrl) return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const { data, error } = await client.storage
    .from("pengeluaran")
    .createSignedUrl(trimmed, 60 * 60);
  if (error || !data?.signedUrl) {
    console.warn("[pengeluaranSupabase] Gagal membuat signed URL:", error?.message);
    return null;
  }
  return data.signedUrl;
}

async function logPengeluaranRiwayat(
  client: SupabaseClient,
  params: {
    penggunaId: number | null;
    jenis: "tambah" | "ubah" | "ubah_status" | "hapus";
    entitasId: string;
    dataSebelum?: Record<string, unknown> | null;
    dataSesudah?: Record<string, unknown> | null;
    alasan?: string | null;
  }
): Promise<void> {
  const { error } = await client.from("riwayat_aktivitas").insert({
    pengguna_id: params.penggunaId,
    jenis: params.jenis,
    entitas: "pengeluaran",
    entitas_id: params.entitasId,
    data_sebelum: params.dataSebelum ?? null,
    data_sesudah: params.dataSesudah ?? null,
    alasan: params.alasan ?? null,
  });
  if (error) {
    console.warn("[pengeluaranSupabase] Gagal mencatat riwayat_aktivitas:", error.message);
  }
}

export async function resolveCurrentStaffActor(
  client: SupabaseClient
): Promise<{ id: number | null; nama: string }> {
  try {
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) return { id: null, nama: "Admin Toko" };

    const { data: byUuid } = await client
      .from("pengguna")
      .select("id, nama_lengkap, peran")
      .eq("auth_user_id", user.id)
      .maybeSingle<DbPenggunaSimple>();
    if (byUuid) {
      return { id: Number(byUuid.id), nama: byUuid.nama_lengkap };
    }

    if (user.email) {
      const { data: byEmail } = await client
        .from("pengguna")
        .select("id, nama_lengkap, peran")
        .eq("email", user.email)
        .maybeSingle<DbPenggunaSimple>();
      if (byEmail) {
        return { id: Number(byEmail.id), nama: byEmail.nama_lengkap };
      }
    }

    return { id: null, nama: user.email || "Admin Toko" };
  } catch {
    return { id: null, nama: "Admin Toko" };
  }
}

export async function fetchAllPengeluaranFromSupabase(): Promise<PengeluaranHydrationPayload | null> {
  if (!isSupabaseConfigured()) return null;
  const client = createClient();
  if (!client) return null;

  const { data: authData } = await client.auth.getUser();
  if (!authData?.user) return null;

  const [katRes, pglRes, penggunaRes, actRes] = await Promise.all([
    client
      .from("kategori_pengeluaran")
      .select("id, nama, aktif, dihapus_pada")
      .is("dihapus_pada", null)
      .order("id", { ascending: true }),
    client
      .from("pengeluaran")
      .select(
        "id, keterangan, kategori_id, tanggal, nominal, metode, status_bayar, tgl_bayar, jatuh_tempo, lampiran_url, catatan, dibuat_oleh, diubah_oleh, dihapus_pada, dibuat_pada, diubah_pada"
      )
      .is("dihapus_pada", null)
      .order("tanggal", { ascending: false })
      .order("id", { ascending: false }),
    client.rpc("get_staff_directory"),
    client
      .from("riwayat_aktivitas")
      .select("id, pengguna_id, jenis, entitas_id, data_sebelum, data_sesudah, alasan, waktu")
      .eq("entitas", "pengeluaran")
      .order("waktu", { ascending: false })
      .order("id", { ascending: false }),
  ]);

  if (katRes.error) {
    throw new Error(`Gagal memuat kategori pengeluaran: ${katRes.error.message}`);
  }
  if (pglRes.error) {
    throw new Error(`Gagal memuat data pengeluaran: ${pglRes.error.message}`);
  }

  const katRows = (katRes.data || []) as DbKategoriPengeluaranRow[];
  const pglRows = (pglRes.data || []) as DbPengeluaranRow[];
  const userRows = (penggunaRes.data || []) as DbPenggunaSimple[];
  const actRows = (actRes.data || []) as DbRiwayatPengeluaranRow[];

  const kategoriMap = new Map<number, string>();
  const kategori: KategoriPengeluaran[] = katRows.map((k) => {
    const numId = Number(k.id);
    kategoriMap.set(numId, k.nama);
    return {
      id: String(numId),
      nama: k.nama,
      aktif: Boolean(k.aktif),
    };
  });

  const penggunaMap = new Map<number, string>();
  userRows.forEach((u) => {
    penggunaMap.set(Number(u.id), u.nama_lengkap);
  });

  const actByPengeluaranId = new Map<string, DbRiwayatPengeluaranRow[]>();
  actRows.forEach((a) => {
    if (!a.entitas_id) return;
    const list = actByPengeluaranId.get(a.entitas_id) || [];
    list.push(a);
    actByPengeluaranId.set(a.entitas_id, list);
  });

  // Buat signed URL untuk file di bucket private "pengeluaran"
  const storagePaths = Array.from(
    new Set(
      pglRows
        .map((r) => r.lampiran_url?.trim() || "")
        .filter((p) => p.length > 0 && !p.startsWith("http://") && !p.startsWith("https://") && p.includes("/"))
    )
  );
  const signedUrlMap = new Map<string, string>();
  if (storagePaths.length > 0) {
    const { data: signedList, error: signErr } = await client.storage
      .from("pengeluaran")
      .createSignedUrls(storagePaths, 60 * 60);
    if (!signErr && signedList) {
      signedList.forEach((item) => {
        if (item.path && item.signedUrl) {
          signedUrlMap.set(item.path, item.signedUrl);
        }
      });
    }
  }

  const pengeluaran = pglRows.map((row) =>
    mapDbPengeluaranRow(
      row,
      kategoriMap,
      penggunaMap,
      actByPengeluaranId.get(String(row.id)) || [],
      signedUrlMap
    )
  );

  return { kategori, pengeluaran };
}

async function uploadLampiranPengeluaran(
  client: SupabaseClient,
  file: File
): Promise<string | null> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const objectPath = `nota/${Date.now()}-${safeName}`;
  const { error } = await client.storage
    .from("pengeluaran")
    .upload(objectPath, file, { upsert: true, contentType: file.type || undefined });
  if (error) {
    throw new Error(`Gagal mengunggah lampiran: ${error.message}`);
  }
  return objectPath;
}

export async function syncSavePengeluaranToSupabase(
  payload: {
    id?: string;
    keterangan: string;
    kategoriId: string;
    kategoriNama: string;
    tanggal: string;
    nominal: number;
    statusBayar: StatusBayarBiaya;
    metode?: MetodeBayarBiaya;
    tglBayar?: string;
    jatuhTempo?: string;
    catatan?: string;
    lampiranNama?: string;
    lampiranFile?: File | null;
    clearLampiran?: boolean;
  }
): Promise<PengeluaranRecord> {
  const client = createClient();
  if (!client) {
    throw new Error("Koneksi Supabase belum tersedia.");
  }

  const actor = await resolveCurrentStaffActor(client);

  let kategoriDbId = isNumericDbId(payload.kategoriId)
    ? Number(payload.kategoriId)
    : null;
  if (!kategoriDbId) {
    const { data: katFound } = await client
      .from("kategori_pengeluaran")
      .select("id")
      .ilike("nama", payload.kategoriNama.trim())
      .is("dihapus_pada", null)
      .maybeSingle<{ id: number }>();
    if (katFound) {
      kategoriDbId = Number(katFound.id);
    } else {
      const { data: katCreated, error: katErr } = await client
        .from("kategori_pengeluaran")
        .insert({ nama: payload.kategoriNama.trim(), aktif: true })
        .select("id")
        .single<{ id: number }>();
      if (katErr || !katCreated) {
        throw new Error(katErr?.message || "Kategori pengeluaran tidak ditemukan.");
      }
      kategoriDbId = Number(katCreated.id);
    }
  }

  let lampiranUrlPatch: string | null | undefined = undefined;
  if (payload.lampiranFile) {
    lampiranUrlPatch = await uploadLampiranPengeluaran(client, payload.lampiranFile);
  } else if (payload.clearLampiran) {
    lampiranUrlPatch = null;
  }

  const isPaid = payload.statusBayar === "sudah_dibayar";
  const dbMetode = isPaid ? uiMetodeToDb(payload.metode) || "tunai" : null;
  const dbTglBayar = isPaid ? payload.tglBayar || payload.tanggal : null;
  const dbJatuhTempo = !isPaid && payload.jatuhTempo ? payload.jatuhTempo : null;

  const baseFields: Record<string, unknown> = {
    keterangan: payload.keterangan.trim(),
    kategori_id: kategoriDbId,
    tanggal: payload.tanggal,
    nominal: Math.max(1, Math.round(payload.nominal)),
    status_bayar: payload.statusBayar,
    metode: dbMetode,
    tgl_bayar: dbTglBayar,
    jatuh_tempo: dbJatuhTempo,
    catatan: payload.catatan?.trim() || null,
    diubah_oleh: actor.id,
    diubah_pada: new Date().toISOString(),
  };

  if (lampiranUrlPatch !== undefined) {
    baseFields.lampiran_url = lampiranUrlPatch;
  }

  let savedRow: DbPengeluaranRow | null = null;
  if (payload.id && isNumericDbId(payload.id)) {
    const { data: beforeRow } = await client
      .from("pengeluaran")
      .select("*")
      .eq("id", Number(payload.id))
      .maybeSingle<DbPengeluaranRow>();

    const { data, error } = await client
      .from("pengeluaran")
      .update(baseFields)
      .eq("id", Number(payload.id))
      .select("*")
      .single<DbPengeluaranRow>();
    if (error || !data) {
      throw new Error(error?.message || "Gagal memperbarui pengeluaran.");
    }
    savedRow = data;

    if (beforeRow) {
      await logPengeluaranRiwayat(client, {
        penggunaId: actor.id,
        jenis: "ubah",
        entitasId: String(data.id),
        dataSebelum: {
          keterangan: beforeRow.keterangan,
          tanggal: beforeRow.tanggal,
          nominal: beforeRow.nominal,
          status_bayar: beforeRow.status_bayar,
          metode: beforeRow.metode,
          tgl_bayar: beforeRow.tgl_bayar,
          jatuh_tempo: beforeRow.jatuh_tempo,
          catatan: beforeRow.catatan,
        },
        dataSesudah: {
          keterangan: data.keterangan,
          tanggal: data.tanggal,
          nominal: data.nominal,
          status_bayar: data.status_bayar,
          metode: data.metode,
          tgl_bayar: data.tgl_bayar,
          jatuh_tempo: data.jatuh_tempo,
          catatan: data.catatan,
        },
        alasan: "Pembaruan data pengeluaran",
      });
    }
  } else {
    const { data, error } = await client
      .from("pengeluaran")
      .insert({
        ...baseFields,
        dibuat_oleh: actor.id,
        lampiran_url: lampiranUrlPatch ?? null,
      })
      .select("*")
      .single<DbPengeluaranRow>();
    if (error || !data) {
      throw new Error(error?.message || "Gagal menyimpan pengeluaran baru.");
    }
    savedRow = data;

    await logPengeluaranRiwayat(client, {
      penggunaId: actor.id,
      jenis: "tambah",
      entitasId: String(data.id),
      dataSesudah: {
        keterangan: data.keterangan,
        nominal: data.nominal,
        status_bayar: data.status_bayar,
      },
      alasan: "Pengeluaran dicatat",
    });
  }

  const kategoriMap = new Map<number, string>([[kategoriDbId, payload.kategoriNama]]);
  const penggunaMap = new Map<number, string>();
  if (actor.id) penggunaMap.set(actor.id, actor.nama);

  const signedUrlMap = new Map<string, string>();
  if (savedRow.lampiran_url) {
    const signed = await getPengeluaranLampiranSignedUrl(savedRow.lampiran_url);
    if (signed) signedUrlMap.set(savedRow.lampiran_url, signed);
  }

  return mapDbPengeluaranRow(savedRow, kategoriMap, penggunaMap, [], signedUrlMap);
}

export async function syncToggleStatusBayarPengeluaranInSupabase(
  id: string,
  nextStatus: StatusBayarBiaya,
  metode: MetodeBayarBiaya = "Tunai",
  tglBayar?: string
): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const actor = await resolveCurrentStaffActor(client);
  const todayIso = new Date().toISOString().split("T")[0];
  const isPaid = nextStatus === "sudah_dibayar";
  const nextMetode = isPaid ? uiMetodeToDb(metode) || "tunai" : null;
  const nextTglBayar = isPaid ? tglBayar || todayIso : null;

  const { data: beforeRow } = await client
    .from("pengeluaran")
    .select("status_bayar, metode, tgl_bayar")
    .eq("id", Number(id))
    .maybeSingle<{ status_bayar: string; metode: string | null; tgl_bayar: string | null }>();

  const { error } = await client
    .from("pengeluaran")
    .update({
      status_bayar: nextStatus,
      metode: nextMetode,
      tgl_bayar: nextTglBayar,
      jatuh_tempo: isPaid ? null : undefined,
      diubah_oleh: actor.id,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", Number(id));

  if (error) {
    throw new Error(error.message);
  }

  await logPengeluaranRiwayat(client, {
    penggunaId: actor.id,
    jenis: "ubah_status",
    entitasId: id,
    dataSebelum: beforeRow
      ? {
          status_bayar: beforeRow.status_bayar,
          metode: beforeRow.metode,
        }
      : null,
    dataSesudah: {
      status_bayar: nextStatus,
      metode: nextMetode,
    },
    alasan: isPaid
      ? "Ditandai Sudah dibayar"
      : "Pembayaran dibatalkan (Belum dibayar)",
  });
}

export async function syncSoftDeletePengeluaranInSupabase(id: string): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const actor = await resolveCurrentStaffActor(client);
  const nowIso = new Date().toISOString();
  const { error } = await client
    .from("pengeluaran")
    .update({
      dihapus_pada: nowIso,
      diubah_oleh: actor.id,
      diubah_pada: nowIso,
    })
    .eq("id", Number(id));

  if (error) {
    throw new Error(error.message);
  }

  await logPengeluaranRiwayat(client, {
    penggunaId: actor.id,
    jenis: "hapus",
    entitasId: id,
    alasan: "Dihapus melalui daftar pengeluaran",
  });
}

export async function syncRestorePengeluaranInSupabase(id: string): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const actor = await resolveCurrentStaffActor(client);
  const { error } = await client
    .from("pengeluaran")
    .update({
      dihapus_pada: null,
      diubah_oleh: actor.id,
      diubah_pada: new Date().toISOString(),
    })
    .eq("id", Number(id));

  if (error) {
    throw new Error(error.message);
  }

  await logPengeluaranRiwayat(client, {
    penggunaId: actor.id,
    jenis: "tambah",
    entitasId: id,
    alasan: "Pengeluaran dipulihkan (Urungkan hapus)",
  });
}

export async function syncAddKategoriPengeluaranToSupabase(
  nama: string
): Promise<{ ok: boolean; record?: KategoriPengeluaran; error?: string }> {
  const client = createClient();
  if (!client) return { ok: false, error: "Supabase belum dikonfigurasi." };

  const clean = nama.trim();
  if (!clean) return { ok: false, error: "Nama kategori tidak boleh kosong." };

  const { data: dup } = await client
    .from("kategori_pengeluaran")
    .select("id")
    .ilike("nama", clean)
    .is("dihapus_pada", null)
    .maybeSingle();
  if (dup) {
    return { ok: false, error: "Nama kategori sudah tersedia." };
  }

  const { data, error } = await client
    .from("kategori_pengeluaran")
    .insert({ nama: clean, aktif: true })
    .select("id, nama, aktif")
    .single<{ id: number; nama: string; aktif: boolean }>();

  if (error || !data) {
    return { ok: false, error: error?.message || "Gagal menambah kategori." };
  }

  return {
    ok: true,
    record: { id: String(data.id), nama: data.nama, aktif: Boolean(data.aktif) },
  };
}

export async function syncRenameKategoriPengeluaranInSupabase(
  id: string,
  namaBaru: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isNumericDbId(id)) return { ok: false, error: "ID kategori tidak valid." };
  const client = createClient();
  if (!client) return { ok: false, error: "Supabase belum dikonfigurasi." };

  const clean = namaBaru.trim();
  if (!clean) return { ok: false, error: "Nama kategori tidak boleh kosong." };

  const { data: dup } = await client
    .from("kategori_pengeluaran")
    .select("id")
    .ilike("nama", clean)
    .is("dihapus_pada", null)
    .neq("id", Number(id))
    .maybeSingle();
  if (dup) {
    return { ok: false, error: "Nama kategori sudah digunakan." };
  }

  const { error } = await client
    .from("kategori_pengeluaran")
    .update({ nama: clean })
    .eq("id", Number(id));
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncToggleAktifKategoriPengeluaranInSupabase(
  id: string,
  nextAktif: boolean
): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const { error } = await client
    .from("kategori_pengeluaran")
    .update({ aktif: nextAktif })
    .eq("id", Number(id));
  if (error) throw new Error(error.message);
}

export async function syncSoftDeleteKategoriPengeluaranInSupabase(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isNumericDbId(id)) return { ok: false, error: "ID kategori tidak valid." };
  const client = createClient();
  if (!client) return { ok: false, error: "Supabase belum dikonfigurasi." };

  const { count } = await client
    .from("pengeluaran")
    .select("id", { count: "exact", head: true })
    .eq("kategori_id", Number(id))
    .is("dihapus_pada", null);

  if ((count || 0) > 0) {
    return { ok: false, error: "Kategori masih digunakan oleh data pengeluaran." };
  }

  const { error } = await client
    .from("kategori_pengeluaran")
    .update({
      dihapus_pada: new Date().toISOString(),
      aktif: false,
    })
    .eq("id", Number(id));

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncRestoreKategoriPengeluaranInSupabase(id: string): Promise<void> {
  if (!isNumericDbId(id) || !isSupabaseConfigured()) return;
  const client = createClient();
  if (!client) return;

  const { error } = await client
    .from("kategori_pengeluaran")
    .update({
      dihapus_pada: null,
      aktif: true,
    })
    .eq("id", Number(id));
  if (error) throw new Error(error.message);
}
