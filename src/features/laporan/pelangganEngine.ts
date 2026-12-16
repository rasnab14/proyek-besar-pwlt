// src/features/laporan/pelangganEngine.ts
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { INITIAL_PELANGGAN } from "@/features/pelanggan/mockData";
import {
  ensurePelangganHydrated,
  getStoredPelanggan,
  hasPelangganHydrated,
} from "@/features/pelanggan/pelangganStore";
import { PelangganRecord } from "@/features/pelanggan/types";
import { INITIAL_TRANSAKSI_JUAL } from "@/features/transaksi-jual/mockData";
import {
  ensureJualHydrated,
  getStoredTransaksiJual,
  hasJualHydrated,
} from "@/features/transaksi-jual/jualStore";
import { TransaksiJualRecord } from "@/features/transaksi-jual/types";
import { INITIAL_TRANSAKSI_SEWA } from "@/features/transaksi-sewa/mockData";
import {
  ensureSewaHydrated,
  getStoredTransaksiSewa,
  hasSewaHydrated,
} from "@/features/transaksi-sewa/sewaStore";
import { TransaksiSewaRecord } from "@/features/transaksi-sewa/types";
import { formatTanggalSingkat } from "./keuanganEngine";
import {
  BarisLaporanPelanggan,
  PeriodeState,
  RingkasanLaporanPelanggan,
  SortLaporanPelanggan,
  TransaksiRingkasPelanggan,
} from "./types";

export interface PelangganLaporanSources {
  pelanggan: PelangganRecord[];
  sewa: TransaksiSewaRecord[];
  jual: TransaksiJualRecord[];
}

const EMPTY_PELANGGAN_SOURCES: PelangganLaporanSources = {
  pelanggan: [],
  sewa: [],
  jual: [],
};

const SERVER_PELANGGAN_SOURCES: PelangganLaporanSources = isSupabaseConfigured()
  ? EMPTY_PELANGGAN_SOURCES
  : {
      pelanggan: INITIAL_PELANGGAN,
      sewa: INITIAL_TRANSAKSI_SEWA,
      jual: INITIAL_TRANSAKSI_JUAL,
    };

let cachedPelSig: string | undefined = undefined;
let cachedPelSources: PelangganLaporanSources = SERVER_PELANGGAN_SOURCES;

const BULAN_MAP: Record<string, string> = {
  jan: "01",
  januari: "01",
  feb: "02",
  februari: "02",
  mar: "03",
  maret: "03",
  apr: "04",
  april: "04",
  mei: "05",
  jun: "06",
  juni: "06",
  jul: "07",
  juli: "07",
  agu: "08",
  agustus: "08",
  sep: "09",
  september: "09",
  okt: "10",
  oktober: "10",
  nov: "11",
  november: "11",
  des: "12",
  desember: "12",
};

export function subscribePelangganLaporanSources(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (isSupabaseConfigured()) {
    void Promise.all([
      ensurePelangganHydrated(),
      ensureSewaHydrated(),
      ensureJualHydrated(),
    ]);
  }
  const events = [
    "summit_pelanggan_updated",
    "summit_transaksi_updated",
    "summit_transaksijual_updated",
    "storage",
  ];
  events.forEach((ev) => window.addEventListener(ev, callback));
  return () => {
    events.forEach((ev) => window.removeEventListener(ev, callback));
  };
}

export function getPelangganLaporanSourcesSnapshot(): PelangganLaporanSources {
  if (typeof window === "undefined") return SERVER_PELANGGAN_SOURCES;
  try {
    const pelReady = !isSupabaseConfigured() || hasPelangganHydrated();
    const sewaReady = !isSupabaseConfigured() || hasSewaHydrated();
    const jualReady = !isSupabaseConfigured() || hasJualHydrated();

    const sig = [
      pelReady ? "1" : "0",
      sewaReady ? "1" : "0",
      jualReady ? "1" : "0",
      localStorage.getItem("summit_data_pelanggan") ?? "",
      localStorage.getItem("summit_transaksi_sewa_data") ?? "",
      localStorage.getItem("summit_transaksi_jual_data") ?? "",
    ].join("||");

    if (cachedPelSig !== undefined && sig === cachedPelSig) {
      return cachedPelSources;
    }

    const next: PelangganLaporanSources = {
      pelanggan: pelReady ? getStoredPelanggan() : [],
      sewa: sewaReady ? getStoredTransaksiSewa() : [],
      jual: jualReady ? getStoredTransaksiJual() : [],
    };

    cachedPelSig = sig;
    cachedPelSources = next;
    return cachedPelSources;
  } catch {
    return cachedPelSources;
  }
}

