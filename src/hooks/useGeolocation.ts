import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoCoords, GeoPermissionStatus } from '../types';
import { haversineDistanceMeters } from '../utils/geo';

interface UseGeolocationOptions {
  enabled: boolean;
  onUpdate?: (coords: GeoCoords) => void;
  minIntervalMs?: number;
  minDistanceMeters?: number;
}

export function useGeolocation({
  enabled,
  onUpdate,
  minIntervalMs = 8000,
  minDistanceMeters = 15,
}: UseGeolocationOptions) {
  const [coords, setCoords] = useState<GeoCoords | null>(null);
  const [status, setStatus] = useState<GeoPermissionStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastEmitRef = useRef<{ ts: number; lat: number; lng: number } | null>(null);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  const stopWatching = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const handlePosition = useCallback(
    (pos: GeolocationPosition) => {
      const next: GeoCoords = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyMeters: Math.round(pos.coords.accuracy || 0),
        timestamp: pos.timestamp || Date.now(),
      };
      setCoords(next);
      setStatus('active');
      setErrorMessage(null);

      const now = Date.now();
      const prev = lastEmitRef.current;
      const movedEnough =
        !prev || haversineDistanceMeters(prev.lat, prev.lng, next.lat, next.lng) >= minDistanceMeters;
      const waitedEnough = !prev || now - prev.ts >= minIntervalMs;

      if ((movedEnough && waitedEnough) || !prev) {
        lastEmitRef.current = { ts: now, lat: next.lat, lng: next.lng };
        onUpdateRef.current?.(next);
      }
    },
    [minDistanceMeters, minIntervalMs]
  );

  const handleGeoError = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      setStatus('denied');
      setErrorMessage('Location permission denied. Allow GPS access in your browser to share live distance.');
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      setStatus('unavailable');
      setErrorMessage('Device GPS position is currently unavailable.');
    } else {
      setStatus('error');
      setErrorMessage('Could not acquire GPS fix. Move near an open window and retry.');
    }
  }, []);

  const requestNow = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      setErrorMessage('Geolocation is not supported by this browser.');
      return;
    }
    setStatus('requesting');
    setErrorMessage(null);
    navigator.geolocation.getCurrentPosition(handlePosition, handleGeoError, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 5000,
    });
  }, [handlePosition, handleGeoError]);

  useEffect(() => {
    if (!enabled) {
      stopWatching();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      setErrorMessage('Geolocation is not supported by this browser.');
      return;
    }

    setStatus((prev) => (prev === 'active' ? prev : 'requesting'));
    watchIdRef.current = navigator.geolocation.watchPosition(handlePosition, handleGeoError, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 5000,
    });

    return () => {
      stopWatching();
    };
  }, [enabled, handlePosition, handleGeoError, stopWatching]);

  return { coords, status, errorMessage, requestNow, stopWatching };
}
