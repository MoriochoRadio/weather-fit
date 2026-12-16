/**
 * Weather Fit — 첫 화면은 "오늘 몇 겹을 입나"라는 판정 한 줄과, 그 근거인 시간별 체감 그래프(옷 단계 띠 위),
 * 그리고 그 판정에 맞춘 한 벌을 겉옷부터 차례로 적은 목록이다. 옷 그림은 그리지 않는다.
 */
import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  CalendarDays,
  Check,
  ChevronDown,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Download,
  MapPin,
  Navigation,
  RefreshCw,
  Share2,
  Shirt,
  Snowflake,
  Star,
  Sun,
  SunMedium,
  Trash2,
  Upload,
  Wind,
  X,
} from "lucide-react";

import DayChart from "@/components/DayChart";
import { OUTFITS, STYLE_LABELS as OUTFIT_STYLE_LABELS } from "@/data/outfits";
import { PROVINCES } from "@/data/regions";
import { BAND_LAYER, BAND_VERDICT, currentHour, hasHourlyFeels, hourLabel, nextBandShift, todayHours, yesterdayDelta } from "@/engine/layers";
import { rainAlert } from "@/engine/rain";
import { BAND_LABELS, alternateOutfit, recommendOutfits, tempBand } from "@/engine/recommend";
import { josa, withJosa } from "@/lib/josa";
import { type WeatherData, trimDailyToToday, weatherFromUnknown } from "@/lib/weatherSnapshot";

// public/assets는 배포 base(GitHub Pages의 /weather-fit/) 아래에 그대로 놓인다.
// 경로를 하드코딩하면 로컬 개발과 저장소 이름 변경에서 깨지므로 BASE_URL을 기준으로 만든다.
const ASSET_BASE = `${import.meta.env.BASE_URL}assets/`;

// 지역 데이터의 첫 묶음 이름은 "수도권·광역시"라 부산·대구 아래에도 "수도권"이 붙어 보였다.
// 저장된 지역 id(묶음 이름 포함)는 그대로 두고 화면에 보이는 이름만 바꾼다.
function regionLabel(subtitle: string) {
  return subtitle === "수도권·광역시" ? "특별·광역시" : subtitle;
}

// 예보 요청 일수와 주간 예보·주간 준비가 보는 일수를 한 곳에서 맞춘다.
const FORECAST_DAYS = 7;

type City = { id: string; name: string; subtitle: string; latitude: number; longitude: number };
type StyleId = "oldmoney" | "casual" | "formal" | "minimal";
type ToneId = "all" | "cool" | "warm";
type ComfortId = "neutral" | "warmer" | "cooler";
type OccasionId = "any" | "work" | "weekend" | "evening";
type LoadState = "loading" | "ready" | "error";
type RiskLevel = "critical" | "attention";
type WeatherRisk = { id: string; label: string; detail: string; action: string; level: RiskLevel };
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
  return weatherFromUnknown(readStorage<unknown>(key, null));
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

function formatKoreanDate() {
  return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long" }).format(new Date());
}

function formatWeatherTimestamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "기준 시각 확인 중";
  return new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit" }).format(date);
}

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

function occasionLine(occasion: OccasionId) {
  if (occasion === "work") return "출근·미팅 기준으로, 실루엣은 단정하게 두고 소재에서 여유를 만드세요.";
  if (occasion === "weekend") return "주말에는 움직임을 우선해, 같은 기온대에서도 신발과 가방의 무게를 줄여보세요.";
  if (occasion === "evening") return "저녁 일정이 있다면 실내 냉방과 해 진 뒤의 체감을 고려해 얇은 한 겹을 남겨두세요.";
  return "오늘의 일정에 맞춰 한 가지 요소만 바꾸면, 같은 룩도 훨씬 실용적으로 입을 수 있어요.";
}

function reasonFor(weather: WeatherData) {
  const feels = Math.round(weather.current.apparent_temperature);
  const rain = weather.daily.precipitation_probability_max[0] ?? 0;
  if (rain >= 50) return `강수 확률 ${rain}%예요. 물에 강한 신발과 우산을 우선하세요.`;
  if (feels >= 30) return `체감 ${feels}°예요. 통기성과 땀 자국 관리가 오늘의 기준입니다.`;
  if (feels <= 12) return `체감 ${feels}°예요. 목과 손목을 덮는 얇은 레이어가 필요합니다.`;
  return `체감 ${feels}°와 바람 ${Math.round(weather.current.wind_speed_10m)}km/h를 기준으로 한 겹을 조절하세요.`;
}

function getPreparedness(weather: WeatherData) {
  const rain = weather.daily.precipitation_probability_max[0] ?? 0;
  const uv = weather.daily.uv_index_max[0] ?? 0;
  if (rain >= 50) return { label: "우산", detail: "발등이 덮이는 신발", icon: CloudRain };
  if (uv >= 6) return { label: "차양", detail: "모자 또는 자외선 차단제", icon: SunMedium };
  if (weather.current.wind_speed_10m >= 20) return { label: "바람막이", detail: "가벼운 겉옷", icon: Wind };
  return { label: "가벼운 겉옷", detail: "실내외 온도 차 대비", icon: Shirt };
}

// 지금이 속한 시간대(15:30이면 15:00 칸). 예전에는 "지금 이후 첫 칸"(16:00)을 써서,
// 지금 비가 오는 시간대를 건너뛰고 "지금 출발이 좋아요"라고 안내했다.
function currentHourIndex(weather: WeatherData) {
  let index = -1;
  weather.hourly.time.forEach((time, i) => { if (time <= weather.current.time) index = i; });
  return Math.max(0, index);
}

function nextRainWindow(weather: WeatherData) {
  const currentIndex = currentHourIndex(weather);
  const nextIndex = weather.hourly.precipitation_probability.findIndex((chance, index) => index >= currentIndex && chance >= 40);
  if (nextIndex < 0) return null;
  return weather.hourly.time[nextIndex]?.slice(11, 16) ?? null;
}

