const { test, before, afterEach } = require('node:test');
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const mobile = createRequire(path.resolve(__dirname,'../routeLogisticsMobile/package.json')), web = createRequire(path.resolve(__dirname,'../routeLogisticsWeb/package.json'));
const React = mobile('react'), { create, act } = mobile('react-test-renderer'), { transformSync } = web('esbuild');
const {selectControlMock}=require('./support/workspaceQueryMock.cjs');
global.IS_REACT_ACT_ENVIRONMENT = true;
let tree, env;
let calendarDate, legacyCustomer;
before(async () => {
  calendarDate = await import(pathToFileURL(path.resolve(__dirname, '../routeLogisticsWeb/src/utils/calendarDate.js')).href);
  legacyCustomer = await import(pathToFileURL(path.resolve(__dirname, '../routeLogisticsWeb/src/utils/legacyCustomer.js')).href);
});
const settle = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return {promise,resolve}; };
const hasDirty = scope => [...env.dirty.values()].some(entry=>entry.dirty&&(scope===undefined||entry.scope===scope));
const confirmDiscard = async scope => { if (!hasDirty(scope)) return true; env.confirmCalls++; return env.allowDiscard; };
function useGuard(dirty,{scope}={}) { const key = React.useRef(Symbol()); React.useEffect(() => { const id=key.current; env.dirty.set(id,{dirty,scope}); return () => env.dirty.delete(id); },[dirty,scope]); return {confirmDiscard:scope===undefined?confirmDiscard:()=>confirmDiscard(scope)}; }
function ChildDraft({job,initialMemberId,initialDate}) { const name=job?'Service draft '+job.id:'Route draft '+initialMemberId+':'+initialDate; const [value,setValue]=React.useState('');useGuard(!!value,{scope:job?`job:${job.id}`:'route-planner'});return React.createElement('input',{'aria-label':name,value,onChange:event=>setValue(event.target.value)}); }
function JobEditorProbe(props){const[draft,setDraft]=React.useState('Open editor input');env.editor=props;return React.createElement('section',{'aria-label':'Scheduling editor probe'},React.createElement('input',{'aria-label':'Still-open scheduling draft',value:draft,onChange:event=>setDraft(event.target.value)}));}
function reset(kind) {
  env={kind,dirty:new Map(),allowDiscard:true,confirmCalls:0,actionConfirms:0,actionConfirm:true,calls:[],toasts:[],failSave:false,throwSave:false,saved:false,failListAfterSave:false,savePending:null,foreignDialog:false,jobs:[{id:'job-1',customerName:'First customer',serviceType:'Pest service',status:'scheduled',date:'2026-11-14',createdAt:'2026-11-14T09:00:00Z',time:'09:00',address:'First address',companyId:'company-1'},{id:'job-2',customerName:'Second customer',serviceType:'Inspection',status:'scheduled',date:'2026-11-14',createdAt:'2026-11-14T09:00:00Z',time:'10:00',address:'Second address',companyId:'company-1'}]};
  global.window=new EventTarget(); global.document={body:{style:{overflow:'auto'}},activeElement:null,visibilityState:'visible',querySelectorAll:()=>env.foreignDialog?[{}]:[]};
}
const service = {
  getJobs:async()=>({success:true,jobs:env.jobs}),getJobStats:async()=>({success:true,stats:{}}),
  getJob:async id=>({success:true,job:env.jobs.find(job=>job.id===id)}),
  updateJobStatus:async(id,status,data)=>{env.calls.push({name:'status',id,status,data});if(env.savePending)await env.savePending.promise;if(env.throwSave)throw Error('Status request failed.');if(env.failSave)return{success:false,error:'Status could not be saved.'};return{success:true,job:{...env.jobs.find(job=>job.id===id),...data}};},
  cancelJob:async(id,reason,expectedVersion)=>{env.calls.push({name:'cancel',id,reason,expectedVersion});if(env.savePending)await env.savePending.promise;if(env.failSave)return{success:false,error:'Cancellation could not be saved.'};return{success:true,job:{...env.jobs.find(job=>job.id===id),status:'cancelled',cancellationReason:reason}};},
};
function useScopedQuery(key,loader,{enabled=true}={}){
  const id=JSON.stringify(key),[state,setState]=React.useState({id,data:undefined,error:null});
  const fetch=async()=>{try{const data=await loader();if(data?.success===false)throw Error(data.error||'Read failed.');setState({id,data,error:null});return{data};}catch(error){setState(previous=>({...previous,id,error}));return{error};}};
  React.useEffect(()=>{if(enabled)fetch();},[id,enabled]);
  return{scopeId:'test-workspace',readable:true,canRead:true,data:state.id===id?state.data:undefined,error:state.id===id?state.error:null,isLoading:enabled&&state.id===id&&!state.data&&!state.error,isFetching:false,
    refetch:fetch,invalidate:async()=>{},setData:updater=>setState(previous=>({...previous,id,data:typeof updater==='function'?updater(previous.data):updater}))};
}
const mock = name => {
  if (name.endsWith('/useMapWorkspace')) return { useMapWorkspace: () => ({ height: 450, listOpen: true, resize() {}, toggleList() {}, reset() {} }) };
  if (name.endsWith('/MapResizeHandle')) return { __esModule: true, default: () => null };
  if (name.endsWith('/NoteVisibilityBadge')) return { __esModule: true, default: ({ audience }) => React.createElement('span', { 'aria-label': audience === 'management' ? 'Management only' : audience === 'customer' ? 'Customer-facing' : 'Internal — management and assigned technicians' }) };
  if(name==='react')return React;
  if(name.endsWith('/AppointmentKindBadge'))return{__esModule:true,default:()=>null};
  if(name.endsWith('/JobStatusBadge'))return{__esModule:true,default:({status})=>React.createElement('span',null,status)};
  if(name.endsWith('/hooks/useScopedScreenPreferences'))return{useScopedScreenPreferences:(_scope,_screen,defaults)=>{const[value,setValue]=React.useState(defaults);return[value,patch=>setValue(previous=>({...previous,...patch})),()=>setValue(defaults)];}};
  if(name.endsWith('/utils/quarterHours'))return{isQuarterHour:value=>/^\d\d:(00|15|30|45)$/.test(value),quarterHourOptions:()=>[],formatClockTime:value=>value};
  if(name.endsWith('/appointmentKind'))return{isEstimateVisit:job=>job?.appointmentKind==='estimate_visit',estimateOutcomeLabel:()=>'',estimateOutcomes:[]};
  if(name.endsWith('/components/JobWorkDetails'))return{__esModule:true,default:compile('components/JobWorkDetails.jsx')};
  if(name==='react-hot-toast')return{__esModule:true,default:{success:message=>env.toasts.push({kind:'success',message}),error:message=>env.toasts.push({kind:'error',message})}};
  if(name.endsWith('/hooks/useUnsavedChanges'))return{useUnsavedChanges:useGuard,useConfirmUnsavedChanges:()=>confirmDiscard};
  if(name.endsWith('/hooks/useWorkspaceQuery'))return{useWorkspaceQuery:useScopedQuery,useInvalidateWorkspace:()=>async prefixes=>env.calls.push({name:'invalidate',prefixes})};
  if(name.endsWith('/contexts/AuthContext'))return{useAuth:()=>({currentUser:{uid:'owner-1',displayName:'Owner'},company:{id:'company-1',name:'Company'},role:'owner',can:()=>true})};
  if(name.endsWith('/services/tenancy'))return{canManage:()=>true,can:()=>true};
  if(name.endsWith('/services/jobManagementService'))return{__esModule:true,default:service};
  if(name.endsWith('/services/customerService'))return{__esModule:true,default:{getCustomers:async()=>({success:true,customers:[]})}};
  if(name.endsWith('/services/invoiceService'))return{createInvoiceFromJob:async()=>({success:true,id:'invoice-1'})};
  if(name.endsWith('/components/ConfirmProvider'))return{useConfirm:()=>async()=>{env.actionConfirms++;return env.actionConfirm;}};
  if(name.endsWith('/components/ThemedSelect'))return{__esModule:true,default:props=>React.createElement('select',{'aria-label':props.label,value:props.value,disabled:props.disabled,onChange:event=>props.onChange(event.target.value)},(props.options||[]).map(option=>React.createElement('option',{key:option.value,value:option.value},option.label)))};
  if(name.endsWith('/SelectControl'))return{__esModule:true,default:selectControlMock(React)};
  if(name==='react-router-dom')return{useNavigate:()=>()=>{}};
  if(name==='framer-motion')return{motion:{div:({children,...props})=>React.createElement('div',props,children)}};
  if(name==='@heroicons/react/24/outline')return new Proxy({}, {get:()=>()=>null});
  if(name.endsWith('/components/ServiceChecklist')||name==='./RoutesPage')return{__esModule:true,default:ChildDraft};
  if(name.endsWith('/components/JobChangeHistory'))return{__esModule:true,default:()=>null,ModifiedBadge:()=>null};
  if(name.endsWith('/components/JobFormModal'))return{__esModule:true,default:env.kind==='warning-parent'?JobEditorProbe:()=>null};
  if(name.endsWith('/components/DispatchAppointmentChange'))return{__esModule:true,default:()=>null};
  if(name.endsWith('/utils/technicianDisplayName'))return{technicianDisplayName:(row,fallback='Technician')=>row?.name||row?.email||fallback};
  if(name.endsWith('/utils/presentation'))return{formatDuration:value=>`${value} hours`,formatCustomerPrice:value=>value==null?'—':`$${Number(value).toFixed(2)}`,formatServiceAddress:job=>job?.address||''};
  if(name.endsWith('/components/InvoiceCreationDialog'))return{__esModule:true,default:compile('components/InvoiceCreationDialog.jsx')};
  if(name.endsWith('/components/StaffAvailabilityEditor')||name.endsWith('/components/JobPhotos')||name.endsWith('/components/JobApplicationLog')||name.endsWith('/components/TeamLocationStatus')||name.endsWith('/components/OperationalAlerts'))return{__esModule:true,default:()=>null};
  if(name.endsWith('.css'))return{};
  if(name==='@syncfusion/ej2-react-schedule')return new Proxy({ScheduleComponent:props=>React.createElement('section',{'aria-label':'Calendar probe','data-event-count':props.eventSettings.dataSource.length})},{get:(target,key)=>target[key]||(()=>null)});
  if(name.endsWith('/services/serviceLogService'))return{UNITS:['fl oz','oz'],listServiceLogsForJob:async()=>env.saved&&env.failListAfterSave?{success:false,error:'List unavailable'}:{success:true,logs:[]},addServiceLog:async data=>{env.calls.push({name:'application',data});if(env.savePending)await env.savePending.promise;if(env.throwSave)throw Error('Application request failed.');if(env.failSave)return{success:false,error:'Application could not be saved.'};env.saved=true;return{success:true,id:'application-1'};}};
  if(name.endsWith('/services/workspaceApi'))return{readWorkspace:async()=>({jobs:env.jobs,hasMore:false}),callWorkspace:async(name,data)=>{env.calls.push({name,data});if(name==='rlGetRoutingTeam')return{team:[{id:'tech-1',name:'First tech'},{id:'tech-2',name:'Second tech'}]};if(name==='rlGetTeamLocations')return{locations:[],roster:[],policy:{intervalMinutes:3,freshAfterSeconds:300}};if(name==='rlJobVisit')return{events:[]};if(name==='rlManageJob')return{};throw Error('Unexpected workspace operation');}};
  if(name.endsWith('/services/maps'))return{loadMaps:async()=>{throw Error('Maps should not be requested in these tests');}};
  if(name.endsWith('/utils/dispatch'))return{STATUS_COLORS:{scheduled:'blue',completed:'green'},scheduleWarning:()=>'',jobPosition:job=>job.location||null,jobAddress:job=>job.address||''};
  if(name.endsWith('/utils/jobExceptions'))return require('../functions/shared/jobExceptions');
  if(name.endsWith('/utils/calendarDate'))return calendarDate;
  if(name.endsWith('/utils/jobSummary')){const module={exports:{}};new Function('require','module','exports',transformSync(fs.readFileSync(path.resolve(__dirname,'../routeLogisticsWeb/src/utils/jobSummary.js'),'utf8'),{format:'cjs'}).code)(mock,module,module.exports);return module.exports;}
  if(name.endsWith('/utils/jobSort')){const module={exports:{}};new Function('module','exports',transformSync(fs.readFileSync(path.resolve(__dirname,'../routeLogisticsWeb/src/utils/jobSort.js'),'utf8'),{format:'cjs'}).code)(module,module.exports);return module.exports;}
  if(name.endsWith('/services/workspaceQueryPolicy'))return{workspaceAccessError:error=>['permission-denied','unauthenticated','not-found'].includes(String(error?.code||'').replace(/^functions\//,''))};
  if(name.endsWith('/utils/legacyCustomer'))return legacyCustomer;
  if(name.endsWith('/utils/routePlanning'))return{googleNavigation:()=> 'https://example.invalid'};
  if(name.endsWith('/utils/workLocations'))return{LOCATION_LABELS:{},locationState:()=>'',nearestOnDuty:()=>[],currentOperationalPositions:()=>[]};
  if(name.endsWith('/utils/dispatchMap'))return{addressKey:value=>String(value),mapPoint:()=>null,createDispatchAddressResolver:()=>({snapshot:()=>({pending:0,failed:0})})};
  if(name.endsWith('/components/PropertyProfile'))return{__esModule:true,default:()=>null};
  throw Error('Unexpected dependency '+name);
};
function compile(relative) { const result={exports:{}};new Function('React','require','module','exports',transformSync(fs.readFileSync(path.resolve(__dirname,'../routeLogisticsWeb/src',relative),'utf8'),{loader:'jsx',format:'cjs'}).code)(React,mock,result,result.exports);return result.exports.default; }
async function render(relative,props={}) { const Page=compile(relative);await act(async()=>{tree=create(React.createElement(Page,props),{createNodeMock:()=>({focus(){},contains:()=>false,querySelectorAll:()=>[],isConnected:true})});});await act(settle); }
const button=label=>tree.root.findAll(node=>node.type==='button'&&(node.children.join('')===label||node.props['aria-label']===label))[0];
const click=async label=>{assert.ok(button(label), `Missing ${label}; buttons: ${tree.root.findAll(node=>node.type==='button').map(node=>node.children.join('')).join(' | ')}`);await act(async()=>button(label).props.onClick());await act(settle);};
const input=label=>tree.root.findByProps({'aria-label':label});
const change=async(label,value)=>{await act(async()=>input(label).props.onChange({target:{value}}));};
const dialog=label=>tree.root.findAll(node=>node.props.role==='dialog'&&(!label||node.props['aria-label']===label))[0];
const escape=async()=>{const event=new Event('keydown',{cancelable:true});event.key='Escape';await act(async()=>window.dispatchEvent(event));await act(settle);};
const firstJobAction=title=>{const row=tree.root.findAll(node=>node.type==='tr'&&node.findAll(child=>child.type==='button'&&child.props['aria-label']==='View job details for First customer · Pest service').length)[0];return row?.findAll(node=>node.type==='button'&&node.props.title===title)[0];};
const view=async()=>{await act(async()=>firstJobAction('View Job').props.onClick());await act(settle);};
const openStatus=async()=>{await act(async()=>firstJobAction('Update Status').props.onClick());await act(settle);};
afterEach(async()=>{if(tree)await act(async()=>tree.unmount());tree=null;delete global.window;delete global.document;});

test('application record tracks actual changes, guards Cancel and disables unchanged Save',async()=>{
  reset('application');await render('components/JobApplicationLog.jsx',{job:env.jobs[0]});await click('Record application');assert.equal(button('Save record').props.disabled,true);
  const product=()=>tree.root.findAll(node=>node.type==='label'&&node.children[0]==='Product *')[0].findByType('input');
  await act(async()=>product().props.onChange({target:{value:'Product'}}));assert.equal(button('Save record').props.disabled,false);
  env.allowDiscard=false;await click('Cancel');assert.ok(button('Save record'));assert.equal(product().props.value,'Product');
  await act(async()=>product().props.onChange({target:{value:''}}));assert.equal(button('Save record').props.disabled,true);env.allowDiscard=true;await click('Cancel');assert.ok(button('Record application'));
});

async function applicationValues() {for(const [label,value]of[['Product *','Bait'],['Amount used *','1'],['Target pest *','Ants']])await act(async()=>tree.root.findAll(node=>node.type==='label'&&node.children[0]===label)[0].findByType('input').props.onChange({target:{value}}));}
test('application failure retains edits and concurrent Save taps submit once',async()=>{
  reset('application');await render('components/JobApplicationLog.jsx',{job:env.jobs[0]});await click('Record application');await applicationValues();env.failSave=true;
  await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));assert.equal(env.toasts.at(-1).kind,'error');assert.ok(button('Save record'));assert.ok(hasDirty());
  env.failSave=false;env.savePending=deferred();const submit=tree.root.findByType('form').props.onSubmit;let pending;await act(async()=>{pending=submit({preventDefault(){}});submit({preventDefault(){}});});assert.equal(env.calls.filter(row=>row.name==='application').length,2);
  await act(async()=>{env.savePending.resolve();await pending;});assert.ok(button('Record application'));assert.equal(env.toasts.at(-1).kind,'success');assert.equal(hasDirty(),false);
});

test('application thrown errors remain retryable and list-refresh failure does not misreport a successful save',async()=>{
  reset('application');await render('components/JobApplicationLog.jsx',{job:env.jobs[0]});await click('Record application');await applicationValues();env.throwSave=true;
  await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));assert.match(env.toasts.at(-1).message,/Application request failed/);assert.ok(button('Save record'));
  env.throwSave=false;env.failListAfterSave=true;await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));assert.equal(env.toasts.at(-1).kind,'success');assert.match(JSON.stringify(tree.toJSON()),/Application recorded, but the list could not refresh/);
});

