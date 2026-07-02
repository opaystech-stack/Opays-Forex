import { useEffect, useState } from 'react';

export default function AuthCallback() {
  const [status, setStatus] = useState('waiting');

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    const MAX_ATTEMPTS = 20; // ~10 secondes max

    const checkSession = async () => {
      while (!cancelled && attempts < MAX_ATTEMPTS) {
        attempts++;
        try {
          const res = await fetch('/api/auth/me', {
            credentials: 'include',
          });
          if (res.ok) {
            // Cookie JWT reconnu par le serveur → session valide
            if (!cancelled) {
              setStatus('connected');
              window.location.replace('/app');
            }
            return;
          }
        } catch {
          // Réseau pas encore prêt, on réessaie
        }
        // Attendre 500ms avant de réessayer
        await new Promise((r) => setTimeout(r, 500));
      }
      // Timeout : rediriger vers login avec une erreur
      if (!cancelled) {
        setStatus('error');
        window.location.replace('/login?error=session_timeout');
      }
    };

    checkSession();
    return () => { cancelled = true; };
  }, []);

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '100vh',
      background: '#0A1628',
      color: '#fff',
      fontFamily: 'Inter, sans-serif',
    }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{
          width: 40, height: 40,
          border: '3px solid rgba(255,255,255,0.2)',
          borderTopColor: status === 'error' ? '#DC2626' : '#4F46E5',
          borderRadius: '50%',
          animation: status === 'error' ? 'none' : 'spin 0.7s linear infinite',
          margin: '0 auto 16px',
        }} />
        <p style={{ fontSize: 14, opacity: 0.7 }}>
          {status === 'error'
            ? 'Erreur de connexion. Redirection...'
            : 'Connexion en cours...'}
        </p>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
