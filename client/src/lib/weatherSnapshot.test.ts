import { describe, expect, it } from "vitest";
import { type WeatherData, rebaseToClock, trimDailyToToday, weatherFromUnknown } from "./weatherSnapshot";

function sample() {
  return {
    current: { temperature_2m: 22, apparent_temperature: 23.5, relative_humidity_2m: 58, weather_code: 0, wind_speed_10m: 9, time: "2026-09-30T14:00" },
    daily: {
      time: ["2026-09-30", "2026-10-01"],
      weather_code: [51, 1],
      temperature_2m_max: [24, 20],
      temperature_2m_min: [17, 12],
      precipitation_probability_max: [84, 2],
      precipitation_sum: [1.7, 0],
      uv_index_max: [5.1, 5.5],
    },
    hourly: { time: ["2026-09-30T00:00"], temperature_2m: [18], precipitation_probability: [10] },
  };
}

describe("weatherFromUnknown — 저장 스냅샷 최소 형태 검증", () => {
  it("Open-Meteo 응답 모양이면 그대로 쓴다", () => {
    const data = sample();
    expect(weatherFromUnknown(data)).toEqual(data);
  });

  it("강수량 필드가 없는 구버전 스냅샷도 쓴다", () => {
    const { precipitation_sum: _omit, ...daily } = sample().daily;
    const result = weatherFromUnknown({ ...sample(), daily });
    expect(result).not.toBeNull();
    expect(result?.daily.precipitation_sum).toBeUndefined();
  });

  it("선택 필드만 모양이 틀리면 그 필드만 버린다", () => {
    const data = sample();
    const result = weatherFromUnknown({ ...data, daily: { ...data.daily, precipitation_sum: "1.7" } });
    expect(result?.daily.precipitation_sum).toBeUndefined();
    expect(result?.daily.time).toEqual(data.daily.time);
  });

  it("다른 모양·손상된 값은 무시한다 (첫 렌더 TypeError 재현 케이스)", () => {
    // 예전 앱이 남긴 요약형 스냅샷 — current가 없어 weather.current.* 접근이 터진다.
    expect(weatherFromUnknown({ city: "서울", tempNow: 22, feelsLike: 23, precipProb: 84 })).toBeNull();
    expect(weatherFromUnknown(null)).toBeNull();
    expect(weatherFromUnknown("snapshot")).toBeNull();
    expect(weatherFromUnknown([])).toBeNull();

    const data = sample();
    const { uv_index_max: _uv, ...dailyWithoutUv } = data.daily;
    expect(weatherFromUnknown({ ...data, daily: dailyWithoutUv })).toBeNull();
    expect(weatherFromUnknown({ ...data, daily: { ...data.daily, time: [] } })).toBeNull();
    expect(weatherFromUnknown({ ...data, current: { ...data.current, apparent_temperature: "23" } })).toBeNull();
    expect(weatherFromUnknown({ ...data, current: { ...data.current, time: undefined } })).toBeNull();
    expect(weatherFromUnknown({ ...data, hourly: null })).toBeNull();
  });
});

describe("rebaseToClock — 받아 둔 예보를 지금 시각으로 읽기", () => {
  const data = (): WeatherData => ({
    current: { temperature_2m: 1, apparent_temperature: -3, relative_humidity_2m: 60, weather_code: 0, wind_speed_10m: 5, time: "2026-12-23T08:15" },
    daily: { time: ["2026-12-23", "2026-12-24"], weather_code: [0, 3], temperature_2m_max: [8, 5], temperature_2m_min: [1, -2], precipitation_probability_max: [0, 10], uv_index_max: [2, 2] },
    hourly: { time: ["2026-12-23T08:00", "2026-12-23T18:00", "2026-12-24T07:00"], temperature_2m: [1, 6, -1], apparent_temperature: [-3, 4, -5], precipitation_probability: [0, 0, 0], weather_code: [0, 3, 71] },
  });

  it("45분이 안 지났으면 그대로 둔다", () => {
    const fresh = data();
    expect(rebaseToClock(fresh, "2026-12-23T08:50")).toBe(fresh);
  });

  it("오래됐으면 그 시각의 예보를 지금으로 삼는다", () => {
    expect(rebaseToClock(data(), "2026-12-23T18:20")?.current).toMatchObject({ time: "2026-12-23T18:20", temperature_2m: 6, apparent_temperature: 4, weather_code: 3 });
  });

  it("날짜가 바뀌었으면 일별 배열도 오늘부터", () => {
    const next = rebaseToClock(data(), "2026-12-24T07:30");
    expect(next?.daily.time).toEqual(["2026-12-24"]);
    expect(next?.daily.temperature_2m_max).toEqual([5]);
  });

  it("예보가 끝난 뒤면 쓰지 않는다", () => {
    expect(rebaseToClock(data(), "2027-01-10T09:00")).toBeNull();
  });
});

describe("시간별 날씨 코드·자외선(선택 필드)", () => {
  it("없어도 되고, 모양이 틀리면 그 필드만 버린다", () => {
    const data = sample();
    expect(weatherFromUnknown(data)?.hourly.uv_index).toBeUndefined();
    const result = weatherFromUnknown({ ...data, hourly: { ...data.hourly, weather_code: "71", uv_index: [1] } });
    expect(result?.hourly.weather_code).toBeUndefined();
    expect(result?.hourly.uv_index).toEqual([1]);
  });
});

describe("시간별 체감 기온(선택 필드)", () => {
  it("배열이면 그대로, 모양이 틀리면 그 필드만 버린다", () => {
    const data = sample();
    const withFeels = { ...data, hourly: { ...data.hourly, apparent_temperature: [16.5] } };
    expect(weatherFromUnknown(withFeels)?.hourly.apparent_temperature).toEqual([16.5]);
    const broken = weatherFromUnknown({ ...data, hourly: { ...data.hourly, apparent_temperature: 16.5 } });
    expect(broken).not.toBeNull();
    expect(broken?.hourly.apparent_temperature).toBeUndefined();
  });
});

describe("trimDailyToToday — past_days=1로 받은 일별 배열을 오늘부터", () => {
  it("어제 칸을 잘라 daily[0]이 오늘이 되고, 시간별은 어제 몫을 남긴다", () => {
    const base = sample();
    const withYesterday = {
      ...base,
      daily: {
        time: ["2026-09-29", ...base.daily.time],
        weather_code: [3, ...base.daily.weather_code],
        temperature_2m_max: [21, ...base.daily.temperature_2m_max],
        temperature_2m_min: [15, ...base.daily.temperature_2m_min],
        precipitation_probability_max: [0, ...base.daily.precipitation_probability_max],
        precipitation_sum: [0, ...base.daily.precipitation_sum],
        uv_index_max: [4, ...base.daily.uv_index_max],
      },
      hourly: { time: ["2026-09-29T14:00", "2026-09-30T14:00"], temperature_2m: [20, 22], precipitation_probability: [0, 10] },
    };
    const trimmed = trimDailyToToday(withYesterday);
    expect(trimmed.daily).toEqual(base.daily);
    expect(trimmed.hourly.time).toHaveLength(2);
  });

  it("이미 오늘부터 시작하면(예전 스냅샷) 그대로 둔다", () => {
    const data = sample();
    expect(trimDailyToToday(data)).toBe(data);
  });
});
