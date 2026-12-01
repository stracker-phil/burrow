import { StrictMode, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Search } from "lucide-react";
import {
  confirm,
  ConfirmHost,
  ErrorBoundary,
  MenuHost,
  Modal,
  openContextMenu,
  openMenu,
  PopUpButton,
  SegmentedControl,
  Popover,
  toast,
  Toasts,
  TooltipHost,
  trackWindowFocus,
} from "../ui/src/index";
import "./palette.css";
import "../ui/src/styles/index.css";

type Scheme = "light" | "dark";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      <div className="playground__panel">{children}</div>
    </section>
  );
}

function BaseControls() {
  const [on, setOn] = useState(true);
  return (
    <Section title="Base controls">
      <div className="playground__row">
        <button className="btn">Cancel</button>
        <button className="btn btn--primary">Save</button>
        <button className="btn btn--danger">Delete</button>
        <button className="btn btn--quiet">Later</button>
        <button className="btn" disabled>
          Disabled
        </button>
        <button className="icon-btn" aria-label="Search">
          <Search size={14} />
        </button>
        <button className="icon-btn icon-btn--tiny" aria-label="Search, small">
          <Search size={12} />
        </button>
        <button className="link-btn">Details</button>
      </div>
      <div className="playground__row">
        <input className="input" style={{ width: 220 }} placeholder="A text field" aria-label="A text field" />
        <input className="input input--mono" style={{ width: 120 }} defaultValue="DEMO-42" aria-label="A code" />
        <label className="playground__row" style={{ margin: 0 }}>
          <input type="checkbox" role="switch" className="switch" checked={on} onChange={(e) => setOn(e.target.checked)} />
          Show weekends
        </label>
        <span>
          <span className="keycap">⌘</span> <span className="keycap">K</span>
        </span>
      </div>
    </Section>
  );
}

const CITIES = ["Amberg", "Bellhaven", "Corvale", "Dunmore", "Eastwick", "Farrow", "Glenmoor", "Harlow"];

function Menus() {
  const [size, setSize] = useState<"small" | "medium" | "large">("medium");
  const [city, setCity] = useState("Corvale");
  const [density, setDensity] = useState<"compact" | "regular" | "roomy">("regular");
  const [last, setLast] = useState("Nothing chosen yet");
  const [weekends, setWeekends] = useState(true);
  const entries = [
    { caption: "Entry" },
    { text: "Open", hint: "↩", run: () => setLast("Open") },
    { text: "Rename…", hint: "F2", run: () => setLast("Rename") },
    { text: "Move to", items: CITIES.slice(0, 4).map((name) => ({ text: name, run: () => setLast(`Move to ${name}`) })) },
    "separator" as const,
    { text: "Show weekends", checked: weekends, toggle: true, run: () => setWeekends((on) => !on) },
    { text: "Archive", enabled: false },
    { text: "Delete", danger: true, run: () => setLast("Delete") },
  ];
  return (
    <Section title="Menus and choices">
      <div className="playground__row">
        <button className="btn" onClick={(e) => openMenu(entries, e.currentTarget, "Entry actions")}>
          Actions
        </button>
        <div className="playground__panel" style={{ padding: "6px 12px" }} onContextMenu={(e) => openContextMenu(e, entries, "Entry actions")}>
          Right-click here
        </div>
        <span style={{ minWidth: 140, color: "var(--text-secondary)" }}>{last}</span>
      </div>
      <div className="playground__row">
        <PopUpButton
          aria-label="Text size"
          value={size}
          onChange={setSize}
          options={[
            { value: "small", label: "Small" },
            { value: "medium", label: "Medium (the default)" },
            { value: "large", label: "Large" },
          ]}
        />
        <PopUpButton aria-label="City" search="Search cities" value={city} onChange={setCity} options={CITIES.map((name) => ({ value: name, label: name }))} />
        <SegmentedControl label="Density" options={["compact", "regular", "roomy"]} value={density} onChange={setDensity} />
      </div>
    </Section>
  );
}

function Bomb(): ReactNode {
  throw new Error("The demo list could not be drawn");
}

function Overlays() {
  const [sheet, setSheet] = useState(false);
  const [popover, setPopover] = useState(false);
  const [crash, setCrash] = useState(false);
  const [answer, setAnswer] = useState("");
  const anchor = useRef<HTMLButtonElement>(null);
  const ask = async () => {
    const yes = await confirm({ title: "Delete the list “Errands”?", text: "Its 4 entries are deleted too.", action: "Delete" });
    setAnswer(yes ? "Deleted" : "Kept");
  };
  return (
    <Section title="Overlays">
      <div className="playground__row">
        <button className="btn" title="Opens a sheet with a field and two buttons" onClick={() => setSheet(true)}>
          Open sheet
        </button>
        <button className="btn" onClick={() => void ask()}>
          Confirm
        </button>
        <span style={{ minWidth: 60 }}>{answer}</span>
        <span style={{ position: "relative" }}>
          <button ref={anchor} className="btn" aria-expanded={popover} onClick={() => setPopover((open) => !open)}>
            Popover
          </button>
          {popover && (
            <Popover label="Filter" anchor={anchor} onClose={() => setPopover(false)}>
              <div className="popover__header">
                <span className="popover__title">Filter</span>
              </div>
              <div style={{ padding: "4px 16px 14px", width: 240 }}>
                <input className="input" placeholder="Name contains" aria-label="Name contains" />
              </div>
            </Popover>
          )}
        </span>
      </div>
      <div className="playground__row">
        <button className="btn" onClick={() => toast("success", "Saved “Errands”")}>
          Success toast
        </button>
        <button className="btn" onClick={() => toast("info", "Moved to Archive", { label: "Undo", run: () => toast("info", "Moved back") })}>
          Toast with Undo
        </button>
        <button className="btn" onClick={() => toast("error", "Could not save the list\nexample.json: permission denied (os error 13)")}>
          Error toast
        </button>
        <button className="btn" onClick={() => setCrash(true)}>
          Crash a part
        </button>
      </div>
      {crash && (
        <ErrorBoundary onOpenLog={() => toast("info", "The app would open its log folder")} onCrash={() => undefined}>
          <Bomb />
        </ErrorBoundary>
      )}
      {sheet && (
        <Modal labelledBy="demo-sheet-title" onClose={() => setSheet(false)}>
          <h2 id="demo-sheet-title">Rename list</h2>
          <input className="input" defaultValue="Errands" aria-label="Name" />
          <div className="sheet__actions">
            <button className="btn" onClick={() => setSheet(false)}>
              Cancel
            </button>
            <button className="btn btn--primary" onClick={() => setSheet(false)}>
              Rename
            </button>
          </div>
        </Modal>
      )}
    </Section>
  );
}

/** One section per `@burrow/ui` component, in both schemes, with made-up content (docs/testing.md). */
function Playground() {
  const [scheme, setScheme] = useState<Scheme>("light");
  useEffect(() => {
    document.documentElement.dataset.scheme = scheme;
  }, [scheme]);
  useEffect(() => trackWindowFocus(), []);
  return (
    <main className="playground scroller">
      <div className="playground__bar">
        <h1>Burrow Playground</h1>
        <button className="btn" aria-pressed={scheme === "dark"} onClick={() => setScheme(scheme === "dark" ? "light" : "dark")}>
          Dark scheme
        </button>
      </div>
      <BaseControls />
      <Menus />
      <Overlays />
      <MenuHost />
      <ConfirmHost />
      <Toasts />
      <TooltipHost />
    </main>
  );
}

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <Playground />
    </StrictMode>,
  );
