import { useEffect, useRef, useState } from 'react';
import TechnicianAvailability from './TechnicianAvailability';
import SelectControl from './SelectControl';
import TimeSelect from './TimeSelect';
import { callWorkspace } from '../services/workspaceApi';
import { technicianDisplayName } from '../utils/technicianDisplayName';
import { formatDuration } from '../utils/presentation';
import { isPastAppointment } from '../utils/dispatch';

export default function DispatchAppointmentChange({ job, team, companyId, timeZone, initialMemberId, onClose, onSaved }) {
  const [memberId, setMemberId] = useState(initialMemberId ?? job.assignedTo ?? '');
  const [date, setDate] = useState(job.date || '');
  const [time, setTime] = useState(job.time || '09:00');
  const [kind, setKind] = useState(['service', 'estimate_visit'].includes(job.appointmentKind) ? job.appointmentKind : '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pastAcknowledged, setPastAcknowledged] = useState(false);
  const lock = useRef(false);
  const panel = useRef(null);
  useEffect(() => {
    const previous = globalThis.document?.body?.style?.overflow;
    if (globalThis.document?.body?.style) globalThis.document.body.style.overflow = 'hidden';
    panel.current?.querySelector?.('input')?.focus?.();
    return () => { if (globalThis.document?.body?.style) globalThis.document.body.style.overflow = previous || ''; };
  }, []);
  const duration = Number(job.estimatedDuration ?? job.duration ?? 1);
  const changed = memberId !== (job.assignedTo || '') || date !== job.date || time !== job.time || kind !== job.appointmentKind;
  const pastChange = changed && isPastAppointment(date, time, timeZone);
  const member = team.find(row => row.id === memberId);
  const prior = team.find(row => row.id === job.assignedTo);
  const oldName = job.assignedTo ? technicianDisplayName(prior || { assignedToName: job.assignedToName }, 'Assigned technician') : 'Unassigned';
  const newName = memberId ? technicianDisplayName(member || { assignedToName: memberId === job.assignedTo ? job.assignedToName : '' }, 'Selected technician') : 'Unassigned';
  const submit = async event => {
    event.preventDefault();
    if (lock.current || !changed) return;
    if (!['service', 'estimate_visit'].includes(kind)) { setError('Choose Service job or Estimate visit for this legacy appointment.'); return; }
    if (!date || !time) { setError('Choose an appointment date and time.'); return; }
    if (pastChange && !pastAcknowledged) { setError('Confirm that this past appointment change is intentional.'); return; }
    lock.current = true; setBusy(true); setError('');
    try {
      const appointmentChanged = date !== job.date || time !== job.time;
      const action = appointmentChanged || memberId === (job.assignedTo || '') || !['service', 'estimate_visit'].includes(job.appointmentKind) ? 'update' : 'assign';
      const patch = { ...(action === 'update' ? { assignedTo: memberId || null, date, time } : {}),
        ...(!['service', 'estimate_visit'].includes(job.appointmentKind) ? { appointmentKind: kind } : {}),
        ...((note.trim() || pastChange) ? { revisions: [{ reason: [note.trim(), pastChange ? 'Past appointment intentionally confirmed' : ''].filter(Boolean).join(' · ') }] } : {}) };
      await callWorkspace('rlManageJob', { action, id: job.id, ...(action === 'assign' ? { memberId: memberId || null } : {}), job: patch, expectedVersion: job.updatedAt || null,
        ...(job.status === 'in-progress' && memberId !== (job.assignedTo || '') ? { reviewStartedWork: true } : {}) });
      await onSaved();
    } catch (failure) { setError(failure.message || 'The appointment could not be changed. Refresh and retry.'); }
    finally { lock.current = false; setBusy(false); }
  };
  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-gray-900/60 p-3" role="presentation">
    <form ref={panel} role="dialog" aria-modal="true" aria-labelledby="dispatch-change-title" onKeyDown={event => {
      if (event.key === 'Escape' && !busy) { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (event.key === 'Tab') {
        const controls = [...(panel.current?.querySelectorAll?.('input:not(:disabled),select:not(:disabled),textarea:not(:disabled),button:not(:disabled)') || [])];
        if (event.shiftKey && globalThis.document?.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
        else if (!event.shiftKey && globalThis.document?.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
      }
    }} onSubmit={submit} className="max-h-[95dvh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-2xl">
      <h2 id="dispatch-change-title" className="text-xl font-semibold">Reassign / Reschedule</h2>
      <p className="mt-1 text-sm text-gray-600">{job.customerName || 'Customer'} · {job.serviceType || 'Service'}</p>
      <div className="mt-4 grid gap-2 rounded-lg border bg-gray-50 p-3 text-sm sm:grid-cols-2">
        <div><strong>Current</strong><p>{job.date} at {job.time || 'time not set'}</p><p>{oldName}</p></div>
        <div><strong>Proposed</strong><p>{date || 'Choose date'} at {time || 'choose time'}</p><p>{newName}</p></div>
        <p className="sm:col-span-2">Duration remains {formatDuration(duration)}. Existing visit evidence and history are retained.</p>
      </div>
      {!['service', 'estimate_visit'].includes(job.appointmentKind) && <label className="mt-4 block text-sm font-medium">Appointment kind<SelectControl aria-label="Appointment kind" className="input-field mt-1 w-full" value={kind} disabled={busy} onChange={event => { setKind(event.target.value); setPastAcknowledged(false); }}><option value="">Choose classification…</option><option value="service">Service job</option><option value="estimate_visit">Estimate visit</option></SelectControl><span className="mt-1 block text-xs text-amber-800">This legacy job has no valid classification. Select its original purpose before saving.</span></label>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">Date<input aria-label="Appointment date" type="date" value={date} disabled={busy} onChange={event => { setDate(event.target.value); setPastAcknowledged(false); }} className="input-field mt-1 w-full" /></label>
        <TimeSelect label="Appointment time" value={time} disabled={busy} onChange={value => { setTime(value); setPastAcknowledged(false); }} className="input-field mt-1 w-full" />
      </div>
      <div className="mt-4"><TechnicianAvailability companyId={companyId} memberId={memberId} memberName={oldName} date={date} time={time} estimatedDuration={duration} jobId={job.id} serviceCategory={job.serviceCategory || ''} serviceType={job.serviceType || ''} disabled={busy} onMemberChange={value => { setMemberId(value); setPastAcknowledged(false); }} /></div>
      {job.status === 'in-progress' && memberId !== (job.assignedTo || '') && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Review work, photos and offline changes with both technicians before reassigning this in-progress visit.</p>}
      <label className="mt-4 block text-sm font-medium">Change note (optional)<textarea value={note} maxLength={1000} disabled={busy} onChange={event => setNote(event.target.value)} className="input-field mt-1 w-full" rows={2} /></label>
      {pastChange && <div className="mt-3 rounded-lg border border-amber-500 bg-amber-50 p-3 text-sm text-amber-950"><p className="font-semibold">This proposed appointment is in the past in the company time zone.</p><p>Save only for an intentional historical correction. This does not mark the work complete.</p><label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={pastAcknowledged} disabled={busy} onChange={event => setPastAcknowledged(event.target.checked)} />I confirm this past appointment change is intentional.</label></div>}
      <p className="mt-2 text-xs text-gray-600">The server checks the proposed schedule and assignment again before saving. A date or time change may queue a confirmation text only when company SMS settings and customer consent permit it. A new technician assignment may notify that technician.</p>
      {error && <p role="alert" className="mt-3 rounded bg-red-50 p-2 text-sm text-red-800">{error}</p>}
      <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn-secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="btn-primary" disabled={busy || !changed || !kind}>{busy ? 'Saving…' : 'Confirm changes'}</button></div>
    </form>
  </div>;
}
