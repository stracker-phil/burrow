import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { PanelInput, PanelList, PanelOption, useFieldListKeys, type FieldListKeysOptions } from "../index";

interface Topic {
  id: string;
  title: string;
  archived?: boolean;
}

const TOPICS: Topic[] = [
  { id: "garden", title: "Garden plan" },
  { id: "kitchen", title: "Kitchen shelves" },
  { id: "attic", title: "Attic boxes", archived: true },
  { id: "garage", title: "Garage door" },
];

const idOf = (topic: Topic) => topic.id;
const isDisabled = (topic: Topic) => !!topic.archived;

type Extra = Partial<Omit<FieldListKeysOptions<Topic>, "rows" | "idOf">>;

/** A panel view as an app builds it: a field that keeps the keys over a list of rows. */
function TopicView({ rows = TOPICS, ...options }: { rows?: Topic[] } & Extra) {
  const keys = useFieldListKeys({ rows, idOf, isDisabled, ...options });
  return (
    <div>
      <PanelInput aria-label="Topic" onKeyDown={keys.onKeyDown} />
      <PanelList aria-label="Topics">
        {rows.map((row) => (
          <PanelOption key={row.id} selected={row === keys.active} aria-disabled={row.archived} onMouseMove={() => keys.highlight(row)}>
            {row.title}
          </PanelOption>
        ))}
      </PanelList>
      <output aria-label="Key moves">{keys.keyMoves}</output>
    </div>
  );
}

/** The view holds the highlight itself, as Daybook's lists keep it in their state. */
function HeldTopicView(options: Extra) {
  const [active, setActive] = useState<string | null>("kitchen");
  return (
    <div>
      <TopicView {...options} active={active} onHighlight={(row) => setActive(row?.id ?? null)} />
      <output aria-label="Held">{active ?? "none"}</output>
    </div>
  );
}

function FilteredView() {
  const [query, setQuery] = useState("");
  const rows = TOPICS.filter((topic) => topic.title.toLowerCase().includes(query));
  const keys = useFieldListKeys({ rows, idOf, isDisabled });
  return (
    <div>
      <PanelInput aria-label="Topic" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={keys.onKeyDown} />
      <PanelList aria-label="Topics">
        {rows.map((row) => (
          <PanelOption key={row.id} selected={row === keys.active}>
            {row.title}
          </PanelOption>
        ))}
      </PanelList>
    </div>
  );
}

const highlighted = () => screen.queryByRole("option", { selected: true })?.textContent ?? null;
const field = () => screen.getByRole("textbox", { name: "Topic" });

