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
import type { GeoCoords, GeoPermissionStatus, MemberProfile } from '../types';
import { formatDistanceCompact, haversineDistanceMeters } from '../utils/geo';
import { Avatar } from './Avatar';

const MapCameraController: React.FC<{ target: { lat: number; lng: number } | null; zoom?: number }> = ({
  target,
  zoom,
}) => {
  const map = useMap();
  React.useEffect(() => {
    if (!map || !target) return;
    map.panTo(target);
    if (zoom) map.setZoom(zoom);
  }, [map, target?.lat, target?.lng, zoom]);
  return null;
};

interface LiveMapViewProps {
  me: MemberProfile;
  members: MemberProfile[];
  myCoords: GeoCoords | null;
  geoStatus: GeoPermissionStatus;
  geoError: string | null;
  onRequestGeo: () => void;
  onToggleShareLocation: () => void;
  onSelectMember: (member: MemberProfile) => void;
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

  const originLat = myCoords?.lat ?? (me.shareLocation ? me.lat : undefined);
  const originLng = myCoords?.lng ?? (me.shareLocation ? me.lng : undefined);

  const visiblePins = useMemo(() => {
    return members
      .filter((m) => {
        if (!m.shareLocation || typeof m.lat !== 'number' || typeof m.lng !== 'number') return false;
        if (onlineOnly && m.uid !== me.uid && !m.isOnline) return false;
        if (radius !== 'all' && typeof originLat === 'number' && typeof originLng === 'number' && m.uid !== me.uid) {
          const km = haversineDistanceMeters(originLat, originLng, m.lat, m.lng) / 1000;
          if (km > Number(radius)) return false;
        }
        return true;
      })
      .map((m) => ({
        member: m,
        distanceMeters:
          typeof originLat === 'number' && typeof originLng === 'number' && m.uid !== me.uid
            ? haversineDistanceMeters(originLat, originLng, m.lat!, m.lng!)
            : null,
      }))
      .sort((a, b) => {
        if (a.member.uid === me.uid) return -1;
        if (b.member.uid === me.uid) return 1;
        if (a.distanceMeters === null) return 1;
        if (b.distanceMeters === null) return -1;
        return a.distanceMeters - b.distanceMeters;
      });
  }, [members, me.uid, originLat, originLng, onlineOnly, radius]);

  const initialCenter =
    typeof originLat === 'number' && typeof originLng === 'number'
      ? { lat: originLat, lng: originLng }
      : APP_CONFIG.defaultMapCamera;

  const handleRecenter = () => {
    if (myCoords) {
      setRecenterTarget({ lat: myCoords.lat, lng: myCoords.lng });
    } else {
      onRequestGeo();
    }
  };

