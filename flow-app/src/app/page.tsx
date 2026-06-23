"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { Activity, AudioLines, Clock3, CloudSun, Mic, Move } from "lucide-react";
import FlowScene, {
  type AudioSnapshot,
  type DragVector,
  type OrganismForm,
  type WeatherSnapshot,
} from "@/components/flow-scene";

type PermissionState = "idle" | "requesting" | "granted" | "denied" | "unsupported";

type Coordinates = {
  latitude: number;
  longitude: number;
  source: "live" | "fallback";
};

type AudioRuntime = {
  context: AudioContext;
  stream: MediaStream;
  frameId: number;
};

type PointerState = {
  id: number;
  startX: number;
  startY: number;
  moved: boolean;
  startedAt: number;
};

const FORM_SEQUENCE: OrganismForm[] = ["seed", "bloom", "flock", "mist"];

const defaultAudio: AudioSnapshot = {
  volume: 0,
  bass: 0,
  treble: 0,
  state: "静息",
};

const defaultWeather: WeatherSnapshot = {
  temperature: 24,
  windSpeed: 3,
  weatherCode: 1,
  isDay: true,
  label: "晴朗",
  source: "fallback",
};

const zeroDrag: DragVector = { x: 0, y: 0 };

const fallbackCoordinates = {
  latitude: 31.2304,
  longitude: 121.4737,
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const averageRange = (values: Uint8Array, start: number, end: number) => {
  const safeEnd = Math.max(end, start + 1);
  let total = 0;

  for (let index = start; index < safeEnd; index += 1) {
    total += values[index] ?? 0;
  }

  return total / (safeEnd - start) / 255;
};

const mapWeatherLabel = (code: number) => {
  if (code === 0) return "晴朗";
  if (code <= 2) return "微云";
  if (code === 3) return "阴云";
  if (code === 45 || code === 48) return "雾";
  if (code >= 51 && code <= 57) return "细雨";
  if (code >= 61 && code <= 67) return "降雨";
  if (code >= 71 && code <= 77) return "降雪";
  if (code >= 80 && code <= 82) return "阵雨";
  if (code >= 85 && code <= 86) return "雪阵";
  if (code >= 95) return "雷暴";
  return "流动";
};

const mapTimeBand = (hour: number) => {
  if (hour < 5) return "夜流";
  if (hour < 8) return "晨雾";
  if (hour < 12) return "初明";
  if (hour < 17) return "日相";
  if (hour < 20) return "暮光";
  return "深蓝";
};

const mapFormLabel = (form: OrganismForm) => {
  switch (form) {
    case "seed":
      return "种核";
    case "bloom":
      return "生长";
    case "flock":
      return "聚群";
    default:
      return "消散";
  }
};

const mapPermissionLabel = (permission: PermissionState) => {
  switch (permission) {
    case "requesting":
      return "正在聆听";
    case "granted":
      return "麦克风在线";
    case "denied":
      return "麦克风未开启";
    case "unsupported":
      return "当前环境不支持";
    default:
      return "待唤醒";
  }
};

const mapSourceLabel = (source: WeatherSnapshot["source"]) => {
  switch (source) {
    case "live":
      return "现场天气";
    case "fallback":
      return "上海基准";
    default:
      return "天气离线";
  }
};

const resolveCoordinates = async (): Promise<Coordinates> => {
  if (!("geolocation" in navigator)) {
    return { ...fallbackCoordinates, source: "fallback" };
  }

  return new Promise((resolve) => {
    let settled = false;

    const finish = (value: Coordinates) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };

    const timer = window.setTimeout(() => {
      finish({ ...fallbackCoordinates, source: "fallback" });
    }, 4500);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        window.clearTimeout(timer);
        finish({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          source: "live",
        });
      },
      () => {
        window.clearTimeout(timer);
        finish({ ...fallbackCoordinates, source: "fallback" });
      },
      {
        enableHighAccuracy: false,
        timeout: 4000,
        maximumAge: 10 * 60 * 1000,
      },
    );
  });
};

const timeFormatter = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const formatPercent = (value: number) => `${Math.round(value * 100)}%`;

