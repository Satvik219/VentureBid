// Private PDF API se blob ki tarah aata hai. Viewer temporary object URL ko close par release karta hai.
import { useCallback, useEffect, useRef, useState } from 'react';
import { FileLock2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { errorMessage } from '@/services/api';
import { StartupChat } from '@/components/StartupChat';
import { PdfPreview } from '@/components/PdfPreview';

const types = {
  PITCH_DECK: 'Pitch deck',
  BUSINESS_PLAN: 'Business plan',
  FINANCIAL_REPORT: 'Financial report',
  FINANCIAL_PROJECTION: 'Financial projection',
  MARKET_RESEARCH: 'Market research',
  TECHNICAL_DOCUMENTATION: 'Technical documentation',
  ARCHITECTURE: 'Architecture',
  PRODUCT_ROADMAP: 'Product roadmap',
  DEPLOYMENT_GUIDE: 'Deployment guide',
  SOFTWARE_LICENSE: 'Software licence',
  OWNERSHIP_DECLARATION: 'Ownership declaration',
  TERM_SHEET: 'Private term sheet',
};
const visibility = {
  OWNER_ONLY: 'Founder only',
  PUBLIC_APPROVED: 'Public approved',
  AUTHORIZED_PARTICIPANTS: 'Approved participants',
};
const statusLabel = {
  PENDING: 'Queued',
  PROCESSING: 'Processing',
  READY: 'Ready',
  FAILED: 'Processing failed',
  NEEDS_OCR: 'Needs OCR',
};

export function StartupDataRoom({ startupId, inSidebar = false }) {
  const { status } = useAuth();
  if (status !== 'authenticated')
    return (
      <section className={inSidebar ? 'card' : 'card mt-5'} id="data-room">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <FileLock2 size={18} aria-hidden="true" />
          Data Room
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Sign in to review documents or use Ask This Startup.
        </p>
        <Button variant="solid" className="mt-3" asChild>
          <Link to="/login">Sign in</Link>
        </Button>
      </section>
    );
  return <AuthorizedRoom key={startupId} startupId={startupId} inSidebar={inSidebar} />;
}

function AuthorizedRoom({ startupId, inSidebar }) {
  const { request } = useAuth();
  const path = '/startups/' + startupId;
  const [room, setRoom] = useState(null);
  const [requests, setRequests] = useState([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [uploadProgress, setUploadProgress] = useState(null);
  const [preview, setPreview] = useState(null);
  const previewRequest = useRef(null);
  const [deleteId, setDeleteId] = useState(null);
  const refresh = useCallback(
    async (signal) => {
      const next = await request(path + '/data-room', { signal });
      const access = next.isOwner ? await request(path + '/access-requests', { signal }) : null;
      if (!signal?.aborted) {
        setRoom(next);
        setRequests(access?.requests ?? []);
      }
    },
    [path, request],
  );

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).catch((error) => {
      if (!controller.signal.aborted)
        setFailure(errorMessage(error, 'The data room could not be loaded.'));
    });
    return () => controller.abort();
  }, [refresh]);

  const processing = room?.documents.some(
    (doc) => doc.allowAi && ['PENDING', 'PROCESSING'].includes(doc.status),
  );
  const pendingAccess = room?.access?.status === 'PENDING';
  useEffect(() => {
    if (!processing && !pendingAccess) return;
    const controller = new AbortController();
    const timer = setInterval(() => refresh(controller.signal).catch(() => {}), 6000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [processing, pendingAccess, refresh]);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );

  useEffect(() => () => previewRequest.current?.abort(), []);

  async function mutate(operation) {
    setFailure('');
    setBusy(true);
    try {
      await operation();
      await refresh();
    } catch (error) {
      setFailure(errorMessage(error, 'The data room action could not be completed.'));
    } finally {
      setBusy(false);
      setUploadProgress(null);
    }
  }

  async function showDocument(id, name, page) {
    previewRequest.current?.abort();
    const controller = new AbortController();
    previewRequest.current = controller;
    setFailure('');
    setPreview(null);
    try {
      const pdf = await request('/documents/' + id + '/access', {
        responseType: 'blob',
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (pdf.type !== 'application/pdf') throw new Error('Expected PDF');
      setPreview({ name, pdf, url: URL.createObjectURL(pdf), page });
    } catch {
      if (!controller.signal.aborted) {
        setFailure('The PDF could not be opened. Your document access may have changed.');
      }
    } finally {
      if (previewRequest.current === controller) previewRequest.current = null;
    }
  }

  return (
    <div
      className={`grid min-w-0 items-start gap-x-5 gap-y-[15px] ${
        inSidebar ? '' : 'mt-5 lg:grid-cols-2'
      }`}
      id="data-room"
    >
      <section className="card min-w-0 space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <FileLock2 size={18} className="text-primary" aria-hidden="true" />
          Data Room
        </h2>
        {failure && (
          <p role="alert" className="field-error">
            {failure}
          </p>
        )}
        {!room &&
          (failure ? (
            <Button variant="outline" onClick={() => mutate(async () => {})}>
              Retry
            </Button>
          ) : (
            <p role="status" className="text-sm">
              Loading documents…
            </p>
          ))}
        {room && !room.isOwner && !room.isDemo && (
          <div className="text-sm">
            {room.access ? (
              <p>Access request · {room.access.status.toLowerCase()}</p>
            ) : (
              <Button
                variant="solid"
                disabled={busy}
                onClick={() => mutate(() => request(path + '/access-requests', { method: 'POST' }))}
              >
                Request access
              </Button>
            )}
          </div>
        )}
        {room?.documents.length === 0 && (
          <p className="text-sm text-muted-foreground">No documents are available to you yet.</p>
        )}
        {room?.documents.map((doc) => (
          <div key={doc.id} className="rounded-lg border border-border p-3">
            <p className="break-all text-sm font-semibold">{doc.name}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {types[doc.type]} · {new Date(doc.createdAt).toLocaleDateString()} ·{' '}
              {visibility[doc.visibility]} ·{' '}
              {doc.allowAi ? statusLabel[doc.status] : 'AI processing off'}
            </p>
            {room.isOwner && doc.errorCode && (
              <p className="mt-1 text-xs text-muted-foreground">
                {doc.errorCode.replaceAll('_', ' ').toLowerCase()}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => showDocument(doc.id, doc.name)}>
                Preview PDF
              </Button>
              {room.isOwner && !room.isDemo && deleteId !== doc.id && (
                <Button variant="outline" disabled={busy} onClick={() => setDeleteId(doc.id)}>
                  Delete
                </Button>
              )}
              {deleteId === doc.id && (
                <>
                  <Button
                    variant="solid"
                    disabled={busy}
                    onClick={() =>
                      mutate(async () => {
                        await request('/documents/' + doc.id, { method: 'DELETE' });
                        setPreview(null);
                        setDeleteId(null);
                      })
                    }
                  >
                    Delete PDF
                  </Button>
                  <Button variant="outline" onClick={() => setDeleteId(null)}>
                    Cancel
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
        {preview && <PdfPreview key={preview.url} {...preview} onClose={() => setPreview(null)} />}
        {room?.isOwner && !room.isDemo && (
          <>
            <DocumentUpload
              requests={requests}
              busy={busy}
              progress={uploadProgress}
              onUpload={(data) =>
                mutate(async () => {
                  await request(path + '/documents', {
                    method: 'POST',
                    data,
                    timeout: 35000,
                    onUploadProgress: ({ progress }) => {
                      if (progress != null) setUploadProgress(Math.round(progress * 100));
                    },
                  });
                })
              }
            />
            <section className="space-y-3 border-t border-border pt-3">
              <h3 className="text-sm font-semibold">Access requests</h3>
              {!requests.length && (
                <p className="text-sm text-muted-foreground">No access requests yet.</p>
              )}
              {requests.map((item) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
                  key={item.id}
                >
                  <div>
                    <p className="font-semibold">{item.user.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.user.email} · {item.status.toLowerCase()}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {(item.status === 'PENDING'
                      ? ['APPROVED', 'REJECTED']
                      : item.status === 'APPROVED'
                        ? ['REVOKED']
                        : []
                    ).map((decision) => (
                      <Button
                        variant={decision === 'APPROVED' ? 'solid' : 'outline'}
                        key={decision}
                        disabled={busy}
                        onClick={() =>
                          mutate(() =>
                            request('/access-requests/' + item.id, {
                              method: 'PATCH',
                              data: { status: decision },
                            }),
                          )
                        }
                      >
                        {{ APPROVED: 'Approve', REJECTED: 'Reject', REVOKED: 'Revoke' }[decision]}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
      </section>
      {room && <StartupChat startupId={startupId} onSource={showDocument} />}
    </div>
  );
}

function DocumentUpload({ requests, busy, progress, onUpload }) {
  const [type, setType] = useState('PITCH_DECK');
  const term = type === 'TERM_SHEET';
  return (
    <form
      className="space-y-3 border-t border-border pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        data.set('allowAi', data.has('allowAi') ? 'true' : 'false');
        if (term) data.set('visibility', 'AUTHORIZED_PARTICIPANTS');
        onUpload(data);
      }}
    >
      <h3 className="text-sm font-semibold">Add a PDF</h3>
      <p className="text-xs leading-5 text-muted-foreground">
        Remove passwords, API keys, bank details, home addresses, tax identifiers, customer data and
        confidential source code before uploading.
      </p>
      <label className="block text-sm">
        PDF document
        <input
          className="field mt-1"
          name="file"
          type="file"
          accept="application/pdf,.pdf"
          required
          disabled={busy}
        />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          Document type
          <select
            className="field mt-1"
            name="type"
            value={type}
            disabled={busy}
            onChange={(event) => setType(event.target.value)}
          >
            {Object.entries(types).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {term ? (
          <label className="text-sm">
            Approved participant
            <select required name="restrictedUserId" className="field mt-1">
              <option value="">Select a participant</option>
              {requests
                .filter((item) => item.status === 'APPROVED')
                .map((item) => (
                  <option key={item.id} value={item.userId}>
                    {item.user.name} · {item.user.email}
                  </option>
                ))}
            </select>
          </label>
        ) : (
          <label className="text-sm">
            Visibility
            <select
              required
              className="field mt-1"
              name="visibility"
              disabled={busy}
              defaultValue=""
            >
              <option value="">Choose visibility</option>
              {Object.entries(visibility).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label className="flex items-start gap-2 text-xs leading-5">
        <input className="mt-1 accent-primary" type="checkbox" name="allowAi" disabled={busy} />I
        allow authorized document excerpts to be processed by Google Gemini for embeddings and
        answers.
      </label>
      <Button variant="solid" type="submit" disabled={busy}>
        {busy ? 'Working…' : 'Upload PDF'}
      </Button>
      {progress != null && (
        <progress
          max="100"
          value={progress}
          aria-label="PDF upload progress"
          className="ml-2 accent-primary"
        />
      )}
    </form>
  );
}
