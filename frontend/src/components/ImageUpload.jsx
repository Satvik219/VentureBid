// Preview browser me object URL se banta hai; FormData boundary Axios/browser set karte hain.
import { useEffect, useRef, useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { errorMessage, publicRequest } from '@/services/api';
import {
  startupImageBytes,
  startupImageLimits,
  startupImageTypes,
  startupLogoBytes,
} from '../../../shared/startup-options.js';

const types = { LOGO: 'Startup logo', COVER: 'Cover image', SCREENSHOT: 'Product screenshots' };
const defaults = {
  imageBytes: startupImageBytes,
  logoBytes: startupLogoBytes,
  screenshots: startupImageLimits.SCREENSHOT,
};
const mb = (bytes) => Number((bytes / 1024 ** 2).toFixed(2));

export function ImageUpload({ startup, onChange, onBusyChange, disabled = false }) {
  const { request } = useAuth();
  const [limits, setLimits] = useState(defaults);
  const [pending, setPending] = useState(null);
  const [progress, setProgress] = useState(null);
  const [failure, setFailure] = useState('');
  const controller = useRef(null);
  const previews = useRef([]);

  useEffect(() => {
    const abort = new AbortController();
    publicRequest('/startups/image-limits', { signal: abort.signal })
      .then(setLimits)
      .catch(() => {});
    return () => {
      abort.abort();
      controller.current?.abort();
      previews.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function select(files, kind, replaceId) {
    if (!files.length || controller.current || disabled) return;
    const size = kind === 'LOGO' ? limits.logoBytes : limits.imageBytes;
    const count = startup.images.filter((image) => image.kind === kind).length;
    if (
      (!replaceId && kind === 'SCREENSHOT' && count + files.length > limits.screenshots) ||
      ((replaceId || kind !== 'SCREENSHOT') && files.length !== 1)
    ) {
      setFailure(
        kind === 'SCREENSHOT' && !replaceId
          ? 'You can upload up to ' + limits.screenshots + ' screenshots.'
          : 'Select one image.',
      );
      return;
    }
    if (files.some((file) => !startupImageTypes.includes(file.type) || file.size > size)) {
      setFailure('Choose JPEG, PNG or WebP images up to ' + mb(size) + ' MB each.');
      return;
    }
    previews.current.forEach((url) => URL.revokeObjectURL(url));
    previews.current = files.map((file) => URL.createObjectURL(file));
    setPending({
      kind,
      replaceId,
      items: files.map((file, i) => ({ file, url: previews.current[i] })),
    });
    setFailure('');
  }

  function discard() {
    previews.current.forEach((url) => URL.revokeObjectURL(url));
    previews.current = [];
    setPending(null);
  }

  async function run(label, operation) {
    if (controller.current || disabled) return;
    const abort = new AbortController();
    controller.current = abort;
    onBusyChange(true);
    setFailure('');
    setProgress({ label, percent: null });
    try {
      await operation(abort.signal);
    } catch (error) {
      if (!abort.signal.aborted)
        setFailure(
          errorMessage(
            error,
            'The image operation could not be completed. Choose Retry to try again.',
          ),
        );
    } finally {
      controller.current = null;
      if (!abort.signal.aborted) {
        setProgress(null);
        onBusyChange(false);
      }
    }
  }

  function upload() {
    const { kind, replaceId, items } = pending;
    return run(types[kind], async (signal) => {
      for (const [index, { file }] of items.entries()) {
        const data = new FormData();
        data.append('image', file);
        const suffix = replaceId ? '?replace=' + encodeURIComponent(replaceId) : '';
        const result = await request(
          '/startups/' + startup.id + '/images/' + kind.toLowerCase() + suffix,
          {
            method: 'POST',
            data,
            signal,
            timeout: 30_000,
            onUploadProgress: ({ progress: fraction }) => {
              if (fraction != null)
                setProgress({
                  label: types[kind],
                  percent: Math.round((100 * (index + fraction)) / items.length),
                });
            },
          },
        );
        onChange(result.startup);
        setPending({ kind, replaceId, items: items.slice(index + 1) });
      }
      discard();
    });
  }

  if (!startup?.id)
    return (
      <p className="text-sm text-muted-foreground">
        Save a draft to upload a logo, cover, and up to {limits.screenshots} product screenshots.
      </p>
    );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        JPEG, PNG or WebP. Logos up to {mb(limits.logoBytes)} MB, other images up to{' '}
        {mb(limits.imageBytes)} MB.
      </p>
      {failure && (
        <p role="alert" className="field-error">
          {failure}
        </p>
      )}
      {progress && (
        <p role="status" className="text-sm">
          {progress.label}
          {progress.percent == null ? '…' : ' · ' + progress.percent + '% uploaded'}
          {progress.percent != null && (
            <progress
              className="ml-2 h-2 w-24 accent-primary"
              max="100"
              value={progress.percent}
              aria-label="Upload progress"
            />
          )}
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        {Object.entries(types).map(([kind, label]) => {
          const images = startup.images.filter((image) => image.kind === kind);
          const full = kind === 'SCREENSHOT' && images.length >= limits.screenshots;
          return (
            <div key={kind} className="min-w-0 rounded-md border border-border p-3">
              <label
                className="flex items-center gap-1.5 text-sm font-semibold"
                htmlFor={'startup-image-' + kind}
              >
                <ImageUp size={15} aria-hidden="true" />
                {label}
              </label>
              <div
                className="mt-2 rounded-md border border-dashed border-primary/40 p-2"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  if (!full) select(Array.from(event.dataTransfer.files), kind);
                }}
              >
                <input
                  id={'startup-image-' + kind}
                  type="file"
                  accept={startupImageTypes.join(',')}
                  multiple={kind === 'SCREENSHOT'}
                  disabled={disabled || full}
                  onChange={(event) => {
                    select(Array.from(event.target.files), kind);
                    event.target.value = '';
                  }}
                  className="w-full min-w-0 text-xs file:rounded-md file:border-0 file:bg-primary file:p-2 file:text-white"
                />
              </div>
              {full && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {limits.screenshots} screenshots uploaded.
                </p>
              )}
              {images.map((image, index) => (
                <div key={image.id} className="mt-2 flex flex-wrap items-center gap-2">
                  {image.url && (
                    <img
                      src={image.url}
                      alt={label}
                      className="h-12 w-16 rounded border border-border object-contain"
                    />
                  )}
                  <label className="cursor-pointer text-xs font-semibold text-primary">
                    Replace
                    <input
                      className="sr-only"
                      type="file"
                      accept={startupImageTypes.join(',')}
                      disabled={disabled}
                      aria-label={'Replace ' + label.toLowerCase() + ' ' + (index + 1)}
                      onChange={(event) => {
                        select(Array.from(event.target.files), kind, image.id);
                        event.target.value = '';
                      }}
                    />
                  </label>
                  <Button
                    variant="outline"
                    className="!px-2.5"
                    disabled={disabled}
                    onClick={() =>
                      run('Removing image', async (signal) => {
                        const result = await request(
                          '/startups/' + startup.id + '/images/' + image.id,
                          { method: 'DELETE', signal },
                        );
                        onChange(result.startup);
                      })
                    }
                    aria-label={'Remove ' + label.toLowerCase() + ' ' + (index + 1)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {pending?.items.length > 0 && (
        <div className="space-y-3 rounded-md border border-border p-3">
          <p className="text-sm font-semibold">Preview {types[pending.kind].toLowerCase()}</p>
          <div className="flex flex-wrap gap-2">
            {pending.items.map(({ file, url }) => (
              <img
                key={url}
                src={url}
                alt={file.name}
                className="h-20 w-28 rounded object-contain"
              />
            ))}
          </div>
          <Button variant="solid" disabled={disabled} onClick={upload}>
            {failure ? 'Retry upload' : 'Upload images'}
          </Button>
          <Button variant="outline" className="ml-2" disabled={disabled} onClick={discard}>
            Discard selection
          </Button>
        </div>
      )}
    </div>
  );
}
