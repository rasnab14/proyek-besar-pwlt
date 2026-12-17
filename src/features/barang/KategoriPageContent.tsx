"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  deleteKategoriSafeAsync,
  getBarangServerSnapshot,
  getBarangSnapshot,
  getKategoriServerSnapshot,
  getKategoriSnapshot,
  restoreKategoriAsync,
  subscribeBarang,
} from "./barangStore";
import { FormKategoriModal } from "./FormKategoriModal";
import { BarangRecord, KategoriRecord } from "./types";
import "./kategori.css";

interface KategoriPageContentProps {
  role: "admin" | "owner";
}

const LEGACY_KATEGORI_ALIAS: Record<string, string[]> = {
  tas: ["tas & carrier"],
  tidur: ["peralatan tidur"],
  "tas & carrier": ["tas"],
  "peralatan tidur": ["tidur"],
};

function countLinkedBarang(kategoriNama: string, barangList: BarangRecord[]): number {
  const target = kategoriNama.trim().toLowerCase();
  const aliases = LEGACY_KATEGORI_ALIAS[target] || [];
  return barangList.filter((b) => {
    const kat = b.kategori.trim().toLowerCase();
    return kat === target || aliases.includes(kat);
  }).length;
}

function DeleteKategoriModal({
  item,
  linkedCount,
  role,
  onClose,
  onDeleted,
}: {
  item: KategoriRecord;
  linkedCount: number;
  role: "admin" | "owner";
  onClose: () => void;
  onDeleted: (deleted: KategoriRecord) => void;
}) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const isBlocked = linkedCount > 0;
  const [delError, setDelError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (isDeleting) return;
    setDelError(null);
    setIsDeleting(true);
    try {
      const res = await deleteKategoriSafeAsync(item.id, role);
      if (!res.ok) {
        setDelError(res.error || "Gagal menghapus kategori.");
        return;
      }
      onDeleted(res.deleted);
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="kat-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kat-del-title"
      onClick={onClose}
    >
      <div className="kat-modal" onClick={(e) => e.stopPropagation()}>
        <div className="kat-modal-head">
          <div>
            <h2 id="kat-del-title" className="kat-modal-title">
              {isBlocked ? "Kategori Tidak Dapat Dihapus" : "Hapus Kategori Barang"}
            </h2>
            <p className="kat-modal-sub">Kategori: {item.nama}</p>
          </div>
          <button type="button" className="btn sm" onClick={onClose}>
            Tutup
          </button>
        </div>

        <div className="kat-modal-body">
          {delError && <div className="kat-alert-er">{delError}</div>}
          {isBlocked ? (
            <div className="kat-alert-wn">
              Kategori <strong>{item.nama}</strong> saat ini masih dipakai oleh{" "}
              <strong>{linkedCount} produk</strong> di Data Barang. Pindahkan atau ubah kategori
              produk terkait terlebih dahulu sebelum menghapus kategori ini.
            </div>
          ) : (
            <p className="kat-confirm-text">
              Apakah Anda yakin ingin menghapus kategori <strong>{item.nama}</strong>? Kategori ini
              belum digunakan oleh barang mana pun dan masih dapat dikembalikan melalui tombol{" "}
              <strong>Urungkan</strong>.
            </p>
          )}
        </div>

        <div className="kat-modal-foot">
          {isBlocked ? (
            <button type="button" className="btn pri" onClick={onClose}>
              Mengerti
            </button>
          ) : (
            <>
              <button type="button" className="btn" onClick={onClose}>
                Batal
              </button>
              <button type="button" className="btn dng" disabled={isDeleting} onClick={handleConfirmDelete}>
                {isDeleting ? "Menghapus..." : "Ya, hapus"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function KategoriPageContent({ role }: KategoriPageContentProps) {
  const categories = useSyncExternalStore(
    subscribeBarang,
    getKategoriSnapshot,
    getKategoriServerSnapshot
  );
  const barangList = useSyncExternalStore(
    subscribeBarang,
    getBarangSnapshot,
    getBarangServerSnapshot
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<KategoriRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    item: KategoriRecord;
    linkedCount: number;
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    message: string;
    undoItem?: KategoriRecord;
  } | null>(null);

  const rowsWithLiveCount = useMemo(() => {
    return categories.map((cat) => {
      const liveCount = countLinkedBarang(cat.nama, barangList);
      return {
        ...cat,
        displayCount: Math.max(liveCount, cat.jumlahBarang || 0),
        liveLinkedCount: liveCount,
      };
    });
  }, [categories, barangList]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rowsWithLiveCount;
    return rowsWithLiveCount.filter(
      (c) => c.nama.toLowerCase().includes(q) || c.deskripsi.toLowerCase().includes(q)
    );
  }, [rowsWithLiveCount, searchQuery]);

  const handleOpenAdd = () => {
    setEditingItem(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (item: KategoriRecord) => {
    setEditingItem(item);
    setIsFormOpen(true);
  };

  const handleUndoDelete = async () => {
    if (!feedback?.undoItem) return;
    const itemToRestore = feedback.undoItem;
    const res = await restoreKategoriAsync(itemToRestore, role);
    if (!res.ok) {
      setFeedback({
        message: res.error || `Gagal mengembalikan kategori "${itemToRestore.nama}".`,
      });
      return;
    }
    setFeedback({
      message: `Kategori "${itemToRestore.nama}" berhasil dikembalikan.`,
    });
  };

  return (
    <div className="main">
      <div className="kat-head">
        <div className="kat-head-left">
          <span className="kat-breadcrumb">
            {role === "owner" ? "OWNER / DATA BARANG / KATEGORI BARANG" : "DATA BARANG / KATEGORI BARANG"}
          </span>
          <h1 className="kat-title">Kategori Barang</h1>
          <p className="kat-sub">Pengelompokan barang sewa dan barang jual toko.</p>
        </div>

        <button type="button" className="btn pri" onClick={handleOpenAdd}>
          + Tambah kategori
        </button>
      </div>

      {feedback && (
        <div className="kat-banner" role="status">
          <span>{feedback.message}</span>
          <div className="kat-banner-actions">
            {feedback.undoItem && (
              <button type="button" className="btn sm" onClick={handleUndoDelete}>
                Urungkan
              </button>
            )}
            <button
              type="button"
              className="kat-banner-close"
              onClick={() => setFeedback(null)}
              aria-label="Tutup notifikasi"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      <div className="kat-card">
        <div className="kat-toolbar">
          <input
            type="search"
            className="kat-search"
            placeholder="Cari kategori atau deskripsi..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Cari kategori barang"
          />
          <span className="kat-meta">
            Menampilkan {filteredCategories.length} dari {rowsWithLiveCount.length} kategori
          </span>
        </div>

        {filteredCategories.length === 0 ? (
          <div className="kat-empty">
            <h2>Tidak ada kategori yang cocok</h2>
            <p>Coba kata kunci lain atau tambahkan kategori barang baru.</p>
          </div>
        ) : (
          <div className="kat-table-wrap">
            <table className="kat-table">
              <thead>
                <tr>
                  <th>NAMA KATEGORI</th>
                  <th>DESKRIPSI</th>
                  <th>JUMLAH BARANG</th>
                  <th className="kat-actions-cell">AKSI</th>
                </tr>
              </thead>
              <tbody>
                {filteredCategories.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="kat-name">{c.nama}</span>
                    </td>
                    <td>
                      <span className="kat-desc">{c.deskripsi}</span>
                    </td>
                    <td>
                      <span
                        className={`kat-count-pill ${c.displayCount > 0 ? "is-used" : "is-empty"}`}
                      >
                        <span className="kat-dot" />
                        {c.displayCount > 0 ? `${c.displayCount} barang` : "Belum dipakai"}
                      </span>
                    </td>
                    <td className="kat-actions-cell">
                      <div className="kat-actions-group">
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => handleOpenEdit(c)}
                        >
                          Ubah
                        </button>
                        <button
                          type="button"
                          className="btn sm dng"
                          onClick={() =>
                            setDeleteTarget({
                              item: c,
                              linkedCount: c.liveLinkedCount,
                            })
                          }
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FormKategoriModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingItem(null);
        }}
        editingKategori={editingItem}
        role={role}
        onSuccess={(msg) =>
          setFeedback({ message: msg || "Kategori berhasil disimpan." })
        }
      />

      {deleteTarget && (
        <DeleteKategoriModal
          key={deleteTarget.item.id}
          item={deleteTarget.item}
          linkedCount={deleteTarget.linkedCount}
          role={role}
          onClose={() => setDeleteTarget(null)}
          onDeleted={(deleted) =>
            setFeedback({
              message: `Kategori "${deleted.nama}" berhasil dihapus.`,
              undoItem: deleted,
            })
          }
        />
      )}
    </div>
  );
}
