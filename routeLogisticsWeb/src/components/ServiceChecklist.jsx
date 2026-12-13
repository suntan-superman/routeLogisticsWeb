import SelectControl from './SelectControl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { getClaims } from '../services/tenancy';
import { callWorkspace } from '../services/workspaceApi';
import { serviceAnswers, serviceReportText } from '../utils/serviceForms';
import ServiceTemplateEditor from './ServiceTemplateEditor';
import toast from 'react-hot-toast';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { useWorkspaceQuery } from '../hooks/useWorkspaceQuery';
import { workspaceAccessError } from '../services/workspaceQueryPolicy';
const answerFingerprint = (template, values) => {
  try {
    const normalized = serviceAnswers(template, values);
    for (const key of Object.keys(normalized)) if (Array.isArray(normalized[key])) normalized[key] = [...normalized[key]].sort();
    return JSON.stringify(normalized);
  } catch { return null; }
};
export default function ServiceChecklist({ job, readOnly = false, active = true }) {
  const { currentUser, company, role, can } = useAuth(), claims = getClaims();
  const draftKey = `rl-service-form-v1:${currentUser.uid}:${company?.id || 'solo'}:${role}:${claims?.membershipId || ''}:${job.id}`;
  const [data, setData] = useState(null), [answers, setAnswers] = useState({}), [selectedTemplate, setSelectedTemplate] = useState(''), [editing, setEditing] = useState(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false);
  const [previousDraft, setPreviousDraft] = useState(null);
  const live = useRef(false), lock = useRef(false), attempt = useRef(null), dirtyRef = useRef(false), latest = useRef(null), currentData = useRef(null);
  const revising = useRef(false);
  const [revisionOpen, setRevisionOpen] = useState(false);
  currentData.current = data;
  const formQuery = useWorkspaceQuery(['service-forms', job.id], () => callWorkspace('rlServiceForms', { action: 'read', jobId: job.id }));
  const catalogQuery = useWorkspaceQuery(['service-forms', 'catalog'], () => callWorkspace('rlServiceForms', { action: 'catalog' }), { enabled: can('jobs.schedule'), intervalMs: 300_000 });
  const templates = catalogQuery.data?.templates || [];
  const savedAnswers = useRef('');
  const formScope = `job:${job.id}`;
  const changedAnswerLabels = data?.form?.template?.fields?.filter(field => JSON.stringify(answers[field.id] ?? null) !== JSON.stringify(data.form.answers?.[field.id] ?? null)).map(field => ({ label: field.label, from: 'Saved answer', to: 'Edited answer' })) || [];
  const { confirmDiscard } = useUnsavedChanges(dirty || !!attempt.current, { scope: formScope, message: 'Your service answers have not been saved. Leave without saving the service report?', changes: changedAnswerLabels, save: () => save('draft') });
  const invalidate = useCallback(() => { live.current = false; }, []);
  const accept = useCallback((result, explicit = false) => {
      if (!live.current || !result) return;
      const current = currentData.current;
      // A delayed read must not roll back a locally confirmed save or assignment.
      if (current?.form && result.form && (result.form.assignmentVersion < current.form.assignmentVersion || result.form.assignmentVersion === current.form.assignmentVersion && result.form.responseVersion < current.form.responseVersion)) return;
      latest.current = result;
      if (dirtyRef.current || attempt.current) { if (current?.form?.assignmentVersion !== result.form?.assignmentVersion) setError('The assigned template changed. Your browser draft is retained for review.'); return; }
      if (lock.current && !explicit) return;
      setData(result); setError('');
      savedAnswers.current = result.form ? answerFingerprint(result.form.template, result.form.answers || {}) : '';
      let saved = null; try { saved = JSON.parse(localStorage.getItem(draftKey) || 'null'); setPreviousDraft(JSON.parse(localStorage.getItem(`${draftKey}:previous-current`) || 'null')); } catch { /* Invalid local draft cannot replace authorized server answers. */ }
      const closedJob = ['completed','cancelled','canceled'].includes(job.status);
      const serverHasAttempt = saved?.attempt && result.form?.responseVersion > saved.attempt.expectedVersion && saved.attempt.status === result.form.status && answerFingerprint(result.form.template, saved.attempt.answers || {}) === savedAnswers.current;
      if (serverHasAttempt) { localStorage.removeItem(draftKey); saved = null; }
      if (saved && saved.assignmentVersion === result.form?.assignmentVersion && saved.templateId === result.form?.template.id && saved.templateVersion === result.form?.template.version && !readOnly && !closedJob && (result.form.status !== 'completed' || revising.current)) { const changed = !!saved.attempt || answerFingerprint(result.form.template, saved.answers || {}) !== savedAnswers.current; setAnswers(saved.answers || {}); attempt.current = saved.attempt || null; setDirty(changed); dirtyRef.current = changed; if (changed) setNotice('Your unsaved browser draft has been restored.'); }
      else { setAnswers(result.form?.answers || {}); if (saved && (!result.form || !!saved.attempt || answerFingerprint(result.form.template, saved.answers || {}) !== savedAnswers.current)) { localStorage.setItem(`${draftKey}:previous:${saved.assignmentVersion}`,JSON.stringify(saved)); localStorage.setItem(`${draftKey}:previous-current`,JSON.stringify(saved)); setPreviousDraft(saved); setNotice('Earlier browser answers are retained separately for review. This report remains read-only until an authorized revision is started.'); } else if (saved) localStorage.removeItem(draftKey); }
  }, [draftKey, job.status, readOnly]);
  const load = async () => {
    const result = await formQuery.refetch();
    if (!live.current) return;
    if (result.error) setError(result.error.message || 'Service checklist could not be loaded.');
    else accept(result.data, true);
  };
  useEffect(() => {
    live.current = true; dirtyRef.current = false; attempt.current = null; revising.current = false; latest.current = null; currentData.current = null; savedAnswers.current = ''; setDirty(false); setRevisionOpen(false); setData(null); setAnswers({}); setEditing(null); setPreviousDraft(null); setSelectedTemplate(''); setError(''); setNotice('');
    return invalidate;
    // A job/scope change owns this form. Poll/response revisions must not reset drafts.
  }, [job.id, draftKey, invalidate]);
  useEffect(() => { accept(formQuery.data); }, [formQuery.data, accept]);
  useEffect(() => { if (active && data) void formQuery.refetch(); }, [active, job.status, job.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (['completed','cancelled','canceled'].includes(job.status)) { attempt.current = null; dirtyRef.current = false; revising.current = false; setDirty(false); setRevisionOpen(false); if (latest.current?.form) { setData(latest.current); setAnswers(latest.current.form.answers || {}); } } }, [job.status]);
  useEffect(() => { if (workspaceAccessError(formQuery.error)) { setData(null); setAnswers({}); setEditing(null); setPreviousDraft(null); latest.current = null; currentData.current = null; } }, [formQuery.error]);
  const change = (field, value) => {
    if (lock.current || attempt.current) return;
    const next = { ...answers, [field.id]: value }, fingerprint = answerFingerprint(data.form.template, next), changed = fingerprint === null || fingerprint !== savedAnswers.current;
    setAnswers(next); setDirty(changed); dirtyRef.current = changed; setNotice('');
    try { if (changed) localStorage.setItem(draftKey, JSON.stringify({ assignmentVersion: data.form.assignmentVersion, templateId: data.form.template.id, templateVersion: data.form.template.version, template: data.form.template, answers: next })); else localStorage.removeItem(draftKey); } catch { setError('Browser storage is unavailable. Keep this page open until the service report is saved.'); }
  };
  const perform = async action => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try { if (!navigator.onLine) throw new Error('Reconnect to save this service report. Your browser draft is retained.'); await action(); return true; }
    catch (failure) { if (live.current) { const detail = failure.message || 'The service report was not saved. Your draft is retained.'; setError(detail); toast.error(detail); } return false; }
    finally { lock.current = false; if (live.current) setBusy(false); }
  };
  const save = status => { if (status === 'draft' && !dirtyRef.current && !attempt.current) return; return perform(async () => {
    const form = data.form;
    const payload = attempt.current || { action: 'save', jobId: job.id, operationId: crypto.randomUUID(), templateId: form.template.id, templateVersion: form.template.version, assignmentVersion: form.assignmentVersion, expectedVersion: form.responseVersion, status, answers: serviceAnswers(form.template, answers, status === 'completed') };
    localStorage.setItem(draftKey,JSON.stringify({assignmentVersion:form.assignmentVersion,templateId:form.template.id,templateVersion:form.template.version,template:form.template,answers,attempt:payload}));
    attempt.current = payload;
    const result = await callWorkspace('rlServiceForms', payload);
    if (!live.current) return;
    if (result.status === 'conflict') { attempt.current = null; setDirty(true); dirtyRef.current = true; latest.current = { ...data, form: result.server }; throw new Error('This service report changed online. Your draft is retained. Review the latest report before retrying.'); }
    const saved = { ...data, form: { ...form, answers: payload.answers, status: payload.status, responseVersion: result.version ?? form.responseVersion } };
    savedAnswers.current = answerFingerprint(form.template, payload.answers); latest.current = saved; currentData.current = saved; setData(saved); formQuery.setData(saved);
    attempt.current = null; dirtyRef.current = false; revising.current = false; setRevisionOpen(false); setDirty(false); localStorage.removeItem(draftKey); setNotice('Service report saved. This does not change the job status.'); toast.success('Service report saved.'); await load();
  }); };
  const assign = () => perform(async () => {
    if (dirtyRef.current) throw new Error('Save or discard your current service answers before changing templates.');
    const template = templates.find(row => `${row.id}:${row.version}` === selectedTemplate); if (!template) throw new Error('Choose a service template.');
    const result = await callWorkspace('rlServiceForms', { action: 'assign', jobId: job.id, templateId: template.id, templateVersion: template.version, expectedVersion: data.form?.assignmentVersion || 0 }); if (live.current) { const assigned = { ...data, form: result.form }; currentData.current = assigned; formQuery.setData(assigned); toast.success('Service template assigned.'); } await load();
  });
  const openJob = !['completed','cancelled','canceled'].includes(job.status);
  const editable = !!data?.enabled && !!data.form && !readOnly && openJob && (data.form.status !== 'completed' || revisionOpen), manager = can('jobs.schedule');
  const download = row => { const url = URL.createObjectURL(new Blob([serviceReportText(row)], { type: 'text/plain;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = `service-report-${job.id}-${row.responseVersion}.txt`; link.click(); URL.revokeObjectURL(url); };
  return <section className="space-y-4 rounded border bg-white p-4" aria-label="Service checklist"><h3 className="text-lg font-semibold">Service checklist</h3><p className="text-sm text-gray-600">Versioned service observations. Chemical application records remain separate.</p>
    {(error || formQuery.error || catalogQuery.error) && <p role="alert" className="text-red-700">{error || formQuery.error?.message || catalogQuery.error?.message}</p>}{notice && <p role="status">{notice}</p>}{formQuery.isFetching && data && active && <p role="status">Refreshing available job photos and service report…</p>}{!data && !error && !formQuery.error && <p role="status">Loading service template…</p>}
    {previousDraft && <details className="rounded border bg-amber-50 p-3"><summary className="min-h-11 cursor-pointer font-medium">Review retained earlier service answers</summary><p className="text-sm">{previousDraft.template?.name || 'Earlier service template'} · template v{previousDraft.templateVersion}. These answers are retained for review and are not submitted to a different template automatically.</p>{Object.entries(previousDraft.answers || {}).map(([key,value]) => { const field=previousDraft.template?.fields?.find(row=>row.id===key); return <p className="mt-1 whitespace-pre-wrap text-sm" key={key}>{field?.label || key}: {Array.isArray(value) ? field?.type === 'photos' ? `${value.length} private photo references` : value.join(', ') : String(value)}{field?.unit ? ` ${field.unit}` : ''}</p>; })}</details>}
    {data && !data.enabled && <p>Service forms are not enabled yet.</p>}{data && !data.form && <p>No service template attached. A manager can select one for this job.</p>}
    {data?.form && <><h4 className="font-semibold">{data.form.template.name} · template v{data.form.template.version}</h4><p className="text-sm">Service date: {data.form.serviceDate || 'Not set'} · report revision {data.form.responseVersion} · {data.form.status}</p><p className="text-sm">{data.form.template.description}</p>
      {data.form.status === 'completed' && !revisionOpen && <p className="text-sm">This completed service report is read-only. Saved revisions remain in the history below.</p>}
      {data.form.status === 'completed' && openJob && !readOnly && !revisionOpen && <button className="btn-secondary" onClick={() => { revising.current = true; setRevisionOpen(true); setNotice('Editing a new service report revision. Save or discard your changes.'); }}>Start report revision</button>}
      {data.form.template.fields.map(field => <div key={field.id}><label className="block font-medium" htmlFor={`service-${job.id}-${field.id}`}>{field.label}{field.required ? ' *' : ''}{field.unit ? ` (${field.unit})` : ''}</label>
        {['text','notes'].includes(field.type) && <textarea id={`service-${job.id}-${field.id}`} className="input-field mt-1 w-full" value={answers[field.id] || ''} maxLength={field.maxLength} disabled={!editable || busy || !!attempt.current} onChange={event => change(field,event.target.value)} />}
        {field.type === 'number' && <input id={`service-${job.id}-${field.id}`} type="number" step="any" min={field.min} max={field.max} className="input-field mt-1" value={answers[field.id] ?? ''} disabled={!editable || busy || !!attempt.current} onChange={event => change(field,event.target.value)} />}
        {field.type === 'select' && <SelectControl id={`service-${job.id}-${field.id}`} className="input-field mt-1" value={answers[field.id] || ''} disabled={!editable || busy || !!attempt.current} onChange={event => change(field,event.target.value)}><option value="">Choose…</option>{field.options.map(option => <option key={option}>{option}</option>)}</SelectControl>}
        {['checklist','photos'].includes(field.type) && <>{field.type === 'photos' && <p className="text-sm text-gray-600">{data.photos.length} available job photo{data.photos.length === 1 ? '' : 's'}; {(answers[field.id] || []).length} selected for {revisionOpen ? 'the next revision' : 'this report revision'}. {editable ? `Choose up to ${field.maxPhotos} and save the report. Photos uploaded in the Photos tab appear after refreshing.` : 'Other job evidence remains available in the Photos tab.'}</p>}{(field.type === 'photos' ? data.photos.map((photo,index) => ({ value: photo.id,label: photo.caption || `Job photo ${index+1}` })) : field.options.map(option => ({ value: option,label: option }))).map(option => <label key={option.value} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={(answers[field.id] || []).includes(option.value)} disabled={!editable || busy || !!attempt.current} onChange={event => change(field,event.target.checked ? [...(answers[field.id] || []),option.value] : (answers[field.id] || []).filter(value => value !== option.value))} />{option.label}</label>)}</>}
      </div>)}
      {editable && <div className="flex flex-wrap gap-3"><button className="btn-secondary" disabled={busy || (!dirty && !attempt.current)} onClick={() => save('draft')}>{attempt.current ? 'Retry saved attempt' : 'Save service draft'}</button>{!attempt.current && <button className="btn-primary" disabled={busy} onClick={() => save('completed')}>Finalize service report</button>}</div>}
      {dirty && <button className="min-h-11 underline" disabled={busy} onClick={async () => { if (!(await confirmDiscard())) return; const restored = latest.current || data; attempt.current = null; dirtyRef.current = false; setDirty(false); localStorage.removeItem(draftKey); savedAnswers.current = restored.form ? answerFingerprint(restored.form.template, restored.form.answers || {}) : ''; setData(restored); setAnswers(restored.form?.answers || {}); setNotice('Unsaved service answers discarded.'); }}>Discard unsaved service answers</button>}
      {revisionOpen && !dirty && !attempt.current && <button className="min-h-11 underline" onClick={() => { revising.current = false; setRevisionOpen(false); setNotice('Report revision cancelled.'); }}>Cancel report revision</button>}
    </>}
    {data?.enabled && manager && !readOnly && !['completed','cancelled','canceled'].includes(job.status) && <div className="space-y-3 border-t pt-3"><label className="block">Service template<SelectControl className="input-field mt-1 block" value={selectedTemplate} onChange={event => setSelectedTemplate(event.target.value)}><option value="">Choose a template</option>{templates.map(template => <option key={`${template.id}:${template.version}`} value={`${template.id}:${template.version}`}>{template.name} v{template.version}{template.status === 'foundation' ? ' — foundation' : ''}</option>)}</SelectControl></label>
      <button className="btn-secondary" disabled={busy || dirty || !selectedTemplate} onClick={assign}>Assign template version</button><button className="ml-3 underline" disabled={busy || !selectedTemplate} onClick={() => setEditing(templates.find(row => `${row.id}:${row.version}` === selectedTemplate))}>Customize company template</button>
      {editing && <ServiceTemplateEditor key={`${editing.id}:${editing.version}`} scope={formScope} starter={editing} busy={busy} onCancel={() => setEditing(null)} onPublish={template => perform(async () => { const result = await callWorkspace('rlServiceForms', { action: 'publish',template }); catalogQuery.setData(previous => ({ ...previous, templates: [...(previous?.templates || []).filter(row => row.id !== result.template.id), result.template] })); setSelectedTemplate(`${result.template.id}:${result.template.version}`); setEditing(null); setNotice('New template version published. Assign it explicitly to a job.'); toast.success('Service template version published.'); })} />}
    </div>}
    <button className="min-h-11 underline" disabled={busy} onClick={load}>Refresh service checklist</button>
    {!!data?.reports?.length && <section className="space-y-2"><h4 className="font-semibold">Service report history</h4>{data.reports.map(row => <article key={row.id} className="rounded border p-3"><p>{row.report.templateName} v{row.report.templateVersion} · revision {row.responseVersion} · {row.status}</p><p className="text-sm">{new Date(row.createdAt).toLocaleString()} · {row.report.fields.filter(field => field.type === 'photos').reduce((count, field) => count + (Array.isArray(field.value) ? field.value.length : 0), 0)} photo(s) selected for this revision</p><button className="min-h-11 underline" onClick={() => download(row)}>Download service report</button></article>)}</section>}
  </section>;
}
