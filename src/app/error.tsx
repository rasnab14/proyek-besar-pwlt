"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Application error:", error);
  }, [error]);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        backgroundColor: "var(--bg, #F3F8FB)",
      }}
    >
      <div
        className="card"
        style={{
          maxWidth: "480px",
          width: "100%",
          padding: "36px 32px",
          textAlign: "center",
          borderRadius: "16px",
        }}
      >
        <div
          style={{
            display: "inline-flex",
            padding: "4px 12px",
            borderRadius: "9999px",
            backgroundColor: "var(--st-er-bg, #FDE7E7)",
            color: "var(--st-er-t, #991B1B)",
            fontSize: "12px",
            fontWeight: 700,
            letterSpacing: "0.05em",
            marginBottom: "14px",
          }}
        >
          TERJADI KESALAHAN
        </div>
        <h1
          style={{
            fontSize: "22px",
            fontWeight: 700,
            color: "var(--k, #0A0A0A)",
            margin: "0 0 10px",
          }}
        >
          Halaman Gagal Dimuat
        </h1>
        <p
          style={{
            fontSize: "14px",
            color: "var(--n600, #525252)",
            margin: "0 0 24px",
            lineHeight: 1.6,
          }}
        >
          Terjadi gangguan saat memproses tampilan. Silakan coba muat ulang atau kembali ke beranda.
        </p>
        <div
          style={{
            display: "flex",
            gap: "12px",
            justifyContent: "center",
            flexWrap: "wrap",
          }}
        >
          <button type="button" onClick={() => reset()} className="btn pri">
            Coba Lagi
          </button>
          <Link
            href="/login"
            className="btn"
            style={{
              textDecoration: "none",
            }}
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    </div>
  );
}
