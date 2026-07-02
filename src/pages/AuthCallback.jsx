import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export default function AuthCallback() {
  const navigate = useNavigate();
  const { apiProvider, setUser, setAuthChecked } = useApp();
  const [status, setStatus] = useState('restoring');

  useEffect(() => {
    let cancelled = false;

    const restore = async () => {
      try {
        // Restaurer la session depuis le cookie JWT (1 seule tentative, pas de backoff)
        const res = await fetch('/api/auth/me', { credentials: 'include' });
        if (!res.ok) {
          setStatus('error');
          setTimeout(() => navigate('/signup?error=auth_failed'), 2000);
          return;
        }
        const data = await res.json();
        if (data?.success && data?.user) {
          // Mapper l'utilisateur comme le fait apiProvider
          const user = {
            id: data.user.id,
            email: data.user.email,
            firstName: data.user.firstName || data.user.first_name,
            lastName: data.user.lastName || data.user.last_name,
            role: data.user.role,
            agencyId: data.user.agencyId || data.user.agency_id,
            isActive: data.user.isActive ?? data.user.is_active,
            createdAt: data.user.createdAt || data.user.created_at,
            accessGranted: data.user.accessGranted,
            trialActive: data.user.trialActive,
            trialEndsAt: data.user.trialEndsAt,
            paidAccess: data.user.paidAccess,
          };
          if (!cancelled) {
            setUser(user);
            setAuthChecked(true);
            navigate('/app', { replace: true });
          }
        } else {
          setStatus('error');
          setTimeout(() => navigate('/signup?error=auth_failed'), 2000);
        }
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setTimeout(() => navigate('/signup?error=server_error'), 2000);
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
