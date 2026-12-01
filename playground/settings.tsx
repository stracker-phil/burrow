import { Activity, Keyboard, ListChecks, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import {
  chordLabel,
  confirm,
  DraftField,
  DrillRow,
  Group,
  NumberField,
  PopUpButton,
  reassignQuestion,
  Row,
  SegmentedRow,
  SettingsWindow,
  ShortcutRow,
  StatusValue,
  Switch,
  TextField,
  type SettingsPage,
  type SettingsReveal,
} from "../ui/src/index";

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

const DEMO_KEYS = [
  { id: "new", title: "New Entry", fallback: "Mod+N" },
  { id: "done", title: "Mark as Done", fallback: "Mod+D" },
  { id: "today", title: "Go to Today", fallback: "Mod+T" },
  { id: "archive", title: "Archive List", fallback: null },
];

function ShortcutsPage() {
  const [bindings, setBindings] = useState<Record<string, string | null>>({ done: "Mod+Shift+D" });
  const bindingOf = (id: string) => (id in bindings ? bindings[id] : (DEMO_KEYS.find((key) => key.id === id)?.fallback ?? null));
  const change = async (id: string, title: string, binding: string | null) => {
    const holders = binding ? DEMO_KEYS.filter((key) => key.id !== id && chordLabel(bindingOf(key.id)) === chordLabel(binding)) : [];
    if (binding && holders.length > 0 && !(await confirm(reassignQuestion({ binding, command: title, holders: holders.map((key) => key.title) })))) return;
    setBindings((before) => ({ ...before, ...Object.fromEntries(holders.map((key) => [key.id, null])), [id]: binding }));
  };
  return (
    <Group title="In the main window">
      {DEMO_KEYS.map((key) => (
        <ShortcutRow
          key={key.id}
          title={key.title}
          anchor={`shortcut-${key.id}`}
          binding={bindingOf(key.id)}
          defaultBinding={key.fallback}
          onChange={(binding) => void change(key.id, key.title, binding)}
        />
      ))}
    </Group>
  );
}

function StatusPage() {
  return (
    <>
      <Group title="This Mac" anchor="status-mac">
        <Row label="Data folder">
          <StatusValue label="Data folder" value="~/Library/…/Demo Lists" copyText="~/Library/Application Support/com.example.demo-lists" />
        </Row>
        <Row label="Version">
          <StatusValue label="Version" value="1.4.0" />
        </Row>
      </Group>
      <Group title="Sync" anchor="status-sync">
        <Row label="Server">
          <StatusValue label="Server" value="Connected to lists.example.com" tone="ok" />
        </Row>
        <Row label="Last sync" description="Every 15 minutes while the window is open.">
          <StatusValue label="Last sync" value="2 hours ago" tone="warning" />
        </Row>
        <Row label="Backup">
          <StatusValue label="Backup" value="The backup folder is missing" tone="error" />
        </Row>
      </Group>
    </>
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
    component: ShortcutsPage,
    rows: DEMO_KEYS.map((key) => ({ id: `shortcut-${key.id}`, title: key.title })),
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
      </div>
      <div className="playground__window">
        <SettingsWindow pages={DEMO_PAGES} page={page} onPageChange={setPage} reveal={reveal} />
      </div>
    </>
  );
}
