# Stable controls

Every component follows the family's stable-controls rule (`plugin/skills/app-blueprint/references/ux.md`,
catalog `motion-and-stable-controls`):

- A click never changes what is under the cursor; clicking the same spot again does the same thing again.
- Lists and pickers keep their order while open; toggling an item changes only its box or switch.
- Hovering never moves anything: hover changes color only, never layout, scroll position or order.
- Toggles keep their size (state by color, not by an added icon); optional buttons keep their slot.
- What appears fades in; what moves glides; folding into "…" follows the window width only.

Before finishing a UI change, run `bun run check:playground`: it clicks every control of the playground twice
in both schemes and lists what moved beside it.
