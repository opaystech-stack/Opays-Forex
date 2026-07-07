'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, setStoredUser } from '../../lib/api';
import { useAuth } from '../components/AuthProvider';

function isValidPhone(phone: string): boolean {
  return /^\+?[0-9]{8,}$/.test(phone.replace(/\s/g, ''));
}

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [touched, setTouched] = useState({ phone: false, password: false });

  // Si déjà connecté, rediriger vers le dashboard.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage.getItem('opb_token')) {
      router.replace('/dashboard');
    }
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setTouched({ phone: true, password: true });
    if (!isValidPhone(phone) || password.length < 8) {
      setMessage('Veuillez saisir un numéro de téléphone valide et un mot de passe d’au moins 8 caractères.');
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const res = await api.login(phone, password);
      setStoredUser(res.user);
      login(res.accessToken, res.refreshToken, res.user);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        setMessage('Téléphone ou mot de passe incorrect.');
      } else {
        setMessage(`Échec de connexion : ${(err as Error).message}`);
      }
      setLoading(false);
    }
  }

  const phoneError = touched.phone && !isValidPhone(phone);
  const passwordError = touched.password && password.length < 8;

  return (
    <section style={{ maxWidth: 360, margin: '0 auto' }}>
      <h1>Connexion</h1>
      <form onSubmit={handleSubmit} noValidate>
        <input
          className={`opb-input ${phoneError ? 'opb-input-error' : ''}`}
          placeholder="Téléphone (+243…)"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
          autoComplete="username"
          inputMode="tel"
          required
        />
        {phoneError && <p className="opb-field-error">Numéro de téléphone invalide.</p>}
        <input
          className={`opb-input ${passwordError ? 'opb-input-error' : ''}`}
          type="password"
          placeholder="Mot de passe"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, password: true }))}
          autoComplete="current-password"
          minLength={8}
          required
        />
        {passwordError && <p className="opb-field-error">Le mot de passe doit faire au moins 8 caractères.</p>}
        <button className="opb-btn" type="submit" disabled={loading}>
          {loading ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
      {message && <p className="opb-error" style={{ marginTop: 16 }}>{message}</p>}
      <p style={{ marginTop: 16 }}>
        Pas encore de compte ? <Link href="/register">Créer un compte</Link>
      </p>
      <div style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ textAlign: 'center', color: 'var(--opb-muted)', fontSize: '0.875rem' }}>ou</div>
        <a className="opb-btn" href={api.googleAuthUrl()} style={{ textDecoration: 'none', textAlign: 'center', background: '#fff', color: '#444', border: '1px solid #ddd' }}>
          Continuer avec Google
        </a>
      </div>
    </section>
  );
}
