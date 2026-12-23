import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="fallback">
          <div className="fallback-card" role="alert">
            <AlertTriangle size={28} strokeWidth={1.8} aria-hidden="true" color="#c4352b" />
            <h1>화면을 그리다 문제가 생겼어요</h1>
            <p>새로고침하면 대부분 해결돼요. 저장한 기록은 이 브라우저에 그대로 남아 있어요.</p>
            <details>
              <summary>오류 내용 보기</summary>
              <pre>{this.state.error?.stack}</pre>
            </details>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              <RotateCcw size={16} aria-hidden="true" /> 새로고침
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
