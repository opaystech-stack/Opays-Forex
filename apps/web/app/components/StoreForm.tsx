'use client';

import { useState } from 'react';
import { api } from '../../lib/api';

interface StoreFormProps {
  /** Boutique existante à éditer (mode édition) ou null (mode création). */
  store?: {
    id: string;
    name: string;
    location?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  } | null;
  /** Rappel après succès (création ou édition). */
  onSaved?: () => void;
}

export default function StoreForm({ store, onSaved }: StoreFormProps) {
  const isEdit = Boolean(store?.id);
  const [name, setName] = useState(store?.name ?? '');
  const [location, setLocation] = useState(store?.location ?? '');
  const [latitude, setLatitude] = useState<string>(
    store?.latitude != null ? String(store.latitude) : '',
  );
  const [longitude, setLongitude] = useState<string>(
    store?.longitude != null ? String(store.longitude) : '',
  );
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /** Détecte la position GPS via le navigateur (WGS84 décimal). */
  function detectLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('La géolocalisation n’est pas supportée par ce navigateur.');
      return;
    }
    setDetecting(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setDetecting(false);
      },
      (err) => {
        setDetecting(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? 'Permission de géolocalisation refusée. Saisissez la position manuellement.'
            : 'Position indisponible. Saisissez-la manuellement.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Le nom de la boutique est requis.');
      return;
    }
    const latNum = latitude === '' ? undefined : Number(latitude);
    const lngNum = longitude === '' ? undefined : Number(longitude);
    if ((latNum != null || lngNum != null) && (latNum == null || lngNum == null)) {
      setError('Renseignez à la fois la latitude et la longitude (ou détectez la position).');
      return;
    }
    if (latNum != null && (latNum < -90 || latNum > 90)) {
      setError('Latitude hors plage (-90 … 90).');
      return;
    }
    if (lngNum != null && (lngNum < -180 || lngNum > 180)) {
      setError('Longitude hors plage (-180 … 180).');
      return;
    }

    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        location: location.trim() || undefined,
        latitude: latNum,
        longitude: lngNum,
      };
      if (isEdit && store) {
        await api.updateStore(store.id, body);
      } else {
        await api.createStore(body);
      }
      onSaved?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm text-gray-500 mb-1">Nom de la boutique</label>
        <input
          className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex : Épicerie Centrale"
          required
        />
      </div>

      <div>
        <label className="block text-sm text-gray-500 mb-1">Adresse / libellé</label>
        <input
          className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Ex : Avenue du Commerce, Lubumbashi"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-sm text-gray-500">Position GPS</label>
          <button
            type="button"
            onClick={detectLocation}
            disabled={detecting}
            className="text-xs font-semibold text-opb-accent disabled:opacity-50 hover:underline"
          >
            {detecting ? 'Détection…' : '📍 Détecter ma position'}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <input
            className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent"
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
            placeholder="Latitude (ex: -4.4419)"
            inputMode="decimal"
          />
          <input
            className="w-full px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent"
            value={longitude}
            onChange={(e) => setLongitude(e.target.value)}
            placeholder="Longitude (ex: 15.2663)"
            inputMode="decimal"
          />
        </div>
        <p className="text-xs text-gray-400 mt-1">
          Utilisée pour le matching B2B2C : vos clients et autres marchands pourront
          trouver vos produits en stock à proximité.
        </p>
      </div>

      {error && <p className="text-red-500 text-sm bg-red-50 rounded-xl px-3 py-2">{error}</p>}

      <button
        type="submit"
        disabled={saving}
        className="w-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white font-semibold rounded-xl py-3 shadow-sm hover:shadow-lg active:scale-95 transition-transform duration-150 disabled:opacity-50"
      >
        {saving ? 'Enregistrement…' : isEdit ? 'Mettre à jour la boutique' : 'Créer la boutique'}
      </button>
    </form>
  );
}
