const PREFIX = 'rl:daily-routes-layout:v1';

export function routeLayoutKey(userId, companyId) {
  return userId && companyId ? `${PREFIX}:${encodeURIComponent(userId)}:${encodeURIComponent(companyId)}` : null;
}

export function mapHeightBounds(viewportHeight) {
  const height = Number.isFinite(viewportHeight) ? viewportHeight : 800;
  return { min: 280, max: Math.max(280, Math.min(900, Math.round(height * 0.85))) };
}

export function clampMapHeight(value, viewportHeight) {
  const { min, max } = mapHeightBounds(viewportHeight);
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : Math.min(max, 450);
}

export function readRouteLayout(storage, key, viewportHeight) {
  const defaults = { listExpanded: true, mapHeight: clampMapHeight(450, viewportHeight) };
  if (!key || !storage) return defaults;
  try {
    const saved = JSON.parse(storage.getItem(key));
    return {
      listExpanded: typeof saved?.listExpanded === 'boolean' ? saved.listExpanded : defaults.listExpanded,
      mapHeight: clampMapHeight(saved?.mapHeight, viewportHeight),
    };
  } catch { return defaults; }
}
