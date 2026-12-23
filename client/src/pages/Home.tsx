/**
 * Weather Fit — 첫 화면은 "지금 나가서 저녁 7시에 들어오면 무엇을 몇 겹 입나"에 답한다.
 * 두 시각을 고르는 문장, 답 한 줄, 겹 시간표가 한 덩어리이고, 코디·그래프·주간 예보는 그 답을 뒷받침한다.
 * 옷 그림은 그리지 않는다.
 */
import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  CalendarDays,
  Check,
  ChevronDown,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudOff,
  CloudRain,
  CloudSun,
  Download,
  LocateFixed,
  type LucideIcon,
  MapPin,
  RefreshCw,
  Search,
  Share2,
  Snowflake,
  Star,
  Sun,
  Thermometer,
  ThermometerSun,
  Trash2,
  Upload,
  Wind,
  X,
} from "lucide-react";

import DayChart from "@/components/DayChart";
import LayerTimeline from "@/components/LayerTimeline";
import OutingPicker from "@/components/OutingPicker";
import { findGlossary } from "@/data/glossary";
import { OUTFITS, STYLE_LABELS as OUTFIT_STYLE_LABELS } from "@/data/outfits";
import { PROVINCES } from "@/data/regions";
import { type BriefKind, buildBrief } from "@/engine/brief";
import { BAND_RANGE, currentHour, hasHourlyFeels, hourLabel, todayHours, yesterdayDelta } from "@/engine/layers";
import { type OccasionId, occasionTip, withItem } from "@/engine/occasion";
import { BAND_COUNT, backOptions, buildPlan, dayCounts, headlineFor, hourIn, hoursFromNow, isSnowCode, kitFor, leaveOptions, nextDate, rangeLabel, resolveOuting } from "@/engine/plan";
import { BAND_LABELS, BAND_ORDER, alternateOutfit, recommendOutfits, tempBand } from "@/engine/recommend";
import { josa, withJosa } from "@/lib/josa";
import type { TempBand } from "@/types";
import { type WeatherData, clockNow, rebaseToClock, trimDailyToToday, weatherFromUnknown } from "@/lib/weatherSnapshot";

// public/assets는 배포 base(GitHub Pages의 /weather-fit/) 아래에 그대로 놓인다.
// 경로를 하드코딩하면 로컬 개발과 저장소 이름 변경에서 깨지므로 BASE_URL을 기준으로 만든다.
const ASSET_BASE = `${import.meta.env.BASE_URL}assets/`;

// 지역 데이터의 첫 묶음 이름은 "수도권·광역시"라 부산·대구 아래에도 "수도권"이 붙어 보였다.
// 저장된 지역 id(묶음 이름 포함)는 그대로 두고 화면에 보이는 이름만 바꾼다.
/** "4°까지"가 "4°"와 "까지"로 갈려 줄이 바뀌지 않게 붙인다(단어 이음 문자). */
function keepDegree(text: string) {
  return text.replace(/°(?=[가-힣])/g, "°\u2060");
}

function regionLabel(subtitle: string) {
  return subtitle === "수도권·광역시" ? "특별·광역시" : subtitle;
}

// 들어오는 시각을 한 번도 고르지 않은 사람에게 보여 줄 기본값.
const DEFAULT_BACK_HOUR = 19;
// 화면에 돌아왔을 때 이보다 오래된 날씨면 바로 새로 받는다.
const STALE_MS = 10 * 60 * 1000;

// 예보 요청 일수와 주간 예보·주간 준비가 보는 일수를 한 곳에서 맞춘다.
const FORECAST_DAYS = 7;

type City = { id: string; name: string; subtitle: string; latitude: number; longitude: number };
type StyleId = "oldmoney" | "casual" | "formal" | "minimal";
type ToneId = "all" | "cool" | "warm";
type ComfortId = "neutral" | "warmer" | "cooler";
type LoadState = "loading" | "ready" | "error";
type PieceField = "outer" | "top" | "bottom" | "shoes" | "acc";
type LookRecord = { id: string; name: string; cityName: string; temperature?: number; condition?: string; savedAt?: string; wornAt?: string };
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// 전국 10개 권역 161개 지역. 권역별로 묶인 원본을 화면이 쓰는 평면 목록으로 편다.
const CITIES: City[] = PROVINCES.flatMap((province) =>
  province.cities.map((city) => ({
    id: `${province.name}-${city.name}`,
    name: city.name,
    subtitle: province.name,
    latitude: city.latitude,
    longitude: city.longitude,
  })),
);

// 지역 창은 권역별 묶음으로 보여 준다(검색할 때만 한 줄 목록).
const PROVINCE_GROUPS = PROVINCES.map((province) => ({ name: province.name, cities: CITIES.filter((item) => item.subtitle === province.name) }));

const DEFAULT_CITY: City = CITIES.find((c) => c.name === "서울") ?? CITIES[0];

const STYLE_LABELS: Record<StyleId, string> = OUTFIT_STYLE_LABELS;

const STORAGE_KEYS = {
  city: "weatherfit-studio-city",
  style: "weatherfit-studio-style",
  tone: "weatherfit-studio-tone",
  saved: "weatherfit-studio-saved",
  worn: "weatherfit-studio-worn",
  missing: "weatherfit-studio-missing",
  snapshot: "weatherfit-studio-snapshot",
  comfort: "weatherfit-studio-comfort",
  occasion: "weatherfit-studio-occasion",
  checklist: "weatherfit-studio-checklist",
  favoriteCities: "weatherfit-studio-favorite-cities",
  lookRecords: "weatherfit-studio-look-records",
  backHour: "weatherfit-studio-back-hour",
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 브라우저 저장소 사용 불가 상태에서도 핵심 날씨 조회는 계속 가능하다.
  }
}

function weatherSnapshotKey(cityId: string) {
  return `${STORAGE_KEYS.snapshot}-${cityId}`;
}

// 저장된 스냅샷·지역은 모양을 확인한 뒤에만 쓴다 — 예전 형식이나 손상된 값이면 첫 렌더가 TypeError로 죽는다.
function readWeatherSnapshot(key: string) {
  const stored = weatherFromUnknown(readStorage<unknown>(key, null));
  return stored && rebaseToClock(stored, clockNow());
}

/** 받아 둔 예보가 언제 것인지. 오늘이면 시각만, 아니면 날짜까지. */
function snapshotTime(key: string) {
  const time = weatherFromUnknown(readStorage<unknown>(key, null))?.current.time;
  if (!time) return "예전에";
  const clock = formatWeatherTimestamp(time);
  return time.slice(0, 10) === clockNow().slice(0, 10) ? `${clock}에` : `${Number(time.slice(5, 7))}월 ${Number(time.slice(8, 10))}일 ${clock}에`;
}

function readStoredCity() {
  return cityFromUnknown(readStorage<unknown>(STORAGE_KEYS.city, null)) ?? DEFAULT_CITY;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function cityFromUnknown(value: unknown): City | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string" || typeof value.subtitle !== "string" || typeof value.latitude !== "number" || typeof value.longitude !== "number") return null;
  return { id: value.id, name: value.name, subtitle: value.subtitle, latitude: value.latitude, longitude: value.longitude };
}

function citiesFromUnknown(value: unknown): City[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Map(value.map(cityFromUnknown).filter((city): city is City => Boolean(city)).map((city) => [city.id, city])).values());
}

function lookRecordsFromUnknown(value: unknown): Record<string, LookRecord> {
  const candidates = Array.isArray(value) ? value : isRecord(value) ? Object.values(value) : [];
  return candidates.reduce<Record<string, LookRecord>>((records, candidate) => {
    if (!isRecord(candidate) || typeof candidate.id !== "string") return records;
    records[candidate.id] = {
      id: candidate.id,
      name: typeof candidate.name === "string" ? candidate.name : outfitNameForId(candidate.id),
      cityName: typeof candidate.cityName === "string" ? candidate.cityName : "이전 기록",
      temperature: typeof candidate.temperature === "number" ? candidate.temperature : undefined,
      condition: typeof candidate.condition === "string" ? candidate.condition : undefined,
      savedAt: typeof candidate.savedAt === "string" ? candidate.savedAt : undefined,
      wornAt: typeof candidate.wornAt === "string" ? candidate.wornAt : undefined,
    };
    return records;
  }, {});
}

function weatherLabel(code: number) {
  if ([0].includes(code)) return "맑음";
  if ([1, 2].includes(code)) return "대체로 맑음";
  if ([3].includes(code)) return "흐림";
  if ([45, 48].includes(code)) return "안개";
  if ([51, 53, 55, 56, 57].includes(code)) return "이슬비";
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "비";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "눈";
  if ([95, 96, 99].includes(code)) return "뇌우";
  return "변화무쌍";
}

