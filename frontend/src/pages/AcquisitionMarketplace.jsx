// Private offer updates user room se aate hain. UI reconnect par API se latest
// revision padhti hai aur same logical request ka idempotency key reuse karti hai.
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { io } from 'socket.io-client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/MarketStates';
import { useAuth } from '@/hooks/use-auth';
import { useResource } from '@/hooks/use-resource';
import {
  formValues,
  localInput,
  money,
  mutation,
  rupees,
  timeZone,
} from '@/lib/acquisition-marketplace';
import { AcquisitionField as Field } from '@/components/AcquisitionField';
import { errorMessage } from '@/services/api';

const privateEvents = [
  'submitted',
  'revised',
  'countered',
  'accepted',
  'rejected',
  'withdrawn',
  'expired',
].map((action) => `acquisition-offer:${action}`);
const dateLabel = (value) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
const negotiable = (offer) => !offer.isExpired && ['PENDING', 'COUNTERED'].includes(offer.status);
const statusLabel = (value) => value.toLowerCase().replaceAll('_', ' ');
export function ScheduledAuctionReminder({ campaign, compact = false }) {
  const { status, request } = useAuth();
  const signedIn = status === 'authenticated';
  const path = `/campaigns/${campaign.id}/auction-reminder`;
  const { data, retry } = useResource(signedIn ? path : null, request);
  const [saving, setSaving] = useState(false);
  async function subscribe() {
    setSaving(true);
    try {
      await request(path, { method: 'PUT' });
      retry();
      toast.success('Auction reminder set');
    } catch (error) {
      toast.error(errorMessage(error, 'Could not set a reminder.'));
    } finally {
      setSaving(false);
    }
  }
  const button =
    !campaign.isFounder &&
    (signedIn ? (
      <Button variant="outline" disabled={saving || data?.subscribed} onClick={subscribe}>
        <Bell size={16} />
        {data?.subscribed ? 'Reminder set' : 'Remind me'}
      </Button>
    ) : (
      <Button variant="outline" asChild>
        <Link to="/login" state={{ from: `/auctions/${campaign.id}` }}>
          Sign in for a reminder
        </Link>
      </Button>
    ));
  if (compact) return button;
  return (
    <section className="card flex flex-wrap items-center justify-between gap-3 bg-violet-50">
      <div>
        <h2 className="text-lg font-semibold text-deep">Auction scheduled</h2>
        <p className="mt-1 text-sm">
          Bidding opens {dateLabel(campaign.startsAt)} ({timeZone()}).
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Duration{' '}
          {campaign.auctionDurationMinutes ??
            Math.round((new Date(campaign.endsAt) - new Date(campaign.startsAt)) / 60_000)}{' '}
          minutes
        </p>
      </div>
      {button}
    </section>
  );
}

function usePrivateEvents(eventNames, refresh) {
  const { getAccessToken, status } = useAuth();
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    const accessToken = getAccessToken();
    if (!accessToken || status !== 'authenticated') return undefined;
    const socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, {
      auth: { accessToken },
      withCredentials: true,
    });
    const onEvent = (event) => refreshRef.current(event);
    socket.on('connect', () => refreshRef.current());
    for (const name of eventNames) socket.on(name, onEvent);
    return () => socket.disconnect();
  }, [eventNames, getAccessToken, status]);
}

