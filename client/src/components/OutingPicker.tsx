import { ChevronDown } from "lucide-react";
import { type OutHour, dayHourLabel, hourKey } from "@/engine/plan";

/**
 * "[지금] 나가서 [저녁 7시]에 들어오면" — 문장을 읽으면서 두 시각만 고친다.
 * 보이는 글자 위에 투명한 <select>를 겹쳐, 폭은 고른 글자만큼만 차지하면서 휴대폰의 기본 고르기 창을 그대로 쓴다.
 */
type Props = {
  leaves: OutHour[];
  backs: OutHour[];
  leave: OutHour;
  back: OutHour;
  onLeave: (key: string | null) => void;
  onBack: (hour: number) => void;
};

function Pick({ label, text, value, onChange, children }: { label: string; text: string; value: string; onChange: (value: string) => void; children: React.ReactNode }) {
  return (
    <span className="pick">
      <span aria-hidden="true">{text}</span>
      <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
    </span>
  );
}

export default function OutingPicker({ leaves, backs, leave, back, onLeave, onBack }: Props) {
  const today = leaves[0].date;
  const name = (item: OutHour) => (item === leaves[0] ? "지금" : dayHourLabel(item.hour, item.date === today ? "" : "내일"));
  const backName = (item: OutHour) => dayHourLabel(item.hour, item.date === leave.date ? "" : leave.date === today ? "내일" : "다음 날");
  const todays = leaves.filter((item) => item.date === today);
  const tomorrows = leaves.filter((item) => item.date !== today);
  const leaveText = name(leave);
  return (
    <p className="picker">
      <span className="picker-part">
        <Pick label="나가는 시각" text={leaveText} value={hourKey(leave)} onChange={(key) => onLeave(key === hourKey(leaves[0]) ? null : key)}>
          <optgroup label="오늘">{todays.map((item) => <option key={item.index} value={hourKey(item)}>{name(item)}</option>)}</optgroup>
          {tomorrows.length > 0 && <optgroup label="내일">{tomorrows.map((item) => <option key={item.index} value={hourKey(item)}>{name(item)}</option>)}</optgroup>}
        </Pick>
        <span>{leaveText === "지금" ? "나가서" : "에 나가서"}</span>
      </span>
      <span className="picker-part">
        <Pick label="들어오는 시각" text={backName(back)} value={hourKey(back)} onChange={(key) => onBack(Number(key.slice(11, 13)))}>
          {backs.map((item) => <option key={item.index} value={hourKey(item)}>{backName(item)}</option>)}
        </Pick>
        <span>에 들어오면</span>
      </span>
    </p>
  );
}
