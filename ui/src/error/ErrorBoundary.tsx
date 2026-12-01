import { Component, type ErrorInfo, type ReactNode } from "react";
import { textsOf } from "../texts";

export interface ErrorBoundaryTexts {
  title: string;
  /** Shown with the log button, when the app passes `onOpenLog`. */
  hint: string;
  tryAgain: string;
  openLog: string;
}

const TEXTS: ErrorBoundaryTexts = {
  title: "Something went wrong",
  hint: "The error was written to the log.",
  tryAgain: "Try again",
  openLog: "Open Log Folder",
};

export interface ErrorBoundaryProps {
  children: ReactNode;
  /** The crash as one text (message and component stack), for the app's log. */
  onCrash?: (report: string) => void;
  /** Opens the log folder; without it the screen has no hint and no log button. */
  onOpenLog?: () => void;
  texts?: Partial<ErrorBoundaryTexts>;
}

interface State {
  error: Error | null;
}

/** Shows a crash screen with "Try again" in place of a part of the page whose rendering threw. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // A failing log must not take the crash screen down with it.
    try {
      this.props.onCrash?.(`UI crash: ${error.message}\n${info.componentStack ?? ""}`);
    } catch {
      // Nothing left to report to.
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const texts = textsOf(TEXTS, this.props.texts);
    const { onOpenLog } = this.props;
    return (
      <div className="crash" role="alert">
        <h2>{texts.title}</h2>
        {onOpenLog && <p className="crash__hint">{texts.hint}</p>}
        <pre>{this.state.error.message}</pre>
        <div className="crash__actions">
          <button className="btn btn--primary" onClick={() => this.setState({ error: null })}>
            {texts.tryAgain}
          </button>
          {onOpenLog && (
            <button className="btn" onClick={onOpenLog}>
              {texts.openLog}
            </button>
          )}
        </div>
      </div>
    );
  }
}