test('job details Close and status transition retain dirty child answers when cancelled',async()=>{
  reset('jobs');await render('pages/JobManagementPage.jsx');await view();await change('Service draft job-1','Unsaved answers');env.allowDiscard=false;
  await click('Close');assert.ok(dialog('Job Details'));assert.equal(input('Service draft job-1').props.value,'Unsaved answers');await click('Update Status');assert.ok(dialog('Job Details'));assert.equal(dialog('Update Job Status'),undefined);
  env.allowDiscard=true;await click('Update Status');assert.ok(dialog('Update Job Status'));assert.equal(button('Update Status').props.disabled,true);
});

test('status draft disables unchanged Update and warns on Cancel or Escape until reverted',async()=>{
  reset('jobs');await render('pages/JobManagementPage.jsx');await openStatus();assert.equal(button('Update Status').props.disabled,true);
  const status=()=>dialog('Update Job Status').findByType('select');await act(async()=>status().props.onChange({target:{value:'completed'}}));assert.equal(button('Update Status').props.disabled,false);
  env.allowDiscard=false;await click('Cancel');assert.ok(dialog('Update Job Status'));await escape();assert.ok(dialog('Update Job Status'));
  await act(async()=>status().props.onChange({target:{value:'scheduled'}}));assert.equal(button('Update Status').props.disabled,true);await click('Cancel');assert.equal(dialog('Update Job Status'),undefined);
});

