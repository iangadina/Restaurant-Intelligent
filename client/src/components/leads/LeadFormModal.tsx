import { useEffect, useMemo, useState } from 'react';
import { Save, Sparkles } from 'lucide-react';
import type { Lead, LeadFormValues, LeadSource, LeadStatus, RestaurantCategory } from '@/types';
import { CITIES, LEAD_SOURCES, LEAD_STATUSES, RESTAURANT_CATEGORIES } from '@/types';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Form';
import { ScoreRing } from '@/components/ui/ScoreRing';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { scoreLead } from '@/services/leadScoringService';
import { SCORE_TIERS } from '@/lib/constants';

const EMPTY: LeadFormValues = {
  name: '',
  category: 'Kenyan',
  phone: '',
  email: '',
  website: '',
  address: '',
  city: 'Nairobi',
  area: '',
  lat: '-1.2864',
  lng: '36.8172',
  rating: '4.2',
  reviewCount: '80',
  status: 'New',
  source: 'Manual',
  note: '',
};

function leadToForm(lead: Lead): LeadFormValues {
  return {
    name: lead.name,
    category: lead.category,
    phone: lead.phone ?? '',
    email: lead.email ?? '',
    website: lead.website ?? '',
    address: lead.address,
    city: lead.city,
    area: lead.area ?? '',
    lat: String(lead.lat),
    lng: String(lead.lng),
    rating: String(lead.rating),
    reviewCount: String(lead.reviewCount),
    status: lead.status,
    source: lead.source,
    note: '',
  };
}

