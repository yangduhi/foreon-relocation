import React, { useEffect, useId, useState } from 'react';
import { formatKoreanManwon } from '../../utils/format';
import { triggerHaptic } from '../../utils/haptics';

interface NumericManwonInputProps {
  label: string;
  value: number;
  onChange: (nextValue: number) => void;
  min?: number;
  max?: number;
  placeholder?: string;
  helperText?: string;
  quickSteps?: number[];
  disabled?: boolean;
  errorText?: string;
  required?: boolean;
}

/**
 * 포스텔의 법칙: 쉼표·공백·하이픈·'원'/'만'·'18.5억'·'18억 5,000' 등을 관대하게 수용해 만원 단위로 정제한다.
 */
function parseFlexibleManwon(raw: string): { ok: boolean; value: number } {
  const normalized = raw.replace(/[\s,-]/g, '').replace(/만원?|원/g, '');
  if (!normalized) return { ok: true, value: 0 };

  const eokMatch = normalized.match(/^(\d+(?:\.\d+)?)억(\d+)?$/);
  if (eokMatch) {
    const eok = Number.parseFloat(eokMatch[1]);
    const tailStr = eokMatch[2] ?? '';
    let tail = 0;
    if (tailStr) {
      tail = tailStr.length === 1 ? Number(tailStr) * 1000 : Number(tailStr);
    }
    const total = Math.round(eok * 10000 + tail);
    return Number.isFinite(total) ? { ok: true, value: total } : { ok: false, value: 0 };
  }

  // 소수점 입력 중인 경우(예: "18.5" -> 아직 "억" 미입력)는 확정 전 임시 허용
  if (/^\d+\.\d*$/.test(normalized)) {
    const num = Number.parseFloat(normalized);
    if (Number.isFinite(num) && num < 500) {
      // 500 미만 소수점은 억 단위 의도로 간주하지 않고 blur/억 입력 시 확정
      return { ok: false, value: 0 };
    }
  }

  const digits = normalized.replace(/[^\d]/g, '');
  if (!digits) return { ok: false, value: 0 };
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? { ok: true, value: parsed } : { ok: false, value: 0 };
}

export function NumericManwonInput({
  label,
  value,
  onChange,
  min = 0,
  max = 2_000_000,
  placeholder = '0',
  helperText,
  quickSteps,
  disabled = false,
  errorText,
  required = false,
}: NumericManwonInputProps) {
  const inputId = useId();
  const [focused, setFocused] = useState(false);
  const [rawText, setRawText] = useState<string>(() => (value === 0 ? '' : value.toLocaleString()));
  const [inlineError, setInlineError] = useState<string | null>(null);

  // 외부에서 value가 바뀌었을 때(프리셋/증감 버튼/시나리오 적용 등) 비포커스 상태면 동기화
  useEffect(() => {
    if (!focused) {
      setRawText(value === 0 ? '' : value.toLocaleString());
    }
  }, [value, focused]);

  const handleFocus = () => {
    setFocused(true);
    setRawText(value === 0 ? '' : String(value));
  };

  const handleRawChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setRawText(raw);

    if (!raw.trim()) {
      setInlineError(null);
      onChange(0);
      return;
    }

    // "18." 또는 "18.5"처럼 "억" 입력 도중인 중간 문자열은 에러를 띄우지 않고 대기
    if (/^\d+(?:\.\d*)?$/.test(raw.trim()) && raw.includes('.')) {
      setInlineError(null);
      return;
    }

    const parsed = parseFlexibleManwon(raw);
    if (!parsed.ok) {
      setInlineError('숫자 또는 "18.5억" 형식으로 입력해 주세요.');
      return;
    }
    setInlineError(null);
    onChange(Math.min(max, Math.max(min, parsed.value)));
  };

  const handleBlur = () => {
    setFocused(false);
    const trimmed = rawText.trim();
    if (!trimmed) {
      onChange(0);
      setRawText('');
      if (required) {
        setInlineError('필수 금액을 입력해 주세요.');
      } else {
        setInlineError(null);
      }
      return;
    }

    const parsed = parseFlexibleManwon(trimmed);
    if (!parsed.ok) {
      setInlineError('숫자 또는 "18.5억" 형식으로 입력해 주세요.');
      setRawText(value === 0 ? '' : value.toLocaleString());
      return;
    }

    const clamped = Math.min(max, Math.max(min, parsed.value));
    onChange(clamped);
    setRawText(clamped === 0 ? '' : clamped.toLocaleString());

    if (required && clamped <= 0) {
      setInlineError('필수 금액을 입력해 주세요.');
      return;
    }
    setInlineError(null);
  };

  const applyDelta = (delta: number) => {
    triggerHaptic('light');
    setInlineError(null);
    const next = Math.min(max, Math.max(min, Math.round(value + delta)));
    onChange(next);
    setRawText(next === 0 ? '' : next.toLocaleString());
  };

  const formatStepChip = (step: number) => {
    const sign = step < 0 ? '\u2212' : '+';
    return `${sign}${Math.abs(step).toLocaleString()}만`;
  };

  const displayError = errorText ?? inlineError;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={inputId}
          className="font-medium"
          style={{
            fontSize: 'var(--text-subhead)',
            color: 'var(--apple-label-primary)',
          }}
        >
          {label}
        </label>
        <span
          className="numeric font-medium"
          style={{
            fontSize: 'var(--text-caption)',
            color: 'var(--apple-blue-text)',
          }}
        >
          {formatKoreanManwon(value)}
        </span>
      </div>

      <div className="relative flex items-center">
        <input
          id={inputId}
          type="text"
          inputMode="text"
          value={focused ? rawText : value === 0 ? '' : value.toLocaleString()}
          onFocus={handleFocus}
          onChange={handleRawChange}
          onBlur={handleBlur}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={Boolean(displayError)}
          className={`apple-input w-full pr-12 pl-3 text-right font-semibold ${
            displayError ? 'input-error' : ''
          }`}
          style={{
            fontSize: 'var(--text-body)',
            fontVariantNumeric: 'tabular-nums',
          }}
        />
        <span
          className="pointer-events-none absolute right-3"
          style={{
            fontSize: 'var(--text-caption)',
            color: 'var(--apple-label-tertiary)',
          }}
        >
          만원
        </span>
      </div>

      {quickSteps && quickSteps.length > 0 && !disabled && (
        <div className="grid grid-cols-4 gap-1.5 pt-0.5">
          {quickSteps.map((step) => (
            <button
              key={step}
              type="button"
              onClick={() => applyDelta(step)}
              className="apple-pressable rounded-[0.5rem] px-1 text-center font-medium"
              style={{
                minHeight: 'var(--touch-min)',
                fontSize: 'var(--text-caption)',
                background: 'var(--apple-bg-tertiary)',
                color: 'var(--apple-label-primary)',
                border: '1px solid var(--apple-border-control)',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {formatStepChip(step)}
            </button>
          ))}
        </div>
      )}

      {(helperText || displayError) && (
        <p
          role={displayError ? 'alert' : undefined}
          className="m-0"
          style={{
            fontSize: 'var(--text-caption)',
            color: displayError ? 'var(--apple-red-text)' : 'var(--apple-label-tertiary)',
          }}
        >
          {displayError ?? helperText}
        </p>
      )}
    </div>
  );
}
