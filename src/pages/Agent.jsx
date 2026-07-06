import { useState, useEffect } from 'react';
import { useT } from '../i18n';
import { Bot, Sparkles, AlertCircle, Play, Eye, EyeOff, Terminal, HelpCircle } from 'lucide-react';

export default function Agent() {
  const t = useT();
  const [agentActive, setAgentActive] = useState(false);

  // Vérifier périodiquement si l'instance globale de PageAgent est active
  useEffect(() => {
    const interval = setInterval(() => {
      if (window.myPageAgentInstance) {
        setAgentActive(true);
      } else {
        setAgentActive(false);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleOpenAgent = () => {
    if (window.myPageAgentInstance) {
      try {
        window.myPageAgentInstance.panel?.show();
        window.myPageAgentInstance.panel?.expand();
      } catch (err) {
        console.error("Erreur lors de l'ouverture du panel PageAgent:", err);
      }
    } else {
      alert("L'Agent IA Page Agent est en cours de chargement. Veuillez patienter ou recharger la page.");
    }
  };

  const handleHideAgent = () => {
    if (window.myPageAgentInstance) {
      try {
        window.myPageAgentInstance.panel?.hide();
      } catch (err) {
        console.error("Erreur lors du masquage du panel PageAgent:", err);
      }
    }
  };

  const automationExamples = [
    "Va sur la page Clients et crée un client nommé 'Modeste'",
    "Ouvre l'onglet Portefeuilles et montre-moi le solde",
    "Crée une dépense de 10000 USD dans la catégorie Loyer",
    "Navigue vers les Paramètres et passe la langue en anglais"
  ];

  return (
    <div className="ofx-scrollable-page" style={{ paddingBottom: '40px' }}>
      {/* En-tête */}
      <div className="ofx-screen-header" style={{ marginBottom: '24px' }}>
        <div className="ofx-screen-icon" style={{ background: 'linear-gradient(135deg, #10b981, #059669)', color: '#ffffff' }}>
          <Bot size={28} />
        </div>
        <div>
          <h2 className="ofx-screen-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            Copilote IA & Automatisation <span style={{ fontSize: '10px', background: 'rgba(16, 185, 129, 0.2)', color: '#059669', padding: '2px 6px', borderRadius: '4px' }}>Alibaba Page Agent</span>
          </h2>
          <p className="ofx-screen-desc">Laissez l'intelligence artificielle piloter votre application en langage naturel.</p>
        </div>
      </div>

      {/* Carte principale de contrôle */}
      <div className="ofx-card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px', background: 'var(--bg-card, #ffffff)', border: '1px solid var(--border-color)' }}>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', justifyCentert: 'center', color: '#10b981', flexShrink: 0 }}>
            <Sparkles size={24} />
          </div>
          <div>
            <h3 style={{ fontSize: '18px', fontWeight: '600', marginBottom: '6px', color: 'var(--text-primary)' }}>
              Comment fonctionne le Copilote ?
            </h3>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
              Grâce à l'intégration d'**Alibaba Page Agent** et du modèle **Kimi** (via le routeur **Nara**), l'agent IA peut lire le contenu de votre écran (le DOM) et effectuer des actions pour vous : cliquer sur des boutons, remplir des formulaires, ou changer de page selon vos directives textuelles.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '8px' }}>
          <button
            onClick={handleOpenAgent}
            className="ofx-btn ofx-btn-primary"
            style={{ 
              background: '#10b981', 
              borderColor: '#10b981', 
              display: 'flex', 
              gap: '8px', 
              alignItems: 'center',
              fontWeight: '600',
              padding: '12px 20px',
              fontSize: '15px'
            }}
          >
            <Play size={16} /> Lancer le Copilote IA
          </button>

          {agentActive && (
            <button
              onClick={handleHideAgent}
              className="ofx-btn"
              style={{ 
                border: '1px solid var(--border-color)',
                display: 'flex', 
                gap: '8px', 
                alignItems: 'center',
                padding: '12px 20px',
                fontSize: '15px',
                background: 'none'
              }}
            >
              <EyeOff size={16} /> Masquer le volet
            </button>
          )}
        </div>
      </div>

      {/* Exemples d'instructions */}
      <div className="ofx-section" style={{ marginTop: '24px' }}>
        <div className="ofx-section-header" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Terminal size={18} style={{ color: '#10b981' }} />
          Exemples de commandes à tester dans le chat
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px', marginTop: '12px' }}>
          {automationExamples.map((ex, idx) => (
            <div 
              key={idx}
              style={{
                padding: '16px',
                background: 'var(--bg-secondary, #f8fafc)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                fontSize: '14px',
                color: 'var(--text-primary)',
                fontFamily: 'monospace',
                display: 'flex',
                gap: '8px',
                alignItems: 'flex-start'
              }}
            >
              <span style={{ color: '#10b981', fontWeight: 'bold' }}>&gt;</span>
              <span>{ex}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Guide de sécurité & Technique */}
      <div className="ofx-card" style={{ marginTop: '24px', padding: '16px', display: 'flex', gap: '12px', alignItems: 'center', background: 'rgba(59, 130, 246, 0.05)', border: '1px solid rgba(59, 130, 246, 0.2)', borderRadius: '8px' }}>
        <HelpCircle size={20} style={{ color: '#3b82f6', flexShrink: 0 }} />
        <div style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
          <strong>Note de sécurité :</strong> Pour garantir la confidentialité, toutes les requêtes formulées via le chat de Page Agent sont relayées de manière sécurisée par notre serveur API backend (qui injecte la clé Nara de manière isolée). Aucun secret n'est exposé côté client.
        </div>
      </div>
    </div>
  );
}