test('status save failure preserves draft, and double Update submits only once',async()=>{
  reset('jobs');await render('pages/JobManagementPage.jsx');await openStatus();await act(async()=>dialog('Update Job Status').findByType('select').props.onChange({target:{value:'completed'}}));env.failSave=true;await click('Update Status');assert.ok(dialog('Update Job Status'));assert.equal(env.toasts.at(-1).kind,'error');
  env.failSave=false;env.savePending=deferred();const handler=button('Update Status').props.onClick;let pending;await act(async()=>{pending=handler();handler();});assert.equal(env.calls.filter(row=>row.name==='status').length,2);
  await act(async()=>{env.savePending.resolve();await pending;});assert.equal(dialog('Update Job Status'),undefined);assert.equal(env.toasts.at(-1).kind,'success');assert.equal(hasDirty(),false);
});

test('status dialog cancels eligible work through the audited cancellation operation',async()=>{
  reset('jobs');await render('pages/JobManagementPage.jsx');await openStatus();
  const status=dialog('Update Job Status').findByType('select');assert.equal(status.findAllByType('option').find(option=>option.props.value==='cancelled').props.disabled,false);
  await act(async()=>status.props.onChange({target:{value:'cancelled'}}));
  const reason=dialog('Update Job Status').findByType('textarea');await act(async()=>reason.props.onChange({target:{value:'Customer requested a different day'}}));
  env.actionConfirm=false;await click('Cancel appointment');assert.equal(env.calls.filter(row=>row.name==='cancel').length,0);assert.ok(dialog('Update Job Status'));
  env.actionConfirm=true;env.failSave=true;await click('Cancel appointment');assert.equal(env.toasts.at(-1).kind,'error');assert.ok(dialog('Update Job Status'));
  env.failSave=false;env.savePending=deferred();const submit=button('Cancel appointment').props.onClick;let pending;await act(async()=>{pending=submit();submit();});assert.equal(env.calls.filter(row=>row.name==='cancel').length,2);
  await act(async()=>{env.savePending.resolve();await pending;});assert.equal(dialog('Update Job Status'),undefined);assert.equal(env.toasts.at(-1).message,'Appointment cancelled');
  assert.equal(env.calls.at(-2).reason,'Customer requested a different day');assert.equal(env.calls.filter(row=>row.name==='status').length,0);
});

