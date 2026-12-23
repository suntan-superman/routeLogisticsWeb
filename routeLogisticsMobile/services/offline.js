import { readWorkspace, callWorkspace } from './workspaceApi';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { auth } from '../constants/firebase';
import { AppState } from 'react-native';
import { getClaims, tenantFields, requireWorkspace } from './tenancy';
import { createQueue, retryDelay, revisionOperation, blockedByAlertAcknowledgment, compatibleJobState, linkRevision, advanceRevision, restoreLegacyDependencies, repairCompletionAfterDeparture, prepareAutomaticRecovery } from './offlineQueueCore';
import { conflictOperationSummary } from './offlineConflictDiagnostics';
import { reviewJobConflict, applyReviewedJobConflict } from './jobConflictRecoveryCore';
import { createWorkNoteDraftStore } from './workNoteDraftCore';
import { recordOfflineTiming } from './offlineTimings';

const queues = new Map(), draining = new Map(), listeners = new Set();
const pausedAccounts = new Set(), writing = new Map();
const noteDraftStores = new Map();
// Diagnostics contain queue metadata and decisions only. Never record patches,
// report answers, photo bytes, credentials, or callable request bodies.
const syncDecisions = new Map();
export function recordSyncDecision(scope, jobId, decision, details = {}) {
  const entries = syncDecisions.get(scope) || [];
  entries.push({ at: new Date().toISOString(), jobId: jobId || null, decision, ...details });
  if (entries.length > 80) entries.splice(0, entries.length - 80);
  syncDecisions.set(scope, entries);
}
const networkDecision = async () => {
  const net = await NetInfo.fetch();
  return { isConnected: net.isConnected ?? null, isInternetReachable: net.isInternetReachable ?? null,
    offline: net.isConnected !== true || net.isInternetReachable !== true };
};
const timingKind = row => {
  if (row.kind === 'job' && row.patch?.status === 'completed') return 'completion';
  if (row.kind === 'job' && Object.hasOwn(row.patch || {}, 'notes')) return 'notes';
  if (row.kind === 'service-form') return 'checklist';
  if (row.kind === 'visit' && row.record?.type === 'arrived') return 'arrival';
  if (row.kind === 'visit' && row.record?.type === 'departed') return 'departure';
  return row.kind;
};
const accountPrefix = uid => `rl-offline-v1:${auth.app.options.projectId}:${uid}:`;
const pausedScope = scope => [...pausedAccounts].some(uid => scope.startsWith(accountPrefix(uid)));
function trackWrite(uid, task) {
  if (!writing.has(uid)) writing.set(uid, new Set());
  writing.get(uid).add(task);
  return task.finally(() => { writing.get(uid)?.delete(task); });
}
function saveWork(change) {
  const uid = auth.currentUser?.uid;
  if (!uid || pausedAccounts.has(uid)) return Promise.reject(new Error('Account deletion is in progress. Saved work cannot change until it finishes.'));
  const task = Promise.resolve().then(change);
  return trackWrite(uid, task);
}
export const offlineVersion = (v) => v instanceof Date ? v.toISOString() : v?.toDate ? v.toDate().toISOString() : v?.seconds != null ? new Date(v.seconds * 1000 + (v.nanoseconds || 0) / 1e6).toISOString() : v || null;
export const isOffline = async (diagnostic = null) => {
  try {
    const network = await networkDecision();
    if (diagnostic?.scope && diagnostic?.jobId) recordSyncDecision(diagnostic.scope, diagnostic.jobId, diagnostic.phase || 'connectivity-check', network);
    return network.offline;
  } catch (error) {
    if (diagnostic?.scope && diagnostic?.jobId) recordSyncDecision(diagnostic.scope, diagnostic.jobId, 'connectivity-check-error', { errorCode: error.code || 'unknown' });
    throw error;
  }
};
export function offlineScope() {
  requireWorkspace();
  const claims = getClaims();
  // Role and assignment changes cannot expose a previous manager's cached jobs.
  return `rl-offline-v1:${auth.app.options.projectId}:${auth.currentUser.uid}:${claims?.companyId || 'personal'}:${claims?.role || 'owner'}:${claims?.membershipId || ''}`;
}
export function subscribeOffline(callback) { listeners.add(callback); return () => listeners.delete(callback); }
function notify() { listeners.forEach((callback) => { try { callback()?.catch?.(() => {}); } catch { /* UI listeners cannot fail a persisted operation. */ } }); }
function queue(scope = offlineScope()) { if (!queues.has(scope)) queues.set(scope, createQueue(AsyncStorage, `${scope}:queue`, notify)); return queues.get(scope); }
export const queuedWork = () => queue().read();
export const getQueuedOperation = async id => (await queuedWork()).find(row => row.id === id) || null;
export async function reviewBlockingJobConflict(jobId, completionId) {
  const scope = offlineScope();
  if (draining.has(scope)) await draining.get(scope);
  if (await isOffline()) throw new Error('Connect to review the current server work order. Saved work remains on this device.');
  const rows = await queue(scope).read(), completion = rows.find(row => row.id === completionId && row.jobId === jobId);
  const blocker = rows.find(row => row.id === completion?.versionDependency);
  if (!blocker || blocker.kind !== 'job' || blocker.state !== 'conflict') throw new Error('The blocking operation changed. Refresh the saved completion.');
  const current = (await readWorkspace('jobs', { id: jobId })).job;
  if (offlineScope() !== scope) throw new Error('Your workspace changed. Reopen this job.');
  if (!auth.currentUser?.emailVerified) throw new Error('Verify your account before resolving saved work.');
  return reviewJobConflict(blocker, completion, current, getClaims(), auth.currentUser.uid);
}
export const resolveBlockingJobConflict = (jobId, completionId, action, reviewed) => saveWork(async () => {
  const scope = offlineScope();
  if (draining.has(scope)) await draining.get(scope);
  if (!reviewed || reviewed.completionId !== completionId) throw new Error('Review the saved change and latest online work before continuing.');
  const currentReview = await reviewBlockingJobConflict(jobId, completionId);
  if (currentReview.operationId !== reviewed.operationId || currentReview.serverVersion !== reviewed.serverVersion
    || JSON.stringify(currentReview.fields) !== JSON.stringify(reviewed.fields))
    throw new Error('The server or saved change changed since your review. Refresh and review it again.');
  if (action === 'satisfied' && !currentReview.allSatisfied) throw new Error('Some saved changes are not on the server. Review them before continuing.');
  if (action === 'resubmit' && currentReview.allSatisfied) throw new Error('The saved change is already on the server. Reconcile it instead.');
  const work = queue(scope), replacementId = action === 'resubmit' ? Crypto.randomUUID() : null;
  let result;
  await work.edit(rows => { result = applyReviewedJobConflict(rows, currentReview, action, replacementId); });
  if (result.reconciled) {
    const original = (await work.read()).find(row => row.id === result.operationId);
    if (original?.workNoteDraft?.revision) {
      try { await noteStore(scope, jobId).compareAndSet(original.workNoteDraft.revision, draft => ({ ...draft, state: 'synced', dirty: false, serverVersion: currentReview.serverVersion })); }
      catch { recordSyncDecision(scope, jobId, 'reviewed-job-note-draft-refresh-failed', { operationId: result.operationId }); }
    }
  }
  recordSyncDecision(scope, jobId, result.reconciled ? 'reviewed-job-operation-already-satisfied' : 'reviewed-job-operation-resubmitted',
    { operationId: result.operationId, completionId });
  void flushOffline().catch(() => {});
  return result;
});
export async function completionSyncDiagnostics(jobId) {
  const scope = offlineScope(), rows = await queue(scope).read();
  const claims = getClaims();
  const completion = [...rows].reverse().find(row => row.jobId === jobId && row.kind === 'job' && row.patch?.status === 'completed' && row.state !== 'discarded');
  const index = completion ? rows.findIndex(row => row.id === completion.id) : -1;
  const earlier = index < 0 ? null : rows.slice(0, index).find(row => row.jobId === jobId && (revisionOperation(row) || row.kind === 'service-form') && !['synced', 'discarded'].includes(row.state));
  const dependency = completion?.versionDependency ? rows.find(row => row.id === completion.versionDependency) : null;
  const network = await networkDecision().catch(() => ({ isConnected: null, isInternetReachable: null, offline: true, checkError: 'NetInfo fetch failed' }));
  const photos = await Promise.all(rows.filter(row => row.jobId === jobId && row.kind === 'photo').map(async row => {
    const uri = queuedPhotoUri(row);
    const localFile = uri ? await FileSystem.getInfoAsync(uri).catch(() => null) : null;
    return { id: row.id, state: row.state, attempts: row.attempts || 0, uploadedAt: row.uploadedAt || null,
      errorCode: row.errorCode || null, referenceProposal: !!row.metadata?.referenceCategory,
      localFilePresent: uri ? !!localFile?.exists && !localFile.isDirectory : false };
  }));
  return {
    diagnosticVersion: 2, capturedAt: new Date().toISOString(), jobId, appState: AppState.currentState,
    workspace: { companyId: claims?.companyId || null, role: claims?.role || null,
      membershipId: claims?.membershipId || null, emailVerified: !!auth.currentUser?.emailVerified },
    network, worker: { running: draining.has(scope), accountPaused: pausedScope(scope) },
    completion: completion ? { id: completion.id, state: completion.state, attempts: completion.attempts || 0,
      createdAt: completion.createdAt || null, submittedAt: completion.submittedAt || null,
      lastAttemptAt: completion.lastAttemptAt || null, lastResultAt: completion.lastResultAt || null,
      lastResultCode: completion.lastResultCode || null,
      nextAttempt: completion.nextAttempt || 0, retryEligible: completion.state === 'pending' && (completion.nextAttempt || 0) <= Date.now(),
      expectedVersion: completion.expectedVersion || null, versionDependency: completion.versionDependency || null,
      errorCode: completion.errorCode || null } : null,
    blockers: completion ? { criticalAcknowledgment: blockedByAlertAcknowledgment(completion, rows),
      earlierOperation: earlier ? (conflictOperationSummary(earlier) || { id: earlier.id, kind: earlier.kind, state: earlier.state, errorCode: earlier.errorCode || null }) : null,
      versionDependencyState: completion.versionDependency ? dependency?.state || 'missing' : null } : null,
    photos,
    decisions: (syncDecisions.get(scope) || []).filter(entry => !entry.jobId || entry.jobId === jobId).slice(-24),
  };
}
export const photoNeedsRecovery = row => row?.kind === 'photo' && !['synced', 'discarded'].includes(row.state)
  && (['failed', 'conflict'].includes(row.state) || ['photo-missing', 'photo-unreadable', 'photo-invalid-reference'].includes(row.errorCode)
    || /Saved photo could not be located|Saved photo cannot be read|File is not readable|readAsStringAsync|ENOENT/i.test(row.error || ''));
