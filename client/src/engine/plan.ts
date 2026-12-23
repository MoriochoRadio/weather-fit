import type { TempBand } from "../types";
import type { WeatherData } from "../lib/weatherSnapshot";
import { withJosa } from "../lib/josa";
import { hourLabel } from "./layers";
import { BAND_ORDER, tempBand } from "./recommend";

/**
 * 외출 계획 — "나가는 시각부터 들어오는 시각까지 몇 겹을 입고, 언제 더하고 벗나".
 *
 * 하루를 통째로 요약하면 정작 밖에 없는 새벽 기온이 옷차림을 정해 버린다.
 * 그래서 밖에 있는 시간만 잘라 그 안의 체감으로 겹을 센다. 기준은 추천과 같은 tempBand다.
 */

/** 시간별 값이 없는 칸은 만들지 않는다. index는 weather.hourly 배열의 자리다. */
export type OutHour = {
  index: number;
  date: string;
  hour: number;
  temp: number;
  feels: number;
  rain: number;
  snow: boolean;
  uv: number | null;
};

export type LayerId = "base" | "mid" | "outer" | "acc";
export type Layer = { id: LayerId; name: string; spoken: string };

/** 기온대마다 입는 겹 수. 4는 "3겹에 목도리·장갑"이다. */
export const BAND_COUNT: Record<TempBand, number> = { freezing: 4, cold: 3, chilly: 2, mild: 2, warm: 1, hot: 1 };

/** 체감이 이 확률 이상이면 우산이 필요하다고 본다. */
export const UMBRELLA_PROBABILITY = 40;
/** 자외선 지수 6부터 "높음"이다. */
export const SUN_UV = 6;
/** 한 번에 볼 수 있는 가장 긴 외출(시간). */
export const MAX_OUTING_HOURS = 16;

const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);

export function isSnowCode(code: number | undefined) {
  return code !== undefined && SNOW_CODES.has(code);
}

/** "3겹", 한파는 "3겹+목도리". */
export function countLabel(count: number) {
  return count >= 4 ? "3겹+목도리" : `${count}겹`;
}

/** hourly 배열에서 지금 이후(지금 시간대 포함) 값. 지금 칸은 관측값(current)을 쓴다 — 화면 위쪽 숫자와 같아야 한다. */
export function hoursFromNow(weather: WeatherData): OutHour[] {
  const now = weather.current.time;
  const nowKey = `${now.slice(0, 13)}:00`;
  const feels = weather.hourly.apparent_temperature;
  const out: OutHour[] = [];
  weather.hourly.time.forEach((time, index) => {
    if (time < nowKey) return;
    const isNow = time === nowKey;
    const temp = isNow ? weather.current.temperature_2m : weather.hourly.temperature_2m[index];
    if (typeof temp !== "number" || !Number.isFinite(temp)) return;
    const feel = isNow ? weather.current.apparent_temperature : feels?.[index];
    const uv = weather.hourly.uv_index?.[index];
    out.push({
      index,
      date: time.slice(0, 10),
      hour: Number(time.slice(11, 13)),
      temp,
      feels: typeof feel === "number" && Number.isFinite(feel) ? feel : temp,
      rain: weather.hourly.precipitation_probability[index] ?? 0,
      snow: isSnowCode(isNow ? weather.current.weather_code : weather.hourly.weather_code?.[index]),
      uv: typeof uv === "number" && Number.isFinite(uv) ? uv : null,
    });
  });
  return out;
}

/** 다음 날짜 "YYYY-MM-DD". */
export function nextDate(date: string) {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  return parsed.toISOString().slice(0, 10);
}

/** 나갈 수 있는 시각: 지금부터 내일 밤 10시까지. */
export function leaveOptions(hours: OutHour[]): OutHour[] {
  if (!hours.length) return [];
  const tomorrow = nextDate(hours[0].date);
  return hours.filter((item, i) => i < hours.length - 1 && (item.date === hours[0].date || (item.date === tomorrow && item.hour <= 22)));
}

/** 들어올 수 있는 시각: 나간 다음 시각부터 최대 16시간. */
export function backOptions(hours: OutHour[], leave: number): OutHour[] {
  return hours.slice(leave + 1, leave + 1 + MAX_OUTING_HOURS);
}

/**
 * 고른 값에서 실제 구간을 정한다. 지난 시각을 골라 둔 채 시간이 흘렀으면 "지금"으로 돌아오고,
 * 평소 들어오는 시각이 이미 지났으면 세 시간 뒤로 잡는다.
 */
export function resolveOuting(hours: OutHour[], leaveAt: string | null, backHour: number): { leave: number; back: number } | null {
  if (hours.length < 2) return null;
  const options = leaveOptions(hours);
  const found = leaveAt ? options.findIndex((item) => hourKey(item) === leaveAt) : 0;
  const leave = Math.max(0, found);
  const backs = backOptions(hours, leave);
  const usual = backs.findIndex((item) => item.hour === backHour);
  const back = leave + 1 + (usual >= 0 ? usual : Math.min(2, backs.length - 1));
  return { leave, back };
}

