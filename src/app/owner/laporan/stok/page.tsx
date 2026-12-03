import { Suspense } from "react";
import { LaporanStokContent } from "@/features/laporan";

export default function OwnerLaporanStokPage() {
  return (
    <Suspense fallback={<div className="main" />}>
      <LaporanStokContent />
    </Suspense>
  );
}
