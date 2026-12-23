import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../theme/ThemeProvider';
import { GlassButton } from './Glass';
import { InlineNotice, SectionHeader } from './MobileUI';
import { completionSyncDiagnostics, subscribeOffline } from '../services/offline';

const present = value => value === null ? 'null' : value === undefined ? 'undefined' : String(value);
const time = value => value ? new Date(value).toLocaleString() : 'Never';
const detail = event => Object.entries(event).filter(([key]) => !['at', 'jobId', 'decision'].includes(key))
  .map(([key, value]) => `${key}: ${present(value)}`).join(' · ');

export default function CompletionSyncDiagnostics({ jobId }) {
  const { palette } = useTheme();
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const refresh = useCallback(async () => {
    setBusy(true); setError('');
    try { const current = await completionSyncDiagnostics(jobId); setSnapshot(current); return current; }
    catch (failure) { setError(failure.message || 'Diagnostics could not be read on this device.'); return null; }
    finally { setBusy(false); }
  }, [jobId]);
  useEffect(() => {
    let active = true;
    void completionSyncDiagnostics(jobId).then(result => { if (active) setSnapshot(result); }).catch(failure => { if (active) setError(failure.message || 'Diagnostics could not be read.'); });
    const unsubscribe = subscribeOffline(() => { if (active) void completionSyncDiagnostics(jobId).then(setSnapshot).catch(() => {}); });
    return () => { active = false; unsubscribe(); };
  }, [jobId]);
  const copy = async () => {
    const current = await refresh();
    if (!current) return;
    try { await Clipboard.setStringAsync(JSON.stringify(current, null, 2)); setCopied(true); }
    catch (failure) { setError(failure.message || 'Could not copy diagnostics.'); }
  };
  const line = (label, value) => <Text key={label} style={{ color: palette.text, fontSize: 13, lineHeight: 19 }}>
    <Text style={{ fontWeight: '700' }}>{label}: </Text>{present(value)}
  </Text>;
  return <View testID="completion-sync-diagnostics" style={{ gap: 8 }}>
    <SectionHeader title="Synchronization diagnostics" subtitle="Live device state and the last synchronization decisions. No work details or credentials are included." />
    {!!error && <InlineNotice tone="error" message={error} />}
    {!snapshot && !error && line('Status', 'Reading saved work…')}
    {!!snapshot && <>
      {line('Captured', time(snapshot.capturedAt))}
      {line('Job ID', snapshot.jobId)}
      {line('Workspace', `${present(snapshot.workspace?.companyId)} · ${present(snapshot.workspace?.role)} · membership ${present(snapshot.workspace?.membershipId)} · verified ${present(snapshot.workspace?.emailVerified)}`)}
      {line('Connectivity', `connected ${present(snapshot.network?.isConnected)} · internet reachable ${present(snapshot.network?.isInternetReachable)} · treated as offline ${present(snapshot.network?.offline)}`)}
      {line('Worker', `${snapshot.worker?.running ? 'Running' : 'Idle'} · app ${present(snapshot.appState)} · account paused ${present(snapshot.worker?.accountPaused)}`)}
      {line('Completion', snapshot.completion ? `${snapshot.completion.id} · ${snapshot.completion.state} · ${snapshot.completion.attempts} attempts` : 'No saved completion in this workspace')}
      {!!snapshot.completion && <>
        {line('First server submission', time(snapshot.completion.submittedAt))}
        {line('Last synchronization attempt', time(snapshot.completion.lastAttemptAt))}
        {line('Last synchronization result', snapshot.completion.lastResultCode ? `${snapshot.completion.lastResultCode} · ${time(snapshot.completion.lastResultAt)}` : 'No server result recorded')}
        {line('Next retry', snapshot.completion.nextAttempt ? time(snapshot.completion.nextAttempt) : 'Now')}
        {line('Eligible by state and retry time', snapshot.completion.retryEligible)}
        {line('Completion error code', snapshot.completion.errorCode || 'None')}
        {line('Critical acknowledgment blocks', snapshot.blockers?.criticalAcknowledgment)}
        {line('Earlier operation', snapshot.blockers?.earlierOperation ? `${snapshot.blockers.earlierOperation.kind} ${snapshot.blockers.earlierOperation.id} · ${snapshot.blockers.earlierOperation.state} · ${snapshot.blockers.earlierOperation.errorCode || 'no error code'}` : 'None')}
        {!!snapshot.blockers?.earlierOperation?.patchFields && <>
          {line('Earlier change fields', snapshot.blockers.earlierOperation.patchFields.join(', ') || 'None')}
          {line('Earlier intended status', snapshot.blockers.earlierOperation.intendedStatus || 'Unchanged')}
          {line('Earlier submitted', time(snapshot.blockers.earlierOperation.submittedAt))}
          {line('Earlier revisions', `expected ${present(snapshot.blockers.earlierOperation.expectedVersion)} · server ${present(snapshot.blockers.earlierOperation.serverVersion)}`)}
          {line('Fields already matching server', JSON.stringify(snapshot.blockers.earlierOperation.serverMatches))}
        </>}
        {line('Version dependency', snapshot.completion.versionDependency ? `${snapshot.completion.versionDependency} · ${snapshot.blockers?.versionDependencyState}` : 'None')}
      </>}
      {line('Saved photo operations', snapshot.photos?.length || 0)}
      {(snapshot.photos || []).map(photo => line(`Photo ${photo.id}`, `${photo.state} · ${photo.errorCode || 'no error code'} · local file ${present(photo.localFilePresent)} · uploaded ${time(photo.uploadedAt)}`))}
      <Text style={{ color: palette.text, fontSize: 13, fontWeight: '700', marginTop: 4 }}>Recent synchronization decisions</Text>
      {snapshot.decisions?.length ? snapshot.decisions.map((event, index) => line(`${index + 1}. ${time(event.at)} · ${event.decision}`, detail(event) || 'No additional details'))
        : line('Decisions', 'No worker decision has been recorded since this app launch. Resume the saved completion, then refresh diagnostics.')}
    </>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <GlassButton secondary title="Refresh diagnostics" accessibilityLabel="Refresh synchronization diagnostics" disabled={busy} onPress={() => void refresh()} />
      <GlassButton secondary title="Copy diagnostics" accessibilityLabel="Copy synchronization diagnostics" disabled={busy || !snapshot} onPress={() => void copy()} />
    </View>
    {copied && <InlineNotice tone="success" message="Diagnostics copied. Share only with Route Logistics support." />}
  </View>;
}
