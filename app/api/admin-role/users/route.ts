import { NextRequest, NextResponse } from "next/server";
import { hasAdminRoleSession } from "@/lib/admin-role-auth";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

type InventoryRole = "admin" | "staff" | "none";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest) {
  if (!hasAdminRoleSession(request)) return json({ error: "Akses admin diperlukan." }, 401);

  const page = Number(request.nextUrl.searchParams.get("page") ?? "1");
  if (!Number.isInteger(page) || page < 1 || page > 10000) {
    return json({ error: "Halaman tidak valid." }, 400);
  }

  try {
    const { data, error } = await getSupabaseAdminClient().auth.admin.listUsers({
      page,
      perPage: PAGE_SIZE,
    });

    if (error) return json({ error: "Daftar pengguna tidak dapat dimuat." }, 502);

    const users = data.users.map((user) => {
      const storedRole = user.app_metadata?.inventory_role;
      const role: InventoryRole = storedRole === "admin" || storedRole === "staff" ? storedRole : "none";
      return {
        id: user.id,
        email: user.email ?? "",
        role,
        createdAt: user.created_at,
        lastSignInAt: user.last_sign_in_at ?? null,
      };
    });

    return json({ users, page, hasMore: users.length === PAGE_SIZE });
  } catch {
    return json({ error: "Daftar pengguna tidak dapat dimuat." }, 500);
  }
}
