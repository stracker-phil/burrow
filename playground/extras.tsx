import { FileText, Inbox, PanelLeft, Settings, Star } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  confirm,
  InlineAlert,
  InlineText,
  installPageKeys,
  openMenu,
  Palette,
  PopUpButton,
  prompt,
  ranked,
  registerPageCommands,
  registerPageScope,
  setFocusFallback,
  shortWhen,
  ShortcutsDialog,
  SearchField,
  Sidebar,
  SidebarRow,
  SidebarSection,
  Splitter,
  SwitchInput,
  toast,
  useBindingLabel,
  useDebounced,
  usePaneSize,
  withKey,
  type PaletteRow,
} from "../ui/src/index";
import { ViewsDemo } from "./views";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      <div className="playground__panel">{children}</div>
    </section>
  );
}

const FOLDERS = ["Inbox", "Starred", "Drafts", "Garden plans", "Recipes", "Travel", "Receipts", "Archive"];

/** A made-up window: the sidebar shell, a splitter and a list that takes the focus when an opener is gone. */
function ShellDemo() {
  const [stored, setStored] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const pane = usePaneSize({ stored, fallback: 200, min: 140, max: 320, onStore: setStored });
  const [name, setName] = useState("Errands");
  const [shortcuts, setShortcuts] = useState(false);
  const [filter, setFilter] = useState("");
  const [folder, setFolder] = useState(FOLDERS[0]);
  const rename = async () => {
    const next = await prompt({ title: "Rename list", label: "Name", value: name, action: "Rename" });
    if (next) setName(next);
  };
  // The command is registered once and asks with the name of the latest render.
  const renameRef = useRef(rename);
  useEffect(() => {
    renameRef.current = rename;
  });

  useEffect(() => {
    setFocusFallback(() => document.querySelector<HTMLElement>("[data-demo-list]")?.focus());
    return () => setFocusFallback(null);
  }, []);
  useEffect(() => {
    registerPageScope({ id: "demo-list", label: "Demo list", isActive: () => true });
    const unregister = registerPageCommands([
      { id: "demo:sidebar", title: "Toggle Sidebar", defaultBinding: "Mod+Ctrl+S", run: () => setSidebarOpen((open) => !open) },
      { id: "demo:shortcuts", title: "Keyboard Shortcuts", defaultBinding: "Shift+?", aboveOverlays: true, run: () => setShortcuts((open) => !open) },
      { id: "demo:rename", title: "Rename List…", scope: "demo-list", defaultBinding: "Mod+Opt+R", run: () => void renameRef.current() },
      { id: "demo:delete", title: "Delete Entry", scope: "demo-list", defaultBinding: "Mod+Backspace", skipInText: true, when: () => false, run: () => undefined },
      { id: "demo:delete-nothing", title: "Nothing to delete", scope: "demo-list", fallbackFor: "demo:delete", skipInText: true, run: () => void toast("info", "Nothing is selected") },
    ]);
    const stopKeys = installPageKeys();
    return () => {
      unregister();
      stopKeys();
    };
  }, []);

  const sidebarKey = useBindingLabel("demo:sidebar");

  return (
    <Section title="Sidebar, splitter, prompt and shortcuts">
      <div className="playground__row">
        <button className="icon-btn" title="Toggle Sidebar" data-command="demo:sidebar" onClick={() => setSidebarOpen((open) => !open)}>
          <PanelLeft size={14} />
        </button>
        <button className="btn" title={withKey("Rename the list", "demo:rename")} onClick={() => void rename()}>
          Rename “{name}”
        </button>
        <button className="btn" onClick={() => setShortcuts(true)}>
          Shortcuts (?)
        </button>
        <span style={{ color: "var(--text-secondary)" }}>
          Sidebar key {sidebarKey}, width {pane.size}px; ⌘⌫ outside a field runs the fallback
        </span>
      </div>
      <div className="playground__window" style={{ display: "flex", height: 260 }}>
        {sidebarOpen && (
          <>
            <div style={{ flex: "none", width: pane.size, background: "var(--window-bg)" }}>
              <Sidebar
                header={<SearchField value={filter} onChange={setFilter} label="Filter folders" placeholder="Filter" />}
                footer={
                  <>
                    <span style={{ flex: 1, color: "var(--text-muted)" }}>Demo profile</span>
                    <button className="icon-btn" title="Settings">
                      <Settings size={14} />
                    </button>
                  </>
                }
              >
                <SidebarSection title="Folders">
                  {FOLDERS.filter((name) => name.toLowerCase().includes(filter.toLowerCase())).map((name, i) => (
                    <SidebarRow
                      key={name}
                      label={name}
                      icon={i === 1 ? <Star size={14} /> : <Inbox size={14} />}
                      trailing={i < 3 ? (i + 1) * 4 : undefined}
                      dimmed={name === "Archive"}
                      selected={name === folder}
                      onSelect={() => setFolder(name)}
                    />
                  ))}
                </SidebarSection>
              </Sidebar>
            </div>
            <Splitter axis="x" label="Sidebar width" {...pane} />
          </>
        )}
        <div data-demo-list tabIndex={0} style={{ flex: 1, minWidth: 0, padding: 16, background: "var(--panel-bg)" }}>
          The list “{name}”. It takes the focus when an overlay closes and its opener is gone.
        </div>
      </div>
      {shortcuts && <ShortcutsDialog onClose={() => setShortcuts(false)} scopeLabel={(scope) => (scope === "demo-list" ? "In the list" : scope)} />}
    </Section>
  );
}

