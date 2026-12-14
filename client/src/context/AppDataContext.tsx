import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  AppData,
  AppSettings,
  Lead,
  LeadActivity,
  LeadInput,
  LeadNote,
  LeadStatus,
  Restaurant,
} from '@/types';
import { createInitialData, clearAppData, loadAppData, saveAppData } from '@/services/storage';
import { fetchWorkspaceFromApi } from '@/services/api';
import {
  initWorkspaceSync,
  requestWorkspaceSync,
  resetRemoteWorkspace,
  setWorkspaceSyncHandlers,
  adoptServerLeads,
} from '@/services/workspaceSync';
import { useToast } from '@/context/ToastContext';
import { scoreLead } from '@/services/leadScoringService';
import { uid } from '@/lib/utils';
import { makeActivity } from '@/data/leads';

interface ActionResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

interface AddLeadResult {
  lead: Lead;
  existed: boolean;
}

interface AppDataContextValue {
  data: AppData;
  restaurants: Restaurant[];
  leads: Lead[];
  settings: AppSettings;
  addLead: (input: LeadInput) => AddLeadResult;
  updateLead: (id: string, patch: Partial<Lead>, activityMessage?: string) => void;
  deleteLead: (id: string) => void;
  bulkUpdateStatus: (ids: string[], status: LeadStatus) => void;
  bulkDelete: (ids: string[]) => void;
  changeStatus: (id: string, status: LeadStatus) => void;
  addNote: (leadId: string, body: string) => ActionResult<LeadNote>;
  deleteNote: (leadId: string, noteId: string) => void;
  logContact: (leadId: string, channel: 'call' | 'whatsapp' | 'email' | 'website') => void;
  addRestaurantToLeads: (restaurant: Restaurant) => AddLeadResult;
  addRestaurantsToLeads: (restaurants: Restaurant[]) => { added: number; skipped: number };
  archiveLead: (id: string, archived?: boolean) => void;
  setFollowUp: (id: string, date: string | undefined) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetWorkspace: () => void;
  applyServerLeads: (leads: Lead[]) => void;
  applyServerLeadDeletion: (leadIds: string[]) => void;
  getLeadById: (id: string) => Lead | undefined;
  getLeadForRestaurant: (restaurantId: string) => Lead | undefined;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

function activity(type: LeadActivity['type'], message: string, actor: string): LeadActivity {
  return makeActivity(type, message, actor);
}

function withScore(lead: Lead, settings: AppSettings): Lead {
  const result = scoreLead(lead, settings.scoring);
  return { ...lead, score: result.score };
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => loadAppData() ?? createInitialData());
  const [remoteReady, setRemoteReady] = useState(false);
  const toast = useToast();
  const actor = data.settings.profile.name;
  const actorRef = useRef(actor);
  actorRef.current = actor;

