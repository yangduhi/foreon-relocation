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

interface RulerMarker {
  id: 'DEAL' | 'BUDGET' | 'REGULATION';
  label: string;
  priceManwon: number;
  subLabel?: string;
  pct: number;
  clampedDir: 'left' | 'right' | null;
  dotColor: string;
  pillClass: string;
}

function clampAxisPct(price: number, min: number, max: number): { pct: number; clampedDir: 'left' | 'right' | null } {
  const span = Math.max(1, max - min);
  const raw = ((price - min) / span) * 100;
  if (raw < 0) return { pct: 1.5, clampedDir: 'left' };
  if (raw > 100) return { pct: 98.5, clampedDir: 'right' };
  return { pct: raw, clampedDir: null };
}

function buildFloorBreakdownText(bin: DistributionBin): string {
  const parts: string[] = [];
  if (bin.highCount > 0) parts.push(`고 ${bin.highCount}`);
  if (bin.midCount > 0) parts.push(`중 ${bin.midCount}`);
  if (bin.lowCount > 0) parts.push(`저 ${bin.lowCount}`);
  if (bin.unknownCount > 0) parts.push(`기타 ${bin.unknownCount}`);
  return parts.length > 0 ? parts.join(' · ') : `${bin.count}건`;
}

export function AskingDistributionChart({
  model,
  selectedBinIdx,
  onSelectBin,
}: AskingDistributionChartProps) {
  const activeBin = selectedBinIdx !== null ? (model.bins[selectedBinIdx] ?? null) : null;
  const peakBin = model.bins[model.peakBinIdx] ?? null;

  // 2단 기준선 트랙 마커 (최근 실거래 / 내 예산 / 대출 규제)
  const markers: RulerMarker[] = [];
  if (model.bins.length > 0) {
    if (model.recentDealManwon !== null && model.recentDealManwon > 0) {
      const pos = clampAxisPct(model.recentDealManwon, model.axisMin, model.axisMax);
      markers.push({
        id: 'DEAL',
        label: '실거래',
        priceManwon: model.recentDealManwon,
        subLabel: model.recentDealDateLabel ? `(${model.recentDealDateLabel})` : undefined,
        pct: pos.pct,
        clampedDir: pos.clampedDir,
        dotColor: 'var(--apple-orange-graphic)',
        pillClass: 'apple-pill-orange',
      });
    }
    if (model.maxBudgetManwon !== null && model.maxBudgetManwon > 0) {
      const pos = clampAxisPct(model.maxBudgetManwon, model.axisMin, model.axisMax);
      markers.push({
        id: 'BUDGET',
        label: '내 예산',
        priceManwon: model.maxBudgetManwon,
        pct: pos.pct,
        clampedDir: pos.clampedDir,
        dotColor: 'var(--apple-green-graphic)',
        pillClass: 'apple-pill-green',
      });
    }
    if (model.showLoanRegulation) {
      const pos = clampAxisPct(LOAN_REGULATION_THRESHOLD_MANWON, model.axisMin, model.axisMax);
      markers.push({
        id: 'REGULATION',
        label: '대출 규제',
        priceManwon: LOAN_REGULATION_THRESHOLD_MANWON,
        pct: pos.pct,
        clampedDir: pos.clampedDir,
        dotColor: 'var(--apple-red-graphic)',
        pillClass: 'apple-pill-red',
      });
    }
  }

  // 선택 툴팁 X 위치 (좌우 잘림 방지 클램핑)
  const selectedCenterPct =
    activeBin && model.bins.length > 0
      ? Math.min(82, Math.max(18, ((activeBin.idx + 0.5) / model.bins.length) * 100))
      : 50;

  return (
    <div className="card flex flex-col gap-3.5 px-4 py-4 sm:px-5 sm:py-5" aria-label="매물 호가 분포">
      {/* 1. 상단 헤더: 타이틀 + 총 건수 + 최다 밀집 */}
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
              style={{ fontSize: 'var(--text-caption)' }}
            >
              {model.totalCount.toLocaleString()}건
            </span>
          </div>
          {peakBin && (
            <p
              className="m-0 mt-1"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
            >
              최다 밀집{' '}
              <span className="numeric font-semibold" style={{ color: 'var(--apple-blue-text)' }}>
                {formatCompactEok(peakBin.fromManwon)} ~ {formatCompactEok(peakBin.toManwon)}
              </span>{' '}
              ({peakBin.count}건 · {peakBin.sharePct}%)
            </p>
          )}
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
            <X size={13} strokeWidth={2} aria-hidden="true" />
            <span>구간 해제</span>
          </button>
        )}
      </div>

      {/* 2. 핵심 요약 KPI 3열 (최저 / 중앙값 / 최고) */}
      <div
        className="grid grid-cols-3 gap-2 rounded-[0.75rem] px-3 py-2.5"
        style={{ background: 'var(--apple-bg-grouped)' }}
      >
        <div className="flex flex-col gap-0.5">
          <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
            최저가
          </span>
          <span
            className="numeric font-bold"
            style={{
              fontSize: 'var(--text-body)',
              color: 'var(--apple-label-primary)',
              textAlign: 'left',
            }}
          >
            {formatCompactEok(model.min)}
          </span>
        </div>
        <div
          className="flex flex-col gap-0.5 px-2"
          style={{
            borderLeft: '1px solid var(--apple-separator)',
            borderRight: '1px solid var(--apple-separator)',
          }}
        >
          <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-blue-text)', fontWeight: 600 }}>
            중앙값
          </span>
          <span
            className="numeric font-bold"
            style={{
              fontSize: 'var(--text-body)',
              color: 'var(--apple-blue-text)',
              textAlign: 'left',
            }}
          >
            {formatCompactEok(model.median)}
          </span>
        </div>
        <div className="flex flex-col items-end gap-0.5">
          <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
            최고가
          </span>
          <span
            className="numeric font-bold"
            style={{
              fontSize: 'var(--text-body)',
              color: 'var(--apple-label-primary)',
            }}
          >
            {formatCompactEok(model.max)}
          </span>
        </div>
      </div>

      {model.bins.length > 0 ? (
        <div className="flex flex-col gap-2.5">
          {/* 3. 상단 2단 기준선 불릿 트랙 (실거래 · 내 예산 · 대출 규제) */}
          {markers.length > 0 && (
            <div className="flex flex-col gap-1.5" aria-label="기준선 요약">
              <div className="flex flex-wrap items-center gap-1.5">
                {markers.map((m) => (
                  <span
                    key={m.id}
                    className={`${m.pillClass} numeric inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold`}
                    style={{ fontSize: '0.6875rem', textAlign: 'left' }}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ background: m.dotColor }}
                    />
                    <span>
                      {m.label} {formatCompactEok(m.priceManwon)}
                      {m.subLabel ? ` ${m.subLabel}` : ''}
                    </span>
                  </span>
                ))}
              </div>

              {/* 가로 눈금자 트랙 */}
              <div
                aria-hidden="true"
                className="relative h-4 w-full rounded-full"
                style={{ background: 'var(--apple-bg-grouped)' }}
              >
                <div
                  className="absolute inset-x-2 top-1/2 h-[2px] -translate-y-1/2 rounded-full"
                  style={{ background: 'var(--apple-separator)' }}
                />
                {markers.map((m) => (
                  <div
                    key={m.id}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                    style={{ left: `${m.pct}%` }}
                    title={`${m.label} ${formatCompactEok(m.priceManwon)}`}
                  >
                    <span
                      className="block h-3 w-3 rounded-full"
                      style={{
                        background: m.dotColor,
                        boxShadow: '0 0 0 2px var(--apple-bg-secondary)',
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. E안 · 3존 헤더 건수 통합 스트립 */}
          {model.zones.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" aria-label="구간별 매물 수">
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
                    className={`${pillClass} numeric inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold`}
                    style={{ fontSize: 'var(--text-caption)', textAlign: 'left' }}
                  >
                    <span>{z.label}</span>
                    <span>·</span>
                    <span>{z.count.toLocaleString()}건</span>
                  </span>
                );
              })}
            </div>
          )}

          {/* 5. 3존 배경 밴딩 + 슬림 캡슐 스택 막대 (대표 캡슐 1개에만 고/중/저 각인 + I안 글로우/툴팁) */}
          <div className="relative h-60 w-full sm:h-64">
            {/* 3존 배경 패널 레이어 */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[0.875rem]">
              {model.zones.map((z) => {
                if (z.widthPct <= 0) return null;
                const zoneClass =
                  z.id === 'BUDGET'
                    ? 'asking-zone-budget'
                    : z.id === 'REGULATION'
                      ? 'asking-zone-regulation'
                      : 'asking-zone-over';
                return (
                  <div
                    key={z.id}
                    className={`${zoneClass} absolute bottom-0 top-0 rounded-[0.75rem]`}
                    style={{
                      left: `calc(${z.fromPct}% + 1.5px)`,
                      width: `calc(${z.widthPct}% - 3px)`,
                    }}
                  />
                );
              })}

              {/* 수직 기준 점선 (실거래 · 내 예산 · 대출 규제) */}
              {markers.map((m) =>
                m.clampedDir === null ? (
                  <div
                    key={m.id}
                    className="absolute bottom-2 top-2 w-0"
                    style={{
                      left: `${m.pct}%`,
                      borderLeft: `1.5px dashed ${m.dotColor}`,
                      opacity: 0.45,
                    }}
                  />
                ) : null
              )}
            </div>

            {/* I안 · 선택 막대 상단 플로팅 상세 툴팁 */}
            {activeBin && (
              <div
                role="status"
                className="asking-tooltip-pop pointer-events-none absolute top-2 z-30 w-max max-w-[92%] rounded-xl px-3 py-1.5"
                style={{
                  left: `${selectedCenterPct}%`,
                  transform: 'translateX(-50%)',
                  background: 'var(--apple-toast-bg)',
                  color: '#ffffff',
                  border: '1px solid var(--apple-toast-border)',
                  boxShadow: '0 8px 22px rgba(0, 0, 0, 0.22)',
                }}
              >
                <div className="numeric flex items-center gap-1.5 font-bold" style={{ fontSize: 'var(--text-caption)', textAlign: 'left' }}>
                  <span>
                    {formatCompactEok(activeBin.fromManwon)}~{formatCompactEok(activeBin.toManwon)}
                  </span>
                  <span style={{ color: 'var(--apple-toast-info)' }}>· {activeBin.count}건</span>
                </div>
                <div
                  className="numeric mt-0.5"
                  style={{ fontSize: '0.6875rem', color: 'rgba(255, 255, 255, 0.82)', textAlign: 'left' }}
                >
                  {buildFloorBreakdownText(activeBin)} ({activeBin.sharePct}%)
                </div>
              </div>
            )}

            {/* 캡슐 막대 영역 */}
            <div className="relative z-10 flex h-full items-end gap-1 px-2 pb-2.5 pt-14 sm:gap-2 sm:px-3">
              {model.bins.map((bin) => {
                const isSelected = selectedBinIdx === bin.idx;
                const isDimmed = selectedBinIdx !== null && !isSelected;
                const isLabelBar = bin.idx === model.labelBinIdx && bin.count > 0;
                const ratioPct =
                  bin.count > 0 ? Math.max(16, Math.round((bin.count / model.maxCount) * 100)) : 5;

                // 층수 비율 (고 -> 중 -> 저 -> 기타)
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
                        opacity: isDimmed ? 0.45 : 1,
                        lineHeight: 1.1,
                      }}
                    >
                      {bin.count > 0 ? bin.count : '0'}
                    </span>

                    {/* 슬림 캡슐 스택 막대 */}
                    {bin.count > 0 ? (
                      <span
                        className={`asking-capsule-bar flex w-[76%] max-w-[28px] flex-col overflow-hidden rounded-full ${
                          isSelected ? 'is-selected' : ''
                        }`}
                        style={{
                          height: `${ratioPct}%`,
                          minHeight: isLabelBar ? '48px' : '14px',
                          opacity: isDimmed ? 0.42 : 1,
                        }}
                      >
                        {bin.highCount > 0 && (
                          <span
                            className="asking-seg-high flex w-full items-center justify-center font-bold"
                            style={{
                              flexGrow: highPct,
                              minHeight: isLabelBar ? '15px' : '3px',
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
                              minHeight: isLabelBar ? '15px' : '3px',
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
                              minHeight: isLabelBar ? '15px' : '3px',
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
                              minHeight: '3px',
                            }}
                          />
                        )}
                      </span>
                    ) : (
                      <span
                        className="block w-[76%] max-w-[28px] rounded-full"
                        style={{
                          height: '5px',
                          background: 'var(--apple-bg-tertiary)',
                          opacity: 0.65,
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. X축 가격 눈금 */}
          <div
            className="flex items-center justify-between px-1"
            style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
          >
            <span className="numeric">{formatCompactEok(model.min)}</span>
            <span className="numeric" style={{ color: 'var(--apple-label-secondary)' }}>
              평균 {formatCompactEok(model.avg)}
            </span>
            <span className="numeric">{formatCompactEok(model.max)}</span>
          </div>

          {/* 7. 선택 막대 필터 안내 또는 탭 가이드 */}
          {activeBin ? (
            <div
              className="flex items-center justify-between gap-2 rounded-[0.625rem] px-3 py-2"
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
            <p
              className="m-0 text-center"
              style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
            >
              막대를 누르면 층수별 상세와 함께 아래 매물 목록이 바로 필터됩니다
            </p>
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
