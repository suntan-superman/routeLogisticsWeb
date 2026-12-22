import SelectControl from '../components/SelectControl';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion as Motion } from 'framer-motion';
import JobManagementService from '../services/jobManagementService';
import CustomerService from '../services/customerService';
import JobFormModal from '../components/JobFormModal';
import { customerView } from '../utils/legacyCustomer';
import JobChangeHistory, { ModifiedBadge } from '../components/JobChangeHistory';
import { useConfirm } from '../components/ConfirmProvider';
import { 
  ClipboardDocumentListIcon, 
  PlusIcon,
  MagnifyingGlassIcon,
  PencilIcon,
  TrashIcon,
  EyeIcon,
  ArrowDownTrayIcon,
  FunnelIcon,
  ClockIcon,
  MapPinIcon,
  UserIcon,
  CheckCircleIcon,
  XCircleIcon
} from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import JobPhotos from '../components/JobPhotos';
import PropertyProfile from '../components/PropertyProfile';
import ServiceChecklist from '../components/ServiceChecklist';
import JobApplicationLog from '../components/JobApplicationLog';
import JobWorkDetails from '../components/JobWorkDetails';
import OperationalAlerts from '../components/OperationalAlerts';
import InvoiceCreationDialog from '../components/InvoiceCreationDialog';
import AppointmentKindBadge from '../components/AppointmentKindBadge';
import JobStatusBadge from '../components/JobStatusBadge';
import { useScopedScreenPreferences } from '../hooks/useScopedScreenPreferences';
import { isEstimateVisit, estimateOutcomes } from '../utils/appointmentKind';
import { canManage, can } from '../services/tenancy';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { formatCalendarDate } from '../utils/calendarDate';
import { useWorkspaceQuery, useInvalidateWorkspace } from '../hooks/useWorkspaceQuery';
import { summarizeJobs, inJobPeriod, calendarDay, jobDateRange } from '../utils/jobSummary';
import { workspaceAccessError } from '../services/workspaceQueryPolicy';
import { readWorkspace, callWorkspace } from '../services/workspaceApi';
import { technicianDisplayName } from '../utils/technicianDisplayName';
import { compareJobs, defaultJobSortDirection } from '../utils/jobSort';
import { deriveJobExceptions } from '../utils/jobExceptions';
import { formatCustomerPrice, formatDuration } from '../utils/presentation';
import { useAuth } from '../contexts/AuthContext';

const statusInput = job => ({ status: job?.status || '', actualWorkDone: job?.actualWorkDone || '', actualHours: String(job?.actualHours ?? ''), completionNotes: job?.completionNotes || '', cancellationReason: job?.cancellationReason || '', ...(isEstimateVisit(job) ? { estimateOutcome: job?.estimateOutcome || 'estimate_pending' } : {}) });
const EMPTY=[];
const unknownStats=Object.fromEntries(Object.keys(summarizeJobs([])).map(key=>[key,'—']));
const deniedJobRead=error=>workspaceAccessError(error)||/job not found|not assigned to your workspace|unauthorized to access this job/i.test(error?.message||'');

