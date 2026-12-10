import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Save,
  Settings2,
  ShieldAlert,
  Sparkles,
  Target,
  UserRound,
} from 'lucide-react';
import type { AppSettings, City } from '@/types';
import { CITIES } from '@/types';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Form';
import { Avatar } from '@/components/ui/Avatar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/context/ToastContext';
import { DEFAULT_SCORING_WEIGHTS } from '@/services/leadScoringService';
import { getStorageSummary } from '@/services/storage';
import { exportLeadsCsv, exportRestaurantsCsv, exportWorkspaceJson } from '@/services/csvService';
import { cn, formatDateTime, formatNumber } from '@/lib/utils';

type TabId = 'profile' | 'business' | 'search' | 'data';

const TABS: Array<{ id: TabId; label: string; icon: typeof UserRound }> = [
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'business', label: 'Business', icon: Building2 },
  { id: 'search', label: 'Search & scoring', icon: Target },
  { id: 'data', label: 'Data & export', icon: Database },
];

const SCORING_FACTORS: Array<{ key: keyof AppSettings['scoring']; label: string; description: string }> = [
  { key: 'rating', label: 'Google rating', description: 'Higher-rated venues get more points.' },
  { key: 'reviews', label: 'Review volume', description: 'Logarithmic: 50–500 reviews matters most.' },
  { key: 'contact', label: 'Contactability', description: 'Phone, website and email availability.' },
  { key: 'category', label: 'Category fit', description: 'How well the segment fits a POS product.' },
  { key: 'completeness', label: 'Business completeness', description: 'Address, coordinates and contact data.' },
];

