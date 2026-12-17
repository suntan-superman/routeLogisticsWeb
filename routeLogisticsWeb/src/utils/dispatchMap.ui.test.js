import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const webRequire = createRequire(import.meta.url), mobileRequire = createRequire(new URL('../../../routeLogisticsMobile/package.json', import.meta.url));
const React = mobileRequire('react'), { create, act } = mobileRequire('react-test-renderer'), { transformSync } = webRequire('esbuild');
const {createWorkspaceQueryMock,selectControlMock}=webRequire('../../../tests/support/workspaceQueryMock.cjs');
const workspaceHooks=createWorkspaceQueryMock(React);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const source = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
let tree, jobs, positions, requests, markerRows, mapRows, imports, responder, nodes, keyListeners, focusCalls, extraDialogs;
const text = node => typeof node === 'string' ? node : (Array.isArray(node) ? node : node?.children || []).map(text).join('');
const mappedJobs = () => markerRows.filter(marker => marker.map && !marker.title.startsWith('On-duty technician'));
const resultFor = request => {
  const addresses = [request.origin, ...request.intermediates.map(row => row.location), request.destination];
  return { routes: [{ legs: addresses.slice(1).map((_address, i) => ({ startLocation: { lat: () => 35 + i / 100, lng: () => -119 }, endLocation: { lat: 35 + (i + 1) / 100, lng: -119.01 } })) }] };
};
const maps = {
  LatLngBounds: class { points = []; extend(point) { this.points.push(point); } isEmpty() { return !this.points.length; } },
  importLibrary: async library => {
    imports.push(library);
    if (library === 'maps') return { Map: class { constructor(element, options) { this.element = element; this.options = options; this.fits = []; this.listeners = new Map(); mapRows.push(this); } fitBounds(bounds) { this.fits.push([...bounds.points]); } addListener(type, listener) { this.listeners.set(type, listener); } } };
    if (library === 'marker') return {
      PinElement: class { constructor(options) { this.element = options; } },
      AdvancedMarkerElement: class { constructor(options) { Object.assign(this, options); this.listeners = new Map(); this.element = { isConnected: true, focus: () => focusCalls.push('marker') }; markerRows.push(this); } addListener(type, listener) { this.listeners.set(type, listener); } },
    };
    assert.equal(library, 'routes'); return { Route: { computeRoutes: async request => { requests.push(request); return responder(request); } } };
  },
};
const modules = new Map();
function load(filename) {
  if (modules.has(filename)) return modules.get(filename).exports;
  const module = { exports: {} }; modules.set(filename, module);
  const requireMock = name => {
    if (name === 'react') return React;
    if (name === '@heroicons/react/24/outline') return new Proxy({}, { get: () => () => null });
    if (name.endsWith('/utils/presentation')) return { formatDuration: value => `${value} hours`, formatCustomerPrice: value => value == null ? '—' : `$${Number(value).toFixed(2)}`, formatServiceAddress: job => job?.address || '' };
    if (name.endsWith('/utils/jobExceptions')) return webRequire('../../../functions/shared/jobExceptions');
    if (name.endsWith('/components/ConfirmProvider')) return { useConfirm: () => async () => true };
    if (name.endsWith('/components/DispatchAppointmentChange')) return () => null;
    if (name.endsWith('/components/MapResizeHandle')) return { __esModule: true, default: () => null };
    if (['/JobWorkDetails', '/OperationalAlerts', '/AppointmentKindBadge', '/JobStatusBadge', '/JobChangeHistory', '/JobApplicationLog'].some(suffix => name.endsWith(suffix))) return { __esModule: true, default: () => null };
    if (name.endsWith('/utils/technicianDisplayName')) return { technicianDisplayName: (row, fallback = 'Technician') => row?.name || row?.email || fallback };
    if (name.endsWith('/hooks/useScopedScreenPreferences')) return { useScopedScreenPreferences: (_scope, _screen, defaults) => { const [value, setValue] = React.useState(defaults); return [value, patch => setValue(previous => ({ ...previous, ...patch })), () => setValue(defaults)]; } };
    if (name.endsWith('/hooks/useMapWorkspace')) return { useMapWorkspace: () => ({ height: 450, listOpen: true, resize() {}, toggleList() {}, reset() {} }) };
    if (name === 'react-hot-toast') return { __esModule: true, default: { success() {}, error() {} } };
    if(name.endsWith('/useWorkspaceQuery'))return workspaceHooks;
    if(name.endsWith('/SelectControl'))return{__esModule:true,default:selectControlMock(React)};
    if(name.endsWith('/workspaceQueryPolicy'))return{workspaceAccessError:error=>['permission-denied','unauthenticated','not-found'].includes(String(error?.code||'').split('/').pop())};
    if (name === 'react/jsx-runtime') return mobileRequire(name);
    if (name.endsWith('/hooks/useUnsavedChanges')) return { useConfirmUnsavedChanges: () => async () => true, useUnsavedChanges: () => ({ confirmDiscard: async () => true }) };
    if (name.endsWith('/contexts/AuthContext')) return { useAuth: () => ({ company: { id: 'acme', name: 'Acme Pest Control' }, can: () => true }) };
    if (name.endsWith('/services/maps')) return { loadMaps: async () => maps };
    if (name.endsWith('/services/workspaceApi')) return {
      readWorkspace: async () => ({ jobs: jobs.map(row => ({ ...row })), hasMore: false }),
      callWorkspace: async (name) => {
        if (name === 'rlGetRoutingTeam') return { team: [{ id: 'member', name: 'On-duty technician' }] };
        if (name === 'rlGetTeamLocations') return { locations: positions, roster: [{ memberId: 'member', name: 'On-duty technician', dutyStatus: 'on-duty', location: positions[0] }], policy: { intervalMinutes: 3, freshAfterSeconds: 300 } };
        assert.equal(name, 'rlJobVisit'); return { events: [] };
      },
    };
    if (name === './RoutesPage') return () => React.createElement('aside', null, 'Existing route planner');
    if (name.endsWith('/components/JobPhotos')) return () => React.createElement('aside', null, 'Job photos remain available');
    if (name.endsWith('/components/ServiceChecklist')) return () => React.createElement('aside', null, 'Job service checklist');
    if (name.endsWith('/components/TeamLocationStatus')) return () => React.createElement('span', null, 'On duty with current GPS');
    if (name.endsWith('/components/StaffAvailabilityEditor')) return () => null;
    if (name.endsWith('/components/PropertyProfile')) return () => null;
    if (name.startsWith('.')) { const next = path.resolve(path.dirname(filename), name); return load(path.extname(next) ? next : fs.existsSync(`${next}.jsx`) ? `${next}.jsx` : `${next}.js`); }
    throw new Error(`Unexpected import: ${name}`);
  };
  const { code } = transformSync(fs.readFileSync(filename, 'utf8'), { loader: filename.endsWith('.jsx') ? 'jsx' : 'js', format: 'cjs', jsx: 'automatic', define: { 'import.meta.env': '{}' } });
  new Function('require', 'module', 'exports', code)(requireMock, module, module.exports);
  return module.exports;
}
const Page = load(path.resolve(source, 'pages/DispatchPage.jsx')).default;
const defaultJob = (id, overrides = {}) => ({ id, customerName: id, serviceType: 'Inspection', address: `${id} Field Road`, city: 'Bakersfield', state: 'CA', status: 'scheduled', assignedTo: 'member', date: '2026-11-13', ...overrides });
const buttons = label => tree.root.findAll(node => node.type === 'button' && text(node) === label);
const content = () => text(tree.toJSON());
const dialogs = () => tree.root.findAll(node => node.type === 'section' && node.props.role === 'dialog');
async function settle() { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); }); }
async function press(label, event) { const button = buttons(label)[0]; assert.ok(button, label); assert.notEqual(button.props.disabled, true); await act(async () => button.props.onClick(event)); await settle(); }
async function render() {
  await act(async () => { tree = create(React.createElement(Page), { createNodeMock: element => {
    const node = { type: element.type, props: element.props, isConnected: true, focus() { focusCalls.push(this.props.children || this.type); document.activeElement = this; }, getAttribute(name) { return this.props[name]; },
      contains(target) { return nodes.includes(target) && target.type === 'button'; }, querySelectorAll() { return nodes.filter(row => row.type === 'button' && !row.props.disabled); } };
    nodes.push(node); return node;
  } }); }); await settle();
}
beforeEach(() => {
  tree = null; jobs = [defaultJob('First'), defaultJob('Second', { status: 'in-progress' })]; positions = [{ memberId: 'member', name: 'On-duty technician', lat: 35.2, lng: -119.2, accuracy: 10, capturedAt: new Date().toISOString(), state: 'live' }];
  requests = []; markerRows = []; mapRows = []; imports = []; responder = resultFor; nodes = []; keyListeners = new Set(); focusCalls = []; extraDialogs = [];
  globalThis.document = { visibilityState: 'visible', body: { style: { overflow: 'auto' } }, activeElement: null,
    querySelectorAll: () => [...nodes.filter(node => node.props.role === 'dialog').slice(-1), ...extraDialogs] };
  globalThis.window = { addEventListener: (event, listener) => { assert.equal(event, 'keydown'); keyListeners.add(listener); }, removeEventListener: (_event, listener) => keyListeners.delete(listener) };
});
afterEach(async () => { if (tree) await act(async () => tree.unmount()); assert.equal(keyListeners.size, 0); assert.equal(document.body.style.overflow, 'auto'); delete globalThis.document; delete globalThis.window; });