export function hourKey(item: OutHour) {
  return `${item.date}T${String(item.hour).padStart(2, "0")}:00`;
}

/** 한 시간만 달라졌다가 돌아오는 겹은 바꿔 입을 일이 아니다 — 앞뒤와 같게 고른다. */
export function smoothCounts(counts: number[]) {
  const out = [...counts];
  for (let i = 1; i < out.length - 1; i++) {
    if (out[i] !== out[i - 1] && out[i - 1] === counts[i + 1]) out[i] = out[i - 1];
  }
  return out;
}

/** 그날 가장 추운 때를 기준으로 챙길 옷을 안쪽부터 늘어놓는다. 덜 추운 때는 바깥 것부터 벗는다. */
export function kitFor(coldest: TempBand, warmest: TempBand): Layer[] {
  const cold = coldest === "cold" || coldest === "freezing";
  const base: Layer = warmest === "hot"
    ? { id: "base", name: "반팔", spoken: "반팔" }
    : warmest === "warm"
      ? { id: "base", name: "얇은 상의", spoken: "얇은 상의" }
      : cold
        ? { id: "base", name: "얇은 이너", spoken: "얇은 이너" }
        : { id: "base", name: "긴팔", spoken: "긴팔" };
  if (BAND_COUNT[coldest] === 1) return [base];
  if (coldest === "mild") return [base, { id: "outer", name: "얇은 겉옷", spoken: "얇은 겉옷" }];
  if (coldest === "chilly") return [base, { id: "outer", name: "재킷·가디건", spoken: "재킷이나 가디건" }];
  const mid: Layer = { id: "mid", name: "니트", spoken: "니트" };
  if (coldest === "cold") return [base, mid, { id: "outer", name: "코트·패딩", spoken: "코트나 패딩" }];
  return [base, mid, { id: "outer", name: "두꺼운 패딩", spoken: "두꺼운 패딩" }, { id: "acc", name: "목도리·장갑", spoken: "목도리와 장갑" }];
}

export type LayerChange = { at: number; from: number; to: number };
export type Run = { from: number; to: number };

/** 참인 칸이 이어지는 구간(양끝 포함). */
export function runsOf(flags: boolean[]): Run[] {
  const runs: Run[] = [];
  flags.forEach((on, i) => {
    if (!on) return;
    const last = runs[runs.length - 1];
    if (last && last.to === i - 1) last.to = i;
    else runs.push({ from: i, to: i });
  });
  return runs;
}

export type OutingPlan = {
  hours: OutHour[];
  /** 나가는 때가 지금인가 */
  startsNow: boolean;
  counts: number[];
  kit: Layer[];
  coldest: TempBand;
  warmest: TempBand;
  /** 코디를 고를 때 쓰는 기온대 */
  outfitBand: TempBand;
  changes: LayerChange[];
  headline: string;
  followUp: string;
  /** 나갈 때는 안 입지만 챙겨야 하는 옷 */
  carry: Layer[];
  wet: boolean[];
  sunny: boolean[];
  rainMax: number;
};

/** 자정은 "내일 자정"이라고 하면 어느 날 밤인지 헷갈린다. 밤 11시 다음이니 "밤 12시"라고만 한다. */
export function dayHourLabel(hour: number, dayWord: string) {
  if (hour === 0) return "밤 12시";
  return dayWord ? `${dayWord} ${hourLabel(hour)}` : hourLabel(hour);
}

/** 외출 도중의 시각을 말할 때: 나가는 날과 날짜가 다르면 "내일"·"다음 날"을 붙인다. */
export function hourIn(plan: { hours: OutHour[] }, at: number, today: string) {
  const item = plan.hours[at];
  const base = plan.hours[0].date;
  return dayHourLabel(item.hour, item.date === base ? "" : base === today ? "내일" : "다음 날");
}

function joinSpoken(layers: Layer[]) {
  return layers.map((layer) => layer.spoken).join(", ");
}

export function headlineFor(kit: Layer[], count: number): string {
  const worn = kit.slice(0, count);
  if (worn.length <= 1) return `${worn[0].spoken} 한 장이면 돼요`;
  if (worn.length === 2) return `${worn[0].spoken}에 ${worn[1].spoken}, 2겹이면 돼요`;
  if (worn.length === 3) return `니트에 ${worn[2].spoken}, 3겹으로 입으세요`;
  return `니트에 ${worn[2].spoken}, 목도리까지 두르세요`;
}

function degrees(value: number) {
  const rounded = Math.round(value);
  return `${Object.is(rounded, -0) ? 0 : rounded}°`;
}