const JobManagementPage = () => {
  const { company } = useAuth();
  const navigate = useNavigate();
  const confirm = useConfirm();

  const handleCreateInvoice = job => {
    if (!can('invoices.manage')) return toast.error('Invoice access is required.');
    return transition(() => { setSelectedJob(job); setShowViewModal(false); setInvoiceSelection({ scopeId: jobsQuery.scopeId, jobId: job.id }); });
  };

  const jobsQuery=useWorkspaceQuery(['jobs',500],()=>JobManagementService.getJobs(500));
  const customersQuery=useWorkspaceQuery(['customers',500],()=>CustomerService.getCustomers(500));
  const rosterQuery=useWorkspaceQuery(['schedule-roster'],()=>callWorkspace('rlCheckAvailability',{action:'roster'}),{enabled:can('jobs.assign')});
  const invalidate=useInvalidateWorkspace();
  const jobs=jobsQuery.data?.jobs||EMPTY,customers=customersQuery.data?.customers||EMPTY;
  const rosterById=useMemo(()=>new Map((rosterQuery.data?.technicians||[]).map(member=>[member.id,member])),[rosterQuery.data]);
  const assignedName=useCallback(job=>job?.assignedTo?technicianDisplayName(rosterById.get(job.assignedTo)||{assignedToName:job.assignedToName},'Assigned technician'):'Unassigned',[rosterById]);
  const setJobs=updater=>jobsQuery.setData(previous=>({...previous,jobs:typeof updater==='function'?updater(previous?.jobs||[]):updater}));
  const setCustomers=updater=>customersQuery.setData(previous=>({...previous,customers:typeof updater==='function'?updater(previous?.customers||[]):updater}));
  const [newJobScope,setNewJobScope]=useState(null);
  const showNewJob=jobsQuery.readable&&!deniedJobRead(jobsQuery.error)&&newJobScope===jobsQuery.scopeId;
  const setShowNewJob=value=>setNewJobScope(value?jobsQuery.scopeId:null);
  const [saving, setIsLoading] = useState(false);
  const isLoading=saving||(jobsQuery.isLoading&&!jobsQuery.data);
  const [viewPreferences, setViewPreferences, resetViewPreferences] = useScopedScreenPreferences(jobsQuery.scopeId, 'jobs', { searchTerm: '', activeFilter: 'all', dateFilter: 'all', sortBy: 'date', sortDirection: 'desc' }, {
    activeFilter: value => ['all', 'scheduled', 'en-route', 'in-progress', 'completed', 'cancelled'].includes(value),
    dateFilter: value => ['all', 'today', 'week', 'month'].includes(value),
    sortBy: value => ['date', 'service', 'status', 'customer', 'assigned', 'cost'].includes(value),
    sortDirection: value => ['asc', 'desc'].includes(value),
  });
  const { searchTerm, activeFilter, dateFilter, sortBy, sortDirection } = viewPreferences;
  const setSearchTerm = value => setViewPreferences({ searchTerm: value });
  const setActiveFilter = value => setViewPreferences({ activeFilter: value });
  const setDateFilter = value => setViewPreferences({ dateFilter: value });
  const setSortBy = value => setViewPreferences({ sortBy: value, sortDirection: defaultJobSortDirection(value) });
  const toggleSort = value => setViewPreferences(previous => ({ sortBy: value, sortDirection: previous.sortBy === value ? previous.sortDirection === 'asc' ? 'desc' : 'asc' : defaultJobSortDirection(value) }));
  const sortHeading = (label, key) => <th scope="col" aria-sort={sortBy === key ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'} className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
    <button type="button" onClick={() => toggleSort(key)} className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded text-left hover:text-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600" aria-label={`Sort by ${label}, ${sortBy === key && sortDirection === 'asc' ? 'descending' : 'ascending'}`}>
      {label}<span aria-hidden="true" className="text-sm normal-case">{sortBy === key ? sortDirection === 'asc' ? '↑' : '↓' : '↕'}</span>
    </button>
  </th>;
  const [showViewModal, setShowViewModal] = useState(false);
  const [detailTab, setDetailTab] = useState('Overview');
  const [detailActionsOpen, setDetailActionsOpen] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [selection,setSelection]=useState(null);
  const [invoiceSelection,setInvoiceSelection]=useState(null);
  const invoiceJob=jobsQuery.readable&&!deniedJobRead(jobsQuery.error)&&invoiceSelection?.scopeId===jobsQuery.scopeId?invoiceSelection:null;
  const selectedSnapshot=jobsQuery.readable&&!deniedJobRead(jobsQuery.error)&&selection?.scopeId===jobsQuery.scopeId?selection.job:null;
  const setSelectedJob=useCallback(value=>setSelection(value?{scopeId:jobsQuery.scopeId,job:value}:null),[jobsQuery.scopeId]);
  const detailQuery=useWorkspaceQuery(['job',selectedSnapshot?.id||null],()=>JobManagementService.getJob(selectedSnapshot.id),{enabled:showViewModal&&!!selectedSnapshot});
  const selectedJob=showViewModal?(detailQuery.readable&&!deniedJobRead(detailQuery.error)?detailQuery.data?.job||jobs.find(row=>row.id===selectedSnapshot?.id)||selectedSnapshot:null):selectedSnapshot;
  const todayKey=new Date().toLocaleDateString('en-CA');
  const stats=useMemo(()=>jobsQuery.data?summarizeJobs(jobs,calendarDay(todayKey)||new Date()):unknownStats,[jobsQuery.data,jobs,todayKey]);
  const attentionFilter=new URLSearchParams(globalThis.window?.location?.search||'').get('attention');
  const validAttention=['missed','assignment','reschedule','invoice'].includes(attentionFilter)?attentionFilter:null;
  const attentionQuery=useWorkspaceQuery(['management-attention'],()=>readWorkspace('managementAttention'),{enabled:can('dispatch.manage')});
  const missedAttentionCount=attentionQuery.data?.attention?.counts?.missed||0;
  const invoiceAttentionCount=attentionQuery.data?.attention?.counts?.awaitingInvoice||0;
  const invoiceAttentionIds=useMemo(()=>new Set(attentionQuery.data?.attention?.jobIds?.awaitingInvoice||[]),[attentionQuery.data]);

  // Filter states

  // Status update form
  const [statusData, setStatusData] = useState(() => statusInput(null));
  const [statusBaseline, setStatusBaseline] = useState(null);
  const statusSaving = useRef(false), localAction = useRef(0), live = useRef(false), currentJob = useRef(null), escapeAction = useRef(null), viewPanel = useRef(null), detailScroll = useRef(null), statusPanel = useRef(null);
  useEffect(() => { setDetailTab('Overview'); setDetailActionsOpen(false); }, [selectedSnapshot?.id]);
  const selectDetailTab = name => { setDetailTab(name); setDetailActionsOpen(false); if (detailScroll.current) detailScroll.current.scrollTop = 0; };
  currentJob.current = selectedJob;
  const statusChanged = showStatusModal && JSON.stringify(statusData) !== JSON.stringify(statusBaseline);
  const { confirmDiscard } = useUnsavedChanges(statusChanged, { message: 'Your job status changes have not been saved. Leave without saving them?' });
  const transition = async action => {
    if (statusSaving.current) return;
    const ticket = ++localAction.current;
    if (await confirmDiscard() && live.current && ticket === localAction.current) action();
  };
  const resetStatus = () => { setShowStatusModal(false); setSelectedJob(null); setStatusData(statusInput(null)); setStatusBaseline(null); };
  const closeView = () => transition(() => { setShowViewModal(false); setSelectedJob(null); });
  const closeStatus = () => transition(resetStatus);
  escapeAction.current = showStatusModal ? closeStatus : showViewModal ? closeView : null;
  useEffect(() => {
    const lifecycle = localAction; live.current = true;
    const keydown = event => {
      if (event.key !== 'Escape' || event.defaultPrevented || !escapeAction.current) return;
      const panel = statusPanel.current || viewPanel.current;
      if ([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(dialog => dialog !== panel)) return;
      event.preventDefault(); escapeAction.current();
    };
    window.addEventListener('keydown', keydown);
    return () => { live.current = false; lifecycle.current++; window.removeEventListener('keydown', keydown); };
  }, []);
  const requestedJob = new URLSearchParams(globalThis.window?.location?.search || '').get('job'), openedJobLink = useRef(null);
  useEffect(() => {
    if (!requestedJob || !jobsQuery.readable || openedJobLink.current === `${jobsQuery.scopeId}:${requestedJob}`) return;
    openedJobLink.current = `${jobsQuery.scopeId}:${requestedJob}`; let current = true; const ticket = ++localAction.current;
    JobManagementService.getJob(requestedJob).then(result => { if (!current || !live.current || ticket !== localAction.current) return; if (!result.success || !result.job) { toast.error(result.error || 'This appointment is not available in your workspace.'); return; } setSelectedJob(result.job); setShowStatusModal(false); setShowEditModal(false); setShowViewModal(true);
      const browser = globalThis.window;
      if (browser?.history?.replaceState && browser.location) {
        const params = new URLSearchParams(browser.location.search || ''); params.delete('job');
        const query = params.toString(), next = `${browser.location.pathname || '/jobs'}${query ? `?${query}` : ''}${browser.location.hash || ''}`;
        browser.history.replaceState(browser.history.state, '', next);
      }
    });
    return () => { current = false; };
  }, [requestedJob, jobsQuery.scopeId, jobsQuery.readable, setSelectedJob]);

  const refreshSavedCustomer = async (saved, metadata) => {
    if (!metadata?.customerAddressUpdated || !saved?.customerId) return;
    const result = metadata.customer ? { success: true, customer: metadata.customer } : await CustomerService.getCustomer(saved.customerId);
    if (!result.success || !result.customer) { toast.error('Job and customer address saved. Refresh the page to load the updated customer address.'); return; }
    const updated = customerView(saved.customerId, result.customer);
    setCustomers(rows => rows.map(customer => customer.id === updated.id ? updated : customer));
  };

  const filteredJobs = useMemo(() => {
    const attentionKey={missed:'missed',assignment:'unassignedOrReassignment',reschedule:'rescheduleRequired',invoice:'awaitingInvoice'}[validAttention];
    const ids=attentionKey?new Set(attentionQuery.data?.attention?.jobIds?.[attentionKey]||[]):null;
    let filtered = attentionKey ? (attentionQuery.data?.jobs||[]).filter(job=>ids.has(job.id)) : [...jobs];

    // Apply search filter
    if (searchTerm) {
      filtered = filtered.filter(job => {
        const searchLower = searchTerm.toLowerCase();
        return (
          job.customerName?.toLowerCase().includes(searchLower) ||
          job.serviceType?.toLowerCase().includes(searchLower) ||
          job.address?.toLowerCase().includes(searchLower) ||
          job.notes?.toLowerCase().includes(searchLower)
        );
      });
    }

    // Apply status filter
    if (activeFilter !== 'all') {
      filtered = filtered.filter(job => job.status === activeFilter);
    }

    // Apply date filter
    if (dateFilter !== 'all' && validAttention !== 'invoice') filtered = filtered.filter(job=>inJobPeriod(job,dateFilter,calendarDay(todayKey)||new Date()));

    // Apply sorting
    filtered.sort((a, b) => compareJobs(a, b, sortBy, sortDirection, assignedName));

    return filtered;
  }, [jobs, searchTerm, activeFilter, dateFilter, sortBy, sortDirection, assignedName,todayKey,validAttention,attentionQuery.data]);

  const handleStatusUpdate = async () => {
    if (statusSaving.current || !statusChanged || !selectedJob) return;
    if (!statusData.status) {
      toast.error('Please select a status');
      return;
    }

    const submittedJob = selectedJob, submitted = { ...statusData }, cancelling = submitted.status === 'cancelled';
    if (cancelling && (!can('jobs.cancel') || !['scheduled', 'en-route'].includes(submittedJob.status))) {
      toast.error('Only a manager or owner can cancel a scheduled or en-route appointment.');
      return;
    }
    statusSaving.current = true;
    try {
      if (cancelling && !await confirm({
        title: 'Cancel this appointment?',
        message: `${submittedJob.serviceType || 'This appointment'} for ${submittedJob.customerName || 'this customer'} will be cancelled and retained in history.`,
        confirmText: 'Cancel appointment',
      })) return;
      setIsLoading(true);
      const result = cancelling
        ? await JobManagementService.cancelJob(submittedJob.id, submitted.cancellationReason.trim(), submittedJob.updatedAt)
        : await JobManagementService.updateJobStatus(submittedJob.id, submitted.status, submitted);
      if (!live.current || currentJob.current?.id !== submittedJob.id) return;
      if (result.success) {
        setJobs(prev => prev.map(job => 
          job.id === submittedJob.id ? result.job : job
        ));
        localAction.current++; resetStatus();
        invalidate(cancelling ? ['jobs','job','customer-stats','route'] : ['jobs','job','customer-stats']);
        toast.success(cancelling ? 'Appointment cancelled' : 'Job status updated successfully!');
      } else {
        toast.error(result.error || (cancelling ? 'The appointment could not be cancelled. Your reason is retained.' : 'Job status was not saved. Your changes are retained.'));
      }
    } catch (error) {
      if (live.current) toast.error(error.message || 'Job status was not saved. Your changes are retained.');
    }
    finally { statusSaving.current = false; if (live.current) setIsLoading(false); }
  };

  const handleDeleteJob = async (job) => {
    const jobId = job.id;
    const ok = await confirm({
      title: 'Delete this job?',
      message: `${job.serviceType || 'This job'} for ${job.customerName || 'this customer'} will be permanently removed. This can't be undone.`,
      confirmText: 'Delete job'
    });
    if (!ok) return;

    setIsLoading(true);
    try {
      const result = await JobManagementService.deleteJob(jobId, job.updatedAt);
      if (result.success) {
        setJobs(prev => prev.filter(job => job.id !== jobId));
        if (selectedJob?.id === jobId) closeView();
        invalidate(['jobs','job','customer-stats']);
        toast.success('Job deleted successfully!');
      } else {
        toast.error(result.error);
      }
    } catch (error) {
      console.error('Error deleting job:', error);
      toast.error('Error deleting job');
    }
    setIsLoading(false);
  };

  const handleCancelJob = async job => {
    if (!can('jobs.cancel')) return toast.error('Manager or owner access is required to cancel an appointment.');
    const ok = await confirm({
      title: 'Cancel this appointment?',
      message: `${job.serviceType || 'This appointment'} for ${job.customerName || 'this customer'} will be cancelled and retained in history. An in-progress or completed appointment cannot be cancelled.`,
      confirmText: 'Cancel appointment',
    });
    if (!ok) return;
    setIsLoading(true);
    try {
      const result = await JobManagementService.cancelJob(job.id, '', job.updatedAt);
      if (!result.success) return toast.error(result.error || 'The appointment could not be cancelled.');
      setJobs(previous => previous.map(row => row.id === job.id ? result.job : row));
      setSelectedJob(previous => previous?.id === job.id ? result.job : previous);
      invalidate(['jobs', 'job', 'customer-stats', 'route']);
      toast.success('Appointment cancelled');
    } catch (error) { toast.error(error.message || 'The appointment could not be cancelled.'); }
    finally { setIsLoading(false); }
  };

  const openViewModal = job => {
    if (showViewModal && selectedJob?.id === job.id) return;
    return transition(() => { setSelectedJob(job); setShowStatusModal(false); setShowEditModal(false); setShowNewJob(false); setShowViewModal(true); });
  };

  const openEditModal = job => transition(() => { setSelectedJob(job); setShowViewModal(false); setShowStatusModal(false); setShowNewJob(false); setShowEditModal(true); });

  const openStatusModal = job => transition(() => {
    const values = statusInput(job); setSelectedJob(job); setStatusData(values); setStatusBaseline(values); setShowViewModal(false); setShowEditModal(false); setShowNewJob(false); setShowStatusModal(true);
  });

  const exportJobs = async () => {
    try {
      const filters = {
        status: activeFilter !== 'all' ? activeFilter : undefined,
        dateRange: dateFilter !== 'all' ? getDateRange(dateFilter) : undefined
      };
      
      const result = await JobManagementService.exportJobs(filters);
      if (result.success) {
        const blob = new Blob([result.csvData], { type: 'text/csv' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `jobs-${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        toast.success('Jobs exported successfully!');
      } else {
        toast.error(result.error);
      }
    } catch (error) {
      console.error('Error exporting jobs:', error);
      toast.error('Error exporting jobs');
    }
  };

  const getDateRange = filter => filter==='all'?null:jobDateRange(filter);

  const formatCurrency = (amount) => {
    if(amount==='—')return '—';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(amount || 0);
  };

  const formatTime = (timeString) => {
    if (!timeString) return '';
    return new Date(`2000-01-01T${timeString}`).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  };

  return (
    <Motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center">
            <ClipboardDocumentListIcon className="h-8 w-8 text-primary-500 mr-3" />
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Job Management</h1>
              <p className="text-gray-600">Manage and track all your service jobs</p>
            </div>
          </div>
          <div className="flex space-x-3">
            {can('jobs.export') && <button
              onClick={exportJobs}
              className="flex items-center px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
            >
              <ArrowDownTrayIcon className="h-4 w-4 mr-2" />
              Export
            </button>}
            {canManage() && (
              <button
                onClick={() => setShowNewJob(true)}
                className="flex items-center px-4 py-2 bg-primary-600 text-white rounded-md text-sm font-medium hover:bg-primary-700"
              >
                <PlusIcon className="h-4 w-4 mr-2" />
                New Job
              </button>
            )}
          </div>
        </div>
      </div>

      {(jobsQuery.error||customersQuery.error||(showViewModal&&detailQuery.error))&&<div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p>{jobsQuery.error?.message||customersQuery.error?.message||detailQuery.error?.message} {jobsQuery.data?'Previously loaded work stays visible while refresh is retried.':''}</p>
        <button type="button" className="mt-2 underline" onClick={()=>Promise.all([jobsQuery.refetch(),customersQuery.refetch(),...(showViewModal&&selectedSnapshot?[detailQuery.refetch()]:[])])}>Retry job refresh</button>
        {showViewModal&&!selectedJob&&<button type="button" className="ml-4 underline" onClick={closeView}>Close unavailable job</button>}
      </div>}
      {!validAttention&&missedAttentionCount>0&&<div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-semibold">{missedAttentionCount} missed visit{missedAttentionCount===1?'':'s'} require{missedAttentionCount===1?'s':''} management review.</p>
        <p className="mt-1">The scheduled end passed without confirmed arrival or work start. Offline evidence may still synchronize, so review before rescheduling or changing the appointment.</p>
        <button type="button" className="mt-2 font-medium text-primary-700 underline" onClick={()=>navigate('/jobs?attention=missed')}>Review missed visits</button>
      </div>}
      {!validAttention&&invoiceAttentionCount>0&&<div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
        <p className="font-semibold">{invoiceAttentionCount} completed billable job{invoiceAttentionCount===1?'':'s'} awaiting invoice creation.</p>
        <p className="mt-1">Review completed work and pricing, then create an invoice draft for management approval.</p>
        <button type="button" className="mt-2 font-medium text-primary-700 underline" onClick={()=>navigate('/jobs?attention=invoice')}>Review jobs to invoice</button>
      </div>}
      {jobsQuery.data?.hasMore&&<p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Showing the first 500 jobs. Summary counts and totals apply to these loaded records.</p>}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="bg-white overflow-hidden shadow-sm rounded-lg border border-gray-200">
          <div className="p-4">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <ClipboardDocumentListIcon className="h-6 w-6 text-primary-500" />
              </div>
              <div className="ml-3 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Total Jobs</dt>
                  <dd className="text-lg font-medium text-gray-900">{stats.totalJobs}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow-sm rounded-lg border border-gray-200">
          <div className="p-4">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="h-6 w-6 bg-blue-500 rounded-full"></div>
              </div>
              <div className="ml-3 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Scheduled</dt>
                  <dd className="text-lg font-medium text-gray-900">{stats.scheduledJobs}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow-sm rounded-lg border border-gray-200">
          <div className="p-4">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="h-6 w-6 bg-green-500 rounded-full"></div>
              </div>
              <div className="ml-3 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Completed</dt>
                  <dd className="text-lg font-medium text-gray-900">{stats.completedJobs}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        {can('reports.financial') && <div className="bg-white overflow-hidden shadow-sm rounded-lg border border-gray-200">
          <div className="p-4">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="h-6 w-6 bg-green-600 rounded-full"></div>
              </div>
              <div className="ml-3 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium leading-tight text-gray-500">Completed Job Value</dt>
                  <dd className="text-lg font-medium text-gray-900">{formatCurrency(stats.totalRevenue)}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>}
      </div>

      {/* Additional Stats */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <div className="bg-white overflow-hidden shadow-sm rounded-lg border border-gray-200">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="h-6 w-6 bg-yellow-500 rounded-full"></div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">In Progress</dt>
                  <dd className="text-lg font-medium text-gray-900">{stats.inProgressJobs}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow-sm rounded-lg border border-gray-200">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="h-6 w-6 bg-purple-500 rounded-full"></div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">This Week</dt>
                  <dd className="text-lg font-medium text-gray-900">{stats.thisWeekJobs}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow-sm rounded-lg border border-gray-200">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="h-6 w-6 bg-orange-500 rounded-full"></div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">This Month</dt>
                  <dd className="text-lg font-medium text-gray-900">{stats.thisMonthJobs}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1">
            <div className="relative">
              <MagnifyingGlassIcon className="h-5 w-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search jobs by customer, service type, address, or notes..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 pr-4 py-2 w-full border border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500"
              />
            </div>
          </div>
          
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={resetViewPreferences}>Reset filters</button>
            <SelectControl
              aria-label="Job status filter"
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500"
            >
              <option value="all">All Status</option>
              <option value="scheduled">Scheduled</option>
              <option value="in-progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </SelectControl>
            
            <SelectControl
              aria-label="Job date filter"
              value={validAttention === 'invoice' ? 'all' : dateFilter}
              disabled={validAttention === 'invoice'}
              title={validAttention === 'invoice' ? 'Showing completed jobs from all dates' : undefined}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500"
            >
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
            </SelectControl>
            
            <div className="flex items-center gap-2">
              <SelectControl
                aria-label="Job sort field"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500"
              >
                <option value="date">Sort by Schedule</option>
                <option value="service">Sort by Job Details</option>
                <option value="customer">Sort by Customer</option>
                <option value="status">Sort by Status</option>
                <option value="assigned">Sort by Assigned To</option>
                <option value="cost">Sort by Customer Price</option>
              </SelectControl>
              <button type="button" onClick={() => toggleSort(sortBy)} className="btn-secondary min-h-11 min-w-11" aria-label={`Sort ${sortDirection === 'asc' ? 'descending' : 'ascending'}`} title={`Sort ${sortDirection === 'asc' ? 'descending' : 'ascending'}`}>
                <span aria-hidden="true">{sortDirection === 'asc' ? '↑' : '↓'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Jobs Table */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        <div className="px-6 py-4 border-b border-gray-200">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-medium text-gray-900">Jobs ({filteredJobs.length})</h3>{validAttention&&<p className="text-sm text-amber-800">Management attention: {{missed:'missed visits',assignment:'unassigned or reassignment-requested work',reschedule:'explicitly requires rescheduling',invoice:'completed work awaiting an invoice'}[validAttention]}</p>}</div>{validAttention&&<button type="button" className="text-sm text-primary-700 underline" onClick={()=>navigate('/jobs',{replace:true})}>Clear attention filter</button>}</div>
        </div>
        {attentionQuery.error&&<p role="alert" className="m-4 rounded bg-red-50 p-3 text-sm text-red-800">{attentionQuery.error.message||'Management attention could not be loaded.'}</p>}
        
        {isLoading || (validAttention&&attentionQuery.isLoading&&!attentionQuery.data) ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
          </div>
        ) : !jobsQuery.data ? <p role="status" className="p-6 text-sm text-gray-600">Jobs are not available yet. Retry the refresh when your workspace is ready.</p> : filteredJobs.length === 0 ? (
          <div className="text-center py-12">
            <ClipboardDocumentListIcon className="mx-auto h-12 w-12 text-gray-400" />
            <h3 className="mt-2 text-sm font-medium text-gray-900">No jobs found</h3>
            <p className="mt-1 text-sm text-gray-500">
              {searchTerm ? 'Try adjusting your search terms.' : 'No jobs have been scheduled yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {sortHeading('Job Details', 'service')}
                  {sortHeading('Customer', 'customer')}
                  {sortHeading('Schedule', 'date')}
                  {sortHeading('Status', 'status')}
                  {sortHeading('Assigned To', 'assigned')}
                  {sortHeading('Customer Price', 'cost')}
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div>
                        <div className="text-sm font-medium"><button type="button" onClick={() => openViewModal(job)} aria-label={`View job details for ${job.customerName || 'Customer'} · ${job.serviceType || 'Service'}`} className="text-left text-primary-700 underline decoration-primary-300 underline-offset-2 hover:text-primary-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500">{job.serviceType || 'Service'}</button><ModifiedBadge job={job} /></div>
                        <AppointmentKindBadge job={job} outcome />
                        <div className="text-sm text-gray-500 flex items-center">
                          <MapPinIcon className="h-3 w-3 mr-1" />
                          {job.address || 'No address'}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{job.customerName || 'Unknown'}</div>
                      <div className="text-sm text-gray-500">{job.customerPhone || ''}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{formatCalendarDate(job.date)}</div>
                      <div className="text-sm text-gray-500 flex items-center">
                        <ClockIcon className="h-3 w-3 mr-1" />
                        {formatTime(job.time)}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <JobStatusBadge status={job.status} overdue={deriveJobExceptions(job, { timeZone: company?.timeZone }).overdue} />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{assignedName(job)}</div>
                      {job.assignmentNeedsAttention && <div className="text-xs text-amber-800">Dispatcher review needed</div>}
                      {job.schedulingAttention?.reason && <div className="text-xs text-amber-800">{job.schedulingAttention.reason}</div>}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {formatCustomerPrice(job.totalCost)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      <div className="flex space-x-2">
                        <button
                          onClick={() => openViewModal(job)}
                          className="text-primary-600 hover:text-primary-900"
                          title="View Job"
                          aria-label={`View job: ${job.serviceType || 'Service'}`}
                        >
                          <EyeIcon className="h-4 w-4" />
                        </button>
                        {canManage() && ['scheduled', 'in-progress'].includes(job.status) && (
                          <button
                            onClick={() => openEditModal(job)}
                            className="text-gray-600 hover:text-gray-900"
                            title="Edit Job"
                            aria-label={`Edit job: ${job.serviceType || 'Service'}`}
                          >
                            <PencilIcon className="h-4 w-4" />
                          </button>
                        )}
                        {job.status !== 'cancelled' && <button
                          onClick={() => openStatusModal(job)}
                          className="text-blue-600 hover:text-blue-900"
                          title="Update Status"
                          aria-label={`Update job status: ${job.serviceType || 'Service'}`}
                        >
                          <CheckCircleIcon className="h-4 w-4" />
                        </button>}
                        {can('jobs.cancel') && ['scheduled', 'en-route'].includes(job.status) && (
                          <button
                            onClick={() => handleCancelJob(job)}
                            aria-label={`Cancel ${job.serviceType || 'appointment'}`}
                            className="text-amber-700 hover:text-amber-900"
                            title="Cancel Appointment"
                          >
                            <XCircleIcon className="h-4 w-4" />
                          </button>
                        )}
                        {can('jobs.cancel') && job.status !== 'in-progress' && !isEstimateVisit(job) && (
                          <button
                            onClick={() => handleDeleteJob(job)}
                            aria-label={`Permanently delete ${job.serviceType || 'job'}`}
                            className="text-red-600 hover:text-red-900"
                            title="Delete Job"
                          >
                            <TrashIcon className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* View Job Modal */}
      {invoiceJob && <InvoiceCreationDialog key={`${invoiceJob.scopeId}:${invoiceJob.jobId}`} jobId={invoiceJob.jobId}
        onClose={() => { setInvoiceSelection(null); setShowViewModal(true); }}
        onOpenInvoice={id => { setInvoiceSelection(null); navigate(`/invoices?invoice=${encodeURIComponent(id)}`); }}
        onCreated={result => {
          setInvoiceSelection(null); toast.success(result.existing ? 'Opening existing invoice' : 'Draft invoice created');
          invalidate(['invoices', 'invoice', 'jobs', 'job', 'management-attention', 'payments', 'analytics', 'reports', 'invoice-preview']).catch(() => toast.error('Invoice saved. Refresh the invoice list if it does not update.'));
          navigate(`/invoices?invoice=${encodeURIComponent(result.id || result.invoiceId)}`);
        }} />}
      {showViewModal && selectedJob && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-gray-900/60 p-0 sm:p-4">
          <div ref={viewPanel} role="dialog" aria-modal="true" aria-label="Job Details" className="flex h-full w-full min-w-0 flex-col overflow-hidden border border-gray-200 bg-white shadow-2xl sm:h-[min(92dvh,900px)] sm:max-w-5xl sm:rounded-xl">
            <div className="flex min-w-0 items-start justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-6">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-primary-700">Job Details</h3>
                <p className="break-words text-base font-semibold text-gray-900 sm:truncate sm:text-lg" title={selectedJob.serviceType || 'Service'}>{selectedJob.serviceType || 'Service'}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600"><span>{selectedJob.customerName || 'Customer not specified'}</span><span>{assignedName(selectedJob)}</span><JobStatusBadge status={selectedJob.status} overdue={deriveJobExceptions(selectedJob, { timeZone: company?.timeZone }).overdue} /></div>
              </div>
                <button
                  type="button"
                  onClick={closeView}
                  className="shrink-0 rounded border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                  aria-label="Close Job Details"
                >
                  Close
                </button>
            </div>
            <nav role="tablist" aria-label="Job detail sections" className="flex shrink-0 gap-1 overflow-x-auto border-b border-gray-200 px-3 py-2 sm:px-6">
              {['Overview', 'Property', 'Service', 'Photos', 'History'].map(name => <button key={name} type="button" role="tab" aria-selected={detailTab === name} tabIndex={detailTab === name ? 0 : -1} onClick={() => selectDetailTab(name)} onKeyDown={event => { const tabs = ['Overview', 'Property', 'Service', 'Photos', 'History']; const at = tabs.indexOf(detailTab); const next = event.key === 'ArrowRight' ? (at + 1) % tabs.length : event.key === 'ArrowLeft' ? (at + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1; if (next >= 0) { event.preventDefault(); selectDetailTab(tabs[next]); event.currentTarget.parentElement?.querySelectorAll('[role="tab"]')[next]?.focus(); } }} className={`shrink-0 rounded-md px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 ${detailTab === name ? 'bg-primary-700 text-white' : 'text-gray-700 hover:bg-gray-100'}`}>{name}</button>)}
            </nav>
            <div ref={detailScroll} role="tabpanel" aria-label={`${detailTab} job details`} className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6">
              <div className={detailTab === 'Overview' ? 'space-y-4' : 'hidden'}>
                <p className="text-xs text-gray-500">Created {formatCalendarDate(selectedJob.createdAt)}</p>
                
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <h5 className="text-sm font-medium text-gray-700">Customer</h5>
                    <p className="text-sm text-gray-900">{selectedJob.customerName || 'Not specified'}</p>
                    <p className="text-sm text-gray-500">{selectedJob.customerPhone || ''}</p>
                  </div>
                  <div>
                    <h5 className="text-sm font-medium text-gray-700">Assigned To</h5>
                    <p className="text-sm text-gray-900">{assignedName(selectedJob)}</p>
                    {selectedJob.assignmentNeedsAttention && <p className="text-sm text-amber-800">{selectedJob.assignmentReview || 'Dispatcher review needed'}</p>}
                    {selectedJob.schedulingAttention?.suggestedDate && <p className="text-sm text-amber-800">Possible company-open date: {selectedJob.schedulingAttention.suggestedDate}. Confirm customer and technician availability before changing the appointment.</p>}
                  </div>
                </div>
                
                <div>
                  <h5 className="text-sm font-medium text-gray-700">Address</h5>
                  <p className="text-sm text-gray-900">{selectedJob.address || 'Not specified'}</p>
                </div>
                
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <h5 className="text-sm font-medium text-gray-700">Date & Time</h5>
                    <p className="text-sm text-gray-900">{formatCalendarDate(selectedJob.date)} at {formatTime(selectedJob.time)}</p>
                  </div>
                  <div>
                    <h5 className="text-sm font-medium text-gray-700">Duration</h5>
                    <p className="text-sm text-gray-900">{formatDuration(selectedJob.estimatedDuration)}</p>
                  </div>
                </div>
                
                {!isEstimateVisit(selectedJob) && <div className="bg-gray-50 p-4 rounded-md">
                  <h5 className="text-sm font-medium text-gray-700 mb-2">Customer Price</h5>
                  <p className="text-lg font-semibold text-gray-900">{formatCustomerPrice(selectedJob.totalCost)}</p>
                </div>}
                {invoiceAttentionIds.has(selectedJob.id) && <div role="status" className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm font-medium text-emerald-950">Completed work is awaiting an invoice. Review the service and choose Create Invoice below.</div>}
                <OperationalAlerts key={`alerts-${selectedJob.id}`} target="job" jobId={selectedJob.id} assigneeName={assignedName(selectedJob)} initialAlerts={selectedJob.operationalAlerts || []} canManage={can('jobs.schedule')} />
              </div>
              <div className={detailTab === 'Property' ? 'space-y-4' : 'hidden'}>
                {selectedJob.customerId && (selectedJob.servicePropertyId || selectedJob.serviceProperty?.propertyId)
                  ? <PropertyProfile customerId={selectedJob.customerId} propertyId={selectedJob.servicePropertyId || selectedJob.serviceProperty.propertyId} jobId={selectedJob.id} jobStatus={selectedJob.status} jobUpdatedAt={selectedJob.updatedAt} active={detailTab === 'Property'} canManage={can('customers.manage')} onSectionChange={() => { if (detailScroll.current) detailScroll.current.scrollTop = 0; }} />
                  : <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">This job has no verified service-property link. Its saved address remains in Overview.</p>}
              </div>
              <div className={detailTab === 'Service' ? 'space-y-5' : 'hidden'}><JobWorkDetails key={`work-${selectedJob.id}`} job={selectedJob} allowInquiryLink={can('customers.manage')} /><ServiceChecklist key={`checklist-${selectedJob.id}`} job={selectedJob} active={detailTab === 'Service'} /><JobApplicationLog job={selectedJob} /></div>
              <div className={detailTab === 'Photos' ? 'space-y-4' : 'hidden'}><JobPhotos job={selectedJob} /></div>
              <div className={detailTab === 'History' ? 'space-y-4' : 'hidden'}>{detailQuery.error ? <p role="alert" className="text-sm text-red-700">Job history could not be loaded. Refresh this job and try again.</p> : detailQuery.isPending ? <p role="status" className="text-sm text-gray-600">Loading job history…</p> : <><JobChangeHistory job={selectedJob} timeZone={company?.timeZone} technicianName={id => id ? technicianDisplayName(rosterById.get(id) || (id === selectedJob.assignedTo ? { assignedToName: selectedJob.assignedToName } : null), 'Technician record unavailable') : 'Unassigned'} />{!selectedJob.revisions?.length && <p className="text-sm text-gray-600">No job changes recorded.</p>}</>}</div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-gray-200 bg-white px-4 py-3 sm:px-6">
                {canManage() && ['scheduled', 'en-route'].includes(selectedJob.status) && <button onClick={() => openEditModal(selectedJob)} className="rounded-md border border-primary-600 px-4 py-2 font-medium text-primary-700 hover:bg-primary-50">Reschedule appointment</button>}
                {can('invoices.manage') && selectedJob.status === 'completed' && !isEstimateVisit(selectedJob) && selectedJob.billable !== false && (
                  <button
                    onClick={() => handleCreateInvoice(selectedJob)}
                    className="px-4 py-2 border border-primary-600 text-primary-700 rounded-md hover:bg-primary-50"
                  >
                    Create Invoice
                  </button>
                )}
                {selectedJob.status !== 'cancelled' && <button
                  onClick={() => openStatusModal(selectedJob)}
                  className="px-4 py-2 bg-primary-600 text-white rounded-md hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  Update Status
                </button>}
                {can('jobs.cancel') && (['scheduled', 'en-route'].includes(selectedJob.status) || selectedJob.status !== 'in-progress' && !isEstimateVisit(selectedJob)) && <div className="relative"><button type="button" aria-expanded={detailActionsOpen} aria-haspopup="menu" onClick={() => setDetailActionsOpen(value => !value)} className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">Actions</button>{detailActionsOpen && <div role="menu" aria-label="Job actions" className="absolute bottom-full right-0 z-10 mb-2 min-w-48 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">{['scheduled', 'en-route'].includes(selectedJob.status) && <button role="menuitem" type="button" onClick={() => { setDetailActionsOpen(false); handleCancelJob(selectedJob); }} className="block w-full rounded px-3 py-2 text-left text-sm text-amber-800 hover:bg-amber-50">Cancel appointment</button>}{selectedJob.status !== 'in-progress' && !isEstimateVisit(selectedJob) && <button role="menuitem" type="button" onClick={() => { setDetailActionsOpen(false); handleDeleteJob(selectedJob); }} className="block w-full rounded px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50">Permanently delete</button>}</div>}</div>}
              </div>
          </div>
        </div>
      )}

      {/* Status Update Modal */}
      {showStatusModal && selectedJob && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div ref={statusPanel} role="dialog" aria-modal="true" aria-label="Update Job Status" className="relative top-20 mx-auto p-5 border w-full max-w-lg shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-medium text-gray-900">Update Job Status</h3>
                <button
                  onClick={closeStatus}
                  disabled={isLoading}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <span className="sr-only">Close</span>
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Status *</label>
                  <SelectControl
                    disabled={isLoading}
                    value={statusData.status}
                    onChange={(e) => setStatusData(prev => ({ ...prev, status: e.target.value, ...(isEstimateVisit(selectedJob) && e.target.value === 'completed' && (!prev.estimateOutcome || prev.estimateOutcome === 'estimate_pending') ? { estimateOutcome: 'quote_needed' } : {}) }))}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                  >
                    <option value="">Select Status</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="in-progress">In Progress</option>
                    <option value="completed">Completed</option>
                    {can('jobs.cancel') && <option value="cancelled" disabled={!['scheduled', 'en-route'].includes(selectedJob.status)}>Cancelled</option>}
                  </SelectControl>
                  {can('jobs.cancel') && ['in-progress', 'completed'].includes(selectedJob.status) && <p className="mt-2 text-sm text-amber-700">An in-progress or completed appointment cannot be cancelled.</p>}
                </div>
                {statusData.status === 'cancelled' && <label className="block text-sm font-medium text-gray-700">Cancellation reason (optional)
                  <textarea disabled={isLoading} value={statusData.cancellationReason} maxLength={1000} onChange={event => setStatusData(previous => ({ ...previous, cancellationReason: event.target.value }))} rows={3} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm" placeholder="Why is this appointment being cancelled?" />
                </label>}
                {isEstimateVisit(selectedJob) && <label className="block text-sm font-medium">Estimate outcome<SelectControl aria-label="Estimate visit outcome" className="input-field mt-1 w-full" disabled={isLoading} value={statusData.estimateOutcome || 'estimate_pending'} onChange={event => setStatusData(previous => ({ ...previous, estimateOutcome: event.target.value }))}>{estimateOutcomes.map(row => <option key={row.value} value={row.value}>{row.label}</option>)}</SelectControl></label>}
                
                {statusData.status === 'completed' && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-gray-700">Actual Work Done</label>
                      <textarea
                        disabled={isLoading}
                        value={statusData.actualWorkDone}
                        onChange={(e) => setStatusData(prev => ({ ...prev, actualWorkDone: e.target.value }))}
                        rows={3}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                        placeholder="Describe what was actually completed..."
                      />
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium text-gray-700">Actual Hours</label>
                      <input
                        disabled={isLoading}
                        type="text"
                        value={statusData.actualHours}
                        onChange={(e) => setStatusData(prev => ({ ...prev, actualHours: e.target.value }))}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                        placeholder="e.g., 2.5 hours"
                      />
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium text-gray-700">Completion Notes</label>
                      <textarea
                        disabled={isLoading}
                        value={statusData.completionNotes}
                        onChange={(e) => setStatusData(prev => ({ ...prev, completionNotes: e.target.value }))}
                        rows={3}
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                        placeholder="Additional notes about the completion..."
                      />
                    </div>
                  </>
                )}
                
              </div>
              
              <div className="flex justify-end space-x-3 mt-6">
                <button
                  onClick={closeStatus}
                  disabled={isLoading}
                  className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleStatusUpdate}
                  disabled={isLoading || !statusChanged}
                  className="px-4 py-2 bg-primary-600 text-white rounded-md hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? 'Updating...' : statusData.status === 'cancelled' ? 'Cancel appointment' : 'Update Status'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showEditModal && selectedJob && (
        <JobFormModal
          job={selectedJob}
          customers={customers}
          onClose={() => { setShowEditModal(false); setSelectedJob(null); }}
          onCreated={async (saved, metadata) => {
            await refreshSavedCustomer(saved, metadata);
            if (!metadata?.keepOpen) { setShowEditModal(false); setSelectedJob(null); }
            if(saved?.id)setJobs(previous=>[saved,...previous.filter(row=>row.id!==saved.id)]);
            invalidate(['jobs','job','customers','customer-stats']);
          }}
        />
      )}

      {showNewJob && (
        <JobFormModal
          customers={customers}
          onClose={() => setShowNewJob(false)}
          onCreated={async (saved, metadata) => {
            await refreshSavedCustomer(saved, metadata);
            if (!metadata?.keepOpen) setShowNewJob(false);
            if(saved?.id)setJobs(previous=>[saved,...previous.filter(row=>row.id!==saved.id)]);
            invalidate(['jobs','job','customers','customer-stats']);
          }}
        />
      )}
    </Motion.div>
  );
};

export default JobManagementPage;
