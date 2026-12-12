import { useCallback, useEffect, useState } from 'react';
import { clampMapHeight } from '../utils/routeLayout';

function readLayout(key) {
  const defaults = { height: clampMapHeight(450, globalThis.innerHeight || 900), listOpen: true };
  if (!key) return defaults;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    return { height: clampMapHeight(saved?.height, globalThis.innerHeight || 900), listOpen: typeof saved?.listOpen === 'boolean' ? saved.listOpen : true };
  } catch { return defaults; }
}

export function useMapWorkspace(name, userId, companyId) {
  const key = userId && companyId ? `rl-map-layout:${name}:${userId}:${companyId}` : null;
  const [layout, setLayout] = useState(() => readLayout(key));
  const [loadedKey, setLoadedKey] = useState(key);
  useEffect(() => { setLayout(readLayout(key)); setLoadedKey(key); }, [key]);
  useEffect(() => { try { if (key && loadedKey === key) localStorage.setItem(key, JSON.stringify(layout)); } catch { /* Browser storage unavailable; current layout still works. */ } }, [key, loadedKey, layout]);
  useEffect(() => {
    const onViewportResize = () => setLayout(previous => ({ ...previous, height: clampMapHeight(previous.height, globalThis.innerHeight || 900) }));
    globalThis.addEventListener?.('resize', onViewportResize);
    return () => globalThis.removeEventListener?.('resize', onViewportResize);
  }, []);
  const resize = useCallback(value => setLayout(previous => ({ ...previous, height: clampMapHeight(value, globalThis.innerHeight || 900) })), []);
  const toggleList = useCallback(() => setLayout(previous => ({ ...previous, listOpen: !previous.listOpen })), []);
  const reset = useCallback(() => setLayout({ height: clampMapHeight(450, globalThis.innerHeight || 900), listOpen: true }), []);
  return { ...layout, resize, toggleList, reset };
}
