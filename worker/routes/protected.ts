import { Hono } from "hono"
import type { Env } from "../types.ts"
import { getSessionUserId } from "../session.ts"
import { HTTPException } from "hono/http-exception"
import { zValidator } from "@hono/zod-validator"
import { UpdateDescriptionSchema, UrlsQuerySchema } from "../../shared/schema.ts"

type LinkRow = {
  url: string
  code: string | null
  description: string | null
  create_time: number
}

const protectedRoutes = new Hono<Env>()

  .use('*', async (c, next) => {
    // Validate session and set username
    const userId = await getSessionUserId(c)
    if (userId === null) throw new HTTPException(401)
    c.set("userId", userId)
    await next()
  })

  .get("/urls", zValidator("query", UrlsQuerySchema), async (c) => {
    
    const { page } = c.req.valid("query"); 

    const result = await c.env.DB
      .prepare("SELECT url, code, description, create_time FROM links WHERE owner = ? ORDER BY create_time DESC LIMIT 50 OFFSET ?")
      .bind(c.get("userId"), page * 50)
      .all<LinkRow>()

    return c.json({ urls: result.results })
  })


  .patch("/urls/:code", zValidator("json", UpdateDescriptionSchema), async (c) => {
    const { description } = c.req.valid("json")
    const result = await c.env.DB
      .prepare("UPDATE links SET description = ? WHERE code = ? AND owner = ?")
      .bind(description, c.req.param("code"), c.get("userId"))
      .run()

    if (result.meta.changes === 0) {
      return c.json({ error: "URL not found" }, 404)
    }

    return c.body(null, 204)
  })


.delete("/urls/:code", async (c) => {
  const result = await c.env.DB
    .prepare("DELETE from links WHERE code = ? AND owner = ?")
    .bind(c.req.param("code"), c.get("userId"))
    .run()

    if (result.meta.changes === 0) {
      return c.json({ error: "URL not found" }, 404)
    }

    return c.body(null, 204)
})

export default protectedRoutes
