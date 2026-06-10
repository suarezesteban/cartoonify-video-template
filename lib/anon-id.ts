import { cookies } from "next/headers"
import { randomUUID } from "node:crypto"

// This template has no login. To still scope "your videos" per browser (and
// keep shareable /{uuid} links working), every visitor gets a random anonymous
// id stored in an httpOnly cookie. That id is used everywhere the app used to
// use the signed-in user's id.

const ANON_COOKIE = "cartoonify_anon_id"
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Read the anon id WITHOUT creating one. Returns null if absent/malformed.
 * Safe to call from Server Components (it never writes a cookie).
 */
export async function getAnonId(): Promise<string | null> {
  const store = await cookies()
  const value = store.get(ANON_COOKIE)?.value
  return value && UUID_RE.test(value) ? value : null
}

/**
 * Read-or-create the anon id, setting the cookie when missing.
 * MUST be called from a Route Handler or Server Action — Next.js throws if a
 * cookie is written during a Server Component render. The cookie is minted on
 * first page load by GET /api/auth/session, so it almost always already exists.
 */
export async function getOrCreateAnonId(): Promise<string> {
  const store = await cookies()
  const existing = store.get(ANON_COOKIE)?.value
  if (existing && UUID_RE.test(existing)) return existing

  const id = randomUUID()
  store.set(ANON_COOKIE, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365, // 1 year
    path: "/",
  })
  return id
}

/** Public base URL for share links + optional email links. */
export function getBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`
  return "http://localhost:3000"
}
