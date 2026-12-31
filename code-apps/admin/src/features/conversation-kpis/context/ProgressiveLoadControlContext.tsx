import {
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { ProgressiveLoadControlContext } from "./ProgressiveLoadControl";

/** Coordinates cancellation across all mounted progressive KPI queries. */
export function ProgressiveLoadControlProvider({
  children,
}: {
  children: ReactNode;
}) {
  const cancelHandlers = useRef(new Set<() => void>());
  const registerCancel = useCallback((cancel: () => void) => {
    cancelHandlers.current.add(cancel);
    return () => {
      cancelHandlers.current.delete(cancel);
    };
  }, []);
  const cancelAll = useCallback(() => {
    for (const cancel of cancelHandlers.current) cancel();
  }, []);
  const value = useMemo(
    () => ({ cancelAll, registerCancel }),
    [cancelAll, registerCancel],
  );

  return (
    <ProgressiveLoadControlContext.Provider value={value}>
      {children}
    </ProgressiveLoadControlContext.Provider>
  );
}
