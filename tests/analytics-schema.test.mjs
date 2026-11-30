import assert from "node:assert/strict";
import { test } from "node:test";
import { AnalyticsQuerySchema, ShortCodeParamsSchema } from "../shared/schema.ts";

const range = { start: "2026-11-01T00:00:00.000Z", end: "2026-11-30T00:00:00.000Z" };

test("analytics defaults to first page and accepts numeric page parameters", () => {
  assert.equal(AnalyticsQuerySchema.parse(range).page, 0);
  assert.equal(AnalyticsQuerySchema.parse({ ...range, page: "2" }).page, 2);
});

test("analytics rejects invalid, empty and reversed date ranges", () => {
  for (const value of [
    { ...range, start: "" },
    { ...range, end: "not-a-date" },
    { ...range, start: range.end },
    { start: range.end, end: range.start }
  ]) assert.equal(AnalyticsQuerySchema.safeParse(value).success, false);
});

test("analytics rejects unsafe pagination", () => {
  for (const page of ["-1", "0.5", "10001", "1; DROP TABLE links", "Infinity"]) {
    assert.equal(AnalyticsQuerySchema.safeParse({ ...range, page }).success, false);
  }
});

test("detail codes must be valid short codes", () => {
  assert.equal(ShortCodeParamsSchema.safeParse({ code: "ab_12-X" }).success, true);
  for (const code of ["", "a", "../urls", "' OR 1=1", "abcdefghijkL"]) {
    assert.equal(ShortCodeParamsSchema.safeParse({ code }).success, false);
  }
});
