import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';

import { AI_PROVIDER, AiProvider, UploadedFileLike } from '../ai/ai-provider';
import { AuthUser, Role } from '../common/auth/roles.enum';
import {
  Currency,
  formatMoney,
  SUPPORTED_CURRENCIES,
} from '../common/domain/money';
import { AuditLogService } from '../rag/audit-log.service';
import { ConfirmationLinkEntity } from '../rag/entities/confirmation-link.entity';
import {
  StockFeedDraftEntity,
  StockFeedDraftItem,
} from '../rag/entities/stock-feed-draft.entity';
import { StockService } from '../stock/stock.service';
import {
  WhatsAppProvider,
  WHATSAPP_PROVIDER,
} from '../notifications/whatsapp/whatsapp-provider';
import { StockFeedItemResolutionDto } from './dto/confirm-stock-feed.dto';

/** Paramètres de création d'un Brouillon_Alimentation depuis une image WhatsApp entrante. */
export interface CreateFromInboundParams {
  readonly tenantId: string;
  readonly storeId: string;
  /** Numéro de l'expéditeur (destinataire de la réponse WhatsApp). */
  readonly senderPhone: string;
  /** Image de facture téléchargée (R13.2) à soumettre au Service_OCR. */
  readonly image: UploadedFileLike;
}

/** Résultat d'une création de Brouillon_Alimentation + Lien_Confirmation. */
export interface CreateFromInboundResult {
  readonly draftId: string;
  /** Jeton du Lien_Confirmation — NE DOIT JAMAIS être journalisé. */
  readonly token: string;
  readonly itemCount: number;
}

/** Récapitulatif sûr d'un Brouillon_Alimentation (sans secret). */
export interface DraftSummary {
  readonly draftId: string;
  readonly storeId: string;
  readonly items: StockFeedDraftItem[];
  readonly used: boolean;
}

/** Résultat d'une confirmation aboutie : les Mouvement_Stock_IN créés. */
export interface StockInResult {
  readonly draftId: string;
  readonly movements: Array<{ productId: string; quantity: number; unitCostMinor: number }>;
}

/** Rôles autorisés à confirmer une entrée de stock (opération d'entrepôt). */
const AUTHORIZED_CONFIRMER_ROLES: ReadonlySet<Role> = new Set([
  Role.PROPRIETAIRE,
  Role.GESTIONNAIRE,
  Role.MAGASINIER,
]);

/**
 * `StockFeedConfirmationService` — Brouillon_Alimentation issu d'une Image_WhatsApp_Entrante et sa
 * confirmation à usage unique via Lien_Confirmation (R14).
 *
 * Flux :
 *  1. `createFromInbound` : image → `OcrProvider` (`AI_PROVIDER.ocrInvoice`) → Brouillon_Alimentation
 *     rattaché (tenant, store) (R14.1) ; émission d'une réponse WhatsApp récapitulant les
 *     Article_Extrait détectés + un Lien_Confirmation unique (R14.2, R14.3).
 *  2. `confirm` : confirmation par un Commercant autorisé du même Tenant → création des
 *     Mouvement_Stock_IN via `StockService` (type `IN`, `unitCostMinor` en `Money` requis ; R14.4,
 *     R14.6). USAGE UNIQUE strict : `usedAt` passe de `null` à une date AU PLUS UNE FOIS, via une
 *     transaction de « compare-and-set » ; toute confirmation ultérieure est refusée sans créer
 *     de mouvement en double (R14.5).
 *
 * Sécurité (CRITIQUE) : cloisonnement (tenant + store portés par le brouillon, le lien et les
 * mouvements) ; le `token` est opaque et n'est JAMAIS journalisé ; requêtes paramétrées uniquement.
 */
