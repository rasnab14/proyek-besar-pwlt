import { requireAuth } from "@/server/auth/guards";
import { handleApiError, ok } from "@/server/http/response";

export async function GET() {
  try {
    const ctx = await requireAuth({ allowPasswordChangePending: true });
    return ok({
      penggunaId: ctx.penggunaId,
      namaLengkap: ctx.namaLengkap,
      username: ctx.username,
      email: ctx.email,
      role: ctx.role,
      status: ctx.status,
      perluGantiPassword: ctx.perluGantiPassword,
      izinKhusus: ctx.izinKhusus,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
