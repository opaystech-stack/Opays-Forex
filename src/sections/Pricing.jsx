import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, ChevronDown, HelpCircle } from 'lucide-react';
import { useT } from '../i18n';

const faqs = [
  {
    q: "Ai-je besoin d'une carte bancaire pour démarrer l'essai ?",
    a: "Non, absolument aucune carte bancaire ni moyen de paiement n'est requis. Vous entrez simplement votre nom, e-mail et nom d'agence pour accéder instantanément à votre espace complet."
  },
  {
    q: "Quelles sont les fonctionnalités incluses pendant les 7 jours ?",
    a: "Vous bénéficiez de l'ensemble des fonctionnalités en illimité : conversion multi-devises, reçus WhatsApp, tickets de caisse thermiques, mode discret, clôture journalière (Rapport Z) et copilote IA."
  },
  {
    q: "L'application fonctionne-t-elle sur smartphone et tablette au guichet ?",
    a: "Oui, OpaysFox est une Progressive Web App (PWA) conçue pour fonctionner avec une fluidité totale sur PC, tablette et smartphone Android / iOS, même avec une connexion internet instable."
  },
  {
    q: "Mes données financières sont-elles sécurisées ?",
    a: "Vos données sont chiffrées de bout en bout et protégées par la sécurité au niveau ligne (RLS PostgreSQL). Chaque agence dispose d'un espace isolé et étanche."
  }
];

export default function Pricing() {
  const t = useT();
  const rawPlans = t('landing.pricing.plans');
  const [openFaq, setOpenFaq] = useState(null);

  const plans = (Array.isArray(rawPlans) ? rawPlans : []).map((plan, i) => ({
    ...plan,
    isTrial: i === 0,
    highlighted: i === 0 || i === 1,
  }));

  return (
    <section
      id="pricing"
      className="relative py-24 lg:py-32 scroll-mt-[72px] bg-slate-50 border-t border-slate-200/70"
    >
      <div className="relative max-w-[1150px] mx-auto px-6 lg:px-12">
        {/* Section Header */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6 }}
          className="text-center max-w-[700px] mx-auto"
        >
          <span className="text-[13px] font-bold tracking-[0.12em] text-indigo-700 uppercase bg-indigo-50 px-3.5 py-1.5 rounded-full border border-indigo-200">
            {t('landing.pricing.eyebrow')}
          </span>
          <h2 className="mt-4 font-display text-3xl sm:text-4xl lg:text-[40px] font-extrabold text-slate-900 leading-tight tracking-tight">
            {t('landing.pricing.title')}
          </h2>
          <p className="mt-4 text-base text-slate-600 leading-relaxed font-normal">
            {t('landing.pricing.subtitle')}
          </p>
        </motion.div>

        {/* Pricing Grid (Mode Clair) */}
        <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
          {plans.map((plan, i) => {
            const isTrial = i === 0;
            return (
              <motion.div
                key={plan.name}
                initial={{ opacity: 0, y: 35 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.12 }}
                className={`relative flex flex-col rounded-3xl p-8 lg:p-9 border h-full transition-all duration-300 ${
                  isTrial
                    ? 'bg-white border-indigo-500 shadow-xl ring-2 ring-indigo-500/20 md:scale-[1.03]'
                    : plan.highlighted
                    ? 'bg-white border-slate-300 shadow-md'
                    : 'bg-white border-slate-200 shadow-sm'
                }`}
              >
                {/* Badge */}
                {plan.badge && (
                  <span
                    className={`absolute -top-3.5 right-6 px-3.5 py-1 rounded-full text-[11px] font-bold tracking-wide shadow-sm ${
                      isTrial
                        ? 'bg-emerald-600 text-white'
                        : 'bg-indigo-600 text-white'
                    }`}
                  >
                    {plan.badge}
                  </span>
                )}

                {/* Plan Name */}
                <h3 className="font-display text-xl font-bold text-slate-900">{plan.name}</h3>

                {/* Price */}
                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-display text-4xl sm:text-5xl font-black text-slate-900">
                    {plan.price}
                  </span>
                  {plan.period && (
                    <span className="text-sm font-semibold text-slate-500">{plan.period}</span>
                  )}
                </div>
                {plan.periodNote && (
                  <span className="text-xs font-bold text-emerald-700 mt-1 block">
                    {plan.periodNote}
                  </span>
                )}

                {/* Description */}
                <p className="mt-3 text-sm text-slate-600 leading-relaxed font-normal">{plan.description}</p>

                {/* Divider */}
                <div className="my-6 h-px bg-slate-100" />

                {/* Features */}
                <ul className="flex flex-col gap-3.5 flex-1">
                  {plan.features?.map((feature) => (
                    <li key={feature} className="flex items-start gap-3">
                      <div className="w-5 h-5 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <Check size={12} className="text-emerald-700" />
                      </div>
                      <span className="text-sm leading-relaxed text-slate-700 font-medium">
                        {feature}
                      </span>
                    </li>
                  ))}
                </ul>

                {/* CTA Button */}
                <a
                  href="/register"
                  className={`mt-8 block w-full text-center py-3.5 rounded-xl text-[14px] font-bold transition-all duration-200 ${
                    isTrial
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md hover:scale-[1.02]'
                      : plan.highlighted
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-md hover:scale-[1.02]'
                      : 'bg-slate-50 border border-slate-300 text-slate-800 hover:border-indigo-600 hover:text-indigo-600'
                  }`}
                >
                  {plan.cta}
                </a>
              </motion.div>
            );
          })}
        </div>

        {/* Section FAQ (Mode Clair) */}
        <div className="mt-24 max-w-[800px] mx-auto">
          <div className="text-center mb-10">
            <h3 className="text-2xl font-bold text-slate-900 flex items-center justify-center gap-2">
              <HelpCircle size={22} className="text-indigo-600" />
              Questions Fréquentes
            </h3>
            <p className="text-sm text-slate-600 mt-2 font-normal">Tout ce que vous devez savoir sur l'essai gratuit de 7 jours</p>
          </div>

          <div className="space-y-3">
            {faqs.map((faq, index) => {
              const isOpen = openFaq === index;
              return (
                <div
                  key={faq.q}
                  className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : index)}
                    className="w-full p-5 text-left flex items-center justify-between gap-4 text-slate-900 font-bold text-[15px]"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      size={18}
                      className={`text-slate-400 transition-transform duration-200 flex-shrink-0 ${
                        isOpen ? 'rotate-180 text-indigo-600' : ''
                      }`}
                    />
                  </button>
                  <AnimatePresence>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="px-5 pb-5 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3 font-normal"
                      >
                        {faq.a}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}


