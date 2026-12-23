import { readWorkspace, callWorkspace } from '../services/workspaceApi';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Image, Pressable, Modal, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GlassButton as Button, GlassInput } from './Glass';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { cachedRead, savePhotoOffline, queuedWork, subscribeOffline, resolveOffline, checkFailedPhotoReplacement, retireFailedPhoto, queuedPhotoUri, queuedPhotoError, photoNeedsRecovery, inspectQueuedPhoto } from '../services/offline';
import { beginNativeInteraction } from '../services/nativeInteraction';
import { useTheme } from '../theme/ThemeProvider';
import { useJobResourceRefresh } from '../services/useJobResources';
import { ActionDialog } from './MobileUI';
import { auth } from '../constants/firebase';

const accessDenied = error => ['functions/permission-denied', 'functions/unauthenticated', 'functions/not-found'].includes(error?.code);
const photoState = photo => {
  if (photoNeedsRecovery(photo) && !photo.metadata?.referenceCategory) return 'Upload needs attention';
  if (photo.metadata?.referenceCategory) {
    if (photo.state === 'synced') return 'Reference proposal submitted · check Property Profile for approval status';
    if (photo.uploadedAt) return ['failed', 'conflict'].includes(photo.state) ? 'Uploaded · proposal needs attention' : 'Uploaded · proposal pending synchronization';
    if (['failed', 'conflict'].includes(photo.state)) return 'Upload needs attention';
    return photo.state === 'syncing' ? 'Upload pending' : 'Saved locally · upload pending';
  }
  return ({ pending: 'Queued on this device', syncing: 'Uploading…', failed: 'Upload failed', conflict: 'Upload needs review' }[photo.state] || photo.state || 'Uploaded photo');
};

