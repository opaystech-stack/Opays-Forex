'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, setToken } from '../../lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const res = await api.login(phone, password);
      setToken(res.accessToken);
      setMessage('Connecté. Redirection vers le tableau de bord…');
      // Connexion réussie → redirection vers le tableau de bord.
      router.push('/dashboard');
    } catch (err) {
      setMessage(`Échec de connexion : ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section style={{ maxWidth: 360, margin: '0 auto' }}>
      <h1>Connexion</h1>
      <form onSubmit={handleSubmit}>
        <input
          className="opb-input"
          placeholder="Téléphone (+243…)"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          autoComplete="username"
        />
        <input
          className="opb-input"
          type="password"
          placeholder="Mot de passe"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
        <button className="opb-btn" type="submit" disabled={loading}>
          {loading ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
      {message && <p style={{ marginTop: 16 }}>{message}</p>}
    </section>
  );
}
