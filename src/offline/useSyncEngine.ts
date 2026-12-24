import { useEffect, useRef, useSyncExternalStore } from 'react';
import { createSyncEngine, type SyncEngine, type SyncEngineOptions, type SyncState } from './syncEngine';

/**
 * Monta el motor de sync mientras el componente vive (úsalo una vez, en la raíz).
 * `options` se lee solo en el primer render: pasa un transporte estable.
 */
export function useSyncEngine(options: SyncEngineOptions): { state: SyncState; syncNow: () => Promise<void> } {
  const ref = useRef<SyncEngine | null>(null);
  ref.current ??= createSyncEngine(options);
  const engine = ref.current;

  useEffect(() => engine.start(), [engine]);

  const state = useSyncExternalStore(engine.subscribe, engine.getState, engine.getState);
  return { state, syncNow: engine.syncNow };
}