  // Hydrate from the API when it is available. The LocalStorage snapshot is the
  // instant-render fallback, so the UI never waits on the network.
  useEffect(() => {
    let cancelled = false;
    fetchWorkspaceFromApi().then((remote) => {
      if (cancelled || !remote) return;
      initWorkspaceSync(remote);
      setData(remote);
      setRemoteReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep the sync layer's handlers pointed at the latest component state.
  useEffect(() => {
    const replaceLead = (lead: Lead) => {
      setData((current) => ({
        ...current,
        leads: current.leads.map((item) => (item.id === lead.id ? lead : item)),
      }));
    };

    setWorkspaceSyncHandlers({
      onLeadSynced: replaceLead,
      onLeadConflict: (lead) => {
        replaceLead(lead);
        toast.info(
          'Lead merged from another session',
          `${lead.name} was updated elsewhere. Notes and activity were combined.`,
        );
      },
    });

    return () => setWorkspaceSyncHandlers({});
  }, [toast]);

  // Debounced persistence: LocalStorage always, per-entity API sync when online.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveAppData(data);
      if (remoteReady) requestWorkspaceSync(data);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [data, remoteReady]);

  const addLead = useCallback((input: LeadInput): AddLeadResult => {
    const now = new Date().toISOString();
    const existing = input.restaurantId
      ? data.leads.find((lead) => lead.restaurantId === input.restaurantId)
      : data.leads.find(
          (lead) => lead.name.trim().toLowerCase() === input.name.trim().toLowerCase(),
        );

    if (existing) {
      return { lead: existing, existed: true };
    }

    const newLead: Lead = {
      id: uid('lead'),
      restaurantId: input.restaurantId,
      name: input.name,
      category: input.category,
      phone: input.phone,
      email: input.email,
      website: input.website,
      address: input.address,
      city: input.city,
      area: input.area,
      lat: input.lat,
      lng: input.lng,
      rating: input.rating,
      reviewCount: input.reviewCount,
      score: 0,
      status: input.status,
      discoveredAt: now,
      lastContactedAt: input.status !== 'New' ? now : undefined,
      notes: [],
      activities: [
        activity(
          'created',
          input.restaurantId
            ? `Imported ${input.name} from restaurant discovery`
            : `Created lead for ${input.name}`,
          actorRef.current,
        ),
      ],
      source: input.source,
    };

    if (input.initialNote?.trim()) {
      newLead.notes.push({
        id: uid('note'),
        body: input.initialNote.trim(),
        createdAt: now,
        author: actorRef.current,
      });
      newLead.activities.push(activity('note', 'Added a note', actorRef.current));
    }

    const scored = withScore(newLead, data.settings);
    setData((current) => ({ ...current, leads: [scored, ...current.leads] }));
    return { lead: scored, existed: false };
  }, [data.leads, data.settings]);

  const updateLead = useCallback((id: string, patch: Partial<Lead>, activityMessage?: string) => {
    setData((current) => ({
      ...current,
      leads: current.leads.map((lead) => {
        if (lead.id !== id) return lead;
        const merged = { ...lead, ...patch };
        const nextActivities = activityMessage
          ? [activity('updated', activityMessage, actorRef.current), ...lead.activities]
          : lead.activities;
        return withScore({ ...merged, activities: nextActivities }, current.settings);
      }),
    }));
  }, []);

  const deleteLead = useCallback((id: string) => {
    setData((current) => ({ ...current, leads: current.leads.filter((lead) => lead.id !== id) }));
  }, []);

  const bulkUpdateStatus = useCallback((ids: string[], status: LeadStatus) => {
    setData((current) => {
      const idSet = new Set(ids);
      return {
        ...current,
        leads: current.leads.map((lead) => {
          if (!idSet.has(lead.id) || lead.status === status) return lead;
          return withScore(
            {
              ...lead,
              status,
              lastContactedAt: status !== 'New' ? new Date().toISOString() : lead.lastContactedAt,
              activities: [
                activity(
                  'status',
                  `Status changed from ${lead.status} to ${status} (bulk update)`,
                  actorRef.current,
                ),
                ...lead.activities,
              ],
            },
            current.settings,
          );
        }),
      };
    });
  }, []);

  const bulkDelete = useCallback((ids: string[]) => {
    const idSet = new Set(ids);
    setData((current) => ({ ...current, leads: current.leads.filter((lead) => !idSet.has(lead.id)) }));
  }, []);

  const changeStatus = useCallback((id: string, status: LeadStatus) => {
    setData((current) => ({
      ...current,
      leads: current.leads.map((lead) => {
        if (lead.id !== id || lead.status === status) return lead;
        return withScore(
          {
            ...lead,
            status,
            lastContactedAt: status !== 'New' ? new Date().toISOString() : lead.lastContactedAt,
            activities: [
              activity('status', `Status changed from ${lead.status} to ${status}`, actorRef.current),
              ...lead.activities,
            ],
          },
          current.settings,
        );
      }),
    }));
  }, []);

  const addNote = useCallback((leadId: string, body: string): ActionResult<LeadNote> => {
    const trimmed = body.trim();
    if (!trimmed) return { ok: false, error: 'Note cannot be empty.' };
    const note: LeadNote = {
      id: uid('note'),
      body: trimmed,
      createdAt: new Date().toISOString(),
      author: actorRef.current,
    };
    setData((current) => ({
      ...current,
      leads: current.leads.map((lead) =>
        lead.id === leadId
          ? {
              ...lead,
              notes: [note, ...lead.notes],
              activities: [activity('note', 'Added a note', actorRef.current), ...lead.activities],
            }
          : lead,
      ),
    }));
    return { ok: true, data: note };
  }, []);

  const deleteNote = useCallback((leadId: string, noteId: string) => {
    setData((current) => ({
      ...current,
      leads: current.leads.map((lead) =>
        lead.id === leadId
          ? {
              ...lead,
              notes: lead.notes.filter((note) => note.id !== noteId),
              activities: [
                activity('updated', 'Deleted a note', actorRef.current),
                ...lead.activities,
              ],
            }
          : lead,
      ),
    }));
  }, []);

  const logContact = useCallback(
    (leadId: string, channel: 'call' | 'whatsapp' | 'email' | 'website') => {
      const labels = {
        call: 'Logged an outbound call',
        whatsapp: 'Opened WhatsApp conversation',
        email: 'Opened email composer',
        website: 'Opened restaurant website',
      };
      setData((current) => ({
        ...current,
        leads: current.leads.map((lead) =>
          lead.id === leadId
            ? {
                ...lead,
                lastContactedAt: new Date().toISOString(),
                activities: [
                  activity('contacted', labels[channel], actorRef.current),
                  ...lead.activities,
                ],
              }
            : lead,
        ),
      }));
    },
    [],
  );

  const addRestaurantToLeads = useCallback(
    (restaurant: Restaurant): AddLeadResult =>
      addLead({
        name: restaurant.name,
        category: restaurant.category,
        phone: restaurant.phone,
        email: restaurant.email,
        website: restaurant.website,
        address: restaurant.address,
        city: restaurant.city,
        area: restaurant.area,
        lat: restaurant.lat,
        lng: restaurant.lng,
        rating: restaurant.rating,
        reviewCount: restaurant.reviewCount,
        status: 'New',
        source:
          restaurant.source === 'serpapi'
            ? 'SerpAPI'
            : restaurant.source === 'google'
              ? 'Google Places'
              : 'Google Places (Demo)',
        restaurantId: restaurant.id,
      }),
    [addLead],
  );

  /**
   * Adds several discovered venues in one state update, skipping anything
   * already in the CRM. Used by the Discovery bulk and auto-qualify actions.
   */
  const addRestaurantsToLeads = useCallback(
    (restaurants: Restaurant[]): { added: number; skipped: number } => {
      const existingRestaurantIds = new Set(
        data.leads.map((lead) => lead.restaurantId).filter(Boolean),
      );
      const existingNames = new Set(
        data.leads.map((lead) => lead.name.trim().toLowerCase()),
      );
      const now = new Date().toISOString();
      const additions: Lead[] = [];
      let skipped = 0;

      for (const restaurant of restaurants) {
        const nameKey = restaurant.name.trim().toLowerCase();
        if (existingRestaurantIds.has(restaurant.id) || existingNames.has(nameKey)) {
          skipped += 1;
          continue;
        }
        const newLead: Lead = {
          id: uid('lead'),
          restaurantId: restaurant.id,
          name: restaurant.name,
          category: restaurant.category,
          phone: restaurant.phone,
          email: restaurant.email,
          website: restaurant.website,
          address: restaurant.address,
          city: restaurant.city,
          area: restaurant.area,
          lat: restaurant.lat,
          lng: restaurant.lng,
          rating: restaurant.rating,
          reviewCount: restaurant.reviewCount,
          score: 0,
          status: 'New',
          discoveredAt: now,
          notes: [],
          activities: [
            activity('created', `Imported ${restaurant.name} from restaurant discovery`, actorRef.current),
          ],
          source:
            restaurant.source === 'serpapi'
              ? 'SerpAPI'
              : restaurant.source === 'google'
                ? 'Google Places'
                : 'Google Places (Demo)',
        };
        additions.push(withScore(newLead, data.settings));
        existingRestaurantIds.add(restaurant.id);
        existingNames.add(nameKey);
      }

      if (additions.length > 0) {
        setData((current) => {
          const currentIds = new Set(
            current.leads.map((lead) => lead.restaurantId).filter(Boolean),
          );
          const currentNames = new Set(
            current.leads.map((lead) => lead.name.trim().toLowerCase()),
          );
          const fresh = additions.filter(
            (lead) =>
              !currentIds.has(lead.restaurantId) &&
              !currentNames.has(lead.name.trim().toLowerCase()),
          );
          return fresh.length > 0
            ? { ...current, leads: [...fresh, ...current.leads] }
            : current;
        });
      }

      return { added: additions.length, skipped };
    },
    [data.leads, data.settings],
  );

  const archiveLead = useCallback(
    (id: string, archived = true) => {
      updateLead(
        id,
        { archivedAt: archived ? new Date().toISOString() : undefined },
        archived ? 'Lead archived' : 'Lead restored',
      );
    },
    [updateLead],
  );

  const setFollowUp = useCallback(
    (id: string, date: string | undefined) => {
      updateLead(
        id,
        { nextFollowUpAt: date || undefined },
        date ? `Follow-up scheduled for ${date}` : 'Follow-up date cleared',
      );
    },
    [updateLead],
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setData((current) => {
      const settings: AppSettings = {
        ...current.settings,
        ...patch,
        profile: { ...current.settings.profile, ...patch.profile },
        business: { ...current.settings.business, ...patch.business },
        scoring: { ...current.settings.scoring, ...patch.scoring },
        export: { ...current.settings.export, ...patch.export },
      };
      const scoringChanged =
        JSON.stringify(settings.scoring) !== JSON.stringify(current.settings.scoring);
      return {
        ...current,
        settings,
        leads: scoringChanged
          ? current.leads.map((lead) => withScore(lead, settings))
          : current.leads,
      };
    });
  }, []);

  const resetWorkspace = useCallback(() => {
    clearAppData();
    const fresh = createInitialData();
    setData(fresh);
    if (remoteReady) {
      void resetRemoteWorkspace().then((remote) => {
        if (remote) setData(remote);
      });
    }
  }, [remoteReady]);

  const getLeadById = useCallback(
    (id: string) => data.leads.find((lead) => lead.id === id),
    [data.leads],
  );

  /** Merges records the server just changed (e.g. a confirmed copilot action). */
  const applyServerLeads = useCallback((leads: Lead[]) => {
    if (leads.length === 0) return;
    adoptServerLeads(leads);
    setData((current) => {
      const byId = new Map(leads.map((lead) => [lead.id, lead]));
      const existing = new Set(current.leads.map((lead) => lead.id));
      const merged = current.leads.map((lead) => byId.get(lead.id) ?? lead);
      const additions = leads.filter((lead) => !existing.has(lead.id));
      return { ...current, leads: [...additions, ...merged] };
    });
  }, []);

  const applyServerLeadDeletion = useCallback((leadIds: string[]) => {
    if (leadIds.length === 0) return;
    const removed = new Set(leadIds);
    setData((current) => ({
      ...current,
      leads: current.leads.filter((lead) => !removed.has(lead.id)),
    }));
  }, []);

  const getLeadForRestaurant = useCallback(
    (restaurantId: string) =>
      data.leads.find((lead) => lead.restaurantId === restaurantId) ??
      data.leads.find(
        (lead) =>
          lead.name.toLowerCase() ===
          data.restaurants.find((restaurant) => restaurant.id === restaurantId)?.name.toLowerCase(),
      ),
    [data.leads, data.restaurants],
  );

  const value = useMemo<AppDataContextValue>(
    () => ({
      data,
      restaurants: data.restaurants,
      leads: data.leads,
      settings: data.settings,
      addLead,
      updateLead,
      deleteLead,
      bulkUpdateStatus,
      bulkDelete,
      changeStatus,
      addNote,
      deleteNote,
      logContact,
      addRestaurantToLeads,
      addRestaurantsToLeads,
      archiveLead,
      setFollowUp,
      updateSettings,
      resetWorkspace,
      applyServerLeads,
      applyServerLeadDeletion,
      getLeadById,
      getLeadForRestaurant,
    }),
    [
      data,
      addLead,
      updateLead,
      deleteLead,
      bulkUpdateStatus,
      bulkDelete,
      changeStatus,
      addNote,
      deleteNote,
      logContact,
      addRestaurantToLeads,
      addRestaurantsToLeads,
      archiveLead,
      setFollowUp,
      updateSettings,
      resetWorkspace,
      applyServerLeads,
      applyServerLeadDeletion,
      getLeadById,
      getLeadForRestaurant,
    ],
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppDataContextValue {
  const context = useContext(AppDataContext);
  if (!context) throw new Error('useAppData must be used inside AppDataProvider');
  return context;
}