test('Show dispatch map locates two jobs, fits all pins, aligns count and never repeats lookup on unchanged refresh', async () => {
  await render(); assert.equal(requests.length, 0); assert.equal(imports.length, 0);
  const count = tree.root.findAll(node => node.type === 'span' && text(node) === '2 jobs · 0 unassigned')[0];
  assert.match(count.parent.props.className, /items-center/); assert.match(count.props.className, /whitespace-nowrap/);
  await press('Show dispatch map'); assert.equal(requests.length, 1); assert.equal(mappedJobs().length, 2);
  assert.ok(mapRows[0].fits.at(-1).every(point => point.lat >= 35 && point.lat < 36)); assert.match(content(), /2 of 2 jobs mapped/);
  assert.equal(buttons('Locate next 25 service addresses').length, 0); assert.equal(markerRows.filter(marker => marker.map && marker.content.glyph === 'T').length, 1);
  const fits = mapRows[0].fits.length; jobs = jobs.map(row => ({ ...row, status: 'completed' })); await press('Refresh');
  assert.equal(requests.length, 1); assert.equal(mapRows[0].fits.length, fits); assert.equal(mappedJobs().length, 2); assert.ok(mappedJobs().every(marker => marker.title.endsWith('completed')));
});

test('jobs with real coordinates render immediately without a Routes call', async () => {
  jobs = [defaultJob('Mapped', { latitude: 35.4, longitude: -119.4 })];
  await render(); await press('Show dispatch map'); assert.equal(requests.length, 0); assert.ok(!imports.includes('routes'));
  assert.deepEqual(mappedJobs()[0].position, { lat: 35.4, lng: -119.4 });
});

