import React, { useState, useRef } from 'react';
import toast from 'react-hot-toast';
import { uploadJobPhoto, listJobPhotos, deleteJobPhoto } from '../services/photoService';
import { canManage } from '../services/tenancy';
import { useConfirm } from './ConfirmProvider';
import { useInvalidateWorkspace, useWorkspaceQuery } from '../hooks/useWorkspaceQuery';
import AuthorizedPhotoPreview from './AuthorizedPhotoPreview';
import { callWorkspace } from '../services/workspaceApi';

const JobPhotos = ({ job }) => {
  const photosQuery = useWorkspaceQuery(['job-photos', job.id], () => listJobPhotos(job.id));
  const reportQuery = useWorkspaceQuery(['service-forms', job.id], () => callWorkspace('rlServiceForms', { action: 'read', jobId: job.id }));
  const invalidate = useInvalidateWorkspace();
  const photos = photosQuery.data || [];
  const photoRemovalAllowed = reportQuery.isSuccess && reportQuery.data?.form?.status !== 'completed'
    && !reportQuery.data?.reports?.some(report => report.status === 'completed')
    && !['completed', 'cancelled', 'canceled'].includes(String(job.status || '').toLowerCase());
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const confirm = useConfirm();

  const load = () => photosQuery.refetch();

  const onFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    setBusy(true);
    let failed = 0;
    for (const file of files) {
      try {
        await uploadJobPhoto(job, file);
      } catch (error) {
        failed += 1;
        console.error(error);
        toast.error(`${file.name}: ${error.message}`);
      }
    }
    setBusy(false);
    if (files.length > failed) { toast.success(`${files.length - failed} photo(s) uploaded`); void invalidate(['service-forms']); }
    load();
  };

  const remove = async (photo) => {
    const ok = await confirm({ title: 'Delete photo?', message: "This photo will be permanently removed from the job.", confirmText: 'Delete photo' });
    if (!ok) return;
    try {
      await deleteJobPhoto(photo);
      photosQuery.setData(previous => (previous || []).filter(row => row.id !== photo.id));
      void invalidate(['service-forms']);
    } catch (error) {
      toast.error(error.message || 'Could not delete photo');
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h5 className="text-sm font-medium text-gray-700">Photos ({photos.length})</h5>
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="px-3 py-1 text-sm bg-primary-600 text-white rounded-md hover:bg-primary-700 disabled:opacity-50"
        >
          {busy ? 'Uploading…' : 'Add photos'}
        </button>
        <input ref={inputRef} type="file" accept="image/*" multiple capture="environment" className="hidden" onChange={onFiles} />
      </div>
      {photosQuery.error && <p role="alert" className="text-sm text-red-700">{photosQuery.error.message} <button className="underline" onClick={load}>Retry photo list</button></p>}
      {photos.length === 0 ? (
        <p className="text-sm text-gray-500">No photos yet.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((photo) => (
            <figure key={photo.id} className="relative min-w-0 rounded-lg border border-gray-200 p-2">
              <AuthorizedPhotoPreview photo={photo} />
              <figcaption className="mt-2 truncate text-xs text-gray-700" title={photo.caption || 'Job evidence'}>{photo.caption || 'Job evidence'}</figcaption>
              {canManage() && photoRemovalAllowed && (
                <button
                  type="button"
                  onClick={() => remove(photo)}
                  className="btn-danger mt-2 min-h-10 rounded px-3 py-1 text-xs"
                  aria-label="Delete photo"
                >
                  Delete photo
                </button>
              )}
            </figure>
          ))}
        </div>
      )}
    </div>
  );
};

export default JobPhotos;