export function MarketplaceOffersPanel({ campaign, onAccepted }) {
  const { status, request, user } = useAuth();
  const { hash } = useLocation();
  const signedIn = status === 'authenticated';
  const path = `/campaigns/${campaign.id}/acquisition-offers`;
  const { data, error, loading, retry } = useResource(signedIn ? path : null, request);
  const offers = data?.offers ?? [];
  useEffect(() => {
    if (!data || !hash) return undefined;
    const frame = requestAnimationFrame(() =>
      document.getElementById(hash.slice(1))?.scrollIntoView(),
    );
    return () => cancelAnimationFrame(frame);
  }, [data, hash]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  usePrivateEvents(privateEvents, (event) => {
    if (!event || event.campaignId === campaign.id) retry();
  });
  const isOpen = campaign.status === 'ACTIVE';
  const submissionsOpen =
    isOpen && (!campaign.offersCloseAt || new Date(campaign.offersCloseAt).getTime() > now);
  const hasOpenOffer = offers.some(
    (offer) => negotiable(offer) && (!offer.expiresAt || new Date(offer.expiresAt).getTime() > now),
  );
  const details = campaign.acquisitionDetails;

  return (
    <section className="space-y-4" id="acquisition-offers">
      <div className="card space-y-3">
        <h2 className="text-xl font-semibold">
          {submissionsOpen
            ? 'Open to offers'
            : isOpen
              ? 'Offer submissions closed'
              : 'Marketplace listing closed'}
        </h2>
        {campaign.marketplaceTerms && (
          <p className="whitespace-pre-wrap text-sm">{campaign.marketplaceTerms}</p>
        )}
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {campaign.expectedPricePaise && (
            <div>
              <dt className="text-muted-foreground">Expected price</dt>
              <dd className="font-semibold">{money(campaign.expectedPricePaise)}</dd>
            </div>
          )}
          {campaign.minimumOfferPaise && (
            <div>
              <dt className="text-muted-foreground">Minimum offer</dt>
              <dd className="font-semibold">{money(campaign.minimumOfferPaise)}</dd>
            </div>
          )}
          {campaign.offersCloseAt && (
            <div>
              <dt className="text-muted-foreground">New offers close</dt>
              <dd className="font-semibold">{dateLabel(campaign.offersCloseAt)}</dd>
            </div>
          )}
        </dl>
        {details && (
          <details className="rounded-lg border border-border p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Assets and transfer terms</summary>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              {[
                ['Included assets', details.assetsIncluded.join(', ')],
                ['Excluded assets', details.assetsExcluded.join(', ')],
                ['Ownership rights', details.sellerOwnershipRights],
                ['Licensing', details.licenseInformation],
                ['Source code', statusLabel(details.sourceCodeAvailability)],
                ['Transfer conditions', details.transferConditions],
                ['Business model', details.businessModel],
                ['Market research', details.marketResearch],
              ]
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label}>
                    <dt className="font-semibold">{label}</dt>
                    <dd className="whitespace-pre-wrap text-muted-foreground">{value}</dd>
                  </div>
                ))}
            </dl>
          </details>
        )}
        {campaign.status !== 'DRAFT' && (
          <p className="text-sm text-muted-foreground">
            Offers are private and non-binding. Transfers require a separate agreement and due
            diligence.
          </p>
        )}
        {!signedIn && submissionsOpen && (
          <Button asChild variant="primary">
            <Link to="/login" state={{ from: `/campaigns/${campaign.id}` }}>
              Sign in to submit an offer
            </Link>
          </Button>
        )}
      </div>
      {signedIn && campaign.status !== 'DRAFT' && (
        <div className="card space-y-3">
          <h2 className="text-xl font-semibold">
            {campaign.isFounder ? 'Compare buyer offers' : 'Your offers'}
          </h2>
          {loading && (
            <p role="status" className="text-sm">
              Loading offers…
            </p>
          )}
          {error && (
            <ErrorState message={errorMessage(error, 'Could not load offers.')} retry={retry} />
          )}
          {!loading && !error && !offers.length && (
            <p className="text-sm text-muted-foreground">No offers yet.</p>
          )}
          {offers.map((offer) => (
            <OfferCard
              key={offer.id}
              offer={offer}
              campaign={campaign}
              userId={user.id}
              canAct={isOpen && (!offer.expiresAt || new Date(offer.expiresAt).getTime() > now)}
              request={request}
              refresh={retry}
              onAccepted={onAccepted}
            />
          ))}
          {!campaign.isFounder && submissionsOpen && !hasOpenOffer && data && (
            <OfferForm action="submit" path={path} request={request} onDone={retry} />
          )}
        </div>
      )}
    </section>
  );
}

