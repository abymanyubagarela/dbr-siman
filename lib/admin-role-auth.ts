import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export const ADMIN_ROLE_SESSION_COOKIE = "dbr_admin_role_session";
export const ADMIN_ROLE_SESSION_TTL_SECONDS = 30 * 60;

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 8;

type LoginAttempt = {
  attempts: number;
  resetAt: number;
  blockedUntil: number;
};

const loginAttempts = new Map<string, LoginAttempt>();

function getSecrets() {
  const password = process.env.ADMIN_ROLE_PASSWORD;
  const sessionSecret = process.env.ADMIN_ROLE_SESSION_SECRET;

  if (
    !password ||
    Buffer.byteLength(password) < 24 ||
    !sessionSecret ||
    Buffer.byteLength(sessionSecret) < 32
  ) {
    return null;
  }

  return { password, sessionSecret };
}

function constantTimeMatch(value: string, expected: string) {
  const valueHash = createHash("sha256").update(value, "utf8").digest();
  const expectedHash = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(valueHash, expectedHash);
}

export function isAdminRoleLoginConfigured() {
  return getSecrets() !== null;
}

export function verifyAdminRoleCredentials(username: string, password: string) {
  const secrets = getSecrets();
  if (!secrets) return false;

  const validUsername = constantTimeMatch(username, "admin");
  const validPassword = constantTimeMatch(password, secrets.password);
  return validUsername && validPassword;
}

function signPayload(payload: string, sessionSecret: string) {
  return createHmac("sha256", sessionSecret).update(payload).digest("base64url");
}

export function createAdminRoleSessionToken() {
  const secrets = getSecrets();
  if (!secrets) throw new Error("Admin role login is not configured");

  const expiresAt = Math.floor(Date.now() / 1000) + ADMIN_ROLE_SESSION_TTL_SECONDS;
  const nonce = randomBytes(18).toString("base64url");
  const payload = `${expiresAt}.${nonce}`;
  return `${payload}.${signPayload(payload, secrets.sessionSecret)}`;
}

export function hasAdminRoleSession(request: NextRequest) {
  const secrets = getSecrets();
  const token = request.cookies.get(ADMIN_ROLE_SESSION_COOKIE)?.value;
  if (!secrets || !token) return false;

  const [expiresAtValue, nonce, signature, ...extra] = token.split(".");
  const expiresAt = Number(expiresAtValue);
  if (
    extra.length > 0 ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= Math.floor(Date.now() / 1000) ||
    !nonce ||
    !signature
  ) {
    return false;
  }

  const payload = `${expiresAtValue}.${nonce}`;
  const expectedSignature = Buffer.from(signPayload(payload, secrets.sessionSecret), "base64url");
  const suppliedSignature = Buffer.from(signature, "base64url");
  return (
    suppliedSignature.length === expectedSignature.length &&
    timingSafeEqual(suppliedSignature, expectedSignature)
  );
}

export function isSameOriginMutation(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    const originUrl = new URL(origin);
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const expectedHost = forwardedHost || request.headers.get("host");
    const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const expectedProtocol = forwardedProtocol
      ? `${forwardedProtocol.toLowerCase()}:`
      : request.nextUrl.protocol;

    return expectedHost
      ? originUrl.host.toLowerCase() === expectedHost.toLowerCase() && originUrl.protocol === expectedProtocol
      : originUrl.origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}

export function getLoginRateLimitKey(request: NextRequest) {
  const forwardedAddress = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realAddress = request.headers.get("x-real-ip")?.trim();
  return (forwardedAddress || realAddress || "unknown").slice(0, 120);
}

export function getLoginRetryAfterSeconds(key: string) {
  const attempt = loginAttempts.get(key);
  if (!attempt) return 0;

  const now = Date.now();
  if (now >= attempt.resetAt) {
    loginAttempts.delete(key);
    return 0;
  }

  return attempt.blockedUntil > now ? Math.ceil((attempt.blockedUntil - now) / 1000) : 0;
}

export function recordAdminLoginFailure(key: string) {
  const now = Date.now();
  let attempt = loginAttempts.get(key);

  if (!attempt || now >= attempt.resetAt) {
    attempt = { attempts: 0, resetAt: now + LOGIN_WINDOW_MS, blockedUntil: 0 };
  }

  attempt.attempts += 1;
  if (attempt.attempts >= MAX_LOGIN_ATTEMPTS) {
    attempt.blockedUntil = now + LOGIN_WINDOW_MS;
    attempt.resetAt = attempt.blockedUntil;
  }
  loginAttempts.set(key, attempt);

  if (loginAttempts.size > 5000) {
    for (const [address, record] of loginAttempts) {
      if (now >= record.resetAt) loginAttempts.delete(address);
    }
  }

  return getLoginRetryAfterSeconds(key);
}

export function clearAdminLoginFailures(key: string) {
  loginAttempts.delete(key);
}
