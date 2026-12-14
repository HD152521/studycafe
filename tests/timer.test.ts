import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MINUTE,
  PRESETS,
  formatClock,
  getProgress,
  getRemaining,
  initialTimerState,
  nextPhase,
  parseTimerState,
  step,
  type TimerSettings,
} from "../lib/timer.ts";

const S: TimerSettings = { ...PRESETS.classic, autoStartBreaks: false, autoStartFocus: false };
const T0 = 1_700_000_000_000;

test("초기 상태는 25분 집중 대기", () => {
  const s = initialTimerState(S);
  assert.equal(s.phase, "focus");
  assert.equal(s.status, "idle");
  assert.equal(getRemaining(s, T0), 25 * MINUTE);
});

test("시작 후 남은 시간은 타임스탬프 기준으로 계산된다", () => {
  const { state } = step(initialTimerState(S), S, { type: "start", now: T0 });
  assert.equal(state.status, "running");
  assert.equal(state.endsAt, T0 + 25 * MINUTE);
  assert.equal(getRemaining(state, T0 + 10 * MINUTE), 15 * MINUTE);
  assert.ok(Math.abs(getProgress(state, T0 + 12.5 * MINUTE) - 0.5) < 1e-9);
});

test("일시정지/재개 시 남은 시간이 보존된다", () => {
  let s = step(initialTimerState(S), S, { type: "start", now: T0 }).state;
  s = step(s, S, { type: "pause", now: T0 + 5 * MINUTE }).state;
  assert.equal(s.status, "paused");
  assert.equal(getRemaining(s, T0 + 60 * MINUTE), 20 * MINUTE);
  s = step(s, S, { type: "toggle", now: T0 + 60 * MINUTE }).state;
  assert.equal(s.status, "running");
  assert.equal(s.endsAt, T0 + 80 * MINUTE);
});

test("tick이 끝난 집중을 완료 처리하고 집중 시간을 인정한다", () => {
  let s = step(initialTimerState(S), S, { type: "start", now: T0 }).state;
  const r = step(s, S, { type: "tick", now: T0 + 25 * MINUTE + 300 });
  s = r.state;
  assert.equal(r.transitions.length, 1);
  assert.equal(r.transitions[0].reason, "complete");
  assert.equal(r.transitions[0].at, T0 + 25 * MINUTE);
  assert.equal(r.focusMs, 25 * MINUTE);
  assert.equal(r.completedFocus, 1);
  assert.equal(s.phase, "short");
  assert.equal(s.status, "idle");
  assert.equal(s.cycleCount, 1);
});

test("자동 시작이면 밀린 단계도 정확한 시각부터 이어서 계산한다(탭 스로틀링)", () => {
  const auto: TimerSettings = { ...S, autoStartBreaks: true, autoStartFocus: true };
  let s = step(initialTimerState(auto), auto, { type: "start", now: T0 }).state;
  // 탭이 33분 동안 잠들었다가 깨어남: 집중 25 + 휴식 5 끝, 새 집중 3분 경과
  const r = step(s, auto, { type: "tick", now: T0 + 33 * MINUTE });
  s = r.state;
  assert.deepEqual(r.transitions.map((t) => `${t.from}>${t.to}`), ["focus>short", "short>focus"]);
  assert.equal(s.phase, "focus");
  assert.equal(s.status, "running");
  assert.equal(getRemaining(s, T0 + 33 * MINUTE), 22 * MINUTE);
});

test("N번째 집중 뒤에는 긴 휴식, 긴 휴식 뒤에는 사이클 초기화", () => {
  assert.deepEqual(nextPhase("focus", 0, S), { phase: "short", cycleCount: 1 });
  assert.deepEqual(nextPhase("focus", 3, S), { phase: "long", cycleCount: 4 });
  assert.deepEqual(nextPhase("long", 4, S), { phase: "focus", cycleCount: 0 });
  let s = initialTimerState(S);
  const seen: string[] = [];
  let now = T0;
  for (let i = 0; i < 8; i++) {
    const r = step(s, S, { type: "skip", now });
    s = r.state;
    seen.push(s.phase);
    now += 1000;
  }
  assert.deepEqual(seen, ["short", "focus", "short", "focus", "short", "focus", "long", "focus"]);
  assert.equal(s.cycleCount, 0);
});

