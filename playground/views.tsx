import { BookOpen } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Disclosure, EmptyState, emptyHistory, HistoryButtons, registerPageCommands, stepBack, stepForward, undoToast, visit, type History } from "../ui/src/index";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      <div className="playground__panel">{children}</div>
    </section>
  );
}

const SAME = { same: (a: string, b: string) => a === b };
const RECIPES = ["Tomato soup", "Lentil stew", "Pea risotto"];

/** Back and Forward over a made-up history, a folding section, an empty state and an Undo toast. */
function ViewPartsDemo() {
  const [history, setHistory] = useState<History<string>>(() => visit(emptyHistory<string>(), RECIPES[0], Date.now(), SAME));
  const [open, setOpen] = useState(true);
  const [recipes, setRecipes] = useState(RECIPES);
  useEffect(
    () =>
      registerPageCommands([
        { id: "demo:back", title: "Back", defaultBinding: "Mod+[", run: () => setHistory((h) => stepBack(h) ?? h) },
        { id: "demo:forward", title: "Forward", defaultBinding: "Mod+]", run: () => setHistory((h) => stepForward(h) ?? h) },
      ]),
    [],
  );
  const remove = (name: string) => {
    const before = recipes;
    setRecipes(recipes.filter((r) => r !== name));
    undoToast(`Deleted “${name}”`, () => setRecipes(before));
  };
  return (
    <Section title="History buttons, disclosure, empty state and undo toast">
      <div className="playground__row">
        <HistoryButtons back="demo:back" forward="demo:forward" canBack={history.back.length > 0} canForward={history.forward.length > 0} />
        {RECIPES.map((name) => (
          <button key={name} className="btn" onClick={() => setHistory((h) => visit(h, name, Date.now(), SAME))}>
            {name}
          </button>
        ))}
        <span style={{ color: "var(--text-secondary)" }}>Showing {history.current}</span>
      </div>
      <Disclosure title="Recipes" open={open} onToggle={setOpen} aside={<span style={{ color: "var(--text-muted)" }}>{recipes.length}</span>}>
        {recipes.length === 0 ? (
          <EmptyState icon={<BookOpen size={32} />} title="No recipes yet" text="Add the first one to start a collection.">
            <button className="btn" onClick={() => setRecipes(RECIPES)}>
              Add the Demo Recipes
            </button>
          </EmptyState>
        ) : (
          recipes.map((name) => (
            <div key={name} className="playground__row">
              <span style={{ flex: 1 }}>{name}</span>
              <button className="btn" onClick={() => remove(name)}>
                Delete
              </button>
            </div>
          ))
        )}
      </Disclosure>
    </Section>
  );
}

/** The view parts, the form parts and the Settings glue, with made-up content. */
export function ViewsDemo() {
  return <ViewPartsDemo />;
}