function getDepartureAdvice(weather: WeatherData) {
  const currentIndex = currentHourIndex(weather);
  const nextRainIndex = weather.hourly.precipitation_probability.findIndex((chance, index) => index >= currentIndex && chance >= 40);
  if (nextRainIndex >= 0) {
    const hours = nextRainIndex - currentIndex;
    const rainTime = weather.hourly.time[nextRainIndex]?.slice(11, 16) ?? "조금 뒤";
    if (hours === 0) return { title: "우산을 챙겨 나가세요", detail: `지금 시간대 비 올 확률이 ${weather.hourly.precipitation_probability[nextRainIndex]}%예요. 발등이 덮이는 신발이 좋아요.`, tone: "rain" };
    return hours <= 1
      ? { title: "지금 출발이 좋아요", detail: `${rainTime} 이후 비 가능성이 높아져요. 우산을 바로 챙기세요.`, tone: "rain" }
      : { title: `${hours}시간 안에 출발해 보세요`, detail: `${rainTime} 이후 비 가능성이 높아져요. 그 전이라도 방수 신발을 권해요.`, tone: "rain" };
  }
  if (weather.current.apparent_temperature >= 31) return { title: "가장 더운 낮을 피해 보세요", detail: "통기성 있는 이너와 물을 준비하고, 가능하면 그늘 동선을 선택하세요.", tone: "heat" };
  if ((weather.daily.uv_index_max[0] ?? 0) >= 7) return { title: "차양을 먼저 준비하세요", detail: "자외선이 강한 날이에요. 모자나 자외선 차단제를 외출 루틴에 넣으세요.", tone: "sun" };
  return { title: "외출하기 무난한 흐름이에요", detail: "급격한 강수 변화가 없어요. 오늘의 베이스 룩을 그대로 활용해도 좋아요.", tone: "calm" };
}