describe("useFieldListKeys", () => {
  it("highlights the first row and moves with the arrow keys while the field keeps the focus", async () => {
    const user = userEvent.setup();
    render(<TopicView />);
    expect(highlighted()).toBe("Garden plan");

    await user.keyboard("{ArrowDown}");

    expect(highlighted()).toBe("Kitchen shelves");
    expect(field()).toHaveFocus();
  });

  it("skips a disabled row both ways", async () => {
    const user = userEvent.setup();
    render(<TopicView />);

    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(highlighted()).toBe("Garage door");
    await user.keyboard("{ArrowUp}");

    expect(highlighted()).toBe("Kitchen shelves");
  });

  it("wraps at both ends", async () => {
    const user = userEvent.setup();
    render(<TopicView />);

    await user.keyboard("{ArrowUp}");
    expect(highlighted()).toBe("Garage door");
    await user.keyboard("{ArrowDown}");

    expect(highlighted()).toBe("Garden plan");
  });

  it("stops at the ends without wrap", async () => {
    const user = userEvent.setup();
    render(<TopicView wrap={false} />);

    await user.keyboard("{ArrowUp}");
    expect(highlighted()).toBe("Garden plan");
    await user.keyboard("{End}{ArrowDown}");

    expect(highlighted()).toBe("Garage door");
  });

  it("goes to the ends with Home and End and by a page with PageUp and PageDown", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, title: `Topic ${i}` }));
    render(<TopicView rows={many} pageSize={10} />);

    await user.keyboard("{PageDown}");
    expect(highlighted()).toBe("Topic 10");
    await user.keyboard("{End}");
    expect(highlighted()).toBe("Topic 29");
    await user.keyboard("{PageDown}");
    expect(highlighted()).toBe("Topic 29");
    await user.keyboard("{PageUp}");
    expect(highlighted()).toBe("Topic 19");
    await user.keyboard("{Home}");

    expect(highlighted()).toBe("Topic 0");
  });

  it("runs onEnter with the highlighted row once per press", async () => {
    const onEnter = vi.fn();
    const user = userEvent.setup();
    render(<TopicView onEnter={onEnter} />);
    await user.keyboard("{ArrowDown}");

    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.keyDown(field(), { key: "Enter", repeat: true });

    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(onEnter).toHaveBeenCalledWith(TOPICS[1], expect.objectContaining({ key: "Enter" }));
  });

  it("leaves keys with ⌘, ⌃ or ⌥ and keys that end a composition to the field", async () => {
    render(<TopicView />);

    fireEvent.keyDown(field(), { key: "ArrowDown", metaKey: true });
    fireEvent.keyDown(field(), { key: "ArrowDown", altKey: true });
    fireEvent.keyDown(field(), { key: "ArrowDown", isComposing: true });
    fireEvent.keyDown(field(), { key: "ArrowDown", keyCode: 229 });

    expect(highlighted()).toBe("Garden plan");
  });

  it("leaves a key the view already handled alone", async () => {
    render(<TopicView />);
    const event = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
    event.preventDefault();

    fireEvent(field(), event);

    expect(highlighted()).toBe("Garden plan");
  });

  it("highlights the row under the pointer, but never a disabled one", async () => {
    const user = userEvent.setup();
    render(<TopicView />);

    await user.hover(screen.getByRole("option", { name: "Garage door" }));
    expect(highlighted()).toBe("Garage door");
    await user.hover(screen.getByRole("option", { name: "Attic boxes" }));

    expect(highlighted()).toBe("Garage door");
  });

  it("counts key moves but not pointer highlights, for scrolling the row into view", async () => {
    const user = userEvent.setup();
    render(<TopicView />);

    await user.hover(screen.getByRole("option", { name: "Garage door" }));
    expect(screen.getByRole("status", { name: "Key moves" })).toHaveTextContent("0");
    await user.keyboard("{ArrowDown}{End}");

    expect(screen.getByRole("status", { name: "Key moves" })).toHaveTextContent("2");
  });

  it("starts over at the first row when other rows show", async () => {
    const user = userEvent.setup();
    render(<FilteredView />);
    await user.click(field());
    await user.keyboard("{ArrowDown}");

    await user.keyboard("ga");

    expect(highlighted()).toBe("Garden plan");
  });

  it("moves a highlight the view holds itself", async () => {
    const user = userEvent.setup();
    render(<HeldTopicView />);
    expect(highlighted()).toBe("Kitchen shelves");

    await user.keyboard("{ArrowDown}");

    expect(highlighted()).toBe("Garage door");
    expect(screen.getByRole("status", { name: "Held" })).toHaveTextContent("garage");
  });

  describe("with allowNone, as an address bar", () => {
    it("starts with no row and comes back to none past either end", async () => {
      const user = userEvent.setup();
      render(<TopicView allowNone />);
      expect(highlighted()).toBeNull();

      await user.keyboard("{ArrowDown}");
      expect(highlighted()).toBe("Garden plan");
      await user.keyboard("{ArrowUp}");
      expect(highlighted()).toBeNull();
      await user.keyboard("{ArrowUp}");

      expect(highlighted()).toBe("Garage door");
    });

    it("runs onEnter with null for the field's own text", async () => {
      const onEnter = vi.fn();
      render(<TopicView allowNone onEnter={onEnter} />);

      fireEvent.keyDown(field(), { key: "Enter" });

      expect(onEnter).toHaveBeenCalledWith(null, expect.anything());
    });
  });
});
