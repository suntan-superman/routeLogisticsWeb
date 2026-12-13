import SelectControl from '../components/SelectControl';
import { useEffect, useRef, useState } from 'react';
import { callWorkspace, readWorkspace } from '../services/workspaceApi';
import { useAuth } from '../contexts/AuthContext';
import { loadMaps } from '../services/maps';
import { useMapWorkspace } from '../hooks/useMapWorkspace';
import MapResizeHandle from '../components/MapResizeHandle';
import TeamLocationStatus from '../components/TeamLocationStatus';
import StaffAvailabilityEditor from '../components/StaffAvailabilityEditor';
import { locationState, LOCATION_LABELS } from '../utils/workLocations';
import toast from 'react-hot-toast';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { useWorkspaceQuery } from '../hooks/useWorkspaceQuery';
import { currentOrNextJob, serviceVehicleMarkerElement, teamLocationPopupElement } from '../utils/teamLocationMap';
import { technicianDisplayName } from '../utils/technicianDisplayName';
const EMPTY_LOCATIONS = [];
const EMPTY_JOBS = [];
const localDay = timeZone => new Date().toLocaleDateString('en-CA', timeZone ? { timeZone } : undefined);

export default function TeamLocationsPage() {
  const { company, currentUser } = useAuth();
  return <TeamLocationsWorkspace key={`${currentUser?.uid || ''}:${company?.id || ''}`} />;
}