// Inspect only this account's queued file. Older records can have a missing
// file without a settled error/state, so a queue-status check alone is not
// sufficient to render recovery actions.
export async function inspectQueuedPhoto(row) {
  if (row?.kind !== 'photo' || row.uploadedAt || ['synced', 'discarded', 'syncing'].includes(row.state)) return row;
  const uri = queuedPhotoUri(row);
  if (!uri) return { ...row, errorCode: 'photo-invalid-reference', error: 'Saved photo reference is invalid. Review or replace the photograph before completing this visit.' };
  const info = await FileSystem.getInfoAsync(uri).catch(() => null);
  return info?.exists && !info.isDirectory ? row : { ...row, errorCode: 'photo-missing', error: 'Saved photo could not be located. Review or replace the photograph before completing this visit.' };
}
export async function checkFailedPhotoReplacement(jobId, id) {
  const scope = offlineScope();
  if (draining.has(scope)) await draining.get(scope);
  const row = await inspectQueuedPhoto((await queuedWork()).find(entry => entry.id === id));
  if (!photoNeedsRecovery(row) || row.jobId !== jobId || row.state === 'syncing') throw new Error('This photo is no longer ready for recovery. Refresh job photos.');
  const claims = getClaims();
  if (!auth.currentUser?.emailVerified || row.attribution?.userId !== auth.currentUser.uid || row.attribution?.companyId !== (claims?.companyId || null))
    throw new Error('Only the verified photographer in the current company can replace this failed local photograph.');
  if (row.uploadedAt || row.metadata?.referenceCategory) throw new Error('This photo may already be stored or proposed as a property reference. Retry its proposal or ask management to review it.');
  if (await isOffline()) {
    if (row.submittedAt) throw new Error('Connect to verify that this photograph did not reach the server before replacing it.');
  } else {
    const remote = await readWorkspace('photos', { jobId });
    if ((remote.photos || []).some(photo => photo.id === `${row.attribution.userId}_${id}`)) throw new Error('The original photograph already reached the server. Refresh photos instead of taking a duplicate.');
  }
  return row;
}
// A failed photo remains in the queue audit. Its replacement is a new photo
// operation; the original is retired only after the new file is durable.
export const retireFailedPhoto = (jobId, id) => saveWork(async () => {
  const scope = offlineScope(), work = queue(scope);
  if (draining.has(scope)) await draining.get(scope);
  const prior = await inspectQueuedPhoto((await work.read()).find(row => row.id === id));
  if (!photoNeedsRecovery(prior) || prior.jobId !== jobId || prior.state === 'syncing') throw new Error('This photo is no longer ready for recovery. Refresh the job photos.');
  const claims = getClaims();
  if (!auth.currentUser?.emailVerified || prior.attribution?.userId !== auth.currentUser.uid || prior.attribution?.companyId !== (claims?.companyId || null))
    throw new Error('Only the verified photographer in the current company can remove this failed local photograph.');
  if (prior.uploadedAt || prior.metadata?.referenceCategory) throw new Error('This photo may already be stored or proposed as a property reference. Ask management to review it before removing it.');
  if (prior.metadata?.requiredEvidence || (await work.read()).some(row => row.kind === 'service-form' && row.jobId === jobId && row.state !== 'discarded' && JSON.stringify(row.record || {}).includes(id)))
    throw new Error('This photograph is referenced by a service report or required evidence. Replace it before completing the visit.');
  if (await isOffline() && prior.submittedAt) throw new Error('Connect to verify that this photograph did not reach the server before removing it.');
  if (!(await isOffline())) {
    const remote = await readWorkspace('photos', { jobId });
    if ((remote.photos || []).some(photo => photo.id === `${prior.attribution?.userId}_${id}`)) throw new Error('This photograph is already on the server. Refresh photos; it cannot be removed as a failed upload.');
  }
  await work.edit(rows => {
    const row = rows.find(entry => entry.id === id);
    if ((!photoNeedsRecovery(row) && !(photoNeedsRecovery(prior) && row.state === prior.state && row.localUri === prior.localUri)) || row.jobId !== jobId || row.state === 'syncing') throw new Error('Photo status changed. Refresh and try again.');
    row.state = 'discarded'; row.discardedAt = Date.now(); row.discardedReason = 'technician-confirmed-failed-photo';
  });
  void flushOffline().catch(() => {});
  return { operationId: id };
});
export const alertKey = alert => `${alert.source}:${alert.id}:${alert.version}`;
export async function readJobAlerts(jobId, fallbackAlerts = null) {
  const scope = offlineScope();
  const cached = await readCache(`job-alerts:${jobId}`, scope);
  let server = { alerts: Array.isArray(fallbackAlerts) ? fallbackAlerts : cached?.alerts || [], acknowledgments: cached?.acknowledgments || [] };
  let source = 'device';
  if (!(await isOffline())) {
    try {
      server = await callWorkspace('rlOperationalAlerts', { action: 'status', jobId });
      if (scope !== offlineScope()) throw new Error('Your workspace changed. Reopen this job.');
      await writeCache(`job-alerts:${jobId}`, server, scope);
      source = 'server';
    } catch (error) {
      if (['functions/permission-denied', 'functions/unauthenticated'].includes(error.code)) throw error;
      if (!server) throw error;
    }
  }
  const saved = (await queue(scope).read()).filter(row => row.kind === 'alert-ack' && row.jobId === jobId && !['discarded'].includes(row.state));
  return { alerts: server.alerts || fallbackAlerts || [], acknowledgments: server.acknowledgments || [], source, local: saved.map(row => ({ alertKey: row.alertKey, state: row.state, error: row.error || '' })) };
}
export const saveAlertAcknowledgmentOffline = (job, alert) => saveWork(async () => {
  const scope = offlineScope(), claims = getClaims(), uid = auth.currentUser?.uid;
  if (!auth.currentUser?.emailVerified || !job?.id || job.companyId !== claims?.companyId || claims?.role === 'technician' && (job.assignedTo !== claims.membershipId || job.assignedToUid && job.assignedToUid !== uid)) throw new Error('Reopen an assigned job with your verified account before acknowledging this alert.');
  if (alert?.severity !== 'critical' || alert.active !== true || !alert.source || !alert.id || !Number.isInteger(alert.version)) throw new Error('Refresh the current critical alert before acknowledging it.');
  const key = alertKey(alert), existing = (await queue(scope).read()).find(row => row.kind === 'alert-ack' && row.jobId === job.id && row.alertKey === key && row.state !== 'discarded');
  if (existing) {
    if (['failed', 'conflict'].includes(existing.state)) { await queue(scope).patch(existing.id, { state: 'pending', attempts: 0, nextAttempt: 0, error: '' }); void flushOffline().catch(() => {}); }
    return { operationId: existing.id, state: existing.state === 'failed' || existing.state === 'conflict' ? 'pending' : existing.state };
  }
  const id = Crypto.randomUUID(), occurredAt = new Date().toISOString();
  await queue(scope).add({ id, kind: 'alert-ack', jobId: job.id, alertKey: key, occurredAt, createdAt: Date.now() });
  void flushOffline().catch(() => {});
  return { operationId: id, state: 'pending' };
});
export const readCache = async (name, scope = offlineScope()) => JSON.parse(await AsyncStorage.getItem(`${scope}:cache:policy2:${name}`) || 'null');
export const writeCache = (name, data, scope = offlineScope()) => pausedScope(scope) ? Promise.resolve() : trackWrite(scope.split(':')[2], AsyncStorage.setItem(`${scope}:cache:policy2:${name}`, JSON.stringify(data)));
export async function cachedRead(name, loader) {
  const scope = offlineScope();
  if (await isOffline()) { const cached = await readCache(name, scope); if (cached == null) throw new Error('Open this view online once to save it for offline use.'); return cached; }
  // Never use cached private records to conceal an online permission error.
  const result = await loader(scope);
  if (offlineScope() !== scope) throw new Error('Your workspace changed. Reload this view.');
  await writeCache(name, result, scope); return result;
}
export async function overlayJobs(jobs) {
  const rows = await queuedWork();
  return jobs.map((saved) => {
    let job = saved;
    // Notes and outcomes may be acknowledged in separate operations. Replay
    // each confirmed field against the incoming version so the newest outcome
    // cannot hide an earlier saved note when an old snapshot is restored.
    for (const confirmed of rows.filter(row => row.kind === 'job' && row.jobId === saved.id && row.state === 'synced' && row.serverVersion)) {
      if (!versionAtMost(saved.updatedAt, confirmed.serverVersion)) continue;
      if (Object.hasOwn(confirmed.patch || {}, 'estimateOutcome')) job = { ...job, ...confirmed.patch };
      if (Object.hasOwn(confirmed.patch || {}, 'notes')) job = canonicalNotes(job, confirmed.patch.notes);
    }
    return rows.filter((row) => row.kind === 'job' && row.jobId === job.id && !['discarded', 'synced'].includes(row.state)).reduce((current, row) => ({
    ...current, ...(['pending', 'syncing'].includes(row.state) ? row.patch : {}),
    ...(row.patch?.status === 'completed' ? { status: saved.status, serverStatus: saved.status, localCompletionPending: true } : {}),
    syncState: row.state, syncOperationId: row.id, syncError: row.error || '', syncErrorCode: row.errorCode || null, syncPatch: row.patch,
  }), job); });
}
function versionAtMost(value, maximum) {
  const normalized = offlineVersion(value), limit = offlineVersion(maximum);
  if (normalized == null || normalized === limit) return true;
  const a = typeof normalized === 'number' ? normalized : Date.parse(normalized), b = typeof limit === 'number' ? limit : Date.parse(limit);
  return Number.isFinite(a) && Number.isFinite(b) && a <= b;
}
function canonicalNotes(job, text, scope = offlineScope()) {
  // For technicians notes is a legacy work-log alias. Other roles keep their
  // dispatcher notes intact and receive the canonical workNotes field only.
  return { ...job, workNotes: text, ...(scope.split(':')[4] === 'technician' ? { notes: text } : {}) };
}
function noteStore(scope, jobId) {
  if (typeof jobId !== 'string' || !jobId || jobId.length > 200 || jobId.includes('/')) throw new Error('Reopen a valid job before saving work notes.');
  const key = `${scope}:draft:work-notes:${jobId}`;
  if (!noteDraftStores.has(key)) noteDraftStores.set(key, createWorkNoteDraftStore(AsyncStorage, key));
  return noteDraftStores.get(key);
}
const draftState = row => ({ jobId: row.jobId, text: row.patch.notes, revision: row.workNoteDraft?.revision || row.id, operationId: row.id,
  editedAt: row.workNoteDraft?.editedAt || row.createdAt, baseVersion: row.baseVersion ?? row.expectedVersion ?? null,
  serverVersion: row.serverVersion || null, state: row.state, dirty: false, error: row.error || '' });
