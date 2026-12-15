import { StrictMode, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Moon, Search, Sidebar } from "lucide-react";
import {
  chordLabel,
  confirm,
  ConfirmHost,
  ErrorBoundary,
  MenuHost,
  Modal,
  openContextMenu,
  openMenu,
  Palette,
  PopUpButton,
  ranked,
  SegmentedControl,
  Popover,
  toast,
  Toasts,
  TooltipHost,
  trackWindowFocus,
  type PaletteRow,
  type PaletteSection,
  usePresence,
} from "../ui/src/index";
import { ExtrasDemo } from "./extras";
import { MarkdownDemo } from "./markdown";
import { PanelPartsDemo } from "./panel";
import { SettingsDemo } from "./settings";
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
  const [sheet, setSheet] = useState<"sheet" | "panel" | "bare" | null>(null);
  const [popover, setPopover] = useState(false);
  const popoverPresence = usePresence(popover);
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
        <button className="btn" title="Opens a sheet with a field and two buttons" onClick={() => setSheet("sheet")}>
          Open sheet
        </button>
        <button className="btn" title="The sheet's surface without padding, laid out by a list" onClick={() => setSheet("panel")}>
          Panel sheet
        </button>
        <button className="btn" title="No surface: the content draws its own card" onClick={() => setSheet("bare")}>
          Bare sheet
        </button>
        <button className="btn" onClick={() => void ask()}>
          Confirm
        </button>
        <span style={{ minWidth: 60 }}>{answer}</span>
        <span style={{ position: "relative" }}>
          <button ref={anchor} className="btn" aria-expanded={popover} onClick={() => setPopover((open) => !open)}>
            Popover
          </button>
          {popoverPresence.mounted && (
            <Popover label="Filter" anchor={anchor} leaving={popoverPresence.state === "leaving"} onClose={() => setPopover(false)}>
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
      {sheet === "sheet" && (
        <Modal labelledBy="demo-sheet-title" onClose={() => setSheet(null)} attributes={{ "data-demo": "rename" }}>
          <h2 id="demo-sheet-title">Rename list</h2>
          <input className="input" defaultValue="Errands" aria-label="Name" />
          <div className="sheet__actions">
            <button className="btn" onClick={() => setSheet(null)}>
              Cancel
            </button>
            <button className="btn btn--primary" onClick={() => setSheet(null)}>
              Rename
            </button>
          </div>
        </Modal>
      )}
      {sheet === "panel" && (
        <Modal labelledBy="demo-panel-title" onClose={() => setSheet(null)} variant="panel">
          <h2 id="demo-panel-title" style={{ padding: "12px 16px" }}>
            Move to list
          </h2>
          {["Errands", "Garden", "Reading"].map((name) => (
            <button key={name} className="btn" style={{ margin: "0 16px 8px" }} onClick={() => setSheet(null)}>
              {name}
            </button>
          ))}
        </Modal>
      )}
      {sheet === "bare" && (
        <Modal labelledBy="demo-bare-title" onClose={() => setSheet(null)} variant="bare">
          <div className="playground__panel">
            <h2 id="demo-bare-title">A card of its own</h2>
            <button className="btn" onClick={() => setSheet(null)}>
              Close
            </button>
          </div>
        </Modal>
      )}
    </Section>
  );
}

interface DemoCommand extends PaletteRow {
  menu: string;
}

const DEMO_COMMANDS: DemoCommand[] = [
  { id: "list:new", title: "New List", menu: "File", keys: chordLabel("Mod+N") },
  { id: "list:rename", title: "Rename List…", menu: "File" },
  { id: "list:archive", title: "Archive List", menu: "File", disabled: true },
  { id: "view:sidebar", title: "Show Sidebar", menu: "View", icon: <Sidebar size={16} />, keys: chordLabel("Mod+Alt+S") },
  { id: "view:weekends", title: "Show Weekends", menu: "View", keys: chordLabel("Mod+Shift+W") },
  { id: "view:dark", title: "Dark Scheme", menu: "View", icon: <Moon size={16} /> },
  { id: "go:today", title: "Go to Today", menu: "Go", keys: chordLabel("Mod+T") },
  { id: "go:errands", title: "Errands", menu: "Go", detail: "List · 4 entries" },
  { id: "go:garden", title: "Garden", menu: "Go", detail: "List · 12 entries" },
];
const DEMO_PREFIXES = [
  { char: ">", label: "Commands", menus: ["File", "View"] },
  { char: "#", label: "Lists", menus: ["Go"] },
];
/** How long the made-up search takes, long enough to press Return before it ends. */
const DEMO_SEARCH_MS = 900;

function demoSections(text: string, weekends: boolean): PaletteSection[] {
  const prefix = DEMO_PREFIXES.find((p) => text.startsWith(p.char));
  const query = prefix ? text.slice(1) : text;
  const commands = DEMO_COMMANDS.filter((command) => !prefix || prefix.menus.includes(command.menu)).map((command) =>
    command.id === "view:weekends" ? { ...command, checked: weekends } : command,
  );
  if (query.trim()) return [{ caption: "Results", rows: ranked(commands, query, (c) => [c.title, c.menu]).map((c) => ({ ...c, detail: c.detail ?? c.menu })) }];
  return ["File", "View", "Go"].map((menu) => ({ caption: menu, rows: commands.filter((command) => command.menu === menu) }));
}

function DemoPalette({ onClose, onRan }: { onClose: () => void; onRan: (title: string) => void }) {
  const [text, setText] = useState("");
  const [searched, setSearched] = useState("");
  const [weekends, setWeekends] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setSearched(text), text ? DEMO_SEARCH_MS : 0);
    return () => clearTimeout(timer);
  }, [text]);
  const prefix = DEMO_PREFIXES.find((p) => text.startsWith(p.char));
  const run = (row: PaletteRow) => {
    onRan(row.title);
    // An option stays in the palette, so it can be switched back.
    if (row.id === "view:weekends") setWeekends((on) => !on);
    else onClose();
  };
  return (
    <Palette
      query={text}
      sections={demoSections(searched, weekends)}
      loading={searched !== text}
      onQueryChange={setText}
      onRun={run}
      onClose={onClose}
      texts={{ placeholder: prefix ? `Search ${prefix.label.toLowerCase()}` : "Search lists and commands" }}
      footer={(active) => (
        <>
          {DEMO_PREFIXES.map((p) => (
            <button key={p.char} type="button" tabIndex={-1} className="palette__prefix" aria-pressed={prefix === p} onClick={() => setText(prefix === p ? "" : p.char)}>
              <kbd className="keycap">{p.char}</kbd>
              {p.label}
            </button>
          ))}
          <span className="palette__spacer" />
          <span>↩ {active?.checked === undefined ? "run" : "switch"}</span>
          <span>esc close</span>
        </>
      )}
    />
  );
}

function PaletteDemo() {
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState("Nothing run yet");
  return (
    <Section title="Command palette">
      <div className="playground__row">
        <button className="btn" title="Type, then press Return before the results arrive" onClick={() => setOpen(true)}>
          Open palette
        </button>
        <span style={{ minWidth: 140, color: "var(--text-secondary)" }}>{last}</span>
      </div>
      {open && <DemoPalette onClose={() => setOpen(false)} onRan={setLast} />}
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
      <PaletteDemo />
      <ExtrasDemo />
      <PanelPartsDemo />
      <MarkdownDemo />
      <Section title="Settings">
        <SettingsDemo />
      </Section>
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
