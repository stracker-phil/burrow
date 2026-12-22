// Hovers every control of the playground and clicks it twice in headless Chrome, in both schemes, and lists
// what moved beside it (.claude/rules/stable-controls.md). Usage: bun run check:playground [screenshot folder]
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { movedControls, type Boxes } from "./moved";

const PLAYGROUND = "http://localhost:1430/";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const shots = process.argv[2] ?? mkdtempSync(join(tmpdir(), "burrow-playground-"));
mkdirSync(shots, { recursive: true });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until<T>(what: string, probe: () => Promise<T | undefined>): Promise<T> {
  for (let i = 0; i < 60; i++) {
    const value = await probe().catch(() => undefined);
    if (value !== undefined) return value;
    await sleep(250);
  }
  throw new Error(`${what} did not start`);
}

const started: ChildProcess[] = [];
const playgroundUp = () => fetch(PLAYGROUND).then((r) => (r.ok ? true : undefined));
if (!(await playgroundUp().catch(() => undefined))) started.push(spawn("bun", ["run", "playground"], { stdio: "ignore" }));
await until("The playground", playgroundUp);

const profile = mkdtempSync(join(tmpdir(), "burrow-chrome-"));
started.push(spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" }));
const portFile = join(profile, "DevToolsActivePort");
const port = await until("Chrome", async () => (existsSync(portFile) ? readFileSync(portFile, "utf8").split("\n")[0] : undefined));
const targets: { type: string; webSocketDebuggerUrl: string }[] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();

const socket = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl);
await new Promise((resolve) => (socket.onopen = resolve));
let lastId = 0;
const replies = new Map<number, (result: any) => void>();
const consoleErrors = new Set<string>();
socket.onmessage = (event) => {
  const message = JSON.parse(String(event.data));
  replies.get(message.id)?.(message.result);
  if (message.method === "Runtime.exceptionThrown") consoleErrors.add(message.params.exceptionDetails.exception?.description ?? "");
  if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error")
    consoleErrors.add(message.params.args.map((a: any) => a.description ?? a.value).filter((text: unknown) => !String(text).startsWith("%")).join(" "));
};
const send = (method: string, params: object = {}) =>
  new Promise<any>((resolve) => {
    replies.set(++lastId, resolve);
    socket.send(JSON.stringify({ id: lastId, method, params }));
  });
const evaluate = async (expression: string) => (await send("Runtime.evaluate", { expression, returnByValue: true })).result?.value;

async function screenshot(name: string) {
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(shots, `${name}.png`), Buffer.from(data, "base64"));
}
async function hover({ x, y }: { x: number; y: number }) {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
}
async function click({ x, y }: { x: number; y: number }) {
  await hover({ x, y });
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
}

const OVERLAY_OPEN = `!!document.querySelector('[role=dialog], [role=menu], dialog[open]')`;
const TAG_CONTROLS = `(() => {
  const controls = [...document.querySelectorAll('section :is(button, input, [role=switch], [role=tab], [role=radio])')]
    .filter((e) => !e.closest('[role=dialog], [role=menu]'));
  controls.forEach((e, i) => e.setAttribute('data-probe', i));
  return controls.length;
})()`;
const BOXES = `Object.fromEntries([...document.querySelectorAll('[data-probe]')].map((e) => {
  const r = e.getBoundingClientRect();
  let x = r.x, y = r.y;
  for (let p = e.parentElement; p; p = p.parentElement) { x += p.scrollLeft; y += p.scrollTop; }
  return [e.dataset.probe, [x, y, r.width, r.height].map(Math.round).join(',')];
}))`;
const scrollToControl = (probe: number) => `(() => {
  const e = document.querySelector('[data-probe="${probe}"]');
  if (!e) return null;
  e.scrollIntoView({ block: 'center', behavior: 'instant' });
  const r = e.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, disabled: e.disabled,
    name: (e.getAttribute('aria-label') || e.textContent || e.placeholder || e.type).trim().slice(0, 40),
    section: e.closest('section').querySelector('h2')?.textContent ?? '' };
})()`;

async function closeOverlays() {
  for (let i = 0; i < 3 && (await evaluate(OVERLAY_OPEN)); i++) {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(300);
  }
}

/** Hovers a control and returns what moved while the pointer rests on it; hover may change color only. */
async function checkHover(probe: number, scheme: string): Promise<string[]> {
  await hover({ x: 0, y: 0 });
  const target = await evaluate(scrollToControl(probe));
  if (!target) return [];
  await sleep(250);
  const before: Boxes = await evaluate(BOXES);
  await hover(target);
  await sleep(350);
  const moved = movedControls(before, await evaluate(BOXES));
  if (moved.length) await screenshot(`${scheme}-${probe}-hover`);
  await hover({ x: 0, y: 0 });
  return moved;
}

/** Clicks a control twice and returns what moved, or that the first click replaced it. */
async function checkControl(probe: number, scheme: string): Promise<Set<string>> {
  const before: Boxes = await evaluate(BOXES);
  const changes = new Set<string>();
  for (const round of [1, 2]) {
    const target = await evaluate(scrollToControl(probe));
    if (!target) return changes.add("replaced by the first click");
    await click(target);
    await sleep(350);
    if (round === 1 && (await evaluate(OVERLAY_OPEN))) await screenshot(`${scheme}-${probe}`);
    for (const change of movedControls(before, await evaluate(BOXES))) changes.add(change);
    await closeOverlays();
  }
  return changes;
}

const report: string[] = [];
try {
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.enable");
  await send("Page.navigate", { url: PLAYGROUND });
  await sleep(2500);
  for (const scheme of ["light", "dark"]) {
    await evaluate(`document.documentElement.dataset.scheme = '${scheme}'`);
    const count: number = await evaluate(TAG_CONTROLS);
    report.push(`${scheme}: ${count} controls`);
    for (let probe = 0; probe < count; probe++) {
      const control = await evaluate(scrollToControl(probe));
      if (!control || control.disabled) continue;
      const hovered = await checkHover(probe, scheme);
      if (hovered.length) report.push(`  [${control.section}] ${control.name} (#${probe}) on hover: ${hovered.slice(0, 4).join("; ")}`);
      const changes = await checkControl(probe, scheme);
      if (changes.size) report.push(`  [${control.section}] ${control.name} (#${probe}): ${[...changes].slice(0, 4).join("; ")}`);
    }
    await screenshot(`page-${scheme}`);
  }
} finally {
  socket.close();
  for (const child of started) child.kill();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
report.push(consoleErrors.size ? `Console errors:\n  ${[...consoleErrors].map((e) => e.split("\n")[0]).join("\n  ")}` : "No console errors");
report.push(`Screenshots: ${shots}`);
console.log(report.join("\n"));
