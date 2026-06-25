# OpaysBiz — Offline-first (toujours appliqué)

## Principe absolu
Le **téléphone est la source de vérité primaire**. Toutes les opérations (ventes, stock,
dépenses, clients) s'enregistrent D'ABORD en local, instantanément. L'utilisateur ne doit
JAMAIS voir d'écran de chargement réseau ni de message « connexion requise ». La
synchronisation avec le cloud est totalement transparente et opportuniste.

## Architecture
- **Persistance locale** : Expo SQLite + Drizzle ORM (chiffrée SQLCipher), contenant l'intégralité des
  données du commerçant (pas de limite), indexée pour des requêtes instantanées.
- **File d'attente de sync** : toutes les modifications locales sont mises en file (pending
  sync queue) avec persistance.
- **Sync bidirectionnelle** : à la détection réseau → upload des modifs locales d'abord, puis
  download des mises à jour serveur. Batching + compression (Gzip) pour économiser la data.
- **Barrière data** : option « sync uniquement sur WiFi » configurable.
- **Priorisation** : ventes et mouvements de stock prioritaires sur les rapports.
- **Indicateur** : statut de sync visible mais non bloquant.

## Résolution de conflits (règles métier)
| Type de donnée | Stratégie |
|----------------|-----------|
| Ventes | Conserver les deux (deux ventes simultanées = deux ventes) |
| Stock (ajustement) | Last-write-wins + alerte au responsable |
| Fiches produit | Merge des champs modifiés |
| Crédits clients | Conserver les deux + alerte |

## Contraintes RDC à toujours respecter
- Connexion intermittente et coûteuse → minimiser la consommation data.
- Coupures électriques quotidiennes → minimiser la consommation batterie.
- IA locale légère pour le offline : Whisper tiny/base, LLM quantisé 4-bit pour requêtes simples.

## Tests obligatoires
- Couverture élevée sur la couche sync et chaque scénario de conflit.
- Test d'intégration sync offline → online (ex. 1000 transactions < 30s sur 3G).
- Aucune fonctionnalité MVP ne doit dépendre d'une connexion permanente.
