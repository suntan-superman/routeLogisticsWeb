import { useCallback } from 'react';
const today = new Date();
const date = [today.getFullYear(), String(today.getMonth()+1).padStart(2,'0'), String(today.getDate()).padStart(2,'0')].join('-');
const customer = { id: 'pw-sfqa-customer', name: 'Synthetic Calendar Customer', phone: '(661) 555-0142', address: '100 Test Street' };
const job = { id: 'pw-sfqa-job', customerId: customer.id, customerName: customer.name, serviceType: 'Synthetic HVAC Service', status: 'scheduled', priority: 'medium', date, time: '10:00', estimatedDuration: 2, address: customer.address, notes: 'Synthetic calendar fixture only.', totalCost: 125 };
export function useWorkspaceQuery(key) {
  const resource = Array.isArray(key) ? key[0] : key;
  const data = resource === 'jobs' ? { jobs: [job], hasMore: false } : resource === 'customers' ? { customers: [customer] } : resource === 'job' ? { job, customer } : {};
  return { data, error: null, isLoading: false, readable: true, scopeId: 'pw-sfqa-scope', refetch: async () => ({ data }), setData: () => {}, invalidate: async () => {} };
}
export function useInvalidateWorkspace() { return useCallback(async () => {}, []); }
