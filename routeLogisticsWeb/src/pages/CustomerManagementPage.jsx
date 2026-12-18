import SelectControl from '../components/SelectControl';
import { useScopedScreenPreferences } from '../hooks/useScopedScreenPreferences';
import SortableColumnHeader from '../components/SortableColumnHeader';
import { compareGridRows, defaultGridDirection } from '../utils/gridSort';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { formatCustomerDate, legacyDate, customerView } from '../utils/legacyCustomer';
import { motion as Motion } from 'framer-motion';
import CustomerService from '../services/customerService';
import { useConfirm } from '../components/ConfirmProvider';
import { formatPhone, displayPhone } from '../utils/format';
import { 
  UsersIcon, 
  PlusIcon,
  MagnifyingGlassIcon,
  PencilIcon,
  TrashIcon,
  EyeIcon,
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  FunnelIcon
} from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import CustomerImport from '../components/CustomerImport';
import CustomerSmsConsent from '../components/CustomerSmsConsent';
import AddressValidationNotice from '../components/AddressValidationNotice';
import NoteVisibilityBadge from '../components/NoteVisibilityBadge';
import { canManage, can } from '../services/tenancy';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { useWorkspaceQuery, useInvalidateWorkspace } from '../hooks/useWorkspaceQuery';
import { workspaceAccessError } from '../services/workspaceQueryPolicy';
import InquiryWorkspace from '../components/InquiryWorkspace';
import CustomerLifecycleControl from '../components/CustomerLifecycleControl';
import PropertyProfile from '../components/PropertyProfile';
import ServicePropertyDirectory from '../components/ServicePropertyDirectory';
import { readWorkspace } from '../services/workspaceApi';
import { lifecycleLabel } from '../services/inquiryService';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../services/firebase';

const customerForm = (customer = {}) => ({name:customer.name || '',email:customer.email || '',phone:displayPhone(customer.phone),address:customer.address || '',city:customer.city || '',state:customer.state || '',zipCode:customer.zipCode || '',notes:customer.notes || '',isActive:customer.isActive !== false,emailConsent:customer.emailConsent === true});
const notArchived = customer => customer.isActive !== false && !customer.deletedAt && !['inactive', 'deleted', 'archived'].includes(customer.status);
const customerSortValue = (customer, key) => {
  switch (key) {
    case 'name': return customer.name;
    case 'contact': return customer.email || customer.phone;
    case 'location': return customer.propertySummary?.primaryAddress || customer.address;
    case 'status': return notArchived(customer) ? 'Not archived' : 'Archived';
    case 'createdAt': return legacyDate(customer.createdAt)?.getTime();
    default: return '';
  }
};
const customerSnapshot = data => JSON.stringify(customerForm(data));
const EMPTY_CUSTOMERS = [];

function CustomerPortalAccess({ customer }) {
  const confirm = useConfirm();
  const [status, setStatus] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const invoke = useCallback((action) => httpsCallable(functions, 'rlManagePortalLink')({ action, customerId: customer.id }).then(result => result.data), [customer.id]);
  useEffect(() => { let current = true; invoke('status').then(result => { if (current) setStatus(result.status); }).catch(() => { if (current) setError('Portal status is unavailable.'); }); return () => { current = false; }; }, [invoke]);
  const perform = async action => {
    if (busy || action === 'revoke' && !await confirm({ title: 'Revoke customer portal access?', message: 'Their service records will be preserved.', confirmText: 'Revoke access' })) return;
    setBusy(true); setError('');
    try { const result = await invoke(action); setStatus(result.status); toast.success(action === 'invite' ? 'Portal invitation queued for the customer email.' : 'Customer portal access revoked.'); }
    catch (failure) { setError(failure.message || 'Portal access could not be updated.'); }
    finally { setBusy(false); }
  };
  return <section className="mt-4 rounded border p-3" aria-label="Customer portal access"><h4 className="font-semibold">Customer portal access</h4><p className="text-sm">{status === 'active' ? 'Connected' : status === 'invited' ? 'Invitation queued' : status === 'revoked' ? 'Revoked' : 'Not connected'}</p><div className="mt-2 flex flex-wrap gap-3"><button type="button" className="text-primary-700 underline disabled:opacity-50" disabled={busy || !customer.email} onClick={() => perform('invite')}>Email portal invitation</button>{status === 'active' && <button type="button" className="text-red-700 underline disabled:opacity-50" disabled={busy} onClick={() => perform('revoke')}>Revoke portal access</button>}</div>{error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}</section>;
}