test('one address can use a real shared team position as its routing anchor', async () => {
  jobs = [defaultJob('Single')];
  await render(); await press('Show dispatch map'); assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].origin, { lat: 35.2, lng: -119.2 }); assert.equal(requests[0].destination, 'Single Field Road, Bakersfield, CA');
  assert.equal(mappedJobs().length, 1);
});

test('unresolved single-address maps show an explicit retry and never invent a marker', async () => {
  jobs = [defaultJob('Single')]; positions = []; responder = async () => ({ routes: [] });
  await render(); await press('Show dispatch map'); assert.equal(requests.length, 1); assert.equal(mappedJobs().length, 0);
  assert.match(content(), /could not be located/); assert.ok(buttons('Retry unresolved addresses')[0]);
  await press('Refresh'); assert.equal(requests.length, 1);
  responder = async () => ({ routes: [{ legs: [], path: [{ lat: 35.4, lng: -119.4 }] }] });
  await press('Retry unresolved addresses'); assert.equal(requests.length, 2); assert.equal(mappedJobs().length, 1); assert.equal(buttons('Retry unresolved addresses').length, 0);
});

test('an unmounted dispatch map ignores a late paid lookup response', async () => {
  let resolve; responder = () => new Promise(done => { resolve = done; });
  await render(); await press('Show dispatch map'); assert.equal(requests.length, 1); assert.ok(resolve);
  const fits = mapRows[0].fits.length; await act(async () => tree.unmount()); tree = null;
  await act(async () => resolve(resultFor(requests[0]))); await settle();
  assert.equal(mapRows[0].fits.length, fits); assert.ok(markerRows.every(marker => marker.map === null));
});

