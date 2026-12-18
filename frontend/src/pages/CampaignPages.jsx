// Campaign pages funding aur partnership dono ke liye shared simple UI use karti hain.
// Amount UI me rupees hai, API/database boundary par integer paise string bheje jaate hain.
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock3, Handshake, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/MarketStates';
import { useAuth } from '@/hooks/use-auth';
import { useResource } from '@/hooks/use-resource';
import { errorMessage, publicRequest } from '@/services/api';
import { clearIdempotencyKey, getIdempotencyKey, requestFingerprint } from '@/lib/idempotency';

const campaignKinds = {
  FUNDING: { title: 'Funding Arena', icon: TrendingUp, link: '/funding' },
  PARTNERSHIP: { title: 'Partnership Arena', icon: Handshake, link: '/partnerships' },
};
const money = (paise) => paise == null ? 'Not specified' : `₹${(Number(paise) / 100).toLocaleString('en-IN')}`;
const percent = (bps) => `${(bps / 100).toFixed(2)}%`;

export function CampaignDirectoryPage({ type }) {
  const config = campaignKinds[type];
  const { data, error, loading, retry } = useResource(`/campaigns?type=${type}`);
  return <main className="site-container py-9 sm:py-12"><span className="section-kicker">VentureBid marketplace</span><h1 className="mt-2 text-3xl font-semibold">{config.title}</h1><p className="mt-2 text-sm text-muted-foreground">{type === 'FUNDING' ? 'Review founder-led funding campaigns and submit a proposal that reflects both your investment and support.' : 'Meet founders looking for complementary skills, experience, and shared commitment.'}</p><div className="mt-7">{loading ? <LoadingSkeleton/> : error ? <ErrorState message={errorMessage(error,'Try again shortly.')} retry={retry}/> : data?.campaigns.length ? <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{data.campaigns.map((campaign)=><CampaignTile key={campaign.id} campaign={campaign}/>)}</div> : <EmptyState title={`No ${type.toLowerCase()} campaigns yet`}>Published campaigns will appear here when founders open them.</EmptyState>}</div></main>;
}

function CampaignTile({ campaign }) {
  const Icon = campaignKinds[campaign.type]?.icon ?? TrendingUp;
  return <article className="startup-card rounded-2xl border border-border bg-white p-5"><div className="flex items-start justify-between gap-4"><div><span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800">{campaign.status.toLowerCase()}</span><h2 className="mt-3 text-lg font-semibold">{campaign.title}</h2><p className="mt-1 text-sm text-muted-foreground">{campaign.startup?.name ?? 'Startup campaign'}</p></div><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-violet-100 text-primary"><Icon size={20}/></span></div><p className="mt-4 line-clamp-3 text-sm leading-6 text-charcoal">{campaign.description}</p><div className="mt-4 flex justify-between border-t border-border pt-4 text-xs text-muted-foreground"><span>{campaign.activeProposalCount} proposals</span><span>Closes {new Date(campaign.endsAt).toLocaleDateString()}</span></div><Button asChild variant="outline" className="mt-4 w-full"><Link to={`/campaigns/${campaign.id}`}>View campaign <ArrowRight size={15}/></Link></Button></article>;
}

