import { motion } from 'framer-motion';
import { UserPlus, Settings2, Sparkles, Check } from 'lucide-react';

const steps = [
  {
    step: '01',
    title: 'Inscription Gratuite en 30s',
    desc: 'Créez votre compte sans carte bancaire et accédez immédiatement à votre tableau de bord avec 7 jours offerts.',
    icon: UserPlus,
    tag: '0 $ / 7 Jours Gratuits',
    color: '#4F46E5',
  },
  {
    step: '02',
    title: 'Configurez vos Caisses et Devises',
    desc: 'Ajoutez vos devises (USD, EUR, UGX, FCFA...) et vos comptes Mobile Money (MTN, Airtel, M-Pesa).',
    icon: Settings2,
    tag: 'Multi-Devises Prêt',
    color: '#059669',
  },
  {
    step: '03',
    title: 'Opérez, Encaissez et Clôturez',
    desc: 'Enregistrez vos changes à la vitesse de l\'éclair, envoyez les reçus sur WhatsApp et générez votre Rapport Z le soir.',
    icon: Sparkles,
    tag: 'Gain de Temps Garanti',
    color: '#D97706',
  },
];

export default function HowItWorks() {
  return (
    <section className="relative py-20 lg:py-28 scroll-mt-[72px] bg-white border-t border-slate-200/60">
      <div className="max-w-[1200px] mx-auto px-6 lg:px-12">
        {/* Section Header */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.6 }}
          className="text-center max-w-[700px] mx-auto mb-16"
        >
          <span className="text-[13px] font-bold tracking-[0.12em] text-emerald-700 uppercase bg-emerald-50 px-3.5 py-1.5 rounded-full border border-emerald-200">
            Démarrage Express
          </span>
          <h2 className="mt-4 font-display text-3xl sm:text-4xl lg:text-[40px] font-extrabold text-slate-900 leading-tight tracking-tight">
            Prêt en Moins de 2 Minutes
          </h2>
          <p className="mt-4 text-base text-slate-600 leading-relaxed font-normal">
            Une prise en main immédiate, sans formation complexe. Tout est pensé pour le terrain.
          </p>
        </motion.div>

        {/* Steps Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
          {steps.map((item, index) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: index * 0.12 }}
                className="relative p-8 rounded-3xl bg-slate-50/90 border border-slate-200 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <span className="text-2xl font-black text-slate-300 font-display">
                      {item.step}
                    </span>
                    <span
                      className="text-[11px] font-bold px-3 py-1 rounded-full"
                      style={{
                        backgroundColor: `${item.color}15`,
                        color: item.color,
                        border: `1px solid ${item.color}30`,
                      }}
                    >
                      {item.tag}
                    </span>
                  </div>

                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center mb-5"
                    style={{
                      backgroundColor: `${item.color}15`,
                      color: item.color,
                    }}
                  >
                    <Icon size={22} />
                  </div>

                  <h3 className="text-lg font-bold text-slate-900 mb-2.5">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed font-normal">{item.desc}</p>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-200 flex items-center gap-2 text-xs font-semibold text-indigo-700">
                  <Check size={14} className="text-emerald-600" />
                  <span>Activation instantanée</span>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