// JobWorkflow keeps one instance mounted for its selected job. The native picker
// is presented from that screen, never while swapping React Native modals.
export default function JobPhotos({ job, onBusyChange, onDraftChange, onLocalSave, onProgressChange, criticalPending = false, active = true, readOnly = false }) {
  const { palette } = useTheme();
  const [photos, setPhotos] = useState([]), [busy, setBusy] = useState(false), [draft, setDraft] = useState(null);
  const [actionError, setActionError] = useState(''), [loadError, setLoadError] = useState(''), [message, setMessage] = useState('');
  const [referenceCategory, setReferenceCategory] = useState(''), [referenceCaption, setReferenceCaption] = useState(''), [referenceMode, setReferenceMode] = useState(false);
  const [viewer, setViewer] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [removeUploadedTarget, setRemoveUploadedTarget] = useState(null);
  const [canRemoveUploaded, setCanRemoveUploaded] = useState(false);
  const [ready, setReady] = useState(null), refresh = useRef(null);
  const mounted = useRef(false), generation = useRef(0), loading = useRef(0), locked = useRef(false), selected = useRef(null), retrying = useRef(new Set());
  const deniedRead = useRef(null);
  const target = useRef(job), callbacks = useRef({ onBusyChange, onDraftChange, onLocalSave, onProgressChange });
  target.current = job; callbacks.current = { onBusyChange, onDraftChange, onLocalSave, onProgressChange };
  const current = (ticket, id) => mounted.current && generation.current === ticket && target.current?.id === id;
  const activity = value => { locked.current = value; if (mounted.current) { setBusy(value); callbacks.current.onBusyChange?.(value); } };
  const remember = value => { selected.current = value; if (mounted.current) { setDraft(value); callbacks.current.onDraftChange?.(!!value); } };
  const load = useCallback(async ({ force = false, query = false } = {}) => {
    const id = target.current?.id, ticket = generation.current, request = ++loading.current;
    if (!id) return;
    if (force) deniedRead.current = null;
    const [saved, local] = await Promise.allSettled([
      deniedRead.current ? Promise.reject(deniedRead.current) : cachedRead(`photos:${id}`, async () => (await readWorkspace('photos', { jobId: id })).photos), Promise.resolve().then(() => queuedWork()),
    ]);
    if (!current(ticket, id) || request !== loading.current) return;
    setCanRemoveUploaded(false);
    void callWorkspace('rlServiceForms', { action: 'read', jobId: id }).then(report => {
      if (current(ticket, id) && request === loading.current) setCanRemoveUploaded(report?.form?.status !== 'completed'
        && !report?.reports?.some(item => item.status === 'completed'));
    }).catch(() => {});
    if (saved.status === 'rejected' && accessDenied(saved.reason)) {
      deniedRead.current = saved.reason;
      setPhotos([]); setLoadError(saved.reason.message); if (query) throw saved.reason; return;
    }
    const remote = saved.status === 'fulfilled' ? saved.value : [];
    const photoRows = local.status === 'fulfilled' ? await Promise.all(local.value.filter(row => row.kind === 'photo' && row.jobId === id && row.state !== 'discarded').map(inspectQueuedPhoto)) : [];
    if (!current(ticket, id) || request !== loading.current) return;
    const merged = [...remote.map(photo => {
      const operation = photoRows.find(row => `${row.attribution?.userId}_${row.id}` === photo.id && row.metadata?.referenceCategory);
      return operation ? { ...photo, serverRecord: true, kind: 'photo', state: operation.state, metadata: operation.metadata, uploadedAt: operation.uploadedAt, error: queuedPhotoError(operation), errorCode: operation.errorCode } : { ...photo, serverRecord: true };
    }), ...photoRows.filter(row => row.state !== 'synced' && !remote.some(photo => photo.id === `${row.attribution?.userId}_${row.id}`)).map(row => ({ id: row.id, kind: 'photo', url: queuedPhotoUri(row), state: row.state, error: queuedPhotoError(row), errorCode: row.errorCode, metadata: row.metadata, uploadedAt: row.uploadedAt }))];
    setPhotos(merged);
    const states = merged.map(photo => photo.state).filter(Boolean);
    const syncState = merged.some(photoNeedsRecovery) ? 'failed' : states.find(state => ['pending','syncing'].includes(state)) || 'synced';
    callbacks.current.onProgressChange?.({ hasPhotos: merged.length > 0, count: merged.length, syncState });
    setLoadError([saved.status === 'rejected' ? `Could not load uploaded photos: ${saved.reason.message}` : '', local.status === 'rejected' ? `Could not read saved photos: ${local.reason.message}` : ''].filter(Boolean).join('\n'));
    if (query && saved.status === 'rejected') throw saved.reason;
    if (query && local.status === 'rejected') throw local.reason;
    return merged;
  }, []);
  const resource = useJobResourceRefresh('photos', job?.id, load, { enabled: ready === job?.id && active }); refresh.current = resource.refetch;
  useEffect(() => {
    mounted.current = true; generation.current++; locked.current = false; selected.current = null; deniedRead.current = null;
    setPhotos([]); setDraft(null); setViewer(null); setRemoveTarget(null); setRemoveUploadedTarget(null); setCanRemoveUploaded(false); setBusy(false); setActionError(''); setLoadError(''); setMessage(''); setReferenceMode(false); setReferenceCategory(''); setReferenceCaption('');
    callbacks.current.onBusyChange?.(false); callbacks.current.onDraftChange?.(false); callbacks.current.onProgressChange?.({ hasPhotos: false, count: 0 });
    setReady(job?.id);
    const unsubscribe = subscribeOffline(() => refresh.current?.());
    return () => {
      mounted.current = false; generation.current++; loading.current++; unsubscribe();
      callbacks.current.onBusyChange?.(false); callbacks.current.onDraftChange?.(false);
    };
  }, [job?.id, load]);
  const persist = async (value, work, ticket) => {
    let compressed = value.compressed;
    if (!compressed) {
      const width = Number(value.asset.width), height = Number(value.asset.height);
      const dimension = width >= height ? 'width' : 'height', pixels = Math.max(width, height);
      const transforms = Number.isFinite(pixels) && pixels > 1600 ? [{ resize: { [dimension]: 1600 } }] : [];
      compressed = await manipulateAsync(value.asset.uri, transforms, { compress: 0.8, format: SaveFormat.JPEG });
      if (!current(ticket, work.id)) return;
      value = { ...value, compressed }; remember(value);
    }
    if (!current(ticket, work.id)) return;
    await savePhotoOffline(work, compressed.uri, {
      source: value.source, fileName: value.asset.fileName || null, mimeType: 'image/jpeg',
      width: compressed.width || value.asset.width, height: compressed.height || value.asset.height,
      ...(value.referenceCategory ? { referenceCategory: value.referenceCategory, referenceCaption: value.referenceCaption } : {}),
    });
    if (!current(ticket, work.id)) return;
    if (value.replaceId) {
      try { await retireFailedPhoto(work.id, value.replaceId); }
      catch (failure) { setActionError(`Replacement photo was saved. Earlier photo still needs review: ${failure.message}`); }
    }
    if (!current(ticket, work.id)) return;
    remember(null); setReferenceMode(false); setReferenceCategory(''); setReferenceCaption(''); setMessage(value.referenceCategory ? 'Photo and property reference proposal saved on this device. Management must approve it after synchronization.' : 'Photo saved on this device. Upload status is shown below.'); callbacks.current.onLocalSave?.({ state: 'pending' }); await load();
  };
  const capture = async (camera, replaceId = null) => {
    if (readOnly) { setActionError('Start your work shift before adding job photos.'); return; }
    if (criticalPending) { setActionError('Acknowledge the current critical alert before capturing job evidence.'); return; }
    if (locked.current || selected.current || viewer || !target.current?.id) return;
    const work = { ...target.current }, ticket = generation.current, release = beginNativeInteraction();
    activity(true); setActionError(''); setMessage('');
    try {
      if (replaceId) await checkFailedPhotoReplacement(work.id, replaceId);
      if (!current(ticket, work.id)) return;
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!current(ticket, work.id)) return;
        if (!permission.granted) throw new Error('Camera permission is required. Open iPhone Settings → Route Logistics → Camera, then try again. You can also choose a gallery photo.');
      }
      if (!current(ticket, work.id)) return;
      const options = { mediaTypes: ['images'], allowsEditing: false, quality: 0.85, exif: false, base64: false, presentationStyle: ImagePicker.UIImagePickerPresentationStyle.FULL_SCREEN };
      const result = await (camera ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: false }));
      if (!current(ticket, work.id)) return;
      if (result.canceled) { setMessage('Photo selection cancelled. You can continue with this job.'); return; }
      const asset = result.assets?.[0];
      if (!asset?.uri) throw new Error('The picker returned no photo. Please take or select the photo again.');
      const value = { asset: { ...asset }, source: camera ? 'camera' : 'library', referenceCategory, referenceCaption, replaceId };
      remember(value); await persist(value, work, ticket);
    } catch (error) {
      if (current(ticket, work.id)) setActionError(`${error.message || 'Could not save this photo.'}${selected.current ? ' Your selected photo is retained. Retry saving it below.' : ' Please try again, or choose a gallery photo.'}`);
    } finally { release(); if (current(ticket, work.id)) activity(false); }
  };
  const retryDraft = async () => {
    if (readOnly) { setActionError('Start your work shift before saving this photo.'); return; }
    if (criticalPending) { setActionError('Acknowledge the current critical alert before saving job evidence.'); return; }
    if (locked.current || !selected.current) return;
    const work = { ...target.current }, ticket = generation.current, value = selected.current;
    activity(true); setActionError('');
    try { await persist(value, work, ticket); }
    catch (error) { if (current(ticket, work.id)) setActionError(`${error.message || 'Could not save this photo.'} Your selected photo is retained. Retry saving it below.`); }
    finally { if (current(ticket, work.id)) activity(false); }
  };
  const retryPhoto = async id => {
    if (readOnly) { setActionError('Start your work shift before retrying this upload.'); return; }
    if (criticalPending) { setActionError('Acknowledge the current critical alert before uploading job evidence.'); return; }
    if (retrying.current.has(id)) return;
    retrying.current.add(id); const workId = target.current?.id, ticket = generation.current;
    try { await resolveOffline(id, 'retry'); if (current(ticket, workId)) await load(); }
    catch (error) { if (current(ticket, workId)) setActionError(error.message || 'Could not retry this photo. Try again.'); }
    finally { retrying.current.delete(id); }
  };
  const removeFailed = async () => {
    const id = removeTarget; if (!id || busy) return;
    const workId = target.current?.id, ticket = generation.current;
    activity(true); setActionError('');
    try { await retireFailedPhoto(workId, id); if (current(ticket, workId)) { setRemoveTarget(null); setMessage('Failed optional photo removed from this visit. Other saved evidence is unchanged.'); await load(); } }
    catch (failure) { if (current(ticket, workId)) setActionError(failure.message || 'Could not remove this failed photo.'); }
    finally { if (current(ticket, workId)) activity(false); }
  };
  const removeUploaded = async () => {
    const id = removeUploadedTarget;
    if (!id || locked.current || readOnly || criticalPending || !canRemoveUploaded) return;
    const workId = target.current?.id, ticket = generation.current;
    activity(true); setActionError('');
    try {
      await callWorkspace('rlJobPhoto', { action: 'delete', photoId: id });
      if (current(ticket, workId)) { setRemoveUploadedTarget(null); setMessage('Uploaded photo removed. The removal was recorded in the job audit.'); await load({ force: true }); }
    } catch (failure) { if (current(ticket, workId)) setActionError(failure.message || 'Could not remove this uploaded photo.'); }
    finally { if (current(ticket, workId)) activity(false); }
  };
  if (!job?.id) return null;
  const error = [actionError, loadError].filter(Boolean).join('\n');
  const recoverable = photos.filter(photoNeedsRecovery);
  return <View style={{ gap: 12 }}>
    <Text style={{ color: palette.text, fontWeight: '700', fontSize: 17 }}>Photo purpose: {referenceMode ? referenceCategory ? `Property reference · ${referenceCategory}` : 'Choose a reference category' : 'Job evidence'}</Text>
    {!readOnly && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><Button title="Take photo" icon="camera-outline" iconPlacement="above" style={{ flexGrow: 1, minWidth: 120 }} disabled={busy || criticalPending || !!draft || referenceMode && !referenceCategory} onPress={() => capture(true)} /><Button title="Choose photo" icon="images-outline" iconPlacement="above" style={{ flexGrow: 1, minWidth: 120 }} disabled={busy || criticalPending || !!draft || referenceMode && !referenceCategory} onPress={() => capture(false)} /></View>}
    {!readOnly && !!(job.customerId && (job.servicePropertyId || job.serviceProperty?.propertyId)) && <View style={{ gap: 8 }}>
      <Button title={referenceMode ? 'Use as job evidence instead' : 'Propose as property reference (optional)'} secondary disabled={busy || !!draft} onPress={() => { setReferenceMode(value => !value); setReferenceCategory(''); setReferenceCaption(''); }} />
      {referenceMode && <><Text style={{ color: palette.secondary, fontSize: 13, lineHeight: 19 }}>The photo stays as job evidence. Management approves any permanent reference.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{[['exterior', 'Exterior'], ['entrance', 'Gate'], ['access', 'Access'], ['equipment', 'Equipment'], ['treatment', 'Treatment area'], ['safety', 'Safety'], ['other', 'Other']].map(([id, label]) => <Button key={id} title={label} secondary={referenceCategory !== id} style={{ flexGrow: 1, minWidth: 96, paddingHorizontal: 8, paddingVertical: 8 }} disabled={busy} onPress={() => setReferenceCategory(id)} />)}</View>
        {!!referenceCategory && <GlassInput label="Reference caption (optional)" value={referenceCaption} maxLength={500} onChangeText={setReferenceCaption} />}
      </>}
    </View>}
    {busy && <Text accessibilityLiveRegion="polite" style={{ color: palette.secondary }}>Preparing and saving your photo…</Text>}
    {!!draft && <View><Image accessibilityLabel="Selected job photo" source={{ uri: draft.compressed?.uri || draft.asset.uri }} style={{ width: 140, height: 140, margin: 5, borderRadius: 8 }} /><Text style={{ color: palette.secondary }}>Selected photo has not been saved yet.</Text>{!busy && !readOnly && <><Button title="Retry saving photo" disabled={criticalPending} onPress={retryDraft} /><Button title="Discard selected photo" onPress={() => { if (!locked.current) { remember(null); setActionError(''); setMessage('Selected photo discarded.'); } }} /></>}</View>}
    <Text style={{ color: palette.secondary, fontSize: 12 }}>Photos save on this device before uploading.</Text>
    {!!message && <Text accessibilityLiveRegion="polite" style={{ color: palette.secondary }}>{message}</Text>}
    {!!error && <Text accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Text>}
    {!!loadError && <Button title="Retry loading photos" disabled={busy} onPress={() => load({ force: true })} />}
    {!!recoverable.length && <View testID="photo-recovery-panel" style={{ gap: 8, borderWidth: 1, borderColor: palette.danger, borderRadius: 12, padding: 12 }}>
      <Text style={{ color: palette.text, fontWeight: '700', fontSize: 17 }}>Photo needs attention</Text>
      {recoverable.map(photo => <View key={photo.id} testID={`photo-recovery-${photo.id}`} style={{ gap: 8, paddingVertical: 8 }}>
        <Text style={{ color: palette.text, fontWeight: '600' }}>Job photo {photos.indexOf(photo) + 1}</Text>
        <Text accessibilityRole="alert" style={{ color: palette.danger }}>{photo.error || 'This photograph needs review before the visit can finish.'}</Text>
        {readOnly && <Text style={{ color: palette.secondary }}>Photo changes are unavailable while this job is read-only. Start your shift or ask management to review access.</Text>}
        {!readOnly && criticalPending && <Text style={{ color: palette.secondary }}>Acknowledge the current critical alert before changing job evidence.</Text>}
        <Button title="Retry upload" disabled={busy || readOnly || criticalPending} onPress={() => retryPhoto(photo.id)} />
        {!photo.uploadedAt && !photo.metadata?.referenceCategory && <>
          <Button title="Replace photo" accessibilityLabel={`Replace job photo ${photos.indexOf(photo) + 1} from gallery`} secondary disabled={busy || readOnly || criticalPending} onPress={() => capture(false, photo.id)} />
          <Button title="Replace with camera" secondary disabled={busy || readOnly || criticalPending} onPress={() => capture(true, photo.id)} />
          <Button title="Remove optional photo" secondary disabled={busy || readOnly || criticalPending} onPress={() => setRemoveTarget(photo.id)} />
        </>}
        {(photo.uploadedAt || photo.metadata?.referenceCategory) && <Text style={{ color: palette.secondary }}>This photo may already be on the server or proposed as a property reference. Retry synchronization or ask management to review it.</Text>}
      </View>)}
    </View>}
    {!!photos.length && <><Text style={{ color: palette.text, fontWeight: '700' }}>Job photos · {photos.length}</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{photos.map((photo, index) => <View key={photo.id} style={{ width: '47%', minWidth: 116, maxWidth: 180, gap: 4 }}>{photoNeedsRecovery(photo) && /could not be located|cannot be read|invalid/i.test(photo.error || '') ? <View style={{ width: '100%', height: 106, borderRadius: 9, borderWidth: 1, borderColor: palette.border, justifyContent: 'center', alignItems: 'center', padding: 8 }}><Text style={{ color: palette.secondary, textAlign: 'center' }}>Photo unavailable</Text></View> : <PrivatePhoto photo={photo} label={`Open job photo ${index + 1}`} onOpen={uri => setViewer({ uri, label: photo.metadata?.referenceCaption || `Job photo ${index + 1}` })} style={{ width: '100%', height: 106, borderRadius: 9 }} />}<Text style={{ color: palette.secondary, fontSize: 12 }}>{photo.metadata?.referenceCategory ? `${photo.metadata.referenceCategory} · ` : ''}{photoState(photo)}</Text>{photo.serverRecord && photo.id.startsWith(`${auth.currentUser?.uid}_`) && !readOnly && canRemoveUploaded && <Button title="Remove uploaded photo" secondary disabled={busy || criticalPending} onPress={() => setRemoveUploadedTarget(photo.id)} />}</View>)}</View></>}
    {!!removeTarget && <ActionDialog title="Remove failed optional photo?" message="The saved image cannot be uploaded. Remove only if this photograph is optional. Required evidence must be replaced first. This does not remove any photo already accepted by the server." tone="error" busy={busy} onClose={() => !busy && setRemoveTarget(null)}><Button title="Remove failed photo" disabled={busy} onPress={removeFailed} /><Button title="Keep photo" secondary disabled={busy} onPress={() => setRemoveTarget(null)} /></ActionDialog>}
    {!!removeUploadedTarget && <ActionDialog title="Remove uploaded photo?" message="Remove this uploaded job photo? This action is audited. Photos attached to a finalized service report, protected property references, and completed jobs cannot be removed." tone="error" busy={busy} onClose={() => !busy && setRemoveUploadedTarget(null)}><Button title="Confirm photo removal" disabled={busy || readOnly || criticalPending || !canRemoveUploaded} onPress={removeUploaded} /><Button title="Keep photo" secondary disabled={busy} onPress={() => setRemoveUploadedTarget(null)} /></ActionDialog>}
    <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}><SafeAreaView style={{ flex: 1, backgroundColor: '#07120ff2', padding: 20, gap: 12 }}><Button title="Close photo" secondary onPress={() => setViewer(null)} /><Text style={{ color: '#fff', textAlign: 'center' }}>{viewer?.label}</Text>{viewer?.uri && <Image source={{ uri: viewer.uri }} resizeMode="contain" style={{ width: '100%', flex: 1 }} />}</SafeAreaView></Modal>
  </View>;
}

