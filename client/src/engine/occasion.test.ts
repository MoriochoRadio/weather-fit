import { describe, expect, it } from "vitest";
import { occasionTip, withItem } from "./occasion";
import { BAND_ORDER } from "./recommend";

describe("occasionTip — 일정과 기온대를 함께 본다", () => {
  it("상관없음이면 더할 것이 없다", () => {
    for (const band of BAND_ORDER) expect(occasionTip("any", band)).toBeNull();
  });

  it("추운 날 저녁 일정에 냉방이나 얇은 옷을 권하지 않는다", () => {
    for (const band of ["freezing", "cold"] as const) {
      const tip = occasionTip("evening", band)!;
      expect(`${tip.item} ${tip.tip}`).not.toMatch(/냉방|얇은/);
    }
    expect(occasionTip("evening", "hot")!.item).toBe("얇은 셔츠");
  });
});

describe("withItem — 원래 소품을 지우지 않는다", () => {
  it("뒤에 붙인다", () => {
    expect(withItem("블랙 가죽 장갑 · 실버 시계", "구김 적은 토트백")).toBe("블랙 가죽 장갑 · 실버 시계 · 구김 적은 토트백");
    expect(withItem(undefined, "접이식 우산")).toBe("접이식 우산");
  });

  it("같은 종류가 있으면 겹쳐 적지 않는다", () => {
    expect(withItem("네이비 울 머플러", "머플러")).toBe("네이비 울 머플러");
    expect(withItem("블랙 레더 브리프케이스", "구김 적은 토트백")).toBe("블랙 레더 브리프케이스");
  });
});
