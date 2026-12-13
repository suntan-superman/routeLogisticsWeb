import { useEffect, useState } from 'react';

const prefix = 'rl-screen-v1';
const storageKey = (scope, screen) => `${prefix}:${scope}:${screen}`;

function restore(scope, screen, defaults, validate) {
  if (!scope || scope === ':' || typeof window === 'undefined') return defaults;
  try {
    const stored = JSON.parse(window.localStorage.getItem(storageKey(scope, screen)) || 'null');
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return defaults;
    return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => {
      const candidate = stored[key];
      return [key, validate?.[key] ? validate[key](candidate) ? candidate : fallback : typeof candidate === typeof fallback && (typeof candidate !== 'string' || candidate.length <= 120) ? candidate : fallback];
    }));
  } catch { return defaults; }
}

export function useScopedScreenPreferences(scope, screen, defaults, validate) {
  const [record, setRecord] = useState(() => ({ scope, screen, value: restore(scope, screen, defaults, validate) }));
  const value = record.scope === scope && record.screen === screen ? record.value : restore(scope, screen, defaults, validate);
  useEffect(() => {
    if (record.scope !== scope || record.screen !== screen) setRecord({ scope, screen, value });
  }, [scope, screen, record.scope, record.screen, value]);
  useEffect(() => {
    if (!scope || scope === ':' || record.scope !== scope || record.screen !== screen) return;
    try { window.localStorage.setItem(storageKey(scope, screen), JSON.stringify(value)); } catch { /* Preferences remain usable for this session. */ }
  }, [scope, screen, record.scope, record.screen, value]);
  const update = patch => setRecord(previous => { const before = previous.scope === scope && previous.screen === screen ? previous.value : value; return { scope, screen, value: { ...before, ...(typeof patch === 'function' ? patch(before) : patch) } }; });
  const reset = () => { if (scope) { try { window.localStorage.removeItem(storageKey(scope, screen)); } catch { /* Local-only preferences may be unavailable. */ } } setRecord({ scope, screen, value: defaults }); };
  return [value, update, reset];
}