function OfferForm({ action, offer, path, request, onDone }) {
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const { value, paise, date } = formValues(form);
    const creating = action === 'submit';
    setBusy(true);
    try {
      const payload = {
        amountPaise: paise('amount'),
        terms: value('terms'),
        expiresAt: date('expiresAt'),
        ...(creating ? { reason: value('reason') } : { revision: offer.revision }),
      };
      const file = form.get('document');
      let body = payload;
      let fingerprint = payload;
      if (file?.size) {
        body = new FormData();
        body.append('offer', JSON.stringify(payload));
        body.append('document', file);
        const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        fingerprint = {
          ...payload,
          file: { name: file.name, digest: Array.from(new Uint8Array(digest)) },
        };
      }
      await mutation(request, path, action === 'revise' ? 'PATCH' : 'POST', fingerprint, body);
      toast.success(
        { submit: 'Offer submitted', counter: 'Counteroffer sent', revise: 'Offer revised' }[
          action
        ],
      );
      onDone();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save the offer.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      className="mt-3 grid gap-3 rounded-xl border border-violet-200 bg-violet-50 p-4 sm:grid-cols-2"
    >
      <Field label="Offer amount (₹)">
        <input
          name="amount"
          className="field"
          type="number"
          min="0.01"
          step="0.01"
          required
          defaultValue={rupees(offer?.amountPaise)}
        />
      </Field>
      <Field label={`Optional expiration (${timeZone()})`}>
        <input
          name="expiresAt"
          className="field"
          type="datetime-local"
          defaultValue={localInput(offer?.expiresAt)}
        />
      </Field>
      <Field label="Offer terms" wide>
        <textarea
          name="terms"
          className="field"
          rows={3}
          maxLength={4000}
          required
          defaultValue={offer?.terms}
        />
      </Field>
      {action === 'submit' && (
        <>
          <Field label="Why are you interested?" wide>
            <textarea className="field" name="reason" rows={2} maxLength={2000} required />
          </Field>
          <Field label="Optional proposal PDF (up to 10 MB)" wide>
            <input className="field" name="document" type="file" accept="application/pdf,.pdf" />
          </Field>
        </>
      )}
      <Button variant="primary" type="submit" disabled={busy} className="justify-self-start">
        {busy
          ? 'Sending…'
          : {
              submit: 'Submit private offer',
              counter: 'Send counteroffer',
              revise: 'Save revision',
            }[action]}
      </Button>
    </form>
  );
}

