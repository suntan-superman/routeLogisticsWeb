import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import SelectControl from './SelectControl';
import ServicePropertyDirectory from './ServicePropertyDirectory';
import JobFormModal from './JobFormModal';
import ServicePropertyEligibility from './ServicePropertyEligibility';
import AddressValidationNotice from './AddressValidationNotice';
import { useWorkspaceQuery, useInvalidateWorkspace } from '../hooks/useWorkspaceQuery';
import { useUnsavedChanges, useConfirmUnsavedChanges } from '../hooks/useUnsavedChanges';
import { useAuth } from '../contexts/AuthContext';
import { workspaceAccessError } from '../services/workspaceQueryPolicy';
import { formatPhone, displayPhone } from '../utils/format';
import CustomerService from '../services/customerService';
import { callWorkspace } from '../services/workspaceApi';
import { manageInquiry, inquirySources, inquiryStatuses, lifecycleLabel, readInquiryDraft, writeInquiryDraft, inquiryAppointmentOperation } from '../services/inquiryService';
import NoteVisibilityBadge from './NoteVisibilityBadge';

const duplicateReasonLabels = {
  email: 'Same email address',
  phone: 'Same phone number',
  name: 'Same contact name',
  address: 'Same service address',
};
const duplicateReasons = match => (match.matchReasons || []).map(reason => duplicateReasonLabels[reason] || reason);

