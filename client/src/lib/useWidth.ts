import { type RefObject, useEffect, useRef, useState } from "react";

/** 요소의 실제 폭(px). 글자가 막대 안에 들어가는지처럼 CSS만으로 정할 수 없는 배치에 쓴다. */
export function useWidth<T extends HTMLElement>(initial: number, min = 0): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => setWidth(Math.max(min, Math.round(node.getBoundingClientRect().width)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [min]);
  return [ref, width];
}