test('status dialog explains that an in-progress job cannot be cancelled',async()=>{
  reset('jobs');env.jobs[0].status='in-progress';await render('pages/JobManagementPage.jsx');await openStatus();
  const option=dialog('Update Job Status').findByType('select').findAllByType('option').find(row=>row.props.value==='cancelled');
  assert.equal(option.props.disabled,true);assert.match(JSON.stringify(tree.toJSON()),/in-progress or completed appointment cannot be cancelled/);
});

test('dispatch drawer Close, backdrop and Escape cannot silently remove dirty service answers',async()=>{
  reset('dispatch');await render('pages/DispatchPage.jsx');await click('Show detailed cards');await act(async()=>button('First customer · Pest service').props.onClick({currentTarget:{focus(){},isConnected:true}}));await act(settle);await click('Service');await change('Service draft job-1','Unsaved answers');env.allowDiscard=false;
  await click('Close details');assert.ok(input('Service draft job-1'));assert.equal(document.body.style.overflow,'hidden');await escape();assert.ok(input('Service draft job-1'));
  const backdrop=tree.root.findByProps({'data-testid':'job-details-backdrop'});const target={};await act(async()=>backdrop.props.onMouseDown({target,currentTarget:target}));await act(settle);assert.ok(input('Service draft job-1'));
  const prior=env.confirmCalls;env.foreignDialog=true;await escape();assert.equal(env.confirmCalls,prior);env.foreignDialog=false;env.allowDiscard=true;await click('Close details');assert.equal(tree.root.findAll(node=>node.props['aria-label']==='Service draft job-1').length,0);assert.equal(document.body.style.overflow,'auto');
});

