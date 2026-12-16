import type { SupabaseClient } from "@supabase/supabase-js";

export type AuditJenis =
  | "login"
  | "logout"
  | "tambah"
  | "ubah"
  | "hapus"
  | "batal"
  | "ubah_status"
  | "ubah_kondisi";

export interface LogActivityParams {
  penggunaId: number;
  jenis: AuditJenis | "pembatalan";
  entitas: string;
  entitasId?: string | number | null;
  dataSebelum?: Record<string, unknown> | null;
  dataSesudah?: Record<string, unknown> | null;
  alasan?: string | null;
}

/**
 * Mencatat mutasi/aksi pengguna ke tabel append-only `public.riwayat_aktivitas`.
 * Constraint DB `ck_alasan_hapus` mewajibkan `alasan` bila `jenis` adalah `hapus` atau `batal`.
 */
export async function logActivity(
  supabase: SupabaseClient,
  params: LogActivityParams
): Promise<void> {
  const normalizedJenis: AuditJenis =
    params.jenis === "pembatalan" ? "batal" : params.jenis;

  const trimmedReason = params.alasan?.trim() || null;
  if (
    (normalizedJenis === "hapus" || normalizedJenis === "batal") &&
    !trimmedReason
  ) {
    throw new Error(
      `Audit log dengan jenis '${normalizedJenis}' wajib menyertakan alasan.`
    );
  }

  const { error } = await supabase.from("riwayat_aktivitas").insert({
    pengguna_id: params.penggunaId,
    jenis: normalizedJenis,
    entitas: params.entitas,
    entitas_id:
      params.entitasId !== undefined && params.entitasId !== null
        ? String(params.entitasId)
        : null,
    data_sebelum: params.dataSebelum ?? null,
    data_sesudah: params.dataSesudah ?? null,
    alasan: trimmedReason,
  });

  if (error) {
    throw new Error(`Gagal mencatat riwayat aktivitas: ${error.message}`);
  }
}
