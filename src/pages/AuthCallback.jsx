import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export default function AuthCallback() {
  const navigate = useNavigate();
  const { apiProvider, setUser, setAuthChecked } = useApp();
  const [status, setStatus] = useState('processing');

  useEffect(() => {
    const handleCallback = async () => {
      try {
        // Extraire le token du hash de l'URL (#id_token=xxx)
        const hash = window.location.hash;
        if (!hash) {
          setStatus('error');
          return;
        }

        const params = new URLSearchParams(hash.replace('#', ''));
        const idToken = params.get('id_token');

        if (!idToken) {
          setStatus('error');
          return;
        }

        // Envoyer le token au serveur
        const result = await apiProvider.auth.signInWithGoogle(idToken);

        if (result.success) {
          setUser(result.user);
          setAuthChecked(true);
          // Nettoyer l'URL et rediriger
          window.location.replace('/app');
        } else {
          setStatus('error');
          // Rediriger vers la page d'inscription avec l'erreur
          setTimeout(() => {
            navigate('/signup', { state: { googleError: result.error || 'Google authentication failed.' } });
          }, 1500);
        }
      } catch (err) {
        setStatus('error');
        setTimeout(() => {
          navigate('/signup', { state: { googleError: err.message || 'Google authentication failed.' } });
        }, 1500);
      }
    };

    handleCallback();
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
        {status === 'processing' ? (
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
          <p style={{ fontSize: 14, color: '#EF4444' }}>Échec de la connexion Google. Redirection...</p>
        )}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
