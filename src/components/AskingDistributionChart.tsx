import React from 'react';
import { X } from 'lucide-react';
import {
  type AskingDistributionModel,
  type DistributionBin,
  LOAN_REGULATION_THRESHOLD_MANWON,
} from '../utils/askingDistribution';
import { formatCompactEok } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';

interface AskingDistributionChartProps {
  model: AskingDistributionModel;
  selectedBinIdx: number | null;
  onSelectBin: (idx: number | null) => void;
}

interface AxisMarker {
  id: 'DEAL' | 'BUDGET' | 'REGULATION';
  label: string;
  priceManwon: number;
  subLabel?: string;
  pct: number;
  inRange: boolean;
  color: string;
  pillClass: string;
}

function getAxisPosition(price: number, min: number, max: number): { pct: number; inRange: boolean } {
  const span = Math.max(1, max - min);
  const raw = ((price - min) / span) * 100;
  if (raw < 0) return { pct: 2, inRange: false };
  if (raw > 100) return { pct: 98, inRange: false };
  return { pct: raw, inRange: true };
}

function buildFloorBreakdownText(bin: DistributionBin): string {
  const parts: string[] = [];
  if (bin.highCount > 0) parts.push(`고 ${bin.highCount}`);
  if (bin.midCount > 0) parts.push(`중 ${bin.midCount}`);
  if (bin.lowCount > 0) parts.push(`저 ${bin.lowCount}`);
  if (bin.unknownCount > 0) parts.push(`기타 ${bin.unknownCount}`);
  return parts.length > 0 ? parts.join(' · ') : `${bin.count}건`;
}

function formatShortTick(manwon: number): string {
  const eok = manwon / 10000;
  const fixed = Number.isInteger(eok) ? eok.toFixed(0) : eok.toFixed(1).replace(/\.0$/, '');
  return fixed;
}