test('dispatch route remains mounted during read-only job viewing and dirty route resets are guarded',async()=>{
  reset('dispatch');await render('pages/DispatchPage.jsx');await click('Show detailed cards');await act(async()=>tree.root.findAll(node=>node.type==='button'&&node.children.join('')==='Open daily route')[0].props.onClick());await act(settle);
  const route=tree.root.findAll(node=>node.type==='input'&&String(node.props['aria-label']).startsWith('Route draft'))[0];await act(async()=>route.props.onChange({target:{value:'Edited route'}}));const name=route.props['aria-label'];env.allowDiscard=false;
  await act(async()=>button('First customer · Pest service').props.onClick({currentTarget:{focus(){},isConnected:true}}));await act(settle);assert.equal(env.confirmCalls,0);assert.equal(input(name).props.value,'Edited route');
  await click('Close details');assert.equal(env.confirmCalls,0);assert.equal(input(name).props.value,'Edited route');
  await click('Close route planner');assert.equal(input(name).props.value,'Edited route');const date=tree.root.findAll(node=>node.type==='input'&&node.props.type==='date')[0];const originalDate=date.props.value, attemptedDate=originalDate==='2026-11-15'?'2026-11-16':'2026-11-15';await act(async()=>date.props.onChange({target:{value:attemptedDate}}));assert.equal(date.props.value,originalDate);assert.equal(input(name).props.value,'Edited route');
});

