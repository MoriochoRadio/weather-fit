import { type KeyboardEvent, type PointerEvent, useMemo, useRef, useState } from "react";
import { BAND_ORDER, tempBand } from "@/engine/recommend";
import { BAND_FLOOR, type HourPoint, hourLabel } from "@/engine/layers";
import { BAND_COUNT, countLabel } from "@/engine/plan";
import { useWidth } from "@/lib/useWidth";

/**
 * 하루 0~23시를 두 줄로 읽는다. 두 줄은 같은 시간축을 쓴다.
 * 1) 체감·기온 선 — 배경 면은 추천 엔진의 경계에서 입는 겹 수가 바뀌는 곳만 나눈 것이고,
 *    체감 보정(추위·더위 탐)만큼 옮겨 그린다. 선이 점선을 넘는 시각에 위 "겹 시간표"도 바뀐다.
 * 2) 비 올 확률 — 단위가 달라 따로(이중 축을 만들지 않는다).
 * 값은 떠다니는 말풍선 대신 그래프 머리의 한 줄에서 읽는다 — 손가락에 가려지지 않고, 범례도 겸한다.
 */

type Props = {
  points: HourPoint[];
  /** 0~23. 내일 그래프면 지난 시간이 없으니 null */
  nowHour: number | null;
  /** 내일 그래프에서 아무것도 고르지 않았을 때 읽어 줄 시각 */
  restHour: number;
  dayLabel: string;
  /** 추천에 쓰는 체감 보정(추위 탐 -3, 더위 탐 +3) */
  offset: number;
  /** 시간별 체감이 있는지 — 없으면 기온 선 하나만 그린다 */
  hasFeels: boolean;
  /** 지금 시각(시 + 분/60)과 지금 체감·기온 — 화면 위쪽 숫자와 같은 값을 쓴다 */
  nowAt: number;
  nowValue: number;
  nowTemp: number;
  /** "비" 또는 "눈·비" */
  wetWord: string;
};

const PAD_L = 40;
const PAD_R = 2;
const LABEL_H = 20;
const GAP = 10;
const RAIN_H = 40;
const AXIS_H = 22;

function round(value: number) {
  const r = Math.round(value);
  return Object.is(r, -0) ? 0 : r;
}

