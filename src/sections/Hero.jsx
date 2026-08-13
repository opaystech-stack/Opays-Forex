import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, ChevronDown, Sparkles, Zap, CheckCircle2, ShieldCheck, Share2, EyeOff, Bot } from 'lucide-react';
import { useT } from '../i18n';

const DEMO_RATES = {
  USD_UGX: 3750,
  USD_FCFA: 610,
  USD_KES: 130,
  USD_CDF: 2850,
  EUR_FCFA: 655.957,
  EUR_USD: 1.08,
};

export default function Hero() {
  const t = useT();

  // Simulateur interactif
  const [simPair, setSimPair] = useState('USD_UGX');
  const [simAmount, setSimAmount] = useState('100');

  const pairRate = DEMO_RATES[simPair] || 3750;
  const numAmount = parseFloat(simAmount) || 0;
  const calculatedDest = Math.round(numAmount * pairRate);
  const estimatedProfit = (numAmount * 0.025).toFixed(2); // 2.5% marge estimée

  const [fromCur, toCur] = simPair.split('_');

  return (
    <section className="relative min-h-[100dvh] flex flex-col items-center justify-center overflow-hidden bg-white">
      <div className="relative z-10 max-w-[1100px] mx-auto px-6 text-center pt-[90px] pb-16">
        {/* Badge 7 jours gratuits (sans emoji, sans dégradé) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-100 border border-slate-300 text-indigo-700 text-[13px] font-bold mb-6"
        >
          <Sparkles size={15} className="text-amber-500" />
          <span>{t('landing.hero.badge')}</span>
        </motion.div>

        {/* Titres principaux (couleurs solides sans dégradé) */}
        <div className="overflow-hidden">
          <motion.h1
            initial={{ opacity: 0, y: 35 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.4, ease: [0.25, 0.46, 0.45, 0.94] }}
            className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold text-slate-900 leading-[1.08] tracking-tight"
          >
            {t('landing.hero.title_1')}
          </motion.h1>
        </div>
        <div className="overflow-hidden mt-2">
          <motion.h1
            initial={{ opacity: 0, y: 35 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.55, ease: [0.25, 0.46, 0.45, 0.94] }}
            className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.08] tracking-tight text-indigo-600"
          >
            {t('landing.hero.title_2')}
          </motion.h1>
        </div>

        {/* Sous-titre */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.7 }}
          className="mt-6 text-base sm:text-lg text-slate-600 max-w-[720px] mx-auto leading-relaxed font-normal"
        >
          {t('landing.hero.subtitle')}
        </motion.p>

        {/* CTA Buttons (couleurs unies) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.9 }}
          className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4"
        >
          <a
            href="/register"
            className="w-full sm:w-auto px-8 py-4 rounded-xl bg-indigo-600 text-white text-[15px] font-bold hover:bg-indigo-700 transition-all duration-200 shadow-sm flex items-center justify-center gap-2"
          >
            <span>{t('landing.hero.cta_start')}</span>
            <ArrowRight size={17} />
          </a>
          <a
            href="/login"
            className="w-full sm:w-auto px-7 py-4 rounded-xl bg-white border border-slate-300 text-slate-700 text-[15px] font-semibold hover:border-indigo-600 hover:text-indigo-600 transition-all duration-200"
          >
            {t('landing.nav.signin')}
          </a>
        </motion.div>

        {/* Garanties 7 jours */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 1.05 }}
          className="mt-5 flex items-center justify-center gap-6 text-xs text-slate-500 flex-wrap font-medium"
        >
          <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-600" /> 0 $ aujourd'hui</span>
          <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-600" /> Sans carte bancaire</span>
          <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-600" /> Accès complet immédiat</span>
        </motion.div>

        {/* Simulateur Interactif Live (Couleurs unies sans dégradé) */}
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 1.2, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="mt-14 max-w-[820px] mx-auto text-left rounded-3xl p-6 sm:p-8 bg-slate-50 border border-slate-200"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 mb-6">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold">
                <Zap size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Simulateur de Change et Marge</h3>
                <p className="text-[11px] text-slate-500">Calculateur instantané pour bureau de change</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
              {[
                { id: 'USD_UGX', label: 'USD / UGX' },
                { id: 'EUR_FCFA', label: 'EUR / FCFA' },
                { id: 'USD_KES', label: 'USD / KES' },
                { id: 'USD_CDF', label: 'USD / CDF' },
              ].map((pair) => (
                <button
                  key={pair.id}
                  type="button"
                  onClick={() => setSimPair(pair.id)}
                  className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                    simPair === pair.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {pair.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Montant Donné */}
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <label className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider block mb-1.5">
                Montant versé par le client
              </label>
              <div className="flex items-center justify-between">
                <input
                  type="number"
                  value={simAmount}
                  onChange={(e) => setSimAmount(e.target.value)}
                  className="bg-transparent text-2xl sm:text-3xl font-extrabold text-slate-900 outline-none w-full"
                  placeholder="100"
                />
                <span className="text-sm font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg">
                  {fromCur}
                </span>
              </div>
            </div>

            {/* Montant Reçu & Marge */}
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
              <label className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block mb-1.5">
                Montant reçu calculé
              </label>
              <div className="flex items-center justify-between">
                <span className="text-2xl sm:text-3xl font-extrabold text-emerald-700">
                  {calculatedDest.toLocaleString()}
                </span>
                <span className="text-sm font-bold text-emerald-800 bg-white border border-emerald-200 px-2.5 py-1 rounded-lg">
                  {toCur}
                </span>
              </div>
            </div>
          </div>

          {/* Résumé Marge & Reçu WhatsApp */}
          <div className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4 text-slate-600 font-medium">
              <span>Taux appliqué : <strong className="text-slate-900">1 {fromCur} = {pairRate.toLocaleString()} {toCur}</strong></span>
              <span>Marge nette estimée : <strong className="text-emerald-700">+{estimatedProfit} USD</strong></span>
            </div>
            <div className="flex items-center gap-1.5 text-emerald-800 bg-emerald-100 px-3 py-1.5 rounded-full font-bold">
              <Share2 size={12} />
              <span>Reçu WhatsApp automatique</span>
            </div>
          </div>
        </motion.div>

        {/* Micro-cartes en mode clair (sans emoji, sans dégradé) */}
        <div className="mt-12 grid grid-cols-2 md:grid-cols-4 gap-3 max-w-[880px] mx-auto text-left">
          <motion.div
            whileHover={{ y: -3 }}
            className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center gap-3"
          >
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
              <Share2 size={16} />
            </div>
            <div>
              <div className="text-[12px] font-bold text-slate-900">Reçus WhatsApp</div>
              <div className="text-[10px] text-slate-500">1 clic au client</div>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center gap-3"
          >
            <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center flex-shrink-0">
              <EyeOff size={16} />
            </div>
            <div>
              <div className="text-[12px] font-bold text-slate-900">Mode Discret</div>
              <div className="text-[10px] text-slate-500">Soldes masqués</div>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center gap-3"
          >
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
              <ShieldCheck size={16} />
            </div>
            <div>
              <div className="text-[12px] font-bold text-slate-900">Rapport Z Caisse</div>
              <div className="text-[10px] text-slate-500">Clôture certifiée</div>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center gap-3"
          >
            <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center flex-shrink-0">
              <Bot size={16} />
            </div>
            <div>
              <div className="text-[12px] font-bold text-slate-900">Copilote IA Vocal</div>
              <div className="text-[10px] text-slate-500">OCR SMS MTN/Airtel</div>
            </div>
          </motion.div>
        </div>
      </div>

      {/* Indicateur de défilement */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.5 }}
        transition={{ delay: 2, duration: 0.5 }}
        className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10"
      >
        <ChevronDown size={22} className="text-slate-400 animate-bounce" />
      </motion.div>
    </section>
  );
}



