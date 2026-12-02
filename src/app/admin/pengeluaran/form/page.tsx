// src/app/admin/pengeluaran/form/page.tsx
import { Suspense } from "react";
import { FormPengeluaranContent } from "@/features/pengeluaran";

export default function AdminFormPengeluaranPage() {
  return (
    <Suspense fallback={<div className="main">Memuat formulir pengeluaran...</div>}>
      <FormPengeluaranContent role="admin" />
    </Suspense>
  );
}
