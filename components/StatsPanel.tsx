"use client";

import { useState } from "react";
import { Flame } from "lucide-react";
import Dialog from "./Dialog";
import { dateFromKey, useTodayKey } from "@/lib/clock";
import {
  dayMs,
  daySessions,
  emptyStats,
  formatDuration,
  lastNDays,
  streakDays,
  weekMs,
} from "@/lib/stats";
import { useStore } from "@/lib/storage";
import { statsStore } from "@/lib/stores";

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.035] px-4 py-3.5">
      <dt className="text-xs text-white/60">{label}</dt>
      <dd className="mt-1.5 font-display text-[22px] font-light leading-none tracking-tight text-white">{value}</dd>
      {sub && <dd className="mt-1.5 text-xs text-white/55">{sub}</dd>}
    </div>
  );
}

function niceMax(ms: number): number {
  const min = Math.max(1, ms / 60_000);
  const steps = [30, 60, 90, 120, 180, 240, 360, 480, 720, 960];
  return (steps.find((s) => s >= min) ?? Math.ceil(min / 60) * 60) * 60_000;
}

export default function StatsPanel() {
  const stats = useStore(statsStore);
  const key = useTodayKey();
  const [confirm, setConfirm] = useState(false);

  if (!key) {
    return <div className="h-80" aria-busy="true" />;
  }

  const today = dateFromKey(key);
  const todayMs = dayMs(stats, today);
  const sessions = daySessions(stats, today);
  const week = weekMs(stats, today);
  const streak = streakDays(stats, today);
  const days = lastNDays(stats, today, 7);
  const max = niceMax(Math.max(...days.map((d) => d.ms)));
  const total7 = days.reduce((a, d) => a + d.ms, 0);
  const hasAny = Object.keys(stats.days).length > 0;

  const W = 300;
  const H = 140;
  const pad = { top: 14, bottom: 24 };
  const barW = 22;
  const gap = (W - barW * 7) / 7;
  const chartH = H - pad.top - pad.bottom;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-2">
        <Stat label="오늘 집중" value={formatDuration(todayMs)} sub={`완료한 세션 ${sessions}회`} />
        <Stat label="이번 주" value={formatDuration(week)} sub="월요일부터" />
        <div className="col-span-2 flex items-center gap-3.5 overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.035] px-4 py-3.5">
          <div
            className={`relative grid size-11 shrink-0 place-items-center rounded-full ${
              streak > 0 ? "bg-[var(--accent)]/15 text-[var(--accent)]" : "bg-white/[0.07] text-white/45"
            }`}
          >
            {streak > 0 && (
              <span className="absolute inset-0 rounded-full shadow-[0_0_24px_-4px_var(--accent)]" aria-hidden="true" />
            )}
            <Flame className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-white/60">연속 집중</dt>
            <dd className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-display text-[22px] font-light leading-none tracking-tight text-white">
                {streak}
                <span className="ml-0.5 font-sans text-sm font-normal text-white/80">일째</span>
              </span>
              <span className="text-xs text-white/55">
                {streak === 0
                  ? "오늘 1분만 집중해도 시작돼요"
                  : todayMs < 60_000
                    ? "오늘도 이어가 볼까요?"
                    : "좋은 흐름이에요"}
              </span>
            </dd>
          </div>
        </div>
      </dl>

      <figure className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 pb-3 pt-3.5">
        <figcaption className="mb-3 flex items-baseline justify-between">
          <span className="eyebrow">최근 7일</span>
          <span className="text-xs text-white/60">
            합계 <span className="font-display text-white/85">{formatDuration(total7)}</span>
          </span>
        </figcaption>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img" aria-label={`최근 7일 집중 시간 막대 그래프, 합계 ${formatDuration(total7)}`}>
          <defs>
            <linearGradient id="bar-today" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "var(--accent)" }} />
              <stop offset="100%" style={{ stopColor: "var(--accent)", stopOpacity: 0.45 }} />
            </linearGradient>
            <linearGradient id="bar-day" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0.14" />
            </linearGradient>
          </defs>
          {[0.5, 1].map((f) => (
            <g key={f}>
              <line
                x1={0}
                x2={W}
                y1={pad.top + chartH * (1 - f)}
                y2={pad.top + chartH * (1 - f)}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray="2 4"
              />
              <text x={W} y={pad.top + chartH * (1 - f) - 4} textAnchor="end" fontSize="9" fill="rgba(255,255,255,0.55)">
                {formatDuration(max * f)}
              </text>
            </g>
          ))}
          <line x1={0} x2={W} y1={pad.top + chartH + 0.5} y2={pad.top + chartH + 0.5} stroke="rgba(255,255,255,0.1)" />
          {days.map((d, i) => {
            const x = gap / 2 + i * (barW + gap);
            const h = d.ms > 0 ? Math.max(4, (d.ms / max) * chartH) : 0;
            return (
              <g key={d.key}>
                <title>{`${d.label}요일 ${formatDuration(d.ms)}`}</title>
                <rect x={x} y={pad.top} width={barW} height={chartH} rx={7} fill="rgba(255,255,255,0.03)" />
                {d.isToday && h > 0 && (
                  <rect x={x - 3} y={pad.top + chartH - h - 3} width={barW + 6} height={h + 3} rx={9} fill="var(--accent)" opacity={0.14} />
                )}
                <rect
                  x={x}
                  y={pad.top + chartH - h}
                  width={barW}
                  height={h}
                  rx={7}
                  fill={d.isToday ? "url(#bar-today)" : "url(#bar-day)"}
                  className="transition-all duration-700"
                />
                <text
                  x={x + barW / 2}
                  y={H - 6}
                  textAnchor="middle"
                  fontSize="11"
                  fill={d.isToday ? "var(--accent)" : "rgba(255,255,255,0.6)"}
                  fontWeight={d.isToday ? 600 : 400}
                >
                  {d.isToday ? "오늘" : d.label}
                </text>
              </g>
            );
          })}
        </svg>
        <table className="sr-only">
          <caption>최근 7일 집중 시간</caption>
          <tbody>
            {days.map((d) => (
              <tr key={d.key}>
                <th scope="row">{d.isToday ? "오늘" : `${d.label}요일`}</th>
                <td>{formatDuration(d.ms)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figure>

      {!hasAny && (
        <p className="rounded-2xl border border-dashed border-white/12 px-4 py-4 text-center text-[13px] leading-relaxed text-white/60">
          아직 기록이 없어요. 첫 집중을 시작하면 여기에 차곡차곡 쌓여요.
        </p>
      )}

      <div className="flex items-center justify-between gap-3 text-xs text-white/55">
        <span>기록은 이 기기의 브라우저에만 저장돼요.</span>
        {hasAny && (
          <button
            type="button"
            onClick={() => setConfirm(true)}
            className="hit shrink-0 rounded-md text-white/65 underline-offset-4 transition hover:text-white hover:underline"
          >
            기록 초기화
          </button>
        )}
      </div>

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="집중 기록을 모두 지울까요?"
        description="오늘·이번 주 시간과 연속 일수가 0으로 돌아가요. 되돌릴 수 없어요."
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirm(false)}
              className="press h-11 rounded-xl px-4 text-sm text-white/80 hover:bg-white/10"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => {
                statsStore.set(emptyStats());
                setConfirm(false);
              }}
              className="press h-11 rounded-xl bg-rose-300 px-4 text-sm font-medium text-[#1a0b0e] hover:bg-rose-200"
            >
              모두 지우기
            </button>
          </div>
        }
      >
        <p className="text-sm text-white/70">할 일 목록과 소리 조합은 그대로 남아요.</p>
      </Dialog>
    </div>
  );
}
