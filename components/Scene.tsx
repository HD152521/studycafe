"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { SceneId } from "@/lib/sounds";
import type { Phase } from "@/lib/timer";

/* ───────── 바탕 그라디언트 (움직임을 끈 환경에서도 장면이 읽히도록 충분히 그려 둡니다) ───────── */

const GRADIENTS: Record<SceneId, string> = {
  calm: [
    "radial-gradient(55% 40% at 78% 10%, rgba(170,190,255,0.16) 0%, transparent 70%)",
    "radial-gradient(90% 60% at 20% 110%, rgba(40,70,120,0.35) 0%, transparent 70%)",
    "linear-gradient(180deg, #161f42 0%, #0f1530 45%, #080b17 100%)",
  ].join(","),
  rain: [
    "radial-gradient(70% 45% at 50% -5%, rgba(130,160,200,0.24) 0%, transparent 70%)",
    "radial-gradient(110% 45% at 50% 105%, rgba(60,85,120,0.35) 0%, transparent 70%)",
    "linear-gradient(180deg, #17233a 0%, #0f1828 55%, #090e18 100%)",
  ].join(","),
  cafe: [
    "radial-gradient(45% 38% at 16% 80%, rgba(230,150,80,0.30) 0%, transparent 70%)",
    "radial-gradient(40% 32% at 84% 20%, rgba(255,205,150,0.15) 0%, transparent 70%)",
    "radial-gradient(90% 55% at 50% 115%, rgba(110,60,28,0.55) 0%, transparent 70%)",
    "linear-gradient(180deg, #21170f 0%, #150e0a 60%, #0d0806 100%)",
  ].join(","),
  waves: [
    "radial-gradient(26% 20% at 50% 46%, rgba(225,238,255,0.22) 0%, transparent 72%)",
    "radial-gradient(60% 25% at 50% 58%, rgba(120,190,215,0.18) 0%, transparent 70%)",
    "linear-gradient(180deg, #0d1b30 0%, #15304b 42%, #1f4a62 57.6%, #0d2a3a 58.4%, #08202d 75%, #051520 100%)",
  ].join(","),
  fire: [
    "radial-gradient(55% 42% at 50% 108%, rgba(255,135,55,0.50) 0%, rgba(150,50,16,0.20) 50%, transparent 76%)",
    "radial-gradient(90% 60% at 50% -10%, rgba(60,30,30,0.35) 0%, transparent 70%)",
    "linear-gradient(180deg, #140e0d 0%, #0e0908 100%)",
  ].join(","),
  wind: [
    "radial-gradient(90% 55% at 72% 12%, rgba(165,185,210,0.22) 0%, transparent 70%)",
    "radial-gradient(80% 40% at 20% 100%, rgba(70,90,110,0.30) 0%, transparent 70%)",
    "linear-gradient(180deg, #1c2532 0%, #131a25 55%, #0b0f16 100%)",
  ].join(","),
  noise: [
    "radial-gradient(60% 50% at 22% 24%, rgba(80,145,170,0.20) 0%, transparent 70%)",
    "radial-gradient(55% 45% at 82% 80%, rgba(70,105,150,0.18) 0%, transparent 70%)",
    "linear-gradient(180deg, #121a25 0%, #0b1018 100%)",
  ].join(","),
};

const SCENES = Object.keys(GRADIENTS) as SceneId[];

/* 단계별 색조: 집중은 깊은 밤의 먹빛, 휴식은 새벽빛 */
const PHASE_TINT: Record<Phase, string> = {
  focus: "linear-gradient(180deg, rgba(10,12,38,0.30) 0%, rgba(6,8,24,0.42) 100%)",
  short: [
    "radial-gradient(120% 70% at 50% 105%, rgba(80,195,175,0.20) 0%, transparent 70%)",
    "linear-gradient(180deg, rgba(30,80,90,0.10) 0%, rgba(10,30,36,0.12) 100%)",
  ].join(","),
  long: [
    "radial-gradient(120% 70% at 50% -5%, rgba(155,185,255,0.20) 0%, transparent 70%)",
    "radial-gradient(110% 60% at 50% 105%, rgba(245,195,150,0.14) 0%, transparent 70%)",
  ].join(","),
};

const PHASES: Phase[] = ["focus", "short", "long"];

function subscribeReducedMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/* ───────── 캔버스 장면 ───────── */

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number, dt: number, px: number, py: number) => void;

interface Drawer {
  draw: Draw;
  /** 초당 그리는 횟수 — 느린 장면은 배터리를 아끼려고 낮춥니다 */
  fps: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

/** 부드러운 빛 덩어리 스프라이트를 한 번만 그려 두고 재사용합니다. */
function glowSprite(size: number, stops: Array<[number, string]>): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return c;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

/** 카메라 초점이 나간 듯한 보케 원판 */
function bokehSprite(size: number, rgb: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return c;
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, `rgba(${rgb},0.55)`);
  grad.addColorStop(0.72, `rgba(${rgb},0.62)`);
  grad.addColorStop(0.86, `rgba(${rgb},0.8)`);
  grad.addColorStop(0.94, `rgba(${rgb},0.25)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.beginPath();
  g.arc(r, r, r, 0, TAU);
  g.fill();
  return c;
}

function makeDrawer(scene: SceneId, w: number, h: number): Drawer {
  const area = w * h;
  switch (scene) {
    case "rain": {
      const far = Array.from({ length: Math.round(Math.min(170, area / 8000)) }, () => ({
        x: rand(-0.1 * w, w * 1.1),
        y: rand(-h, h),
        len: rand(6, 14),
        v: rand(480, 700),
        a: rand(0.07, 0.16),
      }));
      const near = Array.from({ length: Math.round(Math.min(70, area / 20000)) }, () => ({
        x: rand(-0.1 * w, w * 1.1),
        y: rand(-h, h),
        len: rand(18, 34),
        v: rand(950, 1350),
        a: rand(0.16, 0.32),
      }));
      // 유리창에 맺힌 물방울
      const dropSprite = glowSprite(32, [
        [0, "rgba(235,245,255,0.55)"],
        [0.35, "rgba(190,215,250,0.22)"],
        [0.7, "rgba(160,190,235,0.08)"],
        [1, "rgba(160,190,235,0)"],
      ]);
      const beads = Array.from({ length: Math.round(Math.min(36, area / 32000)) }, () => ({
        x: rand(0, w),
        y: rand(0, h),
        r: rand(2, 5.5),
        v: 0,
        sliding: false,
        trail: 0,
      }));
      return {
        fps: 60,
        draw(ctx, W, H, t, dt, px) {
          ctx.lineCap = "round";
          const layer = (list: typeof far, width: number, depth: number) => {
            ctx.lineWidth = width;
            const shift = px * 14 * depth;
            for (const d of list) {
              d.y += d.v * dt;
              d.x += d.v * 0.1 * dt;
              if (d.y > H + 20) {
                d.y = rand(-80, -10);
                d.x = rand(-0.1 * W, W * 1.1);
              }
              ctx.strokeStyle = `rgba(190,215,255,${d.a})`;
              ctx.beginPath();
              ctx.moveTo(d.x + shift, d.y);
              ctx.lineTo(d.x + shift - d.len * 0.1, d.y - d.len);
              ctx.stroke();
            }
          };
          layer(far, 0.7, 0.35);
          layer(near, 1.15, 1);

          for (const b of beads) {
            if (!b.sliding && Math.random() < 0.04 * dt * (b.r / 5)) b.sliding = true;
            if (b.sliding) {
              b.v = Math.min(140, b.v + 60 * dt);
              b.y += b.v * dt;
              b.x += Math.sin(t * 3 + b.r * 10) * 6 * dt;
              b.trail = Math.min(70, b.trail + b.v * dt * 0.6);
              if (b.y - b.trail > H) {
                b.x = rand(0, W);
                b.y = rand(-20, H * 0.6);
                b.v = 0;
                b.trail = 0;
                b.sliding = false;
              }
              const g = ctx.createLinearGradient(b.x, b.y - b.trail, b.x, b.y);
              g.addColorStop(0, "rgba(200,220,255,0)");
              g.addColorStop(1, "rgba(200,220,255,0.16)");
              ctx.strokeStyle = g;
              ctx.lineWidth = b.r * 0.55;
              ctx.beginPath();
              ctx.moveTo(b.x, b.y - b.trail);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
            const s = b.r * 2.6;
            ctx.drawImage(dropSprite, b.x - s / 2, b.y - s / 2, s, s);
          }
        },
      };
    }
    case "cafe": {
      const sprites = [bokehSprite(128, "255,190,120"), bokehSprite(128, "255,226,180"), bokehSprite(128, "236,140,80")];
      const blobs = Array.from({ length: 22 }, () => {
        const r = rand(14, 90);
        return {
          x: rand(0, w),
          y: rand(0, h),
          r,
          vx: rand(-5, 5),
          vy: rand(-3, 3),
          s: Math.floor(rand(0, sprites.length)),
          p: rand(0, TAU),
          a: rand(0.05, 0.14) * (r < 40 ? 1.4 : 1),
          depth: r / 90,
        };
      });
      return {
        fps: 30,
        draw(ctx, W, H, t, dt, px, py) {
          ctx.globalCompositeOperation = "lighter";
          for (const b of blobs) {
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            if (b.x < -b.r * 2) b.x = W + b.r;
            if (b.x > W + b.r * 2) b.x = -b.r;
            if (b.y < -b.r * 2) b.y = H + b.r;
            if (b.y > H + b.r * 2) b.y = -b.r;
            ctx.globalAlpha = Math.max(0, b.a * (0.75 + 0.25 * Math.sin(t * 0.45 + b.p)));
            const x = b.x + px * 26 * b.depth;
            const y = b.y + py * 16 * b.depth;
            ctx.drawImage(sprites[b.s], x - b.r, y - b.r, b.r * 2, b.r * 2);
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = "source-over";
        },
      };
    }
    case "waves": {
      const horizon = 0.58;
      const layers = [
        { amp: 2.5, len: 0.012, speed: 0.5, y: 0.6, top: "rgba(70,140,170,0.30)", depth: 0.15 },
        { amp: 5, len: 0.008, speed: -0.4, y: 0.645, top: "rgba(55,125,155,0.32)", depth: 0.3 },
        { amp: 9, len: 0.0055, speed: 0.32, y: 0.71, top: "rgba(40,105,135,0.36)", depth: 0.5 },
        { amp: 15, len: 0.004, speed: -0.24, y: 0.8, top: "rgba(28,85,112,0.42)", depth: 0.75 },
        { amp: 22, len: 0.003, speed: 0.18, y: 0.91, top: "rgba(18,62,86,0.55)", depth: 1 },
      ];
      const fills = layers.map((l) => {
        // 그라디언트는 크기가 바뀔 때만 새로 만듭니다
        return { l, grad: null as CanvasGradient | null };
      });
      const moon = glowSprite(256, [
        [0, "rgba(240,246,255,0.95)"],
        [0.07, "rgba(235,242,255,0.85)"],
        [0.1, "rgba(210,225,255,0.25)"],
        [0.4, "rgba(170,200,240,0.08)"],
        [1, "rgba(170,200,240,0)"],
      ]);
      const sparkles = Array.from({ length: 70 }, () => ({
        u: Math.random(),
        o: rand(-1, 1),
        p: rand(0, TAU),
        s: rand(1.5, 4),
      }));
      return {
        fps: 30,
        draw(ctx, W, H, t, _dt, px) {
          const hy = H * horizon;
          ctx.drawImage(moon, W / 2 - 110 + px * 4, hy - H * 0.16 - 110, 220, 220);

          // 달빛이 수면에 부서지는 반짝임
          ctx.globalCompositeOperation = "lighter";
          for (const s of sparkles) {
            const y = hy + 4 + s.u * s.u * (H - hy);
            const spread = 8 + (y - hy) * 0.32;
            const x = W / 2 + s.o * spread + Math.sin(t * 0.7 + s.p) * 4 + px * 10 * s.u;
            const a = Math.max(0, Math.sin(t * s.s + s.p)) * (0.35 - s.u * 0.2);
            if (a < 0.02) continue;
            ctx.fillStyle = `rgba(225,238,255,${a})`;
            ctx.fillRect(x, y, 2 + s.u * 7, 1 + s.u * 1.2);
          }
          ctx.globalCompositeOperation = "source-over";

          for (const f of fills) {
            const l = f.l;
            if (!f.grad) {
              f.grad = ctx.createLinearGradient(0, H * l.y - l.amp, 0, H);
              f.grad.addColorStop(0, l.top);
              f.grad.addColorStop(1, "rgba(4,14,22,0.9)");
            }
            const shift = px * 22 * l.depth;
            ctx.fillStyle = f.grad;
            ctx.beginPath();
            ctx.moveTo(0, H);
            const crest: Array<[number, number]> = [];
            for (let x = -20; x <= W + 20; x += 12) {
              const xx = x + shift;
              const y =
                H * l.y +
                Math.sin(xx * l.len + t * l.speed * 2) * l.amp +
                Math.sin(xx * l.len * 2.3 - t * 0.35) * l.amp * 0.3;
              ctx.lineTo(x, y);
              crest.push([x, y]);
            }
            ctx.lineTo(W, H);
            ctx.closePath();
            ctx.fill();
            // 물마루에 맺히는 얇은 빛
            ctx.strokeStyle = `rgba(200,230,245,${0.05 + l.depth * 0.05})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            crest.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
            ctx.stroke();
          }
        },
      };
    }
    case "fire": {
      const glow = glowSprite(256, [
        [0, "rgba(255,190,110,0.55)"],
        [0.3, "rgba(255,120,45,0.24)"],
        [0.65, "rgba(200,60,20,0.08)"],
        [1, "rgba(160,40,10,0)"],
      ]);
      const core = glowSprite(128, [
        [0, "rgba(255,230,170,0.6)"],
        [0.5, "rgba(255,160,70,0.18)"],
        [1, "rgba(255,120,40,0)"],
      ]);
      const embers = Array.from({ length: 64 }, () => ({
        x: rand(0.32 * w, 0.68 * w),
        y: rand(0.35 * h, h),
        lx: 0,
        ly: 0,
        v: rand(28, 95),
        r: rand(0.7, 2.2),
        p: rand(0, 10),
        sway: rand(8, 22),
      }));
      embers.forEach((e) => {
        e.lx = e.x;
        e.ly = e.y;
      });
      return {
        fps: 60,
        draw(ctx, W, H, t, dt, px) {
          const flick = 0.82 + 0.1 * Math.sin(t * 7.3) + 0.06 * Math.sin(t * 13.1 + 1) + 0.04 * Math.sin(t * 23.7);
          const R = Math.max(W, H) * 0.62 * flick;
          ctx.globalCompositeOperation = "lighter";
          ctx.drawImage(glow, W / 2 - R + px * 6, H * 1.04 - R, R * 2, R * 2);
          const r2 = Math.min(W, H) * 0.32 * (0.9 + 0.12 * Math.sin(t * 9.1));
          ctx.drawImage(core, W / 2 - r2 + px * 6, H * 1.02 - r2, r2 * 2, r2 * 2);

          ctx.lineCap = "round";
          for (const e of embers) {
            e.lx = e.x;
            e.ly = e.y;
            e.y -= e.v * dt;
            e.x += Math.sin(t * 1.4 + e.p) * e.sway * dt;
            if (e.y < H * 0.12) {
              e.y = H + rand(0, 30);
              e.x = rand(0.32 * W, 0.68 * W);
              e.lx = e.x;
              e.ly = e.y;
            }
            const life = Math.min(1, Math.max(0, (e.y - H * 0.12) / (H * 0.55)));
            const g = 120 + Math.round(110 * life);
            ctx.strokeStyle = `rgba(255,${g},${60 + Math.round(40 * life)},${0.8 * life})`;
            ctx.lineWidth = e.r * 2;
            const x = e.x + px * 12;
            ctx.beginPath();
            ctx.moveTo(e.lx + px * 12, e.ly + 2.5);
            ctx.lineTo(x, e.y);
            ctx.stroke();
          }
          ctx.globalCompositeOperation = "source-over";
        },
      };
    }
    case "wind": {
      const lines = Array.from({ length: 30 }, () => ({
        x: rand(-w, w),
        y: rand(0, h),
        len: rand(120, 320),
        v: rand(90, 230),
        a: rand(0.05, 0.13),
        p: rand(0, 10),
        depth: rand(0.3, 1),
      }));
      const motes = Array.from({ length: Math.round(Math.min(60, area / 18000)) }, () => ({
        x: rand(0, w),
        y: rand(0, h),
        v: rand(40, 120),
        r: rand(0.6, 1.6),
        p: rand(0, 10),
        a: rand(0.15, 0.4),
      }));
      const mist = glowSprite(256, [
        [0, "rgba(200,212,230,0.10)"],
        [1, "rgba(200,212,230,0)"],
      ]);
      const banks = Array.from({ length: 5 }, (_, i) => ({ x: rand(0, w), y: h * (0.25 + i * 0.15), s: rand(0.8, 1.6), v: rand(6, 16) }));
      return {
        fps: 45,
        draw(ctx, W, H, t, dt, px, py) {
          for (const b of banks) {
            b.x += b.v * dt;
            const sw = W * 0.7 * b.s;
            if (b.x - sw / 2 > W) b.x = -sw / 2;
            ctx.drawImage(mist, b.x - sw / 2, b.y - sw * 0.18, sw, sw * 0.36);
          }
          ctx.lineCap = "round";
          ctx.lineWidth = 1.1;
          for (const l of lines) {
            l.x += l.v * dt;
            if (l.x > W + 40) {
              l.x = -l.len - rand(0, W * 0.5);
              l.y = rand(0, H);
            }
            const wob = Math.sin(t * 0.8 + l.p) * 16;
            const x = l.x + px * 18 * l.depth;
            const y = l.y + wob + py * 10 * l.depth;
            const g = ctx.createLinearGradient(x, 0, x + l.len, 0);
            g.addColorStop(0, "rgba(220,230,245,0)");
            g.addColorStop(0.5, `rgba(220,230,245,${l.a})`);
            g.addColorStop(1, "rgba(220,230,245,0)");
            ctx.strokeStyle = g;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.bezierCurveTo(x + l.len * 0.33, y - 12, x + l.len * 0.66, y + 10, x + l.len, y - 2);
            ctx.stroke();
          }
          for (const m of motes) {
            m.x += m.v * dt;
            m.y += Math.sin(t * 1.2 + m.p) * 10 * dt;
            if (m.x > W + 10) {
              m.x = -10;
              m.y = rand(0, H);
            }
            ctx.fillStyle = `rgba(235,240,250,${m.a})`;
            ctx.beginPath();
            ctx.arc(m.x + px * 24, m.y + py * 12, m.r, 0, TAU);
            ctx.fill();
          }
        },
      };
    }
    case "noise": {
      const sprites = [
        glowSprite(256, [
          [0, "rgba(90,170,190,0.12)"],
          [1, "rgba(90,170,190,0)"],
        ]),
        glowSprite(256, [
          [0, "rgba(90,130,200,0.11)"],
          [1, "rgba(90,130,200,0)"],
        ]),
        glowSprite(256, [
          [0, "rgba(170,190,210,0.08)"],
          [1, "rgba(170,190,210,0)"],
        ]),
      ];
      const blobs = sprites.map((s, i) => ({ s, p: i * 2.1 }));
      return {
        fps: 30,
        draw(ctx, W, H, t, _dt, px, py) {
          ctx.globalCompositeOperation = "lighter";
          for (const b of blobs) {
            const x = W * (0.5 + 0.35 * Math.sin(t * 0.06 + b.p)) + px * 20;
            const y = H * (0.5 + 0.3 * Math.cos(t * 0.045 + b.p * 1.3)) + py * 14;
            const r = Math.max(W, H) * 0.55;
            ctx.drawImage(b.s, x - r, y - r, r * 2, r * 2);
          }
          ctx.globalCompositeOperation = "source-over";
        },
      };
    }
    case "calm":
    default: {
      const count = Math.round(Math.min(170, area / 7500));
      const stars = Array.from({ length: count }, () => {
        const depth = Math.random();
        return {
          x: rand(-20, w + 20),
          y: rand(0, h * 0.8),
          r: 0.35 + depth * 1.05,
          p: rand(0, 10),
          s: rand(0.3, 1.3),
          depth,
        };
      });
      let shooting: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
      let nextShoot = rand(6, 14);
      return {
        fps: 30,
        draw(ctx, W, H, t, dt, px, py) {
          for (const s of stars) {
            const a = (0.2 + 0.5 * s.depth) * (0.55 + 0.45 * Math.sin(t * s.s + s.p));
            ctx.fillStyle = `rgba(232,236,255,${a})`;
            ctx.beginPath();
            ctx.arc(s.x + px * 16 * s.depth, s.y + py * 10 * s.depth, s.r, 0, TAU);
            ctx.fill();
          }
          nextShoot -= dt;
          if (!shooting && nextShoot <= 0) {
            shooting = { x: rand(W * 0.2, W * 0.9), y: rand(0, H * 0.3), vx: -rand(380, 520), vy: rand(140, 220), life: 1 };
            nextShoot = rand(9, 18);
          }
          if (shooting) {
            const sh = shooting;
            sh.x += sh.vx * dt;
            sh.y += sh.vy * dt;
            sh.life -= dt * 0.9;
            if (sh.life <= 0) {
              shooting = null;
            } else {
              const tail = 0.18;
              const g = ctx.createLinearGradient(sh.x, sh.y, sh.x - sh.vx * tail, sh.y - sh.vy * tail);
              g.addColorStop(0, `rgba(240,244,255,${0.7 * sh.life})`);
              g.addColorStop(1, "rgba(240,244,255,0)");
              ctx.strokeStyle = g;
              ctx.lineWidth = 1.2;
              ctx.lineCap = "round";
              ctx.beginPath();
              ctx.moveTo(sh.x, sh.y);
              ctx.lineTo(sh.x - sh.vx * tail, sh.y - sh.vy * tail);
              ctx.stroke();
            }
          }
        },
      };
    }
  }
}

