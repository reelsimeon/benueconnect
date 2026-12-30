import React, { useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  MapPin,
  Navigation,
  Users,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import type { GeoCoords, GeoPermissionStatus, PublicProfile } from '../types';
import { formatDistance, haversineDistanceMeters } from '../utils/geo';
import { Avatar } from './Avatar';

interface MapCameraControllerProps {
  target: { lat: number; lng: number } | null;
  zoom?: number;
}

const MapCameraController: React.FC<MapCameraControllerProps> = ({ target, zoom }) => {
  const map = useMap();
  React.useEffect(() => {
    if (!map || !target) return;
    map.panTo(target);
    if (zoom) map.setZoom(zoom);
  }, [map, target?.lat, target?.lng, zoom]);
  return null;
};

interface LiveMapViewProps {
  me: PublicProfile;
  members: PublicProfile[];
  myCoords: GeoCoords | null;
  geoStatus: GeoPermissionStatus;
  geoError: string | null;
  onRequestGeo: () => void;
  onToggleShareLocation: () => void;
  onSelectMember: (member: PublicProfile) => void;
}

type RadiusFilter = 'all' | '2' | '10' | '50';
type MapStyleMode = 'roadmap' | 'terrain' | 'hybrid';

export const LiveMapView: React.FC<LiveMapViewProps> = ({
  me,
  members,
  myCoords,
  geoStatus,
  geoError,
  onRequestGeo,
  onToggleShareLocation,
  onSelectMember,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [radius, setRadius] = useState<RadiusFilter>('all');
  const [mapType, setMapType] = useState<MapStyleMode>('roadmap');
  const [recenterTarget, setRecenterTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [showListDrawer, setShowListDrawer] = useState(false);

  const visiblePins = useMemo(() => {
    return members
      .filter((m) => {
        if (!m.shareLocation || typeof m.lat !== 'number' || typeof m.lng !== 'number') {
          return false;
        }
        if (onlineOnly && m.uid !== me.uid && !m.isOnline) {
          return false;
        }
        if (radius !== 'all' && myCoords && m.uid !== me.uid) {
          const km = haversineDistanceMeters(myCoords.lat, myCoords.lng, m.lat, m.lng) / 1000;
          if (km > Number(radius)) return false;
        }
        return true;
      })
      .map((m) => ({
        member: m,
        distanceMeters:
          myCoords && m.uid !== me.uid
            ? haversineDistanceMeters(myCoords.lat, myCoords.lng, m.lat!, m.lng!)
            : null,
      }))
      .sort((a, b) => {
        if (a.member.uid === me.uid) return -1;
        if (b.member.uid === me.uid) return 1;
        if (a.distanceMeters === null) return 1;
        if (b.distanceMeters === null) return -1;
        return a.distanceMeters - b.distanceMeters;
      });
  }, [members, me.uid, myCoords, onlineOnly, radius]);

  const initialCenter = myCoords
    ? { lat: myCoords.lat, lng: myCoords.lng }
    : typeof me.lat === 'number' && typeof me.lng === 'number' && me.shareLocation
      ? { lat: me.lat, lng: me.lng }
      : APP_CONFIG.defaultMapCamera;

  const handleRecenter = () => {
    if (myCoords) {
      setRecenterTarget({ lat: myCoords.lat, lng: myCoords.lng });
    } else {
      onRequestGeo();
    }
  };

  const cycleMapType = () => {
    setMapType((prev) =>
      prev === 'roadmap' ? 'terrain' : prev === 'terrain' ? 'hybrid' : 'roadmap'
    );
  };

  const activeOtherCount = visiblePins.filter((p) => p.member.uid !== me.uid).length;

  return (
    <div className="relative flex flex-col lg:flex-row h-[calc(100vh-4rem)] lg:h-screen w-full overflow-hidden bg-slate-100 dark:bg-slate-950">
      {/* Main Interactive Map Canvas */}
      <div className="relative flex-1 h-full min-h-[400px]">
        {/* Top Floating Controls Bar */}
        <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-wrap items-start justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-white/92 dark:bg-slate-900/92 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl p-1.5 shadow-sm">
            {(['all', '2', '10', '50'] as RadiusFilter[]).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setRadius(opt)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                  radius === opt
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {opt === 'all' ? 'All' : `${opt} km`}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setOnlineOnly((v) => !v)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                onlineOnly
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Online only
            </button>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowListDrawer((v) => !v)}
              className="lg:hidden min-h-[40px] flex items-center gap-1.5 px-3.5 rounded-2xl bg-white/92 dark:bg-slate-900/92 backdrop-blur-md border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-sm cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              Nearby ({activeOtherCount})
            </button>
          </div>
        </div>

        {/* GPS Permission Banner when live coordinates are not active yet */}
        {(!myCoords || geoStatus === 'denied' || geoStatus === 'error') && (
          <div className="pointer-events-auto absolute bottom-20 lg:bottom-6 left-3 right-3 sm:left-4 sm:right-auto sm:max-w-sm z-20 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 p-3.5 shadow-md">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Navigation className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {geoStatus === 'requesting'
                    ? 'Acquiring live GPS...'
                    : 'Enable live GPS distance'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                  {geoError ||
                    'Share real device coordinates for accurate Haversine proximity — no static location fallback.'}
                </p>
                <button
                  type="button"
                  onClick={onRequestGeo}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold px-3 py-1.5 transition-colors cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  Turn on GPS
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Right Floating Map Controls */}
        <div className="absolute bottom-20 lg:bottom-6 right-3 sm:right-4 z-20 flex flex-col gap-2">
          <button
            type="button"
            onClick={cycleMapType}
            title={`Map style: ${mapType}`}
            aria-label="Toggle map style"
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-center text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Layers className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onToggleShareLocation}
            title={me.shareLocation ? 'Hide my pin' : 'Show my pin'}
            aria-label="Toggle location visibility"
            className={`min-h-[44px] min-w-[44px] rounded-2xl backdrop-blur-md border shadow-sm flex items-center justify-center cursor-pointer transition-colors ${
              me.shareLocation
                ? 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                : 'bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {me.shareLocation ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={handleRecenter}
            title="Recenter on my GPS location"
            aria-label="Recenter map"
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-center text-emerald-700 dark:text-emerald-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Crosshair className="w-5 h-5" />
          </button>
        </div>

        {/* Google Maps Platform Canvas */}
        {!apiKey ? (
          <div className="w-full h-full flex items-center justify-center p-6 bg-slate-100 dark:bg-slate-950">
            <div className="max-w-sm text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
              <MapPin className="w-8 h-8 mx-auto text-emerald-700 dark:text-emerald-400 mb-3" />
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Map key needed
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Add <code className="font-mono-data text-xs">VITE_GOOGLE_MAPS_API_KEY</code> to render the interactive Google Map. All nearby member pins are still available in the Nearby drawer.
              </p>
            </div>
          </div>
        ) : (
          <APIProvider apiKey={apiKey} libraries={['marker']}>
            <GoogleMap
              defaultCenter={initialCenter}
              defaultZoom={APP_CONFIG.defaultMapZoom}
              mapId="DEMO_MAP_ID"
              mapTypeId={mapType}
              gestureHandling="greedy"
              disableDefaultUI
              internalUsageAttributionIds={[APP_CONFIG.attributionId]}
              className="w-full h-full"
            >
              <MapCameraController
                target={recenterTarget}
                zoom={recenterTarget ? 14 : undefined}
              />

              {/* Member Snap Map Pins: Circular Avatar + @username label */}
              {visiblePins.map(({ member, distanceMeters }) => {
                const isMe = member.uid === me.uid;
                const lat = isMe && myCoords ? myCoords.lat : member.lat!;
                const lng = isMe && myCoords ? myCoords.lng : member.lng!;

                return (
                  <AdvancedMarker
                    key={member.uid}
                    position={{ lat, lng }}
                    zIndex={isMe ? 100 : member.isOnline ? 50 : 10}
                    onClick={() => onSelectMember(member)}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectMember(member);
                      }}
                      className="group flex flex-col items-center cursor-pointer focus:outline-none focus-visible:scale-105 transition-transform"
                    >
                      <div
                        className={`rounded-full p-[3px] shadow-md transition-transform group-hover:scale-105 ${
                          isMe
                            ? 'bg-emerald-600'
                            : member.isOnline
                              ? 'bg-emerald-500'
                              : 'bg-slate-400'
                        }`}
                      >
                        <Avatar
                          src={member.avatarUrl}
                          name={member.displayName}
                          size="md"
                          className="border-2 border-white dark:border-slate-900"
                        />
                      </div>
                      <div className="mt-1 px-2 py-0.5 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-700 shadow-sm text-center whitespace-nowrap">
                        <span className="text-[11px] font-semibold text-slate-900 dark:text-white">
                          {isMe ? 'You' : `@${member.username}`}
                        </span>
                        {!isMe && distanceMeters !== null && (
                          <span className="ml-1 text-[10px] font-mono-data text-emerald-700 dark:text-emerald-400">
                            {formatDistance(distanceMeters)}
                          </span>
                        )}
                      </div>
                    </button>
                  </AdvancedMarker>
                );
              })}

              {/* Self Live Pin if GPS active even when own saved coords aren't written yet */}
              {myCoords &&
                me.shareLocation &&
                !visiblePins.some((p) => p.member.uid === me.uid) && (
                  <AdvancedMarker
                    position={{ lat: myCoords.lat, lng: myCoords.lng }}
                    zIndex={100}
                    onClick={() => onSelectMember(me)}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectMember(me);
                      }}
                      className="flex flex-col items-center cursor-pointer"
                    >
                      <div className="rounded-full p-[3px] bg-emerald-600 shadow-md">
                        <Avatar
                          src={me.avatarUrl}
                          name={me.displayName}
                          size="md"
                          className="border-2 border-white"
                        />
                      </div>
                      <span className="mt-1 px-2 py-0.5 rounded-lg bg-white/95 border border-slate-200 shadow-sm text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                        You
                      </span>
                    </button>
                  </AdvancedMarker>
                )}
            </GoogleMap>
          </APIProvider>
        )}
      </div>

      {/* Desktop Right Nearby Rail & Mobile Bottom Drawer */}
      <aside
        className={`${
          showListDrawer ? 'flex' : 'hidden'
        } lg:flex flex-col w-full lg:w-80 xl:w-[340px] max-h-[55vh] lg:max-h-full lg:h-full bg-white dark:bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 shrink-0 z-30`}
      >
        <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Live Map Pins
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {visiblePins.length} visible ·{' '}
              <span className="font-mono-data">
                {myCoords ? `±${myCoords.accuracyMeters}m GPS` : 'GPS pending'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowListDrawer(false)}
            className="lg:hidden text-xs font-semibold text-emerald-700 dark:text-emerald-400 px-2 py-1"
          >
            Done
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {visiblePins.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No pins match this filter
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Expand your radius filter or turn off Online only to see all members sharing live GPS.
              </p>
            </div>
          ) : (
            visiblePins.map(({ member, distanceMeters }) => {
              const isMe = member.uid === me.uid;
              return (
                <button
                  key={member.uid}
                  type="button"
                  onClick={() => {
                    if (typeof member.lat === 'number' && typeof member.lng === 'number') {
                      setRecenterTarget({ lat: member.lat, lng: member.lng });
                    }
                    onSelectMember(member);
                  }}
                  className="w-full px-4 py-3 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors text-left cursor-pointer min-h-[64px]"
                >
                  <Avatar
                    src={member.avatarUrl}
                    name={member.displayName}
                    size="md"
                    ring={member.isOnline ? 'emerald' : 'slate'}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {member.displayName}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {member.age}
                        </span>
                      </p>
                      <span className="text-xs font-mono-data font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                        {isMe ? 'You' : formatDistance(distanceMeters)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      @{member.username} · {member.isOnline ? 'Online' : 'Offline'}
                      {member.city ? ` · ${member.city}` : ''}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
