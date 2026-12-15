import { useState } from "react";
import { MarkdownEditor, type MentionItem } from "../ui/src/markdown/index";

const PEOPLE: readonly MentionItem[] = [
  { label: "ada", detail: "Ada Example" },
  { label: "bo", detail: "Bo Sample" },
  { label: "cleo", detail: "Cleo Demo" },
];

const MENTIONS = { items: (query: string) => PEOPLE.filter((person) => person.label.startsWith(query.toLowerCase())) };

const START = `# Weekly notes

Some **bold**, some *italic* and \`code\`; a [link](https://example.com).

- [ ] Draft the plan
- [x] Book the room

> A quoted line.

Type @ for a mention; ⌘B, ⌘I, ⌘L format, ⌘K makes a link here.`;

export function MarkdownDemo() {
  const [text, setText] = useState(START);
  return (
    <section>
      <h2>Markdown editor</h2>
      <div className="playground__panel">
        <div className="playground__editor">
          <MarkdownEditor value={text} onChange={setText} label="Notes" placeholder="Write in Markdown…" keys={{ link: "Mod-k" }} mentions={MENTIONS} />
        </div>
        <button className="btn" onClick={() => setText(START)}>
          Reset text
        </button>
      </div>
    </section>
  );
}