function PrivatePhoto({ photo, style, label = 'Open job photo', onOpen }) {
  const [uri, setUri] = useState(photo.url || ''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const mounted = useRef(false), request = useRef(0);
  useEffect(() => { mounted.current = true; setUri(photo.url || ''); setError(''); return () => { mounted.current = false; request.current++; }; }, [photo.id, photo.url]);
  const read = async () => {
    const ticket = ++request.current; setBusy(true); setError('');
    try { const result = await callWorkspace('rlJobPhoto', { action: 'read', photoId: photo.id }); if (mounted.current && ticket === request.current) setUri(result.dataUri); }
    catch (failure) { if (mounted.current && ticket === request.current) setError(failure.message || 'Could not load this photo. Try again.'); }
    finally { if (mounted.current && ticket === request.current) setBusy(false); }
  };
  useEffect(() => { if (!photo.url) void read(); }, [photo.id, photo.url]);
  return <View><Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy }} onPress={() => uri ? onOpen?.(uri) : read()} style={{ minHeight: 106, justifyContent: 'center', alignItems: 'center' }}>{uri ? <Image source={{ uri }} style={style} /> : busy ? <ActivityIndicator accessibilityLabel="Loading photo thumbnail" /> : <Text>Load thumbnail</Text>}</Pressable>{!!error && <Text accessibilityRole="alert">{error}</Text>}</View>;
}
