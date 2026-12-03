"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import FormPenggunaModal from "./FormPenggunaModal";
import HakAksesKhususModal from "./HakAksesKhususModal";
import { IZIN_KHUSUS_MAP } from "./mockData";
import {
  getPenggunaServerSnapshot,
  getPenggunaSnapshot,
  subscribePengguna,
} from "./penggunaStore";
import { PenggunaRecord, PeranPengguna, StatusAkun } from "./types";
import "./pengguna.css";

export default function DaftarPenggunaContent() {
  const penggunaList = useSyncExternalStore(
    subscribePengguna,
    getPenggunaSnapshot,
    getPenggunaServerSnapshot
  );

  const [query, setQuery] = useState("");
  const [filterPeran, setFilterPeran] = useState<"semua" | PeranPengguna>("semua");
  const [filterStatus, setFilterStatus] = useState<"semua" | StatusAkun>("semua");

  const [formOpen, setFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PenggunaRecord | null>(null);
  const [aksesRecord, setAksesRecord] = useState<PenggunaRecord | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return penggunaList.filter((item) => {
      if (filterPeran !== "semua" && item.peran !== filterPeran) return false;
      if (filterStatus !== "semua" && item.status !== filterStatus) return false;
      if (q) {
        const matchNama = item.namaLengkap.toLowerCase().includes(q);
        const matchUser = item.username.toLowerCase().includes(q);
        if (!matchNama && !matchUser) return false;
      }
      return true;
    });
  }, [penggunaList, query, filterPeran, filterStatus]);

  const hasActiveFilter =
    query.trim() !== "" || filterPeran !== "semua" || filterStatus !== "semua";

  const resetFilters = () => {
    setQuery("");
    setFilterPeran("semua");
    setFilterStatus("semua");
  };

  const openCreateModal = () => {
    setEditingRecord(null);
    setFormOpen(true);
  };

  const openEditModal = (row: PenggunaRecord) => {
    setEditingRecord(row);
    setFormOpen(true);
  };

  return (
    <div className="main">
      <div className="pg-head">
        <div className="pg-head-left">
          <span className="pg-breadcrumb">OWNER / KELOLA PENGGUNA / DAFTAR PENGGUNA</span>
          <h1 className="pg-title">Daftar Pengguna</h1>
          <p className="pg-sub">
            Hanya Owner yang dapat mengelola akun. Tidak ada akun khusus untuk staf persiapan atau
            pencucian.
          </p>
        </div>
        <button type="button" className="btn pri" onClick={openCreateModal}>
          + Tambah akun Admin
        </button>
      </div>

      {feedback && (
        <div className="pg-banner" role="status">
          <span>{feedback}</span>
          <button
            type="button"
            className="pg-banner-close"
            onClick={() => setFeedback(null)}
            aria-label="Tutup notifikasi"
          >
            Tutup
          </button>
        </div>
      )}

      <div className="pg-card">
        <div className="pg-toolbar">
          <div className="pg-filters">
            <input
              type="search"
              className="pg-search"
              placeholder="Cari nama atau nama pengguna"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Cari nama atau nama pengguna"
            />
            <select
              className="pg-select"
              value={filterPeran}
              onChange={(e) => setFilterPeran(e.target.value as "semua" | PeranPengguna)}
              aria-label="Filter peran"
            >
              <option value="semua">Semua peran</option>
              <option value="owner">Owner</option>
              <option value="admin">Admin</option>
            </select>
            <select
              className="pg-select"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as "semua" | StatusAkun)}
              aria-label="Filter status akun"
            >
              <option value="semua">Semua status</option>
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </div>

          <span className="pg-meta">
            Menampilkan {filteredList.length} dari {penggunaList.length} pengguna
          </span>
        </div>

        {filteredList.length === 0 ? (
          <div className="pg-empty">
            <h2 className="pg-empty-title">Tidak ada pengguna yang cocok</h2>
            <p className="pg-empty-sub">
              Coba ubah kata kunci pencarian atau atur ulang filter peran dan status.
            </p>
            {hasActiveFilter && (
              <button type="button" className="btn sm" onClick={resetFilters}>
                Reset filter
              </button>
            )}
          </div>
        ) : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th>NAMA</th>
                  <th>NAMA PENGGUNA</th>
                  <th>PERAN</th>
                  <th>HAK AKSES KHUSUS</th>
                  <th>STATUS</th>
                  <th aria-label="Aksi" />
                </tr>
              </thead>
              <tbody>
                {filteredList.map((row) => {
                  const canSetAkses = row.peran === "admin" && row.status === "aktif";
                  return (
                    <tr key={row.id}>
                      <td>
                        <div className="pg-name-wrap">
                          <span className="pg-name">{row.namaLengkap}</span>
                          {row.perluGantiPassword && (
                            <div className="pg-name-sub">
                              <span className="pg-pill pg-pill-warn">
                                <span className="pg-pill-dot" />
                                Wajib ganti password
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className="pg-username">{row.username}</span>
                      </td>
                      <td>
                        {row.peran === "owner" ? (
                          <span className="pg-pill pg-pill-owner">
                            <span className="pg-pill-dot" />
                            Owner
                          </span>
                        ) : (
                          <span className="pg-pill pg-pill-admin">
                            <span className="pg-pill-dot" />
                            Admin
                          </span>
                        )}
                      </td>
                      <td>
                        {row.peran === "owner" || row.izinKhusus.length === 0 ? (
                          <span className="pg-dash">—</span>
                        ) : (
                          <div className="pg-akses-list">
                            {row.izinKhusus.map((kode) => (
                              <span key={kode} className="pg-pill pg-pill-akses">
                                <span className="pg-pill-dot" />
                                {IZIN_KHUSUS_MAP[kode]?.nama || kode}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        {row.status === "aktif" ? (
                          <span className="pg-pill pg-pill-ok">
                            <span className="pg-pill-dot" />
                            Aktif
                          </span>
                        ) : (
                          <span className="pg-pill pg-pill-er">
                            <span className="pg-pill-dot" />
                            Nonaktif
                          </span>
                        )}
                      </td>
                      <td className="pg-actions-cell">
                        <div className="pg-actions-group">
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => openEditModal(row)}
                          >
                            Ubah
                          </button>
                          {canSetAkses && (
                            <button
                              type="button"
                              className="btn sm"
                              onClick={() => setAksesRecord(row)}
                            >
                              Hak akses
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FormPenggunaModal
        isOpen={formOpen}
        record={editingRecord}
        onClose={() => {
          setFormOpen(false);
          setEditingRecord(null);
        }}
        onSuccess={(msg) => setFeedback(msg)}
      />

      <HakAksesKhususModal
        record={aksesRecord}
        onClose={() => setAksesRecord(null)}
        onSuccess={(msg) => setFeedback(msg)}
      />
    </div>
  );
}
