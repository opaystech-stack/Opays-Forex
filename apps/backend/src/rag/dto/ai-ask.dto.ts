import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Corps de `POST /ai/ask` — Barre_Recherche_Unique de l'assistant (R11, R12).
 *
 * Aucune indication de source : contrairement à `RagAskDto`, ce DTO **ne comporte pas** de champ
 * `type` (« document »/« data »). Le Routeur_Semantique décide seul de la source (R11.2, R11.3,
 * R12.1). `tenantId` n'est JAMAIS accepté : le Cloisonnement est dérivé du JWT côté serveur.
 */
export class AiAskDto {
  /** Requete_IA en langage naturel (vocale transcrite ou texte). */
  @IsString()
  @MinLength(1, { message: 'La question ne peut pas être vide.' })
  @MaxLength(2000, { message: 'La question est trop longue (max 2000 caractères).' })
  question!: string;

  /** Boutique_Active ciblée (optionnel) ; validée contre le périmètre autorisé par la garde. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  storeId?: string;

  /** Demande de réponse consolidée multi-boutiques (réservée au Patron). */
  @IsOptional()
  @IsBoolean()
  consolidated?: boolean;
}
