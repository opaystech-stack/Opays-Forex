'use client';

import { useRouter } from 'next/navigation';
import { CopilotKit, useCopilotAction } from '@copilotkit/react-core';
import { CopilotSidebar } from '@copilotkit/react-ui';
import '@copilotkit/react-ui/styles.css';

/**
 * URL du runtime CopilotKit exposé par le backend NestJS.
 * Par défaut on cible le endpoint local `NEXT_PUBLIC_API_URL` + `/api/copilot/runtime`.
 */
const RUNTIME_URL =
  (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000') +
  '/api/copilot/runtime';

/**
 * Actions frontend enregistrées auprès de CopilotKit. Le LLM (via le runtime)
 * peut invoquer ces actions côté navigateur pour piloter l'UI du marchand.
 *
 * Première action de validation : `naviguerVersStock` — redirige le marchand
 * vers la page d'inventaire. Elle prouve la communication bout-en-bout entre le
 * widget de chat, le runtime backend et le navigateur.
 */
function CopilotFrontendActions() {
  const router = useRouter();

  useCopilotAction({
    name: 'naviguerVersStock',
    description:
      'Rediriger le marchand vers la page de gestion du stock / inventaire.',
    parameters: [],
    handler: async () => {
      router.push('/inventory');
      return 'Navigation vers la page Stock effectuée.';
    },
  });

  return null;
}

/**
 * `CopilotProvider` — enveloppe l'application avec le contexte CopilotKit et
 * monte le widget `<CopilotSidebar>` (interface conversationnelle marchand).
 *
 * Branché dans `DesktopLayout` pour les pages applicatives uniquement.
 */
export default function CopilotProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <CopilotKit runtimeUrl={RUNTIME_URL}>
      <CopilotFrontendActions />
      {children}
      <CopilotSidebar
        labels={{
          title: 'Copilot IA OpaysBiz',
          initial:
            'Bonjour 👋 Je suis votre Copilot IA. Demandez-moi de consulter le stock, lister les clients, ou enregistrer une vente.',
        }}
      />
    </CopilotKit>
  );
}
