import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { RULE_SOURCE_MATRIX } from '../engine/taxAndLoanEngine';
import type {
  CurrentUserInfo,
  PolicyAlert,
  PolicyDomain,
  PolicyImpact,
  RuleConfig,
} from '../types/domain';
import { formatKstShort, sanitizeExternalUrl } from '../utils/format';
import { SheetDialog } from './shared/SheetDialog';

interface PolicyRadarSheetProps {
  open: boolean;
  onClose: () => void;
  currentUser: CurrentUserInfo;
  ruleConfig: RuleConfig;
  ruleHistory: RuleConfig[];
  policyAlerts: PolicyAlert[];
  isOfflineReadOnly: boolean;
  onAckAlert: (alertId: string) => Promise<void>;
  onAckAllAlerts: () => Promise<void>;
  onApplyRuleConfig: (payload: {
    alertId?: string;
    nextVersion: string;
    patch: Partial<RuleConfig>;
  }) => Promise<void>;
}

const AGENCY_LABEL: Record<PolicyAlert['agency'], string> = {
  FSC: '금융위',
  MOEF: '재정경제부',
  MOLIT: '국토부',
  SEOUL_GANGDONG: '강동구청',
  KFB: '은행연합회',
};

const DOMAIN_LABEL: Record<PolicyDomain, string> = {
  LOAN_DSR: '대출·DSR',
  CGT_ACQ_TAX: '양도·취득세',
  HOLDING_TAX: '보유·종부세',
  LAND_PERMIT: '토지거래허가',
  STOCK_TAX: '해외주식 세금',
};

const IMPACT_META: Record<PolicyImpact, { label: string; colorVar: string }> = {
  HIGH: { label: '영향 높음', colorVar: 'var(--apple-red-text)' },
  MEDIUM: { label: '영향 보통', colorVar: 'var(--apple-orange-text)' },
  LOW: { label: '영향 낮음', colorVar: 'var(--apple-label-tertiary)' },
};

const RULE_FIELD_LABELS: Partial<Record<keyof RuleConfig, string>> = {
  effectiveDate: '시행 기준일',
  highValueHouseThresholdManwon: '고가주택 기준 (만원)',
  stressBaseRatePct: '스트레스 금리 (%p)',
  dsrBankLimitPct: '은행권 DSR 한도 (%)',
  highRiskWeightLoanThresholdManwon: '고위험 주담대 기준 (만원)',
  highRiskWeightDsrThresholdPct: '고위험 DSR 기준 (%)',
  creditLoanPurchaseRestrictionManwon: '신용대출 매수제한 (만원)',
  tempTwoHouseDisposalYearsRegulated: '일시적 2주택 처분기한 (년)',
  comprehensiveTaxFairMarketRatioPct: '종부세 공정시장비율 (%)',
  comprehensiveTaxSingleResideDeductionManwon: '1주택 실거주 공제 (만원)',
  comprehensiveTaxSingleNonResideDeductionManwon: '1주택 비거주 공제 (만원)',
  comprehensiveTaxJointPerPersonDeductionManwon: '공동명의 인별 공제 (만원)',
  comprehensiveTaxCreditCapManwon: '종부세 세액공제 한도 (만원)',
  lthdCapPerHousehold: '장특공 세대별 한도 적용',
  enableLongResideBasicDeductionSpecial: '양도 기본공제 특례',
  defaultRegistrationFeeRatePct: '기본 등기비율 (%)',
  includeBrokerageVat: '중개보수 부가세 포함',
};

function formatRuleValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? '적용' : '미적용';
  if (typeof value === 'number') return value.toLocaleString();
  if (typeof value === 'string') return value;
  return '—';
}

function buildNextRuleVersion(currentVersion: string): string {
  const match = /^(.*-V)(\d+)$/i.exec(currentVersion);
  if (match) {
    return `${match[1]}${Number(match[2]) + 1}`;
  }
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `${currentVersion}-${today}`;
}

