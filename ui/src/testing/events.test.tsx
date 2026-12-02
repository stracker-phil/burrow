import { render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { createEventHub } from "./index";

interface Payloads {
  "bulb-planted": { name: string };
  "season-changed": string;
}

describe("createEventHub", () => {
  describe("listen and emit", () => {
    it("resolves listen to an unlisten function", async () => {
      const hub = createEventHub<Payloads>();

      const unlisten = await hub.listen("season-changed", () => {});

      expect(unlisten).toBeTypeOf("function");
    });

    it("hands the payload to every handler of that event", async () => {
      const hub = createEventHub<Payloads>();
      const first = vi.fn();
      const second = vi.fn();
      await hub.listen("bulb-planted", first);
      await hub.listen("bulb-planted", second);

      hub.emit("bulb-planted", { name: "tulip" });

      expect(first).toHaveBeenCalledWith({ name: "tulip" });
      expect(second).toHaveBeenCalledWith({ name: "tulip" });
    });

    it("leaves handlers of other events alone", async () => {
      const hub = createEventHub<Payloads>();
      const other = vi.fn();
      await hub.listen("season-changed", other);

      hub.emit("bulb-planted", { name: "tulip" });

      expect(other).not.toHaveBeenCalled();
    });

    it("stops calling a handler after its unlisten", async () => {
      const hub = createEventHub<Payloads>();
      const handler = vi.fn();
      const unlisten = await hub.listen("season-changed", handler);

      unlisten();
      hub.emit("season-changed", "autumn");

      expect(handler).not.toHaveBeenCalled();
    });

    it("calls the same function twice when it is registered twice, and each unlisten removes one", async () => {
      const hub = createEventHub<Payloads>();
      const received: string[] = [];
      const handler = (season: string) => received.push(season);
      const unlistenFirst = await hub.listen("season-changed", handler);
      await hub.listen("season-changed", handler);

      hub.emit("season-changed", "spring");
      unlistenFirst();
      hub.emit("season-changed", "summer");

      expect(received).toEqual(["spring", "spring", "summer"]);
    });

    it("lets every other handler run when one unlistens during the emit", async () => {
      const hub = createEventHub<Payloads>();
      const received: string[] = [];
      const unlistenFirst = await hub.listen("season-changed", () => {
        received.push("first");
        unlistenFirst();
      });
      await hub.listen("season-changed", () => received.push("second"));
      await hub.listen("season-changed", () => received.push("third"));

      hub.emit("season-changed", "winter");
      hub.emit("season-changed", "winter");

      expect(received).toEqual(["first", "second", "third", "second", "third"]);
    });
  });

  describe("on", () => {
    it("gives an onX function that receives the payloads of that event", async () => {
      const hub = createEventHub<Payloads>();
      const onBulbPlanted = hub.on("bulb-planted");
      const handler = vi.fn();
      await onBulbPlanted(handler);

      hub.emit("bulb-planted", { name: "crocus" });
      hub.emit("season-changed", "spring");

      expect(handler.mock.calls).toEqual([[{ name: "crocus" }]]);
    });

    it("resolves to an unlisten that stops the handler", async () => {
      const hub = createEventHub<Payloads>();
      const handler = vi.fn();
      const unlisten = await hub.on("season-changed")(handler);

      unlisten();
      hub.emit("season-changed", "autumn");

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe("listening", () => {
    it("counts the handlers an event has right now", async () => {
      const hub = createEventHub<Payloads>();
      expect(hub.listening("season-changed")).toBe(0);

      const unlisten = await hub.listen("season-changed", () => {});
      await hub.on("season-changed")(() => {});
      await hub.listen("bulb-planted", () => {});
      expect(hub.listening("season-changed")).toBe(2);

      unlisten();
      expect(hub.listening("season-changed")).toBe(1);
    });
  });

  describe("in a React component", () => {
    it("shows the state a handler set right after emit, without awaiting", async () => {
      const hub = createEventHub<Payloads>();
      function Season() {
        const [season, setSeason] = useState("none yet");
        useEffect(() => {
          const subscribed = hub.listen("season-changed", setSeason);
          return () => void subscribed.then((unlisten) => unlisten());
        }, []);
        return <p>Season: {season}</p>;
      }
      render(<Season />);
      await screen.findByText("Season: none yet");
      await vi.waitFor(() => expect(hub.listening("season-changed")).toBe(1));

      hub.emit("season-changed", "autumn");

      expect(screen.getByText("Season: autumn")).toBeInTheDocument();
    });
  });
});
