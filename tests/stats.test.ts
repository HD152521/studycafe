import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  dayKey,
  emptyStats,
  formatDuration,
  lastNDays,
  parseStats,
  recordFocus,
  streakDays,
  weekMs,
} from "../lib/stats.ts";

// 2026-12-10 (목) 정오, 로컬 시간
const today = new Date(2026, 11, 10, 12, 0, 0);
const at = (offsetDays: number) => addDays(today, offsetDays).getTime() + 12 * 3_600_000;

test("기록 누적과 중복 id 무시", () => {
  let s = emptyStats();
  s = recordFocus(s, at(0), 25 * 60_000, 1, "a");
  s = recordFocus(s, at(0), 25 * 60_000, 1, "a");
  s = recordFocus(s, at(0), 5 * 60_000, 0);
  assert.equal(s.days[dayKey(today)].ms, 30 * 60_000);
  assert.equal(s.days[dayKey(today)].sessions, 1);
});

test("연속 일수: 오늘 기록이 없어도 어제까지 이어지면 유지", () => {
  let s = emptyStats();
  for (const d of [-1, -2, -3, -5]) s = recordFocus(s, at(d), 30 * 60_000, 1);
  assert.equal(streakDays(s, today), 3);
  s = recordFocus(s, at(0), 30 * 60_000, 1);
  assert.equal(streakDays(s, today), 4);
  assert.equal(streakDays(emptyStats(), today), 0);
});

test("이번 주(월요일 시작) 합계", () => {
  let s = emptyStats();
  s = recordFocus(s, at(0), 10 * 60_000, 0); // 목
  s = recordFocus(s, at(-3), 20 * 60_000, 0); // 월
  s = recordFocus(s, at(-4), 99 * 60_000, 0); // 지난주 일요일
  assert.equal(weekMs(s, today), 30 * 60_000);
});

test("최근 7일 차트 데이터", () => {
  const days = lastNDays(recordFocus(emptyStats(), at(0), 60_000, 0), today);
  assert.equal(days.length, 7);
  assert.equal(days[6].isToday, true);
  assert.equal(days[6].label, "목");
  assert.equal(days[6].ms, 60_000);
  assert.equal(days[0].label, "금");
});

test("형식과 파싱", () => {
  assert.equal(formatDuration(0), "0분");
  assert.equal(formatDuration(90 * 60_000), "1시간 30분");
  assert.equal(formatDuration(120 * 60_000), "2시간");
  assert.equal(parseStats("x"), null);
  const p = parseStats({ days: { "2026-12-10": { ms: 5, sessions: 1 }, bad: {} }, recent: [1, "x"] });
  assert.deepEqual(p, { days: { "2026-12-10": { ms: 5, sessions: 1 } }, recent: ["x"] });
});
