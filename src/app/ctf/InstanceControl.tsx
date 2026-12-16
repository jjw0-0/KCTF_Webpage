// Checked
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useConfirmDialog } from '@/components/ConfirmDialog';
import { getTcpCommand } from '@/lib/challenge-media';

type Instance = { challengeId: string; url: string; accessToken: string; expiresAt: string } | { hidden: true };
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

  const isCurrent = instance && 'challengeId' in instance && instance.challengeId === challengeId;
  const tcpCommand = isCurrent && connectionType === 'TCP' ? getTcpCommand(instance.url) : undefined;
  const authenticatedTcpCommand = tcpCommand && isCurrent ? `(printf 'KCTF_TOKEN ${instance.accessToken}\\n'; cat) | ${tcpCommand}` : undefined;
  const instanceUrl = isCurrent ? instance.url.split('?')[0] : undefined;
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
    <section className={`instance-bar ${isCurrent ? 'is-ready' : ''}`} aria-label="Challenge Instance">
      <div className="instance-bar-row">
        <div className="instance-bar-status">
          <i className={isCurrent ? 'is-online' : undefined} aria-hidden="true" />
          <strong>Instance</strong>
          <small>{isCurrent ? `${new Date(instance.expiresAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}까지` : '1시간 유지'}</small>
        </div>

        <div className="instance-bar-actions">
          {isCurrent ? (
            <>
              {!authenticatedTcpCommand && instanceUrl && (
                <a className="instance-action-link" href={instanceUrl} target="_blank" rel="noopener noreferrer">
                  열기 ↗
                </a>
              )}
              <button className="instance-action-stop" type="button" onClick={() => void destroy()} disabled={loading}>종료</button>
            </>
          ) : requiresLogin ? (
            <Link className="instance-action-start" href="/login?callbackUrl=/challenges">로그인</Link>
          ) : loadFailed ? (
            <button className="instance-action-start" type="button" onClick={() => void loadInstance()} disabled={loading}>
              {loading ? '확인 중…' : '다시 확인'}
            </button>
          ) : (
            <button className="instance-action-start" type="button" onClick={() => void create()} disabled={loading}>
              {loading ? '시작 중…' : instance ? '교체' : '인스턴스 시작'}
            </button>
          )}
        </div>
      </div>

      {isCurrent && (
        <div className="instance-address">
          <code title={copyValue}>{authenticatedTcpCommand ?? instanceUrl}</code>
          <button type="button" onClick={() => void copyAddress()} aria-label={authenticatedTcpCommand ? 'Instance 명령어 복사' : 'Instance 주소 복사'}>
            {copyStatus || '복사'}
          </button>
        </div>
      )}

      {(message || requiresLogin || loadFailed) && (
        <p className={loadFailed || message ? 'instance-bar-msg is-error' : 'instance-bar-msg'} role={loadFailed || message ? 'alert' : undefined}>
          {requiresLogin ? '인스턴스를 시작하려면 로그인이 필요합니다.' : message}
        </p>
      )}
      {confirmation}
    </section>
  );
}

