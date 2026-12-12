import { useRef } from 'react';

export default function MapResizeHandle({ height, onResize, onReset }) {
  const drag = useRef(null);
  const start = event => { drag.current = { y: event.clientY, height }; event.currentTarget.setPointerCapture(event.pointerId); };
  const move = event => { if (drag.current) onResize(drag.current.height + event.clientY - drag.current.y); };
  const stop = () => { drag.current = null; };
  return <div className="flex flex-wrap items-center justify-center gap-3 border-b border-x rounded-b bg-white p-1 text-xs text-gray-700">
    <div role="separator" aria-label="Resize map vertically" aria-orientation="horizontal" aria-valuemin={240} aria-valuemax={900} aria-valuenow={height} tabIndex={0} onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onKeyDown={event => { const step = event.shiftKey ? 50 : 20; if (event.key === 'ArrowDown') { event.preventDefault(); onResize(height + step); } if (event.key === 'ArrowUp') { event.preventDefault(); onResize(height - step); } }} className="min-h-11 min-w-24 cursor-row-resize touch-none rounded px-3 py-2 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600">⋮ Drag to resize ⋮</div>
    <button type="button" onClick={onReset} className="min-h-11 rounded px-2 underline">Reset layout</button>
  </div>;
}