function OfferCard({ offer, campaign, userId, canAct, request, refresh, onAccepted }) {
  const [editor, setEditor] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const path = `/acquisition-offers/${offer.id}`;
  const available = canAct && negotiable(offer);
  const isBuyer = userId === offer.buyerId;
  const recipient = offer.proposerId !== userId;
  async function decide(action) {
    setBusy(true);
    try {
      await mutation(request, `${path}/${action}`, 'POST', { revision: offer.revision });
      toast.success(
        `Offer ${{ accept: 'accepted', reject: 'rejected', withdraw: 'withdrawn' }[action]}`,
      );
      setConfirm(null);
      refresh();
      if (action === 'accept') onAccepted();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not update the offer.'));
      if (error.response?.status === 409) refresh();
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    try {
      const blob = await request(`${path}/document`, { responseType: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = offer.document.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not download the proposal.'));
    }
  }
  const expired =
    offer.isExpired ||
    (negotiable(offer) && offer.expiresAt && new Date(offer.expiresAt).getTime() <= Date.now());
  return (
    <article id={offer.id} className="scroll-mt-24 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{money(offer.amountPaise)}</h3>
          <p className="text-sm text-muted-foreground">
            {offer.buyer.name} · {dateLabel(offer.createdAt)}
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${negotiable(offer) && !expired ? 'bg-violet-100 text-deep' : 'bg-rose-50 text-rose-700'}`}
        >
          {expired ? 'Expired' : statusLabel(offer.status)}
        </span>
      </div>
      {campaign.isFounder && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-link">View buyer profile</summary>
          <div className="mt-2 space-y-1 text-muted-foreground">
            <p>{offer.buyer.headline || offer.buyer.name}</p>
            {offer.buyer.bio && <p className="whitespace-pre-wrap">{offer.buyer.bio}</p>}
            {offer.buyer.experience && <p>{offer.buyer.experience}</p>}
            {offer.buyer.skills.length > 0 && <p>{offer.buyer.skills.join(', ')}</p>}
            {offer.buyer.portfolioLinks
              .filter((link) => /^https?:\/\//i.test(link))
              .map((link) => (
                <a
                  className="block break-all text-link"
                  key={link}
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                >
                  {link}
                </a>
              ))}
          </div>
        </details>
      )}
      <p className="mt-3 whitespace-pre-wrap text-sm">{offer.terms}</p>
      <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
        Buyer’s reason: {offer.reason}
      </p>
      {offer.expiresAt && (
        <p className="mt-2 text-sm text-muted-foreground">Expires {dateLabel(offer.expiresAt)}</p>
      )}
      {offer.document && (
        <Button variant="outline" size="sm" className="mt-3" onClick={download}>
          Download proposal PDF
        </Button>
      )}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold">Negotiation history</summary>
        <ol className="mt-2 space-y-2 border-l border-violet-200 pl-3">
          {offer.history.map((entry) => (
            <li key={entry.revision}>
              <p className="capitalize">
                {statusLabel(entry.actorType)} · {statusLabel(entry.action)} ·{' '}
                {money(entry.amountPaise)}
              </p>
              <p className="text-xs text-muted-foreground">
                {dateLabel(entry.createdAt)}
                {entry.previousAmountPaise && entry.previousAmountPaise !== entry.amountPaise
                  ? ` · Previous amount ${money(entry.previousAmountPaise)}`
                  : ''}
              </p>
              <p className="whitespace-pre-wrap text-muted-foreground">{entry.terms}</p>
            </li>
          ))}
        </ol>
      </details>
      {available && (
        <div className="mt-3 flex flex-wrap gap-2">
          {recipient && (
            <>
              <Button variant="primary" size="sm" onClick={() => setConfirm('accept')}>
                Accept terms
              </Button>
              <Button variant="outline" size="sm" onClick={() => setConfirm('reject')}>
                Reject
              </Button>
            </>
          )}
          {recipient && campaign.negotiationAllowed && (
            <Button variant="outline" size="sm" onClick={() => setEditor('counter')}>
              Counteroffer
            </Button>
          )}
          {isBuyer && !recipient && (
            <Button variant="outline" size="sm" onClick={() => setEditor('revise')}>
              Revise
            </Button>
          )}
          {isBuyer && (
            <Button variant="outline" size="sm" onClick={() => setConfirm('withdraw')}>
              Withdraw
            </Button>
          )}
        </div>
      )}
      {available && confirm && (
        <div className="mt-3 rounded-lg bg-violet-50 p-3">
          <p className="mb-2 text-sm">
            {confirm === 'accept'
              ? 'Accept these terms as a non-binding expression of intent and close the listing?'
              : `Confirm you want to ${confirm} this offer.`}
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="primary" disabled={busy} onClick={() => decide(confirm)}>
              Confirm
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirm(null)}>
              Go back
            </Button>
          </div>
        </div>
      )}
      {available && editor && (
        <OfferForm
          key={`${editor}:${offer.revision}`}
          action={editor}
          offer={offer}
          path={editor === 'counter' ? `${path}/counter` : path}
          request={request}
          onDone={() => {
            setEditor(null);
            refresh();
          }}
        />
      )}
    </article>
  );
}

export function AcquisitionOfferDashboard() {
  const { request } = useAuth();
  const { data, error, loading, retry } = useResource('/me/acquisition-offers', request);
  usePrivateEvents(privateEvents, retry);
  return (
    <main className="site-container max-w-4xl space-y-4 py-8">
      <Link to="/dashboard" className="text-link text-sm">
        Back to dashboard
      </Link>
      <h1 className="text-3xl font-semibold">Acquisition offers</h1>
      {loading && <p role="status">Loading offers…</p>}
      {error && (
        <ErrorState message={errorMessage(error, 'Could not load offers.')} retry={retry} />
      )}
      {data && (
        <div className="grid gap-4 sm:grid-cols-2">
          <section className="card">
            <h2 className="mb-2 text-lg font-semibold">Your marketplace listings</h2>
            {data.listings.length ? (
              <ul className="space-y-2">
                {data.listings.map((listing) => (
                  <li key={listing.id}>
                    <Link className="text-link" to={`/campaigns/${listing.id}#acquisition-offers`}>
                      {listing.title}
                    </Link>
                    <span className="ml-2 text-sm capitalize text-muted-foreground">
                      {statusLabel(listing.status)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No marketplace listings yet.</p>
            )}
          </section>
          <section className="card">
            <h2 className="mb-2 text-lg font-semibold">Offers you submitted</h2>
            {data.offers.length ? (
              <ul className="space-y-2">
                {data.offers.map((offer) => (
                  <li key={offer.id}>
                    <Link className="text-link" to={`/campaigns/${offer.campaign.id}#${offer.id}`}>
                      {offer.campaign.title}
                    </Link>
                    <span className="ml-2 text-sm capitalize text-muted-foreground">
                      {statusLabel(offer.status)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No offers submitted yet.</p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

const notificationEvents = [
  ...privateEvents,
  'auction:starting-soon',
  'auction:outbid',
  'auction:automatic-bid',
  'auction:limit-reached',
  'auction:extended',
  'auction:reserve-met',
  'auction:finished',
  'notification:new',
  'funding:not-selected',
  'partnership:not-selected',
];
const notificationLabels = {
  'acquisition-offer:submitted': 'New private acquisition offer',
  'acquisition-offer:countered': 'New acquisition counteroffer',
  'acquisition-offer:revised': 'Acquisition offer revised',
  'acquisition-offer:accepted': 'Acquisition terms accepted',
  'acquisition-offer:rejected': 'Acquisition terms rejected',
  'acquisition-offer:withdrawn': 'Acquisition offer withdrawn',
  'acquisition-offer:expired': 'Acquisition offer expired',
  'auction:starting-soon': 'Scheduled auction starting soon',
  'campaign:activated': 'Campaign now active',
  'campaign:closed': 'Campaign closed',
  'auction:outbid': 'You were outbid',
  'auction:automatic-bid': 'Automatic bid placed',
  'auction:limit-reached': 'Your automatic bid reached its limit',
  'auction:reserve-met': 'Auction reserve met',
  'auction:finished': 'An auction you followed closed',
  'campaign:ending-soon': 'Campaign ending soon',
  'auction:extended': 'Auction extended',
  'acquisition:bid-accepted': 'New accepted bid',
  'acquisition:result': 'Auction result available',
  'proposal:selected': 'Your proposal was selected',
  'funding:not-selected': 'A different funding proposal was selected',
  'partnership:not-selected': 'A different partnership proposal was selected',
  'data-room:access-requested': 'Data room access requested',
  'data-room:access-approved': 'Data room access approved',
  'data-room:access-rejected': 'Data room access declined',
  'data-room:access-revoked': 'Data room access revoked',
  DOCUMENT_READY: 'Document ready for questions',
  DOCUMENT_FAILED: 'Document processing failed',
  DOCUMENT_NEEDS_OCR: 'Document needs readable text',
};

export function CampaignNotifications() {
  const { request } = useAuth();
  const [page, setPage] = useState(1);
  const { data, error, loading, retry } = useResource(`/notifications?page=${page}`, request, {
    keepData: true,
  });
  usePrivateEvents(notificationEvents, () => {
    retry();
    window.dispatchEvent(new Event('venturebid:activity'));
  });
  async function mark(path) {
    try {
      await request(path, { method: 'PATCH' });
      retry();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not update notifications.'));
    }
  }
  return (
    <section id="notifications" className="mt-8 scroll-mt-24">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">
          Notifications{data?.unread ? ` (${data.unread} unread)` : ''}
        </h2>
        {!!data?.unread && (
          <Button variant="outline" size="sm" onClick={() => mark('/notifications/read-all')}>
            Mark all as read
          </Button>
        )}
      </div>
      <div className="card">
        {loading && (
          <p role="status" className="text-sm">
            Loading notifications…
          </p>
        )}
        {error && (
          <ErrorState
            message={errorMessage(error, 'Could not load notifications.')}
            retry={retry}
          />
        )}
        {data?.notifications.length ? (
          <ul className="divide-y divide-border">
            {data.notifications.map((item) => {
              const auction =
                item.type.startsWith('auction:') || item.type.startsWith('acquisition:');
              const href = item.campaignId
                ? `/${auction ? 'auctions' : 'campaigns'}/${item.campaignId}${item.payload?.offerId ? '#' + item.payload.offerId : ''}`
                : item.payload?.startupId
                  ? `/startups/${item.payload.startupId}`
                  : null;
              const title = notificationLabels[item.type] ?? item.type.replace(/[:_-]/g, ' ');
              return (
                <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  {href ? (
                    <Link
                      className={`text-link ${item.readAt ? '' : 'font-semibold'}`}
                      to={href}
                      onClick={() => {
                        if (!item.readAt) void mark(`/notifications/${item.id}/read`);
                      }}
                    >
                      {title}
                    </Link>
                  ) : (
                    <span>{title}</span>
                  )}
                  <time className="text-muted-foreground" dateTime={item.createdAt}>
                    {dateLabel(item.createdAt)}
                  </time>
                  {!item.readAt && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => mark(`/notifications/${item.id}/read`)}
                    >
                      Mark as read
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          data && <p className="text-sm text-muted-foreground">No notifications yet.</p>
        )}
        {data && data.total > data.limit && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <span className="text-sm">Page {page}</span>
            <Button
              variant="outline"
              disabled={page * data.limit >= data.total}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
