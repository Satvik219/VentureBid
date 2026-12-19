// Acquisition draft form har mode ke liye sirf relevant configuration submit karta hai.
import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock3, Gavel, Handshake } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AcquisitionField as Field } from '@/components/AcquisitionField';
import { useAuth } from '@/hooks/use-auth';
import { errorMessage } from '@/services/api';
import { formValues, localInput, mutation, rupees, timeZone } from '@/lib/acquisition-marketplace';

const modes = [
  [
    'LIVE_NOW',
    'Start Live Auction Now',
    'Publishing starts the countdown and opens manual and automatic bidding.',
    Gavel,
  ],
  [
    'SCHEDULED_AUCTION',
    'Schedule Live Auction',
    'Manual and automatic bidding open at the scheduled time and run for the duration you choose.',
    Clock3,
  ],
  [
    'OPEN_MARKETPLACE',
    'Accept Offers Without Auction',
    'Buyers send private offers you can negotiate on your own schedule.',
    Handshake,
  ],
];
function Check({ name, children, defaultChecked }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="accent-violet-700"
      />
      {children}
    </label>
  );
}

const assetFields = [
  ['assetsIncluded', 'Assets included (one per line)', 1, 5784],
  ['assetsExcluded', 'Assets excluded (one per line)', 0, 5784],
  ['sellerOwnershipRights', 'Seller ownership rights', 20, 3000],
  ['licenseInformation', 'Software licensing', 10, 3000],
  ['businessModel', 'Business model', 10, 2000],
  ['marketResearch', 'Market research', 10, 3000],
  ['transferConditions', 'Transfer conditions', 10, 3000],
];

