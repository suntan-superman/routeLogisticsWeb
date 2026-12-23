import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { GlassButton } from './Glass';
import { InlineNotice, SectionHeader } from './MobileUI';
import { reviewBlockingJobConflict, resolveBlockingJobConflict } from '../services/offline';

const value = input => input === null || input === undefined || input === '' ? 'Not recorded' : String(input);

export default function JobConflictRecovery({ jobId, completionId, disabled = false, disabledReason = '', onRefreshAuthorization, onResolved }) {
  const { palette } = useTheme();
  const [review, setReview] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState(null), [notice, setNotice] = useState('');
  const locked = useRef(false);
  const refresh = async (checkAuthorization = false) => {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(''); setConfirmation(null);
    try {
      if (checkAuthorization) await onRefreshAuthorization?.();
      setReview(await reviewBlockingJobConflict(jobId, completionId));
      if (checkAuthorization) setNotice('Current shift and saved change checked with the server.');
    }
    catch (failure) { setReview(null); setError(failure.message || 'The saved change could not be reviewed. Ask management for help.'); }
    finally { locked.current = false; setBusy(false); }
  };
  useEffect(() => { void refresh(false); }, [jobId, completionId]);
  const resolve = async () => {
    if (locked.current || !confirmation || !review || disabled) return;
    locked.current = true; setBusy(true); setError('');
    try {
      const result = await resolveBlockingJobConflict(jobId, completionId, confirmation, review);
      setConfirmation(null); setReview(null);
      setNotice(result.reconciled
        ? 'The saved change is already on the server. Completion synchronization has resumed.'
        : 'The saved change was resubmitted for server validation. Completion will follow only after it is accepted.');
      onResolved?.();
    } catch (failure) {
      setConfirmation(null); setError(failure.message || 'Recovery could not finish. Your original saved work is retained.');
    } finally { locked.current = false; setBusy(false); }
  };
  const action = review?.allSatisfied ? 'satisfied' : 'resubmit';
  return <View testID="job-conflict-recovery" style={{ gap: 9, paddingVertical: 8 }}>
    <SectionHeader title="Completion blocked by an earlier saved change" subtitle="Review the saved change against the current work order. Nothing is discarded automatically." />
    {!!error && <InlineNotice tone="error" message={error} />}
    {!!notice && <InlineNotice tone="info" message={notice} />}
    {!!review && <>
      <Text style={{ color: palette.secondary, fontSize: 13 }}>Saved operation {review.operationId}</Text>
      <Text style={{ color: palette.secondary, fontSize: 13 }}>Current server revision {value(review.serverVersion)}</Text>
      {review.serverChangedAgain && <InlineNotice tone="error" message="The work order changed again after the original conflict. Review each value before choosing a recovery action." />}
      {review.fields.map(field => <View key={field.key} style={{ borderTopWidth: 1, borderColor: palette.border, paddingTop: 7, gap: 3 }}>
        <Text style={{ color: palette.text, fontWeight: '700' }}>{field.label} · {field.matches ? 'Already matches' : 'Different'}</Text>
        <Text style={{ color: palette.text }}>Saved: {value(field.saved)}</Text>
        <Text style={{ color: palette.secondary }}>On server: {value(field.current)}</Text>
      </View>)}
      {!confirmation && <GlassButton secondary title={review.allSatisfied ? 'Reconcile matching saved change' : 'Review resubmission'}
        disabled={busy || disabled} onPress={() => setConfirmation(action)} />}
      {!!confirmation && <View testID="job-conflict-confirmation" style={{ gap: 8, borderWidth: 1, borderColor: palette.border, borderRadius: 12, padding: 12 }}>
        <Text style={{ color: palette.text, lineHeight: 21 }}>{confirmation === 'satisfied'
          ? 'Confirm that every saved value already matches the server? The original operation will remain in saved history and completion will resume.'
          : 'Resubmit the saved values shown above against the current work order? The server will recheck assignment, duty, alerts and job version. The original conflicting operation remains in saved history.'}</Text>
        <GlassButton title={confirmation === 'satisfied' ? 'Confirm reconciliation' : 'Confirm resubmission'} busy={busy} disabled={busy || disabled} onPress={() => void resolve()} />
        <GlassButton secondary title="Keep saved work unchanged" disabled={busy} onPress={() => setConfirmation(null)} />
      </View>}
    </>}
    <GlassButton secondary title="Refresh conflict review" disabled={busy} onPress={() => void refresh(true)} />
    {disabled && <Text style={{ color: palette.danger }}>{disabledReason || 'Another work action is still finishing. Wait for it, then refresh. If it stays busy, reopen this work order; saved work remains on this device.'}</Text>}
  </View>;
}
