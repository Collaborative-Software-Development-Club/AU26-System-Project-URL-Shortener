import { Hono } from "hono"
import type { Env } from "../types.ts"
import { getSessionUserId } from "../session.ts"
import { HTTPException } from "hono/http-exception"
import { zValidator } from "@hono/zod-validator"
import { ShortCodeParamsSchema, UpdateDescriptionSchema, UrlsQuerySchema } from "../../shared/schema.ts"
import { analyticsRange, fillDailyClicks } from "../analytics.ts"

type LinkRow = {
  url: string
  code: string | null
  description: string | null
  create_time: number
  total_clicks: number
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
      .prepare("SELECT url, code, description, create_time, total_clicks FROM links WHERE owner = ? ORDER BY create_time DESC, id DESC LIMIT 51 OFFSET ?")
      .bind(c.get("userId"), page * 50)
      .all<LinkRow>()

    return c.json({ urls: result.results.slice(0, 50), hasMore: result.results.length > 50 })
  })


  .get("/urls/:code", zValidator("param", ShortCodeParamsSchema), async (c) => {
    const url = await c.env.DB.prepare("SELECT url, code, description, create_time, total_clicks FROM links WHERE code = ? AND owner = ?")
      .bind(c.req.valid("param").code, c.get("userId")).first<LinkRow>()
    if (!url) return c.json({ error: "URL not found" }, 404)
    return c.json({ url })
  })

  .get("/urls/:code/analytics", zValidator("param", ShortCodeParamsSchema), async (c) => {
    const { code } = c.req.valid("param")
    const owned = await c.env.DB.prepare("SELECT id FROM links WHERE code = ? AND owner = ?")
      .bind(code, c.get("userId")).first()
    if (!owned) return c.json({ error: "URL not found" }, 404)
    const { start, end } = analyticsRange()
    // Dataset names come from deployment configuration, never request input.
    const table = `events.analyticsEngine."${c.env.ANALYTICS_DATASET}"`
    // The Analytics SQL binding automatically weights COUNT for sampling.
    // https://developers.cloudflare.com/analytics/sql-api/sql-reference/functions/
    const where = "WHERE index1 = $code AND timestamp >= $start AND timestamp < $end"
    const params = { code, start, end }
    try {
      const [locations, daily, browsers] = await Promise.all([
        c.env.ANALYTICS_SQL.query<{
          country: string, city: string, latitude: number, longitude: number, count: number
        }>({
          query: `SELECT blob4 AS country, blob5 AS city, double1 AS latitude, double2 AS longitude, COUNT(*) AS count FROM ${table} ${where} GROUP BY blob4, blob5, double1, double2 ORDER BY count DESC LIMIT 1000`,
          params
        }),
        c.env.ANALYTICS_SQL.query<{ day: number, count: number }>({
          query: `SELECT toUnixTimestamp(toStartOfInterval(timestamp, INTERVAL '1' DAY, 'UTC')) AS day, COUNT(*) AS count FROM ${table} ${where} GROUP BY day ORDER BY day`,
          params
        }),
        // Keep the stored column name: the remote validator rejects the browser alias.
        c.env.ANALYTICS_SQL.query<{ blob2: string, count: number }>({
          query: `SELECT blob2, COUNT(*) AS count FROM ${table} ${where} GROUP BY blob2 ORDER BY count DESC, blob2 LIMIT 20`,
          params
        })
      ])
      return c.json({ start, end, locations: locations.data,
        daily: fillDailyClicks(start, end, daily.data),
        browsers: browsers.data.map(row => ({ browser: row.blob2, count: row.count })) })
    } catch (error) {
      console.error("Analytics query failed", error)
      return c.json({ error: "Analytics are temporarily unavailable" }, 503)
    }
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
