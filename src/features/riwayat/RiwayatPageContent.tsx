// src/features/riwayat/RiwayatPageContent.tsx
"use client";

import React, { useState, useMemo, useSyncExternalStore } from "react";
import { getTodayIso } from "@/features/laporan/keuanganEngine";
import { JenisAktivitas, RiwayatAktivitasRecord } from "./types";
import {
  subscribeRiwayat,
  getRiwayatSnapshot,
  getRiwayatServerSnapshot,
} from "./riwayatStore";
import { DetailRiwayatModal } from "./DetailRiwayatModal";
import "./riwayat.css";

interface RiwayatPageContentProps {
  role: "admin" | "owner";
}

type PeriodeFilterKey = "semua" | "hari_ini" | "7_hari" | "bulan_ini" | "bulan_lalu" | "kustom";

function shiftIsoDays(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate()
  ).padStart(2, "0")}`;
}

function getPreviousMonthIso(monthIso: string): string {
  const [y, m] = monthIso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 2, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

export const JENIS_AKTIVITAS_LABEL: Record<JenisAktivitas, string> = {
  tambah: "Tambah",
  ubah: "Ubah",
  ubah_status: "Ubah status",
  ubah_kondisi: "Ubah kondisi",
  pembatalan: "Pembatalan",
  hapus: "Hapus",
  login: "Login",
  logout: "Logout",
};

export function RiwayatPageContent({ role }: RiwayatPageContentProps) {
  const riwayatList = useSyncExternalStore(
    subscribeRiwayat,
    getRiwayatSnapshot,
    getRiwayatServerSnapshot
  );

  const todayIso = useMemo(() => getTodayIso(), []);
  const sevenDaysAgoIso = useMemo(() => shiftIsoDays(todayIso, -6), [todayIso]);
  const currentMonthIso = todayIso.slice(0, 7);
  const prevMonthIso = useMemo(() => getPreviousMonthIso(currentMonthIso), [currentMonthIso]);

  const [penggunaFilter, setPenggunaFilter] = useState<string>("semua");
  const [aktivitasFilter, setAktivitasFilter] = useState<string>("semua");
  const [periodeFilter, setPeriodeFilter] = useState<PeriodeFilterKey>("semua");
  const [customStart, setCustomStart] = useState<string>(sevenDaysAgoIso);
  const [customEnd, setCustomEnd] = useState<string>(todayIso);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [selectedRecord, setSelectedRecord] = useState<RiwayatAktivitasRecord | null>(null);
  const itemsPerPage = 5;

  // Admin hanya melihat riwayat operasional peran Admin; Owner melihat semua (Owner + Admin)
  const roleScopedList = useMemo(() => {
    if (role === "admin") {
      return riwayatList.filter((r) => r.penggunaPeran !== "owner");
    }
    return riwayatList;
  }, [riwayatList, role]);

  const penggunaOptions = useMemo(() => {
    const names = new Set<string>();
    roleScopedList.forEach((r) => names.add(r.penggunaNama));
    return Array.from(names);
  }, [roleScopedList]);

  const isCustomInvalid =
    periodeFilter === "kustom" && Boolean(customStart && customEnd && customEnd < customStart);

  const filteredList = useMemo(() => {
    if (isCustomInvalid) return [];
    const q = searchQuery.trim().toLowerCase();

    return roleScopedList.filter((item) => {
      if (penggunaFilter !== "semua" && item.penggunaNama !== penggunaFilter) {
        return false;
      }
      if (aktivitasFilter !== "semua" && item.jenis !== aktivitasFilter) {
        return false;
      }

      if (periodeFilter === "hari_ini") {
        if (item.tanggalIso !== todayIso) return false;
      } else if (periodeFilter === "7_hari") {
        if (item.tanggalIso < sevenDaysAgoIso || item.tanggalIso > todayIso) return false;
      } else if (periodeFilter === "bulan_ini") {
        if (item.tanggalIso.slice(0, 7) !== currentMonthIso) return false;
      } else if (periodeFilter === "bulan_lalu") {
        if (item.tanggalIso.slice(0, 7) !== prevMonthIso) return false;
      } else if (periodeFilter === "kustom") {
        if (customStart && item.tanggalIso < customStart) return false;
        if (customEnd && item.tanggalIso > customEnd) return false;
      }

      if (q) {
        const matchUser = item.penggunaNama.toLowerCase().includes(q);
        const matchCode = item.dataTerkaitKode.toLowerCase().includes(q);
        const matchKet = item.keterangan.toLowerCase().includes(q);
        const matchAlasan = (item.alasan || "").toLowerCase().includes(q);
        const matchEntitas = item.entitasLabel.toLowerCase().includes(q);
        if (!matchUser && !matchCode && !matchKet && !matchAlasan && !matchEntitas) {
          return false;
        }
      }

      return true;
    });
  }, [
    roleScopedList,
    penggunaFilter,
    aktivitasFilter,
    periodeFilter,
    customStart,
    customEnd,
    searchQuery,
    isCustomInvalid,
    todayIso,
    sevenDaysAgoIso,
    currentMonthIso,
    prevMonthIso,
  ]);

  const totalPages = Math.ceil(filteredList.length / itemsPerPage);
  const safePage = totalPages === 0 ? 1 : Math.min(currentPage, totalPages);

  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * itemsPerPage;
    return filteredList.slice(start, start + itemsPerPage);
  }, [filteredList, safePage]);

  const startNum = filteredList.length === 0 ? 0 : (safePage - 1) * itemsPerPage + 1;
  const endNum = Math.min(safePage * itemsPerPage, filteredList.length);

  const handleResetFilters = () => {
    setPenggunaFilter("semua");
    setAktivitasFilter("semua");
    setPeriodeFilter("semua");
    setSearchQuery("");
    setCurrentPage(1);
  };

  return (
    <div className="main">
      <div className="rwy-page">
        {/* Header */}
        <div className="rwy-header">
          <div>
            <span className="rwy-badge">RIWAYAT AKTIVITAS</span>
            <h1 className="rwy-title">Riwayat Aktivitas</h1>
            <p className="rwy-subtitle">
              {role === "owner"
                ? "Catatan seluruh aktivitas pengguna (Owner dan Admin). Hanya dapat dilihat, tidak dapat diubah atau dihapus."
                : "Catatan aktivitas operasional Admin. Hanya dapat dilihat, tidak dapat diubah atau dihapus."}
            </p>
          </div>
        </div>

        {/* Main Table Card */}
        <div className="rwy-card">
          {/* Filter Bar */}
          <div className="rwy-filters">
            <select
              className="rwy-select"
              value={penggunaFilter}
              onChange={(e) => {
                setPenggunaFilter(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter pengguna"
            >
              <option value="semua">Semua pengguna</option>
              {penggunaOptions.map((nama) => (
                <option key={nama} value={nama}>
                  {nama}
                </option>
              ))}
            </select>

            <select
              className="rwy-select"
              value={aktivitasFilter}
              onChange={(e) => {
                setAktivitasFilter(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter jenis aktivitas"
            >
              <option value="semua">Semua aktivitas</option>
              {(Object.keys(JENIS_AKTIVITAS_LABEL) as JenisAktivitas[]).map((key) => (
                <option key={key} value={key}>
                  {JENIS_AKTIVITAS_LABEL[key]}
                </option>
              ))}
            </select>

            <select
              className="rwy-select"
              value={periodeFilter}
              onChange={(e) => {
                setPeriodeFilter(e.target.value as PeriodeFilterKey);
                setCurrentPage(1);
              }}
              aria-label="Filter periode"
            >
              <option value="semua">Semua periode</option>
              <option value="hari_ini">Hari ini</option>
              <option value="7_hari">7 hari terakhir</option>
              <option value="bulan_ini">Bulan ini</option>
              <option value="bulan_lalu">Bulan lalu</option>
              <option value="kustom">Rentang kustom</option>
            </select>

            {periodeFilter === "kustom" && (
              <>
                <input
                  type="date"
                  className="rwy-date-input"
                  value={customStart}
                  onChange={(e) => {
                    setCustomStart(e.target.value);
                    setCurrentPage(1);
                  }}
                />
                <span style={{ fontSize: "12.5px", color: "var(--n600)" }}>s.d.</span>
                <input
                  type="date"
                  className="rwy-date-input"
                  value={customEnd}
                  onChange={(e) => {
                    setCustomEnd(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </>
            )}

            <input
              type="text"
              className="rwy-input"
              placeholder="Cari kode data, pengguna, atau keterangan..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          {isCustomInvalid && (
            <div className="rwy-error-inline">
              Tanggal akhir periode tidak boleh lebih awal dari tanggal mulai.
            </div>
          )}

          {/* Table */}
          <div className="rwy-table-wrap">
            {paginatedRows.length === 0 ? (
              <div className="rwy-empty">
                <p style={{ margin: 0, fontSize: "14px" }}>
                  Tidak ada catatan aktivitas yang sesuai dengan filter saat ini.
                </p>
                <button type="button" className="btn sm" onClick={handleResetFilters}>
                  Reset filter
                </button>
              </div>
            ) : (
              <table className="rwy-table">
                <thead>
                  <tr>
                    <th>WAKTU</th>
                    <th>PENGGUNA</th>
                    <th>AKTIVITAS</th>
                    <th>DATA TERKAIT</th>
                    <th>KETERANGAN</th>
                    <th className="rwy-th-act"></th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((item) => (
                    <tr key={item.id}>
                      <td className="rwy-time">{item.waktuDisplay}</td>
                      <td>{item.penggunaNama}</td>
                      <td>
                        <span className={`rwy-pill ${item.jenis}`}>
                          <span className="rwy-pill-dot" />
                          {JENIS_AKTIVITAS_LABEL[item.jenis]}
                        </span>
                      </td>
                      <td>
                        {item.dataTerkaitKode && item.dataTerkaitKode !== "—" ? (
                          <span className="rwy-ref-code">{item.dataTerkaitKode}</span>
                        ) : (
                          <span className="rwy-ref-empty">—</span>
                        )}
                      </td>
                      <td>{item.keterangan}</td>
                      <td className="rwy-td-act">
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => setSelectedRecord(item)}
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Pagination Footer */}
          <div className="rwy-pagination">
            <span>
              Menampilkan {startNum}-{endNum} dari {filteredList.length} aktivitas
            </span>
            <div className="rwy-page-btns">
              <button
                type="button"
                className="btn sm"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              >
                Sebelumnya
              </button>
              <button
                type="button"
                className="btn sm"
                disabled={safePage >= totalPages || totalPages === 0}
                onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
              >
                Berikutnya
              </button>
            </div>
          </div>
        </div>
      </div>

      <DetailRiwayatModal
        record={selectedRecord}
        role={role}
        jenisLabelMap={JENIS_AKTIVITAS_LABEL}
        onClose={() => setSelectedRecord(null)}
      />
    </div>
  );
}