export function getPelangganLaporanSourcesServerSnapshot(): PelangganLaporanSources {
  return SERVER_PELANGGAN_SOURCES;
}

function normalizePhoneDigits(raw: string | undefined): string {
  return (raw || "").replace(/\D/g, "");
}

/**
 * Mengonversi format tanggal ISO ("2026-11-02") maupun tampilan Indonesia
 * ("12 – 15 Nov 2026", "5 Nov 2026", "20 – 22 Okt 2026") menjadi "YYYY-MM-DD".
 */
export function parseTanggalIndoToIso(raw: string | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }

  // Ambil angka tanggal pertama, nama bulan, dan tahun (misal "12 – 15 Nov 2026" -> 12, Nov, 2026)
  const matchRange = trimmed.match(/(\d{1,2})\s*(?:[–-]\s*\d{1,2}\s*)?([A-Za-z]+)\s*(\d{4})/);
  if (matchRange) {
    const day = matchRange[1].padStart(2, "0");
    const monthKey = matchRange[2].toLowerCase();
    const monthNum = BULAN_MAP[monthKey];
    const year = matchRange[3];
    if (monthNum) {
      return `${year}-${monthNum}-${day}`;
    }
  }
  return "";
}

function matchesPeriode(rawIso: string, periode: PeriodeState): boolean {
  if (!rawIso) return false;
  if (periode.mode === "harian") {
    return rawIso === periode.tanggal;
  }
  return rawIso.slice(0, 7) === periode.bulan;
}

