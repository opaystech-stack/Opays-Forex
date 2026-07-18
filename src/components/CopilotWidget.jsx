import { useState, useRef, useEffect } from 'react';
import { useT } from '../i18n';
import { agentApi } from '../services/api';
import { normalizeOipActions, oipActionLabel } from '../lib/oipActions';
import { Bot, Send, X, MessageSquare, AlertCircle, ArrowUpRight, Sparkles } from 'lucide-react';

export default function CopilotWidget({ activeTab, setActiveTab }) {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: 'Bonjour ! Je suis votre Copilote. Que souhaitez-vous faire aujourd\'hui ? (ex: "Montre-moi mes caisses", "Crée un client Modeste")'
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Trouve un bouton ou un lien contenant un certain texte sémantique
  const findElementByText = (selector, text) => {
    const elements = document.querySelectorAll(selector);
    for (const el of elements) {
      if (el.textContent.toLowerCase().includes(text.toLowerCase())) {
        return el;
      }
    }
    return null;
  };

  // Trouve un champ input par son placeholder
  const findInputByPlaceholder = (placeholderText) => {
    const inputs = document.querySelectorAll('input, textarea, select');
    for (const input of inputs) {
      const ph = input.getAttribute('placeholder') || '';
      if (ph.toLowerCase().includes(placeholderText.toLowerCase())) {
        return input;
      }
    }
    return null;
  };

  // Exécute une action OIP normalisée (navigate_to, wait, click, fill, notify).
  // Les `api_call` sont déjà exécutés côté serveur (voir `executed` dans la réponse).
  const runAction = async (action) => {
    console.log('[Copilot OIP]', action);

    switch (action.type) {
      case 'navigate_to':
        if (action.target) setActiveTab(action.target);
        break;

      case 'wait':
        await new Promise((resolve) => setTimeout(resolve, action.duration_ms || 500));
        break;

      case 'click': {
        const el = action.selector
          ? document.querySelector(action.selector)
          : findElementByText('button, a, span, .btn', action.text);
        if (el) {
          el.style.outline = '3px solid #10b981';
          el.style.outlineOffset = '2px';
          await new Promise((resolve) => setTimeout(resolve, 300));
          el.style.outline = '';
          el.click();
        } else {
          console.warn('[Copilot] élément non trouvé pour', action);
        }
        break;
      }

      case 'fill': {
        const el = action.selector
          ? document.querySelector(action.selector)
          : findInputByPlaceholder(action.placeholder);
        if (el && action.value !== undefined) {
          el.style.outline = '3px solid #10b981';
          el.style.outlineOffset = '2px';
          await new Promise((resolve) => setTimeout(resolve, 300));
          el.style.outline = '';
          el.value = action.value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          console.warn('[Copilot] champ non trouvé pour', action);
        }
        break;
      }

      case 'notify':
        if (action.text) {
          setMessages((prev) => [...prev, { role: 'assistant', content: action.text }]);
        }
        break;

      default:
        // api_call : géré côté serveur ; on l'ignore côté client en toute sécurité.
        console.warn('[Copilot] action non exécutable côté client:', action.type);
    }
  };

  // Exécute la séquence d'actions retournée par l'IA (standard OIP).
  const executeActions = async (actions) => {
    const normalized = normalizeOipActions(actions);
    for (const action of normalized) {
      try {
        await runAction(action);
      } catch (err) {
        console.error('Erreur lors de l\'exécution de l\'action OIP:', action, err);
      }
    }
  };

  const handleSend = async (e) => {
    if (e) e.preventDefault();
    if (!input.trim()) return;

    const query = input;
    setInput('');
    setError(null);

    // Ajouter le message utilisateur au chat
    const newMsg = { role: 'user', content: query };
    setMessages(prev => [...prev, newMsg]);
    setLoading(true);

    try {
      const apiHistory = messages.filter((m) => m.role !== 'system');
      const res = await agentApi.chat(query, apiHistory);

      if (res.data && res.data.success) {
        // Afficher l'intention OIP détectée (chip discrète).
        const intentChip = res.data.intent
          ? `\n\n_Intention OIP : ${res.data.intent}_`
          : '';
        const cost = res.data.tokenUsage;
        const costChip =
          cost && cost.estimatedCostUsd
            ? `\n_Tokens: ${cost.totalTokens} · ~$${cost.estimatedCostUsd.toFixed(4)}_`
            : '';

        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: res.data.response + intentChip + costChip },
        ]);

        // Rapporter les api_call exécutés côté serveur (créations de brouillons…)
        if (Array.isArray(res.data.executed) && res.data.executed.length > 0) {
          for (const ex of res.data.executed) {
            const label = `${ex.type === 'api_call' ? 'API' : ''} ${ex.path || ''}`;
            const text = ex.ok
              ? `✅ ${label} exécuté avec succès.`
              : `⚠️ ${label} a échoué : ${ex.error || 'erreur inconnue'}`;
            setMessages((prev) => [...prev, { role: 'assistant', content: text }]);
          }
        }

        // Lancer les actions d'automatisation (navigate_to / click / fill / notify)
        if (res.data.actions && res.data.actions.length > 0) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          await executeActions(res.data.actions);
        }
      } else {
        setError(res.data?.error || 'Une erreur est survenue.');
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || err.message || 'Erreur lors de la communication avec le copilote.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Bouton Copilote Flottant */}
      <button
        onClick={() => setIsOpen(prev => !prev)}
        className="copilote-floating-btn"
        title="Ouvrir le copilote"
        style={{
          background: isOpen ? 'var(--color-red, #EF4444)' : 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
          boxShadow: isOpen ? '0 4px 20px rgba(239, 68, 68, 0.35)' : '0 4px 20px rgba(16, 185, 129, 0.35)'
        }}
      >
        {isOpen ? <X size={18} /> : <Bot size={18} />}
        <span>{isOpen ? 'Fermer' : 'Copilote'}</span>
      </button>

      {/* Fenêtre de discussion Copilote */}
      {isOpen && (
        <div
          className="copilote-chat-panel glass-card"
          style={{
            position: 'fixed',
            bottom: 'calc(var(--navbar-height, 60px) + 80px + env(safe-area-inset-bottom, 0px))',
            right: '20px',
            width: '320px',
            height: '420px',
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            borderRadius: '16px',
            boxShadow: '0 8px 32px rgba(15, 23, 42, 0.15)',
            border: '1px solid var(--border-color, rgba(255, 255, 255, 0.1))',
            background: 'var(--bg-card, #ffffff)'
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '12px 16px',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              color: '#ffffff'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Bot size={16} />
              <span style={{ fontWeight: '600', fontSize: '14px' }}>Copilote d'assistance</span>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex' }}
            >
              <X size={16} />
            </button>
          </div>

          {/* Messages */}
          <div
            style={{
              flex: 1,
              padding: '16px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              background: 'var(--bg-secondary, #f8fafc)'
            }}
          >
            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start',
                  alignItems: 'flex-start',
                  gap: '6px'
                }}
              >
                {m.role !== 'user' && (
                  <div
                    style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '11px',
                      flexShrink: 0
                    }}
                  >
                    <Bot size={12} />
                  </div>
                )}
                <div
                  style={{
                    maxWidth: '85%',
                    padding: '8px 12px',
                    borderRadius: '12px',
                    borderTopRightRadius: m.role === 'user' ? '2px' : '12px',
                    borderTopLeftRadius: m.role === 'user' ? '12px' : '2px',
                    background: m.role === 'user' ? '#10b981' : 'var(--bg-card, #ffffff)',
                    color: m.role === 'user' ? '#ffffff' : 'var(--text-primary, #0f172a)',
                    fontSize: '13px',
                    lineHeight: '1.4',
                    border: m.role === 'user' ? 'none' : '1px solid var(--border-color)',
                    whiteSpace: 'pre-wrap'
                  }}
                >
                  {m.content}
                </div>
              </div>
            ))}
            {loading && (
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <div
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  <Bot size={12} />
                </div>
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: '12px',
                    borderTopLeftRadius: '2px',
                    background: 'var(--bg-card, #ffffff)',
                    border: '1px solid var(--border-color)',
                    fontSize: '12px',
                    color: 'var(--text-secondary)'
                  }}
                >
                  En train d'analyser...
                </div>
              </div>
            )}
            {error && (
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', color: 'var(--color-red, #EF4444)', fontSize: '12px' }}>
                <AlertCircle size={14} />
                <span>{error}</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Form */}
          <form
            onSubmit={handleSend}
            style={{
              padding: '10px 12px',
              borderTop: '1px solid var(--border-color)',
              display: 'flex',
              gap: '6px',
              alignItems: 'center',
              background: 'var(--bg-card, #ffffff)'
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Que voulez-vous que je fasse ?"
              disabled={loading}
              style={{
                flex: 1,
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                padding: '8px 12px',
                fontSize: '13px',
                outline: 'none',
                background: 'transparent',
                color: 'var(--text-primary)'
              }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              style={{
                background: '#10b981',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                opacity: loading || !input.trim() ? 0.6 : 1
              }}
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
