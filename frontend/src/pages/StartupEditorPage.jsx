// Form React Hook Form se draft values rakhta hai. Publish se pehle edits save
// hote hain aur API required fields check karti hai. Failed publish draft ko preserve karta hai.
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Eye, Save, Upload } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ConfirmationDialog } from '@/components/ConfirmationDialog';
import { ImageUpload } from '@/components/ImageUpload';
import { ErrorState, LoadingSkeleton } from '@/components/MarketStates';
import { StartupContent } from '@/components/StartupContent';
import { StartupFields } from '@/components/StartupFields';
import { formPayload, initialFields, startupFieldNames } from '@/lib/startup-form';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { useResource } from '@/hooks/use-resource';
import { errorMessage } from '@/services/api';

export function StartupEditorPage({ editing = false }) {
  const { startupId } = useParams();
  const { request } = useAuth();
  const { data, loading, error, retry } = useResource(
    editing ? `/startups/${startupId}/preview` : null,
    request,
  );
  return (
    <main className="site-container max-w-5xl py-8 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight">
        {editing ? 'Edit startup' : 'List your startup'}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Save your work as a draft, preview the listing, and publish when ready.
      </p>
      <div className="mt-5">
        {loading ? (
          <LoadingSkeleton count={1} />
        ) : error ? (
          <ErrorState
            title="Could not open this listing"
            message={errorMessage(error, 'Try again in a moment.')}
            retry={retry}
          />
        ) : data?.startup.status === 'ARCHIVED' ? (
          <ErrorState title="This listing is archived" message="Archived listings are read-only." />
        ) : (
          <StartupForm key={startupId ?? 'new'} initial={data?.startup} />
        )}
      </div>
    </main>
  );
}

function StartupForm({ initial }) {
  const { request } = useAuth();
  const navigate = useNavigate();
  const [startup, setStartup] = useState(initial);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [preview, setPreview] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const {
    register,
    getValues,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: initialFields(initial) });

  async function save(values, publish) {
    if (mediaBusy) return;
    setFailure('');
    let saved;
    try {
      const fields = formPayload(values);
      const result = await request(startup ? `/startups/${startup.id}` : '/startups', {
        method: startup ? 'PATCH' : 'POST',
        data: fields,
      });
      saved = result.startup;
      setStartup(saved);
      if (publish) {
        await request(`/startups/${saved.id}/publish`, { method: 'POST' });
        toast.success('Startup published.');
        navigate(`/startups/${saved.id}`);
      } else {
        toast.success(saved.status === 'PUBLISHED' ? 'Listing updated.' : 'Draft saved.');
        navigate(`/dashboard/startups/${saved.id}/edit`, { replace: true });
      }
    } catch (error) {
      setFailure(error.response?.data?.error?.message ?? 'The startup could not be saved.');
      for (const detail of error.response?.data?.error?.details ?? []) {
        const field = detail.field?.split('.')[0];
        if (startupFieldNames.has(field))
          setError(field, { type: 'server', message: detail.message });
      }
      // Publish fail hone par saved draft ka ID isi form me rehta hai, retry duplicate nahi banata.
    }
  }

  const published = startup?.status === 'PUBLISHED';
  async function deleteDraft() {
    setDeleting(true);
    try {
      await request('/startups/' + startup.id, { method: 'DELETE' });
      navigate('/dashboard', { replace: true });
    } catch (error) {
      setFailure(error.response?.data?.error?.message ?? 'The draft could not be deleted.');
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }
  return (
    <>
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit((values) => save(values, false))}
      >
        <StartupFields register={register} errors={errors} />
        <section className="card">
          <h2 className="mb-3 text-lg font-semibold">Images</h2>
          <ImageUpload
            startup={startup}
            onChange={setStartup}
            onBusyChange={setMediaBusy}
            disabled={isSubmitting || mediaBusy}
          />
        </section>
        {failure && (
          <p role="alert" className="field-error rounded-md border border-border bg-white p-3">
            {failure}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={isSubmitting || mediaBusy}
            onClick={() =>
              setPreview({ ...startup, ...formPayload(getValues()), images: startup?.images ?? [] })
            }
          >
            <Eye size={16} aria-hidden="true" />
            Preview
          </Button>
          <Button
            type="submit"
            variant={published ? 'solid' : 'outline'}
            disabled={isSubmitting || mediaBusy}
          >
            <Save size={16} aria-hidden="true" />
            {isSubmitting ? 'Saving…' : published ? 'Save changes' : 'Save Draft'}
          </Button>
          {!published && (
            <Button
              variant="solid"
              disabled={isSubmitting || mediaBusy}
              onClick={handleSubmit((values) => save(values, true))}
            >
              <Upload size={16} aria-hidden="true" />
              Publish
            </Button>
          )}
          {startup?.status === 'DRAFT' && (
            <Button
              variant="outline"
              disabled={isSubmitting || mediaBusy}
              onClick={() => setConfirmDelete(true)}
            >
              Delete draft
            </Button>
          )}
        </div>
      </form>
      {preview && (
        <ConfirmationDialog title="Listing preview" wide onClose={() => setPreview(null)}>
          <StartupContent startup={preview} />
        </ConfirmationDialog>
      )}
      {confirmDelete && (
        <ConfirmationDialog
          title="Delete startup draft"
          confirmLabel="Delete draft"
          pending={deleting}
          onClose={() => setConfirmDelete(false)}
          confirm={deleteDraft}
        >
          <p className="text-sm">This removes the draft and its uploaded images.</p>
        </ConfirmationDialog>
      )}
    </>
  );
}