const openNewJob=async()=>{const action=tree.root.findAll(node=>node.type==='button'&&node.children.some(child=>typeof child==='string'&&child.trim()==='New Job'))[0];assert.ok(action,'New Job action');await act(async()=>action.props.onClick());await act(settle);};
test('Jobs refreshes its list after a warning save without closing or remounting the open create editor',async()=>{
  reset('warning-parent');await render('pages/JobManagementPage.jsx');await openNewJob();await change('Still-open scheduling draft','Keep this editor after the save');
  const saved={...env.jobs[0],id:'warning-created-job',serviceType:'Warning-saved service',updatedAt:'new-revision'};
  await act(async()=>env.editor.onCreated(saved,{keepOpen:true}));await act(settle);
  assert.equal(input('Still-open scheduling draft').props.value,'Keep this editor after the save');assert.match(JSON.stringify(tree.toJSON()),/Warning-saved service/);assert.ok(env.calls.some(row=>row.name==='invalidate'));
  await act(async()=>env.editor.onCreated({...saved,updatedAt:'corrected-revision'},{keepOpen:false}));await act(settle);
  assert.equal(tree.root.findAllByProps({'aria-label':'Scheduling editor probe'}).length,0);
});

test('Jobs preserves an existing editor and updates its list while an address warning remains',async()=>{
  reset('warning-parent');await render('pages/JobManagementPage.jsx');
  await act(async()=>firstJobAction('Edit Job').props.onClick());await act(settle);await change('Still-open scheduling draft','Keep edited address context');
  const saved={...env.jobs[0],address:'Saved warning address',updatedAt:'server-latest'};await act(async()=>env.editor.onCreated(saved,{keepOpen:true}));await act(settle);
  assert.equal(input('Still-open scheduling draft').props.value,'Keep edited address context');assert.equal(env.editor.job.id,saved.id);assert.match(JSON.stringify(tree.toJSON()),/Saved warning address/);
  await act(async()=>env.editor.onClose());assert.equal(tree.root.findAllByProps({'aria-label':'Scheduling editor probe'}).length,0);
});

test('Calendar keeps its new-job editor mounted on warning saves and closes it after an ordinary successful correction',async()=>{
  reset('warning-parent');await render('pages/CalendarPage.jsx');await openNewJob();await change('Still-open scheduling draft','Keep calendar editor state');
  await act(async()=>env.editor.onCreated({...env.jobs[0],id:'calendar-warning-job'},{keepOpen:true}));await act(settle);
  assert.equal(input('Still-open scheduling draft').props.value,'Keep calendar editor state');assert.ok(env.calls.some(row=>row.name==='invalidate'));
  await act(async()=>env.editor.onCreated({...env.jobs[0],id:'calendar-warning-job'},{keepOpen:false}));await act(settle);assert.equal(tree.root.findAllByProps({'aria-label':'Scheduling editor probe'}).length,0);
});
