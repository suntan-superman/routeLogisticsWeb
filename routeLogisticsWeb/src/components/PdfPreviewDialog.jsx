import { useEffect, useRef, useState } from 'react';

export default function PdfPreviewDialog({ pdf, title = 'Document PDF', onClose }) {
  const [fullScreen, setFullScreen] = useState(false);
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current?.focus();
    const onKeyDown = event => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  if (!pdf) return null;
  const framedUrl = `${pdf.url}#view=FitH&navpanes=0&toolbar=1`;
  return <div role="presentation" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-2 sm:p-4">
    <section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`flex flex-col rounded-xl bg-white text-gray-900 shadow-2xl ${fullScreen ? 'h-full w-full' : 'h-[90vh] w-[90vw] max-w-none'}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
        <strong className="min-w-0 truncate">{pdf.name}</strong>
        <div className="flex flex-wrap gap-3 text-sm">
          <button type="button" className="underline" onClick={() => setFullScreen(value => !value)}>{fullScreen ? 'Exit full screen' : 'Full screen'}</button>
          <a className="underline" href={framedUrl} target="_blank" rel="noopener noreferrer">Open in new tab</a>
          <button type="button" className="underline" onClick={() => dialog.current?.querySelector('iframe')?.contentWindow?.print?.()}>Print</button>
          <a className="underline" href={pdf.url} download={pdf.name}>Download</a>
          <button type="button" className="underline" onClick={onClose}>Close</button>
        </div>
      </header>
      <iframe title={`${title} preview`} src={framedUrl} className="min-h-0 w-full flex-1" />
    </section>
  </div>;
}
