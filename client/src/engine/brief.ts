import type { WeatherData } from "../lib/weatherSnapshot";
import { withJosa } from "../lib/josa";
import { type OutHour, UMBRELLA_PROBABILITY, hourIn } from "./plan";
import { rainAlert } from "./rain";

/**
 * 답 아래에 붙는 "알아둘 것". 많아야 두 줄이다.
 *
 * 예전에는 같은 비 소식이 맨 위 경고 띠, 판정 아래 한 줄, "나가기 전" 상자에 따로따로 나왔다.
 * 한 가지 일은 한 줄로만 말한다 — 비라면 "언제부터 · 얼마나 · 그래서 무엇을"을 한 문장에 담는다.
 * 추워지고 풀리는 시각은 plan.ts의 followUp이 말하므로 여기서는 되풀이하지 않는다.
 */
export type BriefKind = "thunder" | "rain" | "snow" | "wind" | "heat" | "uv" | "feels" | "calm";
export type BriefLevel = "critical" | "attention" | "info";
export type BriefNote = { id: BriefKind; level: BriefLevel; text: string };

const LEVEL_ORDER: BriefLevel[] = ["critical", "attention", "info"];

function formatMm(amount: number) {
  return `${Number(amount.toFixed(1))}mm`;
}

/** 외출하는 동안의 비·눈: 나갈 때 이미 오는지, 아니면 몇 번째 시각부터인지. 없으면 null. */
export function wetStart(hours: OutHour[]): { at: number; snow: boolean } | null {
  const at = hours.findIndex((item) => item.rain >= UMBRELLA_PROBABILITY);
  return at < 0 ? null : { at, snow: hours[at].snow };
}

function wetNote(weather: WeatherData, hours: OutHour[], startsNow: boolean): BriefNote | null {
  const start = wetStart(hours);
  if (!start) return null;
  const word = start.snow ? "눈" : "비";
  const day = weather.daily.time.indexOf(hours[start.at].date);
  const amount = day >= 0 ? weather.daily.precipitation_sum?.[day] : undefined;
  const heavy = rainAlert(weather.daily.precipitation_probability_max[day] ?? 0, amount)?.id === "heavy-rain";
  const today = weather.current.time.slice(0, 10);
  const when = start.at === 0
    ? `${startsNow ? "지금" : "나갈 때"} ${word} 올 확률이 ${hours[0].rain}%예요.`
    : `${hourIn({ hours }, start.at, today)}부터 ${word} 올 확률이 높아요.`;
  const howMuch = heavy ? ` 하루 예상량이 ${formatMm(amount!)}로 많아요.` : "";
  const action = start.snow
    ? " 우산과 미끄럽지 않은 신발을 준비하세요."
    : heavy ? " 우산과 방수 신발을 챙기세요." : " 우산을 챙기세요.";
  return { id: start.snow ? "snow" : "rain", level: heavy ? "critical" : "attention", text: `${when}${howMuch}${action}` };
}

export function buildBrief(weather: WeatherData, hours: OutHour[], startsNow: boolean): BriefNote[] {
  if (!hours.length) return [];
  const notes: BriefNote[] = [];

  // 천둥·바람·체감 차이는 관측값이라 "지금" 나갈 때만 말할 수 있다.
  if (startsNow && [95, 96, 99].includes(weather.current.weather_code)) {
    notes.push({ id: "thunder", level: "critical", text: "천둥·번개가 치고 있어요. 바깥에 오래 머물지 마세요." });
  }
  const wet = wetNote(weather, hours, startsNow);
  if (wet) notes.push(wet);
  const wind = weather.current.wind_speed_10m;
  if (startsNow && wind >= 30) notes.push({ id: "wind", level: "attention", text: `바람이 시속 ${Math.round(wind)}km로 강해요. 모자와 우산이 날리지 않게 조심하세요.` });
  const hottest = Math.max(...hours.map((item) => item.feels));
  if (hottest >= 33) notes.push({ id: "heat", level: "attention", text: `체감이 ${Math.round(hottest)}°까지 올라요. 물을 챙기고 한낮 햇볕은 피하세요.` });
  const uv = Math.max(...hours.map((item) => item.uv ?? 0));
  if (uv >= 8) notes.push({ id: "uv", level: "attention", text: `자외선 지수가 ${withJosa(String(Math.round(uv)), "으로")} 매우 높아요. 모자나 자외선 차단제를 챙기세요.` });

  if (startsNow) {
    const gap = Math.round(weather.current.temperature_2m) - Math.round(weather.current.apparent_temperature);
    if (gap >= 4) notes.push({ id: "feels", level: "info", text: wind >= 15 ? `바람 때문에 기온보다 ${gap}° 춥게 느껴져요.` : `실제 기온보다 ${gap}° 춥게 느껴져요.` });
    else if (gap <= -4) notes.push({ id: "feels", level: "info", text: `습도 때문에 기온보다 ${-gap}° 덥게 느껴져요.` });
  }
  if (!notes.length) notes.push({ id: "calm", level: "info", text: "밖에 있는 동안 비 소식은 없어요." });

  return notes
    .map((note, index) => ({ note, index }))
    .sort((a, b) => LEVEL_ORDER.indexOf(a.note.level) - LEVEL_ORDER.indexOf(b.note.level) || a.index - b.index)
    .map(({ note }) => note)
    .slice(0, 2);
}
