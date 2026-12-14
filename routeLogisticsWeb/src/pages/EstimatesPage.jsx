import SelectControl from '../components/SelectControl';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import CustomerService from '../services/customerService';
import { callEstimate, prepareEstimatePhoto, previewEstimatePdf, downloadEstimatePdf, requestEstimatePdf } from '../services/estimateService';
import { blankEstimate, blankLine, draftFromEstimate, estimateInput, money, conversionInput } from '../utils/estimateDraft';
import toast from 'react-hot-toast';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import ServicePropertyEligibility from '../components/ServicePropertyEligibility';
import TimeSelect from '../components/TimeSelect';
import AddressValidationNotice from '../components/AddressValidationNotice';
import { useWorkspaceQuery } from '../hooks/useWorkspaceQuery';
import { workspaceAccessError } from '../services/workspaceQueryPolicy';
import { formatPhone, displayPhone } from '../utils/format';
import NoteVisibilityBadge from '../components/NoteVisibilityBadge';
import PdfPreviewDialog from '../components/PdfPreviewDialog';
import EstimateListPanel from '../components/EstimateListPanel';
import { useScopedScreenPreferences } from '../hooks/useScopedScreenPreferences';
import { compareGridRows, defaultGridDirection } from '../utils/gridSort';
const button = 'rounded bg-emerald-700 px-4 py-2 font-medium text-white disabled:opacity-50';
const secondary = 'rounded border border-gray-300 bg-white px-4 py-2 font-medium disabled:opacity-50';
const card = 'rounded-xl border bg-white p-5 space-y-4';
const estimateTabs = [
  ['details', 'Details'], ['scope', 'Scope & Pricing'], ['photos', 'Photos'],
  ['review', 'Review & Send'], ['history', 'History'],
];
const companyTime = (value, timeZone) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time unavailable';
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: timeZone || 'America/Los_Angeles' }).format(date);
};
const draftFingerprint = value => { try { return JSON.stringify(estimateInput(value)); } catch { return null; } };
const estimateSortValue = (row, key) => {
  switch (key) {
    case 'number': return row.estimateNumber;
    case 'customer': return row.customerName || row.recipient?.name || row.prospect?.name;
    case 'service': return row.title || row.serviceType;
    case 'created': return row.createdAt || row.updatedAt;
    case 'status': return row.status || 'draft';
    case 'total': return Number.isFinite(row.totalCents) ? row.totalCents : null;
    default: return '';
  }
};
export default function EstimatesPage() {
  const { can, currentUser, company, role } = useAuth(), allowed = can('estimates.manage');
  const locationSearch = typeof window === 'undefined' ? '' : window.location?.search || '', searchParams = new URLSearchParams(locationSearch);
  const scope = [currentUser?.uid, company?.id, role].join(':');
  const [viewPreferences, setViewPreferences, resetViewPreferences] = useScopedScreenPreferences(scope, 'estimates', { listView: 'table', listSearch: '', listStatus: 'all', listFrom: '', listTo: '', listSort: 'newest', listSortDirection: 'asc' }, {
    listView: value => ['table', 'cards'].includes(value), listSort: value => ['newest', 'oldest', 'number', 'customer', 'service', 'created', 'status', 'total'].includes(value),
    listSortDirection: value => ['asc', 'desc'].includes(value),
    listStatus: value => typeof value === 'string' && value.length <= 40,
    listFrom: value => !value || /^\d{4}-\d{2}-\d{2}$/.test(value), listTo: value => !value || /^\d{4}-\d{2}-\d{2}$/.test(value),
  });
  const { listView, listSearch, listStatus, listFrom, listTo, listSort, listSortDirection } = viewPreferences;
  const activeSort = ['newest', 'oldest'].includes(listSort) ? 'created' : listSort;
  const activeDirection = listSort === 'newest' ? 'desc' : listSort === 'oldest' ? 'asc' : listSortDirection;
  const setListView = value => setViewPreferences({ listView: value });
  const setListSearch = value => setViewPreferences({ listSearch: value });
  const setListStatus = value => setViewPreferences({ listStatus: value });
  const setListFrom = value => setViewPreferences({ listFrom: value });
  const setListTo = value => setViewPreferences({ listTo: value });
  const setListSort = value => setViewPreferences({ listSort: value, listSortDirection: defaultGridDirection(value) });
  const toggleListSort = value => setViewPreferences({ listSort: value, listSortDirection: activeSort === value ? activeDirection === 'asc' ? 'desc' : 'asc' : defaultGridDirection(value) });
  const [emailEnabled, setEmailEnabled] = useState(false), [openingId, setOpeningId] = useState('');
  const [editing, setEditing] = useState(false), [record, setRecord] = useState(null), [draft, setDraft] = useState(blankEstimate), [photos, setPhotos] = useState([]), [versions, setVersions] = useState([]);
  const [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false), [uncertain, setUncertain] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState(''), [confirm, setConfirm] = useState(null), [schedule, setSchedule] = useState({ date: '', time: '09:00' });
  const [createCustomer, setCreateCustomer] = useState(false), [conversionCustomerId, setConversionCustomerId] = useState(''), [delivery, setDelivery] = useState(null), [deliveryEmail, setDeliveryEmail] = useState('');
  const [estimatePermissions, setEstimatePermissions] = useState({}), [reviewComments, setReviewComments] = useState(''), [revisionReason, setRevisionReason] = useState('');
  const [draftAddressValidation, setDraftAddressValidation] = useState(null), [scheduleAddressValidation, setScheduleAddressValidation] = useState(null);
  const [activeTab, setActiveTab] = useState('details');
  const [pdf, setPdf] = useState(null);
  const alive = useRef(false), generation = useRef(0), locked = useRef(false), pendingSave = useRef(null), photoRef = useRef(photos); photoRef.current = photos;
  const tabMemory = useRef(new Map()), tabPanel = useRef(null), stickyHeaderRef = useRef(null);
  const previewUrls = useRef(new Set());
  const savedDraft = useRef(null), deepLinkHandled = useRef('');
  useEffect(() => () => { if (pdf?.url) URL.revokeObjectURL(pdf.url); }, [pdf]);
  const estimatesQuery = useWorkspaceQuery(['estimates'], () => callEstimate('list'), { enabled: allowed });
  const customersQuery = useWorkspaceQuery(['customers', 'estimate-catalog', 5000], async () => {
    let after = null, all = [];
    do {
      const page = await CustomerService.getCustomers(500, after);
      if (!page.success) throw Object.assign(new Error(page.error || 'Customer choices could not be loaded.'), { code: page.code });
      all.push(...page.customers); after = page.hasMore ? page.lastDoc : null;
    } while (after && all.length < 5000);
    return { customers: all };
  }, { enabled: allowed, intervalMs: 300000 });
  const rows = estimatesQuery.data?.estimates || [], quoteNeededVisits = estimatesQuery.data?.quoteNeededVisits || [], customers = customersQuery.data?.customers || [];
  const filteredRows = rows.filter(estimate => {
    const query = listSearch.trim().toLowerCase();
    const date = String(estimate.createdAt || estimate.updatedAt || '').slice(0, 10);
    return (listStatus === 'all' || estimate.status === listStatus)
      && (!query || [estimate.customerName, estimate.recipient?.name, estimate.prospect?.name, estimate.estimateNumber, estimate.title, estimate.serviceType].some(value => String(value || '').toLowerCase().includes(query)))
      && (!listFrom || date >= listFrom) && (!listTo || date <= listTo);
  }).sort((a, b) => compareGridRows(a, b, activeSort, activeDirection, estimateSortValue));
  const reviewRows = filteredRows.filter(estimate => estimate.status === 'submitted-for-review');
  const otherRows = filteredRows.filter(estimate => estimate.status !== 'submitted-for-review');
  const estimateMetrics = { drafts: rows.filter(row => row.status === 'draft').length, awaiting: rows.filter(row => row.status === 'submitted-for-review').length, approved: rows.filter(row => ['approved', 'approved-for-delivery'].includes(row.status)).length, sent: rows.filter(row => row.status === 'sent').length };
  const enabled = estimatesQuery.data?.enabled === true, detailId = record?.id || openingId;
  const detailQuery = useWorkspaceQuery(['estimate', detailId], () => callEstimate('get', { estimateId: detailId }), { enabled: allowed && editing && !!detailId && !busy && !dirty && !uncertain });
  const sources = useRef(null), view = useRef(null), appliedId = useRef('');
  sources.current = { estimatesQuery, customersQuery, detailQuery };
  view.current = { record, editing, dirty, uncertain, busy, detailId };
  useUnsavedChanges(allowed && editing && (dirty || uncertain), { message: 'Your estimate input and selected photos have not been saved. Leave without saving?' });
  const current = useCallback(ticket => alive.current && ticket === generation.current, []);
  const load = useCallback(async () => {
    const result = await sources.current.estimatesQuery.refetch();
    if (result.error) throw result.error;
    return result.data;
  }, []);
  const refreshCustomers = async () => { const result = await sources.current.customersQuery.refetch(); if (result.error) throw result.error; };
  const refreshDetail = async () => { const result = await sources.current.detailQuery.refetch(); if (result.error) throw result.error; return result.data; };
  useEffect(() => { alive.current = true; const ticket = ++generation.current, urls = previewUrls.current; setEditing(false); setOpeningId(''); setRecord(null); setPhotos([]); setDirty(false); setUncertain(false); setDraftAddressValidation(null); setScheduleAddressValidation(null); pendingSave.current = null; appliedId.current = '';
    return () => { alive.current = false; generation.current = ticket + 1; urls.forEach(url => URL.revokeObjectURL(url)); urls.clear(); };
  }, [scope, allowed]);
  useEffect(() => { if (estimatesQuery.data) setEmailEnabled(estimatesQuery.data.emailEnabled === true); }, [estimatesQuery.data]);
  useEffect(() => {
    const result = detailQuery.data, state = view.current, value = result?.estimate;
    if (!value || !state.editing || state.dirty || state.uncertain || state.busy || value.id !== state.detailId) return;
    const before = state.record, ranks = { draft: 0, 'changes-requested': 1, 'submitted-for-review': 2, 'approved-for-delivery': 3, sent: 4, 'revision-requested': 5, declined: 5, approved: 6, converted: 7 };
    // A retained query snapshot must not roll a just-saved version or completed
    // approval/conversion back while the invalidated read is in flight.
    if (before?.id === value.id && (value.version < before.version || value.version === before.version && (ranks[value.status] ?? 0) < (ranks[before.status] ?? 0))) return;
    setRecord(value); savedDraft.current = draftFingerprint(draftFromEstimate(value)); setDraft(draftFromEstimate(value));
    if (appliedId.current !== value.id) { setSchedule({ date: '', time: '09:00', serviceProperty: value.serviceProperty, serviceCategory: value.serviceCategory || '' }); appliedId.current = value.id; }
    setPhotos(previous => (result.photos || []).map(photo => ({ ...previous.find(row => row.remoteId === photo.id), ...photo, remoteId: photo.id, attached: true, includeInVersion: true })));
    setVersions(result.versions || []); setEmailEnabled(result.emailEnabled === true); setDelivery(result.delivery || null); setDeliveryEmail(result.delivery?.recipient || value.recipient?.email || ''); setEstimatePermissions(result.permissions || {});
  }, [detailQuery.data, editing, dirty, uncertain, busy, detailId]);
  useEffect(() => {
    if (!editing) return;
    if (typeof requestAnimationFrame !== 'function') return;
    const frame = requestAnimationFrame(() => {
      const panel = tabPanel.current;
      if (!panel) return;
      panel.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      const headerBottom = stickyHeaderRef.current?.getBoundingClientRect?.().bottom;
      const panelTop = panel.getBoundingClientRect?.().top;
      if (Number.isFinite(headerBottom) && Number.isFinite(panelTop) && typeof window !== 'undefined' && typeof window.scrollBy === 'function') {
        window.scrollBy({ top: panelTop - headerBottom - 12, behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [activeTab, editing]);
  useEffect(() => {
    const estimateId = searchParams.get('estimate'), visitId = searchParams.get('visit'), key = estimateId ? `estimate:${estimateId}` : visitId ? `visit:${visitId}` : '';
    if (!allowed || !enabled || !key || deepLinkHandled.current === key || locked.current) return;
    deepLinkHandled.current = key;
    if (estimateId) { open({ id: estimateId }); return; }
    run(async ticket => {
      const result = await callEstimate('visit-context', { visitId }); if (!current(ticket)) return;
      if (result.estimate) { setOpeningId(result.estimate.id); setEditing(true); return; }
      const next = { ...blankEstimate(), ...result.context, scopeOfWork: '', lineItems: [blankLine('labor'), blankLine('material')] };
      setOpeningId(''); setRecord(null); setDraft(next); setPhotos([]); setVersions([]); setEditing(true); setDirty(true); setMessage('Estimate visit loaded. Add the scope and pricing, then save the draft.');
    });
  // The deep-link operation is deliberately fenced by deepLinkHandled. Adding
  // render-local action functions here would rerun the effect on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, enabled, locationSearch]);
  useEffect(() => {
    if ([estimatesQuery.error, customersQuery.error, detailQuery.error].some(workspaceAccessError)) { setEditing(false); setOpeningId(''); setRecord(null); setPhotos([]); }
  }, [estimatesQuery.error, customersQuery.error, detailQuery.error]);
  const change = (name, value) => { if (locked.current || uncertain) return; const next = { ...draft, ...(typeof name === 'object' ? name : { [name]: value }) }, fingerprint = draftFingerprint(next); setDraftAddressValidation(null); setDraft(next); setDirty(!record || fingerprint === null || fingerprint !== savedDraft.current || photoRef.current.some(photo => !photo.attached)); };
  const changeSchedule = values => { if (locked.current) return; setScheduleAddressValidation(null); setSchedule(previous => ({ ...previous, ...values })); };
  const run = async (work, addressTarget = 'draft') => { if (locked.current) return; locked.current = true; const ticket = generation.current; setBusy(true); setError(''); setMessage(''); if (addressTarget === 'schedule') setScheduleAddressValidation(null); else setDraftAddressValidation(null);
    try { await work(ticket); } catch (failure) { if (current(ticket)) {
      const validation = failure.details?.addressValidation;
      const addressRejected = validation && ['confirmation-required', 'invalid', 'unavailable'].includes(validation.status);
      const areaRejected = typeof failure.details?.serviceArea?.status === 'string';
      if (addressRejected) {
        if (addressTarget === 'schedule') setScheduleAddressValidation(validation);
        else setDraftAddressValidation(validation);
      }
      if (addressRejected || areaRejected) {
        // A structured validation rejection is a definite no-commit response.
        // Other transport failures keep the pending operation for safe retry.
        if (addressTarget === 'draft') { pendingSave.current = null; setUncertain(false); }
        setConfirm(null);
      }
      const detail = failure.message || 'The estimate operation failed. Your draft and selected photos are retained.'; setError(detail); toast.error(detail);
    } }
    finally { if (current(ticket)) { locked.current = false; setBusy(false); } }
  };
  const open = estimate => { if (locked.current) return; setActiveTab(tabMemory.current.get(estimate.id) || 'details'); setOpeningId(estimate.id); setRecord(null); setEditing(true); setDirty(false); setUncertain(false); setPhotos([]); setVersions([]); setDelivery(null); setDeliveryEmail(''); setConfirm(null); setError(''); setMessage(''); setCreateCustomer(false); setConversionCustomerId(''); setDraftAddressValidation(null); setScheduleAddressValidation(null); pendingSave.current = null; appliedId.current = ''; };
  const openPdf = () => run(async ticket => {
    const result = await requestEstimatePdf(record.id, record.version);
    if (!current(ticket)) return;
    const bytes = Uint8Array.from(atob(result.dataUri.split(',')[1]), character => character.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    setPdf({ url, name: result.filename });
  });
  const closePdf = () => { if (pdf?.url) URL.revokeObjectURL(pdf.url); setPdf(null); };
  const newEstimate = () => { setActiveTab('details'); setOpeningId(''); setRecord(null); setDraft(blankEstimate()); setPhotos([]); setVersions([]); setDelivery(null); setDeliveryEmail(''); setEditing(true); setDirty(true); setError(''); setMessage(''); setDraftAddressValidation(null); setScheduleAddressValidation(null); pendingSave.current = null; appliedId.current = ''; };
  const createFromVisit = visit => run(async ticket => {
    const result = await callEstimate('visit-context', { visitId: visit.id }); if (!current(ticket)) return;
    if (result.estimate) { setOpeningId(result.estimate.id); setEditing(true); return; }
    const next = { ...blankEstimate(), ...result.context, scopeOfWork: '', lineItems: [blankLine('labor'), blankLine('material')] };
    setOpeningId(''); setRecord(null); setDraft(next); setPhotos([]); setVersions([]); setEditing(true); setDirty(true);
    setMessage('Completed estimate visit loaded. Review its job evidence, then add scope and pricing. Nothing is sent to the customer automatically.');
  });
  const save = () => run(async ticket => {
    let next = record, values = { ...estimateInput(draft), photoIds: photoRef.current.filter(photo => photo.includeInVersion !== false).map(photo => photo.remoteId).filter(Boolean) }, contentSaved = false;
    const persist = async data => { if (!pendingSave.current) pendingSave.current = { operationId: crypto.randomUUID(), ...(next ? { estimateId: next.id, expectedVersion: next.version } : {}), data }; setUncertain(true);
      const result = await callEstimate('save', pendingSave.current); if (!current(ticket)) return null; next = result.estimate; pendingSave.current = null; contentSaved = true; setUncertain(false); setRecord(next); if (!record && next.status === 'draft') setEstimatePermissions(previous => ({ ...previous, canEdit: true })); setDeliveryEmail(next.recipient?.email || ''); return next; };
    if (!next || pendingSave.current || next.status !== 'draft' || !photoRef.current.some(photo => !photo.remoteId)) { if (!(await persist(values))) return; }
    const uploaded = photoRef.current.filter(photo => photo.includeInVersion !== false);
    for (let index = 0; index < uploaded.length; index++) { let photo = uploaded[index]; if (photo.remoteId) continue;
      if (!photo.compressed) { photo = { ...photo, compressed: await prepareEstimatePhoto(photo.file) }; if (!current(ticket)) return; uploaded[index] = photo; setPhotos([...uploaded]); }
      const result = await callEstimate('photo-upload', { estimateId: next.id, operationId: photo.id, base64: photo.compressed.base64, caption: photo.caption || '' }); if (!current(ticket)) return; uploaded[index] = { ...photo, remoteId: result.id }; setPhotos([...uploaded]);
    }
    const photoIds = uploaded.map(photo => photo.remoteId).filter(Boolean);
    if (photoIds.join() !== (next.photoIds || []).join() || (!contentSaved && dirty)) { values = { ...values, photoIds }; if (!(await persist(values))) return; }
    if (!current(ticket)) return; savedDraft.current = draftFingerprint(draftFromEstimate(next)); setDraft(draftFromEstimate(next)); setPhotos(uploaded.map(photo => ({ ...photo, attached: true }))); setDirty(false); setVersions(previous => [{ version: next.version, status: next.status, totalCents: next.totalCents }, ...previous.filter(item => item.version !== next.version)]); setMessage('Estimate saved. Totals and version were calculated on the server.'); toast.success('Estimate saved.'); try { await load(); } catch { if (current(ticket)) { const detail = 'Estimate saved, but the list could not be refreshed. Refresh the page when ready.'; setError(detail); toast.error(detail); } }
  });
  const choosePhotos = files => run(async ticket => { if (photos.length + files.length > 6) throw new Error('Attach up to six photos per estimate.');
    if (files.some(file => !file.type.startsWith('image/'))) throw new Error('Select image files for estimate photos.');
    const selected = files.map(file => { const previewUrl = URL.createObjectURL(file); previewUrls.current.add(previewUrl); return { id: crypto.randomUUID(), file, previewUrl, caption: '' }; });
    if (!current(ticket)) return;
    setPhotos(previous => [...previous, ...selected]); setDirty(true); setMessage('Photos selected. Save the estimate to upload and attach them to the next version.');
  });
  const beginDelivery = () => {
    const value = deliveryEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      const detail = 'Enter a valid estimate delivery email before sending.';
      setError(detail); toast.error(detail); return;
    }
    setConfirm('deliver');
  };
  const closeEstimate = () => {
    if (dirty || uncertain) setConfirm('leave');
    else if (record?.status === 'approved-for-delivery' && !['queued', 'sending', 'sent'].includes(delivery?.status)) setConfirm('delivery-choice');
    else setEditing(false);
  };
  const selectTab = tab => {
    if (tab === activeTab || !estimateTabs.some(([key]) => key === tab)) return;
    if (record?.id) tabMemory.current.set(record.id, tab);
    setActiveTab(tab);
  };
  if (!allowed) return <main className="p-8" role="alert">Estimate management is not available for your role.</main>;
  const editable = enabled && !record?.legacy && !record?.convertedJobId && !record?.jobId && (!record || estimatePermissions.canEdit === true && ['draft', 'submitted-for-review', 'changes-requested', 'revision-requested'].includes(record.status)), disabled = busy || uncertain || !editable;
  const canConvert = can('customers.manage') && can('jobs.schedule');
  const propertyValue = value => ({ address: value.serviceProperty?.address || '', serviceCategory: value.serviceCategory || '', exceptionId: value.serviceAreaExceptionId || null });
  const propertyChanges = value => ({ serviceProperty: { address: value.address }, serviceCategory: value.serviceCategory, serviceAreaExceptionId: value.exceptionId || null });
  const contactAddress = draft.customerId ? customers.find(customer => customer.id === draft.customerId)?.address || '' : draft.prospect.address;
  const input = (label, name, props = {}) => <label className="block text-sm font-medium">{label}<input className="mt-1 block w-full rounded border-gray-300" value={draft[name] || ''} disabled={disabled} onChange={event => change(name, event.target.value)} {...props} /></label>;
  const readError = estimatesQuery.error || customersQuery.error || detailQuery.error;
  const detailsReady = !!(draft.title?.trim() && draft.serviceType?.trim() && (draft.customerId || draft.prospect?.name?.trim()) && draft.serviceProperty?.address?.trim());
  const scopeReady = !!(draft.scopeOfWork?.trim() && draft.lineItems?.some(line => line.description?.trim()));
  const tabState = tab => {
    if (tab === 'details') return detailsReady && record && !dirty ? 'Complete' : 'Needs attention';
    if (tab === 'scope') return scopeReady && record && !dirty ? 'Complete' : 'Needs attention';
    if (tab === 'photos') { const included = photos.filter(photo => photo.includeInVersion !== false).length; return included ? `${included} selected` : 'Optional'; }
    if (tab === 'history') return versions.length ? `${versions.length} versions` : 'Optional';
    if (['approved', 'converted'].includes(record?.status)) return 'Customer accepted';
    if (record?.status === 'declined') return 'Customer declined';
    if (delivery?.status === 'sent') return 'Accepted by email service';
    if (delivery?.status === 'queued' || delivery?.status === 'sending') return 'Sending';
    if (record?.status === 'approved-for-delivery') return 'Approved';
    return record?.status === 'submitted-for-review' ? 'Awaiting approval' : 'Needs attention';
  };
  return <main className="mx-auto w-full max-w-[1720px] space-y-5 p-4 md:p-8"><header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Estimate Management</h1><p className="text-gray-600">Review field submissions, finalize pricing, preview the customer PDF, and authorize delivery.</p></div>{editing ? <button className={secondary} disabled={busy} onClick={closeEstimate}>Back to estimates</button> : <button className={button} disabled={busy || !enabled} onClick={newEstimate}>New photo estimate</button>}</header>
    {(error || readError) && <p role="alert" className="rounded border border-red-200 bg-red-50 p-4 text-red-800">{error || readError.message}</p>}{!!message && <p role="status" className="rounded bg-emerald-50 p-4 text-emerald-900">{message}</p>}
    {!enabled && <p className="rounded bg-amber-50 p-4 text-amber-900">New estimate workflows await production activation. Legacy estimates remain available for review.</p>}
    {!editing ? <><EstimateListPanel rows={filteredRows} metrics={estimateMetrics} view={listView} setView={setListView} search={listSearch} setSearch={setListSearch} status={listStatus} setStatus={setListStatus} from={listFrom} setFrom={setListFrom} to={listTo} setTo={setListTo} sort={activeSort} direction={activeDirection} setSort={setListSort} onSort={toggleListSort} onOpen={open} /><div className="flex flex-wrap items-center gap-3"><button className={secondary} disabled={busy} onClick={() => run(load)}>Refresh estimates</button><button className={secondary} onClick={resetViewPreferences}>Reset filters</button><p className={quoteNeededVisits.length ? 'rounded bg-amber-100 px-3 py-2 font-medium text-amber-950' : 'text-gray-600'}>Completed visits — quote needed: {quoteNeededVisits.length}</p><p className={reviewRows.length ? 'rounded bg-amber-100 px-3 py-2 font-medium text-amber-950' : 'text-gray-600'}>Draft estimates — awaiting review: {reviewRows.length}</p></div>
      {!!quoteNeededVisits.length && <section className="space-y-4"><h2 className="text-xl font-semibold">Completed Estimate Visits — Quote Needed</h2><p className="text-gray-600">These visits were completed without a submitted draft. Review the originating job evidence before creating pricing.</p><div className="grid gap-4 md:grid-cols-2">{quoteNeededVisits.map(visit => <article className={`${card} border-amber-400`} key={visit.id}><h3 className="text-lg font-semibold">{visit.customerName} · {visit.serviceType}</h3><p>{visit.serviceProperty?.address || 'Service property unavailable'}</p><p className="font-medium text-amber-900">Completed visit · quote needed</p><div className="flex flex-wrap gap-3"><a className={secondary} href={`/jobs?job=${encodeURIComponent(visit.id)}`}>Open job evidence</a><button className={button} disabled={busy} onClick={() => createFromVisit(visit)}>Create estimate from visit</button></div></article>)}</div></section>}
      {listView === 'cards' && !!reviewRows.length && <section className="space-y-4"><h2 className="text-xl font-semibold">Draft Estimates — Awaiting Management Review</h2><div className="grid gap-4 md:grid-cols-2">{reviewRows.map(estimate => <article className={`${card} border-amber-400`} key={estimate.id}><h3 className="text-lg font-semibold">{estimate.title || estimate.serviceType || 'Estimate draft'}</h3><p>{estimate.customerName || estimate.recipient?.name || estimate.prospect?.name || 'Customer'} · v{estimate.version}</p><p className="font-medium text-amber-900">Prepared by {estimate.preparedByName || 'field staff'} · review required</p>{Number.isFinite(estimate.totalCents) && <p className="text-xl font-semibold">{money(estimate.totalCents)}</p>}<div className="flex flex-wrap gap-3"><button className={secondary} disabled={busy} onClick={() => open(estimate)}>Review estimate</button>{estimate.sourceVisitId && <a className={secondary} href={`/jobs?job=${encodeURIComponent(estimate.sourceVisitId)}`}>Open job evidence</a>}</div></article>)}</div></section>}
      {listView === 'cards' && <section className="space-y-4"><h2 className="text-xl font-semibold">Other Estimates</h2><div className="grid gap-4 md:grid-cols-2">{otherRows.map(estimate => <article className={card} key={estimate.id}><h3 className="text-lg font-semibold">{estimate.title || estimate.serviceType || 'Legacy estimate'}</h3><p>{estimate.estimateNumber || 'Draft — unnumbered'}</p><p>{estimate.customerName || estimate.recipient?.name || estimate.prospect?.name || 'Customer'} · {estimate.status || 'Legacy'} · {estimate.legacy ? 'Read-only legacy' : `v${estimate.version}`}</p>{Number.isFinite(estimate.totalCents) && <p className="text-xl font-semibold">{money(estimate.totalCents)}</p>}<div className="flex flex-wrap gap-3"><button className={secondary} disabled={busy} onClick={() => open(estimate)}>Open estimate</button>{estimate.sourceVisitId && <a className={secondary} href={`/jobs?job=${encodeURIComponent(estimate.sourceVisitId)}`}>Open job evidence</a>}</div></article>)}</div>{!rows.length && <p className="p-8 text-center text-gray-600">No estimates yet.</p>}</section>}</> : openingId && !record ? <section className={card}><p role="status">{detailQuery.error ? 'The estimate could not be refreshed. Retry or return to the list.' : 'Loading estimate…'}</p>{detailQuery.error && <button className={secondary} onClick={() => detailQuery.refetch()}>Retry estimate</button>}</section> : <>
      <section ref={stickyHeaderRef} data-testid="estimate-sticky-header" className="sticky top-16 z-30 space-y-3 rounded-xl border bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm text-gray-600">{record?.customerName || record?.recipient?.name || draft.prospect?.name || customers.find(customer => customer.id === draft.customerId)?.name || 'New estimate'}</p><h2 className="text-xl font-bold">{'Estimate Details'}</h2><p className="font-medium">{draft.title || draft.serviceType || 'Untitled estimate'}</p><p className="text-sm">{record?.estimateNumber || 'Draft — unnumbered'}{record ? ' · Version ' + record.version : ''} · {Number.isFinite(record?.totalCents) ? money(record.totalCents) : 'Total calculated on save'}</p></div><div className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded bg-amber-50 px-2 py-1">{record?.status || 'Draft'}</span><span className="rounded bg-emerald-50 px-2 py-1">Email: {delivery?.status === 'sent' ? 'Accepted by email service' : delivery?.status || 'Not queued'}</span>{record?.customerDecision && <span className="rounded bg-gray-100 px-2 py-1">Customer: {record.customerDecision}</span>}</div></div>
        <nav role="tablist" aria-label="Estimate sections" className="flex flex-wrap gap-2">{estimateTabs.map(([key, label]) => <button type="button" key={key} id={`estimate-tab-${key}`} role="tab" aria-selected={activeTab === key} aria-controls="estimate-tab-panel" tabIndex={activeTab === key ? 0 : -1} onClick={() => selectTab(key)} onKeyDown={event => { const at = estimateTabs.findIndex(([name]) => name === activeTab); const next = event.key === 'ArrowRight' ? (at + 1) % estimateTabs.length : event.key === 'ArrowLeft' ? (at + estimateTabs.length - 1) % estimateTabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? estimateTabs.length - 1 : -1; if (next >= 0) { event.preventDefault(); selectTab(estimateTabs[next][0]); event.currentTarget.parentElement?.querySelectorAll('[role="tab"]')[next]?.focus(); } }} className={'rounded px-3 py-2 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 ' + (activeTab === key ? 'bg-emerald-700 text-white' : 'bg-gray-50 text-gray-800')}>{label}<small className="block opacity-80">{tabState(key)}</small></button>)}</nav>
        {editable && <div className="flex flex-wrap items-center gap-3"><button className={button} disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : uncertain ? 'Retry saved request' : 'Save estimate version'}</button>{dirty && <span className="text-sm text-amber-800">Unsaved changes</span>}</div>}
      </section>
      <div id="estimate-tab-panel" role="tabpanel" aria-labelledby={`estimate-tab-${activeTab}`} ref={tabPanel} className="space-y-5 focus:outline-none">
      {activeTab === 'review' && record && estimatePermissions.canStartRevision && <button className={secondary} disabled={busy || dirty || uncertain} onClick={() => { setRevisionReason(''); setConfirm('revision'); }}>Authorize revised version</button>}
      {activeTab === 'review' && record && !editable && enabled && <button className={secondary} disabled={busy} onClick={() => { setDraft({ ...draftFromEstimate(record), photoIds: [], sourceVisitId: null, inquiryId: null, servicePropertyId: null }); setRecord(null); setPhotos([]); setVersions([]); setDelivery(null); setConfirm(null); setDraftAddressValidation(null); setScheduleAddressValidation(null); setDirty(true); setMessage('New independent draft copied. Original approvals, visit links, photos and jobs remain unchanged. Add photos for this proposal.'); }}>Copy scope and pricing to a new draft</button>}
      {activeTab === 'photos' && <section className={card}><h2 className="text-lg font-semibold">Work photos · {photos.length}/6</h2>{editable && <div className="flex flex-wrap gap-4"><label className={secondary}>Choose photos<input type="file" accept="image/*" multiple disabled={disabled} className="sr-only" onChange={event => { const files = [...event.target.files]; event.target.value = ''; choosePhotos(files); }} /></label><label className={secondary}>Take a photo<input type="file" accept="image/*" capture="environment" disabled={disabled} className="sr-only" onChange={event => { const files = [...event.target.files]; event.target.value = ''; choosePhotos(files); }} /></label></div>}<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{photos.map((photo, index) => <div className="space-y-2" key={photo.id}>{photo.compressed?.dataUri || photo.previewUrl || photo.dataUri ? <img className="h-32 w-full rounded object-cover" src={photo.compressed?.dataUri || photo.previewUrl || photo.dataUri} alt={`Estimate work photo ${index + 1}`} /> : <button className={secondary} disabled={busy} onClick={() => run(async ticket => { const result = await callEstimate('photo-read', { estimateId: record.id, photoId: photo.remoteId }); if (current(ticket)) setPhotos(previous => previous.map(item => item.id === photo.id ? { ...item, dataUri: result.dataUri } : item)); })}>Load photo thumbnail {index + 1}</button>}{photo.caption && <p className="text-sm font-medium">{photo.caption}</p>}<p className="text-sm text-gray-600">{photo.attached ? 'Attached to saved version' : photo.remoteId ? 'Uploaded · save to attach' : 'Selected · retained for upload'}</p>{editable && <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={photo.includeInVersion !== false} disabled={disabled} onChange={event => { const includeInVersion = event.target.checked; setPhotos(previous => previous.map(item => item.id === photo.id ? { ...item, includeInVersion } : item)); setDirty(true); }} />Include in customer PDF</label>}{!photo.attached && <label className="block text-sm">Photo {index + 1} caption<input className="mt-1 w-full rounded border-gray-300" disabled={disabled} value={photo.caption || ''} onChange={event => { const caption = event.target.value; setPhotos(previous => previous.map(item => item.id === photo.id ? { ...item, caption } : item)); setDirty(true); }} /></label>}</div>)}</div></section>}
      {activeTab === 'details' && <div className="grid items-start gap-5 lg:grid-cols-2"><section className={card}><h2 className="text-lg font-semibold">Estimate details</h2>{input('Estimate title', 'title')}{input('Service type', 'serviceType')}</section><section className={card}><h2 className="text-lg font-semibold">Customer or prospect</h2><label className="block text-sm font-medium">Company customer<SelectControl className="mt-1 w-full rounded border-gray-300" disabled={disabled} value={draft.customerId || ''} onChange={event => change('customerId', event.target.value)}><option value="">Use a prospect</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</SelectControl></label>{!draft.customerId && ['name', 'email', 'phone', 'address'].map(name => <label className="block text-sm font-medium" key={name}>Prospect {name}<input className="mt-1 w-full rounded border-gray-300" type={name === 'email' ? 'email' : name === 'phone' ? 'tel' : 'text'} autoComplete={name === 'phone' ? 'tel' : undefined} disabled={disabled} value={name === 'phone' ? displayPhone(draft.prospect[name]) : draft.prospect[name] || ''} onChange={event => change('prospect', { ...draft.prospect, [name]: name === 'phone' ? formatPhone(event.target.value) : event.target.value })} /></label>)}<button className={secondary} disabled={busy} onClick={() => run(refreshCustomers)}>Refresh customer choices</button><p className="text-sm text-gray-600">Prospects can receive proposals. After approval, explicitly link a matching existing customer or create a customer from the approved prospect when converting.</p></section></div>}
      {activeTab === 'scope' && <section className={card}><h2 className="text-lg font-semibold">Scope and terms</h2><label className="block text-sm font-medium">Scope of work<textarea className="mt-1 min-h-32 w-full rounded border-gray-300" disabled={disabled} value={draft.scopeOfWork} onChange={event => change('scopeOfWork', event.target.value)} /></label><label className="block text-sm font-medium">Customer notes <NoteVisibilityBadge audience="customer" /><textarea className="mt-1 w-full rounded border-gray-300" disabled={disabled} value={draft.notes || ''} onChange={event => change('notes', event.target.value)} /></label><h3 className="border-t pt-3 font-semibold">Team notes</h3><label className="block text-sm font-medium">Technician notes <NoteVisibilityBadge audience="internal" /><textarea className="mt-1 w-full rounded border-gray-300" disabled={disabled} value={draft.technicianNotes || ''} onChange={event => change('technicianNotes', event.target.value)} /></label><label className="block text-sm font-medium">Review notes <NoteVisibilityBadge audience="management" /><textarea className="mt-1 w-full rounded border-gray-300" disabled={disabled} value={draft.internalReviewNotes || ''} onChange={event => change('internalReviewNotes', event.target.value)} /></label><div className="grid gap-3 sm:grid-cols-2">{input('Tax rate (%)', 'taxRate', { type: 'number', min: 0, max: 100, step: '0.01' })}{input('Valid for days (1–90)', 'validDays', { type: 'number', min: 1, max: 90 })}</div></section>}
      {activeTab === 'details' && editable && (company?.id ? <ServicePropertyEligibility key={`estimate:${record?.id || 'new'}`} companyId={company.id} serviceCategories={company.serviceCategories || []} value={propertyValue(draft)} validation={draftAddressValidation} onChange={value => change(propertyChanges(value))} purpose="estimate" billingAddress={contactAddress} existing={!!record} disabled={disabled} /> : <section className={card}><label className="block text-sm font-medium">Service property address<input aria-label="Service property address" className="mt-1 block w-full rounded border-gray-300" disabled={disabled} value={draft.serviceProperty?.address || ''} maxLength={278} onChange={event => change({ serviceProperty: { address: event.target.value }, serviceAreaExceptionId: null })} /></label><AddressValidationNotice validation={draftAddressValidation} disabled={disabled} onAccept={address => change({ serviceProperty: { address }, serviceAreaExceptionId: null })} /></section>)}
      {activeTab === 'details' && draft.serviceProperty?.address && !editable && <section className={card}><h2 className="font-semibold">Approved service property</h2><p>{draft.serviceProperty.address}</p><p>{draft.serviceCategory}</p></section>}
      {activeTab === 'scope' && <section className={card}><div className="flex flex-wrap items-end justify-between gap-2"><h2 className="text-lg font-semibold">Pricing line items</h2><p className="rounded bg-emerald-50 px-3 py-2 font-semibold text-emerald-900">Saved total: {Number.isFinite(record?.totalCents) ? money(record.totalCents) : 'Calculated when saved'}</p></div>{draft.lineItems.map((line, index) => <div className="grid items-end gap-3 rounded border p-3 md:grid-cols-[1fr_3fr_1fr_1fr_1fr_auto]" key={index}><p className="capitalize">{line.kind}</p>{[['description', 'Description'], ['quantity', 'Quantity'], ['unitPrice', 'Unit price ($)'], ['discount', 'Discount ($)']].map(([field, label]) => <label className="text-sm font-medium" key={field}>{label}<input className="mt-1 w-full rounded border-gray-300" type={field === 'description' ? 'text' : 'number'} min={field === 'quantity' ? '0.001' : '0'} step={field === 'quantity' ? '0.001' : '0.01'} disabled={disabled} value={line[field] ?? ''} onChange={event => change('lineItems', draft.lineItems.map((item, at) => at === index ? { ...item, [field]: event.target.value } : item))} /></label>)}{editable && <button className={secondary} disabled={disabled} onClick={() => change('lineItems', draft.lineItems.filter((_item, at) => at !== index))}>Remove line {index + 1}</button>}</div>)}{editable && <div className="flex flex-wrap gap-3"><button className={secondary} disabled={disabled} onClick={() => change('lineItems', [...draft.lineItems, blankLine('labor')])}>Add labor line</button><button className={secondary} disabled={disabled} onClick={() => change('lineItems', [...draft.lineItems, blankLine('material')])}>Add material line</button></div>}{uncertain && <p className="text-amber-800">Retry the same saved request before editing. A retry does not create a duplicate estimate.</p>}</section>}
      {activeTab === 'review' && record && !record.legacy && <section className={card}><h2 className="text-lg font-semibold">Review, PDF and customer approval</h2><p className="text-gray-600">Review approval applies only to the immutable version shown. Any revision requires another review and customer decision.</p><div className="rounded bg-gray-50 p-3 text-sm"><strong>Before delivery</strong>{!detailsReady && <p>Details need attention. <button type="button" className="underline" onClick={() => selectTab('details')}>Review Details</button></p>}{!scopeReady && <p>Scope and pricing need attention. <button type="button" className="underline" onClick={() => selectTab('scope')}>Review Scope & Pricing</button></p>}{detailsReady && scopeReady && <p>Review the saved version and management approval before sending.</p>}</div>
        {['draft','submitted-for-review'].includes(record.status) && <div className="space-y-3 rounded border border-amber-300 bg-amber-50 p-4"><h3 className="font-semibold">{record.status === 'submitted-for-review' ? 'Management review required' : 'Approve this management draft before delivery'}</h3><label className="block text-sm font-medium">Review comments<textarea className="mt-1 w-full rounded border-gray-300" value={reviewComments} maxLength={3000} disabled={busy} onChange={event => setReviewComments(event.target.value)} /></label><div className="flex flex-wrap gap-3"><button className={button} disabled={busy || dirty} onClick={() => run(async ticket => { await callEstimate('review', { estimateId: record.id, expectedVersion: record.version, decision: 'approve', comments: reviewComments }); const latest = await refreshDetail(); if (current(ticket)) { setRecord(latest.estimate); setEstimatePermissions(latest.permissions || {}); setMessage('This exact version is approved for customer delivery.'); toast.success('Estimate approved for delivery.'); } })}>Approve for delivery</button>{record.status === 'submitted-for-review' && <button className={secondary} disabled={busy || dirty || !reviewComments.trim()} onClick={() => run(async ticket => { await callEstimate('review', { estimateId: record.id, expectedVersion: record.version, decision: 'request-changes', comments: reviewComments }); const latest = await refreshDetail(); if (current(ticket)) { setRecord(latest.estimate); setEstimatePermissions(latest.permissions || {}); setMessage('Changes requested. The technician can revise this version.'); toast.success('Changes requested.'); } })}>Request changes</button>}</div></div>}
        {record.reviewComments && <p className="rounded bg-gray-50 p-3"><strong>Latest management review:</strong> {record.reviewComments}</p>}
        <div className="flex flex-wrap gap-3"><button className={secondary} disabled={busy || dirty || uncertain} onClick={openPdf}>Preview customer PDF</button><button className={secondary} disabled={busy || dirty || uncertain} onClick={() => run(() => downloadEstimatePdf(record.id, record.version))}>Download estimate PDF</button></div>
        <label className="block text-sm font-medium">Estimate delivery email<input aria-label="Estimate delivery email" className="mt-1 block w-full rounded border-gray-300" type="email" value={deliveryEmail} disabled={busy || dirty || uncertain || !estimatePermissions.canDeliver || !!delivery} onChange={event => setDeliveryEmail(event.target.value)} /></label><p className="text-sm text-gray-600">This prefilled address applies only to this delivery. Correcting it here does not change the customer record.</p>
        <button className={button} disabled={busy || dirty || uncertain || !emailEnabled || !estimatePermissions.canDeliver || !!delivery} onClick={beginDelivery}>Email approved version</button>{!emailEnabled && <p className="text-amber-800">Estimate email delivery is not enabled.</p>}{!estimatePermissions.canDeliver && !['sent','approved','declined','revision-requested','converted'].includes(record.status) && <p className="text-amber-800">Approve the submitted version before sending it to the customer.</p>}
        {estimatePermissions.canResend && <button className={secondary} disabled={busy || uncertain} onClick={() => setConfirm('resend')}>Resend this approved version</button>}
        <p className="text-gray-600">Email status: {{ queued: 'Queued', sending: 'Sending', sent: 'Accepted by email service', failed: 'Failed', cancelled: 'Cancelled' }[delivery?.status] || delivery?.status || 'Not queued for this version'}{delivery ? ` · ${delivery.attempts || 0} attempts` : ''}{delivery?.failureCode ? ` · ${delivery.failureCode}` : ''}{delivery?.sentAt ? ` · ${new Date(delivery.sentAt).toLocaleString()}` : ''}. Estimate status “sent” alone does not verify email delivery.</p>
        <button className={secondary} disabled={busy} onClick={() => run(async ticket => { const latest = await refreshDetail(); if (current(ticket)) { setDelivery(latest.delivery || null); setDeliveryEmail(latest.delivery?.recipient || latest.estimate.recipient?.email || ''); setVersions(latest.versions || []); if (latest.estimate.version === record.version) setRecord(latest.estimate); else setMessage('A newer estimate version exists. Return to the list and reopen it before continuing.'); } })}>Refresh delivery status</button>
        {record.status === 'approved' && !record.convertedJobId && !record.jobId && canConvert && <div className="space-y-3"><h3 className="font-semibold">Convert approved estimate</h3>
          {company?.id ? <ServicePropertyEligibility key={`convert:${record.id}`} companyId={company.id} serviceCategories={company.serviceCategories || []} value={propertyValue(schedule)} validation={scheduleAddressValidation} onChange={value => changeSchedule(propertyChanges(value))} purpose="scheduling" billingAddress={!record.serviceProperty?.address ? record.recipient?.address || '' : ''} fixedProperty={!!record.serviceProperty?.address} fixedCategory={!!record.serviceCategory} disabled={busy} /> : <div className="space-y-3"><label className="block text-sm font-medium">Service property address<input aria-label="Service property address" className="mt-1 block w-full rounded border-gray-300" disabled={busy || !!record.serviceProperty?.address} value={schedule.serviceProperty?.address || ''} maxLength={278} onChange={event => changeSchedule({ serviceProperty: { address: event.target.value }, serviceAreaExceptionId: null })} /></label><AddressValidationNotice validation={scheduleAddressValidation} disabled={busy || !!record.serviceProperty?.address} onAccept={record.serviceProperty?.address ? undefined : address => changeSchedule({ serviceProperty: { address }, serviceAreaExceptionId: null })} /></div>}
          {scheduleAddressValidation && record.serviceProperty?.address && <p role="status" className="text-sm text-amber-900">The service address is part of the approved estimate. Copy scope and pricing to a new draft, correct the address, and obtain approval before converting.</p>}
          {!record.customerId && <><label className="block">Matching existing customer<SelectControl className="ml-3 rounded border-gray-300" value={conversionCustomerId} disabled={busy || createCustomer} onChange={event => { setScheduleAddressValidation(null); setConversionCustomerId(event.target.value); }}><option value="">Select a customer with the approved email</option>{customers.filter(customer => customer.email?.toLowerCase().trim() === record.recipient?.email?.toLowerCase().trim()).map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</SelectControl></label><label className="flex items-center gap-3"><input type="checkbox" checked={createCustomer} disabled={busy} onChange={event => { setScheduleAddressValidation(null); setCreateCustomer(event.target.checked); setConversionCustomerId(''); }} />Create customer from approved prospect</label></>}
          <label className="block">Service date<input type="date" className="ml-3 rounded border-gray-300" value={schedule.date} onChange={event => changeSchedule({ date: event.target.value })} /></label><TimeSelect label="Time" value={schedule.time} disabled={busy} className="w-48" onChange={time => changeSchedule({ time })} /><button className={button} disabled={busy || dirty || (!record.customerId && !createCustomer && !conversionCustomerId)} onClick={() => setConfirm('convert')}>Convert approved estimate to job</button>
        </div>}
        {!!(record.convertedJobId || record.jobId) && <p className="text-emerald-800">Converted job: {record.convertedJobId || record.jobId}. Conversion is recorded once.</p>}
      </section>}
      {activeTab === 'history' && <section className={card}><h2 className="font-semibold">Version history</h2>{versions.length ? versions.map(version => <p key={version.version}>v{version.version} · {version.status} · {money(version.totalCents)}{version.createdAt ? ' · ' + new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: company?.timeZone || 'America/Los_Angeles' }).format(new Date(version.createdAt)) : ''}</p>) : <p>No saved versions yet.</p>}{record?.reviewedAt && <p><strong>Management review:</strong> {record.reviewComments || record.status} · {companyTime(record.reviewedAt, company?.timeZone)}</p>}{record?.customerDecisionAt && <p><strong>Customer decision:</strong> {record.customerDecision || record.status} · {companyTime(record.customerDecisionAt, company?.timeZone)}</p>}{delivery && <p><strong>Delivery:</strong> {delivery.status} · {delivery.attempts || 0} attempts. Provider acceptance does not confirm inbox arrival.</p>}{record?.sourceVisitId && <details><summary>Technical details</summary><p>Originating visit: {record.sourceVisitId}</p></details>}</section>}
      </div>
      {confirm === 'revision' && <section role="dialog" aria-modal="true" aria-label="Authorize estimate revision" className="fixed left-1/2 top-1/2 z-[71] w-[min(92vw,36rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-white p-5 shadow-2xl space-y-4"><h2 className="text-lg font-semibold">Authorize a revised estimate</h2><p>The approved version remains in history. Its customer approval link will be revoked. Save a new version, review it, and approve delivery again before emailing.</p><label className="block">Reason for revision<textarea autoFocus className="mt-1 w-full rounded border p-2" value={revisionReason} maxLength={500} onChange={event => setRevisionReason(event.target.value)} /></label><div className="flex gap-3"><button className={button} disabled={busy || revisionReason.trim().length < 5} onClick={() => run(async ticket => { await callEstimate('start-revision', { estimateId: record.id, expectedVersion: record.version, reason: revisionReason.trim() }); const latest = await refreshDetail(); if (current(ticket)) { setRecord(latest.estimate); setEstimatePermissions(latest.permissions || {}); setConfirm(null); setMessage('Revision authorized. Save your changes as a new version before requesting another approval.'); } })}>Authorize revision</button><button className={secondary} disabled={busy} onClick={() => setConfirm(null)}>Keep estimate locked</button></div></section>}
      {confirm === 'resend' && <section role="dialog" aria-modal="true" aria-label="Resend approved estimate" className="fixed left-1/2 top-1/2 z-[71] w-[min(92vw,36rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-white p-5 shadow-2xl space-y-4"><h2 className="text-lg font-semibold">Resend approved version?</h2><p>Send the same approved PDF and approval link to {delivery?.recipient}. This does not change the estimate. The email service accepting a message does not confirm inbox delivery.</p><div className="flex gap-3"><button className={button} disabled={busy} onClick={() => run(async ticket => { await callEstimate('resend', { estimateId: record.id, expectedVersion: record.version, operationId: crypto.randomUUID() }); const latest = await refreshDetail(); if (current(ticket)) { setDelivery(latest.delivery || null); setEstimatePermissions(latest.permissions || {}); setConfirm(null); setMessage('The resend is queued. Refresh delivery status for the worker result.'); } })}>Confirm resend</button><button className={secondary} disabled={busy} onClick={() => setConfirm(null)}>Cancel</button></div></section>}      {confirm && <div className="fixed inset-0 z-[69] bg-black/50" />}{confirm === 'delivery-choice' ? <section role="dialog" aria-modal="true" aria-label="Choose estimate delivery" className="fixed left-1/2 top-1/2 z-[70] max-h-[90vh] w-[min(92vw,42rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border-2 border-amber-500 bg-amber-50 p-5 shadow-2xl space-y-4"><h2 className="font-semibold">How will you deliver this approved estimate?</h2><p>Version {record.version} has not been confirmed as emailed. Choose an email or open the PDF to print and mail. Opening the PDF does not record postal delivery.</p><div className="flex flex-wrap gap-3"><button className={button} disabled={busy || !emailEnabled || !estimatePermissions.canDeliver || !!delivery} onClick={beginDelivery}>Email approved version</button><button className={secondary} disabled={busy} onClick={() => run(async ticket => { await previewEstimatePdf(record.id, record.version); if (current(ticket)) { setConfirm(null); setEditing(false); } })}>Open PDF to print</button><button className={secondary} disabled={busy} onClick={() => { setConfirm(null); setEditing(false); }}>Leave for later</button><button className={secondary} disabled={busy} onClick={() => setConfirm(null)}>Keep estimate open</button></div>{!emailEnabled && <p>Estimate email delivery is unavailable. You can print the PDF or leave it for later.</p>}{delivery && <p>Review the existing email delivery status before requesting another send.</p>}</section> : confirm && !['revision','resend'].includes(confirm) && <section role="dialog" aria-modal="true" aria-label="Confirm estimate action" className="fixed left-1/2 top-1/2 z-[70] max-h-[90vh] w-[min(92vw,42rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border-2 border-emerald-700 bg-white p-5 shadow-2xl space-y-4"><p>{confirm === 'leave' ? 'Discard unsaved input and selected photos? Saved server versions remain.' : confirm === 'deliver' ? `Email saved version ${record.version} as a PDF attachment to ${deliveryEmail.trim()} for customer approval?` : createCustomer ? 'Create a customer from the approved prospect and an unassigned scheduled job?' : 'Create an unassigned scheduled job from this approved estimate?'}</p><div className="flex gap-3"><button className={button} disabled={busy} onClick={() => confirm === 'leave' ? (setEditing(false), setDirty(false), setUncertain(false), pendingSave.current = null, setDraftAddressValidation(null), setScheduleAddressValidation(null), setConfirm(null)) : run(async ticket => { const action = confirm, result = await callEstimate(action === 'deliver' ? 'deliver' : 'convert', { estimateId: record.id, expectedVersion: record.version, ...(action === 'deliver' ? { recipientEmail: deliveryEmail.trim() } : conversionInput(schedule, { customerId: conversionCustomerId, createCustomer })) }); if (!current(ticket)) return; setConfirm(null); setMessage(action === 'deliver' ? `Estimate PDF email queued for ${deliveryEmail.trim()}. Delivery is recorded by the email worker.` : `Approved estimate converted to job ${result.jobId}.`); const latest = await refreshDetail(); if (current(ticket)) { setRecord(latest.estimate); setDraft(draftFromEstimate(latest.estimate)); setVersions(latest.versions || []); setDelivery(latest.delivery || null); setDeliveryEmail(latest.delivery?.recipient || latest.estimate.recipient?.email || deliveryEmail); } }, confirm === 'convert' ? 'schedule' : 'draft')}>{confirm === 'leave' ? 'Discard input and close' : confirm === 'deliver' ? 'Confirm estimate email' : 'Confirm job conversion'}</button><button className={secondary} disabled={busy} onClick={() => setConfirm(null)}>Keep estimate open</button></div></section>}
    </>}
    {pdf && <PdfPreviewDialog pdf={pdf} title="Estimate PDF" onClose={closePdf} />}
  </main>;
}
