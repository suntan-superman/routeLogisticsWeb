import SelectControl from '../components/SelectControl';
import { useCallback, useEffect, useRef, useState } from 'react';
import TimeSelect from '../components/TimeSelect';
import { callWorkspace } from '../services/workspaceApi';
import { loadMaps } from '../services/maps';
import { appointmentWarnings, googleNavigation } from '../utils/routePlanning';
import { can } from '../services/tenancy';
import MyWorkPage from './MyWorkPage';
import toast from 'react-hot-toast';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { useWorkspaceQuery } from '../hooks/useWorkspaceQuery';
import { workspaceAccessError } from '../services/workspaceQueryPolicy';
import { currentOrNextJob, serviceVehicleMarkerElement, teamLocationPopupElement } from '../utils/teamLocationMap';
import { useAuth } from '../contexts/AuthContext';
import { clampMapHeight, mapHeightBounds, readRouteLayout, routeLayoutKey } from '../utils/routeLayout';
import { technicianDisplayName } from '../utils/technicianDisplayName';
import { useScopedScreenPreferences } from '../hooks/useScopedScreenPreferences';
const call = (name, data) => callWorkspace(name, data);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const layoutStorage = () => { try { return window.localStorage; } catch { return null; } };

function routeMarker(label, kind) {
  const marker = document.createElement('span');
  marker.textContent = label;
  marker.setAttribute('aria-label', kind === 'stop' ? `Stop ${label}` : kind === 'start' ? 'Route start' : 'Return location');
  marker.style.cssText = `display:grid;place-items:center;min-width:30px;height:30px;padding:0 5px;border:2px solid #fff;border-radius:50%;box-shadow:0 2px 6px #0005;color:#fff;font:700 14px system-ui;background:${kind === 'start' ? '#047857' : kind === 'return' ? '#334155' : '#075985'}`;
  return marker;
}