export function AcquisitionModeForm({ startupId, campaign }) {
  const { request } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState(campaign?.sellingMode ?? 'LIVE_NOW');
  const [saving, setSaving] = useState(false);
  const open = mode === 'OPEN_MARKETPLACE';
  const details = campaign?.acquisitionDetails;

  async function save(event) {
    event.preventDefault();
    const { value, checked, paise, date } = formValues(new FormData(event.currentTarget));
    const lines = (name) =>
      value(name)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    setSaving(true);
    try {
      const payload = {
        sellingMode: mode,
        title: value('title'),
        description: value('description'),
        details: {
          ...Object.fromEntries(assetFields.slice(2).map(([name]) => [name, value(name)])),
          assetsIncluded: lines('assetsIncluded'),
          assetsExcluded: lines('assetsExcluded'),
          sourceCodeAvailability: value('sourceCodeAvailability'),
          demoUrl: value('demoUrl'),
          technicalDocumentationUrl: value('technicalDocumentationUrl'),
          ownershipDeclarationAccepted: checked('ownershipDeclarationAccepted'),
        },
      };
      if (open) {
        Object.assign(payload, {
          expectedPricePaise: paise('expectedPrice'),
          minimumOfferPaise: paise('minimumOffer'),
          expectedPricePublic: checked('expectedPricePublic'),
          minimumOfferPublic: checked('minimumOfferPublic'),
          offersCloseAt: date('offersCloseAt'),
          negotiationAllowed: checked('negotiationAllowed'),
          marketplaceTerms: value('marketplaceTerms'),
        });
      } else {
        Object.assign(payload, {
          durationMinutes: Number(value('duration')),
          antiSniping: checked('antiSniping'),
        });
        if (mode === 'SCHEDULED_AUCTION') payload.startsAt = date('startsAt');
        Object.assign(payload.details, {
          startingPricePaise: paise('startingPrice'),
          reservePricePaise: paise('reservePrice'),
          minimumBidIncrementPaise: paise('minimumIncrement'),
          reservePricePublic: checked('reservePricePublic'),
        });
      }
      const result = campaign
        ? await mutation(request, `/campaigns/${campaign.id}/selling-mode`, 'PATCH', payload)
        : await request(`/startups/${startupId}/acquisition-campaigns`, {
            method: 'POST',
            data: payload,
          });
      toast.success(campaign ? 'Acquisition draft updated' : 'Acquisition draft created');
      if (campaign) navigate(0);
      else navigate(`/campaigns/${result.campaign.id}`);
    } catch (error) {
      toast.error(
        errorMessage(error, error.response ? 'Could not save the draft.' : error.message),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="card mt-5 grid gap-4 sm:grid-cols-2">
      <fieldset className="min-w-0 sm:col-span-2">
        <legend className="mb-2 text-lg font-semibold">
          Choose how you want to sell your startup
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {modes.map(([id, label, description, Icon]) => (
            <label
              key={id}
              className={`cursor-pointer rounded-xl border p-3 ${id === mode ? 'border-primary bg-accent-rose text-deep' : 'border-border'}`}
            >
              <span className="flex items-center justify-between gap-2">
                <Icon size={20} aria-hidden="true" />
                <input
                  type="radio"
                  name="sellingMode"
                  checked={id === mode}
                  onChange={() => setMode(id)}
                  className="accent-violet-700"
                />
              </span>
              <span className="mt-2 block text-sm font-semibold">{label}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{description}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Campaign title" wide>
        <input
          className="field"
          name="title"
          minLength={5}
          maxLength={140}
          defaultValue={campaign?.title}
          required
        />
      </Field>
      <Field label="Description" wide>
        <textarea
          className="field"
          name="description"
          minLength={20}
          maxLength={5000}
          rows={3}
          defaultValue={campaign?.description}
          required
        />
      </Field>
      {open ? (
        <Fragment key="marketplace">
          <Field label="Expected price (₹)">
            <input
              name="expectedPrice"
              type="number"
              min="0.01"
              step="0.01"
              className="field"
              defaultValue={rupees(campaign?.expectedPricePaise)}
            />
          </Field>
          <Field label="Minimum acceptable offer (₹)">
            <input
              name="minimumOffer"
              type="number"
              min="0.01"
              step="0.01"
              className="field"
              defaultValue={rupees(campaign?.minimumOfferPaise)}
            />
          </Field>
          <Check name="expectedPricePublic" defaultChecked={campaign?.expectedPricePublic}>
            Show expected price to buyers
          </Check>
          <Check name="minimumOfferPublic" defaultChecked={campaign?.minimumOfferPublic}>
            Show minimum offer to buyers
          </Check>
          <Field label={`Optional offer deadline (${timeZone()})`}>
            <input
              className="field"
              name="offersCloseAt"
              type="datetime-local"
              defaultValue={localInput(campaign?.offersCloseAt)}
            />
          </Field>
          <Check name="negotiationAllowed" defaultChecked={campaign?.negotiationAllowed ?? true}>
            Allow counteroffers
          </Check>
          <Field label="Additional marketplace terms" wide>
            <textarea
              name="marketplaceTerms"
              className="field"
              maxLength={3000}
              rows={3}
              defaultValue={campaign?.marketplaceTerms}
            />
          </Field>
        </Fragment>
      ) : (
        <Fragment key="auction">
          {[
            ['startingPrice', 'Starting price', details?.startingPricePaise],
            ['reservePrice', 'Reserve price', details?.reservePricePaise],
            ['minimumIncrement', 'Minimum bid increment', details?.minimumBidIncrementPaise],
          ].map(([name, label, defaultValue]) => (
            <Field label={`${label} (₹)`} key={name}>
              <input
                name={name}
                type="number"
                step="0.01"
                min="0.01"
                className="field"
                defaultValue={rupees(defaultValue)}
                required
              />
            </Field>
          ))}
          <Field label="Auction duration (minutes)">
            <input
              className="field"
              name="duration"
              type="number"
              min={1}
              max={1_100_000}
              defaultValue={campaign?.auctionDurationMinutes ?? 30}
              required
            />
          </Field>
          <Check name="reservePricePublic" defaultChecked={details?.reservePricePublic}>
            Show reserve price to buyers
          </Check>
          <Check
            name="antiSniping"
            defaultChecked={details?.maxExtensions == null || details.maxExtensions > 0}
          >
            Enable anti-sniping extensions
          </Check>
          {mode === 'SCHEDULED_AUCTION' && (
            <Field label={`Auction starts (${timeZone()})`} wide>
              <input
                className="field"
                name="startsAt"
                type="datetime-local"
                defaultValue={localInput(campaign?.startsAt)}
                required
              />
            </Field>
          )}
        </Fragment>
      )}
      <h2 className="text-lg font-semibold sm:col-span-2">Startup assets</h2>
      {assetFields.map(([name, label, minLength, maxLength]) => (
        <Field key={name} label={label} wide>
          <textarea
            className="field"
            name={name}
            rows={2}
            minLength={minLength}
            maxLength={maxLength}
            required={minLength > 0}
            defaultValue={
              Array.isArray(details?.[name]) ? details[name].join('\n') : details?.[name]
            }
          />
        </Field>
      ))}
      <Field label="Demo URL">
        <input
          className="field"
          name="demoUrl"
          type="url"
          defaultValue={details?.demoUrl}
          required
        />
      </Field>
      <Field label="Technical documentation URL">
        <input
          className="field"
          name="technicalDocumentationUrl"
          type="url"
          defaultValue={details?.technicalDocumentationUrl}
          required
        />
      </Field>
      <Field label="Source code availability">
        <select
          className="field"
          name="sourceCodeAvailability"
          defaultValue={details?.sourceCodeAvailability ?? 'AVAILABLE'}
        >
          <option value="AVAILABLE">Available</option>
          <option value="PARTIAL">Partially available</option>
          <option value="NOT_INCLUDED">Not included</option>
          <option value="NOT_APPLICABLE">Not applicable</option>
        </select>
      </Field>
      <label className="flex items-start gap-2 rounded-lg bg-violet-50 p-3 text-sm sm:col-span-2">
        <input
          name="ownershipDeclarationAccepted"
          type="checkbox"
          required
          defaultChecked={Boolean(details)}
          className="mt-1 accent-violet-700"
        />
        I have the rights to transfer the listed assets and have excluded any third-party material I
        cannot transfer.
      </label>
      <Button type="submit" variant="primary" disabled={saving} className="sm:col-span-2">
        {saving ? 'Saving…' : 'Save draft'}
      </Button>
    </form>
  );
}
