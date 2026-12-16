import type { TempBand } from "../types";
import type { WeatherData } from "../lib/weatherSnapshot";
import { BAND_ORDER, tempBand } from "./recommend";

/**
 * 추천 엔진의 6단계 기온대를 "몇 겹을 입나"로 읽는다.
 * 경계값은 tempBand와 같다 — 그래프의 띠와 추천이 서로 다른 기준을 쓰면 "왜 이 코디인지"가 어긋난다.
 */
export const BAND_FLOOR: Record<TempBand, number> = {
  freezing: -Infinity,
  cold: 0,
  chilly: 9,
  mild: 17,
  warm: 23,
  hot: 28,
};

/**
 * 기온대마다 코디 데이터에서 실제로 나오는 겉옷 단계. layers.test.ts가 코디 75벌과 대조한다
 * (한파·추움은 거의 전부 아우터, 쌀쌀은 재킷·가디건, 따뜻·더움은 아우터가 드물다).
 */
export const BAND_LAYER: Record<TempBand, string> = {
  freezing: "패딩·두꺼운 코트",
  cold: "코트·패딩",
  chilly: "재킷·가디건",
  mild: "겉옷은 선택",
  warm: "얇은 상의 한 장",
  hot: "반팔·통기성 소재",
};

/** 첫 화면의 판정 한 줄. */
export const BAND_VERDICT: Record<TempBand, string> = {
  freezing: "패딩이나 두꺼운 코트에 목까지 덮어야 해요",
  cold: "코트나 패딩을 입어야 하는 날이에요",
  chilly: "재킷이나 가디건 한 겹이 필요해요",
  mild: "얇은 겉옷 하나면 충분해요",
  warm: "얇은 상의 한 장이면 돼요",
  hot: "반팔에 바람이 잘 통하는 소재로 입으세요",
};

export type HourPoint = {
  /** 0~23 */
  hour: number;
  temp: number;
  /** 시간별 체감이 없는 예전 스냅샷이면 기온과 같다 */
  feels: number;
  rain: number;
};

/** 오늘(daily.time[0]) 0~23시의 시간별 값. 빠진 시각은 건너뛴다. */
export function todayHours(weather: WeatherData): HourPoint[] {
  const date = weather.daily.time[0];
  const feels = weather.hourly.apparent_temperature;
  const points: HourPoint[] = [];
  weather.hourly.time.forEach((time, index) => {
    if (!time.startsWith(`${date}T`)) return;
    const temp = weather.hourly.temperature_2m[index];
    if (!Number.isFinite(temp)) return;
    const feel = feels?.[index];
    points.push({
      hour: Number(time.slice(11, 13)),
      temp,
      feels: typeof feel === "number" && Number.isFinite(feel) ? feel : temp,
      rain: weather.hourly.precipitation_probability[index] ?? 0,
    });
  });
  return points;
}

export function hasHourlyFeels(weather: WeatherData) {
  return Array.isArray(weather.hourly.apparent_temperature) && weather.hourly.apparent_temperature.length > 0;
}

/** 현재 시각(current.time)의 시. */
export function currentHour(weather: WeatherData) {
  const hour = Number(weather.current.time.slice(11, 13));
  return Number.isFinite(hour) ? hour : 0;
}

export type BandShift = { hour: number; feels: number; band: TempBand; direction: "colder" | "warmer" };

/**
 * 지금 이후 오늘 안에서 체감이 처음으로 다른 기온대로 넘어가는 시각.
 * offset은 추천과 같은 체감 보정(추위 탐 -3, 더위 탐 +3)이다.
 */
export function nextBandShift(points: HourPoint[], fromHour: number, offset = 0): BandShift | null {
  const now = points.find((point) => point.hour === fromHour) ?? points.find((point) => point.hour > fromHour);
  if (!now) return null;
  const startBand = tempBand(now.feels + offset);
  for (const point of points) {
    if (point.hour <= now.hour) continue;
    const band = tempBand(point.feels + offset);
    if (band === startBand) continue;
    const direction = BAND_ORDER.indexOf(band) < BAND_ORDER.indexOf(startBand) ? "colder" : "warmer";
    return { hour: point.hour, feels: point.feels, band, direction };
  }
  return null;
}

/**
 * 어제 같은 시각과 비교한 체감 차이(오늘 - 어제). 어제 시간별 값이 없으면(past_days 없이 받은 스냅샷) null.
 * 시간별 체감이 없으면 기온끼리 비교한다.
 */
export function yesterdayDelta(weather: WeatherData): number | null {
  const date = weather.daily.time[0];
  const hour = String(currentHour(weather)).padStart(2, "0");
  const todayIndex = weather.hourly.time.indexOf(`${date}T${hour}:00`);
  if (todayIndex < 24) return null;
  const yesterdayIndex = todayIndex - 24;
  const series = hasHourlyFeels(weather) ? weather.hourly.apparent_temperature! : weather.hourly.temperature_2m;
  const today = series[todayIndex];
  const before = series[yesterdayIndex];
  // 24칸 앞이 정말 어제 같은 시각인지 확인한다(서머타임·빠진 시각 대비).
  if (!weather.hourly.time[yesterdayIndex]?.endsWith(`T${hour}:00`)) return null;
  if (!Number.isFinite(today) || !Number.isFinite(before)) return null;
  return today - before;
}

/** "오후 3시", "밤 9시"처럼 하루 안의 때를 붙여 읽는다. */
export function hourLabel(hour: number) {
  if (hour === 0) return "자정";
  if (hour === 12) return "낮 12시";
  if (hour < 6) return `새벽 ${hour}시`;
  if (hour < 12) return `오전 ${hour}시`;
  if (hour < 18) return `오후 ${hour - 12}시`;
  if (hour < 21) return `저녁 ${hour - 12}시`;
  return `밤 ${hour - 12}시`;
}
