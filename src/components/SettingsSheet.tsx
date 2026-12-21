import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  KeyRound,
  LogOut,
  Printer,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ActivityLogItem, BootstrapResponse, FullDatabaseDump } from '../types/domain';
import {
  enableOfflineCacheWithPin,
  getOfflineCacheSavedAt,
  hasEncryptedOfflineCache,
  isValidLocalPin,
  wipeAllOfflineCache,
} from '../services/secureOfflineCache';
import { formatKstShort, formatSpouseName } from '../utils/format';
import { GoldenTestPanel } from './shared/GoldenTestPanel';
import { PWAInstallButton } from './shared/PWAInstallButton';
import { SheetDialog } from './shared/SheetDialog';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  bootstrapData: BootstrapResponse;
  activityLog: ActivityLogItem[];
  isOfflineReadOnly: boolean;
  isDevSandbox: boolean;
  autoLoginEnabled?: boolean;
  onDownloadBackup?: () => Promise<void>;
  onRestoreBackup?: (payload: FullDatabaseDump) => Promise<void>;
  onLogoutAndWipe: () => void;
  onCacheStateChanged: (message: string) => void;
}

export function SettingsSheet({
  open,
  onClose,
  bootstrapData,
  activityLog,
  isOfflineReadOnly,
  isDevSandbox,
  autoLoginEnabled = true,
  onDownloadBackup,
  onRestoreBackup,
  onLogoutAndWipe,
  onCacheStateChanged,
}: SettingsSheetProps) {
  const [cacheEnabled, setCacheEnabled] = useState(() => hasEncryptedOfflineCache());
  const [savedAt, setSavedAt] = useState<string | null>(() => getOfflineCacheSavedAt());
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSaving, setPinSaving] = useState(false);

  const [showLogs, setShowLogs] = useState(false);
  const [showWipeConfirm, setShowWipeConfirm] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    payload: FullDatabaseDump;
  } | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);

  const handleEnableCache = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidLocalPin(pinInput)) {
      setPinError('숫자 4~6자리 PIN을 입력하세요.');
      return;
    }
    if (pinInput !== pinConfirm) {
      setPinError('PIN이 일치하지 않습니다.');
      return;
    }
    setPinError(null);
    setPinSaving(true);
    try {
      const env = await enableOfflineCacheWithPin(pinInput, bootstrapData);
      setCacheEnabled(true);
      setSavedAt(env.savedAtKst);
      setShowPinSetup(false);
      setPinInput('');
      setPinConfirm('');
      onCacheStateChanged('오프라인 암호화 캐시가 켜졌습니다.');
    } catch (err) {
      setPinError(
        err instanceof Error
          ? err.message
          : 'PIN을 저장하지 못했습니다. 브라우저 저장 공간 설정을 확인해 주세요.'
      );
    } finally {
      setPinSaving(false);
    }
  };

  const handleDisableCache = () => {
    wipeAllOfflineCache();
    setCacheEnabled(false);
    setSavedAt(null);
    setShowPinSetup(false);
    setShowWipeConfirm(false);
    onCacheStateChanged('오프라인 캐시와 세션 키를 파기했습니다.');
  };

  const handlePrint = () => {
    onClose();
    window.setTimeout(() => {
      window.print();
    }, 180);
  };

  const handleBackupClick = async () => {
    if (!onDownloadBackup) return;
    setBackupBusy(true);
    try {
      await onDownloadBackup();
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    setPendingRestore(null);

    if (file.size > 5 * 1024 * 1024) {
      setRestoreError('5MB 이하 파일만 가능합니다.');
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { schemaVersion?: unknown; payload?: unknown };
      if (parsed.schemaVersion !== 5 || !parsed.payload || typeof parsed.payload !== 'object') {
        setRestoreError('schemaVersion 5 백업 파일이 아닙니다.');
        return;
      }
      const payload = parsed.payload as Partial<FullDatabaseDump>;
      if (!payload.appState || !Array.isArray(payload.listings) || !Array.isArray(payload.checklist)) {
        setRestoreError('필수 항목이 누락된 파일입니다.');
        return;
      }
      setPendingRestore({ fileName: file.name, payload: payload as FullDatabaseDump });
    } catch {
      setRestoreError('JSON 파일을 읽을 수 없습니다.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || !onRestoreBackup) return;
    setRestoreBusy(true);
    try {
      await onRestoreBackup(pendingRestore.payload);
      setPendingRestore(null);
      setRestoreError(null);
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : '백업을 복원하지 못했습니다. 파일 형식(버전 5 JSON)을 확인해 주세요.'
      );
    } finally {
      setRestoreBusy(false);
    }
  };

  return (
    <SheetDialog open={open} title="설정" onClose={onClose} fullHeight>
      <div className="flex flex-col gap-5 pb-6">
        {/* 1. Security / Offline Cache */}
        <section className="flex flex-col gap-1.5">
          <h3
            className="m-0 px-1 font-semibold"
            style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
          >
            보안
          </h3>
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3.5">
              <div className="min-w-0">
                <span className="block font-medium" style={{ fontSize: 'var(--text-body)' }}>
                  오프라인 암호화 캐시
                </span>
                <span
                  className="numeric block"
                  style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)', textAlign: 'left' }}
                >
                  {cacheEnabled && savedAt
                    ? `저장 ${formatKstShort(savedAt)}`
                    : '기기 PIN으로 암호화 저장'}
                </span>
              </div>
              <span
                className="shrink-0 font-semibold"
                style={{
                  fontSize: 'var(--text-subhead)',
                  color: cacheEnabled ? 'var(--apple-green-text)' : 'var(--apple-label-tertiary)',
                }}
              >
                {cacheEnabled ? '켜짐' : '꺼짐'}
              </span>
            </div>

            {!isOfflineReadOnly && (
              <div className="px-4 pb-3.5 pt-2.5" style={{ borderTop: '1px solid var(--apple-separator)' }}>
                {!cacheEnabled && !showPinSetup && (
                  <button
                    type="button"
                    onClick={() => setShowPinSetup(true)}
                    className="apple-btn-primary apple-pressable flex w-full items-center justify-center gap-1.5 px-4"
                    style={{ fontSize: 'var(--text-subhead)' }}
                  >
                    <KeyRound size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>PIN 설정</span>
                  </button>
                )}

                {showPinSetup && (
                  <form onSubmit={handleEnableCache} className="flex flex-col gap-2.5">
                    <input
                      id="setup-pin"
                      aria-label="새 로컬 PIN"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                      placeholder="PIN 4~6자리"
                      className="apple-input w-full px-3 text-center tracking-[0.35em]"
                    />
                    <input
                      id="setup-pin-confirm"
                      aria-label="PIN 다시 입력"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinConfirm}
                      onChange={(e) => setPinConfirm(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                      placeholder="PIN 확인"
                      className={`apple-input w-full px-3 text-center tracking-[0.35em] ${
                        pinError ? 'input-error' : ''
                      }`}
                    />
                    {pinError && (
                      <p role="alert" className="m-0" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}>
                        {pinError}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowPinSetup(false);
                          setPinInput('');
                          setPinConfirm('');
                          setPinError(null);
                        }}
                        className="apple-btn-secondary apple-pressable"
                        style={{ fontSize: 'var(--text-subhead)' }}
                      >
                        취소
                      </button>
                      <button
                        type="submit"
                        disabled={pinSaving}
                        className="apple-btn-primary apple-pressable"
                        style={{ fontSize: 'var(--text-subhead)' }}
                      >
                        {pinSaving ? '저장 중...' : '저장'}
                      </button>
                    </div>
                  </form>
                )}

                {cacheEnabled && !showWipeConfirm && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPinSetup(true);
                        setCacheEnabled(false);
                      }}
                      className="apple-btn-secondary apple-pressable"
                      style={{ fontSize: 'var(--text-subhead)' }}
                    >
                      PIN 변경
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowWipeConfirm(true)}
                      className="apple-pressable flex items-center justify-center gap-1 rounded-[0.625rem] border-0 px-3 font-semibold"
                      style={{
                        background: 'var(--apple-red-tint)',
                        color: 'var(--apple-red-text)',
                        minHeight: '2.75rem',
                        fontSize: 'var(--text-subhead)',
                      }}
                    >
                      <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>파기</span>
                    </button>
                  </div>
                )}

                {showWipeConfirm && (
                  <div className="flex flex-col gap-2">
                    <p className="m-0 font-medium" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}>
                      기기의 오프라인 캐시를 삭제할까요?
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setShowWipeConfirm(false)}
                        className="apple-btn-secondary apple-pressable"
                        style={{ fontSize: 'var(--text-subhead)' }}
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={handleDisableCache}
                        className="apple-pressable rounded-[0.625rem] border-0 font-semibold text-white"
                        style={{
                          background: 'var(--apple-red-graphic)',
                          minHeight: '2.75rem',
                          fontSize: 'var(--text-subhead)',
                        }}
                      >
                        삭제
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

          </div>
        </section>

        {/* Destructive Session Action — spaced away from routine actions */}
        <section className="card overflow-hidden">
          <div
            className="flex items-center justify-between gap-3 px-4 py-3.5"
            style={{ borderBottom: '1px solid var(--apple-separator)' }}
          >
            <div className="min-w-0">
              <span className="block font-medium" style={{ fontSize: 'var(--text-body)' }}>
                자동 로그인
              </span>
              <span
                className="block"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
              >
                다음 방문 시 자동 입장
              </span>
            </div>
            <span
              className="shrink-0 font-semibold"
              style={{
                fontSize: 'var(--text-subhead)',
                color: autoLoginEnabled ? 'var(--apple-green-text)' : 'var(--apple-label-tertiary)',
              }}
            >
              {autoLoginEnabled ? '켜짐' : '꺼짐'}
            </span>
          </div>
          <button
            type="button"
            onClick={onLogoutAndWipe}
            className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
            style={{ color: 'var(--apple-red-text)' }}
          >
            <span className="flex items-center gap-2 font-medium" style={{ fontSize: 'var(--text-body)' }}>
              <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
              로그인 해제 · 로컬 파기
            </span>
            <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </section>

        {/* 1.5. PWA Home Screen Install (auto-hides in standalone mode) */}
        <PWAInstallButton
          onInstalled={() => onCacheStateChanged('홈 화면에 앱이 설치되었습니다.')}
        />

        {/* 2. Backup & Print */}
        <section className="flex flex-col gap-1.5">
          <h3
            className="m-0 px-1 font-semibold"
            style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
          >
            백업 · 인쇄
          </h3>
          <div className="card overflow-hidden">
            <button
              type="button"
              onClick={handlePrint}
              className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
              style={{ color: 'var(--apple-label-primary)' }}
            >
              <span className="flex items-center gap-2 font-medium" style={{ fontSize: 'var(--text-body)' }}>
                <Printer size={16} strokeWidth={1.5} style={{ color: 'var(--apple-label-secondary)' }} aria-hidden="true" />
                A4 리포트 인쇄 / PDF
              </span>
              <ChevronRight size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={isOfflineReadOnly || isDevSandbox || backupBusy || !onDownloadBackup}
              onClick={handleBackupClick}
              className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
              style={{
                borderTop: '1px solid var(--apple-separator)',
                color: 'var(--apple-label-primary)',
              }}
            >
              <span className="flex items-center gap-2 font-medium" style={{ fontSize: 'var(--text-body)' }}>
                <Download size={16} strokeWidth={1.5} style={{ color: 'var(--apple-label-secondary)' }} aria-hidden="true" />
                JSON 백업 저장
              </span>
              <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                {isDevSandbox
                  ? '실서버'
                  : isOfflineReadOnly
                    ? '오프라인'
                    : backupBusy
                      ? '준비 중'
                      : '다운로드'}
              </span>
            </button>

            <label
              className={`apple-pressable flex w-full items-center justify-between px-4 py-3.5 ${
                isOfflineReadOnly || !onRestoreBackup ? 'opacity-50' : 'cursor-pointer'
              }`}
              style={{
                borderTop: '1px solid var(--apple-separator)',
                color: 'var(--apple-label-primary)',
              }}
            >
              <span className="flex items-center gap-2 font-medium" style={{ fontSize: 'var(--text-body)' }}>
                <Upload size={16} strokeWidth={1.5} style={{ color: 'var(--apple-label-secondary)' }} aria-hidden="true" />
                JSON 백업 복원
              </span>
              <span style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                {isOfflineReadOnly ? '오프라인' : '선택'}
              </span>
              <input
                type="file"
                accept="application/json,.json"
                disabled={isOfflineReadOnly || !onRestoreBackup}
                onChange={(e) => void handleRestoreFileChange(e)}
                className="sr-only"
              />
            </label>

            {restoreError && (
              <p
                role="alert"
                className="m-0 px-4 pb-3"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}
              >
                {restoreError}
              </p>
            )}

            {pendingRestore && (
              <div
                className="flex flex-col gap-2 px-4 pb-3.5 pt-3"
                style={{ borderTop: '1px solid var(--apple-separator)' }}
              >
                <p className="m-0 font-medium" style={{ fontSize: 'var(--text-caption)' }}>
                  {pendingRestore.fileName} · 매물 {pendingRestore.payload.listings.length} · 체크 {pendingRestore.payload.checklist.length}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={restoreBusy}
                    onClick={() => setPendingRestore(null)}
                    className="apple-btn-secondary apple-pressable"
                    style={{ fontSize: 'var(--text-caption)' }}
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    disabled={restoreBusy}
                    onClick={() => void handleConfirmRestore()}
                    className="apple-btn-primary apple-pressable"
                    style={{ fontSize: 'var(--text-caption)' }}
                  >
                    {restoreBusy ? '복원 중...' : '복원 실행'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 3. Audit Log */}
        <section className="card overflow-hidden">
          <button
            type="button"
            onClick={() => setShowLogs((v) => !v)}
            aria-expanded={showLogs}
            className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
            style={{ color: 'var(--apple-label-primary)' }}
          >
            <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
              변경 이력
            </span>
            <span className="flex items-center gap-1.5">
              <span className="numeric" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                {activityLog.length}건
              </span>
              {showLogs ? (
                <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </span>
          </button>
          {showLogs && (
            <div className="px-4 pb-3" style={{ borderTop: '1px solid var(--apple-separator)' }}>
              {activityLog.length === 0 ? (
                <p className="m-0 py-3" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                  기록이 없습니다.
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-col p-0">
                  {activityLog.map((log, idx) => (
                    <li
                      key={log.id}
                      className="flex flex-col gap-0.5 py-2.5"
                      style={{
                        borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}>
                          {formatSpouseName(log.actorLabel)}
                        </span>
                        <span className="numeric" style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}>
                          {formatKstShort(log.createdAtKst)}
                        </span>
                      </div>
                      <span style={{ fontSize: 'var(--text-subhead)', color: 'var(--apple-label-primary)' }}>
                        {formatSpouseName(log.summary)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* 4. Golden Test Panel */}
        <GoldenTestPanel defaultOpen={false} />
      </div>
    </SheetDialog>
  );
}
