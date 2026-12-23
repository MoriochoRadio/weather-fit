import { describe, expect, it } from "vitest";
import type { WeatherData } from "../lib/weatherSnapshot";
import { BAND_COUNT, type OutHour, backOptions, buildPlan, dayCounts, hourKey, hoursFromNow, kitFor, leaveOptions, nextDate, rangeLabel, resolveOuting, runsOf, smoothCounts } from "./plan";
import { BAND_ORDER } from "./recommend";

const TODAY = "2026-12-23";
const TOMORROW = "2026-12-24";

/** 오늘 start시부터 시작하는 시간별 값. at은 시작에서 몇 시간 뒤인지. */
function hoursOf(start: number, count: number, make: (at: number) => Partial<OutHour>): OutHour[] {
  return Array.from({ length: count }, (_, at) => {
    const clock = start + at;
    return { index: clock, date: clock < 24 ? TODAY : TOMORROW, hour: clock % 24, temp: 10, feels: 10, rain: 0, snow: false, uv: 0, ...make(at) };
  });
}
const feels = (start: number, values: number[]) => hoursOf(start, values.length, (at) => ({ feels: values[at] }));
const whole = (hours: OutHour[], offset = 0) => buildPlan(hours, 0, hours.length - 1, offset)!;

function weather(): WeatherData {
  const time = [TODAY, TOMORROW].flatMap((date) => Array.from({ length: 24 }, (_, h) => `${date}T${String(h).padStart(2, "0")}:00`));
  return {
    current: { temperature_2m: 8.5, apparent_temperature: 6.2, relative_humidity_2m: 64, weather_code: 71, wind_speed_10m: 4, time: `${TODAY}T15:15` },
    daily: { time: [TODAY, TOMORROW], weather_code: [3, 3], temperature_2m_max: [8, 5], temperature_2m_min: [1, -2], precipitation_probability_max: [20, 10], uv_index_max: [2, 2] },
    hourly: { time, temperature_2m: time.map(() => 4), apparent_temperature: time.map((_, i) => (i < 24 ? 3 : -2)), precipitation_probability: time.map(() => 10) },
  };
}

describe("hoursFromNow", () => {
  it("지금 시간대부터 시작하고, 지금 칸은 관측값을 쓴다", () => {
    const hours = hoursFromNow(weather());
    expect(hours[0]).toMatchObject({ date: TODAY, hour: 15, temp: 8.5, feels: 6.2, snow: true, uv: null });
    expect(hours[1]).toMatchObject({ hour: 16, temp: 4, feels: 3, snow: false });
    expect(hours).toHaveLength(9 + 24);
  });

  it("시간별 체감이 없는 예전 스냅샷이면 기온으로 센다", () => {
    const data = weather();
    data.hourly.apparent_temperature = undefined;
    expect(hoursFromNow(data)[1].feels).toBe(4);
  });
});

describe("외출 시각 고르기", () => {
  const hours = hoursOf(15, 33, () => ({}));

  it("나가는 시각은 지금부터 내일 밤 10시까지", () => {
    const options = leaveOptions(hours);
    expect(options[0].hour).toBe(15);
    expect(hourKey(options.at(-1)!)).toBe(`${TOMORROW}T22:00`);
  });

  it("들어오는 시각은 나간 다음 시각부터 최대 16시간", () => {
    const options = backOptions(hours, 0);
    expect(options).toHaveLength(16);
    expect(options[0].hour).toBe(16);
  });

  it("평소 들어오는 시각을 쓰고, 이미 지났으면 세 시간 뒤", () => {
    expect(resolveOuting(hours, null, 19)).toEqual({ leave: 0, back: 4 });
    expect(resolveOuting(hoursOf(21, 20, () => ({})), null, 19)).toEqual({ leave: 0, back: 3 });
  });

  it("골라 둔 시각이 지나갔으면 지금으로 돌아온다", () => {
    expect(resolveOuting(hours, `${TODAY}T09:00`, 19)?.leave).toBe(0);
    expect(resolveOuting(hours, `${TOMORROW}T08:00`, 19)).toEqual({ leave: 17, back: 28 });
  });

  it("값이 모자라면 계획을 세우지 않는다", () => {
    expect(resolveOuting([], null, 19)).toBeNull();
    expect(resolveOuting(hoursOf(15, 1, () => ({})), null, 19)).toBeNull();
  });

  it("달과 해가 바뀌는 다음 날", () => {
    expect(nextDate("2026-12-31")).toBe("2027-01-01");
    expect(nextDate("2028-02-28")).toBe("2028-02-29");
  });
});

