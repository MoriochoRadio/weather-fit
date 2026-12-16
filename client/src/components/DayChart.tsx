import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { BAND_LABELS, BAND_ORDER } from "@/engine/recommend";
import { BAND_FLOOR, BAND_LAYER, type HourPoint } from "@/engine/layers";
import type { TempBand } from "@/types";

/**
 * 오늘 하루 체감 흐름을 옷 단계(기온대) 띠 위에 그린다.
 * - 띠의 경계는 추천 엔진과 같은 값(0·9·17·23·28°)이고, 체감 보정(추위·더위 탐)만큼 옮겨 그린다.
 * - 기온과 체감은 같은 단위라 한 축에 함께, 강수 확률은 아래 별도 패널(이중 축을 만들지 않는다).
 * - 지난 시간은 흐리게, 지금은 세로선과 점으로.
 */

type Props = {
  points: HourPoint[];
  nowHour: number;
  /** 추천에 쓰는 체감 보정(추위 탐 -3, 더위 탐 +3) */
  offset: number;
  /** 시간별 체감이 있는지 — 없으면 기온 선 하나만 그린다 */
  hasFeels: boolean;
  /** 지금 시각(시 + 분/60)과 지금 체감 — 화면 위쪽 "체감 N°"와 같은 값을 쓴다 */
  nowAt: number;
  nowValue: number;
};

const RAIN_H = 44;
const PAD_L = 34;
const PAD_R = 8;
const PAD_T = 22;
const PAD_B = 8;

const ZONE_CLASS: Record<TempBand, string> = {
  freezing: "zone-freezing",
  cold: "zone-cold",
  chilly: "zone-chilly",
  mild: "zone-mild",
  warm: "zone-warm",
  hot: "zone-hot",
};

function hourText(hour: number) {
  return `${hour}시`;
}

function round(value: number) {
  const r = Math.round(value);
  return Object.is(r, -0) ? 0 : r;
}

