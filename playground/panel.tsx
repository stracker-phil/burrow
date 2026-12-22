import { Clock, Coffee, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PanelCaption, PanelFooter, PanelInput, PanelList, PanelOption, PanelPrompt, SegmentedControl, useFieldListKeys, useTabTrap } from "../ui/src/index";

const PLANS = [
  { id: "focus", title: "Deep work on the garden plan", icon: <Sun size={16} /> },
  { id: "break", title: "Tea break", icon: <Coffee size={16} /> },
  { id: "review", title: "Review the recipe drafts", icon: <Clock size={16} /> },
  { id: "evening", title: "Wind down", icon: <Moon size={16} /> },
];

type Scope = "today" | "week";
type Plan = (typeof PLANS)[number];

const idOf = (plan: Plan) => plan.id;

/** A panel view built from the parts, beside the panel palette: the same field, rows and footer. */
function PanelView() {
  const [text, setText] = useState("");
  const [scope, setScope] = useState<Scope>("today");
  const [picked, setPicked] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useTabTrap(root);
  const rows = PLANS.filter((plan) => plan.title.toLowerCase().includes(text.trim().toLowerCase()));
  const pick = (row: Plan | null) => row && setPicked(row.title);
  const keys = useFieldListKeys({ rows, idOf, onEnter: pick });
  useEffect(() => {
    if (keys.keyMoves > 0) list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [keys.keyMoves]);

  return (
    <div ref={root} className="palette__panel palette__panel--fill">
      <PanelPrompt>What are you working on?</PanelPrompt>
      <PanelInput
        aria-label="Plan"
        placeholder="Search plans"
        autoFocus={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={keys.onKeyDown}
        leading={<SegmentedControl label="Scope" options={["today", "week"] as const} value={scope} onChange={setScope} keepFocus />}
      />
      <PanelList ref={list} aria-label="Plans">
        <PanelCaption>{scope === "today" ? "Today" : "This week"}</PanelCaption>
        {rows.map((plan, at) => (
          <PanelOption key={plan.id} selected={plan === keys.active} keys={at < 9 ? `⌘${at + 1}` : ""} lead={plan.icon} onMouseMove={() => keys.highlight(plan)} onClick={() => pick(plan)}>
            <span className="palette__title">{plan.title}</span>
          </PanelOption>
        ))}
      </PanelList>
      <PanelFooter
        status={picked ? `Picked: ${picked}` : "Nothing picked yet"}
        hints={[
          { keys: ["↑", "↓"], label: "Move" },
          { keys: ["↩"], label: "Pick", onClick: () => pick(keys.active), disabled: rows.length === 0 },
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