  return (
    <div className="relative flex flex-col lg:flex-row h-[calc(100vh-4rem)] lg:h-screen w-full overflow-hidden bg-[#120E1D]">
      <div className="relative flex-1 h-full min-h-[420px]">
        {/* Top Floating Midnight Glass Controls */}
        <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-wrap items-start justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 glass-card rounded-2xl p-1.5 shadow-lg">
            {(['all', '2', '10', '50'] as RadiusFilter[]).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setRadius(opt)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                  radius === opt
                    ? 'btn-coral text-white'
                    : 'text-purple-100/80 hover:bg-white/10'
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
                  ? 'btn-purple-glass text-white'
                  : 'text-purple-100/80 hover:bg-white/10'
              }`}
            >
              Online
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowListDrawer((v) => !v)}
            className="pointer-events-auto lg:hidden min-h-[40px] flex items-center gap-1.5 px-3.5 rounded-2xl glass-card text-xs font-semibold text-white shadow-lg cursor-pointer whitespace-nowrap"
          >
            <Users className="w-4 h-4 text-[#E86A58]" />
            Nearby ({visiblePins.filter((p) => p.member.uid !== me.uid).length})
          </button>
        </div>

        {/* Clean Location Prompt */}
        {(!myCoords || geoStatus === 'denied' || geoStatus === 'error') && (
          <div className="pointer-events-auto absolute bottom-20 lg:bottom-6 left-3 right-3 sm:left-4 sm:right-auto sm:max-w-xs z-20 rounded-2xl glass-card p-3.5 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl logo-glow text-white flex items-center justify-center shrink-0">
                <Navigation className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white">
                  {geoStatus === 'requesting' ? 'Finding you...' : 'Share your location'}
                </p>
                <p className="text-xs text-purple-100/70 mt-0.5 leading-snug">
                  {geoError || 'See how close people are right now and appear on the Live Map.'}
                </p>
                <button
                  type="button"
                  onClick={onRequestGeo}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl btn-coral text-white text-xs font-semibold px-3.5 py-1.5 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  Enable Location
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Right Floating Map Actions */}
        <div className="absolute bottom-20 lg:bottom-6 right-3 sm:right-4 z-20 flex flex-col gap-2">
          <button
            type="button"
            onClick={() =>
              setMapType((prev) =>
                prev === 'roadmap' ? 'terrain' : prev === 'terrain' ? 'hybrid' : 'roadmap'
              )
            }
            aria-label="Change map view"
            className="min-h-[44px] min-w-[44px] rounded-2xl glass-card shadow-lg flex items-center justify-center text-purple-100 hover:bg-white/10 cursor-pointer"
          >
            <Layers className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onToggleShareLocation}
            aria-label="Toggle map visibility"
            className={`min-h-[44px] min-w-[44px] rounded-2xl shadow-lg flex items-center justify-center cursor-pointer transition-colors ${
              me.shareLocation ? 'btn-coral text-white' : 'glass-card text-purple-100/70'
            }`}
          >
            {me.shareLocation ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={handleRecenter}
            aria-label="Center on me"
            className="min-h-[44px] min-w-[44px] rounded-2xl glass-card shadow-lg flex items-center justify-center text-[#E86A58] hover:bg-white/10 cursor-pointer"
          >
            <Crosshair className="w-5 h-5" />
          </button>
        </div>

        {/* Google Maps Platform Canvas */}
        {!apiKey ? (
          <div className="w-full h-full flex items-center justify-center p-6 bg-[#161024]">
            <div className="max-w-sm text-center rounded-3xl glass-card p-6">
              <MapPin className="w-8 h-8 mx-auto text-[#E86A58] mb-3" />
              <h3 className="font-display text-lg font-bold text-white">Live Map loading soon</h3>
              <p className="mt-1.5 text-sm text-purple-100/70">
                Browse active members in the Nearby list while the map finishes connecting.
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
                      className="group flex flex-col items-center cursor-pointer focus:outline-none transition-transform hover:scale-105"
                    >
                      <div
                        className={`rounded-full p-[3px] shadow-xl ${
                          isMe
                            ? 'bg-gradient-to-tr from-[#E86A58] to-[#9D4EDD]'
                            : member.isOnline
                              ? 'bg-gradient-to-tr from-emerald-400 to-[#9D4EDD]'
                              : 'bg-slate-500'
                        }`}
                      >
                        <Avatar
                          src={member.avatarUrl}
                          name={member.displayName}
                          size="md"
                          className="border-2 border-[#120E1D]"
                        />
                      </div>
                      <div className="mt-1 px-2.5 py-0.5 rounded-xl bg-[#181227]/95 border border-[#9D4EDD]/40 shadow-lg whitespace-nowrap">
                        <span className="text-[11px] font-semibold text-white">
                          {isMe ? 'You' : `@${member.username}`}
                        </span>
                        {!isMe && distanceMeters !== null && (
                          <span className="ml-1 text-[10px] font-mono-data text-[#FF9B85]">
                            {formatDistanceCompact(distanceMeters)}
                          </span>
                        )}
                      </div>
                    </button>
                  </AdvancedMarker>
                );
              })}
            </GoogleMap>
          </APIProvider>
        )}
      </div>

      {/* Desktop Nearby Rail / Mobile Drawer */}
      <aside
        className={`${
          showListDrawer ? 'flex' : 'hidden'
        } lg:flex flex-col w-full lg:w-80 xl:w-[340px] max-h-[52vh] lg:max-h-full lg:h-full bg-[#181227]/95 backdrop-blur-xl border-t lg:border-t-0 lg:border-l border-white/10 shrink-0 z-30`}
      >
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-white">On the Map</h2>
            <p className="text-xs text-purple-200/60">
              {visiblePins.length} active right now
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowListDrawer(false)}
            className="lg:hidden text-xs font-semibold text-[#E86A58] px-2 py-1 cursor-pointer"
          >
            Done
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {visiblePins.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm font-semibold text-white">No one on the map yet</p>
              <p className="mt-1 text-xs text-purple-200/60">
                Enable location or expand your radius filter.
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
                  className="w-full px-4 py-3 flex items-center gap-3 hover:bg-white/5 text-left cursor-pointer min-h-[64px]"
                >
                  <Avatar
                    src={member.avatarUrl}
                    name={member.displayName}
                    size="sm"
                    online={member.isOnline}
                    showOnlineDot
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-white truncate">
                        {member.displayName}, {member.age}
                      </p>
                      <span className="text-xs font-mono-data text-[#FF9B85] shrink-0">
                        {isMe ? 'You' : formatDistanceCompact(distanceMeters)}
                      </span>
                    </div>
                    <p className="text-xs text-purple-200/60 truncate">
                      @{member.username} · {member.isOnline ? 'Online' : 'Offline'}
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
