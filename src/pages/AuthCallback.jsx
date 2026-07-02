import { useEffect } from 'react';

export default function AuthCallback() {
  useEffect(() => {
    // Rechargement complet vers l'application
    // Le useEffect de restauration de session dans AppContext va détecter
    // le cookie JWT et connecter l'utilisateur automatiquement
    window.location.replace('/app');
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
          borderTopColor: '#4F46E5',
          borderRadius: '50%',
          animation: 'spin 0.7s linear infinite',
          margin: '0 auto 16px',
        }} />
        <p style={{ fontSize: 14, opacity: 0.7 }}>Connexion en cours...</p>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
