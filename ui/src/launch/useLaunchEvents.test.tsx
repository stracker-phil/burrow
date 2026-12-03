import { StrictMode } from "react";
import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useLaunchEvents, type LaunchEventsOptions } from "./../index";

function Harness(props: LaunchEventsOptions<string>) {
  useLaunchEvents(props);
  return null;
}

function fakeBus() {
  const handlers: ((event: string) => void)[] = [];
  const stop = vi.fn();
  const listen = vi.fn((handler: (event: string) => void) => {
    handlers.push(handler);
    return Promise.resolve(stop);
  });
  return { listen, stop, emit: (event: string) => handlers.forEach((handler) => handler(event)) };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("useLaunchEvents", () => {
  it("asks for the held events only after listening has started", async () => {
    let startListening: (stop: () => void) => void = () => {};
    const listen = () => new Promise<() => void>((resolve) => (startListening = resolve));
    const ready = vi.fn(() => Promise.resolve());
    render(<Harness listen={listen} ready={ready} handle={() => {}} onError={() => {}} />);
    await flush();
    expect(ready).not.toHaveBeenCalled();
    startListening(() => {});
    await waitFor(() => expect(ready).toHaveBeenCalled());
  });

  it("handles events one after another, in order", async () => {
    const bus = fakeBus();
    const log: string[] = [];
    const handle = async (event: string) => {
      log.push(`start ${event}`);
      if (event === "first") await new Promise((resolve) => setTimeout(resolve, 30));
      log.push(`end ${event}`);
    };
    render(<Harness listen={bus.listen} ready={() => Promise.resolve()} handle={handle} onError={() => {}} />);
    await waitFor(() => expect(bus.listen).toHaveBeenCalled());
    bus.emit("first");
    bus.emit("second");
    await waitFor(() => expect(log).toHaveLength(4));
    expect(log).toEqual(["start first", "end first", "start second", "end second"]);
  });

  it("reports a failed handler and still handles later events", async () => {
    const bus = fakeBus();
    const handled: string[] = [];
    const onError = vi.fn();
    const handle = (event: string) => {
      if (event === "broken") return Promise.reject(new Error("bad link"));
      handled.push(event);
      return undefined;
    };
    render(<Harness listen={bus.listen} ready={() => Promise.resolve()} handle={handle} onError={onError} />);
    await waitFor(() => expect(bus.listen).toHaveBeenCalled());
    bus.emit("broken");
    bus.emit("later");
    await waitFor(() => expect(handled).toEqual(["later"]));
    expect(onError).toHaveBeenCalledWith(new Error("bad link"), "handle");
  });

  it("reports a handler that throws as a handle failure", async () => {
    const bus = fakeBus();
    const onError = vi.fn();
    const handle = () => {
      throw new Error("bad scheme");
    };
    render(<Harness listen={bus.listen} ready={() => Promise.resolve()} handle={handle} onError={onError} />);
    await waitFor(() => expect(bus.listen).toHaveBeenCalled());
    bus.emit("broken");
    await waitFor(() => expect(onError).toHaveBeenCalledWith(new Error("bad scheme"), "handle"));
  });

  it("stops listening on unmount and ignores events after it", async () => {
    const bus = fakeBus();
    const handle = vi.fn();
    const { unmount } = render(<Harness listen={bus.listen} ready={() => Promise.resolve()} handle={handle} onError={() => {}} />);
    await waitFor(() => expect(bus.listen).toHaveBeenCalled());
    unmount();
    await waitFor(() => expect(bus.stop).toHaveBeenCalled());
    bus.emit("late");
    await flush();
    expect(handle).not.toHaveBeenCalled();
  });

  it("asks for the held events once and handles each event once in StrictMode", async () => {
    const bus = fakeBus();
    const ready = vi.fn(() => Promise.resolve());
    const handled: string[] = [];
    render(
      <StrictMode>
        <Harness listen={bus.listen} ready={ready} handle={(event) => void handled.push(event)} onError={() => {}} />
      </StrictMode>,
    );
    await waitFor(() => expect(ready).toHaveBeenCalled());
    await flush();
    bus.emit("open-board");
    await waitFor(() => expect(handled).toEqual(["open-board"]));
    await flush();
    expect(handled).toEqual(["open-board"]);
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it("reports a failed listen", async () => {
    const onError = vi.fn();
    const ready = vi.fn(() => Promise.resolve());
    render(<Harness listen={() => Promise.reject(new Error("no channel"))} ready={ready} handle={() => {}} onError={onError} />);
    await waitFor(() => expect(onError).toHaveBeenCalledWith(new Error("no channel"), "listen"));
    expect(ready).not.toHaveBeenCalled();
  });

  it("reports a failed ready", async () => {
    const bus = fakeBus();
    const onError = vi.fn();
    render(<Harness listen={bus.listen} ready={() => Promise.reject(new Error("queue gone"))} handle={() => {}} onError={onError} />);
    await waitFor(() => expect(onError).toHaveBeenCalledWith(new Error("queue gone"), "ready"));
  });

  it("uses the latest handle after a re-render", async () => {
    const bus = fakeBus();
    const ready = () => Promise.resolve();
    const oldHandle = vi.fn();
    const newHandle = vi.fn();
    const { rerender } = render(<Harness listen={bus.listen} ready={ready} handle={oldHandle} onError={() => {}} />);
    await waitFor(() => expect(bus.listen).toHaveBeenCalled());
    rerender(<Harness listen={bus.listen} ready={ready} handle={newHandle} onError={() => {}} />);
    bus.emit("open-board");
    await waitFor(() => expect(newHandle).toHaveBeenCalledWith("open-board"));
    expect(oldHandle).not.toHaveBeenCalled();
  });
});
