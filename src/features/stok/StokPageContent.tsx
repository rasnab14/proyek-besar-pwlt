// components/stok/StokPageContent.tsx
"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addUnitsToVariasiAsync,
  adjustJualStockAsync,
  adjustSewaStockAsync,
  ensureBarangHydrated,
  getAllUnitsMap,
  getStoredBarang,
  getStoredKategori,
  getStoredMerek,
  getStoredPaket,
  getStoredStockHistory,
  hasBarangHydrated,
  saveOrUpdateBarang,
  updateUnitConditionAsync,
} from "@/features/barang/barangStore";
import { isNumericDbId } from "@/features/barang/barangSupabase";
import { BarangRecord, PaketRecord, VariasiBarang } from "@/features/barang/types";
import { ensureBookingHydrated, getStoredBookings } from "@/features/booking/bookingStore";
import type { BookingRecord } from "@/features/booking/types";
import {
  ensureSewaHydrated,
  getStoredTransaksiSewa,
} from "@/features/transaksi-sewa/sewaStore";
import type { TransaksiSewaRecord } from "@/features/transaksi-sewa/types";
import {
  ensureJualHydrated,
  getStoredTransaksiJual,
} from "@/features/transaksi-jual/jualStore";
import type { TransaksiJualRecord } from "@/features/transaksi-jual/types";
import { isSupabaseConfigured } from "@/lib/supabase/browser";
import { appendRiwayatAktivitas } from "@/features/riwayat/riwayatStore";
import { calculatePeriodBaseStock, PACKAGE_COMPONENTS_MAP } from "@/features/booking/create/stockService";
import { MOCK_PRODUCTS } from "@/features/booking/create/mockData";
import "@/features/barang/barang.css";

interface StokPageContentProps {
  role: "admin" | "owner";
}

type TabType = "sewa" | "jual";

interface CheckItemResult {
  variasi: string;
  dibutuhkan: number;
  tersedia: number;
  status: "Cukup" | "Kurang";
  selisih?: number;
}

interface UnitRow {
  dbId?: string;
  kodeUnit: string;
  produkNama: string;
  variasiNama: string;
  kodeBarang: string;
  varParam: string;
  kondisi: "Tersedia" | "Disewa" | "Dicuci" | "Persiapan" | "Rusak" | "Perawatan";
  alokasi: string;
  diperbarui: string;
}

