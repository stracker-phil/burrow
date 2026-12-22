import { Activity, Bell, Info, Keyboard, ListChecks, Palette as PaletteIcon, SlidersHorizontal, UserRound } from "lucide-react";
import { useState } from "react";
import {
  DraftField,
  DrillRow,
  focusSettingsSearch,
  Group,
  LaunchAtLoginRow,
  NumberField,
  PopUpButton,
  Row,
  SegmentedRow,
  SettingsWindow,
  Switch,
  TextField,
  TimeField,
  DateField,
  type SettingsPage,
  type SettingsReveal,
} from "../ui/src/index";
import { AboutDemoPage, AppearanceDemoPage, DEMO_APP, DEMO_GLOBAL_KEY, DEMO_KEYS, DEMO_MENU_KEYS, ShortcutsDemoPage, StatusPage } from "./settingsPages";

/** How long the made-up save takes. */
const DEMO_SAVE_MS = 400;

/** A stand-in for the app's Rust side: refuses a name with a slash, after a moment. */
const saveName = (apply: (name: string) => void) => (name: string) =>
  new Promise<string | null>((resolve) =>
    setTimeout(() => {
      if (name.includes("/")) return resolve("A name can't contain “/”.");
      apply(name.trim());
      resolve(null);
    }, DEMO_SAVE_MS),
  );

function GeneralPage() {
  const [weekends, setWeekends] = useState(true);
  const [reminders, setReminders] = useState(false);
  const [density, setDensity] = useState<"compact" | "regular" | "roomy">("regular");
  const [start, setStart] = useState("monday");
  const [name, setName] = useState("Errands");
  const [folder, setFolder] = useState("~/Documents/Lists");
  const [days, setDays] = useState(30);
  const [login, setLogin] = useState(false);
  const [quiet, setQuiet] = useState(true);
  const [quietFrom, setQuietFrom] = useState("22:00");
  return (
    <>
      <Group title="Lists">
        <TextField label="Default list" description="New entries go here. Try a name with a slash." anchor="default-list" value={name} onCommit={saveName(setName)} required />
        <NumberField label="Keep done entries" anchor="keep-done" value={days} min={1} max={365} suffix="days" onCommit={setDays} />
        <Row label="Export folder" anchor="export-folder" htmlFor="demo-export-folder" stacked>
          <DraftField
            id="demo-export-folder"
            mono
            value={folder}
            onCommit={(next) => {
              if (!next.startsWith("~/")) return "Choose a folder inside your home folder (~/…).";
              setFolder(next);
            }}
          />
        </Row>
      </Group>
      <Group title="Calendar">
        <Switch label="Show weekends" anchor="weekends" checked={weekends} onChange={setWeekends} />
        <Row label="Week starts on" anchor="week-start">
          <PopUpButton
            aria-label="Week starts on"
            value={start}
            onChange={setStart}
            options={[
              { value: "monday", label: "Monday" },
              { value: "sunday", label: "Sunday" },
            ]}
          />
        </Row>
        <SegmentedRow label="Density" anchor="density" options={["compact", "regular", "roomy"]} value={density} onChange={setDensity} />
        <Switch label="Reminders" description="A notification when an entry is due." anchor="reminders" checked={reminders} onChange={setReminders} />
        {reminders && <NumberField label="Remind me" anchor="remind-before" value={10} min={0} max={120} suffix="minutes before" onCommit={() => undefined} />}
        <Switch label="Quiet hours" description="No notifications at night." anchor="quiet-hours" checked={quiet} onChange={setQuiet} />
        <TimeField
          label="Quiet from"
          anchor="quiet-from"
          nested
          required
          disabled={!quiet}
          value={quietFrom}
          onCommit={(next) => {
            setQuietFrom(next);
          }}
        />
        <DateField label="Pause until" anchor="pause-until" nested disabled={!quiet} value="2026-12-24" onCommit={() => undefined} />
        <Row label="Sound" anchor="sound" icon={<Bell size={14} />} nested disabled={!quiet}>
          <span className="settings-value">Chime</span>
        </Row>
      </Group>
      <Group title="Startup">
        {/* A slow macOS answer: the switch holds the asked state until it comes. */}
        <LaunchAtLoginRow
          appName={DEMO_APP}
          checked={login}
          onChange={(on) =>
            new Promise<boolean>((done) =>
              setTimeout(() => {
                setLogin(on);
                done(on);
              }, 600),
            )
          }
        />
      </Group>
    </>
  );
}

const DEMO_LISTS = [
  { id: "errands", name: "Errands", entries: 4 },
  { id: "garden", name: "Garden", entries: 12 },
];

function ListsPage() {
  return (
    <Group>
      {DEMO_LISTS.map((list) => (
        <DrillRow key={list.id} label={list.name} description={`${list.entries} entries`} anchor={`list-${list.id}`} target={`lists/${list.id}`} />
      ))}
    </Group>
  );
}

