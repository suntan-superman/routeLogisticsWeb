import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { UnsavedChangesContext } from '../hooks/useUnsavedChanges';

export function UnsavedChangesProvider({ children }) {
  const registrations = useRef(new Map()), pendingRequest = useRef(null);
  const [revision, setRevision] = useState(0), [dialog, setDialog] = useState(null), [saving, setSaving] = useState(false), [saveError, setSaveError] = useState('');
  const dirtyCount = registrations.current.size;
  const register = useCallback((key, dirty, message, scope, details) => {
    if (dirty) registrations.current.set(key, { message, scope, details });
    else registrations.current.delete(key);
    setRevision(value => value + 1);
  }, []);
  const unregister = useCallback(key => {
    registrations.current.delete(key);
    setRevision(value => value + 1);
  }, []);
  const confirmDiscard = useCallback(scope => {
    const entries = [...registrations.current.values()].filter(entry => scope === undefined || entry.scope === scope);
    if (!entries.length) return Promise.resolve(true);
    const previous = pendingRequest.current;
    if (previous) {
      if (previous.scope === scope) return previous.promise;
      if (previous.scope === undefined) return Promise.resolve(false);
      previous.controller.abort();
    }
    const controller = new AbortController();
    const request = { scope, controller };
    const pending = new Promise(resolve => { request.resolve = resolve; setSaveError(''); setDialog({ request, entries }); });
    request.promise = pending; pendingRequest.current = request;
    controller.signal.addEventListener('abort', () => { request.resolve(false); setDialog(current => current?.request === request ? null : current); }, { once: true });
    pending.then(() => { if (pendingRequest.current === request) pendingRequest.current = null; });
    return pending;
  }, []);
  const resolveDialog = useCallback(value => {
    const request = pendingRequest.current;
    if (!request || saving) return;
    setDialog(null); setSaveError(''); request.resolve(value);
  }, [saving]);
  const saveAndClose = useCallback(async () => {
    if (!dialog || saving) return;
    const entries = [...registrations.current.values()].filter(entry => dialog.request.scope === undefined || entry.scope === dialog.request.scope);
    if (!entries.length || entries.some(entry => typeof entry.details?.()?.save !== 'function')) return;
    dialog.request.saving = true; setSaving(true); setSaveError('');
    try {
      for (const entry of entries) {
        const result = await entry.details().save();
        if (result === false) throw Error('The form was not saved. Correct the highlighted fields and try again.');
      }
      dialog.request.resolve(true); setDialog(null);
    } catch (error) { setSaveError(error.message || 'Changes could not be saved. Your form is still open.'); }
    finally { dialog.request.saving = false; setSaving(false); }
  }, [dialog, saving]);
  const shouldBlock = useCallback(({ currentLocation, nextLocation }) => registrations.current.size > 0
    && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search), []);
  const blocker = useBlocker(shouldBlock);
  const latestBlocker = useRef(blocker); latestBlocker.current = blocker;
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    let active = true;
    confirmDiscard().then(leave => {
      const latest = latestBlocker.current;
      if (!active || latest.state !== 'blocked') return;
      if (leave || !registrations.current.size) latest.proceed();
      else latest.reset();
    });
    return () => { active = false; };
  }, [blocker, confirmDiscard]);
  useEffect(() => {
    const pending = pendingRequest.current;
    if (pending && !pending.saving && ![...registrations.current.values()].some(entry => pending.scope === undefined || entry.scope === pending.scope)) pending.controller.abort();
  }, [revision]);
  useEffect(() => () => pendingRequest.current?.controller.abort(), []);
  useEffect(() => {
    if (!dialog) return;
    const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); resolveDialog(false); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dialog, resolveDialog]);
  useEffect(() => {
    if (!dirtyCount) return;
    const beforeUnload = event => {
      if (!registrations.current.size) return;
      event.preventDefault(); event.returnValue = true;
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirtyCount]);
  const value = useMemo(() => ({ register, unregister, confirmDiscard, dirtyCount }), [register, unregister, confirmDiscard, dirtyCount]);
  const entries = dialog?.entries || [];
  const canSave = entries.length > 0 && entries.every(entry => typeof entry.details?.()?.save === 'function');
  const summaries = entries.flatMap(entry => entry.details?.()?.changes || []).filter(change => change && typeof change === 'object').slice(0, 12);
  return <UnsavedChangesContext.Provider value={value}>{children}{dialog && <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4" role="presentation"><section role="dialog" aria-modal="true" aria-labelledby="unsaved-dialog-title" className="w-full max-w-lg rounded-xl border bg-white p-5 shadow-2xl dark:bg-gray-900"><h2 id="unsaved-dialog-title" className="text-lg font-semibold">Leave without saving?</h2><p className="mt-2 text-sm">{entries.length === 1 ? entries[0].message || 'Your changes have not been saved.' : 'Changes on this page have not been saved.'}</p>{summaries.length > 0 && <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto rounded border p-3 text-sm">{summaries.map((change, index) => <li key={index}><strong>{change.label || 'Field'}:</strong> {String(change.from ?? 'Empty').slice(0, 80)} → {String(change.to ?? 'Empty').slice(0, 80)}</li>)}</ul>}{!canSave && <p className="mt-3 text-sm text-gray-600">Use the form’s Save control to keep these changes.</p>}{saveError && <p role="alert" className="mt-3 text-sm text-red-700">{saveError}</p>}<div className="mt-5 flex flex-wrap justify-end gap-2">{canSave && <button type="button" className="btn-primary" disabled={saving} onClick={saveAndClose}>{saving ? 'Saving…' : 'Save changes & close'}</button>}<button type="button" className="btn-secondary" disabled={saving} onClick={() => resolveDialog(false)} autoFocus>Keep editing</button><button type="button" className="btn-danger" disabled={saving} onClick={() => resolveDialog(true)}>Discard changes</button></div></section></div>}</UnsavedChangesContext.Provider>;
}
