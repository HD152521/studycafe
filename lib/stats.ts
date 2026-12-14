// 집중 기록 집계 — 순수 함수 (로컬 시간대 기준 날짜 키 사용)

export interface DayRecord {
  ms: number;
  sessions: number;
}

export interface StatsData {
  days: Record<string, DayRecord>;
  /** 최근에 기록한 전환 id (여러 탭에서 중복 기록 방지) */
  recent: string[];
}

export const STREAK_MIN_MS = 60_000;
const KEEP_DAYS = 400;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function emptyStats(): StatsData {
  return { days: {}, recent: [] };
}

export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, n: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + n);
  return d;
}

export function recordFocus(
  stats: StatsData,
  at: number,
  ms: number,
  sessions: number,
  id?: string,
): StatsData {
  if (ms <= 0 && sessions <= 0) return stats;
  if (id && stats.recent.includes(id)) return stats;
  const key = dayKey(new Date(at));
  const prev = stats.days[key] ?? { ms: 0, sessions: 0 };
  const days: Record<string, DayRecord> = {
    ...stats.days,
    [key]: {
      ms: prev.ms + Math.max(0, Math.round(ms)),
      sessions: prev.sessions + Math.max(0, sessions),
    },
  };
  // 오래된 기록 정리
  const cutoff = dayKey(addDays(new Date(at), -KEEP_DAYS));
  for (const k of Object.keys(days)) if (k < cutoff) delete days[k];
  const recent = id ? [...stats.recent, id].slice(-30) : stats.recent;
  return { days, recent };
}

export function dayMs(stats: StatsData, date: Date): number {
  return stats.days[dayKey(date)]?.ms ?? 0;
}

export function daySessions(stats: StatsData, date: Date): number {
  return stats.days[dayKey(date)]?.sessions ?? 0;
}

/** 월요일 시작 기준 이번 주 합계 */
export function weekMs(stats: StatsData, today: Date): number {
  const offset = (today.getDay() + 6) % 7; // 월=0 … 일=6
  let sum = 0;
  for (let i = 0; i <= offset; i++) sum += dayMs(stats, addDays(today, -i));
  return sum;
}

/** 연속 집중 일수. 오늘 아직 기록이 없어도 어제까지 이어졌다면 유지됩니다. */
export function streakDays(stats: StatsData, today: Date): number {
  let cursor = today;
  if (dayMs(stats, cursor) < STREAK_MIN_MS) cursor = addDays(today, -1);
  let count = 0;
  while (dayMs(stats, cursor) >= STREAK_MIN_MS && count < 10_000) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export interface ChartDay {
  key: string;
  label: string;
  ms: number;
  isToday: boolean;
}

export function lastNDays(stats: StatsData, today: Date, n = 7): ChartDay[] {
  const out: ChartDay[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    out.push({
      key: dayKey(d),
      label: WEEKDAYS[d.getDay()],
      ms: dayMs(stats, d),
      isToday: i === 0,
    });
  }
  return out;
}

export function formatDuration(ms: number): string {
  const totalMin = Math.floor(Math.max(0, ms) / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}분`;
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}

export function parseStats(raw: unknown): StatsData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!r.days || typeof r.days !== "object") return null;
  const days: Record<string, DayRecord> = {};
  for (const [k, v] of Object.entries(r.days as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== "object") continue;
    const rec = v as Record<string, unknown>;
    const ms = typeof rec.ms === "number" && Number.isFinite(rec.ms) ? rec.ms : 0;
    const sessions =
      typeof rec.sessions === "number" && Number.isFinite(rec.sessions) ? rec.sessions : 0;
    days[k] = { ms: Math.max(0, ms), sessions: Math.max(0, Math.round(sessions)) };
  }
  const recent = Array.isArray(r.recent)
    ? r.recent.filter((x): x is string => typeof x === "string").slice(-30)
    : [];
  return { days, recent };
}
