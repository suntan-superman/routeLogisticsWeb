import SelectControl from '../components/SelectControl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { readWorkspace, callWorkspace } from '../services/workspaceApi';
import { loadMaps } from '../services/maps';
import { useMapWorkspace } from '../hooks/useMapWorkspace';
import MapResizeHandle from '../components/MapResizeHandle';
import { STATUS_COLORS, scheduleWarning, jobPosition, jobAddress } from '../utils/dispatch';
import { googleNavigation } from '../utils/routePlanning';
import RoutesPage from './RoutesPage';
import JobPhotos from '../components/JobPhotos';
import PropertyProfile from '../components/PropertyProfile';
import ServiceChecklist from '../components/ServiceChecklist';
import JobWorkDetails from '../components/JobWorkDetails';
import OperationalAlerts from '../components/OperationalAlerts';
import AppointmentKindBadge from '../components/AppointmentKindBadge';
import TeamLocationStatus from '../components/TeamLocationStatus';
import StaffAvailabilityEditor from '../components/StaffAvailabilityEditor';
import { nearestOnDuty, currentOperationalPositions } from '../utils/workLocations';
import { addressKey, createDispatchAddressResolver, mapPoint } from '../utils/dispatchMap';
import { useConfirmUnsavedChanges } from '../hooks/useUnsavedChanges';
import { useWorkspaceQuery } from '../hooks/useWorkspaceQuery';
import { workspaceAccessError } from '../services/workspaceQueryPolicy';
import { deriveJobExceptions, REASSIGNMENT_REASONS } from '../utils/jobExceptions';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { useInvalidateWorkspace } from '../hooks/useWorkspaceQuery';
import toast from 'react-hot-toast';
import DispatchAppointmentChange from '../components/DispatchAppointmentChange';
import { technicianDisplayName } from '../utils/technicianDisplayName';
import { formatClockTime } from '../utils/quarterHours';
import JobStatusBadge from '../components/JobStatusBadge';
import { useScopedScreenPreferences } from '../hooks/useScopedScreenPreferences';
import { formatServiceAddress } from '../utils/presentation';
import { formatCustomerPrice, formatDuration } from '../utils/presentation';
import JobChangeHistory from '../components/JobChangeHistory';
import JobApplicationLog from '../components/JobApplicationLog';