function weatherIcon(code: number) {
  if (code === 0) return Sun;
  if ([1, 2].includes(code)) return CloudSun;
  if (code === 3) return Cloud;
  if ([45, 48].includes(code)) return CloudFog;
  if ([51, 53, 55, 56, 57].includes(code)) return CloudDrizzle;
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return CloudRain;
  if ([71, 73, 75, 77, 85, 86].includes(code)) return Snowflake;
  if ([95, 96, 99].includes(code)) return CloudLightning;
  return CloudSun;
}

function dayName(date: string, short = false) {
  return new Intl.DateTimeFormat("ko-KR", { weekday: short ? "short" : "long" }).format(new Date(`${date}T12:00:00`));
}

// 날짜는 날씨 자료의 기준 시각에서 읽는다 — 어제 받아 둔 자료를 보여 줄 때 오늘 날짜가 붙으면 안 된다.
function formatKoreanDate(value?: string) {
  const parsed = value ? new Date(value) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long" }).format(date);
}

function uvWord(uv: number) {
  if (uv >= 11) return "위험";
  if (uv >= 8) return "매우 높음";
  if (uv >= 6) return "높음";
  if (uv >= 3) return "보통";
  return "낮음";
}

// 현재 위치에 이름을 붙이려고 161곳 가운데 가장 가까운 곳을 찾는다(평면 근사로 충분하다).
function nearestCity(latitude: number, longitude: number): City | null {
  let best: City | null = null;
  let bestDistance = Infinity;
  for (const item of CITIES) {
    const dy = item.latitude - latitude;
    const dx = (item.longitude - longitude) * Math.cos((latitude * Math.PI) / 180);
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) { best = item; bestDistance = distance; }
  }
  // 위도 0.6°(약 65km)보다 멀면 나라 밖이거나 먼바다다 — 엉뚱한 이름을 붙이지 않는다.
  return bestDistance <= 0.6 * 0.6 ? best : null;
}

const BRIEF_ICON: Record<BriefKind, LucideIcon> = {
  thunder: CloudLightning,
  rain: CloudRain,
  snow: Snowflake,
  wind: Wind,
  heat: ThermometerSun,
  uv: Sun,
  feels: Thermometer,
  calm: Check,
};

function formatWeatherTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit" }).format(date);
}

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

function isToday(iso?: string) {
  if (!iso) return false;
  const date = new Date(iso);
  return !Number.isNaN(date.getTime()) && new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(date) === todayKey();
}

function wearing(names: string[]) {
  return names.join(" · ");
}

// 저장 id는 "<코디id>-<상황>" 형태다. 예전 형식("<스타일>-<기온대>-<상황>")으로 저장된
// 기록도 이름을 잃지 않도록 코디 id 조회에 실패하면 스타일 이름으로 되돌린다.
function outfitNameForId(id: string) {
  const outfitId = id.split("-").slice(0, 2).join("-");
  const found = OUTFITS.find((o) => o.id === outfitId);
  if (found) return found.name;
  const styleId = id.split("-")[0] as StyleId;
  return STYLE_LABELS[styleId] ? `${STYLE_LABELS[styleId]} 코디 기록` : "이전 코디 기록";
}

