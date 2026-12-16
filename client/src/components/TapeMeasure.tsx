import { BAND_LABELS, BAND_ORDER } from "@/engine/recommend";
import type { TempBand } from "@/types";

/**
 * 체감 기온을 재단용 줄자 위에 올려 6단계 기온대 중 어디인지 보여준다.
 * 추천 엔진(tempBand)의 경계값과 같은 눈금을 써야 "왜 이 코디인지"가 그림과 어긋나지 않는다.
 */
const SCALE_MIN = -15;
const SCALE_MAX = 40;
const BAND_EDGES: { band: TempBand; from: number; to: number }[] = [
  { band: "freezing", from: SCALE_MIN, to: 0 },
  { band: "cold", from: 0, to: 9 },
  { band: "chilly", from: 9, to: 17 },
  { band: "mild", from: 17, to: 23 },
  { band: "warm", from: 23, to: 28 },
  { band: "hot", from: 28, to: SCALE_MAX },
];

const clamp = (value: number) => Math.min(SCALE_MAX, Math.max(SCALE_MIN, value));
const pct = (value: number) => ((clamp(value) - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100;

interface Props {
  /** 실제 체감 기온 */
  feels: number;
  /** 추천에 쓰인 기준 온도(추위·더위 보정 포함) */
  reference: number;
  /** 오늘 최저·최고 기온 */
  min: number;
  max: number;
  band: TempBand;
}

export default function TapeMeasure({ feels, reference, min, max, band }: Props) {
  const ticks = Array.from({ length: SCALE_MAX - SCALE_MIN + 1 }, (_, i) => SCALE_MIN + i);
  const adjusted = Math.round(reference) !== Math.round(feels);
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return (
    <figure className="tape" aria-label={`체감 ${Math.round(feels)}도, ${BAND_LABELS[band]} 기온대. 오늘 최저 ${Math.round(lo)}도, 최고 ${Math.round(hi)}도.`}>
      <div className="tape-body" aria-hidden="true">
        <span className="tape-range" style={{ left: `${pct(lo)}%`, width: `${Math.max(0.8, pct(hi) - pct(lo))}%` }} />
        <svg className="tape-ticks" viewBox={`0 0 ${SCALE_MAX - SCALE_MIN} 10`} preserveAspectRatio="none">
          {ticks.map((t) => {
            const x = t - SCALE_MIN;
            const edge = BAND_EDGES.some((b) => b.from === t && t !== SCALE_MIN);
            const h = edge ? 10 : t % 5 === 0 ? 5.2 : 2.6;
            return <line key={t} x1={x} x2={x} y1={0} y2={h} className={edge ? "is-edge" : undefined} />;
          })}
        </svg>
        <div className="tape-numerals">
          {ticks.filter((t) => t % 10 === 0).map((t) => (
            <span key={t} className={t === SCALE_MAX ? "is-last" : undefined} style={{ left: `${pct(t)}%` }}>{t}</span>
          ))}
        </div>
        {adjusted && <span className="tape-needle is-reference" style={{ left: `${pct(reference)}%` }} />}
        <span className="tape-needle" style={{ left: `${pct(feels)}%` }} />
      </div>
      <ol className="tape-bands" aria-hidden="true">
        {BAND_ORDER.map((id) => {
          const edge = BAND_EDGES.find((b) => b.band === id)!;
          return (
            <li key={id} className={id === band ? "is-current" : undefined} style={{ left: `${pct(edge.from)}%`, width: `${pct(edge.to) - pct(edge.from)}%` }}>
              {BAND_LABELS[id]}
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