function getWeatherRisks(weather: WeatherData): WeatherRisk[] {
  const risks: WeatherRisk[] = [];
  const apparent = weather.current.apparent_temperature;
  const rain = weather.daily.precipitation_probability_max[0] ?? 0;
  const uv = weather.daily.uv_index_max[0] ?? 0;
  const isThunder = [95, 96, 99].includes(weather.current.weather_code);

  if (isThunder) risks.push({ id: "thunder", label: "뇌우 가능성", detail: "천둥·번개 코드가 감지됐어요. 야외에 오래 머무르지 마세요.", action: "출발 전 실내 대기 경로와 우산을 함께 준비하세요.", level: "critical" });
  const rainRisk = rainAlert(rain, weather.daily.precipitation_sum?.[0]);
  if (rainRisk) risks.push(rainRisk);
  if (weather.current.wind_speed_10m >= 30) risks.push({ id: "wind", label: "강풍 주의", detail: `현재 바람이 ${Math.round(weather.current.wind_speed_10m)}km/h예요.`, action: "우산·모자처럼 바람 영향을 받는 소지품을 단단히 고정하세요.", level: "attention" });
  if (apparent >= 33) risks.push({ id: "heat", label: "높은 체감온도", detail: `현재 체감이 ${Math.round(apparent)}°예요.`, action: "통기성 있는 이너·물·차양 아이템을 먼저 준비하세요.", level: "attention" });
  if (apparent <= 0) risks.push({ id: "cold", label: "한랭 주의", detail: `현재 체감이 ${Math.round(apparent)}°예요.`, action: "목과 손목을 덮는 레이어, 보온용 소품을 더하세요.", level: "attention" });
  if (uv >= 8) risks.push({ id: "uv", label: "높은 자외선", detail: `오늘 최대 UV 지수가 ${withJosa(String(Math.round(uv)), "이에요")}.`, action: "모자·선글라스·자외선 차단제를 외출 준비에 넣으세요.", level: "attention" });

  return risks.slice(0, 2);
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
  return new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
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
  const [cityOpen, setCityOpen] = useState(false);
  const [citySearch, setCitySearch] = useState("");
  const [notice, setNotice] = useState("");
  const [errorText, setErrorText] = useState("");
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const weatherRequestId = useRef(0);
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
        // 시간별 체감은 그래프에, 어제 하루치(past_days)는 "어제 이 시각보다" 비교에 쓴다.
        hourly: "temperature_2m,apparent_temperature,precipitation_probability",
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
    } catch {
      if (requestId !== weatherRequestId.current) return;
      const fallback = readWeatherSnapshot(weatherSnapshotKey(target.id));
      setWeather(fallback);
      setLoadState(fallback ? "ready" : "error");
      setErrorText(fallback ? `${target.name}의 최신 날씨를 가져오지 못해 마지막으로 확인한 정보를 표시하고 있어요.` : "날씨 정보를 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.");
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
    // 열자마자 바로 검색할 수 있도록 검색칸으로 초점을 옮긴다.
    requestAnimationFrame(() => citySearchRef.current?.focus());
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("pointerdown", closeOnOutside);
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

  // 코디 75벌 데이터셋에서 오늘의 한 벌을 고른다. 같은 날·같은 조건이면 같은 결과가 나오고,
  // 날짜가 바뀌면 후보 안에서 자연스럽게 돌아간다.
  const { outfit, baseOutfit } = useMemo(() => {
    const comfortOffset = comfort === "warmer" ? -3 : comfort === "cooler" ? 3 : 0;
    const temperature = (weather?.current.apparent_temperature ?? 20) + comfortOffset;
    const band = tempBand(temperature);
    const rainChance = weather?.daily.precipitation_probability_max[0] ?? 0;
    const rainy = rainChance >= 50;
    const dateKey = todayKey();

    const picked = recommendOutfits(style, band, tone, rainy, dateKey)[0];
    const alternatePick =
      alternateOutfit(style, band, tone, rainy, dateKey, "warmer") ??
      alternateOutfit(style, band, tone, rainy, dateKey, "cooler");

    const base = {
      id: picked.id,
      name: picked.name,
      tone: picked.tone,
      items: picked.items,
      palette: picked.palette,
      point: picked.point,
      rainOk: picked.rainOk,
      outer: picked.items.outer,
      top: picked.items.top,
      bottom: picked.items.bottom,
      shoes: picked.items.shoes,
      accessory: picked.items.acc ?? "가벼운 소품",
      note: picked.tip,
      alternate: alternatePick?.name ?? picked.point,
    };

    const occasionAdjusted = occasion === "work"
      ? { ...base, accessory: "구김 적은 토트백", alternate: "단정한 셔츠 재킷", note: `${base.note} 출근·미팅에는 형태가 흐트러지지 않는 가방과 한 겹을 더해 보세요.` }
      : occasion === "weekend"
        ? { ...base, accessory: "가벼운 크로스백", alternate: "편한 러닝 스니커", note: `${base.note} 주말 동선에는 손이 비는 가방과 오래 걸어도 편한 신발이 실용적이에요.` }
        : occasion === "evening"
          ? { ...base, accessory: "얇은 숄 또는 셔츠", alternate: "라이트 재킷", note: `${base.note} 해가 진 뒤와 실내 냉방을 위해 얇은 한 겹을 남겨두세요.` }
          : base;

    // 강수 위험이 높은데도 샌들·캔버스화가 그대로 추천되던 모순을 막는다.
    // 실루엣과 스타일의 핵심은 보존하되, 발등과 소지품을 우선 보호하도록 한 항목만 교체한다.
    // 강수량은 보지 않는다 — 1~2mm의 약한 비라도 젖은 노면에서 캔버스화·샌들은 젖는다.
    if (rainChance >= 50 && !picked.rainOk) {
      const rainAdjusted = {
        ...occasionAdjusted,
        shoes: "방수 레더 더비 슈즈",
        accessory: "접이식 우산",
        note: `${occasionAdjusted.note} 비가 예상되므로 발등을 덮는 방수 신발과 접이식 우산으로 마무리하세요.`,
        alternate: "발수 가공 셔츠 재킷",
      };
      // 실루엣도 교체된 신발을 따라가야 카드의 그림과 글이 어긋나지 않는다.
      return { outfit: { ...rainAdjusted, items: { ...rainAdjusted.items, shoes: rainAdjusted.shoes } }, baseOutfit: picked };
    }
    return { outfit: occasionAdjusted, baseOutfit: picked };
  }, [style, tone, weather, comfort, occasion]);

  const comfortOffset = comfort === "warmer" ? -3 : comfort === "cooler" ? 3 : 0;
  const weatherBand = tempBand((weather?.current.apparent_temperature ?? 20) + comfortOffset);
  const outfitId = `${outfit.id}-${occasion}`;
  const isSaved = saved.includes(outfitId);
  const isWorn = worn.includes(outfitId);
  const rainRisk = (weather?.daily.precipitation_probability_max[0] ?? 0) >= 50;
  const WeatherIcon = weather ? weatherIcon(weather.current.weather_code) : CloudSun;
  const missingPieces = [outfit.top, outfit.bottom, outfit.shoes, outfit.accessory].filter((item) => missing.includes(item));
  const wardrobeAlternatives = missingPieces.map((item) => {
    if (item === outfit.shoes) return { item, replacement: rainRisk ? "발수 운동화 또는 러버 부츠" : "같은 톤의 걷기 편한 스니커", detail: rainRisk ? "비 예보에는 발등과 밑창을 보호하는 조건을 유지하세요." : "오래 걸어도 발이 편한 신발이면 실루엣의 균형을 지킬 수 있어요." };
    if (item === outfit.top) return { item, replacement: weatherBand === "hot" ? "통기성 좋은 밝은 반팔 셔츠" : "같은 무게의 기본 셔츠 또는 니트", detail: "색보다 두께와 통기성을 먼저 맞추면 체감 기준이 유지돼요." };
    if (item === outfit.bottom) return { item, replacement: weatherBand === "hot" ? "가벼운 코튼 쇼츠 또는 와이드 팬츠" : "움직임이 편한 같은 톤 팬츠", detail: "하의는 소재의 무게와 활동성을 유지하는 것이 핵심이에요." };
    return { item, replacement: rainRisk ? "접이식 우산" : "작은 가방 또는 모자", detail: rainRisk ? "오늘은 액세서리보다 우산이 우선이에요." : "개인 소지품으로 룩의 밀도를 가볍게 조절하세요." };
  });
  const rainWindow = weather ? nextRainWindow(weather) : null;
  const weatherRisks = weather ? getWeatherRisks(weather) : [];
  const departureAdvice = weather ? getDepartureAdvice(weather) : null;
  // 주간 예보의 최저~최고 막대는 7일 전체를 한 눈금으로 재야 날마다 비교된다.
  // 최저·최고가 비어 있는 날(잘린 스냅샷 등)부터는 NaN°로 보이지 않도록 자른다. 앞에서부터 자르므로 index는 daily 배열과 맞는다.
  const weekCount = weather ? weather.daily.time.slice(0, FORECAST_DAYS).findIndex((_, i) => !Number.isFinite(weather.daily.temperature_2m_min[i]) || !Number.isFinite(weather.daily.temperature_2m_max[i])) : -1;
  const weekDays = weather ? weather.daily.time.slice(0, weekCount < 0 ? FORECAST_DAYS : weekCount) : [];
  const weekLow = weather && weekDays.length ? Math.min(...weekDays.map((_, i) => weather.daily.temperature_2m_min[i] ?? 0)) : 0;
  const weekHigh = weather && weekDays.length ? Math.max(...weekDays.map((_, i) => weather.daily.temperature_2m_max[i] ?? 0)) : 0;
  const weekSpan = Math.max(1, weekHigh - weekLow);
  const fitSignals = weather ? [
    { label: "체감 기준", value: `${Math.round(weather.current.apparent_temperature)}°`, detail: comfort === "warmer" ? "추위를 타는 기준으로 한 단계 보온" : comfort === "cooler" ? "더위를 타는 기준으로 한 단계 가볍게" : "현재 체감을 그대로 반영" },
    { label: "강수 대응", value: `${weather.daily.precipitation_probability_max[0] ?? 0}%`, detail: (weather.daily.precipitation_probability_max[0] ?? 0) >= 50 ? `${rainWindow ? `${rainWindow} 이후` : "오늘"} 비 대비로 자동 보정` : "가벼운 외출 기준" },
    { label: "옷장 준비", value: missingPieces.length ? `${missingPieces.length}개 결품` : "모두 준비", detail: missingPieces.length ? `${missingPieces.slice(0, 2).join(" · ")} 확인 필요` : "바로 입을 수 있는 조합" },
  ] : [];
  const checklist = weather ? [
    { id: "weather", label: getPreparedness(weather).label, detail: getPreparedness(weather).detail },
    { id: "layers", label: weather.current.apparent_temperature >= 28 ? "여벌 이너" : "겉옷 점검", detail: weather.current.apparent_temperature >= 28 ? "땀 자국과 실내 냉방 대비" : "저녁 체감 변화 대비" },
    { id: "occasion", label: occasion === "any" ? "일정 확인" : occasion === "work" ? "출근 준비" : occasion === "weekend" ? "주말 동선" : "저녁 일정", detail: occasionLine(occasion) },
  ] : [];
  const weekPrep = useMemo(() => {
    if (!weather) return [];
    const days = weather.daily.time.slice(0, FORECAST_DAYS);
    const rainDays = days.filter((_, index) => (weather.daily.precipitation_probability_max[index] ?? 0) >= 50).length;
    const highUvDays = days.filter((_, index) => (weather.daily.uv_index_max[index] ?? 0) >= 6).length;
    const hotDays = days.filter((_, index) => (weather.daily.temperature_2m_max[index] ?? 0) >= 28).length;
    const prep = [] as { id: string; label: string; detail: string }[];
    if (rainDays) prep.push({ id: "rain", label: "방수 신발", detail: `앞으로 ${days.length}일 중 ${rainDays}일은 강수 대비가 필요해요.` });
    if (highUvDays) prep.push({ id: "sun", label: "차양 아이템", detail: `자외선이 높은 날이 ${highUvDays}일 있어요.` });
    if (hotDays) prep.push({ id: "heat", label: "여벌 이너", detail: `최고 ${Math.max(...weather.daily.temperature_2m_max.slice(0, days.length).map(Math.round))}°까지 올라가요.` });
    return prep.length ? prep : [{ id: "base", label: "기본 레이어", detail: "이번 주는 오늘의 베이스 룩을 중심으로 준비해도 좋아요." }];
  }, [weather]);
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
    setNotice(isCityFavorite ? `${withJosa(city.name, "을")} 즐겨찾기에서 뺐어요.` : `${withJosa(city.name, "을")} 빠른 전환 지역으로 저장했어요.`);
  };

  const useLocation = () => {
    if (!navigator.geolocation) {
      setNotice("이 브라우저에서는 현재 위치를 사용할 수 없어요.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        const current: City = { id: `current-${latitude.toFixed(2)}-${longitude.toFixed(2)}`, name: "현재 위치", subtitle: "브라우저 위치", latitude, longitude };
        setCity(current);
        setCityOpen(false);
        requestAnimationFrame(() => cityTriggerRef.current?.focus());
        setNotice("현재 위치 기준으로 날씨를 새로 확인했어요.");
      },
      () => setNotice("현재 위치 권한을 받지 못했어요. 도시를 직접 선택해 주세요."),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  const currentRecord = (): LookRecord => ({ id: outfitId, name: outfit.name, cityName: city.name, temperature: weather ? Math.round(weather.current.apparent_temperature) : undefined, condition: weather ? weatherLabel(weather.current.weather_code) : undefined });

  const toggleSaved = () => {
    const nextSaved = !isSaved;
    setSaved((items) => nextSaved ? [...items, outfitId] : items.filter((id) => id !== outfitId));
    setLookRecords((items) => {
      if (!nextSaved && !isWorn) { const next = { ...items }; delete next[outfitId]; return next; }
      return { ...items, [outfitId]: { ...(items[outfitId] ?? currentRecord()), ...(nextSaved ? { ...currentRecord(), savedAt: new Date().toISOString() } : { savedAt: undefined }) } };
    });
    setNotice(isSaved ? "저장한 룩에서 뺐어요." : "나중에 볼 룩으로 저장했어요.");
  };

  const toggleWorn = () => {
    const nextWorn = !isWorn;
    setWorn((items) => nextWorn ? [...items, outfitId] : items.filter((id) => id !== outfitId));
    setLookRecords((items) => {
      if (!nextWorn && !isSaved) { const next = { ...items }; delete next[outfitId]; return next; }
      return { ...items, [outfitId]: { ...(items[outfitId] ?? currentRecord()), ...(nextWorn ? { ...currentRecord(), wornAt: new Date().toISOString() } : { wornAt: undefined }) } };
    });
    setNotice(isWorn ? "오늘 착용 기록을 지웠어요." : "오늘 입은 룩으로 기록했어요.");
  };

  const toggleMissing = (item: string) => {
    setMissing((items) => (items.includes(item) ? items.filter((value) => value !== item) : [...items, item]));
  };

  const removeArchiveItem = (id: string) => {
    setSaved((items) => items.filter((item) => item !== id));
    setWorn((items) => items.filter((item) => item !== id));
    setLookRecords((items) => { const next = { ...items }; delete next[id]; return next; });
    setNotice("선택한 코디 기록을 정리했어요.");
  };

  const clearLocalRecords = () => {
    if (!window.confirm("이 기기의 저장·착용·결품·준비·즐겨찾기 기록을 모두 지울까요? 현재 지역과 스타일 선호는 유지됩니다.")) return;
    setSaved([]);
    setWorn([]);
    setMissing([]);
    setCheckedSteps([]);
    setPreparedTomorrow([]);
    setFavoriteCities([]);
    setLookRecords({});
    setNotice("이 기기의 개인 기록을 정리했어요.");
  };

  const toggleTomorrowPrepared = () => {
    if (!tomorrowPlanId) return;
    setPreparedTomorrow((items) => isTomorrowPrepared ? items.filter((item) => item !== tomorrowPlanId) : [...items, tomorrowPlanId]);
    setNotice(isTomorrowPrepared ? "내일 준비 표시를 지웠어요." : "내일 코디 준비를 기록했어요.");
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
    const weatherSummary = weather ? `체감 ${Math.round(weather.current.apparent_temperature)}° · 강수 ${weather.daily.precipitation_probability_max[0] ?? 0}%` : "오늘의 날씨";
    const departureSummary = departureAdvice ? `출발: ${departureAdvice.title} — ${departureAdvice.detail}` : "출발 시점: 현재 예보를 확인해 주세요.";
    const preparationSummary = checklist.length ? `챙길 것: ${checklist.map((item) => item.label).join(" · ")}` : "챙길 것: 오늘의 준비물을 확인해 주세요.";
    const text = `${city.name} · ${weatherSummary}\n${outfit.name}\n${outfit.top}, ${outfit.bottom}, ${outfit.shoes}\n${departureSummary}\n${preparationSummary}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Weather Fit 오늘의 코디", text });
        setNotice("외출 준비가 포함된 코디 요약을 공유했어요.");
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setNotice("외출 준비가 포함된 코디 요약을 복사했어요.");
      } else {
        setNotice("이 브라우저에서는 자동 복사를 지원하지 않아요.");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setNotice("코디 공유를 완료하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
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
      setNotice("Weather Fit에서 내보낸 올바른 JSON 기록 파일을 선택해 주세요.");
    } finally {
      event.target.value = "";
    }
  };

  const feelsNow = weather ? weather.current.apparent_temperature : null;
  const piecesList: { field: "outer" | "top" | "bottom" | "shoes" | "acc"; label: string; value: string }[] = [
    ...(outfit.outer ? [{ field: "outer" as const, label: "아우터", value: outfit.outer }] : []),
    { field: "top", label: "상의", value: outfit.top },
    { field: "bottom", label: "하의", value: outfit.bottom },
    { field: "shoes", label: "신발", value: outfit.shoes },
    { field: "acc", label: "소품", value: outfit.accessory },
  ];

  // 하루 체감 흐름 — 그래프와 판정 문장이 같은 값을 읽는다.
  const dayPoints = weather ? todayHours(weather) : [];
  const nowHour = weather ? currentHour(weather) : 0;
  const hasFeelsSeries = weather ? hasHourlyFeels(weather) : false;
  const shift = weather ? nextBandShift(dayPoints, nowHour, comfortOffset) : null;
  const deltaYesterday = weather ? yesterdayDelta(weather) : null;
  const verdictNotes: string[] = [];
  if (weather && feelsNow !== null) {
    const gap = Math.round(weather.current.temperature_2m - feelsNow);
    if (gap >= 3) verdictNotes.push(`바람 때문에 기온보다 ${gap}° 춥게 느껴져요.`);
    else if (gap <= -3) verdictNotes.push(`습도 때문에 기온보다 ${-gap}° 덥게 느껴져요.`);
    // 밤 11시 넘어 바뀌는 건 외출 판단에 쓸모가 없어 말하지 않는다.
    if (shift && shift.hour <= 22) {
      const needsLayer = shift.band === "freezing" || shift.band === "cold" || shift.band === "chilly";
      verdictNotes.push(shift.direction === "colder"
        ? `${hourLabel(shift.hour)}부터 체감 ${Math.round(shift.feels)}°로 내려가요.${needsLayer ? ` ${BAND_LAYER[shift.band]}까지 챙기세요.` : ""}`
        : `${hourLabel(shift.hour)}엔 체감 ${Math.round(shift.feels)}°까지 올라 한 겹 벗어도 돼요.`);
    }
    const nowRain = dayPoints.find((point) => point.hour === nowHour)?.rain ?? 0;
    const rainStart = dayPoints.find((point) => point.hour > nowHour && point.rain >= 40);
    if (nowRain >= 40) verdictNotes.push("지금 비 올 확률이 높아요. 우산을 챙기세요.");
    else if (rainStart) verdictNotes.push(`${hourLabel(rainStart.hour)}부터 비 올 확률이 높아요. 우산을 챙기세요.`);
    if (!verdictNotes.length) verdictNotes.push(reasonFor(weather));
  }
  const yesterdayText = deltaYesterday === null ? null : Math.abs(deltaYesterday) < 1 ? "어제 이 시각과 비슷해요" : `어제 이 시각보다 ${Math.round(Math.abs(deltaYesterday))}° ${deltaYesterday < 0 ? "낮아요" : "높아요"}`;
  const todayRain = weather?.daily.precipitation_probability_max[0] ?? 0;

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
      <header className="wf-header">
        <div className="wf-header-inner">
          <a className="brand" href="#today" aria-label="Weather Fit 처음으로">
            <img src={`${ASSET_BASE}weather-fit-logo.webp`} alt="" width="32" height="32" />
            <span>Weather Fit</span>
          </a>
          <div className="header-actions">
            <button ref={cityTriggerRef} type="button" className="city-trigger" onClick={() => setCityOpen((open) => !open)} aria-expanded={cityOpen} aria-controls="city-menu" aria-haspopup="dialog">
              <MapPin size={16} strokeWidth={1.8} aria-hidden="true" />
              <span>{city.name}</span>
              <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" className="city-trigger-chevron" />
            </button>
            <button type="button" className="icon-button" onClick={() => void loadWeather(city)} aria-label="날씨 새로고침" title="날씨 새로고침">
              <RefreshCw size={18} strokeWidth={1.8} className={loadState === "loading" ? "is-spinning" : undefined} />
            </button>
          </div>
        </div>
        {cityOpen && (
          <div id="city-menu" ref={cityMenuRef} className="city-sheet" role="dialog" aria-label="지역 선택">
            <div className="city-sheet-head">
              <strong>지역 선택</strong>
              <button type="button" className="icon-button is-plain" onClick={() => { setCityOpen(false); requestAnimationFrame(() => cityTriggerRef.current?.focus()); }} aria-label="지역 선택 닫기"><X size={18} strokeWidth={1.8} /></button>
            </div>
            <input
              ref={citySearchRef}
              className="city-search"
              type="search"
              value={citySearch}
              onChange={(event) => setCitySearch(event.target.value)}
              placeholder={`시·군·구 검색 (전국 ${CITIES.length}곳)`}
              aria-label="지역 검색"
            />
            <div className="city-sheet-tools">
              <button type="button" onClick={useLocation}><Navigation size={16} strokeWidth={1.8} aria-hidden="true" /> 현재 위치</button>
              <button type="button" onClick={toggleFavoriteCity} aria-pressed={isCityFavorite}><Star size={16} strokeWidth={1.8} fill={isCityFavorite ? "currentColor" : "none"} aria-hidden="true" /> {isCityFavorite ? `${city.name} 저장됨` : `${city.name} 저장`}</button>
            </div>
            <div className="city-option-list">
              {visibleCities.length === 0 && <p className="city-empty">검색 결과가 없어요. 시·군·구 이름으로 찾아보세요.</p>}
              {visibleCities.map((item) => (
                <button key={item.id} type="button" className="city-option" aria-current={city.id === item.id ? "true" : undefined} onClick={() => selectCity(item)}>
                  <span>{item.name}</span><small>{regionLabel(item.subtitle)}</small>{city.id === item.id && <Check size={16} strokeWidth={2} aria-hidden="true" />}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {notice && <div className="toast" role="status" aria-live="polite"><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="안내 닫기"><X size={16} strokeWidth={1.8} /></button></div>}

      <main id="today" className="wf-main">
        <h1 className="sr-only">Weather Fit — {city.name} 오늘의 코디</h1>

        {installPrompt && <section className="banner" aria-label="앱 설치"><Download size={18} strokeWidth={1.8} aria-hidden="true" /><p>홈 화면에 설치하면 아침마다 더 빨리 열 수 있어요.</p><button type="button" className="btn btn-quiet" onClick={() => void installApp()}>앱으로 설치</button></section>}

        {errorText && weather && <div className="banner" role="status"><CloudRain size={18} strokeWidth={1.8} aria-hidden="true" /><p>{errorText}</p><button type="button" className="btn btn-quiet" onClick={() => void loadWeather(city)}>다시 시도</button></div>}

        {favoriteCities.length > 0 && <nav className="favorite-rail" aria-label="자주 보는 지역"><div>{favoriteCities.map((item) => <button key={item.id} type="button" className="chip" onClick={() => selectCity(item)} aria-current={item.id === city.id ? "page" : undefined}>{item.name}</button>)}</div><button type="button" className="link-button" onClick={() => setCityOpen(true)}>지역 관리</button></nav>}

        {weatherRisks.length > 0 && <section className="alerts" aria-labelledby="alerts-heading"><h2 id="alerts-heading" className="sr-only">외출 주의</h2><ul>{weatherRisks.map((risk) => <li key={risk.id} className={`alert is-${risk.level}`}><AlertTriangle size={18} strokeWidth={1.8} aria-hidden="true" /><p><strong>{risk.label}</strong> {risk.detail} {risk.action}</p></li>)}</ul></section>}

        <div className="today">
          <section className="now" aria-labelledby="weather-heading">
            <div className="place">
              <h2 id="weather-heading">{city.name}</h2>
              <p>{regionLabel(city.subtitle)}, {formatKoreanDate()}{weather ? ` ${formatWeatherTimestamp(weather.current.time)} ${errorText ? "마지막 확인" : "기준"}` : ""}</p>
            </div>
            {loadState === "loading" && !weather ? (
              <div className="now-loading" aria-label="날씨를 불러오는 중" role="status"><span /><span /><span /></div>
            ) : weather && feelsNow !== null ? (
              <>
                <div className="reading">
                  <p className="reading-temp" aria-label={`현재 기온 ${Math.round(weather.current.temperature_2m)}도`}>{Math.round(weather.current.temperature_2m)}°</p>
                  <div className="reading-side">
                    <p className="reading-cond"><WeatherIcon size={20} strokeWidth={1.8} aria-hidden="true" />{weatherLabel(weather.current.weather_code)}</p>
                    <p className="reading-feels">체감 <b>{Math.round(feelsNow)}°</b></p>
                    {yesterdayText && <p className="reading-delta">{deltaYesterday !== null && Math.abs(deltaYesterday) >= 1 && (deltaYesterday < 0 ? <ArrowDown size={14} strokeWidth={2} aria-hidden="true" /> : <ArrowUp size={14} strokeWidth={2} aria-hidden="true" />)}{yesterdayText}</p>}
                  </div>
                </div>
                <div className="verdict">
                  <p className="verdict-line">{BAND_VERDICT[weatherBand]}</p>
                  <ul className="verdict-notes">{verdictNotes.slice(0, 3).map((note) => <li key={note}>{note}</li>)}</ul>
                </div>
                {dayPoints.length >= 6 && <DayChart points={dayPoints} nowHour={nowHour} offset={comfortOffset} hasFeels={hasFeelsSeries} nowAt={nowHour + (Number(weather.current.time.slice(14, 16)) || 0) / 60} nowValue={hasFeelsSeries ? feelsNow : weather.current.temperature_2m} />}
                <dl className="facts">
                  <div><dt>최저·최고</dt><dd><span className="t-low">{Math.round(weather.daily.temperature_2m_min[0])}°</span> <span className="t-high">{Math.round(weather.daily.temperature_2m_max[0])}°</span></dd></div>
                  <div><dt>강수 확률</dt><dd className={todayRain >= 50 ? "is-wet" : undefined}>{todayRain}%</dd></div>
                  <div><dt>바람</dt><dd>{Math.round(weather.current.wind_speed_10m)}<small>km/h</small></dd></div>
                  <div><dt>습도</dt><dd>{weather.current.relative_humidity_2m}%</dd></div>
                  <div><dt>자외선</dt><dd>{Math.round(weather.daily.uv_index_max[0] ?? 0)}</dd></div>
                </dl>
              </>
            ) : (
              <div className="now-empty">
                <p className="now-empty-title">날씨를 불러오지 못했어요</p>
                <p>연결을 확인한 뒤 다시 시도해 주세요. 지금 보이는 코디는 선선한 날(20°) 기준이에요.</p>
                <button type="button" className="btn btn-primary" onClick={() => void loadWeather(city)}><RefreshCw size={16} strokeWidth={1.8} aria-hidden="true" /> 다시 불러오기</button>
              </div>
            )}
          </section>

          <section className="outfit" aria-labelledby="outfit-heading">
            <div className="outfit-top">
              <div className="seg seg-style" role="group" aria-label="스타일">
                {(Object.keys(STYLE_LABELS) as StyleId[]).map((id) => <button key={id} type="button" aria-pressed={style === id} onClick={() => setStyle(id)}>{STYLE_LABELS[id]}</button>)}
              </div>
            </div>
            <div className="outfit-title">
              <div className="outfit-name">
                <h2 id="outfit-heading">{outfit.name}</h2>
                <p className="outfit-context">{BAND_LABELS[weatherBand]} 기온대에 맞춘 {outfit.tone === "cool" ? "쿨톤" : "웜톤"} 코디{rainRisk ? ", 비 대비로 신발·소품 조정" : ""}</p>
              </div>
              <button type="button" className={isSaved ? "icon-button is-on" : "icon-button"} onClick={toggleSaved} aria-pressed={isSaved} aria-label={isSaved ? "저장한 룩에서 빼기" : "이 룩 저장하기"} title={isSaved ? "저장됨" : "저장"}><Bookmark size={18} strokeWidth={1.8} fill={isSaved ? "currentColor" : "none"} /></button>
            </div>
            <p className="outfit-note">{outfit.note}</p>
            <ul className="pieces" aria-label="코디 구성 — 겉에서 안쪽, 위에서 아래 순서">
              {piecesList.map((piece) => {
                const isMissing = missing.includes(piece.value);
                return (
                  <li key={piece.field} className={isMissing ? "is-missing" : undefined}>
                    <span className="piece-label">{piece.label}</span>
                    <span className="piece-value">{piece.value}{isMissing && <em>옷장에 없음</em>}</span>
                    <button type="button" className="piece-toggle" aria-pressed={isMissing} onClick={() => toggleMissing(piece.value)} aria-label={isMissing ? `${piece.value} 있음으로 되돌리기` : `${piece.value} 옷장에 없음으로 표시`}>{isMissing ? "있어요" : "없어요"}</button>
                  </li>
                );
              })}
            </ul>
            <p className="outfit-point"><span>포인트</span>{baseOutfit.point}</p>
            {wardrobeAlternatives.length > 0 && <section className="swaps" aria-labelledby="swaps-heading"><h3 id="swaps-heading">없는 아이템 대신</h3><ul>{wardrobeAlternatives.map((alternative) => <li key={alternative.item}><span className="swap-from">{alternative.item}</span><strong>{alternative.replacement}</strong><small>{alternative.detail}</small></li>)}</ul></section>}
            <div className="outfit-actions">
              <button type="button" className={isWorn ? "btn btn-primary is-done" : "btn btn-primary"} onClick={toggleWorn} aria-pressed={isWorn}>{isWorn && <Check size={16} strokeWidth={2} aria-hidden="true" />}{isWorn ? "오늘 입었어요" : "오늘 이걸로 입기"}</button>
              <button type="button" className="btn btn-quiet" onClick={() => void shareOutfit()}><Share2 size={16} strokeWidth={1.8} aria-hidden="true" /> 공유</button>
            </div>
            <p className="alternate"><strong>{outfit.alternate}</strong>{josa(outfit.alternate, "으로")} 바꿔도 오늘의 온도 균형은 유지돼요.</p>
            {fitSignals.length > 0 && <section className="reasons" aria-labelledby="reasons-heading"><h3 id="reasons-heading">이 코디인 이유</h3><dl>{fitSignals.map((signal) => <div key={signal.label}><dt>{signal.label}</dt><dd><strong>{signal.value}</strong> {signal.detail}</dd></div>)}</dl></section>}
            <details className="prefs">
              <summary>내 기준 <span>{[tone !== "all" ? (tone === "cool" ? "쿨톤" : "웜톤") : null, comfort !== "neutral" ? (comfort === "warmer" ? "추위 탐" : "더위 탐") : null, occasion !== "any" ? ({ work: "출근", weekend: "주말", evening: "저녁" } as const)[occasion] : null].filter(Boolean).join(", ") || "기본"}</span><ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" /></summary>
              <div className="prefs-body">
                {segmented<ToneId>("tone", "선호 톤", [["all", "전체"], ["cool", "쿨톤"], ["warm", "웜톤"]], tone, setTone)}
                {segmented<ComfortId>("comfort", "체감", [["neutral", "보통"], ["warmer", "추위 탐"], ["cooler", "더위 탐"]], comfort, setComfort)}
                {segmented<OccasionId>("occasion", "일정", [["any", "상관없음"], ["work", "출근"], ["weekend", "주말"], ["evening", "저녁"]], occasion, setOccasion)}
                <p className="prefs-note">{occasionLine(occasion)}</p>
              </div>
            </details>
          </section>
          {weather && <section className="leave" aria-labelledby="leave-heading">
            <h2 id="leave-heading" className="section-title">나가기 전</h2>
            {departureAdvice && <p className={`departure is-${departureAdvice.tone}`}><strong>{departureAdvice.title}</strong>{departureAdvice.detail}</p>}
            <ul className="checklist">{checklist.map((step) => { const checked = checkedSteps.includes(step.id); return <li key={step.id}><button type="button" aria-pressed={checked} className="check" onClick={() => setCheckedSteps((items) => checked ? items.filter((item) => item !== step.id) : [...items, step.id])}><span className="check-box" aria-hidden="true">{checked && <Check size={14} strokeWidth={2.5} />}</span><span className="check-text"><b>{step.label}</b><small>{step.detail}</small></span></button></li>; })}</ul>
          </section>}
        </div>

        <div className="plan">
          <section className="week" aria-labelledby="week-heading">
            <h2 id="week-heading" className="section-title">{FORECAST_DAYS}일 예보</h2>
            {weather ? (
              <table className="week-table">
                <caption className="sr-only">{FORECAST_DAYS}일 예보 — 날씨, 강수 확률, 최저·최고 기온</caption>
                <thead className="sr-only"><tr><th scope="col">날짜</th><th scope="col">날씨</th><th scope="col">강수 확률</th><th scope="col">최저</th><th scope="col">기온 범위</th><th scope="col">최고</th></tr></thead>
                <tbody>
                  {weekDays.map((date, index) => {
                    const DayIcon = weatherIcon(weather.daily.weather_code[index]);
                    const lo = weather.daily.temperature_2m_min[index];
                    const hi = weather.daily.temperature_2m_max[index];
                    const rain = weather.daily.precipitation_probability_max[index] ?? 0;
                    const nowPct = index === 0 ? ((Math.min(hi, Math.max(lo, weather.current.temperature_2m)) - weekLow) / weekSpan) * 100 : null;
                    return (
                      <tr key={date} className={index === 0 ? "is-today" : undefined}>
                        <th scope="row">{index === 0 ? "오늘" : dayName(date, true)}</th>
                        <td className="week-cond"><DayIcon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{weatherLabel(weather.daily.weather_code[index])}</span></td>
                        <td className={rain >= 50 ? "week-rain is-wet" : "week-rain"}>{rain >= 10 ? `${rain}%` : <span className="sr-only">{rain}%</span>}</td>
                        <td className="week-lo">{Math.round(lo)}°</td>
                        <td className="week-range" aria-hidden="true"><span className="range-track"><span className="range-fill" style={{ left: `${((lo - weekLow) / weekSpan) * 100}%`, right: `${100 - ((hi - weekLow) / weekSpan) * 100}%` }} />{nowPct !== null && <span className="range-now" style={{ left: `${nowPct}%` }} />}</span></td>
                        <td className="week-hi">{Math.round(hi)}°</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : <p className="muted">예보를 불러오고 있어요.</p>}
          </section>
          <section className="ahead" aria-labelledby="ahead-heading">
            <h2 id="ahead-heading" className="section-title">내일 준비</h2>
            {weather && weather.daily.time[1] ? (
              <div className="tomorrow">
                <p className="tomorrow-line"><strong>{dayName(weather.daily.time[1])}</strong> <span className="t-low">{Math.round(weather.daily.temperature_2m_min[1])}°</span> <span className="t-high">{Math.round(weather.daily.temperature_2m_max[1])}°</span>, {weatherLabel(weather.daily.weather_code[1])}, 강수 {weather.daily.precipitation_probability_max[1] ?? 0}%</p>
                <p className="tomorrow-rule">{(weather.daily.precipitation_probability_max[1] ?? 0) >= 40 ? "비가 예보되어 있어요. 오늘 밤 방수 신발을 꺼내 두세요." : "온도 변화가 크지 않아요. 오늘의 코디를 그대로 활용할 수 있어요."}</p>
                <button type="button" className={isTomorrowPrepared ? "btn btn-quiet is-done" : "btn btn-quiet"} onClick={toggleTomorrowPrepared} aria-pressed={isTomorrowPrepared}>{isTomorrowPrepared ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : <CalendarDays size={16} strokeWidth={1.8} aria-hidden="true" />}{isTomorrowPrepared ? "내일 준비 끝" : "내일 코디 미리 준비"}</button>
              </div>
            ) : <p className="muted">날씨를 불러오면 내일 준비물도 함께 정리해 드려요.</p>}
            {weather && weekPrep.length > 0 && (
              <div className="prep" aria-labelledby="prep-heading">
                <h3 id="prep-heading">이번 주 미리 꺼내 둘 것</h3>
                <ul>{weekPrep.map((item) => <li key={item.id}><strong>{item.label}</strong> {item.detail}</li>)}</ul>
              </div>
            )}
          </section>
        </div>

        <section className="records" aria-labelledby="records-heading">
          <div className="records-head">
            <h2 id="records-heading" className="section-title">내 기록</h2>
            <p className="records-counts">저장한 룩 <b>{saved.length}</b>, 입은 날 <b>{worn.length}</b></p>
          </div>
          {archiveItems.length > 0 ? <ul className="record-list">{archiveItems.slice(0, 3).map((item) => <li key={item.id}><div className="record-main"><strong>{item.name}</strong><span>{item.cityName}{item.temperature !== undefined ? `, 체감 ${item.temperature}°` : ""}{item.condition ? `, ${item.condition}` : ""}</span></div><span className="record-tag">{item.isWorn ? "입음" : "저장"}{item.isWorn && item.isSaved ? ", 저장" : ""}</span><time className="record-time">{formatArchiveDate(item.recordedAt)}</time><button type="button" className="icon-button is-plain" onClick={() => removeArchiveItem(item.id)} aria-label={`${item.name} 기록 지우기`} title="기록 지우기"><X size={16} strokeWidth={1.8} /></button></li>)}</ul> : <p className="muted records-empty">코디를 저장하거나 “오늘 이걸로 입기”를 누르면 그날 날씨와 함께 여기에 남아요.</p>}
          <div className="records-foot">
            <p className="records-privacy">기록은 이 브라우저에만 저장돼요. 기기를 옮길 때는 파일로 내려받아 불러오세요.</p>
            <div className="records-actions">
              <button type="button" className="btn btn-quiet" onClick={exportArchive}><Download size={16} strokeWidth={1.8} aria-hidden="true" /> 내려받기</button>
              <label className="btn btn-quiet"><Upload size={16} strokeWidth={1.8} aria-hidden="true" /> 불러오기<input className="sr-only" type="file" accept="application/json,.json" onChange={(event) => void importArchive(event)} /></label>
              <button type="button" className="btn btn-danger" onClick={clearLocalRecords}><Trash2 size={16} strokeWidth={1.8} aria-hidden="true" /> 이 기기 기록 초기화</button>
            </div>
          </div>
        </section>
      </main>

      {/* Open-Meteo 데이터는 CC BY 4.0 — 데이터를 보여주는 곳 가까이에 출처 링크를 둬야 한다. */}
      <footer className="wf-footer"><span>Weather Fit</span><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Weather data by Open-Meteo.com</a></footer>
    </div>
  );
}