test('job details open immediately in a scrolling drawer, preserve photos and restore focus/body scroll', async () => {
  await render(); await press('Show detailed cards'); const trigger = { isConnected: true, focus: options => { focusCalls.push(['trigger', options]); } };
  await press('First · Inspection', { currentTarget: trigger }); assert.equal(dialogs().length, 1);
  assert.equal(document.body.style.overflow, 'hidden'); assert.match(dialogs()[0].props.className, /w-full/);
  assert.ok(dialogs()[0].findAll(node => typeof node.props.className === 'string' && node.props.className.includes('overflow-y-auto')).length, 'drawer body scrolls beneath the fixed header');
  assert.equal(dialogs()[0].props['aria-modal'], 'true'); assert.match(content(), /Job photos remain available/); assert.match(content(), /Appointment: 2026-11-13/);
  assert.ok(focusCalls.some(value => typeof value === 'string' && value.includes('Close')));
  for (const listener of keyListeners) await act(async () => listener({ key: 'Escape', preventDefault() {} })); await settle();
  assert.equal(dialogs().length, 0); assert.equal(document.body.style.overflow, 'auto'); assert.deepEqual(focusCalls.at(-1), ['trigger', { preventScroll: true }]);
});

test('application fullscreen keeps map markers and job details together without a second map', async () => {
  await render(); await press('Show dispatch map');
  assert.equal(mapRows.length, 1); assert.equal(mapRows[0].options.fullscreenControl, false);
  await act(async () => mappedJobs()[0].listeners.get('click')()); await settle();
  await press('Fullscreen map');
  assert.equal(dialogs().length, 1); assert.equal(dialogs()[0].props['aria-modal'], 'false');
  assert.ok(buttons('Exit fullscreen')[0]); assert.match(content(), /First · Inspection/);
  await act(async () => mappedJobs()[1].listeners.get('click')()); await settle();
  assert.match(content(), /Second · Inspection/); assert.equal(mapRows.length, 1);
  await press('× Close'); assert.equal(dialogs().length, 0); assert.ok(buttons('Exit fullscreen')[0]);
  await press('Exit fullscreen'); assert.equal(buttons('Exit fullscreen').length, 0); assert.equal(mapRows.length, 1);
});

test('map marker opens the same drawer; backdrop closes it and nested confirmation owns Escape', async () => {
  await render(); await press('Show dispatch map'); const marker = mappedJobs()[0];
  await act(async () => marker.listeners.get('click')()); await settle(); assert.equal(dialogs().length, 1);
  extraDialogs = [{ otherConfirmation: true }];
  for (const listener of keyListeners) await act(async () => listener({ key: 'Escape', preventDefault() {} })); assert.equal(dialogs().length, 1);
  extraDialogs = [];
  const backdrop = tree.root.findByProps({ 'data-testid': 'job-details-backdrop' }); const target = {};
  await act(async () => backdrop.props.onMouseDown({ target, currentTarget: target })); await settle();
  assert.equal(dialogs().length, 0); assert.ok(focusCalls.includes('marker')); assert.equal(document.body.style.overflow, 'auto');
});