function SceneCanvas({ scene }: { scene: SceneId }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let w = 0;
    let h = 0;
    let drawer: Drawer = { draw: () => {}, fps: 30 };
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawer = makeDrawer(scene, w, h);
    };
    resize();

    // 마우스를 따라 아주 살짝 움직이는 시차 효과(터치 기기에서는 끔)
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    let tx = 0;
    let ty = 0;
    let px = 0;
    let py = 0;
    const onPointer = (e: PointerEvent) => {
      tx = (e.clientX / Math.max(1, w)) * 2 - 1;
      ty = (e.clientY / Math.max(1, h)) * 2 - 1;
    };
    if (finePointer) window.addEventListener("pointermove", onPointer, { passive: true });

    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const minGap = 1000 / drawer.fps - 2;
      if (last && now - last < minGap) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / drawer.fps;
      last = now;
      const t = now / 1000;
      const k = Math.min(1, dt * 1.8);
      px += (tx + Math.sin(t * 0.05) * 0.25 - px) * k;
      py += (ty + Math.cos(t * 0.04) * 0.2 - py) * k;
      ctx.clearRect(0, 0, w, h);
      drawer.draw(ctx, w, h, t, dt, px, py);
    };
    const start = () => {
      if (raf) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    // 탭이 가려지면 그리기를 멈춥니다
    const onVisibility = () => (document.hidden ? stop() : start());
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("resize", resize);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", resize);
      if (finePointer) window.removeEventListener("pointermove", onPointer);
    };
  }, [scene]);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full animate-fade-in" aria-hidden="true" />;
}

