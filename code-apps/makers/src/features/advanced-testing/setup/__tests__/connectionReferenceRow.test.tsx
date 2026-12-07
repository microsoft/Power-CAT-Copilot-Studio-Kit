// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FluentProvider, webLightTheme } from "@fluentui/react-components";
import type { AvailableConnection, ConnectionReferenceSlot } from "../contracts/types";

const myConnection: AvailableConnection = {
  name: "shared-commondataser-aaaaaaaa-0000-4000-8000-000000000001", normalizedId: "aaaaaaaa000040008000000000000001",
  displayName: "My Dataverse", status: "Connected", createdBy: "Me", apiId: "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps",
  createdTime: "2026-11-01T00:00:00Z",
} as AvailableConnection;

const mutation = { mutate: vi.fn(), isPending: false, isSuccess: false, isError: false, error: null as Error | null };

vi.mock("../hooks/useConnectionReferences", () => ({
  useAvailableConnections: () => ({ data: { connections: [myConnection], error: null }, isLoading: false, isSuccess: true, isFetching: false, refetch: vi.fn() }),
  useMapConnectionMutation: () => mutation,
}));

vi.mock("../../../../generated/services/MicrosoftDataverseService", () => ({ MicrosoftDataverseService: {} }));
vi.mock("../../../../generated/services/PowerAppsforMakersService", () => ({ PowerAppsforMakersService: {} }));

const { ConnectionReferenceRow } = await import("../components/ConnectionReferenceRow");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => {
  Object.assign(mutation, { isPending: false, isSuccess: false, isError: false, error: null });
  mutation.mutate.mockReset();
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function render(connectionId: string | null) {
  const slot = {
    definition: { logicalName: "cat_CopilotStudioAcceleratorDataverse", displayName: "Copilot Studio Kit - Dataverse", connectorId: "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps" },
    record: { id: "cr1", displayName: "Copilot Studio Kit - Dataverse", logicalName: "cat_CopilotStudioAcceleratorDataverse", connectorId: "shared_commondataserviceforapps", connectionId, isActive: true },
  } as ConnectionReferenceSlot;
  host = document.createElement("div");
  document.body.appendChild(host);
  const r = createRoot(host);
  root = r;
  element = () => <FluentProvider theme={webLightTheme}><ConnectionReferenceRow slot={slot} environmentId="env-1" enabled /></FluentProvider>;
  act(() => r.render(element!()));
  return host.querySelector<HTMLButtonElement>("button[role='combobox']");
}

let element: (() => ReactElement) | null = null;
const rerender = () => act(() => root!.render(element!()));

describe("ConnectionReferenceRow", () => {
  it("lets any user replace a connection that another user set up, without an info icon", () => {
    const picker = render("bbbbbbbb000040008000000000000002");
    expect(picker?.textContent).toBe("Set up by another user");
    expect(picker?.disabled).toBe(false);
    expect(picker?.getAttribute("aria-disabled")).not.toBe("true");
    expect(host?.querySelector("[aria-label='Connection already set up']")).toBeNull();
  });

  it("shows the user's own mapped connection with the green check", () => {
    const picker = render("aaaaaaaa000040008000000000000001");
    expect(picker?.textContent).toBe("My Dataverse");
    expect(host?.querySelector("[aria-label='Connection mapped']")).not.toBeNull();
  });

  it("matches a connection stored under its prefixed name (older connections)", () => {
    const picker = render(myConnection.name);
    expect(picker?.textContent).toBe("My Dataverse");
  });

  it("shows a failed save as an error, not as another admin's change", () => {
    render("bbbbbbbb000040008000000000000002");
    const picker = host!.querySelector<HTMLButtonElement>("button[role='combobox']")!;
    act(() => picker.click());
    const option = document.querySelector<HTMLElement>("[role='option']")!;
    act(() => option.click());
    expect(mutation.mutate).toHaveBeenCalledWith({ connectionReferenceId: "cr1", connectionName: myConnection.name });
    Object.assign(mutation, { isError: true, error: new Error("Connection not found") });
    rerender();
    expect(host?.querySelector("[aria-label='Mapping failed']")).not.toBeNull();
    expect(host?.textContent).not.toContain("Concurrent update detected");
  });
});