function followUpFor(plan: Pick<OutingPlan, "hours" | "counts" | "kit" | "changes">, today: string): string {
  const { hours, kit, changes } = plan;
  const last = hours.length - 1;
  const at = (i: number) => hourIn(plan, i, today);
  if (!changes.length) {
    const first = hours[0].feels;
    let low = 0;
    let high = 0;
    hours.forEach((item, i) => {
      if (item.feels < hours[low].feels) low = i;
      if (item.feels > hours[high].feels) high = i;
    });
    const until = `${at(last)}까지 그대로 입으면 돼요.`;
    if (first - hours[low].feels >= 2) {
      return low === last ? `${until} 그때는 체감 ${degrees(hours[low].feels)}까지 내려가요.` : `${until} 가장 추울 때는 ${at(low)}, 체감 ${degrees(hours[low].feels)}예요.`;
    }
    if (hours[high].feels - first >= 2) return `${until} ${high === last ? "그때는" : `${at(high)}에는`} 체감 ${degrees(hours[high].feels)}까지 올라요.`;
    return `${until} 체감도 거의 안 변해요.`;
  }
  const [first, second] = changes;
  const feels = degrees(hours[first.at].feels);
  if (first.to > first.from) {
    const added = kit.slice(first.from, first.to);
    const tail = second && second.to < second.from ? ` ${at(second.at)}부터는 벗어도 돼요.` : "";
    const cooler = first.to >= 3 ? "추워져요" : "선선해져요";
    return `${at(first.at)}부터 체감 ${feels}로 ${cooler}. ${withJosa(joinSpoken(added), "을")} 챙겨 나가세요.${tail}`;
  }
  const removed = kit.slice(first.to, first.from).reverse();
  const verb = removed.length === 1 && removed[0].id === "acc" ? "빼도" : "벗어도";
  const again = second && second.to > second.from ? ` ${at(second.at)}부터는 다시 입으세요.` : "";
  return `${at(first.at)}부터 체감 ${feels}로 올라요. ${withJosa(joinSpoken(removed), "은")} ${verb} 돼요.${again}`;
}

/**
 * @param hours hoursFromNow의 결과
 * @param offset 추천과 같은 체감 보정(추위 탐 -3, 더위 탐 +3)
 */
export function buildPlan(hours: OutHour[], leave: number, back: number, offset = 0): OutingPlan | null {
  const today = hours[0]?.date;
  const slice = hours.slice(leave, back + 1);
  if (!today || !slice.length) return null;
  const counts = smoothCounts(slice.map((item) => BAND_COUNT[tempBand(item.feels + offset)]));
  // 옷 이름은 다듬은 겹 수와 맞아야 한다 — 다듬어 없어진 한 시간의 기온대는 세지 않는다.
  const bands = slice.map((item) => tempBand(item.feels + offset)).filter((band, i) => BAND_COUNT[band] === counts[i]);
  const order = bands.map((band) => BAND_ORDER.indexOf(band));
  const coldest = BAND_ORDER[Math.min(...order)];
  const warmest = BAND_ORDER[Math.max(...order)];
  const kit = kitFor(coldest, warmest);
  const changes: LayerChange[] = [];
  counts.forEach((count, i) => {
    if (i > 0 && count !== counts[i - 1]) changes.push({ at: i, from: counts[i - 1], to: count });
  });
  const wet = slice.map((item) => item.rain >= UMBRELLA_PROBABILITY);
  const sunny = slice.map((item) => item.uv !== null && item.uv >= SUN_UV);
  const draft = { hours: slice, counts, kit, changes };
  return {
    ...draft,
    startsNow: leave === 0,
    coldest,
    warmest,
    // 낮이 한여름이면 저녁이 선선해도 반팔 코디를 고르고 겉옷만 따로 챙기게 한다.
    outfitBand: warmest === "hot" && coldest === "mild" ? "warm" : coldest,
    headline: headlineFor(kit, counts[0]),
    followUp: followUpFor(draft, today),
    carry: kit.slice(counts[0]),
    wet,
    sunny,
    rainMax: Math.max(...slice.map((item) => item.rain)),
  };
}

/**
 * 하루 낮(8~20시) 동안 입는 겹 수의 범위. 시간별 값이 모자라면 null.
 * 오늘이면 fromHour에 지금 시각을 넣어 이미 지난 아침 추위를 빼고 센다(저녁 6시 이후에는 18시부터).
 */
export function dayCounts(weather: WeatherData, date: string, offset = 0, fromHour = 0): { min: number; max: number } | null {
  const feels = weather.hourly.apparent_temperature ?? weather.hourly.temperature_2m;
  const counts: number[] = [];
  const start = Math.max(8, Math.min(18, fromHour));
  weather.hourly.time.forEach((time, i) => {
    if (!time.startsWith(`${date}T`)) return;
    const hour = Number(time.slice(11, 13));
    const value = feels[i];
    if (hour < start || hour > 20 || typeof value !== "number" || !Number.isFinite(value)) return;
    counts.push(BAND_COUNT[tempBand(value + offset)]);
  });
  if (counts.length < (21 - start) / 2) return null;
  const smooth = smoothCounts(counts);
  return { min: Math.min(...smooth), max: Math.max(...smooth) };
}

/** 7일 예보 칸에 쓰는 "3겹" · "2~3겹". 목도리까지면 "3겹+". */
export function rangeLabel({ min, max }: { min: number; max: number }) {
  const top = max >= 4 ? "3겹+" : `${max}겹`;
  const low = Math.min(min, 3);
  return low === Math.min(max, 3) ? top : `${low}~${top}`;
}