export default function Scene({ scene, phase, dimmed }: { scene: SceneId; phase: Phase; dimmed?: boolean }) {
  const reduced = useReducedMotion();
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-ink" aria-hidden="true">
      {SCENES.map((id) => (
        <div
          key={id}
          className="scene-layer absolute inset-0"
          style={{ background: GRADIENTS[id], opacity: id === scene ? 1 : 0 }}
        />
      ))}
      {!reduced && <SceneCanvas key={scene} scene={scene} />}
      {/* 단계별 색조 */}
      {PHASES.map((p) => (
        <div
          key={p}
          className="scene-layer absolute inset-0"
          style={{ background: PHASE_TINT[p], opacity: p === phase ? 1 : 0 }}
        />
      ))}
      {/* 글자 가독성을 위한 비네트 */}
      <div
        className="absolute inset-0 transition-opacity duration-1000"
        style={{
          background:
            "radial-gradient(130% 95% at 50% 42%, transparent 38%, rgba(3,5,10,0.62) 100%), linear-gradient(180deg, rgba(3,5,10,0.28) 0%, transparent 18%, transparent 78%, rgba(3,5,10,0.4) 100%)",
          opacity: dimmed ? 1 : 0.85,
        }}
      />
      {/* 집중 모드에서는 주변을 한 번 더 가라앉힙니다 */}
      <div
        className="absolute inset-0 bg-black transition-opacity duration-1000"
        style={{ opacity: dimmed ? 0.22 : 0 }}
      />
      <div className="grain absolute inset-0 opacity-[0.045]" />
    </div>
  );
}
