'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useConfirmDialog } from '@/components/ConfirmDialog';
import { getTcpCommand } from '@/lib/challenge-media';

type Instance = { challengeId: string; url: string; accessToken: string; expiresAt: string };
type InstanceStatus = { instance: Instance | null; requiresLogin: boolean };

async function requestInstanceStatus(): Promise<InstanceStatus> {
  const response = await fetch('/api/instances');
  if (response.status === 401) return { instance: null, requiresLogin: true };
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? 'Instance 상태를 불러오지 못했습니다.');
  return { instance: payload.instance, requiresLogin: false };
}

export default function InstanceControl({ challengeId, connectionType, enabled }: { challengeId: string; connectionType: 'HTTP' | 'TCP'; enabled: boolean }) {
  const [instance, setInstance] = useState<Instance | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(enabled);
  const [loadFailed, setLoadFailed] = useState(false);
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const copyTimerRef = useRef<number | null>(null);
  const { confirm, confirmation } = useConfirmDialog();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const loadInstance = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setLoadFailed(false);
    setMessage('');
    try {
      const status = await requestInstanceStatus();
      setRequiresLogin(status.requiresLogin);
      setInstance(status.instance);
    } catch (error) {
      setLoadFailed(true);
      setMessage(error instanceof Error ? error.message : 'Instance 상태를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    requestInstanceStatus().then((status) => {
      if (cancelled) return;
      setRequiresLogin(status.requiresLogin);
      setInstance(status.instance);
    }).catch((error) => {
      if (cancelled) return;
      setLoadFailed(true);
      setMessage(error instanceof Error ? error.message : 'Instance 상태를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [enabled]);

  if (!enabled) return null;

  const create = async () => {
    if (instance && !(await confirm({
      title: 'Instance 교체',
      description: '현재 실행 중인 Instance를 종료하고 이 문제 환경을 시작합니다. 기존 환경의 진행 상태는 사라집니다.',
      confirmLabel: 'Instance 교체',
      danger: true,
    }))) return;

    setLoading(true);
    setMessage('');
    try {
      const response = await fetch('/api/instances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId }),
      });
      const payload = await response.json();
      if (response.status === 401) {
        setRequiresLogin(true);
        return;
      }
      if (!response.ok) throw new Error(payload.error ?? 'Instance 생성에 실패했습니다.');
      setInstance(payload.instance);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Instance 생성에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const destroy = async () => {
    if (!(await confirm({
      title: 'Instance 종료',
      description: '실행 중인 Instance와 저장되지 않은 진행 상태가 사라집니다.',
      confirmLabel: 'Instance 종료',
      danger: true,
    }))) return;

    setLoading(true);
    setMessage('');
    try {
      const response = await fetch('/api/instances', { method: 'DELETE' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? 'Instance 종료에 실패했습니다.');
      setInstance(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Instance 종료에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const isCurrent = instance?.challengeId === challengeId;
  const tcpCommand = isCurrent && connectionType === 'TCP' ? getTcpCommand(instance.url) : undefined;
  const authenticatedTcpCommand = tcpCommand && instance ? `(printf 'KCTF_TOKEN ${instance.accessToken}\\n'; cat) | ${tcpCommand}` : undefined;
  const instanceUrl = instance?.url.split('?')[0];
  const copyValue = authenticatedTcpCommand ?? instanceUrl;

  const copyAddress = async () => {
    if (!copyValue) return;
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    try {
      await navigator.clipboard.writeText(copyValue);
      setCopyStatus('복사됨');
    } catch {
      setCopyStatus('복사 실패');
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('');
      copyTimerRef.current = null;
    }, 2500);
  };

  return (
    <section className={`instance-control ${isCurrent ? 'is-ready' : ''}`} aria-label="Challenge Instance">
      <header className="instance-head">
        <div>
          <strong>Instance</strong>
          <span className={isCurrent ? 'is-online' : undefined}>{isCurrent ? '실행 중' : '문제 전용 환경'}</span>
        </div>
        <small>{isCurrent ? `${new Date(instance.expiresAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}까지` : '생성 후 1시간 유지'}</small>
      </header>

      {requiresLogin ? (
        <div className="instance-empty">
          <span>Instance를 시작하려면 로그인이 필요합니다.</span>
          <Link className="instance-primary" href="/login?callbackUrl=/challenges">로그인 후 생성</Link>
        </div>
      ) : loadFailed ? (
        <div className="instance-empty">
          <span className="instance-error-text" role="alert">{message}</span>
          <button className="instance-primary" type="button" onClick={() => void loadInstance()} disabled={loading}>
            {loading ? '확인 중…' : '다시 확인'}
          </button>
        </div>
      ) : isCurrent ? (
        <div className="instance-body">
          <div className="instance-address">
            <code title={copyValue}>{authenticatedTcpCommand ?? instanceUrl}</code>
            <button type="button" onClick={() => void copyAddress()} aria-label={authenticatedTcpCommand ? 'Instance 명령어 복사' : 'Instance 주소 복사'}>
              <svg viewBox="0 0 18 18" aria-hidden="true"><rect x="6" y="6" width="8" height="8" rx="1" /><path d="M4 11H3.5A1.5 1.5 0 0 1 2 9.5v-6A1.5 1.5 0 0 1 3.5 2h6A1.5 1.5 0 0 1 11 3.5V4" /></svg>
              <span>{copyStatus || (authenticatedTcpCommand ? '명령어 복사' : '주소 복사')}</span>
            </button>
          </div>
          <div className="instance-footer">
            <div className="instance-feedback" aria-live="polite">
              {message && <p role="alert" title={message}>{message}</p>}
              {!message && copyStatus && <span>{copyStatus === '복사됨' ? '클립보드에 복사했습니다.' : '복사하지 못했습니다. 주소를 직접 선택해 주세요.'}</span>}
            </div>
            <div className="instance-actions">
              {!authenticatedTcpCommand && instanceUrl && (
                <a className="instance-primary" href={instanceUrl} target="_blank" rel="noopener noreferrer">
                  Instance 열기
                  <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M7 4h7v7M14 4 7 11" /><path d="M12 10v4H4V6h4" /></svg>
                </a>
              )}
              <button className="instance-stop" type="button" onClick={() => void destroy()} disabled={loading}>Instance 종료</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="instance-empty">
          <span>{instance ? '기존 Instance를 종료하고 이 문제 환경을 시작합니다.' : '격리된 문제 환경을 시작합니다.'}</span>
          <button className="instance-primary" type="button" onClick={() => void create()} disabled={loading}>
            {loading ? '준비 중…' : instance ? '이 문제로 교체' : 'Instance 생성'}
          </button>
          {message && <p role="alert" title={message}>{message}</p>}
        </div>
      )}
      {confirmation}
    </section>
  );
}

