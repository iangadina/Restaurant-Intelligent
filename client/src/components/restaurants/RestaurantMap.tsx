import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import { ExternalLink, MapPin, Phone, Star } from 'lucide-react';
import type { Lead, Restaurant } from '@/types';
import { STATUS_META } from '@/lib/constants';
import { MAP_TILE_ATTRIBUTION, MAP_TILE_MAX_ZOOM, MAP_TILE_URL } from '@/lib/mapTiles';
import { formatNumber, cn } from '@/lib/utils';

interface MapRestaurant {
  restaurant: Restaurant;
  lead?: Lead;
}

function markerIcon(item: MapRestaurant, selected: boolean): L.DivIcon {
  const color = item.lead ? STATUS_META[item.lead.status].hex : '#64748b';
  const label = item.lead ? String(item.lead.score) : '★';
  const size = selected ? 42 : 34;
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 4],
    html: `<div class="ri-marker${selected ? ' is-selected' : ''}" style="--marker-color:${color};width:${size}px;height:${size}px">
      <span>${label}</span>
    </div>`,
  });
}

function MapController({
  items,
  selected,
  fitKey,
  focus,
}: {
  items: MapRestaurant[];
  selected?: MapRestaurant;
  fitKey: string;
  focus?: { lat: number; lng: number; zoom: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (focus) {
      map.flyTo([focus.lat, focus.lng], focus.zoom, { duration: 0.7 });
    }
  }, [focus, map]);

  useEffect(() => {
    if (selected) {
      map.flyTo([selected.restaurant.lat, selected.restaurant.lng], Math.max(map.getZoom(), 14), {
        duration: 0.6,
      });
    }
  }, [selected, map]);

  useEffect(() => {
    if (focus) return;
    if (items.length === 0) return;
    const bounds = L.latLngBounds(
      items.map((item) => [item.restaurant.lat, item.restaurant.lng] as [number, number]),
    );
    map.fitBounds(bounds, { padding: [44, 44], maxZoom: 14, animate: true });
    // fitKey intentionally drives re-fitting when filters change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, map]);

  return null;
}

export function RestaurantMap({
  restaurants,
  leads,
  selectedId,
  onSelect,
  onView,
  center,
  zoom = 12,
  fitKey = '',
  className = 'h-full w-full',
  focus,
}: {
  restaurants: Restaurant[];
  leads: Lead[];
  selectedId?: string;
  onSelect: (restaurant: Restaurant) => void;
  onView?: (restaurant: Restaurant, lead?: Lead) => void;
  center: { lat: number; lng: number };
  zoom?: number;
  fitKey?: string;
  className?: string;
  focus?: { lat: number; lng: number; zoom: number } | null;
}) {
  const items = useMemo<MapRestaurant[]>(
    () =>
      restaurants.map((restaurant) => ({
        restaurant,
        lead: leads.find(
          (lead) => lead.restaurantId === restaurant.id || lead.name === restaurant.name,
        ),
      })),
    [restaurants, leads],
  );

  const selected = items.find((item) => item.restaurant.id === selectedId);

  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={zoom}
      scrollWheelZoom
      className={className}
      zoomControl
      attributionControl
    >
      <TileLayer
        attribution={MAP_TILE_ATTRIBUTION}
        url={MAP_TILE_URL}
        maxZoom={MAP_TILE_MAX_ZOOM}
      />
      <MapController items={items} selected={selected} fitKey={fitKey} focus={focus} />
      {items.map((item) => {
        const { restaurant, lead } = item;
        return (
          <Marker
            key={restaurant.id}
            position={[restaurant.lat, restaurant.lng]}
            icon={markerIcon(item, restaurant.id === selectedId)}
            eventHandlers={{ click: () => onSelect(restaurant) }}
            zIndexOffset={restaurant.id === selectedId ? 1000 : 0}
          >
            <Popup minWidth={248} closeButton>
              <div className="ri-popup">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-bold leading-tight text-ink-950">{restaurant.name}</p>
                    <p className="mt-0.5 text-[10px] text-ink-500">
                      {restaurant.category} · {restaurant.area}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'rounded-md px-1.5 py-0.5 text-[10px] font-bold',
                      restaurant.isDemo
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-emerald-50 text-emerald-700',
                    )}
                  >
                    {restaurant.isDemo ? 'DEMO' : 'LIVE'}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2 text-[10px] text-ink-500">
                  <span className="flex items-center gap-1 font-semibold text-ink-800">
                    <Star className="h-3 w-3 fill-brand-400 text-brand-400" />
                    {restaurant.rating.toFixed(1)}
                  </span>
                  <span>{formatNumber(restaurant.reviewCount)} reviews</span>
                  {lead ? (
                    <span
                      className="rounded-full px-1.5 py-0.5 font-semibold"
                      style={{
                        backgroundColor: `${STATUS_META[lead.status].hex}18`,
                        color: STATUS_META[lead.status].hex,
                      }}
                    >
                      {lead.status}
                    </span>
                  ) : (
                    <span className="rounded-full bg-ink-100 px-1.5 py-0.5 font-semibold text-ink-500">
                      Not a lead
                    </span>
                  )}
                </div>
                <div className="mt-2 space-y-1 text-[10px] text-ink-500">
                  <p className="flex items-start gap-1.5">
                    <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-ink-400" />
                    <span>{restaurant.address}</span>
                  </p>
                  {restaurant.phone ? (
                    <p className="flex items-center gap-1.5">
                      <Phone className="h-3 w-3 shrink-0 text-ink-400" />
                      <span>{restaurant.phone}</span>
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(restaurant);
                    onView?.(restaurant, lead);
                  }}
                  className="ri-popup-btn"
                >
                  {lead ? 'Open lead profile' : 'View restaurant'}
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
