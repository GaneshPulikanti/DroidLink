import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Bell, Crosshair, ExternalLink, Laptop, MapPin, RefreshCw, Smartphone } from 'lucide-react';

function haversineMeters(a, b) {
  if (!a || !b) return null;
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function formatDistance(meters) {
  if (meters == null || Number.isNaN(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

function formatAgo(ts) {
  if (!ts) return 'never';
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (sec < 10) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return new Date(ts).toLocaleString();
}

function makePinIcon(kind, label) {
  const isPhone = kind === 'phone';
  return L.divIcon({
    className: 'dl-map-icon-wrap',
    html: `<div class="dl-map-pin ${isPhone ? 'phone' : 'mac'}">
      <span class="dl-map-pin-dot"></span>
      <span class="dl-map-pin-label">${label}</span>
    </div>`,
    iconSize: [110, 34],
    iconAnchor: [55, 17],
  });
}

export default function DeviceMapCard({
  connected,
  phoneName,
  macName,
  phoneLocation,
  macLocation,
  phoneLocError,
  locLoadingPhone,
  locLoadingMac,
  phoneRinging,
  onLocatePhone,
  onLocateMac,
  onPinMacCoords,
  onRingPhone,
  onOpenMaps,
}) {
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef({
    phoneMarker: null,
    phoneCircle: null,
    macMarker: null,
    macCircle: null,
    line: null,
  });
  const [pinMode, setPinMode] = useState(false);
  const pinModeRef = useRef(false);
  useEffect(() => {
    pinModeRef.current = pinMode;
  }, [pinMode]);

  const onPinMacCoordsRef = useRef(onPinMacCoords);
  useEffect(() => {
    onPinMacCoordsRef.current = onPinMacCoords;
  }, [onPinMacCoords]);

  const [tilesFailed, setTilesFailed] = useState(false);

  const distance = useMemo(
    () => haversineMeters(phoneLocation, macLocation),
    [phoneLocation, macLocation]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const initialCenter = phoneLocation
      ? [phoneLocation.lat, phoneLocation.lng]
      : macLocation
        ? [macLocation.lat, macLocation.lng]
        : [20.5937, 78.9629]; // India center fallback before first fix
    const initialZoom = phoneLocation || macLocation ? 15 : 5;

    const map = L.map(mapElRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
    });

    const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    });
    tiles.on('tileerror', () => setTilesFailed(true));
    tiles.on('tileload', () => setTilesFailed(false));
    tiles.addTo(map);

    map.on('click', (e) => {
      if (!pinModeRef.current) return;
      setPinMode(false);
      onPinMacCoordsRef.current?.({
        lat: e.latlng.lat,
        lng: e.latlng.lng,
        accuracy: 15,
        provider: 'manual-pin',
        timestamp: Date.now(),
      });
    });

    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 120);

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = {
        phoneMarker: null,
        phoneCircle: null,
        macMarker: null,
        macCircle: null,
        line: null,
      };
    };
  }, []);

  // Update markers, accuracy rings, and connecting line whenever locations change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const ls = layersRef.current;

    if (phoneLocation?.lat != null && phoneLocation?.lng != null) {
      const ll = [phoneLocation.lat, phoneLocation.lng];
      if (!ls.phoneMarker) {
        ls.phoneMarker = L.marker(ll, { icon: makePinIcon('phone', 'Phone') }).addTo(map);
      } else {
        ls.phoneMarker.setLatLng(ll);
      }
      const acc = Math.max(5, Math.min(2000, Number(phoneLocation.accuracy) || 20));
      if (!ls.phoneCircle) {
        ls.phoneCircle = L.circle(ll, {
          radius: acc,
          color: '#dc6826',
          fillColor: '#f39957',
          fillOpacity: 0.16,
          weight: 1.5,
        }).addTo(map);
      } else {
        ls.phoneCircle.setLatLng(ll).setRadius(acc);
      }
    }

    if (macLocation?.lat != null && macLocation?.lng != null) {
      const ll = [macLocation.lat, macLocation.lng];
      if (!ls.macMarker) {
        ls.macMarker = L.marker(ll, { icon: makePinIcon('mac', 'Mac') }).addTo(map);
      } else {
        ls.macMarker.setLatLng(ll);
      }
      const acc = Math.max(5, Math.min(5000, Number(macLocation.accuracy) || 30));
      if (!ls.macCircle) {
        ls.macCircle = L.circle(ll, {
          radius: acc,
          color: '#564b68',
          fillColor: '#9b87c4',
          fillOpacity: 0.15,
          weight: 1.5,
        }).addTo(map);
      } else {
        ls.macCircle.setLatLng(ll).setRadius(acc);
      }
    }

    if (phoneLocation && macLocation) {
      const pts = [
        [phoneLocation.lat, phoneLocation.lng],
        [macLocation.lat, macLocation.lng],
      ];
      if (!ls.line) {
        ls.line = L.polyline(pts, {
          color: '#7e68b4',
          weight: 2.5,
          dashArray: '6 8',
          opacity: 0.85,
        }).addTo(map);
      } else {
        ls.line.setLatLngs(pts);
      }
      map.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 17 });
    } else if (phoneLocation) {
      map.setView([phoneLocation.lat, phoneLocation.lng], Math.max(map.getZoom(), 15));
    } else if (macLocation) {
      map.setView([macLocation.lat, macLocation.lng], Math.max(map.getZoom(), 15));
    }
  }, [phoneLocation, macLocation]);

  const handleFitBoth = () => {
    const map = mapRef.current;
    if (!map) return;
    if (phoneLocation && macLocation) {
      map.fitBounds(
        L.latLngBounds([
          [phoneLocation.lat, phoneLocation.lng],
          [macLocation.lat, macLocation.lng],
        ]),
        { padding: [48, 48], maxZoom: 17 }
      );
    } else if (phoneLocation) {
      map.setView([phoneLocation.lat, phoneLocation.lng], 16);
    } else if (macLocation) {
      map.setView([macLocation.lat, macLocation.lng], 16);
    }
  };

  return (
    <div className="stack-sm">
      <div className="card">
        <div className="device-row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ fontSize: 15 }}>Live Device Map</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {distance != null
                ? `Distance between Mac & Phone: ${formatDistance(distance)}`
                : 'Locate both devices to see live pins, accuracy & distance'}
              {tilesFailed ? ' · Offline mode (map tiles need internet; coordinates still work!)' : ''}
            </div>
          </div>
          <div className="row-sm" style={{ flexWrap: 'wrap' }}>
            <button
              className="btn btn-sm btn-primary"
              onClick={onLocatePhone}
              disabled={!connected || locLoadingPhone}
            >
              <RefreshCw size={13} /> {locLoadingPhone ? 'Locating...' : 'Locate Phone'}
            </button>
            <button
              className="btn btn-sm"
              onClick={onLocateMac}
              disabled={locLoadingMac}
            >
              <Crosshair size={13} /> {locLoadingMac ? 'Locating...' : 'Locate Mac'}
            </button>
            <button
              className={`btn btn-sm ${pinMode ? 'btn-primary' : ''}`}
              onClick={() => setPinMode((p) => !p)}
              title="Click anywhere on the map to save your Mac's exact spot"
            >
              <MapPin size={13} /> {pinMode ? 'Click Map to Pin Mac...' : 'Pin Mac'}
            </button>
            <button
              className="btn btn-sm"
              onClick={handleFitBoth}
              disabled={!phoneLocation && !macLocation}
            >
              Fit Both
            </button>
            <button
              className={`btn btn-sm ${phoneRinging ? 'btn-danger' : ''}`}
              onClick={onRingPhone}
              disabled={!connected}
            >
              <Bell size={13} /> {phoneRinging ? 'Stop Ring' : 'Ring Phone'}
            </button>
          </div>
        </div>
      </div>

      <div className="card" style={{ padding: 10 }}>
        {phoneLocError && (
          <div className="note-box" style={{ marginBottom: 10 }}>
            <strong>Phone location unavailable:</strong> {phoneLocError}
          </div>
        )}
        <div
          ref={mapElRef}
          className={`dl-map-canvas ${pinMode ? 'pin-cursor' : ''}`}
        />
      </div>

      <div className="dash-grid">
        <div className="card stack-sm">
          <div className="device-row">
            <div className="row-sm">
              <Smartphone size={15} color="#dc6826" />
              <h3 style={{ fontSize: 14 }}>{phoneName || 'Android Phone'}</h3>
            </div>
            {phoneLocation && (
              <button
                className="btn btn-sm"
                onClick={() => onOpenMaps(phoneLocation.lat, phoneLocation.lng)}
              >
                <ExternalLink size={12} /> Open in Maps
              </button>
            )}
          </div>
          {phoneLocation ? (
            <>
              <div className="kv-row">
                <span>Coordinates</span>
                <span className="mono">{phoneLocation.lat.toFixed(6)}, {phoneLocation.lng.toFixed(6)}</span>
              </div>
              <div className="kv-row">
                <span>Accuracy / Source</span>
                <span className="mono">±{Math.round(phoneLocation.accuracy || 0)}m · {phoneLocation.provider || 'gps'}</span>
              </div>
              <div className="kv-row">
                <span>Last Updated</span>
                <span>{formatAgo(phoneLocation.timestamp)}{phoneLocation.stale ? ' (saved)' : ''}</span>
              </div>
            </>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              {phoneLocError || 'Grant Location permission in DroidLink on your phone, then click Locate Phone.'}
            </div>
          )}
        </div>

        <div className="card stack-sm">
          <div className="device-row">
            <div className="row-sm">
              <Laptop size={15} color="#564b68" />
              <h3 style={{ fontSize: 14 }}>{macName || 'Mac'}</h3>
            </div>
            <div className="row-sm">
              {phoneLocation && (
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    onPinMacCoords?.({
                      lat: phoneLocation.lat,
                      lng: phoneLocation.lng,
                      accuracy: phoneLocation.accuracy || 15,
                      provider: 'same-as-phone',
                      timestamp: Date.now(),
                    })
                  }
                  title="Use phone GPS as Mac's exact home pin (100% offline!)"
                >
                  Same as Phone
                </button>
              )}
              {macLocation && (
                <button
                  className="btn btn-sm"
                  onClick={() => onOpenMaps(macLocation.lat, macLocation.lng)}
                >
                  <ExternalLink size={12} /> Open in Maps
                </button>
              )}
            </div>
          </div>
          {macLocation ? (
            <>
              <div className="kv-row">
                <span>Coordinates</span>
                <span className="mono">{macLocation.lat.toFixed(6)}, {macLocation.lng.toFixed(6)}</span>
              </div>
              <div className="kv-row">
                <span>Accuracy / Source</span>
                <span className="mono">
                  ±{Math.round(macLocation.accuracy || 0)}m · {macLocation.provider || 'mac'}
                </span>
              </div>
              <div className="kv-row">
                <span>Last Updated</span>
                <span>{formatAgo(macLocation.timestamp)}</span>
              </div>
            </>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Click <strong>Locate Mac</strong>, <strong>Pin Mac</strong> on the map, or <strong>Same as Phone</strong> while on the same Wi-Fi.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