function ListDetail({ id }: { id: string }) {
  const [archive, setArchive] = useState(false);
  return (
    <Group>
      <Row label="Entries">
        <span className="settings-value">{DEMO_LISTS.find((list) => list.id === id)?.entries ?? 0}</span>
      </Row>
      <Switch label="Archive done entries" checked={archive} onChange={setArchive} />
    </Group>
  );
}

const DEMO_PAGES: SettingsPage[] = [
  {
    id: "general",
    title: "General",
    group: "Lists",
    icon: <SlidersHorizontal size={14} />,
    intro: "How lists and the calendar behave. Every change applies at once.",
    component: GeneralPage,
    rows: [
      { id: "default-list", title: "Default list", keywords: ["inbox"] },
      { id: "keep-done", title: "Keep done entries", keywords: ["archive", "delete"] },
      { id: "export-folder", title: "Export folder", keywords: ["path"] },
      { id: "weekends", title: "Show weekends", keywords: ["saturday", "sunday"] },
      { id: "week-start", title: "Week starts on", keywords: ["monday", "sunday"] },
      { id: "density", title: "Density", keywords: ["compact", "spacing"] },
      { id: "reminders", title: "Reminders", keywords: ["notification"] },
      { id: "remind-before", title: "Remind me", keywords: ["minutes"], under: "reminders" },
      { id: "quiet-hours", title: "Quiet hours", keywords: ["night"] },
      { id: "quiet-from", title: "Quiet from", keywords: ["time"] },
      { id: "pause-until", title: "Pause until", keywords: ["date"] },
      { id: "sound", title: "Sound" },
      { id: "launch-at-login", title: "Launch at login", keywords: ["startup", "autostart"] },
    ],
  },
  {
    id: "lists",
    title: "Lists",
    group: "Lists",
    icon: <ListChecks size={14} />,
    component: ListsPage,
    rows: DEMO_LISTS.map((list) => ({ id: `list-${list.id}`, title: list.name })),
    detail: { title: (id) => DEMO_LISTS.find((list) => list.id === id)?.name ?? id, component: ListDetail },
  },
  {
    id: "shortcuts",
    title: "Shortcuts",
    group: "App",
    icon: <Keyboard size={14} />,
    intro: "Click a shortcut and press the new keys. ⌫ removes it, esc cancels.",
    component: ShortcutsDemoPage,
    rows: [DEMO_GLOBAL_KEY, ...DEMO_KEYS, ...DEMO_MENU_KEYS].map((key) => ({ id: key.id, title: key.title })),
  },
  {
    id: "appearance",
    title: "Appearance",
    group: "App",
    icon: <PaletteIcon size={14} />,
    component: AppearanceDemoPage,
    rows: [
      { id: "mode", title: "Mode", keywords: ["dark", "light", "automatic"] },
      { id: "look", title: "Look", keywords: ["theme"] },
      { id: "light-scheme", title: "Light mode scheme", keywords: ["theme", "colors"] },
      { id: "dark-scheme", title: "Dark mode scheme", keywords: ["theme", "colors"] },
      { id: "accent", title: "Accent color", keywords: ["tint", "highlight"] },
      { id: "text-size", title: "Text size", keywords: ["font", "larger", "smaller"] },
    ],
  },
  {
    id: "status",
    title: "Status",
    group: "App",
    icon: <Activity size={14} />,
    component: StatusPage,
    rows: [
      { id: "status-mac", title: "This Mac" },
      { id: "status-sync", title: "Sync", keywords: ["server", "backup"] },
    ],
  },
  {
    id: "about",
    title: "About",
    group: "App",
    icon: <Info size={14} />,
    component: AboutDemoPage,
    rows: [
      { id: "about-version", title: "Version" },
      { id: "about-data", title: "Data", keywords: ["data folder"] },
      { id: "about-logs", title: "Logs", keywords: ["log folder", "bug report"] },
    ],
  },
];

/** The Settings kit in a box of a window's size: search "remind" for a row that waits under another one. */
export function SettingsDemo() {
  const [page, setPage] = useState("general");
  const [reveal, setReveal] = useState<SettingsReveal>();
  const open = (row: string) => {
    setPage("general");
    setReveal({ row });
  };
  return (
    <>
      <div className="playground__row">
        <button className="btn" title="What a link from the main window does" onClick={() => open("density")}>
          Open at Density
        </button>
        <button className="btn btn--primary" onClick={() => setPage("status")}>
          Open Status
        </button>
        <button className="btn" title="What a menu item or a backend event does" onClick={() => focusSettingsSearch()}>
          Focus the Search
        </button>
      </div>
      <div className="playground__window">
        <SettingsWindow
          pages={DEMO_PAGES}
          page={page}
          onPageChange={setPage}
          reveal={reveal}
          navFooter={
            <>
              <UserRound size={14} aria-hidden="true" />
              <span className="playground__foot" role="status" aria-label="Settings of the profile Household">
                Household
              </span>
            </>
          }
        />
      </div>
    </>
  );
}
