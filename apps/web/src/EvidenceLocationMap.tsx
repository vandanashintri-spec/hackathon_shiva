import { useState } from 'react';
import { Circle, CircleMarker, MapContainer, TileLayer, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

export type EvidenceCoordinates = {
  latitude: number;
  longitude: number;
  accuracy: number;
};

export function EvidenceLocationMap({ coords }: { coords: EvidenceCoordinates }) {
  const [streetMap, setStreetMap] = useState(false);
  const center: [number, number] = [coords.latitude, coords.longitude];
  return (
    <section aria-label="Captured GPS location" style={{ marginTop: 12 }}>
      <div className="data-connection info" role="status">
        Device GPS: {coords.latitude.toFixed(6)}, {coords.longitude.toFixed(6)}
        {' · '}Accuracy ±{Math.round(coords.accuracy)} m
      </div>
      <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid #c8d5e0' }}>
        <MapContainer key={center.join(',')} center={center} zoom={15}
          style={{ height: 300, width: '100%', background: '#e8f0f6' }}>
          {streetMap && <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />}
          <Circle center={center} radius={Math.max(coords.accuracy, 1)}
            pathOptions={{ color: '#315a80', fillOpacity: 0.14 }} />
          <CircleMarker center={center} radius={8}
            pathOptions={{ color: '#142b4a', fillColor: '#2477ba', fillOpacity: 1 }}>
            <Popup>Device location<br />Accuracy ±{Math.round(coords.accuracy)} m</Popup>
          </CircleMarker>
        </MapContainer>
      </div>
      {!streetMap && <p>
        Street map is off. Loading it shares the approximate map area with OpenStreetMap.{' '}
        <button type="button" className="btn secondary" onClick={() => setStreetMap(true)}>
          Show street map
        </button>
      </p>}
    </section>
  );
}
