// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import { EXPANDABLE_TEXT_LIMIT, ExpandableText } from "../components/shared";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

describe("ExpandableText (disclosure pattern)", () => {
  it("is a native button with aria-expanded and aria-controls pointing at the text it shows and hides", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    const text = `${"word ".repeat(Math.ceil(EXPANDABLE_TEXT_LIMIT / 5) + 10)}end`;
    act(() => r.render(<FluentProvider theme={webLightTheme}><ExpandableText text={text} /></FluentProvider>));

    const button = host.querySelector("button") as HTMLButtonElement;
    expect(button.textContent).toBe("Show more");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    const controlled = document.getElementById(button.getAttribute("aria-controls") ?? "");
    expect(controlled?.textContent?.endsWith("…")).toBe(true);

    act(() => button.click());
    expect(button.textContent).toBe("Show less");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(controlled?.textContent).toBe(text);
  });

  it("shows short text without a button", () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(<FluentProvider theme={webLightTheme}><ExpandableText text="Short prompt" /></FluentProvider>));
    expect(host.querySelector("button")).toBeNull();
    expect(host.textContent).toBe("Short prompt");
  });
});
