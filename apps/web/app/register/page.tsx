'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, setStoredUser } from '../../lib/api';
import { useAuth } from '../components/AuthProvider';

function isValidPhone(phone: string): boolean {
  return /^\+?[0-9]{8,}$/.test(phone.replace(/\s/g, ''));
}

export default function RegisterPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [businessName, setBusinessName] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [touched, setTouched] = useState({
    businessName: false,
    name: false,
    phone: false,
    password: false,
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage.getItem('opb_token')) {
      router.replace('/dashboard');
    }
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setTouched({ businessName: true, name: true, phone: true, password: true });

    if (!businessName.trim() || !name.trim()) {
      setMessage('Veuillez renseigner le nom du commerce et votre nom.');
      return;
    }
    if (!isValidPhone(phone)) {
      setMessage('Veuillez saisir un numéro de téléphone valide.');
      return;
    }
    if (password.length < 8) {
      setMessage('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }

    setLoading(true);
    setMessage(null);
    try {
      const res = await api.register({ businessName, name, phone, password });
      setStoredUser(res.user);
      login(res.accessToken, res.refreshToken, res.user);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 409) {
        setMessage('Ce numéro de téléphone est déjà enregistré.');
      } else if (status === 400) {
        setMessage('Données invalides. Vérifiez les champs du formulaire.');
      } else {
        setMessage(`Échec de l'inscription : ${(err as Error).message}`);
      }
      setLoading(false);
    }
  }

  const phoneError = touched.phone && !isValidPhone(phone);
  const passwordError = touched.password && password.length < 8;

  return (
    <section style={{ maxWidth: 380, margin: '40px auto' }}>
      <h1>Essayer gratuitement</h1>
      <p style={{ color: 'var(--opb-muted)' }}>
        Créez votre compte commerçant en quelques secondes. Aucune carte bancaire requise.
      </p>
      <form onSubmit={handleSubmit} noValidate>
        <input
          className="opb-input"
          placeholder="Nom de votre commerce"
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          required
        />
        <input
          className="opb-input"
          placeholder="Votre nom"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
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
          placeholder="Mot de passe (8 caractères min.)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, password: true }))}
          autoComplete="new-password"
          minLength={8}
          required
        />
        {passwordError && <p className="opb-field-error">Le mot de passe doit faire au moins 8 caractères.</p>}
        <button className="opb-btn" type="submit" disabled={loading}>
          {loading ? 'Création…' : 'Créer mon compte'}
        </button>
      </form>
      {message && <p className="opb-error" style={{ marginTop: 16 }}>{message}</p>}
      <p style={{ marginTop: 16 }}>
        Déjà un compte ? <Link href="/login">Se connecter</Link>
      </p>
      <div style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ textAlign: 'center', color: 'var(--opb-muted)', fontSize: '0.875rem' }}>ou</div>
        <a className="opb-btn" href={api.googleAuthUrl()} style={{ textDecoration: 'none', textAlign: 'center', background: '#fff', color: '#444', border: '1px solid #ddd' }}>
          S'inscrire avec Google
        </a>
      </div>
    </section>
  );
}
