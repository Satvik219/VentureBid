// Founder selected proposal IDs server ko deta hai. Values aur term-sheet access API validate karti hai.
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { PdfPreview } from '@/components/PdfPreview';
import { money } from '@/lib/acquisition-marketplace';
import { errorMessage } from '@/services/api';

const equity = (bps) => (bps == null ? '—' : `${(bps / 100).toFixed(2)}%`);
const amount = (paise) => (paise == null ? '—' : money(paise));

export function DealComparison({ campaign, proposals, request }) {
  const [checked, setChecked] = useState([]);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [question, setQuestion] = useState('');
  const [preview, setPreview] = useState(null);
  const funding = campaign.type === 'FUNDING';
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );
  function toggle(id) {
    setChecked((previous) =>
      previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id],
    );
    setResult(null);
  }
  async function compare(includeQuestion) {
    setPending(true);
    try {
      const response = await request(`/campaigns/${campaign.id}/compare-proposals`, {
        method: 'POST',
        data: { proposalIds: checked, ...(includeQuestion && { question }) },
        timeout: 95_000,
      });
      setResult(response);
    } catch (error) {
      toast.error(errorMessage(error, 'Comparison could not be loaded.'));
    } finally {
      setPending(false);
    }
  }
  async function openSource(id, name, page) {
    try {
      const pdf = await request(`/documents/${id}/access`, { responseType: 'blob' });
      setPreview({ pdf, url: URL.createObjectURL(pdf), name, page });
    } catch (error) {
      toast.error(errorMessage(error, 'Could not open the term sheet.'));
    }
  }
  const details = funding
    ? [
        ['Investment proposed', (p) => amount(p.investmentPaise)],
        ['Equity requested', (p) => equity(p.equityBps)],
        ['Implied post-money valuation', (p) => amount(p.valuation?.postMoneyPaise)],
        ['Implied pre-money valuation', (p) => amount(p.valuation?.preMoneyPaise)],
        ['Existing ownership', (p) => equity(p.valuation?.existingOwnershipBps)],
        ['Mentorship', (p) => p.mentorship],
        ['Industry connections', (p) => p.industryConnections],
        ['Marketing support', (p) => p.marketingSupport],
        ['Operational support', (p) => p.operationalSupport],
        ['Other conditions', (p) => p.conditions],
        [
          'Term sheets shared with investor',
          (p) =>
            p.documents.length
              ? p.documents.map((doc) => (
                  <Button
                    key={doc.id}
                    variant="outline"
                    size="sm"
                    onClick={() => openSource(doc.id, doc.name)}
                  >
                    {doc.name}
                  </Button>
                ))
              : null,
        ],
      ]
    : [
        ['Skills', (p) => p.skills.join(', ')],
        ['Experience', (p) => p.experience || p.candidate.experience],
        ['Responsibilities', (p) => p.responsibilities],
        ['Weekly hours', (p) => p.weeklyHours],
        ['Location preference', (p) => p.locationPreference],
        ['Capital contribution', (p) => amount(p.capitalContributionPaise)],
        ['Requested ownership', (p) => equity(p.requestedOwnershipBps)],
        ['Motivation', (p) => p.motivation],
        [
          'Portfolio and previous projects',
          (p) =>
            [...new Set([...p.portfolioLinks, ...p.candidate.portfolioLinks])]
              .filter((url) => /^https?:\/\//i.test(url))
              .map((url) => (
                <a
                  key={url}
                  className="block break-all text-link"
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {url}
                </a>
              )),
        ],
      ];
  if (proposals.length < 2) return null;
  return (
    <div className="mt-6 space-y-4 border-t border-border pt-5">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-semibold">Select 2–6 proposals to compare</legend>
        {proposals.map((proposal, index) => (
          <label
            key={proposal.id}
            className="flex items-center gap-2 rounded-lg border border-border px-2 py-1 text-sm"
          >
            <input
              type="checkbox"
              checked={checked.includes(proposal.id)}
              disabled={pending || (checked.length === 6 && !checked.includes(proposal.id))}
              onChange={() => toggle(proposal.id)}
            />
            {proposal.investor?.name ?? proposal.candidate?.name ?? `Proposal ${index + 1}`}
          </label>
        ))}
      </fieldset>
      <Button
        variant="primary"
        disabled={checked.length < 2 || pending}
        onClick={() => compare(false)}
      >
        Compare proposals
      </Button>
      {result && (
        <>
          {funding && (
            <p className="text-sm text-muted-foreground">
              Valuations are simplified estimates implied by the proposed investment and newly
              issued equity.
            </p>
          )}
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-violet-50">
                <tr>
                  <th className="p-3" scope="col">
                    Terms
                  </th>
                  {result.proposals.map((p) => (
                    <th scope="col" key={p.id} className="min-w-36 p-3">
                      {p.investor?.name ?? p.candidate?.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {details.map(([label, value]) => (
                  <tr key={label} className="border-t border-border align-top">
                    <th className="p-3 font-medium" scope="row">
                      {label}
                    </th>
                    {result.proposals.map((p) => (
                      <td key={p.id} className="whitespace-pre-wrap break-words p-3">
                        {value(p) || 'Not provided'}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="border-t border-border align-top">
                  <th scope="row" className="p-3">
                    Revision history
                  </th>
                  {result.proposals.map((p) => (
                    <td className="p-3" key={p.id}>
                      {p.revisions.length ? (
                        <details>
                          <summary className="cursor-pointer">View revisions</summary>
                          <ul className="mt-2 space-y-2">
                            {p.revisions.map((rev) => (
                              <li key={rev.id}>
                                <p>
                                  Revision {rev.revision} ·{' '}
                                  {new Date(rev.createdAt).toLocaleDateString()}
                                </p>
                                <dl>
                                  {Object.entries(rev.updatedTerms ?? {})
                                    .filter(
                                      ([field, value]) =>
                                        !/key|document|sheet/i.test(field) &&
                                        value != null &&
                                        value !== '',
                                    )
                                    .map(([field, value]) => (
                                      <div className="mt-1" key={field}>
                                        <dt className="text-xs capitalize text-muted-foreground">
                                          {field.replace(/([A-Z])/g, ' $1')}
                                        </dt>
                                        <dd className="break-words">
                                          {field.endsWith('Paise')
                                            ? amount(value)
                                            : field.endsWith('Bps')
                                              ? equity(value)
                                              : Array.isArray(value)
                                                ? value.join(', ')
                                                : String(value)}
                                        </dd>
                                      </div>
                                    ))}
                                </dl>
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : (
                        'No history'
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          {funding && result.proposals.some((p) => p.documents.length) && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                void compare(true);
              }}
            >
              <label className="block text-sm font-semibold">
                Question about selected term sheets
                <textarea
                  className="field mt-1"
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  minLength={4}
                  maxLength={1500}
                  required
                />
              </label>
              <Button variant="primary" disabled={pending}>
                Compare documented clauses
              </Button>
            </form>
          )}
          {result.comparison && (
            <div className="rounded-lg border border-border p-3">
              <p className="whitespace-pre-wrap text-sm">{result.comparison.answer}</p>
              <ul className="mt-2 space-y-2">
                {result.comparison.citations.map((citation) => (
                  <li key={citation.chunkId} className="text-sm">
                    <button
                      type="button"
                      className="text-link text-left"
                      onClick={() =>
                        openSource(citation.documentId, citation.documentName, citation.pageNumber)
                      }
                    >
                      {citation.documentName} · page {citation.pageNumber}
                    </button>
                    <p className="text-muted-foreground">{citation.quote}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {preview && (
            <PdfPreview key={preview.url} {...preview} onClose={() => setPreview(null)} />
          )}
        </>
      )}
    </div>
  );
}