const TABLES = [
  { value: "orders", label: "orders" },
  { value: "order_items", label: "order_items" },
  { value: "customers", label: "customers" },
];

function MenuExtras() {
  const [scheme, setScheme] = useState("");
  const [table, setTable] = useState("orders");
  const tree = [
    { text: "Projects", run: () => undefined },
    { text: "Garden", indent: 1, checked: true, run: () => undefined },
    { text: "Beds", indent: 2, checked: false, run: () => undefined },
    { text: "Kitchen", indent: 1, checked: false, run: () => undefined },
  ];
  return (
    <Section title="Menu and pop-up button extras">
      <div className="playground__row">
        <PopUpButton
          aria-label="Scheme"
          placeholder="Choose a scheme"
          value={scheme}
          onChange={setScheme}
          options={[
            { value: "auto", label: "Follow the system" },
            { caption: "Light", options: [{ value: "paper", label: "Paper" }, { value: "sand", label: "Sand" }] },
            { caption: "Dark", options: [{ value: "night", label: "Night" }, { value: "slate", label: "Slate" }] },
          ]}
        />
        <PopUpButton aria-label="Table" mono value={table} onChange={setTable} options={TABLES} />
        <button className="btn" onClick={(e) => openMenu(tree, e.currentTarget, "Folders")}>
          Indented menu
        </button>
      </div>
    </Section>
  );
}

const HITS = [
  { id: "hit:1042", source: "orders", key: "1042", summary: "paid · Avery Stone · 49.90" },
  { id: "hit:1043", source: "orders", key: "1043", summary: "open · Robin Vale · 12.00" },
];