@Injectable()
export class StockFeedConfirmationService {
  constructor(
    @InjectRepository(StockFeedDraftEntity)
    private readonly drafts: Repository<StockFeedDraftEntity>,
    @InjectRepository(ConfirmationLinkEntity)
    private readonly links: Repository<ConfirmationLinkEntity>,
    @Inject(AI_PROVIDER)
    private readonly ai: AiProvider,
    private readonly stock: StockService,
    private readonly audit: AuditLogService,
    @Inject(WHATSAPP_PROVIDER)
    private readonly whatsapp: WhatsAppProvider,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Image facture → Brouillon_Alimentation (tenant, store) + réponse WhatsApp récap +
   * Lien_Confirmation unique (R14.1, R14.2, R14.3).
   */
  async createFromInbound(
    params: CreateFromInboundParams,
  ): Promise<CreateFromInboundResult> {
    const ocr = await this.ai.ocrInvoice(params.image);
    const currency = normalizeCurrency(ocr.currency);

    const items: StockFeedDraftItem[] = ocr.lines.map((line) => ({
      label: line.label,
      quantity: line.quantity,
      // Coût d'achat unitaire (Money, entier d'unités mineures) — jamais flottant (R14.6, R18.3).
      unitCostMinor: line.unitPriceMinor,
      currency,
      productId: null,
    }));

    const draft = await this.drafts.save(
      this.drafts.create({
        id: randomUUID(),
        tenantId: params.tenantId,
        storeId: params.storeId,
        source: 'WHATSAPP',
        items,
      }),
    );

    // Lien_Confirmation unique, opaque et aléatoire (R14.3). Token = aléa cryptographique.
    const token = randomUUID();
    await this.links.save(
      this.links.create({
        token,
        draftId: draft.id,
        tenantId: params.tenantId,
        storeId: params.storeId,
        usedAt: null,
      }),
    );

    // Réponse WhatsApp : récapitulatif + Lien_Confirmation (R14.2). Le token n'est jamais
    // journalisé ; il n'apparaît que dans le corps du message destiné à l'expéditeur.
    await this.whatsapp.send({
      to: params.senderPhone,
      body: buildRecapMessage(items, currency, token),
    });

    return { draftId: draft.id, token, itemCount: items.length };
  }

  /**
   * Récapitulatif d'un Brouillon_Alimentation à partir d'un Lien_Confirmation, cloisonné au Tenant
   * du Commercant (ouverture du lien, R14.4). Lève si le token est inconnu ou hors Tenant.
   */
  async getDraftByToken(token: string, actor: AuthUser): Promise<DraftSummary> {
    const link = await this.links.findOne({ where: { token } });
    if (!link) {
      throw new NotFoundException('Lien de confirmation introuvable ou expiré.');
    }
    if (actor.tenantId !== link.tenantId) {
      // Cloisonnement : aucune fuite vers un autre Tenant.
      throw new ForbiddenException("Lien de confirmation non autorisé pour ce compte.");
    }
    const draft = await this.drafts.findOne({ where: { id: link.draftId } });
    if (!draft) {
      throw new NotFoundException('Brouillon d\u2019alimentation introuvable.');
    }
    return {
      draftId: draft.id,
      storeId: draft.storeId,
      items: draft.items,
      used: link.usedAt != null,
    };
  }

  /**
   * Confirme un Lien_Confirmation par un Commercant autorisé → crée les Mouvement_Stock_IN (R14.4,
   * R14.6). USAGE UNIQUE (R14.5) : la première confirmation valide crée les mouvements ; toute
   * confirmation ultérieure est refusée (`ConflictException`) sans aucun doublon.
   *
   * `resolutions` (optionnel) : rapprochements appliqués aux Article_Extrait AVANT toute
   * consommation du lien — rattachement à un produit (`productId`) et/ou coût unitaire
   * (`unitCostMinor` en `Money`). Le flux WhatsApp entrant crée des articles sans `productId` ;
   * la résolution rend la confirmation utilisable de bout en bout sans rompre les invariants
   * (cloisonnement, usage unique, Money entier ≥ 0, autorisation, audit).
   */
  async confirm(
    token: string,
    actor: AuthUser,
    resolutions?: StockFeedItemResolutionDto[],
  ): Promise<StockInResult> {
    const link = await this.links.findOne({ where: { token } });
    if (!link) {
      throw new NotFoundException('Lien de confirmation introuvable ou expiré.');
    }

    // Autorisation : même Tenant ET rôle habilité (R14.4). Vérifiée AVANT toute consommation du
    // lien afin qu'une tentative non autorisée ne le verrouille jamais.
    if (actor.tenantId !== link.tenantId || !AUTHORIZED_CONFIRMER_ROLES.has(actor.role)) {
      throw new ForbiddenException(
        'Vous n\u2019\u00eates pas autoris\u00e9 \u00e0 confirmer cette alimentation de stock.',
      );
    }

    const draft = await this.drafts.findOne({ where: { id: link.draftId } });
    if (!draft) {
      throw new NotFoundException('Brouillon d\u2019alimentation introuvable.');
    }

    // Application des résolutions (rapprochement produit + unitCostMinor) AVANT consommation du
    // lien et AVANT la validation : un brouillon WhatsApp (productId null) devient confirmable.
    // Aucune écriture persistée tant que la validation n'est pas passée ; le lien reste intact en
    // cas d'erreur de résolution/validation (pas de consommation à usage unique).
    applyResolutions(draft.items, resolutions);

    // Validation AVANT consommation : chaque Article_Extrait exige un unitCostMinor (R14.6) et un
    // produit rattaché. Ainsi une erreur de validation ne « brûle » pas le lien à usage unique.
    for (const item of draft.items) {
      if (item.unitCostMinor == null || !Number.isInteger(item.unitCostMinor) || item.unitCostMinor < 0) {
        throw new BadRequestException(
          `Coût unitaire (unitCostMinor) requis et valide pour « ${item.label} » avant entrée en stock.`,
        );
      }
      if (!item.productId) {
        throw new BadRequestException(
          `Article « ${item.label} » non rattaché à un produit du catalogue : rapprochement requis.`,
        );
      }
    }

    // Compare-and-set atomique du verrou d'usage unique (R14.5). La transaction sérialise la
    // lecture+écriture de `usedAt` : un seul appelant peut le faire passer de null à une date.
    const claimed = await this.dataSource.transaction(async (manager) => {
      const current = await manager.findOne(ConfirmationLinkEntity, {
        where: { token },
      });
      if (!current || current.usedAt != null) {
        return false;
      }
      current.usedAt = new Date();
      await manager.save(current);
      return true;
    });

    if (!claimed) {
      // Déjà confirmé : refus sans créer de Mouvement_Stock_IN en double (R14.5).
      throw new ConflictException('Ce lien de confirmation a déjà été utilisé.');
    }

    // Création des Mouvement_Stock_IN via StockService (type IN, unitCostMinor requis ; R14.4).
    const movements: StockInResult['movements'] = [];
    for (const item of draft.items) {
      await this.stock.recordMovement(draft.tenantId, {
        productId: item.productId as string,
        storeId: draft.storeId,
        type: 'IN',
        quantity: item.quantity,
        unitCostMinor: item.unitCostMinor as number,
        reason: 'Alimentation WhatsApp',
      });
      movements.push({
        productId: item.productId as string,
        quantity: item.quantity,
        unitCostMinor: item.unitCostMinor as number,
      });
    }

    // Journal_Audit immuable : confirmation d'entrée de stock (R18.5).
    await this.audit.append({
      tenantId: draft.tenantId,
      actorId: actor.sub,
      action: 'STOCK_IN_CONFIRM',
      targetId: draft.id,
      scope: {
        tenantId: draft.tenantId,
        role: actor.role,
        activeStoreId: draft.storeId,
      },
    });

    return { draftId: draft.id, movements };
  }
}

/**
 * Applique les résolutions d'articles à un Brouillon_Alimentation, EN PLACE, avant validation.
 *
 * Chaque résolution cible un Article_Extrait par `index` (prioritaire) ou, à défaut, par `label`
 * (premier article portant ce libellé). Les champs `productId` et `unitCostMinor` fournis écrasent
 * ceux de l'article ; les champs absents laissent la valeur existante inchangée. Une cible
 * introuvable est rejetée (BadRequest) afin d'éviter toute résolution silencieusement ignorée.
 *
 * Aucune validation de cohérence finale ici (entier ≥ 0, productId présent) : la boucle de
 * validation appelante s'en charge AVANT le commit à usage unique, garantissant qu'un brouillon
 * encore incomplet ne consomme jamais le lien.
 */
export function applyResolutions(
  items: StockFeedDraftItem[],
  resolutions?: StockFeedItemResolutionDto[],
): void {
  if (!resolutions || resolutions.length === 0) {
    return;
  }
  for (const resolution of resolutions) {
    const target = resolveTarget(items, resolution);
    if (!target) {
      throw new BadRequestException(
        'Résolution invalide : aucun article correspondant dans le brouillon (index ou libellé).',
      );
    }
    if (resolution.productId !== undefined) {
      target.productId = resolution.productId;
    }
    if (resolution.unitCostMinor !== undefined) {
      target.unitCostMinor = resolution.unitCostMinor;
    }
  }
}

/** Localise l'Article_Extrait ciblé par une résolution : `index` prioritaire, sinon `label`. */
function resolveTarget(
  items: StockFeedDraftItem[],
  resolution: StockFeedItemResolutionDto,
): StockFeedDraftItem | undefined {
  if (resolution.index != null) {
    return resolution.index >= 0 && resolution.index < items.length
      ? items[resolution.index]
      : undefined;
  }
  if (resolution.label != null) {
    return items.find((it) => it.label === resolution.label);
  }
  return undefined;
}

/** Normalise une devise OCR en `Currency` supportée (repli USD si inconnue). */
export function normalizeCurrency(currency: string | null | undefined): Currency {
  const upper = (currency ?? '').trim().toUpperCase();
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(upper)
    ? (upper as Currency)
    : 'USD';
}

/**
 * Construit le message WhatsApp récapitulatif (R14.2) : liste des Article_Extrait détectés + le
 * Lien_Confirmation. Libellés en français. Le token est inclus uniquement dans l'URL destinée à
 * l'expéditeur (jamais journalisé par ailleurs).
 */
export function buildRecapMessage(
  items: StockFeedDraftItem[],
  currency: Currency,
  token: string,
): string {
  const baseUrl = (process.env.PUBLIC_BASE_URL ?? 'https://app.opays.io').replace(/\/+$/, '');
  const lines = items.map((it) => {
    const cost =
      it.unitCostMinor == null ? '—' : formatMoney(it.unitCostMinor, currency);
    return `• ${it.label} × ${it.quantity} (coût unitaire : ${cost})`;
  });
  const header =
    items.length > 0
      ? `Facture reçue : ${items.length} article(s) détecté(s).`
      : 'Facture reçue : aucun article détecté.';
  const confirmUrl = `${baseUrl}/stock-feed/confirm/${token}`;
  return [
    header,
    ...lines,
    '',
    `Confirmez l'entrée en stock : ${confirmUrl}`,
  ].join('\n');
}