const field = 'mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 focus:ring-primary-500';
const emptyInquiry = () => ({ operationId: crypto.randomUUID(), mode: 'search', search: '', customerId: '', customer: null, name: '', email: '', phone: '', propertyId: '', property: { label: 'home', address: '', unit: '', accessInstructions: '' }, serviceRequested: '', serviceCategory: '', serviceAreaExceptionId: null, source: 'phone', sourceDetails: '', notes: '', followUpDate: '', followUpMemberId: '', status: 'new', duplicateDecision: false, duplicateReason: '' });
const statusLabel = value => inquiryStatuses.find(row => row.value === value)?.label || value;
const followUpLabel = value => value ? new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`)) : '';

function InquiryDialog({ scopeId, inquiry, company, onClose, onSaved, onSchedule }) {
  const initial = useRef(inquiry ? { ...emptyInquiry(), mode: 'existing', customerId: inquiry.customerId, customer: inquiry.customer || { id: inquiry.customerId, name: inquiry.customerName || 'Linked customer' }, propertyId: inquiry.servicePropertyId || inquiry.propertyId || '', serviceRequested: inquiry.serviceRequested || '', serviceCategory: inquiry.serviceCategory || '', source: inquiry.source || 'phone', sourceDetails: inquiry.sourceDetails || '', notes: inquiry.notes || '', followUpDate: inquiry.followUpDate || '', followUpMemberId: inquiry.followUpMemberId || '', status: inquiry.status || 'new' } : readInquiryDraft(scopeId) || emptyInquiry());
  const [form, setForm] = useState(initial.current), [matches, setMatches] = useState([]), [searched, setSearched] = useState(false), [busy, setBusy] = useState(''), [error, setError] = useState(''), [validation, setValidation] = useState(null), [saved, setSaved] = useState(null), [localSave, setLocalSave] = useState(true), [coverageOpen, setCoverageOpen] = useState(false);
  const lock = useRef(false), live = useRef(false), generation = useRef(0), currentScope = useRef(scopeId), panel = useRef(null), closeButton = useRef(null), closeAction = useRef(null); currentScope.current = scopeId;
  const staffQuery = useWorkspaceQuery(['inquiry-followup-staff'], () => callWorkspace('rlGetRoutingTeam'));
  const dirty = !saved && (inquiry ? JSON.stringify(form) !== JSON.stringify(initial.current) : form.mode !== 'search' || !!form.search.trim());
  const requiredIssue = (() => {
    if (form.mode === 'search') return { message: 'Choose an existing customer or start an inquiry for a new prospect.', target: null };
    if (form.mode === 'new' && !form.name.trim()) return { message: 'Enter the prospect’s contact name.', target: 'Prospect name' };
    if (form.mode === 'new' && form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return { message: 'Enter a valid email address or leave the email field blank.', target: 'Prospect email' };
    if (form.mode === 'new' && !form.property.address.trim()) return { message: 'Enter the property address where service is requested.', target: 'Inquiry property address' };
    if (form.mode === 'existing' && !form.customerId) return { message: 'Choose an existing customer.', target: null };
    if (form.mode === 'existing' && !form.propertyId) return { message: 'Choose the service property for this inquiry.', target: 'Saved service property' };
    if (!form.serviceRequested.trim()) return { message: 'Describe the service the homeowner is requesting, such as an inspection, estimate, or treatment.', target: 'Inquiry service requested' };
    if (form.mode === 'new' && matches.length > 0 && !form.duplicateDecision) return { message: 'Possible matching customers were found. Choose one, or confirm that this should be a separate prospect.', target: 'Create separate prospect despite matches' };
    if (form.mode === 'new' && matches.length > 0 && !form.duplicateReason.trim()) return { message: 'Briefly explain why this should be a separate prospect.', target: 'Separate customer reason' };
    return null;
  })();
  const { confirmDiscard } = useUnsavedChanges(dirty, { message: 'This inquiry has not been saved. Leave without saving it? Your new-inquiry draft remains on this device.' });
  const confirmCustomerChanges = useConfirmUnsavedChanges();
  const close = async () => { if (!lock.current && (!dirty || await confirmDiscard())) onClose(); }; closeAction.current = close;
  useEffect(() => { live.current = true; const lifecycle = generation, sequence = ++lifecycle.current; closeButton.current?.focus(); return () => { live.current = false; if (lifecycle.current === sequence) lifecycle.current++; }; }, [scopeId]);
  useEffect(() => {
    const previous = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const keydown = event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); void closeAction.current(); } };
    window.addEventListener('keydown', keydown); return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', keydown); };
  }, []);
  const change = (key, value) => {
    if (lock.current || saved) return;
    const changedIdentity = form.mode === 'new' && (['name', 'email', 'phone'].includes(key) && value !== form[key] || key === 'property' && value.address !== form.property.address);
    if (changedIdentity) { setMatches([]); setSearched(false); }
    setForm(previous => {
      const changedProperty = key === 'property' && value.address !== previous.property.address || key === 'serviceCategory' && value !== previous.serviceCategory;
      const next = { ...previous, [key]: value, ...(changedProperty ? { serviceAreaExceptionId: null } : {}), ...(changedIdentity ? { duplicateDecision: false, duplicateReason: '' } : {}) };
      if (!inquiry) setLocalSave(writeInquiryDraft(scopeId, next)); return next;
    });
    setError(''); setValidation(null);
  };
  const find = async () => {
    if (lock.current || !form.search.trim()) return; const ticket = generation.current; lock.current = true; setBusy('search'); setError('');
    try { const result = await manageInquiry('matches', { query: form.search.trim() }); if (!live.current || ticket !== generation.current) return; setMatches(result.matches || []); setSearched(true); if (result.hasMore) setError('More possible matches exist. Refine the search before creating another customer.'); }
    catch (failure) { if (live.current && ticket === generation.current) setError(failure.message || 'Customer search failed. Retry before creating a prospect.'); }
    finally { lock.current = false; if (live.current && ticket === generation.current) setBusy(''); }
  };
  const choose = async customer => {
    if (lock.current || customer.isActive === false) return;
    if (form.customerId && form.customerId !== customer.id && !await confirmCustomerChanges(`customer:${form.customerId}`)) return;
    const next = { ...form, mode: 'existing', customerId: customer.id, customer, propertyId: '', name: customer.name || '', email: customer.email || '', phone: customer.phone || '', duplicateDecision: false, duplicateReason: '' };
    setForm(next); if (!inquiry) setLocalSave(writeInquiryDraft(scopeId, next)); setError('');
  };
  const createProspect = async () => { if (form.customerId && !await confirmCustomerChanges(`customer:${form.customerId}`)) return; const query = form.search.trim(); const next = { ...form, mode: 'new', customerId: '', customer: null, propertyId: '', name: !query.includes('@') && !/^\+?[\d\s()-]+$/.test(query) ? query : form.name, email: query.includes('@') ? query : form.email, phone: /^\+?[\d\s()-]+$/.test(query) ? formatPhone(query) : form.phone }; setForm(next); setLocalSave(writeInquiryDraft(scopeId, next)); };
  const showRequiredIssue = issue => {
    setError(issue.message);
    if (!issue.target) return;
    queueMicrotask(() => {
      const target = panel.current?.querySelector?.(`[aria-label="${issue.target}"]`);
      target?.focus?.(); target?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    });
  };
  const save = async event => {
    event.preventDefault(); if (lock.current || saved) return;
    if (requiredIssue) return showRequiredIssue(requiredIssue);
    const ticket = generation.current; lock.current = true; setBusy('save'); setError(''); setValidation(null);
    try {
      const details = { serviceRequested: form.serviceRequested.trim(), serviceCategory: form.serviceCategory, source: form.source, sourceDetails: form.sourceDetails.trim(), notes: form.notes.trim(), followUpDate: form.followUpDate || null, followUpMemberId: form.followUpMemberId || null };
      const result = inquiry ? await manageInquiry('update', { inquiryId: inquiry.id, operationId: form.operationId, expectedRevision: inquiry.revision, changes: { ...details, status: form.status, ...(form.propertyId !== (inquiry.servicePropertyId || inquiry.propertyId) ? { servicePropertyId: form.propertyId } : {}) } })
        : await manageInquiry('create', { operationId: form.operationId, ...(form.mode === 'existing' ? { customerId: form.customerId, propertyId: form.propertyId } : { customer: { name: form.name.trim(), email: form.email.trim(), phone: form.phone, address: form.property.address.trim() }, property: form.property, serviceCategory: form.serviceCategory, serviceAreaExceptionId: form.serviceAreaExceptionId || null, ...(form.duplicateDecision ? { duplicateDecision: 'separate', duplicateReason: form.duplicateReason.trim() } : {}) }), inquiry: { ...details, status: 'new' } });
      if (!live.current || ticket !== generation.current || currentScope.current !== scopeId) return;
      if (!inquiry) writeInquiryDraft(scopeId, null); setSaved(result); toast.success(inquiry ? 'Inquiry updated.' : 'Inquiry saved.'); onSaved(result);
      const warning = result.property?.validationWarning || result.addressWarning;
      if (warning) toast(warning, { icon: '⚠️' });
    } catch (failure) { if (live.current && ticket === generation.current) { setError(failure.message || 'The inquiry was not saved. Your changes are retained.'); setValidation(failure.details?.addressValidation || null); if (failure.details?.matches) { setMatches(failure.details.matches); setSearched(true); } toast.error(failure.message || 'Inquiry could not be saved.'); } }
    finally { lock.current = false; if (live.current && ticket === generation.current) setBusy(''); }
  };
  const selectedInquiry = saved?.inquiry || inquiry;
  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:py-8"><form ref={panel} noValidate onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="inquiry-dialog-title" className="w-full max-w-2xl rounded-xl bg-white shadow-xl">
    <div className="flex items-center justify-between border-b p-5"><h2 id="inquiry-dialog-title" className="text-xl font-bold">{inquiry ? 'Review inquiry' : 'New Inquiry'}</h2><button ref={closeButton} type="button" disabled={!!busy} className="btn-secondary" onClick={close}>Close inquiry</button></div>
    {saved ? <div className="space-y-4 p-5"><p role="status" className="rounded bg-emerald-50 p-4 font-semibold text-emerald-900">Inquiry saved. The customer identity and service property are retained.</p>{saved.property?.validationWarning && <p role="status" className="rounded bg-amber-50 p-3 text-sm text-amber-900">{saved.property.validationWarning}</p>}<p>{selectedInquiry?.serviceRequested || form.serviceRequested}</p><p>{statusLabel(selectedInquiry?.status || 'new')}</p>{selectedInquiry?.appointmentId ? <p>An estimate appointment is already linked to this inquiry.</p> : !['closed', 'converted'].includes(selectedInquiry?.status) && <button type="button" className="btn-primary" onClick={() => onSchedule({ ...saved, inquiry: selectedInquiry, customer: saved.customer || form.customer })}>Schedule Estimate</button>}</div>
      : <div className="space-y-4 p-5">
        {!inquiry && form.mode === 'search' && <section aria-label="Find or create customer" className="space-y-4 rounded-lg border p-4">
          <div><h3 className="font-semibold">Who is making the inquiry?</h3><p className="text-sm text-gray-600">Search existing customers to avoid duplicates, or start a new prospective customer.</p></div>
          <button type="button" disabled={!!busy} className="btn-primary" onClick={createProspect}>Create inquiry for a new prospect</button>
          <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-gray-500"><span className="h-px flex-1 bg-gray-200" /><span>or use an existing customer</span><span className="h-px flex-1 bg-gray-200" /></div>
          <label className="block text-sm font-medium">Find existing customer<input aria-label="Find existing customer" className={field} value={form.search} disabled={!!busy} onChange={event => change('search', event.target.value)} placeholder="Name, email, phone or service address" /></label><button type="button" disabled={!!busy || !form.search.trim()} className="btn-secondary" onClick={find}>{busy === 'search' ? 'Searching…' : 'Find matching customers'}</button>
          {searched && !matches.length && <p className="rounded bg-gray-50 p-3 text-sm text-gray-600">No matching customers found. Continue by creating a new prospect.</p>}
          {matches.length > 0 && <div className="max-h-72 space-y-2 overflow-y-auto pr-1" aria-label="Matching customers">{matches.map(match => { const customer = match.customer || match; return <article key={customer.id} className="rounded border p-3"><strong>{customer.name || 'Customer'}</strong><p className="text-sm">{customer.email || ''} · {customer.phone || ''}</p><p className="text-sm">{customer.address || ''}</p><p className="text-xs text-gray-600">{(match.matchReasons || []).join(' · ')} {customer.isActive === false ? 'Archived customer — restore before scheduling' : lifecycleLabel(customer)}</p><button type="button" disabled={!!busy || customer.isActive === false} className="mt-2 text-primary-700 underline" onClick={() => choose(customer)}>Use this customer</button></article>; })}</div>}
          {searched && <button type="button" disabled={!!busy} className="text-primary-700 underline" onClick={createProspect}>None of these — create a new prospect</button>}
        </section>}
        {form.mode !== 'search' && <>
          {!inquiry && <button type="button" disabled={!!busy} className="text-sm text-primary-700 underline" onClick={() => change('mode', 'search')}>Choose a different customer or prospect</button>}
          {form.mode === 'existing' ? <p role="status" className="rounded bg-emerald-50 p-3 text-sm"><strong>Using existing customer:</strong> {form.customer?.name || form.name || 'Linked customer'}{form.customer?.email ? ` · ${form.customer.email}` : ''}</p>
            : <section aria-label="New prospect details" className="space-y-3"><label className="block text-sm font-medium">Contact name <span className="text-red-700" aria-hidden="true">*</span><input aria-label="Prospect name" aria-invalid={requiredIssue?.target === 'Prospect name'} required className={field} value={form.name} disabled={!!busy} maxLength={200} onChange={event => change('name', event.target.value)} /></label><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-medium">Email<input aria-label="Prospect email" aria-invalid={requiredIssue?.target === 'Prospect email'} type="email" className={field} value={form.email} disabled={!!busy} onChange={event => change('email', event.target.value)} /></label><label className="block text-sm font-medium">Phone<input aria-label="Prospect phone" type="tel" className={field} value={displayPhone(form.phone)} disabled={!!busy} onChange={event => change('phone', formatPhone(event.target.value))} /></label></div>
              {matches.length > 0 && <div className="space-y-3 rounded bg-amber-50 p-3"><p className="text-sm font-medium">Possible existing customers were found. Reuse the correct record unless this is intentionally a separate contact.</p><div className="space-y-2">{matches.map(match => { const customer = match.customer || match, reasons = duplicateReasons(match); return <div key={customer.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 bg-white p-2 text-sm"><span className="min-w-0"><strong className="block">{customer.name || 'Customer'}</strong><span className="block text-xs text-gray-600">{[customer.email, customer.phone, customer.address].filter(Boolean).join(' · ')}</span>{reasons.length > 0 && <span className="mt-1 block font-medium text-amber-900">Matched on: {reasons.join(', ')}</span>}</span><button type="button" disabled={!!busy || customer.isActive === false} className="text-primary-700 underline" onClick={() => choose(customer)}>Use this customer</button></div>; })}</div><label className="flex gap-2 text-sm"><input aria-label="Create separate prospect despite matches" type="checkbox" checked={form.duplicateDecision} disabled={!!busy} onChange={event => change('duplicateDecision', event.target.checked)} />Create a separate prospect despite these matches</label>{form.duplicateDecision && <label className="block text-sm">Reason for separate customer<input aria-label="Separate customer reason" required className={field} value={form.duplicateReason} disabled={!!busy} onChange={event => change('duplicateReason', event.target.value)} /></label>}</div>}
            </section>}
          {form.mode === 'existing' ? <ServicePropertyDirectory key={form.customerId} customerId={form.customerId} value={form.propertyId} disabled={!!busy} locked={!!inquiry?.appointmentId} autoSelectDefault={!inquiry} onSelect={property => { change('propertyId', property?.id || ''); if (property) change('property', property); }} />
            : <section aria-label="New service property" className="space-y-3 rounded-lg border p-4"><h3 className="font-semibold">Service property</h3><label className="block text-sm font-medium">Property label<SelectControl aria-label="New property label" className={field} value={form.property.label} disabled={!!busy} onChange={event => change('property', { ...form.property, label: event.target.value })}><option value="home">Home</option><option value="rental">Rental</option><option value="office">Office</option><option value="other">Other</option></SelectControl></label><label className="block text-sm font-medium">Property address <span className="text-red-700" aria-hidden="true">*</span><input aria-label="Inquiry property address" aria-invalid={requiredIssue?.target === 'Inquiry property address'} required className={field} value={form.property.address} disabled={!!busy} maxLength={278} onChange={event => change('property', { ...form.property, address: event.target.value })} /></label><label className="block text-sm font-medium">Unit / suite<input aria-label="Inquiry property unit" className={field} value={form.property.unit} disabled={!!busy} maxLength={100} onChange={event => change('property', { ...form.property, unit: event.target.value })} /></label><label className="block text-sm font-medium">Property access instructions<textarea aria-label="Inquiry property access instructions" className={field} value={form.property.accessInstructions} disabled={!!busy} rows={2} maxLength={2000} onChange={event => change('property', { ...form.property, accessInstructions: event.target.value })} /></label><p className="text-xs text-gray-600">Google checks this address on save. The service property is separate from billing details.</p></section>}
          <label className="block text-sm font-medium">Service requested <span className="text-red-700" aria-hidden="true">*</span><input aria-label="Inquiry service requested" aria-invalid={requiredIssue?.target === 'Inquiry service requested'} required className={field} value={form.serviceRequested} disabled={!!busy} maxLength={300} placeholder="Example: termite inspection and estimate" onChange={event => change('serviceRequested', event.target.value)} /><span className="mt-1 block text-xs font-normal text-gray-600">Briefly describe what the homeowner wants estimated or serviced.</span></label>
          <label className="block text-sm font-medium">Service category<SelectControl aria-label="Inquiry service category" className={field} value={form.serviceCategory} disabled={!!busy} onChange={event => change('serviceCategory', event.target.value)}><option value="">Choose a category</option>{(company?.serviceCategories || []).map(category => <option key={category} value={category}>{category}</option>)}</SelectControl></label>
          <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-medium">Inquiry source<SelectControl aria-label="Inquiry source" className={field} value={form.source} disabled={!!busy} onChange={event => change('source', event.target.value)}>{inquirySources.map(row => <option key={row.value} value={row.value}>{row.label}</option>)}</SelectControl></label><label className="block text-sm font-medium">Source details (optional)<input aria-label="Inquiry source details" className={field} value={form.sourceDetails} disabled={!!busy} maxLength={500} onChange={event => change('sourceDetails', event.target.value)} /></label></div>
          {form.mode === 'new' && company?.id && <div className="space-y-3"><button type="button" disabled={!!busy} className="text-sm text-primary-700 underline" aria-expanded={coverageOpen} onClick={() => setCoverageOpen(value => !value)}>Check coverage / owner exception</button>{coverageOpen && <ServicePropertyEligibility companyId={company.id} serviceCategories={company.serviceCategories || []} fixedProperty fixedCategory purpose="scheduling" disabled={!!busy} value={{ address: form.property.address, serviceCategory: form.serviceCategory, exceptionId: form.serviceAreaExceptionId }} onChange={next => change('serviceAreaExceptionId', next.exceptionId || null)} />}</div>}
          <label className="block text-sm font-medium">Inquiry notes <NoteVisibilityBadge audience="internal" /><textarea aria-label="Inquiry notes" className={field} value={form.notes} disabled={!!busy} rows={3} maxLength={3000} onChange={event => change('notes', event.target.value)} /></label>
          <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-medium">Follow-up reminder date<input aria-label="Inquiry follow-up date" type="date" className={field} value={form.followUpDate} disabled={!!busy} onChange={event => change('followUpDate', event.target.value)} /><span className="mt-1 block text-xs font-normal text-gray-600">Internal reminder only. This does not schedule the estimate appointment.</span></label><label className="block text-sm font-medium">Follow-up staff<SelectControl aria-label="Inquiry follow-up staff" className={field} value={form.followUpMemberId} disabled={!!busy} onChange={event => change('followUpMemberId', event.target.value)}><option value="">Unassigned</option>{(staffQuery.data?.team || []).map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</SelectControl><span className="mt-1 block text-xs font-normal text-gray-600">Coordinates the inquiry. This person is suggested for the estimate visit when eligible; confirm the actual appointment and field worker during scheduling.</span></label></div>
          {staffQuery.error && <p role="alert" className="text-sm text-red-800">Follow-up staff could not be loaded. <button type="button" className="underline" onClick={() => staffQuery.refetch()}>Retry staff</button></p>}
          {inquiry && <label className="block text-sm font-medium">Inquiry status<SelectControl aria-label="Inquiry status" className={field} value={form.status} disabled={!!busy} onChange={event => change('status', event.target.value)}>{inquiryStatuses.map(row => <option key={row.value} value={row.value}>{row.label}</option>)}</SelectControl></label>}
        </>}
        <AddressValidationNotice validation={validation} disabled={!!busy} onAccept={address => change('property', { ...form.property, address })} />
      </div>}
    {!saved && <div className="sticky bottom-0 space-y-3 rounded-b-xl border-t bg-white p-5">{error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}{!error && requiredIssue && <p role="status" className="rounded bg-amber-50 p-3 text-sm text-amber-900"><strong>Before saving:</strong> {requiredIssue.message}</p>}{!localSave && <p role="status" className="text-sm text-amber-800">This browser could not retain the draft. Keep the page open until the inquiry is saved.</p>}<div className="flex justify-end"><button type="submit" disabled={!!busy || !!inquiry && !dirty} className="btn-primary disabled:opacity-50">{busy === 'save' ? 'Saving inquiry…' : inquiry ? 'Save inquiry changes' : 'Save inquiry'}</button></div></div>}
  </form></div>;
}

export default function InquiryWorkspace({ customers = [], onCustomerSaved }) {
  const { company, currentUser, can } = useAuth(), navigate = useNavigate(), invalidate = useInvalidateWorkspace();
  const [filter, setFilter] = useState('all'), [selection, setSelection] = useState(null), [schedule, setSchedule] = useState(null), [expanded, setExpanded] = useState(false), [preparing, setPreparing] = useState(null);
  const [sectionOpen, setSectionOpen] = useState(false);
  const preferenceKey = currentUser?.uid && company?.id ? `rl:inquiries-open:${currentUser.uid}:${company.id}` : null;
  useEffect(() => { try { setSectionOpen(preferenceKey ? localStorage.getItem(preferenceKey) === 'true' : false); } catch { setSectionOpen(false); } }, [preferenceKey]);
  const query = useWorkspaceQuery(['inquiries', filter], () => manageInquiry('list', { filter }), { enabled: !!can?.('customers.manage') });
  const rows = useMemo(() => query.data?.inquiries || [], [query.data]), visible = expanded ? rows : rows.slice(0, 6);
  const editor = selection?.scopeId === query.scopeId && !workspaceAccessError(query.error) ? selection : null;
  const activeSchedule = schedule?.scopeId === query.scopeId && !workspaceAccessError(query.error) ? schedule : null;
  const requested = new URLSearchParams(globalThis.window?.location?.search || '').get('inquiry'), opened = useRef(null), currentScope = useRef(query.scopeId); currentScope.current = query.scopeId;
  useEffect(() => { if (!requested || !query.data || opened.current === `${query.scopeId}:${requested}`) return; const row = rows.find(inquiry => inquiry.id === requested); if (row) { opened.current = `${query.scopeId}:${requested}`; setSelection({ scopeId: query.scopeId, inquiry: row }); } }, [requested, query.scopeId, query.data, rows]);
  const saved = result => { if (result.customer) onCustomerSaved?.(result.customer); void invalidate(['customers', 'customer', 'customer-stats', 'inquiries', 'customer-properties']); };
  const scheduleInquiry = async result => {
    const inquiry = result.inquiry || result, property = result.property || inquiry.propertySnapshot || inquiry.property || inquiry.serviceProperty || {}, submittedScope = query.scopeId;
    if (!property.address || !(inquiry.servicePropertyId || inquiry.propertyId || property.id)) return toast.error('Refresh the inquiry and review its service property before scheduling.');
    setPreparing(inquiry.id);
    try {
      let customer = result.customer || inquiry.customer || customers.find(row => row.id === inquiry.customerId);
      if (!customer?.id) { const response = await CustomerService.getCustomer(inquiry.customerId); if (!response.success) throw Error(response.error || 'The linked customer could not be loaded.'); customer = response.customer; }
      if (currentScope.current !== submittedScope) return;
      setSelection(null); setSchedule({ scopeId: query.scopeId, customer, inquiry, defaults: { appointmentKind: 'estimate_visit', inquiryId: inquiry.id, servicePropertyId: inquiry.servicePropertyId || inquiry.propertyId || property.id, customerId: customer.id, serviceType: inquiry.serviceRequested, serviceCategory: inquiry.serviceCategory || property.serviceCategory || '', serviceAreaExceptionId: inquiry.serviceAreaExceptionId || property.serviceAreaExceptionId || null, serviceProperty: { address: property.address }, address: property.address, notes: inquiry.notes || '', assignedTo: inquiry.followUpMemberId || '', totalCost: '0', operationId: inquiryAppointmentOperation(query.scopeId, inquiry.id) } });
    } catch (failure) { if (currentScope.current === submittedScope) toast.error(failure.message || 'The inquiry could not be prepared for scheduling.'); }
    finally { if (currentScope.current === submittedScope) setPreparing(null); }
  };
  const estimateAction = inquiry => inquiry.estimateId
    ? <button type="button" className="text-sm text-primary-700 underline" onClick={() => navigate(`/estimates?estimate=${encodeURIComponent(inquiry.estimateId)}`)}>{inquiry.status === 'estimate_approved_scheduling_needed' ? 'Schedule Approved Work' : 'Open estimate'}</button>
    : null;
  if (!can?.('customers.manage')) return null;
  return <section aria-label="Inquiry and estimate follow-up" className="rounded-xl border bg-white">
    <details open={sectionOpen} onToggle={event => { const open = event.currentTarget.open; setSectionOpen(open); try { if (preferenceKey) localStorage.setItem(preferenceKey, String(open)); } catch { /* Storage unavailable; keep the current view. */ } }}>
    <summary className="cursor-pointer p-4 text-lg font-semibold">Inquiries and estimate follow-ups <span className="ml-2 text-sm font-normal text-gray-600">{query.isPending ? 'Loading…' : `${rows.length} loaded`}</span></summary>
    <div className="space-y-4 border-t p-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-gray-600">Reuse a customer, choose the service property, then schedule an estimate visit.</p><button type="button" className="btn-primary" onClick={() => setSelection({ scopeId: query.scopeId, inquiry: null })}>New Inquiry</button></div>
    <div className="flex flex-wrap gap-2">{[['all','All inquiries'],['new','New'],['due','Follow-ups due'],['overdue','Overdue'],['scheduled','Scheduled estimates'],['closed','Closed']].map(([id, title]) => <button key={id} type="button" aria-pressed={filter === id} className={`rounded-full border px-3 py-1 text-sm ${filter === id ? 'border-primary-600 bg-primary-50 text-primary-800' : 'bg-white text-gray-700'}`} onClick={() => { setFilter(id); setExpanded(false); }}>{title}</button>)}</div>
    {query.isPending && <p role="status">Loading inquiries…</p>}{query.error && <p role="alert" className="text-red-800">{query.error.message} <button type="button" className="underline" onClick={() => query.refetch()}>Retry inquiries</button></p>}
    {query.data && !rows.length && <p className="text-sm text-gray-600">No inquiries in this view.</p>}
    <div className="space-y-3">{visible.map(inquiry => <article key={inquiry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"><div><p className="font-semibold">{inquiry.customerName || inquiry.customer?.name || customers.find(row => row.id === inquiry.customerId)?.name || 'Customer'} · {inquiry.serviceRequested}</p><p className="text-sm text-gray-700">{inquiry.propertySnapshot?.address || inquiry.property?.address || inquiry.serviceProperty?.address || inquiry.propertyAddress || ''}</p><p className="text-sm">{statusLabel(inquiry.status)}{inquiry.followUpDate ? ` · Follow up ${followUpLabel(inquiry.followUpDate)}` : ''}</p></div><div className="flex flex-wrap gap-3"><button type="button" className="text-sm text-primary-700 underline" onClick={() => setSelection({ scopeId: query.scopeId, inquiry })}>Review inquiry</button>{estimateAction(inquiry)}{inquiry.appointmentId && <button type="button" className="text-sm text-primary-700 underline" onClick={() => navigate(`/jobs?job=${encodeURIComponent(inquiry.appointmentId)}`)}>Open estimate visit</button>}{!inquiry.appointmentId && !inquiry.estimateId && !['closed','converted'].includes(inquiry.status) && <button type="button" disabled={preparing === inquiry.id} className="text-sm text-primary-700 underline disabled:opacity-50" onClick={() => scheduleInquiry(inquiry)}>{preparing === inquiry.id ? 'Preparing estimate…' : 'Schedule Estimate'}</button>}</div></article>)}</div>
    {rows.length > 6 && <button type="button" className="text-sm text-primary-700 underline" onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer inquiries' : `Show ${rows.length - 6} more inquiries`}</button>}{query.data?.hasMore && <p className="text-xs text-amber-800">Only the 500 most recent inquiries are included; older follow-ups may not appear.</p>}
    {editor && <InquiryDialog key={`${editor.scopeId}:${editor.inquiry?.id || 'new'}`} scopeId={query.scopeId} inquiry={editor.inquiry} company={company} onClose={() => setSelection(null)} onSaved={saved} onSchedule={scheduleInquiry} />}
    {activeSchedule && <JobFormModal key={`${activeSchedule.scopeId}:${activeSchedule.inquiry.id}`} customers={[activeSchedule.customer, ...customers.filter(row => row.id !== activeSchedule.customer.id)]} defaults={activeSchedule.defaults} onClose={() => setSchedule(null)} onCreated={(job, metadata) => { void invalidate(['jobs','job','inquiries','customers','customer-stats']); if (!metadata?.keepOpen) setSchedule(null); }} />}
    </div>
    </details>
  </section>;
}
