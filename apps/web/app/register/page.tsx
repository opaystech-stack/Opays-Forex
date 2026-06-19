'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, setToken } from '../../lib/api';

export default function RegisterPage() {
  const router = useRouter();
  const [businessName, setBusinessName] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const res = await api.register({ businessName, name, phone, password });
      setToken(res.accessToken);
      router.push('/dashboard');
    } catch (err) {
      setMessage(`Échec de l'inscription : ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section style={{ maxWidth: 380, margin: '40px auto' }}>
      <h1>Essayer gratuitement</h1>
      <p style={{ color: 'var(--opb-muted)' }}>
        Créez votre compte commerçant en quelques secondes. Aucune carte bancaire requise.
      </p>
      <form onSubmit={handleSubmit}>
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
          className="opb-input"
          placeholder="Téléphone (+243…)"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          autoComplete="username"
          required
        />
        <input
          className="opb-input"
          type="password"
          placeholder="Mot de passe (8 caractères min.)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          required
        />
        <button className="opb-btn" type="submit" disabled={loading}>
          {loading ? 'Création…' : 'Créer mon compte'}
        </button>
      </form>
      {message && <p className="opb-error" style={{ marginTop: 16 }}>{message}</p>}
      <p style={{ marginTop: 16 }}>
        Déjà un compte ? <Link href="/login">Se connecter</Link>
      </p>
    </section>
  );
}
