const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const babel = require('@babel/core');
const root = path.resolve(__dirname, '../..');

function fixture() {
  const storage = new Map(), files = new Map(), unreadable = new Set(), copies = [], calls = [], operations = new Map(), visitOperations=new Map(), modules = new Map(), remotePhotos = [];
  let documentDirectory = 'file:///documents/';
  let online = true, netOverride = null, nextId = 0, syncError = null, photoError = null, proposalError = null, hold = null, storageError = null, storageReadHold=null, onDuty = true, serviceResult = {status:'synced',version:1}, serviceView = { form: null, reports: [] };
  const claims = { companyId: 'acme', role: 'technician', membershipId: 'member' };
  const auth = { currentUser: { uid: 'tech', emailVerified: true }, app: { options: { projectId: 'mi-factotum-field-service' } } };
  const job = { id: 'job', companyId: 'acme', assignedTo: 'member', status: 'in-progress', updatedAt: '2026-11-13T10:00:00.000Z' };
  const compatibleState=()=>({customerId:job.customerId??null,serviceType:job.serviceType??job.serviceName??null,serviceCategory:job.serviceCategory??null,servicePropertyId:job.servicePropertyId??null,date:job.date??null,time:job.time??null,windowStart:job.windowStart??null,windowEnd:job.windowEnd??null,duration:job.estimatedDuration??job.duration??null,address:typeof job.address==='string'?job.address:null,city:job.city??null,state:job.state??null,zipCode:job.zipCode??job.postalCode??null,appointmentKind:job.appointmentKind??null});
  const assertAccess = () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified || !['technician','manager','admin','owner'].includes(claims.role)) throw Object.assign(new Error('Active verified membership required.'), { code: 'functions/permission-denied' });
    if (job.companyId !== claims.companyId || (claims.role === 'technician' && job.assignedTo !== claims.membershipId)) throw Object.assign(new Error('This job is no longer assigned to your workspace.'), { code: 'functions/permission-denied' });
  };
  const workspace = {
    readWorkspace: async (resource, data) => { assert.ok(['jobs','photos'].includes(resource)); assert.equal(resource === 'jobs' ? data.id : data.jobId, job.id); assertAccess(); return resource === 'photos' ? { photos: [...remotePhotos] } : { job: { ...job } }; },
    callWorkspace: async (name, data) => { calls.push({ name, ...data }); if(name==='rlApplyJobOperation') return applyJob(data); assertAccess(); if (syncError) throw syncError; if (name === 'rlJobPhoto' && photoError) throw photoError; if (name === 'rlPropertyProfile' && proposalError) throw proposalError;
      if (name === 'rlServiceForms' && data.action === 'read') return structuredClone(serviceView);
      if (name === 'rlJobPhoto' && data.action === 'upload') { const id = `tech_${data.operationId}`; if (!remotePhotos.some(photo => photo.id === id)) remotePhotos.push({ id, jobId: data.jobId }); return { status: 'synced' }; }
      if(name==='rlJobVisit'){
        if(visitOperations.has(data.operationId))return visitOperations.get(data.operationId);
        if(['completed','cancelled','canceled'].includes(job.status))throw Object.assign(new Error('This job is closed.'),{code:'functions/failed-precondition'});
        if(data.expectedAssignee!==job.assignedTo||data.expectedVersion!==job.updatedAt&&(data.allowCompatibleRevision!==true||JSON.stringify(data.expectedJobState)!==JSON.stringify(compatibleState())))return{status:'conflict',version:job.updatedAt,server:{status:job.status}};
        const version=new Date(Date.parse(job.updatedAt)+1).toISOString(),event={id:`server-${data.operationId}`,jobId:data.jobId,type:data.type,note:data.note,source:data.latitude==null?'manual':'manual-gps',occurredAt:data.occurredAt,recordedAt:new Date().toISOString(),capturedAt:data.capturedAt};
        const reconciled=data.expectedVersion!==job.updatedAt;job.updatedAt=version;const result={status:'synced',version,event,reconciled};visitOperations.set(data.operationId,result);return result;
      }
      return name==='rlServiceForms'?serviceResult:{ status: 'synced' }; },
  };
  async function applyJob(data) {
    if (hold) await hold;
    assertAccess(); if (!onDuty && claims.role === 'technician') throw Object.assign(new Error('Start your work shift before changing this job.'), { code: 'functions/failed-precondition', details: { reason: 'shift-required' } }); if (syncError) throw syncError;
    if (operations.has(data.operationId)) return operations.get(data.operationId);
    if (job.updatedAt !== data.expectedVersion) return { status: 'conflict', version: job.updatedAt, server: { status: job.status } };
    Object.assign(job, data.patch, { updatedAt: new Date(Date.parse(job.updatedAt) + 1000).toISOString() });
    const result = { status: 'synced', version: job.updatedAt }; operations.set(data.operationId, result); return result;
  }
  function load(relative) {
    const filename = path.resolve(root, relative);
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} }; modules.set(filename, module);
    const localRequire = createRequire(filename);
    const mockRequire = name => {
      if (name === './workspaceApi') return workspace;
      if (name === '@react-native-async-storage/async-storage') return {
        getItem: async key => {if(storageReadHold)await storageReadHold;return storage.get(key) || null;},
        setItem: async (key, value) => { if (storageError) throw storageError; storage.set(key, value); },
        getAllKeys: async () => [...storage.keys()], multiRemove: async keys => keys.forEach(key => storage.delete(key)),
      };
      if (name === '@react-native-community/netinfo') return { fetch: async () => netOverride || ({ isConnected: online, isInternetReachable: online }) };
      if (name === 'expo-crypto') return { randomUUID: () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, '0')}` };
      if (name === 'expo-file-system/legacy') return { get documentDirectory(){return documentDirectory;}, EncodingType:{Base64:'base64'}, makeDirectoryAsync: async () => {},
        copyAsync: async data => { copies.push(data); files.set(data.to, files.get(data.from) || 'base64'); },
        getInfoAsync: async uri => ({ exists: files.has(uri), isDirectory: false }),
        readAsStringAsync: async uri => { if (!files.has(uri) || unreadable.has(uri)) throw new Error('File is not readable'); return files.get(uri); },
        deleteAsync: async uri => { files.delete(uri); } };
      if (name === '../constants/firebase') return { auth, functions: {} };
      if (name === 'react-native') return { AppState: { currentState: 'active' } };
      if (name === './tenancy') return { getClaims: () => claims, requireWorkspace: () => { if (!auth.currentUser || !claims.companyId) throw new Error('Accept your company invitation or refresh your workspace before continuing.'); }, tenantFields: () => ({ userId: auth.currentUser.uid, companyId: claims.companyId }) };
      if (name === 'firebase/functions') return { httpsCallable: (_functions, name) => async data => {
        calls.push({ name, ...data });
        return { data: await applyJob(data) };
      } };
      if (name.startsWith('.')) { const target = path.resolve(path.dirname(filename), name); return load(target.endsWith('.js') ? target : target + '.js'); }
      return localRequire(name);
    };
    const code = babel.transformSync(fs.readFileSync(filename, 'utf8'), { filename, configFile: false, babelrc: false, presets: [[require.resolve('babel-preset-expo'), { jsxRuntime: 'classic' }]], plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')] }).code;
    new Function('require','module','exports',code)(mockRequire, module, module.exports);
    return module.exports;
  }
  const offline = load('services/offline.js'), completion = load('services/jobCompletion.js'), estimateVisits = load('services/estimateVisitOperations.js'), timings = load('services/offlineTimings.js');
  return { ...offline, ...completion, ...estimateVisits, ...timings, job, claims, auth, files, unreadable, copies, calls, operations, visitOperations, remotePhotos, storage,
    relocateDocuments: uri => { const previous=documentDirectory; documentDirectory=uri; for(const [name,value] of [...files]) if(name.startsWith(previous)){files.delete(name);files.set(uri+name.slice(previous.length),value);} },
    restartOffline:()=>{modules.delete(path.resolve(root,'services/offline.js'));return load('services/offline.js');},
    online: value => { online = value; netOverride = null; }, network: value => { netOverride = value; }, setDuty: value => { onDuty = value; }, failSync: value => { syncError = value; }, failPhoto: value => { photoError = value; }, failProposal: value => { proposalError = value; }, holdSync: value => { hold = value; }, failStorage: value => { storageError = value; }, holdStorageRead:value=>{storageReadHold=value;},serviceResult:value=>{serviceResult=value;},serviceView:value=>{serviceView=value;} };
}

module.exports = { fixture };
