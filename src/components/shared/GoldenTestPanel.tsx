import { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, ExternalLink, ShieldAlert } from 'lucide-react';
import { runGoldenTests } from '../../engine/goldenTests';
import { RULE_SOURCE_MATRIX } from '../../engine/taxAndLoanEngine';
import { sanitizeExternalUrl } from '../../utils/format';

interface GoldenTestPanelProps {
  defaultOpen?: boolean;
  title?: string;
}

export function GoldenTestPanel({
  defaultOpen = false,
  title = '계산 엔진 무결성',
}: GoldenTestPanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const suite = useMemo(() => runGoldenTests(), []);

  return (
    <section
      className="card overflow-hidden"
      aria-label="순수 법령 계산 엔진 자가진단"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="apple-pressable flex w-full items-center justify-between gap-2 border-0 bg-transparent px-4 py-3.5 text-left"
        style={{ color: 'var(--apple-label-primary)' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          {suite.allPassed ? (
            <CheckCircle2
              size={16}
              strokeWidth={1.75}
              style={{ color: 'var(--apple-green-graphic)' }}
              aria-hidden="true"
            />
          ) : (
            <ShieldAlert
              size={16}
              strokeWidth={1.75}
              style={{ color: 'var(--apple-red-graphic)' }}
              aria-hidden="true"
            />
          )}
          <span
            className="truncate font-medium"
            style={{ fontSize: 'var(--text-subhead)' }}
          >
            {title === '계산 엔진 무결성 (11/11)' ? '계산 엔진 무결성' : title}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className="numeric font-semibold"
            style={{
              fontSize: 'var(--text-caption)',
              color: suite.allPassed ? 'var(--apple-green-text)' : 'var(--apple-red-text)',
              whiteSpace: 'nowrap',
            }}
          >
            {suite.allPassed ? `${suite.passedCount}/${suite.totalCount}` : '오류'}
          </span>
          {open ? (
            <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
          ) : (
            <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
          )}
        </div>
      </button>

      {open && (
        <div
          className="px-4 pb-4 pt-2"
          style={{ borderTop: '1px solid var(--apple-separator)' }}
        >
          <ul className="m-0 flex list-none flex-col p-0">
            {suite.results.map((item, idx) => (
              <li
                key={item.id}
                className="flex flex-col gap-0.5 py-2.5"
                style={{
                  borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)',
                }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className="min-w-0 truncate font-medium"
                    style={{
                      fontSize: 'var(--text-subhead)',
                      color: 'var(--apple-label-primary)',
                    }}
                  >
                    {item.id} · {item.title}
                  </span>
                  <span
                    className="shrink-0 font-semibold"
                    style={{
                      fontSize: 'var(--text-caption)',
                      color: item.passed ? 'var(--apple-green-text)' : 'var(--apple-red-text)',
                    }}
                  >
                    {item.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
                <div
                  className="flex flex-wrap items-center justify-between gap-1"
                  style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
                >
                  <span className="numeric" style={{ textAlign: 'left' }}>{item.actualSummary}</span>
                  <span
                    style={{
                      color:
                        item.verificationNote.includes('미검증') || item.verificationNote.includes('부분 확정')
                          ? 'var(--apple-orange-text)'
                          : 'var(--apple-label-tertiary)',
                    }}
                  >
                    {item.verificationNote}
                  </span>
                </div>
              </li>
            ))}
          </ul>

          <div
            className="mt-2 pt-3"
            style={{ borderTop: '1px solid var(--apple-separator)' }}
          >
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {RULE_SOURCE_MATRIX.filter((m) => m.status !== 'OFFICIAL' || m.officialUrl).slice(0, 6).map((meta) => {
                const safeHref = sanitizeExternalUrl(meta.officialUrl);
                return (
                  <li
                    key={meta.key}
                    className="flex items-center justify-between gap-2"
                    style={{ fontSize: 'var(--text-caption)' }}
                  >
                    <span
                      className="truncate"
                      style={{ color: 'var(--apple-label-secondary)' }}
                    >
                      {meta.label}
                    </span>
                    {safeHref ? (
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-0.5 font-medium"
                      >
                        원문
                        <ExternalLink size={11} strokeWidth={1.5} aria-hidden="true" />
                      </a>
                    ) : (
                      <span style={{ color: 'var(--apple-orange-text)', whiteSpace: 'nowrap' }}>
                        확인 대기
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
