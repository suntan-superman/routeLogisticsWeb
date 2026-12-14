import React from 'react';
import SelectControl from './SelectControl';
import SortableColumnHeader from './SortableColumnHeader';

const statuses = ['all', 'draft', 'submitted-for-review', 'approved', 'approved-for-delivery', 'sent', 'declined', 'converted'];
const label = status => status === 'submitted-for-review' ? 'Awaiting management review' : status === 'draft' ? 'Draft (not submitted)' : status.replaceAll('-', ' ');
const currency = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((cents || 0) / 100);

export default function EstimateListPanel({ rows, metrics, view, setView, search, setSearch, status, setStatus, from, setFrom, to, setTo, sort, direction, setSort, onSort, onOpen }) {
  return <section className="space-y-3" aria-label="Estimate list">
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Drafts', metrics.drafts], ['Awaiting review', metrics.awaiting], ['Approved', metrics.approved], ['Sent', metrics.sent]].map(([title, count]) => <div key={title} className="rounded-lg border bg-white p-3"><span className="block text-xs text-gray-600">{title}</span><strong className="text-xl">{count}</strong></div>)}</div>
    <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-white p-3 text-sm">
      <label className="min-w-40 flex-1">Search customer, number or service<input value={search} onChange={event => setSearch(event.target.value)} className="mt-1 w-full rounded border-gray-300" /></label>
      <label>Status<SelectControl value={status} onChange={event => setStatus(event.target.value)} className="mt-1 block rounded border-gray-300">{statuses.map(value => <option key={value} value={value}>{value === 'all' ? 'All statuses' : label(value)}</option>)}</SelectControl></label>
      <label>From<input type="date" value={from} onChange={event => setFrom(event.target.value)} className="mt-1 block rounded border-gray-300" /></label>
      <label>To<input type="date" value={to} onChange={event => setTo(event.target.value)} className="mt-1 block rounded border-gray-300" /></label>
      <label>Sort<SelectControl aria-label="Sort estimates" value={sort} onChange={event => setSort(event.target.value)} className="mt-1 block rounded border-gray-300"><option value="created">Created</option><option value="number">Estimate</option><option value="customer">Customer</option><option value="service">Service</option><option value="status">Status</option><option value="total">Total</option></SelectControl></label>
      <button type="button" className="btn-secondary min-h-11 min-w-11" onClick={() => onSort(sort)} aria-label={`Sort ${direction === 'asc' ? 'descending' : 'ascending'}`} title={`Sort ${direction === 'asc' ? 'descending' : 'ascending'}`}><span aria-hidden="true">{direction === 'asc' ? '↑' : '↓'}</span></button>
      <button type="button" className="rounded border px-3 py-2" onClick={() => setView(view === 'table' ? 'cards' : 'table')}>{view === 'table' ? 'Card view' : 'Table view'}</button>
    </div>
    {view === 'table' && <div className="overflow-x-auto rounded-lg border bg-white"><table className="min-w-full text-left text-sm"><thead className="bg-gray-50 text-gray-700"><tr>{[['Estimate', 'number'], ['Customer', 'customer'], ['Service', 'service'], ['Created', 'created'], ['Status', 'status'], ['Total', 'total']].map(([title, key]) => <SortableColumnHeader key={key} label={title} column={key} sortBy={sort} direction={direction} onSort={onSort} align={key === 'total' ? 'right' : 'left'} className="px-3 py-1 font-semibold" />)}<th scope="col" className="px-3 py-2 font-semibold">Actions</th></tr></thead><tbody className="divide-y">{rows.map(row => <tr key={row.id} className="hover:bg-gray-50"><td className="px-3 py-2 font-medium">{row.estimateNumber || 'Draft — unnumbered'}</td><td className="px-3 py-2">{row.customerName || row.recipient?.name || row.prospect?.name || 'Customer'}</td><td className="px-3 py-2">{row.title || row.serviceType || 'Estimate'}</td><td className="px-3 py-2">{String(row.createdAt || row.updatedAt || '').slice(0, 10) || '—'}</td><td className="px-3 py-2 capitalize">{label(row.status || 'draft')}</td><td className="px-3 py-2 text-right">{Number.isFinite(row.totalCents) ? currency(row.totalCents) : '—'}</td><td className="px-3 py-2"><button type="button" className="text-emerald-700 underline" onClick={() => onOpen(row)}>Open estimate</button></td></tr>)}</tbody></table>{!rows.length && <p className="p-5 text-gray-600">No estimates match these filters.</p>}</div>}
  </section>;
}
