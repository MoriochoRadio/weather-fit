/**
 * Open-Meteo 응답과, 오프라인 대비로 localStorage에 저장해 둔 그 스냅샷의 모양.
 *
 * 저장된 스냅샷은 예전 버전의 앱이 다른 모양으로 남겼을 수도 있고 손상됐을 수도 있다.
 * 모양을 확인하지 않고 쓰면 첫 렌더에서 `weather.current.apparent_temperature` 같은
 * 접근이 TypeError를 내며 화면 전체가 죽는다. 화면이 읽는 최소 형태만 확인하고,
 * 맞지 않으면 스냅샷이 없는 것처럼 다룬다.
 */
export type WeatherData = {
  current: {
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    weather_code: number;
    wind_speed_10m: number;
    time: string;
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    /** 예상 강수량(mm). 이 필드를 받기 전에 저장된 스냅샷에는 없다. */
    precipitation_sum?: number[];
    uv_index_max: number[];
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    /** 시간별 체감 기온. 이 필드를 받기 전에 저장된 스냅샷에는 없다. */
    apparent_temperature?: number[];
    precipitation_probability: number[];
  };
};

const CURRENT_NUMBERS = ["temperature_2m", "apparent_temperature", "relative_humidity_2m", "weather_code", "wind_speed_10m"] as const;
const DAILY_ARRAYS = ["time", "weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max", "uv_index_max"] as const;
const HOURLY_ARRAYS = ["time", "temperature_2m", "precipitation_probability"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 화면이 읽는 최소 형태를 갖췄으면 WeatherData로, 아니면 null. */
export function weatherFromUnknown(value: unknown): WeatherData | null {
  if (!isRecord(value)) return null;
  const { current, daily, hourly } = value;
  if (!isRecord(current) || !isRecord(daily) || !isRecord(hourly)) return null;
  if (typeof current.time !== "string" || !CURRENT_NUMBERS.every((key) => typeof current[key] === "number")) return null;
  if (!DAILY_ARRAYS.every((key) => Array.isArray(daily[key])) || !HOURLY_ARRAYS.every((key) => Array.isArray(hourly[key]))) return null;
  if ((daily.time as unknown[]).length === 0 || typeof (daily.time as unknown[])[0] !== "string") return null;

  let snapshot = value as WeatherData;
  // 선택 필드가 배열이 아니면 없는 것으로 본다 — 스냅샷 전체를 버릴 이유는 아니다.
  if (daily.precipitation_sum !== undefined && !Array.isArray(daily.precipitation_sum)) {
    snapshot = { ...snapshot, daily: { ...snapshot.daily, precipitation_sum: undefined } };
  }
  if (hourly.apparent_temperature !== undefined && !Array.isArray(hourly.apparent_temperature)) {
    snapshot = { ...snapshot, hourly: { ...snapshot.hourly, apparent_temperature: undefined } };
  }
  return snapshot;
}

const DAILY_KEYS = [...DAILY_ARRAYS, "precipitation_sum"] as const;

/**
 * "어제 같은 시각과 비교"를 위해 예보를 past_days=1로 받는다. 그러면 일별 배열의 첫 칸이 어제가 되는데,
 * 화면과 추천은 모두 daily[0]을 오늘로 읽는다. 일별 배열만 오늘부터 시작하도록 자르고,
 * 시간별 배열은 어제 몫을 남겨 둔다(시간별은 시각 문자열로 찾으므로 앞에 몇 칸이 더 있어도 된다).
 * 이미 오늘부터 시작하는 데이터(예전 스냅샷)는 그대로 돌려준다.
 */
export function trimDailyToToday(data: WeatherData): WeatherData {
  const today = data.current.time.slice(0, 10);
  const start = data.daily.time.indexOf(today);
  if (start <= 0) return data;
  const daily = { ...data.daily };
  for (const key of DAILY_KEYS) {
    const values = daily[key];
    if (Array.isArray(values)) (daily as Record<string, unknown>)[key] = values.slice(start);
  }
  return { ...data, daily };
}
