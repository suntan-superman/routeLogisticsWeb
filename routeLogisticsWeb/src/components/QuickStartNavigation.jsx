import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import SelectControl from './SelectControl';

const defaults = {
  owner: ['/', '/dispatch', '/customers', '/estimates', '/invoices', '/reports'],
  admin: ['/', '/dispatch', '/customers', '/estimates', '/invoices', '/reports'],
  manager: ['/', '/dispatch', '/jobs', '/calendar', '/customers', '/team-locations'],
};
const read = (key, allowed, fallback) => {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    if (!value || !Array.isArray(value.paths)) return fallback;
    return { collapsed: value.collapsed === true, paths: [...new Set(value.paths.filter(path => typeof path === 'string' && allowed.includes(path)))].slice(0, 8) };
  } catch { return fallback; }
};

export default function QuickStartNavigation({ items, role, userId, companyId, onNavigate }) {
  const location = useLocation();
  const key = `rl-quick-start:${userId}:${companyId || 'personal'}`;
  const allowed = items.map(item => item.href);
  const allowedKey = allowed.join('|');
  const fallback = { collapsed: false, paths: (defaults[role] || ['/','/jobs','/calendar']).filter(path => allowed.includes(path)) };
  const [preferences, setPreferences] = useState(() => read(key, allowed, fallback));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    const currentPaths = allowedKey.split('|');
    setPreferences(read(key, currentPaths, { collapsed: false, paths: (defaults[role] || ['/','/jobs','/calendar']).filter(path => currentPaths.includes(path)) }));
    setEditing(false);
  }, [key, role, allowedKey]);
  const update = next => { setPreferences(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* The current session remains usable when browser storage is blocked. */ } };
  const paths = preferences.paths.filter(path => allowed.includes(path));
  const move = (path, delta) => {
    const next = [...paths], index = next.indexOf(path), target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    update({ ...preferences, paths: next });
  };
  return <section aria-label="Quick Start" className="border-b border-gray-200 px-3 py-3">
    <div className="flex items-center justify-between gap-2 px-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
      <button type="button" aria-expanded={!preferences.collapsed} onClick={() => update({ ...preferences, collapsed: !preferences.collapsed })}>Quick Start {preferences.collapsed ? '▸' : '▾'}</button>
      <button type="button" className="text-primary-700 underline" onClick={() => { if (preferences.collapsed) update({ ...preferences, collapsed: false }); setEditing(value => !value); }}>{editing ? 'Done' : 'Edit'}</button>
    </div>
    {!preferences.collapsed && <div className="mt-2 space-y-1">
      {paths.map(path => {
        const item = items.find(entry => entry.href === path);
        if (!item) return null;
        const Icon = item.icon;
        return <div key={path} className={`min-w-0 ${editing ? 'flex items-center gap-1' : ''}`}>
          <Link to={path} onClick={onNavigate} aria-current={location.pathname === path ? 'page' : undefined} className={`flex min-w-0 items-center gap-2 rounded-md px-2 py-2 ${editing ? 'min-h-10 flex-1 text-xs leading-tight' : 'text-sm'} ${location.pathname === path ? 'bg-primary-100 font-semibold text-primary-800' : 'text-gray-700 hover:bg-gray-100'}`}>{!editing && <Icon className="h-4 w-4 shrink-0" />}<span className="min-w-0 whitespace-normal break-normal">{item.name}</span></Link>
          {editing && <div className="flex shrink-0 gap-0.5" aria-label={`Edit ${item.name} shortcut`}><button type="button" title={`Move ${item.name} up`} className="flex h-10 w-8 items-center justify-center rounded hover:bg-gray-100 disabled:opacity-40" aria-label={`Move ${item.name} up`} disabled={paths.indexOf(path) === 0} onClick={() => move(path, -1)}>↑</button><button type="button" title={`Move ${item.name} down`} className="flex h-10 w-8 items-center justify-center rounded hover:bg-gray-100 disabled:opacity-40" aria-label={`Move ${item.name} down`} disabled={paths.indexOf(path) === paths.length - 1} onClick={() => move(path, 1)}>↓</button><button type="button" title={`Remove ${item.name}`} className="flex h-10 w-8 items-center justify-center rounded text-red-700 hover:bg-red-50" aria-label={`Remove ${item.name}`} onClick={() => update({ ...preferences, paths: paths.filter(value => value !== path) })}>×</button></div>}
        </div>;
      })}
      {editing && <label className="block px-2 text-xs text-gray-600">Add shortcut<SelectControl aria-label="Add Quick Start shortcut" className="mt-1 w-full rounded border p-2 text-sm" value="" onChange={event => { if (event.target.value && paths.length < 8) update({ ...preferences, paths: [...paths, event.target.value] }); }}><option value="">Choose page</option>{items.filter(item => !paths.includes(item.href)).map(item => <option key={item.href} value={item.href}>{item.name}</option>)}</SelectControl></label>}
    </div>}
  </section>;
}
