import { Home } from "lucide-react";

export default function NotFound() {
  // GitHub Pages에서는 앱이 /weather-fit/ 아래에 있다. "/"로 보내면 앱 밖(사용자 루트)으로 나가 버린다.
  const homePath = import.meta.env.BASE_URL;

  return (
    <main className="fallback">
      <div className="fallback-card">
        <p className="fallback-code" aria-hidden="true">404</p>
        <h1>찾는 페이지가 없어요</h1>
        <p>주소가 바뀌었거나 잘못 입력됐어요. 오늘의 코디는 첫 화면에서 볼 수 있어요.</p>
        <a className="btn btn-primary" href={homePath}>
          <Home size={16} aria-hidden="true" /> 오늘의 코디로 가기
        </a>
      </div>
    </main>
  );
}
