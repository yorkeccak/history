import { useState } from 'react';

/**
 * True from the first time `open` is true. Lets a dialog mount on first open
 * and stay mounted afterwards, so its close animation still runs.
 */
export function useEverOpened(open: boolean) {
  const [everOpened, setEverOpened] = useState(open);
  if (open && !everOpened) setEverOpened(true);
  return everOpened || open;
}
