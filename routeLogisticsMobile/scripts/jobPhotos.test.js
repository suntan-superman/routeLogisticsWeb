const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const { create, act } = require('react-test-renderer');
const babel = require('@babel/core');
global.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '..');
const modules = new Map(), listeners = new Set();
let tree, rows, remote, finalizedReport, pickerResult, picker, permission, saves, manipulations, calls, retries, busyEvents, draftEvents, progressEvents, interactions, save, compress, read;
const asset = { uri: 'file:///selected.HEIC', width: 6000, height: 4000, fileName: 'IMG_123.HEIC', mimeType: 'image/heic', assetId: 'asset-123' };
const chosen = () => ({ canceled: false, assets: [{ ...asset }] });
function load(relative) {
  const file = path.resolve(root, relative);
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  const mockRequire = name => {
    if (name === 'react') return React;
    if (name.endsWith('/useJobResources')) return { useJobResourceRefresh: (_resource, id, loader, { enabled }) => { React.useEffect(() => { if (enabled) loader({ query: true }).catch(() => {}); }, [id, enabled]); return { refetch: () => loader().catch(() => {}) }; } };
    if (name.startsWith('@babel/runtime/')) return require(name);
    if (name === 'react-native') return Object.fromEntries(['View', 'Text', 'Button', 'Image', 'ScrollView', 'Pressable', 'Modal', 'ActivityIndicator'].map(key => [key, key]));
    if (name === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView' };
    if (name === './Glass') return { GlassButton: props => React.createElement('Button', props), GlassInput: props => React.createElement('TextInput', props) };
    if (name === './MobileUI') return { ActionDialog: props => React.createElement('Dialog', props) };
    if (name === 'expo-image-picker') return {
      UIImagePickerPresentationStyle: { FULL_SCREEN: 'fullScreen' }, requestCameraPermissionsAsync: async () => permission,
      launchCameraAsync: options => { calls.push({ source: 'camera', options }); return picker(); },
      launchImageLibraryAsync: options => { calls.push({ source: 'library', options }); return picker(); },
    };
    if (name === 'expo-image-manipulator') return { SaveFormat: { JPEG: 'jpeg' }, manipulateAsync: (...args) => { manipulations.push(args); return compress(...args); } };
    if (name.endsWith('/workspaceApi')) return { readWorkspace: (...args) => read(...args), callWorkspace: async (...args) => { if (args[0] === 'rlServiceForms' && args[1]?.action === 'read') return { form: { status: finalizedReport ? 'completed' : 'draft' }, reports: finalizedReport ? [{ status: 'completed' }] : [] }; calls.push(args); if (args[1]?.action === 'delete') { remote = remote.filter(photo => photo.id !== args[1].photoId); return { deleted: true }; } return { dataUri: 'data:image/jpeg;base64,AAAA' }; } };
    if (name.endsWith('/offline')) return {
      photoNeedsRecovery: row => row?.kind === 'photo' && !['synced', 'discarded'].includes(row.state) && (['failed', 'conflict'].includes(row.state) || ['photo-missing', 'photo-unreadable', 'photo-invalid-reference'].includes(row.errorCode) || /Saved photo could not be located|Saved photo cannot be read|File is not readable|readAsStringAsync|ENOENT/i.test(row.error || '')),
      inspectQueuedPhoto: async row => row.missing ? { ...row, errorCode: 'photo-missing', error: 'Saved photo could not be located. Review or replace the photograph before completing this visit.' } : row,
      cachedRead: (_name, loader) => loader(), queuedWork: async () => rows,
      queuedPhotoUri: row => row.localUri, queuedPhotoError: row => /File is not readable|readAsStringAsync|ENOENT/.test(row.error || '') ? 'Saved photo could not be located. Review or replace the photograph before completing this visit.' : row.error || '',
      subscribeOffline: listener => { listeners.add(listener); return () => listeners.delete(listener); },
      savePhotoOffline: (...args) => { saves.push(args); return save(...args); },
      resolveOffline: async (id, action) => { retries.push({ id, action }); const row = rows.find(item => item.id === id); if (row) { row.state = 'pending'; row.error = ''; } },
      checkFailedPhotoReplacement: async (jobId, id) => { const row = rows.find(item => item.id === id && item.jobId === jobId && (item.state === 'failed' || item.missing || item.errorCode === 'photo-missing' || /File is not readable/.test(item.error || ''))); if (!row) throw new Error('Photo status changed.'); return row; },
      retireFailedPhoto: async (jobId, id) => { retries.push({ id, action: 'retire', jobId }); const row = rows.find(item => item.id === id); if (row) row.state = 'discarded'; },
    };
    if (name.endsWith('/nativeInteraction')) return { beginNativeInteraction: () => { interactions++; let released = false; return () => { if (!released) { released = true; interactions--; } }; } };
    if (name.endsWith('/constants/firebase')) return { auth: { currentUser: { uid: 'tech' } } };
    if (name.endsWith('/ThemeProvider')) return { useTheme: () => ({ palette: { text: '#fff', secondary: '#ccc', danger: '#f66' } }) };
    throw new Error(`Unexpected dependency ${name}`);
  };
  const result = babel.transformSync(fs.readFileSync(file, 'utf8'), { filename: file, configFile: false, babelrc: false, presets: [[require.resolve('babel-preset-expo'), { jsxRuntime: 'classic' }]], plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')] });
  new Function('require', 'module', 'exports', result.code)(mockRequire, module, module.exports);
  return module.exports;
}
const Photos = load('components/JobPhotos.js').default;
const job = id => ({ id, companyId: 'acme', customerId: 'customer', status: 'in-progress' });
const props = id => ({ job: job(id), onBusyChange: value => busyEvents.push(value), onDraftChange: value => draftEvents.push(value), onProgressChange: value => progressEvents.push(value) });
const text = () => JSON.stringify(tree.toJSON());
const button = title => tree.root.findAll(node => node.type === 'Button' && node.props.title === title)[0];
async function settle() { for (let turn = 0; turn < 4; turn++) await act(async () => { await Promise.resolve(); }); }
async function render(id = 'job-one', extra = {}, componentProps = {}) { await act(async () => { tree = create(React.createElement(Photos, { ...props(id), job: { ...job(id), ...extra }, ...componentProps })); }); await settle(); }
async function press(title) { const target = button(title); assert.ok(target, `Button ${title} exists`); await act(async () => target.props.onPress()); await settle(); }
beforeEach(() => {
  tree = null; rows = []; remote = []; finalizedReport = false; pickerResult = chosen(); permission = { granted: true }; calls = []; saves = []; manipulations = []; retries = []; busyEvents = []; draftEvents = []; progressEvents = []; interactions = 0;
  picker = async () => pickerResult;
  compress = async () => ({ uri: 'file:///compressed.jpg', width: 1600, height: 1067 });
  read = async () => ({ photos: remote });
  save = async (work, uri, metadata) => { const id = `photo-${rows.length + 1}`; rows.push({ id, jobId: work.id, kind: 'photo', localUri: uri, metadata, state: 'pending' }); return id; };
});
afterEach(async () => { if (tree) await act(async () => tree.unmount()); assert.equal(listeners.size, 0); assert.equal(interactions, 0); });

test('camera capture uses image-only SDK54 options and preserves metadata in the scoped photo queue', async () => {
  await render(); await press('Take photo');
  assert.equal(calls[0].source, 'camera'); assert.deepEqual(calls[0].options.mediaTypes, ['images']);
  assert.equal(calls[0].options.allowsEditing, false); assert.equal(calls[0].options.presentationStyle, 'fullScreen');
  assert.deepEqual(manipulations[0][1], [{ resize: { width: 1600 } }]);
  assert.equal(saves.length, 1); assert.equal(saves[0][0].id, 'job-one'); assert.equal(saves[0][1], 'file:///compressed.jpg');
  assert.deepEqual(saves[0][2], { source: 'camera', fileName: asset.fileName, mimeType: 'image/jpeg', width: 1600, height: 1067 });
  assert.match(text(), /Queued on this device/); assert.equal(draftEvents.at(-1), false); assert.equal(busyEvents.at(-1), false); assert.equal(progressEvents.at(-1).hasPhotos, true);
});
test('pending critical acknowledgment blocks new photo evidence without launching the picker or saving', async () => {
  await render('job-one', {}, { criticalPending: true });
  assert.equal(button('Take photo').props.disabled, true);
  await act(async () => button('Take photo').props.onPress());
  assert.equal(calls.length, 0);
  assert.equal(saves.length, 0);
  assert.match(text(), /Acknowledge the current critical alert/);
});
test('job evidence is the default and property reference capture requires an explicit category', async () => {
  await render('job-one', { servicePropertyId: 'property-one' });
  assert.match(text(), /Job evidence/);
  assert.equal(button('Take photo').props.iconPlacement, 'above');
  await press('Propose as property reference (optional)');
  assert.equal(button('Take photo').props.disabled, true);
  await press('Exterior');
  assert.match(text(), /Property reference · exterior/);
  await press('Choose photo');
  assert.equal(saves.length, 1);
  assert.equal(saves[0][2].referenceCategory, 'exterior');
  assert.match(text(), /Job evidence/);
  assert.match(text(), /property reference proposal saved on this device/);
});
test('an existing retained or uploaded photo restores the completed evidence step after restart', async () => {
  remote = [{ id: 'tech_existing-photo', jobId: 'job-one' }]; await render();
  assert.deepEqual(progressEvents.at(-1), { hasPhotos: true, count: 1, syncState: 'synced' });
});

test('an uploaded photo requires confirmation before removal and refreshes the job evidence list', async () => {
  remote = [{ id: 'tech_existing-photo', jobId: 'job-one' }]; await render();
  await press('Remove uploaded photo');
  assert.equal(remote.length, 1);
  await press('Keep photo'); assert.equal(remote.length, 1);
  await press('Remove uploaded photo'); await press('Confirm photo removal');
  assert.equal(remote.length, 0);
  assert.ok(calls.some(call => call[0] === 'rlJobPhoto' && call[1]?.action === 'delete' && call[1].photoId === 'tech_existing-photo'));
  assert.match(text(), /Uploaded photo removed/);
});

test('read-only job evidence never offers uploaded-photo removal', async () => {
  remote = [{ id: 'tech_existing-photo', jobId: 'job-one' }];
  await render('job-one', {}, { readOnly: true });
  assert.equal(button('Remove uploaded photo'), undefined);
});

test('a finalized report hides uploaded-photo removal even when the job still says scheduled', async () => {
  finalizedReport = true; remote = [{ id: 'tech_existing-photo', jobId: 'job-one' }];
  await render('job-one', { status: 'scheduled' });
  assert.equal(button('Remove uploaded photo'), undefined);
});

test('a technician does not see removal for another photographer', async () => {
  remote = [{ id: 'other_existing-photo', jobId: 'job-one' }];
  await render();
  assert.equal(button('Remove uploaded photo'), undefined);
});

test('two consecutive camera captures remain visible as distinct queued thumbnails without reopening', async () => {
  await render();
  await press('Take photo'); await press('Take photo');
  assert.equal(saves.length, 2);
  assert.match(text(), /"children":\["Job photos · ","2"\]/);
  assert.ok(tree.root.findByProps({ accessibilityLabel: 'Open job photo 1' }));
  assert.ok(tree.root.findByProps({ accessibilityLabel: 'Open job photo 2' }));
  assert.equal(progressEvents.at(-1).syncState, 'pending');
});

test('property proposal distinguishes local, uploaded, attention, and submitted states without duplicating job photos', async () => {
  rows = [{ id: 'photo-1', kind: 'photo', jobId: 'job-one', localUri: 'file:///saved.jpg', attribution: { userId: 'tech' }, metadata: { referenceCategory: 'exterior' }, state: 'pending' }];
  await render();
  assert.match(text(), /Exterior|exterior/);
  assert.match(text(), /Saved locally · upload pending/);
  rows[0].uploadedAt = Date.now(); rows[0].state = 'failed'; rows[0].error = 'Proposal could not synchronize.';
  await act(async () => { for (const listener of listeners) listener(); }); await settle();
  assert.match(text(), /Uploaded · proposal needs attention/);
  assert.match(text(), /Proposal could not synchronize/);
  rows[0].state = 'synced'; rows[0].error = '';
  remote = [{ id: 'tech_photo-1', jobId: 'job-one' }];
  await act(async () => { for (const listener of listeners) listener(); }); await settle();
  assert.match(text(), /Reference proposal submitted · check Property Profile/);
  assert.equal(tree.root.findAll(node => node.type === 'Image' && node.props.accessibilityLabel === 'Selected job photo').length, 0);
  assert.equal(progressEvents.at(-1).count, 1);
});

test('camera permission denial is actionable and never launches the native camera', async () => {
  permission = { granted: false }; await render(); await press('Take photo');
  assert.equal(calls.length, 0); assert.equal(saves.length, 0);
  assert.match(text(), /iPhone Settings/); assert.equal(busyEvents.at(-1), false);
});

test('gallery and camera cancellation return with the job context intact and no photo operation', async () => {
  pickerResult = { canceled: true, assets: null }; await render();
  await press('Choose photo'); await press('Take photo');
  assert.equal(saves.length, 0); assert.equal(manipulations.length, 0);
  assert.match(text(), /Photo selection cancelled/); assert.equal(busyEvents.at(-1), false); assert.equal(draftEvents.at(-1), false);
  pickerResult = chosen(); await press('Choose photo'); assert.equal(saves[0][0].id, 'job-one');
});

test('a failed gallery save retains the selected URI and retries without selecting or compressing it again', async () => {
  save = async () => { throw new Error('Device storage is full.'); };
  await render(); await press('Choose photo');
  assert.match(text(), /Device storage is full/); assert.match(text(), /Your selected photo is retained/);
  assert.equal(draftEvents.at(-1), true); assert.equal(busyEvents.at(-1), false);
  assert.equal(tree.root.findAll(node => node.type === 'Image' && node.props.accessibilityLabel === 'Selected job photo')[0].props.source.uri, 'file:///compressed.jpg');
  save = async (work, uri, metadata) => { rows.push({ id: 'retry', kind: 'photo', jobId: work.id, localUri: uri, metadata, state: 'pending' }); return 'retry'; };
  await press('Retry saving photo');
  assert.equal(calls.filter(item => item.source === 'library').length, 1); assert.equal(manipulations.length, 1);
  assert.match(text(), /Queued on this device/); assert.equal(draftEvents.at(-1), false);
});

test('compression failures retain the original selection until explicit discard or retry', async () => {
  compress = async () => { throw new Error('Cannot convert this image.'); };
  await render(); await press('Choose photo');
  assert.equal(saves.length, 0); assert.match(text(), /Cannot convert this image/);
  assert.equal(tree.root.findAll(node => node.type === 'Image')[0].props.source.uri, asset.uri);
  await press('Discard selected photo'); assert.equal(draftEvents.at(-1), false); assert.equal(button('Choose photo').props.disabled, false);
});

test('queued upload failures show the reason, can retry, and transition to an uploaded photo', async () => {
  rows.push({ id: 'failed-photo', kind: 'photo', jobId: 'job-one', localUri: 'file:///durable.jpg', state: 'failed', error: 'This job is no longer assigned to your workspace.' });
  await render(); assert.match(text(), /Upload needs attention/); assert.match(text(), /no longer assigned/);
  await press('Retry upload'); assert.deepEqual(retries, [{ id: 'failed-photo', action: 'retry' }]); assert.match(text(), /Queued on this device/);
  rows[0].state = 'synced'; remote = [{ id: 'uploaded-photo', jobId: 'job-one' }];
  await act(async () => { await Promise.all([...listeners].map(listener => listener())); }); await settle();
  assert.match(text(), /Uploaded photo/); assert.doesNotMatch(text(), /Upload failed|Queued on this device/);
  const thumbnail = tree.root.findByProps({ accessibilityLabel: 'Open job photo 1' });
  await act(async () => thumbnail.props.onPress());
  assert.equal(tree.root.findAllByType('Image')[0].props.source.uri, 'data:image/jpeg;base64,AAAA');
});

test('Release 10 failed photo can be replaced from gallery without losing job association', async () => {
  rows = [{ id: 'failed-one', jobId: 'job-one', kind: 'photo', state: 'failed', localUri: 'file:///missing.jpg', error: 'Saved photo could not be located.' }];
  await render(); await press('Replace photo');
  assert.equal(saves.length, 1); assert.equal(saves[0][0].id, 'job-one');
  assert.deepEqual(retries, [{ id: 'failed-one', action: 'retire', jobId: 'job-one' }]);
  assert.equal(rows[0].state, 'discarded');
  assert.equal(rows[1].state, 'pending');
});

test('historical pending missing photo and saved completion render full-width replacement on the Photos screen', async () => {
  rows = [
    { id: 'failed-one', jobId: 'job-one', kind: 'photo', state: 'pending', localUri: 'file:///Documents/rl-photos/failed-one.jpg', error: "Calling the 'readAsStringAsync' function has failed: File is not readable" },
    { id: 'completion-one', jobId: 'job-one', kind: 'job', state: 'pending', patch: { status: 'completed', actualWorkDone: 'Completed treatment', actualHours: 1, completionNotes: 'Saved offline' } },
  ];
  await render();
  assert.ok(tree.root.findByProps({ testID: 'photo-recovery-panel' }));
  assert.ok(tree.root.findByProps({ testID: 'photo-recovery-failed-one' }));
  assert.equal(button('Replace photo').props.disabled, false);
  assert.equal(button('Retry upload').props.disabled, false);
  assert.equal(button('Remove optional photo').props.disabled, false);
  assert.equal(progressEvents.at(-1).syncState, 'failed');
  await press('Replace photo');
  assert.equal(rows[0].state, 'discarded');
  assert.equal(rows[1].patch.completionNotes, 'Saved offline');
  assert.equal(rows[2].jobId, 'job-one');
});

test('Photos screen detects an absent queued file before any upload error has been recorded', async () => {
  rows = [{ id: 'pending-missing', jobId: 'job-one', kind: 'photo', state: 'pending', missing: true, localUri: 'file:///Documents/rl-photos/pending-missing.jpg' }];
  await render();
  assert.ok(tree.root.findByProps({ testID: 'photo-recovery-pending-missing' }));
  assert.equal(button('Replace photo').props.disabled, false);
  assert.match(text(), /Saved photo could not be located/);
});

test('recovery actions remain visible but disabled when off duty or a critical alert blocks evidence changes', async () => {
  rows = [{ id: 'failed-one', jobId: 'job-one', kind: 'photo', state: 'failed', localUri: 'file:///missing.jpg', error: 'Saved photo could not be located.' }];
  await render('job-one', {}, { readOnly: true });
  assert.ok(tree.root.findByProps({ testID: 'photo-recovery-panel' }));
  assert.equal(button('Replace photo').props.disabled, true);
  assert.match(text(), /Start your shift or ask management/);
  await act(async () => tree.update(React.createElement(Photos, { ...props('job-one'), criticalPending: true })));
  await settle();
  assert.equal(button('Replace photo').props.disabled, true);
  assert.match(text(), /Acknowledge the current critical alert/);
});

test('Release 10 canceling replacement retains the failed photo and saved completion dependency', async () => {
  rows = [{ id: 'failed-one', jobId: 'job-one', kind: 'photo', state: 'failed', localUri: 'file:///missing.jpg' }];
  pickerResult = { canceled: true, assets: [] };
  await render(); await press('Replace with camera');
  assert.equal(rows[0].state, 'failed'); assert.equal(saves.length, 0); assert.equal(retries.length, 0);
  assert.match(text(), /Photo selection cancelled/);
});

test('Release 10 optional failed photo removal requires explicit confirmation and cancellation retains it', async () => {
  rows = [{ id: 'failed-one', jobId: 'job-one', kind: 'photo', state: 'failed', localUri: 'file:///missing.jpg' }];
  await render(); await press('Remove optional photo');
  assert.equal(rows[0].state, 'failed');
  await press('Keep photo'); assert.equal(rows[0].state, 'failed');
  await press('Remove optional photo'); await press('Remove failed photo');
  assert.equal(rows[0].state, 'discarded');
});

test('double taps launch one picker and a late result cannot attach to another job', async () => {
  let resolvePicker, pending;
  picker = () => new Promise(resolve => { resolvePicker = resolve; });
  await render(); const choose = button('Choose photo').props.onPress;
  await act(async () => { pending = choose(); choose(); await Promise.resolve(); });
  assert.equal(calls.length, 1); assert.equal(busyEvents.at(-1), true);
  await act(async () => tree.update(React.createElement(Photos, props('job-two'))));
  await act(async () => { resolvePicker(chosen()); await pending; }); await settle();
  assert.equal(saves.length, 0); assert.equal(draftEvents.at(-1), false);
});

test('a picker result after unmount does not save or update the closed job', async () => {
  let resolvePicker, pending;
  picker = () => new Promise(resolve => { resolvePicker = resolve; });
  await render(); await act(async () => { pending = button('Choose photo').props.onPress(); await Promise.resolve(); });
  await act(async () => tree.unmount()); tree = null;
  const count = busyEvents.length;
  await act(async () => { resolvePicker(chosen()); await pending; });
  assert.equal(saves.length, 0); assert.equal(busyEvents.length, count);
});

test('photo read errors stay visible and denied access does not retain a prior photo list', async () => {
  remote = [{ id: 'private-photo' }]; await render(); assert.match(text(), /Uploaded photo/);
  let attempts = 0;
  read = async () => { attempts++; throw Object.assign(new Error('This job is no longer assigned to you.'), { code: 'functions/permission-denied' }); };
  await act(async () => { await Promise.all([...listeners].map(listener => listener())); }); await settle();
  assert.match(text(), /no longer assigned/); assert.doesNotMatch(text(), /Uploaded photo/);
  await act(async () => { await Promise.all([...listeners].map(listener => listener())); }); await settle();
  assert.equal(attempts, 1, 'queue notifications do not repeatedly retry denied photo reads');
  await press('Retry loading photos'); assert.equal(attempts, 2);
  read = async () => ({ photos: [{ id: 'private-photo' }] });
  await press('Retry loading photos'); assert.match(text(), /Uploaded photo/);
});