export function CampaignDetailPage() {
  const { campaignId } = useParams();
  const { request, status, getAccessToken } = useAuth();
  const { data, error, loading, retry } = useResource(`/campaigns/${campaignId}`, status === 'authenticated' ? request : publicRequest);
  const [eventVersion, setEventVersion] = useState(0);
  const retryRef = useRef(retry);
  const latestVersion = useRef(data?.campaign?.version ?? 0);
  retryRef.current = retry;
  latestVersion.current = data?.campaign?.version ?? latestVersion.current;
  const campaign = data?.campaign;
  useEffect(() => {
    const accessToken = getAccessToken();
    if (!accessToken || !campaignId) return undefined;
    const socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, { auth: { accessToken }, withCredentials: true });
    const eventNames = ['campaign:updated','campaign:closed','funding:proposal-received','funding:proposal-revised','partnership:proposal-received','partnership:proposal-revised'];
    const refreshIfNewer = (event) => {
      if (event.campaignId !== campaignId) return;
      if ((event.version ?? 0) <= latestVersion.current) return;
      latestVersion.current = event.version;
      setEventVersion((current)=>Math.max(current,event.version));
      retryRef.current();
    };
    socket.on('connect', () => { socket.emit('campaign:join', { campaignId }); retryRef.current(); });
    eventNames.forEach((eventName)=>socket.on(eventName,refreshIfNewer));
    return () => {
      socket.emit('campaign:leave',{campaignId});
      eventNames.forEach((eventName)=>socket.off(eventName,refreshIfNewer));
      socket.disconnect();
    };
  }, [campaignId, getAccessToken, status]);
  if (loading) return <main className="site-container py-10"><LoadingSkeleton count={1}/></main>;
  if (error) return <main className="site-container py-10"><ErrorState title="Campaign unavailable" message={errorMessage(error,'Try again shortly.')} retry={retry}/></main>;
  if (!campaign) return null;
  return <main className="site-container py-8 sm:py-10"><Link to={campaignKinds[campaign.type]?.link ?? '/explore'} className="text-link inline-flex items-center gap-2 text-sm"><ArrowLeft size={15}/> Back to campaigns</Link><section className="mt-5 rounded-2xl border border-border bg-white p-6 sm:p-9"><div className="flex flex-wrap items-start justify-between gap-4"><div><span className="section-kicker">{campaign.type.toLowerCase()} campaign · {campaign.status.toLowerCase()}</span><h1 className="mt-2 text-3xl font-semibold">{campaign.title}</h1><p className="mt-2 text-sm text-muted-foreground">{campaign.startup?.name ?? 'VentureBid startup'}</p></div><CampaignClock endsAt={campaign.endsAt}/></div><p className="mt-6 max-w-3xl whitespace-pre-wrap text-sm leading-7 text-charcoal">{campaign.description}</p><CampaignTerms campaign={campaign}/><p className="mt-5 text-xs text-muted-foreground">Proposals are non-binding. No funds or ownership are transferred through VentureBid.</p>{campaign.isFounder && <CampaignOwnerActions campaign={campaign} request={request}/>}</section><p className="mt-3 text-xs text-muted-foreground" aria-live="polite">Campaign version {Math.max(campaign.version,eventVersion)} · Updates refresh after reconnection.</p><div className="mt-7 grid gap-6 lg:grid-cols-[1fr_1.2fr]">{campaign.isFounder && <FounderPanel key={`${campaign.id}:${eventVersion}`} campaign={campaign} request={request}/ >}{!campaign.isFounder && <PublicUpdates key={`${campaign.id}:${eventVersion}`} campaign={campaign} request={status === 'authenticated' ? request : publicRequest} canSubmit={status === 'authenticated'}/>}</div></main>;
}

function CampaignOwnerActions({ campaign, request }) {
  const [busy, setBusy] = useState(false);
  const transition = async (action) => {
    setBusy(true);
    try { const result = await request(`/campaigns/${campaign.id}/${action}`, { method: 'POST' }); toast.success(action === 'publish' ? `Campaign ${result.campaign.status.toLowerCase()}` : 'Campaign cancelled'); window.location.reload(); }
    catch (error) { toast.error(errorMessage(error,'Could not update this campaign.')); }
    finally { setBusy(false); }
  };
  return <div className="mt-6 flex flex-wrap gap-2">{campaign.status === 'DRAFT' && <Button disabled={busy} onClick={()=>transition('publish')}>Publish campaign</Button>}{['DRAFT','SCHEDULED','ACTIVE'].includes(campaign.status) && <Button disabled={busy} variant="outline" onClick={()=>transition('cancel')}>Cancel campaign</Button>}{campaign.status === 'CLOSED' && <Button disabled={busy} variant="outline" onClick={()=>transition('no-deal')}>Close without a deal</Button>}</div>;
}

function CampaignClock({ endsAt }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const interval = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(interval); }, []);
  const remaining = Math.max(0, new Date(endsAt).getTime() - now);
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
  return <div className="flex items-center gap-2 rounded-xl bg-violet-50 px-4 py-3 text-sm font-semibold text-deep"><Clock3 size={17}/>{remaining ? `${days}d ${hours}h remaining` : 'Deadline passed'}</div>;
}