export default function DayChart({ points, nowHour, offset, hasFeels, nowAt, nowValue }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const update = () => setWidth(Math.max(280, Math.round(node.getBoundingClientRect().width)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const MAIN_H = width >= 560 ? 232 : 196;
  const geo = useMemo(() => {
    const values = points.flatMap((p) => (hasFeels ? [p.feels, p.temp] : [p.temp]));
    let lo = Math.floor(Math.min(...values)) - 2;
    let hi = Math.ceil(Math.max(...values)) + 2;
    if (hi - lo < 10) {
      const grow = (10 - (hi - lo)) / 2;
      lo = Math.floor(lo - grow);
      hi = Math.ceil(hi + grow);
    }
    const plotW = width - PAD_L - PAD_R;
    const plotH = MAIN_H - PAD_T - PAD_B;
    const x = (hour: number) => PAD_L + (hour / 23) * plotW;
    const y = (value: number) => PAD_T + ((hi - value) / (hi - lo)) * plotH;

    // 띠: 엔진 경계에서 체감 보정만큼 옮긴다(보정 -3이면 체감 3°가 기준 0°).
    const zones = BAND_ORDER.map((band, index) => {
      const next = BAND_ORDER[index + 1];
      const from = BAND_FLOOR[band] === -Infinity ? -Infinity : BAND_FLOOR[band] - offset;
      const to = next ? BAND_FLOOR[next] - offset : Infinity;
      const top = Math.min(hi, to);
      const bottom = Math.max(lo, from);
      if (top <= bottom) return null;
      return { band, y1: y(top), y2: y(bottom), edge: to < hi ? to : null };
    }).filter((zone): zone is NonNullable<typeof zone> => Boolean(zone));

    const path = (key: "feels" | "temp", from: number, to: number) =>
      points
        .filter((p) => p.hour >= from && p.hour <= to)
        .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.hour).toFixed(1)},${y(p[key]).toFixed(1)}`)
        .join("");

    const future = points.filter((p) => p.hour >= nowHour);
    const extremes = future.length > 2 ? {
      low: future.reduce((a, b) => (b.feels < a.feels ? b : a)),
      high: future.reduce((a, b) => (b.feels > a.feels ? b : a)),
    } : null;

    // 띠 이름표가 선·점과 겹치지 않는 자리를 고른다: 오른쪽 위 → 왼쪽 위 → 오른쪽 아래 → 왼쪽 아래.
    const obstacles: { x: number; y: number }[] = [];
    const series: ("feels" | "temp")[] = hasFeels ? ["feels", "temp"] : ["temp"];
    for (const key of series) {
      points.forEach((p, i) => {
        const next = points[i + 1];
        for (let t = 0; t < (next ? 1 : 0.01); t += 0.2) {
          const hour = next ? p.hour + (next.hour - p.hour) * t : p.hour;
          const value = next ? p[key] + (next[key] - p[key]) * t : p[key];
          obstacles.push({ x: x(hour), y: y(value) });
        }
      });
    }
    if (extremes) for (const e of [extremes.low, extremes.high]) obstacles.push({ x: x(e.hour), y: y(e.feels) + 14 }, { x: x(e.hour), y: y(e.feels) - 14 });
    const textWidth = (text: string) => Array.from(text).reduce((w, c) => w + (/[가-힣]/.test(c) ? 12 : c === " " ? 4 : 7), 0);
    const labels = zones.map((zone) => {
      if (zone.y2 - zone.y1 < 18) return null;
      const w = textWidth(BAND_LABELS[zone.band]) + 6 + textWidth(BAND_LAYER[zone.band]);
      const right = width - PAD_R - 6;
      const left = PAD_L + 6;
      const candidates = [
        { anchor: "end" as const, tx: right, ty: zone.y1 + 15 },
        { anchor: "start" as const, tx: left, ty: zone.y1 + 15 },
        { anchor: "end" as const, tx: right, ty: zone.y2 - 6 },
        { anchor: "start" as const, tx: left, ty: zone.y2 - 6 },
      ];
      const scored = candidates.map((c) => {
        const x0 = c.anchor === "end" ? c.tx - w - 4 : c.tx - 4;
        const x1 = x0 + w + 8;
        const hits = obstacles.filter((o) => o.x >= x0 && o.x <= x1 && o.y >= c.ty - 16 && o.y <= c.ty + 6).length;
        return { ...c, hits };
      });
      const best = scored.find((c) => c.hits === 0) ?? scored.reduce((a, b) => (b.hits < a.hits ? b : a));
      return { band: zone.band, ...best };
    }).filter((label): label is NonNullable<typeof label> => Boolean(label));

    return { lo, hi, x, y, zones, path, extremes, plotW, labels };
  }, [points, width, offset, hasFeels, nowHour, MAIN_H]);

  const step = geo.plotW / 23;
  const tickEvery = width < 420 ? 6 : 3;
  const nowPoint = points.find((p) => p.hour === nowHour) ?? null;
  const activePoint = active === null ? null : points.find((p) => p.hour === active) ?? null;

  const pickFromPointer = (event: PointerEvent<SVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const hour = Math.round(((event.clientX - box.left - PAD_L) / geo.plotW) * 23);
    const clamped = Math.max(0, Math.min(23, hour));
    const exists = points.some((p) => p.hour === clamped);
    setActive(exists ? clamped : null);
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const hours = points.map((p) => p.hour);
    const current = active ?? nowHour;
    const index = Math.max(0, hours.indexOf(current));
    if (event.key === "ArrowRight") { setActive(hours[Math.min(hours.length - 1, index + 1)]); event.preventDefault(); }
    else if (event.key === "ArrowLeft") { setActive(hours[Math.max(0, index - 1)]); event.preventDefault(); }
    else if (event.key === "Home") { setActive(hours[0]); event.preventDefault(); }
    else if (event.key === "End") { setActive(hours[hours.length - 1]); event.preventDefault(); }
    else if (event.key === "Escape") setActive(null);
  };

  // 툴팁은 십자선 옆(오른쪽, 자리가 없으면 왼쪽)에 붙여 그래프 머리말을 가리지 않는다.
  const tipX = activePoint ? geo.x(activePoint.hour) : 0;
  const tipFlip = tipX > width - 150;
  const barW = Math.max(3, Math.min(16, step - 3));

  return (
    <figure className="daychart">
      <figcaption className="daychart-head">
        <span className="daychart-title" id="daychart-title">시간별 체감과 옷 단계</span>
        <span className="daychart-keys" aria-hidden="true">
          {hasFeels && <span className="key key-feels">체감</span>}
          <span className={hasFeels ? "key key-temp" : "key key-feels"}>기온</span>
          <span className="key key-rain">강수 확률</span>
        </span>
      </figcaption>
      <div
        ref={wrapRef}
        className="daychart-plot"
        tabIndex={0}
        role="group"
        aria-labelledby="daychart-title"
        aria-describedby="daychart-help"
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
      >
        <span id="daychart-help" className="sr-only">왼쪽·오른쪽 화살표로 시각을 옮기면 그 시각의 체감·기온·강수 확률을 읽어 줍니다. 전체 값은 아래 표에 있어요.</span>
        <svg width={width} height={MAIN_H} viewBox={`0 0 ${width} ${MAIN_H}`} aria-hidden="true" onPointerMove={pickFromPointer} onPointerLeave={() => setActive(null)}>
          {geo.zones.map((zone) => (
            <g key={zone.band}>
              <rect className={`zone ${ZONE_CLASS[zone.band]}`} x={PAD_L} y={zone.y1} width={geo.plotW} height={Math.max(0, zone.y2 - zone.y1)} />
            </g>
          ))}
          {geo.zones.filter((zone) => zone.edge !== null).map((zone) => (
            <g key={`edge-${zone.band}`}>
              <line className="zone-edge" x1={PAD_L} x2={width - PAD_R} y1={zone.y1} y2={zone.y1} />
              <text className="axis-label" x={PAD_L - 6} y={zone.y1 + 4} textAnchor="end">{round(zone.edge!)}°</text>
            </g>
          ))}
          {geo.zones.every((zone) => zone.edge === null) && [geo.hi - 1, geo.lo + 1].map((value) => (
            <text key={`tick-${value}`} className="axis-label" x={PAD_L - 6} y={geo.y(value) + 4} textAnchor="end">{value}°</text>
          ))}
          {points.length > 0 && (
            <>
              {/* 지난 시간은 흐리게 */}
              {hasFeels && <path className="line-temp is-past" d={geo.path("temp", 0, nowHour)} />}
              {hasFeels && <path className="line-temp" d={geo.path("temp", nowHour, 23)} />}
              <path className="line-feels is-past" d={geo.path(hasFeels ? "feels" : "temp", 0, nowHour)} />
              <path className="line-feels" pathLength={1} d={geo.path(hasFeels ? "feels" : "temp", nowHour, 23)} />
            </>
          )}
          {geo.extremes && [geo.extremes.low, geo.extremes.high]
            .filter((p, i, arr) => (i === 0 || p.hour !== arr[0].hour) && Math.abs(p.hour - nowHour) >= 2 && Math.abs((hasFeels ? p.feels : p.temp) - (nowPoint ? (hasFeels ? nowPoint.feels : nowPoint.temp) : Infinity)) >= 1)
            .map((p, i) => {
              const value = hasFeels ? p.feels : p.temp;
              const below = i === 0;
              return (
                <g key={`ext-${p.hour}`}>
                  <circle className="dot-feels" cx={geo.x(p.hour)} cy={geo.y(value)} r={3.5} />
                  <text className="point-label" x={geo.x(p.hour)} y={geo.y(value) + (below ? 18 : -10)} textAnchor={p.hour > 20 ? "end" : p.hour < 2 ? "start" : "middle"}>{round(value)}°</text>
                </g>
              );
            })}
          {geo.labels.map((label) => (
            <text key={`label-${label.band}`} className="zone-label" x={label.tx} y={label.ty} textAnchor={label.anchor}>
              <tspan className="zone-name">{BAND_LABELS[label.band]}</tspan>
              <tspan dx="6">{BAND_LAYER[label.band]}</tspan>
            </text>
          ))}
          {nowPoint && Number.isFinite(nowValue) && (
            <g>
              <line className="now-line" x1={geo.x(nowAt)} x2={geo.x(nowAt)} y1={PAD_T - 6} y2={MAIN_H - PAD_B} />
              <text className="now-label" x={geo.x(nowAt)} y={PAD_T - 10} textAnchor={nowAt > 20.5 ? "end" : nowAt < 1.5 ? "start" : "middle"}>지금 {round(nowValue)}°</text>
              <circle className="dot-now" cx={geo.x(nowAt)} cy={geo.y(Math.min(geo.hi, Math.max(geo.lo, nowValue)))} r={5} />
            </g>
          )}
          {activePoint && (
            <g>
              <line className="cross-line" x1={geo.x(activePoint.hour)} x2={geo.x(activePoint.hour)} y1={PAD_T} y2={MAIN_H - PAD_B} />
              <circle className="dot-active" cx={geo.x(activePoint.hour)} cy={geo.y(hasFeels ? activePoint.feels : activePoint.temp)} r={4.5} />
            </g>
          )}
          <rect x={PAD_L} y={0} width={geo.plotW} height={MAIN_H} fill="transparent" />
        </svg>
        <svg width={width} height={RAIN_H + 22} viewBox={`0 0 ${width} ${RAIN_H + 22}`} aria-hidden="true" onPointerMove={pickFromPointer} onPointerLeave={() => setActive(null)}>
          <line className="rain-base" x1={PAD_L} x2={width - PAD_R} y1={RAIN_H} y2={RAIN_H} />
          <text className="axis-label" x={PAD_L - 6} y={10} textAnchor="end">100</text>
          <text className="axis-label" x={PAD_L - 6} y={RAIN_H} textAnchor="end">0</text>
          {points.map((p) => {
            const h = Math.max(p.rain > 0 ? 2 : 0, (p.rain / 100) * (RAIN_H - 4));
            const bx = geo.x(p.hour) - barW / 2;
            const r = Math.min(3, h / 2, barW / 2);
            return h > 0 ? (
              <path
                key={p.hour}
                className={`rain-bar${p.rain >= 40 ? " is-wet" : ""}${p.hour < nowHour ? " is-past" : ""}${active === p.hour ? " is-active" : ""}`}
                d={`M${bx},${RAIN_H}V${RAIN_H - h + r}Q${bx},${RAIN_H - h} ${bx + r},${RAIN_H - h}H${bx + barW - r}Q${bx + barW},${RAIN_H - h} ${bx + barW},${RAIN_H - h + r}V${RAIN_H}Z`}
              />
            ) : null;
          })}
          {points.filter((p) => p.hour % tickEvery === 0).map((p) => (
            <text key={`t-${p.hour}`} className="axis-label" x={geo.x(p.hour)} y={RAIN_H + 16} textAnchor={p.hour === 0 ? "start" : "middle"}>{hourText(p.hour)}</text>
          ))}
        </svg>
        {activePoint && (
          <div className={tipFlip ? "daychart-tip is-flipped" : "daychart-tip"} style={{ left: tipFlip ? tipX - 12 : tipX + 12 }} role="status" aria-live="polite">
            <strong>{hourText(activePoint.hour)}</strong>
            {hasFeels && <span><b>{round(activePoint.feels)}°</b> 체감</span>}
            <span><b>{round(activePoint.temp)}°</b> 기온</span>
            <span><b>{activePoint.rain}%</b> 강수</span>
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>오늘 시간별 {hasFeels ? "체감·" : ""}기온과 강수 확률</caption>
        <thead><tr><th scope="col">시각</th>{hasFeels && <th scope="col">체감</th>}<th scope="col">기온</th><th scope="col">강수 확률</th></tr></thead>
        <tbody>{points.map((p) => <tr key={p.hour}><th scope="row">{hourText(p.hour)}</th>{hasFeels && <td>{round(p.feels)}°</td>}<td>{round(p.temp)}°</td><td>{p.rain}%</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
