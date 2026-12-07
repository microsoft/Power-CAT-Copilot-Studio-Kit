// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { TruncatedText } from "../components/shared";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Layout: an attached span is wider than its box (truncated); a detached one measures 0, as in a browser.
const callbacks: (() => void)[] = [];
class FakeResizeObserver {
  constructor(private readonly callback: () => void) {}
  observe() { callbacks.push(this.callback); }
  disconnect() { /* kept: a stale observer must not change the result */ }
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) { return this.isConnected ? 500 : 0; });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.isConnected ? 200 : 0; });
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  callbacks.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("TruncatedText", () => {
  it("shows the full text in a tooltip when it's cut off, also after the size is checked again", () => {
    const name = "Analyzing EndUserAuthentication-Copilot Studio Agent";
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(<FluentProvider theme={webLightTheme}><TruncatedText text={name} /></FluentProvider>));
    // Resize checks after the first render (the dialog opening) must keep it truncated.
    act(() => callbacks.forEach((check) => check()));

    const span = host.querySelector<HTMLSpanElement>("span[tabindex='0']");
    expect(span?.textContent).toBe(name);
    act(() => span!.focus());
    act(() => { vi.advanceTimersByTime(1000); });
    expect(document.querySelector("[role='tooltip']")?.textContent).toBe(name);
  });
});
