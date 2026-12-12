import { NextRequest, NextResponse } from "next/server";
import { hasAdminRoleSession, isSameOriginMutation } from "@/lib/admin-role-auth";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type InventoryRole = "admin" | "staff" | "none";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!hasAdminRoleSession(request)) return json({ error: "Akses admin diperlukan." }, 401);
  if (!isSameOriginMutation(request)) return json({ error: "Permintaan ditolak." }, 403);

  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: "Pengguna tidak ditemukan." }, 404);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Format permintaan tidak valid." }, 400);
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !Object.prototype.hasOwnProperty.call(body, "role")
  ) {
    return json({ error: "Format permintaan tidak valid." }, 400);
  }

  const role = (body as { role?: unknown }).role;
  if (role !== "admin" && role !== "staff" && role !== "none") {
    return json({ error: "Peran tidak valid." }, 400);
  }

  try {
    const supabaseAdmin = getSupabaseAdminClient();
    const { data, error: userError } = await supabaseAdmin.auth.admin.getUserById(id);
    if (userError || !data.user) return json({ error: "Pengguna tidak ditemukan." }, 404);

    const appMetadata = { ...(data.user.app_metadata ?? {}) };
    if (role === "none") {
      delete appMetadata.inventory_role;
    } else {
      appMetadata.inventory_role = role satisfies Exclude<InventoryRole, "none">;
    }

    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(id, {
      app_metadata: appMetadata,
    });
    if (updateError) return json({ error: "Peran pengguna tidak dapat diperbarui." }, 502);

    return json({ id, role: role as InventoryRole });
  } catch {
    return json({ error: "Peran pengguna tidak dapat diperbarui." }, 500);
  }
}
