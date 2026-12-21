export type PrimaryComplexCode = 'GODEOK_CENTRAL_IPARK' | 'GODEOK_XI_REFERENCE' | 'OLYMPIC_PARK_FOREON';
export type BenchmarkComplexCode = 'HELIO_CITY' | 'JAMSIL_LE_EL' | 'JAMSIL_RAEMIAN_IPARK';

export type DataSource = 'MOLIT_OFFICIAL' | 'NAVER_LOCAL_BRIDGE' | 'PARSED_ASKING' | 'FIELD_VISIT';
export type OccupancyStatus = 'VACANT' | 'MOVE_OUT_AGREED' | 'TENANT_BLOCKED';
export type InterestType = 'PERIODIC_5Y' | 'MIXED_5Y' | 'VARIABLE';
export type CreditRepaymentType = 'AMORTIZED_5Y' | 'INTEREST_ONLY';
export type BorrowerStrategyType = 'HUSBAND_SOLO' | 'WIFE_SOLO' | 'COUPLE_COMBINED';
export type AffordabilityVerdict = 'PASS' | 'CONDITIONAL' | 'FAIL';
export type PolicyDomain = 'LOAN_DSR' | 'CGT_ACQ_TAX' | 'HOLDING_TAX' | 'LAND_PERMIT' | 'STOCK_TAX';
export type PolicyImpact = 'HIGH' | 'MEDIUM' | 'LOW';
export type SyncHealthStatus =
  | 'OK'
  | 'PENDING'
  | 'KEY_PENDING'
  | 'AUTH_REQUIRED'
  | 'BLOCKED_403_429'
  | 'STALE'
  | 'ERROR';

export interface RuleConfig {
  version: string;
  effectiveDate: string;
  highValueHouseThresholdManwon: number;
  stressBaseRatePct: number;
  dsrBankLimitPct: number;
  highRiskWeightLoanThresholdManwon: number;
  highRiskWeightDsrThresholdPct: number;
  creditLoanPurchaseRestrictionManwon: number;
  tempTwoHouseDisposalYearsRegulated: number;
  comprehensiveTaxFairMarketRatioPct: number;
  comprehensiveTaxSingleResideDeductionManwon: number;
  comprehensiveTaxSingleNonResideDeductionManwon: number;
  comprehensiveTaxJointPerPersonDeductionManwon: number;
  comprehensiveTaxCreditCapManwon: number;
  lthdCapPerHousehold: boolean;
  enableLongResideBasicDeductionSpecial: boolean;
  defaultRegistrationFeeRatePct: number;
  includeBrokerageVat: boolean;
  updatedAt: string;
  updatedByLabel: string;
}

export interface AssetProfile {
  godeokBaselineSellManwon: number;
  existingMortgageManwon: number;
  houseAcquisitionManwon: number;
  houseHoldYears: number;
  houseResideYears: number;
  plannedSellYear: 2027 | 2028 | 2029;
  jointOwnershipRatio: [number, number];
  cashManwon: number;
  overseasStockEvalManwon: number;
  overseasStockCostManwon: number;
  overseasStockSplitAccounts: boolean;
  overseasStockSplitYears: boolean;
  husbandIncomeManwon: number;
  wifeIncomeManwon: number;
  husbandPlannedCreditManwon: number;
  wifePlannedCreditManwon: number;
  customSellBrokerageRatePct: number | null;
  customBuyBrokerageRatePct: number | null;
  registrationReserveManwon: number | null;
  movingAndStorageManwon: number;
  interiorReserve59Manwon: number;
  interiorReserve84Manwon: number;
  foreon59PublicPriceManwon: number;
  foreon84PublicPriceManwon: number;
  holdingTaxCreditRatePct: number;
  updatedAt: string;
  updatedByLabel: string;
}

export interface LoanSimulationConfig {
  mortgageRatePct: number;
  interestType: InterestType;
  creditRatePct: number;
  creditType: CreditRepaymentType;
}

export interface PriceHistoryEntry {
  priceManwon: number;
  observedAtKst: string;
}

export interface ListingItem {
  id: string;
  externalId?: string;
  complex: PrimaryComplexCode;
  dataSource: DataSource;
  building: string;
  areaM2: number;
  typeLabel?: string;
  floorInfo: string;
  dealOrAskingDate?: string;
  priceManwon: number;
  kbAssessedPriceManwon: number;
  occupancyStatus: OccupancyStatus;
  isActive: boolean;
  priceHistory: PriceHistoryEntry[];
  sourceUrl?: string;
  firstSeenAtKst: string;
  observedAtKst: string;
  notes: string;
  rating: 1 | 2 | 3 | 4 | 5;
}

export interface BenchmarkPriceItem {
  complex: BenchmarkComplexCode;
  label: string;
  areaM2: number;
  askingPriceManwon: number;
  recentDealManwon: number;
  updatedAtKst: string;
  memo: string;
}

export interface PermitDocItem {
  id: string;
  title: string;
  issuer: string;
  owner: 'SPOUSE_A' | 'SPOUSE_B' | 'JOINT';
  prepared: boolean;
  issuedDate: string | null;
  memo: string;
}

