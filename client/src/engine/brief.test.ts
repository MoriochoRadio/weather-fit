import { describe, expect, it } from "vitest";
import type { WeatherData } from "../lib/weatherSnapshot";
import { buildBrief, wetStart } from "./brief";
import type { OutHour } from "./plan";

const TODAY = "2026-12-16";

/** 15시부터 19시까지 밖에 있다. */
function out(make: (hour: number) => Partial<OutHour> = () => ({})): OutHour[] {
  return Array.from({ length: 5 }, (_, i) => ({ index: i, date: TODAY, hour: 15 + i, temp: 15, feels: 14, rain: 0, snow: false, uv: 0, ...make(15 + i) }));
}

function weather(current: Partial<WeatherData["current"]> = {}, daily: Partial<WeatherData["daily"]> = {}): WeatherData {
  return {
    current: { temperature_2m: 15, apparent_temperature: 14, relative_humidity_2m: 50, weather_code: 1, wind_speed_10m: 8, time: `${TODAY}T15:30`, ...current },
    daily: { time: [TODAY], weather_code: [1], temperature_2m_max: [18], temperature_2m_min: [9], precipitation_probability_max: [0], precipitation_sum: [0], uv_index_max: [3], ...daily },
    hourly: { time: [], temperature_2m: [], precipitation_probability: [] },
  };
}

describe("wetStart — 외출하는 동안의 비", () => {
  it("나갈 때 오면 0, 나중에 오면 그 자리, 없으면 null", () => {
    expect(wetStart(out(() => ({ rain: 80 })))).toEqual({ at: 0, snow: false });
    expect(wetStart(out((h) => ({ rain: h >= 18 ? 60 : 10, snow: h >= 18 })))).toEqual({ at: 3, snow: true });
    expect(wetStart(out(() => ({ rain: 39 })))).toBeNull();
  });
});

describe("buildBrief — 알아둘 것", () => {
  it("많은 비는 언제·얼마나·무엇을 한 줄에 담고 맨 위에 온다", () => {
    const notes = buildBrief(weather({}, { precipitation_probability_max: [100], precipitation_sum: [11.9] }), out(() => ({ rain: 100 })), true);
    expect(notes[0]).toEqual({ id: "rain", level: "critical", text: "지금 비 올 확률이 100%예요. 하루 예상량이 11.9mm로 많아요. 우산과 방수 신발을 챙기세요." });
    expect(notes.filter((note) => note.id === "rain")).toHaveLength(1);
  });

  it("나중에 시작하는 비는 시작 시각을 말한다", () => {
    const notes = buildBrief(weather({}, { precipitation_probability_max: [60], precipitation_sum: [2] }), out((h) => ({ rain: h >= 19 ? 60 : 0 })), true);
    expect(notes).toEqual([{ id: "rain", level: "attention", text: "저녁 7시부터 비 올 확률이 높아요. 우산을 챙기세요." }]);
  });

  it("눈이면 눈이라고 한다", () => {
    const notes = buildBrief(weather(), out((h) => ({ rain: h >= 17 ? 70 : 0, snow: h >= 17 })), true);
    expect(notes[0]).toEqual({ id: "snow", level: "attention", text: "오후 5시부터 눈 올 확률이 높아요. 우산과 미끄럽지 않은 신발을 준비하세요." });
  });

  it("밖에 있는 동안 오지 않는 비는 경고하지 않는다", () => {
    const notes = buildBrief(weather({}, { precipitation_probability_max: [90], precipitation_sum: [20] }), out(), true);
    expect(notes).toEqual([{ id: "calm", level: "info", text: "밖에 있는 동안 비 소식은 없어요." }]);
  });

  it("예전 스냅샷처럼 강수량이 없어도 알린다", () => {
    const notes = buildBrief(weather({}, { precipitation_probability_max: [80], precipitation_sum: undefined }), out(() => ({ rain: 80 })), true);
    expect(notes[0]).toEqual({ id: "rain", level: "attention", text: "지금 비 올 확률이 80%예요. 우산을 챙기세요." });
  });

  it("급한 것부터, 두 줄을 넘지 않는다", () => {
    const notes = buildBrief(weather({ weather_code: 95, wind_speed_10m: 34 }, { precipitation_probability_max: [90], precipitation_sum: [28] }), out(() => ({ rain: 80, uv: 9 })), true);
    expect(notes.map((note) => note.id)).toEqual(["thunder", "rain"]);
  });

  it("폭염·자외선·바람은 주의로 알린다", () => {
    expect(buildBrief(weather({ temperature_2m: 32, apparent_temperature: 34.1 }), out(() => ({ feels: 34, uv: 9.2 })), true).map((note) => note.id)).toEqual(["heat", "uv"]);
    expect(buildBrief(weather({ wind_speed_10m: 31 }), out(), true)[0].id).toBe("wind");
  });

  it("나중에 나가면 지금의 바람·천둥은 말하지 않는다", () => {
    const notes = buildBrief(weather({ weather_code: 95, wind_speed_10m: 34 }), out(() => ({ rain: 80 })), false);
    expect(notes.map((note) => note.id)).toEqual(["rain"]);
    expect(notes[0].text).toBe("나갈 때 비 올 확률이 80%예요. 우산을 챙기세요.");
  });

  it("시간별 값이 없으면 아무 말도 하지 않는다", () => {
    expect(buildBrief(weather(), [], true)).toEqual([]);
  });
});