export function buildLaporanPelanggan(
  sources: PelangganLaporanSources,
  periode: PeriodeState,
  filter: { query: string; sortBy: SortLaporanPelanggan }
): RingkasanLaporanPelanggan {
  const q = filter.query.trim().toLowerCase();

  // Indeks pelanggan terdaftar untuk pencocokan cepat nama / telepon
  const byName = new Map<string, PelangganRecord>();
  const byPhone = new Map<string, PelangganRecord>();

  for (const p of sources.pelanggan) {
    byName.set(p.nama.trim().toLowerCase(), p);
    const digits = normalizePhoneDigits(p.telepon);
    if (digits.length >= 6) {
      byPhone.set(digits, p);
    }
  }

  const resolveCustomer = (
    namaRaw: string | undefined,
    telRaw: string | undefined
  ): {
    key: string;
    pelangganId?: string;
    kodePelanggan?: string;
    nama: string;
    telepon: string;
  } => {
    const nama = (namaRaw || "").trim() || "Pelanggan Walk-in";
    const telepon = (telRaw || "").trim() || "—";
    const digits = normalizePhoneDigits(telepon);

    const matched =
      (digits.length >= 6 ? byPhone.get(digits) : undefined) ||
      byName.get(nama.toLowerCase());

    if (matched) {
      return {
        key: `reg-${matched.id}`,
        pelangganId: matched.id,
        kodePelanggan: matched.kode,
        nama: matched.nama,
        telepon: matched.telepon || telepon,
      };
    }

    return {
      key: `anon-${nama.toLowerCase()}||${digits}`,
      nama,
      telepon,
    };
  };

  interface AccCustomer {
    key: string;
    pelangganId?: string;
    kodePelanggan?: string;
    nama: string;
    telepon: string;
    jumlahSewa: number;
    jumlahJual: number;
    nilaiSewa: number;
    nilaiJual: number;
    transaksiPeriode: TransaksiRingkasPelanggan[];
    seenCodes: Set<string>;
  }

  const customerMap = new Map<string, AccCustomer>();

  const getOrCreateAcc = (resolved: ReturnType<typeof resolveCustomer>): AccCustomer => {
    const existing = customerMap.get(resolved.key);
    if (existing) return existing;
    const created: AccCustomer = {
      key: resolved.key,
      pelangganId: resolved.pelangganId,
      kodePelanggan: resolved.kodePelanggan,
      nama: resolved.nama,
      telepon: resolved.telepon,
      jumlahSewa: 0,
      jumlahJual: 0,
      nilaiSewa: 0,
      nilaiJual: 0,
      transaksiPeriode: [],
      seenCodes: new Set<string>(),
    };
    customerMap.set(resolved.key, created);
    return created;
  };

  const addTxToCustomer = (
    acc: AccCustomer,
    tx: TransaksiRingkasPelanggan
  ): void => {
    const codeKey = tx.kode.trim().toLowerCase();
    if (acc.seenCodes.has(codeKey)) return;
    acc.seenCodes.add(codeKey);

    if (tx.jenis === "sewa") {
      acc.jumlahSewa += 1;
      acc.nilaiSewa += tx.nilai;
    } else {
      acc.jumlahJual += 1;
      acc.nilaiJual += tx.nilai;
    }
    acc.transaksiPeriode.push(tx);
  };

  // 1. Transaksi Sewa (dari modul Admin sewaStore)
  for (const tx of sources.sewa) {
    const tanggalIso = (tx.tglMulai || tx.waktuDibuat || "").slice(0, 10);
    if (!matchesPeriode(tanggalIso, periode)) continue;

    const resolved = resolveCustomer(tx.pelanggan?.nama, tx.pelanggan?.telepon);
    const acc = getOrCreateAcc(resolved);

    const sumItems = Array.isArray(tx.items)
      ? tx.items.reduce((accSum, it) => accSum + (Number(it.subtotal) || 0), 0)
      : 0;
    const nilai = sumItems > 0 ? sumItems : Number(tx.totalTagihan) || 0;

    addTxToCustomer(acc, {
      kode: tx.kode,
      jenis: "sewa",
      tanggalIso,
      tanggalDisplay: formatTanggalSingkat(tanggalIso),
      ringkasan: tx.barangDiPelanggan || (tx.items || []).map((i) => i.nama).join(", ") || "—",
      nilai,
      status: tx.status === "lunas" ? "Lunas" : "Belum lunas",
    });
  }

  // 2. Transaksi Penjualan (dari modul Admin jualStore)
  for (const tx of sources.jual) {
    if (tx.status === "dibatalkan") continue;
    const tanggalIso = (tx.waktu || "").slice(0, 10);
    if (!matchesPeriode(tanggalIso, periode)) continue;

    const resolved = resolveCustomer(tx.pelanggan?.nama, tx.pelanggan?.telepon);
    const acc = getOrCreateAcc(resolved);

    addTxToCustomer(acc, {
      kode: tx.kode,
      jenis: "jual",
      tanggalIso,
      tanggalDisplay: formatTanggalSingkat(tanggalIso),
      ringkasan: tx.barangRingkasan || (tx.items || []).map((i) => i.nama).join(", ") || "—",
      nilai: Number(tx.total) || 0,
      status: "Lunas",
    });
  }

  // 3. Riwayat transaksi pada Data Pelanggan (untuk histori transaksi tambahan yang tercatat di pelangganStore)
  for (const pel of sources.pelanggan) {
    for (const r of pel.riwayatTransaksi || []) {
      const tanggalIso = parseTanggalIndoToIso(r.tanggal);
      if (!matchesPeriode(tanggalIso, periode)) continue;

      const resolved = resolveCustomer(pel.nama, pel.telepon);
      const acc = getOrCreateAcc(resolved);

      addTxToCustomer(acc, {
        kode: r.kode,
        jenis: r.jenis,
        tanggalIso,
        tanggalDisplay: formatTanggalSingkat(tanggalIso),
        ringkasan: r.items || "—",
        nilai: Number(r.total) || 0,
        status: r.status || "Selesai",
      });
    }
  }

  // Filter hanya pelanggan yang bertransaksi pada periode ini + sesuai kotak cari
  const allRows: BarisLaporanPelanggan[] = Array.from(customerMap.values())
    .filter((acc) => acc.jumlahSewa + acc.jumlahJual > 0)
    .map((acc) => {
      acc.transaksiPeriode.sort((a, b) =>
        a.tanggalIso < b.tanggalIso ? 1 : a.tanggalIso > b.tanggalIso ? -1 : 0
      );
      return {
        key: acc.key,
        pelangganId: acc.pelangganId,
        kodePelanggan: acc.kodePelanggan,
        nama: acc.nama,
        telepon: acc.telepon,
        jumlahSewa: acc.jumlahSewa,
        jumlahJual: acc.jumlahJual,
        totalTransaksi: acc.jumlahSewa + acc.jumlahJual,
        nilaiSewa: acc.nilaiSewa,
        nilaiJual: acc.nilaiJual,
        totalNilai: acc.nilaiSewa + acc.nilaiJual,
        transaksiPeriode: acc.transaksiPeriode,
      };
    })
    .filter((row) => {
      if (!q) return true;
      return (
        row.nama.toLowerCase().includes(q) ||
        row.telepon.toLowerCase().includes(q) ||
        (row.kodePelanggan || "").toLowerCase().includes(q)
      );
    });

  // Sort sesuai pilihan pengguna
  const barisPelanggan = [...allRows].sort((a, b) => {
    if (filter.sortBy === "nilai") {
      return b.totalNilai - a.totalNilai || b.totalTransaksi - a.totalTransaksi;
    }
    if (filter.sortBy === "sewa") {
      return b.jumlahSewa - a.jumlahSewa || b.totalNilai - a.totalNilai;
    }
    if (filter.sortBy === "jual") {
      return b.jumlahJual - a.jumlahJual || b.totalNilai - a.totalNilai;
    }
    if (filter.sortBy === "nama") {
      return a.nama.localeCompare(b.nama, "id");
    }
    return b.totalTransaksi - a.totalTransaksi || b.totalNilai - a.totalNilai;
  });

  const topActive = [...barisPelanggan].sort(
    (a, b) => b.totalTransaksi - a.totalTransaksi || b.totalNilai - a.totalNilai
  )[0];

  const totalTransaksiKeseluruhan = barisPelanggan.reduce((s, r) => s + r.totalTransaksi, 0);
  const totalNilaiSewa = barisPelanggan.reduce((s, r) => s + r.nilaiSewa, 0);
  const totalNilaiJual = barisPelanggan.reduce((s, r) => s + r.nilaiJual, 0);

  return {
    jumlahPelanggan: barisPelanggan.length,
    totalTransaksiKeseluruhan,
    totalNilaiSewa,
    totalNilaiJual,
    totalNilaiKeseluruhan: totalNilaiSewa + totalNilaiJual,
    pelangganTeraktifNama: topActive ? topActive.nama : "—",
    pelangganTeraktifTransaksi: topActive ? topActive.totalTransaksi : 0,
    barisPelanggan,
  };
}

