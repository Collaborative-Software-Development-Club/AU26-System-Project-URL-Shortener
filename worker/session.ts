// Helper functions related to session management

import { env } from "cloudflare:workers"
import type { Context } from "hono"
import { deleteCookie, getCookie, getSignedCookie, setCookie, setSignedCookie } from "hono/cookie"
import type { Env } from "./types.ts"


export const setSessionCookies = async (c: Context<Env>, userId: number) => {
  await setSignedCookie( // This cookie provides proof that the user is logged in.
    c,
    "session", // Cookie name
    JSON.stringify({ // Cookie value
      userId,
      expiration: Math.floor(Date.now() / 1000) + 2592000 // 30 days expiration
    }),
    Uint8Array.fromBase64(c.env.KEY), // Secret for signing
    { // Cookie options
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
      maxAge: 31536000, // 1 year (session will expire long before then)
      prefix: "host"
    }
  )
}


export const clearSessionCookies = (c: Context) => {
  deleteCookie(
    c,
    "session", // Cookie name
    { // Cookie options
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
      prefix: "host"
    }
  )
}


export const key = await crypto.subtle.importKey(
  "raw",
  Uint8Array.fromBase64(env.KEY),
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["sign", "verify"]
)


export async function getSessionUserId(c: Context<Env>): Promise<number | null> {
  // Get session cookie (Hono handles validation)
  const sessionCookie = await getSignedCookie(c, Uint8Array.fromBase64(c.env.KEY), 'session', 'host')
  if (!sessionCookie) return null
  
  const { userId, expiration }: { userId: number, expiration: number } = JSON.parse(sessionCookie) // We don't have to validate JSON because it could not have been modified by the user
  if (expiration < Date.now() / 1000) return null
  return userId
}

const browserCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "Strict",
  path: "/",
  prefix: "host"
} as const

export function getBrowserToken(c: Context<Env>): string | null {
  return getCookie(c, "browser", "host") || null
}

export function ensureBrowserToken(c: Context<Env>): string {
  const existing = getBrowserToken(c)
  if (existing) return existing
  const token = crypto.randomUUID()
  setCookie(c, "browser", token, {
    ...browserCookieOptions, maxAge: 31536000 // 1 year, enforced by the browser
  })
  return token
}

export function clearBrowserCookie(c: Context<Env>) {
  deleteCookie(c, "browser", browserCookieOptions)
}
