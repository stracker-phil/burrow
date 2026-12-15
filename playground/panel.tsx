import { Clock, Coffee, Moon, Sun } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { PanelCaption, PanelFooter, PanelInput, PanelList, PanelOption, PanelPrompt, SegmentedControl, useTabTrap } from "../ui/src/index";

const PLANS = [
  { id: "focus", title: "Deep work on the garden plan", icon: <Sun size={16} /> },
  { id: "break", title: "Tea break", icon: <Coffee size={16} /> },
  { id: "review", title: "Review the recipe drafts", icon: <Clock size={16} /> },
  { id: "evening", title: "Wind down", icon: <Moon size={16} /> },
];

type Scope = "today" | "week";

const STEP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

/** A panel view built from the parts, beside the panel palette: the same field, rows and footer. */
function PanelView() {
  const [text, setText] = useState("");
  const [scope, setScope] = useState<Scope>("today");
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useTabTrap(root);
  const rows = PLANS.filter((plan) => plan.title.toLowerCase().includes(text.trim().toLowerCase()));
  const highlighted = Math.min(active, Math.max(rows.length - 1, 0));

  const pick = () => {
    const row = rows[highlighted];
    if (row) setPicked(row.title);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const step = STEP[e.key] ?? 0;
    if (step && rows.length > 0) {
      e.preventDefault();
      setActive((highlighted + step + rows.length) % rows.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick();
    }
  };

  return (
    <div ref={root} className="palette__panel palette__panel--fill">
      <PanelPrompt>What are you working on?</PanelPrompt>
      <PanelInput
        aria-label="Plan"
        placeholder="Search plans"
        autoFocus={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        leading={<SegmentedControl label="Scope" options={["today", "week"] as const} value={scope} onChange={setScope} keepFocus />}
      />
      <PanelList aria-label="Plans">
        <PanelCaption>{scope === "today" ? "Today" : "This week"}</PanelCaption>
        {rows.map((plan, at) => (
          <PanelOption key={plan.id} selected={at === highlighted} keys={at < 9 ? `⌘${at + 1}` : ""} lead={plan.icon} onMouseMove={() => setActive(at)} onClick={() => setPicked(plan.title)}>
            <span className="palette__title">{plan.title}</span>
          </PanelOption>
        ))}
      </PanelList>
      <PanelFooter
        status={picked ? `Picked: ${picked}` : "Nothing picked yet"}
        hints={[
          { keys: ["↑", "↓"], label: "Move" },
          { keys: ["↩"], label: "Pick", onClick: pick, disabled: rows.length === 0 },
          { keys: ["esc"], label: "Clear", onClick: () => setPicked(null) },
        ]}
      />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      <div className="playground__panel">{children}</div>
    </section>
  );
}

export function PanelPartsDemo() {
  return (
    <Section title="Panel view parts">
      <div className="playground__window" style={{ height: 320 }}>
        <PanelView />
      </div>
    </Section>
  );
}
