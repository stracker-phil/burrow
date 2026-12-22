import { BookOpen } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { AccentDot, AccentSwatches, Disclosure, Skeleton, EmptyState, fieldErrors, FormField, SheetForm, toast, emptyHistory, HistoryButtons, registerPageCommands, stepBack, stepForward, undoToast, visit, type History } from "../ui/src/index";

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

/** A sheet form whose save is refused once with a field's message, as Rust would. */
function FormDemo() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [servings, setServings] = useState("4");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (name.trim().toLowerCase() === "tomato soup") {
      setErrors(fieldErrors({ kind: "invalid_input", message: "name: is taken", field: { path: "name", message: "A recipe has this name" } }));
      throw new Error("taken");
    }
    setOpen(false);
    toast("success", `Created “${name.trim()}”`);
  };
  return (
    <Section title="Sheet form and form fields">
      <div className="playground__row">
        <button className="btn" title="“Tomato soup” is refused once" onClick={() => setOpen(true)}>
          New Recipe…
        </button>
      </div>
      {open && (
        <SheetForm title="New Recipe" action="Create" canSubmit={name.trim() !== ""} onSubmit={create} onCancel={() => setOpen(false)}>
          <FormField label="Name" error={errors.name}>
            {(control) => (
              <input
                className="input"
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrors({});
                }}
                {...control}
              />
            )}
          </FormField>
          <FormField label="Servings" hint="For how many people">
            {(control) => <input className="input" inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} {...control} />}
          </FormField>
        </SheetForm>
      )}
    </Section>
  );
}

/** A project's color: the swatches in a small row and the dot before its name. */
function AccentDemo() {
  const [hue, setHue] = useState<string | null>("teal");
  return (
    <Section title="Accent swatches and dot">
      <AccentSwatches label="Project color" value={hue} onChange={setHue} />
      <AccentSwatches label="Project color, small" value={hue} onChange={setHue} small />
      <div className="playground__row">
        {hue && <AccentDot hue={hue} />} Garden shed
      </div>
    </Section>
  );
}

/** A first load that takes a while, then its content. */
function SkeletonDemo() {
  const [loading, setLoading] = useState(false);
  const load = () => {
    setLoading(true);
    setTimeout(() => setLoading(false), 2000);
  };
  return (
    <Section title="Skeleton">
      <div className="playground__row">
        <button className="btn" disabled={loading} onClick={load}>
          Load Recipes
        </button>
        <span className="grow-text">Shows bars after 250 ms, the list after 2 s</span>
      </div>
      <div style={{ display: "flex", height: 120 }}>{loading ? <Skeleton lines={4} /> : <p>Tomato soup, Lentil stew, Pea risotto</p>}</div>
    </Section>
  );
}

/** The view parts, the form parts and the Settings glue, with made-up content. */
export function ViewsDemo() {
  return (
    <>
      <ViewPartsDemo />
      <FormDemo />
      <AccentDemo />
      <SkeletonDemo />
    </>
  );
}
