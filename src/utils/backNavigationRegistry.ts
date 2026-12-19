/**
 * LIFO registry allowing overlays (image lightbox, modals, drawers) to intercept
 * mobile hardware Back button presses before falling back to SPA history or app exit.
 */
type BackHandler = () => boolean;

const handlers: Array<{ id: number; fn: BackHandler }> = [];
let nextId = 1;

export function registerBackHandler(fn: BackHandler): () => void {
  const id = nextId++;
  handlers.push({ id, fn });
  return () => {
    const idx = handlers.findIndex(item => item.id === id);
    if (idx >= 0) handlers.splice(idx, 1);
  };
}

export function invokeTopBackHandler(): boolean {
  for (let i = handlers.length - 1; i >= 0; i--) {
    try {
      if (handlers[i].fn()) return true;
    } catch {
      // Ignore individual handler failures and continue unwinding
    }
  }
  return false;
}

export function getRegisteredBackHandlerCount(): number {
  return handlers.length;
}