export function AskingDistributionChart({
  model,
  selectedBinIdx,
  onSelectBin,
}: AskingDistributionChartProps) {
  const activeBin = selectedBinIdx !== null ? (model.bins[selectedBinIdx] ?? null) : null;
  const peakBin = model.bins[model.peakBinIdx] ?? null;

  // 기준선 마커 계산 (내 예산과 대출 규제가 25억으로 동일하면 수직선 중복 방지)
  const markers: AxisMarker[] = [];
  if (model.bins.length > 0) {
    if (model.recentDealManwon !== null && model.recentDealManwon > 0) {
      const pos = getAxisPosition(model.recentDealManwon, model.axisMin, model.axisMax);
      markers.push({
        id: 'DEAL',
        label: '실거래',
        priceManwon: model.recentDealManwon,
        subLabel: model.recentDealDateLabel ? `(${model.recentDealDateLabel})` : undefined,
        pct: pos.pct,
        inRange: pos.inRange,
        color: 'var(--apple-orange-graphic)',
        pillClass: 'apple-pill-orange',
      });
    }
    const budgetSameAsReg =
      model.showLoanRegulation &&
      model.maxBudgetManwon !== null &&
      Math.abs(model.maxBudgetManwon - LOAN_REGULATION_THRESHOLD_MANWON) < 500;
    if (model.maxBudgetManwon !== null && model.maxBudgetManwon > 0 && !budgetSameAsReg) {
      const pos = getAxisPosition(model.maxBudgetManwon, model.axisMin, model.axisMax);
      markers.push({
        id: 'BUDGET',
        label: '내 예산',
        priceManwon: model.maxBudgetManwon,
        pct: pos.pct,
        inRange: pos.inRange,
        color: 'var(--apple-green-graphic)',
        pillClass: 'apple-pill-green',
      });
    }
    if (model.showLoanRegulation) {
      const pos = getAxisPosition(LOAN_REGULATION_THRESHOLD_MANWON, model.axisMin, model.axisMax);
      markers.push({
        id: 'REGULATION',
        label: '대출 규제',
        priceManwon: LOAN_REGULATION_THRESHOLD_MANWON,
        pct: pos.pct,
        inRange: pos.inRange,
        color: 'var(--apple-red-graphic)',
        pillClass: 'apple-pill-red',
      });
    }
  }

  const regMarker = markers.find((m) => m.id === 'REGULATION' && m.inRange) ?? null;

  // 선택 툴팁 X 위치 (좌우 잘림 방지 클램핑)
  const selectedCenterPct =
    activeBin && model.bins.length > 0
      ? Math.min(82, Math.max(18, ((activeBin.idx + 0.5) / model.bins.length) * 100))
      : 50;

  return (
    <div className="card flex flex-col gap-3 px-4 py-4 sm:px-5 sm:py-5" aria-label="매물 호가 분포">
      {/* 1. Apple Health 클래식 헤더: 타이틀 + 건수 + 1줄 요약 (중첩 회색 박스 제거) */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2
              className="m-0 font-bold"
              style={{
                fontSize: 'var(--text-title)',
                letterSpacing: 'var(--tracking-title)',
                color: 'var(--apple-label-primary)',
              }}
            >
              호가 분포
            </h2>
            <span
              className="apple-pill-neutral numeric rounded-full px-2 py-0.5 font-semibold"
              style={{ fontSize: '0.6875rem' }}
            >
              {model.totalCount.toLocaleString()}건
            </span>
          </div>

          {/* 1줄 핵심 수치 (최저 · 중앙 · 최고) */}
          <div
            className="numeric mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5"
            style={{
              fontSize: 'var(--text-subhead)',
              color: 'var(--apple-label-secondary)',
              textAlign: 'left',
            }}
          >
            <span>
              최저 <strong style={{ color: 'var(--apple-label-primary)' }}>{formatCompactEok(model.min)}</strong>
            </span>
            <span style={{ color: 'var(--apple-border-control)' }}>·</span>
            <span>
              중앙 <strong style={{ color: 'var(--apple-blue-text)' }}>{formatCompactEok(model.median)}</strong>
            </span>
            <span style={{ color: 'var(--apple-border-control)' }}>·</span>
            <span>
              최고 <strong style={{ color: 'var(--apple-label-primary)' }}>{formatCompactEok(model.max)}</strong>
            </span>
          </div>
        </div>

        {activeBin && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onSelectBin(null);
            }}
            className="apple-pressable inline-flex shrink-0 items-center gap-1 rounded-full border-0 px-2.5 font-semibold"
            style={{
              minHeight: 'var(--touch-min)',
              fontSize: 'var(--text-caption)',
              background: 'var(--apple-blue-tint)',
              color: 'var(--apple-blue-text)',
            }}
          >
            <X size={13} strokeWidth={2.2} aria-hidden="true" />
            <span>해제</span>
          </button>
        )}
      </div>

      {model.bins.length > 0 ? (
        <div className="flex flex-col gap-2">
          {/* 2. 컴팩트 구간 + 실거래 통합 1줄 칩 (분리된 슬라이더 트랙·중복 점 제거) */}
          <div className="flex flex-wrap items-center gap-1.5" aria-label="구간 및 기준선 요약">
            {model.zones.map((z) => {
              const pillClass =
                z.id === 'BUDGET'
                  ? 'apple-pill-green'
                  : z.id === 'REGULATION'
                    ? 'apple-pill-red'
                    : 'apple-pill-neutral';
              return (
                <span
                  key={z.id}
                  className={`${pillClass} numeric inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold`}
                  style={{ fontSize: '0.6875rem', textAlign: 'left' }}
                >
                  <span>{z.label}</span>
                  <span>{z.count.toLocaleString()}건</span>
                </span>
              );
            })}
            {markers
              .filter((m) => m.id === 'DEAL')
              .map((m) => (
                <span
                  key={m.id}
                  className={`${m.pillClass} numeric inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold`}
                  style={{ fontSize: '0.6875rem', textAlign: 'left' }}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block h-1.5 w-1.5 rounded-full"
                    style={{ background: m.color }}
                  />
                  <span>
                    {m.label} {formatCompactEok(m.priceManwon)}
                    {m.subLabel ? ` ${m.subLabel}` : ''}
                  </span>
                </span>
              ))}
          </div>

          {/* 3. Apple Health 플롯 영역: 얇은 수평 그리드 + 평저 슬림 막대 + 기준선 + I안 선택 글로우 */}
          <div className="relative h-56 w-full sm:h-60">
            {/* 배경 존 틴트 + 수평 점선 그리드 + 수직 기준선 */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-6 bottom-0 overflow-hidden rounded-[0.875rem]">
              {model.zones.map((z) => {
                if (z.widthPct < 6) return null;
                const zoneClass =
                  z.id === 'BUDGET'
                    ? 'asking-zone-budget'
                    : z.id === 'REGULATION'
                      ? 'asking-zone-regulation'
                      : 'asking-zone-over';
                return (
                  <div
                    key={z.id}
                    className={`${zoneClass} absolute top-0 bottom-0`}
                    style={{
                      left: `${z.fromPct}%`,
                      width: `${z.widthPct}%`,
                    }}
                  />
                );
              })}

              {/* 얇은 수평 그리드라인 3줄 */}
              <div
                className="absolute inset-x-0 top-[20%] border-t border-dashed"
                style={{ borderColor: 'var(--apple-separator)', opacity: 0.65 }}
              />
              <div
                className="absolute inset-x-0 top-[55%] border-t border-dashed"
                style={{ borderColor: 'var(--apple-separator)', opacity: 0.65 }}
              />
              <div
                className="absolute inset-x-0 bottom-0 border-t"
                style={{ borderColor: 'var(--apple-separator)' }}
              />

              {/* 수직 기준 점선 (실거래 · 내 예산 · 대출 규제) */}
              {markers.map((m) =>
                m.inRange ? (
                  <div
                    key={m.id}
                    className="absolute top-0 bottom-0 w-0"
                    style={{
                      left: `${m.pct}%`,
                      borderLeft: `1.5px dashed ${m.color}`,
                      opacity: m.id === 'REGULATION' ? 0.62 : 0.48,
                    }}
                  />
                ) : null
              )}
            </div>

            {/* 대출 규제 25.0억 상단 인라인 플래그 (막대와 겹치지 않도록 상단 여백에 배치) */}
            {regMarker && !activeBin && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0.5 z-20 -translate-x-1/2"
                style={{
                  left: `${Math.min(84, Math.max(16, regMarker.pct))}%`,
                }}
              >
                <span
                  className="apple-pill-red numeric inline-flex items-center rounded-full px-2 py-0.5 font-semibold"
                  style={{ fontSize: '0.625rem', lineHeight: 1.15 }}
                >
                  대출 규제 25.0억
                </span>
              </div>
            )}

            {/* 선택 막대 상단 플로팅 상세 팝오버 */}
            {activeBin && (
              <div
                role="status"
                className="asking-tooltip-pop pointer-events-none absolute top-0 z-30 w-max max-w-[94%] rounded-2xl px-3 py-1.5"
                style={{
                  left: `${selectedCenterPct}%`,
                  transform: 'translateX(-50%)',
                  background: 'var(--apple-toast-bg)',
                  color: '#ffffff',
                  border: '1px solid var(--apple-toast-border)',
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.22)',
                }}
              >
                <div
                  className="numeric flex items-center gap-1.5 font-bold"
                  style={{ fontSize: 'var(--text-caption)', textAlign: 'left' }}
                >
                  <span>
                    {formatCompactEok(activeBin.fromManwon)}~{formatCompactEok(activeBin.toManwon)}
                  </span>
                  <span style={{ color: 'var(--apple-toast-info)' }}>· {activeBin.count}건</span>
                </div>
                <div
                  className="numeric mt-0.5"
                  style={{ fontSize: '0.6875rem', color: 'rgba(255, 255, 255, 0.84)', textAlign: 'left' }}
                >
                  {buildFloorBreakdownText(activeBin)} ({activeBin.sharePct}%)
                </div>
              </div>
            )}

            {/* 평저 슬림 막대 레이어 (소수 매물도 동그라미가 되지 않도록 고정 슬림 폭 + 평저 라운드탑) */}
            <div className="relative z-10 flex h-full items-end gap-1.5 px-1.5 pt-12 pb-0 sm:gap-2.5 sm:px-2.5">
              {model.bins.map((bin) => {
                const isSelected = selectedBinIdx === bin.idx;
                const isDimmed = selectedBinIdx !== null && !isSelected;
                const isLabelBar = bin.idx === model.labelBinIdx && bin.count > 0;

                // 비례 높이: 소수 매물(1~2건)은 짧은 슬림 막대(6~10px)로 표현하여 원형 왜곡 원천 차단
                const rawPct = bin.count > 0 ? Math.round((bin.count / model.maxCount) * 100) : 0;
                const ratioPct = bin.count > 0 ? Math.max(5, rawPct) : 0;

                const total = Math.max(1, bin.count);
                const highPct = (bin.highCount / total) * 100;
                const midPct = (bin.midCount / total) * 100;
                const lowPct = (bin.lowCount / total) * 100;
                const unknownPct = (bin.unknownCount / total) * 100;

                return (
                  <button
                    key={bin.idx}
                    type="button"
                    disabled={bin.count === 0}
                    aria-pressed={isSelected}
                    aria-label={`${formatCompactEok(bin.fromManwon)}에서 ${formatCompactEok(bin.toManwon)} 구간 ${bin.count}건 (${buildFloorBreakdownText(bin)})`}
                    onClick={() => {
                      triggerHaptic('light');
                      onSelectBin(isSelected ? null : bin.idx);
                    }}
                    className="apple-pressable flex h-full flex-1 flex-col items-center justify-end gap-1 border-0 bg-transparent p-0"
                    style={{ minHeight: 'var(--touch-min)' }}
                  >
                    {/* 상단 건수 */}
                    <span
                      className="numeric font-semibold"
                      style={{
                        fontSize: '0.6875rem',
                        color:
                          bin.count === 0
                            ? 'transparent'
                            : isSelected
                              ? 'var(--apple-blue-text)'
                              : 'var(--apple-label-secondary)',
                        opacity: isDimmed ? 0.38 : 1,
                        lineHeight: 1.1,
                      }}
                    >
                      {bin.count > 0 ? bin.count : '0'}
                    </span>

                    {/* 평저 슬림 스택 막대 */}
                    {bin.count > 0 ? (
                      <span
                        className={`asking-capsule-bar flex w-[60%] min-w-[11px] max-w-[20px] flex-col overflow-hidden rounded-t-[6px] rounded-b-[2px] ${
                          isSelected ? 'is-selected' : ''
                        }`}
                        style={{
                          height: `${ratioPct}%`,
                          minHeight: isLabelBar ? '52px' : '6px',
                          opacity: isDimmed ? 0.35 : 1,
                        }}
                      >
                        {bin.highCount > 0 && (
                          <span
                            className="asking-seg-high flex w-full items-center justify-center font-bold"
                            style={{
                              flexGrow: highPct,
                              minHeight: isLabelBar ? '16px' : '2px',
                              fontSize: '0.625rem',
                              lineHeight: 1,
                            }}
                          >
                            {isLabelBar ? '고' : null}
                          </span>
                        )}
                        {bin.midCount > 0 && (
                          <span
                            className="asking-seg-mid flex w-full items-center justify-center font-bold"
                            style={{
                              flexGrow: midPct,
                              minHeight: isLabelBar ? '16px' : '2px',
                              fontSize: '0.625rem',
                              lineHeight: 1,
                            }}
                          >
                            {isLabelBar ? '중' : null}
                          </span>
                        )}
                        {bin.lowCount > 0 && (
                          <span
                            className="asking-seg-low flex w-full items-center justify-center font-bold"
                            style={{
                              flexGrow: lowPct,
                              minHeight: isLabelBar ? '16px' : '2px',
                              fontSize: '0.625rem',
                              lineHeight: 1,
                            }}
                          >
                            {isLabelBar ? '저' : null}
                          </span>
                        )}
                        {bin.unknownCount > 0 && (
                          <span
                            className="asking-seg-unknown flex w-full items-center justify-center font-bold"
                            style={{
                              flexGrow: unknownPct,
                              minHeight: '2px',
                            }}
                          />
                        )}
                      </span>
                    ) : (
                      <span
                        className="block w-[60%] min-w-[11px] max-w-[20px] rounded-t-[2px]"
                        style={{
                          height: '2px',
                          background: 'var(--apple-separator)',
                          opacity: 0.7,
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. 막대별 X축 가격 눈금 */}
          <div className="flex items-center gap-1.5 px-1.5 sm:gap-2.5 sm:px-2.5">
            {model.bins.map((bin, idx) => {
              const isEdge = idx === 0 || idx === model.bins.length - 1;
              const isSelected = selectedBinIdx === bin.idx;
              const showLabel = isEdge || idx % 2 === 0 || isSelected;
              return (
                <span
                  key={bin.idx}
                  className="numeric flex-1 text-center"
                  style={{
                    fontSize: '0.625rem',
                    color: isSelected
                      ? 'var(--apple-blue-text)'
                      : 'var(--apple-label-tertiary)',
                    fontWeight: isSelected ? 700 : 500,
                    opacity: showLabel ? 1 : 0,
                  }}
                >
                  {formatShortTick(bin.fromManwon)}
                  {idx === model.bins.length - 1 ? '억' : ''}
                </span>
              );
            })}
          </div>

          {/* 5. 선택 막대 필터 바 또는 컴팩트 최다 밀집·평균 안내 */}
          {activeBin ? (
            <div
              className="mt-0.5 flex items-center justify-between gap-2 rounded-[0.875rem] px-3 py-1.5"
              style={{ background: 'var(--apple-blue-tint)' }}
            >
              <span
                className="numeric min-w-0 truncate font-semibold"
                style={{
                  fontSize: 'var(--text-caption)',
                  color: 'var(--apple-blue-text)',
                  textAlign: 'left',
                }}
              >
                {formatCompactEok(activeBin.fromManwon)}~{formatCompactEok(activeBin.toManwon)} ·{' '}
                {activeBin.count.toLocaleString()}건 아래 목록에 필터 적용됨
              </span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onSelectBin(null);
                }}
                className="apple-pressable shrink-0 border-0 bg-transparent px-1 font-semibold"
                style={{
                  minHeight: 'var(--touch-min)',
                  fontSize: 'var(--text-caption)',
                  color: 'var(--apple-blue-text)',
                }}
              >
                해제
              </button>
            </div>
          ) : (
            <div
              className="mt-0.5 flex items-center justify-between gap-2 px-0.5"
              style={{ fontSize: '0.6875rem', color: 'var(--apple-label-tertiary)' }}
            >
              <span className="truncate">
                {peakBin
                  ? `최다 ${formatCompactEok(peakBin.fromManwon)}~${formatCompactEok(peakBin.toManwon)} (${peakBin.count}건)`
                  : '막대를 누르면 해당 구간 매물이 필터됩니다'}
              </span>
              <span className="numeric shrink-0">평균 {formatCompactEok(model.avg)}</span>
            </div>
          )}
        </div>
      ) : (
        <p
          className="m-0 py-3 text-center"
          style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
        >
          매물이 3건 이상 모이면 구간별 호가 분포 차트가 표시됩니다.
        </p>
      )}
    </div>
  );
}
