// components/barang/DetailBarangContent.tsx
"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarangRecord, VariasiBarang } from "./types";
import {
  addUnitsToVariasiAsync,
  adjustJualStockAsync,
  ensureBarangHydrated,
  getAllUnitsMap,
  getStoredBarang,
  getStoredPaket,
  getStoredStockHistory,
  getUnitsForVariasi,
  hasBarangHydrated,
  saveOrUpdateBarang,
} from "./barangStore";
import { isNumericDbId } from "./barangSupabase";
import { ensureBookingHydrated, getStoredBookings } from "@/features/booking/bookingStore";
import {
  ensureSewaHydrated,
  getStoredTransaksiSewa,
} from "@/features/transaksi-sewa/sewaStore";
import {
  ensureJualHydrated,
  getStoredTransaksiJual,
} from "@/features/transaksi-jual/jualStore";
import type { TransaksiJualRecord } from "@/features/transaksi-jual/types";
import { buildVariationAllocationSnapshot } from "./bookingAllocation";
import "./barang.css";

interface DetailBarangContentProps {
  kode: string;
  role: "admin" | "owner";
}

export function DetailBarangContent({ kode, role }: DetailBarangContentProps) {
  const router = useRouter();
  const [barang, setBarang] = useState<BarangRecord | null>(null);
  const [searchVariasi, setSearchVariasi] = useState("");

  // Add unit modal state
  const [isAddUnitOpen, setIsAddUnitOpen] = useState(false);
  const [selectedVarIndex, setSelectedVarIndex] = useState(0);
  const [addQty, setAddQty] = useState(1);
  const [addNotes, setAddNotes] = useState("");
  const [isHydrated, setIsHydrated] = useState(false);
  const [unitsMap, setUnitsMap] = useState<ReturnType<typeof getAllUnitsMap>>({});
  const [dbStockHistory, setDbStockHistory] = useState<ReturnType<typeof getStoredStockHistory>>([]);
  const [bookingCountByVarId, setBookingCountByVarId] = useState<Record<string, number>>({});
  const [jualList, setJualList] = useState<TransaksiJualRecord[]>([]);
  const [isSavingUnit, setIsSavingUnit] = useState(false);

  // Modal Penyesuaian Stok khusus Barang Jual
  const [isJualAdjustOpen, setIsJualAdjustOpen] = useState(false);
  const [jualVarIndex, setJualVarIndex] = useState(0);
  const [jualAdjustType, setJualAdjustType] = useState<"tambah" | "kurang" | "penyesuaian">("tambah");
  const [jualAdjustQty, setJualAdjustQty] = useState(1);
  const [jualAdjustReason, setJualAdjustReason] = useState("");
  const [jualAdjustError, setJualAdjustError] = useState("");
  const [riwayatStok, setRiwayatStok] = useState([
    {
      waktu: "20 Okt, 10.05",
      variasi: "Kelana · XL",
      perubahan: "Penambahan +6 (JKT017–JKT022)",
      oleh: "Admin Toko",
    },
    {
      waktu: "12 Okt, 09.30",
      variasi: "Rimba · L",
      perubahan: "Penambahan +8 (JKT009–JKT016)",
      oleh: "Admin Toko",
    },
  ]);

  const basePath = role === "owner" ? "/owner/barang" : "/admin/barang";

  useEffect(() => {
    const syncFromStore = () => {
      const all = getStoredBarang();
      const found = all.find(
        (b) => b.kode.toLowerCase() === kode.toLowerCase() || b.id.toLowerCase() === kode.toLowerCase()
      );
      setBarang(found || null);
      setIsHydrated(hasBarangHydrated());
      setUnitsMap(getAllUnitsMap());
      setDbStockHistory(getStoredStockHistory());
      setJualList(getStoredTransaksiJual());
      setBookingCountByVarId(
        buildVariationAllocationSnapshot(
          getStoredBookings(),
          getStoredTransaksiSewa(),
          getStoredPaket()
        ).bookingCountByVarId
      );
    };

    syncFromStore();
    void ensureBarangHydrated();
    void ensureBookingHydrated();
    void ensureSewaHydrated();
    void ensureJualHydrated();
    window.addEventListener("summit_barang_updated", syncFromStore);
    window.addEventListener("summit_paket_updated", syncFromStore);
    window.addEventListener("summit_bookings_updated", syncFromStore);
    window.addEventListener("summit_transaksi_updated", syncFromStore);
    window.addEventListener("summit_transaksijual_updated", syncFromStore);
    return () => {
      window.removeEventListener("summit_barang_updated", syncFromStore);
      window.removeEventListener("summit_paket_updated", syncFromStore);
      window.removeEventListener("summit_bookings_updated", syncFromStore);
      window.removeEventListener("summit_transaksi_updated", syncFromStore);
      window.removeEventListener("summit_transaksijual_updated", syncFromStore);
    };
  }, [kode]);

  // Variasi calculations
  const filteredVariasi = useMemo(() => {
    if (!barang || !barang.variasi) return [];
    if (!searchVariasi.trim()) return barang.variasi;
    const q = searchVariasi.toLowerCase();
    return barang.variasi.filter((v) => {
      const matchMerek = (v.merek || "").toLowerCase().includes(q);
      const matchUkuran = (v.ukuran || "").toLowerCase().includes(q);
      const matchRange = (v.kodeUnitRange || "").toLowerCase().includes(q);
      const matchNama = (v.namaVariasi || "").toLowerCase().includes(q);
      const matchSpec = (v.spesifikasi || "").toLowerCase().includes(q);
      return matchMerek || matchUkuran || matchRange || matchNama || matchSpec;
    });
  }, [barang, searchVariasi]);

  const totalUnitCount = (barang?.variasi || []).reduce((acc, v) => acc + (Number(v.stok) || 0), 0);

  const targetVar = barang?.variasi?.[selectedVarIndex] || null;

  // Next unit codes calculation (sesuai format SKU variasi atau kode barang)
  const nextCodePreview = useMemo(() => {
    if (!barang) return { prefix: "UNT", startNum: 1, endNum: 1, padLen: 3, previewText: "" };
    if (isHydrated && targetVar) {
      const existingUnits = unitsMap[targetVar.id] ?? [];
      const rawPrefix = String(
        targetVar.awalanKodeUnit ||
          (targetVar.kodeVariasi ? `${targetVar.kodeVariasi}-` : `${barang.kode}-`)
      );
      const lastCounter = Math.max(
        Number(targetVar.unitTerakhir ?? 0),
        existingUnits.length
      );
      const qty = Math.max(1, Number(addQty) || 1);
      const startNum = lastCounter + 1;
      const endNum = lastCounter + qty;
      const startCode = `${rawPrefix}${String(startNum).padStart(3, "0")}`;
      const endCode = `${rawPrefix}${String(endNum).padStart(3, "0")}`;
      const previewText = qty > 1 ? `${startCode} – ${endCode}` : startCode;
      return { prefix: rawPrefix, startNum, endNum, padLen: 3, previewText };
    }

    let prefix = barang.kode || "UNT";
    let maxNum = 0;
    let padLen = 3;

    (barang.variasi || []).forEach((v) => {
      const match = (v.kodeUnitRange || "").match(/([A-Za-z]+)\s*(\d+)\s*[–-]\s*([A-Za-z]*)\s*(\d+)/);
      if (match) {
        prefix = match[1];
        padLen = match[2].length;
        const n1 = parseInt(match[2], 10);
        const n2 = parseInt(match[4], 10);
        if (n1 > maxNum) maxNum = n1;
        if (n2 > maxNum) maxNum = n2;
      }
    });

    if (maxNum === 0) maxNum = totalUnitCount || 8;
    const qty = Math.max(1, Number(addQty) || 1);
    const startNum = maxNum + 1;
    const endNum = maxNum + qty;

    const startCode = `${prefix}${String(startNum).padStart(padLen, "0")}`;
    const endCode = `${prefix}${String(endNum).padStart(padLen, "0")}`;
    const previewText = qty > 1 ? `${startCode} – ${endCode}` : startCode;

    return { prefix, startNum, endNum, padLen, previewText };
  }, [barang, totalUnitCount, addQty, isHydrated, targetVar, unitsMap]);

  if (!barang) {
    return (
      <div className="main">
        <div className="brg-form-container">
          <div className="brg-card" style={{ padding: "40px", textAlign: "center" }}>
            <h2 style={{ fontSize: "18px", color: "#0F172A", margin: "0 0 10px" }}>
              Produk Tidak Ditemukan
            </h2>
            <p style={{ color: "#64748B", fontSize: "13px", marginBottom: "20px" }}>
              Produk dengan kode <strong>{kode}</strong> tidak ditemukan di database toko.
            </p>
            <Link href={basePath} className="tx-btn-primary" style={{ textDecoration: "none" }}>
              ← Kembali ke Semua Barang
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Summary counts (bedakan Barang Sewa vs Barang Jual)
  const isJual = barang.jenis === "jual";
  const satuanDefault = barang.variasi?.[0]?.satuan || "pcs";
  const totalVariasiCount = (barang.variasi || []).length;
  const totalDibooking = (barang.variasi || []).reduce(
    (sum, v) => sum + (bookingCountByVarId[v.id] || 0),
    0
  );
  const { totalTersedia, totalTidakSiap } = (() => {
    if (isJual) {
      return { totalTersedia: totalUnitCount, totalTidakSiap: 0 };
    }
    if (isHydrated) {
      let tersedia = 0;
      let tidakSiap = 0;
      (barang.variasi || []).forEach((v) => {
        const list = unitsMap[v.id] ?? getUnitsForVariasi(v.id);
        list.forEach((u) => {
          if (u.kondisi === "Tersedia") tersedia++;
          else tidakSiap++;
        });
      });
      return { totalTersedia: tersedia, totalTidakSiap: tidakSiap };
    }
    const t = totalUnitCount > 0 ? Math.max(1, Math.round(totalUnitCount * 0.7)) : 0;
    return { totalTersedia: t, totalTidakSiap: Math.max(0, totalUnitCount - t) };
  })();

  const jualMenipisAtauHabisCount = isJual
    ? (barang.variasi || []).filter((v) => {
        const s = Math.max(0, Number(v.stok) || 0);
        const min = Math.max(0, Number(v.batasStokMin ?? v.stokMinimum ?? barang.stokMinimum ?? 0));
        return s === 0 || (min > 0 && s <= min);
      }).length
    : 0;

  const totalTerjualProduk = (() => {
    if (!isJual) return 0;
    const varIds = new Set((barang.variasi || []).map((v) => String(v.id).toLowerCase()));
    const varSkus = new Set(
      (barang.variasi || [])
        .map((v) => String(v.kodeVariasi || v.sku || "").toLowerCase())
        .filter(Boolean)
    );
    varSkus.add(barang.kode.toLowerCase());
    if (barang.sku) varSkus.add(barang.sku.toLowerCase());
    const namaLower = barang.nama.trim().toLowerCase();

    let total = 0;
    jualList.forEach((tx) => {
      if (tx.status === "dibatalkan") return;
      (tx.items || []).forEach((it) => {
        const itId = String(it.id || "").toLowerCase();
        const itKode = String(it.kode || "").toLowerCase();
        const itNama = String(it.nama || "").trim().toLowerCase();
        if (
          varIds.has(itId) ||
          varSkus.has(itKode) ||
          itNama === namaLower ||
          itNama.startsWith(`${namaLower} `)
        ) {
          total += Math.max(0, Number(it.jumlah) || 0);
        }
      });
    });
    return total;
  })();

  const displayedRiwayatStok = (() => {
    if (!isHydrated) return riwayatStok;
    const varIds = new Set((barang.variasi || []).map((v) => v.id));
    return dbStockHistory
      .filter((h) => varIds.has(h.variasiId))
      .map((h) => ({
        waktu: h.waktu,
        variasi: h.variasiNama,
        perubahan: `${h.delta > 0 ? `+${h.delta}` : h.delta} · ${h.keterangan}`,
        oleh: h.petugas,
      }));
  })();

  const handleSaveJualAdjustment = async () => {
    if (!barang || !barang.variasi || isSavingUnit) return;
    const targetJualVar = barang.variasi[jualVarIndex] || barang.variasi[0];
    if (!targetJualVar) return;

    setJualAdjustError("");
    const oldStock = Math.max(0, Number(targetJualVar.stok) || 0);
    const qtyVal = Math.max(0, Number(jualAdjustQty) || 0);
    let newStock = oldStock;
    if (jualAdjustType === "tambah") {
      if (qtyVal <= 0) {
        setJualAdjustError("Jumlah penambahan harus lebih dari 0.");
        return;
      }
      newStock = oldStock + qtyVal;
    } else if (jualAdjustType === "kurang") {
      if (qtyVal <= 0) {
        setJualAdjustError("Jumlah pengurangan harus lebih dari 0.");
        return;
      }
      newStock = Math.max(0, oldStock - qtyVal);
    } else {
      newStock = qtyVal;
    }

    const alasan =
      jualAdjustReason.trim() ||
      (jualAdjustType === "tambah"
        ? "Barang masuk / pembelian"
        : jualAdjustType === "kurang"
          ? "Pengurangan stok barang jual"
          : "Koreksi opname stok barang jual");

    if (isHydrated && isNumericDbId(targetJualVar.id)) {
      setIsSavingUnit(true);
      try {
        const res = await adjustJualStockAsync(
          targetJualVar.id,
          oldStock,
          newStock,
          jualAdjustType,
          alasan
        );
        if (!res.ok) {
          setJualAdjustError(res.error || "Gagal menyimpan penyesuaian stok.");
          return;
        }
      } finally {
        setIsSavingUnit(false);
      }
    } else {
      const updatedVars = (barang.variasi || []).map((v, i) =>
        i === jualVarIndex ? { ...v, stok: newStock } : v
      );
      const totalStok = updatedVars.reduce((acc, v) => acc + (Number(v.stok) || 0), 0);
      saveOrUpdateBarang({
        ...barang,
        variasi: updatedVars,
        totalStokDisplay: `${totalStok} ${satuanDefault}`,
      });
    }

    setIsJualAdjustOpen(false);
    setJualAdjustQty(1);
    setJualAdjustReason("");
  };

  // Handler Tambah Unit Otomatis ke Variasi
  const handleAddUnits = async () => {
    if (!barang || !barang.variasi || !targetVar || isSavingUnit) return;

    if (isHydrated && isNumericDbId(targetVar.id)) {
      setIsSavingUnit(true);
      try {
        const res = await addUnitsToVariasiAsync(
          targetVar.id,
          Math.max(1, Number(addQty) || 1),
          "Tersedia",
          addNotes
        );
        if (!res.ok) {
          alert(res.error || "Gagal menambah unit fisik ke Supabase.");
          return;
        }
      } finally {
        setIsSavingUnit(false);
      }
      setIsAddUnitOpen(false);
      setAddQty(1);
      setAddNotes("");
      return;
    }

    const { prefix, startNum, endNum, padLen, previewText } = nextCodePreview;
    const all = getStoredBarang();
    const bIdx = all.findIndex((b) => b.id === barang.id || b.kode === barang.kode);

    if (bIdx >= 0) {
      const targetB = { ...all[bIdx] };
      const targetVarList = targetB.variasi ? [...targetB.variasi] : [];
      const curV = { ...targetVarList[selectedVarIndex] };

      const newStok = (Number(curV.stok) || 0) + addQty;
      curV.stok = newStok;

      // Update range
      const firstCode = curV.kodeUnitRange?.split("–")[0]?.trim() || `${prefix}${String(startNum).padStart(padLen, "0")}`;
      const lastCode = `${prefix}${String(endNum).padStart(padLen, "0")}`;
      curV.kodeUnitRange = `${firstCode} – ${lastCode}`;

      targetVarList[selectedVarIndex] = curV;
      targetB.variasi = targetVarList;

      const totalStok = targetVarList.reduce((acc, v) => acc + (Number(v.stok) || 0), 0);
      targetB.totalStokDisplay = `${totalStok} unit`;

      saveOrUpdateBarang(targetB);
      setBarang(targetB);

      // Add to riwayat
      const varTitle = curV.merek ? `${curV.merek} · ${curV.ukuran || ""}` : curV.namaVariasi || "Variasi";
      setRiwayatStok((prev) => [
        {
          waktu: `Hari ini, ${new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`,
          variasi: varTitle,
          perubahan: `Penambahan +${addQty} (${previewText})`,
          oleh: role === "owner" ? "Owner Toko" : "Admin Toko",
        },
        ...prev,
      ]);
    }

    setIsAddUnitOpen(false);
    setAddQty(1);
    setAddNotes("");
  };

  return (
    <div className="main">
      <div className="brg-form-container" style={{ gap: "22px" }}>
        {/* Header Breadcrumbs & Title */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
          <div>
            <span className="brg-badge">DATA BARANG / SEMUA BARANG / {barang.kode}</span>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "6px" }}>
              <h1 className="brg-title" style={{ margin: 0 }}>
                {barang.nama}
              </h1>
              <span className={`brg-badge-jenis ${barang.jenis}`}>
                <span className="brg-badge-dot" />
                {barang.jenis === "sewa" ? "Barang Sewa" : "Barang Jual"}
              </span>
            </div>
            <p className="brg-subtitle" style={{ marginTop: "4px" }}>
              Kode produk: <strong>{barang.kode}</strong> · Kategori: <strong>{barang.kategori}</strong>
              {barang.informasiSpesifikasi ? ` · ${barang.informasiSpesifikasi}` : ""}
            </p>
          </div>

          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <Link
              href={`${basePath}/form?edit=${barang.id}`}
              className="tx-btn-secondary"
              style={{ textDecoration: "none", padding: "8px 18px", fontSize: "13px" }}
            >
              Ubah
            </Link>
            <button
              type="button"
              onClick={() => {
                if (isJual) {
                  setJualAdjustError("");
                  setJualVarIndex(0);
                  setJualAdjustType("tambah");
                  setJualAdjustQty(1);
                  setJualAdjustReason("");
                  setIsJualAdjustOpen(true);
                } else {
                  setIsAddUnitOpen(true);
                }
              }}
              className="tx-btn-primary"
              style={{ padding: "8px 18px", fontSize: "13px", cursor: "pointer", border: "none" }}
            >
              {isJual ? "Penyesuaian stok" : "+ Tambah unit"}
            </button>
          </div>
        </div>

        {/* Card 1: Informasi Produk (Clean, Tanpa Button Ganti Foto Sesuai Permintaan) */}
        <div className="brg-card" style={{ width: "100%", padding: "26px 30px" }}>
          <h2 style={{ fontSize: "14.5px", fontWeight: 700, color: "#0F172A", margin: "0 0 18px" }}>
            Informasi produk
          </h2>

          <div style={{ display: "flex", gap: "24px", alignItems: "flex-start", flexWrap: "wrap" }}>
            {/* Box Foto Produk Bersih */}
            <div
              style={{
                width: "115px",
                height: "115px",
                borderRadius: "14px",
                background: "#FEF3C7",
                border: "1px solid #FDE68A",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
                flexShrink: 0,
              }}
            >
              {barang.foto ? (
                barang.foto.startsWith("data:") || barang.foto.startsWith("http") || barang.foto.startsWith("/") ? (
                  <img
                    src={barang.foto}
                    alt={barang.nama}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <>
                    <span style={{ fontSize: "40px" }}>{barang.foto}</span>
                    <span style={{ fontSize: "9px", fontWeight: 700, color: "#B45309", letterSpacing: "0.04em", marginTop: "2px" }}>
                      FOTO PRODUK
                    </span>
                  </>
                )
              ) : (
                <>
                  <span style={{ fontSize: "38px" }}>
                    {barang.kategori === "Pakaian" ? "🧥" : barang.kategori === "Tenda" ? "⛺" : "🎒"}
                  </span>
                  <span style={{ fontSize: "9px", fontWeight: 700, color: "#B45309", letterSpacing: "0.04em", marginTop: "2px" }}>
                    FOTO PRODUK
                  </span>
                </>
              )}
            </div>

            {/* Grid Informasi Produk */}
            <div style={{ flex: "1 1 240px", minWidth: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "16px 24px" }}>
              <div>
                <span style={{ display: "block", fontSize: "11.5px", color: "#64748B", fontWeight: 500, marginBottom: "3px" }}>
                  Kode produk
                </span>
                <span style={{ fontSize: "13.5px", fontWeight: 700, color: "#0F172A", fontFamily: "monospace" }}>
                  {barang.kode}
                </span>
              </div>

              <div>
                <span style={{ display: "block", fontSize: "11.5px", color: "#64748B", fontWeight: 500, marginBottom: "3px" }}>
                  Kategori
                </span>
                <span style={{ fontSize: "13.5px", fontWeight: 600, color: "#0F172A" }}>
                  {barang.kategori}
                </span>
              </div>

              <div>
                <span style={{ display: "block", fontSize: "11.5px", color: "#64748B", fontWeight: 500, marginBottom: "3px" }}>
                  Jenis barang
                </span>
                <span style={{ fontSize: "13.5px", fontWeight: 600, color: "#0F172A" }}>
                  {barang.jenis === "sewa" ? "Barang Sewa" : "Barang Jual"}
                </span>
              </div>

              <div>
                <span style={{ display: "block", fontSize: "11.5px", color: "#64748B", fontWeight: 500, marginBottom: "3px" }}>
                  Spesifikasi
                </span>
                <span style={{ fontSize: "13.5px", fontWeight: 600, color: "#0F172A" }}>
                  {barang.informasiSpesifikasi || "Waterproof, bahan ripstop"}
                </span>
              </div>

              <div>
                <span style={{ display: "block", fontSize: "11.5px", color: "#64748B", fontWeight: 500, marginBottom: "3px" }}>
                  {isJual ? "Harga jual" : "Harga sewa"}
                </span>
                <span style={{ fontSize: "13.5px", fontWeight: 700, color: "#0284C7" }}>
                  {barang.rentangHargaDisplay}
                </span>
              </div>

              {/* SKU & Satuan (Jual) / Rentang Unit Terdaftar (Sewa) */}
              <div>
                <span style={{ display: "block", fontSize: "11.5px", color: "#64748B", fontWeight: 500, marginBottom: "3px" }}>
                  {isJual ? "SKU & Satuan" : "Rentang Unit Terdaftar"}
                </span>
                <span style={{ fontSize: "13.5px", fontWeight: 700, color: "#0F172A", fontFamily: "monospace" }}>
                  {(() => {
                    if (isJual) {
                      return `${barang.sku || barang.kode} · ${satuanDefault}`;
                    }
                    if (isHydrated) {
                      const allUnits = (barang.variasi || []).flatMap(
                        (v) => unitsMap[v.id] ?? []
                      );
                      if (allUnits.length === 0) return "Belum ada unit fisik";
                      if (allUnits.length === 1) return allUnits[0].kodeUnit;
                      return `${allUnits[0].kodeUnit} – ${allUnits[allUnits.length - 1].kodeUnit}`;
                    }
                    return barang.variasi && barang.variasi.length > 0
                      ? `${barang.variasi[0]?.kodeUnitRange?.split("–")[0]?.trim() || barang.kode + "001"} – ${barang.variasi[barang.variasi.length - 1]?.kodeUnitRange?.split("–")[1]?.trim() || barang.kode + "022"}`
                      : `${barang.kode}001 – ${barang.kode}022`;
                  })()}
                </span>
              </div>

              <div style={{ gridColumn: "1 / -1" }}>
                <span style={{ display: "block", fontSize: "11.5px", color: "#64748B", fontWeight: 500, marginBottom: "3px" }}>
                  Deskripsi
                </span>
                <p style={{ margin: 0, fontSize: "13px", color: "#334155", lineHeight: 1.5 }}>
                  {barang.deskripsi || "Jaket gunung untuk pendakian, tersedia beberapa ukuran dan merek."}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 5 KPI Cards (Variasi, Total Unit, Tersedia, Dibooking, Tidak Siap / Disewa) */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "16px" }}>
          {/* Card 1: Variasi */}
          <div className="brg-card" style={{ padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <span style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600 }}>Variasi</span>
              <div style={{ fontSize: "24px", fontWeight: 800, color: "#0F172A", marginTop: "2px" }}>
                {totalVariasiCount}
              </div>
            </div>
            <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#EFF6FF", color: "#0284C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                <polyline points="17 6 23 6 23 12" />
              </svg>
            </div>
          </div>

          {/* Card 2: Total Unit / Total Stok */}
          <div className="brg-card" style={{ padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <span style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600 }}>
                {isJual ? "Total stok" : "Total unit"}
              </span>
              <div style={{ fontSize: "24px", fontWeight: 800, color: "#0F172A", marginTop: "2px" }}>
                {totalUnitCount} {isJual ? satuanDefault : ""}
              </div>
            </div>
            <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#ECFDF5", color: "#059669", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
              </svg>
            </div>
          </div>

          {isJual ? (
            <>
              {/* Card 3 (Jual): Total terjual */}
              <div className="brg-card" style={{ padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600 }}>Total terjual</span>
                  <div style={{ fontSize: "24px", fontWeight: 800, color: "#0284C7", marginTop: "2px" }}>
                    {totalTerjualProduk} {satuanDefault}
                  </div>
                </div>
                <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#EFF6FF", color: "#0284C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                    <line x1="3" y1="6" x2="21" y2="6" />
                  </svg>
                </div>
              </div>

              {/* Card 4 (Jual): Menipis / Habis */}
              <div className="brg-card" style={{ padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600 }}>Stok menipis / habis</span>
                  <div style={{ fontSize: "24px", fontWeight: 800, color: jualMenipisAtauHabisCount > 0 ? "#DC2626" : "#166534", marginTop: "2px" }}>
                    {jualMenipisAtauHabisCount}
                  </div>
                </div>
                <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: jualMenipisAtauHabisCount > 0 ? "#FEF2F2" : "#F0FDF4", color: jualMenipisAtauHabisCount > 0 ? "#DC2626" : "#16A34A", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Card 3: Tersedia */}
              <div className="brg-card" style={{ padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600 }}>Tersedia</span>
                  <div style={{ fontSize: "24px", fontWeight: 800, color: "#166534", marginTop: "2px" }}>
                    {totalTersedia}
                  </div>
                </div>
                <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#FEF3C7", color: "#D97706", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </div>
              </div>

              {/* Card 4: Dibooking */}
              <div className="brg-card" style={{ padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600 }}>Dibooking</span>
                  <div style={{ fontSize: "24px", fontWeight: 800, color: "#7E22CE", marginTop: "2px" }}>
                    {totalDibooking}
                  </div>
                </div>
                <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#FAF5FF", color: "#7E22CE", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                </div>
              </div>

              {/* Card 5: Tidak Siap / Disewa */}
              <div className="brg-card" style={{ padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ fontSize: "11.5px", color: "#64748B", fontWeight: 600 }}>Tidak siap / Disewa</span>
                  <div style={{ fontSize: "24px", fontWeight: 800, color: "#991B1B", marginTop: "2px" }}>
                    {totalTidakSiap}
                  </div>
                </div>
                <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#F0FDF4", color: "#0284C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="18" y1="20" x2="18" y2="10" />
                    <line x1="12" y1="20" x2="12" y2="4" />
                    <line x1="6" y1="20" x2="6" y2="14" />
                  </svg>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Section: Variasi & Ringkasan Stok (Sesuai Gambar 2) */}
        <div className="brg-card" style={{ width: "100%", padding: "26px 30px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "14px", marginBottom: "16px" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ width: "4px", height: "16px", background: "#0284C7", borderRadius: "2px" }} />
                <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#0F172A", margin: 0 }}>
                  Variasi &amp; ringkasan stok
                </h3>
              </div>
              <p style={{ margin: "3px 0 0 12px", fontSize: "12.5px", color: "#64748B" }}>
                {isJual
                  ? "Spesifikasi, SKU, harga jual, batas minimum, dan jumlah stok untuk setiap variasi."
                  : "Spesifikasi, harga sewa, dan jumlah unit per kondisi untuk setiap variasi."}
              </p>
            </div>

            {/* Search Variasi */}
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <input
                type="text"
                className="tx-input"
                placeholder="Cari merek, ukuran, atau kode unit..."
                value={searchVariasi}
                onChange={(e) => setSearchVariasi(e.target.value)}
                style={{ width: "260px", height: "38px", fontSize: "12.5px" }}
              />
              <span style={{ fontSize: "12px", color: "#64748B", whiteSpace: "nowrap" }}>
                {filteredVariasi.length} dari {totalVariasiCount} variasi
              </span>
            </div>
          </div>

          {/* Table Variasi dengan Tombol "Detail Unit" */}
          <div style={{ overflowX: "auto", border: "1.5px solid #E2E8F0", borderRadius: "10px" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                {isJual ? (
                  <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", color: "#475569", fontSize: "11px", fontWeight: 700, textTransform: "uppercase" }}>
                    <th style={{ padding: "12px 14px", textAlign: "left" }}>VARIASI / MEREK</th>
                    <th style={{ padding: "12px 14px", textAlign: "left" }}>SPESIFIKASI</th>
                    <th style={{ padding: "12px 14px", textAlign: "left" }}>SKU</th>
                    <th style={{ padding: "12px 14px", textAlign: "left" }}>HARGA JUAL</th>
                    <th style={{ padding: "12px 14px", textAlign: "center" }}>STOK</th>
                    <th style={{ padding: "12px 14px", textAlign: "center" }}>MIN.</th>
                    <th style={{ padding: "12px 14px", textAlign: "center" }}>SATUAN</th>
                    <th style={{ padding: "12px 14px", textAlign: "center" }}>STATUS</th>
                    <th style={{ padding: "12px 14px", textAlign: "right" }}>AKSI</th>
                  </tr>
                ) : (
                  <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", color: "#475569", fontSize: "11px", fontWeight: 700, textTransform: "uppercase" }}>
                    <th style={{ padding: "12px 14px", textAlign: "left" }}>MEREK</th>
                    <th style={{ padding: "12px 14px", textAlign: "left" }}>UKURAN</th>
                    <th style={{ padding: "12px 14px", textAlign: "left" }}>KAPASITAS</th>
                    <th style={{ padding: "12px 14px", textAlign: "left" }}>JENIS</th>
                    <th style={{ padding: "12px 14px", textAlign: "left" }}>HARGA SEWA / HARI</th>
                    <th style={{ padding: "12px 14px", textAlign: "center" }}>UNIT</th>
                    <th style={{ padding: "12px 14px", textAlign: "center" }}>TERSEDIA</th>
                    <th style={{ padding: "12px 14px", textAlign: "center" }}>DISEWA</th>
                    <th style={{ padding: "12px 14px", textAlign: "center" }}>DIBOOKING</th>
                    <th style={{ padding: "12px 14px", textAlign: "center" }}>TIDAK SIAP</th>
                    <th style={{ padding: "12px 14px", textAlign: "left" }}>KODE UNIT</th>
                    <th style={{ padding: "12px 14px", textAlign: "right" }}>AKSI</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {filteredVariasi.map((v, idx) => {
                  const unitTargetId = encodeURIComponent(v.id || `var-${idx}`);

                  if (isJual) {
                    const stokJual = Math.max(0, Number(v.stok) || 0);
                    const minJual = Math.max(0, Number(v.batasStokMin ?? v.stokMinimum ?? barang.stokMinimum ?? 0));
                    const isHabis = stokJual === 0;
                    const isMenipis = !isHabis && minJual > 0 && stokJual <= minJual;
                    const satuanVar = v.satuan || "pcs";
                    const skuVar = v.kodeVariasi || v.sku || barang.kode;

                    return (
                      <tr key={v.id || idx} style={{ borderBottom: idx < filteredVariasi.length - 1 ? "1px solid #F1F5F9" : "none" }}>
                        <td style={{ padding: "12px 14px", fontWeight: 600, color: "#0F172A" }}>
                          {v.merek || v.namaVariasi || "-"}
                        </td>
                        <td style={{ padding: "12px 14px", color: "#475569" }}>
                          {v.spesifikasi || "-"}
                        </td>
                        <td style={{ padding: "12px 14px", color: "#0284C7", fontFamily: "monospace", fontSize: "12px", fontWeight: 600 }}>
                          {skuVar}
                        </td>
                        <td style={{ padding: "12px 14px", fontWeight: 600, color: "#0F172A" }}>
                          Rp {(Number(v.harga) || 0).toLocaleString("id-ID")}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "center", fontWeight: 700, color: "#0F172A" }}>
                          {stokJual}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "center", color: "#64748B", fontWeight: 600 }}>
                          {minJual}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "center", color: "#475569" }}>
                          {satuanVar}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "center" }}>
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
                        <td style={{ padding: "12px 14px", textAlign: "right" }}>
                          <Link
                            href={`${basePath}/${barang.kode}/unit/${unitTargetId}`}
                            className="brg-btn-action"
                            style={{
                              textDecoration: "none",
                              background: "#FFFFFF",
                              border: "1.5px solid #CBD5E1",
                              padding: "6px 12px",
                              borderRadius: "6px",
                              fontWeight: 600,
                              color: "#0F172A",
                              display: "inline-block",
                            }}
                          >
                            Detail Stok
                          </Link>
                        </td>
                      </tr>
                    );
                  }

                  const realUnits = isHydrated ? (unitsMap[v.id] ?? []) : null;
                  const unitTotal = realUnits ? realUnits.length : Number(v.stok) || 0;
                  const unitTersedia = realUnits
                    ? realUnits.filter((u) => u.kondisi === "Tersedia").length
                    : unitTotal > 0
                      ? Math.max(1, Math.round(unitTotal * 0.7))
                      : 0;
                  const unitDisewa = realUnits
                    ? realUnits.filter((u) => u.kondisi === "Disewa").length
                    : unitTotal > 0
                      ? Math.max(0, Math.round(unitTotal * 0.2))
                      : 0;
                  const unitTidakSiap = realUnits
                    ? realUnits.filter(
                        (u) => u.kondisi !== "Tersedia" && u.kondisi !== "Disewa"
                      ).length
                    : Math.max(0, unitTotal - unitTersedia - unitDisewa);
                  const unitDibooking = bookingCountByVarId[v.id] || 0;

                  return (
                    <tr key={v.id || idx} style={{ borderBottom: idx < filteredVariasi.length - 1 ? "1px solid #F1F5F9" : "none" }}>
                      <td style={{ padding: "12px 14px", fontWeight: 600, color: "#0F172A" }}>
                        {v.merek || v.namaVariasi?.split("·")[0]?.trim() || "-"}
                      </td>
                      <td style={{ padding: "12px 14px", color: "#334155" }}>
                        {v.ukuran || v.namaVariasi?.split("·")[1]?.trim() || "-"}
                      </td>
                      <td style={{ padding: "12px 14px", color: "#64748B" }}>
                        {v.kapasitas || "-"}
                      </td>
                      <td style={{ padding: "12px 14px", color: "#64748B" }}>
                        {v.jenisSpec || "-"}
                      </td>
                      <td style={{ padding: "12px 14px", fontWeight: 600, color: "#0F172A" }}>
                        Rp {(Number(v.harga) || 0).toLocaleString("id-ID")}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "center", fontWeight: 700 }}>
                        {unitTotal}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "center", color: "#166534", fontWeight: 600 }}>
                        {unitTersedia}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "center", color: "#0369A1", fontWeight: 600 }}>
                        {unitDisewa}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "center", color: unitDibooking > 0 ? "#7E22CE" : "#94A3B8", fontWeight: 600 }}>
                        {unitDibooking}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "center", color: "#DC2626", fontWeight: 600 }}>
                        {unitTidakSiap}
                      </td>
                      <td style={{ padding: "12px 14px", color: "#0284C7", fontFamily: "monospace", fontSize: "12px" }}>
                        <div>{v.kodeUnitRange || "-"}</div>
                        {v.kodeVariasi && (
                          <div style={{ fontSize: "11px", color: "#64748B", marginTop: "2px" }}>
                            SKU: {v.kodeVariasi}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "right" }}>
                        {/* Tombol "Detail Unit" mengarahkan ke halaman Detail Unit (Gambar 3) */}
                        <Link
                          href={`${basePath}/${barang.kode}/unit/${unitTargetId}`}
                          className="brg-btn-action"
                          style={{
                            textDecoration: "none",
                            background: "#FFFFFF",
                            border: "1.5px solid #CBD5E1",
                            padding: "6px 12px",
                            borderRadius: "6px",
                            fontWeight: 600,
                            color: "#0F172A",
                            display: "inline-block",
                          }}
                        >
                          Detail Unit
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section: Riwayat Pergerakan Stok (Sesuai Gambar 2) */}
        <div className="brg-card" style={{ width: "100%", padding: "26px 30px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
            <span style={{ width: "4px", height: "16px", background: "#0284C7", borderRadius: "2px" }} />
            <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#0F172A", margin: 0 }}>
              Riwayat pergerakan stok
            </h3>
          </div>

          <div style={{ overflowX: "auto", border: "1.5px solid #E2E8F0", borderRadius: "10px" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", color: "#475569", fontSize: "11px", fontWeight: 700, textTransform: "uppercase" }}>
                  <th style={{ padding: "11px 16px", textAlign: "left" }}>WAKTU</th>
                  <th style={{ padding: "11px 16px", textAlign: "left" }}>VARIASI</th>
                  <th style={{ padding: "11px 16px", textAlign: "left" }}>PERUBAHAN</th>
                  <th style={{ padding: "11px 16px", textAlign: "right" }}>OLEH</th>
                </tr>
              </thead>
              <tbody>
                {displayedRiwayatStok.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: "24px 16px", textAlign: "center", color: "#64748B" }}>
                      Belum ada riwayat pergerakan stok untuk produk ini.
                    </td>
                  </tr>
                ) : (
                  displayedRiwayatStok.map((r, idx) => (
                    <tr key={idx} style={{ borderBottom: idx < displayedRiwayatStok.length - 1 ? "1px solid #F1F5F9" : "none" }}>
                      <td style={{ padding: "12px 16px", color: "#64748B" }}>{r.waktu}</td>
                      <td style={{ padding: "12px 16px", fontWeight: 600, color: "#0F172A" }}>{r.variasi}</td>
                      <td style={{ padding: "12px 16px", color: "#166534", fontWeight: 500 }}>{r.perubahan}</td>
                      <td style={{ padding: "12px 16px", textAlign: "right", color: "#475569" }}>{r.oleh}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal Penyesuaian Stok (Khusus Barang Jual) */}
      {isJual && isJualAdjustOpen && (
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
          onClick={() => setIsJualAdjustOpen(false)}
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
                  Penyesuaian Stok Barang Jual
                </h3>
                <span style={{ fontSize: "12px", color: "#64748B", marginTop: "2px", display: "block" }}>
                  {barang.nama} ({barang.kode})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsJualAdjustOpen(false)}
                style={{ background: "transparent", border: "none", fontSize: "20px", color: "#94A3B8", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "16px" }}>
              {jualAdjustError && (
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
                  {jualAdjustError}
                </div>
              )}

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  Pilih Variasi Produk
                </label>
                <select
                  value={jualVarIndex}
                  onChange={(e) => setJualVarIndex(Number(e.target.value))}
                  className="tx-select"
                  style={{ width: "100%", height: "42px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "13px", fontWeight: 600 }}
                >
                  {(barang.variasi || []).map((v, idx) => (
                    <option key={v.id || idx} value={idx}>
                      {v.namaVariasi} · {v.kodeVariasi || v.sku || barang.kode} (Stok: {Number(v.stok) || 0} {v.satuan || satuanDefault})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  Jenis Penyesuaian
                </label>
                <select
                  value={jualAdjustType}
                  onChange={(e) => setJualAdjustType(e.target.value as "tambah" | "kurang" | "penyesuaian")}
                  className="tx-select"
                  style={{ width: "100%", height: "42px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "13px", fontWeight: 600 }}
                >
                  <option value="tambah">🟢 Tambah Stok (Barang Masuk / Pembelian)</option>
                  <option value="kurang">🔴 Kurangi Stok (Barang Rusak / Hilang)</option>
                  <option value="penyesuaian">🔵 Koreksi Opname (Setel Angka Baru)</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  {jualAdjustType === "penyesuaian" ? `Jumlah Stok Baru (${satuanDefault})` : `Jumlah Penyesuaian (${satuanDefault})`}
                </label>
                <input
                  type="number"
                  min={jualAdjustType === "penyesuaian" ? 0 : 1}
                  value={jualAdjustQty}
                  onChange={(e) => setJualAdjustQty(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="tx-input"
                  style={{ width: "100%", height: "40px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "14px", fontWeight: 700 }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  Alasan / Keterangan
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Restok supplier, Barang rusak/kadaluarsa..."
                  value={jualAdjustReason}
                  onChange={(e) => setJualAdjustReason(e.target.value)}
                  className="tx-input"
                  style={{ width: "100%", height: "40px", borderRadius: "8px", border: "1.5px solid #CBD5E1", padding: "0 12px", fontSize: "13px" }}
                />
              </div>
            </div>

            <div style={{ padding: "16px 24px", borderTop: "1px solid #E2E8F0", background: "#F8FAFC", display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setIsJualAdjustOpen(false)}
                className="tx-btn-secondary"
                style={{ padding: "8px 16px", fontSize: "13px", cursor: "pointer" }}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSavingUnit}
                onClick={handleSaveJualAdjustment}
                className="tx-btn-primary"
                style={{ padding: "8px 22px", fontSize: "13px", cursor: isSavingUnit ? "not-allowed" : "pointer", opacity: isSavingUnit ? 0.7 : 1 }}
              >
                {isSavingUnit ? "Menyimpan..." : "Simpan Penyesuaian"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah Unit ke Variasi (Sewa) */}
      {!isJual && isAddUnitOpen && (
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
          onClick={() => setIsAddUnitOpen(false)}
        >
          <div
            style={{
              background: "#FFFFFF",
              borderRadius: "14px",
              width: "100%",
              maxWidth: "500px",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
              border: "1px solid #E2E8F0",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: "20px 24px",
                borderBottom: "1px solid #E2E8F0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0F172A" }}>
                  Tambah Unit ke Variasi
                </h3>
                <span style={{ fontSize: "12px", color: "#64748B", marginTop: "2px", display: "block" }}>
                  Produk: <strong>{barang.nama}</strong> ({barang.kode})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsAddUnitOpen(false)}
                style={{ background: "transparent", border: "none", fontSize: "20px", color: "#94A3B8", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: "24px", display: "flex", flexDirection: "column", gap: "18px" }}>
              {/* Highlight Kode Otomatis */}
              <div
                style={{
                  background: "#F0FDF4",
                  border: "1.5px solid #BBF7D0",
                  borderRadius: "10px",
                  padding: "14px 16px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "#166534", letterSpacing: "0.04em", display: "block" }}>
                    KODE UNIT OTOMATIS BERIKUTNYA
                  </span>
                  <span style={{ fontSize: "18px", fontWeight: 800, color: "#0F172A", fontFamily: "monospace", marginTop: "2px", display: "block" }}>
                    {nextCodePreview.previewText}
                  </span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ fontSize: "11px", color: "#166534", display: "block" }}>
                    Total saat ini
                  </span>
                  <span style={{ fontSize: "14px", fontWeight: 700, color: "#0F172A" }}>
                    {totalUnitCount} unit
                  </span>
                </div>
              </div>

              {/* Pilih Variasi */}
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  Pilih Variasi Produk Target
                </label>
                <select
                  value={selectedVarIndex}
                  onChange={(e) => setSelectedVarIndex(parseInt(e.target.value, 10))}
                  className="tx-select"
                  style={{
                    width: "100%",
                    height: "42px",
                    borderRadius: "8px",
                    border: "1.5px solid #CBD5E1",
                    padding: "0 12px",
                    fontSize: "13px",
                    fontWeight: 600,
                  }}
                >
                  {(barang.variasi || []).map((v, idx) => (
                    <option key={v.id || idx} value={idx}>
                      {v.merek ? `${v.merek} · ${v.ukuran || ""}` : v.namaVariasi} (Stok: {v.stok} unit · {v.kodeUnitRange})
                    </option>
                  ))}
                </select>
              </div>

              {/* Input Jumlah Unit */}
              <div>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#0F172A", marginBottom: "6px" }}>
                  Jumlah Unit yang Ditambahkan
                </label>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <button
                    type="button"
                    onClick={() => setAddQty((q) => Math.max(1, q - 1))}
                    style={{
                      width: "40px",
                      height: "40px",
                      borderRadius: "8px",
                      border: "1.5px solid #CBD5E1",
                      background: "#FFFFFF",
                      fontSize: "18px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={addQty}
                    onChange={(e) => setAddQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="tx-input"
                    style={{
                      flex: 1,
                      height: "40px",
                      textAlign: "center",
                      fontWeight: 700,
                      fontSize: "15px",
                      borderRadius: "8px",
                      border: "1.5px solid #CBD5E1",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setAddQty((q) => q + 1)}
                    style={{
                      width: "40px",
                      height: "40px",
                      borderRadius: "8px",
                      border: "1.5px solid #CBD5E1",
                      background: "#FFFFFF",
                      fontSize: "18px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div
              style={{
                padding: "16px 24px",
                borderTop: "1px solid #E2E8F0",
                background: "#F8FAFC",
                display: "flex",
                justifyContent: "flex-end",
                gap: "10px",
              }}
            >
              <button
                type="button"
                onClick={() => setIsAddUnitOpen(false)}
                className="tx-btn-secondary"
                style={{ padding: "8px 16px", fontSize: "13px", cursor: "pointer" }}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleAddUnits}
                className="tx-btn-primary"
                style={{ padding: "8px 22px", fontSize: "13px", cursor: "pointer" }}
              >
                + Tambah {addQty} Unit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
