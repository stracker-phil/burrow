import { ListChecks } from "lucide-react";
import { useState } from "react";
import {
  AboutPage,
  AccentRow,
  AppearanceRow,
  chordLabel,
  DataFolderRow,
  DiagnosticsGroups,
  LogFolderRow,
  SchemePicker,
  ShortcutsPage,
  SYSTEM_ACCENT,
  TextSizeRow,
  toast,
  Group,
  type Appearance,
  type Chord,
  type DiagnosticGroup,
  type ShortcutGroup,
  type ShortcutItem,
  type TextSizeName,
} from "../ui/src/index";

export const DEMO_APP = "Demo Lists";

interface DemoKey {
  id: string;
  title: string;
  description?: string;
  fallback: string | null;
  removable?: boolean;
}

export const DEMO_KEYS: DemoKey[] = [
  { id: "shortcut-new", title: "New Entry", fallback: "Mod+N" },
  { id: "shortcut-done", title: "Mark as Done", fallback: "Mod+D" },
  { id: "shortcut-today", title: "Go to Today", fallback: "Mod+T" },
  { id: "shortcut-archive", title: "Archive List", fallback: null },
  { id: "shortcut-palette", title: "Command Palette", description: "Always has a key.", fallback: "Mod+K", removable: false },
];

export const DEMO_GLOBAL_KEY: DemoKey = { id: "shortcut-quick-entry", title: "Quick Entry", description: "From any app. Needs ⌘, ⌃ or ⌥.", fallback: "Mod+Alt+L" };

export const DEMO_MENU_KEYS: ShortcutItem[] = [
  { id: "menu-settings", title: "Settings", binding: "Mod+,", defaultBinding: "Mod+,", fixed: true },
  { id: "menu-quit", title: `Quit ${DEMO_APP}`, binding: "Mod+Q", defaultBinding: "Mod+Q", fixed: true },
];

const hasModifier = (chord: Chord) => chord.mod || chord.ctrl || chord.alt;

/** Record ⌘N on "Mark as Done" for the question, ⌘Q for a refusal, a bare letter on Quick Entry for a key
 *  that is not taken. */
export function ShortcutsDemoPage() {
  const [bindings, setBindings] = useState<Record<string, string | null>>({ "shortcut-done": "Mod+Shift+D" });
  const [recording, setRecording] = useState(false);
  const item = (key: DemoKey, extra?: Partial<ShortcutItem>): ShortcutItem => ({
    id: key.id,
    title: key.title,
    description: key.description,
    binding: key.id in bindings ? bindings[key.id] : key.fallback,
    defaultBinding: key.fallback,
    removable: key.removable,
    ...extra,
  });
  const groups: ShortcutGroup[] = [
    { id: "system", title: "System-wide", rows: [item(DEMO_GLOBAL_KEY, { accepts: hasModifier })] },
    { id: "main", title: "In the main window", rows: DEMO_KEYS.map((key) => item(key)) },
    { id: "menu", title: "In the menu", description: "These keys belong to the app menu and can't be changed.", rows: DEMO_MENU_KEYS },
  ];
  const changeable = groups.flatMap((group) => group.rows).filter((row) => !row.fixed);
  return (
    <>
      <p className="settings__intro" role="status">
        {recording ? "Recording: the menu's keys rest." : "The menu's keys work."}
      </p>
      <ShortcutsPage
        groups={groups}
        holders={(row, binding) => changeable.filter((other) => other.id !== row.id && chordLabel(other.binding) === chordLabel(binding))}
        refuse={(_row, binding) => {
          const menuKey = DEMO_MENU_KEYS.find((key) => chordLabel(key.binding) === chordLabel(binding));
          return menuKey && `${chordLabel(binding)} belongs to ${menuKey.title} in the menu.`;
        }}
        onChange={(edit, row) => {
          const binding = edit.action === "set" ? edit.binding : edit.action === "reset" ? row.defaultBinding : null;
          const takenFrom = edit.action === "clear" ? [] : edit.takenFrom;
          setBindings((before) => ({ ...before, ...Object.fromEntries(takenFrom.map((id) => [id, null])), [row.id]: binding }));
        }}
        onRecordingChange={setRecording}
      />
    </>
  );
}