function RoutePlanner({ initialMemberId = '', initialDate = today() }) {
  const { company, currentUser } = useAuth();
  const layoutKey = routeLayoutKey(currentUser?.uid, company?.id);
  const [routePreferences, setRoutePreferences, resetRoutePreferences] = useScopedScreenPreferences(`${currentUser?.uid || ''}:${company?.id || ''}`, 'daily-routes', { memberId: initialMemberId, date: initialDate }, { memberId: value => typeof value === 'string' && value.length <= 120, date: value => /^\d{4}-\d{2}-\d{2}$/.test(value) });
  const [layout, setLayout] = useState(() => readRouteLayout(layoutStorage(), layoutKey, window.innerHeight));
  const [warningsOpen, setWarningsOpen] = useState(false);
  const drag = useRef(null);
  const { memberId, date } = routePreferences;
  const setMemberId = value => setRoutePreferences({ memberId: value });
  const setMemberIdRef = useRef(setMemberId);
  setMemberIdRef.current = setMemberId;
  const setDate = value => setRoutePreferences({ date: value });
  const teamQuery = useWorkspaceQuery(['team'], () => call('rlGetRoutingTeam'));
  const locationsQuery = useWorkspaceQuery(['team-locations'], () => call('rlGetTeamLocations'), { enabled: false });
  const team = teamQuery.data?.team || [];
  const routeQuery = useWorkspaceQuery(['route', memberId, date], () => call('rlGetDailyRoute', { memberId, date }), { enabled: !!memberId });
  const [stops, setStops] = useState([]), [selected, setSelected] = useState([]), [revision, setRevision] = useState(0);
  const [startAddress, setStartAddress] = useState(''), [returnToStart, setReturnToStart] = useState(true), [keepAppointments, setKeepAppointments] = useState(true), [startTime, setStartTime] = useState('08:00');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState(''), [estimate, setEstimate] = useState(null);
  const [savedRoute, setSavedRoute] = useState(null);
  const element = useRef(null), map = useRef(null), overlays = useRef([]), detailWindow = useRef(null), cache = useRef(null), generation = useRef(0);
  const saving = useRef(false), touched = useRef(false), editor = useRef(null);
  const { listExpanded, mapHeight } = layout;
  const heightBounds = mapHeightBounds(window.innerHeight);
  useEffect(() => {
    if (!layoutKey) return;
    try { layoutStorage()?.setItem(layoutKey, JSON.stringify(layout)); } catch { /* Layout remains usable when storage is unavailable. */ }
  }, [layoutKey, layout]);
  useEffect(() => {
    const resize = () => setLayout(current => ({ ...current, mapHeight: clampMapHeight(current.mapHeight, window.innerHeight) }));
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const finishMapResize = () => {
    if (!map.current) return;
    const center = map.current.getCenter?.(), zoom = map.current.getZoom?.();
    window.google?.maps?.event?.trigger?.(map.current, 'resize');
    if (center) map.current.setCenter(center);
    if (zoom != null) map.current.setZoom(zoom);
  };
  const toggleList = () => { setLayout(current => ({ ...current, listExpanded: !current.listExpanded })); requestAnimationFrame(finishMapResize); };
  const resetLayout = () => {
    try { if (layoutKey) layoutStorage()?.removeItem(layoutKey); } catch { /* Keep the default layout in memory. */ }
    setLayout({ listExpanded: true, mapHeight: clampMapHeight(450, window.innerHeight) });
    requestAnimationFrame(finishMapResize);
  };
  const chosen = stops.filter((stop) => selected.includes(stop.id));
  const routeInput = { memberId, date, jobIds: chosen.map(stop => stop.id), startAddress, returnToStart };
  const changed = !!savedRoute && JSON.stringify(routeInput) !== JSON.stringify(savedRoute);
  editor.current = { memberId, date, startAddress, returnToStart, changed, busy, stops, selected };
  const { confirmDiscard } = useUnsavedChanges(changed, { scope: 'route-planner', message: 'Your route changes have not been saved. Leave without saving the stop order?' });
  const clearRoute = useCallback(() => { detailWindow.current?.close(); detailWindow.current = null; overlays.current.forEach((item) => { if (item.setMap) item.setMap(null); else item.map = null; }); overlays.current = []; setEstimate(null); }, []);
  useEffect(() => {
    const data = teamQuery.data;
    if (!data) return;
    if (memberId && !data.team.some(member => member.id === memberId)) setMemberIdRef.current(data.team[0]?.id || '');
    else if (!memberId) setMemberIdRef.current(data.team[0]?.id || '');
    if (!touched.current && !editor.current.stops.length) setStartAddress(data.startAddress || '');
  }, [teamQuery.data, memberId]);
  useEffect(() => { const lifecycle = generation; return () => { lifecycle.current++; detailWindow.current?.close(); overlays.current.forEach((item) => { if (item.setMap) item.setMap(null); else item.map = null; }); }; }, []);
  const applyRoute = useCallback(data => {
    const state = editor.current, order = data.saved?.jobIds || [];
    const next = [...data.stops].sort((a, b) => (order.includes(a.id) ? order.indexOf(a.id) : 1000) - (order.includes(b.id) ? order.indexOf(b.id) : 1000));
    const chosen = next.filter(stop => (stop.location || stop.address) && (!order.length || order.includes(stop.id))).slice(0, 25).map(stop => stop.id);
    const address = data.saved?.startAddress ?? state.startAddress, returns = data.saved?.returnToStart ?? state.returnToStart;
    if (JSON.stringify(chosen) !== JSON.stringify(state.selected) || address !== state.startAddress || returns !== state.returnToStart) clearRoute();
    setStops(next); setSelected(chosen); setRevision(data.saved?.revision || 0);
    setSavedRoute({ memberId: state.memberId, date: state.date, jobIds: order, startAddress: address, returnToStart: returns });
    if (data.saved) { setStartAddress(address); setReturnToStart(returns); }
    if (data.truncated) setMessage('Showing the first 100 eligible jobs.');
  }, [clearRoute]);
  useEffect(() => {
    if (routeQuery.data && !editor.current.changed && !editor.current.busy && !touched.current && !saving.current) applyRoute(routeQuery.data);
  }, [routeQuery.data, applyRoute]);
  useEffect(() => {
    if ([teamQuery.error, routeQuery.error].some(workspaceAccessError)) { generation.current++; touched.current = false; setStops([]); setSelected([]); setSavedRoute(null); setRevision(0); setStartAddress(''); clearRoute(); }
  }, [teamQuery.error, routeQuery.error, clearRoute]);
  const reset = () => { generation.current++; touched.current = false; setStops([]); setSelected([]); setRevision(0); setSavedRoute(null); setMessage(''); clearRoute(); };
  const load = async () => {
    if (changed && !(await confirmDiscard())) return;
    const ticket = ++generation.current; setBusy(true); setError(''); setMessage(''); setSavedRoute(null); clearRoute(); setStops([]); setSelected([]);
    try {
      const result = await routeQuery.refetch(); if (ticket !== generation.current) return;
      if (result.error) throw result.error;
      touched.current = false; applyRoute(result.data);
    } catch (e) { if (ticket === generation.current) { setError(e.message); toast.error(e.message || 'The route could not be loaded.'); } } finally { if (ticket === generation.current) setBusy(false); }
  };
  const move = (index, direction) => { touched.current = true; const next = [...stops]; [next[index], next[index + direction]] = [next[index + direction], next[index]]; setStops(next); setKeepAppointments(false); clearRoute(); };
  const calculate = async () => {
    if (!chosen.length || chosen.length > 25) { setError('Select between 1 and 25 stops.'); return; }
    if (!startAddress.trim() && chosen.length < 2) { setError('Enter a starting address for a single-stop route.'); return; }
    touched.current = true; setBusy(true); setError(''); clearRoute();
    try {
      const maps = await loadMaps(); const { Map } = await maps.importLibrary('maps'); const { Route } = await maps.importLibrary('routes'); const { AdvancedMarkerElement } = await maps.importLibrary('marker');
      map.current ||= new Map(element.current, { center: chosen[0].location || { lat: 39, lng: -98 }, zoom: 10, mapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID' });
      const ordered = keepAppointments ? [...chosen].sort((a, b) => a.time.localeCompare(b.time)) : [...chosen];
      const location = (s) => s.location || s.address;
      const origin = startAddress.trim() || location(ordered[0]);
      const destination = startAddress.trim() && returnToStart ? startAddress.trim() : location(ordered.at(-1));
      const middle = ordered.slice(startAddress.trim() ? 0 : 1, startAddress.trim() && returnToStart ? undefined : -1);
      const request = { origin, destination, intermediates: middle.map((s) => ({ location: location(s) })), travelMode: 'DRIVING', routingPreference: 'TRAFFIC_UNAWARE', optimizeWaypointOrder: !keepAppointments, fields: ['path', 'legs', 'durationMillis', 'distanceMeters', 'optimizedIntermediateWaypointIndices'] };
      const fingerprint = JSON.stringify(request);
      const route = cache.current?.key === fingerprint && Date.now() - cache.current.at < 600000 ? cache.current.route : (await Route.computeRoutes(request)).routes[0];
      if (!route) throw new Error('No driving route was found. Check stop addresses and coordinates.');
      cache.current = { key: fingerprint, route, at: Date.now() };
      const optimized = route.optimizedIntermediateWaypointIndices?.length ? route.optimizedIntermediateWaypointIndices.map((i) => middle[i]) : middle;
      const final = [...(startAddress.trim() ? [] : [ordered[0]]), ...optimized, ...(startAddress.trim() && returnToStart ? [] : [ordered.at(-1)])];
      setStops([...final, ...stops.filter((s) => !selected.includes(s.id))]);
      const lines = route.createPolylines(); lines.forEach((line) => line.setMap(map.current)); const waypointMarkers = await route.createWaypointAdvancedMarkers({ map: map.current }); overlays.current = [...lines, ...waypointMarkers];
      if (waypointMarkers.length === middle.length + 2) {
        waypointMarkers.forEach((marker, index) => {
          const isStart = index === 0 && !!startAddress.trim();
          const isReturn = index === waypointMarkers.length - 1 && !!startAddress.trim() && returnToStart;
          const stopNumber = startAddress.trim() ? index : index + 1;
          const label = isStart ? returnToStart ? 'S/R' : 'S' : isReturn ? 'R' : String(stopNumber);
          marker.content = routeMarker(label, isStart ? 'start' : isReturn ? 'return' : 'stop');
          marker.title = isStart ? returnToStart ? 'Route start and return' : 'Route start' : isReturn ? 'Return to start' : `Stop ${stopNumber}: ${final[stopNumber - 1]?.customerName || ''}`;
          if (isStart && returnToStart) marker.zIndex = 10;
        });
      }
      const bounds = new maps.LatLngBounds(); lines.forEach((line) => line.getPath().forEach((point) => bounds.extend(point)));
      const locationResult = locationsQuery.data || (await locationsQuery.refetch()).data;
      const liveLocation = (locationResult?.locations || []).find(location => location.memberId === memberId || location.userId === memberId);
      if (liveLocation) {
        const state = liveLocation.state || (liveLocation.stale ? 'stale' : 'live'), assignment = currentOrNextJob(liveLocation, stops);
        const marker = new AdvancedMarkerElement({ map: map.current, position: { lat: liveLocation.lat, lng: liveLocation.lng }, content: serviceVehicleMarkerElement(liveLocation, state), title: `${liveLocation.name} service vehicle` });
        marker.addListener('click', () => {
          detailWindow.current?.close();
          detailWindow.current = new maps.InfoWindow({ content: teamLocationPopupElement({ location: liveLocation, assignment, stateLabel: liveLocation.sharing ? 'Current GPS location' : 'Last known GPS location', assignmentLabel: assignment?.kind === 'current' ? 'Current job' : 'Next route stop' }), ariaLabel: `${liveLocation.name} service vehicle details` });
          detailWindow.current.open({ map: map.current, anchor: marker, shouldFocus: true });
        });
        overlays.current.push(marker); bounds.extend({ lat: liveLocation.lat, lng: liveLocation.lng });
      }
      if (!bounds.isEmpty()) map.current.fitBounds(bounds);
      const warnings = appointmentWarnings(final, route.legs || [], startTime, !startAddress.trim());
      setEstimate({ minutes: Math.ceil(route.durationMillis / 60000), miles: (route.distanceMeters / 1609.344).toFixed(1), warnings });
      setWarningsOpen(warnings.length > 0);
    } catch (e) { setError(e.message || 'Route calculation failed. Check Maps configuration and addresses.'); } finally { setBusy(false); }
  };
  const save = async () => {
    if (saving.current || !changed) return;
    const submitted = routeInput, ticket = generation.current;
    saving.current = true; setBusy(true); setError('');
    try {
      const data = await call('rlSaveDailyRoute', { ...submitted, revision });
      if (ticket !== generation.current) return;
      touched.current = false; setRevision(data.revision); setSavedRoute(submitted); setMessage('Stop order saved.'); toast.success('Stop order saved.');
    } catch (failure) { if (ticket === generation.current) { const detail = failure.message || 'Stop order was not saved. Your changes are retained.'; setError(detail); toast.error(detail); } }
    finally { saving.current = false; if (ticket === generation.current) setBusy(false); }
  };
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-bold">Daily routes</h1><div className="flex gap-2"><button type="button" onClick={() => { reset(); resetRoutePreferences(); }} className="min-h-10 rounded border px-3 text-sm">Reset filters</button><button type="button" onClick={resetLayout} className="min-h-10 rounded border px-3 text-sm">Reset layout</button></div></div>
    <div className="flex flex-wrap items-end gap-3"><label>Technician<SelectControl className="block rounded border-gray-300" value={memberId} disabled={busy} onChange={async (e) => { const value = e.target.value; if (!changed || await confirmDiscard()) { reset(); setMemberId(value); } }}>{team.map((m) => <option key={m.id} value={m.id}>{technicianDisplayName(m)}</option>)}</SelectControl></label><label>Service date<input className="block rounded border-gray-300" type="date" value={date} disabled={busy} onChange={async (e) => { const value = e.target.value; if (!changed || await confirmDiscard()) { reset(); setDate(value); } }} /></label><button disabled={busy || !memberId} onClick={load} className="rounded bg-primary-600 px-4 py-2 text-white disabled:opacity-50">Load jobs</button></div>
    <div className="rounded border bg-white px-4 py-3"><label className="block text-sm font-medium">Start address<input className="mt-1 w-full rounded border-gray-300" value={startAddress} maxLength={500} onChange={(e) => { touched.current = true; setStartAddress(e.target.value); clearRoute(); }} disabled={busy} placeholder="Leave empty to start at the first job" /></label><div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm"><label className="inline-flex min-h-10 items-center gap-2"><input type="checkbox" checked={returnToStart} onChange={(e) => { touched.current = true; setReturnToStart(e.target.checked); clearRoute(); }} disabled={busy || !startAddress.trim()} /> Return to start</label><label className="inline-flex min-h-10 items-center gap-2"><input type="checkbox" checked={keepAppointments} onChange={(e) => { touched.current = true; setKeepAppointments(e.target.checked); clearRoute(); }} disabled={busy} /> Keep appointment order</label><div className="flex min-h-10 items-center gap-2"><span className="font-medium">Depart</span><TimeSelect label="Depart" hideLabel value={startTime} onChange={time => { touched.current = true; setStartTime(time); clearRoute(); }} disabled={busy} className="w-40" /></div></div><p className="mt-1 text-xs text-gray-600">{keepAppointments ? 'Travel estimates exclude service time.' : 'Optimizing stop order may shorten the route but conflict with scheduled appointment times. Review warnings before saving.'}</p></div>
    <div className="flex flex-wrap items-center gap-3"><button disabled={busy || !chosen.length} onClick={calculate} className="rounded bg-primary-600 px-4 py-2 text-white disabled:opacity-50">{busy ? 'Working…' : 'Calculate route'}</button><button disabled={busy || !changed || !chosen.length || chosen.length > 25} onClick={save} className="rounded border px-4 py-2 disabled:opacity-50">Save stop order</button>{Array.from({ length: Math.ceil(chosen.length / 4) }, (_, i) => <a key={i} href={googleNavigation(chosen.slice(i * 4, i * 4 + 4))} target="_blank" rel="noreferrer" className="self-center underline">Navigate stops {i * 4 + 1}–{Math.min(chosen.length, i * 4 + 4)}</a>)}</div>
    <div className={`grid min-w-0 gap-3 ${listExpanded ? 'lg:grid-cols-[minmax(280px,36%)_minmax(0,1fr)]' : ''}`}>
      <section className="min-w-0 rounded border bg-white" aria-label="Route jobs"><div className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-3 py-2"><div><h2 className="font-semibold">Jobs</h2><p className="text-xs text-gray-600">{chosen.length} selected of {stops.length}</p></div><button type="button" aria-expanded={listExpanded} aria-controls="route-job-list" onClick={toggleList} className="min-h-10 rounded border px-3 text-sm">{listExpanded ? 'Collapse job list' : 'Expand job list'}</button></div>
        {listExpanded && <div id="route-job-list" className="overflow-y-auto border-t" style={{ maxHeight: mapHeight }}><ol className="divide-y">{stops.map((stop, i) => <li key={stop.id} className="flex items-center gap-2 p-3"><input aria-label={`Include ${stop.customerName}`} type="checkbox" checked={selected.includes(stop.id)} disabled={busy || (!stop.location && !stop.address)} onChange={(e) => { touched.current = true; setSelected(e.target.checked ? [...selected, stop.id] : selected.filter((id) => id !== stop.id)); clearRoute(); }} /><div className="min-w-0 flex-1"><strong className="block truncate">{stop.customerName}</strong><p className="text-xs text-gray-600">{stop.time} · {stop.serviceType}</p><p className="truncate text-xs text-gray-600">{stop.address || (stop.location ? 'Coordinates available' : 'Add a valid address or coordinates')}</p></div><button className="min-h-10 min-w-8" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${stop.customerName} earlier`}>↑</button><button className="min-h-10 min-w-8" disabled={busy || i === stops.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${stop.customerName} later`}>↓</button></li>)}</ol>{!stops.length && <p role="status" className="p-4 text-sm text-gray-600">Load jobs for this technician and date to plan a route.</p>}</div>}
      </section>
      <section className="min-w-0 space-y-2" aria-label="Route map and summary"><div className="grid grid-cols-2 gap-2 rounded border bg-white p-2 text-sm sm:grid-cols-4"><div><span className="block text-xs text-gray-600">Selected stops</span><strong>{chosen.length}</strong></div><div><span className="block text-xs text-gray-600">Driving distance</span><strong>{estimate ? `${estimate.miles} mi` : '—'}</strong></div><div><span className="block text-xs text-gray-600">Driving time</span><strong>{estimate ? `${estimate.minutes} min` : '—'}</strong></div><div><span className="block text-xs text-gray-600">Appointment conflicts</span><strong className={estimate?.warnings.length ? 'text-amber-800' : ''}>{estimate ? estimate.warnings.length : '—'}</strong></div></div>
        {estimate?.warnings.length > 0 && <div className="rounded border border-amber-500 bg-amber-50 text-amber-950"><button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left font-semibold" aria-expanded={warningsOpen} aria-controls="route-appointment-warnings" onClick={() => setWarningsOpen(open => !open)}>⚠ {estimate.warnings.length} appointment {estimate.warnings.length === 1 ? 'conflict' : 'conflicts'}<span aria-hidden="true">{warningsOpen ? '▴' : '▾'}</span></button>{warningsOpen && <ul id="route-appointment-warnings" className="list-disc space-y-1 border-t border-amber-300 px-8 py-2 text-sm">{estimate.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}</div>}
        <div ref={element} className="min-w-0 rounded border bg-gray-100" style={{ height: mapHeight }} aria-label="Daily route map" />
        {estimate && <p className="text-xs text-gray-600">Map markers: numbered stops · S route start · R return location. S/R marks a shared start and return.</p>}
        <div role="separator" tabIndex={0} aria-label="Resize route map" aria-orientation="horizontal" aria-valuemin={heightBounds.min} aria-valuemax={heightBounds.max} aria-valuenow={mapHeight} aria-valuetext={`${mapHeight} pixels tall`} className="flex h-8 cursor-ns-resize touch-none items-center justify-center rounded border bg-white focus:outline-none focus:ring-2 focus:ring-primary-500" onPointerDown={event => { drag.current = { y: event.clientY, height: mapHeight }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={event => { if (drag.current) setLayout(current => ({ ...current, mapHeight: clampMapHeight(drag.current.height + event.clientY - drag.current.y, window.innerHeight) })); }} onPointerUp={() => { drag.current = null; finishMapResize(); }} onPointerCancel={() => { drag.current = null; finishMapResize(); }} onKeyDown={event => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'Home' || event.key === 'End') { event.preventDefault(); setLayout(current => ({ ...current, mapHeight: event.key === 'Home' ? heightBounds.min : event.key === 'End' ? heightBounds.max : clampMapHeight(current.mapHeight + (event.key === 'ArrowDown' ? 25 : -25), window.innerHeight) })); requestAnimationFrame(finishMapResize); } }}><span aria-hidden="true" className="h-1 w-16 rounded-full bg-gray-400" /><span className="sr-only">Use up and down arrows to resize the map</span></div>
      </section>
    </div>
    {message && <p role="status">{message}</p>}{(error || teamQuery.error || routeQuery.error || locationsQuery.error) && <p role="alert" className="text-red-700">{error || (teamQuery.error || routeQuery.error || locationsQuery.error).message}</p>}
  </div>;
}
export default function RoutesPage(props) {
  const { company, currentUser } = useAuth();
  return can('routes.optimize') ? <RoutePlanner key={`${currentUser?.uid || ''}:${company?.id || ''}`} {...props} /> : <MyWorkPage />;
}
