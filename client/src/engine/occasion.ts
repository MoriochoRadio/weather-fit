import type { TempBand } from "../types";

export type OccasionId = "any" | "work" | "weekend" | "evening";

/**
 * 일정에 맞춰 더할 것. 기온대를 함께 본다 —
 * 예전에는 영하의 저녁 일정에도 "실내 냉방을 위해 얇은 숄"을 권했고, 출근이면 장갑을 지우고 토트백을 적었다.
 * 소품은 원래 있던 것을 지우지 않고 뒤에 붙인다.
 */
export function occasionTip(occasion: OccasionId, band: TempBand): { item: string; tip: string } | null {
  const cold = band === "freezing" || band === "cold";
  const hot = band === "warm" || band === "hot";
  if (occasion === "work") return { item: "구김 적은 토트백", tip: "출근길에는 형태가 흐트러지지 않는 가방이 잘 어울려요." };
  if (occasion === "weekend") return { item: "가벼운 크로스백", tip: "오래 걸을 날이니 손이 비는 가방과 편한 신발이 좋아요." };
  if (occasion === "evening") {
    if (cold) return { item: "머플러", tip: "실내에 오래 있으면 겉옷을 벗게 되니 안에 입은 옷까지 신경 쓰세요." };
    if (hot) return { item: "얇은 셔츠", tip: "해가 진 뒤나 냉방이 센 실내에서 걸칠 얇은 셔츠를 챙기세요." };
    return { item: "얇은 스카프", tip: "해가 지면 금방 쌀쌀해지니 목에 두를 것을 하나 챙기세요." };
  }
  return null;
}
/** 이미 같은 종류의 소품이 있으면 덧붙이지 않는다. */
export function withItem(base: string | undefined, item: string) {
  if (!base) return item;
  const kind = item.split(" ").at(-1)!;
  if (base.includes(kind) || (kind.endsWith("백") && /백|가방|브리프/.test(base)) || (kind === "머플러" && /머플러|목도리|스카프/.test(base)) || (kind === "스카프" && /머플러|스카프/.test(base))) return base;
  return `${base} · ${item}`;
}
