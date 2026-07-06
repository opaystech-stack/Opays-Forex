import { useState, useRef, useEffect } from 'react';
import { useT } from '../i18n';
import { agentApi } from '../services/api';
import { Bot, Send, Trash2, ArrowRight, Sparkles, MessageSquare, AlertCircle } from 'lucide-react';

export default function Agent() {
  const t = useT();
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: 'Bonjour ! Je suis OpaysFox AI, votre assistant de trésorerie. Comment puis-je vous aider aujourd\'hui ?'
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const chatEndRef = useRef(null);

  const suggestions = [
    { label: 'État des caisses', query: 'Quel est l\'état actuel de mes caisses et portefeuilles ?' },
    { label: 'Transactions récentes', query: 'Donne-moi un résumé des 10 dernières transactions.' },
    { label: 'Dépenses récentes', query: 'Combien a-t-on dépensé récemment ? Fais-moi un résumé.' },
    { label: 'Prêts en cours', query: 'Y a-t-il des prêts ou emprunts en cours ?' }
  ];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSend = async (textToSend) => {
    const query = textToSend || input;
    if (!query.trim()) return;

    setError(null);
    setInput('');
    
    // Ajouter le message utilisateur
    const userMsg = { role: 'user', content: query };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setLoading(true);

    try {
      // Filtrer l'historique pour l'API
      const apiHistory = messages.filter(m => m.role !== 'system');
      
      const res = await agentApi.chat(query, apiHistory);
      if (res.data && res.data.success) {
        setMessages(prev => [...prev, { role: 'assistant', content: res.data.response }]);
      } else {
        setError(res.data?.error || 'Une erreur est survenue lors de la communication avec l\'agent.');
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || err.message || 'Erreur réseau lors de l\'appel de l\'agent.');
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setMessages([
      {
        role: 'assistant',
        content: 'Bonjour ! J\'ai réinitialisé notre discussion. De quoi souhaitez-vous parler ?'
      }
    ]);
    setError(null);
  };

  return (
    <div className="ofx-scrollable-page" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* En-tête */}
      <div className="ofx-screen-header" style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <div className="ofx-screen-icon" style={{ background: 'linear-gradient(135deg, #4f46e5, #6366f1)', color: '#ffffff' }}>
            <Bot size={28} />
          </div>
          <div>
            <h2 className="ofx-screen-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              Assistant IA <span style={{ fontSize: '10px', background: 'rgba(79, 70, 229, 0.2)', color: '#4f46e5', padding: '2px 6px', borderRadius: '4px' }}>Kimi</span>
            </h2>
            <p className="ofx-screen-desc">Posez des questions sur votre trésorerie, vos soldes, transactions et dépenses.</p>
          </div>
        </div>

        <button 
          onClick={handleClear}
          className="ofx-btn"
          style={{ padding: '8px 12px', border: '1px solid var(--border-color)', display: 'flex', gap: '6px', alignItems: 'center', background: 'none', cursor: 'pointer' }}
          title="Effacer la conversation"
        >
          <Trash2 size={15} /> <span style={{ fontSize: '13px' }}>Effacer</span>
        </button>
      </div>

      {error && (
        <div className="ofx-alert ofx-alert-error" style={{ marginBottom: '16px', display: 'flex', gap: '8px', alignItems: 'center' }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Suggestions rapides si la conversation commence */}
      {messages.length === 1 && (
        <div style={{ marginBottom: '16px' }}>
          <div style={{ fontSize: '12px', fontWeight: 'bold', color: 'var(--text-secondary)', marginBottom: '8px', display: 'flex', gap: '6px', alignItems: 'center' }}>
            <Sparkles size={13} style={{ color: '#4f46e5' }} /> Suggestions de questions
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
            {suggestions.map((s, idx) => (
              <button
                key={idx}
                onClick={() => handleSend(s.query)}
                style={{
                  textAlign: 'left',
                  padding: '12px',
                  background: 'var(--bg-card, #ffffff)',
                  border: '1px solid var(--border-color, #e2e8f0)',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  transition: 'all 0.2s',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#4f46e5';
                  e.currentTarget.style.background = 'rgba(79, 70, 229, 0.02)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border-color)';
                  e.currentTarget.style.background = 'var(--bg-card)';
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-primary)' }}>{s.label}</span>
                <ArrowRight size={14} style={{ color: '#4f46e5' }} />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Zone de discussion */}
      <div 
        className="ofx-card"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          padding: '16px',
          overflowY: 'auto',
          minHeight: '300px',
          maxHeight: 'calc(100vh - 350px)',
          borderRadius: '12px',
          background: 'var(--bg-card, #ffffff)',
          border: '1px solid var(--border-color, #e2e8f0)',
          marginBottom: '16px'
        }}
      >
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {messages.map((m, idx) => (
            <div 
              key={idx}
              style={{
                display: 'flex',
                justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start',
                alignItems: 'flex-start',
                gap: '8px'
              }}
            >
              {m.role !== 'user' && (
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #4f46e5, #6366f1)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <Bot size={16} />
                </div>
              )}

              <div
                style={{
                  maxWidth: '80%',
                  padding: '12px 16px',
                  borderRadius: '12px',
                  borderTopRightRadius: m.role === 'user' ? '2px' : '12px',
                  borderTopLeftRadius: m.role === 'user' ? '12px' : '2px',
                  background: m.role === 'user' ? '#4f46e5' : 'var(--bg-secondary, #f8fafc)',
                  color: m.role === 'user' ? '#ffffff' : 'var(--text-primary, #0f172a)',
                  border: m.role === 'user' ? 'none' : '1px solid var(--border-color, #e2e8f0)',
                  fontSize: '14px',
                  lineHeight: '1.5',
                  whiteSpace: 'pre-wrap'
                }}
              >
                {m.content}
              </div>
            </div>
          ))}

          {loading && (
            <div style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center', gap: '8px' }}>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #4f46e5, #6366f1)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Bot size={16} />
              </div>
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: '12px',
                  borderTopLeftRadius: '2px',
                  background: 'var(--bg-secondary, #f8fafc)',
                  border: '1px solid var(--border-color, #e2e8f0)',
                  display: 'flex',
                  gap: '4px',
                  alignItems: 'center'
                }}
              >
                <span className="dot" style={{ width: '6px', height: '6px', background: 'var(--text-secondary)', borderRadius: '50%', display: 'inline-block', animation: 'bounce 1.4s infinite ease-in-out both' }}></span>
                <span className="dot" style={{ width: '6px', height: '6px', background: 'var(--text-secondary)', borderRadius: '50%', display: 'inline-block', animation: 'bounce 1.4s infinite ease-in-out both', animationDelay: '0.2s' }} ></span>
                <span className="dot" style={{ width: '6px', height: '6px', background: 'var(--text-secondary)', borderRadius: '50%', display: 'inline-block', animation: 'bounce 1.4s infinite ease-in-out both', animationDelay: '0.4s' }}></span>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>
      </div>

      {/* Zone de saisie */}
      <form 
        onSubmit={(e) => { e.preventDefault(); handleSend(); }}
        style={{
          display: 'flex',
          gap: '8px',
          background: 'var(--bg-card, #ffffff)',
          border: '1px solid var(--border-color, #e2e8f0)',
          borderRadius: '12px',
          padding: '8px 12px',
          alignItems: 'center'
        }}
      >
        <div style={{ color: 'var(--text-secondary)', display: 'flex', paddingLeft: '4px' }}>
          <MessageSquare size={18} />
        </div>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Posez votre question à l'assistant..."
          disabled={loading}
          style={{
            flex: 1,
            border: 'none',
            outline: 'none',
            fontSize: '14px',
            background: 'transparent',
            color: 'var(--text-primary)'
          }}
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          style={{
            background: '#4f46e5',
            color: '#ffffff',
            border: 'none',
            borderRadius: '8px',
            width: '36px',
            height: '36px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: loading || !input.trim() ? 'not-allowed' : 'pointer',
            opacity: loading || !input.trim() ? 0.6 : 1,
            transition: 'all 0.2s'
          }}
        >
          <Send size={16} />
        </button>
      </form>

      {/* Styles inline pour l'animation des trois petits points */}
      <style>{`
        @keyframes bounce {
          0%, 80%, 100% { transform: scale(0); }
          40% { transform: scale(1.0); }
        }
      `}</style>
    </div>
  );
}