const CustomerManagementPage = () => {
  const confirm = useConfirm();
  const [mutating, setIsLoading] = useState(false);
  const loadedPages = useRef(1), pageScope = useRef(null);
  const invalidate = useInvalidateWorkspace();
  const customerQuery = useWorkspaceQuery(['customers', 'pages'], async () => {
    let cursor = null, lastDoc = null, hasMore = false;
    const rows = [];
    for (let page = 0; page < loadedPages.current; page++) {
      const result = await CustomerService.getCustomers(100, cursor);
      if (!result.success) throw new Error(result.error || 'Customers could not be loaded.');
      rows.push(...result.customers); lastDoc = result.lastDoc; hasMore = result.hasMore;
      if (!hasMore || !lastDoc) break;
      cursor = lastDoc;
    }
    return { customers: [...new Map(rows.map(row => [row.id, row])).values()], lastDoc, hasMore };
  });
  if (pageScope.current !== customerQuery.scopeId) { pageScope.current = customerQuery.scopeId; loadedPages.current = 1; }
  const customers = customerQuery.data?.customers || EMPTY_CUSTOMERS;
  const hasMoreCustomers = customerQuery.data?.hasMore === true;
  const lastCustomer = customerQuery.data?.lastDoc || null;
  const isLoading = mutating || customerQuery.isPending;
  const setCustomers = updater => customerQuery.setData(previous => ({ ...previous, customers: typeof updater === 'function' ? updater(previous?.customers || []) : updater }));
  const [viewPreferences, setViewPreferences, resetViewPreferences] = useScopedScreenPreferences(customerQuery.scopeId, 'customers', { searchTerm: '', activeFilter: 'all', sortBy: 'name', sortDirection: null }, {
    activeFilter: value => ['all', 'active', 'inactive'].includes(value),
    sortBy: value => ['name', 'contact', 'location', 'status', 'createdAt'].includes(value),
    sortDirection: value => ['asc', 'desc'].includes(value),
  });
  const { searchTerm, activeFilter, sortBy, sortDirection } = viewPreferences;
  const activeDirection = sortDirection || defaultGridDirection(sortBy);
  const setSearchTerm = value => setViewPreferences({ searchTerm: value });
  const setActiveFilter = value => setViewPreferences({ activeFilter: value });
  const setSortBy = value => setViewPreferences({ sortBy: value, sortDirection: defaultGridDirection(value) });
  const toggleSort = value => setViewPreferences(previous => ({ sortBy: value, sortDirection: previous.sortBy === value ? (previous.sortDirection || defaultGridDirection(value)) === 'asc' ? 'desc' : 'asc' : defaultGridDirection(value) }));
  const [searchQuery, setSearchQuery] = useState('');
  useEffect(() => {
    const term = searchTerm.trim();
    if (term.length < 2) { setSearchQuery(''); return undefined; }
    const timer = setTimeout(() => setSearchQuery(term), 400);
    return () => clearTimeout(timer);
  }, [searchTerm]);
  const directorySearch = useWorkspaceQuery(['customer-search', searchQuery.toLowerCase()], () => CustomerService.searchCustomers(searchQuery), { enabled: can('customers.manage') && searchQuery.length >= 2, intervalMs: 0 });
  const searchingDirectory = can('customers.manage') && searchTerm.trim().length >= 2;
  const searchCurrent = searchingDirectory && searchQuery === searchTerm.trim();
  const searchLoading = searchingDirectory && (!searchCurrent || directorySearch.isPending && !directorySearch.error);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [detailTab, setDetailTab] = useState('Overview');
  const detailScroll = useRef(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const activityQuery = useWorkspaceQuery(['customer-activity', selectedCustomer?.id || null], () => readWorkspace('customerActivity', { customerId: selectedCustomer.id }), { enabled: showViewModal && !!selectedCustomer?.id });
  const emptyStats = {
    totalCustomers: 0,
    activeCustomers: 0,
    inactiveCustomers: 0,
  };
  const statsQuery = useWorkspaceQuery(['customer-stats'], () => CustomerService.getCustomerStats(), { intervalMs: 300000, staleTime: 30000 });
  const stats = statsQuery.data?.stats || emptyStats;

  // Form states
  const [customerData, setCustomerData] = useState(customerForm);
  const [savedCustomer, setSavedCustomer] = useState(() => customerSnapshot(customerForm()));
  const [addressValidation, setAddressValidation] = useState(null);
  const [duplicateMatches, setDuplicateMatches] = useState([]), [separateCustomer, setSeparateCustomer] = useState(false), [separateReason, setSeparateReason] = useState('');
  const customerOperation = useRef(null);
  const editingCustomerVersion = useRef(null);
  const closing = useRef(false), saving = useRef(false);
  const formDirty = (showAddModal || showEditModal) && canManage() && customerSnapshot(customerData) !== savedCustomer;
  const customerChanges = Object.keys(customerData).filter(key => JSON.stringify(customerData[key] ?? '') !== JSON.stringify(JSON.parse(savedCustomer || '{}')[key] ?? '')).map(key => ({ label: key.replace(/([A-Z])/g, ' $1'), from: 'Saved value', to: 'Changed value' }));
  const { confirmDiscard } = useUnsavedChanges(formDirty, { message:'You have unsaved customer details. Leave without saving them?', changes: customerChanges, save: () => showAddModal ? handleAddCustomer() : handleEditCustomer() });
  const closeEditor = useCallback(async () => {
    if(saving.current || closing.current)return;closing.current=true;
    try{if(formDirty && !(await confirmDiscard()))return;setShowAddModal(false);setShowEditModal(false);setSelectedCustomer(null);setAddressValidation(null);editingCustomerVersion.current=null;const empty=customerForm();setCustomerData(empty);setSavedCustomer(customerSnapshot(empty));}
    finally{closing.current=false;}
  },[formDirty,confirmDiscard]);
  useEffect(()=>{if(!showAddModal&&!showEditModal)return;const onKey=event=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();closeEditor();}};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[showAddModal,showEditModal,closeEditor]);

  // Filter states

  const loadCustomers = async (append = false) => {
    if (append) loadedPages.current++;
    const result = await customerQuery.refetch();
    if (result.error) { if (append) loadedPages.current = Math.max(1, loadedPages.current - 1); toast.error(result.error.message || 'Customers could not be loaded.'); }
  };
  const detailQuery = useWorkspaceQuery(['customer', selectedCustomer?.id], () => CustomerService.getCustomer(selectedCustomer.id), { enabled: showViewModal && !!selectedCustomer?.id });
  useEffect(() => {
    if (showViewModal && detailQuery.data?.customer) setSelectedCustomer(detailQuery.data.customer);
  }, [showViewModal, detailQuery.data]);
  useEffect(() => {
    if ([customerQuery.error, detailQuery.error].some(workspaceAccessError)) { setShowViewModal(false); setShowEditModal(false); setShowAddModal(false); setSelectedCustomer(null); setCustomerData(customerForm()); }
  }, [customerQuery.error, detailQuery.error]);

  const filteredCustomers = useMemo(() => {
    let filtered = [...(searchingDirectory ? searchCurrent ? directorySearch.data?.customers || [] : [] : customers)];

    // Apply search filter
    if (searchTerm && !searchingDirectory) {
      filtered = filtered.filter(customer => {
        const searchLower = searchTerm.toLowerCase();
        return (
          customer.name?.toLowerCase().includes(searchLower) ||
          customer.email?.toLowerCase().includes(searchLower) ||
          customer.phone?.includes(searchTerm) ||
          customer.address?.toLowerCase().includes(searchLower)
        );
      });
    }

    // Apply active/inactive filter
    if (activeFilter === 'active') {
      filtered = filtered.filter(notArchived);
    } else if (activeFilter === 'inactive') {
      filtered = filtered.filter(customer => !notArchived(customer));
    }

    // Apply sorting
    filtered.sort((a, b) => compareGridRows(a, b, sortBy, activeDirection, customerSortValue));

    return filtered;
  },[customers,searchTerm,searchingDirectory,searchCurrent,directorySearch.data,activeFilter,sortBy,activeDirection]);

  const handleInputChange = (field, value) => {
    if (saving.current) return;
    customerOperation.current = null;
    setAddressValidation(null);
    setCustomerData(prev => ({
      ...prev,
      [field]: field === 'phone' ? formatPhone(value) : value
    }));
  };

  const resetForm = () => {
    setAddressValidation(null);editingCustomerVersion.current=null;
    setDuplicateMatches([]); setSeparateCustomer(false); setSeparateReason(''); customerOperation.current = null;
    const empty=customerForm();setCustomerData(empty);setSavedCustomer(customerSnapshot(empty));
  };

  const useSuggestedAddress = address => {
    if (saving.current) return;
    setCustomerData(previous => ({ ...previous, address, city: '', state: '', zipCode: '' }));
    setAddressValidation(null);
  };

  const handleAddCustomer = async () => {
    if (!canManage()) { toast.error('Your role does not allow customer changes.'); return false; }
    if (!formDirty || saving.current || isLoading) return false;
    if (!customerData.name.trim()) {
      toast.error('Customer name is required');
      return false;
    }

    saving.current=true;setIsLoading(true);setAddressValidation(null);
    try {
      customerOperation.current ||= crypto.randomUUID();
      const result = await CustomerService.createCustomer(customerData, { operationId: customerOperation.current, ...(separateCustomer ? { duplicateDecision: 'separate', duplicateReason: separateReason.trim() } : {}) });
      if (result.success) {
        setCustomers(prev => [result.customer, ...prev]);
        setShowAddModal(false);
        resetForm();
        invalidate(['customers', 'customer', 'customer-stats', 'customer-search']);
        toast.success('Customer added successfully!');
        return true;
      } else {
        setAddressValidation(result.addressValidation || null);
        setDuplicateMatches(result.matches || []);
        toast.error(result.error);
      }
    } catch (error) {
      console.error('Error adding customer:', error);
      toast.error('Error adding customer');
    } finally { saving.current=false;setIsLoading(false); }
    return false;
  };

  const handleEditCustomer = async () => {
    if (!canManage()) { toast.error('Your role does not allow customer changes.'); return false; }
    if (!formDirty || saving.current || isLoading) return false;
    if (!customerData.name.trim()) {
      toast.error('Customer name is required');
      return false;
    }

    saving.current=true;setIsLoading(true);setAddressValidation(null);
    try {
      const result = await CustomerService.updateCustomer(selectedCustomer.id, customerData, editingCustomerVersion.current);
      if (result.success) {
        setCustomers(prev => prev.map(customer => 
          customer.id === selectedCustomer.id ? result.customer : customer
        ));
        setShowEditModal(false);
        setSelectedCustomer(null);
        resetForm();
        invalidate(['customers', 'customer', 'customer-stats', 'customer-search']);
        toast.success('Customer updated successfully!');
        return true;
      } else {
        setAddressValidation(result.addressValidation || null);
        toast.error(result.error);
      }
    } catch (error) {
      console.error('Error updating customer:', error);
      toast.error('Error updating customer');
    } finally { saving.current=false;setIsLoading(false); }
    return false;
  };

  const handleDeleteCustomer = async (customerId) => {
    if (!canManage()) return toast.error('Your role does not allow customer changes.');
    const ok = await confirm({ title: 'Delete customer?', message: "This customer will be permanently removed. Their existing jobs and invoices are not deleted. This can't be undone.", confirmText: 'Delete customer' });
    if (!ok) {
      return;
    }

    setIsLoading(true);
    try {
      const result = await CustomerService.deleteCustomer(customerId);
      if (result.success) {
        setCustomers(prev => prev.map(customer => 
          customer.id === customerId ? { ...customer, isActive: false } : customer
        ));
        invalidate(['customers', 'customer', 'customer-stats', 'customer-search']);
        toast.success('Customer deleted successfully!');
      } else {
        toast.error(result.error);
      }
    } catch (error) {
      console.error('Error deleting customer:', error);
      toast.error('Error deleting customer');
    }
    setIsLoading(false);
  };

  const handleRestoreCustomer = async (customerId) => {
    if (!canManage()) return toast.error('Your role does not allow customer changes.');
    setIsLoading(true);
    try {
      const result = await CustomerService.restoreCustomer(customerId);
      if (result.success) {
        setCustomers(prev => prev.map(customer => 
          customer.id === customerId ? { ...customer, isActive: true } : customer
        ));
        invalidate(['customers', 'customer', 'customer-stats', 'customer-search']);
        toast.success('Customer restored successfully!');
      } else {
        toast.error(result.error);
      }
    } catch (error) {
      console.error('Error restoring customer:', error);
      toast.error('Error restoring customer');
    }
    setIsLoading(false);
  };

  const openEditModal = (customer) => {
    if (!canManage()) return toast.error('Your role does not allow customer changes.');
    setSelectedCustomer(customer);
    editingCustomerVersion.current = typeof customer.updatedAt === 'string' ? customer.updatedAt : legacyDate(customer.updatedAt)?.toISOString() || null;
    setAddressValidation(null);
    const values=customerForm(customer);setCustomerData(values);setSavedCustomer(customerSnapshot(values));
    setShowEditModal(true);
  };

  const openViewModal = (customer) => {
    setDetailTab('Overview');
    setSelectedCustomer(customer);
    setSelectedPropertyId('');
    setShowViewModal(true);
  };
  const closeCustomerView = async () => { if (await confirmDiscard()) { setShowViewModal(false); setSelectedCustomer(null); } };
  const retainCustomer = customer => { const updated = customerView(customer.id, customer); setCustomers(previous => previous.some(row => row.id === updated.id) ? previous.map(row => row.id === updated.id ? { ...row, ...updated } : row) : [updated, ...previous]); if (selectedCustomer?.id === updated.id) setSelectedCustomer(previous => ({ ...previous, ...updated })); };

  const exportCustomers = async () => {
    try {
      const result = await CustomerService.exportCustomers();
      if (result.success) {
        const blob = new Blob([result.csvData], { type: 'text/csv' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `customers-${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        toast.success('Customers exported successfully!');
      } else {
        toast.error(result.error);
      }
    } catch (error) {
      console.error('Error exporting customers:', error);
      toast.error('Error exporting customers');
    }
  };

  const formatDate = formatCustomerDate;

  return (
    <Motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6"
    >
      {/* Header */}
      {(customerQuery.error || statsQuery.error) && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-red-800">{(customerQuery.error || statsQuery.error).message} <button className="underline" onClick={() => { customerQuery.refetch(); statsQuery.refetch(); }}>Retry customer refresh</button></p>}
      {hasMoreCustomers && <div className="flex flex-wrap items-center gap-3 rounded border bg-white p-4"><p>Showing {customers.length} customers. Search and filters apply to loaded customers.</p><button disabled={isLoading} className="text-primary-700 underline" onClick={() => loadCustomers(true, lastCustomer)}>Load more customers</button></div>}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center">
            <UsersIcon className="h-8 w-8 text-primary-500 mr-3" />
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Customer Management</h1>
              <p className="text-gray-600">Manage your customer database</p>
            </div>
          </div>
          <div className="flex space-x-3">
            {can('customers.export') && <button
              onClick={exportCustomers}
              className="flex items-center px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
            >
              <ArrowDownTrayIcon className="h-4 w-4 mr-2" />
              Export
            </button>}
            {canManage() && <button
              onClick={() => { resetForm(); setShowAddModal(true); }}
              className="flex items-center px-4 py-2 bg-primary-600 text-white rounded-md hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <PlusIcon className="h-4 w-4 mr-2" />
              Add Customer
            </button>}
          </div>
        </div>
      </div>

      {can('customers.export') && <CustomerImport onComplete={() => invalidate(['customers', 'customer', 'customer-stats', 'customer-search'])} />}
      {can('customers.manage') && <InquiryWorkspace customers={customers} onCustomerSaved={retainCustomer} />}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <div className="bg-white overflow-hidden shadow-sm rounded-lg border border-gray-200">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <UsersIcon className="h-6 w-6 text-primary-500" />
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Total Customers</dt>
                  <dd className="text-lg font-medium text-gray-900">{stats.totalCustomers}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow-sm rounded-lg border border-gray-200">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="h-6 w-6 bg-green-500 rounded-full"></div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Not archived</dt>
                  <dd className="text-lg font-medium text-gray-900">{stats.activeCustomers}</dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow-sm rounded-lg border border-gray-200">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="h-6 w-6 bg-gray-400 rounded-full"></div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Archived customers</dt>
                  <dd className="text-lg font-medium text-gray-900">{stats.inactiveCustomers}</dd>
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
                placeholder="Search customers by name, email, phone, or address..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 pr-4 py-2 w-full border border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500"
              />
            </div>
          </div>
          
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={resetViewPreferences}>Reset filters</button>
            <SelectControl
              aria-label="Customer status filter"
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500"
            >
              <option value="all">All Customers</option>
              <option value="active">Not archived only</option>
              <option value="inactive">Archived only</option>
            </SelectControl>
            
            <SelectControl
              aria-label="Customer sort order"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-md focus:ring-primary-500 focus:border-primary-500"
            >
              <option value="name">Sort by Name</option>
              <option value="createdAt">Sort by Date Added</option>
              <option value="contact">Sort by Contact</option>
              <option value="location">Sort by Location</option>
              <option value="status">Sort by Status</option>
            </SelectControl>
            <button type="button" className="btn-secondary min-h-11 min-w-11" onClick={() => toggleSort(sortBy)} aria-label={`Sort ${activeDirection === 'asc' ? 'descending' : 'ascending'}`} title={`Sort ${activeDirection === 'asc' ? 'descending' : 'ascending'}`}><span aria-hidden="true">{activeDirection === 'asc' ? '↑' : '↓'}</span></button>
          </div>
        </div>
      </div>

      {/* Customers Table */}
      {searchingDirectory && <p className="text-sm text-gray-600">Searching all company customers{searchCurrent && directorySearch.data?.hasMore ? ' · More than 30 matches; refine your search.' : ''}</p>}
      {searchTerm.trim().length === 1 && can('customers.manage') && <p className="text-sm text-gray-600">Enter at least two characters to search beyond the loaded customers.</p>}
      {searchCurrent && directorySearch.error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-red-800">Customer search could not be completed: {directorySearch.error.message} <button type="button" className="underline" onClick={() => directorySearch.refetch()}>Retry search</button></p>}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-lg font-medium text-gray-900">
            {searchLoading ? 'Searching customers…' : `Customers (${filteredCustomers.length})`}
          </h3>
        </div>
        
        {searchLoading || !searchingDirectory && customerQuery.isPending && !customerQuery.data ? (
          <div className="flex items-center justify-center h-64">
            <div role="status" aria-label={searchLoading ? 'Searching customers' : 'Loading customers'} className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
          </div>
        ) : searchingDirectory && directorySearch.error ? null : filteredCustomers.length === 0 ? (
          <div className="text-center py-12">
            <UsersIcon className="mx-auto h-12 w-12 text-gray-400" />
            <h3 className="mt-2 text-sm font-medium text-gray-900">No customers found</h3>
            <p className="mt-1 text-sm text-gray-500">
              {searchTerm ? 'Try adjusting your search terms.' : canManage() ? 'Get started by adding your first customer.' : 'No customers are available.'}
            </p>
            {!searchTerm && canManage() && (
              <div className="mt-6">
                <button
                  onClick={() => { resetForm(); setShowAddModal(true); }}
                  className="inline-flex items-center px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-primary-600 hover:bg-primary-700"
                >
                  <PlusIcon className="h-4 w-4 mr-2" />
                  Add Customer
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {['name', 'contact', 'location', 'status'].map((key, index) => <SortableColumnHeader key={key} label={['Customer', 'Contact', 'Location', 'Status'][index]} column={key} sortBy={sortBy} direction={activeDirection} onSort={toggleSort} className="px-6 py-1 text-left text-xs font-medium text-gray-500 uppercase tracking-wider" />)}
                  <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredCustomers.map((customer) => (
                  <tr key={customer.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="flex-shrink-0 h-10 w-10">
                          <div className="h-10 w-10 rounded-full bg-gray-300 flex items-center justify-center">
                            <span className="text-sm font-medium text-gray-700">
                              {customer.name?.charAt(0)?.toUpperCase() || '?'}
                            </span>
                          </div>
                        </div>
                        <div className="ml-4">
                          <div className="text-sm font-medium text-gray-900">{customer.name || 'Name not provided'}</div>
                          <div className="text-xs text-primary-800">{lifecycleLabel(customer)}</div>
                          <div className="text-sm text-gray-500">Added {formatDate(customer.createdAt)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">{customer.email || '-'}</div>
                      <div className="text-sm text-gray-500">{customer.phone || '-'}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">
                        {customer.propertySummary?.primaryAddress || (customer.address ? `${customer.address}, ${customer.city}, ${customer.state} ${customer.zipCode}` : customer.propertySummary?.count === 0 ? 'No service property' : 'Property summary unavailable')}
                      </div>
                      {customer.propertySummary?.count > 1 && <div className="text-xs text-gray-500">{customer.propertySummary.count} service properties</div>}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                        notArchived(customer)
                          ? 'bg-green-100 text-green-800' 
                          : 'bg-gray-100 text-gray-800'
                      }`}>
                        {notArchived(customer) ? 'Not archived' : 'Archived'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      <div className="flex space-x-2">
                        <button
                          onClick={() => openViewModal(customer)}
                          className="text-primary-600 hover:text-primary-900"
                          title="View customer"
                          aria-label={`View customer: ${customer.name || 'Unnamed customer'}`}
                        >
                          <EyeIcon className="h-4 w-4" />
                        </button>
                        {canManage() && <button
                          onClick={() => openEditModal(customer)}
                          className="text-gray-600 hover:text-gray-900"
                          title="Edit customer"
                          aria-label={`Edit customer: ${customer.name || 'Unnamed customer'}`}
                        >
                          <PencilIcon className="h-4 w-4" />
                        </button>}
                        {canManage() && (notArchived(customer) ? (
                          <button
                            onClick={() => handleDeleteCustomer(customer.id)}
                            className="text-red-600 hover:text-red-900"
                            title="Permanently delete customer"
                            aria-label={`Permanently delete customer: ${customer.name || 'Unnamed customer'}`}
                          >
                            <TrashIcon className="h-4 w-4" />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleRestoreCustomer(customer.id)}
                            className="text-green-600 hover:text-green-900"
                          >
                            Restore
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Customer Modal */}
      {canManage() && showAddModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-12 mx-auto p-6 border w-full max-w-xl shadow-xl rounded-xl bg-white">
            <div>
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-lg font-semibold text-gray-900">Add New Customer</h3>
                <button
                  onClick={closeEditor}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <span className="sr-only">Close</span>
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              
              <fieldset disabled={isLoading} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Name *</label>
                  <input
                    type="text"
                    value={customerData.name}
                    onChange={(e) => handleInputChange('name', e.target.value)}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                    placeholder="Enter customer name"
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Email</label>
                    <input
                      type="email"
                      value={customerData.email}
                      onChange={(e) => handleInputChange('email', e.target.value)}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                      placeholder="email@example.com"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Phone</label>
                    <input
                      type="tel"
                      value={customerData.phone}
                      onChange={(e) => handleInputChange('phone', e.target.value)}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                      placeholder="(555) 123-4567"
                    />
                  </div>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-gray-700">Customer address (separate from service properties)</label>
                  <input
                    type="text"
                    value={customerData.address}
                    onChange={(e) => handleInputChange('address', e.target.value)}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                    placeholder="123 Main Street"
                  />
                </div>
                
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">City</label>
                    <input
                      type="text"
                      value={customerData.city}
                      onChange={(e) => handleInputChange('city', e.target.value)}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                      placeholder="Bakersfield"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">State</label>
                    <input
                      type="text"
                      value={customerData.state}
                      onChange={(e) => handleInputChange('state', e.target.value)}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                      placeholder="CA"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">ZIP</label>
                    <input
                      type="text"
                      value={customerData.zipCode}
                      onChange={(e) => handleInputChange('zipCode', e.target.value)}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                      placeholder="93311"
                    />
                  </div>
                </div>
                
                <div>
                  <label className="mb-4 flex gap-2 text-sm"><input type="checkbox" checked={customerData.emailConsent === true} onChange={(e) => handleInputChange('emailConsent', e.target.checked)} />Customer has consented to invoice reminder emails</label>
                  <label className="block text-sm font-medium text-gray-700">Notes <NoteVisibilityBadge audience="management" /></label>
                  <textarea
                    value={customerData.notes}
                    onChange={(e) => handleInputChange('notes', e.target.value)}
                    rows={3}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                    placeholder="Additional notes about this customer..."
                  />
                </div>
              </fieldset>
              
              <AddressValidationNotice validation={addressValidation} onAccept={useSuggestedAddress} disabled={isLoading} />
              {!!duplicateMatches.length && <section aria-label="Possible duplicate customers" className="mt-4 space-y-3 rounded-lg bg-amber-50 p-4"><p className="font-medium">Possible matching customers exist. Reuse one, or explicitly record why this is a separate contact.</p>{duplicateMatches.map(match => { const customer = match.customer || match; return <div key={customer.id} className="rounded border bg-white p-3"><p>{customer.name} · {customer.email || customer.phone || customer.address}</p><button type="button" disabled={isLoading || customer.isActive === false} className="text-primary-700 underline" onClick={() => { setShowAddModal(false); resetForm(); openViewModal(customer); }}>Use existing customer</button></div>; })}<label className="flex gap-2 text-sm"><input type="checkbox" checked={separateCustomer} disabled={isLoading} onChange={event => { setSeparateCustomer(event.target.checked); customerOperation.current = null; }} />Create an intentionally separate customer</label>{separateCustomer && <label className="block text-sm">Reason for separate record<input aria-label="Separate customer record reason" className="input-field mt-1 w-full" minLength={3} maxLength={500} value={separateReason} disabled={isLoading} onChange={event => { setSeparateReason(event.target.value); customerOperation.current = null; }} /></label>}</section>}
              <div className="flex justify-end space-x-3 mt-6">
                <button
                  onClick={closeEditor}
                  className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddCustomer}
                  disabled={isLoading || !formDirty || !!duplicateMatches.length && (!separateCustomer || separateReason.trim().length < 3)}
                  className="px-4 py-2 bg-primary-600 text-white rounded-md hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? 'Adding...' : 'Add Customer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Customer Modal */}
      {canManage() && showEditModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-12 mx-auto p-6 border w-full max-w-xl shadow-xl rounded-xl bg-white">
            <div>
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-lg font-semibold text-gray-900">Edit Customer</h3>
                <button
                  onClick={closeEditor}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <span className="sr-only">Close</span>
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              
              <fieldset disabled={isLoading} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Name *</label>
                  <input
                    type="text"
                    value={customerData.name}
                    onChange={(e) => handleInputChange('name', e.target.value)}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                    placeholder="Enter customer name"
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Email</label>
                    <input
                      type="email"
                      value={customerData.email}
                      onChange={(e) => handleInputChange('email', e.target.value)}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                      placeholder="email@example.com"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Phone</label>
                    <input
                      type="tel"
                      value={customerData.phone}
                      onChange={(e) => handleInputChange('phone', e.target.value)}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                      placeholder="(555) 123-4567"
                    />
                  </div>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-gray-700">Customer address (separate from service properties)</label>
                  <input
                    type="text"
                    value={customerData.address}
                    onChange={(e) => handleInputChange('address', e.target.value)}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                    placeholder="123 Main Street"
                  />
                </div>
                
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">City</label>
                    <input
                      type="text"
                      value={customerData.city}
                      onChange={(e) => handleInputChange('city', e.target.value)}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                      placeholder="Bakersfield"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">State</label>
                    <input
                      type="text"
                      value={customerData.state}
                      onChange={(e) => handleInputChange('state', e.target.value)}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                      placeholder="CA"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">ZIP</label>
                    <input
                      type="text"
                      value={customerData.zipCode}
                      onChange={(e) => handleInputChange('zipCode', e.target.value)}
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                      placeholder="93311"
                    />
                  </div>
                </div>
                
                <div>
                  <label className="mb-4 flex gap-2 text-sm"><input type="checkbox" checked={customerData.emailConsent === true} onChange={(e) => handleInputChange('emailConsent', e.target.checked)} />Customer has consented to invoice reminder emails</label>
                  <label className="block text-sm font-medium text-gray-700">Notes <NoteVisibilityBadge audience="management" /></label>
                  <textarea
                    value={customerData.notes}
                    onChange={(e) => handleInputChange('notes', e.target.value)}
                    rows={3}
                    className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-primary-500 focus:ring-primary-500 sm:text-sm"
                    placeholder="Additional notes about this customer..."
                  />
                </div>
                
                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={customerData.isActive}
                    onChange={(e) => handleInputChange('isActive', e.target.checked)}
                    className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded"
                  />
                  <label htmlFor="isActive" className="ml-2 block text-sm text-gray-900">
                    Customer is not archived
                  </label>
                </div>
              </fieldset>
              
              <AddressValidationNotice validation={addressValidation} onAccept={useSuggestedAddress} disabled={isLoading} />
              <div className="flex justify-end space-x-3 mt-6">
                <button
                  onClick={closeEditor}
                  className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleEditCustomer}
                  disabled={isLoading || !formDirty}
                  className="px-4 py-2 bg-primary-600 text-white rounded-md hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* View Customer Modal */}
      {showViewModal && selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-600/50 p-0 sm:p-4">
          <div role="dialog" aria-modal="true" aria-label="Customer Details" className="flex h-full w-full min-w-0 flex-col overflow-hidden border bg-white shadow-lg sm:h-[min(92dvh,900px)] sm:max-w-4xl sm:rounded-lg">
              <div className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
                <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-primary-700">Customer Details</p><h3 className="truncate text-lg font-semibold text-gray-900" title={selectedCustomer.name || ''}>{selectedCustomer.name || 'Name not provided'}</h3><p className="text-xs text-gray-600">{lifecycleLabel(selectedCustomer)} · {notArchived(selectedCustomer) ? 'Not archived' : 'Archived'}</p></div>
                <button
                  onClick={closeCustomerView}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <span className="sr-only">Close</span>
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <nav role="tablist" aria-label="Customer detail sections" className="flex shrink-0 gap-1 overflow-x-auto border-b px-3 py-2 sm:px-5">{['Overview','Properties','Communications','Administration'].map(name=><button key={name} role="tab" type="button" aria-selected={detailTab===name} tabIndex={detailTab===name?0:-1} onClick={()=>{setDetailTab(name);if(detailScroll.current)detailScroll.current.scrollTop=0;}} onKeyDown={event=>{const tabs=['Overview','Properties','Communications','Administration'];const index=tabs.indexOf(detailTab);const next=event.key==='ArrowRight'?(index+1)%tabs.length:event.key==='ArrowLeft'?(index+tabs.length-1)%tabs.length:-1;if(next>=0){event.preventDefault();setDetailTab(tabs[next]);if(detailScroll.current)detailScroll.current.scrollTop=0;event.currentTarget.parentElement?.querySelectorAll('[role="tab"]')[next]?.focus();}}} className={`shrink-0 rounded px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 ${detailTab===name?'bg-primary-700 text-white':'text-gray-700 hover:bg-gray-100'}`}>{name}</button>)}</nav>
              <div ref={detailScroll} role="tabpanel" aria-label={`${detailTab} customer details`} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
              <div className={detailTab==='Overview'?'space-y-4':'hidden'}>
                <p className="text-sm text-gray-500">Customer since {formatDate(selectedCustomer.createdAt)}</p>
                
                <div className="border-t pt-4">
                  <dl className="space-y-3">
                    <div>
                      <dt className="text-sm font-medium text-gray-500">Email</dt>
                      <dd className="text-sm text-gray-900">{selectedCustomer.email || 'Not provided'}</dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-gray-500">Phone</dt>
                      <dd className="text-sm text-gray-900">{selectedCustomer.phone || 'Not provided'}</dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-gray-500">Customer address (separate from service properties)</dt>
                      <dd className="text-sm text-gray-900">
                        {selectedCustomer.address ? 
                          `${selectedCustomer.address}, ${selectedCustomer.city}, ${selectedCustomer.state} ${selectedCustomer.zipCode}` : 
                          'Not provided'
                        }
                      </dd>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div><dt className="text-sm font-medium text-gray-500">Service properties</dt><dd className="text-sm text-gray-900">{selectedCustomer.propertySummary?.count ?? 'Unavailable'}</dd></div>
                      <div><dt className="text-sm font-medium text-gray-500">Recorded appointments</dt><dd className="text-sm text-gray-900">{activityQuery.data?.activity ? activityQuery.data.activity.appointmentCount : activityQuery.isPending ? 'Loading…' : 'Unavailable'}</dd></div>
                      <div><dt className="text-sm font-medium text-gray-500">Last completed service</dt><dd className="text-sm text-gray-900">{activityQuery.data?.activity ? activityQuery.data.activity.lastServiceDate ? formatDate(activityQuery.data.activity.lastServiceDate) : 'No completed service' : activityQuery.isPending ? 'Loading…' : 'Unavailable'}</dd></div>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-gray-500">Archive status</dt>
                      <dd className="text-sm">
                        <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                          notArchived(selectedCustomer)
                            ? 'bg-green-100 text-green-800' 
                            : 'bg-gray-100 text-gray-800'
                        }`}>
                          {notArchived(selectedCustomer) ? 'Not archived' : 'Archived'}
                        </span>
                      </dd>
                    </div>
                    {selectedCustomer.notes && (
                      <div>
                        <dt className="text-sm font-medium text-gray-500">Notes <NoteVisibilityBadge audience="management" /></dt>
                        <dd className="text-sm text-gray-900">{selectedCustomer.notes}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              </div>
              <div className={detailTab==='Properties'?'space-y-3':'hidden'}><p className="text-sm font-medium text-gray-700">{selectedCustomer.propertySummary?.count ?? '—'} saved service properties</p><ServicePropertyDirectory customerId={selectedCustomer.id} value={selectedPropertyId} onSelect={property=>setSelectedPropertyId(property?.id || '')} allowEditing={can('customers.manage')} autoSelectDefault /><PropertyProfile customerId={selectedCustomer.id} propertyId={selectedPropertyId || undefined} selectionManaged canManage={can('customers.manage')} /></div>
              <div className={detailTab==='Communications'?'space-y-4':'hidden'}>{canManage() && <><p className="text-sm text-gray-700">Invoice reminder email consent: <strong>{selectedCustomer.emailConsent === true ? 'Recorded' : 'Not recorded'}</strong>. Change this in Edit Customer.</p><CustomerSmsConsent key={selectedCustomer.id} customer={selectedCustomer} /><CustomerPortalAccess key={`portal-${selectedCustomer.id}`} customer={selectedCustomer} /></>}{!canManage() && <p className="text-sm text-gray-600">Communication settings require customer management access.</p>}</div>
              <div className={detailTab==='Administration'?'space-y-4':'hidden'}>{can('customers.manage') && <CustomerLifecycleControl key={selectedCustomer.id} customer={selectedCustomer} onSaved={retainCustomer} />}</div>
              </div>
              <div className="flex shrink-0 justify-end space-x-3 border-t bg-white px-4 py-3 sm:px-5">
                <button
                  onClick={closeCustomerView}
                  className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                >
                  Close
                </button>
                {canManage() && <button
                  onClick={async () => { if (await confirmDiscard()) { setShowViewModal(false); openEditModal(selectedCustomer); } }}
                  className="px-4 py-2 bg-primary-600 text-white rounded-md hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  Edit Customer
                </button>}
              </div>
          </div>
        </div>
      )}
    </Motion.div>
  );
};

export default CustomerManagementPage;
