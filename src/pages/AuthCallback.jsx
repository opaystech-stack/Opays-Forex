import { useEffect, useState } from 'react';

export default function AuthCallback() {
  const [status, setStatus] = useState('restoring');

  useEffect(() => {
    let cancelled = false;

    const restore = async () => {
      try {
        // Vérifier que le cookie JWT est valide
        const res = await fetch('/api/auth/me', { credentials: 'include' });
        if (!res.ok) {
          if (!cancelled) {
            setStatus('error');
            setTimeout(() => {
              window.location.href = '/signup?error=auth_failed';
            }, 1500);
          }
          return;
        }
        // Session valide → recharger l'application
        // Le useEffect de restauration de session dans AppContext va détecter
        // le cookie et connecter l'utilisateur automatiquement
        if (!cancelled) {
          window.location.href = '/app';
        }
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setTimeout(() => {
            window.location.href = '/signup?error=server_error';
          }, 1500);
        }
      }
    };

    restore();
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
        {status === 'restoring' ? (
          <>
            <div style={{
              width: 40, height: 40,
              border: '3px solid rgba(255,255,255,0.2)',
              borderTopColor: '#4F46E5',
              borderRadius: '50%',
              animation: 'spin 0.7s linear infinite',
              margin: '0 auto 16px',
            }} />
            <p style={{ fontSize: 14, opacity: 0.7 }}>Connexion en cours...</p>
          </>
        ) : (
          <p style={{ fontSize: 14, color: '#EF4444' }}>Échec de la connexion. Redirection...</p>
        )}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