function panelRows(query: string, starred: boolean): PaletteRow[] {
  const commands: PaletteRow[] = [
    { id: "inbox", title: "Open Inbox", icon: <Inbox size={16} />, note: "3 unread", meta: "Go", keys: "⌘1" },
    { id: "starred", title: "Show Starred Only", icon: <Star size={16} />, checked: starred, meta: "View" },
    { id: "notes", title: "Meeting Notes", icon: <FileText size={16} />, detail: "Document", meta: "Yesterday", attributes: { "data-kind": "document" } },
    ...HITS.map((hit) => ({
      id: hit.id,
      title: `${hit.source} ${hit.key}`,
      icon: <FileText size={16} />,
      content: (
        <>
          <span className="mono">{hit.source}</span>
          <span className="mono">#{hit.key}</span>
          <span style={{ color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" }}>{hit.summary}</span>
        </>
      ),
    })),
  ];
  return query.trim() ? ranked(commands, query, (row) => [row.title, row.detail ?? ""]) : commands;
}

/** The palette as its own window would show it (`variant="panel"`), here in a framed box. */
function PanelPalette() {
  const [text, setText] = useState("");
  const query = useDebounced(text, 250);
  const [starred, setStarred] = useState(false);
  const [last, setLast] = useState("Nothing run yet");
  return (
    <Section title="Palette as a panel, rich rows and a debounced query">
      <div className="playground__row">
        <span style={{ color: "var(--text-secondary)" }}>
          {last}; searched for “{query}”
        </span>
      </div>
      <div className="playground__window" style={{ height: 320 }}>
        <Palette
          variant="panel"
          query={text}
          sections={[{ rows: panelRows(query, starred) }]}
          loading={query !== text}
          onQueryChange={setText}
          onRun={(row, event) => {
            if (row.id === "starred") setStarred((on) => !on);
            setLast(`${event.metaKey ? "⌘ " : ""}${row.title}`);
          }}
          onClose={() => setText("")}
          footer={<span>↩ run · a ⌘ click is passed on · esc clears</span>}
        />
      </div>
    </Section>
  );
}

/** Text edited in place, and relative times beside it. */
function InlineDemo() {
  const [title, setTitle] = useState("Garden plans");
  const [notes, setNotes] = useState("");
  const [renaming, setRenaming] = useState(false);
  const saved = new Date(Date.now() - 26 * 3_600_000);
  return (
    <Section title="Inline text">
      <p>
        <InlineText value={title} label="List name" required editing={renaming} onEditingChange={setRenaming} onSave={setTitle} />{" "}
        <button type="button" className="btn" onClick={() => setRenaming(true)}>
          Rename
        </button>
      </p>
      <p>
        <InlineText value={notes} label="Notes" placeholder="Add notes" multiline onSave={setNotes} />
      </p>
      <p>Saved {shortWhen(saved)}</p>
    </Section>
  );
}

/** A view that failed to load, a delete that runs inside its sheet and fails the first time, a switch shown read-only. */
function StatesDemo() {
  const [loaded, setLoaded] = useState(false);
  const [deleted, setDeleted] = useState("");
  const failedOnce = useRef(false);
  const remove = async () => {
    const yes = await confirm({
      title: "Delete the list “Receipts”?",
      text: "Its 12 entries are deleted too.",
      action: "Delete",
      run: async () => {
        await new Promise((resolve) => setTimeout(resolve, 600));
        if (!failedOnce.current) {
          failedOnce.current = true;
          throw new Error("The demo disk is busy. Try again.");
        }
      },
    });
    setDeleted(yes ? "Deleted" : "Kept");
  };
  return (
    <Section title="Alert, slow confirm and read-only switch">
      {loaded ? (
        <p>This week has 3 entries.</p>
      ) : (
        <InlineAlert title="Couldn’t load this week." action={{ label: "Try again", run: () => setLoaded(true) }}>
          The demo folder is not reachable.
        </InlineAlert>
      )}
      <div className="playground__row">
        <button className="btn" onClick={() => void remove()}>
          Delete slowly
        </button>
        <span style={{ minWidth: 60 }}>{deleted}</span>
        <label className="playground__row">
          <SwitchInput checked readOnly onChange={() => {}} />
          Sync is on (set by the demo profile)
        </label>
      </div>
    </Section>
  );
}

/** The pieces added after the first playground: one section each, with made-up content. */
export function ExtrasDemo() {
  return (
    <>
      <ShellDemo />
      <MenuExtras />
      <PanelPalette />
      <InlineDemo />
      <StatesDemo />
      <ViewsDemo />
    </>
  );
}