function formatArchiveDate(value?: string) {
  if (!value) return "기록 시점 없음";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "기록 시점 없음";
  return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

export default function Home() {
  const [city, setCity] = useState<City>(readStoredCity);
  const [weather, setWeather] = useState<WeatherData | null>(() => {
    const initialCity = readStoredCity();
    return readWeatherSnapshot(weatherSnapshotKey(initialCity.id)) ?? readWeatherSnapshot(STORAGE_KEYS.snapshot);
  });
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [style, setStyle] = useState<StyleId>(() => readStorage<StyleId>(STORAGE_KEYS.style, "oldmoney"));
  const [tone, setTone] = useState<ToneId>(() => readStorage<ToneId>(STORAGE_KEYS.tone, "all"));
  const [saved, setSaved] = useState<string[]>(() => readStorage<string[]>(STORAGE_KEYS.saved, []));
  const [worn, setWorn] = useState<string[]>(() => readStorage<string[]>(STORAGE_KEYS.worn, []));
  const [missing, setMissing] = useState<string[]>(() => readStorage<string[]>(STORAGE_KEYS.missing, []));
  const [comfort, setComfort] = useState<ComfortId>(() => readStorage<ComfortId>(STORAGE_KEYS.comfort, "neutral"));
  const [occasion, setOccasion] = useState<OccasionId>(() => readStorage<OccasionId>(STORAGE_KEYS.occasion, "any"));
  const [checkedSteps, setCheckedSteps] = useState<string[]>(() => readStorage<string[]>(`${STORAGE_KEYS.checklist}-${todayKey()}`, []));
  const [preparedTomorrow, setPreparedTomorrow] = useState<string[]>(() => readStorage<string[]>("weather-fit-prepared-tomorrow", []));
  const [favoriteCities, setFavoriteCities] = useState<City[]>(() => readStorage<City[]>(STORAGE_KEYS.favoriteCities, []));
  const [lookRecords, setLookRecords] = useState<Record<string, LookRecord>>(() => readStorage<Record<string, LookRecord>>(STORAGE_KEYS.lookRecords, {}));
  // 날씨를 못 불러왔을 때 사용자가 직접 고르는 기온대. 저장하지 않는다 — 날씨가 오면 쓰지 않는다.
  const [manualBand, setManualBand] = useState<TempBand>("mild");
  // 나가는 시각은 그날그날 다르니 저장하지 않고(null = 지금), 들어오는 시각은 평소 시각으로 기억한다.
  const [leaveAt, setLeaveAt] = useState<string | null>(null);
  const [backHour, setBackHour] = useState<number>(() => {
    const stored = readStorage<unknown>(STORAGE_KEYS.backHour, DEFAULT_BACK_HOUR);
    return typeof stored === "number" && Number.isInteger(stored) && stored >= 0 && stored <= 23 ? stored : DEFAULT_BACK_HOUR;
  });
  const [showAllRecords, setShowAllRecords] = useState(false);
  const [locating, setLocating] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  const [citySearch, setCitySearch] = useState("");
  const [notice, setNotice] = useState("");
  const [errorText, setErrorText] = useState("");
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const weatherRequestId = useRef(0);
  const loadedAt = useRef(0);
  const checklistDay = useRef(todayKey());
  const cityTriggerRef = useRef<HTMLButtonElement>(null);
  const cityMenuRef = useRef<HTMLDivElement>(null);
  const citySearchRef = useRef<HTMLInputElement>(null);

  const loadWeather = useCallback(async (target: City, silent = false) => {
    const requestId = ++weatherRequestId.current;
    if (!silent) setLoadState("loading");
    setErrorText("");
    try {
      const params = new URLSearchParams({
        latitude: String(target.latitude),
        longitude: String(target.longitude),
        current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m",
        // 시간별 체감·날씨 코드·자외선은 겹 시간표에, 어제 하루치(past_days)는 "어제 이 시각보다" 비교에 쓴다.
        hourly: "temperature_2m,apparent_temperature,precipitation_probability,weather_code,uv_index",
        daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,uv_index_max",
        forecast_days: String(FORECAST_DAYS),
        past_days: "1",
        timezone: "auto",
      });
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
      if (!response.ok) throw new Error("weather response failed");
      const parsed = weatherFromUnknown(await response.json());
      if (!parsed) throw new Error("unexpected weather response");
      const data = trimDailyToToday(parsed);
      if (requestId !== weatherRequestId.current) return;
      setWeather(data);
      writeStorage(weatherSnapshotKey(target.id), data);
      writeStorage(STORAGE_KEYS.snapshot, data);
      setLoadState("ready");
      loadedAt.current = Date.now();
    } catch {
      if (requestId !== weatherRequestId.current) return;
      const fallback = readWeatherSnapshot(weatherSnapshotKey(target.id));
      setWeather(fallback);
      setLoadState(fallback ? "ready" : "error");
      setErrorText(fallback ? `${target.name} 날씨를 새로 받지 못했어요. ${snapshotTime(weatherSnapshotKey(target.id))} 받아 둔 예보로 보여 드려요.` : "날씨를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
    }
  }, []);

  useEffect(() => {
    const snapshot = readWeatherSnapshot(weatherSnapshotKey(city.id));
    setWeather(snapshot);
    void loadWeather(city, Boolean(snapshot));
  }, [city.id]);

  useEffect(() => {
    const refreshId = window.setInterval(() => void loadWeather(city, true), 15 * 60 * 1000);
    return () => window.clearInterval(refreshId);
  }, [city, loadWeather]);

  // 홈 화면에 설치해 켜 둔 채로 다음 날 다시 열면, 타이머가 멈춰 있던 동안의 묵은 날씨가 보인다.
  // 화면으로 돌아왔을 때 오래됐으면 바로 새로 받고, 날짜가 바뀌었으면 어제 체크한 표시도 비운다.
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - loadedAt.current > STALE_MS) void loadWeather(city, true);
      if (checklistDay.current !== todayKey()) {
        checklistDay.current = todayKey();
        setCheckedSteps(readStorage<string[]>(`${STORAGE_KEYS.checklist}-${todayKey()}`, []));
      }
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [city, loadWeather]);

  useEffect(() => writeStorage(STORAGE_KEYS.city, city), [city]);
  useEffect(() => writeStorage(STORAGE_KEYS.style, style), [style]);
  useEffect(() => writeStorage(STORAGE_KEYS.tone, tone), [tone]);
  useEffect(() => writeStorage(STORAGE_KEYS.saved, saved), [saved]);
  useEffect(() => writeStorage(STORAGE_KEYS.worn, worn), [worn]);
  useEffect(() => writeStorage(STORAGE_KEYS.missing, missing), [missing]);
  useEffect(() => writeStorage(STORAGE_KEYS.comfort, comfort), [comfort]);
  useEffect(() => writeStorage(STORAGE_KEYS.occasion, occasion), [occasion]);
  useEffect(() => writeStorage(`${STORAGE_KEYS.checklist}-${todayKey()}`, checkedSteps), [checkedSteps]);
  useEffect(() => writeStorage("weather-fit-prepared-tomorrow", preparedTomorrow), [preparedTomorrow]);
  useEffect(() => writeStorage(STORAGE_KEYS.favoriteCities, favoriteCities), [favoriteCities]);
  useEffect(() => writeStorage(STORAGE_KEYS.lookRecords, lookRecords), [lookRecords]);
  useEffect(() => writeStorage(STORAGE_KEYS.backHour, backHour), [backHour]);

  useEffect(() => {
    if (!cityOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCityOpen(false);
        requestAnimationFrame(() => cityTriggerRef.current?.focus());
      }
    };
    // 지역 창 바깥을 누르면 닫는다 — 열린 채로 남아 아래 화면을 가리던 문제.
    const closeOnOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (cityMenuRef.current?.contains(target) || cityTriggerRef.current?.contains(target)) return;
      setCityOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    window.addEventListener("pointerdown", closeOnOutside);
    // 좁은 화면에서는 뒤를 가린 큰 창이라, 열려 있는 동안 뒤 화면이 같이 밀리지 않게 한다.
    const lockScroll = window.matchMedia("(max-width: 719px)").matches;
    const previousOverflow = document.body.style.overflow;
    if (lockScroll) document.body.style.overflow = "hidden";
    // 열자마자 바로 검색할 수 있도록 검색칸으로 초점을 옮긴다.
    requestAnimationFrame(() => citySearchRef.current?.focus());
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("pointerdown", closeOnOutside);
      if (lockScroll) document.body.style.overflow = previousOverflow;
      setCitySearch("");
    };
  }, [cityOpen]);

  // 안내 문구는 몇 초 뒤 스스로 사라진다. 닫기 버튼도 그대로 둔다.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const clearInstallPrompt = () => {
      setInstallPrompt(null);
      setNotice("Weather Fit을 앱으로 설치했어요.");
    };
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    window.addEventListener("appinstalled", clearInstallPrompt);
    return () => {
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
      window.removeEventListener("appinstalled", clearInstallPrompt);
    };
  }, []);

  // 밖에 있는 시간만 잘라 계획을 세운다. 화면의 답·시간표·코디·챙길 것이 모두 이 하나를 읽는다.
  const comfortOffset = comfort === "warmer" ? -3 : comfort === "cooler" ? 3 : 0;
  const hours = useMemo(() => (weather ? hoursFromNow(weather) : []), [weather]);
  const leaves = useMemo(() => leaveOptions(hours), [hours]);
  const outing = useMemo(() => resolveOuting(hours, leaveAt, backHour), [hours, leaveAt, backHour]);
  const plan = useMemo(() => (outing ? buildPlan(hours, outing.leave, outing.back, comfortOffset) : null), [hours, outing, comfortOffset]);
  const today = hours[0]?.date ?? weather?.daily.time[0] ?? todayKey();
  const planDate = plan?.hours[0].date ?? today;
  const isTomorrowPlan = planDate !== today;
  const weatherBand = plan ? plan.outfitBand : weather ? tempBand(weather.current.apparent_temperature + comfortOffset) : manualBand;
  const rainChance = plan ? plan.rainMax : weather?.daily.precipitation_probability_max[0] ?? 0;
  const rainRisk = rainChance >= 50;

  // 코디 75벌 데이터셋에서 한 벌을 고른다. 같은 날·같은 조건이면 같은 결과가 나오고,
  // 날짜가 바뀌면 후보 안에서 자연스럽게 돌아간다.
  const { outfit, alternate, rainSwapped } = useMemo(() => {
    const dateKey = weather ? planDate : todayKey();
    const picked = recommendOutfits(style, weatherBand, tone, rainRisk, dateKey)[0];
    // 다른 선택은 한 단계 다른 두께에서 고른다. 더운 날엔 더 가벼운 쪽만 찾고, 없으면(가장 더울 때) 말하지 않는다.
    const isWarm = weatherBand === "warm" || weatherBand === "hot";
    const warmerPick = isWarm ? null : alternateOutfit(style, weatherBand, tone, rainRisk, dateKey, "warmer");
    const otherPick = warmerPick ?? alternateOutfit(style, weatherBand, tone, rainRisk, dateKey, "cooler");
    const extra = occasionTip(occasion, weatherBand);
    // 강수 위험이 높은데도 샌들·캔버스화가 그대로 추천되던 모순을 막는다.
    // 강수량은 보지 않는다 — 1~2mm의 약한 비라도 젖은 노면에서 캔버스화·샌들은 젖는다.
    const swap = rainRisk && !picked.rainOk;
    const accessory = extra ? withItem(picked.items.acc, extra.item) : picked.items.acc ?? "가벼운 소품";
    return {
      outfit: {
        id: picked.id,
        name: picked.name,
        tone: picked.tone,
        outer: picked.items.outer,
        top: picked.items.top,
        bottom: picked.items.bottom,
        shoes: swap ? "방수 레더 더비 슈즈" : picked.items.shoes,
        accessory: swap ? withItem(accessory, "접이식 우산") : accessory,
        tip: picked.tip,
        occasionTip: extra?.tip ?? "",
        point: picked.point,
      },
      alternate: otherPick ? { item: (warmerPick ? otherPick.items.outer : undefined) ?? otherPick.items.top, warmer: Boolean(warmerPick) } : null,
      rainSwapped: swap,
    };
  }, [style, tone, weather, occasion, weatherBand, rainRisk, planDate]);

  const outfitId = `${outfit.id}-${occasion}`;
  const isSaved = saved.includes(outfitId);
  // 같은 코디가 다른 날 다시 나올 수 있다. 오늘 입었다고 말하려면 기록한 날도 오늘이어야 한다.
  const isWorn = worn.includes(outfitId) && isToday(lookRecords[outfitId]?.wornAt);
  const WeatherIcon = weather ? weatherIcon(weather.current.weather_code) : CloudSun;
  // 옷장에 없는 옷 대신 입을 것. 두께(기온대)와 비 대비는 그대로 지키고 종류만 넓힌다.
  const swapFor = (field: PieceField): { replacement: string; detail: string } => {
    const coldBand = weatherBand === "freezing" || weatherBand === "cold";
    if (field === "outer") return coldBand
      ? { replacement: "갖고 있는 가장 두꺼운 코트나 패딩", detail: "색보다 두께가 먼저예요. 안에 한 겹을 더 입어도 좋아요." }
      : { replacement: weatherBand === "chilly" ? "비슷한 두께의 재킷이나 가디건" : "얇은 셔츠나 가디건", detail: "걸쳤다 벗기 쉬운 겉옷이면 충분해요." };
    if (field === "shoes") return rainRisk
      ? { replacement: "발수 운동화나 레인 부츠", detail: "비 예보가 있어 발등과 밑창이 젖지 않는 신발이 좋아요." }
      : { replacement: "같은 색 계열의 편한 스니커즈", detail: "오래 걸어도 편한 신발이면 전체 균형은 그대로예요." };
    if (field === "top") return { replacement: weatherBand === "hot" ? "바람이 잘 통하는 밝은 반팔 셔츠" : "비슷한 두께의 기본 셔츠나 니트", detail: "색보다 두께를 먼저 맞추면 체감은 그대로예요." };
    if (field === "bottom") return { replacement: weatherBand === "hot" ? "가벼운 면 반바지나 와이드 팬츠" : "같은 색 계열의 편한 바지", detail: "소재의 무게만 비슷하면 돼요." };
    return rainRisk
      ? { replacement: "접이식 우산", detail: "오늘은 소품보다 우산이 먼저예요." }
      : { replacement: "작은 가방이나 모자", detail: "늘 쓰는 소지품으로 바꿔도 괜찮아요." };
  };
  const brief = weather && plan ? buildBrief(weather, plan.hours, plan.startsNow) : [];
  const dayPoints = weather ? todayHours(weather, planDate) : [];
  const nowHour = weather ? currentHour(weather) : 0;
  const hasFeelsSeries = weather ? hasHourlyFeels(weather) : false;
  // 챙길 것: 입고 나가는 옷이 아니라 "손에 들거나 가방에 넣을 것"만. 없으면 칸도 없다.
  const extraTip = occasionTip(occasion, weatherBand);
  const snowy = plan?.hours.some((item, i) => plan.wet[i] && item.snow) ?? false;
  const checklist = plan ? [
    ...(plan.wet.some(Boolean) ? [{ id: "weather", label: "우산" }] : []),
    ...(plan.carry.length ? [{ id: "layers", label: wearing(plan.carry.map((layer) => layer.spoken)) }] : []),
    ...(plan.sunny.some(Boolean) ? [{ id: "sun", label: "자외선 차단제" }] : []),
    ...(Math.max(...plan.hours.map((item) => item.feels)) >= 31 ? [{ id: "water", label: "물" }] : []),
    ...(extraTip ? [{ id: "occasion", label: extraTip.item }] : []),
  ] : [];
  // 내일은 아침 8시에 나가 평소 들어오는 시각에 돌아온다고 보고 미리 센다.
  const tomorrow = nextDate(today);
  const tomorrowKey = `${tomorrow}T08:00`;
  const tomorrowOuting = weather && weather.daily.time[1] === tomorrow ? resolveOuting(hours, tomorrowKey, backHour) : null;
  const tomorrowPlan = tomorrowOuting && hours[tomorrowOuting.leave].date === tomorrow ? buildPlan(hours, tomorrowOuting.leave, tomorrowOuting.back, comfortOffset) : null;
  // 주간 예보의 최저~최고 막대는 7일 전체를 한 눈금으로 재야 날마다 비교된다.
  // 최저·최고가 비어 있는 날(잘린 스냅샷 등)부터는 NaN°로 보이지 않도록 자른다. 앞에서부터 자르므로 index는 daily 배열과 맞는다.
  const weekCount = weather ? weather.daily.time.slice(0, FORECAST_DAYS).findIndex((_, i) => !Number.isFinite(weather.daily.temperature_2m_min[i]) || !Number.isFinite(weather.daily.temperature_2m_max[i])) : -1;
  const weekDays = weather ? weather.daily.time.slice(0, weekCount < 0 ? FORECAST_DAYS : weekCount) : [];
  const weekLow = weather && weekDays.length ? Math.min(...weekDays.map((_, i) => weather.daily.temperature_2m_min[i] ?? 0)) : 0;
  const weekHigh = weather && weekDays.length ? Math.max(...weekDays.map((_, i) => weather.daily.temperature_2m_max[i] ?? 0)) : 0;
  const weekSpan = Math.max(1, weekHigh - weekLow);
  const weekLayers = useMemo(() => (weather ? weather.daily.time.map((date, index) => dayCounts(weather, date, comfortOffset, index === 0 ? currentHour(weather) : 0)) : []), [weather, comfortOffset]);
  const weekPrep = useMemo(() => {
    if (!weather) return [];
    const days = weather.daily.time.slice(0, FORECAST_DAYS);
    const wetDays = days.map((_, index) => index).filter((index) => (weather.daily.precipitation_probability_max[index] ?? 0) >= 50);
    const highUvDays = days.filter((_, index) => (weather.daily.uv_index_max[index] ?? 0) >= 6).length;
    const hotDays = days.filter((_, index) => (weather.daily.temperature_2m_max[index] ?? 0) >= 28).length;
    const freezingDays = days.filter((_, index) => (weekLayers[index]?.max ?? 0) >= 4).length;
    const prep = [] as { id: string; label: string; detail: string }[];
    if (freezingDays) prep.push({ id: "cold", label: "목도리·장갑", detail: `8~20시 사이 체감이 영하로 내려가는 날이 ${freezingDays}일 있어요.` });
    if (wetDays.length) {
      const snow = wetDays.filter((index) => isSnowCode(weather.daily.weather_code[index])).length;
      const word = snow === 0 ? "비" : snow === wetDays.length ? "눈" : "비나 눈";
      prep.push({ id: "rain", label: "우산·방수 신발", detail: `${days.length}일 가운데 ${wetDays.length}일은 ${word} 예보가 있어요.` });
    }
    if (highUvDays) prep.push({ id: "sun", label: "모자·자외선 차단제", detail: `자외선이 높은 날이 ${highUvDays}일 있어요.` });
    if (hotDays) prep.push({ id: "heat", label: "여벌 이너", detail: `낮 최고 ${Math.max(...weather.daily.temperature_2m_max.slice(0, days.length).map(Math.round))}°까지 올라요.` });
    return prep;
  }, [weather, weekLayers]);
  const archiveItems = useMemo(() => Array.from(new Set([...saved, ...worn])).map((id) => {
    const record = lookRecords[id] ?? { id, name: outfitNameForId(id), cityName: "이전 기록" };
    const recordedAt = [record.savedAt, record.wornAt].filter(Boolean).sort().at(-1);
    return { ...record, isSaved: saved.includes(id), isWorn: worn.includes(id), recordedAt };
  }).sort((a, b) => (b.recordedAt ?? "").localeCompare(a.recordedAt ?? "")), [lookRecords, saved, worn]);

  const isCityFavorite = favoriteCities.some((item) => item.id === city.id);
  const tomorrowPlanId = weather?.daily.time[1] ? `${city.id}-${weather.daily.time[1]}` : "";
  const isTomorrowPrepared = Boolean(tomorrowPlanId && preparedTomorrow.includes(tomorrowPlanId));

  // 전국 161곳이라 검색 없이는 원하는 지역을 찾을 수 없다. 지역명과 시도명 양쪽으로 찾는다.
  const visibleCities = useMemo(() => {
    const keyword = citySearch.trim();
    if (!keyword) return CITIES;
    return CITIES.filter((item) => item.name.includes(keyword) || item.subtitle.includes(keyword));
  }, [citySearch]);

  const selectCity = (next: City) => {
    setCity(next);
    setCityOpen(false);
    setCitySearch("");
    requestAnimationFrame(() => cityTriggerRef.current?.focus());
  };

  const toggleFavoriteCity = () => {
    setFavoriteCities((items) => {
      const exists = items.some((item) => item.id === city.id);
      return exists ? items.filter((item) => item.id !== city.id) : [...items, city];
    });
    setNotice(isCityFavorite ? `${withJosa(city.name, "을")} 즐겨찾기에서 뺐어요.` : `${withJosa(city.name, "을")} 즐겨찾기에 넣었어요.`);
  };

  const useLocation = () => {
    if (!navigator.geolocation) {
      setNotice("이 브라우저에서는 현재 위치를 쓸 수 없어요. 지역을 직접 골라 주세요.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        const near = nearestCity(latitude, longitude);
        const current: City = { id: `current-${latitude.toFixed(2)}-${longitude.toFixed(2)}`, name: "현재 위치", subtitle: near ? `${near.name} 근처` : "브라우저 위치", latitude, longitude };
        setLocating(false);
        setCity(current);
        setCityOpen(false);
        setCitySearch("");
        requestAnimationFrame(() => cityTriggerRef.current?.focus());
        setNotice(near ? `현재 위치(${near.name} 근처) 날씨로 바꿨어요.` : "현재 위치 날씨로 바꿨어요.");
      },
      (error) => {
        setLocating(false);
        setNotice(error.code === error.PERMISSION_DENIED
          ? "위치 권한이 꺼져 있어요. 브라우저 설정에서 허용하거나 지역을 직접 골라 주세요."
          : "현재 위치를 찾지 못했어요. 잠시 뒤 다시 시도하거나 지역을 직접 골라 주세요.");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 10 * 60 * 1000 },
    );
  };

  const currentRecord = (): LookRecord => ({ id: outfitId, name: outfit.name, cityName: city.name, temperature: plan ? Math.round(plan.hours[0].feels) : weather ? Math.round(weather.current.apparent_temperature) : undefined, condition: weather ? weatherLabel(weather.current.weather_code) : undefined });

  const toggleSaved = () => {
    const nextSaved = !isSaved;
    setSaved((items) => nextSaved ? [...items, outfitId] : items.filter((id) => id !== outfitId));
    setLookRecords((items) => {
      if (!nextSaved && !isWorn) { const next = { ...items }; delete next[outfitId]; return next; }
      return { ...items, [outfitId]: { ...(items[outfitId] ?? currentRecord()), ...(nextSaved ? { ...currentRecord(), savedAt: new Date().toISOString() } : { savedAt: undefined }) } };
    });
    setNotice(isSaved ? "저장한 코디에서 뺐어요." : "나중에 볼 코디로 저장했어요.");
  };

  const toggleWorn = () => {
    const nextWorn = !isWorn;
    setWorn((items) => nextWorn ? [...items.filter((id) => id !== outfitId), outfitId] : items.filter((id) => id !== outfitId));
    setLookRecords((items) => {
      if (!nextWorn && !isSaved) { const next = { ...items }; delete next[outfitId]; return next; }
      return { ...items, [outfitId]: { ...(items[outfitId] ?? currentRecord()), ...(nextWorn ? { ...currentRecord(), wornAt: new Date().toISOString() } : { wornAt: undefined }) } };
    });
    setNotice(isWorn ? "오늘 착용 기록을 지웠어요." : "오늘 입은 코디로 기록했어요.");
  };

  const toggleMissing = (item: string) => {
    setMissing((items) => (items.includes(item) ? items.filter((value) => value !== item) : [...items, item]));
  };

  const removeArchiveItem = (id: string) => {
    setSaved((items) => items.filter((item) => item !== id));
    setWorn((items) => items.filter((item) => item !== id));
    setLookRecords((items) => { const next = { ...items }; delete next[id]; return next; });
    setNotice("코디 기록을 지웠어요.");
  };

  const clearLocalRecords = () => {
    if (!window.confirm("저장한 코디, 입은 기록, 없는 옷 표시, 준비 표시, 즐겨찾는 지역을 모두 지울까요? 되돌릴 수 없어요. 지금 지역과 스타일은 그대로 남아요.")) return;
    setSaved([]);
    setWorn([]);
    setMissing([]);
    setCheckedSteps([]);
    setPreparedTomorrow([]);
    setFavoriteCities([]);
    setLookRecords({});
    setNotice("기록을 모두 지웠어요.");
  };

  const toggleTomorrowPrepared = () => {
    if (!tomorrowPlanId) return;
    setPreparedTomorrow((items) => isTomorrowPrepared ? items.filter((item) => item !== tomorrowPlanId) : [...items, tomorrowPlanId]);
    setNotice(isTomorrowPrepared ? "내일 준비 표시를 지웠어요." : "내일 코디 준비를 기록했어요.");
  };

  const showTomorrow = () => {
    setLeaveAt(tomorrowKey);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
    // 화면 낭독기와 키보드 사용자도 바뀐 답에서 이어 가도록 초점을 옮긴다.
    requestAnimationFrame(() => document.getElementById("today")?.focus({ preventScroll: true }));
  };

  const installApp = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "dismissed") setNotice("설치는 원할 때 다시 선택할 수 있어요.");
    } finally {
      setInstallPrompt(null);
    }
  };

  const shareOutfit = async () => {
    const lines = plan
      ? [
          `${city.name}, ${plan.startsNow ? "지금" : `${isTomorrowPlan ? "내일 " : ""}${hourLabel(plan.hours[0].hour)}에`} 나가서 ${hourIn(plan, plan.hours.length - 1, today)}에 들어오면`,
          plan.headline,
          plan.followUp,
          ...brief.filter((note) => note.id !== "calm").map((note) => note.text),
        ]
      : [`${city.name} ${headlineFor(kitFor(weatherBand, weatherBand), BAND_COUNT[weatherBand])}`];
    const pieces = [outfit.outer, outfit.top, outfit.bottom, outfit.shoes].filter(Boolean).join(", ");
    const text = `${lines.join("\n")}\n\n${outfit.name}: ${pieces}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Weather Fit 오늘의 코디", text });
        setNotice("옷차림을 공유했어요.");
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setNotice("옷차림을 복사했어요. 붙여 넣어 보내세요.");
      } else {
        setNotice("이 브라우저에서는 자동 복사를 지원하지 않아요.");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setNotice("공유하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    }
  };

  const exportArchive = () => {
    const archive = {
      version: 1,
      exportedAt: new Date().toISOString(),
      preferences: { city, style, tone, comfort, occasion },
      savedLooks: saved,
      wornLooks: worn,
      lookRecords: archiveItems,
      missingItems: missing,
      favoriteCities,
      preparedTomorrow,
    };
    const blob = new Blob([JSON.stringify(archive, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `weather-fit-archive-${todayKey()}.json`;
    link.click();
    URL.revokeObjectURL(href);
    setNotice("내 코디 기록 파일을 내려받았어요.");
  };

  const importArchive = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isRecord(parsed) || parsed.version !== 1) throw new Error("unsupported archive");
      const preferences = isRecord(parsed.preferences) ? parsed.preferences : {};
      const importedCity = cityFromUnknown(preferences.city);
      const importedSaved = stringArray(parsed.savedLooks);
      const importedWorn = stringArray(parsed.wornLooks);
      const importedMissing = stringArray(parsed.missingItems);
      const importedRecords = lookRecordsFromUnknown(parsed.lookRecords);
      const importedFavorites = citiesFromUnknown(parsed.favoriteCities);
      const importedPreparedTomorrow = stringArray(parsed.preparedTomorrow);
      if (!importedCity && !importedSaved.length && !importedWorn.length && !importedMissing.length) throw new Error("empty archive");

      if (importedCity) setCity(importedCity);
      if (preferences.style === "oldmoney" || preferences.style === "casual" || preferences.style === "formal" || preferences.style === "minimal") setStyle(preferences.style);
      if (preferences.tone === "all" || preferences.tone === "cool" || preferences.tone === "warm") setTone(preferences.tone);
      if (preferences.comfort === "neutral" || preferences.comfort === "warmer" || preferences.comfort === "cooler") setComfort(preferences.comfort);
      if (preferences.occasion === "any" || preferences.occasion === "work" || preferences.occasion === "weekend" || preferences.occasion === "evening") setOccasion(preferences.occasion);
      setSaved(Array.from(new Set(importedSaved)));
      setWorn(Array.from(new Set(importedWorn)));
      setMissing(Array.from(new Set(importedMissing)));
      setLookRecords(importedRecords);
      if ("favoriteCities" in parsed) setFavoriteCities(importedFavorites);
      if ("preparedTomorrow" in parsed) setPreparedTomorrow(Array.from(new Set(importedPreparedTomorrow)));
      setNotice(`기록 ${new Set([...importedSaved, ...importedWorn]).size}건과 설정을 불러왔어요.`);
    } catch {
      setNotice("불러올 수 없는 파일이에요. Weather Fit에서 내려받은 기록 파일을 골라 주세요.");
    } finally {
      event.target.value = "";
    }
  };

  const pieceRows: { field: PieceField; label: string; value: string }[] = [
    ...(outfit.outer ? [{ field: "outer" as const, label: "아우터", value: outfit.outer }] : []),
    { field: "top", label: "상의", value: outfit.top },
    { field: "bottom", label: "하의", value: outfit.bottom },
    { field: "shoes", label: "신발", value: outfit.shoes },
    { field: "acc", label: "소품", value: outfit.accessory },
  ];
  const hasMissing = pieceRows.some((piece) => missing.includes(piece.value));
  const deltaYesterday = weather ? yesterdayDelta(weather) : null;
  const yesterdayText = deltaYesterday === null ? null : Math.abs(deltaYesterday) < 1 ? "어제 이맘때와 비슷해요" : `어제 이맘때보다 ${Math.round(Math.abs(deltaYesterday))}° ${deltaYesterday < 0 ? "낮아요" : "높아요"}`;
  const isLoadingFirst = loadState === "loading" && !weather;
  const isFailed = loadState === "error" && !weather;
  // 즐겨찾기가 지금 보는 한 곳뿐이면 바꿀 곳이 없으니 줄을 띄우지 않는다.
  const showFavoriteRail = favoriteCities.length > 1 || (favoriteCities.length === 1 && favoriteCities[0].id !== city.id);

  const planDay = Math.max(0, weather?.daily.time.indexOf(planDate) ?? 0);
  const planUv = Math.round(weather?.daily.uv_index_max[planDay] ?? 0);
  const planRain = weather?.daily.precipitation_probability_max[planDay] ?? 0;

  // 이 코디가 왜 나왔는지 한두 문장으로. 위의 "몇 겹"과 코디 목록이 어긋나 보이는 곳을 여기서 잇는다.
  const kit = plan ? plan.kit : kitFor(weatherBand, weatherBand);
  const contextParts = [`${BAND_LABELS[weatherBand]} 날씨(체감 ${BAND_RANGE[weatherBand]})에 맞춘 ${outfit.tone === "cool" ? "쿨톤" : "웜톤"} 코디예요.`];
  const topIsLayered = /\+|수트|자켓|블레이저/.test(outfit.top);
  if (kit.some((layer) => layer.id === "mid")) {
    if (!outfit.outer) contextParts.push("이너를 받쳐 입고 겉에 코트를 더하면 3겹이에요.");
    else if (!topIsLayered) contextParts.push("안에 얇은 이너를 받쳐 입으면 3겹이에요.");
  } else if (kit.some((layer) => layer.id === "outer") && !outfit.outer && !topIsLayered) {
    contextParts.push(`여기에 ${withJosa(kit.at(-1)!.spoken, "을")} 하나 더 챙기세요.`);
  }
  if (rainSwapped) contextParts.push("비 예보가 있어 신발과 소품은 비에 맞게 바꿨어요.");
  const terms = findGlossary({ outer: outfit.outer, top: outfit.top, bottom: outfit.bottom, shoes: outfit.shoes, acc: outfit.accessory });

  const closeCitySheet = () => {
    setCityOpen(false);
    setCitySearch("");
    requestAnimationFrame(() => cityTriggerRef.current?.focus());
  };
  const cityRow = (item: City, withRegion: boolean) => (
    <button key={item.id} type="button" className="city-option" aria-current={city.id === item.id ? "true" : undefined} onClick={() => selectCity(item)}>
      <span>{item.name}</span>{withRegion && <small>{regionLabel(item.subtitle)}</small>}{city.id === item.id && <Check size={16} strokeWidth={2.2} aria-hidden="true" />}
    </button>
  );

  const segmented = <T extends string>(key: string, label: string, options: [T, string][], value: T, onChange: (next: T) => void) => (
    <div className="pref">
      <span className="pref-label" id={`pref-${key}`}>{label}</span>
      <div className="seg" role="group" aria-labelledby={`pref-${key}`}>
        {options.map(([id, text]) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="wf">
      <a className="skip-link" href="#today">본문으로 건너뛰기</a>
      <header className="wf-header">
        <div className="wf-header-inner">
          <a className="brand" href="#today" aria-label="Weather Fit 처음으로">
            <img src={`${ASSET_BASE}weather-fit-mark.png`} alt="" width="32" height="32" />
            <span>Weather Fit</span>
          </a>
          <div className="header-actions">
            <button ref={cityTriggerRef} type="button" className="city-trigger" onClick={() => setCityOpen((open) => !open)} aria-expanded={cityOpen} aria-controls="city-menu" aria-haspopup="dialog" aria-label={`지역 바꾸기, 지금 ${city.name}`}>
              <MapPin size={16} strokeWidth={1.8} aria-hidden="true" />
              <span>{city.name}</span>
              <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" className="city-trigger-chevron" />
            </button>
            <button type="button" className="icon-button" onClick={() => void loadWeather(city)} aria-label="날씨 새로고침" title="날씨 새로고침">
              <RefreshCw size={18} strokeWidth={1.8} className={loadState === "loading" ? "is-spinning" : undefined} />
            </button>
          </div>
        </div>
        {cityOpen && <div className="scrim" aria-hidden="true" />}
        {cityOpen && (
          <div id="city-menu" ref={cityMenuRef} className="city-sheet" role="dialog" aria-label="지역 선택">
            <div className="city-sheet-head">
              <label className="city-search">
                <Search size={18} strokeWidth={1.8} aria-hidden="true" />
                <input
                  ref={citySearchRef}
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  spellCheck={false}
                  value={citySearch}
                  onChange={(event) => setCitySearch(event.target.value)}
                  onKeyDown={(event) => { if (event.key === "Enter" && citySearch.trim() && visibleCities.length > 0) selectCity(visibleCities[0]); }}
                  placeholder="시·군 이름으로 찾기"
                  aria-label={`지역 검색, 전국 ${CITIES.length}곳`}
                />
                {citySearch && <button type="button" className="city-search-clear" onClick={() => { setCitySearch(""); citySearchRef.current?.focus(); }} aria-label="검색어 지우기"><X size={16} strokeWidth={2} /></button>}
              </label>
              <button type="button" className="icon-button is-plain" onClick={closeCitySheet} aria-label="지역 선택 닫기"><X size={20} strokeWidth={1.8} /></button>
            </div>
            <div className="city-sheet-tools">
              <button type="button" onClick={useLocation} disabled={locating}><LocateFixed size={16} strokeWidth={1.8} aria-hidden="true" className={locating ? "is-pulsing" : undefined} /> {locating ? "위치 확인 중" : "현재 위치"}</button>
              <button type="button" onClick={toggleFavoriteCity} aria-pressed={isCityFavorite}><Star size={16} strokeWidth={1.8} fill={isCityFavorite ? "currentColor" : "none"} aria-hidden="true" /> {isCityFavorite ? `${city.name} 즐겨찾기 해제` : `${city.name} 즐겨찾기`}</button>
            </div>
            <div className="city-option-list">
              {citySearch.trim() ? (
                visibleCities.length === 0
                  ? <p className="city-empty"><b>‘{citySearch.trim()}’</b>{josa(citySearch.trim(), "으로")} 찾은 지역이 없어요. 시·군 이름(예: 수원, 강릉)으로 찾아보세요.</p>
                  : <div className="city-results">{visibleCities.map((item) => cityRow(item, true))}</div>
              ) : (
                <>
                  {favoriteCities.length > 0 && (
                    <section className="city-group" aria-labelledby="city-group-fav">
                      <h3 id="city-group-fav">즐겨찾기</h3>
                      <div className="city-grid">{favoriteCities.map((item) => cityRow(item, false))}</div>
                    </section>
                  )}
                  {PROVINCE_GROUPS.map((group, index) => (
                    <section key={group.name} className="city-group" aria-labelledby={`city-group-${index}`}>
                      <h3 id={`city-group-${index}`}>{regionLabel(group.name)}</h3>
                      <div className="city-grid">{group.cities.map((item) => cityRow(item, false))}</div>
                    </section>
                  ))}
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {notice && <div className="toast" role="status" aria-live="polite"><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="안내 닫기"><X size={16} strokeWidth={1.8} /></button></div>}

      <main id="today" className="wf-main" tabIndex={-1}>
        <h1 className="sr-only">Weather Fit — {city.name} 옷차림</h1>

        {installPrompt && <section className="banner" aria-label="앱 설치"><Download size={18} strokeWidth={1.8} aria-hidden="true" /><p>홈 화면에 설치하면 아침마다 더 빨리 열 수 있어요.</p><button type="button" className="btn btn-quiet" onClick={() => void installApp()}>앱으로 설치</button></section>}

        {errorText && weather && <div className="banner" role="status"><CloudOff size={18} strokeWidth={1.8} aria-hidden="true" /><p>{errorText}</p><button type="button" className="btn btn-quiet" onClick={() => void loadWeather(city)}>다시 시도</button></div>}

        {showFavoriteRail && <nav className="favorite-rail" aria-label="즐겨찾는 지역"><div>{favoriteCities.map((item) => <button key={item.id} type="button" className="chip" onClick={() => selectCity(item)} aria-current={item.id === city.id ? "page" : undefined}>{item.name}</button>)}</div><button type="button" className="link-button" onClick={() => setCityOpen(true)}>지역 관리</button></nav>}

        <div className="today">
          <section className="answer" aria-labelledby={plan || weather ? "answer-heading" : undefined} aria-label={plan || weather ? undefined : "옷차림"}>
            {isLoadingFirst ? (
              <div className="answer-loading" aria-label="날씨를 불러오는 중" role="status"><span /><span /><span /><span /></div>
            ) : weather ? (
              <>
                <p className="nowline">
                  <span className="nowline-main"><WeatherIcon size={18} strokeWidth={1.8} aria-hidden="true" />{city.name} <b>{Math.round(weather.current.temperature_2m)}°</b> {weatherLabel(weather.current.weather_code)}</span>
                  <span>체감 <b>{Math.round(weather.current.apparent_temperature)}°</b></span>
                  {yesterdayText && <span>{yesterdayText}</span>}
                </p>
                {plan && outing && leaves.length > 0 && <OutingPicker leaves={leaves} backs={backOptions(hours, outing.leave)} leave={hours[outing.leave]} back={hours[outing.back]} onLeave={setLeaveAt} onBack={setBackHour} />}
                <div className="verdict" aria-live="polite">
                  <h2 id="answer-heading" className="verdict-line">{plan ? plan.headline : headlineFor(kitFor(weatherBand, weatherBand), BAND_COUNT[weatherBand])}</h2>
                  {plan && <p className="verdict-next">{keepDegree(plan.followUp)}</p>}
                  {brief.length > 0 && <ul className="brief">
                    {brief.map((note) => {
                      const NoteIcon = note.level === "critical" ? AlertTriangle : BRIEF_ICON[note.id];
                      return <li key={note.id} className={`is-${note.level} note-${note.id}`}><NoteIcon size={16} strokeWidth={2} aria-hidden="true" /><span>{note.level === "critical" && <span className="sr-only">주의: </span>}{note.text}</span></li>;
                    })}
                  </ul>}
                </div>
                {plan && <LayerTimeline plan={plan} today={today} />}
                <div className="answer-foot">
                  {checklist.length > 0 && (
                    <div className="carry">
                      <h3>챙길 것</h3>
                      <ul>{checklist.map((step) => { const checked = checkedSteps.includes(step.id); return <li key={step.id}><button type="button" aria-pressed={checked} className="check" onClick={() => setCheckedSteps((items) => checked ? items.filter((item) => item !== step.id) : [...items, step.id])}><span className="check-box" aria-hidden="true">{checked && <Check size={14} strokeWidth={2.5} />}</span>{step.label}</button></li>; })}</ul>
                    </div>
                  )}
                  <div className="comfort">
                    <h3 id="comfort-label">나는</h3>
                    <div className="seg" role="group" aria-labelledby="comfort-label">
                      {([["warmer", "추위를 타요"], ["neutral", "보통이에요"], ["cooler", "더위를 타요"]] as [ComfortId, string][]).map(([id, text]) => <button key={id} type="button" aria-pressed={comfort === id} onClick={() => setComfort(id)}>{text}</button>)}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="now-empty">
                <CloudOff size={24} strokeWidth={1.6} aria-hidden="true" />
                <h2 className="now-empty-title">{city.name} 날씨를 불러오지 못했어요</h2>
                <p>인터넷 연결을 확인하고 다시 불러와 주세요. 그동안은 바깥 날씨를 직접 골라 코디를 볼 수 있어요.</p>
                <div className="seg seg-band" role="group" aria-label="바깥 날씨 고르기">
                  {BAND_ORDER.map((band) => <button key={band} type="button" aria-pressed={manualBand === band} onClick={() => setManualBand(band)}><b>{BAND_LABELS[band]}</b><small>{BAND_RANGE[band]}</small></button>)}
                </div>
                <p className="now-empty-answer">{headlineFor(kitFor(manualBand, manualBand), BAND_COUNT[manualBand])}</p>
                <button type="button" className="btn btn-primary" onClick={() => void loadWeather(city)}><RefreshCw size={16} strokeWidth={1.8} aria-hidden="true" /> 다시 불러오기</button>
              </div>
            )}
          </section>

          <div className="side">
          <section className="outfit" aria-labelledby="outfit-section-heading" aria-busy={isLoadingFirst}>
            <div className="outfit-top">
              <h2 id="outfit-section-heading" className="section-title">{isTomorrowPlan ? "내일의 코디" : "오늘의 코디"}</h2>
              <div className="seg seg-style" role="group" aria-label="스타일">
                {(Object.keys(STYLE_LABELS) as StyleId[]).map((id) => <button key={id} type="button" aria-pressed={style === id} onClick={() => setStyle(id)}>{STYLE_LABELS[id]}</button>)}
              </div>
            </div>
            {isLoadingFirst ? (
              <div className="outfit-loading" aria-hidden="true"><span /><span /><span /></div>
            ) : (
              <>
                <div className="outfit-title">
                  <div className="outfit-name">
                    <h3 id="outfit-heading">{outfit.name}</h3>
                    <p className="outfit-context">{contextParts.join(" ")}</p>
                  </div>
                  <button type="button" className={isSaved ? "icon-button is-on" : "icon-button"} onClick={toggleSaved} aria-pressed={isSaved} aria-label={isSaved ? "저장한 코디에서 빼기" : "이 코디 저장하기"} title={isSaved ? "저장됨" : "저장"}><Bookmark size={18} strokeWidth={1.8} fill={isSaved ? "currentColor" : "none"} /></button>
                </div>
                <div className="pieces-wrap">
                  <ul className="pieces" aria-label="코디 구성">
                    {pieceRows.map((piece) => {
                      const isMissing = missing.includes(piece.value);
                      const swap = isMissing ? swapFor(piece.field) : null;
                      return (
                        <li key={piece.field} className={isMissing ? "is-missing" : undefined}>
                          <span className="piece-label">{piece.label}</span>
                          <span className="piece-value">
                            {swap ? <><s>{piece.value}</s><strong><span className="sr-only">대신 </span>{swap.replacement}</strong><small>{swap.detail}</small></> : piece.value}
                          </span>
                          <button type="button" className="piece-toggle" aria-pressed={isMissing} onClick={() => toggleMissing(piece.value)} aria-label={isMissing ? `${piece.value} 다시 있음으로 되돌리기` : `${piece.value} 옷장에 없음으로 표시`}>{isMissing ? "되돌리기" : "없어요"}</button>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="pieces-hint">{hasMissing ? "없는 옷은 두께가 비슷한 옷으로 바꿔 보여 드려요." : "‘없어요’를 누르면 대신 입을 옷을 알려 드려요."}</p>
                </div>
                <div className="outfit-tips">
                  <p>{outfit.tip}{outfit.occasionTip && ` ${outfit.occasionTip}`}</p>
                  <p>포인트: {outfit.point.replace(" — ", ", ")}</p>
                  {alternate && <p>{alternate.warmer ? "더 따뜻하게" : "더 가볍게"} 입으려면 <b>{alternate.item}</b>{josa(alternate.item, "을")} 고르세요.</p>}
                </div>
                {terms.length > 0 && (
                  <details className="more terms">
                    <summary>옷 이름 풀이 <span>{terms.slice(0, 3).map((term) => term.term).join(", ")}{terms.length > 3 ? ` 외 ${terms.length - 3}개` : ""}</span><ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" /></summary>
                    <dl>{terms.map((term) => <div key={term.term}><dt>{term.term}</dt><dd>{term.meaning}</dd></div>)}</dl>
                  </details>
                )}
              </>
            )}
            <details className="more prefs">
              <summary>취향·일정 <span>{[tone !== "all" ? (tone === "cool" ? "쿨톤" : "웜톤") : null, occasion !== "any" ? ({ work: "출근", weekend: "주말", evening: "저녁" } as const)[occasion] : null].filter(Boolean).join(", ") || "색 톤과 오늘 일정에 맞추기"}</span><ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" /></summary>
              <div className="prefs-body">
                {segmented<ToneId>("tone", "색 톤", [["all", "전체"], ["cool", "쿨톤"], ["warm", "웜톤"]], tone, setTone)}
                {segmented<OccasionId>("occasion", "일정", [["any", "상관없음"], ["work", "출근"], ["weekend", "주말"], ["evening", "저녁"]], occasion, setOccasion)}
              </div>
            </details>
            {!isLoadingFirst && <div className="outfit-actions">
              {!isTomorrowPlan && <button type="button" className={isWorn ? "btn btn-primary is-done" : "btn btn-primary"} onClick={toggleWorn} aria-pressed={isWorn}>{isWorn && <Check size={16} strokeWidth={2} aria-hidden="true" />}{isWorn ? "오늘 입었어요" : "오늘 이걸로 입기"}</button>}
              <button type="button" className="btn btn-quiet" onClick={() => void shareOutfit()}><Share2 size={16} strokeWidth={1.8} aria-hidden="true" /> 공유</button>
            </div>}
          </section>

          {!isFailed && <section className="ahead" aria-labelledby="ahead-heading">
            <h2 id="ahead-heading" className="section-title">내일 아침 8시에 나가면</h2>
            {weather && weather.daily.time[1] ? (
              <div className="tomorrow">
                {tomorrowPlan && <p className="tomorrow-answer">{tomorrowPlan.headline}</p>}
                {tomorrowPlan && <p className="tomorrow-rule">{keepDegree(tomorrowPlan.followUp)}</p>}
                <p className="tomorrow-line">{dayName(weather.daily.time[1])} <span className="t-low">{Math.round(weather.daily.temperature_2m_min[1])}°</span> <span className="t-high">{Math.round(weather.daily.temperature_2m_max[1])}°</span>, {weatherLabel(weather.daily.weather_code[1])}, 강수 확률 {weather.daily.precipitation_probability_max[1] ?? 0}%</p>
                <div className="tomorrow-actions">
                  {tomorrowPlan && <button type="button" className="btn btn-quiet" onClick={showTomorrow}><CalendarDays size={16} strokeWidth={1.8} aria-hidden="true" />시간표 보기</button>}
                  <button type="button" className={isTomorrowPrepared ? "btn btn-quiet is-done" : "btn btn-quiet"} onClick={toggleTomorrowPrepared} aria-pressed={isTomorrowPrepared}>{isTomorrowPrepared && <Check size={16} strokeWidth={2} aria-hidden="true" />}{isTomorrowPrepared ? "꺼내 뒀어요" : "옷 꺼내 뒀어요"}</button>
                </div>
              </div>
            ) : <p className="muted">{weather ? "내일 예보가 아직 없어요." : "예보를 불러오는 중이에요."}</p>}
            {weather && weekPrep.length > 0 && (
              <div className="prep" aria-labelledby="prep-heading">
                <h3 id="prep-heading">이번 주 미리 꺼내 둘 것</h3>
                <ul>{weekPrep.map((item) => <li key={item.id}><strong>{item.label}</strong> {item.detail}</li>)}</ul>
              </div>
            )}
          </section>}
          </div>

          <div className="rest">
          {weather && dayPoints.length >= 6 && <section className="hourly" aria-label={`${isTomorrowPlan ? "내일" : "오늘"} 시간별 날씨`}>
            <DayChart
              key={planDate}
              points={dayPoints}
              nowHour={isTomorrowPlan ? null : nowHour}
              restHour={plan?.hours[0].hour ?? nowHour}
              dayLabel={isTomorrowPlan ? "내일" : "오늘"}
              offset={comfortOffset}
              hasFeels={hasFeelsSeries}
              nowAt={nowHour + (Number(weather.current.time.slice(14, 16)) || 0) / 60}
              nowValue={hasFeelsSeries ? weather.current.apparent_temperature : weather.current.temperature_2m}
              nowTemp={weather.current.temperature_2m}
              wetWord={isSnowCode(weather.daily.weather_code[planDay]) || snowy ? "눈·비" : "비"}
            />
            <dl className="facts">
              <div><dt>최저·최고</dt><dd><span className="t-low">{Math.round(weather.daily.temperature_2m_min[planDay])}°</span> <span className="t-high">{Math.round(weather.daily.temperature_2m_max[planDay])}°</span></dd></div>
              <div><dt>강수 확률</dt><dd className={planRain >= 50 ? "is-wet" : undefined}>{planRain}%</dd></div>
              <div><dt>자외선</dt><dd>{planUv}<small>{uvWord(planUv)}</small></dd></div>
              {!isTomorrowPlan && <div><dt>바람</dt><dd>{Math.round(weather.current.wind_speed_10m)}<small>km/h</small></dd></div>}
              {!isTomorrowPlan && <div><dt>습도</dt><dd>{weather.current.relative_humidity_2m}%</dd></div>}
            </dl>
            {!errorText && <p className="muted hourly-time">{formatKoreanDate(weather.current.time)} {formatWeatherTimestamp(weather.current.time)}에 확인한 날씨예요.</p>}
          </section>}
          {!isFailed && <section className="week" aria-labelledby="week-heading">
            <h2 id="week-heading" className="section-title">{FORECAST_DAYS}일 예보와 옷차림</h2>
            <p className="section-note">겹 수는 낮 8시~밤 8시 체감으로 셌어요.{weekLayers.some((item) => (item?.max ?? 0) >= 4) ? " +는 목도리·장갑까지 필요한 날이에요." : ""}</p>
            {weather ? (
              <table className="week-table">
                <caption className="sr-only">{FORECAST_DAYS}일 예보 — 날씨, 입는 겹, 강수 확률, 최저·최고 기온</caption>
                <thead className="sr-only"><tr><th scope="col">날짜</th><th scope="col">날씨</th><th scope="col">입는 겹</th><th scope="col">강수 확률</th><th scope="col">최저</th><th scope="col">기온 범위</th><th scope="col">최고</th></tr></thead>
                <tbody>
                  {weekDays.map((date, index) => {
                    const DayIcon = weatherIcon(weather.daily.weather_code[index]);
                    const lo = weather.daily.temperature_2m_min[index];
                    const hi = weather.daily.temperature_2m_max[index];
                    const rain = weather.daily.precipitation_probability_max[index] ?? 0;
                    const nowPct = index === 0 ? ((Math.min(hi, Math.max(lo, weather.current.temperature_2m)) - weekLow) / weekSpan) * 100 : null;
                    return (
                      <tr key={date} className={index === 0 ? "is-today" : undefined}>
                        <th scope="row">{index === 0 ? "오늘" : dayName(date, true)}<small>{Number(date.slice(8, 10))}일</small></th>
                        <td className="week-cond"><DayIcon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{weatherLabel(weather.daily.weather_code[index])}</span></td>
                        <td className="week-layers">{weekLayers[index] ? rangeLabel(weekLayers[index]!) : ""}</td>
                        <td className={rain >= 50 ? "week-rain is-wet" : "week-rain"}>{rain >= 10 ? `${rain}%` : <span className="sr-only">{rain}%</span>}</td>
                        <td className="week-lo">{Math.round(lo)}°</td>
                        <td className="week-range" aria-hidden="true"><span className="range-track"><span className="range-fill" style={{ left: `${((lo - weekLow) / weekSpan) * 100}%`, right: `${100 - ((hi - weekLow) / weekSpan) * 100}%` }} />{nowPct !== null && <span className="range-now" style={{ left: `${nowPct}%` }} />}</span></td>
                        <td className="week-hi">{Math.round(hi)}°</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : <div className="week-loading" aria-label="예보를 불러오는 중" role="status">{Array.from({ length: FORECAST_DAYS }, (_, index) => <span key={index} />)}</div>}
          </section>}
          </div>
        </div>

        <section className="records" aria-labelledby="records-heading">
          <div className="records-head">
            <h2 id="records-heading" className="section-title">내 기록</h2>
            {archiveItems.length > 0 && <p className="records-counts">저장한 코디 <b>{saved.length}</b>, 입은 코디 <b>{worn.length}</b></p>}
          </div>
          {archiveItems.length > 0 ? <ul className="record-list">{(showAllRecords ? archiveItems : archiveItems.slice(0, 3)).map((item) => <li key={item.id}><div className="record-main"><strong>{item.name}</strong><span>{item.cityName}{item.temperature !== undefined ? `, 체감 ${item.temperature}°` : ""}{item.condition ? `, ${item.condition}` : ""}</span></div><span className="record-tag">{item.isWorn ? "입음" : "저장"}{item.isWorn && item.isSaved ? ", 저장" : ""}</span><time className="record-time">{formatArchiveDate(item.recordedAt)}</time><button type="button" className="icon-button is-plain" onClick={() => removeArchiveItem(item.id)} aria-label={`${item.name} 기록 지우기`} title="기록 지우기"><X size={16} strokeWidth={1.8} /></button></li>)}</ul> : <p className="muted records-empty">아직 기록이 없어요. 코디를 저장하거나 ‘오늘 이걸로 입기’를 누르면 그날 날씨와 함께 여기에 남아요.</p>}
          {archiveItems.length > 3 && <button type="button" className="link-button records-more" aria-expanded={showAllRecords} onClick={() => setShowAllRecords((open) => !open)}>{showAllRecords ? "최근 3개만 보기" : `전체 ${archiveItems.length}개 보기`}</button>}
          <div className="records-foot">
            <p className="records-privacy">기록은 이 브라우저에만 저장돼요. 기기를 바꿀 때는 파일로 내려받아 새 기기에서 불러오세요.</p>
            <div className="records-actions">
              <button type="button" className="btn btn-quiet" onClick={exportArchive}><Download size={16} strokeWidth={1.8} aria-hidden="true" /> 내려받기</button>
              <label className="btn btn-quiet"><Upload size={16} strokeWidth={1.8} aria-hidden="true" /> 불러오기<input className="sr-only" type="file" accept="application/json,.json" onChange={(event) => void importArchive(event)} /></label>
              <button type="button" className="btn btn-danger" onClick={clearLocalRecords}><Trash2 size={16} strokeWidth={1.8} aria-hidden="true" /> 기록 모두 지우기</button>
            </div>
          </div>
        </section>
      </main>

      {/* Open-Meteo 데이터는 CC BY 4.0 — 데이터를 보여주는 곳 가까이에 출처 링크를 둬야 한다. */}
      <footer className="wf-footer"><span>Weather Fit</span><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">날씨 자료 Open-Meteo.com</a></footer>
    </div>
  );
}