export default function Home() {
  const introRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const audioRuntimeRef = useRef<AudioRuntime | null>(null);
  const pointerStateRef = useRef<PointerState | null>(null);

  const [now, setNow] = useState(() => new Date());
  const [audio, setAudio] = useState<AudioSnapshot>(defaultAudio);
  const [weather, setWeather] = useState<WeatherSnapshot>(defaultWeather);
  const [permission, setPermission] = useState<PermissionState>("idle");
  const [started, setStarted] = useState(false);
  const [introHidden, setIntroHidden] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [form, setForm] = useState<OrganismForm>("seed");
  const [holding, setHolding] = useState(false);
  const [drag, setDrag] = useState<DragVector>(zeroDrag);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!panelRef.current) {
      return;
    }

    const animation = gsap.fromTo(
      panelRef.current,
      { autoAlpha: 0, y: 24 },
      { autoAlpha: 1, y: 0, duration: 1, ease: "power3.out", delay: 0.2 },
    );

    return () => {
      animation.kill();
    };
  }, []);

  useEffect(() => {
    if (!introRef.current) {
      return;
    }

    if (permission === "granted") {
      const animation = gsap.to(introRef.current, {
        autoAlpha: 0,
        y: -18,
        duration: 0.9,
        ease: "power3.out",
        onComplete: () => setIntroHidden(true),
      });

      return () => {
        animation.kill();
      };
    }

    const animation = gsap.to(introRef.current, {
      autoAlpha: 1,
      y: 0,
      duration: 0.4,
      ease: "power2.out",
    });

    return () => {
      animation.kill();
    };
  }, [permission]);

  const stopAudio = useCallback(() => {
    const runtime = audioRuntimeRef.current;
    if (!runtime) {
      return;
    }

    window.cancelAnimationFrame(runtime.frameId);
    runtime.stream.getTracks().forEach((track) => track.stop());
    void runtime.context.close();
    audioRuntimeRef.current = null;
  }, []);

  useEffect(() => {
    return () => stopAudio();
  }, [stopAudio]);

  const loadWeather = useCallback(async () => {
    const coordinates = await resolveCoordinates();

    try {
      const params = new URLSearchParams({
        latitude: coordinates.latitude.toString(),
        longitude: coordinates.longitude.toString(),
        current: "temperature_2m,weather_code,wind_speed_10m,is_day",
        timezone: "auto",
      });

      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`weather ${response.status}`);
      }

      const data = await response.json();
      const current = data.current;

      setWeather({
        temperature: Number(current.temperature_2m ?? defaultWeather.temperature),
        windSpeed: Number(current.wind_speed_10m ?? defaultWeather.windSpeed),
        weatherCode: Number(current.weather_code ?? defaultWeather.weatherCode),
        isDay: Number(current.is_day ?? 1) === 1,
        label: mapWeatherLabel(Number(current.weather_code ?? defaultWeather.weatherCode)),
        source: coordinates.source,
      });
    } catch {
      setWeather({
        ...defaultWeather,
        source: coordinates.source === "live" ? "unavailable" : "fallback",
      });
    }
  }, []);

  useEffect(() => {
    const kickoff = window.setTimeout(() => {
      void loadWeather();
    }, 0);

    const timer = window.setInterval(() => {
      void loadWeather();
    }, 15 * 60 * 1000);

    return () => {
      window.clearTimeout(kickoff);
      window.clearInterval(timer);
    };
  }, [loadWeather]);

  const startAudio = useCallback(async () => {
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      throw new Error("unsupported");
    }

    const AudioContextClass =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioContextClass) {
      throw new Error("unsupported");
    }

    stopAudio();

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const context = new AudioContextClass();
    await context.resume();

    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.86;

    const source = context.createMediaStreamSource(stream);
    source.connect(analyser);

    const frequency = new Uint8Array(analyser.frequencyBinCount);
    const waveform = new Uint8Array(analyser.fftSize);
    let frameId = 0;
    let lastUiUpdate = 0;

    const tick = () => {
      analyser.getByteFrequencyData(frequency);
      analyser.getByteTimeDomainData(waveform);

      let sum = 0;
      for (let index = 0; index < waveform.length; index += 1) {
        const normalized = waveform[index] / 128 - 1;
        sum += normalized * normalized;
      }

      const volume = Math.sqrt(sum / waveform.length);
      const bass = averageRange(frequency, 0, Math.floor(frequency.length * 0.08));
      const treble = averageRange(
        frequency,
        Math.floor(frequency.length * 0.55),
        Math.floor(frequency.length * 0.95),
      );

      const nowTick = performance.now();
      if (nowTick - lastUiUpdate > 50) {
        lastUiUpdate = nowTick;

        let state: AudioSnapshot["state"] = "静息";
        if (volume < 0.018 && bass < 0.08) {
          state = "消散";
        } else if (volume < 0.055) {
          state = "静息";
        } else if (volume < 0.12) {
          state = "响应";
        } else {
          state = "增强";
        }

        setAudio({
          volume: clamp(volume * 1.75, 0, 1),
          bass: clamp(bass * 1.2, 0, 1),
          treble: clamp(treble * 1.25, 0, 1),
          state,
        });
      }

      frameId = window.requestAnimationFrame(tick);
      audioRuntimeRef.current = { context, stream, frameId };
    };

    tick();
  }, [stopAudio]);

  const requestActivation = useCallback(async () => {
    setStarted(true);
    setErrorMessage(null);
    setPermission("requesting");
    void loadWeather();

    try {
      await startAudio();
      setPermission("granted");
    } catch (error) {
      stopAudio();
      setAudio(defaultAudio);

      if (error instanceof Error && error.message === "unsupported") {
        setPermission("unsupported");
        setErrorMessage("当前浏览器无法访问麦克风。请换用支持 WebAudio 的桌面浏览器。");
        return;
      }

      setPermission("denied");
      setErrorMessage("请允许麦克风权限，让生命体真正被你的声音唤醒。");
    }
  }, [loadWeather, startAudio, stopAudio]);

  const cycleForm = useCallback(() => {
    setForm((current) => {
      const index = FORM_SEQUENCE.indexOf(current);
      return FORM_SEQUENCE[(index + 1) % FORM_SEQUENCE.length];
    });
  }, []);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!introHidden) {
        return;
      }

      pointerStateRef.current = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
        startedAt: performance.now(),
      };

      setHolding(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [introHidden],
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const pointer = pointerStateRef.current;
      if (!pointer || pointer.id !== event.pointerId) {
        return;
      }

      const bounds = event.currentTarget.getBoundingClientRect();
      const offsetX = event.clientX - pointer.startX;
      const offsetY = event.clientY - pointer.startY;
      if (Math.abs(offsetX) > 10 || Math.abs(offsetY) > 10) {
        pointer.moved = true;
      }

      const normalizedX = clamp(offsetX / Math.max(bounds.width * 0.22, 1), -1, 1);
      const normalizedY = clamp(offsetY / Math.max(bounds.height * 0.22, 1), -1, 1);
      setDrag({ x: normalizedX, y: normalizedY });
    },
    [],
  );

  const endPointer = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const pointer = pointerStateRef.current;
      if (!pointer || pointer.id !== event.pointerId) {
        return;
      }

      const duration = performance.now() - pointer.startedAt;
      const shouldCycle = !pointer.moved && duration < 260;

      pointerStateRef.current = null;
      setHolding(false);
      setDrag(zeroDrag);

      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }

      if (shouldCycle) {
        cycleForm();
      }
    },
    [cycleForm],
  );

  const cancelPointer = useCallback(() => {
    pointerStateRef.current = null;
    setHolding(false);
    setDrag(zeroDrag);
  }, []);

  const currentTime = useMemo(() => timeFormatter.format(now), [now]);
  const timeBand = useMemo(() => mapTimeBand(now.getHours()), [now]);
  const startLabel =
    permission === "requesting" ? "正在进入" : permission === "denied" ? "再次唤醒" : "进入场域";

  return (
    <main
      className="relative min-h-screen overflow-hidden bg-[#02030a] text-[#f3f7ff] touch-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointer}
      onPointerCancel={cancelPointer}
      onPointerLeave={cancelPointer}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(136,210,255,0.08),transparent_36%),linear-gradient(180deg,rgba(7,10,20,0.15)_0%,rgba(2,3,10,0.9)_100%)]" />
      <FlowScene
        audio={audio}
        weather={weather}
        hour={now.getHours() + now.getMinutes() / 60}
        active={started}
        form={form}
        holding={holding}
        drag={drag}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between px-5 py-5 md:px-8 md:py-7">
        <div className="max-w-[14rem]">
          <p className="text-[11px] uppercase tracking-[0.32em] text-white/45">Flow · 流</p>
          <h1 className="mt-3 text-2xl font-medium text-white/92 md:text-3xl">Digital Organism</h1>
        </div>
        <div className="rounded-[8px] border border-white/10 bg-white/6 px-3 py-2 text-right backdrop-blur-md">
          <p className="text-[10px] uppercase tracking-[0.28em] text-white/45">Time Band</p>
          <p className="mt-1 text-sm text-white/85">{timeBand}</p>
          <p className="mt-2 text-[10px] uppercase tracking-[0.28em] text-white/45">Form</p>
          <p className="mt-1 text-sm text-white/85">{mapFormLabel(form)}</p>
        </div>
      </div>

      <div
        ref={panelRef}
        className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-6 px-5 pb-5 md:px-8 md:pb-8"
      >
        <div className="grid gap-3 md:grid-cols-[1.2fr_0.95fr]">
          <section className="rounded-[8px] border border-white/10 bg-white/6 p-4 backdrop-blur-md md:p-5">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-white/45">
                  <Mic size={14} strokeWidth={1.6} />
                  Voice
                </div>
                <p className="mt-3 text-lg text-white/92 md:text-xl">{mapPermissionLabel(permission)}</p>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-white/45">
                  <Activity size={14} strokeWidth={1.6} />
                  State
                </div>
                <p className="mt-3 text-lg text-white/92 md:text-xl">{audio.state}</p>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-white/45">
                  <Clock3 size={14} strokeWidth={1.6} />
                  Time
                </div>
                <p className="mt-3 text-lg text-white/92 md:text-xl">{currentTime}</p>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.24em] text-white/45">
                  <CloudSun size={14} strokeWidth={1.6} />
                  Climate
                </div>
                <p className="mt-3 text-lg text-white/92 md:text-xl">{weather.label}</p>
              </div>
            </div>
          </section>

          <section className="rounded-[8px] border border-white/10 bg-white/6 p-4 backdrop-blur-md md:p-5">
            <div className="grid grid-cols-2 gap-x-4 gap-y-5">
              <div>
                <p className="text-[10px] uppercase tracking-[0.24em] text-white/45">Volume</p>
                <p className="mt-2 text-base text-white/88">{formatPercent(audio.volume)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.24em] text-white/45">Bass Drift</p>
                <p className="mt-2 text-base text-white/88">{formatPercent(audio.bass)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.24em] text-white/45">Treble Split</p>
                <p className="mt-2 text-base text-white/88">{formatPercent(audio.treble)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.24em] text-white/45">Wind</p>
                <p className="mt-2 text-base text-white/88">{weather.windSpeed.toFixed(1)} m/s</p>
              </div>
            </div>
          </section>
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-white/44">
          <div className="flex items-center gap-2">
            <AudioLines size={14} strokeWidth={1.6} />
            <span>{mapFormLabel(form)} · {weather.temperature.toFixed(1)}°C · {mapSourceLabel(weather.source)}</span>
          </div>
          <div className="flex items-center gap-2 text-right">
            <Move size={14} strokeWidth={1.6} />
            <span>单击切形 · 长按聚合 · 拖拽引流</span>
          </div>
        </div>
      </div>

      {!introHidden ? (
        <div className="absolute inset-0 flex items-center justify-center px-5">
          <div
            ref={introRef}
            className="w-full max-w-[30rem] rounded-[8px] border border-white/12 bg-black/30 p-6 text-center shadow-[0_0_80px_rgba(58,120,255,0.08)] backdrop-blur-xl md:p-8"
          >
            <p className="text-[11px] uppercase tracking-[0.32em] text-white/45">Flow · 流</p>
            <h2 className="mt-4 text-3xl font-medium text-white/92 md:text-4xl">声音唤醒生命体</h2>
            <p className="mt-4 text-sm leading-7 text-white/58">Voice · Time · Weather</p>

            <div className="mt-8 flex justify-center">
              <button
                type="button"
                onClick={() => void requestActivation()}
                disabled={permission === "requesting"}
                className="pointer-events-auto inline-flex h-12 min-w-[11rem] items-center justify-center gap-2 rounded-[8px] border border-white/16 bg-white/10 px-5 text-sm text-white transition duration-300 hover:bg-white/16 disabled:cursor-wait disabled:opacity-70"
              >
                <Mic size={16} strokeWidth={1.8} />
                {startLabel}
              </button>
            </div>

            {errorMessage ? (
              <p className="mt-5 text-sm leading-6 text-[#ffd7ba]">{errorMessage}</p>
            ) : (
              <p className="mt-5 text-sm leading-6 text-white/48">允许麦克风后，生命体会在 10 秒内对你的声音作出明显响应。</p>
            )}
          </div>
        </div>
      ) : null}
    </main>
  );
}


