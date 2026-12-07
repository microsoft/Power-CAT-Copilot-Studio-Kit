import { useSyncExternalStore } from "react";

/**
 * Agent configurations whose Test connection passed in this browser session, kept in session storage like the followed
 * runs: their Test connection stays disabled and Start run doesn't wait for another test until the session ends. Only
 * the configurations' ids are kept, never their details. A configuration changed outside this app (in the model-driven
 * app) during the session isn't tested again.
 */
const STORAGE_KEY = "copilotStudioKit.responseAnalyzer.testedConnections";
/** Configurations recorded while session storage can't be written (privacy settings): kept until the page reloads. */
const inMemory = new Set<string>();
const listeners = new Set<() => void>();

const normalize = (configId: string) => configId.trim().toLowerCase();

function readStored(): string[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Whether Test connection passed for this agent configuration (as saved) in this browser session. */
export function isConnectionTested(configId: string | null | undefined): boolean {
  if (!configId) return false;
  const id = normalize(configId);
  return inMemory.has(id) || readStored().includes(id);
}

/** Records that Test connection passed for this agent configuration (as saved), for the rest of the session. */
export function markConnectionTested(configId: string | null | undefined): void {
  if (!configId || isConnectionTested(configId)) return;
  const id = normalize(configId);
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...readStored(), id]));
  } catch {
    inMemory.add(id);
  }
  listeners.forEach((notify) => notify());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** {@link isConnectionTested}, re-rendering when a test passes anywhere in the app (the run page or the configuration panel). */
export function useConnectionTested(configId: string | null | undefined): boolean {
  return useSyncExternalStore(subscribe, () => isConnectionTested(configId), () => false);
}
