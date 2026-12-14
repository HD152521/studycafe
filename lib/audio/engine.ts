"use client";

// Web Audio API로 실시간 생성하는 앰비언트 사운드 엔진.
// 오디오 파일이나 외부 리소스 없이 노이즈 버퍼·필터·오실레이터만으로 소리를 만듭니다.

import { SOUND_IDS, type SoundId, type Volumes, zeroVolumes } from "../sounds";

export type EngineStatus = "idle" | "running" | "suspended" | "unsupported";
export type ChimeKind = "toBreak" | "toFocus";

type NoiseKind = "white" | "pink" | "brown";

interface Voice {
  stop: () => void;
}

interface Channel {
  out: GainNode;
  voice: Voice | null;
  stopTimer: number | null;
}

type Ctor = typeof AudioContext;

/** 소리마다 체감 크기를 맞추기 위한 기본 게인 */
const BASE_GAIN: Record<SoundId, number> = {
  rain: 0.9,
  cafe: 0.95,
  waves: 0.9,
  fire: 1,
  wind: 0.9,
  white: 0.32,
  pink: 0.55,
  brown: 0.85,
};

const SMOOTH = 0.12; // setTargetAtTime 시간 상수(초) — 클릭/팝 없이 부드럽게

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function getCtor(): Ctor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

class AmbientEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private channels = new Map<SoundId, Channel>();
  private buffers = new Map<NoiseKind, AudioBuffer>();
  private volumes: Volumes = zeroVolumes();
  private masterVolume = 0.8;
  private muted = false;
  private status: EngineStatus = "idle";
  private listeners = new Set<() => void>();

  /* ─── 상태 구독 (useSyncExternalStore) ─── */

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getStatus = (): EngineStatus => {
    if (this.status === "idle" && typeof window !== "undefined" && !getCtor()) {
      this.status = "unsupported";
    }
    return this.status;
  };

  private setStatus(s: EngineStatus) {
    if (this.status === s) return;
    this.status = s;
    this.listeners.forEach((l) => l());
  }

  private syncStatus() {
    if (!this.ctx) return;
    this.setStatus(this.ctx.state === "running" ? "running" : "suspended");
  }

  /**
   * 사용자 제스처(클릭·키 입력) 안에서 호출하세요.
   * 오디오 컨텍스트를 만들거나 다시 깨웁니다.
   */
  ensure(): boolean {
    const Ctor = getCtor();
    if (!Ctor) {
      this.setStatus("unsupported");
      return false;
    }
    try {
      if (!this.ctx) {
        const ctx = new Ctor({ latencyHint: "playback" });
        this.ctx = ctx;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 12;
        comp.ratio.value = 4;
        comp.attack.value = 0.01;
        comp.release.value = 0.3;
        const master = ctx.createGain();
        master.gain.value = 0; // 0에서 천천히 올라옵니다(페이드 인)
        const bus = ctx.createGain();
        bus.gain.value = 0.85;
        bus.connect(comp).connect(master).connect(ctx.destination);
        this.master = master;
        this.bus = bus;
        ctx.addEventListener("statechange", () => this.syncStatus());
        this.applyMaster(0.6);
        for (const id of SOUND_IDS) this.applyVolume(id);
      }
      if (this.ctx.state !== "running") {
        void this.ctx.resume().then(
          () => this.syncStatus(),
          () => this.syncStatus(),
        );
      }
      this.syncStatus();
      return true;
    } catch {
      this.setStatus("unsupported");
      return false;
    }
  }

  get hasContext() {
    return this.ctx !== null;
  }

  /* ─── 볼륨 ─── */

  setVolumes(v: Volumes) {
    for (const id of SOUND_IDS) {
      if (this.volumes[id] !== v[id]) {
        this.volumes[id] = v[id];
        this.applyVolume(id);
      }
    }
  }

  setMaster(volume: number, muted: boolean) {
    this.masterVolume = volume;
    this.muted = muted;
    this.applyMaster();
  }

  private applyMaster(tau = SMOOTH) {
    if (!this.ctx || !this.master) return;
    const target = this.muted ? 0 : this.masterVolume * this.masterVolume;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(target, t, tau);
  }

  private applyVolume(id: SoundId) {
    const ctx = this.ctx;
    if (!ctx || !this.bus) return;
    const v = this.volumes[id];
    let ch = this.channels.get(id);
    if (!ch) {
      if (v <= 0) return;
      const out = ctx.createGain();
      out.gain.value = 0;
      out.connect(this.bus);
      ch = { out, voice: null, stopTimer: null };
      this.channels.set(id, ch);
    }
    const t = ctx.currentTime;
    const target = v * v * BASE_GAIN[id];
    ch.out.gain.cancelScheduledValues(t);
    if (v > 0) {
      if (ch.stopTimer !== null) {
        window.clearTimeout(ch.stopTimer);
        ch.stopTimer = null;
      }
      if (!ch.voice) {
        ch.out.gain.setValueAtTime(0, t);
        ch.voice = this.createVoice(id, ch.out);
        ch.out.gain.setTargetAtTime(target, t, 0.6); // 새로 켜는 소리는 천천히 페이드 인
      } else {
        ch.out.gain.setTargetAtTime(target, t, SMOOTH);
      }
    } else {
      ch.out.gain.setTargetAtTime(0, t, 0.25); // 페이드 아웃
      if (ch.voice && ch.stopTimer === null) {
        const channel = ch;
        channel.stopTimer = window.setTimeout(() => {
          channel.stopTimer = null;
          if (this.volumes[id] <= 0 && channel.voice) {
            channel.voice.stop();
            channel.voice = null;
          }
        }, 2000);
      }
    }
  }

  /* ─── 전환 알림음 ─── */

  chime(kind: ChimeKind, volume: number) {
    const ctx = this.ctx;
    if (!ctx || volume <= 0) return;
    const play = () => {
      const out = ctx.createGain();
      out.gain.value = 0.28 * volume;
      out.connect(ctx.destination);
      const notes = kind === "toBreak" ? [783.99, 523.25] : [523.25, 783.99];
      const t0 = ctx.currentTime + 0.05;
      notes.forEach((f, i) => this.bell(out, f, t0 + i * 0.32, i === notes.length - 1 ? 2.4 : 1.4));
      window.setTimeout(() => out.disconnect(), 4000);
    };
    if (ctx.state === "running") play();
    else
      ctx.resume().then(
        () => {
          if (ctx.state === "running") play();
        },
        () => undefined,
      );
  }

  private bell(dest: AudioNode, freq: number, t: number, decay: number) {
    const ctx = this.ctx!;
    const partials: Array<[number, number]> = [
      [1, 1],
      [2.01, 0.28],
      [3.02, 0.12],
      [4.17, 0.05],
    ];
    for (const [ratio, amp] of partials) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.012);
      g.gain.setTargetAtTime(0, t + 0.012, decay / (ratio * 4));
      osc.connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + decay + 0.5);
    }
  }

  /* ─── 소리 생성 ─── */

  private noise(kind: NoiseKind): AudioBuffer {
    const cached = this.buffers.get(kind);
    if (cached) return cached;
    const ctx = this.ctx!;
    const seconds = 6;
    const len = Math.floor(ctx.sampleRate * seconds);
    const fade = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      // 반복 이음새에서 튀는 소리가 나지 않도록 끝부분을 앞부분에 크로스페이드합니다.
      const raw = new Float32Array(len + fade);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
      for (let i = 0; i < raw.length; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === "white") {
          raw[i] = w * 0.5;
        } else if (kind === "pink") {
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856;
          b4 = 0.55 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.016898;
          raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
          b6 = w * 0.115926;
        } else {
          last = (last + 0.02 * w) / 1.02;
          raw[i] = last * 3.5;
        }
      }
      const data = buf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        if (i < fade) {
          const k = i / fade;
          data[i] = raw[i] * k + raw[len + i] * (1 - k);
        } else {
          data[i] = raw[i];
        }
      }
    }
    this.buffers.set(kind, buf);
    return buf;
  }

  private loop(kind: NoiseKind): AudioBufferSourceNode {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise(kind);
    src.loop = true;
    src.start(ctx.currentTime, rand(0, 5));
    return src;
  }

  private filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  private gain(v: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.value = v;
    return g;
  }

  private panner(p: number): AudioNode {
    const ctx = this.ctx!;
    if (typeof ctx.createStereoPanner === "function") {
      const n = ctx.createStereoPanner();
      n.pan.value = p;
      return n;
    }
    return ctx.createGain();
  }

  /** 짧은 노이즈 알갱이(빗방울·장작 튀는 소리) */
  private grain(
    dest: AudioNode,
    t: number,
    opts: { type: BiquadFilterType; freq: number; q: number; peak: number; decay: number; pan: number },
  ) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise("white");
    const f = this.filter(opts.type, opts.freq, opts.q);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(opts.peak, t + 0.0015);
    g.gain.setTargetAtTime(0, t + 0.0015, opts.decay);
    const p = this.panner(opts.pan);
    src.connect(f).connect(g).connect(p).connect(dest);
    src.start(t, rand(0, 5));
    src.stop(t + opts.decay * 8 + 0.02);
    src.onended = () => p.disconnect();
  }

  /** 짧은 사인파 소리(물방울, 잔 부딪히는 소리) */
  private tone(
    dest: AudioNode,
    t: number,
    opts: { freq: number; peak: number; decay: number; pan: number; glide?: number },
  ) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(opts.freq, t);
    if (opts.glide) osc.frequency.exponentialRampToValueAtTime(opts.freq * opts.glide, t + 0.05);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(opts.peak, t + 0.003);
    g.gain.setTargetAtTime(0, t + 0.003, opts.decay);
    const p = this.panner(opts.pan);
    osc.connect(g).connect(p).connect(dest);
    osc.start(t);
    osc.stop(t + opts.decay * 8 + 0.05);
    osc.onended = () => p.disconnect();
  }

  /**
   * 오디오 시계 기준으로 조금 앞서 이벤트를 예약하는 스케줄러.
   * 메인 스레드 타이머가 늦어져도(백그라운드 탭) 소리가 끊기지 않도록 넉넉히 미리 예약합니다.
   */
  private scheduler(fn: (from: number, to: number) => void): () => void {
    const ctx = this.ctx!;
    let until = ctx.currentTime;
    const run = () => {
      const now = ctx.currentTime;
      if (until < now) until = now;
      const end = now + 1.6;
      if (end > until) {
        fn(until, end);
        until = end;
      }
    };
    run();
    const id = window.setInterval(run, 250);
    return () => window.clearInterval(id);
  }

  /** 평균 rate(회/초)의 무작위 사건 시각을 만들어 줍니다. */
  private poisson(rate: number, emit: (t: number) => void): (from: number, to: number) => void {
    let next = -1;
    return (from, to) => {
      if (next < from) next = from + -Math.log(1 - Math.random()) / rate;
      while (next < to) {
        emit(next);
        next += -Math.log(1 - Math.random()) / rate;
      }
    };
  }

  private createVoice(id: SoundId, out: GainNode): Voice {
    const nodes: AudioNode[] = [];
    const sources: AudioScheduledSourceNode[] = [];
    const stops: Array<() => void> = [];
    const add = <T extends AudioNode>(n: T) => {
      nodes.push(n);
      return n;
    };
    const src = (kind: NoiseKind) => {
      const s = this.loop(kind);
      sources.push(s);
      return add(s);
    };
    const bus = add(this.gain(1));
    bus.connect(out);

    switch (id) {
      case "white":
        src("white").connect(add(this.filter("lowpass", 9000))).connect(bus);
        break;
      case "pink":
        src("pink").connect(bus);
        break;
      case "brown":
        src("brown").connect(add(this.filter("lowpass", 1200))).connect(bus);
        break;
      case "rain":
        this.buildRain(bus, src, add, stops);
        break;
      case "cafe":
        this.buildCafe(bus, src, add, stops);
        break;
      case "waves":
        this.buildWaves(bus, src, add, stops);
        break;
      case "fire":
        this.buildFire(bus, src, add, stops);
        break;
      case "wind":
        this.buildWind(bus, src, add, stops);
        break;
    }

    return {
      stop: () => {
        stops.forEach((s) => s());
        for (const s of sources) {
          try {
            s.stop();
          } catch {
            /* 이미 멈춤 */
          }
        }
        nodes.forEach((n) => n.disconnect());
      },
    };
  }

  private buildRain(
    bus: GainNode,
    src: (k: NoiseKind) => AudioNode,
    add: <T extends AudioNode>(n: T) => T,
    stops: Array<() => void>,
  ) {
    // 고르게 쏟아지는 빗줄기
    src("pink")
      .connect(add(this.filter("highpass", 450)))
      .connect(add(this.filter("lowpass", 6500)))
      .connect(add(this.gain(0.55)))
      .connect(bus);
    // 낮게 깔리는 빗소리 울림
    src("brown").connect(add(this.filter("lowpass", 320))).connect(add(this.gain(0.35))).connect(bus);
    // 가까이 떨어지는 빗방울
    const drops = add(this.gain(1));
    drops.connect(bus);
    const patter = this.poisson(22, (t) =>
      this.grain(drops, t, {
        type: "bandpass",
        freq: rand(1800, 6500),
        q: rand(3, 9),
        peak: Math.pow(Math.random(), 2) * 0.35 + 0.03,
        decay: rand(0.008, 0.025),
        pan: rand(-0.85, 0.85),
      }),
    );
    const plinks = this.poisson(1.4, (t) =>
      this.tone(drops, t, {
        freq: rand(1400, 3200),
        glide: rand(1.3, 1.8),
        peak: rand(0.015, 0.05),
        decay: rand(0.02, 0.05),
        pan: rand(-0.7, 0.7),
      }),
    );
    stops.push(
      this.scheduler((a, b) => {
        patter(a, b);
        plinks(a, b);
      }),
    );
  }

  private buildCafe(
    bus: GainNode,
    src: (k: NoiseKind) => AudioNode,
    add: <T extends AudioNode>(n: T) => T,
    stops: Array<() => void>,
  ) {
    // 실내 공기 소리
    src("brown").connect(add(this.filter("lowpass", 700))).connect(add(this.gain(0.4))).connect(bus);
    // 웅성이는 목소리 대역 — 크기가 천천히 오르내립니다
    const voices = [
      { f: 380, q: 1.1, pan: -0.45 },
      { f: 620, q: 1.4, pan: 0.35 },
      { f: 1000, q: 1.8, pan: 0.05 },
    ].map((v) => {
      const g = add(this.gain(0.15));
      src("pink")
        .connect(add(this.filter("bandpass", v.f, v.q)))
        .connect(g)
        .connect(add(this.panner(v.pan)))
        .connect(bus);
      return { g, f: v.f };
    });
    const murmur = (from: number, to: number) => {
      for (const v of voices) {
        let t = from;
        while (t < to) {
          v.g.gain.setTargetAtTime(rand(0.08, 0.55) * (v.f > 900 ? 0.6 : 1), t, rand(0.12, 0.35));
          t += rand(0.25, 0.7);
        }
      }
    };
    // 잔·스푼 부딪히는 소리
    const clinkBus = add(this.gain(1));
    clinkBus.connect(bus);
    const clinks = this.poisson(0.22, (t) => {
      const f0 = rand(2100, 3400);
      const pan = rand(-0.8, 0.8);
      const peak = rand(0.02, 0.06);
      const ring = (at: number, k: number) => {
        for (const [ratio, amp] of [
          [1, 1],
          [2.76, 0.5],
          [5.4, 0.22],
        ] as const) {
          this.tone(clinkBus, at, { freq: f0 * ratio, peak: peak * amp * k, decay: rand(0.06, 0.16) / ratio + 0.03, pan });
        }
      };
      ring(t, 1);
      if (Math.random() < 0.45) ring(t + rand(0.08, 0.16), 0.6);
    });
    stops.push(
      this.scheduler((a, b) => {
        murmur(a, b);
        clinks(a, b);
      }),
    );
  }

  private buildWaves(
    bus: GainNode,
    src: (k: NoiseKind) => AudioNode,
    add: <T extends AudioNode>(n: T) => T,
    stops: Array<() => void>,
  ) {
    // 바닥에 깔린 바다 소리
    src("pink").connect(add(this.filter("lowpass", 500))).connect(add(this.gain(0.18))).connect(bus);
    // 번갈아 밀려오는 파도 두 겹
    const layers = [-0.35, 0.35].map((pan) => {
      const lp = add(this.filter("lowpass", 400, 0.5));
      const g = add(this.gain(0.05));
      src("brown").connect(lp).connect(g).connect(add(this.panner(pan))).connect(bus);
      const hiss = add(this.gain(0.0));
      src("white").connect(add(this.filter("highpass", 2500))).connect(hiss).connect(add(this.panner(pan))).connect(bus);
      return { lp, g, hiss };
    });
    let next = -1;
    let which = 0;
    stops.push(
      this.scheduler((from, to) => {
        if (next < from) next = from + 0.2;
        while (next < to) {
          const L = layers[which];
          which = 1 - which;
          const t = next;
          const rise = rand(2.2, 3.4);
          const fall = rand(3.6, 4.6);
          const peak = rand(0.55, 0.95);
          L.g.gain.setValueAtTime(0.05, t);
          L.g.gain.linearRampToValueAtTime(peak, t + rise);
          L.g.gain.linearRampToValueAtTime(0.05, t + rise + fall);
          L.lp.frequency.setValueAtTime(380, t);
          L.lp.frequency.exponentialRampToValueAtTime(rand(1300, 2000), t + rise);
          L.lp.frequency.exponentialRampToValueAtTime(380, t + rise + fall);
          L.hiss.gain.setValueAtTime(0, t);
          L.hiss.gain.linearRampToValueAtTime(0, t + rise * 0.7);
          L.hiss.gain.linearRampToValueAtTime(peak * 0.06, t + rise + 0.4);
          L.hiss.gain.linearRampToValueAtTime(0, t + rise + fall);
          // 같은 겹은 이전 파도가 끝난 뒤에만 다시 쓰이도록 간격을 둡니다(겹당 최소 8초 > 최대 8초 파도).
          next += rand(4.1, 6.2);
        }
      }),
    );
  }

  private buildFire(
    bus: GainNode,
    src: (k: NoiseKind) => AudioNode,
    add: <T extends AudioNode>(n: T) => T,
    stops: Array<() => void>,
  ) {
    // 1) 낮게 숨 쉬듯 일렁이는 불길 — 컷오프와 크기가 함께 천천히 출렁입니다
    const roarLp = add(this.filter("lowpass", 420, 0.9));
    const roar = add(this.gain(0.5));
    src("brown").connect(roarLp).connect(roar).connect(bus);
    // 2) 불꽃이 솟을 때 나는 '후욱' 하는 중역 바람
    const whooshBp = add(this.filter("bandpass", 750, 0.9));
    const whoosh = add(this.gain(0.06));
    src("pink").connect(whooshBp).connect(whoosh).connect(bus);
    // 3) 나무 속 수분이 끓는 '치익' 소리 — 가늘고 높게, 가끔 커집니다
    const sizzleBp = add(this.filter("bandpass", 5200, 1.6));
    const sizzle = add(this.gain(0.012));
    src("white").connect(sizzleBp).connect(sizzle).connect(add(this.panner(0.15))).connect(bus);

    let gust = -1;
    let hiss = -1;
    const breathe = (from: number, to: number) => {
      let t = from;
      while (t < to) {
        const lift = Math.random();
        roar.gain.setTargetAtTime(0.32 + lift * 0.38, t, rand(0.15, 0.4));
        roarLp.frequency.setTargetAtTime(300 + lift * 380, t, rand(0.2, 0.5));
        t += rand(0.25, 0.7);
      }
      if (gust < from) gust = from + rand(0.5, 2);
      while (gust < to) {
        const up = rand(0.6, 1.4);
        whoosh.gain.setTargetAtTime(rand(0.12, 0.26), gust, up / 3);
        whooshBp.frequency.setTargetAtTime(rand(600, 1100), gust, up / 2);
        whoosh.gain.setTargetAtTime(0.05, gust + up, rand(0.5, 1));
        gust += rand(2.5, 6);
      }
      if (hiss < from) hiss = from + rand(1, 4);
      while (hiss < to) {
        const len = rand(1, 3);
        sizzle.gain.setTargetAtTime(rand(0.03, 0.06), hiss, len / 4);
        sizzleBp.frequency.setTargetAtTime(rand(4200, 7000), hiss, len / 3);
        sizzle.gain.setTargetAtTime(0.012, hiss + len, len / 3);
        hiss += rand(4, 10);
      }
    };

    const crackleBus = add(this.gain(1));
    crackleBus.connect(bus);
    // 가늘고 날카로운 '틱'
    const tick = (t: number, scale: number, pan: number) =>
      this.grain(crackleBus, t, {
        type: "highpass",
        freq: rand(1800, 5000),
        q: 0.7,
        peak: (Math.pow(Math.random(), 2.5) * 0.5 + 0.05) * scale,
        decay: rand(0.0015, 0.008),
        pan,
      });
    // 나무가 갈라지는 '딱' — 중역이 섞여 장작 느낌을 냅니다
    const snap = (t: number, scale: number, pan: number) => {
      this.grain(crackleBus, t, {
        type: "bandpass",
        freq: rand(900, 2400),
        q: rand(1.5, 3.5),
        peak: rand(0.25, 0.55) * scale,
        decay: rand(0.006, 0.02),
        pan,
      });
      tick(t, scale * 0.8, pan);
    };
    // 드문드문 튀는 소리
    const sparse = this.poisson(5, (t) => tick(t, 1, rand(-0.6, 0.6)));
    // 타닥타닥 몰아서 튀는 소리 — 한 자리에서 짧게 연달아 터집니다
    const bursts = this.poisson(0.9, (t) => {
      const pan = rand(-0.6, 0.6);
      const n = 4 + Math.floor(Math.random() * 10);
      const span = rand(0.15, 0.7);
      for (let i = 0; i < n; i++) {
        const at = t + Math.pow(Math.random(), 1.6) * span;
        if (Math.random() < 0.25) snap(at, 0.6, pan + rand(-0.1, 0.1));
        else tick(at, 0.85, pan + rand(-0.1, 0.1));
      }
    });
    const snaps = this.poisson(0.6, (t) => snap(t, 1, rand(-0.5, 0.5)));
    // 송진이 터지는 '퍽' — 낮은 울림 위에 밝은 딱 소리
    const pops = this.poisson(0.18, (t) => {
      const pan = rand(-0.4, 0.4);
      this.grain(crackleBus, t, { type: "bandpass", freq: rand(160, 380), q: 1.2, peak: rand(0.35, 0.6), decay: rand(0.03, 0.06), pan });
      snap(t + 0.002, 1.1, pan);
      // 터진 뒤 불씨가 흩날리는 잔소리
      const embers = 3 + Math.floor(Math.random() * 5);
      for (let i = 0; i < embers; i++) tick(t + rand(0.05, 0.6), 0.35, pan + rand(-0.3, 0.3));
    });
    // 가끔 장작이 무너지며 내려앉는 소리
    let settle = -1;
    const logs = (from: number, to: number) => {
      if (settle < from) settle = from + rand(12, 30);
      while (settle < to) {
        const t = settle;
        const pan = rand(-0.3, 0.3);
        this.grain(crackleBus, t, { type: "lowpass", freq: rand(140, 260), q: 0.8, peak: rand(0.4, 0.6), decay: rand(0.08, 0.14), pan });
        this.grain(crackleBus, t + rand(0.06, 0.15), { type: "lowpass", freq: 200, q: 0.8, peak: rand(0.15, 0.3), decay: 0.1, pan });
        for (let i = 0; i < 14; i++) {
          const at = t + Math.pow(Math.random(), 1.4) * 1.2;
          if (Math.random() < 0.3) snap(at, 0.55, pan + rand(-0.2, 0.2));
          else tick(at, 0.7, pan + rand(-0.2, 0.2));
        }
        // 무너진 직후 불길이 잠깐 확 살아납니다
        whoosh.gain.setTargetAtTime(0.3, t + 0.1, 0.25);
        whoosh.gain.setTargetAtTime(0.05, t + 1.5, 0.8);
        roar.gain.setTargetAtTime(0.75, t + 0.1, 0.2);
        settle += rand(15, 35);
      }
    };
    stops.push(
      this.scheduler((a, b) => {
        breathe(a, b);
        logs(a, b);
        sparse(a, b);
        bursts(a, b);
        snaps(a, b);
        pops(a, b);
      }),
    );
  }

  private buildWind(
    bus: GainNode,
    src: (k: NoiseKind) => AudioNode,
    add: <T extends AudioNode>(n: T) => T,
    stops: Array<() => void>,
  ) {
    const bp = add(this.filter("bandpass", 500, 1.2));
    const g = add(this.gain(0.4));
    src("pink").connect(bp).connect(g).connect(bus);
    const whistleF = add(this.filter("bandpass", 1600, 6));
    const whistle = add(this.gain(0.02));
    src("white").connect(whistleF).connect(whistle).connect(bus);
    src("brown").connect(add(this.filter("lowpass", 200))).connect(add(this.gain(0.25))).connect(bus);
    let next = -1;
    stops.push(
      this.scheduler((from, to) => {
        if (next < from) next = from;
        while (next < to) {
          const t = next;
          const tau = rand(0.8, 2);
          bp.frequency.setTargetAtTime(rand(260, 950), t, tau);
          bp.Q.setTargetAtTime(rand(0.8, 2.2), t, tau);
          g.gain.setTargetAtTime(rand(0.15, 0.75), t, tau);
          whistleF.frequency.setTargetAtTime(rand(1100, 2400), t, tau * 1.5);
          whistle.gain.setTargetAtTime(Math.random() < 0.3 ? rand(0.02, 0.06) : 0.008, t, tau);
          next += rand(1.4, 3.6);
        }
      }),
    );
  }
}

let engine: AmbientEngine | null = null;

export function getEngine(): AmbientEngine {
  if (!engine) engine = new AmbientEngine();
  return engine;
}

export type { AmbientEngine };