describe("겹 수와 옷", () => {
  it("추울수록 겹이 줄지 않는다", () => {
    const counts = BAND_ORDER.map((band) => BAND_COUNT[band]);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
  });

  it("챙길 옷의 가짓수는 가장 추운 때의 겹 수와 같다", () => {
    for (const coldest of BAND_ORDER) for (const warmest of BAND_ORDER.slice(BAND_ORDER.indexOf(coldest))) {
      expect(kitFor(coldest, warmest), `${coldest}/${warmest}`).toHaveLength(BAND_COUNT[coldest]);
    }
  });

  it("한 시간만 달라졌다 돌아오면 바꿔 입지 않는다", () => {
    expect(smoothCounts([3, 2, 3, 3])).toEqual([3, 3, 3, 3]);
    expect(smoothCounts([3, 2, 2, 3])).toEqual([3, 2, 2, 3]);
    expect(smoothCounts([3, 3, 2])).toEqual([3, 3, 2]);
  });

  it("이어지는 구간", () => {
    expect(runsOf([true, true, false, true])).toEqual([{ from: 0, to: 1 }, { from: 3, to: 3 }]);
    expect(runsOf([false])).toEqual([]);
  });
});

describe("buildPlan — 답 한 줄과 이따 바뀌는 것", () => {
  it("내내 추우면 그대로 입으라고 하고 가장 추운 때를 말한다", () => {
    const plan = whole(feels(15, [6.2, 5, 4, 3, 2]));
    expect(plan.headline).toBe("니트에 코트나 패딩, 3겹으로 입으세요");
    expect(plan.followUp).toBe("저녁 7시까지 그대로 입으면 돼요. 그때는 체감 2°까지 내려가요.");
    expect(plan.changes).toEqual([]);
    expect(plan.carry).toEqual([]);
  });

  it("가장 추운 때가 중간이면 그 시각을, 낮에 오르면 그 시각을 말한다", () => {
    expect(whole(feels(15, [7, 4, 6, 7])).followUp).toBe("저녁 6시까지 그대로 입으면 돼요. 가장 추울 때는 오후 4시, 체감 4°예요.");
    expect(whole(feels(11, [3, 5, 6, 4])).followUp).toBe("오후 2시까지 그대로 입으면 돼요. 오후 1시에는 체감 6°까지 올라요.");
    expect(whole(feels(11, [3, 3.5, 4])).followUp).toBe("오후 1시까지 그대로 입으면 돼요. 체감도 거의 안 변해요.");
  });

  it("이따 추워지면 언제부터 무엇을 챙길지 말한다", () => {
    const plan = whole(feels(15, [14, 13, 12, 10, 8, 7]));
    expect(plan.counts).toEqual([2, 2, 2, 2, 3, 3]);
    expect(plan.headline).toBe("얇은 이너에 니트, 2겹이면 돼요");
    expect(plan.followUp).toBe("저녁 7시부터 체감 8°로 추워져요. 코트나 패딩을 챙겨 나가세요.");
    expect(plan.carry.map((layer) => layer.name)).toEqual(["코트·패딩"]);
  });

  it("낮에 풀렸다가 다시 추워지면 벗는 때와 다시 입는 때를 함께 말한다", () => {
    const plan = whole(feels(8, [7, 8, 9, 11, 14, 15, 15, 14, 13, 11, 8, 7]));
    expect(plan.followUp).toBe("오전 10시부터 체감 9°로 올라요. 코트나 패딩은 벗어도 돼요. 저녁 6시부터는 다시 입으세요.");
  });

  it("여름 저녁은 선선해진다고 말한다", () => {
    const plan = whole(feels(15, [31, 30, 28, 26, 22, 21]));
    expect(plan.headline).toBe("반팔 한 장이면 돼요");
    expect(plan.followUp).toBe("저녁 7시부터 체감 22°로 선선해져요. 얇은 겉옷을 챙겨 나가세요.");
    expect(plan.outfitBand).toBe("warm");
  });

  it("영하로 내려가면 목도리와 장갑까지", () => {
    const plan = whole(feels(16, [3, 2, 0, -1, -3]));
    expect(plan.followUp).toBe("저녁 7시부터 체감 -1°로 추워져요. 목도리와 장갑을 챙겨 나가세요.");
    expect(whole(feels(16, [-5, -6])).headline).toBe("니트에 두꺼운 패딩, 목도리까지 두르세요");
  });

  it("체감 보정을 반영한다 — 추위를 타면 같은 날씨에도 한 겹 더", () => {
    const hours = feels(15, [10, 10, 10]);
    expect(whole(hours).counts[0]).toBe(2);
    expect(whole(hours, -3).counts[0]).toBe(3);
    expect(whole(hours, 3).counts[0]).toBe(2);
  });

  it("밖에 없는 시간의 추위는 세지 않는다", () => {
    const hours = feels(15, [14, 13, 12, 2, -4]);
    expect(buildPlan(hours, 0, 2)!.kit.map((layer) => layer.name)).toEqual(["긴팔", "재킷·가디건"]);
  });

  it("다듬어 없앤 한 시간 때문에 더 두꺼운 옷 이름이 나오지 않는다", () => {
    const plan = whole(feels(15, [10, 8.9, 10, 11]));
    expect(plan.counts).toEqual([2, 2, 2, 2]);
    expect(plan.headline).toBe("긴팔에 재킷이나 가디건, 2겹이면 돼요");
  });

  it("자정을 넘기면 내일이라고 붙인다", () => {
    expect(whole(feels(22, [5, 4, 3, 2])).followUp).toBe("내일 새벽 1시까지 그대로 입으면 돼요. 그때는 체감 2°까지 내려가요.");
  });

  it("자정은 밤 12시라고 한다", () => {
    expect(whole(feels(21, [12, 11, 10, 7])).followUp).toBe("밤 12시부터 체감 7°로 추워져요. 코트나 패딩을 챙겨 나가세요.");
  });

  it("우산과 햇볕은 40%·지수 6부터", () => {
    const plan = whole(hoursOf(11, 4, (at) => ({ rain: [0, 39, 40, 80][at], uv: [5.9, 6, 7, null][at] })));
    expect(plan.wet).toEqual([false, false, true, true]);
    expect(plan.sunny).toEqual([false, true, true, false]);
    expect(plan.rainMax).toBe(80);
  });
});

