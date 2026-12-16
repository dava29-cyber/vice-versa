import { Component, type ReactNode } from 'react';
import { tr } from '../i18n';

// If a screen ever fails to draw, show a way back instead of a blank page.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error(error); }
  render() {
    if (!this.state.failed) return this.props.children;
    const t = tr();
    return (
      <div className="crash-screen" role="alert">
        <div className="display" style={{ fontSize: 30 }}>{t.crash.title}</div>
        <p className="dim">{t.crash.body}</p>
        <button className="btn primary" onClick={() => location.reload()}>{t.crash.reload}</button>
      </div>
    );
  }
}
