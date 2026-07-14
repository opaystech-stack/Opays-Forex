/**
 * Point d'entrée de la couche domaine (logique pure, sans I/O).
 *
 * Feature: mobile-expo-rewrite
 */

export {
  type Money,
  type MoneyDirection,
  MIN_AMOUNT_MINOR,
  MAX_AMOUNT_MINOR,
  AMOUNT_MINOR_MIN,
  AMOUNT_MINOR_MAX,
  isValidAmount,
  isValidAmountMinor,
  isValidIso4217,
  addMoney,
  subMoney,
  mulMoney,
  formatAmountMinor,
} from './money';

export {
  type OtpChallenge,
  type OtpVerificationInput,
  type OtpDenialReason,
  type OtpDecision,
  OTP_CODE_LENGTH,
  OTP_MAX_AGE_MS,
  OTP_MAX_ATTEMPTS,
  isValidOtpFormat,
  decideOtpAccess,
} from './otp';

export {
  type Role,
  type AppFunction,
  ROLES,
  ALL_APP_FUNCTIONS,
  isRole,
  isAuthorized,
  isAuthorizedForActiveStore,
  rolesForActiveStore,
} from './rbac';

export {
  type Employee,
  type EmployeeDraft,
  type EmployeeField,
  type EmployeeValidation,
  type ValidatedEmployeeInput,
  EMPLOYEE_NAME_MAX_LENGTH,
  MISSING_NAME_MESSAGE,
  NAME_TOO_LONG_MESSAGE,
  MISSING_ROLES_MESSAGE,
  EMPTY_STORE_ID_MESSAGE,
  invalidRoleMessage,
  validateEmployeeInput,
} from './employee';

export {
  type Customer,
  type CustomerDraft,
  type CustomerField,
  type CustomerValidation,
  type ValidatedCustomerInput,
  type CustomerCreditEntry,
  CUSTOMER_NAME_MAX_LENGTH,
  MISSING_CUSTOMER_NAME_MESSAGE,
  CUSTOMER_NAME_TOO_LONG_MESSAGE,
  MixedCurrencyBalanceError,
  validateCustomerInput,
  customerBalanceDue,
  formatBalanceDueFr,
} from './customer';

export {
  type CreditKind,
  type Credit,
  type CreditDraft,
  type CreditField,
  type CreditValidation,
  type ValidatedCreditInput,
  MISSING_CREDIT_CUSTOMER_MESSAGE,
  INVALID_CREDIT_KIND_MESSAGE,
  INVALID_CREDIT_AMOUNT_MESSAGE,
  INVALID_CREDIT_CURRENCY_MESSAGE,
  REPAYMENT_EXCEEDS_BALANCE_MESSAGE,
  validateCreditInput,
} from './credit';

export {
  type Versioned,
  type ConflictKind,
  type ConflictStrategy,
  type ResponsableAlertReason,
  type ResponsableAlert,
  type ConflictResolution,
  mergeVersionedFields,
  resolveConflict,
} from './conflict';

export {
  type OnboardingFieldId,
  type OnboardingInput,
  type OnboardingData,
  type OnboardingFieldError,
  type OnboardingValidation,
  MAX_ONBOARDING_REQUIRED_FIELDS,
  MAX_ONBOARDING_SCREENS,
  MAX_COMMERCE_NAME_LENGTH,
  ONBOARDING_FIELD_LABELS_FR,
  isValidPhoneNumber,
  validateOnboarding,
} from './onboarding';

export {
  type Tier,
  type SubscriptionState,
  type GatedFeature,
  type GatingDecision,
  DEFAULT_FEATURE_REQUIREMENTS,
  maxStores,
  canAddStore,
  effectiveTier,
  reconcileSubscription,
  isFeatureAllowed,
  gateFeature,
  gateAddStore,
} from './gating';

export {
  type PriceTriplet,
  type PriceCheck,
  type PriceTripletError,
  type PriceTripletValidation,
  type SalePriceView,
  isValidPriceTriplet,
  validatePriceTriplet,
  toSaleView,
  defaultUnitPriceMinor,
  resolveUnitPriceMinor,
  checkNegotiatedPrice,
} from './price-policy';

export {
  type AuthorizationStatus,
  type PriceAuthorizationRequest,
  type NegotiatedLineState,
  type RequestReductionResult,
  type DecideReductionResult,
  type BlockedDraftLine,
  type DraftPartition,
  BLOCKED_BELOW_FLOOR_MESSAGE_FR,
  PENDING_AUTHORIZATION_MESSAGE_FR,
  REFUSED_AUTHORIZATION_MESSAGE_FR,
  NOT_PATRON_AUTHORIZATION_MESSAGE_FR,
  negotiationStatusForAuthorization,
  evaluateNegotiatedLine,
  requestPriceReduction,
  decidePriceReduction,
  partitionNegotiatedDraft,
} from './price-authorization';

