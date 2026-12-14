export const SOUND_IDS = [
  "rain",
  "cafe",
  "waves",
  "fire",
  "wind",
  "white",
  "pink",
  "brown",
] as const;

export type SoundId = (typeof SOUND_IDS)[number];

export type SceneId = "rain" | "cafe" | "waves" | "fire" | "wind" | "noise" | "calm";

export interface SoundMeta {
  id: SoundId;
  label: string;
  hint: string;
  scene: SceneId;
}

export const SOUNDS: Record<SoundId, SoundMeta> = {
  rain: { id: "rain", label: "빗소리", hint: "창밖에 내리는 잔잔한 비", scene: "rain" },
  cafe: { id: "cafe", label: "카페 소음", hint: "웅성임과 가끔 들리는 잔 소리", scene: "cafe" },
  waves: { id: "waves", label: "파도", hint: "밀려왔다 부서지는 바다", scene: "waves" },
  fire: { id: "fire", label: "모닥불", hint: "타닥타닥 장작 타는 소리", scene: "fire" },
  wind: { id: "wind", label: "바람", hint: "멀리서 불어오는 바람", scene: "wind" },
  white: { id: "white", label: "백색 소음", hint: "고르게 퍼지는 쉬— 소리", scene: "noise" },
  pink: { id: "pink", label: "핑크 노이즈", hint: "조금 더 부드러운 잡음", scene: "noise" },
  brown: { id: "brown", label: "브라운 노이즈", hint: "낮고 묵직한 울림", scene: "noise" },
};

export type Volumes = Record<SoundId, number>;

export function zeroVolumes(): Volumes {
  return Object.fromEntries(SOUND_IDS.map((id) => [id, 0])) as Volumes;
}

/** 가장 큰 소리를 기준으로 배경 장면을 고릅니다. */
export function dominantScene(volumes: Volumes): SceneId {
  let best: SoundId | null = null;
  for (const id of SOUND_IDS) {
    if (volumes[id] > 0.001 && (best === null || volumes[id] > volumes[best])) best = id;
  }
  return best ? SOUNDS[best].scene : "calm";
}

export interface BuiltinMix {
  id: string;
  name: string;
  volumes: Partial<Volumes>;
}

export const BUILTIN_MIXES: BuiltinMix[] = [
  { id: "rainy-cafe", name: "비 오는 카페", volumes: { rain: 0.55, cafe: 0.45 } },
  { id: "camp", name: "바닷가 캠프파이어", volumes: { waves: 0.5, fire: 0.6, wind: 0.15 } },
  { id: "cabin", name: "폭풍우 속 오두막", volumes: { rain: 0.7, wind: 0.4, fire: 0.35 } },
  { id: "deep", name: "깊은 몰입", volumes: { brown: 0.6, rain: 0.2 } },
];

export function parseVolumes(raw: unknown): Volumes | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const out = zeroVolumes();
  for (const id of SOUND_IDS) {
    const v = r[id];
    if (typeof v === "number" && Number.isFinite(v)) out[id] = Math.min(1, Math.max(0, v));
  }
  return out;
}