describe("dayCounts — 7일 예보의 겹 수", () => {
  it("낮 8시~20시만 센다", () => {
    const data = weather();
    data.hourly.apparent_temperature = data.hourly.time.map((time) => (Number(time.slice(11, 13)) < 7 ? -10 : Number(time.slice(11, 13)) < 14 ? 5 : 12));
    expect(dayCounts(data, TODAY)).toEqual({ min: 2, max: 3 });
    expect(dayCounts(data, "2026-12-30")).toBeNull();
    // 오늘은 지난 아침을 뺀다. 저녁에 열어도 18~20시는 남는다.
    expect(dayCounts(data, TODAY, 0, 15)).toEqual({ min: 2, max: 2 });
    expect(dayCounts(data, TODAY, 0, 22)).toEqual({ min: 2, max: 2 });
  });

  it("범위 표기", () => {
    expect(rangeLabel({ min: 3, max: 3 })).toBe("3겹");
    expect(rangeLabel({ min: 2, max: 3 })).toBe("2~3겹");
    expect(rangeLabel({ min: 4, max: 4 })).toBe("3겹+");
    expect(rangeLabel({ min: 3, max: 4 })).toBe("3겹+");
    expect(rangeLabel({ min: 2, max: 4 })).toBe("2~3겹+");
  });
});
