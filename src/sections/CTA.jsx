import { motion } from 'framer-motion';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useT } from '../i18n';

export default function CTA() {
  const t = useT();
  return (
    <section
      id="cta"
      className="relative py-24 lg:py-28 scroll-mt-[72px] bg-indigo-600 text-white"
    >
      <div className="relative max-w-[840px] mx-auto px-6 lg:px-12 text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 border border-white/20 text-emerald-300 text-xs font-bold mb-6"
        >
          <Sparkles size={14} className="text-amber-300" />
          <span>7 JOURS D'ESSAI OFFERTS — ACCÈS IMMÉDIAT SANS CARTE</span>
        </motion.div>

        <motion.h2
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6 }}
          className="font-display text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-white leading-tight tracking-tight"
        >
          {t('landing.cta.title')}
        </motion.h2>

        <motion.p
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="mt-4 text-base sm:text-lg text-indigo-100/80 max-w-[600px] mx-auto leading-relaxed font-normal"
        >
          {t('landing.cta.subtitle')}
        </motion.p>

        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4"
        >
          <a
            href="/register"
            className="w-full sm:w-auto px-10 py-4 rounded-2xl bg-white text-indigo-900 text-base font-extrabold hover:bg-slate-100 hover:scale-[1.02] transition-all duration-200 shadow-xl flex items-center justify-center gap-2"
          >
            <span>Démarrer Gratuitement (7 Jours)</span>
            <ArrowRight size={18} />
          </a>
          <a
            href="/login"
            className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-white/10 border border-white/20 text-white text-base font-semibold hover:bg-white/20 transition-all duration-200"
          >
            Se Connecter
          </a>
        </motion.div>

        <div className="mt-6 flex items-center justify-center gap-6 text-xs text-indigo-200/70 font-medium">
          <span>Configuration en 30 secondes</span>
          <span>Données sécurisées RLS</span>
        </div>
      </div>
    </section>
  );
}


