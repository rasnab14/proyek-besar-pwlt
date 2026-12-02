import Link from "next/link";

export default function NotFound() {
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
          maxWidth: "460px",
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
            backgroundColor: "var(--acc-s, #E0F2FE)",
            color: "var(--acc-t, #0369A1)",
            fontSize: "12px",
            fontWeight: 700,
            letterSpacing: "0.05em",
            marginBottom: "14px",
          }}
        >
          404 • HALAMAN TIDAK DITEMUKAN
        </div>
        <h1
          style={{
            fontSize: "22px",
            fontWeight: 700,
            color: "var(--k, #0A0A0A)",
            margin: "0 0 10px",
          }}
        >
          Halaman Tidak Tersedia
        </h1>
        <p
          style={{
            fontSize: "14px",
            color: "var(--n600, #525252)",
            margin: "0 0 24px",
            lineHeight: 1.6,
          }}
        >
          Alamat halaman yang Anda buka tidak ditemukan atau sudah dipindahkan.
        </p>
        <Link
          href="/login"
          className="btn pri"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            textDecoration: "none",
          }}
        >
          Kembali ke Halaman Masuk
        </Link>
      </div>
    </div>
  );
}