const today = () => new Date().toLocaleDateString('en-CA');
const EMPTY_ROWS = [];
export default function DispatchPage() {
  const { company, currentUser, can, role } = useAuth();
  const mapLayout = useMapWorkspace('dispatch', currentUser?.uid, company?.id);
  const confirmDiscard = useConfirmUnsavedChanges();
  const invalidate = useInvalidateWorkspace();
  const [preferences, setPreferences, resetPreferences] = useScopedScreenPreferences(`${currentUser?.uid || ''}:${company?.id || ''}`, 'dispatch', { date: today(), member: 'all', status: 'all', area: '', exceptionFilter: 'all', view: 'table' }, {
    date: value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value),
    status: value => value === 'all' || Object.hasOwn(STATUS_COLORS, value),
    exceptionFilter: value => ['all', 'potentiallyLate', 'overdue', 'reassignmentRequested'].includes(value),
    view: value => ['table','cards'].includes(value),
  });
  const { date, member: storedMember, status, area, exceptionFilter, view } = preferences;
  const setDate = value => setPreferences({ date: value });
  const setMember = value => setPreferences({ member: value });
  const setStatus = value => setPreferences({ status: value });
  const setArea = value => setPreferences({ area: value });
  const setExceptionFilter = value => setPreferences({ exceptionFilter: value });
  const [nearbyJob, setNearbyJob] = useState(null);
  const jobsQuery = useWorkspaceQuery(['jobs', date, 500], () => readWorkspace('jobs', { date, limit: 500 }));
  const teamQuery = useWorkspaceQuery(['team'], () => callWorkspace('rlGetRoutingTeam'));
  const locationsQuery = useWorkspaceQuery(['team-locations'], () => callWorkspace('rlGetTeamLocations'), { intervalMs: 30000 });
  const jobs = jobsQuery.data?.jobs || EMPTY_ROWS, team = teamQuery.data?.team || EMPTY_ROWS, locations = locationsQuery.data?.locations || EMPTY_ROWS;
  const roster = locationsQuery.data?.roster || EMPTY_ROWS, policy = locationsQuery.data?.policy || { intervalMinutes: 3, freshAfterSeconds: 300 };
  const more = jobsQuery.data?.hasMore === true;
  const member = storedMember === 'all' || storedMember === 'unassigned' || team.some(row => row.id === storedMember) ? storedMember : 'all';
  const [error, setError] = useState(''), [selected, setSelected] = useState(null), [routeMember, setRouteMember] = useState(''), [fullscreen, setFullscreen] = useState(false);
  const [appointmentChange, setAppointmentChange] = useState(null);
  const busy = !!appointmentChange;
  const [mapReady, setMapReady] = useState(false), [resolved, setResolved] = useState({}), [now, setNow] = useState(() => new Date());
  const [mapBusy, setMapBusy] = useState(false), [mapError, setMapError] = useState(''), [markerCount, setMarkerCount] = useState(0), [lookupRequest, setLookupRequest] = useState({ id: 0, retry: false });
  const element = useRef(null), map = useRef(null), markers = useRef([]), resolver = useRef(null), mapJobs = useRef([]), mapAnchor = useRef(null), fitKey = useRef(''), fittedBounds = useRef(null), autoFit = useRef(true), fitting = useRef(false), opener = useRef(null), heading = useRef(null), mapOpening = useRef(false), mapLifetime = useRef(0);
  const localAction = useRef(0), viewState = useRef(null); viewState.current = { selected, routeMember, date, companyId: company?.id };
  if (!resolver.current) resolver.current = createDispatchAddressResolver(loadMaps);
  const transition = useCallback(async (change, resetsForm, scope) => {
    const ticket = ++localAction.current, companyId = viewState.current.companyId;
    if (resetsForm && !(await confirmDiscard(scope))) return;
    if (ticket === localAction.current && companyId === viewState.current.companyId) change();
  }, [confirmDiscard]);
  const openDetails = useCallback((job, trigger) => {
    if (viewState.current.selected?.id === job.id) return;
    return transition(() => { opener.current = trigger || document.activeElement; setSelected(job); }, !!viewState.current.selected, `job:${viewState.current.selected?.id}`);
  }, [transition]);
  const closeDetails = useCallback(() => transition(() => setSelected(null), true, `job:${viewState.current.selected?.id}`), [transition]);
  const changeRoute = value => { if (value !== routeMember) return transition(() => setRouteMember(value), !!routeMember, 'route-planner'); };
  const changeDate = value => { if (value !== date) return transition(() => setDate(value), !!(selected || routeMember)); };
  useEffect(() => { fitKey.current = null; autoFit.current = true; }, [date]);
  useEffect(() => { const lifetimeCounter = mapLifetime, actionCounter = localAction, lifetime = ++lifetimeCounter.current; return () => { actionCounter.current++; if (lifetimeCounter.current === lifetime) lifetimeCounter.current++; markers.current.forEach(marker => { marker.map = null; }); }; }, []);
  const load = async () => {
    setError('');
    await Promise.all([jobsQuery.refetch(), teamQuery.refetch(), locationsQuery.refetch()]);
    setNow(new Date());
  };
  useEffect(() => { setSelected(null); setNearbyJob(null); setAppointmentChange(null); }, [date, jobsQuery.scopeId]);
  useEffect(() => {
    if ([jobsQuery.error, teamQuery.error, locationsQuery.error].some(workspaceAccessError)) { setSelected(null); setNearbyJob(null); }
  }, [jobsQuery.error, teamQuery.error, locationsQuery.error]);
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(timer); }, []);
  const baseFiltered = useMemo(() => jobs.filter(job => (member === 'all' || (member === 'unassigned' ? !job.assignedTo : job.assignedTo === member)) && (status === 'all' || job.status === status) && (!area || `${job.serviceArea || ''} ${job.city || ''} ${job.zipCode || ''}`.toLowerCase().includes(area.toLowerCase()))), [jobs, member, status, area]);
  const exceptions = useMemo(() => new Map(jobs.map(job => [job.id, deriveJobExceptions(job, { now, timeZone: company?.timeZone })])), [jobs, now, company?.timeZone]);
  const exceptionCounts = useMemo(() => ({ late: baseFiltered.filter(job => exceptions.get(job.id).potentiallyLate).length, overdue: baseFiltered.filter(job => exceptions.get(job.id).overdue).length, requests: baseFiltered.filter(job => exceptions.get(job.id).reassignmentRequested).length }), [baseFiltered, exceptions]);
  const filtered = useMemo(() => baseFiltered.filter(job => exceptionFilter === 'all' || exceptions.get(job.id)[exceptionFilter]), [baseFiltered, exceptionFilter, exceptions]);
  const assignableTeam = useMemo(() => team.filter(row => ['owner', 'manager', 'technician'].includes(row.role) && row.fieldWorkEnabled !== false && row.availability?.fieldWorkEnabled !== false), [team]);
  const operationalPositions = useMemo(() => currentOperationalPositions(locations, roster, Number(now), policy.freshAfterSeconds), [locations, roster, now, policy.freshAfterSeconds]);
  const position = job => jobPosition(job) || resolved[addressKey(jobAddress(job))];
  mapJobs.current = filtered;
  const companyAddress = company?.address;
  mapAnchor.current = jobPosition(company || {}) || jobAddress({ ...company,
    address: typeof companyAddress === 'object' ? companyAddress?.street || companyAddress?.line1 : companyAddress,
    city: company?.city || companyAddress?.city, state: company?.state || companyAddress?.state, zipCode: company?.zipCode || companyAddress?.zipCode,
  }) || operationalPositions.map(mapPoint).find(Boolean) || null;
  const addressFingerprint = JSON.stringify([...new Set(filtered.filter(job => !jobPosition(job) && jobAddress(job)).map(job => addressKey(jobAddress(job))))].sort());
  const lookup = resolver.current.snapshot(filtered);
  useEffect(() => {
    if (!mapReady) return;
    let active = true;
    setMapBusy(true); setMapError('');
    resolver.current.resolve(mapJobs.current, { retry: lookupRequest.retry, anchor: mapAnchor.current, isCurrent: () => active }).then(result => {
      if (!active || result.cancelled) return;
      setResolved(previous => ({ ...previous, ...result.points })); setMapError(result.error || '');
    }).catch(e => { if (active) setMapError(e.message || 'Address lookup failed. Retry while connected.'); })
      .finally(() => { if (active) setMapBusy(false); });
    return () => { active = false; };
  }, [mapReady, addressFingerprint, lookupRequest]);
  useEffect(() => {
    if (!mapReady) return;
    let active = true;
    (async () => {
      const maps = await loadMaps(), { AdvancedMarkerElement, PinElement } = await maps.importLibrary('marker');
      if (!active) return;
      markers.current.forEach(marker => { marker.map = null; }); markers.current = [];
      const bounds = new maps.LatLngBounds();
      filtered.forEach(job => {
        const point = jobPosition(job) || resolved[addressKey(jobAddress(job))]; if (!point) return;
        const pin = new PinElement({ background: STATUS_COLORS[job.status] || '#6b7280', borderColor: '#ffffff', glyphColor: '#ffffff' });
        const marker = new AdvancedMarkerElement({ map: map.current, position: point, title: `${job.customerName || 'Job'} · ${job.status}`, content: pin.element });
        marker.addListener('click', () => openDetails(job, marker.element || marker)); markers.current.push(marker); bounds.extend(point);
      });
      operationalPositions.filter(location => member === 'all' || member === location.memberId).forEach(location => {
        const point = mapPoint(location); if (!point) return;
        const pin = new PinElement({ background: '#0f766e', glyph: 'T', glyphColor: '#ffffff' });
        const marker = new AdvancedMarkerElement({ map: map.current, position: point, title: `${location.name || 'Technician'} · On duty · Current GPS location · ${location.capturedAt || location.updatedAt}`, content: pin.element });
        markers.current.push(marker); bounds.extend(point);
      });
      setMarkerCount(markers.current.length);
      const nextFit = JSON.stringify(markers.current.map(marker => mapPoint(marker.position)).filter(Boolean).sort((a,b) => a.lat - b.lat || a.lng - b.lng));
      if (!bounds.isEmpty() && fitKey.current !== nextFit) { fitKey.current = nextFit; fittedBounds.current = bounds; autoFit.current = true; fitting.current = true; map.current.fitBounds(bounds, 72); }
    })().catch(e => { if (active) setMapError(e.message); });
    return () => { active = false; markers.current.forEach(marker => { marker.map = null; }); };
  }, [filtered, resolved, operationalPositions, member, mapReady, openDetails]);
  useEffect(() => {
    if (!mapReady || !element.current || typeof ResizeObserver === 'undefined') return;
    let timer;
    const observer = new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(() => { if (autoFit.current && fittedBounds.current && map.current) { fitting.current = true; map.current.fitBounds(fittedBounds.current, 72); } }, 220); });
    observer.observe(element.current);
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, [mapReady]);
  const openMap = async () => {
    if (mapOpening.current) return;
    const lifetime = mapLifetime.current; mapOpening.current = true; setMapBusy(true); setMapError('');
    try {
      const maps = await loadMaps(), { Map: GoogleMap } = await maps.importLibrary('maps');
      if (lifetime !== mapLifetime.current) return;
      const center = filtered.map(position).find(Boolean) || operationalPositions.map(mapPoint).find(Boolean) || { lat: 39, lng: -98 };
      if (!map.current) {
        map.current = new GoogleMap(element.current, { center, zoom: 12, mapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID', fullscreenControl: false });
        map.current.addListener('dragstart', () => { autoFit.current = false; });
        map.current.addListener('zoom_changed', () => { if (!fitting.current) autoFit.current = false; });
        map.current.addListener('idle', () => { fitting.current = false; });
      }
      setMapReady(true);
    } catch (e) { if (lifetime === mapLifetime.current) setMapError(e.message); }
    finally { mapOpening.current = false; if (lifetime === mapLifetime.current) setMapBusy(false); }
  };
  const assign = (job, memberId) => {
    if (!can('jobs.assign') || busy || (job.assignedTo || '') === (memberId || '')) return;
    setAppointmentChange({ jobId: job.id, memberId: memberId || '' });
    return { pending: true };
  };
  const exceptionChanged = result => {
    const request = result.request?.status === 'pending' ? result.request : null;
    const update = job => job?.id === result.jobId && (!job.reassignmentRequest || job.reassignmentRequest.id === result.request?.id) ? { ...job, reassignmentRequest: request } : job;
    jobsQuery.setData(previous => previous && ({ ...previous, jobs: previous.jobs.map(update) }));
    setSelected(update);
    return invalidate(['jobs', 'job', 'job-exceptions']);
  };
  const currentSelection = selected && (jobs.find(job => job.id === selected.id) || selected);
  const detailsOpen = !!currentSelection;
  useEffect(() => {
    if (!fullscreen || detailsOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const exit = event => { if (event.key === 'Escape' && !document.querySelector('[role="dialog"][aria-modal="true"]')) setFullscreen(false); };
    window.addEventListener('keydown', exit);
    return () => { window.removeEventListener('keydown', exit); document.body.style.overflow = previous; };
  }, [fullscreen, detailsOpen]);
  if (!can('dispatch.manage')) return <p role="alert">Dispatch access is required.</p>;
  return <><div className="space-y-5" inert={appointmentChange || selected && !fullscreen ? true : undefined}>
    <div><h1 ref={heading} tabIndex={-1} className="text-2xl font-bold">Dispatch Board</h1><p className="text-gray-600">{company?.name} · Daily field operations</p></div>
    <div className="flex flex-wrap items-end gap-3 rounded border bg-white p-4">
      <label>Service date<input className="block rounded border-gray-300" type="date" value={date} onChange={e => changeDate(e.target.value)} /></label>
      <label>Technician<SelectControl className="block rounded border-gray-300" value={member} onChange={e => setMember(e.target.value)}><option value="all">All technicians</option><option value="unassigned">Unassigned</option>{team.map(row => <option key={row.id} value={row.id}>{technicianDisplayName(row)}</option>)}</SelectControl></label>
      <label>Status<SelectControl className="block rounded border-gray-300" value={status} onChange={e => setStatus(e.target.value)}><option value="all">All statuses</option>{Object.keys(STATUS_COLORS).map(value => <option key={value}>{value}</option>)}</SelectControl></label>
      <label>Service area<input className="block rounded border-gray-300" value={area} onChange={e => setArea(e.target.value)} placeholder="Area, city or ZIP" /></label>
      <button className="rounded border px-4 py-2" onClick={load} disabled={busy}>Refresh</button>
      <button type="button" className="rounded border px-4 py-2" onClick={resetPreferences} disabled={busy}>Reset filters</button>
    </div>
    {(error || jobsQuery.error || teamQuery.error || locationsQuery.error) && <p role="alert" className="text-red-700">{error || (jobsQuery.error || teamQuery.error || locationsQuery.error).message}</p>}
    <section aria-label="Operational exceptions" className="space-y-2 rounded border bg-white p-3"><div className="flex flex-wrap gap-2">{[['all', `All jobs (${baseFiltered.length})`], ['potentiallyLate', `Potentially late (${exceptionCounts.late})`], ['overdue', `Overdue (${exceptionCounts.overdue})`], ['reassignmentRequested', `Reassignment requested (${exceptionCounts.requests})`]].map(([value, label]) => <button key={value} type="button" aria-pressed={exceptionFilter === value} onClick={() => setExceptionFilter(value)} className={`rounded-full border px-3 py-1 text-sm ${exceptionFilter === value ? 'border-primary-700 bg-primary-50 font-semibold text-primary-900' : 'border-gray-300'}`}>{label}</button>)}</div><details className="text-xs text-gray-600"><summary className="cursor-pointer">How attention indicators work</summary><p className="mt-2">Potential lateness uses a 30-minute grace period in the company time zone. No arrival confirmed does not prove absence; the technician may be working offline. These indicators do not change assignments or appointments.</p></details></section>
    <div className="rounded border bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">{!mapReady && <button className="rounded bg-primary-600 px-4 py-2 text-white" disabled={mapBusy} onClick={openMap}>{mapBusy ? 'Opening dispatch map…' : 'Show dispatch map'}</button>}{mapReady && <button type="button" className="rounded border px-4 py-2" aria-label="Open fullscreen dispatch map" onClick={() => setFullscreen(true)}>Fullscreen map</button>}{mapReady && lookup.pending > 0 && <button className="rounded border px-4 py-2" disabled={mapBusy} onClick={() => setLookupRequest(previous => ({ id: previous.id + 1, retry: false }))}>Locate next 25 service addresses</button>}{mapReady && lookup.failed > 0 && <button className="rounded border px-4 py-2" disabled={mapBusy} onClick={() => setLookupRequest(previous => ({ id: previous.id + 1, retry: true }))}>Retry unresolved addresses</button>}<span className="whitespace-nowrap">{filtered.length} jobs · {jobs.filter(job => !job.assignedTo).length} unassigned</span></div>
      {mapError && <p role="alert" className="text-red-700">{mapError}</p>}
      <div className={fullscreen ? 'fixed inset-0 z-40 bg-white' : 'relative'}><div ref={element} className={mapReady ? 'rounded bg-gray-100' : 'h-0'} style={mapReady ? { height: fullscreen ? '100dvh' : mapLayout.height } : undefined} aria-label="Dispatch map" />
        {mapReady && markerCount === 0 && <div role="status" className="absolute inset-0 flex items-center justify-center rounded bg-gray-100 p-6 text-center text-gray-700">{mapBusy ? 'Locating service addresses…' : mapError || 'No mapped jobs or shared team positions are available. Check service addresses or retry unresolved addresses.'}</div>}
        {fullscreen && <button type="button" className="absolute left-3 top-3 z-10 rounded bg-white px-4 py-2 font-semibold shadow" onClick={() => setFullscreen(false)}>Exit fullscreen</button>}
      </div>
      {mapReady && <MapResizeHandle height={mapLayout.height} onResize={mapLayout.resize} onReset={mapLayout.reset} />}
      <div className="flex flex-wrap gap-4 text-sm">{Object.entries(STATUS_COLORS).map(([label, color]) => <span key={label}><span style={{ color }}>●</span> {label}</span>)}</div>
      <p role="status" className="text-sm text-gray-600">{mapBusy && mapReady ? 'Locating up to 25 service addresses… ' : ''}{filtered.filter(job => position(job)).length} of {filtered.length} jobs mapped. {filtered.filter(job => !position(job)).length} jobs need a mapped address.{mapReady && lookup.pending > 0 ? ` ${lookup.pending} addresses remain for the next batch.` : ''}{mapReady && lookup.failed > 0 ? ` ${lookup.failed} addresses need review or retry.` : ''}</p><details className="text-xs text-gray-600"><summary className="cursor-pointer">Map location details</summary><p className="mt-2">Address lookup begins when you show the map; each batch contains at most 25 unique addresses. Map points resolved from driving routes are approximate road access points. Team positions use a distinct T marker.</p></details>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Dispatch jobs ({filtered.length})</h2><div className="flex items-center gap-3"><button type="button" className="text-sm underline" aria-pressed={view==='table'} onClick={()=>setPreferences({view:view==='table'?'cards':'table'})}>{view==='table'?'Show detailed cards':'Show compact table'}</button><button type="button" className="underline" aria-expanded={mapLayout.listOpen} onClick={mapLayout.toggleList}>{mapLayout.listOpen ? 'Collapse job and team lists' : 'Expand job and team lists'}</button></div></div>
    {mapLayout.listOpen && <div className="grid gap-5 lg:grid-cols-3"><div className="lg:col-span-2 space-y-3">
      {more && <p role="status">Showing the first 500 jobs for this date.</p>}
      {!filtered.length && <p>No jobs match these filters.</p>}
      {view==='table' && !!filtered.length && <div className="overflow-x-auto rounded border bg-white"><table className="min-w-[860px] w-full text-left text-sm"><thead className="bg-gray-50 text-xs uppercase text-gray-600"><tr><th className="p-2">Time</th><th className="p-2">Customer</th><th className="p-2">Service and property</th><th className="p-2">Technician</th><th className="p-2">Status</th><th className="p-2">Actions</th></tr></thead><tbody>{filtered.map(job=><tr key={job.id} className="border-t"><td className="whitespace-nowrap p-2">{formatClockTime(job.time)||'Time not set'}</td><td className="p-2">{job.customerName||'Customer'}</td><td className="p-2"><span className="font-medium">{job.serviceType||'Service'}</span><span className="block max-w-xs truncate text-xs text-gray-600" title={formatServiceAddress(job)}>{formatServiceAddress(job)}</span>{exceptions.get(job.id)?.indicators.length>0&&<ExceptionIndicators value={exceptions.get(job.id)}/>}</td><td className="p-2">{technicianDisplayName(team.find(row=>row.id===job.assignedTo)||{assignedToName:job.assignedToName},job.assignedTo?'Technician name unavailable':'Unassigned')}</td><td className="p-2"><JobStatusBadge status={job.status} overdue={exceptions.get(job.id)?.overdue}/></td><td className="p-2"><div className="flex flex-wrap gap-2"><button className="text-primary-700 underline" onClick={event=>openDetails(job,event.currentTarget)}>Details</button><button className="text-primary-700 underline" disabled={!can('jobs.schedule')} onClick={()=>setAppointmentChange({jobId:job.id})}>Reassign / Reschedule</button>{(jobAddress(job)||position(job))&&<a className="text-primary-700 underline" href={googleNavigation([{...job,address:jobAddress(job),location:position(job)}])} target="_blank" rel="noreferrer">Navigate</a>}<button className="text-primary-700 underline" onClick={()=>setNearbyJob(job)}>Nearby staff</button></div></td></tr>)}</tbody></table></div>}
      {view==='table' && nearbyJob && filtered.some(job => job.id === nearbyJob.id) && <section className="space-y-2 rounded border bg-emerald-50 p-3 text-sm" aria-label="Nearby on-duty staff"><div className="flex items-center justify-between gap-2"><strong>Nearby on-duty staff for {nearbyJob.customerName || 'this job'}</strong><button className="underline" onClick={() => setNearbyJob(null)}>Close nearby staff</button></div><p>Approximate straight-line distances from recent GPS fixes, not driving time.</p>{!position(nearbyJob) ? <p>Show the dispatch map to locate this service address.</p> : nearestOnDuty(roster, position(nearbyJob), Number(now), policy.freshAfterSeconds).length ? nearestOnDuty(roster, position(nearbyJob), Number(now), policy.freshAfterSeconds).map(row => <div key={row.memberId} className="flex flex-wrap items-center justify-between gap-2"><span>{row.name} · {(row.distance / 1609.344).toFixed(1)} mi</span><button className="underline" disabled={busy || !can('jobs.assign')} onClick={() => assign(nearbyJob, row.memberId)}>Assign to {row.name}</button></div>) : <p>No on-duty staff have a recent, sufficiently accurate location.</p>}</section>}
      {view==='cards' && filtered.map(job => <article key={job.id} className="rounded border bg-white p-3 space-y-2" style={{ borderLeft: `5px solid ${STATUS_COLORS[job.status] || '#6b7280'}` }}>
        <button className="font-semibold underline" onClick={event => openDetails(job, event.currentTarget)}>{job.customerName || 'Customer'} · {job.serviceType}</button><div className="flex flex-wrap items-center gap-2"><AppointmentKindBadge job={job} outcome /><JobStatusBadge status={job.status} overdue={exceptions.get(job.id)?.overdue} /></div><p>{formatClockTime(job.time) || 'Time not set'} · {formatServiceAddress(job)}</p>
        {scheduleWarning(job, now, company?.timeZone) && <p className="text-amber-800">{scheduleWarning(job, now, company?.timeZone)} · schedule-based, not a traffic prediction</p>}
        <ExceptionIndicators value={exceptions.get(job.id)} />
        {!!job.operationalAlerts?.filter(alert => alert.active && ['critical', 'important'].includes(alert.severity)).length && <p role="status" className="text-sm font-semibold text-amber-800">⚠ {job.operationalAlerts.filter(alert => alert.active && ['critical', 'important'].includes(alert.severity)).length} important or critical alert(s) · Open job details to review</p>}
        <label>Assigned to <SelectControl aria-label={`Assign ${job.customerName || job.id}`} className="rounded border-gray-300" value={job.assignedTo || ''} disabled={busy || !can('jobs.assign')} onChange={e => assign(job, e.target.value)}><option value="">Unassigned</option>{job.assignedTo && !assignableTeam.some(row => row.id === job.assignedTo) && <option value={job.assignedTo} disabled>{technicianDisplayName(team.find(row => row.id === job.assignedTo) || { assignedToName: job.assignedToName }, 'Previously assigned technician')} (review assignment)</option>}{assignableTeam.map(row => <option value={row.id} key={row.id}>{technicianDisplayName(row)}</option>)}</SelectControl></label>
        <button type="button" className="text-sm font-medium text-primary-700 underline" disabled={!can('jobs.schedule')} onClick={() => setAppointmentChange({ jobId: job.id })}>Reassign / Reschedule</button>
        {job.assignmentNeedsAttention && <p role="status" className="text-sm font-medium text-amber-800">{job.assignmentReview || 'A dispatcher needs to assign this visit.'}</p>}
        {job.schedulingAttention?.suggestedDate && <p className="text-xs text-amber-800">Possible company-open date: {job.schedulingAttention.suggestedDate}. Check the customer, technician and property before rescheduling.</p>}
        {(jobAddress(job) || position(job)) && <a className="ml-3 underline" href={googleNavigation([{ ...job, address: jobAddress(job), location: position(job) }])} target="_blank" rel="noreferrer">Navigate</a>}
        <button className="ml-3 underline" onClick={() => setNearbyJob(job)}>Find nearby on-duty staff</button>
        {nearbyJob?.id === job.id && <section className="space-y-2 rounded bg-emerald-50 p-3" aria-label="Nearby on-duty staff"><strong>Nearby on-duty staff</strong><p className="text-xs">Approximate straight-line distances from current GPS fixes, not driving time. Office-only, off-duty, overdue and low-accuracy positions are excluded.</p>
          {!position(job) ? <p>Show the dispatch map to locate service addresses and compare distances for this job.</p> : <>
            {!nearestOnDuty(roster, position(job), Number(now), policy.freshAfterSeconds).length && <p>No on-duty staff have a recent, sufficiently accurate location.</p>}
            {nearestOnDuty(roster, position(job), Number(now), policy.freshAfterSeconds).map(row => <div key={row.memberId} className="flex flex-wrap items-center justify-between gap-2"><span>{row.name} · {(row.distance / 1609.344).toFixed(1)} mi · ±{Math.round(row.location.accuracy)} m</span><button className="underline" disabled={busy || !can('jobs.assign')} onClick={() => assign(job, row.memberId)}>Assign to {row.name}</button></div>)}
          </>}
          <button className="text-sm underline" onClick={() => setNearbyJob(null)}>Close nearby staff</button>
        </section>}
      </article>)}
    </div><aside className="space-y-2"><h2 className="font-semibold">Team shifts, locations and routes</h2><details className="text-xs text-gray-600"><summary className="cursor-pointer">Shift and GPS freshness details</summary><p className="mt-2">Staff start and end their shift in the mobile app. GPS updates target every {policy.intervalMinutes} minutes while on duty, including between jobs. Shift status and GPS freshness are separate. This board refreshes every 30 seconds.</p></details>
      {team.map(row => { const staff = { ...row, ...(roster.find(item => item.memberId === row.id) || { memberId: row.id, dutyStatus: 'unknown', location: locations.find(item => item.memberId === row.id) }) }; return <div key={row.id} className="space-y-1 rounded border bg-white p-2"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{technicianDisplayName(row)}</strong><button className="text-sm underline" onClick={() => changeRoute(row.id)}>Open daily route</button></div><TeamLocationStatus member={staff} now={now} freshAfterSeconds={policy.freshAfterSeconds} /><details><summary className="cursor-pointer text-sm">Availability</summary><StaffAvailabilityEditor companyId={company?.id} member={staff} allowed={['owner', 'manager'].includes(role)} onChanged={load} /></details></div>; })}
    </aside></div>}
    {routeMember && <section className="rounded border bg-white p-5"><button className="mb-4 underline" onClick={() => changeRoute('')}>Close route planner</button><RoutesPage key={`${date}:${routeMember}`} initialDate={date} initialMemberId={routeMember} /></section>}
  </div>{currentSelection && <div inert={appointmentChange ? true : undefined}><DispatchJobDetails job={currentSelection} fullscreen={fullscreen} onClose={closeDetails} returnFocus={opener.current} fallbackFocus={heading.current} destination={position(currentSelection)} exceptionState={exceptions.get(currentSelection.id) || deriveJobExceptions(currentSelection, { now, timeZone: company?.timeZone })} canManageRequests={can('jobs.assign')} onExceptionChanged={exceptionChanged} onAssign={assign} assignmentTeam={assignableTeam} assigning={busy} /></div>}{appointmentChange && jobs.find(job => job.id === appointmentChange.jobId) && <DispatchAppointmentChange key={appointmentChange.jobId} job={jobs.find(job => job.id === appointmentChange.jobId)} team={assignableTeam} companyId={company?.id} timeZone={company?.timeZone} initialMemberId={appointmentChange.memberId} onClose={() => setAppointmentChange(null)} onSaved={async () => { setAppointmentChange(null); toast.success('Appointment updated.'); await jobsQuery.refetch(); await invalidate(['jobs', 'route', 'calendar']); }} />}</>;
}

function ExceptionIndicators({ value }) {
  if (!value?.indicators.length) return null;
  return <ul aria-label="Job exceptions" className="flex flex-wrap gap-2">{value.indicators.map(indicator => <li key={indicator.code} title={indicator.detail} className="rounded bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">{indicator.label}</li>)}</ul>;
}

function JobExceptionReview({ job, value, allowed, onChanged, onAssign, assignmentTeam, assigning }) {
  const [retained, setRetained] = useState(job.reassignmentRequest), [explanation, setExplanation] = useState(''), [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const locked = useRef(false), attempts = useRef(new Map()), generation = useRef(0), mounted = useRef(false);
  const pending = job.reassignmentRequest?.status === 'pending' ? job.reassignmentRequest : null;
  const dirty = !!explanation.trim(), request = dirty && retained ? retained : pending || retained;
  const changedRequest = !!(dirty && pending && retained && (pending.id !== retained.id || pending.revision !== retained.revision));
  const { confirmDiscard } = useUnsavedChanges(dirty, { scope: `job:${job.id}`, message: 'Your reassignment review explanation has not been saved. Leave without saving it?' });
  useEffect(() => { mounted.current = true; const lifecycle = generation, sequence = ++lifecycle.current; return () => { mounted.current = false; if (sequence === lifecycle.current) lifecycle.current++; }; }, [job.id]);
  useEffect(() => { if (!dirty && !locked.current) { setRetained(pending); setError(''); } }, [pending, dirty]);
  const act = async action => {
    if (!allowed || !pending || changedRequest || locked.current) return;
    locked.current = true; setBusy(true); setError(''); setMessage(''); const ticket = generation.current;
    const fingerprint = JSON.stringify([action, job.id, pending.id, pending.revision, job.updatedAt, explanation.trim()]);
    if (!attempts.current.has(fingerprint)) attempts.current.set(fingerprint, crypto.randomUUID());
    try {
      const result = await callWorkspace('rlJobException', { action, jobId: job.id, requestId: pending.id, operationId: attempts.current.get(fingerprint), expectedVersion: job.updatedAt || null, expectedRevision: pending.revision, explanation: explanation.trim() });
      if (!mounted.current || ticket !== generation.current) return;
      setExplanation(''); setRetained(null); setMessage(action === 'resolve' ? 'Reassignment request resolved. The assignment is unchanged.' : 'Reassignment request dismissed. The assignment is unchanged.'); toast.success(action === 'resolve' ? 'Reassignment request resolved.' : 'Reassignment request dismissed.');
      try { await onChanged(result); } catch { if (mounted.current && ticket === generation.current) setError('The request was saved, but the board could not refresh. Refresh dispatch to see current requests.'); }
    } catch (failure) { if (mounted.current && ticket === generation.current) { setError(failure.message || 'This request could not be updated. Review the latest job and retry.'); toast.error(failure.message || 'Request update failed.'); } }
    finally { locked.current = false; if (mounted.current && ticket === generation.current) setBusy(false); }
  };
  if (!value?.needsAttention && !request && !message && !dirty) return null;
  return <section aria-label="Operational exception review" className="space-y-3 rounded border border-amber-200 bg-amber-50 p-4"><h3 className="font-semibold">Operational attention</h3><ExceptionIndicators value={value} />{value?.indicators.filter(indicator => indicator.code !== 'reassignment-requested').map(indicator => <p key={indicator.code} className="text-sm">{indicator.detail}</p>)}
    {request && <div className="space-y-2"><h4 className="font-semibold">Reassignment request</h4><p>{REASSIGNMENT_REASONS[request.reason] || 'Management review requested'}</p>{request.requestedAt && <p className="text-sm">Requested {new Date(request.requestedAt).toLocaleString()}</p>}{request.notes && <p className="whitespace-pre-wrap break-words">{request.notes}</p>}{!pending && <p role="status">This request is no longer pending. Any unfinished explanation is retained here for review.</p>}
      {changedRequest && <p role="alert">A newer reassignment request is available. Your unfinished explanation is retained; review the latest request before resolving it.</p>}
      {allowed && <><label className="block text-sm font-medium">Resolution explanation (optional)<textarea aria-label="Reassignment resolution explanation" maxLength={2000} value={explanation} disabled={busy} onChange={event => setExplanation(event.target.value)} className="input-field mt-1 block w-full" /></label><div className="flex flex-wrap gap-2"><button className="btn-secondary" disabled={busy || !pending || changedRequest} onClick={() => act('resolve')}>Resolve request</button><button className="btn-secondary" disabled={busy || !pending || changedRequest} onClick={() => act('dismiss')}>Dismiss request</button>{changedRequest && <button className="btn-secondary" disabled={busy} onClick={async () => { if (await confirmDiscard()) { setExplanation(''); setRetained(pending); setError(''); } }}>Review latest request</button>}</div></>}
    </div>}
    {allowed && <div className="space-y-2 border-t border-amber-200 pt-3"><label className="block text-sm font-medium">Reassign through checked scheduling<SelectControl aria-label="Reassign selected job" className="input-field mt-1 block w-full" value={job.assignedTo || ''} disabled={busy || assigning} onChange={async event => { const result = await onAssign(job, event.target.value); if (mounted.current && result?.error) setError(result.error); else if (mounted.current && result?.success) { setError(''); setMessage('Job assignment updated. Existing work is retained.'); } }}><option value="">Unassigned</option>{job.assignedTo && !assignmentTeam.some(row => row.id === job.assignedTo) && <option value={job.assignedTo} disabled>Current assignee (review assignment)</option>}{assignmentTeam.map(row => <option key={row.id} value={row.id}>{technicianDisplayName(row)}</option>)}</SelectControl></label><p className="text-xs">Availability and the latest assignment are checked on save. Reassigning resolves a pending request and preserves existing work.</p>{job.status === 'in-progress' && <p className="text-sm font-medium">Work is in progress. An explicit management review is required before changing assignment.</p>}</div>}
    {error && <p role="alert" className="text-red-800">{error}</p>}{message && <p role="status">{message}</p>}
  </section>;
}

function DispatchJobDetails({ job, fullscreen = false, onClose, returnFocus, fallbackFocus, destination, exceptionState, canManageRequests, onExceptionChanged, onAssign, assignmentTeam, assigning }) {
  const panel = useRef(null), close = useRef(null), detailScroll = useRef(null);
  const [tab, setTab] = useState('Overview');
  const criticalCount = (job.operationalAlerts || []).filter(alert => alert.active && alert.severity === 'critical').length;
  const selectTab = value => { setTab(value); if (detailScroll.current) detailScroll.current.scrollTop = 0; };
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; close.current?.focus();
    const onKey = event => {
      // Photo deletion uses ConfirmProvider's higher overlay. Its Escape/focus
      // belongs to that confirmation while it is open, not to this drawer.
      if ([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(dialog => dialog !== panel.current && !panel.current?.contains(dialog))) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      else if (event.key === 'Tab' && !fullscreen) {
        const controls = [...(panel.current?.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])') || [])].filter(node => !node.hidden && node.getClientRects().length > 0 && node.getAttribute('type') !== 'hidden');
        const first = controls[0], last = controls.at(-1);
        if (!first) { event.preventDefault(); panel.current?.focus(); }
        else if (!panel.current?.contains(document.activeElement) || event.shiftKey && document.activeElement === first) { event.preventDefault(); (event.shiftKey ? last : first)?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); document.body.style.overflow = previousOverflow; const target = returnFocus?.isConnected === false ? fallbackFocus : returnFocus || fallbackFocus; target?.focus?.({ preventScroll: true }); };
  }, [onClose, returnFocus, fallbackFocus, fullscreen]);
  return <div className={`fixed inset-0 z-50 flex justify-end ${fullscreen ? 'pointer-events-none' : 'bg-gray-900/50'}`} onMouseDown={event => { if (!fullscreen && event.target === event.currentTarget) onClose(); }} data-testid="job-details-backdrop">
    <section ref={panel} role="dialog" aria-modal={fullscreen ? 'false' : 'true'} aria-labelledby="dispatch-job-title" tabIndex={-1} onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); onClose(); } }} className="pointer-events-auto flex h-[100dvh] w-full max-w-[680px] flex-col bg-white shadow-2xl">
      <div className="shrink-0 border-b p-3 sm:p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs text-gray-500">Job details</p><h2 id="dispatch-job-title" className="truncate text-lg font-bold" title={`${job.customerName || 'Customer'} · ${job.serviceType || 'Service visit'}`}>{job.customerName || 'Customer'} · {job.serviceType || 'Service visit'}</h2><div className="mt-1 flex flex-wrap items-center gap-2 text-sm"><JobStatusBadge status={job.status} overdue={exceptionState?.overdue} /><span>{technicianDisplayName(assignmentTeam.find(row => row.id === job.assignedTo) || { assignedToName: job.assignedToName }, job.assignedTo ? 'Technician name unavailable' : 'Unassigned')}</span>{!!criticalCount && <span className="font-semibold text-red-700">⚠ {criticalCount} active critical {criticalCount === 1 ? 'alert' : 'alerts'}</span>}</div></div><button ref={close} aria-label="Close details" className="btn-primary min-h-11 shrink-0 px-3" onClick={onClose}>× Close</button></div></div>
      <nav role="tablist" aria-label="Dispatch job detail sections" className="flex shrink-0 gap-1 overflow-x-auto border-b p-2">{['Overview','Property','Service','Photos','History'].map(name=><button key={name} type="button" role="tab" aria-selected={tab===name} tabIndex={tab===name?0:-1} onClick={()=>selectTab(name)} onKeyDown={event=>{const tabs=['Overview','Property','Service','Photos','History'];const at=tabs.indexOf(tab);const next=event.key==='ArrowRight'?(at+1)%tabs.length:event.key==='ArrowLeft'?(at+tabs.length-1)%tabs.length:-1;if(next>=0){event.preventDefault();selectTab(tabs[next]);event.currentTarget.parentElement?.querySelectorAll('[role="tab"]')[next]?.focus();}}} className={`shrink-0 rounded px-3 py-2 text-sm font-medium ${tab===name?'bg-primary-700 text-white':'text-gray-700 hover:bg-gray-100'}`}>{name}</button>)}</nav>
      <div ref={detailScroll} role="tabpanel" aria-label={`${tab} dispatch job details`} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        <div className={tab==='Overview'?'space-y-4':'hidden'}><div className="grid gap-2 text-sm sm:grid-cols-2"><p><strong>Appointment:</strong> {job.date} · {formatClockTime(job.time) || 'Time not set'}</p><p><strong>Duration:</strong> {formatDuration(job.estimatedDuration ?? job.duration)}</p><p><strong>Customer price:</strong> {formatCustomerPrice(job.totalCost)}</p><p><strong>Property:</strong> {formatServiceAddress(job)}</p></div>{(destination || jobAddress(job)) && <a className="inline-block underline" href={googleNavigation([{ ...job, address: jobAddress(job), location: destination }])} target="_blank" rel="noreferrer">Navigate to service location</a>}{job.dispatchNotes && <p className="whitespace-pre-wrap text-sm"><strong>Job instructions:</strong> {job.dispatchNotes}</p>}<JobExceptionReview key={'exception-' + job.id} job={job} value={exceptionState} allowed={canManageRequests} onChanged={onExceptionChanged} onAssign={onAssign} assignmentTeam={assignmentTeam} assigning={assigning} /><OperationalAlerts key={'alerts-' + job.id} target="job" jobId={job.id} assigneeName={job.assignedToName} initialAlerts={job.operationalAlerts || []} canManage={canManageRequests} /></div>
        <div className={tab==='Property'?'space-y-4':'hidden'}>{job.customerId && (job.servicePropertyId || job.serviceProperty?.propertyId) ? <PropertyProfile customerId={job.customerId} propertyId={job.servicePropertyId || job.serviceProperty.propertyId} jobId={job.id} canManage={canManageRequests} /> : <p>No linked service property for this job.</p>}</div>
        <div className={tab==='Service'?'space-y-4':'hidden'}><JobWorkDetails key={'work-' + job.id} job={job} allowInquiryLink={canManageRequests} /><ServiceChecklist key={'form-' + job.id} job={job} /></div>
        <div className={tab==='Photos'?'space-y-4':'hidden'}><JobPhotos key={job.id} job={job} /></div>
        <div className={tab==='History'?'space-y-4':'hidden'}><JobChangeHistory job={job} /><JobApplicationLog job={job} /></div>
      </div>
    </section>
  </div>;
}
