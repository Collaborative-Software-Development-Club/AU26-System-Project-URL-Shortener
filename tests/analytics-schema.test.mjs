import assert from "node:assert/strict";
import { test } from "node:test";
import { ShortCodeParamsSchema } from "../shared/schema.ts";
import { analyticsRange, fillDailyClicks } from "../worker/analytics.ts";
import { browserFromUserAgent } from "../worker/browser.ts";

test("three-month retention range clamps month ends and handles leap years", () => {
  for (const [end, start] of [
    ["2026-05-31T12:30:00.000Z", "2026-02-28T12:30:00.000Z"],
    ["2024-05-31T12:30:00.000Z", "2024-02-29T12:30:00.000Z"],
    ["2026-01-01T00:00:00.000Z", "2025-10-01T00:00:00.000Z"]
  ]) assert.deepEqual(analyticsRange(new Date(end)), { start, end });
});

test("daily buckets preserve UTC chronology and zero-fill gaps including partial days", () => {
  assert.deepEqual(fillDailyClicks("2026-10-31T12:00:00Z", "2026-11-02T15:00:00Z", [
    { day: Date.parse("2026-11-02T00:00:00Z") / 1000, count: 12 },
    { day: Date.parse("2026-10-31T00:00:00Z") / 1000, count: 3 }
  ]), [
    { date: "2026-10-31", count: 3 }, { date: "2026-11-01", count: 0 }, { date: "2026-11-02", count: 12 }
  ]);
  const range = analyticsRange(new Date("2026-11-30T12:00:00Z"));
  const empty = fillDailyClicks(range.start, range.end, []);
  assert.equal(empty.length, 93);
  assert.ok(empty.every(day => day.count === 0));
  assert.equal(empty.slice(-7)[0].date, "2026-11-24");
});

test("browser classification prioritizes specific browsers over shared engine tokens", () => {
  for (const [ua, browser] of [
    ["Mozilla/5.0 Chrome/131.0 Safari/537.36 Edg/131.0", "Microsoft Edge"],
    ["Mozilla/5.0 Chrome/131.0 Safari/537.36 OPR/115.0", "Opera"],
    ["Mozilla/5.0 SamsungBrowser/26.0 Chrome/131.0 Safari/537.36", "Samsung Internet"],
    ["Mozilla/5.0 Chrome/131.0 Safari/537.36 Vivaldi/7.0", "Vivaldi"],
    ["Mozilla/5.0 Chrome/131.0 Safari/537.36", "Chrome"],
    ["Mozilla/5.0 CriOS/131.0 Mobile Safari/604.1", "Chrome"],
    ["Mozilla/5.0 FxiOS/131.0 Mobile Safari/604.1", "Firefox"],
    ["Mozilla/5.0 Firefox/131.0", "Firefox"],
    ["Mozilla/5.0 Version/18.0 Mobile Safari/604.1", "Safari"],
    ["Mozilla/5.0 (Linux; Android 10; wv) Version/4.0 Chrome/131.0 Safari/537.36", "Android WebView"],
    ["Mozilla/5.0 Chrome/131.0 Googlebot/2.1", "Bot / crawler"],
    ["Mozilla/5.0 Trident/7.0", "Internet Explorer"],
    ["curl/8.0", "Other"], ["", "Unknown"]
  ]) assert.equal(browserFromUserAgent(ua), browser, ua);
});

test("detail codes must be valid short codes", () => {
  assert.equal(ShortCodeParamsSchema.safeParse({ code: "ab_12-X" }).success, true);
  for (const code of ["", "a", "../urls", "' OR 1=1", "abcdefghijkL"]) {
    assert.equal(ShortCodeParamsSchema.safeParse({ code }).success, false);
  }
});
