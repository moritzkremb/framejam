import { useSyncExternalStore } from "react";

function subscribeFullscreen(onChange: () => void) {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}

/** Body portals disappear outside the fullscreen subtree. Follow it even while an overlay is open. */
export function useFullscreenContainer() {
  return useSyncExternalStore(subscribeFullscreen, () => document.fullscreenElement ?? undefined, () => undefined);
}

