import React, { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';

export type GlossaryTermKey =
  | 'STRESS_DSR'
  | 'LTHD'
  | 'FAIR_MARKET_RATIO'
  | 'PRICE_CAP'
  | 'TEMP_TWO_HOUSE'
  | 'LAND_PERMIT'
  | 'HIGH_RISK_MORTGAGE';

export const TERM_GLOSSARY: Record<GlossaryTermKey, { term: string; plainSummary: string }> = {
  STRESS_DSR: {
    term: '스트레스 DSR',
    plainSummary:
      '앞으로 금리가 오를 것을 미리 가정해 대출 한도를 조금 더 보수적으로 계산하는 기준이에요. 5년 주기형이 가장 유리해요.',
  },
  LTHD: {
    term: '장기보유특별공제 (장특공)',
    plainSummary:
      '집을 오래 보유하고 직접 살수록 팔 때 내는 양도소득세를 깎아주는 혜택이에요. 2028년부터 한도가 줄어들 예정이에요.',
  },
  FAIR_MARKET_RATIO: {
    term: '공정시장가액비율',
    plainSummary:
      '공시가격 중 실제로 종부세 계산에 반영하는 비율이에요. 비율이 높아질수록 보유세가 올라가요.',
  },
  PRICE_CAP: {
    term: '시가별 주담대 한도',
    plainSummary:
      '집값 구간에 따라 받을 수 있는 최대 주담대 상한선이에요. 15억 이하 6억, 15~25억 4억, 25억 초과 2억으로 줄어들어요.',
  },
  TEMP_TWO_HOUSE: {
    term: '일시적 2주택 처분기한',
    plainSummary:
      '새 집을 먼저 산 뒤 기존 집을 팔아야 비과세를 받는 기한이에요. 세법은 2년이지만 은행 대출 약정은 6개월인 경우가 많아 주의해야 해요.',
  },
  LAND_PERMIT: {
    term: '토지거래허가구역',
    plainSummary:
      '계약 전에 구청 허가를 받아야 하고, 입주 후 2년간 직접 살아야 하는 구역이에요. 세입자를 끼고 사는 것은 불가능해요.',
  },
  HIGH_RISK_MORTGAGE: {
    term: '고위험 주담대 3배 가중치',
    plainSummary:
      '주담대가 4억을 넘으면서 DSR이 35%를 초과하면 은행이 위험 대출로 분류해 금리를 높이거나 한도를 줄일 수 있어요.',
  },
};

interface TermTooltipProps {
  termKey: GlossaryTermKey;
  align?: 'left' | 'right';
}

export function TermTooltip({ termKey, align = 'left' }: TermTooltipProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const popoverId = useId();
  const entry = TERM_GLOSSARY[termKey];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span ref={rootRef} className="relative inline-flex items-center align-middle">
      <button
        type="button"
        aria-label={`${entry.term} 쉬운 설명 보기`}
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={(e) => {
          e.stopPropagation();
          triggerHaptic('light');
          setOpen((v) => !v);
        }}
        className="apple-pressable inline-flex items-center justify-center rounded-full border-0 bg-transparent p-2"
        style={{
          color: open ? 'var(--apple-blue-text)' : 'var(--apple-label-tertiary)',
          margin: '-0.375rem -0.25rem',
          minWidth: 'var(--touch-min)',
          minHeight: 'var(--touch-min)',
        }}
      >
        <HelpCircle size={14} strokeWidth={1.75} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={entry.term}
          onClick={(e) => e.stopPropagation()}
          className={`apple-menu-popover ${align === 'left' ? 'left-0 right-auto' : 'right-0 left-auto'}`}
          style={{
            minWidth: '15.5rem',
            maxWidth: '18rem',
            padding: '0.75rem',
            zIndex: 55,
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <span
              className="font-semibold"
              style={{
                fontSize: 'var(--text-caption)',
                color: 'var(--apple-label-primary)',
              }}
            >
              {entry.term}
            </span>
            <button
              type="button"
              aria-label="설명 닫기"
              onClick={() => setOpen(false)}
              className="inline-flex shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-1"
              style={{ color: 'var(--apple-label-tertiary)' }}
            >
              <X size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <p
            className="m-0 mt-1.5 leading-relaxed"
            style={{
              fontSize: 'var(--text-caption)',
              color: 'var(--apple-label-secondary)',
              whiteSpace: 'normal',
            }}
          >
            {entry.plainSummary}
          </p>
        </div>
      )}
    </span>
  );
}