const submittedNote = (rows, snapshot) => [...rows].reverse().find(row => row.kind === 'job' && row.jobId === snapshot.jobId && row.state !== 'discarded'
  && (row.id === snapshot.operationId || row.workNoteDraft?.revision === snapshot.revision) && Object.hasOwn(row.patch || {}, 'notes') && row.patch.notes === snapshot.text);
export async function readWorkNoteDraft(jobId) {
  const scope = offlineScope(), stored = await noteStore(scope, jobId).read(), rows = await queue(scope).read();
  if (offlineScope() !== scope) throw new Error('Your workspace changed. Reopen work notes under the current account.');
  if (stored && stored.state !== 'discarded') {
    const submitted = submittedNote(rows, stored);
    return submitted ? { ...stored, ...draftState(submitted), revision: stored.revision } : stored;
  }
  const saved = [...rows].reverse().find(row => row.kind === 'job' && row.jobId === jobId && Object.hasOwn(row.patch || {}, 'notes') && row.state !== 'discarded');
  return saved ? draftState(saved) : null;
}
export function persistWorkNoteDraft(job, text, { editedAt = Date.now() } = {}) {
  try {
    const timing = Date.now();
    const scope = offlineScope(), uid = auth.currentUser?.uid, claims = getClaims();
    if (pausedScope(scope)) throw new Error('Account deletion is in progress. Work notes remain on this screen.');
    if (!auth.currentUser?.emailVerified || typeof text !== 'string' || text.length > 10000 || !Number.isFinite(editedAt)
      || !job?.id || (claims?.companyId ? job.companyId !== claims.companyId : job.companyId || job.userId !== uid)
      || claims?.role === 'technician' && (job.assignedTo !== claims.membershipId || job.assignedToUid && job.assignedToUid !== uid)) throw new Error('Your verified job assignment and work notes of at most 10,000 characters are required.');
    const store = noteStore(scope, job.id), previous = store.peek(), revision = Crypto.randomUUID();
    const record = { jobId: job.id, userId: uid, companyId: claims?.companyId || null, membershipId: claims?.membershipId || null, role: claims?.role || 'owner',
      text, editedAt, revision, operationId: revision, baseVersion: previous?.state === 'draft' ? previous.baseVersion : offlineVersion(job.updatedAt),
      jobBase: { ...Object.fromEntries(['customerId','customerName','serviceType','serviceName','date','time','estimatedDuration','duration','address','serviceAddress','serviceProperty','location','workNotes','notes','dispatchNotes','appointmentKind','billable','estimateOutcome','inquiryId','servicePropertyId','propertyAccessInstructions','serviceInstructions'].filter(key=>job[key]!==undefined).map(key=>[key,job[key]])),
        id: job.id, companyId: job.companyId || null, userId: job.userId || uid, assignedTo: job.assignedTo || null, assignedToUid: job.assignedToUid || null, status: job.status, updatedAt: offlineVersion(job.updatedAt) },
      state: 'draft', dirty: true };
    return trackWrite(uid, store.persist(record).then(saved => { recordOfflineTiming('notes','local-save',timing); return saved; }));
  } catch (error) { return Promise.reject(error); }
}
export const saveWorkNoteDraft = (jobId, { revision } = {}) => {
  let requestedScope;try{requestedScope=offlineScope();}catch(error){return Promise.reject(error);}
  return saveWork(async () => {
  if (offlineScope() !== requestedScope) throw new Error('Your workspace changed. Reopen work notes before saving.');
  const scope = requestedScope, store = noteStore(scope, jobId), snapshot = await store.read();
  if (offlineScope() !== scope) throw new Error('Your workspace changed. Reopen work notes before saving.');
  if (!snapshot || snapshot.state === 'discarded') throw new Error('No retained work-note draft is available. Edit the note and save again.');
  if (revision && revision !== snapshot.revision) throw new Error('The work-note draft changed. Save the latest text instead of an older revision.');
  // An explicit conflict review can assign a new queue identity. Re-saving the
  // same captured revision must follow that operation, never recreate its old ID.
  const submitted = submittedNote(await queue(scope).read(), snapshot);
  if (offlineScope() !== scope) throw new Error('Your workspace changed. Reopen work notes before saving.');
  const result = await saveJobOffline(jobId, { notes: snapshot.text }, { expectedScope:scope,operationId: submitted?.id || snapshot.operationId, expectedVersion: submitted?.expectedVersion ?? snapshot.baseVersion, baseJob: snapshot.jobBase,
    workNoteDraft: { revision: snapshot.revision, editedAt: snapshot.editedAt } });
  await store.compareAndSet(snapshot.revision, current => current.state === 'synced' ? current : { ...current, state: 'pending', dirty: false });
  return { ...result, revision: snapshot.revision, editedAt: snapshot.editedAt, text: snapshot.text };
  });
};
export const discardWorkNoteDraft = (jobId, { revision } = {}) => {
  let requestedScope;try{requestedScope=offlineScope();}catch(error){return Promise.reject(error);}
  return saveWork(async () => {
  if (offlineScope() !== requestedScope) throw new Error('Your workspace changed. Reopen the current work-note draft.');
  const scope = requestedScope, store = noteStore(scope, jobId), current = await store.read();
  if (offlineScope() !== scope) throw new Error('Your workspace changed. Reopen the current work-note draft.');
  if (!current || current.state !== 'draft' || revision && revision !== current.revision) return { discarded: false, current };
  const rows = await queue(scope).read();
  if (rows.some(row => row.id === current.operationId && !['discarded'].includes(row.state))) return { discarded: false, current };
  const tombstone = { ...current, state: 'discarded', dirty: false, discardedAt: Date.now() };
  await store.archive(tombstone);
  const result = await store.compareAndSet(current.revision, value => value.state === 'draft' ? { ...value, state: 'discarded', dirty: false, discardedAt: tombstone.discardedAt } : null);
  return { discarded: result.changed, current: result.current };
  });
};
export const saveJobOffline = (jobId, patch, options = {}) => saveWork(async () => {
  const timing = Date.now();
  const scope = offlineScope();
  if(options.expectedScope&&options.expectedScope!==scope)throw new Error('Your workspace changed. Reopen the job before saving.');
  const jobs = await readCache('job-bases', scope) || {};
  let base = jobs[jobId] || options.baseJob;
  if (!base && !(await isOffline())) base = (await readWorkspace('jobs', { id: jobId })).job;
  if (!base) throw new Error('Open this job online before editing it offline.');
  if (offlineScope() !== scope) throw new Error('Your workspace changed. Reopen the job before saving.');
  if (!jobs[jobId] && options.baseJob) {
    const claims=getClaims(),uid=auth.currentUser?.uid;
    if(!auth.currentUser?.emailVerified||base.id!==jobId||(claims?.companyId?base.companyId!==claims.companyId:base.companyId||base.userId!==uid)
      ||claims?.role==='technician'&&(base.assignedTo!==claims.membershipId||base.assignedToUid&&base.assignedToUid!==uid))throw new Error('Your verified current workspace and job assignment are required to save work notes.');
    // A detail opened directly may not have populated the list's base cache.
    // Keep that already-authorized context before enqueueing; ACK merging must
    // not produce an identity-less offline job or overwrite a richer base.
    await writeCache('job-bases',{...jobs,[jobId]:base},scope);
    if(offlineScope()!==scope)throw new Error('Your workspace changed. Reopen the job before saving.');
  }
  const id = options.operationId || Crypto.randomUUID();
  await queue(scope).edit(rows => {
    const existing = rows.find(row => row.id === id);
    if (existing) {
      if (existing.kind !== 'job' || existing.jobId !== jobId || JSON.stringify(existing.patch) !== JSON.stringify(patch)) throw new Error('This saved operation belongs to a different change. Reopen the job.');
      return;
    }
    rows.push(linkRevision(rows, { id, kind: 'job', jobId, patch, expectedVersion: Object.hasOwn(options, 'expectedVersion') ? options.expectedVersion : offlineVersion(base.updatedAt),
      ...(options.workNoteDraft ? { workNoteDraft: options.workNoteDraft } : {}), createdAt: Date.now(), state: 'pending', attempts: 0, nextAttempt: 0 }));
  });
  recordOfflineTiming(patch.status === 'completed' ? 'completion' : Object.hasOwn(patch,'notes') ? 'notes' : 'job','local-save',timing); void flushOffline().catch(() => {});
  return { success: true, queued: true, operationId: id };
});
export const updateQueuedCompletion = (jobId, id, fields) => saveWork(async () => {
  const scope = offlineScope(), work = queue(scope);
  if (draining.has(scope)) await draining.get(scope);
  const saved = (await work.read()).find(row => row.id === id);
  if (!saved || saved.kind !== 'job' || saved.jobId !== jobId || saved.patch?.status !== 'completed' || ['synced', 'discarded'].includes(saved.state)) throw new Error('This saved completion is no longer pending. Refresh the work order.');
  let current = null;
  if (saved.submittedAt || saved.attempts || saved.state === 'syncing') {
    if (await isOffline()) throw new Error('Connect before changing a completion that may already have reached the server. Your saved work is retained.');
    current = (await readWorkspace('jobs', { id: jobId })).job;
    if (current.status === 'completed') throw new Error('The server already accepted this completion. Refresh the work order; it cannot be replaced.');
    if (!['scheduled', 'en-route', 'in-progress'].includes(current.status)) throw new Error('This job changed on the server. Ask management to review it before completing.');
  }
  const nextId = saved.submittedAt || saved.attempts ? Crypto.randomUUID() : id;
  await work.edit(rows => {
    const row = rows.find(entry => entry.id === id);
    if (!row || row.state === 'syncing' || ['synced', 'discarded'].includes(row.state)) throw new Error('Completion status changed. Refresh and try again.');
    const patch = { ...fields, completedAt: row.patch.completedAt || new Date().toISOString() };
    if (nextId === id) { row.patch = patch; row.state = 'pending'; row.error = ''; row.errorCode = null; row.nextAttempt = 0; return; }
    row.state = 'discarded'; row.supersededBy = nextId; row.supersededReason = 'technician-updated-unsynchronized-completion';
    const replacement = { ...row, id: nextId, patch, state: 'pending', attempts: 0, nextAttempt: 0,
      expectedVersion: offlineVersion(current.updatedAt), baseVersion: offlineVersion(current.updatedAt), createdAt: Date.now() };
    delete replacement.submittedAt; delete replacement.server; delete replacement.serverVersion;
    delete replacement.supersededBy; delete replacement.supersededReason; delete replacement.versionDependency;
    rows.push(replacement);
    for (const other of rows) if (other.versionDependency === id && other.state === 'pending' && !other.submittedAt) other.versionDependency = nextId;
  });
  void flushOffline().catch(() => {});
  return { operationId: nextId };
});
export const savePhotoOffline = (job, uri, metadata = {}) => saveWork(async () => {
  const timing = Date.now();
  const scope = offlineScope(), id = Crypto.randomUUID(), attribution = tenantFields();
  const directory = `${FileSystem.documentDirectory}rl-photos/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const localUri = `${directory}${id}.jpg`;
  await FileSystem.copyAsync({ from: uri, to: localUri });
  const copied = await FileSystem.getInfoAsync(localUri);
  if (!copied.exists || copied.isDirectory || copied.size === 0) throw new Error('Photo could not be saved on this device. Capture it again before leaving this visit.');
  if (offlineScope() !== scope) throw new Error('Your workspace changed. Reopen the job before saving this photo.');
  const base = attribution.companyId ? `companies/${attribution.companyId}` : `users/${attribution.userId}`;
  const safeMetadata = Object.fromEntries(['source', 'fileName', 'mimeType'].filter(key => typeof metadata[key] === 'string').map(key => [key, metadata[key].slice(0, 255)]));
  if (metadata.referenceCategory && ['exterior', 'entrance', 'access', 'equipment', 'treatment', 'safety', 'other'].includes(metadata.referenceCategory)) {
    safeMetadata.referenceCategory = metadata.referenceCategory;
    safeMetadata.referenceCaption = String(metadata.referenceCaption || '').slice(0, 500);
  }
  for (const key of ['width', 'height']) if (Number.isFinite(metadata[key]) && metadata[key] > 0) safeMetadata[key] = metadata[key];
  // A relative reference survives iOS application-container relocation. The
  // operation ID is also the filename, so resolution never searches other jobs.
  await queue(scope).add({ id, kind: 'photo', jobId: job.id, customerId: job.customerId || null, propertyId: job.servicePropertyId || job.serviceProperty?.propertyId || null, localUri: `rl-photos/${id}.jpg`, metadata: safeMetadata, attribution, storagePath: `${base}/jobs/${job.id}/${id}.jpg`, createdAt: Date.now() });
  recordOfflineTiming('photo','local-save',timing); void flushOffline().catch(() => {}); return id;
});
export function queuedPhotoUri(row) {
  if (row?.kind !== 'photo' || !/^[A-Za-z0-9-]{16,100}$/.test(row.id || '')) return null;
  const file = `rl-photos/${row.id}.jpg`;
  // Accept only the exact historical path for this queue identity. Never read
  // an arbitrary path from persisted data or another application directory.
  if (row.localUri !== file && !(typeof row.localUri === 'string' && row.localUri.endsWith(`/${file}`)
    && row.localUri.startsWith('file://') && row.localUri.includes('/Documents/rl-photos/'))) return null;
  return `${FileSystem.documentDirectory}${file}`;
}
export function queuedPhotoError(row) {
  if (row?.kind !== 'photo') return row?.error || '';
  if (row.errorCode === 'photo-missing' || /File is not readable|readAsStringAsync|ENOENT/i.test(row.error || ''))
    return 'Saved photo could not be located. Review or replace the photograph before completing this visit.';
  if (row.errorCode === 'photo-unreadable') return 'Saved photo cannot be read. Review or replace the photograph before completing this visit.';
  return row.error || '';
}
async function readablePhotoUri(row) {
  const current = queuedPhotoUri(row);
  if (!current) throw Object.assign(new Error('Saved photo reference is invalid. Review this job before retrying.'), { code: 'photo-invalid-reference' });
  const candidates = [current];
  if (row.localUri !== current && typeof row.localUri === 'string' && row.localUri.startsWith('file://')) candidates.push(row.localUri);
  for (const candidate of candidates) {
    const info = await FileSystem.getInfoAsync(candidate).catch(() => null);
    if (info?.exists && !info.isDirectory) return candidate;
  }
  throw Object.assign(new Error('Saved photo could not be located. Review or replace the photograph before completing this visit.'), { code: 'photo-missing' });
}
async function sendPhoto(row, scope) {
  if (offlineScope() !== scope) throw new Error('Workspace changed.');
  let uploadedFileUri = null;
  if (!row.uploadedAt) {
    const localUri = await readablePhotoUri(row);
    let base64;
    try { base64 = await FileSystem.readAsStringAsync(localUri, { encoding: FileSystem.EncodingType.Base64 }); }
    catch (failure) {
      console.warn('Saved photo read failed', { operationId: row.id, cause: failure.message });
      throw Object.assign(new Error('Saved photo cannot be read. Review or replace the photograph before completing this visit.'), { code: 'photo-unreadable', cause: failure });
    }
    await callWorkspace('rlJobPhoto', { action: 'upload', operationId: row.id, jobId: row.jobId, base64 });
    uploadedFileUri = localUri;
    await queue(scope).patch(row.id, { uploadedAt: Date.now() });
  }
  if (row.metadata?.referenceCategory) {
    if (!row.customerId || !row.propertyId) throw new Error('The photo was uploaded, but this job has no saved property for a reference proposal. The photo remains available to retry.');
    await callWorkspace('rlPropertyProfile', { action: 'propose', customerId: row.customerId, propertyId: row.propertyId, jobId: row.jobId, photoId: `${row.attribution.userId}_${row.id}`, operationId: row.id, category: row.metadata.referenceCategory, caption: row.metadata.referenceCaption || '' });
  }
  return { status: 'synced', uploadedFileUri };
}
// A finalized report is validated by the server against its selected photos.
// An unrelated failed capture must remain reviewable without indefinitely
// blocking the separately saved job completion. Recheck live server state; a
// cached report or a locally claimed upload is never sufficient.
async function completionPhotoReady(scope, work, completionRow, outstanding) {
  const jobId = completionRow.jobId;
  const remote = await readWorkspace('photos', { jobId });
  if (offlineScope() !== scope) return { ready: false, reason: 'Your workspace changed. Reopen the work order before retrying completion.' };
  const accepted = new Set((remote.photos || []).map(photo => photo.id));
  for (const photo of outstanding) {
    if (!photo.metadata?.referenceCategory && accepted.has(`${photo.attribution?.userId}_${photo.id}`)) {
      await work.patch(photo.id, { state: 'synced', uploadedAt: photo.uploadedAt || Date.now(), error: '', errorCode: null, reconciledAt: Date.now() });
    }
  }
  const remaining = (await work.read()).filter(photo => photo.kind === 'photo' && photo.jobId === jobId && !['synced', 'discarded'].includes(photo.state));
  if (!remaining.length) return { ready: true, acceptedPhotoCount: accepted.size, remainingPhotoCount: 0 };
  const report = await callWorkspace('rlServiceForms', { action: 'read', jobId });
  if (offlineScope() !== scope) return { ready: false, reason: 'Your workspace changed. Reopen the work order before retrying completion.' };
  if (report?.form?.status !== 'completed' || !report.reports?.some(item => item.status === 'completed' && item.responseVersion === report.form.responseVersion))
    return { ready: false, reason: 'A photograph is still waiting to upload, and the service report is not finalized on the server. Recover the photo or finalize the report before retrying completion.',
      acceptedPhotoCount: accepted.size, remainingPhotoCount: remaining.length, reportStatus: report?.form?.status || 'missing', reportVersion: report?.form?.responseVersion || null };
  const selected = new Set((report.form.template?.fields || []).filter(field => field.type === 'photos').flatMap(field => report.form.answers?.[field.id] || []));
  if (remaining.some(photo => selected.has(`${photo.attribution?.userId}_${photo.id}`)))
    return { ready: false, reason: 'A photograph selected for the finalized report is still waiting to upload. Recover that photograph before retrying completion.',
      acceptedPhotoCount: accepted.size, remainingPhotoCount: remaining.length, reportStatus: report.form.status, reportVersion: report.form.responseVersion, pendingPhotoSelected: true };
  return { ready: true, acceptedPhotoCount: accepted.size, remainingPhotoCount: remaining.length,
    reportStatus: report.form.status, reportVersion: report.form.responseVersion, pendingPhotoSelected: false };
}
export const saveApplicationOffline = (jobId, record) => saveWork(async () => {
  const timing = Date.now();
  const scope = offlineScope(), id = Crypto.randomUUID();
  await queue(scope).add({ id, kind: 'application', jobId, record, createdAt: Date.now() });
  recordOfflineTiming('application','local-save',timing); void flushOffline().catch(() => {}); return { success: true, queued: true };
});
export const saveVisitOffline = (job, input) => saveWork(async () => {
  const timing = Date.now();
  const scope = offlineScope(), claims = getClaims(), attribution = tenantFields(), uid = auth.currentUser?.uid;
  if (!auth.currentUser?.emailVerified || !claims?.companyId || !job?.id || job.companyId !== claims.companyId || ['completed','cancelled','canceled'].includes(job.status)
    || claims.role === 'technician' && (job.assignedTo !== claims.membershipId || job.assignedToUid && job.assignedToUid !== uid)) throw new Error('Your verified current company and job assignment are required to save visit evidence.');
  const id = input.operationId;
  const note = String(input.note || '').trim(), at = Date.parse(input.occurredAt);
  if (typeof id !== 'string' || !/^[A-Za-z0-9-]{16,100}$/.test(id) || !['arrived','departed','access-blocked'].includes(input.type) || note.length > 1000 || input.type === 'access-blocked' && !note
    || !Number.isFinite(at) || at > Date.now() + 120000) throw new Error('A valid visit type, original time, operation ID and access-blocked reason are required.');
  const record = { type: input.type, note, occurredAt: new Date(at).toISOString() };
  if (['latitude','longitude','accuracy','capturedAt'].some(key => input[key] != null)) {
    if (![input.latitude,input.longitude,input.accuracy].every(Number.isFinite) || Math.abs(input.latitude)>90 || Math.abs(input.longitude)>180 || input.accuracy<0 || input.accuracy>5000 || !Number.isFinite(Date.parse(input.capturedAt)) || Math.abs(Date.parse(input.capturedAt)-at)>300000) throw new Error('The optional GPS sample is invalid or was not captured near this visit. Record without GPS or retry with a valid sample.');
    Object.assign(record, { latitude: input.latitude, longitude: input.longitude, accuracy: input.accuracy, capturedAt: input.capturedAt });
  }
  const bases = await readCache('job-bases', scope) || {}, base = bases[job.id] || job;
  if (offlineScope() !== scope) throw new Error('Your workspace changed. Reopen this job before saving visit evidence.');
  await queue(scope).edit(rows => {
    const existing = rows.find(row => row.id === id);
    if (existing) { if (existing.kind !== 'visit' || existing.jobId !== job.id || JSON.stringify(existing.record) !== JSON.stringify(record)) throw new Error('This visit operation belongs to different evidence. Retry the original saved event.'); return; }
    rows.push(linkRevision(rows, { id, kind: 'visit', jobId: job.id, record, attribution: { ...attribution, userId: uid, memberId: claims.membershipId || uid, role: claims.role }, expectedAssignee: job.assignedTo || null, expectedJobState: compatibleJobState(job),
      expectedVersion: offlineVersion(base.updatedAt), createdAt: Date.now(), state: 'pending', attempts: 0, nextAttempt: 0 }));
  });
  recordOfflineTiming(input.type === 'arrived' ? 'arrival' : input.type === 'departed' ? 'departure' : 'visit','local-save',timing); void flushOffline().catch(() => {});
  return { success: true, queued: true, operationId: id };
});
export const saveServiceFormOffline = (job, record) => saveWork(async () => {
  const timing = Date.now();
  const scope = offlineScope(), claims = getClaims();
  if (!auth.currentUser?.emailVerified || !job?.id || ['completed','cancelled','canceled'].includes(job.status) || (claims?.companyId ? job.companyId !== claims.companyId : job.companyId || job.userId !== auth.currentUser.uid)
    || claims?.role === 'technician' && job.assignedTo !== claims.membershipId) throw new Error('Your verified current workspace and job assignment are required to save this service form.');
  const cached = await readCache(`service-form:${job.id}`, scope);
  if (!cached?.enabled || !cached.form || cached.form.assignmentVersion !== record.assignmentVersion) throw new Error('Open this service template online before saving it offline.');
  const id = Crypto.randomUUID(), payload = { templateId: record.templateId, templateVersion: record.templateVersion, assignmentVersion: record.assignmentVersion, expectedVersion: record.expectedVersion, status: record.status, answers: record.answers };
  await queue(scope).edit(rows => {
    if (rows.some(row => row.kind === 'service-form' && row.jobId === job.id && !['synced','discarded'].includes(row.state))) throw new Error('A service report is already saved for this job. Synchronize or review it before adding another revision.');
    rows.push({ id, kind: 'service-form', jobId: job.id, record: payload, template: cached.form.template, createdAt: Date.now(), state: 'pending', attempts: 0, nextAttempt: 0 });
  });
  recordOfflineTiming('checklist','local-save',timing); void flushOffline().catch(() => {}); return { success: true, queued: true, operationId: id };
});
export async function purgeLegacyReadCaches() {
  const keys = await AsyncStorage.getAllKeys();
  const legacy = keys.filter(key => (key.startsWith('rl-offline-v1:') && key.includes(':cache:') && !key.includes(':cache:policy2:')) || /^rl-session-v[12]:/.test(key));
  if (legacy.length) await AsyncStorage.multiRemove(legacy);
  // Pending queues and their local photos are deliberately retained for authorized replay.
}
export async function purgeOtherRoleCaches(uid, currentScope) {
  const prefix = `rl-offline-v1:${auth.app.options.projectId}:${uid}:`;
  const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(prefix) && key.includes(':cache:') && (!currentScope || !key.startsWith(`${currentScope}:cache:`)));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}
export function flushOffline() {
  const scope = offlineScope(), work = queue(scope);
  recordSyncDecision(scope, null, 'worker-invoked', { appState: AppState.currentState });
  if (pausedScope(scope)) { recordSyncDecision(scope, null, 'worker-stopped-account-paused'); return Promise.resolve(); }
  if (draining.has(scope)) { recordSyncDecision(scope, null, 'worker-joined-existing-run'); return draining.get(scope); }
  const task = (async () => {
    let startNetwork;
    try { startNetwork = await networkDecision(); }
    catch (error) { recordSyncDecision(scope, null, 'worker-connectivity-error', { errorCode: error.code || 'unknown' }); throw error; }
    recordSyncDecision(scope, null, 'worker-connectivity', startNetwork);
    if (startNetwork.offline) { recordSyncDecision(scope, null, 'worker-stopped-offline'); return; }
    let workerPhase = 'read-job-bases';
    try {
    const bases = await readCache('job-bases', scope) || {};
    workerPhase = 'prepare-queue';
    await work.edit((rows) => {
      restoreLegacyDependencies(rows);
      rows.forEach((row) => { if (row.state === 'syncing') row.state = 'pending'; });
      // Queues from the immediately preceding release did not copy the stable
      // business snapshot onto visit rows. Recover it from the job cache that
      // was already required before offline work; never fetch or invent it.
      for (const row of rows) if (row.kind === 'visit' && !row.expectedJobState && bases[row.jobId]) row.expectedJobState = compatibleJobState(bases[row.jobId]);
      // Upgrade retained evidence in place. Missing-departure completions receive
      // a superseding operation while the original failure remains in the audit
      // trail. Structured visit revision conflicts get one automatic server
      // recheck under the compatible-revision protocol; genuine conflicts are
      // left for review and are never retried in a loop.
      prepareAutomaticRecovery(rows, () => Crypto.randomUUID());
    });
    // A photo upload can be much slower than a Firestore/callable operation.
    // Photos do not advance the job revision chain, so drain other runnable
    // evidence first while retaining FIFO order within each class.
    workerPhase = 'read-queue';
    const queued = await work.read();
    const completion = row => row.kind === 'job' && row.patch?.status === 'completed';
    const scheduled = [...queued.filter(row => row.kind === 'alert-ack'),
      ...queued.filter(row => row.kind !== 'photo' && row.kind !== 'alert-ack' && !completion(row)),
      ...queued.filter(row => row.kind === 'photo'), ...queued.filter(completion)];
    for (const saved of scheduled) {
      workerPhase = 'evaluate-queue-row';
      const row = (await work.read()).find((entry) => entry.id === saved.id);
      if (!row) continue;
      const isCompletion = row.kind === 'job' && row.patch?.status === 'completed';
      const currentNetwork = await networkDecision();
      const scopeChanged = offlineScope() !== scope;
      if (pausedScope(scope) || AppState.currentState !== 'active' || scopeChanged || currentNetwork.offline) {
        recordSyncDecision(scope, isCompletion ? row.jobId : null, 'worker-stopped-before-row', { operationId: isCompletion ? row.id : null,
          accountPaused: pausedScope(scope), appState: AppState.currentState, scopeChanged, ...currentNetwork });
        break;
      }
      if (row.state !== 'pending' || row.nextAttempt > Date.now()) {
        if (isCompletion) recordSyncDecision(scope, row.jobId, 'completion-skipped-state-or-retry', { operationId: row.id, state: row.state,
          nextAttempt: row.nextAttempt || 0, retryEligible: row.state === 'pending' && (row.nextAttempt || 0) <= Date.now() });
        continue;
      }
      const ordered = await work.read();
      // A saved critical acknowledgment must be accepted before dependent work.
      // Keep later evidence pending if it fails; the original queue entries remain intact.
      if (blockedByAlertAcknowledgment(row, ordered)) {
        if (isCompletion) recordSyncDecision(scope, row.jobId, 'completion-waiting-critical-acknowledgment', { operationId: row.id });
        continue;
      }
      // Reconcile server-accepted photos and the finalized report before
      // deciding whether an outstanding local photo is a real dependency.
      if (row.kind === 'job' && row.patch?.status === 'completed') {
        const outstanding = ordered.filter(other => other.kind === 'photo' && other.jobId === row.jobId && !['synced', 'discarded'].includes(other.state));
        if (outstanding.length) {
          let result = null;
          try { result = await completionPhotoReady(scope, work, row, outstanding); }
          catch (error) {
            recordSyncDecision(scope, row.jobId, 'completion-photo-reconciliation-error', { operationId: row.id, errorCode: error.code || 'unknown' });
            await work.patch(row.id, { error: `Could not verify photo and finalized-report status: ${error.message || 'Reconnect and retry.'}`, errorCode: 'photo-reconciliation-unavailable' });
          }
          if (result) recordSyncDecision(scope, row.jobId, result.ready ? 'completion-photo-reconciled' : 'completion-photo-blocked', {
            operationId: row.id, ready: result.ready, acceptedPhotoCount: result.acceptedPhotoCount ?? null,
            remainingPhotoCount: result.remainingPhotoCount ?? null, reportStatus: result.reportStatus || null,
            reportVersion: result.reportVersion ?? null, pendingPhotoSelected: result.pendingPhotoSelected ?? null });
          if (!result?.ready) {
            if (result?.reason) await work.patch(row.id, { error: result.reason, errorCode: 'photo-awaiting-recovery' });
            continue;
          }
          if (row.errorCode === 'photo-awaiting-recovery' || row.errorCode === 'photo-reconciliation-unavailable') await work.patch(row.id, { error: '', errorCode: null });
        }
      }
      const earlier = ordered.slice(0, ordered.findIndex((entry) => entry.id === row.id)).find((other) => other.jobId === row.jobId && (revisionOperation(other) || row.patch?.status === 'completed' && other.kind === 'service-form') && !['synced', 'discarded'].includes(other.state));
      if (revisionOperation(row) && earlier) {
        if (isCompletion) recordSyncDecision(scope, row.jobId, 'completion-waiting-earlier-operation', { operationId: row.id,
          blockingOperationId: earlier.id, blockingKind: earlier.kind, blockingState: earlier.state, blockingErrorCode: earlier.errorCode || null });
        continue;
      }
      if (row.versionDependency && !ordered.some(other => other.id === row.versionDependency && other.state === 'synced')) {
        if (isCompletion) recordSyncDecision(scope, row.jobId, 'completion-version-dependency-missing', { operationId: row.id, versionDependency: row.versionDependency });
        await work.patch(row.id, { state:'conflict', error:'An earlier saved operation was changed or discarded. This evidence is retained for management review.', errorCode:'revision-chain-changed' }); continue;
      }
      await work.patch(row.id, { state: 'syncing', submittedAt: row.submittedAt || Date.now(), ...(isCompletion ? { lastAttemptAt: Date.now() } : {}) });
      if (isCompletion) recordSyncDecision(scope, row.jobId, 'completion-request-started', { operationId: row.id, endpoint: 'rlApplyJobOperation' });
      const syncTiming = Date.now();
      try {
        const result = row.kind === 'alert-ack' ? await callWorkspace('rlOperationalAlerts', { action: 'acknowledge', jobId: row.jobId, alertKey: row.alertKey, operationId: row.id, occurredAt: row.occurredAt })
          : row.kind === 'job' ? await callWorkspace('rlApplyJobOperation', { operationId: row.id, jobId: row.jobId, patch: row.patch, expectedVersion: row.expectedVersion }) : row.kind === 'application' ? await callWorkspace('rlRecordApplication', { jobId: row.jobId, operationId: row.id, record: row.record }).then(() => ({ status: 'synced' }))
          : row.kind === 'service-form' ? await callWorkspace('rlServiceForms', { action: 'save', jobId: row.jobId, operationId: row.id, ...row.record })
          : row.kind === 'visit' ? await callWorkspace('rlJobVisit', { action:'record', jobId:row.jobId, operationId:row.id, evidenceVersion:1, expectedVersion:row.expectedVersion, expectedAssignee:row.expectedAssignee, expectedJobState:row.expectedJobState || null, allowCompatibleRevision:true, ...row.record })
          : row.kind === 'photo' ? await sendPhoto(row, scope) : (() => { throw new Error('Unsupported saved-work type. Retain this change for review.'); })();
        if(row.kind==='visit'&&(!['synced','conflict'].includes(result?.status)||result.status==='synced'&&(!result.event?.id||result.event.type!==row.record.type||!['manual','manual-gps'].includes(result.event.source)||!Number.isFinite(Date.parse(result.event.recordedAt))))) throw Object.assign(new Error('The server did not confirm a saved manual visit report. The durable event remains available to retry with the same identity.'),{code:'functions/internal'});
        await work.edit((rows) => {
          const current = rows.find((entry) => entry.id === row.id);
          Object.assign(current, { state: result.status, server: result.server || null, serverVersion: result.version || null, event:result.event || null,
            ...(isCompletion ? { lastResultAt: Date.now(), lastResultCode: result.status || 'unknown' } : {}),
            error: result.status === 'conflict' ? result.message || 'This job changed online. Evidence is retained; management attention is required.' : '' });
          if (result.status === 'synced') advanceRevision(rows, row, result.version);
        });
        if (isCompletion) recordSyncDecision(scope, row.jobId, 'completion-server-result', { operationId: row.id,
          resultStatus: result.status || 'unknown', serverVersionPresent: !!result.version });
        if (result.status === 'synced' && row.kind === 'job') {
          const patch = { ...row.patch }; if (Object.hasOwn(patch,'notes')) delete patch.notes;
          const bases = await readCache('job-bases', scope) || {}, base = bases[row.jobId];
          if (versionAtMost(base?.updatedAt,result.version)) { bases[row.jobId] = { ...base, ...patch, updatedAt: result.version }; if (Object.hasOwn(row.patch,'notes')) bases[row.jobId]=canonicalNotes(bases[row.jobId],row.patch.notes,scope); await writeCache('job-bases', bases, scope); }
          if (Object.hasOwn(row.patch,'notes') || Object.hasOwn(row.patch,'estimateOutcome')) {
            const detail=await readCache(`job-detail:${row.jobId}`,scope);
            if(detail?.job&&versionAtMost(detail.job.updatedAt,result.version)) {
              let merged={...detail.job,...patch,updatedAt:result.version};
              if(Object.hasOwn(row.patch,'notes'))merged=canonicalNotes(merged,row.patch.notes,scope);
              await writeCache(`job-detail:${row.jobId}`,{...detail,job:merged},scope);
            }
            if(row.workNoteDraft?.revision)await noteStore(scope,row.jobId).compareAndSet(row.workNoteDraft.revision,current=>({ ...current,state:'synced',dirty:false,serverVersion:result.version }));
          }
        }
        if (result.status === 'synced' && row.kind === 'visit') { const bases=await readCache('job-bases',scope)||{}; if(bases[row.jobId]) { bases[row.jobId]={...bases[row.jobId],updatedAt:result.version}; await writeCache('job-bases',bases,scope); } }
        if (result.status === 'synced' && row.kind === 'photo') {
          const localUri = result.uploadedFileUri || queuedPhotoUri(row);
          if (localUri) await FileSystem.deleteAsync(localUri, { idempotent: true });
        }
        if (result.status === 'synced' && row.kind === 'service-form') {
          const cached = await readCache(`service-form:${row.jobId}`, scope);
          if (cached?.form?.assignmentVersion === row.record.assignmentVersion) await writeCache(`service-form:${row.jobId}`, { ...cached, form: { ...cached.form, answers: row.record.answers, status: row.record.status, responseVersion: result.version } }, scope);
        }
        recordOfflineTiming(timingKind(row), 'sync', syncTiming, result.status === 'conflict' ? 'conflict' : 'ok');
      } catch (error) {
        if (isCompletion) recordSyncDecision(scope, row.jobId, 'completion-request-error', { operationId: row.id, errorCode: error.code || 'unknown' });
        recordOfflineTiming(timingKind(row), 'sync', syncTiming, 'failed');
        const shiftRequired = error.details?.reason === 'shift-required';
        const attempts = row.attempts + 1, retryable = ['functions/unavailable', 'functions/deadline-exceeded', 'functions/internal', 'functions/resource-exhausted', 'storage/retry-limit-exceeded', 'unavailable'].includes(error.code) || await isOffline();
        const conflict = row.kind === 'visit' && ['permission-denied','unauthenticated','aborted','failed-precondition'].includes(String(error.code || '').split('/').pop());
        const missingEvidence = row.kind === 'photo' && ['photo-missing', 'photo-unreadable', 'photo-invalid-reference'].includes(error.code);
        await work.patch(row.id, { state: shiftRequired ? 'pending' : missingEvidence ? 'failed' : conflict ? 'conflict' : retryable && attempts < 5 ? 'pending' : 'failed', attempts: shiftRequired ? row.attempts : attempts, nextAttempt: shiftRequired ? Date.now() + 12 * 3600000 : Date.now() + retryDelay(attempts), error: shiftRequired ? 'Saved on this device. Start your shift to synchronize this work.' : error.message || 'Photo could not be uploaded. Retry when connected.', errorCode: shiftRequired ? 'shift-required' : error.code || null,
          ...(isCompletion ? { lastResultAt: Date.now(), lastResultCode: shiftRequired ? 'shift-required' : error.code || 'unknown' } : {}) });
      }
    }
    } catch (error) {
      recordSyncDecision(scope, null, 'worker-error', { phase: workerPhase, errorCode: error.code || 'unknown' });
      throw error;
    } finally { notify(); recordSyncDecision(scope, null, 'worker-finished'); }
  })().finally(() => { draining.delete(scope); });
  draining.set(scope, task);
  return task;
}
export async function resumeShiftPausedWork() {
  const scope = offlineScope(), work = queue(scope);
  await work.edit(rows => rows.forEach(row => { if (row.state === 'pending' && row.errorCode === 'shift-required') { row.nextAttempt = 0; row.error = ''; row.errorCode = null; } }));
  return flushOffline();
}
export const resolveOffline = async (id, action) => {
  if (action === 'discard') {
    const photo = (await queuedWork()).find(row => row.id === id && row.kind === 'photo');
    if (photo) return retireFailedPhoto(photo.jobId, id);
  }
  return saveWork(async () => {
    const work = queue();
    let operationId = id;
    await work.edit((rows) => {
      const row = rows.find((entry) => entry.id === id); if (!row) return;
      if (row.kind === 'job' && row.state === 'conflict' && rows.some(next => next.versionDependency === row.id && next.state === 'pending'))
        throw new Error('This saved change blocks a completion. Open that job’s Review and completion stage to review both changes together.');
      if (row.kind === 'visit' && action === 'discard') throw new Error('Saved visit evidence is retained for management reconciliation. It cannot be discarded from the device queue.');
      if (action === 'discard') { row.state = 'discarded'; return; }
      const repaired = repairCompletionAfterDeparture(rows, id, Crypto.randomUUID());
      if (repaired) { operationId = repaired.operationId; return; }
      if (row.state === 'conflict' && row.kind !== 'visit') {
        if (row.kind === 'service-form' && row.server?.assignmentVersion !== row.record.assignmentVersion) throw new Error('The assigned service template changed. Review the saved answers and current template before discarding this old change.');
        row.id = Crypto.randomUUID(); row.expectedVersion = row.serverVersion;
        if (row.kind === 'service-form') row.record.expectedVersion = row.serverVersion;
        operationId = row.id;
      }
      row.state = 'pending'; row.attempts = 0; row.nextAttempt = 0; row.error = ''; row.errorCode = null;
    });
    void flushOffline().catch(() => {});
    return { operationId };
  });
};

// Deletion must settle a send already in flight before invalidating the account.
// New saves and cache writes stay blocked until deletion fails or the app exits.
export async function pauseOfflineForAccount(uid) {
  pausedAccounts.add(uid);
  await Promise.allSettled([
    ...[...draining].filter(([scope]) => scope.startsWith(accountPrefix(uid))).map(([, task]) => task),
    ...(writing.get(uid) || []),
  ]);
  return () => { pausedAccounts.delete(uid); notify(); };
}
async function accountQueues(uid) {
  const prefix = accountPrefix(uid);
  const keys = new Set((await AsyncStorage.getAllKeys()).filter(key => key.startsWith(prefix) && key.endsWith(':queue')));
  for (const scope of queues.keys()) if (scope.startsWith(prefix)) keys.add(`${scope}:queue`);
  return Promise.all([...keys].map(async key => ({ key, rows: await queue(key.slice(0, -6)).read() })));
}
export async function accountOfflineSummary(uid) {
  const rows = (await accountQueues(uid)).flatMap(value => value.rows).filter(row => !['synced', 'discarded'].includes(row.state));
  const prefix=accountPrefix(uid),keys=(await AsyncStorage.getAllKeys()).filter(key=>key.startsWith(prefix)&&key.includes(':draft:work-notes:')&&!key.includes(':discarded:'));
  const drafts=(await Promise.all(keys.map(async key=>JSON.parse(await AsyncStorage.getItem(key)||'null')))).filter(value=>value?.state==='draft'&&value.dirty&&!rows.some(row=>row.id===value.operationId||row.workNoteDraft?.revision===value.revision));
  return { pendingOperations: rows.filter(row => row.kind !== 'photo').length + drafts.length, pendingPhotos: rows.filter(row => row.kind === 'photo').length };
}
export const propertyCacheAccountSegment = uid => encodeURIComponent(String(uid || 'signed-out')).replace(/\./g, '%2E');
export async function purgeOfflineForAccount(uid) {
  const prefix = accountPrefix(uid), records = await accountQueues(uid);
  const directory = `${FileSystem.documentDirectory}rl-photos/`;
  // Never delete arbitrary picker/library paths or another account's photos.
  const photos = new Set(records.flatMap(record => record.rows).filter(row => row.kind === 'photo').map(queuedPhotoUri).filter(uri => uri?.startsWith(directory)));
  await Promise.all([...photos].map(uri => FileSystem.deleteAsync(uri, { idempotent: true })));
  // Reference images are private account-scoped caches, separate from queued job evidence.
  if (uid) await FileSystem.deleteAsync(`${FileSystem.documentDirectory}rl-property-refs/${propertyCacheAccountSegment(uid)}/`, { idempotent: true });
  const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(prefix) || [`rl-session-v1:${uid}`, `rl-session-v2:${uid}`, `rl-session-v3:${uid}`].includes(key));
  if (keys.length) await AsyncStorage.multiRemove(keys);
  for (const scope of queues.keys()) if (scope.startsWith(prefix)) queues.delete(scope);
  for (const key of noteDraftStores.keys()) if (key.startsWith(prefix)) noteDraftStores.delete(key);
  notify();
}
