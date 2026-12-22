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
  /** A new value clears the crash screen and renders the children again (the page or document it shows). */
  resetKey?: unknown;
  texts?: Partial<ErrorBoundaryTexts>;
}

interface State {
  /** What was thrown, which need not be an `Error` (or anything at all); null while nothing crashed. */
  crash: { thrown: unknown } | null;
  resetKey: unknown;
}

const messageOf = (thrown: unknown) => (thrown instanceof Error ? thrown.message : String(thrown));

/** Shows a crash screen with "Try again" in place of a part of the page whose rendering threw. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  state: State = { crash: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(thrown: unknown): Partial<State> {
    return { crash: { thrown } };
  }

  static getDerivedStateFromProps(props: ErrorBoundaryProps, state: State): Partial<State> | null {
    if (Object.is(props.resetKey, state.resetKey)) return null;
    return { crash: null, resetKey: props.resetKey };
  }

  componentDidCatch(thrown: unknown, info: ErrorInfo) {
    // A failing log must not take the crash screen down with it.
    try {
      this.props.onCrash?.(`UI crash: ${messageOf(thrown)}\n${info.componentStack ?? ""}`);
    } catch {
      // Nothing left to report to.
    }
  }

  render() {
    const { crash } = this.state;
    if (!crash) return this.props.children;
    const texts = textsOf(TEXTS, this.props.texts);
    const { onOpenLog } = this.props;
    return (
      <div className="crash" role="alert">
        <h2>{texts.title}</h2>
        {onOpenLog && <p className="crash__hint">{texts.hint}</p>}
        <pre>{messageOf(crash.thrown)}</pre>
        <div className="crash__actions">
          <button className="btn btn--primary" onClick={() => this.setState({ crash: null })}>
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
