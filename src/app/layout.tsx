import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#0D1117",
};

export const metadata: Metadata = {
  title: {
    default: "19 Summit — Rental & Store",
    template: "%s | 19 Summit",
  },
  description: "Sistem manajemen rental dan penjualan perlengkapan outdoor 19 Summit Adventure",
  icons: {
    icon: [
      { url: "/logo-19summit.jpg", type: "image/jpeg" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    shortcut: "/logo-19summit.jpg",
    apple: "/logo-19summit.jpg",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
