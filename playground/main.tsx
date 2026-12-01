import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

/** One section per `@burrow/ui` component, in both schemes, with made-up content (docs/testing.md). */
function Playground() {
  return (
    <main>
      <h1>Burrow Playground</h1>
      <p>No components yet. Each component that moves in adds its section here.</p>
    </main>
  );
}

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <Playground />
    </StrictMode>,
  );