function CampaignTerms({ campaign }) {
  const items = campaign.type === 'FUNDING' ? [
    ['Funding target', money(campaign.fundingDetails?.targetPaise)], ['Minimum investment', money(campaign.fundingDetails?.minimumPaise)], ['Maximum equity', percent(campaign.fundingDetails?.maxEquityBps)], ['Use of funds', campaign.fundingDetails?.purpose],
  ] : [
    ['Required skills', campaign.partnershipDetails?.requiredSkills?.join(', ') || 'Open'], ['Responsibilities', campaign.partnershipDetails?.responsibilities], ['Ownership range', `${percent(campaign.partnershipDetails?.minOwnershipBps ?? 0)} – ${percent(campaign.partnershipDetails?.maxOwnershipBps ?? 10000)}`], ['Location', campaign.partnershipDetails?.locationPreference],
  ];
  return <dl className="mt-6 grid gap-3 sm:grid-cols-2">{items.map(([label,value])=><div key={label} className="rounded-xl bg-background p-4"><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-semibold text-deep">{value}</dd></div>)}</dl>;
}

function ProposalForm({ campaign, request, existing, onSuccess }) {
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const asNumber = (key) => Number(form.get(key) || 0);
    const payload = campaign.type === 'FUNDING' ? {
      investmentPaise: String(Math.round(asNumber('amount') * 100)), equityBps: Math.round(asNumber('equity') * 100),
      mentorship: form.get('mentorship'), industryConnections: form.get('connections'), marketingSupport: form.get('marketing'), operationalSupport: form.get('operations'), conditions: form.get('conditions'),
    } : {
      skills: String(form.get('skills')).split(',').map((value)=>value.trim()).filter(Boolean), experience: form.get('experience'), responsibilities: form.get('responsibilities'), weeklyHours: asNumber('hours'), requestedOwnershipBps: Math.round(asNumber('ownership') * 100), motivation: form.get('motivation'), capitalContributionPaise: String(Math.round(asNumber('capital') * 100)), portfolioLinks: String(form.get('portfolio')).split('\n').map((value)=>value.trim()).filter(Boolean),
    };
    const scope = `${campaign.id}:${existing?.id ?? 'new'}`;
    const fingerprint = await requestFingerprint(payload);
    const key = getIdempotencyKey(scope, fingerprint);
    try { await request(existing ? `/${campaign.type.toLowerCase()}-proposals/${existing.id}` : `/campaigns/${campaign.id}/${campaign.type.toLowerCase()}-proposals`, { method: existing ? 'PATCH' : 'POST', data: payload, headers: { 'Idempotency-Key': key } }); clearIdempotencyKey(scope,fingerprint); toast.success(existing?'Proposal revised':'Proposal submitted'); formElement.reset(); onSuccess?.(); }
    catch (error) { toast.error(errorMessage(error,'Could not submit the proposal.')); }
    finally { setBusy(false); }
  };
  const funding = campaign.type === 'FUNDING';
  const fields = funding ? [['amount','Investment (₹)','number'],['equity','Equity requested (%)','number'],['mentorship','Mentorship offered','text'],['connections','Industry connections','text'],['marketing','Marketing support','text'],['operations','Operational support','text'],['conditions','Additional conditions','text']] : [['skills','Skills (comma separated)','text'],['experience','Relevant experience','text'],['responsibilities','Proposed responsibilities','text'],['hours','Weekly hours','number'],['ownership','Ownership requested (%)','number'],['capital','Capital contribution (₹)','number'],['motivation','Why do you want to partner?','text'],['portfolio','Portfolio links (one per line)','text']];
  const defaultValues = existing ? (funding ? { amount: Number(existing.investmentPaise)/100, equity: existing.equityBps/100, mentorship: existing.mentorship, connections: existing.industryConnections, marketing: existing.marketingSupport, operations: existing.operationalSupport, conditions: existing.conditions } : { skills: existing.skills?.join(', '), experience: existing.experience, responsibilities: existing.responsibilities, hours: existing.weeklyHours, capital: existing.capitalContributionPaise ? Number(existing.capitalContributionPaise)/100 : 0, ownership: existing.requestedOwnershipBps/100, motivation: existing.motivation, portfolio: existing.portfolioLinks?.join('\n') }) : {};
  return <section className="card"><h2 className="text-xl font-semibold">{existing?'Revise your proposal':'Submit a proposal'}</h2><form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">{fields.map(([name,label,type])=><label key={name} className={['conditions','responsibilities','motivation','portfolio'].includes(name)?'sm:col-span-2':''}><span className="mb-1.5 block text-sm font-medium">{label}</span><input name={name} type={type} min={type==='number'?'0':undefined} step={type==='number'?'any':undefined} defaultValue={defaultValues[name] ?? ''} required={['amount','equity','skills','responsibilities','hours','ownership','motivation'].includes(name)} className="field"/></label>)}<Button type="submit" disabled={busy} className="sm:col-span-2">{busy?'Saving…':existing?'Save revision':'Submit proposal'} <ArrowRight size={16}/></Button></form>{existing?.revisions?.length>0 && <details className="mt-4 text-sm"><summary className="cursor-pointer font-semibold">Revision history ({existing.revisions.length})</summary><ol className="mt-3 grid gap-2">{existing.revisions.map((revision)=><li key={revision.id} className="rounded-lg bg-background p-3">Revision {revision.revision} · {new Date(revision.createdAt).toLocaleString()}</li>)}</ol></details>}</section>;
}

function FounderPanel({ campaign, request }) {
  const { data, error, loading, retry } = useResource(`/campaigns/${campaign.id}/${campaign.type.toLowerCase()}-proposals`, request);
  const proposals = data?.proposals ?? [];
  const selectProposal = async (proposalId) => {
    try { await request(`/${campaign.type.toLowerCase()}-proposals/${proposalId}/select`, { method: 'POST' }); toast.success('Proposal selected. This is non-binding.'); window.location.reload(); }
    catch (failure) { toast.error(errorMessage(failure,'Could not select this proposal.')); }
  };
  return <section className="card"><div className="flex items-start justify-between gap-4"><div><h2 className="text-xl font-semibold">Proposal comparison</h2><p className="mt-1 text-sm text-muted-foreground">{proposals.length} proposals · review the terms before selecting.</p></div>{loading && <span className="text-sm text-muted-foreground">Loading…</span>}</div>{error && <ErrorState message={errorMessage(error,'Could not load proposals.')} retry={retry}/ >}{proposals.length > 0 && <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead><tr className="border-b border-border text-xs text-muted-foreground">{(campaign.type==='FUNDING'?['Investment','Equity','Mentorship','Connections']:['Skills','Experience','Responsibilities','Ownership']).map((heading)=><th key={heading} className="px-3 py-2">{heading}</th>)}<th className="px-3 py-2">Action</th></tr></thead><tbody>{proposals.map((proposal)=><tr key={proposal.id} className="border-b border-border align-top"><td className="px-3 py-3">{campaign.type==='FUNDING'?money(proposal.investmentPaise):proposal.skills?.join(', ')}</td><td className="px-3 py-3">{campaign.type==='FUNDING'?percent(proposal.equityBps):proposal.experience}</td><td className="px-3 py-3">{campaign.type==='FUNDING'?proposal.mentorship:proposal.responsibilities}</td><td className="px-3 py-3">{campaign.type==='FUNDING'?proposal.industryConnections:percent(proposal.requestedOwnershipBps)}</td><td className="px-3 py-3">{campaign.status==='CLOSED'&&<Button onClick={()=>selectProposal(proposal.id)}>Select</Button>}{proposal.status==='SELECTED'&&'Selected'}</td></tr>)}</tbody></table></div>}{!loading&&proposals.length===0&&<p className="mt-4 text-sm text-muted-foreground">Proposals will appear here as candidates submit them. Proposal terms are private to you and each participant unless you chose public disclosure.</p>}</section>;
}

function PublicUpdates({ campaign, request, canSubmit }) {
  const path = `/campaigns/${campaign.id}/${campaign.type.toLowerCase()}-proposals`;
  const { data, error, loading, retry } = useResource(path, request);
  const proposals = data?.proposals ?? [];
  const offers = proposals.filter((proposal)=>proposal.investmentPaise || proposal.skills);
  const ownProposal = proposals.find((proposal)=>proposal.isOwn);
  return <div className="grid content-start gap-5"><section className="card"><h2 className="text-xl font-semibold">Campaign activity</h2><p className="mt-1 text-sm text-muted-foreground">{campaign.activeProposalCount} active proposals received</p>{loading&&<p className="mt-4 text-sm text-muted-foreground">Loading permitted updates…</p>}{error&&<p className="mt-4 text-sm text-muted-foreground">Live activity is temporarily unavailable.</p>}{offers.length>0&&<ul className="mt-4 divide-y divide-border">{offers.map((offer)=><li key={offer.id} className="py-3 text-sm">{offer.investmentPaise?`${money(offer.investmentPaise)} for ${percent(offer.equityBps)} equity`: `${offer.skills?.join(', ')} · ${offer.weeklyHours} hours per week`}</li>)}</ul>}</section>{canSubmit&&campaign.status==='ACTIVE'&&<ProposalForm campaign={campaign} request={request} existing={ownProposal} onSuccess={retry}/>}</div>;
}

export function CreateCampaignPage() {
  const { startupId } = useParams();
  const [params] = useSearchParams();
  const [type, setType] = useState(params.get('type') === 'PARTNERSHIP' ? 'PARTNERSHIP' : 'FUNDING');
  const [busy, setBusy] = useState(false);
  const { request } = useAuth();
  const navigate = useNavigate();
  const submit = async (event) => {
    event.preventDefault(); setBusy(true);
    const form = new FormData(event.currentTarget);
    const value = (name) => String(form.get(name) || '').trim();
    const date = (name) => new Date(value(name)).toISOString();
    const details = type === 'FUNDING' ? {
      targetPaise: String(Math.round(Number(value('target')) * 100)), minimumPaise: String(Math.round(Number(value('minimum')) * 100)), maxEquityBps: Math.round(Number(value('maxEquity')) * 100), purpose: value('purpose'), investorRequirements: value('requirements'),
    } : {
      requiredSkills: value('skills').split(',').map((skill)=>skill.trim()).filter(Boolean), desiredExperience: value('experience'), responsibilities: value('responsibilities'), weeklyHours: Number(value('hours')) || null, capitalContributionPaise: null, minOwnershipBps: Math.round(Number(value('minOwnership') || 0) * 100), maxOwnershipBps: Math.round(Number(value('maxOwnership') || 100) * 100), locationPreference: value('location') || 'REMOTE',
    };
    const payload = { type, title: value('title'), description: value('description'), startsAt: date('startsAt'), endsAt: date('endsAt'), visibility: 'PUBLIC', offerVisibility: value('visibility') || 'PRIVATE', details };
    try { const result = await request(`/startups/${startupId}/campaigns`, { method: 'POST', data: payload }); toast.success('Campaign draft created'); navigate(`/campaigns/${result.campaign.id}`); }
    catch (error) { toast.error(errorMessage(error,'Could not create the campaign.')); }
    finally { setBusy(false); }
  };
  const details = type === 'FUNDING'
    ? [['target','Funding target (₹)','number'],['minimum','Minimum investment (₹)','number'],['maxEquity','Maximum equity (%)','number'],['purpose','Funding purpose','text'],['requirements','Investor requirements','text']]
    : [['skills','Required skills (comma separated)','text'],['experience','Desired experience','text'],['responsibilities','Responsibilities','text'],['hours','Expected hours per week','number'],['minOwnership','Minimum ownership (%)','number'],['maxOwnership','Maximum ownership (%)','number'],['location','Location or remote preference','text']];
  return <main className="site-container max-w-3xl py-8 sm:py-10"><Link to="/dashboard/startups" className="text-link inline-flex items-center gap-2 text-sm"><ArrowLeft size={15}/> My startups</Link><h1 className="mt-4 text-3xl font-semibold">Create a campaign</h1><p className="mt-2 text-sm text-muted-foreground">Create a funding or partnership campaign for your published startup. Acquisition campaigns are planned for Phase 4.</p><div className="mt-6 grid grid-cols-2 gap-2">{Object.entries(campaignKinds).map(([kind,item])=><button key={kind} type="button" onClick={()=>setType(kind)} className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${kind===type?'border-primary bg-violet-50 text-primary':'border-border bg-white text-charcoal'}`}>{item.title}</button>)}</div><form onSubmit={submit} className="card mt-5 grid gap-4 sm:grid-cols-2"><label className="sm:col-span-2"><span className="mb-1.5 block text-sm font-medium">Campaign title</span><input name="title" required minLength="5" maxLength="140" className="field"/></label><label className="sm:col-span-2"><span className="mb-1.5 block text-sm font-medium">Description</span><textarea name="description" required minLength="20" rows="4" className="field"/></label>{details.map(([name,label,inputType])=><label key={name} className={['purpose','requirements','responsibilities'].includes(name)?'sm:col-span-2':''}><span className="mb-1.5 block text-sm font-medium">{label}</span><input name={name} type={inputType} min={inputType==='number'?'0':undefined} required={['target','minimum','maxEquity','purpose','responsibilities'].includes(name)} className="field"/></label>)}<label><span className="mb-1.5 block text-sm font-medium">Starts (your local time)</span><input name="startsAt" type="datetime-local" required className="field"/></label><label><span className="mb-1.5 block text-sm font-medium">Deadline (your local time)</span><input name="endsAt" type="datetime-local" required className="field"/></label><label className="sm:col-span-2"><span className="mb-1.5 block text-sm font-medium">Offer visibility</span><select name="visibility" className="field"><option value="PRIVATE">Private to founder and proposal owner</option><option value="COUNT_ONLY">Show proposal count</option><option value="PUBLIC_TERMS">Show offer terms publicly</option></select></label><p className="sm:col-span-2 text-xs leading-5 text-muted-foreground">Your campaign is saved as a draft first. Publish from the campaign page after reviewing its details.</p><Button type="submit" disabled={busy} className="sm:col-span-2">{busy?'Saving…':'Create draft'}</Button></form></main>;
}
