// File checks browser me fast feedback dete hain. Backend phir bhi actual file
// decode karta hai. Uploads sequence me jaate hain taaki slot limit consistent rahe.
import { useEffect, useRef, useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { errorMessage } from '@/services/api';
import { startupImageBytes, startupImageLimits } from '../../../shared/startup-options.js';

const types = {
  LOGO: 'Startup logo',
  COVER: 'Cover image',
  SCREENSHOT: 'Product screenshots',
};
const accepted = ['image/jpeg', 'image/png', 'image/webp'];

export function ImageUpload({ startup, onChange, onBusyChange, disabled = false }) {
  const { request } = useAuth();
  const [progress, setProgress] = useState(null);
  const [failure, setFailure] = useState('');
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function upload(event, kind) {
    const files = Array.from(event.target.files);
    event.target.value = '';
    if (!files.length || controller.current) return;
    const count = startup.images.filter((image) => image.kind === kind).length;
    if (kind === 'SCREENSHOT' && count + files.length > startupImageLimits.SCREENSHOT) {
      setFailure('You can upload up to five screenshots.');
      return;
    }
    if (files.some((file) => !accepted.includes(file.type) || file.size > startupImageBytes)) {
      setFailure('Choose JPEG, PNG or WebP images up to 5 MB each.');
      return;
    }

    setFailure('');
    const operation = new AbortController();
    controller.current = operation;
    onBusyChange(true);
    try {
      for (const [index, file] of files.entries()) {
        const body = new FormData();
        body.append('image', file);
        setProgress({ label: types[kind], percent: Math.floor((100 * index) / files.length) });
        const result = await request(`/startups/${startup.id}/images/${kind.toLowerCase()}`, {
          method: 'POST',
          data: body,
          signal: operation.signal,
          timeout: 30_000,
          onUploadProgress: ({ progress: fraction }) => {
            if (fraction != null)
              setProgress({
                label: types[kind],
                percent: Math.round((100 * (index + fraction)) / files.length),
              });
          },
        });
        onChange(result.startup);
      }
      toast.success('Images saved.');
    } catch (error) {
      if (!operation.signal.aborted)
        setFailure(errorMessage(error, 'The upload could not be completed.'));
    } finally {
      controller.current = null;
      if (!operation.signal.aborted) {
        setProgress(null);
        onBusyChange(false);
      }
    }
  }

  async function remove(imageId) {
    if (controller.current) return;
    const operation = new AbortController();
    controller.current = operation;
    onBusyChange(true);
    setFailure('');
    setProgress({ label: 'Removing image', percent: null });
    try {
      const result = await request(`/startups/${startup.id}/images/${imageId}`, {
        method: 'DELETE',
        signal: operation.signal,
      });
      onChange(result.startup);
      toast.success('Image removed.');
    } catch (error) {
      if (!operation.signal.aborted)
        setFailure(errorMessage(error, 'The image could not be removed.'));
    } finally {
      controller.current = null;
      if (!operation.signal.aborted) {
        setProgress(null);
        onBusyChange(false);
      }
    }
  }

  if (!startup?.id)
    return (
      <p className="text-sm text-muted-foreground">
        Save a draft to upload a logo, cover, and up to five product screenshots.
      </p>
    );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        JPEG, PNG or WebP, up to 5 MB each. Use images you’re comfortable publishing.
      </p>
      {failure && (
        <p role="alert" className="field-error">
          {failure}
        </p>
      )}
      {progress && (
        <div role="status" className="text-sm">
          {progress.label}
          {progress.percent == null ? '…' : ` · ${progress.percent}% uploaded`}
          {progress.percent != null && (
            <progress
              className="ml-2 h-2 w-24 accent-primary"
              max="100"
              value={progress.percent}
              aria-label="Upload progress"
            />
          )}
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        {Object.entries(types).map(([kind, label]) => {
          const images = startup.images.filter((image) => image.kind === kind);
          const inputId = `startup-image-${kind}`;
          const full = kind === 'SCREENSHOT' && images.length >= startupImageLimits.SCREENSHOT;
          return (
            <div key={kind} className="min-w-0 rounded-md border border-border p-3">
              <label className="flex items-center gap-1.5 text-sm font-semibold" htmlFor={inputId}>
                <ImageUp size={15} aria-hidden="true" />
                {label}
              </label>
              <input
                id={inputId}
                type="file"
                accept={accepted.join(',')}
                multiple={kind === 'SCREENSHOT'}
                disabled={disabled || Boolean(progress) || full}
                onChange={(event) => upload(event, kind)}
                className="mt-2 w-full min-w-0 text-xs file:rounded-md file:border file:border-border file:bg-muted file:p-2 file:text-deep"
              />
              {full && (
                <p className="mt-1 text-xs text-muted-foreground">Five screenshots uploaded.</p>
              )}
              {images.map((image, index) => (
                <div key={image.id} className="mt-2 flex items-center gap-2">
                  {image.url ? (
                    <img
                      src={image.url}
                      alt={label}
                      className="h-12 w-16 rounded border border-border object-contain"
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground">Image stored</span>
                  )}
                  <Button
                    variant="outline"
                    className="!px-2.5"
                    disabled={disabled || Boolean(progress)}
                    onClick={() => remove(image.id)}
                    aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
