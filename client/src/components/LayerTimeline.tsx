import type { ReactNode } from "react";
import { Sun, Umbrella } from "lucide-react";
import { type OutingPlan, type Run, countLabel, hourIn, runsOf } from "@/engine/plan";
import { useWidth } from "@/lib/useWidth";

/**
 * 겹 시간표 — 밖에 있는 동안 무엇을 언제 걸치는지.
 * 몸에 가까운 옷이 아래, 겉옷이 위다. 한 시각에 쌓인 높이가 그때 입을 겹 수이고,
 * 위 칸 막대가 시작하는 시각이 한 겹 더하는 때, 끝나는 시각이 한 겹 벗는 때다.
 * 우산과 햇볕은 옷이 아니므로 한 칸 띄워 아래에 둔다.
 */
type Props = { plan: OutingPlan; today: string };

const TEXT_W = 86;

function deg(value: number) {
  const rounded = Math.round(value);
  return `${Object.is(rounded, -0) ? 0 : rounded}°`;
}

export default function LayerTimeline({ plan, today }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>(270);
  const total = plan.hours.length;
  const cell = width / total;
  const pct = (cells: number) => `${(cells / total) * 100}%`;
  // 눈금 사이가 적어도 34px는 되게 솎는다.
  const every = [1, 2, 3, 4, 6].find((step) => step * cell >= 34) ?? 8;
  const ticks = plan.hours.map((item, i) => ({ item, i })).filter(({ i }) => i % every === 0 && (i === 0 || (total - i) * cell >= 24));
  const at = (i: number) => hourIn(plan, i, today);

  /** "저녁 7시부터" 같은 글을 막대 안, 안 되면 옆 빈칸에 놓는다. 둘 다 좁으면 쓰지 않는다(글은 위 문장에도 있다). */
  const cue = (run: Run, runs: Run[], index: number) => {
    const starts = run.from > 0;
    const ends = run.to < total - 1;
    if (!starts && !ends) return null;
    // 중간에만 필요한 것은 시작과 끝을 함께 적는다(눈금과 같은 24시간 표기).
    const text = starts && ends ? `${plan.hours[run.from].hour}~${plan.hours[run.to + 1].hour}시` : starts ? `${at(run.from)}부터` : `${at(run.to + 1)}까지`;
    const need = starts && ends ? 64 : Math.max(TEXT_W, text.length * 11 + 12);
    if ((run.to - run.from + 1) * cell >= need) return <span className={starts ? "cue in-bar" : "cue in-bar is-end"} style={{ left: pct(run.from), width: pct(run.to - run.from + 1) }}>{text}</span>;
    const beforeFrom = index > 0 ? runs[index - 1].to + 1 : 0;
    if (starts && (run.from - beforeFrom) * cell >= need) return <span className="cue is-before" style={{ right: pct(total - run.from) }}>{text}</span>;
    const afterTo = index < runs.length - 1 ? runs[index + 1].from : total;
    if ((afterTo - run.to - 1) * cell >= need) return <span className="cue is-after" style={{ left: pct(run.to + 1) }}>{text}</span>;
    return null;
  };

  const say = (runs: Run[]) => runs.map((run) => {
    if (run.from === 0 && run.to === total - 1) return "내내";
    if (run.from === 0) return `${at(run.to + 1)}까지`;
    return run.to === total - 1 ? `${at(run.from)}부터` : `${at(run.from)}부터 ${at(run.to + 1)}까지`;
  }).join(", ");

  const row = (key: string, name: string, flags: boolean[], className: string, icon?: ReactNode) => {
    const runs = runsOf(flags);
    return (
      <li key={key} className={`lt-row ${className}`}>
        <span className="lt-name">{icon}{name}<span className="sr-only">: {say(runs)}</span></span>
        <span className="lt-track" aria-hidden="true">
          {runs.map((run) => <span key={run.from} className="lt-bar" style={{ left: pct(run.from), width: pct(run.to - run.from + 1) }} />)}
          {runs.map((run, i) => <span key={`cue-${run.from}`}>{cue(run, runs, i)}</span>)}
        </span>
      </li>
    );
  };

  const steps = [{ at: 0, count: plan.counts[0] }, ...plan.changes.map((change) => ({ at: change.at, count: change.to }))];
  const outerFirst = [...plan.kit].reverse();
  const extras = plan.wet.some(Boolean) || plan.sunny.some(Boolean);

  return (
    <figure className="lt">
      <figcaption className="sr-only">시간별로 입을 옷. 위쪽이 겉옷이고 아래쪽이 안에 입는 옷이에요.</figcaption>
      <div className="lt-head" aria-hidden="true">
        <span className="lt-corner"><span>시각</span><span>체감</span></span>
        <div className="lt-axis" ref={ref}>
          {ticks.map(({ item, i }) => (
            <span key={item.index} className="lt-tick" style={{ left: pct(i), width: pct(1) }}>
              <span>{i === 0 && plan.startsNow ? "지금" : `${item.hour}시`}</span>
              <b>{deg(item.feels)}</b>
            </span>
          ))}
        </div>
      </div>
      <ul className="lt-rows">
        <li className="lt-row lt-count">
          <span className="lt-name">입는 겹<span className="sr-only">: {steps.map((step) => `${step.at === 0 ? "" : `${at(step.at)}부터 `}${countLabel(step.count)}`).join(", ")}</span></span>
          <span className="lt-track" aria-hidden="true">
            {steps.map((step, i) => {
              const end = steps[i + 1]?.at ?? total;
              const narrow = (end - step.at) * cell < 34;
              return <span key={step.at} className={narrow && end === total ? "lt-step is-last" : "lt-step"} style={{ left: pct(step.at), width: pct(end - step.at) }}><b>{Math.min(step.count, 3)}{narrow && end !== total ? "" : "겹"}{step.count >= 4 ? "+" : ""}</b></span>;
            })}
          </span>
        </li>
        {outerFirst.map((layer) => {
          const depth = plan.kit.indexOf(layer);
          return row(layer.id, layer.name, plan.counts.map((count) => count > depth), `is-${layer.id}`);
        })}
        {extras && plan.wet.some(Boolean) && row("wet", "우산", plan.wet, "is-wet is-extra", <Umbrella size={14} strokeWidth={2} aria-hidden="true" />)}
        {extras && plan.sunny.some(Boolean) && row("sun", "햇볕 강함", plan.sunny, "is-sun is-extra", <Sun size={14} strokeWidth={2} aria-hidden="true" />)}
      </ul>
    </figure>
  );
}
