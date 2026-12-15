import { Component, type ReactNode } from 'react';

// If a screen ever fails to draw, show a way back instead of a blank page.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error(error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="crash-screen" role="alert">
        <div className="display" style={{ fontSize: 30 }}>Something went wrong</div>
        <p className="dim">This screen couldn't load. Your data is safe. Reload to pick up where you left off.</p>
        <button className="btn primary" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}
