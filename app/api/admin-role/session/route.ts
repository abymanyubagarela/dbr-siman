import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_ROLE_SESSION_COOKIE,
  ADMIN_ROLE_SESSION_TTL_SECONDS,
  clearAdminLoginFailures,
  createAdminRoleSessionToken,
  getLoginRateLimitKey,
  getLoginRetryAfterSeconds,
  hasAdminRoleSession,
  isAdminRoleLoginConfigured,
  isSameOriginMutation,
  recordAdminLoginFailure,
  verifyAdminRoleCredentials,
} from "@/lib/admin-role-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(data: unknown, status = 200, headers?: HeadersInit) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

function isExactObject(value: unknown, keys: string[]): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const objectKeys = Object.keys(value);
  return objectKeys.length === keys.length && keys.every((key) => objectKeys.includes(key));
}

export async function GET(request: NextRequest) {
  return json({ authenticated: hasAdminRoleSession(request) });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) return json({ error: "Permintaan ditolak." }, 403);
  if (!isAdminRoleLoginConfigured()) {
    return json({ error: "Login admin belum dikonfigurasi dengan aman." }, 503);
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 4096) return json({ error: "Permintaan terlalu besar." }, 413);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Format permintaan tidak valid." }, 400);
  }

  if (!isExactObject(body, ["username", "password"])) {
    return json({ error: "Format permintaan tidak valid." }, 400);
  }

  const { username, password } = body;
  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    username.length > 64 ||
    password.length > 256
  ) {
    return json({ error: "Format permintaan tidak valid." }, 400);
  }

  const rateLimitKey = getLoginRateLimitKey(request);
  const currentRetryAfter = getLoginRetryAfterSeconds(rateLimitKey);
  if (currentRetryAfter > 0) {
    return json({ error: "Terlalu banyak percobaan. Coba lagi nanti." }, 429, {
      "Retry-After": String(currentRetryAfter),
    });
  }

  if (!verifyAdminRoleCredentials(username, password)) {
    const retryAfter = recordAdminLoginFailure(rateLimitKey);
    return retryAfter > 0
      ? json({ error: "Terlalu banyak percobaan. Coba lagi nanti." }, 429, {
          "Retry-After": String(retryAfter),
        })
      : json({ error: "Username atau password tidak cocok." }, 401);
  }

  clearAdminLoginFailures(rateLimitKey);
  const response = json({ authenticated: true });
  response.cookies.set(ADMIN_ROLE_SESSION_COOKIE, createAdminRoleSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" || request.nextUrl.protocol === "https:",
    sameSite: "strict",
    path: "/api/admin-role",
    maxAge: ADMIN_ROLE_SESSION_TTL_SECONDS,
    priority: "high",
  });
  return response;
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginMutation(request)) return json({ error: "Permintaan ditolak." }, 403);

  const response = json({ authenticated: false });
  response.cookies.set(ADMIN_ROLE_SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" || request.nextUrl.protocol === "https:",
    sameSite: "strict",
    path: "/api/admin-role",
    maxAge: 0,
    expires: new Date(0),
  });
  return response;
}