function TeamLocationsWorkspace() {
  const { company, currentUser, role } = useAuth();
  const mapLayout = useMapWorkspace('team-locations', currentUser?.uid, company?.id);
  const [intervalMinutes, setIntervalMinutes] = useState(3), [hours, setHours] = useState(24);
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [mapReady, setMapReady] = useState(false), [now, setNow] = useState(Date.now);
  const serviceDate = localDay(company?.timeZone);
  const teamQuery = useWorkspaceQuery(['team-locations'], () => callWorkspace('rlGetTeamLocations'));
  const jobsQuery = useWorkspaceQuery(['jobs', serviceDate, 500], () => readWorkspace('jobs', { date: serviceDate, limit: 500 }), { enabled: mapReady });
  const locations = teamQuery.data?.locations || EMPTY_LOCATIONS;
  const jobs = jobsQuery.data?.jobs || EMPTY_JOBS;
  const roster = teamQuery.data?.roster || locations.map(row => ({ ...row, dutyStatus: 'unknown', location: row }));
  const policy = teamQuery.data?.policy || { intervalMinutes: 3, retentionHours: 24, freshAfterSeconds: 300, maxShiftHours: 12 };
  const setPolicy = updater => teamQuery.setData(previous => ({ ...previous, policy: typeof updater === 'function' ? updater(previous?.policy || policy) : updater }));
  const element = useRef(null), map = useRef(null), markers = useRef([]), detailWindow = useRef(null), generation = useRef(0), dirtyRef = useRef({ interval: false, retention: false }), saving = useRef(false);
  const intervalChanged = Number(intervalMinutes) !== Number(policy.intervalMinutes), retentionChanged = Number(hours) !== Number(policy.retentionHours);
  dirtyRef.current = { interval: intervalChanged, retention: retentionChanged };
  useUnsavedChanges(company?.ownerId === currentUser?.uid && (intervalChanged || retentionChanged), { message: 'You have unsaved location policy changes. Leave without saving them?' });
  const load = async () => {
    const result = await teamQuery.refetch();
    if (result.error) setError(result.error.message);
    else setError('');
    return result.data;
  };
  useEffect(() => {
    if (!teamQuery.data) return;
    const next = teamQuery.data.policy || { intervalMinutes: 3, retentionHours: teamQuery.data.retentionHours || 24, freshAfterSeconds: 300, maxShiftHours: 12 };
    setNow(Date.now());
    if (!dirtyRef.current.retention) setHours(next.retentionHours);
    if (!dirtyRef.current.interval) setIntervalMinutes(next.intervalMinutes);
  }, [teamQuery.data]);
  useEffect(() => {
    const lifecycle = generation;
    lifecycle.current++; dirtyRef.current = { interval: false, retention: false };
    return () => { lifecycle.current++; detailWindow.current?.close(); markers.current.forEach(marker => { marker.map = null; }); };
  }, [company?.id]);
  useEffect(() => {
    if (!mapReady) return;
    let active = true;
    (async () => {
      const maps = await loadMaps(), { AdvancedMarkerElement } = await maps.importLibrary('marker');
      if (!active) return;
      detailWindow.current?.close(); detailWindow.current = null; markers.current.forEach(marker => { marker.map = null; }); markers.current = [];
      const bounds = new maps.LatLngBounds();
      markers.current = locations.map(location => {
        const position = { lat: location.lat, lng: location.lng }, state = locationState(location, now, policy.freshAfterSeconds);
        bounds.extend(position);
        const marker = new AdvancedMarkerElement({ map: map.current, position, content: serviceVehicleMarkerElement(location, state), title: location.name + ' · ' + (LOCATION_LABELS[state] || LOCATION_LABELS.unavailable) + ' · ' + (location.capturedAt || location.updatedAt) });
        marker.addListener('click', () => {
          detailWindow.current?.close();
          detailWindow.current = new maps.InfoWindow({ content: teamLocationPopupElement({ location, assignment: currentOrNextJob(location, jobs), stateLabel: LOCATION_LABELS[state] || LOCATION_LABELS.unavailable }), ariaLabel: `${location.name} service vehicle details` });
          detailWindow.current.open({ map: map.current, anchor: marker, shouldFocus: true });
        });
        return marker;
      });
      if (!bounds.isEmpty()) map.current.fitBounds(bounds, 40);
    })().catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; detailWindow.current?.close(); detailWindow.current = null; markers.current.forEach(marker => { marker.map = null; }); markers.current = []; };
  }, [locations, jobs, mapReady, now, policy.freshAfterSeconds]);
  const showMap = async () => {
    setBusy(true); setError('');
    try {
      const maps = await loadMaps(), { Map: GoogleMap } = await maps.importLibrary('maps'), first = locations[0];
      map.current ||= new GoogleMap(element.current, { center: first ? { lat: first.lat, lng: first.lng } : { lat: 39, lng: -98 }, zoom: 10, mapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID' });
      setMapReady(true);
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  const save = async retention => {
    if (busy || saving.current || company?.ownerId !== currentUser?.uid || !(retention ? retentionChanged : intervalChanged)) return;
    const ticket = generation.current, value = Number(retention ? hours : intervalMinutes);
    saving.current = true;
    setBusy(true); setError(''); setMessage('');
    try {
      if (retention) await callWorkspace('rlSetLocationRetention', { companyId: company.id, hours: value });
      else await callWorkspace('rlSetLocationPolicy', { companyId: company.id, intervalMinutes: value });
      if (ticket !== generation.current) return;
      setPolicy(previous => ({ ...previous, [retention ? 'retentionHours' : 'intervalMinutes']: value }));
      dirtyRef.current = { ...dirtyRef.current, [retention ? 'retention' : 'interval']: false };
      setMessage(retention ? 'Location retention saved.' : 'Location interval saved. Active shifts pick up the new interval at their next successful update.');
      toast.success(retention ? 'Location retention saved.' : 'Location interval saved.');
      await load();
    } catch (failure) { if (ticket === generation.current) { setError(failure.message); toast.error(failure.message || 'Location policy could not be saved.'); } }
    finally { saving.current = false; if (ticket === generation.current) setBusy(false); }
  };
  return <div className="space-y-5 pb-24">
    <h1 className="text-2xl font-bold">Team shifts and locations</h1>
    <p>On-duty staff share their position between jobs as well as during visits. Shift status is separate from GPS freshness. Mobile updates target every {policy.intervalMinutes} minutes; device permissions and operating-system scheduling can delay them.</p>
    <p className="text-sm text-gray-600">Staff explicitly start and end shifts in the mobile app. A shift lasts at most {policy.maxShiftHours || 12} hours. This page refreshes every 30 seconds.</p>
    <div className="grid grid-cols-3 gap-3" aria-label="Team location summary">
      {[
        ['Team members', roster.length],
        ['On duty', roster.filter(member => member.onDuty || member.dutyStatus === 'on-duty').length],
        ['Current GPS fixes', locations.filter(location => locationState(location, now, policy.freshAfterSeconds) === 'live').length],
      ].map(([label, value]) => <div key={label} className="rounded border bg-white p-3"><strong className="block text-xl">{value}</strong><span className="text-xs text-gray-600">{label}</span></div>)}
    </div>
    {company?.ownerId === currentUser?.uid && <details className="rounded border bg-white" aria-label="Owner location policy">
      <summary className="cursor-pointer p-4 font-semibold">Location policy</summary>
      <div className="space-y-4 border-t p-4">
      <div className="flex flex-wrap items-end gap-3"><label>On-duty GPS update interval<SelectControl aria-label="On-duty GPS update interval" className="mt-1 block rounded border-gray-300" value={intervalMinutes} disabled={busy} onChange={event => setIntervalMinutes(Number(event.target.value))}>{[1,3,5].map(value => <option key={value} value={value}>{value} minute{value === 1 ? '' : 's'}</option>)}</SelectControl></label><button className="btn-primary" disabled={busy || !intervalChanged} onClick={() => save(false)}>Save interval</button></div>
      <div className="flex flex-wrap items-end gap-3"><label>Location history retention (hours)<input aria-label="Location history retention (hours)" className="mt-1 block w-24 rounded border-gray-300" type="number" min="1" max="168" value={hours} disabled={busy} onChange={event => setHours(event.target.value)} /></label><button className="btn-secondary" disabled={busy || !retentionChanged || !Number.isFinite(Number(hours)) || Number(hours) < 1 || Number(hours) > 168} onClick={() => save(true)}>Save retention</button></div>
      <p className="text-sm text-gray-600">This retention applies to the current shared fix, recorded GPS history, and its tracking-state events. Default 24 hours; maximum 168 hours. Reducing it shortens retained records.</p>
      </div>
    </details>}
    <div className="flex flex-wrap items-center gap-4"><button onClick={load} className="underline">Refresh list</button>{!mapReady && <button onClick={showMap} disabled={busy || !locations.length} className="underline disabled:opacity-50">Show team locations on map</button>}</div>
    {message && <p role="status" className="text-emerald-800">{message}</p>}
    {(error || teamQuery.error || jobsQuery.error || teamQuery.data?.truncated) && <p role="alert" className="text-red-700">{error || teamQuery.error?.message || jobsQuery.error?.message || 'Showing the first 500 location records.'}</p>}
    <div ref={element} className={mapReady ? 'rounded border bg-gray-100' : 'h-0'} style={mapReady ? { height: mapLayout.height } : undefined} aria-label="Team location map" />
    {mapReady && <MapResizeHandle height={mapLayout.height} onResize={mapLayout.resize} onReset={mapLayout.reset} />}
    <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Team locations ({roster.length})</h2><button type="button" className="underline" aria-expanded={mapLayout.listOpen} onClick={mapLayout.toggleList}>{mapLayout.listOpen ? 'Collapse team list' : 'Expand team list'}</button></div>
    {mapLayout.listOpen && <ul className="divide-y rounded border bg-white">{roster.map(member => <li className="flex flex-wrap items-start gap-3 p-3" key={member.memberId}><strong className="min-w-36 flex-1">{technicianDisplayName(member)}</strong><div className="min-w-56 flex-[2]"><TeamLocationStatus member={member} now={now} freshAfterSeconds={policy.freshAfterSeconds} /></div><StaffAvailabilityEditor companyId={company?.id} member={member} allowed={['owner', 'manager'].includes(role)} onChanged={load} /></li>)}</ul>}
    {!roster.length && !error && <p>No active team members are available to display.</p>}
  </div>;
}
