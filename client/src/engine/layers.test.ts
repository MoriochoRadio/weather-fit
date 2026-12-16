import { describe, expect, it } from "vitest";
import { OUTFITS } from "../data/outfits";
import type { WeatherData } from "../lib/weatherSnapshot";
import type { TempBand } from "../types";
import { BAND_FLOOR, BAND_LAYER, hourLabel, nextBandShift, todayHours, yesterdayDelta, type HourPoint } from "./layers";
import { BAND_ORDER, tempBand } from "./recommend";

function outerShare(band: TempBand) {
  const inBand = OUTFITS.filter((outfit) => outfit.bands.includes(band));
  return inBand.filter((outfit) => Boolean(outfit.items.outer)).length / inBand.length;
}

describe("기온대 띠 — 추천 엔진과 같은 경계", () => {
  it("각 띠의 하한은 tempBand가 그 기온대로 바뀌는 값이다", () => {
    for (const band of BAND_ORDER) {
      const floor = BAND_FLOOR[band];
      if (floor === -Infinity) continue;
      expect(tempBand(floor)).toBe(band);
      expect(tempBand(floor - 0.1)).not.toBe(band);
    }
  });
});

describe("BAND_LAYER — 띠 이름이 코디 데이터와 맞는다", () => {
  it("한파·추움은 아우터가 거의 늘 있다", () => {
    expect(outerShare("freezing")).toBeGreaterThanOrEqual(0.85);
    expect(outerShare("cold")).toBeGreaterThanOrEqual(0.85);
  });

  it("쌀쌀은 대부분 겉옷, 선선은 반반(선택), 따뜻·더움은 드물다", () => {
    expect(outerShare("chilly")).toBeGreaterThanOrEqual(0.6);
    expect(outerShare("mild")).toBeGreaterThan(0.3);
    expect(outerShare("mild")).toBeLessThan(0.7);
    expect(outerShare("warm")).toBeLessThan(0.2);
    expect(outerShare("hot")).toBeLessThan(0.2);
    expect(BAND_LAYER.mild).toContain("선택");
  });
});

function point(hour: number, feels: number, temp = feels + 1, rain = 0): HourPoint {
  return { hour, feels, temp, rain };
}

describe("nextBandShift — 오늘 안에서 기온대가 바뀌는 첫 시각", () => {
  const day = [point(14, 5), point(15, 4), point(16, 3), point(17, 1), point(18, -0.5), point(19, -2)];

  it("지금 이후 처음 다른 기온대로 넘어가는 시각과 방향", () => {
    expect(nextBandShift(day, 14)).toEqual({ hour: 18, feels: -0.5, band: "freezing", direction: "colder" });
  });

  it("체감 보정을 추천과 같이 반영한다 — 추위 탐(-3)이면 더 이르게, 더위 탐(+3)이면 바뀌지 않는다", () => {
    expect(nextBandShift(day, 14, -3)).toEqual({ hour: 17, feels: 1, band: "freezing", direction: "colder" });
    expect(nextBandShift(day, 14, 3)).toBeNull();
  });

  it("따뜻해지는 쪽도 찾는다", () => {
    const morning = [point(7, 7), point(10, 8.5), point(13, 10)];
    expect(nextBandShift(morning, 7)?.direction).toBe("warmer");
    expect(nextBandShift(morning, 7)?.hour).toBe(13);
  });

  it("바뀌지 않거나 지금 이후 값이 없으면 null", () => {
    expect(nextBandShift([point(9, 12), point(12, 14)], 9)).toBeNull();
    expect(nextBandShift(day, 23)).toBeNull();
  });
});

function weather(overrides: Partial<WeatherData["hourly"]> = {}): WeatherData {
  const yesterday = Array.from({ length: 24 }, (_, h) => `2026-12-15T${String(h).padStart(2, "0")}:00`);
  const today = Array.from({ length: 24 }, (_, h) => `2026-12-16T${String(h).padStart(2, "0")}:00`);
  return {
    current: { temperature_2m: 5, apparent_temperature: 3, relative_humidity_2m: 90, weather_code: 3, wind_speed_10m: 4, time: "2026-12-16T15:30" },
    daily: { time: ["2026-12-16"], weather_code: [3], temperature_2m_max: [6], temperature_2m_min: [1], precipitation_probability_max: [10], uv_index_max: [1] },
    hourly: {
      time: [...yesterday, ...today],
      temperature_2m: [...yesterday.map(() => 8), ...today.map(() => 5)],
      apparent_temperature: [...yesterday.map(() => 6), ...today.map(() => 3)],
      precipitation_probability: [...yesterday.map(() => 0), ...today.map((_, h) => (h >= 18 ? 70 : 10))],
      ...overrides,
    },
  };
}

describe("todayHours", () => {
  it("오늘 0~23시만, 시간별 체감이 없으면 기온으로", () => {
    const points = todayHours(weather());
    expect(points).toHaveLength(24);
    expect(points[0]).toEqual({ hour: 0, temp: 5, feels: 3, rain: 10 });
    const legacy = todayHours(weather({ apparent_temperature: undefined }));
    expect(legacy[0].feels).toBe(5);
  });
});

describe("yesterdayDelta — 어제 같은 시각과 체감 비교", () => {
  it("오늘 - 어제", () => {
    expect(yesterdayDelta(weather())).toBe(-3);
  });

  it("시간별 체감이 없으면 기온끼리", () => {
    expect(yesterdayDelta(weather({ apparent_temperature: undefined }))).toBe(-3);
  });

  it("어제 값이 없는 예전 스냅샷이면 null", () => {
    const data = weather();
    const todayOnly = { ...data, hourly: { time: data.hourly.time.slice(24), temperature_2m: data.hourly.temperature_2m.slice(24), precipitation_probability: data.hourly.precipitation_probability.slice(24) } };
    expect(yesterdayDelta(todayOnly)).toBeNull();
  });
});

describe("hourLabel", () => {
  it.each([[0, "자정"], [5, "새벽 5시"], [9, "오전 9시"], [12, "낮 12시"], [15, "오후 3시"], [19, "저녁 7시"], [22, "밤 10시"]])("%i → %s", (hour, label) => {
    expect(hourLabel(hour)).toBe(label);
  });
});
