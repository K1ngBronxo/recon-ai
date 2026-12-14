// The last line of defense between a runtime error and a blank screen.
//
// React unmounts the whole tree when a render throws, which used to mean a
// white page with a console error nobody sees. This boundary catches render
// errors anywhere below it, and offers the two actions that actually help:
// try again, and go home.
//
// It does NOT catch errors in event handlers, async callbacks or the server
// endpoints — those are handled where they happen.

import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Render errors should never be silent: this is the one place a console
    // line is the difference between a fixable report and an unexplained
    // "the site is broken".
    console.error("[ErrorBoundary]", error, info.componentStack);
  }

  private reset = () => this.setState({ error: null });

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-ink-950 px-5 text-heading">
        <div className="w-full max-w-md rounded-2xl border border-red-500/25 bg-red-500/[0.05] p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/10">
            <AlertTriangle size={22} className="text-red-400" />
          </div>
          <h1 className="mt-4 text-[18px] font-semibold text-heading">Something went wrong</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            The workspace hit an unexpected error. Trying again usually fixes it; if it keeps
            happening, the details below help support track it down.
          </p>
          <pre className="mt-4 max-h-28 overflow-auto rounded-xl border border-line-200 bg-black/40 p-3 text-left text-[11px] leading-relaxed text-muted">
            {this.state.error.message || String(this.state.error)}
          </pre>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              onClick={this.reset}
              className="inline-flex items-center gap-2 rounded-xl bg-accent text-accent-ink px-4 py-2.5 text-[13px] font-semibold text-accent-ink transition hover:bg-accent-hi"
            >
              <RefreshCw size={14} />
              Try again
            </button>
            <a
              href="/"
              className="inline-flex items-center gap-2 rounded-xl border border-line-300 bg-surface-200 px-4 py-2.5 text-[13px] font-medium text-heading transition hover:border-gold-500/40 hover:text-accent-hi"
            >
              <Home size={14} />
              Go home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
