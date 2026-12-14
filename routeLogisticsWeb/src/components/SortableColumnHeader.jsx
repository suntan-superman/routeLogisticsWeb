import React from 'react';

export default function SortableColumnHeader({ label, column, sortBy, direction, onSort, className = '', align = 'left' }) {
  const selected = sortBy === column;
  const nextDirection = selected && direction === 'asc' ? 'descending' : 'ascending';
  return <th scope="col" aria-sort={selected ? direction === 'asc' ? 'ascending' : 'descending' : 'none'} className={className}>
    <button type="button" onClick={() => onSort(column)} aria-label={`Sort by ${label}, ${nextDirection}`} className={`inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded hover:text-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 ${align === 'right' ? 'w-full justify-end' : ''}`}>
      {label}<span aria-hidden="true" className="text-sm normal-case">{selected ? direction === 'asc' ? '↑' : '↓' : '↕'}</span>
    </button>
  </th>;
}
