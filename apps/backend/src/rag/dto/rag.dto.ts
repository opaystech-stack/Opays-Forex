import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Type de Requete_IA adressée à `POST /rag/ask`.
 * - `document` → RAG_Vectoriel (recherche sémantique sur les Document_Entreprise) ; gaté
 *   `rag_vectoriel`.
 * - `data` → RAG_Structurel (NL → SQL paramétré sur la Boutique_Active) ; gaté `ai_assistant`.
 */
export const RAG_ASK_TYPES = ['document', 'data'] as const;
export type RagAskType = (typeof RAG_ASK_TYPES)[number];

/**
 * Corps de `POST /rag/ask`. Validation stricte (class-validator) : aucune valeur non typée n'est
 * acceptée. `tenantId` n'est JAMAIS pris en compte pour le cloisonnement (dérivé du JWT) ; s'il est
 * fourni et diffère du Tenant authentifié, la garde le rejette (fail-closed).
 */
export class RagAskDto {
  /** Question en langage naturel (vocale transcrite ou texte). */
  @IsString()
  @MinLength(1, { message: 'La question ne peut pas être vide.' })
  @MaxLength(2000, { message: 'La question est trop longue (max 2000 caractères).' })
  question!: string;

  /** Nature de la requête : documentaire (`document`) ou métier (`data`). */
  @IsIn(RAG_ASK_TYPES, {
    message: "Le type de requête doit être 'document' ou 'data'.",
  })
  type!: RagAskType;

  /** Boutique_Active ciblée (optionnel) ; validée contre le périmètre autorisé. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  storeId?: string;

  /** Demande de réponse consolidée multi-boutiques (réservée au Patron). */
  @IsOptional()
  @IsBoolean()
  consolidated?: boolean;
}

/**
 * Métadonnées optionnelles d'un import de Document_Entreprise (`POST /rag/documents`).
 * Le fichier lui-même est transmis en multipart (`file`). `storeId` peut aussi être fourni en
 * query string puisque le corps multipart n'est pas disponible au moment de la garde.
 */
export class RagDocumentUploadDto {
  /** Boutique_Active ciblée (optionnel) ; validée contre le périmètre autorisé. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  storeId?: string;
}
