import { useEffect } from 'react';
import { useApp } from '../context/AppContext';

export default function ChatwootWidget() {
  const { user } = useApp();

  useEffect(() => {
    let isMounted = true;

    async function initChatwoot() {
      // 1. Vérifier si Chatwoot est déjà injecté
      if (window.chatwootSDK && window.$chatwoot) {
        if (user && window.$chatwoot.setUser) {
          window.$chatwoot.setUser(user.id || 'anonymous', {
            name: user.name || user.email || 'Opérateur',
            email: user.email,
            agency: user.agencyName || 'OpaysFox Agency',
          });
        }
        return;
      }

      // 2. Récupérer la configuration active du webhook/widget
      let websiteToken = import.meta.env.VITE_CHATWOOT_WEBSITE_TOKEN || '';
      let baseUrl = import.meta.env.VITE_CHATWOOT_BASE_URL || 'https://app.chatwoot.com';

      try {
        const res = await fetch('/api/chatwoot');
        const data = await res.json();
        if (data.success && data.data?.isActive && data.data?.websiteToken) {
          websiteToken = data.data.websiteToken;
          if (data.data.baseUrl) baseUrl = data.data.baseUrl;
        }
      } catch {
        // En cas d'indisponibilité, utiliser les variables d'environnement si présentes
      }

      if (!isMounted || !websiteToken) return;

      // 3. Injecter dynamiquement le SDK Chatwoot
      const existingScript = document.getElementById('chatwoot-sdk-script');
      if (!existingScript) {
        const script = document.createElement('script');
        script.id = 'chatwoot-sdk-script';
        script.src = `${baseUrl.replace(/\/+$/, '')}/packs/js/sdk.js`;
        script.async = true;
        script.onload = () => {
          if (window.chatwootSDK && isMounted) {
            window.chatwootSDK.run({
              websiteToken,
              baseUrl,
            });

            // Associer l'utilisateur connecté
            window.addEventListener('chatwoot:ready', () => {
              if (user && window.$chatwoot?.setUser) {
                window.$chatwoot.setUser(user.id || 'anonymous', {
                  name: user.name || user.email || 'Opérateur',
                  email: user.email,
                  agency: user.agencyName || 'OpaysFox Agency',
                });
              }
            });
          }
        };
        document.body.appendChild(script);
      }
    }

    initChatwoot();

    return () => {
      isMounted = false;
    };
  }, [user]);

  return null; // Le widget est injecté dans le DOM par le SDK
}
