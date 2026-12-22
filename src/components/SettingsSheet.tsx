import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  KeyRound,
  LogOut,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ActivityLogItem, AppStatePayload, BootstrapResponse } from '../types/domain';
import {
  enableOfflineCacheWithPin,
  getOfflineCacheSavedAt,
  hasEncryptedOfflineCache,
  isValidLocalPin,
  wipeAllOfflineCache,
} from '../services/secureOfflineCache';
import {
  formatKstShort,
  formatSpouseName,
  getSyncRecoveryGuide,
  getSyncSourceLabel,
  getSyncStatusLabel,
  isSupersededNaverVm,
  nowKstIso,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { downloadTextFile } from '../utils/icsExport';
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
  onLogoutAndWipe: () => void;
  onCacheStateChanged: (message: string) => void;
  onRestoreAppState?: (patch: Partial<AppStatePayload>, message: string) => Promise<void>;
}

interface ParsedBackup {
  exportedAtKst?: string;
  appState: Partial<AppStatePayload>;
}

export function SettingsSheet({
  open,
  onClose,
  bootstrapData,
  activityLog,
  isOfflineReadOnly,
  autoLoginEnabled = true,
  onLogoutAndWipe,
  onCacheStateChanged,
  onRestoreAppState,
}: SettingsSheetProps) {
  const [cacheEnabled, setCacheEnabled] = useState(() => hasEncryptedOfflineCache());
  const [savedAt, setSavedAt] = useState<string | null>(() => getOfflineCacheSavedAt());
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSaving, setPinSaving] = useState(false);

  const [showWipeConfirm, setShowWipeConfirm] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  // #65 Backup & Restore
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingRestore, setPendingRestore] = useState<ParsedBackup | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  // #67 Activity log search & spouse filter
  const [showLogs, setShowLogs] = useState(false);
  const [logQuery, setLogQuery] = useState('');
  const debouncedLogQuery = useDebouncedValue(logQuery, 180);
  const [spouseFilter, setSpouseFilter] = useState<'ALL' | '양두희' | '최수인'>('ALL');
  const [showSyncStatus, setShowSyncStatus] = useState(false);

  const syncItems = bootstrapData.syncStatus;
  const activeSyncIssues = useMemo(
    () => syncItems.filter((s) => s.status !== 'OK' && !isSupersededNaverVm(s, syncItems)),
    [syncItems]
  );

  const currentSpouseName = formatSpouseName(bootstrapData.currentUser.displayLabel);

  const latestOtherSpouseLog = useMemo(() => {
    const first = activityLog[0];
    if (!first) return null;
    const actor = formatSpouseName(first.actorLabel);
    if (actor && actor !== currentSpouseName) {
      return { actor, at: first.createdAtKst };
    }
    return null;
  }, [activityLog, currentSpouseName]);

  const filteredLogs = useMemo(() => {
    const q = debouncedLogQuery.trim().toLowerCase();
    return activityLog.filter((log) => {
      const actor = formatSpouseName(log.actorLabel);
      if (spouseFilter !== 'ALL' && !actor.includes(spouseFilter)) return false;
      if (!q) return true;
      const summary = formatSpouseName(log.summary).toLowerCase();
      return summary.includes(q) || actor.toLowerCase().includes(q);
    });
  }, [activityLog, debouncedLogQuery, spouseFilter]);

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
      triggerHaptic('success');
      onCacheStateChanged('오프라인 암호화 캐시가 저장되었습니다.');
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
    triggerHaptic('warning');
    onCacheStateChanged('오프라인 캐시와 세션 키를 파기했습니다.');
  };

  const handleExportBackup = () => {
    const today = nowKstIso().slice(0, 10).replace(/-/g, '');
    const payload = {
      schemaVersion: 1,
      exportedAtKst: nowKstIso(),
      appState: bootstrapData.appState,
      ruleConfig: bootstrapData.ruleConfig,
      listingsCount: bootstrapData.listings.length,
    };
    downloadTextFile(
      JSON.stringify(payload, null, 2),
      `foreon-backup-${today}.json`,
      'application/json;charset=utf-8'
    );
    triggerHaptic('success');
    onCacheStateChanged('공유 상태 JSON 백업을 내보냈습니다.');
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        exportedAtKst?: string;
        appState?: Partial<AppStatePayload>;
      };
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !parsed.appState ||
        !parsed.appState.assetProfile ||
        !parsed.appState.loanConfig
      ) {
        setRestoreError('유효한 포레온 백업 JSON 형식이 아닙니다.');
        return;
      }
      setPendingRestore({
        exportedAtKst: parsed.exportedAtKst,
        appState: {
          assetProfile: parsed.appState.assetProfile,
          loanConfig: parsed.appState.loanConfig,
          timelineDates: parsed.appState.timelineDates,
          stockSchedule: parsed.appState.stockSchedule,
          docBoard: parsed.appState.docBoard,
          movingBudgetSheet: parsed.appState.movingBudgetSheet,
          bankConsultLogs: parsed.appState.bankConsultLogs,
          benchmarkPrices: parsed.appState.benchmarkPrices,
        },
      });
    } catch {
      setRestoreError('JSON 파일을 읽지 못했습니다.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || !onRestoreAppState) return;
    setRestoring(true);
    try {
      await onRestoreAppState(
        pendingRestore.appState,
        '백업 JSON에서 공유 데이터를 복원했습니다.'
      );
      setPendingRestore(null);
      triggerHaptic('success');
    } catch {
      setRestoreError(
        '복원 데이터를 저장하지 못했습니다. 네트워크 연결과 백업 파일 형식을 확인한 뒤 다시 시도해 주세요.'
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <SheetDialog open={open} title="설정" onClose={onClose} fullHeight>
      <div className="flex flex-col gap-5 pb-6">
        {/* 0. 무인 수집 상태 (첫 화면에서 이동 + NAVER_VM 대체 정상화) */}
        <section className="flex flex-col gap-1.5" aria-label="무인 수집 상태">
          <h3
            className="m-0 px-1 font-semibold"
            style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
          >
            데이터 수집
          </h3>
          <div className="card overflow-hidden">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setShowSyncStatus((v) => !v);
              }}
              aria-expanded={showSyncStatus}
              className="apple-pressable flex w-full items-center justify-between gap-3 border-0 bg-transparent px-4 py-3.5 text-left"
              style={{ minHeight: 'var(--touch-min)', color: 'var(--apple-label-primary)' }}
            >
              <div className="flex min-w-0 items-center gap-2">
                {activeSyncIssues.length > 0 ? (
                  <AlertCircle
                    size={16}
                    strokeWidth={1.75}
                    className="shrink-0"
                    style={{ color: 'var(--apple-orange-graphic)' }}
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    size={16}
                    strokeWidth={1.75}
                    className="shrink-0"
                    style={{ color: 'var(--apple-green-graphic)' }}
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0">
                  <span className="block font-medium" style={{ fontSize: 'var(--text-body)' }}>
                    무인 수집 상태
                  </span>
                  <span
                    className="block truncate"
                    style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-tertiary)' }}
                  >
                    {activeSyncIssues.length > 0
                      ? `점검 필요 ${activeSyncIssues.length}건 · ${syncItems.length - activeSyncIssues.length}/${syncItems.length} 정상`
                      : `전체 정상 (${syncItems.length}/${syncItems.length})`}
                  </span>
                </div>
              </div>
              {showSyncStatus ? (
                <ChevronUp size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} strokeWidth={1.75} style={{ color: 'var(--apple-label-tertiary)' }} aria-hidden="true" />
              )}
            </button>

            {showSyncStatus && (
              <ul
                className="m-0 flex list-none flex-col px-4 pb-3"
                style={{ borderTop: '1px solid var(--apple-separator)' }}
              >
                {syncItems.map((item, idx) => {
                  const superseded = isSupersededNaverVm(item, syncItems);
                  const isOk = item.status === 'OK';
                  return (
                    <li
                      key={item.source}
                      className="flex flex-col gap-1 py-2.5"
                      style={{ borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)' }}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="block font-medium" style={{ fontSize: 'var(--text-subhead)' }}>
                            {getSyncSourceLabel(item.source)}
                          </span>
                          <span
                            className="numeric block"
                            style={{
                              fontSize: 'var(--text-caption)',
                              color: 'var(--apple-label-tertiary)',
                              textAlign: 'left',
                            }}
                          >
                            {formatKstShort(item.lastSyncAtKst)} · {item.itemCount}건
                          </span>
                        </div>
                        <span
                          className="shrink-0 font-medium"
                          style={{
                            fontSize: 'var(--text-caption)',
                            color: isOk
                              ? 'var(--apple-green-text)'
                              : superseded
                                ? 'var(--apple-label-secondary)'
                                : 'var(--apple-orange-text)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {superseded ? '집 PC 대체 정상' : getSyncStatusLabel(item.status)}
                        </span>
                      </div>
                      {!isOk && (
                        <p
                          className="m-0"
                          style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
                        >
                          {superseded
                            ? '클라우드 IP 요청 제한으로 대기 중이나, 집 PC 수집기가 최신 매물을 정상 반영했습니다.'
                            : getSyncRecoveryGuide(item.status)}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* 1. Security / Offline Cache (#63 PIN change cancel bug fixed) */}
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
                  style={{
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-label-tertiary)',
                    textAlign: 'left',
                  }}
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
                  color: cacheEnabled
                    ? 'var(--apple-green-text)'
                    : 'var(--apple-label-tertiary)',
                }}
              >
                {cacheEnabled ? '켜짐' : '꺼짐'}
              </span>
            </div>

            {!isOfflineReadOnly && (
              <div
                className="px-4 pb-3.5 pt-2.5"
                style={{ borderTop: '1px solid var(--apple-separator)' }}
              >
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
                    <p
                      className="m-0 font-medium"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-label-secondary)',
                      }}
                    >
                      {cacheEnabled ? '새 PIN으로 재암호화합니다.' : '오프라인 잠금 PIN 설정'}
                    </p>
                    <input
                      id="setup-pin"
                      aria-label="새 로컬 PIN"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinInput}
                      onChange={(e) =>
                        setPinInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))
                      }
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
                      onChange={(e) =>
                        setPinConfirm(e.target.value.replace(/[^\d]/g, '').slice(0, 6))
                      }
                      placeholder="PIN 확인"
                      className={`apple-input w-full px-3 text-center tracking-[0.35em] ${
                        pinError ? 'input-error' : ''
                      }`}
                    />
                    {pinError && (
                      <p
                        role="alert"
                        className="m-0"
                        style={{
                          fontSize: 'var(--text-caption)',
                          color: 'var(--apple-red-text)',
                        }}
                      >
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
                        PIN 설정 닫기
                      </button>
                      <button
                        type="submit"
                        disabled={pinSaving}
                        className="apple-btn-primary apple-pressable"
                        style={{ fontSize: 'var(--text-subhead)' }}
                      >
                        {pinSaving ? '저장 중...' : 'PIN 저장'}
                      </button>
                    </div>
                  </form>
                )}

                {cacheEnabled && !showPinSetup && !showWipeConfirm && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPinSetup(true);
                        setPinInput('');
                        setPinConfirm('');
                        setPinError(null);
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
                    <p
                      className="m-0 font-medium"
                      style={{
                        fontSize: 'var(--text-caption)',
                        color: 'var(--apple-red-text)',
                      }}
                    >
                      기기의 오프라인 캐시를 삭제할까요?
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setShowWipeConfirm(false)}
                        className="apple-btn-secondary apple-pressable"
                        style={{ fontSize: 'var(--text-subhead)' }}
                      >
                        유지하기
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

        {/* 2. #65 JSON Backup & Restore */}
        <section className="flex flex-col gap-1.5">
          <h3
            className="m-0 px-1 font-semibold"
            style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-label-secondary)' }}
          >
            데이터 백업 · 복원
          </h3>
          <div className="card flex flex-col gap-2.5 p-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="apple-btn-secondary apple-pressable flex items-center justify-center gap-1.5 px-3"
                style={{ fontSize: 'var(--text-caption)' }}
              >
                <Download size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>JSON 백업</span>
              </button>
              <button
                type="button"
                disabled={isOfflineReadOnly || !onRestoreAppState}
                onClick={() => fileInputRef.current?.click()}
                className="apple-btn-secondary apple-pressable flex items-center justify-center gap-1.5 px-3"
                style={{ fontSize: 'var(--text-caption)' }}
              >
                <Upload size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>백업 복원</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                aria-label="백업 JSON 파일 선택"
                onChange={(e) => void handleBackupFileSelected(e)}
              />
            </div>

            {restoreError && (
              <p
                role="alert"
                className="m-0"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}
              >
                {restoreError}
              </p>
            )}

            {pendingRestore && (
              <div
                className="flex flex-col gap-2 rounded-[0.625rem] p-3"
                style={{ background: 'var(--apple-bg-tertiary)' }}
              >
                <p className="m-0 font-medium" style={{ fontSize: 'var(--text-caption)' }}>
                  {pendingRestore.exportedAtKst
                    ? `${formatKstShort(pendingRestore.exportedAtKst)} 백업을 공유 상태에 덮어쓸까요?`
                    : '선택한 백업 JSON을 공유 상태에 덮어쓸까요?'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => setPendingRestore(null)}
                    className="apple-btn-secondary apple-pressable"
                    style={{ fontSize: 'var(--text-caption)', minHeight: 'var(--touch-min)' }}
                  >
                    복원 취소
                  </button>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => void handleConfirmRestore()}
                    className="apple-btn-primary apple-pressable"
                    style={{ fontSize: 'var(--text-caption)', minHeight: 'var(--touch-min)' }}
                  >
                    {restoring ? '복원 중...' : '복원 적용'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 3. Destructive Session Action — #62 2-step confirmation */}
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
                style={{
                  fontSize: 'var(--text-caption)',
                  color: 'var(--apple-label-tertiary)',
                }}
              >
                다음 방문 시 자동 입장
              </span>
            </div>
            <span
              className="shrink-0 font-semibold"
              style={{
                fontSize: 'var(--text-subhead)',
                color: autoLoginEnabled
                  ? 'var(--apple-green-text)'
                  : 'var(--apple-label-tertiary)',
              }}
            >
              {autoLoginEnabled ? '켜짐' : '꺼짐'}
            </span>
          </div>

          {!showLogoutConfirm ? (
            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
              style={{ color: 'var(--apple-red-text)' }}
            >
              <span
                className="flex items-center gap-2 font-medium"
                style={{ fontSize: 'var(--text-body)' }}
              >
                <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
                로그인 해제 · 로컬 파기
              </span>
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : (
            <div className="flex flex-col gap-2.5 p-4">
              <p
                className="m-0 font-medium"
                style={{ fontSize: 'var(--text-caption)', color: 'var(--apple-red-text)' }}
              >
                세션과 이 기기의 오프라인 암호화 캐시를 모두 삭제하고 로그아웃할까요?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShowLogoutConfirm(false)}
                  className="apple-btn-secondary apple-pressable"
                  style={{ fontSize: 'var(--text-subhead)' }}
                >
                  로그인 유지
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('warning');
                    setShowLogoutConfirm(false);
                    onLogoutAndWipe();
                  }}
                  className="apple-pressable rounded-[0.625rem] border-0 font-semibold text-white"
                  style={{
                    background: 'var(--apple-red-graphic)',
                    minHeight: '2.75rem',
                    fontSize: 'var(--text-subhead)',
                  }}
                >
                  해제 및 파기
                </button>
              </div>
            </div>
          )}
        </section>

        {/* 4. PWA Home Screen Install */}
        <PWAInstallButton
          onInstalled={() => onCacheStateChanged('홈 화면에 앱이 설치되었습니다.')}
        />

        {/* 5. #67 Audit Log with search, spouse filter, and recent spouse change badge */}
        <section className="card overflow-hidden">
          <button
            type="button"
            onClick={() => setShowLogs((v) => !v)}
            aria-expanded={showLogs}
            className="apple-pressable flex w-full items-center justify-between border-0 bg-transparent px-4 py-3.5 text-left"
            style={{ color: 'var(--apple-label-primary)' }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium" style={{ fontSize: 'var(--text-body)' }}>
                변경 이력
              </span>
              {latestOtherSpouseLog && (
                <span
                  className="rounded-full px-2 py-0.5 font-semibold"
                  style={{
                    fontSize: '0.6875rem',
                    background: 'var(--apple-blue-tint)',
                    color: 'var(--apple-blue-text)',
                  }}
                >
                  {latestOtherSpouseLog.actor} 최근 변경
                </span>
              )}
            </div>
            <span className="flex items-center gap-1.5">
              <span
                className="numeric"
                style={{
                  fontSize: 'var(--text-caption)',
                  color: 'var(--apple-label-tertiary)',
                }}
              >
                {activityLog.length}건
              </span>
              {showLogs ? (
                <ChevronUp
                  size={16}
                  strokeWidth={1.75}
                  style={{ color: 'var(--apple-label-tertiary)' }}
                  aria-hidden="true"
                />
              ) : (
                <ChevronDown
                  size={16}
                  strokeWidth={1.75}
                  style={{ color: 'var(--apple-label-tertiary)' }}
                  aria-hidden="true"
                />
              )}
            </span>
          </button>

          {showLogs && (
            <div
              className="flex flex-col gap-2.5 px-4 pb-3 pt-3"
              style={{ borderTop: '1px solid var(--apple-separator)' }}
            >
              {/* Search & Spouse Filter */}
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <Search
                    size={14}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--apple-label-tertiary)' }}
                  />
                  <input
                    type="search"
                    value={logQuery}
                    onChange={(e) => setLogQuery(e.target.value)}
                    placeholder="변경 내용 검색"
                    aria-label="변경 이력 검색"
                    className="apple-input w-full pl-8 pr-3"
                    style={{ minHeight: 'var(--touch-min)', fontSize: 'var(--text-caption)' }}
                  />
                </div>
                <div
                  role="tablist"
                  aria-label="작성자 필터"
                  className="grid grid-cols-3 gap-0.5 rounded-full p-[3px]"
                  style={{ background: 'var(--apple-fill-tertiary)' }}
                >
                  {(['ALL', '양두희', '최수인'] as const).map((sp) => {
                    const active = spouseFilter === sp;
                    return (
                      <button
                        key={sp}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSpouseFilter(sp)}
                        className="apple-pressable rounded-full border-0 font-semibold"
                        style={{
                          height: '2rem',
                          fontSize: 'var(--text-caption)',
                          background: active ? 'var(--apple-bg-secondary)' : 'transparent',
                          color: active
                            ? 'var(--apple-label-primary)'
                            : 'var(--apple-label-secondary)',
                          boxShadow: active
                            ? '0 2px 6px rgba(0, 0, 0, 0.08), 0 0.5px 1px rgba(0, 0, 0, 0.05)'
                            : 'none',
                        }}
                      >
                        {sp === 'ALL' ? '전체' : sp}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredLogs.length === 0 ? (
                <p
                  className="m-0 py-3 text-center"
                  style={{
                    fontSize: 'var(--text-caption)',
                    color: 'var(--apple-label-tertiary)',
                  }}
                >
                  일치하는 기록이 없습니다.
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-col p-0">
                  {filteredLogs.map((log, idx) => (
                    <li
                      key={log.id}
                      className="flex flex-col gap-0.5 py-2.5"
                      style={{
                        borderTop: idx === 0 ? 'none' : '1px solid var(--apple-separator)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-medium"
                          style={{
                            fontSize: 'var(--text-caption)',
                            color: 'var(--apple-label-secondary)',
                          }}
                        >
                          {formatSpouseName(log.actorLabel)}
                        </span>
                        <span
                          className="numeric"
                          style={{
                            fontSize: 'var(--text-caption)',
                            color: 'var(--apple-label-tertiary)',
                          }}
                        >
                          {formatKstShort(log.createdAtKst)}
                        </span>
                      </div>
                      <span
                        style={{
                          fontSize: 'var(--text-subhead)',
                          color: 'var(--apple-label-primary)',
                        }}
                      >
                        {formatSpouseName(log.summary)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* 6. Golden Test Panel */}
        <GoldenTestPanel defaultOpen={false} />
      </div>
    </SheetDialog>
  );
}