export function PolicyRadarSheet({
  open,
  onClose,
  currentUser,
  ruleConfig,
  ruleHistory,
  policyAlerts,
  isOfflineReadOnly,
  onAckAlert,
  onAckAllAlerts,
  onApplyRuleConfig,
}: PolicyRadarSheetProps) {
  const [activeTab, setActiveTab] = useState<'alerts' | 'rules'>('alerts');
  const [impactFilter, setImpactFilter] = useState<'ALL' | PolicyImpact>('ALL');
  const [domainFilter, setDomainFilter] = useState<'ALL' | PolicyDomain>('ALL');
  const [ackingId, setAckingId] = useState<string | null>(null);
  const [ackingAll, setAckingAll] = useState(false);

  const [pendingPatch, setPendingPatch] = useState<{
    alertId?: string;
    title: string;
    nextVersion: string;
    patch: Partial<RuleConfig>;
  } | null>(null);
  const [applyingRule, setApplyingRule] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const filteredAlerts = useMemo(() => {
    return policyAlerts.filter((alert) => {
      if (impactFilter !== 'ALL' && alert.impact !== impactFilter) return false;
      if (domainFilter !== 'ALL' && alert.domain !== domainFilter) return false;
      return true;
    });
  }, [policyAlerts, impactFilter, domainFilter]);

  const unreadCount = useMemo(
    () =>
      policyAlerts.filter((a) => !a.acknowledgedHashes.includes(currentUser.userHash)).length,
    [policyAlerts, currentUser.userHash]
  );

  const handleAck = async (id: string) => {
    setAckingId(id);
    try {
      await onAckAlert(id);
    } finally {
      setAckingId(null);
    }
  };

  const handleAckAll = async () => {
    setAckingAll(true);
    try {
      await onAckAllAlerts();
    } finally {
      setAckingAll(false);
    }
  };

  const handleConfirmApplyRule = async () => {
    if (!pendingPatch) return;
    setApplyingRule(true);
    try {
      await onApplyRuleConfig({
        alertId: pendingPatch.alertId,
        nextVersion: pendingPatch.nextVersion,
        patch: pendingPatch.patch,
      });
      setPendingPatch(null);
    } finally {
      setApplyingRule(false);
    }
  };

  const buildDiffFromVersion = (target: RuleConfig): Partial<RuleConfig> => {
    const keys = Object.keys(RULE_FIELD_LABELS) as Array<keyof RuleConfig>;
    const diff: Partial<RuleConfig> = {};
    for (const k of keys) {
      if (target[k] !== ruleConfig[k]) {
        (diff as Record<string, unknown>)[k] = target[k];
      }
    }
    return diff;
  };

  const pendingDiffKeys = pendingPatch
    ? (Object.keys(pendingPatch.patch) as Array<keyof RuleConfig>).filter(
        (k) => k in RULE_FIELD_LABELS
      )
    : [];

  return (
    <SheetDialog open={open} title="정책·세법" onClose={onClose} fullHeight>
      <div className="flex flex-col gap-4 pb-6">
        {/* Top segment */}
        <div
          role="tablist"
          aria-label="정책 레이더 보기"
          className="grid grid-cols-2 gap-1 rounded-[0.6875rem] p-[3px]"
          style={{ background: 'var(--apple-bg-tertiary)' }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'alerts'}
            onClick={() => setActiveTab('alerts')}
            className="apple-pressable rounded-[0.5rem] border-0 font-semibold"
            style={{
              minHeight: '2.125rem',
              fontSize: 'var(--text-subhead)',
              background: activeTab === 'alerts' ? 'var(--apple-bg-secondary)' : 'transparent',
              color: activeTab === 'alerts' ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
              boxShadow: activeTab === 'alerts' ? 'var(--shadow-card)' : 'none',
            }}
          >
            알림 {unreadCount > 0 ? `(${unreadCount})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'rules'}
            onClick={() => setActiveTab('rules')}
            className="apple-pressable rounded-[0.5rem] border-0 font-semibold"
            style={{
              minHeight: '2.125rem',
              fontSize: 'var(--text-subhead)',
              background: activeTab === 'rules' ? 'var(--apple-bg-secondary)' : 'transparent',
              color: activeTab === 'rules' ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
              boxShadow: activeTab === 'rules' ? 'var(--shadow-card)' : 'none',
            }}
          >
            기준 · 이력
          </button>
        </div>

        {/* Confirm patch panel */}
        {pendingPatch && (
          <div
            role="region"
            aria-label="규제 기준값 반영 확인"
            className="card flex flex-col gap-3 p-4"
            style={{ borderColor: 'var(--apple-orange-graphic)' }}
          >
            <div className="flex items-start gap-2">
              <ShieldAlert
                size={16}
                strokeWidth={1.75}
                className="mt-0.5 shrink-0"
                style={{ color: 'var(--apple-orange-graphic)' }}
                aria-hidden="true"
              />
              <div>
                <p className="m-0 font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                  {pendingPatch.title}
                </p>
                <p
                  className="numeric m-0 mt-0.5"
                  style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)', textAlign: 'left' }}
                >
                  {ruleConfig.version} → {pendingPatch.nextVersion}
                </p>
              </div>
            </div>

            <table className="apple-table" aria-label="변경 비교">
              <tbody>
                {pendingDiffKeys.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-2 text-center" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                      변경 없음
                    </td>
                  </tr>
                ) : (
                  pendingDiffKeys.map((key, idx) => (
                    <tr
                      key={key}
                      style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                    >
                      <th scope="row" className="py-1.5 text-left font-medium" style={{ fontSize: 'var(--text-caption)' }}>
                        {RULE_FIELD_LABELS[key] ?? key}
                      </th>
                      <td className="numeric py-1.5 text-right" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                        {formatRuleValue(ruleConfig[key])}
                      </td>
                      <td className="numeric py-1.5 pl-2 text-right font-semibold" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-blue-text)' }}>
                        {formatRuleValue(pendingPatch.patch[key])}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={applyingRule}
                onClick={() => setPendingPatch(null)}
                className="apple-btn-secondary apple-pressable"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                취소
              </button>
              <button
                type="button"
                disabled={applyingRule || isOfflineReadOnly || pendingDiffKeys.length === 0}
                onClick={() => void handleConfirmApplyRule()}
                className="apple-btn-primary apple-pressable"
                style={{ fontSize: 'var(--text-subhead)' }}
              >
                {applyingRule ? '반영 중...' : '반영'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'alerts' ? (
          <>
            <div className="flex flex-col gap-2">
              <div
                role="tablist"
                aria-label="영향도 필터"
                className="grid grid-cols-4 gap-1 rounded-[0.625rem] p-[3px]"
                style={{ background: 'var(--apple-bg-tertiary)' }}
              >
                {(
                  [
                    { id: 'ALL', label: '전체' },
                    { id: 'HIGH', label: '높음' },
                    { id: 'MEDIUM', label: '보통' },
                    { id: 'LOW', label: '낮음' },
                  ] as const
                ).map((item) => {
                  const active = impactFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setImpactFilter(item.id)}
                      className="apple-pressable rounded-[0.4375rem] border-0 font-semibold"
                      style={{
                        minHeight: '2rem',
                        fontSize: 'var(--text-caption)',
                        background: active ? 'var(--apple-bg-secondary)' : 'transparent',
                        color: active ? 'var(--apple-label-primary)' : 'var(--apple-label-secondary)',
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="분야 필터"
                  value={domainFilter}
                  onChange={(e) => setDomainFilter(e.target.value as 'ALL' | PolicyDomain)}
                  className="apple-input flex-1 px-2.5"
                  style={{ minHeight: '2.5rem', fontSize: 'var(--text-caption)' }}
                >
                  <option value="ALL">모든 분야</option>
                  {(Object.keys(DOMAIN_LABEL) as PolicyDomain[]).map((d) => (
                    <option key={d} value={d}>
                      {DOMAIN_LABEL[d]}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={isOfflineReadOnly || unreadCount === 0 || ackingAll}
                  onClick={() => void handleAckAll()}
                  className="apple-btn-secondary apple-pressable flex shrink-0 items-center gap-1 px-3"
                  style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)', whiteSpace: 'nowrap' }}
                >
                  <CheckCheck size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span>전체 읽음</span>
                </button>
              </div>
            </div>

            {filteredAlerts.length === 0 ? (
              <div className="card px-4 py-8 text-center">
                <p className="m-0 font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                  새 알림 없음
                </p>
              </div>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {filteredAlerts.map((alert) => {
                  const isAcked = alert.acknowledgedHashes.includes(currentUser.userHash);
                  const impactMeta = IMPACT_META[alert.impact];
                  const safeUrl = sanitizeExternalUrl(alert.sourceUrl);
                  const hasPatch =
                    alert.suggestedRulePatch && Object.keys(alert.suggestedRulePatch).length > 0;
                  const patchKeys = hasPatch
                    ? (Object.keys(alert.suggestedRulePatch!) as Array<keyof RuleConfig>).filter(
                        (k) => k in RULE_FIELD_LABELS
                      )
                    : [];

                  return (
                    <li key={alert.id} className="card flex flex-col gap-2.5 p-4">
                      {/* Unboxed metadata line — zero pills */}
                      <div
                        className="flex flex-wrap items-center gap-1.5"
                        style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
                      >
                        <span className="font-semibold" style={{ color: impactMeta.colorVar }}>
                          {impactMeta.label}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{AGENCY_LABEL[alert.agency]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{DOMAIN_LABEL[alert.domain]}</span>
                        {isAcked && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span style={{ color: 'var(--apple-green-text)' }}>읽음</span>
                          </>
                        )}
                      </div>

                      <div>
                        <h3 className="m-0 font-semibold" style={{ fontSize: 'var(--text-body)' }}>
                          {alert.title}
                        </h3>
                        <p
                          className="numeric m-0 mt-0.5"
                          style={{
                            fontSize: 'var(--text-caption)',
                            color: 'var(--apple-label-tertiary)',
                            textAlign: 'left',
                          }}
                        >
                          {formatKstShort(alert.publishedAtKst)}
                          {alert.effectiveDate ? ` · 시행 ${alert.effectiveDate}` : ''}
                        </p>
                      </div>

                      <ul
                        className="m-0 flex list-none flex-col gap-1 p-0"
                        style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-primary)' }}
                      >
                        {alert.summaryBullets.slice(0, 3).map((bullet, idx) => (
                          <li key={idx}>· {bullet}</li>
                        ))}
                      </ul>

                      {alert.scenarioImpactNote && (
                        <p
                          className="m-0"
                          style={{
                            fontSize: 'var(--text-caption)',
                            color: 'var(--apple-label-secondary)',
                          }}
                        >
                          {alert.scenarioImpactNote}
                        </p>
                      )}

                      {hasPatch && patchKeys.length > 0 && (
                        <div className="pt-2" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                          <table className="apple-table mb-2" aria-label="제안 변경값">
                            <tbody>
                              {patchKeys.map((k, i) => (
                                <tr
                                  key={k}
                                  style={{ borderTop: i === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                                >
                                  <th scope="row" className="py-1.5 text-left font-medium" style={{ fontSize: 'var(--text-caption)' }}>
                                    {RULE_FIELD_LABELS[k] ?? k}
                                  </th>
                                  <td className="numeric py-1.5 text-right" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                                    {formatRuleValue(ruleConfig[k])} →
                                  </td>
                                  <td className="numeric py-1.5 pl-1.5 text-right font-semibold" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-blue-text)' }}>
                                    {formatRuleValue(alert.suggestedRulePatch![k])}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <button
                            type="button"
                            disabled={isOfflineReadOnly || Boolean(alert.appliedVersion)}
                            onClick={() =>
                              setPendingPatch({
                                alertId: alert.id,
                                title: `${AGENCY_LABEL[alert.agency]} 기준값 반영`,
                                nextVersion: buildNextRuleVersion(ruleConfig.version),
                                patch: alert.suggestedRulePatch!,
                              })
                            }
                            className="apple-btn-primary apple-pressable w-full"
                            style={{ minHeight: '2.5rem', fontSize: 'var(--text-caption)' }}
                          >
                            {alert.appliedVersion ? `반영됨 (${alert.appliedVersion})` : '기준값 반영 검토'}
                          </button>
                        </div>
                      )}

                      <div
                        className="flex items-center justify-between gap-2 pt-2"
                        style={{ borderTop: '1px solid var(--apple-separator)' }}
                      >
                        {safeUrl ? (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium"
                            style={{ fontSize: 'var(--text-caption)' }}
                          >
                            원문
                            <ExternalLink size={12} strokeWidth={1.5} aria-hidden="true" />
                          </a>
                        ) : (
                          <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                            링크 없음
                          </span>
                        )}

                        {!isAcked && (
                          <button
                            type="button"
                            disabled={isOfflineReadOnly || ackingId === alert.id}
                            onClick={() => void handleAck(alert.id)}
                            className="apple-pressable inline-flex items-center gap-1 border-0 bg-transparent px-2 font-semibold"
                            style={{
                              minHeight: 'var(--touch-min)',
                              fontSize: 'var(--text-caption)',
                              color: 'var(--apple-blue-text)',
                            }}
                          >
                            <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                            <span>{ackingId === alert.id ? '처리 중' : '읽음'}</span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="numeric m-0 px-1" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)', textAlign: 'left' }}>
              {ruleConfig.version} · 시행 {ruleConfig.effectiveDate}
            </p>

            <ul className="card m-0 flex list-none flex-col overflow-hidden p-0">
              {RULE_SOURCE_MATRIX.map((meta, idx) => {
                const safeHref = sanitizeExternalUrl(meta.officialUrl);
                const statusColor =
                  meta.status === 'OFFICIAL'
                    ? 'var(--apple-green-text)'
                    : meta.status === 'LOCKED_OFF'
                      ? 'var(--apple-red-text)'
                      : 'var(--apple-orange-text)';
                return (
                  <li
                    key={meta.key}
                    className="flex flex-col gap-1 px-4 py-3"
                    style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                        {meta.label}
                      </span>
                      <span className="shrink-0 font-medium" style={{ fontSize: 'var(--text-caption)', color: statusColor }}>
                        {meta.statusLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                      <span className="truncate">{meta.defaultDisplay}</span>
                      {safeHref && (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-0.5"
                          aria-label={`${meta.label} 원문`}
                        >
                          법령
                          <ExternalLink size={11} strokeWidth={1.5} aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="card overflow-hidden">
              <button
                type="button"
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen((v) => !v)}
                className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
                style={{ color: 'var(--apple-label-primary)' }}
              >
                <span className="font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                  버전 이력
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="numeric" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                    {ruleHistory.length}건
                  </span>
                  {historyOpen ? (
                    <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
                  )}
                </span>
              </button>

              {historyOpen && (
                <div className="px-4 pb-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                  {ruleHistory.length === 0 ? (
                    <p className="m-0 py-3" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                      이전 이력이 없습니다.
                    </p>
                  ) : (
                    <ul className="m-0 flex list-none flex-col p-0">
                      {ruleHistory.map((item, idx) => {
                        const diff = buildDiffFromVersion(item);
                        const diffCount = Object.keys(diff).length;
                        return (
                          <li
                            key={`${item.version}-${idx}`}
                            className="flex items-center justify-between gap-2 py-2.5"
                            style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                          >
                            <div className="min-w-0">
                              <p className="m-0 font-semibold" style={{ fontSize: 'var(--text-subhead)' }}>
                                {item.version}
                              </p>
                              <p
                                className="numeric m-0"
                                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)', textAlign: 'left' }}
                              >
                                {formatKstShort(item.updatedAt)} · 차이 {diffCount}건
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={isOfflineReadOnly || diffCount === 0}
                              onClick={() =>
                                setPendingPatch({
                                  title: `${item.version} 복원`,
                                  nextVersion: buildNextRuleVersion(ruleConfig.version),
                                  patch: diff,
                                })
                              }
                              className="apple-btn-secondary apple-pressable flex shrink-0 items-center gap-1 px-3"
                              style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
                            >
                              <RotateCcw size={13} strokeWidth={1.5} aria-hidden="true" />
                              복원
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </SheetDialog>
  );
}