export interface MovingBudgetItem {
  id: string;
  category: 'MOVING' | 'STORAGE' | 'TEMP_STAY' | 'INTERIOR_59' | 'INTERIOR_84' | 'ETC';
  title: string;
  vendor: string;
  estimatedManwon: number;
  depositPaidManwon: number;
  memo: string;
}

export interface StockTrancheItem {
  id: string;
  owner: 'SPOUSE_A' | 'SPOUSE_B';
  sellYear: number;
  tickerOrAccount: string;
  plannedEvalManwon: number;
  costBasisManwon: number;
  executed: boolean;
  fxConverted: boolean;
  memo: string;
}

export interface StockScheduleState {
  taxReserveAccountName: string;
  taxReserveConfirmedManwon: number;
  tranches: StockTrancheItem[];
}

export interface BankConsultLogItem {
  id: string;
  consultDate: string;
  bankAndBranch: string;
  counselorName: string;
  quotedRatePct: number;
  interestType: InterestType;
  combinedIncomeAllowed: boolean;
  prepaymentFeeNote: string;
  disposalConditionMonths: number;
  memo: string;
}

export interface TimelineDates {
  godeokPermitDate: string | null;
  godeokClosingDate: string | null;
  foreonPermitDate: string | null;
  foreonClosingDate: string | null;
}

export interface AppStatePayload {
  assetProfile: AssetProfile;
  loanConfig: LoanSimulationConfig;
  timelineDates: TimelineDates;
  benchmarkPrices: BenchmarkPriceItem[];
  docBoard: PermitDocItem[];
  movingBudgetSheet: MovingBudgetItem[];
  stockSchedule: StockScheduleState;
  bankConsultLogs: BankConsultLogItem[];
}

export interface AppStateRecord extends AppStatePayload {
  revision: number;
  updatedAt: string;
  updatedByLabel: string;
}

export interface DeltaBriefingSummary {
  sinceKst: string;
  newListingsCount: number;
  priceDropCount: number;
  soldOrRemovedCount: number;
  newRealDealsCount: number;
  unreadHighPolicyCount: number;
  godeok74LatestDealManwon: number | null;
  godeok74LowestAskingManwon: number | null;
  foreon59LowestLiveInManwon: number | null;
  foreon84LowestLiveInManwon: number | null;
  headlines: string[];
}

export interface PolicyAlert {
  id: string;
  agency: 'FSC' | 'MOEF' | 'MOLIT' | 'SEOUL_GANGDONG' | 'KFB';
  title: string;
  publishedAtKst: string;
  effectiveDate?: string;
  domain: PolicyDomain;
  impact: PolicyImpact;
  summaryBullets: string[];
  scenarioImpactNote: string;
  sourceUrl: string;
  suggestedRulePatch?: Partial<RuleConfig>;
  appliedVersion?: string;
  acknowledgedHashes: string[];
}

export interface ChecklistItem {
  id: string;
  phase: number;
  title: string;
  owner: 'SPOUSE_A' | 'SPOUSE_B' | 'JOINT';
  completed: boolean;
  dueDate?: string;
  memo: string;
  updatedAt: string;
  updatedByLabel: string;
}

export interface SyncStatusItem {
  source: 'MOLIT_VM' | 'NAVER_PC' | 'POLICY_VM' | 'BACKUP_VM';
  status: SyncHealthStatus;
  lastSyncAtKst: string;
  message: string;
  itemCount: number;
}

export interface ActivityLogItem {
  id: number;
  actorLabel: string;
  actionType: string;
  summary: string;
  createdAtKst: string;
}

export interface ListingIngestInput {
  id: string;
  externalId?: string;
  building: string;
  areaM2: number;
  typeLabel?: string;
  floorInfo: string;
  dealOrAskingDate?: string;
  priceManwon: number;
  kbAssessedPriceManwon?: number;
  occupancyStatus: OccupancyStatus;
  isActive?: boolean;
  sourceUrl?: string;
  notes?: string;
}

export type PolicyAlertInput = Omit<PolicyAlert, 'appliedVersion' | 'acknowledgedHashes'>;

export interface FullDatabaseDump {
  appState: AppStateRecord;
  ruleConfigs: Array<RuleConfig & { isCurrent: boolean }>;
  listings: ListingItem[];
  policyAlerts: PolicyAlert[];
  checklist: ChecklistItem[];
  syncStatus: SyncStatusItem[];
  activityLog: ActivityLogItem[];
}

export interface ApiErrorResponse {
  error:
    | 'UNAUTHORIZED'
    | 'FORBIDDEN_ACCOUNT'
    | 'BAD_REQUEST'
    | 'NOT_FOUND'
    | 'REVISION_CONFLICT'
    | 'INTERNAL_ERROR';
  message: string;
  currentRevision?: number;
  appState?: AppStateRecord;
}

export interface CurrentUserInfo {
  spouseCode: 'SPOUSE_A' | 'SPOUSE_B';
  displayLabel: string;
  userHash: string;
}

export interface BootstrapResponse {
  currentUser: CurrentUserInfo;
  appState: AppStateRecord;
  ruleConfig: RuleConfig;
  ruleHistory: RuleConfig[];
  listings: ListingItem[];
  policyAlerts: PolicyAlert[];
  checklist: ChecklistItem[];
  syncStatus: SyncStatusItem[];
  activityLog: ActivityLogItem[];
  deltaBriefing: DeltaBriefingSummary;
}