type DemoMode = Appearance | "paper";

export function AppearanceDemoPage() {
  const [mode, setMode] = useState<Appearance>("system");
  const [look, setLook] = useState<DemoMode>("paper");
  const [light, setLight] = useState("light");
  const [dark, setDark] = useState("dark");
  const [accent, setAccent] = useState<string>(SYSTEM_ACCENT);
  const [size, setSize] = useState<TextSizeName>("medium");
  // The playground's stand-in for an app's accent palettes.
  const applyAccent = (next: string) => {
    setAccent(next);
    if (next === SYSTEM_ACCENT) document.documentElement.style.removeProperty("--accent");
    else document.documentElement.style.setProperty("--accent", `var(--accent-hue-${next})`);
  };
  return (
    <>
      <Group title="Mode">
        <AppearanceRow anchor="mode" description="Automatic follows macOS." value={mode} onChange={setMode} />
        <AppearanceRow<DemoMode>
          look="tiles"
          texts={{ mode: "Look" }}
          anchor="look"
          description="The same choice as tiles, with one the app adds."
          value={look}
          onChange={setLook}
          options={[
            { id: "paper", label: "Paper", scheme: "sand" },
            { id: "system", label: "Automatic" },
            { id: "light", label: "Light" },
            { id: "dark", label: "Dark" },
          ]}
        />
      </Group>
      <Group title="Schemes">
        <SchemePicker
          label="Light mode scheme"
          anchor="light-scheme"
          description="Used while macOS is in light mode."
          value={light}
          onChange={setLight}
          schemes={[
            { id: "light", label: "Light" },
            { id: "sand", label: "Sand" },
            { id: "dark", label: "Dark" },
          ]}
        />
        <SchemePicker
          label="Dark mode scheme"
          anchor="dark-scheme"
          description="Used while macOS is in dark mode."
          value={dark}
          onChange={setDark}
          schemes={[
            { id: "light", label: "Light" },
            { id: "dark", label: "Dark" },
          ]}
        />
      </Group>
      <Group title="Color and text">
        <AccentRow anchor="accent" description="Selection, links and focus. System follows macOS." value={accent} onChange={applyAccent} />
        <TextSizeRow anchor="text-size" description="Every text in the window." value={size} onChange={setSize} />
      </Group>
    </>
  );
}

const DEMO_DIAGNOSTICS: DiagnosticGroup[] = [
  {
    title: "This Mac",
    anchor: "status-mac",
    rows: [
      { label: "Data folder", value: "~/Library/…/Demo Lists", copyText: "~/Library/Application Support/com.example.demo-lists" },
      { label: "Version", value: "1.4.0" },
    ],
  },
  {
    title: "Sync",
    anchor: "status-sync",
    rows: [
      { label: "Server", value: "Connected to lists.example.com", tone: "ok" },
      { label: "Last sync", value: "2 hours ago", tone: "warning" },
      {
        label: "Backup",
        value: "The backup folder is missing",
        tone: "error",
        action: (
          <button type="button" className="btn" onClick={() => toast("success", "Chose a made-up folder")}>
            Choose…
          </button>
        ),
      },
    ],
  },
];

export function StatusPage() {
  return <DiagnosticsGroups groups={DEMO_DIAGNOSTICS} />;
}

export function AboutDemoPage() {
  return (
    <AboutPage name={DEMO_APP} version="1.4.0" icon={<ListChecks strokeWidth={1.25} />}>
      <DataFolderRow description="Your lists and settings." onShow={() => toast("success", "Would show the data folder")} />
      <LogFolderRow appName={DEMO_APP} onOpen={() => toast("success", "Would open the log folder")} />
    </AboutPage>
  );
}
