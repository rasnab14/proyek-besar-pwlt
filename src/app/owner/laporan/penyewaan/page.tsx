import { Suspense } from "react";
import { LaporanPenyewaanContent } from "@/features/laporan";

export default function OwnerLaporanPenyewaanPage() {
  return (
    <Suspense fallback={<div className="main" />}>
      <LaporanPenyewaanContent />
    </Suspense>
  );
}