function escCsv(val: string | number): string {
  const s = String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildPelangganCsv(rows: BarisLaporanPelanggan[]): string {
  const header = [
    "Peringkat",
    "Kode Pelanggan",
    "Nama Pelanggan",
    "No. Telepon",
    "Transaksi Sewa",
    "Transaksi Jual",
    "Total Transaksi",
    "Nilai Sewa",
    "Nilai Jual",
    "Total Nilai",
  ];
  const lines = [
    header.map(escCsv).join(","),
    ...rows.map((r, idx) =>
      [
        idx + 1,
        r.kodePelanggan || "Walk-in",
        r.nama,
        r.telepon,
        r.jumlahSewa,
        r.jumlahJual,
        r.totalTransaksi,
        r.nilaiSewa,
        r.nilaiJual,
        r.totalNilai,
      ]
        .map(escCsv)
        .join(",")
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildPelangganExcelHtml(
  ringkasan: RingkasanLaporanPelanggan,
  periodeLabel: string,
  includeSummary: boolean
): string {
  const esc = (str: string) =>
    str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const summaryHtml = includeSummary
    ? `
      <table border="1">
        <tr><th colspan="2">Ringkasan Laporan Pelanggan (${esc(periodeLabel)})</th></tr>
        <tr><td>Pelanggan Bertransaksi</td><td>${ringkasan.jumlahPelanggan}</td></tr>
        <tr><td>Paling Sering Bertransaksi</td><td>${esc(ringkasan.pelangganTeraktifNama)} (${ringkasan.pelangganTeraktifTransaksi}x)</td></tr>
        <tr><td>Total Transaksi</td><td>${ringkasan.totalTransaksiKeseluruhan}</td></tr>
        <tr><td>Total Nilai Transaksi</td><td>${ringkasan.totalNilaiKeseluruhan}</td></tr>
      </table><br/>`
    : "";

  const rowsHtml = ringkasan.barisPelanggan
    .map(
      (r, idx) =>
        `<tr>
          <td>${idx + 1}</td>
          <td>${esc(r.kodePelanggan || "Walk-in")}</td>
          <td>${esc(r.nama)}</td>
          <td>${esc(r.telepon)}</td>
          <td>${r.jumlahSewa}</td>
          <td>${r.jumlahJual}</td>
          <td>${r.totalTransaksi}</td>
          <td>${r.totalNilai}</td>
        </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
  ${summaryHtml}
  <table border="1">
    <thead>
      <tr>
        <th>#</th>
        <th>Kode</th>
        <th>Pelanggan</th>
        <th>Telepon</th>
        <th>Sewa</th>
        <th>Jual</th>
        <th>Total Transaksi</th>
        <th>Total Nilai</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;
}