export function StokPageContent({ role }: StokPageContentProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabType>("sewa");
  const [barangList, setBarangList] = useState<BarangRecord[]>([]);
  const [paketList, setPaketList] = useState<PaketRecord[]>([]);
  const [bookingList, setBookingList] = useState<BookingRecord[]>([]);
  const [sewaList, setSewaList] = useState<TransaksiSewaRecord[]>([]);
  const [jualList, setJualList] = useState<TransaksiJualRecord[]>([]);
  const [unitsMap, setUnitsMap] = useState<ReturnType<typeof getAllUnitsMap>>({});
  const [dbStockHistory, setDbStockHistory] = useState<ReturnType<typeof getStoredStockHistory>>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [stokFeedback, setStokFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const [adjustModalError, setAdjustModalError] = useState<string>("");
  const [isSavingAdjust, setIsSavingAdjust] = useState<boolean>(false);

  // Cek ketersediaan form state (nilai awal deterministik agar bebas hydration mismatch)
  const [tglMulai, setTglMulai] = useState("2026-11-05");
  const [tglSelesai, setTglSelesai] = useState("2026-11-08");
  const [selectedTarget, setSelectedTarget] = useState("pkg-brm4");
  const [checkResults, setCheckResults] = useState<CheckItemResult[]>([]);

  // Filters state untuk Ringkasan per Variasi
  const [searchVariasi, setSearchVariasi] = useState("");
  const [filterKategori, setFilterKategori] = useState("semua");
  const [filterMerek, setFilterMerek] = useState("semua");
  const [filterUkuran, setFilterUkuran] = useState("semua");
  const [filterKapasitas, setFilterKapasitas] = useState("semua");
  const [filterJenis, setFilterJenis] = useState("semua");
  const [filterKondisi, setFilterKondisi] = useState("semua");

  // Modal Penyesuaian Stok
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustTargetVar, setAdjustTargetVar] = useState<{ bId: string; vId: string; nama: string; stokNow: number } | null>(null);
  const [adjustType, setAdjustType] = useState<"tambah" | "kurang" | "penyesuaian">("tambah");
  const [adjustQty, setAdjustQty] = useState<number>(1);
  const [adjustReason, setAdjustReason] = useState("");

  // Barang Jual Filter & Search State (Sesuai Gambar Referensi)
  const [filterStatusJual, setFilterStatusJual] = useState<"semua" | "aman" | "menipis" | "habis">("semua");
  const [searchJual, setSearchJual] = useState<string>("");

  // Riwayat Penyesuaian Stok State (Default sesuai data referensi)
  const [stockAdjustmentHistory, setStockAdjustmentHistory] = useState<Array<{
    id: string;
    waktu: string;
    produkNama: string;
    keterangan: string;
    petugas: string;
    delta: number;
  }>>([
    {
      id: "adj-1",
      waktu: "19 Nov · 14.20",
      produkNama: "Gas Kaleng 230 g",
      keterangan: "Barang masuk dari supplier",
      petugas: "Admin Toko",
      delta: 40,
    },
    {
      id: "adj-2",
      waktu: "18 Nov · 09.05",
      produkNama: "Sarung Tangan Polar",
      keterangan: "Rusak / kadaluarsa",
      petugas: "Admin Toko",
      delta: -3,
    },
    {
      id: "adj-3",
      waktu: "15 Nov · 16.40",
      produkNama: "Korek Api Tahan Angin",
      keterangan: "Hasil stok opname",
      petugas: "Admin Toko",
      delta: -2,
    },
  ]);

  // Modal Ubah Kondisi Unit Cepat
  const [unitToChangeCondition, setUnitToChangeCondition] = useState<UnitRow | null>(null);
  const [newUnitCondition, setNewUnitCondition] = useState<"Tersedia" | "Disewa" | "Dicuci" | "Persiapan" | "Rusak" | "Perawatan">("Tersedia");
  const [unitConditionNotes, setUnitConditionNotes] = useState("");

  const basePath = role === "owner" ? "/owner/barang" : "/admin/barang";

  useEffect(() => {
    const syncAll = () => {
      const hydrated = hasBarangHydrated();
      setIsHydrated(hydrated);
      setBarangList(getStoredBarang());
      const pakets = getStoredPaket();
      setPaketList(pakets);
      setBookingList(getStoredBookings());
      setSewaList(getStoredTransaksiSewa());
      setJualList(getStoredTransaksiJual());
      setUnitsMap(getAllUnitsMap());
      setDbStockHistory(getStoredStockHistory());
      if (hydrated && pakets.length > 0) {
        setSelectedTarget((prev) =>
          prev === "pkg-brm4" ? `paket-${pakets[0].id}` : prev
        );
      }
    };

    syncAll();
    const timer = window.setTimeout(() => {
      if (isSupabaseConfigured()) {
        const fmt = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        });
        setTglMulai(fmt.format(new Date()));
        setTglSelesai(fmt.format(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)));
      }
    }, 0);
    void Promise.all([
      ensureBarangHydrated(),
      ensureBookingHydrated(),
      ensureSewaHydrated(),
      ensureJualHydrated(),
    ]).then(syncAll);

    const events = [
      "summit_barang_updated",
      "summit_paket_updated",
      "summit_bookings_updated",
      "summit_transaksi_updated",
      "summit_transaksijual_updated",
    ];
    events.forEach((ev) => window.addEventListener(ev, syncAll));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, syncAll));
    };
  }, []);

  // Filter Barang Sewa vs Barang Jual
  const sewaProducts = useMemo(() => barangList.filter((b) => b.jenis === "sewa"), [barangList]);
  const jualProducts = useMemo(() => barangList.filter((b) => b.jenis === "jual"), [barangList]);

  // Flattened variations for Barang Jual (mendukung multi-variasi)
  const jualVariationRows = useMemo(() => {
    return jualProducts.flatMap((b) => {
      const vars = b.variasi && b.variasi.length > 0 ? b.variasi : [];
      if (vars.length === 0) {
        return [
          {
            bId: b.id,
            kode: b.kode,
            vId: "var-0",
            nama: b.nama,
            sku: b.sku || b.kode,
            kategori: b.kategori,
            harga: 0,
            hargaDisplay: b.rentangHargaDisplay,
            stok: 0,
            min: b.stokMinimum || 10,
            satuan: "pcs",
          },
        ];
      }
      const multi = vars.length > 1;
      return vars.map((v, idx) => {
        const stok = Number(v.stok) || 0;
        const min = Number(v.batasStokMin ?? v.stokMinimum ?? b.stokMinimum ?? 10);
        const label = (v.namaVariasi || "").trim();
        const showVarSuffix =
          multi ||
          (label && label.toLowerCase() !== "standar" && label.toLowerCase() !== b.nama.toLowerCase());
        return {
          bId: b.id,
          kode: b.kode,
          vId: v.id || `var-${idx}`,
          nama: showVarSuffix ? `${b.nama} — ${label || `Variasi ${idx + 1}`}` : b.nama,
          sku: v.sku || v.kodeVariasi || b.sku || b.kode,
          kategori: b.kategori,
          harga: Number(v.harga) || 0,
          hargaDisplay:
            Number(v.harga) > 0
              ? `Rp ${(Number(v.harga) || 0).toLocaleString("id-ID")}`
              : b.rentangHargaDisplay,
          stok,
          min,
          satuan: v.satuan || "pcs",
        };
      });
    });
  }, [jualProducts]);

  // KPI Calculations & Counts untuk Barang Jual
  const jualStatusCounts = useMemo(() => {
    let aman = 0;
    let menipis = 0;
    let habis = 0;
    let totalStock = 0;

    jualVariationRows.forEach((row) => {
      totalStock += row.stok;
      if (row.stok === 0) habis++;
      else if (row.stok <= row.min) menipis++;
      else aman++;
    });

    return {
      semua: jualVariationRows.length,
      aman,
      menipis,
      habis,
      menipisAtauHabis: menipis + habis,
      totalStock,
    };
  }, [jualVariationRows]);

  // Total pcs terjual bulan ini dari jualStore
  const terjualBulanIni = useMemo(() => {
    const now = new Date();
    const ymNow = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
    }).format(now);

    let totalQty = 0;
    jualList.forEach((tx) => {
      if (tx.status === "dibatalkan") return;
      const d = new Date(tx.waktu);
      const isValidDate = !Number.isNaN(d.getTime());
      const txYm = isValidDate
        ? new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Jakarta",
          year: "numeric",
          month: "2-digit",
        }).format(d)
        : "";
      if (!isValidDate || txYm === ymNow) {
        (tx.items || []).forEach((it) => {
          totalQty += Math.max(0, Number(it.jumlah) || 0);
        });
      }
    });
    return totalQty;
  }, [jualList]);

  // Filtered List Barang Jual berdasarkan Search & Pill Filter
  const filteredJualList = useMemo(() => {
    return jualVariationRows.filter((row) => {
      if (filterStatusJual === "aman" && (row.stok <= row.min || row.stok === 0)) return false;
      if (filterStatusJual === "menipis" && (row.stok > row.min || row.stok === 0)) return false;
      if (filterStatusJual === "habis" && row.stok !== 0) return false;

      if (searchJual.trim()) {
        const q = searchJual.toLowerCase();
        const matchName = row.nama.toLowerCase().includes(q);
        const matchSku = (row.sku || "").toLowerCase().includes(q);
        const matchKat = row.kategori.toLowerCase().includes(q);
        return matchName || matchSku || matchKat;
      }

      return true;
    });
  }, [jualVariationRows, filterStatusJual, searchJual]);

  // KPI calculations for Barang Sewa (real DB unit_barang saat terhidrasi)
  const kpiSewa = useMemo(() => {
    if (isHydrated) {
      let totalUnit = 0;
      let tersedia = 0;
      let disewa = 0;
      let tidakSiap = 0;

      sewaProducts.forEach((b) => {
        (b.variasi || []).forEach((v) => {
          const list = unitsMap[v.id] ?? [];
          totalUnit += list.length;
          list.forEach((u) => {
            if (u.kondisi === "Tersedia") tersedia++;
            else if (u.kondisi === "Disewa") disewa++;
            else tidakSiap++;
          });
        });
      });

      return { totalUnit, tersedia, disewa, tidakSiap };
    }

    if (isSupabaseConfigured()) {
      return { totalUnit: 0, tersedia: 0, disewa: 0, tidakSiap: 0 };
    }

    let totalUnit = 0;
    sewaProducts.forEach((b) => {
      (b.variasi || []).forEach((v) => {
        totalUnit += Number(v.stok) || 0;
      });
    });
    if (totalUnit === 0) totalUnit = 202;
    const tersedia = Math.round(totalUnit * 0.703);
    const disewa = Math.round(totalUnit * 0.188);
    const tidakSiap = totalUnit - tersedia - disewa;

    return { totalUnit, tersedia, disewa, tidakSiap };
  }, [sewaProducts, isHydrated, unitsMap]);

  // Flattened variations for table "Ringkasan per variasi"
  const variationRows = useMemo(() => {
    // Initial mock data directly matching screenshot if needed, merged with store
    const baseList: Array<{
      bId: string;
      kode: string;
      produk: string;
      merek: string;
      spesifikasi: string;
      total: number;
      tersedia: number;
      disewa: number;
      tidakSiap: number;
      dibooking: number;
      vId: string;
      kategori: string;
      ukuran?: string;
      kapasitas?: string;
      jenisSpec?: string;
    }> = [
        {
          bId: "brg-1",
          kode: "JKT",
          produk: "Jaket Gunung",
          merek: "Rimba",
          spesifikasi: "Ukuran M",
          total: 8,
          tersedia: 6,
          disewa: 1,
          tidakSiap: 1,
          dibooking: 2,
          vId: "v-jkt-1",
          kategori: "Pakaian",
          ukuran: "M",
        },
        {
          bId: "brg-1",
          kode: "JKT",
          produk: "Jaket Gunung",
          merek: "Rimba",
          spesifikasi: "Ukuran L",
          total: 8,
          tersedia: 5,
          disewa: 2,
          tidakSiap: 1,
          dibooking: 1,
          vId: "v-jkt-2",
          kategori: "Pakaian",
          ukuran: "L",
        },
        {
          bId: "brg-2",
          kode: "TND",
          produk: "Tenda Dome",
          merek: "Rimba",
          spesifikasi: "Kapasitas 4P",
          total: 10,
          tersedia: 6,
          disewa: 3,
          tidakSiap: 1,
          dibooking: 3,
          vId: "v-tnd-2",
          kategori: "Tenda",
          kapasitas: "4P",
        },
        {
          bId: "brg-3",
          kode: "CRR",
          produk: "Carrier",
          merek: "Kelana",
          spesifikasi: "Kapasitas 60L",
          total: 12,
          tersedia: 8,
          disewa: 3,
          tidakSiap: 1,
          dibooking: 5,
          vId: "v-crr-2",
          kategori: "Tas & Carrier",
          kapasitas: "60L",
        },
        {
          bId: "brg-5",
          kode: "SBG",
          produk: "Sleeping Bag",
          merek: "Kelana",
          spesifikasi: "Jenis Mummy",
          total: 14,
          tersedia: 9,
          disewa: 3,
          tidakSiap: 2,
          dibooking: 2,
          vId: "v-sbg-1",
          kategori: "Peralatan Tidur",
          jenisSpec: "Mummy",
        },
        {
          bId: "brg-6",
          kode: "HDL",
          produk: "Headlamp",
          merek: "Rimba",
          spesifikasi: "Jenis Rechargeable",
          total: 10,
          tersedia: 7,
          disewa: 2,
          tidakSiap: 1,
          dibooking: 0,
          vId: "v-hdl-1",
          kategori: "Penerangan",
          jenisSpec: "Rechargeable",
        },
      ];

    // Hitung total unit dibooking dari booking "selesai" & transaksi "belum_diambil"
    const dibookingByVarId: Record<string, number> = {};
    const addVarAlloc = (varKey: string, qty: number) => {
      dibookingByVarId[varKey] = (dibookingByVarId[varKey] || 0) + qty;
    };
    const expandItemToVarAlloc = (
      item: { id: string; tipe: "satuan" | "paket"; jumlah: number },
    ) => {
      const qty = Math.max(1, Number(item.jumlah) || 1);
      if (item.tipe === "satuan") {
        const vId = String(item.id).replace(/^var-/, "");
        addVarAlloc(vId, qty);
      } else if (item.tipe === "paket") {
        const pId = String(item.id).replace(/^pkt-/, "");
        const pkt = paketList.find((p) => p.id === pId);
        (pkt?.items || []).forEach((comp) => {
          if (comp.variasiId) {
            addVarAlloc(String(comp.variasiId), qty * Math.max(1, Number(comp.jumlah) || 1));
          }
        });
      }
    };

    const linkedBookingKeys = new Set<string>();
    sewaList.forEach((tx) => {
      if (tx.statusOperasional === "batal") return;
      if (tx.bookingId) linkedBookingKeys.add(tx.bookingId.toLowerCase());
      if (tx.bookingKode) linkedBookingKeys.add(tx.bookingKode.toLowerCase());
      if (tx.statusPengambilan === "belum_diambil") {
        (tx.items || []).forEach((it) => expandItemToVarAlloc(it));
      }
    });
    bookingList.forEach((bk) => {
      if (bk.status !== "selesai") return;
      if (
        linkedBookingKeys.has(bk.id.toLowerCase()) ||
        linkedBookingKeys.has(bk.kode.toLowerCase())
      ) {
        return;
      }
      (bk.items || []).forEach((it) => expandItemToVarAlloc(it));
    });

    // Combine with current stored sewaProducts
    const customList = sewaProducts.flatMap((b) =>
      (b.variasi || []).map((v, idx) => {
        if (isHydrated) {
          const varUnits = unitsMap[v.id] ?? [];
          const total = varUnits.length;
          const tersedia = varUnits.filter((u) => u.kondisi === "Tersedia").length;
          const disewa = varUnits.filter((u) => u.kondisi === "Disewa").length;
          const tidakSiap = varUnits.filter(
            (u) => u.kondisi !== "Tersedia" && u.kondisi !== "Disewa"
          ).length;

          return {
            bId: b.id,
            kode: b.kode,
            produk: b.nama,
            merek: v.merek || "-",
            spesifikasi:
              v.jenisSpec || v.ukuran || v.kapasitas
                ? [v.jenisSpec, v.ukuran || v.kapasitas].filter(Boolean).join(" · ")
                : v.spesifikasi || "-",
            total,
            tersedia,
            disewa,
            tidakSiap,
            dibooking: dibookingByVarId[v.id] || 0,
            vId: v.id || `var-${idx}`,
            kategori: b.kategori,
            ukuran: v.ukuran,
            kapasitas: v.kapasitas,
            jenisSpec: v.jenisSpec,
          };
        }

        const total = Number(v.stok) || 8;
        const tersedia = Math.max(1, Math.round(total * 0.7));
        const disewa = Math.max(0, Math.round(total * 0.2));
        const tidakSiap = Math.max(0, total - tersedia - disewa);
        const dibooking = Math.round(total * 0.2);

        return {
          bId: b.id,
          kode: b.kode,
          produk: b.nama,
          merek: v.merek || "-",
          spesifikasi: v.ukuran ? `Ukuran ${v.ukuran}` : v.kapasitas ? `Kapasitas ${v.kapasitas}` : v.jenisSpec ? `Jenis ${v.jenisSpec}` : v.spesifikasi || "-",
          total,
          tersedia,
          disewa,
          tidakSiap,
          dibooking,
          vId: v.id || `var-${idx}`,
          kategori: b.kategori,
          ukuran: v.ukuran,
          kapasitas: v.kapasitas,
          jenisSpec: v.jenisSpec,
        };
      })
    );

    if (isHydrated || isSupabaseConfigured()) {
      return customList;
    }

    // Merge without exact duplicates (offline fallback)
    const combined = [...baseList];
    customList.forEach((c) => {
      if (!combined.some((item) => (item.kode === c.kode && item.vId === c.vId) || (item.produk === c.produk && item.merek === c.merek && item.spesifikasi === c.spesifikasi))) {
        combined.push(c);
      }
    });

    return combined;
  }, [sewaProducts, isHydrated, unitsMap, bookingList, paketList, sewaList]);

  // Dynamic dropdown filter options dari variasi & master kategori/merek
  const {
    kategoriFilterOptions,
    merekFilterOptions,
    ukuranFilterOptions,
    kapasitasFilterOptions,
    jenisFilterOptions,
  } = useMemo(() => {
    const katSet = new Set<string>(getStoredKategori().map((k) => k.nama).filter(Boolean));
    const merekSet = new Set<string>(getStoredMerek().map((m) => m.nama).filter(Boolean));
    const ukuranSet = new Set<string>();
    const kapasitasSet = new Set<string>();
    const jenisSet = new Set<string>();

    variationRows.forEach((r) => {
      if (r.kategori && r.kategori !== "-") katSet.add(r.kategori);
      if (r.merek && r.merek !== "-") merekSet.add(r.merek);
      if (r.ukuran && r.ukuran !== "-") ukuranSet.add(r.ukuran);
      if (r.kapasitas && r.kapasitas !== "-") kapasitasSet.add(r.kapasitas);
      if (r.jenisSpec && r.jenisSpec !== "-") jenisSet.add(r.jenisSpec);
    });

    const sortAlpha = (arr: Set<string>) => Array.from(arr).sort((a, b) => a.localeCompare(b));
    return {
      kategoriFilterOptions: sortAlpha(katSet),
      merekFilterOptions: sortAlpha(merekSet),
      ukuranFilterOptions: sortAlpha(ukuranSet),
      kapasitasFilterOptions: sortAlpha(kapasitasSet),
      jenisFilterOptions: sortAlpha(jenisSet),
    };
  }, [variationRows]);

  // Filtered rows for "Ringkasan per variasi"
  const filteredVariations = useMemo(() => {
    return variationRows.filter((r) => {
      const matchSearch = searchVariasi.trim()
        ? r.produk.toLowerCase().includes(searchVariasi.toLowerCase()) ||
        r.kode.toLowerCase().includes(searchVariasi.toLowerCase()) ||
        r.merek.toLowerCase().includes(searchVariasi.toLowerCase()) ||
        r.spesifikasi.toLowerCase().includes(searchVariasi.toLowerCase())
        : true;

      const matchKategori = filterKategori === "semua" ? true : r.kategori.toLowerCase() === filterKategori.toLowerCase();
      const matchMerek = filterMerek === "semua" ? true : r.merek.toLowerCase() === filterMerek.toLowerCase();
      const matchUkuran = filterUkuran === "semua" ? true : (r.ukuran || "").toLowerCase() === filterUkuran.toLowerCase();
      const matchKapasitas = filterKapasitas === "semua" ? true : (r.kapasitas || "").toLowerCase() === filterKapasitas.toLowerCase();
      const matchJenis = filterJenis === "semua" ? true : (r.jenisSpec || "").toLowerCase() === filterJenis.toLowerCase();
      const matchKondisi =
        filterKondisi === "semua"
          ? true
          : filterKondisi === "Tersedia"
            ? r.tersedia > 0
            : filterKondisi === "Disewa"
              ? r.disewa > 0
              : r.tidakSiap > 0;

      return matchSearch && matchKategori && matchMerek && matchUkuran && matchKapasitas && matchJenis && matchKondisi;
    });
  }, [variationRows, searchVariasi, filterKategori, filterMerek, filterUkuran, filterKapasitas, filterJenis, filterKondisi]);

  // Unit Individual List (peeking at the bottom of screenshot)
  const [individualUnits, setIndividualUnits] = useState<UnitRow[]>([
    {
      kodeUnit: "JKT012",
      produkNama: "Jaket Gunung",
      variasiNama: "Rimba · L",
      kodeBarang: "JKT",
      varParam: "v-jkt-2",
      kondisi: "Rusak",
      alokasi: "Pemeriksaan pasca sewa (resleting rusak)",
      diperbarui: "18 Nov, 14.20 · Admin Toko",
    },
    {
      kodeUnit: "TND004",
      produkNama: "Tenda Dome",
      variasiNama: "Rimba · 4P",
      kodeBarang: "TND",
      varParam: "v-tnd-2",
      kondisi: "Dicuci",
      alokasi: "Proses pencucian & pembersihan lumpur",
      diperbarui: "18 Nov, 11.00 · Admin Toko",
    },
    {
      kodeUnit: "CRR008",
      produkNama: "Carrier",
      variasiNama: "Kelana · 60L",
      kodeBarang: "CRR",
      varParam: "v-crr-2",
      kondisi: "Persiapan",
      alokasi: "Pengecekan kelengkapan raincover",
      diperbarui: "17 Nov, 09.30 · Admin Toko",
    },
    {
      kodeUnit: "SPT003",
      produkNama: "Sepatu Gunung",
      variasiNama: "Salomon · 42",
      kodeBarang: "SPT",
      varParam: "v-spt-1",
      kondisi: "Perawatan",
      alokasi: "Lem insole & sol luar lepas",
      diperbarui: "16 Nov, 16.45 · Admin Toko",
    },
    {
      kodeUnit: "JKT009",
      produkNama: "Jaket Gunung",
      variasiNama: "Rimba · L",
      kodeBarang: "JKT",
      varParam: "v-jkt-2",
      kondisi: "Disewa",
      alokasi: "TS-0431 · kembali 21 Nov",
      diperbarui: "18 Nov, 09.12 · Admin Toko",
    },
  ]);

  // Hitung ketersediaan real-time menggunakan data Supabase + stockService fallback
  const computeAvailability = React.useCallback(
    (mulai: string, selesai: string, targetId: string) => {
      const effectiveEnd = !selesai || (mulai && selesai < mulai) ? mulai : selesai;

      if (isHydrated) {
        // Hitung alokasi per variasi yang overlap dengan rentang [mulai, effectiveEnd]
        const periodLockedByVar: Record<string, number> = {};
        const overlaps = (startB: string, endB: string) =>
          !mulai || !effectiveEnd || (startB <= effectiveEnd && endB >= mulai);
        const addLocked = (vKey: string, qty: number) => {
          periodLockedByVar[vKey] = (periodLockedByVar[vKey] || 0) + qty;
        };
        const expandLocked = (it: { id: string; tipe: "satuan" | "paket"; jumlah: number }) => {
          const qty = Math.max(1, Number(it.jumlah) || 1);
          if (it.tipe === "satuan") {
            addLocked(String(it.id).replace(/^var-/, ""), qty);
          } else if (it.tipe === "paket") {
            const pId = String(it.id).replace(/^pkt-/, "");
            const pkt = paketList.find((p) => p.id === pId);
            (pkt?.items || []).forEach((comp) => {
              if (comp.variasiId) {
                addLocked(String(comp.variasiId), qty * Math.max(1, Number(comp.jumlah) || 1));
              }
            });
          }
        };

        const linkedKeys = new Set<string>();
        sewaList.forEach((tx) => {
          if (tx.statusOperasional === "batal" || tx.statusPengembalian === "seluruhnya") return;
          if (tx.bookingId) linkedKeys.add(tx.bookingId.toLowerCase());
          if (tx.bookingKode) linkedKeys.add(tx.bookingKode.toLowerCase());
          if (overlaps(tx.tglMulai || "", tx.tglSelesai || tx.tglMulai || "")) {
            (tx.items || []).forEach((it) => expandLocked(it));
          }
        });
        bookingList.forEach((bk) => {
          if (bk.status !== "selesai") return;
          if (linkedKeys.has(bk.id.toLowerCase()) || linkedKeys.has(bk.kode.toLowerCase())) return;
          const bStart = bk.tanggalMulaiSewa || bk.tanggalPengambilan || "";
          const bEnd = bk.tanggalSelesaiSewa || bk.tanggalPengembalian || bStart;
          if (overlaps(bStart, bEnd)) {
            (bk.items || []).forEach((it) => expandLocked(it));
          }
        });

        const getAvailableCountForVar = (varId: string) => {
          const varUnits = unitsMap[varId] ?? [];
          const usableUnits = varUnits.filter(
            (u) => u.kondisi !== "Rusak" && u.kondisi !== "Perawatan"
          ).length;
          return Math.max(0, usableUnits - (periodLockedByVar[varId] || 0));
        };

        if (targetId.startsWith("paket-")) {
          const pId = targetId.replace("paket-", "");
          const pkt = paketList.find((p) => p.id === pId);
          if (pkt && pkt.items && pkt.items.length > 0) {
            const rows: CheckItemResult[] = pkt.items.map((it) => {
              const tersedia = it.variasiId ? getAvailableCountForVar(String(it.variasiId)) : 0;
              const kurang = Math.max(0, it.jumlah - tersedia);
              return {
                variasi: it.namaBarang,
                dibutuhkan: it.jumlah,
                tersedia,
                status: kurang === 0 ? "Cukup" : "Kurang",
                selisih: kurang > 0 ? kurang : undefined,
              };
            });
            setCheckResults(rows);
            return;
          }
        }

        if (targetId.startsWith("var-")) {
          const vId = targetId.replace("var-", "");
          const matchedProd = sewaProducts.find((b) =>
            (b.variasi || []).some((v) => v.id === vId)
          );
          const matchedVar = matchedProd?.variasi?.find((v) => v.id === vId);
          if (matchedProd && matchedVar) {
            const tersedia = getAvailableCountForVar(vId);
            const dibutuhkan = 1;
            const kurang = Math.max(0, dibutuhkan - tersedia);
            setCheckResults([
              {
                variasi: `${matchedProd.nama} — ${matchedVar.namaVariasi}`,
                dibutuhkan,
                tersedia,
                status: kurang === 0 ? "Cukup" : "Kurang",
                selisih: kurang > 0 ? kurang : undefined,
              },
            ]);
            return;
          }
        }
      }

      const periodCatalog = calculatePeriodBaseStock(MOCK_PRODUCTS, mulai, effectiveEnd);
      const pkgComps = PACKAGE_COMPONENTS_MAP[targetId];

      if (pkgComps && pkgComps.length > 0) {
        const rows: CheckItemResult[] = pkgComps.map((req) => {
          const comp = periodCatalog.find((p) => p.id === req.productId);
          const tersedia = comp ? comp.unitTersedia : 0;
          const kurang = Math.max(0, req.qty - tersedia);
          return {
            variasi: comp ? `${comp.nama} (${comp.kode})` : req.productId,
            dibutuhkan: req.qty,
            tersedia,
            status: kurang === 0 ? "Cukup" : "Kurang",
            selisih: kurang > 0 ? kurang : undefined,
          };
        });
        setCheckResults(rows);
        return;
      }

      const targetProd = periodCatalog.find((p) => p.id === targetId) || periodCatalog[0];
      if (!targetProd) {
        setCheckResults([]);
        return;
      }
      const dibutuhkan = 1;
      const tersedia = targetProd.unitTersedia;
      const kurang = Math.max(0, dibutuhkan - tersedia);
      setCheckResults([
        {
          variasi: `${targetProd.nama} (${targetProd.kode})`,
          dibutuhkan,
          tersedia,
          status: kurang === 0 ? "Cukup" : "Kurang",
          selisih: kurang > 0 ? kurang : undefined,
        },
      ]);
    },
    [isHydrated, paketList, sewaProducts, unitsMap, bookingList, sewaList]
  );

  useEffect(() => {
    computeAvailability(tglMulai, tglSelesai, selectedTarget);
    const onStoreChange = () => computeAvailability(tglMulai, tglSelesai, selectedTarget);
    window.addEventListener("summit_bookings_updated", onStoreChange);
    window.addEventListener("summit_transaksi_updated", onStoreChange);
    return () => {
      window.removeEventListener("summit_bookings_updated", onStoreChange);
      window.removeEventListener("summit_transaksi_updated", onStoreChange);
    };
  }, [tglMulai, tglSelesai, selectedTarget, computeAvailability]);

  // Sync daftar unit individual dari Supabase bila sudah terhidrasi
  const displayedIndividualUnits = useMemo<UnitRow[]>(() => {
    if (!isHydrated) return individualUnits;
    const rows: UnitRow[] = [];
    sewaProducts.forEach((b) => {
      (b.variasi || []).forEach((v) => {
        const list = unitsMap[v.id] ?? [];
        list.forEach((u) => {
          if (u.kondisi !== "Tersedia") {
            const linkedActiveTx =
              u.kondisi === "Disewa"
                ? sewaList.find(
                  (tx) =>
                    tx.statusPengambilan === "sudah_diambil" &&
                    tx.statusPengembalian !== "seluruhnya" &&
                    tx.assignedUnits?.some((au) => au.unitId === u.id)
                )
                : undefined;
            rows.push({
              dbId: u.id,
              kodeUnit: u.kodeUnit,
              produkNama: b.nama,
              variasiNama: v.namaVariasi,
              kodeBarang: b.kode,
              varParam: v.id,
              kondisi: u.kondisi,
              alokasi: linkedActiveTx
                ? `${linkedActiveTx.kode} (${linkedActiveTx.pelanggan.nama}) · kembali ${linkedActiveTx.tglSelesai}`
                : u.catatan || (u.kondisi === "Disewa" ? "Sedang disewa" : "Dalam penanganan"),
              diperbarui: new Date(u.dibuatPada).toLocaleString("id-ID", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }),
            });
          }
        });
      });
    });
    return rows;
  }, [isHydrated, individualUnits, sewaProducts, unitsMap, sewaList]);

  const displayedStockHistory = useMemo(() => {
    if (!isHydrated) return stockAdjustmentHistory;
    return dbStockHistory.map((h) => ({
      id: h.id,
      waktu: h.waktu,
      produkNama: `${h.produkNama} — ${h.variasiNama}`,
      keterangan: h.keterangan,
      petugas: h.petugas,
      delta: h.delta,
    }));
  }, [isHydrated, stockAdjustmentHistory, dbStockHistory]);

  // Handler Periksa Ketersediaan
  const handleCheckAvailability = () => {
    computeAvailability(tglMulai, tglSelesai, selectedTarget);
  };

  // Handler Tandai Siap Cepat
  const handleMarkAsReady = async (unitCode: string) => {
    if (isHydrated) {
      const target = displayedIndividualUnits.find((u) => u.kodeUnit === unitCode);
      if (target?.dbId && isNumericDbId(target.dbId)) {
        const res = await updateUnitConditionAsync(
          target.dbId,
          target.kondisi,
          "Tersedia",
          "Ditandai siap disewa melalui halaman Stok."
        );
        if (!res.ok) {
          setStokFeedback({
            text: res.error || `Gagal memperbarui status unit ${unitCode}.`,
            isError: true,
          });
        } else {
          setStokFeedback({ text: `Unit ${unitCode} ditandai siap disewa.` });
        }
        return;
      }
    }

    setIndividualUnits((prev) =>
      prev.map((u) => {
        if (u.kodeUnit === unitCode) {
          return {
            ...u,
            kondisi: "Tersedia",
            alokasi: "Siap disewa langsung",
            diperbarui: `Hari ini, ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} · ${role === "owner" ? "Owner Toko" : "Admin Toko"}`,
          };
        }
        return u;
      })
    );
  };

  // Handler Simpan Ubah Kondisi Unit Cepat
  const handleSaveUnitCondition = async () => {
    if (!unitToChangeCondition) return;

    if (isHydrated && unitToChangeCondition.dbId && isNumericDbId(unitToChangeCondition.dbId)) {
      const res = await updateUnitConditionAsync(
        unitToChangeCondition.dbId,
        unitToChangeCondition.kondisi,
        newUnitCondition,
        unitConditionNotes
      );
      if (!res.ok) {
        setStokFeedback({
          text: res.error || `Gagal mengubah kondisi unit ${unitToChangeCondition.kodeUnit}.`,
          isError: true,
        });
        return;
      }
      setStokFeedback({
        text: `Kondisi unit ${unitToChangeCondition.kodeUnit} berhasil diubah menjadi ${newUnitCondition}.`,
      });
      setUnitToChangeCondition(null);
      setUnitConditionNotes("");
      return;
    }

    setIndividualUnits((prev) =>
      prev.map((u) => {
        if (u.kodeUnit === unitToChangeCondition.kodeUnit) {
          return {
            ...u,
            kondisi: newUnitCondition,
            alokasi: unitConditionNotes || (newUnitCondition === "Tersedia" ? "Siap disewa langsung" : "Dalam penanganan"),
            diperbarui: `Hari ini, ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} · ${role === "owner" ? "Owner Toko" : "Admin Toko"}`,
          };
        }
        return u;
      })
    );

    setUnitToChangeCondition(null);
    setUnitConditionNotes("");
  };

  // Handler Simpan Penyesuaian Stok
  const handleSaveStockAdjustment = async () => {
    if (!adjustTargetVar || adjustQty < 0 || isSavingAdjust) return;
    setAdjustModalError("");

    const all = getStoredBarang();
    const bIdx = all.findIndex((b) => b.id === adjustTargetVar.bId || b.kode === adjustTargetVar.bId);
    let delta = 0;

    if (bIdx >= 0) {
      const targetB = { ...all[bIdx] };
      const varList = targetB.variasi ? [...targetB.variasi] : [];
      let vIdx = varList.findIndex((v) => v.id === adjustTargetVar.vId);
      if (vIdx === -1 && varList.length > 0) vIdx = 0;

      if (vIdx >= 0) {
        const curV = { ...varList[vIdx] };
        const oldStock =
          targetB.jenis === "sewa" && isHydrated
            ? (unitsMap[curV.id] ?? []).filter((u) => u.kondisi === "Tersedia").length
            : Number(curV.stok) || 0;
        let newStock = oldStock;

        if (adjustType === "tambah") {
          newStock += adjustQty;
          delta = adjustQty;
        } else if (adjustType === "kurang") {
          newStock = Math.max(0, newStock - adjustQty);
          delta = -(oldStock - newStock);
        } else {
          newStock = adjustQty;
          delta = newStock - oldStock;
        }

        const adjDesc =
          adjustReason ||
          (adjustType === "tambah"
            ? "Barang masuk / pembelian"
            : adjustType === "kurang"
              ? "Penyesuaian pengurangan"
              : "Hasil koreksi opname");

        if (isHydrated && isNumericDbId(curV.id)) {
          setIsSavingAdjust(true);
          try {
            if (targetB.jenis === "jual") {
              const res = await adjustJualStockAsync(
                curV.id,
                oldStock,
                newStock,
                adjustType,
                adjDesc
              );
              if (!res.ok) {
                setAdjustModalError(res.error || "Gagal menyimpan penyesuaian stok jual.");
                return;
              }
            } else {
              const res =
                adjustType === "tambah" && adjustQty > 0
                  ? await addUnitsToVariasiAsync(curV.id, adjustQty, "Tersedia", adjDesc)
                  : await adjustSewaStockAsync(curV.id, delta, adjustType, adjDesc);
              if (!res.ok) {
                setAdjustModalError(res.error || "Gagal menyimpan penyesuaian stok sewa.");
                return;
              }
            }
          } finally {
            setIsSavingAdjust(false);
          }
          setStokFeedback({
            text: `Penyesuaian stok ${adjustTargetVar.nama} berhasil disimpan.`,
          });
          setIsAdjustModalOpen(false);
          setAdjustTargetVar(null);
          setAdjustQty(1);
          setAdjustReason("");
          return;
        }

        curV.stok = newStock;
        varList[vIdx] = curV;
        targetB.variasi = varList;

        const totalStok = varList.reduce((acc, v) => acc + (Number(v.stok) || 0), 0);
        targetB.totalStokDisplay = `${totalStok} ${targetB.jenis === "sewa" ? "unit" : "pcs"}`;

        saveOrUpdateBarang(targetB);
        setBarangList(getStoredBarang());

        appendRiwayatAktivitas({
          penggunaNama: role === "owner" ? "Pemilik Toko" : "Admin Toko",
          penggunaPeran: role,
          jenis: "ubah",
          entitas: "unit_barang",
          entitasLabel: "Stok Barang",
          dataTerkaitKode: adjustTargetVar.nama,
          keterangan: `${delta >= 0 ? `Penambahan stok +${delta}` : `Pengurangan stok ${delta}`} (${adjDesc})`,
          perubahan: [
            { field: "Stok", sebelum: String(oldStock), sesudah: String(newStock) },
          ],
        });

        // Append to history log
        const now = new Date();
        const dateStr = `Hari ini · ${now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`;
        setStockAdjustmentHistory((prev) => [
          {
            id: `adj-${Date.now()}`,
            waktu: dateStr,
            produkNama: adjustTargetVar.nama,
            keterangan: adjustReason || (adjustType === "tambah" ? "Barang masuk / pembelian" : adjustType === "kurang" ? "Penyesuaian pengurangan" : "Hasil koreksi opname"),
            petugas: role === "owner" ? "Owner Toko" : "Admin Toko",
            delta,
          },
          ...prev,
        ]);
      }
    }

    setIsAdjustModalOpen(false);
    setAdjustTargetVar(null);
    setAdjustQty(1);
    setAdjustReason("");
  };

  return (
    <div className="main">
      <div className="brg-form-container" style={{ gap: "22px" }}>
        {stokFeedback && (
          <div
            role="status"
            style={{
              padding: "10px 14px",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: 500,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              background: stokFeedback.isError ? "#FEF2F2" : "#ECFDF5",
              color: stokFeedback.isError ? "#991B1B" : "#065F46",
              border: `1px solid ${stokFeedback.isError ? "#FECACA" : "#A7F3D0"}`,
            }}
          >
            <span>{stokFeedback.text}</span>
            <button
              type="button"
              onClick={() => setStokFeedback(null)}
              style={{ background: "transparent", border: "none", cursor: "pointer", fontWeight: 700, color: "inherit" }}
            >
              ✕
            </button>
          </div>
        )}
        {/* Header Breadcrumbs, Title & Top Action Buttons */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
          <div>
            <span className="brg-badge">
              {activeTab === "jual" ? "STOK DAN KETERSEDIAAN / BARANG JUAL" : "STOK DAN KETERSEDIAAN"}
            </span>
            <h1 className="brg-title" style={{ marginTop: "6px", marginBottom: "4px" }}>
              Stok dan Ketersediaan
            </h1>
            <p className="brg-subtitle" style={{ margin: 0 }}>
              {activeTab === "jual"
                ? "Barang jual dikelola berdasarkan jumlah: stok, batas minimum, dan riwayat penyesuaian."
                : "Dikelola per produk, variasi, dan unit. Kondisi fisik dibedakan dari alokasi booking."}
            </p>
          </div>

          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            {activeTab === "sewa" ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (variationRows.length > 0) {
                      const first = variationRows[0];
                      setAdjustModalError("");
                      setAdjustTargetVar({ bId: first.bId, vId: first.vId, nama: `${first.produk} - ${first.merek} · ${first.spesifikasi}`, stokNow: first.tersedia });
                      setIsAdjustModalOpen(true);
                    }
                  }}
                  className="tx-btn-secondary"
                  style={{ padding: "8px 18px", fontSize: "13px", cursor: "pointer" }}
                >
                  Penyesuaian stok
                </button>
                <Link
                  href={`${basePath}/form`}
                  className="tx-btn-primary"
                  style={{
                    textDecoration: "none",
                    padding: "8px 20px",
                    fontSize: "13px",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  + Tambah stok
                </Link>
              </>
            ) : (
              <Link
                href={`${basePath}/form?jenis=jual`}
                className="tx-btn-primary"
                style={{
                  textDecoration: "none",
                  padding: "8px 20px",
                  fontSize: "13px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "#0F172A",
                  color: "#FFFFFF",
                  borderRadius: "8px",
                }}
              >
                + Tambah barang jual
              </Link>
            )}
          </div>
        </div>

        {/* Toggle Pills: Barang Sewa / Barang Jual */}
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button
            type="button"
            onClick={() => setActiveTab("sewa")}
            style={{
              padding: "7px 20px",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: 700,
              cursor: "pointer",
              border: activeTab === "sewa" ? "1.5px solid #0284C7" : "1.5px solid #CBD5E1",
              background: activeTab === "sewa" ? "#0284C7" : "#FFFFFF",
              color: activeTab === "sewa" ? "#FFFFFF" : "#475569",
              transition: "all 0.15s ease",
            }}
          >
            Barang Sewa
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("jual")}
            style={{
              padding: "7px 20px",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: 700,
              cursor: "pointer",
              border: activeTab === "jual" ? "1.5px solid #0284C7" : "1.5px solid #CBD5E1",
              background: activeTab === "jual" ? "#0284C7" : "#FFFFFF",
              color: activeTab === "jual" ? "#FFFFFF" : "#475569",
              transition: "all 0.15s ease",
            }}
          >
            Barang Jual
          </button>
        </div>

        {activeTab === "sewa" ? (
          <>
            {/* 4 KPI Cards (Matching Screenshot) */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
              {/* Card 1: Total unit sewa */}
              <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "12px", color: "#64748B", fontWeight: 600 }}>Total unit sewa</span>
                  <div style={{ fontSize: "28px", fontWeight: 800, color: "#0F172A", marginTop: "4px" }}>
                    {kpiSewa.totalUnit}
                  </div>
                </div>
                <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#EFF6FF", color: "#0284C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                    <polyline points="17 6 23 6 23 12" />
                  </svg>
                </div>
              </div>

              {/* Card 2: Tersedia */}
              <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "12px", color: "#166534", fontWeight: 600 }}>Tersedia</span>
                  <div style={{ fontSize: "28px", fontWeight: 800, color: "#166534", marginTop: "4px" }}>
                    {kpiSewa.tersedia}
                  </div>
                </div>
                <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#F0FDF4", color: "#166534", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                    <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                    <line x1="12" y1="22.08" x2="12" y2="12" />
                  </svg>
                </div>
              </div>

              {/* Card 3: Disewa */}
              <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "12px", color: "#B45309", fontWeight: 600 }}>Disewa</span>
                  <div style={{ fontSize: "28px", fontWeight: 800, color: "#B45309", marginTop: "4px" }}>
                    {kpiSewa.disewa}
                  </div>
                </div>
                <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#FFFBEB", color: "#B45309", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </div>
              </div>

              {/* Card 4: Tidak siap */}
              <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "12px", color: "#0284C7", fontWeight: 600 }}>Tidak siap (cuci, persiapan, rusak, perawatan)</span>
                  <div style={{ fontSize: "28px", fontWeight: 800, color: "#0F172A", marginTop: "4px" }}>
                    {kpiSewa.tidakSiap}
                  </div>
                </div>
                <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#EFF6FF", color: "#0284C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <line x1="18" y1="20" x2="18" y2="10" />
                    <line x1="12" y1="20" x2="12" y2="4" />
                    <line x1="6" y1="20" x2="6" y2="14" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Section 1: Cek Ketersediaan Berdasarkan Tanggal dan Variasi (Matching Screenshot) */}
            <div className="brg-card" style={{ width: "100%", padding: "26px 30px" }}>
              <div style={{ marginBottom: "18px" }}>
                <h3 style={{ fontSize: "14px", fontWeight: 700, color: "#0F172A", margin: "0 0 14px" }}>
                  Cek ketersediaan berdasarkan tanggal dan variasi
                </h3>

                <div className="brg-stok-check-grid">
                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", color: "#64748B", fontWeight: 600, marginBottom: "5px" }}>
                      Mulai sewa
                    </label>
                    <input
                      type="date"
                      value={tglMulai}
                      onChange={(e) => setTglMulai(e.target.value)}
                      className="tx-input"
                      style={{ width: "100%", height: "40px", fontSize: "13px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 10px" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", color: "#64748B", fontWeight: 600, marginBottom: "5px" }}>
                      Selesai sewa
                    </label>
                    <input
                      type="date"
                      value={tglSelesai}
                      onChange={(e) => setTglSelesai(e.target.value)}
                      className="tx-input"
                      style={{ width: "100%", height: "40px", fontSize: "13px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 10px" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "11.5px", color: "#64748B", fontWeight: 600, marginBottom: "5px" }}>
                      Produk / variasi / paket
                    </label>
                    <select
                      value={selectedTarget}
                      onChange={(e) => setSelectedTarget(e.target.value)}
                      className="tx-select"
                      style={{ width: "100%", height: "40px", fontSize: "13px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 10px" }}
                    >
                      {isHydrated ? (
                        <>
                          <optgroup label="Paket Penyewaan">
                            {paketList.map((pkt) => (
                              <option key={`paket-${pkt.id}`} value={`paket-${pkt.id}`}>
                                {pkt.nama} ({pkt.kode})
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Variasi Barang Sewa">
                            {sewaProducts.flatMap((b) =>
                              (b.variasi || []).map((v) => (
                                <option key={`var-${v.id}`} value={`var-${v.id}`}>
                                  {b.nama} — {v.namaVariasi} ({v.kodeVariasi || b.kode})
                                </option>
                              ))
                            )}
                          </optgroup>
                        </>
                      ) : (
                        <>
                          <optgroup label="Paket Penyewaan">
                            {MOCK_PRODUCTS.filter((p) => p.tipe === "paket").map((pkt) => (
                              <option key={pkt.id} value={pkt.id}>
                                {pkt.nama} ({pkt.kode})
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Barang / Variasi Satuan">
                            {MOCK_PRODUCTS.filter((p) => p.tipe === "satuan").map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.nama} ({item.kode})
                              </option>
                            ))}
                          </optgroup>
                        </>
                      )}
                    </select>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={handleCheckAvailability}
                      className="tx-btn-primary"
                      style={{
                        width: "100%",
                        height: "40px",
                        fontSize: "13px",
                        fontWeight: 700,
                        cursor: "pointer",
                        background: "#0F172A",
                        color: "#FFFFFF",
                        border: "none",
                        borderRadius: "8px",
                      }}
                    >
                      Periksa
                    </button>
                  </div>
                </div>
              </div>

              {/* Tabel Hasil Cek Ketersediaan (Matching Screenshot) */}
              <div style={{ overflowX: "auto", border: "1.5px solid #E2E8F0", borderRadius: "10px", marginTop: "16px" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", color: "#64748B", fontSize: "11px", fontWeight: 700, letterSpacing: "0.03em" }}>
                      <th style={{ padding: "12px 16px", textAlign: "left" }}>VARIASI PENYUSUN PAKET</th>
                      <th style={{ padding: "12px 16px", textAlign: "center", width: "160px" }}>DIBUTUHKAN</th>
                      <th style={{ padding: "12px 16px", textAlign: "center", width: "160px" }}>TERSEDIA</th>
                      <th style={{ padding: "12px 16px", textAlign: "center", width: "160px" }}>HASIL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checkResults.map((res, idx) => (
                      <tr
                        key={idx}
                        style={{
                          borderBottom: idx < checkResults.length - 1 ? "1px solid #F1F5F9" : "none",
                          background: res.status === "Kurang" ? "#FEF2F2" : "transparent",
                        }}
                      >
                        <td style={{ padding: "12px 16px", fontWeight: 600, color: "#0F172A" }}>
                          {res.variasi}
                        </td>
                        <td style={{ padding: "12px 16px", textAlign: "center", fontWeight: 600 }}>
                          {res.dibutuhkan}
                        </td>
                        <td style={{ padding: "12px 16px", textAlign: "center", fontWeight: 700, color: res.status === "Kurang" ? "#DC2626" : "#166534" }}>
                          {res.tersedia}
                        </td>
                        <td style={{ padding: "12px 16px", textAlign: "center" }}>
                          {res.status === "Cukup" ? (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "3px 12px",
                                borderRadius: "20px",
                                fontSize: "11.5px",
                                fontWeight: 700,
                                background: "#F0FDF4",
                                color: "#166534",
                                border: "1px solid #BBF7D0",
                              }}
                            >
                              <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#22C55E" }} />
                              Cukup
                            </span>
                          ) : (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "3px 12px",
                                borderRadius: "20px",
                                fontSize: "11.5px",
                                fontWeight: 700,
                                background: "#FEF2F2",
                                color: "#DC2626",
                                border: "1px solid #FECACA",
                              }}
                            >
                              <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#EF4444" }} />
                              Kurang {res.selisih || 1}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Section 2: Ringkasan per Variasi (Matching Screenshot) */}
            <div className="brg-card" style={{ width: "100%", padding: "26px 30px" }}>
              <div style={{ marginBottom: "16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ width: "6px", height: "6px", background: "#0284C7", borderRadius: "50%" }} />
                  <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#0F172A", margin: 0 }}>
                    Ringkasan per variasi
                  </h3>
                </div>
                <p style={{ margin: "4px 0 0 14px", fontSize: "12.5px", color: "#64748B" }}>
                  Pilih Detail Unit untuk melihat seluruh unit sebuah variasi dan mengubah kondisinya satu per satu.
                </p>
              </div>

              {/* Filter Bar Lengkap (Search + 6 Dropdown Sesuai Screenshot) */}
              <div className="brg-stok-filter-grid">
                <input
                  type="text"
                  placeholder="Cari nama produk atau kode unit..."
                  value={searchVariasi}
                  onChange={(e) => setSearchVariasi(e.target.value)}
                  className="tx-input"
                  style={{ height: "38px", fontSize: "12.5px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px" }}
                />

                <select
                  value={filterKategori}
                  onChange={(e) => setFilterKategori(e.target.value)}
                  className="tx-select"
                  style={{ height: "38px", fontSize: "12.5px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 10px" }}
                >
                  <option value="semua">Semua kategori</option>
                  {kategoriFilterOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>

                <select
                  value={filterMerek}
                  onChange={(e) => setFilterMerek(e.target.value)}
                  className="tx-select"
                  style={{ height: "38px", fontSize: "12.5px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 10px" }}
                >
                  <option value="semua">Semua merek</option>
                  {merekFilterOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>

                <select
                  value={filterUkuran}
                  onChange={(e) => setFilterUkuran(e.target.value)}
                  className="tx-select"
                  style={{ height: "38px", fontSize: "12.5px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 10px" }}
                >
                  <option value="semua">Semua ukuran</option>
                  {ukuranFilterOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      Ukuran {opt}
                    </option>
                  ))}
                </select>

                <select
                  value={filterKapasitas}
                  onChange={(e) => setFilterKapasitas(e.target.value)}
                  className="tx-select"
                  style={{ height: "38px", fontSize: "12.5px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 10px" }}
                >
                  <option value="semua">Semua kapasitas</option>
                  {kapasitasFilterOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>

                <select
                  value={filterJenis}
                  onChange={(e) => setFilterJenis(e.target.value)}
                  className="tx-select"
                  style={{ height: "38px", fontSize: "12.5px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 10px" }}
                >
                  <option value="semua">Semua jenis</option>
                  {jenisFilterOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>

                <select
                  value={filterKondisi}
                  onChange={(e) => setFilterKondisi(e.target.value)}
                  className="tx-select"
                  style={{ height: "38px", fontSize: "12.5px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 10px" }}
                >
                  <option value="semua">Semua kondisi</option>
                  <option value="Tersedia">Tersedia</option>
                  <option value="Disewa">Disewa</option>
                  <option value="Tidak Siap">Tidak Siap</option>
                </select>
              </div>

              {/* Tabel Ringkasan per Variasi (Matching Screenshot) */}
              <div style={{ overflowX: "auto", border: "1.5px solid #E2E8F0", borderRadius: "10px" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", color: "#64748B", fontSize: "11px", fontWeight: 700, letterSpacing: "0.03em" }}>
                      <th style={{ padding: "12px 14px", textAlign: "left" }}>PRODUK</th>
                      <th style={{ padding: "12px 14px", textAlign: "left" }}>MEREK</th>
                      <th style={{ padding: "12px 14px", textAlign: "left" }}>SPESIFIKASI VARIASI</th>
                      <th style={{ padding: "12px 14px", textAlign: "center" }}>TOTAL</th>
                      <th style={{ padding: "12px 14px", textAlign: "center" }}>TERSEDIA</th>
                      <th style={{ padding: "12px 14px", textAlign: "center" }}>DISEWA</th>
                      <th style={{ padding: "12px 14px", textAlign: "center" }}>TIDAK SIAP</th>
                      <th style={{ padding: "12px 14px", textAlign: "center" }}>DIBOOKING</th>
                      <th style={{ padding: "12px 14px", textAlign: "right" }}>AKSI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVariations.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ padding: "30px", textAlign: "center", color: "#64748B" }}>
                          Tidak ada variasi produk yang cocok dengan filter.
                        </td>
                      </tr>
                    ) : (
                      filteredVariations.map((v, idx) => (
                        <tr
                          key={`${v.bId}-${v.vId}-${idx}`}
                          style={{
                            borderBottom: idx < filteredVariations.length - 1 ? "1px solid #F1F5F9" : "none",
                            transition: "background 0.15s ease",
                          }}
                        >
                          <td style={{ padding: "12px 14px", fontWeight: 700, color: "#0F172A" }}>
                            {v.produk}
                          </td>
                          <td style={{ padding: "12px 14px", color: "#334155", fontWeight: 600 }}>
                            {v.merek}
                          </td>
                          <td style={{ padding: "12px 14px", color: "#64748B" }}>
                            {v.spesifikasi}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "center", fontWeight: 700 }}>
                            {v.total}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "center", fontWeight: 700, color: "#166534" }}>
                            {v.tersedia}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "center", fontWeight: 600, color: "#0284C7" }}>
                            {v.disewa}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "center", fontWeight: 600, color: "#DC2626" }}>
                            {v.tidakSiap}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "center", fontWeight: 600, color: "#B45309" }}>
                            {v.dibooking}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right" }}>
                            <Link
                              href={`${basePath}/${v.kode}/unit/${encodeURIComponent(v.vId)}`}
                              className="brg-btn-action"
                              style={{
                                textDecoration: "none",
                                background: "#FFFFFF",
                                border: "1.5px solid #CBD5E1",
                                padding: "5px 12px",
                                borderRadius: "6px",
                                fontSize: "12px",
                                fontWeight: 600,
                                color: "#0F172A",
                                display: "inline-block",
                              }}
                            >
                              Detail Unit
                            </Link>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Section 3: Unit Individual (Peeking at the bottom of screenshot) */}
            <div className="brg-card" style={{ width: "100%", padding: "26px 30px" }}>
              <div style={{ marginBottom: "16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ width: "6px", height: "6px", background: "#0284C7", borderRadius: "50%" }} />
                  <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#0F172A", margin: 0 }}>
                    Unit individual yang memerlukan perhatian operasional
                  </h3>
                </div>
                <p style={{ margin: "4px 0 0 14px", fontSize: "12.5px", color: "#64748B" }}>
                  Daftar unit fisik dalam status dicuci, persiapan, rusak, atau perawatan. Klik "Tandai siap" untuk memulihkan ke kondisi Tersedia.
                </p>
              </div>

              <div style={{ overflowX: "auto", border: "1.5px solid #E2E8F0", borderRadius: "10px" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", color: "#64748B", fontSize: "11px", fontWeight: 700 }}>
                      <th style={{ padding: "12px 14px", textAlign: "left" }}>KODE UNIT</th>
                      <th style={{ padding: "12px 14px", textAlign: "left" }}>PRODUK &amp; VARIASI</th>
                      <th style={{ padding: "12px 14px", textAlign: "left" }}>KONDISI</th>
                      <th style={{ padding: "12px 14px", textAlign: "left" }}>CATATAN / STATUS OPERASIONAL</th>
                      <th style={{ padding: "12px 14px", textAlign: "left" }}>DIPERBARUI</th>
                      <th style={{ padding: "12px 14px", textAlign: "right" }}>AKSI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedIndividualUnits.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: "28px 14px", textAlign: "center", color: "#64748B" }}>
                          Tidak ada unit fisik yang memerlukan perhatian operasional saat ini.
                        </td>
                      </tr>
                    ) : (
                      displayedIndividualUnits.map((u, idx) => (
                        <tr key={u.kodeUnit} style={{ borderBottom: idx < displayedIndividualUnits.length - 1 ? "1px solid #F1F5F9" : "none" }}>
                          <td style={{ padding: "12px 14px", fontWeight: 700, color: "#0284C7", fontFamily: "monospace" }}>
                            {u.kodeUnit}
                          </td>
                          <td style={{ padding: "12px 14px" }}>
                            <span style={{ fontWeight: 600, color: "#0F172A" }}>{u.produkNama}</span>
                            <span style={{ color: "#64748B", fontSize: "12px", marginLeft: "6px" }}>{u.variasiNama}</span>
                          </td>
                          <td style={{ padding: "12px 14px" }}>
                            <span
                              style={{
                                display: "inline-block",
                                padding: "3px 10px",
                                borderRadius: "14px",
                                fontSize: "11.5px",
                                fontWeight: 700,
                                background:
                                  u.kondisi === "Tersedia"
                                    ? "#F0FDF4"
                                    : u.kondisi === "Disewa"
                                      ? "#EFF6FF"
                                      : u.kondisi === "Rusak"
                                        ? "#FEF2F2"
                                        : u.kondisi === "Dicuci"
                                          ? "#FAF5FF"
                                          : "#FFFBEB",
                                color:
                                  u.kondisi === "Tersedia"
                                    ? "#166534"
                                    : u.kondisi === "Disewa"
                                      ? "#1D4ED8"
                                      : u.kondisi === "Rusak"
                                        ? "#B91C1C"
                                        : u.kondisi === "Dicuci"
                                          ? "#7E22CE"
                                          : "#B45309",
                              }}
                            >
                              • {u.kondisi}
                            </span>
                          </td>
                          <td style={{ padding: "12px 14px", color: "#334155" }}>
                            {u.alokasi}
                          </td>
                          <td style={{ padding: "12px 14px", color: "#64748B", fontSize: "12px" }}>
                            {u.diperbarui}
                          </td>
                          <td style={{ padding: "12px 14px", textAlign: "right" }}>
                            <div style={{ display: "inline-flex", gap: "6px" }}>
                              {u.kondisi !== "Tersedia" && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkAsReady(u.kodeUnit)}
                                  className="brg-btn-action"
                                  style={{
                                    background: "#F0FDF4",
                                    border: "1px solid #BBF7D0",
                                    color: "#166534",
                                    padding: "5px 10px",
                                    borderRadius: "6px",
                                    fontSize: "11.5px",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  Tandai siap
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setUnitToChangeCondition(u);
                                  setNewUnitCondition(u.kondisi);
                                  setUnitConditionNotes(u.alokasi);
                                }}
                                className="brg-btn-action"
                                style={{
                                  background: "#FFFFFF",
                                  border: "1.5px solid #CBD5E1",
                                  padding: "5px 10px",
                                  borderRadius: "6px",
                                  fontSize: "11.5px",
                                  fontWeight: 600,
                                  cursor: "pointer",
                                }}
                              >
                                Ubah kondisi
                              </button>
                              <Link
                                href={`${basePath}/${u.kodeBarang}/unit/${u.varParam}`}
                                className="brg-btn-action"
                                style={{
                                  textDecoration: "none",
                                  background: "#0F172A",
                                  color: "#FFFFFF",
                                  border: "none",
                                  padding: "5px 10px",
                                  borderRadius: "6px",
                                  fontSize: "11.5px",
                                  fontWeight: 600,
                                  display: "inline-block",
                                }}
                              >
                                Detail Unit
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          /* Tab Barang Jual (Sesuai Screenshot media_1795848782337_266f1271.png) */
          <>
            {/* 4 KPI Cards for Barang Jual */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
              {/* Card 1: Produk jual (Dark card with geometric wireframe mesh background) */}
              <div
                style={{
                  background: "linear-gradient(135deg, #090e1a 0%, #0f172a 60%, #1e293b 100%)",
                  borderRadius: "14px",
                  padding: "20px 24px",
                  position: "relative",
                  overflow: "hidden",
                  boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1)",
                }}
              >
                {/* SVG Geometric Mesh Overlay */}
                <svg
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    opacity: 0.22,
                    pointerEvents: "none",
                  }}
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <line x1="0" y1="20" x2="120" y2="80" stroke="#38BDF8" strokeWidth="1" />
                  <line x1="120" y1="80" x2="220" y2="20" stroke="#38BDF8" strokeWidth="1" />
                  <line x1="220" y1="20" x2="320" y2="90" stroke="#38BDF8" strokeWidth="1" />
                  <line x1="60" y1="0" x2="180" y2="100" stroke="#38BDF8" strokeWidth="1" />
                  <line x1="180" y1="100" x2="280" y2="10" stroke="#38BDF8" strokeWidth="1" />
                  <line x1="0" y1="60" x2="100" y2="10" stroke="#38BDF8" strokeWidth="1" />
                </svg>
                <div style={{ position: "relative", zIndex: 1 }}>
                  <span style={{ fontSize: "12px", color: "#94A3B8", fontWeight: 600 }}>Produk jual</span>
                  <div style={{ fontSize: "30px", fontWeight: 800, color: "#FFFFFF", marginTop: "4px" }}>
                    {jualStatusCounts.semua}
                  </div>
                </div>
              </div>

              {/* Card 2: Total stok */}
              <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "12px", color: "#64748B", fontWeight: 600 }}>Total stok</span>
                  <div style={{ fontSize: "30px", fontWeight: 800, color: "#0F172A", marginTop: "4px" }}>
                    {jualStatusCounts.totalStock}
                  </div>
                </div>
                <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#EFF6FF", color: "#0284C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                    <polyline points="17 6 23 6 23 12" />
                  </svg>
                </div>
              </div>

              {/* Card 3: Stok menipis / habis */}
              <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "12px", color: "#64748B", fontWeight: 600 }}>Stok menipis / habis</span>
                  <div style={{ fontSize: "30px", fontWeight: 800, color: "#0F172A", marginTop: "4px" }}>
                    {jualStatusCounts.menipisAtauHabis}
                  </div>
                </div>
                <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#EFF6FF", color: "#0284C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                    <polyline points="17 6 23 6 23 12" />
                  </svg>
                </div>
              </div>

              {/* Card 4: Terjual bulan ini */}
              <div className="brg-card" style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "12px", color: "#64748B", fontWeight: 600 }}>Terjual bulan ini</span>
                  <div style={{ fontSize: "30px", fontWeight: 800, color: "#0F172A", marginTop: "4px" }}>
                    {terjualBulanIni} pcs
                  </div>
                </div>
                <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "#EFF6FF", color: "#0284C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                    <polyline points="17 6 23 6 23 12" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Section 1: Stok Barang Jual Card */}
            <div className="brg-card" style={{ width: "100%", padding: "26px 30px" }}>
              <div style={{ marginBottom: "20px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ width: "6px", height: "6px", background: "#0284C7", borderRadius: "50%" }} />
                  <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#0F172A", margin: 0 }}>
                    Stok barang jual
                  </h3>
                </div>
                <p style={{ margin: "4px 0 0 14px", fontSize: "12.5px", color: "#64748B" }}>
                  Dikelola berdasarkan jumlah, tanpa unit individual. Stok berkurang otomatis saat Transaksi Penjualan.
                </p>
              </div>

              {/* Search and Filter Pills */}
              <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap", marginBottom: "20px" }}>
                <div style={{ position: "relative", minWidth: 0, maxWidth: "340px", flex: "1 1 220px", width: "100%" }}>
                  <input
                    type="text"
                    placeholder="Cari nama produk atau SKU"
                    value={searchJual}
                    onChange={(e) => setSearchJual(e.target.value)}
                    className="tx-input"
                    style={{ width: "100%", height: "38px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "13px" }}
                  />
                </div>

                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => setFilterStatusJual("semua")}
                    style={{
                      padding: "6px 14px",
                      borderRadius: "6px",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                      border: filterStatusJual === "semua" ? "1.5px solid #0284C7" : "1.5px solid #E2E8F0",
                      background: filterStatusJual === "semua" ? "#0284C7" : "#FFFFFF",
                      color: filterStatusJual === "semua" ? "#FFFFFF" : "#475569",
                    }}
                  >
                    Semua {jualStatusCounts.semua}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterStatusJual("aman")}
                    style={{
                      padding: "6px 14px",
                      borderRadius: "6px",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                      border: filterStatusJual === "aman" ? "1.5px solid #0284C7" : "1.5px solid #E2E8F0",
                      background: filterStatusJual === "aman" ? "#0284C7" : "#FFFFFF",
                      color: filterStatusJual === "aman" ? "#FFFFFF" : "#475569",
                    }}
                  >
                    Aman {jualStatusCounts.aman}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterStatusJual("menipis")}
                    style={{
                      padding: "6px 14px",
                      borderRadius: "6px",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                      border: filterStatusJual === "menipis" ? "1.5px solid #0284C7" : "1.5px solid #E2E8F0",
                      background: filterStatusJual === "menipis" ? "#0284C7" : "#FFFFFF",
                      color: filterStatusJual === "menipis" ? "#FFFFFF" : "#475569",
                    }}
                  >
                    Menipis {jualStatusCounts.menipis}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterStatusJual("habis")}
                    style={{
                      padding: "6px 14px",
                      borderRadius: "6px",
                      fontSize: "12.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                      border: filterStatusJual === "habis" ? "1.5px solid #0284C7" : "1.5px solid #E2E8F0",
                      background: filterStatusJual === "habis" ? "#0284C7" : "#FFFFFF",
                      color: filterStatusJual === "habis" ? "#FFFFFF" : "#475569",
                    }}
                  >
                    Habis {jualStatusCounts.habis}
                  </button>
                </div>
              </div>

              {/* Table Barang Jual */}
              <div style={{ overflowX: "auto", border: "1.5px solid #E2E8F0", borderRadius: "10px" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", color: "#64748B", fontSize: "11px", fontWeight: 700 }}>
                      <th style={{ padding: "12px 16px", textAlign: "left" }}>PRODUK - SKU</th>
                      <th style={{ padding: "12px 16px", textAlign: "left" }}>KATEGORI</th>
                      <th style={{ padding: "12px 16px", textAlign: "left" }}>HARGA JUAL</th>
                      <th style={{ padding: "12px 16px", textAlign: "left" }}>STOK</th>
                      <th style={{ padding: "12px 16px", textAlign: "left" }}>MIN.</th>
                      <th style={{ padding: "12px 16px", textAlign: "left" }}>STATUS</th>
                      <th style={{ padding: "12px 16px", textAlign: "right" }}>AKSI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredJualList.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ padding: "30px", textAlign: "center", color: "#64748B" }}>
                          Tidak ada produk jual yang sesuai filter.
                        </td>
                      </tr>
                    ) : (
                      filteredJualList.map((row, idx) => {
                        const isHabis = row.stok === 0;
                        const isMenipis = !isHabis && row.stok <= row.min;

                        return (
                          <tr key={`${row.bId}-${row.vId}-${idx}`} style={{ borderBottom: idx < filteredJualList.length - 1 ? "1px solid #F1F5F9" : "none" }}>
                            <td style={{ padding: "12px 16px" }}>
                              <div style={{ fontWeight: 700, color: "#0F172A", fontSize: "13px" }}>{row.nama}</div>
                              <span style={{ color: "#94A3B8", fontSize: "11.5px", fontFamily: "monospace" }}>
                                {row.sku}
                              </span>
                            </td>
                            <td style={{ padding: "12px 16px", color: "#475569" }}>{row.kategori}</td>
                            <td style={{ padding: "12px 16px", fontWeight: 600, color: "#0F172A" }}>
                              {row.hargaDisplay}
                            </td>
                            <td style={{ padding: "12px 16px", fontWeight: 700, color: "#0F172A" }}>
                              {row.stok} {row.satuan}
                            </td>
                            <td style={{ padding: "12px 16px", color: "#64748B" }}>
                              {row.min}
                            </td>
                            <td style={{ padding: "12px 16px" }}>
                              <span
                                style={{
                                  display: "inline-block",
                                  padding: "3px 10px",
                                  borderRadius: "14px",
                                  fontSize: "11.5px",
                                  fontWeight: 700,
                                  background: isHabis ? "#FEF2F2" : isMenipis ? "#FFFBEB" : "#F0FDF4",
                                  color: isHabis ? "#DC2626" : isMenipis ? "#D97706" : "#16A34A",
                                  border: isHabis ? "1px solid #FECACA" : isMenipis ? "1px solid #FDE68A" : "1px solid #BBF7D0",
                                }}
                              >
                                • {isHabis ? "Habis" : isMenipis ? "Menipis" : "Aman"}
                              </span>
                            </td>
                            <td style={{ padding: "12px 16px", textAlign: "right" }}>
                              <div style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                                <Link
                                  href={`${basePath}/${row.kode}/unit/${encodeURIComponent(row.vId)}`}
                                  className="brg-btn-action"
                                  style={{
                                    textDecoration: "none",
                                    background: "#FFFFFF",
                                    border: "1.5px solid #CBD5E1",
                                    padding: "5px 12px",
                                    borderRadius: "6px",
                                    fontSize: "12px",
                                    fontWeight: 600,
                                    color: "#0F172A",
                                    display: "inline-block",
                                  }}
                                >
                                  Detail Stok
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdjustModalError("");
                                    setAdjustTargetVar({
                                      bId: row.bId,
                                      vId: row.vId,
                                      nama: row.nama,
                                      stokNow: row.stok,
                                    });
                                    setIsAdjustModalOpen(true);
                                  }}
                                  className="brg-btn-action"
                                  style={{
                                    background: "#FFFFFF",
                                    border: "1.5px solid #CBD5E1",
                                    padding: "5px 12px",
                                    borderRadius: "6px",
                                    fontSize: "12px",
                                    fontWeight: 600,
                                    color: "#0F172A",
                                    cursor: "pointer",
                                  }}
                                >
                                  Penyesuaian stok
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Table Footer */}
              <div style={{ marginTop: "14px", fontSize: "12.5px", color: "#64748B" }}>
                Menampilkan {filteredJualList.length} dari {jualVariationRows.length} variasi produk jual
              </div>
            </div>

            {/* Section 2: Riwayat Penyesuaian Stok Card */}
            <div className="brg-card" style={{ width: "100%", padding: "26px 30px" }}>
              <div style={{ marginBottom: "18px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ width: "6px", height: "6px", background: "#0284C7", borderRadius: "50%" }} />
                  <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#0F172A", margin: 0 }}>
                    Riwayat penyesuaian stok
                  </h3>
                </div>
                <p style={{ margin: "4px 0 0 14px", fontSize: "12.5px", color: "#64748B" }}>
                  Setiap perubahan stok manual tercatat beserta alasan dan petugasnya.
                </p>
              </div>

              <div style={{ display: "flex", flexDirection: "column" }}>
                {displayedStockHistory.length === 0 ? (
                  <p style={{ color: "#64748B", fontSize: "13px", margin: "8px 0" }}>
                    Belum ada riwayat penyesuaian stok.
                  </p>
                ) : (
                  displayedStockHistory.map((item, idx) => (
                    <div
                      key={item.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "14px 0",
                        borderBottom: idx < displayedStockHistory.length - 1 ? "1px solid #F1F5F9" : "none",
                        gap: "16px",
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "flex-start", gap: "24px", flex: "1 1 auto" }}>
                        <span style={{ fontSize: "12px", color: "#64748B", minWidth: "100px" }}>
                          {item.waktu}
                        </span>
                        <div>
                          <div style={{ fontSize: "13px", fontWeight: 700, color: "#0F172A" }}>
                            {item.produkNama}
                          </div>
                          <span style={{ fontSize: "12px", color: "#64748B", marginTop: "2px", display: "block" }}>
                            {item.keterangan} · {item.petugas}
                          </span>
                        </div>
                      </div>

                      <div style={{ textAlign: "right" }}>
                        <span
                          style={{
                            fontSize: "14px",
                            fontWeight: 800,
                            color: item.delta > 0 ? "#16A34A" : "#DC2626",
                            fontFamily: "monospace",
                          }}
                        >
                          {item.delta > 0 ? `+${item.delta}` : item.delta}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Modal Dialog: Penyesuaian Stok (Stock Adjustment) */}
      {isAdjustModalOpen && adjustTargetVar && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.55)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "20px",
          }}
          onClick={() => setIsAdjustModalOpen(false)}
        >
          <div
            style={{
              background: "#FFFFFF",
              borderRadius: "14px",
              width: "100%",
              maxWidth: "480px",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
              border: "1px solid #E2E8F0",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "20px 24px", borderBottom: "1px solid #E2E8F0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0F172A" }}>
                  Penyesuaian Stok Barang
                </h3>
                <span style={{ fontSize: "12px", color: "#64748B", marginTop: "2px", display: "block" }}>
                  Item: <strong>{adjustTargetVar.nama}</strong> · Stok saat ini: <strong>{adjustTargetVar.stokNow}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsAdjustModalOpen(false)}
                style={{ background: "transparent", border: "none", fontSize: "20px", color: "#94A3B8", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "16px" }}>
              {adjustModalError && (
                <div
                  role="alert"
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    background: "#FEF2F2",
                    border: "1px solid #FECACA",
                    color: "#B91C1C",
                    fontSize: "12.5px",
                    fontWeight: 500,
                  }}
                >
                  {adjustModalError}
                </div>
              )}
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  Item yang Disesuaikan
                </label>
                <select
                  value={`${adjustTargetVar.bId}||${adjustTargetVar.vId}`}
                  onChange={(e) => {
                    const [targetBId, targetVId] = e.target.value.split("||");
                    const all = getStoredBarang();
                    const b = all.find((x) => x.id === targetBId || x.kode === targetBId);
                    if (b) {
                      const v = b.variasi?.find((x) => x.id === targetVId) || b.variasi?.[0];
                      const stok =
                        b.jenis === "sewa" && isHydrated && v?.id
                          ? (unitsMap[v.id] ?? []).filter((u) => u.kondisi === "Tersedia").length
                          : Number(v?.stok) || 0;
                      setAdjustModalError("");
                      setAdjustTargetVar({
                        bId: b.id,
                        vId: v?.id || "var-0",
                        nama: b.jenis === "sewa" && v?.merek ? `${b.nama} - ${v.merek} · ${v.spesifikasi || v.namaVariasi}` : b.nama,
                        stokNow: stok,
                      });
                    }
                  }}
                  className="tx-select"
                  style={{ width: "100%", height: "40px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "13px", fontWeight: 600 }}
                >
                  {barangList.flatMap((b) =>
                    (b.variasi || []).map((v) => (
                      <option key={`${b.id}-${v.id}`} value={`${b.id}||${v.id}`}>
                        {b.jenis === "sewa"
                          ? `[Sewa] ${b.nama} - ${v.merek || ""} · ${v.spesifikasi || v.namaVariasi || ""} (Stok: ${v.stok} unit)`
                          : `[Jual] ${b.nama} (${b.sku || b.kode}) (Stok: ${v.stok} pcs)`}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  Jenis Penyesuaian
                </label>
                <select
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value as any)}
                  className="tx-select"
                  style={{ width: "100%", height: "42px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "13px", fontWeight: 600 }}
                >
                  <option value="tambah">🟢 Tambah Stok (Barang Masuk / Pembelian)</option>
                  <option value="kurang">🔴 Kurangi Stok (Barang Rusak / Hilang / Kadaluarsa)</option>
                  <option value="penyesuaian">🔵 Koreksi Opname (Setel Langsung Angka Baru)</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  {adjustType === "penyesuaian" ? "Jumlah Stok Baru Sebenarnya" : "Jumlah Unit Penyesuaian"}
                </label>
                <input
                  type="number"
                  min={1}
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="tx-input"
                  style={{ width: "100%", height: "40px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "14px", fontWeight: 700 }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  Alasan / Keterangan Penyesuaian (Wajib)
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Hasil stok opname bulanan, Rusak saat pemakaian..."
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="tx-input"
                  style={{ width: "100%", height: "40px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "13px" }}
                />
              </div>
            </div>

            <div style={{ padding: "16px 24px", borderTop: "1px solid #E2E8F0", background: "#F8FAFC", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setIsAdjustModalOpen(false)}
                className="tx-btn-secondary"
                style={{ padding: "8px 16px", fontSize: "13px", cursor: "pointer" }}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveStockAdjustment}
                disabled={isSavingAdjust}
                className="tx-btn-primary"
                style={{ padding: "8px 22px", fontSize: "13px", cursor: isSavingAdjust ? "not-allowed" : "pointer", opacity: isSavingAdjust ? 0.7 : 1 }}
              >
                {isSavingAdjust ? "Menyimpan..." : "Simpan Penyesuaian"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ubah Kondisi Unit Cepat */}
      {unitToChangeCondition && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.55)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "20px",
          }}
          onClick={() => setUnitToChangeCondition(null)}
        >
          <div
            style={{
              background: "#FFFFFF",
              borderRadius: "14px",
              width: "100%",
              maxWidth: "480px",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
              border: "1px solid #E2E8F0",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "20px 24px", borderBottom: "1px solid #E2E8F0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0F172A" }}>
                  Ubah Kondisi Unit: {unitToChangeCondition.kodeUnit}
                </h3>
                <span style={{ fontSize: "12px", color: "#64748B", marginTop: "2px", display: "block" }}>
                  {unitToChangeCondition.produkNama} ({unitToChangeCondition.variasiNama})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setUnitToChangeCondition(null)}
                style={{ background: "transparent", border: "none", fontSize: "20px", color: "#94A3B8", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "16px" }}>
              {adjustModalError && (
                <div
                  role="alert"
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    background: "#FEF2F2",
                    border: "1px solid #FECACA",
                    color: "#B91C1C",
                    fontSize: "12.5px",
                    fontWeight: 500,
                  }}
                >
                  {adjustModalError}
                </div>
              )}
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  Kondisi Baru
                </label>
                <select
                  value={newUnitCondition}
                  onChange={(e) => setNewUnitCondition(e.target.value as any)}
                  className="tx-select"
                  style={{ width: "100%", height: "42px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "13px", fontWeight: 600 }}
                >
                  <option value="Tersedia">🟢 Tersedia (Siap disewakan)</option>
                  <option value="Disewa">🔵 Disewa (Sedang masa sewa)</option>
                  <option value="Dicuci">🟣 Dicuci (Proses pembersihan)</option>
                  <option value="Persiapan">🟡 Persiapan (QC / Pengecekan)</option>
                  <option value="Rusak">🔴 Rusak (Perlu servis)</option>
                  <option value="Perawatan">⚪ Perawatan (Maintenance)</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  Catatan Pemeriksaan
                </label>
                <input
                  type="text"
                  placeholder="Keterangan kondisi..."
                  value={unitConditionNotes}
                  onChange={(e) => setUnitConditionNotes(e.target.value)}
                  className="tx-input"
                  style={{ width: "100%", height: "40px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "13px" }}
                />
              </div>
            </div>

            <div style={{ padding: "16px 24px", borderTop: "1px solid #E2E8F0", background: "#F8FAFC", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setUnitToChangeCondition(null)}
                className="tx-btn-secondary"
                style={{ padding: "8px 16px", fontSize: "13px", cursor: "pointer" }}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveUnitCondition}
                className="tx-btn-primary"
                style={{ padding: "8px 22px", fontSize: "13px", cursor: "pointer" }}
              >
                Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