export {
  type Invoice,
  type InvoiceLine,
  type InvoiceSaleInput,
  type InvoiceSaleLineInput,
  type ProductNameResolver,
  type InvoiceGenerationInput,
  type InvoiceGenerationResult,
  INVOICE_MAX_LINE_QTY,
  INVOICE_INCOMPLETE_MESSAGE_PREFIX,
  generateInvoice,
} from './invoice';

export {
  type ExpenseSource,
  type ExpenseCategory,
  type Expense,
  type ExpenseDraft,
  type ExpenseField,
  type ValidatedExpenseInput,
  type ExpenseValidation,
  type RecognizedExpenseFields,
  type ExpenseRecognitionResult,
  type ExpenseEntryResolution,
  DEFAULT_EXPENSE_CATEGORY_ID,
  DEFAULT_EXPENSE_CATEGORY_LABEL,
  INVALID_EXPENSE_AMOUNT_MESSAGE,
  INVALID_EXPENSE_CURRENCY_MESSAGE,
  VOICE_FALLBACK_MESSAGE,
  OCR_FALLBACK_MESSAGE,
  resolveExpenseCategoryId,
  validateExpenseInput,
  resolveExpenseEntry,
  expenseToMoney,
  sumExpensesByCurrency,
} from './expense';

export {
  type CashMovementByCurrency,
  type ProfitByCurrency,
  type ProfitabilityReport,
  type ProfitabilityReportInput,
  CASH_SECTION_LABEL_FR,
  PROFIT_SECTION_LABEL_FR,
  PROFITABILITY_LABELS_FR,
  MixedCurrencyProfitabilityError,
  sumMoneyByCurrency,
  netMarginByCurrency,
  profitabilityReport,
} from './profitability';

export {
  type OcrMimeType,
  type OcrStatus,
  type OcrFileInput,
  type ValidatedOcrFile,
  type OcrRejectReason,
  type OcrFileValidation,
  type OcrRetryOutcome,
  OCR_MIME_TYPES,
  OCR_STATUSES,
  MAX_OCR_FILE_BYTES,
  MAX_OCR_ATTEMPTS,
  OCR_RETRY_DELAY_MS,
  MISSING_URI_MESSAGE,
  INVALID_FORMAT_MESSAGE,
  FILE_TOO_LARGE_MESSAGE,
  isOcrMimeType,
  isOcrStatus,
  validateOcrFile,
  planOcrRetry,
} from './ocr';

export {
  type SupplyOrigin,
  type SupplyDraft,
  type SupplyField,
  type SupplyValidation,
  type ValidatedSupplyInput,
  SUPPLY_MIN_QTY,
  SUPPLY_MAX_QTY,
  SUPPLY_MIN_UNIT_COST_MINOR,
  SUPPLY_MAX_UNIT_COST_MINOR,
  MISSING_PRODUCT_MESSAGE,
  MISSING_ORIGIN_MESSAGE,
  AMBIGUOUS_ORIGIN_MESSAGE,
  INVALID_QTY_MESSAGE,
  INVALID_UNIT_COST_MESSAGE,
  INVALID_CURRENCY_MESSAGE,
  isValidSupplyQty,
  isValidSupplyUnitCost,
  validateSupplyInput,
} from './supply';

export {
  type DashboardActionId,
  type DashboardAction,
  type BusinessRole,
  type MenuPlusEntry,
  type DashboardInput,
  type DashboardView,
  DASHBOARD_ACTIONS,
  NO_RECOGNIZED_ROLE_MESSAGE_FR,
  businessRolesFor,
  derivePrimaryActions,
  deriveMenuPlus,
  deriveDashboard,
} from './dashboard';

export {
  type DraftKind,
  type DraftOperation,
  type RawRecognition,
  SALE_REQUIRED_FIELDS,
  EXPENSE_REQUIRED_FIELDS,
  VOICE_UNRECOGNIZED_PROMPT_FR,
  DRAFT_FIELD_LABELS_FR,
  missingFieldsPromptFr,
  missingRequiredFields,
  normalizeDraft,
  isPersistableDraft,
  buildDraftSummaryFr,
} from './voice';

export {
  type LocalNluRecognition,
  type SuggestCorrectionsOptions,
  DEFAULT_NLU_CONFIDENCE_THRESHOLD,
  MIN_CORRECTION_SUGGESTIONS,
  MAX_CORRECTION_SUGGESTIONS,
  FIELD_TO_COMPLETE_MARKER,
  recognizeLocally,
  parseLocalNlu,
  fieldsToComplete,
  lowConfidenceFields,
  levenshtein,
  proximityScore,
  suggestFieldCorrections,
  correctDraftField,
} from './nlu';