export default function DayChart({ points, nowHour, restHour, dayLabel, offset, hasFeels, nowAt, nowValue, nowTemp, wetWord }: Props) {
  const [wrapRef, width] = useWidth<HTMLDivElement>(640, 280);
  const [active, setActive] = useState<number | null>(null);
  // 손가락: 누른 자리에서 거의 안 움직이고 떼면 "고르기", 옆으로 끌면 "훑기". 위아래로 미는 건 화면 넘기기라 건드리지 않는다.
  const touch = useRef<{ x: number; y: number; scrub: boolean } | null>(null);

  const MAIN_H = width >= 560 ? 184 : 156;
  const PLOT_TOP = LABEL_H;
  const past = nowHour ?? -1;
  const PLOT_BOTTOM = PLOT_TOP + MAIN_H;
  const RAIN_TOP = PLOT_BOTTOM + GAP;
  const RAIN_BASE = RAIN_TOP + RAIN_H;
  const HEIGHT = RAIN_BASE + AXIS_H;

  const geo = useMemo(() => {
    const key = hasFeels ? "feels" : "temp";
    const values = points.flatMap((p) => (hasFeels ? [p.feels, p.temp] : [p.temp]));
    let lo = Math.floor(Math.min(...values)) - 2;
    let hi = Math.ceil(Math.max(...values)) + 2;
    if (hi - lo < 10) {
      const grow = (10 - (hi - lo)) / 2;
      lo = Math.floor(lo - grow);
      hi = Math.ceil(hi + grow);
    }
    const plotW = width - PAD_L - PAD_R;
    const step = plotW / 24;
    // 한 시각이 한 칸. 값은 칸 가운데에 찍는다(막대·띠·선이 같은 칸을 쓴다).
    const x = (hour: number) => PAD_L + (hour + 0.5) * step;
    const y = (value: number) => PLOT_TOP + ((hi - value) / (hi - lo)) * MAIN_H;

    // 배경 면: 엔진 경계 가운데 겹 수가 바뀌는 곳만 남기고, 체감 보정만큼 옮긴다(보정 -3이면 체감 3°가 기준 0°).
    const floors = BAND_ORDER.filter((band, i) => i === 0 || BAND_COUNT[band] !== BAND_COUNT[BAND_ORDER[i - 1]]);
    const zones = floors.map((band, index) => {
      const next = floors[index + 1];
      const from = BAND_FLOOR[band] === -Infinity ? -Infinity : BAND_FLOOR[band] - offset;
      const to = next ? BAND_FLOOR[next] - offset : Infinity;
      const top = Math.min(hi, to);
      const bottom = Math.max(lo, from);
      if (top <= bottom) return null;
      return { count: BAND_COUNT[band], y1: y(top), y2: y(bottom), edge: to < hi ? to : null };
    }).filter((zone): zone is NonNullable<typeof zone> => Boolean(zone));

    const path = (series: "feels" | "temp", from: number, to: number) =>
      points
        .filter((p) => p.hour >= from && p.hour <= to)
        .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.hour).toFixed(1)},${y(p[series]).toFixed(1)}`)
        .join("");

    const future = points.filter((p) => p.hour >= past);
    const extremes = future.length > 2 ? {
      low: future.reduce((a, b) => (b[key] < a[key] ? b : a)),
      high: future.reduce((a, b) => (b[key] > a[key] ? b : a)),
    } : null;

    const xNow = x(Math.max(-0.5, Math.min(23.5, nowAt)));
    return { key, lo, hi, x, y, zones, path, extremes, plotW, step, xNow } as const;
  }, [points, width, offset, hasFeels, past, nowAt, MAIN_H, PLOT_TOP]);

  const tickEvery = width < 420 ? 6 : 3;
  const nowPoint = points.find((p) => p.hour === nowHour) ?? null;
  const activePoint = active === null ? null : points.find((p) => p.hour === active) ?? null;
  const anyRain = points.some((p) => p.rain > 0);
  const barW = Math.max(3, Math.min(14, geo.step - 2));

  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const hour = Math.max(0, Math.min(23, Math.floor((event.clientX - box.left - PAD_L) / geo.step)));
    setActive(points.some((p) => p.hour === hour) ? hour : null);
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const hours = points.map((p) => p.hour);
    const current = active ?? nowHour ?? restHour;
    const index = Math.max(0, hours.indexOf(current));
    if (event.key === "ArrowRight") { setActive(hours[Math.min(hours.length - 1, index + 1)]); event.preventDefault(); }
    else if (event.key === "ArrowLeft") { setActive(hours[Math.max(0, index - 1)]); event.preventDefault(); }
    else if (event.key === "Home") { setActive(hours[0]); event.preventDefault(); }
    else if (event.key === "End") { setActive(hours[hours.length - 1]); event.preventDefault(); }
    else if (event.key === "Escape") setActive(null);
  };

  // 머리의 한 줄: 고른 시각이 없으면 지금(내일 그래프면 나가는 시각).
  const shownPoint = activePoint ?? (nowHour === null ? points.find((p) => p.hour === restHour) ?? points[0] : null);
  const shown = shownPoint
    ? { when: hourLabel(shownPoint.hour), feels: shownPoint.feels, temp: shownPoint.temp, rain: shownPoint.rain }
    : { when: "지금", feels: nowValue, temp: nowTemp, rain: nowPoint?.rain ?? 0 };
  const shownBand = tempBand((hasFeels ? shown.feels : shown.temp) + offset);
  const activeX = activePoint ? geo.x(activePoint.hour) : 0;

  return (
    <figure className="daychart">
      <figcaption className="daychart-head">
        <h2 className="daychart-title" id="daychart-title">{dayLabel} 시간별 체감</h2>
        <p className="daychart-readout" role="status" aria-live="polite">
          <span className="readout-when"><b>{shown.when}</b>{" "}{countLabel(BAND_COUNT[shownBand])}</span>
          <span className="readout-values">
            {hasFeels && <span className="key key-feels">체감 <b>{round(shown.feels)}°</b></span>}
            <span className={hasFeels ? "key key-temp" : "key key-feels"}>기온 <b>{round(shown.temp)}°</b></span>
            <span className="key key-rain">{wetWord} 올 확률 <b>{shown.rain}%</b></span>
          </span>
        </p>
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
        <span id="daychart-help" className="sr-only">그래프를 누르거나 왼쪽·오른쪽 화살표로 시각을 옮기면 그 시각의 겹 수와 체감·기온·비 올 확률을 읽어 줍니다. 전체 값은 아래 표에 있어요.</span>
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          aria-hidden="true"
          onPointerDown={(event) => { if (event.pointerType !== "mouse") touch.current = { x: event.clientX, y: event.clientY, scrub: false }; }}
          onPointerMove={(event) => {
            if (event.pointerType === "mouse") { pick(event); return; }
            const start = touch.current;
            if (!start) return;
            if (!start.scrub && Math.abs(event.clientX - start.x) > 6 && Math.abs(event.clientX - start.x) > Math.abs(event.clientY - start.y)) start.scrub = true;
            if (start.scrub) pick(event);
          }}
          onPointerUp={(event) => {
            const start = touch.current;
            touch.current = null;
            if (event.pointerType === "mouse" || !start) return;
            if (start.scrub || Math.hypot(event.clientX - start.x, event.clientY - start.y) < 10) pick(event);
          }}
          onPointerCancel={() => { touch.current = null; }}
          onPointerLeave={(event) => { if (event.pointerType === "mouse") setActive(null); }}
        >
          {/* 1) 체감·기온 */}
          {geo.zones.map((zone) => (
            <rect key={zone.count} className={`zone zone-${zone.count}`} x={PAD_L} y={zone.y1} width={geo.plotW} height={Math.max(0, zone.y2 - zone.y1)} />
          ))}
          {geo.zones.filter((zone) => zone.edge !== null).map((zone) => (
            <g key={`edge-${zone.count}`}>
              <line className="zone-edge" x1={PAD_L} x2={width - PAD_R} y1={zone.y1} y2={zone.y1} />
              <text className="axis-label" x={PAD_L - 6} y={zone.y1 + 4} textAnchor="end">{round(zone.edge!)}°</text>
            </g>
          ))}
          {geo.zones.every((zone) => zone.edge === null) && [geo.hi - 1, geo.lo + 1].map((value) => (
            <text key={`tick-${value}`} className="axis-label" x={PAD_L - 6} y={geo.y(value) + 4} textAnchor="end">{value}°</text>
          ))}
          {geo.zones.filter((zone) => zone.y2 - zone.y1 >= 20).map((zone) => {
            // 왼쪽 끝이 기본이고, 선이 지나가는 자리면 오른쪽 끝으로 옮긴다.
            const textY = zone.y1 + 16;
            const hit = points.some((p) => p.hour <= 4 && [p.feels, p.temp].some((value) => Math.abs(geo.y(value) - (textY - 4)) < 12));
            return <text key={`name-${zone.count}`} className="zone-name" x={hit ? width - PAD_R - 8 : PAD_L + 8} y={textY} textAnchor={hit ? "end" : "start"}>{countLabel(zone.count)}</text>;
          })}
          {points.length > 0 && (
            <>
              {/* 지난 시간은 흐리게 */}
              {hasFeels && <path className="line-temp is-past" d={geo.path("temp", 0, past)} />}
              {hasFeels && <path className="line-temp" d={geo.path("temp", past, 23)} />}
              <path className="line-feels is-past" d={geo.path(geo.key, 0, past)} />
              <path className="line-feels" pathLength={1} d={geo.path(geo.key, past, 23)} />
            </>
          )}
          {geo.extremes && [geo.extremes.low, geo.extremes.high]
            .filter((p, i, arr) => (i === 0 || p.hour !== arr[0].hour) && (nowHour === null || Math.abs(p.hour - nowHour) >= 2) && Math.abs(p[geo.key] - (nowPoint ? nowPoint[geo.key] : Infinity)) >= 1)
            .map((p) => {
              const value = p[geo.key];
              // 기온 선이 위로 지나가면 최고점 글자도 점 아래에 둔다.
              const below = p === geo.extremes!.low || (hasFeels && p.temp > p.feels);
              return (
                <g key={`ext-${p.hour}`}>
                  <circle className="dot-feels" cx={geo.x(p.hour)} cy={geo.y(value)} r={3.5} />
                  <text className="point-label" x={geo.x(p.hour)} y={geo.y(value) + (below ? 18 : -10)} textAnchor={p.hour > 21 ? "end" : p.hour < 2 ? "start" : "middle"}>{round(value)}°</text>
                </g>
              );
            })}

          {/* 2) 비 올 확률 */}
          <line className="rain-base" x1={PAD_L} x2={width - PAD_R} y1={RAIN_BASE} y2={RAIN_BASE} />
          {anyRain ? (
            <>
              <text className="axis-label" x={PAD_L - 6} y={RAIN_TOP + 9} textAnchor="end">100%</text>
              <text className="axis-label" x={PAD_L - 6} y={RAIN_BASE} textAnchor="end">0</text>
            </>
          ) : <text className="rain-none" x={PAD_L + 8} y={RAIN_BASE - 12}>{wetWord} 소식이 없어요</text>}
          {points.map((p) => {
            const h = Math.max(p.rain > 0 ? 2 : 0, (p.rain / 100) * (RAIN_H - 2));
            const bx = geo.x(p.hour) - barW / 2;
            const r = Math.min(3, h / 2, barW / 2);
            return h > 0 ? (
              <path
                key={p.hour}
                className={`rain-bar${p.rain >= 40 ? " is-wet" : ""}${p.hour < past ? " is-past" : ""}${active === p.hour ? " is-active" : ""}`}
                d={`M${bx},${RAIN_BASE}V${RAIN_BASE - h + r}Q${bx},${RAIN_BASE - h} ${bx + r},${RAIN_BASE - h}H${bx + barW - r}Q${bx + barW},${RAIN_BASE - h} ${bx + barW},${RAIN_BASE - h + r}V${RAIN_BASE}Z`}
              />
            ) : null;
          })}
          {points.filter((p) => p.hour % tickEvery === 0).map((p) => (
            <text key={`t-${p.hour}`} className="axis-label" x={geo.x(p.hour)} y={RAIN_BASE + 16} textAnchor="middle">{p.hour}시</text>
          ))}

          {/* 지금 */}
          {nowPoint && Number.isFinite(nowValue) && (
            <g>
              <line className="now-line" x1={geo.xNow} x2={geo.xNow} y1={LABEL_H - 4} y2={RAIN_BASE} />
              <text className="now-label" x={geo.xNow} y={11} textAnchor={geo.xNow > width - 24 ? "end" : geo.xNow < PAD_L + 16 ? "start" : "middle"}>지금</text>
              <circle className="dot-now" cx={geo.xNow} cy={geo.y(Math.min(geo.hi, Math.max(geo.lo, nowValue)))} r={5} />
            </g>
          )}
          {activePoint && (
            <g>
              <line className="cross-line" x1={activeX} x2={activeX} y1={PLOT_TOP} y2={RAIN_BASE} />
              <circle className="dot-active" cx={activeX} cy={geo.y(activePoint[geo.key])} r={4.5} />
            </g>
          )}
        </svg>
      </div>
      <p className="daychart-note">{geo.zones.some((zone) => zone.edge !== null) ? "점선은 입는 겹 수가 바뀌는 체감 온도예요. " : ""}누른 시각의 값은 그래프 위에 나와요.</p>
      <table className="sr-only">
        <caption>{dayLabel} 시간별 겹 수와 {hasFeels ? "체감·" : ""}기온, {wetWord} 올 확률</caption>
        <thead><tr><th scope="col">시각</th><th scope="col">겹 수</th>{hasFeels && <th scope="col">체감</th>}<th scope="col">기온</th><th scope="col">{wetWord} 올 확률</th></tr></thead>
        <tbody>{points.map((p) => <tr key={p.hour}><th scope="row">{p.hour}시</th><td>{countLabel(BAND_COUNT[tempBand(p[geo.key] + offset)])}</td>{hasFeels && <td>{round(p.feels)}°</td>}<td>{round(p.temp)}°</td><td>{p.rain}%</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