export function SettingsPage() {
  const {
    settings,
    leads,
    restaurants,
    updateSettings,
    resetWorkspace,
  } = useAppData();
  const toast = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabId>('profile');
  const [profile, setProfile] = useState(settings.profile);
  const [business, setBusiness] = useState(settings.business);
  const [defaultCity, setDefaultCity] = useState<City>(settings.defaultCity);
  const [scoring, setScoring] = useState(settings.scoring);
  const [exportPrefs, setExportPrefs] = useState(settings.export);
  const [resetOpen, setResetOpen] = useState(false);

  useEffect(() => setProfile(settings.profile), [settings.profile]);
  useEffect(() => setBusiness(settings.business), [settings.business]);
  useEffect(() => setDefaultCity(settings.defaultCity), [settings.defaultCity]);
  useEffect(() => setScoring(settings.scoring), [settings.scoring]);
  useEffect(() => setExportPrefs(settings.export), [settings.export]);

  const scoringTotal = useMemo(
    () => Object.values(scoring).reduce((sum, value) => sum + Number(value), 0),
    [scoring],
  );
  const storage = getStorageSummary();

  const saveProfile = () => {
    if (!profile.name.trim() || !profile.email.trim()) {
      toast.error('Missing profile details', 'Name and email are required.');
      return;
    }
    updateSettings({ profile });
    toast.success('Profile saved', 'Your personal details were updated.');
  };

  const saveBusiness = () => {
    if (!business.name.trim()) {
      toast.error('Business name required', 'Add your company name before saving.');
      return;
    }
    updateSettings({ business });
    toast.success('Business saved', 'Business information updated.');
  };

  const saveSearch = () => {
    updateSettings({ defaultCity });
    toast.success('Default location saved', `${defaultCity} is now your default discovery location.`);
  };

  const saveScoring = () => {
    if (scoringTotal !== 100) {
      toast.error('Weights must total 100', `Current total is ${scoringTotal}. Adjust the sliders before saving.`);
      return;
    }
    updateSettings({ scoring });
    toast.success('Scoring updated', 'All lead scores were recalculated with the new weights.');
  };

  const saveExport = () => {
    updateSettings({ export: exportPrefs });
    toast.success('Export preferences saved', 'CSV exports will use these settings.');
  };

  const handleReset = () => {
    resetWorkspace();
    setResetOpen(false);
    toast.success('Demo workspace restored', 'Sample restaurants, leads and settings were reloaded.');
    navigate('/');
  };

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Manage your profile, business, lead scoring and demo data."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[220px_1fr]">
        <Card className="h-fit p-2">
          <nav className="flex gap-1 overflow-x-auto lg:flex-col">
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[12px] font-semibold transition',
                    tab === item.id
                      ? 'bg-ink-950 text-white'
                      : 'text-ink-500 hover:bg-ink-50 hover:text-ink-900',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </Card>

        <div className="space-y-4">
          {tab === 'profile' ? (
            <>
              <Card>
                <CardHeader
                  title="User profile"
                  subtitle="Shown across the workspace and used as the author on notes and activities."
                  icon={<UserRound className="h-4 w-4" />}
                />
                <CardBody className="space-y-4 pt-4">
                  <div className="flex items-center gap-4 rounded-2xl border border-ink-100 bg-ink-50/50 p-4">
                    <Avatar name={profile.name || 'New User'} size="xl" color="#0b1220" />
                    <div>
                      <p className="font-display text-sm font-bold text-ink-950">{profile.name || 'Your name'}</p>
                      <p className="text-[11px] text-ink-500">{profile.role || 'Your role'}</p>
                      <p className="mt-0.5 text-[10px] text-ink-400">{profile.email || 'Your email'}</p>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Full name">
                      <Input
                        value={profile.name}
                        onChange={(event) => setProfile((current) => ({ ...current, name: event.target.value }))}
                      />
                    </Field>
                    <Field label="Role">
                      <Input
                        value={profile.role}
                        onChange={(event) => setProfile((current) => ({ ...current, role: event.target.value }))}
                      />
                    </Field>
                    <Field label="Email">
                      <Input
                        type="email"
                        value={profile.email}
                        onChange={(event) => setProfile((current) => ({ ...current, email: event.target.value }))}
                      />
                    </Field>
                    <Field label="Phone">
                      <Input
                        value={profile.phone}
                        onChange={(event) => setProfile((current) => ({ ...current, phone: event.target.value }))}
                      />
                    </Field>
                  </div>
                  <div className="flex justify-end">
                    <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={saveProfile}>
                      Save profile
                    </Button>
                  </div>
                </CardBody>
              </Card>
              <Card className="p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-ink-900">Demo session</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500">
                      This prototype syncs with the bundled demo API and keeps a LocalStorage snapshot for instant,
                      offline rendering. Profile changes are applied immediately to new notes and activity entries.
                    </p>
                  </div>
                </div>
              </Card>
            </>
          ) : null}

          {tab === 'business' ? (
            <Card>
              <CardHeader
                title="Business information"
                subtitle="Used in exports and workspace branding."
                icon={<Building2 className="h-4 w-4" />}
              />
              <CardBody className="space-y-4 pt-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Business name">
                    <Input
                      value={business.name}
                      onChange={(event) => setBusiness((current) => ({ ...current, name: event.target.value }))}
                    />
                  </Field>
                  <Field label="Industry">
                    <Input
                      value={business.industry}
                      onChange={(event) => setBusiness((current) => ({ ...current, industry: event.target.value }))}
                    />
                  </Field>
                  <Field label="Email">
                    <Input
                      type="email"
                      value={business.email}
                      onChange={(event) => setBusiness((current) => ({ ...current, email: event.target.value }))}
                    />
                  </Field>
                  <Field label="Phone">
                    <Input
                      value={business.phone}
                      onChange={(event) => setBusiness((current) => ({ ...current, phone: event.target.value }))}
                    />
                  </Field>
                  <Field label="Website" className="sm:col-span-2">
                    <Input
                      value={business.website}
                      onChange={(event) => setBusiness((current) => ({ ...current, website: event.target.value }))}
                    />
                  </Field>
                  <Field label="Address" className="sm:col-span-2">
                    <Input
                      value={business.address}
                      onChange={(event) => setBusiness((current) => ({ ...current, address: event.target.value }))}
                    />
                  </Field>
                </div>
                <div className="flex justify-end">
                  <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={saveBusiness}>
                    Save business
                  </Button>
                </div>
              </CardBody>
            </Card>
          ) : null}

          {tab === 'search' ? (
            <>
              <Card>
                <CardHeader
                  title="Default search location"
                  subtitle="Discovery and map pages start from this territory."
                  icon={<MapPin className="h-4 w-4" />}
                />
                <CardBody className="space-y-4 pt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="City" hint="Used as the default discovery filter.">
                      <Select value={defaultCity} onChange={(event) => setDefaultCity(event.target.value as City)}>
                        {CITIES.map((city) => (
                          <option key={city} value={city}>
                            {city}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <div className="flex items-end">
                      <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={saveSearch}>
                        Save location
                      </Button>
                    </div>
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title="Lead scoring weights"
                  subtitle="Scores are recalculated for every lead when weights change. Weights must total 100."
                  icon={<Target className="h-4 w-4" />}
                  action={
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ring-inset',
                        scoringTotal === 100
                          ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                          : 'bg-amber-50 text-amber-700 ring-amber-200',
                      )}
                    >
                      {scoringTotal} / 100
                    </span>
                  }
                />
                <CardBody className="space-y-4 pt-4">
                  {SCORING_FACTORS.map((factor) => (
                    <div key={factor.key}>
                      <div className="mb-1.5 flex items-center justify-between">
                        <div>
                          <p className="text-xs font-semibold text-ink-800">{factor.label}</p>
                          <p className="text-[10px] text-ink-400">{factor.description}</p>
                        </div>
                        <span className="rounded-lg bg-ink-50 px-2 py-1 text-[11px] font-bold tabular-nums text-ink-700">
                          {scoring[factor.key]}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={50}
                        step={5}
                        value={scoring[factor.key]}
                        onChange={(event) =>
                          setScoring((current) => ({ ...current, [factor.key]: Number(event.target.value) }))
                        }
                        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ink-100 accent-brand-500"
                      />
                    </div>
                  ))}
                  <div className="flex flex-col gap-2 border-t border-ink-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      onClick={() => setScoring(DEFAULT_SCORING_WEIGHTS)}
                      className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-500 hover:text-brand-700"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset to defaults
                    </button>
                    <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={saveScoring}>
                      Save scoring
                    </Button>
                  </div>
                </CardBody>
              </Card>
            </>
          ) : null}

          {tab === 'data' ? (
            <>
              <Card>
                <CardHeader
                  title="Data export settings"
                  subtitle="Choose what is included when you export leads to CSV."
                  icon={<Download className="h-4 w-4" />}
                />
                <CardBody className="space-y-4 pt-4">
                  <div className="space-y-2">
                    {[
                      {
                        key: 'includeNotes' as const,
                        label: 'Include notes',
                        description: 'Adds all lead notes to the exported CSV.',
                      },
                      {
                        key: 'includeActivities' as const,
                        label: 'Include activity count',
                        description: 'Adds the number of logged activities per lead.',
                      },
                    ].map((item) => (
                      <label
                        key={item.key}
                        className="flex cursor-pointer items-start gap-3 rounded-xl border border-ink-100 p-3 transition hover:bg-ink-50/50"
                      >
                        <input
                          type="checkbox"
                          checked={exportPrefs[item.key]}
                          onChange={(event) =>
                            setExportPrefs((current) => ({ ...current, [item.key]: event.target.checked }))
                          }
                          className="mt-0.5 h-4 w-4 rounded border-ink-300 accent-brand-500"
                        />
                        <span>
                          <span className="block text-xs font-semibold text-ink-800">{item.label}</span>
                          <span className="block text-[10px] text-ink-400">{item.description}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={saveExport}>
                      Save preferences
                    </Button>
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title="Export & backup"
                  subtitle="Download your workspace data at any time."
                  icon={<FileJson className="h-4 w-4" />}
                />
                <CardBody className="space-y-3 pt-4">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => {
                        exportLeadsCsv(leads, settings.export);
                        toast.success('Leads exported', `${leads.length} leads downloaded.`);
                      }}
                      className="flex flex-col items-start gap-2 rounded-xl border border-ink-100 p-3 text-left transition hover:border-brand-200 hover:bg-brand-50/40"
                    >
                      <Download className="h-4 w-4 text-brand-600" />
                      <span className="text-[11px] font-semibold text-ink-800">Leads CSV</span>
                      <span className="text-[9px] text-ink-400">{leads.length} rows</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportRestaurantsCsv(restaurants);
                        toast.success('Restaurants exported', `${restaurants.length} demo venues downloaded.`);
                      }}
                      className="flex flex-col items-start gap-2 rounded-xl border border-ink-100 p-3 text-left transition hover:border-brand-200 hover:bg-brand-50/40"
                    >
                      <Database className="h-4 w-4 text-sky-600" />
                      <span className="text-[11px] font-semibold text-ink-800">Restaurants CSV</span>
                      <span className="text-[9px] text-ink-400">{restaurants.length} demo venues</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportWorkspaceJson({ restaurants, leads, settings });
                        toast.success('Workspace backed up', 'A JSON backup was downloaded.');
                      }}
                      className="flex flex-col items-start gap-2 rounded-xl border border-ink-100 p-3 text-left transition hover:border-brand-200 hover:bg-brand-50/40"
                    >
                      <FileJson className="h-4 w-4 text-violet-600" />
                      <span className="text-[11px] font-semibold text-ink-800">JSON backup</span>
                      <span className="text-[9px] text-ink-400">Full workspace</span>
                    </button>
                  </div>
                  <div className="rounded-xl bg-ink-50 p-3 text-[10px] text-ink-500">
                    <p className="flex items-center justify-between">
                      <span>Local storage status</span>
                      <span className="font-semibold text-emerald-600">Saved automatically</span>
                    </p>
                    <p className="mt-1 flex items-center justify-between">
                      <span>Last saved</span>
                      <span className="font-medium text-ink-700">
                        {storage.savedAt ? formatDateTime(storage.savedAt) : 'Not saved yet'}
                      </span>
                    </p>
                    <p className="mt-1 flex items-center justify-between">
                      <span>Workspace size</span>
                      <span className="font-medium text-ink-700">{formatNumber(Math.round(storage.bytes / 1024))} KB</span>
                    </p>
                  </div>
                </CardBody>
              </Card>

              <Card className="border-rose-200">
                <CardHeader
                  title="Danger zone"
                  subtitle="Restore the original demo workspace. All your changes will be lost."
                  icon={<ShieldAlert className="h-4 w-4" />}
                />
                <CardBody className="pt-4">
                  <div className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs font-semibold text-rose-800">Reset demo workspace</p>
                      <p className="text-[10px] text-rose-600/80">
                        Reloads the {formatNumber(40)} sample restaurants, seeded leads and default settings.
                      </p>
                    </div>
                    <Button
                      variant="danger"
                      size="sm"
                      icon={<RotateCcw className="h-3.5 w-3.5" />}
                      onClick={() => setResetOpen(true)}
                    >
                      Reset demo data
                    </Button>
                  </div>
                </CardBody>
              </Card>
            </>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={handleReset}
        title="Reset demo workspace?"
        description="This will delete every change you have made and restore the original sample restaurants, leads and settings. This cannot be undone."
        confirmLabel="Reset workspace"
      />
    </div>
  );
}