test("건너뛰기/초기화는 실제로 집중한 시간만 인정한다", () => {
  let s = step(initialTimerState(S), S, { type: "start", now: T0 }).state;
  const skip = step(s, S, { type: "skip", now: T0 + 7 * MINUTE });
  assert.equal(skip.focusMs, 7 * MINUTE);
  assert.equal(skip.completedFocus, 0);
  assert.equal(skip.transitions[0].reason, "skip");

  s = step(initialTimerState(S), S, { type: "start", now: T0 }).state;
  s = step(s, S, { type: "pause", now: T0 + 4 * MINUTE }).state;
  const reset = step(s, S, { type: "reset", now: T0 + 9 * MINUTE });
  assert.equal(reset.focusMs, 4 * MINUTE);
  assert.equal(reset.state.status, "idle");
  assert.equal(getRemaining(reset.state, T0), 25 * MINUTE);
});

test("휴식 중 초기화는 집중 시간으로 인정하지 않는다", () => {
  let s = step(initialTimerState(S), S, { type: "skip", now: T0 }).state;
  s = step(s, S, { type: "start", now: T0 }).state;
  const r = step(s, S, { type: "reset", now: T0 + 2 * MINUTE });
  assert.equal(r.focusMs, 0);
});

test("설정 변경은 대기 중일 때만 현재 단계 길이에 반영된다", () => {
  const deep = { ...PRESETS.deep };
  const idle = step(initialTimerState(S), deep, { type: "settings", now: T0 }).state;
  assert.equal(getRemaining(idle, T0), 50 * MINUTE);
  const running = step(initialTimerState(S), S, { type: "start", now: T0 }).state;
  const after = step(running, deep, { type: "settings", now: T0 + MINUTE }).state;
  assert.equal(getRemaining(after, T0 + MINUTE), 24 * MINUTE);
});

test("단계 직접 선택", () => {
  const r = step(initialTimerState(S), S, { type: "select", phase: "long", now: T0 });
  assert.equal(r.state.phase, "long");
  assert.equal(getRemaining(r.state, T0), 15 * MINUTE);
  assert.equal(r.transitions.length, 0);
});

test("전환 id는 결정적이다(여러 탭 중복 방지)", () => {
  const s = step(initialTimerState(S), S, { type: "start", now: T0 }).state;
  const a = step(s, S, { type: "tick", now: T0 + 26 * MINUTE });
  const b = step(s, S, { type: "tick", now: T0 + 25 * MINUTE + 1 });
  assert.equal(a.transitions[0].id, b.transitions[0].id);
});

test("저장된 상태 검증", () => {
  assert.equal(parseTimerState(null), null);
  assert.equal(parseTimerState({ phase: "nap" }), null);
  assert.equal(
    parseTimerState({ phase: "focus", status: "running", remainingMs: 1, phaseTotalMs: 1, cycleCount: 0 }),
    null,
  );
  const ok = parseTimerState({
    phase: "short",
    status: "paused",
    endsAt: 123,
    remainingMs: 1000,
    phaseTotalMs: 5000,
    cycleCount: 2,
  });
  assert.equal(ok?.endsAt, null);
});

test("시간 표시 형식", () => {
  assert.equal(formatClock(25 * MINUTE), "25:00");
  assert.equal(formatClock(59_001), "01:00");
  assert.equal(formatClock(0), "00:00");
  assert.equal(formatClock(90 * MINUTE), "1:30:00");
});

test("오래 방치된 타이머는 한 단계만 마무리하고 멈춘다", () => {
  const auto: TimerSettings = { ...S, autoStartBreaks: true, autoStartFocus: true };
  const s = step(initialTimerState(auto), auto, { type: "start", now: T0 }).state;
  const r = step(s, auto, { type: "tick", now: T0 + 3 * 24 * 60 * MINUTE });
  assert.equal(r.transitions.length, 1);
  assert.equal(r.focusMs, 25 * MINUTE);
  assert.equal(r.state.phase, "short");
  assert.equal(r.state.status, "idle");
});
