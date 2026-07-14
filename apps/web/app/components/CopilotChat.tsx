'use client';

import { useState, useRef, useEffect } from 'react';
import { api } from '../../lib/api';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Chat Copilot — offcanvas coulissant à droite.
 * Le panneau est escamotable : un bouton flottant en bas à droite l'ouvre/ferme.
 * Le champ de saisie est toujours visible en bas du panneau, jamais masqué par le bouton de fermeture.
 */
export default function CopilotChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const send = async () => {
    if (!input.trim() || loading) return;
    const userMsg: ChatMessage = { role: 'user', content: input.trim() };
    setMessages((m) => [...m, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.semanticQuery(userMsg.content);
      const assistantMsg: ChatMessage = {
        role: 'assistant',
        content: res.answer ?? 'Je n\'ai pas pu traiter cette demande.',
      };
      setMessages((m) => [...m, assistantMsg]);
    } catch {
      setMessages((m) => [
        ...m,
        { role: 'assistant', content: 'Erreur de connexion au Copilot. Réessayez plus tard.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Bouton flottant — positionné pour ne pas masquer le champ de saisie */}
      <button
        onClick={() => setOpen(!open)}
        className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full bg-opb-accent text-white shadow-xl flex items-center justify-center text-2xl hover:scale-105 transition-transform"
        aria-label="Copilot IA"
      >
        {open ? '✕' : '💬'}
      </button>

      {/* Offcanvas panneau */}
      {open && (
        <div className="fixed top-0 right-0 h-screen w-96 max-w-full bg-white shadow-2xl z-40 flex flex-col">
          {/* Header */}
          <div className="h-16 flex items-center justify-between px-5 border-b border-gray-200 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-xl">🤖</span>
              <h3 className="font-semibold text-opb-primary">Copilot IA</h3>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500"
            >
              ✕
            </button>
          </div>

          {/* Messages — scrollable */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50">
            {messages.length === 0 && (
              <div className="text-center text-gray-400 mt-8">
                <p className="text-sm">Posez une question à votre Copilot IA.</p>
                <p className="text-xs mt-1">Ex : « Quel est mon chiffre d'affaires du jour ? »</p>
              </div>
            )}
            {messages.map((msg, i) => (
              <div
                key={i}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`
                    max-w-[80%] px-4 py-2 rounded-2xl text-sm
                    ${msg.role === 'user'
                      ? 'bg-opb-accent text-white rounded-br-sm'
                      : 'bg-white border border-gray-200 text-gray-800 rounded-bl-sm'
                    }
                  `}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border border-gray-200 px-4 py-2 rounded-2xl text-sm text-gray-400">
                  ⋯ Le Copilot réfléchit…
                </div>
              </div>
            )}
          </div>

          {/* Champ de saisie — toujours visible en bas, jamais masqué */}
          <div className="shrink-0 border-t border-gray-200 p-4 bg-white">
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && send()}
                placeholder="Écrivez votre message…"
                className="flex-1 px-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-opb-accent focus:border-transparent"
              />
              <button
                onClick={send}
                disabled={loading || !input.trim()}
                className="px-4 py-2.5 rounded-xl bg-opb-accent text-white text-sm font-medium disabled:opacity-50 hover:opacity-90 transition-opacity"
              >
                Envoyer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}