export function LeadFormModal({
  open,
  onClose,
  lead,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  lead?: Lead;
  onSaved?: (lead: Lead) => void;
}) {
  const { addLead, updateLead, settings } = useAppData();
  const toast = useToast();
  const [form, setForm] = useState<LeadFormValues>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(lead ? leadToForm(lead) : EMPTY);
    setErrors({});
  }, [open, lead]);

  const set = <K extends keyof LeadFormValues>(key: K, value: LeadFormValues[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const preview = useMemo(
    () =>
      scoreLead(
        {
          rating: Number(form.rating) || 0,
          reviewCount: Number(form.reviewCount) || 0,
          phone: form.phone || undefined,
          email: form.email || undefined,
          website: form.website || undefined,
          address: form.address,
          city: form.city,
          lat: Number(form.lat),
          lng: Number(form.lng),
          category: form.category,
        },
        settings.scoring,
      ),
    [form, settings.scoring],
  );
  const tier = SCORE_TIERS[preview.tier];

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = 'Restaurant name is required.';
    if (!form.address.trim()) next.address = 'Address is required.';
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      next.email = 'Enter a valid email address.';
    }
    if (form.phone && form.phone.replace(/\D/g, '').length < 9) {
      next.phone = 'Enter a valid phone number.';
    }
    const rating = Number(form.rating);
    if (!Number.isFinite(rating) || rating < 0 || rating > 5) {
      next.rating = 'Rating must be between 0 and 5.';
    }
    const reviews = Number(form.reviewCount);
    if (!Number.isFinite(reviews) || reviews < 0) {
      next.reviewCount = 'Reviews cannot be negative.';
    }
    const lat = Number(form.lat);
    const lng = Number(form.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) next.lat = 'Latitude must be between -90 and 90.';
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) next.lng = 'Longitude must be between -180 and 180.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;
    setSaving(true);
    window.setTimeout(() => {
      if (lead) {
        const patch: Partial<Lead> = {
          name: form.name.trim(),
          category: form.category,
          phone: form.phone.trim() || undefined,
          email: form.email.trim() || undefined,
          website: form.website.trim() || undefined,
          address: form.address.trim(),
          city: form.city,
          area: form.area.trim() || undefined,
          lat: Number(form.lat),
          lng: Number(form.lng),
          rating: Number(form.rating),
          reviewCount: Number(form.reviewCount),
          status: form.status,
          source: form.source,
        };
        updateLead(lead.id, patch, 'Lead details updated');
        const updated: Lead = { ...lead, ...patch, score: preview.score };
        toast.success('Lead updated', `${form.name} has been saved.`);
        onSaved?.(updated);
      } else {
        const result = addLead({
          name: form.name.trim(),
          category: form.category,
          phone: form.phone.trim() || undefined,
          email: form.email.trim() || undefined,
          website: form.website.trim() || undefined,
          address: form.address.trim(),
          city: form.city,
          area: form.area.trim() || undefined,
          lat: Number(form.lat),
          lng: Number(form.lng),
          rating: Number(form.rating),
          reviewCount: Number(form.reviewCount),
          status: form.status,
          source: form.source,
          initialNote: form.note,
        });
        if (result.existed) {
          toast.info('Lead already exists', `${result.lead.name} is already in your CRM.`);
        } else {
          toast.success('Lead created', `${form.name} was added to the pipeline.`);
        }
        onSaved?.(result.lead);
      }
      setSaving(false);
      onClose();
    }, 250);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={lead ? 'Edit lead' : 'Add a lead'}
      description={
        lead
          ? 'Update contact, location and pipeline details. Score recalculates automatically.'
          : 'Capture a restaurant manually. Fields marked * are required.'
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleSubmit}
            loading={saving}
            icon={<Save className="h-4 w-4" />}
          >
            {lead ? 'Save changes' : 'Create lead'}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_210px]">
        <div className="space-y-5">
          <section>
            <h3 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-ink-400">
              Restaurant details
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Restaurant name" required error={errors.name} className="sm:col-span-2">
                <Input
                  value={form.name}
                  onChange={(event) => set('name', event.target.value)}
                  placeholder="e.g. The Copper Skillet"
                />
              </Field>
              <Field label="Category">
                <Select
                  value={form.category}
                  onChange={(event) => set('category', event.target.value as RestaurantCategory)}
                >
                  {RESTAURANT_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="City">
                <Select value={form.city} onChange={(event) => set('city', event.target.value as Lead['city'])}>
                  {CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Estate / neighbourhood">
                <Input
                  value={form.area}
                  onChange={(event) => set('area', event.target.value)}
                  placeholder="e.g. Westlands"
                />
              </Field>
              <Field label="Address" required error={errors.address}>
                <Input
                  value={form.address}
                  onChange={(event) => set('address', event.target.value)}
                  placeholder="Street, building, town"
                />
              </Field>
            </div>
          </section>

          <section>
            <h3 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-ink-400">
              Contact information
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Phone" error={errors.phone} hint="Include country code where possible.">
                <Input
                  value={form.phone}
                  onChange={(event) => set('phone', event.target.value)}
                  placeholder="+254 700 000 000"
                />
              </Field>
              <Field label="Email" error={errors.email}>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(event) => set('email', event.target.value)}
                  placeholder="hello@restaurant.example.com"
                />
              </Field>
              <Field label="Website" className="sm:col-span-2">
                <Input
                  value={form.website}
                  onChange={(event) => set('website', event.target.value)}
                  placeholder="https://restaurant.example.com"
                />
              </Field>
            </div>
          </section>

          <section>
            <h3 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-ink-400">
              Reputation & location
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Google rating" error={errors.rating}>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  max="5"
                  value={form.rating}
                  onChange={(event) => set('rating', event.target.value)}
                />
              </Field>
              <Field label="Number of reviews" error={errors.reviewCount}>
                <Input
                  type="number"
                  min="0"
                  value={form.reviewCount}
                  onChange={(event) => set('reviewCount', event.target.value)}
                />
              </Field>
              <Field label="Latitude" error={errors.lat}>
                <Input value={form.lat} onChange={(event) => set('lat', event.target.value)} />
              </Field>
              <Field label="Longitude" error={errors.lng}>
                <Input value={form.lng} onChange={(event) => set('lng', event.target.value)} />
              </Field>
            </div>
          </section>

          <section>
            <h3 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-ink-400">
              Pipeline
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Status">
                <Select
                  value={form.status}
                  onChange={(event) => set('status', event.target.value as LeadStatus)}
                >
                  {LEAD_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Lead source">
                <Select
                  value={form.source}
                  onChange={(event) => set('source', event.target.value as LeadSource)}
                >
                  {LEAD_SOURCES.map((source) => (
                    <option key={source} value={source}>
                      {source}
                    </option>
                  ))}
                </Select>
              </Field>
              {!lead ? (
                <Field label="Opening note" className="sm:col-span-2">
                  <Textarea
                    value={form.note}
                    onChange={(event) => set('note', event.target.value)}
                    placeholder="Context from a call, visit or referral…"
                    className="min-h-[74px]"
                  />
                </Field>
              ) : null}
            </div>
          </section>
        </div>

        <aside className="space-y-3">
          <div className="rounded-2xl border border-ink-200 bg-ink-50/50 p-4 text-center">
            <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Live score preview</p>
            <div className="mt-2 flex justify-center">
              <ScoreRing score={preview.score} size={84} />
            </div>
            <span
              className="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold"
              style={{ backgroundColor: `${tier.hex}18`, color: tier.hex }}
            >
              <Sparkles className="h-3 w-3" />
              {tier.label}
            </span>
            <p className="mt-2 text-[10px] leading-relaxed text-ink-400">
              Score updates as you complete contact and business details.
            </p>
          </div>
          <div className="rounded-2xl border border-ink-200 bg-white p-3">
            <p className="text-[9px] font-bold uppercase tracking-widest text-ink-400">Weighting</p>
            <div className="mt-2 space-y-1.5 text-[10px] text-ink-500">
              <p className="flex justify-between"><span>Rating</span><span className="font-semibold">{settings.scoring.rating}%</span></p>
              <p className="flex justify-between"><span>Reviews</span><span className="font-semibold">{settings.scoring.reviews}%</span></p>
              <p className="flex justify-between"><span>Contactability</span><span className="font-semibold">{settings.scoring.contact}%</span></p>
              <p className="flex justify-between"><span>Category fit</span><span className="font-semibold">{settings.scoring.category}%</span></p>
              <p className="flex justify-between"><span>Completeness</span><span className="font-semibold">{settings.scoring.completeness}%</span></p>
            </div>
          </div>
          <div className="rounded-2xl border border-dashed border-ink-200 p-3 text-[10px] leading-relaxed text-ink-400">
            Tip: a phone number and website significantly improve contactability, a major driver of lead score.
          </div>
        </aside>
      </div>
    </Modal>
  );
}
