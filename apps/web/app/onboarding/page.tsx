'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, getToken, setStoredUser, setToken } from '../../lib/api';

type Step = 0 | 1 | 2 | 3;

const SECTORS = [
  { value: 'BOUTIQUE', label: 'Boutique', icon: '🏪' },
  { value: 'RESTAURANT', label: 'Restaurant', icon: '🍽️' },
  { value: 'PHARMACIE', label: 'Pharmacie', icon: '💊' },
  { value: 'QUINCAILLERIE', label: 'Quincaillerie', icon: '🔧' },
  { value: 'GROSSISTE', label: 'Grossiste', icon: '📦' },
  { value: 'DETAILLANT', label: 'Détaillant', icon: '🛍️' },
  { value: 'DEPOT', label: 'Dépôt', icon: '🏭' },
  { value: 'ALIMENTATION', label: 'Alimentation', icon: '🥖' },
];

const ROLES = [
  { value: 'PROPRIETAIRE', label: 'Propriétaire', desc: 'Accès complet à toutes les fonctionnalités' },
  { value: 'GESTIONNAIRE', label: 'Gérant', desc: 'Gère le magasin au quotidien' },
  { value: 'CAISSIER', label: 'Caissier', desc: 'Encaisse les ventes et gère les clients' },
  { value: 'MAGASINIER', label: 'Magasinier', desc: 'Gère le stock et les mouvements' },
  { value: 'LOGISTICIEN', label: 'Logisticien', desc: 'Ravitaillement, import et transit' },
  { value: 'COMPTABLE', label: 'Comptable', desc: 'Dépenses et rapports financiers' },
];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(0);
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [sector, setSector] = useState('');
  const [role, setRole] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const next = () => setStep((s) => Math.min(s + 1, 3) as Step);
  const prev = () => setStep((s) => Math.max(s - 1, 0) as Step);

  const finish = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.saveOnboarding({ sector, role });
      setToken(res.accessToken);
      setStoredUser(res.user);
      // Stocke le rôle en local pour l'accueil mobile persistant entre reloads.
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('opb_onboarded_role', res.user.role);
        window.localStorage.setItem('opb_onboarded_sector', sector);
      }
      router.push('/dashboard');
    } catch (e) {
      setError((e as Error).message || 'Erreur lors de la finalisation. Réessayez.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-opb-bg p-4">
      <div className="w-full max-w-lg">
        {/* Progress */}
        <div className="flex items-center justify-between mb-8">
          {[0, 1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-1.5 flex-1 rounded-full mx-1 transition-colors ${
                s <= step ? 'bg-opb-accent' : 'bg-gray-200'
              }`}
            />
          ))}
        </div>

        <div className="bg-white rounded-2xl shadow-lg p-8">
          {/* Step 0 : Téléphone */}
          {step === 0 && (
            <div>
              <h2 className="text-2xl font-bold text-opb-primary mb-2">Bienvenue sur OpaysBiz</h2>
              <p className="text-gray-500 mb-6">Étape 1/4 — Votre numéro de téléphone</p>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+243 8XX XXX XXX"
                className="w-full px-4 py-3 rounded-xl border border-gray-300 text-lg focus:outline-none focus:ring-2 focus:ring-opb-accent mb-4"
              />
              <button
                onClick={next}
                disabled={!phone.trim()}
                className="w-full py-3 rounded-xl bg-opb-accent text-white font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity"
              >
                Recevoir le code
              </button>
            </div>
          )}

          {/* Step 1 : OTP */}
          {step === 1 && (
            <div>
              <h2 className="text-2xl font-bold text-opb-primary mb-2">Vérification SMS</h2>
              <p className="text-gray-500 mb-6">Étape 2/4 — Entrez le code reçu par SMS</p>
              <input
                type="text"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="••••••"
                maxLength={6}
                className="w-full px-4 py-3 rounded-xl border border-gray-300 text-2xl text-center tracking-widest focus:outline-none focus:ring-2 focus:ring-opb-accent mb-4"
              />
              <button
                onClick={next}
                disabled={otp.length < 4}
                className="w-full py-3 rounded-xl bg-opb-accent text-white font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity"
              >
                Vérifier
              </button>
              <button onClick={prev} className="w-full py-2 mt-2 text-gray-500 text-sm">
                Retour
              </button>
            </div>
          )}

          {/* Step 2 : Secteur */}
          {step === 2 && (
            <div>
              <h2 className="text-2xl font-bold text-opb-primary mb-2">Votre secteur</h2>
              <p className="text-gray-500 mb-6">Étape 3/4 — Choisissez votre métier</p>
              <div className="grid grid-cols-2 gap-3 mb-6">
                {SECTORS.map((s) => (
                  <button
                    key={s.value}
                    onClick={() => setSector(s.value)}
                    className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all text-left ${
                      sector === s.value
                        ? 'border-opb-accent bg-opb-accent/5'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <span className="text-2xl">{s.icon}</span>
                    <span className="font-medium text-opb-primary">{s.label}</span>
                  </button>
                ))}
              </div>
              <button
                onClick={next}
                disabled={!sector}
                className="w-full py-3 rounded-xl bg-opb-accent text-white font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity"
              >
                Continuer
              </button>
              <button onClick={prev} className="w-full py-2 mt-2 text-gray-500 text-sm">
                Retour
              </button>
            </div>
          )}

          {/* Step 3 : Rôle */}
          {step === 3 && (
            <div>
              <h2 className="text-2xl font-bold text-opb-primary mb-2">Votre rôle</h2>
              <p className="text-gray-500 mb-6">Étape 4/4 — Que faites-vous dans le magasin ?</p>
              <div className="space-y-2 mb-6">
                {ROLES.map((r) => (
                  <button
                    key={r.value}
                    onClick={() => setRole(r.value)}
                    className={`w-full flex items-center justify-between p-4 rounded-xl border-2 transition-all text-left ${
                      role === r.value
                        ? 'border-opb-accent bg-opb-accent/5'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-opb-primary">{r.label}</p>
                      <p className="text-sm text-gray-500">{r.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
              {error && <p className="text-red-500 text-sm mb-2">{error}</p>}
              <button
                onClick={finish}
                disabled={!role || loading}
                className="w-full py-3 rounded-xl bg-opb-accent text-white font-semibold disabled:opacity-50 hover:opacity-90 transition-opacity"
              >
                {loading ? 'Finalisation…' : 'Terminer'}
              </button>
              <button onClick={prev} className="w-full py-2 mt-2 text-gray-500 text-sm">
                Retour
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}