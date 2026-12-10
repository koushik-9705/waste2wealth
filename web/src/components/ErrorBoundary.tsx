import { Component, type ErrorInfo, type ReactNode } from "react";

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unhandled UI error:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="container" style={{ paddingTop: "4rem" }}>
          <div className="card panel narrow" style={{ margin: "0 auto" }}>
            <h1>Something went wrong</h1>
            <p className="muted">
              An unexpected error occurred while rendering this page. Refresh the page or return to the home screen.
            </p>
            <p className="small muted">{this.state.error.message}</p>
            <div className="actions">
              <button type="button" className="btn btn-primary" onClick={() => window.location.assign("/")}>
                Go Home
              </button>
              <button type="button" className="btn btn-outline" onClick={() => window.location.reload()}>
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
