import { Hono } from "hono"
import type { Env } from "../types.ts"
import { HTTPException } from "hono/http-exception"
import { clearBrowserCookie, clearSessionCookies, getBrowserToken, getSessionUserId, key, setSessionCookies } from "../session.ts"
import { zValidator } from "@hono/zod-validator"
import { ChangePasswordRequestSchema, CreateAccountRequestSchema, HashInformationQuerySchema, LoginRequestSchema } from "../../shared/schema.ts"

const auth = new Hono<Env>()
  .get("/account", async (c) => {
    c.header("Cache-Control", "no-store")
    const userId = await getSessionUserId(c)
    if (userId === null) throw new HTTPException(401)
    const account = await c.env.DB.prepare("SELECT username, salt FROM users WHERE id = ?")
      .bind(userId).first<{ username: string, salt: string }>()
    if (!account) throw new HTTPException(401)
    return c.json(account)
  })
  .post("/change-password", zValidator("json", ChangePasswordRequestSchema), async (c) => {
    const userId = await getSessionUserId(c)
    if (userId === null) return c.body(null, 401)
    const request = c.req.valid("json")
    const account = await c.env.DB.prepare("SELECT hash FROM users WHERE id = ?")
      .bind(userId).first<{ hash: number[] }>()
    if (!account) return c.body(null, 401)
    const oldHash = new Uint8Array(account.hash)
    if (!await crypto.subtle.verify("HMAC", key, oldHash, request.currentHash)) {
      return c.json({ error: "Current password is incorrect" }, 403)
    }
    const hash = new Uint8Array(await crypto.subtle.sign("HMAC", key, request.hash))
    // Only update if the credentials have not changed since verification.
    const result = await c.env.DB.prepare("UPDATE users SET hash = ?, salt = ? WHERE id = ? AND hash = ?")
      .bind(hash, request.salt, userId, oldHash).run()
    if (result.meta.changes === 0) return c.json({ error: "Password changed elsewhere. Please try again." }, 409)
    return c.body(null, 204)
  })
  .get("/hash-information", zValidator('query', HashInformationQuerySchema), async (c) => {
    const { username } = c.req.valid('query');
    // Get salt from database
    const dbResponse = await c.env.DB
      .prepare("SELECT salt FROM users WHERE username = ?")
      .bind(username)
      .first<{ salt: string }>()
    if (dbResponse === null) throw new HTTPException(404)

    return c.json({ salt: dbResponse.salt })
  })
  .post("/login", zValidator('json', LoginRequestSchema), async (c) => {
    // Process user input
    const request = c.req.valid('json');

    // Get sha256 hash, id from database
    const dbResponse = await c.env.DB
      .prepare("SELECT id, hash FROM users WHERE username = ?")
      .bind(request.username)
      .first<{ id: number, hash: number[] }>()
    if (dbResponse === null) throw new HTTPException(401)

    if (
      !await crypto.subtle.verify(
        "HMAC",
        key,
        new Uint8Array(dbResponse.hash),
        request.hash
      )
    ) throw new HTTPException(401)

    // Authentication granted
    await setSessionCookies(c, dbResponse.id)
    return c.body(null, 204)
  })


  .post("/create-account", zValidator('json', CreateAccountRequestSchema), async (c) => {
    // Process user input
    const request = c.req.valid('json');
    // Create HMAC-SHA256 hash
    const hashBits = await crypto.subtle.sign(
      "HMAC",
      key,
      request.hash
    )

    const token = getBrowserToken(c)
    const statements = [c.env.DB
      .prepare("INSERT INTO users (username, hash, salt) VALUES (?, ?, ?) RETURNING id")
      .bind(request.username, new Uint8Array(hashBits), request.salt)]
    if (token) {
      statements.push(
        c.env.DB.prepare(`UPDATE links SET owner = (SELECT id FROM users WHERE username = ?), browser_token = NULL
          WHERE browser_token = ? AND owner IS NULL`)
          .bind(request.username, token)
      )
    }
    let results
    try {
      results = await c.env.DB.batch<{ id: number }>(statements)
    } catch (error) {
      if (error instanceof Error && error.message.includes("UNIQUE constraint failed: users.username")) {
        return c.json({ error: "Username already taken" }, 409)
      }
      throw error
    }
    const userId = results[0]!.results[0]!.id

    // Success
    await setSessionCookies(c, userId)
    clearBrowserCookie(c)
    return c.body(null, 204)
  })


  .post("/logout", (c) => {
    clearSessionCookies(c)
    return c.body(null, 204)
  })

  .get("/session", async (c) => {
    c.header('Cache-Control', 'no-store')
    const userId = await getSessionUserId(c)

    return c.json({
      id: userId
    })
  })

export default auth
