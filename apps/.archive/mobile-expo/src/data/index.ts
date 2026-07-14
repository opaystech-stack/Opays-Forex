// Point d'entrée de la couche Data (offline-first).
//
// Feature: mobile-expo-rewrite.
//
// Exporte l'abstraction `LocalDatabase` et ses deux implémentations :
//   - `ExpoSqliteLocalDatabase` : production (Expo_SQLite + SQLCipher + Drizzle).
//   - `InMemoryLocalDatabase`   : tests (sql.js en mémoire + Drizzle).

export {
  assertValidEncryptionKey,
  ENCRYPTION_KEY_HEX_LENGTH,
  type LocalDatabase,
  type ParameterizedQuery,
  type SqlBindValue,
  type SqlRow,
  type SqlRunResult,
  type Transaction,
} from './local-database';

export { type Migration, MIGRATIONS, runMigrations } from './migrations';
export { ExpoSqliteLocalDatabase } from './expo-sqlite-database';
export { InMemoryLocalDatabase, type SqlJsInitFn } from './in-memory-database';
export {
  enqueueSyncEntry,
  MAX_SYNC_ATTEMPTS,
  readSyncQueue,
  SqliteSyncEnqueuer,
  SYNC_ENTITY_KINDS,
  SYNC_QUEUE_TABLE,
  SYNC_STATUSES,
  type Clock,
  type SyncQueueEntry,
  type SyncStatus,
} from './sync-queue';
export {
  backoffDelayMs,
  INITIAL_BACKOFF_MS,
  prioritizeForUpload,
  SyncEngine,
  syncPriority,
  SyncTrigger,
  type BackgroundSyncScheduler,
  type Compressor,
  type NetworkMonitor,
  type NetworkState,
  type RemoteUpdate,
  type RemoteUpdateApplier,
  type Scheduler,
  type SyncAlertSink,
  type SyncBackend,
  type SyncEngineOptions,
  type SyncErrorAlert,
  type SyncErrorRef,
  type SyncReport,
  type UploadBatch,
  type UploadConfirmation,
} from './sync-engine';
export {
  AUDIT_LOG_TABLE,
  BaseRepository,
  CrossTenantAccessError,
  SqliteAuditLogWriter,
  tenantStoreIndexDdl,
  writeAuditEntry,
  type AuditLogEntry,
  type AuditLogWriter,
  type AuditOutcome,
  type IdFactory,
  type PendingSyncWrite,
  type Repository,
  type RepositoryDefinition,
  type RepositoryOptions,
  type SyncEnqueuer,
  type SyncEntityKind,
  type TenantContext,
  type TenantScoped,
} from './repository';
export {
  RbacGuard,
  RbacDeniedError,
  type RbacGuardOptions,
} from './rbac-guard';
export {
  ActiveStoreService,
  ACTIVE_STORE_RELOAD_BUDGET_MS,
  INVALID_STORE_NAME_MESSAGE,
  NOT_PATRON_STORE_MESSAGE,
  STORE_NAME_MAX_LENGTH,
  STORE_NOT_FOUND_MESSAGE,
  STORE_TABLE,
  type ActiveStoreReload,
  type ActiveStoreServiceOptions,
  type AddStoreResult,
  type ReloadableRepository,
  type StoredStore,
  type SwitchActiveStoreResult,
} from './active-store';
export {
  EmployeeService,
  EMPLOYEE_DEF,
  EMPLOYEE_TABLE,
  EMPLOYEE_NOT_FOUND_MESSAGE,
  NOT_PATRON_MESSAGE,
  type EmployeeMutationResult,
  type EmployeeServiceOptions,
  type StoredEmployee,
} from './employee-service';
export {
  CustomerService,
  CUSTOMER_DEF,
  CUSTOMER_TABLE,
  CUSTOMER_NOT_FOUND_MESSAGE,
  type CustomerMutationResult,
  type CustomerServiceOptions,
  type StoredCustomer,
} from './customer-service';
export {
  CreditService,
  CREDIT_DEF,
  CREDIT_TABLE,
  type CreditMutationResult,
  type CreditServiceOptions,
  type StoredCredit,
} from './credit-service';
export {
  ExpenseService,
  EXPENSE_DEF,
  EXPENSE_CATEGORY_DEF,
  EXPENSE_TABLE,
  EXPENSE_CATEGORY_TABLE,
  type ExpenseMutationResult,
  type ExpenseEntryOutcome,
  type ExpenseQuery,
  type ExpenseServiceOptions,
  type StoredExpense,
  type StoredExpenseCategory,
} from './expense-service';
export {
  SaleService,
  SALE_TABLE,
  STOCK_MOVEMENT_TABLE,
  PRODUCT_TABLE,
  SALE_LOCAL_PERSIST_BUDGET_MS,
  SALE_STOCK_MOVEMENT_REASON,
  type ConfirmSaleResult,
  type ConfirmNegotiatedSaleResult,
  type SaleServiceOptions,
  type StoredSale,
  type StockAlert,
  type StockAlertSink,
  type StockShortfall,
} from './sale-service';
export {
  PriceAuthorizationService,
  PRICE_AUTHORIZATION_REQUEST_TABLE,
  PRICE_AUTH_UNKNOWN_PRODUCT_MESSAGE,
  PRICE_AUTH_REQUEST_NOT_FOUND_MESSAGE,
  type StoredPriceAuthorizationRequest,
  type RequestReductionInput,
  type RequestReductionOutcome,
  type DecideReductionOutcome,
  type PriceAuthorizationServiceOptions,
} from './price-authorization-service';
export {
  SupplyService,
  SUPPLY_TABLE,
  SUPPLY_LOCAL_PERSIST_BUDGET_MS,
  SUPPLY_STOCK_MOVEMENT_REASON,
  SUPPLY_UNKNOWN_PRODUCT_MESSAGE,
  type RecordSupplyResult,
  type SupplyServiceOptions,
  type StoredSupply,
} from './supply-service';
export {
  OcrQueueService,
  OCR_QUEUE_TABLE,
  OCR_SUBMISSION_CANCELLED_MESSAGE,
  OCR_PROCESSING_FAILED_MESSAGE,
  type StoredOcrEntry,
  type OcrResult,
  type OcrProvider,
  type OcrFileSource,
  type OcrFailureNotifier,
  type OcrQueueServiceOptions,
  type OcrSubmitRejectReason,
  type OcrSubmitResult,
  type OcrProcessOutcome,
} from './ocr-queue';
export * as schema from './schema';
export {
  type AuthTokens,
  type SecureTokenStore,
  RedactableAuthTokens,
  TOKEN_REDACTION_MARKER,
  ExpoSecureTokenStore,
  InMemorySecureTokenStore,
} from './secure-token-store';
export {
  type AuthResult,
  type AuthFailureReason,
  type OtpAuthAttempt,
  AuthService,
  OTP_VERIFICATION_ERROR_FR,
  SECURE_STORE_ERROR_FR,
} from './auth-service';
export {
  type RagResult,
  type SemanticQueryRequest,
  type SemanticQueryTransport,
  type SemanticQueryClient,
  type SemanticQueryFailureReason,
  type HttpSemanticQueryClientOptions,
  type KnowledgeBaseDocument,
  type KnowledgeBaseEnrichRequest,
  type KnowledgeBaseTransport,
  type KnowledgeBaseClient,
  SemanticQueryError,
  HttpSemanticQueryClient,
  HttpKnowledgeBaseClient,
  SEMANTIC_QUERY_TIMEOUT_MS,
  SEMANTIC_QUERY_TIMEOUT_MESSAGE_FR,
  SEMANTIC_QUERY_UNAVAILABLE_MESSAGE_FR,
} from './semantic-query-client';
export {
  type FetchLike,
  type FetchSemanticQueryTransportOptions,
  FetchSemanticQueryTransport,
  SEMANTIC_QUERY_PATH,
} from './fetch-semantic-query-transport';
export {
  type ShareFailureReason,
  type ShareResult,
  type WhatsAppProvider,
  type ShareInvoiceOutcome,
  InvoiceSharingService,
  defaultShareFailureMessageFr,
  WHATSAPP_APP_UNAVAILABLE_MESSAGE_FR,
  WHATSAPP_SHARE_CANCELLED_MESSAGE_FR,
  WHATSAPP_PROVIDER_UNAVAILABLE_MESSAGE_FR,
} from './whatsapp-provider';
export {
  VoiceGatekeeper,
  VOICE_WRITE_FAILURE_MESSAGE_FR,
  type CommitResult,
  type DraftRecognizer,
  type DraftSource,
  type SttProvider,
  type TtsProvider,
  type VoiceGatekeeperOptions,
} from './voice-gatekeeper';
export {
  ResilientDraftRecognizer,
  LatencyBudgetExceededError,
  NETWORK_LATENCY_FALLBACK_MS,
  FORBIDDEN_CONNECTION_REQUIRED_MESSAGE_FR,
  decideRecognitionSource,
  type BackendDraftRecognizer,
  type RecognitionProbe,
  type ResilientDraftRecognizerOptions,
  type RoutedRecognition,
  type SourceDecision,
  type SourceReason,
} from './local-nlu-recognizer';
