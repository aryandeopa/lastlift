import { checked, type Setup } from '../game/setup';

const KEY = 'last-lift-settings';

export interface Settings {
  /** Replaces shaking and dipping lights with a plain fade. */
  calm: boolean;
  muted: boolean;
  /** Has been through the opening, or skipped it. */
  knowsStory: boolean;
  /** Shows the controls for testing. */
  dev: boolean;
  setup: Setup;
}

export function loadSettings(): Settings {
  const defaults: Settings = { calm: matchMedia('(prefers-reduced-motion: reduce)').matches, muted: false, knowsStory: false, dev: false, setup: checked(null) };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      calm: typeof saved.calm === 'boolean' ? saved.calm : defaults.calm,
      muted: typeof saved.muted === 'boolean' ? saved.muted : defaults.muted,
      knowsStory: saved.knowsStory === true,
      dev: saved.dev === true,
      setup: checked(saved.setup),
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(s: Settings) {
  // Private windows can refuse storage. The choice still holds until the page closes.
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nothing to do */ }
}
